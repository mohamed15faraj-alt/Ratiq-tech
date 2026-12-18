import type { PaymentMethodId } from '../types/store';

export interface PaymentMethodConfig {
  id: PaymentMethodId;
  active: true;
  titleEn: string;
  titleAr: string;
  descEn: string;
  descAr: string;
}

export interface DeferredGatewayStub {
  id: 'sadad' | 'tadawul' | 'mobicash';
  active: false;
  nameEn: string;
  nameAr: string;
  noteEn: string;
  noteAr: string;
}

export const ACTIVE_PAYMENT_METHODS: PaymentMethodConfig[] = [
  {
    id: 'cod',
    active: true,
    titleEn: 'Cash on Delivery (Libya)',
    titleAr: 'الدفع عند الاستلام (داخل ليبيا)',
    descEn: 'Inspect sealed hardware upon courier delivery and settle in cash.',
    descAr: 'افحص القطع المختومة عند استلامها من المندوب وادفع نقداً.',
  },
  {
    id: 'bank_transfer',
    active: true,
    titleEn: 'Bank Transfer / Order Reservation',
    titleAr: 'تحويل مصرفي / حجز طلب',
    descEn:
      'Reserve stock for 24 hours and complete direct bank transfer with Ratiq sales desk.',
    descAr:
      'احجز القطع من المخزون لمدة 24 ساعة وأتمم التحويل المصرفي عبر مكتب المبيعات.',
  },
];

/**
 * Deferred Libyan electronic payment gateway adapters.
 * Kept isolated and inactive until merchant API contracts and webhook keys
 * are signed with Sadad (Al-Madar), Tadawul, and MobiCash (Wahda Bank).
 */
export const DEFERRED_GATEWAY_ADAPTERS: DeferredGatewayStub[] = [
  {
    id: 'sadad',
    active: false,
    nameEn: 'Sadad',
    nameAr: 'سداد',
    noteEn: 'Pending merchant API contract',
    noteAr: 'بانتظار اعتماد عقد الربط البرمجي',
  },
  {
    id: 'tadawul',
    active: false,
    nameEn: 'Tadawul',
    nameAr: 'تداول',
    noteEn: 'Pending merchant API contract',
    noteAr: 'بانتظار اعتماد عقد الربط البرمجي',
  },
  {
    id: 'mobicash',
    active: false,
    nameEn: 'MobiCash',
    nameAr: 'موبي كاش',
    noteEn: 'Pending merchant API contract',
    noteAr: 'بانتظار اعتماد عقد الربط البرمجي',
  },
];
