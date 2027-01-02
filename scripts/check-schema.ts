// Zero-dependency schema & manifest validator for CI (`npm run check:schema`).
//
// Validates:
//   1. `specs/telemetry-v1.schema.json` structural integrity + strict Draft 2020-12 checks
//      (required fields, const, regex pattern, enum, union types, integer, minimum, date-time, uri).
//   2. Adapter normalized outputs across telemetry-v1 & representative keyless adapters conform
//      to `NormalizedResult` invariants AND project cleanly to `specs/telemetry-v1.schema.json`.
//   3. Official MCP Registry `server.json` manifest conforms to 2025-12-11 schema constraints
//      and matches `package.json` version + `mcpName`.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { antseedSummaryAdapter } from '../lib/adapters/antseed.ts';
import { blockrunStatsAdapter } from '../lib/adapters/blockrun.ts';
import { catalogAdapters } from '../lib/adapters/catalog.ts';
import { chutesLlmStatsAdapter } from '../lib/adapters/chutes.ts';
import { malibuCatalogAdapter, malibuTelemetryAdapter } from '../lib/adapters/malibu.ts';
import { surplusUsageAdapter } from '../lib/adapters/surplus-usage.ts';
import type { NormalizedResult } from '../lib/adapters/types.ts';
import { PROTOCOLS } from '../lib/roster.ts';

const ROOT = resolve(import.meta.dirname, '..');
const SCHEMA_PATH = join(ROOT, 'specs', 'telemetry-v1.schema.json');
const SERVER_JSON_PATH = join(ROOT, 'server.json');
const PACKAGE_JSON_PATH = join(ROOT, 'package.json');

type JsonSchemaProp = {
  readonly type?: string | readonly string[];
  readonly const?: unknown;
  readonly pattern?: string;
  readonly enum?: readonly unknown[];
  readonly minimum?: number;
  readonly format?: string;
  readonly required?: readonly string[];
  readonly properties?: Readonly<Record<string, JsonSchemaProp>>;
};

type TelemetrySchema = {
  readonly $schema: string;
  readonly $id: string;
  readonly type: string;
  readonly required: readonly string[];
  readonly properties: Readonly<Record<string, JsonSchemaProp>>;
};

const ISO_DATE_TIME_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

function matchesType(value: unknown, expected: string): boolean {
  if (expected === 'null') return value === null;
  if (expected === 'string') return typeof value === 'string';
  if (expected === 'boolean') return typeof value === 'boolean';
  if (expected === 'number') return typeof value === 'number' && Number.isFinite(value);
  if (expected === 'integer') return typeof value === 'number' && Number.isInteger(value);
  if (expected === 'object') return typeof value === 'object' && value !== null && !Array.isArray(value);
  if (expected === 'array') return Array.isArray(value);
  return false;
}

function validateProp(path: string, value: unknown, prop: JsonSchemaProp, errors: string[]): void {
  if (prop.const !== undefined && value !== prop.const) {
    errors.push(`${path}: expected const ${JSON.stringify(prop.const)}, got ${JSON.stringify(value)}`);
    return;
  }
  if (prop.type !== undefined) {
    const allowed = Array.isArray(prop.type) ? prop.type : [prop.type];
    if (!allowed.some((t) => matchesType(value, t))) {
      errors.push(`${path}: expected type ${allowed.join('|')}, got ${value === null ? 'null' : typeof value}`);
      return;
    }
  }
  if (value === null || value === undefined) return;

  if (typeof value === 'string') {
    if (prop.pattern && !new RegExp(prop.pattern).test(value)) {
      errors.push(`${path}: "${value}" does not match pattern ${prop.pattern}`);
    }
    if (prop.format === 'date-time') {
      if (!ISO_DATE_TIME_RE.test(value) || !Number.isFinite(Date.parse(value))) {
        errors.push(`${path}: "${value}" is not a valid RFC3339 date-time`);
      }
    }
    if (prop.format === 'uri') {
      try {
        const parsed = new URL(value);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          errors.push(`${path}: URI must use http(s) scheme`);
        }
      } catch {
        errors.push(`${path}: "${value}" is not a valid URI`);
      }
    }
  }

  if (typeof value === 'number' && prop.minimum !== undefined && value < prop.minimum) {
    errors.push(`${path}: ${value} is below minimum ${prop.minimum}`);
  }

  if (prop.enum && !prop.enum.includes(value)) {
    errors.push(`${path}: ${JSON.stringify(value)} not in enum [${prop.enum.join(', ')}]`);
  }

  if (typeof value === 'object' && !Array.isArray(value) && prop.properties) {
    const rec = value as Record<string, unknown>;
    for (const reqKey of prop.required ?? []) {
      if (!(reqKey in rec) || rec[reqKey] === undefined) {
        errors.push(`${path}.${reqKey}: required property missing`);
      }
    }
    for (const [k, subSchema] of Object.entries(prop.properties)) {
      if (k in rec && rec[k] !== undefined) {
        validateProp(`${path}.${k}`, rec[k], subSchema, errors);
      }
    }
  }
}

