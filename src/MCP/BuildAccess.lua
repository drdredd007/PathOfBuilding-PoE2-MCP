-- Operations shared by the GUI session and isolated calculation worker.
local access = {}

local function finite(value)
	return type(value) == "number" and value == value and math.abs(value) < math.huge
end

function access.summary(build)
	local env = build.calcsTab.mainEnv
	local stats = {}
	for name, value in pairs(env.player.output) do
		if finite(value) or type(value) == "boolean" or type(value) == "string" then
			stats[name] = value
		end
	end
	local groups = {}
	for i, group in ipairs(build.skillsTab.socketGroupList) do
		local gems = {}
		for j, gem in ipairs(group.gemList) do
			gems[j] = { name = gem.nameSpec, id = gem.gemId, level = gem.level, quality = gem.quality, enabled = gem.enabled }
		end
		groups[i] = { label = group.displayLabel or group.label, enabled = group.enabled, slot = group.slot, gems = gems }
	end
	return {
		name = build.buildName, level = build.characterLevel, class = build.spec.curClassName,
		ascendancy = build.spec.curAscendClassName, mainGroup = build.mainSocketGroup,
		skill = env.player.mainSkill.activeEffect.grantedEffect.name,
		weaponSet = build.itemsTab.useSecondWeaponSet and 2 or 1,
		groups = groups, stats = stats, version = launch.versionNumber,
	}
end

function access.export(build)
	return assert(build:SaveDB("code"), "Build export failed")
end

function access.setGem(build, args)
	local tab = build.skillsTab
	local group = assert(tab.socketGroupList[args.group], "Unknown socket group")
	assert(not group.source, "Item-granted groups cannot be edited")
	local gem = assert(group.gemList[args.slot], "Unknown gem slot")
	assert(gem.nameSpec == args.expectedName, "Gem changed; read the build again")
	assert(args.name or type(args.enabled) == "boolean", "Provide a gem name or enabled state")
	local replacement
	if args.name then
		for _, data in pairs(build.data.gems) do
			if data.name == args.name or data.id == args.name then
				assert(not replacement, "Ambiguous gem name; use its gem ID")
				replacement = data
			end
		end
		assert(replacement, "Unknown replacement gem")
		assert(replacement.grantedEffect and replacement.grantedEffect.support, "Replacement must be a support gem")
		assert(gem.gemData and gem.gemData.grantedEffect.support, "Select a support gem slot")
	end
	if replacement then
		gem.gemId = replacement.id
		gem.skillId = nil
		gem.level = tab:ProcessGemLevel(replacement)
		gem.naturalMaxLevel = gem.level
	end
	if type(args.enabled) == "boolean" then gem.enabled = args.enabled end
	tab:ProcessSocketGroup(group)
	if tab.displayGroup == group then tab:SetDisplayGroup(group) end
	tab:AddUndoState()
	build.buildFlag = true
end
return access
