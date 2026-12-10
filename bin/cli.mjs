#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { runLeadPipeline } from '../src/pipeline.mjs';
import { startStdioMcpServer } from '../src/mcp.mjs';

const HELP = `skyroute-instagram-lead-generator — B2B Instagram Lead Discovery CLI & MCP Server

Usage:
  npx skyroute-instagram-lead-generator [options]
  npx skyroute-instagram-lead-generator --mcp

Options:
  --queries <csv>       Comma-separated search queries (default: "apify,rapidapi,n8n automation,web scraping")
  --hashtags <csv>      Comma-separated hashtags without # (default: "webscraping,aiagents,automation")
  --max-calls <n>       Max HTTP 200 API calls to spend (default: 55)
  --concurrency <n>     Parallel requests (1-5, default: 3)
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
    concurrency: 3,
    outDir: './out',
    apiKey: '',
    mcp: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') opts.help = true;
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

const isDirectRun =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;

if (isDirectRun) {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(HELP);
    process.exit(0);
  }
  if (opts.mcp) {
    startStdioMcpServer();
  } else {
    runLeadPipeline({
      ...opts,
      onProgress: (msg) => console.log(`[lead-gen] ${msg}`),
    }).then(
      (res) => {
        console.log(`\nDone! Discovered ${res.totalCandidates} handles -> Exported ${res.leads.length} qualified leads.`);
        console.log(`API Calls: ${res.stats.http200} HTTP 200 | ${res.stats.retries} retries | ${res.stats.failed} failed`);
        console.log(`CSV:    ${res.csvPath}`);
        console.log(`Report: ${res.reportPath}`);
      },
      (err) => {
        console.error(err.message);
        process.exit(1);
      }
    );
  }
}
