import { useState } from 'react';
import { CheckCircle2, Printer, ShieldAlert } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { LIBYAN_CITIES } from '../data/catalogData';
import { submitStoreOrder } from '../lib/erpAdapter';
import { formatMoney, formatShortDate } from '../lib/formatters';
import { t } from '../lib/i18n';
import {
  ACTIVE_PAYMENT_METHODS,
  DEFERRED_GATEWAY_ADAPTERS,
} from '../lib/paymentAdapters';
import type { OrderRecord, PaymentMethodId } from '../types/store';

export function CheckoutPage() {
  const {
    lang,
    currency,
    catalog,
    cart,
    cartSubtotalUsd,
    cartSubtotalLyd,
    profile,
    clearCart,
    addOrder,
    navigate,
  } = useStore();

  const defaultAddr =
    profile.addresses.find((a) => a.isDefault) || profile.addresses[0];

  const [fullName, setFullName] = useState(profile.fullName);
  const [phone, setPhone] = useState(defaultAddr?.phone || profile.phone);
  const [email, setEmail] = useState(profile.email);
  const [city, setCity] = useState(defaultAddr?.city || 'Tripoli');
  const [district, setDistrict] = useState(defaultAddr?.district || '');
  const [street, setStreet] = useState(defaultAddr?.street || '');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodId>('cod');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<OrderRecord | null>(null);

  const totalUsd = cartSubtotalUsd;
  const totalLyd = cartSubtotalLyd;

  const applySavedAddress = (addrId: string) => {
    const found = profile.addresses.find((a) => a.id === addrId);
    if (!found) return;
    setCity(found.city);
    setDistrict(found.district);
    setStreet(found.street);
    setPhone(found.phone);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!fullName.trim() || !phone.trim() || !street.trim()) {
      setErrorMsg(
        lang === 'ar'
          ? 'يرجى تعبئة الاسم الكامل ورقم الهاتف وعنوان الشارع.'
          : 'Please complete your full name, phone number, and street address.'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const order = await submitStoreOrder({
        currency,
        paymentMethod,
        shippingAddress: {
          fullName: fullName.trim(),
          phone: phone.trim(),
          email: email.trim(),
          city,
          district: district.trim(),
          street: street.trim(),
          notes: notes.trim() || undefined,
        },
        items: cart.map((c) => ({
          itemCode: c.itemCode,
          variantId: c.variantId,
          quantity: c.quantity,
        })),
      });

      addOrder(order);
      clearCart();
      setConfirmedOrder(order);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Step 3: Order Confirmed Receipt
  if (confirmedOrder) {
    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 pt-10">
        <div className="bg-surface border border-hairline rounded-lg p-6 sm:p-10 space-y-6">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <h1 className="text-2xl font-bold text-ink-primary">
                {t(lang, 'orderConfirmedTitle')}
              </h1>
              <p className="text-sm text-ink-secondary mt-1">
                {t(lang, 'orderConfirmedSubtitle')}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-4 border-y border-hairline text-xs">
            <div>
              <div className="text-ink-secondary mb-0.5">
                {t(lang, 'orderReference')}
              </div>
              <div className="font-mono-tech font-bold text-sm text-ink-primary">
                {confirmedOrder.orderId}
              </div>
            </div>
            <div>
              <div className="text-ink-secondary mb-0.5">
                {lang === 'ar' ? 'التاريخ' : 'Date'}
              </div>
              <div className="font-semibold text-ink-primary">
                {formatShortDate(confirmedOrder.createdAt, lang)}
              </div>
            </div>
            <div>
              <div className="text-ink-secondary mb-0.5">
                {t(lang, 'totalDue')}
              </div>
              <div className="font-mono-tech font-bold text-sm text-ink-primary tabular-nums">
                {formatMoney(
                  confirmedOrder.totalUsd,
                  confirmedOrder.totalLyd,
                  confirmedOrder.currency,
                  lang
                )}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            {confirmedOrder.items.map((line) => (
              <div
                key={`${line.itemCode}-${line.variantLabelEn || 'base'}`}
                className="flex items-center justify-between gap-4 text-xs py-2 border-b border-dashed border-hairline last:border-0"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-ink-primary">
                    {lang === 'ar' ? line.nameAr : line.nameEn}
                  </div>
                  <div className="font-mono-tech text-ink-secondary">
                    {line.itemCode} × {line.quantity}
                  </div>
                </div>
                <div className="font-mono-tech font-semibold text-ink-primary tabular-nums shrink-0">
                  {formatMoney(
                    line.unitPriceUsd * line.quantity,
                    line.unitPriceLyd * line.quantity,
                    confirmedOrder.currency,
                    lang
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate('orders')}
              className="h-10 px-4 rounded-md bg-accent hover:bg-accent-hover text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              {t(lang, 'viewOrderHistory')}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 h-10 px-4 rounded-md border border-hairline text-xs font-semibold text-ink-primary hover:bg-subtle transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{t(lang, 'printReceipt')}</span>
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (cart.length === 0) {
    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 pt-12 text-center space-y-4">
        <h1 className="text-2xl font-bold text-ink-primary">
          {t(lang, 'cartEmptyTitle')}
        </h1>
        <p className="text-sm text-ink-secondary">
          {t(lang, 'cartEmptyDesc')}
        </p>
        <button
          type="button"
          onClick={() => navigate('catalog')}
          className="h-10 px-5 rounded-md bg-accent hover:bg-accent-hover text-white text-sm font-semibold transition-colors cursor-pointer"
        >
          {t(lang, 'heroPrimaryCta')}
        </button>
      </main>
    );
  }

  return (
    <main className="max-w-[1360px] mx-auto px-4 sm:px-6 pt-8 space-y-6">
      <div className="border-b border-hairline pb-4">
        <h1 className="text-2xl sm:text-3xl font-bold text-ink-primary">
          {t(lang, 'checkoutTitle')}
        </h1>
        <p className="text-sm text-ink-secondary mt-1">
          {t(lang, 'checkoutSubtitle')}
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start"
      >
        {/* Left: Shipping & Payment Method */}
        <div className="lg:col-span-7 space-y-6">
          {/* Step 1: Delivery Address */}
          <section className="bg-surface border border-hairline rounded-lg p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-3">
              <h2 className="text-sm font-bold text-ink-primary">
                {t(lang, 'stepShipping')}
              </h2>
              {profile.addresses.length > 0 && (
                <select
                  aria-label={t(lang, 'useSavedAddress')}
                  defaultValue=""
                  onChange={(e) => applySavedAddress(e.target.value)}
                  className="h-8 px-2.5 rounded border border-hairline bg-subtle text-xs text-ink-primary"
                >
                  <option value="" disabled>
                    {t(lang, 'useSavedAddress')}
                  </option>
                  {profile.addresses.map((addr) => (
                    <option key={addr.id} value={addr.id}>
                      {lang === 'ar' ? addr.labelAr : addr.labelEn} — {addr.city}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-ink-primary mb-1.5">
                  {t(lang, 'fieldFullName')} *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full h-10 px-3 rounded-md bg-subtle border border-hairline text-sm text-ink-primary focus:outline-none focus:border-accent"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-primary mb-1.5">
                  {t(lang, 'fieldPhone')} *
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="09X-XXX-XXXX"
                  className="w-full h-10 px-3 rounded-md bg-subtle border border-hairline text-sm font-mono-tech text-ink-primary placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-primary mb-1.5">
                  {t(lang, 'fieldEmail')}
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full h-10 px-3 rounded-md bg-subtle border border-hairline text-sm text-ink-primary focus:outline-none focus:border-accent"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-primary mb-1.5">
                  {t(lang, 'fieldCity')} *
                </label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full h-10 px-3 rounded-md bg-subtle border border-hairline text-sm text-ink-primary focus:outline-none focus:border-accent"
                >
                  {LIBYAN_CITIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {lang === 'ar' ? c.nameAr : c.nameEn}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-primary mb-1.5">
                  {t(lang, 'fieldDistrict')}
                </label>
                <input
                  type="text"
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className="w-full h-10 px-3 rounded-md bg-subtle border border-hairline text-sm text-ink-primary focus:outline-none focus:border-accent"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-primary mb-1.5">
                  {t(lang, 'fieldStreet')} *
                </label>
                <input
                  type="text"
                  required
                  value={street}
                  onChange={(e) => setStreet(e.target.value)}
                  className="w-full h-10 px-3 rounded-md bg-subtle border border-hairline text-sm text-ink-primary focus:outline-none focus:border-accent"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-primary mb-1.5">
                {t(lang, 'fieldNotes')}
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full h-10 px-3 rounded-md bg-subtle border border-hairline text-sm text-ink-primary focus:outline-none focus:border-accent"
              />
            </div>
          </section>

          {/* Step 2: Active Payment Methods + Deferred Gateway Notice */}
          <section className="bg-surface border border-hairline rounded-lg p-6 space-y-4">
            <h2 className="text-sm font-bold text-ink-primary border-b border-hairline pb-3">
              {t(lang, 'stepPayment')}
            </h2>

            <div className="space-y-3">
              {ACTIVE_PAYMENT_METHODS.map((method) => {
                const selected = paymentMethod === method.id;
                return (
                  <label
                    key={method.id}
                    className={`flex items-start gap-3 p-4 rounded-md border cursor-pointer transition-colors ${
                      selected
                        ? 'border-accent bg-accent/10'
                        : 'border-hairline hover:border-ink-secondary'
                    }`}
                  >
                    <input
                      type="radio"
                      name="paymentMethod"
                      checked={selected}
                      onChange={() => setPaymentMethod(method.id)}
                      className="mt-1 accent-[var(--accent-primary)]"
                    />
                    <div>
                      <div className="text-sm font-semibold text-ink-primary">
                        {lang === 'ar' ? method.titleAr : method.titleEn}
                      </div>
                      <div className="text-xs text-ink-secondary mt-0.5">
                        {lang === 'ar' ? method.descAr : method.descEn}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>

            {/* Deferred Electronic Libyan Gateways Info */}
            <div className="pt-3 border-t border-hairline text-xs text-ink-secondary space-y-1.5">
              <p>{t(lang, 'paymentDeferredNote')}</p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono-tech text-[11px] text-ink-secondary/75">
                {DEFERRED_GATEWAY_ADAPTERS.map((gw, idx) => (
                  <span key={gw.id}>
                    {idx > 0 && '· '}
                    {lang === 'ar' ? gw.nameAr : gw.nameEn}
                  </span>
                ))}
              </div>
            </div>
          </section>
        </div>

        {/* Right: Sticky Order Summary */}
        <aside className="lg:col-span-5 lg:sticky lg:top-20 bg-surface border border-hairline rounded-lg p-6 space-y-5">
          <h2 className="text-sm font-bold text-ink-primary border-b border-hairline pb-3">
            {t(lang, 'orderSummary')}
          </h2>

          <ul className="divide-y divide-hairline text-xs">
            {cart.map((line) => {
              const product = catalog.find((p) => p.itemCode === line.itemCode);
              if (!product) return null;
              const variant = line.variantId
                ? product.variants?.find((v) => v.id === line.variantId)
                : undefined;
              const unitUsd = product.priceUsd + (variant?.priceDeltaUsd || 0);
              const unitLyd = product.priceLyd + (variant?.priceDeltaLyd || 0);

              return (
                <li
                  key={`${line.itemCode}-${line.variantId || 'base'}`}
                  className="py-3 first:pt-0 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-ink-primary">
                      {lang === 'ar' ? product.nameAr : product.nameEn}
                    </div>
                    <div className="font-mono-tech text-ink-secondary mt-0.5">
                      {product.itemCode} × {line.quantity}
                    </div>
                  </div>
                  <div className="font-mono-tech font-semibold text-ink-primary tabular-nums shrink-0">
                    {formatMoney(
                      unitUsd * line.quantity,
                      unitLyd * line.quantity,
                      currency,
                      lang
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="pt-4 border-t border-hairline space-y-2 text-xs">
            <div className="flex justify-between text-ink-secondary">
              <span>{t(lang, 'cartSubtotal')}</span>
              <span className="font-mono-tech tabular-nums">
                {formatMoney(cartSubtotalUsd, cartSubtotalLyd, currency, lang)}
              </span>
            </div>
            <div className="flex justify-between text-base font-bold text-ink-primary pt-3 border-t border-hairline">
              <span>{t(lang, 'totalDue')}</span>
              <span className="font-mono-tech tabular-nums">
                {formatMoney(totalUsd, totalLyd, currency, lang)}
              </span>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-md border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full h-12 rounded-md bg-accent text-white text-sm font-semibold hover:bg-accent-hover disabled:opacity-50 transition-colors cursor-pointer"
          >
            {isSubmitting ? t(lang, 'submittingOrder') : t(lang, 'placeOrder')}
          </button>
        </aside>
      </form>
    </main>
  );
}
