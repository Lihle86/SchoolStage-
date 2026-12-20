import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileText,
  Globe,
  MapPin,
  Printer,
  ShieldCheck,
  X,
} from 'lucide-react';
import { OfficialPage } from '../types';
import { CircularTalentEmblem } from './MissionPillarsShowcase';

export const OFFICIAL_SCHOOLSTAGE_PARTNER_SUMMARY = `WHAT IS SCHOOLSTAGE? (OFFICIAL SUMMARY FOR CORPORATE & COMMUNITY PARTNERS)

SchoolStage (schoolstages.org) is a verified education-to-opportunity digital network that connects Primary Schools, Secondary/High Schools, Special Needs Schools, Technical/Vocational Colleges, and Universities directly with corporate brands, retailers, sports scouts, broadcasters, and community partners—completely removing costly recruitment middlemen.

Through SchoolStage, companies partner directly with accredited schools to engage parent-approved, school-verified learners and alumni for:
• Weekend Retail Shifts & Brand Promotions (Senior secondary students, college/university students, and alumni)
• Television Programs, Commercial Adverts & Educational/Textbook Photography
• School-Uniform Community Safety Campaigns (featured at local clinics, public buses, and emergency/patrol vehicles to build neighborhood pride and deter vandalism)
• Multi-School Sports Tournaments & Country/Professional League Scouting
• College & University Department Problem-Solving Projects

Why Brands & Companies Partner Through SchoolStage:
• Zero Agency Markups: Connect directly with organized school communities without paying third-party recruitment or casting agency fees.
• Strict Child Safety & Parental Consent: Every student is verified by their School Principal or Coordinator with signed parental or legal guardian consent in full compliance with local data-protection and youth-welfare laws.
• Authentic Community Loyalty & Social Impact: Featuring real local learners builds deep household trust while keeping young people motivated in school and off the streets.

How to Respond to This School:
Companies wishing to partner with our school may reply directly to this correspondence or submit an opportunity offer via schoolstages.org. Once approved by our School Coordinator, your partnership will be announced directly to our school's verified learners, parents, and alumni.

Platform Verification: SchoolStage Talent Incubator | Platform: schoolstages.org | Founder & Managing Director: Lihle Duda (+27 62 236 5136 | dudalihle9@gmail.com)`;

interface BrandSummaryAttachmentCardProps {
  page: OfficialPage;
  onToast: (msg: string) => void;
}

