# PoB 2 MCP for Windows

For ChatGPT Web, a remote Linux agent or an offline calculation bundle, see the [web calculator guide](web/README.ru.md).

The bridge reads the build that is open in Path of Building, including unsaved edits. A separate, reusable LuaJIT process calculates exported builds with the same PoB engine. Codex connects through local MCP over stdio. The GUI receives requests in its own per-process directory under the current Windows user's LocalAppData.

## Install

Use a Windows x64 portable release matching the packaged engine version in `mcp/engine-revision`, Node.js 20 or later, npm and the Windows .NET Framework 4.x x64 C# compiler. From the repository root in PowerShell, run

```powershell
.\mcp\install.ps1 -PoBRoot F:\POB
codex mcp add pob2 --env "LOCALAPPDATA=$env:LOCALAPPDATA" -- (Get-Command node.exe).Source 'F:\POB\MCP\server.cjs'
```

Launch `Path of Building-PoE2.exe` or `PoB MCP.cmd` from the portable folder. The title ends in **MCP**. An already-running stock process loads the new entry point on its next normal launch. Keep the executable, data, and MCP folder together.

## Tools

| Tool | Purpose |
| --- | --- |
| `list_sessions` | List GUI instances. When several are open, pass the desired session ID explicitly. |
| `get_build` | Return the selected skill, level, class, weapon set, basic offensive and defensive calculations and revision. With `detail: "all"`, include socket groups, gems and scalar output statistics. |
| `get_build_data` | Read PoB's native build XML or a section, including passive trees, loadouts, equipment, config, notes and skills. |
| `set_gem` | Replace a support gem in an existing slot or enable/disable an existing gem. Supply the revision from `get_build`, 1-based group and slot indices and the existing gem's name. The edit appears in Skills, joins its undo history and stays unsaved until the user saves. |
| `analyze_build` | Pass exactly one local XML file path, XML string or PoB export code. Optionally supply a list of gem edits to model for this call. Each request loads its own starting build in the reusable worker. The GUI can be closed. |

For a comparison, read a live XML snapshot with `get_build_data`, then send that same XML to `analyze_build` with and without the proposed edits. `CombinedDPS` is the currently selected skill's combined DPS. `FullDPS` follows PoB's enabled Full DPS groups. Both depend on the build's encounter configuration.

## Update

The Windows portable app and the installer in this checkout use the fork's `pob-updates` manifest. After a successful Windows build on `dev`, CI publishes that manifest and the compiled bridge files together. Source and runtime downloads point to the exact tested commit in this repository. The built-in updater checks file hashes even when the PoB version number stays the same. To migrate an older installation that still points upstream, extract the [latest Windows release](https://github.com/drdredd007/PathOfBuilding-PoE2-MCP/releases/latest) and copy over your Builds folder.

When bringing a new upstream engine into the fork, update `mcp/engine-revision` separately and rebuild the offline Linux calculator. See the [web calculator guide](web/README.ru.md).

## Acceptance check

Open `mcp/test/fireball.xml` as a disposable build in a separate GUI instance. From `mcp`, run `node test/accept.cjs <installed-server.cjs> <session-id>`. The test compares independent calculations with the GUI, changes Controlled Destruction to Considered Casting and checks stale-write rejection. Minimize that window and repeat with the additional argument `minimized`. For a visual check, compare the sidebar's **Total DPS inc. Ignite** with the reported combined DPS rounded to one decimal place.
