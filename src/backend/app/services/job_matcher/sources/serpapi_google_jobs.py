from __future__ import annotations

import re
from typing import Any
from urllib.parse import urlparse

import httpx

from app.services.job_matcher.normalizer import infer_work_arrangement
from app.services.job_matcher.schemas import JobRecord, SearchCriteria
from app.services.job_matcher.sources.base import (
    _EXPERIENCE_QUERY_MARKERS,
    JobSourceError,
    _normalize_india_search_location,
    _read_env_setting,
    _redact_secret,
    matches_company_filter,
    parse_company_filter_terms,
)

_MAX_SERPAPI_PAGES = 6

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
_PORTAL_QUERY_LABELS: dict[str, tuple[str, tuple[str, ...]]] = {
    "linkedin": ("LinkedIn", ("linkedin.com", "linkedin")),
    "naukri": ("Naukri", ("naukri.com", "naukri")),
    "indeed": ("Indeed", ("indeed.", "indeed")),
    "internshala": ("Internshala", ("internshala.com", "internshala")),
    "unstop": ("Unstop", ("unstop.com", "unstop")),
    "wellfound": ("Wellfound", ("wellfound.com", "angel.co", "wellfound")),
    "instahyre": ("Instahyre", ("instahyre.com", "instahyre")),
    "foundit": ("Foundit", ("foundit.", "monsterindia.", "foundit")),
}


def _normalize_portal_preference(raw_pref: str | None) -> str | None:
    cleaned = " ".join((raw_pref or "").split()).strip().lower()
    if not cleaned or cleaned in {"all", "any", "all portals", "none"}:
        return None
    for key in _PORTAL_QUERY_LABELS:
        if key in cleaned:
            return key
    return cleaned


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


def _matches_portal_preference(url: str, label_text: str, portal_pref: str | None) -> bool:
    if not portal_pref:
        return False
    host = _extract_hostname(url)
    label_lower = label_text.lower()
    meta = _PORTAL_QUERY_LABELS.get(portal_pref)
    markers = meta[1] if meta else (portal_pref,)
    return any(m in host or m in label_lower for m in markers)


def _score_serpapi_apply_option(
    link: str,
    opt_title: str,
    portal_preference: str | None = None,
) -> int:
    if portal_preference and _matches_portal_preference(link, opt_title, portal_preference):
        return -1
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
    *,
    portal_preference: str | None = None,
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
        key=lambda item: (
            _score_serpapi_apply_option(item[1], item[2], portal_preference),
            item[0],
        ),
    )
    raw_via_str = str(raw_via).strip() if raw_via is not None and str(raw_via).strip() else ""
    switched_away_from_low_signal = (
        _low_signal_domain_key("", raw_via_str) is not None
        and _low_signal_domain_key(best_link, best_title) is None
    )
    if best_idx > 0 or not raw_via_str or switched_away_from_low_signal:
        return best_link, _clean_option_via_label(best_title, _extract_hostname(best_link))
    return best_link, raw_via


def _scaled_low_signal_cap(max_results: int) -> int:
    return max(
        _LOW_SIGNAL_CAP_PER_DOMAIN,
        min(8, (max_results * _LOW_SIGNAL_CAP_PER_DOMAIN) // 25),
    )


def _rebalance_serpapi_records(
    records: list[JobRecord],
    *,
    max_results: int = 25,
) -> list[JobRecord]:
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

    cap_per_domain = _scaled_low_signal_cap(max_results)
    balanced = list(high_signal)
    low_counts: dict[str, int] = {}
    for domain_key, rec in low_signal:
        seen = low_counts.get(domain_key, 0)
        if seen < cap_per_domain:
            low_counts[domain_key] = seen + 1
            balanced.append(rec)
    return balanced


def _convert_serpapi_items(
    raw_items: list[Any],
    *,
    portal_preference: str | None = None,
) -> list[JobRecord]:
    records: list[JobRecord] = []
    for item in raw_items:
        if not isinstance(item, dict):
            continue
        apply_url, resolved_via = _select_preferred_serpapi_apply_option(
            item.get("apply_options"),
            item.get("via"),
            portal_preference=portal_preference,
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
                work_arrangement=infer_work_arrangement(
                    mode, str(item.get("location") or ""), str(item.get("title") or "")
                ),
                salary=str(ext.get("salary")) if ext.get("salary") else None,
                posted_at=str(ext.get("posted_at")) if ext.get("posted_at") else None,
                job_url=share_url,
                application_url=apply_url or share_url,
                description=str(item.get("description") or "") or None,
                source_metadata={"via": resolved_via},
            )
        )
    return records


