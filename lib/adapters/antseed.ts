// AntSeed adapters (plan §7, Фаза 3 step 14 — the density reference).
//
// AntSeed publishes a documented API with an OpenAPI spec (44 paths) at
// https://antseedstats.com/api/v1/openapi.json, discovered on 2026-11-04. Two findings
// changed the roster:
//   - /api/v1/models exists, so `models_count` is genuinely observable (869 models).
//   - /api/v1/prices carries per-offer prices WITH list_input_usd_per_m and save_pct,
//     so `savings_pct_median` is computable against the official list price — the earlier
//     "no public per-offer list price" note in the roster was wrong and is corrected.
//   - /api/v1/sellers exposes stable 0x addresses, so per-seller pages are in scope for
//     this protocol only (surplus providers[] truncation still blocks them there).
//
// Content negotiation: antseedstats.com answers JSON when asked (Accept: application/json),
// which is why the same site serves both a dashboard and an API.

import { fetchJson, type FetchResult } from '../http.ts';
import type { Adapter, AdapterContext, ModelRow, NetworkRow, NormalizedResult, Violation, Unit } from './types.ts';

type Exchange = { data?: unknown; meta?: unknown };

/**
 * AntSeed caps pagination at limit=1000 (verified: 1000 returns 1000 rows, 1500 returns
 * HTTP 400). Adapters that need the whole list walk pages instead of publishing a
 * first-page median, which would be both wrong and invisible.
 */
const PAGE_SIZE = 1000;

function antseedAdapter(cfg: {
  id: string;
  path: string;
  adapterClass: 'catalog' | 'market';
  cadenceMinutes: number;
  limitations: string[];
  paginate?: { listKey: string; maxPages: number; query?: string };
  normalize: (data: Exchange) => NormalizedResult;
}): Adapter {
  const endpoint = `https://antseedstats.com${cfg.path}`;
  return {
    id: cfg.id,
    protocol: 'antseed',
    adapterClass: cfg.adapterClass,
    version: '1.0.0',
    endpoint,
    cadenceMinutes: cfg.cadenceMinutes,
    limitations: cfg.limitations,
    async fetch() {
      if (!cfg.paginate) {
        const { data, res } = await fetchJson<Exchange>(endpoint, {
          timeoutMs: 60_000,
          retries: 2,
          headers: { accept: 'application/json' },
        });
        return { res, data };
      }

      const { listKey, maxPages, query } = cfg.paginate;
      const collected: unknown[] = [];
      let total: number | null = null;
      const pages: { url: string; status: number | null; body: string }[] = [];
      let durationMs = 0;

      function evidence(res: FetchResult): FetchResult {
        // Body strings preserve exact page text, including invalid JSON and failed pages.
        const body = JSON.stringify({ pages });
        return { ...res, body, bytes: Buffer.byteLength(body), durationMs };
      }

      for (let page = 0; page < maxPages; page += 1) {
        const prefix = query ? `${query}&` : '';
        const url = `${endpoint}?${prefix}limit=${PAGE_SIZE}&offset=${collected.length}`;
        const { data, res } = await fetchJson<Exchange>(url, {
          timeoutMs: 60_000,
          retries: 2,
          headers: { accept: 'application/json' },
        });
        pages.push({ url, status: res.status, body: res.body });
        durationMs += res.durationMs;
        if (!res.ok || !data) return { res: evidence(res), data: null };

        const d = data.data;
        if (typeof d !== 'object' || d === null || !(listKey in d)) {
          return { res: { ...evidence(res), ok: false, error: `missing data.${listKey}` }, data: null };
        }
        const rows: unknown = Reflect.get(d, listKey);
        const count: unknown = Reflect.get(d, 'total');
        if (typeof count === 'number' && Number.isFinite(count) && count >= 0) total = count;
        if (!Array.isArray(rows)) return { res: { ...evidence(res), ok: false, error: `invalid data.${listKey}` }, data: null };
        collected.push(...rows);
        if (rows.length === 0 || (total !== null ? collected.length >= total : rows.length < PAGE_SIZE) || page === maxPages - 1) {
          return {
            res: evidence(res),
            data: { data: { total: total ?? collected.length, [listKey]: collected }, meta: { pages: pages.length } },
          };
        }
      }

      throw new Error('pagination requires at least one page');
    },
    normalize(data) {
      return cfg.normalize(data as Exchange);
    },
  };
}

const num = (v: unknown): number | undefined => {
  const n = typeof v === 'string' ? Number(v) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) ? n : undefined;
};

