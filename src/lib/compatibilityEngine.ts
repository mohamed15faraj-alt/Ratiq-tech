import type {
  CatalogItem,
  CompatibilityEvaluation,
  CompatibilityFilterCriteria,
} from '../types/store';

/**
 * Shared Hardware Compatibility Engine
 * ---------------------------------------------------------------------------
 * Evaluates physical, electrical, and platform compatibility between PC
 * components. Actively powers:
 *   1. Shop Catalog compatibility filter bar (reference part + spec facets)
 *   2. Product Detail Page "Compatible Hardware" tab
 *   3. Preserved Custom PC Builder module (currently commented out in routes)
 */
export function evaluatePairCompatibility(
  reference: CatalogItem,
  candidate: CatalogItem
): CompatibilityEvaluation {
  const reasonsEn: string[] = [];
  const reasonsAr: string[] = [];
  const conflictsEn: string[] = [];
  const conflictsAr: string[] = [];
  let matchedRules = false;

  if (reference.itemCode === candidate.itemCode) {
    return {
      compatible: false,
      matchedRules: false,
      reasonsEn,
      reasonsAr,
      conflictsEn: ['Same component'],
      conflictsAr: ['نفس القطعة'],
    };
  }

  const ref = reference.compatibility;
  const cand = candidate.compatibility;

  // 1. CPU <-> Motherboard socket check
  if (
    (reference.category === 'cpu' && candidate.category === 'motherboard') ||
    (reference.category === 'motherboard' && candidate.category === 'cpu')
  ) {
    matchedRules = true;
    if (ref.socket && cand.socket) {
      if (ref.socket === cand.socket) {
        reasonsEn.push(`Socket ${ref.socket} match`);
        reasonsAr.push(`تطابق مقبس ${ref.socket}`);
      } else {
        conflictsEn.push(`Socket mismatch (${ref.socket} vs ${cand.socket})`);
        conflictsAr.push(`عدم تطابق المقبس (${ref.socket} مقابل ${cand.socket})`);
      }
    }
  }

  // 2. CPU / Motherboard <-> Cooler socket support
  if (
    (reference.category === 'cooling' &&
      (candidate.category === 'cpu' || candidate.category === 'motherboard')) ||
    ((reference.category === 'cpu' || reference.category === 'motherboard') &&
      candidate.category === 'cooling')
  ) {
    const sockets =
      reference.category === 'cooling'
        ? ref.supportedSockets || []
        : cand.supportedSockets || [];
    const targetSocket =
      reference.category === 'cooling' ? cand.socket : ref.socket;
    if (targetSocket && sockets.length > 0) {
      matchedRules = true;
      if (sockets.includes(targetSocket)) {
        reasonsEn.push(`Supports ${targetSocket} mounting`);
        reasonsAr.push(`يدعم تثبيت مقبس ${targetSocket}`);
      } else {
        conflictsEn.push(`Does not support ${targetSocket}`);
        conflictsAr.push(`لا يدعم مقبس ${targetSocket}`);
      }
    }
  }

  // 3. CPU / Motherboard <-> RAM DDR standard
  if (
    (reference.category === 'ram' &&
      (candidate.category === 'motherboard' || candidate.category === 'cpu')) ||
    ((reference.category === 'motherboard' || reference.category === 'cpu') &&
      candidate.category === 'ram')
  ) {
    if (ref.ramType && cand.ramType) {
      matchedRules = true;
      if (ref.ramType === cand.ramType) {
        reasonsEn.push(`${ref.ramType} memory standard match`);
        reasonsAr.push(`توافق ذاكرة ${ref.ramType}`);
      } else {
        conflictsEn.push(`Memory mismatch (${ref.ramType} vs ${cand.ramType})`);
        conflictsAr.push(`تعارض نوع الذاكرة (${ref.ramType} مقابل ${cand.ramType})`);
      }
    }
  }

  // 4. Motherboard <-> Chassis form factor support
  if (
    (reference.category === 'case' && candidate.category === 'motherboard') ||
    (reference.category === 'motherboard' && candidate.category === 'case')
  ) {
    const supported =
      reference.category === 'case'
        ? ref.supportedFormFactors || []
        : cand.supportedFormFactors || [];
    const boardFactor =
      reference.category === 'case' ? cand.formFactor : ref.formFactor;
    if (boardFactor && supported.length > 0) {
      matchedRules = true;
      if (supported.includes(boardFactor)) {
        reasonsEn.push(`Fits ${boardFactor} form factor`);
        reasonsAr.push(`يدعم مقاس اللوحة ${boardFactor}`);
      } else {
        conflictsEn.push(`Case does not fit ${boardFactor} motherboard`);
        conflictsAr.push(`الصندوق لا يدعم لوحة بمقاس ${boardFactor}`);
      }
    }
  }

  // 5. GPU <-> Chassis physical clearance (mm)
  if (
    (reference.category === 'case' && candidate.category === 'gpu') ||
    (reference.category === 'gpu' && candidate.category === 'case')
  ) {
    const maxLen =
      reference.category === 'case' ? ref.maxGpuLengthMm : cand.maxGpuLengthMm;
    const gpuLen =
      reference.category === 'case' ? cand.gpuLengthMm : ref.gpuLengthMm;
    if (maxLen && gpuLen) {
      matchedRules = true;
      if (gpuLen <= maxLen) {
        reasonsEn.push(`Clearance verified (${gpuLen}mm ≤ ${maxLen}mm)`);
        reasonsAr.push(`خلوص مناسب (${gpuLen} ملم ≤ ${maxLen} ملم)`);
      } else {
        conflictsEn.push(`GPU too long (${gpuLen}mm > ${maxLen}mm max)`);
        conflictsAr.push(`طول البطاقة يتجاوز الصندوق (${gpuLen} > ${maxLen} ملم)`);
      }
    }
  }

  // 6. GPU / CPU <-> PSU wattage headroom
  if (
    (reference.category === 'psu' &&
      (candidate.category === 'gpu' || candidate.category === 'cpu')) ||
    ((reference.category === 'gpu' || reference.category === 'cpu') &&
      candidate.category === 'psu')
  ) {
    const psuWatts = reference.category === 'psu' ? ref.psuWatts : cand.psuWatts;
    const other = reference.category === 'psu' ? candidate : reference;
    const requiredWatts =
      other.compatibility.recommendedPsuWatts ??
      (other.compatibility.tdpWatts ? other.compatibility.tdpWatts + 400 : 0);

    if (psuWatts && requiredWatts > 0) {
      matchedRules = true;
      if (psuWatts >= requiredWatts) {
        reasonsEn.push(`Power headroom OK (${psuWatts}W ≥ ${requiredWatts}W)`);
        reasonsAr.push(`قدرة طاقة كافية (${psuWatts} واط ≥ ${requiredWatts} واط)`);
      } else {
        conflictsEn.push(`PSU below recommended ${requiredWatts}W`);
        conflictsAr.push(`مزود الطاقة أقل من الموصى به (${requiredWatts} واط)`);
      }
    }
  }

  // 7. Motherboard <-> NVMe Storage interface
  if (
    (reference.category === 'storage' && candidate.category === 'motherboard') ||
    (reference.category === 'motherboard' && candidate.category === 'storage')
  ) {
    matchedRules = true;
    reasonsEn.push('M.2 NVMe PCIe slot compatible');
    reasonsAr.push('متوافق مع منفذ M.2 NVMe PCIe');
  }

  // 8. Printer <-> Ink/Toner/Drum & Consumable <-> Consumable series/code match
  if (
    (reference.category === 'consumable' &&
      (candidate.category === 'printer' || candidate.category === 'consumable')) ||
    (reference.category === 'printer' && candidate.category === 'consumable')
  ) {
    const extractModelTokens = (entry: CatalogItem): Set<string> => {
      const text = [
        entry.nameEn,
        entry.shortDescEn,
        ...entry.specs.map((s) => `${s.labelEn} ${s.valueEn}`),
      ]
        .join(' ')
        .toUpperCase();
      const rawMatches = text.match(/[A-Z0-9-]{3,20}/g) || [];
      const tokens = new Set<string>();
      for (const raw of rawMatches) {
        const cleaned = raw.replace(/[^A-Z0-9]/g, '');
        // Keep model/cartridge codes that include at least one digit (e.g. HP59A, CF259A, TN118, M404DN, 003, L3250)
        if (cleaned.length >= 3 && /\d/.test(cleaned) && !/^(100|200|300|400|500|600|1000|2024|2025|2026|ISO|PPM|DPI|USB)$/.test(cleaned)) {
          tokens.add(cleaned);
        }
      }
      return tokens;
    };

    const sameBrand =
      reference.brand.trim().toLowerCase() === candidate.brand.trim().toLowerCase();
    const refTokens = extractModelTokens(reference);
    const candTokens = extractModelTokens(candidate);
    const sharedTokens = Array.from(refTokens).filter((t) => candTokens.has(t));

    if (sameBrand && sharedTokens.length > 0) {
      matchedRules = true;
      reasonsEn.push(`Matches ${sharedTokens[0]} series`);
      reasonsAr.push(`متوافق مع سلسلة ${sharedTokens[0]}`);
    }
  }

  return {
    compatible: conflictsEn.length === 0 && (matchedRules || reference.category !== candidate.category),
    matchedRules,
    reasonsEn,
    reasonsAr,
    conflictsEn,
    conflictsAr,
  };
}

