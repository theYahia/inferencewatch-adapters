// Canonical roster and data-tier model for inference.watch.
//
// Rules this file enforces (plan §5):
//   - A tier is a PROPERTY OF THE DATA, not a verdict on the protocol. Label: "sparse",
//     never "bad protocol".
//   - A missing metric is `absent` WITH A REASON. Never 0, never a guess dressed as fact.
//   - Every value carries a class: observed | derived | claimed.
//   - Tiers are COMPUTED from adapter manifests, not hand-assigned. See computeTier().
//
// Everything below was verified by request on 2026-11-04; the evidence for each claim
// lives in data/probes/*.json and is referenced in docs/data-contract.md.

export type Family = 'compute' | 'subnet' | 'router' | 'tee' | 'standalone';

export type ChainId =
  | 'base'
  | 'bittensor'
  | 'solana'
  | 'ethereum'
  | 'arbitrum'
  | 'near'
  | 'zerog'
  | 'cosmos'
  | 'sui'
  | 'oasis'
  | 'pearl'
  | 'robinhood'
  | 'xlayer'
  | 'ton'
  | 'zksync'
  | 'multi'
  | 'offchain';

export const CHAIN_META: Readonly<Record<ChainId, { readonly label: string; readonly color: string }>> = {
  base: { label: 'Base', color: '#3b82f6' },
  bittensor: { label: 'Bittensor', color: '#e4e4e7' },
  solana: { label: 'Solana', color: '#a855f7' },
  ethereum: { label: 'Ethereum', color: '#627eea' },
  arbitrum: { label: 'Arbitrum', color: '#28a0f0' },
  near: { label: 'NEAR', color: '#00ec97' },
  zerog: { label: '0G', color: '#22c55e' },
  cosmos: { label: 'Akash / Cosmos', color: '#ef4444' },
  sui: { label: 'Sui', color: '#4da2ff' },
  oasis: { label: 'Oasis', color: '#0092f6' },
  pearl: { label: 'Pearl L1', color: '#d4a853' },
  robinhood: { label: 'Robinhood Chain', color: '#4ade80' },
  xlayer: { label: 'X Layer (OKB)', color: '#10b981' },
  ton: { label: 'TON', color: '#0098ea' },
  zksync: { label: 'ZK Stack', color: '#6366f1' },
  multi: { label: 'Multi-chain', color: '#94a3b8' },
  offchain: { label: 'Off-chain / TEE', color: '#71717a' },
};

export type Metric =
  // core, L1 (plan §6)
  | 'volume_usd'
  | 'tokens_total'
  | 'requests_count'
  | 'active_sellers'
  | 'active_buyers'
  | 'savings_pct_median'
  | 'health_pct'
  // economics
  | 'fees_usd'
  | 'protocol_take_pct'
  | 'tokens_paid'
  | 'tokens_free'
  | 'tokens_24h'
  | 'tokens_24h_openrouter'
  | 'settles_count'
  | 'staked_usd'
  | 'stakers_count'
  // market / catalog
  | 'models_count'
  | 'offers_count'
  | 'price_in_per_1m'
  | 'price_out_per_1m'
  // supply
  | 'gpu_allocatable'
  | 'gpu_allocated'
  // token
  | 'mcap'
  | 'holders'
  | 'staked_pct'
  | 'emissions'
  | 'burns';

export type DataClass = 'observed' | 'derived' | 'claimed';

/**
 * Why we could not read something. Always about OUR side: a key we do not hold, an origin that
 * was down when we looked, a payload that truncates, a reader not built yet. It is never a claim
 * about what the protocol publishes — that is what `absent` is for.
 */
export type Blocker =
  | 'network'
  | 'key'
  | 'origin-down'
  | 'retired'
  | 'not-built'
  | 'truncated'
  | 'upstream-missing';

export type Coverage =
  | { status: 'observed'; adapter: string; class: DataClass }
  | { status: 'derived'; adapter: string; class: DataClass; formula: string }
  /** We could not read it, but we do not know that it is absent. Never shown as a gap in the protocol. */
  | { status: 'unverified'; reason: string; blocker: Blocker }
  /** The protocol genuinely does not publish this. This is a fact about the data. */
  | { status: 'absent'; reason: string };

export type AdapterClass = 'token' | 'catalog' | 'settlement' | 'market' | 'subnet';

export type SourceRef = {
  /** Adapter class that reads it (plan §7). */
  adapterClass: AdapterClass;
  /** Human-readable endpoint, verified on the date above. */
  endpoint: string;
  /** What we saw when we probed it. */
  probe: 'json' | 'html' | 'error' | 'key-required' | 'gone';
  /** Verbatim fact from the probe, so the claim is auditable. */
  evidence: string;
  /** Does the payload carry its own timestamp? If not we must stamp fetched_at. */
  ownTimestamp: boolean;
  note?: string;
};

export type Protocol = {
  slug: string;
  name: string;
  family: Family;
  /** Documented home or settlement blockchain ecosystem, when established. */
  chain: ChainId;
  /** True when tracked solely as a Web2 / centralized benchmark and excluded from decentralized sums. */
  web2Benchmark?: boolean;
  /** Public product endpoints (docs, dashboard, API root). */
  homepages: string[];
  sources: SourceRef[];
  /** Metric -> coverage. Absent metrics must explain themselves. */
  coverage: Partial<Record<Metric, Coverage>>;
  /** Token identifiers resolved from live registries on 2026-11-04. */
  token?: { coingeckoId?: string; defillamaSlug?: string; symbol: string };
  /** TVL at probe time, kept as EVIDENCE ONLY. Never rendered: live TVL comes from the token adapter's defillama_tvl_usd metric, so there is exactly one truth. */
  tvlAtProbeUsd?: number | null;
  /** Independent dashboards that already cover this protocol (competitor context). */
  thirdPartyStats?: string[];
  /**
   * One or two sentences about the protocol, written by a human, WITHOUT numbers.
   * Optional on purpose (plan §11, decision 1): v1 ships seven pages with no description rather
   * than 24 machine-generated ones. If the field is absent, the section is not rendered and
   * nothing is generated in its place.
   */
  about?: string;
  /** Public links that are not the site itself. Rendered only where present. */
  links?: { docs?: string; github?: string; dashboard?: string };
  /**
   * Rosette v2 settlement verification basis:
   * - `onchain`: publicly verifiable on-chain settlement contracts/transactions
   * - `receipts`: cryptographically signed public settlement receipts
   * - `api-metered`: centralized gateway API volume counters without on-chain receipts
   */
  settlementVerification?: 'onchain' | 'receipts' | 'api-metered';
  /** Public cryptographic TEE attestation verifier URL (when live quote verification is published). */
  teeVerifierUrl?: string;
  /** True when the protocol explicitly publishes `tokens_cached_24h` alongside raw token totals. */
  cacheSplitDisclosed?: boolean;
};

const absent = (reason: string): Coverage => ({ status: 'absent', reason });

const unverified = (
  reason: string,
  blocker: Blocker,
): Coverage => ({ status: 'unverified', reason, blocker });

/**
 * The roster. 22 protocols across 5 families.
 *
 * Tier is intentionally NOT stored here: computeTier() derives it. If a protocol gains
 * a settlement API tomorrow, its tier must move without editing this file by hand.
 */
