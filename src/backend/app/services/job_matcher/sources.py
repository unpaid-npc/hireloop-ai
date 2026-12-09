from __future__ import annotations

import os
import re
from pathlib import Path
from typing import Any, Protocol
from urllib.parse import quote_plus, urlparse

import httpx

from app.services.career_ops_client import CareerOpsError, get_career_ops_client
from app.services.job_matcher.normalizer import infer_work_arrangement
from app.services.job_matcher.schemas import JobRecord, ProviderName, SearchCriteria

DEFAULT_APIFY_LINKEDIN_ACTOR_ID = "curious_coder~linkedin-jobs-scraper"
_BACKEND_ENV_FILE = Path(__file__).resolve().parents[3] / ".env"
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
_LOW_SIGNAL_AGGREGATOR_DOMAINS: tuple[str, ...] = (
    "myinternships.in",
    "bebee.",
    "jooble.",
    "learn4good.",
    "grabjobs.",
    "whatjobs.",
    "trabajo.",
)
_LOW_SIGNAL_CAP_PER_DOMAIN = 4
_PREFERRED_PORTAL_RULES: tuple[tuple[str, tuple[str, ...], str], ...] = (
    ("linkedin", ("linkedin.com",), "via LinkedIn"),
    ("naukri", ("naukri.com",), "via Naukri"),
    ("internshala", ("internshala.com",), "via Internshala"),
    ("unstop", ("unstop.com",), "via Unstop"),
    ("wellfound", ("wellfound.com", "angel.co"), "via Wellfound"),
)
_DIRECT_ATS_DOMAINS: tuple[str, ...] = (
    "greenhouse.io",
    "lever.co",
    "ashbyhq.com",
    "smartrecruiters.com",
    "myworkdayjobs.com",
    "workable.com",
)
_SECONDARY_QUALITY_PORTAL_RULES: tuple[tuple[str, tuple[str, ...], str], ...] = (
    ("indeed", ("indeed.",), "via Indeed"),
    ("instahyre", ("instahyre.com",), "via Instahyre"),
    ("foundit", ("foundit.", "monsterindia."), "via Foundit"),
    ("cutshort", ("cutshort.io",), "via Cutshort"),
    ("hirist", ("hirist.",), "via Hirist"),
)
_SERPAPI_SENIOR_TITLE_MARKERS: tuple[str, ...] = (
    "principal",
    "staff ",
    "director",
    "engineering manager",
    "vp ",
    "head of",
    "architect",
)
_CAREER_ENGINE_FRESHER_NEGATIVES: tuple[str, ...] = (
    "Senior",
    "Principal",
    "Staff",
    "Manager",
    "Director",
    "Lead",
    "Head of",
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
    {"name": "Razorpay", "careers_url": "https://job-boards.greenhouse.io/razorpaysoftwareprivatelimited", "provider": "greenhouse", "enabled": True},
    {"name": "Freshworks", "careers_url": "https://careers.smartrecruiters.com/freshworks", "provider": "smartrecruiters", "enabled": True},
    {"name": "Atlassian", "careers_url": "https://www.atlassian.com/company/careers/all-jobs", "provider": "atlassian", "enabled": True},
    {"name": "CRED", "careers_url": "https://jobs.lever.co/cred", "provider": "lever", "enabled": True},
    {"name": "Stripe", "careers_url": "https://job-boards.greenhouse.io/stripe", "provider": "greenhouse", "enabled": True},
]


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


def _read_env_setting(name: str, default: str = "") -> str:
    env_val = (os.getenv(name) or "").strip()
    if env_val:
        return env_val

    env_path = _BACKEND_ENV_FILE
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


