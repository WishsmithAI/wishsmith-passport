// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
(function () {
  'use strict';

  const FALLBACK_CLIPS = [
    'builder_backup', 'builder_start', 'builder_mansion', 'builder_castle',
    'builder_lighthouse', 'builder_balcony', 'builder_garden', 'builder_edit_done',
    'builder_undo', 'builder_blocked', 'builder_critters', 'builder_village',
    'race_ready', 'race_go', 'race_boost', 'race_drift', 'race_overtake',
    'race_behind', 'race_final_lap', 'race_win_player', 'race_win_ai', 'race_bump',
    'golf_nice_putt', 'golf_hole_in_one', 'guide_welcome', 'guide_wish_ready',
    'guide_qa_pass', 'guide_qa_healed', 'guide_export', 'guide_party_start',
    'guide_party_win', 'guide_coop_join', 'guide_celebrate', 'guide_follow',
    'guide_fetch', 'guide_glb_ok',
  ];

  class PassportVoiceBank {
    constructor() {
      this.enabled = true;
      this.spdx = 'Apache-2.0';
      this.clips = new Map();
      for (const id of FALLBACK_CLIPS) {
        this.clips.set(id, { id, file: `opus/${id}.ogg`, tag: id.split('_')[0] });
      }
      this.lastClip = null;
      this.history = [];
      this.lastPlayedAt = new Map();
      this.activeAudio = null;
      this.loaded = false;
    }

    async init() {
      if (this.loaded) return this.getState();
      this.loaded = true;
      const isLive = /[?&](live|ws)=/i.test(window.location.search || '');
      if (!isLive) return this.getState();
      for (const u of ['/api/voices', '../voices/voice_manifest.json']) {
        try {
          const resp = await fetch(u);
          if (!resp.ok) continue;
          const data = await resp.json();
          const list = Array.isArray(data.clips) ? data.clips : [];
          if (list.length > 0) {
            this.spdx = data.spdx || 'Apache-2.0';
            this.clips.clear();
            for (const c of list) this.clips.set(c.id, c);
            break;
          }
        } catch {}
      }
      return this.getState();
    }

    setEnabled(val) {
      this.enabled = Boolean(val);
      if (!this.enabled && this.activeAudio) {
        try { this.activeAudio.pause(); } catch {}
      }
      return this.enabled;
    }

    playClip(clipId, { cooldownMs = 2000 } = {}) {
      if (!clipId) return { ok: false, skipped: true };
      const clip = this.clips.get(clipId) || { id: clipId, file: `opus/${clipId}.ogg` };
      const now = Date.now();
      if (now - (this.lastPlayedAt.get(clipId) || 0) < cooldownMs) {
        return { ok: true, id: clipId, throttled: true };
      }
      this.lastPlayedAt.set(clipId, now);
      this.lastClip = clipId;
      this.history.push({ id: clipId, ts: now });
      if (this.history.length > 24) this.history.shift();
      if (this.enabled && typeof Audio !== 'undefined') {
        try {
          const url = window.location.pathname.includes('/kart-racer') ? `../voices/${clip.file}` : `/voices/${clip.file}`;
          if (this.activeAudio) {
            try { this.activeAudio.pause(); } catch {}
          }
          const audio = new Audio(url);
          audio.volume = 0.65;
          this.activeAudio = audio;
          const p = audio.play();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch {}
      }
      return { ok: true, id: clipId, spdx: this.spdx, playedAudio: this.enabled };
    }

    playForEvent(eventType) {
      if (eventType === 'race_boost') return this.playClip('race_boost', { cooldownMs: 4000 });
      if (eventType === 'race_drift') return this.playClip('race_drift', { cooldownMs: 5500 });
      if (eventType === 'race_overtake') return this.playClip('race_overtake', { cooldownMs: 4500 });
      if (eventType === 'race_final_lap') return this.playClip('race_final_lap', { cooldownMs: 8000 });
      if (eventType === 'room_joined') return this.playClip('guide_coop_join', { cooldownMs: 3000 });
      return null;
    }

    getState() {
      return {
        enabled: this.enabled,
        spdx: this.spdx,
        clipsCount: this.clips.size,
        lastClip: this.lastClip,
        historyCount: this.history.length,
      };
    }
  }

  window.WishsmithVoiceBank = new PassportVoiceBank();
})();