export const PROTOCOLS: Protocol[] = [
  // ─────────────────────────────── Router / aggregator ───────────────────────────────
  {
    slug: 'antseed',
    name: 'AntSeed',
    family: 'router',
    chain: 'base',
    settlementVerification: 'onchain',
    homepages: ['https://antseed.com', 'https://antseedstats.com'],
    sources: [
      {
        adapterClass: 'settlement',
        endpoint: 'https://antseedstats.com/',
        probe: 'json',
        evidence:
          'Content negotiation: Accept: application/json returns {data:{lifetime:{settled_usd:"351355.58",fees_usd:"13967.71",settles:685709,buyers:1519,sellers:259,tokens_in:342979826195,tokens_out:23045717616,requests:20702113},windows:{24h:{...}}},meta:{...}}',
        ownTimestamp: false,
        note: 'Reference density point: settlement + buyers + sellers + 24h windows in one payload.',
      },
      {
        adapterClass: 'settlement',
        endpoint: 'https://antseedstats.com/api/v1/overview',
        probe: 'error',
        evidence: '{"error":{"code":"not_found","message":"No such endpoint. See https://antseedstats.com/developers"}}',
        ownTimestamp: false,
        note: 'Guessing paths wastes probes. Reading /developers exposed /api/v1/openapi.json with 44 documented paths.',
      },
      {
        adapterClass: 'catalog',
        endpoint: 'https://antseedstats.com/api/v1/models',
        probe: 'json',
        evidence:
          'HTTP 200, 65 271 bytes, {data:{total:869, top_today:{sales:[{model:"openai-gpt-6-astra",display:"GPT-6 Astra",settled_micro:551678444,settled_usd:"551.68",buyers:38}]}, models:[...100 per page]}, meta:{...}}',
        ownTimestamp: false,
        note: '869 models. This is what makes models_count genuinely observable instead of assumed.',
      },
      {
        adapterClass: 'market',
        endpoint: 'https://antseedstats.com/api/v1/prices?limit=1500',
        probe: 'json',
        evidence:
          'HTTP 200, {data:{total:2424, listings:[{seller:"0x76e3...",seller_name:"Bosphorus Compute",model:"0gm-1-0-35b-a3b",input_usd_per_m:0.06,output_usd_per_m:0.36,free:false,list_input_usd_per_m:null,list_source:null,save_pct:null,reputation:18.2,verified:false,organic:true}]}}',
        ownTimestamp: false,
        note: 'Per-offer prices WITH list price and save_pct: savings are measured against the official price, not the protocol price.',
      },
      {
        adapterClass: 'market',
        endpoint: 'https://antseedstats.com/api/v1/network/health',
        probe: 'json',
        evidence:
          'HTTP 200, {data:{at_ts:1793786701, services:2596, reported:951, failing:49, healthy:900, unknown:2, not_served:19, sellers:75, sellers_reporting:28, requests_last_hour:20283, by_seller:[...]}}',
        ownTimestamp: true,
        note: 'health_pct = healthy / reported = 94.6%, which matches the 95% shown on the dashboard.',
      },
      {
        adapterClass: 'market',
        endpoint: 'https://antseedstats.com/api/v1/staking/pools',
        probe: 'json',
        evidence:
          'HTTP 200, {data:{epoch:29, total_stake_ants:1570595.45, total_principal_ants:1553048.13, total_power_ants:134521495.29, restake_bonus_pct:5, max_lock_epochs:104, budget_ants:105500, degraded:false, rows:[{agent_id:44694,seller:"0x1d90...",name:"Open Forge",stake_ants:90208.6,power_share_pct:4.09}]}}',
        ownTimestamp: false,
        note: 'Stake is ANTS-denominated; USD is derived from the token price, never stored as observed.',
      },
      {
        adapterClass: 'settlement',
        endpoint: 'https://antseedstats.com/api/v1/sellers',
        probe: 'json',
        evidence:
          'HTTP 200, {data:{total, sellers:[{address:"0x1d90f467689d499dc435e5744b4613c3203eb0aa",agent_id:"44694",name:"Open Forge",verified:false,live:true,revenue_usd:"9521.66",fees_usd:"365.20",settles:12812,channels:5534,tokens:7331780476,requests:358573,models:64,reputation:76.34}]}}',
        ownTimestamp: false,
        note: 'Stable 0x addresses: per-seller pages are in scope for AntSeed only. Not yet collected (seller_metrics table is ready).',
      },
    ],
    coverage: {
      volume_usd: { status: 'observed', adapter: 'settlement', class: 'observed' },
      fees_usd: { status: 'observed', adapter: 'settlement', class: 'observed' },
      settles_count: { status: 'observed', adapter: 'settlement', class: 'observed' },
      active_buyers: { status: 'observed', adapter: 'settlement', class: 'observed' },
      active_sellers: { status: 'observed', adapter: 'settlement', class: 'observed' },
      tokens_total: {
        status: 'derived',
        adapter: 'settlement',
        class: 'derived',
        formula: 'tokens_in + tokens_out',
      },
      requests_count: { status: 'observed', adapter: 'settlement', class: 'observed' },
      protocol_take_pct: {
        status: 'derived',
        adapter: 'settlement',
        class: 'derived',
        formula: 'fees_usd / volume_usd * 100',
      },
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      offers_count: { status: 'observed', adapter: 'market', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'market', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'market', class: 'observed' },
      savings_pct_median: {
        status: 'derived',
        adapter: 'market',
        class: 'derived',
        formula: 'median(save_pct) over /api/v1/prices listings that publish `list_input_usd_per_m`',
      },
      health_pct: {
        status: 'derived',
        adapter: 'market',
        class: 'derived',
        formula: 'healthy / reported * 100 from /api/v1/network/health',
      },
      stakers_count: { status: 'observed', adapter: 'market', class: 'observed' },
      staked_pct: { status: 'observed', adapter: 'market', class: 'observed' },
      tokens_free: { status: 'observed', adapter: 'settlement', class: 'observed' },
      staked_usd: unverified(
        'Stake is observable (staked_ants from /api/v1/staking/pools) but the ANTS/USD price is not: CoinGecko returned supply and no price for this asset on 2026-11-04. lib/derive.ts will produce it as soon as a price exists.',
        'upstream-missing',
      ),
    },
    token: { symbol: 'ANTS', coingeckoId: 'antseed', defillamaSlug: 'antseed' },
    tvlAtProbeUsd: 24205.45,
    thirdPartyStats: ['https://antseedstats.com'],
  },
  {
    slug: 'surplus',
    name: 'Surplus Intelligence',
    family: 'router',
    chain: 'base',
    settlementVerification: 'api-metered',
    cacheSplitDisclosed: true,
    homepages: ['https://www.surplusintelligence.ai'],
    sources: [
      {
        adapterClass: 'market',
        endpoint: 'https://api.surplusintelligence.ai/api/markets',
        probe: 'json',
        evidence:
          'HTTP 200, 1 239 427 bytes, top-level {markets:[385]}. Per market 43 fields including {model, num_sellers, seller_count, healthy_seller_count, best_input_per_1m, best_output_per_1m, direct_input_per_1m, direct_output_per_1m, best_discount_pct, median_live_discount_pct, discounted_liquidity_usd, volume_24h, volume_7d, requests_24h, requests_7d, uptime_pct, ttft_p50_ms, tps_p50, input_tokens_24h, output_tokens_24h, providers:[...]}.',
        ownTimestamp: false,
        note:
          'Money fields are MICRO-USD: direct_input_per_1m/1e6 reproduces the official list price on 4 of 5 well-known models ($5.00/$25.00 for claude-opus-4.7, $0.25/$2.00 for gpt-5-mini, $1.50/$9.00 for gemini-3-5-flash). Hence sum(volume_24h)=9 326 035 059 micro = $9 326.04 per 24h. No timestamp in payload -> we must stamp fetched_at. providers[] is TRUNCATED (see coverage).',
      },
      {
        adapterClass: 'market',
        endpoint: 'https://api.surplusintelligence.ai/api/analytics/usage',
        probe: 'json',
        evidence:
          'HTTP 200 JSON (keyless, history since 2026-03-26) exposing daily[] {input_tokens, output_tokens, cache_tokens, uncached_input_tokens, requests, buyer_micro, direct_micro, saved_micro}, discount_histogram_7d, discount_7d, model_split, media_split, and today_projection.',
        ownTimestamp: true,
        note: 'First-party daily cache composition, realized discount (1 - buyer_micro/direct_micro), and 7d discount histogram.',
      },
    ],
    coverage: {
      volume_usd: {
        status: 'derived',
        adapter: 'market',
        class: 'derived',
        formula: 'sum(volume_24h) / 1e6 — the payload is micro-USD, proven by reproducing official list prices in scripts/crosscheck.ts',
      },
      requests_count: { status: 'observed', adapter: 'market', class: 'observed' },
      offers_count: unverified(
        'providers[] is truncated: in 277 of 385 markets (71.9%) num_sellers exceeds the number of provider records (worst case 97 vs 8). Summing providers[] undercounts real supply by ~4.7x (1 275 records vs 6 032 declared sellers).',
        'truncated',
      ),
      active_sellers: unverified(
        'Cannot be computed without double counting: sellers repeat across models and providers[] is truncated. A distinct-provider count needs the per-offer feed, which is not public.',
        'truncated',
      ),
      models_count: { status: 'observed', adapter: 'market', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'market', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'market', class: 'observed' },
      savings_pct_median: { status: 'observed', adapter: 'market', class: 'observed' },
      health_pct: {
        status: 'derived',
        adapter: 'market',
        class: 'derived',
        formula: 'weighted mean of uptime_pct by requests_24h across markets',
      },
      tokens_total: {
        status: 'derived',
        adapter: 'market',
        class: 'derived',
        formula: 'sum(input_tokens_24h + output_tokens_24h) across markets',
      },
      active_buyers: absent('Surplus does not publish buyer identities or counts in /api/markets.'),
    },
    token: { symbol: 'SURPLUS', coingeckoId: 'surplus-intelligence' },
  },
  {
    slug: 'orbio',
    name: 'Orbio',
    family: 'router',
    chain: 'robinhood',
    homepages: ['https://orbio.so', 'https://orbioindex.dev'],
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.orbio.so/v1/models',
        probe: 'key-required',
        evidence:
          'Brand migrated from orbio.xyz to orbio.so; api.orbio.so/v1/models requires authentication. Third-party orbioindex.dev indexes Robinhood Chain contracts.',
        ownTimestamp: false,
        note: 'orbioindex.dev is a THIRD-PARTY index, not the protocol itself.',
      },
    ],
    coverage: {
      models_count: absent('Protocol-level catalog not read yet; only a third-party index was reachable.'),
      offers_count: absent('Orderbook lives behind orbioindex.dev, whose licence and rate limits are unverified.'),
      volume_usd: absent('No first-party volume endpoint confirmed.'),
      active_sellers: absent('No first-party seller endpoint confirmed.'),
      mcap: absent('No token resolved for Orbio on CoinGecko on 2026-11-04. The only "orbio" asset found is an unrelated token (pikamoon), so no market cap is published.'),
    },
    token: { symbol: 'ORBIO', defillamaSlug: 'orbio' },
    tvlAtProbeUsd: 0,
    thirdPartyStats: ['https://orbioindex.dev'],
  },

  // ─────────────────────────────────── TEE / private ───────────────────────────────────
  {
    slug: 'venice',
    name: 'Venice',
    family: 'tee',
    chain: 'base',
    homepages: ['https://venice.ai'],
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.venice.ai/api/v1/models',
        probe: 'json',
        evidence:
          'HTTP 200, 172 646 bytes, {data:[{id:"gemini-4-argon",context_length:1000000,created:1791849600,model_spec:{pricing:{input:{usd:2.5,diem:2.5},output:{usd:12.5,diem:12.5}}}}]}; 139 models; carries `created` epoch so timestamped.',
        ownTimestamp: true,
        note: 'Prices published in USD and DIEM. List price, not realised price.',
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      tokens_24h_openrouter: { status: 'observed', adapter: 'market', class: 'observed' },
      fees_usd: { status: 'observed', adapter: 'market', class: 'observed' },
      staked_pct: { status: 'observed', adapter: 'market', class: 'observed' },
      volume_usd: absent('Venice publishes no direct network settlement volume or request counts publicly; DeFiLlama tracks protocol fees separately.'),
      active_sellers: absent('Venice is centrally operated; there are no independent sellers to count.'),
      savings_pct_median: absent('No discounted marketplace: list price is the price.'),
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
    },
    token: { symbol: 'VVV', coingeckoId: 'venice-token' },
    thirdPartyStats: ['https://venicestats.com'],
  },
  {
    slug: 'nearai',
    name: 'NEAR AI',
    family: 'tee',
    chain: 'near',
    homepages: ['https://near.ai', 'https://cloud.near.ai'],
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://cloud-api.near.ai/v1/models',
        probe: 'json',
        evidence:
          'HTTP 200, 65 689 bytes, {object:"list",data:[{id:"anthropic/claude-fable-5",created:1785525829,pricing:{input:10,output:50,prompt:"0.00001",completion:"0.00005"}}]}; 64 models.',
        ownTimestamp: true,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      tokens_total: { status: 'observed', adapter: 'market', class: 'observed' },
      tokens_24h: { status: 'observed', adapter: 'market', class: 'observed' },
      tokens_24h_openrouter: { status: 'observed', adapter: 'market', class: 'observed' },
      volume_usd: absent('No public USD settlement volume endpoint; native /stats publishes token counts only.'),
      active_sellers: absent('TEE serving is operated as a single cloud; no seller market published.'),
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
    },
    token: { symbol: 'NEAR', coingeckoId: 'near' },
  },
  {
    slug: 'phala',
    name: 'Phala Network',
    family: 'tee',
    chain: 'ethereum',
    homepages: ['https://phala.network', 'https://analytics.phala.network'],
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.redpill.ai/v1/models',
        probe: 'json',
        evidence:
          'HTTP 200, 68 488 bytes, 65 models. Per model: {id, name, created, context_length, max_output_length, pricing:{prompt:"0.00000025", completion:"0.000002"}, is_tee, providers:[...], input_modalities}.',
        ownTimestamp: true,
        note: 'RedPill is the OpenAI-compatible gateway in front of Phala. `is_tee` and `providers[]` make this the only roster source exposing attestation flags and per-model provider lists at once.',
      },
      {
        adapterClass: 'market',
        endpoint: 'https://analytics.phala.network/api/data',
        probe: 'json',
        evidence:
          'HTTP 200, 2 139 152 bytes, own generatedAt:"2026-11-04T10:27:57.451Z". Top-level: {generatedAt, realtime, live:{timestamp, blockNumber, circulation, vaultTotalAssets, sharePrice, apr, stakers, claims}, circulation[2256], chainCirculation[2256], vault[663], claims[660], cloud[705], projection}. cloud rows: {date, totalUsers, totalVms, runningVms, totalVcpu, runningVcpu, activeUsers}.',
        ownTimestamp: true,
        note: 'Requires egress outside RU; reached via residential proxy. 705 days of daily history — the richest public TEE dataset in the roster.',
      },
      {
        adapterClass: 'market',
        endpoint: 'https://analytics.phala.network/api/stats',
        probe: 'error',
        evidence: 'HTTP 404: the real route is /api/data, discovered by reading the SPA shell for /api/ strings.',
        ownTimestamp: false,
        note: 'Kept as an audit trail: guessing API paths wastes probes, reading the shell does not.',
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      stakers_count: { status: 'observed', adapter: 'market', class: 'observed' },
      active_sellers: absent('Phala publishes stakers (PHA held in the staking vault), which is a different population from inference operators. The number is published as `stakers_count`, not as sellers.'),
      staked_usd: {
        status: 'derived',
        adapter: 'market',
        class: 'derived',
        formula: 'staked_pha * price_usd(PHA), recomputed from stored inputs by lib/derive.ts',
      },
      staked_pct: {
        status: 'derived',
        adapter: 'market',
        class: 'derived',
        formula: 'staked PHA / circulating supply * 100, both from /api/data',
      },
      volume_usd: absent(
        'No USD settlement volume is published. Vault assets are stake, cloud rows are VM counts — neither is revenue, and multiplying them by a price would be an estimate dressed as a fact.',
      ),
      requests_count: absent('Phala publishes VM and user counts, not request counts.'),
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
    },
    token: { symbol: 'PHA', coingeckoId: 'pha' },
    thirdPartyStats: ['https://analytics.phala.network'],
  },
  {
    slug: 'nesa',
    name: 'Nesa',
    family: 'tee',
    chain: 'cosmos',
    homepages: ['https://www.nesa.ai'],
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://www.nesa.ai/',
        probe: 'html',
        evidence: 'HTTP 200, 382 066 bytes of HTML shell; no JSON API discovered on the root.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: absent('No public model catalog endpoint found.'),
      volume_usd: absent('No public volume endpoint found.'),
      active_sellers: absent('No public seller endpoint found.'),
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
    },
    token: { symbol: 'NES', coingeckoId: 'nesa' },
  },
  {
    slug: 'oasis',
    name: 'Oasis Protocol',
    family: 'tee',
    chain: 'oasis',
    homepages: ['https://oasisprotocol.org'],
    about: 'Confidential EVM and ROFL (Runtime Offchain Logic) TEE compute network secured by ROSE on Oasis Sapphire.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://oasisprotocol.org/',
        probe: 'html',
        evidence: 'Oasis Protocol (ROSE) is distinct from Distribute.ai (ex-Oasis.ai). No public OpenAI /v1/models catalog endpoint published.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: absent('Oasis Protocol provides confidential ROFL compute runtimes rather than a single public /v1/models LLM list.'),
      volume_usd: absent('No public inference USD settlement volume endpoint found.'),
      active_sellers: absent('No public inference seller count endpoint found.'),
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
    },
    token: { symbol: 'ROSE', coingeckoId: 'oasis-network' },
  },
  {
    slug: 'distributeai',
    name: 'Distribute.ai (ex-Oasis.ai)',
    family: 'compute',
    chain: 'solana',
    homepages: ['https://distribute.ai'],
    about: 'Consumer GPU distributed inference network on Solana (formerly Oasis.ai), separate from Oasis Protocol ($ROSE).',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://distribute.ai/',
        probe: 'html',
        evidence: 'Rebranded from oasis.ai to distribute.ai on Solana ($DIS); no unauthenticated public JSON inference stats API confirmed yet.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: unverified('No unauthenticated JSON model catalog confirmed on distribute.ai yet.', 'not-built'),
      volume_usd: absent('No public USD settlement volume endpoint published.'),
    },
    token: { symbol: 'DIS' },
  },
  {
    slug: 'solrouter',
    name: 'SolRouter',
    family: 'tee',
    chain: 'solana',
    homepages: ['https://solrouter.com'],
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://solrouter.com/',
        probe: 'html',
        evidence: 'Brand operates at solrouter.com (legacy solrouter.io returned HTTP 521); no unauthenticated JSON inference catalog confirmed yet.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: unverified('No unauthenticated JSON model catalog confirmed on solrouter.com yet.', 'not-built'),
      volume_usd: absent('No public USD settlement volume endpoint published.'),
    },
    token: { symbol: 'ROUTER' },
  },

  // ─────────────────────────────────────── Subnet ───────────────────────────────────────
  {
    slug: 'chutes',
    name: 'Chutes (SN64)',
    family: 'subnet',
    chain: 'bittensor',
    cacheSplitDisclosed: true,
    homepages: ['https://chutes.ai'],
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://llm.chutes.ai/v1/models',
        probe: 'json',
        evidence:
          'HTTP 200, 10 716 bytes, {object:"list",data:[{id:"google/gemma-4-31B-turbo-TEE",root:"nvidia/Gemma-4-31B-IT-NVFP4",price:{input:{tao:0.00052,usd:0.12},output:{tao:0.0016,usd:0.37}}}]}; 17 models, prices in BOTH usd and tao.',
        ownTimestamp: false,
        note: 'Dual-currency pricing makes cross-protocol comparison real, not nominal.',
      },
      {
        adapterClass: 'market',
        endpoint: 'https://api.chutes.ai/invocations/stats/llm',
        probe: 'json',
        evidence:
          'HTTP 200, FastAPI OpenAPI supports ?start_date=YYYY-MM-DD (~112 KB for 7d): [{chute_id, name, date, total_requests, total_input_tokens, total_output_tokens, total_cached_tokens, average_tps, average_ttft}]. Covers both OpenRouter-routed and direct/uncensored TEE models.',
        ownTimestamp: true,
        note: 'Aggregated over the latest complete UTC day (date < today UTC) to avoid partial-day drops.',
      },
      {
        adapterClass: 'market',
        endpoint: 'https://api.chutes.ai/miner/scores',
        probe: 'json',
        evidence:
          'HTTP 200, 3 658 bytes, {raw_values:{hotkey:{total_instances, instance_seconds, instance_compute_units}}, final_scores:{hotkey:score}}.',
        ownTimestamp: false,
        note: 'Scoring miner hotkeys with active instances.',
      },
      {
        adapterClass: 'market',
        endpoint: 'https://api.chutes.ai/users/growth',
        probe: 'json',
        evidence:
          'HTTP 200, 48 355 bytes, [{date, daily_count, cumulative_count}] back to 2024-12-03.',
        ownTimestamp: true,
        note: 'Recorded as registered_users, never as active_buyers.',
      },
      {
        adapterClass: 'subnet',
        endpoint: 'https://api.taostats.io/api/v1/subnet/latest/v1',
        probe: 'error',
        evidence: 'HTTP 404 without an API key. taostats requires registration.',
        ownTimestamp: false,
        note: 'Subnet tier (stake, emissions, registrations) needs a taostats key.',
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      tokens_total: {
        status: 'derived',
        adapter: 'market',
        class: 'derived',
        formula: 'sum(total_input_tokens + total_output_tokens) over latest complete UTC day from /invocations/stats/llm',
      },
      requests_count: {
        status: 'derived',
        adapter: 'market',
        class: 'derived',
        formula: 'sum(total_requests) over latest complete UTC day from /invocations/stats/llm',
      },
      active_sellers: { status: 'observed', adapter: 'market', class: 'observed' },
      active_buyers: absent('Chutes publishes cumulative registered accounts (/users/growth), not distinct paying buyers.'),
      volume_usd: absent('No public per-subnet USD settlement volume; token and request counts are not converted to USD.'),
      staked_usd: unverified('Subnet stake requires a registered taostats API key.', 'key'),
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
    },
    token: { symbol: 'SN64', coingeckoId: 'chutes', defillamaSlug: 'chutes' },
    tvlAtProbeUsd: 46_074_213.52,
    thirdPartyStats: ['https://taostats.io', 'https://status.chutes.ai'],
  },
  {
    slug: 'targon',
    name: 'Targon (SN4)',
    family: 'subnet',
    chain: 'bittensor',
    homepages: ['https://targon.com', 'https://sybil.com'],
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.hub.sybil.com/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON model catalog on Manifold Sybil hub (74 models); legacy api.targon.com/v1/models retired (410 Gone).',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public volume endpoint has ever been published for this subnet.'),
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
    },
    token: { symbol: 'SN4', coingeckoId: 'targon' },
  },
  {
    slug: 'engy',
    name: 'Engy (SN53)',
    family: 'subnet',
    chain: 'bittensor',
    homepages: ['https://engy.ai'],
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.engy.ai/v1/models',
        probe: 'json',
        evidence:
          'HTTP 200, 5 102 bytes, {object:"list", data:[{id:"deepseek-v4-flash-0731", owned_by:"engy", context_length:1048576, pricing:{prompt:"0.00000009", completion:"0.00000018"}}]}; 14 models with per-token USD prices.',
        ownTimestamp: true,
        note: 'Bittensor Subnet 53 verified inference API with TOPLOC activation proofs.',
      },
      {
        adapterClass: 'market',
        endpoint: 'https://engy.ai/usage',
        probe: 'html',
        evidence:
          'HTTP 200 SSR HTML table "Tokens per UTC day by model, last 30 days" publishing exact completed UTC daily token totals per model (~140B tok/24h).',
        ownTimestamp: true,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      tokens_24h: { status: 'observed', adapter: 'market', class: 'observed' },
      tokens_total: { status: 'observed', adapter: 'market', class: 'observed' },
      volume_usd: absent('No USD volume published; token counts are not USD.'),
    },
    token: { symbol: 'SN53' },
  },
  {
    slug: 'bittensor-subnets',
    name: 'Bittensor subnets (SN95/53/28)',
    family: 'subnet',
    chain: 'bittensor',
    homepages: ['https://taostats.io', 'https://bittensor.com'],
    sources: [
      {
        adapterClass: 'subnet',
        endpoint: 'https://entrypoint-finney.opentensor.ai:443',
        probe: 'json',
        evidence:
          'Keyless Bittensor Finney L1 Substrate JSON-RPC (SubnetInfoRuntimeApi_get_dynamic_info + get_subnet_info_v2) covering SN64, SN4, SN53, SN28, SN51, SN95.',
        ownTimestamp: false,
        note: 'One keyless L1 RPC batch covers dTAO TAO reserves, daily TAO emissions, and registered UIDs across tracked AI inference subnets.',
      },
    ],
    coverage: {
      staked_usd: {
        status: 'derived',
        adapter: 'subnet',
        class: 'derived',
        formula: 'staked_tao * price_usd(TAO)',
      },
      emissions: { status: 'observed', adapter: 'subnet', class: 'observed' },
      active_sellers: { status: 'observed', adapter: 'subnet', class: 'observed' },
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
    },
    token: { symbol: 'TAO', coingeckoId: 'bittensor', defillamaSlug: 'bittensor' },
    tvlAtProbeUsd: null,
    thirdPartyStats: ['https://taostats.io', 'https://subnet.info'],
  },

  // ─────────────────────────────────── Compute market ───────────────────────────────────
  {
    slug: 'akashml',
    name: 'AkashML',
    family: 'compute',
    chain: 'cosmos',
    settlementVerification: 'onchain',
    homepages: ['https://akash.network', 'https://console.akash.network'],
    sources: [
      {
        adapterClass: 'market',
        endpoint: 'https://console-api.akash.network/v1/gpu',
        probe: 'json',
        evidence:
          'HTTP 200, 1 951 bytes, {gpus:{total:{allocatable:418,allocated:3237},details:{nvidia:[{model:"a100",ram:"80Gi",interface:"SXM4",allocatable:200,allocated:3080},...]}}}. One adapter covers all GPU models.',
        ownTimestamp: false,
        note: 'Warning: allocated (3237) exceeds allocatable (418) in the published payload. That is a data quality signal to surface, not to smooth over.',
      },
      {
        adapterClass: 'market',
        endpoint: 'https://console-api.akash.network/v1/dashboard-data',
        probe: 'json',
        evidence:
          'HTTP 200 JSON publishing dailyUUsdcSpent, totalUUsdSpent, activeLeaseCount, activeGPU, and activeProviderCount (/v1/network-capacity).',
        ownTimestamp: true,
        note: 'On-chain Akash compute lease settlement in USDC/AKT alongside OpenRouter AkashML inference catalog.',
      },
      {
        adapterClass: 'catalog',
        endpoint: 'https://openrouter.ai/provider/akashml',
        probe: 'html',
        evidence: 'HTTP 200, schema.org ItemList JSON-LD listing 12 live open models routed through AkashML on OpenRouter.',
        ownTimestamp: false,
        note: 'AkashML direct /v1/models requires Bearer auth; OpenRouter provider page exposes its public served model list.',
      },
    ],
    coverage: {
      volume_usd: { status: 'derived', adapter: 'market', class: 'derived', formula: 'totalUUsdSpent / 1e6 (lifetime) & dailyUUsdcSpent / 1e6 (24h)' },
      active_sellers: { status: 'observed', adapter: 'market', class: 'observed' },
      gpu_allocatable: { status: 'observed', adapter: 'market', class: 'observed' },
      gpu_allocated: { status: 'observed', adapter: 'market', class: 'observed' },
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      tokens_24h_openrouter: { status: 'observed', adapter: 'market', class: 'observed' },
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
    },
    token: { symbol: 'AKT', coingeckoId: 'akash-network' },
  },
  {
    slug: 'ionet',
    name: 'io.net',
    family: 'compute',
    chain: 'solana',
    homepages: ['https://io.net', 'https://intelligence.io.solutions'],
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.intelligence.io.solutions/api/v1/models',
        probe: 'json',
        evidence:
          'HTTP 200, 43 045 bytes, {object:"list", data:[{id:"Amazon-FMR/Ergo", input_token_price:9.8e-7, output_token_price:0.0000028746, avg_latency_ms_per_day, avg_throughput_per_day, supports_attestation}]}; 44 models.',
        ownTimestamp: true,
        note: 'IO Intelligence public OpenAI-compatible inference catalog with per-token USD pricing and daily latency/throughput telemetry.',
      },
      {
        adapterClass: 'market',
        endpoint: 'https://explorer.io.net/api/v1/stats',
        probe: 'html',
        evidence: 'HTTP 200, 5 504 bytes, but HTML app shell: /stats on the marketing site is not an API.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      gpu_allocatable: unverified('No machine-readable supply endpoint found; the documented API requires a key.', 'key'),
      gpu_allocated: unverified('No machine-readable supply endpoint found; the documented API requires a key.', 'key'),
      volume_usd: absent('No public volume endpoint.'),
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
    },
    token: { symbol: 'IO', coingeckoId: 'io' },
  },
  {
    slug: 'darkbloom',
    name: 'Darkbloom',
    family: 'compute',
    chain: 'ethereum',
    homepages: ['https://darkbloom.ai', 'https://darkbloom.dev'],
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://openrouter.ai/provider/darkbloom',
        probe: 'html',
        evidence: 'HTTP 200, schema.org ItemList JSON-LD listing 12 live models served by Darkbloom on OpenRouter.',
        ownTimestamp: false,
        note: 'Reflects OpenRouter-routed models served by Darkbloom Apple Silicon nodes.',
      },
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.github.com/repos/fontom-ai/darkbloom-demand',
        probe: 'json',
        evidence:
          'HTTP 200 GitHub repo metadata: the only public demand surface is a THIRD-PARTY repo, not the protocol.',
        ownTimestamp: true,
        note: 'Third-party hourly per-model demand. Attribution required; treat as class `claimed`.',
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      tokens_24h_openrouter: { status: 'observed', adapter: 'market', class: 'observed' },
      volume_usd: absent('Only OpenRouter channel token counts and third-party hourly demand, no USD.'),
    },
    thirdPartyStats: ['https://github.com/fontom-ai/darkbloom-demand'],
  },
  {
    slug: 'dolphin',
    name: 'Dolphin AI (dphn.ai)',
    family: 'compute',
    chain: 'base',
    homepages: ['https://dphn.ai', 'https://datagen.dphn.ai'],
    sources: [
      {
        adapterClass: 'market',
        endpoint: 'https://api.dphn.ai/metrics/network/stats',
        probe: 'json',
        evidence:
          'HTTP 200, ~159 KB, own generated_at timestamp: {generated_at, live:{workers, gpus, slots, in_use_slots, gpu_types, models:[{worker_type, model, workers}]}, throughput:{tokens_per_second_5m, tokens_per_second_60m}, totals:{units, input_units, output_units, requests, pod, contributors}, daily[90], users_daily[90], usage_daily[215]}.',
        ownTimestamp: true,
        note: 'Totals include historical batch/datagen prefill spikes (input:output ratios > 250:1 in Nov 2026); high daily skew is flagged as a data-quality violation.',
      },
      {
        adapterClass: 'catalog',
        endpoint: 'https://dphn.ai/',
        probe: 'html',
        evidence: 'HTTP 200, 10 811 bytes shell behind Cloudflare; telemetry lives at api.dphn.ai/metrics/network/stats.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'market', class: 'observed' },
      tokens_total: {
        status: 'derived',
        adapter: 'market',
        class: 'derived',
        formula: 'totals.input_units + totals.output_units (lifetime) from /metrics/network/stats',
      },
      requests_count: { status: 'observed', adapter: 'market', class: 'observed' },
      gpu_allocatable: { status: 'observed', adapter: 'market', class: 'observed' },
      active_sellers: absent('Dolphin publishes live worker instances and contributor wallet counts, not verified independent inference sellers.'),
      volume_usd: absent('No USD settlement volume published; token units are never converted to USD.'),
      mcap: absent('No token resolved on CoinGecko; "dolphin/pod" is an unrelated asset.'),
    },
    token: { symbol: 'POD' },
  },

  // ────────────────────────────────── Standalone / other ──────────────────────────────────
  {
    slug: 'morpheus',
    name: 'Morpheus',
    family: 'standalone',
    chain: 'multi',
    homepages: ['https://mor.org'],
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.mor.org/api/v1/models',
        probe: 'json',
        evidence:
          'HTTP 200, 43 762 bytes, {object:"list",data:[{id:"Abliterated Large Flash",blockchainID:"0x3b5956...",created:1792958593,tags:["LLM","Size:M"]}]}; 241 models with on-chain model IDs.',
        ownTimestamp: true,
        note: 'blockchainID is the closest thing to a stable cross-protocol model id seen so far.',
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public volume endpoint; the router reports per-model routing only.'),
      active_sellers: absent('Provider list is not public via API.'),
      price_in_per_1m: absent('Catalog exposes model ids, not prices.'),
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
    },
    token: { symbol: 'MOR', coingeckoId: 'morpheusai', defillamaSlug: 'morpheusai' },
    tvlAtProbeUsd: 11_860_997.35,
  },
  {
    slug: 'zerog',
    name: '0G / Private Computer',
    family: 'standalone',
    chain: 'zerog',
    homepages: ['https://0g.ai', 'https://pc.0g.ai'],
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://router-api.0g.ai/v1/models',
        probe: 'json',
        evidence:
          'HTTP 200, 269 383 bytes, {object:"list", data:[{id:"0gm-1.0", pricing_usd:{prompt:"0.00000008", completion:"0.00000048"}, tee_attested:true, tee_type:"TDX", provider_count:2}]}; 160 models.',
        ownTimestamp: true,
        note: 'Unified 0G Private Computer / Compute router exposing USD per-token prices and TDX TEE attestation flags.',
      },
      {
        adapterClass: 'catalog',
        endpoint: 'https://pc.0g.ai/stats',
        probe: 'html',
        evidence: 'HTTP 200, 951 865 bytes client-rendered page containing timestamps; no public JSON stats endpoint.',
        ownTimestamp: true,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      tokens_total: { status: 'observed', adapter: 'market', class: 'observed' },
      tokens_24h: { status: 'observed', adapter: 'market', class: 'observed' },
      requests_count: { status: 'observed', adapter: 'market', class: 'observed' },
      active_buyers: { status: 'observed', adapter: 'market', class: 'observed' },
      volume_usd: absent('No public JSON USD settlement volume endpoint confirmed yet; router-api.0g.ai publishes token and request telemetry.'),
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
    },
    token: { symbol: '0G', coingeckoId: 'zero-gravity' },
  },
  {
    slug: 'warden',
    name: 'Warden Protocol',
    family: 'standalone',
    chain: 'cosmos',
    homepages: ['https://wardenprotocol.org', 'https://tokens.wardenprotocol.org'],
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://tokens.wardenprotocol.org/',
        probe: 'html',
        evidence: 'HTTP 200, 5 040 bytes; the token terminal with MCP + llms.txt is the real surface.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: absent('Warden is an agent/chain stack; no inference model catalog.'),
      volume_usd: absent('No inference volume published.'),
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
    },
    token: { symbol: 'WARD', coingeckoId: 'warden-2' },
  },
  {
    slug: 'liquidinference',
    name: 'Liquid Inference (SellInference)',
    family: 'router',
    chain: 'base',
    settlementVerification: 'onchain',
    homepages: ['https://sellinference.com', 'https://liquidinference.xyz'],
    about: 'On-chain inference resale and Base USDC x402 router (owned_by liquid-inference) publishing per-1M USD spot rates.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://sellinference.com/v1/models',
        probe: 'json',
        evidence:
          'HTTP 200 JSON (owned_by: "liquid-inference"), 55 models with pricing.{input_usd_per_1m,output_usd_per_1m}; Base USDC x402 payTo 0x2AfE303f4AbD285631872c5A971e5D32fBF1E087.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public aggregate USD volume endpoint published.'),
    },
  },
  {
    slug: 'openserv',
    name: 'OpenServ',
    family: 'standalone',
    chain: 'ethereum',
    homepages: ['https://openserv.ai'],
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://openserv.ai/',
        probe: 'html',
        evidence: 'HTTP 200, 869 761 bytes marketing shell with embedded timestamps.',
        ownTimestamp: true,
      },
    ],
    coverage: {
      models_count: absent('Platform for agents, not a model catalog endpoint.'),
      volume_usd: absent('No public inference volume.'),
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
    },
    token: { symbol: 'SERV', coingeckoId: 'openserv' },
  },
  {
    slug: 'blockrun',
    name: 'BlockRun',
    family: 'standalone',
    chain: 'base',
    settlementVerification: 'onchain',
    homepages: ['https://blockrun.ai'],
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.blockrun.ai/v1/models',
        probe: 'json',
        evidence:
          'HTTP 200, 82 760 bytes, {object:"list", data:[{id:"openai/gpt-6.3-astra", pricing:{input:8, output:40, unit:"million_tokens"}}]}; 123 models with USD per-1M token list prices.',
        ownTimestamp: true,
        note: 'Also publishes /.well-known/x402 discovery manifest and /live dashboard.',
      },
      {
        adapterClass: 'market',
        endpoint: 'https://blockrun.ai/api/stats',
        probe: 'json',
        evidence: 'HTTP 200 JSON {totalTx, tx24h, tx24hExact, volumeUsd, updatedAt} reporting cumulative x402 USDC inference settlement volume and 24h tx count.',
        ownTimestamp: true,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: { status: 'observed', adapter: 'market', class: 'observed' },
      requests_count: { status: 'observed', adapter: 'market', class: 'observed' },
    },
    thirdPartyStats: ['https://blockrun.ai/live', 'https://agentmoneybench.com'],
  },
  // ─────────────────── Landscape expansion (2026-12-29 verified probes) ───────────────────
  {
    slug: 'x402engine',
    name: 'x402engine',
    family: 'router',
    chain: 'base',
    homepages: ['https://x402engine.app'],
    about: 'HTTP 402 pay-per-call gateway relaying 80+ LLMs and tool APIs settled in USDC on Base and Solana without API keys.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://x402engine.app/.well-known/x402',
        probe: 'json',
        evidence:
          'HTTP 200, ~1 014 KB, {name:"x402engine", version:"3.0.0", x402Version:2, categories:{compute:[{id:"llm-gpt-4o", name:"GPT-4o", price:"$0.018586", endpoint:"https://x402engine.app/api/llm/gpt-4o"}, ...]}}.',
        ownTimestamp: false,
        note: 'Per-request USDC pricing rather than per-1M token pricing; listed models are observed without converting units.',
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: absent('Publishes fixed per-call USDC prices in /.well-known/x402 rather than per-1M token list prices.'),
      volume_usd: absent('No public settlement volume endpoint published.'),
      active_sellers: absent('Single-company relay gateway; no independent seller marketplace.'),
    },
  },
  {
    slug: 'inferencenet',
    name: 'Inference',
    family: 'router',
    chain: 'solana',
    homepages: ['https://inference.net'],
    about: 'Developer inference gateway offering discounted open and frontier models with OpenAI-compatible and x402 billing paths.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.inference.net/v1/models',
        probe: 'json',
        evidence:
          'HTTP 200, 32 566 bytes, {object:"list", data:[{id:"ergo-1.0", context_length:1048576, pricing:{prompt:"0.000000900000", completion:"0.000002100000"}}]}; 77 models.',
        ownTimestamp: false,
        note: 'Per-token string pricing normalised cleanly to USD per 1M tokens.',
      },
      {
        adapterClass: 'market',
        endpoint: 'https://openrouter.ai/provider/inference-net',
        probe: 'html',
        evidence: 'HTTP 200 OpenRouter provider page publishing daily per-model token totals (~860B tok/24h on OpenRouter channel).',
        ownTimestamp: true,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      tokens_24h_openrouter: { status: 'observed', adapter: 'market', class: 'observed' },
      volume_usd: absent('No public USD settlement volume endpoint published.'),
      active_sellers: absent('Operated as a single gateway relay rather than an open seller market.'),
    },
  },
  {
    slug: 'metaplex-x402',
    name: 'Metaplex x402',
    family: 'standalone',
    chain: 'solana',
    homepages: ['https://www.metaplex.com'],
    about: 'Solana-native HTTP 402 pay-per-request gateway for LLM inference and Solana RPC calls settled in USDC.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://www.metaplex.com/',
        probe: 'html',
        evidence: 'HTTP 200 HTML shell; no unauthenticated public JSON model catalog endpoint confirmed yet.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: unverified('No unauthenticated JSON model catalog endpoint identified yet.', 'not-built'),
      volume_usd: absent('No public inference volume endpoint published.'),
      active_sellers: absent('Single-operator gateway on Solana.'),
    },
  },
  {
    slug: 'bankr',
    name: 'Bankr',
    family: 'router',
    chain: 'base',
    homepages: ['https://bankr.bot', 'https://docs.bankr.bot'],
    about: 'Crypto-native agent platform and LLM gateway funding multi-provider inference via token trading fees.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://docs.bankr.bot/docs/llm-gateway/models.md',
        probe: 'html',
        evidence: 'HTTP 200 first-party markdown catalog listing 89 active supported models; direct https://llm.bankr.bot/v1/models requires an API key (HTTP 401).',
        ownTimestamp: false,
        note: 'Recorded as dataClass `claimed` from official docs until /v1/models is readable without auth.',
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'claimed' },
      price_in_per_1m: unverified('https://llm.bankr.bot/v1/models returns HTTP 401 without an API key.', 'key'),
      volume_usd: absent('No public inference settlement volume endpoint published.'),
      active_sellers: absent('Single-operator gateway relaying upstream labs.'),
    },
    token: { symbol: 'BNKR' },
  },
  {
    slug: 'asale',
    name: 'Asale',
    family: 'router',
    chain: 'multi',
    homepages: ['https://asale.ai'],
    about: 'Peer-to-peer market for real users’ idle AI coding and chat subscription quotas, verified per lane before resale.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://gw.asale.ai/v1/models',
        probe: 'key-required',
        evidence: 'HTTP 401 Unauthorized without an API key; https://asale.ai/ returns HTTP 200 HTML.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: unverified('https://gw.asale.ai/v1/models returns HTTP 401 without an API key.', 'key'),
      volume_usd: absent('No public settlement volume endpoint discovered yet.'),
      active_sellers: unverified('Seller/lane counts are not exposed on an unauthenticated JSON endpoint yet.', 'key'),
    },
  },
  {
    slug: 'usepod',
    name: 'UsePod',
    family: 'router',
    chain: 'solana',
    homepages: ['https://usepod.ai'],
    about: 'Open inference marketplace where independent operators resell spare API keys or serve models on GPUs behind an OpenAI/Anthropic gateway.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.usepod.ai/v1/models',
        probe: 'key-required',
        evidence: 'HTTP 401 Unauthorized without an API key; https://usepod.ai/ returns HTTP 200 HTML.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: unverified('https://api.usepod.ai/v1/models returns HTTP 401 without an API key.', 'key'),
      volume_usd: absent('No public volume endpoint published yet.'),
      active_sellers: unverified('Operator counts require authenticated gateway access or an undocumented endpoint.', 'key'),
    },
  },
  {
    slug: 'pearl',
    name: 'Pearl Research',
    family: 'compute',
    chain: 'pearl',
    homepages: ['https://pearlresearch.ai', 'https://explorer.pearlresearch.ai'],
    about: 'GPU compute and model serving infrastructure whose hardware also mines PRL and operates verified supply nodes.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://openrouter.ai/provider/pearl-research',
        probe: 'html',
        evidence: 'HTTP 200, schema.org ItemList JSON-LD listing 8 live models served by Pearl Research on OpenRouter.',
        ownTimestamp: false,
        note: 'Direct inference.pearlresearch.ai/v1/models requires authentication; OpenRouter provider page publishes the active served catalog and daily channel tokens.',
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      tokens_24h_openrouter: { status: 'observed', adapter: 'market', class: 'observed' },
      volume_usd: absent('No public USD inference settlement volume published.'),
      active_sellers: absent('Single research/mining cloud operator rather than an open multi-seller orderbook.'),
    },
    token: { symbol: 'PEARL' },
    thirdPartyStats: ['https://www.pearltrack.io', 'https://prlscan.com'],
  },
  {
    slug: 'ambient',
    name: 'Ambient',
    family: 'compute',
    chain: 'solana',
    homepages: ['https://ambient.xyz'],
    about: 'Decentralized verified-inference L1 and GPU miner network currently running open models on testnet with an OpenAI-compatible API.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.ambient.xyz/v1/models',
        probe: 'json',
        evidence:
          'HTTP 200, 4 916 bytes, {object:"list", data:[{id:"qwen/qwen3.6-35b-a3b", owned_by:"ambient", quantization:"fp8", context_length:262144, pricing:{input:0.1, output:0.88}}]}; 5 models.',
        ownTimestamp: true,
      },
      {
        adapterClass: 'market',
        endpoint: 'https://openrouter.ai/provider/ambient',
        probe: 'html',
        evidence: 'HTTP 200 OpenRouter provider page publishing daily per-model token totals on OpenRouter channel.',
        ownTimestamp: true,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      tokens_24h_openrouter: { status: 'observed', adapter: 'market', class: 'observed' },
      volume_usd: absent('Testnet miner network; no public USD settlement volume endpoint published.'),
      active_sellers: unverified('Testnet miner counts are not exposed on /v1/models.', 'not-built'),
    },
  },
  // ─────────────── Ecosystem expansion (2026-12-29 verified live probes) ───────────────
  {
    slug: 'arcium-blackthorn',
    name: 'Arcium Blackthorn',
    family: 'tee',
    chain: 'solana',
    homepages: ['https://www.arcium.com/blackthorn', 'https://docs.arcium.com/blackthorn'],
    about: 'Confidential AI inference stack combining Arcium MPC key splitting on Solana with NVIDIA Hopper/Blackwell Confidential Computing (Sealed & CVM modes).',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://docs.arcium.com/blackthorn/models.md',
        probe: 'html',
        evidence:
          'HTTP 200 official first-party markdown reference listing Sealed mode (qwen4-35b-a3b-bllm on H100 NVL) and CVM mode (deepseek-ai/DeepSeek-V4.1-Flash-1214 on 8x B300); hosted API base https://bt-api.arcium.com/v1.',
        ownTimestamp: false,
        note: 'Documented model catalog recorded as class `claimed` until bt-api.arcium.com/v1/models exposes unauthenticated JSON.',
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'claimed' },
      volume_usd: absent('No public USD inference settlement volume endpoint published.'),
      tokens_total: unverified('No unauthenticated public JSON token-volume endpoint discovered yet.', 'not-built'),
      active_sellers: absent('Operated on attested H100/B300 confidential GPU clusters with Arcium MPC key nodes.'),
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
    },
    token: { symbol: 'ARX', coingeckoId: 'arcium' },
    links: { docs: 'https://docs.arcium.com/blackthorn' },
  },
  {
    slug: 'primeintellect',
    name: 'Prime Intellect',
    family: 'compute',
    chain: 'offchain',
    homepages: ['https://www.primeintellect.ai'],
    about: 'Open decentralized compute and RL inference stack serving 130+ hosted and open-weight models via an OpenAI-compatible API.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.pinference.ai/api/v1/models',
        probe: 'json',
        evidence:
          'HTTP 200, 83 513 bytes, {object:"list", data:[{id:"PrimeIntellect/INTELLECT-4", quantization:"mxfp8", context_length:1048576, pricing:{input_usd_per_mtok:0.1, output_usd_per_mtok:0.4}}]}; 132 models.',
        ownTimestamp: true,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      tokens_24h_openrouter: { status: 'observed', adapter: 'market', class: 'observed' },
      volume_usd: absent('No public USD inference settlement volume endpoint published.'),
      active_sellers: unverified('Compute provider counts are not exposed on /api/v1/models.', 'not-built'),
    },
  },
  {
    slug: 'hyperbolic',
    name: 'Hyperbolic',
    family: 'compute',
    chain: 'base',
    homepages: ['https://hyperbolic.ai'],
    about: 'Open-access AI cloud and decentralized GPU marketplace providing serverless OpenAI-compatible LLM inference and on-demand GPU rentals.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://openrouter.ai/provider/hyperbolic',
        probe: 'html',
        evidence:
          'HTTP 200, schema.org ItemList JSON-LD listing active models served via OpenRouter; direct https://api.hyperbolic.ai/inference/v1/models returns HTTP 401 without an API key.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      tokens_24h_openrouter: { status: 'observed', adapter: 'market', class: 'observed' },
      price_in_per_1m: unverified('Direct https://api.hyperbolic.ai/inference/v1/models requires an API key.', 'key'),
      volume_usd: absent('No public inference settlement volume endpoint published.'),
    },
  },
  {
    slug: 'parasail',
    name: 'Parasail (Web2 Benchmark)',
    family: 'compute',
    chain: 'offchain',
    web2Benchmark: true,
    homepages: ['https://parasail.io'],
    about: 'Managed Web2 GPU inference cloud (parasail.io — distinct from parasail.network DePIN restaking). Tracked as a Web2 price/throughput benchmark and excluded from decentralized totals.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://openrouter.ai/provider/parasail',
        probe: 'html',
        evidence: 'HTTP 200, schema.org ItemList JSON-LD listing 30 live models served by parasail.io on OpenRouter.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      tokens_24h_openrouter: { status: 'observed', adapter: 'market', class: 'observed' },
      volume_usd: absent('Web2 managed GPU cloud; excluded from decentralized settlement sums.'),
      active_sellers: absent('Single managed Web2 cloud operator, not a decentralized seller network.'),
    },
  },
  {
    slug: 'nosana',
    name: 'Nosana',
    family: 'compute',
    chain: 'solana',
    homepages: ['https://nosana.com'],
    about: 'Solana-based decentralized GPU compute grid for AI inference workloads and containerised model hosting.',
    sources: [
      {
        adapterClass: 'market',
        endpoint: 'https://api.nosana.com/api/stats',
        probe: 'json',
        evidence:
          'HTTP 200 JSON {date, usdValueStaked, nosStaked, stakers, price, marketCap}; paired with api.nosana.com/api/markets/ and dashboard.k8s.prd.nos.ci/api/jobs (~48.6M total jobs).',
        ownTimestamp: true,
      },
    ],
    coverage: {
      stakers_count: { status: 'observed', adapter: 'market', class: 'observed' },
      staked_usd: { status: 'observed', adapter: 'market', class: 'observed' },
      requests_count: { status: 'observed', adapter: 'market', class: 'observed' },
      models_count: absent('Nosana executes tenant container jobs rather than a fixed hosted LLM catalog.'),
      volume_usd: absent('Public stats endpoint reports NOS token trading volume, not inference job settlement USD.'),
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
    },
    token: { symbol: 'NOS', coingeckoId: 'nosana' },
  },
  {
    slug: 'gonka',
    name: 'Gonka',
    family: 'compute',
    chain: 'cosmos',
    homepages: ['https://gonka.ai', 'https://gonkarouter.io'],
    about: 'Decentralized AI compute network pooling independent GPU hosts behind an OpenAI-compatible inference gateway.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.gonkarouter.io/v1/models',
        probe: 'key-required',
        evidence: 'HTTP 401 Unauthorized without Authorization/x-api-key header; homepage https://gonka.ai/ returns HTTP 200 HTML.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: unverified('https://api.gonkarouter.io/v1/models returns HTTP 401 without an API key.', 'key'),
      volume_usd: absent('No public inference settlement volume endpoint published.'),
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
    },
    token: { symbol: 'GNK', coingeckoId: 'gonka' },
  },
  {
    slug: 'livepeer',
    name: 'Livepeer AI',
    family: 'compute',
    chain: 'arbitrum',
    homepages: ['https://livepeer.org', 'https://explorer.livepeer.org'],
    about: 'Open decentralized GPU orchestrator network on Arbitrum for real-time AI video, image, audio, and LLM inference.',
    sources: [
      {
        adapterClass: 'market',
        endpoint: 'https://api.llama.fi/summary/fees/livepeer',
        probe: 'json',
        evidence: 'HTTP 200 DeFiLlama fees summary tracking Livepeer orchestrator winning-ticket redemptions on Arbitrum One.',
        ownTimestamp: true,
      },
    ],
    coverage: {
      models_count: absent('Livepeer orchestrators serve multi-modal AI pipelines rather than a single /v1/models LLM list.'),
      fees_usd: { status: 'observed', adapter: 'market', class: 'observed' },
      volume_usd: absent('Protocol publishes orchestrator ETH ticket fees (fees_usd), not per-request inference USD breakdown.'),
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
    },
    token: { symbol: 'LPT', coingeckoId: 'livepeer' },
  },
  {
    slug: 'aethir',
    name: 'Aethir',
    family: 'compute',
    chain: 'arbitrum',
    homepages: ['https://aethir.com'],
    about: 'Decentralized enterprise GPU cloud aggregating H100/H200 clusters on Arbitrum for AI inference and cloud rendering.',
    sources: [
      {
        adapterClass: 'market',
        endpoint: 'https://api.llama.fi/summary/fees/aethir',
        probe: 'json',
        evidence: 'HTTP 200 DeFiLlama fees summary tracking Aethir protocol compute fees.',
        ownTimestamp: true,
      },
    ],
    coverage: {
      models_count: absent('Enterprise GPU cloud capacity; tenants deploy custom inference workloads.'),
      fees_usd: { status: 'observed', adapter: 'market', class: 'observed' },
      volume_usd: unverified('No unauthenticated first-party JSON compute revenue endpoint found; DeFiLlama fees tracked separately.', 'not-built'),
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
    },
    token: { symbol: 'ATH', coingeckoId: 'aethir' },
  },
  {
    slug: 'ritual',
    name: 'Ritual',
    family: 'standalone',
    chain: 'ethereum',
    homepages: ['https://ritual.net'],
    about: 'Decentralized verifiable AI execution layer and Infernet node network connecting smart contracts to off-chain model inference.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://ritual.net/',
        probe: 'html',
        evidence: 'HTTP 200 HTML; Infernet runs verifiable node jobs rather than a public REST /v1/models catalog.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: absent('Infernet nodes execute arbitrary verifiable AI containers rather than a fixed REST model list.'),
      volume_usd: absent('No public USD inference settlement volume endpoint published.'),
    },
  },
  {
    slug: 'gaianet',
    name: 'GaiaNet',
    family: 'standalone',
    chain: 'ethereum',
    homepages: ['https://www.gaianet.ai'],
    about: 'Decentralized network of edge AI inference and RAG knowledge nodes exposing per-node OpenAI-compatible endpoints.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.gaianet.ai/api/v1/network/nodes/',
        probe: 'json',
        evidence: 'HTTP 200 JSON directory listing live online GaiaNet edge nodes with served model_name and geolocation.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public aggregate USD volume endpoint published.'),
    },
    token: { symbol: 'GAIA' },
  },
  {
    slug: 'mira',
    name: 'Mira Network',
    family: 'tee',
    chain: 'base',
    homepages: ['https://mira.network'],
    about: 'Decentralized AI verification network running multi-model consensus checks to verify inference outputs cryptographically.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.mira.network/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON {object:"list", data:[{id:"claude-haiku-4.5"}, {id:"gpt-5.2"}, {id:"gpt-4o-mini"}, {id:"gemini-3-flash"}, {id:"deepseek-v3.2"}]}; 5 models.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public USD inference settlement volume endpoint published.'),
    },
    token: { symbol: 'MIRA' },
  },
  {
    slug: 'atoma',
    name: 'Atoma Network',
    family: 'tee',
    chain: 'sui',
    homepages: ['https://atoma.network'],
    about: 'Confidential decentralized AI inference network on Sui using Trusted Execution Environments (TEEs) and Rust/CUDA node operators.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://atoma.network/',
        probe: 'html',
        evidence: 'HTTP 200 HTML; api.atoma.network/v1/models unreachable at probe time.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: unverified('https://api.atoma.network/v1/models was unreachable on probe.', 'origin-down'),
      volume_usd: absent('No public USD settlement volume endpoint published.'),
    },
  },
  {
    slug: 'cortensor',
    name: 'Cortensor',
    family: 'compute',
    chain: 'ethereum',
    homepages: ['https://www.cortensor.network'],
    about: 'Decentralized Proof-of-Inference network routing open-source LLM requests across community GPU nodes with redundant validation.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://www.cortensor.network/',
        probe: 'html',
        evidence: 'HTTP 200 HTML; node inference telemetry is not exposed as an unauthenticated JSON REST catalog yet.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: unverified('No unauthenticated JSON model catalog endpoint confirmed yet.', 'not-built'),
      volume_usd: absent('No public USD settlement volume endpoint published.'),
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
    },
    token: { symbol: 'COR', coingeckoId: 'cortensor' },
  },
  // ─────────────── 2026 Verified New Entrants (P0/P1 Radar) ───────────────
  {
    slug: 'lium',
    name: 'Lium (SN51)',
    family: 'subnet',
    chain: 'bittensor',
    homepages: ['https://lium.io'],
    about: 'Bittensor Subnet 51 decentralized bare-metal GPU compute and inference rental marketplace.',
    sources: [
      {
        adapterClass: 'market',
        endpoint: 'https://lium.io/pricing.json',
        probe: 'json',
        evidence: 'HTTP 200 JSON {generated_at, fleet:{listed_gpus, rented_gpus, available_nodes}, models:[...]} listing 3,400+ GPUs across 300+ nodes.',
        ownTimestamp: true,
      },
    ],
    coverage: {
      gpu_allocatable: { status: 'observed', adapter: 'market', class: 'observed' },
      gpu_allocated: { status: 'observed', adapter: 'market', class: 'observed' },
      active_sellers: { status: 'observed', adapter: 'market', class: 'observed' },
      volume_usd: absent('Publishes GPU rental fleet capacity and hourly prices, not aggregate USD settlement volume.'),
    },
    token: { symbol: 'SN51' },
  },
  {
    slug: 'saygm',
    name: 'SayGM (SN28)',
    family: 'subnet',
    chain: 'bittensor',
    homepages: ['https://saygm.com'],
    about: 'Bittensor Subnet 28 confidential TEE and open-weight model inference network with transparent per-million-token pricing.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.saygm.com/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON exposing 75 models with nanodollar pricing (pricing.dimensions.input_per_mtok_ndollars / 1e9) and confidential TEE flags.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public USD settlement volume endpoint published.'),
    },
    token: { symbol: 'SN28' },
  },
  {
    slug: 'tinfoil',
    name: 'Tinfoil',
    family: 'tee',
    chain: 'offchain',
    homepages: ['https://tinfoil.sh'],
    about: 'Verifiable confidential AI inference platform running open models inside hardware-attested NVIDIA H100/H200 TEE enclaves.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://inference.tinfoil.sh/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 OpenAI-compatible catalog of 22 enclave-attested models.',
        ownTimestamp: false,
      },
      {
        adapterClass: 'market',
        endpoint: 'https://openrouter.ai/provider/tinfoil',
        probe: 'html',
        evidence: 'HTTP 200 OpenRouter provider page publishing daily per-model token totals (~16B tok/24h on OpenRouter channel).',
        ownTimestamp: true,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      tokens_24h_openrouter: { status: 'observed', adapter: 'market', class: 'observed' },
      volume_usd: absent('No public USD settlement volume endpoint published.'),
      active_sellers: absent('Single attested TEE cloud operator.'),
    },
  },
  {
    slug: 'confidential-ai',
    name: 'Confidential AI',
    family: 'tee',
    chain: 'offchain',
    homepages: ['https://openrouter.ai/provider/confidential-ai'],
    about: 'Hardware-attested TEE confidential inference provider serving open-weight frontier models over OpenRouter.',
    sources: [
      {
        adapterClass: 'market',
        endpoint: 'https://openrouter.ai/provider/confidential-ai',
        probe: 'html',
        evidence: 'HTTP 200 OpenRouter provider page publishing live model list and daily token totals (~54.5B tok/24h).',
        ownTimestamp: true,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      tokens_24h_openrouter: { status: 'observed', adapter: 'market', class: 'observed' },
      volume_usd: absent('No public USD settlement volume endpoint published.'),
      active_sellers: absent('Single TEE cloud operator.'),
    },
  },
  {
    slug: 'libertai',
    name: 'LibertAI',
    family: 'tee',
    chain: 'base',
    homepages: ['https://libertai.io'],
    about: 'Decentralized private AI inference built on Aleph Cloud confidential compute nodes with LTAI token economics on Base.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.libertai.io/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON OpenAI-compatible catalog listing 15 active private inference models.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public USD inference settlement volume endpoint published.'),
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
    },
    token: { symbol: 'LTAI', coingeckoId: 'libertai' },
  },
  {
    slug: 'nanogpt',
    name: 'NanoGPT',
    family: 'router',
    chain: 'multi',
    homepages: ['https://nano-gpt.com'],
    about: 'Pay-per-prompt multi-crypto LLM router supporting 600+ open and frontier models with no subscription or KYC.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.nano-gpt.com/api/v1/models?detailed=true',
        probe: 'json',
        evidence: 'HTTP 200 JSON exposing 605 models with per-1M pricing metadata.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public settlement volume endpoint published.'),
      active_sellers: absent('Single-operator multi-crypto relay gateway.'),
    },
  },
  {
    slug: 'nous',
    name: 'Nous Research',
    family: 'compute',
    chain: 'solana',
    homepages: ['https://nousresearch.com', 'https://portal.nousresearch.com'],
    about: 'Open-weight AI research collective and Psyche decentralized training/inference network on Solana.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://inference-api.nousresearch.com/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON listing 473 models with is_open_weight classification flags.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public inference settlement volume endpoint published.'),
    },
  },
  {
    slug: 'gray',
    name: 'Gray',
    family: 'router',
    chain: 'ethereum',
    homepages: ['https://gray.ai'],
    about: 'Anonymous resale market for AI inference (MegaETH ecosystem) where independent providers compete on price with a 5% buyer fee.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.gray.ai/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON listing 53 models with per-token and per-1M pricing, cache-read rates, and context lengths.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public settlement volume or usage endpoint published yet.'),
      active_sellers: absent('Provider identities are intentionally anonymous on Gray.'),
    },
  },
  {
    slug: 'minirouter',
    name: 'MiniRouter',
    family: 'router',
    chain: 'multi',
    homepages: ['https://minirouter.sh'],
    about: 'No-account multi-model AI gateway exposing 350+ frontier and open-weight models from one prepaid crypto balance.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.minirouter.sh/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON listing 351 models with per-token input/output/cache pricing and context_window metadata.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public settlement volume endpoint published yet.'),
      active_sellers: absent('Single-operator gateway relaying upstream model providers.'),
    },
  },
  {
    slug: 'cyber',
    name: 'Cyber',
    family: 'router',
    chain: 'ethereum',
    homepages: ['https://cyber.co', 'https://models.cyber.co/docs'],
    about: 'Crypto-native AI inference gateway serving DeepSeek, Kimi, and on-chain social/crypto data APIs.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://models.cyber.co/v1/models',
        probe: 'key-required',
        evidence: 'HTTP 401 Unauthorized without an API key; https://cyber.co/ and https://models.cyber.co/docs return HTTP 200.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: unverified('https://models.cyber.co/v1/models requires an API key (HTTP 401).', 'key'),
      volume_usd: absent('No public inference settlement volume endpoint published.'),
      active_sellers: absent('Single-operator inference and crypto-data API gateway.'),
    },
  },
  {
    slug: 'malibu',
    name: 'Malibu',
    family: 'tee',
    chain: 'base',
    teeVerifierUrl: 'https://malibu.tech/verify/',
    cacheSplitDisclosed: true,
    homepages: ['https://malibu.tech', 'https://malibu.tech/verify/'],
    about:
      'Private and uncensored AI router running on Intel TDX with OpenAI/Anthropic-compatible APIs, Base and Solana USDC x402 pay-per-request billing, and a public TEE verification center.',
    links: {
      docs: 'https://malibu.tech/llms.txt',
      dashboard: 'https://malibu.tech/verify/',
    },
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://x402.malibu.tech/v1/models',
        probe: 'json',
        evidence:
          'HTTP 200 JSON {object:"list", data:[{id, context_length, x402:{inputUsdPerMillion, outputUsdPerMillion, networks:[eip155:8453, solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp]}}]}; 43 models with per-1M USD prices and public payTo addresses (Base 0xD3B957200BbD99F0666fe674D136fAA8020BCDD9, Solana F8whoeztqNo3CGyMNx4vy4ooiBZgFYaWrPNQJEGAGxXd).',
        ownTimestamp: false,
        note: 'Full router catalog (63 models) is also served at https://api.malibu.tech/v1/models and live verification metadata at https://malibu.tech/model-health.json.',
      },
      {
        adapterClass: 'market',
        endpoint: 'https://stats.malibu.tech/telemetry/v1.json',
        probe: 'json',
        evidence:
          'HTTP 200 JSON matching inference.watch/telemetry/v1 (window:"24h_utc_completed") with UTC generated_at, cache-separated tokens_in_24h, tokens_out_24h, tokens_cached_24h, requests_24h, x402_pay_to, and intel-tdx attestation verifier URL. Excludes Antseed seller traffic to prevent double-counting.',
        ownTimestamp: true,
        note: 'settled_usd_24h is intentionally null; Base and Solana x402 payTo addresses are public for on-chain settlement verification.',
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog:malibu-x402', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog:malibu-x402', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog:malibu-x402', class: 'observed' },
      tokens_24h: {
        status: 'derived',
        adapter: 'market:malibu-telemetry',
        class: 'derived',
        formula: 'tokens_in_24h + tokens_cached_24h + tokens_out_24h',
      },
      volume_usd: absent(
        'Direct buyer USD spend is intentionally unpublished (settled_usd_24h: null); public Base (0xD3B957200BbD99F0666fe674D136fAA8020BCDD9) and Solana (F8whoeztqNo3CGyMNx4vy4ooiBZgFYaWrPNQJEGAGxXd) x402 payTo addresses are provided for on-chain verification.',
      ),
      active_sellers: absent('Router with unified API endpoints; underlying operator pool counts are not published.'),
    },
  },
  {
    slug: 'architect',
    name: 'Architect Inference',
    family: 'router',
    chain: 'base',
    homepages: ['https://architect.co/inference'],
    about: 'Accountless multi-model inference exchange supporting 700+ models billed over Base USDC x402 and Tempo MPP.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://router.inference.architect.co/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON exposing 740 models with min_input_usd_per_mtok and min_output_usd_per_mtok pricing.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog:architect', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog:architect', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog:architect', class: 'observed' },
      volume_usd: absent('No public settlement volume endpoint published.'),
    },
  },
  {
    slug: 'aihubmix',
    name: 'AIHubMix',
    family: 'router',
    chain: 'multi',
    homepages: ['https://aihubmix.com'],
    about: 'High-coverage Asia/global LLM API router supporting 800+ models with USDT crypto billing.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://aihubmix.com/api/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON listing 820 models with USD/1M input/output pricing.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog:aihubmix', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog:aihubmix', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog:aihubmix', class: 'observed' },
      volume_usd: absent('No public settlement volume endpoint published.'),
      active_sellers: absent('Single-operator USDT-payable LLM hub.'),
    },
  },
  {
    slug: 'obscurify',
    name: 'Obscurify',
    family: 'router',
    chain: 'multi',
    homepages: ['https://obscurify.ai'],
    about: 'Zero-KYC privacy-coin LLM router accepting Monero (XMR), Bitcoin Lightning, ETH, USDC, and USDT via self-hosted BTCPay.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://obscurify.ai/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON listing 543 models with per-token USD prompt/completion pricing.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog:obscurify', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog:obscurify', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog:obscurify', class: 'observed' },
      volume_usd: absent('No public settlement volume endpoint published.'),
      active_sellers: absent('Single-operator privacy-coin AI gateway.'),
    },
  },
  {
    slug: 'chit402',
    name: 'Chit402',
    family: 'router',
    chain: 'base',
    homepages: ['https://chit402.com'],
    about: 'Pay-per-request x402 LLM router on Base and Solana USDC with cost+1% pricing and signed spend receipts.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.chit402.com/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON listing 513 models with cost_plus USDC price_per_million quotes.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog:chit402', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog:chit402', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog:chit402', class: 'observed' },
      volume_usd: absent('No public settlement volume endpoint published.'),
      active_sellers: absent('x402 multi-hub relay gateway.'),
    },
  },
  {
    slug: 'ppq',
    name: 'PayPerQ (PPQ.ai)',
    family: 'router',
    chain: 'multi',
    homepages: ['https://ppq.ai'],
    about: 'No-KYC pay-per-query AI API accepting Bitcoin Lightning and Monero (XMR) across 360+ models.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.ppq.ai/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON exposing 368 models with input_per_1M_tokens and output_per_1M_tokens USD pricing.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog:ppq', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog:ppq', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog:ppq', class: 'observed' },
      volume_usd: absent('No public settlement volume endpoint published.'),
      active_sellers: absent('Single-operator Lightning/XMR gateway.'),
    },
  },
  {
    slug: 'fluence',
    name: 'Fluence Cloud',
    family: 'compute',
    chain: 'ethereum',
    homepages: ['https://fluence.network', 'https://fluence.cloud'],
    about: 'Cloudless DePIN compute and serverless LLM inference network supporting FLT staking, crypto billing, and Base x402 USDC.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.fluence.cloud/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON listing 334 models with USD/1M pricing and zero_data_retention flags.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog:fluence', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog:fluence', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog:fluence', class: 'observed' },
      volume_usd: absent('No public inference USD settlement volume endpoint published.'),
    },
  },
  {
    slug: 'bazaarlink',
    name: 'BazaarLink',
    family: 'router',
    chain: 'xlayer',
    homepages: ['https://bazaarlink.ai'],
    about: 'OKX X Layer (eip155:196) x402 AI inference router supporting gasless USD₮0/USDG micropayments and Bitcoin Lightning.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.bazaarlink.ai/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON listing 150 models with per-token USD prompt/completion pricing and live X Layer x402.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog:bazaarlink', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog:bazaarlink', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog:bazaarlink', class: 'observed' },
      volume_usd: absent('No public settlement volume endpoint published.'),
      active_sellers: absent('Single-operator X Layer x402 router.'),
    },
  },
  {
    slug: 'opencheap',
    name: 'OpenCheap',
    family: 'router',
    chain: 'base',
    homepages: ['https://opencheap.si'],
    about: 'Discounted multi-model AI gateway billed via Base and BNB Chain x402 USDC with zero signup.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://app.opencheap.si/api/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON listing 100 models with promptUsdPerM / completionUsdPerM USD/1M pricing.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog:opencheap', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog:opencheap', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog:opencheap', class: 'observed' },
      volume_usd: absent('No public settlement volume endpoint published.'),
      active_sellers: absent('Single-operator x402 discount gateway.'),
    },
  },
  {
    slug: 'taifoon',
    name: 'Taifoon',
    family: 'router',
    chain: 'base',
    homepages: ['https://www.taifoon.io'],
    about: 'Verifiable Base USDC x402 inference gateway publishing cryptographic weight-identity proofs per model.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://inference.taifoon.dev/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON listing 60 models with taifoon.usd_per_1m pricing and model_identity proofs.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog:taifoon', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog:taifoon', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog:taifoon', class: 'observed' },
      volume_usd: absent('No public settlement volume endpoint published.'),
    },
  },
  {
    slug: 'nullsink',
    name: 'Nullsink',
    family: 'router',
    chain: 'multi',
    homepages: ['https://nullsink.is'],
    about: 'Accountless Monero (XMR) and Bitcoin Lightning prepaid LLM API proxy across 60 frontier and open models.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://nullsink.is/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON listing 60 models with USD/1M input/output pricing.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog:nullsink', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog:nullsink', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog:nullsink', class: 'observed' },
      volume_usd: absent('No public settlement volume endpoint published.'),
      active_sellers: absent('Single-operator privacy-coin relay.'),
    },
  },
  {
    slug: 'unaligned',
    name: 'Unaligned',
    family: 'router',
    chain: 'multi',
    homepages: ['https://unaligned.pw'],
    about: 'No-KYC uncensored LLM API accepting Monero, Bitcoin, LTC, ETH, USDC, and USDT with Tor .onion support.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.unaligned.pw/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON models[] array listing 47 models with USD/1M price.input/output.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog:unaligned', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog:unaligned', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog:unaligned', class: 'observed' },
      volume_usd: absent('No public settlement volume endpoint published.'),
      active_sellers: absent('Single-operator privacy-coin relay.'),
    },
  },
  {
    slug: 'wowz',
    name: 'Wowz Cloud x402',
    family: 'router',
    chain: 'base',
    homepages: ['https://x402.wowz.cloud'],
    about: 'Base Mainnet x402 v2 (exact & upto) LLM relay offering discounted Claude and frontier models per call.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://x402.wowz.cloud/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON listing 28 models with pricing_usdc input/output per 1M tokens.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog:wowz', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog:wowz', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog:wowz', class: 'observed' },
      volume_usd: absent('No public settlement volume endpoint published.'),
      active_sellers: absent('Single-operator x402 gateway.'),
    },
  },
  {
    slug: 'veil',
    name: 'Veil.st',
    family: 'router',
    chain: 'multi',
    homepages: ['https://veil.st'],
    about: 'Zero-log direct Monero (XMR) and no-KYC crypto inference gateway.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://veil.st/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON listing 19 models with input_usd_per_mtok / output_usd_per_mtok pricing.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog:veil', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog:veil', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog:veil', class: 'observed' },
      volume_usd: absent('No public settlement volume endpoint published.'),
      active_sellers: absent('Single-operator Monero relay.'),
    },
  },
  {
    slug: 'adverserial',
    name: 'Adverserial AI',
    family: 'tee',
    chain: 'offchain',
    homepages: ['https://adverserial.ai'],
    about: 'Intel TDX hardware-attested confidential inference serving specialized security models with privacy-coin access.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.adverserial.ai/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON listing 3 Intel TDX models with per-token USD prompt/completion pricing.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog:adverserial', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog:adverserial', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog:adverserial', class: 'observed' },
      volume_usd: absent('No public settlement volume endpoint published.'),
      active_sellers: absent('Single-operator Intel TDX enclave provider.'),
    },
  },
  {
    slug: 'depinas',
    name: 'DePIN.as',
    family: 'compute',
    chain: 'offchain',
    homepages: ['https://depin.as'],
    about: 'Zero-data-retention distributed Apple Silicon MLX inference DePIN.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://depin.as/api/public/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON listing 3 Apple Silicon MLX models with USD/1M token pricing.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog:depinas', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog:depinas', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog:depinas', class: 'observed' },
      volume_usd: absent('No public settlement volume endpoint published.'),
    },
  },
  // ─────────────────────── Landscape Completeness Wave (+13 networks -> 84) ───────────────────────
  {
    slug: 'cocoon',
    name: 'Cocoon (TON)',
    family: 'tee',
    chain: 'ton',
    homepages: ['https://cocoon.org'],
    about: 'Confidential Compute Open Network on TON running encrypted LLM inference inside Intel TDX TEEs for Telegram and developers.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://cocoon.org/',
        probe: 'html',
        evidence: 'HTTP 200 HTML; TON-settled Intel TDX confidential compute network live since Nov 2025, no public keyless /v1/models JSON yet.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: unverified('No unauthenticated JSON model catalog published on cocoon.org yet.', 'not-built'),
      volume_usd: unverified('TON on-chain settlement indexer for Cocoon contracts not built yet.', 'not-built'),
    },
  },
  {
    slug: 'nillion',
    name: 'Nillion (nilAI)',
    family: 'tee',
    chain: 'multi',
    homepages: ['https://nillion.com', 'https://docs.nillion.com'],
    about: 'Blind computation network offering nilAI and nilCC confidential AI inference inside hardware TEEs billed in NIL.',
    token: { symbol: 'NIL', coingeckoId: 'nillion' },
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://docs.nillion.com/',
        probe: 'html',
        evidence: 'HTTP 200 docs; nilAI OpenAI-compatible TEE endpoints require API credentials or self-hosted nilCC deployment.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
      models_count: unverified('nilAI inference endpoint requires authenticated API access.', 'key'),
      volume_usd: absent('No public USD inference settlement counter published.'),
    },
  },
  {
    slug: 'heurist',
    name: 'Heurist',
    family: 'compute',
    chain: 'zksync',
    homepages: ['https://heurist.ai', 'https://mesh.heurist.ai'],
    about: 'Decentralized AI cloud and agent mesh on ZK Stack aggregating community GPU miners with HEU and x402 settlement.',
    token: { symbol: 'HEU', coingeckoId: 'heurist' },
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://mesh.heurist.ai/metadata.json',
        probe: 'json',
        evidence: 'HTTP 200 JSON listing live Heurist Mesh AI agents and tools with ISO-8601 last_updated timestamp.',
        ownTimestamp: true,
      },
    ],
    coverage: {
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
      models_count: { status: 'observed', adapter: 'catalog:heurist', class: 'observed' },
      price_in_per_1m: unverified('Heurist LLM Gateway pricing is not published in mesh metadata.json.', 'not-built'),
      volume_usd: absent('No public settlement volume endpoint published.'),
    },
  },
  {
    slug: 'routstr',
    name: 'Routstr',
    family: 'router',
    chain: 'multi',
    homepages: ['https://routstr.com'],
    about: 'Open-source decentralized LLM router combining Nostr node discovery with anonymous Bitcoin Lightning and Cashu eCash micropayments.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://routstr.com/',
        probe: 'html',
        evidence: 'HTTP 200; decentralized Nostr+Cashu OpenAI-compatible router (api.routstr.com returned 502 on keyless probe).',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: unverified('Public directory api.routstr.com/v1/models returned HTTP 502 on probe.', 'origin-down'),
      volume_usd: absent('Cashu eCash settlements are private by design.'),
    },
  },
  {
    slug: 'nineteen',
    name: 'Nineteen (SN19)',
    family: 'subnet',
    chain: 'bittensor',
    homepages: ['https://nineteen.ai'],
    about: 'High-throughput Bittensor Subnet 19 text and image inference network built by Rayon Labs alongside Chutes.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.nineteen.ai/v1/models',
        probe: 'key-required',
        evidence: 'HTTP 403 Cloudflare/auth gate on keyless GET https://api.nineteen.ai/v1/models.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: unverified('api.nineteen.ai/v1/models is gated behind API key / Cloudflare challenge.', 'key'),
      volume_usd: absent('No public USD inference volume endpoint published.'),
    },
  },
  {
    slug: 'corcel',
    name: 'Corcel',
    family: 'router',
    chain: 'bittensor',
    homepages: ['https://corcel.io'],
    about: 'Developer API gateway and consumer interface routing LLM and image inference across Bittensor subnets.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://corcel.io/',
        probe: 'html',
        evidence: 'HTTP 200; Corcel Bittensor API gateway requires developer API key for inference and model endpoints.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: unverified('Corcel API model endpoints require an API key.', 'key'),
      volume_usd: absent('No public settlement volume endpoint published.'),
    },
  },
  {
    slug: 'secretai',
    name: 'Secret AI',
    family: 'tee',
    chain: 'cosmos',
    homepages: ['https://scrt.network'],
    about: 'Confidential AI inference stack on Secret Network combining NVIDIA Confidential Computing TEEs with encrypted smart-contract settlement.',
    token: { symbol: 'SCRT', coingeckoId: 'secret' },
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://scrt.network/',
        probe: 'html',
        evidence: 'HTTP 200; Secret AI SDK routes encrypted prompts to NVIDIA CC TEE nodes settled via Secret Network.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
      models_count: unverified('Secret AI node catalog is accessed via Secret AI SDK with API key.', 'key'),
      volume_usd: absent('Encrypted confidential contract volume is not publicly disaggregated.'),
    },
  },
  {
    slug: 'marlin',
    name: 'Marlin Oyster',
    family: 'tee',
    chain: 'arbitrum',
    homepages: ['https://www.marlin.org'],
    about: 'Decentralized confidential computing marketplace (Intel TDX / AMD SEV) supporting serverless and CVM AI inference with USDC payments.',
    token: { symbol: 'POND', coingeckoId: 'marlin' },
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://www.marlin.org/',
        probe: 'html',
        evidence: 'HTTP 200; Marlin Oyster runs tenant-deployed TEE CVM/serverless AI containers settled on Arbitrum.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
      models_count: absent('Oyster executes tenant-deployed TEE containers rather than a single hosted LLM catalog.'),
      volume_usd: unverified('Arbitrum Oyster CVM escrow contract indexer not built yet.', 'not-built'),
    },
  },
  {
    slug: 'maple',
    name: 'Maple AI (OpenSecret)',
    family: 'tee',
    chain: 'offchain',
    homepages: ['https://trymaple.ai'],
    about: 'End-to-end encrypted confidential AI platform built on OpenSecret AWS Nitro & confidential GPU enclaves with OpenAI-compatible maple-proxy.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://trymaple.ai/',
        probe: 'key-required',
        evidence: 'OpenSecret TEE inference accessed via authenticated maple-proxy API keys.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: unverified('Maple AI model list is exposed inside authenticated maple-proxy sessions.', 'key'),
      volume_usd: absent('No public settlement volume endpoint published.'),
    },
  },
  {
    slug: 'router402',
    name: 'Router402',
    family: 'router',
    chain: 'base',
    homepages: ['https://router402.xyz'],
    about: 'Base Flashblocks x402 streaming USDC micropayment router for OpenRouter-compatible multi-model LLM inference.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://router402.xyz/',
        probe: 'html',
        evidence: 'HTTP 200; Base x402 streaming AI router (keyless /v1/models JSON endpoint not exposed yet).',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: unverified('No keyless JSON /v1/models endpoint discovered on router402.xyz yet.', 'not-built'),
      volume_usd: absent('No public settlement volume endpoint published.'),
    },
  },
  {
    slug: 'airouter',
    name: 'AI-Router',
    family: 'router',
    chain: 'base',
    homepages: ['https://ai-router.dev'],
    about: 'Multi-model OpenAI-compatible AI gateway supporting x402 Base Mainnet micropayments and API-key routing.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.ai-router.dev/v1/models',
        probe: 'key-required',
        evidence: 'HTTP 401 API_KEY_REQUIRED on keyless GET https://api.ai-router.dev/v1/models.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: unverified('https://api.ai-router.dev/v1/models returns HTTP 401 without an API key.', 'key'),
      volume_usd: absent('No public settlement volume endpoint published.'),
    },
  },
  {
    slug: 'crynux',
    name: 'Crynux',
    family: 'compute',
    chain: 'multi',
    homepages: ['https://crynux.io'],
    about: 'Edge GPU DePIN network serving OpenAI-compatible LLM and image inference verified via vssML consensus.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://crynux.io/',
        probe: 'html',
        evidence: 'HTTP 200; Crynux Application Service exposes OpenAI-compatible APIs backed by consumer GPU nodes.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: unverified('Crynux AS API endpoints require a project API key.', 'key'),
      volume_usd: absent('No public settlement volume endpoint published.'),
    },
  },
  {
    slug: 'dria',
    name: 'Dria',
    family: 'compute',
    chain: 'multi',
    homepages: ['https://dria.co'],
    about: 'Decentralized edge compute and synthetic data inference network coordinating community hardware nodes.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://dria.co/',
        probe: 'html',
        evidence: 'Dria decentralized inference network (public keyless /v1/models endpoint not exposed).',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: unverified('No keyless JSON model catalog published by Dria.', 'not-built'),
      volume_usd: absent('No public settlement volume endpoint published.'),
    },
  },

  // ═══════════════════ Wave 3: Verified Base USDC x402 & Tempo MPP Gateways ═══════════════════
  {
    slug: 'halfoff',
    name: 'HalfOff',
    family: 'router',
    chain: 'base',
    settlementVerification: 'onchain',
    homepages: ['https://halfoff.dev'],
    about: 'Discount OpenAI and Anthropic (/v1/messages) x402 v2 gateway on Base USDC priced at 50% off frontier list rates (shared treasury with LovelyRouter).',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://halfoff.dev/x402/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 90 models with USD/1M pricing.{input,output}; Base USDC EIP-3009 x402 payTo 0xb79FCb4bEe516bD16c2D25954EfDE68Ea94598fD.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public aggregate volume endpoint published.'),
    },
  },
  {
    slug: 'lovelyrouter',
    name: 'LovelyRouter',
    family: 'router',
    chain: 'base',
    settlementVerification: 'onchain',
    homepages: ['https://lovelyrouter.com'],
    about: 'ERC-8004 registered Base USDC x402 v2 multi-model router and hosted remote MCP server supporting OpenAI and Anthropic dialects.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://lovelyrouter.com/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 104 models with USD/1M pricing.{input,output}; Base USDC EIP-3009 x402 payTo 0xb79FCb4bEe516bD16c2D25954EfDE68Ea94598fD (shared treasury with HalfOff).',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public aggregate volume endpoint published.'),
    },
  },
  {
    slug: 'gondola',
    name: 'Gondola AI',
    family: 'router',
    chain: 'base',
    settlementVerification: 'onchain',
    homepages: ['https://gondola-ai.com'],
    about: 'Zero-account Base USDC x402 v2 gateway routing OpenAI and Anthropic (/v1/messages) traffic over Venice private supply with reusable credit banking.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.gondola-ai.com/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 483 models (146 text chat) with pricing.{input_usd_per_mtok,output_usd_per_mtok}, cache_verified & ttfb_ms_p50_7d; Base USDC x402 payTo 0x8180A3CB090815D50dE7D786fA98f4a908E70cD0.',
        ownTimestamp: true,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public aggregate volume endpoint published.'),
    },
  },
  {
    slug: 'onchainrouter',
    name: 'OnchainRouter',
    family: 'router',
    chain: 'base',
    settlementVerification: 'onchain',
    homepages: ['https://onchainrouter.dev'],
    about: 'Base USDC x402 v2 router serving 100+ frontier and open models over both OpenAI /v1/chat/completions and Anthropic /v1/messages.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://onchainrouter.dev/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 103 models (100 priced text) with pricing.{input_per_million_tokens,output_per_million_tokens}; Base USDC EIP-3009 x402 payTo 0xA7660dea6AadCc87CbB5e79ccd262d391e61dE5d.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public aggregate volume endpoint published.'),
    },
  },
  {
    slug: 'offrouter',
    name: 'OffRouter',
    family: 'tee',
    chain: 'base',
    settlementVerification: 'onchain',
    homepages: ['https://offrouter.org'],
    about: 'Confidential Intel TDX and NVIDIA CC TEE inference router over Base, Arc, and Robinhood Chain x402 v2 USDC with unused-budget refunds.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://offrouter.org/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 24 models (19 sealed TEE) with input_usdc_per_mtok/output_usdc_per_mtok; Base USDC EIP-3009 x402 payTo 0x83729882916358BA0136999eD05F64F63E7CE0bb.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public aggregate volume endpoint published.'),
    },
  },
  {
    slug: 'paxiom',
    name: 'Paxiom',
    family: 'tee',
    chain: 'base',
    settlementVerification: 'onchain',
    homepages: ['https://paxiom.org'],
    about: 'AMD SEV-SNP hardware-attested confidential inference router settled per call over Base USDC x402 v2.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.paxiom.org/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 9 AMD SEV-SNP TEE models with per-token USD pricing.{prompt,completion}; Base USDC EIP-3009 x402 payTo 0x35A9dd3fAe03ae16DD93A67d185569Ec0aA3E6c3.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public aggregate volume endpoint published.'),
    },
  },
  {
    slug: 'openalmond',
    name: 'OpenAlmond',
    family: 'tee',
    chain: 'base',
    settlementVerification: 'onchain',
    homepages: ['https://openalmond.org'],
    about: 'Multi-chain x402 v2 router supporting native EIP-3009 upto metered settlement, Anthropic /v1/messages, and TEE-tagged Chutes open models.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://app.openalmond.org/x402/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 16 models (9 -TEE) with pricing.{input_usd_per_1m,output_usd_per_1m}; Base USDC EIP-3009 upto/exact payTo 0xC3Bd6A181ddbA0499034Bb2Dc40FE7B2ee34d19A.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public aggregate volume endpoint published.'),
    },
  },
  {
    slug: 'telnyx-x402',
    name: 'Telnyx x402',
    family: 'router',
    chain: 'base',
    settlementVerification: 'onchain',
    homepages: ['https://x402.telnyx.com', 'https://telnyx.com'],
    about: 'Telnyx public zero-margin LLM inference gateway payable directly via Base USDC x402 v2 and Tempo MPP.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://x402.telnyx.com/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 18 models (16 chat) with pricing.rates.{input,output}; Base USDC EIP-3009 x402 payTo 0x19a78B27a28eD93C3c914878bde7f2f843AfAEa8.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public aggregate volume endpoint published.'),
    },
  },
  {
    slug: 'agentrxi',
    name: 'AgentRXI',
    family: 'router',
    chain: 'base',
    settlementVerification: 'onchain',
    homepages: ['https://agentrxi.com'],
    about: 'Multi-chain (Base, Polygon, Arbitrum, World) x402 v2 open-weight inference router with transparent per-1M USD token rates.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://agentrxi.com/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 23 models (18 chat) with pricing.{per_million_input_tokens_usd,per_million_output_tokens_usd}; Base USDC EIP-3009 x402 payTo 0xD2bc1DaA83F64729BfB3f825e690F3fce13e1AA2.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public aggregate volume endpoint published.'),
    },
  },
  {
    slug: 'spaceresearch',
    name: 'SpaceResearch',
    family: 'router',
    chain: 'base',
    settlementVerification: 'onchain',
    homepages: ['https://spaceresearch.ai'],
    about: 'Low-floor ($0.0003 min) Base USDC x402 v2 multi-model inference and hallucination-checking router.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://spaceresearch.ai/api/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 23 models (13 chat) with pricing.{input_per_1m_usd,output_per_1m_usd}; Base USDC EIP-3009 x402 payTo 0x684f63Ae0783d5E60E73C1bAd38a6997b98cB3Eb.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public aggregate volume endpoint published.'),
    },
  },
  {
    slug: 'synap402',
    name: 'Synap402',
    family: 'router',
    chain: 'base',
    settlementVerification: 'onchain',
    homepages: ['https://synap402.com'],
    about: 'Dual-chain Base and Solana USDC x402 v2 brokered inference router built for coding agents and automated tooling.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://synap402.com/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 19 models (16 chat) with pricing.{prompt_per_million,completion_per_million}; Base USDC EIP-3009 x402 payTo 0x1f291B5B41B6E5ffbDc4f2ad8b5F45811438184a.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public aggregate volume endpoint published.'),
    },
  },
  {
    slug: 'payperwork',
    name: 'PayPerWork',
    family: 'router',
    chain: 'base',
    settlementVerification: 'onchain',
    homepages: ['https://payperwork.app'],
    about: 'Pay-per-call Base USDC x402 v2 frontier LLM router publishing upstream base rates plus its explicit 1.4x markup.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://payperwork.app/ai/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 9 models with provider_usd_per_million_tokens * 1.4 markup; Base USDC EIP-3009 x402 payTo 0x707117d13DFBa0F091e909582021Ab2A5465Be3A.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public aggregate volume endpoint published.'),
    },
  },
  {
    slug: 'meowhale',
    name: 'MEOWHALE',
    family: 'router',
    chain: 'base',
    settlementVerification: 'onchain',
    homepages: ['https://x402.meowhale.com'],
    about: 'Discounted Base USDC x402 v2 LLM router quoting OpenAI and frontier models at 0.11x–0.35x official list prices.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://x402.meowhale.com/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 18 models with x402.{input_per_1m_usd,output_per_1m_usd}; Base USDC EIP-3009 x402 payTo 0x1348a7245b9977E2FB5C6497c028De2912A99f10.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public aggregate volume endpoint published.'),
    },
  },
  {
    slug: 'mapleai-shop',
    name: 'MapleAI Shop',
    family: 'router',
    chain: 'base',
    settlementVerification: 'onchain',
    homepages: ['https://base.mapleai.shop'],
    about: 'Multi-chain (Base, Polygon, Solana, Tempo MPP) x402 v2 inference router distinct from OpenSecret Maple TEE.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://base.mapleai.shop/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 31 models with pricing.{input,output} USD/1M; Base USDC EIP-3009 x402 payTo 0x63db6eaf635a31bbc6714fe37bdc85243864f611.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public aggregate volume endpoint published.'),
    },
  },

  // ═══════════════════ Wave 3: Bittensor Subnets, TEE, DePIN, Monero/USDT & MPP ═══════════════════
  {
    slug: 'kubetee',
    name: 'KubeTEE (SN90)',
    family: 'tee',
    chain: 'bittensor',
    settlementVerification: 'onchain',
    homepages: ['https://kubetee.ai', 'https://llm.kubetee.ai'],
    about: 'Bittensor Subnet 90 serving hardware-attested TEE chat, decision, embedding, image, and video models.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://llm.kubetee.ai/gamma/pricing.json',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 16 TEE models with usd_per_token[] chat/cache/image/video pricing; Finney L1 SN90 stake & emissions tracked via subnet.ts.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      staked_usd: { status: 'derived', adapter: 'subnet', class: 'derived', formula: 'staked_tao * price_usd(TAO)' },
      emissions: { status: 'observed', adapter: 'subnet', class: 'observed' },
      active_sellers: { status: 'observed', adapter: 'subnet', class: 'observed' },
      volume_usd: absent('No public USD inference spend endpoint published.'),
    },
    token: { symbol: 'SN90' },
  },
  {
    slug: 'reax',
    name: 'REAX / Decision Models (SN92)',
    family: 'subnet',
    chain: 'bittensor',
    settlementVerification: 'onchain',
    homepages: ['https://decisionmodels.io'],
    about: 'Bittensor Subnet 92 serving fast typed-decision and EU hardware-TEE inference models with free output tokens.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.decisionmodels.io/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 9 models (incl. 2 EU TEE) with USD per-1M input pricing and free output; Finney L1 SN92 stake & emissions tracked via subnet.ts.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      staked_usd: { status: 'derived', adapter: 'subnet', class: 'derived', formula: 'staked_tao * price_usd(TAO)' },
      emissions: { status: 'observed', adapter: 'subnet', class: 'observed' },
      active_sellers: { status: 'observed', adapter: 'subnet', class: 'observed' },
      volume_usd: absent('No public USD inference spend endpoint published.'),
    },
    token: { symbol: 'SN92' },
  },
  {
    slug: 'verathos',
    name: 'Verathos (SN96)',
    family: 'subnet',
    chain: 'bittensor',
    settlementVerification: 'onchain',
    homepages: ['https://verathos.ai'],
    about: 'Bittensor Subnet 96 publishing live per-1M USD prices, P50/P95 latency telemetry, and verifiable weight revisions.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.verathos.ai/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 4 operational models with price.{usd_per_million_input_tokens,usd_per_million_output_tokens} and live p50/p95 latency; Finney L1 SN96 tracked via subnet.ts.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      staked_usd: { status: 'derived', adapter: 'subnet', class: 'derived', formula: 'staked_tao * price_usd(TAO)' },
      emissions: { status: 'observed', adapter: 'subnet', class: 'observed' },
      active_sellers: { status: 'observed', adapter: 'subnet', class: 'observed' },
      volume_usd: absent('No public USD inference spend endpoint published.'),
    },
    token: { symbol: 'SN96' },
  },
  {
    slug: 'kitani',
    name: 'Kitani (SN132)',
    family: 'subnet',
    chain: 'bittensor',
    settlementVerification: 'onchain',
    homepages: ['https://kitani.ai'],
    about: 'Bittensor Subnet 132 serving uncensored open-weight LLMs with zero-data-retention routing policies.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.kitani.ai/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 10 uncensored open models with suggested_input_price_per_million/suggested_output_price_per_million and provider arrays; Finney L1 SN132 tracked via subnet.ts.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      staked_usd: { status: 'derived', adapter: 'subnet', class: 'derived', formula: 'staked_tao * price_usd(TAO)' },
      emissions: { status: 'observed', adapter: 'subnet', class: 'observed' },
      active_sellers: { status: 'observed', adapter: 'subnet', class: 'observed' },
      volume_usd: absent('No public USD inference spend endpoint published.'),
    },
    token: { symbol: 'SN132' },
  },
  {
    slug: 'actual',
    name: 'Actual (SN95)',
    family: 'subnet',
    chain: 'bittensor',
    settlementVerification: 'onchain',
    homepages: ['https://actual.inc'],
    about: 'Bittensor Subnet 95 coordinating heterogeneous local and confidential relay LLM inference.',
    sources: [
      {
        adapterClass: 'subnet',
        endpoint: 'https://entrypoint-finney.opentensor.ai:443',
        probe: 'json',
        evidence: 'Finney L1 SN95 stake, emissions & registered UIDs tracked directly; https://api.actual.inc/v1/models requires API key (HTTP 401).',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: unverified('https://api.actual.inc/v1/models returns HTTP 401 without an API key.', 'key'),
      staked_usd: { status: 'derived', adapter: 'subnet', class: 'derived', formula: 'staked_tao * price_usd(TAO)' },
      emissions: { status: 'observed', adapter: 'subnet', class: 'observed' },
      active_sellers: { status: 'observed', adapter: 'subnet', class: 'observed' },
      volume_usd: absent('No public USD inference spend endpoint published.'),
    },
    token: { symbol: 'SN95' },
  },
  {
    slug: 'privatemode',
    name: 'Privatemode.ai (Edgeless)',
    family: 'tee',
    chain: 'offchain',
    homepages: ['https://privatemode.ai', 'https://edgeless.systems'],
    about: 'End-to-end encrypted confidential AI cloud in Germany running OpenAI and Anthropic workloads inside AMD SEV-SNP, Intel TDX, and NVIDIA CC TEEs via Contrast.',
    teeVerifierUrl: 'https://cdn.confidential.cloud/privatemode/v2/manifest.json',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://cdn.confidential.cloud/privatemode/v2/manifest.json',
        probe: 'json',
        evidence: 'HTTP 200 JSON Contrast attestation manifest listing hardware-attested SNP/TDX workload policies; api.privatemode.ai/v1/models requires API key (HTTP 401).',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: unverified('Live per-model pricing requires an authenticated Privatemode API key.', 'key'),
      volume_usd: absent('No public usage volume endpoint published.'),
    },
  },
  {
    slug: 'wokey',
    name: 'Wokey AI',
    family: 'tee',
    chain: 'multi',
    homepages: ['https://wokey.ai'],
    about: 'Multi-chain USDT/USDC AI router running AWS Nitro Enclave TEE passthrough with Ed25519 per-response proofs.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://wokey.ai/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 66 models with USD per-token pricing.{prompt,completion,input_cache_read}; accepts Base/ETH/BSC USDT & USDC.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public aggregate volume endpoint published.'),
    },
  },
  {
    slug: 'opengradient',
    name: 'OpenGradient',
    family: 'tee',
    chain: 'base',
    homepages: ['https://opengradient.ai'],
    about: 'Verifiable decentralized AI compute network supporting TEE, zkML, and Base x402 model hub inference.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.opengradient.ai/api/v0/models/count',
        probe: 'json',
        evidence: 'HTTP 200 JSON publishing live hosted model count (4,662 models across LLMs, Risk, DeFi, and Multimodal) alongside OpenAPI inference endpoints.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public aggregate USD volume endpoint published.'),
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
    },
    token: { symbol: 'OPG', coingeckoId: 'opengradient' },
  },
  {
    slug: 'flux',
    name: 'Flux (RunOnFlux)',
    family: 'compute',
    chain: 'multi',
    homepages: ['https://runonflux.io', 'https://llm.runonflux.com'],
    about: 'Decentralized DePIN compute network operating thousands of Cumulus, Nimbus, and Stratus nodes backing FluxLLM OpenAI-compatible inference.',
    sources: [
      {
        adapterClass: 'market',
        endpoint: 'https://stats.runonflux.io/fluxinfo?projection=tier',
        probe: 'json',
        evidence: 'HTTP 200 JSON listing 6,850+ active Flux DePIN compute nodes across Cumulus, Nimbus, and Stratus tiers.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      active_sellers: { status: 'observed', adapter: 'market', class: 'observed' },
      models_count: unverified('llm.runonflux.com/v1/models requires bearer authorization header.', 'key'),
      volume_usd: absent('No public LLM inference USD volume published.'),
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
    },
    token: { symbol: 'FLUX', coingeckoId: 'zelcash' },
  },
  {
    slug: 'salad',
    name: 'SaladCloud AI Gateway',
    family: 'compute',
    chain: 'offchain',
    homepages: ['https://salad.com', 'https://ai.salad.cloud'],
    about: 'Distributed consumer GPU cloud exposing an OpenAI-compatible serverless open-weight inference gateway.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://ai.salad.cloud/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON listing open-weight models served on SaladCloud consumer GPU workers.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: unverified('Per-token USD rates are published in docs rather than /v1/models JSON.', 'not-built'),
      volume_usd: absent('No public aggregate volume endpoint published.'),
    },
  },
  {
    slug: 'aihorde',
    name: 'AI Horde',
    family: 'compute',
    chain: 'offchain',
    homepages: ['https://aihorde.net'],
    about: 'Volunteer-powered crowdsourced distributed inference network running open-weight LLMs and image models across community GPUs.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://aihorde.net/api/v2/status/models?type=text',
        probe: 'json',
        evidence: 'HTTP 200 JSON root array publishing active text models and live volunteer worker counts.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      active_sellers: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: absent('Volunteer kudos-prioritized network; free rather than USD-priced.'),
      volume_usd: absent('Free volunteer network without USD settlement.'),
    },
  },
  {
    slug: 'virtuals-compute',
    name: 'Virtuals Compute',
    family: 'router',
    chain: 'base',
    homepages: ['https://app.virtuals.io', 'https://compute.virtuals.io'],
    about: 'Virtuals EconomyOS agent compute gateway on Base exposing 160+ frontier and open models with transparent USD/1M pricing.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://compute.virtuals.io/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 163 models with pricing.{input,output,cacheInput} USD/1M.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public compute USD volume endpoint published.'),
    },
  },
  {
    slug: 'based-ai',
    name: 'Based AI',
    family: 'router',
    chain: 'base',
    homepages: ['https://ai.based.one'],
    about: 'Base USDC credit-funded multi-model AI gateway publishing native USDC per-1M token pricing across 110+ models.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://ai.based.one/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 114 models with pricing.{inputPerMillionTokens,outputPerMillionTokens,currency:"USDC"}.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public aggregate volume endpoint published.'),
    },
  },
  {
    slug: 'boundless-mpp',
    name: 'Boundless Inference (MPP)',
    family: 'router',
    chain: 'multi',
    settlementVerification: 'onchain',
    homepages: ['https://inference.boundless.network'],
    about: 'Keyless pay-per-call LLM inference gateway native to Tempo Machine Payments Protocol (MPP).',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.inference.boundless.network/mpp/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 27 models with USD/1M pricing.{input,output,cached_input}; Tempo MPP HTTP 402 session settlement.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public aggregate volume endpoint published.'),
    },
  },
  {
    slug: 'orthogonal-baseten',
    name: 'Orthogonal (Baseten MPP)',
    family: 'router',
    chain: 'multi',
    settlementVerification: 'onchain',
    homepages: ['https://mpp.orthogonal.com'],
    about: 'Keyless Tempo MPP pay-per-call gateway proxying Baseten serverless GPU models with transparent per-token USD rates.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://mpp.orthogonal.com/baseten/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 26 models with USD per-token pricing.{prompt,completion}; Tempo MPP HTTP 402 settlement.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public aggregate volume endpoint published.'),
    },
  },
  {
    slug: 'openuncensored',
    name: 'OpenUncensored',
    family: 'router',
    chain: 'multi',
    homepages: ['https://openuncensored.com'],
    about: 'No-KYC Monero, Bitcoin, Solana, and Base crypto-funded gateway serving 70+ uncensored and abliterated open-weight models.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.openuncensored.com/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 71 models with per-token USD pricing.{prompt,completion} and provider arrays.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public aggregate volume endpoint published.'),
    },
  },
  {
    slug: 'anonrouter',
    name: 'AnonRouter',
    family: 'router',
    chain: 'multi',
    homepages: ['https://anonrouter.cc'],
    about: 'Anonymous no-KYC multi-model LLM router funded with Monero (XMR), Bitcoin, and Lightning.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://anonrouter.cc/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 60 models with per-token USD pricing.{prompt,completion,input_cache_read}.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public aggregate volume endpoint published.'),
    },
  },
  {
    slug: 'ozeye',
    name: 'Ozeye',
    family: 'router',
    chain: 'multi',
    homepages: ['https://ozeye.ai'],
    about: 'EU account-number-only zero-retention AI gateway funded privately with Monero (XMR).',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://ozeye.ai/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 41 models with context_window metadata (per-1M USD prices omitted from /v1/models).',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: unverified('Ozeye omits per-1M USD pricing from /v1/models.', 'not-built'),
      volume_usd: absent('No public aggregate volume endpoint published.'),
    },
  },
  {
    slug: 'atlascloud',
    name: 'Atlas Cloud',
    family: 'compute',
    chain: 'multi',
    homepages: ['https://www.atlascloud.ai'],
    about: 'Singapore/APAC serverless GPU inference cloud accepting direct cryptocurrency payments alongside fiat, publishing live TPS and latency telemetry.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.atlascloud.ai/api/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 635 total models (74 Text LLMs) with actual USD/1M pricing, avgTotalTPS, and avgLatency.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public aggregate volume endpoint published.'),
    },
  },
  {
    slug: 'apimodels',
    name: 'ApiModels',
    family: 'router',
    chain: 'multi',
    homepages: ['https://apimodels.app'],
    about: 'USDT-payable multi-model LLM and creator MCP router exposing transparent USD per-1M token pricing.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.apimodels.app/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 239 models (70 priced text LLMs) with USD per_1m_tokens tiers.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('No public aggregate volume endpoint published.'),
    },
  },
  {
    slug: 'model-sale',
    name: 'Model.sale',
    family: 'router',
    chain: 'ton',
    homepages: ['https://model.sale'],
    about: 'Telegram Stars, TON, USDT, and BTC funded AI API router publishing live model availability and latency telemetry.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.model.sale/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON listing 45 live models; /v1/catalog publishes single blended rates rather than separate in/out USD/1M.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: unverified('Catalog publishes a single blended rate rather than split input/output per-1M rates.', 'upstream-missing'),
      volume_usd: absent('No public aggregate volume endpoint published.'),
    },
  },
  {
    slug: 'asi-one',
    name: 'ASI:One / ASI:Cloud (Fetch & CUDOS)',
    family: 'standalone',
    chain: 'cosmos',
    homepages: ['https://asi1.ai', 'https://asicloud.cudos.org'],
    about: 'Artificial Superintelligence Alliance OpenAI-compatible inference API (Fetch.ai ASI:One) paired with CUDOS serverless GPU compute.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.asi1.ai/v1/models',
        probe: 'key-required',
        evidence: 'HTTP 401 on keyless GET https://api.asi1.ai/v1/models; OpenAPI spec live at https://api.asi1.ai/openapi.json.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: unverified('api.asi1.ai/v1/models and inference.asicloud.cudos.org/v1/models require API keys.', 'key'),
      volume_usd: absent('No public aggregate USD volume endpoint published.'),
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
    },
    token: { symbol: 'FET', coingeckoId: 'fetch-ai' },
  },
  {
    slug: 'flock',
    name: 'FLock.io',
    family: 'standalone',
    chain: 'base',
    homepages: ['https://flock.io'],
    about: 'Decentralized AI training and OpenAI-compatible inference gateway on Base.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.flock.io/v1/models',
        probe: 'key-required',
        evidence: 'HTTP 401 on keyless GET https://api.flock.io/v1/models; live OpenAPI at https://api.flock.io/openapi.json.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: unverified('https://api.flock.io/v1/models requires an API key.', 'key'),
      volume_usd: absent('No public aggregate USD volume endpoint published.'),
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
    },
    token: { symbol: 'FLOCK', coingeckoId: 'flock-2' },
  },
  {
    slug: 'netmind',
    name: 'NetMind.ai',
    family: 'compute',
    chain: 'ethereum',
    homepages: ['https://netmind.ai'],
    about: 'Decentralized GPU compute network and OpenAI-compatible Smart Router serving 100+ LLMs and multimodal models.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.netmind.ai/inference-api/openai/v1/models',
        probe: 'key-required',
        evidence: 'HTTP 401 on keyless GET https://api.netmind.ai/inference-api/openai/v1/models.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: unverified('api.netmind.ai/inference-api/openai/v1/models requires an API key.', 'key'),
      volume_usd: absent('No public aggregate USD volume endpoint published.'),
      mcap: { status: 'observed', adapter: 'token', class: 'observed' },
    },
    token: { symbol: 'NMT', coingeckoId: 'netmind-token' },
  },

  // ═══════════════════ Wave 3: Global Web2 Serverless & Aggregator Benchmarks (`web2Benchmark: true`) ═══════════════════
  {
    slug: 'openrouter',
    name: 'OpenRouter (Web2 benchmark)',
    family: 'router',
    chain: 'offchain',
    web2Benchmark: true,
    homepages: ['https://openrouter.ai'],
    about: 'Centralized multi-provider LLM aggregator (accepts Base USDC web checkout) tracked strictly as a global price benchmark.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://openrouter.ai/api/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 491 models (461 priced USD/token); negative -1 sentinel auto-router entries excluded.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('Excluded from decentralized totals (Web2 benchmark).'),
    },
  },
  {
    slug: 'huggingface',
    name: 'HuggingFace Router (Web2 benchmark)',
    family: 'router',
    chain: 'offchain',
    web2Benchmark: true,
    homepages: ['https://huggingface.co/docs/inference-providers'],
    about: 'Zero-markup HuggingFace Inference Providers router spanning 55 upstream providers, tracked strictly as a Web2 benchmark.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://router.huggingface.co/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 107 models with per-provider live USD/1M pricing across 55 providers.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('Excluded from decentralized totals (Web2 benchmark).'),
    },
  },
  {
    slug: 'deepinfra',
    name: 'DeepInfra (Web2 benchmark)',
    family: 'compute',
    chain: 'offchain',
    web2Benchmark: true,
    homepages: ['https://deepinfra.com'],
    about: 'Serverless open-weight GPU cloud tracked strictly as a global Web2 price benchmark.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.deepinfra.com/v1/openai/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 165 models with metadata.pricing.{input_tokens,output_tokens} USD/1M.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('Excluded from decentralized totals (Web2 benchmark).'),
    },
  },
  {
    slug: 'novita',
    name: 'Novita AI (Web2 benchmark)',
    family: 'compute',
    chain: 'offchain',
    web2Benchmark: true,
    homepages: ['https://novita.ai'],
    about: 'Singapore/APAC serverless open-weight GPU inference cloud tracked strictly as a Web2 benchmark.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.novita.ai/v3/openai/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 34 models with pricing.{prompt,completion}.price_per_m_decimal USD/1M.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('Excluded from decentralized totals (Web2 benchmark).'),
    },
  },
  {
    slug: 'featherless',
    name: 'Featherless AI (Web2 benchmark)',
    family: 'compute',
    chain: 'offchain',
    web2Benchmark: true,
    homepages: ['https://featherless.ai'],
    about: 'Serverless open-weight HuggingFace model host tracked strictly as a Web2 benchmark.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.featherless.ai/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 50 models/page with USD/1M pricing.{input,output}.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('Excluded from decentralized totals (Web2 benchmark).'),
    },
  },
  {
    slug: 'sambanova',
    name: 'SambaNova (Web2 benchmark)',
    family: 'compute',
    chain: 'offchain',
    web2Benchmark: true,
    homepages: ['https://sambanova.ai'],
    about: 'Custom RDU silicon serverless inference cloud tracked strictly as a Web2 hardware benchmark.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.sambanova.ai/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 4 RDU serverless models with per-token USD pricing.{prompt,completion}.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('Excluded from decentralized totals (Web2 benchmark).'),
    },
  },
  {
    slug: 'friendli',
    name: 'FriendliAI (Web2 benchmark)',
    family: 'compute',
    chain: 'offchain',
    web2Benchmark: true,
    homepages: ['https://friendli.ai'],
    about: 'South Korean/US high-throughput serverless inference engine tracked strictly as a Web2 benchmark.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.friendli.ai/serverless/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 4 serverless models with per-token USD pricing.{prompt,completion}.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('Excluded from decentralized totals (Web2 benchmark).'),
    },
  },
  {
    slug: 'ovhcloud',
    name: 'OVHcloud AI (Web2 benchmark)',
    family: 'compute',
    chain: 'offchain',
    web2Benchmark: true,
    homepages: ['https://www.ovhcloud.com'],
    about: 'French/EU GDPR-sovereign serverless GPU endpoints tracked strictly as a Web2 benchmark.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 33 EU sovereign models with USD per-token pricing.{prompt,completion}.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('Excluded from decentralized totals (Web2 benchmark).'),
    },
  },
  {
    slug: 'requesty',
    name: 'Requesty (Web2 benchmark)',
    family: 'router',
    chain: 'offchain',
    web2Benchmark: true,
    homepages: ['https://www.requesty.ai'],
    about: 'Centralized multi-model LLM gateway (840+ models) tracked strictly as a Web2 price benchmark.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://router.requesty.ai/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 843 chat models with per-token USD input_price/output_price.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('Excluded from decentralized totals (Web2 benchmark).'),
    },
  },
  {
    slug: 'zenmux',
    name: 'ZenMux (Web2 benchmark)',
    family: 'router',
    chain: 'offchain',
    web2Benchmark: true,
    homepages: ['https://zenmux.ai'],
    about: 'Singapore/Asia multi-model LLM gateway tracked strictly as a Web2 price benchmark.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://zenmux.ai/api/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 230 models (163 USD/1M chat) with pricings.{prompt,completion}.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('Excluded from decentralized totals (Web2 benchmark).'),
    },
  },
  {
    slug: 'publicai',
    name: 'PublicAI / Swiss Apertus (Web2 benchmark)',
    family: 'compute',
    chain: 'offchain',
    web2Benchmark: true,
    homepages: ['https://publicai.co'],
    about: 'Nonprofit public-good sovereign LLM gateway serving Swiss AI Apertus and regional public models (Web2 benchmark).',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.publicai.co/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 10 public open models with USD/1M pricing.{input,output}.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('Excluded from decentralized totals (Web2 benchmark).'),
    },
  },
  {
    slug: 'synthetic',
    name: 'Synthetic (Web2 benchmark)',
    family: 'compute',
    chain: 'offchain',
    web2Benchmark: true,
    homepages: ['https://synthetic.new'],
    about: 'Privacy-focused zero-retention open-weight serverless cloud tracked strictly as a Web2 benchmark.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.synthetic.new/openai/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 14 open-weight models with USD per-token pricing.{prompt,completion}.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('Excluded from decentralized totals (Web2 benchmark).'),
    },
  },
  {
    slug: 'avian',
    name: 'Avian (Web2 benchmark)',
    family: 'compute',
    chain: 'offchain',
    web2Benchmark: true,
    homepages: ['https://avian.io'],
    about: 'Serverless open-weight GPU inference cloud tracked strictly as a Web2 benchmark.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.avian.io/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 19 models with USD/1M pricing.{input_per_million,output_per_million}.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('Excluded from decentralized totals (Web2 benchmark).'),
    },
  },
  {
    slug: 'inception',
    name: 'Inception Labs (Web2 benchmark)',
    family: 'standalone',
    chain: 'offchain',
    web2Benchmark: true,
    homepages: ['https://www.inceptionlabs.ai'],
    about: 'Diffusion-LLM lab serving Mercury models via OpenAI-compatible API, tracked strictly as a Web2 benchmark.',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.inceptionlabs.ai/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 4 Mercury diffusion-LLM models with USD per-token pricing.{prompt,completion}.',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('Excluded from decentralized totals (Web2 benchmark).'),
    },
  },
  {
    slug: 'eurouter',
    name: 'EUrouter (Web2 benchmark)',
    family: 'router',
    chain: 'offchain',
    web2Benchmark: true,
    homepages: ['https://eurouter.ai'],
    about: 'Dutch EU-sovereign multi-host router (21 European hosts, zero logging) tracked strictly as a Web2 benchmark (USD models only).',
    sources: [
      {
        adapterClass: 'catalog',
        endpoint: 'https://api.eurouter.ai/v1/models',
        probe: 'json',
        evidence: 'HTTP 200 JSON, 178 models (110 USD-denominated extracted; 68 EUR entries excluded to preserve currency integrity).',
        ownTimestamp: false,
      },
    ],
    coverage: {
      models_count: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_in_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      price_out_per_1m: { status: 'observed', adapter: 'catalog', class: 'observed' },
      volume_usd: absent('Excluded from decentralized totals (Web2 benchmark).'),
    },
  },
];

