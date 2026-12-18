import type { CatalogItem, ItemSpec } from '../types/store';

/**
 * Product-detail specification mapping.
 *
 * Everything that decides which API fields appear in the key-spec list, how
 * they are combined, and which heading they fall under lives in this file.
 * The ERPNext BFF exposes flat `custom_*` facets as `{ labelEn, valueEn }`
 * pairs, so the row definitions map to those real labels — never to invented
 * values.
 */

export type PdpGroup =
  | 'computer'
  | 'monitor'
  | 'printer'
  | 'scanner'
  | 'consumable'
  | 'storage'
  | 'networking'
  | 'peripheral'
  | 'other';

export interface PdpKeySpec {
  id: string;
  labelEn: string;
  labelAr: string;
  valueEn: string;
  valueAr: string;
}

export interface PdpSpecRow {
  labelEn: string;
  labelAr: string;
  valueEn: string;
  valueAr: string;
}

export type PdpSectionId =
  | 'general'
  | 'processor'
  | 'memory'
  | 'storage'
  | 'display'
  | 'graphics'
  | 'software'
  | 'usage';

export interface PdpSpecSection {
  id: PdpSectionId;
  labelEn: string;
  labelAr: string;
  rows: PdpSpecRow[];
}

export interface PdpHighlight {
  en: string;
  ar: string;
}

const SECTION_TITLES: Record<PdpSectionId, { en: string; ar: string }> = {
  general: { en: 'General', ar: 'عام' },
  processor: { en: 'Processor', ar: 'المعالج' },
  memory: { en: 'Memory', ar: 'الذاكرة' },
  storage: { en: 'Storage', ar: 'التخزين' },
  display: { en: 'Display', ar: 'الشاشة' },
  graphics: { en: 'Graphics', ar: 'الرسوميات' },
  software: { en: 'Software', ar: 'البرمجيات' },
  usage: { en: 'Usage', ar: 'الاستخدام' },
};

const SECTION_ORDER: PdpSectionId[] = [
  'general',
  'processor',
  'memory',
  'storage',
  'display',
  'graphics',
  'software',
  'usage',
];

const USAGE_LABELS = new Set(
  [
    'home',
    'office',
    'gaming',
    'workstation',
    'business use',
    'convertible',
  ].map((label) => label.toLowerCase())
);

const DISPLAY_LABELS = new Set(
  [
    'screen size (in)',
    'resolution',
    'panel type',
    'refresh rate (hz)',
    'response time (ms)',
    'brightness (nits)',
    'contrast ratio',
    'curvature',
    'hdr',
    'touchscreen',
    'aspect ratio',
  ].map((label) => label.toLowerCase())
);

const PROCESSOR_LABELS = new Set(
  ['cpu brand', 'cpu family', 'cpu model', 'cpu generation'].map((label) =>
    label.toLowerCase()
  )
);

const MEMORY_LABELS = new Set(
  ['ram (gb)', 'ram type'].map((label) => label.toLowerCase())
);

const STORAGE_LABELS = new Set(
  [
    'storage (gb)',
    'storage type',
    'capacity',
    'read speed (mb/s)',
    'write speed (mb/s)',
    'spindle speed (rpm)',
    'cache (mb)',
    'endurance (tbw)',
    'speed class',
    'connector',
    'sata ssd',
    'nvme ssd',
    'm.2 ssd',
    'hdd',
  ].map((label) => label.toLowerCase())
);

const GRAPHICS_LABELS = new Set(
  [
    'integrated gpu brand',
    'dedicated gpu brand',
    'dedicated gpu model',
    'dedicated gpu vram (gb)',
  ].map((label) => label.toLowerCase())
);

const SOFTWARE_LABELS = new Set(
  [
    'operating system',
    'software type',
    'license type',
    'license duration (months)',
  ].map((label) => label.toLowerCase())
);

