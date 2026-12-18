import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Cpu,
  Minus,
  Plus,
  Share2,
  ShoppingCart,
  X,
  ZoomIn,
} from 'lucide-react';
import { ProductCard } from '../components/ProductCard';
import { StoreLink } from '../components/StoreLink';
import { useStore } from '../context/StoreContext';
import { getCompatibleCompanions } from '../lib/compatibilityEngine';
import { formatMoney } from '../lib/formatters';
import { CATEGORY_LABELS, t } from '../lib/i18n';
import {
  categoryToItemGroupSlug,
  resolveItemGroup,
} from '../lib/itemGroupHelpers';
import {
  getComputerHighlights,
  getPdpGroup,
  getPdpKeySpecs,
  getPdpSpecSections,
} from '../lib/pdpSpecConfig';
import { buildProductUrl, parseLocation } from '../lib/router';
import type { CategoryId, ItemVariant } from '../types/store';

type PdpTabId = 'specs' | 'compatible' | 'overview';

const WHATSAPP_NUMBER = '218910848873';

function whatsappHref(message: string): string {
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}

function stockBadge(
  lang: 'en' | 'ar',
  hasPrice: boolean,
  inStock: boolean
) {
  if (!hasPrice) return null;
  if (inStock) {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
        {t(lang, 'inStock')}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-red-600 dark:text-red-400">
      <span className="w-1.5 h-1.5 rounded-full bg-red-600 dark:bg-red-400" />
      {t(lang, 'outOfStock')}
    </span>
  );
}

