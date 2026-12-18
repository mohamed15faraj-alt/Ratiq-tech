import type {
  CatalogItem,
  OrderRecord,
  OrderSubmissionPayload,
  SlideshowSlide,
} from '../types/store';

export interface CatalogResponse {
  mode: 'erpnext' | 'fallback';
  items: CatalogItem[];
}

export interface SlideshowResponse {
  mode: 'erpnext' | 'fallback';
  header?: string;
  slides: SlideshowSlide[];
}

/**
 * Client-side adapter strictly targeting Ratiq's hardened BFF middleware (/api/store/*).
 * Zero ERPNext URLs or API credentials exist in the browser bundle.
 */
export async function fetchStoreCatalog(): Promise<CatalogResponse> {
  try {
    const res = await fetch('/api/store/catalog', {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as CatalogResponse;
    if (Array.isArray(data.items)) {
      return data;
    }
    return { mode: 'fallback', items: [] };
  } catch {
    return { mode: 'fallback', items: [] };
  }
}

export async function fetchStoreOffers(): Promise<CatalogResponse> {
  try {
    const res = await fetch('/api/store/offers', {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as CatalogResponse;
    if (Array.isArray(data.items)) {
      return data;
    }
    return { mode: 'fallback', items: [] };
  } catch {
    return { mode: 'fallback', items: [] };
  }
}

export async function fetchStoreSlideshow(): Promise<SlideshowResponse> {
  try {
    const res = await fetch('/api/store/slideshow', {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as SlideshowResponse;
    if (Array.isArray(data.slides)) {
      return data;
    }
    return { mode: 'fallback', header: '', slides: [] };
  } catch {
    return { mode: 'fallback', header: '', slides: [] };
  }
}

export async function fetchStoreOrders(): Promise<OrderRecord[]> {
  try {
    const res = await fetch('/api/store/orders', {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { orders?: OrderRecord[] };
    return Array.isArray(data.orders) ? data.orders : [];
  } catch {
    return [];
  }
}

export async function submitStoreOrder(
  payload: OrderSubmissionPayload
): Promise<OrderRecord> {
  const res = await fetch('/api/store/orders', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Order submission failed (${res.status})`);
  }

  const data = (await res.json()) as { order: OrderRecord };
  return data.order;
}

export async function fetchStoreItemGroups() {
  const { ERPNEXT_ITEM_GROUPS } = await import('./erpnextSchemaRegistry');
  try {
    const res = await fetch('/api/store/item-groups', {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { itemGroups?: typeof ERPNEXT_ITEM_GROUPS };
    return Array.isArray(data.itemGroups) ? data.itemGroups : ERPNEXT_ITEM_GROUPS;
  } catch {
    return ERPNEXT_ITEM_GROUPS;
  }
}

export async function fetchStoreBrands() {
  const { ERPNEXT_BRANDS } = await import('./erpnextSchemaRegistry');
  try {
    const res = await fetch('/api/store/brands', {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { brands?: typeof ERPNEXT_BRANDS };
    return Array.isArray(data.brands) ? data.brands : ERPNEXT_BRANDS;
  } catch {
    return ERPNEXT_BRANDS;
  }
}

