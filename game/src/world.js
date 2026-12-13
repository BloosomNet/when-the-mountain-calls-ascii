// world.js — generates the seeded mountain pass: nine connected regions, one quest,
// one true clue, gear that gates danger, and the changed pass on the way back.
import { makeRng, hashSeed, seedName } from './rng.js';

export const MAP_W = 56;
export const MAP_H = 30;

export const REGIONS = [
  { n: 1, name: 'Trailhead Pines', glyph: '.', color: '#7fae6d' },
  { n: 2, name: 'Goat Steps', glyph: ',', color: '#a8b06a' },
  { n: 3, name: 'Clue Shrine', glyph: '"', color: '#c2b280' },
  { n: 4, name: 'River Teeth', glyph: '~', color: '#5f9ea8' },
  { n: 5, name: 'Wind Gallery', glyph: '-', color: '#b9c4c9' },
  { n: 6, name: 'Fallen Pines', glyph: ';', color: '#8a9a5b' },
  { n: 7, name: 'Ice Stair', glyph: '=', color: '#a9d6e5' },
  { n: 8, name: 'Dark Grotto', glyph: ':', color: '#8d7fb8' },
  { n: 9, name: 'Summit Hollow', glyph: '*', color: '#e8d28a' },
];

export const GEAR = {
  cloak:    { glyph: '(', name: 'Wool Cloak',    gates: 'wind chill in regions 5-9' },
  crampons: { glyph: ']', name: 'Crampons',      gates: 'ice on the Ice Stair (7)' },
  lantern:  { glyph: '!', name: 'Storm Lantern', gates: 'dark in the Grotto (8), widens sight' },
  rope:     { glyph: '%', name: 'Climbing Rope', gates: 'River Teeth (4) and chasms' },
  axe:      { glyph: '/', name: 'Pine Axe',      gates: 'fallen pines (6), +1 strike' },
  salt:     { glyph: '+', name: 'Grave Salt',    gates: 'curse tiles and a cursed shrine' },
};

export const QUESTS = {
  relic: { title: 'Recover the Sun Relic', verb: 'Take the Sun Relic (Ω) in region 9, then return to the trailhead (>)' },
  curse: { title: 'Break the Pass Curse', verb: 'Reach the cursed shrine (Ψ) in region 9 with Grave Salt, then return to the trailhead (>)' },
  beast: { title: 'Drive Out the Hollow Beast', verb: 'Slay the Hollow Beast (B) in region 9, then return to the trailhead (>)' },
};

const idx = (x, y) => y * MAP_W + x;
export const inMap = (x, y) => x >= 0 && y >= 0 && x < MAP_W && y < MAP_H;
export const regionAt = (x, y) => Math.min(2, Math.floor(y / 10)) * 3 + Math.min(2, Math.floor(x / (MAP_W / 3))) + 1;

function carveRoom(tiles, rng, cx, cy, w, h, glyph) {
  for (let y = cy - h; y <= cy + h; y++) for (let x = cx - w; x <= cx + w; x++) {
    if (!inMap(x, y) || x === 0 || y === 0 || x === MAP_W - 1 || y === MAP_H - 1) continue;
    if (rng.chance(0.92)) tiles[idx(x, y)] = glyph;
  }
}
function carveCorridor(tiles, rng, x0, y0, x1, y1) {
  let x = x0, y = y0, guard = 0;
  while ((x !== x1 || y !== y1) && guard++ < 400) {
    if (inMap(x, y) && tiles[idx(x, y)] === '#') tiles[idx(x, y)] = '.';
    if (x !== x1 && (y === y1 || rng.chance(0.6))) x += Math.sign(x1 - x);
    else if (y !== y1) y += Math.sign(y1 - y);
  }
  if (inMap(x, y) && tiles[idx(x, y)] === '#') tiles[idx(x, y)] = '.';
}

