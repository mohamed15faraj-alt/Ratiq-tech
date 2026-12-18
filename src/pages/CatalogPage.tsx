import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Cpu,
  Layers,
  LayoutGrid,
  List,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Tag,
  X,
} from 'lucide-react';
import { ProductCard } from '../components/ProductCard';
import { useStore } from '../context/StoreContext';
import { evaluateCatalogCompatibility } from '../lib/compatibilityEngine';
import { fetchStoreOffers } from '../lib/erpAdapter';
import { formatMoney } from '../lib/formatters';
import { CATEGORY_LABELS, t } from '../lib/i18n';
import {
  categoryToItemGroupSlug,
  compareBrandsByPriority,
  getBrandPriorityRank,
  getLocalizedBrandName,
  getParentGroupForSlug,
  getSubcategoriesForParent,
  isBuildAPcSlug,
  matchesItemGroup,
  normalizeLookupText,
  resolveItemGroup,
  searchItemGroups,
} from '../lib/itemGroupHelpers';
import { searchCatalog } from '../lib/searchIndex';
import type { CatalogItem, CompatibilityFilterCriteria } from '../types/store';

const QUICK_PARENT_TABS: Array<{ slug: string; en: string; ar: string }> = [
  { slug: 'all', en: 'All Products', ar: 'جميع المنتجات' },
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

type SortMode = 'relevance' | 'price-asc' | 'price-desc' | 'newest';
type ViewMode = 'grid' | 'by-brand' | 'table';

export function CatalogPage() {
  const {
    lang,
    currency,
    catalog,
    itemGroups,
    brands,
    catalogPreset,
    clearCatalogPreset,
    navigate,
    addToCart,
  } = useStore();

  const [selectedItemGroup, setSelectedItemGroup] = useState<string>('all');
  const [itemGroupSearch, setItemGroupSearch] = useState('');
  const [itemGroupMenuOpen, setItemGroupMenuOpen] = useState(false);
  const itemGroupBoxRef = useRef<HTMLDivElement>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [brandFilterQuery, setBrandFilterQuery] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [salesOnly, setSalesOnly] = useState(false);
  const [erpOffers, setErpOffers] = useState<CatalogItem[] | null>(null);
  const [isLoadingOffers, setIsLoadingOffers] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>('relevance');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Shared Compatibility Engine filter criteria
  const [compatCriteria, setCompatCriteria] =
    useState<CompatibilityFilterCriteria>({
      referenceSku: null,
      socket: 'all',
      ramType: 'all',
      formFactor: 'all',
      minPsuWatts: null,
    });

  // Close Item Group picker on outside click
  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (
        itemGroupBoxRef.current &&
        !itemGroupBoxRef.current.contains(e.target as Node)
      ) {
        setItemGroupMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  // Apply navigation presets (from Header, SearchOverlay, AllCategoriesDrawer, LandingPage, or PDP)
  useEffect(() => {
    if (!catalogPreset) return;
    if (catalogPreset.itemGroup !== undefined) {
      setSelectedItemGroup(catalogPreset.itemGroup || 'all');
    } else if (catalogPreset.category !== undefined) {
      setSelectedItemGroup(categoryToItemGroupSlug(catalogPreset.category));
    }
    if (catalogPreset.brand !== undefined) {
      setSelectedBrands(catalogPreset.brand ? [catalogPreset.brand] : []);
    }
    if (catalogPreset.groupByBrand !== undefined) {
      setViewMode(catalogPreset.groupByBrand ? 'by-brand' : 'grid');
    }
    if (catalogPreset.search !== undefined) {
      setSearchQuery(catalogPreset.search);
    }
    if (catalogPreset.referenceSku !== undefined) {
      setCompatCriteria((prev) => ({
        ...prev,
        referenceSku: catalogPreset.referenceSku,
      }));
    }
    if (catalogPreset.salesOnly !== undefined) {
      setSalesOnly(catalogPreset.salesOnly);
    }
    clearCatalogPreset();
  }, [catalogPreset, clearCatalogPreset]);

  // Fetch discounted items live from ERPNext (/api/store/offers) whenever Offers view is active
  useEffect(() => {
    if (!salesOnly) {
      setErpOffers(null);
      setIsLoadingOffers(false);
      return;
    }
    let active = true;
    setIsLoadingOffers(true);
    fetchStoreOffers()
      .then((res) => {
        if (!active) return;
        setErpOffers(res.items);
      })
      .finally(() => {
        if (active) setIsLoadingOffers(false);
      });
    return () => {
      active = false;
    };
  }, [salesOnly]);

  const selectedGroupObj = useMemo(
    () =>
      selectedItemGroup === 'all'
        ? null
        : itemGroups.find(
            (g) => g.slug === selectedItemGroup || g.erpGroupName === selectedItemGroup
          ) ?? null,
    [itemGroups, selectedItemGroup]
  );

  // Active top-level tab in the Quick Item Groups tablist
  const activeTopTabSlug = useMemo(() => {
    if (selectedItemGroup === 'all') return 'all';
    if (isBuildAPcSlug(selectedItemGroup, itemGroups)) return 'build-a-pc';
    const parent = getParentGroupForSlug(selectedItemGroup, itemGroups);
    return parent?.slug ?? 'all';
  }, [selectedItemGroup, itemGroups]);

  // Subcategories rendered directly underneath the Quick Item Groups top bar
  const activeSubcategories = useMemo(() => {
    if (activeTopTabSlug === 'all') {
      return [];
    }
    const parentObj = itemGroups.find(
      (g) => g.isGroup && g.slug === activeTopTabSlug
    );
    if (!parentObj) return [];
    return getSubcategoriesForParent(parentObj.erpGroupName, itemGroups);
  }, [activeTopTabSlug, itemGroups]);

  const parentGroups = useMemo(
    () => itemGroups.filter((g) => g.isGroup),
    [itemGroups]
  );

  const filteredItemGroups = useMemo(
    () => searchItemGroups(itemGroups, itemGroupSearch),
    [itemGroups, itemGroupSearch]
  );

  // Brand directory with live counts (OEM brands prioritized ahead of DIY/peripheral brands)
  const brandCountMap = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of catalog) {
      if (!matchesItemGroup(item, selectedItemGroup, itemGroups)) continue;
      const key = item.brand.trim().toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [catalog, selectedItemGroup, itemGroups]);

  const brandStats = useMemo(() => {
    const counts = new Map<string, { name: string; count: number }>();
    for (const item of catalog) {
      if (!matchesItemGroup(item, selectedItemGroup, itemGroups)) continue;
      const key = item.brand.trim().toLowerCase();
      const prev = counts.get(key);
      counts.set(key, {
        name: prev?.name || item.brand,
        count: (prev?.count ?? 0) + 1,
      });
    }
    for (const b of selectedBrands) {
      const key = b.trim().toLowerCase();
      if (!counts.has(key)) counts.set(key, { name: b, count: 0 });
    }

    // When catalog has no matching items yet, surface relevant registered ERPNext OEM brands
    if (counts.size === 0 && brands.length > 0) {
      const segmentFilterMap: Record<string, string[]> = {
        laptops: ['computing'],
        desktops: ['computing'],
        'all-in-one': ['computing'],
        monitors: ['monitors'],
        printers: ['printers_copiers'],
        scanners: ['scanners'],
        'inks-cartridges': ['consumables'],
        peripherals: ['ups_power', 'shredders', 'storage_media', 'peripherals_audio'],
        'build-a-pc': ['components', 'storage_media'],
      };
      const targetSegments = segmentFilterMap[activeTopTabSlug];
      const fallbackBrands = targetSegments
        ? brands.filter((b) => b.segments.some((s) => targetSegments.includes(s)))
        : brands.filter((b) => b.priority <= 15);
      for (const b of fallbackBrands.slice(0, 15)) {
        counts.set(b.erpBrandName.toLowerCase(), {
          name: b.erpBrandName,
          count: 0,
        });
      }
    }

    return Array.from(counts.values()).sort((a, b) =>
      compareBrandsByPriority(a.name, b.name, brands)
    );
  }, [catalog, selectedItemGroup, activeTopTabSlug, itemGroups, selectedBrands, brands]);

  const allBrands = useMemo(() => {
    const uniqueByKey = new Map<string, string>();
    for (const b of brands) {
      uniqueByKey.set(b.erpBrandName.trim().toLowerCase(), b.erpBrandName);
    }
    for (const item of catalog) {
      const key = item.brand.trim().toLowerCase();
      if (key && !uniqueByKey.has(key)) {
        uniqueByKey.set(key, item.brand);
      }
    }
    for (const selected of selectedBrands) {
      const key = selected.trim().toLowerCase();
      if (key && !uniqueByKey.has(key)) {
        uniqueByKey.set(key, selected);
      }
    }
    return Array.from(uniqueByKey.values()).sort((a, b) =>
      compareBrandsByPriority(a, b, brands)
    );
  }, [catalog, brands, selectedBrands]);

  const visibleSidebarBrands = useMemo(() => {
    const q = normalizeLookupText(brandFilterQuery);
    const list = allBrands.map((name) => ({
      name,
      count: brandCountMap.get(name.trim().toLowerCase()) ?? 0,
    }));
    if (!q) return list;
    return list.filter((b) =>
      normalizeLookupText(
        `${b.name} ${getLocalizedBrandName(b.name, 'ar')}`
      ).includes(q)
    );
  }, [allBrands, brandCountMap, brandFilterQuery]);

  // "Compatible with component" is only visible in Build a PC and Inks & Cartridges
  const showCompatRefFilter =
    activeTopTabSlug === 'build-a-pc' || activeTopTabSlug === 'inks-cartridges';
  const showPcCompatFacets = activeTopTabSlug === 'build-a-pc';

  // Referenceable parts for "Compatible with component" selector, limited strictly to the selected component/group
  const referenceCandidates = useMemo(() => {
    if (!showCompatRefFilter) return [];
    return catalog.filter((i) =>
      matchesItemGroup(i, selectedItemGroup, itemGroups)
    );
  }, [showCompatRefFilter, catalog, selectedItemGroup, itemGroups]);

  // Clear hidden or out-of-scope compatibility filters when switching categories/components
  useEffect(() => {
    if (!showCompatRefFilter) {
      setCompatCriteria((prev) => {
        if (
          !prev.referenceSku &&
          prev.socket === 'all' &&
          prev.ramType === 'all' &&
          prev.formFactor === 'all' &&
          !prev.minPsuWatts
        ) {
          return prev;
        }
        return {
          referenceSku: null,
          socket: 'all',
          ramType: 'all',
          formFactor: 'all',
          minPsuWatts: null,
        };
      });
      return;
    }

    setCompatCriteria((prev) => {
      let next = prev;
      if (
        !showPcCompatFacets &&
        (prev.socket !== 'all' ||
          prev.ramType !== 'all' ||
          prev.formFactor !== 'all' ||
          prev.minPsuWatts)
      ) {
        next = {
          ...next,
          socket: 'all',
          ramType: 'all',
          formFactor: 'all',
          minPsuWatts: null,
        };
      }
      if (
        next.referenceSku &&
        catalog.length > 0 &&
        !referenceCandidates.some((c) => c.itemCode === next.referenceSku)
      ) {
        next = { ...next, referenceSku: null };
      }
      return next;
    });
  }, [showCompatRefFilter, showPcCompatFacets, catalog.length, referenceCandidates]);

  const maxCatalogPrice = useMemo(() => {
    const prices = catalog.map((i) =>
      currency === 'USD' ? i.priceUsd : i.priceLyd
    );
    return Math.max(...prices, 1000);
  }, [catalog, currency]);

  const [maxPriceLimit, setMaxPriceLimit] = useState<number | null>(null);

  useEffect(() => {
    setMaxPriceLimit(null);
  }, [currency]);

  const effectiveMaxPrice = maxPriceLimit ?? maxCatalogPrice;

  const hasActiveCompatFilter = Boolean(
    compatCriteria.referenceSku ||
      (compatCriteria.socket && compatCriteria.socket !== 'all') ||
      (compatCriteria.ramType && compatCriteria.ramType !== 'all') ||
      (compatCriteria.formFactor && compatCriteria.formFactor !== 'all') ||
      compatCriteria.minPsuWatts
  );

  const filteredEntries = useMemo(() => {
    // When Offers mode is active, prefer the live ERPNext /api/store/offers result set
    const sourceItems = salesOnly && erpOffers !== null ? erpOffers : catalog;

    // Step 1: High-performance bilingual search index when query exists
    const baseList = searchQuery.trim()
      ? searchCatalog(sourceItems, searchQuery, sourceItems.length).map((h) => h.item)
      : sourceItems;

    // Step 2: ERPNext Item Group + Brand + Facets + Shared Compatibility Engine
    const evaluated = baseList
      .filter((item) => {
        if (compatCriteria.referenceSku && showCompatRefFilter) {
          if (activeTopTabSlug === 'build-a-pc') {
            if (!matchesItemGroup(item, 'build-a-pc', itemGroups)) return false;
          } else if (activeTopTabSlug === 'inks-cartridges') {
            if (item.category !== 'printer' && item.category !== 'consumable') {
              return false;
            }
          }
        } else if (!matchesItemGroup(item, selectedItemGroup, itemGroups)) {
          return false;
        }
        if (
          selectedBrands.length > 0 &&
          !selectedBrands.some(
            (b) => b.toLowerCase() === item.brand.toLowerCase()
          )
        ) {
          return false;
        }
        if (inStockOnly && item.stockQty <= 0) return false;
        if (
          salesOnly &&
          !item.onSale &&
          !(item.originalPriceUsd && item.originalPriceUsd > item.priceUsd) &&
          !(item.originalPriceLyd && item.originalPriceLyd > item.priceLyd)
        ) {
          return false;
        }
        const activePrice = currency === 'USD' ? item.priceUsd : item.priceLyd;
        if (activePrice > effectiveMaxPrice) return false;
        return true;
      })
      .map((item) => ({
        item,
        evaluation: evaluateCatalogCompatibility(item, compatCriteria, catalog),
      }))
      .filter(({ evaluation }) => evaluation.compatible);

    // Step 3: Sort (Default relevance prioritizes OEM brands first)
    if (sortMode === 'price-asc') {
      evaluated.sort((a, b) => a.item.priceUsd - b.item.priceUsd);
    } else if (sortMode === 'price-desc') {
      evaluated.sort((a, b) => b.item.priceUsd - a.item.priceUsd);
    } else if (sortMode === 'newest') {
      evaluated.sort((a, b) => b.item.releaseYear - a.item.releaseYear);
    } else if (!searchQuery.trim()) {
      evaluated.sort(
        (a, b) =>
          getBrandPriorityRank(a.item.brand, brands) -
          getBrandPriorityRank(b.item.brand, brands)
      );
    }

    return evaluated;
  }, [
    catalog,
    erpOffers,
    searchQuery,
    selectedItemGroup,
    activeTopTabSlug,
    showCompatRefFilter,
    itemGroups,
    brands,
    selectedBrands,
    inStockOnly,
    salesOnly,
    currency,
    effectiveMaxPrice,
    compatCriteria,
    sortMode,
  ]);

  // Grouped structure for "Categorize by Brand" view (OEM brands first)
  const brandSections = useMemo(() => {
    const map = new Map<string, typeof filteredEntries>();
    for (const entry of filteredEntries) {
      const key = entry.item.brand;
      const existing = map.get(key) ?? [];
      existing.push(entry);
      map.set(key, existing);
    }
    return Array.from(map.entries())
      .map(([brand, entries]) => {
        const groupsCovered = Array.from(
          new Set(
            entries.map((e) => {
              const g = resolveItemGroup(e.item, itemGroups);
              return g
                ? lang === 'ar'
                  ? g.nameAr
                  : g.nameEn
                : CATEGORY_LABELS[e.item.category][lang];
            })
          )
        );
        return { brand, entries, groupsCovered };
      })
      .sort((a, b) => compareBrandsByPriority(a.brand, b.brand, brands));
  }, [filteredEntries, itemGroups, brands, lang]);

  const resetAllFilters = () => {
    setSelectedItemGroup('all');
    setItemGroupSearch('');
    setSearchQuery('');
    setSelectedBrands([]);
    setBrandFilterQuery('');
    setInStockOnly(false);
    setSalesOnly(false);
    setMaxPriceLimit(null);
    setCompatCriteria({
      referenceSku: null,
      socket: 'all',
      ramType: 'all',
      formFactor: 'all',
      minPsuWatts: null,
    });
  };

  const toggleBrand = (brand: string) => {
    setSelectedBrands((prev) =>
      prev.includes(brand) ? prev.filter((b) => b !== brand) : [...prev, brand]
    );
  };

  const selectSingleBrand = (brand: string | null) => {
    if (!brand) {
      setSelectedBrands([]);
    } else if (selectedBrands.length === 1 && selectedBrands[0] === brand) {
      setSelectedBrands([]);
    } else {
      setSelectedBrands([brand]);
    }
  };

  return (
    <main className="max-w-[1360px] mx-auto px-4 sm:px-6 pt-8 space-y-5">
      {/* Page Title, Search by Item Group Picker & Inline Search */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink-primary">
            {salesOnly
              ? lang === 'ar'
                ? 'عروض وخصومات'
                : 'Offers & Discounts'
              : t(lang, 'catalogTitle')}
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            {salesOnly
              ? lang === 'ar'
                ? 'جميع الأصناف التي عليها خصم نشط في نظام ERPNext.'
                : 'All currently discounted items synced directly from ERPNext Pricing Rules.'
              : t(lang, 'catalogSubtitle')}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full lg:w-auto">
          {/* Search by Item Group Combobox */}
          <div ref={itemGroupBoxRef} className="relative w-full sm:w-64">
            <button
              type="button"
              onClick={() => setItemGroupMenuOpen((o) => !o)}
              aria-expanded={itemGroupMenuOpen}
              aria-haspopup="listbox"
              className="w-full h-10 px-3 rounded-md bg-surface border border-hairline hover:border-accent flex items-center justify-between gap-2 text-xs font-semibold text-ink-primary transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 min-w-0">
                <Layers className="w-3.5 h-3.5 text-accent-text shrink-0" />
                <span className="truncate">
                  {selectedGroupObj
                    ? lang === 'ar'
                      ? selectedGroupObj.nameAr
                      : selectedGroupObj.nameEn
                    : lang === 'ar'
                    ? 'البحث حسب مجموعة الأصناف'
                    : 'Search by Item Group'}
                </span>
              </span>
              <span className="flex items-center gap-1 shrink-0">
                {selectedItemGroup !== 'all' && (
                  <span
                    role="button"
                    tabIndex={0}
                    aria-label="Clear item group"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedItemGroup('all');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.stopPropagation();
                        setSelectedItemGroup('all');
                      }
                    }}
                    className="p-0.5 rounded hover:bg-subtle text-ink-secondary hover:text-ink-primary"
                  >
                    <X className="w-3 h-3" />
                  </span>
                )}
                <ChevronDown className="w-3.5 h-3.5 text-ink-secondary" />
              </span>
            </button>

            {itemGroupMenuOpen && (
              <div className="absolute top-full mt-1.5 start-0 end-0 sm:w-80 z-40 bg-surface border border-hairline rounded-lg shadow-xl overflow-hidden">
                <div className="p-2.5 border-b border-hairline bg-subtle/50">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-ink-secondary/70 absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" />
                    <input
                      type="text"
                      value={itemGroupSearch}
                      onChange={(e) => setItemGroupSearch(e.target.value)}
                      autoFocus
                      placeholder={
                        lang === 'ar'
                          ? 'ابحث عن مجموعة أصناف (معالجات، طابعات، UPS...)'
                          : 'Filter ERPNext Item Groups...'
                      }
                      className="w-full h-8 ps-8 pe-7 rounded bg-surface border border-hairline text-xs text-ink-primary placeholder:text-ink-secondary/65 focus:outline-none focus:border-accent"
                    />
                    {itemGroupSearch && (
                      <button
                        type="button"
                        onClick={() => setItemGroupSearch('')}
                        className="absolute top-1/2 -translate-y-1/2 end-2 text-ink-secondary hover:text-ink-primary cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="max-h-72 overflow-y-auto p-1.5 space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedItemGroup('all');
                      setItemGroupMenuOpen(false);
                    }}
                    className={`w-full px-2.5 py-2 rounded text-start text-xs flex items-center justify-between cursor-pointer ${
                      selectedItemGroup === 'all'
                        ? 'bg-accent/15 text-accent-text font-semibold'
                        : 'text-ink-primary hover:bg-subtle'
                    }`}
                  >
                    <span>
                      {lang === 'ar' ? 'كل مجموعات الأصناف' : 'All Item Groups'}
                    </span>
                    <span className="font-mono-tech text-[11px] text-ink-secondary">
                      {catalog.length}
                    </span>
                  </button>

                  {itemGroupSearch.trim() ? (
                    filteredItemGroups.length === 0 ? (
                      <div className="py-5 text-center text-xs text-ink-secondary">
                        {lang === 'ar'
                          ? 'لا توجد مجموعة أصناف مطابقة.'
                          : 'No matching Item Group found.'}
                      </div>
                    ) : (
                      filteredItemGroups.map((grp) => {
                        const count = catalog.filter((i) =>
                          matchesItemGroup(i, grp.slug, itemGroups)
                        ).length;
                        const active = selectedItemGroup === grp.slug;
                        return (
                          <button
                            key={grp.slug}
                            type="button"
                            onClick={() => {
                              setSelectedItemGroup(grp.slug);
                              setItemGroupMenuOpen(false);
                            }}
                            className={`w-full px-2.5 py-2 rounded text-start text-xs flex items-center justify-between gap-2 cursor-pointer ${
                              active
                                ? 'bg-accent/15 text-accent-text font-semibold'
                                : 'text-ink-primary hover:bg-subtle'
                            }`}
                          >
                            <span className="truncate">
                              {lang === 'ar' ? grp.nameAr : grp.nameEn}
                            </span>
                            <span className="font-mono-tech text-[11px] text-ink-secondary shrink-0">
                              {count}
                            </span>
                          </button>
                        );
                      })
                    )
                  ) : (
                    parentGroups.map((parent) => {
                      const children = itemGroups.filter(
                        (g) => !g.isGroup && g.parentGroup === parent.erpGroupName
                      );
                      const parentCount = catalog.filter((i) =>
                        matchesItemGroup(i, parent.slug, itemGroups)
                      ).length;
                      return (
                        <div key={parent.slug} className="pt-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedItemGroup(parent.slug);
                              setItemGroupMenuOpen(false);
                            }}
                            className={`w-full px-2.5 py-1.5 rounded text-start text-[11px] font-bold flex items-center justify-between cursor-pointer ${
                              selectedItemGroup === parent.slug
                                ? 'bg-accent/15 text-accent-text'
                                : 'text-ink-secondary hover:bg-subtle hover:text-ink-primary'
                            }`}
                          >
                            <span>
                              {lang === 'ar' ? parent.nameAr : parent.nameEn}
                            </span>
                            <span className="font-mono-tech text-[10px]">
                              {parentCount}
                            </span>
                          </button>
                          <div className="ps-2 space-y-0.5 mt-0.5">
                            {children.map((child) => {
                              const count = catalog.filter((i) =>
                                matchesItemGroup(i, child.slug, itemGroups)
                              ).length;
                              const active = selectedItemGroup === child.slug;
                              return (
                                <button
                                  key={child.slug}
                                  type="button"
                                  onClick={() => {
                                    setSelectedItemGroup(child.slug);
                                    setItemGroupMenuOpen(false);
                                  }}
                                  className={`w-full px-2.5 py-1.5 rounded text-start text-xs flex items-center justify-between gap-2 cursor-pointer ${
                                    active
                                      ? 'bg-accent/15 text-accent-text font-semibold'
                                      : 'text-ink-primary hover:bg-subtle'
                                  }`}
                                >
                                  <span className="truncate">
                                    {lang === 'ar' ? child.nameAr : child.nameEn}
                                  </span>
                                  <span className="font-mono-tech text-[11px] text-ink-secondary shrink-0">
                                    {count}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Inline Text Search */}
          <div className="relative w-full sm:w-72">
            <Search
              className="w-4 h-4 text-ink-secondary/70 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t(lang, 'searchPlaceholder')}
              className="w-full h-10 ps-9 pe-3 rounded-md bg-surface border border-hairline text-sm text-ink-primary placeholder:text-ink-secondary/65 focus:outline-none focus:border-accent"
            />
          </div>
        </div>
      </div>

      {/* Quick Item Groups Top Bar + Dynamic Subcategories Strip */}
      <div className="space-y-2.5">
        <div className="overflow-x-auto pb-1">
          <div
            role="tablist"
            aria-label={
              lang === 'ar' ? 'مجموعات الأصناف السريعة' : 'Quick Item Groups'
            }
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-subtle border border-hairline"
          >
            {QUICK_PARENT_TABS.map((tab) => {
              const active = activeTopTabSlug === tab.slug;
              return (
                <button
                  key={tab.slug}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => setSelectedItemGroup(tab.slug)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-surface text-ink-primary shadow-xs'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  {lang === 'ar' ? tab.ar : tab.en}
                </button>
              );
            })}
          </div>
        </div>

        {/* Subcategories Bar for Active Parent Department */}
        {activeSubcategories.length > 0 && (
          <div className="overflow-x-auto pb-0.5">
            <div className="inline-flex items-center gap-1.5 text-xs">
              <span className="text-[11px] font-semibold text-ink-secondary shrink-0 me-1">
                {lang === 'ar' ? 'التصنيفات الفرعية:' : 'Subcategories:'}
              </span>

              <button
                type="button"
                onClick={() => setSelectedItemGroup(activeTopTabSlug)}
                className={`px-2.5 py-1 rounded border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedItemGroup === activeTopTabSlug
                    ? 'bg-accent/15 border-accent text-accent-text'
                    : 'bg-surface border-hairline text-ink-secondary hover:text-ink-primary hover:border-accent'
                }`}
              >
                {lang === 'ar' ? 'الكل' : 'All'}
              </button>

              {activeSubcategories.map((sub) => {
                const active = selectedItemGroup === sub.slug;
                const count = catalog.filter((i) =>
                  matchesItemGroup(i, sub.slug, itemGroups)
                ).length;
                return (
                  <button
                    key={sub.slug}
                    type="button"
                    onClick={() => setSelectedItemGroup(sub.slug)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-accent text-white border-accent font-semibold'
                        : 'bg-surface border-hairline text-ink-primary hover:border-accent'
                    }`}
                  >
                    <span>{lang === 'ar' ? sub.nameAr : sub.nameEn}</span>
                    {count > 0 && (
                      <span
                        className={`font-mono-tech text-[10px] tabular-nums ${
                          active ? 'text-white/85' : 'text-ink-secondary'
                        }`}
                      >
                        ({count})
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Categorize by Brand Quick Strip */}
        <div className="bg-surface border border-hairline rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-ink-primary shrink-0 me-1">
              <Tag className="w-3.5 h-3.5 text-accent-text" />
              <span>
                {lang === 'ar'
                  ? 'التصنيف حسب العلامة:'
                  : 'Categorize by Brand:'}
              </span>
            </span>

            <button
              type="button"
              onClick={() => selectSingleBrand(null)}
              className={`px-2.5 py-1 rounded text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                selectedBrands.length === 0
                  ? 'bg-accent text-white border-accent'
                  : 'bg-subtle text-ink-secondary border-hairline hover:text-ink-primary'
              }`}
            >
              {lang === 'ar' ? 'كل العلامات' : 'All Brands'}
            </button>

            {brandStats.map(({ name, count }) => {
              const active = selectedBrands.includes(name);
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => selectSingleBrand(name)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-accent text-white border-accent'
                      : 'bg-subtle text-ink-primary border-hairline hover:border-accent'
                  }`}
                >
                  <span>{name}</span>
                  {catalog.length > 0 && (
                    <span
                      className={`font-mono-tech text-[11px] tabular-nums ${
                        active ? 'text-white/85' : 'text-ink-secondary'
                      }`}
                    >
                      ({count})
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() =>
              setViewMode((prev) => (prev === 'by-brand' ? 'grid' : 'by-brand'))
            }
            className={`inline-flex items-center gap-1.5 h-8 px-3 rounded border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              viewMode === 'by-brand'
                ? 'border-accent bg-accent/15 text-accent-text'
                : 'border-hairline bg-subtle text-ink-primary hover:border-accent'
            }`}
          >
            <Tag className="w-3.5 h-3.5" />
            <span>
              {viewMode === 'by-brand'
                ? lang === 'ar'
                  ? 'مجمّع حسب العلامة ✓'
                  : 'Grouped by Brand ✓'
                : lang === 'ar'
                ? 'تجميع حسب العلامة'
                : 'Group by Brand'}
            </span>
          </button>
        </div>
      </div>

      {/* Main Split: Left Technical & Compatibility Filter Sidebar + Right Product Grid/Brand Sections/Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Mobile Filter Toggle */}
        <div className="lg:hidden flex items-center justify-between">
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((v) => !v)}
            className="inline-flex items-center gap-2 h-10 px-3.5 rounded-md border border-hairline bg-surface text-xs font-semibold text-ink-primary"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>{t(lang, 'filtersHeading')}</span>
          </button>
          <span className="text-xs font-mono-tech text-ink-secondary">
            {filteredEntries.length} {t(lang, 'resultsCount')}
          </span>
        </div>

        {/* Left Sidebar */}
        <aside
          className={`lg:col-span-3 space-y-5 bg-surface border border-hairline rounded-lg p-5 ${
            mobileFiltersOpen ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="flex items-center justify-between border-b border-hairline pb-3">
            <h2 className="text-xs font-bold text-ink-primary flex items-center gap-2">
              {showCompatRefFilter ? (
                <Cpu className="w-4 h-4 text-accent-text" />
              ) : (
                <SlidersHorizontal className="w-4 h-4 text-accent-text" />
              )}
              <span>
                {showCompatRefFilter
                  ? t(lang, 'compatFilterHeading')
                  : t(lang, 'filtersHeading')}
              </span>
            </h2>
            <button
              type="button"
              onClick={resetAllFilters}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-secondary hover:text-accent-text cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{t(lang, 'clearFilters')}</span>
            </button>
          </div>

          {/* Compatibility Algorithm Filter Controls (Visible only in Build a PC & Inks & Cartridges) */}
          {showCompatRefFilter && (
            <div className="space-y-3.5">
              <div>
                <label
                  htmlFor="compat-ref-select"
                  className="block text-xs font-semibold text-ink-primary mb-1.5"
                >
                  {t(lang, 'compatRefPartLabel')}
                </label>
                <select
                  id="compat-ref-select"
                  value={compatCriteria.referenceSku || ''}
                  onChange={(e) =>
                    setCompatCriteria((prev) => ({
                      ...prev,
                      referenceSku: e.target.value || null,
                    }))
                  }
                  className="w-full h-9 px-2.5 rounded-md bg-subtle border border-hairline text-xs text-ink-primary focus:outline-none focus:border-accent"
                >
                  <option value="">{t(lang, 'compatRefNone')}</option>
                  {referenceCandidates.map((part) => (
                    <option key={part.itemCode} value={part.itemCode}>
                      {lang === 'ar' ? part.nameAr : part.nameEn}
                    </option>
                  ))}
                </select>
              </div>

              {showPcCompatFacets && (
                <>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor="compat-socket"
                        className="block text-[11px] font-semibold text-ink-secondary mb-1"
                      >
                        {t(lang, 'compatSocketLabel')}
                      </label>
                      <select
                        id="compat-socket"
                        value={compatCriteria.socket || 'all'}
                        onChange={(e) =>
                          setCompatCriteria((prev) => ({
                            ...prev,
                            socket: e.target.value as 'all' | 'AM5' | 'LGA1700',
                          }))
                        }
                        className="w-full h-9 px-2 rounded-md bg-subtle border border-hairline text-xs font-mono-tech text-ink-primary focus:outline-none focus:border-accent"
                      >
                        <option value="all">{t(lang, 'compatAll')}</option>
                        <option value="AM5">AM5</option>
                        <option value="LGA1700">LGA1700</option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="compat-ram"
                        className="block text-[11px] font-semibold text-ink-secondary mb-1"
                      >
                        {t(lang, 'compatRamLabel')}
                      </label>
                      <select
                        id="compat-ram"
                        value={compatCriteria.ramType || 'all'}
                        onChange={(e) =>
                          setCompatCriteria((prev) => ({
                            ...prev,
                            ramType: e.target.value as 'all' | 'DDR5' | 'DDR4',
                          }))
                        }
                        className="w-full h-9 px-2 rounded-md bg-subtle border border-hairline text-xs font-mono-tech text-ink-primary focus:outline-none focus:border-accent"
                      >
                        <option value="all">{t(lang, 'compatAll')}</option>
                        <option value="DDR5">DDR5</option>
                        <option value="DDR4">DDR4</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor="compat-ff"
                        className="block text-[11px] font-semibold text-ink-secondary mb-1"
                      >
                        {t(lang, 'compatFormFactorLabel')}
                      </label>
                      <select
                        id="compat-ff"
                        value={compatCriteria.formFactor || 'all'}
                        onChange={(e) =>
                          setCompatCriteria((prev) => ({
                            ...prev,
                            formFactor: e.target.value as 'all' | 'ATX' | 'mATX' | 'ITX',
                          }))
                        }
                        className="w-full h-9 px-2 rounded-md bg-subtle border border-hairline text-xs font-mono-tech text-ink-primary focus:outline-none focus:border-accent"
                      >
                        <option value="all">{t(lang, 'compatAll')}</option>
                        <option value="ATX">ATX</option>
                        <option value="mATX">mATX</option>
                        <option value="ITX">ITX</option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="compat-psu"
                        className="block text-[11px] font-semibold text-ink-secondary mb-1"
                      >
                        {t(lang, 'compatMinPsuLabel')}
                      </label>
                      <select
                        id="compat-psu"
                        value={compatCriteria.minPsuWatts || ''}
                        onChange={(e) =>
                          setCompatCriteria((prev) => ({
                            ...prev,
                            minPsuWatts: e.target.value ? Number(e.target.value) : null,
                          }))
                        }
                        className="w-full h-9 px-2 rounded-md bg-subtle border border-hairline text-xs font-mono-tech text-ink-primary focus:outline-none focus:border-accent"
                      >
                        <option value="">{t(lang, 'compatAll')}</option>
                        <option value="650">650W+</option>
                        <option value="850">850W+</option>
                        <option value="1000">1000W+</option>
                      </select>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Max Price Slider */}
          <div className={showCompatRefFilter ? 'pt-4 border-t border-hairline space-y-2' : 'space-y-2'}>
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-ink-primary">
                {t(lang, 'maxPriceLabel')}
              </span>
              <span className="font-mono-tech font-semibold text-ink-primary tabular-nums">
                {formatMoney(
                  currency === 'USD' ? effectiveMaxPrice : effectiveMaxPrice / 4.85,
                  currency === 'LYD' ? effectiveMaxPrice : effectiveMaxPrice * 4.85,
                  currency,
                  lang
                )}
              </span>
            </div>
            <input
              type="range"
              min={currency === 'USD' ? 80 : 400}
              max={maxCatalogPrice}
              step={currency === 'USD' ? 25 : 100}
              value={effectiveMaxPrice}
              onChange={(e) => setMaxPriceLimit(Number(e.target.value))}
              className="w-full accent-[var(--accent-primary)] cursor-pointer"
            />
          </div>

          {/* Stock & Sales Availability */}
          <div className="pt-4 border-t border-hairline space-y-2.5">
            <label className="flex items-center gap-2.5 text-xs font-medium text-ink-primary cursor-pointer">
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => setInStockOnly(e.target.checked)}
                className="rounded border-hairline accent-[var(--accent-primary)]"
              />
              <span>{t(lang, 'inStockOnly')}</span>
            </label>
            <label className="flex items-center gap-2.5 text-xs font-medium text-ink-primary cursor-pointer">
              <input
                type="checkbox"
                checked={salesOnly}
                onChange={(e) => setSalesOnly(e.target.checked)}
                className="rounded border-hairline accent-[var(--accent-primary)]"
              />
              <span>{lang === 'ar' ? 'عروض فقط' : 'Offers Only'}</span>
            </label>
          </div>

          {/* Multi-Select Brands with Inline Filter */}
          <div className="pt-4 border-t border-hairline space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-ink-primary">
                {t(lang, 'brandHeading')}
              </span>
              {selectedBrands.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedBrands([])}
                  className="text-[11px] font-semibold text-accent-text hover:underline cursor-pointer"
                >
                  {lang === 'ar' ? 'الكل' : 'All'}
                </button>
              )}
            </div>
            <input
              type="text"
              value={brandFilterQuery}
              onChange={(e) => setBrandFilterQuery(e.target.value)}
              placeholder={
                lang === 'ar' ? 'تصفية العلامات...' : 'Filter brands...'
              }
              className="w-full h-8 px-2.5 rounded bg-subtle border border-hairline text-xs text-ink-primary placeholder:text-ink-secondary/65 focus:outline-none focus:border-accent"
            />
            <div className="space-y-1.5 max-h-56 overflow-y-auto pe-1">
              {visibleSidebarBrands.length === 0 ? (
                <p className="text-xs text-ink-secondary py-2">
                  {lang === 'ar' ? 'لا توجد علامات مطابقة.' : 'No matching brands.'}
                </p>
              ) : (
                visibleSidebarBrands.map(({ name, count }) => (
                  <label
                    key={name}
                    className="flex items-center justify-between gap-2 text-xs text-ink-secondary hover:text-ink-primary cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={selectedBrands.includes(name)}
                        onChange={() => toggleBrand(name)}
                        className="rounded border-hairline accent-[var(--accent-primary)]"
                      />
                      <span className="truncate">{name}</span>
                    </span>
                    {catalog.length > 0 && (
                      <span className="font-mono-tech text-[11px] text-ink-secondary/80 tabular-nums">
                        {count}
                      </span>
                    )}
                  </label>
                ))
              )}
            </div>
          </div>
        </aside>

        {/* Right Catalog Results */}
        <div className="lg:col-span-9 space-y-4">
          {/* Toolbar: Count, Active Item Group/Brand Summary, Sort, Grid vs. By Brand vs. Spec Table */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-surface border border-hairline rounded-lg px-4 py-2.5">
            <div className="text-xs text-ink-secondary flex flex-wrap items-center gap-2">
              <span className="font-mono-tech font-bold text-ink-primary tabular-nums">
                {filteredEntries.length}
              </span>
              <span>{t(lang, 'resultsCount')}</span>
              {selectedGroupObj && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-accent-text font-semibold">
                    {lang === 'ar'
                      ? selectedGroupObj.nameAr
                      : selectedGroupObj.nameEn}
                  </span>
                </>
              )}
              {selectedBrands.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-ink-primary font-semibold">
                    {selectedBrands.join(', ')}
                  </span>
                </>
              )}
              {hasActiveCompatFilter && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-accent-text font-semibold">
                    {t(lang, 'compatFilterHeading')}
                  </span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <label
                  htmlFor="catalog-sort"
                  className="text-xs text-ink-secondary whitespace-nowrap"
                >
                  {t(lang, 'sortLabel')}
                </label>
                <select
                  id="catalog-sort"
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as SortMode)}
                  className="h-8 px-2 rounded border border-hairline bg-subtle text-xs text-ink-primary"
                >
                  <option value="relevance">{t(lang, 'sortRelevance')}</option>
                  <option value="price-asc">{t(lang, 'sortPriceAsc')}</option>
                  <option value="price-desc">{t(lang, 'sortPriceDesc')}</option>
                  <option value="newest">{t(lang, 'sortNewest')}</option>
                </select>
              </div>

              <div
                role="group"
                aria-label="Layout view"
                className="inline-flex items-center rounded border border-hairline p-0.5 bg-subtle"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`inline-flex items-center gap-1 px-2 py-1 text-xs rounded-[3px] transition-colors cursor-pointer whitespace-nowrap ${
                    viewMode === 'grid'
                      ? 'bg-surface text-ink-primary font-semibold'
                      : 'text-ink-secondary'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t(lang, 'viewGrid')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('by-brand')}
                  className={`inline-flex items-center gap-1 px-2 py-1 text-xs rounded-[3px] transition-colors cursor-pointer whitespace-nowrap ${
                    viewMode === 'by-brand'
                      ? 'bg-surface text-ink-primary font-semibold'
                      : 'text-ink-secondary'
                  }`}
                >
                  <Tag className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">
                    {lang === 'ar' ? 'حسب العلامة' : 'By Brand'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`inline-flex items-center gap-1 px-2 py-1 text-xs rounded-[3px] transition-colors cursor-pointer whitespace-nowrap ${
                    viewMode === 'table'
                      ? 'bg-surface text-ink-primary font-semibold'
                      : 'text-ink-secondary'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t(lang, 'viewTable')}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Empty State or Results */}
          {filteredEntries.length === 0 ? (
            <div className="bg-surface border border-hairline rounded-lg py-16 px-6 text-center space-y-3">
              <h3 className="text-base font-bold text-ink-primary">
                {salesOnly
                  ? isLoadingOffers
                    ? lang === 'ar'
                      ? 'جاري جلب العروض من ERPNext...'
                      : 'Fetching discounted items from ERPNext...'
                    : lang === 'ar'
                    ? 'لا توجد عروض نشطة حالياً'
                    : 'No Active Offers Right Now'
                  : catalog.length === 0
                  ? lang === 'ar'
                    ? 'المتجر جاهز للربط مع ERPNext'
                    : 'Catalog Ready for ERPNext Sync'
                  : t(lang, 'noResultsTitle')}
              </h3>
              <p className="text-xs text-ink-secondary max-w-sm mx-auto">
                {salesOnly
                  ? lang === 'ar'
                    ? 'أي صنف يحصل على خصم عبر قواعد التسعير (Pricing Rules) أو تخفيض السعر في نظام ERPNext سيظهر هنا تلقائياً.'
                    : 'Any item discounted via ERPNext Pricing Rules or promotional Item Price markdowns will appear here automatically.'
                  : catalog.length === 0
                  ? lang === 'ar'
                    ? 'لا توجد منتجات حالياً. أضف بيانات اتصال ERPNext في الخادم لعرض الأصناف والأسعار والمخزون المباشر.'
                    : 'No products are loaded yet. Configure your ERPNext connection on the backend to populate live items, prices, and stock.'
                  : selectedGroupObj
                  ? lang === 'ar'
                    ? `لا توجد منتجات متوفرة حالياً ضمن مجموعة الأصناف "${selectedGroupObj.nameAr}". يتم مزامنة الأصناف فور إضافتها في ERPNext.`
                    : `No items are currently stocked under ERPNext Item Group "${selectedGroupObj.erpGroupName}". Items appear automatically once synced from ERPNext.`
                  : t(lang, 'noResultsDesc')}
              </p>
              {(catalog.length > 0 || salesOnly) && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md bg-accent hover:bg-accent-hover text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t(lang, 'clearFilters')}</span>
                </button>
              )}
            </div>
          ) : viewMode === 'by-brand' ? (
            /* Categorize by Brand View */
            <div className="space-y-8">
              {brandSections.map(({ brand, entries, groupsCovered }) => (
                <section
                  key={brand}
                  aria-label={brand}
                  className="space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-surface border border-hairline rounded-lg px-4 py-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2.5">
                        <h2 className="text-base font-bold text-ink-primary">
                          {getLocalizedBrandName(brand, lang)}
                        </h2>
                        <span className="font-mono-tech text-xs text-ink-secondary tabular-nums">
                          {entries.length}{' '}
                          {lang === 'ar' ? 'منتج' : entries.length === 1 ? 'item' : 'items'}
                        </span>
                      </div>
                      <p className="text-[11px] text-ink-secondary mt-0.5 truncate">
                        {groupsCovered.join(' · ')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => selectSingleBrand(brand)}
                      className="text-xs font-semibold text-accent-text hover:underline cursor-pointer whitespace-nowrap"
                    >
                      {selectedBrands.length === 1 && selectedBrands[0] === brand
                        ? lang === 'ar'
                          ? 'عرض كل العلامات'
                          : 'Show all brands'
                        : lang === 'ar'
                        ? `تصفية ${brand} فقط`
                        : `Filter ${brand} only`}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
                    {entries.map(({ item, evaluation }) => (
                      <ProductCard
                        key={item.itemCode}
                        item={item}
                        compatibilityNote={
                          hasActiveCompatFilter ? evaluation : undefined
                        }
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
              {filteredEntries.map(({ item, evaluation }) => (
                <ProductCard
                  key={item.itemCode}
                  item={item}
                  compatibilityNote={hasActiveCompatFilter ? evaluation : undefined}
                />
              ))}
            </div>
          ) : (
            /* Technical Spec Table View */
            <div className="bg-surface border border-hairline rounded-lg overflow-x-auto">
              <table className="w-full text-start border-collapse text-xs">
                <thead>
                  <tr className="border-b border-hairline bg-subtle text-ink-secondary">
                    <th className="py-3 px-4 text-start font-semibold">
                      {t(lang, 'skuLabel')}
                    </th>
                    <th className="py-3 px-4 text-start font-semibold">
                      {lang === 'ar' ? 'القطعة والمواصفات' : 'Component & Primary Specs'}
                    </th>
                    <th className="py-3 px-4 text-start font-semibold">
                      {lang === 'ar' ? 'مجموعة الأصناف' : 'Item Group'}
                    </th>
                    <th className="py-3 px-4 text-start font-semibold">
                      {lang === 'ar' ? 'التوفر' : 'Stock'}
                    </th>
                    <th className="py-3 px-4 text-end font-semibold">
                      {lang === 'ar' ? 'السعر' : 'Price'}
                    </th>
                    <th className="py-3 px-4 text-end font-semibold">
                      {lang === 'ar' ? 'إجراء' : 'Action'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {filteredEntries.map(({ item, evaluation }) => {
                    const grp = resolveItemGroup(item, itemGroups);
                    return (
                      <tr
                        key={item.itemCode}
                        className="hover:bg-subtle/60 transition-colors"
                      >
                        <td className="py-3 px-4 font-mono-tech text-ink-secondary whitespace-nowrap">
                          {item.itemCode}
                        </td>
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() =>
                              navigate('product', { sku: item.itemCode })
                            }
                            className="text-start font-semibold text-ink-primary hover:text-accent-text cursor-pointer"
                          >
                            {lang === 'ar' ? item.nameAr : item.nameEn}
                          </button>
                          <div className="text-[11px] text-ink-secondary mt-0.5 flex flex-wrap items-center gap-x-2">
                            <span className="font-semibold text-ink-primary/90">
                              {item.brand}
                            </span>
                            {item.specs.slice(0, 3).map((s) => (
                              <span key={s.labelEn} className="font-mono-tech">
                                · {lang === 'ar' ? s.valueAr : s.valueEn}
                              </span>
                            ))}
                          </div>
                          {hasActiveCompatFilter && evaluation.matchedRules && (
                            <div className="text-[11px] font-medium text-accent-text mt-0.5">
                              {t(lang, 'compatibleBadge')} ·{' '}
                              {lang === 'ar'
                                ? evaluation.reasonsAr.join(' / ')
                                : evaluation.reasonsEn.join(' / ')}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-ink-secondary">
                          {grp
                            ? lang === 'ar'
                              ? grp.nameAr
                              : grp.nameEn
                            : CATEGORY_LABELS[item.category][lang]}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap font-mono-tech">
                          <span
                            className={
                              item.stockQty > 6
                                ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                                : item.stockQty > 0
                                ? 'text-amber-700 dark:text-amber-400 font-semibold'
                                : 'text-red-600 dark:text-red-400 font-semibold'
                            }
                          >
                            {item.stockQty} {t(lang, 'unitsLeft')}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-end font-mono-tech font-bold text-ink-primary tabular-nums whitespace-nowrap">
                          {formatMoney(item.priceUsd, item.priceLyd, currency, lang)}
                        </td>
                        <td className="py-3 px-4 text-end whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => addToCart(item.itemCode)}
                            className="inline-flex items-center gap-1 h-8 px-2.5 rounded bg-accent hover:bg-accent-hover text-white font-semibold transition-colors cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{t(lang, 'addToCart')}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
