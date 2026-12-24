import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  BellRing,
  Camera,
  CheckCircle2,
  Cloud,
  Download,
  Eye,
  EyeOff,
  Fingerprint,
  Globe,
  GraduationCap,
  Info,
  KeyRound,
  LogOut,
  Music,
  Phone,
  Plus,
  QrCode,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { UiStrings } from '../i18n/translations';
import { getLanguageByCode } from '../i18n/worldLanguages';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { InstallGuideModal } from './InstallGuideModal';
import {
  dispatchSchoolStageNotification,
  getNotificationPermissionStatus,
  requestPushNotificationPermission,
} from '../services/pushNotifications';
import { hasCloudFcmTokenSaved } from '../services/firebaseCloud';
import {
  CommunityStats,
  DiscoveryUser,
  EducationEntry,
  EducationLevel,
  School,
  StatusUpdate,
  UserProfile,
  VerifiedPartner,
} from '../types';
import {
  splitE164ToStrictParts,
  validateStrictPhoneParts,
} from '../utils/phone';
import {
  clearCustomAudioTone,
  MESSAGE_TONE_OPTIONS,
  playMessageAlert,
  readSoundPrefs,
  RINGTONE_OPTIONS,
  saveCustomAudioTone,
  saveSoundPrefs,
  SoundNotificationPrefs,
  startIncomingCallRingtone,
  stopIncomingCallRingtone,
  stopMessageAlertPreview,
  unlockAlertsAudioSession,
  unlockNotificationAudio,
} from '../utils/soundAndVibration';
import {
  BIOMETRIC_CHROME_MESSAGE,
  formatWebAuthnError,
  isPlatformFingerprintAvailable,
  isWebAuthnFeatureAllowed,
  registerHardwareFingerprint,
} from '../utils/webauthn';
import { CommunityCounterBadge } from './CommunityCounterBadge';
import { UserAvatar } from './MediaArtwork';
import { StrictPhoneInput } from './StrictPhoneInput';

const EDUCATION_LEVELS: EducationLevel[] = [
  'Primary',
  'High School',
  'Special Needs',
  'TVET',
  'University',
];

