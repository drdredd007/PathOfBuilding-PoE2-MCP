-- Persistent stdin/stdout worker, isolated from GUI settings and all open builds.
package.path = "./lua/?.lua;./lua/?/init.lua;" .. package.path
package.cpath = "./?.dll;" .. package.cpath
arg = {}
local json = require("dkjson")
local output = io.stdout
print = function(...) -- HeadlessWrapper and PoB modules may log during startup.
	local values = {...}
	for i, value in ipairs(values) do values[i] = tostring(value) end
	io.stderr:write(table.concat(values, " "), "\n")
end

assert(loadfile("MCP/HeadlessWrapper.lua"))(function()
	function GetScriptPath() return "." end
	function GetRuntimePath() return "./" end
	function GetUserPath() return assert(os.getenv("POB_MCP_PROFILE")) end
	function ConPrintf() end
end)
assert(build, "Headless PoB failed to initialise")
local access = LoadModule("MCP/BuildAccess")
local function calculate(req)
	assert(type(req.xml) == "string" and req.xml:find("<PathOfBuilding2[%s>]"), "Expected PoE 2 build XML")
	-- Preflight before allowing a failed import to fall back to a previous build.
	local parsed, err = common.xml.ParseXML(req.xml)
	assert(parsed and parsed[1] and parsed[1].elem == "PathOfBuilding2", err or "Invalid build XML")
	if GlobalCache and GlobalCache.cachedData then wipeGlobalCache() end
	launch.promptMsg = nil
	loadBuildFromXML(req.xml, "MCP batch")
	assert(main.mode == "BUILD" and not main.newMode and build.targetVersion and not build.abortSave and not launch.promptMsg, launch.promptMsg or "Build could not be opened")
	for _, edit in ipairs(req.edits or {}) do
		access.setGem(build, edit)
	end
	if build.buildFlag then runCallback("OnFrame") end
	assert(not launch.promptMsg and not build.buildFlag, launch.promptMsg or "Calculation did not complete")
	return access.summary(build)
end
for line in io.lines() do
	local ok, result = pcall(function() return calculate(assert(json.decode(line))) end)
	output:write(json.encode(ok and {value = result} or {error = tostring(result)}), "\n")
	output:flush()
end
