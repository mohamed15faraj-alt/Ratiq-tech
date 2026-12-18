import type { MouseEvent } from 'react';
import type { CatalogPreset } from '../context/StoreContext';
import type {
  AccountTabId,
  CompatibilityFilterCriteria,
  PageId,
} from '../types/store';
import { categoryToItemGroupSlug } from './itemGroupHelpers';

export type CatalogSortMode = 'relevance' | 'price-asc' | 'price-desc' | 'newest';
export type CatalogViewMode = 'grid' | 'by-brand' | 'table';
export type PdpTab = 'specs' | 'compatible';
export type AuthMode = 'login' | 'signup' | 'forgot';

export interface CatalogUrlState {
  itemGroup: string;
  brands: string[];
  tags: string[];
  inStockOnly: boolean;
  offersOnly: boolean;
  maxPrice: number | null;
  search: string;
  sort: CatalogSortMode;
  view: CatalogViewMode;
  compat: CompatibilityFilterCriteria;
}

export interface ParsedRoute {
  page: PageId;
  sku?: string;
  variantId?: string;
  pdpTab?: PdpTab;
  accountTab?: AccountTabId;
  catalogState?: CatalogUrlState;
  isAuthRoute?: boolean;
  authMode?: AuthMode;
  redirectTo?: string;
}

export interface RouteOptions {
  sku?: string;
  variantId?: string;
  pdpTab?: PdpTab;
  preset?: CatalogPreset | CatalogUrlState;
  accountTab?: AccountTabId;
}

const DEFAULT_COMPAT: CompatibilityFilterCriteria = {
  referenceSku: null,
  socket: 'all',
  ramType: 'all',
  formFactor: 'all',
  minPsuWatts: null,
};

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function splitList(values: string[]): string[] {
  const result: string[] = [];
  for (const value of values) {
    for (const part of value.split(',')) {
      const trimmed = part.trim();
      if (trimmed && !result.includes(trimmed)) result.push(trimmed);
    }
  }
  return result;
}

