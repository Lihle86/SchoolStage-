import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { EducationEntry, EducationLevel, OrganizationType, UserRole } from '../src/types.ts';

export interface StoredAccount {
  id: string;
  firstName: string;
  surname: string;
  fullName: string;
  username: string;
  phone: string;
  normalizedPhone: string;
  phoneNumber?: string;
  phoneVerified?: boolean;
  email?: string;
  authEmail?: string;
  recoveryEmail?: string;
  schoolName?: string;
  educationLevel?: EducationLevel;
  graduationYear?: string;
  educationHistory?: EducationEntry[];
  avatarKey?: string;
  pinSalt: string;
  pinHash: string;
  appLockEnabled?: boolean;
  appLockSalt?: string;
  appLockHash?: string;
  biometricEnabled: boolean;
  fingerprintRawId?: string;
  role: UserRole;
  createdAt: string;
}

export interface StoredOrgAccount {
  id: string;
  fullName: string;
  firstName: string;
  surname: string;
  username: string;
  email: string;
  normalizedEmail: string;
  organizationCode: string;
  organizationName: string;
  organizationType: OrganizationType;
  emailVerified: boolean;
  passwordSalt: string;
  passwordHash: string;
  appLockEnabled?: boolean;
  appLockSalt?: string;
  appLockHash?: string;
  biometricEnabled?: boolean;
  fingerprintRawId?: string;
  role: UserRole;
  createdAt: string;
}

interface AuthDatabaseFile {
  version: number;
  publicAccounts: StoredAccount[];
  orgAccounts: StoredOrgAccount[];
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const AUTH_DB_PATH = path.resolve(DATA_DIR, 'auth_accounts.json');

function assertConfinedAuthPath(targetPath: string): void {
  const normalizedDataDir = DATA_DIR.endsWith(path.sep) ? DATA_DIR : DATA_DIR + path.sep;
  if (!targetPath.startsWith(normalizedDataDir)) {
    throw new Error('Invalid auth database file path outside confined data directory.');
  }
}

export function loadAuthAccounts(): {
  publicAccounts: StoredAccount[];
  orgAccounts: StoredOrgAccount[];
} {
  assertConfinedAuthPath(AUTH_DB_PATH);
  fs.mkdirSync(DATA_DIR, { recursive: true });

  if (!fs.existsSync(AUTH_DB_PATH)) {
    const empty: AuthDatabaseFile = { version: 1, publicAccounts: [], orgAccounts: [] };
    saveAuthAccounts(empty.publicAccounts, empty.orgAccounts);
    return { publicAccounts: [], orgAccounts: [] };
  }

  try {
    const raw = fs.readFileSync(AUTH_DB_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AuthDatabaseFile>;
    return {
      publicAccounts: Array.isArray(parsed.publicAccounts) ? parsed.publicAccounts : [],
      orgAccounts: Array.isArray(parsed.orgAccounts) ? parsed.orgAccounts : [],
    };
  } catch {
    return { publicAccounts: [], orgAccounts: [] };
  }
}

export function saveAuthAccounts(
  publicAccounts: StoredAccount[],
  orgAccounts: StoredOrgAccount[]
): void {
  assertConfinedAuthPath(AUTH_DB_PATH);
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tempPath = path.resolve(DATA_DIR, `auth_accounts.${process.pid}.tmp`);
  assertConfinedAuthPath(tempPath);
  const payload: AuthDatabaseFile = {
    version: 1,
    publicAccounts,
    orgAccounts,
  };
  fs.writeFileSync(tempPath, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tempPath, AUTH_DB_PATH);
}