interface ProfileModalProps {
  isOpen: boolean;
  inline?: boolean;
  onClose: () => void;
  currentUser: UserProfile;
  communityStats: CommunityStats;
  schools: School[];
  verifiedPartners: VerifiedPartner[];
  statuses: StatusUpdate[];
  directoryUsers: UserProfile[];
  blockedUsers: DiscoveryUser[];
  pendingModerationCount: number;
  authSessionToken: string | null;
  cloudConnected?: boolean;
  cloudUserEmail?: string | null;
  onConnectCloudSync?: () => Promise<void> | void;
  appLockEnabled: boolean;
  hasAppLockPassword?: boolean;
  registeredFingerprintId?: string;
  autoSaveMediaEnabled?: boolean;
  languageCode: string;
  t: UiStrings;
  onOpenLanguagePicker: () => void;
  onUpdateAvatar: (newAvatarKey: string) => Promise<void> | void;
  onUpdateCoverPhoto?: (newCoverPhoto: string) => Promise<void> | void;
  onUpdateProfileName?: (payload: {
    firstName: string;
    surname: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onUpdateSchoolName: (schoolName: string) => Promise<void> | void;
  onUpdateEducation?: (education: {
    schoolName: string;
    educationLevel?: EducationLevel;
    graduationYear?: string;
    educationHistory: EducationEntry[];
  }) => Promise<void> | void;
  onUpdatePhoneNumber?: (payload: {
    countryCode: string;
    localDigits: string;
    phone: string;
  }) => Promise<{ ok: boolean; normalizedPhone?: string; error?: string }>;
  onToggleAppLock: (enabled: boolean) => void;
  onSaveAppLockPassword?: (password: string) => Promise<{ ok: boolean; error?: string }>;
  onToggleAutoSaveMedia?: (enabled: boolean) => void;
  onHardwareFingerprintEnabled: (rawIdBase64: string) => void;
  onResetHardwareFingerprint?: (password: string) => Promise<{ ok: boolean; error?: string }>;
  onToggleHideOnline: () => void;
  onUnblockUser: (userId: string) => void;
  onDeleteStatus: (statusId: string) => void;
  onOpenQr: () => void;
  onOpenSchool: (schoolId: string) => void;
  onOpenModeration: () => void;
  onOpenAboutSchoolStage?: () => void;
  onSignOut: () => void;
  onToast: (msg: string) => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  inline = false,
  onClose,
  currentUser,
  communityStats,
  schools,
  verifiedPartners,
  statuses,
  directoryUsers,
  blockedUsers,
  pendingModerationCount,
  authSessionToken,
  cloudConnected = false,
  cloudUserEmail = null,
  appLockEnabled,
  hasAppLockPassword = false,
  registeredFingerprintId,
  autoSaveMediaEnabled = false,
  languageCode,
  t,
  onOpenLanguagePicker,
  onUpdateAvatar,
  onUpdateCoverPhoto,
  onUpdateProfileName,
  onUpdateSchoolName,
  onUpdateEducation,
  onUpdatePhoneNumber,
  onToggleAppLock,
  onSaveAppLockPassword,
  onToggleAutoSaveMedia,
  onHardwareFingerprintEnabled,
  onResetHardwareFingerprint,
  onToggleHideOnline,
  onUnblockUser,
  onDeleteStatus,
  onOpenQr,
  onOpenSchool,
  onOpenModeration,
  onOpenAboutSchoolStage,
  onSignOut,
  onToast,
}) => {
  const initialPhoneParts = splitE164ToStrictParts(currentUser.phone);
  const [phoneCountryCode, setPhoneCountryCode] = useState(initialPhoneParts.countryCode);
  const [phoneDigits, setPhoneDigits] = useState(initialPhoneParts.localDigits);
  const [phoneInputError, setPhoneInputError] = useState<string | null>(null);
  const [phoneSaveError, setPhoneSaveError] = useState<string | null>(null);
  const [phoneSaveSuccess, setPhoneSaveSuccess] = useState<string | null>(null);
  const [savingPhone, setSavingPhone] = useState(false);

  const initialNameParts = (currentUser.fullName || currentUser.name || '').trim().split(/\s+/).filter(Boolean);
  const [firstNameDraft, setFirstNameDraft] = useState(
    currentUser.firstName || initialNameParts[0] || ''
  );
  const [surnameDraft, setSurnameDraft] = useState(
    currentUser.surname ?? initialNameParts.slice(1).join(' ')
  );
  const [savingProfileName, setSavingProfileName] = useState(false);
  const [profileNameError, setProfileNameError] = useState<string | null>(null);
  const [profileNameSuccess, setProfileNameSuccess] = useState<string | null>(null);

  const [lockSetupOpen, setLockSetupOpen] = useState(false);
  const [lockPasswordDraft, setLockPasswordDraft] = useState('');
  const [lockPasswordConfirm, setLockPasswordConfirm] = useState('');
  const [showLockPassword, setShowLockPassword] = useState(false);
  const [savingLockPassword, setSavingLockPassword] = useState(false);
  const [lockPasswordError, setLockPasswordError] = useState<string | null>(null);

  const [biometricSupported, setBiometricSupported] = useState(false);
  const [enrollingFingerprint, setEnrollingFingerprint] = useState(false);
  const [fingerprintError, setFingerprintError] = useState<string | null>(null);
  const [fingerprintSuccess, setFingerprintSuccess] = useState<string | null>(null);
  const [resetFingerOpen, setResetFingerOpen] = useState(false);
  const [resetPasswordDraft, setResetPasswordDraft] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resettingFinger, setResettingFinger] = useState(false);
  const [resetFingerError, setResetFingerError] = useState<string | null>(null);
  const [readyForReplacement, setReadyForReplacement] = useState(false);
  const [eduLevelDraft, setEduLevelDraft] = useState<EducationLevel>(
    currentUser.educationLevel || 'High School'
  );
  const [schoolInput, setSchoolInput] = useState(currentUser.schoolName || '');
  const [eduStartYearDraft, setEduStartYearDraft] = useState('');
  const [eduYearDraft, setEduYearDraft] = useState(currentUser.graduationYear || '');
  const [educationList, setEducationList] = useState<EducationEntry[]>(() => {
    if (Array.isArray(currentUser.educationHistory) && currentUser.educationHistory.length > 0) {
      return currentUser.educationHistory;
    }
    return currentUser.schoolName
      ? [
          {
            level: currentUser.educationLevel || 'High School',
            schoolName: currentUser.schoolName,
            year: currentUser.graduationYear || '',
          },
        ]
      : [];
  });
  const [savingSchool, setSavingSchool] = useState(false);
  const [soundPrefs, setSoundPrefs] = useState<SoundNotificationPrefs>(() => readSoundPrefs());
  const [previewingRingtone, setPreviewingRingtone] = useState(false);
  const [previewingRingtoneId, setPreviewingRingtoneId] = useState<string | null>(null);
  const [previewingMessageCustom, setPreviewingMessageCustom] = useState(false);
  const [testingNotifications, setTestingNotifications] = useState(false);
  const [pushStatus, setPushStatus] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermissionStatus()
  );
  const [fcmSavedInFirestore, setFcmSavedInFirestore] = useState<boolean | null>(null);
  const [pushErrorMsg, setPushErrorMsg] = useState<string | null>(null);
  const [fixingPush, setFixingPush] = useState(false);
  const pwaInstall = usePWAInstall();
  const [installGuideOpen, setInstallGuideOpen] = useState(false);

  const visible = inline || isOpen;

  useEffect(() => {
    setSchoolInput(currentUser.schoolName || '');
    setEduLevelDraft(currentUser.educationLevel || 'High School');
    setEduYearDraft(currentUser.graduationYear || '');
    if (Array.isArray(currentUser.educationHistory) && currentUser.educationHistory.length > 0) {
      setEducationList(currentUser.educationHistory);
    } else if (currentUser.schoolName) {
      setEducationList([
        {
          level: currentUser.educationLevel || 'High School',
          schoolName: currentUser.schoolName,
          year: currentUser.graduationYear || '',
        },
      ]);
    } else {
      setEducationList([]);
    }
    const parts = splitE164ToStrictParts(currentUser.phone);
    setPhoneCountryCode(parts.countryCode);
    setPhoneDigits(parts.localDigits);
    setPhoneInputError(null);
    setPhoneSaveError(null);
    setPhoneSaveSuccess(null);
    const nameParts = (currentUser.fullName || currentUser.name || '').trim().split(/\s+/).filter(Boolean);
    setFirstNameDraft(currentUser.firstName || nameParts[0] || '');
    setSurnameDraft(currentUser.surname ?? nameParts.slice(1).join(' '));
    setProfileNameError(null);
    setProfileNameSuccess(null);
  }, [
    currentUser.name,
    currentUser.fullName,
    currentUser.firstName,
    currentUser.surname,
    currentUser.phone,
    currentUser.schoolName,
    currentUser.educationLevel,
    currentUser.graduationYear,
    currentUser.educationHistory,
    visible,
  ]);

  useEffect(() => {
    if (!visible) {
      setFingerprintError(null);
      setFingerprintSuccess(null);
      stopIncomingCallRingtone();
      stopMessageAlertPreview();
      setPreviewingRingtone(false);
      setPreviewingRingtoneId(null);
      setPreviewingMessageCustom(false);
      return;
    }
    const nextPermission = getNotificationPermissionStatus();
    setPushStatus(nextPermission);
    setSoundPrefs(readSoundPrefs());
    let active = true;
    const pushProfile = {
      id: currentUser.id,
      name: currentUser.name,
      fullName: currentUser.fullName,
      displayName: currentUser.displayName,
      firstName: currentUser.firstName,
      surname: currentUser.surname,
      email: currentUser.email,
      schoolName: currentUser.schoolName,
      phone: currentUser.phone,
    };
    void hasCloudFcmTokenSaved(currentUser.id).then(async (res) => {
      if (!active) return;
      if (res.saved) {
        setFcmSavedInFirestore(true);
        setPushErrorMsg(null);
        return;
      }
      if (nextPermission === 'granted') {
        const regRes = await requestPushNotificationPermission({
          authSessionToken,
          profile: pushProfile,
        });
        if (!active) return;
        setPushStatus(regRes.permission);
        setFcmSavedInFirestore(regRes.savedToFirestore);
        setPushErrorMsg(regRes.savedToFirestore ? null : regRes.errorMessage || null);
      } else {
        setFcmSavedInFirestore(false);
        setPushErrorMsg(res.error || null);
      }
    });
    isPlatformFingerprintAvailable()
      .then((supported) => {
        if (active) setBiometricSupported(supported);
      })
      .catch(() => {
        if (active) setBiometricSupported(false);
      });
    return () => {
      active = false;
    };
  }, [
    visible,
    authSessionToken,
    currentUser.id,
    currentUser.name,
    currentUser.fullName,
    currentUser.displayName,
    currentUser.firstName,
    currentUser.surname,
    currentUser.email,
    currentUser.schoolName,
    currentUser.phone,
  ]);

  if (!visible) return null;

  const activeLang = getLanguageByCode(languageCode);
  const followedSchools = schools.filter((s) => currentUser.followedSchoolIds.includes(s.id));
  const followedPartners = verifiedPartners.filter((p) =>
    currentUser.followedPartnerIds.includes(p.id)
  );
  const myStatuses = statuses.filter((s) => s.ownerId === currentUser.id);
  const canModerate =
    currentUser.role === 'School Admin' || currentUser.role === 'Platform Moderator';

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        void onUpdateAvatar(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCoverPhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onUpdateCoverPhoto) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        void onUpdateCoverPhoto(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const activeSingleFingerprintId = (
    registeredFingerprintId ||
    currentUser.fingerprintRawId ||
    ''
  ).trim();
  const hasRegisteredFingerprint = Boolean(
    activeSingleFingerprintId || currentUser.hasHardwareCredential
  );

  const handleEnableHardwareFingerprint = async () => {
    setFingerprintError(null);
    setFingerprintSuccess(null);
    if (hasRegisteredFingerprint) {
      setFingerprintError(
        '1 Fingerprint is already registered on this device. Use "Reset / Change Finger" and verify your password first.'
      );
      return;
    }
    if (!isWebAuthnFeatureAllowed()) {
      setFingerprintError(BIOMETRIC_CHROME_MESSAGE);
      onToast(BIOMETRIC_CHROME_MESSAGE);
      return;
    }
    setEnrollingFingerprint(true);
    try {
      const result = await registerHardwareFingerprint(authSessionToken || '', {
        id: currentUser.id,
        phone: currentUser.phone,
        email: currentUser.email || currentUser.verifiedOrgEmail,
        name: currentUser.name,
      });
      if (!result.ok) {
        setFingerprintError(result.error);
        onToast(result.error);
        return;
      }
      onHardwareFingerprintEnabled(result.registeredFingerprintId || result.rawIdBase64);
      setReadyForReplacement(false);
      setResetFingerOpen(false);
      setFingerprintSuccess('1 Fingerprint Registered (Active) on this device!');
      onToast('1 Fingerprint Registered (Active) on this device!');
    } catch (err) {
      const msg = formatWebAuthnError(err);
      setFingerprintError(msg);
      onToast(msg);
    } finally {
      setEnrollingFingerprint(false);
    }
  };

  const handleResetFingerprintSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onResetHardwareFingerprint) return;
    setResetFingerError(null);
    setFingerprintError(null);
    setFingerprintSuccess(null);

    const trimmed = resetPasswordDraft.trim();
    if (!trimmed) {
      setResetFingerError(
        'Enter your saved alphabetical, numeric, or mixed password to verify before changing your finger.'
      );
      return;
    }

    setResettingFinger(true);
    try {
      const res = await onResetHardwareFingerprint(trimmed);
      if (!res.ok) {
        setResetFingerError(
          res.error || 'Incorrect password. Please enter your saved password to reset your finger.'
        );
        return;
      }
      setResetPasswordDraft('');
      setShowResetPassword(false);
      setResetFingerOpen(false);
      setReadyForReplacement(true);
      setFingerprintSuccess(
        'Previous fingerprint cleared. Follow the guidance below to register 1 replacement finger.'
      );
    } catch {
      setResetFingerError('Could not verify your password right now. Please try again.');
    } finally {
      setResettingFinger(false);
    }
  };

  const handleAppLockToggleClick = () => {
    setLockPasswordError(null);
    if (appLockEnabled) {
      setLockSetupOpen(false);
      onToggleAppLock(false);
      return;
    }
    if (hasAppLockPassword || !onSaveAppLockPassword) {
      onToggleAppLock(true);
      return;
    }
    setLockPasswordDraft('');
    setLockPasswordConfirm('');
    setLockSetupOpen(true);
  };

  const handleSaveLockPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveAppLockPassword) return;
    setLockPasswordError(null);
    const trimmed = lockPasswordDraft.trim();
    if (trimmed.length < 4 || trimmed.length > 64) {
      setLockPasswordError(
        'Enter 4 to 64 characters — numbers (e.g. 2026), letters (e.g. Lihle), or mixed (e.g. Zola2026).'
      );
      return;
    }
    if (trimmed !== lockPasswordConfirm.trim()) {
      setLockPasswordError('Passwords do not match. Please re-enter the same lock code.');
      return;
    }
    setSavingLockPassword(true);
    try {
      const res = await onSaveAppLockPassword(trimmed);
      if (!res.ok) {
        setLockPasswordError(res.error || 'Could not save App Lock password.');
        return;
      }
      setLockPasswordDraft('');
      setLockPasswordConfirm('');
      setLockSetupOpen(false);
    } catch {
      setLockPasswordError('Could not save App Lock password. Please try again.');
    } finally {
      setSavingLockPassword(false);
    }
  };

  const buildMergedEducation = (): EducationEntry[] => {
    const cleaned = [...educationList];
    const draftName = schoolInput.trim();
    const draftStart = eduStartYearDraft.replace(/\D/g, '').slice(0, 4);
    const draftYear = eduYearDraft.replace(/\D/g, '').slice(0, 4);
    if (draftName) {
      const normalizedLower = draftName.toLowerCase().replace(/['’.,]/g, '').replace(/\s+/g, ' ');
      const exists = cleaned.some(
        (item) =>
          item.level === eduLevelDraft &&
          item.schoolName.trim().toLowerCase() === draftName.toLowerCase() &&
          (item.endYear || item.year) === draftYear
      );
      if (!exists) {
        cleaned.unshift({
          level: eduLevelDraft,
          schoolName: draftName,
          institutionName: draftName,
          institutionLower: normalizedLower,
          year: draftYear || draftStart,
          ...(draftStart ? { startYear: draftStart } : {}),
          ...(draftYear ? { endYear: draftYear } : {}),
        });
      }
    }
    return cleaned.slice(0, 10);
  };

  const handleSaveEducation = async (e: React.FormEvent) => {
    e.preventDefault();
    const merged = buildMergedEducation();
    setSavingSchool(true);
    try {
      const primary = merged[0];
      if (onUpdateEducation) {
        await onUpdateEducation({
          schoolName: primary?.schoolName || '',
          educationLevel: primary?.level,
          graduationYear: primary?.year || '',
          educationHistory: merged,
        });
      } else {
        await onUpdateSchoolName(primary?.schoolName || schoolInput.trim());
      }
      setEducationList(merged);
    } finally {
      setSavingSchool(false);
    }
  };

  const handleSavePhoneNumber = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdatePhoneNumber) return;
    setPhoneSaveError(null);
    setPhoneSaveSuccess(null);
    const check = validateStrictPhoneParts(phoneCountryCode, phoneDigits);
    if (!check.valid || !check.e164) {
      setPhoneInputError(check.error);
      setPhoneSaveError(check.error || 'Enter 9 digits without the leading 0 (e.g. 841234567).');
      return;
    }
    setPhoneInputError(null);
    setSavingPhone(true);
    try {
      const result = await onUpdatePhoneNumber({
        countryCode: phoneCountryCode,
        localDigits: check.cleanDigits,
        phone: check.e164,
      });
      if (!result.ok) {
        setPhoneSaveError(result.error || 'Could not update phone number.');
        return;
      }
      setPhoneSaveSuccess(
        `Saved ${result.normalizedPhone || check.e164} as your unique SchoolStage phone number.`
      );
    } catch {
      setPhoneSaveError('Network error while checking phone number uniqueness. Please try again.');
    } finally {
      setSavingPhone(false);
    }
  };

  const handleSaveProfileName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateProfileName) return;
    setProfileNameError(null);
    setProfileNameSuccess(null);
    const firstName = firstNameDraft.trim();
    const surname = surnameDraft.trim();
    if (!firstName || !surname) {
      setProfileNameError('Please enter both your First Name and Surname.');
      return;
    }
    setSavingProfileName(true);
    try {
      const res = await onUpdateProfileName({ firstName, surname });
      if (!res.ok) {
        setProfileNameError(res.error || 'Could not save your name.');
        return;
      }
      setProfileNameSuccess(`Saved "${firstName} ${surname}" for People Search!`);
    } finally {
      setSavingProfileName(false);
    }
  };

  const handleCustomAudioUpload = async (
    slot: 'message' | 'ringtone',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      onToast('Please choose an audio/song file smaller than 15 MB.');
      return;
    }
    try {
      const updated = await saveCustomAudioTone(slot, file);
      setSoundPrefs(updated);
      onToast(
        slot === 'message'
          ? `Message & school alert sound set to "${file.name}"`
          : `Call ringtone set to "${file.name}"`
      );
    } catch {
      onToast('Could not save custom audio file.');
    }
  };

  const cardContent = (
    <div
      className={
        inline
          ? 'w-full bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden flex flex-col'
          : 'w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col'
      }
    >
      {/* Header */}
      <div className="bg-[#0E1F3D] text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <h2 className="font-display font-bold text-lg">{t.profileTitle}</h2>
          <p className="text-xs text-[#D4AF37] truncate">
            {currentUser.accountKind === 'org' && currentUser.organizationName
              ? `Signed in · ${currentUser.organizationName}`
              : currentUser.schoolName
              ? `Signed in as Member · ${currentUser.schoolName}`
              : 'Signed in as Member'}
          </p>
        </div>
        {!inline && (
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-white/10"
            aria-label="Close profile"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Body */}
      <div className={inline ? 'p-4 sm:p-6 space-y-5' : 'p-5 space-y-5 overflow-y-auto'}>
          <div className="relative h-28 rounded-2xl overflow-hidden bg-gradient-to-r from-[#0E1F3D] to-[#27527d]">
            {currentUser.coverPhotoUrl && (
              <img
                src={currentUser.coverPhotoUrl}
                alt="Profile cover"
                className="absolute inset-0 w-full h-full object-cover"
              />
            )}
            {onUpdateCoverPhoto && (
              <label
                htmlFor="profile-cover-upload"
                className="absolute bottom-2 right-2 min-h-[36px] px-3 rounded-xl bg-white/90 text-[#0E1F3D] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{currentUser.coverPhotoUrl ? 'Change cover' : 'Add cover photo'}</span>
                <input
                  id="profile-cover-upload"
                  type="file"
                  accept="image/*"
                  onChange={handleCoverPhotoUpload}
                  className="hidden"
                />
              </label>
            )}
          </div>

          {/* Identity & Upload Picture */}
          <div className="flex items-center gap-4">
            <div className="relative">
              <UserAvatar avatarKey={currentUser.avatarKey} name={currentUser.name} size="xl" />
              {!currentUser.hideOnlineStatus && (
                <span
                  className="absolute top-1 right-1 w-4 h-4 rounded-full bg-emerald-500 border-2 border-white"
                  title="Online"
                />
              )}
              <label
                htmlFor="profile-avatar-upload"
                className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-[#D4AF37] text-[#0E1F3D] border-2 border-white flex items-center justify-center cursor-pointer shadow"
                title="Upload or change profile picture"
              >
                <Camera className="w-4 h-4" />
                <input
                  id="profile-avatar-upload"
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarUpload}
                  className="hidden"
                />
              </label>
            </div>

            <div className="min-w-0 flex-1">
              <h3 className="font-display text-lg font-bold text-[#0E1F3D] truncate">
                {currentUser.name}
              </h3>
              <div className="flex items-center gap-2 flex-wrap mt-0.5">
                <p className="text-xs font-bold text-[#9A7814]">
                  {currentUser.role === 'Public / Parent / Elder' ? 'Member' : currentUser.role}
                </p>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      currentUser.hideOnlineStatus ? 'bg-slate-400' : 'bg-emerald-500'
                    }`}
                  />
                  <span>
                    {currentUser.hideOnlineStatus
                      ? 'Online status hidden'
                      : currentUser.isOnline
                      ? 'Online'
                      : currentUser.lastSeen || 'Last seen recently'}
                  </span>
                </span>
              </div>
              {currentUser.accountKind === 'org' && currentUser.organizationName ? (
                <div className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0E1F3D] text-white text-[11px] font-bold max-w-full">
                  <GraduationCap className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                  <span className="truncate">
                    Verified School · {currentUser.organizationName}
                  </span>
                </div>
              ) : (
                <div className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-[#0E1F3D] text-[11px] font-bold max-w-full">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                  <span className="truncate">Signed in as Member</span>
                </div>
              )}
              {currentUser.verifiedOrgEmail && (
                <p className="text-[11px] font-mono-tabular text-emerald-800 mt-1 break-all">
                  ✓ {currentUser.verifiedOrgEmail} ({currentUser.organizationCode})
                </p>
              )}
              {currentUser.schoolName && !currentUser.organizationName && (
                <p className="text-xs text-slate-600 flex items-center gap-1 mt-0.5">
                  <GraduationCap className="w-3.5 h-3.5 text-[#0E1F3D]" />
                  <span>
                    {currentUser.schoolName}
                    {currentUser.grade ? ` · ${currentUser.grade}` : ''}
                  </span>
                </p>
              )}
              {currentUser.phone && (
                <p className="text-[11px] font-mono-tabular text-slate-500 mt-1">{currentUser.phone}</p>
              )}
              {hasRegisteredFingerprint && (
                <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-800">
                  <Fingerprint className="w-3 h-3" /> 1 Fingerprint Registered (Active)
                </span>
              )}
            </div>
          </div>

          {/* Settings → Security → App Lock (Optional, OFF by default) */}
          <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-[#D4AF37]/70 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#0E1F3D] flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#D4AF37]" />
                <span>App Lock Security (Optional)</span>
              </h4>
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                  appLockEnabled ? 'text-emerald-800' : 'text-slate-500'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                {appLockEnabled ? 'App Lock ON' : 'OFF (Default)'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 bg-white rounded-xl border border-slate-200 p-3">
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold text-[#0E1F3D]">
                  App Lock (Fingerprint or Password)
                </p>
                <p className="text-[11px] text-slate-600 leading-snug">
                  OFF by default so SchoolStage stays signed in straight to Chats like WhatsApp.
                  Turn ON anytime with a one-time password (numbers, letters, or mixed) plus
                  optional Fingerprint.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAppLockToggleClick}
                className={`min-h-[44px] min-w-[60px] px-3.5 rounded-xl text-xs font-bold shrink-0 transition-colors ${
                  appLockEnabled
                    ? 'bg-[#0E1F3D] text-[#D4AF37]'
                    : 'bg-slate-100 border border-slate-300 text-slate-700'
                }`}
              >
                {appLockEnabled ? 'ON' : 'OFF'}
              </button>
            </div>

            {hasAppLockPassword && !lockSetupOpen && onSaveAppLockPassword && (
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-[11px] font-semibold text-emerald-800 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Personal App Lock password saved</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setLockPasswordError(null);
                    setLockPasswordDraft('');
                    setLockPasswordConfirm('');
                    setLockSetupOpen(true);
                  }}
                  className="min-h-[36px] px-2.5 rounded-lg text-[11px] font-bold text-[#0E1F3D] hover:bg-slate-200/70 underline"
                >
                  Change Lock Password
                </button>
              </div>
            )}

            {lockSetupOpen && onSaveAppLockPassword && (
              <form
                onSubmit={handleSaveLockPasswordSubmit}
                className="bg-white rounded-xl border border-[#0E1F3D]/25 p-3.5 space-y-3"
              >
                <div>
                  <p className="text-xs font-bold text-[#0E1F3D]">
                    {hasAppLockPassword
                      ? 'Update Your App Lock Password'
                      : 'One-Time App Lock Password Setup'}
                  </p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Choose numbers (e.g. 2026), letters (e.g. Lihle), or mixed letters, numbers &amp;
                    symbols (e.g. Zola2026). Saved securely once.
                  </p>
                </div>

                {lockPasswordError && (
                  <div
                    role="alert"
                    className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 flex items-start gap-2 text-xs text-rose-900"
                  >
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span className="font-semibold">{lockPasswordError}</span>
                  </div>
                )}

                <div className="space-y-2">
                  <label
                    htmlFor="applock-new-password"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-600"
                  >
                    Create Lock Password
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="applock-new-password"
                      type={showLockPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={lockPasswordDraft}
                      onChange={(e) => setLockPasswordDraft(e.target.value)}
                      placeholder="e.g. 2026, Lihle, or Zola2026"
                      className="w-full min-h-[44px] pl-9 pr-12 rounded-xl border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm text-[#0E1F3D]"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowLockPassword((v) => !v)}
                      className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 hover:text-[#0E1F3D]"
                      aria-label={showLockPassword ? 'Hide password' : 'Show password'}
                    >
                      {showLockPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="applock-confirm-password"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-600"
                  >
                    Confirm Lock Password
                  </label>
                  <input
                    id="applock-confirm-password"
                    type={showLockPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={lockPasswordConfirm}
                    onChange={(e) => setLockPasswordConfirm(e.target.value)}
                    placeholder="Re-enter your lock password"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm text-[#0E1F3D]"
                    required
                  />
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={savingLockPassword}
                    className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] disabled:opacity-60 text-white text-xs font-bold whitespace-nowrap"
                  >
                    {savingLockPassword
                      ? 'Saving…'
                      : hasAppLockPassword
                      ? 'Save New Password'
                      : 'Save & Turn App Lock ON'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLockSetupOpen(false);
                      setLockPasswordError(null);
                    }}
                    className="min-h-[44px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold whitespace-nowrap shrink-0"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {onToggleAutoSaveMedia && (
              <div className="flex items-center justify-between gap-3 bg-white rounded-xl border border-slate-200 p-3">
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold text-[#0E1F3D]">
                    Auto-Save Media to Phone
                  </p>
                  <p className="text-[11px] text-slate-600 leading-snug">
                    Automatically save received photos, videos &amp; music songs to Downloads / Gallery.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleAutoSaveMedia(!autoSaveMediaEnabled)}
                  className={`min-h-[44px] min-w-[60px] px-3.5 rounded-xl text-xs font-bold shrink-0 transition-colors ${
                    autoSaveMediaEnabled
                      ? 'bg-[#0E1F3D] text-[#D4AF37]'
                      : 'bg-slate-100 border border-slate-300 text-slate-700'
                  }`}
                >
                  {autoSaveMediaEnabled ? 'ON' : 'OFF'}
                </button>
              </div>
            )}

            {fingerprintError && (
              <div
                role="alert"
                className="rounded-xl bg-amber-50 border border-amber-300 p-2.5 flex items-start gap-2 text-xs text-amber-950"
              >
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span className="font-semibold break-words">{fingerprintError}</span>
              </div>
            )}
            {fingerprintSuccess && (
              <div
                role="status"
                className="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5 flex items-center gap-2 text-xs text-emerald-950 font-bold"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{fingerprintSuccess}</span>
              </div>
            )}

            {hasRegisteredFingerprint ? (
              <div className="rounded-xl bg-white border border-emerald-300 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                      <Fingerprint className="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-emerald-900 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>1 Fingerprint Registered (Active)</span>
                      </p>
                      <p className="text-[11px] text-slate-600 leading-snug">
                        Locked strictly to 1 active fingerprint credential on this device.
                      </p>
                    </div>
                  </div>
                </div>

                {onResetHardwareFingerprint && !resetFingerOpen && (
                  <button
                    type="button"
                    onClick={() => {
                      setResetFingerError(null);
                      setResetPasswordDraft('');
                      setShowResetPassword(false);
                      setResetFingerOpen(true);
                    }}
                    className="w-full min-h-[44px] px-4 rounded-xl border border-slate-300 bg-[#F8FAFC] hover:bg-slate-100 text-[#0E1F3D] text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                  >
                    <RotateCcw className="w-4 h-4 text-[#0E1F3D]" />
                    <span>Reset / Change Finger</span>
                  </button>
                )}

                {onResetHardwareFingerprint && resetFingerOpen && (
                  <form
                    onSubmit={handleResetFingerprintSubmit}
                    className="rounded-xl bg-[#F8FAFC] border border-[#0E1F3D]/25 p-3 space-y-3"
                  >
                    <div>
                      <p className="text-xs font-bold text-[#0E1F3D]">
                        Verify Password to Reset / Change Finger
                      </p>
                      <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                        Enter your saved alphabetical, numeric, or mixed password to remove your
                        current fingerprint before registering a replacement finger.
                      </p>
                    </div>

                    {resetFingerError && (
                      <div
                        role="alert"
                        className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 flex items-start gap-2 text-xs text-rose-900"
                      >
                        <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        <span className="font-semibold">{resetFingerError}</span>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <label
                        htmlFor="reset-finger-password"
                        className="block text-[11px] font-bold uppercase tracking-wider text-slate-600"
                      >
                        Saved Password
                      </label>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          id="reset-finger-password"
                          type={showResetPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          value={resetPasswordDraft}
                          onChange={(e) => setResetPasswordDraft(e.target.value)}
                          placeholder="Enter numbers, letters, or mixed password"
                          className="w-full min-h-[44px] pl-9 pr-12 rounded-xl border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-sm text-[#0E1F3D] bg-white"
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowResetPassword((v) => !v)}
                          className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 hover:text-[#0E1F3D]"
                          aria-label={showResetPassword ? 'Hide password' : 'Show password'}
                        >
                          {showResetPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={resettingFinger}
                        className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] disabled:opacity-60 text-white text-xs font-bold whitespace-nowrap"
                      >
                        {resettingFinger ? 'Verifying…' : 'Verify & Reset Finger'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setResetFingerOpen(false);
                          setResetFingerError(null);
                          setResetPasswordDraft('');
                        }}
                        className="min-h-[44px] px-3.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold whitespace-nowrap shrink-0"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="rounded-xl bg-white border border-[#D4AF37]/80 p-3 space-y-1.5">
                  <p className="text-xs font-bold text-[#0E1F3D] flex items-center gap-1.5">
                    <Fingerprint className="w-4 h-4 text-[#D4AF37] shrink-0" />
                    <span>Single-Finger Setup Guidance</span>
                  </p>
                  <p className="text-[11px] sm:text-xs text-slate-700 leading-relaxed">
                    Scan the ONE specific finger you want to use to unlock SchoolStage (for
                    example, your right thumb). Note: Because Android uses your phone&apos;s
                    built-in screen-lock fingerprint system, any finger saved in your phone&apos;s
                    Android Settings may be recognized by the system dialog—for strict single-finger
                    security, keep only one finger enrolled in your phone&apos;s device settings or
                    pair with your personal password.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={enrollingFingerprint}
                  onClick={handleEnableHardwareFingerprint}
                  className="w-full min-h-[44px] px-4 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                >
                  <Fingerprint className="w-4 h-4 text-[#D4AF37]" />
                  <span>
                    {enrollingFingerprint
                      ? 'Touch Your Phone Fingerprint Sensor…'
                      : readyForReplacement
                      ? 'Register Replacement Fingerprint'
                      : biometricSupported
                      ? 'Register Fingerprint'
                      : 'Register Fingerprint (Chrome / Safari HTTPS)'}
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* Automatic Multi-Phone Cloud Sync Status */}
          <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-emerald-200 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#0E1F3D] flex items-center gap-1.5">
                <Cloud className="w-4 h-4 text-emerald-600" />
                <span>Automatic Cloud Sync</span>
              </h4>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {cloudConnected ? `Live (${cloudUserEmail || 'Firebase'})` : 'Active'}
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Your profile, phone number (+27), education history, messages, and contacts sync automatically across phones with no manual steps.
            </p>
          </div>

          {/* First Name & Surname Editor (Live People Search & Classmates) */}
          {onUpdateProfileName && (
            <form
              onSubmit={handleSaveProfileName}
              className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#0E1F3D]">
                  Edit Name &amp; Surname
                </h4>
                <span className="text-[11px] font-semibold text-slate-500">
                  Shown in Chats, Friends &amp; Alerts
                </span>
              </div>
              {((currentUser.name || '').includes('@') ||
                (Boolean(currentUser.email) &&
                  (currentUser.name || '').trim().toLowerCase() ===
                    (currentUser.email || '').trim().toLowerCase())) && (
                <div
                  role="alert"
                  className="rounded-xl bg-amber-50 border border-amber-300 p-2.5 flex items-start gap-2 text-xs text-amber-950"
                >
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span className="font-semibold">
                    Your profile name currently shows an email address. Enter your real First Name &amp; Surname below to fix it everywhere.
                  </span>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={firstNameDraft}
                  onChange={(e) => {
                    setFirstNameDraft(e.target.value);
                    setProfileNameError(null);
                    setProfileNameSuccess(null);
                  }}
                  placeholder="First Name"
                  aria-label="First Name"
                  required
                  className="min-h-[44px] px-3 rounded-xl bg-white border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-xs sm:text-sm font-medium text-[#0E1F3D]"
                />
                <input
                  type="text"
                  value={surnameDraft}
                  onChange={(e) => {
                    setSurnameDraft(e.target.value);
                    setProfileNameError(null);
                    setProfileNameSuccess(null);
                  }}
                  placeholder="Surname"
                  aria-label="Surname"
                  required
                  className="min-h-[44px] px-3 rounded-xl bg-white border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-xs sm:text-sm font-medium text-[#0E1F3D]"
                />
              </div>
              {profileNameError && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 flex items-start gap-2 text-xs text-rose-950"
                >
                  <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                  <span className="font-semibold">{profileNameError}</span>
                </div>
              )}
              {profileNameSuccess && (
                <div
                  role="status"
                  className="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5 flex items-center gap-2 text-xs text-emerald-950 font-bold"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{profileNameSuccess}</span>
                </div>
              )}
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingProfileName}
                  className="min-h-[40px] px-4 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] disabled:opacity-60 text-white text-xs font-bold whitespace-nowrap"
                >
                  {savingProfileName ? 'Saving…' : 'Save Name & Surname'}
                </button>
              </div>
            </form>
          )}

          {/* Protected Phone Number Editor (One Account Per Phone Number) */}
          {onUpdatePhoneNumber && (
            <form
              onSubmit={handleSavePhoneNumber}
              className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#0E1F3D] flex items-center gap-1.5">
                  <Phone className="w-4 h-4 text-[#D4AF37]" />
                  <span>Phone Number (Unique Account ID)</span>
                </h4>
                <span className="text-[11px] font-semibold text-slate-500">
                  1 account per number
                </span>
              </div>

              <StrictPhoneInput
                id="profile-phone-digits"
                label="Registered Phone Number"
                countryCode={phoneCountryCode}
                onCountryCodeChange={(code) => {
                  setPhoneCountryCode(code);
                  setPhoneSaveError(null);
                  setPhoneSaveSuccess(null);
                }}
                localDigits={phoneDigits}
                onLocalDigitsChange={(digits, liveErr) => {
                  setPhoneDigits(digits);
                  setPhoneInputError(liveErr);
                  setPhoneSaveError(null);
                  setPhoneSaveSuccess(null);
                }}
                error={phoneInputError}
                required
                ariaLabel="Profile Phone Number (9 digits without leading 0)"
              />

              {phoneSaveError && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 flex items-start gap-2 text-xs text-rose-950"
                >
                  <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                  <span className="font-semibold leading-snug">{phoneSaveError}</span>
                </div>
              )}

              {phoneSaveSuccess && (
                <div
                  role="status"
                  className="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5 flex items-center gap-2 text-xs text-emerald-950 font-bold"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{phoneSaveSuccess}</span>
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] text-slate-500 leading-snug">
                  Checked against Cloud Firestore so no two accounts can share one number.
                </p>
                <button
                  type="submit"
                  disabled={savingPhone}
                  className="min-h-[40px] px-4 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] disabled:opacity-60 text-white text-xs font-bold shrink-0 transition-colors"
                >
                  {savingPhone ? 'Checking…' : 'Update Number'}
                </button>
              </div>
            </form>
          )}

          {/* Education & Schools Attended Editor */}
          <form
            onSubmit={handleSaveEducation}
            className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#0E1F3D] flex items-center gap-1.5">
                <GraduationCap className="w-4 h-4 text-[#D4AF37]" />
                <span>Education &amp; Schools Attended</span>
              </h4>
              <span className="text-[11px] text-slate-500 font-semibold">
                Matches classmates by school &amp; year
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <select
                aria-label="Education Level"
                value={eduLevelDraft}
                onChange={(e) => setEduLevelDraft(e.target.value as EducationLevel)}
                className="sm:col-span-3 min-h-[42px] px-2.5 rounded-xl bg-white border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-xs font-bold text-[#0E1F3D]"
              >
                {EDUCATION_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
              <input
                id="profile-school-name"
                type="text"
                value={schoolInput}
                onChange={(e) => setSchoolInput(e.target.value)}
                placeholder="School / TVET / University"
                className="sm:col-span-5 min-h-[42px] px-3 rounded-xl bg-white border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-xs font-medium text-[#0E1F3D]"
              />
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={eduStartYearDraft}
                onChange={(e) => setEduStartYearDraft(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="Start (2011)"
                aria-label="Start Year"
                className="sm:col-span-2 min-h-[42px] px-2.5 rounded-xl bg-white border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-xs font-mono-tabular font-bold text-[#0E1F3D]"
              />
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={eduYearDraft}
                onChange={(e) => setEduYearDraft(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="End (2015)"
                aria-label="End or Graduation Year"
                className="sm:col-span-2 min-h-[42px] px-2.5 rounded-xl bg-white border border-slate-300 focus:border-[#0E1F3D] focus:outline-none text-xs font-mono-tabular font-bold text-[#0E1F3D]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  const name = schoolInput.trim();
                  if (!name) {
                    onToast('Enter a school or institution name first.');
                    return;
                  }
                  const startYr = eduStartYearDraft.replace(/\D/g, '').slice(0, 4);
                  const yr = eduYearDraft.replace(/\D/g, '').slice(0, 4);
                  const normLower = name.toLowerCase().replace(/['’.,]/g, '').replace(/\s+/g, ' ');
                  setEducationList((prev) => [
                    ...prev,
                    {
                      level: eduLevelDraft,
                      schoolName: name,
                      institutionName: name,
                      institutionLower: normLower,
                      year: yr || startYr,
                      ...(startYr ? { startYear: startYr } : {}),
                      ...(yr ? { endYear: yr } : {}),
                    },
                  ]);
                  setSchoolInput('');
                  setEduStartYearDraft('');
                  setEduYearDraft('');
                }}
                className="min-h-[36px] px-3 rounded-xl bg-white border border-slate-300 hover:border-[#0E1F3D] text-xs font-bold text-[#0E1F3D] inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>Add School / Institution</span>
              </button>

              <button
                type="submit"
                disabled={savingSchool}
                className="min-h-[38px] px-4 rounded-xl bg-[#D4AF37] hover:bg-[#e1be49] text-[#0E1F3D] text-xs font-bold shrink-0"
              >
                {savingSchool ? 'Saving…' : 'Save Education'}
              </button>
            </div>

            {educationList.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {educationList.map((entry, idx) => (
                  <div
                    key={`${entry.level}-${entry.schoolName}-${idx}`}
                    className="p-2.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-[#0E1F3D] truncate">{entry.institutionName || entry.schoolName}</p>
                      <p className="text-[11px] text-slate-500">
                        {entry.level}
                        {entry.startYear && (entry.endYear || entry.year)
                          ? ` · ${entry.startYear}–${entry.endYear || entry.year}`
                          : (entry.endYear || entry.year)
                          ? ` · Class of ${entry.endYear || entry.year}`
                          : ''}
                        {idx === 0 ? ' · Primary' : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setEducationList((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 shrink-0"
                      aria-label="Remove school"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </form>

          {/* Notifications & Ringtones */}
          <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#0E1F3D] flex items-center gap-1.5">
                <Volume2 className="w-4 h-4 text-[#D4AF37]" />
                <span>Notifications &amp; Ringtones</span>
              </h4>
              <span className="text-[11px] font-bold text-slate-600">
                {pushStatus === 'granted' && soundPrefs.soundEnabled
                  ? 'Top-Bar Alerts & Sound Active'
                  : soundPrefs.soundEnabled
                  ? 'In-App Sound Ready'
                  : 'Muted'}
              </span>
            </div>

            {/* Push Status Indicator + Fix / Enable Button */}
            <div
              className={`rounded-2xl p-3.5 border space-y-2.5 ${
                pushStatus === 'granted' && fcmSavedInFirestore === true
                  ? 'bg-emerald-50 border-emerald-200'
                  : 'bg-amber-50 border-amber-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p
                  className={`text-xs sm:text-sm font-bold ${
                    pushStatus === 'granted' && fcmSavedInFirestore === true
                      ? 'text-emerald-900'
                      : 'text-amber-950'
                  }`}
                >
                  {pushStatus === 'granted' && fcmSavedInFirestore === true
                    ? 'Push Status: Connected ✅'
                    : fcmSavedInFirestore === null
                    ? 'Push Status: Checking…'
                    : 'Push Status: Not Connected'}
                </p>
                <span
                  className={`text-[11px] font-semibold ${
                    pushStatus === 'granted' && fcmSavedInFirestore === true
                      ? 'text-emerald-700'
                      : 'text-amber-800'
                  }`}
                >
                  {pushStatus === 'granted' && fcmSavedInFirestore === true
                    ? 'fcmToken saved in Firestore ✅'
                    : fcmSavedInFirestore === null
                    ? 'Verifying Firestore…'
                    : 'fcmToken not saved yet'}
                </span>
              </div>
              {pushErrorMsg && (
                <p
                  role="alert"
                  className="text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-2.5 py-2 leading-snug"
                >
                  {pushErrorMsg}
                </p>
              )}
              {!(pushStatus === 'granted' && fcmSavedInFirestore === true) && (
                <button
                  type="button"
                  disabled={fixingPush}
                  onClick={async () => {
                    setFixingPush(true);
                    setPushErrorMsg(null);
                    try {
                      await unlockAlertsAudioSession();
                      const res = await requestPushNotificationPermission({
                        authSessionToken,
                        profile: {
                          id: currentUser.id,
                          name: currentUser.name,
                          fullName: currentUser.fullName,
                          displayName: currentUser.displayName,
                          firstName: currentUser.firstName,
                          surname: currentUser.surname,
                          email: currentUser.email,
                          schoolName: currentUser.schoolName,
                          phone: currentUser.phone,
                        },
                      });
                      setPushStatus(res.permission);
                      setFcmSavedInFirestore(res.savedToFirestore);
                      if (res.savedToFirestore) {
                        setPushErrorMsg(null);
                        onToast('Push Status: Connected! Token saved.');
                      } else {
                        const msg =
                          res.errorMessage ||
                          'Could not register your push token yet. Please try again.';
                        setPushErrorMsg(msg);
                        onToast(msg);
                      }
                    } finally {
                      setFixingPush(false);
                    }
                  }}
                  className="w-full min-h-[42px] px-4 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] disabled:opacity-60 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  <BellRing className="w-4 h-4 text-[#D4AF37] shrink-0" />
                  <span>{fixingPush ? 'Connecting Push Alerts…' : 'Enable / Fix Push Alerts'}</span>
                </button>
              )}
            </div>

            {/* Top Prominent Button: Test Notification & Unlock Audio */}
            <div className="bg-[#0E1F3D] text-white rounded-2xl p-3.5 space-y-2.5">
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
                  <BellRing className="w-4 h-4 text-[#D4AF37] shrink-0" />
                  <span>Phone Alerts, Vibration &amp; Audio Playback</span>
                </p>
                <p className="text-[11px] text-slate-300 mt-0.5 leading-snug">
                  {pushStatus === 'granted'
                    ? 'Top-bar notifications are allowed. Tap below anytime to unlock mobile audio playback and send a test alert.'
                    : pushStatus === 'denied'
                    ? 'Browser notifications are blocked in site settings — tap below to unlock audio playback and check notification settings.'
                    : 'Allow phone status-bar notifications and unlock mobile audio playback for incoming calls, messages, and followed schools.'}
                </p>
              </div>
              <button
                type="button"
                disabled={testingNotifications}
                onClick={async () => {
                  setTestingNotifications(true);
                  try {
                    await unlockAlertsAudioSession();
                    const next = saveSoundPrefs({
                      ...soundPrefs,
                      soundEnabled: true,
                      vibrationEnabled: true,
                    });
                    setSoundPrefs(next);
                    const res = await requestPushNotificationPermission({
                      authSessionToken,
                      profile: {
                        id: currentUser.id,
                        name: currentUser.name,
                        fullName: currentUser.fullName,
                        displayName: currentUser.displayName,
                        firstName: currentUser.firstName,
                        surname: currentUser.surname,
                        email: currentUser.email,
                        schoolName: currentUser.schoolName,
                        phone: currentUser.phone,
                      },
                    });
                    setPushStatus(res.permission);
                    setFcmSavedInFirestore(res.savedToFirestore);
                    setPushErrorMsg(res.savedToFirestore ? null : res.errorMessage || null);
                    if (res.granted) {
                      const sent = await dispatchSchoolStageNotification({
                        title: 'SchoolStage Alerts Active',
                        body: res.savedToFirestore
                          ? 'fcmToken saved in Firestore! Messages and calls will alert you even when SchoolStage is closed.'
                          : 'Alerts enabled — tap Enable / Fix Push Alerts above to finish saving your fcmToken.',
                        kind: 'message',
                        url: '/chats',
                        tag: `test-${Date.now()}`,
                      });
                      onToast(
                        sent
                          ? res.savedToFirestore
                            ? 'Test closed-app push sent — fcmToken saved in Firestore!'
                            : 'Test alert sent (fcmToken not yet saved in Firestore).'
                          : 'Notifications allowed — tap again if your device hid the preview.'
                      );
                    } else if (res.permission === 'denied') {
                      onToast(
                        'Notifications are blocked in your phone/browser settings. Enable them for SchoolStage to receive top-bar alerts.'
                      );
                    } else if (res.permission === 'unsupported') {
                      onToast(
                        'Top-bar notifications are not supported in this browser view. Open SchoolStage installed on your phone.'
                      );
                    } else {
                      onToast('Tap Allow when prompted to turn on top-bar phone notifications.');
                    }
                  } finally {
                    setTestingNotifications(false);
                  }
                }}
                className="w-full min-h-[44px] px-4 rounded-xl bg-[#D4AF37] hover:bg-[#e1be49] disabled:opacity-60 text-[#0E1F3D] text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <BellRing className="w-4 h-4 shrink-0" />
                <span>
                  {testingNotifications ? 'Testing Closed-App Push…' : 'Test Closed-App Push'}
                </span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  unlockNotificationAudio();
                  const next = saveSoundPrefs({
                    ...soundPrefs,
                    soundEnabled: !soundPrefs.soundEnabled,
                  });
                  setSoundPrefs(next);
                  if (!next.soundEnabled) {
                    stopIncomingCallRingtone();
                    stopMessageAlertPreview();
                    setPreviewingRingtone(false);
                    setPreviewingRingtoneId(null);
                    setPreviewingMessageCustom(false);
                  } else {
                    void playMessageAlert({ kind: 'message' });
                  }
                }}
                className="min-h-[46px] px-3 py-2 rounded-xl bg-white border border-slate-200 flex items-center justify-between text-xs font-bold text-[#0E1F3D]"
              >
                <span>Notification Sound</span>
                <span className={soundPrefs.soundEnabled ? 'text-emerald-700' : 'text-slate-500'}>
                  {soundPrefs.soundEnabled ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = saveSoundPrefs({
                    ...soundPrefs,
                    vibrationEnabled: !soundPrefs.vibrationEnabled,
                  });
                  setSoundPrefs(next);
                }}
                className="min-h-[46px] px-3 py-2 rounded-xl bg-white border border-slate-200 flex items-center justify-between text-xs font-bold text-[#0E1F3D]"
              >
                <span>Vibration</span>
                <span className={soundPrefs.vibrationEnabled ? 'text-emerald-700' : 'text-slate-500'}>
                  {soundPrefs.vibrationEnabled ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = saveSoundPrefs({
                    ...soundPrefs,
                    popUpBannersEnabled: !soundPrefs.popUpBannersEnabled,
                  });
                  setSoundPrefs(next);
                }}
                className="min-h-[46px] px-3 py-2 rounded-xl bg-white border border-slate-200 flex items-center justify-between text-xs font-bold text-[#0E1F3D]"
              >
                <span>Top Pop-Up Banners</span>
                <span className={soundPrefs.popUpBannersEnabled ? 'text-emerald-700' : 'text-slate-500'}>
                  {soundPrefs.popUpBannersEnabled ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = saveSoundPrefs({
                    ...soundPrefs,
                    showMessagePreview: !soundPrefs.showMessagePreview,
                  });
                  setSoundPrefs(next);
                }}
                className="min-h-[46px] px-3 py-2 rounded-xl bg-white border border-slate-200 flex items-center justify-between text-xs font-bold text-[#0E1F3D]"
              >
                <span>Show Message Preview</span>
                <span className={soundPrefs.showMessagePreview ? 'text-emerald-700' : 'text-slate-500'}>
                  {soundPrefs.showMessagePreview ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>
            <p className="text-[11px] text-slate-500 leading-snug -mt-1">
              Pop-ups, sound, vibration, and previews are ON automatically until you switch them off. Turn off Show Message Preview to hide message text behind pop-ups.
            </p>

            {/* 1. Incoming Call Ringtone Picker (Phone Default System Ringtone + Custom Phone Audio File) */}
            <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0E1F3D] flex items-center gap-1.5">
                  <Music className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>Incoming Call Ringtone</span>
                </span>
                {previewingRingtone && (
                  <button
                    type="button"
                    onClick={() => {
                      stopIncomingCallRingtone();
                      setPreviewingRingtone(false);
                      setPreviewingRingtoneId(null);
                    }}
                    className="min-h-[36px] px-3 rounded-lg bg-rose-600 text-white text-[11px] font-bold shrink-0"
                  >
                    Stop Ringtone
                  </button>
                )}
              </div>

              <div className="space-y-1.5">
                {RINGTONE_OPTIONS.map((opt) => {
                  const isSelected = soundPrefs.ringtoneId === opt.id;
                  return (
                    <div
                      key={opt.id}
                      className={`min-h-[44px] px-3 py-1.5 rounded-xl border flex items-center justify-between gap-2 ${
                        isSelected
                          ? 'bg-[#0E1F3D] text-white border-[#0E1F3D]'
                          : 'bg-[#F8FAFC] text-[#0E1F3D] border-slate-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          stopIncomingCallRingtone();
                          setPreviewingRingtone(false);
                          setPreviewingRingtoneId(null);
                          const next = saveSoundPrefs({
                            ...soundPrefs,
                            soundEnabled: true,
                            ringtoneId: opt.id,
                          });
                          setSoundPrefs(next);
                          onToast('Call alerts will use your phone’s real default ringtone.');
                        }}
                        className="flex-1 min-h-[36px] text-left text-xs font-bold flex items-center gap-2 min-w-0"
                      >
                        <CheckCircle2
                          className={`w-4 h-4 shrink-0 ${
                            isSelected ? 'text-[#D4AF37]' : 'text-slate-300'
                          }`}
                        />
                        <span className="truncate">{opt.label}</span>
                      </button>
                      <span
                        className={`text-[11px] font-semibold shrink-0 ${
                          isSelected ? 'text-[#D4AF37]' : 'text-slate-500'
                        }`}
                      >
                        Native
                      </span>
                    </div>
                  );
                })}

                <div
                  className={`min-h-[44px] px-3 py-1.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                    soundPrefs.ringtoneId === 'custom'
                      ? 'bg-[#0E1F3D] text-white border-[#0E1F3D]'
                      : 'bg-[#FFFDF7] text-[#0E1F3D] border-[#D4AF37]'
                  }`}
                >
                  <label className="flex-1 min-h-[36px] cursor-pointer flex items-center gap-2 text-xs font-bold min-w-0">
                    <Upload
                      className={`w-4 h-4 shrink-0 ${
                        soundPrefs.ringtoneId === 'custom' ? 'text-[#D4AF37]' : 'text-[#9A7814]'
                      }`}
                    />
                    <span className="truncate">
                      {soundPrefs.ringtoneId === 'custom' && soundPrefs.customRingtoneName
                        ? `Call Ringtone: ${soundPrefs.customRingtoneName}`
                        : 'Choose Call Ringtone from Phone'}
                    </span>
                    <input
                      type="file"
                      accept="audio/*"
                      aria-label="Choose Call Ringtone from Phone"
                      onChange={(e) => void handleCustomAudioUpload('ringtone', e)}
                      className="hidden"
                    />
                  </label>
                  {soundPrefs.customRingtoneName && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          unlockNotificationAudio();
                          const isPreviewingCustom =
                            previewingRingtone && previewingRingtoneId === 'custom';
                          if (isPreviewingCustom) {
                            stopIncomingCallRingtone();
                            setPreviewingRingtone(false);
                            setPreviewingRingtoneId(null);
                          } else {
                            const next = saveSoundPrefs({
                              ...soundPrefs,
                              soundEnabled: true,
                              ringtoneId: 'custom',
                            });
                            setSoundPrefs(next);
                            setPreviewingRingtone(true);
                            setPreviewingRingtoneId('custom');
                            void startIncomingCallRingtone('custom');
                          }
                        }}
                        className={`min-h-[36px] px-3 rounded-lg text-[11px] font-bold ${
                          previewingRingtone && previewingRingtoneId === 'custom'
                            ? 'bg-rose-600 text-white'
                            : 'bg-[#D4AF37] text-[#0E1F3D]'
                        }`}
                      >
                        {previewingRingtone && previewingRingtoneId === 'custom' ? 'Stop' : 'Preview'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          stopIncomingCallRingtone();
                          setPreviewingRingtone(false);
                          setPreviewingRingtoneId(null);
                          const next = await clearCustomAudioTone('ringtone');
                          setSoundPrefs(next);
                          onToast('Custom ringtone removed — using Phone Default System Ringtone.');
                        }}
                        className="min-h-[36px] px-2.5 rounded-lg bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-700 text-[11px] font-bold inline-flex items-center gap-1"
                        aria-label="Remove custom ringtone"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Reset</span>
                      </button>
                    </div>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 leading-snug">
                  Saved on your phone and played at full crystal-clear volume (100%) for in-app calls. Top-bar call alerts always use your phone’s system sound &amp; vibration.
                </p>
              </div>
            </div>

            {/* 2. Message & Followed School Alert Sound Picker (Phone Default System Tone + Custom Phone Audio File) */}
            <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0E1F3D] flex items-center gap-1.5">
                  <BellRing className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>Message &amp; Followed School Alert Sound</span>
                </span>
                {previewingMessageCustom && (
                  <button
                    type="button"
                    onClick={() => {
                      stopMessageAlertPreview();
                      setPreviewingMessageCustom(false);
                    }}
                    className="min-h-[36px] px-3 rounded-lg bg-rose-600 text-white text-[11px] font-bold shrink-0"
                  >
                    Stop Sound
                  </button>
                )}
              </div>

              <div className="space-y-1.5">
                {MESSAGE_TONE_OPTIONS.map((opt) => {
                  const isSelected = soundPrefs.messageToneId !== 'custom';
                  return (
                    <div
                      key={opt.id}
                      className={`min-h-[44px] px-3 py-1.5 rounded-xl border flex items-center justify-between gap-2 ${
                        isSelected
                          ? 'bg-[#0E1F3D] text-white border-[#0E1F3D]'
                          : 'bg-[#F8FAFC] text-[#0E1F3D] border-slate-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          stopMessageAlertPreview();
                          setPreviewingMessageCustom(false);
                          const next = saveSoundPrefs({
                            ...soundPrefs,
                            soundEnabled: true,
                            messageToneId: opt.id,
                          });
                          setSoundPrefs(next);
                          onToast('Message alerts will use your phone’s real default notification tone.');
                        }}
                        className="flex-1 min-h-[36px] text-left text-xs font-bold flex items-center gap-2 min-w-0"
                      >
                        <CheckCircle2
                          className={`w-4 h-4 shrink-0 ${
                            isSelected ? 'text-[#D4AF37]' : 'text-slate-300'
                          }`}
                        />
                        <span className="truncate">{opt.label}</span>
                      </button>
                      <span
                        className={`text-[11px] font-semibold shrink-0 ${
                          isSelected ? 'text-[#D4AF37]' : 'text-slate-500'
                        }`}
                      >
                        Native
                      </span>
                    </div>
                  );
                })}

                <div
                  className={`min-h-[44px] px-3 py-1.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                    soundPrefs.messageToneId === 'custom'
                      ? 'bg-[#0E1F3D] text-white border-[#0E1F3D]'
                      : 'bg-[#FFFDF7] text-[#0E1F3D] border-[#D4AF37]'
                  }`}
                >
                  <label className="flex-1 min-h-[36px] cursor-pointer flex items-center gap-2 text-xs font-bold min-w-0">
                    <Upload
                      className={`w-4 h-4 shrink-0 ${
                        soundPrefs.messageToneId === 'custom' ? 'text-[#D4AF37]' : 'text-[#9A7814]'
                      }`}
                    />
                    <span className="truncate">
                      {soundPrefs.messageToneId === 'custom' && soundPrefs.customMessageToneName
                        ? `Message Tone: ${soundPrefs.customMessageToneName}`
                        : 'Choose Message Tone from Phone'}
                    </span>
                    <input
                      type="file"
                      accept="audio/*"
                      aria-label="Choose Message Tone from Phone"
                      onChange={(e) => void handleCustomAudioUpload('message', e)}
                      className="hidden"
                    />
                  </label>
                  {soundPrefs.customMessageToneName && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          unlockNotificationAudio();
                          if (previewingMessageCustom) {
                            stopMessageAlertPreview();
                            setPreviewingMessageCustom(false);
                          } else {
                            const next = saveSoundPrefs({
                              ...soundPrefs,
                              soundEnabled: true,
                              messageToneId: 'custom',
                            });
                            setSoundPrefs(next);
                            setPreviewingMessageCustom(true);
                            void playMessageAlert({ kind: 'message', forceToneId: 'custom' });
                          }
                        }}
                        className={`min-h-[36px] px-3 rounded-lg text-[11px] font-bold ${
                          previewingMessageCustom
                            ? 'bg-rose-600 text-white'
                            : 'bg-[#D4AF37] text-[#0E1F3D]'
                        }`}
                      >
                        {previewingMessageCustom ? 'Stop' : 'Preview'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          stopMessageAlertPreview();
                          setPreviewingMessageCustom(false);
                          const next = await clearCustomAudioTone('message');
                          setSoundPrefs(next);
                          onToast('Custom message tone removed — using Phone Default System Tone.');
                        }}
                        className="min-h-[36px] px-2.5 rounded-lg bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-700 text-[11px] font-bold inline-flex items-center gap-1"
                        aria-label="Remove custom message tone"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Reset</span>
                      </button>
                    </div>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 leading-snug">
                  Saved on your phone and played at full crystal-clear volume (100%) inside open chats. No muffled synth beeps.
                </p>
              </div>
            </div>

            {/* Install SchoolStage App (PWA Home Screen Install for Background Delivery) */}
            {!pwaInstall.isInstalled && (
              <div className="bg-white rounded-xl border border-[#D4AF37]/50 p-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
                <div className="min-w-0 flex items-start gap-2.5">
                  <Smartphone className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#0E1F3D]">
                      Install SchoolStage on Your Phone
                    </p>
                    <p className="text-[11px] text-slate-600">
                      {pwaInstall.canInstall
                        ? 'Install SchoolStage to your home screen for one-tap chat launch and top-bar notifications.'
                        : pwaInstall.isIOS
                        ? 'Tap Install SchoolStage App to view quick Safari "Add to Home Screen" steps.'
                        : 'Install SchoolStage to your home screen for full-screen launch and offline access.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    if (pwaInstall.canInstall) {
                      const outcome = await pwaInstall.install();
                      if (outcome === 'accepted') {
                        onToast('SchoolStage installed on your home screen!');
                        return;
                      }
                      if (outcome === 'dismissed') {
                        onToast('You can install SchoolStage anytime from Settings.');
                        return;
                      }
                    }
                    setInstallGuideOpen(true);
                  }}
                  className="min-h-[44px] px-3.5 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] text-[#D4AF37] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Install SchoolStage App</span>
                </button>
              </div>
            )}
          </div>

          {/* Live SchoolStage Community Counter Badge */}
          <CommunityCounterBadge stats={communityStats} compact />

          {/* QR Invite Card Button */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenQr();
            }}
            className="w-full min-h-[48px] rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <QrCode className="w-4 h-4 text-[#D4AF37]" />
            <span>{t.shareQrBtn} ({currentUser.inviteCode})</span>
          </button>

          {/* World Language Switcher */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenLanguagePicker();
            }}
            className="w-full min-h-[48px] px-4 rounded-2xl bg-[#F8FAFC] border border-slate-200 hover:border-[#0E1F3D] flex items-center justify-between text-sm font-bold text-[#0E1F3D]"
          >
            <span className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#D4AF37]" />
              <span>{t.chooseLanguage}: {activeLang.nativeName}</span>
            </span>
            <span className="text-xs text-slate-500">{t.allWorldLanguages}</span>
          </button>

          {/* Moderation Queue Button for Admins & Moderators */}
          {canModerate && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenModeration();
              }}
              className="w-full min-h-[46px] rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 font-bold text-xs sm:text-sm flex items-center justify-between px-4"
            >
              <span className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-700" />
                <span>Media Integrity &amp; Moderation Review Center</span>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-amber-600 text-white text-xs font-mono-tabular">
                {pendingModerationCount}
              </span>
            </button>
          )}

          {/* Privacy Settings */}
          <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200 space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Privacy &amp; POPIA Settings
            </h4>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <EyeOff className="w-4 h-4 text-[#0E1F3D] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-bold text-[#0E1F3D]">Hide My Online Status</p>
                  <p className="text-xs text-slate-600">
                    When hidden, others cannot see you online and you will not see their online status either.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleHideOnline}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold shrink-0 transition-colors ${
                  currentUser.hideOnlineStatus
                    ? 'bg-[#0E1F3D] text-white'
                    : 'bg-white border border-slate-300 text-slate-700'
                }`}
              >
                {currentUser.hideOnlineStatus ? 'Hidden' : 'Visible'}
              </button>
            </div>
            <div className="pt-2 border-t border-slate-200 flex items-center gap-2 text-xs text-emerald-800">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>POPIA Child Protection Active</span>
            </div>
          </div>

          {/* Followed Schools */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Followed Schools ({followedSchools.length})
            </h4>
            {followedSchools.length === 0 ? (
              <p className="text-xs text-slate-500">No schools followed yet.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {followedSchools.map((sch) => (
                  <button
                    key={sch.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenSchool(sch.id);
                    }}
                    className="px-3 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#0E1F3D] text-xs font-bold text-[#0E1F3D]"
                  >
                    {sch.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Followed Partners & Celebs */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Followed Verified Partners ({followedPartners.length})
            </h4>
            {followedPartners.length === 0 ? (
              <p className="text-xs text-slate-500">No partners followed yet.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {followedPartners.map((p) => (
                  <span
                    key={p.id}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#F8FAFC] border border-[#D4AF37]/60 text-xs font-bold text-[#0E1F3D]"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#D4AF37]" />
                    {p.name}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* My Permanent Status Updates */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              My Status Updates ({myStatuses.length})
            </h4>
            {myStatuses.length === 0 ? (
              <p className="text-xs text-slate-500">No active status updates.</p>
            ) : (
              <div className="space-y-2">
                {myStatuses.map((st) => (
                  <div
                    key={st.id}
                    className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#0E1F3D] truncate">{st.text}</p>
                      <p className="text-[11px] text-slate-500">
                        {st.visibility} · {st.createdAt}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteStatus(st.id)}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50"
                      aria-label="Delete status"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Settings · Blocked Members */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Settings · Blocked Members ({currentUser.blockedUserIds.length})
            </h4>
            {currentUser.blockedUserIds.length === 0 ? (
              <p className="text-xs text-slate-500">No blocked members.</p>
            ) : (
              <div className="space-y-1.5">
                {currentUser.blockedUserIds.map((bid) => {
                  const blockedInfo =
                    blockedUsers.find((b) => b.id === bid) ||
                    directoryUsers.find((d) => d.id === bid);
                  return (
                    <div
                      key={bid}
                      className="p-2.5 rounded-xl border border-slate-200 flex items-center justify-between gap-2 bg-white"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Ban className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#0E1F3D] truncate">
                            {blockedInfo?.name || 'Blocked SchoolStage Member'}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            Messages, calls, online status & friend requests blocked
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onUnblockUser(bid)}
                        className="min-h-[34px] px-3 rounded-lg bg-[#0E1F3D] hover:bg-[#17305C] text-white text-xs font-bold shrink-0"
                      >
                        Unblock
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Extras Section */}
          {onOpenAboutSchoolStage && (
            <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200 space-y-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Extras
              </h4>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAboutSchoolStage();
                }}
                className="w-full min-h-[48px] px-4 rounded-xl bg-white border border-slate-200 hover:border-[#0E1F3D] flex items-center justify-between gap-3 text-left transition-colors"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Info className="w-4 h-4 text-[#D4AF37] shrink-0" />
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-[#0E1F3D]">
                      About SchoolStage
                    </span>
                    <span className="block text-[11px] text-slate-500 truncate">
                      The Flag of the Student · Global network &amp; partner overview
                    </span>
                  </span>
                </span>
                <span className="text-xs font-bold text-[#9A7814] shrink-0">View</span>
              </button>
            </div>
          )}

          {/* Log Out / Switch Account */}
          <div className="pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => {
                onClose();
                onSignOut();
              }}
              className="w-full min-h-[46px] rounded-xl border border-slate-300 hover:border-[#0E1F3D] text-xs font-bold text-[#0E1F3D] flex items-center justify-center gap-1.5"
            >
              <LogOut className="w-4 h-4" />
              <span>Log Out / Switch Account</span>
            </button>
          </div>
        </div>
      </div>
  );

  if (inline) {
    return (
      <>
        <div className="max-w-3xl mx-auto px-3 sm:px-4 pt-4 pb-8" aria-label="Member Profile & Settings">
          {cardContent}
        </div>
        <InstallGuideModal
          isOpen={installGuideOpen}
          onClose={() => setInstallGuideOpen(false)}
          isIOS={pwaInstall.isIOS}
        />
      </>
    );
  }

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-[#0E1F3D]/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-label="User profile card"
      >
        {cardContent}
      </div>
      <InstallGuideModal
        isOpen={installGuideOpen}
        onClose={() => setInstallGuideOpen(false)}
        isIOS={pwaInstall.isIOS}
      />
    </>
  );
};