export function generatePass(seed) {
  const rng = makeRng('pass:' + seed);
  const tiles = new Array(MAP_W * MAP_H).fill('#');
  const centers = [];
  for (let r = 0; r < 9; r++) {
    const col = r % 3, row = Math.floor(r / 3);
    const cx = Math.floor((col + 0.5) * MAP_W / 3) + rng.int(-3, 3);
    const cy = Math.floor((row + 0.5) * MAP_H / 3) + rng.int(-2, 2);
    centers.push({ x: cx, y: cy });
    carveRoom(tiles, rng, cx, cy, rng.int(6, 8), rng.int(3, 4), REGIONS[r].glyph);
  }
  // Connect all nine regions: a winding chain plus two shortcuts, so backtracking has choices.
  const chain = [0, 1, 2, 5, 4, 3, 6, 7, 8];
  for (let i = 0; i < chain.length - 1; i++) {
    const a = centers[chain[i]], b = centers[chain[i + 1]];
    carveCorridor(tiles, rng, a.x, a.y, b.x, b.y);
  }
  carveCorridor(tiles, rng, centers[1].x, centers[1].y, centers[4].x, centers[4].y);
  carveCorridor(tiles, rng, centers[4].x, centers[4].y, centers[7].x, centers[7].y);

  const open = (x, y) => inMap(x, y) && tiles[idx(x, y)] !== '#';
  const spotIn = (region, tries = 200) => {
    for (let i = 0; i < tries; i++) {
      const c = centers[region - 1];
      const x = c.x + rng.int(-7, 7), y = c.y + rng.int(-4, 4);
      if (open(x, y) && regionAt(x, y) === region) return { x, y };
    }
    return { ...centers[region - 1] };
  };

  // Hazards that gear gates: river teeth, wind, fallen pines, ice, dark, curse, chasm.
  const scatter = (region, glyph, count) => {
    for (let i = 0; i < count; i++) { const p = spotIn(region); tiles[idx(p.x, p.y)] = glyph; }
  };
  scatter(4, '~', 16); scatter(5, '-', 14); scatter(6, 'T', 10);
  scatter(7, '=', 16); scatter(8, ':', 18); scatter(9, '*', 8);
  scatter(2, '^', 6); scatter(3, '^', 5);

  const questKind = ['relic', 'curse', 'beast'][hashSeed(seed) % 3];
  const start = { ...centers[0] };
  const trailhead = { x: start.x - 3, y: start.y };
  tiles[idx(trailhead.x, trailhead.y)] = '>';
  const shrine = spotIn(3); tiles[idx(shrine.x, shrine.y)] = '§';
  const summit = { ...centers[8] };
  let objective = null;
  if (questKind === 'relic') { objective = { ...summit, glyph: 'Ω', label: 'Sun Relic' }; tiles[idx(summit.x, summit.y)] = 'Ω'; }
  if (questKind === 'curse') { objective = { ...summit, glyph: 'Ψ', label: 'Cursed Shrine' }; tiles[idx(summit.x, summit.y)] = 'Ψ'; scatter(9, 'x', 7); }
  if (questKind === 'beast') { objective = { ...summit, glyph: 'B', label: 'Hollow Beast' }; }

  const clueText = {
    relic: `Clue (true): the Relic rests in region 9, ${REGIONS[8].name}. The wind above region 5 bites bare skin — carry the Wool Cloak from region 2.`,
    curse: `Clue (true): the shrine in region 9 only breaks for Grave Salt, hidden in region 6. The dark of region 8 wants a lantern.`,
    beast: `Clue (true): the Beast dens in region 9 and lunges first — Brace its lunge, never trade strikes. An axe from region 6 ends it faster.`,
  }[questKind];

  const gearSpots = [
    { kind: 'cloak', ...spotIn(2) }, { kind: 'lantern', ...spotIn(3) },
    { kind: 'rope', ...spotIn(4) }, { kind: 'axe', ...spotIn(6) },
    { kind: 'salt', ...spotIn(6) }, { kind: 'crampons', ...spotIn(5) },
  ].map(g => ({ ...g, taken: false }));

  const supplies = [
    { kind: 'ration', glyph: 'o', ...spotIn(2), taken: false },
    { kind: 'ration', glyph: 'o', ...spotIn(5), taken: false },
    { kind: 'stones', glyph: '·', ...spotIn(4), taken: false },
    { kind: 'stones', glyph: '·', ...spotIn(7), taken: false },
  ];

  return {
    seed, name: seedName(seed), tiles, centers, start, trailhead, shrine,
    questKind, quest: QUESTS[questKind], clueText, objective, gearSpots, supplies,
    changed: false, avalanche: [],
  };
}

export function tileAt(pass, x, y) { return inMap(x, y) ? pass.tiles[idx(x, y)] : '#'; }
export function setTile(pass, x, y, glyph) { if (inMap(x, y)) pass.tiles[idx(x, y)] = glyph; }

// The return journey: storm, avalanche sealing old corridors, a new shortcut torn open.
export function changePassForReturn(pass, rng) {
  pass.changed = true;
  const sealed = [];
  for (const region of [4, 5, 6]) {
    const c = pass.centers[region - 1];
    for (let i = 0; i < 7; i++) {
      const x = c.x + rng.int(-6, 6), y = c.y + rng.int(-3, 3);
      const t = tileAt(pass, x, y);
      if (t !== '#' && t !== '>' && t !== 'Ω' && t !== 'Ψ') { setTile(pass, x, y, 'A'); sealed.push({ x, y }); }
    }
  }
  pass.avalanche = sealed;
  // Never seal the only way home: reopen avalanche tiles until a path back exists.
  const pathHome = () => {
    const seen = new Set([pass.centers[8].x + ',' + pass.centers[8].y]);
    const queue = [pass.centers[8]];
    while (queue.length) {
      const { x, y } = queue.pop();
      if (x === pass.trailhead.x && y === pass.trailhead.y) return true;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, k = nx + ',' + ny;
        const t = tileAt(pass, nx, ny);
        if (!seen.has(k) && t !== '#' && t !== 'A' && t !== 'T') { seen.add(k); queue.push({ x: nx, y: ny }); }
      }
    }
    return false;
  };
  while (!pathHome() && sealed.length) { const p = sealed.pop(); setTile(pass, p.x, p.y, '.'); }
  // A torn-open scree shortcut from region 8 back toward region 5.
  const a = pass.centers[7], b = pass.centers[4];
  let x = a.x, y = a.y;
  while (y > b.y) { y--; if (tileAt(pass, x, y) === '#') setTile(pass, x, y, '/'); }
  while (x !== b.x) { x += Math.sign(b.x - x); if (tileAt(pass, x, y) === '#') setTile(pass, x, y, '/'); }
  return sealed.length;
}