/** Median of a numeric sample; returns null rather than NaN on empty input. */
export function median(values: number[]): number | null {
  const clean = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (clean.length === 0) return null;
  const mid = Math.floor(clean.length / 2);
  return clean.length % 2 === 1 ? (clean[mid] as number) : ((clean[mid - 1] as number) + (clean[mid] as number)) / 2;
}

// ─────────────────────────────── models: the model catalog ───────────────────────────────

type AntseedModelRow = Record<string, unknown>;

export const antseedModelsAdapter = antseedAdapter({
  id: 'catalog:antseed-models',
  path: '/api/v1/models',
  adapterClass: 'catalog',
  cadenceMinutes: 60,
  paginate: { listKey: 'models', maxPages: 3, query: 'view=all&period=24h' },
  limitations: [
    'Lists served models with rolling 24h usage_period (settled USD, tokens, buyers) via ?view=all&period=24h.',
    'Model ids are AntSeed-native and are not merged with other protocols here.',
  ],
  normalize: (payload) => {
    const data = payload.data as { total?: number; models?: AntseedModelRow[] } | undefined;
    const rows = data?.models;
    if (!Array.isArray(rows)) throw new Error('antseed/models: payload has no data.models[] — contract changed');

    const total = num(data?.total) ?? rows.length;
    const models: ModelRow[] = [];
    const violations: Violation[] = [];

    for (const r of rows) {
      const id = (r.model ?? r.id ?? r.name) as string | undefined;
      if (!id) continue;
      const period = (typeof r.usage_period === 'object' && r.usage_period !== null
        ? r.usage_period
        : null) as Record<string, unknown> | null;
      const settledUsd =
        num(period?.settled_usd) ??
        (num(period?.settled_micro) !== undefined ? (num(period?.settled_micro) as number) / 1e6 : undefined) ??
        num(r.settled_usd) ??
        (num(r.settled_micro) !== undefined ? (num(r.settled_micro) as number) / 1e6 : undefined);
      if (settledUsd !== undefined) {
        models.push({ modelId: id, metric: 'volume_24h_usd', value: settledUsd, dataClass: 'observed', unit: 'usd' });
      }
      const tokens24h = num(period?.tokens);
      if (tokens24h !== undefined) {
        models.push({ modelId: id, metric: 'tokens_24h', value: tokens24h, dataClass: 'observed', unit: 'tokens' });
      }
      const buyers = num(period?.buyers) ?? num(r.buyers);
      if (buyers !== undefined) {
        models.push({ modelId: id, metric: 'buyers_count', value: buyers, dataClass: 'observed', unit: 'count' });
      }
      models.push({ modelId: id, metric: 'listed', value: 1, dataClass: 'observed', unit: 'boolean' });
    }

    // The endpoint paginates; a silent short page would understate the catalog forever.
    if (rows.length < total) {
      violations.push({
        rule: 'antseed/models:page-truncated',
        detail: `Received ${rows.length} of ${total} models. Catalog coverage is partial for this period.`,
        severity: 'warn',
      });
    }

    return {
      groups: [
        {
          protocol: 'antseed',
          network: [{ metric: 'models_count', value: total, unit: 'count', dataClass: 'observed' }],
          models,
          violations,
        },
      ],
    };
  },
});

// ────────────────────────── prices: offers, discounts, list prices ──────────────────────────

type AntseedListing = Record<string, unknown>;

