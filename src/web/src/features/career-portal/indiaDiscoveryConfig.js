export const DEFAULT_SIMPLE_KEYWORDS = 'Software, Backend, Python';

export const CANDIDATE_TRACKS = Object.freeze([
  {
    id: 'fresher_india',
    label: 'Fresher / Intern',
    fullLabel: 'Fresher / Intern (India)',
    subtitle:
      'Campus internships, new-grad SDE roles, and entry-level openings across India.',
    defaultKeywords: DEFAULT_SIMPLE_KEYWORDS,
    negativeKeywords: ['Recruiter', 'Sales', 'Account Executive'],
    defaultCity: 'all_india',
    defaultMode: 'pack',
    defaultPackId: 'india_complete_sweep',
  },
  {
    id: 'tech_pro_india',
    label: 'Experienced',
    fullLabel: 'Experienced Tech Roles',
    subtitle:
      'SDE-1/2/3, Backend, Full Stack, AI, and Platform openings across India.',
    defaultKeywords: DEFAULT_SIMPLE_KEYWORDS,
    negativeKeywords: ['Recruiter', 'Sales', 'Account Executive'],
    defaultCity: 'all_india',
    defaultMode: 'pack',
    defaultPackId: 'india_complete_sweep',
  },
  {
    id: 'global_custom',
    label: 'Custom Company URL',
    fullLabel: 'Custom Company URL',
    subtitle: 'Search any company careers URL directly.',
    defaultKeywords: DEFAULT_SIMPLE_KEYWORDS,
    negativeKeywords: ['Recruiter', 'Sales'],
    defaultCity: 'all_india',
    defaultMode: 'single',
    defaultPackId: 'india_complete_sweep',
  },
]);

export const TRACK_BY_ID = Object.freeze(
  Object.fromEntries(CANDIDATE_TRACKS.map((track) => [track.id, track])),
);

export const GLOBAL_CUSTOM_PRESETS = Object.freeze([
  {
    label: 'Cohere',
    company: 'Cohere',
    url: 'https://jobs.ashbyhq.com/cohere',
    provider: 'ashby',
  },
  {
    label: 'Stripe',
    company: 'Stripe',
    url: 'https://boards.greenhouse.io/stripe',
    provider: 'greenhouse',
  },
  {
    label: 'Palantir',
    company: 'Palantir',
    url: 'https://jobs.lever.co/palantir',
    provider: 'lever',
  },
]);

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
    label: board.name,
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

export const INDIA_COMPANY_GROUPS = Object.freeze([
  {
    id: 'all_top_india',
    label: 'All Top India Companies',
    mode: 'group',
    companies: Object.freeze([
      packEntry(VERIFIED_INDIA_BOARDS.razorpay),
      packEntry(VERIFIED_INDIA_BOARDS.cred),
      packEntry(VERIFIED_INDIA_BOARDS.stripe),
      packEntry(VERIFIED_INDIA_BOARDS.atlassian),
      packEntry(VERIFIED_INDIA_BOARDS.freshworks),
      packEntry(VERIFIED_INDIA_BOARDS.glean),
    ]),
  },
  {
    id: 'fintech_india',
    label: 'Fintech (Razorpay, CRED, Stripe)',
    mode: 'group',
    companies: Object.freeze([
      packEntry(VERIFIED_INDIA_BOARDS.razorpay),
      packEntry(VERIFIED_INDIA_BOARDS.cred),
      packEntry(VERIFIED_INDIA_BOARDS.stripe),
    ]),
  },
  {
    id: 'tech_saas_india',
    label: 'Tech & SaaS (Atlassian, Freshworks, Glean)',
    mode: 'group',
    companies: Object.freeze([
      packEntry(VERIFIED_INDIA_BOARDS.atlassian),
      packEntry(VERIFIED_INDIA_BOARDS.freshworks),
      packEntry(VERIFIED_INDIA_BOARDS.glean),
    ]),
  },
  {
    id: 'custom_url',
    label: 'Custom Company URL',
    mode: 'custom',
    companies: Object.freeze([]),
  },
]);

