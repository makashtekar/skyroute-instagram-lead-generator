import readline from 'node:readline';
import { runLeadPipeline } from './pipeline.mjs';

const TOOL_DEF = {
  name: 'discover_instagram_leads',
  description:
    'Discover, enrich, and score B2B Instagram leads from niche search queries, hashtags, and post commenters using Sky Route API (no Instagram login or proxies required). Exports qualified_leads.csv and lead_report.md with personalized outreach drafts.',
  inputSchema: {
    type: 'object',
    properties: {
      queries: {
        type: 'array',
        items: { type: 'string' },
        description: 'Search keywords for search_ig (e.g. ["apify", "rapidapi", "n8n automation"])',
      },
      hashtags: {
        type: 'array',
        items: { type: 'string' },
        description: 'Hashtags without # (e.g. ["webscraping", "aiagents", "automation"])',
      },
      maxCalls: {
        type: 'number',
        description: 'Maximum HTTP 200 API calls to spend (default 55)',
      },
      outDir: {
        type: 'string',
        description: 'Optional directory path to save qualified_leads.csv and lead_report.md',
      },
    },
  },
};

export async function handleMcpMessage(msg) {
  const { id, method, params } = msg || {};

  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2025-03-26',
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'skyroute-instagram-lead-generator', version: '1.0.0' },
        instructions:
          'Call discover_instagram_leads with niche search queries and hashtags to build a scored B2B Instagram lead list using SKY_ROUTE_API_KEY.',
      },
    };
  }

  if (method === 'notifications/initialized') {
    return null;
  }

  if (method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: { tools: [TOOL_DEF] },
    };
  }

  if (method === 'tools/call') {
    const toolName = params?.name;
    if (toolName !== 'discover_instagram_leads') {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Unknown tool: ${toolName}` },
      };
    }

    try {
      const args = params?.arguments || {};
      const result = await runLeadPipeline({
        queries: args.queries,
        hashtags: args.hashtags,
        maxCalls: args.maxCalls || 55,
        outDir: args.outDir || '',
      });
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  stats: result.stats,
                  totalCandidates: result.totalCandidates,
                  topLeads: result.leads.slice(0, 15).map((l) => ({
                    score: l.score,
                    username: l.username,
                    fullName: l.fullName,
                    followers: l.followers,
                    publicEmail: l.publicEmail,
                    externalUrl: l.externalUrl,
                    sourceSignal: l.sourceSignal,
                    suggestedDm: l.outreach.dm,
                  })),
                  csvPath: result.csvPath,
                  reportPath: result.reportPath,
                },
                null,
                2
              ),
            },
          ],
        },
      };
    } catch (err) {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [{ type: 'text', text: err.message }],
        },
      };
    }
  }

  if (id !== undefined) {
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    };
  }
  return null;
}

export function startStdioMcpServer() {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const msg = JSON.parse(trimmed);
      const reply = await handleMcpMessage(msg);
      if (reply) process.stdout.write(`${JSON.stringify(reply)}\n`);
    } catch (err) {
      process.stdout.write(
        `${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: err.message } })}\n`
      );
    }
  });
}
