# SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
# SPDX-License-Identifier: MIT OR Apache-2.0
extends Node3D
## Wishsmith Agent Passport — Native Godot 4.4.1 Demo 1 (Co-Op Voxel & Pantry Sandbox)
## Wired to PassportClient.gd (`wishsmith.passport/1`), grounded strictly at y = 0.0.

const VOXEL_SIZE := 0.75

const MAT_COLORS := {
	1: Color("#8d99ae"), # stone
	2: Color("#c88d55"), # oak_wall
	3: Color("#6b4423"), # dark_trim
	4: Color("#b55239"), # cedar_roof
	5: Color("#8ecae6"), # glass
	6: Color("#5c3416"), # door
	7: Color("#a47148"), # fence_post
	8: Color("#52b788"), # garden_turf
	9: Color("#ddb892"), # porch_plank
	10: Color("#9e3b33"), # chimney_brick
	11: Color("#ffd166"), # lantern
	12: Color("#525e66"), # slate_roof
}

const CRITTER_PALETTE := {
	"animal_cow": { "color": Color("#f5f3ef"), "dims": Vector3(0.75, 0.75, 1.1) },
	"animal_koala": { "color": Color("#9ca3af"), "dims": Vector3(0.45, 0.55, 0.45) },
	"animal_rain_frog": { "color": Color("#84cc16"), "dims": Vector3(0.38, 0.30, 0.38) },
	"animal_red_panda": { "color": Color("#e05a2b"), "dims": Vector3(0.46, 0.54, 0.72) },
	"animal_axolotl": { "color": Color("#f472b6"), "dims": Vector3(0.36, 0.28, 0.56) },
	"animal_dragon_baby": { "color": Color("#f97316"), "dims": Vector3(0.60, 0.75, 0.65) },
	"animal_penguin": { "color": Color("#1e293b"), "dims": Vector3(0.40, 0.68, 0.40) },
	"animal_capybara": { "color": Color("#a16207"), "dims": Vector3(0.55, 0.58, 0.85) },
	"animal_fox": { "color": Color("#ea580c"), "dims": Vector3(0.42, 0.58, 0.72) },
	"animal_bee": { "color": Color("#facc15"), "dims": Vector3(0.30, 0.28, 0.28) },
	"animal_owl": { "color": Color("#78350f"), "dims": Vector3(0.38, 0.52, 0.38) },
	"animal_sheep": { "color": Color("#f8fafc"), "dims": Vector3(0.62, 0.72, 0.86) },
	"animal_chicken": { "color": Color("#fef08a"), "dims": Vector3(0.34, 0.42, 0.44) },
	"animal_otter": { "color": Color("#92400e"), "dims": Vector3(0.45, 0.65, 0.72) },
	"animal_hedgehog": { "color": Color("#b45309"), "dims": Vector3(0.34, 0.34, 0.42) },
	"animal_bunny": { "color": Color("#d97706"), "dims": Vector3(0.36, 0.48, 0.46) },
	"animal_corgi": { "color": Color("#ea580c"), "dims": Vector3(0.44, 0.56, 0.78) },
	"animal_cat_calico": { "color": Color("#f59e0b"), "dims": Vector3(0.38, 0.52, 0.64) },
	"animal_panda_giant": { "color": Color("#f8fafc"), "dims": Vector3(0.75, 1.05, 0.85) },
	"animal_turtle": { "color": Color("#15803d"), "dims": Vector3(0.44, 0.38, 0.52) },
	"animal_flamingo": { "color": Color("#fb7185"), "dims": Vector3(0.46, 1.15, 0.58) },
	"animal_duckling": { "color": Color("#fde047"), "dims": Vector3(0.30, 0.36, 0.36) },
	"animal_sloth": { "color": Color("#a16207"), "dims": Vector3(0.48, 0.72, 0.52) },
	"animal_squirrel": { "color": Color("#c2410c"), "dims": Vector3(0.32, 0.42, 0.44) },
	"animal_ladybug": { "color": Color("#dc2626"), "dims": Vector3(0.24, 0.26, 0.28) },
	"animal_butterfly": { "color": Color("#fb923c"), "dims": Vector3(0.42, 0.35, 0.26) },
	"animal_dolphin": { "color": Color("#38bdf8"), "dims": Vector3(0.52, 0.95, 1.15) },
	"animal_whale_baby": { "color": Color("#2563eb"), "dims": Vector3(0.92, 1.10, 1.35) },
	"animal_unicorn_baby": { "color": Color("#f5d0fe"), "dims": Vector3(0.54, 0.98, 0.96) },
	"prop_treehouse_cozy": { "color": Color("#65a30d"), "dims": Vector3(1.6, 2.2, 1.6) },
	"prop_lighthouse_coastal": { "color": Color("#ef4444"), "dims": Vector3(1.2, 2.4, 1.2) },
	"prop_pirate_ship": { "color": Color("#7c2d12"), "dims": Vector3(1.1, 1.8, 2.0) },
	"prop_hot_air_balloon": { "color": Color("#f43f5e"), "dims": Vector3(1.4, 2.1, 1.4) },
	"human_knight_cozy": { "color": Color("#94a3b8"), "dims": Vector3(0.55, 1.25, 0.45) },
	"human_wizard_sage": { "color": Color("#7e22ce"), "dims": Vector3(0.58, 1.35, 0.48) },
	"human_astronaut_kid": { "color": Color("#e2e8f0"), "dims": Vector3(0.56, 1.22, 0.50) },
	"human_pirate_captain": { "color": Color("#991b1b"), "dims": Vector3(0.58, 1.30, 0.48) },
	"plat_bouncy_mushroom": { "color": Color("#ef4444"), "dims": Vector3(0.85, 0.75, 0.85) },
	"party_trophy_cup": { "color": Color("#eab308"), "dims": Vector3(0.52, 0.82, 0.52) },
	"race_boost_pad": { "color": Color("#22d3ee"), "dims": Vector3(1.10, 0.16, 1.10) },
	"anim_hero_knight": { "color": Color("#64748b"), "dims": Vector3(0.58, 1.28, 0.48) },
	"anim_baby_trex": { "color": Color("#22c55e"), "dims": Vector3(0.65, 0.95, 1.05) },
	"anim_penguin_waddle": { "color": Color("#0f172a"), "dims": Vector3(0.42, 0.70, 0.42) },
	"anim_koala_cute": { "color": Color("#9ca3af"), "dims": Vector3(0.45, 0.55, 0.45) },
	"anim_dairy_cow": { "color": Color("#f5f3ef"), "dims": Vector3(0.75, 0.75, 1.1) },
	"anim_rain_frog": { "color": Color("#84cc16"), "dims": Vector3(0.38, 0.30, 0.38) },
	"anim_friendly_spider": { "color": Color("#4c1d95"), "dims": Vector3(0.36, 0.30, 0.36) },
	"anim_red_panda": { "color": Color("#e05a2b"), "dims": Vector3(0.46, 0.54, 0.72) },
	"anim_earthworm_buddy": { "color": Color("#ec4899"), "dims": Vector3(0.24, 0.24, 0.34) },
	"anim_hero_adventurer": { "color": Color("#38bdf8"), "dims": Vector3(0.55, 1.25, 0.45) },
	"anim_hero_wizard": { "color": Color("#7e22ce"), "dims": Vector3(0.58, 1.35, 0.48) },
	"anim_hero_racer": { "color": Color("#ef4444"), "dims": Vector3(0.55, 1.25, 0.45) },
	"anim_hero_gardener": { "color": Color("#22c55e"), "dims": Vector3(0.55, 1.25, 0.45) },
	"anim_hero_chef": { "color": Color("#f8fafc"), "dims": Vector3(0.55, 1.25, 0.45) },
	"anim_golf_windmill_spin": { "color": Color("#dc2626"), "dims": Vector3(1.10, 1.65, 1.10) },
	"anim_plat_warp_pipe_tube": { "color": Color("#16a34a"), "dims": Vector3(0.85, 1.05, 0.85) },
	"anim_plat_spring_bounce": { "color": Color("#eab308"), "dims": Vector3(0.75, 0.65, 0.75) },
	"anim_party_treasure_chest": { "color": Color("#b45309"), "dims": Vector3(0.85, 0.72, 0.68) },
	"anim_party_prize_wheel_spin": { "color": Color("#ec4899"), "dims": Vector3(0.95, 1.45, 0.75) },
	"anim_cozy_lantern_sway": { "color": Color("#fde047"), "dims": Vector3(0.42, 0.72, 0.42) },
	"prop_lantern": { "color": Color("#fde047"), "dims": Vector3(0.35, 0.55, 0.35) },
	"prop_oak_tree": { "color": Color("#166534"), "dims": Vector3(1.10, 2.20, 1.10) },
}

