export const EXPERIENCE_LEVELS = Object.freeze([
  {
    id: 'fresher',
    label: 'Fresher / Intern',
    defaultKeywords: 'Software Engineer, Python',
    negativeKeywords: [
      'Recruiter',
      'Sales',
      'Account Executive',
      'Senior',
      'Principal',
      'Staff',
      'Manager',
      'Director',
      'Lead',
      'Head of',
    ],
  },
  {
    id: 'experienced',
    label: 'Experienced',
    defaultKeywords: 'Software Engineer, Python',
    negativeKeywords: ['Recruiter', 'Sales', 'Account Executive'],
  },
]);

export const CANDIDATE_TRACKS = Object.freeze([
  {
    id: 'fresher_india',
    label: 'Fresher / Intern',
    defaultKeywords: 'Software Engineer, Python',
    negativeKeywords: [
      'Recruiter',
      'Sales',
      'Account Executive',
      'Senior',
      'Principal',
      'Staff',
      'Manager',
      'Director',
      'Lead',
      'Head of',
    ],
    defaultCity: 'all_india',
    defaultPackId: 'all_top_india',
  },
  {
    id: 'tech_pro_india',
    label: 'Experienced',
    defaultKeywords: 'Software Engineer, Python',
    negativeKeywords: ['Recruiter', 'Sales', 'Account Executive'],
    defaultCity: 'all_india',
    defaultPackId: 'all_top_india',
  },
]);

export const TRACK_BY_ID = Object.freeze(
  Object.fromEntries(CANDIDATE_TRACKS.map((track) => [track.id, track])),
);

export const VERIFIED_INDIA_BOARDS = Object.freeze({
  razorpay: Object.freeze({
    name: 'Razorpay',
    careers_url:
      'https://job-boards.greenhouse.io/razorpaysoftwareprivatelimited',
    provider: 'greenhouse',
  }),
  freshworks: Object.freeze({
    name: 'Freshworks',
    careers_url: 'https://careers.smartrecruiters.com/freshworks',
    provider: 'smartrecruiters',
  }),
  atlassian: Object.freeze({
    name: 'Atlassian',
    careers_url: 'https://www.atlassian.com/company/careers/all-jobs',
    provider: 'atlassian',
  }),
  cred: Object.freeze({
    name: 'CRED',
    careers_url: 'https://jobs.lever.co/cred',
    provider: 'lever',
  }),
  stripe: Object.freeze({
    name: 'Stripe',
    careers_url: 'https://job-boards.greenhouse.io/stripe',
    provider: 'greenhouse',
  }),
  glean: Object.freeze({
    name: 'Glean',
    careers_url: 'https://job-boards.greenhouse.io/gleanwork',
    provider: 'greenhouse',
  }),
  databricks: Object.freeze({
    name: 'Databricks',
    careers_url: 'https://job-boards.greenhouse.io/databricks',
    provider: 'greenhouse',
  }),
  cohere: Object.freeze({
    name: 'Cohere',
    careers_url: 'https://jobs.ashbyhq.com/cohere',
    provider: 'ashby',
  }),
});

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
    url: 'https://job-boards.greenhouse.io/stripe',
    provider: 'greenhouse',
  },
  {
    label: 'Palantir',
    company: 'Palantir',
    url: 'https://jobs.lever.co/palantir',
    provider: 'lever',
  },
]);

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