export function ProductDetailPage() {
  const {
    lang,
    currency,
    catalog,
    isLoadingCatalog,
    selectedProductSku,
    itemGroups,
    navigate,
    addToCart,
    profile,
    toggleSavedSku,
    showToast,
  } = useStore();

  const initialRoute = useMemo(
    () => parseLocation(window.location.pathname, window.location.search),
    []
  );

  const product = useMemo(() => {
    const sku = (selectedProductSku || '').trim();
    if (!sku) return undefined;
    return (
      catalog.find((p) => p.itemCode === sku) ||
      catalog.find((p) => p.itemCode.toLowerCase() === sku.toLowerCase())
    );
  }, [catalog, selectedProductSku]);

  const [selectedVariantId, setSelectedVariantId] = useState<string | undefined>(
    undefined
  );
  const [activeTab, setActiveTab] = useState<PdpTabId>(
    initialRoute.pdpTab === 'compatible' ? 'compatible' : 'specs'
  );
  const [compatCategoryFilter, setCompatCategoryFilter] =
    useState<CategoryId>('all');
  const [quantity, setQuantity] = useState(1);
  const [keySpecsExpanded, setKeySpecsExpanded] = useState(false);
  const [activeImage, setActiveImage] = useState('');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Set<string>>(new Set());

  const galleryImages = useMemo(() => {
    if (!product) return [];
    const candidates =
      product.images && product.images.length > 0
        ? product.images
        : [product.image];
    return Array.from(new Set(candidates.filter(Boolean)));
  }, [product]);

  const resolvedGroup = useMemo(
    () => (product ? resolveItemGroup(product, itemGroups) : undefined),
    [product, itemGroups]
  );

  const primaryGroupName = resolvedGroup
    ? lang === 'ar'
      ? resolvedGroup.nameAr
      : resolvedGroup.nameEn
    : undefined;

  const keySpecs = useMemo(
    () => (product ? getPdpKeySpecs(product, primaryGroupName) : []),
    [product, primaryGroupName]
  );

  const specSections = useMemo(
    () => (product ? getPdpSpecSections(product) : []),
    [product]
  );

  const pdpGroup = product ? getPdpGroup(product) : 'other';

  const compatibleCompanions = useMemo(
    () => (product ? getCompatibleCompanions(product, catalog) : []),
    [product, catalog]
  );

  useEffect(() => {
    if (!product) return;
    const fromUrl = initialRoute.variantId
      ? product.variants?.find((v) => v.id === initialRoute.variantId)
      : undefined;
    setSelectedVariantId(fromUrl?.id ?? product.variants?.[0]?.id);
    setCompatCategoryFilter('all');
    setQuantity(1);
    setKeySpecsExpanded(false);
  }, [product?.itemCode, product?.variants, initialRoute.variantId]);

  useEffect(() => {
    setActiveImage(galleryImages[0] || '');
    setFailedImages(new Set());
  }, [product?.itemCode, galleryImages]);

  // Keep the address bar in sync with the selected variant and active tab so
  // copying the URL shares the exact configuration.
  useEffect(() => {
    if (!product) return;
    if (product.variants && product.variants.length > 0 && !selectedVariantId) {
      return;
    }
    const defaultVariantId = product.variants?.[0]?.id;
    const urlVariantId =
      selectedVariantId && selectedVariantId !== defaultVariantId
        ? selectedVariantId
        : undefined;
    const url = buildProductUrl(product.itemCode, {
      variantId: urlVariantId,
      tab:
        activeTab === 'compatible'
          ? 'compatible'
          : activeTab === 'specs'
          ? 'specs'
          : undefined,
    });
    const current = `${window.location.pathname}${window.location.search}`;
    if (current !== url) window.history.replaceState({}, '', url);
  }, [product?.itemCode, selectedVariantId, activeTab]);

  // Never leave the user on a tab whose content disappeared after a reload.
  useEffect(() => {
    if (!product) return;
    if (activeTab === 'specs' && specSections.length === 0) {
      setActiveTab(compatibleCompanions.length ? 'compatible' : 'overview');
    } else if (
      activeTab === 'compatible' &&
      compatibleCompanions.length === 0
    ) {
      setActiveTab(specSections.length ? 'specs' : 'overview');
    }
  }, [product, activeTab, specSections.length, compatibleCompanions.length]);

  useEffect(() => {
    if (lightboxIndex === null) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLightboxIndex(null);
      if (event.key === 'ArrowRight') {
        setLightboxIndex((current) =>
          current === null
            ? current
            : (current + 1) % Math.max(galleryImages.length, 1)
        );
      }
      if (event.key === 'ArrowLeft') {
        setLightboxIndex((current) =>
          current === null
            ? current
            : (current - 1 + galleryImages.length) %
              Math.max(galleryImages.length, 1)
        );
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [lightboxIndex, galleryImages.length]);

  const copyText = async (value: string, field: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = value;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedField(field);
      window.setTimeout(
        () => setCopiedField((current) => (current === field ? null : current)),
        1800
      );
      showToast(t(lang, 'copied'));
    } catch {
      showToast(lang === 'ar' ? 'تعذر النسخ' : 'Could not copy');
    }
  };

  const copyShareUrl = async (url: string) => {
    await copyText(url, 'share');
    showToast(t(lang, 'toastLinkCopied'));
  };

  if (!product) {
    if (isLoadingCatalog) {
      return (
        <main className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-3 space-y-6 animate-pulse">
          <div className="h-3 w-56 rounded bg-subtle" />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 aspect-[4/3] rounded-md bg-subtle border border-hairline" />
            <div className="lg:col-span-5 space-y-3">
              <div className="h-3 w-24 rounded bg-subtle" />
              <div className="h-6 w-3/4 rounded bg-subtle" />
              <div className="h-4 w-full rounded bg-subtle" />
              <div className="h-4 w-5/6 rounded bg-subtle" />
              <div className="h-10 w-40 rounded bg-subtle" />
            </div>
            <div className="lg:col-span-2 h-56 rounded-md bg-subtle border border-hairline" />
          </div>
          <p className="text-center text-xs text-ink-secondary">
            {t(lang, 'loadingProduct')}
          </p>
        </main>
      );
    }

    return (
      <main className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-12">
        <div className="bg-surface border border-hairline rounded-md py-16 px-6 text-center space-y-4">
          <h1 className="text-xl font-bold text-ink-primary">
            {t(lang, 'productNotFoundTitle')}
          </h1>
          <p className="text-sm text-ink-secondary max-w-md mx-auto">
            {t(lang, 'productNotFoundDesc')}
          </p>
          {selectedProductSku && (
            <p className="text-xs font-mono-tech text-ink-secondary">
              {selectedProductSku}
            </p>
          )}
          <StoreLink
            page="catalog"
            className="inline-flex items-center gap-1.5 h-10 px-5 rounded-md bg-accent hover:bg-accent-hover text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />
            <span>{t(lang, 'backToCatalog')}</span>
          </StoreLink>
        </div>
      </main>
    );
  }

  const activeVariant: ItemVariant | undefined = selectedVariantId
    ? product.variants?.find((v) => v.id === selectedVariantId)
    : undefined;

  const finalUsd = product.priceUsd + (activeVariant?.priceDeltaUsd || 0);
  const finalLyd = product.priceLyd + (activeVariant?.priceDeltaLyd || 0);
  const effectiveStock = activeVariant
    ? activeVariant.stockQty
    : product.stockQty;
  const hasPrice = finalUsd > 0 || finalLyd > 0;
  const inStock = effectiveStock > 0;
  const isSaved = profile.savedSkus.includes(product.itemCode);

  const rawName = lang === 'ar' ? product.nameAr : product.nameEn;
  const brandName = product.brand?.trim() || '';
  const nameIncludesBrand =
    brandName.length > 0 &&
    rawName.toLowerCase().includes(brandName.toLowerCase());
  const baseTitle = nameIncludesBrand
    ? rawName
    : `${brandName} ${rawName}`.trim();

  let title = baseTitle;
  if (pdpGroup === 'computer') {
    const highlights = getComputerHighlights(product);
    const nameLower = baseTitle.toLowerCase();
    const hasCpuMention = /(intel|amd|ryzen|core|celeron|pentium|xeon|snapdragon|apple m\d)/.test(
      nameLower
    );
    const hasMemoryMention = /\b\d+\s*gb\b/.test(nameLower);
    const hasStorageMention =
      /\b\d+\s*(?:gb|tb)\b/.test(nameLower) &&
      /(ssd|hdd|nvme|emmc|storage)/.test(nameLower);
    const hasScreenMention = /\b\d{1,2}(?:\.\d)?\s*(?:inch|inches|"|”)/.test(
      nameLower
    );
    const additions = [
      { value: highlights.processor, present: hasCpuMention },
      { value: highlights.memory, present: hasMemoryMention },
      { value: highlights.storage, present: hasStorageMention },
      { value: highlights.screen, present: hasScreenMention },
    ]
      .filter((entry) => entry.value && !entry.present)
      .map((entry) => entry.value?.[lang] || '')
      .filter(Boolean)
      .filter(
        (value) => !baseTitle.toLowerCase().includes(value.toLowerCase())
      );
    if (additions.length) {
      title = `${baseTitle} — ${additions.join(' · ')}`;
    }
  }

  const rawDescription =
    lang === 'ar' ? product.shortDescAr : product.shortDescEn;
  const description =
    rawDescription &&
    rawDescription.trim() &&
    !title.toLowerCase().includes(rawDescription.trim().toLowerCase())
      ? rawDescription.trim()
      : '';

  const skuSpec = product.specs.find(
    (spec) => spec.labelEn.toLowerCase() === 'part number (mpn)'
  );
  const conditionSpec = product.specs.find(
    (spec) => spec.labelEn.toLowerCase() === 'condition'
  );
  const mpn = skuSpec?.valueEn?.trim() || '';
  const condition = conditionSpec
    ? lang === 'ar'
      ? conditionSpec.valueAr
      : conditionSpec.valueEn
    : '';

  const shareVariantId =
    activeVariant && activeVariant.id !== product.variants?.[0]?.id
      ? activeVariant.id
      : undefined;
  const shareUrl = `${window.location.origin}${buildProductUrl(
    product.itemCode,
    { variantId: shareVariantId }
  )}`;

  const whatsappMessage = `${title}\nSKU: ${product.itemCode}\n${shareUrl}`;
  const salesWhatsAppUrl = whatsappHref(whatsappMessage);
  const shareWhatsAppUrl = `https://wa.me/?text=${encodeURIComponent(
    `${title}\n${shareUrl}`
  )}`;

  const breadcrumbGroupSlug =
    resolvedGroup?.slug || categoryToItemGroupSlug(product.category);
  const categoryLabel = CATEGORY_LABELS[product.category][lang];
  const groupLabel = resolvedGroup
    ? lang === 'ar'
      ? resolvedGroup.nameAr
      : resolvedGroup.nameEn
    : '';

  const scrollToTabs = (tab: PdpTabId) => {
    setActiveTab(tab);
    window.setTimeout(() => {
      document
        .getElementById('pdp-tabs')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 0);
  };

  const scrollToInfo = (section: 'delivery' | 'warranty') => {
    setActiveTab('overview');
    window.setTimeout(() => {
      document
        .getElementById(`pdp-overview-${section}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 0);
  };

  const openLightbox = (index: number) => {
    if (!galleryImages.length) return;
    setLightboxIndex(Math.max(0, Math.min(index, galleryImages.length - 1)));
  };

  const moveLightbox = (direction: 1 | -1) => {
    setLightboxIndex((current) => {
      if (current === null) return current;
      const total = galleryImages.length;
      return (current + direction + total) % total;
    });
  };

  const markImageFailed = (src: string) => {
    setFailedImages((current) => {
      const next = new Set(current);
      next.add(src);
      return next;
    });
  };

  const mainImageFailed = !activeImage || failedImages.has(activeImage);
  const visibleThumbnails = galleryImages.slice(0, 5);
  const hiddenThumbnailCount = Math.max(0, galleryImages.length - 5);

  const compatibleCompanionCategories = Array.from(
    new Set(compatibleCompanions.map((entry) => entry.item.category))
  );
  const visibleCompanions =
    compatCategoryFilter === 'all'
      ? compatibleCompanions
      : compatibleCompanions.filter(
          (entry) => entry.item.category === compatCategoryFilter
        );

  const tabs: Array<{ id: PdpTabId; label: string }> = [];
  if (specSections.length > 0) {
    tabs.push({ id: 'specs', label: t(lang, 'pdpTabSpecs') });
  }
  if (compatibleCompanions.length > 0) {
    tabs.push({ id: 'compatible', label: t(lang, 'pdpTabCompat') });
  }
  tabs.push({ id: 'overview', label: t(lang, 'pdpTabOverview') });

  const priceNode = hasPrice ? (
    <div className="text-[28px] leading-9 font-bold text-ink-primary tabular-nums">
      {formatMoney(finalUsd, finalLyd, currency, lang)}
    </div>
  ) : (
    <div className="text-xl font-bold text-ink-primary">
      {t(lang, 'priceOnRequest')}
    </div>
  );

  const addToCartButton = (
    <button
      type="button"
      onClick={() => addToCart(product.itemCode, activeVariant?.id, quantity)}
      className="h-12 flex-1 px-3 rounded-md bg-accent text-white text-sm font-semibold hover:bg-accent-hover inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors cursor-pointer"
    >
      <ShoppingCart className="w-4 h-4" aria-hidden="true" />
      <span>{t(lang, 'addToCart')}</span>
    </button>
  );

  const whatsappMainButton = (label: string) => (
    <a
      href={salesWhatsAppUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="h-12 w-full px-4 rounded-md bg-accent text-white text-sm font-semibold hover:bg-accent-hover inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
    >
      <span className="text-base font-bold" aria-hidden="true">
        WA
      </span>
      <span>{label}</span>
    </a>
  );

  const renderBuyBox = (sticky: boolean) => (
    <aside
      className={`bg-surface border border-hairline rounded-md p-4 xl:p-5 space-y-4 ${
        sticky ? 'lg:sticky lg:top-[68px]' : ''
      }`}
    >
      <div className="space-y-1">
        {priceNode}
        {stockBadge(lang, hasPrice, inStock)}
      </div>

      {hasPrice && inStock ? (
        <div className="flex items-stretch gap-2">
          <div className="inline-flex items-center h-12 rounded-md border border-hairline bg-surface shrink-0">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              disabled={quantity <= 1}
              aria-label={t(lang, 'decreaseQuantity')}
              className="h-11 w-11 inline-flex items-center justify-center text-ink-secondary hover:text-ink-primary disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
            >
              <Minus className="w-4 h-4" />
            </button>
            <span
              aria-live="polite"
              className="w-7 text-center text-sm font-semibold text-ink-primary tabular-nums"
            >
              {quantity}
            </span>
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.min(20, q + 1))}
              disabled={quantity >= 20}
              aria-label={t(lang, 'increaseQuantity')}
              className="h-11 w-11 inline-flex items-center justify-center text-ink-secondary hover:text-ink-primary disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
          {addToCartButton}
        </div>
      ) : !hasPrice ? (
        whatsappMainButton(t(lang, 'askOnWhatsApp'))
      ) : (
        whatsappMainButton(t(lang, 'askAboutAvailability'))
      )}

      {hasPrice && inStock && (
        <a
          href={salesWhatsAppUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="h-11 w-full rounded-md border border-hairline text-ink-primary text-xs font-semibold hover:bg-subtle inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <span className="text-emerald-600 dark:text-emerald-400 font-bold">
            WA
          </span>
          <span>{t(lang, 'askOnWhatsApp')}</span>
        </a>
      )}

      <div className="flex items-center gap-4 pt-3 border-t border-hairline text-xs">
        <button
          type="button"
          onClick={() => toggleSavedSku(product.itemCode)}
          className={`inline-flex items-center gap-1.5 font-semibold transition-colors cursor-pointer ${
            isSaved
              ? 'text-accent-text'
              : 'text-ink-secondary hover:text-ink-primary'
          }`}
        >
          {isSaved ? (
            <Check className="w-3.5 h-3.5" />
          ) : (
            <Bookmark className="w-3.5 h-3.5" />
          )}
          <span>{isSaved ? t(lang, 'savedPart') : t(lang, 'savePart')}</span>
        </button>

        <details className="relative ms-auto">
          <summary className="list-none inline-flex items-center gap-1.5 font-semibold text-ink-secondary hover:text-ink-primary transition-colors cursor-pointer select-none">
            <Share2 className="w-3.5 h-3.5" />
            <span>{t(lang, 'shareProduct')}</span>
          </summary>
          <div className="absolute bottom-full end-0 mb-1.5 z-30 w-48 bg-surface border border-hairline rounded-md shadow-lg py-1">
            <button
              type="button"
              onClick={(event) => {
                (event.currentTarget.closest('details') as HTMLDetailsElement | null)?.removeAttribute(
                  'open'
                );
                void copyShareUrl(shareUrl);
              }}
              className="w-full px-3 py-2 text-start text-xs font-medium text-ink-primary hover:bg-subtle cursor-pointer"
            >
              {t(lang, 'copyLink')}
            </button>
            <a
              href={shareWhatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(event) => {
                (event.currentTarget.closest('details') as HTMLDetailsElement | null)?.removeAttribute(
                  'open'
                );
              }}
              className="block w-full px-3 py-2 text-start text-xs font-medium text-ink-primary hover:bg-subtle cursor-pointer"
            >
              {t(lang, 'shareViaWhatsApp')}
            </a>
          </div>
        </details>
      </div>

      <div className="space-y-1.5 pt-1">
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => scrollToInfo('delivery')}
            className="text-accent-text hover:underline cursor-pointer"
          >
            {t(lang, 'pdpDelivery')}
          </button>
          <button
            type="button"
            onClick={() => scrollToInfo('warranty')}
            className="text-accent-text hover:underline cursor-pointer"
          >
            {t(lang, 'pdpReturnsWarranty')}
          </button>
        </div>
        <p className="text-[11px] leading-snug text-ink-secondary">
          {t(lang, 'pdpExchangeNote')}
        </p>
      </div>
    </aside>
  );

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-2 pb-28 md:pb-12">
      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-1.5 text-xs text-ink-secondary min-h-7"
      >
        <StoreLink page="home" className="hover:text-accent-text">
          {t(lang, 'navHome')}
        </StoreLink>
        <span aria-hidden="true">›</span>
        <StoreLink
          page="catalog"
          preset={{ itemGroup: breadcrumbGroupSlug }}
          className="hover:text-accent-text"
        >
          {categoryLabel}
        </StoreLink>
        {groupLabel && groupLabel !== categoryLabel && (
          <>
            <span aria-hidden="true">›</span>
            <StoreLink
              page="catalog"
              preset={{ itemGroup: breadcrumbGroupSlug }}
              className="hover:text-accent-text"
            >
              {groupLabel}
            </StoreLink>
          </>
        )}
        <span aria-hidden="true">›</span>
        <span className="font-mono-tech text-ink-primary">
          {t(lang, 'itemNumber')}: {product.itemCode}
        </span>
      </nav>

      <div className="mt-2 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-[320px_minmax(0,1fr)_260px] xl:grid-cols-[minmax(340px,420px)_minmax(0,1fr)_300px] gap-4 xl:gap-6 items-start">
        {/* Column 1: gallery */}
        <div className="min-w-0 md:col-start-1 lg:col-start-1">
          <div className="group relative rounded-md border border-hairline bg-white overflow-hidden">
            {mainImageFailed ? (
              <div className="aspect-[4/3] w-full bg-subtle flex flex-col items-center justify-center gap-2 px-4 text-center text-ink-secondary/70">
                <Cpu className="w-8 h-8 stroke-[1.5]" aria-hidden="true" />
                <span className="text-xs font-mono-tech truncate max-w-full">
                  {title}
                </span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => openLightbox(galleryImages.indexOf(activeImage))}
                className="block w-full cursor-zoom-in"
                aria-label={t(lang, 'openImage')}
              >
                <div className="aspect-[4/3] max-md:aspect-auto max-md:h-60 w-full overflow-hidden bg-white">
                  <img
                    src={activeImage}
                    alt={title}
                    referrerPolicy="no-referrer"
                    onError={() => markImageFailed(activeImage)}
                    className="w-full h-full object-contain transition-transform duration-200 ease-out md:group-hover:scale-125"
                  />
                </div>
              </button>
            )}
            <span className="pointer-events-none absolute bottom-2 end-2 inline-flex items-center justify-center w-7 h-7 rounded bg-surface/90 border border-hairline text-ink-secondary opacity-0 group-hover:opacity-100 transition-opacity">
              <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
          </div>

          {galleryImages.length > 1 && (
            <div
              className="mt-2 flex flex-wrap gap-1.5"
              aria-label={lang === 'ar' ? 'صور المنتج' : 'Product pictures'}
            >
              {visibleThumbnails.map((src, index) => {
                const selected = src === activeImage;
                return (
                  <button
                    key={`${src}-${index}`}
                    type="button"
                    onClick={() => setActiveImage(src)}
                    aria-label={`${title} ${index + 1}`}
                    aria-current={selected}
                    className={`w-14 h-14 xl:w-16 xl:h-16 shrink-0 overflow-hidden rounded border-2 bg-white transition-colors cursor-pointer ${
                      selected
                        ? 'border-accent'
                        : 'border-hairline hover:border-ink-secondary'
                    }`}
                  >
                    <img
                      src={src}
                      alt={`${title} ${index + 1}`}
                      loading="lazy"
                      onError={() => markImageFailed(src)}
                      className="w-full h-full object-contain"
                    />
                  </button>
                );
              })}
              {hiddenThumbnailCount > 0 && (
                <button
                  type="button"
                  onClick={() => openLightbox(5)}
                  className="w-14 h-14 xl:w-16 xl:h-16 shrink-0 rounded border border-hairline bg-subtle text-sm font-semibold text-ink-primary hover:border-ink-secondary transition-colors cursor-pointer"
                  aria-label={
                    lang === 'ar'
                      ? `عرض ${hiddenThumbnailCount} صور إضافية`
                      : `View ${hiddenThumbnailCount} more images`
                  }
                >
                  +{hiddenThumbnailCount}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Column 2: title, identifiers and key specs */}
        <div className="min-w-0 md:col-start-2 lg:col-start-2 flex flex-col">
          <div className="order-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <StoreLink
              page="catalog"
              preset={{ brand: product.brand }}
              className="font-semibold text-accent-text hover:underline"
            >
              {product.brand}
            </StoreLink>
            <span className="text-ink-secondary" aria-hidden="true">
              ·
            </span>
            <StoreLink
              page="catalog"
              preset={{ brand: product.brand }}
              className="text-ink-secondary hover:text-accent-text"
            >
              {t(lang, 'shopAllBrand')} {product.brand}
            </StoreLink>
          </div>

          <h1
            className="mt-1 text-[20px] leading-7 font-semibold text-ink-primary line-clamp-3"
            title={title}
          >
            <bdi>{title}</bdi>
          </h1>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-secondary">
            <span>
              {t(lang, 'skuLabel')}:{' '}
              <span className="font-mono-tech text-ink-primary">
                {product.itemCode}
              </span>
            </span>
            <button
              type="button"
              onClick={() => void copyText(product.itemCode, 'sku')}
              aria-label={`${t(lang, 'copy')} ${t(lang, 'skuLabel')}`}
              className="inline-flex items-center gap-1 text-ink-secondary hover:text-accent-text cursor-pointer"
            >
              {copiedField === 'sku' ? (
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
            {mpn && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  MPN:{' '}
                  <span className="font-mono-tech text-ink-primary">{mpn}</span>
                </span>
                <button
                  type="button"
                  onClick={() => void copyText(mpn, 'mpn')}
                  aria-label={`${t(lang, 'copy')} MPN`}
                  className="inline-flex items-center gap-1 text-ink-secondary hover:text-accent-text cursor-pointer"
                >
                  {copiedField === 'mpn' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </>
            )}
            {condition && (
              <>
                <span aria-hidden="true">·</span>
                <span>{condition}</span>
              </>
            )}
          </div>

          {description && (
            <p className="mt-2 text-sm leading-relaxed text-ink-secondary line-clamp-2">
              {description}
            </p>
          )}

          {product.variants && product.variants.length > 0 && (
            <div className="mt-3">
              <div className="text-xs font-semibold text-ink-primary">
                {t(lang, 'variantLabel')}
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {product.variants.map((variant) => {
                  const selected = variant.id === selectedVariantId;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      onClick={() => {
                        setSelectedVariantId(variant.id);
                        setQuantity(1);
                      }}
                      className={`px-2.5 py-1.5 rounded border text-xs transition-colors cursor-pointer ${
                        selected
                          ? 'border-accent bg-accent/10 text-accent-text font-semibold'
                          : 'border-hairline text-ink-secondary hover:border-ink-secondary'
                      }`}
                    >
                      {lang === 'ar' ? variant.labelAr : variant.labelEn}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          </div>

          <div className="order-2 md:order-3">
          {keySpecs.length > 0 && (
            <dl className="mt-3 border-t border-hairline pt-1 grid grid-cols-2 md:grid-cols-1 gap-x-4 gap-y-2 md:gap-y-0">
              {keySpecs.map((spec, index) => (
                <div
                  key={spec.id}
                  className={`min-w-0 md:flex md:items-baseline md:gap-3 md:py-1 md:border-b md:border-hairline/60 ${
                    index >= 4 && !keySpecsExpanded ? 'hidden md:flex' : ''
                  }`}
                >
                  <dt className="text-[11px] md:text-xs font-medium text-ink-secondary md:w-[120px] md:shrink-0">
                    {lang === 'ar' ? spec.labelAr : spec.labelEn}
                  </dt>
                  <dd className="text-[13px] md:text-sm text-ink-primary leading-snug break-words">
                    <bdi>
                      {lang === 'ar' ? spec.valueAr : spec.valueEn}
                    </bdi>
                  </dd>
                </div>
              ))}
            </dl>
          )}

          {keySpecs.length > 4 && (
            <button
              type="button"
              onClick={() => setKeySpecsExpanded((expanded) => !expanded)}
              className="md:hidden mt-2 text-xs font-semibold text-accent-text hover:underline cursor-pointer"
            >
              {keySpecsExpanded
                ? t(lang, 'pdpShowLessSpecs')
                : t(lang, 'pdpShowMoreSpecs')}
            </button>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1.5">
            {specSections.length > 0 && (
              <button
                type="button"
                onClick={() => scrollToTabs('specs')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-accent-text hover:underline cursor-pointer"
              >
                {t(lang, 'seeAllSpecifications')}
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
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
              className="inline-flex items-center gap-1 text-xs font-semibold text-accent-text hover:underline cursor-pointer"
            >
              {t(lang, 'checkCompatibility')}
            </button>
          </div>

          </div>

          {/* Buy box placed above the key specs on tablet, after them on mobile. */}
          <div className="order-3 md:order-2 mt-4 lg:hidden">
            {renderBuyBox(false)}
          </div>
        </div>

        {/* Column 3: desktop buy box */}
        <div className="hidden lg:block lg:col-start-3">
          {renderBuyBox(true)}
        </div>
      </div>

      {/* Below the fold: sticky tab bar */}
      <section id="pdp-tabs" className="mt-8 scroll-mt-28 md:scroll-mt-16">
        <div
          role="tablist"
          className="sticky top-[112px] md:top-[56px] z-30 flex items-center gap-6 border-b border-hairline bg-canvas/95 backdrop-blur-sm overflow-x-auto"
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`py-2.5 text-sm font-semibold border-b-2 -mb-px transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === tab.id
                  ? 'border-accent text-ink-primary'
                  : 'border-transparent text-ink-secondary hover:text-ink-primary'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === 'specs' && (
          <div className="pt-4 space-y-6">
            {specSections.map((section) => (
              <section key={section.id}>
                <h2 className="mb-2 text-sm font-semibold text-ink-primary">
                  {lang === 'ar' ? section.labelAr : section.labelEn}
                </h2>
                <div className="overflow-x-auto rounded-md border border-hairline">
                  <table className="w-full border-collapse text-sm">
                    <tbody className="divide-y divide-hairline">
                      {section.rows.map((row, index) => (
                        <tr
                          key={`${section.id}-${row.labelEn}-${index}`}
                          className="even:bg-subtle/30"
                        >
                          <th className="w-2/5 sm:w-[220px] px-4 py-2 text-start align-top text-[13px] font-medium text-ink-secondary bg-subtle">
                            {lang === 'ar' ? row.labelAr : row.labelEn}
                          </th>
                          <td className="px-4 py-2 text-[13px] text-ink-primary leading-snug">
                            <bdi>
                              {lang === 'ar' ? row.valueAr : row.valueEn}
                            </bdi>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
          </div>
        )}

        {activeTab === 'compatible' && (
          <div className="pt-4 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-sm text-ink-secondary">
                {t(lang, 'pdpCompatIntro')}
              </p>

              {compatibleCompanionCategories.length > 1 && (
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
                  {compatibleCompanionCategories.map((category) => (
                    <button
                      key={category}
                      type="button"
                      onClick={() => setCompatCategoryFilter(category)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded cursor-pointer ${
                        compatCategoryFilter === category
                          ? 'bg-surface text-ink-primary'
                          : 'text-ink-secondary'
                      }`}
                    >
                      {CATEGORY_LABELS[category][lang]}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {visibleCompanions.length === 0 ? (
              <div className="p-8 rounded-md bg-surface border border-hairline text-sm text-ink-secondary">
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

        {activeTab === 'overview' && (
          <div className="pt-4 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-6">
            <div className="space-y-6">
              {description && (
                <section>
                  <h2 className="mb-2 text-sm font-semibold text-ink-primary">
                    {t(lang, 'pdpOverviewTitle')}
                  </h2>
                  <p className="text-sm leading-relaxed text-ink-secondary">
                    {description}
                  </p>
                </section>
              )}

              <section
                id="pdp-overview-delivery"
                className="scroll-mt-40 md:scroll-mt-32"
              >
                <h2 className="mb-2 text-sm font-semibold text-ink-primary">
                  {t(lang, 'pdpDelivery')}
                </h2>
                <ul className="list-disc ps-5 space-y-1 text-sm leading-relaxed text-ink-secondary">
                  <li>{t(lang, 'pdpDeliveryRule1')}</li>
                  <li>{t(lang, 'pdpDeliveryRule2')}</li>
                </ul>
              </section>

              <section
                id="pdp-overview-warranty"
                className="scroll-mt-40 md:scroll-mt-32"
              >
                <h2 className="mb-2 text-sm font-semibold text-ink-primary">
                  {t(lang, 'pdpReturnsWarranty')}
                </h2>
                <ul className="list-disc ps-5 space-y-1 text-sm leading-relaxed text-ink-secondary">
                  <li>{t(lang, 'pdpDeliveryRule3')}</li>
                  {(product.warrantyEn || product.warrantyAr) && (
                    <li>{lang === 'ar' ? product.warrantyAr : product.warrantyEn}</li>
                  )}
                </ul>
              </section>
            </div>
          </div>
        )}
      </section>

      {/* Mobile sticky purchase bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-surface/95 backdrop-blur px-3 py-2 md:hidden">
        <div className="flex items-center gap-3">
          <div className="min-w-0 shrink">
            <div className="text-lg leading-6 font-bold text-ink-primary tabular-nums truncate">
              {hasPrice
                ? formatMoney(finalUsd, finalLyd, currency, lang)
                : t(lang, 'priceOnRequest')}
            </div>
            {stockBadge(lang, hasPrice, inStock)}
          </div>
          <div className="flex-1 flex justify-end">
            {hasPrice && inStock ? (
              <button
                type="button"
                onClick={() =>
                  addToCart(product.itemCode, activeVariant?.id, quantity)
                }
                className="h-11 px-5 rounded-md bg-accent text-white text-sm font-semibold hover:bg-accent-hover inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <ShoppingCart className="w-4 h-4" aria-hidden="true" />
                <span>{t(lang, 'addToCart')}</span>
              </button>
            ) : (
              <a
                href={salesWhatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-11 px-4 rounded-md bg-accent text-white text-xs font-semibold hover:bg-accent-hover inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span className="font-bold" aria-hidden="true">
                  WA
                </span>
                <span>
                  {!hasPrice
                    ? t(lang, 'askOnWhatsApp')
                    : t(lang, 'askAboutAvailability')}
                </span>
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Image lightbox */}
      {lightboxIndex !== null && galleryImages.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t(lang, 'openImage')}
          className="fixed inset-0 z-[60] bg-black/85 flex items-center justify-center p-4"
          onClick={() => setLightboxIndex(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxIndex(null)}
            aria-label={t(lang, 'closeImage')}
            className="absolute top-4 end-4 h-10 w-10 inline-flex items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          {galleryImages.length > 1 && (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                moveLightbox(-1);
              }}
              aria-label={t(lang, 'previousImage')}
              className="absolute start-2 sm:start-5 h-11 w-11 inline-flex items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 cursor-pointer"
            >
              <ChevronLeft className="w-6 h-6 rtl:rotate-180" />
            </button>
          )}

          <img
            src={galleryImages[lightboxIndex] || galleryImages[0]}
            alt={`${title} ${lightboxIndex + 1}`}
            onClick={(event) => event.stopPropagation()}
            className="max-h-[85vh] max-w-[90vw] object-contain bg-white rounded-sm"
          />

          {galleryImages.length > 1 && (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                moveLightbox(1);
              }}
              aria-label={t(lang, 'nextImage')}
              className="absolute end-2 sm:end-5 h-11 w-11 inline-flex items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 cursor-pointer"
            >
              <ChevronRight className="w-6 h-6 rtl:rotate-180" />
            </button>
          )}

          {galleryImages.length > 1 && (
            <span className="absolute bottom-4 text-xs font-semibold text-white/90 tabular-nums">
              {lightboxIndex + 1} / {galleryImages.length}
            </span>
          )}
        </div>
      )}
    </main>
  );
}
