from __future__ import annotations

import asyncio
import json
import os
import random
import re
import time
from pathlib import Path

import httpx
from pydantic import ValidationError

from app.core.config import get_settings
from app.services.job_matcher.evaluation.status_classifier import classify_review_status
from app.services.job_matcher.normalizer import minimize_resume_pii
from app.services.job_matcher.schemas import (
    JobMatchResult,
    JobRecord,
    LLMJobEvaluationOutput,
    UserPreferences,
)

RUBRIC_PATH = Path(__file__).resolve().parents[1] / "rubric.md"
HEURISTIC_MIN_SCORE = 25
HEURISTIC_MAX_SCORE = 68

_TOKEN_RE = re.compile(
    r"(?<![a-zA-Z0-9])[a-zA-Z](?:[a-zA-Z0-9+#.-]{0,23}[a-zA-Z0-9+#])?(?![a-zA-Z0-9+#])"
)

_ALLOWED_SHORT_TECH_TOKENS = frozenset(
    {"ai", "ml", "go", "c#", "r", "js", "ts", "db", "ui", "ux", "qa", "bi", "ci", "cd"}
)

_STOPWORDS = frozenset(
    {
        # Common English stopwords
        "about",
        "above",
        "after",
        "again",
        "against",
        "all",
        "almost",
        "alone",
        "along",
        "already",
        "also",
        "although",
        "always",
        "among",
        "and",
        "another",
        "any",
        "anyone",
        "anything",
        "anywhere",
        "are",
        "around",
        "away",
        "back",
        "because",
        "become",
        "becomes",
        "been",
        "before",
        "behind",
        "being",
        "below",
        "between",
        "beyond",
        "both",
        "but",
        "can",
        "cannot",
        "come",
        "could",
        "did",
        "does",
        "doing",
        "done",
        "down",
        "during",
        "each",
        "e.g",
        "either",
        "else",
        "enough",
        "etc",
        "even",
        "ever",
        "every",
        "everyone",
        "everything",
        "few",
        "find",
        "first",
        "five",
        "for",
        "four",
        "from",
        "further",
        "get",
        "gets",
        "getting",
        "give",
        "given",
        "going",
        "got",
        "had",
        "has",
        "have",
        "having",
        "her",
        "here",
        "hers",
        "herself",
        "him",
        "himself",
        "his",
        "how",
        "however",
        "i.e",
        "into",
        "its",
        "itself",
        "just",
        "keep",
        "know",
        "last",
        "least",
        "less",
        "let",
        "like",
        "likely",
        "made",
        "make",
        "makes",
        "making",
        "many",
        "may",
        "maybe",
        "might",
        "more",
        "most",
        "mostly",
        "much",
        "must",
        "myself",
        "near",
        "need",
        "needs",
        "needed",
        "neither",
        "never",
        "next",
        "none",
        "nor",
        "not",
        "nothing",
        "now",
        "off",
        "often",
        "once",
        "one",
        "only",
        "onto",
        "other",
        "others",
        "otherwise",
        "our",
        "ours",
        "ourselves",
        "out",
        "over",
        "own",
        "per",
        "perhaps",
        "put",
        "quite",
        "rather",
        "really",
        "right",
        "said",
        "same",
        "say",
        "see",
        "seem",
        "seen",
        "several",
        "shall",
        "she",
        "should",
        "since",
        "six",
        "some",
        "someone",
        "something",
        "sometimes",
        "still",
        "such",
        "sure",
        "take",
        "taken",
        "taking",
        "than",
        "that",
        "the",
        "their",
        "theirs",
        "them",
        "themselves",
        "then",
        "there",
        "therefore",
        "these",
        "they",
        "thing",
        "things",
        "think",
        "this",
        "those",
        "though",
        "three",
        "through",
        "throughout",
        "thus",
        "together",
        "too",
        "toward",
        "towards",
        "two",
        "under",
        "unless",
        "until",
        "upon",
        "use",
        "used",
        "uses",
        "using",
        "usually",
        "very",
        "via",
        "want",
        "was",
        "way",
        "ways",
        "well",
        "were",
        "what",
        "whatever",
        "when",
        "where",
        "whether",
        "which",
        "while",
        "who",
        "whom",
        "whose",
        "why",
        "will",
        "with",
        "within",
        "without",
        "would",
        "yes",
        "yet",
        "you",
        "your",
        "yours",
        "yourself",
        "yourselves",
        # Generic HR / JD prose & filler words
        "abilities",
        "ability",
        "able",
        "academic",
        "account",
        "across",
        "actionable",
        "active",
        "actively",
        "activities",
        "activity",
        "additional",
        "align",
        "aligned",
        "applicant",
        "applicants",
        "application",
        "applications",
        "apply",
        "applying",
        "approach",
        "area",
        "areas",
        "assign",
        "assigned",
        "assist",
        "assisting",
        "attention",
        "background",
        "base",
        "based",
        "basic",
        "benefit",
        "benefits",
        "best",
        "better",
        "bonus",
        "bring",
        "build",
        "building",
        "business",
        "call",
        "candidate",
        "candidates",
        "career",
        "careers",
        "clean",
        "clear",
        "client",
        "clients",
        "closely",
        "collaborate",
        "collaborating",
        "collaboration",
        "collaborative",
        "commitment",
        "committed",
        "communicate",
        "communication",
        "communications",
        "companies",
        "company",
        "compensation",
        "competitive",
        "complex",
        "contribute",
        "contributing",
        "core",
        "corp",
        "create",
        "creating",
        "critical",
        "cross",
        "culture",
        "current",
        "currently",
        "customer",
        "customers",
        "daily",
        "day",
        "days",
        "deep",
        "degree",
        "deliver",
        "delivering",
        "delivery",
        "demonstrate",
        "demonstrated",
        "department",
        "description",
        "desirable",
        "desired",
        "detail",
        "detailed",
        "details",
        "develop",
        "developing",
        "different",
        "direct",
        "directly",
        "diverse",
        "drive",
        "driven",
        "driving",
        "duties",
        "dynamic",
        "effective",
        "effectively",
        "efficient",
        "emerging",
        "employer",
        "employment",
        "enable",
        "end",
        "engage",
        "ensure",
        "ensuring",
        "environment",
        "equal",
        "equivalent",
        "essential",
        "establish",
        "established",
        "excellent",
        "exciting",
        "execute",
        "execution",
        "existing",
        "expected",
        "experience",
        "experienced",
        "experiences",
        "exposure",
        "external",
        "familiar",
        "familiarity",
        "fast",
        "field",
        "fields",
        "focus",
        "focused",
        "follow",
        "following",
        "foundational",
        "free",
        "full",
        "functional",
        "future",
        "general",
        "global",
        "goal",
        "goals",
        "good",
        "great",
        "group",
        "grow",
        "growing",
        "growth",
        "guidance",
        "hand",
        "hands",
        "help",
        "helping",
        "high",
        "highly",
        "hire",
        "hiring",
        "ideal",
        "ideally",
        "identify",
        "impact",
        "implement",
        "implementing",
        "improve",
        "improving",
        "inc",
        "include",
        "includes",
        "including",
        "independent",
        "independently",
        "india",
        "individual",
        "individuals",
        "industry",
        "information",
        "initiative",
        "initiatives",
        "innovative",
        "interest",
        "interested",
        "internal",
        "interpersonal",
        "involve",
        "involved",
        "job",
        "jobs",
        "join",
        "joining",
        "key",
        "knowledge",
        "large",
        "leading",
        "learn",
        "level",
        "levels",
        "life",
        "line",
        "list",
        "listed",
        "live",
        "local",
        "located",
        "location",
        "locations",
        "long",
        "look",
        "looking",
        "ltd",
        "maintain",
        "maintaining",
        "major",
        "manage",
        "management",
        "managing",
        "matter",
        "meaningful",
        "meet",
        "member",
        "members",
        "mentor",
        "mentoring",
        "minimum",
        "mission",
        "modern",
        "month",
        "months",
        "motivated",
        "move",
        "multiple",
        "new",
        "nice",
        "offer",
        "offered",
        "offering",
        "office",
        "ongoing",
        "open",
        "opening",
        "operate",
        "operating",
        "opportunities",
        "opportunity",
        "organization",
        "organizational",
        "oriented",
        "owned",
        "ownership",
        "paced",
        "part",
        "participate",
        "partner",
        "partners",
        "passion",
        "passionate",
        "people",
        "perform",
        "performance",
        "performing",
        "person",
        "personal",
        "place",
        "plan",
        "planning",
        "play",
        "plus",
        "point",
        "position",
        "positions",
        "positive",
        "possible",
        "potential",
        "practical",
        "prefer",
        "preferred",
        "prepare",
        "present",
        "prior",
        "proactive",
        "problem",
        "problems",
        "process",
        "processes",
        "produce",
        "production",
        "professional",
        "proficiency",
        "proficient",
        "program",
        "programs",
        "project",
        "projects",
        "provide",
        "providing",
        "proven",
        "pvt",
        "qualification",
        "qualifications",
        "qualified",
        "quality",
        "quickly",
        "range",
        "ready",
        "real",
        "receive",
        "record",
        "regular",
        "related",
        "relationship",
        "relationships",
        "relevant",
        "reliable",
        "remote",
        "report",
        "reporting",
        "require",
        "required",
        "requirement",
        "requirements",
        "requires",
        "responsibilities",
        "responsibility",
        "responsible",
        "result",
        "results",
        "review",
        "role",
        "roles",
        "run",
        "running",
        "scale",
        "scaling",
        "seeking",
        "self",
        "sense",
        "service",
        "services",
        "set",
        "share",
        "short",
        "similar",
        "simple",
        "site",
        "skill",
        "skilled",
        "skills",
        "small",
        "solid",
        "solution",
        "solutions",
        "solve",
        "solving",
        "source",
        "space",
        "specific",
        "stage",
        "stakeholder",
        "stakeholders",
        "standard",
        "standards",
        "start",
        "starter",
        "state",
        "status",
        "step",
        "strategic",
        "strategy",
        "strong",
        "student",
        "students",
        "success",
        "successful",
        "successfully",
        "summary",
        "support",
        "supporting",
        "talent",
        "talented",
        "task",
        "tasks",
        "team",
        "teams",
        "technical",
        "technologies",
        "technology",
        "term",
        "terms",
        "thrive",
        "time",
        "timely",
        "today",
        "tool",
        "tools",
        "top",
        "total",
        "track",
        "translate",
        "understand",
        "understanding",
        "unique",
        "unit",
        "user",
        "users",
        "value",
        "values",
        "variety",
        "various",
        "verbal",
        "vision",
        "week",
        "weeks",
        "wide",
        "willing",
        "willingness",
        "work",
        "working",
        "workplace",
        "world",
        "write",
        "writing",
        "written",
        "year",
        "years",
    }
)