export function validateTelemetryV1(payload: unknown, schema: TelemetrySchema): string[] {
  const errors: string[] = [];
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return ['root: payload must be a JSON object'];
  }
  const rec = payload as Record<string, unknown>;
  for (const key of schema.required) {
    if (!(key in rec) || rec[key] === undefined) {
      errors.push(`${key}: required field missing`);
    }
  }
  for (const [key, propSchema] of Object.entries(schema.properties)) {
    if (key in rec && rec[key] !== undefined) {
      validateProp(key, rec[key], propSchema, errors);
    }
  }
  return errors;
}

function projectNormalizedToTelemetryV1(
  norm: NormalizedResult,
  opts: { readonly protocol: string; readonly generatedAt: string; readonly window: '24h_utc_completed' | '24h_rolling' },
): Record<string, unknown> {
  const group = norm.groups.find((g) => g.protocol === opts.protocol) ?? norm.groups[0];
  assert.ok(group, `Expected at least one normalized group for ${opts.protocol}`);
  const net = new Map((group.network ?? []).map((r) => [r.metric, r.value]));
  const total24h = net.get('tokens_24h') ?? 0;
  const cached24h = net.get('tokens_cached_24h') ?? null;
  const tokensIn =
    net.get('tokens_in_24h') ??
    net.get('tokens_uncached_24h') ??
    Math.max(0, total24h - (cached24h ?? 0));
  const tokensOut = net.get('tokens_out_24h') ?? 0;
  const requests24h = net.get('requests_24h') ?? 0;
  const settledUsd = net.get('spend_24h_usd') ?? net.get('volume_24h_usd') ?? null;
  const feesUsd = net.get('fees_24h_usd') ?? net.get('fees_usd') ?? null;

  return {
    schema: 'inference.watch/telemetry/v1',
    protocol: group.protocol,
    generated_at: norm.sourceTs ?? opts.generatedAt,
    window: opts.window,
    tokens_in_24h: tokensIn,
    tokens_out_24h: tokensOut,
    tokens_cached_24h: cached24h,
    requests_24h: requests24h,
    settled_usd_24h: settledUsd,
    protocol_fee_usd_24h: feesUsd,
    active_providers: null,
    models_url: null,
    attestation: { type: 'none', verifier_url: null },
  };
}

