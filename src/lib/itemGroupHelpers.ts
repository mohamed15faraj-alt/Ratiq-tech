import { ERPNEXT_BRANDS, ERPNEXT_ITEM_GROUPS } from './erpnextSchemaRegistry';
import type { ErpBrandHolder, ErpItemGroupHolder } from './erpnextSchemaRegistry';
import type { CatalogItem, CategoryId } from '../types/store';

const CATEGORY_TO_SLUG: Record<Exclude<CategoryId, 'all'>, string> = {
  laptop: 'laptops',
  desktop: 'desktops',
  aio: 'all-in-one',
  monitor: 'monitors',
  printer: 'printers',
  scanner: 'scanners',
  consumable: 'inks-cartridges',
  peripheral: 'peripherals',
  cpu: 'cpu',
  gpu: 'gpu',
  motherboard: 'motherboard',
  ram: 'ram',
  storage: 'storage',
  psu: 'psu',
  case: 'case',
  cooling: 'cooling',
};

const SLUG_TO_CATEGORY: Record<string, Exclude<CategoryId, 'all'>> = {
  laptops: 'laptop',
  'gaming-laptops': 'laptop',
  'office-laptops': 'laptop',
  'home-laptops': 'laptop',
  'tablet-laptops': 'laptop',
  '360-laptops': 'laptop',
  'touch-laptops': 'laptop',
  desktops: 'desktop',
  'office-desktops': 'desktop',
  'home-desktops': 'desktop',
  'gaming-desktops': 'desktop',
  'workstation-desktops': 'desktop',
  'mini-pcs': 'desktop',
  'all-in-one': 'aio',
  'office-aio': 'aio',
  'home-aio': 'aio',
  'touch-aio': 'aio',
  'enterprise-aio': 'aio',
  monitors: 'monitor',
  monitor: 'monitor',
  'office-monitors': 'monitor',
  'gaming-monitors': 'monitor',
  'pro-4k-monitors': 'monitor',
  'ultrawide-monitors': 'monitor',
  'touch-monitors': 'monitor',
  printers: 'printer',
  'photocopy-machines': 'printer',
  'home-printers': 'printer',
  'office-printers': 'printer',
  'enterprise-printers': 'printer',
  'eco-printers': 'printer',
  'label-receipt-printers': 'printer',
  scanners: 'scanner',
  'home-scanners': 'scanner',
  'office-scanners': 'scanner',
  'enterprise-scanners': 'scanner',
  'portable-scanners': 'scanner',
  'inks-cartridges': 'consumable',
  'ink-bottles-cartridges': 'consumable',
  'toner-cartridges': 'consumable',
  'copier-toners': 'consumable',
  'drum-maintenance-kits': 'consumable',
  peripherals: 'peripheral',
  ups: 'peripheral',
  'paper-shredders': 'peripheral',
  'portable-storage': 'peripheral',
  'keyboards-mice': 'peripheral',
  'microphones-audio': 'peripheral',
  'networking-docks': 'peripheral',
  cpu: 'cpu',
  gpu: 'gpu',
  motherboard: 'motherboard',
  ram: 'ram',
  storage: 'storage',
  psu: 'psu',
  case: 'case',
  cooling: 'cooling',
};

const BUILD_A_PC_CATEGORIES = new Set<Exclude<CategoryId, 'all'>>([
  'cpu',
  'gpu',
  'motherboard',
  'ram',
  'storage',
  'psu',
  'case',
  'cooling',
]);

export function normalizeLookupText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .trim();
}

/**
 * Resolves the canonical ERPNext Item Group for a catalog product.
 * Prefers the item's explicit ERPNext `itemGroup` (subcategory) when set,
 * falling back to the storefront category-to-Item-Group mapping.
 */
export function resolveItemGroup(
  item: CatalogItem,
  groups: ErpItemGroupHolder[] = ERPNEXT_ITEM_GROUPS
): ErpItemGroupHolder | undefined {
  if (item.itemGroup) {
    const target = normalizeLookupText(item.itemGroup);
    const exact = groups.find(
      (g) =>
        normalizeLookupText(g.erpGroupName) === target ||
        normalizeLookupText(g.slug) === target ||
        normalizeLookupText(g.nameEn) === target
    );
    if (exact) return exact;
  }

  const mappedSlug = CATEGORY_TO_SLUG[item.category];
  return groups.find((g) => g.slug === mappedSlug);
}

/**
 * Given any parent or subcategory slug, returns its Parent Department Item Group.
 */
export function getParentGroupForSlug(
  slug: string,
  groups: ErpItemGroupHolder[] = ERPNEXT_ITEM_GROUPS
): ErpItemGroupHolder | null {
  if (!slug || slug === 'all') return null;
  const target = groups.find((g) => g.slug === slug || g.erpGroupName === slug);
  if (!target) return null;
  if (target.isGroup) return target;
  return groups.find((g) => g.isGroup && g.erpGroupName === target.parentGroup) ?? null;
}

/**
 * Returns child subcategories belonging to a parent department group.
 */
export function getSubcategoriesForParent(
  parentErpGroupName: string,
  groups: ErpItemGroupHolder[] = ERPNEXT_ITEM_GROUPS
): ErpItemGroupHolder[] {
  return groups.filter((g) => !g.isGroup && g.parentGroup === parentErpGroupName);
}

