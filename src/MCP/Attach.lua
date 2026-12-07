if launch.mcpAttached then return end
local bridge = LoadModule("MCP/Live")
launch.mcpAttached = true
APP_NAME = APP_NAME .. " MCP"
local onFrame, onExit, checkUpdate = launch.OnFrame, launch.OnExit, launch.CheckForUpdate

-- SimpleGraphic stops dispatching Lua frames in an idle, unfocused window unless
-- a coroutine is waiting. Keep the actual request consumer as that coroutine.
local consumer = coroutine.create(function()
	while true do bridge.poll(coroutine.yield()) end
end)
assert(coroutine.resume(consumer))

function launch:OnFrame()
	onFrame(self)
	local ok, err = coroutine.resume(consumer, self.main)
	if not ok then error(err) end
	if not next(self.subScripts) then bridge.waitWhenInactive() end
end

function launch:OnExit()
	bridge.close()
	onExit(self)
end

-- The stock integrity check would offer to restore the fork's entry point
-- even on the same release. Use the official updater when a new release exists.
function launch:CheckForUpdate(background)
	if self.updateCheckRunning then return end
	self.lastUpdateCheck = GetTime()
	self.updateCheckRunning = true
	local url = "https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/master/manifest.xml"
	self:DownloadPage(url, function(response, err)
		self.updateCheckRunning = false
		local nodes = response and common.xml.ParseXML(response.body)
		local version
		for _, node in ipairs(nodes and nodes[1] or {}) do
			if type(node) == "table" and node.elem == "Version" then version = node.attrib.number end
		end
		if not version then
			self.updateErrMsg = err or "Could not read the upstream PoE2 version"
		elseif version ~= self.versionNumber then
			checkUpdate(self, background)
		elseif not background then
			self.updateAvailable = "none"
		end
	end)
end
