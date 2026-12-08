# SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
# SPDX-License-Identifier: MIT OR Apache-2.0
extends Node3D
## Wishsmith Agent Passport — Native Godot 4.4.1 Demo 2 (60 Hz Dual-Loop Kart Racer)
## 60 Hz deterministic spline reflex controller + PassportClient.gd async tactical updates.

const TRACK_SEGMENTS := 72
const TRACK_RX := 38.0
const TRACK_RZ := 24.0
const TRACK_HALF_W := 5.5

var player: CharacterBody3D
var player_heading := 0.0
var player_speed := 0.0
var player_boost := 0.0
var cam: Camera3D
var ai_karts: Array[Dictionary] = []
var passport_client: PassportClient
var hud_top: Label
var hud_bottom: Label
var telemetry_accum := 0.0
var reflex_ms := 0.05
var ws_connected: bool = false
var strategy_updates: int = 0
var last_banter: String = "Offline Local Coach (press C to connect)"
var autopilot: bool = false
var player_u: float = 0.012

func _ready() -> void:
	_setup_env()
	_build_track()
	_build_player_kart()
	_build_ai_karts()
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
	sun.rotation_degrees = Vector3(-50, 28, 0)
	sun.light_energy = 1.25
	add_child(sun)

	cam = Camera3D.new()
	cam.position = Vector3(TRACK_RX, 5.2, 10.0)
	cam.current = true
	add_child(cam)
	cam.look_at(Vector3(TRACK_RX, 0.8, -4.0))

func _track_point(u: float) -> Dictionary:
	var ang := u * TAU
	var x := cos(ang) * TRACK_RX + sin(ang * 2.0) * 4.0
	var z := -sin(ang) * TRACK_RZ
	var dx := -sin(ang) * TRACK_RX + 2.0 * cos(ang * 2.0) * 4.0
	var dz := -cos(ang) * TRACK_RZ
	var tang := Vector3(dx, 0.0, dz).normalized()
	var right := Vector3(-tang.z, 0.0, tang.x)
	return { "pos": Vector3(x, 0.0, z), "tang": tang, "right": right }

func _build_track() -> void:
	var meadow := StaticBody3D.new()
	meadow.position = Vector3(0.0, -0.5, 0.0)
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = Vector3(140.0, 1.0, 110.0)
	var mmat := StandardMaterial3D.new()
	mmat.albedo_color = Color("#4a9b40")
	bm.material = mmat
	mi.mesh = bm
	meadow.add_child(mi)
	var cs := CollisionShape3D.new()
	var sh := BoxShape3D.new()
	sh.size = Vector3(140.0, 1.0, 110.0)
	cs.shape = sh
	meadow.add_child(cs)
	add_child(meadow)

	var road_mat := StandardMaterial3D.new()
	road_mat.albedo_color = Color("#2b303a")
	var kerb_red := StandardMaterial3D.new()
	kerb_red.albedo_color = Color("#dc2626")
	var kerb_wht := StandardMaterial3D.new()
	kerb_wht.albedo_color = Color("#f8fafc")

	for i in range(TRACK_SEGMENTS):
		var u := float(i) / float(TRACK_SEGMENTS)
		var pt := _track_point(u)
		var seg := MeshInstance3D.new()
		var sm := BoxMesh.new()
		sm.size = Vector3(TRACK_HALF_W * 2.0, 0.06, 4.4)
		sm.material = road_mat
		seg.mesh = sm
		seg.position = pt["pos"] + Vector3(0.0, 0.03, 0.0)
		seg.rotation.y = atan2(pt["tang"].x, pt["tang"].z)
		add_child(seg)
		if i == 0:
			var finish := MeshInstance3D.new()
			var fm := BoxMesh.new()
			fm.size = Vector3(TRACK_HALF_W * 2.0, 0.06, 1.2)
			fm.material = kerb_wht
			finish.mesh = fm
			finish.position = pt["pos"] + Vector3(0.0, 0.038, 0.0)
			finish.rotation.y = seg.rotation.y
			add_child(finish)

		for side in [-1.0, 1.0]:
			var kerb := MeshInstance3D.new()
			var km := BoxMesh.new()
			km.size = Vector3(0.9, 0.08, 4.1)
			km.material = kerb_red if i % 2 == 0 else kerb_wht
			kerb.mesh = km
			kerb.position = pt["pos"] + pt["right"] * side * (TRACK_HALF_W + 0.45) + Vector3(0.0, 0.04 + (0.002 * float(i % 2)), 0.0)
			kerb.rotation.y = seg.rotation.y
			add_child(kerb)

	# Start/Finish gantry arch ahead of grid (single composite grounded entity)
	var gp := _track_point(0.05)
	var g_rot := atan2(gp["tang"].x, gp["tang"].z)
	var gantry := Node3D.new()
	gantry.name = "StartGantry"
	gantry.set_meta("wishsmith_entity", true)
	add_child(gantry)
	for side in [-1.0, 1.0]:
		var post := MeshInstance3D.new()
		var pm := BoxMesh.new()
		pm.size = Vector3(0.7, 5.2, 0.7)
		pm.material = kerb_wht
		post.mesh = pm
		post.position = gp["pos"] + gp["right"] * side * (TRACK_HALF_W + 0.6) + Vector3(0.0, 2.6, 0.0)
		post.rotation.y = g_rot
		gantry.add_child(post)
	var bar := MeshInstance3D.new()
	var barm := BoxMesh.new()
	barm.size = Vector3(TRACK_HALF_W * 2.0 + 2.0, 0.8, 0.8)
	barm.material = kerb_red
	bar.mesh = barm
	bar.position = gp["pos"] + Vector3(0.0, 5.0, 0.0)
	bar.rotation.y = g_rot
	gantry.add_child(bar)

