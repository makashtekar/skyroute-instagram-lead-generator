import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { csvCell, scoreLead, buildOutreachTemplates } from '../src/pipeline.mjs';
import { parseCliArgs, promptInteractiveOptions, DEFAULT_QUERIES, DEFAULT_HASHTAGS } from '../bin/cli.mjs';
import { handleMcpMessage } from '../src/mcp.mjs';

test('scoreLead scores high-intent automation builders accurately', () => {
  const { score, matchedSignals } = scoreLead({
    username: 'n8n_agency_dev',
    fullName: 'Alex | AI Automation Agency',
    biography: 'Building Python scrapers & n8n agents. hello@alexdev.io',
    followers: 4200,
    publicEmail: 'hello@alexdev.io',
    externalUrl: 'https://alexdev.io',
    isBusiness: true,
  });
  assert.equal(score, 10);
  assert.ok(matchedSignals.includes('builder/automation keywords'));
  assert.ok(matchedSignals.includes('agency/founder role'));
});

test('csvCell escapes commas, quotes, and newlines per RFC 4180', () => {
  assert.equal(csvCell('hello, "world"\nline2'), '"hello, ""world"" line2"');
});

test('parseCliArgs parses -i, --mcp, --queries, and --max-calls', () => {
  const opts = parseCliArgs(['-i', '--mcp', '--queries', 'apify,n8n', '--max-calls', '40']);
  assert.equal(opts.interactive, true);
  assert.equal(opts.mcp, true);
  assert.deepEqual(opts.queries, ['apify', 'n8n']);
  assert.equal(opts.maxCalls, 40);
});

test('promptInteractiveOptions keeps defaults on Enter and overrides on input', async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  const base = parseCliArgs(['--key', 'sra_live_test']);
  const promise = promptInteractiveOptions(base, { input, output });
  for (const line of ['\n', 'fitness,yoga\n', '30\n', '\n', './custom-out\n']) {
    await new Promise((r) => setTimeout(r, 5));
    input.write(line);
  }
  input.end();
  const res = await promise;
  assert.deepEqual(res.queries, DEFAULT_QUERIES);
  assert.deepEqual(res.hashtags, ['fitness', 'yoga']);
  assert.equal(res.maxCalls, 30);
  assert.equal(res.concurrency, 2);
  assert.equal(res.outDir, './custom-out');
});

test('MCP server handles initialize and tools/list', async () => {
  const initRes = await handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'initialize' });
  assert.equal(initRes.result.serverInfo.name, 'skyroute-instagram-lead-generator');

  const listRes = await handleMcpMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.equal(listRes.result.tools[0].name, 'discover_instagram_leads');
});

test('buildOutreachTemplates includes 200 free calls offer', () => {
  const { dm } = buildOutreachTemplates({ username: 'dev_test', fullName: 'Sam', matchedSignals: [] });
  assert.ok(dm.includes('200 free HTTP 200 calls'));
});
