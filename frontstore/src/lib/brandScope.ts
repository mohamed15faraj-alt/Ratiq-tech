import { compareBrandsByPriority, matchesItemGroup } from './itemGroupHelpers';
import type { ErpBrandHolder, ErpItemGroupHolder } from './erpnextSchemaRegistry';
import type { CatalogItem } from '../types/store';

export interface BrandScopeEntry {
  name: string;
  count: number;
  isPlaceholder: boolean;
}

/**
 * Single source of truth for both the "Categorize by Brand" chip strip and
 * the sidebar brand checklist.
 *
 * A brand is only returned when at least one catalog item in the active Item
 * Group scope actually uses it. Brands with no items are hidden (value
 * "false") until the first matching item is created in ERPNext.
 */
export function getBrandsForScope(
  catalog: CatalogItem[],
  groups: ErpItemGroupHolder[],
  registeredBrands: ErpBrandHolder[],
  selectedItemGroup: string
): BrandScopeEntry[] {
  const counts = new Map<string, { name: string; count: number }>();

  for (const item of catalog) {
    if (!matchesItemGroup(item, selectedItemGroup, groups)) continue;
    const rawName = item.brand.trim();
    if (!rawName) continue;
    const key = rawName.toLowerCase();
    const prev = counts.get(key);
    counts.set(key, {
      name: prev?.name || rawName,
      count: (prev?.count ?? 0) + 1,
    });
  }

  return Array.from(counts.values())
    .filter((entry) => entry.count > 0)
    .sort(
      (a, b) =>
        b.count - a.count ||
        compareBrandsByPriority(a.name, b.name, registeredBrands)
    )
    .map((entry) => ({
      name: entry.name,
      count: entry.count,
      isPlaceholder: false,
    }));
}