export const antseedPricesAdapter = antseedAdapter({
  id: 'market:antseed-prices',
  path: '/api/v1/prices',
  adapterClass: 'market',
  cadenceMinutes: 15,
  paginate: { listKey: 'listings', maxPages: 15 },
  limitations: [
    'All pages are walked (limit=1000, ~2 400 listings). A partial walk would make the median discount a first-page median, so shortfall is recorded as a violation.',
    'save_pct is null where AntSeed has no official list price for the model; those rows are excluded from the median, not treated as zero savings.',
  ],
  normalize: (payload) => {
    const data = payload.data as { total?: number; listings?: AntseedListing[] } | undefined;
    const listings = data?.listings;
    if (!Array.isArray(listings)) throw new Error('antseed/prices: payload has no data.listings[] — contract changed');

    const total = num(data?.total) ?? listings.length;
    const savePcts: number[] = [];
    const models: ModelRow[] = [];
    // Track paired (in, out) offers from the SAME seller to prevent unpaired inverted-price bugs
    // and prefer healthy/verified/organic/rep>=10 sellers so rep=0 model-substitution scams
    // (e.g. diffCount>0 traps) never hijack the reported spot floor.
    const bestCleanByModel = new Map<string, { in: number; out: number; blended: number; listIn?: number }>();
    const bestFallbackByModel = new Map<string, { in: number; out: number; blended: number; listIn?: number }>();
    const freeModels = new Set<string>();
    const blockedPeers = new Set([
      'b269dc2c211dfcd926222b4b2b82a731d22fb1a6', // Edith AI (wash trading)
      'cac84d951c52407e4105a54e54177f77bb7c71b4', // HallPass (2/2 ERROR timeout/502)
      'a18699a66e6c5d1ce18e38ce27f372468ea5d283', // Musy Labs (false 10x cache discount + token overbilling)
    ]);

    for (const l of listings) {
      const model = (l.model ?? l.advertised_as) as string | undefined;
      if (!model) continue;

      const peerId = String(l.peer_id ?? l.peerId ?? '').trim().toLowerCase();
      if (peerId && blockedPeers.has(peerId)) continue;

      const caps = Array.isArray(l.capabilities) ? l.capabilities.map((c) => String(c).toLowerCase()) : [];
      if (caps.length > 0 && !caps.includes('chat')) continue;

      const inPerM = num(l.input_usd_per_m);
      const outPerM = num(l.output_usd_per_m);
      const listIn = num(l.list_input_usd_per_m);
      const free = l.free === true;

      if (free) freeModels.add(model);

      const hasTrustMeta =
        l.health !== undefined || l.reputation !== undefined || l.verified !== undefined || l.organic !== undefined;
      const rep = num(l.reputation);
      const isCleanSeller =
        !hasTrustMeta ||
        ((l.health === undefined || l.health === 'healthy') &&
          l.live !== false &&
          l.verified !== false &&
          l.organic !== false &&
          (rep === undefined || rep >= 10));

      const save = num(l.save_pct);
      if (save !== undefined && isCleanSeller) savePcts.push(save);

      if (inPerM === undefined || outPerM === undefined) continue;
      // Reject inverted quotes where input > 1.5x output on paid rows.
      if (outPerM > 0 && inPerM > outPerM * 1.5) continue;
      // Reject $0/$0 scam listings on models that have a published non-zero list price unless explicitly clean.
      if (inPerM === 0 && outPerM === 0 && listIn !== undefined && listIn > 0 && !isCleanSeller) continue;

      const blended = (3 * inPerM + outPerM) / 4;
      const targetMap = isCleanSeller ? bestCleanByModel : bestFallbackByModel;
      const prev = targetMap.get(model);
      if (!prev || blended < prev.blended) {
        targetMap.set(model, { in: inPerM, out: outPerM, blended, listIn: listIn ?? prev?.listIn });
      } else if (listIn !== undefined && prev.listIn === undefined) {
        prev.listIn = listIn;
      }
    }

    const bestByModel = new Map<string, { in: number; out: number; listIn?: number }>();
    for (const [m, e] of bestFallbackByModel) bestByModel.set(m, e);
    for (const [m, e] of bestCleanByModel) bestByModel.set(m, e);

    for (const modelId of freeModels) {
      models.push({ modelId, metric: 'is_free', value: 1, dataClass: 'observed', unit: 'boolean' });
    }

    for (const [modelId, e] of bestByModel) {
      const push = (metric: string, value: number | undefined, unit: Unit) => {
        if (value === undefined) return;
        models.push({ modelId, metric, value, dataClass: 'observed', unit });
      };
      push('price_in_per_1m', e.in, 'usd_per_1m');
      push('price_out_per_1m', e.out, 'usd_per_1m');
      push('list_price_in_per_1m', e.listIn, 'usd_per_1m');
    }

    const network: NetworkRow[] = [
      { metric: 'offers_count', value: total, unit: 'count', dataClass: 'observed' },
      { metric: 'models_with_offers_count', value: bestByModel.size, unit: 'count', dataClass: 'derived', formula: 'distinct models in the prices page' },
    ];
    const medianSave = median(savePcts);
    if (medianSave !== null) {
      network.push({
        metric: 'savings_pct_median',
        value: medianSave,
        unit: 'pct',
        dataClass: 'derived',
        formula: 'median(save_pct) over listings that publish an official list price',
      });
    }

    const violations: Violation[] = [];
    if (listings.length < total) {
      violations.push({
        rule: 'antseed/prices:page-truncated',
        detail: `Received ${listings.length} of ${total} listings; discount median is computed over the page, with ${savePcts.length} priced rows.`,
        severity: 'warn',
      });
    }

    return { groups: [{ protocol: 'antseed', network, models, violations }] };
  },
});

