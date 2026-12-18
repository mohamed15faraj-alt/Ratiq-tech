import { Heart, Plus, Trash2, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatMoney } from '../lib/formatters';
import { t } from '../lib/i18n';

export function WishlistDrawer() {
  const {
    lang,
    currency,
    catalog,
    profile,
    toggleSavedSku,
    addToCart,
    isWishlistOpen,
    setWishlistOpen,
    navigate,
  } = useStore();

  if (!isWishlistOpen) return null;

  const savedItems = catalog.filter((item) =>
    profile.savedSkus.includes(item.itemCode)
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'ar' ? 'المفضلة' : 'Wishlist'}
      className="fixed inset-0 z-50 bg-[#1B2632]/65 dark:bg-black/75 backdrop-blur-xs flex justify-end"
      onClick={() => setWishlistOpen(false)}
    >
      <aside
        className="w-full max-w-md h-full bg-surface border-s border-hairline flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 h-14 border-b border-hairline flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <Heart className="w-4 h-4 text-ink-secondary" />
            <h2 className="text-sm font-bold text-ink-primary">
              {lang === 'ar' ? 'قائمة المفضلة' : 'Wishlist'}
            </h2>
            <span className="font-mono-tech text-xs text-ink-secondary">
              ({savedItems.length})
            </span>
          </div>
          <button
            type="button"
            onClick={() => setWishlistOpen(false)}
            aria-label="Close wishlist"
            className="w-9 h-9 inline-flex items-center justify-center rounded-md text-ink-secondary hover:bg-subtle cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {savedItems.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              <Heart
                className="w-9 h-9 text-ink-secondary/45 mb-3 stroke-[1.5]"
                aria-hidden="true"
              />
              <h3 className="text-sm font-semibold text-ink-primary mb-1">
                {lang === 'ar' ? 'قائمة المفضلة فارغة' : 'Your wishlist is empty'}
              </h3>
              <p className="text-xs text-ink-secondary max-w-xs mb-5">
                {lang === 'ar'
                  ? 'احفظ الأجهزة والقطع من المتجر للوصول إليها بسرعة في أي وقت.'
                  : 'Save devices or hardware from the catalog to reach them quickly from any page.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setWishlistOpen(false);
                  navigate('catalog');
                }}
                className="px-4 py-2 rounded-md bg-ink-primary text-canvas text-xs font-semibold hover:opacity-90 cursor-pointer"
              >
                {t(lang, 'heroPrimaryCta')}
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-hairline">
              {savedItems.map((product) => (
                <li
                  key={product.itemCode}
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
                        setWishlistOpen(false);
                        navigate('product', { sku: product.itemCode });
                      }}
                      className="text-start text-xs font-semibold text-ink-primary hover:text-accent-text line-clamp-2 cursor-pointer"
                    >
                      {lang === 'ar' ? product.nameAr : product.nameEn}
                    </button>

                    <div className="text-[11px] font-mono-tech text-ink-secondary mt-0.5">
                      {product.itemCode} · {product.brand}
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <span className="font-mono-tech text-xs font-bold text-ink-primary tabular-nums">
                        {formatMoney(
                          product.priceUsd,
                          product.priceLyd,
                          currency,
                          lang
                        )}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => addToCart(product.itemCode)}
                          className="inline-flex items-center gap-1 h-7 px-2.5 rounded bg-accent hover:bg-accent-hover text-white text-[11px] font-semibold transition-colors cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>{t(lang, 'addToCart')}</span>
                        </button>
                        <button
                          type="button"
                          aria-label={t(lang, 'cartRemove')}
                          onClick={() => toggleSavedSku(product.itemCode)}
                          className="p-1.5 text-ink-secondary/70 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}
