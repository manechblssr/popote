"use client";
import type { Category } from "@/lib/types";

interface IconProps {
  size?: number;
  className?: string;
}

function Svg({ size = 20, className, children }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const IconDish = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 13h18" />
    <path d="M5 13a7 7 0 0 0 14 0" />
    <path d="M8 9c0-1.4 1.2-1.6 1.2-3" />
    <path d="M12 8c0-1.4 1.2-1.6 1.2-3" />
    <path d="M16 9c0-1.4 1.2-1.6 1.2-3" />
  </Svg>
);

export const IconCalendar = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
    <path d="M3.5 10h17" />
    <path d="M8 3v4" />
    <path d="M16 3v4" />
  </Svg>
);

export const IconCart = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 7h14l-1.4 11.5a2 2 0 0 1-2 1.75H8.4a2 2 0 0 1-2-1.75L5 7Z" />
    <path d="M9 7a3 3 0 0 1 6 0" />
  </Svg>
);

export const IconCupboard = (p: IconProps) => (
  <Svg {...p}>
    <rect x="4" y="3.5" width="16" height="17" rx="2" />
    <path d="M12 3.5v17" />
    <path d="M9 11v2" />
    <path d="M15 11v2" />
  </Svg>
);

export const IconPlus = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 5v14" />
    <path d="M5 12h14" />
  </Svg>
);

export const IconMinus = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 12h14" />
  </Svg>
);

export const IconX = (p: IconProps) => (
  <Svg {...p}>
    <path d="M18 6 6 18" />
    <path d="m6 6 12 12" />
  </Svg>
);

export const IconCheck = (p: IconProps) => (
  <Svg {...p}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Svg>
);

export const IconSearch = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </Svg>
);

export const IconChevronLeft = (p: IconProps) => (
  <Svg {...p}>
    <path d="m15 6-6 6 6 6" />
  </Svg>
);

export const IconChevronRight = (p: IconProps) => (
  <Svg {...p}>
    <path d="m9 6 6 6-6 6" />
  </Svg>
);

export const IconChevronDown = (p: IconProps) => (
  <Svg {...p}>
    <path d="m6 9 6 6 6-6" />
  </Svg>
);

export const IconArrowRight = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 12h14" />
    <path d="m13 6 6 6-6 6" />
  </Svg>
);

export const IconCopy = (p: IconProps) => (
  <Svg {...p}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </Svg>
);

export const IconEdit = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </Svg>
);

export const IconTrash = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 6h18" />
    <path d="M8 6V4h8v2" />
    <path d="M6 6l1 14h10l1-14" />
  </Svg>
);

export const IconUsers = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="9" cy="8" r="3.25" />
    <path d="M3 19c.6-3.2 2.9-5 6-5s5.4 1.8 6 5" />
    <circle cx="17" cy="9" r="2.25" />
    <path d="M17 14c2.1 0 3.7 1.3 4.2 3.8" />
  </Svg>
);

export const IconSun = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2M12 19.5v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2.5 12h2M19.5 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </Svg>
);

export const IconMoon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z" />
  </Svg>
);

export const IconSend = (p: IconProps) => (
  <Svg {...p}>
    <path d="M21 3 10 14" />
    <path d="M21 3 14.5 21 10 14 3 9.5 21 3Z" />
  </Svg>
);

export const IconBookmark = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 4h12v16l-6-4-6 4V4Z" />
  </Svg>
);

export const IconSliders = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 7h16M4 17h16" />
    <circle cx="9" cy="7" r="2.2" fill="var(--surface)" />
    <circle cx="15" cy="17" r="2.2" fill="var(--surface)" />
  </Svg>
);

export const IconHistory = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
    <path d="M3 3v5h5" />
    <path d="M12 7v5l3 2" />
  </Svg>
);

export const IconTag = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3H5a2 2 0 0 0-2 2v7l9 9 9-9-9-9Z" />
    <circle cx="7.5" cy="7.5" r="1.2" fill="currentColor" stroke="none" />
  </Svg>
);

export function CategoryIcon({ category, size = 16 }: { category: Category; size?: number }) {
  switch (category) {
    case "fruits_legumes":
      return (
        <Svg size={size}>
          <path d="M12 20c4.5 0 7-3.5 7-8 0-3-2-5-4.5-5-1.2 0-2 .6-2.5 1.2C11.5 7.6 10.7 7 9.5 7 7 7 5 9 5 12c0 4.5 2.5 8 7 8Z" />
          <path d="M12 7c.2-2 1.5-3.5 3.5-4" />
        </Svg>
      );
    case "viandes_poissons":
      return (
        <Svg size={size}>
          <path d="M19.5 12c-2.5 3.5-6.5 5-10.5 3.5L4.5 18l1.2-4.2L4.5 9.5 9 11c4-1.5 8 0 10.5 1Z" />
          <circle cx="15" cy="11.5" r="0.8" fill="currentColor" stroke="none" />
        </Svg>
      );
    case "frais":
      return (
        <Svg size={size}>
          <path d="M4 14.5 14 6l6 8.5v4.5H4v-4.5Z" />
          <circle cx="10" cy="15.5" r="1" />
          <circle cx="15" cy="16" r="1.2" />
        </Svg>
      );
    case "epicerie":
      return (
        <Svg size={size}>
          <rect x="6" y="7" width="12" height="13" rx="2.5" />
          <path d="M8 4h8v3H8Z" />
          <path d="M6 12h12" />
        </Svg>
      );
    case "boulangerie":
      return (
        <Svg size={size}>
          <path d="M4 14c0-4 3.5-7 8-7s8 3 8 7c0 2-1.5 3.5-3.5 3.5h-9C5.5 17.5 4 16 4 14Z" />
          <path d="M9 8.5 10.5 12M13 8l1.5 3.5" />
        </Svg>
      );
    case "surgeles":
      return (
        <Svg size={size}>
          <path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9" />
        </Svg>
      );
    default:
      return <IconTag size={size} />;
  }
}