function parsePositiveNumber(value: string | null): number | null {
  if (value === null || value.trim() === '') return null;
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function parsePositiveInt(value: string | null): number | null {
  const number = parsePositiveNumber(value);
  return number === null ? null : Math.round(number);
}

function isCatalogUrlState(
  value: CatalogPreset | CatalogUrlState
): value is CatalogUrlState {
  return 'brands' in value || 'sort' in value || 'view' in value;
}

function safeRedirectPath(value: string | null): string | undefined {
  if (!value) return undefined;
  if (!value.startsWith('/') || value.startsWith('//')) return undefined;
  return value;
}

/**
 * Build a canonical, shareable product URL.
 */
export function buildProductUrl(
  sku: string,
  options?: { variantId?: string; tab?: PdpTab; absolute?: boolean }
): string {
  const path = `/product/${encodeURIComponent((sku || '').trim())}`;
  const params = new URLSearchParams();
  if (options?.variantId) params.set('variant', options.variantId);
  if (options?.tab === 'compatible') params.set('tab', 'compatible');
  const relative = params.toString() ? `${path}?${params.toString()}` : path;
  if (options?.absolute && typeof window !== 'undefined') {
    return `${window.location.origin}${relative}`;
  }
  return relative;
}

/**
 * Build a catalog URL, omitting every default so links stay short.
 */
export function buildCatalogUrl(
  input?: CatalogPreset | CatalogUrlState
): string {
  if (!input) return '/catalog';
  const params = new URLSearchParams();

  if (isCatalogUrlState(input)) {
    const itemGroup = input.itemGroup;
    if (itemGroup && itemGroup !== 'all') params.set('group', itemGroup);
    if (input.offersOnly) params.set('offers', '1');
    if (input.brands.length > 0) params.set('brand', input.brands.join(','));
    if (input.tags.length > 0) params.set('tags', input.tags.join(','));
    if (input.inStockOnly) params.set('inStock', '1');
    if (input.maxPrice !== null && Number.isFinite(input.maxPrice) && input.maxPrice > 0) {
      params.set('maxPrice', String(input.maxPrice));
    }
    if (input.search.trim()) params.set('q', input.search.trim());
    if (input.sort !== 'relevance') params.set('sort', input.sort);
    if (input.view !== 'grid') params.set('view', input.view);
    const compat = input.compat || DEFAULT_COMPAT;
    if (compat.referenceSku) params.set('compat', compat.referenceSku);
    if (compat.socket && compat.socket !== 'all') params.set('socket', compat.socket);
    if (compat.ramType && compat.ramType !== 'all') params.set('ram', compat.ramType);
    if (compat.formFactor && compat.formFactor !== 'all') {
      params.set('formFactor', compat.formFactor);
    }
    if (compat.minPsuWatts && compat.minPsuWatts > 0) {
      params.set('minPsu', String(compat.minPsuWatts));
    }
    return params.toString() ? `/catalog?${params.toString()}` : '/catalog';
  }

  let itemGroup = input.itemGroup || '';
  if (!itemGroup && input.category && input.category !== 'all') {
    itemGroup = categoryToItemGroupSlug(input.category);
  }
  if (itemGroup && itemGroup !== 'all') params.set('group', itemGroup);
  if (input.salesOnly) params.set('offers', '1');
  if (input.brand) params.set('brand', input.brand);
  if (input.search && input.search.trim()) params.set('q', input.search.trim());
  if (input.referenceSku) params.set('compat', input.referenceSku);
  if (input.groupByBrand) params.set('view', 'by-brand');
  return params.toString() ? `/catalog?${params.toString()}` : '/catalog';
}

export function buildAuthUrl(options?: {
  mode?: AuthMode;
  redirectTo?: string;
}): string {
  const params = new URLSearchParams();
  if (options?.mode && options.mode !== 'login') params.set('mode', options.mode);
  const redirectTo = options?.redirectTo;
  if (redirectTo && redirectTo.startsWith('/') && !redirectTo.startsWith('//')) {
    params.set('redirect', redirectTo);
  }
  return params.toString() ? `/auth?${params.toString()}` : '/auth';
}

export function buildRouteUrl(page: PageId, options?: RouteOptions): string {
  switch (page) {
    case 'home':
      return '/';
    case 'catalog':
      return buildCatalogUrl(options?.preset);
    case 'product':
      return options?.sku
        ? buildProductUrl(options.sku, {
            variantId: options.variantId,
            tab: options.pdpTab,
          })
        : '/catalog';
    case 'checkout':
      return '/checkout';
    case 'orders':
      return '/account/orders';
    case 'account':
      switch (options?.accountTab) {
        case 'orders':
          return '/account/orders';
        case 'addresses':
          return '/account/addresses';
        default:
          return '/account';
      }
    default:
      return '/';
  }
}

export function parseLocation(pathname: string, search: string): ParsedRoute {
  const cleanPath = pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(search || '');
  const lowerPath = cleanPath.toLowerCase();

  if (lowerPath === '/') return { page: 'home' };

  const productMatch = cleanPath.match(/^\/product\/([^/]+)$/i);
  if (productMatch) {
    const sku = safeDecode(productMatch[1]);
    const variantId = params.get('variant') || undefined;
    const tab = params.get('tab');
    const pdpTab: PdpTab | undefined =
      tab === 'compatible' ? 'compatible' : tab === 'specs' ? 'specs' : undefined;
    return { page: 'product', sku, variantId, pdpTab };
  }

  if (lowerPath === '/catalog' || lowerPath === '/offers') {
    const sort = params.get('sort');
    const view = params.get('view');
    const catalogState: CatalogUrlState = {
      itemGroup: params.get('group') || params.get('itemGroup') || 'all',
      brands: splitList(params.getAll('brand')),
      tags: splitList([params.get('tags') || '']),
      inStockOnly: params.get('inStock') === '1',
      offersOnly:
        lowerPath === '/offers' ||
        params.get('offers') === '1' ||
        params.get('offers') === 'true',
      maxPrice: parsePositiveNumber(params.get('maxPrice')),
      search: params.get('q') || '',
      sort:
        sort === 'price-asc' || sort === 'price-desc' || sort === 'newest'
          ? sort
          : 'relevance',
      view: view === 'by-brand' || view === 'table' ? view : 'grid',
      compat: {
        referenceSku: params.get('compat') || null,
        socket: params.get('socket') || 'all',
        ramType: params.get('ram') || 'all',
        formFactor: params.get('formFactor') || 'all',
        minPsuWatts: parsePositiveInt(params.get('minPsu')),
      },
    };
    return { page: 'catalog', catalogState };
  }

  if (lowerPath === '/checkout') return { page: 'checkout' };
  if (lowerPath === '/orders' || lowerPath === '/account/orders') {
    return { page: 'account', accountTab: 'orders' };
  }
  if (lowerPath === '/account/addresses') {
    return { page: 'account', accountTab: 'addresses' };
  }
  if (lowerPath === '/account') {
    return { page: 'account', accountTab: 'settings' };
  }
  if (lowerPath === '/auth') {
    const mode = params.get('mode');
    const authMode: AuthMode =
      mode === 'signup' || mode === 'forgot' ? mode : 'login';
    return {
      page: 'home',
      isAuthRoute: true,
      authMode,
      redirectTo: safeRedirectPath(params.get('redirect')),
    };
  }

  // Unknown deep links must not crash; show the storefront home route.
  return { page: 'home' };
}

/**
 * True only for a normal, unmodified left click. Everything else (middle click,
 * Ctrl/Cmd/Shift/Alt click, right click) is left to the browser so links can
 * open in a new tab/window.
 */
export function shouldHandleClientNavigation(
  e: MouseEvent<HTMLElement>
): boolean {
  if (e.defaultPrevented) return false;
  if (e.button !== 0) return false;
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
  return true;
}
