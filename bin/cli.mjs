#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import readline from 'node:readline/promises';
import { pathToFileURL } from 'node:url';
import { runLeadPipeline } from '../src/pipeline.mjs';
import { startStdioMcpServer } from '../src/mcp.mjs';

export const DEFAULT_QUERIES = ['apify', 'rapidapi', 'n8n automation', 'web scraping'];
export const DEFAULT_HASHTAGS = ['webscraping', 'aiagents', 'automation'];

const HELP = `skyroute-instagram-lead-generator — B2B Instagram Lead Discovery CLI & MCP Server

Usage:
  npx skyroute-instagram-lead-generator [options]
  npx skyroute-instagram-lead-generator -i
  npx skyroute-instagram-lead-generator --mcp

Options:
  -i, --interactive     Interactively customize queries, hashtags, budget, and output dir (Enter keeps default)
  --queries <csv>       Comma-separated search queries (default: "apify,rapidapi,n8n automation,web scraping")
  --hashtags <csv>      Comma-separated hashtags without # (default: "webscraping,aiagents,automation")
  --max-calls <n>       Max HTTP 200 API calls to spend (default: 55)
  --concurrency <n>     Parallel requests (1-5, default: 2)
  --out-dir <dir>       Output directory for qualified_leads.csv & lead_report.md (default: ./out)
  --key <api_key>       Sky Route API key (or set SKY_ROUTE_API_KEY env var)
  --mcp                 Start as a stdio MCP server (for Claude, Cursor, Gemini CLI)
  -h, --help            Show this help message

Get 200 free HTTP 200 calls at https://skyrouteapi.com/register`;

export function parseCliArgs(argv) {
  const opts = {
    queries: null,
    hashtags: null,
    maxCalls: 55,
    concurrency: 2,
    outDir: './out',
    apiKey: '',
    interactive: false,
    mcp: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') opts.help = true;
    else if (a === '-i' || a === '--interactive') opts.interactive = true;
    else if (a === '--mcp') opts.mcp = true;
    else if (a === '--queries' && argv[i + 1]) opts.queries = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--hashtags' && argv[i + 1]) opts.hashtags = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--max-calls' && argv[i + 1]) opts.maxCalls = Number(argv[++i]);
    else if (a === '--concurrency' && argv[i + 1]) opts.concurrency = Number(argv[++i]);
    else if (a === '--out-dir' && argv[i + 1]) opts.outDir = argv[++i];
    else if (a === '--key' && argv[i + 1]) opts.apiKey = argv[++i];
  }
  return opts;
}

export async function promptInteractiveOptions(baseOpts, { input = process.stdin, output = process.stdout } = {}) {
  const rl = readline.createInterface({ input, output });
  try {
    const defaultQueriesStr = (baseOpts.queries || DEFAULT_QUERIES).join(',');
    const defaultHashtagsStr = (baseOpts.hashtags || DEFAULT_HASHTAGS).join(',');

    const qAns = (await rl.question(`Search queries (comma-separated) [${defaultQueriesStr}]: `)).trim();
    const hAns = (await rl.question(`Hashtags without # (comma-separated) [${defaultHashtagsStr}]: `)).trim();
    const mAns = (await rl.question(`Max HTTP 200 API calls [${baseOpts.maxCalls}]: `)).trim();
    const cAns = (await rl.question(`Concurrency 1-5 [${baseOpts.concurrency}]: `)).trim();
    const oAns = (await rl.question(`Output directory [${baseOpts.outDir}]: `)).trim();

    let apiKey = baseOpts.apiKey || process.env.SKY_ROUTE_API_KEY || '';
    if (!apiKey) {
      apiKey = (await rl.question('Sky Route API key (SKY_ROUTE_API_KEY): ')).trim();
    }

    return {
      ...baseOpts,
      queries: (qAns || defaultQueriesStr).split(',').map((s) => s.trim()).filter(Boolean),
      hashtags: (hAns || defaultHashtagsStr).split(',').map((s) => s.trim().replace(/^#/, '')).filter(Boolean),
      maxCalls: mAns ? Number(mAns) : baseOpts.maxCalls,
      concurrency: cAns ? Number(cAns) : baseOpts.concurrency,
      outDir: oAns || baseOpts.outDir,
      apiKey,
    };
  } finally {
    rl.close();
  }
}

const isDirectRun =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;

if (isDirectRun) {
  let opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(HELP);
    process.exit(0);
  }
  if (opts.mcp) {
    startStdioMcpServer();
  } else {
    (async () => {
      if (opts.interactive) {
        opts = await promptInteractiveOptions(opts);
      }
      const res = await runLeadPipeline({
        ...opts,
        onProgress: (msg) => console.log(`[lead-gen] ${msg}`),
      });
      console.log(`\nDone! Discovered ${res.totalCandidates} handles -> Exported ${res.leads.length} qualified leads.`);
      console.log(`API Calls: ${res.stats.http200} HTTP 200 | ${res.stats.retries} retries | ${res.stats.failed} failed`);
      console.log(`CSV:    ${res.csvPath}`);
      console.log(`Report: ${res.reportPath}`);
    })().catch((err) => {
      console.error(err.message);
      process.exit(1);
    });
  }
}