const LABEL_OVERRIDES: Record<string, { en: string; ar: string }> = {
  'ram (gb)': { en: 'Memory', ar: 'الذاكرة' },
  'ram type': { en: 'Memory type', ar: 'نوع الذاكرة' },
  'storage (gb)': { en: 'Storage capacity', ar: 'سعة التخزين' },
  'storage type': { en: 'Storage type', ar: 'نوع التخزين' },
  'screen size (in)': { en: 'Screen size', ar: 'مقاس الشاشة' },
  'refresh rate (hz)': { en: 'Refresh rate', ar: 'معدل التحديث' },
  'response time (ms)': { en: 'Response time', ar: 'زمن الاستجابة' },
  'print speed (ppm)': { en: 'Print speed', ar: 'سرعة الطباعة' },
  'scan speed (ppm)': { en: 'Scan speed', ar: 'سرعة المسح' },
  'dedicated gpu vram (gb)': {
    en: 'Dedicated GPU memory',
    ar: 'ذاكرة كرت الشاشة المخصص',
  },
  'part number (mpn)': { en: 'MPN', ar: 'رقم القطعة' },
  'max speed (mbps)': { en: 'Max speed', ar: 'أقصى سرعة' },
  'mouse weight (g)': { en: 'Mouse weight', ar: 'وزن الفأرة' },
  'polling rate (hz)': { en: 'Polling rate', ar: 'معدل الاستقصاء' },
  'connectivity latency (ms)': {
    en: 'Connectivity latency',
    ar: 'زمن استجابة الاتصال',
  },
  'brightness (nits)': { en: 'Brightness', ar: 'السطوع' },
  'contrast ratio': { en: 'Contrast ratio', ar: 'نسبة التباين' },
  'license duration (months)': {
    en: 'License duration',
    ar: 'مدة الترخيص',
  },
  'page yield': { en: 'Page yield', ar: 'عدد الصفحات' },
  'form factor (size)': { en: 'Form factor', ar: 'مقاس اللوحة' },
};

const UNIT_PAREN =
  /\s*\((?:gb|tb|mb|mb\/s|gb\/s|gbps|mbps|in|inch|inches|hz|khz|mhz|ms|ppm|w|m|mm|g|kg|ml|rpm|tbw|nits|months|dpi)\)\s*$/i;

function normalized(label: string): string {
  return label.trim().toLowerCase();
}

function isTrue(value: string): boolean {
  const normalizedValue = value.trim().toLowerCase();
  return normalizedValue === 'yes' || normalizedValue === 'نعم' || normalizedValue === '1' || normalizedValue === 'true';
}

function mergeUnique(parts: Array<string | undefined>, separator = ' '): string {
  const kept: string[] = [];
  for (const part of parts) {
    const value = (part || '').trim();
    if (!value) continue;
    const lower = value.toLowerCase();
    if (kept.some((entry) => entry.toLowerCase() === lower)) continue;
    if (kept.some((entry) => lower.includes(entry.toLowerCase()))) continue;
    // Replace a shorter prefix with the fuller value (e.g. "Intel" + "Intel Core i3").
    const prefixIndex = kept.findIndex((entry) =>
      entry.toLowerCase().includes(lower)
    );
    if (prefixIndex >= 0) {
      kept[prefixIndex] = value;
      continue;
    }
    kept.push(value);
  }
  return kept.join(separator);
}

function joinParts(parts: Array<string | undefined>, separator = ' · '): string {
  return parts
    .map((part) => (part || '').trim())
    .filter(Boolean)
    .filter((part, index, all) => all.indexOf(part) === index)
    .join(separator);
}

function specMap(item: CatalogItem): Map<string, ItemSpec> {
  const map = new Map<string, ItemSpec>();
  for (const spec of item.specs) {
    const key = normalized(spec.labelEn);
    if (!map.has(key)) map.set(key, spec);
  }
  return map;
}

function readSpec(
  map: Map<string, ItemSpec>,
  label: string
): PdpHighlight | undefined {
  const spec = map.get(normalized(label));
  const en = (spec?.valueEn || '').trim();
  const ar = (spec?.valueAr || '').trim() || en;
  if (!en && !ar) return undefined;
  return { en: en || ar, ar };
}

function cleanLabel(spec: ItemSpec): { labelEn: string; labelAr: string } {
  const override = LABEL_OVERRIDES[normalized(spec.labelEn)];
  if (override) return { labelEn: override.en, labelAr: override.ar };
  return {
    labelEn: spec.labelEn.replace(UNIT_PAREN, '').trim() || spec.labelEn,
    labelAr: spec.labelAr.replace(UNIT_PAREN, '').trim() || spec.labelAr,
  };
}

function sectionForLabel(
  label: string,
  group: PdpGroup
): PdpSectionId {
  const key = normalized(label);
  if (PROCESSOR_LABELS.has(key)) return 'processor';
  if (MEMORY_LABELS.has(key)) return 'memory';
  if (STORAGE_LABELS.has(key)) return 'storage';
  if (key === 'interface' && group === 'storage') return 'storage';
  if (DISPLAY_LABELS.has(key)) return 'display';
  if (GRAPHICS_LABELS.has(key)) return 'graphics';
  if (SOFTWARE_LABELS.has(key)) return 'software';
  return 'general';
}

