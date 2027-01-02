// Auditable payment rails, pricing caveats, and blended-price helpers for inference.watch.
//
// Gives developers and autonomous agents an explicit, filterable view of HOW each venue is paid
// (x402 micropayments, prepaid USDC, native tokens / staking yield, multi-crypto, fiat/card)
// plus honest row caveats (`from` spot-floor markets, buyer fees, TEE premiums, cache billing).
// Pure TypeScript (erasableSyntaxOnly) with zero runtime dependencies.

export type PaymentRailId =
  | 'x402'
  | 'usdc'
  | 'native-token'
  | 'staking-yield'
  | 'multi-crypto'
  | 'fiat-card';

export type PaymentRailMeta = {
  readonly id: PaymentRailId;
  readonly label: string;
  readonly shortLabel: string;
  readonly color: string;
  readonly bg: string;
  readonly border: string;
};

export const PAYMENT_RAIL_META: Readonly<Record<PaymentRailId, PaymentRailMeta>> = {
  x402: {
    id: 'x402',
    label: 'x402 Pay-Per-Call',
    shortLabel: 'x402',
    color: '#7dd3fc',
    bg: 'rgba(56, 189, 248, 0.13)',
    border: 'rgba(56, 189, 248, 0.34)',
  },
  usdc: {
    id: 'usdc',
    label: 'Prepaid USDC',
    shortLabel: 'USDC',
    color: '#5ee3ac',
    bg: 'rgba(69, 211, 154, 0.13)',
    border: 'rgba(69, 211, 154, 0.34)',
  },
  'native-token': {
    id: 'native-token',
    label: 'Native Token',
    shortLabel: 'Token',
    color: '#fcd34d',
    bg: 'rgba(245, 158, 11, 0.13)',
    border: 'rgba(245, 158, 11, 0.34)',
  },
  'staking-yield': {
    id: 'staking-yield',
    label: 'Staking Credits',
    shortLabel: 'Stake',
    color: '#c4b5fd',
    bg: 'rgba(167, 139, 250, 0.13)',
    border: 'rgba(167, 139, 250, 0.34)',
  },
  'multi-crypto': {
    id: 'multi-crypto',
    label: 'Multi-Crypto / No-KYC',
    shortLabel: 'No-KYC Crypto',
    color: '#f9a8d4',
    bg: 'rgba(244, 114, 182, 0.13)',
    border: 'rgba(244, 114, 182, 0.34)',
  },
  'fiat-card': {
    id: 'fiat-card',
    label: 'Fiat / Card',
    shortLabel: 'Fiat',
    color: '#cbd5e1',
    bg: 'rgba(148, 163, 184, 0.11)',
    border: 'rgba(148, 163, 184, 0.28)',
  },
};

export type ProtocolPaymentProfile = {
  readonly rails: readonly PaymentRailId[];
  readonly noKyc: boolean;
  /** True for P2P / resale order books where cheapest quote is a live spot floor ("from") that can sell out. */
  readonly isSpotFloor: boolean;
  /** Concise honest caveat surfaced in Route Finder / Benchmark Matrix / Protocol Dashboard. */
  readonly caveat?: string;
};

