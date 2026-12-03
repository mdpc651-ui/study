import React from 'react';
import type { Language } from '../types/auth';

export const PhoneBadgeIcon: React.FC<{ active?: boolean; className?: string }> = ({
  active = true,
  className = 'w-5 h-5',
}) => {
  const bodyColor = active ? '#EAB91F' : '#8A909E';
  const topTint = active ? '#F6D96B' : '#A6ACB8';
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="6" y="2.5" width="12" height="19" rx="2.8" fill={bodyColor} />
      <rect x="6" y="2.5" width="12" height="12.5" rx="2.5" fill={topTint} opacity="0.45" />
      <rect x="10.2" y="17.8" width="3.6" height="1.6" rx="0.8" fill="#FFFFFF" />
    </svg>
  );
};

export const EmailBadgeIcon: React.FC<{ active?: boolean; className?: string }> = ({
  active = false,
  className = 'w-6 h-5',
}) => {
  const bg = active ? '#EAB91F' : '#8A909E';
  return (
    <svg viewBox="0 0 26 20" fill="none" className={className} aria-hidden="true">
      <rect x="2" y="2" width="22" height="16" rx="2.5" fill={bg} />
      <path
        d="M3.5 3.8L13 11.2L22.5 3.8"
        stroke="#FFFFFF"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export const LockBadgeIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M8 10V7.5C8 5.29 9.79 3.5 12 3.5C14.21 3.5 16 5.29 16 7.5V10"
      stroke="#EAB91F"
      strokeWidth="2.4"
      strokeLinecap="round"
    />
    <rect x="4.5" y="9.5" width="15" height="11.5" rx="3.2" fill="#EAB91F" />
    <circle cx="12" cy="15.2" r="2.1" fill="#F9E596" />
    <circle cx="12" cy="15.2" r="0.9" fill="#C99600" />
  </svg>
);

export const InviteBadgeIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M5 7L12 3L19 7V11H5V7Z" fill="#F4CE46" />
    <rect x="4.5" y="8.5" width="15" height="12" rx="3" fill="#EAB91F" />
    <path d="M8.5 7.5H15.5" stroke="#FFFFFF" strokeWidth="1.7" strokeLinecap="round" />
    <path d="M9.5 10.5H14.5" stroke="#FFFFFF" strokeWidth="1.7" strokeLinecap="round" />
  </svg>
);

export const FlagIcon: React.FC<{ lang: Language; className?: string }> = ({
  lang,
  className = 'w-6 h-6',
}) => {
  if (lang === 'bn') {
    return (
      <svg viewBox="0 0 24 24" className={`${className} rounded-full shrink-0`} aria-hidden="true">
        <circle cx="12" cy="12" r="12" fill="#006A4E" />
        <circle cx="11" cy="12" r="5" fill="#F42A41" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className={`${className} rounded-full shrink-0 overflow-hidden`} aria-hidden="true">
      <clipPath id="us-flag-clip">
        <circle cx="12" cy="12" r="12" />
      </clipPath>
      <g clipPath="url(#us-flag-clip)">
        <rect width="24" height="24" fill="#FFFFFF" />
        <rect y="0" width="24" height="2" fill="#B22234" />
        <rect y="3.8" width="24" height="2" fill="#B22234" />
        <rect y="7.6" width="24" height="2" fill="#B22234" />
        <rect y="11.4" width="24" height="2" fill="#B22234" />
        <rect y="15.2" width="24" height="2" fill="#B22234" />
        <rect y="19" width="24" height="2" fill="#B22234" />
        <rect y="22.4" width="24" height="1.6" fill="#B22234" />
        <rect width="12" height="13.4" fill="#3C3B6E" />
        <circle cx="3" cy="3" r="0.8" fill="#FFFFFF" />
        <circle cx="6" cy="3" r="0.8" fill="#FFFFFF" />
        <circle cx="9" cy="3" r="0.8" fill="#FFFFFF" />
        <circle cx="4.5" cy="5.5" r="0.8" fill="#FFFFFF" />
        <circle cx="7.5" cy="5.5" r="0.8" fill="#FFFFFF" />
        <circle cx="3" cy="8" r="0.8" fill="#FFFFFF" />
        <circle cx="6" cy="8" r="0.8" fill="#FFFFFF" />
        <circle cx="9" cy="8" r="0.8" fill="#FFFFFF" />
        <circle cx="4.5" cy="10.5" r="0.8" fill="#FFFFFF" />
        <circle cx="7.5" cy="10.5" r="0.8" fill="#FFFFFF" />
      </g>
    </svg>
  );
};
