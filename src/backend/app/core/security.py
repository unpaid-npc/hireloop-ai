from __future__ import annotations

import hashlib
import hmac
import re
import secrets

EMAIL_REGEX = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
OTP_SIX_DIGIT_REGEX = re.compile(r"^[0-9]{6}$")


def normalize_email(raw_email: str) -> str:
    return raw_email.strip().lower()


def is_valid_email(email: str) -> bool:
    return bool(EMAIL_REGEX.fullmatch(email))


def is_strong_password(password: str) -> bool:
    if len(password) < 10 or len(password) > 128:
        return False
    has_letter = any(ch.isalpha() for ch in password)
    has_digit = any(ch.isdigit() for ch in password)
    return has_letter and has_digit


def hash_password(password: str) -> str:
    """Hash password with Python stdlib scrypt (memory-hard, salted)."""
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=16384,
        r=8,
        p=1,
        dklen=32,
    )
    return f"scrypt$16384$8$1${salt.hex()}${derived.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, n_str, r_str, p_str, salt_hex, expected_hex = stored_hash.split("$", 5)
        if scheme != "scrypt":
            return False
        derived = hashlib.scrypt(
            password.encode("utf-8"),
            salt=bytes.fromhex(salt_hex),
            n=int(n_str),
            r=int(r_str),
            p=int(p_str),
            dklen=len(bytes.fromhex(expected_hex)),
        )
        return hmac.compare_digest(derived.hex(), expected_hex)
    except (ValueError, TypeError):
        return False


def generate_six_digit_otp() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def hash_otp(otp_code: str, salt: str | None = None) -> tuple[str, str]:
    used_salt = salt or secrets.token_hex(16)
    digest = hashlib.sha256(f"{used_salt}:{otp_code}".encode()).hexdigest()
    return used_salt, digest


def verify_otp_hash(otp_code: str, salt: str, expected_hash: str) -> bool:
    _, candidate = hash_otp(otp_code, salt=salt)
    return hmac.compare_digest(candidate, expected_hash)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def generate_candidate_id(email: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "", email.split("@", 1)[0].lower())[:16] or "user"
    return f"cand_{slug}_{secrets.token_hex(4)}"


def generate_link_code() -> str:
    return f"hl_link_{secrets.token_urlsafe(18)}"