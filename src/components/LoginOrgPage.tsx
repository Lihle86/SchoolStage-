import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  AtSign,
  CheckCircle2,
  Eye,
  EyeOff,
  Fingerprint,
  GraduationCap,
  KeyRound,
  Link2,
  LockKeyhole,
  Mail,
  MessageSquareHeart,
  Plus,
  QrCode,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { auth } from '../firebase';
import {
  buildSyntheticPhoneAuthEmail,
  refreshCloudEmailVerificationStatus,
  registerCloudAccountWithPhoneAndPassword,
  resendCloudVerificationEmail,
  sendCloudFreePasswordReset,
  signInCloudWithPhoneOrEmail,
  syncMemberProfileToCloud,
  updateCloudMemberNameFields,
} from '../services/firebaseCloud';
import type { EducationEntry, EducationLevel, SchoolAttendedEntry, UserProfile } from '../types';
import {
  findLocalMemberAccount,
  saveLocalMemberAccount,
  verifyLocalMemberPassword,
} from '../utils/deviceSession';
import {
  DUPLICATE_PHONE_SIGNUP_ERROR,
  normalizePhonePlus27,
  splitE164ToStrictParts,
  validateStrictPhoneParts,
} from '../utils/phone';
import {
  BIOMETRIC_CHROME_MESSAGE,
  fetchPreloadedAllowCredentials,
  formatWebAuthnError,
  isPlatformFingerprintAvailable,
  isWebAuthnFeatureAllowed,
  loginWithHardwareFingerprint,
} from '../utils/webauthn';
import { OrgAuthSessionPayload, PublicAuthSessionPayload } from './OrgAuthLayout';
import { FivePillarsSection, MissionHeroCard } from './MissionPillarsShowcase';
import { StrictPhoneInput } from './StrictPhoneInput';

interface LoginOrgPageProps {
  initialEmail?: string | null;
  magicEmail?: string | null;
  magicToken?: string | null;
  redirectedFromProtected?: boolean;
  savedRawIds?: string[];
  cloudConnected?: boolean;
  cloudUserEmail?: string | null;
  onConnectCloudSync?: () => Promise<void> | void;
  onNavigate: (path: string) => void;
  onAuthenticated: (payload: OrgAuthSessionPayload, targetTab?: 'chats' | 'pages') => void;
  onPublicAuthenticated: (payload: PublicAuthSessionPayload) => void;
  onToast: (msg: string) => void;
}

const EDUCATION_LEVELS: EducationLevel[] = [
  'Primary',
  'High School',
  'Special Needs',
  'TVET',
  'University',
];

const SIGNUP_REQUIRED_ERROR =
  'Please enter your First Name, Surname, and School before signing up.';
const SIGNUP_NAME_ERROR =
  'Please enter your real First Name and Surname (minimum 2 words, letters only, at least 2 letters each).';
const REAL_NAME_WORD_REGEX = /^[A-Za-zÀ-ÖØ-öø-ÿ]{2,}$/;

function isPlaceholderMemberText(val: string | undefined | null): boolean {
  const clean = (val || '').trim().toLowerCase();
  return !clean || clean === 'member' || clean === 'schoolstage member' || clean === 'unknown';
}

function isValidRealNamePart(val: string | undefined | null): boolean {
  const clean = (val || '').trim();
  if (!clean || clean.includes('@') || isPlaceholderMemberText(clean)) return false;
  const words = clean.split(/\s+/).filter(Boolean);
  return words.length >= 1 && words.every((w) => REAL_NAME_WORD_REGEX.test(w));
}

function isValidRealFullNameParts(
  firstName: string | undefined | null,
  surname: string | undefined | null
): boolean {
  if (!isValidRealNamePart(firstName) || !isValidRealNamePart(surname)) return false;
  const allWords = `${(firstName || '').trim()} ${(surname || '').trim()}`
    .split(/\s+/)
    .filter(Boolean);
  return allWords.length >= 2 && allWords.every((w) => REAL_NAME_WORD_REGEX.test(w));
}

function hasUsableMemberName(val: string | undefined | null): boolean {
  const clean = (val || '').trim();
  return Boolean(clean && !clean.includes('@') && !isPlaceholderMemberText(clean));
}

function splitMemberFullName(fullName: string | undefined | null): {
  firstName: string;
  surname: string;
} {
  const clean = (fullName || '').trim();
  if (!hasUsableMemberName(clean)) return { firstName: '', surname: '' };
  const parts = clean.split(/\s+/).filter(Boolean);
  return {
    firstName: parts[0] || '',
    surname: parts.length > 1 ? parts.slice(1).join(' ') : '',
  };
}

function isIncompleteProfileName(
  firstName: string | undefined | null,
  surname: string | undefined | null
): boolean {
  return !isValidRealFullNameParts(firstName, surname);
}

