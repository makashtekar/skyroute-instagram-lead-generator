import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_BASE_URL = 'https://api.skyrouteapi.com/v1';

const BUILDER_RE = /\b(api|apis|scraper|scraping|automation|automate|n8n|make\.com|zapier|apify|rapidapi|ai|agent|agents|saas|dev|developer|python|node|nodejs|typescript|code|software|nocode|workflow|bot|bots)\b/i;
const BUYER_RE = /\b(agency|founder|ceo|co-founder|cofounder|growth|marketing|data|analytics|cto|engineer|freelance|consultant|studio|labs)\b/i;
const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;

export function csvCell(val) {
  const s = String(val ?? '').replace(/\r?\n/g, ' ').trim();
  return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function scoreLead(profile) {
  let score = 0;
  const text = `${profile.username || ''} ${profile.fullName || ''} ${profile.biography || ''} ${profile.category || ''}`;
  const matchedSignals = [];

  if (BUILDER_RE.test(text)) {
    score += 3;
    matchedSignals.push('builder/automation keywords');
  }
  if (BUYER_RE.test(text)) {
    score += 2;
    matchedSignals.push('agency/founder role');
  }
  if (profile.publicEmail || profile.externalUrl) {
    score += 2;
    matchedSignals.push('public contact/link');
  }
  const followers = Number(profile.followers || 0);
  if (followers >= 500 && followers <= 100000) {
    score += 2;
    matchedSignals.push('sweet-spot audience (500-100k)');
  } else if (followers > 100000) {
    score += 1;
    matchedSignals.push('large account (>100k)');
  }
  if (profile.isVerified || profile.isBusiness) {
    score += 1;
    matchedSignals.push('verified/business');
  }

  return {
    score: Math.min(10, Math.max(1, score)),
    matchedSignals,
  };
}

export function buildOutreachTemplates(lead) {
  const name = lead.fullName ? lead.fullName.split(' ')[0] : `@${lead.username}`;
  const contextHook = lead.sourceSignal?.includes('comment')
    ? `saw your comment on ${lead.sourceDetail || 'an automation post'}`
    : lead.matchedSignals?.includes('builder/automation keywords')
      ? `came across your work around automation/APIs`
      : `noticed your profile (@${lead.username})`;

  const dm = `Hey ${name} — ${contextHook}. Quick heads-up: if you ever pull public Instagram data (profiles, Reels, comments, hashtags) via RapidAPI or Apify, we built Sky Route API (https://skyrouteapi.com) with 200 free HTTP 200 calls on signup (no card) and $0.00 billing on 429/5xx errors ($49/mo for 50k calls direct). Happy to share a key if you want to benchmark it!`;

  const emailSubject = `Cut your Instagram API / scraping cost ($0.00 on failed calls)`;
  const emailBody = `Hi ${name},\n\nI ${contextHook} and thought this might save you time or proxy spend.\n\nWe built Sky Route API (https://skyrouteapi.com) — an unauthenticated Instagram Data REST API & Remote MCP Server (19 endpoints, zero login or proxies needed).\n\n- 200 free HTTP 200 calls on signup (no credit card): https://skyrouteapi.com/register\n- Zero-Charge Guarantee: upstream 429s, timeouts, or 5xx errors cost $0.00\n- Direct pricing: $15/mo (5k calls) or $49/mo (50k calls — ~$0.00098/call)\n- CLI / SDK: npx skyroute-instagram\n\nBest,\nSky Route API`;

  return { dm, emailSubject, emailBody };
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function runWithConcurrency(items, concurrency, fn) {
  const results = new Array(items.length);
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const i = idx++;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length || 1) }, worker));
  return results;
}

function walkObjects(node, visitor, seen = new Set()) {
  if (!node || typeof node !== 'object' || seen.has(node)) return;
  seen.add(node);
  if (Array.isArray(node)) {
    for (const item of node) walkObjects(item, visitor, seen);
    return;
  }
  visitor(node);
  for (const val of Object.values(node)) walkObjects(val, visitor, seen);
}

function extractUserRecord(node) {
  if (!node || typeof node !== 'object') return null;
  const username = node.username || node.user?.username;
  if (!username || typeof username !== 'string') return null;
  const bio = node.biography || node.bio || '';
  const emailMatch = bio.match(EMAIL_RE);
  return {
    username: username.toLowerCase(),
    userId: String(node.pk || node.id || node.user_id || ''),
    fullName: node.full_name || node.fullName || '',
    biography: bio,
    followers: Number(node.follower_count ?? node.followers ?? node.edge_followed_by?.count ?? 0),
    following: Number(node.following_count ?? node.following ?? node.edge_follow?.count ?? 0),
    externalUrl: node.external_url || node.externalUrl || '',
    publicEmail: node.public_email || node.business_email || (emailMatch ? emailMatch[0] : ''),
    isVerified: Boolean(node.is_verified),
    isBusiness: Boolean(node.is_business || node.is_professional_account),
    category: node.category || node.category_name || '',
  };
}

