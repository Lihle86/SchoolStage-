import React, { useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  GraduationCap,
  MapPin,
  Search,
  Send,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { OfficialPage } from '../types';
import { createCloudOutreachApplication } from '../services/firebaseCloud';

const OPPORTUNITY_TYPES = [
  'Learnership',
  'Internship',
  'Bursary',
  'Graduate Hiring',
  'Sports & Tournament Sponsorship',
  'Equipment & Startup Grant',
  'Career Talk / Workshop',
];

function getDefaultDates() {
  const start = new Date();
  start.setDate(start.getDate() + 14);
  const end = new Date();
  end.setMonth(end.getMonth() + 6);
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { start: fmt(start), end: fmt(end) };
}

interface SendOpportunityModalProps {
  isOpen: boolean;
  onClose: () => void;
  schools?: OfficialPage[];
  preselectedSchoolId?: string | null;
  cloudConnected?: boolean;
  onSubmitted?: (schoolIds: string[]) => void;
  onToast?: (msg: string) => void;
}

export const SendOpportunityModal: React.FC<SendOpportunityModalProps> = ({
  isOpen,
  onClose,
  schools,
  preselectedSchoolId,
  cloudConnected = false,
  onSubmitted,
  onToast,
}) => {
  const defaults = useMemo(() => getDefaultDates(), []);
  const [loadedSchools, setLoadedSchools] = useState<OfficialPage[]>([]);
  const [loadingSchools, setLoadingSchools] = useState(false);
  const [schoolSearch, setSchoolSearch] = useState('');
  const [selectedSchoolIds, setSelectedSchoolIds] = useState<string[]>([]);

  const [companyName, setCompanyName] = useState('');
  const [industryType, setIndustryType] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [contactEmailOrPhone, setContactEmailOrPhone] = useState('');
  const [opportunityType, setOpportunityType] = useState(OPPORTUNITY_TYPES[0]);
  const [targetGrades, setTargetGrades] = useState('Grades 10–12');
  const [learnerSpots, setLearnerSpots] = useState('15');
  const [startDate, setStartDate] = useState(defaults.start);
  const [endDate, setEndDate] = useState(defaults.end);
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [deliveredSchools, setDeliveredSchools] = useState<string[] | null>(null);

  const effectiveSchools = useMemo(() => {
    const base = schools && schools.length > 0 ? schools : loadedSchools;
    return base.filter((p) => p.pageType !== 'company');
  }, [schools, loadedSchools]);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setDeliveredSchools(null);
    if (preselectedSchoolId) {
      setSelectedSchoolIds([preselectedSchoolId]);
    }
    if (!schools || schools.length === 0) {
      setLoadingSchools(true);
      fetch('/api/pages')
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { pages?: OfficialPage[] } | null) => {
          if (data?.pages) {
            setLoadedSchools(data.pages.filter((p) => p.pageType !== 'company'));
          }
        })
        .catch(() => {})
        .finally(() => setLoadingSchools(false));
    }
  }, [isOpen, preselectedSchoolId, schools]);

  const filteredSchools = useMemo(() => {
    const q = schoolSearch.trim().toLowerCase();
    if (!q) return effectiveSchools;
    return effectiveSchools.filter((s) =>
      [s.name, s.institutionCategory, s.provinceCity, s.location, s.country]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [effectiveSchools, schoolSearch]);

  if (!isOpen) return null;

  const toggleSchool = (id: string) => {
    setSelectedSchoolIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (selectedSchoolIds.length === 0) {
      setErrorMsg('Please select at least one school to receive this opportunity.');
      return;
    }
    if (!companyName.trim() || !contactPerson.trim() || !contactEmailOrPhone.trim()) {
      setErrorMsg('Please fill in your Company Name, Contact Person, and Email/Phone.');
      return;
    }
    const spotsNum = Math.max(1, Math.min(10000, Math.trunc(Number(learnerSpots) || 1)));
    if (startDate && endDate && endDate < startDate) {
      setErrorMsg('End Date must be on or after the Start Date.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/schools/opportunity-offer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          schoolIds: selectedSchoolIds,
          companyName: companyName.trim(),
          industryType: industryType.trim() || 'Corporate Partner',
          contactPerson: contactPerson.trim(),
          contactEmailOrPhone: contactEmailOrPhone.trim(),
          opportunityType,
          targetGrades: targetGrades.trim() || 'All Grades',
          learnerSpots: spotsNum,
          startDate,
          endDate,
          notes: notes.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        created?: Array<{ id: string; schoolId: string; schoolName: string }>;
      };

      if (!res.ok) {
        setErrorMsg(data.error || 'Could not send opportunity to the selected schools.');
        return;
      }

      if (cloudConnected) {
        await Promise.all(
          selectedSchoolIds.map((sid) => {
            const sch = effectiveSchools.find((item) => item.id === sid);
            const matchedId = data.created?.find((c) => c.schoolId === sid)?.id;
            return createCloudOutreachApplication({
              id: matchedId,
              schoolId: sid,
              schoolName: sch?.name || 'Verified School',
              companyName: companyName.trim(),
              industryType: industryType.trim() || 'Corporate Partner',
              contactPerson: contactPerson.trim(),
              contactEmailOrPhone: contactEmailOrPhone.trim(),
              opportunityType,
              targetGrades: targetGrades.trim() || 'All Grades',
              learnerSpots: spotsNum,
              startDate,
              endDate,
              notes: notes.trim(),
              status: 'Pending Response',
              source: 'company_offer',
            }).catch(() => null);
          })
        );
      }

      const schoolNames = selectedSchoolIds.map(
        (id) => effectiveSchools.find((s) => s.id === id)?.name || id
      );
      setDeliveredSchools(schoolNames);
      onSubmitted?.(selectedSchoolIds);
      onToast?.(`Opportunity sent privately to ${schoolNames.length} school coordinator inbox(es).`);
    } catch {
      setErrorMsg('Network error sending opportunity. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const resetAndClose = () => {
    setDeliveredSchools(null);
    setErrorMsg(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0E1F3D]/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Companies: Contact Schools With an Opportunity"
    >
      <div className="w-full sm:max-w-2xl bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl max-h-[92vh] overflow-y-auto flex flex-col">
        <div className="sticky top-0 z-10 bg-[#0E1F3D] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#D4AF37]">
              Direct School Outreach · No Company Account Needed
            </p>
            <h2 className="font-display font-bold text-lg text-white truncate">
              Companies: Contact Schools With an Opportunity
            </h2>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            className="min-w-[44px] min-h-[44px] rounded-full hover:bg-white/10 flex items-center justify-center text-white shrink-0"
            aria-label="Close opportunity form"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {deliveredSchools ? (
          <div className="p-6 space-y-5">
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5 space-y-3">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h3 className="font-display text-lg font-bold text-emerald-950">
                    Opportunity Delivered to School Coordinators
                  </h3>
                  <p className="text-xs sm:text-sm text-emerald-900 leading-relaxed">
                    Your <strong>{opportunityType}</strong> offer from{' '}
                    <strong>{companyName}</strong> ({learnerSpots} spots · Valid{' '}
                    {startDate} to {endDate}) has been sent directly to the private coordinator inbox
                    of:
                  </p>
                </div>
              </div>
              <ul className="pl-9 space-y-1 text-xs font-bold text-[#0E1F3D]">
                {deliveredSchools.map((name) => (
                  <li key={name} className="flex items-center gap-1.5">
                    <GraduationCap className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                    <span>{name}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200 p-4 text-xs text-slate-700 flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#0E1F3D] shrink-0 mt-0.5" />
              <span>
                No public company page or profile was created. Once a school coordinator reviews and
                approves your offer, it publishes on their school page as an official time-bound
                partnership card until <strong>{endDate}</strong>.
              </span>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDeliveredSchools(null);
                  setCompanyName('');
                  setIndustryType('');
                  setContactPerson('');
                  setContactEmailOrPhone('');
                  setNotes('');
                }}
                className="min-h-[44px] px-4 rounded-xl border border-slate-300 text-xs font-bold text-[#0E1F3D]"
              >
                Send Another Opportunity
              </button>
              <button
                type="button"
                onClick={resetAndClose}
                className="min-h-[44px] px-5 rounded-xl bg-[#0E1F3D] text-[#D4AF37] text-xs font-bold"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <div className="rounded-2xl bg-[#F8FAFC] border border-[#D4AF37]/50 p-3.5 flex items-start gap-2.5 text-xs text-[#0E1F3D]">
              <Briefcase className="w-4 h-4 text-[#9A7814] shrink-0 mt-0.5" />
              <span>
                Send a bursary, learnership, internship, equipment grant, or sports sponsorship offer
                straight to verified school coordinators. Companies never clutter SchoolStage with
                public profiles—schools review, approve, and publish active deals until their End
                Date.
              </span>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-2xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-900"
              >
                {errorMsg}
              </div>
            )}

            {/* Target School Selection */}
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-[#0E1F3D]">
                  1. Select Target School(s) * ({selectedSchoolIds.length} selected)
                </label>
                {selectedSchoolIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedSchoolIds([])}
                    className="text-[11px] font-bold text-slate-600 hover:text-[#0E1F3D] underline"
                  >
                    Clear Selection
                  </button>
                )}
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={schoolSearch}
                  onChange={(e) => setSchoolSearch(e.target.value)}
                  placeholder="Filter schools by name, Primary/High/TVET/University, or city..."
                  className="w-full min-h-[40px] pl-8 pr-3 rounded-xl border border-slate-200 text-xs focus:border-[#0E1F3D] focus:outline-none"
                />
              </div>

              <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                {loadingSchools ? (
                  <p className="text-xs text-slate-500 py-3 text-center">Loading verified schools…</p>
                ) : filteredSchools.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3 text-center">
                    No matching schools found.
                  </p>
                ) : (
                  filteredSchools.map((sch) => {
                    const checked = selectedSchoolIds.includes(sch.id);
                    return (
                      <button
                        key={sch.id}
                        type="button"
                        onClick={() => toggleSchool(sch.id)}
                        className={`w-full min-h-[44px] px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
                          checked
                            ? 'bg-[#0E1F3D] text-white border-[#0E1F3D]'
                            : 'bg-[#F8FAFC] hover:bg-slate-100 text-[#0E1F3D] border-slate-200'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">{sch.name}</p>
                          <p
                            className={`text-[11px] truncate flex items-center gap-1 ${
                              checked ? 'text-slate-200' : 'text-slate-500'
                            }`}
                          >
                            <span>{sch.institutionCategory || 'High School'}</span>
                            <span>·</span>
                            <MapPin className="w-3 h-3 shrink-0" />
                            <span>
                              {sch.provinceCity || sch.location}
                              {sch.country ? `, ${sch.country}` : ''}
                            </span>
                          </p>
                        </div>
                        <span
                          className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 border ${
                            checked
                              ? 'bg-[#D4AF37] border-[#D4AF37] text-[#0E1F3D]'
                              : 'bg-white border-slate-300'
                          }`}
                        >
                          {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Company Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  Company Name *
                </label>
                <div className="relative">
                  <Building2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="e.g. Mzansi Tech Systems"
                    className="w-full min-h-[44px] pl-8 pr-3 rounded-xl border border-slate-200 text-xs sm:text-sm focus:border-[#0E1F3D] focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  Industry / Sector *
                </label>
                <input
                  type="text"
                  required
                  value={industryType}
                  onChange={(e) => setIndustryType(e.target.value)}
                  placeholder="e.g. Software, Construction, Beverage, Finance"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-xs sm:text-sm focus:border-[#0E1F3D] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  Contact Person *
                </label>
                <input
                  type="text"
                  required
                  value={contactPerson}
                  onChange={(e) => setContactPerson(e.target.value)}
                  placeholder="Full name & role"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-xs sm:text-sm focus:border-[#0E1F3D] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  Contact Email or Phone *
                </label>
                <input
                  type="text"
                  required
                  value={contactEmailOrPhone}
                  onChange={(e) => setContactEmailOrPhone(e.target.value)}
                  placeholder="careers@company.co.za or +27..."
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-xs sm:text-sm focus:border-[#0E1F3D] focus:outline-none"
                />
              </div>
            </div>

            {/* Opportunity Details */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  Opportunity Type *
                </label>
                <select
                  value={opportunityType}
                  onChange={(e) => setOpportunityType(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#0E1F3D] focus:border-[#0E1F3D] focus:outline-none"
                >
                  {OPPORTUNITY_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  Target Grades / Level *
                </label>
                <input
                  type="text"
                  required
                  value={targetGrades}
                  onChange={(e) => setTargetGrades(e.target.value)}
                  placeholder="e.g. Grades 11–12"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-xs sm:text-sm focus:border-[#0E1F3D] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  Learner Spots *
                </label>
                <div className="relative">
                  <Users className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    required
                    value={learnerSpots}
                    onChange={(e) => setLearnerSpots(e.target.value)}
                    className="w-full min-h-[44px] pl-8 pr-3 rounded-xl border border-slate-200 text-xs sm:text-sm font-mono-tabular focus:border-[#0E1F3D] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  Proposed Start Date *
                </label>
                <div className="relative">
                  <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full min-h-[44px] pl-8 pr-3 rounded-xl border border-slate-200 text-xs sm:text-sm focus:border-[#0E1F3D] focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                  Valid Until (End Date) *
                </label>
                <div className="relative">
                  <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="date"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full min-h-[44px] pl-8 pr-3 rounded-xl border border-slate-200 text-xs sm:text-sm focus:border-[#0E1F3D] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0E1F3D] mb-1">
                Opportunity Details &amp; Requirements
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Describe stipends, subject requirements, tournament kits, or mentor schedules..."
                className="w-full p-3 rounded-xl border border-slate-200 text-xs sm:text-sm focus:border-[#0E1F3D] focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={resetAndClose}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-xs font-bold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] px-5 rounded-xl bg-[#0E1F3D] hover:bg-[#17305C] text-[#D4AF37] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submitting ? 'Sending to School(s)…' : 'Send Opportunity to School Inbox'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
