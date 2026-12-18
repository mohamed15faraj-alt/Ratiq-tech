import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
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
import { StoreLink } from '../components/StoreLink';
import { useStore } from '../context/StoreContext';
import { FALLBACK_LYD_RATE } from '../data/catalogData';
import { getBrandsForScope, type BrandScopeEntry } from '../lib/brandScope';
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
  normalizeGroupSlug,
  normalizeLookupText,
  resolveItemGroup,
  searchItemGroups,
} from '../lib/itemGroupHelpers';
import { searchCatalog } from '../lib/searchIndex';
import {
  buildCatalogUrl,
  parseLocation,
  type CatalogUrlState,
} from '../lib/router';
import type { CatalogItem, CompatibilityFilterCriteria } from '../types/store';

const QUICK_PARENT_TABS: Array<{ slug: string; en: string; ar: string }> = [
  { slug: 'all', en: 'All Products', ar: 'جميع المنتجات' },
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

type SortMode = 'relevance' | 'price-asc' | 'price-desc' | 'newest';
type ViewMode = 'grid' | 'by-brand' | 'table';

type CatalogFilterState = {
  brands: string[];
  tags: string[];
  inStockOnly: boolean;
  offersOnly: boolean;
  maxPrice: number | null;
  compat: CompatibilityFilterCriteria;
};

const INITIAL_COMPAT: CompatibilityFilterCriteria = {
  referenceSku: null,
  socket: 'all',
  ramType: 'all',
  formFactor: 'all',
  minPsuWatts: null,
};

const INITIAL_FILTERS: CatalogFilterState = {
  brands: [],
  tags: [],
  inStockOnly: false,
  offersOnly: false,
  maxPrice: null,
  compat: INITIAL_COMPAT,
};

function filtersFromUrlState(
  state: CatalogUrlState | undefined
): CatalogFilterState {
  if (!state) {
    return {
      ...INITIAL_FILTERS,
      brands: [],
      tags: [],
      compat: { ...INITIAL_COMPAT },
    };
  }
  return {
    brands: [...state.brands],
    tags: [...state.tags],
    inStockOnly: state.inStockOnly,
    offersOnly: state.offersOnly,
    maxPrice: state.maxPrice,
    compat: { ...INITIAL_COMPAT, ...state.compat },
  };
}

function sameStringSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const setB = new Set(b);
  return a.every((item) => setB.has(item));
}

function urlStateFromParsed(
  state: CatalogUrlState | undefined
): CatalogUrlState {
  const filters = filtersFromUrlState(state);
  return {
    itemGroup: state?.itemGroup
      ? normalizeGroupSlug(state.itemGroup)
      : 'all',
    brands: filters.brands,
    tags: filters.tags,
    inStockOnly: filters.inStockOnly,
    offersOnly: filters.offersOnly,
    maxPrice: filters.maxPrice,
    search: state?.search || '',
    sort: state?.sort || 'relevance',
    view: state?.view || 'grid',
    compat: filters.compat,
  };
}

