# Fried Notes CMS — MCP server

A local [Model Context Protocol](https://modelcontextprotocol.io) server that lets an AI assistant (Claude Code, Claude Desktop, or any MCP client) manage this docs site like a CMS.

It works directly on the files in `docs/`, so everything it does shows up as normal git changes you can review before publishing.

## Tools

| Tool | What it does |
|------|--------------|
| `list_pages` | Lists every page with title, description, category, URL, word count, and whether it's in the sidebar. |
| `read_page` | Returns a page's front matter and body. |
| `search_pages` | Searches text across all pages. |
| `create_page` | Creates a Markdown page with `layout: docs` front matter, and optionally adds it to a sidebar section. |
| `update_page` | Changes front matter, replaces the body, or replaces one exact snippet. |
| `move_page` | Renames or moves a page, updates its sidebar link, and lists pages that link to it. |
| `delete_page` | Deletes a page and its sidebar link (requires `confirm: true`). |
| `get_navigation` | Shows sidebar sections and pages that aren't in the sidebar. |
| `add_nav_link` / `remove_nav_link` | Edits the sidebar in `docs/_layouts/docs.html`. |
| `add_release_note` | Adds a version to the top of `release_notes.md` in the site's format. |
| `lint_page` | Runs Vale using `.vale.ini` (needs the `vale` CLI). |
| `check_links` | Finds relative links and images that point to missing files. |
| `git_status` | Shows pending changes. |
| `publish` | Commits changes under `docs/` and pushes. A push to `main` triggers the GitHub Pages deploy. |

It also provides the style guide as a resource (`friednotes://style-guide`) and a `new_guide` prompt that drafts, lints and link-checks a new guide.

All file access is restricted to the `docs/` folder.

## Setup

Requires Node.js 18 or later and git.

```bash
cd mcp-server
npm install
```

### Claude Code

The repo root has a `.mcp.json`, so Claude Code picks up the server automatically when you open the repo. Approve it when prompted, then run `/mcp` to check it's connected.

### Claude Desktop

Open **Settings → Developer → Edit Config** and add the server to `claude_desktop_config.json`, using the absolute path to your clone:

```json
{
  "mcpServers": {
    "fried-notes-cms": {
      "command": "node",
      "args": ["C:\\Users\\<you>\\Documentation-Portfolio\\mcp-server\\server.js"]
    }
  }
}
```

On macOS/Linux use a path like `/Users/<you>/Documentation-Portfolio/mcp-server/server.js`. Restart Claude Desktop.

### Other options

- If the server lives outside the repo, set `FRIED_NOTES_REPO` to the repo root in the `env` block of the config.
- To try the tools in a browser UI: `npm run inspect`.
- For `lint_page`, install [Vale](https://vale.sh/docs/install).

## Example requests

- "List pages that aren't in the sidebar."
- "Create a guide on using Claude Code for docs under AI_automation and add it to Guides."
- "Add release notes 1.3 for today: new Claude Code guide under 📚 Documentation."
- "Lint the Mermaid guide and fix the warnings."
- "Show me what's changed, then publish with the message 'Add Claude Code guide'."
