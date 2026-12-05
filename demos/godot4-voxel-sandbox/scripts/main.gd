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

func _spawn_critter(asset_id: String, pos: Vector3, col: Color, dims: Vector3) -> void:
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
	passport_client.block_batch_received.connect(_on_block_batch)
	passport_client.entity_spawned.connect(_on_entity_spawned)
	add_child(passport_client)

func _on_block_batch(ops: Array, _bp_id: String) -> void:
	for op in ops:
		if typeof(op) == TYPE_DICTIONARY:
			_set_voxel(int(op.get("x", 0)), int(op.get("y", 0)), int(op.get("z", 0)), int(op.get("kind", 0)))
	_update_hud()

func _on_entity_spawned(ent: Dictionary) -> void:
	var p: Array = ent.get("pos", [0, 0, 0])
	_spawn_critter(str(ent.get("asset_id", "pantry_prop")), Vector3((float(p[0]) - 32) * VOXEL_SIZE, 0.0, (float(p[2]) - 32) * VOXEL_SIZE), Color("#eab308"), Vector3(0.5, 0.5, 0.5))

func _build_hud() -> void:
	var cl := CanvasLayer.new()
	add_child(cl)
	hud_top = Label.new()
	hud_top.position = Vector2(18, 14)
	cl.add_child(hud_top)

	hud_bottom = Label.new()
	hud_bottom.position = Vector2(18, 680)
	hud_bottom.text = "WASD/Arrows: Walk | Space: Jump | Protocol: wishsmith.passport/1 (PassportClient.gd)"
	cl.add_child(hud_bottom)
	_update_hud()

func _update_hud() -> void:
	if hud_top:
		hud_top.text = "Wishsmith Passport Godot 4.4.1 Sandbox | Voxels: %d | Critters: %d" % [voxel_nodes.size(), entity_root.get_child_count()]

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
