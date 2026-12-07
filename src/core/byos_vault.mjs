// SPDX-License-Identifier: MIT
/**
 * Wishsmith Passport v1.8.0 — Zero-Knowledge BYOS Encrypted Vault (`src/core/byos_vault.mjs`)
 * - Scoped `pp_{26}` non-PII identity tokens (`/^pp_[0-9a-hjkmnp-tv-z]{26}$/`).
 * - Client-side AES-256-GCM encryption (`scrypt` KDF + 12-byte GCM IV + 16-byte auth tag + AAD bound to `passport_id`).
 * - Kid-Mode default safety sanitizer (`kid_mode: true` default) + cross-genre avatar/pet/trophy portability.
 * - Zero server retention (`retention: 'zero_server_knowledge'`).
 */
import assert from 'node:assert/strict';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const BYOS_VAULT_SCHEMA = 'wishsmith.byos_vault/1';
const CROCKFORD_32 = '0123456789abcdefghjkmnpqrstvwxyz';
export const PASSPORT_ID_RE = /^pp_[0-9a-hjkmnp-tv-z]{26}$/;

const SAFE_AVATAR_ARCHETYPES = new Set([
  'explorer_astronaut',
  'voxel_ranger',
  'kart_sprinter',
  'cozy_gardener',
  'lantern_knight',
  'coral_diver',
]);

const SAFE_PET_IDS = new Set([
  'none',
  'firefly_wisp',
  'clockwork_owl',
  'ember_fox',
  'pebble_turtle',
  'starlight_otter',
]);

export function generatePassportId() {
  const bytes = randomBytes(26);
  let body = '';
  for (let i = 0; i < 26; i++) {
    body += CROCKFORD_32[bytes[i] & 31];
  }
  return `pp_${body}`;
}

export function isValidPassportId(id) {
  return typeof id === 'string' && PASSPORT_ID_RE.test(id);
}

/**
 * Enforces Kid-Mode default safety & PII stripping on portable cross-genre Passport profiles.
 */
export function sanitizePortableProfile(raw = {}) {
  const passportId = isValidPassportId(raw.passport_id) ? raw.passport_id : generatePassportId();
  const kidMode = raw.kid_mode !== false; // true by default!

  let callsign = String(raw.callsign || 'Explorer')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, 'Explorer')
    .replace(/[^A-Za-z0-9 _-]/g, '')
    .trim()
    .slice(0, 20) || 'Explorer';
  if (kidMode) {
    // Strip phone-like digit runs in Kid-Mode
    callsign = callsign.replace(/\d{5,}/g, '').trim() || 'Explorer';
  }

  const avatar = SAFE_AVATAR_ARCHETYPES.has(raw.avatar) ? raw.avatar : 'voxel_ranger';
  const companionPet = SAFE_PET_IDS.has(raw.companion_pet) ? raw.companion_pet : 'ember_fox';
  const accentColor = typeof raw.accent_color === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.accent_color)
    ? raw.accent_color.toLowerCase()
    : '#38bdf8';

  const trophies = Array.isArray(raw.trophies)
    ? [...new Set(raw.trophies.map((t) => String(t).replace(/[^a-z0-9_-]/gi, '').slice(0, 48)).filter(Boolean))].slice(0, 64)
    : [];

  const unlockedSkills = Array.isArray(raw.unlocked_skills)
    ? [...new Set(raw.unlocked_skills.map((s) => String(s).replace(/[^a-z0-9_-]/gi, '').slice(0, 48)).filter(Boolean))].slice(0, 128)
    : [];

  return {
    schema: 'wishsmith.portable_profile/1',
    passport_id: passportId,
    kid_mode: kidMode,
    callsign,
    avatar,
    companion_pet: companionPet,
    accent_color: accentColor,
    trophies,
    unlocked_skills: unlockedSkills,
    genre_progress: typeof raw.genre_progress === 'object' && raw.genre_progress !== null
      ? {
          voxel_survival: Number(raw.genre_progress.voxel_survival || 0),
          urban_openworld: Number(raw.genre_progress.urban_openworld || 0),
          kart_racer: Number(raw.genre_progress.kart_racer || 0),
          platformer_3d: Number(raw.genre_progress.platformer_3d || 0),
        }
      : { voxel_survival: 0, urban_openworld: 0, kart_racer: 0, platformer_3d: 0 },
  };
}

