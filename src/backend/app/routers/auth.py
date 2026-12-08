from __future__ import annotations

import logging
import secrets
import time
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any
from urllib.parse import urlencode

import httpx
import jwt
from fastapi import APIRouter, Depends, Header, status
from fastapi.responses import JSONResponse, RedirectResponse
from jwt import InvalidTokenError
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import (
    create_access_token,
    extract_bearer_token,
    get_current_candidate_id,
    mark_token_revoked,
)
from app.core.config import get_settings
from app.core.logging import get_logger, log_structured
from app.core.security import (
    OTP_SIX_DIGIT_REGEX,
    generate_candidate_id,
    generate_six_digit_otp,
    hash_otp,
    hash_password,
    hash_token,
    is_strong_password,
    is_valid_email,
    normalize_email,
    verify_otp_hash,
    verify_password,
)
from app.db.base import get_db_session
from app.db.models import Candidate, EmailOtpRecord, RevokedToken, UserAccount
from app.services.email_otp import SmtpDeliveryError, send_otp_email, send_welcome_email

logger = get_logger("hireloop.auth")

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])

OTP_EXPIRY_SECONDS = 600
RESEND_COOLDOWN_SECONDS = 30
MAX_OTP_ATTEMPTS = 5
OAUTH_STATE_TTL_SECONDS = 600

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/userinfo"
GOOGLE_USERINFO_FALLBACK_URL = "https://www.googleapis.com/oauth2/v3/userinfo"

GITHUB_AUTH_URL = "https://github.com/login/oauth/authorize"
GITHUB_TOKEN_URL = "https://github.com/login/oauth/access_token"
GITHUB_USER_URL = "https://api.github.com/user"
GITHUB_EMAILS_URL = "https://api.github.com/user/emails"

_OAUTH_STATE_STORE: dict[str, tuple[str, float]] = {}


