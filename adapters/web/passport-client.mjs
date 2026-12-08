// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Agent Passport — Zero-Dependency Web/Node Client (wishsmith.passport/1)
 */

export class PassportClient {
  constructor(wsUrl = 'ws://127.0.0.1:47812/') {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.listeners = new Set();
    this._reqCounter = 1;
    this._pending = new Map();
  }

  onEvent(handler) {
    this.listeners.add(handler);
    return () => this.listeners.delete(handler);
  }

  on(eventType, cb) {
    const wrapper = (msg) => {
      if (eventType === '*' || msg.type === eventType) cb(msg);
    };
    this.listeners.add(wrapper);
    return () => this.listeners.delete(wrapper);
  }

  connect(timeoutMs = 10000) {
    return new Promise((resolve, reject) => {
      const WS = globalThis.WebSocket;
      if (!WS) {
        reject(new Error('WebSocket global not available in this runtime'));
        return;
      }
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error(`PassportClient connect timeout (${timeoutMs}ms)`));
        }
      }, timeoutMs);
      this.ws = new WS(this.wsUrl);
      this.ws.addEventListener('open', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(this);
      }, { once: true });
      this.ws.addEventListener('error', (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      }, { once: true });
      this.ws.addEventListener('message', (evt) => {
        let msg;
        try {
          msg = JSON.parse(String(evt.data));
        } catch {
          return;
        }
        if (msg.request_id && this._pending.has(msg.request_id)) {
          const entry = this._pending.get(msg.request_id);
          this._pending.delete(msg.request_id);
          entry.resolve(msg);
        }
        for (const fn of this.listeners) fn(msg);
      });
    });
  }

  _request(payload, timeoutMs = 15000) {
    if (!this.ws || this.ws.readyState !== 1) {
      return Promise.reject(new Error('PassportClient is not connected'));
    }
    const request_id = `req_${this._reqCounter++}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this._pending.delete(request_id);
        reject(new Error(`Passport request timeout: ${payload.type}`));
      }, timeoutMs);
      this._pending.set(request_id, {
        timer,
        resolve: (msg) => {
          clearTimeout(timer);
          resolve(msg);
        },
      });
      this.ws.send(JSON.stringify({ ...payload, request_id }));
    });
  }

  sendPrompt(prompt, { player_pos, look_dir } = {}) {
    return this._request({ type: 'prompt', prompt, player_pos, look_dir });
  }

  previewSkill(skill, params = {}) {
    return this._request({ type: 'preview_skill', skill, params });
  }

  executeSkill(skill, params = {}, { blueprint_id, user_prompt } = {}) {
    return this._request({ type: 'execute_skill', skill, params, blueprint_id, user_prompt });
  }

  patchBlueprint(blueprint_id, patch = {}, user_prompt = '') {
    return this._request({ type: 'patch_blueprint', blueprint_id, patch, user_prompt });
  }

  rollback(backup_id = 'latest') {
    return this._request({ type: 'rollback', backup_id });
  }

  undoPatch() {
    return this._request({ type: 'undo_patch' });
  }

  redo() {
    return this._request({ type: 'redo' });
  }

  joinRoom(room_id, { peer_id, role = 'co_builder', game_id = null, genre = null } = {}) {
    return this._request({ type: 'join_room', room_id, peer_id, role, game_id, genre });
  }

  leaveRoom(room_id, peer_id = null) {
    return this._request({ type: 'leave_room', room_id, peer_id });
  }

  sendRoomEvent(room_id, event, payload = {}, from = null) {
    return this._request({ type: 'room_event', room_id, event, payload, from });
  }

  executeWave8Edit(verb, params = {}, room_id = null, peer_id = null) {
    return this._request({ type: 'wave8_edit', verb, params, room_id, peer_id });
  }

  importSnapshot(snapshot) {
    return this._request({ type: 'import_snapshot', snapshot });
  }

  saveSkill(spec) {
    return this._request({ type: 'save_skill', spec });
  }

  getState() {
    return this._request({ type: 'get_state' });
  }

  registerHook(hook) {
    return this._request({ type: 'register_hook', hook });
  }

  coopRegister(agent_id, yard_bounds) {
    return this._request({ type: 'coop_register', agent_id, yard_bounds });
  }

  coopExecute(agent_id, skill, params = {}, { blueprint_id, user_prompt } = {}) {
    return this._request({ type: 'coop_execute', agent_id, skill, params, blueprint_id, user_prompt });
  }

  coopUndo(agent_id) {
    return this._request({ type: 'coop_undo', agent_id });
  }

  coopList() {
    return this._request({ type: 'coop_list' });
  }

  composeVillage(theme = 'cozy_meadow', plots = null) {
    return this._request({ type: 'compose_village', theme, plots });
  }

  updatePlayer(pos, look_dir = [0, 0, -1]) {
    if (this.ws && this.ws.readyState === 1) {
      this.ws.send(JSON.stringify({ type: 'player_update', pos, look_dir }));
    }
  }

  sendTelemetry(telemetry) {
    return this._request({ type: 'telemetry', ...telemetry });
  }

  close() {
    for (const entry of this._pending.values()) {
      clearTimeout(entry.timer);
    }
    this._pending.clear();
    if (this.ws) this.ws.close();
  }
}
