import type { VerifiedOrganization } from '../types.ts';

export const VERIFIED_ORGANIZATIONS: VerifiedOrganization[] = [
  {
    code: 'SCHOOL123',
    name: 'Khayelitsha High School',
    type: 'School',
    allowedDomains: ['khayelitshahigh.edu.za', 'khayelitshahigh.co.za'],
    location: 'Khayelitsha, Western Cape',
    registrationId: 'EMIS-10948271',
    description:
      'Verified public secondary school campus portal. Official staff, principals, and SGB administrators register once using their school email after scanning the campus QR poster.',
  },
  {
    code: 'COMP456',
    name: 'Golden Arrow & Cape Youth Logistics',
    type: 'Company',
    allowedDomains: ['goldenarrow.co.za', 'gabs.co.za'],
    location: 'Cape Town Metro, Western Cape',
    registrationId: 'CIPC-1962/004819/07',
    description:
      'Verified private sector fleet and bursary partner. Company communications and youth sponsorship officers register once via the office QR gate and corporate email.',
  },
];

const PUBLIC_BLOCKED_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.co.za',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'icloud.com',
  'me.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'gmx.com',
  'mail.com',
  'yandex.com',
  'mweb.co.za',
  'webmail.co.za',
]);

export function findOrganizationByCode(rawCode?: string | null): VerifiedOrganization | null {
  if (typeof rawCode !== 'string') return null;
  const normalized = rawCode.trim().toUpperCase();
  if (!normalized) return null;
  return VERIFIED_ORGANIZATIONS.find((org) => org.code.toUpperCase() === normalized) || null;
}

export function normalizeEmail(rawEmail?: string | null): string {
  if (typeof rawEmail !== 'string') return '';
  return rawEmail.trim().toLowerCase();
}

export function isBasicEmailValid(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export function validateEmailAgainstOrganization(
  rawEmail: string,
  org: VerifiedOrganization
):
  | { valid: true; normalizedEmail: string; domain: string }
  | { valid: false; error: string } {
  const normalizedEmail = normalizeEmail(rawEmail);
  if (!isBasicEmailValid(normalizedEmail)) {
    return { valid: false, error: 'Please enter a valid official email address.' };
  }

  const domain = normalizedEmail.split('@')[1] || '';
  if (PUBLIC_BLOCKED_EMAIL_DOMAINS.has(domain)) {
    return {
      valid: false,
      error: `Personal email domains (@${domain}) are blocked. Use your official ${org.name} address (${org.allowedDomains.map((d) => `@${d}`).join(' or ')}).`,
    };
  }

  const allowed = org.allowedDomains.some((d) => d.toLowerCase() === domain);
  if (!allowed) {
    return {
      valid: false,
      error: `Email domain @${domain} is not approved for ${org.name}. Allowed: ${org.allowedDomains.map((d) => `@${d}`).join(', ')}.`,
    };
  }

  return { valid: true, normalizedEmail, domain };
}