var player: CharacterBody3D
var cam: Camera3D
var agent_avatar: Node3D
var voxel_root: Node3D
var entity_root: Node3D
var hud_top: Label
var hud_bottom: Label
var passport_client: PassportClient
var voxel_nodes: Dictionary = {}
var _materials: Dictionary = {}
var last_zobrist: String = "showcase"
var status_banner: String = "Offline Showcase (press C to connect)"

func _ready() -> void:
	_setup_env()
	_build_ground()
	_build_player()
	_build_agent_avatar()

	voxel_root = Node3D.new()
	voxel_root.name = "VoxelPlot"
	voxel_root.set_meta("wishsmith_entity", true)
	add_child(voxel_root)

	entity_root = Node3D.new()
	entity_root.name = "PantryEntities"
	add_child(entity_root)

	_spawn_showcase_mansion()
	_setup_passport()
	_build_hud()

func _setup_env() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_SKY
	var sky := Sky.new()
	var sky_mat := ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color("#38bdf8")
	sky_mat.sky_horizon_color = Color("#bae6fd")
	sky_mat.ground_bottom_color = Color("#3f7d3a")
	sky_mat.ground_horizon_color = Color("#7ed957")
	sky.sky_material = sky_mat
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)

	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-48, 32, 0)
	sun.light_energy = 1.25
	sun.shadow_enabled = true
	add_child(sun)

	cam = Camera3D.new()
	cam.position = Vector3(11.0, 10.5, 16.0)
	cam.current = true
	add_child(cam)
	cam.look_at(Vector3(0.0, 2.2, -2.5))

