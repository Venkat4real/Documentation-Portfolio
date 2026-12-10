#!/usr/bin/env node
/**
 * Fried Notes CMS — MCP server
 *
 * Exposes the Jekyll docs site in ../docs as a small content-management API
 * that any MCP client (Claude Code, Claude Desktop, etc.) can use:
 * pages, sidebar navigation, release notes, Vale linting and git publishing.
 *
 * Transport: stdio. Run from anywhere; paths resolve relative to this file,
 * or to the FRIED_NOTES_REPO environment variable if set.
 */
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import matter from "gray-matter";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

const run = promisify(execFile);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(process.env.FRIED_NOTES_REPO || path.join(HERE, ".."));
const DOCS = path.join(REPO, "docs");
const LAYOUT = path.join(DOCS, "_layouts", "docs.html");
const RELEASE_NOTES = path.join(DOCS, "release_notes.md");
const PAGE_EXT = new Set([".md", ".markdown", ".html"]);
const SKIP_DIRS = new Set(["_layouts", "_includes", "assets", "_site", "node_modules", "pagefind"]);

// ---------- helpers ----------

const text = (s) => ({ content: [{ type: "text", text: s }] });
const json = (o) => text(JSON.stringify(o, null, 2));
const fail = (s) => ({ content: [{ type: "text", text: `Error: ${s}` }], isError: true });

/** Resolve a docs-relative path and refuse anything outside docs/. */
function docPath(rel) {
  const clean = String(rel).replace(/^\/+/, "").replace(/^docs\//, "");
  const abs = path.resolve(DOCS, clean);
  if (abs !== DOCS && !abs.startsWith(DOCS + path.sep)) {
    throw new Error(`Path "${rel}" is outside the docs folder.`);
  }
  return abs;
}

const rel = (abs) => path.relative(DOCS, abs).split(path.sep).join("/");

/** URL a page is published at (Jekyll turns .md into .html). */
const pageUrl = (relPath) => "/" + relPath.replace(/\.(md|markdown)$/i, ".html");

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(abs, out);
    } else if (PAGE_EXT.has(path.extname(entry.name).toLowerCase())) {
      out.push(abs);
    }
  }
  return out;
}

function readPage(abs) {
  const raw = fs.readFileSync(abs, "utf8");
  const parsed = matter(raw);
  return { raw, data: parsed.data, body: parsed.content };
}

function writePage(abs, data, body) {
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  const cleaned = Object.fromEntries(
    Object.entries(data).filter(([, v]) => v !== undefined && v !== null && v !== "")
  );
  fs.writeFileSync(abs, matter.stringify(body.replace(/^\n+/, "\n"), cleaned), "utf8");
}

