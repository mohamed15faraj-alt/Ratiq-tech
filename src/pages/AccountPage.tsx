import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  LogIn,
  LogOut,
  MapPin,
  Plus,
  RotateCcw,
  Settings,
  Trash2,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { LIBYAN_CITIES } from '../data/catalogData';
import { formatMoney, formatShortDate } from '../lib/formatters';
import { ORDER_STATUS_LABELS, t } from '../lib/i18n';
import type { OrderStatus } from '../types/store';

type OrderFilterTab = 'all' | 'active' | 'completed' | 'cancelled';

const PROGRESS_STEPS: OrderStatus[] = [
  'confirmed',
  'packing',
  'dispatched',
  'delivered',
];

export function AccountPage() {
  const {
    lang,
    toggleLang,
    currency,
    setCurrency,
    theme,
    toggleTheme,
    accountTab,
    setAccountTab,
    profile,
    updateProfile,
    addAddress,
    deleteAddress,
    setDefaultAddress,
    orders,
    reorderFromOrder,
    authUser,
    openAuthScreen,
    logout,
  } = useStore();

  // Profile form state
  const [fullName, setFullName] = useState(profile.fullName);
  const [email, setEmail] = useState(profile.email);
  const [phone, setPhone] = useState(profile.phone);

  // Add address form state
  const [addrLabel, setAddrLabel] = useState('');
  const [addrCity, setAddrCity] = useState('Tripoli');
  const [addrDistrict, setAddrDistrict] = useState('');
  const [addrStreet, setAddrStreet] = useState('');
  const [addrPhone, setAddrPhone] = useState(profile.phone);

  useEffect(() => {
    setFullName(profile.fullName);
    setEmail(profile.email);
    setPhone(profile.phone);
    setAddrPhone((prev) => prev || profile.phone);
  }, [profile.fullName, profile.email, profile.phone]);

  // Order History state (lives cleanly inside Account Settings — hidden from header)
  const [orderFilter, setOrderFilter] = useState<OrderFilterTab>('all');
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(
    orders[0]?.orderId || null
  );

  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      if (orderFilter === 'all') return true;
      if (orderFilter === 'active') {
        return ['confirmed', 'packing', 'dispatched'].includes(order.status);
      }
      if (orderFilter === 'completed') return order.status === 'delivered';
      return order.status === 'cancelled';
    });
  }, [orders, orderFilter]);

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    updateProfile({
      fullName: fullName.trim() || profile.fullName,
      email: email.trim(),
      phone: phone.trim(),
    });
  };

  const handleAddAddress = (e: React.FormEvent) => {
    e.preventDefault();
    if (!addrStreet.trim()) return;
    addAddress({
      labelEn: addrLabel.trim() || `${addrCity} Address`,
      labelAr: addrLabel.trim() || `عنوان ${addrCity}`,
      city: addrCity,
      district: addrDistrict.trim(),
      street: addrStreet.trim(),
      phone: addrPhone.trim() || profile.phone,
      isDefault: profile.addresses.length === 0,
    });
    setAddrLabel('');
    setAddrDistrict('');
    setAddrStreet('');
  };

  return (
    <main className="max-w-[1360px] mx-auto px-4 sm:px-6 pt-8 space-y-6">
      <div className="border-b border-hairline pb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink-primary">
            {lang === 'ar' ? 'إعدادات الحساب والطلبات' : 'Account Settings'}
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            {lang === 'ar'
              ? 'إدارة بياناتك الشخصية وسجل طلباتك وعناوين التوصيل في مكان واحد.'
              : 'Manage your profile, access your Order History, and update Libyan shipping addresses.'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          {authUser ? (
            <button
              type="button"
              onClick={() => {
                void logout();
              }}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-md border border-hairline bg-surface hover:border-red-500/50 hover:text-red-600 dark:hover:text-red-400 text-xs font-semibold text-ink-primary transition-colors whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{lang === 'ar' ? 'تسجيل الخروج' : 'Sign Out'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={openAuthScreen}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-md bg-accent hover:bg-accent-hover text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>
                {lang === 'ar'
                  ? 'تسجيل الدخول / إنشاء حساب'
                  : 'Sign In / Create Account'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Account Tabs: Settings & Profile | Saved Addresses (Order History opens exclusively via Open Order History button) */}
      <div
        role="tablist"
        className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-subtle border border-hairline"
      >
        {(
          [
            {
              id: 'settings',
              label: lang === 'ar' ? 'الإعدادات والبيانات' : 'Settings & Profile',
              icon: Settings,
            },
            {
              id: 'addresses',
              label: `${t(lang, 'accountTabAddresses')} (${profile.addresses.length})`,
              icon: MapPin,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active =
            accountTab === tab.id ||
            (tab.id === 'settings' && accountTab === 'orders');
          return (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => setAccountTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-surface text-ink-primary shadow-xs'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Settings & Profile (includes instant shortcut to Order History) */}
      {accountTab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveProfile}
            className="lg:col-span-7 bg-surface border border-hairline rounded-lg p-6 space-y-4"
          >
            <h2 className="text-sm font-bold text-ink-primary border-b border-hairline pb-3">
              {t(lang, 'accountTabProfile')}
            </h2>

            <div>
              <label className="block text-xs font-semibold text-ink-primary mb-1.5">
                {t(lang, 'fieldFullName')}
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={lang === 'ar' ? 'الاسم الكامل' : 'Full name'}
                className="w-full h-10 px-3 rounded-md bg-subtle border border-hairline text-sm text-ink-primary placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-ink-primary mb-1.5">
                  {t(lang, 'fieldEmail')}
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full h-10 px-3 rounded-md bg-subtle border border-hairline text-sm text-ink-primary placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink-primary mb-1.5">
                  {t(lang, 'fieldPhone')}
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="09X-XXX-XXXX"
                  className="w-full h-10 px-3 rounded-md bg-subtle border border-hairline text-sm font-mono-tech text-ink-primary placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent"
                />
              </div>
            </div>

            <button
              type="submit"
              className="h-10 px-5 rounded-md bg-accent hover:bg-accent-hover text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              {t(lang, 'saveChanges')}
            </button>
          </form>

          {/* Right Column: Quick Orders Access + Display Defaults */}
          <div className="lg:col-span-5 space-y-5">
            {/* Easy-to-reach Order History Shortcut Card inside Settings */}
            <div className="bg-surface border border-hairline rounded-lg p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-ink-primary">
                  {lang === 'ar' ? 'سجل الطلبات والشحن' : 'Order History & Tracking'}
                </h2>
                <span className="font-mono-tech text-xs font-semibold text-ink-secondary">
                  {orders.length} {lang === 'ar' ? 'طلبات' : 'orders'}
                </span>
              </div>
              <p className="text-xs text-ink-secondary">
                {lang === 'ar'
                  ? 'اعرض جميع طلباتك السابقة وتتبع حالة الشحن وأعد الطلب بضغطة واحدة.'
                  : 'Inspect past ERPNext orders, check shipment stages, or reorder previous hardware in one click.'}
              </p>
              <button
                type="button"
                onClick={() => setAccountTab('orders')}
                className="w-full h-10 rounded-md bg-ink-primary text-canvas text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
              >
                {lang === 'ar' ? 'فتح سجل الطلبات' : 'Open Order History'}
              </button>
            </div>

            <div className="bg-surface border border-hairline rounded-lg p-6 space-y-5">
              <h2 className="text-sm font-bold text-ink-primary border-b border-hairline pb-3">
                {lang === 'ar'
                  ? 'تفضيلات العرض والعملة'
                  : 'Display & Currency Defaults'}
              </h2>

              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-ink-primary">
                  {lang === 'ar' ? 'اللغة' : 'Language'}
                </span>
                <button
                  type="button"
                  onClick={toggleLang}
                  className="h-8 px-3 rounded border border-hairline font-semibold text-ink-primary hover:bg-subtle transition-colors cursor-pointer"
                >
                  {lang === 'ar' ? 'العربية → English' : 'English → العربية'}
                </button>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-ink-primary">
                  {lang === 'ar' ? 'العملة' : 'Currency'}
                </span>
                <div className="inline-flex rounded border border-hairline bg-subtle p-0.5">
                  {(['LYD', 'USD'] as const).map((curr) => (
                    <button
                      key={curr}
                      type="button"
                      onClick={() => setCurrency(curr)}
                      className={`px-3 py-1 font-mono-tech font-semibold rounded-[3px] cursor-pointer ${
                        currency === curr
                          ? 'bg-accent text-white'
                          : 'text-ink-secondary hover:text-ink-primary'
                      }`}
                    >
                      {curr}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-ink-primary">
                  {lang === 'ar' ? 'المظهر' : 'Theme'}
                </span>
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="h-8 px-3 rounded border border-hairline font-semibold text-ink-primary hover:bg-subtle transition-colors cursor-pointer"
                >
                  {theme === 'dark' ? t(lang, 'prefDark') : t(lang, 'prefLight')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Order History View (Opened exclusively via Open Order History inside Settings & Profile) */}
      {accountTab === 'orders' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setAccountTab('settings')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-primary hover:text-accent-text transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />
              <span>
                {lang === 'ar'
                  ? 'العودة إلى الإعدادات والبيانات'
                  : 'Back to Settings & Profile'}
              </span>
            </button>

            <div
              role="tablist"
              className="inline-flex items-center gap-1 p-1 rounded-lg bg-surface border border-hairline"
            >
              {(
                [
                  { id: 'all', label: t(lang, 'ordersTabAll') },
                  { id: 'active', label: t(lang, 'ordersTabActive') },
                  { id: 'completed', label: t(lang, 'ordersTabCompleted') },
                  { id: 'cancelled', label: t(lang, 'ordersTabCancelled') },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={orderFilter === tab.id}
                  onClick={() => setOrderFilter(tab.id)}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    orderFilter === tab.id
                      ? 'bg-ink-primary text-canvas'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredOrders.length === 0 ? (
            <div className="bg-surface border border-hairline rounded-lg p-12 text-center text-sm text-ink-secondary">
              {t(lang, 'ordersEmpty')}
            </div>
          ) : (
            <div className="space-y-4">
              {filteredOrders.map((order) => {
                const isExpanded = expandedOrderId === order.orderId;
                const statusText = ORDER_STATUS_LABELS[order.status][lang];
                const stepIndex = PROGRESS_STEPS.indexOf(order.status);

                const statusColor =
                  order.status === 'delivered'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : order.status === 'cancelled'
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-accent-text';

                return (
                  <article
                    key={order.orderId}
                    className="bg-surface border border-hairline rounded-lg overflow-hidden"
                  >
                    <div className="p-5 flex flex-wrap items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono-tech font-bold text-sm text-ink-primary">
                            {order.orderId}
                          </span>
                          <span aria-hidden="true" className="text-hairline">
                            ·
                          </span>
                          <span className={`font-semibold ${statusColor}`}>
                            {statusText}
                          </span>
                          <span aria-hidden="true" className="text-hairline">
                            ·
                          </span>
                          <span className="text-ink-secondary">
                            {formatShortDate(order.createdAt, lang)}
                          </span>
                        </div>
                        <div className="text-xs text-ink-secondary">
                          {order.shippingAddress.city} · {order.items.length}{' '}
                          {t(lang, 'resultsCount')} ·{' '}
                          {order.paymentMethod === 'cod'
                            ? t(lang, 'paymentCodTitle')
                            : t(lang, 'paymentBankTitle')}
                        </div>
                      </div>

                      <div className="flex items-center gap-4">
                        <div className="font-mono-tech text-base font-bold text-ink-primary tabular-nums">
                          {formatMoney(
                            order.totalUsd,
                            order.totalLyd,
                            currency,
                            lang
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedOrderId(isExpanded ? null : order.orderId)
                          }
                          className="inline-flex items-center gap-1 h-9 px-3 rounded-md border border-hairline text-xs font-semibold text-ink-primary hover:bg-subtle cursor-pointer whitespace-nowrap"
                        >
                          <span>
                            {isExpanded
                              ? t(lang, 'orderHideDetails')
                              : t(lang, 'orderDetails')}
                          </span>
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="px-5 pb-5 pt-4 border-t border-hairline bg-subtle space-y-5">
                        {order.status !== 'cancelled' && (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            {PROGRESS_STEPS.map((step, idx) => {
                              const completed = idx <= stepIndex;
                              return (
                                <div
                                  key={step}
                                  className={`p-2.5 rounded border text-xs ${
                                    completed
                                      ? 'border-accent/50 bg-surface text-ink-primary font-semibold'
                                      : 'border-hairline text-ink-secondary/65'
                                  }`}
                                >
                                  <span className="font-mono-tech me-1.5">
                                    0{idx + 1}.
                                  </span>
                                  {ORDER_STATUS_LABELS[step][lang]}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        <div className="bg-surface border border-hairline rounded-md divide-y divide-hairline">
                          {order.items.map((item) => (
                            <div
                              key={`${item.itemCode}-${item.variantLabelEn || 'base'}`}
                              className="p-3.5 flex items-center justify-between gap-4 text-xs"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <img
                                  src={item.image}
                                  alt={lang === 'ar' ? item.nameAr : item.nameEn}
                                  referrerPolicy="no-referrer"
                                  className="w-12 h-9 object-cover rounded border border-hairline shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="font-semibold text-ink-primary truncate">
                                    {lang === 'ar' ? item.nameAr : item.nameEn}
                                  </div>
                                  <div className="font-mono-tech text-ink-secondary">
                                    {item.itemCode} × {item.quantity}
                                  </div>
                                </div>
                              </div>
                              <div className="font-mono-tech font-semibold text-ink-primary tabular-nums shrink-0">
                                {formatMoney(
                                  item.unitPriceUsd * item.quantity,
                                  item.unitPriceLyd * item.quantity,
                                  currency,
                                  lang
                                )}
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                          <div className="text-ink-secondary">
                            {order.shippingAddress.fullName} ·{' '}
                            {order.shippingAddress.phone} ·{' '}
                            {order.shippingAddress.city},{' '}
                            {order.shippingAddress.street}
                          </div>
                          <button
                            type="button"
                            onClick={() => reorderFromOrder(order)}
                            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-md bg-ink-primary text-canvas font-semibold hover:opacity-90 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{t(lang, 'orderReorder')}</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Saved Libyan Addresses */}
      {accountTab === 'addresses' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-3">
            {profile.addresses.length === 0 ? (
              <div className="p-10 rounded-lg bg-surface border border-hairline text-center text-xs text-ink-secondary">
                {lang === 'ar'
                  ? 'لا توجد عناوين محفوظة بعد. يمكنك إضافة عنوان توصيل جديد من النموذج.'
                  : 'No saved addresses yet. Add a delivery address using the form.'}
              </div>
            ) : (
              profile.addresses.map((addr) => (
                <div
                  key={addr.id}
                  className="p-5 rounded-lg bg-surface border border-hairline flex items-start justify-between gap-4"
                >
                  <div className="space-y-1 text-xs">
                    <div className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 text-ink-secondary" />
                      <span className="font-bold text-sm text-ink-primary">
                        {lang === 'ar' ? addr.labelAr : addr.labelEn}
                      </span>
                      {addr.isDefault && (
                        <span className="text-accent-text font-semibold">
                          · {t(lang, 'defaultLabel')}
                        </span>
                      )}
                    </div>
                    <div className="text-ink-secondary">
                      {addr.city}
                      {addr.district ? `, ${addr.district}` : ''} — {addr.street}
                    </div>
                    <div className="font-mono-tech text-ink-secondary">
                      {addr.phone}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!addr.isDefault && (
                      <button
                        type="button"
                        onClick={() => setDefaultAddress(addr.id)}
                        className="text-xs font-semibold text-accent-text hover:underline cursor-pointer"
                      >
                        {t(lang, 'setDefault')}
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={t(lang, 'deleteLabel')}
                      onClick={() => deleteAddress(addr.id)}
                      className="p-1.5 text-ink-secondary/70 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={handleAddAddress}
            className="lg:col-span-5 bg-surface border border-hairline rounded-lg p-6 space-y-4"
          >
            <h2 className="text-sm font-bold text-ink-primary border-b border-hairline pb-3">
              {t(lang, 'addAddress')}
            </h2>

            <div>
              <label className="block text-xs font-semibold text-ink-primary mb-1">
                {lang === 'ar' ? 'اسم العنوان' : 'Address Label'}
              </label>
              <input
                type="text"
                value={addrLabel}
                onChange={(e) => setAddrLabel(e.target.value)}
                placeholder={lang === 'ar' ? 'مثال: المكتب' : 'e.g. Office'}
                className="w-full h-9 px-3 rounded-md bg-subtle border border-hairline text-xs text-ink-primary placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-ink-primary mb-1">
                  {t(lang, 'fieldCity')}
                </label>
                <select
                  value={addrCity}
                  onChange={(e) => setAddrCity(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-md bg-subtle border border-hairline text-xs text-ink-primary focus:outline-none focus:border-accent"
                >
                  {LIBYAN_CITIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {lang === 'ar' ? c.nameAr : c.nameEn}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink-primary mb-1">
                  {t(lang, 'fieldDistrict')}
                </label>
                <input
                  type="text"
                  value={addrDistrict}
                  onChange={(e) => setAddrDistrict(e.target.value)}
                  className="w-full h-9 px-3 rounded-md bg-subtle border border-hairline text-xs text-ink-primary focus:outline-none focus:border-accent"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-primary mb-1">
                {t(lang, 'fieldStreet')} *
              </label>
              <input
                type="text"
                required
                value={addrStreet}
                onChange={(e) => setAddrStreet(e.target.value)}
                className="w-full h-9 px-3 rounded-md bg-subtle border border-hairline text-xs text-ink-primary focus:outline-none focus:border-accent"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-primary mb-1">
                {t(lang, 'fieldPhone')}
              </label>
              <input
                type="tel"
                value={addrPhone}
                onChange={(e) => setAddrPhone(e.target.value)}
                className="w-full h-9 px-3 rounded-md bg-subtle border border-hairline text-xs font-mono-tech text-ink-primary focus:outline-none focus:border-accent"
              />
            </div>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 h-10 rounded-md bg-accent hover:bg-accent-hover text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t(lang, 'addAddress')}</span>
            </button>
          </form>
        </div>
      )}
    </main>
  );
}
