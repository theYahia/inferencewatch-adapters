// Subnet adapter: keyless on-chain Bittensor Finney L1 RPC over tracked AI inference subnets.
//
// Replaces the key-gated taostats placeholder with direct Substrate JSON-RPC calls against
// Bittensor's public Finney entrypoint (`chain_getHeader` + `SubnetInfoRuntimeApi_get_dynamic_info`
// + `SubnetInfoRuntimeApi_get_subnet_info_v2`), decoding frozen SCALE structs without external
// dependencies. Keeps `id: 'subnet:taostats'` so existing collector status history transitions
// cleanly from unconfigured to healthy without leaving an orphan row.

import { fetchRaw } from '../http.ts';
import type { Adapter, AdapterContext, NetworkRow, NormalizedResult, ProtocolPayload } from './types.ts';

const FINNEY_RPC = 'https://entrypoint-finney.opentensor.ai:443';
const RAO_PER_TAO = 1e9;
const BLOCKS_PER_DAY = 7_200; // 12-second Bittensor block time

type TrackedSubnet = {
  readonly netuid: number;
  readonly protocolSlug: string | null;
};

const TRACKED_SUBNETS: readonly TrackedSubnet[] = [
  { netuid: 64, protocolSlug: 'chutes' },
  { netuid: 4, protocolSlug: 'targon' },
  { netuid: 53, protocolSlug: 'engy' },
  { netuid: 28, protocolSlug: 'saygm' },
  { netuid: 51, protocolSlug: 'lium' },
  { netuid: 95, protocolSlug: 'actual' },
  { netuid: 90, protocolSlug: 'kubetee' },
  { netuid: 92, protocolSlug: 'reax' },
  { netuid: 96, protocolSlug: 'verathos' },
  { netuid: 132, protocolSlug: 'kitani' },
];

type JsonRpcBatchItem = {
  readonly id?: string;
  readonly result?: unknown;
  readonly error?: { readonly code?: number; readonly message?: string };
};

type DecodedDynamic = {
  readonly netuid: number;
  readonly name: string;
  readonly taoIn: number;
  readonly alphaIn: number;
  readonly alphaOut: number;
  readonly taoPerDay: number;
  readonly alphaPriceTao: number | null;
};

type DecodedSubnetInfo = {
  readonly netuid: number;
  readonly subnetworkN: number;
  readonly maxAllowedUids: number;
};

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith('0x') ? hex.slice(2) : hex;
  if (clean.length % 2 !== 0) throw new Error('finney: odd-length hex payload');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function u16LeHex(n: number): string {
  const lo = (n & 0xff).toString(16).padStart(2, '0');
  const hi = ((n >> 8) & 0xff).toString(16).padStart(2, '0');
  return `0x${lo}${hi}`;
}

function readCompactBigInt(buf: Uint8Array, pos: number): { value: bigint; next: number } {
  if (pos >= buf.length) throw new Error('finney: unexpected EOF reading SCALE compact');
  const b0 = buf[pos]!;
  const mode = b0 & 0x03;
  if (mode === 0) {
    return { value: BigInt(b0 >> 2), next: pos + 1 };
  }
  if (mode === 1) {
    if (pos + 2 > buf.length) throw new Error('finney: truncated SCALE compact u16');
    const raw = (buf[pos]! | (buf[pos + 1]! << 8)) >>> 2;
    return { value: BigInt(raw), next: pos + 2 };
  }
  if (mode === 2) {
    if (pos + 4 > buf.length) throw new Error('finney: truncated SCALE compact u32');
    const raw =
      (buf[pos]! | (buf[pos + 1]! << 8) | (buf[pos + 2]! << 16) | (buf[pos + 3]! << 24)) >>> 2;
    return { value: BigInt(raw), next: pos + 4 };
  }
  const nbytes = (b0 >> 2) + 4;
  if (pos + 1 + nbytes > buf.length) throw new Error('finney: truncated SCALE compact bigint');
  let val = 0n;
  for (let i = nbytes - 1; i >= 0; i -= 1) {
    val = (val << 8n) | BigInt(buf[pos + 1 + i]!);
  }
  return { value: val, next: pos + 1 + nbytes };
}

function readCompactU8Vec(buf: Uint8Array, pos: number): { text: string; next: number } {
  const lenRes = readCompactBigInt(buf, pos);
  const length = Number(lenRes.value);
  let cur = lenRes.next;
  const bytes = new Uint8Array(length);
  for (let i = 0; i < length; i += 1) {
    const ch = readCompactBigInt(buf, cur);
    bytes[i] = Number(ch.value & 0xffn);
    cur = ch.next;
  }
  return { text: new TextDecoder().decode(bytes), next: cur };
}