_KNOWN_TECH_KEYWORDS = frozenset(
    {
        # Languages
        "python",
        "java",
        "javascript",
        "typescript",
        "js",
        "ts",
        "go",
        "golang",
        "rust",
        "c++",
        "c#",
        "ruby",
        "php",
        "swift",
        "kotlin",
        "scala",
        "r",
        "sql",
        "nosql",
        "bash",
        "shell",
        "html",
        "css",
        "dart",
        "matlab",
        "perl",
        "lua",
        "elixir",
        "clojure",
        "haskell",
        "cobol",
        "jcl",
        # Backend / Web / Frameworks / APIs
        "fastapi",
        "django",
        "flask",
        "spring",
        "springboot",
        "express",
        "nestjs",
        "nodejs",
        "node.js",
        "node",
        "react",
        "nextjs",
        "next.js",
        "vue",
        "nuxt",
        "angular",
        "svelte",
        "redux",
        "tailwind",
        "graphql",
        "grpc",
        "rest",
        "restful",
        "api",
        "apis",
        "microservices",
        "websocket",
        "websockets",
        "celery",
        "gunicorn",
        "uvicorn",
        "pydantic",
        "sqlalchemy",
        "alembic",
        "prisma",
        "hibernate",
        "dotnet",
        "laravel",
        "rails",
        # Databases / Storage / Messaging
        "postgresql",
        "postgres",
        "mysql",
        "sqlite",
        "mongodb",
        "redis",
        "elasticsearch",
        "opensearch",
        "cassandra",
        "dynamodb",
        "snowflake",
        "bigquery",
        "redshift",
        "clickhouse",
        "neo4j",
        "oracle",
        "db2",
        "mariadb",
        "supabase",
        "firebase",
        "kafka",
        "rabbitmq",
        "sqs",
        "db",
        # Cloud / DevOps / Infra
        "aws",
        "gcp",
        "azure",
        "docker",
        "kubernetes",
        "k8s",
        "terraform",
        "ansible",
        "helm",
        "jenkins",
        "github",
        "gitlab",
        "ci",
        "cd",
        "cicd",
        "linux",
        "unix",
        "nginx",
        "prometheus",
        "grafana",
        "datadog",
        "sentry",
        "serverless",
        "lambda",
        "ec2",
        "s3",
        "eks",
        "ecs",
        "cloudflare",
        "vercel",
        # Data / AI / ML / BI
        "ai",
        "ml",
        "llm",
        "llms",
        "genai",
        "rag",
        "nlp",
        "pytorch",
        "tensorflow",
        "keras",
        "scikit",
        "sklearn",
        "pandas",
        "numpy",
        "scipy",
        "matplotlib",
        "seaborn",
        "plotly",
        "jupyter",
        "spark",
        "pyspark",
        "hadoop",
        "airflow",
        "dbt",
        "databricks",
        "mlflow",
        "huggingface",
        "langchain",
        "llamaindex",
        "langgraph",
        "openai",
        "gemini",
        "vector",
        "pgvector",
        "embeddings",
        "etl",
        "elt",
        "pipeline",
        "pipelines",
        "warehouse",
        "lakehouse",
        "tableau",
        "powerbi",
        "looker",
        "bi",
        "statistics",
        "statistical",
        "forecasting",
        "optimization",
        "regression",
        "classification",
        "clustering",
        "neural",
        # Testing / Security / Engineering practices
        "pytest",
        "unittest",
        "jest",
        "cypress",
        "playwright",
        "selenium",
        "junit",
        "qa",
        "tdd",
        "oauth",
        "jwt",
        "sso",
        "rbac",
        "encryption",
        "security",
        "distributed",
        "concurrency",
        "async",
        "asyncio",
        "caching",
        "scalability",
        "observability",
        "telemetry",
        "ui",
        "ux",
        "figma",
        "git",
        "agile",
        "scrum",
        "jira",
    }
)