func _build_ground() -> void:
	var floor_body := StaticBody3D.new()
	floor_body.position = Vector3(0.0, -0.5, 0.0)
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = Vector3(64.0, 1.0, 64.0)
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color("#58a84b")
	bm.material = mat
	mi.mesh = bm
	floor_body.add_child(mi)

	var cs := CollisionShape3D.new()
	var sh := BoxShape3D.new()
	sh.size = Vector3(64.0, 1.0, 64.0)
	cs.shape = sh
	floor_body.add_child(cs)
	add_child(floor_body)

	# Spawn pad ring flush on y = 0.0
	var pad := MeshInstance3D.new()
	var pm := BoxMesh.new()
	pm.size = Vector3(2.4, 0.06, 2.4)
	var pmat := StandardMaterial3D.new()
	pmat.albedo_color = Color("#d8dee9")
	pm.material = pmat
	pad.mesh = pm
	pad.position = Vector3(0.0, 0.03, 7.5)
	add_child(pad)

func _build_player() -> void:
	player = CharacterBody3D.new()
	player.position = Vector3(0.0, 0.6, 7.5)
	var mi := MeshInstance3D.new()
	var cap := CapsuleMesh.new()
	cap.radius = 0.35
	cap.height = 1.2
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color("#1b8a9c")
	cap.material = mat
	mi.mesh = cap
	player.add_child(mi)

	var cs := CollisionShape3D.new()
	var sh := CapsuleShape3D.new()
	sh.radius = 0.35
	sh.height = 1.2
	cs.shape = sh
	player.add_child(cs)
	add_child(player)

func _build_agent_avatar() -> void:
	agent_avatar = Node3D.new()
	agent_avatar.set_meta("wishsmith_entity", true)
	agent_avatar.position = Vector3(2.5, 0.0, 5.5)
	var body := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = Vector3(0.55, 0.9, 0.45)
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color("#2ec4e6")
	bm.material = mat
	body.mesh = bm
	body.position = Vector3(0.0, 0.45, 0.0)
	agent_avatar.add_child(body)

	var head := MeshInstance3D.new()
	var hm := BoxMesh.new()
	hm.size = Vector3(0.45, 0.45, 0.45)
	var hmat := StandardMaterial3D.new()
	hmat.albedo_color = Color("#f0f9ff")
	hm.material = hmat
	head.mesh = hm
	head.position = Vector3(0.0, 1.15, 0.0)
	agent_avatar.add_child(head)
	add_child(agent_avatar)

