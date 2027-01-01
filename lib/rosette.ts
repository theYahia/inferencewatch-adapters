// Deterministic L2BEAT-style 5-Axis Verifiability Rosette v2 & Stage (0/1/2) rubric.
//
// Zero subjective overrides: every slice colour and stage is computed strictly from
// lib/roster.ts declarations, live model TEE counts, and active SQLite violations.
//
// Rosette v2 axes:
//   1. Settlement  — verifiable on-chain/signed-receipt USD settlement (GREEN) vs.
//                    off-chain API-metered USD / tokens / fees / staking (AMBER) vs. none (RED)
//   2. Pricing     — public keyless per-1M USD input + output prices (GREEN) vs. catalog only (AMBER)
//   3. Hardware    — verified public TEE quote verifier + attested models (GREEN) vs.
//                    catalog flag / declared TEE without verifier (AMBER) vs. proof contradiction (RED)
//   4. Integrity   — native public telemetry with zero active data-quality flags (GREEN) vs.
//                    caution / OpenRouter-only channel (AMBER) vs. severe/blocking flag (RED)
//   5. Open API    — keyless machine-readable JSON with own ISO-8601 source timestamps (GREEN)

import type { Protocol } from './roster.ts';

export type RosetteAxisId = 'settlement' | 'pricing' | 'hardware' | 'integrity' | 'openApi';
export type RosetteLevel = 'green' | 'amber' | 'red' | 'neutral';
export type VerifiabilityStage = 0 | 1 | 2;

export type RosetteSlice = {
  readonly id: RosetteAxisId;
  readonly label: string;
  readonly level: RosetteLevel;
  readonly detail: string;
};

export type ProtocolRosette = {
  readonly protocol: string;
  readonly rubricVersion: '2.0';
  readonly stage: VerifiabilityStage;
  readonly stageLabel: string;
  readonly slices: readonly RosetteSlice[];
  readonly nextStageSteps: readonly string[];
  readonly advisories?: readonly string[];
};

export type RosetteContext = {
  readonly teeModelCount?: number;
  readonly violationRules?: readonly { readonly rule: string; readonly severity: string }[];
};

export const ROSETTE_COLORS: Readonly<Record<RosetteLevel, string>> = {
  green: '#22c55e',
  amber: '#f59e0b',
  red: '#ef4444',
  neutral: '#64748b',
};

const STAGE_LABELS: Readonly<Record<VerifiabilityStage, string>> = {
  0: 'Stage 0 — Opaque / Early',
  1: 'Stage 1 — Metered Telemetry',
  2: 'Stage 2 — Verifiable Market',
};

