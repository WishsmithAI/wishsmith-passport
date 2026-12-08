# SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
# SPDX-License-Identifier: MIT OR Apache-2.0
class_name PassportClient
extends Node

## Wishsmith Agent Passport — Godot 4.4+ Drop-In Client (wishsmith.passport/1)
## Connects over WebSocketPeer to passport-server.mjs with zero blocking of the 60 Hz frame loop.

signal passport_connected(server_info: Dictionary)
signal passport_disconnected()
signal build_started(info: Dictionary)
signal block_batch_received(ops: Array, blueprint_id: String)
signal entity_spawned(entity: Dictionary)
signal build_completed(result: Dictionary)
signal rollback_requested(snapshot: Dictionary)
signal race_strategy_received(strategy: Dictionary)
signal guard_blocked(findings: Array)
signal preview_received(result: Dictionary)
signal coop_result_received(result: Dictionary)
signal state_received(state: Dictionary)
signal skill_saved(info: Dictionary)
signal snapshot_imported(info: Dictionary)
signal patch_applied(info: Dictionary)
signal patch_undone(info: Dictionary)
signal patch_redone(info: Dictionary)
signal room_state_received(info: Dictionary)
signal room_event_received(info: Dictionary)

@export var ws_url: String = "ws://127.0.0.1:47812/"
@export var auto_connect: bool = false
@export var auto_reconnect: bool = false
@export var reconnect_interval_sec: float = 2.5

var _peer: WebSocketPeer = WebSocketPeer.new()
var _connected: bool = false
var _reconnect_accum: float = 0.0

func _ready() -> void:
	if auto_connect:
		connect_passport(ws_url)

func connect_passport(url: String = "") -> Error:
	if url != "":
		ws_url = url
	_peer = WebSocketPeer.new()
	var err: Error = _peer.connect_to_url(ws_url)
	return err

func disconnect_passport() -> void:
	_peer.close()
	_connected = false

func _process(delta: float) -> void:
	var state: int = _peer.get_ready_state()
	if state == WebSocketPeer.STATE_CLOSED:
		if _connected:
			_connected = false
			passport_disconnected.emit()
		if auto_reconnect:
			_reconnect_accum += delta
			if _reconnect_accum >= reconnect_interval_sec:
				_reconnect_accum = 0.0
				connect_passport(ws_url)
		return

	_peer.poll()
	state = _peer.get_ready_state()
	if state == WebSocketPeer.STATE_OPEN:
		_reconnect_accum = 0.0
		if not _connected:
			_connected = true
		while _peer.get_available_packet_count() > 0:
			var raw: String = _peer.get_packet().get_string_from_utf8()
			_handle_packet(raw)

func _handle_packet(raw: String) -> void:
	var parsed: Variant = JSON.parse_string(raw)
	if typeof(parsed) != TYPE_DICTIONARY:
		return
	var msg: Dictionary = parsed
	var msg_type: String = str(msg.get("type", ""))

	match msg_type:
		"hello":
			passport_connected.emit(msg)
		"build_started":
			build_started.emit(msg)
		"block_batch":
			block_batch_received.emit(msg.get("ops", []), str(msg.get("blueprint_id", "")))
		"entity_spawned":
			entity_spawned.emit(msg.get("entity", {}))
		"build_completed":
			build_completed.emit(msg)
		"rollback_completed", "rollback_result":
			rollback_requested.emit(msg)
		"race_strategy":
			race_strategy_received.emit(msg)
		"guard_blocked":
			guard_blocked.emit(msg.get("findings", []))
		"preview_result":
			preview_received.emit(msg)
		"coop_result":
			coop_result_received.emit(msg)
		"state":
			state_received.emit(msg.get("state", msg))
		"skill_saved":
			skill_saved.emit(msg)
		"snapshot_imported":
			snapshot_imported.emit(msg)
		"patch_applied":
			patch_applied.emit(msg)
		"patch_undone":
			patch_undone.emit(msg)
		"patch_redone":
			patch_redone.emit(msg)
		"room_state":
			room_state_received.emit(msg)
		"room_event":
			room_event_received.emit(msg)

