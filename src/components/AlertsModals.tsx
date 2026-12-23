import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Bell,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  FileText,
  Flag,
  HeartHandshake,
  Landmark,
  Loader2,
  Megaphone,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Tv,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import {
  AppAlert,
  AuditLogEntry,
  CommunityStats,
  HeadlineNewsCategory,
  HeadlineNewsItem,
  ModerationReport,
  School,
  TalentPost,
  UserProfile,
  VerifiedPartner,
} from '../types';
import { CommunityCounterBadge } from './CommunityCounterBadge';

interface AlertsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  alerts: AppAlert[];
  headlines: HeadlineNewsItem[];
  canPublishHeadline?: boolean;
  onOpenPublishHeadline?: () => void;
  onMarkAllRead: () => void;
  onOpenSchool: (schoolId: string) => void;
  onOpenFriendRequests?: () => void;
  onRespondFriendRequest?: (
    requestId: string,
    decision: 'accepted' | 'declined'
  ) => Promise<void> | void;
}

export const AlertsDrawer: React.FC<AlertsDrawerProps> = ({
  isOpen,
  onClose,
  alerts,
  headlines,
  canPublishHeadline = false,
  onOpenPublishHeadline,
  onMarkAllRead,
  onOpenSchool,
  onOpenFriendRequests,
  onRespondFriendRequest,
}) => {
  const [drawerTab, setDrawerTab] = useState<'headlines' | 'alerts'>('headlines');
  const [categoryFilter, setCategoryFilter] = useState<'All' | HeadlineNewsCategory>('All');
  const [respondingRequestIds, setRespondingRequestIds] = useState<
    Record<string, 'accepted' | 'declined'>
  >({});

  const handleFriendRequestAction = async (
    e: React.MouseEvent,
    requestId: string,
    decision: 'accepted' | 'declined'
  ) => {
    e.stopPropagation();
    if (!onRespondFriendRequest || !requestId || respondingRequestIds[requestId]) return;
    setRespondingRequestIds((prev) => ({ ...prev, [requestId]: decision }));
    try {
      await onRespondFriendRequest(requestId, decision);
    } finally {
      setRespondingRequestIds((prev) => {
        if (!prev[requestId]) return prev;
        const next = { ...prev };
        delete next[requestId];
        return next;
      });
    }
  };

  useEffect(() => {
    if (isOpen && alerts.some((a) => !a.read)) {
      setDrawerTab('alerts');
    }
  }, [isOpen, alerts]);

  if (!isOpen) return null;

  const filteredHeadlines =
    categoryFilter === 'All'
      ? headlines
      : headlines.filter((h) => h.category === categoryFilter);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0E1F3D]/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Headline News and Front Page Alerts"
    >
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden max-h-[88vh] flex flex-col">
        <div className="bg-[#0E1F3D] text-white px-5 py-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Bell className="w-5 h-5 text-[#D4AF37]" />
            <div>
              <h2 className="font-display font-bold text-lg">Headline News &amp; Alerts</h2>
              <p className="text-xs text-[#D4AF37]">
                Celebrities · Govt Depts · SABC · Big Brands · Refusals
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-white/10"
            aria-label="Close alerts"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Drawer Sub-Tabs */}
        <div className="px-4 pt-3 pb-2 bg-[#F8FAFC] border-b border-slate-200 space-y-2.5 shrink-0">
          <div className="grid grid-cols-2 gap-2 p-1 bg-white border border-slate-200 rounded-xl">
            <button
              type="button"
              onClick={() => setDrawerTab('headlines')}
              className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors ${
                drawerTab === 'headlines' ? 'bg-[#0E1F3D] text-white' : 'text-[#0E1F3D]'
              }`}
            >
              Live Headlines ({headlines.length})
            </button>
            <button
              type="button"
              onClick={() => setDrawerTab('alerts')}
              className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors ${
                drawerTab === 'alerts' ? 'bg-[#0E1F3D] text-white' : 'text-[#0E1F3D]'
              }`}
            >
              Notifications ({alerts.filter((a) => !a.read).length} new)
            </button>
          </div>

          {drawerTab === 'headlines' && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {(
                [
                  'All',
                  'Celebrity Visit',
                  'Government Partnership',
                  'SABC & Programs',
                  'Big Brand & Private',
                  'Declined / Refused',
                  'School Activity',
                ] as const
              ).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 border ${
                    categoryFilter === cat
                      ? cat === 'Declined / Refused'
                        ? 'bg-rose-700 text-white border-rose-700'
                        : 'bg-[#D4AF37] text-[#0E1F3D] border-[#D4AF37]'
                      : 'bg-white text-[#0E1F3D] border-slate-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="p-4 space-y-3 overflow-y-auto flex-1">
          {drawerTab === 'headlines' ? (
            filteredHeadlines.length === 0 ? (
              <div className="p-6 text-center space-y-2 rounded-2xl bg-[#F8FAFC] border border-slate-200">
                <Megaphone className="w-6 h-6 text-[#D4AF37] mx-auto" />
                <p className="text-sm font-bold text-[#0E1F3D]">No live headlines published yet</p>
                <p className="text-xs text-slate-600">
                  Real school announcements, celebrity visits, and verified partner updates will appear here as soon as they are posted.
                </p>
              </div>
            ) : (
              filteredHeadlines.map((item) => (
              <article
                key={item.id}
                className={`p-3.5 rounded-2xl border space-y-2 ${
                  item.category === 'Declined / Refused'
                    ? 'border-rose-300 bg-rose-50/50'
                    : 'border-slate-200 bg-[#F8FAFC]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                      item.category === 'Declined / Refused'
                        ? 'bg-rose-700 text-white'
                        : 'bg-[#0E1F3D] text-[#D4AF37]'
                    }`}
                  >
                    {item.category === 'Celebrity Visit' ? (
                      <Star className="w-3 h-3 fill-[#D4AF37]" />
                    ) : item.category === 'Government Partnership' ? (
                      <Landmark className="w-3 h-3" />
                    ) : item.category === 'SABC & Programs' ? (
                      <Tv className="w-3 h-3" />
                    ) : item.category === 'Big Brand & Private' ? (
                      <Briefcase className="w-3 h-3" />
                    ) : item.category === 'Declined / Refused' ? (
                      <Ban className="w-3 h-3" />
                    ) : (
                      <Calendar className="w-3 h-3" />
                    )}
                    <span>{item.category}</span>
                  </span>
                  <span className="text-[10px] font-mono-tabular text-slate-500">
                    {item.createdAt}
                  </span>
                </div>

                <h3 className="font-display font-bold text-sm text-[#0E1F3D] leading-snug">
                  {item.headline}
                </h3>
                {item.details && (
                  <p className="text-xs text-slate-600 leading-relaxed">{item.details}</p>
                )}

                <div className="flex items-center justify-between gap-2 pt-1 flex-wrap text-[11px] text-slate-500">
                  <span>
                    {item.partnerOrGuest ? `${item.partnerOrGuest} · ` : ''}
                    {item.eventDate || item.postedBy}
                  </span>
                  {item.schoolId && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenSchool(item.schoolId!);
                      }}
                      className="font-bold text-[#0E1F3D] underline underline-offset-2"
                    >
                      {item.schoolName || 'Open School'}
                    </button>
                  )}
                </div>
              </article>
              ))
            )
          ) : alerts.length === 0 ? (
            <div className="p-6 text-center space-y-2 rounded-2xl bg-[#F8FAFC] border border-slate-200">
              <Bell className="w-6 h-6 text-[#D4AF37] mx-auto" />
              <p className="text-sm font-bold text-[#0E1F3D]">No notifications yet</p>
              <p className="text-xs text-slate-600">
                You will be notified here about followed Official Pages, safety updates, and community news.
              </p>
            </div>
          ) : (
            alerts.map((al) => {
              const isRefusalAlert =
                al.title.includes('REFUSED') || al.title.includes('DECLINED');
              const isFriendRequestAlert =
                al.kind === 'invite' ||
                al.title.toLowerCase().includes('sent a friend request');
              const respondingDecision = al.requestId
                ? respondingRequestIds[al.requestId]
                : undefined;

              const handleCardActivate = () => {
                if (!isFriendRequestAlert) return;
                onClose();
                onOpenFriendRequests?.();
              };

              return (
                <div
                  key={al.id}
                  role={isFriendRequestAlert ? 'button' : undefined}
                  tabIndex={isFriendRequestAlert ? 0 : undefined}
                  onClick={isFriendRequestAlert ? handleCardActivate : undefined}
                  onKeyDown={
                    isFriendRequestAlert
                      ? (e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleCardActivate();
                          }
                        }
                      : undefined
                  }
                  className={`relative z-10 p-3.5 rounded-2xl border space-y-2 transition-colors ${
                    isFriendRequestAlert
                      ? 'cursor-pointer touch-manipulation active:scale-[0.99] hover:border-[#0E1F3D]/50 hover:bg-amber-50/40'
                      : ''
                  } ${
                    isRefusalAlert
                      ? 'bg-rose-50/70 border-rose-300'
                      : al.read
                      ? 'bg-white border-slate-200'
                      : 'bg-[#F8FAFC] border-[#D4AF37]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[11px] font-bold uppercase tracking-wider flex items-center gap-1 ${
                        isRefusalAlert ? 'text-rose-800' : 'text-[#9A7814]'
                      }`}
                    >
                      {isRefusalAlert ? (
                        <Ban className="w-3.5 h-3.5 shrink-0" />
                      ) : al.kind === 'invite' ? (
                        <HeartHandshake className="w-3.5 h-3.5 shrink-0" />
                      ) : al.kind === 'headline' ? (
                        <Megaphone className="w-3.5 h-3.5 shrink-0" />
                      ) : al.kind === 'frontpage' ? (
                        <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>{al.title}</span>
                    </span>
                    <span className="text-[10px] text-slate-400 shrink-0">{al.timestamp}</span>
                  </div>
                  <p className="text-sm text-[#0E1F3D] leading-snug">{al.body}</p>

                  {isFriendRequestAlert && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 relative z-20">
                      {al.requestId && onRespondFriendRequest ? (
                        <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                          <button
                            type="button"
                            disabled={Boolean(respondingDecision)}
                            onClick={(e) =>
                              void handleFriendRequestAction(e, al.requestId!, 'accepted')
                            }
                            className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] disabled:opacity-60 text-[#D4AF37] text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap touch-manipulation cursor-pointer active:scale-95 transition-transform"
                          >
                            {respondingDecision === 'accepted' ? (
                              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                            ) : (
                              <UserCheck className="w-4 h-4 shrink-0" />
                            )}
                            <span>
                              {respondingDecision === 'accepted' ? 'Accepting...' : 'Accept'}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(respondingDecision)}
                            onClick={(e) =>
                              void handleFriendRequestAction(e, al.requestId!, 'declined')
                            }
                            className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-60 border border-slate-200 text-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap touch-manipulation cursor-pointer active:scale-95 transition-transform"
                          >
                            {respondingDecision === 'declined' ? (
                              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                            ) : (
                              <X className="w-4 h-4 shrink-0" />
                            )}
                            <span>
                              {respondingDecision === 'declined' ? 'Declining...' : 'Decline'}
                            </span>
                          </button>
                        </div>
                      ) : null}
                      <span className="text-[11px] font-bold text-[#0E1F3D] underline underline-offset-2 whitespace-nowrap">
                        View in Find Friends →
                      </span>
                    </div>
                  )}

                  {al.schoolId && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onClose();
                        onOpenSchool(al.schoolId!);
                      }}
                      className="text-xs font-bold text-[#0E1F3D] underline underline-offset-2 pt-1 relative z-20 touch-manipulation"
                    >
                      Open School Page
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="p-4 border-t border-slate-200 flex items-center gap-2 shrink-0">
          {canPublishHeadline && onOpenPublishHeadline && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPublishHeadline();
              }}
              className="flex-1 min-h-[44px] rounded-xl bg-[#D4AF37] text-[#0E1F3D] text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Megaphone className="w-4 h-4" />
              <span>Post Live Headline</span>
            </button>
          )}
          <button
            type="button"
            onClick={onMarkAllRead}
            className="flex-1 min-h-[44px] rounded-xl bg-[#0E1F3D] text-white text-xs font-bold"
          >
            Mark All Alerts Read
          </button>
        </div>
      </div>
    </div>
  );
};