function copyTextFallback(text: string): boolean {
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const BrandSummaryAttachmentCard: React.FC<BrandSummaryAttachmentCardProps> = ({
  page,
  onToast,
}) => {
  const [copiedConfirmation, setCopiedConfirmation] = useState(false);
  const [previewExpanded, setPreviewExpanded] = useState(true);
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);

  const schoolCountry = page.country?.trim() || 'South Africa';
  const schoolCityProvince = page.provinceCity?.trim() || page.location?.trim() || schoolCountry;
  const schoolCategory = page.institutionCategory || 'High School';

  useEffect(() => {
    if (!copiedConfirmation) return;
    const timer = window.setTimeout(() => setCopiedConfirmation(false), 4500);
    return () => window.clearTimeout(timer);
  }, [copiedConfirmation]);

  useEffect(() => {
    const handleAfterPrint = () => {
      document.body.classList.remove('printing-partner-summary');
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('afterprint', handleAfterPrint);
      document.body.classList.remove('printing-partner-summary');
    };
  }, []);

  const handleCopySummary = async () => {
    let copied = false;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(OFFICIAL_SCHOOLSTAGE_PARTNER_SUMMARY);
        copied = true;
      } catch {
        copied = copyTextFallback(OFFICIAL_SCHOOLSTAGE_PARTNER_SUMMARY);
      }
    } else {
      copied = copyTextFallback(OFFICIAL_SCHOOLSTAGE_PARTNER_SUMMARY);
    }

    if (copied) {
      setCopiedConfirmation(true);
      onToast('Copied! Ready to paste into your email');
    } else {
      onToast('Clipboard access was blocked—select the preview text below to copy manually.');
    }
  };

  const triggerNativePrint = () => {
    document.body.classList.add('printing-partner-summary');
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        try {
          window.print();
        } catch {
          onToast('Use your browser Print menu to save the open 1-page sheet as PDF.');
        }
        window.setTimeout(() => {
          document.body.classList.remove('printing-partner-summary');
        }, 1200);
      });
    });
  };

  const handleDownloadOrPrintPdf = () => {
    setPrintPreviewOpen(true);
    triggerNativePrint();
  };

  const closePrintModal = () => {
    document.body.classList.remove('printing-partner-summary');
    setPrintPreviewOpen(false);
  };

  return (
    <>
      <section className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-4 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#9A7814]">
              <FileText className="w-4 h-4 shrink-0" />
              <span>Brand Partnership Summary Attachment</span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-500 font-medium">{page.name}</span>
            </div>
            <h3 className="font-display font-bold text-lg text-[#0E1F3D]">
              Official SchoolStage Summary for Companies &amp; Brands
            </h3>
            <p className="text-xs text-slate-600 max-w-2xl leading-relaxed">
              Attach this verified overview when emailing or submitting proposals to companies,
              retailers, broadcasters, or sports leagues anywhere in the world.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleCopySummary}
              className={`min-h-[44px] px-4 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors ${
                copiedConfirmation
                  ? 'bg-emerald-600 text-white'
                  : 'bg-[#0E1F3D] hover:bg-[#17305C] text-[#D4AF37]'
              }`}
            >
              {copiedConfirmation ? (
                <>
                  <Check className="w-4 h-4 shrink-0" />
                  <span>Copied! Ready to paste into your email</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 shrink-0" />
                  <span>Copy Summary Text</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadOrPrintPdf}
              className="min-h-[44px] px-4 rounded-xl border border-[#D4AF37] bg-[#F8FAFC] hover:bg-amber-50/70 text-[#0E1F3D] text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
            >
              <Printer className="w-4 h-4 text-[#9A7814] shrink-0" />
              <span>Download / Print 1-Page PDF</span>
            </button>
          </div>
        </div>

        {copiedConfirmation && (
          <div
            role="status"
            className="rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-bold text-emerald-900 flex items-center gap-2"
          >
            <Check className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>Copied! Ready to paste into your email</span>
          </div>
        )}

        <div className="border-t border-slate-100 pt-3">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <Globe className="w-3.5 h-3.5 text-[#9A7814]" />
              <span className="font-semibold text-[#0E1F3D]">Global Partner Preview</span>
              <span aria-hidden="true">·</span>
              <span>{schoolCityProvince}</span>
              <span aria-hidden="true">·</span>
              <span>{schoolCountry}</span>
            </div>
            <button
              type="button"
              onClick={() => setPreviewExpanded((prev) => !prev)}
              className="min-h-[40px] px-2.5 rounded-lg text-xs font-semibold text-[#0E1F3D] hover:bg-slate-100 inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>{previewExpanded ? 'Hide Preview' : 'Show Preview'}</span>
              {previewExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {previewExpanded && (
            <pre className="w-full max-h-72 overflow-y-auto whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-[#0E1F3D] bg-[#F8FAFC] border border-slate-200 rounded-2xl p-4 select-all">
              {OFFICIAL_SCHOOLSTAGE_PARTNER_SUMMARY}
            </pre>
          )}
        </div>
      </section>

      {printPreviewOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            id="schoolstage-summary-print-portal"
            className="fixed inset-0 z-[90] bg-slate-950/75 backdrop-blur-sm overflow-y-auto p-3 sm:p-6 flex flex-col items-center"
            role="dialog"
            aria-modal="true"
            aria-labelledby="print-sheet-heading"
          >
            {/* Non-printable control bar */}
            <div className="no-print w-full max-w-[794px] bg-[#0E1F3D] text-white rounded-2xl px-4 py-3 mb-4 flex flex-wrap items-center justify-between gap-3 shadow-lg">
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#D4AF37]">
                  1-Page Partner Attachment Ready
                </p>
                <p className="text-[11px] text-slate-200 truncate">
                  Choose &ldquo;Save as PDF&rdquo; or select your printer for {page.name}.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopySummary}
                  className="min-h-[44px] px-3.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Copy className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>{copiedConfirmation ? 'Copied!' : 'Copy Text'}</span>
                </button>
                <button
                  type="button"
                  onClick={triggerNativePrint}
                  className="min-h-[44px] px-4 rounded-xl bg-[#D4AF37] hover:bg-[#e5c14d] text-[#0E1F3D] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print / Save as PDF</span>
                </button>
                <button
                  type="button"
                  onClick={closePrintModal}
                  aria-label="Close print preview"
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Clean 1-Page A4 Formatted Summary Sheet */}
            <article
              id="schoolstage-summary-print-sheet"
              className="w-full max-w-[794px] bg-white text-[#0E1F3D] rounded-2xl border border-slate-200 shadow-2xl p-6 sm:p-9 space-y-4 text-[12px] leading-[1.48]"
            >
              {/* Letterhead */}
              <header className="flex items-center justify-between gap-4 pb-3 border-b-2 border-[#D4AF37]">
                <div className="flex items-center gap-3.5">
                  <CircularTalentEmblem sizeClass="w-14 h-14 shrink-0" />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-display font-bold text-xl tracking-tight text-[#0E1F3D]">
                        SchoolStage
                      </span>
                      <span className="text-xs font-semibold text-[#9A7814]">
                        · schoolstages.org
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      Official School-to-Partner Digital Network Attachment
                    </p>
                  </div>
                </div>

                <div className="text-right text-[11px] text-slate-600 shrink-0">
                  <div className="inline-flex items-center gap-1 font-bold text-[#0E1F3D]">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Verified Educational Institution</span>
                  </div>
                  <p className="text-slate-500">1-Page Corporate &amp; Sponsor Summary</p>
                </div>
              </header>

              {/* Specific Applying School Details */}
              <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#9A7814]">
                    Submitting School / Institution
                  </p>
                  <p className="font-display font-bold text-base text-[#0E1F3D]">{page.name}</p>
                </div>
                <div className="text-[11px] text-slate-700 sm:text-right">
                  <p className="font-semibold text-[#0E1F3D]">{schoolCategory}</p>
                  <p className="inline-flex items-center gap-1 text-slate-600">
                    <MapPin className="w-3 h-3 text-[#9A7814] shrink-0" />
                    <span>
                      {schoolCityProvince}, {schoolCountry}
                    </span>
                  </p>
                </div>
              </div>

              {/* Exact Official Global Summary Content */}
              <div className="space-y-3 text-[#0E1F3D]">
                <h1
                  id="print-sheet-heading"
                  className="font-display font-bold text-[15px] text-[#0E1F3D] tracking-tight"
                >
                  WHAT IS SCHOOLSTAGE? (OFFICIAL SUMMARY FOR CORPORATE &amp; COMMUNITY PARTNERS)
                </h1>

                <p>
                  SchoolStage (schoolstages.org) is a verified education-to-opportunity digital network
                  that connects Primary Schools, Secondary/High Schools, Special Needs Schools,
                  Technical/Vocational Colleges, and Universities directly with corporate brands,
                  retailers, sports scouts, broadcasters, and community partners—completely removing
                  costly recruitment middlemen.
                </p>

                <div className="space-y-1.5">
                  <p className="font-bold text-[#0E1F3D]">
                    Through SchoolStage, companies partner directly with accredited schools to engage
                    parent-approved, school-verified learners and alumni for:
                  </p>
                  <ul className="space-y-1 pl-4">
                    <li>
                      • Weekend Retail Shifts &amp; Brand Promotions (Senior secondary students,
                      college/university students, and alumni)
                    </li>
                    <li>
                      • Television Programs, Commercial Adverts &amp; Educational/Textbook Photography
                    </li>
                    <li>
                      • School-Uniform Community Safety Campaigns (featured at local clinics, public
                      buses, and emergency/patrol vehicles to build neighborhood pride and deter
                      vandalism)
                    </li>
                    <li>
                      • Multi-School Sports Tournaments &amp; Country/Professional League Scouting
                    </li>
                    <li>• College &amp; University Department Problem-Solving Projects</li>
                  </ul>
                </div>

                <div className="space-y-1.5">
                  <p className="font-bold text-[#0E1F3D]">
                    Why Brands &amp; Companies Partner Through SchoolStage:
                  </p>
                  <ul className="space-y-1 pl-4">
                    <li>
                      • Zero Agency Markups: Connect directly with organized school communities without
                      paying third-party recruitment or casting agency fees.
                    </li>
                    <li>
                      • Strict Child Safety &amp; Parental Consent: Every student is verified by their
                      School Principal or Coordinator with signed parental or legal guardian consent in
                      full compliance with local data-protection and youth-welfare laws.
                    </li>
                    <li>
                      • Authentic Community Loyalty &amp; Social Impact: Featuring real local learners
                      builds deep household trust while keeping young people motivated in school and
                      off the streets.
                    </li>
                  </ul>
                </div>

                <div className="space-y-1">
                  <p className="font-bold text-[#0E1F3D]">How to Respond to This School:</p>
                  <p>
                    Companies wishing to partner with our school may reply directly to this
                    correspondence or submit an opportunity offer via schoolstages.org. Once approved
                    by our School Coordinator, your partnership will be announced directly to our
                    school&apos;s verified learners, parents, and alumni.
                  </p>
                </div>
              </div>

              <footer className="pt-3 border-t border-slate-200 text-[11px] font-semibold text-[#0E1F3D]">
                Platform Verification: SchoolStage Talent Incubator | Platform: schoolstages.org |
                Founder &amp; Managing Director: Lihle Duda (+27 62 236 5136 | dudalihle9@gmail.com)
              </footer>
            </article>
          </div>,
          document.body
        )}
    </>
  );
};