class _OAuthExchangeError(Exception):
    def __init__(self, status_code: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message


def clear_oauth_states_cache() -> None:
    _OAUTH_STATE_STORE.clear()


def _prune_expired_oauth_states(now_monotonic: float) -> None:
    expired = [key for key, (_, exp) in _OAUTH_STATE_STORE.items() if exp <= now_monotonic]
    for key in expired:
        _OAUTH_STATE_STORE.pop(key, None)


def _issue_oauth_state(provider: str) -> str:
    now = time.monotonic()
    _prune_expired_oauth_states(now)
    state = secrets.token_urlsafe(32)
    _OAUTH_STATE_STORE[state] = (provider, now + OAUTH_STATE_TTL_SECONDS)
    return state


def _consume_oauth_state(provider: str, state: str) -> bool:
    now = time.monotonic()
    _prune_expired_oauth_states(now)
    cleaned = state.strip()
    if not cleaned:
        return False
    entry = _OAUTH_STATE_STORE.pop(cleaned, None)
    if entry is None:
        return False
    stored_provider, expires_at = entry
    return stored_provider == provider and expires_at > now


def _is_oauth_provider_configured(provider: str) -> bool:
    settings = get_settings()
    if provider == "google":
        return settings.is_google_oauth_configured
    if provider == "github":
        return settings.is_github_oauth_configured
    return False


def _oauth_redirect_uri(provider: str) -> str:
    base = get_settings().backend_public_url.rstrip("/")
    return f"{base}/api/v1/auth/oauth/{provider}/callback"


async def _exchange_google_identity(
    client: httpx.AsyncClient,
    code: str,
    redirect_uri: str,
) -> tuple[str, str]:
    settings = get_settings()
    token_res = await client.post(
        GOOGLE_TOKEN_URL,
        data={
            "code": code,
            "client_id": settings.google_client_id.strip(),
            "client_secret": settings.google_client_secret.strip(),
            "redirect_uri": redirect_uri,
            "grant_type": "authorization_code",
        },
        headers={"Accept": "application/json"},
    )
    if token_res.status_code != status.HTTP_200_OK:
        raise _OAuthExchangeError(
            status.HTTP_401_UNAUTHORIZED,
            "oauth_token_exchange_failed",
            "Google rejected the authorization code. Please try signing in again.",
        )
    token_payload = token_res.json()
    access_token = str(token_payload.get("access_token") or "").strip()
    if not access_token:
        raise _OAuthExchangeError(
            status.HTTP_401_UNAUTHORIZED,
            "oauth_token_exchange_failed",
            "Google did not return an access token. Please try signing in again.",
        )

    info: dict[str, Any] | None = None
    profile_res = await client.get(
        GOOGLE_USERINFO_URL,
        headers={"Authorization": f"Bearer {access_token}"},
    )
    if profile_res.status_code == status.HTTP_200_OK:
        parsed = profile_res.json()
        if isinstance(parsed, dict):
            info = parsed
    else:
        log_structured(
            logger,
            logging.WARNING,
            "[HireLoop] Google userinfo returned non-200; trying id_token/v3 fallback",
            status_code=profile_res.status_code,
        )

    if info is None:
        raw_id_token = str(token_payload.get("id_token") or "").strip()
        if raw_id_token:
            try:
                claims = jwt.decode(
                    raw_id_token,
                    options={
                        "verify_signature": False,
                        "verify_exp": True,
                        "verify_aud": False,
                    },
                    leeway=60,
                )
                iss = str(claims.get("iss") or "").strip()
                aud = str(claims.get("aud") or "").strip()
                if (
                    isinstance(claims, dict)
                    and iss in {"https://accounts.google.com", "accounts.google.com"}
                    and aud == settings.google_client_id.strip()
                ):
                    info = claims
            except InvalidTokenError:
                info = None

    if info is None:
        try:
            fallback_res = await client.get(
                GOOGLE_USERINFO_FALLBACK_URL,
                headers={"Authorization": f"Bearer {access_token}"},
            )
            if fallback_res.status_code == status.HTTP_200_OK:
                parsed_fb = fallback_res.json()
                if isinstance(parsed_fb, dict):
                    info = parsed_fb
        except httpx.HTTPError:
            info = None

    if info is None:
        raise _OAuthExchangeError(
            status.HTTP_502_BAD_GATEWAY,
            "oauth_userinfo_failed",
            "Could not load your Google profile details. Please try again.",
        )
    email = normalize_email(str(info.get("email") or ""))
    if not is_valid_email(email) or info.get("email_verified") is False:
        raise _OAuthExchangeError(
            status.HTTP_400_BAD_REQUEST,
            "oauth_email_unavailable",
            "A verified Google email address is required to sign in.",
        )

    raw_name = str(info.get("name") or "").strip()
    if not raw_name:
        given = str(info.get("given_name") or "").strip()
        family = str(info.get("family_name") or "").strip()
        raw_name = f"{given} {family}".strip() or email.split("@", 1)[0]
    return email, raw_name[:160]


async def _exchange_github_identity(
    client: httpx.AsyncClient,
    code: str,
    redirect_uri: str,
) -> tuple[str, str]:
    settings = get_settings()
    token_res = await client.post(
        GITHUB_TOKEN_URL,
        data={
            "client_id": settings.github_client_id.strip(),
            "client_secret": settings.github_client_secret.strip(),
            "code": code,
            "redirect_uri": redirect_uri,
        },
        headers={"Accept": "application/json"},
    )
    if token_res.status_code != status.HTTP_200_OK:
        raise _OAuthExchangeError(
            status.HTTP_401_UNAUTHORIZED,
            "oauth_token_exchange_failed",
            "GitHub rejected the authorization code. Please try signing in again.",
        )
    token_payload = token_res.json()
    access_token = str(token_payload.get("access_token") or "").strip()
    if not access_token or token_payload.get("error"):
        raise _OAuthExchangeError(
            status.HTTP_401_UNAUTHORIZED,
            "oauth_token_exchange_failed",
            "GitHub did not return an access token. Please try signing in again.",
        )

    gh_headers = {
        "Authorization": f"Bearer {access_token}",
        "Accept": "application/vnd.github+json",
        "User-Agent": "HireLoop-AI",
    }
    user_res = await client.get(GITHUB_USER_URL, headers=gh_headers)
    if user_res.status_code != status.HTTP_200_OK:
        raise _OAuthExchangeError(
            status.HTTP_502_BAD_GATEWAY,
            "oauth_userinfo_failed",
            "Could not load your GitHub profile details. Please try again.",
        )
    user_info = user_res.json()
    email = normalize_email(str(user_info.get("email") or ""))

    if not is_valid_email(email):
        emails_res = await client.get(GITHUB_EMAILS_URL, headers=gh_headers)
        if emails_res.status_code == status.HTTP_200_OK:
            entries = emails_res.json()
            if isinstance(entries, list):
                primary_verified = next(
                    (
                        normalize_email(str(item.get("email") or ""))
                        for item in entries
                        if isinstance(item, dict)
                        and item.get("primary") is True
                        and item.get("verified") is True
                        and is_valid_email(normalize_email(str(item.get("email") or "")))
                    ),
                    "",
                )
                fallback_verified = next(
                    (
                        normalize_email(str(item.get("email") or ""))
                        for item in entries
                        if isinstance(item, dict)
                        and item.get("verified") is True
                        and is_valid_email(normalize_email(str(item.get("email") or "")))
                    ),
                    "",
                )
                email = primary_verified or fallback_verified

    if not is_valid_email(email):
        raise _OAuthExchangeError(
            status.HTTP_400_BAD_REQUEST,
            "oauth_email_unavailable",
            "A verified email address is required from GitHub to sign in.",
        )

    raw_name = (
        str(user_info.get("name") or "").strip()
        or str(user_info.get("login") or "").strip()
        or email.split("@", 1)[0]
    )
    return email, raw_name[:160]


class RegisterRequest(BaseModel):
    full_name: str
    email: str
    password: str


class VerifyOtpRequest(BaseModel):
    email: str
    otp_code: str


class ResendOtpRequest(BaseModel):
    email: str


class LoginRequest(BaseModel):
    email: str
    password: str


class OAuthExchangeRequest(BaseModel):
    code: str
    state: str


def _err(
    status_code: int,
    code: str,
    message: str,
    details: dict[str, Any] | None = None,
) -> JSONResponse:
    payload: dict[str, Any] = {"code": code, "message": message}
    if details is not None:
        payload["details"] = details
    return JSONResponse(status_code=status_code, content=payload)


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


async def _ensure_candidate_profile(
    session: AsyncSession,
    user: UserAccount,
) -> None:
    res = await session.execute(
        select(Candidate).where(Candidate.candidate_id == user.candidate_id)
    )
    existing = res.scalar_one_or_none()
    if existing is None:
        parts = user.full_name.strip().split()
        first_name = parts[0] if parts else ""
        last_name = " ".join(parts[1:]) if len(parts) > 1 else ""
        session.add(
            Candidate(
                candidate_id=user.candidate_id,
                first_name=first_name,
                last_name=last_name,
                email=user.email,
            )
        )
        await session.flush()


def _session_payload(user: UserAccount) -> dict[str, Any]:
    settings = get_settings()
    token = create_access_token(
        user.candidate_id,
        expires_minutes=settings.jwt_access_expire_minutes,
        scope="web",
    )
    return {
        "access_token": token,
        "token_type": "bearer",
        "expires_in_seconds": settings.jwt_access_expire_minutes * 60,
        "user": {
            "candidate_id": user.candidate_id,
            "email": user.email,
            "full_name": user.full_name,
            "email_verified": bool(user.email_verified),
        },
    }


@router.get("/providers")
async def auth_providers() -> dict[str, Any]:
    settings = get_settings()
    return {
        "smtp_otp": settings.is_smtp_configured,
        "smtp_dev_console_fallback": False,
        "google_oauth": settings.is_google_oauth_configured,
        "github_oauth": settings.is_github_oauth_configured,
    }


@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register_account(
    body: RegisterRequest,
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> Any:
    full_name = body.full_name.strip()
    email = normalize_email(body.email)

    if len(full_name) < 2 or len(full_name) > 160:
        return _err(
            status.HTTP_400_BAD_REQUEST,
            "invalid_full_name",
            "Please enter your full name (at least 2 characters).",
        )
    if not is_valid_email(email):
        return _err(
            status.HTTP_400_BAD_REQUEST,
            "invalid_email",
            "Please enter a valid email address.",
        )
    if not is_strong_password(body.password):
        return _err(
            status.HTTP_400_BAD_REQUEST,
            "weak_password",
            "Password must be at least 10 characters and include both a letter and a number.",
        )

    settings = get_settings()
    if not settings.is_smtp_configured:
        return _err(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "provider_not_configured",
            "Dedicated HireLoop SMTP email is not configured on this backend yet.",
        )

    existing_res = await session.execute(
        select(UserAccount).where(UserAccount.email == email)
    )
    user = existing_res.scalar_one_or_none()
    if user is not None and user.email_verified:
        return _err(
            status.HTTP_409_CONFLICT,
            "email_already_registered",
            "An account with this email is already registered. Please sign in instead.",
        )

    now = datetime.now(UTC)
    otp_code = generate_six_digit_otp()
    otp_salt, otp_digest = hash_otp(otp_code)

    if user is None:
        user = UserAccount(
            candidate_id=generate_candidate_id(email),
            full_name=full_name,
            email=email,
            password_hash=hash_password(body.password),
            email_verified=False,
        )
        session.add(user)
    else:
        user.full_name = full_name
        user.password_hash = hash_password(body.password)
        user.updated_at = now

    otp_res = await session.execute(
        select(EmailOtpRecord).where(EmailOtpRecord.email == email)
    )
    otp_rec = otp_res.scalar_one_or_none()
    if otp_rec is None:
        otp_rec = EmailOtpRecord(
            email=email,
            otp_salt=otp_salt,
            otp_hash=otp_digest,
            expires_at=now + timedelta(seconds=OTP_EXPIRY_SECONDS),
            last_sent_at=now,
            failed_attempts=0,
            locked=False,
        )
        session.add(otp_rec)
    else:
        otp_rec.otp_salt = otp_salt
        otp_rec.otp_hash = otp_digest
        otp_rec.expires_at = now + timedelta(seconds=OTP_EXPIRY_SECONDS)
        otp_rec.last_sent_at = now
        otp_rec.failed_attempts = 0
        otp_rec.locked = False

    try:
        await send_otp_email(email, full_name, otp_code)
    except SmtpDeliveryError as exc:
        await session.rollback()
        return _err(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "smtp_delivery_failed",
            str(exc),
        )

    await session.commit()
    log_structured(
        logger,
        logging.INFO,
        "[HireLoop] Registration OTP emailed",
        candidate_id=user.candidate_id,
    )
    return {
        "verification_required": True,
        "email": email,
        "otp_expires_in_seconds": OTP_EXPIRY_SECONDS,
        "resend_cooldown_seconds": RESEND_COOLDOWN_SECONDS,
    }


@router.post("/verify-otp")
async def verify_email_otp(
    body: VerifyOtpRequest,
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> Any:
    email = normalize_email(body.email)
    otp_code = body.otp_code.strip()

    if not is_valid_email(email):
        return _err(status.HTTP_400_BAD_REQUEST, "invalid_email", "A valid email address is required.")
    if not OTP_SIX_DIGIT_REGEX.fullmatch(otp_code):
        return _err(
            status.HTTP_400_BAD_REQUEST,
            "invalid_otp_format",
            "Enter the 6-digit numeric verification code.",
        )

    user_res = await session.execute(select(UserAccount).where(UserAccount.email == email))
    user = user_res.scalar_one_or_none()
    otp_res = await session.execute(select(EmailOtpRecord).where(EmailOtpRecord.email == email))
    otp_rec = otp_res.scalar_one_or_none()

    if user is None or otp_rec is None:
        return _err(
            status.HTTP_401_UNAUTHORIZED,
            "invalid_otp",
            "No pending verification code found for this email. Please sign up or request a new code.",
        )

    if otp_rec.locked or otp_rec.failed_attempts >= MAX_OTP_ATTEMPTS:
        return _err(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "rate_limit_exceeded",
            "Too many failed verification attempts (5/5). Request a new verification code.",
            {"max_attempts": MAX_OTP_ATTEMPTS},
        )

    now = datetime.now(UTC)
    if now > _as_utc(otp_rec.expires_at):
        return _err(
            status.HTTP_401_UNAUTHORIZED,
            "otp_expired",
            "Verification code has expired. Click Resend Code to receive a new 6-digit code.",
        )

    if not verify_otp_hash(otp_code, otp_rec.otp_salt, otp_rec.otp_hash):
        otp_rec.failed_attempts += 1
        remaining = max(0, MAX_OTP_ATTEMPTS - otp_rec.failed_attempts)
        if otp_rec.failed_attempts >= MAX_OTP_ATTEMPTS:
            otp_rec.locked = True
            await session.commit()
            return _err(
                status.HTTP_429_TOO_MANY_REQUESTS,
                "rate_limit_exceeded",
                "Too many failed verification attempts (5/5). OTP verification is locked.",
                {"remaining_attempts": 0, "max_attempts": MAX_OTP_ATTEMPTS},
            )
        await session.commit()
        return _err(
            status.HTTP_401_UNAUTHORIZED,
            "invalid_otp",
            f"Incorrect verification code. {remaining} attempt{'s' if remaining != 1 else ''} remaining.",
            {"remaining_attempts": remaining, "max_attempts": MAX_OTP_ATTEMPTS},
        )

    user.email_verified = True
    user.updated_at = now
    await _ensure_candidate_profile(session, user)
    await session.delete(otp_rec)
    await session.commit()

    try:
        await send_welcome_email(user.email, user.full_name)
    except SmtpDeliveryError:
        log_structured(
            logger,
            logging.WARNING,
            "[HireLoop] Welcome email skipped after verification",
            candidate_id=user.candidate_id,
        )

    return _session_payload(user)


@router.post("/resend-otp")
async def resend_email_otp(
    body: ResendOtpRequest,
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> Any:
    email = normalize_email(body.email)
    if not is_valid_email(email):
        return _err(status.HTTP_400_BAD_REQUEST, "invalid_email", "A valid email address is required.")

    user_res = await session.execute(select(UserAccount).where(UserAccount.email == email))
    user = user_res.scalar_one_or_none()
    if user is None:
        return _err(
            status.HTTP_400_BAD_REQUEST,
            "account_not_found",
            "No pending registration found for this email. Please create an account first.",
        )

    otp_res = await session.execute(select(EmailOtpRecord).where(EmailOtpRecord.email == email))
    otp_rec = otp_res.scalar_one_or_none()
    now = datetime.now(UTC)

    if otp_rec is not None:
        elapsed = int((now - _as_utc(otp_rec.last_sent_at)).total_seconds())
        if elapsed < RESEND_COOLDOWN_SECONDS:
            retry_after = RESEND_COOLDOWN_SECONDS - elapsed
            return _err(
                status.HTTP_429_TOO_MANY_REQUESTS,
                "rate_limit_exceeded",
                f"Please wait {retry_after}s before requesting another verification code.",
                {"retry_after_seconds": retry_after},
            )

    otp_code = generate_six_digit_otp()
    otp_salt, otp_digest = hash_otp(otp_code)
    if otp_rec is None:
        otp_rec = EmailOtpRecord(
            email=email,
            otp_salt=otp_salt,
            otp_hash=otp_digest,
            expires_at=now + timedelta(seconds=OTP_EXPIRY_SECONDS),
            last_sent_at=now,
            failed_attempts=0,
            locked=False,
        )
        session.add(otp_rec)
    else:
        otp_rec.otp_salt = otp_salt
        otp_rec.otp_hash = otp_digest
        otp_rec.expires_at = now + timedelta(seconds=OTP_EXPIRY_SECONDS)
        otp_rec.last_sent_at = now
        otp_rec.failed_attempts = 0
        otp_rec.locked = False

    try:
        await send_otp_email(email, user.full_name, otp_code)
    except SmtpDeliveryError as exc:
        await session.rollback()
        return _err(status.HTTP_503_SERVICE_UNAVAILABLE, "smtp_delivery_failed", str(exc))

    await session.commit()
    return {
        "sent": True,
        "email": email,
        "otp_expires_in_seconds": OTP_EXPIRY_SECONDS,
        "resend_cooldown_seconds": RESEND_COOLDOWN_SECONDS,
    }


@router.post("/login")
async def login_account(
    body: LoginRequest,
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> Any:
    email = normalize_email(body.email)
    if not is_valid_email(email) or not body.password:
        return _err(
            status.HTTP_400_BAD_REQUEST,
            "invalid_request",
            "Please enter both your email address and password.",
        )

    user_res = await session.execute(select(UserAccount).where(UserAccount.email == email))
    user = user_res.scalar_one_or_none()
    if user is None or not verify_password(body.password, user.password_hash):
        return _err(
            status.HTTP_401_UNAUTHORIZED,
            "invalid_credentials",
            "Invalid email or password.",
        )

    if not user.email_verified:
        return _err(
            status.HTTP_403_FORBIDDEN,
            "email_not_verified",
            "Please verify your email address with the 6-digit code before signing in.",
        )

    await _ensure_candidate_profile(session, user)
    await session.commit()
    return _session_payload(user)


@router.post("/logout")
async def logout_account(
    candidate_id: Annotated[str, Depends(get_current_candidate_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    authorization: Annotated[str | None, Header()] = None,
) -> dict[str, bool]:
    token = extract_bearer_token(authorization)
    mark_token_revoked(token)
    digest = hash_token(token)

    exists = await session.execute(
        select(RevokedToken.id).where(RevokedToken.token_hash == digest)
    )
    if exists.scalar_one_or_none() is None:
        session.add(RevokedToken(token_hash=digest, candidate_id=candidate_id))
        await session.commit()

    return {"revoked": True}


@router.get("/oauth/{provider}/start")
async def oauth_start(provider: str) -> Any:
    if provider not in {"google", "github"}:
        return _err(
            status.HTTP_400_BAD_REQUEST,
            "invalid_provider",
            "Supported OAuth providers are google and github.",
        )
    if not _is_oauth_provider_configured(provider):
        return _err(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "provider_not_configured",
            f"{provider.title()} OAuth is not configured on this backend.",
            {"provider": provider},
        )

    settings = get_settings()
    state = _issue_oauth_state(provider)
    redirect_uri = _oauth_redirect_uri(provider)

    if provider == "google":
        params = {
            "client_id": settings.google_client_id.strip(),
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": "openid email profile",
            "state": state,
            "access_type": "online",
            "prompt": "select_account",
        }
        authorization_url = f"{GOOGLE_AUTH_URL}?{urlencode(params)}"
    else:
        params = {
            "client_id": settings.github_client_id.strip(),
            "redirect_uri": redirect_uri,
            "scope": "read:user user:email",
            "state": state,
        }
        authorization_url = f"{GITHUB_AUTH_URL}?{urlencode(params)}"

    return {
        "authorization_url": authorization_url,
        "state": state,
    }


@router.get("/oauth/{provider}/callback")
async def oauth_callback(
    provider: str,
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
) -> Any:
    if provider not in {"google", "github"}:
        return _err(
            status.HTTP_400_BAD_REQUEST,
            "invalid_provider",
            "Supported OAuth providers are google and github.",
        )

    frontend_base = get_settings().frontend_base_url.rstrip("/")
    if error or not code or not state:
        reason = (error or "oauth_cancelled").strip()
        target = f"{frontend_base}/?{urlencode({'oauth_provider': provider, 'oauth_error': reason})}"
        return RedirectResponse(url=target, status_code=status.HTTP_302_FOUND)

    target = f"{frontend_base}/?{urlencode({'oauth_provider': provider, 'code': code, 'state': state})}"
    return RedirectResponse(url=target, status_code=status.HTTP_302_FOUND)


@router.post("/oauth/{provider}/exchange")
async def oauth_exchange(
    provider: str,
    body: OAuthExchangeRequest,
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> Any:
    if provider not in {"google", "github"}:
        return _err(
            status.HTTP_400_BAD_REQUEST,
            "invalid_provider",
            "Supported OAuth providers are google and github.",
        )
    if not _is_oauth_provider_configured(provider):
        return _err(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "provider_not_configured",
            f"{provider.title()} OAuth is not configured on this backend.",
            {"provider": provider},
        )

    if not _consume_oauth_state(provider, body.state):
        return _err(
            status.HTTP_400_BAD_REQUEST,
            "invalid_oauth_state",
            "OAuth state token is invalid or expired. Please try signing in again.",
        )

    code = body.code.strip()
    if not code:
        return _err(
            status.HTTP_400_BAD_REQUEST,
            "invalid_oauth_code",
            "OAuth authorization code is required.",
        )

    redirect_uri = _oauth_redirect_uri(provider)
    try:
        async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
            if provider == "google":
                email, full_name = await _exchange_google_identity(client, code, redirect_uri)
            else:
                email, full_name = await _exchange_github_identity(client, code, redirect_uri)
    except _OAuthExchangeError as exc:
        return _err(exc.status_code, exc.code, exc.message)
    except httpx.HTTPError:
        return _err(
            status.HTTP_502_BAD_GATEWAY,
            "oauth_provider_unreachable",
            f"Could not complete {provider.title()} sign-in right now. Please try again.",
        )

    now = datetime.now(UTC)
    existing_res = await session.execute(select(UserAccount).where(UserAccount.email == email))
    user = existing_res.scalar_one_or_none()
    is_new_user = user is None

    if user is None:
        user = UserAccount(
            candidate_id=generate_candidate_id(email),
            full_name=full_name,
            email=email,
            password_hash=hash_password(secrets.token_urlsafe(32)),
            email_verified=True,
        )
        session.add(user)
    else:
        user.email_verified = True
        if not user.full_name.strip() and full_name:
            user.full_name = full_name
        user.updated_at = now

    otp_res = await session.execute(select(EmailOtpRecord).where(EmailOtpRecord.email == email))
    stale_otp = otp_res.scalar_one_or_none()
    if stale_otp is not None:
        await session.delete(stale_otp)

    await _ensure_candidate_profile(session, user)
    await session.commit()

    if is_new_user:
        try:
            await send_welcome_email(user.email, user.full_name)
        except SmtpDeliveryError:
            log_structured(
                logger,
                logging.WARNING,
                "[HireLoop] Welcome email skipped after OAuth signup",
                candidate_id=user.candidate_id,
                provider=provider,
            )

    log_structured(
        logger,
        logging.INFO,
        "[HireLoop] OAuth sign-in completed",
        candidate_id=user.candidate_id,
        provider=provider,
        is_new_user=is_new_user,
    )
    return _session_payload(user)