export const INDIA_ATS_PACKS = Object.freeze([
  {
    id: 'india_complete_sweep',
    title: 'All Top India Companies',
    badge: '6 Companies',
    description:
      'Razorpay, CRED, Stripe, Atlassian, Freshworks, and Glean.',
    recommendedFor: ['fresher_india', 'tech_pro_india'],
    companies: INDIA_COMPANY_GROUPS[0].companies,
  },
  {
    id: 'india_fintech_unicorns',
    title: 'Fintech (Razorpay, CRED, Stripe)',
    badge: '3 Companies',
    description: 'Razorpay, CRED, and Stripe.',
    recommendedFor: ['tech_pro_india', 'fresher_india'],
    companies: INDIA_COMPANY_GROUPS[1].companies,
  },
  {
    id: 'india_saas_enterprise',
    title: 'Tech & SaaS (Atlassian, Freshworks, Glean)',
    badge: '3 Companies',
    description: 'Atlassian, Freshworks, and Glean.',
    recommendedFor: ['fresher_india', 'tech_pro_india'],
    companies: INDIA_COMPANY_GROUPS[2].companies,
  },
  {
    id: 'india_ai_cloud_data',
    title: 'AI, Data & Cloud Engineering',
    badge: '4 Companies',
    description: 'Cohere, Glean, Databricks, and Atlassian.',
    recommendedFor: ['tech_pro_india', 'global_custom'],
    companies: Object.freeze([
      packEntry(VERIFIED_INDIA_BOARDS.cohere),
      packEntry(VERIFIED_INDIA_BOARDS.glean),
      packEntry(VERIFIED_INDIA_BOARDS.databricks),
      packEntry(VERIFIED_INDIA_BOARDS.atlassian),
    ]),
  },
]);

export const INDIA_CITY_OPTIONS = Object.freeze([
  {
    id: 'all_india',
    label: 'All India',
    searchCityLabel: 'India',
    internshalaCitySlug: '',
    allowKeywords: [
      'India',
      'Bengaluru',
      'Bangalore',
      'Hyderabad',
      'Pune',
      'Mumbai',
      'Delhi',
      'New Delhi',
      'Gurgaon',
      'Gurugram',
      'Noida',
      'Chennai',
      'Remote',
    ],
  },
  {
    id: 'bengaluru',
    label: 'Bengaluru',
    searchCityLabel: 'Bengaluru',
    internshalaCitySlug: 'bangalore',
    allowKeywords: ['Bengaluru', 'Bangalore', 'Karnataka'],
  },
  {
    id: 'delhi_ncr',
    label: 'Delhi NCR',
    searchCityLabel: 'Delhi NCR',
    internshalaCitySlug: 'delhi',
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
    internshalaCitySlug: 'hyderabad',
    allowKeywords: ['Hyderabad', 'Telangana'],
  },
  {
    id: 'pune',
    label: 'Pune',
    searchCityLabel: 'Pune',
    internshalaCitySlug: 'pune',
    allowKeywords: ['Pune', 'Maharashtra'],
  },
  {
    id: 'mumbai',
    label: 'Mumbai',
    searchCityLabel: 'Mumbai',
    internshalaCitySlug: 'mumbai',
    allowKeywords: ['Mumbai', 'Navi Mumbai'],
  },
  {
    id: 'remote',
    label: 'Remote',
    searchCityLabel: 'India',
    internshalaCitySlug: '',
    allowKeywords: ['Remote', 'Anywhere'],
  },
]);