function validateServerJson(): void {
  const pkg = JSON.parse(readFileSync(PACKAGE_JSON_PATH, 'utf8')) as {
    name?: string;
    version?: string;
    mcpName?: string;
  };
  const manifest = JSON.parse(readFileSync(SERVER_JSON_PATH, 'utf8')) as {
    $schema?: string;
    name?: string;
    title?: string;
    description?: string;
    version?: string;
    websiteUrl?: string;
    repository?: { url?: string; source?: string };
    packages?: Array<{
      registryType?: string;
      identifier?: string;
      version?: string;
      transport?: { type?: string };
    }>;
    remotes?: Array<{ type?: string; url?: string }>;
  };

  assert.equal(
    manifest.$schema,
    'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json',
    'server.json must reference official 2025-12-11 MCP Registry schema',
  );
  assert.ok(
    typeof manifest.name === 'string' && /^[a-zA-Z0-9.-]+\/[a-zA-Z0-9._-]+$/.test(manifest.name),
    'server.json name must follow reverse-DNS namespace/server format',
  );
  assert.equal(manifest.name, pkg.mcpName, 'package.json mcpName must match server.json name');
  assert.ok(
    typeof manifest.title === 'string' && manifest.title.length >= 1 && manifest.title.length <= 100,
    'server.json title must be 1..100 chars',
  );
  assert.ok(
    typeof manifest.description === 'string' && manifest.description.length >= 1 && manifest.description.length <= 100,
    `server.json description must be 1..100 chars (got ${manifest.description?.length ?? 0})`,
  );
  assert.equal(manifest.version, pkg.version, 'server.json version must match package.json version');
  assert.ok(
    manifest.repository?.source === 'github' && manifest.repository?.url === 'https://github.com/theYahia/inferencewatch-adapters',
    'server.json repository must point to theYahia/inferencewatch-adapters',
  );
  assert.ok(
    Array.isArray(manifest.packages) &&
      manifest.packages.some(
        (p) =>
          p.registryType === 'npm' &&
          p.identifier === pkg.name &&
          p.version === pkg.version &&
          p.transport?.type === 'stdio',
      ),
    'server.json packages must include npm stdio package matching package.json',
  );
  assert.ok(
    Array.isArray(manifest.remotes) &&
      manifest.remotes.some(
        (r) => r.type === 'streamable-http' && r.url === 'https://inference.watch/api/mcp',
      ),
    'server.json remotes must include hosted streamable-http endpoint https://inference.watch/api/mcp',
  );
}