func _get_voxel_mat(kind: int) -> StandardMaterial3D:
	if _materials.has(kind):
		return _materials[kind]
	var mat := StandardMaterial3D.new()
	mat.albedo_color = MAT_COLORS.get(kind, Color.WHITE)
	_materials[kind] = mat
	return mat

func _set_voxel(gx: int, gy: int, gz: int, kind: int) -> void:
	var key := "%d,%d,%d" % [gx, gy, gz]
	if voxel_nodes.has(key):
		var old_n: Node = voxel_nodes[key]
		old_n.queue_free()
		voxel_nodes.erase(key)
	if kind <= 0:
		return

	var box := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = Vector3(VOXEL_SIZE * 0.97, VOXEL_SIZE * 0.98, VOXEL_SIZE * 0.97)
	bm.material = _get_voxel_mat(kind)
	box.mesh = bm
	box.position = Vector3(
		(gx - 32) * VOXEL_SIZE,
		gy * VOXEL_SIZE + VOXEL_SIZE * 0.5,
		(gz - 32) * VOXEL_SIZE
	)
	voxel_root.add_child(box)
	voxel_nodes[key] = box

func _spawn_showcase_mansion() -> void:
	var ox := 27
	var oz := 24
	var w := 10
	var d := 8

	# Stone foundation
	for z in range(oz, oz + d):
		for x in range(ox, ox + w):
			_set_voxel(x, 0, z, 1)

	# 2-story framed wooden mansion
	for story in range(2):
		var by := 1 + story * 4
		for y in range(by, by + 4):
			for z in range(oz, oz + d):
				for x in range(ox, ox + w):
					if x != ox and x != ox + w - 1 and z != oz and z != oz + d - 1:
						continue
					var corner := (x == ox or x == ox + w - 1) and (z == oz or z == oz + d - 1)
					if story == 0 and z == oz + d - 1 and (x == ox + 4 or x == ox + 5) and y - by <= 1:
						continue
					var kind := 3 if corner or y == by + 3 else 2
					if not corner and y == by + 1 and (x == ox + 2 or x == ox + w - 3 or z == oz + 2 or z == oz + d - 3):
						kind = 5
					_set_voxel(x, y, z, kind)

	# Stepped gable roof + brick chimney
	for t in range(4):
		for x in range(ox, ox + w):
			_set_voxel(x, 9 + t, oz + t, 4)
			_set_voxel(x, 9 + t, oz + d - 1 - t, 4)
		for z in range(oz + t + 1, oz + d - 1 - t):
			_set_voxel(ox, 9 + t, z, 2)
			_set_voxel(ox + w - 1, 9 + t, z, 2)
	for y in range(9, 14):
		_set_voxel(ox + w - 3, y, oz + 1, 10)

	# Front porch + grounded columns + lantern
	for z in range(oz + d, oz + d + 2):
		for x in range(ox + 1, ox + w - 1):
			_set_voxel(x, 0, z, 9)
			_set_voxel(x, 4, z, 4)
	for cx in [ox + 1, ox + 3, ox + 6, ox + w - 2]:
		for y in range(1, 4):
			_set_voxel(cx, y, oz + d + 1, 3)
	_set_voxel(ox + 1, 3, oz + d, 11)

	# Fenced yard + grounded Pantry critters (2 cows + koala + rain frog)
	var yox := ox + w + 2
	for z in range(oz, oz + d):
		for x in range(yox, yox + 8):
			_set_voxel(x, 0, z, 8)
			if x == yox or x == yox + 7 or z == oz or z == oz + d - 1:
				if not (z == oz + d - 1 and (x == yox + 3 or x == yox + 4)):
					_set_voxel(x, 1, z, 7)

	_spawn_critter("animal_cow", Vector3(6.2, 0.0, -3.5), Color("#f5f3ef"), Vector3(0.75, 0.75, 1.1))
	_spawn_critter("animal_cow", Vector3(8.5, 0.0, -2.5), Color("#f5f3ef"), Vector3(0.75, 0.75, 1.1))
	_spawn_critter("animal_koala", Vector3(7.3, 0.0, -1.2), Color("#9ca3af"), Vector3(0.45, 0.55, 0.45))
	_spawn_critter("animal_rain_frog", Vector3(-3.8, 0.0, 3.2), Color("#84cc16"), Vector3(0.38, 0.30, 0.38))