def _filter_fresher_records(records: list[JobRecord], experience_level: str) -> list[JobRecord]:
    if experience_level != "fresher":
        return records
    non_senior = [
        rec
        for rec in records
        if not any(marker in rec.title.lower() for marker in _SERPAPI_SENIOR_TITLE_MARKERS)
    ]
    return non_senior if non_senior else records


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
        company_terms = parse_company_filter_terms(criteria.company_filter)
        portal_pref = _normalize_portal_preference(criteria.portal_preference)

        q_parts = [t.strip() for t in [*criteria.titles, *criteria.keywords] if t and t.strip()]
        if company_terms:
            company_clause = (
                company_terms[0]
                if len(company_terms) == 1
                else f"({' OR '.join(company_terms)})"
            )
            joined_lower = " ".join(q_parts).lower()
            if not all(term.lower() in joined_lower for term in company_terms):
                q_parts.insert(0, company_clause)

        if (criteria.work_arrangement == "remote" or add_remote_kw) and not any(
            p.lower() == "remote" for p in q_parts
        ):
            q_parts.append("remote")

        q_str = " ".join(q_parts).strip() or "Software Engineer"
        if criteria.experience_level == "fresher" and not any(
            marker in q_str.lower() for marker in _EXPERIENCE_QUERY_MARKERS
        ):
            q_str = f"{q_str} fresher OR junior OR intern"

        if portal_pref:
            portal_label = _PORTAL_QUERY_LABELS.get(
                portal_pref, (portal_pref.capitalize(), (portal_pref,))
            )[0]
            if portal_label.lower() not in q_str.lower():
                q_str = f"{q_str} {portal_label}"

        params: dict[str, Any] = {
            "engine": "google_jobs",
            "q": q_str,
            "location": norm_location,
            "gl": criteria.country_code.lower(),
            "hl": "en",
            "api_key": self._api_key,
        }
        warnings: list[str] = []
        records: list[JobRecord] = []
        seen_tokens: set[str] = set()

        try:
            async with httpx.AsyncClient(timeout=25.0) as client:
                resp = await client.get("https://serpapi.com/search.json", params=params)
                if resp.status_code == 429:
                    raise JobSourceError(
                        "PROVIDER_RATE_LIMITED",
                        "SerpApi monthly/rate limit hit.",
                        retryable=True,
                    )
                if resp.status_code in {401, 403}:
                    raise JobSourceError("PROVIDER_AUTH_FAILED", "Invalid SERPAPI_API_KEY.")
                resp.raise_for_status()
                current_payload = resp.json()
                records.extend(
                    _convert_serpapi_items(
                        current_payload.get("jobs_results") or [],
                        portal_preference=portal_pref,
                    )
                )

                for page_num in range(2, _MAX_SERPAPI_PAGES + 1):
                    effective_now = _filter_fresher_records(records, criteria.experience_level)
                    if len(effective_now) >= criteria.max_results:
                        break
                    next_token = str(
                        (current_payload.get("serpapi_pagination") or {}).get("next_page_token")
                        or ""
                    ).strip()
                    if not next_token or next_token in seen_tokens:
                        break
                    seen_tokens.add(next_token)

                    try:
                        page_resp = await client.get(
                            "https://serpapi.com/search.json",
                            params={**params, "next_page_token": next_token},
                        )
                        if page_resp.status_code != 200:
                            warnings.append(
                                f"SerpApi page {page_num} returned HTTP {page_resp.status_code}; returning partial results."
                            )
                            break
                        current_payload = page_resp.json()
                        page_items = current_payload.get("jobs_results") or []
                        if not page_items:
                            break
                        records.extend(
                            _convert_serpapi_items(
                                page_items,
                                portal_preference=portal_pref,
                            )
                        )
                    except httpx.HTTPError:
                        warnings.append(
                            f"SerpApi page {page_num} timed out or failed; returning partial results."
                        )
                        break
        except httpx.HTTPError as exc:
            safe_err = _redact_secret(str(exc), self._api_key)
            raise JobSourceError(
                "PROVIDER_UPSTREAM_ERROR",
                f"SerpApi request failed: {safe_err}",
                retryable=True,
            ) from exc

        records = _filter_fresher_records(records, criteria.experience_level)
        records = _rebalance_serpapi_records(records, max_results=criteria.max_results)

        if portal_pref:
            records.sort(
                key=lambda rec: (
                    0
                    if _matches_portal_preference(
                        rec.application_url or rec.job_url,
                        str((rec.source_metadata or {}).get("via") or ""),
                        portal_pref,
                    )
                    else 1
                )
            )

        if company_terms:
            records.sort(
                key=lambda rec: (
                    0 if matches_company_filter(rec.company, criteria.company_filter) else 1
                )
            )

        return records[: criteria.max_results], warnings
