import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { fetchCurrentSession, logoutSession } from '../lib/authApi';
import {
  createCustomerAddress,
  deleteCustomerAddress,
  fetchCustomerProfile,
  saveCustomerProfile,
  setDefaultCustomerAddress,
} from '../lib/authApi';
import {
  fetchStoreBrands,
  fetchStoreCatalog,
  fetchStoreItemGroups,
  fetchStoreOrders,
} from '../lib/erpAdapter';
import {
  ERPNEXT_BRANDS,
  ERPNEXT_ITEM_GROUPS,
  type ErpBrandHolder,
  type ErpItemGroupHolder,
} from '../lib/erpnextSchemaRegistry';
import {
  CART_COOKIE,
  CART_COOKIE_MAX_AGE,
  migrateLegacyLocalStorage,
  readJsonCookie,
  writeJsonCookie,
} from '../lib/browserCookies';
import type {
  AccountTabId,
  AuthUser,
  CartItem,
  CatalogItem,
  CategoryId,
  Currency,
  CustomerProfile,
  Language,
  OrderRecord,
  PageId,
  SavedAddress,
  ThemeMode,
} from '../types/store';
import {
  buildAuthUrl,
  buildRouteUrl,
  parseLocation,
} from '../lib/router';
import type { PdpTab } from '../lib/router';

export interface CatalogPreset {
  category?: CategoryId;
  itemGroup?: string;
  brand?: string;
  groupByBrand?: boolean;
  search?: string;
  referenceSku?: string | null;
  salesOnly?: boolean;
}

interface StoreContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
  lang: Language;
  toggleLang: () => void;
  currency: Currency;
  setCurrency: (c: Currency) => void;
  toggleCurrency: () => void;
  catalog: CatalogItem[];
  itemGroups: ErpItemGroupHolder[];
  brands: ErpBrandHolder[];
  isLoadingCatalog: boolean;
  isRestoringSession: boolean;
  sourceMode: 'erpnext' | 'fallback';
  activePage: PageId;
  accountTab: AccountTabId;
  setAccountTab: (tab: AccountTabId) => void;
  selectedProductSku: string;
  catalogPreset: CatalogPreset | null;
  clearCatalogPreset: () => void;
  navigate: (
    page: PageId,
    options?: {
      sku?: string;
      variantId?: string;
      pdpTab?: PdpTab;
      preset?: CatalogPreset;
      accountTab?: AccountTabId;
      replace?: boolean;
    }
  ) => void;
  cart: CartItem[];
  cartCount: number;
  cartSubtotalUsd: number;
  cartSubtotalLyd: number;
  addToCart: (itemCode: string, variantId?: string, qty?: number) => void;
  updateCartQty: (itemCode: string, variantId: string | undefined, qty: number) => void;
  removeFromCart: (itemCode: string, variantId?: string) => void;
  clearCart: () => void;
  isCartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  isWishlistOpen: boolean;
  setWishlistOpen: (open: boolean) => void;
  isAllMenuOpen: boolean;
  setAllMenuOpen: (open: boolean) => void;
  isSearchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  orders: OrderRecord[];
  addOrder: (order: OrderRecord) => void;
  reorderFromOrder: (order: OrderRecord) => void;
  profile: CustomerProfile;
  updateProfile: (patch: Partial<Pick<CustomerProfile, 'fullName' | 'email' | 'phone'>>) => void;
  addAddress: (address: Omit<SavedAddress, 'id'>) => void;
  deleteAddress: (id: string) => void;
  setDefaultAddress: (id: string) => void;
  toggleSavedSku: (sku: string) => void;
  authUser: AuthUser | null;
  isGuestBrowsing: boolean;
  showAuthGate: boolean;
  authRedirectPage: PageId | null;
  completeAuth: (user: AuthUser) => void;
  continueAsGuest: () => void;
  openAuthScreen: () => void;
  logout: () => Promise<void>;
  toast: string | null;
  showToast: (message: string) => void;
}

const DEFAULT_PROFILE: CustomerProfile = {
  fullName: '',
  email: '',
  phone: '',
  addresses: [],
  savedSkus: [],
};

const StoreContext = createContext<StoreContextValue | null>(null);

