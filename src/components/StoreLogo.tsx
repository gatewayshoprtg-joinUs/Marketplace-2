import React, { useState } from 'react';

interface StoreLogoProps {
  logoUrl?: string;
  logoText?: string;
  primaryColor?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const StoreLogo: React.FC<StoreLogoProps> = ({
  logoUrl,
  logoText = 'Pasar Lokal',
  primaryColor = '#EA580C',
  size = 'lg',
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const initial = (logoText.trim().charAt(0) || 'P').toUpperCase();

  const sizeClass =
    size === 'lg'
      ? 'w-20 h-20'
      : size === 'md'
      ? 'w-9 h-9'
      : 'w-7 h-7';

  if (logoUrl && logoUrl.trim() && !imgFailed) {
    return (
      <img
        src={logoUrl.trim()}
        alt={logoText}
        onError={() => setImgFailed(true)}
        className={`${sizeClass} object-contain rounded-2xl ${className}`}
      />
    );
  }

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      className={`${sizeClass} ${className}`}
      aria-label={logoText}
    >
      {/* Gagang Tas Belanja */}
      <path
        d="M22.5 21v-4.5C22.5 11.25 26.75 7 32 7s9.5 4.25 9.5 9.5V21"
        stroke={primaryColor}
        strokeWidth="4.2"
        strokeLinecap="round"
      />
      {/* Badan Tas Belanja */}
      <path
        d="M12.5 21.5h39l-2.4 30.8A5.5 5.5 0 0 1 43.62 57H20.38a5.5 5.5 0 0 1-5.48-4.7L12.5 21.5Z"
        fill={primaryColor}
      />
      {/* Inisial Toko (dapat diubah lewat pengaturan logo/teks) */}
      <text
        x="32"
        y="46.5"
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize="24"
        fontWeight="700"
        fontFamily="Outfit, Plus Jakarta Sans, system-ui, sans-serif"
      >
        {initial}
      </text>
    </svg>
  );
};
