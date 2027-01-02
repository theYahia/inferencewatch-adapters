// Adapter registry — the single place that decides what gets collected.
//
// Adding protocol #25 must be a manifest line here (plan §14 acceptance test), never a
// change to tables, storage or UI.

import type { Adapter } from './types.ts';
import { tokenAdapter } from './token.ts';
import { antseedSettlementAdapter } from './settlement.ts';
import {
  antseedModelsAdapter,
  antseedPricesAdapter,
  antseedHealthAdapter,
  antseedStakingAdapter,
  antseedSummaryAdapter,
} from './antseed.ts';
import { surplusMarketAdapter } from './market.ts';
import { akashDashboardAdapter, akashGpuAdapter, nosanaStatsAdapter } from './compute.ts';
import { phalaAnalyticsAdapter } from './analytics.ts';
import { chutesLlmStatsAdapter, chutesMinersAdapter, chutesUsersAdapter } from './chutes.ts';
import { dolphinStatsAdapter } from './dolphin.ts';
import { nearaiStatsAdapter } from './nearai.ts';
import { engyUsageAdapter } from './engy.ts';
import { zerogStatsAdapter } from './zerog.ts';
import { blockrunStatsAdapter } from './blockrun.ts';
import { malibuCatalogAdapter, malibuTelemetryAdapter } from './malibu.ts';
import { surplusAnalyticsAdapter } from './surplus-analytics.ts';
import { surplusUsageAdapter } from './surplus-usage.ts';
import { veniceStatsAdapter } from './venice-stats.ts';
import { defillamaFeesAdapters } from './defillama-fees.ts';
import { liumFleetAdapter } from './lium.ts';
import {
  aihordeCatalogAdapter,
  arciumBlackthornModelsAdapter,
  atlascloudCatalogAdapter,
  bankrDocsModelsAdapter,
  catalogAdapters,
  eurouterCatalogAdapter,
  fluxNetworkAdapter,
  gaianetNodesAdapter,
  heuristMeshCatalogAdapter,
  opengradientStatsAdapter,
  openrouterProviderAdapters,
  privatemodeManifestAdapter,
  x402engineCatalogAdapter,
} from './catalog.ts';
import { openrouterTokenAdapters } from './openrouter-tokens.ts';
import { taostatsSubnetAdapter } from './subnet.ts';

/**
 * Order matters only for readability of logs. Shared adapters come first so the broad
 * coverage lands even if a bespoke adapter fails.
 */
export const ADAPTERS: Adapter[] = [
  tokenAdapter,
  ...catalogAdapters,
  x402engineCatalogAdapter,
  heuristMeshCatalogAdapter,
  ...openrouterProviderAdapters,
  ...openrouterTokenAdapters,
  arciumBlackthornModelsAdapter,
  bankrDocsModelsAdapter,
  gaianetNodesAdapter,
  privatemodeManifestAdapter,
  opengradientStatsAdapter,
  fluxNetworkAdapter,
  atlascloudCatalogAdapter,
  aihordeCatalogAdapter,
  eurouterCatalogAdapter,
  phalaAnalyticsAdapter,
  chutesLlmStatsAdapter,
  chutesMinersAdapter,
  chutesUsersAdapter,
  dolphinStatsAdapter,
  nearaiStatsAdapter,
  engyUsageAdapter,
  zerogStatsAdapter,
  blockrunStatsAdapter,
  malibuTelemetryAdapter,
  malibuCatalogAdapter,
  surplusAnalyticsAdapter,
  surplusUsageAdapter,
  veniceStatsAdapter,
  ...defillamaFeesAdapters,
  liumFleetAdapter,
  antseedSettlementAdapter,
  antseedModelsAdapter,
  antseedPricesAdapter,
  antseedHealthAdapter,
  antseedStakingAdapter,
  antseedSummaryAdapter,
  surplusMarketAdapter,
  akashGpuAdapter,
  akashDashboardAdapter,
  nosanaStatsAdapter,
  taostatsSubnetAdapter,
];

/** Manifest-derived adapter inventory. Surfaced on /api/v1/coverage (plan §9). */
export function adapterCoverage(): Array<{
  id: string;
  protocol: string;
  adapterClass: string;
  endpoint: string;
  cadenceMinutes: number;
  limitations: string[];
}> {
  return ADAPTERS.map((a) => ({
    id: a.id,
    protocol: a.protocol,
    adapterClass: a.adapterClass,
    endpoint: a.endpoint,
    cadenceMinutes: a.cadenceMinutes,
    limitations: a.limitations ?? [],
  }));
}