func _find_animation_player(root: Node) -> AnimationPlayer:
	if root is AnimationPlayer:
		return root
	for ch in root.get_children():
		var found := _find_animation_player(ch)
		if found != null:
			return found
	return null

func _resolve_glb_path(asset_id: String) -> String:
	var candidates: Array[String] = []
	var b7_dir := OS.get_environment("PASSPORT_BATCH7_DIR")
	if b7_dir != "":
		candidates.append(b7_dir.path_join("assets").path_join(asset_id + ".glb"))
		candidates.append(b7_dir.path_join(asset_id + ".glb"))
	var drops_dir := OS.get_environment("PASSPORT_FORGE_DROPS_DIR")
	if drops_dir != "":
		candidates.append(drops_dir.path_join("batch_7_living_rigged_animated_creatures_heroes_and_props/assets").path_join(asset_id + ".glb"))
	for p in candidates:
		if FileAccess.file_exists(p):
			return p
	return ""

func _ensure_physics_colliders(root: Node, fallback_dims: Vector3) -> int:
	var added := 0
	var stack: Array[Node] = [root]
	while stack.size() > 0:
		var node: Node = stack.pop_back()
		if node is CollisionObject3D:
			var has_shape := false
			for ch in node.get_children():
				if ch is CollisionShape3D:
					has_shape = true
					break
			if not has_shape:
				var cs := CollisionShape3D.new()
				var sh := BoxShape3D.new()
				sh.size = fallback_dims
				cs.shape = sh
				cs.position = Vector3(0.0, fallback_dims.y * 0.5, 0.0)
				node.add_child(cs)
				added += 1
		for ch in node.get_children():
			stack.append(ch)
	return added

func _try_spawn_glb_critter(asset_id: String, pos: Vector3, clip_name: String = "idle", fallback_dims: Vector3 = Vector3(0.6, 0.8, 0.6)) -> Node3D:
	var glb_path := _resolve_glb_path(asset_id)
	if glb_path == "":
		return null
	var doc := GLTFDocument.new()
	var gltf_state := GLTFState.new()
	if doc.append_from_file(glb_path, gltf_state) != OK:
		return null
	var scene := doc.generate_scene(gltf_state)
	if scene == null:
		return null
	scene.name = asset_id
	scene.position = pos
	scene.set_meta("wishsmith_entity", true)
	_ensure_physics_colliders(scene, fallback_dims)
	var ap := _find_animation_player(scene)
	if ap != null:
		var clips: PackedStringArray = ap.get_animation_list()
		if clips.size() > 0:
			var chosen: String = clip_name if clip_name in clips else ("idle" if "idle" in clips else clips[0])
			var anim := ap.get_animation(chosen)
			if anim != null:
				anim.loop_mode = Animation.LOOP_LINEAR
			ap.play(chosen)
	return scene

func _spawn_critter(asset_id: String, pos: Vector3, col: Color, dims: Vector3, clip_name: String = "idle") -> void:
	var glb_node := _try_spawn_glb_critter(asset_id, pos, clip_name, dims)
	if glb_node != null:
		entity_root.add_child(glb_node)
		return
	var n := Node3D.new()
	n.name = asset_id
	n.set_meta("wishsmith_entity", true)
	n.position = pos
	var body := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = dims
	var mat := StandardMaterial3D.new()
	mat.albedo_color = col
	bm.material = mat
	body.mesh = bm
	body.position = Vector3(0.0, dims.y * 0.5, 0.0)
	n.add_child(body)
	entity_root.add_child(n)

func _setup_passport() -> void:
	passport_client = PassportClient.new()
	passport_client.auto_connect = false
	passport_client.passport_connected.connect(_on_connected)
	passport_client.passport_disconnected.connect(_on_disconnected)
	passport_client.block_batch_received.connect(_on_block_batch)
	passport_client.entity_spawned.connect(_on_entity_spawned)
	passport_client.build_completed.connect(_on_build_completed)
	passport_client.rollback_requested.connect(_on_rollback)
	passport_client.coop_result_received.connect(_on_coop_result)
	passport_client.guard_blocked.connect(_on_guard_blocked)
	passport_client.state_received.connect(_on_state_received)
	passport_client.skill_saved.connect(_on_skill_saved)
	passport_client.snapshot_imported.connect(_on_snapshot_imported)
	passport_client.patch_undone.connect(_on_patch_undone)
	passport_client.patch_redone.connect(_on_patch_redone)
	passport_client.room_state_received.connect(_on_room_state_received)
	add_child(passport_client)
	var env_ws := OS.get_environment("PASSPORT_WS_URL")
	if env_ws != "":
		passport_client.ws_url = env_ws
		passport_client.auto_reconnect = true
		status_banner = "Connecting..."
		passport_client.connect_passport(env_ws)

