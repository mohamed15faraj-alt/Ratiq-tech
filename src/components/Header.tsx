import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Globe,
  Heart,
  Layers,
  LogIn,
  Menu,
  Moon,
  Search,
  ShoppingBag,
  Sun,
  Tag,
  User,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatMoney } from '../lib/formatters';
import { CATEGORY_LABELS } from '../lib/i18n';
import {
  matchesItemGroup,
  normalizeLookupText,
  resolveItemGroup,
  searchItemGroups,
} from '../lib/itemGroupHelpers';
import { searchCatalog } from '../lib/searchIndex';
import { BrandMark } from './BrandMark';

export function Header() {
  const {
    theme,
    toggleTheme,
    lang,
    toggleLang,
    currency,
    setCurrency,
    activePage,
    navigate,
    catalog,
    itemGroups,
    brands,
    profile,
    authUser,
    openAuthScreen,
    cartCount,
    setCartOpen,
    setWishlistOpen,
    setAllMenuOpen,
    setSearchOpen,
  } = useStore();

  const [headerQuery, setHeaderQuery] = useState('');
  const [selectedItemGroup, setSelectedItemGroup] = useState('all');
  const [searchDropdownOpen, setSearchDropdownOpen] = useState(false);
  const [groupMenuOpen, setGroupMenuOpen] = useState(false);
  const [activeSubmenuSlug, setActiveSubmenuSlug] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const groupMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!groupMenuOpen) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (
        groupMenuRef.current &&
        !groupMenuRef.current.contains(e.target as Node)
      ) {
        setGroupMenuOpen(false);
        setActiveSubmenuSlug(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setGroupMenuOpen(false);
        setActiveSubmenuSlug(null);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [groupMenuOpen]);

  const parentGroups = useMemo(
    () => itemGroups.filter((g) => g.isGroup),
    [itemGroups]
  );

  const selectedGroupObj = useMemo(
    () =>
      selectedItemGroup === 'all'
        ? null
        : itemGroups.find(
            (g) => g.slug === selectedItemGroup || g.erpGroupName === selectedItemGroup
          ) ?? null,
    [itemGroups, selectedItemGroup]
  );

  const activeSubmenuParent = useMemo(
    () => parentGroups.find((p) => p.slug === activeSubmenuSlug) ?? null,
    [parentGroups, activeSubmenuSlug]
  );

  const activeSubmenuChildren = useMemo(
    () =>
      activeSubmenuParent
        ? itemGroups.filter(
            (g) => !g.isGroup && g.parentGroup === activeSubmenuParent.erpGroupName
          )
        : [],
    [itemGroups, activeSubmenuParent]
  );

  const handleSelectItemGroup = (nextGroup: string) => {
    setSelectedItemGroup(nextGroup);
    setGroupMenuOpen(false);
    setActiveSubmenuSlug(null);
    if (!headerQuery.trim() && nextGroup !== 'all') {
      navigate('catalog', {
        preset: {
          category: 'all',
          itemGroup: nextGroup,
          brand: '',
          search: '',
          salesOnly: false,
        },
      });
    }
  };

  const scopedCatalog = useMemo(
    () =>
      selectedItemGroup === 'all'
        ? catalog
        : catalog.filter((item) =>
            matchesItemGroup(item, selectedItemGroup, itemGroups)
          ),
    [catalog, selectedItemGroup, itemGroups]
  );

  const liveHits = useMemo(
    () => (headerQuery.trim() ? searchCatalog(scopedCatalog, headerQuery, 5) : []),
    [scopedCatalog, headerQuery]
  );

  const matchingGroups = useMemo(
    () =>
      headerQuery.trim()
        ? searchItemGroups(itemGroups, headerQuery).slice(0, 4)
        : [],
    [itemGroups, headerQuery]
  );

  const matchingBrands = useMemo(() => {
    const q = normalizeLookupText(headerQuery);
    if (!q) return [];
    const catalogBrandNames = Array.from(new Set(catalog.map((i) => i.brand)));
    const combined = new Map<string, { name: string; labelAr: string }>();
    for (const b of catalogBrandNames) {
      combined.set(b.toLowerCase(), { name: b, labelAr: b });
    }
    for (const b of brands) {
      combined.set(b.erpBrandName.toLowerCase(), {
        name: b.erpBrandName,
        labelAr: b.nameAr,
      });
    }
    return Array.from(combined.values())
      .filter((b) =>
        normalizeLookupText(`${b.name} ${b.labelAr}`).includes(q)
      )
      .slice(0, 4);
  }, [headerQuery, catalog, brands]);

  const handleHeaderSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = headerQuery.trim();
    setSearchDropdownOpen(false);
    navigate('catalog', {
      preset: {
        category: 'all',
        itemGroup: selectedItemGroup,
        brand: '',
        search: q,
        salesOnly: false,
      },
    });
  };

  return (
    <div className="w-full">
      {/* 1. Currency Market Disclaimer Bar (Above Header — Non-Sticky) */}
      <div className="bg-[#181224] text-[#EEE9DF] border-b border-[#34264D]">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 min-h-8 py-1.5 flex items-center justify-center text-center text-[11px] sm:text-xs tracking-wide">
          <span>
            {lang === 'ar'
              ? 'تنويه: الأسعار قابلة للتحديث وفقاً لتغيرات سوق صرف العملات.'
              : 'Notice: Prices are subject to adjustment in accordance with currency exchange market fluctuations.'}
          </span>
        </div>
      </div>

      {/* 2. Main Sticky Header Row: Logo > Search Bar > Account > Wishlist > Cart */}
      <header className="sticky top-0 z-40 bg-surface/95 backdrop-blur-sm border-b border-hairline">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap md:flex-nowrap items-center justify-between gap-3 md:gap-5">
          {/* 1) Logo */}
          <button
            type="button"
            onClick={() => navigate('home')}
            aria-label={lang === 'ar' ? 'الصفحة الرئيسية - رتق' : 'Ratiq Home'}
            className="focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent rounded-sm shrink-0 cursor-pointer"
          >
            <BrandMark variant="horizontal" size="md" />
          </button>

          {/* 2) Search Bar with ERPNext Item Group Scope Selector */}
          <div className="relative order-last md:order-none w-full md:flex-1 md:max-w-2xl">
            <form
              onSubmit={handleHeaderSearchSubmit}
              className="relative flex items-center rounded-md bg-subtle border border-hairline focus-within:border-accent transition-colors"
            >
              {/* Search by Item Group Scope Dropdown (Main Groups + Hover/Tap Submenu) */}
              <div ref={groupMenuRef} className="relative shrink-0">
                <button
                  type="button"
                  aria-label={
                    lang === 'ar'
                      ? 'البحث حسب مجموعة الأصناف'
                      : 'Search by Item Group'
                  }
                  aria-haspopup="menu"
                  aria-expanded={groupMenuOpen}
                  onClick={() => {
                    setSearchDropdownOpen(false);
                    setGroupMenuOpen((prev) => {
                      const next = !prev;
                      if (!next) setActiveSubmenuSlug(null);
                      return next;
                    });
                  }}
                  className="h-10 max-w-[138px] sm:max-w-[185px] ps-2.5 pe-2 bg-surface/60 border-e border-hairline text-[11px] sm:text-xs font-semibold text-ink-primary focus:outline-none rounded-s-md flex items-center gap-1.5 cursor-pointer hover:bg-surface transition-colors"
                >
                  <span className="truncate">
                    {selectedGroupObj
                      ? lang === 'ar'
                        ? selectedGroupObj.nameAr
                        : selectedGroupObj.nameEn
                      : lang === 'ar'
                      ? 'كل مجموعات الأصناف'
                      : 'All Item Groups'}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-ink-secondary shrink-0 transition-transform ${
                      groupMenuOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {groupMenuOpen && (
                  <div
                    role="menu"
                    onPointerLeave={(e) => {
                      if (e.pointerType === 'mouse') {
                        setActiveSubmenuSlug(null);
                      }
                    }}
                    className="absolute top-full mt-1.5 start-0 z-50 flex items-stretch"
                  >
                    {/* Main Groups Panel */}
                    <div className="w-60 sm:w-56 bg-surface border border-hairline rounded-lg shadow-xl py-1.5 max-h-[70vh] overflow-y-auto">
                      <button
                        type="button"
                        role="menuitem"
                        onPointerEnter={(e) => {
                          if (e.pointerType === 'mouse') {
                            setActiveSubmenuSlug(null);
                          }
                        }}
                        onClick={() => handleSelectItemGroup('all')}
                        className={`w-full px-3 py-2 text-start text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                          selectedItemGroup === 'all'
                            ? 'bg-accent/12 text-accent-text'
                            : 'text-ink-primary hover:bg-subtle'
                        }`}
                      >
                        <span>
                          {lang === 'ar'
                            ? 'كل مجموعات الأصناف'
                            : 'All Item Groups'}
                        </span>
                      </button>

                      <div className="my-1 border-t border-hairline" />

                      {parentGroups.map((parent) => {
                        const children = itemGroups.filter(
                          (g) => !g.isGroup && g.parentGroup === parent.erpGroupName
                        );
                        const isParentOrChildSelected =
                          selectedItemGroup === parent.slug ||
                          children.some((c) => c.slug === selectedItemGroup);
                        const isSubmenuOpen = activeSubmenuSlug === parent.slug;

                        return (
                          <div
                            key={parent.slug}
                            onPointerEnter={(e) => {
                              if (e.pointerType === 'mouse') {
                                setActiveSubmenuSlug(
                                  children.length > 0 ? parent.slug : null
                                );
                              }
                            }}
                            className="relative"
                          >
                            <div
                              className={`flex items-center justify-between transition-colors ${
                                isSubmenuOpen
                                  ? 'bg-subtle text-accent-text'
                                  : isParentOrChildSelected
                                  ? 'bg-accent/10 text-accent-text'
                                  : 'text-ink-primary hover:bg-subtle'
                              }`}
                            >
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => handleSelectItemGroup(parent.slug)}
                                className="flex-1 px-3 py-2 text-start text-xs font-medium truncate cursor-pointer"
                              >
                                {lang === 'ar' ? parent.nameAr : parent.nameEn}
                              </button>

                              {children.length > 0 && (
                                <button
                                  type="button"
                                  aria-label={
                                    lang === 'ar'
                                      ? `عرض التصنيفات الفرعية لـ ${parent.nameAr}`
                                      : `Show ${parent.nameEn} subcategories`
                                  }
                                  aria-expanded={isSubmenuOpen}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setActiveSubmenuSlug((prev) =>
                                      prev === parent.slug ? null : parent.slug
                                    );
                                  }}
                                  className="px-2.5 py-2 text-ink-secondary hover:text-accent-text cursor-pointer shrink-0"
                                >
                                  <ChevronRight
                                    className={`w-3.5 h-3.5 rtl:rotate-180 transition-transform ${
                                      isSubmenuOpen ? 'rotate-90 md:rotate-0 md:rtl:rotate-180' : ''
                                    }`}
                                    aria-hidden="true"
                                  />
                                </button>
                              )}
                            </div>

                            {/* Mobile / Touch Inline Submenu (< md) */}
                            {isSubmenuOpen && children.length > 0 && (
                              <div className="md:hidden bg-subtle/60 border-y border-hairline/70 py-1 ps-4 pe-2 space-y-0.5">
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => handleSelectItemGroup(parent.slug)}
                                  className={`w-full px-2.5 py-1.5 rounded text-start text-[11px] font-semibold cursor-pointer ${
                                    selectedItemGroup === parent.slug
                                      ? 'bg-accent/15 text-accent-text'
                                      : 'text-ink-primary hover:bg-surface'
                                  }`}
                                >
                                  {lang === 'ar'
                                    ? `الكل في ${parent.nameAr}`
                                    : `All ${parent.nameEn}`}
                                </button>
                                {children.map((child) => (
                                  <button
                                    key={child.slug}
                                    type="button"
                                    role="menuitem"
                                    onClick={() => handleSelectItemGroup(child.slug)}
                                    className={`w-full px-2.5 py-1.5 rounded text-start text-[11px] cursor-pointer ${
                                      selectedItemGroup === child.slug
                                        ? 'bg-accent/15 text-accent-text font-semibold'
                                        : 'text-ink-secondary hover:text-ink-primary hover:bg-surface'
                                    }`}
                                  >
                                    {lang === 'ar' ? child.nameAr : child.nameEn}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop / Tablet Side Flyout Submenu (md+) */}
                    {activeSubmenuParent && activeSubmenuChildren.length > 0 && (
                      <div className="hidden md:block self-stretch ps-1">
                        <div
                          role="menu"
                          aria-label={
                            lang === 'ar'
                              ? activeSubmenuParent.nameAr
                              : activeSubmenuParent.nameEn
                          }
                          className="w-56 bg-surface border border-hairline rounded-lg shadow-xl py-1.5 max-h-[70vh] overflow-y-auto"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() =>
                              handleSelectItemGroup(activeSubmenuParent.slug)
                            }
                            className={`w-full px-3 py-2 text-start text-xs font-semibold border-b border-hairline/70 mb-1 cursor-pointer transition-colors ${
                              selectedItemGroup === activeSubmenuParent.slug
                                ? 'bg-accent/12 text-accent-text'
                                : 'text-ink-primary hover:bg-subtle'
                            }`}
                          >
                            {lang === 'ar'
                              ? `الكل في ${activeSubmenuParent.nameAr}`
                              : `All ${activeSubmenuParent.nameEn}`}
                          </button>
                          {activeSubmenuChildren.map((child) => (
                            <button
                              key={child.slug}
                              type="button"
                              role="menuitem"
                              onClick={() => handleSelectItemGroup(child.slug)}
                              className={`w-full px-3 py-2 text-start text-xs cursor-pointer transition-colors ${
                                selectedItemGroup === child.slug
                                  ? 'bg-accent/12 text-accent-text font-semibold'
                                  : 'text-ink-secondary hover:text-ink-primary hover:bg-subtle'
                              }`}
                            >
                              {lang === 'ar' ? child.nameAr : child.nameEn}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="relative flex-1 flex items-center min-w-0">
                <Search
                  className="w-4 h-4 text-ink-secondary/70 absolute start-3 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={headerQuery}
                  onFocus={() => setSearchDropdownOpen(true)}
                  onBlur={() =>
                    window.setTimeout(() => setSearchDropdownOpen(false), 180)
                  }
                  onChange={(e) => {
                    setHeaderQuery(e.target.value);
                    setSearchDropdownOpen(true);
                  }}
                  placeholder={
                    lang === 'ar'
                      ? 'ابحث حسب مجموعة الأصناف، العلامة، أو رمز القطعة...'
                      : 'Search by item group, brand, SKU, or specs...'
                  }
                  className="w-full h-10 ps-9 pe-16 bg-transparent text-xs sm:text-sm text-ink-primary placeholder:text-ink-secondary/65 focus:outline-none"
                />
                {headerQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderQuery('');
                      searchInputRef.current?.focus();
                    }}
                    aria-label="Clear search"
                    className="absolute end-9 p-1 text-ink-secondary/70 hover:text-ink-primary cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSearchDropdownOpen(false);
                    setSearchOpen(true);
                  }}
                  aria-label={lang === 'ar' ? 'فتح نافذة البحث السريع' : 'Open quick search popup'}
                  className="absolute end-1.5 h-7 px-2 rounded bg-surface border border-hairline text-[11px] font-mono-tech text-ink-secondary hover:text-ink-primary hover:border-accent transition-colors cursor-pointer"
                >
                  ⌘K
                </button>
              </div>
            </form>

            {/* Instant Header Search Dropdown: Item Groups + Brands + Matching Products */}
            {searchDropdownOpen && headerQuery.trim().length > 0 && (
              <div className="absolute top-full mt-1.5 start-0 end-0 z-50 bg-surface border border-hairline rounded-lg shadow-xl overflow-hidden max-h-[70vh] overflow-y-auto">
                {/* Matching ERPNext Item Groups */}
                {matchingGroups.length > 0 && (
                  <div className="border-b border-hairline">
                    <div className="px-3.5 py-1.5 bg-subtle text-[11px] font-semibold text-ink-secondary flex items-center gap-1.5">
                      <Layers className="w-3 h-3 text-accent-text" />
                      <span>
                        {lang === 'ar'
                          ? 'مجموعات الأصناف (Item Groups)'
                          : 'Matching Item Groups'}
                      </span>
                    </div>
                    <div className="divide-y divide-hairline">
                      {matchingGroups.map((grp) => (
                        <button
                          key={grp.slug}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setSearchDropdownOpen(false);
                            setSelectedItemGroup(grp.slug);
                            setHeaderQuery('');
                            navigate('catalog', {
                              preset: {
                                category: 'all',
                                itemGroup: grp.slug,
                                brand: '',
                                search: '',
                                salesOnly: false,
                              },
                            });
                          }}
                          className="w-full px-3.5 py-2 flex items-center justify-between gap-3 text-start hover:bg-subtle transition-colors cursor-pointer text-xs"
                        >
                          <span className="font-semibold text-ink-primary">
                            {lang === 'ar' ? grp.nameAr : grp.nameEn}
                          </span>
                          <span className="font-mono-tech text-[11px] text-ink-secondary">
                            {grp.erpGroupName}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Matching Brands */}
                {matchingBrands.length > 0 && (
                  <div className="border-b border-hairline">
                    <div className="px-3.5 py-1.5 bg-subtle text-[11px] font-semibold text-ink-secondary flex items-center gap-1.5">
                      <Tag className="w-3 h-3 text-accent-text" />
                      <span>
                        {lang === 'ar'
                          ? 'التصنيف حسب العلامة التجارية'
                          : 'Categorize by Brand'}
                      </span>
                    </div>
                    <div className="px-3.5 py-2 flex flex-wrap gap-2">
                      {matchingBrands.map((b) => (
                        <button
                          key={b.name}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setSearchDropdownOpen(false);
                            setHeaderQuery('');
                            navigate('catalog', {
                              preset: {
                                category: 'all',
                                itemGroup: 'all',
                                brand: b.name,
                                search: '',
                                salesOnly: false,
                              },
                            });
                          }}
                          className="px-2.5 py-1 rounded border border-hairline bg-subtle hover:border-accent text-xs font-semibold text-ink-primary transition-colors cursor-pointer"
                        >
                          {lang === 'ar' ? b.labelAr : b.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Product Matches */}
                {liveHits.length === 0 ? (
                  matchingGroups.length === 0 && matchingBrands.length === 0 ? (
                    <div className="p-4 text-xs text-ink-secondary text-center">
                      {lang === 'ar'
                        ? 'لا توجد نتائج مطابقة حالياً.'
                        : 'No direct hardware matches found.'}
                    </div>
                  ) : null
                ) : (
                  <div className="divide-y divide-hairline">
                    {liveHits.map(({ item }) => {
                      const grp = resolveItemGroup(item, itemGroups);
                      return (
                        <button
                          key={item.itemCode}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setSearchDropdownOpen(false);
                            setHeaderQuery('');
                            navigate('product', { sku: item.itemCode });
                          }}
                          className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-start hover:bg-subtle transition-colors cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-ink-primary truncate">
                              {lang === 'ar' ? item.nameAr : item.nameEn}
                            </div>
                            <div className="text-[11px] font-mono-tech text-ink-secondary">
                              {item.brand} · {item.itemCode} ·{' '}
                              {grp
                                ? lang === 'ar'
                                  ? grp.nameAr
                                  : grp.nameEn
                                : CATEGORY_LABELS[item.category][lang]}
                            </div>
                          </div>
                          <span className="font-mono-tech text-xs font-bold text-ink-primary tabular-nums shrink-0">
                            {formatMoney(item.priceUsd, item.priceLyd, currency, lang)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 3) Sign In (guest) or Account (signed in) > 4) Wishlist > 5) Cart */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {authUser ? (
              <button
                type="button"
                onClick={() => navigate('account', { accountTab: 'settings' })}
                className={`inline-flex items-center gap-1.5 h-10 px-2.5 rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer text-xs font-semibold ${
                  activePage === 'account'
                    ? 'border-accent text-accent-text bg-accent/10'
                    : 'border-transparent hover:border-hairline text-ink-primary hover:bg-subtle'
                }`}
              >
                <User className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="hidden lg:inline max-w-[110px] truncate">
                  {authUser.fullName.split(' ')[0]}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={openAuthScreen}
                className="inline-flex items-center gap-1.5 h-10 px-3 rounded-md border border-hairline hover:border-accent bg-subtle text-ink-primary hover:text-accent-text transition-colors whitespace-nowrap shrink-0 cursor-pointer text-xs font-semibold"
              >
                <LogIn className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{lang === 'ar' ? 'تسجيل الدخول' : 'Sign In'}</span>
              </button>
            )}

            {/* Wishlist (Always available in Header on every page) */}
            <button
              type="button"
              onClick={() => setWishlistOpen(true)}
              aria-label={lang === 'ar' ? 'المفضلة' : 'Wishlist'}
              className="inline-flex items-center gap-1.5 h-10 px-2.5 rounded-md border border-transparent hover:border-hairline hover:bg-subtle text-ink-primary transition-colors whitespace-nowrap shrink-0 cursor-pointer text-xs font-semibold"
            >
              <Heart className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden xl:inline">
                {lang === 'ar' ? 'المفضلة' : 'Wishlist'}
              </span>
              <span className="font-mono-tech tabular-nums text-[11px] text-ink-secondary">
                ({profile.savedSkus.length})
              </span>
            </button>

            {/* Cart */}
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="inline-flex items-center gap-2 h-10 px-3.5 rounded-md bg-[#181224] text-[#EEE9DF] dark:bg-ink-primary dark:text-canvas text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">
                {lang === 'ar' ? 'السلة' : 'Cart'}
              </span>
              <span className="font-mono-tech tabular-nums opacity-90">
                ({cartCount})
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* 3. Sub-Header Tabs Strip: All (burger) > Home > Sales > Catalog > Currency > Language > Theme */}
      <nav
        aria-label="Store navigation and preferences"
        className="bg-subtle border-b border-hairline"
      >
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 min-h-11 py-1.5 flex items-center justify-between gap-4 overflow-x-auto">
          {/* Primary Tabs: All (Burger) > Home > Sales > Catalog */}
          <div className="flex items-center gap-5 text-xs sm:text-[13px] shrink-0">
            {/* All in burger menu */}
            <button
              type="button"
              onClick={() => setAllMenuOpen(true)}
              className="inline-flex items-center gap-1.5 font-bold text-ink-primary hover:text-accent-text transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-8"
            >
              <Menu className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{lang === 'ar' ? 'الكل' : 'All'}</span>
            </button>

            <span
              aria-hidden="true"
              className="h-3.5 w-px bg-hairline"
            />

            {/* Home */}
            <button
              type="button"
              onClick={() => navigate('home')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                activePage === 'home'
                  ? 'border-accent text-ink-primary font-semibold'
                  : 'border-transparent text-ink-secondary hover:text-ink-primary font-medium'
              }`}
            >
              {lang === 'ar' ? 'الرئيسية' : 'Home'}
            </button>

            {/* Offers (ERPNext Discounted Items) */}
            <button
              type="button"
              onClick={() =>
                navigate('catalog', {
                  preset: {
                    category: 'all',
                    itemGroup: 'all',
                    brand: '',
                    search: '',
                    salesOnly: true,
                  },
                })
              }
              className="whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent text-accent-text hover:opacity-80 font-semibold transition-opacity cursor-pointer"
            >
              {lang === 'ar' ? 'عروض' : 'Offers'}
            </button>

            {/* Catalog */}
            <button
              type="button"
              onClick={() =>
                navigate('catalog', {
                  preset: { category: 'all', search: '', salesOnly: false },
                })
              }
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                activePage === 'catalog'
                  ? 'border-accent text-ink-primary font-semibold'
                  : 'border-transparent text-ink-secondary hover:text-ink-primary font-medium'
              }`}
            >
              {lang === 'ar' ? 'المتجر' : 'Catalog'}
            </button>

            {/* Commented out per launch decision (Custom PC Builder preserved in src/pages/PcBuilderPage.tsx):
            <button type="button" onClick={() => navigate('pc-builder')}>PC Builder</button>
            */}
          </div>

          {/* Trailing Utility Tabs: Currency > Language > Theme */}
          <div className="flex items-center gap-4 text-xs shrink-0">
            {/* Currency */}
            <div
              role="group"
              aria-label="Currency"
              className="inline-flex items-center rounded border border-hairline bg-surface p-0.5"
            >
              {(['LYD', 'USD'] as const).map((curr) => (
                <button
                  key={curr}
                  type="button"
                  onClick={() => setCurrency(curr)}
                  className={`px-2 py-0.5 text-[11px] font-mono-tech font-semibold rounded-[3px] transition-colors cursor-pointer whitespace-nowrap ${
                    currency === curr
                      ? 'bg-accent text-white'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  {curr}
                </button>
              ))}
            </div>

            <span
              aria-hidden="true"
              className="h-3.5 w-px bg-hairline"
            />

            {/* Language */}
            <button
              type="button"
              onClick={toggleLang}
              className="inline-flex items-center gap-1.5 text-ink-secondary hover:text-accent-text font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-8"
            >
              <Globe className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{lang === 'ar' ? 'English' : 'العربية'}</span>
            </button>

            <span
              aria-hidden="true"
              className="h-3.5 w-px bg-hairline"
            />

            {/* Theme */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
              }
              className="inline-flex items-center gap-1.5 text-ink-secondary hover:text-accent-text font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-8"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{lang === 'ar' ? 'فاتح' : 'Light'}</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{lang === 'ar' ? 'داكن' : 'Dark'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </nav>
    </div>
  );
}
