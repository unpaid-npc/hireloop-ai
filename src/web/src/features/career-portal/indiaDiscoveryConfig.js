export const CANDIDATE_TRACKS = Object.freeze([
  {
    id: 'fresher_india',
    label: 'College Fresher / Intern',
    fullLabel: 'College Fresher / Intern (India)',
    subtitle:
      'Campus internships, new-grad SDE roles, and entry-level engineering hubs across India.',
    defaultKeywords:
      'Intern, Software Engineer Intern, Graduate, Entry Level, Python, Backend, Data Analyst, Frontend',
    negativeKeywords: ['Recruiter', 'Sales', 'Account Executive'],
    defaultCity: 'all_india',
    defaultMode: 'pack',
    defaultPackId: 'india_saas_enterprise',
  },
  {
    id: 'tech_pro_india',
    label: 'Indian Tech Pro',
    fullLabel: 'Indian Tech Professional',
    subtitle:
      'SDE-1/2/3, Backend, Full Stack, AI, and Platform openings across top India engineering centers.',
    defaultKeywords:
      'Software Engineer, Backend, Full Stack, AI Engineer, Python, Platform, SDE',
    negativeKeywords: ['Recruiter', 'Sales', 'Account Executive'],
    defaultCity: 'all_india',
    defaultMode: 'pack',
    defaultPackId: 'india_fintech_unicorns',
  },
  {
    id: 'global_custom',
    label: 'Global / Custom ATS',
    fullLabel: 'Global / Custom ATS URL',
    subtitle:
      'Scan global ATS presets or enter any public Ashby, Greenhouse, Lever, SmartRecruiters, Atlassian, or Workable board.',
    defaultKeywords: 'Software, Backend, AI, Python, Engineer, Intern',
    negativeKeywords: ['Recruiter', 'Sales'],
    defaultCity: 'remote_anywhere',
    defaultMode: 'single',
    defaultPackId: 'india_ai_cloud_data',
  },
]);

export const TRACK_BY_ID = Object.freeze(
  Object.fromEntries(CANDIDATE_TRACKS.map((track) => [track.id, track])),
);

/**
 * Preserved 1-click presets for Global / Custom ATS mode (100% backward-compatible).
 */
export const GLOBAL_CUSTOM_PRESETS = Object.freeze([
  {
    label: 'Cohere (Ashby)',
    company: 'Cohere',
    url: 'https://jobs.ashbyhq.com/cohere',
    provider: 'ashby',
  },
  {
    label: 'Stripe (Greenhouse)',
    company: 'Stripe',
    url: 'https://boards.greenhouse.io/stripe',
    provider: 'greenhouse',
  },
  {
    label: 'Palantir (Lever)',
    company: 'Palantir',
    url: 'https://jobs.lever.co/palantir',
    provider: 'lever',
  },
]);

/**
 * Verified live India-hiring career boards from Career Engine Step 3A
 * (HTTP 200, <5 s, Zero-Auth).
 */
export const VERIFIED_INDIA_BOARDS = Object.freeze({
  razorpay: Object.freeze({
    name: 'Razorpay',
    careers_url:
      'https://job-boards.greenhouse.io/razorpaysoftwareprivatelimited',
    provider: 'greenhouse',
    indiaJobsBenchmark: 12,
  }),
  freshworks: Object.freeze({
    name: 'Freshworks',
    careers_url: 'https://careers.smartrecruiters.com/freshworks',
    provider: 'smartrecruiters',
    indiaJobsBenchmark: 46,
  }),
  atlassian: Object.freeze({
    name: 'Atlassian',
    careers_url: 'https://www.atlassian.com/company/careers/all-jobs',
    provider: 'atlassian',
    indiaJobsBenchmark: 184,
  }),
  glean: Object.freeze({
    name: 'Glean',
    careers_url: 'https://job-boards.greenhouse.io/gleanwork',
    provider: 'greenhouse',
    indiaJobsBenchmark: 46,
  }),
  databricks: Object.freeze({
    name: 'Databricks',
    careers_url: 'https://job-boards.greenhouse.io/databricks',
    provider: 'greenhouse',
    indiaJobsBenchmark: 133,
  }),
  cohere: Object.freeze({
    name: 'Cohere',
    careers_url: 'https://jobs.ashbyhq.com/cohere',
    provider: 'ashby',
    indiaJobsBenchmark: 71,
  }),
  stripe: Object.freeze({
    name: 'Stripe',
    careers_url: 'https://job-boards.greenhouse.io/stripe',
    provider: 'greenhouse',
    indiaJobsBenchmark: 162,
  }),
  cred: Object.freeze({
    name: 'CRED',
    careers_url: 'https://jobs.lever.co/cred',
    provider: 'lever',
    indiaJobsBenchmark: 10,
  }),
});