export function getPdpGroup(item: CatalogItem): PdpGroup {
  switch (item.category) {
    case 'laptop':
    case 'desktop':
    case 'aio':
      return 'computer';
    case 'monitor':
      return 'monitor';
    case 'printer':
      return 'printer';
    case 'scanner':
      return 'scanner';
    case 'consumable':
      return 'consumable';
    case 'storage':
    case 'pc-storage':
      return 'storage';
    case 'networking':
      return 'networking';
    case 'peripheral':
      return 'peripheral';
    default:
      return 'other';
  }
}

function getBestFor(specs: ItemSpec[]): PdpHighlight | undefined {
  const labelsEn: string[] = [];
  const labelsAr: string[] = [];
  for (const spec of specs) {
    if (!USAGE_LABELS.has(normalized(spec.labelEn))) continue;
    if (!isTrue(spec.valueEn)) continue;
    labelsEn.push(spec.labelEn.trim());
    labelsAr.push((spec.labelAr || spec.labelEn).trim());
  }
  if (!labelsEn.length) return undefined;
  return { en: labelsEn.join(', '), ar: labelsAr.join('، ') };
}

function computerHighlights(
  map: Map<string, ItemSpec>
): Partial<Record<'processor' | 'memory' | 'storage' | 'screen', PdpHighlight>> {
  const highlights: Partial<
    Record<'processor' | 'memory' | 'storage' | 'screen', PdpHighlight>
  > = {};

  const family = readSpec(map, 'CPU Family');
  const model = readSpec(map, 'CPU Model');
  if (family || model) {
    highlights.processor = {
      en: mergeUnique([family?.en, model?.en]),
      ar: mergeUnique([family?.ar, model?.ar]),
    };
  }

  const ram = readSpec(map, 'RAM (GB)');
  const ramType = readSpec(map, 'RAM Type');
  if (ram || ramType) {
    highlights.memory = {
      en: mergeUnique([ram?.en, ramType?.en]),
      ar: mergeUnique([ram?.ar, ramType?.ar]),
    };
  }

  const storage = readSpec(map, 'Storage (GB)');
  const storageType = readSpec(map, 'Storage Type');
  if (storage || storageType) {
    highlights.storage = {
      en: mergeUnique([storage?.en, storageType?.en]),
      ar: mergeUnique([storage?.ar, storageType?.ar]),
    };
  }

  const screen = readSpec(map, 'Screen Size (in)');
  if (screen) highlights.screen = screen;

  return highlights;
}

export function getComputerHighlights(
  item: CatalogItem
): Partial<Record<'processor' | 'memory' | 'storage' | 'screen', PdpHighlight>> {
  return computerHighlights(specMap(item));
}

function computerKeySpecs(map: Map<string, ItemSpec>): PdpKeySpec[] {
  const rows: PdpKeySpec[] = [];
  const add = (
    id: string,
    labelEn: string,
    labelAr: string,
    value: PdpHighlight | undefined
  ) => {
    if (!value || (!value.en && !value.ar)) return;
    rows.push({
      id,
      labelEn,
      labelAr,
      valueEn: value.en,
      valueAr: value.ar,
    });
  };

  const highlights = computerHighlights(map);
  add('processor', 'Processor', 'المعالج', highlights.processor);
  add('memory', 'Memory', 'الذاكرة', highlights.memory);
  add('storage', 'Storage', 'التخزين', highlights.storage);

  const screen = readSpec(map, 'Screen Size (in)');
  const resolution = readSpec(map, 'Resolution');
  const panel = readSpec(map, 'Panel Type');
  const refresh = readSpec(map, 'Refresh Rate (Hz)');
  if (screen || resolution || panel || refresh) {
    add('display', 'Display', 'الشاشة', {
      en: joinParts([screen?.en, resolution?.en, panel?.en, refresh?.en]),
      ar: joinParts([screen?.ar, resolution?.ar, panel?.ar, refresh?.ar]),
    });
  }

  const integrated = readSpec(map, 'Integrated GPU Brand');
  const dedicatedBrand = readSpec(map, 'Dedicated GPU Brand');
  const dedicatedModel = readSpec(map, 'Dedicated GPU Model');
  if (dedicatedBrand || dedicatedModel) {
    add('graphics', 'Graphics', 'الرسوميات', {
      en: mergeUnique([dedicatedBrand?.en, dedicatedModel?.en]),
      ar: mergeUnique([dedicatedBrand?.ar, dedicatedModel?.ar]),
    });
  } else if (integrated) {
    add('graphics', 'Graphics', 'الرسوميات', {
      en: mergeUnique([integrated.en, 'integrated']),
      ar: mergeUnique([integrated.ar, 'مدمج']),
    });
  }

  add(
    'os',
    'Operating system',
    'نظام التشغيل',
    readSpec(map, 'Operating System')
  );
  add('condition', 'Condition', 'الحالة', readSpec(map, 'Condition'));
  add('bestFor', 'Best for', 'الأنسب لـ', getBestFor(Array.from(map.values())));

  return rows.slice(0, 8);
}