func _make_kart_visual(col: Color) -> Node3D:
	var root := Node3D.new()
	root.set_meta("wishsmith_entity", true)
	var body := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = Vector3(1.35, 0.45, 2.1)
	var mat := StandardMaterial3D.new()
	mat.albedo_color = col
	bm.material = mat
	body.mesh = bm
	body.position = Vector3(0.0, 0.225, 0.0)
	root.add_child(body)

	var helm := MeshInstance3D.new()
	var hm := BoxMesh.new()
	hm.size = Vector3(0.55, 0.45, 0.55)
	var hmat := StandardMaterial3D.new()
	hmat.albedo_color = Color("#f8fafc")
	hm.material = hmat
	helm.mesh = hm
	helm.position = Vector3(0.0, 0.675, 0.0)
	root.add_child(helm)
	return root

func _build_player_kart() -> void:
	var p0 := _track_point(0.012)
	player = CharacterBody3D.new()
	player.position = p0["pos"] + p0["right"] * -2.0 + Vector3(0.0, 0.45, 0.0)
	player_heading = atan2(p0["tang"].x, p0["tang"].z)
	player.rotation.y = player_heading
	var vis := _make_kart_visual(Color("#e11d48"))
	vis.position = Vector3(0.0, -0.45, 0.0)
	player.add_child(vis)

	var cs := CollisionShape3D.new()
	var sh := BoxShape3D.new()
	sh.size = Vector3(1.35, 0.9, 2.1)
	cs.shape = sh
	player.add_child(cs)
	add_child(player)

func _build_ai_karts() -> void:
	var specs := [
		{ "id": "ai_1", "u": 0.018, "lane": 2.0, "col": Color("#06b6d4"), "line": "center", "aggr": 0.75 },
		{ "id": "ai_2", "u": 0.024, "lane": -2.0, "col": Color("#f59e0b"), "line": "apex_hug", "aggr": 0.85 },
		{ "id": "ai_3", "u": 0.030, "lane": 2.0, "col": Color("#c026d3"), "line": "inside", "aggr": 0.80 },
	]
	for sp in specs:
		var pt := _track_point(sp["u"])
		var node := _make_kart_visual(sp["col"])
		node.position = pt["pos"] + pt["right"] * float(sp["lane"])
		node.rotation.y = atan2(pt["tang"].x, pt["tang"].z)
		add_child(node)
		ai_karts.append({
			"id": sp["id"],
			"node": node,
			"u": float(sp["u"]),
			"lane": float(sp["lane"]),
			"line": sp["line"],
			"aggr": float(sp["aggr"]),
			"speed": 18.0,
			"boost_timer": 0.0,
			"lap": 1,
		})

