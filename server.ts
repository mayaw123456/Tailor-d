import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import fs from 'node:fs';
import http from 'node:http';
import crypto from 'node:crypto';
import { GoogleGenAI, Type } from '@google/genai';

type GarmentCategory =
  | 'jeans'
  | 'activewear'
  | 'tops'
  | 'dresses'
  | 'trousers'
  | 'outerwear';

type StretchLevel =
  | 'rigid'
  | 'low-stretch'
  | 'medium-stretch'
  | 'high-compression';

type SilhouetteType =
  | 'jeans-low'
  | 'jeans-straight'
  | 'jeans-flare'
  | 'leggings'
  | 'shorts'
  | 'tank-bra'
  | 'baby-tee'
  | 'dress-midi'
  | 'trouser'
  | 'jacket';

interface SizeMeasurementSpec {
  size: string;
  waistIn?: [number, number];
  hipIn?: [number, number];
  bustIn?: [number, number];
  thighIn?: [number, number];
  inseamIn?: number;
}

interface NormalizedCatalogItem {
  id: string;
  brand: string;
  brandDomain: string;
  brandAccentColor: string;
  styleName: string;
  category: GarmentCategory;
  washOrColor: string;
  colorHex: string;
  secondaryHex: string;
  riseOrCut: string;
  stretchLevel: StretchLevel;
  availableSizes: string[];
  sizeSystem: 'denim' | 'alpha' | 'numeric-us' | 'lulu';
  sizeSpecs: SizeMeasurementSpec[];
  priceUsd: number;
  retailerUrl: string;
  athleticTags: string[];
  fabricSummary: string;
  description: string;
  silhouetteType: SilhouetteType;
  remoteImageUrl?: string;
  imageFitMode: 'cover' | 'contain';
  sizingOffset: number;
  source: 'live-feed' | 'url-import';
}

interface StoreFeedSource {
  brand: string;
  domain: string;
  accentColor: string;
  sizingOffset: number;
}

const SHOPIFY_STORE_FEEDS: StoreFeedSource[] = [
  { brand: 'Edikted', domain: 'edikted.com', accentColor: '#3A445D', sizingOffset: 0 },
  { brand: 'AGOLDE', domain: 'agolde.com', accentColor: '#2E3A48', sizingOffset: 0 },
  { brand: 'Alo Yoga', domain: 'www.aloyoga.com', accentColor: '#1F242B', sizingOffset: -0.2 },
  { brand: 'Beyond Yoga', domain: 'beyondyoga.com', accentColor: '#6B4E57', sizingOffset: 0 },
  { brand: 'Princess Polly', domain: 'us.princesspolly.com', accentColor: '#3A445D', sizingOffset: 0.25 },
  { brand: 'Good American', domain: 'www.goodamerican.com', accentColor: '#232B38', sizingOffset: -0.25 },
  { brand: 'Outdoor Voices', domain: 'outdoorvoices.com', accentColor: '#2B5B6C', sizingOffset: 0 },
  { brand: 'Oner Active', domain: 'www.oneractive.com', accentColor: '#2E3A48', sizingOffset: 0.2 },
  { brand: 'Buffbunny', domain: 'www.buffbunny.com', accentColor: '#5C3B4E', sizingOffset: 0 },
  { brand: 'Alphalete', domain: 'www.alphaleteathletics.com', accentColor: '#1F242B', sizingOffset: 0.15 },
  { brand: 'Lisa Says Gah', domain: 'lisasaysgah.com', accentColor: '#7A3E3E', sizingOffset: 0 },
  { brand: 'Peppermayo', domain: 'us.peppermayo.com', accentColor: '#3A445D', sizingOffset: 0.2 },
];

const FEED_CACHE_TTL_MS = 5 * 60 * 1000;
let cachedFeedItems: NormalizedCatalogItem[] = [];
let cachedFeedTimestamp = 0;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.replace(/^::ffff:/i, '');
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fe80:') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 500) {
    throw new Error('URL must be between 1 and 500 characters.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid URL format.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are allowed.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URLs containing credentials are not allowed.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    throw new Error('Local or internal hostnames are not allowed.');
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('Private IP addresses are not allowed.');
    }
    return parsed;
  }

  const records = await dns.lookup(host, { all: true });
  if (!records || records.length === 0) {
    throw new Error('Hostname could not be resolved.');
  }
  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error('Resolved target IP is private or reserved.');
    }
  }
  return parsed;
}

async function safeFetch(
  rawUrl: string,
  init: RequestInit = {},
  timeoutMs = 6500
): Promise<globalThis.Response> {
  let currentUrl = rawUrl;
  for (let hop = 0; hop < 4; hop++) {
    const safeUrl = await assertSafePublicUrl(currentUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(safeUrl.toString(), {
        ...init,
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'application/json, text/html, application/xhtml+xml, */*',
          ...(init.headers || {}),
        },
      });
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location) return res;
        currentUrl = new URL(location, safeUrl).toString();
        continue;
      }
      return res;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error('Too many redirects.');
}

