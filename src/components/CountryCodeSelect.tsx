import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check } from 'lucide-react';
import { COUNTRY_CODES } from '../types/auth';

interface CountryCodeSelectProps {
  value: string;
  onChange: (code: string) => void;
}

export const CountryCodeSelect: React.FC<CountryCodeSelectProps> = ({ value, onChange }) => {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div ref={wrapperRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="h-12 min-w-[96px] px-3.5 bg-white rounded-xl flex items-center justify-between gap-2 text-[15px] font-medium text-[#5A6070] shadow-[0_2px_10px_rgba(16,24,40,0.03)] hover:bg-[#FAFBFD] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EAB91F] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="tabular-nums">{value}</span>
        <ChevronDown className={`w-4 h-4 text-[#7D8496] transition-transform duration-150 ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 top-[calc(100%+6px)] z-50 w-52 bg-white rounded-xl border border-slate-200/80 shadow-lg py-1.5"
        >
          {COUNTRY_CODES.map((item) => {
            const active = item.code === value;
            return (
              <button
                key={item.code}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => {
                  onChange(item.code);
                  setOpen(false);
                }}
                className={`w-full px-3.5 py-2.5 text-left text-sm flex items-center justify-between hover:bg-[#FFF9E6] transition-colors cursor-pointer ${
                  active ? 'text-[#C99600] font-semibold bg-[#FFFBEB]' : 'text-[#2D3342]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <span className="text-xs font-semibold text-[#7D8496] w-6">{item.short}</span>
                  <span>{item.name}</span>
                </span>
                <span className="flex items-center gap-1.5 tabular-nums text-xs">
                  {item.code}
                  {active && <Check className="w-3.5 h-3.5 text-[#EAB91F]" />}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