/** Which metrics belong to the canonical L1 comparison, in fixed order (plan §6). */
export const CORE_METRICS: Metric[] = [
  'volume_usd',
  'tokens_total',
  'requests_count',
  'active_sellers',
  'active_buyers',
  'savings_pct_median',
  'health_pct',
];

export const FAMILY_LABELS: Record<Family, string> = {
  compute: 'Compute market',
  subnet: 'Subnet',
  router: 'Router / aggregator',
  tee: 'TEE / private',
  standalone: 'Standalone / other',
};

export type Tier = 'A' | 'B' | 'C' | 'D';

/**
 * Tier is derived from coverage, never hand-written (plan §5).
 *
 *   A - settlement volume + sellers + models
 *   B - a real market: prices or offers or token counts
 *   C - only token economics
 *   D - catalog only: it exists and has been claimed
 */
export function computeTier(p: Protocol): Tier {
  // Only data we actually hold counts toward a tier. `unverified` must never
  // promote a protocol: it is a gap in our pipeline, not evidence of a market.
  const has = (m: Metric) => {
    const c = p.coverage[m];
    return c?.status === 'observed' || c?.status === 'derived';
  };

  const settlement = has('volume_usd') || has('settles_count');
  const sellers = has('active_sellers');
  const models = has('models_count');
  const market =
    has('price_in_per_1m') ||
    has('offers_count') ||
    has('tokens_total') ||
    has('tokens_24h') ||
    has('tokens_24h_openrouter') ||
    has('gpu_allocatable');
  const tokenOnly = has('mcap');

  if (settlement && sellers && models) return 'A';
  if (market) return 'B';
  if (tokenOnly) return 'C';
  return 'D';
}

