import React, { useState } from 'react';
import {
  Camera,
  Clock,
  Eye,
  Flag,
  Globe,
  Heart,
  Lock,
  Plus,
  Share2,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import { uploadMediaToFirebaseStorage } from '../services/firebaseCloud';
import { UiStrings } from '../i18n/translations';
import { StatusUpdate, UserProfile } from '../types';
import { ShowcaseMedia, UserAvatar } from './MediaArtwork';

interface StatusTabProps {
  currentUser: UserProfile;
  directoryUsers: UserProfile[];
  statuses: StatusUpdate[];
  authSessionToken?: string | null;
  t: UiStrings;
  onCreateStatus: (status: Omit<StatusUpdate, 'id' | 'createdAt' | 'likes' | 'shares'>) => void;
  onToggleLikeStatus: (statusId: string) => void;
  onShareStatus: (status: StatusUpdate) => void;
  onDeleteStatus: (statusId: string) => void;
  onMarkSeen: (statusId: string) => void;
  onReportStatus: (status: StatusUpdate) => void;
}

const TEXT_BG_OPTIONS = [
  { label: 'Navy Heritage', color: '#0E1F3D' },
  { label: 'Gold Tribute', color: '#7A5B12' },
  { label: 'Slate Blue', color: '#1E3A5F' },
  { label: 'Forest Green', color: '#14452F' },
];

const PRESET_MEDIA_OPTIONS = [
  { key: 'scene-music', label: 'Choir & Marimba Photo', type: 'photo' as const },
  { key: 'scene-sport', label: 'Athletics Highlight Video', type: 'video' as const },
  { key: 'scene-academics', label: 'Classroom Pride Photo', type: 'photo' as const },
];

export const StatusTab: React.FC<StatusTabProps> = ({
  currentUser,
  directoryUsers,
  statuses,
  authSessionToken,
  t,
  onCreateStatus,
  onToggleLikeStatus,
  onShareStatus,
  onDeleteStatus,
  onMarkSeen,
  onReportStatus,
}) => {
  const [viewingStatus, setViewingStatus] = useState<StatusUpdate | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const [kind, setKind] = useState<'text' | 'photo' | 'video'>('text');
  const [text, setText] = useState('');
  const [visibility, setVisibility] = useState<'Friends only' | 'Public'>('Public');
  const [bgColor, setBgColor] = useState('#0E1F3D');
  const [uploadedMedia, setUploadedMedia] = useState<string>('scene-music');

  const getUser = (ownerId: string) => directoryUsers.find((u) => u.id === ownerId);

  const isUserVisiblyOnline = (other?: UserProfile) => {
    if (!other) return false;
    if (currentUser.hideOnlineStatus || other.hideOnlineStatus) return false;
    return other.isOnline;
  };

  const visibleStatuses = statuses.filter((st) => {
    if (currentUser.blockedUserIds.includes(st.ownerId)) return false;
    if (st.ownerId === currentUser.id) return true;
    if (st.ownerType === 'school') {
      return st.visibility === 'Public' || currentUser.followedSchoolIds.includes(st.ownerId);
    }
    if (st.visibility === 'Friends only') {
      return currentUser.acceptedContactIds.includes(st.ownerId);
    }
    return true;
  });

  const handleOpenStatus = (st: StatusUpdate) => {
    onMarkSeen(st.id);
    setViewingStatus(st);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isVideo = file.type.startsWith('video/');
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result !== 'string') return;
      const rawUrl = reader.result;
      try {
        if (auth.currentUser?.emailVerified) {
          const cloudUrl = await uploadMediaToFirebaseStorage(
            rawUrl,
            file.type || (isVideo ? 'video/mp4' : 'image/jpeg'),
            file.name
          );
          setUploadedMedia(cloudUrl);
          setKind(isVideo ? 'video' : 'photo');
          return;
        }
      } catch {
        // fallback below
      }
      if (authSessionToken) {
        try {
          const res = await fetch('/api/media/upload', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authSessionToken}`,
            },
            body: JSON.stringify({
              dataUrl: rawUrl,
              mimeType: file.type || (isVideo ? 'video/mp4' : 'image/jpeg'),
              fileName: file.name,
            }),
          });
          const data = (await res.json().catch(() => ({}))) as { url?: string };
          if (res.ok && data.url) {
            setUploadedMedia(data.url);
            setKind(isVideo ? 'video' : 'photo');
            return;
          }
        } catch {
          // fallback below
        }
      }
      setUploadedMedia(rawUrl);
      setKind(isVideo ? 'video' : 'photo');
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitStatus = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() && kind === 'text') return;

    onCreateStatus({
      ownerId: currentUser.id,
      ownerType:
        currentUser.accountKind === 'org' && currentUser.organizationType === 'School'
          ? 'school'
          : 'user',
      ownerName: currentUser.name,
      ownerAvatarKey: currentUser.avatarKey,
      schoolName: currentUser.organizationName || currentUser.schoolName,
      kind,
      text: text.trim() || 'Sharing a positive update on SchoolStage!',
      mediaKey: kind === 'photo' || kind === 'video' ? uploadedMedia : undefined,
      bgColor: kind === 'text' ? bgColor : undefined,
      visibility,
      expiresAtLabel: '24h Status · 24h remaining',
      seen: true,
    });

    setText('');
    setCreateOpen(false);
  };

  const activeViewing = viewingStatus
    ? visibleStatuses.find((s) => s.id === viewingStatus.id) || viewingStatus
    : null;
  const activeOwner = activeViewing ? getUser(activeViewing.ownerId) : undefined;

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-4 py-4 sm:py-6 space-y-5">
      {/* Top 24-Hour Status Banner & Create Action */}
      <section className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="relative shrink-0">
            <UserAvatar avatarKey={currentUser.avatarKey} name={currentUser.name} size="lg" />
            {!currentUser.hideOnlineStatus && (
              <span
                className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-white"
                title="Online"
              />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-display text-lg sm:text-xl font-bold text-[#0E1F3D]">
                24-Hour Status Updates
              </h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span>{currentUser.hideOnlineStatus ? 'Hidden' : 'Online'}</span>
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              Post photo, video, or text stories for friends and community members. Active for 24 hours.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="min-h-[46px] px-4 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shrink-0 transition-colors"
        >
          <Plus className="w-4 h-4 text-[#D4AF37]" />
          <span>Add 24h Status</span>
        </button>
      </section>

      {/* Story Rings Bar */}
      <section
        aria-label="Recent 24-hour status rings"
        className="bg-white rounded-3xl border border-slate-200 p-4 shadow-sm"
      >
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Recent Stories ({visibleStatuses.length})
          </h2>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
            <Clock className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>24h Stories</span>
          </span>
        </div>

        <div className="flex items-start gap-3.5 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="flex flex-col items-center shrink-0 w-18 group"
          >
            <div className="relative p-0.5 rounded-full border-2 border-dashed border-[#D4AF37]">
              <UserAvatar avatarKey={currentUser.avatarKey} name={currentUser.name} size="lg" />
              <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-[#0E1F3D] text-[#D4AF37] border-2 border-white flex items-center justify-center shadow">
                <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              </span>
            </div>
            <span className="text-[11px] font-bold text-[#0E1F3D] mt-1.5 truncate w-full text-center">
              {t.myStatus}
            </span>
          </button>

          {visibleStatuses.map((st) => {
            const owner = getUser(st.ownerId);
            const online = isUserVisiblyOnline(owner);

            return (
              <button
                key={st.id}
                type="button"
                onClick={() => handleOpenStatus(st)}
                className="flex flex-col items-center shrink-0 w-18 group"
              >
                <div className="relative">
                  <div
                    className={`p-[2.5px] rounded-full transition-transform group-active:scale-95 ${
                      st.seen
                        ? 'bg-slate-300'
                        : 'bg-gradient-to-tr from-[#D4AF37] via-[#F2D675] to-[#0E1F3D]'
                    }`}
                  >
                    <div className="p-0.5 bg-white rounded-full">
                      <UserAvatar avatarKey={st.ownerAvatarKey} name={st.ownerName} size="lg" />
                    </div>
                  </div>
                  {online && (
                    <span
                      className="absolute bottom-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-white"
                      title="Online"
                    />
                  )}
                </div>
                <span className="text-[11px] font-semibold text-[#0E1F3D] mt-1.5 truncate w-full text-center">
                  {st.ownerName.split(' ')[0]}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Expanded 24-Hour Status Feed Cards */}
      {visibleStatuses.length === 0 ? (
        <section className="bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-3 shadow-sm">
          <Clock className="w-8 h-8 text-[#D4AF37] mx-auto" />
          <h2 className="font-display text-lg font-bold text-[#0E1F3D]">
            No 24-hour status updates yet
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
            Share a photo, video, or text story with your contacts, or connect with friends to view
            their 24-hour updates here.
          </p>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="min-h-[44px] px-5 rounded-2xl bg-[#0E1F3D] text-white text-xs font-bold inline-flex items-center gap-2"
          >
            <Plus className="w-4 h-4 text-[#D4AF37]" />
            <span>Post First 24h Status</span>
          </button>
        </section>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {visibleStatuses.map((st) => {
          const owner = getUser(st.ownerId);
          const online = isUserVisiblyOnline(owner);
          const lastSeenLabel = currentUser.hideOnlineStatus
            ? 'Online status hidden'
            : owner?.hideOnlineStatus
            ? 'Status private'
            : online
            ? 'Online'
            : owner?.lastSeen || 'Last seen recently';

          return (
            <article
              key={st.id}
              className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-sm flex flex-col"
            >
              {/* Card Header with Online Dot & Last Seen */}
              <div className="p-4 flex items-center justify-between gap-2 border-b border-slate-100">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative shrink-0">
                    <UserAvatar avatarKey={st.ownerAvatarKey} name={st.ownerName} size="md" />
                    {online && (
                      <span
                        className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white"
                        title="Online"
                      />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#0E1F3D] truncate">{st.ownerName}</p>
                    <p className="text-[11px] text-slate-500 flex items-center gap-1.5 flex-wrap">
                      <span className={online ? 'text-emerald-700 font-semibold' : ''}>
                        {lastSeenLabel}
                      </span>
                      <span>·</span>
                      <span>{st.createdAt}</span>
                      <span>·</span>
                      <span className="font-semibold text-[#9A7814]">
                        {st.expiresAtLabel || '24h Status'}
                      </span>
                    </p>
                  </div>
                </div>

                {st.ownerId === currentUser.id && (
                  <button
                    type="button"
                    onClick={() => onDeleteStatus(st.id)}
                    className="min-h-[38px] min-w-[38px] rounded-xl text-rose-600 hover:bg-rose-50 flex items-center justify-center shrink-0"
                    aria-label="Delete status"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Status Media or Quote Card */}
              <div
                onClick={() => handleOpenStatus(st)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') handleOpenStatus(st);
                }}
                className="p-4 flex-1 cursor-pointer space-y-3 hover:bg-slate-50/70 transition-colors"
              >
                {(st.kind === 'photo' || st.kind === 'video') && st.mediaKey ? (
                  <ShowcaseMedia
                    mediaKey={st.mediaKey}
                    mediaType={st.kind === 'video' ? 'video' : 'photo'}
                    title={st.ownerName}
                    schoolName={st.schoolName}
                  />
                ) : (
                  <div
                    className="rounded-2xl p-6 min-h-[160px] flex items-center justify-center text-center border border-[#D4AF37]/40"
                    style={{ backgroundColor: st.bgColor || '#0E1F3D' }}
                  >
                    <p className="font-display text-lg text-white font-semibold leading-snug">
                      “{st.text}”
                    </p>
                  </div>
                )}

                {st.kind !== 'text' && (
                  <p className="text-sm text-[#0E1F3D] font-medium leading-relaxed">{st.text}</p>
                )}
              </div>

              {/* Card Footer Actions */}
              <div className="px-4 py-3 bg-[#F8FAFC] border-t border-slate-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onToggleLikeStatus(st.id)}
                    className={`min-h-[38px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                      st.likedByCurrentUser
                        ? 'bg-[#0E1F3D] text-[#D4AF37]'
                        : 'bg-white border border-slate-200 text-[#0E1F3D]'
                    }`}
                  >
                    <Heart
                      className={`w-3.5 h-3.5 ${st.likedByCurrentUser ? 'fill-[#D4AF37]' : ''}`}
                    />
                    <span>
                      {t.like} ({st.likes})
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onShareStatus(st)}
                    className="min-h-[38px] px-3 rounded-xl bg-white border border-slate-200 text-[#0E1F3D] text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Share2 className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>
                      {t.share} ({st.shares})
                    </span>
                  </button>
                </div>

                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                  {st.visibility === 'Friends only' ? (
                    <>
                      <Lock className="w-3 h-3 text-[#9A7814]" />
                      <span>Friends</span>
                    </>
                  ) : (
                    <>
                      <Globe className="w-3 h-3 text-emerald-700" />
                      <span>Public</span>
                    </>
                  )}
                </span>
              </div>
            </article>
          );
        })}
        </section>
      )}

      {/* Full-Screen Story Viewer Modal */}
      {activeViewing && (
        <div
          className="fixed inset-0 z-50 bg-[#0E1F3D]/95 flex items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="View status update"
        >
          <div className="w-full h-full sm:h-auto sm:max-w-md bg-[#0E1F3D] sm:rounded-3xl overflow-hidden flex flex-col border border-[#D4AF37]/40 shadow-2xl">
            <div className="p-4 flex items-center justify-between bg-black/25 text-white">
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative shrink-0">
                  <UserAvatar
                    avatarKey={activeViewing.ownerAvatarKey}
                    name={activeViewing.ownerName}
                    size="md"
                  />
                  {isUserVisiblyOnline(activeOwner) && (
                    <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-[#0E1F3D]" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-sm truncate">{activeViewing.ownerName}</p>
                  <p className="text-[11px] text-slate-300 flex items-center gap-1.5 flex-wrap">
                    <span>
                      {isUserVisiblyOnline(activeOwner)
                        ? 'Online'
                        : activeOwner?.lastSeen || activeViewing.createdAt}
                    </span>
                    <span>·</span>
                    <span className="text-[#D4AF37]">
                      {activeViewing.expiresAtLabel || '24h Status'}
                    </span>
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                {activeViewing.ownerId === currentUser.id && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteStatus(activeViewing.id);
                      setViewingStatus(null);
                    }}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-rose-300 hover:bg-white/10"
                    aria-label="Delete status"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onReportStatus(activeViewing)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-slate-300 hover:bg-white/10"
                  aria-label="Report status"
                >
                  <Flag className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewingStatus(null)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-white hover:bg-white/10"
                  aria-label="Close status"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 flex flex-col justify-center p-5">
              {(activeViewing.kind === 'photo' || activeViewing.kind === 'video') &&
              activeViewing.mediaKey ? (
                <div className="space-y-4">
                  <ShowcaseMedia
                    mediaKey={activeViewing.mediaKey}
                    mediaType={activeViewing.kind === 'video' ? 'video' : 'photo'}
                    title={activeViewing.ownerName}
                    schoolName={activeViewing.schoolName}
                  />
                  <p className="text-white text-base leading-relaxed text-center font-medium">
                    {activeViewing.text}
                  </p>
                </div>
              ) : (
                <div
                  className="rounded-2xl p-8 min-h-[260px] flex items-center justify-center text-center border border-[#D4AF37]/40 shadow-inner"
                  style={{ backgroundColor: activeViewing.bgColor || '#0E1F3D' }}
                >
                  <p className="font-display text-xl sm:text-2xl text-white font-semibold leading-snug">
                    “{activeViewing.text}”
                  </p>
                </div>
              )}
            </div>

            <div className="p-4 bg-black/30 border-t border-white/10 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => onToggleLikeStatus(activeViewing.id)}
                className={`flex-1 min-h-[46px] rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-colors ${
                  activeViewing.likedByCurrentUser
                    ? 'bg-[#D4AF37] text-[#0E1F3D]'
                    : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                <Heart
                  className={`w-4 h-4 ${activeViewing.likedByCurrentUser ? 'fill-[#0E1F3D]' : ''}`}
                />
                <span>
                  {t.like} ({activeViewing.likes})
                </span>
              </button>
              <button
                type="button"
                onClick={() => onShareStatus(activeViewing)}
                className="flex-1 min-h-[46px] rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
              >
                <Share2 className="w-4 h-4 text-[#D4AF37]" />
                <span>
                  {t.share} ({activeViewing.shares})
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create 24-Hour Status Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#0E1F3D]/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Post a 24-hour status update"
        >
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden border border-slate-200 max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 bg-[#0E1F3D] text-white flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-display font-bold text-lg">Post a 24-Hour Status</h3>
                <p className="text-[11px] text-[#D4AF37]">
                  Share photo, video, or text updates with friends
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-white/10"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitStatus} className="p-5 space-y-4 overflow-y-auto">
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setKind('text')}
                  className={`min-h-[42px] rounded-lg text-xs font-bold transition-colors ${
                    kind === 'text' ? 'bg-white text-[#0E1F3D] shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Text Story Card
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setKind(uploadedMedia.startsWith('data:video') ? 'video' : 'photo')
                  }
                  className={`min-h-[42px] rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 ${
                    kind === 'photo' || kind === 'video'
                      ? 'bg-white text-[#0E1F3D] shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  {kind === 'video' ? <Video className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
                  <span>Photo / Video</span>
                </button>
              </div>

              {(kind === 'photo' || kind === 'video') && (
                <div className="space-y-2.5">
                  <label className="block text-xs font-bold text-[#0E1F3D]">
                    Upload Photo or Video (or pick a quick scene)
                  </label>
                  <input
                    type="file"
                    accept="image/*,video/*"
                    onChange={handleFileChange}
                    className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#0E1F3D] file:text-white hover:file:bg-[#1A3563]"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {PRESET_MEDIA_OPTIONS.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => {
                          setUploadedMedia(opt.key);
                          setKind(opt.type);
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border ${
                          uploadedMedia === opt.key
                            ? 'bg-[#0E1F3D] text-[#D4AF37] border-[#0E1F3D]'
                            : 'bg-[#F8FAFC] text-[#0E1F3D] border-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <ShowcaseMedia
                    mediaKey={uploadedMedia}
                    mediaType={kind === 'video' ? 'video' : 'photo'}
                    title="24h Status Preview"
                  />
                </div>
              )}

              {kind === 'text' && (
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-600">Card Colour:</span>
                  {TEXT_BG_OPTIONS.map((opt) => (
                    <button
                      key={opt.color}
                      type="button"
                      onClick={() => setBgColor(opt.color)}
                      className={`w-8 h-8 rounded-full border-2 ${
                        bgColor === opt.color ? 'border-[#D4AF37] scale-110' : 'border-slate-200'
                      }`}
                      style={{ backgroundColor: opt.color }}
                      aria-label={opt.label}
                    />
                  ))}
                </div>
              )}

              <div>
                <label
                  htmlFor="status-tab-text"
                  className="block text-xs font-bold text-[#0E1F3D] mb-1"
                >
                  Caption / Story Message
                </label>
                <textarea
                  id="status-tab-text"
                  rows={3}
                  maxLength={220}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Share a positive moment with friends..."
                  className="w-full p-3 rounded-xl border border-slate-200 focus:border-[#0E1F3D] focus:outline-none text-sm"
                />
              </div>

              <div>
                <span className="block text-xs font-bold text-[#0E1F3D] mb-1.5">
                  Who can view this 24h status?
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setVisibility('Friends only')}
                    className={`min-h-[42px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 ${
                      visibility === 'Friends only'
                        ? 'bg-[#0E1F3D] text-white border-[#0E1F3D]'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    <Users className="w-4 h-4" />
                    <span>Friends only</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibility('Public')}
                    className={`min-h-[42px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 ${
                      visibility === 'Public'
                        ? 'bg-[#0E1F3D] text-white border-[#0E1F3D]'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    <Eye className="w-4 h-4" />
                    <span>Public</span>
                  </button>
                </div>
              </div>

              <button
                type="submit"
                className="w-full min-h-[48px] rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] text-white font-bold text-sm transition-colors"
              >
                Publish 24-Hour Status
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