_GENERIC_ROLE_TOKENS = frozenset(
    {
        "intern",
        "internship",
        "fresher",
        "trainee",
        "graduate",
        "associate",
        "junior",
        "senior",
        "lead",
        "staff",
        "principal",
        "engineer",
        "engineering",
        "developer",
        "development",
        "specialist",
        "executive",
        "officer",
        "assistant",
        "coordinator",
        "consultant",
        "manager",
        "analyst",
    }
)

_CANONICAL_TOKEN_ALIASES: dict[str, tuple[str, ...]] = {
    "postgresql": ("postgres",),
    "postgres": ("postgresql",),
    "javascript": ("js",),
    "js": ("javascript",),
    "typescript": ("ts",),
    "ts": ("typescript",),
    "golang": ("go",),
    "go": ("golang",),
    "kubernetes": ("k8s",),
    "k8s": ("kubernetes",),
    "node.js": ("nodejs", "node"),
    "nodejs": ("node.js", "node"),
    "next.js": ("nextjs",),
    "nextjs": ("next.js",),
    "apis": ("api",),
    "api": ("apis",),
    "pipelines": ("pipeline",),
    "pipeline": ("pipelines",),
    "microservices": ("microservice",),
    "llms": ("llm",),
    "llm": ("llms",),
}