export function buildLocationFilterForCity(cityId) {
  if (!cityId || cityId === 'all') {
    return null;
  }
  if (cityId === 'remote_anywhere') {
    return { allow: ['Remote', 'Anywhere'] };
  }
  const found = INDIA_CITY_OPTIONS.find((opt) => opt.id === cityId);
  if (
    !found ||
    !Array.isArray(found.allowKeywords) ||
    found.allowKeywords.length === 0
  ) {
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
      const val =
        typeof fact.fact_value === 'string' ? fact.fact_value.trim() : '';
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

const INTERNSHALA_CATEGORY_RULES = Object.freeze([
  { slug: 'python', pattern: /\bpython\b/i },
  { slug: 'backend-development', pattern: /\bbackend\b|\bback-end\b|\bfastapi\b|\bnode\b/i },
  { slug: 'web-development', pattern: /\bfrontend\b|\bfront-end\b|\breact\b|\bweb\b|\bfull[\s-]?stack\b/i },
  { slug: 'data-science', pattern: /\bdata\b|\bsql\b|\banalyst\b/i },
  { slug: 'machine-learning', pattern: /\b(?:ai|ml|genai|llm)\b|\bmachine\s*learning\b/i },
  { slug: 'java', pattern: /\bjava\b(?!script)/i },
  { slug: 'android-app-development', pattern: /\bandroid\b|\bkotlin\b/i },
  { slug: 'cloud-computing', pattern: /\bdevops\b|\bcloud\b|\baws\b|\bkubernetes\b/i },
  { slug: 'software-development', pattern: /\bsoftware\b|\bsde\b|\bengineer\b|\bdeveloper\b|\bintern\b/i },
]);

function buildCleanInternshalaUrl(topTerms, cityObj, isRemoteCity) {
  const joined = topTerms.join(' ');
  const matchedRule = INTERNSHALA_CATEGORY_RULES.find((rule) =>
    rule.pattern.test(joined),
  );

  if (matchedRule) {
    if (isRemoteCity) {
      return `https://internshala.com/internships/work-from-home-${matchedRule.slug}-internships/`;
    }
    if (cityObj.internshalaCitySlug) {
      return `https://internshala.com/internships/${matchedRule.slug}-internship-in-${cityObj.internshalaCitySlug}/`;
    }
    return `https://internshala.com/internships/${matchedRule.slug}-internship/`;
  }

  const customSlug = slugifySearchTerm(topTerms[0] || '');
  if (customSlug) {
    return `https://internshala.com/internships/keywords-${encodeURIComponent(customSlug)}/`;
  }
  return 'https://internshala.com/internships/software-development-internship/';
}

export function buildIndianPlatformLinks({
  experienceLevel = '',
  track = 'fresher_india',
  keywords = '',
  city = 'all_india',
} = {}) {
  const isFresher =
    experienceLevel === 'fresher' ||
    (!experienceLevel && track === 'fresher_india');

  const parsedKeywords = String(keywords || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const fallbackTerms = DEFAULT_SIMPLE_KEYWORDS.split(',').map((s) => s.trim());
  const topTerms = (
    parsedKeywords.length > 0 ? parsedKeywords : fallbackTerms
  ).slice(0, 3);

  const queryText = topTerms.join(' ').trim() || 'Software Engineer';
  const primarySlug =
    slugifySearchTerm(topTerms[0] || 'software-engineer') ||
    'software-engineer';

  const normalizedCityId = city === 'remote_anywhere' ? 'remote' : city;
  const cityObj =
    INDIA_CITY_OPTIONS.find((c) => c.id === normalizedCityId) ||
    INDIA_CITY_OPTIONS[0];
  const isRemoteCity = cityObj.id === 'remote';
  const isSpecificIndianMetro =
    cityObj.id !== 'all_india' && !isRemoteCity;

  const linkedinLocation = isSpecificIndianMetro
    ? `${cityObj.searchCityLabel}, India`
    : 'India';
  const citySlug = isSpecificIndianMetro
    ? slugifySearchTerm(cityObj.searchCityLabel)
    : '';

  // 1. LinkedIn India
  const linkedinParams = new URLSearchParams({
    keywords: queryText,
    location: linkedinLocation,
  });
  if (isFresher) {
    linkedinParams.set('f_E', '1,2');
  }
  if (isRemoteCity) {
    linkedinParams.set('f_WT', '2');
  }

  // 2. Internshala (clean category / keyword path)
  const internshalaUrl = buildCleanInternshalaUrl(
    topTerms,
    cityObj,
    isRemoteCity,
  );

  // 3. Unstop
  const unstopPath = isFresher ? 'internships' : 'jobs';
  const unstopParams = new URLSearchParams({
    searchTerm: queryText,
  });

  // 4. Naukri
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

  // 5. Instahyre
  const instahyreSlug = citySlug
    ? `${primarySlug}-jobs-in-${citySlug}`
    : `${primarySlug}-jobs`;

  return [
    {
      id: 'linkedin_india',
      platform: 'LinkedIn India',
      url: `https://www.linkedin.com/jobs/search/?${linkedinParams.toString()}`,
    },
    {
      id: 'internshala',
      platform: 'Internshala',
      url: internshalaUrl,
    },
    {
      id: 'unstop',
      platform: 'Unstop',
      url: `https://unstop.com/${unstopPath}?${unstopParams.toString()}`,
    },
    {
      id: 'naukri',
      platform: 'Naukri',
      url: `https://www.naukri.com/${naukriBaseSlug}?${naukriParams.toString()}`,
    },
    {
      id: 'instahyre',
      platform: 'Instahyre',
      url: `https://www.instahyre.com/${instahyreSlug}/`,
    },
  ];
}