class CareerEngineJobSource:
    """Default $0 adapter reusing HireLoop's existing stateless Career Engine (:8001)."""

    name = "career_engine"

    async def fetch_jobs(self, criteria: SearchCriteria) -> tuple[list[JobRecord], list[str]]:
        client = get_career_ops_client()
        companies = criteria.tracked_companies or DEFAULT_INDIA_ATS_COMPANIES
        positive = [t.strip() for t in [*criteria.titles, *criteria.keywords] if t and t.strip()]

        portals_config: dict[str, Any] = {
            "tracked_companies": companies,
            "job_boards": [],
        }
        options: dict[str, Any] = {"run_repost_detector": True}
        if criteria.posted_within_days < 30:
            portals_config["max_posting_age_days"] = criteria.posted_within_days
            options["since_days"] = criteria.posted_within_days

        negative = ["Recruiter", "Sales"]
        if criteria.experience_level == "fresher":
            negative.extend(_CAREER_ENGINE_FRESHER_NEGATIVES)
        if positive or criteria.experience_level == "fresher":
            portals_config["title_filter"] = {"positive": positive, "negative": negative}

        raw_loc = (criteria.location or "").strip()
        loc_lower = raw_loc.lower()
        if raw_loc and loc_lower not in {"any", "anywhere", "all"}:
            if loc_lower in {"all india", "india"}:
                allow = list(INDIA_BROAD_LOCATIONS)
            elif loc_lower in {"delhi ncr", "ncr", "new delhi ncr"}:
                allow = ["Delhi", "New Delhi", "Gurgaon", "Gurugram", "Noida", "NCR"]
                if criteria.work_arrangement == "remote":
                    allow.append("Remote")
            else:
                allow = [raw_loc]
                if criteria.work_arrangement == "remote" and loc_lower != "remote":
                    allow.append("Remote")
            portals_config["location_filter"] = {"allow": allow, "remote_title_fallback": True}

        try:
            data = await client.scan_jobs(
                {
                    "portals_config": portals_config,
                    "prior_scan_history": [],
                    "options": options,
                },
                timeout_seconds=120.0,
            )
        except CareerOpsError as exc:
            raise JobSourceError(exc.error_code, exc.message, retryable=exc.retryable) from exc

        warnings: list[str] = []
        if data.get("partial_failure"):
            warnings.append(f"Partial scan failure on {len(data.get('errors') or [])} board(s).")

        records: list[JobRecord] = []
        for raw in (data.get("jobs") or [])[: criteria.max_results]:
            url = str(raw.get("url") or "").strip()
            if not url:
                continue
            sal = raw.get("salary")
            sal_str = str(sal).strip() if sal not in (None, "") else None
            records.append(
                JobRecord(
                    provider=f"career_engine:{raw.get('source_provider') or 'ats'}",
                    provider_job_id=str(raw.get("canonical_key") or url),
                    title=str(raw.get("title") or "Untitled Role"),
                    company=str(raw.get("company") or "Unknown"),
                    location=str(raw.get("location") or "Not specified"),
                    work_arrangement=infer_work_arrangement(
                        raw.get("workplace_type"), str(raw.get("location") or ""), str(raw.get("title") or "")
                    ),
                    salary=sal_str,
                    posted_at=str(raw.get("posted_at")) if raw.get("posted_at") else None,
                    job_url=url,
                    application_url=url,
                    description=str(raw.get("description")) if raw.get("description") else None,
                    source_metadata={
                        "trust_score": raw.get("trust_score"),
                        "liveness_status": raw.get("liveness_status", "unchecked"),
                    },
                )
            )
        return records, warnings


