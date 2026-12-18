import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { ProductCard } from '../components/ProductCard';
import { ProductImage } from '../components/ProductImage';
import { useStore } from '../context/StoreContext';
import { HERO_IMAGE } from '../data/catalogData';
import { fetchStoreSlideshow } from '../lib/erpAdapter';
import { CATEGORY_LABELS, t } from '../lib/i18n';
import {
  compareBrandsByPriority,
  getLocalizedBrandName,
  resolveItemGroup,
} from '../lib/itemGroupHelpers';
import type { SlideshowSlide } from '../types/store';

const HERO_QUICK_GROUPS: Array<{ slug: string; en: string; ar: string }> = [
  { slug: 'laptops', en: 'Laptops', ar: 'أجهزة لابتوب' },
  { slug: 'desktops', en: 'Desktops', ar: 'أجهزة مكتبية' },
  { slug: 'all-in-one', en: 'All-in-One', ar: 'الكل في واحد' },
  { slug: 'monitors', en: 'Monitors', ar: 'الشاشات' },
  { slug: 'printers', en: 'Printers', ar: 'الطابعات' },
  { slug: 'scanners', en: 'Scanners', ar: 'الماسحات الضوئية' },
  { slug: 'inks-cartridges', en: 'Inks & Cartridges', ar: 'الأحبار والخراطيش' },
  { slug: 'peripherals', en: 'Peripherals', ar: 'الملحقات' },
  { slug: 'build-a-pc', en: 'Build a PC', ar: 'تجميع حاسوب' },
];

