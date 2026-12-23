# Sky Route Instagram Lead Generator (CLI & MCP Server)

[![MCP Ready](https://img.shields.io/badge/MCP-Stdio%20Server-38bdf8)](https://skyrouteapi.com/mcp)
[![Zero Dependencies](https://img.shields.io/badge/Dependencies-0-10b981)](./package.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-6366f1)](./LICENSE)
[![M8ven Score](https://m8ven.ai/badge/mcp/makashtekar/skyroute-instagram-lead-generator)](https://m8ven.ai/mcp/makashtekar/skyroute-instagram-lead-generator?s=readme)

Discover, enrich, and score B2B Instagram leads from niche search queries, hashtags, and post commenters using your own **[Sky Route API](https://skyrouteapi.com)** key — **no Instagram login, cookies, or proxy setup required**.

Exports:
- `qualified_leads.csv` — Scored leads (1–10) with `@username`, follower count, bio, public email, external link, and discovery source.
- `lead_report.md` — Ranked lead report with ready-to-send personalized DM & email outreach drafts.

> **Read-Only Discovery:** This tool only retrieves public Instagram data. You can review the generated drafts for manual outreach or pipe `qualified_leads.csv` into an external workflow tool (such as **n8n**, **Make**, or your CRM) for automated email sequences.

---

## 1. Get Your Own Free API Key

1. Sign up at **[skyrouteapi.com/register](https://skyrouteapi.com/register)** (no credit card required).
2. Copy your workspace API key (`200` free `HTTP 200` calls included; upstream `429`/errors cost `$0.00`).

---

## 2. Run as a CLI (`npx`)

Run directly from GitHub or npm:

```bash
export SKY_ROUTE_API_KEY="your_api_key_here"

# Interactive mode (press Enter to keep defaults, or type your own niche):
npx github:makashtekar/skyroute-instagram-lead-generator -i

# Or pass flags directly:
npx github:makashtekar/skyroute-instagram-lead-generator \
  --queries "apify,rapidapi,n8n automation,web scraping" \
  --hashtags "webscraping,aiagents,automation" \
  --max-calls 55 \
  --out-dir ./out
```

*(Once published to npm, you can also run `npx skyroute-instagram-lead-generator`.)*

---

## 3. Use as an MCP Server (Claude, Cursor, Gemini CLI)

Add this to `claude_desktop_config.json`, `.cursor/mcp.json`, or `~/.gemini/settings.json`:

```json
{
  "mcpServers": {
    "skyroute-lead-generator": {
      "command": "npx",
      "args": ["-y", "github:makashtekar/skyroute-instagram-lead-generator", "--mcp"],
      "env": {
        "SKY_ROUTE_API_KEY": "your_api_key_here"
      }
    }
  }
}
```

Then ask your AI assistant:
> *"Use `discover_instagram_leads` to find 20 B2B Instagram leads interested in Apify, n8n, or web scraping and save the CSV to `./out`."*

---

## How the 4-Stage Pipeline Works

1. **Seed Discovery:** Searches niche keywords (`search_ig.php`) and hashtags (`search_hashtag.php`).
2. **Post & Commenter Mining:** Pulls recent posts (`get_ig_user_posts.php`), commenters (`get_media_comments.php`), and similar accounts (`get_ig_similar_accounts.php`).
3. **Enrichment & Scoring (1–10):**
   - **+3** Builder/automation keywords (`api`, `scraper`, `n8n`, `apify`, `ai`, `agent`, `saas`, `python`)
   - **+2** Agency/founder role (`agency`, `founder`, `ceo`, `growth`, `marketing`, `data`)
   - **+2** Public contact signal (email in bio or external URL)
   - **+2** Sweet-spot follower range (`500 – 100,000`)
   - **+1** Verified or business account
4. **Export:** Writes `qualified_leads.csv` and `lead_report.md` locally (gitignored by default so your lead lists stay private).

---

## Links
- **Sky Route API:** [https://skyrouteapi.com](https://skyrouteapi.com)
- **Remote Instagram MCP (19 tools):** [https://github.com/makashtekar/skyroute-instagram-mcp](https://github.com/makashtekar/skyroute-instagram-mcp)
- **Lead Generation API Docs:** [https://skyrouteapi.com/solutions/instagram-lead-generation-api](https://skyrouteapi.com/solutions/instagram-lead-generation-api)
