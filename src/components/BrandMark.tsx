import { useStore } from '../context/StoreContext';

const LOGO_ASSETS = {
  horizontal: {
    light: '/assets/aistudio/Ratiq_violet_hori_c4279181.webp',
    dark: '/assets/aistudio/Ratiq_white_hori_40e1b7b5.webp',
  },
  vertical: {
    light: '/assets/aistudio/Ratiq_voilet_virt_0b0e3c1c.webp',
    dark: '/assets/aistudio/Ratiq_white_virt_44f1642e.webp',
  },
} as const;

type BrandVariant = keyof typeof LOGO_ASSETS;
type BrandSize = 'sm' | 'md' | 'lg';

interface BrandMarkProps {
  variant?: BrandVariant;
  size?: BrandSize;
  className?: string;
}

const SIZE_CLASSES: Record<BrandVariant, Record<BrandSize, string>> = {
  horizontal: {
    sm: 'h-8 w-auto',
    md: 'h-9 sm:h-10 w-auto',
    lg: 'h-11 sm:h-12 w-auto',
  },
  vertical: {
    sm: 'h-16 w-auto',
    md: 'h-20 w-auto',
    lg: 'h-24 sm:h-28 w-auto',
  },
};

/**
 * Official Ratiq (رتق) brand mark.
 * Automatically pairs the violet lockup with light mode and the crisp white
 * lockup with dark mode across horizontal (header) and vertical (footer) slots.
 */
export function BrandMark({
  variant = 'horizontal',
  size = 'md',
  className = '',
}: BrandMarkProps) {
  const { lang, theme } = useStore();
  const isDark = theme === 'dark';
  const src = isDark ? LOGO_ASSETS[variant].dark : LOGO_ASSETS[variant].light;

  return (
    <span className={`inline-flex items-center shrink-0 select-none ${className}`}>
      <img
        src={src}
        alt={lang === 'ar' ? 'رتق' : 'Ratiq'}
        decoding="async"
        draggable={false}
        className={`${SIZE_CLASSES[variant][size]} object-contain ${
          isDark ? 'brightness-0 invert opacity-95' : ''
        }`}
      />
    </span>
  );
}