class AdzunaJobSource:
    """Optional Adzuna Jobs API adapter (requires ADZUNA_APP_ID & ADZUNA_APP_KEY)."""

    name = "adzuna"

    def __init__(self) -> None:
        self._app_id = _read_env_setting("ADZUNA_APP_ID")
        self._app_key = _read_env_setting("ADZUNA_APP_KEY")

    async def fetch_jobs(self, criteria: SearchCriteria) -> tuple[list[JobRecord], list[str]]:
        if not self._app_id or not self._app_key or self._app_id.startswith("replace_with_"):
            raise JobSourceError(
                "PROVIDER_NOT_CONFIGURED",
                "Adzuna credentials missing. Set ADZUNA_APP_ID and ADZUNA_APP_KEY in .env.",
            )
        query = " ".join([*criteria.titles, *criteria.keywords]).strip() or "Software Engineer"
        country = criteria.country_code.lower()
        per_page = min(criteria.max_results, 50)
        url = f"https://api.adzuna.com/v1/api/jobs/{country}/search/1"
        params: dict[str, Any] = {
            "app_id": self._app_id,
            "app_key": self._app_key,
            "what": query,
            "results_per_page": per_page,
            "max_days_old": criteria.posted_within_days,
            "content-type": "application/json",
        }
        if criteria.location and criteria.location.lower() not in {"any", "anywhere", "all", "india"}:
            params["where"] = criteria.location

        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                resp = await client.get(url, params=params)
            if resp.status_code == 429:
                raise JobSourceError("PROVIDER_RATE_LIMITED", "Adzuna API rate limit reached.", retryable=True)
            if resp.status_code in {401, 403}:
                raise JobSourceError("PROVIDER_AUTH_FAILED", "Invalid Adzuna credentials.")
            resp.raise_for_status()
            payload = resp.json()
        except httpx.HTTPError as exc:
            raise JobSourceError(
                "PROVIDER_UPSTREAM_ERROR",
                f"Adzuna API request failed: {exc}",
                retryable=True,
            ) from exc

        records: list[JobRecord] = []
        for item in (payload.get("results") or [])[: criteria.max_results]:
            redirect_url = str(item.get("redirect_url") or "").strip()
            if not redirect_url:
                continue
            s_min, s_max = item.get("salary_min"), item.get("salary_max")
            salary = f"{int(s_min)} - {int(s_max)}" if s_min and s_max else (str(int(s_min or s_max)) if (s_min or s_max) else None)
            loc = (item.get("location") or {}).get("display_name") or "Not specified"
            comp = (item.get("company") or {}).get("display_name") or "Unknown"
            records.append(
                JobRecord(
                    provider="adzuna",
                    provider_job_id=str(item.get("id") or redirect_url),
                    title=str(item.get("title") or "Untitled Role"),
                    company=str(comp),
                    location=str(loc),
                    work_arrangement=infer_work_arrangement(None, str(loc), str(item.get("title") or "")),
                    salary=salary,
                    posted_at=str(item.get("created") or "")[:10] or None,
                    job_url=redirect_url,
                    application_url=redirect_url,
                    description=str(item.get("description") or "") or None,
                    source_metadata={"attribution": "Jobs by Adzuna"},
                )
            )
        return records, ["Adzuna returns JD snippets; display 'Jobs by Adzuna' attribution per ToS."]


class TheirStackJobSource:
    """Optional TheirStack API adapter (requires THEIRSTACK_API_KEY; 1 credit/job)."""

    name = "theirstack"

    def __init__(self) -> None:
        self._api_key = _read_env_setting("THEIRSTACK_API_KEY")

    async def fetch_jobs(self, criteria: SearchCriteria) -> tuple[list[JobRecord], list[str]]:
        if not self._api_key or self._api_key.startswith("replace_with_"):
            raise JobSourceError(
                "PROVIDER_NOT_CONFIGURED",
                "TheirStack API key missing. Set THEIRSTACK_API_KEY in .env.",
            )
        body: dict[str, Any] = {
            "posted_at_max_age_days": criteria.posted_within_days,
            "job_country_code_or": [criteria.country_code.upper()],
            "limit": min(criteria.max_results, 25),
        }
        if criteria.titles or criteria.keywords:
            body["job_title_or"] = [*criteria.titles, *criteria.keywords]
        if criteria.work_arrangement == "remote":
            body["remote"] = True

        headers = {"Authorization": f"Bearer {self._api_key}", "Content-Type": "application/json"}
        try:
            async with httpx.AsyncClient(timeout=25.0) as client:
                resp = await client.post("https://api.theirstack.com/v1/jobs/search", json=body, headers=headers)
            if resp.status_code == 429:
                raise JobSourceError("PROVIDER_RATE_LIMITED", "TheirStack rate limit or credit cap hit.", retryable=True)
            if resp.status_code in {401, 403}:
                raise JobSourceError("PROVIDER_AUTH_FAILED", "Invalid THEIRSTACK_API_KEY.")
            resp.raise_for_status()
            payload = resp.json()
        except httpx.HTTPError as exc:
            raise JobSourceError(
                "PROVIDER_UPSTREAM_ERROR",
                f"TheirStack API request failed: {exc}",
                retryable=True,
            ) from exc

        records: list[JobRecord] = []
        for item in payload.get("data") or []:
            url = str(item.get("final_url") or item.get("url") or "").strip()
            if not url:
                continue
            loc = str(item.get("location") or item.get("country") or "Not specified")
            mode = "remote" if item.get("remote") is True else ("hybrid" if item.get("hybrid") is True else None)
            records.append(
                JobRecord(
                    provider="theirstack",
                    provider_job_id=str(item.get("id") or url),
                    title=str(item.get("job_title") or "Untitled Role"),
                    company=str(item.get("company") or "Unknown"),
                    location=loc,
                    work_arrangement=infer_work_arrangement(mode, loc, str(item.get("job_title") or "")),
                    salary=str(item.get("salary_string")) if item.get("salary_string") else None,
                    posted_at=str(item.get("date_posted") or "")[:10] or None,
                    job_url=url,
                    application_url=str(item.get("final_url") or url),
                    description=str(item.get("description") or "") or None,
                    source_metadata={"source_url": item.get("source_url")},
                )
            )
        return records, []


