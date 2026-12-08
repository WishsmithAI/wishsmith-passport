// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Arcade `#room=` & BroadcastChannel <-> Passport WebSocket Room Bridge
 * Connects Session 3 Arcade (`#room=XXXX` + `window.__WISHSMITH_PASSPORT__`)
 * and Session 2 Studio sessions into shared multi-agent Passport WebSocket rooms.
 */

export function parseRoomCodeFromHash(hash = '') {
  const m = String(hash || '').match(/room=([A-Za-z0-9_-]{3,24})/i);
  return m ? m[1].toUpperCase() : null;
}

export class ArcadeRoomBridge {
  constructor(passportClient, { roomId = null, peerId = null, gameId = 'arcade_game', genre = 'kart_racer', coopVerb = null } = {}) {
    this.client = passportClient;
    this.roomId = roomId || (typeof window !== 'undefined' ? parseRoomCodeFromHash(window.location.hash) : null) || 'ARCD';
    this.peerId = peerId || `arcade_${Math.random().toString(36).slice(2, 8)}`;
    this.gameId = gameId;
    this.genre = genre;
    this.coopVerb = coopVerb;
    this.channel = null;
    this._unsub = null;
  }

  async start() {
    const joined = await this.client.joinRoom(this.roomId, {
      peer_id: this.peerId,
      role: 'arcade_player',
      game_id: this.gameId,
      genre: this.genre,
    });

    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(`wishsmith_p2p_${this.gameId}_${this.roomId}`);
      this.channel.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || msg.from === this.peerId) return;
        this.client.sendRoomEvent(this.roomId, 'arcade_p2p_sync', msg);
      };
    }

    this._unsub = this.client.on('room_event', (evt) => {
      if (evt.room_id === this.roomId && evt.from !== this.peerId && this.channel) {
        try {
          this.channel.postMessage({ from: this.peerId, relay: evt });
        } catch {}
      }
    });

    return joined;
  }

  sendCoopTelemetry(telemetry = {}) {
    return this.client.sendTelemetry({
      game_id: this.gameId,
      genre: this.coopVerb || this.genre,
      ...(this.coopVerb ? { coop_verb: this.coopVerb } : {}),
      room_id: this.roomId,
      peer_id: this.peerId,
      ...telemetry,
    });
  }

  sendRoomEvent(event, payload = {}) {
    return this.client.sendRoomEvent(this.roomId, event, payload, this.peerId);
  }

  executeWave8Edit(verb, params = {}) {
    return this.client.executeWave8Edit(verb, params, this.roomId, this.peerId);
  }

  onCoopDecision(cb) {
    return this.client.on('*', (msg) => {
      if (msg.type === 'race_strategy' || msg.type === 'room_event') cb(msg);
    });
  }

  stop() {
    if (this._unsub) this._unsub();
    if (this.channel) this.channel.close();
  }
}