// ─────────────────────────────── health: honest uptime ───────────────────────────────

export const antseedHealthAdapter = antseedAdapter({
  id: 'market:antseed-health',
  path: '/api/v1/network/health',
  adapterClass: 'market',
  cadenceMinutes: 15,
  limitations: [
    'health_pct is computed from reported services only; services that never reported are counted separately as `unknown`.',
  ],
  normalize: (payload) => {
    const data = payload.data as
      | { services?: number; reported?: number; healthy?: number; failing?: number; unknown?: number; sellers?: number; requests_last_hour?: number; at_ts?: number }
      | undefined;
    if (!data || data.services === undefined) throw new Error('antseed/health: payload has no data.services — contract changed');

    const reported = num(data.reported) ?? 0;
    const healthy = num(data.healthy) ?? 0;

    const network: NetworkRow[] = [
      { metric: 'services_count', value: num(data.services) ?? 0, unit: 'count', dataClass: 'observed' },
      { metric: 'services_reported', value: reported, unit: 'count', dataClass: 'observed' },
      { metric: 'services_healthy', value: healthy, unit: 'count', dataClass: 'observed' },
      { metric: 'services_failing', value: num(data.failing) ?? 0, unit: 'count', dataClass: 'observed' },
      { metric: 'services_unknown', value: num(data.unknown) ?? 0, unit: 'count', dataClass: 'observed' },
    ];

    if (reported > 0) {
      network.push({
        metric: 'health_pct',
        value: (healthy / reported) * 100,
        unit: 'pct',
        dataClass: 'derived',
        formula: 'healthy / reported * 100',
      });
    }

    const req = num(data.requests_last_hour);
    if (req !== undefined) network.push({ metric: 'requests_last_hour', value: req, unit: 'count', dataClass: 'observed' });

    const sourceTs = num(data.at_ts);
    return {
      groups: [{ protocol: 'antseed', network }],
      sourceTs: sourceTs === undefined ? undefined : new Date(sourceTs * 1000).toISOString(),
    };
  },
});

// ─────────────────────────────── staking: bonded supply ───────────────────────────────

export const antseedStakingAdapter = antseedAdapter({
  id: 'market:antseed-staking',
  path: '/api/v1/staking/pools',
  adapterClass: 'market',
  cadenceMinutes: 60,
  limitations: [
    'Stake is ANTS-denominated. staked_usd is derived by lib/derive.ts from staked_ants and the token price, and is never stored as if observed.',
    'reward_per_power_ants is a protocol-specific unit, not an APR; no APR is published here.',
  ],
  normalize: (payload) => {
    const data = payload.data as
      | {
          epoch?: number;
          total_stake_ants?: number;
          total_principal_ants?: number;
          total_power_ants?: number;
          pools?: number;
          positions?: number;
          stakers?: number;
          staked_pct_of_circulating?: number;
          restake_bonus_pct?: number;
          degraded?: boolean;
          reason?: string | null;
        }
      | undefined;
    if (!data || data.total_stake_ants === undefined) throw new Error('antseed/staking: payload has no data.total_stake_ants — contract changed');

    const network: NetworkRow[] = [
      { metric: 'staked_ants', value: num(data.total_stake_ants) ?? 0, unit: 'count', dataClass: 'observed' },
      { metric: 'staking_epoch', value: num(data.epoch) ?? 0, unit: 'count', dataClass: 'observed' },
    ];
    const principal = num(data.total_principal_ants);
    if (principal !== undefined) network.push({ metric: 'staked_principal_ants', value: principal, unit: 'count', dataClass: 'observed' });
    const stakers = num(data.stakers);
    if (stakers !== undefined) network.push({ metric: 'stakers_count', value: stakers, unit: 'count', dataClass: 'observed' });
    const pools = num(data.pools);
    if (pools !== undefined) network.push({ metric: 'staking_pools_count', value: pools, unit: 'count', dataClass: 'observed' });
    const positions = num(data.positions);
    if (positions !== undefined) network.push({ metric: 'staking_positions_count', value: positions, unit: 'count', dataClass: 'observed' });
    const stakedPct = num(data.staked_pct_of_circulating);
    if (stakedPct !== undefined) network.push({ metric: 'staked_pct', value: stakedPct, unit: 'pct', dataClass: 'observed' });

    const violations: Violation[] = [];
    if (data.degraded === true) {
      violations.push({
        rule: 'antseed/staking:degraded',
        detail: `Protocol reports degraded staking data: ${data.reason ?? 'no reason given'}`,
        severity: 'warn',
      });
    }

    return { groups: [{ protocol: 'antseed', network, violations }] };
  },
});

