import React from 'react';

interface IconProps {
  size?: number;
  className?: string;
}

const baseProps = (size: number, className?: string): React.SVGProps<SVGSVGElement> => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  className,
});

export const IconPhotoAperture: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="3.2" />
    <path d="M14.3 8.1L19.4 10" />
    <path d="M9.7 15.9L4.6 14" />
    <path d="M15.8 14.2L12.6 19.6" />
    <path d="M8.2 9.8L11.4 4.4" />
  </svg>
);

export const IconMeteoVane: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M3 8.5h11a2.5 2.5 0 1 0-2.4-3.1" />
    <path d="M3 13h15a2.5 2.5 0 1 1-2.2 3.7" />
    <path d="M3 17.5h7.5a2 2 0 1 0-1.9 2.5" />
    <circle cx="18.5" cy="6.5" r="2" />
  </svg>
);

export const IconOrbitSatellite: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg {...baseProps(size, className)}>
    <ellipse cx="12" cy="12" rx="10" ry="4.4" transform="rotate(-28 12 12)" />
    <circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="none" />
    <circle cx="18.6" cy="7.8" r="1.6" />
  </svg>
);

export const IconCrisisDiamond: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M12 2.5L21.5 12 12 21.5 2.5 12 12 2.5Z" />
    <path d="M12 8v5" />
    <circle cx="12" cy="16.2" r="0.8" fill="currentColor" stroke="none" />
  </svg>
);

export const IconVoiceWave: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M4 10v4" />
    <path d="M8 6.5v11" />
    <path d="M12 4v16" />
    <path d="M16 6.5v11" />
    <path d="M20 10v4" />
  </svg>
);

export const IconTelemetryDeck: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M3 10h18" />
    <path d="M9 10v10" />
    <path d="M15 10v10" />
  </svg>
);

export const IconPin: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="12" r="8" />
    <circle cx="12" cy="12" r="2.5" fill="currentColor" stroke="none" />
  </svg>
);

export const IconPause: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M8.5 5.5v13" />
    <path d="M15.5 5.5v13" />
  </svg>
);

export const IconPlay: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg {...baseProps(size, className)}>
    <polygon points="7,5 19,12 7,19" fill="currentColor" stroke="none" />
  </svg>
);

export const IconClose: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M17 7L7 17" />
    <path d="M7 7l10 10" />
  </svg>
);

export const IconChevronLeft: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M14.5 6L8.5 12l6 6" />
  </svg>
);

export const IconChevronRight: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M9.5 6l6 6-6 6" />
  </svg>
);

export const IconCheck: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M5 12.5l4.2 4.3L19 7" />
  </svg>
);

export const IconRefresh: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M20 11a8 8 0 0 0-14.6-4.4L4 8.5" />
    <path d="M4 4v4.5h4.5" />
    <path d="M4 13a8 8 0 0 0 14.6 4.4L20 15.5" />
    <path d="M20 20v-4.5h-4.5" />
  </svg>
);

export const IconBolt: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg {...baseProps(size, className)}>
    <polygon points="13 2 4 14 11.5 14 10.5 22 20 10 12.5 10 13 2" />
  </svg>
);

export const IconSoundOn: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg {...baseProps(size, className)}>
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7" />
    <path d="M18.5 6a8.5 8.5 0 0 1 0 12" />
  </svg>
);

export const IconSoundOff: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg {...baseProps(size, className)}>
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
    <path d="M21 9l-5 6" />
    <path d="M16 9l5 6" />
  </svg>
);

export const IconBriefing: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="12" r="9" />
    <polygon points="10,8.5 16,12 10,15.5" fill="currentColor" stroke="none" />
  </svg>
);

export const IconSliders: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M4 7h16" />
    <path d="M4 17h16" />
    <circle cx="9" cy="7" r="2" fill="currentColor" stroke="none" />
    <circle cx="15" cy="17" r="2" fill="currentColor" stroke="none" />
  </svg>
);

export const IconHistory: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
    <path d="M3 3v5h5" />
    <path d="M12 7v5l3 2" />
  </svg>
);

export const IconWallScreen: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="2.5" y="4" width="19" height="13" rx="2" />
    <path d="M8.5 20.5h7" />
    <path d="M12 17v3.5" />
  </svg>
);

export const IconCameraSnap: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M4 7.5h3l1.5-2.5h7L17 7.5h3a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 20 19.5H4A1.5 1.5 0 0 1 2.5 18V9A1.5 1.5 0 0 1 4 7.5Z" />
    <circle cx="12" cy="13.5" r="3.2" />
  </svg>
);

const orbPaths = {
  sphere: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20M12 2c-6 5-6 15 0 20 6-5 6-15 0-20Z',
  bars: 'M3 19h18M5 15V9h2v6H5ZM11 15V3h2v12h-2ZM17 15V6h2v9h-2Z',
  drum: 'M3 6a9 3 0 1 0 18 0A9 3 0 1 0 3 6Zm0 0v12a9 3 0 0 0 18 0V6M3 12a9 3 0 0 0 18 0',
  wave: 'M2 7q5-4 10 0t10 0M2 12q5-4 10 0t10 0M2 17q5-4 10 0t10 0',
  spiral: 'M11 12a2 2 0 0 1 4 0 4 4 0 0 1-8 0 6 6 0 0 1 12 0 8 8 0 0 1-16 0A10 10 0 0 1 17 3',
  layers: 'm12 3 10 5-10 5L2 8l10-5ZM2 12l10 5 10-5M2 16l10 5 10-5',
  home: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5m4-3a4 4 0 1 0 8 0 4 4 0 1 0-8 0Z',
  down: 'm6 9 6 6 6-6',
  minus: 'M5 12h14',
  plus: 'M5 12h14M12 5v14',
  expand: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  back: 'M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5',
  auto: 'M20 10a8.2 8.2 0 0 0-14-4L3 9m0 0V3m0 6h6M4 14a8.2 8.2 0 0 0 14 4l3-3m0 0v6m0-6h-6',
} as const;

export function OrbGlyph({ name, size = 18 }: { name: keyof typeof orbPaths; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={orbPaths[name]} /></svg>;
}