func _setup_passport() -> void:
	passport_client = PassportClient.new()
	passport_client.auto_connect = false
	passport_client.passport_connected.connect(_on_connected)
	passport_client.passport_disconnected.connect(_on_disconnected)
	passport_client.race_strategy_received.connect(_on_strategy)
	add_child(passport_client)
	var env_ws := OS.get_environment("PASSPORT_WS_URL")
	if env_ws != "":
		passport_client.ws_url = env_ws
		passport_client.auto_reconnect = true
		last_banter = "Connecting to Passport..."
		passport_client.connect_passport(env_ws)

func _on_connected(_server_info: Dictionary) -> void:
	ws_connected = true
	last_banter = "Live Passport AI Coach connected!"
	passport_client.register_hook({
		"schema": "wishsmith.passport_hook/1",
		"game_id": "turbo_meadow_kart",
		"genre": "kart_racer",
		"mode": "dual_loop_realtime",
		"ws_port_default": 47812,
		"allowed_actions": ["set_race_strategy", "trigger_boost", "chat_callout"],
	})

func _on_disconnected() -> void:
	ws_connected = false
	last_banter = "Disconnected (local coach active)"

func _on_strategy(msg: Dictionary) -> void:
	var kid := str(msg.get("kart_id", ""))
	var strat: Dictionary = msg.get("strategy", {})
	strategy_updates += 1
	var b := str(strat.get("banter", ""))
	if b != "":
		last_banter = b
	for k in ai_karts:
		if k["id"] == kid:
			k["line"] = str(strat.get("line", k["line"]))
			k["aggr"] = float(strat.get("aggression", k["aggr"]))
			if bool(strat.get("boost_now", false)):
				k["boost_timer"] = 0.9

func _reset_race() -> void:
	var p0 := _track_point(0.012)
	player_u = 0.012
	player.position = p0["pos"] + p0["right"] * -2.0 + Vector3(0.0, 0.45, 0.0)
	player_heading = atan2(p0["tang"].x, p0["tang"].z)
	player.rotation.y = player_heading
	player_speed = 0.0
	player_boost = 0.0
	var reset_u := [0.018, 0.024, 0.030]
	var reset_lane := [2.0, -2.0, 2.0]
	for idx in range(ai_karts.size()):
		var k := ai_karts[idx]
		k["u"] = reset_u[idx]
		k["lane"] = reset_lane[idx]
		k["lap"] = 1
		k["boost_timer"] = 0.0
		var pt := _track_point(float(k["u"]))
		var kn: Node3D = k["node"]
		kn.position = pt["pos"] + pt["right"] * float(k["lane"])
		kn.rotation.y = atan2(pt["tang"].x, pt["tang"].z)
	last_banter = "Grid reset — ready for launch!"

func _unhandled_input(event: InputEvent) -> void:
	if not (event is InputEventKey and event.pressed and not event.echo):
		return
	var ke := event as InputEventKey
	match ke.keycode:
		KEY_C:
			passport_client.connect_passport()
		KEY_B:
			player_boost = 1.0
		KEY_T:
			autopilot = not autopilot
			last_banter = "Auto-Drive ON" if autopilot else "Manual Drive"
		KEY_R:
			_reset_race()

func _build_hud() -> void:
	var cl := CanvasLayer.new()
	add_child(cl)
	hud_top = Label.new()
	hud_top.position = Vector2(18, 14)
	hud_top.text = "Godot 4.4.1 Dual-Loop Racer | Speed: 0 km/h | Reflex: 0.05 ms | Updates: 0 | %s" % last_banter
	cl.add_child(hud_top)

	hud_bottom = Label.new()
	hud_bottom.position = Vector2(18, 680)
	hud_bottom.text = "WASD: Drive | Space/B: Boost | T: Auto-Drive | R: Reset | C: Connect Passport"
	cl.add_child(hud_bottom)

