import { Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatMoney } from '../lib/formatters';
import { t } from '../lib/i18n';

export function CartDrawer() {
  const {
    lang,
    currency,
    catalog,
    cart,
    cartCount,
    cartSubtotalUsd,
    cartSubtotalLyd,
    updateCartQty,
    removeFromCart,
    isCartOpen,
    setCartOpen,
    navigate,
  } = useStore();

  if (!isCartOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t(lang, 'cartTitle')}
      className="fixed inset-0 z-50 bg-[#1B2632]/65 dark:bg-black/75 backdrop-blur-xs flex justify-end"
      onClick={() => setCartOpen(false)}
    >
      <aside
        className="w-full max-w-md h-full bg-surface border-s border-hairline flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="px-5 h-14 border-b border-hairline flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-ink-secondary" />
            <h2 className="text-sm font-bold text-ink-primary">
              {t(lang, 'cartTitle')}
            </h2>
            <span className="font-mono-tech text-xs text-ink-secondary">
              ({cartCount})
            </span>
          </div>
          <button
            type="button"
            onClick={() => setCartOpen(false)}
            aria-label="Close cart"
            className="w-9 h-9 inline-flex items-center justify-center rounded-md text-ink-secondary hover:bg-subtle cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Cart Items */}
        <div className="flex-1 overflow-y-auto p-5">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              <ShoppingBag
                className="w-9 h-9 text-ink-secondary/45 mb-3 stroke-[1.5]"
                aria-hidden="true"
              />
              <h3 className="text-sm font-semibold text-ink-primary mb-1">
                {t(lang, 'cartEmptyTitle')}
              </h3>
              <p className="text-xs text-ink-secondary max-w-xs mb-5">
                {t(lang, 'cartEmptyDesc')}
              </p>
              <button
                type="button"
                onClick={() => {
                  setCartOpen(false);
                  navigate('catalog');
                }}
                className="px-4 py-2 rounded-md bg-ink-primary text-canvas text-xs font-semibold hover:opacity-90 cursor-pointer"
              >
                {t(lang, 'heroPrimaryCta')}
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-hairline">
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
                    className="py-4 first:pt-0 flex gap-3.5"
                  >
                    <img
                      src={product.image}
                      alt={lang === 'ar' ? product.nameAr : product.nameEn}
                      referrerPolicy="no-referrer"
                      className="w-20 h-16 object-cover rounded border border-hairline shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          setCartOpen(false);
                          navigate('product', { sku: product.itemCode });
                        }}
                        className="text-start text-xs font-semibold text-ink-primary hover:text-accent-text line-clamp-2 cursor-pointer"
                      >
                        {lang === 'ar' ? product.nameAr : product.nameEn}
                      </button>

                      <div className="text-[11px] font-mono-tech text-ink-secondary mt-0.5">
                        {product.itemCode}
                        {variant && (
                          <>
                            {' · '}
                            {lang === 'ar' ? variant.labelAr : variant.labelEn}
                          </>
                        )}
                      </div>

                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <div className="inline-flex items-center border border-hairline rounded-md">
                          <button
                            type="button"
                            aria-label="Decrease quantity"
                            onClick={() =>
                              updateCartQty(
                                line.itemCode,
                                line.variantId,
                                line.quantity - 1
                              )
                            }
                            className="w-7 h-7 inline-flex items-center justify-center text-ink-secondary hover:bg-subtle cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-8 text-center font-mono-tech text-xs font-semibold text-ink-primary tabular-nums">
                            {line.quantity}
                          </span>
                          <button
                            type="button"
                            aria-label="Increase quantity"
                            onClick={() =>
                              updateCartQty(
                                line.itemCode,
                                line.variantId,
                                line.quantity + 1
                              )
                            }
                            className="w-7 h-7 inline-flex items-center justify-center text-ink-secondary hover:bg-subtle cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="font-mono-tech text-xs font-bold text-ink-primary tabular-nums">
                            {formatMoney(
                              unitUsd * line.quantity,
                              unitLyd * line.quantity,
                              currency,
                              lang
                            )}
                          </span>
                          <button
                            type="button"
                            aria-label={t(lang, 'cartRemove')}
                            onClick={() =>
                              removeFromCart(line.itemCode, line.variantId)
                            }
                            className="p-1 text-ink-secondary/70 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Drawer Footer */}
        {cart.length > 0 && (
          <div className="p-5 border-t border-hairline bg-subtle space-y-3 shrink-0">
            <div className="flex items-center justify-between text-sm">
              <span className="text-ink-secondary">
                {t(lang, 'cartSubtotal')}
              </span>
              <span className="font-mono-tech font-bold text-base text-ink-primary tabular-nums">
                {formatMoney(cartSubtotalUsd, cartSubtotalLyd, currency, lang)}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setCartOpen(false);
                navigate('checkout');
              }}
              className="w-full h-11 rounded-md bg-accent text-white text-sm font-semibold hover:bg-accent-hover transition-colors cursor-pointer"
            >
              {t(lang, 'cartProceedCheckout')}
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