export function CatalogPage() {
  const {
    lang,
    currency,
    catalog,
    itemGroups,
    brands,
    catalogPreset,
    clearCatalogPreset,
    addToCart,
  } = useStore();

  // Hydrate the full committed/draft filter state from the URL once on mount,
  // so pasted or refreshed deep catalog links restore exactly.
  const initialCatalogState = useMemo(() => {
    const parsed = parseLocation(window.location.pathname, window.location.search);
    return parsed.page === 'catalog' ? parsed.catalogState : undefined;
  }, []);

  const [selectedItemGroup, setSelectedItemGroup] = useState<string>(() =>
    initialCatalogState?.itemGroup
      ? normalizeGroupSlug(initialCatalogState.itemGroup)
      : 'all'
  );
  const [itemGroupSearch, setItemGroupSearch] = useState('');
  const [itemGroupMenuOpen, setItemGroupMenuOpen] = useState(false);
  const itemGroupBoxRef = useRef<HTMLDivElement>(null);

  const [searchQuery, setSearchQuery] = useState<string>(
    () => initialCatalogState?.search || ''
  );
  const [brandFilterQuery, setBrandFilterQuery] = useState('');
  const [brandsExpanded, setBrandsExpanded] = useState(false);
  const [applied, setApplied] = useState<CatalogFilterState>(() =>
    filtersFromUrlState(initialCatalogState)
  );
  const [draft, setDraft] = useState<CatalogFilterState>(() =>
    filtersFromUrlState(initialCatalogState)
  );
  const [erpOffers, setErpOffers] = useState<CatalogItem[] | null>(null);
  const [isLoadingOffers, setIsLoadingOffers] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>(
    () => initialCatalogState?.sort || 'relevance'
  );
  const [viewMode, setViewMode] = useState<ViewMode>(
    () => initialCatalogState?.view || 'grid'
  );
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const updateDraft = (patch: Partial<CatalogFilterState>) =>
    setDraft((prev) => ({ ...prev, ...patch }));

  const updateDraftCompat = (patch: Partial<CompatibilityFilterCriteria>) =>
    setDraft((prev) => ({ ...prev, compat: { ...prev.compat, ...patch } }));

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
      setSelectedItemGroup(
        catalogPreset.itemGroup ? normalizeGroupSlug(catalogPreset.itemGroup) : 'all'
      );
    } else if (catalogPreset.category !== undefined) {
      setSelectedItemGroup(categoryToItemGroupSlug(catalogPreset.category));
    }
    if (catalogPreset.brand !== undefined) {
      const nextBrands = catalogPreset.brand ? [catalogPreset.brand] : [];
      setApplied((prev) => ({ ...prev, brands: nextBrands }));
      setDraft((prev) => ({ ...prev, brands: nextBrands }));
    }
    if (catalogPreset.groupByBrand !== undefined) {
      setViewMode(catalogPreset.groupByBrand ? 'by-brand' : 'grid');
    }
    if (catalogPreset.search !== undefined) {
      setSearchQuery(catalogPreset.search);
    }
    if (catalogPreset.referenceSku !== undefined) {
      const nextSku = catalogPreset.referenceSku;
      setApplied((prev) => ({
        ...prev,
        compat: { ...prev.compat, referenceSku: nextSku },
      }));
      setDraft((prev) => ({
        ...prev,
        compat: { ...prev.compat, referenceSku: nextSku },
      }));
    }
    if (catalogPreset.salesOnly !== undefined) {
      const nextOffers = catalogPreset.salesOnly;
      setApplied((prev) => ({ ...prev, offersOnly: nextOffers }));
      setDraft((prev) => ({ ...prev, offersOnly: nextOffers }));
    }
    clearCatalogPreset();
  }, [catalogPreset, clearCatalogPreset]);

  // Keep the address bar in sync with committed catalog state. Draft edits
  // (sidebar checkboxes, price slider) never reach this effect. Structural
  // changes push a history entry; transient changes (search typing, sort,
  // layout) replace the current entry.
  const urlStateRef = useRef<CatalogUrlState>(
    urlStateFromParsed(initialCatalogState)
  );
  const buildUrlState = (): CatalogUrlState => ({
    itemGroup: selectedItemGroup,
    brands: applied.brands,
    tags: applied.tags,
    inStockOnly: applied.inStockOnly,
    offersOnly: applied.offersOnly,
    maxPrice: applied.maxPrice,
    search: searchQuery,
    sort: sortMode,
    view: viewMode,
    compat: applied.compat,
  });

  useEffect(() => {
    // Navigation presets are pushed by `navigate()` already; wait until the
    // preset has been applied so we don't overwrite the forward stack.
    if (catalogPreset) return;
    const nextState = buildUrlState();
    const nextUrl = buildCatalogUrl(nextState);
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    const prev = urlStateRef.current;
    urlStateRef.current = nextState;
    if (currentUrl === nextUrl) return;

    const structuralChange =
      prev.itemGroup !== nextState.itemGroup ||
      prev.brands.join('\u0000') !== nextState.brands.join('\u0000') ||
      prev.tags.join('\u0000') !== nextState.tags.join('\u0000') ||
      prev.inStockOnly !== nextState.inStockOnly ||
      prev.offersOnly !== nextState.offersOnly ||
      prev.maxPrice !== nextState.maxPrice ||
      JSON.stringify(prev.compat) !== JSON.stringify(nextState.compat);

    window.history[structuralChange ? 'pushState' : 'replaceState'](
      {},
      '',
      nextUrl
    );
  }, [
    selectedItemGroup,
    applied,
    searchQuery,
    sortMode,
    viewMode,
    catalogPreset,
  ]);

  // Browser Back/Forward inside the catalog: rehydrate every facet from the URL.
  useEffect(() => {
    const onPopState = () => {
      const parsed = parseLocation(
        window.location.pathname,
        window.location.search
      );
      if (parsed.page !== 'catalog' || !parsed.catalogState) return;
      const state = parsed.catalogState;
      const nextFilters = filtersFromUrlState(state);
      urlStateRef.current = state;
      setSelectedItemGroup(
        state.itemGroup ? normalizeGroupSlug(state.itemGroup) : 'all'
      );
      setApplied(nextFilters);
      setDraft(nextFilters);
      setSearchQuery(state.search);
      setSortMode(state.sort);
      setViewMode(state.view);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Fetch discounted items live from ERPNext (/api/store/offers) whenever Offers view is active
  useEffect(() => {
    if (!applied.offersOnly) {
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
  }, [applied.offersOnly]);

  const selectedGroupObj = useMemo(() => {
    if (selectedItemGroup === 'all') return null;
    const slug = normalizeGroupSlug(selectedItemGroup);
    return (
      itemGroups.find(
        (g) => g.slug === slug || g.erpGroupName === selectedItemGroup
      ) ?? null
    );
  }, [itemGroups, selectedItemGroup]);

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

  const navGroups = useMemo(
    () =>
      itemGroups.filter(
        (g) => g.isGroup || g.parentGroup === 'All Item Groups'
      ),
    [itemGroups]
  );

  const filteredItemGroups = useMemo(
    () => searchItemGroups(itemGroups, itemGroupSearch),
    [itemGroups, itemGroupSearch]
  );

  // Shared category-scoped brand directory (chip strip + sidebar)
  const scopedBrands = useMemo(
    () =>
      getBrandsForScope(catalog, itemGroups, brands, selectedItemGroup),
    [catalog, itemGroups, brands, selectedItemGroup]
  );

  // Pin currently applied brands in the strip if department switched so user can uncheck them
  const stripBrands = useMemo(() => {
    const existing = new Set(scopedBrands.map((b) => b.name.toLowerCase()));
    const pinned: BrandScopeEntry[] = applied.brands
      .filter((name) => !existing.has(name.toLowerCase()))
      .map((name) => ({
        name,
        count: 0,
        isPlaceholder: catalog.length === 0,
      }));
    return pinned.length > 0 ? [...pinned, ...scopedBrands] : scopedBrands;
  }, [scopedBrands, applied.brands, catalog.length]);

  const sidebarBrandsSource = useMemo(() => {
    const existing = new Set(scopedBrands.map((b) => b.name.toLowerCase()));
    const checkedNames = Array.from(new Set([...draft.brands, ...applied.brands]));
    const pinned: BrandScopeEntry[] = checkedNames
      .filter((name) => !existing.has(name.toLowerCase()))
      .map((name) => ({
        name,
        count: 0,
        isPlaceholder: catalog.length === 0,
      }));
    return pinned.length > 0 ? [...pinned, ...scopedBrands] : scopedBrands;
  }, [scopedBrands, draft.brands, applied.brands, catalog.length]);

  const filteredSidebarBrands = useMemo(() => {
    const q = normalizeLookupText(brandFilterQuery);
    if (!q) return sidebarBrandsSource;
    return sidebarBrandsSource.filter((b) =>
      normalizeLookupText(
        `${b.name} ${getLocalizedBrandName(b.name, 'ar')}`
      ).includes(q)
    );
  }, [sidebarBrandsSource, brandFilterQuery]);

  const collapsedSidebarBrands = useMemo(() => {
    if (brandsExpanded || brandFilterQuery.trim()) return filteredSidebarBrands;
    const isChecked = (name: string) =>
      draft.brands.includes(name) || applied.brands.includes(name);
    const selected = filteredSidebarBrands.filter((b) => isChecked(b.name));
    const rest = filteredSidebarBrands.filter((b) => !isChecked(b.name));
    return [...selected, ...rest.slice(0, Math.max(0, 5 - selected.length))];
  }, [
    filteredSidebarBrands,
    brandsExpanded,
    brandFilterQuery,
    draft.brands,
    applied.brands,
  ]);

  const hiddenBrandCount = Math.max(
    0,
    filteredSidebarBrands.length - collapsedSidebarBrands.length
  );

  // Facet options come from the tags actually present in the catalogue, so a
  // merchandiser can add AM4, LGA1851, E-ATX... without a code change.
  const compatibilityOptions = useMemo(() => {
    const sockets = new Set<string>();
    const rams = new Set<string>();
    const formFactors = new Set<string>();
    const psuWatts = new Set<number>();
    for (const item of catalog) {
      const c = item.compatibility;
      if (c.socket) sockets.add(c.socket);
      c.supportedSockets?.forEach((s) => sockets.add(s));
      if (c.ramType) rams.add(c.ramType);
      if (c.formFactor) formFactors.add(c.formFactor);
      c.supportedFormFactors?.forEach((f) => formFactors.add(f));
      if (c.psuWatts) psuWatts.add(c.psuWatts);
    }
    const sorted = (values: Set<string>) =>
      Array.from(values).sort((a, b) => a.localeCompare(b));
    return {
      sockets: sorted(sockets),
      rams: sorted(rams),
      formFactors: sorted(formFactors),
      psuWatts: Array.from(psuWatts).sort((a, b) => a - b),
    };
  }, [catalog]);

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
    const sanitizeCompat = (
      prev: CompatibilityFilterCriteria
    ): CompatibilityFilterCriteria => {
      if (!showCompatRefFilter) {
        if (
          !prev.referenceSku &&
          prev.socket === 'all' &&
          prev.ramType === 'all' &&
          prev.formFactor === 'all' &&
          !prev.minPsuWatts
        ) {
          return prev;
        }
        return INITIAL_COMPAT;
      }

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
    };

    setApplied((prev) => {
      const nextCompat = sanitizeCompat(prev.compat);
      return nextCompat === prev.compat ? prev : { ...prev, compat: nextCompat };
    });
    setDraft((prev) => {
      const nextCompat = sanitizeCompat(prev.compat);
      return nextCompat === prev.compat ? prev : { ...prev, compat: nextCompat };
    });
  }, [showCompatRefFilter, showPcCompatFacets, catalog.length, referenceCandidates]);

  const priceStep = currency === 'USD' ? 25 : 100;

  const priceRange = useMemo(() => {
    const source = applied.offersOnly && erpOffers ? erpOffers : catalog;
    const prices = source
      .filter((i) => matchesItemGroup(i, selectedItemGroup, itemGroups))
      .map((i) => (currency === 'USD' ? i.priceUsd : i.priceLyd))
      .filter((p) => Number.isFinite(p) && p > 0);
    if (prices.length === 0) return null;
    return {
      min: 0,
      max: Math.ceil(Math.max(...prices) / priceStep) * priceStep,
      step: priceStep,
    };
  }, [
    catalog,
    erpOffers,
    applied.offersOnly,
    selectedItemGroup,
    itemGroups,
    currency,
    priceStep,
  ]);

  // Currency switch clears price limits (applied + draft) while keeping other draft edits
  useEffect(() => {
    setApplied((prev) =>
      prev.maxPrice === null ? prev : { ...prev, maxPrice: null }
    );
    setDraft((prev) =>
      prev.maxPrice === null ? prev : { ...prev, maxPrice: null }
    );
  }, [currency]);

  const appliedMaxPrice =
    priceRange === null ||
      applied.maxPrice === null ||
      applied.maxPrice >= priceRange.max
      ? null
      : applied.maxPrice;

  const draftPriceValue =
    priceRange === null
      ? null
      : draft.maxPrice === null || draft.maxPrice >= priceRange.max
        ? priceRange.max
        : Math.max(0, draft.maxPrice);

  const money = (amount: number) =>
    currency === 'USD'
      ? formatMoney(amount, amount * FALLBACK_LYD_RATE, 'USD', lang)
      : formatMoney(amount / FALLBACK_LYD_RATE, amount, 'LYD', lang);

  const changedCount = useMemo(() => {
    let count = 0;
    if (!sameStringSet(draft.brands, applied.brands)) count += 1;
    if (!sameStringSet(draft.tags, applied.tags)) count += 1;
    if (draft.inStockOnly !== applied.inStockOnly) count += 1;
    if (draft.offersOnly !== applied.offersOnly) count += 1;
    if (draft.maxPrice !== applied.maxPrice) count += 1;
    if (draft.compat.referenceSku !== applied.compat.referenceSku) count += 1;
    if ((draft.compat.socket || 'all') !== (applied.compat.socket || 'all'))
      count += 1;
    if ((draft.compat.ramType || 'all') !== (applied.compat.ramType || 'all'))
      count += 1;
    if (
      (draft.compat.formFactor || 'all') !==
      (applied.compat.formFactor || 'all')
    )
      count += 1;
    if (
      (draft.compat.minPsuWatts ?? null) !== (applied.compat.minPsuWatts ?? null)
    )
      count += 1;
    return count;
  }, [draft, applied]);

  const isDirty = changedCount > 0;

  // Tags are scoped to the active applied department/brand/price/stock scope.
  const availableTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of catalog) {
      if (!matchesItemGroup(item, selectedItemGroup, itemGroups)) continue;
      if (
        applied.brands.length > 0 &&
        !applied.brands.some(
          (b) => b.toLowerCase() === item.brand.toLowerCase()
        )
      ) {
        continue;
      }
      if (applied.inStockOnly && item.stockQty <= 0) continue;
      if (
        applied.offersOnly &&
        !item.onSale &&
        !(item.originalPriceUsd && item.originalPriceUsd > item.priceUsd) &&
        !(item.originalPriceLyd && item.originalPriceLyd > item.priceLyd)
      ) {
        continue;
      }
      const activePrice = currency === 'USD' ? item.priceUsd : item.priceLyd;
      if (appliedMaxPrice !== null && activePrice > appliedMaxPrice) continue;
      for (const raw of item.tags ?? []) {
        const tag = raw.trim();
        if (!tag) continue;
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([tag, count]) => ({ tag, count }));
  }, [
    catalog,
    selectedItemGroup,
    itemGroups,
    applied.brands,
    applied.inStockOnly,
    applied.offersOnly,
    currency,
    appliedMaxPrice,
  ]);

  const hasActiveCompatFilter = Boolean(
    applied.compat.referenceSku ||
    (applied.compat.socket && applied.compat.socket !== 'all') ||
    (applied.compat.ramType && applied.compat.ramType !== 'all') ||
    (applied.compat.formFactor && applied.compat.formFactor !== 'all') ||
    applied.compat.minPsuWatts
  );

  const filteredEntries = useMemo(() => {
    // When Offers mode is active, prefer the live ERPNext /api/store/offers result set
    const sourceItems =
      applied.offersOnly && erpOffers !== null ? erpOffers : catalog;

    // Step 1: High-performance bilingual search index when query exists
    const baseList = searchQuery.trim()
      ? searchCatalog(sourceItems, searchQuery, sourceItems.length).map(
        (h) => h.item
      )
      : sourceItems;

    // Step 2: ERPNext Item Group + Applied Filters + Shared Compatibility Engine
    const evaluated = baseList
      .filter((item) => {
        if (applied.compat.referenceSku && showCompatRefFilter) {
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
          applied.brands.length > 0 &&
          !applied.brands.some(
            (b) => b.toLowerCase() === item.brand.toLowerCase()
          )
        ) {
          return false;
        }
        if (applied.inStockOnly && item.stockQty <= 0) return false;
        if (
          applied.tags.length > 0 &&
          !applied.tags.every((tag) =>
            (item.tags ?? []).some(
              (candidate) => candidate.toLowerCase() === tag.toLowerCase()
            )
          )
        ) {
          return false;
        }
        if (
          applied.offersOnly &&
          !item.onSale &&
          !(item.originalPriceUsd && item.originalPriceUsd > item.priceUsd) &&
          !(item.originalPriceLyd && item.originalPriceLyd > item.priceLyd)
        ) {
          return false;
        }
        const activePrice = currency === 'USD' ? item.priceUsd : item.priceLyd;
        if (appliedMaxPrice !== null && activePrice > appliedMaxPrice) {
          return false;
        }
        return true;
      })
      .map((item) => ({
        item,
        evaluation: evaluateCatalogCompatibility(item, applied.compat, catalog),
      }))
      .filter(({ evaluation }) => evaluation.compatible);

    // Step 3: Sort (Default relevance prioritizes OEM brands first)
    const itemPrice = (item: CatalogItem) =>
      currency === 'USD' ? item.priceUsd : item.priceLyd;
    if (sortMode === 'price-asc') {
      evaluated.sort((a, b) => itemPrice(a.item) - itemPrice(b.item));
    } else if (sortMode === 'price-desc') {
      evaluated.sort((a, b) => itemPrice(b.item) - itemPrice(a.item));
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
    applied,
    currency,
    appliedMaxPrice,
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

  const applyFilters = () => {
    setApplied(draft);
    setMobileFiltersOpen(false);
  };

  const resetAllFilters = () => {
    setApplied(INITIAL_FILTERS);
    setDraft(INITIAL_FILTERS);
    setBrandFilterQuery('');
    setBrandsExpanded(false);
  };

  const toggleDraftBrand = (brand: string) => {
    setDraft((prev) => ({
      ...prev,
      brands: prev.brands.includes(brand)
        ? prev.brands.filter((b) => b !== brand)
        : [...prev.brands, brand],
    }));
  };

  const toggleDraftTag = (tag: string) => {
    setDraft((prev) => ({
      ...prev,
      tags: prev.tags.includes(tag)
        ? prev.tags.filter((t) => t !== tag)
        : [...prev.tags, tag],
    }));
  };

  const selectSingleBrand = (brand: string | null) => {
    const computeNext = (prevBrands: string[]) => {
      if (!brand) return [];
      if (prevBrands.length === 1 && prevBrands[0] === brand) return [];
      return [brand];
    };
    const nextBrands = computeNext(applied.brands);
    setApplied((prev) => ({ ...prev, brands: nextBrands }));
    setDraft((prev) => ({ ...prev, brands: nextBrands }));
  };

  return (
    <main className="max-w-[1360px] mx-auto px-4 sm:px-6 pt-8 space-y-5">
      {/* Page Title, Search by Item Group Picker & Inline Search */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink-primary">
            {applied.offersOnly
              ? lang === 'ar'
                ? 'عروض وخصومات'
                : 'Offers & Discounts'
              : t(lang, 'catalogTitle')}
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            {applied.offersOnly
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
                    className={`w-full px-2.5 py-2 rounded text-start text-xs flex items-center justify-between cursor-pointer ${selectedItemGroup === 'all'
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
                            className={`w-full px-2.5 py-2 rounded text-start text-xs flex items-center justify-between gap-2 cursor-pointer ${active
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
                    navGroups.map((parent) => {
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
                            className={`w-full px-2.5 py-1.5 rounded text-start text-[11px] font-bold flex items-center justify-between cursor-pointer ${selectedItemGroup === parent.slug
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
                                  className={`w-full px-2.5 py-1.5 rounded text-start text-xs flex items-center justify-between gap-2 cursor-pointer ${active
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
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${active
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
                className={`px-2.5 py-1 rounded border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${selectedItemGroup === activeTopTabSlug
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
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${active
                      ? 'bg-accent text-white border-accent font-semibold'
                      : 'bg-surface border-hairline text-ink-primary hover:border-accent'
                      }`}
                  >
                    <span>{lang === 'ar' ? sub.nameAr : sub.nameEn}</span>
                    {count > 0 && (
                      <span
                        className={`font-mono-tech text-[10px] tabular-nums ${active ? 'text-white/85' : 'text-ink-secondary'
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
        <div className="bg-surface border border-hairline rounded-lg px-4 py-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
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
                className={`px-2.5 py-1 rounded text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${applied.brands.length === 0
                  ? 'bg-accent text-white border-accent'
                  : 'bg-subtle text-ink-secondary border-hairline hover:text-ink-primary'
                  }`}
              >
                {lang === 'ar' ? 'كل العلامات' : 'All Brands'}
              </button>

              {stripBrands.map(({ name, count }) => {
                const active = applied.brands.includes(name);
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => selectSingleBrand(name)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${active
                      ? 'bg-accent text-white border-accent'
                      : 'bg-subtle text-ink-primary border-hairline hover:border-accent'
                      }`}
                  >
                    <span>{name}</span>
                    {catalog.length > 0 && (
                      <span
                        className={`font-mono-tech text-[11px] tabular-nums ${active ? 'text-white/85' : 'text-ink-secondary'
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
              className={`inline-flex items-center gap-1.5 h-8 px-3 rounded border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${viewMode === 'by-brand'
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
          {catalog.length === 0 && (
            <p className="text-[11px] text-ink-secondary">
              {t(lang, 'brandPlaceholderNotice')}
            </p>
          )}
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
          className={`lg:col-span-3 space-y-5 bg-surface border border-hairline rounded-lg p-5 ${mobileFiltersOpen ? 'block' : 'hidden lg:block'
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

          {/* Sidebar Price & Relevance Sort (Applies Immediately) */}
          <div className="space-y-1.5">
            <label
              htmlFor="sidebar-sort"
              className="block text-xs font-semibold text-ink-primary"
            >
              {t(lang, 'sortLabel')}
            </label>
            <select
              id="sidebar-sort"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="w-full h-8 px-2 rounded border border-hairline bg-subtle text-xs text-ink-primary focus:outline-none focus:border-accent"
            >
              <option value="relevance">{t(lang, 'sortRelevance')}</option>
              <option value="price-asc">{t(lang, 'sortPriceAsc')}</option>
              <option value="price-desc">{t(lang, 'sortPriceDesc')}</option>
              <option value="newest">{t(lang, 'sortNewest')}</option>
            </select>
          </div>

          {/* Compatibility Algorithm Filter Controls (Visible only in Build a PC & Inks & Cartridges) */}
          {showCompatRefFilter && (
            <div className="pt-4 border-t border-hairline space-y-3.5">
              <div>
                <label
                  htmlFor="compat-ref-select"
                  className="block text-xs font-semibold text-ink-primary mb-1.5"
                >
                  {t(lang, 'compatRefPartLabel')}
                </label>
                <select
                  id="compat-ref-select"
                  value={draft.compat.referenceSku || ''}
                  onChange={(e) =>
                    updateDraftCompat({
                      referenceSku: e.target.value || null,
                    })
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
                        value={draft.compat.socket || 'all'}
                        onChange={(e) =>
                          updateDraftCompat({ socket: e.target.value })
                        }
                        className="w-full h-9 px-2 rounded-md bg-subtle border border-hairline text-xs font-mono-tech text-ink-primary focus:outline-none focus:border-accent"
                      >
                        <option value="all">{t(lang, 'compatAll')}</option>
                        {compatibilityOptions.sockets.map((socket) => (
                          <option key={socket} value={socket}>
                            {socket}
                          </option>
                        ))}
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
                        value={draft.compat.ramType || 'all'}
                        onChange={(e) =>
                          updateDraftCompat({ ramType: e.target.value })
                        }
                        className="w-full h-9 px-2 rounded-md bg-subtle border border-hairline text-xs font-mono-tech text-ink-primary focus:outline-none focus:border-accent"
                      >
                        <option value="all">{t(lang, 'compatAll')}</option>
                        {compatibilityOptions.rams.map((ram) => (
                          <option key={ram} value={ram}>
                            {ram}
                          </option>
                        ))}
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
                        value={draft.compat.formFactor || 'all'}
                        onChange={(e) =>
                          updateDraftCompat({ formFactor: e.target.value })
                        }
                        className="w-full h-9 px-2 rounded-md bg-subtle border border-hairline text-xs font-mono-tech text-ink-primary focus:outline-none focus:border-accent"
                      >
                        <option value="all">{t(lang, 'compatAll')}</option>
                        {compatibilityOptions.formFactors.map((formFactor) => (
                          <option key={formFactor} value={formFactor}>
                            {formFactor}
                          </option>
                        ))}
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
                        value={draft.compat.minPsuWatts || ''}
                        onChange={(e) =>
                          updateDraftCompat({
                            minPsuWatts: e.target.value
                              ? Number(e.target.value)
                              : null,
                          })
                        }
                        className="w-full h-9 px-2 rounded-md bg-subtle border border-hairline text-xs font-mono-tech text-ink-primary focus:outline-none focus:border-accent"
                      >
                        <option value="">{t(lang, 'compatAll')}</option>
                        {compatibilityOptions.psuWatts.map((watts) => (
                          <option key={watts} value={watts}>
                            {watts}W+
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Specification Tags — free-form merchandiser tags (AM5, ATX, 850W, UHD...) */}
          <div className="pt-4 border-t border-hairline space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-ink-primary inline-flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-accent-text" />
                {lang === 'ar' ? 'وسوم المواصفات' : 'Specification Tags'}
              </span>
              {draft.tags.length > 0 && (
                <button
                  type="button"
                  onClick={() => updateDraft({ tags: [] })}
                  className="text-[11px] font-semibold text-accent-text hover:underline cursor-pointer"
                >
                  {lang === 'ar' ? 'مسح' : 'Clear'}
                </button>
              )}
            </div>
            {availableTags.length === 0 ? (
              <p className="text-[11px] leading-relaxed text-ink-secondary">
                {lang === 'ar'
                  ? 'أضف وسومًا من صفحة الصنف في ERPNext لتظهر هنا.'
                  : 'Add tags on the ERPNext Item form to build this list.'}
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto pe-1">
                {availableTags.map(({ tag, count }) => {
                  const active = draft.tags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleDraftTag(tag)}
                      aria-pressed={active}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-mono-tech transition-colors cursor-pointer ${active
                        ? 'border-accent bg-accent text-white'
                        : 'border-hairline bg-subtle text-ink-primary hover:border-accent'
                        }`}
                    >
                      <span>{tag}</span>
                      <span
                        className={
                          active
                            ? 'text-white/75 tabular-nums'
                            : 'text-ink-secondary/70 tabular-nums'
                        }
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Max Price Slider */}
          <div className="pt-4 border-t border-hairline space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-ink-primary">
                {t(lang, 'maxPriceLabel')}
              </span>
              <span className="font-mono-tech font-semibold text-ink-primary tabular-nums">
                {draftPriceValue !== null ? money(draftPriceValue) : '—'}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={priceRange?.max ?? 0}
              step={priceRange?.step ?? priceStep}
              value={draftPriceValue ?? 0}
              disabled={!priceRange}
              onChange={(e) => {
                const nextVal = Number(e.target.value);
                updateDraft({
                  maxPrice:
                    priceRange && nextVal >= priceRange.max ? null : nextVal,
                });
              }}
              aria-label={t(lang, 'maxPriceLabel')}
              className="w-full accent-[var(--accent-primary)] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            />
            {priceRange ? (
              <div className="flex items-center justify-between text-[10px] font-mono-tech text-ink-secondary tabular-nums">
                <span>{money(0)}</span>
                <span>{money(priceRange.max)}</span>
              </div>
            ) : (
              <p className="text-[11px] text-ink-secondary">
                {t(lang, 'priceRangeUnavailable')}
              </p>
            )}
          </div>

          {/* Stock & Sales Availability */}
          <div className="pt-4 border-t border-hairline space-y-2.5">
            <label className="flex items-center gap-2.5 text-xs font-medium text-ink-primary cursor-pointer">
              <input
                type="checkbox"
                checked={draft.inStockOnly}
                onChange={(e) =>
                  updateDraft({ inStockOnly: e.target.checked })
                }
                className="rounded border-hairline accent-[var(--accent-primary)]"
              />
              <span>{t(lang, 'inStockOnly')}</span>
            </label>
            <label className="flex items-center gap-2.5 text-xs font-medium text-ink-primary cursor-pointer">
              <input
                type="checkbox"
                checked={draft.offersOnly}
                onChange={(e) => updateDraft({ offersOnly: e.target.checked })}
                className="rounded border-hairline accent-[var(--accent-primary)]"
              />
              <span>{lang === 'ar' ? 'عروض فقط' : 'Offers Only'}</span>
            </label>
          </div>

          {/* Multi-Select Brands with Inline Filter & 5-item Collapse */}
          <div className="pt-4 border-t border-hairline space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-ink-primary">
                {t(lang, 'brandHeading')}
              </span>
              {draft.brands.length > 0 && (
                <button
                  type="button"
                  onClick={() => updateDraft({ brands: [] })}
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
            <div
              id="sidebar-brand-list"
              className="space-y-1.5 max-h-56 overflow-y-auto pe-1"
            >
              {collapsedSidebarBrands.length === 0 ? (
                <p className="text-xs text-ink-secondary py-2">
                  {lang === 'ar' ? 'لا توجد علامات مطابقة.' : 'No matching brands.'}
                </p>
              ) : (
                collapsedSidebarBrands.map(({ name, count }) => (
                  <label
                    key={name}
                    className="flex items-center justify-between gap-2 text-xs text-ink-secondary hover:text-ink-primary cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={draft.brands.includes(name)}
                        onChange={() => toggleDraftBrand(name)}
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
            {!brandFilterQuery.trim() && (hiddenBrandCount > 0 || brandsExpanded) && (
              <button
                type="button"
                onClick={() => setBrandsExpanded((v) => !v)}
                aria-expanded={brandsExpanded}
                aria-controls="sidebar-brand-list"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-text hover:underline cursor-pointer"
              >
                {brandsExpanded ? (
                  <>
                    <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t(lang, 'showLessBrands')}</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {t(lang, 'showAllBrands')} ({hiddenBrandCount})
                    </span>
                  </>
                )}
              </button>
            )}
          </div>

          {/* Sticky Apply Filters Action */}
          <div className="sticky bottom-3 pt-3 border-t border-hairline bg-surface">
            <button
              type="button"
              data-testid="filters-apply"
              onClick={applyFilters}
              disabled={!isDirty}
              title={
                isDirty
                  ? `${changedCount} ${t(lang, 'activeFiltersCount')}`
                  : undefined
              }
              className="w-full h-10 rounded-md bg-accent hover:bg-accent-hover text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {t(lang, 'applyFilters')}
              {isDirty && (
                <span className="ms-1 font-mono-tech">({changedCount})</span>
              )}
            </button>
          </div>
        </aside>

        {/* Right Catalog Results */}
        <div className="lg:col-span-9 space-y-4">
          {/* Toolbar: Count, Active Item Group/Brand Summary, Sort, Grid vs. By Brand vs. Spec Table */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-surface border border-hairline rounded-lg px-4 py-2.5">
            <div
              aria-live="polite"
              className="text-xs text-ink-secondary flex flex-wrap items-center gap-2"
            >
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
              {applied.brands.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-ink-primary font-semibold">
                    {applied.brands.join(', ')}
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
                  className={`inline-flex items-center gap-1 px-2 py-1 text-xs rounded-[3px] transition-colors cursor-pointer whitespace-nowrap ${viewMode === 'grid'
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
                  className={`inline-flex items-center gap-1 px-2 py-1 text-xs rounded-[3px] transition-colors cursor-pointer whitespace-nowrap ${viewMode === 'by-brand'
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
                  className={`inline-flex items-center gap-1 px-2 py-1 text-xs rounded-[3px] transition-colors cursor-pointer whitespace-nowrap ${viewMode === 'table'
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
                {applied.offersOnly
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
                {applied.offersOnly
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
              {(catalog.length > 0 || applied.offersOnly) && (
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
                      {applied.brands.length === 1 && applied.brands[0] === brand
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
                          <StoreLink
                            page="product"
                            sku={item.itemCode}
                            className="text-start font-semibold text-ink-primary hover:text-accent-text cursor-pointer"
                          >
                            {lang === 'ar' ? item.nameAr : item.nameEn}
                          </StoreLink>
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