def _extract_hostname(url: str) -> str:
    try:
        return (urlparse(url).hostname or "").lower()
    except ValueError:
        return ""


def _low_signal_domain_key(url: str, via_text: str = "") -> str | None:
    host = _extract_hostname(url)
    via_lower = via_text.lower()
    if "myinternships.in" in host or "myinternships" in via_lower:
        return "myinternships.in"
    for domain_marker in _LOW_SIGNAL_AGGREGATOR_DOMAINS:
        if domain_marker in host or domain_marker.rstrip(".") in via_lower:
            return domain_marker.rstrip(".")
    return None


def _clean_option_via_label(opt_title: str, host: str) -> str:
    title_lower = opt_title.lower()
    for kw, domains, canonical_via in (
        *_PREFERRED_PORTAL_RULES,
        *_SECONDARY_QUALITY_PORTAL_RULES,
    ):
        if any(d in host for d in domains) or kw in title_lower:
            return canonical_via
    cleaned_title = re.sub(
        r"^apply\s+(?:directly\s+)?(?:on|at)\s+",
        "",
        opt_title.strip(),
        flags=re.IGNORECASE,
    ).strip()
    if cleaned_title:
        return (
            cleaned_title
            if cleaned_title.lower().startswith("via ")
            else f"via {cleaned_title}"
        )
    if any(d in host for d in _DIRECT_ATS_DOMAINS):
        return "via Company Careers"
    if host:
        return f"via {host.removeprefix('www.')}"
    return "via Company Site"


def _score_serpapi_apply_option(link: str, opt_title: str) -> int:
    if _low_signal_domain_key(link, opt_title) is not None:
        return 30
    host = _extract_hostname(link)
    title_lower = opt_title.lower()
    for idx, (kw, domains, _canonical_via) in enumerate(_PREFERRED_PORTAL_RULES):
        if any(d in host for d in domains) or kw in title_lower:
            return idx
    if any(d in host for d in _DIRECT_ATS_DOMAINS):
        return 5
    for idx, (kw, domains, _canonical_via) in enumerate(_SECONDARY_QUALITY_PORTAL_RULES):
        if any(d in host for d in domains) or kw in title_lower:
            return 10 + idx
    return 8


def _select_preferred_serpapi_apply_option(
    apply_options: Any,
    raw_via: Any,
) -> tuple[str, Any]:
    valid: list[tuple[int, str, str]] = []
    if isinstance(apply_options, list):
        for idx, entry in enumerate(apply_options):
            if not isinstance(entry, dict):
                continue
            link = str(entry.get("link") or "").strip()
            if not link:
                continue
            title = str(entry.get("title") or "").strip()
            valid.append((idx, link, title))

    if not valid:
        return "", raw_via

    best_idx, best_link, best_title = min(
        valid,
        key=lambda item: (_score_serpapi_apply_option(item[1], item[2]), item[0]),
    )
    raw_via_str = str(raw_via).strip() if raw_via is not None and str(raw_via).strip() else ""
    switched_away_from_low_signal = (
        _low_signal_domain_key("", raw_via_str) is not None
        and _low_signal_domain_key(best_link, best_title) is None
    )
    if best_idx > 0 or not raw_via_str or switched_away_from_low_signal:
        return best_link, _clean_option_via_label(best_title, _extract_hostname(best_link))
    return best_link, raw_via


def _rebalance_serpapi_records(records: list[JobRecord]) -> list[JobRecord]:
    high_signal: list[JobRecord] = []
    low_signal: list[tuple[str, JobRecord]] = []
    for rec in records:
        via_str = str((rec.source_metadata or {}).get("via") or "")
        low_key = _low_signal_domain_key(rec.application_url or rec.job_url, via_str)
        if low_key is None:
            high_signal.append(rec)
        else:
            low_signal.append((low_key, rec))

    unique_low_domains = {k for k, _ in low_signal}
    has_other_sources = bool(high_signal) or len(unique_low_domains) > 1
    if not has_other_sources:
        return records

    balanced = list(high_signal)
    low_counts: dict[str, int] = {}
    for domain_key, rec in low_signal:
        seen = low_counts.get(domain_key, 0)
        if seen < _LOW_SIGNAL_CAP_PER_DOMAIN:
            low_counts[domain_key] = seen + 1
            balanced.append(rec)
    return balanced


