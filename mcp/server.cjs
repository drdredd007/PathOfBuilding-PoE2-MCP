const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { randomUUID } = require("node:crypto");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { createInterface } = require("node:readline");
const { setTimeout: sleep } = require("node:timers/promises");
const { inflateSync } = require("node:zlib");
const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
const { StdioServerTransport } = require("@modelcontextprotocol/sdk/server/stdio.js");
const { z } = require("zod");

const sessionsRoot = path.join(process.env.LOCALAPPDATA, "PoB2-MCP");
const runtime = path.resolve(__dirname, "..");
const limit = 16 * 1024 * 1024;
const sessionId = z.string().regex(/^\d+-\d+$/);
const selection = { session: sessionId.optional().describe("May be omitted when exactly one GUI session is running") };
const edit = z.object({
  group: z.number().int().positive(), slot: z.number().int().positive(),
  expectedName: z.string().min(1).max(200), name: z.string().min(1).max(200).optional(),
  enabled: z.boolean().optional()
}).strict();
const basicStats = ["CombinedDPS", "TotalDPS", "FullDPS", "AverageDamage", "Speed", "HitChance", "CritChance", "TotalEHP",
  "Life", "EnergyShield", "Mana", "ManaPerSecondCost", "ManaRegenRecovery", "SpiritUnreserved",
  "Armour", "Evasion", "FireResist", "ColdResist", "LightningResist", "ChaosResist"];

function present(build, detail) {
  if (detail === "all") return build;
  const { groups, stats, ...info } = build;
  return { ...info, stats: Object.fromEntries(basicStats.filter(key => key in stats).map(key => [key, stats[key]])) };
}

async function sessions() {
  let directories;
  try { directories = await fs.readdir(sessionsRoot, { withFileTypes: true }); }
  catch (err) { if (err.code === "ENOENT") return []; throw err; }
  return directories.filter(entry => {
    if (!entry.isDirectory() || !sessionId.safeParse(entry.name).success) return false;
    try { process.kill(Number(entry.name.split("-")[0]), 0); return true; } catch { return false; }
  }).map(entry => entry.name);
}

async function live(session, op, args = {}) {
  const running = await sessions();
  if (!session && running.length === 1) session = running[0];
  if (!session || !running.includes(session)) {
    throw new Error(running.length ? "Select a session from list_sessions." : "Open PoB MCP.cmd and load a build.");
  }
  const base = path.join(sessionsRoot, session, randomUUID());
  const expires = Math.floor(Date.now() / 1000) + 10;
  try {
    await fs.writeFile(base + ".tmp", JSON.stringify({ ...args, op, expires }), { flag: "wx" });
    await fs.rename(base + ".tmp", base + ".req");
    while (Date.now() < (expires + 1) * 1000) {
      let body;
      try { body = await fs.readFile(base + ".out", "utf8"); }
      catch (err) { if (err.code !== "ENOENT") throw err; await sleep(45); continue; }
      const result = JSON.parse(body);
      if (result.error) throw new Error(result.error);
      return result.value;
    }
    throw new Error("The running PoB did not acknowledge the request. Read the current revision before retrying an edit.");
  } finally {
    await Promise.all([".tmp", ".req", ".out"].map(ext => fs.rm(base + ext, { force: true })));
  }
}