/** Human-readable reasons why a metric is missing, for tooltips and /coverage. */
export function absenceReasons(p: Protocol): Array<{ metric: Metric; reason: string }> {
  const out: Array<{ metric: Metric; reason: string }> = [];
  for (const [metric, cov] of Object.entries(p.coverage)) {
    if (cov && cov.status === 'absent') out.push({ metric: metric as Metric, reason: cov.reason });
  }
  return out;
}

/** Metrics we could not verify — a gap in OUR coverage, not in the protocol. */
export function unverifiedReasons(
  p: Protocol,
): Array<{ metric: Metric; reason: string; blocker: Blocker }> {
  const out: Array<{ metric: Metric; reason: string; blocker: Blocker }> = [];
  for (const [metric, cov] of Object.entries(p.coverage)) {
    if (cov && cov.status === 'unverified') out.push({ metric: metric as Metric, reason: cov.reason, blocker: cov.blocker });
  }
  return out;
}

/** Plain-language rendering of a blocker. Used wherever a gap has to explain itself. */
export const BLOCKER_LABELS: Record<Blocker, string> = {
  network: 'our network could not reach it',
  key: 'we do not hold an API key for it',
  'origin-down': 'the origin was down when we probed',
  retired: 'the endpoint was retired and no replacement is known',
  'not-built': 'we have not built a reader for it yet',
  truncated: 'the payload truncates it, so a sum would undercount',
  'upstream-missing': 'the upstream source lacks the input',
};

