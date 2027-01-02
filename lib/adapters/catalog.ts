// Catalog adapter — ONE class of adapter that covers tier D entirely and gives every
// protocol a model list and a price surface (plan §7).
//
// Every protocol invents its own `/v1/models` dialect. Rather than five near-identical
// files, there is one factory plus an explicit per-protocol pricing extractor. Adding a
// 25th protocol is a config line, which is the acceptance test in plan §14.
//
// Pricing units differ per protocol and are normalised to USD per 1M tokens:
//   openai   {pricing:{input,output}}           -> per 1M already
//   venice   {model_spec:{pricing:{input:{usd}}}} -> per 1M already
//   chutes   {price:{input:{usd}}}              -> per 1M already
//   redpill  {pricing:{prompt,completion}}      -> per token, x1e6
//   none     (catalog only)

import { fetchJson, fetchRaw } from '../http.ts';
import type { Adapter, ModelRow, NormalizedResult, Violation } from './types.ts';

type RawModel = Record<string, unknown>;

type PricingDialect =
  | 'openai'
  | 'venice'
  | 'chutes'
  | 'redpill'
  | 'minirouter'
  | 'zerog'
  | 'ionet'
  | 'primeintellect'
  | 'saygm'
  | 'tinfoil'
  | 'nanogpt'
  | 'architect'
  | 'chit402'
  | 'ppq'
  | 'opencheap'
  | 'taifoon'
  | 'unaligned'
  | 'wowz'
  | 'depinas'
  | 'none';

type CatalogConfig = {
  id: string;
  protocol: string;
  endpoint: string;
  pricing: PricingDialect;
  /** Top-level array key (`data` by default; `models` for Unaligned). */
  listKey?: 'data' | 'models';
  /** Does this endpoint expose a TEE flag we can carry as a claim? */
  teeFlag?: (m: RawModel) => boolean | undefined;
  /** Optional provider/seller list per model. */
  providersField?: string;
  /** Optional per-model throughput / latency extractors (average, never labelled p50). */
  perfMetrics?: (m: RawModel) => { tpsAvg?: number; ttftAvgMs?: number };
};

