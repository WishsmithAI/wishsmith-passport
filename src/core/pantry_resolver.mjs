// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Layer 1 / Contract 1: Pantry Asset Catalog Resolver (wishsmith.pantry_catalog/1 & wishsmith.pantry/1)
 * Loads built-in grounded starter animal/prop descriptors and merges any external catalog
 * pointed to by PASSPORT_PANTRY_CATALOG env var or constructor option.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { inspectGlbFile } from './glb_inspector.mjs';
import { PantryPackReader } from './pantry_pack_reader.mjs';

export function splitCatalogPaths(input) {
  if (!input) return [];
  if (Array.isArray(input)) {
    return input.flatMap((item) => splitCatalogPaths(item));
  }
  return String(input)
    .split(/[;,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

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
  {
    id: 'animal_bee',
    category: 'animals',
    tags: ['animal', 'insect', 'bee', 'pollinator', 'garden', 'living'],
    bbox_m: [0.29, 0.30, 0.231],
    pivot_grounded_y: 0.0,
    triangles: 1961,
    animations: ['idle', 'hover'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'animal_deer',
    category: 'animals',
    tags: ['animal', 'mammal', 'deer', 'forest', 'living'],
    bbox_m: [2.522, 1.25, 1.042],
    pivot_grounded_y: 0.0,
    triangles: 2024,
    animations: ['idle', 'walk'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'animal_dragon_baby',
    category: 'creatures',
    tags: ['creature', 'dragon', 'baby_dragon', 'fantasy', 'cute', 'living'],
    bbox_m: [0.942, 0.90, 0.855],
    pivot_grounded_y: 0.0,
    triangles: 2023,
    animations: ['idle', 'hop'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'animal_earthworm',
    category: 'animals',
    tags: ['animal', 'invertebrate', 'earthworm', 'worm', 'soil', 'biology', 'living'],
    bbox_m: [0.196, 0.22, 0.156],
    pivot_grounded_y: 0.0,
    triangles: 2024,
    animations: ['idle', 'wiggle'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'animal_octopus',
    category: 'animals',
    tags: ['animal', 'marine', 'octopus', 'ocean', 'living'],
    bbox_m: [0.557, 0.65, 0.545],
    pivot_grounded_y: 0.0,
    triangles: 2023,
    animations: ['idle', 'walk'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'animal_spider',
    category: 'animals',
    tags: ['animal', 'arachnid', 'spider', 'biology', 'living'],
    bbox_m: [0.207, 0.28, 0.218],
    pivot_grounded_y: 0.0,
    triangles: 2005,
    animations: ['idle', 'walk'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'animal_otter',
    category: 'animals',
    tags: ['animal', 'mammal', 'otter', 'water', 'cute', 'living'],
    bbox_m: [0.45, 0.65, 0.72],
    pivot_grounded_y: 0.0,
    triangles: 2010,
    animations: ['idle', 'swim'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'animal_hedgehog',
    category: 'animals',
    tags: ['animal', 'mammal', 'hedgehog', 'forest', 'cute', 'living'],
    bbox_m: [0.34, 0.34, 0.42],
    pivot_grounded_y: 0.0,
    triangles: 2010,
    animations: ['idle', 'walk'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'animal_bunny',
    category: 'animals',
    tags: ['animal', 'mammal', 'bunny', 'rabbit', 'cute', 'living'],
    bbox_m: [0.36, 0.48, 0.46],
    pivot_grounded_y: 0.0,
    triangles: 2010,
    animations: ['idle', 'hop'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'animal_corgi',
    category: 'animals',
    tags: ['animal', 'mammal', 'corgi', 'dog', 'pet', 'living'],
    bbox_m: [0.44, 0.56, 0.78],
    pivot_grounded_y: 0.0,
    triangles: 2010,
    animations: ['idle', 'walk'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'animal_cat_calico',
    category: 'animals',
    tags: ['animal', 'mammal', 'cat', 'calico', 'pet', 'living'],
    bbox_m: [0.38, 0.52, 0.64],
    pivot_grounded_y: 0.0,
    triangles: 2010,
    animations: ['idle', 'walk'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'animal_panda_giant',
    category: 'animals',
    tags: ['animal', 'mammal', 'panda', 'giant_panda', 'bamboo', 'living'],
    bbox_m: [0.82, 1.15, 0.96],
    pivot_grounded_y: 0.0,
    triangles: 2010,
    animations: ['idle', 'walk'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'animal_turtle',
    category: 'animals',
    tags: ['animal', 'reptile', 'turtle', 'pond', 'living'],
    bbox_m: [0.44, 0.38, 0.52],
    pivot_grounded_y: 0.0,
    triangles: 2010,
    animations: ['idle', 'walk'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'animal_flamingo',
    category: 'animals',
    tags: ['animal', 'bird', 'flamingo', 'tropical', 'living'],
    bbox_m: [0.46, 1.25, 0.58],
    pivot_grounded_y: 0.0,
    triangles: 2010,
    animations: ['idle', 'walk'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'animal_duckling',
    category: 'animals',
    tags: ['animal', 'bird', 'duckling', 'duck', 'pond', 'living'],
    bbox_m: [0.30, 0.36, 0.36],
    pivot_grounded_y: 0.0,
    triangles: 2010,
    animations: ['idle', 'waddle'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'animal_sloth',
    category: 'animals',
    tags: ['animal', 'mammal', 'sloth', 'jungle', 'living'],
    bbox_m: [0.48, 0.72, 0.52],
    pivot_grounded_y: 0.0,
    triangles: 2010,
    animations: ['idle', 'wave'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'animal_squirrel',
    category: 'animals',
    tags: ['animal', 'mammal', 'squirrel', 'forest', 'living'],
    bbox_m: [0.32, 0.42, 0.44],
    pivot_grounded_y: 0.0,
    triangles: 2010,
    animations: ['idle', 'hop'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'animal_ladybug',
    category: 'animals',
    tags: ['animal', 'insect', 'ladybug', 'garden', 'biology', 'living'],
    bbox_m: [0.24, 0.26, 0.28],
    pivot_grounded_y: 0.0,
    triangles: 2010,
    animations: ['idle', 'walk'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'animal_butterfly',
    category: 'animals',
    tags: ['animal', 'insect', 'butterfly', 'pollinator', 'biology', 'living'],
    bbox_m: [0.42, 0.35, 0.26],
    pivot_grounded_y: 0.0,
    triangles: 2010,
    animations: ['idle', 'flutter'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'animal_dolphin',
    category: 'animals',
    tags: ['animal', 'marine', 'dolphin', 'ocean', 'living'],
    bbox_m: [0.52, 0.95, 1.15],
    pivot_grounded_y: 0.0,
    triangles: 2010,
    animations: ['idle', 'swim'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'animal_whale_baby',
    category: 'animals',
    tags: ['animal', 'marine', 'whale', 'ocean', 'cute', 'living'],
    bbox_m: [0.92, 1.10, 1.35],
    pivot_grounded_y: 0.0,
    triangles: 2010,
    animations: ['idle', 'swim'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'animal_unicorn_baby',
    category: 'creatures',
    tags: ['creature', 'unicorn', 'fantasy', 'cute', 'living'],
    bbox_m: [0.54, 0.98, 0.96],
    pivot_grounded_y: 0.0,
    triangles: 2010,
    animations: ['idle', 'trot'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'prop_treehouse_cozy',
    category: 'architecture',
    tags: ['architecture', 'treehouse', 'cozy', 'forest'],
    bbox_m: [2.8, 4.0, 2.8],
    pivot_grounded_y: 0.0,
    triangles: 2200,
    animations: [],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'prop_lighthouse_coastal',
    category: 'architecture',
    tags: ['architecture', 'lighthouse', 'harbor', 'coastal'],
    bbox_m: [2.2, 4.5, 2.2],
    pivot_grounded_y: 0.0,
    triangles: 2200,
    animations: [],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'prop_pirate_ship',
    category: 'vehicles',
    tags: ['vehicle', 'ship', 'pirate', 'ocean'],
    bbox_m: [1.8, 3.2, 3.6],
    pivot_grounded_y: 0.0,
    triangles: 2200,
    animations: [],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'prop_hot_air_balloon',
    category: 'vehicles',
    tags: ['vehicle', 'balloon', 'sky', 'glider'],
    bbox_m: [2.4, 3.6, 2.4],
    pivot_grounded_y: 0.0,
    triangles: 2200,
    animations: [],
    license: 'MIT',
    pantry_check_ok: true,
  },
  // Pre-staged Forge Batches 5-7 Stylized Heroes, Genre Props & Rigged Animated Living Creatures
  {
    id: 'human_knight_cozy',
    category: 'characters',
    tags: ['character', 'human', 'knight', 'hero', 'medieval'],
    bbox_m: [0.65, 1.35, 0.55],
    pivot_grounded_y: 0.0,
    triangles: 1850,
    animations: [],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'human_wizard_sage',
    category: 'characters',
    tags: ['character', 'human', 'wizard', 'mage', 'hero', 'fantasy'],
    bbox_m: [0.68, 1.45, 0.58],
    pivot_grounded_y: 0.0,
    triangles: 1850,
    animations: [],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'human_astronaut_kid',
    category: 'characters',
    tags: ['character', 'human', 'astronaut', 'space', 'hero'],
    bbox_m: [0.66, 1.32, 0.60],
    pivot_grounded_y: 0.0,
    triangles: 1850,
    animations: [],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'human_pirate_captain',
    category: 'characters',
    tags: ['character', 'human', 'pirate', 'captain', 'harbor'],
    bbox_m: [0.68, 1.40, 0.58],
    pivot_grounded_y: 0.0,
    triangles: 1850,
    animations: [],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'plat_bouncy_mushroom',
    category: 'props',
    tags: ['prop', 'platformer', 'mushroom', 'bouncy', 'arcade'],
    bbox_m: [0.95, 0.85, 0.95],
    pivot_grounded_y: 0.0,
    triangles: 1800,
    animations: [],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'party_trophy_cup',
    category: 'props',
    tags: ['prop', 'party', 'trophy', 'cup', 'victory'],
    bbox_m: [0.60, 0.92, 0.60],
    pivot_grounded_y: 0.0,
    triangles: 1800,
    animations: [],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'race_boost_pad',
    category: 'props',
    tags: ['prop', 'racing', 'boost', 'pad', 'arcade'],
    bbox_m: [1.40, 0.18, 1.40],
    pivot_grounded_y: 0.0,
    triangles: 1600,
    animations: [],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'anim_hero_knight',
    category: 'characters',
    tags: ['animated', 'rigged', 'knight', 'hero', 'living'],
    bbox_m: [0.68, 1.38, 0.58],
    pivot_grounded_y: 0.0,
    triangles: 2100,
    animations: ['idle', 'walk', 'run', 'jump'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'anim_baby_trex',
    category: 'dinosaurs',
    tags: ['animated', 'rigged', 'trex', 'dinosaur', 'baby', 'living'],
    bbox_m: [0.72, 1.05, 1.15],
    pivot_grounded_y: 0.0,
    triangles: 2100,
    animations: ['idle', 'walk', 'run', 'jump'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'anim_penguin_waddle',
    category: 'animals',
    tags: ['animated', 'rigged', 'penguin', 'waddle', 'living'],
    bbox_m: [0.44, 0.72, 0.44],
    pivot_grounded_y: 0.0,
    triangles: 1950,
    animations: ['idle', 'walk', 'run', 'jump'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'anim_koala_cute',
    category: 'animals',
    tags: ['animated', 'rigged', 'koala', 'cute', 'living'],
    bbox_m: [0.62, 0.78, 0.54],
    pivot_grounded_y: 0.0,
    triangles: 1950,
    animations: ['idle', 'walk', 'jump', 'wave'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'anim_dairy_cow',
    category: 'animals',
    tags: ['animated', 'rigged', 'cow', 'farm', 'living'],
    bbox_m: [0.95, 1.45, 1.75],
    pivot_grounded_y: 0.0,
    triangles: 1950,
    animations: ['idle', 'walk', 'jump', 'wave'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'anim_rain_frog',
    category: 'animals',
    tags: ['animated', 'rigged', 'frog', 'rain_frog', 'living'],
    bbox_m: [0.38, 0.35, 0.40],
    pivot_grounded_y: 0.0,
    triangles: 1950,
    animations: ['idle', 'walk', 'jump', 'wave'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'anim_friendly_spider',
    category: 'animals',
    tags: ['animated', 'rigged', 'spider', 'cute', 'living'],
    bbox_m: [0.42, 0.36, 0.44],
    pivot_grounded_y: 0.0,
    triangles: 1950,
    animations: ['idle', 'walk', 'jump', 'wave'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'anim_red_panda',
    category: 'animals',
    tags: ['animated', 'rigged', 'red_panda', 'panda', 'living'],
    bbox_m: [0.46, 0.56, 0.92],
    pivot_grounded_y: 0.0,
    triangles: 1950,
    animations: ['idle', 'walk', 'jump', 'wave'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'anim_earthworm_buddy',
    category: 'animals',
    tags: ['animated', 'rigged', 'earthworm', 'garden', 'living'],
    bbox_m: [0.24, 0.26, 0.34],
    pivot_grounded_y: 0.0,
    triangles: 1950,
    animations: ['idle', 'walk', 'jump', 'wave'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'anim_hero_adventurer',
    category: 'characters',
    tags: ['animated', 'rigged', 'adventurer', 'hero', 'human'],
    bbox_m: [0.65, 1.35, 0.55],
    pivot_grounded_y: 0.0,
    triangles: 2100,
    animations: ['idle', 'walk', 'jump', 'wave'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'anim_hero_wizard',
    category: 'characters',
    tags: ['animated', 'rigged', 'wizard', 'mage', 'hero', 'human'],
    bbox_m: [0.68, 1.45, 0.58],
    pivot_grounded_y: 0.0,
    triangles: 2100,
    animations: ['idle', 'walk', 'jump', 'wave'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'anim_hero_racer',
    category: 'characters',
    tags: ['animated', 'rigged', 'racer', 'hero', 'human'],
    bbox_m: [0.65, 1.35, 0.55],
    pivot_grounded_y: 0.0,
    triangles: 2100,
    animations: ['idle', 'walk', 'jump', 'wave'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'anim_hero_gardener',
    category: 'characters',
    tags: ['animated', 'rigged', 'gardener', 'hero', 'human'],
    bbox_m: [0.65, 1.35, 0.55],
    pivot_grounded_y: 0.0,
    triangles: 2100,
    animations: ['idle', 'walk', 'jump', 'wave'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'anim_hero_chef',
    category: 'characters',
    tags: ['animated', 'rigged', 'chef', 'baker', 'hero', 'human'],
    bbox_m: [0.65, 1.35, 0.55],
    pivot_grounded_y: 0.0,
    triangles: 2100,
    animations: ['idle', 'walk', 'jump', 'wave'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'anim_golf_windmill_spin',
    category: 'props',
    tags: ['animated', 'rigged', 'windmill', 'golf', 'spin'],
    bbox_m: [1.80, 2.40, 1.80],
    pivot_grounded_y: 0.0,
    triangles: 2100,
    animations: ['idle', 'walk', 'jump', 'wave'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'anim_plat_warp_pipe_tube',
    category: 'props',
    tags: ['animated', 'rigged', 'warp_pipe', 'platformer', 'arcade'],
    bbox_m: [1.10, 1.35, 1.10],
    pivot_grounded_y: 0.0,
    triangles: 2100,
    animations: ['idle', 'walk', 'jump', 'wave'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'anim_plat_spring_bounce',
    category: 'props',
    tags: ['animated', 'rigged', 'spring', 'platformer', 'arcade'],
    bbox_m: [0.95, 0.85, 0.95],
    pivot_grounded_y: 0.0,
    triangles: 2100,
    animations: ['idle', 'walk', 'jump', 'wave'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'anim_party_treasure_chest',
    category: 'props',
    tags: ['animated', 'rigged', 'treasure_chest', 'party', 'loot'],
    bbox_m: [1.05, 0.92, 0.85],
    pivot_grounded_y: 0.0,
    triangles: 2100,
    animations: ['idle', 'walk', 'jump', 'wave'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'anim_party_prize_wheel_spin',
    category: 'props',
    tags: ['animated', 'rigged', 'prize_wheel', 'party', 'spin'],
    bbox_m: [1.20, 1.85, 0.95],
    pivot_grounded_y: 0.0,
    triangles: 2100,
    animations: ['idle', 'walk', 'jump', 'wave'],
    license: 'MIT',
    pantry_check_ok: true,
  },
  {
    id: 'anim_cozy_lantern_sway',
    category: 'props',
    tags: ['animated', 'rigged', 'lantern', 'cozy', 'sway'],
    bbox_m: [0.55, 0.95, 0.55],
    pivot_grounded_y: 0.0,
    triangles: 1950,
    animations: ['idle', 'walk', 'jump', 'wave'],
    license: 'MIT',
    pantry_check_ok: true,
  },
];

function normalizeCatalogEntry(raw, catalogDir = null) {
  return {
    id: String(raw.id || raw.asset_id || ''),
    category: String(raw.category || raw.role || 'props'),
    tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [String(raw.role || ''), String(raw.id || '')].filter(Boolean),
    glb_path: raw.glb_path || raw.file || null,
    ...(catalogDir ? { catalog_dir: catalogDir } : {}),
    bbox_m: Array.isArray(raw.bbox_m) && raw.bbox_m.length === 3
      ? raw.bbox_m.map(Number)
      : [0.8, Math.max(0.4, Number(raw.max_y ?? 0.9) - Number(raw.min_y ?? 0)), 0.8],
    pivot_grounded_y: Number(raw.pivot_grounded_y ?? raw.pivot_y_offset ?? 0),
    triangles: Number(raw.triangles ?? 500),
    animations: Array.isArray(raw.animations) ? raw.animations : [],
    license: String(raw.license || 'CC0-1.0'),
    pantry_check_ok: raw.pantry_check_ok !== false,
    ...(raw.sockets ? { sockets: raw.sockets } : {}),
    ...(raw.dual_physics ? { dual_physics: raw.dual_physics } : {}),
    ...(raw.smart_glb_schema ? { smart_glb_schema: raw.smart_glb_schema } : {}),
  };
}

export class PantryResolver {
  constructor({
    catalogPath = null,
    extraCatalogs = null,
    forgeDropsDir = null,
    packManifestPath = null,
    packsDir = null,
    packsBaseUrl = null,
  } = {}) {
    this.assets = new Map();
    this.catalogRoots = new Set();
    this.packReader = null;
    for (const item of BUILTIN_PANTRY_ASSETS) {
      this.assets.set(item.id, { ...item });
    }
    const primaryCatalogs = splitCatalogPaths(catalogPath ?? process.env.PASSPORT_PANTRY_CATALOG);
    const secondaryCatalogs = splitCatalogPaths(extraCatalogs ?? process.env.PASSPORT_FORGE_CATALOG);
    for (const p of [...primaryCatalogs, ...secondaryCatalogs]) {
      this.loadCatalogFile(p);
    }
    const hasExplicitOverride = catalogPath !== null || extraCatalogs !== null;
    const dropsDir = forgeDropsDir !== null ? forgeDropsDir : (hasExplicitOverride ? null : process.env.PASSPORT_FORGE_DROPS_DIR);
    if (dropsDir) {
      const absDrops = resolve(String(dropsDir));
      if (existsSync(absDrops)) {
        for (const sub of readdirSync(absDrops).sort()) {
          const catFile = join(absDrops, sub, 'catalog.json');
          if (existsSync(catFile)) {
            this.loadCatalogFile(catFile);
          }
        }
      }
    }
    const effPackManifest = packManifestPath !== null
      ? packManifestPath
      : (hasExplicitOverride ? null : process.env.PASSPORT_PANTRY_PACK_MANIFEST);
    const effPacksDir = packsDir !== null ? packsDir : process.env.PASSPORT_PANTRY_PACKS_DIR || null;
    const effPacksUrl = packsBaseUrl !== null ? packsBaseUrl : process.env.PASSPORT_PANTRY_PACKS_URL || null;
    if (effPackManifest) {
      this.loadPackManifest(effPackManifest, { packsDir: effPacksDir, baseUrl: effPacksUrl });
    }
  }

  loadPackManifest(manifestPath, { packsDir = null, baseUrl = null } = {}) {
    const abs = resolve(String(manifestPath));
    if (!existsSync(abs)) return 0;
    this.packReader = new PantryPackReader({ manifestPath: abs, packsDir, baseUrl });
    if (!this.packReader.isLoaded()) return 0;
    let count = 0;
    for (const entry of this.packReader.listAssets()) {
      const prev = this.assets.get(entry.id) || {};
      const norm = {
        id: entry.id,
        category: String(prev.category || entry.category || 'props'),
        tags: Array.isArray(prev.tags) ? prev.tags : [String(entry.category || ''), entry.id].filter(Boolean),
        glb_path: prev.glb_path || null,
        ...(prev.catalog_dir ? { catalog_dir: prev.catalog_dir } : {}),
        bbox_m: prev.bbox_m || [0.8, 0.9, 0.8],
        pivot_grounded_y: Number(prev.pivot_grounded_y ?? 0),
        triangles: Number(entry.triangles ?? prev.triangles ?? 500),
        animations: Array.isArray(entry.animations) ? entry.animations : (prev.animations || []),
        license: String(entry.license || prev.license || 'MIT'),
        pantry_check_ok: true,
        ...(prev.sockets ? { sockets: prev.sockets } : {}),
        ...(prev.dual_physics ? { dual_physics: prev.dual_physics } : {}),
        ...(prev.smart_glb_schema ? { smart_glb_schema: prev.smart_glb_schema } : {}),
        pack: entry.pack,
        byte_offset: entry.byte_offset,
        byte_length: entry.byte_length,
        pack_sha256: entry.sha256,
        rigged: Boolean(entry.rigged),
      };
      this.assets.set(norm.id, norm);
      count++;
    }
    return count;
  }

  loadCatalogFile(catalogPath) {
    const abs = resolve(catalogPath);
    if (!existsSync(abs)) return 0;
    const catalogDir = dirname(abs);
    this.catalogRoots.add(catalogDir);
    const parsed = JSON.parse(readFileSync(abs, 'utf8'));
    const list = Array.isArray(parsed.assets) ? parsed.assets : [];
    let count = 0;
    for (const raw of list) {
      const norm = normalizeCatalogEntry(raw, catalogDir);
      if (norm.id && norm.pantry_check_ok) {
        this.assets.set(norm.id, norm);
        count++;
      }
    }
    return count;
  }

  hasGlbRoots(extraRoots = []) {
    if (this.catalogRoots.size > 0) return true;
    if (this.packReader?.hasReadablePacks()) return true;
    return splitCatalogPaths(extraRoots).some((r) => existsSync(resolve(r)));
  }

  async readGlbBuffer(assetId, fallbackRoots = [], { allowRemote = false, fetchImpl = globalThis.fetch } = {}) {
    const resolved = this.resolveGlbFilePath(assetId, fallbackRoots);
    if (resolved.ok) {
      return {
        ok: true,
        asset_id: resolved.asset?.id || assetId,
        source: 'file',
        absPath: resolved.absPath,
        buffer: readFileSync(resolved.absPath),
      };
    }
    const targetId = this.packReader?.hasAsset(assetId)
      ? String(assetId)
      : this.getAsset(assetId)?.id;
    if (targetId && this.packReader?.hasAsset(targetId)) {
      return await this.packReader.readAssetBytes(targetId, { verifySha256: true, allowRemote, fetchImpl });
    }
    return { ok: false, error: resolved.error || 'GLB file not found' };
  }

  resolveGlbFilePath(assetId, fallbackRoots = []) {
    const asset = this.getAsset(assetId);
    const rel = asset?.glb_path || asset?.file;
    if (!rel) {
      return { ok: false, error: `No GLB path for ${assetId}` };
    }
    const candidates = [];
    const seenRoots = new Set();
    const rawRoots = [
      ...(asset?.catalog_dir ? [asset.catalog_dir] : []),
      ...splitCatalogPaths(fallbackRoots),
      ...this.catalogRoots,
    ];
    for (const r of rawRoots) {
      const absRoot = resolve(r);
      if (!seenRoots.has(absRoot)) {
        seenRoots.add(absRoot);
        candidates.push(absRoot);
      }
    }
    for (const root of candidates) {
      const absPath = resolve(root, rel);
      const contained = absPath === root || absPath.startsWith(root + sep);
      if (contained && existsSync(absPath)) {
        return { ok: true, absPath, root, asset };
      }
    }
    return { ok: false, error: 'GLB file not found' };
  }

  getAsset(assetId) {
    if (!assetId) return null;
    if (this.assets.has(assetId)) return this.assets.get(assetId);
    const matches = this.searchAssets(assetId, { limit: 1 });
    return matches[0] || null;
  }

  searchAssets(query = '', { category = null, license = null, limit = 10 } = {}) {
    const q = String(query || '').toLowerCase().trim();
    const catFilter = category ? String(category).toLowerCase().trim() : null;
    const licFilter = license ? String(license).toLowerCase().trim() : null;
    const maxResults = Math.max(1, Math.min(200, Number(limit) || 10));
    const tokens = q.split(/[\s,_-]+/).filter(Boolean);
    const results = [];
    for (const asset of this.assets.values()) {
      if (catFilter && String(asset.category || '').toLowerCase() !== catFilter) continue;
      if (licFilter && !String(asset.license || '').toLowerCase().includes(licFilter)) continue;
      if (tokens.length === 0) {
        results.push({ score: 1, asset });
        continue;
      }
      const haystack = [asset.id, asset.category, asset.license, ...(asset.tags || [])].join(' ').toLowerCase();
      let score = 0;
      if (asset.id.toLowerCase() === q) score += 10;
      for (const tok of tokens) {
        if (haystack.includes(tok)) score += 2;
      }
      if (score > 0) results.push({ score, asset });
    }
    results.sort((a, b) => b.score - a.score || a.asset.id.localeCompare(b.asset.id));
    return results.slice(0, maxResults).map((r) => r.asset);
  }

  getAssetSockets(assetId, fallbackRoots = []) {
    const asset = this.getAsset(assetId);
    const bbox = asset?.bbox_m || [0.8, 0.9, 0.8];
    const r4 = (v) => Number(Number(v).toFixed(4));
    const fallbackSockets = {
      floor: [0, 0, 0],
      top: [0, r4(bbox[1]), 0],
      front: [0, r4(bbox[1] * 0.5), r4(-bbox[2] * 0.5)],
      back: [0, r4(bbox[1] * 0.5), r4(bbox[2] * 0.5)],
    };

    if (asset?.sockets) {
      return {
        asset_id: asset.id,
        sockets: asset.sockets,
        dual_physics_ready: Boolean(asset.dual_physics),
        smart_glb_schema: asset.smart_glb_schema || 'wishsmith.smart_glb/1',
        source: 'catalog',
      };
    }

    if (asset?.glb_path) {
      const resolved = this.resolveGlbFilePath(asset.id, fallbackRoots);
      if (resolved.ok) {
        try {
          const info = inspectGlbFile(resolved.absPath);
          if (info.ok && info.sockets) {
            asset.sockets = info.sockets;
            asset.dual_physics = info.dual_physics_ready;
            asset.smart_glb_schema = info.smart_glb_schema;
            return {
              asset_id: asset.id,
              sockets: info.sockets,
              dual_physics_ready: info.dual_physics_ready,
              smart_glb_schema: info.smart_glb_schema,
              physics_box_m: info.physics_box_m,
              source: 'glb_extras',
            };
          }
        } catch {
          // fall back to bbox synthesis
        }
      }
    }

    return {
      asset_id: asset?.id || String(assetId),
      sockets: fallbackSockets,
      dual_physics_ready: false,
      smart_glb_schema: null,
      source: 'bbox_synthesized',
    };
  }

  computeSocketSnapPosition(
    childAssetId,
    {
      targetBlock = null,
      targetEntity = null,
      targetSocket = 'top',
      childSocket = 'floor',
      voxelSizeM = 0.75,
      fallbackRoots = [],
    } = {}
  ) {
    const childMeta = this.getAssetSockets(childAssetId, fallbackRoots);
    const childSockVec = childMeta.sockets?.[childSocket] || childMeta.sockets?.floor || [0, 0, 0];

    if (Array.isArray(targetBlock) && targetBlock.length === 3) {
      const [bx, by, bz] = targetBlock.map(Number);
      const snapY = Number((by + 1).toFixed(4));
      return {
        ok: true,
        pos: [bx, snapY, bz],
        snap_error_m: 0,
        child_socket: childSocket,
        target_socket: 'block_top',
        snapped_to: { kind: 'block', block: [bx, by, bz], surface_y: snapY },
        sockets: childMeta.sockets,
        dual_physics_ready: childMeta.dual_physics_ready,
      };
    }

    if (targetEntity && Array.isArray(targetEntity.pos)) {
      const parentId = targetEntity.asset_id || targetEntity.id;
      const parentMeta = targetEntity.sockets
        ? { sockets: targetEntity.sockets, dual_physics_ready: Boolean(targetEntity.dual_physics_ready) }
        : this.getAssetSockets(parentId, fallbackRoots);
      const parentSockVec = parentMeta.sockets?.[targetSocket] || parentMeta.sockets?.top || [0, 0.9, 0];
      const [px, py, pz] = targetEntity.pos.map(Number);
      const scale = 1 / voxelSizeM;
      const nx = Number((px + (parentSockVec[0] - childSockVec[0]) * scale).toFixed(4));
      const ny = Number((Math.max(0, py + (parentSockVec[1] - childSockVec[1]) * scale)).toFixed(4));
      const nz = Number((pz + (parentSockVec[2] - childSockVec[2]) * scale).toFixed(4));
      return {
        ok: true,
        pos: [nx, ny, nz],
        snap_error_m: 0,
        child_socket: childSocket,
        target_socket: targetSocket,
        snapped_to: {
          kind: 'entity',
          entity_id: targetEntity.id || parentId,
          asset_id: targetEntity.asset_id || parentId,
          socket: targetSocket,
          surface_y: ny,
        },
        sockets: childMeta.sockets,
        dual_physics_ready: childMeta.dual_physics_ready,
      };
    }

    return {
      ok: true,
      pos: [0, 0, 0],
      snap_error_m: 0,
      child_socket: childSocket,
      target_socket: targetSocket,
      snapped_to: { kind: 'ground', surface_y: 0 },
      sockets: childMeta.sockets,
      dual_physics_ready: childMeta.dual_physics_ready,
    };
  }
}