async function verifyImageUrl(rawUrl?: string): Promise<string | undefined> {
  if (!rawUrl || !/^https?:\/\/.+/i.test(rawUrl)) return undefined;
  try {
    const res = await safeFetch(
      rawUrl,
      {
        method: 'GET',
        headers: { Accept: 'image/*,*/*;q=0.8', Range: 'bytes=0-1024' },
      },
      3800
    );
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (res.ok && (ct.startsWith('image/') || ct === 'application/octet-stream')) {
      return rawUrl.slice(0, 780);
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function makeStableId(prefix: string, seed: string): string {
  const hash = crypto.createHash('sha1').update(seed.toLowerCase()).digest('hex').slice(0, 10);
  const slug = seed
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 42);
  return `${prefix}_${slug || 'item'}_${hash}`.slice(0, 120);
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function isNonGarmentProduct(title: string, type: string, tags: string[]): boolean {
  const text = `${title} ${type} ${tags.join(' ')}`.toLowerCase();
  return /\b(bag|tote|backpack|purse|clutch|crossbody|shoulder bag|hat|cap|beanie|bucket hat|sock|socks|bottle|tumbler|yoga mat|mat|sticker|gift card|e-gift|keychain|sunglass|eyewear|belt|scrunchie|headband|clip|claw|scarf|jewelry|necklace|earring|bracelet|ring|shoe|shoes|boot|boots|sneaker|heel|sandal|slipper|mary jane|clog|mule|loafer|slingback|pump|oxford|ballet flat|lip|balm|candle|perfume|fragrance|towel|water bottle|grip glove|glove|gloves|mitten|mittens|nail|nails|press on|press-on|polish|remover|resizer|arm warmer|leg warmer|cosmetic|serum|mascara|blush|bronzer|gloss)\b/.test(
    text
  );
}

function inferCategory(title: string, type: string, tags: string[]): GarmentCategory {
  const text = `${title} ${type} ${tags.join(' ')}`.toLowerCase();
  if (/\b(jean|jeans|denim)\b/.test(text)) return 'jeans';
  if (/\b(legging|leggings|biker short|running short|jogger|sports bra|athletic|gym|yoga|sculpt|training|barre|sweatpant|pilates)\b/.test(text)) {
    return 'activewear';
  }
  if (/\b(jacket|blazer|coat|trench|cardigan|hoodie|crewneck|pullover|shrug|sweater|zip|vest|parka|outerwear)\b/.test(text)) {
    return 'outerwear';
  }
  if (/\b(dress|gown|jumpsuit|romper|mini dress|midi dress|maxi dress)\b/.test(text)) {
    return 'dresses';
  }
  if (/\b(trouser|pant|pants|chino|slacks|cargo|wide leg|wide-leg|sweatpant|linen pant)\b/.test(text)) {
    return 'trousers';
  }
  return 'tops';
}

function inferSilhouette(title: string, category: GarmentCategory): SilhouetteType {
  const lower = title.toLowerCase();
  if (category === 'jeans') {
    if (lower.includes('flare') || lower.includes('bootcut')) return 'jeans-flare';
    if (lower.includes('low')) return 'jeans-low';
    return 'jeans-straight';
  }
  if (category === 'activewear') {
    if (lower.includes('short')) return 'shorts';
    if (lower.includes('bra') || lower.includes('tank')) return 'tank-bra';
    return 'leggings';
  }
  if (category === 'tops') {
    if (lower.includes('tank') || lower.includes('bra') || lower.includes('cami') || lower.includes('corset')) {
      return 'tank-bra';
    }
    return 'baby-tee';
  }
  if (category === 'dresses') return 'dress-midi';
  if (category === 'trousers') return 'trouser';
  return 'jacket';
}

function inferStretch(text: string, category: GarmentCategory): StretchLevel {
  const lower = text.toLowerCase();
  if (/\b(compression|compressive|sculpt|hold|performance|spandex|lycra)\b/.test(lower)) {
    return 'high-compression';
  }
  if (/\b(100% cotton|rigid|non-stretch|non stretch)\b/.test(lower)) {
    return 'rigid';
  }
  if (category === 'activewear' || /\b(stretch|modal|ribbed|jersey|buttery|soft)\b/.test(lower)) {
    return 'medium-stretch';
  }
  if (category === 'jeans') return 'low-stretch';
  return 'medium-stretch';
}

function inferColorPair(colorText: string, category: GarmentCategory): {
  hex: string;
  secondary: string;
} {
  const c = colorText.toLowerCase();
  if (c.includes('black') || c.includes('onyx') || c.includes('jet') || c.includes('obsidian')) {
    return { hex: '#1F2329', secondary: '#111418' };
  }
  if (c.includes('white') || c.includes('ivory') || c.includes('cream') || c.includes('ecru')) {
    return { hex: '#EDE8E1', secondary: '#CFC6BA' };
  }
  if (c.includes('navy') || c.includes('midnight') || c.includes('dark') || c.includes('indigo')) {
    return { hex: '#23324B', secondary: '#162133' };
  }
  if (c.includes('pink') || c.includes('rose') || c.includes('blush')) {
    return { hex: '#D9A7AE', secondary: '#B68088' };
  }
  if (c.includes('red') || c.includes('cherry') || c.includes('burgundy') || c.includes('wine')) {
    return { hex: '#8E2430', secondary: '#671620' };
  }
  if (c.includes('green') || c.includes('sage') || c.includes('olive') || c.includes('eucalyptus')) {
    return { hex: '#5D7362', secondary: '#425446' };
  }
  if (c.includes('brown') || c.includes('espresso') || c.includes('mocha') || c.includes('tan') || c.includes('khaki')) {
    return { hex: '#6B5244', secondary: '#4C392E' };
  }
  if (c.includes('grey') || c.includes('gray') || c.includes('slate') || c.includes('charcoal')) {
    return { hex: '#68707A', secondary: '#484E57' };
  }
  if (category === 'jeans' || c.includes('blue') || c.includes('wash') || c.includes('denim')) {
    return { hex: '#7FA5CA', secondary: '#5D81A6' };
  }
  return { hex: '#3A445D', secondary: '#252C3D' };
}

function normalizeSizesAndSystem(
  rawSizes: string[],
  category: GarmentCategory,
  brand: string
): {
  availableSizes: string[];
  sizeSystem: 'denim' | 'alpha' | 'numeric-us' | 'lulu';
} {
  const cleaned = Array.from(
    new Set(
      rawSizes
        .map((s) => s.trim().toUpperCase())
        .filter((s) => s.length >= 1 && s.length <= 12 && !/^(ONE SIZE|OS|DEFAULT TITLE)$/i.test(s))
    )
  ).slice(0, 14);

  if (cleaned.length === 0) {
    if (category === 'jeans') {
      return {
        availableSizes: ['24', '25', '26', '27', '28', '29', '30', '31'],
        sizeSystem: 'denim',
      };
    }
    return {
      availableSizes: ['XXS', 'XS', 'S', 'M', 'L', 'XL'],
      sizeSystem: 'alpha',
    };
  }

  const numericCount = cleaned.filter((s) => /^\d+$/.test(s)).length;
  if (numericCount >= cleaned.length * 0.6) {
    const nums = cleaned.map(Number).filter((n) => !Number.isNaN(n));
    const maxNum = Math.max(...nums);
    if (maxNum >= 22) {
      return { availableSizes: cleaned, sizeSystem: 'denim' };
    }
    if (brand.toLowerCase().includes('lulu')) {
      return { availableSizes: cleaned, sizeSystem: 'lulu' };
    }
    return { availableSizes: cleaned, sizeSystem: 'numeric-us' };
  }

  return { availableSizes: cleaned, sizeSystem: 'alpha' };
}

function buildBaselineSpecs(
  availableSizes: string[],
  sizeSystem: 'denim' | 'alpha' | 'numeric-us' | 'lulu',
  category: GarmentCategory
): SizeMeasurementSpec[] {
  const alphaWaist: Record<string, [number, number]> = {
    XXS: [22.5, 23.8],
    XS: [24, 25.5],
    S: [26, 27.5],
    M: [28, 30],
    L: [30.5, 32.8],
    XL: [33.5, 36],
    XXL: [36.5, 39],
    '2X': [37, 40],
  };
  const alphaBust: Record<string, [number, number]> = {
    XXS: [30, 31.5],
    XS: [31.5, 33],
    S: [33.5, 35],
    M: [35.5, 37.5],
    L: [38, 40.5],
    XL: [41, 44],
    XXL: [44.5, 47.5],
    '2X': [45, 48],
  };

  const specs: SizeMeasurementSpec[] = [];
  for (const sz of availableSizes.slice(0, 12)) {
    const num = Number(sz);
    if (sizeSystem === 'denim' && !Number.isNaN(num)) {
      specs.push({
        size: sz,
        waistIn: [num - 0.5, num + 0.5],
        hipIn: [num + 9.5, num + 11],
        thighIn: [num - 3.5, num - 2.3],
      });
    } else if (alphaWaist[sz]) {
      const [w0, w1] = alphaWaist[sz];
      const spec: SizeMeasurementSpec = {
        size: sz,
        waistIn: [w0, w1],
        hipIn: [w0 + 9.5, w1 + 10.5],
      };
      if (category === 'tops' || category === 'outerwear' || category === 'dresses') {
        spec.bustIn = alphaBust[sz];
      } else {
        spec.thighIn = [Math.round((w0 - 4.5) * 10) / 10, Math.round((w1 - 3.5) * 10) / 10];
      }
      specs.push(spec);
    } else if (!Number.isNaN(num) && num <= 20) {
      const baseWaist = 23 + num * 0.72;
      specs.push({
        size: sz,
        waistIn: [Math.round(baseWaist * 10) / 10, Math.round((baseWaist + 1.2) * 10) / 10],
        hipIn: [Math.round((baseWaist + 9.5) * 10) / 10, Math.round((baseWaist + 11) * 10) / 10],
      });
    }
  }
  return specs;
}

function inferRiseOrCut(title: string, category: GarmentCategory): string {
  const t = title.toLowerCase();
  const parts: string[] = [];
  if (t.includes('low rise') || t.includes('low-rise')) parts.push('Low Rise');
  else if (t.includes('mid rise') || t.includes('mid-rise')) parts.push('Mid Rise');
  else if (t.includes('high rise') || t.includes('high-rise') || t.includes('high waist') || t.includes('high-waist')) {
    parts.push('High Rise');
  }

  if (t.includes('wide leg') || t.includes('wide-leg')) parts.push('Wide Leg');
  else if (t.includes('baggy') || t.includes('loose')) parts.push('Relaxed Baggy');
  else if (t.includes('flare')) parts.push('Flare');
  else if (t.includes('bootcut')) parts.push('Bootcut');
  else if (t.includes('straight')) parts.push('Straight Cut');
  else if (t.includes('cropped') || t.includes('shrunken')) parts.push('Cropped Fit');
  else if (t.includes('oversized') || t.includes('relaxed')) parts.push('Relaxed Fit');

  if (parts.length > 0) return parts.join(' · ').slice(0, 75);
  if (category === 'jeans') return 'Classic Denim Fit';
  if (category === 'activewear') return 'Performance Athletic Fit';
  if (category === 'outerwear') return 'Structured Layering Fit';
  if (category === 'dresses') return 'Tailored Silhouette';
  if (category === 'trousers') return 'Tailored Trouser Fit';
  return 'Everyday Fitted Cut';
}

function inferAthleticTags(text: string, category: GarmentCategory, stretch: StretchLevel): string[] {
  const t = text.toLowerCase();
  const tags: string[] = [];
  if (/\b(wide|baggy|relaxed|curve|cargo|barrel|pleat)\b/.test(t)) tags.push('Roomy Thighs');
  if (stretch === 'high-compression') tags.push('High Compression');
  if (category === 'activewear' || /\b(squat|gym|run|train|pilates|yoga|barre)\b/.test(t)) {
    tags.push('Athletic Movement');
  }
  if (category === 'outerwear' && /\b(relaxed|oversized|drop|raglan|stretch)\b/.test(t)) {
    tags.push('Shoulder Friendly');
  }
  if (tags.length === 0) tags.push('True-to-Size Baseline');
  return tags.slice(0, 6);
}

interface ShopifyProduct {
  id?: number | string;
  title?: string;
  handle?: string;
  body_html?: string;
  product_type?: string;
  tags?: string[] | string;
  options?: Array<{ name?: string; position?: number; values?: string[] }>;
  variants?: Array<{
    price?: string;
    option1?: string | null;
    option2?: string | null;
    option3?: string | null;
    title?: string;
  }>;
  images?: Array<{ src?: string }>;
}

function normalizeShopifyProduct(
  p: ShopifyProduct,
  store: StoreFeedSource,
  source: 'live-feed' | 'url-import' = 'live-feed'
): NormalizedCatalogItem | null {
  const title = (p.title || '').trim();
  const handle = (p.handle || '').trim();
  const imageSrc = p.images?.[0]?.src;
  if (!title || !handle || !imageSrc || !/^https?:\/\//i.test(imageSrc)) return null;

  const tags = Array.isArray(p.tags)
    ? p.tags
    : typeof p.tags === 'string'
    ? p.tags.split(',').map((t) => t.trim())
    : [];

  if (isNonGarmentProduct(title, p.product_type || '', tags)) {
    return null;
  }

  const category = inferCategory(title, p.product_type || '', tags);
  const bodyPlain = stripHtml(p.body_html || '');

  // Extract Size and Color options accurately from Shopify options metadata
  const sizeOpt = (p.options || []).find((o) => /size/i.test(o.name || ''));
  const colorOpt = (p.options || []).find((o) => /color|colour|wash|shade/i.test(o.name || ''));

  let rawSizes: string[] = [];
  if (sizeOpt?.values && sizeOpt.values.length > 0) {
    rawSizes = sizeOpt.values;
  } else if (p.variants && p.variants.length > 0) {
    rawSizes = p.variants
      .map((v) => v.option2 || v.option1 || '')
      .filter(Boolean);
  }

  const { availableSizes, sizeSystem } = normalizeSizesAndSystem(rawSizes, category, store.brand);
  const washOrColor =
    (colorOpt?.values?.[0] || title.split(' - ')[1] || 'Signature Shade').trim().slice(0, 55);
  const { hex, secondary } = inferColorPair(`${washOrColor} ${title}`, category);
  const stretchLevel = inferStretch(`${title} ${bodyPlain}`, category);
  const riseOrCut = inferRiseOrCut(title, category);
  const priceNum = Number(p.variants?.[0]?.price || '0');
  const priceUsd = Number.isFinite(priceNum) && priceNum > 0 ? Math.min(5000, Math.round(priceNum)) : 68;
  const retailerUrl = `https://${store.domain}/products/${encodeURIComponent(handle)}`.slice(0, 490);

  return {
    id: makeStableId('live', `${store.domain}_${handle}`),
    brand: store.brand.slice(0, 60),
    brandDomain: store.domain.slice(0, 120),
    brandAccentColor: store.accentColor,
    styleName: title.slice(0, 118),
    category,
    washOrColor,
    colorHex: hex,
    secondaryHex: secondary,
    riseOrCut,
    stretchLevel,
    availableSizes,
    sizeSystem,
    sizeSpecs: buildBaselineSpecs(availableSizes, sizeSystem, category),
    priceUsd,
    retailerUrl,
    athleticTags: inferAthleticTags(`${title} ${bodyPlain}`, category, stretchLevel),
    fabricSummary:
      bodyPlain.slice(0, 180) || `${store.brand} live storefront garment · ${riseOrCut}`,
    description:
      bodyPlain.slice(0, 340) ||
      `Live product synced from ${store.brand} (${store.domain}). Size guidance calibrated via Tailor'd cross-brand fit graph.`,
    silhouetteType: inferSilhouette(title, category),
    remoteImageUrl: imageSrc.slice(0, 780),
    imageFitMode: 'cover',
    sizingOffset: store.sizingOffset,
    source,
  };
}

async function fetchLiveShopifyFeeds(forceRefresh = false): Promise<NormalizedCatalogItem[]> {
  const now = Date.now();
  if (!forceRefresh && cachedFeedItems.length > 0 && now - cachedFeedTimestamp < FEED_CACHE_TTL_MS) {
    return cachedFeedItems;
  }

  const results = await Promise.allSettled(
    SHOPIFY_STORE_FEEDS.map(async (store) => {
      const res = await safeFetch(`https://${store.domain}/products.json?limit=45`, {}, 6000);
      if (!res.ok) return [] as NormalizedCatalogItem[];
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('json')) return [] as NormalizedCatalogItem[];
      const data = (await res.json()) as { products?: ShopifyProduct[] };
      const products = Array.isArray(data.products) ? data.products : [];
      const normalized: NormalizedCatalogItem[] = [];
      const seenBaseTitles = new Set<string>();
      for (const p of products) {
        const item = normalizeShopifyProduct(p, store, 'live-feed');
        if (!item) continue;
        const baseTitle = item.styleName.split(/[-|]/)[0].trim().toLowerCase();
        if (seenBaseTitles.has(baseTitle)) continue;
        seenBaseTitles.add(baseTitle);
        normalized.push(item);
        if (normalized.length >= 10) break;
      }
      return normalized;
    })
  );

  // Interleave items across brands so All Brands feels balanced right from the top
  const perStoreBuckets: NormalizedCatalogItem[][] = [];
  for (const r of results) {
    if (r.status === 'fulfilled' && r.value.length > 0) {
      perStoreBuckets.push(r.value);
    }
  }
  const merged: NormalizedCatalogItem[] = [];
  const maxLen = Math.max(0, ...perStoreBuckets.map((b) => b.length));
  for (let idx = 0; idx < maxLen; idx++) {
    for (const bucket of perStoreBuckets) {
      if (bucket[idx]) merged.push(bucket[idx]);
    }
  }

  if (merged.length > 0) {
    cachedFeedItems = merged;
    cachedFeedTimestamp = now;
  }
  return cachedFeedItems;
}

function extractMetaTag(html: string, key: string): string | undefined {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re1 = new RegExp(
    `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
    'i'
  );
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
    'i'
  );
  return (html.match(re1)?.[1] || html.match(re2)?.[1])?.trim();
}

function extractJsonLdProduct(html: string): Record<string, unknown> | null {
  const matches = html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  );
  for (const m of matches) {
    try {
      const parsed = JSON.parse(m[1].trim());
      const list = Array.isArray(parsed)
        ? parsed
        : parsed['@graph'] && Array.isArray(parsed['@graph'])
        ? parsed['@graph']
        : [parsed];
      for (const node of list) {
        if (node && typeof node === 'object') {
          const typeVal = String((node as Record<string, unknown>)['@type'] || '').toLowerCase();
          if (typeVal.includes('product')) {
            return node as Record<string, unknown>;
          }
        }
      }
    } catch {
      continue;
    }
  }
  return null;
}

function extractJsonFromGeminiText(raw: string): unknown {
  const stripped = raw
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();
  const objStart = stripped.indexOf('{');
  const arrStart = stripped.indexOf('[');
  if (arrStart !== -1 && (objStart === -1 || arrStart < objStart)) {
    const arrEnd = stripped.lastIndexOf(']');
    if (arrEnd > arrStart) return JSON.parse(stripped.slice(arrStart, arrEnd + 1));
  }
  if (objStart !== -1) {
    const objEnd = stripped.lastIndexOf('}');
    if (objEnd > objStart) return JSON.parse(stripped.slice(objStart, objEnd + 1));
  }
  return JSON.parse(stripped);
}

function formatBrandFromDomain(domain: string): string {
  const clean = domain.replace(/^www\./i, '').split('.')[0] || 'Retailer';
  const known: Record<string, string> = {
    hollisterco: 'Hollister',
    gap: 'Gap',
    edikted: 'Edikted',
    abercrombie: 'Abercrombie & Fitch',
    levi: "Levi's",
    agolde: 'AGOLDE',
    lululemon: 'lululemon',
    aloyoga: 'Alo Yoga',
    beyondyoga: 'Beyond Yoga',
    gymshark: 'Gymshark',
    aritzia: 'Aritzia',
    madewell: 'Madewell',
    reformation: 'Reformation',
    quince: 'Quince',
    onequince: 'Quince',
    outdoorvoices: 'Outdoor Voices',
    goodamerican: 'Good American',
    princesspolly: 'Princess Polly',
    skims: 'SKIMS',
    vuoriclothing: 'Vuori',
    freepeople: 'Free People',
    nike: 'Nike',
    athleta: 'Athleta',
    zara: 'Zara',
  };
  return known[clean.toLowerCase()] || clean.charAt(0).toUpperCase() + clean.slice(1);
}

function coerceGeminiProduct(
  raw: Record<string, unknown>,
  fallbackUrl: string,
  verifiedImageUrl?: string,
  source: 'live-feed' | 'url-import' = 'url-import'
): NormalizedCatalogItem {
  let targetUrl = typeof raw.retailerUrl === 'string' && /^https?:\/\//i.test(raw.retailerUrl)
    ? raw.retailerUrl
    : fallbackUrl;
  let domain = 'shop.retailer.com';
  try {
    domain = new URL(targetUrl).hostname.replace(/^www\./i, '');
  } catch {
    targetUrl = fallbackUrl;
  }

  const brand =
    (typeof raw.brand === 'string' && raw.brand.trim()) || formatBrandFromDomain(domain);
  const styleName =
    (typeof raw.styleName === 'string' && raw.styleName.trim()) || 'Imported Garment';
  const rawCat = String(raw.category || '').toLowerCase();
  const validCategories: GarmentCategory[] = [
    'jeans',
    'activewear',
    'tops',
    'dresses',
    'trousers',
    'outerwear',
  ];
  const category = validCategories.includes(rawCat as GarmentCategory)
    ? (rawCat as GarmentCategory)
    : inferCategory(styleName, String(raw.riseOrCut || ''), []);

  const rawSizes = Array.isArray(raw.availableSizes)
    ? raw.availableSizes.map((s) => String(s))
    : [];
  const { availableSizes, sizeSystem } = normalizeSizesAndSystem(rawSizes, category, brand);
  const washOrColor =
    (typeof raw.washOrColor === 'string' && raw.washOrColor.trim().slice(0, 55)) || 'Signature';
  const { hex, secondary } = inferColorPair(`${washOrColor} ${styleName}`, category);
  const stretchLevel = inferStretch(
    `${styleName} ${String(raw.fabricSummary || '')} ${String(raw.stretchLevel || '')}`,
    category
  );
  const riseOrCut =
    (typeof raw.riseOrCut === 'string' && raw.riseOrCut.trim().slice(0, 75)) ||
    inferRiseOrCut(styleName, category);
  const parsedPrice = Number(raw.priceUsd);
  const priceUsd =
    Number.isFinite(parsedPrice) && parsedPrice > 0 && parsedPrice <= 5000
      ? Math.round(parsedPrice)
      : 78;

  const sizingOffsetRaw = Number(raw.sizingOffset);
  const sizingOffset =
    Number.isFinite(sizingOffsetRaw) && sizingOffsetRaw >= -2 && sizingOffsetRaw <= 2
      ? sizingOffsetRaw
      : 0;

  return {
    id: makeStableId(source === 'url-import' ? 'url' : 'disc', `${brand}_${styleName}_${targetUrl}`),
    brand: brand.slice(0, 60),
    brandDomain: domain.slice(0, 120),
    brandAccentColor: '#3A445D',
    styleName: styleName.slice(0, 118),
    category,
    washOrColor,
    colorHex: hex,
    secondaryHex: secondary,
    riseOrCut,
    stretchLevel,
    availableSizes,
    sizeSystem,
    sizeSpecs: buildBaselineSpecs(availableSizes, sizeSystem, category),
    priceUsd,
    retailerUrl: targetUrl.slice(0, 490),
    athleticTags: inferAthleticTags(`${styleName} ${riseOrCut}`, category, stretchLevel),
    fabricSummary:
      (typeof raw.fabricSummary === 'string' && raw.fabricSummary.trim().slice(0, 220)) ||
      `${brand} ${riseOrCut}`,
    description:
      (typeof raw.description === 'string' && raw.description.trim().slice(0, 450)) ||
      `Imported ${brand} ${styleName} ready for cross-brand size prediction.`,
    silhouetteType: inferSilhouette(styleName, category),
    ...(verifiedImageUrl ? { remoteImageUrl: verifiedImageUrl } : {}),
    imageFitMode: 'cover',
    sizingOffset,
    source,
  };
}

async function searchNikeDirect(
  queryText: string,
  category?: string
): Promise<NormalizedCatalogItem[]> {
  try {
    const cleanQ = queryText.trim().toLowerCase() === 'nike' ? 'women apparel' : queryText.trim();
    const url = `https://www.nike.com/w?q=${encodeURIComponent(cleanQ)}&vst=${encodeURIComponent(cleanQ)}`;
    const res = await safeFetch(url, {}, 7500);
    if (!res.ok) return [];
    const html = await res.text();
    const nextMatch = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    if (!nextMatch?.[1]) return [];
    const nextJson = JSON.parse(nextMatch[1]) as {
      props?: {
        pageProps?: {
          initialState?: {
            Wall?: {
              productGroupings?: Array<{
                products?: Array<{
                  productType?: string;
                  copy?: { title?: string; subTitle?: string };
                  displayColors?: { colorDescription?: string };
                  prices?: { currentPrice?: number };
                  colorwayImages?: { squarishURL?: string; portraitURL?: string };
                  pdpUrl?: { url?: string; path?: string };
                }>;
              }>;
            };
          };
        };
      };
    };

    const groupings = nextJson.props?.pageProps?.initialState?.Wall?.productGroupings || [];
    const results: NormalizedCatalogItem[] = [];
    const seen = new Set<string>();

    for (const group of groupings) {
      const p = group.products?.[0];
      if (!p || p.productType !== 'APPAREL') continue;
      const title = `${p.copy?.title || 'Nike'} ${p.copy?.subTitle || ''}`.trim();
      const subTitle = (p.copy?.subTitle || '').toLowerCase();
      if (/\b(men's|mens|boys|girls|kids|toddler|infant)\b/.test(subTitle)) continue;
      if (isNonGarmentProduct(title, 'activewear', [])) continue;

      const inferredCat = inferCategory(title, subTitle, []);
      if (category && inferredCat !== category) continue;

      const img = p.colorwayImages?.portraitURL || p.colorwayImages?.squarishURL;
      const pdp = p.pdpUrl?.url || (p.pdpUrl?.path ? `https://www.nike.com${p.pdpUrl.path}` : undefined);
      if (!img || !pdp || seen.has(title.toLowerCase())) continue;
      seen.add(title.toLowerCase());

      const color = (p.displayColors?.colorDescription || 'Black').split('/')[0].trim();
      const { hex, secondary } = inferColorPair(`${color} ${title}`, inferredCat);
      const stretch = inferStretch(title, inferredCat);
      const sizes = ['XXS', 'XS', 'S', 'M', 'L', 'XL'];
      const price = Math.round(Number(p.prices?.currentPrice) || 55);

      results.push({
        id: makeStableId('nike', `${title}_${pdp}`),
        brand: 'Nike',
        brandDomain: 'nike.com',
        brandAccentColor: '#111111',
        styleName: title.slice(0, 118),
        category: inferredCat,
        washOrColor: color.slice(0, 55),
        colorHex: hex,
        secondaryHex: secondary,
        riseOrCut: inferRiseOrCut(title, inferredCat),
        stretchLevel: stretch,
        availableSizes: sizes,
        sizeSystem: 'alpha',
        sizeSpecs: buildBaselineSpecs(sizes, 'alpha', inferredCat),
        priceUsd: Math.min(5000, Math.max(15, price)),
        retailerUrl: pdp.slice(0, 490),
        athleticTags: inferAthleticTags(title, inferredCat, stretch),
        fabricSummary: `Nike Dri-FIT / performance knit · ${color}`,
        description: `Official Nike women's ${inferredCat} piece calibrated for athletic builds.`,
        silhouetteType: inferSilhouette(title, inferredCat),
        remoteImageUrl: img.slice(0, 780),
        imageFitMode: 'contain',
        sizingOffset: 0.2,
        source: 'live-feed',
      });

      if (results.length >= 8) break;
    }

    return results;
  } catch {
    return [];
  }
}

async function searchRevolveDirect(
  queryText: string,
  category?: string
): Promise<NormalizedCatalogItem[]> {
  try {
    const url = `https://www.revolve.com/r/Search.jsp?search=${encodeURIComponent(queryText.trim())}&d=Womens`;
    const res = await safeFetch(url, {}, 7500);
    if (!res.ok) return [];
    const html = await res.text();

    const cards = html.split('<li class="gc u-center item js-plp-container');
    if (cards.length <= 1) return [];

    const qLower = queryText.trim().toLowerCase();
    const results: NormalizedCatalogItem[] = [];
    const seen = new Set<string>();

    for (const card of cards.slice(1, 30)) {
      const hrefMatch = card.match(/href="(\/[^"]+\/dp\/[^"?]+[^"]*)"/);
      const imgMatch = card.match(/src="(https:\/\/is\d+\.revolveassets\.com\/images\/p4\/[^"]+)"/);
      const nameMatch = card.match(/<div class="product-name[^"]*">([\s\S]*?)<\/div>/);
      const brandMatch = card.match(/<div class="product-brand[^"]*">([\s\S]*?)<\/div>/);
      const priceMatch = card.match(/<span class="plp-price[^"]*">\s*\$?([\d,]+)/);

      if (!hrefMatch?.[1] || !imgMatch?.[1] || !nameMatch?.[1] || !brandMatch?.[1]) continue;

      const styleName = stripHtml(nameMatch[1]).slice(0, 118);
      const brand = stripHtml(brandMatch[1]).slice(0, 60);
      if (!styleName || !brand || isNonGarmentProduct(styleName, brand, [])) continue;

      // When user asks for a specific brand like Madewell or Reformation, keep exact brand-matching cards
      const brandLower = brand.toLowerCase();
      const normalizedBrand = brandLower.replace(/['’]/g, '');
      const normalizedQ = qLower.replace(/['’]/g, '');
      if (
        ['madewell', 'nike', 'reformation', 'free people', 'skims', 'agolde', 'levis', 'good american', 'alo yoga', 'beyond yoga'].includes(normalizedQ) &&
        normalizedBrand !== normalizedQ
      ) {
        continue;
      }

      const inferredCat = inferCategory(styleName, brand, []);
      if (category && inferredCat !== category) continue;

      const cleanPath = hrefMatch[1].split('?')[0];
      const retailerUrl = `https://www.revolve.com${cleanPath}`;
      const key = `${brandLower}|${styleName.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const priceNum = Number((priceMatch?.[1] || '88').replace(/,/g, ''));
      const priceUsd = Number.isFinite(priceNum) && priceNum > 0 ? Math.min(5000, Math.round(priceNum)) : 88;
      const colorFromSlug =
        cleanPath.match(/-in-([^/]+)\/dp\//)?.[1]?.replace(/-/g, ' ') || 'Signature';
      const washOrColor =
        colorFromSlug.charAt(0).toUpperCase() + colorFromSlug.slice(1, 50);
      const { hex, secondary } = inferColorPair(`${washOrColor} ${styleName}`, inferredCat);
      const stretch = inferStretch(styleName, inferredCat);
      const sizes =
        inferredCat === 'jeans'
          ? ['23', '24', '25', '26', '27', '28', '29', '30', '31']
          : ['XXS', 'XS', 'S', 'M', 'L', 'XL'];
      const sizeSystem = inferredCat === 'jeans' ? 'denim' : 'alpha';

      results.push({
        id: makeStableId('rev', `${brand}_${styleName}_${cleanPath}`),
        brand,
        brandDomain: 'revolve.com',
        brandAccentColor: '#3A445D',
        styleName,
        category: inferredCat,
        washOrColor,
        colorHex: hex,
        secondaryHex: secondary,
        riseOrCut: inferRiseOrCut(styleName, inferredCat),
        stretchLevel: stretch,
        availableSizes: sizes,
        sizeSystem,
        sizeSpecs: buildBaselineSpecs(sizes, sizeSystem, inferredCat),
        priceUsd,
        retailerUrl: retailerUrl.slice(0, 490),
        athleticTags: inferAthleticTags(styleName, inferredCat, stretch),
        fabricSummary: `${brand} · ${inferRiseOrCut(styleName, inferredCat)}`,
        description: `Live ${brand} piece sourced via Revolve women's catalog.`,
        silhouetteType: inferSilhouette(styleName, inferredCat),
        remoteImageUrl: imgMatch[1].slice(0, 780),
        imageFitMode: 'cover',
        sizingOffset: 0,
        source: 'live-feed',
      });

      if (results.length >= 8) break;
    }

    return results;
  } catch {
    return [];
  }
}

async function searchShopifyExtraDirect(
  queryText: string,
  category?: string
): Promise<NormalizedCatalogItem[]> {
  const qLower = queryText.trim().toLowerCase();
  const matchingStore = SHOPIFY_STORE_FEEDS.find(
    (s) => s.brand.toLowerCase() === qLower || qLower.includes(s.brand.toLowerCase())
  );
  if (!matchingStore) return [];

  try {
    // Pull page 2 of products.json so "Load more <Brand> pieces" always fetches fresh items beyond page 1
    const res = await safeFetch(`https://${matchingStore.domain}/products.json?limit=45&page=2`, {}, 6000);
    if (!res.ok) return [];
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('json')) return [];
    const data = (await res.json()) as { products?: ShopifyProduct[] };
    const products = Array.isArray(data.products) ? data.products : [];
    const results: NormalizedCatalogItem[] = [];
    for (const p of products) {
      const item = normalizeShopifyProduct(p, matchingStore, 'live-feed');
      if (!item) continue;
      if (category && item.category !== category) continue;
      results.push(item);
      if (results.length >= 8) break;
    }
    return results;
  } catch {
    return [];
  }
}

async function searchShopifySuggestDirect(
  codeOrQuery: string,
  brandHint?: string,
  categoryHint?: GarmentCategory
): Promise<NormalizedCatalogItem[]> {
  const normalizedBrand = (brandHint || '').trim().toLowerCase();
  const targetStores = normalizedBrand
    ? SHOPIFY_STORE_FEEDS.filter(
        (s) =>
          s.brand.toLowerCase().includes(normalizedBrand) ||
          normalizedBrand.includes(s.brand.toLowerCase())
      )
    : SHOPIFY_STORE_FEEDS.slice(0, 6);

  const storesToQuery = targetStores.length > 0 ? targetStores : SHOPIFY_STORE_FEEDS.slice(0, 6);
  const collected: NormalizedCatalogItem[] = [];

  await Promise.allSettled(
    storesToQuery.map(async (store) => {
      try {
        const url = `https://${store.domain}/search/suggest.json?q=${encodeURIComponent(
          codeOrQuery
        )}&resources[type]=product&resources[limit]=4`;
        const resp = await safeFetch(url, {}, 4500);
        if (!resp.ok) return;
        const json = (await resp.json()) as {
          resources?: {
            results?: {
              products?: Array<{
                title?: string;
                handle?: string;
                url?: string;
                image?: string;
                featured_image?: { url?: string };
                price?: string;
                type?: string;
                body?: string;
              }>;
            };
          };
        };
        const products = json.resources?.results?.products || [];
        for (const p of products) {
          const title = (p.title || '').trim();
          const handle = (p.handle || '').trim();
          const img = p.featured_image?.url || p.image || '';
          if (!title || (!handle && !p.url)) continue;
          if (isNonGarmentProduct(title, p.type || '', [])) continue;

          const inferredCat = inferCategory(title, p.type || '', []);
          if (categoryHint && inferredCat !== categoryHint) continue;
          const safeUrl = p.url?.startsWith('http')
            ? p.url
            : `https://${store.domain}${p.url || `/products/${encodeURIComponent(handle)}`}`;
          const safeImg =
            img && img.startsWith('//') ? `https:${img}` : img && /^https?:\/\//i.test(img) ? img : undefined;
          const stretchLevel = inferStretch(`${title} ${p.body || ''}`, inferredCat);
          const riseOrCut = inferRiseOrCut(title, inferredCat);
          const { hex, secondary } = inferColorPair(title, inferredCat);
          const defaultSizes =
            inferredCat === 'jeans'
              ? ['23', '24', '25', '26', '27', '28', '29', '30', '31']
              : ['XXS', 'XS', 'S', 'M', 'L', 'XL'];

          collected.push({
            id: makeStableId('code', `${store.domain}_${handle || title}`),
            brand: store.brand,
            brandDomain: store.domain,
            brandAccentColor: store.accentColor,
            styleName: title.slice(0, 118),
            category: inferredCat,
            washOrColor: (title.split(' - ')[1] || 'Signature').trim().slice(0, 55),
            colorHex: hex,
            secondaryHex: secondary,
            riseOrCut,
            stretchLevel,
            availableSizes: defaultSizes,
            sizeSystem: inferredCat === 'jeans' ? 'denim' : 'alpha',
            sizeSpecs: buildBaselineSpecs(
              defaultSizes,
              inferredCat === 'jeans' ? 'denim' : 'alpha',
              inferredCat
            ),
            priceUsd: Math.max(20, Math.round(Number(p.price || 78) || 78)),
            retailerUrl: safeUrl.slice(0, 490),
            athleticTags: inferAthleticTags(`${title} ${p.body || ''}`, inferredCat, stretchLevel),
            fabricSummary: `${store.brand} storefront lookup · ${riseOrCut}`,
            description: stripHtml(p.body || '').slice(0, 280) || `${store.brand} ${title}`,
            silhouetteType: inferSilhouette(title, inferredCat),
            ...(safeImg ? { remoteImageUrl: safeImg.slice(0, 780) } : {}),
            imageFitMode: 'cover',
            sizingOffset: store.sizingOffset,
            source: 'live-feed',
          });
        }
      } catch {
        // Store suggest endpoint unavailable or timed out
      }
    })
  );

  return collected;
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.path === '/api/catalog/identify-photo') {
      return express.json({ limit: '8mb' })(req, res, next);
    }
    return express.json({ limit: '64kb' })(req, res, next);
  });

  // 1. Live Shopify Brand Feeds
  app.get('/api/catalog/live-feeds', async (req: Request, res: Response) => {
    try {
      const q = String(req.query.q || '').trim().toLowerCase();
      const brandFilter = String(req.query.brand || '').trim().toLowerCase();
      const refresh = req.query.refresh === '1';

      let items = await fetchLiveShopifyFeeds(refresh);
      if (brandFilter && brandFilter !== 'all') {
        items = items.filter((i) => i.brand.toLowerCase() === brandFilter);
      }
      if (q) {
        const tokens = q.split(/\s+/).filter((t) => t.length >= 2);
        items = items.filter((item) => {
          const hay = `${item.brand} ${item.styleName} ${item.category} ${item.washOrColor} ${item.riseOrCut}`.toLowerCase();
          return tokens.some((t) => hay.includes(t));
        });
      }

      res.json({
        items,
        storesSynced: SHOPIFY_STORE_FEEDS.map((s) => s.brand),
        cachedAt: cachedFeedTimestamp,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to sync live store feeds right now.',
      });
    }
  });

  // 2. Paste-Any-URL Clothing Importer (Shopify JSON -> HTML JSON-LD/OG -> Gemini Search Grounding)
  app.post('/api/catalog/import-url', async (req: Request, res: Response) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'Please paste a valid product URL starting with https://.' });
      return;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = await assertSafePublicUrl(rawUrl);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid or disallowed product URL.',
      });
      return;
    }

    const cleanOrigin = `${parsedUrl.protocol}//${parsedUrl.host}`;
    const domain = parsedUrl.hostname.replace(/^www\./i, '');
    const brandGuess = formatBrandFromDomain(domain);

    // Strategy A: Direct Shopify /products/<handle>.json endpoint
    const shopifyMatch = parsedUrl.pathname.match(/\/products\/([^/?#]+)/i);
    if (shopifyMatch?.[1]) {
      try {
        const jsonUrl = `${cleanOrigin}/products/${shopifyMatch[1].replace(/\.json$/i, '')}.json`;
        const shopRes = await safeFetch(jsonUrl, {}, 5500);
        const ct = shopRes.headers.get('content-type') || '';
        if (shopRes.ok && ct.includes('json')) {
          const json = (await shopRes.json()) as { product?: ShopifyProduct };
          if (json.product) {
            const storeSource: StoreFeedSource = {
              brand: brandGuess,
              domain: parsedUrl.hostname,
              accentColor: '#3A445D',
              sizingOffset: 0,
            };
            const item = normalizeShopifyProduct(json.product, storeSource, 'url-import');
            if (item) {
              item.retailerUrl = parsedUrl.toString().slice(0, 490);
              res.json({ item, method: 'shopify-json' });
              return;
            }
          }
        }
      } catch {
        // Fall through to HTML metadata / Gemini grounding
      }
    }

    // Strategy B: Direct HTML JSON-LD + OpenGraph scrape
    try {
      const htmlRes = await safeFetch(parsedUrl.toString(), {}, 6500);
      const ct = (htmlRes.headers.get('content-type') || '').toLowerCase();
      if (htmlRes.ok && ct.includes('text/html')) {
        const html = (await htmlRes.text()).slice(0, 350000);
        const ld = extractJsonLdProduct(html);
        const ogTitle = extractMetaTag(html, 'og:title');
        const ogImage = extractMetaTag(html, 'og:image');
        const ogDesc = extractMetaTag(html, 'og:description') || extractMetaTag(html, 'description');
        const metaPrice = extractMetaTag(html, 'product:price:amount');

        const ldName = typeof ld?.name === 'string' ? ld.name : undefined;
        const ldImage =
          typeof ld?.image === 'string'
            ? ld.image
            : Array.isArray(ld?.image) && typeof ld.image[0] === 'string'
            ? ld.image[0]
            : undefined;
        const ldOffers =
          ld?.offers && typeof ld.offers === 'object'
            ? Array.isArray(ld.offers)
              ? (ld.offers[0] as Record<string, unknown>)
              : (ld.offers as Record<string, unknown>)
            : undefined;
        const ldPrice = ldOffers?.price ? Number(ldOffers.price) : undefined;
        const ldBrand =
          typeof ld?.brand === 'string'
            ? ld.brand
            : ld?.brand && typeof ld.brand === 'object'
            ? String((ld.brand as Record<string, unknown>).name || '')
            : undefined;

        const title = (ldName || ogTitle || '').split('|')[0].trim();
        if (title && title.length >= 3 && !/access denied|robot|just a moment|cloudflare/i.test(title)) {
          const verifiedImg = await verifyImageUrl(ldImage || ogImage);
          const item = coerceGeminiProduct(
            {
              brand: ldBrand || brandGuess,
              styleName: title,
              priceUsd: ldPrice || (metaPrice ? Number(metaPrice) : 78),
              description: (typeof ld?.description === 'string' ? ld.description : ogDesc) || '',
              retailerUrl: parsedUrl.toString(),
            },
            parsedUrl.toString(),
            verifiedImg,
            'url-import'
          );
          res.json({ item, method: 'html-metadata' });
          return;
        }
      }
    } catch {
      // Fall through to Gemini Search grounding
    }

    // Strategy C: Server-side Gemini Search grounding fallback for bot-protected stores
    const ai = getGeminiClient();
    if (!ai) {
      res.status(422).json({
        error:
          'This store blocked direct automated reads. Add it manually in My Closet Data or configure GEMINI_API_KEY to resolve protected store URLs.',
      });
      return;
    }

    try {
      const prompt = `Look up the real women's clothing product at this exact retailer URL: ${parsedUrl.toString()}
Return ONLY a single raw JSON object (no markdown fences, no commentary) with these keys:
{
  "brand": "string",
  "styleName": "exact product title",
  "category": "one of: jeans, activewear, tops, dresses, trousers, outerwear",
  "washOrColor": "color or denim wash",
  "riseOrCut": "e.g. Low Rise · Wide Leg or High Rise · Compression",
  "stretchLevel": "one of: rigid, low-stretch, medium-stretch, high-compression",
  "availableSizes": ["array of real sizes this item comes in, e.g. 24..31 or XS..XL"],
  "priceUsd": number,
  "fabricSummary": "short fabric composition or feel",
  "description": "concise 1-sentence product fit description",
  "retailerUrl": "${parsedUrl.toString()}",
  "remoteImageUrl": "direct https image URL if found in search results, otherwise empty string",
  "sizingOffset": number between -1 and 1 (0 true to size, 0.5 runs small, -0.5 runs large)
}`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const text = response.text || '';
      const parsed = extractJsonFromGeminiText(text) as Record<string, unknown>;
      const candidateImg =
        typeof parsed.remoteImageUrl === 'string' ? parsed.remoteImageUrl.trim() : undefined;
      const verifiedImg = await verifyImageUrl(candidateImg);
      const item = coerceGeminiProduct(parsed, parsedUrl.toString(), verifiedImg, 'url-import');

      res.json({ item, method: 'ai-grounded' });
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? `Unable to import product from URL: ${err.message}`
            : 'Unable to resolve product details from that URL.',
      });
    }
  });

  // 3. Live Cross-Brand Discovery (Searches live Shopify feeds + Gemini Search grounding for ANY brand/item)
  app.post('/api/catalog/discover', async (req: Request, res: Response) => {
    const queryText = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    const category =
      typeof req.body?.category === 'string' && req.body.category !== 'all'
        ? req.body.category
        : undefined;

    if (queryText.length < 2 || queryText.length > 120) {
      res.status(400).json({ error: 'Search query must be between 2 and 120 characters.' });
      return;
    }

    // Step 1: Check cached live Shopify feeds (if query is not strictly requesting page-2 expansion for a single Shopify brand)
    const isExactShopifyBrand = SHOPIFY_STORE_FEEDS.some(
      (s) => s.brand.toLowerCase() === queryText.toLowerCase()
    );

    let feedMatches: NormalizedCatalogItem[] = [];
    if (!isExactShopifyBrand) {
      try {
        const feedItems = await fetchLiveShopifyFeeds(false);
        const tokens: string[] = queryText
          .toLowerCase()
          .split(/\s+/)
          .filter((t: string) => t.length >= 2);
        feedMatches = feedItems
          .filter((item) => {
            if (category && item.category !== category) return false;
            const hay = `${item.brand} ${item.styleName} ${item.category} ${item.washOrColor} ${item.riseOrCut}`.toLowerCase();
            return (
              tokens.every((t: string) => hay.includes(t)) ||
              tokens.filter((t: string) => hay.includes(t)).length >= Math.max(1, tokens.length - 1)
            );
          })
          .slice(0, 6);
      } catch {
        feedMatches = [];
      }
    }

    // Step 2: Direct live brand/retailer adapters (Nike, Revolve multi-brand, Shopify page 2)
    let directMatches: NormalizedCatalogItem[] = [];
    if (feedMatches.length < 4) {
      const qLower = queryText.toLowerCase();
      const tasks: Array<Promise<NormalizedCatalogItem[]>> = [];

      if (isExactShopifyBrand) {
        tasks.push(searchShopifyExtraDirect(queryText, category));
      }
      if (qLower.includes('nike') || category === 'activewear') {
        tasks.push(searchNikeDirect(queryText, category));
      }
      if (!isExactShopifyBrand || qLower.includes('agolde') || qLower.includes('good american') || qLower.includes('alo') || qLower.includes('beyond yoga')) {
        tasks.push(searchRevolveDirect(queryText, category));
      }

      const settled = await Promise.allSettled(tasks);
      for (const s of settled) {
        if (s.status === 'fulfilled') {
          directMatches.push(...s.value);
        }
      }
    }

    let groundedMatches: NormalizedCatalogItem[] = [];
    if (feedMatches.length + directMatches.length < 4) {
      const ai = getGeminiClient();
      if (ai) {
        try {
          const catHint = category ? ` focusing on category "${category}"` : '';
          const prompt = `Search real women's clothing currently sold online matching: "${queryText}"${catHint}.
Return ONLY a raw JSON array of up to 4 real garments from real apparel brands (no markdown fences). Each item object must have:
{
  "brand": "brand name",
  "styleName": "real product name",
  "category": "jeans | activewear | tops | dresses | trousers | outerwear",
  "washOrColor": "color or wash",
  "riseOrCut": "cut/rise summary",
  "stretchLevel": "rigid | low-stretch | medium-stretch | high-compression",
  "availableSizes": ["array of real sizes"],
  "priceUsd": number,
  "fabricSummary": "short fabric note",
  "description": "1-sentence real garment fit overview",
  "retailerUrl": "real https:// product or search URL on the brand's official site",
  "remoteImageUrl": "direct https:// product photo URL if verified from results, else empty string",
  "sizingOffset": number between -1 and 1
}`;

          const response = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: prompt,
            config: {
              tools: [{ googleSearch: {} }],
            },
          });

          const rawArr = extractJsonFromGeminiText(response.text || '[]');
          const candidates = Array.isArray(rawArr) ? rawArr.slice(0, 4) : [];
          const chunkUrls = (response.candidates?.[0]?.groundingMetadata?.groundingChunks || [])
            .map((c) => c.web?.uri)
            .filter((u): u is string => Boolean(u && /^https?:\/\//i.test(u)));

          groundedMatches = await Promise.all(
            candidates.map(async (rawObj, idx) => {
              const obj = (rawObj && typeof rawObj === 'object' ? rawObj : {}) as Record<
                string,
                unknown
              >;
              const fallbackBrand = String(obj.brand || queryText);
              const fallbackSearchUrl =
                chunkUrls[idx] ||
                `https://www.google.com/search?q=${encodeURIComponent(
                  `${fallbackBrand} ${String(obj.styleName || queryText)}`
                )}`;
              const verifiedImg = await verifyImageUrl(
                typeof obj.remoteImageUrl === 'string' ? obj.remoteImageUrl : undefined
              );
              return coerceGeminiProduct(obj, fallbackSearchUrl, verifiedImg, 'live-feed');
            })
          );
        } catch {
          groundedMatches = [];
        }
      }
    }

    const dedupedMap = new Map<string, NormalizedCatalogItem>();
    for (const item of [...directMatches, ...feedMatches, ...groundedMatches]) {
      const k = `${item.brand.toLowerCase()}|${item.styleName.toLowerCase()}`;
      if (!dedupedMap.has(k)) dedupedMap.set(k, item);
    }
    const combined = Array.from(dedupedMap.values()).slice(0, 12);

    res.json({
      items: combined,
      feedMatches: feedMatches.length,
      directMatches: directMatches.length,
      groundedMatches: groundedMatches.length,
    });
  });

  // 4. Tag / Style Code Lookup (Direct Shopify Suggest + Feed + Revolve + Gemini Search Grounding)
  app.post('/api/catalog/lookup-style-code', async (req: Request, res: Response) => {
    const styleCode = typeof req.body?.styleCode === 'string' ? req.body.styleCode.trim() : '';
    const brandHint = typeof req.body?.brand === 'string' ? req.body.brand.trim() : '';
    const rawCat = typeof req.body?.category === 'string' ? req.body.category.trim() : '';
    const validCategories: GarmentCategory[] = [
      'jeans',
      'activewear',
      'tops',
      'dresses',
      'trousers',
      'outerwear',
    ];
    const category = validCategories.includes(rawCat as GarmentCategory)
      ? (rawCat as GarmentCategory)
      : undefined;

    if (styleCode.length < 2) {
      res.status(400).json({ error: 'Enter at least 2 characters for a tag or style code.' });
      return;
    }

    const codeLower = styleCode.toLowerCase().replace(/\s+/g, '');

    // Check cached/live Shopify feeds first
    let feedMatches: NormalizedCatalogItem[] = [];
    try {
      const feedItems = await fetchLiveShopifyFeeds(false);
      feedMatches = feedItems
        .filter((item) => {
          if (brandHint && !item.brand.toLowerCase().includes(brandHint.toLowerCase())) {
            return false;
          }
          const hay = `${item.styleName} ${item.retailerUrl} ${item.description}`.toLowerCase();
          return hay.includes(styleCode.toLowerCase()) || hay.replace(/\s+/g, '').includes(codeLower);
        })
        .slice(0, 4);
    } catch {
      feedMatches = [];
    }

    // Query Shopify predictive search + Revolve directly for SKU / style code matches
    const [suggestRes, revolveRes] = await Promise.allSettled([
      searchShopifySuggestDirect(styleCode, brandHint, category),
      searchRevolveDirect(`${brandHint} ${styleCode}`.trim(), category),
    ]);

    const directMatches: NormalizedCatalogItem[] = [
      ...(suggestRes.status === 'fulfilled' ? suggestRes.value : []),
      ...(revolveRes.status === 'fulfilled' ? revolveRes.value : []),
    ];

    let groundedMatches: NormalizedCatalogItem[] = [];
    const ai = getGeminiClient();
    if (feedMatches.length + directMatches.length < 3 && ai) {
      try {
        const prompt = `Look up this clothing inner-tag / style code / RN or SKU number: "${styleCode}"${
          brandHint ? ` (brand: "${brandHint}")` : ''
        }${category ? ` (category: "${category}")` : ''}.
Return ONLY a raw JSON array of up to 3 exact real women's garments matching this style code (no markdown fences). Each object must have:
{
  "brand": "brand name",
  "styleName": "exact real product style name",
  "category": "jeans | activewear | tops | dresses | trousers | outerwear",
  "washOrColor": "color or wash",
  "riseOrCut": "cut/rise summary",
  "stretchLevel": "rigid | low-stretch | medium-stretch | high-compression",
  "availableSizes": ["array of real sizes"],
  "priceUsd": number,
  "fabricSummary": "short fabric note",
  "description": "1-sentence real garment fit overview",
  "retailerUrl": "real https:// product or search URL",
  "remoteImageUrl": "direct https:// product photo URL if verified, else empty string",
  "sizingOffset": number between -1 and 1
}`;

        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            tools: [{ googleSearch: {} }],
          },
        });

        const rawArr = extractJsonFromGeminiText(response.text || '[]');
        const candidates = Array.isArray(rawArr) ? rawArr.slice(0, 3) : [];
        const chunkUrls = (response.candidates?.[0]?.groundingMetadata?.groundingChunks || [])
          .map((c) => c.web?.uri)
          .filter((u): u is string => Boolean(u && /^https?:\/\//i.test(u)));

        groundedMatches = await Promise.all(
          candidates.map(async (rawObj, idx) => {
            const obj = (rawObj && typeof rawObj === 'object' ? rawObj : {}) as Record<
              string,
              unknown
            >;
            const fallbackBrand = String(obj.brand || brandHint || 'Apparel');
            const fallbackSearchUrl =
              chunkUrls[idx] ||
              `https://www.google.com/search?q=${encodeURIComponent(
                `${fallbackBrand} ${styleCode} ${String(obj.styleName || '')}`
              )}`;
            const verifiedImg = await verifyImageUrl(
              typeof obj.remoteImageUrl === 'string' ? obj.remoteImageUrl : undefined
            );
            return coerceGeminiProduct(obj, fallbackSearchUrl, verifiedImg, 'live-feed');
          })
        );
      } catch (err) {
        console.warn('Gemini style-code lookup failed:', err);
      }
    }

    const deduped = new Map<string, NormalizedCatalogItem>();
    for (const item of [...feedMatches, ...directMatches, ...groundedMatches]) {
      const k = `${item.brand.toLowerCase()}|${item.styleName.toLowerCase()}`;
      if (!deduped.has(k)) deduped.set(k, item);
    }

    const items = Array.from(deduped.values()).slice(0, 6);
    if (items.length === 0 && !ai) {
      res.status(200).json({
        items: [],
        message:
          'No direct storefront SKU match found for that code, and web tag decoding requires a Gemini API key in Settings > Secrets.',
      });
      return;
    }

    res.json({ items });
  });

  // 5. AI Photo Style Identification (Gemini Multimodal Vision)
  app.post('/api/catalog/identify-photo', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'AI photo identification requires a Gemini API key in Settings > Secrets. You can still use "Looks like mine" or "Tag / Style Code Lookup".',
      });
      return;
    }

    const rawBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64.trim() : '';
    const rawMime = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim().toLowerCase() : 'image/jpeg';
    const brandHint = typeof req.body?.brand === 'string' ? req.body.brand.trim() : '';
    const categoryHint = typeof req.body?.category === 'string' ? req.body.category.trim() : '';

    const cleanBase64 = rawBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
    if (!cleanBase64 || cleanBase64.length < 100) {
      res.status(400).json({ error: 'Please upload or take a clear garment photo first.' });
      return;
    }
    if (cleanBase64.length > 7_500_000) {
      res.status(413).json({ error: 'Photo is too large. Please choose a smaller image.' });
      return;
    }

    const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    const mimeType = allowedMimes.includes(rawMime)
      ? rawMime === 'image/jpg'
        ? 'image/jpeg'
        : rawMime
      : 'image/jpeg';

    const validCategories: GarmentCategory[] = [
      'jeans',
      'activewear',
      'tops',
      'dresses',
      'trousers',
      'outerwear',
    ];
    const validStretch: StretchLevel[] = [
      'rigid',
      'low-stretch',
      'medium-stretch',
      'high-compression',
    ];

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: cleanBase64,
              },
            },
            {
              text: `Analyze this photo of a women's garment (or its inner tag/stitching/silhouette) for cross-brand fit matching.${
                brandHint ? ` User brand hint: "${brandHint}".` : ''
              }${categoryHint ? ` User category hint: "${categoryHint}".` : ''}
Identify the most likely brand, specific retail style name (e.g., "501 Original Cropped Jeans", "Ribcage Straight Ankle", "Riley High Rise Straight", "Align High-Rise Pant 25\\"", "Effortless Pant"), category, washOrColor, riseOrCut, stretchLevel, and up to 3 plausible candidate styles.`,
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              brand: { type: Type.STRING },
              styleName: { type: Type.STRING },
              category: { type: Type.STRING },
              washOrColor: { type: Type.STRING },
              riseOrCut: { type: Type.STRING },
              stretchLevel: { type: Type.STRING },
              confidenceNote: { type: Type.STRING },
              candidates: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    brand: { type: Type.STRING },
                    styleName: { type: Type.STRING },
                    riseOrCut: { type: Type.STRING },
                    washOrColor: { type: Type.STRING },
                    stretchLevel: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        brand?: string;
        styleName?: string;
        category?: string;
        washOrColor?: string;
        riseOrCut?: string;
        stretchLevel?: string;
        confidenceNote?: string;
        candidates?: Array<{
          brand?: string;
          styleName?: string;
          riseOrCut?: string;
          washOrColor?: string;
          stretchLevel?: string;
        }>;
      };

      const safeCat: GarmentCategory = validCategories.includes(parsed.category as GarmentCategory)
        ? (parsed.category as GarmentCategory)
        : validCategories.includes(categoryHint as GarmentCategory)
        ? (categoryHint as GarmentCategory)
        : inferCategory(parsed.styleName || '', parsed.riseOrCut || '', []);

      const safeStretch: StretchLevel = validStretch.includes(parsed.stretchLevel as StretchLevel)
        ? (parsed.stretchLevel as StretchLevel)
        : inferStretch(`${parsed.styleName || ''} ${parsed.riseOrCut || ''}`, safeCat);

      const primary = {
        brand: (parsed.brand || brandHint || 'Apparel').trim().slice(0, 60),
        styleName: (parsed.styleName || 'Straight-Leg Garment').trim().slice(0, 100),
        category: safeCat,
        washOrColor: (parsed.washOrColor || 'Classic').trim().slice(0, 55),
        riseOrCut: (parsed.riseOrCut || inferRiseOrCut(parsed.styleName || '', safeCat)).trim().slice(0, 75),
        stretchLevel: safeStretch,
        confidenceNote: (parsed.confidenceNote || 'Identified from garment silhouette & details.').trim().slice(0, 180),
      };

      const candidates = (Array.isArray(parsed.candidates) ? parsed.candidates : [])
        .filter((c) => c && c.styleName)
        .slice(0, 3)
        .map((c) => {
          const cStyle = String(c.styleName || '').trim().slice(0, 100);
          const cBrand = String(c.brand || primary.brand).trim().slice(0, 60);
          const cRise = String(c.riseOrCut || inferRiseOrCut(cStyle, safeCat)).trim().slice(0, 75);
          const cStretch: StretchLevel = validStretch.includes(c.stretchLevel as StretchLevel)
            ? (c.stretchLevel as StretchLevel)
            : inferStretch(`${cStyle} ${cRise}`, safeCat);
          return {
            brand: cBrand,
            styleName: cStyle,
            category: safeCat,
            washOrColor: String(c.washOrColor || primary.washOrColor).trim().slice(0, 55),
            riseOrCut: cRise,
            stretchLevel: cStretch,
          };
        });

      res.json({ primary, candidates });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to analyze photo right now.';
      res.status(502).json({ error: msg });
    }
  });

  // Mount Vite in dev or serve dist in production
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/')) {
        return next();
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        return res.sendFile(indexFile);
      }
      return res.status(404).send('Build output not found. Run npm run build first.');
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT) || 3000;
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`tailor'd full-stack server running on http://0.0.0.0:${port}`);
  });
}

void startServer();