export const INDIA_ATS_PACKS = Object.freeze([
  {
    id: 'all_top_india',
    title: 'All Top India Companies',
    companies: Object.freeze([
      packEntry(VERIFIED_INDIA_BOARDS.razorpay),
      packEntry(VERIFIED_INDIA_BOARDS.freshworks),
      packEntry(VERIFIED_INDIA_BOARDS.atlassian),
      packEntry(VERIFIED_INDIA_BOARDS.cred),
      packEntry(VERIFIED_INDIA_BOARDS.stripe),
    ]),
  },
  {
    id: 'india_fintech',
    title: 'Fintech',
    companies: Object.freeze([
      packEntry(VERIFIED_INDIA_BOARDS.razorpay),
      packEntry(VERIFIED_INDIA_BOARDS.cred),
      packEntry(VERIFIED_INDIA_BOARDS.stripe),
    ]),
  },
  {
    id: 'india_tech_saas',
    title: 'Tech & SaaS',
    companies: Object.freeze([
      packEntry(VERIFIED_INDIA_BOARDS.freshworks),
      packEntry(VERIFIED_INDIA_BOARDS.atlassian),
      packEntry(VERIFIED_INDIA_BOARDS.glean),
      packEntry(VERIFIED_INDIA_BOARDS.databricks),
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
      'NCR',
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
    id: 'remote',
    label: 'Remote',
    searchCityLabel: 'Remote',
    allowKeywords: ['Remote', 'Anywhere', 'Work from Home', 'WFH'],
  },
]);

export function buildLocationFilterForCity(cityId) {
  if (!cityId || cityId === 'all') {
    return null;
  }
  const normalizedId = cityId === 'remote_anywhere' ? 'remote' : cityId;
  const found = INDIA_CITY_OPTIONS.find((opt) => opt.id === normalizedId);
  if (
    !found ||
    !Array.isArray(found.allowKeywords) ||
    found.allowKeywords.length === 0
  ) {
    return null;
  }
  const useRemoteTitleFallback =
    normalizedId === 'all_india' || normalizedId === 'remote';
  return useRemoteTitleFallback
    ? { allow: [...found.allowKeywords], remote_title_fallback: true }
    : { allow: [...found.allowKeywords] };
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

const CLEAN_RESUME_ROLE_RULES = Object.freeze([
  {
    label: 'Data Analyst',
    pattern: /\bdata analyst\b|\bbusiness intelligence\b/i,
  },
  {
    label: 'Data Engineer',
    pattern: /\bdata engineer\b|\bspark\b|\bdatabricks\b/i,
  },
  {
    label: 'Machine Learning Engineer',
    pattern: /\bmachine learning\b|\bdeep learning\b|\bgenai\b/i,
  },
  {
    label: 'DevOps Engineer',
    pattern: /\bdevops\b|\bsre\b|\bsite reliability\b|\bkubernetes\b/i,
  },
  {
    label: 'Android Developer',
    pattern: /\bandroid\b|\bkotlin\b/i,
  },
  {
    label: 'Python Developer',
    pattern: /\bpython\b|\bfastapi\b|\bdjango\b/i,
  },
  {
    label: 'Java Developer',
    pattern: /\bjava\b(?!script)|\bspring\s*boot\b/i,
  },
  {
    label: 'React Developer',
    pattern: /\breact(?:\.js|js)?\b|\bnext(?:\.js|js)\b/i,
  },
  {
    label: 'Node.js Developer',
    pattern: /\bnode(?:\.js|js)\b|\bexpress(?:\.js|js)?\b/i,
  },
  {
    label: 'Go Developer',
    pattern: /\bgolang\b|\bgo\s+(?:developer|engineer)\b/i,
  },
  {
    label: 'Full Stack Developer',
    pattern: /\bfull[\s-]?stack\b/i,
  },
  {
    label: 'Frontend Developer',
    pattern: /\bfrontend\b|\bfront-end\b/i,
  },
  {
    label: 'Backend Engineer',
    pattern: /\bbackend\b|\bback-end\b/i,
  },
  {
    label: 'Software Engineer',
    pattern: /\bsoftware engineer\b|\bsde\b|\bdeveloper\b|\bengineer\b/i,
  },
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
 * Extract one clean 1-2 word search role (e.g. "Python Developer" or "Software Engineer")
 * deterministically from the candidate's Vault resume and approved facts.
 */
export function extractResumeKeywordHints(cvText, approvedFacts = []) {
  const factCorpusParts = [];
  if (Array.isArray(approvedFacts)) {
    for (const fact of approvedFacts) {
      if (!fact || typeof fact !== 'object') continue;
      const key = String(fact.fact_key || '').trim().toLowerCase();
      const val =
        typeof fact.fact_value === 'string' ? fact.fact_value.trim() : '';
      if (val && ROLE_OR_SKILL_FACT_KEYS.has(key)) {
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

  for (const rule of CLEAN_RESUME_ROLE_RULES) {
    if (rule.pattern.test(combinedText)) {
      return [rule.label];
    }
  }

  return ['Software Engineer'];
}

function slugifySearchTerm(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const INSTAHYRE_SKILL_MAP = Object.freeze([
  { slug: 'python', pattern: /\bpython\b/i },
  { slug: 'java', pattern: /\bjava\b(?!script)/i },
  { slug: 'reactjs', pattern: /\breact(?:\.js|js)?\b/i },
  { slug: 'nodejs', pattern: /\bnode(?:\.js|js)?\b/i },
  { slug: 'javascript', pattern: /\bjavascript\b|\btypescript\b/i },
  { slug: 'golang', pattern: /\bgolang\b|\bgo\b/i },
  { slug: 'backend', pattern: /\bbackend\b|\bfastapi\b|\bdjango\b|\bspring\b/i },
  { slug: 'frontend', pattern: /\bfrontend\b/i },
  { slug: 'full-stack', pattern: /\bfull[\s-]?stack\b/i },
  { slug: 'data-science', pattern: /\bdata\b|\bsql\b|\banalyst\b/i },
  { slug: 'machine-learning', pattern: /\bmachine learning\b|\bai\b|\bllm\b/i },
  { slug: 'devops', pattern: /\bdevops\b|\baws\b|\bkubernetes\b|\bsre\b/i },
  { slug: 'android', pattern: /\bandroid\b|\bkotlin\b/i },
  { slug: 'software-engineering', pattern: /\bsoftware\b|\bsde\b|\bengineer\b|\bintern\b/i },
]);

const INSTAHYRE_CITY_SLUGS = Object.freeze({
  bengaluru: 'bangalore',
  delhi_ncr: 'delhi',
  hyderabad: 'hyderabad',
  pune: 'pune',
  mumbai: 'mumbai',
});

const NAUKRI_CITY_META = Object.freeze({
  bengaluru: { slug: 'bengaluru', param: 'Bengaluru' },
  delhi_ncr: { slug: 'delhi-ncr', param: 'Delhi / NCR' },
  hyderabad: { slug: 'hyderabad', param: 'Hyderabad' },
  pune: { slug: 'pune', param: 'Pune' },
  mumbai: { slug: 'mumbai', param: 'Mumbai' },
});

const LINKEDIN_CITY_LOCATIONS = Object.freeze({
  all_india: 'India',
  remote: 'India',
  bengaluru: 'Bengaluru, Karnataka, India',
  delhi_ncr: 'Delhi, India',
  hyderabad: 'Hyderabad, Telangana, India',
  pune: 'Pune, Maharashtra, India',
  mumbai: 'Mumbai, Maharashtra, India',
});

/**
 * Build live external search links for top Indian job portals.
 */
export function buildIndianPlatformLinks({
  experienceLevel = 'fresher',
  track = '',
  keywords = '',
  city = 'all_india',
} = {}) {
  const isFresher =
    track === 'fresher_india' ||
    (track !== 'tech_pro_india' && experienceLevel === 'fresher');

  const normalizedCityId = city === 'remote_anywhere' ? 'remote' : city;
  const cityObj =
    INDIA_CITY_OPTIONS.find((c) => c.id === normalizedCityId) ||
    INDIA_CITY_OPTIONS[0];
  const isRemote = cityObj.id === 'remote';

  const parsedKeywords = String(keywords || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const fallbackTerms = isFresher
    ? ['Software Engineer', 'Intern']
    : ['Software Engineer'];
  const topTerms = (
    parsedKeywords.length > 0 ? parsedKeywords : fallbackTerms
  ).slice(0, 3);

  const queryText = topTerms.join(' ').trim() || 'Software Engineer';
  const primaryTerm = topTerms[0] || 'Software Engineer';
  const primarySlug =
    slugifySearchTerm(primaryTerm) || 'software-engineer';

  // 1. LinkedIn India
  const linkedinLocation =
    LINKEDIN_CITY_LOCATIONS[cityObj.id] || 'India';
  const linkedinParams = new URLSearchParams({
    keywords: queryText,
    location: linkedinLocation,
  });
  if (isFresher) {
    linkedinParams.set('f_E', '1,2');
  }
  if (isRemote) {
    linkedinParams.set('f_WT', '2');
  }
  const linkedinUrl = `https://www.linkedin.com/jobs/search/?${linkedinParams.toString()}`;

  // 2. Internshala
  const internshalaRoute = isFresher ? 'internships' : 'jobs';
  const internshalaKeyword = encodeURIComponent(primaryTerm.toLowerCase());
  const internshalaUrl = `https://internshala.com/${internshalaRoute}/keywords-${internshalaKeyword}/`;

  // 3. Unstop
  const unstopRoute = isFresher ? 'internships' : 'jobs';
  const unstopParams = new URLSearchParams({
    oppstatus: 'open',
    searchTerm: primaryTerm,
  });
  const unstopUrl = `https://unstop.com/${unstopRoute}?${unstopParams.toString()}`;

  // 4. Naukri
  const naukriParams = new URLSearchParams({ k: queryText });
  if (isFresher) {
    naukriParams.set('experience', '0');
  }
  let naukriPath = `${primarySlug}-jobs`;
  if (isRemote) {
    naukriParams.set('wfhType', '2');
  } else if (NAUKRI_CITY_META[cityObj.id]) {
    naukriPath = `${primarySlug}-jobs-in-${NAUKRI_CITY_META[cityObj.id].slug}`;
    naukriParams.set('l', NAUKRI_CITY_META[cityObj.id].param);
  }
  const naukriUrl = `https://www.naukri.com/${naukriPath}?${naukriParams.toString()}`;

  // 5. Instahyre
  const matchedSkill = INSTAHYRE_SKILL_MAP.find((entry) =>
    entry.pattern.test(queryText),
  )?.slug;
  const instahyreCity = INSTAHYRE_CITY_SLUGS[cityObj.id] || '';
  let instahyreUrl = 'https://www.instahyre.com/search-jobs/';
  if (isRemote) {
    instahyreUrl = 'https://www.instahyre.com/work-from-home-jobs/';
  } else if (matchedSkill && instahyreCity) {
    instahyreUrl = `https://www.instahyre.com/${matchedSkill}-jobs-in-${instahyreCity}/`;
  } else if (matchedSkill) {
    instahyreUrl = `https://www.instahyre.com/${matchedSkill}-jobs/`;
  } else if (instahyreCity) {
    instahyreUrl = `https://www.instahyre.com/jobs-in-${instahyreCity}/`;
  }

  return [
    { id: 'linkedin_india', platform: 'LinkedIn India', url: linkedinUrl },
    { id: 'internshala', platform: 'Internshala', url: internshalaUrl },
    { id: 'unstop', platform: 'Unstop', url: unstopUrl },
    { id: 'naukri', platform: 'Naukri', url: naukriUrl },
    { id: 'instahyre', platform: 'Instahyre', url: instahyreUrl },
  ];
}
