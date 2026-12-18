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
  networking: 'networking',
  cables: 'cables-accessories',
  software: 'software-services',
  cpu: 'cpu-processors',
  gpu: 'gpu-graphics-cards',
  motherboard: 'motherboard',
  ram: 'ram',
  storage: 'storage-devices',
  'pc-storage': 'storage-device',
  psu: 'psu',
  case: 'case',
  cooling: 'cooling',
};

const SLUG_TO_CATEGORY: Record<string, Exclude<CategoryId, 'all'>> = {
  laptops: 'laptop',
  desktops: 'desktop',
  'all-in-one': 'aio',
  'home-office-monitor': 'monitor',
  'gaming-monitor': 'monitor',
  'professional-monitor': 'monitor',
  'portable-monitor': 'monitor',
  monitors: 'monitor',
  'laser-printers': 'printer',
  'inkjet-printers': 'printer',
  'all-in-one-printers': 'printer',
  'thermal-printers': 'printer',
  scanners: 'scanner',
  'ink-cartridges': 'consumable',
  'toner-cartridges': 'consumable',
  'ink-refill-kits': 'consumable',
  keyboards: 'peripheral',
  mice: 'peripheral',
  headphones: 'peripheral',
  microphones: 'peripheral',
  webcams: 'peripheral',
  ups: 'peripheral',
  'paper-shredders': 'peripheral',
  'storage-devices': 'storage',
  hdds: 'storage',
  ssds: 'storage',
  'usb-flash-memory-cards': 'storage',
  routers: 'networking',
  switches: 'networking',
  modems: 'networking',
  'network-adapters': 'networking',
  'network-accessory': 'networking',
  'cables-accessories': 'cables',
  'media-cables': 'cables',
  'usb-cables': 'cables',
  'power-adapters': 'cables',
  'operating-systems': 'software',
  'productivity-software': 'software',
  'antivirus-software': 'software',
  'cpu-processors': 'cpu',
  'gpu-graphics-cards': 'gpu',
  cpu: 'cpu',
  gpu: 'gpu',
  motherboard: 'motherboard',
  ram: 'ram',
  storage: 'storage',
  'storage-device': 'pc-storage',
  'nvme-ssd-storage': 'pc-storage',
  hdd: 'pc-storage',
  psu: 'psu',
  case: 'case',
  cooling: 'cooling',
  fans: 'cooling',
};

/**
 * Retired marketing slugs from the pre-2.0 taxonomy. Resolving them to the
 * nearest canonical slug keeps old bookmarks working without keeping the old
 * Item Groups in the registry.
 */
const LEGACY_SLUG_ALIASES: Record<string, string> = {
  'gaming-laptops': 'laptops',
  'office-laptops': 'laptops',
  'home-laptops': 'laptops',
  'tablet-laptops': 'laptops',
  '360-laptops': 'laptops',
  'touch-laptops': 'laptops',
  'office-desktops': 'desktops',
  'home-desktops': 'desktops',
  'gaming-desktops': 'desktops',
  'workstation-desktops': 'desktops',
  'mini-pcs': 'desktops',
  'office-aio': 'all-in-one',
  'home-aio': 'all-in-one',
  'touch-aio': 'all-in-one',
  'enterprise-aio': 'all-in-one',
  'office-monitors': 'home-office-monitor',
  'gaming-monitors': 'gaming-monitor',
  'pro-4k-monitors': 'professional-monitor',
  'ultrawide-monitors': 'monitors',
  'touch-monitors': 'monitors',
  'photocopy-machines': 'printers',
  'home-printers': 'printers',
  'office-printers': 'printers',
  'enterprise-printers': 'printers',
  'eco-printers': 'printers',
  'label-receipt-printers': 'printers',
  'home-scanners': 'scanners',
  'office-scanners': 'scanners',
  'enterprise-scanners': 'scanners',
  'portable-scanners': 'scanners',
  'ink-bottles-cartridges': 'ink-cartridges',
  'copier-toners': 'toner-cartridges',
  'drum-maintenance-kits': 'toner-cartridges',
  storage: 'storage-devices',
  hdds: 'storage-devices',
  ssds: 'storage-devices',
  'usb-flash-memory-cards': 'storage-devices',
  'portable-storage': 'storage-devices',
  'nvme-ssd-storage': 'storage-device',
  hdd: 'storage-device',
  'media-cables': 'cables-accessories',
  'usb-cables': 'cables-accessories',
  'power-adapters': 'cables-accessories',
  cpu: 'cpu-processors',
  gpu: 'gpu-graphics-cards',
  'gaming-keyboards': 'keyboards',
  'office-keyboards': 'keyboards',
  'bluetooth-keyboards': 'keyboards',
  'wireless-keyboards': 'keyboards',
  'gaming-mice': 'mice',
  'wireless-mice': 'mice',
  'bluetooth-mice': 'mice',
  'office-mice': 'mice',
  'microphones-audio': 'microphones',
  'networking-docks': 'network-accessory',
};