/**
 * Returns true if the active slug is the `build-a-pc` parent menu or one of its PC-component subcategories.
 */
export function isBuildAPcSlug(
  slug: string,
  groups: ErpItemGroupHolder[] = ERPNEXT_ITEM_GROUPS
): boolean {
  if (slug === 'build-a-pc') return true;
  const parent = getParentGroupForSlug(slug, groups);
  return parent?.slug === 'build-a-pc';
}

export function isBuildAPcItem(item: CatalogItem): boolean {
  return BUILD_A_PC_CATEGORIES.has(item.category);
}

/**
 * Returns true if `item` belongs to the selected Item Group slug (supports both
 * parent department groups like 'printers', 'laptops', 'build-a-pc' and leaf
 * subcategories like 'enterprise-printers', 'gaming-laptops', 'cpu').
 */
export function matchesItemGroup(
  item: CatalogItem,
  selectedGroupSlug: string,
  groups: ErpItemGroupHolder[] = ERPNEXT_ITEM_GROUPS
): boolean {
  if (!selectedGroupSlug || selectedGroupSlug === 'all') return true;

  const selected = groups.find(
    (g) => g.slug === selectedGroupSlug || g.erpGroupName === selectedGroupSlug
  );
  const itemGroup = resolveItemGroup(item, groups);

  if (!selected) {
    const legacyCat = SLUG_TO_CATEGORY[selectedGroupSlug];
    return legacyCat ? item.category === legacyCat : true;
  }

  if (selected.isGroup) {
    if (itemGroup) {
      if (itemGroup.slug === selected.slug) return true;
      if (itemGroup.parentGroup === selected.erpGroupName) return true;
    }
    const childSlugs = new Set(
      groups
        .filter((g) => !g.isGroup && g.parentGroup === selected.erpGroupName)
        .map((g) => g.slug)
    );
    const catSlug = CATEGORY_TO_SLUG[item.category];
    if (catSlug === selected.slug || childSlugs.has(catSlug)) {
      return true;
    }
    return false;
  }

  if (itemGroup && itemGroup.slug === selected.slug) {
    return true;
  }

  // Only fall back to category-level match for 1:1 PC component categories
  if (BUILD_A_PC_CATEGORIES.has(item.category)) {
    const mappedCat = SLUG_TO_CATEGORY[selected.slug];
    return mappedCat ? item.category === mappedCat : false;
  }

  return false;
}

/**
 * Maps an ERPNext Item Group slug back to a CategoryId when applicable.
 */
export function itemGroupSlugToCategory(slug: string): CategoryId {
  return SLUG_TO_CATEGORY[slug] ?? 'all';
}

/**
 * Maps a CategoryId to its ERPNext Item Group slug.
 */
export function categoryToItemGroupSlug(category: CategoryId): string {
  if (category === 'all') return 'all';
  return CATEGORY_TO_SLUG[category];
}

/**
 * Searches ERPNext Item Groups by Arabic name, English name, ERPNext group name,
 * or parent department name.
 */
export function searchItemGroups(
  groups: ErpItemGroupHolder[],
  rawQuery: string
): ErpItemGroupHolder[] {
  const q = normalizeLookupText(rawQuery);
  if (!q) return groups;

  return groups.filter((g) => {
    const haystack = normalizeLookupText(
      `${g.erpGroupName} ${g.nameEn} ${g.nameAr} ${g.parentGroup} ${g.slug}`
    );
    return q.split(/\s+/).every((token) => haystack.includes(token));
  });
}

/**
 * Returns numeric OEM priority rank for a brand (lower = higher priority).
 * Primary OEM brands (HP, Dell, Lenovo, MSI, Brother, Konica Minolta, ADATA,
 * SanDisk, Canon, Epson...) always sort before DIY/peripheral brands
 * (ASUS, Corsair, be quiet!, Fractal Design, Noctua...).
 */
export function getBrandPriorityRank(
  brandName: string,
  brands: ErpBrandHolder[] = ERPNEXT_BRANDS
): number {
  const entry = brands.find(
    (b) => b.erpBrandName.toLowerCase() === brandName.toLowerCase()
  );
  if (entry) return entry.priority;
  return 65;
}

export function isOemPriorityBrand(
  brandName: string,
  brands: ErpBrandHolder[] = ERPNEXT_BRANDS
): boolean {
  const entry = brands.find(
    (b) => b.erpBrandName.toLowerCase() === brandName.toLowerCase()
  );
  return entry ? entry.tier === 'oem' : false;
}

/**
 * Comparator placing OEM brands strictly ahead of DIY/peripheral brands.
 */
export function compareBrandsByPriority(
  a: string,
  b: string,
  brands: ErpBrandHolder[] = ERPNEXT_BRANDS
): number {
  const rankDiff =
    getBrandPriorityRank(a, brands) - getBrandPriorityRank(b, brands);
  if (rankDiff !== 0) return rankDiff;
  return a.localeCompare(b);
}

/**
 * Resolves a localized brand label from the ERPNext Brand registry.
 */
export function getLocalizedBrandName(brandName: string, lang: 'en' | 'ar'): string {
  if (lang === 'en') return brandName;
  const entry = ERPNEXT_BRANDS.find(
    (b) => b.erpBrandName.toLowerCase() === brandName.toLowerCase()
  );
  return entry ? entry.nameAr : brandName;
}