function sidebarHrefs() {
  if (!fs.existsSync(LAYOUT)) return new Set();
  const html = fs.readFileSync(LAYOUT, "utf8");
  return new Set([...html.matchAll(/\{\{\s*'([^']+)'\s*\|\s*relative_url\s*\}\}/g)].map((m) => m[1]));
}

function wordCount(s) {
  return (s.replace(/```[\s\S]*?```/g, "").match(/\b[\w'-]+\b/g) || []).length;
}

async function git(args) {
  const { stdout, stderr } = await run("git", args, { cwd: REPO, maxBuffer: 10 * 1024 * 1024 });
  return (stdout + stderr).trim();
}

// ---------- server ----------

const server = new McpServer({ name: "fried-notes-cms", version: "1.0.0" });

server.registerTool(
  "list_pages",
  {
    title: "List pages",
    description:
      "List every page in the docs site with its title, description, category, published URL, word count, and whether it is linked from the sidebar.",
    inputSchema: { folder: z.string().optional().describe("Only list pages under this docs-relative folder, e.g. AI_automation") },
    annotations: { readOnlyHint: true },
  },
  async ({ folder }) => {
    const root = folder ? docPath(folder) : DOCS;
    if (!fs.existsSync(root)) return fail(`Folder not found: ${folder}`);
    const nav = sidebarHrefs();
    const pages = walk(root).map((abs) => {
      const r = rel(abs);
      const { data, body } = readPage(abs);
      const url = pageUrl(r);
      return {
        path: r,
        url,
        title: data.title ?? null,
        description: data.description ?? null,
        category: data.category ?? null,
        layout: data.layout ?? "docs (default)",
        words: wordCount(body),
        in_sidebar: nav.has(url),
      };
    });
    return json(pages.sort((a, b) => a.path.localeCompare(b.path)));
  }
);

server.registerTool(
  "read_page",
  {
    title: "Read page",
    description: "Read one page: its front matter and Markdown/HTML body.",
    inputSchema: { path: z.string().describe("Docs-relative path, e.g. Mermaid_User_Guide.md") },
    annotations: { readOnlyHint: true },
  },
  async ({ path: p }) => {
    const abs = docPath(p);
    if (!fs.existsSync(abs)) return fail(`Page not found: ${p}`);
    const { data, body } = readPage(abs);
    return text(`front_matter:\n${JSON.stringify(data, null, 2)}\n\nbody:\n${body}`);
  }
);

server.registerTool(
  "search_pages",
  {
    title: "Search pages",
    description: "Case-insensitive text search across all pages. Returns matching lines with line numbers.",
    inputSchema: {
      query: z.string().min(1),
      max_results: z.number().int().min(1).max(500).default(50),
    },
    annotations: { readOnlyHint: true },
  },
  async ({ query, max_results }) => {
    const needle = query.toLowerCase();
    const hits = [];
    for (const abs of walk(DOCS)) {
      const lines = fs.readFileSync(abs, "utf8").split("\n");
      lines.forEach((line, i) => {
        if (hits.length < max_results && line.toLowerCase().includes(needle)) {
          hits.push(`${rel(abs)}:${i + 1}: ${line.trim()}`);
        }
      });
    }
    return text(hits.length ? hits.join("\n") : `No matches for "${query}".`);
  }
);

server.registerTool(
  "create_page",
  {
    title: "Create page",
    description:
      "Create a new Markdown page with the site's front matter (layout: docs, title, description, optional category). Optionally add it to a sidebar section. Fails if the file already exists.",
    inputSchema: {
      path: z.string().describe("Docs-relative path ending in .md, e.g. AI_automation/claude-code.md"),
      title: z.string(),
      description: z.string().describe("One-sentence summary shown under the title and in search results"),
      category: z.string().optional().describe("Label shown above the title; defaults to 'Documentation'"),
      body: z.string().describe("Markdown body, without front matter"),
      sidebar_section: z
        .string()
        .optional()
        .describe("Sidebar section to link the page from, e.g. 'Guides', 'Reference', 'Behind this site'"),
      sidebar_label: z.string().optional().describe("Link text in the sidebar; defaults to the title"),
    },
  },
  async (a) => {
    if (!/\.(md|markdown)$/i.test(a.path)) return fail("New pages must be Markdown (.md).");
    const abs = docPath(a.path);
    if (fs.existsSync(abs)) return fail(`${a.path} already exists. Use update_page instead.`);
    writePage(abs, { layout: "docs", title: a.title, description: a.description, category: a.category }, a.body);
    let msg = `Created ${a.path} (published at ${pageUrl(rel(abs))}).`;
    if (a.sidebar_section) msg += "\n" + addNavLink(a.sidebar_section, a.sidebar_label || a.title, pageUrl(rel(abs)));
    return text(msg);
  }
);

server.registerTool(
  "update_page",
  {
    title: "Update page",
    description:
      "Update an existing page. Change front matter fields, replace the whole body, or replace one exact snippet of text. Omitted fields are left as they are.",
    inputSchema: {
      path: z.string(),
      title: z.string().optional(),
      description: z.string().optional(),
      category: z.string().optional(),
      front_matter: z.record(z.any()).optional().describe("Any other front matter keys to set"),
      body: z.string().optional().describe("New full body (replaces the existing body)"),
      find: z.string().optional().describe("Exact text to replace in the body (must occur once)"),
      replace: z.string().optional().describe("Replacement for `find`"),
    },
  },
  async (a) => {
    const abs = docPath(a.path);
    if (!fs.existsSync(abs)) return fail(`Page not found: ${a.path}`);
    if (a.body !== undefined && a.find !== undefined) return fail("Use either body or find/replace, not both.");
    const { data, body } = readPage(abs);
    let newBody = a.body ?? body;
    if (a.find !== undefined) {
      if (a.replace === undefined) return fail("`replace` is required with `find`.");
      const count = body.split(a.find).length - 1;
      if (count !== 1) return fail(`\`find\` text occurs ${count} times; it must occur exactly once.`);
      newBody = body.replace(a.find, () => a.replace);
    }
    const newData = { ...data, ...(a.front_matter || {}) };
    for (const k of ["title", "description", "category"]) if (a[k] !== undefined) newData[k] = a[k];
    writePage(abs, newData, newBody);
    return text(`Updated ${a.path}.`);
  }
);

server.registerTool(
  "move_page",
  {
    title: "Move or rename page",
    description: "Rename or move a page and update its sidebar link. Other pages that link to it are reported, not changed.",
    inputSchema: { from: z.string(), to: z.string() },
  },
  async ({ from, to }) => {
    const src = docPath(from);
    const dst = docPath(to);
    if (!fs.existsSync(src)) return fail(`Page not found: ${from}`);
    if (fs.existsSync(dst)) return fail(`${to} already exists.`);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.renameSync(src, dst);
    const oldUrl = pageUrl(rel(src));
    const newUrl = pageUrl(rel(dst));
    let navNote = "";
    if (fs.existsSync(LAYOUT)) {
      const html = fs.readFileSync(LAYOUT, "utf8");
      const updated = html.split(`'${oldUrl}'`).join(`'${newUrl}'`);
      if (updated !== html) {
        fs.writeFileSync(LAYOUT, updated, "utf8");
        navNote = " Sidebar link updated.";
      }
    }
    const base = path.basename(oldUrl);
    const refs = walk(DOCS)
      .filter((f) => fs.readFileSync(f, "utf8").includes(base))
      .map(rel);
    return text(
      `Moved ${from} → ${to}.${navNote}` +
        (refs.length ? `\nThese pages mention "${base}" and may need their links fixed:\n- ${refs.join("\n- ")}` : "")
    );
  }
);

server.registerTool(
  "delete_page",
  {
    title: "Delete page",
    description: "Delete a page and remove its sidebar link. The deletion is recoverable from git until it is committed.",
    inputSchema: { path: z.string(), confirm: z.literal(true).describe("Must be true") },
    annotations: { destructiveHint: true },
  },
  async ({ path: p }) => {
    const abs = docPath(p);
    if (!fs.existsSync(abs)) return fail(`Page not found: ${p}`);
    const url = pageUrl(rel(abs));
    fs.unlinkSync(abs);
    const removed = removeNavLink(url);
    return text(`Deleted ${p}.${removed ? " Removed its sidebar link." : ""}`);
  }
);

// ---------- sidebar navigation ----------

function navSections(html) {
  const re = /<div class="sidebar-title[^"]*">([^<]+)<\/div>\s*<nav class="sidebar-links">([\s\S]*?)<\/nav>/g;
  return [...html.matchAll(re)].map((m) => ({
    section: m[1].trim(),
    links: [...m[2].matchAll(/<a href="\{\{\s*'([^']+)'[^"]*">([^<]+)<\/a>/g)].map((l) => ({ url: l[1], label: l[2] })),
    match: m,
  }));
}

function addNavLink(section, label, url) {
  const html = fs.readFileSync(LAYOUT, "utf8");
  const sections = navSections(html);
  const s = sections.find((x) => x.section.toLowerCase() === section.toLowerCase());
  if (!s) return `Sidebar section "${section}" not found. Sections: ${sections.map((x) => x.section).join(", ")}.`;
  if (s.links.some((l) => l.url === url)) return `Sidebar already links to ${url}.`;
  const block = s.match[0];
  const indent = (block.match(/\n(\s*)<a /) || [, "            "])[1];
  const link = `<a href="{{ '${url}' | relative_url }}">${label}</a>`;
  const newBlock = block.replace(/(\n[ \t]*)<\/nav>$/, (m, ws) => `\n${indent}${link}${ws}</nav>`);
  fs.writeFileSync(LAYOUT, html.replace(block, newBlock), "utf8");
  return `Added "${label}" to the ${s.section} section of the sidebar.`;
}

function removeNavLink(url) {
  if (!fs.existsSync(LAYOUT)) return false;
  const html = fs.readFileSync(LAYOUT, "utf8");
  const re = new RegExp(`\\n[ \\t]*<a href="\\{\\{\\s*'${url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}'[^\\n]*</a>`, "g");
  const updated = html.replace(re, "");
  if (updated === html) return false;
  fs.writeFileSync(LAYOUT, updated, "utf8");
  return true;
}

server.registerTool(
  "get_navigation",
  {
    title: "Get sidebar navigation",
    description: "Show the sidebar sections and their links, and list pages that are not linked from the sidebar.",
    inputSchema: {},
    annotations: { readOnlyHint: true },
  },
  async () => {
    const html = fs.readFileSync(LAYOUT, "utf8");
    const sections = navSections(html).map(({ section, links }) => ({ section, links }));
    const linked = sidebarHrefs();
    const unlinked = walk(DOCS)
      .map((a) => pageUrl(rel(a)))
      .filter((u) => !linked.has(u));
    return json({ sections, pages_not_in_sidebar: unlinked });
  }
);

server.registerTool(
  "add_nav_link",
  {
    title: "Add sidebar link",
    description: "Add a link to a sidebar section (Start here, Guides, Reference, Behind this site).",
    inputSchema: {
      section: z.string(),
      label: z.string(),
      page: z.string().describe("Docs-relative page path (e.g. vale.md) or a site URL (e.g. /vale.html)"),
    },
  },
  async ({ section, label, page }) => {
    const url = page.startsWith("/") ? page : pageUrl(rel(docPath(page)));
    return text(addNavLink(section, label, url));
  }
);

server.registerTool(
  "remove_nav_link",
  {
    title: "Remove sidebar link",
    description: "Remove a sidebar link. The page itself is not deleted.",
    inputSchema: { page: z.string().describe("Docs-relative page path or site URL") },
  },
  async ({ page }) => {
    const url = page.startsWith("/") ? page : pageUrl(rel(docPath(page)));
    return text(removeNavLink(url) ? `Removed sidebar link to ${url}.` : `No sidebar link to ${url} found.`);
  }
);

// ---------- release notes ----------

server.registerTool(
  "add_release_note",
  {
    title: "Add release note",
    description:
      "Add a new version to the top of release_notes.md in the site's format: '## Release notes X', a bold release date, then '### <emoji> Section' headings with bullet items.",
    inputSchema: {
      version: z.string().describe("e.g. 1.3"),
      date: z.string().optional().describe("e.g. December 10, 2026; defaults to today"),
      sections: z
        .array(
          z.object({
            heading: z.string().describe("e.g. '🔍 Search', '📚 Documentation', '🐛 Bug fixes'"),
            items: z.array(z.string()).min(1),
          })
        )
        .min(1),
    },
  },
  async ({ version, date, sections }) => {
    if (!fs.existsSync(RELEASE_NOTES)) return fail("docs/release_notes.md not found.");
    const raw = fs.readFileSync(RELEASE_NOTES, "utf8");
    if (raw.includes(`## Release notes ${version}\n`)) return fail(`Release notes ${version} already exist.`);
    const when =
      date || new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
    const entry =
      `## Release notes ${version}\n\n**Release date:** ${when}\n\n` +
      sections.map((s) => `### ${s.heading}\n\n${s.items.map((i) => `- ${i}`).join("\n")}\n`).join("\n") +
      "\n---\n\n";
    const idx = raw.search(/^## Release notes /m);
    const out = idx === -1 ? raw.replace(/\n## Support/, `\n${entry}## Support`) : raw.slice(0, idx) + entry + raw.slice(idx);
    fs.writeFileSync(RELEASE_NOTES, out, "utf8");
    return text(`Added Release notes ${version} (${when}) to release_notes.md.`);
  }
);

// ---------- quality ----------

server.registerTool(
  "lint_page",
  {
    title: "Lint with Vale",
    description: "Run Vale (Google style + FriedNotes vocabulary, per .vale.ini) on one page or the whole docs folder. Requires the vale CLI.",
    inputSchema: { path: z.string().optional().describe("Docs-relative path; omit to lint all of docs/") },
    annotations: { readOnlyHint: true },
  },
  async ({ path: p }) => {
    const target = p ? docPath(p) : DOCS;
    try {
      const { stdout } = await run("vale", ["--output=line", "--no-exit", path.relative(REPO, target)], { cwd: REPO, maxBuffer: 10 * 1024 * 1024 });
      return text(stdout.trim() || "Vale found no issues.");
    } catch (e) {
      if (e.code === "ENOENT") return fail("Vale is not installed. Install it from https://vale.sh/docs/install, then run `vale sync` in the repo.");
      return text((e.stdout || "") + (e.stderr || "") || String(e));
    }
  }
);

server.registerTool(
  "check_links",
  {
    title: "Check internal links",
    description: "Find relative links and images in Markdown pages that point to files that don't exist.",
    inputSchema: {},
    annotations: { readOnlyHint: true },
  },
  async () => {
    const broken = [];
    for (const abs of walk(DOCS).filter((f) => /\.(md|markdown)$/i.test(f))) {
      const body = fs.readFileSync(abs, "utf8").replace(/```[\s\S]*?```/g, "");
      for (const m of body.matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
        let target = m[1];
        if (/^(https?:|mailto:|#|\{\{)/.test(target)) continue;
        target = decodeURIComponent(target.split("#")[0]);
        if (!target) continue;
        const base = target.startsWith("/") ? path.join(DOCS, target) : path.resolve(path.dirname(abs), target);
        const candidates = [base, base.replace(/\.html$/, ".md"), base.replace(/\.html$/, ".markdown"), path.join(base, "index.md"), path.join(base, "index.html")];
        if (!candidates.some((c) => fs.existsSync(c))) broken.push(`${rel(abs)} → ${m[1]}`);
      }
    }
    return text(broken.length ? `Broken links:\n- ${broken.join("\n- ")}` : "No broken internal links found.");
  }
);

// ---------- publishing ----------

server.registerTool(
  "git_status",
  {
    title: "Show pending changes",
    description: "Show the current branch and uncommitted changes (git status and diff stat).",
    inputSchema: { show_diff: z.boolean().default(false).describe("Include the full diff") },
    annotations: { readOnlyHint: true },
  },
  async ({ show_diff }) => {
    try {
      const status = await git(["status", "--short", "--branch"]);
      const stat = await git(["diff", "--stat"]);
      const diff = show_diff ? "\n\n" + (await git(["diff"])) : "";
      return text(`${status}\n\n${stat || "(no unstaged changes to tracked files)"}${diff}`);
    } catch (e) {
      return fail(e.message);
    }
  }
);

server.registerTool(
  "publish",
  {
    title: "Commit and push",
    description:
      "Commit all changes under docs/ with a message and push to the current branch. Pushing to main triggers the GitHub Pages deploy workflow.",
    inputSchema: {
      message: z.string().min(3).describe("Commit message"),
      push: z.boolean().default(true).describe("Push after committing"),
    },
    annotations: { destructiveHint: false, openWorldHint: true },
  },
  async ({ message, push }) => {
    try {
      await git(["add", "--", "docs"]);
      const staged = await git(["diff", "--cached", "--name-only"]);
      if (!staged) return text("Nothing to commit under docs/.");
      const commit = await git(["commit", "-m", message]);
      let out = `Committed:\n${staged}\n\n${commit}`;
      if (push) out += "\n\n" + (await git(["push"]));
      return text(out);
    } catch (e) {
      return fail(e.message);
    }
  }
);

// ---------- resources & prompts ----------

server.registerResource(
  "style-guide",
  "friednotes://style-guide",
  { title: "Fried Notes style guide", mimeType: "text/markdown", description: "The site's writing style guide (docs/style-guide.md)." },
  async (uri) => ({ contents: [{ uri: uri.href, text: fs.readFileSync(path.join(DOCS, "style-guide.md"), "utf8") }] })
);

server.registerPrompt(
  "new_guide",
  {
    title: "Draft a new guide",
    description: "Draft a new user guide for the site, following the style guide and existing page conventions.",
    argsSchema: { topic: z.string(), section: z.string().optional() },
  },
  ({ topic, section }) => ({
    messages: [
      {
        role: "user",
        content: {
          type: "text",
          text:
            `Write a new guide for the Fried Notes docs site about: ${topic}.\n` +
            `1. Read the friednotes://style-guide resource and one similar existing page (list_pages, read_page) to match tone and structure.\n` +
            `2. Draft the page with a table of contents, prerequisites, numbered task steps and an FAQ where useful.\n` +
            `3. Create it with create_page${section ? ` and add it to the "${section}" sidebar section` : ""}.\n` +
            `4. Run lint_page and check_links, fix what they report, then show me git_status. Don't publish until I confirm.`,
        },
      },
    ],
  })
);

if (!fs.existsSync(DOCS)) {
  console.error(`fried-notes-cms: docs folder not found at ${DOCS}. Set FRIED_NOTES_REPO to the repo root.`);
  process.exit(1);
}
await server.connect(new StdioServerTransport());
console.error(`fried-notes-cms MCP server running (repo: ${REPO})`);
