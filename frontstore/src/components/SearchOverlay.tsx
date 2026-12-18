import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Layers, Search, Tag, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatMoney } from '../lib/formatters';
import { CATEGORY_LABELS, t } from '../lib/i18n';
import {
  compareBrandsByPriority,
  matchesItemGroup,
  resolveItemGroup,
  searchItemGroups,
} from '../lib/itemGroupHelpers';
import { searchCatalog } from '../lib/searchIndex';
import { StoreLink } from './StoreLink';

export function SearchOverlay() {
  const {
    lang,
    currency,
    catalog,
    itemGroups,
    brands,
    isSearchOpen,
    setSearchOpen,
    navigate,
  } = useStore();

  const [query, setQuery] = useState('');
  const [selectedGroup, setSelectedGroup] = useState('all');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const parentGroups = useMemo(
    () => itemGroups.filter((g) => g.isGroup),
    [itemGroups]
  );

  // Top-level leaves (Cables & Accessories, Scanners, Storage Devices) have no department group wrapper.
  const standaloneGroups = useMemo(
    () =>
      itemGroups.filter(
        (g) => !g.isGroup && g.parentGroup === 'All Item Groups'
      ),
    [itemGroups]
  );

  const quickItemGroups = useMemo(
    () =>
      itemGroups.filter(
        (g) => g.isGroup || g.parentGroup === 'All Item Groups'
      ),
    [itemGroups]
  );

  const catalogBrands = useMemo(() => {
    const combined = new Map<string, string>();
    for (const item of catalog) {
      const key = item.brand.trim().toLowerCase();
      if (key && !combined.has(key)) combined.set(key, item.brand);
    }
    for (const b of brands) {
      const key = b.erpBrandName.trim().toLowerCase();
      if (key && !combined.has(key)) combined.set(key, b.erpBrandName);
    }
    return Array.from(combined.values())
      .sort((a, b) => compareBrandsByPriority(a, b, brands))
      .slice(0, 20);
  }, [catalog, brands]);

  const scopedCatalog = useMemo(
    () =>
      selectedGroup === 'all'
        ? catalog
        : catalog.filter((item) => matchesItemGroup(item, selectedGroup, itemGroups)),
    [catalog, selectedGroup, itemGroups]
  );

  const hits = useMemo(
    () => searchCatalog(scopedCatalog, query, 8),
    [scopedCatalog, query]
  );

  const matchedItemGroups = useMemo(
    () => (query.trim() ? searchItemGroups(itemGroups, query).slice(0, 4) : []),
    [itemGroups, query]
  );

  useEffect(() => {
    if (isSearchOpen) {
      setSelectedIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isSearchOpen]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, selectedGroup]);

  if (!isSearchOpen) return null;

  const handleOpenProduct = (sku: string) => {
    setSearchOpen(false);
    setQuery('');
    navigate('product', { sku });
  };

  const handleViewAllInCatalog = () => {
    const q = query.trim();
    setSearchOpen(false);
    setQuery('');
    navigate('catalog', {
      preset: {
        category: 'all',
        itemGroup: selectedGroup,
        brand: '',
        search: q,
        salesOnly: false,
      },
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' && hits.length > 0) {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % hits.length);
    } else if (e.key === 'ArrowUp' && hits.length > 0) {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + hits.length) % hits.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (hits[selectedIndex]) {
        handleOpenProduct(hits[selectedIndex].item.itemCode);
      } else if (query.trim() || selectedGroup !== 'all') {
        handleViewAllInCatalog();
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t(lang, 'navSearch')}
      className="fixed inset-0 z-50 bg-[#1B2632]/65 dark:bg-black/75 backdrop-blur-xs flex items-start justify-center pt-16 sm:pt-24 px-4"
      onClick={() => setSearchOpen(false)}
    >
      <div
        className="w-full max-w-2xl bg-surface border border-hairline rounded-lg shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Row + Item Group Filter */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 px-4 py-2.5 border-b border-hairline">
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <Search
              className="w-4 h-4 text-ink-secondary/70 shrink-0"
              aria-hidden="true"
            />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                lang === 'ar'
                  ? 'ابحث حسب مجموعة الأصناف، العلامة التجارية، أو رمز القطعة...'
                  : 'Search by item group, brand, SKU, or specs...'
              }
              className="flex-1 bg-transparent text-sm text-ink-primary placeholder:text-ink-secondary/65 focus:outline-none min-w-0 h-9"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-between sm:justify-end">
            <select
              aria-label={
                lang === 'ar'
                  ? 'نطاق مجموعة الأصناف'
                  : 'Item Group scope'
              }
              value={selectedGroup}
              onChange={(e) => setSelectedGroup(e.target.value)}
              className="h-8 max-w-[180px] px-2 rounded border border-hairline bg-subtle text-xs font-medium text-ink-primary focus:outline-none focus:border-accent cursor-pointer"
            >
              <option value="all">
                {lang === 'ar' ? 'كل مجموعات الأصناف' : 'All Item Groups'}
              </option>
              {parentGroups.map((parent) => {
                const children = itemGroups.filter(
                  (g) => !g.isGroup && g.parentGroup === parent.erpGroupName
                );
                return (
                  <optgroup
                    key={parent.slug}
                    label={lang === 'ar' ? parent.nameAr : parent.nameEn}
                  >
                    <option value={parent.slug}>
                      {lang === 'ar'
                        ? `الكل في ${parent.nameAr}`
                        : `All ${parent.nameEn}`}
                    </option>
                    {children.map((child) => (
                      <option key={child.slug} value={child.slug}>
                        {lang === 'ar' ? child.nameAr : child.nameEn}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
              {standaloneGroups.map((group) => (
                <option key={group.slug} value={group.slug}>
                  {lang === 'ar' ? group.nameAr : group.nameEn}
                </option>
              ))}
            </select>

            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear query"
                className="p-1.5 text-ink-secondary/70 hover:text-ink-primary cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setSearchOpen(false)}
              className="text-[11px] font-mono-tech text-ink-secondary border border-hairline px-2 py-1 rounded cursor-pointer whitespace-nowrap"
            >
              {t(lang, 'searchEscHint')}
            </button>
          </div>
        </div>

        {/* Search Results or Quick Item Groups & Brands */}
        <div className="max-h-[62vh] overflow-y-auto p-3">
          {!query.trim() ? (
            <div className="p-2 space-y-5">
              {/* Quick Search by Item Group */}
              <div>
                <div className="text-xs font-semibold text-ink-secondary mb-2.5 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-accent-text" />
                  <span>
                    {lang === 'ar'
                      ? 'البحث حسب مجموعة الأصناف (Item Group)'
                      : 'Search by Item Group'}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {quickItemGroups.map((grp) => (
                    <StoreLink
                      key={grp.slug}
                      page="catalog"
                      preset={{
                        category: 'all',
                        itemGroup: grp.slug,
                        brand: '',
                        search: '',
                        salesOnly: false,
                      }}
                      onBeforeNavigate={() => setSearchOpen(false)}
                      className="text-start px-3 py-2 rounded-md border border-hairline hover:border-accent text-xs font-medium text-ink-primary transition-colors cursor-pointer truncate"
                    >
                      {lang === 'ar' ? grp.nameAr : grp.nameEn}
                    </StoreLink>
                  ))}
                </div>
              </div>

              {/* Categorize by Brand quick links */}
              {catalogBrands.length > 0 && (
                <div className="pt-4 border-t border-hairline">
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <div className="text-xs font-semibold text-ink-secondary flex items-center gap-1.5">
                      <Tag className="w-3.5 h-3.5 text-accent-text" />
                      <span>
                        {lang === 'ar'
                          ? 'التصنيف حسب العلامة التجارية'
                          : 'Categorize by Brand'}
                      </span>
                    </div>
                    <StoreLink
                      page="catalog"
                      preset={{
                        category: 'all',
                        itemGroup: 'all',
                        brand: '',
                        groupByBrand: true,
                        search: '',
                        salesOnly: false,
                      }}
                      onBeforeNavigate={() => setSearchOpen(false)}
                      className="text-[11px] font-semibold text-accent-text hover:underline cursor-pointer"
                    >
                      {lang === 'ar' ? 'عرض الكل مصنفاً بالعلامة' : 'View all by brand'}
                    </StoreLink>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {catalogBrands.map((brand) => (
                      <StoreLink
                        key={brand}
                        page="catalog"
                        preset={{
                          category: 'all',
                          itemGroup: 'all',
                          brand,
                          search: '',
                          salesOnly: false,
                        }}
                        onBeforeNavigate={() => setSearchOpen(false)}
                        className="px-2.5 py-1.5 rounded-md border border-hairline bg-subtle hover:border-accent text-xs font-semibold text-ink-primary transition-colors cursor-pointer"
                      >
                        {brand}
                      </StoreLink>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {/* Matched Item Groups */}
              {matchedItemGroups.length > 0 && (
                <div className="space-y-1.5 pb-2 border-b border-hairline">
                  <div className="px-2 text-[11px] font-semibold text-ink-secondary flex items-center gap-1.5">
                    <Layers className="w-3 h-3 text-accent-text" />
                    <span>
                      {lang === 'ar'
                        ? 'مجموعات الأصناف المطابقة'
                        : 'Matching Item Groups'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {matchedItemGroups.map((grp) => (
                      <StoreLink
                        key={grp.slug}
                        page="catalog"
                        preset={{
                          category: 'all',
                          itemGroup: grp.slug,
                          brand: '',
                          search: '',
                          salesOnly: false,
                        }}
                        onBeforeNavigate={() => {
                          setSearchOpen(false);
                          setQuery('');
                        }}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-md border border-hairline hover:border-accent text-xs text-start cursor-pointer"
                      >
                        <span className="font-semibold text-ink-primary truncate">
                          {lang === 'ar' ? grp.nameAr : grp.nameEn}
                        </span>
                        <span className="font-mono-tech text-[10px] text-ink-secondary shrink-0">
                          {grp.erpGroupName}
                        </span>
                      </StoreLink>
                    ))}
                  </div>
                </div>
              )}

              {/* Matched Products */}
              {hits.length === 0 ? (
                <div className="py-8 text-center text-sm text-ink-secondary">
                  {t(lang, 'searchNoMatches')}
                </div>
              ) : (
                <div className="space-y-1">
                  {hits.map(({ item }, idx) => {
                    const isSelected = idx === selectedIndex;
                    const grp = resolveItemGroup(item, itemGroups);
                    return (
                      <StoreLink
                        key={item.itemCode}
                        page="product"
                        sku={item.itemCode}
                        onMouseEnter={() => setSelectedIndex(idx)}
                        onMouseDown={(e) => {
                          if (e.button === 0 && !e.metaKey && !e.ctrlKey) {
                            e.preventDefault();
                          }
                        }}
                        onBeforeNavigate={() => {
                          setSearchOpen(false);
                          setQuery('');
                        }}
                        className={`w-full flex items-center justify-between gap-4 px-3 py-2.5 rounded-md text-start transition-colors cursor-pointer ${
                          isSelected ? 'bg-subtle' : 'hover:bg-subtle/60'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={item.image}
                            alt={lang === 'ar' ? item.nameAr : item.nameEn}
                            referrerPolicy="no-referrer"
                            className="w-12 h-9 object-cover rounded border border-hairline shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-ink-primary truncate">
                              {lang === 'ar' ? item.nameAr : item.nameEn}
                            </div>
                            <div className="text-xs text-ink-secondary flex items-center gap-1.5 font-mono-tech">
                              <span>{item.itemCode}</span>
                              <span aria-hidden="true">·</span>
                              <span>{item.brand}</span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {grp
                                  ? lang === 'ar'
                                    ? grp.nameAr
                                    : grp.nameEn
                                  : CATEGORY_LABELS[item.category][lang]}
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="text-end shrink-0">
                          <div className="font-mono-tech text-sm font-bold text-ink-primary tabular-nums">
                            {formatMoney(item.priceUsd, item.priceLyd, currency, lang)}
                          </div>
                          <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
                            {item.stockQty > 0 ? t(lang, 'inStock') : t(lang, 'outOfStock')}
                          </div>
                        </div>
                      </StoreLink>
                    );
                  })}

                  <div className="pt-2 mt-2 border-t border-hairline">
                    <StoreLink
                      page="catalog"
                      preset={{
                        category: 'all',
                        itemGroup: selectedGroup,
                        brand: '',
                        search: query.trim(),
                        salesOnly: false,
                      }}
                      onBeforeNavigate={() => {
                        setSearchOpen(false);
                        setQuery('');
                      }}
                      className="w-full flex items-center justify-center gap-2 py-2.5 text-xs font-semibold text-accent-text hover:bg-subtle rounded-md cursor-pointer"
                    >
                      <span>{t(lang, 'searchViewInCatalog')}</span>
                      <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
                    </StoreLink>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
