# inference.watch MCP Server

Zero-dependency, keyless Model Context Protocol (MCP) server for live decentralized AI market intelligence, protocol fees, on-chain settlement telemetry, and cross-venue model price spreads across 55 networks.

## Option 1: Local stdio MCP Server (Zero Dependencies, Node >= 22.18)

Runs all 74 keyless adapters directly from your machine — no API keys, no npm install required at runtime:

```bash
git clone https://github.com/theYahia/inferencewatch-adapters.git
cd inferencewatch-adapters
node mcp/server.ts
```

### Claude Code / Cursor / Windsurf config (`mcp.json`)

```json
{
  "mcpServers": {
    "inference-watch": {
      "command": "node",
      "args": ["/absolute/path/to/inferencewatch-adapters/mcp/server.ts"]
    }
  }
}
```

### Tools Exposed

| Tool | Description |
| :--- | :--- |
| `list_networks` | Query all 55 tracked DeAI networks by chain or name with Verifiability Stage (`0–2`) and token value-capture classification |
| `run_adapter` | Execute any of the 74 keyless adapters live (e.g. `subnet:taostats` on Bittensor Finney L1, `settlement:antseed-summary`, `fees:defillama-venice`, `market:akash-gpu`, `market:surplus`) |
| `get_live_market_routes` | Fetch live cross-network per-1M token model pricing, spreads, and hardware TEE-verified routes |
| `get_live_onchain_pulse` | Fetch live multi-chain head blocks and recent settlement activity across Base, Solana, Akash, Bittensor, Arbitrum, and NEAR |

## Official MCP Registry Manifest

- **Manifest:** [`server.json`](../server.json) (`io.github.theYahia/inferencewatch-adapters`, schema `2025-12-11`) — lists both the local zero-dependency `stdio` package (`@inference-watch/adapters`) and the hosted read-only `streamable-http` remote (`https://inference.watch/api/mcp`).

## Option 2: Hosted Remote MCP Server (Free, Read-Only)

If you prefer not to clone locally, connect directly to our hosted read-only Streamable HTTP MCP endpoint:

- **Endpoint:** `https://inference.watch/api/mcp`
- **Agent Discovery (`llms.txt`):** `https://inference.watch/llms.txt`
- **Live Routes JSON:** `https://inference.watch/api/v1/routes`
- **Claude Code Status Line Skill:** `https://inference.watch/statusline/skill.md`
