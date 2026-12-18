import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { BrandLogoEntry } from '../lib/brandLogos';
import { buildCatalogUrl } from '../lib/router';
import type { Language } from '../types/store';

interface BrandSwiperProps {
  brands: BrandLogoEntry[];
  lang: Language;
  onSelectBrand: (brandName: string) => void;
}

function getVisibleCount(): number {
  if (typeof window === 'undefined') return 6;
  if (window.innerWidth >= 1024) return 6;
  if (window.innerWidth >= 640) return 5;
  return 3;
}

export function BrandSwiper({
  brands,
  lang,
  onSelectBrand,
}: BrandSwiperProps) {
  const [visibleCount, setVisibleCount] = useState<number>(getVisibleCount);
  const [startIndex, setStartIndex] = useState(0);
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isPaused, setIsPaused] = useState(false);

  const viewportRef = useRef<HTMLDivElement>(null);
  const dragStartXRef = useRef<number | null>(null);
  const dragMovedRef = useRef(false);

  const isRtl = lang === 'ar';

  useEffect(() => {
    const updateCount = () => {
      setVisibleCount(getVisibleCount());
    };
    updateCount();
    window.addEventListener('resize', updateCount);
    return () => window.removeEventListener('resize', updateCount);
  }, []);

  const maxStartIndex = Math.max(0, brands.length - visibleCount);
  const safeStartIndex = Math.min(startIndex, maxStartIndex);

  useEffect(() => {
    if (startIndex > maxStartIndex) {
      setStartIndex(maxStartIndex);
    }
  }, [startIndex, maxStartIndex]);

  // Auto-advance the brand carousel every few seconds. Pauses on hover,
  // keyboard focus and while the user is dragging, so it never fights input.
  useEffect(() => {
    if (isPaused || isDragging || maxStartIndex === 0) return;
    const timer = window.setInterval(() => {
      setStartIndex((prev) => {
        if (prev >= maxStartIndex) return 0;
        return Math.min(maxStartIndex, prev + visibleCount);
      });
    }, 4500);
    return () => window.clearInterval(timer);
  }, [isPaused, isDragging, maxStartIndex, visibleCount]);

  const pageCount = Math.max(1, Math.ceil(brands.length / visibleCount));
  const activePage = Math.min(
    pageCount - 1,
    Math.round(safeStartIndex / visibleCount)
  );

  const stepForward = () => {
    setStartIndex((prev) => {
      if (prev >= maxStartIndex) return 0;
      return Math.min(maxStartIndex, prev + visibleCount);
    });
  };

  const stepBackward = () => {
    setStartIndex((prev) => {
      if (prev <= 0) return maxStartIndex;
      return Math.max(0, prev - visibleCount);
    });
  };

  const goToPage = (pageIndex: number) => {
    setStartIndex(Math.min(maxStartIndex, pageIndex * visibleCount));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dragStartXRef.current = e.clientX;
    dragMovedRef.current = false;
    setIsDragging(true);
    setDragOffsetPx(0);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartXRef.current === null) return;
    const delta = e.clientX - dragStartXRef.current;
    if (Math.abs(delta) > 8) {
      dragMovedRef.current = true;
    }
    setDragOffsetPx(delta);
  };

  const finishDrag = (clientX?: number) => {
    if (dragStartXRef.current === null) return;
    const delta =
      typeof clientX === 'number'
        ? clientX - dragStartXRef.current
        : dragOffsetPx;
    const threshold = Math.max(
      40,
      (viewportRef.current?.clientWidth || 600) * 0.1
    );

    if (Math.abs(delta) > threshold) {
      const movedNext = isRtl ? delta > 0 : delta < 0;
      if (movedNext) {
        stepForward();
      } else {
        stepBackward();
      }
    }

    dragStartXRef.current = null;
    setIsDragging(false);
    setDragOffsetPx(0);
    window.setTimeout(() => {
      dragMovedRef.current = false;
    }, 0);
  };

  const translateExpression = useMemo(() => {
    const pct = safeStartIndex * (100 / visibleCount);
    const signedPct = isRtl ? pct : -pct;
    if (dragOffsetPx === 0) {
      return `translateX(${signedPct}%)`;
    }
    return `translateX(calc(${signedPct}% + ${dragOffsetPx}px))`;
  }, [safeStartIndex, visibleCount, isRtl, dragOffsetPx]);

  if (brands.length === 0) return null;

  return (
    <div className="space-y-3">
      <div
        className="relative group/swiper"
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
      >
        {brands.length > visibleCount && (
          <>
            <button
              type="button"
              onClick={stepBackward}
              aria-label={lang === 'ar' ? 'العلامات السابقة' : 'Previous brands'}
              className="absolute top-1/2 -translate-y-1/2 start-2 z-10 w-9 h-9 rounded-full bg-surface/95 border border-hairline shadow-sm text-ink-primary hover:border-accent hover:text-accent-text inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
            </button>

            <button
              type="button"
              onClick={stepForward}
              aria-label={lang === 'ar' ? 'العلامات التالية' : 'Next brands'}
              className="absolute top-1/2 -translate-y-1/2 end-2 z-10 w-9 h-9 rounded-full bg-surface/95 border border-hairline shadow-sm text-ink-primary hover:border-accent hover:text-accent-text inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4 rtl:rotate-180" />
            </button>
          </>
        )}

        <div
          ref={viewportRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => finishDrag(e.clientX)}
          onPointerCancel={() => finishDrag()}
          onPointerLeave={() => {
            if (isDragging) finishDrag();
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') {
              e.preventDefault();
              if (isRtl) stepBackward();
              else stepForward();
            } else if (e.key === 'ArrowLeft') {
              e.preventDefault();
              if (isRtl) stepForward();
              else stepBackward();
            }
          }}
          tabIndex={0}
          onFocus={() => setIsPaused(true)}
          onBlur={() => setIsPaused(false)}
          role="region"
          aria-roledescription="carousel"
          aria-label={
            lang === 'ar'
              ? 'شريط العلامات التجارية'
              : 'Brand logos carousel'
          }
          className="overflow-hidden touch-pan-y select-none focus-visible:outline-2 focus-visible:outline-accent rounded-lg"
        >
          <div
            style={{ transform: translateExpression }}
            className={`flex ${
              isDragging
                ? 'transition-none cursor-grabbing'
                : 'transition-transform duration-300 ease-out cursor-grab'
            }`}
          >
            {brands.map((brand) => {
              const label = lang === 'ar' ? brand.nameAr : brand.name;
              return (
                <div
                  key={brand.name}
                  style={{ flex: `0 0 ${100 / visibleCount}%` }}
                  className="px-1.5 box-border"
                >
                  <a
                    href={buildCatalogUrl({
                      category: 'all',
                      itemGroup: 'all',
                      brand: brand.name,
                      groupByBrand: true,
                      search: '',
                    })}
                    draggable={false}
                    title={label}
                    aria-label={label}
                    onClick={(e) => {
                      if (dragMovedRef.current) {
                        e.preventDefault();
                        return;
                      }
                      if (
                        e.button !== 0 ||
                        e.metaKey ||
                        e.ctrlKey ||
                        e.shiftKey ||
                        e.altKey
                      ) {
                        return;
                      }
                      e.preventDefault();
                      onSelectBrand(brand.name);
                    }}
                    className="group w-full h-24 sm:h-28 rounded-lg border border-hairline bg-white dark:bg-[#F7F4EE] hover:border-accent hover:shadow-sm px-4 py-3 flex items-center justify-center transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    {brand.logoUrl ? (
                      <img
                        src={brand.logoUrl}
                        alt={label}
                        loading="lazy"
                        decoding="async"
                        draggable={false}
                        className="max-h-12 sm:max-h-14 w-auto max-w-[85%] object-contain transition-transform duration-200 group-hover:scale-105"
                      />
                    ) : (
                      <span className="text-sm sm:text-base font-bold text-[#120d1d] text-center leading-tight break-words">
                        {label}
                      </span>
                    )}
                  </a>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {pageCount > 1 && (
        <div
          className="flex items-center justify-center gap-1.5 pt-1"
          aria-label={lang === 'ar' ? 'صفحات العلامات' : 'Brand pages'}
        >
          {Array.from({ length: pageCount }).map((_, idx) => {
            const active = idx === activePage;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => goToPage(idx)}
                aria-label={
                  lang === 'ar'
                    ? `عرض الصفحة ${idx + 1}`
                    : `Show brand page ${idx + 1}`
                }
                aria-current={active ? 'true' : undefined}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  active
                    ? 'w-6 bg-accent'
                    : 'w-2 bg-hairline hover:bg-ink-secondary/60'
                }`}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