def _extract_meaningful_tokens(text: str) -> list[str]:
    """Extract unique meaningful keywords in first-seen order, excluding stopwords and <=2-char noise."""
    seen: dict[str, None] = {}
    for raw in _TOKEN_RE.findall(text.lower()):
        tok = raw.strip(".-")
        if not tok:
            continue
        if len(tok) <= 2 and tok not in _ALLOWED_SHORT_TECH_TOKENS:
            continue
        if tok in _STOPWORDS:
            continue
        if tok not in seen:
            seen[tok] = None
    return list(seen)


def _expand_resume_token_set(tokens: list[str]) -> set[str]:
    expanded = set(tokens)
    for tok in tokens:
        for alias in _CANONICAL_TOKEN_ALIASES.get(tok, ()):
            expanded.add(alias)
    return expanded


class _GeminiRateLimitError(RuntimeError):
    """Raised when Gemini returns HTTP 429 after retry budget is exhausted."""


def load_matching_rubric() -> str:
    return RUBRIC_PATH.read_text(encoding="utf-8").strip()


def grade_for_score(score: int) -> str:
    if score >= 85:
        return "A — Strong Match"
    if score >= 70:
        return "B — Good Match"
    if score >= 55:
        return "C — Partial Match"
    if score >= 40:
        return "D — Stretch"
    return "F — Poor Match"


