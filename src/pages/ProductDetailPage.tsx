import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  Cpu,
  Plus,
} from 'lucide-react';
import { ProductCard } from '../components/ProductCard';
import { ProductImage } from '../components/ProductImage';
import { useStore } from '../context/StoreContext';
import { getCompatibleCompanions } from '../lib/compatibilityEngine';
import { formatMoney } from '../lib/formatters';
import { CATEGORY_LABELS, t } from '../lib/i18n';
import type { CategoryId } from '../types/store';

type PdpTab = 'specs' | 'compatible';

export function ProductDetailPage() {
  const {
    lang,
    currency,
    catalog,
    selectedProductSku,
    navigate,
    addToCart,
    profile,
    toggleSavedSku,
  } = useStore();

  const product = useMemo(
    () =>
      catalog.find((p) => p.itemCode === selectedProductSku) || catalog[0],
    [catalog, selectedProductSku]
  );

  const [selectedVariantId, setSelectedVariantId] = useState<string | undefined>(
    product?.variants?.[0]?.id
  );
  const [activeTab, setActiveTab] = useState<PdpTab>('specs');
  const [compatCategoryFilter, setCompatCategoryFilter] =
    useState<CategoryId>('all');

  useEffect(() => {
    setSelectedVariantId(product?.variants?.[0]?.id);
    setCompatCategoryFilter('all');
  }, [product?.itemCode, product?.variants]);

  const compatibleCompanions = useMemo(
    () => (product ? getCompatibleCompanions(product, catalog) : []),
    [product, catalog]
  );

  const companionCategories = useMemo(
    () =>
      Array.from(
        new Set(compatibleCompanions.map((entry) => entry.item.category))
      ),
    [compatibleCompanions]
  );

  const visibleCompanions = useMemo(
    () =>
      compatCategoryFilter === 'all'
        ? compatibleCompanions
        : compatibleCompanions.filter(
            (entry) => entry.item.category === compatCategoryFilter
          ),
    [compatibleCompanions, compatCategoryFilter]
  );

  if (!product) {
    return (
      <main className="max-w-[1360px] mx-auto px-4 sm:px-6 pt-12">
        <div className="bg-surface border border-hairline rounded-lg py-16 px-6 text-center space-y-4">
          <h1 className="text-xl font-bold text-ink-primary">
            {lang === 'ar' ? 'لا يوجد منتج محدد' : 'No Product Available'}
          </h1>
          <p className="text-sm text-ink-secondary max-w-md mx-auto">
            {lang === 'ar'
              ? 'قم بربط نظام ERPNext لعرض تفاصيل المنتجات والمخزون المباشر.'
              : 'Connect your ERPNext inventory to display live product specifications and pricing.'}
          </p>
          <button
            type="button"
            onClick={() => navigate('catalog')}
            className="inline-flex items-center gap-1.5 h-10 px-5 rounded-md bg-accent hover:bg-accent-hover text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />
            <span>{t(lang, 'backToCatalog')}</span>
          </button>
        </div>
      </main>
    );
  }

  const activeVariant = selectedVariantId
    ? product.variants?.find((v) => v.id === selectedVariantId)
    : undefined;

  const finalUsd = product.priceUsd + (activeVariant?.priceDeltaUsd || 0);
  const finalLyd = product.priceLyd + (activeVariant?.priceDeltaLyd || 0);
  const effectiveStock = activeVariant ? activeVariant.stockQty : product.stockQty;
  const isSaved = profile.savedSkus.includes(product.itemCode);

  const title = lang === 'ar' ? product.nameAr : product.nameEn;

  return (
    <main className="max-w-[1360px] mx-auto px-4 sm:px-6 pt-6 space-y-10">
      {/* Breadcrumb Back Navigation */}
      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
        <button
          type="button"
          onClick={() => navigate('catalog')}
          className="inline-flex items-center gap-1.5 font-semibold text-ink-primary hover:text-accent-text cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />
          <span>{t(lang, 'backToCatalog')}</span>
        </button>
        <span aria-hidden="true">/</span>
        <span>{CATEGORY_LABELS[product.category][lang]}</span>
        <span aria-hidden="true">/</span>
        <span className="font-mono-tech">{product.itemCode}</span>
      </div>

      {/* Contiguous 2-Column Purchase Module */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Sticky Product Studio Media */}
        <div className="lg:col-span-6 lg:sticky lg:top-20 space-y-4">
          <div className="rounded-lg overflow-hidden border border-hairline bg-surface">
            <ProductImage src={product.image} alt={title} aspectClass="aspect-[4/3]" />
          </div>
        </div>

        {/* Right: Contiguous Purchase Module */}
        <div className="lg:col-span-6 bg-surface border border-hairline rounded-lg p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3 text-xs text-ink-secondary">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-ink-primary">
                  {product.brand}
                </span>
                <span aria-hidden="true">·</span>
                <span>{CATEGORY_LABELS[product.category][lang]}</span>
              </div>
              <span className="font-mono-tech">{product.itemCode}</span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold text-ink-primary leading-tight">
              {title}
            </h1>

            <p className="text-sm leading-relaxed text-ink-secondary pt-1">
              {lang === 'ar' ? product.shortDescAr : product.shortDescEn}
            </p>
          </div>

          {/* Variant Selector */}
          {product.variants && product.variants.length > 0 && (
            <div className="space-y-2 pt-4 border-t border-hairline">
              <div className="text-xs font-semibold text-ink-primary">
                {t(lang, 'variantLabel')}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {product.variants.map((variant) => {
                  const selected = variant.id === selectedVariantId;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      onClick={() => setSelectedVariantId(variant.id)}
                      className={`p-3 rounded-md border text-start transition-colors cursor-pointer ${
                        selected
                          ? 'border-accent bg-accent/10'
                          : 'border-hairline hover:border-ink-secondary'
                      }`}
                    >
                      <div className="text-xs font-semibold text-ink-primary">
                        {lang === 'ar' ? variant.labelAr : variant.labelEn}
                      </div>
                      <div className="text-[11px] font-mono-tech text-ink-secondary mt-0.5 tabular-nums">
                        {formatMoney(
                          product.priceUsd + variant.priceDeltaUsd,
                          product.priceLyd + variant.priceDeltaLyd,
                          currency,
                          lang
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Price & Stock Block */}
          <div className="pt-4 border-t border-hairline flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="text-xs text-ink-secondary mb-1">
                {effectiveStock > 0 ? (
                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                    {t(lang, 'inStock')} · {effectiveStock}{' '}
                    {t(lang, 'unitsLeft')}
                  </span>
                ) : (
                  <span className="text-red-600 dark:text-red-400 font-semibold">
                    {t(lang, 'outOfStock')}
                  </span>
                )}
              </div>
              <div className="font-mono-tech text-3xl font-bold text-ink-primary tabular-nums">
                {formatMoney(finalUsd, finalLyd, currency, lang)}
              </div>
            </div>

            <button
              type="button"
              onClick={() => toggleSavedSku(product.itemCode)}
              className={`inline-flex items-center gap-1.5 h-10 px-3.5 rounded-md border text-xs font-semibold transition-colors cursor-pointer ${
                isSaved
                  ? 'border-accent text-accent-text bg-accent/10'
                  : 'border-hairline text-ink-primary hover:bg-subtle'
              }`}
            >
              {isSaved ? (
                <Check className="w-4 h-4" />
              ) : (
                <Bookmark className="w-4 h-4" />
              )}
              <span>{isSaved ? t(lang, 'savedPart') : t(lang, 'savePart')}</span>
            </button>
          </div>

          {/* Primary Actions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              disabled={effectiveStock <= 0}
              onClick={() => addToCart(product.itemCode, activeVariant?.id, 1)}
              className="h-12 px-5 rounded-md bg-accent text-white text-sm font-semibold hover:bg-accent-hover disabled:opacity-40 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t(lang, 'addToCart')}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                navigate('catalog', {
                  preset: {
                    category: 'all',
                    search: '',
                    referenceSku: product.itemCode,
                  },
                })
              }
              className="h-12 px-4 rounded-md border border-hairline text-ink-primary text-xs sm:text-sm font-semibold hover:bg-subtle inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Cpu className="w-4 h-4 text-accent-text" />
              <span>
                {lang === 'ar'
                  ? 'تصفية المتجر حسب التوافق'
                  : 'Filter Catalog by Compatibility'}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Product Sub-Tabs: Specs Table | Compatible Hardware */}
      <section className="space-y-6">
        <div
          role="tablist"
          className="flex items-center gap-6 border-b border-hairline overflow-x-auto"
        >
          {(
            [
              { id: 'specs', label: t(lang, 'pdpTabSpecs') },
              {
                id: 'compatible',
                label: `${t(lang, 'pdpTabCompat')} (${compatibleCompanions.length})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`pb-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === tab.id
                  ? 'border-accent text-ink-primary'
                  : 'border-transparent text-ink-secondary hover:text-ink-primary'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab 1: Technical Specifications Table */}
        {activeTab === 'specs' && (
          <div className="bg-surface border border-hairline rounded-lg overflow-hidden">
            <table className="w-full text-start border-collapse text-sm">
              <tbody className="divide-y divide-hairline">
                {product.specs.map((spec) => (
                  <tr key={spec.labelEn}>
                    <th className="w-2/5 sm:w-1/3 py-3.5 px-5 text-start font-semibold text-ink-secondary bg-subtle">
                      {lang === 'ar' ? spec.labelAr : spec.labelEn}
                    </th>
                    <td className="py-3.5 px-5 font-mono-tech text-ink-primary">
                      {lang === 'ar' ? spec.valueAr : spec.valueEn}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 2: Live Compatible Hardware (powered by shared compatibility engine) */}
        {activeTab === 'compatible' && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-sm text-ink-secondary">
                {t(lang, 'pdpCompatIntro')}
              </p>

              {companionCategories.length > 1 && (
                <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-md bg-subtle border border-hairline">
                  <button
                    type="button"
                    onClick={() => setCompatCategoryFilter('all')}
                    className={`px-2.5 py-1 text-xs font-semibold rounded cursor-pointer ${
                      compatCategoryFilter === 'all'
                        ? 'bg-surface text-ink-primary'
                        : 'text-ink-secondary'
                    }`}
                  >
                    {t(lang, 'compatAll')}
                  </button>
                  {companionCategories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCompatCategoryFilter(cat)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded cursor-pointer ${
                        compatCategoryFilter === cat
                          ? 'bg-surface text-ink-primary'
                          : 'text-ink-secondary'
                      }`}
                    >
                      {CATEGORY_LABELS[cat][lang]}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {visibleCompanions.length === 0 ? (
              <div className="p-8 rounded-lg bg-surface border border-hairline text-sm text-ink-secondary">
                {t(lang, 'pdpNoCompat')}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {visibleCompanions.map(({ item, evaluation }) => (
                  <ProductCard
                    key={item.itemCode}
                    item={item}
                    compatibilityNote={evaluation}
                  />
                ))}
              </div>
            )}
          </div>
        )}

      </section>
    </main>
  );
}
