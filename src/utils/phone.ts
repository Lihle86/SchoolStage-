export const INVITE_URL = 'https://schoolstages.org';
export const INVITE_SHARE_MESSAGE =
  'Join me on SchoolStage to reconnect with old school friends: https://schoolstages.org';

export interface CountryDialOption {
  code: string;
  label: string;
  shortName: string;
  exactDigits?: number;
  example: string;
}

export const COUNTRY_DIAL_OPTIONS: CountryDialOption[] = [
  { code: '+27', label: '+27 (South Africa)', shortName: 'ZA +27', exactDigits: 9, example: '841234567' },
  { code: '+263', label: '+263 (Zimbabwe)', shortName: 'ZW +263', example: '712345678' },
  { code: '+264', label: '+264 (Namibia)', shortName: 'NA +264', example: '811234567' },
  { code: '+267', label: '+267 (Botswana)', shortName: 'BW +267', example: '71123456' },
  { code: '+258', label: '+258 (Mozambique)', shortName: 'MZ +258', example: '821234567' },
  { code: '+266', label: '+266 (Lesotho)', shortName: 'LS +266', example: '58123456' },
  { code: '+268', label: '+268 (Eswatini)', shortName: 'SZ +268', example: '76123456' },
  { code: '+234', label: '+234 (Nigeria)', shortName: 'NG +234', example: '8031234567' },
  { code: '+254', label: '+254 (Kenya)', shortName: 'KE +254', example: '712345678' },
  { code: '+44', label: '+44 (United Kingdom)', shortName: 'UK +44', example: '7700900123' },
  { code: '+1', label: '+1 (USA / Canada)', shortName: 'US +1', example: '2025550143' },
];

export const STRICT_SA_PHONE_REGEX = /^\+27[1-9]\d{8}$/;
export const LEADING_ZERO_ERROR = 'Do not start with 0 — enter 9 digits after +27';
export const SA_HELPER_TEXT = 'Enter 9 digits without the leading 0 (e.g. 841234567)';
export const DUPLICATE_PHONE_SIGNUP_ERROR =
  'This number is already registered. Please log in with your password.';
export const DUPLICATE_PHONE_CHANGE_ERROR =
  'This phone number already belongs to another SchoolStage member. Please use a different phone number.';

/**
 * Splits a stored E.164 phone number (e.g. "+27841234567") into { countryCode, localDigits }
 * for pre-filling StrictPhoneInput fields.
 */
export function splitE164ToStrictParts(rawPhone?: string): {
  countryCode: string;
  localDigits: string;
} {
  const normalized = normalizePhonePlus27(rawPhone || '');
  if (!normalized) {
    return { countryCode: '+27', localDigits: '' };
  }
  const sortedCodes = [...COUNTRY_DIAL_OPTIONS]
    .map((o) => o.code)
    .sort((a, b) => b.length - a.length);
  for (const code of sortedCodes) {
    if (normalized.startsWith(code)) {
      return {
        countryCode: code,
        localDigits: normalized.slice(code.length).replace(/\D/g, ''),
      };
    }
  }
  return {
    countryCode: '+27',
    localDigits: normalized.replace(/^\+27/, '').replace(/\D/g, ''),
  };
}

/**
 * Sanitizes typed local digits for a country-code phone field:
 * removes all spaces and non-digit characters.
 */
export function stripPhoneSpacesAndNonDigits(raw: string): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, '').replace(/\D/g, '');
}

/**
 * Validates Country Code + Local Digits strictly for Sign-Up, Login, Search & Manual Check.
 * Blocks leading 0 for +27 with the required error message.
 */
export function validateStrictPhoneParts(
  countryCode: string,
  rawLocalDigits: string,
  options?: { allowPartialForSearch?: boolean }
): {
  valid: boolean;
  e164: string;
  cleanDigits: string;
  error: string | null;
} {
  const code = (countryCode || '+27').trim().startsWith('+')
    ? (countryCode || '+27').trim()
    : `+${(countryCode || '27').replace(/\D/g, '')}`;
  const cleanDigits = stripPhoneSpacesAndNonDigits(rawLocalDigits);

  if (code === '+27') {
    if (/^0[1-9]\d{8}$/.test(cleanDigits)) {
      const trimmedNine = cleanDigits.slice(1);
      return {
        valid: true,
        e164: `+27${trimmedNine}`,
        cleanDigits: trimmedNine,
        error: null,
      };
    }
    if (/^270[1-9]\d{8}$/.test(cleanDigits)) {
      const trimmedNine = cleanDigits.slice(3);
      return {
        valid: true,
        e164: `+27${trimmedNine}`,
        cleanDigits: trimmedNine,
        error: null,
      };
    }
    if (/^27[1-9]\d{8}$/.test(cleanDigits)) {
      const trimmedNine = cleanDigits.slice(2);
      return {
        valid: true,
        e164: `+27${trimmedNine}`,
        cleanDigits: trimmedNine,
        error: null,
      };
    }
    if (cleanDigits.startsWith('0')) {
      return {
        valid: false,
        e164: '',
        cleanDigits,
        error: LEADING_ZERO_ERROR,
      };
    }

    if (options?.allowPartialForSearch) {
      if (!cleanDigits) {
        return { valid: true, e164: '', cleanDigits: '', error: null };
      }
      if (cleanDigits.length > 9) {
        return {
          valid: false,
          e164: `+27${cleanDigits.slice(0, 9)}`,
          cleanDigits: cleanDigits.slice(0, 9),
          error: 'Enter 9 digits after +27 (e.g. 841234567).',
        };
      }
      return {
        valid: true,
        e164: `+27${cleanDigits}`,
        cleanDigits,
        error: null,
      };
    }

    if (cleanDigits.length !== 9) {
      return {
        valid: false,
        e164: '',
        cleanDigits,
        error: SA_HELPER_TEXT,
      };
    }

    const formatted = `+27${cleanDigits}`;
    if (!STRICT_SA_PHONE_REGEX.test(formatted)) {
      return {
        valid: false,
        e164: '',
        cleanDigits,
        error: LEADING_ZERO_ERROR,
      };
    }

    return {
      valid: true,
      e164: formatted,
      cleanDigits,
      error: null,
    };
  }

  // International country codes
  if (cleanDigits.startsWith('0')) {
    return {
      valid: false,
      e164: '',
      cleanDigits,
      error: `Do not start with 0 — enter digits after ${code}`,
    };
  }

  if (options?.allowPartialForSearch) {
    return {
      valid: true,
      e164: cleanDigits ? `${code}${cleanDigits}` : '',
      cleanDigits,
      error: null,
    };
  }

  if (cleanDigits.length < 7 || cleanDigits.length > 13) {
    return {
      valid: false,
      e164: '',
      cleanDigits,
      error: `Enter 7 to 13 digits after ${code} (no leading 0).`,
    };
  }

  return {
    valid: true,
    e164: `${code}${cleanDigits}`,
    cleanDigits,
    error: null,
  };
}

