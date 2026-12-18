import type { CatalogItem } from '../types/store';
import { CATEGORY_LABELS } from './i18n';
import { resolveItemGroup } from './itemGroupHelpers';

export interface SearchHit {
  item: CatalogItem;
  score: number;
  matchedField: string;
}

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // Strip Arabic diacritics
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .trim();
}

/**
 * High-performance in-memory weighted bilingual search (<20ms).
 * Indexes SKU, EN/AR titles, brands, ERPNext Item Groups, category labels, and technical spec tables.
 */
export function searchCatalog(
  catalog: CatalogItem[],
  rawQuery: string,
  limit = 12
): SearchHit[] {
  const query = normalizeText(rawQuery);
  if (!query) return [];

  const tokens = query.split(/\s+/).filter(Boolean);
  const hits: SearchHit[] = [];

  for (const item of catalog) {
    const sku = normalizeText(item.itemCode);
    const nameEn = normalizeText(item.nameEn);
    const nameAr = normalizeText(item.nameAr);
    const brand = normalizeText(item.brand);
    const catEn = normalizeText(CATEGORY_LABELS[item.category].en);
    const catAr = normalizeText(CATEGORY_LABELS[item.category].ar);
    const resolvedGroup = resolveItemGroup(item);
    const itemGroupBlob = normalizeText(
      [
        item.itemGroup,
        resolvedGroup?.erpGroupName,
        resolvedGroup?.nameEn,
        resolvedGroup?.nameAr,
        resolvedGroup?.parentGroup,
      ]
        .filter(Boolean)
        .join(' ')
    );
    const specsBlob = normalizeText(
      item.specs
        .map((s) => `${s.labelEn} ${s.valueEn} ${s.labelAr} ${s.valueAr}`)
        .join(' ')
    );
    const compatBlob = normalizeText(
      [
        item.compatibility.socket,
        item.compatibility.chipset,
        item.compatibility.ramType,
        item.compatibility.formFactor,
        item.compatibility.interface,
      ]
        .filter(Boolean)
        .join(' ')
    );

    let score = 0;
    let matchedField = '';
    let allTokensMatched = true;

    for (const token of tokens) {
      let tokenScore = 0;

      if (sku === token) {
        tokenScore = 130;
        matchedField = item.itemCode;
      } else if (sku.includes(token)) {
        tokenScore = 95;
        matchedField = item.itemCode;
      } else if (nameEn.includes(token) || nameAr.includes(token)) {
        tokenScore = 80;
        matchedField = matchedField || 'Model';
      } else if (brand.includes(token)) {
        tokenScore = 65;
        matchedField = matchedField || item.brand;
      } else if (itemGroupBlob.includes(token)) {
        tokenScore = 55;
        matchedField =
          matchedField || resolvedGroup?.erpGroupName || CATEGORY_LABELS[item.category].en;
      } else if (catEn.includes(token) || catAr.includes(token)) {
        tokenScore = 50;
        matchedField = matchedField || CATEGORY_LABELS[item.category].en;
      } else if (compatBlob.includes(token)) {
        tokenScore = 45;
        matchedField = matchedField || token.toUpperCase();
      } else if (specsBlob.includes(token)) {
        tokenScore = 35;
        matchedField = matchedField || 'Spec';
      }

      if (tokenScore === 0) {
        allTokensMatched = false;
        break;
      }
      score += tokenScore;
    }

    if (allTokensMatched && score > 0) {
      if (item.stockQty > 0) score += 5;
      hits.push({ item, score, matchedField });
    }
  }

  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}
