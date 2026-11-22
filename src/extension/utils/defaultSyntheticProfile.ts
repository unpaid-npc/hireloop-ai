import type { CandidateLocalProfile } from './types';

export const STORAGE_KEY_PROFILE = 'hireloop_candidate_profile';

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