export const VERIFIED_INDIA_SINGLE_PRESETS = Object.freeze(
  Object.values(VERIFIED_INDIA_BOARDS).map((board) => ({
    label: `${board.name} (${board.provider})`,
    company: board.name,
    url: board.careers_url,
    provider: board.provider,
  })),
);

function packEntry(board) {
  return Object.freeze({
    name: board.name,
    careers_url: board.careers_url,
    provider: board.provider,
    enabled: true,
  });
}

export const INDIA_ATS_PACKS = Object.freeze([
  {
    id: 'india_fintech_unicorns',
    title: 'India Fintech & Payments Leaders',
    badge: '3 Verified Boards',
    description:
      'High-bar Bengaluru & remote fintech engineering teams across Razorpay, CRED, and Stripe.',
    recommendedFor: ['tech_pro_india', 'fresher_india'],
    companies: Object.freeze([
      packEntry(VERIFIED_INDIA_BOARDS.razorpay),
      packEntry(VERIFIED_INDIA_BOARDS.cred),
      packEntry(VERIFIED_INDIA_BOARDS.stripe),
    ]),
  },
  {
    id: 'india_saas_enterprise',
    title: 'India SaaS & Enterprise Hubs',
    badge: '4 Verified Boards',
    description:
      'High-volume internships, graduate SDE, and platform roles at Freshworks, Atlassian, Glean, and Databricks.',
    recommendedFor: ['fresher_india', 'tech_pro_india'],
    companies: Object.freeze([
      packEntry(VERIFIED_INDIA_BOARDS.freshworks),
      packEntry(VERIFIED_INDIA_BOARDS.atlassian),
      packEntry(VERIFIED_INDIA_BOARDS.glean),
      packEntry(VERIFIED_INDIA_BOARDS.databricks),
    ]),
  },
  {
    id: 'india_ai_cloud_data',
    title: 'AI, Data & Cloud Engineering',
    badge: '4 Verified Boards',
    description:
      'Applied AI, LLM infrastructure, distributed data, and cloud roles at Cohere, Glean, Databricks, and Atlassian.',
    recommendedFor: ['tech_pro_india', 'global_custom'],
    companies: Object.freeze([
      packEntry(VERIFIED_INDIA_BOARDS.cohere),
      packEntry(VERIFIED_INDIA_BOARDS.glean),
      packEntry(VERIFIED_INDIA_BOARDS.databricks),
      packEntry(VERIFIED_INDIA_BOARDS.atlassian),
    ]),
  },
  {
    id: 'india_complete_sweep',
    title: 'Full India Flagship Sweep',
    badge: '6 Verified Boards',
    description:
      'One-click sweep across Razorpay, CRED, Freshworks, Atlassian, Glean, and Stripe.',
    recommendedFor: ['fresher_india', 'tech_pro_india'],
    companies: Object.freeze([
      packEntry(VERIFIED_INDIA_BOARDS.razorpay),
      packEntry(VERIFIED_INDIA_BOARDS.cred),
      packEntry(VERIFIED_INDIA_BOARDS.freshworks),
      packEntry(VERIFIED_INDIA_BOARDS.atlassian),
      packEntry(VERIFIED_INDIA_BOARDS.glean),
      packEntry(VERIFIED_INDIA_BOARDS.stripe),
    ]),
  },
]);

