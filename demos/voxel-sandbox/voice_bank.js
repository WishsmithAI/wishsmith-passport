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

  function detectVoicesBaseUrl() {
    const p = window.location.pathname || '/';
    if (p.includes('/kart-racer')) {
      return p.includes('/demos/') ? '../voxel-sandbox/assets_voices' : '../voices';
    }
    return './voices';
  }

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
      const tryUrls = ['/api/voices', `${detectVoicesBaseUrl()}/voice_manifest.json`];
      for (const u of tryUrls) {
        try {
          const resp = await fetch(u);
          if (!resp.ok) continue;
          const data = await resp.json();
          const list = Array.isArray(data.clips) ? data.clips : [];
          if (list.length > 0) {
            this.spdx = data.spdx || 'Apache-2.0';
            this.clips.clear();
            for (const c of list) {
              this.clips.set(c.id, c);
            }
            break;
          }
        } catch {
          // keep fallback metadata cleanly offline
        }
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

    playClip(clipId, { cooldownMs = 1400 } = {}) {
      if (!clipId) return { ok: false, skipped: true };
      const clip = this.clips.get(clipId) || { id: clipId, file: `opus/${clipId}.ogg` };
      const now = Date.now();
      const prev = this.lastPlayedAt.get(clipId) || 0;
      if (now - prev < cooldownMs) {
        return { ok: true, id: clipId, throttled: true };
      }
      this.lastPlayedAt.set(clipId, now);
      this.lastClip = clipId;
      this.history.push({ id: clipId, ts: now });
      if (this.history.length > 24) this.history.shift();

      if (this.enabled && typeof Audio !== 'undefined') {
        try {
          const base = detectVoicesBaseUrl();
          const url = base.endsWith('/voices') || base.endsWith('../voices')
            ? `${base}/${clip.file}`
            : `/voices/${clip.file}`;
          if (this.activeAudio) {
            try { this.activeAudio.pause(); } catch {}
          }
          const audio = new Audio(url);
          audio.volume = 0.65;
          this.activeAudio = audio;
          const p = audio.play();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch {
          // safe no-op in headless/muted environments
        }
      }
      return { ok: true, id: clipId, spdx: this.spdx, playedAudio: this.enabled };
    }

    playForEvent(eventType, detail = {}) {
      if (eventType === 'build_started') return this.playClip('builder_backup', { cooldownMs: 2500 });
      if (eventType === 'build_completed') {
        const sk = String(detail.skill || '');
        if (sk === 'build_mansion') return this.playClip('builder_mansion');
        if (sk === 'build_castle_keep') return this.playClip('builder_castle');
        if (sk === 'build_lighthouse') return this.playClip('builder_lighthouse');
        if (sk === 'spawn_pantry_asset') return this.playClip('builder_critters');
        if (sk === 'patch_blueprint') return this.playClip('builder_edit_done');
        return this.playClip('builder_start');
      }
      if (eventType === 'compose_village') return this.playClip('builder_village');
      if (eventType === 'rollback_completed' || eventType === 'patch_undone') return this.playClip('builder_undo');
      if (eventType === 'guard_blocked') return this.playClip('builder_blocked');
      if (eventType === 'export_glb') return this.playClip('guide_glb_ok');
      if (eventType === 'room_joined') return this.playClip('guide_coop_join');
      if (eventType === 'room_event') return this.playClip('guide_follow');
      if (eventType === 'race_boost') return this.playClip('race_boost', { cooldownMs: 4000 });
      if (eventType === 'race_drift') return this.playClip('race_drift', { cooldownMs: 5500 });
      if (eventType === 'race_overtake') return this.playClip('race_overtake', { cooldownMs: 4500 });
      if (eventType === 'race_final_lap') return this.playClip('race_final_lap', { cooldownMs: 8000 });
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