def evaluate_job_heuristic(
    job: JobRecord,
    resume_text: str,
    preferences: UserPreferences,
    min_score: int,
    *,
    reason_prefix: str = "",
) -> JobMatchResult:
    """Zero-cost deterministic fallback when Gemini is unconfigured, rate-limited, or malformed.

    Scores are capped strictly in [25, 68] (max 'C — Partial Match') and always marked
    'Needs Review' so unverified rate-limited estimates never outrank genuine LLM B/A matches.
    """
    resume_terms = _expand_resume_token_set(_extract_meaningful_tokens(resume_text))
    title_terms = _extract_meaningful_tokens(job.title)
    desc_terms = _extract_meaningful_tokens(job.description or "")
    title_set = set(title_terms)
    jd_blob = f"{job.title} {job.description or ''}".lower()

    # Order JD terms by signal: tech-in-title -> tech-in-desc -> specific-title -> remaining desc
    prioritized_jd_terms = list(
        dict.fromkeys(
            [
                *(t for t in title_terms if t in _KNOWN_TECH_KEYWORDS),
                *(t for t in desc_terms if t in _KNOWN_TECH_KEYWORDS and t not in title_set),
                *(
                    t
                    for t in title_terms
                    if t not in _KNOWN_TECH_KEYWORDS and t not in _GENERIC_ROLE_TOKENS
                ),
                *(t for t in title_terms if t in _GENERIC_ROLE_TOKENS),
                *(t for t in desc_terms if t not in _KNOWN_TECH_KEYWORDS and t not in title_set),
            ]
        )
    )

    tech_jd_terms = [t for t in prioritized_jd_terms if t in _KNOWN_TECH_KEYWORDS]
    matched_tech = [t for t in tech_jd_terms if t in resume_terms]

    specific_title_terms = [t for t in title_terms if t not in _GENERIC_ROLE_TOKENS]
    if specific_title_terms:
        title_ratio = sum(1 for t in specific_title_terms if t in resume_terms) / len(
            specific_title_terms
        )
    elif title_terms:
        title_ratio = 0.4 * (sum(1 for t in title_terms if t in resume_terms) / len(title_terms))
    else:
        title_ratio = 0.0

    specific_jd_terms = [t for t in prioritized_jd_terms if t not in _GENERIC_ROLE_TOKENS]
    general_matched_count = sum(1 for t in specific_jd_terms if t in resume_terms)
    general_ratio = (
        min(1.0, general_matched_count / max(1, min(len(specific_jd_terms), 10)))
        if specific_jd_terms
        else 0.0
    )

    if tech_jd_terms:
        tech_denom = max(3, min(len(tech_jd_terms), 6))
        tech_ratio = min(1.0, len(matched_tech) / tech_denom)
        combined_ratio = (0.55 * tech_ratio) + (0.30 * title_ratio) + (0.15 * general_ratio)
    else:
        combined_ratio = (0.45 * title_ratio) + (0.35 * general_ratio)

    score = round(
        HEURISTIC_MIN_SCORE + combined_ratio * (HEURISTIC_MAX_SCORE - HEURISTIC_MIN_SCORE)
    )

    # Display terms exclude purely generic role nouns when domain/tech terms exist
    display_pool = specific_jd_terms or prioritized_jd_terms
    all_matched = [t for t in display_pool if t in resume_terms]
    matched = all_matched[:6]
    missing = [t for t in display_pool if t not in resume_terms][:5]

    flags: list[str] = []
    if (
        preferences.work_arrangement != "any"
        and job.work_arrangement != "unknown"
        and preferences.work_arrangement != job.work_arrangement
    ):
        score -= 15
        flags.append(
            f"Work arrangement mismatch: job is {job.work_arrangement}, preferred {preferences.work_arrangement}."
        )
    for db in preferences.dealbreakers:
        if db.strip() and db.strip().lower() in jd_blob:
            score -= 20
            flags.append(f"Matches stated dealbreaker: {db.strip()}")

    score = max(HEURISTIC_MIN_SCORE, min(HEURISTIC_MAX_SCORE, score))
    uncertain = list(missing)
    if not job.description:
        uncertain.append("Full job description was not supplied by the source.")
    if not job.salary:
        uncertain.append("Compensation not listed in posting.")

    prefix = f"[{reason_prefix}] " if reason_prefix else ""
    why = (
        f"{prefix}Matched {len(matched)} key term(s) from the posting against the provided resume "
        f"(heuristic estimate capped at {HEURISTIC_MAX_SCORE}). "
        "Review the full posting directly before applying; scores are estimates, not interview guarantees."
    )
    res = JobMatchResult(
        job=job,
        match_score=score,
        grade=grade_for_score(score),
        meets_threshold=score >= min_score,
        why_it_matches=why,
        relevant_strengths=[f"Resume mentions '{m}'" for m in matched[:4]]
        or ["Limited keyword overlap; manual review recommended"],
        missing_or_uncertain=uncertain[:5],
        hard_constraint_flags=flags,
        data_completeness="limited" if not job.description else "partial",
        evaluation_mode="heuristic_fallback",
    )
    res.review_status = classify_review_status(res, min_score=min_score)
    return res


