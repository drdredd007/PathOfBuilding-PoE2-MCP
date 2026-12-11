const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const { once } = require("node:events");
const { deflateSync } = require("node:zlib");
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { StdioClientTransport } = require("@modelcontextprotocol/sdk/client/stdio.js");
const { StreamableHTTPClientTransport } = require("@modelcontextprotocol/sdk/client/streamableHttp.js");

async function main() {
  const file = path.join(__dirname, "server.cjs");
  const client = new Client({name: "pob-web-check", version: "1"});
  const http = process.argv.includes("--http");
  let host;
  try {
    let transport;
    if (http) {
      host = spawn(process.execPath, [file, "--http"], {env: {...process.env, PORT: "0"}, windowsHide: true});
      const [line] = await Promise.race([once(host.stderr, "data"), once(host, "exit").then(() => { throw Error("HTTP startup failed"); })]);
      const url = new URL(String(line).match(/http:\/\/[^\s]+/)[0]);
      transport = new StreamableHTTPClientTransport(url);
    } else {
      transport = new StdioClientTransport({command: process.execPath, args: [file], env: {...process.env}});
    }
    await client.connect(transport);
    const tools = (await client.listTools()).tools;
    assert.deepEqual(tools.map(t => t.name).sort(), ["analyze_build", "engine_info", "starter_plan"]);
    assert(tools.every(t => t.annotations.readOnlyHint && !t.annotations.openWorldHint));
    const call = (name, args = {}) => client.callTool({name, arguments: args}, undefined, {timeout: 90000});
    async function read(name, args) {
      const res = await call(name, args);
      assert(!res.isError, res.content[0].text);
      return JSON.parse(res.content[0].text);
    }
    const info = await read("engine_info");
    assert(info.treeVersions.includes("0_5"));
    assert(info.treeVersions.includes("1_0"));
    assert.match((await call("starter_plan")).content[0].text, /Twister/);
    const full = await read("analyze_build", {example:"fireball", detail:"all"});
    assert.equal(full.build.skill, "Fireball");
    assert.deepEqual(full.warnings, []);
    const xml = fs.readFileSync(path.join(__dirname, "../test/fireball.xml"), "utf8");
    const knightTree = '<Tree activeSpec="1"><Spec treeVersion="1_0" classInternalId="3" ascendancyInternalId="Duelist2" nodes="50986" /></Tree>';
    const knight = await read("analyze_build", {xml:xml.replace("</PathOfBuilding2>", knightTree + "</PathOfBuilding2>")});
    assert.equal(knight.build.class, "Duelist");
    assert.equal(knight.build.ascendancy, "Knight");
    assert.equal(knight.build.skill, "Fireball");
    assert(knight.build.stats.CombinedDPS > 0);
    const baseline = full.build.stats.CombinedDPS;
    if (info.pobVersion === "0.23.1") assert(Math.abs(baseline - 88.166823625934) < 0.00001);
    const change = {group:1, slot:2, expectedName:"Controlled Destruction", name:"Considered Casting"};
    const changed = await read("analyze_build", {xml, edits:[change]});
    assert(baseline > 0 && changed.build.stats.CombinedDPS > 0 && changed.build.stats.CombinedDPS !== baseline);
    if (info.pobVersion === "0.23.1") assert(Math.abs(changed.build.stats.CombinedDPS - 86.452489055159) < 0.00001);
    const exported = await read("analyze_build", {code:deflateSync(xml).toString("base64url")});
    assert.equal(exported.build.stats.CombinedDPS, baseline);
    assert(!exported.build.groups);
    assert((await call("analyze_build", {xml, example:"fireball"})).isError);
    assert((await call("analyze_build", {path:"server.xml"})).isError);
    assert((await call("analyze_build", {xml:xml.replace("</PathOfBuilding2>", '<Tree><Spec treeVersion="99_9"/></Tree></PathOfBuilding2>')})).isError);
    console.log(JSON.stringify({transport: http ? "HTTP" : "stdio", ...info, baseline, variant:changed.build.stats.CombinedDPS}));
  } finally {
    await client.close();
    if (host) host.kill();
  }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