function monitorKeySpecs(map: Map<string, ItemSpec>): PdpKeySpec[] {
  const rows: PdpKeySpec[] = [];
  const add = (
    id: string,
    labelEn: string,
    labelAr: string,
    value: PdpHighlight | undefined
  ) => {
    if (!value) return;
    rows.push({ id, labelEn, labelAr, valueEn: value.en, valueAr: value.ar });
  };
  add('screen', 'Screen size', 'مقاس الشاشة', readSpec(map, 'Screen Size (in)'));
  add('resolution', 'Resolution', 'الدقة', readSpec(map, 'Resolution'));
  add('panel', 'Panel', 'اللوحة', readSpec(map, 'Panel Type'));
  add('refresh', 'Refresh rate', 'معدل التحديث', readSpec(map, 'Refresh Rate (Hz)'));
  add('response', 'Response time', 'زمن الاستجابة', readSpec(map, 'Response Time (ms)'));
  add('ports', 'Ports', 'المنافذ', readSpec(map, 'Ports'));
  return rows.slice(0, 8);
}

function printerKeySpecs(map: Map<string, ItemSpec>): PdpKeySpec[] {
  const rows: PdpKeySpec[] = [];
  const add = (
    id: string,
    labelEn: string,
    labelAr: string,
    value: PdpHighlight | undefined
  ) => {
    if (!value) return;
    rows.push({ id, labelEn, labelAr, valueEn: value.en, valueAr: value.ar });
  };
  add('technology', 'Print technology', 'تقنية الطباعة', readSpec(map, 'Technology'));
  add('colour', 'Colour / Mono', 'ملون / أحادي', readSpec(map, 'Print Colour'));
  add('function', 'Functions', 'الوظائف', readSpec(map, 'Function'));
  add('speed', 'Speed', 'السرعة', readSpec(map, 'Print Speed (ppm)'));
  add('paper', 'Paper size', 'مقاس الورق', readSpec(map, 'Max Paper Size'));

  const wifi = readSpec(map, 'Wi-Fi');
  const ethernet = readSpec(map, 'Ethernet');
  const bluetooth = readSpec(map, 'Bluetooth');
  const connections: string[] = [];
  if (wifi) connections.push('Wi-Fi');
  if (ethernet) connections.push('Ethernet');
  if (bluetooth) connections.push('Bluetooth');
  if (connections.length) {
    add('connectivity', 'Connectivity', 'الاتصال', {
      en: connections.join(' · '),
      ar: connections.join(' · '),
    });
  }

  add('ink', 'Ink / Toner', 'الحبر / التونر', readSpec(map, 'Consumable Type'));
  return rows.slice(0, 8);
}

function scannerKeySpecs(map: Map<string, ItemSpec>): PdpKeySpec[] {
  const rows: PdpKeySpec[] = [];
  const add = (
    id: string,
    labelEn: string,
    labelAr: string,
    value: PdpHighlight | undefined
  ) => {
    if (!value) return;
    rows.push({ id, labelEn, labelAr, valueEn: value.en, valueAr: value.ar });
  };
  add('mode', 'Scan mode', 'وضع المسح', readSpec(map, 'Scan Mode'));
  add('resolution', 'Resolution', 'الدقة', readSpec(map, 'Resolution'));
  add('speed', 'Speed', 'السرعة', readSpec(map, 'Scan Speed (ppm)'));
  add('paper', 'Paper size', 'مقاس الورق', readSpec(map, 'Max Paper Size'));

  const wifi = readSpec(map, 'Wi-Fi');
  const ethernet = readSpec(map, 'Ethernet');
  const bluetooth = readSpec(map, 'Bluetooth');
  const connections: string[] = [];
  if (wifi) connections.push('Wi-Fi');
  if (ethernet) connections.push('Ethernet');
  if (bluetooth) connections.push('Bluetooth');
  if (connections.length) {
    add('connectivity', 'Connectivity', 'الاتصال', {
      en: connections.join(' · '),
      ar: connections.join(' · '),
    });
  }
  return rows.slice(0, 8);
}

