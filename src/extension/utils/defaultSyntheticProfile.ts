import type { CandidateLocalProfile, WorkExperienceItem } from './types';

export const STORAGE_KEY_PROFILE = 'hireloop_candidate_profile';
export const STORAGE_KEY_WORK_EXPERIENCES = 'hireloop_work_experiences';

export const DEFAULT_SYNTHETIC_PROFILE: CandidateLocalProfile = {
  first_name: 'Aarav',
  last_name: 'Sharma',
  full_name: 'Aarav Sharma',
  email: 'aarav.sharma.synthetic@example.com',
  phone_code: '+91',
  phone_number: '9888000001',
  street_address: '42 Synthetic Tech Park Road',
  city: 'Bengaluru',
  state: 'Karnataka',
  pincode: '560001',
  country: 'India',
  linkedin_url: 'https://linkedin.com/in/aarav-sharma-synthetic',
  github_url: 'https://github.com/aarav-sharma-synthetic',
  portfolio_url: 'https://aarav-synthetic.example.dev',
  current_company: 'FinTech Corp',
  current_title: 'Senior Backend Engineer',
};

export const DEFAULT_SYNTHETIC_WORK_EXPERIENCES: WorkExperienceItem[] = [
  {
    company_name: 'FinTech Corp',
    job_title: 'Senior Backend Engineer',
    location: 'Bengaluru, India',
    start_date: '01/2023',
    end_date: 'Present',
    is_current_role: true,
    summary_text:
      'Built Python FastAPI microservices and pgvector search pipelines serving 2M+ requests/day.',
  },
  {
    company_name: 'CloudSys',
    job_title: 'Backend Software Engineer',
    location: 'Bengaluru, India',
    start_date: '06/2020',
    end_date: '12/2022',
    is_current_role: false,
    summary_text:
      'Designed PostgreSQL data models, Redis caching layers, and CI/CD automation pipelines.',
  },
];
