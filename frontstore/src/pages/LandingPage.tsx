import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { BrandSwiper } from '../components/BrandSwiper';
import { ProductCard } from '../components/ProductCard';
import { ProductImage } from '../components/ProductImage';
import { StoreLink } from '../components/StoreLink';
import { useStore, type CatalogPreset } from '../context/StoreContext';
import {
  BRAND_LOGO_DIRECTORY,
  getBrandLogoUrl,
  type BrandLogoEntry,
} from '../lib/brandLogos';
import { fetchStoreSlideshow } from '../lib/erpAdapter';
import { t } from '../lib/i18n';
import {
  compareBrandsByPriority,
  matchesItemGroup,
} from '../lib/itemGroupHelpers';
import type { PageId, SlideshowSlide } from '../types/store';

const HERO_QUICK_GROUPS: Array<{ slug: string; en: string; ar: string }> = [
  { slug: 'computers', en: 'Computers', ar: 'الحواسيب' },
  { slug: 'storage-devices', en: 'Storage Devices', ar: 'وحدات التخزين' },
  { slug: 'networking', en: 'Networking', ar: 'الشبكات' },
  { slug: 'monitors', en: 'Monitors', ar: 'الشاشات' },
  { slug: 'printers', en: 'Printers', ar: 'الطابعات' },
  { slug: 'scanners', en: 'Scanners', ar: 'الماسحات الضوئية' },
  { slug: 'inks-cartridges', en: 'Inks & Cartridges', ar: 'الأحبار والخراطيش' },
  { slug: 'peripherals', en: 'Peripherals', ar: 'الملحقات' },
  { slug: 'cables-accessories', en: 'Cables & Accessories', ar: 'الكابلات والملحقات' },
  { slug: 'software-services', en: 'Software & Services', ar: 'البرمجيات والخدمات' },
  { slug: 'build-a-pc', en: 'Build a PC', ar: 'تجميع حاسوب' },
];