/**
 * Normalizes phonebook / contact numbers (e.g. from device Contacts API or .vcf)
 * to strict +27XXXXXXXXX format for South Africa or +<country><digits> internationally.
 */
export function normalizePhonePlus27(raw: string): string {
  if (typeof raw !== 'string') return '';
  const stripped = raw.replace(/[\s\-().]+/g, '');
  let digits = stripped.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  // Map South African phonebook local format (e.g. "084 123 4567" -> "+27841234567")
  if (digits.startsWith('0') && digits.length === 10) {
    digits = `27${digits.slice(1)}`;
  } else if (digits.startsWith('270') && digits.length === 12) {
    digits = `27${digits.slice(3)}`;
  }
  if (digits.startsWith('27')) {
    const candidate = `+${digits}`;
    return STRICT_SA_PHONE_REGEX.test(candidate) ? candidate : '';
  }
  if (digits.length < 8 || digits.length > 15) return '';
  return `+${digits}`;
}

export function buildWhatsAppInviteHref(
  phone?: string,
  contactName?: string,
  customMessage?: string
): string {
  const text = customMessage?.trim()
    ? customMessage.trim()
    : contactName
    ? `Hi ${contactName}, ${INVITE_SHARE_MESSAGE}`
    : INVITE_SHARE_MESSAGE;
  const normalized = phone ? normalizePhonePlus27(phone) : '';
  const waTarget = normalized ? normalized.replace(/\D/g, '') : '';
  return waTarget
    ? `https://wa.me/${waTarget}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function buildSmsInviteHref(phone?: string, contactName?: string): string {
  const text = contactName
    ? `Hi ${contactName}, ${INVITE_SHARE_MESSAGE}`
    : INVITE_SHARE_MESSAGE;
  const normalized = phone ? normalizePhonePlus27(phone) : '';
  return normalized
    ? `sms:${normalized}?&body=${encodeURIComponent(text)}`
    : `sms:?&body=${encodeURIComponent(text)}`;
}

export interface NormalizedDeviceContact {
  name: string;
  tel: string[];
  email: string[];
}

interface CapacitorContactsPlugin {
  requestPermissions?: () => Promise<{ contacts?: string }>;
  getContacts?: (options?: {
    projection?: { name?: boolean; phones?: boolean; emails?: boolean };
  }) => Promise<{
    contacts?: Array<{
      name?: { display?: string; given?: string; family?: string };
      phones?: Array<{ number?: string }>;
      emails?: Array<{ address?: string }>;
    }>;
  }>;
}

export function hasCapacitorNativeContacts(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as { Capacitor?: { Plugins?: { Contacts?: CapacitorContactsPlugin } } })
    .Capacitor;
  return Boolean(cap?.Plugins?.Contacts?.getContacts);
}

export async function readCapacitorNativeContacts(): Promise<NormalizedDeviceContact[] | null> {
  if (typeof window === 'undefined') return null;
  const cap = (window as { Capacitor?: { Plugins?: { Contacts?: CapacitorContactsPlugin } } })
    .Capacitor;
  const plugin = cap?.Plugins?.Contacts;
  if (!plugin?.getContacts) return null;

  if (plugin.requestPermissions) {
    const perm = await plugin.requestPermissions();
    if (perm?.contacts === 'denied') {
      throw new Error('Android READ_CONTACTS permission was denied.');
    }
  }

  const result = await plugin.getContacts({
    projection: { name: true, phones: true, emails: true },
  });

  const rows = Array.isArray(result?.contacts) ? result.contacts : [];
  return rows
    .map((entry) => {
      const display =
        entry.name?.display ||
        [entry.name?.given, entry.name?.family].filter(Boolean).join(' ') ||
        '';
      const tel = (entry.phones || [])
        .map((p) => (p.number ? normalizePhonePlus27(p.number) : ''))
        .filter(Boolean);
      const email = (entry.emails || [])
        .map((e) => (e.address ? e.address.trim() : ''))
        .filter(Boolean);
      return {
        name: display.trim() || tel[0] || email[0] || 'Phone Contact',
        tel,
        email,
      };
    })
    .filter((c) => c.tel.length > 0 || c.email.length > 0);
}