class SerpApiGoogleJobsSource:
    """Optional SerpApi Google Jobs adapter (requires SERPAPI_API_KEY)."""

    name = "serpapi_google_jobs"

    def __init__(self) -> None:
        self._api_key = _read_env_setting("SERPAPI_API_KEY")

    async def fetch_jobs(self, criteria: SearchCriteria) -> tuple[list[JobRecord], list[str]]:
        if not self._api_key or self._api_key.startswith("replace_with_"):
            raise JobSourceError(
                "PROVIDER_NOT_CONFIGURED",
                "SerpApi key missing. Set SERPAPI_API_KEY in .env.",
            )
        norm_location, add_remote_kw = _normalize_india_search_location(criteria.location)
        q_parts = [t.strip() for t in [*criteria.titles, *criteria.keywords] if t and t.strip()]
        if (criteria.work_arrangement == "remote" or add_remote_kw) and not any(
            p.lower() == "remote" for p in q_parts
        ):
            q_parts.append("remote")
        q_str = " ".join(q_parts).strip() or "Software Engineer"
        if criteria.experience_level == "fresher" and not any(
            marker in q_str.lower() for marker in _EXPERIENCE_QUERY_MARKERS
        ):
            q_str = f"{q_str} fresher OR junior OR intern"
        params: dict[str, Any] = {
            "engine": "google_jobs",
            "q": q_str,
            "location": norm_location,
            "gl": criteria.country_code.lower(),
            "hl": "en",
            "api_key": self._api_key,
        }
        warnings: list[str] = []
        raw_items: list[dict[str, Any]] = []
        try:
            async with httpx.AsyncClient(timeout=25.0) as client:
                resp = await client.get("https://serpapi.com/search.json", params=params)
                if resp.status_code == 429:
                    raise JobSourceError("PROVIDER_RATE_LIMITED", "SerpApi monthly/rate limit hit.", retryable=True)
                if resp.status_code in {401, 403}:
                    raise JobSourceError("PROVIDER_AUTH_FAILED", "Invalid SERPAPI_API_KEY.")
                resp.raise_for_status()
                payload = resp.json()
                raw_items.extend(payload.get("jobs_results") or [])

                next_token = str(
                    (payload.get("serpapi_pagination") or {}).get("next_page_token") or ""
                ).strip()
                if criteria.max_results > 10 and len(raw_items) < criteria.max_results and next_token:
                    try:
                        page2_resp = await client.get(
                            "https://serpapi.com/search.json",
                            params={**params, "next_page_token": next_token},
                        )
                        if page2_resp.status_code == 200:
                            page2_payload = page2_resp.json()
                            raw_items.extend(page2_payload.get("jobs_results") or [])
                        else:
                            warnings.append(
                                f"SerpApi page 2 returned HTTP {page2_resp.status_code}; returning first page results."
                            )
                    except httpx.HTTPError:
                        warnings.append("SerpApi page 2 timed out or failed; returning first page results.")
        except httpx.HTTPError as exc:
            safe_err = _redact_secret(str(exc), self._api_key)
            raise JobSourceError(
                "PROVIDER_UPSTREAM_ERROR",
                f"SerpApi request failed: {safe_err}",
                retryable=True,
            ) from exc

        records: list[JobRecord] = []
        for item in raw_items:
            apply_url, resolved_via = _select_preferred_serpapi_apply_option(
                item.get("apply_options"),
                item.get("via"),
            )
            share_url = str(item.get("share_link") or apply_url or "").strip()
            if not share_url:
                continue
            ext = item.get("detected_extensions") or {}
            mode = "remote" if ext.get("work_from_home") else None
            records.append(
                JobRecord(
                    provider="serpapi_google_jobs",
                    provider_job_id=str(item.get("job_id") or share_url),
                    title=str(item.get("title") or "Untitled Role"),
                    company=str(item.get("company_name") or "Unknown"),
                    location=str(item.get("location") or "Not specified"),
                    work_arrangement=infer_work_arrangement(mode, str(item.get("location") or ""), str(item.get("title") or "")),
                    salary=str(ext.get("salary")) if ext.get("salary") else None,
                    posted_at=str(ext.get("posted_at")) if ext.get("posted_at") else None,
                    job_url=share_url,
                    application_url=apply_url or share_url,
                    description=str(item.get("description") or "") or None,
                    source_metadata={"via": resolved_via},
                )
            )
        if criteria.experience_level == "fresher":
            non_senior = [
                rec
                for rec in records
                if not any(
                    marker in rec.title.lower()
                    for marker in _SERPAPI_SENIOR_TITLE_MARKERS
                )
            ]
            if non_senior:
                records = non_senior
        records = _rebalance_serpapi_records(records)
        return records[: criteria.max_results], warnings


