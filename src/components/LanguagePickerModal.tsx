import React, { useMemo, useState } from 'react';
import { Check, Globe, Plus, Search, X } from 'lucide-react';
import {
  getLanguageByCode,
  LanguageRegion,
  WORLD_LANGUAGES,
} from '../i18n/worldLanguages';
import { UiStrings } from '../i18n/translations';

interface LanguagePickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentLangCode: string;
  onSelectLanguage: (code: string) => void;
  t: UiStrings;
}

const REGIONS: LanguageRegion[] = [
  'All',
  'South Africa',
  'Africa',
  'Europe',
  'Asia',
  'Middle East',
  'Americas & Oceania',
];

export const LanguagePickerModal: React.FC<LanguagePickerModalProps> = ({
  isOpen,
  onClose,
  currentLangCode,
  onSelectLanguage,
  t,
}) => {
  const [search, setSearch] = useState('');
  const [region, setRegion] = useState<LanguageRegion>('All');
  const [customBcp, setCustomBcp] = useState('');

  const filteredLanguages = useMemo(() => {
    const q = search.toLowerCase().trim();
    return WORLD_LANGUAGES.filter((lang) => {
      if (region !== 'All' && lang.region !== region) return false;
      if (!q) return true;
      return (
        lang.englishName.toLowerCase().includes(q) ||
        lang.nativeName.toLowerCase().includes(q) ||
        lang.code.toLowerCase().includes(q) ||
        lang.region.toLowerCase().includes(q)
      );
    });
  }, [search, region]);

  if (!isOpen) return null;

  const activeLang = getLanguageByCode(currentLangCode);

  const handleUseCustomCode = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customBcp.trim();
    if (!trimmed) return;
    onSelectLanguage(trimmed);
    setCustomBcp('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0E1F3D]/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="All World Languages Picker"
    >
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="bg-[#0E1F3D] text-white px-5 py-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Globe className="w-5 h-5 text-[#D4AF37]" />
            <div>
              <h2 className="font-display font-bold text-lg">{t.allWorldLanguages}</h2>
              <p className="text-xs text-[#D4AF37]">
                {WORLD_LANGUAGES.length}+ ISO World Languages · Active: {activeLang.nativeName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-white/10"
            aria-label="Close language picker"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search & Region Filters */}
        <div className="p-4 border-b border-slate-200 space-y-3 shrink-0 bg-[#F8FAFC]">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.searchLanguages}
              className="w-full min-h-[46px] pl-10 pr-4 rounded-xl bg-white border border-slate-200 focus:border-[#0E1F3D] focus:outline-none text-sm"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {REGIONS.map((reg) => (
              <button
                key={reg}
                type="button"
                onClick={() => setRegion(reg)}
                className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-colors border ${
                  region === reg
                    ? 'bg-[#0E1F3D] text-white border-[#0E1F3D]'
                    : 'bg-white text-[#0E1F3D] border-slate-200'
                }`}
              >
                {reg}
              </button>
            ))}
          </div>
        </div>

        {/* Language List */}
        <div className="p-4 space-y-2 overflow-y-auto flex-1">
          {filteredLanguages.map((lang) => {
            const isSelected = lang.code.toLowerCase() === currentLangCode.toLowerCase();
            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => {
                  onSelectLanguage(lang.code);
                  onClose();
                }}
                className={`w-full min-h-[52px] px-3.5 py-2.5 rounded-2xl border text-left flex items-center justify-between gap-3 transition-colors ${
                  isSelected
                    ? 'bg-[#0E1F3D] text-white border-[#0E1F3D]'
                    : 'bg-white hover:bg-[#F8FAFC] text-[#0E1F3D] border-slate-200'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm truncate">{lang.nativeName}</span>
                    {lang.saOfficial && (
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          isSelected ? 'bg-[#D4AF37] text-[#0E1F3D]' : 'bg-[#D4AF37]/20 text-[#0E1F3D]'
                        }`}
                      >
                        SA Official
                      </span>
                    )}
                    {lang.rtl && (
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        RTL
                      </span>
                    )}
                  </div>
                  <p className={`text-xs truncate ${isSelected ? 'text-slate-200' : 'text-slate-500'}`}>
                    {lang.englishName} · {lang.region} ({lang.code.toUpperCase()})
                  </p>
                </div>

                {isSelected && <Check className="w-5 h-5 text-[#D4AF37] shrink-0" />}
              </button>
            );
          })}

          {filteredLanguages.length === 0 && (
            <p className="text-xs text-slate-500 text-center py-4">
              No listed match for “{search}”. You can enter any BCP-47 language code below (e.g., en-ZA, fr-CA, zh-TW).
            </p>
          )}
        </div>

        {/* Custom Dialect / BCP-47 Support for Any Locale in the World */}
        <form
          onSubmit={handleUseCustomCode}
          className="p-3.5 border-t border-slate-200 bg-[#F8FAFC] flex items-center gap-2 shrink-0"
        >
          <input
            type="text"
            value={customBcp}
            onChange={(e) => setCustomBcp(e.target.value)}
            placeholder="Any locale code (e.g. xh-ZA, pt-MZ, zh-HK)"
            className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white text-xs"
          />
          <button
            type="submit"
            className="min-h-[42px] px-3.5 rounded-xl bg-[#0E1F3D] text-white text-xs font-bold flex items-center gap-1 shrink-0"
          >
            <Plus className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>Apply</span>
          </button>
        </form>
      </div>
    </div>
  );
};
