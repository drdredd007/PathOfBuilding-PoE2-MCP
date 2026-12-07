-- The broker uses the current user's local directory. Requests are published by rename.
local ffi = require("ffi")
ffi.cdef[[
	unsigned long GetCurrentProcessId(void);
	void *GetForegroundWindow(void);
	unsigned long GetWindowThreadProcessId(void *window, unsigned long *pid);
	unsigned long MsgWaitForMultipleObjects(unsigned long count, const void *handles, int all, unsigned long timeout, unsigned long wakeMask);
]]
local user32 = ffi.load("user32")
local pid = tonumber(ffi.C.GetCurrentProcessId())
local foregroundPid = ffi.new("unsigned long[1]")
local json = require("dkjson")
local access = LoadModule("MCP/BuildAccess")
local root = assert(os.getenv("LOCALAPPDATA")) .. "/PoB2-MCP"
MakeDir(root)
local id = string.format("%d-%d", tonumber(ffi.C.GetCurrentProcessId()), os.time())
local dir = root .. "/" .. id
MakeDir(dir)
local lastPoll = -1000
local pending
local buildIdentity, generation = nil, 0

local function write(path, content)
	local temp = path .. ".tmp"
	local file = assert(io.open(temp, "wb"))
	local ok, err = file:write(content)
	local closed = file:close()
	assert(ok and closed, err or "Cannot write response")
	assert(os.rename(temp, path))
end

local function revision(build)
	-- The skills tab is recreated even when the singleton build object is reused.
	if buildIdentity ~= build.skillsTab then
		buildIdentity = build.skillsTab
		generation = generation + 1
	end
	return id .. ":" .. generation .. ":" .. build.outputRevision
end

local function handle(main, request)
	assert(type(request) == "table" and type(request.expires) == "number" and os.time() < request.expires, "Request expired")
	assert(main and main.mode == "BUILD" and not main.newMode, "No build is open")
	local build = main.modes.BUILD
	assert(build.targetVersion and build.calcsTab.mainEnv and not build.buildFlag, "Build is recalculating")
	local rev = revision(build)
	if request.op == "setGem" then
		assert(not main.popups[1], "Close the open dialog before editing")
		assert(request.revision == rev, "Build changed; read its new revision")
		access.setGem(build, request)
		return nil, build.skillsTab
	end
	if request.op == "export" then
		local xml = access.export(build)
		if request.section then
			local root = assert(common.xml.ParseXML(xml))[1]
			for _, child in ipairs(root) do
				if type(child) == "table" and child.elem == request.section then
					return { revision = rev, xml = assert(common.xml.ComposeXML(child)) }
				end
			end
			error("Section not present in this build")
		end
		return { revision = rev, xml = xml }
	end
	assert(request.op == "summary", "Unknown operation")
	return { revision = rev, build = access.summary(build) }
end

local function reply(path, ok, result)
	write(path, json.encode(ok and { value = result } or { error = tostring(result) }))
end

local function tick(main)
	if pending then
		local queued = pending
		pending = nil
		local b = main and main.mode == "BUILD" and main.modes.BUILD
		if b and b.skillsTab == queued.identity and not b.buildFlag then
			reply(queued.path, true, { revision = revision(b), build = access.summary(b) })
		else
			reply(queued.path, false, "Build changed before edit results were available")
		end
	end
	local now = GetTime()
	if now >= lastPoll and now - lastPoll < 100 then return end
	lastPoll = now
	local scan = NewFileSearch(dir .. "/*.req")
	if not scan then return end
	local name = scan:GetFileName()
	if not name:match("^[%da-f%-]+%.req$") then return end
	local path = dir .. "/" .. name
	local file = io.open(path, "rb")
	if not file then return end
	local body = file:read(65537)
	file:close()
	-- Removal claims the request. A cancelled request never executes later.
	if not os.remove(path) then return end
	local out = path:gsub("%.req$", ".out")
	local ok, result, identity = pcall(function()
		assert(body and #body <= 65536, "Invalid request size")
		return handle(main, json.decode(body))
	end)
	if ok and identity then
		pending = { path = out, identity = identity }
	else
		reply(out, ok, result)
	end
end

return {
	poll = function(main)
		local ok, err = pcall(tick, main)
		if not ok then ConPrintf("MCP: %s", tostring(err)) end
	end,
	waitWhenInactive = function()
		user32.GetWindowThreadProcessId(user32.GetForegroundWindow(), foregroundPid)
		if tonumber(foregroundPid[0]) ~= pid then
			-- A Windows message wakes this wait immediately. Background MCP reads
			-- are serviced within a quarter second without spinning a render loop.
			user32.MsgWaitForMultipleObjects(0, nil, 0, 250, 0x04FF)
		end
	end,
	close = function() RemoveDir(dir) end,
}
