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
  | 'usd_per_1m'
  | 'onchainrouter'
  | 'offrouter'
  | 'telnyx'
  | 'agentrxi'
  | 'spaceresearch'
  | 'synap402'
  | 'payperwork'
  | 'meowhale'
  | 'basedai'
  | 'kubetee'
  | 'reax'
  | 'verathos'
  | 'kitani'
  | 'apimodels'
  | 'deepinfra'
  | 'novita'
  | 'huggingface'
  | 'requesty'
  | 'zenmux'
  | 'synthetic'
  | 'avian'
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
    in: prompt !== undefined && prompt >= 0 ? prompt * 1e6 : undefined,
    out: completion !== undefined && completion >= 0 ? completion * 1e6 : undefined,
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
    case 'usd_per_1m': {
      // SellInference (Liquid Inference) & OpenAlmond publish `pricing: { input_usd_per_1m, output_usd_per_1m }` (USD/1M).
      return {
        in: num(pricing?.input_usd_per_1m),
        out: num(pricing?.output_usd_per_1m),
      };
    }
    case 'onchainrouter': {
      // OnchainRouter publishes `pricing: { input_per_million_tokens, output_per_million_tokens }` (USD/1M).
      return {
        in: num(pricing?.input_per_million_tokens),
        out: num(pricing?.output_per_million_tokens),
      };
    }
    case 'offrouter': {
      // OffRouter publishes top-level `input_usdc_per_mtok` / `output_usdc_per_mtok` (USD/1M).
      return {
        in: num(m.input_usdc_per_mtok),
        out: num(m.output_usdc_per_mtok),
      };
    }
    case 'telnyx': {
      // Telnyx x402 publishes `pricing: { rates: { input, output } }` (USD/1M).
      const rates = pricing?.rates as Record<string, unknown> | undefined;
      return {
        in: num(rates?.input),
        out: num(rates?.output),
      };
    }
    case 'agentrxi': {
      // AgentRXI publishes `pricing: { per_million_input_tokens_usd, per_million_output_tokens_usd }` (USD/1M).
      return {
        in: num(pricing?.per_million_input_tokens_usd),
        out: num(pricing?.per_million_output_tokens_usd),
      };
    }
    case 'spaceresearch': {
      // SpaceResearch publishes `pricing: { input_per_1m_usd, output_per_1m_usd }` (USD/1M).
      return {
        in: num(pricing?.input_per_1m_usd),
        out: num(pricing?.output_per_1m_usd),
      };
    }
    case 'synap402': {
      // Synap402 publishes `pricing: { prompt_per_million, completion_per_million }` (USD/1M).
      return {
        in: num(pricing?.prompt_per_million),
        out: num(pricing?.completion_per_million),
      };
    }
    case 'payperwork': {
      // PayPerWork lists raw provider_usd_per_million_tokens before its 1.4x gateway markup.
      const raw = m.provider_usd_per_million_tokens as Record<string, unknown> | undefined;
      const inp = num(raw?.input);
      const out = num(raw?.output);
      return {
        in: inp === undefined ? undefined : Number((inp * 1.4).toFixed(6)),
        out: out === undefined ? undefined : Number((out * 1.4).toFixed(6)),
      };
    }
    case 'meowhale': {
      // MEOWHALE publishes `x402: { input_per_1m_usd, output_per_1m_usd }` (USD/1M).
      const x = m.x402 as Record<string, unknown> | undefined;
      return {
        in: num(x?.input_per_1m_usd),
        out: num(x?.output_per_1m_usd),
      };
    }
    case 'basedai': {
      // Based AI publishes `pricing: { inputPerMillionTokens, outputPerMillionTokens }` (USDC/1M).
      return {
        in: num(pricing?.inputPerMillionTokens),
        out: num(pricing?.outputPerMillionTokens),
      };
    }
    case 'kubetee': {
      // KubeTEE (SN90) publishes `usd_per_token: [{ input_cost_per_token, output_cost_per_token }]` (per token).
      const list = Array.isArray(m.usd_per_token) ? (m.usd_per_token as RawModel[]) : [];
      const row = list.find((x) => x.input_cost_per_token != null || x.output_cost_per_token != null);
      const inp = num(row?.input_cost_per_token);
      const out = num(row?.output_cost_per_token);
      return {
        in: inp !== undefined && inp >= 0 ? inp * 1e6 : undefined,
        out: out !== undefined && out >= 0 ? out * 1e6 : undefined,
      };
    }
    case 'reax': {
      // REAX (SN92) publishes `prices: { USD: { global, eu }, output_tokens: "free" }` (USD/1M).
      const prices = m.prices as Record<string, unknown> | undefined;
      const usd = prices?.USD as Record<string, unknown> | undefined;
      const inp = num(usd?.global) ?? num(usd?.eu);
      const out = prices?.output_tokens === 'free' ? 0 : num(usd?.output);
      return { in: inp, out };
    }
    case 'verathos': {
      // Verathos (SN96) publishes `price: { usd_per_million_input_tokens, usd_per_million_output_tokens }`.
      const price = m.price as Record<string, unknown> | undefined;
      return {
        in: num(price?.usd_per_million_input_tokens),
        out: num(price?.usd_per_million_output_tokens),
      };
    }
    case 'kitani': {
      // Kitani (SN132) publishes top-level `suggested_input_price_per_million` / `suggested_output_price_per_million`.
      return {
        in: num(m.suggested_input_price_per_million),
        out: num(m.suggested_output_price_per_million),
      };
    }
    case 'apimodels': {
      // ApiModels publishes `pricing: { currency:"USD", unit:"per_1m_tokens", tiers:[{key:"input",price},{key:"output",price}] }`.
      if (pricing?.unit !== 'per_1m_tokens') return {};
      const tiers = Array.isArray(pricing.tiers) ? (pricing.tiers as RawModel[]) : [];
      const inp = num(tiers.find((t) => t.key === 'input')?.price);
      const out = num(tiers.find((t) => t.key === 'output')?.price);
      return { in: inp, out };
    }
    case 'deepinfra': {
      // DeepInfra publishes `metadata: { pricing: { input_tokens, output_tokens } }` (USD/1M).
      const meta = m.metadata as Record<string, unknown> | undefined;
      const mp = meta?.pricing as Record<string, unknown> | undefined;
      return {
        in: num(mp?.input_tokens),
        out: num(mp?.output_tokens),
      };
    }
    case 'novita': {
      // Novita publishes exact USD/1M decimals under `pricing.{prompt,completion}.price_per_m_decimal`
      // (avoid integer `input_token_price_per_m` which is scaled by 1e4).
      const tiered = Array.isArray(m.tiered_billing_configs) ? (m.tiered_billing_configs[0] as RawModel | undefined) : undefined;
      const src = (m.is_tiered_billing === true ? (tiered?.pricing as Record<string, unknown> | undefined) : undefined) ?? pricing;
      const pr = src?.prompt as Record<string, unknown> | undefined;
      const co = src?.completion as Record<string, unknown> | undefined;
      return {
        in: num(pr?.price_per_m_decimal),
        out: num(co?.price_per_m_decimal),
      };
    }
    case 'huggingface': {
      // HuggingFace Router publishes `providers: [{ status:"live", pricing:{ input, output } }]` (USD/1M).
      const provs = Array.isArray(m.providers) ? (m.providers as RawModel[]) : [];
      let bestIn: number | undefined;
      let bestOut: number | undefined;
      let bestScore = Infinity;
      for (const p of provs) {
        if (p.status !== 'live') continue;
        const pp = p.pricing as Record<string, unknown> | undefined;
        const inp = num(pp?.input);
        const out = num(pp?.output);
        if (inp === undefined || out === undefined || inp < 0 || out < 0) continue;
        const score = 0.75 * inp + 0.25 * out;
        if (score < bestScore) {
          bestScore = score;
          bestIn = inp;
          bestOut = out;
        }
      }
      return { in: bestIn, out: bestOut };
    }
    case 'requesty': {
      // Requesty publishes top-level `input_price` / `output_price` in USD per single token.
      const inp = num(m.input_price);
      const out = num(m.output_price);
      return {
        in: inp !== undefined && inp >= 0 ? inp * 1e6 : undefined,
        out: out !== undefined && out >= 0 ? out * 1e6 : undefined,
      };
    }
    case 'zenmux': {
      // ZenMux publishes plural `pricings: { prompt: [{ value, unit:"perMTokens", currency:"USD" }], completion: [...] }`.
      const prs = m.pricings as Record<string, unknown> | undefined;
      const p0 = Array.isArray(prs?.prompt) ? (prs.prompt[0] as RawModel | undefined) : undefined;
      const c0 = Array.isArray(prs?.completion) ? (prs.completion[0] as RawModel | undefined) : undefined;
      return {
        in: p0?.unit === 'perMTokens' && p0?.currency === 'USD' ? num(p0.value) : undefined,
        out: c0?.unit === 'perMTokens' && c0?.currency === 'USD' ? num(c0.value) : undefined,
      };
    }
    case 'synthetic': {
      // Synthetic publishes per-token USD strings with a leading `$` sign (e.g. "$0.0000006").
      const clean = (v: unknown): number | undefined =>
        typeof v === 'string' ? num(v.trim().replace(/^\$/, '')) : num(v);
      const inp = clean(pricing?.prompt);
      const out = clean(pricing?.completion);
      return {
        in: inp !== undefined && inp >= 0 ? inp * 1e6 : undefined,
        out: out !== undefined && out >= 0 ? out * 1e6 : undefined,
      };
    }
    case 'avian': {
      // Avian publishes `pricing: { input_per_million, output_per_million }` (USD/1M).
      return {
        in: num(pricing?.input_per_million),
        out: num(pricing?.output_per_million),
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
      'usd_per_image_from',
      'usd_per_video_second',
      'usd_per_second',
      'usd_per_1m_chars',
      'per_image_unit',
      'input_characters',
      'output_seconds',
      'input_seconds',
    ]) {
      const val = pricing[key];
      if (val !== undefined && val !== null && val !== '' && (!Array.isArray(val) || val.length > 0)) {
        return true;
      }
    }
    if (
      typeof pricing.unit === 'string' &&
      pricing.unit.trim() !== '' &&
      !['per_1m_tokens', 'USD per 1M tokens', 'per_million_tokens', 'perMTokens'].includes(pricing.unit.trim())
    ) {
      return true;
    }
  }
  const metaPricing = (m.metadata as Record<string, unknown> | undefined)?.pricing as Record<string, unknown> | undefined;
  if (metaPricing && typeof metaPricing === 'object') {
    for (const key of ['input_characters', 'per_image_unit', 'output_seconds', 'input_seconds', 'per_image']) {
      if (metaPricing[key] !== undefined && metaPricing[key] !== null) return true;
    }
  }
  const pricings = m.pricings as Record<string, unknown> | undefined;
  if (pricings && typeof pricings === 'object') {
    for (const key of ['audio_and_video', 'video', 'audio_input', 'image', 'request']) {
      const val = pricings[key];
      if (Array.isArray(val) && val.length > 0) return true;
    }
  }
  if (Array.isArray(m.usd_per_token)) {
    for (const row of m.usd_per_token as RawModel[]) {
      if (row.output_cost_per_image != null || row.output_cost_per_video_per_second != null) return true;
    }
  }
  if (typeof m.modality === 'string' && ['image', 'video', 'audio', 'speech', 'tts', 'stt'].includes(m.modality.toLowerCase())) {
    return true;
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
                : typeof m.model === 'string' && m.model.trim()
                  ? m.model.trim()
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

        const metaObj = m.metadata as Record<string, unknown> | undefined;
        const context =
          num(m.context_length) ??
          num(m.context_window) ??
          num(m.contextWindow) ??
          num(m.contextLength) ??
          num(m.context_size) ??
          num(m.max_input_tokens) ??
          num(metaObj?.context_length) ??
          num(m.context);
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
  // ── Wave 3: Verified Base USDC x402 & Tempo MPP Gateways ──
  makeCatalogAdapter({
    id: 'catalog:liquidinference',
    protocol: 'liquidinference',
    endpoint: 'https://sellinference.com/v1/models',
    pricing: 'usd_per_1m',
  }),
  makeCatalogAdapter({
    id: 'catalog:halfoff',
    protocol: 'halfoff',
    endpoint: 'https://halfoff.dev/x402/v1/models',
    pricing: 'openai',
  }),
  makeCatalogAdapter({
    id: 'catalog:lovelyrouter',
    protocol: 'lovelyrouter',
    endpoint: 'https://lovelyrouter.com/v1/models',
    pricing: 'openai',
  }),
  makeCatalogAdapter({
    id: 'catalog:gondola',
    protocol: 'gondola',
    endpoint: 'https://api.gondola-ai.com/v1/models',
    pricing: 'primeintellect',
  }),
  makeCatalogAdapter({
    id: 'catalog:onchainrouter',
    protocol: 'onchainrouter',
    endpoint: 'https://onchainrouter.dev/v1/models',
    pricing: 'onchainrouter',
  }),
  makeCatalogAdapter({
    id: 'catalog:offrouter',
    protocol: 'offrouter',
    endpoint: 'https://offrouter.org/v1/models',
    pricing: 'offrouter',
    teeFlag: (m) => m.private === true,
  }),
  makeCatalogAdapter({
    id: 'catalog:paxiom',
    protocol: 'paxiom',
    endpoint: 'https://api.paxiom.org/v1/models',
    pricing: 'redpill',
    teeFlag: () => true,
  }),
  makeCatalogAdapter({
    id: 'catalog:openalmond',
    protocol: 'openalmond',
    endpoint: 'https://app.openalmond.org/x402/v1/models',
    pricing: 'usd_per_1m',
    teeFlag: (m) => /-tee$/i.test(String(m.id ?? '')),
  }),
  makeCatalogAdapter({
    id: 'catalog:telnyx-x402',
    protocol: 'telnyx-x402',
    endpoint: 'https://x402.telnyx.com/v1/models',
    pricing: 'telnyx',
  }),
  makeCatalogAdapter({
    id: 'catalog:agentrxi',
    protocol: 'agentrxi',
    endpoint: 'https://agentrxi.com/v1/models',
    pricing: 'agentrxi',
  }),
  makeCatalogAdapter({
    id: 'catalog:spaceresearch',
    protocol: 'spaceresearch',
    endpoint: 'https://spaceresearch.ai/api/v1/models',
    pricing: 'spaceresearch',
  }),
  makeCatalogAdapter({
    id: 'catalog:synap402',
    protocol: 'synap402',
    endpoint: 'https://synap402.com/v1/models',
    pricing: 'synap402',
  }),
  makeCatalogAdapter({
    id: 'catalog:payperwork',
    protocol: 'payperwork',
    endpoint: 'https://payperwork.app/ai/v1/models',
    pricing: 'payperwork',
  }),
  makeCatalogAdapter({
    id: 'catalog:meowhale',
    protocol: 'meowhale',
    endpoint: 'https://x402.meowhale.com/v1/models',
    pricing: 'meowhale',
  }),
  makeCatalogAdapter({
    id: 'catalog:mapleai-shop',
    protocol: 'mapleai-shop',
    endpoint: 'https://base.mapleai.shop/v1/models',
    pricing: 'openai',
  }),
  // ── Wave 3: Bittensor Subnets, TEE, DePIN, Monero/USDT & Agent Economies ──
  makeCatalogAdapter({
    id: 'catalog:kubetee',
    protocol: 'kubetee',
    endpoint: 'https://llm.kubetee.ai/gamma/pricing.json',
    pricing: 'kubetee',
    listKey: 'models',
    teeFlag: (m) => /-tee$/i.test(String(m.model ?? '')),
  }),
  makeCatalogAdapter({
    id: 'catalog:reax',
    protocol: 'reax',
    endpoint: 'https://api.decisionmodels.io/v1/models',
    pricing: 'reax',
    teeFlag: (m) => m.tee === true,
  }),
  makeCatalogAdapter({
    id: 'catalog:verathos',
    protocol: 'verathos',
    endpoint: 'https://api.verathos.ai/v1/models',
    pricing: 'verathos',
  }),
  makeCatalogAdapter({
    id: 'catalog:kitani',
    protocol: 'kitani',
    endpoint: 'https://api.kitani.ai/v1/models',
    pricing: 'kitani',
    providersField: 'providers',
  }),
  makeCatalogAdapter({
    id: 'catalog:wokey',
    protocol: 'wokey',
    endpoint: 'https://wokey.ai/v1/models',
    pricing: 'redpill',
    teeFlag: () => true,
  }),
  makeCatalogAdapter({
    id: 'catalog:salad',
    protocol: 'salad',
    endpoint: 'https://ai.salad.cloud/v1/models',
    pricing: 'none',
  }),
  makeCatalogAdapter({
    id: 'catalog:virtuals-compute',
    protocol: 'virtuals-compute',
    endpoint: 'https://compute.virtuals.io/v1/models',
    pricing: 'openai',
  }),
  makeCatalogAdapter({
    id: 'catalog:based-ai',
    protocol: 'based-ai',
    endpoint: 'https://ai.based.one/v1/models',
    pricing: 'basedai',
  }),
  makeCatalogAdapter({
    id: 'catalog:boundless-mpp',
    protocol: 'boundless-mpp',
    endpoint: 'https://api.inference.boundless.network/mpp/v1/models',
    pricing: 'openai',
  }),
  makeCatalogAdapter({
    id: 'catalog:orthogonal-baseten',
    protocol: 'orthogonal-baseten',
    endpoint: 'https://mpp.orthogonal.com/baseten/v1/models',
    pricing: 'redpill',
  }),
  makeCatalogAdapter({
    id: 'catalog:openuncensored',
    protocol: 'openuncensored',
    endpoint: 'https://api.openuncensored.com/v1/models',
    pricing: 'redpill',
    providersField: 'providers',
  }),
  makeCatalogAdapter({
    id: 'catalog:anonrouter',
    protocol: 'anonrouter',
    endpoint: 'https://anonrouter.cc/v1/models',
    pricing: 'redpill',
  }),
  makeCatalogAdapter({
    id: 'catalog:ozeye',
    protocol: 'ozeye',
    endpoint: 'https://ozeye.ai/v1/models',
    pricing: 'none',
  }),
  makeCatalogAdapter({
    id: 'catalog:apimodels',
    protocol: 'apimodels',
    endpoint: 'https://api.apimodels.app/v1/models',
    pricing: 'apimodels',
  }),
  makeCatalogAdapter({
    id: 'catalog:model-sale',
    protocol: 'model-sale',
    endpoint: 'https://api.model.sale/v1/models',
    pricing: 'none',
  }),
  // ── Wave 3: Global Web2 Serverless & Aggregator Benchmarks (`web2Benchmark: true`) ──
  makeCatalogAdapter({
    id: 'catalog:openrouter',
    protocol: 'openrouter',
    endpoint: 'https://openrouter.ai/api/v1/models',
    pricing: 'redpill',
  }),
  makeCatalogAdapter({
    id: 'catalog:huggingface',
    protocol: 'huggingface',
    endpoint: 'https://router.huggingface.co/v1/models',
    pricing: 'huggingface',
    providersField: 'providers',
  }),
  makeCatalogAdapter({
    id: 'catalog:deepinfra',
    protocol: 'deepinfra',
    endpoint: 'https://api.deepinfra.com/v1/openai/models',
    pricing: 'deepinfra',
  }),
  makeCatalogAdapter({
    id: 'catalog:novita',
    protocol: 'novita',
    endpoint: 'https://api.novita.ai/v3/openai/models',
    pricing: 'novita',
  }),
  makeCatalogAdapter({
    id: 'catalog:featherless',
    protocol: 'featherless',
    endpoint: 'https://api.featherless.ai/v1/models',
    pricing: 'openai',
  }),
  makeCatalogAdapter({
    id: 'catalog:sambanova',
    protocol: 'sambanova',
    endpoint: 'https://api.sambanova.ai/v1/models',
    pricing: 'redpill',
  }),
  makeCatalogAdapter({
    id: 'catalog:friendli',
    protocol: 'friendli',
    endpoint: 'https://api.friendli.ai/serverless/v1/models',
    pricing: 'redpill',
  }),
  makeCatalogAdapter({
    id: 'catalog:ovhcloud',
    protocol: 'ovhcloud',
    endpoint: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/models',
    pricing: 'redpill',
  }),
  makeCatalogAdapter({
    id: 'catalog:requesty',
    protocol: 'requesty',
    endpoint: 'https://router.requesty.ai/v1/models',
    pricing: 'requesty',
  }),
  makeCatalogAdapter({
    id: 'catalog:zenmux',
    protocol: 'zenmux',
    endpoint: 'https://zenmux.ai/api/v1/models',
    pricing: 'zenmux',
  }),
  makeCatalogAdapter({
    id: 'catalog:publicai',
    protocol: 'publicai',
    endpoint: 'https://api.publicai.co/v1/models',
    pricing: 'openai',
  }),
  makeCatalogAdapter({
    id: 'catalog:synthetic',
    protocol: 'synthetic',
    endpoint: 'https://api.synthetic.new/openai/v1/models',
    pricing: 'synthetic',
  }),
  makeCatalogAdapter({
    id: 'catalog:avian',
    protocol: 'avian',
    endpoint: 'https://api.avian.io/v1/models',
    pricing: 'avian',
  }),
  makeCatalogAdapter({
    id: 'catalog:inception',
    protocol: 'inception',
    endpoint: 'https://api.inceptionlabs.ai/v1/models',
    pricing: 'redpill',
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

// ─────────────── Wave 3 Custom Adapters (TEE Manifest, DePIN Fleet, Crypto Clouds) ───────────────

const PRIVATEMODE_MANIFEST_ENDPOINT = 'https://cdn.confidential.cloud/privatemode/v2/manifest.json';

export const privatemodeManifestAdapter: Adapter = {
  id: 'catalog:privatemode',
  protocol: 'privatemode',
  adapterClass: 'catalog',
  version: '1.0.0',
  endpoint: PRIVATEMODE_MANIFEST_ENDPOINT,
  cadenceMinutes: 180,
  limitations: [
    'Reads live Contrast AMD SEV-SNP / Intel TDX workload attestation manifest from cdn.confidential.cloud/privatemode/v2/manifest.json.',
    'Per-1M token prices are key-gated on api.privatemode.ai and not published in the attestation manifest.',
  ],

  async fetch() {
    const { data, res } = await fetchJson<Record<string, unknown>>(PRIVATEMODE_MANIFEST_ENDPOINT, {
      timeoutMs: 30_000,
      retries: 2,
    });
    return { res, data };
  },

  normalize(data): NormalizedResult {
    const payload = data as { Policies?: Record<string, { SANs?: string[] }> } | null;
    const policies = payload?.Policies;
    if (!policies || typeof policies !== 'object') {
      throw new Error('catalog:privatemode: manifest has no Policies map');
    }
    const seen = new Set<string>();
    for (const pol of Object.values(policies)) {
      const sans = Array.isArray(pol?.SANs) ? pol.SANs : [];
      for (const san of sans) {
        const m = /^workload-(.+)$/.exec(String(san ?? '').trim());
        if (m?.[1]) seen.add(m[1]);
      }
    }
    const rows: ModelRow[] = [];
    for (const modelId of seen) {
      rows.push({ modelId, metric: 'listed', value: 1, dataClass: 'observed', unit: 'boolean' });
      rows.push({ modelId, metric: 'is_tee', value: 1, dataClass: 'observed', unit: 'boolean' });
    }
    return {
      groups: [
        {
          protocol: 'privatemode',
          network: [{ metric: 'models_count', value: seen.size, unit: 'count', dataClass: 'observed' }],
          models: rows,
        },
      ],
    };
  },
};

const OPENGRADIENT_COUNT_ENDPOINT = 'https://api.opengradient.ai/api/v0/models/count';

export const opengradientStatsAdapter: Adapter = {
  id: 'catalog:opengradient',
  protocol: 'opengradient',
  adapterClass: 'catalog',
  version: '1.0.0',
  endpoint: OPENGRADIENT_COUNT_ENDPOINT,
  cadenceMinutes: 180,
  limitations: [
    'Reads total hosted model count from OpenGradient Model Hub API (/api/v0/models/count).',
    'Covers verifiable TEE/zkML/LLM hub models; individual per-1M token pricing is not exposed in /count.',
  ],

  async fetch() {
    const { data, res } = await fetchJson<{ count?: number }>(OPENGRADIENT_COUNT_ENDPOINT, {
      timeoutMs: 30_000,
      retries: 2,
    });
    return { res, data };
  },

  normalize(data): NormalizedResult {
    const count = num((data as { count?: unknown } | null)?.count);
    if (count === undefined || count < 0) {
      throw new Error('catalog:opengradient: missing numeric count');
    }
    return {
      groups: [
        {
          protocol: 'opengradient',
          network: [{ metric: 'models_count', value: count, unit: 'count', dataClass: 'observed' }],
          models: [],
        },
      ],
    };
  },
};

const FLUX_NODES_ENDPOINT = 'https://stats.runonflux.io/fluxinfo?projection=tier';

export const fluxNetworkAdapter: Adapter = {
  id: 'catalog:flux',
  protocol: 'flux',
  adapterClass: 'market',
  version: '1.0.0',
  endpoint: FLUX_NODES_ENDPOINT,
  cadenceMinutes: 180,
  limitations: [
    'Reads live confirmed Cumulus/Nimbus/Stratus DePIN node count from stats.runonflux.io/fluxinfo.',
    'Represents total Flux DePIN compute nodes backing FluxAI/FluxLLM; direct /v1/models requires bearer auth.',
  ],

  async fetch() {
    const { data, res } = await fetchJson<unknown>(FLUX_NODES_ENDPOINT, {
      timeoutMs: 45_000,
      retries: 2,
    });
    return { res, data };
  },

  normalize(data): NormalizedResult {
    const payload = data as { data?: unknown[] } | unknown[] | null;
    const arr = Array.isArray(payload) ? payload : Array.isArray(payload?.data) ? payload.data : null;
    if (!arr) throw new Error('catalog:flux: expected array of Flux nodes');
    return {
      groups: [
        {
          protocol: 'flux',
          network: [{ metric: 'active_sellers', value: arr.length, unit: 'count', dataClass: 'observed' }],
          models: [],
        },
      ],
    };
  },
};

const ATLASCLOUD_MODELS_ENDPOINT = 'https://api.atlascloud.ai/api/v1/models';

export const atlascloudCatalogAdapter: Adapter = {
  id: 'catalog:atlascloud',
  protocol: 'atlascloud',
  adapterClass: 'catalog',
  version: '1.0.0',
  endpoint: ATLASCLOUD_MODELS_ENDPOINT,
  cadenceMinutes: 120,
  limitations: [
    'Reads Text LLM catalog entries (type === "Text") with USD/1M actual pricing and average TPS/latency from api.atlascloud.ai/api/v1/models.',
  ],

  async fetch() {
    const { data, res } = await fetchJson<{ data?: RawModel[] }>(ATLASCLOUD_MODELS_ENDPOINT, {
      timeoutMs: 45_000,
      retries: 2,
    });
    return { res, data };
  },

  normalize(data): NormalizedResult {
    const list = (data as { data?: RawModel[] } | null)?.data;
    if (!Array.isArray(list)) throw new Error('catalog:atlascloud: payload has no data[]');
    const textModels = list.filter((m) => String(m.type ?? '').toLowerCase() === 'text');
    const rows: ModelRow[] = [];
    for (const m of textModels) {
      const id = typeof m.model === 'string' && m.model.trim() ? m.model.trim() : typeof m.id === 'string' ? m.id.trim() : '';
      if (!id) continue;
      const actual = (m.price as Record<string, unknown> | undefined)?.actual as Record<string, unknown> | undefined;
      const pIn = num(actual?.input_price);
      const pOut = num(actual?.output_price);
      if (pIn !== undefined && pIn >= 0) {
        rows.push({ modelId: id, metric: 'price_in_per_1m', value: pIn, dataClass: 'observed', unit: 'usd_per_1m' });
      }
      if (pOut !== undefined && pOut >= 0) {
        rows.push({ modelId: id, metric: 'price_out_per_1m', value: pOut, dataClass: 'observed', unit: 'usd_per_1m' });
      }
      const ctx = num(m.contextLength);
      if (ctx !== undefined && ctx > 0) {
        rows.push({ modelId: id, metric: 'context_length', value: ctx, dataClass: 'observed', unit: 'count' });
      }
      const tps = num(m.avgTotalTPS);
      if (tps !== undefined && tps > 0) {
        rows.push({ modelId: id, metric: 'tps_avg', value: tps, dataClass: 'observed', unit: 'tokens_per_sec' });
      }
      const latSec = num(m.avgLatency);
      if (latSec !== undefined && latSec > 0) {
        rows.push({ modelId: id, metric: 'ttft_avg_ms', value: latSec * 1000, dataClass: 'observed', unit: 'ms' });
      }
    }
    return {
      groups: [
        {
          protocol: 'atlascloud',
          network: [{ metric: 'models_count', value: textModels.length, unit: 'count', dataClass: 'observed' }],
          models: rows,
        },
      ],
    };
  },
};

const AIHORDE_MODELS_ENDPOINT = 'https://aihorde.net/api/v2/status/models?type=text';

export const aihordeCatalogAdapter: Adapter = {
  id: 'catalog:aihorde',
  protocol: 'aihorde',
  adapterClass: 'catalog',
  version: '1.0.0',
  endpoint: AIHORDE_MODELS_ENDPOINT,
  cadenceMinutes: 120,
  limitations: [
    'Reads live active text LLM models and volunteer worker counts from aihorde.net/api/v2/status/models?type=text.',
    'AI Horde is volunteer-powered and free (kudos priority), so USD token prices stay absent.',
  ],

  async fetch() {
    const { data, res } = await fetchJson<RawModel[]>(AIHORDE_MODELS_ENDPOINT, {
      timeoutMs: 30_000,
      retries: 2,
    });
    return { res, data };
  },

  normalize(data): NormalizedResult {
    if (!Array.isArray(data)) throw new Error('catalog:aihorde: expected root JSON array');
    const rows: ModelRow[] = [];
    let totalWorkers = 0;
    let listedCount = 0;
    for (const m of data as RawModel[]) {
      const id = typeof m.name === 'string' && m.name.trim() ? m.name.trim() : '';
      if (!id) continue;
      listedCount += 1;
      rows.push({ modelId: id, metric: 'listed', value: 1, dataClass: 'observed', unit: 'boolean' });
      const wc = num(m.count) ?? num(m.worker_count);
      if (wc !== undefined && wc >= 0) {
        totalWorkers += wc;
        rows.push({ modelId: id, metric: 'providers_count', value: wc, dataClass: 'observed', unit: 'count' });
      }
    }
    return {
      groups: [
        {
          protocol: 'aihorde',
          network: [
            { metric: 'models_count', value: listedCount, unit: 'count', dataClass: 'observed' },
            ...(totalWorkers > 0 ? [{ metric: 'active_sellers' as const, value: totalWorkers, unit: 'count' as const, dataClass: 'observed' as const }] : []),
          ],
          models: rows,
        },
      ],
    };
  },
};

const EUROUTER_MODELS_ENDPOINT = 'https://api.eurouter.ai/v1/models';

export const eurouterCatalogAdapter: Adapter = {
  id: 'catalog:eurouter',
  protocol: 'eurouter',
  adapterClass: 'catalog',
  version: '1.0.0',
  endpoint: EUROUTER_MODELS_ENDPOINT,
  cadenceMinutes: 120,
  limitations: [
    'Reads strictly USD-denominated models (pricing.currency === "USD") from api.eurouter.ai/v1/models to avoid EUR/USD currency mixing.',
    'Tracked solely as an EU sovereign Web2 benchmark (web2Benchmark: true).',
  ],

  async fetch() {
    const { data, res } = await fetchJson<{ data?: RawModel[] }>(EUROUTER_MODELS_ENDPOINT, {
      timeoutMs: 30_000,
      retries: 2,
    });
    return { res, data };
  },

  normalize(data): NormalizedResult {
    const list = (data as { data?: RawModel[] } | null)?.data;
    if (!Array.isArray(list)) throw new Error('catalog:eurouter: payload has no data[]');
    const rows: ModelRow[] = [];
    for (const m of list) {
      const id = typeof m.id === 'string' && m.id.trim() ? m.id.trim() : '';
      if (!id) continue;
      const pr = m.pricing as Record<string, unknown> | undefined;
      if (String(pr?.currency ?? '').toUpperCase() !== 'USD') continue;
      const { in: pIn, out: pOut } = perTokenToPer1M(pr);
      if (pIn !== undefined) {
        rows.push({ modelId: id, metric: 'price_in_per_1m', value: pIn, dataClass: 'observed', unit: 'usd_per_1m' });
      }
      if (pOut !== undefined) {
        rows.push({ modelId: id, metric: 'price_out_per_1m', value: pOut, dataClass: 'observed', unit: 'usd_per_1m' });
      }
      const ctx = num(m.context_length);
      if (ctx !== undefined && ctx > 0) {
        rows.push({ modelId: id, metric: 'context_length', value: ctx, dataClass: 'observed', unit: 'count' });
      }
    }
    return {
      groups: [
        {
          protocol: 'eurouter',
          network: [{ metric: 'models_count', value: list.length, unit: 'count', dataClass: 'observed' }],
          models: rows,
        },
      ],
    };
  },
};