const PROFILES: Readonly<Record<string, ProtocolPaymentProfile>> = {
  antseed: {
    rails: ['usdc', 'x402', 'multi-crypto'],
    noKyc: true,
    isSpotFloor: true,
    caveat: 'P2P spot floor (4% protocol fee); filter sellers with active channels / uptime',
  },
  surplus: {
    rails: ['usdc', 'x402'],
    noKyc: true,
    isSpotFloor: true,
    caveat: '0% fee P2P order book; lowest live offer can sell out (~87% cached input mix)',
  },
  gray: {
    rails: ['usdc', 'multi-crypto'],
    noKyc: true,
    isSpotFloor: true,
    caveat: 'Anonymous resale market (MegaETH ecosystem); 5% buyer fee included in quotes',
  },
  orbio: {
    rails: ['native-token', 'usdc'],
    noKyc: true,
    isSpotFloor: true,
    caveat: 'List prices paid with tradable CREDIT tokens (effective discount depends on CREDIT price)',
  },
  asale: {
    rails: ['usdc'],
    noKyc: true,
    isSpotFloor: true,
    caveat: 'Resold idle subscription quota; includes 6% buyer fee',
  },
  usepod: {
    rails: ['usdc', 'multi-crypto'],
    noKyc: true,
    isSpotFloor: true,
    caveat: 'P2P API-key resale or GPU hosts; lowest live offer can sell out',
  },
  minirouter: {
    rails: ['usdc', 'multi-crypto'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Single prepaid balance across 350+ models, no account required',
  },
  cyber: {
    rails: ['usdc', 'native-token'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Gateway with $20 minimum top-up before bonus tiers',
  },
  nanogpt: {
    rails: ['multi-crypto', 'usdc', 'fiat-card'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Pay-per-prompt multi-crypto gateway (600+ models, no subscription)',
  },
  blockrun: {
    rails: ['x402', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Pay-per-call over Base x402 USDC; flat per-call fee may apply on top of token rates',
  },
  malibu: {
    rails: ['x402', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Intel TDX TEE router with Base & Solana USDC x402 billing; Antseed seller traffic excluded from telemetry',
  },
  x402engine: {
    rails: ['x402', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Fixed per-call pricing over Base x402 (not directly comparable per 1M tokens)',
  },
  'metaplex-x402': {
    rails: ['x402', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Pay-per-call over Solana x402 USDC',
  },
  inferencenet: {
    rails: ['x402', 'usdc', 'fiat-card'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'x402 & prepaid API packs; verify cache billing terms per tier',
  },
  bankr: {
    rails: ['native-token', 'x402'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Agent wallet gateway funded by token trading fees',
  },
  venice: {
    rails: ['staking-yield', 'usdc', 'fiat-card'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Private inference payable via staked $VVV / $DIEM credits or API balance',
  },
  nearai: {
    rails: ['staking-yield', 'usdc', 'native-token'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Hardware TEE cloud; payable with NEAR staking yield or prepaid balance',
  },
  phala: {
    rails: ['usdc', 'fiat-card', 'native-token'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Confidential Intel TDX / NVIDIA H100 TEE routing (RedPill)',
  },
  chutes: {
    rails: ['usdc', 'native-token', 'fiat-card'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Bittensor SN64 miners; TEE-attested models carry separate pricing vs standard GPU',
  },
  engy: {
    rails: ['usdc', 'fiat-card'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Bittensor SN53 GPU miners serving open-weight models',
  },
  targon: {
    rails: ['usdc', 'fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Bittensor SN4 confidential GPU inference',
  },
  saygm: {
    rails: ['usdc', 'fiat-card'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Bittensor SN28 TEE subnet; quotes denominated in nanodollars/1M',
  },
  lium: {
    rails: ['usdc', 'fiat-card'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Bittensor SN51 GPU rental fleet',
  },
  dolphin: {
    rails: ['native-token', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'GPU hosts earn POD; API credit coupons / prepaid access',
  },
  gonka: {
    rails: ['native-token', 'usdc'],
    noKyc: true,
    isSpotFloor: true,
    caveat: 'Pooled GPU network; brokers list spot rates denominated in GNK/USDC',
  },
  zerog: {
    rails: ['native-token', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: '0G Compute router & TEE hosts; native quotes settled in 0G',
  },
  akashml: {
    rails: ['native-token', 'usdc', 'fiat-card'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Akash network GPU marketplace (4% AKT / 20% USDC lease take)',
  },
  ionet: {
    rails: ['usdc', 'fiat-card', 'native-token'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'IO Intelligence API on io.net managed GPUs',
  },
  darkbloom: {
    rails: ['usdc', 'multi-crypto'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Apple Silicon distributed Mac hosts',
  },
  morpheus: {
    rails: ['staking-yield'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Paid via staked $MOR compute budgets (per-second sessions, not per-1M token list)',
  },
  pearl: {
    rails: ['usdc', 'fiat-card'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Open-weight GPU cloud (OpenRouter volume slice only)',
  },
  ambient: {
    rails: ['usdc', 'native-token'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Verified open-weight miners (testnet / OpenRouter slice)',
  },
  primeintellect: {
    rails: ['usdc', 'fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Open RL & compute inference router across 130+ models',
  },
  hyperbolic: {
    rails: ['usdc', 'fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Open GPU cloud & inference API',
  },
  tinfoil: {
    rails: ['usdc', 'fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Hardware-attested TEE cloud (Nitro / NVIDIA CC)',
  },
  libertai: {
    rails: ['native-token', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Aleph confidential TEE inference',
  },
  'arcium-blackthorn': {
    rails: ['usdc', 'native-token'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'MPC + NVIDIA Confidential VM on Solana',
  },
  nous: {
    rails: ['usdc', 'x402', 'fiat-card'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Open-weight inference portal, Solana x402 & Psyche compute',
  },
  architect: {
    rails: ['x402', 'usdc', 'fiat-card'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Accountless Base x402 & Tempo MPP auction router across 700+ models',
  },
  aihubmix: {
    rails: ['usdc', 'multi-crypto', 'fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Asia/global multi-model API hub accepting USDT',
  },
  obscurify: {
    rails: ['multi-crypto', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'No-KYC Monero (XMR), BTC Lightning & stablecoin router via self-hosted BTCPay',
  },
  chit402: {
    rails: ['x402', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Base & Solana x402 router (cost + 1% fee, $0.002 min call, signed receipts)',
  },
  ppq: {
    rails: ['multi-crypto'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'No-signup Bitcoin Lightning & Monero (XMR) pay-per-query AI API',
  },
  fluence: {
    rails: ['x402', 'usdc', 'native-token', 'multi-crypto'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'DePIN compute & serverless LLM cloud supporting FLT, crypto & Base x402 USDC',
  },
  bazaarlink: {
    rails: ['x402', 'multi-crypto'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'OKX X Layer (eip155:196) gasless x402 USD₮0/USDG & BTC Lightning router',
  },
  opencheap: {
    rails: ['x402', 'usdc', 'fiat-card'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Base & BNB Chain x402 USDC discount router',
  },
  taifoon: {
    rails: ['x402', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Base USDC x402 router publishing cryptographic model-identity proofs',
  },
  nullsink: {
    rails: ['multi-crypto'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Accountless Monero (XMR) & Bitcoin Lightning prepaid API keys',
  },
  unaligned: {
    rails: ['multi-crypto', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'No-KYC XMR/BTC/USDC/USDT uncensored API with Tor .onion endpoint',
  },
  wowz: {
    rails: ['x402', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Base Mainnet x402 v2 (exact/upto) relay (~10% off official Anthropic)',
  },
  veil: {
    rails: ['multi-crypto'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Zero-log direct Monero (XMR) & swap-funded AI gateway',
  },
  adverserial: {
    rails: ['multi-crypto', 'fiat-card'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Intel TDX hardware-attested security LLM enclave',
  },
  depinas: {
    rails: ['usdc', 'fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Zero-retention Apple Silicon MLX distributed DePIN',
  },
  cocoon: {
    rails: ['native-token'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'TON-settled Intel TDX confidential compute network (Telegram ecosystem)',
  },
  nillion: {
    rails: ['native-token', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Blind compute & nilAI hardware TEE billed in NIL',
  },
  heurist: {
    rails: ['x402', 'native-token', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'ZK Stack DePIN GPU Mesh supporting HEU and x402 micropayments',
  },
  routstr: {
    rails: ['multi-crypto'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'No-KYC Nostr + Bitcoin Lightning / Cashu eCash decentralized LLM router',
  },
  nineteen: {
    rails: ['native-token', 'usdc', 'fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Bittensor SN19 high-throughput inference by Rayon Labs',
  },
  corcel: {
    rails: ['fiat-card', 'usdc'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Bittensor multi-subnet API gateway',
  },
  secretai: {
    rails: ['native-token'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'NVIDIA Confidential Computing TEE settled on Secret Network (SCRT)',
  },
  marlin: {
    rails: ['usdc', 'native-token'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Oyster Intel TDX / AMD SEV confidential compute with Arbitrum USDC/POND',
  },
  maple: {
    rails: ['fiat-card', 'multi-crypto'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'OpenSecret AWS Nitro & confidential GPU TEE via maple-proxy',
  },
  router402: {
    rails: ['x402', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Base Flashblocks x402 streaming USDC OpenRouter gateway',
  },
  airouter: {
    rails: ['x402', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Base Mainnet x402 multi-model LLM gateway',
  },
  crynux: {
    rails: ['usdc', 'native-token'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Consumer edge GPU DePIN with vssML consensus verification',
  },
  dria: {
    rails: ['native-token', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Decentralized edge inference & synthetic compute network',
  },
  liquidinference: {
    rails: ['x402', 'usdc'],
    noKyc: true,
    isSpotFloor: true,
    caveat: 'Base USDC x402 inference resale router (sellinference.com)',
  },
  halfoff: {
    rails: ['x402', 'usdc', 'multi-crypto'],
    noKyc: true,
    isSpotFloor: false,
    caveat: '50% off frontier Base USDC x402 v2 gateway (OpenAI + Claude /v1/messages; shared treasury with LovelyRouter)',
  },
  lovelyrouter: {
    rails: ['x402', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'ERC-8004 Base USDC x402 v2 router & remote MCP (shared treasury with HalfOff)',
  },
  gondola: {
    rails: ['x402', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Base USDC x402 v2 router over Venice private supply; overpayment banks as reusable wallet credit',
  },
  onchainrouter: {
    rails: ['x402', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Base USDC x402 v2 router supporting 100+ models on OpenAI and Anthropic /v1/messages',
  },
  offrouter: {
    rails: ['x402', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Intel TDX & NVIDIA CC TEE router over Base/Arc/Robinhood x402 v2 with unused-budget refunds',
  },
  paxiom: {
    rails: ['x402', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'AMD SEV-SNP TEE router settled per call via Base USDC x402 v2',
  },
  openalmond: {
    rails: ['x402', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Multi-chain x402 v2 router with native EIP-3009 upto metered settlement & TEE-tagged open models',
  },
  'telnyx-x402': {
    rails: ['x402', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Enterprise Telnyx 0% margin Base USDC x402 v2 & Tempo MPP inference endpoint',
  },
  agentrxi: {
    rails: ['x402', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Multi-chain Base/Polygon/Arbitrum/World x402 v2 open-weight inference router',
  },
  spaceresearch: {
    rails: ['x402', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Low-floor ($0.0003 min) Base USDC x402 v2 multi-model router',
  },
  synap402: {
    rails: ['x402', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Base & Solana USDC x402 v2 agent router',
  },
  payperwork: {
    rails: ['x402', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Base USDC x402 v2 router (effective rates reflect explicit 1.4x markup over provider base)',
  },
  meowhale: {
    rails: ['x402', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Discounted Base USDC x402 v2 router (0.11x–0.35x official list rates)',
  },
  'mapleai-shop': {
    rails: ['x402', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Multi-chain Base/Polygon/Solana x402 v2 & Tempo MPP inference router',
  },
  kubetee: {
    rails: ['usdc', 'native-token'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Bittensor SN90 hardware-attested TEE inference subnet',
  },
  reax: {
    rails: ['usdc', 'fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Bittensor SN92 typed-decision & EU TEE inference subnet (free output tokens)',
  },
  verathos: {
    rails: ['usdc', 'native-token'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Bittensor SN96 inference subnet publishing live P50/P95 latency',
  },
  kitani: {
    rails: ['usdc', 'native-token'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Bittensor SN132 uncensored zero-data-retention open-weight subnet',
  },
  actual: {
    rails: ['usdc', 'native-token'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Bittensor SN95 confidential relay & local inference subnet',
  },
  privatemode: {
    rails: ['fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Edgeless Systems Germany AMD SEV-SNP / Intel TDX / NVIDIA CC Contrast-attested TEE cloud',
  },
  wokey: {
    rails: ['usdc', 'multi-crypto'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'AWS Nitro Enclave TEE passthrough router payable via Base/ETH/BSC USDT & USDC',
  },
  opengradient: {
    rails: ['x402', 'usdc', 'native-token'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Base verifiable TEE/zkML model hub & x402 inference',
  },
  flux: {
    rails: ['native-token', 'fiat-card'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Flux DePIN compute fleet (6,850+ nodes) backing FluxLLM',
  },
  salad: {
    rails: ['fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Distributed consumer GPU serverless inference gateway',
  },
  aihorde: {
    rails: ['native-token'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Free volunteer crowdsourced GPU swarm prioritized by kudos',
  },
  'virtuals-compute': {
    rails: ['usdc', 'native-token'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Virtuals EconomyOS agent wallet compute gateway on Base',
  },
  'based-ai': {
    rails: ['usdc', 'fiat-card'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Base USDC prepaid credit gateway across 114 models',
  },
  'boundless-mpp': {
    rails: ['x402', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Keyless Tempo Machine Payments Protocol (MPP) pay-per-call LLM gateway',
  },
  'orthogonal-baseten': {
    rails: ['x402', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Keyless Tempo MPP pay-per-call gateway for Baseten serverless GPU models',
  },
  openuncensored: {
    rails: ['multi-crypto', 'usdc'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'No-KYC Monero (XMR), BTC, SOL & Base gateway for uncensored/abliterated models',
  },
  anonrouter: {
    rails: ['multi-crypto'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'No-KYC anonymous multi-model router payable via Monero (XMR), BTC & Lightning',
  },
  ozeye: {
    rails: ['multi-crypto'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'EU zero-retention accountless router funded with Monero (XMR)',
  },
  atlascloud: {
    rails: ['multi-crypto', 'usdc', 'fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Singapore/APAC GPU serverless cloud accepting direct crypto & fiat payments',
  },
  apimodels: {
    rails: ['multi-crypto', 'usdc', 'fiat-card'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'USDT-payable multi-model API & hosted creator MCP router',
  },
  'model-sale': {
    rails: ['multi-crypto', 'fiat-card'],
    noKyc: true,
    isSpotFloor: false,
    caveat: 'Telegram Stars, TON, USDT & BTC AI router',
  },
  'asi-one': {
    rails: ['native-token', 'fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'ASI Alliance (Fetch.ai / CUDOS) inference & GPU cloud',
  },
  flock: {
    rails: ['native-token', 'fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Base decentralized AI training & inference gateway',
  },
  netmind: {
    rails: ['native-token', 'fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Decentralized GPU compute & OpenAI-compatible Smart Router',
  },
  openrouter: {
    rails: ['usdc', 'fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Web2 aggregator benchmark (accepts Base USDC via web checkout)',
  },
  huggingface: {
    rails: ['fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Web2 zero-markup 55-provider router benchmark',
  },
  deepinfra: {
    rails: ['fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Web2 serverless GPU cloud benchmark',
  },
  novita: {
    rails: ['fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Web2 APAC serverless GPU benchmark',
  },
  featherless: {
    rails: ['fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Web2 open-weight HuggingFace host benchmark',
  },
  sambanova: {
    rails: ['fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Web2 custom RDU silicon benchmark',
  },
  friendli: {
    rails: ['fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Web2 Friendli Engine serverless benchmark',
  },
  ovhcloud: {
    rails: ['fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Web2 French/EU GDPR sovereign cloud benchmark',
  },
  requesty: {
    rails: ['fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Web2 multi-model gateway benchmark',
  },
  zenmux: {
    rails: ['fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Web2 Singapore/APAC gateway benchmark',
  },
  publicai: {
    rails: ['fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Web2 Swiss Apertus public-good LLM benchmark',
  },
  synthetic: {
    rails: ['fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Web2 zero-retention open-weight benchmark',
  },
  avian: {
    rails: ['fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Web2 serverless GPU benchmark',
  },
  inception: {
    rails: ['fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Web2 Mercury diffusion-LLM benchmark',
  },
  eurouter: {
    rails: ['fiat-card'],
    noKyc: false,
    isSpotFloor: false,
    caveat: 'Web2 EU sovereign router benchmark (USD-denominated models only)',
  },
};

const DEFAULT_PROFILE: ProtocolPaymentProfile = {
  rails: ['usdc'],
  noKyc: false,
  isSpotFloor: false,
};

export function paymentProfileFor(slug: string): ProtocolPaymentProfile {
  return PROFILES[slug] ?? DEFAULT_PROFILE;
}

/**
 * Industry-standard 3:1 blended price (3 input tokens : 1 output token) in USD per 1M tokens.
 * Prevents misleading rankings where a venue discounts input tokens while marking up output.
 * Falls back to null when either input or output is missing or non-finite.
 */
export function blendedPrice3to1(priceIn: number | null, priceOut: number | null): number | null {
  if (priceIn === null || priceOut === null) return null;
  if (!Number.isFinite(priceIn) || !Number.isFinite(priceOut)) return null;
  if (priceIn < 0 || priceOut < 0) return null;
  return (3 * priceIn + priceOut) / 4;
}

export type BenchmarkAnchor = {
  readonly id: 'opus' | 'deepseek' | 'qwen';
  readonly label: string;
  readonly maker: string;
  readonly directNote: string;
  /** Regex matching candidate model IDs for this anchor column (ordered by recency/specificity). */
  readonly patterns: readonly RegExp[];
  /** Exclude mini/lite/embedding/vision-only/free-tag variants when matching flagship benchmarks. */
  readonly exclude?: RegExp;
};

export const BENCHMARK_ANCHORS: readonly BenchmarkAnchor[] = [
  {
    id: 'opus',
    label: 'Claude Opus',
    maker: 'Anthropic',
    directNote: 'Frontier closed-weight benchmark',
    patterns: [
      /claude[-_./\s]?opus[-_./\s]?(?:5|4)/i,
      /claude[-_./\s]?(?:5|4)[._-]\d[-_./\s]?opus/i,
      /claude[-_./\s]?opus/i,
    ],
    exclude: /embed|image|audio|free/i,
  },
  {
    id: 'deepseek',
    label: 'DeepSeek Flagship',
    maker: 'DeepSeek',
    directNote: 'Frontier open-weight benchmark',
    patterns: [
      /deepseek[-_./\s]?v4(?:\.\d+)?[-_./\s]?flash/i,
      /deepseek[-_./\s]?v3(?:\.\d+)?/i,
      /deepseek[-_./\s]?r1/i,
      /deepseek[-_./\s]?chat/i,
    ],
    exclude: /distill|7b|8b|1\.5b|embed|free|prover/i,
  },
  {
    id: 'qwen',
    label: 'Qwen Flagship',
    maker: 'Alibaba',
    directNote: 'High-volume open-weight benchmark',
    patterns: [
      /qwen[-_./\s]?3(?:\.\d+)?[-_./\s]?(?:235b|480b|coder|max|next|72b|32b)/i,
      /qwen[-_./\s]?2\.5[-_./\s]?72b/i,
      /qwen3/i,
    ],
    exclude: /embed|rerank|0\.6b|1\.7b|4b|8b|vl|audio|free/i,
  },
];

/** Score a modelId against a BenchmarkAnchor: lower index = preferred match, null = no match. */
export function matchBenchmarkAnchor(modelId: string, anchor: BenchmarkAnchor): number | null {
  if (anchor.exclude && anchor.exclude.test(modelId)) return null;
  for (let i = 0; i < anchor.patterns.length; i += 1) {
    if (anchor.patterns[i]!.test(modelId)) return i;
  }
  return null;
}
