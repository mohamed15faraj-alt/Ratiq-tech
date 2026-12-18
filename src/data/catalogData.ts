import type { CatalogItem, OrderRecord } from '../types/store';

export const HERO_IMAGE =
  '/src/assets/images/hero_hardware_workstation_1795817877344.jpg';

export const FALLBACK_LYD_RATE = 4.85;

// Cleared for live ERPNext connection — populated exclusively via /api/store/catalog
export const SAMPLE_CATALOG: CatalogItem[] = [];

// Cleared for live ERPNext connection — populated exclusively via /api/store/orders
export const INITIAL_SAMPLE_ORDERS: OrderRecord[] = [];

export const LIBYAN_CITIES: Array<{
  id: string;
  nameEn: string;
  nameAr: string;
  shippingLyd: number;
  shippingUsd: number;
  etaEn: string;
  etaAr: string;
}> = [
  {
    id: 'Tripoli',
    nameEn: 'Tripoli',
    nameAr: 'طرابلس',
    shippingLyd: 0,
    shippingUsd: 0,
    etaEn: '',
    etaAr: '',
  },
  {
    id: 'Benghazi',
    nameEn: 'Benghazi',
    nameAr: 'بنغازي',
    shippingLyd: 0,
    shippingUsd: 0,
    etaEn: '',
    etaAr: '',
  },
  {
    id: 'Misrata',
    nameEn: 'Misrata',
    nameAr: 'مصراتة',
    shippingLyd: 0,
    shippingUsd: 0,
    etaEn: '',
    etaAr: '',
  },
  {
    id: 'Zawiya',
    nameEn: 'Zawiya',
    nameAr: 'الزاوية',
    shippingLyd: 0,
    shippingUsd: 0,
    etaEn: '',
    etaAr: '',
  },
  {
    id: 'Zliten',
    nameEn: 'Zliten',
    nameAr: 'زليتن',
    shippingLyd: 0,
    shippingUsd: 0,
    etaEn: '',
    etaAr: '',
  },
  {
    id: 'Sabha',
    nameEn: 'Sabha',
    nameAr: 'سبها',
    shippingLyd: 0,
    shippingUsd: 0,
    etaEn: '',
    etaAr: '',
  },
  {
    id: 'Al Bayda',
    nameEn: 'Al Bayda',
    nameAr: 'البيضاء',
    shippingLyd: 0,
    shippingUsd: 0,
    etaEn: '',
    etaAr: '',
  },
];