export function normalizeGroupSlug(slug: string): string {
  if (!slug) return slug;
  return LEGACY_SLUG_ALIASES[slug] ?? slug;
}

const BUILD_A_PC_CATEGORIES = new Set<Exclude<CategoryId, 'all'>>([
  'cpu',
  'gpu',
  'motherboard',
  'ram',
  'pc-storage',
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
 * Resolves every ERPNext Item Group an item belongs to. `item_group` is the
 * canonical leaf for new items; legacy `subItemGroups` entries are kept only
 * as fallback.
 */
export function resolveItemGroups(
  item: CatalogItem,
  groups: ErpItemGroupHolder[] = ERPNEXT_ITEM_GROUPS
): ErpItemGroupHolder[] {
  const candidates = [item.itemGroup, ...(item.subItemGroups || [])].filter(
    (value): value is string => Boolean(value)
  );

  const resolved: ErpItemGroupHolder[] = [];
  for (const candidate of candidates) {
    const target = normalizeLookupText(candidate);
    const match = groups.find(
      (g) =>
        normalizeLookupText(g.erpGroupName) === target ||
        normalizeLookupText(g.slug) === target ||
        normalizeLookupText(g.nameEn) === target
    );
    if (match && !resolved.some((g) => g.slug === match.slug)) {
      resolved.push(match);
    }
  }
  return resolved;
}

/**
 * Resolves the canonical ERPNext Item Group for a catalog product.
 * Prefers the leaf `item_group` (or legacy Sub Item Group fallback when
 * `item_group` is a department), falling back to category-to-Item-Group.
 */
export function resolveItemGroup(
  item: CatalogItem,
  groups: ErpItemGroupHolder[] = ERPNEXT_ITEM_GROUPS
): ErpItemGroupHolder | undefined {
  const resolved = resolveItemGroups(item, groups);
  if (resolved.length) return resolved.find((g) => !g.isGroup) ?? resolved[0];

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
  const normalized = normalizeGroupSlug(slug);
  const target = groups.find(
    (g) => g.slug === normalized || g.erpGroupName === slug
  );
  if (!target) return null;
  if (target.isGroup) return target;
  const parent =
    groups.find((g) => g.isGroup && g.erpGroupName === target.parentGroup) ??
    null;
  // Standalone top-level leaves (Cables & Accessories, Scanners, Storage Devices)
  // are their own department.
  return parent ?? (target.parentGroup === 'All Item Groups' ? target : null);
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

  const normalizedSlug = normalizeGroupSlug(selectedGroupSlug);
  const selected = groups.find(
    (g) => g.slug === normalizedSlug || g.erpGroupName === selectedGroupSlug
  );
  const itemGroups = resolveItemGroups(item, groups);

  if (!selected) {
    const legacyCat = SLUG_TO_CATEGORY[normalizedSlug];
    return legacyCat ? item.category === legacyCat : true;
  }

  if (selected.isGroup) {
    // Match the parent itself or any of its child subcategories.
    if (
      itemGroups.some(
        (group) =>
          group.slug === selected.slug ||
          group.parentGroup === selected.erpGroupName ||
          group.erpGroupName === selected.erpGroupName
      )
    ) {
      return true;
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

  if (itemGroups.some((group) => group.slug === selected.slug)) {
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
  return SLUG_TO_CATEGORY[normalizeGroupSlug(slug)] ?? 'all';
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
