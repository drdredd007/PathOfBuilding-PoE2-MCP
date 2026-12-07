// Private, stateless calculator. No host paths or GUI actions in the web tool schema.
const path = require("node:path");
const fs = require("node:fs/promises");
const { spawn } = require("node:child_process");
const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
const { StdioServerTransport } = require("@modelcontextprotocol/sdk/server/stdio.js");
const { StreamableHTTPServerTransport } = require("@modelcontextprotocol/sdk/server/streamableHttp.js");
const { localhostHostValidation } = require("@modelcontextprotocol/sdk/server/middleware/hostHeaderValidation.js");
const { z } = require("zod");

const bundle = path.resolve(process.env.POB_WEB_BUNDLE || __dirname);
const python = process.env.POB_PYTHON || (process.platform === "win32" ? "py" : "python3");
const size = 16 * 1024 * 1024;
let active = 0;

async function run(args, input) {
  if (active >= 2) throw new Error("Both PoB workers are busy. Retry shortly.");
  active++;
  try {
    return await new Promise((resolve, reject) => {
      const child = spawn(python, [path.join(bundle, "pob.py"), ...args], { windowsHide: true });
      let output = "";
      let errors = "";
      child.stdout.setEncoding("utf8").on("data", data => { output += data; });
      child.stderr.setEncoding("utf8").on("data", data => { errors = (errors + data).slice(-2000); });
      child.on("error", reject);
      child.on("close", code => {
        if (code !== 0) return reject(new Error(errors.trim() || "PoB calculation failed"));
        try { resolve(JSON.parse(output)); } catch (error) { reject(error); }
      });
      child.stdin.on("error", () => {});
      child.stdin.end(input && JSON.stringify(input));
    });
  } finally { active--; }
}

function calculator() {
  const server = new McpServer({ name: "pob2-calculator", version: "1.0.0" });
  function tool(name, description, inputSchema, fn) {
    server.registerTool(name, { description, inputSchema, annotations: {
      readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false
    } }, async args => {
      try {
        const value = await fn(args);
        return { content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }] };
      } catch (error) {
        return { isError: true, content: [{ type: "text", text: error.message }] };
      }
    });
  }
  tool("engine_info", "Read the actual PoB release and supported tree versions before interpreting a build.",
    {}, () => run(["--info"]));
  tool("starter_plan", "Read the saved Russian six-act Duelist starter and the switch to swords on maps.",
    {}, () => fs.readFile(process.env.POB_WEB_BUNDLE ? path.join(bundle, "starter.md") :
      path.join(__dirname, "../../docs/league-start-1.0-duelist.ru.md"), "utf8"));
  tool("analyze_build", "Calculate a PoE 2 XML export, export code, or built-in fireball example. Supply exactly one. Use all to inspect gem slots and stats. Rerun the same input with edits to compare; nothing is saved.", {
    xml: z.string().max(size).optional(), code: z.string().max(size).optional(),
    example: z.literal("fireball").optional(), detail: z.enum(["basic", "all"]).default("basic"),
    edits: z.array(z.object({ group: z.number().int().positive(), slot: z.number().int().positive(),
      expectedName: z.string().min(1).max(200), name: z.string().min(1).max(200).optional(),
      enabled: z.boolean().optional() }).strict()).max(100).default([])
  }, args => run(["--request"], args));
  return server;
}

async function main() {
  if (process.argv.length === 2) return calculator().connect(new StdioServerTransport());
  if (process.argv.length !== 3 || process.argv[2] !== "--http") throw new Error("Usage: node server.cjs [--http]");
  const host = "127.0.0.1";
  const port = Number(process.env.PORT || 8787);
  const express = require("express");
  const app = express();
  app.use(localhostHostValidation());
  app.use(express.json({limit: "32mb"}));
  app.post("/mcp", async (req, res) => {
    if (req.headers.origin) {
      let origin;
      try { origin = new URL(req.headers.origin); } catch { return res.sendStatus(403); }
      if (origin.origin !== "http://" + req.headers.host) return res.sendStatus(403);
    }
    const server = calculator();
    const transport = new StreamableHTTPServerTransport({sessionIdGenerator: undefined, enableJsonResponse: true});
    res.on("close", () => { void server.close().catch(() => {}); });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      if (!res.headersSent) res.status(500).json({ jsonrpc: "2.0", id: null, error: { code: -32603, message: "MCP request failed" } });
    }
  });
  app.all("/mcp", (_, res) => res.set("Allow", "POST").sendStatus(405));
  const listener = app.listen(port, host, () => console.error(`PoB calculator listening on http://${host}:${listener.address().port}/mcp`));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