interface ModerationModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserProfile;
  communityStats: CommunityStats;
  schools: School[];
  verifiedPartners: VerifiedPartner[];
  directoryUsers: UserProfile[];
  auditLog: AuditLogEntry[];
  flaggedPosts: TalentPost[];
  reports: ModerationReport[];
  onApproveOriginalPost: (postId: string) => void;
  onRejectPost: (postId: string) => void;
  onResolveReport: (reportId: string, resolution: 'Approved Original' | 'Removed / Resolved') => void;
  onApprovePartner: (partnerId: string) => void;
  onRemovePartnerPage: (partnerId: string) => void;
  onToggleSuspendUser: (userId: string) => void;
  onApproveSchool: (schoolId: string) => void;
}

export const ModerationModal: React.FC<ModerationModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  communityStats,
  schools,
  verifiedPartners,
  directoryUsers,
  auditLog,
  flaggedPosts,
  reports,
  onApproveOriginalPost,
  onRejectPost,
  onResolveReport,
  onApprovePartner,
  onRemovePartnerPage,
  onToggleSuspendUser,
  onApproveSchool,
}) => {
  const [adminTab, setAdminTab] = useState<'reports' | 'partners' | 'counter' | 'audit'>('reports');

  if (!isOpen) return null;

  const isPlatformAdmin = currentUser.role === 'Platform Moderator';
  const pendingSchools = schools.filter((s) => !s.isVerified);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0E1F3D]/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Platform Admin and Safety Control Center"
    >
      <div className="w-full sm:max-w-2xl bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="bg-[#0E1F3D] text-white px-5 py-4 flex items-center justify-between shrink-0">
          <div>
            <h2 className="font-display font-bold text-lg">
              Platform Admin &amp; Safety Control Center
            </h2>
            <p className="text-xs text-[#D4AF37]">
              Official Admin: {communityStats.founderEmail} · {communityStats.officialDomain}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Admin Control Tabs */}
        <div className="px-4 py-2.5 bg-[#F8FAFC] border-b border-slate-200 grid grid-cols-4 gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setAdminTab('reports')}
            className={`min-h-[38px] px-2 rounded-xl text-[11px] sm:text-xs font-bold ${
              adminTab === 'reports' ? 'bg-[#0E1F3D] text-[#D4AF37]' : 'bg-white border border-slate-200 text-[#0E1F3D]'
            }`}
          >
            Reports ({flaggedPosts.length + reports.filter((r) => r.status === 'Pending Review').length})
          </button>
          <button
            type="button"
            onClick={() => setAdminTab('partners')}
            className={`min-h-[38px] px-2 rounded-xl text-[11px] sm:text-xs font-bold ${
              adminTab === 'partners' ? 'bg-[#0E1F3D] text-[#D4AF37]' : 'bg-white border border-slate-200 text-[#0E1F3D]'
            }`}
          >
            Partners &amp; Users
          </button>
          <button
            type="button"
            onClick={() => setAdminTab('counter')}
            className={`min-h-[38px] px-2 rounded-xl text-[11px] sm:text-xs font-bold ${
              adminTab === 'counter' ? 'bg-[#0E1F3D] text-[#D4AF37]' : 'bg-white border border-slate-200 text-[#0E1F3D]'
            }`}
          >
            Counter &amp; Badges
          </button>
          <button
            type="button"
            onClick={() => setAdminTab('audit')}
            className={`min-h-[38px] px-2 rounded-xl text-[11px] sm:text-xs font-bold ${
              adminTab === 'audit' ? 'bg-[#0E1F3D] text-[#D4AF37]' : 'bg-white border border-slate-200 text-[#0E1F3D]'
            }`}
          >
            Audit Log ({auditLog.length})
          </button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto flex-1">
          {adminTab === 'reports' && (
            <>
              {/* Flagged Media Uploads */}
              <section className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Flagged Media Pending Admin Review ({flaggedPosts.length})
                </h3>
                {flaggedPosts.length === 0 ? (
                  <p className="text-xs text-slate-500 bg-[#F8FAFC] p-3 rounded-xl">
                    No suspicious or edited uploads waiting in the queue.
                  </p>
                ) : (
                  flaggedPosts.map((post) => (
                    <div
                      key={post.id}
                      className="p-3.5 rounded-2xl border border-amber-300 bg-amber-50/70 space-y-2.5"
                    >
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                        <div>
                          <p className="text-sm font-bold text-[#0E1F3D]">{post.title}</p>
                          <p className="text-xs text-slate-700">
                            By {post.authorName} · {post.schoolName}
                          </p>
                          <p className="text-xs text-amber-900 mt-1">{post.flagReason}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onApproveOriginalPost(post.id)}
                          className="flex-1 min-h-[38px] rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Verify Original</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onRejectPost(post.id)}
                          className="flex-1 min-h-[38px] rounded-xl bg-rose-600 text-white text-xs font-bold flex items-center justify-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove Fake/Edited</span>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </section>

              {/* Community, Invitation & POPIA Reports */}
              <section className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Reported Invitations, Profiles &amp; POPIA Alerts ({reports.length})
                </h3>
                {reports.map((rep) => (
                  <div
                    key={rep.id}
                    className="p-3.5 rounded-2xl border border-slate-200 bg-white space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0E1F3D]">
                        [{rep.targetType.toUpperCase()}] {rep.targetTitle}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded shrink-0 ${
                          rep.status === 'Pending Review'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-emerald-100 text-emerald-900'
                        }`}
                      >
                        {rep.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">{rep.reason}</p>
                    <p className="text-[11px] text-slate-400">
                      Reported by {rep.reportedBy} · {rep.createdAt}
                    </p>
                    {rep.status === 'Pending Review' && (
                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onResolveReport(rep.id, 'Approved Original')}
                          className="min-h-[36px] px-3 rounded-lg bg-[#0E1F3D] text-white text-xs font-bold"
                        >
                          Approve / Mark Safe
                        </button>
                        <button
                          type="button"
                          onClick={() => onResolveReport(rep.id, 'Removed / Resolved')}
                          className="min-h-[36px] px-3 rounded-lg bg-rose-50 text-rose-700 text-xs font-bold"
                        >
                          Remove &amp; Enforce
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </section>
            </>
          )}

          {adminTab === 'partners' && (
            <div className="space-y-5">
              {!isPlatformAdmin && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-900">
                  Viewing as {currentUser.role}. Switch to <strong>Platform Moderator</strong> role in the top bar for full Platform Admin partner approval &amp; account suspension controls.
                </div>
              )}

              <section className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-[#0E1F3D]" />
                  <span>Approve Verified Partners &amp; Remove Impersonated Pages ({verifiedPartners.length})</span>
                </h3>
                <div className="space-y-2">
                  {verifiedPartners.map((partner) => (
                    <div
                      key={partner.id}
                      className="p-3 rounded-2xl border border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="text-xs font-bold text-[#0E1F3D]">{partner.name}</p>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                              partner.approvalStatus === 'Approved'
                                ? 'bg-emerald-100 text-emerald-900'
                                : partner.approvalStatus === 'Pending Approval'
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-rose-100 text-rose-900'
                            }`}
                          >
                            {partner.approvalStatus}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">{partner.category}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {partner.approvalStatus !== 'Approved' && (
                          <button
                            type="button"
                            onClick={() => onApprovePartner(partner.id)}
                            className="min-h-[34px] px-3 rounded-lg bg-emerald-600 text-white text-xs font-bold"
                          >
                            Approve Partner
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onRemovePartnerPage(partner.id)}
                          className="min-h-[34px] px-3 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold"
                        >
                          Remove Fake/Page
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <UserX className="w-4 h-4 text-rose-700" />
                  <span>Suspend Scam or Impersonation Accounts</span>
                </h3>
                <div className="space-y-2">
                  {directoryUsers
                    .filter((u) => u.id !== currentUser.id)
                    .map((u) => (
                      <div
                        key={u.id}
                        className="p-3 rounded-2xl border border-slate-200 bg-[#F8FAFC] flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#0E1F3D] truncate">
                            {u.name} {u.suspended ? '· [SUSPENDED]' : ''}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {u.role} · {u.phone}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onToggleSuspendUser(u.id)}
                          className={`min-h-[34px] px-3 rounded-lg text-xs font-bold shrink-0 ${
                            u.suspended
                              ? 'bg-emerald-600 text-white'
                              : 'bg-rose-700 text-white'
                          }`}
                        >
                          {u.suspended ? 'Reinstate' : 'Suspend Account'}
                        </button>
                      </div>
                    ))}
                </div>
              </section>
            </div>
          )}

          {adminTab === 'counter' && (
            <div className="space-y-4">
              <CommunityCounterBadge stats={communityStats} />

              <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200 space-y-2">
                <p className="text-xs font-bold text-[#0E1F3D]">
                  Verification Badges &amp; Official Domain Authority
                </p>
                <p className="text-xs text-slate-600">
                  Founder/Admin Account: <strong>{communityStats.founderEmail}</strong> · Official Domain:{' '}
                  <strong>{communityStats.officialDomain}</strong>
                </p>
                <p className="text-xs text-slate-600">
                  Only schools passing EMIS + Principal + On-Campus Location QR Verification receive Gold “Verified School” and “Location Verified” badges.
                </p>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Pending School Verifications ({pendingSchools.length})
                </h3>
                {pendingSchools.length === 0 ? (
                  <p className="text-xs text-slate-500 bg-[#F8FAFC] p-3 rounded-xl">
                    All submitted schools with Campus QR verification are currently approved.
                  </p>
                ) : (
                  pendingSchools.map((s) => (
                    <div
                      key={s.id}
                      className="p-3 rounded-2xl border border-amber-300 bg-amber-50 flex items-center justify-between gap-2"
                    >
                      <div>
                        <p className="text-xs font-bold text-[#0E1F3D]">{s.name}</p>
                        <p className="text-[11px] text-slate-600">
                          {s.emisNumber} · {s.qrVerified ? 'Location QR Verified ✓' : 'Awaiting QR'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onApproveSchool(s.id)}
                        className="min-h-[36px] px-3 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                      >
                        Grant Gold Verified Badge
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {adminTab === 'audit' && (
            <section className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-[#0E1F3D]" />
                <span>Immutable SchoolStage Audit Log ({auditLog.length})</span>
              </h3>
              <div className="space-y-2">
                {auditLog.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-3 rounded-2xl border border-slate-200 bg-[#F8FAFC] space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[#0E1F3D] uppercase tracking-wider">
                        {entry.action}
                      </span>
                      <span className="text-[10px] text-slate-500 font-mono-tabular">
                        {entry.timestamp}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-[#9A7814]">{entry.target}</p>
                    <p className="text-[11px] text-slate-600">
                      Actor: {entry.actorName} ({entry.actorRole})
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};

interface ReportModalProps {
  target: {
    targetType: 'post' | 'chat' | 'group' | 'profile' | 'media' | 'invitation';
    targetId: string;
    targetTitle: string;
  } | null;
  onClose: () => void;
  onSubmitReport: (reason: string) => void;
}

export const ReportModal: React.FC<ReportModalProps> = ({ target, onClose, onSubmitReport }) => {
  const [reason, setReason] = useState('Suspicious / edited media or misleading information');
  if (!target) return null;

  const REASONS = [
    'Suspicious / edited media or misleading information',
    'POPIA child safety or unverified adult concern',
    'Negative, bullying, or disrespectful content',
    'Impersonating a school, partner, or learner',
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0E1F3D]/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Report content"
    >
      <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl">
        <div className="bg-[#0E1F3D] text-white px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Flag className="w-4 h-4 text-[#D4AF37]" />
            <h3 className="font-display font-bold text-lg">Report for Safety Review</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <p className="text-xs text-slate-600">
            Reporting: <strong className="text-[#0E1F3D]">{target.targetTitle}</strong>
          </p>
          <div className="space-y-2">
            {REASONS.map((r) => (
              <label
                key={r}
                className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer text-xs font-semibold ${
                  reason === r ? 'border-[#0E1F3D] bg-[#0E1F3D]/5 text-[#0E1F3D]' : 'border-slate-200 text-slate-700'
                }`}
              >
                <input
                  type="radio"
                  name="report-reason"
                  checked={reason === r}
                  onChange={() => setReason(r)}
                  className="accent-[#0E1F3D]"
                />
                <span>{r}</span>
              </label>
            ))}
          </div>
          <button
            type="button"
            onClick={() => onSubmitReport(reason)}
            className="w-full min-h-[48px] rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-bold text-sm"
          >
            Submit to SchoolStage Safety Team
          </button>
        </div>
      </div>
    </div>
  );
};
