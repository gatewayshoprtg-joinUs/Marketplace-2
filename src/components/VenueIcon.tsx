import React from 'react';

export interface ModernVenueIconProps
  extends Omit<React.SVGProps<SVGSVGElement>, 'ref'> {
  className?: string;
  strokeWidth?: number;
}

const SOFT = 0.16;

const IconBase: React.FC<ModernVenueIconProps> = ({
  className = 'w-5 h-5',
  strokeWidth = 1.75,
  children,
  ...rest
}) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
    {...rest}
    className={className}
  >
    {children}
  </svg>
);

/** Pasar / Toko: tenda bergelombang + kios */
export const MarketPavilionIcon: React.FC<ModernVenueIconProps> = (props) => (
  <IconBase {...props}>
    <path
      d="M2.5 9.5l1.7-5h15.6l1.7 5"
      fill="currentColor"
      fillOpacity={SOFT}
    />
    <path d="M2.5 9.5a2.375 2.375 0 0 0 4.75 0 2.375 2.375 0 0 0 4.75 0 2.375 2.375 0 0 0 4.75 0 2.375 2.375 0 0 0 4.75 0" />
    <path d="M5 12.6V20M19 12.6V20" />
    <path
      d="M9.5 20v-4.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1V20"
      fill="currentColor"
      fillOpacity={SOFT}
    />
    <path d="M3 20h18" />
  </IconBase>
);

/** Mall / Gedung */
export const ModernMallIcon: React.FC<ModernVenueIconProps> = (props) => (
  <IconBase {...props}>
    <path
      d="M5 20V5.5A1.5 1.5 0 0 1 6.5 4h7A1.5 1.5 0 0 1 15 5.5V20"
      fill="currentColor"
      fillOpacity={SOFT}
    />
    <path d="M15 9.5h2.5A1.5 1.5 0 0 1 19 11v9" />
    <path d="M8.25 8h3M8.25 11.25h3M8.25 14.5h3M17 13v2" />
    <path d="M3 20h18M8.75 20v-2.5h2.5V20" />
  </IconBase>
);

/** Thrift / Rombengan: label harga */
export const ModernThriftTagIcon: React.FC<ModernVenueIconProps> = (props) => (
  <IconBase {...props}>
    <path
      d="M4.5 11.2V5.75A1.25 1.25 0 0 1 5.75 4.5h5.45a1.5 1.5 0 0 1 1.06.44l7.15 7.15a1.5 1.5 0 0 1 0 2.12l-5.2 5.2a1.5 1.5 0 0 1-2.12 0l-7.15-7.15a1.5 1.5 0 0 1-.44-1.06Z"
      fill="currentColor"
      fillOpacity={SOFT}
    />
    <circle cx="8.5" cy="8.5" r="1.25" fill="currentColor" stroke="none" />
    <path d="M11 13.25l2.75-2.75" />
  </IconBase>
);

/** Mini Market: keranjang belanja */
export const ModernMiniMarketIcon: React.FC<ModernVenueIconProps> = (props) => (
  <IconBase {...props}>
    <path
      d="M5 10h14l-1.2 8.1a2 2 0 0 1-2 1.7H8.2a2 2 0 0 1-2-1.7L5 10Z"
      fill="currentColor"
      fillOpacity={SOFT}
    />
    <path d="M3.5 10h17M8.5 10l3-5.5M15.5 10l-3-5.5M10 13.5V17M14 13.5V17" />
  </IconBase>
);

/** Kios / Warung */
export const ModernKioskIcon: React.FC<ModernVenueIconProps> = (props) => (
  <IconBase {...props}>
    <path
      d="M5 8V5.5A1.5 1.5 0 0 1 6.5 4h11A1.5 1.5 0 0 1 19 5.5V8"
      fill="currentColor"
      fillOpacity={SOFT}
    />
    <path
      d="M3.75 8h16.5l-1 3H4.75l-1-3Z"
      fill="currentColor"
      fillOpacity={0.22}
    />
    <path d="M5.5 11v8.5h13V11M4 15.25h16M3.5 19.5h17" />
  </IconBase>
);

/** Kuliner & Jajanan: tudung saji */
export const ModernCulinaryIcon: React.FC<ModernVenueIconProps> = (props) => (
  <IconBase {...props}>
    <path
      d="M4.5 15.75a7.5 7.5 0 0 1 15 0H4.5Z"
      fill="currentColor"
      fillOpacity={SOFT}
    />
    <path d="M12 8.25V6.5M10.5 6.5h3M3.5 18.75h17M8 13.5a4.5 4.5 0 0 1 2.5-2.75" />
  </IconBase>
);

/** Lokasi lainnya */
export const ModernPinIcon: React.FC<ModernVenueIconProps> = (props) => (
  <IconBase {...props}>
    <path
      d="M12 20.25s6-5.25 6-10a6 6 0 1 0-12 0c0 4.75 6 10 6 10Z"
      fill="currentColor"
      fillOpacity={SOFT}
    />
    <circle cx="12" cy="10.25" r="2" />
  </IconBase>
);