type StoredCartLine = [
  itemCode: string,
  variantId: string,
  quantity: number,
  variantLabelEn: string,
  variantLabelAr: string
];

function readCartCookie(): CartItem[] {
  const stored = readJsonCookie<unknown>(CART_COOKIE, []);
  if (!Array.isArray(stored)) return [];

  const lines: CartItem[] = [];
  for (const entry of stored) {
    if (Array.isArray(entry) && entry.length >= 3) {
      const [itemCode, variantId, quantity, variantLabelEn, variantLabelAr] =
        entry;
      if (typeof itemCode !== 'string' || !itemCode) continue;
      const qty = Math.floor(Number(quantity));
      if (!Number.isFinite(qty) || qty <= 0) continue;
      lines.push({
        itemCode,
        variantId:
          typeof variantId === 'string' && variantId ? variantId : undefined,
        variantLabelEn:
          typeof variantLabelEn === 'string' && variantLabelEn
            ? variantLabelEn
            : undefined,
        variantLabelAr:
          typeof variantLabelAr === 'string' && variantLabelAr
            ? variantLabelAr
            : undefined,
        quantity: Math.min(20, qty),
      });
      continue;
    }
    // Legacy localStorage payload shape (full CartItem objects).
    if (entry && typeof entry === 'object') {
      const legacy = entry as Partial<CartItem>;
      if (typeof legacy.itemCode !== 'string' || !legacy.itemCode) continue;
      const qty = Math.floor(Number(legacy.quantity));
      if (!Number.isFinite(qty) || qty <= 0) continue;
      lines.push({
        itemCode: legacy.itemCode,
        variantId: legacy.variantId,
        variantLabelEn: legacy.variantLabelEn,
        variantLabelAr: legacy.variantLabelAr,
        quantity: Math.min(20, qty),
      });
    }
  }
  return lines;
}