function consumableKeySpecs(map: Map<string, ItemSpec>): PdpKeySpec[] {
  const rows: PdpKeySpec[] = [];
  const add = (
    id: string,
    labelEn: string,
    labelAr: string,
    value: PdpHighlight | undefined
  ) => {
    if (!value) return;
    rows.push({ id, labelEn, labelAr, valueEn: value.en, valueAr: value.ar });
  };
  add(
    'printers',
    'Compatible printers',
    'الطابعات المتوافقة',
    readSpec(map, 'Compatible Printer Brand')
  );
  add('colour', 'Colour', 'اللون', readSpec(map, 'Colour'));
  add('yield', 'Page yield', 'عدد الصفحات', readSpec(map, 'Page Yield'));
  add('type', 'Type', 'النوع', readSpec(map, 'Consumable Type'));
  return rows.slice(0, 8);
}

function storageKeySpecs(map: Map<string, ItemSpec>): PdpKeySpec[] {
  const rows: PdpKeySpec[] = [];
  const add = (
    id: string,
    labelEn: string,
    labelAr: string,
    value: PdpHighlight | undefined
  ) => {
    if (!value) return;
    rows.push({ id, labelEn, labelAr, valueEn: value.en, valueAr: value.ar });
  };
  add('capacity', 'Capacity', 'السعة', readSpec(map, 'Capacity'));

  const typeFlags = [
    'SATA SSD',
    'NVMe SSD',
    'M.2 SSD',
    'HDD',
  ]
    .map((label) => readSpec(map, label))
    .filter((value): value is PdpHighlight => Boolean(value));
  if (typeFlags.length) {
    add('type', 'Type', 'النوع', {
      en: joinParts(typeFlags.map((flag) => flag.en)),
      ar: joinParts(typeFlags.map((flag) => flag.ar)),
    });
  }

  add('interface', 'Interface', 'الواجهة', readSpec(map, 'Interface'));
  add('form', 'Form factor', 'مقاس القطعة', readSpec(map, 'Form Factor'));
  const read = readSpec(map, 'Read Speed (MB/s)');
  const write = readSpec(map, 'Write Speed (MB/s)');
  if (read || write) {
    add('speed', 'Read / Write speed', 'سرعة القراءة / الكتابة', {
      en: joinParts(['R ' + (read?.en || ''), 'W ' + (write?.en || '')]),
      ar: joinParts(['ق ' + (read?.ar || ''), 'ك ' + (write?.ar || '')]),
    });
  }
  return rows.slice(0, 8);
}

function networkingKeySpecs(map: Map<string, ItemSpec>): PdpKeySpec[] {
  const rows: PdpKeySpec[] = [];
  const add = (
    id: string,
    labelEn: string,
    labelAr: string,
    value: PdpHighlight | undefined
  ) => {
    if (!value) return;
    rows.push({ id, labelEn, labelAr, valueEn: value.en, valueAr: value.ar });
  };
  add('type', 'Device type', 'نوع الجهاز', readSpec(map, 'Device Type'));
  add(
    'wifi',
    'Wi-Fi standard',
    'معيار واي فاي',
    readSpec(map, 'Wi-Fi Standard')
  );
  add('ports', 'Ports', 'المنافذ', readSpec(map, 'Ethernet Ports'));
  add(
    'speed',
    'Speed',
    'السرعة',
    readSpec(map, 'Port Speed') ?? readSpec(map, 'Max Speed (Mbps)')
  );
  return rows.slice(0, 8);
}