/**
 * A metric with no coverage entry at all is not evidence of absence. Nobody has looked, or nobody
 * has written the reader yet. That is `unverified` with a `not-built` blocker: it counts against
 * our coverage, never against the protocol. Silence is not a zero and is not an `absent`.
 */
export const NO_READER_REASON =
  'No reader or probe is recorded for this metric yet: we have not established whether the protocol publishes it.';

/**
 * What we can say about one protocol × metric cell, before looking at the snapshot.
 *
 * `reader` means we know how to read the metric — it does NOT mean a number exists in this
 * snapshot; the caller checks the snapshot and falls back to "not in this snapshot".
 */
export type CellDisposition =
  | { kind: 'reader'; class: DataClass; formula?: string }
  | { kind: 'absent'; reason: string }
  | { kind: 'unverified'; reason: string; blocker: Blocker };

export function cellDisposition(p: Protocol, metric: Metric): CellDisposition {
  const cov = p.coverage[metric];
  if (!cov) return { kind: 'unverified', reason: NO_READER_REASON, blocker: 'not-built' };
  if (cov.status === 'absent') return { kind: 'absent', reason: cov.reason };
  if (cov.status === 'unverified') return { kind: 'unverified', reason: cov.reason, blocker: cov.blocker };
  return cov.status === 'derived'
    ? { kind: 'reader', class: cov.class, formula: cov.formula }
    : { kind: 'reader', class: cov.class };
}