export function LandingPage() {
  const { lang, catalog, itemGroups, brands, navigate } = useStore();

  // Keep the featured rail rich: flagged products lead, then in-stock catalog
  // items fill the grid so the section always shows at least nine cards.
  const featuredItems = useMemo(() => {
    const seen = new Set<string>();
    const ordered = [
      ...catalog.filter((item) => item.featured),
      ...catalog.filter((item) => !item.featured && item.stockQty > 0),
      ...catalog.filter((item) => !item.featured && item.stockQty <= 0),
    ];
    return ordered
      .filter((item) => {
        if (seen.has(item.itemCode)) return false;
        seen.add(item.itemCode);
        return true;
      })
      .slice(0, 9);
  }, [catalog]);

  const pickGroupHighlights = (groupSlug: string, limit: number) => {
    const matches = catalog.filter((item) =>
      matchesItemGroup(item, groupSlug, itemGroups)
    );
    // Prefer products that are not already in the featured rail so the page
    // shows a wider variety of hardware rather than repeating the same cards.
    const featuredCodes = new Set(featuredItems.map((item) => item.itemCode));
    const uniqueMatches = matches.filter(
      (item) => !featuredCodes.has(item.itemCode)
    );
    const pool = uniqueMatches.length >= limit ? uniqueMatches : matches;
    return [...pool]
      .sort(
        (a, b) =>
          Number(b.stockQty > 0) - Number(a.stockQty > 0) ||
          Number(b.featured) - Number(a.featured)
      )
      .slice(0, limit);
  };

  const laptopHighlights = useMemo(
    () => pickGroupHighlights('laptops', 3),
    [catalog, itemGroups, featuredItems]
  );
  const printerHighlights = useMemo(
    () => pickGroupHighlights('printers', 3),
    [catalog, itemGroups, featuredItems]
  );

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

  const resolveSlideTarget = (
    slide: SlideshowSlide | null
  ): { page: PageId; sku?: string; preset?: CatalogPreset } => {
    const rawUrl = (slide?.url || '').trim();
    if (rawUrl) {
      const productMatch = rawUrl.match(/\/product\/([A-Za-z0-9_-]{2,40})/i);
      if (productMatch) {
        return { page: 'product', sku: productMatch[1] };
      }

      const groupParamMatch = rawUrl.match(/[?&]itemGroup=([A-Za-z0-9_-]+)/i);
      if (groupParamMatch) {
        return {
          page: 'catalog',
          preset: {
            category: 'all',
            itemGroup: groupParamMatch[1],
            brand: '',
            search: '',
            salesOnly: false,
          },
        };
      }

      const cleanedSlug = rawUrl.replace(/^\/+|\/+$/g, '').toLowerCase();
      const matchedGroup = itemGroups.find(
        (g) => g.slug.toLowerCase() === cleanedSlug
      );
      if (matchedGroup) {
        return {
          page: 'catalog',
          preset: {
            category: 'all',
            itemGroup: matchedGroup.slug,
            brand: '',
            search: '',
            salesOnly: false,
          },
        };
      }

      if (/(offers|sales|discount)/i.test(rawUrl)) {
        return {
          page: 'catalog',
          preset: {
            category: 'all',
            itemGroup: 'all',
            brand: '',
            search: '',
            salesOnly: true,
          },
        };
      }
    }

    return {
      page: 'catalog',
      preset: {
        category: 'all',
        itemGroup: 'all',
        brand: '',
        search: '',
        salesOnly: slide ? slide.tag === 'sale' : true,
      },
    };
  };

  // Logo-backed brands prioritized by stocked catalog presence + OEM rank
  const brandDirectory = useMemo<BrandLogoEntry[]>(() => {
    const activeBrands = new Map<string, BrandLogoEntry>();
    for (const item of catalog) {
      const key = item.brand.trim().toLowerCase();
      if (!key || activeBrands.has(key)) continue;
      const reg = BRAND_LOGO_DIRECTORY.find(
        (b) => b.name.toLowerCase() === key
      );
      const erpBrand = brands.find(
        (b) => b.erpBrandName.toLowerCase() === key
      );
      activeBrands.set(key, {
        name: reg?.name || erpBrand?.erpBrandName || item.brand,
        nameAr: reg?.nameAr || erpBrand?.nameAr || item.brand,
        // Brands without a logo asset still appear; the swiper renders the
        // brand name as a text tile instead of a broken image.
        logoUrl: getBrandLogoUrl(item.brand) || '',
      });
    }

    // Only show brands that currently have at least one item in the catalog.
    // A brand becomes visible automatically once an ERPNext item uses it.
    return Array.from(activeBrands.values()).sort((a, b) =>
      compareBrandsByPriority(a.name, b.name, brands)
    );
  }, [catalog, brands]);

  const slideTarget = resolveSlideTarget(activeSlide);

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
          <StoreLink
            page={slideTarget.page}
            sku={slideTarget.sku}
            preset={slideTarget.preset}
            aria-label={
              activeHeadline ||
              (lang === 'ar' ? 'تصفح العروض والتخفيضات' : 'Browse Featured Promotions')
            }
            className="group relative block w-full overflow-hidden bg-subtle cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent text-start"
          >
            <ProductImage
              key={activeSlide?.id || 'default-promo'}
              src={activeSlide?.image || ''}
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
          </StoreLink>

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
              <StoreLink
                key={grp.slug}
                page="catalog"
                preset={{
                  category: 'all',
                  itemGroup: grp.slug,
                  brand: '',
                  search: '',
                }}
                className="text-ink-secondary hover:text-accent-text font-semibold transition-colors whitespace-nowrap cursor-pointer py-0.5"
              >
                {lang === 'ar' ? grp.ar : grp.en}
              </StoreLink>
            ))}
          </div>

          <div className="flex items-center shrink-0 border-s border-hairline ps-4">
            <StoreLink
              page="catalog"
              className="inline-flex items-center gap-1.5 h-7 px-3 rounded bg-accent hover:bg-accent-hover text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>{t(lang, 'heroPrimaryCta')}</span>
              <ArrowRight
                className="w-3.5 h-3.5 rtl:rotate-180 shrink-0"
                aria-hidden="true"
              />
            </StoreLink>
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
          <StoreLink
            page="catalog"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent-text hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>{t(lang, 'viewAllCatalog')}</span>
            <ArrowRight className="w-4 h-4 rtl:rotate-180" />
          </StoreLink>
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

      {/* Section 3: Laptop Highlights (3 curated cards) */}
      {laptopHighlights.length > 0 && (
        <section className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-hairline pb-4">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-ink-primary">
                {lang === 'ar' ? 'أجهزة لابتوب مختارة' : 'Laptops'}
              </h2>
              <p className="text-sm text-ink-secondary mt-1">
                {lang === 'ar'
                  ? 'أجهزة للألعاب والعمل والاستخدام اليومي من مخزوننا الحالي.'
                  : 'Gaming, office and everyday machines from current warehouse stock.'}
              </p>
            </div>
            <StoreLink
              page="catalog"
              preset={{
                category: 'all',
                itemGroup: 'laptops',
                brand: '',
                search: '',
              }}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent-text hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{lang === 'ar' ? 'عرض كل اللابتوبات' : 'View All Laptops'}</span>
              <ArrowRight className="w-4 h-4 rtl:rotate-180" />
            </StoreLink>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {laptopHighlights.map((item) => (
              <ProductCard key={item.itemCode} item={item} />
            ))}
          </div>
        </section>
      )}

      {/* Section 4: Printer Highlights (3 curated cards) */}
      {printerHighlights.length > 0 && (
        <section className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-hairline pb-4">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-ink-primary">
                {lang === 'ar' ? 'الطابعات' : 'Printers'}
              </h2>
              <p className="text-sm text-ink-secondary mt-1">
                {lang === 'ar'
                  ? 'طابعات منزلية ومكتبية ومؤسسية جاهزة للشحن من مستودع طرابلس.'
                  : 'Home, office and enterprise printers ready to ship from our Tripoli warehouse.'}
              </p>
            </div>
            <StoreLink
              page="catalog"
              preset={{
                category: 'all',
                itemGroup: 'printers',
                brand: '',
                search: '',
              }}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent-text hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{lang === 'ar' ? 'عرض كل الطابعات' : 'View All Printers'}</span>
              <ArrowRight className="w-4 h-4 rtl:rotate-180" />
            </StoreLink>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {printerHighlights.map((item) => (
              <ProductCard key={item.itemCode} item={item} />
            ))}
          </div>
        </section>
      )}

      {/* Section 5: Categorize by Brand Directory (only brands with items) */}
      {brandDirectory.length > 0 && (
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
          <StoreLink
            page="catalog"
            preset={{
              category: 'all',
              itemGroup: 'all',
              brand: '',
              groupByBrand: true,
              search: '',
            }}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent-text hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>
              {lang === 'ar'
                ? 'عرض المتجر مصنفاً بالعلامات'
                : 'View Catalog by Brand'}
            </span>
            <ArrowRight className="w-4 h-4 rtl:rotate-180" />
          </StoreLink>
        </div>

        <BrandSwiper
          brands={brandDirectory}
          lang={lang}
          onSelectBrand={(brandName) =>
            navigate('catalog', {
              preset: {
                category: 'all',
                itemGroup: 'all',
                brand: brandName,
                groupByBrand: true,
                search: '',
              },
            })
          }
        />
      </section>
      )}

      {/* Section 6: Technical Procurement Standards (Structured editorial grid, zero pills) */}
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
