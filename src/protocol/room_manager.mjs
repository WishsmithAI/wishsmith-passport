// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Multi-Agent Co-Play Room Manager (`#room=` bridge for Session 2 Studio & Session 3 Arcade)
 * Manages shared room membership (up to 4 human/AI peers) and assigns non-overlapping
 * R2/R3 isolated yard bounds in CoopCoordinator.
 */

const ROOM_YARDS = [
  { min: [2, 4], max: [20, 22] },
  { min: [24, 4], max: [42, 22] },
  { min: [44, 4], max: [61, 22] },
  { min: [2, 24], max: [20, 40] },
];

export class RoomManager {
  constructor(coopCoordinator = null) {
    this.coop = coopCoordinator;
    this.rooms = new Map(); // roomId -> { id, createdAt, members: Map<peerId, { peerId, role, gameId, genre, yardBounds, joinedAt, socket }> }
  }

  normalizeRoomId(rawId) {
    const clean = String(rawId || 'MAIN').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    return clean.slice(0, 24) || 'MAIN';
  }

  joinRoom({ roomId, peerId, role = 'co_builder', gameId = null, genre = null, socket = null } = {}) {
    const id = this.normalizeRoomId(roomId);
    const pid = String(peerId || `peer_${Math.random().toString(36).slice(2, 8)}`);
    if (!this.rooms.has(id)) {
      this.rooms.set(id, { id, createdAt: new Date().toISOString(), members: new Map() });
    }
    const room = this.rooms.get(id);
    const slotIdx = room.members.has(pid)
      ? [...room.members.keys()].indexOf(pid)
      : room.members.size % ROOM_YARDS.length;
    const yardBounds = ROOM_YARDS[slotIdx];

    if (this.coop) {
      try {
        this.coop.registerAgent({ agentId: pid, yardBounds });
      } catch {
        // already registered or custom yard active
      }
    }

    const member = {
      peer_id: pid,
      role: String(role || 'co_builder'),
      ...(gameId ? { game_id: String(gameId) } : {}),
      ...(genre ? { genre: String(genre) } : {}),
      yard_bounds: yardBounds,
      joined_at: new Date().toISOString(),
      socket,
    };
    room.members.set(pid, member);
    return {
      ok: true,
      room_id: id,
      peer_id: pid,
      assigned_yard: yardBounds,
      room: this.serializeRoom(room),
    };
  }

  leaveRoom({ roomId, peerId = null, socket = null } = {}) {
    const id = this.normalizeRoomId(roomId);
    const room = this.rooms.get(id);
    if (!room) return { ok: false, error: `Room '${id}' not found` };
    if (peerId && room.members.has(peerId)) {
      room.members.delete(peerId);
    } else if (socket) {
      for (const [pid, m] of room.members) {
        if (m.socket === socket) room.members.delete(pid);
      }
    }
    const serialized = this.serializeRoom(room);
    if (room.members.size === 0) this.rooms.delete(id);
    return { ok: true, room_id: id, room: serialized };
  }

  removeSocket(socket) {
    const touched = [];
    for (const [id, room] of this.rooms) {
      let removed = false;
      for (const [pid, m] of room.members) {
        if (m.socket === socket) {
          room.members.delete(pid);
          removed = true;
        }
      }
      if (removed) {
        touched.push(this.serializeRoom(room));
        if (room.members.size === 0) this.rooms.delete(id);
      }
    }
    return touched;
  }

  getRoom(roomId) {
    const room = this.rooms.get(this.normalizeRoomId(roomId));
    return room ? this.serializeRoom(room) : null;
  }

  listRooms() {
    return [...this.rooms.values()].map((r) => this.serializeRoom(r));
  }

  serializeRoom(room) {
    return {
      room_id: room.id,
      created_at: room.createdAt,
      member_count: room.members.size,
      members: [...room.members.values()].map((m) => ({
        peer_id: m.peer_id,
        role: m.role,
        ...(m.game_id ? { game_id: m.game_id } : {}),
        ...(m.genre ? { genre: m.genre } : {}),
        yard_bounds: m.yard_bounds,
      })),
    };
  }

  broadcastRoom(roomId, payload, sendFn, excludeSocket = null) {
    const room = this.rooms.get(this.normalizeRoomId(roomId));
    if (!room) return 0;
    let sent = 0;
    for (const m of room.members.values()) {
      if (m.socket && m.socket !== excludeSocket && !m.socket.destroyed) {
        try {
          sendFn(m.socket, payload);
          sent++;
        } catch {
          // ignore closed socket
        }
      }
    }
    return sent;
  }
}