class ApifyLinkedInJobSource:
    """Optional managed Apify LinkedIn public guest search adapter (never uses personal cookies/logins)."""

    name = "apify_linkedin"

    def __init__(self) -> None:
        self._token = _read_env_setting("APIFY_TOKEN")
        raw_actor = _read_env_setting("APIFY_LINKEDIN_ACTOR_ID") or DEFAULT_APIFY_LINKEDIN_ACTOR_ID
        self._actor_id = raw_actor.replace("/", "~")

    @staticmethod
    def _format_salary(raw_salary: Any) -> str | None:
        if raw_salary is None:
            return None
        if isinstance(raw_salary, list):
            parts = [str(p).strip() for p in raw_salary if p not in (None, "") and str(p).strip()]
            return " - ".join(parts) if parts else None
        if isinstance(raw_salary, dict):
            s_min = raw_salary.get("min") or raw_salary.get("minSalary")
            s_max = raw_salary.get("max") or raw_salary.get("maxSalary")
            if s_min and s_max:
                return f"{s_min} - {s_max}"
            val = s_min or s_max or raw_salary.get("text")
            return str(val).strip() if val else None
        text = str(raw_salary).strip()
        return text or None

    async def fetch_jobs(self, criteria: SearchCriteria) -> tuple[list[JobRecord], list[str]]:
        if not self._token or self._token.startswith("replace_with_"):
            raise JobSourceError(
                "PROVIDER_NOT_CONFIGURED",
                "Set APIFY_TOKEN in .env to fetch LinkedIn jobs via Apify.",
            )

        norm_location, add_remote_kw = _normalize_india_search_location(criteria.location)
        q_parts = [t.strip() for t in [*criteria.titles, *criteria.keywords] if t and t.strip()]
        if (criteria.work_arrangement == "remote" or add_remote_kw) and not any(
            p.lower() == "remote" for p in q_parts
        ):
            q_parts.append("remote")
        keywords = " ".join(q_parts).strip() or "Software Engineer"
        if criteria.experience_level == "fresher" and not any(
            marker in keywords.lower() for marker in _EXPERIENCE_QUERY_MARKERS
        ):
            keywords = f"{keywords} intern entry level"
        limit_per_source = max(1, min(criteria.max_results, 15))
        date_posted = "pastWeek" if criteria.posted_within_days <= 7 else "pastMonth"
        tpr_param = "&f_TPR=r604800" if date_posted == "pastWeek" else "&f_TPR=r2592000"
        exp_filter = "&f_E=1%2C2" if criteria.experience_level == "fresher" else ""
        public_search_url = (
            f"https://www.linkedin.com/jobs/search/?keywords={quote_plus(keywords)}"
            f"&location={quote_plus(norm_location)}{tpr_param}{exp_filter}"
        )
        actor_input: dict[str, Any] = {
            "keywords": keywords,
            "location": norm_location,
            "limitPerSource": limit_per_source,
            "scrapeCompany": False,
            "datePosted": date_posted,
            "urls": [public_search_url],
        }
        endpoint = f"https://api.apify.com/v2/acts/{self._actor_id}/run-sync-get-dataset-items"

        try:
            async with httpx.AsyncClient(timeout=95.0) as client:
                resp = await client.post(
                    endpoint,
                    params={"token": self._token},
                    json=actor_input,
                )
            if resp.status_code == 429:
                raise JobSourceError(
                    "PROVIDER_RATE_LIMITED",
                    "Apify API rate limit or compute quota reached.",
                    retryable=True,
                )
            if resp.status_code in {401, 403}:
                raise JobSourceError(
                    "PROVIDER_AUTH_FAILED",
                    "Invalid APIFY_TOKEN or unauthorized Apify actor access.",
                )
            resp.raise_for_status()
            payload = resp.json()
        except httpx.HTTPError as exc:
            safe_err = _redact_secret(str(exc), self._token)
            raise JobSourceError(
                "PROVIDER_UPSTREAM_ERROR",
                f"Apify API request failed: {safe_err}",
                retryable=True,
            ) from exc

        items: list[Any]
        if isinstance(payload, list):
            items = payload
        elif isinstance(payload, dict):
            items = list(payload.get("items") or payload.get("data") or [])
        else:
            items = []

        records: list[JobRecord] = []
        for idx, item in enumerate(items[: criteria.max_results]):
            if not isinstance(item, dict):
                continue
            job_url = str(
                item.get("jobUrl")
                or item.get("link")
                or item.get("url")
                or item.get("applyUrl")
                or ""
            ).strip()
            if not job_url:
                continue
            apply_url = str(item.get("applyUrl") or "").strip() or job_url
            title = str(item.get("title") or "Untitled Role").strip() or "Untitled Role"
            company = str(item.get("companyName") or item.get("company") or "Unknown").strip() or "Unknown"
            location = str(item.get("location") or norm_location or "Not specified").strip() or "Not specified"
            desc = str(item.get("descriptionText") or item.get("description") or "").strip() or None
            posted_at = str(item.get("postedAt") or item.get("publishedAt") or "").strip() or None
            salary = self._format_salary(item.get("salary") or item.get("salaryInfo"))
            raw_mode = str(item.get("workplaceType") or item.get("employmentType") or "").strip() or None

            records.append(
                JobRecord(
                    provider="apify_linkedin",
                    provider_job_id=str(item.get("id") or item.get("jobId") or job_url or idx),
                    title=title,
                    company=company,
                    location=location,
                    work_arrangement=infer_work_arrangement(raw_mode, location, title),
                    salary=salary,
                    posted_at=posted_at,
                    job_url=job_url,
                    application_url=apply_url,
                    description=desc,
                    source_metadata={"via": "LinkedIn (Apify)"},
                )
            )
        return records, []


