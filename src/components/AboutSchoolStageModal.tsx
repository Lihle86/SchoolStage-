import React from 'react';
import { ArrowRight, Building2, Mail, ShieldCheck, X } from 'lucide-react';
import { CircularTalentEmblem } from './MissionPillarsShowcase';

interface AboutSchoolStageModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRequestProposal?: () => void;
}

const PREFILLED_PROPOSAL_MAILTO =
  'mailto:dudalihle9@gmail.com?subject=' +
  encodeURIComponent('Request Full Partnership Proposal — SchoolStage (schoolstages.org)') +
  '&body=' +
  encodeURIComponent(
    'Hello SchoolStage Partnership Desk,\n\nWe would like to request the full SchoolStage Partnership Proposal.\n\nOrganization / Brand Name:\nContact Person:\nPhone / WhatsApp:\nCountry / City:\nAreas of Interest (Weekend Student Jobs, Sports Scouting, Media & Campaigns, College/University Projects):\n\nThank you.'
  );

export const AboutSchoolStageModal: React.FC<AboutSchoolStageModalProps> = ({
  isOpen,
  onClose,
  onRequestProposal,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0E1F3D]/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-schoolstage-title"
    >
      <div className="w-full sm:max-w-2xl bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl max-h-[92vh] overflow-y-auto">
        {/* Sticky Brand Header */}
        <div className="sticky top-0 z-10 bg-[#0E1F3D] text-white px-5 py-4 border-b border-[#D4AF37]/40 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <CircularTalentEmblem sizeClass="w-12 h-12 shrink-0" className="border" />
            <div className="min-w-0">
              <h2
                id="about-schoolstage-title"
                className="font-display font-bold text-lg sm:text-xl text-white leading-tight truncate"
              >
                SchoolStage
              </h2>
              <p className="text-xs font-bold tracking-wider uppercase text-[#D4AF37] truncate">
                The Flag of the Student
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close About SchoolStage"
            className="min-w-[44px] min-h-[44px] rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Public Overview Body */}
        <div className="p-5 sm:p-6 space-y-5 text-sm text-[#0E1F3D] leading-relaxed">
          <section className="space-y-2">
            <h3 className="font-display font-bold text-base sm:text-lg text-[#0E1F3D]">
              About SchoolStage (schoolstages.org):
            </h3>
            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
              SchoolStage is an education-to-opportunity digital network built to raise The Flag of
              the Student. We connect Primary Schools, Secondary/High Schools, Special Needs
              Schools, Technical/Vocational Colleges, and Universities directly with corporate
              brands, retailers, sports scouts, broadcasters, and community partners—completely
              removing costly recruitment middlemen.
            </p>
          </section>

          <section className="rounded-2xl bg-[#F8FAFC] border border-slate-200 p-4 sm:p-5 space-y-3">
            <h4 className="font-display font-bold text-sm sm:text-base text-[#0E1F3D]">
              How SchoolStage Empowers Communities Worldwide:
            </h4>
            <ul className="space-y-2.5 text-xs sm:text-sm text-slate-700 leading-relaxed">
              <li>
                • <strong className="text-[#0E1F3D]">Direct Student &amp; Graduate Opportunities:</strong>{' '}
                Connects senior secondary students, college/university departments, and alumni
                directly to weekend retail shifts, brand promotions, and technical projects while
                keeping learners motivated in school and off the streets.
              </li>
              <li>
                • <strong className="text-[#0E1F3D]">Television, Adverts &amp; Educational Media:</strong>{' '}
                Gives verified learners—including rural and Special Needs students—safe,
                parent-approved opportunities to appear in commercial adverts, youth TV programs,
                and school textbooks.
              </li>
              <li>
                • <strong className="text-[#0E1F3D]">School-Uniform Community Safety Campaigns:</strong>{' '}
                Features real local students in school uniform on clinic walls, public transport, and
                emergency/patrol vehicles to build neighborhood pride that deters vandalism and
                vehicle hijackings.
              </li>
              <li>
                • <strong className="text-[#0E1F3D]">Multi-School Sports Scouting:</strong> Links
                grassroots village and township school tournaments directly with corporate sponsors
                and professional/country league scouts.
              </li>
              <li>
                • <strong className="text-[#0E1F3D]">School-Owned &amp; Parent-Protected:</strong>{' '}
                Every school manages its own verified page and brand partnerships with strict
                principal verification and signed parental consent, at zero cost to students,
                parents, or public schools.
              </li>
            </ul>
          </section>

          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-3">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              100% Free Forever for Students, Parents, and Accredited Schools · Verified School
              Coordinators &amp; Guardian Consent Always Required
            </span>
          </div>

          {/* Bottom Call-to-Action */}
          <div className="pt-2 border-t border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            {onRequestProposal ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onRequestProposal();
                }}
                className="flex-1 min-h-[46px] px-4 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] text-[#D4AF37] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Building2 className="w-4 h-4 shrink-0" />
                <span>Request Full Partnership Proposal</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            ) : (
              <a
                href={PREFILLED_PROPOSAL_MAILTO}
                className="flex-1 min-h-[46px] px-4 rounded-2xl bg-[#0E1F3D] hover:bg-[#17305C] text-[#D4AF37] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Mail className="w-4 h-4 shrink-0" />
                <span>Request Full Partnership Proposal</span>
              </a>
            )}

            <a
              href={PREFILLED_PROPOSAL_MAILTO}
              className="min-h-[46px] px-4 rounded-2xl border border-slate-300 bg-white hover:bg-slate-50 text-[#0E1F3D] text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Mail className="w-4 h-4 text-[#9A7814] shrink-0" />
              <span>Email dudalihle9@gmail.com</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
