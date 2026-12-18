import { Heart, Plus } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatMoney } from '../lib/formatters';
import { CATEGORY_LABELS, t } from '../lib/i18n';
import { resolveItemGroup } from '../lib/itemGroupHelpers';
import type { CatalogItem, CompatibilityEvaluation } from '../types/store';
import { ProductImage } from './ProductImage';

interface ProductCardProps {
  item: CatalogItem;
  compatibilityNote?: CompatibilityEvaluation;
}

export function ProductCard({ item, compatibilityNote }: ProductCardProps) {
  const { lang, currency, itemGroups, navigate, addToCart, profile, toggleSavedSku } =
    useStore();

  const title = lang === 'ar' ? item.nameAr : item.nameEn;
  const resolvedGroup = resolveItemGroup(item, itemGroups);
  const catLabel = resolvedGroup
    ? lang === 'ar'
      ? resolvedGroup.nameAr
      : resolvedGroup.nameEn
    : CATEGORY_LABELS[item.category][lang];
  const topSpecs = item.specs.slice(0, 2);
  const isWishlisted = profile.savedSkus.includes(item.itemCode);

  const stockState =
    item.stockQty <= 0
      ? {
          text: t(lang, 'outOfStock'),
          cls: 'text-red-600 dark:text-red-400',
        }
      : item.stockQty <= 6
      ? {
          text: `${t(lang, 'lowStock')} (${item.stockQty})`,
          cls: 'text-amber-700 dark:text-amber-400',
        }
      : {
          text: t(lang, 'inStock'),
          cls: 'text-emerald-700 dark:text-emerald-400',
        };

  const matchReason =
    compatibilityNote?.matchedRules &&
    (lang === 'ar'
      ? compatibilityNote.reasonsAr[0]
      : compatibilityNote.reasonsEn[0]);

  return (
    <article className="group relative flex flex-col bg-surface border border-hairline rounded-lg overflow-hidden transition-transform duration-150 ease-out hover:-translate-y-0.5">
      <div className="relative">
        <button
          type="button"
          onClick={() => navigate('product', { sku: item.itemCode })}
          className="block w-full text-start focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
        >
          <ProductImage
            src={item.image}
            alt={title}
            aspectClass="aspect-[4/3]"
            className="border-b border-hairline group-hover:[&_img]:scale-[1.02]"
          />
        </button>

        {/* Wishlist toggle directly synced with Header Wishlist drawer */}
        <button
          type="button"
          onClick={() => toggleSavedSku(item.itemCode)}
          aria-label={isWishlisted ? t(lang, 'savedPart') : t(lang, 'savePart')}
          className={`absolute top-2.5 end-2.5 w-8 h-8 rounded-md border flex items-center justify-center transition-colors cursor-pointer ${
            isWishlisted
              ? 'bg-surface border-accent text-accent-text'
              : 'bg-surface/90 border-hairline text-ink-secondary hover:text-ink-primary'
          }`}
        >
          <Heart
            className={`w-4 h-4 ${isWishlisted ? 'fill-current' : ''}`}
            aria-hidden="true"
          />
        </button>
      </div>

      <div className="p-4 flex flex-col flex-1">
        {/* Unboxed technical metadata row (zero pills) */}
        <div className="flex items-center justify-between gap-2 text-xs text-ink-secondary mb-1.5">
          <div className="flex items-center gap-1.5 min-w-0 truncate">
            <span className="font-semibold text-ink-primary">
              {item.brand}
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{catLabel}</span>
          </div>
          <span className="font-mono-tech text-[11px] shrink-0">
            {item.itemCode}
          </span>
        </div>

        {/* Title */}
        <button
          type="button"
          onClick={() => navigate('product', { sku: item.itemCode })}
          className="text-start text-[15px] font-semibold leading-snug text-ink-primary hover:text-accent-text transition-colors line-clamp-2 mb-2.5 cursor-pointer"
        >
          {title}
        </button>

        {/* Key inline technical specs */}
        <div className="text-xs text-ink-secondary space-y-1 mb-3">
          {topSpecs.map((spec) => (
            <div
              key={spec.labelEn}
              className="flex items-center justify-between gap-2 border-b border-dashed border-hairline pb-1 last:border-0 last:pb-0"
            >
              <span className="text-ink-secondary truncate">
                {lang === 'ar' ? spec.labelAr : spec.labelEn}
              </span>
              <span className="font-mono-tech text-ink-primary truncate">
                {lang === 'ar' ? spec.valueAr : spec.valueEn}
              </span>
            </div>
          ))}
        </div>

        {/* Compatibility match reason when Compatibility Filter is active */}
        {matchReason && (
          <div className="text-xs font-medium text-accent-text mb-3 truncate">
            {t(lang, 'compatibleBadge')} · {matchReason}
          </div>
        )}

        {/* Baseline-aligned Price & Action Footer */}
        <div className="mt-auto pt-3 border-t border-hairline flex items-end justify-between gap-3">
          <div>
            <div className={`text-[11px] font-semibold mb-0.5 ${stockState.cls}`}>
              {stockState.text}
              {item.onSale && (
                <span className="text-accent-text">
                  {' · '}
                  {lang === 'ar' ? 'عرض' : 'Sale'}
                </span>
              )}
            </div>
            <div className="flex items-baseline gap-2">
              <span className="font-mono-tech text-base font-bold text-ink-primary tabular-nums">
                {formatMoney(item.priceUsd, item.priceLyd, currency, lang)}
              </span>
              {item.onSale &&
                item.originalPriceUsd &&
                item.originalPriceLyd && (
                  <span className="font-mono-tech text-xs text-ink-secondary/65 line-through tabular-nums">
                    {formatMoney(
                      item.originalPriceUsd,
                      item.originalPriceLyd,
                      currency,
                      lang
                    )}
                  </span>
                )}
            </div>
          </div>

          <button
            type="button"
            disabled={item.stockQty <= 0}
            onClick={() => addToCart(item.itemCode)}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-md bg-accent text-white text-xs font-semibold hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{t(lang, 'addToCart')}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
