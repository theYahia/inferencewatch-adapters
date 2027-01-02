// Malibu (malibu.tech) keyless telemetry-v1 and x402 catalog adapters.
//
// Telemetry endpoint (`https://stats.malibu.tech/telemetry/v1.json`) implements
// specs/telemetry-v1.schema.json over the previous completed UTC day for direct API
// and x402 channels only (Antseed seller traffic is explicitly excluded so nothing
// double-counts with AntSeed's adapter). Buyer USD spend (`settled_usd_24h`) is
// intentionally unpublished (`null`) and therefore omitted rather than zero-filled.
//
// Catalog endpoint (`https://x402.malibu.tech/v1/models`) publishes per-1M USD
// input/output prices and public Base / Solana x402 `payTo` settlement addresses.

import { fetchJson } from '../http.ts';
import type { Adapter, ModelRow, NetworkRow, NormalizedResult } from './types.ts';

const TELEMETRY_ENDPOINT = 'https://stats.malibu.tech/telemetry/v1.json';
const CATALOG_ENDPOINT = 'https://x402.malibu.tech/v1/models';

type MalibuTelemetryPayload = {
  schema?: string;
  protocol?: string;
  generated_at?: string;
  window?: string;
  window_start?: string;
  window_end?: string;
  tokens_in_24h?: number;
  tokens_out_24h?: number;
  tokens_cached_24h?: number | null;
  requests_24h?: number;
  settled_usd_24h?: number | null;
  protocol_fee_usd_24h?: number | null;
  active_providers?: number | null;
};

type MalibuX402Model = {
  id?: string;
  context_length?: number;
  x402?: {
    inputUsdPerMillion?: number;
    outputUsdPerMillion?: number;
  };
};

type MalibuX402CatalogPayload = {
  data?: MalibuX402Model[];
};

const num = (v: unknown): number | undefined => {
  const n = typeof v === 'string' ? Number(v) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) ? n : undefined;
};

export const malibuTelemetryAdapter: Adapter = {
  id: 'market:malibu-telemetry',
  protocol: 'malibu',
  adapterClass: 'market',
  version: '1.0.0',
  endpoint: TELEMETRY_ENDPOINT,
  cadenceMinutes: 60,
  limitations: [
    'Covers direct API and x402 channels over the previous completed UTC day; Antseed seller traffic is excluded to avoid double-counting.',
    'Buyer USD spend (`settled_usd_24h`) and protocol fee revenue are intentionally unpublished (`null`); public Base and Solana x402 payTo addresses are listed in roster evidence for on-chain cross-checking.',
  ],

  async fetch() {
    const { data, res } = await fetchJson<MalibuTelemetryPayload>(TELEMETRY_ENDPOINT, {
      timeoutMs: 30_000,
      retries: 2,
    });
    return { res, data };
  },

  normalize(data): NormalizedResult {
    const p = data as MalibuTelemetryPayload | null;
    if (!p || typeof p !== 'object') {
      throw new Error('malibu/telemetry: invalid payload');
    }
    if (p.schema !== 'inference.watch/telemetry/v1') {
      throw new Error(`malibu/telemetry: unexpected schema ${String(p.schema)}`);
    }

    const tokensIn = num(p.tokens_in_24h);
    const tokensOut = num(p.tokens_out_24h);
    const tokensCached = p.tokens_cached_24h === null ? undefined : num(p.tokens_cached_24h);
    const requests = num(p.requests_24h);
    if (tokensIn === undefined || tokensOut === undefined || requests === undefined) {
      throw new Error('malibu/telemetry: missing required tokens_in_24h, tokens_out_24h, or requests_24h');
    }

    const rawTs = p.generated_at ?? p.window_end;
    const sourceTs =
      typeof rawTs === 'string' && Number.isFinite(Date.parse(rawTs))
        ? new Date(Date.parse(rawTs)).toISOString()
        : undefined;
    const periodEnd =
      typeof p.window_end === 'string' && Number.isFinite(Date.parse(p.window_end))
        ? new Date(Date.parse(p.window_end)).toISOString()
        : undefined;

    const network: NetworkRow[] = [
      { metric: 'tokens_in_24h', value: tokensIn, unit: 'tokens', dataClass: 'observed', sourceTs, periodEnd },
      { metric: 'tokens_out_24h', value: tokensOut, unit: 'tokens', dataClass: 'observed', sourceTs, periodEnd },
      { metric: 'requests_24h', value: requests, unit: 'count', dataClass: 'observed', sourceTs, periodEnd },
    ];

    const uncached = Math.max(0, tokensIn) + Math.max(0, tokensOut);
    network.push({
      metric: 'tokens_uncached_24h',
      value: uncached,
      unit: 'tokens',
      dataClass: 'derived',
      formula: 'tokens_in_24h + tokens_out_24h (tokens_in_24h excludes cached input)',
      sourceTs,
      periodEnd,
    });

    const totalRaw = uncached + (tokensCached !== undefined && tokensCached >= 0 ? tokensCached : 0);
    if (tokensCached !== undefined && tokensCached >= 0) {
      network.push({
        metric: 'tokens_cached_24h',
        value: tokensCached,
        unit: 'tokens',
        dataClass: 'observed',
        sourceTs,
        periodEnd,
      });
      if (totalRaw > 0) {
        network.push({
          metric: 'cached_share_pct',
          value: Math.min(100, Math.max(0, (tokensCached / totalRaw) * 100)),
          unit: 'pct',
          dataClass: 'derived',
          formula: 'tokens_cached_24h / (tokens_in_24h + tokens_cached_24h + tokens_out_24h) * 100',
          sourceTs,
          periodEnd,
        });
      }
    }

    network.push({
      metric: 'tokens_24h',
      value: totalRaw,
      unit: 'tokens',
      dataClass: 'derived',
      formula: 'tokens_in_24h + tokens_cached_24h + tokens_out_24h',
      sourceTs,
      periodEnd,
    });

    const settledUsd = p.settled_usd_24h === null ? undefined : num(p.settled_usd_24h);
    if (settledUsd !== undefined && settledUsd >= 0) {
      network.push({ metric: 'spend_24h_usd', value: settledUsd, unit: 'usd', dataClass: 'observed', sourceTs, periodEnd });
    }

    const feeUsd = p.protocol_fee_usd_24h === null ? undefined : num(p.protocol_fee_usd_24h);
    if (feeUsd !== undefined && feeUsd >= 0) {
      network.push({ metric: 'fees_usd', value: feeUsd, unit: 'usd', dataClass: 'observed', sourceTs, periodEnd });
    }

    return { groups: [{ protocol: 'malibu', network }], sourceTs };
  },
};