/**
 * Decode `Option<DynamicInfo>` returned by `SubnetInfoRuntimeApi_get_dynamic_info`
 * (frozen struct cf677afa654c96a6 in opentensor/subtensor).
 */
export function decodeDynamicInfoHex(hex: string): DecodedDynamic | null {
  const buf = hexToBytes(hex);
  if (buf.length === 0 || buf[0] === 0) return null;
  let pos = 1; // Option::Some
  const netuid = readCompactBigInt(buf, pos);
  pos = netuid.next;
  pos += 64; // owner_hotkey (32) + owner_coldkey (32)
  const name = readCompactU8Vec(buf, pos);
  pos = name.next;
  const symbol = readCompactU8Vec(buf, pos);
  pos = symbol.next;
  pos = readCompactBigInt(buf, pos).next; // tempo
  pos = readCompactBigInt(buf, pos).next; // last_step
  pos = readCompactBigInt(buf, pos).next; // blocks_since_last_step
  pos = readCompactBigInt(buf, pos).next; // emission
  const alphaIn = readCompactBigInt(buf, pos);
  pos = alphaIn.next;
  const alphaOut = readCompactBigInt(buf, pos);
  pos = alphaOut.next;
  const taoIn = readCompactBigInt(buf, pos);
  pos = taoIn.next;
  pos = readCompactBigInt(buf, pos).next; // alpha_out_emission
  pos = readCompactBigInt(buf, pos).next; // alpha_in_emission
  const taoInEm = readCompactBigInt(buf, pos);

  const taoInNum = Number(taoIn.value) / RAO_PER_TAO;
  const alphaInNum = Number(alphaIn.value) / RAO_PER_TAO;
  const alphaOutNum = Number(alphaOut.value) / RAO_PER_TAO;
  const taoPerDay = (Number(taoInEm.value) * BLOCKS_PER_DAY) / RAO_PER_TAO;

  return {
    netuid: Number(netuid.value),
    name: name.text.trim(),
    taoIn: Number(taoInNum.toFixed(4)),
    alphaIn: Number(alphaInNum.toFixed(4)),
    alphaOut: Number(alphaOutNum.toFixed(4)),
    taoPerDay: Number(taoPerDay.toFixed(4)),
    alphaPriceTao: alphaInNum > 0 ? Number((taoInNum / alphaInNum).toFixed(6)) : null,
  };
}

/**
 * Decode `Option<SubnetInfov2>` returned by `SubnetInfoRuntimeApi_get_subnet_info_v2`.
 * Fields: netuid, rho, kappa, difficulty, immunity_period, max_allowed_validators,
 * min_allowed_weights, max_weights_limit, scaling_law_power, subnetwork_n, max_allowed_uids.
 */
export function decodeSubnetInfoV2Hex(hex: string): DecodedSubnetInfo | null {
  const buf = hexToBytes(hex);
  if (buf.length === 0 || buf[0] === 0) return null;
  let pos = 1; // Option::Some
  const vals: number[] = [];
  for (let i = 0; i < 11; i += 1) {
    const r = readCompactBigInt(buf, pos);
    vals.push(Number(r.value));
    pos = r.next;
  }
  return {
    netuid: vals[0]!,
    subnetworkN: vals[9]!,
    maxAllowedUids: vals[10]!,
  };
}

function buildRpcBatchBody(): string {
  const batch: Array<Record<string, unknown>> = [
    { jsonrpc: '2.0', id: 'head', method: 'chain_getHeader', params: [] },
  ];
  for (const s of TRACKED_SUBNETS) {
    const param = u16LeHex(s.netuid);
    batch.push({
      jsonrpc: '2.0',
      id: `dyn:${s.netuid}`,
      method: 'state_call',
      params: ['SubnetInfoRuntimeApi_get_dynamic_info', param],
    });
    batch.push({
      jsonrpc: '2.0',
      id: `info:${s.netuid}`,
      method: 'state_call',
      params: ['SubnetInfoRuntimeApi_get_subnet_info_v2', param],
    });
  }
  return JSON.stringify(batch);
}