export async function runLeadPipeline(options = {}) {
  const apiKey = options.apiKey || process.env.SKY_ROUTE_API_KEY || '';
  if (!apiKey) {
    throw new Error('Missing SKY_ROUTE_API_KEY. Get 200 free calls at https://skyrouteapi.com/register');
  }

  const baseUrl = (options.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const queries = options.queries?.length ? options.queries : ['apify', 'rapidapi', 'n8n automation', 'web scraping'];
  const hashtags = options.hashtags?.length ? options.hashtags : ['webscraping', 'aiagents', 'automation'];
  const maxCalls = Number(options.maxCalls || 55);
  const concurrency = Math.max(1, Math.min(5, Number(options.concurrency || 2)));
  const outDir = options.outDir || '';
  const log = options.onProgress || (() => {});

  const stats = { http200: 0, failed: 0, retries: 0 };

  async function apiCall(endpoint, params = {}) {
    if (stats.http200 >= maxCalls) return null;
    const url = new URL(`${baseUrl}/${endpoint}`);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    }
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(url, {
          headers: { 'X-API-Key': apiKey, 'Accept': 'application/json' },
          signal: AbortSignal.timeout(20000),
        });
        if (res.status === 503 || res.status === 429) {
          stats.retries++;
          await sleep(1500 * (attempt + 1));
          continue;
        }
        if (!res.ok) {
          stats.failed++;
          return null;
        }
        const json = await res.json();
        stats.http200++;
        return json;
      } catch {
        stats.retries++;
        await sleep(1000 * (attempt + 1));
      }
    }
    stats.failed++;
    return null;
  }

  // Map username -> candidate metadata
  const candidates = new Map();
  const postTargets = [];

  function upsertCandidate(rec, sourceSignal, sourceDetail = '') {
    if (!rec?.username) return;
    const prev = candidates.get(rec.username) || {};
    candidates.set(rec.username, {
      ...prev,
      ...Object.fromEntries(Object.entries(rec).filter(([, v]) => v !== '' && v !== 0 && v !== false)),
      username: rec.username,
      sourceSignal: prev.sourceSignal || sourceSignal,
      sourceDetail: prev.sourceDetail || sourceDetail,
    });
  }

  // Stage 1: Seed Discovery
  log(`Stage 1: Searching ${queries.length} queries and ${hashtags.length} hashtags...`);
  const seedSearchRes = await runWithConcurrency(queries, concurrency, (q) => apiCall('search_ig.php', { search_query: q }));
  seedSearchRes.forEach((res, i) => {
    walkObjects(res, (obj) => {
      const u = extractUserRecord(obj);
      if (u) upsertCandidate(u, 'search_ig', queries[i]);
    });
  });

  const hashtagRes = await runWithConcurrency(hashtags, concurrency, (tag) => apiCall('search_hashtag.php', { hashtag: tag.replace(/^#/, '') }));
  hashtagRes.forEach((res, i) => {
    walkObjects(res, (obj) => {
      const u = extractUserRecord(obj);
      if (u) upsertCandidate(u, 'hashtag_post', `#${hashtags[i]}`);
      const code = obj.code || obj.shortcode;
      if (code && postTargets.length < 10) {
        postTargets.push({ code: String(code), source: `#${hashtags[i]}` });
      }
    });
  });

  log(`Stage 1 complete: ${candidates.size} raw handles, ${postTargets.length} post shortcodes.`);

  // Stage 2: Post & Commenter Mining
  const seedHandles = [...candidates.keys()].slice(0, 6);
  log(`Stage 2: Mining posts from ${seedHandles.length} seed accounts and comments from ${Math.min(5, postTargets.length)} posts...`);

  const seedPosts = await runWithConcurrency(seedHandles, concurrency, (username) => apiCall('get_ig_user_posts.php', { username }));
  seedPosts.forEach((res, i) => {
    const uname = seedHandles[i];
    walkObjects(res, (obj) => {
      const u = extractUserRecord(obj);
      if (u) upsertCandidate(u, u.username === uname ? 'seed_profile' : 'post_tag', `@${uname}`);
      const code = obj.code || obj.shortcode;
      if (code && postTargets.length < 14) {
        postTargets.push({ code: String(code), source: `@${uname}` });
      }
    });
  });

  const commentTargets = postTargets.slice(0, 5);
  const commentsRes = await runWithConcurrency(commentTargets, concurrency, (p) => apiCall('get_media_comments.php', { media_code: p.code }));
  commentsRes.forEach((res, i) => {
    const src = commentTargets[i];
    walkObjects(res, (obj) => {
      if (obj.text && obj.user?.username) {
        const u = extractUserRecord(obj.user);
        if (u) upsertCandidate(u, 'post_comment', src.source);
      }
    });
  });

  // Similar accounts for top 2 seed handles with userId
  const similarTargets = [...candidates.values()].filter((c) => c.userId).slice(0, 2);
  const similarRes = await runWithConcurrency(similarTargets, concurrency, (c) => apiCall('get_ig_similar_accounts.php', { user_id: c.userId }));
  similarRes.forEach((res, i) => {
    walkObjects(res, (obj) => {
      const u = extractUserRecord(obj);
      if (u) upsertCandidate(u, 'similar_account', `@${similarTargets[i].username}`);
    });
  });

  log(`Stage 2 complete: ${candidates.size} total unique candidate handles.`);

  // Stage 3: Enrich un-enriched high-potential candidates (within remaining maxCalls budget)
  const remainingBudget = Math.max(0, maxCalls - stats.http200);
  const toEnrich = [...candidates.values()]
    .filter((c) => !c.biography && !c.followers)
    .slice(0, Math.min(24, remainingBudget));

  log(`Stage 3: Enriching ${toEnrich.length} candidate profiles (concurrency=${concurrency})...`);
  await runWithConcurrency(toEnrich, concurrency, async (cand) => {
    const res = await apiCall('get_ig_user_posts.php', { username: cand.username });
    if (!res) return;
    walkObjects(res, (obj) => {
      const u = extractUserRecord(obj);
      if (u && u.username === cand.username) {
        upsertCandidate(u, cand.sourceSignal, cand.sourceDetail);
      }
    });
  });

  // Stage 4: Score, rank, and generate outreach
  const scoredLeads = [...candidates.values()]
    .map((lead) => {
      const { score, matchedSignals } = scoreLead(lead);
      const outreach = buildOutreachTemplates({ ...lead, matchedSignals });
      return { ...lead, score, matchedSignals, outreach };
    })
    .sort((a, b) => b.score - a.score || (b.followers || 0) - (a.followers || 0));

  const qualified = scoredLeads.filter((l) => l.score >= 3).slice(0, 25);
  const finalLeads = qualified.length >= 10 ? qualified : scoredLeads.slice(0, 20);

  const csvHeader = 'score,username,full_name,followers,public_email,external_url,source_signal,matched_signals,biography';
  const csvRows = finalLeads.map((l) =>
    [
      l.score,
      l.username,
      l.fullName,
      l.followers || 0,
      l.publicEmail || '',
      l.externalUrl || '',
      `${l.sourceSignal || ''}${l.sourceDetail ? ` (${l.sourceDetail})` : ''}`,
      (l.matchedSignals || []).join('; '),
      l.biography || '',
    ].map(csvCell).join(',')
  );
  const csvContent = [csvHeader, ...csvRows].join('\n') + '\n';

  const reportLines = [
    `# Sky Route Instagram Lead Discovery Report`,
    ``,
    `- **Generated:** ${new Date().toISOString()}`,
    `- **Seeds:** Queries (${queries.join(', ')}) · Hashtags (${hashtags.map((h) => `#${h.replace(/^#/, '')}`).join(', ')})`,
    `- **API Calls:** ${stats.http200} HTTP 200 calls · ${stats.retries} retries · ${stats.failed} failed ($0.00 billed)`,
    `- **Candidates Discovered:** ${candidates.size} unique handles · **Qualified Leads Exported:** ${finalLeads.length}`,
    ``,
    `> **Outreach Note:** Sky Route API is read-only. Send 10–15 personalized DMs/day manually or pipe \`qualified_leads.csv\` into an external workflow tool (e.g., n8n or your CRM) for email outreach.`,
    ``,
    `## Top Qualified Leads & Personalized Outreach`,
    ``,
  ];

  for (const l of finalLeads) {
    reportLines.push(`### ${l.score}/10 — @${l.username}${l.fullName ? ` (${l.fullName})` : ''}`);
    reportLines.push(`- **Instagram:** https://instagram.com/${l.username}`);
    reportLines.push(`- **Followers:** ${(l.followers || 0).toLocaleString()} · **Source:** ${l.sourceSignal}${l.sourceDetail ? ` (${l.sourceDetail})` : ''}`);
    if (l.publicEmail) reportLines.push(`- **Email:** ${l.publicEmail}`);
    if (l.externalUrl) reportLines.push(`- **Link:** ${l.externalUrl}`);
    if (l.biography) reportLines.push(`- **Bio:** ${l.biography.replace(/\r?\n/g, ' ')}`);
    reportLines.push(`- **Signals:** ${l.matchedSignals.join(', ') || 'ecosystem participant'}`);
    reportLines.push(``);
    reportLines.push(`**Suggested DM:**`);
    reportLines.push(`> ${l.outreach.dm}`);
    reportLines.push(``);
  }
  const reportContent = reportLines.join('\n');

  if (outDir) {
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'qualified_leads.csv'), csvContent, 'utf8');
    fs.writeFileSync(path.join(outDir, 'lead_report.md'), reportContent, 'utf8');
  }

  return {
    stats,
    totalCandidates: candidates.size,
    leads: finalLeads,
    csvPath: outDir ? path.join(outDir, 'qualified_leads.csv') : null,
    reportPath: outDir ? path.join(outDir, 'lead_report.md') : null,
  };
}