def list_configured_job_sources() -> list[dict[str, Any]]:
    """Return status metadata for all supported job discovery sources in broad-India priority order."""
    return [
        {
            "id": "serpapi_google_jobs",
            "label": "Google Jobs - India Aggregator (LinkedIn, Naukri, Internshala, Indeed)",
            "configured": _is_env_configured("SERPAPI_API_KEY"),
            "covers_linkedin": True,
            "covers_all_india": True,
        },
        {
            "id": "apify_linkedin",
            "label": "LinkedIn Jobs (Managed Apify)",
            "configured": _is_env_configured("APIFY_TOKEN"),
            "covers_linkedin": True,
            "covers_all_india": True,
        },
        {
            "id": "adzuna",
            "label": "Adzuna India Jobs",
            "configured": _is_env_configured("ADZUNA_APP_ID", "ADZUNA_APP_KEY"),
            "covers_linkedin": False,
            "covers_all_india": True,
        },
        {
            "id": "theirstack",
            "label": "TheirStack Tech Jobs",
            "configured": _is_env_configured("THEIRSTACK_API_KEY"),
            "covers_linkedin": False,
            "covers_all_india": True,
        },
        {
            "id": "career_engine",
            "label": "Direct ATS Boards (Razorpay, Freshworks, Atlassian, CRED, Stripe)",
            "configured": True,
            "covers_linkedin": False,
            "covers_all_india": False,
        },
    ]


def resolve_default_broad_provider() -> ProviderName:
    """Pick the highest-priority configured broad India job provider."""
    priority: tuple[ProviderName, ...] = (
        "serpapi_google_jobs",
        "apify_linkedin",
        "adzuna",
        "theirstack",
        "career_engine",
    )
    configured_ids = {
        str(entry["id"]) for entry in list_configured_job_sources() if entry.get("configured")
    }
    for candidate in priority:
        if candidate in configured_ids:
            return candidate
    return "career_engine"


def build_job_source(provider: str) -> JobSource:
    registry: dict[str, type[Any]] = {
        "career_engine": CareerEngineJobSource,
        "adzuna": AdzunaJobSource,
        "theirstack": TheirStackJobSource,
        "serpapi_google_jobs": SerpApiGoogleJobsSource,
        "apify_linkedin": ApifyLinkedInJobSource,
    }
    cls = registry.get(provider)
    if cls is None:
        raise JobSourceError("UNKNOWN_PROVIDER", f"Unsupported provider: {provider}")
    return cls()