function num(v: unknown): number | undefined {
  const n = typeof v === 'string' ? Number(v) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Some protocols publish USD per single token, others per 1M tokens.
 * This conversion exists exactly once: a duplicate would let one protocol drift by 1e6.
 */
function perTokenToPer1M(pricing: Record<string, unknown> | undefined): { in?: number; out?: number } {
  const prompt = num(pricing?.prompt);
  const completion = num(pricing?.completion);
  return {
    in: prompt === undefined ? undefined : prompt * 1e6,
    out: completion === undefined ? undefined : completion * 1e6,
  };
}

function priceFrom(m: RawModel, dialect: PricingDialect): { in?: number; out?: number } {
  const pricing = m.pricing as Record<string, unknown> | undefined;
  const spec = (m.model_spec as Record<string, unknown> | undefined)?.pricing as Record<string, unknown> | undefined;

  switch (dialect) {
    case 'openai': {
      // NearAI: numeric per-1M fields plus per-token strings. Prefer the per-1M fields.
      const inUsd = num(pricing?.input);
      const outUsd = num(pricing?.output);
      if (inUsd !== undefined && outUsd !== undefined) return { in: inUsd, out: outUsd };
      return perTokenToPer1M(pricing);
    }
    case 'venice': {
      const input = spec?.input as Record<string, unknown> | undefined;
      const output = spec?.output as Record<string, unknown> | undefined;
      return { in: num(input?.usd), out: num(output?.usd) };
    }
    case 'chutes': {
      const price = m.price as Record<string, unknown> | undefined;
      const input = price?.input as Record<string, unknown> | undefined;
      const output = price?.output as Record<string, unknown> | undefined;
      return { in: num(input?.usd), out: num(output?.usd) };
    }
    case 'redpill': {
      // Strings in USD per single token.
      return perTokenToPer1M(pricing);
    }
    case 'minirouter': {
      // MiniRouter publishes `pricing: { input, output }` in USD per single token (string/number).
      const inp = num(pricing?.input);
      const out = num(pricing?.output);
      return {
        in: inp === undefined ? undefined : inp * 1e6,
        out: out === undefined ? undefined : out * 1e6,
      };
    }
    case 'zerog': {
      // 0G Private Computer router publishes `pricing_usd: { prompt, completion }` per token.
      const pricingUsd = m.pricing_usd as Record<string, unknown> | undefined;
      return perTokenToPer1M(pricingUsd);
    }
    case 'ionet': {
      // IO Intelligence publishes top-level `input_token_price` / `output_token_price` per token.
      const inp = num(m.input_token_price);
      const out = num(m.output_token_price);
      return {
        in: inp === undefined ? undefined : inp * 1e6,
        out: out === undefined ? undefined : out * 1e6,
      };
    }
    case 'primeintellect': {
      // Prime Intellect publishes `pricing: { input_usd_per_mtok, output_usd_per_mtok }` per 1M.
      return {
        in: num(pricing?.input_usd_per_mtok),
        out: num(pricing?.output_usd_per_mtok),
      };
    }
    case 'saygm': {
      // SayGM (Bittensor SN28) publishes nanodollars per million tokens: / 1e9 -> USD/1M.
      const dims = pricing?.dimensions as Record<string, unknown> | undefined;
      const inp = num(dims?.input_per_mtok_ndollars);
      const out = num(dims?.output_per_mtok_ndollars);
      return {
        in: inp === undefined ? undefined : inp / 1e9,
        out: out === undefined ? undefined : out / 1e9,
      };
    }
    case 'tinfoil': {
      // Tinfoil publishes explicit per-1M fields: inputTokenPricePer1M / outputTokenPricePer1M.
      return {
        in: num(pricing?.inputTokenPricePer1M),
        out: num(pricing?.outputTokenPricePer1M),
      };
    }
    case 'nanogpt': {
      // NanoGPT detailed catalog publishes `pricing: { prompt, completion, unit: "per_million_tokens" }`.
      const prompt = num(pricing?.prompt);
      const completion = num(pricing?.completion);
      if (prompt === undefined || completion === undefined) return {};
      const unit = typeof pricing?.unit === 'string' ? pricing.unit.toLowerCase() : '';
      const mult = unit === 'per_million_tokens' || prompt > 0.001 || completion > 0.001 ? 1 : 1e6;
      return {
        in: prompt * mult,
        out: completion * mult,
      };
    }
    case 'architect': {
      // Architect Inference publishes top-level `min_input_usd_per_mtok` / `min_output_usd_per_mtok` (per 1M).
      return {
        in: num(m.min_input_usd_per_mtok) ?? num(pricing?.min_input_usd_per_mtok),
        out: num(m.min_output_usd_per_mtok) ?? num(pricing?.min_output_usd_per_mtok),
      };
    }
    case 'chit402': {
      // Chit402 publishes `pricing: { price_per_million: { input, output } }` (USD/1M).
      const ppm = pricing?.price_per_million as Record<string, unknown> | undefined;
      return {
        in: num(ppm?.input),
        out: num(ppm?.output),
      };
    }
    case 'ppq': {
      // PayPerQ (ppq.ai) publishes `pricing: { input_per_1M_tokens, output_per_1M_tokens }` (USD/1M).
      return {
        in: num(pricing?.input_per_1M_tokens),
        out: num(pricing?.output_per_1M_tokens),
      };
    }
    case 'opencheap': {
      // OpenCheap publishes `price: { promptUsdPerM, completionUsdPerM }` (USD/1M).
      const price = (m.price as Record<string, unknown> | undefined) ?? pricing;
      return {
        in: num(price?.promptUsdPerM),
        out: num(price?.completionUsdPerM),
      };
    }
    case 'taifoon': {
      // Taifoon publishes `taifoon: { usd_per_1m: { in, out } }` (USD/1M).
      const t = m.taifoon as Record<string, unknown> | undefined;
      const u = t?.usd_per_1m as Record<string, unknown> | undefined;
      return {
        in: num(u?.in),
        out: num(u?.out),
      };
    }
    case 'unaligned': {
      // Unaligned publishes `price: { input, output }` (USD/1M).
      const price = m.price as Record<string, unknown> | undefined;
      return {
        in: num(price?.input),
        out: num(price?.output),
      };
    }
    case 'wowz': {
      // Wowz Cloud x402 publishes `pricing_usdc: { input_per_million_tokens, output_per_million_tokens }` (USD/1M).
      const pu = m.pricing_usdc as Record<string, unknown> | undefined;
      return {
        in: num(pu?.input_per_million_tokens),
        out: num(pu?.output_per_million_tokens),
      };
    }
    case 'depinas': {
      // DePIN.as publishes `pricing: { input_per_million_tokens, output_per_million_tokens }` (USD/1M).
      return {
        in: num(pricing?.input_per_million_tokens),
        out: num(pricing?.output_per_million_tokens),
      };
    }
    default:
      return {};
  }
}

function hasNonTokenPricing(m: RawModel): boolean {
  const pricing = m.pricing as Record<string, unknown> | undefined;
  if (pricing && typeof pricing === 'object') {
    for (const key of [
      'image',
      'per_image',
      'max_per_image',
      'per_second',
      'per_second_by_resolution',
      'per_unit',
      'per_1k_chars',
      'input_character',
      'per_track',
      'per_generation',
      'default_generation_price',
      'text_input',
      'image_input',
      'audio',
      'video',
      'request',
      'variants',
      'min_charge_usd',
      'per_call',
      'note',
    ]) {
      const val = pricing[key];
      if (val !== undefined && val !== null && val !== '' && (!Array.isArray(val) || val.length > 0)) {
        return true;
      }
    }
  }
  const pricingUsd = m.pricing_usd as Record<string, unknown> | undefined;
  if (pricingUsd && typeof pricingUsd === 'object') {
    for (const key of ['image', 'video', 'audio', 'per_image', 'per_second', 'variants']) {
      const val = pricingUsd[key];
      if (val !== undefined && val !== null && val !== '' && (!Array.isArray(val) || val.length > 0)) {
        return true;
      }
    }
  }
  return false;
}

export function makeCatalogAdapter(cfg: CatalogConfig): Adapter {
  return {
    id: cfg.id,
    protocol: cfg.protocol,
    adapterClass: 'catalog',
    version: '1.0.0',
    endpoint: cfg.endpoint,
    cadenceMinutes: 60,
    limitations: [
      'A published price is a list price, not a realised price.',
      'A TEE flag is a claim by the protocol until an attestation is independently validated.',
    ],

    async fetch() {
      const { data, res } = await fetchJson<Record<string, unknown>>(cfg.endpoint, { timeoutMs: 60_000, retries: 2 });
      return { res, data };
    },

    normalize(data): NormalizedResult {
      const payload = data as Record<string, unknown> | null;
      const listKey = cfg.listKey ?? 'data';
      const models = payload?.[listKey];
      if (!Array.isArray(models)) throw new Error(`${cfg.id}: payload has no ${listKey}[] — contract changed`);

      const rows: ModelRow[] = [];
      const violations: Violation[] = [];
      let priced = 0;

      for (const rawItem of models) {
        const m = rawItem as RawModel;
        const id =
          typeof m.id === 'string' && m.id.trim()
            ? m.id.trim()
            : typeof m.model_id === 'string' && m.model_id.trim()
              ? m.model_id.trim()
              : typeof m.name === 'string' && m.name.trim()
                ? m.name.trim()
                : undefined;
        if (!id) continue;

        const { in: priceIn, out: priceOut } = priceFrom(m, cfg.pricing);
        if (priceIn !== undefined) {
          rows.push({ modelId: id, metric: 'price_in_per_1m', value: priceIn, dataClass: 'observed', unit: 'usd_per_1m' });
        }
        if (priceOut !== undefined) {
          rows.push({ modelId: id, metric: 'price_out_per_1m', value: priceOut, dataClass: 'observed', unit: 'usd_per_1m' });
        }
        if (priceIn !== undefined || priceOut !== undefined || hasNonTokenPricing(m)) priced += 1;

        const context = num(m.context_length) ?? num(m.context_window) ?? num(m.context);
        if (context !== undefined) rows.push({ modelId: id, metric: 'context_length', value: context, dataClass: 'observed', unit: 'count' });

        // Catalog-only protocols (no pricing) must still record that the model EXISTS.
        // Without this row the L3 layer has no evidence the model is served at all.
        if (cfg.pricing === 'none') {
          rows.push({ modelId: id, metric: 'listed', value: 1, dataClass: 'observed', unit: 'boolean' });
        }

        const tee = cfg.teeFlag?.(m);
        if (tee !== undefined) {
          rows.push({ modelId: id, metric: 'is_tee', value: tee ? 1 : 0, dataClass: 'claimed', unit: 'boolean' });
        }

        if (cfg.providersField) {
          const providers = m[cfg.providersField];
          if (Array.isArray(providers)) {
            rows.push({ modelId: id, metric: 'providers_count', value: providers.length, dataClass: 'observed', unit: 'count' });
          }
        }

        if (cfg.perfMetrics) {
          const perf = cfg.perfMetrics(m);
          if (perf.tpsAvg !== undefined && Number.isFinite(perf.tpsAvg) && perf.tpsAvg > 0) {
            rows.push({ modelId: id, metric: 'tps_avg', value: perf.tpsAvg, dataClass: 'observed', unit: 'tokens_per_sec' });
          }
          if (perf.ttftAvgMs !== undefined && Number.isFinite(perf.ttftAvgMs) && perf.ttftAvgMs > 0) {
            rows.push({ modelId: id, metric: 'ttft_avg_ms', value: perf.ttftAvgMs, dataClass: 'observed', unit: 'ms' });
          }
        }
      }

      // A catalog with prices that is mostly unpriced would silently break every savings
      // calculation downstream, so it is a recorded violation rather than a quiet gap.
      if (cfg.pricing !== 'none' && models.length > 0 && priced / models.length < 0.9) {
        violations.push({
          rule: 'catalog:unpriced-models',
          detail: `Only ${priced}/${models.length} models carry a price (${((priced / models.length) * 100).toFixed(1)}%). Savings figures would be partial.`,
          severity: 'warn',
        });
      }

      return {
        groups: [
          {
            protocol: cfg.protocol,
            network: [{ metric: 'models_count', value: models.length, unit: 'count', dataClass: 'observed' }],
            models: rows,
            violations,
          },
        ],
      };
    },
  };
}

// ─────────────────────────────── registry of catalog adapters ───────────────────────────────

export const catalogAdapters: Adapter[] = [
  makeCatalogAdapter({
    id: 'catalog:venice',
    protocol: 'venice',
    endpoint: 'https://api.venice.ai/api/v1/models',
    pricing: 'venice',
  }),
  makeCatalogAdapter({
    id: 'catalog:nearai',
    protocol: 'nearai',
    endpoint: 'https://cloud-api.near.ai/v1/models',
    pricing: 'openai',
  }),
  makeCatalogAdapter({
    id: 'catalog:chutes',
    protocol: 'chutes',
    endpoint: 'https://llm.chutes.ai/v1/models',
    pricing: 'chutes',
    teeFlag: (m) => m.confidential_compute === true || /-TEE$/i.test(String(m.id ?? '')),
  }),
  makeCatalogAdapter({
    id: 'catalog:morpheus',
    protocol: 'morpheus',
    endpoint: 'https://api.mor.org/api/v1/models',
    pricing: 'none',
  }),
  makeCatalogAdapter({
    id: 'catalog:phala-redpill',
    protocol: 'phala',
    endpoint: 'https://api.redpill.ai/v1/models',
    pricing: 'redpill',
    teeFlag: (m) => (typeof m.is_tee === 'boolean' ? m.is_tee : undefined),
    providersField: 'providers',
  }),
  makeCatalogAdapter({
    id: 'catalog:ambient',
    protocol: 'ambient',
    endpoint: 'https://api.ambient.xyz/v1/models',
    pricing: 'openai',
  }),
  makeCatalogAdapter({
    id: 'catalog:inferencenet',
    protocol: 'inferencenet',
    endpoint: 'https://api.inference.net/v1/models',
    pricing: 'redpill',
  }),
  makeCatalogAdapter({
    id: 'catalog:zerog',
    protocol: 'zerog',
    endpoint: 'https://router-api.0g.ai/v1/models',
    pricing: 'zerog',
    teeFlag: (m) => (typeof m.tee_attested === 'boolean' ? m.tee_attested : undefined),
  }),
  makeCatalogAdapter({
    id: 'catalog:engy',
    protocol: 'engy',
    endpoint: 'https://api.engy.ai/v1/models',
    pricing: 'redpill',
  }),
  makeCatalogAdapter({
    id: 'catalog:ionet',
    protocol: 'ionet',
    endpoint: 'https://api.intelligence.io.solutions/api/v1/models',
    pricing: 'ionet',
    teeFlag: (m) => (typeof m.supports_attestation === 'boolean' ? m.supports_attestation : undefined),
    perfMetrics: (m) => ({
      tpsAvg: num(m.avg_throughput_per_day),
      ttftAvgMs: num(m.avg_latency_ms_per_day),
    }),
  }),
  makeCatalogAdapter({
    id: 'catalog:primeintellect',
    protocol: 'primeintellect',
    endpoint: 'https://api.pinference.ai/api/v1/models',
    pricing: 'primeintellect',
  }),
  makeCatalogAdapter({
    id: 'catalog:blockrun',
    protocol: 'blockrun',
    endpoint: 'https://api.blockrun.ai/v1/models',
    pricing: 'openai',
  }),
  makeCatalogAdapter({
    id: 'catalog:mira',
    protocol: 'mira',
    endpoint: 'https://api.mira.network/v1/models',
    pricing: 'none',
  }),
  makeCatalogAdapter({
    id: 'catalog:targon-sybil',
    protocol: 'targon',
    endpoint: 'https://api.hub.sybil.com/v1/models',
    pricing: 'none',
  }),
  makeCatalogAdapter({
    id: 'catalog:saygm',
    protocol: 'saygm',
    endpoint: 'https://api.saygm.com/v1/models',
    pricing: 'saygm',
    teeFlag: (m) => (typeof m.confidential === 'boolean' ? m.confidential : undefined),
  }),
  makeCatalogAdapter({
    id: 'catalog:tinfoil',
    protocol: 'tinfoil',
    endpoint: 'https://inference.tinfoil.sh/v1/models',
    pricing: 'tinfoil',
    teeFlag: () => true,
  }),
  makeCatalogAdapter({
    id: 'catalog:libertai',
    protocol: 'libertai',
    endpoint: 'https://api.libertai.io/v1/models',
    pricing: 'redpill',
  }),
  makeCatalogAdapter({
    id: 'catalog:nanogpt',
    protocol: 'nanogpt',
    endpoint: 'https://api.nano-gpt.com/api/v1/models?detailed=true',
    pricing: 'nanogpt',
  }),
  makeCatalogAdapter({
    id: 'catalog:nous',
    protocol: 'nous',
    endpoint: 'https://inference-api.nousresearch.com/v1/models',
    pricing: 'redpill',
  }),
  makeCatalogAdapter({
    id: 'catalog:gray',
    protocol: 'gray',
    endpoint: 'https://api.gray.ai/v1/models',
    pricing: 'redpill',
  }),
  makeCatalogAdapter({
    id: 'catalog:minirouter',
    protocol: 'minirouter',
    endpoint: 'https://api.minirouter.sh/v1/models',
    pricing: 'minirouter',
  }),
  // ── Global Crypto / x402 / DePIN / Monero / TEE Expansion (2027-01-02) ──
  makeCatalogAdapter({
    id: 'catalog:architect',
    protocol: 'architect',
    endpoint: 'https://router.inference.architect.co/v1/models',
    pricing: 'architect',
  }),
  makeCatalogAdapter({
    id: 'catalog:aihubmix',
    protocol: 'aihubmix',
    endpoint: 'https://aihubmix.com/api/v1/models',
    pricing: 'openai',
  }),
  makeCatalogAdapter({
    id: 'catalog:obscurify',
    protocol: 'obscurify',
    endpoint: 'https://obscurify.ai/v1/models',
    pricing: 'redpill',
  }),
  makeCatalogAdapter({
    id: 'catalog:chit402',
    protocol: 'chit402',
    endpoint: 'https://api.chit402.com/v1/models',
    pricing: 'chit402',
  }),
  makeCatalogAdapter({
    id: 'catalog:ppq',
    protocol: 'ppq',
    endpoint: 'https://api.ppq.ai/v1/models',
    pricing: 'ppq',
  }),
  makeCatalogAdapter({
    id: 'catalog:fluence',
    protocol: 'fluence',
    endpoint: 'https://api.fluence.cloud/v1/models',
    pricing: 'openai',
  }),
  makeCatalogAdapter({
    id: 'catalog:bazaarlink',
    protocol: 'bazaarlink',
    endpoint: 'https://api.bazaarlink.ai/v1/models',
    pricing: 'redpill',
  }),
  makeCatalogAdapter({
    id: 'catalog:opencheap',
    protocol: 'opencheap',
    endpoint: 'https://app.opencheap.si/api/v1/models',
    pricing: 'opencheap',
  }),
  makeCatalogAdapter({
    id: 'catalog:taifoon',
    protocol: 'taifoon',
    endpoint: 'https://inference.taifoon.dev/v1/models',
    pricing: 'taifoon',
  }),
  makeCatalogAdapter({
    id: 'catalog:nullsink',
    protocol: 'nullsink',
    endpoint: 'https://nullsink.is/v1/models',
    pricing: 'openai',
  }),
  makeCatalogAdapter({
    id: 'catalog:unaligned',
    protocol: 'unaligned',
    endpoint: 'https://api.unaligned.pw/v1/models',
    pricing: 'unaligned',
    listKey: 'models',
  }),
  makeCatalogAdapter({
    id: 'catalog:wowz',
    protocol: 'wowz',
    endpoint: 'https://x402.wowz.cloud/v1/models',
    pricing: 'wowz',
  }),
  makeCatalogAdapter({
    id: 'catalog:veil',
    protocol: 'veil',
    endpoint: 'https://veil.st/v1/models',
    pricing: 'primeintellect',
  }),
  makeCatalogAdapter({
    id: 'catalog:adverserial',
    protocol: 'adverserial',
    endpoint: 'https://api.adverserial.ai/v1/models',
    pricing: 'redpill',
    teeFlag: () => true,
  }),
  makeCatalogAdapter({
    id: 'catalog:depinas',
    protocol: 'depinas',
    endpoint: 'https://depin.as/api/public/v1/models',
    pricing: 'depinas',
  }),
];

// ─────────────────────── x402engine: .well-known/x402 LLM catalog ───────────────────────
// x402engine quotes fixed per-call USDC micropayments rather than USD per 1M tokens.
// We record listed LLM models and `models_count` without converting per-call prices into
// per-1M token prices, keeping price comparisons strictly apples-to-apples.

type X402ServiceItem = {
  id?: string;
  name?: string;
  endpoint?: string;
  price?: string;
};

type X402DiscoveryPayload = {
  categories?: Record<string, X402ServiceItem[]>;
  services?: X402ServiceItem[];
};

const X402ENGINE_ENDPOINT = 'https://x402engine.app/.well-known/x402';

// ─────────────────────── Heurist Mesh: live agent/model registry ───────────────────────

type HeuristMeshMetadata = {
  last_updated?: string;
  agents?: Record<string, { metadata?: { name?: string; description?: string }; tools?: unknown[] }>;
};

const HEURIST_MESH_ENDPOINT = 'https://mesh.heurist.ai/metadata.json';

export const heuristMeshCatalogAdapter: Adapter = {
  id: 'catalog:heurist',
  protocol: 'heurist',
  adapterClass: 'catalog',
  version: '1.0.0',
  endpoint: HEURIST_MESH_ENDPOINT,
  cadenceMinutes: 120,
  limitations: [
    'Reads live Heurist Mesh agent & tool registry from mesh.heurist.ai/metadata.json.',
    'Per-1M LLM token rates are not included in metadata.json, so price_in/out stay unverified.',
  ],

  async fetch() {
    const { data, res } = await fetchJson<HeuristMeshMetadata>(HEURIST_MESH_ENDPOINT, {
      timeoutMs: 30_000,
      retries: 2,
    });
    return { res, data };
  },

  normalize(data): NormalizedResult {
    const payload = data as HeuristMeshMetadata | null;
    const agents = payload?.agents;
    if (!agents || typeof agents !== 'object' || Array.isArray(agents)) {
      throw new Error('catalog:heurist: payload has no agents map — contract changed');
    }
    const keys = Object.keys(agents).filter((k) => k.trim().length > 0);
    const sourceTs = typeof payload.last_updated === 'string' && payload.last_updated.length >= 10 ? payload.last_updated : undefined;
    return {
      groups: [
        {
          protocol: 'heurist',
          network: [{ metric: 'models_count', value: keys.length, unit: 'count', dataClass: 'observed', sourceTs }],
          models: keys.slice(0, 200).map((id) => ({
            modelId: id,
            metric: 'listed',
            value: 1,
            dataClass: 'observed' as const,
            unit: 'boolean' as const,
          })),
        },
      ],
    };
  },
};

export const x402engineCatalogAdapter: Adapter = {
  id: 'catalog:x402engine',
  protocol: 'x402engine',
  adapterClass: 'catalog',
  version: '1.0.0',
  endpoint: X402ENGINE_ENDPOINT,
  cadenceMinutes: 60,
  limitations: [
    'Lists LLM routes from /.well-known/x402 (id prefix "llm-").',
    'x402engine prices calls per request in USDC rather than per 1M tokens, so per-1M prices stay absent.',
  ],

  async fetch() {
    const { data, res } = await fetchJson<X402DiscoveryPayload>(X402ENGINE_ENDPOINT, {
      timeoutMs: 60_000,
      retries: 2,
    });
    return { res, data };
  },

  normalize(data): NormalizedResult {
    const payload = data as X402DiscoveryPayload | null;
    const candidates = Array.isArray(payload?.categories?.compute)
      ? payload.categories.compute
      : Array.isArray(payload?.services)
        ? payload.services
        : null;
    if (!candidates) {
      throw new Error('catalog:x402engine: payload has neither categories.compute[] nor services[] — contract changed');
    }

    const seen = new Set<string>();
    const rows: ModelRow[] = [];
    for (const item of candidates) {
      const rawId = typeof item.id === 'string' ? item.id.trim() : '';
      if (!rawId.startsWith('llm-')) continue;
      const modelId = rawId.slice(4);
      if (!modelId || seen.has(modelId)) continue;
      seen.add(modelId);
      rows.push({ modelId, metric: 'listed', value: 1, dataClass: 'observed', unit: 'boolean' });
    }

    return {
      groups: [
        {
          protocol: 'x402engine',
          network: [{ metric: 'models_count', value: seen.size, unit: 'count', dataClass: 'observed' }],
          models: rows,
        },
      ],
    };
  },
};

// ─────────────── OpenRouter public provider ItemList JSON-LD catalog factory ───────────────
// Several decentralized GPU providers expose their live served model roster publicly on
// OpenRouter (`https://openrouter.ai/provider/<slug>`) via standard schema.org ItemList JSON-LD
// while gating their direct `/v1/models` endpoint behind an API key. We read only the listed
// model ids (no fabricated pricing) and state the OpenRouter channel limitation explicitly.

type OpenRouterJsonLd = {
  '@type'?: string;
  itemListElement?: Array<{ item?: string }>;
};

export function extractOpenRouterJsonLdModels(html: string): string[] {
  const seen = new Set<string>();
  const matches = html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const m of matches) {
    try {
      const parsed = JSON.parse(m[1] ?? '') as OpenRouterJsonLd;
      if (parsed['@type'] !== 'ItemList' || !Array.isArray(parsed.itemListElement)) continue;
      for (const el of parsed.itemListElement) {
        const raw = typeof el.item === 'string' ? el.item.trim() : '';
        const slug = raw.replace(/^https?:\/\/openrouter\.ai\//i, '').replace(/^\//, '');
        if (slug && slug.includes('/')) seen.add(slug);
      }
    } catch {
      // Ignore unrelated malformed JSON-LD blocks on the page.
    }
  }
  return [...seen];
}

function makeOpenRouterProviderAdapter(cfg: { id: string; protocol: string; providerSlug: string }): Adapter {
  const endpoint = `https://openrouter.ai/provider/${cfg.providerSlug}`;
  return {
    id: cfg.id,
    protocol: cfg.protocol,
    adapterClass: 'catalog',
    version: '1.0.0',
    endpoint,
    cadenceMinutes: 180,
    limitations: [
      `Reads the public schema.org ItemList JSON-LD of models routed through ${cfg.providerSlug} on OpenRouter.`,
      'Reflects OpenRouter-exposed models only; private/direct models outside OpenRouter are not counted.',
    ],

    async fetch() {
      const res = await fetchRaw(endpoint, { timeoutMs: 45_000, retries: 2, accept: 'text/html' });
      return { res, data: res.ok ? res.body : null };
    },

    normalize(data): NormalizedResult {
      if (typeof data !== 'string') throw new Error(`${cfg.id}: expected HTML body`);
      const modelIds = extractOpenRouterJsonLdModels(data);
      if (modelIds.length === 0) {
        throw new Error(`${cfg.id}: no schema.org ItemList models found on ${endpoint}`);
      }
      const rows: ModelRow[] = modelIds.map((modelId) => ({
        modelId,
        metric: 'listed',
        value: 1,
        dataClass: 'observed',
        unit: 'boolean',
      }));
      return {
        groups: [
          {
            protocol: cfg.protocol,
            network: [{ metric: 'models_count', value: modelIds.length, unit: 'count', dataClass: 'observed' }],
            models: rows,
          },
        ],
      };
    },
  };
}

export const openrouterProviderAdapters: Adapter[] = [
  makeOpenRouterProviderAdapter({ id: 'catalog:pearl-openrouter', protocol: 'pearl', providerSlug: 'pearl-research' }),
  makeOpenRouterProviderAdapter({ id: 'catalog:darkbloom-openrouter', protocol: 'darkbloom', providerSlug: 'darkbloom' }),
  makeOpenRouterProviderAdapter({ id: 'catalog:akashml-openrouter', protocol: 'akashml', providerSlug: 'akashml' }),
  makeOpenRouterProviderAdapter({ id: 'catalog:hyperbolic-openrouter', protocol: 'hyperbolic', providerSlug: 'hyperbolic' }),
  makeOpenRouterProviderAdapter({ id: 'catalog:parasail-openrouter', protocol: 'parasail', providerSlug: 'parasail' }),
  makeOpenRouterProviderAdapter({ id: 'catalog:confidential-ai-openrouter', protocol: 'confidential-ai', providerSlug: 'confidential-ai' }),
];

// ─────────────── Arcium Blackthorn: first-party docs models.md catalog ───────────────
// Hosted bt-api.arcium.com/v1/models requires authenticated confidential session / tunnel access;
// Arcium publishes its exact Sealed & CVM model tables at https://docs.arcium.com/blackthorn/models.md.
// Recorded with dataClass: 'claimed' (documented reference rather than live /v1/models JSON).

const ARCIUM_MODELS_ENDPOINT = 'https://docs.arcium.com/blackthorn/models.md';

export function extractArciumMarkdownModels(markdown: string): string[] {
  const seen = new Set<string>();
  const lines = markdown.split(/\r?\n/);
  let inModelTable = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^\|\s*Model ID\s*\|/i.test(trimmed)) {
      inModelTable = true;
      continue;
    }
    if (!inModelTable) continue;
    if (!trimmed.startsWith('|')) {
      inModelTable = false;
      continue;
    }
    if (/^\|\s*-+/.test(trimmed)) continue;
    const firstCell = trimmed.split('|')[1] ?? '';
    const match = firstCell.match(/`([^`]+)`/);
    const id = match?.[1]?.trim();
    if (id) seen.add(id);
  }
  return [...seen];
}

export const arciumBlackthornModelsAdapter: Adapter = {
  id: 'catalog:arcium-blackthorn',
  protocol: 'arcium-blackthorn',
  adapterClass: 'catalog',
  version: '1.0.0',
  endpoint: ARCIUM_MODELS_ENDPOINT,
  cadenceMinutes: 180,
  limitations: [
    'Reads Arcium first-party Sealed & CVM model tables from docs.arcium.com/blackthorn/models.md.',
    'Marked as dataClass `claimed` until bt-api.arcium.com/v1/models is publicly readable without auth.',
  ],

  async fetch() {
    const res = await fetchRaw(ARCIUM_MODELS_ENDPOINT, { timeoutMs: 30_000, retries: 2, accept: 'text/markdown,text/plain' });
    return { res, data: res.ok ? res.body : null };
  },

  normalize(data): NormalizedResult {
    if (typeof data !== 'string') throw new Error('catalog:arcium-blackthorn: expected markdown text');
    const modelIds = extractArciumMarkdownModels(data);
    if (modelIds.length === 0) {
      throw new Error('catalog:arcium-blackthorn: no Model ID rows parsed from docs.arcium.com/blackthorn/models.md');
    }
    return {
      groups: [
        {
          protocol: 'arcium-blackthorn',
          network: [{ metric: 'models_count', value: modelIds.length, unit: 'count', dataClass: 'claimed' }],
          models: modelIds.map((modelId) => ({
            modelId,
            metric: 'listed',
            value: 1,
            dataClass: 'claimed',
            unit: 'boolean',
          })),
        },
      ],
    };
  },
};

// ─────────────── Bankr: first-party docs/llm-gateway/models.md catalog ───────────────
// Direct https://llm.bankr.bot/v1/models returns HTTP 401 without an API key; Bankr publishes its
// active supported model tables at https://docs.bankr.bot/docs/llm-gateway/models.md (deprecated
// models are struck through with `~~...~~` and excluded). Recorded as dataClass `claimed`.

const BANKR_MODELS_ENDPOINT = 'https://docs.bankr.bot/docs/llm-gateway/models.md';

export function extractBankrMarkdownModels(markdown: string): string[] {
  const seen = new Set<string>();
  for (const line of markdown.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|')) continue;
    const firstCell = (trimmed.split('|')[1] ?? '').trim();
    if (!firstCell || firstCell.includes('~~')) continue;
    const match = firstCell.match(/^`([a-z0-9._/-]+)`$/i);
    const id = match?.[1]?.trim();
    if (id) seen.add(id);
  }
  return [...seen];
}

export const bankrDocsModelsAdapter: Adapter = {
  id: 'catalog:bankr-docs',
  protocol: 'bankr',
  adapterClass: 'catalog',
  version: '1.0.0',
  endpoint: BANKR_MODELS_ENDPOINT,
  cadenceMinutes: 180,
  limitations: [
    'Reads active non-deprecated model IDs from docs.bankr.bot/docs/llm-gateway/models.md.',
    'Marked as dataClass `claimed` until llm.bankr.bot/v1/models exposes unauthenticated JSON.',
  ],

  async fetch() {
    const res = await fetchRaw(BANKR_MODELS_ENDPOINT, { timeoutMs: 30_000, retries: 2, accept: 'text/markdown,text/plain' });
    return { res, data: res.ok ? res.body : null };
  },

  normalize(data): NormalizedResult {
    if (typeof data !== 'string') throw new Error('catalog:bankr-docs: expected markdown text');
    const modelIds = extractBankrMarkdownModels(data);
    if (modelIds.length === 0) {
      throw new Error('catalog:bankr-docs: no active model IDs parsed from docs.bankr.bot/docs/llm-gateway/models.md');
    }
    return {
      groups: [
        {
          protocol: 'bankr',
          network: [{ metric: 'models_count', value: modelIds.length, unit: 'count', dataClass: 'claimed' }],
          models: modelIds.map((modelId) => ({
            modelId,
            metric: 'listed',
            value: 1,
            dataClass: 'claimed',
            unit: 'boolean',
          })),
        },
      ],
    };
  },
};

// ─────────────── GaiaNet: public network nodes directory ───────────────
// https://api.gaianet.ai/api/v1/network/nodes/ lists live edge nodes and their served `model_name`.

type GaiaNodeItem = {
  node_id?: string;
  model_name?: string;
  status?: string;
};

type GaiaNodesPayload = {
  code?: number;
  data?: {
    objects?: GaiaNodeItem[];
  };
};

const GAIANET_NODES_ENDPOINT = 'https://api.gaianet.ai/api/v1/network/nodes/';

export const gaianetNodesAdapter: Adapter = {
  id: 'catalog:gaianet-nodes',
  protocol: 'gaianet',
  adapterClass: 'catalog',
  version: '1.0.0',
  endpoint: GAIANET_NODES_ENDPOINT,
  cadenceMinutes: 120,
  limitations: [
    'Reads the default page of public GaiaNet directory nodes; distinct model_name values represent observed directory listings, not the entire unindexed edge network.',
  ],

  async fetch() {
    const { data, res } = await fetchJson<GaiaNodesPayload>(GAIANET_NODES_ENDPOINT, { timeoutMs: 30_000, retries: 2 });
    return { res, data };
  },

  normalize(data): NormalizedResult {
    const objects = (data as GaiaNodesPayload | null)?.data?.objects;
    if (!Array.isArray(objects)) throw new Error('catalog:gaianet-nodes: payload has no data.objects[]');
    const seen = new Set<string>();
    for (const item of objects) {
      const name = typeof item.model_name === 'string' ? item.model_name.trim() : '';
      if (name) seen.add(name);
    }
    return {
      groups: [
        {
          protocol: 'gaianet',
          network: [{ metric: 'models_count', value: seen.size, unit: 'count', dataClass: 'observed' }],
          models: [...seen].map((modelId) => ({
            modelId,
            metric: 'listed',
            value: 1,
            dataClass: 'observed',
            unit: 'boolean',
          })),
        },
      ],
    };
  },
};