export function computeRosette(protocol: Protocol, ctx: RosetteContext = {}): ProtocolRosette {
  const has = (metric: keyof Protocol['coverage']): boolean => {
    const entry = protocol.coverage[metric];
    return (entry?.status === 'observed' || entry?.status === 'derived') && entry?.class !== 'claimed';
  };
  const violations = ctx.violationRules ?? [];
  const teeCount = ctx.teeModelCount ?? 0;

  // 1. Settlement (v2: separates verifiable on-chain/receipt settlement from off-chain API counters)
  const hasUsdSettlement = has('volume_usd') || has('settles_count');
  const settlementBasis = protocol.settlementVerification ?? (hasUsdSettlement ? 'api-metered' : undefined);
  let settlement: RosetteSlice;
  if (hasUsdSettlement && (settlementBasis === 'onchain' || settlementBasis === 'receipts')) {
    settlement = {
      id: 'settlement',
      label: 'Settlement',
      level: 'green',
      detail:
        settlementBasis === 'onchain'
          ? 'Verifiable on-chain USD settlement or settle-count telemetry is observed.'
          : 'Cryptographically verifiable receipt-backed USD settlement telemetry is observed.',
    };
  } else if (hasUsdSettlement) {
    settlement = {
      id: 'settlement',
      label: 'Settlement',
      level: 'amber',
      detail:
        'Off-chain API-metered USD volume is published, but independent on-chain settlement or signed receipts are not yet verified.',
    };
  } else if (has('tokens_24h') || has('tokens_total') || has('fees_usd') || has('staked_usd') || has('tokens_24h_openrouter')) {
    settlement = {
      id: 'settlement',
      label: 'Settlement',
      level: 'amber',
      detail: 'Usage tokens, fees, or staking are public, but verifiable USD inference settlement is absent.',
    };
  } else {
    settlement = {
      id: 'settlement',
      label: 'Settlement',
      level: 'red',
      detail: 'No public settlement, fee, or token-throughput telemetry.',
    };
  }

  // 2. Pricing
  let pricing: RosetteSlice;
  if (has('price_in_per_1m') && has('price_out_per_1m')) {
    pricing = {
      id: 'pricing',
      label: 'Pricing',
      level: 'green',
      detail: 'Public per-1M input and output USD model prices are observed.',
    };
  } else if (has('models_count') || has('gpu_allocatable') || has('offers_count')) {
    pricing = {
      id: 'pricing',
      label: 'Pricing',
      level: 'amber',
      detail: 'Model catalog or GPU fleet is public, but per-1M token prices are absent or key-gated.',
    };
  } else {
    pricing = {
      id: 'pricing',
      label: 'Pricing',
      level: 'red',
      detail: 'No public machine-readable model catalog or pricing API.',
    };
  }

  // 3. Hardware / TEE (v2: catalog TEE flag alone is AMBER; GREEN requires public quote verifier)
  const hasTeeProofGap = violations.some((v) => v.rule.includes('tee-proofs-unavailable'));
  const hasPublicVerifier = typeof protocol.teeVerifierUrl === 'string' && protocol.teeVerifierUrl.startsWith('https://');
  let hardware: RosetteSlice;
  if (hasTeeProofGap) {
    hardware = {
      id: 'hardware',
      label: 'Hardware / TEE',
      level: 'red',
      detail: 'Catalog claims TEE attestation, but live stats report cryptographic proofs unavailable.',
    };
  } else if (hasPublicVerifier && teeCount > 0 && !protocol.web2Benchmark) {
    hardware = {
      id: 'hardware',
      label: 'Hardware / TEE',
      level: 'green',
      detail: `${teeCount} TEE-attested model${teeCount === 1 ? '' : 's'} with public quote verifier and zero proof contradictions.`,
    };
  } else if (teeCount > 0 && !protocol.web2Benchmark) {
    hardware = {
      id: 'hardware',
      label: 'Hardware / TEE',
      level: 'amber',
      detail: `${teeCount} model${teeCount === 1 ? '' : 's'} carry catalog TEE flags, but no public cryptographic quote verifier endpoint is linked yet.`,
    };
  } else if (protocol.family === 'tee') {
    hardware = {
      id: 'hardware',
      label: 'Hardware / TEE',
      level: 'amber',
      detail: 'Confidential/TEE architecture declared, but per-model attestation proofs are not independently verified.',
    };
  } else {
    hardware = {
      id: 'hardware',
      label: 'Hardware / TEE',
      level: 'neutral',
      detail: 'Non-TEE routing or open GPU compute; confidential enclave guarantees not claimed.',
    };
  }

  // 4. Integrity (violations, truncation, skew, channel dependence)
  const hasBlock = violations.some((v) => v.severity === 'block');
  const hasSevereWarn = violations.some((v) =>
    v.rule.includes('skew') || v.rule.includes('web2-proxy') || v.rule.includes('tee-proofs-unavailable'),
  );
  const hasWarn = violations.length > 0;
  const orOnly = has('tokens_24h_openrouter') && !has('tokens_24h') && !has('tokens_total') && !has('volume_usd');

  const uniqueRules = [...new Set(violations.map((v) => v.rule))];
  let integrity: RosetteSlice;
  if (protocol.web2Benchmark) {
    integrity = {
      id: 'integrity',
      label: 'Integrity',
      level: 'amber',
      detail: 'Managed Web2 cloud benchmark; excluded from decentralized network totals.',
    };
  } else if (hasBlock || hasSevereWarn) {
    integrity = {
      id: 'integrity',
      label: 'Integrity',
      level: 'red',
      detail: `Active data-integrity flag (${uniqueRules.slice(0, 2).join(', ')}).`,
    };
  } else if (hasWarn || orOnly) {
    integrity = {
      id: 'integrity',
      label: 'Integrity',
      level: 'amber',
      detail: hasWarn
        ? `Recorded data caution (${uniqueRules.slice(0, 2).join(', ')}).`
        : 'Token telemetry observed via OpenRouter channel only; direct traffic unverified.',
    };
  } else if (settlement.level === 'red' && pricing.level === 'red') {
    integrity = {
      id: 'integrity',
      label: 'Integrity',
      level: 'neutral',
      detail: 'Insufficient public telemetry to audit supply or demand integrity.',
    };
  } else {
    integrity = {
      id: 'integrity',
      label: 'Integrity',
      level: 'green',
      detail: 'Native public telemetry with zero active data-quality violations.',
    };
  }

  // 5. Open API
  const jsonSources = protocol.sources.filter((s) => s.probe === 'json');
  const timestampedJson = jsonSources.some((s) => s.ownTimestamp);
  const anyReadable =
    jsonSources.length > 0 ||
    protocol.sources.some(
      (s) => s.probe === 'html' && (has('models_count') || has('tokens_24h') || has('tokens_24h_openrouter')),
    );

  let openApi: RosetteSlice;
  if (timestampedJson) {
    openApi = {
      id: 'openApi',
      label: 'Open API',
      level: 'green',
      detail: 'Unauthenticated JSON endpoint with source-published timestamps.',
    };
  } else if (jsonSources.length > 0 || anyReadable) {
    openApi = {
      id: 'openApi',
      label: 'Open API',
      level: 'amber',
      detail: jsonSources.length > 0
        ? 'Unauthenticated JSON endpoint available, but lacks own source timestamp.'
        : 'Readable via public HTML/OpenRouter only; no keyless first-party JSON stats API.',
    };
  } else {
    openApi = {
      id: 'openApi',
      label: 'Open API',
      level: 'red',
      detail: 'No keyless machine-readable API endpoint verified.',
    };
  }

  const slices: RosetteSlice[] = [settlement, pricing, hardware, integrity, openApi];
  const greenCount = slices.filter((s) => s.level === 'green').length;
  const amberCount = slices.filter((s) => s.level === 'amber').length;
  const redCount = slices.filter((s) => s.level === 'red').length;

  // Stage 2 (Verifiable Market) under Rosette v2 strictly requires all 4 core verifiability axes GREEN + zero RED slices.
  let stage: VerifiabilityStage = 0;
  if (
    settlement.level === 'green' &&
    pricing.level === 'green' &&
    openApi.level === 'green' &&
    integrity.level === 'green' &&
    redCount === 0
  ) {
    stage = 2;
  } else if (
    (greenCount >= 2 || (greenCount >= 1 && amberCount >= 2)) &&
    openApi.level !== 'red' &&
    !(settlement.level === 'red' && pricing.level === 'red')
  ) {
    stage = 1;
  }

  const nextStageSteps: string[] = [];
  if (stage < 2) {
    if (settlement.level !== 'green') {
      nextStageSteps.push(
        hasUsdSettlement
          ? 'Link verifiable on-chain settlement contracts or cryptographically signed public receipts for USD volume (off-chain API counters stay Stage 1).'
          : 'Publish verifiable on-chain or signed-receipt USD settlement volume with an explicit completed UTC window.',
      );
    }
    if (pricing.level !== 'green') {
      nextStageSteps.push('Expose keyless /v1/models JSON with per-1M input and output USD pricing.');
    }
    if (openApi.level !== 'green') {
      nextStageSteps.push('Include ISO-8601 source timestamps (generated_at / updated_at) on public JSON telemetry endpoints.');
    }
    if (integrity.level !== 'green') {
      nextStageSteps.push('Resolve open data-integrity flags (untruncated provider arrays, native first-party token feeds, or verifiable TEE proofs).');
    }
    if (hardware.level === 'red' || (protocol.family === 'tee' && hardware.level !== 'green')) {
      nextStageSteps.push('Publish a live cryptographic TEE quote verifier endpoint (e.g. Intel TDX / NVIDIA attestation report) matching catalog models.');
    }
  }

  const advisories: string[] = [];
  if (!protocol.cacheSplitDisclosed && (has('tokens_24h') || has('tokens_total') || has('volume_usd'))) {
    advisories.push(
      'Prompt-cache split not yet disclosed: expose tokens_cached_24h alongside raw input/output tokens so uncached usage is measured directly.',
    );
  }

  return {
    protocol: protocol.slug,
    rubricVersion: '2.0',
    stage,
    stageLabel: STAGE_LABELS[stage],
    slices,
    nextStageSteps,
    ...(advisories.length > 0 ? { advisories } : {}),
  };
}