func _clear_world() -> void:
	for k in voxel_nodes.keys():
		var n: Node = voxel_nodes[k]
		if is_instance_valid(n):
			n.queue_free()
	voxel_nodes.clear()
	for child in entity_root.get_children():
		child.queue_free()

func _apply_full_snapshot(snap: Dictionary) -> void:
	_clear_world()
	var blks: Variant = snap.get("blocks", [])
	if typeof(blks) == TYPE_ARRAY:
		for b in blks:
			if typeof(b) == TYPE_ARRAY and b.size() >= 4:
				_set_voxel(int(b[0]), int(b[1]), int(b[2]), int(b[3]))
	var ents: Variant = snap.get("entities", [])
	if typeof(ents) == TYPE_ARRAY:
		for ent in ents:
			if typeof(ent) == TYPE_DICTIONARY:
				_on_entity_spawned(ent)
	var z := str(snap.get("zobrist_hash", ""))
	if z != "":
		last_zobrist = z
	_update_hud()

func _on_connected(server_info: Dictionary) -> void:
	status_banner = "Connected (wishsmith.passport/1)"
	var st: Variant = server_info.get("state", {})
	if typeof(st) == TYPE_DICTIONARY and st.size() > 0:
		_apply_full_snapshot(st)
	else:
		_update_hud()

func _on_disconnected() -> void:
	status_banner = "Disconnected (auto-reconnect active)"
	_update_hud()

func _on_block_batch(ops: Array, _bp_id: String) -> void:
	for op in ops:
		if typeof(op) == TYPE_DICTIONARY:
			_set_voxel(int(op.get("x", 0)), int(op.get("y", 0)), int(op.get("z", 0)), int(op.get("kind", 0)))
	_update_hud()

func _on_entity_spawned(ent: Dictionary) -> void:
	var asset_id := str(ent.get("asset_id", "pantry_prop"))
	var style: Dictionary = CRITTER_PALETTE.get(asset_id, { "color": Color("#eab308"), "dims": Vector3(0.5, 0.5, 0.5) })
	var p: Variant = ent.get("pos", [0, 0, 0])
	var px := float(p[0]) if typeof(p) == TYPE_ARRAY and p.size() >= 1 else 0.0
	var py := float(p[1]) * VOXEL_SIZE if typeof(p) == TYPE_ARRAY and p.size() >= 2 else 0.0
	var pz := float(p[2]) if typeof(p) == TYPE_ARRAY and p.size() >= 3 else 0.0
	var clip_name := str(ent.get("anim_clip", "idle"))
	_spawn_critter(asset_id, Vector3((px - 32.0) * VOXEL_SIZE, py, (pz - 32.0) * VOXEL_SIZE), style["color"], style["dims"], clip_name)

func _on_build_completed(result: Dictionary) -> void:
	var z := str(result.get("zobrist_after", ""))
	if z != "":
		last_zobrist = z
	status_banner = "Build PASS (%s · %s blocks)" % [str(result.get("skill", "skill")), str(result.get("blocks_changed", 0))]
	_update_hud()

func _on_rollback(snapshot: Dictionary) -> void:
	var st: Variant = snapshot.get("state", snapshot)
	if typeof(st) == TYPE_DICTIONARY:
		_apply_full_snapshot(st)
	status_banner = "Undo Restored (%s)" % last_zobrist
	_update_hud()

func _on_state_received(st: Dictionary) -> void:
	_apply_full_snapshot(st)
	status_banner = "State Synced (%s)" % last_zobrist
	_update_hud()

