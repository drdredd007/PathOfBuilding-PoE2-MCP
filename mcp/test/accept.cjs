// Start the disposable GUI with fireball.xml before running: node test/accept.cjs <installed server.cjs> <session>
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { StdioClientTransport } = require("@modelcontextprotocol/sdk/client/stdio.js");

async function main() {
  const [server, session, mode] = process.argv.slice(2);
  assert(server && session, "Specify a test server and GUI session");
  const transport = new StdioClientTransport({command: process.execPath, args: [server],
    env: { ...process.env }, stderr: "inherit"});
  const client = new Client({ name: "acceptance", version: "1" });
  await client.connect(transport);
  async function call(name, args) {
    const reply = await client.callTool({ name, arguments: args });
    if (reply.isError) throw new Error(reply.content[0].text);
    return reply.content[0].text;
  }
  try {
    assert.equal((await client.listTools()).tools.length, 5);
    assert(JSON.parse(await call("list_sessions", {})).includes(session));
    const read = () => call("get_build", { session, detail: "all" }).then(JSON.parse);
    const before = await read();
    assert.equal(before.skill, "Fireball");
    if (mode === "minimized") {
      assert.equal(before.groups[0].gems[1].name, "Considered Casting");
      const reverted = JSON.parse(await call("set_gem", {session, revision: before.revision, group: 1, slot: 2,
        expectedName: "Considered Casting", name: "Controlled Destruction"}));
      assert.equal(reverted.groups[0].gems[1].name, "Controlled Destruction");
      assert.notEqual(reverted.stats.CombinedDPS, before.stats.CombinedDPS);
      console.log("Minimized live read and edit", before.stats.CombinedDPS, "->", reverted.stats.CombinedDPS);
      return;
    }
    const original = before.groups[0].gems[1].name;
    assert.equal(original, "Controlled Destruction");
    const xml = await call("get_build_data", { session });
    assert.match(xml, /<PathOfBuilding2>/);
    assert.match(await call("get_build_data", {session, section: "Skills"}), /Controlled Destruction/);
    const edits = [{group: 1, slot: 2, expectedName: original, name: "Considered Casting"}];
    const batch = async extra => JSON.parse(await call("analyze_build", {xml, ...extra}));
    const baseline = await batch({});
    assert.equal(baseline.stats.CombinedDPS, before.stats.CombinedDPS);
    const alternate = await batch({edits});
    assert.notEqual(alternate.stats.CombinedDPS, baseline.stats.CombinedDPS);
    assert.equal((await read()).revision, before.revision);
    const changed = JSON.parse(await call("set_gem", {session, revision: before.revision, ...edits[0]}));
    assert.equal(changed.groups[0].gems[1].name, edits[0].name);
    assert.equal(changed.stats.CombinedDPS, alternate.stats.CombinedDPS);
    assert.equal((await read()).stats.CombinedDPS, changed.stats.CombinedDPS);
    await assert.rejects(call("set_gem", {session, revision: before.revision, ...edits[0]}), /revision/);
    const saved = fs.readFileSync(path.join(__dirname, "fireball.xml"), "utf8");
    const unedited = JSON.parse(await call("analyze_build", {xml: saved}));
    assert.equal(unedited.stats.CombinedDPS, baseline.stats.CombinedDPS);
    console.log("Live and independent engine", baseline.stats.CombinedDPS, "->", alternate.stats.CombinedDPS);
  } finally { await client.close(); }
}
main().catch(err => { console.error(err.message); process.exitCode = 1; });
