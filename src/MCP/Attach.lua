if launch.mcpAttached then return end
local bridge = LoadModule("MCP/Live")
launch.mcpAttached = true
APP_NAME = APP_NAME .. " MCP"
local onFrame, onExit = launch.OnFrame, launch.OnExit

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