func _physics_process(delta: float) -> void:
	var t0 := Time.get_ticks_usec()
	var throttle := Input.get_axis("move_back", "move_forward")
	var steer := Input.get_axis("move_right", "move_left")
	if Input.is_action_just_pressed("jump"):
		player_boost = 1.0
	player_boost = maxf(0.0, player_boost - delta)
	if autopilot:
		player_u = fmod(player_u + (maxf(14.0, player_speed) * delta) / 220.0, 1.0)
		var ap := _track_point(fmod(player_u + 0.03, 1.0))
		var target_pos: Vector3 = ap["pos"] + ap["right"] * -1.8
		var to_t: Vector3 = target_pos - player.position
		var desired_h := atan2(to_t.x, to_t.z)
		var h_diff := wrapf(desired_h - player_heading, -PI, PI)
		player_heading += clampf(h_diff * 3.0, -2.5, 2.5) * delta
		throttle = 0.85
	else:
		player_heading += steer * 2.2 * delta
	var target_spd := (0.45 + maxf(-0.3, throttle) * 0.55) * 22.0 + (8.0 if player_boost > 0.0 else 0.0)
	player_speed = lerpf(player_speed, target_spd, minf(1.0, delta * 4.0))

	var fwd := Vector3(sin(player_heading), 0.0, cos(player_heading))
	player.velocity = fwd * player_speed
	if not player.is_on_floor():
		player.velocity.y = -9.8
	player.rotation.y = player_heading
	player.move_and_slide()

	for k in ai_karts:
		var bt := maxf(0.0, float(k.get("boost_timer", 0.0)) - delta)
		k["boost_timer"] = bt
		var spd := 18.0 + float(k["aggr"]) * 3.5 + (5.5 if bt > 0.0 else 0.0)
		var prev_u := float(k["u"])
		var next_u := fmod(prev_u + (spd * delta) / 220.0, 1.0)
		if prev_u > 0.8 and next_u < 0.2:
			k["lap"] = int(k.get("lap", 1)) + 1
		k["u"] = next_u
		var target_lane := -2.2 if k["line"] == "apex_hug" else (2.2 if k["line"] == "outside" else 0.0)
		k["lane"] = lerpf(float(k["lane"]), target_lane, minf(1.0, delta * 2.5))
		var pt := _track_point(k["u"])
		var kn: Node3D = k["node"]
		kn.position = pt["pos"] + pt["right"] * float(k["lane"])
		kn.rotation.y = atan2(pt["tang"].x, pt["tang"].z)

	reflex_ms = float(Time.get_ticks_usec() - t0) / 1000.0
	telemetry_accum += delta
	if telemetry_accum >= 0.5:
		telemetry_accum = 0.0
		if ws_connected:
			for idx in range(min(2, ai_karts.size())):
				var ak := ai_karts[idx]
				var curve_val := sin(float(ak["u"]) * TAU * 2.0) * 0.45
				passport_client.send_telemetry({
					"game_id": "turbo_meadow_kart",
					"genre": "kart_racer",
					"kart_id": str(ak["id"]),
					"lap": int(ak.get("lap", 1)),
					"rank": idx + 1,
					"gap_m": float(idx) * 3.5,
					"next_curve": curve_val,
					"boost_charge": 0.85,
				})
		if hud_top:
			hud_top.text = "Godot 4.4.1 Dual-Loop Racer | %d km/h | Reflex %.2fms | AI-1:%s AI-2:%s | Updates:%d | %s" % [
				int(player_speed * 3.4), reflex_ms, ai_karts[0]["line"], ai_karts[1]["line"], strategy_updates, last_banter
			]

	var cam_target := player.position - fwd * 9.5 + Vector3(0.0, 4.8, 0.0)
	cam.position = cam.position.lerp(cam_target, minf(1.0, delta * 6.0))
	cam.look_at(player.position + fwd * 6.0 + Vector3(0.0, 0.8, 0.0))