function writeCartCookie(cart: CartItem[]): void {
  const lines: StoredCartLine[] = cart.map((line) => [
    line.itemCode,
    line.variantId || '',
    Math.min(20, Math.max(1, Math.floor(line.quantity) || 1)),
    line.variantLabelEn || '',
    line.variantLabelAr || '',
  ]);
  writeJsonCookie(CART_COOKIE, lines, CART_COOKIE_MAX_AGE);
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  migrateLegacyLocalStorage();

  const [theme, setTheme] = useState<ThemeMode>(() =>
    readJsonCookie<ThemeMode>('ratiq_theme', 'light')
  );
  const [lang, setLang] = useState<Language>(() =>
    readJsonCookie<Language>('ratiq_lang', 'en')
  );
  const [currency, setCurrency] = useState<Currency>(() =>
    readJsonCookie<Currency>('ratiq_currency', 'LYD')
  );
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [itemGroups, setItemGroups] = useState<ErpItemGroupHolder[]>(ERPNEXT_ITEM_GROUPS);
  const [brands, setBrands] = useState<ErpBrandHolder[]>(ERPNEXT_BRANDS);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(true);
  const [sourceMode, setSourceMode] = useState<'erpnext' | 'fallback'>('fallback');

  const initialRoute = useMemo(
    () => parseLocation(window.location.pathname, window.location.search),
    []
  );

  const [activePage, setActivePage] = useState<PageId>(initialRoute.page);
  const [accountTab, setAccountTabState] = useState<AccountTabId>(
    initialRoute.accountTab || 'settings'
  );
  const [selectedProductSku, setSelectedProductSku] = useState<string>(
    initialRoute.sku || ''
  );
  const [catalogPreset, setCatalogPreset] = useState<CatalogPreset | null>(null);

  const [cart, setCart] = useState<CartItem[]>(readCartCookie);
  // Orders and personal profile are memory-only. They are re-fetched from
  // ERPNext for signed-in visitors and never written to localStorage.
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [profile, setProfile] = useState<CustomerProfile>(DEFAULT_PROFILE);

  // The session lives in an HttpOnly cookie owned by the middleware. The
  // browser bundle only keeps the resolved user in memory.
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [isGuestBrowsing, setIsGuestBrowsing] = useState(
    () => !initialRoute.isAuthRoute
  );
  const [authRedirectPage, setAuthRedirectPage] = useState<PageId | null>(
    () => (initialRoute.redirectTo === '/checkout' ? 'checkout' : null)
  );
  const [isRestoringSession, setIsRestoringSession] = useState(true);

  const [isCartOpen, setCartOpen] = useState(false);
  const [isWishlistOpen, setWishlistOpen] = useState(false);
  const [isAllMenuOpen, setAllMenuOpen] = useState(false);
  const [isSearchOpen, setSearchOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showAuthGate = !authUser && !isGuestBrowsing;

  // Sync theme to <html class="dark"> and persist the preference in a cookie.
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    writeJsonCookie('ratiq_theme', theme);
  }, [theme]);

  // Sync language & RTL/LTR direction to <html> and persist the preference.
  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = lang === 'ar' ? 'rtl' : 'ltr';
    writeJsonCookie('ratiq_lang', lang);
  }, [lang]);

  useEffect(() => {
    writeJsonCookie('ratiq_currency', currency);
  }, [currency]);

  // Cart persistence is limited to product codes, optional variant IDs and
  // quantities — no names, prices, addresses or account data.
  useEffect(() => {
    writeCartCookie(cart);
  }, [cart]);

  // Hydrate catalog & orders from hardened middleware
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [catRes, remoteOrders, remoteGroups, remoteBrands] = await Promise.all([
        fetchStoreCatalog(),
        fetchStoreOrders(),
        fetchStoreItemGroups(),
        fetchStoreBrands(),
      ]);
      if (!mounted) return;
      setCatalog(catRes.items);
      if (remoteGroups.length > 0) setItemGroups(remoteGroups);
      if (remoteBrands.length > 0) setBrands(remoteBrands);
      setSourceMode(catRes.mode);
      setIsLoadingCatalog(false);

      // Merge any server-recorded orders not yet in local state
      setOrders((prev) => {
        const seen = new Set(prev.map((o) => o.orderId));
        const merged = [...prev];
        for (const o of remoteOrders) {
          if (!seen.has(o.orderId)) {
            merged.push(o);
          }
        }
        return merged.sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
      });
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Restore a signed-in session from the HttpOnly cookie (if any). JavaScript
  // cannot read that cookie; /auth/me resolves the in-memory user instead.
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const { user } = await fetchCurrentSession();
        if (!mounted) return;
        setAuthUser(user);
        setIsGuestBrowsing(false);
        const { profile: remote } = await fetchCustomerProfile();
        if (!mounted) return;
        setProfile((prev) => ({
          ...prev,
          fullName: remote.fullName || user.fullName || prev.fullName,
          email: remote.email || user.email || prev.email,
          phone: remote.phone || user.phone || prev.phone,
          addresses: remote.addresses,
        }));
      } catch {
        // No valid session cookie: continue as a guest.
      } finally {
        if (mounted) setIsRestoringSession(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Global Cmd/Ctrl+K or '/' search shortcut (inactive while on entry Auth gate)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showAuthGate) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        e.preventDefault();
        setSearchOpen(true);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setCartOpen(false);
        setWishlistOpen(false);
        setAllMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showAuthGate]);

  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((current) => (current === message ? null : current));
    }, 2400);
  };

  const closeOverlays = () => {
    setCartOpen(false);
    setWishlistOpen(false);
    setAllMenuOpen(false);
    setSearchOpen(false);
  };

  const syncUrl = (url: string, replace = false) => {
    const current = `${window.location.pathname}${window.location.search}`;
    if (current === url) return;
    window.history[replace ? 'replaceState' : 'pushState']({}, '', url);
  };

  const navigate = (
    page: PageId,
    options?: {
      sku?: string;
      variantId?: string;
      pdpTab?: PdpTab;
      preset?: CatalogPreset;
      accountTab?: AccountTabId;
      replace?: boolean;
    }
  ) => {
    const normalizedPage: PageId = page === 'orders' ? 'account' : page;
    const nextAccountTab: AccountTabId =
      options?.accountTab ?? (page === 'orders' ? 'orders' : 'settings');

    if (page === 'checkout' && !authUser) {
      closeOverlays();
      setActivePage('checkout');
      setAuthRedirectPage('checkout');
      setIsGuestBrowsing(false);
      syncUrl(buildAuthUrl({ redirectTo: '/checkout' }), options?.replace);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    closeOverlays();

    if (normalizedPage === 'product') {
      setSelectedProductSku(options?.sku || '');
      setCatalogPreset(null);
    } else if (normalizedPage === 'catalog') {
      setCatalogPreset(options?.preset ?? null);
    } else {
      setCatalogPreset(null);
    }

    if (normalizedPage === 'account') {
      setAccountTabState(nextAccountTab);
    }

    setActivePage(normalizedPage);

    let url = buildRouteUrl(normalizedPage);
    if (normalizedPage === 'product') {
      url = buildRouteUrl('product', {
        sku: options?.sku,
        variantId: options?.variantId,
        pdpTab: options?.pdpTab,
      });
    } else if (normalizedPage === 'catalog') {
      url = buildRouteUrl('catalog', { preset: options?.preset });
    } else if (normalizedPage === 'account') {
      url = buildRouteUrl('account', { accountTab: nextAccountTab });
    }

    syncUrl(url, options?.replace);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const setAccountTab = (tab: AccountTabId) => {
    setAccountTabState(tab);
    if (activePage === 'account' || activePage === 'orders') {
      syncUrl(buildRouteUrl('account', { accountTab: tab }));
    }
  };

  // Redirect authenticated visitors away from /auth.
  useEffect(() => {
    if (!authUser) return;
    if (window.location.pathname.replace(/\/+$/, '') !== '/auth') return;
    const destination = authRedirectPage;
    setActivePage(destination ?? 'home');
    window.history.replaceState(
      {},
      '',
      destination ? buildRouteUrl(destination) : '/'
    );
    setAuthRedirectPage(null);
    setIsGuestBrowsing(false);
  }, [authUser, authRedirectPage]);

  // A guest opening /checkout directly must wait for the session restore to
  // finish, then see the auth gate with a redirect back to checkout.
  useEffect(() => {
    if (isRestoringSession) return;
    if (activePage !== 'checkout' || authUser) return;
    setAuthRedirectPage('checkout');
    setIsGuestBrowsing(false);
    if (window.location.pathname.replace(/\/+$/, '') !== '/auth') {
      window.history.replaceState(
        {},
        '',
        buildAuthUrl({ redirectTo: '/checkout' })
      );
    }
  }, [isRestoringSession, activePage, authUser]);

  // Browser Back / Forward: restore the route from the address bar.
  useEffect(() => {
    const onPopState = () => {
      const parsed = parseLocation(
        window.location.pathname,
        window.location.search
      );
      closeOverlays();

      if (parsed.isAuthRoute) {
        setAuthRedirectPage(
          parsed.redirectTo === '/checkout' ? 'checkout' : null
        );
        setIsGuestBrowsing(false);
        setActivePage('home');
        return;
      }

      if (parsed.page === 'checkout' && !authUser && !isRestoringSession) {
        setActivePage('checkout');
        setAuthRedirectPage('checkout');
        setIsGuestBrowsing(false);
        return;
      }

      setIsGuestBrowsing(true);
      setAuthRedirectPage(null);
      setSelectedProductSku(parsed.sku || '');
      if (parsed.accountTab) setAccountTabState(parsed.accountTab);
      // CatalogPage hydrates its own full filter state from the URL.
      setCatalogPreset(null);
      setActivePage(parsed.page);
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [authUser, isRestoringSession]);

  // Bilingual document title and canonical link.
  useEffect(() => {
    const isArabic = lang === 'ar';
    const route = parseLocation(
      window.location.pathname,
      window.location.search
    );
    const brand = isArabic ? 'رتق (Ratiq)' : 'Ratiq';
    let title = isArabic
      ? 'رتق (Ratiq) — متجر العتاد التقني والحواسيب'
      : 'Ratiq — Technical PC Hardware Storefront';

    if (route.isAuthRoute) {
      title = isArabic ? `تسجيل الدخول | ${brand}` : `Sign In | ${brand}`;
    } else if (activePage === 'product') {
      const product = catalog.find(
        (item) =>
          item.itemCode.toLowerCase() ===
          (selectedProductSku || route.sku || '').toLowerCase()
      );
      const name = product
        ? isArabic
          ? product.nameAr
          : product.nameEn
        : selectedProductSku || route.sku || '';
      title = isArabic ? `${name} | ${brand}` : `${name} | ${brand}`;
    } else if (activePage === 'catalog') {
      if (route.catalogState?.offersOnly) {
        title = isArabic ? `عروض وخصومات | ${brand}` : `Offers & Discounts | ${brand}`;
      } else if (
        route.catalogState &&
        route.catalogState.itemGroup &&
        route.catalogState.itemGroup !== 'all'
      ) {
        const group = itemGroups.find(
          (entry) =>
            entry.slug === route.catalogState!.itemGroup ||
            entry.erpGroupName === route.catalogState!.itemGroup
        );
        const label = group
          ? isArabic
            ? group.nameAr
            : group.nameEn
          : route.catalogState.itemGroup;
        title = isArabic ? `${label} | ${brand}` : `${label} | ${brand}`;
      } else {
        title = isArabic ? `الكتالوج | ${brand}` : `Catalog | ${brand}`;
      }
    } else if (activePage === 'checkout') {
      title = isArabic ? `إتمام الطلب | ${brand}` : `Checkout | ${brand}`;
    } else if (activePage === 'account' || activePage === 'orders') {
      const label =
        accountTab === 'orders'
          ? isArabic
            ? 'سجل الطلبات'
            : 'Order History'
          : accountTab === 'addresses'
            ? isArabic
              ? 'عناوين التوصيل'
              : 'Delivery Addresses'
            : isArabic
              ? 'الحساب'
              : 'Account';
      title = isArabic ? `${label} | ${brand}` : `${label} | ${brand}`;
    }

    document.title = title;
    const canonicalHref = `${window.location.origin}${window.location.pathname}${window.location.search}`;
    let canonical = document.querySelector<HTMLLinkElement>(
      'link[rel="canonical"]'
    );
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = canonicalHref;
  }, [
    activePage,
    accountTab,
    selectedProductSku,
    catalog,
    itemGroups,
    lang,
  ]);

  const addToCart = (itemCode: string, variantId?: string, qty = 1) => {
    const product = catalog.find((p) => p.itemCode === itemCode);
    if (!product) return;
    const variant = variantId
      ? product.variants?.find((v) => v.id === variantId)
      : product.variants?.[0];

    setCart((prev) => {
      const idx = prev.findIndex(
        (c) => c.itemCode === itemCode && c.variantId === variant?.id
      );
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          quantity: Math.min(20, next[idx].quantity + qty),
        };
        return next;
      }
      return [
        ...prev,
        {
          itemCode,
          variantId: variant?.id,
          variantLabelEn: variant?.labelEn,
          variantLabelAr: variant?.labelAr,
          quantity: qty,
        },
      ];
    });
    showToast(lang === 'ar' ? 'تمت الإضافة إلى السلة' : 'Added to cart');
  };

  const updateCartQty = (
    itemCode: string,
    variantId: string | undefined,
    qty: number
  ) => {
    if (qty <= 0) {
      removeFromCart(itemCode, variantId);
      return;
    }
    setCart((prev) =>
      prev.map((c) =>
        c.itemCode === itemCode && c.variantId === variantId
          ? { ...c, quantity: Math.min(20, qty) }
          : c
      )
    );
  };

  const removeFromCart = (itemCode: string, variantId?: string) => {
    setCart((prev) =>
      prev.filter((c) => !(c.itemCode === itemCode && c.variantId === variantId))
    );
  };

  const clearCart = () => setCart([]);

  const { cartCount, cartSubtotalUsd, cartSubtotalLyd } = useMemo(() => {
    let count = 0;
    let usd = 0;
    let lyd = 0;
    for (const line of cart) {
      const item = catalog.find((p) => p.itemCode === line.itemCode);
      if (!item) continue;
      const variant = line.variantId
        ? item.variants?.find((v) => v.id === line.variantId)
        : undefined;
      count += line.quantity;
      usd += (item.priceUsd + (variant?.priceDeltaUsd || 0)) * line.quantity;
      lyd += (item.priceLyd + (variant?.priceDeltaLyd || 0)) * line.quantity;
    }
    return { cartCount: count, cartSubtotalUsd: usd, cartSubtotalLyd: lyd };
  }, [cart, catalog]);

  const addOrder = (order: OrderRecord) => {
    setOrders((prev) => [order, ...prev]);
  };

  const reorderFromOrder = (order: OrderRecord) => {
    for (const item of order.items) {
      const match = catalog.find((c) => c.itemCode === item.itemCode);
      if (!match) continue;
      const matchedVariant = item.variantLabelEn
        ? match.variants?.find((v) => v.labelEn === item.variantLabelEn)
        : undefined;
      addToCart(item.itemCode, matchedVariant?.id, item.quantity);
    }
    setCartOpen(true);
    showToast(
      lang === 'ar'
        ? 'تمت إضافة قطع الطلب إلى السلة'
        : 'Order items added to cart'
    );
  };

  const updateProfile = (
    patch: Partial<Pick<CustomerProfile, 'fullName' | 'email' | 'phone'>>
  ) => {
    setProfile((prev) => ({ ...prev, ...patch }));
    if (authUser) {
      saveCustomerProfile({
        fullName: patch.fullName,
        phone: patch.phone,
      })
        .then(({ user }) => {
          setProfile((prev) => ({
            ...prev,
            fullName: user.fullName || prev.fullName,
            email: user.email || prev.email,
            phone: user.phone || prev.phone,
          }));
          showToast(lang === 'ar' ? 'تم تحديث الملف الشخصي' : 'Profile updated');
        })
        .catch((err: unknown) => {
          showToast(
            err instanceof Error
              ? err.message
              : lang === 'ar'
              ? 'تعذر تحديث الملف الشخصي'
              : 'Could not update profile'
          );
        });
      return;
    }
    showToast(lang === 'ar' ? 'تم تحديث الملف الشخصي' : 'Profile updated');
  };

  const addAddress = (address: Omit<SavedAddress, 'id'>) => {
    const tempId = `addr-${Date.now()}`;
    setProfile((prev) => {
      const normalized = address.isDefault
        ? prev.addresses.map((a) => ({ ...a, isDefault: false }))
        : prev.addresses;
      return {
        ...prev,
        addresses: [...normalized, { ...address, id: tempId }],
      };
    });
    if (authUser) {
      createCustomerAddress(address)
        .then(({ address: saved }) => {
          setProfile((prev) => ({
            ...prev,
            addresses: prev.addresses.map((a) =>
              a.id === tempId ? saved : a
            ),
          }));
          showToast(lang === 'ar' ? 'تمت إضافة العنوان' : 'Address added');
        })
        .catch((err: unknown) => {
          setProfile((prev) => ({
            ...prev,
            addresses: prev.addresses.filter((a) => a.id !== tempId),
          }));
          showToast(
            err instanceof Error
              ? err.message
              : lang === 'ar'
              ? 'تعذر حفظ العنوان'
              : 'Could not save address'
          );
        });
      return;
    }
    showToast(lang === 'ar' ? 'تمت إضافة العنوان' : 'Address added');
  };

  const deleteAddress = (id: string) => {
    const removed = profile.addresses.find((a) => a.id === id);
    setProfile((prev) => ({
      ...prev,
      addresses: prev.addresses.filter((a) => a.id !== id),
    }));
    if (authUser && !id.startsWith('addr-')) {
      deleteCustomerAddress(id).catch((err: unknown) => {
        showToast(
          err instanceof Error
            ? err.message
            : lang === 'ar'
            ? 'تعذر حذف العنوان'
            : 'Could not delete address'
        );
        if (removed) {
          setProfile((prev) => ({
            ...prev,
            addresses: [...prev.addresses, removed],
          }));
        }
      });
    }
  };

  const setDefaultAddress = (id: string) => {
    const previous = profile.addresses;
    setProfile((prev) => ({
      ...prev,
      addresses: prev.addresses.map((a) => ({ ...a, isDefault: a.id === id })),
    }));
    if (authUser && !id.startsWith('addr-')) {
      setDefaultCustomerAddress(id).catch((err: unknown) => {
        showToast(
          err instanceof Error
            ? err.message
            : lang === 'ar'
            ? 'تعذر تعيين العنوان الافتراضي'
            : 'Could not set default address'
        );
        setProfile((prev) => ({ ...prev, addresses: previous }));
      });
    }
  };

  const toggleSavedSku = (sku: string) => {
    setProfile((prev) => {
      const exists = prev.savedSkus.includes(sku);
      return {
        ...prev,
        savedSkus: exists
          ? prev.savedSkus.filter((s) => s !== sku)
          : [sku, ...prev.savedSkus],
      };
    });
  };

  const completeAuth = (user: AuthUser) => {
    const destination = authRedirectPage;
    setAuthUser(user);
    setIsGuestBrowsing(false);
    setAuthRedirectPage(null);
    setProfile((prev) => ({
      ...prev,
      fullName: user.fullName || prev.fullName,
      email: user.email || prev.email,
      phone: user.phone || prev.phone,
    }));
    // Pull the ERPNext Customer + address book so the account page reflects
    // what is actually stored server-side.
    fetchCustomerProfile()
      .then(({ profile: remote }) => {
        setProfile((prev) => ({
          ...prev,
          fullName: remote.fullName || prev.fullName,
          email: remote.email || prev.email,
          phone: remote.phone || prev.phone,
          addresses: remote.addresses,
        }));
      })
      .catch(() => {
        // Keep the locally known profile if ERPNext is momentarily unavailable.
      });
    if (destination) {
      setActivePage(destination);
      window.history.replaceState({}, '', buildRouteUrl(destination));
    } else if (
      window.location.pathname.replace(/\/+$/, '') === '/auth'
    ) {
      setActivePage('home');
      window.history.replaceState({}, '', '/');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    showToast(
      lang === 'ar'
        ? `مرحباً بك في رتق، ${user.fullName}`
        : `Welcome to Ratiq, ${user.fullName}`
    );
  };

  const continueAsGuest = () => {
    setIsGuestBrowsing(true);
    setAuthRedirectPage(null);
    const path = window.location.pathname.replace(/\/+$/, '') || '/';
    if (path === '/checkout' || path === '/auth') {
      setActivePage('home');
      window.history.replaceState({}, '', '/');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openAuthScreen = () => {
    closeOverlays();
    setAuthRedirectPage(null);
    setIsGuestBrowsing(false);
    syncUrl(buildAuthUrl());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const logout = async () => {
    setAuthUser(null);
    setAuthRedirectPage(null);
    setIsGuestBrowsing(true);
    setProfile((prev) => ({
      ...DEFAULT_PROFILE,
      savedSkus: prev.savedSkus,
    }));
    setCartOpen(false);
    setWishlistOpen(false);
    setAllMenuOpen(false);
    setSearchOpen(false);
    const path = window.location.pathname.replace(/\/+$/, '') || '/';
    if (
      path === '/checkout' ||
      path === '/account' ||
      path.startsWith('/account/') ||
      path === '/orders'
    ) {
      setActivePage('home');
      window.history.replaceState({}, '', '/');
    }
    await logoutSession();
    showToast(lang === 'ar' ? 'تم تسجيل الخروج بنجاح' : 'Signed out');
  };

  const value: StoreContextValue = {
    theme,
    toggleTheme: () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light')),
    lang,
    toggleLang: () => setLang((prev) => (prev === 'en' ? 'ar' : 'en')),
    currency,
    setCurrency,
    toggleCurrency: () =>
      setCurrency((prev) => (prev === 'LYD' ? 'USD' : 'LYD')),
    catalog,
    itemGroups,
    brands,
    isLoadingCatalog,
    isRestoringSession,
    sourceMode,
    activePage,
    accountTab,
    setAccountTab,
    selectedProductSku,
    catalogPreset,
    clearCatalogPreset: () => setCatalogPreset(null),
    navigate,
    cart,
    cartCount,
    cartSubtotalUsd,
    cartSubtotalLyd,
    addToCart,
    updateCartQty,
    removeFromCart,
    clearCart,
    isCartOpen,
    setCartOpen,
    isWishlistOpen,
    setWishlistOpen,
    isAllMenuOpen,
    setAllMenuOpen,
    isSearchOpen,
    setSearchOpen,
    orders,
    addOrder,
    reorderFromOrder,
    profile,
    updateProfile,
    addAddress,
    deleteAddress,
    setDefaultAddress,
    toggleSavedSku,
    authUser,
    isGuestBrowsing,
    showAuthGate,
    authRedirectPage,
    completeAuth,
    continueAsGuest,
    openAuthScreen,
    logout,
    toast,
    showToast,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