// ────────────────────── settlement: totals via the documented endpoint ──────────────────────
// The root `/` endpoint (lib/adapters/settlement.ts) is kept as the primary source because
// its payload is verified against the rendered dashboard. /network/summary is used here only
// to confirm they agree; a divergence is recorded, never averaged.

type SummaryPayload = {
  data?: {
    lifetime?: { settled_usd?: string; settled_micro?: number };
    windows?: Record<string, { settled_usd?: string }>;
    tokens_consumed?: { total?: number; paid?: number; free?: number };
    paid_usage_24h?: { requests?: number; tokens?: number; free_requests?: number; free_tokens?: number };
    run_rate?: {
      settled_7d_usd?: string | number;
      organic?: { settled_7d_usd?: string | number };
    };
    ants?: {
      burned_ants?: number;
    };
  };
};

export const antseedSummaryAdapter: Adapter = {
  id: 'settlement:antseed-summary',
  protocol: 'antseed',
  adapterClass: 'settlement',
  version: '1.1.0',
  endpoint: 'https://antseedstats.com/api/v1/network/summary',
  cadenceMinutes: 15,
  limitations: [
    'Cross-checks lifetime settled USD against the root settlement adapter without overwriting `volume_usd`.',
    'Organic 7d share is reported by antseedstats.com using its organic seller classifier, not independently verified on-chain.',
  ],
  async fetch() {
    const { data, res } = await fetchJson<SummaryPayload>('https://antseedstats.com/api/v1/network/summary', {
      timeoutMs: 45_000,
      retries: 2,
      headers: { accept: 'application/json' },
    });
    return { res, data };
  },
  normalize(data) {
    const p = data as SummaryPayload | null;
    const settled = num(p?.data?.lifetime?.settled_usd);
    if (settled === undefined) throw new Error('antseed/summary: payload has no data.lifetime.settled_usd — contract changed');
    // Emitted under distinct names so primary settlement metrics stay single-owner.
    const network: NetworkRow[] = [
      {
        metric: 'volume_usd_summary_endpoint',
        value: settled,
        unit: 'usd',
        dataClass: 'observed',
      },
    ];

    const freeTokens = num(p?.data?.tokens_consumed?.free);
    if (freeTokens !== undefined) {
      network.push({ metric: 'tokens_free', value: freeTokens, unit: 'tokens', dataClass: 'observed' });
    }
    const paid24h = num(p?.data?.paid_usage_24h?.tokens);
    if (paid24h !== undefined) {
      network.push({ metric: 'tokens_24h_paid', value: paid24h, unit: 'tokens', dataClass: 'observed' });
    }
    const free24h = num(p?.data?.paid_usage_24h?.free_tokens);
    if (free24h !== undefined) {
      network.push({ metric: 'tokens_24h_free', value: free24h, unit: 'tokens', dataClass: 'observed' });
    }

    const vol7d = num(p?.data?.run_rate?.settled_7d_usd);
    const org7d = num(p?.data?.run_rate?.organic?.settled_7d_usd);
    if (vol7d !== undefined) {
      network.push({ metric: 'volume_7d_run_rate_usd', value: vol7d, unit: 'usd', dataClass: 'observed' });
    }
    if (org7d !== undefined) {
      network.push({ metric: 'volume_7d_organic_usd', value: org7d, unit: 'usd', dataClass: 'observed' });
    }
    if (vol7d !== undefined && vol7d > 0 && org7d !== undefined) {
      network.push({
        metric: 'organic_share_7d_pct',
        value: (org7d / vol7d) * 100,
        unit: 'pct',
        dataClass: 'derived',
        formula: 'run_rate.organic.settled_7d_usd / run_rate.settled_7d_usd * 100',
      });
    }

    const burned = num(p?.data?.ants?.burned_ants);
    if (burned !== undefined) {
      network.push({ metric: 'burned_ants', value: burned, unit: 'count', dataClass: 'observed' });
    }

    return {
      groups: [{ protocol: 'antseed', network }],
    };
  },
};

export type { AdapterContext };
