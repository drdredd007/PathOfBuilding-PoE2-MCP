if launch.mcpAttached then return end
local bridge = LoadModule("MCP/Live")
launch.mcpAttached = true
APP_NAME = APP_NAME .. " MCP"
local onFrame, onExit = launch.OnFrame, launch.OnExit

function launch:OnFrame()
	onFrame(self)
	bridge.poll(self.main)
end

function launch:OnExit()
	bridge.close()
	onExit(self)
end