export const INDIA_CITY_OPTIONS = Object.freeze([
  {
    id: 'all_india',
    label: 'All India',
    searchCityLabel: 'India',
    allowKeywords: [
      'India',
      'Bengaluru',
      'Bangalore',
      'Hyderabad',
      'Pune',
      'Mumbai',
      'Chennai',
      'Delhi',
      'New Delhi',
      'Gurgaon',
      'Gurugram',
      'Noida',
    ],
  },
  {
    id: 'bengaluru',
    label: 'Bengaluru',
    searchCityLabel: 'Bengaluru',
    allowKeywords: ['Bengaluru', 'Bangalore', 'Karnataka'],
  },
  {
    id: 'delhi_ncr',
    label: 'Delhi NCR',
    searchCityLabel: 'Delhi NCR',
    allowKeywords: [
      'Delhi',
      'New Delhi',
      'Gurgaon',
      'Gurugram',
      'Noida',
    ],
  },
  {
    id: 'hyderabad',
    label: 'Hyderabad',
    searchCityLabel: 'Hyderabad',
    allowKeywords: ['Hyderabad', 'Telangana'],
  },
  {
    id: 'pune',
    label: 'Pune',
    searchCityLabel: 'Pune',
    allowKeywords: ['Pune', 'Maharashtra'],
  },
  {
    id: 'mumbai',
    label: 'Mumbai',
    searchCityLabel: 'Mumbai',
    allowKeywords: ['Mumbai', 'Navi Mumbai'],
  },
  {
    id: 'remote_anywhere',
    label: 'Remote / Anywhere',
    searchCityLabel: 'India',
    allowKeywords: null,
  },
]);

export function buildLocationFilterForCity(cityId) {
  if (!cityId || cityId === 'remote_anywhere' || cityId === 'all') {
    return null;
  }
  const found = INDIA_CITY_OPTIONS.find((opt) => opt.id === cityId);
  if (!found || !Array.isArray(found.allowKeywords) || found.allowKeywords.length === 0) {
    return null;
  }
  return {
    allow: [...found.allowKeywords],
  };
}

export function inferAtsProviderFromUrl(rawUrl) {
  const lower = String(rawUrl || '').toLowerCase();
  if (lower.includes('ashby')) return 'ashby';
  if (lower.includes('greenhouse')) return 'greenhouse';
  if (lower.includes('lever')) return 'lever';
  if (lower.includes('smartrecruiters')) return 'smartrecruiters';
  if (lower.includes('atlassian.com')) return 'atlassian';
  if (lower.includes('workable')) return 'workable';
  return 'custom';
}

const RESUME_KEYWORD_CATALOG = Object.freeze([
  { label: 'Backend', pattern: /\bbackend\b|\bback-end\b/i },
  { label: 'Full Stack', pattern: /\bfull[\s-]?stack\b/i },
  { label: 'Frontend', pattern: /\bfrontend\b|\bfront-end\b/i },
  { label: 'AI Engineer', pattern: /\b(?:ai|llm|genai|generative ai)\s+engineer\b/i },
  { label: 'Machine Learning', pattern: /\bmachine learning\b|\bmlops\b|\bdeep learning\b/i },
  { label: 'Data Analyst', pattern: /\bdata analyst\b|\bbusiness intelligence\b/i },
  { label: 'Data Engineer', pattern: /\bdata engineer\b|\bspark\b|\bdatabricks\b/i },
  { label: 'Platform', pattern: /\bplatform engineer\b|\bdistributed systems\b|\bmicroservices\b/i },
  { label: 'DevOps', pattern: /\bdevops\b|\bsre\b|\bsite reliability\b/i },
  { label: 'Python', pattern: /\bpython\b/i },
  { label: 'FastAPI', pattern: /\bfastapi\b/i },
  { label: 'Java', pattern: /\bjava\b(?!script)/i },
  { label: 'Spring Boot', pattern: /\bspring\s*boot\b/i },
  { label: 'TypeScript', pattern: /\btypescript\b/i },
  { label: 'React', pattern: /\breact(?:\.js|js)?\b/i },
  { label: 'Node.js', pattern: /\bnode(?:\.js|js)\b/i },
  { label: 'Go', pattern: /\bgolang\b|\bgo\s+developer\b/i },
  { label: 'SQL', pattern: /\bpostgresql\b|\bpostgres\b|\bmysql\b|\bsql\b/i },
  { label: 'AWS', pattern: /\baws\b|\bamazon web services\b/i },
  { label: 'Kubernetes', pattern: /\bkubernetes\b|\bk8s\b/i },
  { label: 'Android', pattern: /\bandroid\b|\bkotlin\b/i },
  { label: 'Intern', pattern: /\bintern(?:ship)?\b/i },
]);