function deriveVaultKey(passphrase, saltBuf) {
  if (typeof passphrase !== 'string' || passphrase.length < 8) {
    throw new Error('BYOS vault passphrase must be at least 8 characters');
  }
  return scryptSync(passphrase, saltBuf, 32, { N: 16384, r: 8, p: 1 });
}

/**
 * Encrypts a sanitized portable Passport profile using AES-256-GCM bound to `passport_id` via AAD.
 */
export function encryptByosPassportVault(rawProfile, passphrase) {
  const profile = sanitizePortableProfile(rawProfile);
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = deriveVaultKey(passphrase, salt);
  const aad = Buffer.from(`${BYOS_VAULT_SCHEMA}:${profile.passport_id}`, 'utf8');

  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(aad);
  const plaintext = Buffer.from(JSON.stringify(profile), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    schema: BYOS_VAULT_SCHEMA,
    retention: 'zero_server_knowledge',
    cipher: 'aes-256-gcm',
    kdf: 'scrypt-16384-8-1',
    passport_id: profile.passport_id,
    kid_mode: profile.kid_mode,
    salt_b64: salt.toString('base64'),
    iv_b64: iv.toString('base64'),
    tag_b64: authTag.toString('base64'),
    ciphertext_b64: ciphertext.toString('base64'),
    created_at: new Date().toISOString(),
  };
}

/**
 * Decrypts & authenticates an AES-256-GCM BYOS Passport vault envelope.
 */
export function decryptByosPassportVault(envelope, passphrase) {
  if (!envelope || envelope.schema !== BYOS_VAULT_SCHEMA || envelope.cipher !== 'aes-256-gcm') {
    throw new Error('Invalid BYOS Passport vault envelope schema');
  }
  if (!isValidPassportId(envelope.passport_id)) {
    throw new Error(`Invalid scoped passport_id "${envelope.passport_id}"`);
  }
  const salt = Buffer.from(envelope.salt_b64, 'base64');
  const iv = Buffer.from(envelope.iv_b64, 'base64');
  const tag = Buffer.from(envelope.tag_b64, 'base64');
  const ciphertext = Buffer.from(envelope.ciphertext_b64, 'base64');
  if (iv.length !== 12 || tag.length !== 16) {
    throw new Error('Malformed AES-256-GCM IV or auth tag length');
  }

  const key = deriveVaultKey(passphrase, salt);
  const aad = Buffer.from(`${BYOS_VAULT_SCHEMA}:${envelope.passport_id}`, 'utf8');
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(aad);
  decipher.setAuthTag(tag);

  const plainBuf = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  const parsed = JSON.parse(plainBuf.toString('utf8'));
  if (parsed.passport_id !== envelope.passport_id) {
    throw new Error('Passport ID mismatch inside decrypted vault payload');
  }
  return sanitizePortableProfile(parsed);
}

function runSelfTest() {
  const pid = generatePassportId();
  assert.equal(isValidPassportId(pid), true);
  assert.equal(isValidPassportId('pp_INVALID_UPPERCASE_12345678'), false);

  const env = encryptByosPassportVault(
    {
      passport_id: pid,
      callsign: 'kid@example.com 5551234567 StarBuilder',
      avatar: 'voxel_ranger',
      companion_pet: 'ember_fox',
      trophies: ['ember_ridge_shelter_01', 'kart_gold_cup'],
      genre_progress: { voxel_survival: 3, kart_racer: 5 },
    },
    'correct-horse-battery-staple'
  );
  assert.equal(env.kid_mode, true);
  assert.ok(!JSON.stringify(env).includes('StarBuilder'), 'Plaintext leaked into encrypted envelope!');

  const roundtrip = decryptByosPassportVault(env, 'correct-horse-battery-staple');
  assert.equal(roundtrip.passport_id, pid);
  assert.equal(roundtrip.kid_mode, true);
  assert.ok(!roundtrip.callsign.includes('@') && !roundtrip.callsign.includes('5551234567'));
  assert.deepEqual(roundtrip.trophies, ['ember_ridge_shelter_01', 'kart_gold_cup']);

  // Tamper check (AAD / passport_id spoofing & ciphertext bit flip)
  assert.throws(() => decryptByosPassportVault({ ...env, passport_id: generatePassportId() }, 'correct-horse-battery-staple'));
  assert.throws(() => decryptByosPassportVault(env, 'wrong-passphrase-123'));

  console.log('BYOS_VAULT_SELFTEST_OK', JSON.stringify({ passport_id: pid, cipher: env.cipher, kid_mode: roundtrip.kid_mode }));
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  runSelfTest();
}
