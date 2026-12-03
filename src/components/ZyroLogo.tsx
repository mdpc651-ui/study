import React, { useId } from 'react';

interface ZyroLogoProps {
  variant?: 'brand' | 'white' | 'gold';
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<ZyroLogoProps['size']>, string> = {
  sm: 'h-7 w-auto',
  md: 'h-8 sm:h-9 w-auto',
  lg: 'h-9 sm:h-10 w-auto',
  xl: 'h-11 sm:h-12 w-auto',
};

export const ZyroLogo: React.FC<ZyroLogoProps> = ({
  variant = 'brand',
  size = 'md',
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const gradId = `zyro-grad-${uid}`;
  const bevelId = `zyro-bevel-${uid}`;
  const shadowId = `zyro-shadow-${uid}`;

  const isLightHeader = variant === 'brand' || variant === 'gold';
  const betFill = isLightHeader ? '#1E2328' : '#FFFFFF';
  const yFill = isLightHeader ? '#1F2429' : '#1E2328';

  return (
    <div
      className={`inline-flex items-center select-none shrink-0 ${className}`}
      aria-label="ZYROBET"
    >
      <svg
        viewBox="0 0 384 78"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${SIZE_CLASSES[size]} block`}
        role="img"
        aria-label="ZYROBET"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="8" x2="0" y2="68" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F20D19" />
            <stop offset="52%" stopColor="#FF4800" />
            <stop offset="100%" stopColor="#FF7A00" />
          </linearGradient>

          <linearGradient id={bevelId} x1="0" y1="8" x2="0" y2="70" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#B80711" />
            <stop offset="100%" stopColor="#D63B00" />
          </linearGradient>

          <filter id={shadowId} x="-6%" y="-10%" width="116%" height="128%">
            <feDropShadow
              dx="-1.5"
              dy="2.5"
              stdDeviation="1.8"
              floodColor="#000000"
              floodOpacity={isLightHeader ? '0.24' : '0.28'}
            />
          </filter>
        </defs>

        {/* Optional subtle white backing stroke on colored headers for maximum crispness */}
        {!isLightHeader && (
          <g
            stroke="#FFFFFF"
            strokeWidth="5.5"
            strokeLinejoin="round"
            opacity="0.92"
          >
            <path d="M 8 11 H 59 V 22 L 26 55 H 59 V 67 H 8 V 56 L 41 22 H 8 Z" />
            <path d="M 59 11 H 74 L 87 32 L 100 11 H 115 L 94 42 V 67 H 80 V 42 Z" />
            <path
              fillRule="evenodd"
              d="M 118 11 H 148 C 161.5 11 169 17.5 169 27 C 169 34.8 163.5 40.5 154.5 42.5 L 170 67 H 154 L 140 43.5 H 131.5 V 67 H 118 Z M 131.5 21.5 V 33.5 H 146.5 C 151.8 33.5 155 31 155 27.5 C 155 24 151.8 21.5 146.5 21.5 Z"
            />
            <path
              fillRule="evenodd"
              d="M 202 10 C 218.5 10 230.5 22 230.5 39 C 230.5 56 218.5 68 202 68 C 185.5 68 173.5 56 173.5 39 C 173.5 22 185.5 10 202 10 Z M 202 22 C 193.2 22 187.5 29 187.5 39 C 187.5 49 193.2 56 202 56 C 210.8 56 216.5 49 216.5 39 C 216.5 29 210.8 22 202 22 Z"
            />
          </g>
        )}

        {/* ZYRO 3D Extruded Wordmark */}
        <g filter={`url(#${shadowId})`}>
          {/* 3D Depth / Bevel Backplate */}
          <g transform="translate(1.8, 2.2)" fill={`url(#${bevelId})`} stroke={`url(#${bevelId})`} strokeWidth="2.4" strokeLinejoin="round">
            {/* Z */}
            <path d="M 8 11 H 59 V 22 L 26 55 H 59 V 67 H 8 V 56 L 41 22 H 8 Z" />
            {/* Y */}
            <path d="M 59 11 H 74 L 87 32 L 100 11 H 115 L 94 42 V 67 H 80 V 42 Z" />
            {/* R */}
            <path
              fillRule="evenodd"
              d="M 118 11 H 148 C 161.5 11 169 17.5 169 27 C 169 34.8 163.5 40.5 154.5 42.5 L 170 67 H 154 L 140 43.5 H 131.5 V 67 H 118 Z M 131.5 21.5 V 33.5 H 146.5 C 151.8 33.5 155 31 155 27.5 C 155 24 151.8 21.5 146.5 21.5 Z"
            />
            {/* O */}
            <path
              fillRule="evenodd"
              d="M 202 10 C 218.5 10 230.5 22 230.5 39 C 230.5 56 218.5 68 202 68 C 185.5 68 173.5 56 173.5 39 C 173.5 22 185.5 10 202 10 Z M 202 22 C 193.2 22 187.5 29 187.5 39 C 187.5 49 193.2 56 202 56 C 210.8 56 216.5 49 216.5 39 C 216.5 29 210.8 22 202 22 Z"
            />
          </g>

          {/* Foreground Z, R, O with Red-Orange Gradient */}
          <g fill={`url(#${gradId})`} stroke="#FF6B2B" strokeWidth="1" strokeLinejoin="round">
            {/* Z */}
            <path d="M 8 11 H 59 V 22 L 26 55 H 59 V 67 H 8 V 56 L 41 22 H 8 Z" />
            {/* R */}
            <path
              fillRule="evenodd"
              d="M 118 11 H 148 C 161.5 11 169 17.5 169 27 C 169 34.8 163.5 40.5 154.5 42.5 L 170 67 H 154 L 140 43.5 H 131.5 V 67 H 118 Z M 131.5 21.5 V 33.5 H 146.5 C 151.8 33.5 155 31 155 27.5 C 155 24 151.8 21.5 146.5 21.5 Z"
            />
            {/* O */}
            <path
              fillRule="evenodd"
              d="M 202 10 C 218.5 10 230.5 22 230.5 39 C 230.5 56 218.5 68 202 68 C 185.5 68 173.5 56 173.5 39 C 173.5 22 185.5 10 202 10 Z M 202 22 C 193.2 22 187.5 29 187.5 39 C 187.5 49 193.2 56 202 56 C 210.8 56 216.5 49 216.5 39 C 216.5 29 210.8 22 202 22 Z"
            />
          </g>

          {/* Foreground Y: Dark Charcoal with Red-Orange Bevel Outline */}
          <path
            d="M 59 11 H 74 L 87 32 L 100 11 H 115 L 94 42 V 67 H 80 V 42 Z"
            fill={yFill}
            stroke={`url(#${gradId})`}
            strokeWidth="3.2"
            strokeLinejoin="round"
            style={{ paintOrder: 'stroke fill' }}
          />
        </g>

        {/* BET Bold Geometric Block Letters */}
        <g fill={betFill}>
          {/* B */}
          <path
            fillRule="evenodd"
            d="M 237 11 H 265 C 276.5 11 283.5 16.8 283.5 25.2 C 283.5 31.4 279.5 35.8 273.5 37.6 C 281 39.4 285.5 44.5 285.5 52 C 285.5 61.5 277.8 67 266 67 H 237 Z M 250.5 21 V 33 H 263.5 C 268.2 33 270.8 30.8 270.8 27 C 270.8 23.2 268.2 21 263.5 21 Z M 250.5 43 V 57 H 265 C 269.8 57 272.5 54.5 272.5 50 C 272.5 45.5 269.8 43 265 43 Z"
          />
          {/* E */}
          <path d="M 292 11 H 331 V 22.5 H 305.5 V 33 H 328 V 44 H 305.5 V 55.5 H 332 V 67 H 292 Z" />
          {/* T */}
          <path d="M 334 11 H 378 V 23 H 363 V 67 H 349 V 23 H 334 Z" />
        </g>
      </svg>
    </div>
  );
};