const ROLE_OR_SKILL_FACT_KEYS = new Set([
  'current_title',
  'job_title',
  'role',
  'target_role',
  'primary_role',
  'headline',
  'skills',
  'technical_skills',
  'tech_stack',
  'programming_languages',
  'frameworks',
]);

/**
 * Extract 3-5 top role/skill keywords deterministically from the user's Vault resume
 * and approved facts (pure function, zero LLM calls).
 */
export function extractResumeKeywordHints(cvText, approvedFacts = []) {
  const collected = [];
  const seenLower = new Set();

  const pushUnique = (rawTerm) => {
    const cleaned = String(rawTerm || '').trim();
    if (!cleaned || cleaned.length > 36) return;
    const lower = cleaned.toLowerCase();
    if (seenLower.has(lower)) return;
    seenLower.add(lower);
    collected.push(cleaned);
  };

  const factCorpusParts = [];
  if (Array.isArray(approvedFacts)) {
    for (const fact of approvedFacts) {
      if (!fact || typeof fact !== 'object') continue;
      const key = String(fact.fact_key || '').trim().toLowerCase();
      const val = typeof fact.fact_value === 'string' ? fact.fact_value.trim() : '';
      if (!val) continue;
      if (ROLE_OR_SKILL_FACT_KEYS.has(key)) {
        factCorpusParts.push(val);
      }
    }
  }

  const combinedText = [factCorpusParts.join('\n'), String(cvText || '')]
    .filter(Boolean)
    .join('\n')
    .trim();

  if (!combinedText) {
    return [];
  }

  for (const item of RESUME_KEYWORD_CATALOG) {
    if (item.pattern.test(combinedText)) {
      pushUnique(item.label);
      if (collected.length >= 5) {
        break;
      }
    }
  }

  if (collected.length < 3 && factCorpusParts.length > 0) {
    const tokens = factCorpusParts
      .join(',')
      .split(/[,;|/\n]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2 && s.length <= 28);
    for (const tok of tokens) {
      pushUnique(tok);
      if (collected.length >= 5) break;
    }
  }

  if (collected.length > 0 && collected.length < 3) {
    pushUnique('Software Engineer');
  }

  return collected.slice(0, 5);
}