export type BlockerCount = { blocker: Blocker; count: number };

/** Gap counters over the declared roster coverage. Counted at runtime; never copied from a doc. */
export function coverageDebt(): { absent: number; unverified: number; byBlocker: BlockerCount[] } {
  let absent = 0;
  const blockers = new Map<Blocker, number>();
  for (const p of PROTOCOLS) {
    for (const cov of Object.values(p.coverage)) {
      if (!cov) continue;
      if (cov.status === 'absent') absent += 1;
      else if (cov.status === 'unverified') blockers.set(cov.blocker, (blockers.get(cov.blocker) ?? 0) + 1);
    }
  }
  const byBlocker = [...blockers.entries()]
    .map(([blocker, count]) => ({ blocker, count }))
    .sort((a, b) => b.count - a.count || a.blocker.localeCompare(b.blocker));
  return { absent, unverified: byBlocker.reduce((a, b) => a + b.count, 0), byBlocker };
}

export function rosterSummary() {
  return PROTOCOLS.map((p) => {
    const covs = Object.values(p.coverage);
    return {
      slug: p.slug,
      name: p.name,
      family: p.family,
      tier: computeTier(p),
      held: covs.filter((c) => c && (c.status === 'observed' || c.status === 'derived')).length,
      absent: absenceReasons(p).length,
      unverified: unverifiedReasons(p).length,
    };
  });
}
