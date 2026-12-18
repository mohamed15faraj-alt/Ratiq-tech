import type { Currency, Language } from '../types/store';

export function formatMoney(
  priceUsd: number,
  priceLyd: number,
  currency: Currency,
  lang: Language
): string {
  if (currency === 'USD') {
    const formatted = new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(priceUsd);
    return `$${formatted}`;
  }
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.round(priceLyd));
  return lang === 'ar' ? `${formatted} د.ل` : `${formatted} LYD`;
}

export function formatShortDate(iso: string, lang: Language): string {
  try {
    return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-LY' : 'en-GB', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}
