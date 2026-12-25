import React from 'react';

interface BrandLogoProps {
  compact?: boolean;
  dark?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ compact = false, dark = false }) => {
  const textColor = dark ? '#FFFFFF' : '#0F1F3D';
  const accentColor = '#0D9488';

  return (
    <div className="flex items-center gap-2" style={{ minWidth: 0 }}>
      <svg
        width="32"
        height="32"
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        style={{ flexShrink: 0 }}
      >
        <rect width="64" height="64" rx="14" fill={dark ? '#1D4ED8' : '#0F1F3D'} />
        <path d="M16 44V20h6v18h11v6H16z" fill="#FFFFFF" />
        <path d="M35 26h13v5.5h-3.8V44h-5.4V31.5H35V26z" fill={dark ? '#5EEAD4' : accentColor} />
        <circle cx="44" cy="19" r="3.5" fill="#38BDF8" />
      </svg>
      {!compact && (
        <div style={{ lineHeight: 1.1 }}>
          <div style={{ fontWeight: 800, fontSize: 17, color: textColor, letterSpacing: '-0.03em' }}>
            Lead<span style={{ color: dark ? '#5EEAD4' : accentColor }}>Track</span>
          </div>
          <div
            style={{
              fontSize: 9.5,
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              color: dark ? 'rgba(255,255,255,0.62)' : '#64748B',
            }}
          >
            CRM Suite
          </div>
        </div>
      )}
    </div>
  );
};