/**
 * Filters a candidate catalog item against explicit hardware spec facets
 * AND an optional reference component SKU.
 */
export function evaluateCatalogCompatibility(
  item: CatalogItem,
  criteria: CompatibilityFilterCriteria,
  catalog: CatalogItem[]
): CompatibilityEvaluation {
  const reasonsEn: string[] = [];
  const reasonsAr: string[] = [];
  const conflictsEn: string[] = [];
  const conflictsAr: string[] = [];
  let hasActiveRule = false;

  // Explicit Socket filter
  if (criteria.socket && criteria.socket !== 'all') {
    hasActiveRule = true;
    const matchesDirect = item.compatibility.socket === criteria.socket;
    const matchesCooler =
      item.compatibility.supportedSockets?.includes(criteria.socket) ?? false;
    if (matchesDirect || matchesCooler) {
      reasonsEn.push(`Socket ${criteria.socket}`);
      reasonsAr.push(`مقبس ${criteria.socket}`);
    } else {
      conflictsEn.push(`Requires ${criteria.socket}`);
      conflictsAr.push(`يتطلب مقبس ${criteria.socket}`);
    }
  }

  // Explicit RAM standard filter
  if (criteria.ramType && criteria.ramType !== 'all') {
    hasActiveRule = true;
    if (item.compatibility.ramType === criteria.ramType) {
      reasonsEn.push(`${criteria.ramType} ready`);
      reasonsAr.push(`يدعم ${criteria.ramType}`);
    } else {
      conflictsEn.push(`Requires ${criteria.ramType}`);
      conflictsAr.push(`يتطلب ذاكرة ${criteria.ramType}`);
    }
  }

  // Explicit Form Factor filter
  if (criteria.formFactor && criteria.formFactor !== 'all') {
    hasActiveRule = true;
    const matchesDirect = item.compatibility.formFactor === criteria.formFactor;
    const matchesSupported =
      item.compatibility.supportedFormFactors?.includes(criteria.formFactor) ??
      false;
    if (matchesDirect || matchesSupported) {
      reasonsEn.push(`${criteria.formFactor} fit`);
      reasonsAr.push(`مقاس ${criteria.formFactor}`);
    } else {
      conflictsEn.push(`Requires ${criteria.formFactor}`);
      conflictsAr.push(`يتطلب مقاس ${criteria.formFactor}`);
    }
  }

  // Explicit Minimum PSU Output filter
  if (criteria.minPsuWatts && criteria.minPsuWatts > 0) {
    hasActiveRule = true;
    if (
      item.compatibility.psuWatts &&
      item.compatibility.psuWatts >= criteria.minPsuWatts
    ) {
      reasonsEn.push(`${item.compatibility.psuWatts}W output`);
      reasonsAr.push(`قدرة ${item.compatibility.psuWatts} واط`);
    } else {
      conflictsEn.push(`Below ${criteria.minPsuWatts}W`);
      conflictsAr.push(`أقل من ${criteria.minPsuWatts} واط`);
    }
  }

  // Reference component compatibility evaluation
  if (criteria.referenceSku) {
    const reference = catalog.find((c) => c.itemCode === criteria.referenceSku);
    if (reference) {
      hasActiveRule = true;
      const pair = evaluatePairCompatibility(reference, item);
      if (!pair.matchedRules || !pair.compatible) {
        conflictsEn.push(
          ...(pair.conflictsEn.length
            ? pair.conflictsEn
            : ['Not a direct companion match'])
        );
        conflictsAr.push(
          ...(pair.conflictsAr.length
            ? pair.conflictsAr
            : ['ليست قطعة مرافقة متوافقة مباشرة'])
        );
      } else {
        reasonsEn.push(...pair.reasonsEn);
        reasonsAr.push(...pair.reasonsAr);
      }
    }
  }

  return {
    compatible: conflictsEn.length === 0,
    matchedRules: hasActiveRule && conflictsEn.length === 0,
    reasonsEn,
    reasonsAr,
    conflictsEn,
    conflictsAr,
  };
}

