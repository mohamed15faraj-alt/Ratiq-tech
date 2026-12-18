import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { logoutSession } from '../lib/authApi';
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
  sourceMode: 'erpnext' | 'fallback';
  activePage: PageId;
  accountTab: AccountTabId;
  setAccountTab: (tab: AccountTabId) => void;
  selectedProductSku: string;
  catalogPreset: CatalogPreset | null;
  clearCatalogPreset: () => void;
  navigate: (
    page: PageId,
    options?: { sku?: string; preset?: CatalogPreset; accountTab?: AccountTabId }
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
  authToken: string | null;
  isGuestBrowsing: boolean;
  showAuthGate: boolean;
  authRedirectPage: PageId | null;
  completeAuth: (user: AuthUser, token: string) => void;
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

const LEGACY_DEMO_ORDER_IDS = new Set([
  'SO-RTQ-2026-0142',
  'SO-RTQ-2026-0158',
]);

const StoreContext = createContext<StoreContextValue | null>(null);

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function readCleanOrders(): OrderRecord[] {
  const stored = readStorage<OrderRecord[]>('ratiq_orders', []);
  return stored.filter((o) => !LEGACY_DEMO_ORDER_IDS.has(o.orderId));
}

function readCleanProfile(): CustomerProfile {
  const stored = readStorage<CustomerProfile>('ratiq_profile', DEFAULT_PROFILE);
  if (
    stored.email === 'tarek.m@ratiq-client.ly' &&
    stored.fullName === 'Tarek Al-Mansouri'
  ) {
    return DEFAULT_PROFILE;
  }
  return stored;
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<ThemeMode>(() =>
    readStorage<ThemeMode>('ratiq_theme', 'light')
  );
  const [lang, setLang] = useState<Language>(() =>
    readStorage<Language>('ratiq_lang', 'en')
  );
  const [currency, setCurrency] = useState<Currency>(() =>
    readStorage<Currency>('ratiq_currency', 'LYD')
  );
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [itemGroups, setItemGroups] = useState<ErpItemGroupHolder[]>(ERPNEXT_ITEM_GROUPS);
  const [brands, setBrands] = useState<ErpBrandHolder[]>(ERPNEXT_BRANDS);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(true);
  const [sourceMode, setSourceMode] = useState<'erpnext' | 'fallback'>('fallback');

  const [activePage, setActivePage] = useState<PageId>('home');
  const [accountTab, setAccountTab] = useState<AccountTabId>('settings');
  const [selectedProductSku, setSelectedProductSku] = useState<string>('');
  const [catalogPreset, setCatalogPreset] = useState<CatalogPreset | null>(null);

  const [cart, setCart] = useState<CartItem[]>(() =>
    readStorage<CartItem[]>('ratiq_cart', [])
  );
  const [orders, setOrders] = useState<OrderRecord[]>(readCleanOrders);
  const [profile, setProfile] = useState<CustomerProfile>(readCleanProfile);

  // Authentication session strictly in JS memory (never persisted to localStorage)
  // Visitors browse as guests by default; sign-in opens before checkout or on demand.
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [isGuestBrowsing, setIsGuestBrowsing] = useState(true);
  const [authRedirectPage, setAuthRedirectPage] = useState<PageId | null>(null);

  const [isCartOpen, setCartOpen] = useState(false);
  const [isWishlistOpen, setWishlistOpen] = useState(false);
  const [isAllMenuOpen, setAllMenuOpen] = useState(false);
  const [isSearchOpen, setSearchOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showAuthGate = !authUser && !isGuestBrowsing;

  // Sync theme to <html class="dark">
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('ratiq_theme', JSON.stringify(theme));
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  // Sync language & RTL/LTR direction to <html>
  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = lang === 'ar' ? 'rtl' : 'ltr';
    try {
      localStorage.setItem('ratiq_lang', JSON.stringify(lang));
    } catch {
      // Ignore storage errors
    }
  }, [lang]);

  useEffect(() => {
    try {
      localStorage.setItem('ratiq_currency', JSON.stringify(currency));
    } catch {
      // Ignore
    }
  }, [currency]);

  useEffect(() => {
    try {
      localStorage.setItem('ratiq_cart', JSON.stringify(cart));
    } catch {
      // Ignore
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem('ratiq_orders', JSON.stringify(orders));
    } catch {
      // Ignore
    }
  }, [orders]);

  useEffect(() => {
    try {
      localStorage.setItem('ratiq_profile', JSON.stringify(profile));
    } catch {
      // Ignore
    }
  }, [profile]);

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

  const navigate = (
    page: PageId,
    options?: { sku?: string; preset?: CatalogPreset; accountTab?: AccountTabId }
  ) => {
    if (page === 'checkout' && !authUser) {
      setCartOpen(false);
      setWishlistOpen(false);
      setAllMenuOpen(false);
      setSearchOpen(false);
      setAuthRedirectPage('checkout');
      setIsGuestBrowsing(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (options?.sku) {
      setSelectedProductSku(options.sku);
    }
    if (options?.preset) {
      setCatalogPreset(options.preset);
    }
    if (options?.accountTab) {
      setAccountTab(options.accountTab);
    }
    if (page === 'orders') {
      // Orders history lives inside Account Settings for easy customer access
      setAccountTab('orders');
      setActivePage('account');
    } else {
      setActivePage(page);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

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
    showToast(lang === 'ar' ? 'تم تحديث الملف الشخصي' : 'Profile updated');
  };

  const addAddress = (address: Omit<SavedAddress, 'id'>) => {
    const id = `addr-${Date.now()}`;
    setProfile((prev) => {
      const normalized = address.isDefault
        ? prev.addresses.map((a) => ({ ...a, isDefault: false }))
        : prev.addresses;
      return {
        ...prev,
        addresses: [...normalized, { ...address, id }],
      };
    });
    showToast(lang === 'ar' ? 'تمت إضافة العنوان' : 'Address added');
  };

  const deleteAddress = (id: string) => {
    setProfile((prev) => ({
      ...prev,
      addresses: prev.addresses.filter((a) => a.id !== id),
    }));
  };

  const setDefaultAddress = (id: string) => {
    setProfile((prev) => ({
      ...prev,
      addresses: prev.addresses.map((a) => ({ ...a, isDefault: a.id === id })),
    }));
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

  const completeAuth = (user: AuthUser, token: string) => {
    const destination = authRedirectPage;
    setAuthUser(user);
    setAuthToken(token);
    setIsGuestBrowsing(false);
    setAuthRedirectPage(null);
    setProfile((prev) => ({
      ...prev,
      fullName: user.fullName || prev.fullName,
      email: user.email || prev.email,
      phone: user.phone || prev.phone,
    }));
    if (destination) {
      setActivePage(destination);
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
    if (activePage === 'checkout') {
      setActivePage('home');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openAuthScreen = () => {
    setCartOpen(false);
    setWishlistOpen(false);
    setAllMenuOpen(false);
    setSearchOpen(false);
    setAuthRedirectPage(null);
    setIsGuestBrowsing(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const logout = async () => {
    const currentToken = authToken;
    setAuthUser(null);
    setAuthToken(null);
    setAuthRedirectPage(null);
    setIsGuestBrowsing(true);
    setCartOpen(false);
    setWishlistOpen(false);
    setAllMenuOpen(false);
    setSearchOpen(false);
    if (
      activePage === 'checkout' ||
      activePage === 'account' ||
      activePage === 'orders'
    ) {
      setActivePage('home');
    }
    await logoutSession(currentToken);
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
    authToken,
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