func preview_skill(skill: String, params: Dictionary = {}) -> void:
	_send_json({
		"type": "preview_skill",
		"skill": skill,
		"params": params,
	})

func execute_skill(skill: String, params: Dictionary = {}) -> void:
	_send_json({
		"type": "execute_skill",
		"skill": skill,
		"params": params,
	})

func patch_blueprint(blueprint_id: String, patch: Dictionary = {}) -> void:
	_send_json({
		"type": "patch_blueprint",
		"blueprint_id": blueprint_id,
		"patch": patch,
	})

func register_hook(hook: Dictionary) -> void:
	_send_json({
		"type": "register_hook",
		"hook": hook,
	})

func coop_register(agent_id: String, yard_bounds: Dictionary) -> void:
	_send_json({
		"type": "coop_register",
		"agent_id": agent_id,
		"yard_bounds": yard_bounds,
	})

func coop_execute(agent_id: String, skill: String, params: Dictionary = {}) -> void:
	_send_json({
		"type": "coop_execute",
		"agent_id": agent_id,
		"skill": skill,
		"params": params,
	})

func coop_undo(agent_id: String) -> void:
	_send_json({
		"type": "coop_undo",
		"agent_id": agent_id,
	})

func compose_village(theme: String = "cozy_meadow") -> void:
	_send_json({
		"type": "compose_village",
		"theme": theme,
	})

func request_state() -> void:
	_send_json({
		"type": "get_state",
	})

func save_skill(spec: Dictionary) -> void:
	_send_json({
		"type": "save_skill",
		"spec": spec,
	})

func send_prompt(prompt_text: String, player_pos: Vector3, look_dir: Vector3) -> void:
	_send_json({
		"type": "prompt",
		"prompt": prompt_text,
		"player_pos": [player_pos.x, player_pos.y, player_pos.z],
		"look_dir": [look_dir.x, look_dir.y, look_dir.z],
	})

func request_rollback(backup_id: String = "latest") -> void:
	_send_json({
		"type": "rollback",
		"backup_id": backup_id,
	})

func request_undo_patch() -> void:
	_send_json({
		"type": "undo_patch",
	})

func request_redo() -> void:
	_send_json({
		"type": "redo",
	})

func join_room(room_id: String, peer_id: String = "godot_player", role: String = "co_builder") -> void:
	_send_json({
		"type": "join_room",
		"room_id": room_id,
		"peer_id": peer_id,
		"role": role,
	})

func leave_room(room_id: String, peer_id: String = "godot_player") -> void:
	_send_json({
		"type": "leave_room",
		"room_id": room_id,
		"peer_id": peer_id,
	})

func send_room_event(room_id: String, event_name: String, payload: Dictionary = {}, from_peer: String = "godot_player") -> void:
	_send_json({
		"type": "room_event",
		"room_id": room_id,
		"event": event_name,
		"payload": payload,
		"from": from_peer,
	})

func execute_wave8_edit(verb: String, params: Dictionary = {}, room_id: String = "") -> void:
	var payload := {
		"type": "wave8_edit",
		"verb": verb,
		"params": params,
	}
	if room_id != "":
		payload["room_id"] = room_id
	_send_json(payload)

func import_snapshot(snapshot: Dictionary) -> void:
	_send_json({
		"type": "import_snapshot",
		"snapshot": snapshot,
	})

func send_telemetry(telemetry: Dictionary) -> void:
	var payload: Dictionary = telemetry.duplicate()
	payload["type"] = "telemetry"
	_send_json(payload)

func _send_json(data: Dictionary) -> void:
	if _peer.get_ready_state() == WebSocketPeer.STATE_OPEN:
		_peer.send_text(JSON.stringify(data))
