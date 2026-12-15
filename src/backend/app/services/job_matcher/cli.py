# app/services/job_matcher/cli.py
from __future__ import annotations

import argparse
import asyncio
import json
from datetime import datetime
from pathlib import Path

from app.services.job_matcher.exporters.excel_exporter import (
    build_match_workbook_bytes,
    save_workbook_safely,
)
from app.services.job_matcher.orchestrator import run_job_match_workflow
from app.services.job_matcher.schemas import (
    MatchRunRequest,
    SearchCriteria,
    UserPreferences,
)


def _parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="HireLoop Job Discovery, Resume Matching & Excel Export CLI")
    p.add_argument("--resume", required=True, help="Path to plain-text or Markdown resume file")
    p.add_argument(
        "--provider",
        default="career_engine",
        choices=[
            "auto",
            "all_portals",
            "fast_portals",
            "career_engine",
            "adzuna",
            "theirstack",
            "serpapi_google_jobs",
            "apify_linkedin",
        ],
    )
    p.add_argument("--titles", default="Backend Engineer,Software Engineer,Python Intern")
    p.add_argument("--company", default=None, help="Optional company filter (e.g. Razorpay, Google)")
    p.add_argument("--max-results", type=int, default=50)
    p.add_argument("--location", default="India")
    p.add_argument("--country", default="in")
    p.add_argument("--work-arrangement", default="any", choices=["any", "remote", "hybrid", "onsite"])
    p.add_argument("--days", type=int, default=14)
    p.add_argument("--min-score", type=int, default=60)
    p.add_argument("--out-dir", default="./exports")
    return p.parse_args()


async def _main() -> None:
    args = _parse_args()
    resume_text = Path(args.resume).read_text(encoding="utf-8")
    req = MatchRunRequest(
        provider=args.provider,
        criteria=SearchCriteria(
            titles=[t.strip() for t in args.titles.split(",") if t.strip()],
            location=args.location,
            country_code=args.country,
            work_arrangement=args.work_arrangement,
            posted_within_days=args.days,
            max_results=max(1, min(args.max_results, 100)),
            company_filter=args.company,
        ),
        preferences=UserPreferences(
            preferred_locations=[args.location],
            work_arrangement=args.work_arrangement,
        ),
        min_score=args.min_score,
    )
    result = await run_job_match_workflow(req, resume_text=resume_text)
    xlsx_bytes = build_match_workbook_bytes(result)
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    saved_path = save_workbook_safely(xlsx_bytes, Path(args.out_dir), prefix=f"hireloop_matches_{stamp}")
    print(
        json.dumps(
            {
                "exported_file": str(saved_path),
                "total_evaluated": result.total_evaluated,
                "shortlisted_count": result.shortlisted_count,
                "below_threshold_count": result.below_threshold_count,
                "warnings": result.warnings,
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    asyncio.run(_main())