function peripheralKeySpecs(
  map: Map<string, ItemSpec>,
  groupName?: string
): PdpKeySpec[] {
  const rows: PdpKeySpec[] = [];
  const add = (
    id: string,
    labelEn: string,
    labelAr: string,
    value: PdpHighlight | undefined
  ) => {
    if (!value) return;
    rows.push({ id, labelEn, labelAr, valueEn: value.en, valueAr: value.ar });
  };

  add('type', 'Type', 'النوع', groupName ? { en: groupName, ar: groupName } : undefined);
  add('connection', 'Connection', 'الاتصال', readSpec(map, 'Connectivity'));

  const name = (groupName || '').toLowerCase();
  if (name.includes('mouse')) {
    add('dpi', 'Max DPI', 'أقصى دقة', readSpec(map, 'Max DPI'));
    add('polling', 'Polling rate', 'معدل الاستقصاء', readSpec(map, 'Polling Rate (Hz)'));
  } else if (name.includes('keyboard')) {
    add(
      'switches',
      'Switches & actuation',
      'المفاتيح والاستجابة',
      readSpec(map, 'Switches & Actuation') ?? readSpec(map, 'Switch Type')
    );
    add('size', 'Form factor', 'المقاس', readSpec(map, 'Form Factor (Size)'));
  } else {
    const wireless = readSpec(map, 'Wireless');
    const bluetooth = readSpec(map, 'Bluetooth');
    const flags: string[] = [];
    if (wireless) flags.push('Wireless');
    if (bluetooth) flags.push('Bluetooth');
    if (flags.length) {
      add('wireless', 'Wireless', 'لاسلكي', {
        en: flags.join(' · '),
        ar: flags.join(' · '),
      });
    }
  }
  return rows.slice(0, 8);
}

function otherKeySpecs(item: CatalogItem): PdpKeySpec[] {
  const rows: PdpKeySpec[] = [];
  for (const spec of item.specs) {
    if (rows.length >= 8) break;
    const valueEn = (spec.valueEn || '').trim();
    const valueAr = (spec.valueAr || '').trim() || valueEn;
    if (!valueEn && !valueAr) continue;
    const label = cleanLabel(spec);
    rows.push({
      id: normalized(spec.labelEn),
      labelEn: label.labelEn,
      labelAr: label.labelAr,
      valueEn: valueEn || valueAr,
      valueAr,
    });
  }
  return rows;
}

export function getPdpKeySpecs(
  item: CatalogItem,
  primaryGroupName?: string
): PdpKeySpec[] {
  const map = specMap(item);
  const group = getPdpGroup(item);
  switch (group) {
    case 'computer':
      return computerKeySpecs(map);
    case 'monitor':
      return monitorKeySpecs(map);
    case 'printer':
      return printerKeySpecs(map);
    case 'scanner':
      return scannerKeySpecs(map);
    case 'consumable':
      return consumableKeySpecs(map);
    case 'storage':
      return storageKeySpecs(map);
    case 'networking':
      return networkingKeySpecs(map);
    case 'peripheral':
      return peripheralKeySpecs(map, primaryGroupName);
    default:
      return otherKeySpecs(item);
  }
}

export function getPdpSpecSections(item: CatalogItem): PdpSpecSection[] {
  const group = getPdpGroup(item);
  const buckets = new Map<PdpSectionId, PdpSpecRow[]>();
  const seen = new Set<string>();

  for (const spec of item.specs) {
    if (group === 'computer' && USAGE_LABELS.has(normalized(spec.labelEn))) {
      continue;
    }
    const valueEn = (spec.valueEn || '').trim();
    const valueAr = (spec.valueAr || '').trim() || valueEn;
    if (!valueEn && !valueAr) continue;

    const section = sectionForLabel(spec.labelEn, group);
    const label = cleanLabel(spec);
    const duplicateKey = `${section}:${normalized(label.labelEn)}`;
    if (seen.has(duplicateKey)) continue;
    seen.add(duplicateKey);

    const bucket = buckets.get(section) || [];
    bucket.push({
      labelEn: label.labelEn,
      labelAr: label.labelAr,
      valueEn: valueEn || valueAr,
      valueAr,
    });
    buckets.set(section, bucket);
  }

  if (group === 'computer') {
    const bestFor = getBestFor(item.specs);
    if (bestFor) {
      const usage = buckets.get('usage') || [];
      usage.push({
        labelEn: 'Best for',
        labelAr: 'الأنسب لـ',
        valueEn: bestFor.en,
        valueAr: bestFor.ar,
      });
      buckets.set('usage', usage);
    }
  }

  return SECTION_ORDER.map((id) => ({
    id,
    labelEn: SECTION_TITLES[id].en,
    labelAr: SECTION_TITLES[id].ar,
    rows: buckets.get(id) || [],
  })).filter((section) => section.rows.length > 0);
}