func _on_coop_result(result: Dictionary) -> void:
	if bool(result.get("ok", false)):
		var st: Variant = result.get("state", {})
		if typeof(st) == TYPE_DICTIONARY and st.size() > 0:
			_apply_full_snapshot(st)
		status_banner = "Co-Op %s OK" % str(result.get("action", "done"))
	else:
		status_banner = "Co-Op Blocked: %s" % str(result.get("code", "error"))
	_update_hud()

func _on_guard_blocked(findings: Array) -> void:
	var code := "GUARD_BLOCKED"
	if findings.size() > 0 and typeof(findings[0]) == TYPE_DICTIONARY:
		code = str(findings[0].get("code", code))
	status_banner = "Doubt Kit Blocked: %s" % code
	_update_hud()

func _on_skill_saved(info: Dictionary) -> void:
	status_banner = "Voyager Skill Learned: %s" % str(info.get("skill", "skill"))
	_update_hud()

func _on_snapshot_imported(info: Dictionary) -> void:
	var st: Variant = info.get("state", {})
	if typeof(st) == TYPE_DICTIONARY and st.size() > 0:
		_apply_full_snapshot(st)
	status_banner = "Snapshot Loaded (%s)" % last_zobrist
	_update_hud()

func _on_patch_undone(info: Dictionary) -> void:
	var st: Variant = info.get("state", {})
	if typeof(st) == TYPE_DICTIONARY and st.size() > 0:
		_apply_full_snapshot(st)
	status_banner = "RFC 6902 Undo (%s)" % last_zobrist
	_update_hud()

func _on_patch_redone(info: Dictionary) -> void:
	var st: Variant = info.get("state", {})
	if typeof(st) == TYPE_DICTIONARY and st.size() > 0:
		_apply_full_snapshot(st)
	status_banner = "RFC 6902 Redo (%s)" % last_zobrist
	_update_hud()

func _on_room_state_received(info: Dictionary) -> void:
	var rid := str(info.get("room_id", ""))
	if rid != "":
		status_banner = "Room #%s (%s members)" % [rid, str(info.get("member_count", 1))]
	_update_hud()

func _unhandled_input(event: InputEvent) -> void:
	if not (event is InputEventKey and event.pressed and not event.echo):
		return
	var ke := event as InputEventKey
	match ke.keycode:
		KEY_1:
			passport_client.send_prompt("Build me a 2-story wooden mansion 10 blocks over there with a porch and 2 cows + a koala in a fenced yard", Vector3(32, 0, 44), Vector3(0, 0, -1))
		KEY_2:
			passport_client.compose_village("enchanted_sanctuary")
		KEY_3:
			passport_client.execute_skill("spawn_pantry_asset", {"asset_id": "animal_red_panda", "pos": [30, 0, 38], "yaw": 0})
		KEY_U:
			passport_client.request_rollback("latest")
		KEY_R:
			passport_client.request_state()
		KEY_C:
			passport_client.connect_passport()

func _build_hud() -> void:
	var cl := CanvasLayer.new()
	add_child(cl)
	hud_top = Label.new()
	hud_top.position = Vector2(18, 14)
	cl.add_child(hud_top)

	hud_bottom = Label.new()
	hud_bottom.position = Vector2(18, 680)
	hud_bottom.text = "WASD: Walk | Space: Jump | 1: Mansion | 2: Sanctuary | 3: Spawn Panda | U: Undo | R: Sync | C: Connect"
	cl.add_child(hud_bottom)
	_update_hud()

func _update_hud() -> void:
	if hud_top:
		hud_top.text = "Wishsmith Passport Godot 4.4.1 | Voxels: %d | Critters: %d | Zobrist: %s | %s" % [voxel_nodes.size(), entity_root.get_child_count(), last_zobrist, status_banner]

func _physics_process(delta: float) -> void:
	var ix := Input.get_axis("move_left", "move_right")
	var iz := Input.get_axis("move_forward", "move_back")
	var vel := player.velocity
	vel.x = ix * 6.5
	vel.z = iz * 6.5
	if not player.is_on_floor():
		vel.y -= 18.0 * delta
	elif Input.is_action_just_pressed("jump"):
		vel.y = 6.5
	else:
		vel.y = 0.0
	player.velocity = vel
	player.move_and_slide()

	var target_cam := player.position + Vector3(11.0, 9.5, 9.0)
	cam.position = cam.position.lerp(target_cam, minf(1.0, delta * 4.0))
	cam.look_at(player.position + Vector3(0.0, 1.8, -5.0))
