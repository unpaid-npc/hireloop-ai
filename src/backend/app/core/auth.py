from __future__ import annotations

import re
from datetime import UTC, datetime, timedelta
from typing import Literal
from uuid import uuid4

import jwt
from fastapi import Header, HTTPException, status
from jwt import InvalidTokenError

from app.core.config import get_settings
from app.core.security import hash_token

JWT_ALGORITHM = "HS256"
DEV_TOKEN_PREFIX = "dev-token-"
CANDIDATE_ID_PATTERN = re.compile(r"^[a-zA-Z0-9_-]{3,64}$")

AuthMode = Literal["development", "jwt", "clerk"]

_revoked_token_hashes: set[str] = set()


def mark_token_revoked(token: str) -> None:
    if token.strip():
        _revoked_token_hashes.add(hash_token(token.strip()))


def mark_token_hash_revoked(token_hash: str) -> None:
    if token_hash.strip():
        _revoked_token_hashes.add(token_hash.strip())


def clear_revoked_tokens_cache() -> None:
    _revoked_token_hashes.clear()


def is_token_revoked(token: str) -> bool:
    return hash_token(token.strip()) in _revoked_token_hashes


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def _verify_clerk_token(token: str) -> str:
    """Placeholder hook for Clerk JWKS verification (wired when CLERK_ENABLED=true)."""
    _ = token
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail=(
            "Clerk authentication is enabled (CLERK_ENABLED=true), "
            "but Clerk JWKS token verification is not yet implemented."
        ),
    )


def create_access_token(
    candidate_id: str,
    expires_minutes: int = 60,
    scope: str = "web",
) -> str:
    """Create a signed HS256 JWT with candidate_id stored in the `sub` claim."""
    if not CANDIDATE_ID_PATTERN.fullmatch(candidate_id):
        raise ValueError("Invalid candidate_id format")

    settings = get_settings()
    now = datetime.now(UTC)
    payload = {
        "sub": candidate_id,
        "scope": scope,
        "jti": uuid4().hex,
        "iat": now,
        "exp": now + timedelta(minutes=expires_minutes),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=JWT_ALGORITHM)


def extract_bearer_token(authorization: str | None) -> str:
    if not authorization:
        raise _unauthorized("Missing Authorization header")

    parts = authorization.strip().split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer" or not parts[1].strip():
        raise _unauthorized("Authorization header must use Bearer token format")

    return parts[1].strip()


def resolve_candidate_auth(authorization: str | None) -> tuple[str, AuthMode]:
    """Validate Bearer auth and derive (candidate_id, auth_mode) strictly server-side."""
    token = extract_bearer_token(authorization)
    settings = get_settings()

    if is_token_revoked(token):
        raise _unauthorized("Session token has been revoked. Please sign in again.")

    if settings.clerk_enabled:
        candidate_id = _verify_clerk_token(token)
        return candidate_id, "clerk"

    if token.startswith(DEV_TOKEN_PREFIX):
        if not settings.is_development:
            raise _unauthorized("Development tokens are disabled outside development mode")

        candidate_id = token[len(DEV_TOKEN_PREFIX) :]
        if not CANDIDATE_ID_PATTERN.fullmatch(candidate_id):
            raise _unauthorized("Invalid development token candidate_id")

        return candidate_id, "development"

    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=[JWT_ALGORITHM],
            options={"require": ["sub", "exp"]},
        )
    except InvalidTokenError as exc:
        raise _unauthorized("Invalid or expired JWT token") from exc

    subject = payload.get("sub")
    if not isinstance(subject, str) or not CANDIDATE_ID_PATTERN.fullmatch(subject):
        raise _unauthorized("Invalid JWT subject claim")

    return subject, "jwt"


def get_current_candidate_id(
    authorization: str | None = Header(default=None),
) -> str:
    """FastAPI dependency deriving candidate_id strictly from Authorization: Bearer <token>."""
    candidate_id, _ = resolve_candidate_auth(authorization)
    return candidate_id