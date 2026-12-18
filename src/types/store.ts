export type Language = 'en' | 'ar';
export type Currency = 'LYD' | 'USD';
export type ThemeMode = 'light' | 'dark';

export type PageId =
  | 'home'
  | 'catalog'
  | 'product'
  | 'checkout'
  | 'orders'
  | 'account';
  // | 'pc-builder'; // Commented out per launch decision: Custom PC sales paused for launch

export type CategoryId =
  | 'all'
  | 'laptop'
  | 'desktop'
  | 'aio'
  | 'monitor'
  | 'printer'
  | 'scanner'
  | 'consumable'
  | 'peripheral'
  | 'cpu'
  | 'gpu'
  | 'motherboard'
  | 'ram'
  | 'storage'
  | 'psu'
  | 'case'
  | 'cooling';

export interface ItemSpec {
  labelEn: string;
  labelAr: string;
  valueEn: string;
  valueAr: string;
}

export interface ItemVariant {
  id: string;
  skuSuffix: string;
  labelEn: string;
  labelAr: string;
  priceDeltaUsd: number;
  priceDeltaLyd: number;
  stockQty: number;
}

export interface CompatibilityProfile {
  socket?: 'AM5' | 'LGA1700';
  supportedSockets?: Array<'AM5' | 'LGA1700'>;
  chipset?: string;
  ramType?: 'DDR5' | 'DDR4';
  formFactor?: 'ATX' | 'mATX' | 'ITX';
  supportedFormFactors?: Array<'ATX' | 'mATX' | 'ITX'>;
  tdpWatts?: number;
  recommendedPsuWatts?: number;
  psuWatts?: number;
  gpuLengthMm?: number;
  maxGpuLengthMm?: number;
  interface?: 'PCIe 5.0' | 'PCIe 4.0' | 'M.2 NVMe Gen4' | 'M.2 NVMe Gen5';
}

export type AccountTabId = 'settings' | 'orders' | 'addresses';

export interface CatalogItem {
  itemCode: string;
  nameEn: string;
  nameAr: string;
  brand: string;
  category: Exclude<CategoryId, 'all'>;
  itemGroup?: string;
  shortDescEn: string;
  shortDescAr: string;
  priceUsd: number;
  priceLyd: number;
  originalPriceUsd?: number;
  originalPriceLyd?: number;
  onSale?: boolean;
  stockQty: number;
  warehouseLabelEn: string;
  warehouseLabelAr: string;
  warrantyEn: string;
  warrantyAr: string;
  image: string;
  featured: boolean;
  releaseYear: number;
  specs: ItemSpec[];
  compatibility: CompatibilityProfile;
  variants?: ItemVariant[];
}

export interface CompatibilityFilterCriteria {
  referenceSku?: string | null;
  socket?: 'AM5' | 'LGA1700' | 'all';
  ramType?: 'DDR5' | 'DDR4' | 'all';
  formFactor?: 'ATX' | 'mATX' | 'ITX' | 'all';
  minPsuWatts?: number | null;
}

export interface CompatibilityEvaluation {
  compatible: boolean;
  matchedRules: boolean;
  reasonsEn: string[];
  reasonsAr: string[];
  conflictsEn: string[];
  conflictsAr: string[];
}

export interface CartItem {
  itemCode: string;
  variantId?: string;
  variantLabelEn?: string;
  variantLabelAr?: string;
  quantity: number;
}

export type PaymentMethodId = 'cod' | 'bank_transfer';
// Future deferred Libyan payment gateways (pending provider API contracts):
// export type DeferredGatewayId = 'sadad' | 'tadawul' | 'mobicash';

export type OrderStatus =
  | 'confirmed'
  | 'packing'
  | 'dispatched'
  | 'delivered'
  | 'cancelled';

export interface SavedAddress {
  id: string;
  labelEn: string;
  labelAr: string;
  city: string;
  district: string;
  street: string;
  phone: string;
  isDefault: boolean;
}

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  authProvider: 'password' | 'google';
  createdAt: string;
}

export interface CustomerProfile {
  fullName: string;
  email: string;
  phone: string;
  addresses: SavedAddress[];
  savedSkus: string[];
}

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  authProvider: 'password' | 'google';
  createdAt: string;
}

export interface OrderLineItem {
  itemCode: string;
  nameEn: string;
  nameAr: string;
  variantLabelEn?: string;
  variantLabelAr?: string;
  quantity: number;
  unitPriceUsd: number;
  unitPriceLyd: number;
  image: string;
}

export interface OrderRecord {
  orderId: string;
  createdAt: string;
  status: OrderStatus;
  currency: Currency;
  subtotalUsd: number;
  subtotalLyd: number;
  shippingUsd: number;
  shippingLyd: number;
  totalUsd: number;
  totalLyd: number;
  paymentMethod: PaymentMethodId;
  paymentNote?: string;
  shippingAddress: {
    fullName: string;
    phone: string;
    email: string;
    city: string;
    district: string;
    street: string;
    notes?: string;
  };
  items: OrderLineItem[];
  sourceMode: 'erpnext' | 'fallback';
}

export interface OrderSubmissionPayload {
  currency: Currency;
  paymentMethod: PaymentMethodId;
  shippingAddress: {
    fullName: string;
    phone: string;
    email: string;
    city: string;
    district: string;
    street: string;
    notes?: string;
  };
  items: Array<{
    itemCode: string;
    variantId?: string;
    quantity: number;
  }>;
}

export interface SlideshowSlide {
  id: string;
  heading: string;
  description: string;
  image: string;
  url?: string;
  tag?: 'news' | 'ad' | 'sale';
}
