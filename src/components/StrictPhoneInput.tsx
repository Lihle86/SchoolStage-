import React from 'react';
import { Phone, X } from 'lucide-react';
import {
  COUNTRY_DIAL_OPTIONS,
  LEADING_ZERO_ERROR,
  SA_HELPER_TEXT,
  stripPhoneSpacesAndNonDigits,
} from '../utils/phone';

interface StrictPhoneInputProps {
  id?: string;
  label?: string;
  countryCode: string;
  onCountryCodeChange: (code: string) => void;
  localDigits: string;
  onLocalDigitsChange: (digits: string, liveError: string | null) => void;
  error?: string | null;
  required?: boolean;
  disabled?: boolean;
  allowClear?: boolean;
  compact?: boolean;
  ariaLabel?: string;
}

export const StrictPhoneInput: React.FC<StrictPhoneInputProps> = ({
  id,
  label,
  countryCode,
  onCountryCodeChange,
  localDigits,
  onLocalDigitsChange,
  error,
  required = false,
  disabled = false,
  allowClear = false,
  compact = false,
  ariaLabel = 'Phone Number (9 digits without leading 0)',
}) => {
  const isSouthAfrica = countryCode === '+27';
  const activeOption =
    COUNTRY_DIAL_OPTIONS.find((opt) => opt.code === countryCode) || COUNTRY_DIAL_OPTIONS[0];
  const leadingZeroActive = localDigits.startsWith('0');
  const displayError =
    error ||
    (leadingZeroActive
      ? isSouthAfrica
        ? LEADING_ZERO_ERROR
        : `Do not start with 0 — enter digits after ${countryCode}`
      : null);

  const handleDigitsChange = (rawInput: string) => {
    // Strip spaces, dashes, parentheses, and non-digits immediately
    let clean = stripPhoneSpacesAndNonDigits(rawInput);

    // If user pastes full "+27..." or "062 236 5136", normalize smoothly to the 9 local digits;
    // if they type an incomplete leading 0, preserve it and show the guidance error.
    if (isSouthAfrica && clean.startsWith('270') && clean.length === 12) {
      clean = clean.slice(3);
    } else if (isSouthAfrica && clean.startsWith('27') && clean.length === 11) {
      clean = clean.slice(2);
    } else if (isSouthAfrica && /^0[1-9]\d{8}$/.test(clean)) {
      clean = clean.slice(1);
    }

    if (isSouthAfrica && clean.length > 9 && !clean.startsWith('0')) {
      clean = clean.slice(0, 9);
    } else if (!isSouthAfrica && clean.length > 13) {
      clean = clean.slice(0, 13);
    }

    const nextErr = clean.startsWith('0')
      ? isSouthAfrica
        ? LEADING_ZERO_ERROR
        : `Do not start with 0 — enter digits after ${countryCode}`
      : null;

    onLocalDigitsChange(clean, nextErr);
  };

  const heightCls = compact ? 'min-h-[42px]' : 'min-h-[48px]';

  return (
    <div className="space-y-1.5">
      {label && (
        <label
          htmlFor={id}
          className="block text-xs font-bold uppercase tracking-wider text-slate-600"
        >
          {label}
        </label>
      )}

      <div className="flex items-stretch gap-2">
        <select
          value={countryCode}
          disabled={disabled}
          onChange={(e) => {
            const nextCode = e.target.value;
            onCountryCodeChange(nextCode);
            const nextErr = localDigits.startsWith('0')
              ? nextCode === '+27'
                ? LEADING_ZERO_ERROR
                : `Do not start with 0 — enter digits after ${nextCode}`
              : null;
            onLocalDigitsChange(localDigits, nextErr);
          }}
          aria-label="Country code"
          className={`${heightCls} px-2.5 rounded-2xl border border-slate-300 bg-[#F8FAFC] focus:border-[#0E1F3D] focus:bg-white focus:outline-none text-xs sm:text-sm font-bold text-[#0E1F3D] font-mono-tabular shrink-0`}
        >
          {COUNTRY_DIAL_OPTIONS.map((opt) => (
            <option key={opt.code} value={opt.code}>
              {opt.shortName}
            </option>
          ))}
        </select>

        <div className="relative flex-1 min-w-0">
          <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id={id}
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            required={required}
            disabled={disabled}
            maxLength={isSouthAfrica ? 10 : 14}
            value={localDigits}
            onChange={(e) => handleDigitsChange(e.target.value)}
            placeholder={
              isSouthAfrica
                ? '841234567'
                : activeOption.example
            }
            aria-label={ariaLabel}
            aria-invalid={Boolean(displayError)}
            className={`w-full ${heightCls} pl-9 ${
              allowClear && localDigits ? 'pr-9' : 'pr-3.5'
            } rounded-2xl border ${
              displayError
                ? 'border-rose-500 bg-rose-50/40 focus:border-rose-600'
                : 'border-slate-300 bg-white focus:border-[#0E1F3D]'
            } focus:outline-none text-sm font-mono-tabular font-semibold text-[#0E1F3D]`}
          />
          {allowClear && localDigits && !disabled && (
            <button
              type="button"
              onClick={() => onLocalDigitsChange('', null)}
              className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[28px] min-h-[28px] flex items-center justify-center rounded-lg text-slate-400 hover:text-[#0E1F3D]"
              aria-label="Clear phone digits"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {displayError ? (
        <p role="alert" className="text-[11px] font-bold text-rose-700">
          {displayError}
        </p>
      ) : (
        <p className="text-[11px] text-slate-500">
          {isSouthAfrica
            ? SA_HELPER_TEXT
            : `Enter digits without the leading 0 (stored as ${countryCode}${localDigits || activeOption.example})`}
        </p>
      )}
    </div>
  );
};
