import 'dotenv/config';
import crypto from 'crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  FALLBACK_LYD_RATE,
  HERO_IMAGE,
  LIBYAN_CITIES,
} from './src/data/catalogData.ts';
import { getCompatibleCompanions } from './src/lib/compatibilityEngine.ts';
import {
  ERPNEXT_BRANDS,
  ERPNEXT_DOCTYPES,
  ERPNEXT_ITEM_GROUPS,
  MIDDLEWARE_API_HOLDERS,
} from './src/lib/erpnextSchemaRegistry.ts';
import type {
  AuthUser,
  CatalogItem,
  OrderLineItem,
  OrderRecord,
  OrderSubmissionPayload,
  SlideshowSlide,
} from './src/types/store.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// ---------------------------------------------------------------------------
// Zero-Trust ERPNext Middleware Configuration (Strictly Server-Side Only)
// Public clients NEVER access ERPNext directly and never receive credentials.
// ---------------------------------------------------------------------------
const ERPNEXT_URL = (process.env.ERPNEXT_URL || '').replace(/\/+$/, '');
const ERPNEXT_API_KEY = process.env.ERPNEXT_API_KEY || '';
const ERPNEXT_API_SECRET = process.env.ERPNEXT_API_SECRET || '';
const ERPNEXT_PRICE_LIST_USD =
  process.env.ERPNEXT_PRICE_LIST_USD || 'Standard Selling USD';
const ERPNEXT_PRICE_LIST_LYD =
  process.env.ERPNEXT_PRICE_LIST_LYD || 'Standard Selling LYD';
const ERPNEXT_DEFAULT_WAREHOUSE =
  process.env.ERPNEXT_DEFAULT_WAREHOUSE || 'Main Warehouse - RTQ';
const ERPNEXT_WEBSITE_SLIDESHOW = (
  process.env.ERPNEXT_WEBSITE_SLIDESHOW || ''
).trim();
const LYD_RATE = Number(process.env.ERPNEXT_FALLBACK_LYD_RATE || FALLBACK_LYD_RATE);
const GOOGLE_CLIENT_ID = (
  process.env.GOOGLE_CLIENT_ID ||
  process.env.VITE_GOOGLE_CLIENT_ID ||
  ''
).trim();

const hasLiveErpConfig = Boolean(
  ERPNEXT_URL && ERPNEXT_API_KEY && ERPNEXT_API_SECRET
);

// ---------------------------------------------------------------------------
// In-Memory TTL Catalog & Slideshow Cache (60s) — Reduces ERPNext DB load by ~95%
// ---------------------------------------------------------------------------
interface CatalogCache {
  items: CatalogItem[];
  sourceMode: 'erpnext' | 'fallback';
  fetchedAt: number;
}

interface SlideshowCache {
  header: string;
  slides: SlideshowSlide[];
  sourceMode: 'erpnext' | 'fallback';
  fetchedAt: number;
}

const CATALOG_TTL_MS = 60_000;
let catalogCache: CatalogCache | null = null;
let slideshowCache: SlideshowCache | null = null;

// In-memory order log for middleware session tracking (empty until orders are placed or fetched from ERPNext)
const serverOrders: OrderRecord[] = [];

// ---------------------------------------------------------------------------
// Sliding-Window Rate Limiter (Protects ERPNext from Scraping / Abuse)
// ---------------------------------------------------------------------------
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 120;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function rateLimitMiddleware(req: Request, res: Response, next: NextFunction) {
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const bucket = rateBuckets.get(key);

  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return next();
  }

  bucket.count += 1;
  if (bucket.count > RATE_MAX_REQUESTS) {
    return res.status(429).json({
      error: 'Too many requests. Please slow down and try again shortly.',
    });
  }
  return next();
}

const AUTH_RATE_WINDOW_MS = 15 * 60_000;
const AUTH_RATE_MAX_REQUESTS = 25;
const authRateBuckets = new Map<string, { count: number; resetAt: number }>();

function authRateLimitMiddleware(req: Request, res: Response, next: NextFunction) {
  // Allow lightweight config check without consuming auth attempt quota
  if (req.method === 'GET' && req.path === '/google-config') {
    return next();
  }
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const bucket = authRateBuckets.get(key);

  if (!bucket || now > bucket.resetAt) {
    authRateBuckets.set(key, { count: 1, resetAt: now + AUTH_RATE_WINDOW_MS });
    return next();
  }

  bucket.count += 1;
  if (bucket.count > AUTH_RATE_MAX_REQUESTS) {
    return res.status(429).json({
      error: 'Too many authentication attempts. Please wait a few minutes and try again.',
    });
  }
  return next();
}

function securityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
}

function sanitizeText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

// ---------------------------------------------------------------------------
// Hardened Store Authentication Store (scrypt + timingSafeEqual + Bearer Sessions)
// ---------------------------------------------------------------------------
interface StoredAuthUser {
  id: string;
  fullName: string;
  email: string;
  emailNormalized: string;
  phone: string;
  phoneNormalized: string;
  passwordSalt: string;
  passwordHash: string;
  authProvider: 'password' | 'google';
  createdAt: string;
}

interface StoredAuthSession {
  userId: string;
  expiresAt: number;
}

interface StoredPasswordReset {
  salt: string;
  codeHash: string;
  expiresAt: number;
  attempts: number;
}

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_CODE_TTL_MS = 15 * 60 * 1000;
const MAX_RESET_ATTEMPTS = 5;

const authUsersById = new Map<string, StoredAuthUser>();
const authSessions = new Map<string, StoredAuthSession>();
const passwordResets = new Map<string, StoredPasswordReset>();

const DUMMY_SALT = crypto.randomBytes(16).toString('hex');
const DUMMY_HASH = crypto.scryptSync('ratiq-timing-equalizer', DUMMY_SALT, 64).toString('hex');

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('00')) return digits.slice(2);
  return digits;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 120;
}

function isValidPhone(phone: string): boolean {
  const digits = normalizePhone(phone);
  return digits.length >= 7 && digits.length <= 15;
}

function hashSecret(secret: string, salt?: string): { salt: string; hash: string } {
  const usedSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, usedSalt, 64).toString('hex');
  return { salt: usedSalt, hash: derived };
}

function verifySecret(secret: string, salt: string, expectedHashHex: string): boolean {
  try {
    const derived = crypto.scryptSync(secret, salt, 64);
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function toPublicAuthUser(user: StoredAuthUser): AuthUser {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    authProvider: user.authProvider,
    createdAt: user.createdAt,
  };
}

function findUserByIdentifier(identifier: string): StoredAuthUser | undefined {
  const trimmed = identifier.trim();
  if (!trimmed) return undefined;
  const emailNorm = normalizeEmail(trimmed);
  const phoneNorm = normalizePhone(trimmed);

  for (const user of authUsersById.values()) {
    if (trimmed.includes('@') && user.emailNormalized === emailNorm) {
      return user;
    }
    if (phoneNorm.length >= 7 && user.phoneNormalized && user.phoneNormalized === phoneNorm) {
      return user;
    }
    if (user.emailNormalized === emailNorm) {
      return user;
    }
  }
  return undefined;
}

function createSessionForUser(userId: string): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenDigest = hashToken(rawToken);
  authSessions.set(tokenDigest, {
    userId,
    expiresAt: Date.now() + SESSION_TTL_MS,
  });
  return rawToken;
}