class BatchWorker {
  constructor() { this.queue = Promise.resolve(); }
  submit(request) {
    const job = this.queue.then(() => this.run(request));
    this.queue = job.catch(() => {});
    return job;
  }
  async start() {
    this.profile = await fs.mkdtemp(path.join(os.tmpdir(), "pob2-worker-"));
    const child = spawn(path.join(runtime, "MCP", "BatchHost.exe"), [], {
      cwd: runtime, windowsHide: true, stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env, CI: "", POB_MCP_PROFILE: this.profile }
    });
    this.child = child;
    this.errors = "";
    child.stderr.on("data", bytes => { this.errors = (this.errors + bytes).slice(-1800); });
    child.stdin.on("error", () => {});
    this.lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
    await once(child, "spawn");
  }
  async stop() {
    const child = this.child;
    this.child = null;
    if (child && child.exitCode === null && child.signalCode === null && child.pid) {
      const closed = once(child, "close").catch(() => {});
      child.kill();
      await closed;
    }
    if (this.profile) {
      await fs.rm(this.profile, { recursive: true, force: true });
      this.profile = null;
    }
  }
  async run(request) {
    let timer;
    try {
      if (!this.child || this.child.exitCode !== null) { await this.stop(); await this.start(); }
      this.child.stdin.write(JSON.stringify(request) + "\n");
      const next = await Promise.race([this.lines.next(), new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("Batch calculation timed out")), 60000);
      })]);
      if (next.done) throw new Error("PoB worker exited. " + this.errors);
      const result = JSON.parse(next.value);
      if (result.error) throw new Error(result.error);
      return result.value;
    } catch (err) { await this.stop(); throw err; }
    finally { clearTimeout(timer); }
  }
}

const worker = new BatchWorker();
const server = new McpServer({ name: "pob2", version: "0.1.0" });
function register(name, description, inputSchema, readOnlyHint, callback) {
  server.registerTool(name, { description, inputSchema, annotations: { readOnlyHint, openWorldHint: false } }, async args => {
    try {
      const value = await callback(args);
      return { content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }] };
    } catch (err) {
      return { isError: true, content: [{ type: "text", text: err.message }] };
    }
  });
}
const detail = z.enum(["basic", "all"]).default("basic");
register("list_sessions", "List running PoB GUI bridge session IDs.", {}, true, sessions);
register("get_build", "Read the unsaved build and its sidebar calculation. Use all for gem groups and available scalar statistics.",
  { ...selection, detail }, true, async args => {
    const { revision, build } = await live(args.session, "summary");
    return { revision, ...present(build, args.detail) };
  });
register("get_build_data", "Export unsaved build data as PoB XML. Omit section for all data including items, trees, skills and configuration.",
  { ...selection, section: z.enum(["Build", "Skills", "Tree", "Items", "Config", "Calcs", "Party", "Notes", "Import", "TreeView"]).optional() }, true,
  async args => (await live(args.session, "export", { section: args.section })).xml);
register("set_gem", "Change an existing support gem or toggle a gem in the live unsaved build. Indices start at 1. Uses PoB's undo history.",
  { ...selection, ...edit.shape, revision: z.string().min(1) }, false, async ({ session, ...args }) => {
    const { revision, build } = await live(session, "setGem", args);
    return { revision, ...present(build, "all") };
  });
register("analyze_build", "Recalculate PoB XML, a local XML file or a PoB export code in an isolated persistent worker. Optional gem edits apply only to that calculation.",
  { xml: z.string().max(limit).optional(), path: z.string().optional(), code: z.string().max(limit).optional(),
    edits: z.array(edit).max(100).default([]), detail }, true, async args => {
    if ([args.xml, args.path, args.code].filter(Boolean).length !== 1) throw new Error("Supply exactly one of xml, path, or code.");
    let xml = args.xml;
    if (args.path) {
      if (!path.isAbsolute(args.path) || !args.path.toLowerCase().endsWith(".xml")) throw new Error("Use an absolute .xml file path.");
      const info = await fs.stat(args.path);
      if (!info.isFile() || info.size > limit) throw new Error("Expected an XML file up to 16 MiB.");
      xml = await fs.readFile(args.path, "utf8");
    }
    if (args.code) xml = inflateSync(Buffer.from(args.code.trim(), "base64url"), { maxOutputLength: limit }).toString("utf8");
    return present(await worker.submit({ xml, edits: args.edits }), args.detail);
  });

server.server.onclose = () => { void worker.stop(); };
process.on("exit", () => { if (worker.child) worker.child.kill(); });
server.connect(new StdioServerTransport()).catch(err => { console.error(err.message); process.exitCode = 1; });