export const malibuCatalogAdapter: Adapter = {
  id: 'catalog:malibu-x402',
  protocol: 'malibu',
  adapterClass: 'catalog',
  version: '1.0.0',
  endpoint: CATALOG_ENDPOINT,
  cadenceMinutes: 60,
  limitations: [
    'Reads the public x402 pay-per-request catalog (subset of models priced directly in Base/Solana USDC).',
    'A published price is a list price, not a realized settlement price.',
  ],

  async fetch() {
    const { data, res } = await fetchJson<MalibuX402CatalogPayload>(CATALOG_ENDPOINT, {
      timeoutMs: 30_000,
      retries: 2,
    });
    return { res, data };
  },

  normalize(data): NormalizedResult {
    const models = (data as MalibuX402CatalogPayload | null)?.data;
    if (!Array.isArray(models)) {
      throw new Error('malibu/catalog: payload has no data[]');
    }

    const rows: ModelRow[] = [];
    for (const m of models) {
      const id = typeof m.id === 'string' && m.id.trim() ? m.id.trim() : undefined;
      if (!id) continue;

      const priceIn = num(m.x402?.inputUsdPerMillion);
      const priceOut = num(m.x402?.outputUsdPerMillion);
      if (priceIn !== undefined && priceIn >= 0) {
        rows.push({ modelId: id, metric: 'price_in_per_1m', value: priceIn, dataClass: 'observed', unit: 'usd_per_1m' });
      }
      if (priceOut !== undefined && priceOut >= 0) {
        rows.push({ modelId: id, metric: 'price_out_per_1m', value: priceOut, dataClass: 'observed', unit: 'usd_per_1m' });
      }
      const ctxLen = num(m.context_length);
      if (ctxLen !== undefined && ctxLen > 0) {
        rows.push({ modelId: id, metric: 'context_length', value: ctxLen, dataClass: 'observed', unit: 'count' });
      }
      // All Malibu models execute inside Intel TDX enclaves (publicly attested at malibu.tech/verify/).
      rows.push({ modelId: id, metric: 'is_tee', value: 1, dataClass: 'claimed', unit: 'boolean' });
    }

    return {
      groups: [
        {
          protocol: 'malibu',
          network: [{ metric: 'models_count', value: models.length, unit: 'count', dataClass: 'observed' }],
          models: rows,
        },
      ],
    };
  },
};
