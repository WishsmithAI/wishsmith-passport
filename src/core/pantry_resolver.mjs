/**
 * Layer 1 / Contract 1: Pantry Asset Catalog Resolver (wishsmith.pantry_catalog/1 & wishsmith.pantry/1)
 * Loads built-in grounded starter animal/prop descriptors and merges any external catalog
 * pointed to by PASSPORT_PANTRY_CATALOG env var or constructor option.
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const BUILTIN_PANTRY_ASSETS = [
  {
    id: 'animal_cow',
    category: 'animals',
    tags: ['animal', 'mammal', 'cow', 'farm', 'living'],
    bbox_m: [0.95, 1.45, 1.75],
    pivot_grounded_y: 0.0,
    triangles: 780,
    animations: ['idle', 'walk', 'graze'],
    license: 'CC0-1.0',
    pantry_check_ok: true,
  },
  {
    id: 'animal_koala',
    category: 'animals',
    tags: ['animal', 'mammal', 'koala', 'cute', 'australia', 'living'],
    bbox_m: [0.62, 0.78, 0.54],
    pivot_grounded_y: 0.0,
    triangles: 640,
    animations: ['idle', 'walk'],
    license: 'CC0-1.0',
    pantry_check_ok: true,
  },
  {
    id: 'animal_rain_frog',
    category: 'animals',
    tags: ['animal', 'amphibian', 'frog', 'rain_frog', 'cute', 'living'],
    bbox_m: [0.38, 0.35, 0.40],
    pivot_grounded_y: 0.0,
    triangles: 420,
    animations: ['idle', 'hop'],
    license: 'CC0-1.0',
    pantry_check_ok: true,
  },
  {
    id: 'animal_capybara',
    category: 'animals',
    tags: ['animal', 'mammal', 'capybara', 'cute', 'chill', 'living'],
    bbox_m: [0.55, 0.62, 0.95],
    pivot_grounded_y: 0.0,
    triangles: 680,
    animations: ['idle', 'walk'],
    license: 'CC0-1.0',
    pantry_check_ok: true,
  },
  {
    id: 'animal_sheep',
    category: 'animals',
    tags: ['animal', 'mammal', 'sheep', 'farm', 'living'],
    bbox_m: [0.68, 0.95, 1.15],
    pivot_grounded_y: 0.0,
    triangles: 620,
    animations: ['idle', 'walk'],
    license: 'CC0-1.0',
    pantry_check_ok: true,
  },
  {
    id: 'animal_fox',
    category: 'animals',
    tags: ['animal', 'mammal', 'fox', 'forest', 'living'],
    bbox_m: [0.46, 0.68, 0.92],
    pivot_grounded_y: 0.0,
    triangles: 610,
    animations: ['idle', 'walk'],
    license: 'CC0-1.0',
    pantry_check_ok: true,
  },
  {
    id: 'animal_owl',
    category: 'animals',
    tags: ['animal', 'bird', 'owl', 'forest', 'living'],
    bbox_m: [0.40, 0.55, 0.40],
    pivot_grounded_y: 0.0,
    triangles: 510,
    animations: ['idle', 'hop'],
    license: 'CC0-1.0',
    pantry_check_ok: true,
  },
  {
    id: 'animal_chicken',
    category: 'animals',
    tags: ['animal', 'bird', 'chicken', 'farm', 'living'],
    bbox_m: [0.35, 0.45, 0.48],
    pivot_grounded_y: 0.0,
    triangles: 440,
    animations: ['idle', 'peck'],
    license: 'CC0-1.0',
    pantry_check_ok: true,
  },
  {
    id: 'prop_lantern',
    category: 'props',
    tags: ['prop', 'lantern', 'light', 'cozy'],
    bbox_m: [0.35, 0.55, 0.35],
    pivot_grounded_y: 0.0,
    animations: [],
    license: 'CC0-1.0',
    pantry_check_ok: true,
  },
  {
    id: 'prop_oak_tree',
    category: 'environment',
    tags: ['tree', 'oak', 'nature', 'garden'],
    bbox_m: [1.8, 3.2, 1.8],
    pivot_grounded_y: 0.0,
    animations: [],
    license: 'CC0-1.0',
    pantry_check_ok: true,
  },
  {
    id: 'animal_axolotl',
    category: 'animals',
    tags: ['animal', 'amphibian', 'axolotl', 'cute', 'water', 'living'],
    bbox_m: [0.35, 0.28, 0.62],
    pivot_grounded_y: 0.0,
    triangles: 620,
    animations: ['idle', 'swim'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'animal_red_panda',
    category: 'animals',
    tags: ['animal', 'mammal', 'red_panda', 'panda', 'cute', 'living'],
    bbox_m: [0.46, 0.56, 0.92],
    pivot_grounded_y: 0.0,
    triangles: 740,
    animations: ['idle', 'walk'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'animal_penguin',
    category: 'animals',
    tags: ['animal', 'bird', 'penguin', 'snow', 'cute', 'living'],
    bbox_m: [0.42, 0.72, 0.40],
    pivot_grounded_y: 0.0,
    triangles: 580,
    animations: ['idle', 'waddle'],
    license: 'MIT',
    pantry_check_ok: true,
  },
];

function normalizeCatalogEntry(raw) {
  return {
    id: String(raw.id || raw.asset_id || ''),
    category: String(raw.category || raw.role || 'props'),
    tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [String(raw.role || ''), String(raw.id || '')].filter(Boolean),
    glb_path: raw.glb_path || raw.file || null,
    bbox_m: Array.isArray(raw.bbox_m) && raw.bbox_m.length === 3
      ? raw.bbox_m.map(Number)
      : [0.8, Math.max(0.4, Number(raw.max_y ?? 0.9) - Number(raw.min_y ?? 0)), 0.8],
    pivot_grounded_y: Number(raw.pivot_grounded_y ?? raw.pivot_y_offset ?? 0),
    triangles: Number(raw.triangles ?? 500),
    animations: Array.isArray(raw.animations) ? raw.animations : [],
    license: String(raw.license || 'CC0-1.0'),
    pantry_check_ok: raw.pantry_check_ok !== false,
  };
}

export class PantryResolver {
  constructor({ catalogPath = null } = {}) {
    this.assets = new Map();
    for (const item of BUILTIN_PANTRY_ASSETS) {
      this.assets.set(item.id, { ...item });
    }
    const resolvedCatalog = catalogPath || process.env.PASSPORT_PANTRY_CATALOG || null;
    if (resolvedCatalog) {
      this.loadCatalogFile(resolvedCatalog);
    }
  }

  loadCatalogFile(catalogPath) {
    const abs = resolve(catalogPath);
    if (!existsSync(abs)) return 0;
    const parsed = JSON.parse(readFileSync(abs, 'utf8'));
    const list = Array.isArray(parsed.assets) ? parsed.assets : [];
    let count = 0;
    for (const raw of list) {
      const norm = normalizeCatalogEntry(raw);
      if (norm.id && norm.pantry_check_ok) {
        this.assets.set(norm.id, norm);
        count++;
      }
    }
    return count;
  }

  getAsset(assetId) {
    if (!assetId) return null;
    if (this.assets.has(assetId)) return this.assets.get(assetId);
    const matches = this.searchAssets(assetId, { limit: 1 });
    return matches[0] || null;
  }

  searchAssets(query = '', { category = null, limit = 10 } = {}) {
    const q = String(query || '').toLowerCase().trim();
    const tokens = q.split(/[\s,_-]+/).filter(Boolean);
    const results = [];
    for (const asset of this.assets.values()) {
      if (category && asset.category !== category) continue;
      if (tokens.length === 0) {
        results.push({ score: 1, asset });
        continue;
      }
      const haystack = [asset.id, asset.category, ...(asset.tags || [])].join(' ').toLowerCase();
      let score = 0;
      if (asset.id.toLowerCase() === q) score += 10;
      for (const tok of tokens) {
        if (haystack.includes(tok)) score += 2;
      }
      if (score > 0) results.push({ score, asset });
    }
    results.sort((a, b) => b.score - a.score || a.asset.id.localeCompare(b.asset.id));
    return results.slice(0, limit).map((r) => r.asset);
  }
}
