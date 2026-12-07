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

Track releases from [PathOfBuildingCommunity/PathOfBuilding-PoE2](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases). Fetch the selected upstream release tag into the fork, integrate the bridge with it, update `mcp/engine-revision` and rebuild the bundle in `dev`. Update the portable runtime to that same release and rerun the installer. The installer checks the versions and the existing launch script before deployment. The standard PoB updater continues to use its official manifest. After an upstream update, the dedicated `PoB MCP.cmd` entry can also load the separate bridge while the ordinary launcher is refreshed.

## Acceptance check

Open `mcp/test/fireball.xml` as a disposable build in a separate GUI instance. From `mcp`, run `node test/accept.cjs <installed-server.cjs> <session-id>`. The test compares independent calculations with the GUI, changes Controlled Destruction to Considered Casting and checks stale-write rejection. Minimize that window and repeat with the additional argument `minimized`. For a visual check, compare the sidebar's **Total DPS inc. Ignite** with the reported combined DPS rounded to one decimal place.