export function LandingPage() {
  const { lang, catalog, itemGroups, brands, navigate } = useStore();
  const featuredItems = catalog.filter((item) => item.featured).slice(0, 6);

  const [slides, setSlides] = useState<SlideshowSlide[]>([]);
  const [slideshowHeader, setSlideshowHeader] = useState('');
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [isSlidePaused, setIsSlidePaused] = useState(false);

  useEffect(() => {
    let active = true;
    fetchStoreSlideshow().then((res) => {
      if (!active) return;
      if (res.slides.length > 0) {
        setSlides(res.slides);
        setActiveSlideIndex(0);
      }
      if (res.header) {
        setSlideshowHeader(res.header);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (slides.length <= 1 || isSlidePaused) return;
    const timer = window.setInterval(() => {
      setActiveSlideIndex((prev) => (prev + 1) % slides.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [slides.length, isSlidePaused]);

  const activeSlide = slides.length > 0 ? slides[activeSlideIndex % slides.length] : null;
  const activeHeadline = activeSlide?.heading || slideshowHeader;
  const activeDescription = activeSlide?.description || '';

  const getTagLabel = (tag?: SlideshowSlide['tag']) => {
    if (tag === 'sale') return lang === 'ar' ? 'عروض وتخفيضات' : 'Sales Announcement';
    if (tag === 'news') return lang === 'ar' ? 'أخبار رتق' : 'News';
    return lang === 'ar' ? 'إعلان' : 'Promotion';
  };

  const handleOpenSlide = (slide: SlideshowSlide | null) => {
    const rawUrl = (slide?.url || '').trim();
    if (rawUrl) {
      const productMatch = rawUrl.match(/\/product\/([A-Za-z0-9_-]{2,40})/i);
      if (productMatch) {
        navigate('product', { sku: productMatch[1] });
        return;
      }

      const groupParamMatch = rawUrl.match(/[?&]itemGroup=([A-Za-z0-9_-]+)/i);
      if (groupParamMatch) {
        navigate('catalog', {
          preset: {
            category: 'all',
            itemGroup: groupParamMatch[1],
            brand: '',
            search: '',
            salesOnly: false,
          },
        });
        return;
      }

      const cleanedSlug = rawUrl.replace(/^\/+|\/+$/g, '').toLowerCase();
      const matchedGroup = itemGroups.find(
        (g) => g.slug.toLowerCase() === cleanedSlug
      );
      if (matchedGroup) {
        navigate('catalog', {
          preset: {
            category: 'all',
            itemGroup: matchedGroup.slug,
            brand: '',
            search: '',
            salesOnly: false,
          },
        });
        return;
      }

      if (/(offers|sales|discount)/i.test(rawUrl)) {
        navigate('catalog', {
          preset: { category: 'all', itemGroup: 'all', brand: '', search: '', salesOnly: true },
        });
        return;
      }
    }

    navigate('catalog', {
      preset: {
        category: 'all',
        itemGroup: 'all',
        brand: '',
        search: '',
        salesOnly: slide ? slide.tag === 'sale' : true,
      },
    });
  };

  // Active brands categorized with OEM priority first (HP, Dell, Lenovo, MSI, Brother, Konica Minolta, ADATA, SanDisk...)
  const brandDirectory = useMemo(() => {
    const map = new Map<string, { count: number; groups: Set<string> }>();
    for (const item of catalog) {
      const entry = map.get(item.brand) ?? { count: 0, groups: new Set<string>() };
      entry.count += 1;
      const grp = resolveItemGroup(item, itemGroups);
      entry.groups.add(
        grp
          ? lang === 'ar'
            ? grp.nameAr
            : grp.nameEn
          : CATEGORY_LABELS[item.category][lang]
      );
      map.set(item.brand, entry);
    }
    return Array.from(map.entries())
      .map(([name, info]) => ({
        name,
        count: info.count,
        groupsLabel: Array.from(info.groups).slice(0, 2).join(' · '),
      }))
      .sort((a, b) => compareBrandsByPriority(a.name, b.name, brands));
  }, [catalog, itemGroups, brands, lang]);

  return (
    <main className="max-w-[1360px] mx-auto px-4 sm:px-6 pt-6 sm:pt-8 space-y-14">
      {/* Section 1: 21:9 Website Slideshow (News, Ads & Sales Announcements from ERPNext) + Thin Stripe */}
      <section
        aria-label={lang === 'ar' ? 'الأخبار والإعلانات والعروض' : 'Website Slideshow & Promotions'}
        className="w-full rounded-lg overflow-hidden border border-hairline bg-surface"
      >
        <div
          className="relative w-full"
          onMouseEnter={() => setIsSlidePaused(true)}
          onMouseLeave={() => setIsSlidePaused(false)}
          onFocusCapture={() => setIsSlidePaused(true)}
          onBlurCapture={() => setIsSlidePaused(false)}
        >
          <button
            type="button"
            onClick={() => handleOpenSlide(activeSlide)}
            aria-label={
              activeHeadline ||
              (lang === 'ar' ? 'تصفح العروض والتخفيضات' : 'Browse Featured Promotions')
            }
            className="group relative block w-full overflow-hidden bg-subtle cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent text-start"
          >
            <ProductImage
              key={activeSlide?.id || 'default-promo'}
              src={activeSlide?.image || HERO_IMAGE}
              alt={
                activeHeadline ||
                (lang === 'ar'
                  ? 'عروض وإعلانات رتق'
                  : 'Ratiq Featured Promotion Banner')
              }
              aspectClass="aspect-[21/9]"
              className="group-hover:scale-[1.01] transition-transform duration-200"
            />

            {(activeHeadline || activeDescription) && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#120d1d]/85 via-[#120d1d]/45 to-transparent px-5 sm:px-8 pt-10 pb-5 sm:pb-6">
                <div className="max-w-2xl space-y-1.5">
                  <span className="inline-block px-2 py-0.5 rounded bg-accent text-white text-[10px] sm:text-[11px] font-semibold tracking-wide">
                    {getTagLabel(activeSlide?.tag)}
                  </span>
                  {activeHeadline && (
                    <h2 className="text-base sm:text-xl md:text-2xl font-bold text-[#F5F2EC] leading-snug">
                      {activeHeadline}
                    </h2>
                  )}
                  {activeDescription && (
                    <p className="text-xs sm:text-sm text-[#EEE9DF]/90 line-clamp-2">
                      {activeDescription}
                    </p>
                  )}
                </div>
              </div>
            )}
          </button>

          {slides.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveSlideIndex(
                    (prev) => (prev - 1 + slides.length) % slides.length
                  );
                }}
                aria-label={lang === 'ar' ? 'الشريحة السابقة' : 'Previous slide'}
                className="absolute top-1/2 -translate-y-1/2 start-3 w-8 h-8 rounded bg-[#181224]/70 hover:bg-[#181224] text-[#EEE9DF] border border-white/15 flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4 rtl:rotate-180" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveSlideIndex((prev) => (prev + 1) % slides.length);
                }}
                aria-label={lang === 'ar' ? 'الشريحة التالية' : 'Next slide'}
                className="absolute top-1/2 -translate-y-1/2 end-3 w-8 h-8 rounded bg-[#181224]/70 hover:bg-[#181224] text-[#EEE9DF] border border-white/15 flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4 rtl:rotate-180" aria-hidden="true" />
              </button>

              <div
                className="absolute bottom-2.5 end-4 sm:end-6 flex items-center gap-1.5"
                role="tablist"
                aria-label={lang === 'ar' ? 'شرائح العرض' : 'Slideshow slides'}
              >
                {slides.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    role="tab"
                    aria-selected={idx === activeSlideIndex}
                    aria-label={
                      s.heading ||
                      (lang === 'ar' ? `شريحة ${idx + 1}` : `Slide ${idx + 1}`)
                    }
                    onClick={() => setActiveSlideIndex(idx)}
                    className={`h-1.5 rounded-xs transition-all cursor-pointer ${
                      idx === activeSlideIndex
                        ? 'w-6 bg-accent'
                        : 'w-3 bg-white/45 hover:bg-white/75'
                    }`}
                  />
                ))}
              </div>
            </>
          )}
        </div>

        {/* Thin Stripe Directly Under the Promotion Banner */}
        <div className="w-full bg-surface border-t border-hairline px-4 sm:px-6 min-h-11 py-2 flex items-center justify-between gap-4 overflow-x-auto">
          <div className="flex items-center gap-x-5 text-xs shrink-0">
            {HERO_QUICK_GROUPS.map((grp) => (
              <button
                key={grp.slug}
                type="button"
                onClick={() =>
                  navigate('catalog', {
                    preset: {
                      category: 'all',
                      itemGroup: grp.slug,
                      brand: '',
                      search: '',
                    },
                  })
                }
                className="text-ink-secondary hover:text-accent-text font-semibold transition-colors whitespace-nowrap cursor-pointer py-0.5"
              >
                {lang === 'ar' ? grp.ar : grp.en}
              </button>
            ))}
          </div>

          <div className="flex items-center shrink-0 border-s border-hairline ps-4">
            <button
              type="button"
              onClick={() => navigate('catalog')}
              className="inline-flex items-center gap-1.5 h-7 px-3 rounded bg-accent hover:bg-accent-hover text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>{t(lang, 'heroPrimaryCta')}</span>
              <ArrowRight
                className="w-3.5 h-3.5 rtl:rotate-180 shrink-0"
                aria-hidden="true"
              />
            </button>
          </div>
        </div>
      </section>

      {/* Section 2: Featured Hardware Collection (3-col desktop, uniform 4:3 cards) */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-hairline pb-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-ink-primary">
              {t(lang, 'featuredTitle')}
            </h2>
            <p className="text-sm text-ink-secondary mt-1">
              {t(lang, 'featuredSubtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('catalog')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent-text hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>{t(lang, 'viewAllCatalog')}</span>
            <ArrowRight className="w-4 h-4 rtl:rotate-180" />
          </button>
        </div>

        {featuredItems.length === 0 ? (
          <div className="bg-surface border border-hairline rounded-lg py-12 px-6 text-center space-y-2">
            <p className="text-sm font-semibold text-ink-primary">
              {lang === 'ar'
                ? 'لا توجد منتجات محمّلة حالياً'
                : 'No products loaded yet'}
            </p>
            <p className="text-xs text-ink-secondary max-w-md mx-auto">
              {lang === 'ar'
                ? 'قم بربط ERPNext لعرض المنتجات المميزة والأسعار والمخزون المباشر تلقائياً.'
                : 'Connect ERPNext to populate featured products, live pricing, and warehouse stock automatically.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {featuredItems.map((item) => (
              <ProductCard key={item.itemCode} item={item} />
            ))}
          </div>
        )}
      </section>

      {/* Section 3: Categorize by Brand Directory */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-hairline pb-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-ink-primary">
              {lang === 'ar'
                ? 'التصنيف حسب العلامة التجارية'
                : 'Categorize by Brand'}
            </h2>
            <p className="text-sm text-ink-secondary mt-1">
              {lang === 'ar'
                ? 'تصفح الأجهزة والمكونات مصنفة مباشرة حسب الشركة المصنعة ومجموعات الأصناف.'
                : 'Browse hardware and devices organized directly by manufacturer and ERPNext Item Group.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              navigate('catalog', {
                preset: {
                  category: 'all',
                  itemGroup: 'all',
                  brand: '',
                  groupByBrand: true,
                  search: '',
                },
              })
            }
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent-text hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>
              {lang === 'ar'
                ? 'عرض المتجر مصنفاً بالعلامات'
                : 'View Catalog by Brand'}
            </span>
            <ArrowRight className="w-4 h-4 rtl:rotate-180" />
          </button>
        </div>

        {brandDirectory.length === 0 ? (
          <div className="bg-surface border border-hairline rounded-lg py-10 px-6 text-center text-xs text-ink-secondary">
            {lang === 'ar'
              ? 'ستظهر العلامات التجارية هنا تلقائياً فور مزامنة الأصناف من ERPNext.'
              : 'Manufacturer directories will populate automatically once items are synced from ERPNext.'}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
            {brandDirectory.map((brand) => (
              <button
                key={brand.name}
                type="button"
                onClick={() =>
                  navigate('catalog', {
                    preset: {
                      category: 'all',
                      itemGroup: 'all',
                      brand: brand.name,
                      groupByBrand: true,
                      search: '',
                    },
                  })
                }
                className="group bg-surface border border-hairline hover:border-accent rounded-lg p-4 text-start transition-colors cursor-pointer flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-ink-primary group-hover:text-accent-text transition-colors truncate">
                    {getLocalizedBrandName(brand.name, lang)}
                  </span>
                  <span className="font-mono-tech text-xs text-ink-secondary tabular-nums shrink-0">
                    {brand.count}
                  </span>
                </div>
                <span className="text-[11px] text-ink-secondary truncate">
                  {brand.groupsLabel}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Section 4: Technical Procurement Standards (Structured editorial grid, zero pills) */}
      <section className="bg-surface border border-hairline rounded-lg p-6 sm:p-8">
        <h2 className="text-lg font-bold text-ink-primary mb-6">
          {t(lang, 'specStandardTitle')}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
          <div className="space-y-2 md:border-e md:border-hairline md:pe-6">
            <div className="font-mono-tech text-xs text-ink-secondary/70">
              01
            </div>
            <h3 className="text-sm font-bold text-ink-primary">
              {t(lang, 'specStandard1Title')}
            </h3>
            <p className="text-xs leading-relaxed text-ink-secondary">
              {t(lang, 'specStandard1Body')}
            </p>
          </div>

          <div className="space-y-2 md:border-e md:border-hairline md:pe-6">
            <div className="font-mono-tech text-xs text-ink-secondary/70">
              02
            </div>
            <h3 className="text-sm font-bold text-ink-primary">
              {t(lang, 'specStandard2Title')}
            </h3>
            <p className="text-xs leading-relaxed text-ink-secondary">
              {t(lang, 'specStandard2Body')}
            </p>
          </div>

          <div className="space-y-2">
            <div className="font-mono-tech text-xs text-ink-secondary/70">
              03
            </div>
            <h3 className="text-sm font-bold text-ink-primary">
              {t(lang, 'specStandard3Title')}
            </h3>
            <p className="text-xs leading-relaxed text-ink-secondary">
              {t(lang, 'specStandard3Body')}
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