export const taostatsSubnetAdapter: Adapter = {
  id: 'subnet:taostats',
  protocol: 'bittensor-subnets',
  adapterClass: 'subnet',
  version: '2.0.0',
  endpoint: FINNEY_RPC,
  cadenceMinutes: 30,
  limitations: [
    'Reads on-chain Bittensor Finney L1 state directly via keyless Substrate JSON-RPC (no taostats API key needed).',
    `Covers tracked AI inference subnets: ${TRACKED_SUBNETS.map((s) => `SN${s.netuid}`).join(', ')}.`,
    'staked_usd is derived in lib/derive.ts as staked_tao * price_usd(TAO); registered UIDs reflect subnetwork_n (miners + validators).',
  ],

  async fetch(_ctx: AdapterContext) {
    const res = await fetchRaw(FINNEY_RPC, {
      method: 'POST',
      timeoutMs: 25_000,
      retries: 1,
      headers: { 'content-type': 'application/json' },
      body: buildRpcBatchBody(),
    });
    if (!res.ok) return { res, data: null };
    try {
      const parsed: unknown = JSON.parse(res.body);
      if (!Array.isArray(parsed)) {
        return { res: { ...res, ok: false, error: 'finney: expected JSON-RPC batch array' }, data: null };
      }
      return { res, data: parsed };
    } catch {
      return { res: { ...res, ok: false, error: 'finney: invalid JSON response' }, data: null };
    }
  },

  normalize(data): NormalizedResult {
    if (!Array.isArray(data)) {
      throw new Error('finney: missing JSON-RPC batch payload');
    }
    const byId = new Map<string, unknown>();
    for (const item of data as readonly JsonRpcBatchItem[]) {
      if (item && typeof item.id === 'string' && !item.error) {
        byId.set(item.id, item.result);
      }
    }

    const headObj = byId.get('head') as { number?: string } | undefined;
    const headBlock =
      headObj && typeof headObj.number === 'string' ? Number.parseInt(headObj.number, 16) : null;

    let totalTaoLocked = 0;
    let totalTaoPerDay = 0;
    let totalRegisteredUids = 0;
    let decodedSubnets = 0;

    const groups: ProtocolPayload[] = [];

    for (const subnet of TRACKED_SUBNETS) {
      const dynHex = byId.get(`dyn:${subnet.netuid}`);
      const infoHex = byId.get(`info:${subnet.netuid}`);
      const dyn = typeof dynHex === 'string' ? decodeDynamicInfoHex(dynHex) : null;
      const info = typeof infoHex === 'string' ? decodeSubnetInfoV2Hex(infoHex) : null;
      if (!dyn && !info) continue;

      decodedSubnets += 1;
      if (dyn) {
        totalTaoLocked += dyn.taoIn;
        totalTaoPerDay += dyn.taoPerDay;
      }
      if (info) {
        totalRegisteredUids += info.subnetworkN;
      }

      if (subnet.protocolSlug) {
        const subRows: NetworkRow[] = [];
        if (dyn) {
          subRows.push({
            metric: 'subnet_tao_locked',
            value: dyn.taoIn,
            unit: 'count',
            dataClass: 'observed',
          });
          subRows.push({
            metric: 'subnet_emissions_tao_24h',
            value: dyn.taoPerDay,
            unit: 'count',
            dataClass: 'observed',
          });
          if (dyn.alphaPriceTao !== null) {
            subRows.push({
              metric: 'subnet_alpha_price_tao',
              value: dyn.alphaPriceTao,
              unit: 'count',
              dataClass: 'observed',
            });
          }
        }
        if (info) {
          subRows.push({
            metric: 'subnet_registered_uids',
            value: info.subnetworkN,
            unit: 'count',
            dataClass: 'observed',
          });
        }
        if (subRows.length > 0) {
          groups.push({ protocol: subnet.protocolSlug, network: subRows });
        }
      }
    }

    if (decodedSubnets === 0) {
      throw new Error('finney: zero subnets decoded from state_call batch');
    }

    const aggRows: NetworkRow[] = [
      {
        metric: 'staked_tao',
        value: Number(totalTaoLocked.toFixed(2)),
        unit: 'count',
        dataClass: 'observed',
      },
      {
        metric: 'emissions_tao_24h',
        value: Number(totalTaoPerDay.toFixed(2)),
        unit: 'count',
        dataClass: 'observed',
      },
      {
        metric: 'active_sellers',
        value: totalRegisteredUids,
        unit: 'count',
        dataClass: 'observed',
      },
      {
        metric: 'subnets_tracked',
        value: decodedSubnets,
        unit: 'count',
        dataClass: 'observed',
      },
    ];
    if (headBlock !== null && Number.isFinite(headBlock)) {
      aggRows.push({
        metric: 'head_block',
        value: headBlock,
        unit: 'count',
        dataClass: 'observed',
      });
    }

    groups.unshift({ protocol: 'bittensor-subnets', network: aggRows });
    return { groups };
  },
};