async function main(): Promise<void> {
  const schema = JSON.parse(readFileSync(SCHEMA_PATH, 'utf8')) as TelemetrySchema;
  assert.equal(schema.properties.schema?.const, 'inference.watch/telemetry/v1');

  const knownSlugs = new Set(PROTOCOLS.map((p) => p.slug));
  const ctx = { now: new Date('2027-01-02T00:00:00.000Z'), periodEnd: '2027-01-02T00:00:00.000Z' };

  // 1. Validate canonical telemetry-v1 payload (positive + negative cases)
  const validMalibuPayload = {
    schema: 'inference.watch/telemetry/v1',
    protocol: 'malibu',
    generated_at: '2027-01-01T11:42:11Z',
    window: '24h_utc_completed',
    window_end: '2027-01-01T00:00:00Z',
    tokens_in_24h: 3_000_000_000,
    tokens_out_24h: 300_000_000,
    tokens_cached_24h: 37_000_000_000,
    requests_24h: 330_000,
    settled_usd_24h: null,
    protocol_fee_usd_24h: null,
    active_providers: 12,
    models_url: 'https://x402.malibu.tech/v1/models',
    attestation: { type: 'intel-tdx', verifier_url: 'https://stats.malibu.tech/attestation' },
  };
  assert.deepEqual(validateTelemetryV1(validMalibuPayload, schema), [], 'Canonical telemetry-v1 payload must pass schema');

  const invalidPayloadErrors = validateTelemetryV1(
    {
      schema: 'wrong/v0',
      protocol: 'Bad_Slug!',
      generated_at: 'not-a-date',
      window: '7d_custom',
      tokens_in_24h: -5,
      tokens_out_24h: 10,
      requests_24h: 1,
      active_providers: 2.5,
      models_url: 'ftp://invalid.example',
      attestation: { type: 'unknown-tee' },
    },
    schema,
  );
  assert.ok(invalidPayloadErrors.length >= 8, `Expected >=8 schema violations on bad payload, got ${invalidPayloadErrors.length}`);

  // 2. Validate adapter outputs & projection conformance against specs/telemetry-v1.schema.json
  const malibuNorm = await malibuTelemetryAdapter.normalize(validMalibuPayload, ctx);
  const malibuProjected = projectNormalizedToTelemetryV1(malibuNorm, {
    protocol: 'malibu',
    generatedAt: ctx.now.toISOString(),
    window: '24h_utc_completed',
  });
  assert.deepEqual(validateTelemetryV1(malibuProjected, schema), [], 'Malibu adapter output conforms to telemetry-v1 schema');
  assert.equal(malibuProjected.settled_usd_24h, null, 'Null settled_usd_24h stays null (never synthetic 0)');

  const chutesNorm = await chutesLlmStatsAdapter.normalize(
    [
      {
        chute_id: 'ch_1',
        name: 'deepseek-ai/DeepSeek-V3.2',
        date: '2027-01-01',
        total_requests: 250_000,
        total_input_tokens: 90_000_000_000,
        total_output_tokens: 10_000_000_000,
        total_cached_tokens: 300_000_000_000,
        average_tps: 65,
        average_ttft: 0.42,
      },
    ],
    ctx,
  );
  const chutesProjected = projectNormalizedToTelemetryV1(chutesNorm, {
    protocol: 'chutes',
    generatedAt: ctx.now.toISOString(),
    window: '24h_utc_completed',
  });
  assert.deepEqual(validateTelemetryV1(chutesProjected, schema), [], 'Chutes adapter output conforms to telemetry-v1 schema');

  const surplusNorm = await surplusUsageAdapter.normalize(
    {
      daily: [
        {
          date: '2027-01-01',
          input_tokens: 100_000_000_000,
          output_tokens: 12_000_000_000,
          cache_tokens: 80_000_000_000,
          uncached_input_tokens: 20_000_000_000,
          requests: 420_000,
          buyer_micro: 12_500_000_000,
          direct_micro: 25_000_000_000,
          saved_micro: 12_500_000_000,
        },
      ],
    },
    ctx,
  );
  const surplusProjected = projectNormalizedToTelemetryV1(surplusNorm, {
    protocol: 'surplus',
    generatedAt: ctx.now.toISOString(),
    window: '24h_utc_completed',
  });
  assert.deepEqual(validateTelemetryV1(surplusProjected, schema), [], 'Surplus usage adapter output conforms to telemetry-v1 schema');

  const antseedNorm = await antseedSummaryAdapter.normalize(
    {
      data: {
        lifetime: { settled_usd: '500000.00', fees_usd: '20000.00', settles: 900000, buyers: 2000, sellers: 250, tokens_in: 4e11, tokens_out: 3e10, requests: 25000000 },
        windows: { '24h': { settled_usd: '12500.00', fees_usd: '500.00', settles: 18000, buyers: 320, sellers: 85, tokens_in: 12e9, tokens_out: 1.5e9, requests: 550000 } },
      },
      meta: { generated_at: '2027-01-02T00:00:00.000Z' },
    },
    ctx,
  );
  const antseedProjected = projectNormalizedToTelemetryV1(antseedNorm, {
    protocol: 'antseed',
    generatedAt: ctx.now.toISOString(),
    window: '24h_rolling',
  });
  assert.deepEqual(validateTelemetryV1(antseedProjected, schema), [], 'AntSeed summary adapter output conforms to telemetry-v1 schema');

  const blockrunStatsNorm = await blockrunStatsAdapter.normalize(
    { totalTx: 120000, tx24h: 4500, volumeUsd: 42000.5, updatedAt: 1798848000 },
    ctx,
  );
  assert.ok(knownSlugs.has(blockrunStatsNorm.groups[0]!.protocol));

  const blockrunCat = catalogAdapters.find((a) => a.id === 'catalog:blockrun');
  assert.ok(blockrunCat, 'catalog:blockrun registered');
  const blockrunCatNorm = await blockrunCat.normalize(
    {
      data: [
        { id: 'openai/gpt-5', pricing: { input: 2, output: 10 } },
        { id: 'minimax/music-2.5+', pricing: { per_track: 0.199 } },
        { id: 'elevenlabs/sound-effects', pricing: { per_generation: 0.05 } },
      ],
    },
    ctx,
  );
  assert.equal(blockrunCatNorm.groups[0]?.violations?.length ?? 0, 0, 'catalog:blockrun non-token pricing emits 0 unpriced violations');

  const malibuCatNorm = await malibuCatalogAdapter.normalize(
    { data: [{ id: 'claude-fable-5.1', context_length: 200000, x402: { inputUsdPerMillion: 10, outputUsdPerMillion: 50 } }] },
    ctx,
  );
  assert.equal(malibuCatNorm.groups[0]?.models?.length, 4);
  assert.ok(malibuCatNorm.groups[0]?.models?.some((m) => m.metric === 'is_tee' && m.value === 1));

  // 3. Validate Official MCP Registry server.json manifest
  validateServerJson();

  console.log('check:schema PASS (telemetry-v1 schema, 7 adapter normalizations, and Official MCP Registry server.json verified)');
}

await main();
