import { useState } from 'react';
import {
  Clock,
  Facebook,
  Instagram,
  Linkedin,
  Mail,
  MessageCircle,
  Phone,
  Share2,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { BrandMark } from './BrandMark';

type PolicyKey = 'privacy' | 'warranty' | 'terms' | 'currency';

const POLICIES: Record<
  PolicyKey,
  { titleEn: string; titleAr: string; bodyEn: string; bodyAr: string }
> = {
  privacy: {
    titleEn: 'Privacy Policy',
    titleAr: 'سياسة الخصوصية',
    bodyEn:
      'Ratiq collects only essential order and delivery information (name, Libyan mobile number, email, and shipping address) to fulfill your hardware orders and local warranty claims. All ERP communication is isolated through our hardened middleware server and never sold to third parties.',
    bodyAr:
      'تجمع رتق فقط البيانات الأساسية اللازمة لإتمام الطلب والتوصيل والضمان المحلي (الاسم، رقم الهاتف، البريد الإلكتروني، وعنوان التوصيل). تتم جميع عمليات الربط عبر خادم وسيط معزول ولا تُشارك بياناتك مع أي طرف ثالث.',
  },
  warranty: {
    titleEn: 'Return & Local Warranty Policy',
    titleAr: 'سياسة الاسترجاع والضمان المحلي',
    bodyEn:
      'All computing systems, printers, scanners, UPS units, and original consumables carry official manufacturer or local Ratiq replacement warranty as specified per SKU. Sealed unopened returns are accepted within 7 days of delivery with the original ERPNext Sales Order receipt.',
    bodyAr:
      'جميع أجهزة الحاسوب والطابعات والماسحات الضوئية وأجهزة UPS والأحبار الأصلية مشمولة بضمان المصنع أو ضمان الاستبدال المحلي الموضح لكل منتج. يُقبل الاسترجاع للمنتجات المختومة غير المفتوحة خلال 7 أيام من الاستلام مع إيصال الطلب.',
  },
  terms: {
    titleEn: 'Terms of Service',
    titleAr: 'الشروط والأحكام',
    bodyEn:
      'Orders are confirmed upon stock verification at our Tripoli Main Warehouse. Corporate and enterprise procurement orders may request formal VAT/commercial invoices prior to dispatch.',
    bodyAr:
      'تُعتمد الطلبات بعد التحقق من توفر المخزون في مستودع طرابلس الرئيسي. يمكن للشركات والمؤسسات طلب فاتورة تجارية رسمية قبل الشحن.',
  },
  currency: {
    titleEn: 'Currency & Pricing Disclaimer',
    titleAr: 'سياسة التسعير وسوق الصرف',
    bodyEn:
      'Product prices in LYD and USD are updated dynamically in accordance with currency exchange market fluctuations. The authoritative total is locked at the moment your Sales Order is confirmed.',
    bodyAr:
      'تُحدَّث أسعار المنتجات بالدينار الليبي والدولار الأمريكي وفقاً لتغيرات سوق صرف العملات. يُثبَّت السعر النهائي للطلب فور تأكيد أمر البيع.',
  },
};

export function Footer() {
  const { lang, navigate } = useStore();
  const [activePolicy, setActivePolicy] = useState<PolicyKey | null>(null);

  const socialLinks = [
    { label: 'Facebook', icon: Facebook, href: '#facebook' },
    { label: 'Instagram', icon: Instagram, href: '#instagram' },
    { label: 'LinkedIn', icon: Linkedin, href: '#linkedin' },
    { label: 'WhatsApp', icon: MessageCircle, href: '#whatsapp' },
    { label: 'X', icon: Share2, href: '#x' },
  ];

  return (
    <>
      <footer className="mt-16 border-t border-hairline bg-surface">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8 lg:gap-6">
          {/* Column 1: Logo + Social Links directly underneath */}
          <div className="lg:col-span-3 space-y-3">
            <BrandMark variant="horizontal" size="md" />
            <p className="text-xs leading-relaxed text-ink-secondary">
              {lang === 'ar'
                ? 'متجر رتق لأجهزة الحاسوب والطابعات والماسحات الضوئية والأحبار الأصلية وأجهزة UPS والمعدات المكتبية.'
                : 'Ratiq supplies brand-named laptops, desktops, enterprise printers, scanners, shredders, genuine inks, UPS systems, and office hardware.'}
            </p>
            <div className="pt-1">
              <div className="text-[11px] font-semibold text-ink-secondary/80 mb-2">
                {lang === 'ar' ? 'تابعنا' : 'Follow Us'}
              </div>
              <div className="flex items-center gap-2">
                {socialLinks.map(({ label, icon: Icon, href }) => (
                  <a
                    key={label}
                    href={href}
                    onClick={(e) => e.preventDefault()}
                    aria-label={label}
                    className="w-8 h-8 rounded-md border border-hairline flex items-center justify-center text-ink-secondary hover:border-accent hover:text-accent-text transition-colors"
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </a>
                ))}
              </div>
            </div>
          </div>

          {/* Column 2: Customer Service */}
          <div className="lg:col-span-2 space-y-3">
            <h3 className="text-xs font-bold text-ink-primary">
              {lang === 'ar' ? 'خدمة العملاء' : 'Customer Service'}
            </h3>
            <ul className="space-y-2 text-xs text-ink-secondary">
              <li>
                <button
                  type="button"
                  onClick={() => navigate('account', { accountTab: 'orders' })}
                  className="hover:text-accent-text transition-colors cursor-pointer"
                >
                  {lang === 'ar' ? 'تتبع وسجل الطلبات' : 'Order Tracking & History'}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('account', { accountTab: 'addresses' })}
                  className="hover:text-accent-text transition-colors cursor-pointer"
                >
                  {lang === 'ar' ? 'مناطق وعناوين التوصيل' : 'Libya Delivery Addresses'}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('catalog')}
                  className="hover:text-accent-text transition-colors cursor-pointer"
                >
                  {lang === 'ar' ? 'دليل التوافق والأحبار' : 'Hardware & Ink Compatibility'}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setActivePolicy('warranty')}
                  className="hover:text-accent-text transition-colors cursor-pointer"
                >
                  {lang === 'ar' ? 'طلبات الضمان والصيانة' : 'Warranty & Support'}
                </button>
              </li>
            </ul>
          </div>

          {/* Column 3: Call Us */}
          <div className="lg:col-span-3 space-y-3">
            <h3 className="text-xs font-bold text-ink-primary">
              {lang === 'ar' ? 'اتصل بنا' : 'Call Us'}
            </h3>
            <ul className="space-y-2.5 text-xs text-ink-secondary">
              <li className="flex items-center gap-2 font-mono-tech">
                <Phone className="w-3.5 h-3.5 text-ink-secondary/70 shrink-0" />
                <span dir="ltr">+218 91-084-8873</span>
                <span className="text-ink-secondary/75">
                  ({lang === 'ar' ? 'المبيعات' : 'Sales'})
                </span>
              </li>
              <li className="flex items-center gap-2 font-mono-tech">
                <Phone className="w-3.5 h-3.5 text-ink-secondary/70 shrink-0" />
                <span dir="ltr">+218 91-586-0309</span>
                <span className="text-ink-secondary/75">
                  ({lang === 'ar' ? 'توريد الشركات' : 'Corporate Desk'})
                </span>
              </li>
              <li className="flex items-center gap-2 font-mono-tech">
                <Mail className="w-3.5 h-3.5 text-ink-secondary/70 shrink-0" />
                <span>sales@ratiq.ly</span>
              </li>
              <li className="flex items-center gap-2">
                <Clock className="w-3.5 h-3.5 text-ink-secondary/70 shrink-0" />
                <span>
                  {lang === 'ar'
                    ? 'السبت – الخميس · 09:00 ص – 09:00 م'
                    : 'Sat – Thu · 09:00 AM – 09:00 PM'}
                </span>
              </li>
            </ul>
          </div>

          {/* Column 4: About Us */}
          <div className="lg:col-span-2 space-y-3">
            <h3 className="text-xs font-bold text-ink-primary">
              {lang === 'ar' ? 'من نحن' : 'About Us'}
            </h3>
            <ul className="space-y-2 text-xs text-ink-secondary">
              <li>
                <button
                  type="button"
                  onClick={() => navigate('home')}
                  className="hover:text-accent-text transition-colors cursor-pointer"
                >
                  {lang === 'ar' ? 'عن متجر رتق' : 'About Ratiq'}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('catalog')}
                  className="hover:text-accent-text transition-colors cursor-pointer"
                >
                  {lang === 'ar' ? 'توريد الشركات والمكاتب' : 'Enterprise & Office Supply'}
                </button>
              </li>
              <li className="text-ink-secondary/80">
                {lang === 'ar'
                  ? 'الشحن المباشر من مستودع طرابلس الرئيسي'
                  : 'Tripoli Main Warehouse Dispatch'}
              </li>
            </ul>
          </div>

          {/* Column 5: Policies */}
          <div className="lg:col-span-2 space-y-3">
            <h3 className="text-xs font-bold text-ink-primary">
              {lang === 'ar' ? 'السياسات' : 'Policies'}
            </h3>
            <ul className="space-y-2 text-xs text-ink-secondary">
              {(
                [
                  { id: 'privacy', en: 'Privacy Policy', ar: 'سياسة الخصوصية' },
                  { id: 'warranty', en: 'Return & Warranty', ar: 'الاسترجاع والضمان' },
                  { id: 'terms', en: 'Terms of Service', ar: 'الشروط والأحكام' },
                  { id: 'currency', en: 'Currency Pricing Policy', ar: 'سياسة أسعار الصرف' },
                ] as const
              ).map((pol) => (
                <li key={pol.id}>
                  <button
                    type="button"
                    onClick={() => setActivePolicy(pol.id)}
                    className="hover:text-accent-text transition-colors cursor-pointer"
                  >
                    {lang === 'ar' ? pol.ar : pol.en}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Very Bottom Copyright & Disclaimer Row */}
        <div className="border-t border-hairline bg-subtle">
          <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-ink-secondary">
            <p>
              {lang === 'ar'
                ? '© 2026 رتق (Ratiq). جميع الحقوق محفوظة.'
                : '© 2026 Ratiq (رتق). All rights reserved.'}
            </p>
            <p>
              {lang === 'ar'
                ? 'الأسعار قابلة للتحديث وفقاً لتغيرات سوق صرف العملات.'
                : 'Prices are subject to adjustment in accordance with currency exchange market fluctuations.'}
            </p>
          </div>
        </div>
      </footer>

      {/* Policy Detail Modal */}
      {activePolicy && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#1B2632]/65 dark:bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setActivePolicy(null)}
        >
          <div
            className="w-full max-w-lg bg-surface border border-hairline rounded-lg p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 border-b border-hairline pb-3">
              <h3 className="text-base font-bold text-ink-primary">
                {lang === 'ar'
                  ? POLICIES[activePolicy].titleAr
                  : POLICIES[activePolicy].titleEn}
              </h3>
              <button
                type="button"
                onClick={() => setActivePolicy(null)}
                aria-label="Close"
                className="p-1.5 rounded text-ink-secondary hover:bg-subtle cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm leading-relaxed text-ink-secondary">
              {lang === 'ar'
                ? POLICIES[activePolicy].bodyAr
                : POLICIES[activePolicy].bodyEn}
            </p>
            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setActivePolicy(null)}
                className="h-9 px-4 rounded-md bg-ink-primary text-canvas text-xs font-semibold hover:opacity-90 cursor-pointer"
              >
                {lang === 'ar' ? 'إغلاق' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
