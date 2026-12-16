import React from 'react';

interface IconProps {
  className?: string;
  size?: number;
}

const baseProps = (size = 20, className = '') => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  className: `ic ${className}`.trim(),
  'aria-hidden': true as const,
});

export const IconBrandMark: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="4" fill="currentColor" stroke="none" />
  </svg>
);

export const IconMic: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0" />
    <path d="M12 18v3" />
    <path d="M9 21h6" />
  </svg>
);

export const IconCamera: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
    <circle cx="12" cy="14" r="3.5" />
  </svg>
);

export const IconCheck: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

export const IconHand: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M7 12V6a1 1 0 0 1 2 0v5" />
    <path d="M9 11V4.5a1 1 0 0 1 2 0V11" />
    <path d="M11 11V5.5a1 1 0 0 1 2 0V11" />
    <path d="M13 11V7.5a1 1 0 0 1 2 0V14a5 5 0 0 1-5 5H9a5 5 0 0 1-4.5-2.8L3 13a1.2 1.2 0 0 1 2-1.2L7 14" />
  </svg>
);

export const IconSend: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M4 12L20 4l-4 16-4.5-5.5L4 12z" />
  </svg>
);

export const IconPlus: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export const IconDiff: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="3" y="4" width="7" height="16" rx="1" />
    <rect x="14" y="4" width="7" height="16" rx="1" />
  </svg>
);

export const IconSpark: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z" />
  </svg>
);

export const IconExternal: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M14 4h6v6" />
    <path d="M10 14L20 4" />
    <path d="M19 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h6" />
  </svg>
);

export const IconTool: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.3 2.3-2-2 2.3-2.3z" />
  </svg>
);

export const IconShieldCheck: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z" />
    <path d="M9 12l2 2 4-4" />
  </svg>
);

export const IconDoc: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M6 3h8l4 4v14H6z" />
    <path d="M14 3v4h4" />
    <path d="M9 12h6M9 16h6" />
  </svg>
);

export const IconImage: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <circle cx="8.5" cy="9.5" r="1.5" />
    <path d="M21 16l-5-5-6 6-3-3-4 4" />
  </svg>
);

export const IconClose: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

export const IconMap: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <circle cx="6" cy="6" r="2.5" />
    <circle cx="12" cy="12" r="2.5" />
    <circle cx="18" cy="18" r="2.5" />
    <path d="M8 8l2 2M14 14l2 2" />
  </svg>
);

export const IconChat: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M4 5h16v11H9l-5 4V5z" />
  </svg>
);

export const IconCard: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="4" y="4" width="16" height="16" rx="2" />
    <path d="M8 9h8M8 13h5" />
  </svg>
);

export const IconStage: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <circle cx="9" cy="9" r="3" />
    <path d="M4 19a5 5 0 0 1 10 0" />
    <path d="M16 7h4M16 11h4" />
  </svg>
);

export const IconClip: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M15 7l-6.5 6.5a2.1 2.1 0 1 0 3 3L18 10a4.2 4.2 0 0 0-6-6L5.5 10.5a6.3 6.3 0 0 0 9 9L20 14" />
  </svg>
);

export const IconQr: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="3" y="3" width="7" height="7" rx="1" />
    <rect x="14" y="3" width="7" height="7" rx="1" />
    <rect x="3" y="14" width="7" height="7" rx="1" />
    <path d="M14 14h3v3h-3zM19 14h2M14 19h2M18 19h3v2" />
  </svg>
);

export const IconLock: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </svg>
);

export const IconCpu: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="6" y="6" width="12" height="12" rx="2" />
    <rect x="9" y="9" width="6" height="6" />
    <path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" />
  </svg>
);

export const IconTarget: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="5" />
    <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
  </svg>
);

export const IconUserTwin: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="8" r="3.5" strokeDasharray="3 2" />
    <path d="M5 20a7 7 0 0 1 14 0" strokeDasharray="3 2" />
  </svg>
);

export const IconEye: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

export const IconEyeOff: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M3 3l18 18" />
    <path d="M10.6 10.6a2.5 2.5 0 0 0 3.4 3.4" />
    <path d="M9.4 5.3A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.3 4.3" />
    <path d="M6.2 6.2A17.7 17.7 0 0 0 2 12s3.5 7 10 7a10.4 10.4 0 0 0 4.8-1.1" />
  </svg>
);

export const IconGrid: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="3" y="3" width="7" height="7" rx="1.5" />
    <rect x="14" y="3" width="7" height="7" rx="1.5" />
    <rect x="3" y="14" width="7" height="7" rx="1.5" />
    <rect x="14" y="14" width="7" height="7" rx="1.5" />
  </svg>
);

export const IconRadar: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="5" strokeDasharray="2 2" />
    <path d="M12 12l5.5-5.5" />
    <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
  </svg>
);

export const IconRefresh: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M21 12a9 9 0 0 1-15.4 6.4L3 16" />
    <path d="M3 12a9 9 0 0 1 15.4-6.4L21 8" />
    <path d="M3 20v-4h4" />
    <path d="M21 4v4h-4" />
  </svg>
);

export const IconBook: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5V5.5z" />
    <path d="M8 7h8M8 11h6" />
  </svg>
);

export const IconChevronDown: React.FC<IconProps> = ({ size, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M6 9l6 6 6-6" />
  </svg>
);