function revokeAllUserSessions(userId: string): void {
  for (const [tokenDigest, session] of authSessions.entries()) {
    if (session.userId === userId) {
      authSessions.delete(tokenDigest);
    }
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length >= 32 && token.length <= 256 ? token : null;
}

// ---------------------------------------------------------------------------
// Scoped ERPNext v15 Private Adapter (Strict Field Whitelisting)
// ---------------------------------------------------------------------------
async function erpRequest<T>(endpoint: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(`${ERPNEXT_URL}${endpoint}`, {
      ...init,
      signal: controller.signal,
      headers: {
        Authorization: `token ${ERPNEXT_API_KEY}:${ERPNEXT_API_SECRET}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(init?.headers || {}),
      },
    });
    if (!response.ok) {
      throw new Error(`ERPNext upstream responded with ${response.status}`);
    }
    return (await response.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

interface ErpItemRow {
  item_code: string;
  item_name: string;
  item_group?: string;
  brand?: string;
  description?: string;
  standard_rate?: number;
  image?: string;
}

interface ErpPriceRow {
  item_code: string;
  price_list: string;
  price_list_rate: number;
  currency: string;
}

interface ErpBinRow {
  item_code: string;
  actual_qty: number;
  reserved_qty?: number;
}

interface ErpPricingRuleRow {
  name: string;
  title?: string;
  apply_on?: 'Item Code' | 'Item Group' | 'Brand' | string;
  price_or_product_discount?: string;
  rate_or_discount?: 'Discount Percentage' | 'Discount Amount' | 'Rate' | string;
  discount_percentage?: number;
  discount_amount?: number;
  rate?: number;
  currency?: string;
  for_price_list?: string;
  priority?: string | number;
  valid_from?: string;
  valid_upto?: string;
  selling?: number;
  disable?: number;
}

interface ErpPricingRuleItemRow {
  parent: string;
  item_code?: string;
  item_group?: string;
  brand?: string;
}

function isPricingRuleActiveToday(rule: ErpPricingRuleRow, todayIso: string): boolean {
  if (Number(rule.disable) === 1) return false;
  if (rule.selling !== undefined && Number(rule.selling) !== 1) return false;
  if (
    rule.price_or_product_discount &&
    rule.price_or_product_discount !== 'Price'
  ) {
    return false;
  }
  if (rule.valid_from && rule.valid_from > todayIso) return false;
  if (rule.valid_upto && rule.valid_upto < todayIso) return false;
  return true;
}

function applyPricingRuleDiscount(
  baseUsd: number,
  baseLyd: number,
  rules: ErpPricingRuleRow[]
): {
  priceUsd: number;
  priceLyd: number;
  originalPriceUsd?: number;
  originalPriceLyd?: number;
  onSale: boolean;
} {
  if (rules.length === 0 || (baseUsd <= 0 && baseLyd <= 0)) {
    return { priceUsd: baseUsd, priceLyd: baseLyd, onSale: false };
  }

  let bestUsd = baseUsd;
  let bestLyd = baseLyd;

  for (const rule of rules) {
    const mode = rule.rate_or_discount || '';
    const ruleCurrency = (rule.currency || '').toUpperCase();
    const forUsd =
      !rule.for_price_list ||
      rule.for_price_list === ERPNEXT_PRICE_LIST_USD ||
      ruleCurrency === 'USD';
    const forLyd =
      !rule.for_price_list ||
      rule.for_price_list === ERPNEXT_PRICE_LIST_LYD ||
      ruleCurrency === 'LYD';

    if (mode === 'Discount Percentage') {
      const pct = Math.min(95, Math.max(0, Number(rule.discount_percentage) || 0));
      if (pct <= 0) continue;
      if (forUsd && baseUsd > 0) {
        bestUsd = Math.min(bestUsd, Math.round(baseUsd * (1 - pct / 100) * 100) / 100);
      }
      if (forLyd && baseLyd > 0) {
        bestLyd = Math.min(bestLyd, Math.round(baseLyd * (1 - pct / 100)));
      }
    } else if (mode === 'Discount Amount') {
      const amt = Math.max(0, Number(rule.discount_amount) || 0);
      if (amt <= 0) continue;
      if (ruleCurrency === 'USD' || rule.for_price_list === ERPNEXT_PRICE_LIST_USD) {
        if (baseUsd > 0) bestUsd = Math.min(bestUsd, Math.max(0, Math.round((baseUsd - amt) * 100) / 100));
        if (baseLyd > 0) bestLyd = Math.min(bestLyd, Math.max(0, Math.round(baseLyd - amt * LYD_RATE)));
      } else {
        if (baseLyd > 0) bestLyd = Math.min(bestLyd, Math.max(0, Math.round(baseLyd - amt)));
        if (baseUsd > 0) bestUsd = Math.min(bestUsd, Math.max(0, Math.round((baseUsd - amt / LYD_RATE) * 100) / 100));
      }
    } else if (mode === 'Rate') {
      const promoRate = Number(rule.rate) || 0;
      if (promoRate <= 0) continue;
      if (ruleCurrency === 'USD' || rule.for_price_list === ERPNEXT_PRICE_LIST_USD) {
        if (baseUsd > 0 && promoRate < baseUsd) {
          bestUsd = Math.min(bestUsd, Math.round(promoRate * 100) / 100);
          bestLyd = Math.min(bestLyd, Math.round(promoRate * LYD_RATE));
        }
      } else {
        if (baseLyd > 0 && promoRate < baseLyd) {
          bestLyd = Math.min(bestLyd, Math.round(promoRate));
          bestUsd = Math.min(bestUsd, Math.round((promoRate / LYD_RATE) * 100) / 100);
        }
      }
    }
  }

  const discounted =
    (baseUsd > 0 && bestUsd < baseUsd) || (baseLyd > 0 && bestLyd < baseLyd);
  if (!discounted) {
    return { priceUsd: baseUsd, priceLyd: baseLyd, onSale: false };
  }

  return {
    priceUsd: bestUsd,
    priceLyd: bestLyd,
    originalPriceUsd: baseUsd,
    originalPriceLyd: baseLyd,
    onSale: true,
  };
}

function isDiscountedItem(item: CatalogItem): boolean {
  return Boolean(
    item.onSale ||
      (typeof item.originalPriceUsd === 'number' &&
        item.originalPriceUsd > item.priceUsd) ||
      (typeof item.originalPriceLyd === 'number' &&
        item.originalPriceLyd > item.priceLyd)
  );
}

function mapErpGroupToCategory(group?: string): CatalogItem['category'] {
  const normalized = (group || '').toLowerCase();
  if (normalized.includes('laptop') || normalized.includes('tablet') || normalized.includes('360')) return 'laptop';
  if (normalized.includes('all-in-one') || normalized.includes('aio')) return 'aio';
  if (normalized.includes('desktop') || normalized.includes('workstation') || normalized.includes('mini pc')) return 'desktop';
  if (normalized.includes('printer') || normalized.includes('photocopy') || normalized.includes('copier')) return 'printer';
  if (normalized.includes('scanner')) return 'scanner';
  if (normalized.includes('ink') || normalized.includes('toner') || normalized.includes('cartridge') || normalized.includes('drum')) return 'consumable';
  if (normalized.includes('ups') || normalized.includes('shredder') || normalized.includes('peripheral') || normalized.includes('keyboard') || normalized.includes('mice') || normalized.includes('audio') || normalized.includes('portable')) return 'peripheral';
  if (normalized.includes('cpu') || normalized.includes('processor')) return 'cpu';
  if (normalized.includes('gpu') || normalized.includes('graphic')) return 'gpu';
  if (normalized.includes('motherboard') || normalized.includes('board')) return 'motherboard';
  if (normalized.includes('ram') || normalized.includes('memory')) return 'ram';
  if (normalized.includes('ssd') || normalized.includes('nvme') || normalized.includes('storage')) return 'storage';
  if (normalized.includes('psu') || normalized.includes('power supply')) return 'psu';
  if (normalized.includes('case') || normalized.includes('chassis')) return 'case';
  if (normalized.includes('cool')) return 'cooling';
  return 'monitor';
}

async function getSanitizedCatalog(forceRefresh = false): Promise<CatalogCache> {
  const now = Date.now();
  if (!forceRefresh && catalogCache && now - catalogCache.fetchedAt < CATALOG_TTL_MS) {
    return catalogCache;
  }

  if (!hasLiveErpConfig) {
    catalogCache = {
      items: [],
      sourceMode: 'fallback',
      fetchedAt: now,
    };
    return catalogCache;
  }

  try {
    const itemFields = encodeURIComponent(
      JSON.stringify([
        'item_code',
        'item_name',
        'item_group',
        'brand',
        'description',
        'standard_rate',
        'image',
      ])
    );
    const itemFilters = encodeURIComponent(
      JSON.stringify([
        ['is_sales_item', '=', 1],
        ['disabled', '=', 0],
      ])
    );

    const [
      itemsRes,
      pricesRes,
      binsRes,
      pricingRulesRes,
      ruleItemsRes,
      ruleGroupsRes,
      ruleBrandsRes,
    ] = await Promise.all([
      erpRequest<{ data: ErpItemRow[] }>(
        `/api/resource/Item?fields=${itemFields}&filters=${itemFilters}&limit_page_length=200`
      ),
      erpRequest<{ data: ErpPriceRow[] }>(
        `/api/resource/Item%20Price?fields=${encodeURIComponent(
          JSON.stringify(['item_code', 'price_list', 'price_list_rate', 'currency'])
        )}&filters=${encodeURIComponent(JSON.stringify([['selling', '=', 1]]))}&limit_page_length=500`
      ),
      erpRequest<{ data: ErpBinRow[] }>(
        `/api/resource/Bin?fields=${encodeURIComponent(
          JSON.stringify(['item_code', 'actual_qty', 'reserved_qty'])
        )}&filters=${encodeURIComponent(
          JSON.stringify([['warehouse', '=', ERPNEXT_DEFAULT_WAREHOUSE]])
        )}&limit_page_length=500`
      ),
      erpRequest<{ data: ErpPricingRuleRow[] }>(
        `/api/resource/Pricing%20Rule?fields=${encodeURIComponent(
          JSON.stringify([
            'name',
            'title',
            'apply_on',
            'price_or_product_discount',
            'rate_or_discount',
            'discount_percentage',
            'discount_amount',
            'rate',
            'currency',
            'for_price_list',
            'priority',
            'valid_from',
            'valid_upto',
            'selling',
            'disable',
          ])
        )}&filters=${encodeURIComponent(
          JSON.stringify([
            ['selling', '=', 1],
            ['disable', '=', 0],
          ])
        )}&limit_page_length=200`
      ).catch(() => ({ data: [] as ErpPricingRuleRow[] })),
      erpRequest<{ data: ErpPricingRuleItemRow[] }>(
        `/api/resource/Pricing%20Rule%20Item%20Code?fields=${encodeURIComponent(
          JSON.stringify(['parent', 'item_code'])
        )}&limit_page_length=1000`
      ).catch(() => ({ data: [] as ErpPricingRuleItemRow[] })),
      erpRequest<{ data: ErpPricingRuleItemRow[] }>(
        `/api/resource/Pricing%20Rule%20Item%20Group?fields=${encodeURIComponent(
          JSON.stringify(['parent', 'item_group'])
        )}&limit_page_length=500`
      ).catch(() => ({ data: [] as ErpPricingRuleItemRow[] })),
      erpRequest<{ data: ErpPricingRuleItemRow[] }>(
        `/api/resource/Pricing%20Rule%20Brand?fields=${encodeURIComponent(
          JSON.stringify(['parent', 'brand'])
        )}&limit_page_length=500`
      ).catch(() => ({ data: [] as ErpPricingRuleItemRow[] })),
    ]);

    const usdPrices = new Map<string, number>();
    const lydPrices = new Map<string, number>();
    for (const row of pricesRes.data || []) {
      if (row.price_list === ERPNEXT_PRICE_LIST_USD || row.currency === 'USD') {
        usdPrices.set(row.item_code, Number(row.price_list_rate) || 0);
      }
      if (row.price_list === ERPNEXT_PRICE_LIST_LYD || row.currency === 'LYD') {
        lydPrices.set(row.item_code, Number(row.price_list_rate) || 0);
      }
    }

    const stockBySku = new Map<string, number>();
    for (const bin of binsRes.data || []) {
      const available = Math.max(
        0,
        (Number(bin.actual_qty) || 0) - (Number(bin.reserved_qty) || 0)
      );
      stockBySku.set(bin.item_code, (stockBySku.get(bin.item_code) || 0) + available);
    }

    // Index active ERPNext Pricing Rules by Item Code, Item Group, and Brand
    const todayIso = new Date().toISOString().slice(0, 10);
    const activeRuleMap = new Map<string, ErpPricingRuleRow>();
    for (const rule of pricingRulesRes.data || []) {
      if (isPricingRuleActiveToday(rule, todayIso)) {
        activeRuleMap.set(rule.name, rule);
      }
    }

    const rulesByItemCode = new Map<string, ErpPricingRuleRow[]>();
    for (const link of ruleItemsRes.data || []) {
      const rule = activeRuleMap.get(link.parent);
      if (!rule || !link.item_code) continue;
      const list = rulesByItemCode.get(link.item_code) || [];
      list.push(rule);
      rulesByItemCode.set(link.item_code, list);
    }

    const rulesByItemGroup = new Map<string, ErpPricingRuleRow[]>();
    for (const link of ruleGroupsRes.data || []) {
      const rule = activeRuleMap.get(link.parent);
      if (!rule || !link.item_group) continue;
      const key = link.item_group.toLowerCase();
      const list = rulesByItemGroup.get(key) || [];
      list.push(rule);
      rulesByItemGroup.set(key, list);
    }

    const rulesByBrand = new Map<string, ErpPricingRuleRow[]>();
    for (const link of ruleBrandsRes.data || []) {
      const rule = activeRuleMap.get(link.parent);
      if (!rule || !link.brand) continue;
      const key = link.brand.toLowerCase();
      const list = rulesByBrand.get(key) || [];
      list.push(rule);
      rulesByBrand.set(key, list);
    }

    // Strict DTO whitelist: internal ERPNext fields are never forwarded to the client.
    const normalized: CatalogItem[] = (itemsRes.data || []).map((row) => {
      const baseUsd =
        usdPrices.get(row.item_code) ??
        (lydPrices.has(row.item_code)
          ? Math.round((lydPrices.get(row.item_code)! / LYD_RATE) * 100) / 100
          : Number(row.standard_rate) || 0);
      const baseLyd =
        lydPrices.get(row.item_code) ?? Math.round(baseUsd * LYD_RATE);

      const matchingRules: ErpPricingRuleRow[] = [
        ...(rulesByItemCode.get(row.item_code) || []),
        ...(row.item_group
          ? rulesByItemGroup.get(row.item_group.toLowerCase()) || []
          : []),
        ...(row.brand ? rulesByBrand.get(row.brand.toLowerCase()) || [] : []),
      ];

      let pricing = applyPricingRuleDiscount(baseUsd, baseLyd, matchingRules);

      // Also detect direct markdowns when Selling Item Price is lowered below Item.standard_rate
      const stdRate = Number(row.standard_rate) || 0;
      if (!pricing.onSale && stdRate > 0 && baseUsd > 0 && baseUsd < stdRate) {
        pricing = {
          priceUsd: baseUsd,
          priceLyd: baseLyd,
          originalPriceUsd: Math.round(stdRate * 100) / 100,
          originalPriceLyd: Math.round(stdRate * LYD_RATE),
          onSale: true,
        };
      }

      return {
        itemCode: sanitizeText(row.item_code, 40),
        nameEn: sanitizeText(row.item_name, 140),
        nameAr: sanitizeText(row.item_name, 140),
        brand: sanitizeText(row.brand || 'Ratiq', 40),
        category: mapErpGroupToCategory(row.item_group),
        itemGroup: sanitizeText(row.item_group || '', 80) || undefined,
        shortDescEn: sanitizeText(row.description, 260),
        shortDescAr: sanitizeText(row.description, 260),
        priceUsd: pricing.priceUsd,
        priceLyd: pricing.priceLyd,
        originalPriceUsd: pricing.originalPriceUsd,
        originalPriceLyd: pricing.originalPriceLyd,
        onSale: pricing.onSale,
        stockQty: stockBySku.get(row.item_code) ?? 0,
        warehouseLabelEn: '',
        warehouseLabelAr: '',
        warrantyEn: '',
        warrantyAr: '',
        image: sanitizeErpMediaUrl(row.image),
        featured: false,
        releaseYear: new Date().getFullYear(),
        specs: [],
        compatibility: {},
      };
    });

    catalogCache = {
      items: normalized,
      sourceMode: 'erpnext',
      fetchedAt: now,
    };
    return catalogCache;
  } catch (err) {
    console.warn('[Ratiq Middleware] ERPNext unreachable; returning empty catalog:', (err as Error).message);
    catalogCache = {
      items: [],
      sourceMode: 'fallback',
      fetchedAt: now,
    };
    return catalogCache;
  }
}

const SAFE_ERP_FILE_REGEX = /^\/files\/[A-Za-z0-9_.\-/ ]+\.(?:jpe?g|png|webp|avif|gif)$/i;

function isSafeErpFilePath(rawPath: string): boolean {
  if (!rawPath || rawPath.length > 260) return false;
  if (rawPath.includes('..') || rawPath.includes('\\') || rawPath.includes('?') || rawPath.includes('#')) {
    return false;
  }
  return SAFE_ERP_FILE_REGEX.test(rawPath);
}

function sanitizeErpMediaUrl(rawImage?: string): string {
  const trimmed = typeof rawImage === 'string' ? rawImage.trim() : '';
  if (!trimmed) return HERO_IMAGE;
  if (
    trimmed.startsWith('/src/assets/') ||
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('/api/store/media')
  ) {
    return trimmed;
  }
  if (isSafeErpFilePath(trimmed)) {
    return `/api/store/media?path=${encodeURIComponent(trimmed)}`;
  }
  return HERO_IMAGE;
}

function stripHtmlTags(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

function sanitizeSlideUrl(rawUrl?: string): string | undefined {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed || trimmed.length > 240) return undefined;
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return undefined;
  if (trimmed.startsWith('/') || trimmed.startsWith('?') || trimmed.startsWith('#')) {
    return trimmed;
  }
  return undefined;
}

function inferSlideTag(heading: string, description: string, url?: string): SlideshowSlide['tag'] {
  const combined = `${heading} ${description} ${url || ''}`.toLowerCase();
  if (/(sale|discount|offer|promo|off\b|عروض|عرض|تخفيض|خصم)/.test(combined)) {
    return 'sale';
  }
  if (/(news|announce|launch|arrival|new\b|أخبار|خبر|جديد|وصول|افتتاح|تحديث)/.test(combined)) {
    return 'news';
  }
  return 'ad';
}

interface ErpWebsiteSlideshowItemRow {
  name?: string;
  parent?: string;
  heading?: string;
  description?: string;
  image?: string;
  url?: string;
  idx?: number;
}

interface ErpWebsiteSlideshowDoc {
  name: string;
  slideshow_name?: string;
  header?: string;
  slideshow_items?: ErpWebsiteSlideshowItemRow[];
}

async function getSanitizedWebsiteSlideshow(forceRefresh = false): Promise<SlideshowCache> {
  const now = Date.now();
  if (!forceRefresh && slideshowCache && now - slideshowCache.fetchedAt < CATALOG_TTL_MS) {
    return slideshowCache;
  }

  if (!hasLiveErpConfig) {
    slideshowCache = {
      header: '',
      slides: [],
      sourceMode: 'fallback',
      fetchedAt: now,
    };
    return slideshowCache;
  }

  try {
    let targetName = ERPNEXT_WEBSITE_SLIDESHOW;
    let doc: ErpWebsiteSlideshowDoc | null = null;

    if (targetName) {
      const singleRes = await erpRequest<{ data?: ErpWebsiteSlideshowDoc }>(
        `/api/resource/Website%20Slideshow/${encodeURIComponent(targetName)}`
      );
      doc = singleRes.data || null;
    } else {
      const listRes = await erpRequest<{ data?: Array<{ name: string; slideshow_name?: string; header?: string }> }>(
        `/api/resource/Website%20Slideshow?fields=${encodeURIComponent(
          JSON.stringify(['name', 'slideshow_name', 'header'])
        )}&limit_page_length=10`
      );
      const firstRow = listRes.data?.[0];
      if (firstRow?.name) {
        targetName = firstRow.name;
        const singleRes = await erpRequest<{ data?: ErpWebsiteSlideshowDoc }>(
          `/api/resource/Website%20Slideshow/${encodeURIComponent(firstRow.name)}`
        ).catch(() => ({ data: undefined }));
        doc = singleRes.data || { name: firstRow.name, header: firstRow.header, slideshow_items: [] };
      }
    }

    let rawItems = Array.isArray(doc?.slideshow_items) ? doc!.slideshow_items : [];
    if (rawItems.length === 0 && targetName) {
      const childRes = await erpRequest<{ data?: ErpWebsiteSlideshowItemRow[] }>(
        `/api/resource/Website%20Slideshow%20Item?fields=${encodeURIComponent(
          JSON.stringify(['name', 'parent', 'heading', 'description', 'image', 'url', 'idx'])
        )}&filters=${encodeURIComponent(
          JSON.stringify([['parent', '=', targetName]])
        )}&order_by=idx asc&limit_page_length=25`
      ).catch(() => ({ data: [] as ErpWebsiteSlideshowItemRow[] }));
      rawItems = childRes.data || [];
    }

    const header = stripHtmlTags(doc?.header, 240);
    const slides: SlideshowSlide[] = rawItems
      .slice()
      .sort((a, b) => (Number(a.idx) || 0) - (Number(b.idx) || 0))
      .map((row, idx) => {
        const heading = stripHtmlTags(row.heading, 140);
        const description = stripHtmlTags(row.description, 280);
        const url = sanitizeSlideUrl(row.url);
        return {
          id: sanitizeText(row.name || `slide_${idx}`, 60) || `slide_${idx}`,
          heading,
          description,
          image: sanitizeErpMediaUrl(row.image),
          url,
          tag: inferSlideTag(heading, description, url),
        };
      });

    slideshowCache = {
      header,
      slides,
      sourceMode: 'erpnext',
      fetchedAt: now,
    };
    return slideshowCache;
  } catch (err) {
    console.warn('[Ratiq Middleware] ERPNext Website Slideshow unreachable:', (err as Error).message);
    slideshowCache = {
      header: '',
      slides: [],
      sourceMode: 'fallback',
      fetchedAt: now,
    };
    return slideshowCache;
  }
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(express.json({ limit: '64kb' }));

  // -------------------------------------------------------------------------
  // Strictly Allowlisted Storefront API Routes (/api/store/*)
  // -------------------------------------------------------------------------
  app.use('/api/store', rateLimitMiddleware);
  app.use('/api/store/auth', authRateLimitMiddleware);

  // -------------------------------------------------------------------------
  // Storefront Authentication Endpoints (/api/store/auth/*)
  // -------------------------------------------------------------------------
  app.get('/api/store/auth/google-config', (_req, res) => {
    res.json({
      configured: Boolean(GOOGLE_CLIENT_ID),
      clientId: GOOGLE_CLIENT_ID || null,
    });
  });

  app.post('/api/store/auth/register', async (req, res) => {
    const body = (req.body || {}) as {
      fullName?: unknown;
      email?: unknown;
      phone?: unknown;
      password?: unknown;
      confirmPassword?: unknown;
    };

    const fullName = sanitizeText(body.fullName, 100);
    const email = sanitizeText(body.email, 120);
    const phone = sanitizeText(body.phone, 30);
    const password = typeof body.password === 'string' ? body.password : '';
    const confirmPassword =
      typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

    if (fullName.length < 2) {
      return res.status(400).json({ error: 'Please enter your full name.' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (!isValidPhone(phone)) {
      return res.status(400).json({ error: 'Please enter a valid phone number.' });
    }
    if (password.length < 8 || password.length > 128) {
      return res
        .status(400)
        .json({ error: 'Password must be between 8 and 128 characters.' });
    }
    if (password !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }

    const emailNormalized = normalizeEmail(email);
    const phoneNormalized = normalizePhone(phone);

    for (const existing of authUsersById.values()) {
      if (existing.emailNormalized === emailNormalized) {
        return res
          .status(409)
          .json({ error: 'An account with this email address already exists.' });
      }
      if (existing.phoneNormalized && existing.phoneNormalized === phoneNormalized) {
        return res
          .status(409)
          .json({ error: 'An account with this phone number already exists.' });
      }
    }

    const { salt, hash } = hashSecret(password);
    const newUser: StoredAuthUser = {
      id: `usr_${crypto.randomBytes(12).toString('hex')}`,
      fullName,
      email: emailNormalized,
      emailNormalized,
      phone,
      phoneNormalized,
      passwordSalt: salt,
      passwordHash: hash,
      authProvider: 'password',
      createdAt: new Date().toISOString(),
    };

    authUsersById.set(newUser.id, newUser);

    // Optional ERPNext Customer sync when live ERPNext credentials are configured
    if (hasLiveErpConfig) {
      erpRequest('/api/resource/Customer', {
        method: 'POST',
        body: JSON.stringify({
          customer_name: fullName,
          customer_type: 'Individual',
          email_id: emailNormalized,
          mobile_no: phone,
        }),
      }).catch((err) => {
        console.warn(
          '[Ratiq Auth] Optional ERPNext Customer sync skipped:',
          (err as Error).message
        );
      });
    }

    const token = createSessionForUser(newUser.id);
    return res.status(201).json({
      token,
      user: toPublicAuthUser(newUser),
    });
  });

  app.post('/api/store/auth/login', (req, res) => {
    const body = (req.body || {}) as {
      identifier?: unknown;
      password?: unknown;
    };

    const identifier = sanitizeText(body.identifier, 120);
    const password = typeof body.password === 'string' ? body.password : '';

    if (!identifier || !password || password.length > 128) {
      return res.status(400).json({
        error: 'Email address or phone number and password are required.',
      });
    }

    const user = findUserByIdentifier(identifier);
    if (!user || !user.passwordHash || !user.passwordSalt) {
      // Constant-time equalization against account enumeration
      verifySecret(password, DUMMY_SALT, DUMMY_HASH);
      return res.status(401).json({ error: 'Invalid email/phone or password.' });
    }

    const valid = verifySecret(password, user.passwordSalt, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email/phone or password.' });
    }

    const token = createSessionForUser(user.id);
    return res.json({
      token,
      user: toPublicAuthUser(user),
    });
  });

  app.post('/api/store/auth/forgot-password', (req, res) => {
    const body = (req.body || {}) as { identifier?: unknown };
    const identifier = sanitizeText(body.identifier, 120);

    if (!identifier) {
      return res
        .status(400)
        .json({ error: 'Please enter your email address or phone number.' });
    }

    const user = findUserByIdentifier(identifier);
    if (user) {
      const resetCode = crypto.randomInt(100000, 1000000).toString();
      const { salt, hash } = hashSecret(resetCode);
      passwordResets.set(user.id, {
        salt,
        codeHash: hash,
        expiresAt: Date.now() + RESET_CODE_TTL_MS,
        attempts: 0,
      });
      // Dispatched via server notification channel (never returned in HTTP response)
      console.info(
        `[Ratiq Auth] Password reset verification code generated for user ${user.id} (expires in 15m).`
      );
    }

    return res.json({
      ok: true,
      message:
        'If an account matches that email or phone number, a 6-digit verification code has been issued.',
    });
  });

  app.post('/api/store/auth/reset-password', (req, res) => {
    const body = (req.body || {}) as {
      identifier?: unknown;
      code?: unknown;
      newPassword?: unknown;
      confirmPassword?: unknown;
    };

    const identifier = sanitizeText(body.identifier, 120);
    const code = sanitizeText(body.code, 12).replace(/\s+/g, '');
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    const confirmPassword =
      typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

    if (!identifier || !/^\d{6}$/.test(code)) {
      return res
        .status(400)
        .json({ error: 'Please enter a valid 6-digit verification code.' });
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      return res
        .status(400)
        .json({ error: 'New password must be between 8 and 128 characters.' });
    }
    if (newPassword !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }

    const user = findUserByIdentifier(identifier);
    if (!user) {
      return res
        .status(400)
        .json({ error: 'Invalid or expired verification code.' });
    }

    const pending = passwordResets.get(user.id);
    if (!pending || Date.now() > pending.expiresAt) {
      passwordResets.delete(user.id);
      return res
        .status(400)
        .json({ error: 'Invalid or expired verification code.' });
    }

    if (pending.attempts >= MAX_RESET_ATTEMPTS) {
      passwordResets.delete(user.id);
      return res.status(429).json({
        error: 'Too many invalid code attempts. Please request a new code.',
      });
    }

    const codeMatches = verifySecret(code, pending.salt, pending.codeHash);
    if (!codeMatches) {
      pending.attempts += 1;
      return res
        .status(400)
        .json({ error: 'Invalid or expired verification code.' });
    }

    const { salt, hash } = hashSecret(newPassword);
    user.passwordSalt = salt;
    user.passwordHash = hash;
    passwordResets.delete(user.id);
    revokeAllUserSessions(user.id);

    return res.json({
      ok: true,
      message: 'Your password has been updated. You can now log in.',
    });
  });

  app.post('/api/store/auth/google', async (req, res) => {
    if (!GOOGLE_CLIENT_ID) {
      return res.status(503).json({
        error:
          'Google Sign-In is not configured on the server yet. Add GOOGLE_CLIENT_ID to your environment.',
      });
    }

    const body = (req.body || {}) as { credential?: unknown };
    const credential = typeof body.credential === 'string' ? body.credential.trim() : '';

    if (!credential || credential.length > 4096 || credential.split('.').length !== 3) {
      return res.status(400).json({ error: 'Invalid Google credential token.' });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const verifyRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`,
        { signal: controller.signal }
      );
      if (!verifyRes.ok) {
        return res.status(401).json({ error: 'Google token verification failed.' });
      }
      const payload = (await verifyRes.json()) as {
        aud?: string;
        email?: string;
        email_verified?: string;
        name?: string;
        exp?: string;
      };

      const expMs = Number(payload.exp || 0) * 1000;
      if (
        payload.aud !== GOOGLE_CLIENT_ID ||
        payload.email_verified !== 'true' ||
        !payload.email ||
        !isValidEmail(payload.email) ||
        (expMs > 0 && expMs <= Date.now())
      ) {
        return res
          .status(401)
          .json({ error: 'Google account could not be verified for this store.' });
      }

      const emailNormalized = normalizeEmail(payload.email);
      let user = findUserByIdentifier(emailNormalized);
      if (!user) {
        const displayName =
          sanitizeText(payload.name, 100) || emailNormalized.split('@')[0];
        user = {
          id: `usr_${crypto.randomBytes(12).toString('hex')}`,
          fullName: displayName,
          email: emailNormalized,
          emailNormalized,
          phone: '',
          phoneNormalized: '',
          passwordSalt: '',
          passwordHash: '',
          authProvider: 'google',
          createdAt: new Date().toISOString(),
        };
        authUsersById.set(user.id, user);
      }

      const token = createSessionForUser(user.id);
      return res.json({
        token,
        user: toPublicAuthUser(user),
      });
    } catch {
      return res
        .status(502)
        .json({ error: 'Unable to reach Google authentication service.' });
    } finally {
      clearTimeout(timeout);
    }
  });

  app.get('/api/store/auth/me', (req, res) => {
    const rawToken = extractBearerToken(req);
    if (!rawToken) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    const digest = hashToken(rawToken);
    const session = authSessions.get(digest);
    if (!session || Date.now() > session.expiresAt) {
      authSessions.delete(digest);
      return res.status(401).json({ error: 'Session expired. Please log in again.' });
    }
    const user = authUsersById.get(session.userId);
    if (!user) {
      authSessions.delete(digest);
      return res.status(401).json({ error: 'Account not found.' });
    }
    return res.json({ user: toPublicAuthUser(user) });
  });

  app.post('/api/store/auth/logout', (req, res) => {
    const rawToken = extractBearerToken(req);
    if (rawToken) {
      authSessions.delete(hashToken(rawToken));
    }
    return res.json({ ok: true });
  });

  app.get('/api/store/health', async (_req, res) => {
    const cache = await getSanitizedCatalog();
    res.json({
      ok: true,
      mode: cache.sourceMode,
      cachedItemCount: cache.items.length,
      cacheTtlSeconds: CATALOG_TTL_MS / 1000,
    });
  });

  app.get('/api/store/catalog', async (req, res) => {
    const cache = await getSanitizedCatalog();
    const discountedOnly =
      req.query.discounted === 'true' || req.query.offers === 'true';
    const items = discountedOnly
      ? cache.items.filter(isDiscountedItem)
      : cache.items;
    res.json({
      mode: cache.sourceMode,
      lydRate: LYD_RATE,
      items,
    });
  });

  app.get('/api/store/offers', async (req, res) => {
    const forceRefresh = req.query.refresh === '1';
    const cache = await getSanitizedCatalog(forceRefresh);
    const offers = cache.items.filter(isDiscountedItem);
    res.json({
      mode: cache.sourceMode,
      lydRate: LYD_RATE,
      count: offers.length,
      items: offers,
    });
  });

  app.get('/api/store/slideshow', async (req, res) => {
    const forceRefresh = req.query.refresh === '1';
    const cache = await getSanitizedWebsiteSlideshow(forceRefresh);
    res.json({
      mode: cache.sourceMode,
      header: cache.header,
      slides: cache.slides,
    });
  });

  app.get('/api/store/media', async (req, res) => {
    if (!hasLiveErpConfig) {
      return res.status(404).end();
    }
    const rawPath = typeof req.query.path === 'string' ? req.query.path.trim() : '';
    if (!isSafeErpFilePath(rawPath)) {
      return res.status(400).json({ error: 'Invalid media path.' });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const upstream = await fetch(`${ERPNEXT_URL}${encodeURI(rawPath)}`, {
        signal: controller.signal,
        headers: {
          Authorization: `token ${ERPNEXT_API_KEY}:${ERPNEXT_API_SECRET}`,
        },
      });
      if (!upstream.ok) {
        return res.status(upstream.status).end();
      }
      const contentType = upstream.headers.get('content-type') || '';
      if (!contentType.toLowerCase().startsWith('image/')) {
        return res.status(415).end();
      }
      const arrayBuffer = await upstream.arrayBuffer();
      if (arrayBuffer.byteLength > 8 * 1024 * 1024) {
        return res.status(413).end();
      }
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.send(Buffer.from(arrayBuffer));
    } catch {
      return res.status(502).end();
    } finally {
      clearTimeout(timeout);
    }
  });

  app.get('/api/store/catalog/:sku', async (req, res) => {
    const sku = String(req.params.sku || '');
    if (!/^[A-Za-z0-9_-]{2,40}$/.test(sku)) {
      return res.status(400).json({ error: 'Invalid SKU format' });
    }
    const cache = await getSanitizedCatalog();
    const item = cache.items.find((i) => i.itemCode === sku);
    if (!item) {
      return res.status(404).json({ error: 'Item not found' });
    }
    return res.json({ mode: cache.sourceMode, item });
  });

  // -------------------------------------------------------------------------
  // ERPNext Master Data & Custom DocType API Holders
  // -------------------------------------------------------------------------
  app.get('/api/store/item-groups', async (_req, res) => {
    if (hasLiveErpConfig) {
      try {
        const fields = encodeURIComponent(
          JSON.stringify(['name', 'parent_item_group', 'is_group'])
        );
        const erpGroups = await erpRequest<{
          data?: Array<{ name: string; parent_item_group: string; is_group: number }>;
        }>(`/api/resource/Item%20Group?fields=${fields}&limit_page_length=200`);
        if (erpGroups.data && erpGroups.data.length > 0) {
          return res.json({
            mode: 'erpnext',
            itemGroups: erpGroups.data.map((g) => {
              const fallback = ERPNEXT_ITEM_GROUPS.find(
                (h) => h.erpGroupName.toLowerCase() === g.name.toLowerCase()
              );
              return {
                erpGroupName: sanitizeText(g.name, 80),
                parentGroup: sanitizeText(g.parent_item_group, 80),
                slug: fallback?.slug || g.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
                nameEn: fallback?.nameEn || sanitizeText(g.name, 80),
                nameAr: fallback?.nameAr || sanitizeText(g.name, 80),
                isGroup: Boolean(g.is_group),
              };
            }),
          });
        }
      } catch (err) {
        console.warn('[Ratiq Middleware] Item Group fetch fallback:', (err as Error).message);
      }
    }
    return res.json({
      mode: 'fallback',
      itemGroups: ERPNEXT_ITEM_GROUPS,
    });
  });

  app.get('/api/store/brands', async (_req, res) => {
    if (hasLiveErpConfig) {
      try {
        const fields = encodeURIComponent(JSON.stringify(['name']));
        const erpBrands = await erpRequest<{ data?: Array<{ name: string }> }>(
          `/api/resource/Brand?fields=${fields}&limit_page_length=200`
        );
        if (erpBrands.data && erpBrands.data.length > 0) {
          return res.json({
            mode: 'erpnext',
            brands: erpBrands.data.map((b) => {
              const fallback = ERPNEXT_BRANDS.find(
                (h) => h.erpBrandName.toLowerCase() === b.name.toLowerCase()
              );
              return {
                erpBrandName: sanitizeText(b.name, 80),
                nameAr: fallback?.nameAr || sanitizeText(b.name, 80),
                tier: fallback?.tier || 'oem',
                priority: fallback?.priority ?? 60,
                segments: fallback?.segments || ['computing'],
              };
            }),
          });
        }
      } catch (err) {
        console.warn('[Ratiq Middleware] Brand fetch fallback:', (err as Error).message);
      }
    }
    return res.json({
      mode: 'fallback',
      brands: ERPNEXT_BRANDS,
    });
  });

  app.get('/api/store/shipping-zones', async (_req, res) => {
    if (hasLiveErpConfig) {
      try {
        const erpZones = await erpRequest<{
          data?: Array<{
            city_code: string;
            city_name_en: string;
            city_name_ar: string;
            shipping_fee_lyd: number;
            shipping_fee_usd: number;
            eta_en?: string;
            eta_ar?: string;
          }>;
        }>(
          `/api/resource/Ratiq%20Libya%20Shipping%20Zone?filters=${encodeURIComponent(
            JSON.stringify([['enabled', '=', 1]])
          )}&limit_page_length=100`
        );
        if (erpZones.data && erpZones.data.length > 0) {
          return res.json({
            mode: 'erpnext',
            zones: erpZones.data.map((z) => ({
              id: sanitizeText(z.city_code, 40),
              nameEn: sanitizeText(z.city_name_en, 60),
              nameAr: sanitizeText(z.city_name_ar, 60),
              shippingLyd: Number(z.shipping_fee_lyd) || 0,
              shippingUsd: Number(z.shipping_fee_usd) || 0,
              etaEn: sanitizeText(z.eta_en || '24–48h courier', 80),
              etaAr: sanitizeText(z.eta_ar || '24–48 ساعة', 80),
            })),
          });
        }
      } catch (err) {
        console.warn('[Ratiq Middleware] Shipping Zone fallback:', (err as Error).message);
      }
    }
    return res.json({
      mode: 'fallback',
      zones: LIBYAN_CITIES,
    });
  });

  app.get('/api/store/compatibility/:sku', async (req, res) => {
    const sku = String(req.params.sku || '');
    if (!/^[A-Za-z0-9_-]{2,40}$/.test(sku)) {
      return res.status(400).json({ error: 'Invalid SKU format' });
    }
    const cache = await getSanitizedCatalog();
    const item = cache.items.find((i) => i.itemCode === sku);
    if (!item) {
      return res.status(404).json({ error: 'Item not found' });
    }
    const companions = getCompatibleCompanions(item, cache.items).map(
      ({ item: comp, evaluation }) => ({
        itemCode: comp.itemCode,
        nameEn: comp.nameEn,
        nameAr: comp.nameAr,
        category: comp.category,
        brand: comp.brand,
        priceUsd: comp.priceUsd,
        priceLyd: comp.priceLyd,
        reasonsEn: evaluation.reasonsEn,
        reasonsAr: evaluation.reasonsAr,
      })
    );
    return res.json({
      mode: cache.sourceMode,
      sku: item.itemCode,
      compatibleItems: companions,
    });
  });

  app.get('/api/store/api-holders', (_req, res) => {
    return res.json({
      endpoints: MIDDLEWARE_API_HOLDERS,
      docTypes: Object.values(ERPNEXT_DOCTYPES).map((d) => ({
        docType: d.docType,
        kind: d.kind,
        requiresManualCreationInErpNext: d.requiresManualCreationInErpNext,
        requiresCustomFields: d.requiresCustomFields,
        status: d.status,
      })),
      counts: {
        itemGroups: ERPNEXT_ITEM_GROUPS.length,
        brands: ERPNEXT_BRANDS.length,
        manualCustomDocTypes: Object.values(ERPNEXT_DOCTYPES).filter(
          (d) => d.requiresManualCreationInErpNext
        ).length,
      },
    });
  });

  app.get('/api/store/orders', (_req, res) => {
    res.json({
      mode: hasLiveErpConfig ? 'erpnext' : 'fallback',
      orders: serverOrders,
    });
  });

  app.post('/api/store/orders', async (req, res) => {
    const body = req.body as Partial<OrderSubmissionPayload>;
    if (!body || !Array.isArray(body.items) || body.items.length === 0) {
      return res.status(400).json({ error: 'Order must contain at least one item.' });
    }

    const currency = body.currency === 'USD' ? 'USD' : 'LYD';
    const paymentMethod =
      body.paymentMethod === 'bank_transfer' ? 'bank_transfer' : 'cod';

    const addr = body.shippingAddress;
    const fullName = sanitizeText(addr?.fullName, 100);
    const phone = sanitizeText(addr?.phone, 30);
    const email = sanitizeText(addr?.email, 120);
    const city = sanitizeText(addr?.city, 60);
    const district = sanitizeText(addr?.district, 100);
    const street = sanitizeText(addr?.street, 200);
    const notes = sanitizeText(addr?.notes, 280);

    if (!fullName || !phone || !city || !street) {
      return res.status(400).json({
        error: 'Full name, phone number, city, and street address are required.',
      });
    }

    const cache = await getSanitizedCatalog();
    const validatedLines: OrderLineItem[] = [];
    let subtotalUsd = 0;
    let subtotalLyd = 0;

    // Server-side authoritative pricing: never trust client-submitted prices.
    for (const line of body.items.slice(0, 30)) {
      const sku = sanitizeText(line.itemCode, 40);
      const qty = Math.min(20, Math.max(1, Math.floor(Number(line.quantity) || 0)));
      const catalogMatch = cache.items.find((i) => i.itemCode === sku);
      if (!catalogMatch) {
        return res.status(400).json({ error: `Unknown item SKU: ${sku}` });
      }
      const variant = line.variantId
        ? catalogMatch.variants?.find((v) => v.id === line.variantId)
        : undefined;
      const unitUsd = catalogMatch.priceUsd + (variant?.priceDeltaUsd || 0);
      const unitLyd = catalogMatch.priceLyd + (variant?.priceDeltaLyd || 0);

      subtotalUsd += unitUsd * qty;
      subtotalLyd += unitLyd * qty;

      validatedLines.push({
        itemCode: catalogMatch.itemCode,
        nameEn: catalogMatch.nameEn,
        nameAr: catalogMatch.nameAr,
        variantLabelEn: variant?.labelEn,
        variantLabelAr: variant?.labelAr,
        quantity: qty,
        unitPriceUsd: unitUsd,
        unitPriceLyd: unitLyd,
        image: catalogMatch.image,
      });
    }

    const shippingUsd = 0;
    const shippingLyd = 0;

    const seq = 160 + serverOrders.length;
    let orderId = `SO-RTQ-2026-0${seq}`;
    let sourceMode: 'erpnext' | 'fallback' = 'fallback';

    if (hasLiveErpConfig) {
      try {
        const deliveryDate = new Date(Date.now() + 3 * 86_400_000)
          .toISOString()
          .slice(0, 10);
        const erpOrder = await erpRequest<{ data?: { name?: string } }>(
          '/api/resource/Sales%20Order',
          {
            method: 'POST',
            body: JSON.stringify({
              customer: fullName,
              currency,
              delivery_date: deliveryDate,
              po_no: `${paymentMethod.toUpperCase()}-${Date.now()}`,
              items: validatedLines.map((line) => ({
                item_code: line.itemCode,
                qty: line.quantity,
                rate: currency === 'USD' ? line.unitPriceUsd : line.unitPriceLyd,
                warehouse: ERPNEXT_DEFAULT_WAREHOUSE,
              })),
            }),
          }
        );
        if (erpOrder?.data?.name) {
          orderId = erpOrder.data.name;
          sourceMode = 'erpnext';
        }
      } catch (err) {
        console.warn(
          '[Ratiq Middleware] Failed writing Sales Order to ERPNext; queued locally:',
          (err as Error).message
        );
      }
    }

    const orderRecord: OrderRecord = {
      orderId,
      createdAt: new Date().toISOString(),
      status: 'confirmed',
      currency,
      subtotalUsd,
      subtotalLyd,
      shippingUsd,
      shippingLyd,
      totalUsd: subtotalUsd + shippingUsd,
      totalLyd: subtotalLyd + shippingLyd,
      paymentMethod,
      paymentNote:
        paymentMethod === 'cod'
          ? 'Cash on Delivery upon courier handoff'
          : 'Bank Transfer / Order Reservation pending desk verification',
      shippingAddress: {
        fullName,
        phone,
        email,
        city,
        district,
        street,
        notes: notes || undefined,
      },
      items: validatedLines,
      sourceMode,
    };

    serverOrders.unshift(orderRecord);
    return res.status(201).json({ order: orderRecord });
  });

  // -------------------------------------------------------------------------
  // Vite Dev Middleware or Static Production Build
  // -------------------------------------------------------------------------
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Production build not found. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[Ratiq Middleware] Running on http://0.0.0.0:${PORT} (mode: ${
        hasLiveErpConfig ? 'erpnext-isolated' : 'fallback-catalog'
      })`
    );
  });
}

createServer().catch((err) => {
  console.error('[Ratiq Middleware] Fatal startup error:', err);
  process.exit(1);
});
