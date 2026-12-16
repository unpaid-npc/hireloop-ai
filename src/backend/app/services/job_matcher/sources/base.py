from __future__ import annotations

import os
import re
import sys
from pathlib import Path
from typing import Any, Protocol

from app.services.career_ops_client import CareerOpsClient, get_career_ops_client
from app.services.job_matcher.schemas import JobRecord, SearchCriteria

DEFAULT_APIFY_LINKEDIN_ACTOR_ID = "curious_coder~linkedin-jobs-scraper"
_BACKEND_ENV_FILE = Path(__file__).resolve().parents[4] / ".env"
_ENV_FILE_CACHE: dict[Path, tuple[tuple[int, int], dict[str, str]]] = {}

_EXPERIENCE_QUERY_MARKERS: tuple[str, ...] = (
    "intern",
    "fresher",
    "junior",
    "entry level",
    "entry-level",
    "graduate",
    "trainee",
    "associate",
)

INDIA_BROAD_LOCATIONS: list[str] = [
    "India",
    "Bengaluru",
    "Bangalore",
    "Hyderabad",
    "Pune",
    "Mumbai",
    "Delhi",
    "Gurgaon",
    "Gurugram",
    "Noida",
    "Chennai",
    "Remote",
]

# Verified zero-auth India-hiring public ATS boards (verified Dec 9, 2026)
DEFAULT_INDIA_ATS_COMPANIES: list[dict[str, Any]] = [
    {
        "name": "Razorpay",
        "careers_url": "https://job-boards.greenhouse.io/razorpaysoftwareprivatelimited",
        "provider": "greenhouse",
        "enabled": True,
    },
    {
        "name": "Freshworks",
        "careers_url": "https://careers.smartrecruiters.com/freshworks",
        "provider": "smartrecruiters",
        "enabled": True,
    },
    {
        "name": "Atlassian",
        "careers_url": "https://www.atlassian.com/company/careers/all-jobs",
        "provider": "atlassian",
        "enabled": True,
    },
    {
        "name": "CRED",
        "careers_url": "https://jobs.lever.co/cred",
        "provider": "lever",
        "enabled": True,
    },
    {
        "name": "Stripe",
        "careers_url": "https://job-boards.greenhouse.io/stripe",
        "provider": "greenhouse",
        "enabled": True,
    },
]

_COMPANY_ALIASES: dict[str, tuple[str, ...]] = {
    "tcs": ("tcs", "tata consultancy"),
    "tata consultancy services": ("tcs", "tata consultancy"),
    "infy": ("infosys",),
    "infosys": ("infosys",),
    "hcl": ("hcl", "hcltech"),
    "hcltech": ("hcl", "hcltech"),
    "jpmc": ("jpmorgan", "jp morgan", "j.p. morgan"),
    "jpmorgan": ("jpmorgan", "jp morgan", "j.p. morgan"),
    "ey": ("ey", "ernst & young", "ernst and young"),
    "pwc": ("pwc", "pricewaterhousecoopers"),
}


class JobSourceError(RuntimeError):
    def __init__(self, code: str, message: str, *, retryable: bool = False) -> None:
        super().__init__(message)
        self.code = code
        self.retryable = retryable


class JobSource(Protocol):
    name: str

    async def fetch_jobs(self, criteria: SearchCriteria) -> tuple[list[JobRecord], list[str]]:
        """Return (normalized_jobs, non_fatal_warnings)."""
        ...


def _redact_secret(text: str, *secrets: str) -> str:
    cleaned = text
    for secret in secrets:
        if secret:
            cleaned = cleaned.replace(secret, "[REDACTED]")
    return cleaned


def _normalize_india_search_location(raw_location: str | None) -> tuple[str, bool]:
    """Normalize UI region labels to upstream-friendly location strings.

    Returns (normalized_location, add_remote_keyword).
    """
    loc = (raw_location or "").strip()
    loc_lower = loc.lower()
    if loc_lower == "remote":
        return "India", True
    if not loc or loc_lower in {"all india", "india", "any", "anywhere", "all"}:
        return "India", False
    if loc_lower in {"delhi ncr", "ncr", "new delhi ncr"}:
        return "Delhi, India", False
    return loc, False


def _parse_dotenv_file(env_path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    content = env_path.read_text(encoding="utf-8", errors="ignore")
    for raw_line in content.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[7:].strip()
        if "=" not in line:
            continue
        key, _, raw_val = line.partition("=")
        key = key.strip()
        if not key:
            continue
        val = raw_val.strip()
        if len(val) >= 2 and val[0] == val[-1] and val[0] in {'"', "'"}:
            val = val[1:-1].strip()
        elif " #" in val:
            val = val.split(" #", 1)[0].strip()
        values[key] = val
    return values


def _resolve_backend_env_file() -> Path:
    pkg = sys.modules.get("app.services.job_matcher.sources")
    if pkg is not None and hasattr(pkg, "_BACKEND_ENV_FILE"):
        return Path(pkg._BACKEND_ENV_FILE)
    return _BACKEND_ENV_FILE


def resolve_career_ops_client() -> CareerOpsClient:
    pkg = sys.modules.get("app.services.job_matcher.sources")
    if pkg is not None and hasattr(pkg, "get_career_ops_client"):
        return pkg.get_career_ops_client()
    return get_career_ops_client()


def _read_env_setting(name: str, default: str = "") -> str:
    env_val = (os.getenv(name) or "").strip()
    if env_val:
        return env_val

    env_path = _resolve_backend_env_file()
    try:
        st = env_path.stat()
    except OSError:
        return default

    stamp = (st.st_mtime_ns, st.st_size)
    cached = _ENV_FILE_CACHE.get(env_path)
    if cached is None or cached[0] != stamp:
        try:
            parsed = _parse_dotenv_file(env_path)
        except OSError:
            return default
        _ENV_FILE_CACHE[env_path] = (stamp, parsed)
    else:
        parsed = cached[1]

    file_val = parsed.get(name, "").strip()
    return file_val if file_val else default


def _is_env_configured(*var_names: str) -> bool:
    for name in var_names:
        val = _read_env_setting(name)
        if not val or val.startswith("replace_with_"):
            return False
    return True


def parse_company_filter_terms(company_filter: str | None) -> list[str]:
    raw = " ".join((company_filter or "").split()).strip()
    if not raw or raw.lower() in {"any", "all", "none"}:
        return []
    return [part.strip() for part in raw.split(",") if part.strip()]


def matches_company_filter(company_name: str | None, company_filter: str | None) -> bool:
    terms = parse_company_filter_terms(company_filter)
    if not terms:
        return True

    comp_raw = " ".join((company_name or "").split()).strip().lower()
    if not comp_raw:
        return False
    comp_alnum = re.sub(r"[^a-z0-9]+", "", comp_raw)

    for term in terms:
        t_low = term.lower()
        variants = _COMPANY_ALIASES.get(t_low, (t_low,))
        for variant in variants:
            v_alnum = re.sub(r"[^a-z0-9]+", "", variant)
            if not v_alnum:
                continue
            if len(v_alnum) <= 4:
                if re.search(rf"\b{re.escape(variant)}\b", comp_raw) or comp_alnum == v_alnum:
                    return True
            elif variant in comp_raw or v_alnum in comp_alnum:
                return True
    return False