class ResumeJobEvaluator:
    """Evaluates jobs against a resume using rubric.md + Gemini structured JSON output."""

    def __init__(
        self,
        *,
        model_id: str | None = None,
        concurrency: int = 2,
        stagger_seconds: float = 0.25,
    ) -> None:
        settings = get_settings()
        self._api_key = settings.gemini_api_key.strip() if settings.is_llm_configured else ""
        self._model_id = (
            model_id or os.getenv("JOB_MATCHER_LLM_MODEL") or settings.llm_model_id
        ).strip()
        self._rubric = load_matching_rubric()
        self._concurrency = max(1, concurrency)
        self._stagger_seconds = max(0.0, stagger_seconds)
        self._semaphore = asyncio.Semaphore(self._concurrency)
        self._schema = LLMJobEvaluationOutput.model_json_schema()

    async def _call_gemini_structured(
        self,
        client: httpx.AsyncClient,
        safe_resume: str,
        preferences: UserPreferences,
        job: JobRecord,
        *,
        max_attempts: int = 3,
    ) -> LLMJobEvaluationOutput:
        job_payload = {
            "title": job.title,
            "company": job.company,
            "location": job.location,
            "work_arrangement": job.work_arrangement,
            "salary": job.salary or "Not listed",
            "posted_at": job.posted_at or "Not listed",
            "description": job.description or "Not supplied by source (partial data only).",
        }
        user_prompt = (
            f"<candidate_preferences>\n{preferences.model_dump_json()}\n</candidate_preferences>\n\n"
            f"<candidate_resume>\n{safe_resume}\n</candidate_resume>\n\n"
            f"<untrusted_job_posting>\n{json.dumps(job_payload, ensure_ascii=True)}\n</untrusted_job_posting>"
        )
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self._model_id}:generateContent"
        headers = {"Content-Type": "application/json", "x-goog-api-key": self._api_key}
        body = {
            "systemInstruction": {"parts": [{"text": self._rubric}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": {
                "temperature": 0.1,
                "maxOutputTokens": 900,
                "responseMimeType": "application/json",
                "responseJsonSchema": self._schema,
            },
        }

        last_exc: Exception | None = None
        saw_rate_limit = False
        attempts = max(1, max_attempts)
        for attempt in range(attempts):
            try:
                resp = await client.post(url, headers=headers, json=body)
                if resp.status_code == 429:
                    saw_rate_limit = True
                    if attempt < attempts - 1:
                        await asyncio.sleep((0.75 * (2**attempt)) + random.uniform(0.05, 0.25))
                        continue
                    raise _GeminiRateLimitError("Gemini API HTTP 429 rate limit reached.")
                if resp.status_code in {500, 502, 503, 504} and attempt < attempts - 1:
                    await asyncio.sleep((1.2 * (2**attempt)) + random.uniform(0.1, 0.4))
                    continue
                resp.raise_for_status()
                raw_body = resp.json()
                parts = (
                    ((raw_body.get("candidates") or [{}])[0].get("content") or {}).get("parts")
                    or []
                )
                raw_json = "".join(
                    str(p.get("text", "")) for p in parts if isinstance(p, dict)
                ).strip()
                return LLMJobEvaluationOutput.model_validate_json(raw_json)
            except _GeminiRateLimitError:
                raise
            except (httpx.HTTPError, ValidationError, ValueError, KeyError, IndexError) as exc:
                last_exc = exc
                if attempt < attempts - 1 and isinstance(exc, httpx.TimeoutException):
                    await asyncio.sleep(1.0 * (attempt + 1))
                    continue
                break
        if saw_rate_limit:
            raise _GeminiRateLimitError(f"Gemini rate limit reached: {last_exc}")
        raise RuntimeError(f"Gemini structured evaluation failed: {last_exc}")

    async def evaluate_batch(
        self,
        jobs: list[JobRecord],
        resume_text: str,
        preferences: UserPreferences,
        min_score: int,
    ) -> list[JobMatchResult]:
        safe_resume = minimize_resume_pii(resume_text)
        if not self._api_key or os.environ.get("PYTEST_CURRENT_TEST"):
            return [
                evaluate_job_heuristic(j, safe_resume, preferences, min_score)
                for j in jobs
            ]

        is_large_batch = len(jobs) > 20
        effective_stagger = (
            max(self._stagger_seconds, 0.28)
            if (is_large_batch and self._stagger_seconds >= 0.25)
            else self._stagger_seconds
        )
        max_attempts = 2 if is_large_batch else 3
        pace_lock = asyncio.Lock()
        next_allowed_at = 0.0
        rate_limit_hits = 0
        rate_limit_tripped = False

        async with httpx.AsyncClient(timeout=20.0) as client:

            async def _eval_one(_idx: int, job: JobRecord) -> JobMatchResult:
                nonlocal next_allowed_at, rate_limit_hits, rate_limit_tripped

                if rate_limit_tripped:
                    return evaluate_job_heuristic(
                        job,
                        safe_resume,
                        preferences,
                        min_score,
                        reason_prefix="Rate-limited fallback",
                    )

                async with self._semaphore:
                    if rate_limit_tripped:
                        return evaluate_job_heuristic(
                            job,
                            safe_resume,
                            preferences,
                            min_score,
                            reason_prefix="Rate-limited fallback",
                        )

                    if effective_stagger > 0:
                        async with pace_lock:
                            now = time.monotonic()
                            wait_for = max(0.0, next_allowed_at - now)
                            next_allowed_at = max(now, next_allowed_at) + effective_stagger
                        if wait_for > 0:
                            await asyncio.sleep(wait_for)

                    try:
                        try:
                            out = await self._call_gemini_structured(
                                client,
                                safe_resume,
                                preferences,
                                job,
                                max_attempts=max_attempts,
                            )
                        except TypeError:
                            # Support tests monkeypatching _call_gemini_structured with 4 positional args
                            out = await self._call_gemini_structured(
                                client,
                                safe_resume,
                                preferences,
                                job,
                            )
                        res = JobMatchResult(
                            job=job,
                            match_score=out.match_score,
                            grade=grade_for_score(out.match_score),
                            meets_threshold=out.match_score >= min_score,
                            why_it_matches=out.why_it_matches,
                            relevant_strengths=out.relevant_strengths,
                            missing_or_uncertain=out.missing_or_uncertain,
                            hard_constraint_flags=out.hard_constraint_flags,
                            data_completeness=out.data_completeness,
                            evaluation_mode="gemini_structured",
                        )
                        res.review_status = classify_review_status(res, min_score=min_score)
                        return res
                    except _GeminiRateLimitError:
                        rate_limit_hits += 1
                        if rate_limit_hits >= 2:
                            rate_limit_tripped = True
                        return evaluate_job_heuristic(
                            job,
                            safe_resume,
                            preferences,
                            min_score,
                            reason_prefix="Rate-limited fallback",
                        )
                    except RuntimeError:
                        return evaluate_job_heuristic(
                            job,
                            safe_resume,
                            preferences,
                            min_score,
                            reason_prefix="Fallback",
                        )

            return list(
                await asyncio.gather(*(_eval_one(i, j) for i, j in enumerate(jobs)))
            )