export const LoginOrgPage: React.FC<LoginOrgPageProps> = ({
  initialEmail,
  magicEmail,
  magicToken,
  redirectedFromProtected,
  savedRawIds,
  onNavigate,
  onAuthenticated,
  onPublicAuthenticated,
  onToast,
}) => {
  // Top track: Public Member (Social Chat & Status) vs Verified Organization (Official Pages)
  const [accountTrack, setAccountTrack] = useState<'public' | 'org'>(
    initialEmail || magicEmail ? 'org' : 'public'
  );

  // Public Member state
  const [publicMode, setPublicMode] = useState<'signin' | 'signup'>('signin');
  const [pubFirstName, setPubFirstName] = useState('');
  const [pubSurname, setPubSurname] = useState('');
  const [pubUsername, setPubUsername] = useState('');
  const [pubCountryCode, setPubCountryCode] = useState('+27');
  const [pubPhoneDigits, setPubPhoneDigits] = useState('');
  const [pubPhoneError, setPubPhoneError] = useState<string | null>(null);
  const [pubEducationLevel, setPubEducationLevel] = useState<EducationLevel>('High School');
  const [pubSchoolName, setPubSchoolName] = useState('');
  const [pubStartYear, setPubStartYear] = useState('');
  const [pubGraduationYear, setPubGraduationYear] = useState('');
  const [pubEducationHistory, setPubEducationHistory] = useState<EducationEntry[]>([]);
  const [pubEmail, setPubEmail] = useState('');
  const [pubLoginIdentifier, setPubLoginIdentifier] = useState('');
  const [pubPin, setPubPin] = useState('');
  const [showPublicPassword, setShowPublicPassword] = useState(false);
  const [biometricSupported, setBiometricSupported] = useState(false);
  const [preloadedRawIds, setPreloadedRawIds] = useState<string[]>([]);

  // Verified Organization state
  const [mode, setMode] = useState<'password' | 'magic'>('password');
  const [email, setEmail] = useState(initialEmail || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [magicSent, setMagicSent] = useState(false);
  const [maskedEmail, setMaskedEmail] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [previewOtp, setPreviewOtp] = useState<string | null>(null);
  const [previewMagicToken, setPreviewMagicToken] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [duplicatePhoneConflict, setDuplicatePhoneConflict] = useState<{
    normalizedPhone: string;
    countryCode: string;
    localDigits: string;
  } | null>(null);
  const pubPinInputRef = useRef<HTMLInputElement | null>(null);

  // Free Email Password Reset state (no SMS)
  const [forgotPasswordMode, setForgotPasswordMode] = useState(false);
  const [forgotIdentifier, setForgotIdentifier] = useState('');

  // Registration touched state for inline validation feedback
  const [signupTouched, setSignupTouched] = useState(false);

  // Email verification gate shown after signup (or login of unverified email account)
  const [pendingVerification, setPendingVerification] = useState<{
    email: string;
    payload: PublicAuthSessionPayload;
    password: string;
  } | null>(null);

  // Name completion prompt shown when an existing account logs in without firstName/surname
  const [pendingProfileCompletion, setPendingProfileCompletion] = useState<{
    payload: PublicAuthSessionPayload;
    password: string;
    firstName: string;
    surname: string;
    schoolName: string;
    needsSchool: boolean;
  } | null>(null);

  useEffect(() => {
    isPlatformFingerprintAvailable()
      .then(setBiometricSupported)
      .catch(() => setBiometricSupported(false));
  }, []);

  useEffect(() => {
    if (!isWebAuthnFeatureAllowed()) {
      setPreloadedRawIds([]);
      return;
    }
    let cancelled = false;
    const phoneCheck = validateStrictPhoneParts(pubCountryCode, pubPhoneDigits);
    const normalized = phoneCheck.valid && phoneCheck.e164 ? phoneCheck.e164 : undefined;
    fetchPreloadedAllowCredentials(normalized)
      .then((ids) => {
        if (!cancelled) {
          setPreloadedRawIds(ids);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPreloadedRawIds([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [pubCountryCode, pubPhoneDigits]);

  useEffect(() => {
    if (initialEmail) {
      setAccountTrack('org');
      setEmail(initialEmail);
    }
  }, [initialEmail]);

  useEffect(() => {
    if (!magicEmail || !magicToken) return;
    let cancelled = false;
    setAccountTrack('org');
    setMode('magic');
    setEmail(magicEmail);
    setSubmitting(true);
    setErrorMsg(null);

    fetch('/api/org-auth/login/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: magicEmail, magicToken }),
    })
      .then(async (res) => {
        const data = (await res.json()) as OrgAuthSessionPayload & { error?: string };
        if (cancelled) return;
        if (!res.ok || !data.token || !data.user) {
          setErrorMsg(data.error || 'Magic link expired or invalid.');
          return;
        }
        onToast(`Signed in via Magic Link (${data.user.organizationName})`);
        onAuthenticated(data);
      })
      .catch(() => {
        if (!cancelled) setErrorMsg('Network error verifying magic link.');
      })
      .finally(() => {
        if (!cancelled) setSubmitting(false);
      });

    return () => {
      cancelled = true;
    };
  }, [magicEmail, magicToken]);

  const buildSignupHistory = (): EducationEntry[] => {
    const mergedHistory: EducationEntry[] = [...pubEducationHistory];
    const draftSchool = pubSchoolName.trim();
    const draftStart = pubStartYear.replace(/\D/g, '').slice(0, 4);
    const draftYear = pubGraduationYear.replace(/\D/g, '').slice(0, 4);
    if (draftSchool) {
      const exists = mergedHistory.some(
        (item) =>
          item.level === pubEducationLevel &&
          item.schoolName.trim().toLowerCase() === draftSchool.toLowerCase() &&
          item.year === (draftYear || draftStart)
      );
      if (!exists) {
        const normLower = draftSchool.toLowerCase().replace(/['’.,]/g, '').replace(/\s+/g, ' ');
        mergedHistory.unshift({
          level: pubEducationLevel,
          schoolName: draftSchool,
          institutionName: draftSchool,
          institutionLower: normLower,
          year: draftYear || draftStart,
          ...(draftStart ? { startYear: draftStart } : {}),
          ...(draftYear ? { endYear: draftYear } : {}),
        });
      }
    }
    return mergedHistory;
  };

  const clearPublicAuthSubModes = () => {
    setForgotPasswordMode(false);
    setPendingVerification(null);
    setPendingProfileCompletion(null);
    setSuccessMsg(null);
  };

  const effectiveSignupSchool =
    pubSchoolName.trim() || pubEducationHistory[0]?.schoolName?.trim() || '';
  const hasValidSignupFirst = isValidRealNamePart(pubFirstName);
  const hasValidSignupSurname = isValidRealNamePart(pubSurname);
  const hasValidSignupFullName = isValidRealFullNameParts(pubFirstName, pubSurname);
  const hasValidSignupSchool = !isPlaceholderMemberText(effectiveSignupSchool);
  const trimmedSignupEmail = pubEmail.trim().toLowerCase();
  const hasValidSignupEmail = Boolean(
    trimmedSignupEmail &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedSignupEmail) &&
      !trimmedSignupEmail.endsWith('@schoolstages.org')
  );
  const signupPhoneCheck = pubPhoneDigits.trim()
    ? validateStrictPhoneParts(pubCountryCode, pubPhoneDigits)
    : { valid: false, error: null, e164: '', cleanDigits: '' };
  const hasValidSignupPhone = Boolean(
    pubPhoneDigits.trim() && signupPhoneCheck.valid && signupPhoneCheck.e164
  );
  const isSignupCoreMissing =
    !hasValidSignupFirst || !hasValidSignupSurname || !hasValidSignupFullName || !hasValidSignupSchool;
  const isSignupFormValid =
    !isSignupCoreMissing &&
    (hasValidSignupEmail || hasValidSignupPhone) &&
    pubPin.trim().length >= 6;

  const handleGoToLoginWithPrefilledPhone = () => {
    const prefill = duplicatePhoneConflict?.normalizedPhone || '';
    if (duplicatePhoneConflict) {
      const parts = splitE164ToStrictParts(duplicatePhoneConflict.normalizedPhone);
      setPubCountryCode(duplicatePhoneConflict.countryCode || parts.countryCode);
      setPubPhoneDigits(duplicatePhoneConflict.localDigits || parts.localDigits);
      setPubLoginIdentifier(prefill);
    }
    clearPublicAuthSubModes();
    setAccountTrack('public');
    setPublicMode('signin');
    setPubPhoneError(null);
    setErrorMsg(null);
    setDuplicatePhoneConflict(null);
    onToast('Phone number pre-filled — enter your password to log in.');
    window.setTimeout(() => {
      pubPinInputRef.current?.focus();
    }, 60);
  };

  const handlePublicSignUp = async () => {
    setSignupTouched(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    setDuplicatePhoneConflict(null);

    const trimmedFirst = pubFirstName.trim();
    const trimmedSurname = pubSurname.trim();
    const mergedHistory = buildSignupHistory();
    const primaryEdu = mergedHistory[0];
    const resolvedSchool = (pubSchoolName.trim() || primaryEdu?.schoolName || '').trim();

    if (isPlaceholderMemberText(resolvedSchool)) {
      setErrorMsg(SIGNUP_REQUIRED_ERROR);
      return;
    }
    if (!isValidRealFullNameParts(trimmedFirst, trimmedSurname)) {
      setErrorMsg(SIGNUP_NAME_ERROR);
      return;
    }

    const recoveryEmail = pubEmail.trim().toLowerCase();
    const realRecoveryEmail =
      recoveryEmail && !recoveryEmail.endsWith('@schoolstages.org') ? recoveryEmail : '';
    if (realRecoveryEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(realRecoveryEmail)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    const hasPhoneInput = Boolean(pubPhoneDigits.trim());
    let normalizedPhone = '';
    if (hasPhoneInput) {
      const phoneCheck = validateStrictPhoneParts(pubCountryCode, pubPhoneDigits);
      if (!phoneCheck.valid || !phoneCheck.e164) {
        setPubPhoneError(phoneCheck.error);
        setErrorMsg(phoneCheck.error || 'Enter a valid South African phone number.');
        return;
      }
      normalizedPhone = normalizePhonePlus27(phoneCheck.e164) || phoneCheck.e164;
      setPubPhoneError(null);
    } else {
      setPubPhoneError(null);
    }

    if (!realRecoveryEmail) {
      setErrorMsg('Please enter a valid Email Address.');
      return;
    }

    const passwordValue = pubPin.trim();
    if (passwordValue.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }

    const fullNameInput = `${trimmedFirst} ${trimmedSurname}`.trim();

    setSubmitting(true);
    try {
      const reg = await registerCloudAccountWithPhoneAndPassword({
        firstName: trimmedFirst,
        surname: trimmedSurname,
        username:
          pubUsername.trim() ||
          `${trimmedFirst}${trimmedSurname}`.replace(/[^a-zA-Z0-9]/g, '').toLowerCase(),
        phone: normalizedPhone || undefined,
        recoveryEmail: realRecoveryEmail || undefined,
        password: passwordValue,
        schoolName: resolvedSchool,
        educationLevel: primaryEdu?.level || pubEducationLevel,
        graduationYear: primaryEdu?.year || pubGraduationYear || undefined,
        educationHistory: mergedHistory,
      });

      if (!reg.ok) {
        if (reg.alreadyRegistered && normalizedPhone) {
          const parts = splitE164ToStrictParts(normalizedPhone);
          setPubCountryCode(pubCountryCode || parts.countryCode);
          setPubPhoneDigits(pubPhoneDigits || parts.localDigits);
          setPubLoginIdentifier(normalizedPhone);
          setDuplicatePhoneConflict({
            normalizedPhone,
            countryCode: pubCountryCode || parts.countryCode,
            localDigits: pubPhoneDigits || parts.localDigits,
          });
        } else if (reg.alreadyRegistered && realRecoveryEmail) {
          setPubLoginIdentifier(realRecoveryEmail);
        }
        setErrorMsg(reg.error || 'Could not create your account. Please try again.');
        return;
      }

      const newUser: PublicAuthSessionPayload['user'] = {
        id: reg.user.uid,
        accountKind: 'public',
        firstName: trimmedFirst,
        surname: trimmedSurname,
        name: fullNameInput,
        fullName: fullNameInput,
        username:
          pubUsername.trim() ||
          `${trimmedFirst}${trimmedSurname}`.replace(/[^a-zA-Z0-9]/g, '').toLowerCase(),
        phone: reg.normalizedPhone,
        phoneNumber: reg.normalizedPhone,
        phoneVerified: false,
        verified: false,
        email: reg.recoveryEmail || undefined,
        authEmail: reg.authEmail,
        recoveryEmail: reg.recoveryEmail,
        schoolName: resolvedSchool,
        educationLevel: primaryEdu?.level || pubEducationLevel,
        graduationYear: primaryEdu?.year || undefined,
        educationHistory: mergedHistory,
        biometricEnabled: false,
        role: 'Public / Parent / Elder',
      };

      const payload: PublicAuthSessionPayload = {
        token: reg.idToken,
        user: newUser,
      };

      await saveLocalMemberAccount({ ...newUser, displayName: fullNameInput }, passwordValue);

      if (reg.recoveryEmail && !reg.user.emailVerified) {
        setPendingVerification({
          email: reg.recoveryEmail,
          payload,
          password: passwordValue,
        });
        setSuccessMsg(
          reg.verificationEmailSent
            ? `Verification link sent to ${reg.recoveryEmail}.`
            : 'Account created! Tap Resend Verification Email if you did not receive the link.'
        );
        return;
      }

      onToast(`Welcome ${fullNameInput}! Your account is ready.`);
      onPublicAuthenticated(payload);
    } catch {
      setErrorMsg('Could not create your account right now. Please check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckEmailVerified = async () => {
    if (!pendingVerification) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const res = await refreshCloudEmailVerificationStatus();
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not verify your email status right now.');
        return;
      }
      if (!res.emailVerified) {
        setErrorMsg(
          'Your email is not verified yet. Please click the verification link in your inbox, then tap I Have Verified again.'
        );
        return;
      }

      const pd = res.profileData || {};
      const authDisplay = hasUsableMemberName(res.user?.displayName)
        ? String(res.user?.displayName || '').trim()
        : '';
      const rawFullCandidate =
        (hasUsableMemberName(String(pd.fullName || '')) && String(pd.fullName || '').trim()) ||
        (hasUsableMemberName(String(pd.displayName || '')) && String(pd.displayName || '').trim()) ||
        (hasUsableMemberName(String(pd.name || '')) && String(pd.name || '').trim()) ||
        authDisplay ||
        `${pendingVerification.payload.user.firstName || ''} ${pendingVerification.payload.user.surname || ''}`.trim() ||
        pendingVerification.payload.user.fullName ||
        pendingVerification.payload.user.name ||
        '';
      const splitFromFull = splitMemberFullName(rawFullCandidate);
      const loadedFirst =
        (hasUsableMemberName(String(pd.firstName || '')) && String(pd.firstName || '').trim()) ||
        (hasUsableMemberName(pendingVerification.payload.user.firstName) &&
          pendingVerification.payload.user.firstName.trim()) ||
        splitFromFull.firstName;
      const loadedSurname =
        (hasUsableMemberName(String(pd.surname || pd.lastName || '')) &&
          String(pd.surname || pd.lastName || '').trim()) ||
        (hasUsableMemberName(pendingVerification.payload.user.surname) &&
          pendingVerification.payload.user.surname.trim()) ||
        splitFromFull.surname;
      const loadedSchool =
        String(pd.schoolName || pendingVerification.payload.user.schoolName || '').trim();
      const loadedEducationLevel =
        (pd.educationLevel as EducationLevel | undefined) ||
        pendingVerification.payload.user.educationLevel;
      const loadedGradYear =
        typeof pd.graduationYear === 'string' && pd.graduationYear.trim()
          ? pd.graduationYear.trim()
          : pendingVerification.payload.user.graduationYear;
      const loadedEducationHistory =
        Array.isArray(pd.educationHistory) && pd.educationHistory.length > 0
          ? (pd.educationHistory as EducationEntry[])
          : pendingVerification.payload.user.educationHistory;
      const loadedAvatarKey =
        String(pd.photoUrl || pd.avatarKey || pendingVerification.payload.user.avatarKey || 'avatar-parent');
      const fullName =
        (hasUsableMemberName(rawFullCandidate) && rawFullCandidate.trim()) ||
        `${loadedFirst} ${loadedSurname}`.trim() ||
        pendingVerification.payload.user.name;

      const verifiedPayload: PublicAuthSessionPayload = {
        token: res.idToken || pendingVerification.payload.token,
        user: {
          ...pendingVerification.payload.user,
          firstName: loadedFirst,
          surname: loadedSurname,
          name: fullName,
          fullName,
          username:
            typeof pd.username === 'string' && pd.username.trim() && !pd.username.includes('@')
              ? pd.username.trim()
              : pendingVerification.payload.user.username,
          schoolName: loadedSchool || pendingVerification.payload.user.schoolName,
          educationLevel: loadedEducationLevel,
          graduationYear: loadedGradYear,
          educationHistory: loadedEducationHistory,
          schoolsAttended:
            Array.isArray(pd.schoolsAttended) && pd.schoolsAttended.length > 0
              ? (pd.schoolsAttended as SchoolAttendedEntry[])
              : pendingVerification.payload.user.schoolsAttended,
          avatarKey: loadedAvatarKey,
          photoUrl:
            typeof pd.photoUrl === 'string' && pd.photoUrl.trim()
              ? pd.photoUrl.trim()
              : pendingVerification.payload.user.photoUrl,
          coverPhotoUrl:
            typeof pd.coverPhotoUrl === 'string' && pd.coverPhotoUrl.trim()
              ? pd.coverPhotoUrl.trim()
              : pendingVerification.payload.user.coverPhotoUrl,
          bio:
            typeof pd.bio === 'string'
              ? pd.bio
              : pendingVerification.payload.user.bio,
          verified: true,
        },
      };

      await saveLocalMemberAccount(
        { ...verifiedPayload.user, displayName: fullName },
        pendingVerification.password
      );
      if (res.user) {
        void syncMemberProfileToCloud(
          {
            id: verifiedPayload.user.id,
            name: fullName,
            fullName,
            displayName: fullName,
            fullNameLowercase: fullName.toLowerCase(),
            username: verifiedPayload.user.username,
            firstName: verifiedPayload.user.firstName,
            surname: verifiedPayload.user.surname,
            accountKind: 'public',
            role: verifiedPayload.user.role || 'Public / Parent / Elder',
            phone: verifiedPayload.user.phone,
            normalizedPhone: verifiedPayload.user.phone,
            phoneNumber: verifiedPayload.user.phoneNumber || verifiedPayload.user.phone,
            phoneVerified: Boolean(verifiedPayload.user.phoneVerified),
            verified: true,
            email: verifiedPayload.user.recoveryEmail || verifiedPayload.user.email || undefined,
            authEmail: verifiedPayload.user.authEmail,
            recoveryEmail: verifiedPayload.user.recoveryEmail,
            schoolName: verifiedPayload.user.schoolName,
            educationLevel: verifiedPayload.user.educationLevel,
            graduationYear: verifiedPayload.user.graduationYear,
            educationHistory: verifiedPayload.user.educationHistory,
            avatarKey: verifiedPayload.user.avatarKey || 'avatar-parent',
            photoUrl: verifiedPayload.user.photoUrl,
            coverPhotoUrl: verifiedPayload.user.coverPhotoUrl,
            bio: verifiedPayload.user.bio,
            isOnline: true,
            hideOnlineStatus: false,
            followedSchoolIds: [],
            followedPartnerIds: [],
            acceptedContactIds: [],
            blockedUserIds: [],
            inviteCode: `SS-${(verifiedPayload.user.firstName || fullName || 'USER').toUpperCase().slice(0, 5)}`,
          },
          res.user
        ).catch(() => {});
      }

      if (!hasUsableMemberName(fullName) && isIncompleteProfileName(loadedFirst, loadedSurname)) {
        setPendingVerification(null);
        setPendingProfileCompletion({
          payload: verifiedPayload,
          password: pendingVerification.password,
          firstName: isPlaceholderMemberText(loadedFirst) ? '' : loadedFirst,
          surname: isPlaceholderMemberText(loadedSurname) ? '' : loadedSurname,
          schoolName: isPlaceholderMemberText(loadedSchool) ? '' : loadedSchool,
          needsSchool: isPlaceholderMemberText(loadedSchool),
        });
        return;
      }

      setPendingVerification(null);
      onToast(`Email verified! Welcome ${fullName}.`);
      onPublicAuthenticated(verifiedPayload);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const res = await resendCloudVerificationEmail();
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      setSuccessMsg(res.message);
      onToast('Verification email resent.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteProfileSubmit = async () => {
    if (!pendingProfileCompletion) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    const f = pendingProfileCompletion.firstName.trim();
    const s = pendingProfileCompletion.surname.trim();
    const sch = pendingProfileCompletion.schoolName.trim();
    if (pendingProfileCompletion.needsSchool && isPlaceholderMemberText(sch)) {
      setErrorMsg(SIGNUP_REQUIRED_ERROR);
      return;
    }
    if (!isValidRealFullNameParts(f, s)) {
      setErrorMsg(SIGNUP_NAME_ERROR);
      return;
    }

    setSubmitting(true);
    try {
      const res = await updateCloudMemberNameFields({
        firstName: f,
        surname: s,
        schoolName: sch || undefined,
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not save your name. Please try again.');
        return;
      }
      const fullName = res.fullName || `${f} ${s}`.trim();
      const updatedPayload: PublicAuthSessionPayload = {
        ...pendingProfileCompletion.payload,
        user: {
          ...pendingProfileCompletion.payload.user,
          firstName: f,
          surname: s,
          name: fullName,
          fullName,
          schoolName: sch || pendingProfileCompletion.payload.user.schoolName,
        },
      };
      await saveLocalMemberAccount(
        { ...updatedPayload.user, displayName: fullName },
        pendingProfileCompletion.password
      );
      setPendingProfileCompletion(null);
      onToast(`Welcome back, ${fullName}!`);
      onPublicAuthenticated(updatedPayload);
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPasswordSubmit = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const idValue = forgotIdentifier.trim();
    if (!idValue) {
      setErrorMsg('Please enter your registered email address.');
      return;
    }
    if (idValue.includes('@') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(idValue)) {
      setErrorMsg('Please enter a valid email address (auth/invalid-email).');
      return;
    }
    setSubmitting(true);
    try {
      const result = await sendCloudFreePasswordReset(idValue);
      if (!result.ok) {
        setErrorMsg(result.message);
        return;
      }
      setSuccessMsg(result.message);
      onToast('Password reset email sent. Check your Inbox and Spam/Junk folder.');
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Could not send password reset email. Please try again.';
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePublicSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pendingVerification) {
      await handleCheckEmailVerified();
      return;
    }
    if (pendingProfileCompletion) {
      await handleCompleteProfileSubmit();
      return;
    }
    if (publicMode === 'signup') {
      await handlePublicSignUp();
      return;
    }

    if (forgotPasswordMode) {
      await handleForgotPasswordSubmit();
      return;
    }

    setErrorMsg(null);
    setSuccessMsg(null);
    setDuplicatePhoneConflict(null);

    const rawIdentifier = pubLoginIdentifier.trim();
    if (!rawIdentifier) {
      setErrorMsg('Enter your phone number or email address.');
      return;
    }
    const isEmailLogin = rawIdentifier.includes('@');
    const normalizedPhone = !isEmailLogin ? normalizePhonePlus27(rawIdentifier) || '' : '';
    if (!isEmailLogin && !normalizedPhone) {
      setErrorMsg('Enter a valid South African phone number (e.g. 0821234567) or email address.');
      return;
    }
    const passwordValue = pubPin.trim();
    if (!passwordValue) {
      setErrorMsg('Enter your password.');
      return;
    }

    const finalizeExistingAccount = async (
      payload: PublicAuthSessionPayload,
      options?: {
        requireEmailCheck?: boolean;
        realEmail?: string;
        emailVerified?: boolean;
        isReturningSignIn?: boolean;
        hasSavedCloudProfile?: boolean;
      }
    ) => {
      const rawFull =
        (hasUsableMemberName(payload.user.fullName) && payload.user.fullName?.trim()) ||
        (hasUsableMemberName(payload.user.name) && payload.user.name.trim()) ||
        `${payload.user.firstName || ''} ${payload.user.surname || ''}`.trim();
      const splitName = splitMemberFullName(rawFull);
      const f =
        (hasUsableMemberName(payload.user.firstName) && payload.user.firstName.trim()) ||
        splitName.firstName;
      const s =
        (hasUsableMemberName(payload.user.surname) && payload.user.surname.trim()) ||
        splitName.surname;
      const sch = (payload.user.schoolName || '').trim();
      const fullName =
        (hasUsableMemberName(rawFull) && rawFull) ||
        `${f} ${s}`.trim() ||
        payload.user.name;

      const normalizedPayload: PublicAuthSessionPayload = {
        ...payload,
        user: {
          ...payload.user,
          firstName: isPlaceholderMemberText(f) ? '' : f,
          surname: isPlaceholderMemberText(s) ? '' : s,
          name: fullName || payload.user.name,
          fullName: fullName || payload.user.fullName,
          schoolName: isPlaceholderMemberText(sch) ? '' : sch,
        },
      };

      await saveLocalMemberAccount(
        { ...normalizedPayload.user, displayName: normalizedPayload.user.name },
        passwordValue
      );

      if (options?.requireEmailCheck && options.realEmail && !options.emailVerified) {
        setPendingVerification({
          email: options.realEmail,
          payload: normalizedPayload,
          password: passwordValue,
        });
        setSuccessMsg('Please verify your email address before entering Chats.');
        return;
      }

      // Returning members signing in (not signing up) go straight to Chats — never back to Complete Your Profile
      const hasUsableName =
        hasUsableMemberName(normalizedPayload.user.fullName) ||
        hasUsableMemberName(normalizedPayload.user.name) ||
        hasUsableMemberName(normalizedPayload.user.firstName);
      const shouldSkipProfileCompletion =
        Boolean(options?.isReturningSignIn) ||
        Boolean(options?.hasSavedCloudProfile) ||
        hasUsableName;

      if (!shouldSkipProfileCompletion && isIncompleteProfileName(normalizedPayload.user.firstName, normalizedPayload.user.surname)) {
        setPendingProfileCompletion({
          payload: normalizedPayload,
          password: passwordValue,
          firstName: normalizedPayload.user.firstName,
          surname: normalizedPayload.user.surname,
          schoolName: normalizedPayload.user.schoolName || '',
          needsSchool: isPlaceholderMemberText(normalizedPayload.user.schoolName),
        });
        return;
      }

      onToast(`Welcome back, ${normalizedPayload.user.fullName || normalizedPayload.user.name}!`);
      onPublicAuthenticated(normalizedPayload);
    };

    setSubmitting(true);
    try {
      // 1. Authenticate against Firebase Auth + read real profile from users/{uid} or public_profiles/{uid}
      const cloudRes = await signInCloudWithPhoneOrEmail(rawIdentifier, passwordValue);
      if (cloudRes.ok) {
        const pd = cloudRes.profileData || {};
        const realEmail =
          cloudRes.authEmail && !cloudRes.authEmail.endsWith('@schoolstages.org')
            ? cloudRes.authEmail
            : String(pd.recoveryEmail || pd.email || '').trim().toLowerCase();
        const safeRealEmail =
          realEmail && !realEmail.endsWith('@schoolstages.org') ? realEmail : '';

        const authDisplayName = hasUsableMemberName(cloudRes.user.displayName)
          ? String(cloudRes.user.displayName || '').trim()
          : '';
        const rawLoadedFirst = String(pd.firstName || '').trim();
        const rawLoadedSurname = String(pd.surname || pd.lastName || '').trim();
        const loadedFullName =
          (hasUsableMemberName(String(pd.fullName || '')) && String(pd.fullName || '').trim()) ||
          (hasUsableMemberName(String(pd.displayName || '')) && String(pd.displayName || '').trim()) ||
          (hasUsableMemberName(`${rawLoadedFirst} ${rawLoadedSurname}`) &&
            `${rawLoadedFirst} ${rawLoadedSurname}`.trim()) ||
          (hasUsableMemberName(String(pd.name || '')) && String(pd.name || '').trim()) ||
          authDisplayName ||
          '';
        const splitLoaded = splitMemberFullName(loadedFullName);
        const loadedFirst = hasUsableMemberName(rawLoadedFirst)
          ? rawLoadedFirst
          : splitLoaded.firstName;
        const loadedSurname = hasUsableMemberName(rawLoadedSurname)
          ? rawLoadedSurname
          : splitLoaded.surname;
        const loadedSchool = String(pd.schoolName || '').trim();
        const resolvedPhone =
          cloudRes.normalizedPhone ||
          String(pd.normalizedPhone || pd.phoneNumber || pd.phone || '').trim();

        const authPayload: PublicAuthSessionPayload = {
          token: cloudRes.idToken,
          user: {
            id: cloudRes.user.uid,
            accountKind: 'public',
            firstName: loadedFirst,
            surname: loadedSurname,
            name: loadedFullName || '',
            fullName: loadedFullName || '',
            username:
              typeof pd.username === 'string' && !pd.username.includes('@')
                ? pd.username
                : undefined,
            phone: resolvedPhone,
            phoneNumber: resolvedPhone,
            phoneVerified: Boolean(pd.phoneVerified),
            verified: Boolean(cloudRes.user.emailVerified || pd.verified === true),
            email: safeRealEmail || undefined,
            authEmail: cloudRes.authEmail,
            recoveryEmail: safeRealEmail,
            schoolName: loadedSchool,
            educationLevel: (pd.educationLevel as EducationLevel | undefined) || undefined,
            graduationYear: typeof pd.graduationYear === 'string' ? pd.graduationYear : undefined,
            educationHistory: Array.isArray(pd.educationHistory)
              ? (pd.educationHistory as EducationEntry[])
              : undefined,
            schoolsAttended:
              Array.isArray(pd.schoolsAttended) && pd.schoolsAttended.length > 0
                ? (pd.schoolsAttended as SchoolAttendedEntry[])
                : undefined,
            avatarKey: String(pd.photoUrl || pd.avatarKey || 'avatar-parent'),
            photoUrl: typeof pd.photoUrl === 'string' ? pd.photoUrl : undefined,
            coverPhotoUrl: typeof pd.coverPhotoUrl === 'string' ? pd.coverPhotoUrl : undefined,
            bio: typeof pd.bio === 'string' ? pd.bio : undefined,
            biometricEnabled: false,
            role: 'Public / Parent / Elder',
          },
        };

        await finalizeExistingAccount(authPayload, {
          requireEmailCheck: Boolean(safeRealEmail),
          realEmail: safeRealEmail,
          emailVerified: Boolean(cloudRes.user.emailVerified),
          isReturningSignIn: true,
          hasSavedCloudProfile: Boolean(
            cloudRes.hasSavedProfile || hasUsableMemberName(loadedFullName)
          ),
        });
        return;
      }

      // 2. Check existing registered server account (never creates a new account on login)
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 3000);
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          credentials: 'include',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: isEmailLogin ? rawIdentifier.toLowerCase() : normalizedPhone,
            phone: normalizedPhone || undefined,
            email: isEmailLogin ? rawIdentifier.toLowerCase() : undefined,
            pin: passwordValue,
            password: passwordValue,
          }),
        });
        window.clearTimeout(timeoutId);
        const data = (await res.json().catch(() => ({}))) as PublicAuthSessionPayload & {
          error?: string;
        };
        if (res.ok && data.token && data.user) {
          await finalizeExistingAccount(data);
          return;
        }
      } catch {
        window.clearTimeout(timeoutId);
      }

      // 3. Check existing locally saved account (PBKDF2 verified — never creates a new account)
      const localRecord = findLocalMemberAccount(rawIdentifier, normalizedPhone);
      if (localRecord) {
        const matches = await verifyLocalMemberPassword(localRecord, passwordValue);
        if (!matches) {
          setErrorMsg('Phone number / email or password did not match. Please try again.');
          return;
        }
        const existingFull =
          `${localRecord.firstName || ''} ${localRecord.surname || ''}`.trim() ||
          (localRecord.displayName && !localRecord.displayName.includes('@')
            ? localRecord.displayName.trim()
            : '') ||
          (localRecord.name && !localRecord.name.includes('@') ? localRecord.name.trim() : '');
        const existingPayload: PublicAuthSessionPayload = {
          token: `local-${localRecord.id}-${Date.now()}`,
          user: {
            id: localRecord.id,
            firstName:
              localRecord.firstName && !localRecord.firstName.includes('@')
                ? localRecord.firstName.trim()
                : '',
            surname:
              localRecord.surname && !localRecord.surname.includes('@')
                ? localRecord.surname.trim()
                : '',
            name: existingFull,
            fullName: existingFull,
            username:
              localRecord.username && !localRecord.username.includes('@')
                ? localRecord.username
                : undefined,
            phone: localRecord.phone || normalizedPhone,
            phoneNumber: localRecord.phoneNumber || localRecord.phone || normalizedPhone,
            phoneVerified: false,
            email: localRecord.email || (isEmailLogin ? rawIdentifier.toLowerCase() : undefined),
            authEmail:
              localRecord.authEmail ||
              (isEmailLogin
                ? rawIdentifier.toLowerCase()
                : normalizedPhone
                ? buildSyntheticPhoneAuthEmail(normalizedPhone)
                : undefined),
            recoveryEmail: localRecord.recoveryEmail || '',
            schoolName: localRecord.schoolName,
            educationLevel: localRecord.educationLevel,
            graduationYear: localRecord.graduationYear,
            educationHistory: localRecord.educationHistory,
            biometricEnabled: false,
            role: (localRecord.role as UserProfile['role']) || 'Public / Parent / Elder',
          },
        };
        await finalizeExistingAccount(existingPayload);
        return;
      }

      // 4. Reject login when no registered account exists (never create a blank 'Member' account!)
      setErrorMsg(
        cloudRes.error ||
          'No registered account found with those details. Please sign up first.'
      );
    } catch {
      setErrorMsg('Could not sign in right now. Please check your details and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnlockWithFingerprint = async () => {
    setErrorMsg(null);
    if (!isWebAuthnFeatureAllowed()) {
      setErrorMsg(
        `${BIOMETRIC_CHROME_MESSAGE}. Sign in with your phone number or email and password instead.`
      );
      return;
    }
    setSubmitting(true);
    try {
      const mergedRawIds = Array.from(
        new Set([...(preloadedRawIds || []), ...(savedRawIds || [])].filter(Boolean))
      );
      const result = await loginWithHardwareFingerprint(mergedRawIds);
      if (!result.ok) {
        setErrorMsg(result.error);
        return;
      }
      if (result.accountKind === 'org') {
        onToast(
          `Hardware fingerprint verified — signed in as ${result.payload.user.fullName}`
        );
        onAuthenticated(result.payload);
      } else {
        onToast(
          `Hardware fingerprint verified — signed in as ${result.payload.user.name}`
        );
        onPublicAuthenticated(result.payload);
      }
    } catch (err) {
      setErrorMsg(formatWebAuthnError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const res = await fetch('/api/org-auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
        }),
      });
      const data = (await res.json()) as OrgAuthSessionPayload & { error?: string };
      if (!res.ok || !data.token || !data.user) {
        setErrorMsg(data.error || 'Invalid official email or password.');
        return;
      }
      onToast(`Signed in as ${data.user.fullName} (${data.user.organizationName})`);
      onAuthenticated(data);
    } catch {
      setErrorMsg('Network error signing in. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestMagicOrOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const res = await fetch('/api/org-auth/login/request-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      const data = (await res.json()) as {
        sent?: boolean;
        maskedEmail?: string;
        previewOtp?: string;
        previewMagicToken?: string;
        error?: string;
      };
      if (!res.ok || !data.sent) {
        setErrorMsg(data.error || 'Unable to send magic link / OTP.');
        return;
      }
      setMagicSent(true);
      setMaskedEmail(data.maskedEmail || email.trim().toLowerCase());
      setPreviewOtp(data.previewOtp || null);
      setPreviewMagicToken(data.previewMagicToken || null);
      onToast(`Sign-in OTP & Magic Link sent to ${data.maskedEmail || email}`);
    } catch {
      setErrorMsg('Network error requesting sign-in link.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyMagicOrOtp = async (useMagicToken?: string) => {
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const res = await fetch('/api/org-auth/login/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          otp: useMagicToken ? undefined : otpInput.trim(),
          magicToken: useMagicToken || undefined,
        }),
      });
      const data = (await res.json()) as OrgAuthSessionPayload & { error?: string };
      if (!res.ok || !data.token || !data.user) {
        setErrorMsg(data.error || 'Invalid or expired sign-in OTP / magic link.');
        return;
      }
      onToast(`Verified sign-in for ${data.user.organizationName}`);
      onAuthenticated(data);
    } catch {
      setErrorMsg('Network error verifying sign-in.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Main Dual-Track Sign In Card */}
        <section
          id="schoolstage-auth-portal"
          className="lg:col-span-6 bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden flex flex-col"
        >
        <div className="bg-[#0E1F3D] text-white p-5 sm:p-6 space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
            SchoolStage Access Portal
          </p>
          <h1 className="font-display text-2xl font-bold text-white">
            Sign In or Join SchoolStage
          </h1>
          <p className="text-xs text-slate-200">
            Choose <strong>Member</strong> for open Social Chats, Calls &amp; Updates, or{' '}
            <strong>Verified School</strong> to manage Official School Pages &amp; Partnerships.
          </p>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {redirectedFromProtected && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 flex items-start gap-2.5 text-xs text-amber-950">
              <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                Please sign in as a Member (for Chats &amp; Updates) or Verified School
                account to continue.
              </span>
            </div>
          )}

          {/* Account Track Selector */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#F8FAFC] border border-slate-200">
            <button
              type="button"
              onClick={() => {
                setAccountTrack('public');
                setErrorMsg(null);
                setDuplicatePhoneConflict(null);
              }}
              className={`min-h-[44px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                accountTrack === 'public'
                  ? 'bg-[#0E1F3D] text-[#D4AF37]'
                  : 'text-slate-600 hover:text-[#0E1F3D]'
              }`}
            >
              <MessageSquareHeart className="w-4 h-4 shrink-0" />
              <span>Member</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAccountTrack('org');
                setErrorMsg(null);
                setDuplicatePhoneConflict(null);
              }}
              className={`min-h-[44px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                accountTrack === 'org'
                  ? 'bg-[#0E1F3D] text-[#D4AF37]'
                  : 'text-slate-600 hover:text-[#0E1F3D]'
              }`}
            >
              <GraduationCap className="w-4 h-4 shrink-0" />
              <span>Verified School</span>
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 space-y-3 text-xs sm:text-sm text-rose-950"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                <span className="font-semibold leading-relaxed">{errorMsg}</span>
              </div>
              {duplicatePhoneConflict && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-rose-200/80">
                  <span className="text-[11px] font-mono-tabular font-bold text-rose-800">
                    {duplicatePhoneConflict.normalizedPhone}
                  </span>
                  <button
                    type="button"
                    onClick={handleGoToLoginWithPrefilledPhone}
                    className="min-h-[44px] px-4 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>Go to Login</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#D4AF37]" />
                  </button>
                </div>
              )}
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 flex items-start gap-2.5 text-xs sm:text-sm text-emerald-950"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span className="font-semibold leading-relaxed">{successMsg}</span>
            </div>
          )}

          {accountTrack === 'public' ? (
            <div className="space-y-4">
              {/* Public Sign In vs Sign Up Tabs */}
              <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#F8FAFC] border border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    clearPublicAuthSubModes();
                    setPublicMode('signin');
                    setErrorMsg(null);
                    setDuplicatePhoneConflict(null);
                  }}
                  className={`min-h-[42px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                    publicMode === 'signin'
                      ? 'bg-[#0E1F3D] text-white'
                      : 'text-slate-600 hover:text-[#0E1F3D]'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>Sign In</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearPublicAuthSubModes();
                    setPublicMode('signup');
                    setErrorMsg(null);
                    setDuplicatePhoneConflict(null);
                  }}
                  className={`min-h-[42px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                    publicMode === 'signup'
                      ? 'bg-[#0E1F3D] text-white'
                      : 'text-slate-600 hover:text-[#0E1F3D]'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>Sign Up</span>
                </button>
              </div>

              <form onSubmit={handlePublicSubmit} noValidate className="space-y-3.5">
                {pendingVerification ? (
                  <div className="space-y-4 rounded-2xl bg-[#F8FAFC] border border-[#D4AF37]/70 p-5 text-center">
                    <div className="w-12 h-12 rounded-2xl bg-[#0E1F3D] text-[#D4AF37] mx-auto flex items-center justify-center">
                      <Mail className="w-6 h-6" />
                    </div>
                    <div className="space-y-1.5">
                      <h3 className="text-base font-extrabold text-[#0E1F3D]">
                        Verify Your Email
                      </h3>
                      <p className="text-sm text-slate-700 leading-relaxed">
                        Check your email to verify your SchoolStage account, then tap I Have Verified
                      </p>
                      <p className="text-xs font-mono-tabular font-bold text-[#0E1F3D] break-all">
                        {pendingVerification.email}
                      </p>
                    </div>

                    <div className="space-y-2.5 pt-1">
                      <button
                        type="submit"
                        disabled={submitting}
                        className="w-full min-h-[48px] px-4 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2"
                      >
                        <CheckCircle2 className="w-4 h-4 text-[#D4AF37]" />
                        <span>{submitting ? 'Checking…' : 'I Have Verified'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleResendVerification}
                        className="w-full min-h-[44px] px-4 rounded-2xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-[#0E1F3D] font-bold text-xs"
                      >
                        Resend Verification Email
                      </button>

                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => {
                          setPendingVerification(null);
                          setPublicMode('signin');
                          setErrorMsg(null);
                          setSuccessMsg(null);
                        }}
                        className="text-xs font-bold text-slate-600 hover:text-[#0E1F3D] underline pt-1"
                      >
                        Back to Sign In
                      </button>
                    </div>
                  </div>
                ) : pendingProfileCompletion ? (
                  <div className="space-y-3.5 rounded-2xl bg-[#F8FAFC] border border-[#0E1F3D]/20 p-4">
                    <div className="flex items-start gap-2.5">
                      <ShieldCheck className="w-5 h-5 text-[#D4AF37] shrink-0 mt-0.5" />
                      <div className="space-y-0.5 min-w-0">
                        <p className="text-sm font-bold text-[#0E1F3D]">
                          Complete Your Profile
                        </p>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          Please enter your real First Name and Surname{pendingProfileCompletion.needsSchool ? ' and School' : ''} before entering Chats.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                          First Name *
                        </label>
                        <input
                          type="text"
                          required
                          value={pendingProfileCompletion.firstName}
                          onChange={(e) =>
                            setPendingProfileCompletion((prev) =>
                              prev ? { ...prev, firstName: e.target.value } : prev
                            )
                          }
                          placeholder="First name"
                          className="w-full min-h-[46px] px-3.5 rounded-2xl bg-white border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                          Surname *
                        </label>
                        <input
                          type="text"
                          required
                          value={pendingProfileCompletion.surname}
                          onChange={(e) =>
                            setPendingProfileCompletion((prev) =>
                              prev ? { ...prev, surname: e.target.value } : prev
                            )
                          }
                          placeholder="Surname"
                          className="w-full min-h-[46px] px-3.5 rounded-2xl bg-white border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm"
                        />
                      </div>
                    </div>

                    {pendingProfileCompletion.needsSchool && (
                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                          School / Institution Name *
                        </label>
                        <input
                          type="text"
                          required
                          value={pendingProfileCompletion.schoolName}
                          onChange={(e) =>
                            setPendingProfileCompletion((prev) =>
                              prev ? { ...prev, schoolName: e.target.value } : prev
                            )
                          }
                          placeholder="e.g. Zola Business School"
                          className="w-full min-h-[46px] px-3.5 rounded-2xl bg-white border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm"
                        />
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={
                        submitting ||
                        !isValidRealFullNameParts(
                          pendingProfileCompletion.firstName,
                          pendingProfileCompletion.surname
                        ) ||
                        (pendingProfileCompletion.needsSchool &&
                          isPlaceholderMemberText(pendingProfileCompletion.schoolName))
                      }
                      className="w-full min-h-[48px] px-4 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2"
                    >
                      <span>{submitting ? 'Saving…' : 'Save & Enter Chats'}</span>
                      <ArrowRight className="w-4 h-4 text-[#D4AF37]" />
                    </button>

                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        setPendingProfileCompletion(null);
                        setErrorMsg(null);
                      }}
                      className="text-xs font-bold text-slate-600 hover:text-[#0E1F3D] underline"
                    >
                      Cancel
                    </button>
                  </div>
                ) : publicMode === 'signup' ? (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                          First Name <span className="text-rose-600">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={pubFirstName}
                          onChange={(e) => {
                            setPubFirstName(e.target.value);
                            setSignupTouched(true);
                          }}
                          placeholder="First name"
                          className="w-full min-h-[46px] px-3.5 rounded-2xl border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                          Surname <span className="text-rose-600">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={pubSurname}
                          onChange={(e) => {
                            setPubSurname(e.target.value);
                            setSignupTouched(true);
                          }}
                          placeholder="Surname"
                          className="w-full min-h-[46px] px-3.5 rounded-2xl border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm"
                        />
                      </div>
                    </div>

                    <StrictPhoneInput
                      id="public-phone-digits"
                      label="South African Phone Number (Optional)"
                      countryCode={pubCountryCode}
                      onCountryCodeChange={(code) => {
                        setPubCountryCode(code);
                        if (duplicatePhoneConflict) {
                          setDuplicatePhoneConflict(null);
                          setErrorMsg(null);
                        }
                      }}
                      localDigits={pubPhoneDigits}
                      onLocalDigitsChange={(digits, liveErr) => {
                        setPubPhoneDigits(digits);
                        setPubPhoneError(digits.trim() ? liveErr : null);
                        if (duplicatePhoneConflict) {
                          setDuplicatePhoneConflict(null);
                          setErrorMsg(null);
                        }
                      }}
                      error={pubPhoneDigits.trim() ? pubPhoneError : null}
                      required={false}
                      ariaLabel="South African Phone Number (automatically saved as +27)"
                    />

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                        Email Address <span className="text-rose-600">*</span>{' '}
                        <span className="font-normal normal-case text-slate-500">
                          (Used to sign in and verify your account)
                        </span>
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="email"
                          required
                          value={pubEmail}
                          onChange={(e) => {
                            setPubEmail(e.target.value);
                            setSignupTouched(true);
                          }}
                          placeholder="you@email.com"
                          className="w-full min-h-[46px] pl-10 pr-3.5 rounded-2xl border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm font-medium text-[#0E1F3D]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                        Password <span className="text-rose-600">*</span>
                      </label>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          ref={pubPinInputRef}
                          type={showPublicPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          value={pubPin}
                          onChange={(e) => setPubPin(e.target.value)}
                          placeholder="At least 6 characters"
                          className="w-full min-h-[48px] pl-10 pr-12 rounded-2xl border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm font-medium text-[#0E1F3D]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPublicPassword((v) => !v)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-500 hover:text-[#0E1F3D]"
                          aria-label={showPublicPassword ? 'Hide password' : 'Show password'}
                        >
                          {showPublicPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-bold uppercase tracking-wider text-[#0E1F3D] flex items-center gap-1.5">
                          <GraduationCap className="w-4 h-4 text-[#D4AF37]" />
                          <span>School / Institution Name <span className="text-rose-600">*</span></span>
                        </label>
                        <span className="text-[11px] font-semibold text-rose-700">
                          Required
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                        <select
                          aria-label="Education Level"
                          value={pubEducationLevel}
                          onChange={(e) => setPubEducationLevel(e.target.value as EducationLevel)}
                          className="sm:col-span-3 min-h-[44px] px-3 rounded-xl bg-white border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-xs font-bold text-[#0E1F3D]"
                        >
                          {EDUCATION_LEVELS.map((lvl) => (
                            <option key={lvl} value={lvl}>
                              {lvl}
                            </option>
                          ))}
                        </select>

                        <input
                          type="text"
                          required={pubEducationHistory.length === 0}
                          value={pubSchoolName}
                          onChange={(e) => {
                            setPubSchoolName(e.target.value);
                            setSignupTouched(true);
                          }}
                          placeholder="School / Institution Name"
                          className="sm:col-span-5 min-h-[44px] px-3 rounded-xl bg-white border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm font-medium text-[#0E1F3D]"
                        />

                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={4}
                          value={pubStartYear}
                          onChange={(e) =>
                            setPubStartYear(e.target.value.replace(/\D/g, '').slice(0, 4))
                          }
                          placeholder="Start"
                          aria-label="Start Year"
                          className="sm:col-span-2 min-h-[44px] px-2.5 rounded-xl bg-white border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm font-mono-tabular font-bold text-[#0E1F3D]"
                        />

                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={4}
                          value={pubGraduationYear}
                          onChange={(e) =>
                            setPubGraduationYear(e.target.value.replace(/\D/g, '').slice(0, 4))
                          }
                          placeholder="End"
                          aria-label="End or Graduation Year"
                          className="sm:col-span-2 min-h-[44px] px-2.5 rounded-xl bg-white border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm font-mono-tabular font-bold text-[#0E1F3D]"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="relative flex-1 min-w-[160px]">
                          <AtSign className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={pubUsername}
                            onChange={(e) => setPubUsername(e.target.value)}
                            placeholder="Username (optional)"
                            className="w-full min-h-[36px] pl-8 pr-3 rounded-xl bg-white border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-xs font-medium text-[#0E1F3D]"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const name = pubSchoolName.trim();
                            if (!name) {
                              setErrorMsg('Enter a School / College Name before adding.');
                              return;
                            }
                            const startYear = pubStartYear.replace(/\D/g, '').slice(0, 4);
                            const year = pubGraduationYear.replace(/\D/g, '').slice(0, 4);
                            const normLower = name.toLowerCase().replace(/['’.,]/g, '').replace(/\s+/g, ' ');
                            setPubEducationHistory((prev) => [
                              ...prev,
                              {
                                level: pubEducationLevel,
                                schoolName: name,
                                institutionName: name,
                                institutionLower: normLower,
                                year: year || startYear,
                                ...(startYear ? { startYear } : {}),
                                ...(year ? { endYear: year } : {}),
                              },
                            ]);
                            setPubSchoolName('');
                            setPubStartYear('');
                            setPubGraduationYear('');
                            setErrorMsg(null);
                          }}
                          className="min-h-[36px] px-3 rounded-xl bg-[#0E1F3D] text-[#D4AF37] text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add School</span>
                        </button>
                      </div>

                      {pubEducationHistory.length > 0 && (
                        <div className="space-y-1.5 pt-1">
                          {pubEducationHistory.map((item, idx) => (
                            <div
                              key={`${item.level}-${item.schoolName}-${idx}`}
                              className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white border border-[#D4AF37]/60 text-xs"
                            >
                              <div className="min-w-0">
                                <span className="font-bold text-[#0E1F3D]">{item.schoolName}</span>
                                <span className="text-slate-500 ml-1.5">
                                  · {item.level}
                                  {item.startYear && (item.endYear || item.year)
                                    ? ` (${item.startYear}–${item.endYear || item.year})`
                                    : item.year
                                    ? ` (${item.year})`
                                    : ''}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setPubEducationHistory((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="p-1 text-rose-600 hover:bg-rose-50 rounded-lg shrink-0"
                                aria-label="Remove school entry"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {signupTouched && isSignupCoreMissing && (
                      <p className="text-xs font-semibold text-rose-700 px-1" role="alert">
                        {!hasValidSignupSchool ? SIGNUP_REQUIRED_ERROR : SIGNUP_NAME_ERROR}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={submitting || !isSignupFormValid}
                      className="w-full min-h-[48px] px-4 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-sm flex items-center justify-center gap-2"
                    >
                      <span>{submitting ? 'Creating Account…' : 'Create Free Account'}</span>
                      <ArrowRight className="w-4 h-4 text-[#D4AF37]" />
                    </button>
                  </>
                ) : forgotPasswordMode ? (
                  <div className="space-y-3.5 rounded-2xl bg-[#F8FAFC] border border-[#0E1F3D]/20 p-4">
                    <div className="flex items-start gap-2.5">
                      <ShieldCheck className="w-5 h-5 text-[#D4AF37] shrink-0 mt-0.5" />
                      <div className="space-y-0.5 min-w-0">
                        <p className="text-xs font-bold text-[#0E1F3D]">
                          Reset Password via Email
                        </p>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          Enter your registered email address (or linked phone number) and we will
                          send a real password reset link via Firebase. Check both your Inbox and
                          Spam/Junk folder.
                        </p>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="forgot-password-identifier"
                        className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1"
                      >
                        Email Address (or Linked Phone Number)
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          id="forgot-password-identifier"
                          type="text"
                          required
                          value={forgotIdentifier}
                          onChange={(e) => setForgotIdentifier(e.target.value)}
                          placeholder="you@email.com"
                          className="w-full min-h-[48px] pl-10 pr-4 rounded-2xl border border-slate-300 bg-white focus:border-[#0E1F3D] focus:outline-none text-sm font-medium text-[#0E1F3D]"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full min-h-[48px] px-4 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2"
                    >
                      <span>{submitting ? 'Sending Reset Link…' : 'Send Reset Link'}</span>
                      <ArrowRight className="w-4 h-4 text-[#D4AF37]" />
                    </button>

                    <div className="flex items-center justify-between pt-1 text-xs">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => {
                          setForgotPasswordMode(false);
                          setErrorMsg(null);
                          setSuccessMsg(null);
                        }}
                        className="font-bold text-slate-600 hover:text-[#0E1F3D] underline"
                      >
                        Back to Sign In
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div>
                      <label
                        htmlFor="public-login-identifier"
                        className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1"
                      >
                        Phone Number or Email Address
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          id="public-login-identifier"
                          type="text"
                          required
                          autoComplete="username"
                          value={pubLoginIdentifier}
                          onChange={(e) => {
                            setPubLoginIdentifier(e.target.value);
                            if (duplicatePhoneConflict) {
                              setDuplicatePhoneConflict(null);
                              setErrorMsg(null);
                            }
                          }}
                          placeholder="0821234567 or you@email.com"
                          className="w-full min-h-[48px] pl-10 pr-4 rounded-2xl border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm font-medium text-[#0E1F3D]"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                          Password
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setForgotIdentifier(pubLoginIdentifier.trim());
                            setForgotPasswordMode(true);
                            setErrorMsg(null);
                            setSuccessMsg(null);
                          }}
                          className="text-xs font-bold text-[#0E1F3D] hover:text-[#9A7814] underline"
                        >
                          Forgot your password?
                        </button>
                      </div>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          ref={pubPinInputRef}
                          type={showPublicPassword ? 'text' : 'password'}
                          required
                          autoComplete="current-password"
                          value={pubPin}
                          onChange={(e) => setPubPin(e.target.value)}
                          placeholder="Enter your password"
                          className="w-full min-h-[48px] pl-10 pr-12 rounded-2xl border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm font-medium text-[#0E1F3D]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPublicPassword((v) => !v)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-500 hover:text-[#0E1F3D]"
                          aria-label={showPublicPassword ? 'Hide password' : 'Show password'}
                        >
                          {showPublicPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full min-h-[48px] px-4 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2"
                    >
                      <span>{submitting ? 'Signing In…' : 'Sign In & Open Chats'}</span>
                      <ArrowRight className="w-4 h-4 text-[#D4AF37]" />
                    </button>
                  </>
                )}
              </form>

              {biometricSupported && isWebAuthnFeatureAllowed() && (
                <div className="pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleUnlockWithFingerprint}
                    className="w-full min-h-[44px] px-3 rounded-2xl border-2 border-[#D4AF37] bg-[#D4AF37]/10 hover:bg-[#D4AF37]/20 text-xs font-bold text-[#0E1F3D] flex items-center justify-center gap-1.5"
                  >
                    <Fingerprint className="w-4 h-4 text-[#0E1F3D]" />
                    <span>Unlock with Fingerprint</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Org Auth Sub-Mode Toggle */}
              <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#F8FAFC] border border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setMode('password');
                    setErrorMsg(null);
                  }}
                  className={`min-h-[42px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                    mode === 'password'
                      ? 'bg-[#0E1F3D] text-[#D4AF37]'
                      : 'text-slate-600 hover:text-[#0E1F3D]'
                  }`}
                >
                  <LockKeyhole className="w-3.5 h-3.5" />
                  <span>Email &amp; Password</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('magic');
                    setErrorMsg(null);
                  }}
                  className={`min-h-[42px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                    mode === 'magic'
                      ? 'bg-[#0E1F3D] text-[#D4AF37]'
                      : 'text-slate-600 hover:text-[#0E1F3D]'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Magic Link / OTP</span>
                </button>
              </div>

              {mode === 'password' ? (
                <form onSubmit={handlePasswordLogin} className="space-y-4">
                  <div>
                    <label
                      htmlFor="login-email"
                      className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5"
                    >
                      Verified Organizational Email
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="login-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="principal@school.edu.za or dept@university.ac.za"
                        className="w-full min-h-[48px] pl-10 pr-4 rounded-2xl border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm font-medium text-[#0E1F3D]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <LockKeyhole className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full min-h-[48px] pl-10 pr-12 rounded-2xl border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm font-medium text-[#0E1F3D]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-500 hover:text-[#0E1F3D]"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[48px] px-4 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    <span>{submitting ? 'Signing In…' : 'Sign In as Verified School'}</span>
                    <ArrowRight className="w-4 h-4 text-[#D4AF37]" />
                  </button>
                </form>
              ) : !magicSent ? (
                <form onSubmit={handleRequestMagicOrOtp} className="space-y-4">
                  <div>
                    <label
                      htmlFor="magic-email"
                      className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5"
                    >
                      Verified Organizational Email
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="magic-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@school.edu.za"
                        className="w-full min-h-[48px] pl-10 pr-4 rounded-2xl border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm font-medium text-[#0E1F3D]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[48px] px-4 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2"
                  >
                    <Sparkles className="w-4 h-4 text-[#D4AF37]" />
                    <span>{submitting ? 'Sending Magic Link & OTP…' : 'Send Magic Link & 6-Digit OTP'}</span>
                  </button>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200 p-4 space-y-2">
                    <p className="text-xs font-bold text-[#0E1F3D]">
                      Magic Link &amp; OTP sent to <span className="font-mono-tabular">{maskedEmail}</span>
                    </p>
                    {previewOtp && (
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-900">
                              Sandbox Inbox Preview OTP
                            </p>
                            <p className="font-mono-tabular text-base font-bold text-[#0E1F3D]">
                              {previewOtp}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setOtpInput(previewOtp)}
                            className="min-h-[36px] px-3 rounded-lg bg-white border border-amber-300 text-xs font-bold text-[#0E1F3D]"
                          >
                            Fill OTP
                          </button>
                        </div>
                        {previewMagicToken && (
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => handleVerifyMagicOrOtp(previewMagicToken)}
                            className="w-full min-h-[40px] px-3 rounded-xl bg-[#0E1F3D] text-[#D4AF37] text-xs font-bold flex items-center justify-center gap-1.5"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            <span>Click Verified Magic Link to Sign In</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="magic-otp"
                      className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5"
                    >
                      Or Enter 6-Digit Sign-In OTP
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="magic-otp"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={otpInput}
                        onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
                        placeholder="6-digit OTP"
                        className="w-full min-h-[48px] pl-10 pr-4 rounded-2xl border border-slate-300 focus:border-[#0E1F3D] focus:outline-none font-mono-tabular text-base font-bold tracking-widest text-[#0E1F3D]"
                      />
                    </div>
                  </div>

                  <div className="flex gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setMagicSent(false);
                        setOtpInput('');
                        setErrorMsg(null);
                      }}
                      className="min-h-[46px] px-4 rounded-2xl border border-slate-300 bg-white text-slate-700 text-xs font-bold"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleVerifyMagicOrOtp()}
                      className="flex-1 min-h-[46px] px-4 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] text-white text-sm font-bold flex items-center justify-center gap-2"
                    >
                      <span>{submitting ? 'Verifying…' : 'Verify OTP & Sign In'}</span>
                      <ArrowRight className="w-4 h-4 text-[#D4AF37]" />
                    </button>
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-600">New staff member with a building QR code?</span>
                <button
                  type="button"
                  onClick={() => onNavigate('/join')}
                  className="font-bold text-[#0E1F3D] underline hover:text-[#9A7814] inline-flex items-center gap-1"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>Scan /join QR</span>
                </button>
              </div>
            </>
          )}

        </div>
      </section>

        {/* Right Column: Circular SchoolStage Talent Incubator Emblem & Core Mission Statement */}
        <div className="lg:col-span-6">
          <MissionHeroCard
            onStartMemberSignUp={() => {
              setAccountTrack('public');
              setPublicMode('signup');
              setErrorMsg(null);
              document
                .getElementById('schoolstage-auth-portal')
                ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            onNavigateJoin={() => onNavigate('/join')}
          />
        </div>
      </div>

      {/* Full-Width 5 Foundational Pillars Showcase */}
      <FivePillarsSection />
    </div>
  );
};
