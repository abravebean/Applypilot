# 428: an add-on for Claude (MCP)

Kevin asked for an MCP for ApplyPilot (Dec 26 2026).

- **What**: `apps/web/src/mcp/`, two tools that only read: `search_jobs` (the site's own filters and order) and `get_job` (one posting in full, with the
  company's link). The site's build makes `applypilot.mcpb`, which Claude's desktop app installs with a double-click, and `applypilot-mcp.js` for other
  apps. `/claude/` says how.
- **On the person's computer, not on a server**: the list is about 340,000 jobs and takes some 700 MB once read, which no free host allows, and a server
  would see what people look for. Here the search never leaves the computer. The price: it doesn't work in Claude on the web or a phone. A hosted one
  needs a paid server, so it is Kevin's call.
- **No resume tool and no applying**: Claude has the resume if the person gives it one, and the instructions sent with the tools forbid inventing experience.
- **Postings are outside text**: each is marked as information, not instructions, and can't close its own mark.
- **Installed copies don't update themselves**, so the files they read (`list.js`, `stats.json`, `cities.js`, `zips.js`, the job packs) may gain fields but not change shape.
