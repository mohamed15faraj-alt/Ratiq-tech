/**
 * Custom PC Builder Page — Preserved for Future Activation (Decision 4)
 * ---------------------------------------------------------------------------
 * Per launch scope, Ratiq is not selling custom PC assemblies yet.
 * This module is intentionally preserved in full and commented out in
 * `src/App.tsx`, `src/components/Header.tsx`, and `src/types/store.ts`.
 *
 * The exact same compatibility algorithm (`evaluateFullBuild` and
 * `evaluatePairCompatibility` in `src/lib/compatibilityEngine.ts`) is already
 * actively powering Shop Catalog filtering and Product Page compatibility tabs.
 *
 * To activate Custom PC Builder later:
 *   1. Uncomment `'pc-builder'` in `src/types/store.ts` (`PageId`)
 *   2. Uncomment the `pc-builder` nav item in `src/components/Header.tsx`
 *   3. Uncomment the `PcBuilderPage` import and route branch in `src/App.tsx`
 */

import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { evaluateFullBuild } from '../lib/compatibilityEngine';
import { formatMoney } from '../lib/formatters';
import { CATEGORY_LABELS } from '../lib/i18n';
import type { CatalogItem } from '../types/store';

type BuildSlot =
  | 'cpu'
  | 'motherboard'
  | 'ram'
  | 'gpu'
  | 'storage'
  | 'psu'
  | 'case'
  | 'cooling';

const BUILD_SLOTS: BuildSlot[] = [
  'cpu',
  'motherboard',
  'ram',
  'gpu',
  'storage',
  'psu',
  'case',
  'cooling',
];

export function PcBuilderPage() {
  const { lang, currency, catalog, addToCart, setCartOpen } = useStore();
  const [selected, setSelected] = useState<Partial<Record<BuildSlot, string>>>(
    {}
  );

  const selectedItems = useMemo(() => {
    const items: CatalogItem[] = [];
    for (const slot of BUILD_SLOTS) {
      const sku = selected[slot];
      if (!sku) continue;
      const found = catalog.find((c) => c.itemCode === sku);
      if (found) items.push(found);
    }
    return items;
  }, [catalog, selected]);

  const diagnostics = useMemo(
    () => evaluateFullBuild(selectedItems),
    [selectedItems]
  );

  const totalUsd = selectedItems.reduce((sum, i) => sum + i.priceUsd, 0);
  const totalLyd = selectedItems.reduce((sum, i) => sum + i.priceLyd, 0);

  const addAllToCart = () => {
    for (const item of selectedItems) {
      addToCart(item.itemCode, undefined, 1);
    }
    setCartOpen(true);
  };

  return (
    <main className="max-w-[1360px] mx-auto px-4 sm:px-6 pt-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-4">
        <div>
          <h1 className="text-2xl font-bold text-ink-primary">
            {lang === 'ar' ? 'تجميع جهاز مخصص' : 'Custom PC Builder'}
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            {lang === 'ar'
              ? 'اختر المكونات مع فحص فوري للتوافق واستهلاك الطاقة.'
              : 'Select components with live socket, clearance, and wattage diagnostics.'}
          </p>
        </div>

        <div className="flex items-center gap-4">
          <div className="text-end text-xs">
            <div className="text-ink-secondary">
              {lang === 'ar' ? 'استهلاك متوقع' : 'Est. Load'}:{' '}
              <span className="font-mono-tech font-bold text-ink-primary">
                {diagnostics.estimatedWatts}W
              </span>
            </div>
            <div className="font-mono-tech text-base font-bold text-ink-primary tabular-nums">
              {formatMoney(totalUsd, totalLyd, currency, lang)}
            </div>
          </div>

          <button
            type="button"
            disabled={selectedItems.length === 0}
            onClick={addAllToCart}
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-md bg-accent hover:bg-accent-hover text-white text-xs font-semibold disabled:opacity-40 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>
              {lang === 'ar' ? 'أضف التجميعة للسلة' : 'Add Build to Cart'}
            </span>
          </button>
        </div>
      </div>

      {/* Live Compatibility Diagnostic Banner */}
      <div
        className={`p-4 rounded-lg border text-xs flex items-start gap-3 ${
          diagnostics.issuesEn.length > 0
            ? 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300'
            : 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
        }`}
      >
        {diagnostics.issuesEn.length > 0 ? (
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
        ) : (
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
        )}
        <div>
          {diagnostics.issuesEn.length > 0 ? (
            <ul className="space-y-1">
              {(lang === 'ar' ? diagnostics.issuesAr : diagnostics.issuesEn).map(
                (msg) => (
                  <li key={msg}>{msg}</li>
                )
              )}
            </ul>
          ) : (
            <span>
              {lang === 'ar'
                ? `جميع القطع المختارة متوافقة · مزود الطاقة الموصى به: ${diagnostics.recommendedPsuWatts} واط`
                : `All selected parts verified compatible · Recommended PSU: ${diagnostics.recommendedPsuWatts}W`}
            </span>
          )}
        </div>
      </div>

      {/* Component Slot Picker Table */}
      <div className="bg-surface border border-hairline rounded-lg divide-y divide-hairline">
        {BUILD_SLOTS.map((slot) => {
          const candidates = catalog.filter((c) => c.category === slot);
          const currentSku = selected[slot] || '';
          return (
            <div
              key={slot}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="w-40 text-xs font-bold text-ink-primary shrink-0">
                {CATEGORY_LABELS[slot][lang]}
              </div>
              <select
                value={currentSku}
                onChange={(e) =>
                  setSelected((prev) => ({
                    ...prev,
                    [slot]: e.target.value || undefined,
                  }))
                }
                className="flex-1 h-9 px-3 rounded-md bg-subtle border border-hairline text-xs text-ink-primary focus:outline-none focus:border-accent"
              >
                <option value="">
                  {lang === 'ar' ? '— اختر قطعة —' : '— Select Component —'}
                </option>
                {candidates.map((item) => (
                  <option key={item.itemCode} value={item.itemCode}>
                    {lang === 'ar' ? item.nameAr : item.nameEn} (
                    {formatMoney(item.priceUsd, item.priceLyd, currency, lang)})
                  </option>
                ))}
              </select>
              {currentSku && (
                <button
                  type="button"
                  onClick={() =>
                    setSelected((prev) => ({ ...prev, [slot]: undefined }))
                  }
                  aria-label="Clear slot"
                  className="p-2 text-ink-secondary/70 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </main>
  );
}