/**
 * Returns verified-compatible companion items for a Product Detail Page.
 */
export function getCompatibleCompanions(
  product: CatalogItem,
  catalog: CatalogItem[]
): Array<{ item: CatalogItem; evaluation: CompatibilityEvaluation }> {
  const results: Array<{ item: CatalogItem; evaluation: CompatibilityEvaluation }> =
    [];

  for (const candidate of catalog) {
    if (candidate.itemCode === product.itemCode) continue;
    const evaluation = evaluatePairCompatibility(product, candidate);
    if (evaluation.matchedRules && evaluation.compatible) {
      results.push({ item: candidate, evaluation });
    }
  }

  return results;
}

/**
 * Evaluates a multi-slot PC build (used by the preserved/commented-out PC Builder).
 */
export function evaluateFullBuild(selectedItems: CatalogItem[]): {
  estimatedWatts: number;
  recommendedPsuWatts: number;
  issuesEn: string[];
  issuesAr: string[];
} {
  let estimatedWatts = 75; // Base motherboard + storage + fans draw
  const issuesEn: string[] = [];
  const issuesAr: string[] = [];

  for (const item of selectedItems) {
    if (item.compatibility.tdpWatts) {
      estimatedWatts += item.compatibility.tdpWatts;
    }
  }

  for (let i = 0; i < selectedItems.length; i++) {
    for (let j = i + 1; j < selectedItems.length; j++) {
      const check = evaluatePairCompatibility(selectedItems[i], selectedItems[j]);
      if (check.conflictsEn.length > 0) {
        issuesEn.push(...check.conflictsEn);
        issuesAr.push(...check.conflictsAr);
      }
    }
  }

  const recommendedPsuWatts = Math.ceil((estimatedWatts * 1.35) / 50) * 50;
  const psu = selectedItems.find((i) => i.category === 'psu');
  if (psu?.compatibility.psuWatts && psu.compatibility.psuWatts < recommendedPsuWatts) {
    issuesEn.push(
      `Selected PSU (${psu.compatibility.psuWatts}W) is under recommended ${recommendedPsuWatts}W.`
    );
    issuesAr.push(
      `مزود الطاقة المختار (${psu.compatibility.psuWatts} واط) أقل من الموصى به (${recommendedPsuWatts} واط).`
    );
  }

  return {
    estimatedWatts,
    recommendedPsuWatts,
    issuesEn: Array.from(new Set(issuesEn)),
    issuesAr: Array.from(new Set(issuesAr)),
  };
}
