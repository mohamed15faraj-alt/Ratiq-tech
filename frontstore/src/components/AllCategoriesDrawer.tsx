import { useMemo, useState } from 'react';
import { ChevronRight, Layers, Search, Tag, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  compareBrandsByPriority,
  matchesItemGroup,
  searchItemGroups,
} from '../lib/itemGroupHelpers';
import { StoreLink } from './StoreLink';

export function AllCategoriesDrawer() {
  const {
    lang,
    catalog,
    itemGroups,
    brands,
    isAllMenuOpen,
    setAllMenuOpen,
    navigate,
  } = useStore();

  const [groupQuery, setGroupQuery] = useState('');

  const parentGroups = useMemo(
    () => itemGroups.filter((g) => g.isGroup),
    [itemGroups]
  );

  const standaloneGroups = useMemo(
    () =>
      itemGroups.filter(
        (g) => !g.isGroup && g.parentGroup === 'All Item Groups'
      ),
    [itemGroups]
  );

  const filteredGroups = useMemo(
    () => (groupQuery.trim() ? searchItemGroups(itemGroups, groupQuery) : null),
    [itemGroups, groupQuery]
  );

  const topBrands = useMemo(() => {
    return [...brands]
      .sort((a, b) =>
        compareBrandsByPriority(a.erpBrandName, b.erpBrandName, brands)
      )
      .slice(0, 20);
  }, [brands]);

  if (!isAllMenuOpen) return null;

  const handleSelectGroup = (slug: string) => {
    setAllMenuOpen(false);
    setGroupQuery('');
    navigate('catalog', {
      preset: {
        category: 'all',
        itemGroup: slug,
        brand: '',
        search: '',
        salesOnly: false,
      },
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'ar' ? 'جميع الأقسام' : 'All Categories'}
      className="fixed inset-0 z-50 bg-[#1B2632]/65 dark:bg-black/75 backdrop-blur-xs flex justify-start"
      onClick={() => setAllMenuOpen(false)}
    >
      <aside
        className="w-full max-w-sm h-full bg-surface border-e border-hairline flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 h-14 border-b border-hairline flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-accent-text" />
            <h2 className="text-sm font-bold text-ink-primary">
              {lang === 'ar' ? 'مجموعات الأصناف والعلامات' : 'Item Groups & Brands'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setAllMenuOpen(false)}
            aria-label="Close menu"
            className="w-9 h-9 inline-flex items-center justify-center rounded-md text-ink-secondary hover:bg-subtle cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search by Item Group input inside Drawer */}
        <div className="px-5 py-3 border-b border-hairline bg-subtle/40 shrink-0">
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-ink-secondary/70 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={groupQuery}
              onChange={(e) => setGroupQuery(e.target.value)}
              placeholder={
                lang === 'ar'
                  ? 'ابحث عن مجموعة أصناف (لابتوب، طابعة، UPS...)'
                  : 'Search Item Groups (Laptops, Printers, UPS...)'
              }
              className="w-full h-9 ps-8 pe-8 rounded-md bg-surface border border-hairline text-xs text-ink-primary placeholder:text-ink-secondary/65 focus:outline-none focus:border-accent"
            />
            {groupQuery && (
              <button
                type="button"
                onClick={() => setGroupQuery('')}
                aria-label="Clear item group search"
                className="absolute top-1/2 -translate-y-1/2 end-2 text-ink-secondary hover:text-ink-primary cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Department Tree */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          <div className="grid grid-cols-2 gap-2 pb-4 border-b border-hairline">
            <StoreLink
              page="catalog"
              preset={{
                category: 'all',
                itemGroup: 'all',
                brand: '',
                groupByBrand: false,
                search: '',
                salesOnly: false,
              }}
              onBeforeNavigate={() => {
                setAllMenuOpen(false);
                setGroupQuery('');
              }}
              className="h-9 rounded-md bg-ink-primary text-canvas text-xs font-semibold hover:opacity-90 cursor-pointer flex items-center justify-center"
            >
              {lang === 'ar' ? 'عرض كل المتجر' : 'Full Catalog'}
            </StoreLink>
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
              onBeforeNavigate={() => {
                setAllMenuOpen(false);
                setGroupQuery('');
              }}
              className="h-9 rounded-md border border-accent text-accent-text hover:bg-accent/10 text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center"
            >
              {lang === 'ar' ? 'تصنيف بالعلامة' : 'Browse by Brand'}
            </StoreLink>
          </div>

          {filteredGroups ? (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-ink-secondary">
                {lang === 'ar'
                  ? `نتائج مجموعات الأصناف (${filteredGroups.length})`
                  : `Matching Item Groups (${filteredGroups.length})`}
              </div>
              {filteredGroups.length === 0 ? (
                <p className="text-xs text-ink-secondary py-4 text-center">
                  {lang === 'ar'
                    ? 'لا توجد مجموعة أصناف مطابقة.'
                    : 'No matching ERPNext Item Groups found.'}
                </p>
              ) : (
                <ul className="space-y-0.5">
                  {filteredGroups.map((grp) => {
                    const count = catalog.filter((i) =>
                      matchesItemGroup(i, grp.slug, itemGroups)
                    ).length;
                    return (
                      <li key={grp.slug}>
                        <button
                          type="button"
                          onClick={() => handleSelectGroup(grp.slug)}
                          className="w-full flex items-center justify-between py-2 px-2 rounded text-xs text-ink-primary hover:bg-subtle transition-colors cursor-pointer"
                        >
                          <span className="truncate">
                            {lang === 'ar' ? grp.nameAr : grp.nameEn}
                          </span>
                          <span className="flex items-center gap-1.5 shrink-0">
                            {count > 0 && (
                              <span className="font-mono-tech text-[11px] text-ink-secondary">
                                {count}
                              </span>
                            )}
                            <ChevronRight className="w-3.5 h-3.5 text-ink-secondary/70 rtl:rotate-180" />
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ) : (
            parentGroups.map((parent) => {
              const children = itemGroups.filter(
                (g) => !g.isGroup && g.parentGroup === parent.erpGroupName
              );
              return (
                <div key={parent.slug} className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => handleSelectGroup(parent.slug)}
                    className="w-full flex items-center justify-between text-xs font-bold text-ink-primary pb-1 border-b border-hairline hover:text-accent-text transition-colors cursor-pointer"
                  >
                    <span>{lang === 'ar' ? parent.nameAr : parent.nameEn}</span>
                    <span className="text-[10px] font-mono-tech font-normal text-ink-secondary">
                      {lang === 'ar' ? 'الكل' : 'All'}
                    </span>
                  </button>
                  <ul className="space-y-0.5">
                    {children.map((child) => {
                      const count = catalog.filter((i) =>
                        matchesItemGroup(i, child.slug, itemGroups)
                      ).length;
                      return (
                        <li key={child.slug}>
                          <button
                            type="button"
                            onClick={() => handleSelectGroup(child.slug)}
                            className="w-full flex items-center justify-between py-2 px-2 rounded text-xs text-ink-secondary hover:bg-subtle hover:text-ink-primary transition-colors cursor-pointer"
                          >
                            <span>{lang === 'ar' ? child.nameAr : child.nameEn}</span>
                            <span className="flex items-center gap-1.5 shrink-0">
                              {count > 0 && (
                                <span className="font-mono-tech text-[11px] text-ink-secondary/80">
                                  {count}
                                </span>
                              )}
                              <ChevronRight className="w-3.5 h-3.5 text-ink-secondary/70 rtl:rotate-180" />
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })
          )}

          {standaloneGroups.length > 0 && (
            <div className="pt-3 border-t border-hairline space-y-1.5">
              <div className="text-[11px] font-semibold text-ink-secondary pb-1">
                {lang === 'ar' ? 'أقسام أخرى' : 'More departments'}
              </div>
              <ul className="space-y-0.5">
                {standaloneGroups.map((group) => {
                  const count = catalog.filter((i) =>
                    matchesItemGroup(i, group.slug, itemGroups)
                  ).length;
                  return (
                    <li key={group.slug}>
                      <button
                        type="button"
                        onClick={() => handleSelectGroup(group.slug)}
                        className="w-full flex items-center justify-between py-2 px-2 rounded text-xs text-ink-secondary hover:bg-subtle hover:text-ink-primary transition-colors cursor-pointer"
                      >
                        <span>{lang === 'ar' ? group.nameAr : group.nameEn}</span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          {count > 0 && (
                            <span className="font-mono-tech text-[11px] text-ink-secondary/80">
                              {count}
                            </span>
                          )}
                          <ChevronRight className="w-3.5 h-3.5 text-ink-secondary/70 rtl:rotate-180" />
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Categorize by Brand Directory */}
          <div className="pt-4 border-t border-hairline space-y-2.5">
            <div className="text-xs font-bold text-ink-primary flex items-center gap-1.5">
              <Tag className="w-3.5 h-3.5 text-accent-text" />
              <span>
                {lang === 'ar'
                  ? 'التصنيف حسب العلامة التجارية'
                  : 'Categorize by Brand'}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs">
              {topBrands.map((brand) => (
                <StoreLink
                  key={brand.erpBrandName}
                  page="catalog"
                  preset={{
                    category: 'all',
                    itemGroup: 'all',
                    brand: brand.erpBrandName,
                    search: '',
                    salesOnly: false,
                  }}
                  onBeforeNavigate={() => {
                    setAllMenuOpen(false);
                    setGroupQuery('');
                  }}
                  className="px-2.5 py-1 rounded border border-hairline bg-subtle/60 hover:border-accent text-ink-secondary hover:text-ink-primary font-medium transition-colors cursor-pointer"
                >
                  {brand.erpBrandName}
                </StoreLink>
              ))}
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