function slugifySearchTerm(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Compliant Indian Platform Smart Launchpad URL builder.
 * Generates 1-click official pre-filtered search URLs (zero scraping, zero login cookies).
 */
export function buildIndianPlatformLinks({
  track = 'fresher_india',
  keywords = '',
  city = 'all_india',
} = {}) {
  const activeTrack = TRACK_BY_ID[track] || TRACK_BY_ID.fresher_india;
  const parsedKeywords = String(keywords || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const fallbackTerms = activeTrack.defaultKeywords
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const topTerms = (parsedKeywords.length > 0 ? parsedKeywords : fallbackTerms).slice(
    0,
    3,
  );
  const queryText = topTerms.join(' ').trim() || 'Software Engineer';
  const primarySlug = slugifySearchTerm(topTerms[0] || 'software-engineer') || 'software-engineer';

  const cityObj =
    INDIA_CITY_OPTIONS.find((c) => c.id === city) || INDIA_CITY_OPTIONS[0];
  const isSpecificIndianMetro =
    cityObj.id !== 'all_india' && cityObj.id !== 'remote_anywhere';
  const linkedinLocation = isSpecificIndianMetro
    ? `${cityObj.searchCityLabel}, India`
    : 'India';
  const citySlug = isSpecificIndianMetro
    ? slugifySearchTerm(cityObj.searchCityLabel)
    : '';

  const isFresher = track === 'fresher_india';
  const links = [];

  // 1. LinkedIn Jobs India (f_E=1,2 for internship / entry-level on fresher track)
  const linkedinParams = new URLSearchParams({
    keywords: queryText,
    location: linkedinLocation,
  });
  if (isFresher) {
    linkedinParams.set('f_E', '1,2');
  }
  links.push({
    id: 'linkedin_india',
    platform: 'LinkedIn Jobs India',
    tag: isFresher ? 'Intern & Entry Filter' : 'India Tech Filter',
    description: `Official search for "${queryText}" in ${linkedinLocation}.`,
    url: `https://www.linkedin.com/jobs/search/?${linkedinParams.toString()}`,
  });

  if (isFresher) {
    // 2. Internshala (student / intern track)
    const internshalaSlug = encodeURIComponent(primarySlug);
    const internshalaPath = citySlug
      ? `https://internshala.com/internships/keywords-${internshalaSlug}-in-${encodeURIComponent(citySlug)}/`
      : `https://internshala.com/internships/keywords-${internshalaSlug}/`;
    links.push({
      id: 'internshala',
      platform: 'Internshala',
      tag: 'Campus & Stipend Internships',
      description: `Pre-filtered internships matching "${topTerms[0] || queryText}"${isSpecificIndianMetro ? ` in ${cityObj.searchCityLabel}` : ' across India'}.`,
      url: internshalaPath,
    });

    // 3. Unstop (student / intern / fresher challenges & jobs)
    const unstopParams = new URLSearchParams({
      searchTerm: queryText,
    });
    links.push({
      id: 'unstop',
      platform: 'Unstop',
      tag: 'Fresher Drives & Internships',
      description: `Campus hiring challenges & internships for "${queryText}".`,
      url: `https://unstop.com/internships?${unstopParams.toString()}`,
    });
  } else {
    // 4. Instahyre (experienced Indian tech pro track)
    const instahyreSlug = citySlug
      ? `${primarySlug}-jobs-in-${citySlug}`
      : `${primarySlug}-jobs`;
    links.push({
      id: 'instahyre',
      platform: 'Instahyre',
      tag: 'Curated Product Companies',
      description: `Top Indian product & startup engineering openings for "${topTerms[0] || queryText}".`,
      url: `https://www.instahyre.com/${instahyreSlug}/`,
    });
  }

  // 5. Naukri (both fresher and experienced tracks)
  const naukriParams = new URLSearchParams({
    k: queryText,
  });
  if (isSpecificIndianMetro) {
    naukriParams.set('l', cityObj.searchCityLabel);
  }
  if (isFresher) {
    naukriParams.set('experience', '0');
  }
  const naukriBaseSlug = citySlug
    ? `${primarySlug}-jobs-in-${citySlug}`
    : `${primarySlug}-jobs`;
  links.push({
    id: 'naukri',
    platform: 'Naukri India',
    tag: isFresher ? '0 Yrs Fresher Filter' : 'Pan-India Tech Search',
    description: `Official Naukri search for "${queryText}"${isSpecificIndianMetro ? ` in ${cityObj.searchCityLabel}` : ' across India'}.`,
    url: `https://www.naukri.com/${naukriBaseSlug}?${naukriParams.toString()}`,
  });

  return links;
}
