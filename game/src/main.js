// main.js — run state, keyboard turns, hazards gated by gear, the changed return,
// and deterministic screenshot staging (?shot=cover|map|return|end).
import { makeRng } from './rng.js';
import { generatePass, tileAt, setTile, regionAt, changePassForReturn, GEAR, MAP_W, MAP_H } from './world.js';
import { spawnEnemies, resolveStance, nextIntent, foeStep, INTENTS } from './actors.js';
import { drawGame, VIEW } from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);

let s;
export function newRun(seed, phase = 'title') {
  const pass = generatePass(seed);
  const rng = makeRng('run:' + seed);
  s = {
    pass, rng, phase, turn: 0, region: 1, clueKnown: false, objectiveDone: false,
    player: { x: pass.start.x, y: pass.start.y, hp: 18, maxHp: 18, gear: [], stones: 3, rations: 1 },
    foes: spawnEnemies(pass, rng), visible: new Set(), explored: new Set(),
    log: [`The pass ${pass.name} opens. Quest: ${pass.quest.title}.`],
    pendingGear: null, outcome: null, uiZones: [], kills: 0, regionsSeen: new Set([1]),
  };
  computeVisible();
  return s;
}
function log(line) { s.log.push(line); if (s.log.length > 30) s.log.shift(); }
function has(kind) { return s.player.gear.includes(kind); }

export function computeVisible() {
  const dark = s.region === 8 && !has('lantern');
  const radius = dark ? 3.5 : has('lantern') ? 11 : 8.5;
  s.visible = new Set();
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    if (Math.hypot(x - s.player.x, y - s.player.y) <= radius) {
      s.visible.add(x + ',' + y); s.explored.add(x + ',' + y);
    }
  }
}
function foeAt(x, y) { return s.foes.find(f => f.alive && f.x === x && f.y === y); }
function adjacentFoe() { return s.foes.find(f => f.alive && Math.abs(f.x - s.player.x) + Math.abs(f.y - s.player.y) === 1); }

function hurt(amount, why) {
  if (amount <= 0) return;
  s.player.hp -= amount;
  log(`${why} (-${amount} HP)`);
  if (s.player.hp <= 0) endRun(false, `You died in region ${s.region}, ${why.toLowerCase()}.`);
}
function endRun(won, headline) {
  if (s.phase === 'over') return;
  s.phase = 'over';
  s.outcome = {
    won, headline, kills: s.kills, regions: s.regionsSeen.size,
    questLine: s.objectiveDone ? (won ? 'completed, and you returned' : 'objective done, but the return killed you') : 'unfinished',
  };
  log(headline);
}

function triggerReturn() {
  s.objectiveDone = true;
  const sealed = changePassForReturn(s.pass, s.rng);
  for (const [kind, region] of [['wolf', 6], ['wraith', 5], ['bandit', 8]]) {
    const c = s.pass.centers[region - 1];
    const base = { wolf: ['w', 'Pass Wolf', 5, 2, '#d9a05b'], wraith: ['W', 'Ice Wraith', 6, 3, '#a9d6e5'], bandit: ['b', 'Toll Bandit', 7, 2, '#c96f6f'] }[kind];
    s.foes.push({ id: 100 + s.foes.length, kind, glyph: base[0], name: base[1], hp: base[2], maxHp: base[2], dmg: base[3], color: base[4], habits: ['lunge', 'strike', 'guard'], x: c.x + 2, y: c.y, intent: 'lunge', exposed: 0, alive: true });
  }
  log(`Objective done! A storm breaks — avalanche seals ${sealed} tiles, a scree shortcut (/) tears open, new beasts prowl. Return to > in region 1.`);
}

function enterTile(x, y) {
  const t = tileAt(s.pass, x, y);
  s.region = regionAt(x, y); s.regionsSeen.add(s.region);
  if (t === '§' && !s.clueKnown) { s.clueKnown = true; log(s.pass.clueText); }
  if (t === '~' && !has('rope')) hurt(1, 'River Teeth drag at your legs — a rope would ford this');
  if (t === '-' && !has('cloak')) hurt(1, 'Wind Gallery chill cuts through you — no cloak');
  if (t === 'x' && !has('salt')) hurt(2, 'Curse tiles burn — no grave salt');
  if (t === '^' && s.rng.chance(0.4)) hurt(1, 'Scree gives way underfoot');
  if (s.region >= 7 && !has('cloak') && s.turn % 4 === 0) hurt(1, 'Summit cold gnaws at you — no cloak');
  for (const it of s.pass.supplies) if (!it.taken && it.x === x && it.y === y) {
    it.taken = true;
    if (it.kind === 'ration') { s.player.rations++; log('Picked up a ration (f to eat, +5 HP).'); }
    else { s.player.stones += 3; log('Picked up 3 throwing stones (t).'); }
  }
  const gear = s.pass.gearSpots.find(g => !g.taken && g.x === x && g.y === y);
  s.pendingGear = gear ? gear.kind : null;
  if (gear) log(`${GEAR[gear.kind].name} here — gates ${GEAR[gear.kind].gates}. Press g to ${s.player.gear.length >= 3 ? 'swap for your oldest gear' : 'take it'}.`);
  if (t === 'Ω') { setTile(s.pass, x, y, '*'); log('You take the Sun Relic. It is warm as a held coal.'); triggerReturn(); }
  if (t === 'Ψ') {
    if (has('salt')) { setTile(s.pass, x, y, '*'); log('Grave salt hisses on the shrine — the curse breaks like ice on a lake.'); triggerReturn(); }
    else hurt(3, 'The cursed shrine rejects bare hands — bring Grave Salt from region 6');
  }
  if (t === '>' && s.objectiveDone) endRun(true, 'You limp down to the trailhead as the storm seals the pass behind you.');
}

export function tryMove(dx, dy) {
  if (s.phase !== 'play') return;
  const nx = s.player.x + dx, ny = s.player.y + dy;
  const foe = foeAt(nx, ny);
  if (foe) return takeStance('strike', foe);
  const t = tileAt(s.pass, nx, ny);
  if (t === '#' || t === 'A') { log(t === 'A' ? 'Avalanche snow blocks the way.' : 'Rock. The mountain says no.'); return; }
  if (t === 'T') {
    if (!has('axe')) { log('Fallen pines bar the way — a Pine Axe (region 6) would chop through.'); return; }
    setTile(s.pass, nx, ny, ';'); log('You chop through the fallen pine.'); return afterTurn(null);
  }
  s.player.x = nx; s.player.y = ny;
  enterTile(nx, ny);
  if (t === '=' && !has('crampons') && s.phase === 'play') {
    const sx = nx + dx, sy = ny + dy;
    if (tileAt(s.pass, sx, sy) !== '#' && tileAt(s.pass, sx, sy) !== 'A' && !foeAt(sx, sy)) {
      s.player.x = sx; s.player.y = sy; enterTile(sx, sy);
      log('Ice! Without crampons you slide a tile further.');
    } else hurt(1, 'You skid into the ice wall — crampons would bite');
  }
  afterTurn(null);
}

export function takeStance(stance, foe = adjacentFoe()) {
  if (s.phase !== 'play' || !foe) { if (!foe) log('No foe beside you — stances answer an adjacent intent.'); return; }
  const result = resolveStance(stance, foe, s.player, s.rng);
  foe.hp -= result.foeDamage;
  log(result.text);
  if (result.playerDamage) hurt(result.playerDamage, `The ${foe.name} hits you`);
  if (foe.hp <= 0 && foe.alive) {
    foe.alive = false; s.kills++;
    log(`The ${foe.name} falls. The pass is quieter.`);
    if (foe.kind === 'beast') triggerReturn();
  }
  afterTurn(foe);
}

function afterTurn(resolvedFoe) {
  if (s.phase !== 'play') { draw(); return; }
  s.turn++;
  for (const foe of s.foes) {
    if (!foe.alive) continue;
    if (foe.exposed > 0) foe.exposed--;
    const adjacent = Math.abs(foe.x - s.player.x) + Math.abs(foe.y - s.player.y) === 1;
    if (adjacent && foe !== resolvedFoe) {
      if (foe.intent === 'strike') hurt(foe.dmg, `The ${foe.name} STRIKES`);
      if (foe.intent === 'lunge') hurt(foe.dmg + 1, `The ${foe.name} LUNGES — Brace would have countered`);
      if (foe.intent === 'guard') log(`The ${foe.name} guards, watching for your mistake.`);
    } else if (!adjacent) foeStep(foe, s.player, s.pass, s.rng);
    nextIntent(foe, s.rng);
  }
  s.region = regionAt(s.player.x, s.player.y);
  computeVisible();
  draw();
}

function takeGear() {
  const gear = s.pass.gearSpots.find(g => !g.taken && g.x === s.player.x && g.y === s.player.y);
  if (!gear) { log('No gear underfoot.'); return; }
  if (s.player.gear.length >= 3) {
    const dropped = s.player.gear.shift();
    s.pass.gearSpots.push({ kind: dropped, x: s.player.x, y: s.player.y, taken: false });
    log(`You leave the ${GEAR[dropped].name} and take the ${GEAR[gear.kind].name}. Choices, choices.`);
  } else log(`Taken: ${GEAR[gear.kind].name} — gates ${GEAR[gear.kind].gates}.`);
  gear.taken = true; s.player.gear.push(gear.kind); s.pendingGear = null;
  afterTurn(null);
}
function throwStone() {
  const targets = s.foes.filter(f => f.alive && s.visible.has(f.x + ',' + f.y))
    .sort((a, b) => (Math.abs(a.x - s.player.x) + Math.abs(a.y - s.player.y)) - (Math.abs(b.x - s.player.x) + Math.abs(b.y - s.player.y)));
  if (!s.player.stones) { log('No stones left.'); return; }
  if (!targets.length) { log('No foe in sight to stone.'); return; }
  const foe = targets[0]; s.player.stones--; foe.hp -= 2;
  log(`Your stone cracks the ${foe.name} for 2 (${Math.max(0, foe.hp)} HP left).`);
  if (foe.hp <= 0) { foe.alive = false; s.kills++; log(`The ${foe.name} falls to a thrown stone.`); if (foe.kind === 'beast') triggerReturn(); }
  afterTurn(foe);
}

function draw() { drawGame(ctx, s); }

const MOVES = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0], k: [0, -1], j: [0, 1], h: [-1, 0], l: [1, 0],
  y: [-1, -1], u: [1, -1], b: [-1, 1], n: [1, 1],
};
addEventListener('keydown', (e) => {
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (s.phase === 'title' && (key === 'Enter' || key === ' ')) { s.phase = 'play'; draw(); return; }
  if (s.phase === 'help' && (key === '?' || key === 'Enter' || key === 'Escape')) { s.phase = 'play'; draw(); return; }
  if (s.phase === 'over') {
    if (key === 'Enter') { newRun('seed-' + Math.floor(Math.random() * 1e9), 'play'); draw(); }
    if (key === 'r') { newRun(s.pass.seed, 'play'); draw(); }
    return;
  }
  if (s.phase !== 'play') return;
  if (key === '?') { s.phase = 'help'; draw(); return; }
  if (key === '1') return takeStance('strike');
  if (key === '2') return takeStance('brace');
  if (key === '3') return takeStance('feint');
  if (key === 'g') return takeGear();
  if (key === 't') return throwStone();
  if (key === 'f') {
    if (!s.player.rations) { log('No rations.'); draw(); return; }
    s.player.rations--; s.player.hp = Math.min(s.player.maxHp, s.player.hp + 5);
    log('You eat. +5 HP. The mountain waits.'); return afterTurn(null);
  }
  if (key === '.') { log('You wait, reading the wind.'); return afterTurn(null); }
  const move = MOVES[key] || MOVES[e.key];
  if (move) { e.preventDefault(); tryMove(move[0], move[1]); }
});
canvas.addEventListener('click', (e) => {
  const rect = canvas.getBoundingClientRect();
  const x = (e.clientX - rect.left) * VIEW.w / rect.width;
  const y = (e.clientY - rect.top) * VIEW.h / rect.height;
  if (s.phase === 'title') { s.phase = 'play'; draw(); return; }
  const zone = (s.uiZones || []).find(z => x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h);
  if (zone) return takeStance(zone.stance);
  const tx = Math.floor((x - VIEW.mapX) / VIEW.cellW), ty = Math.floor((y - VIEW.mapY) / VIEW.cellH);
  const dx = Math.sign(tx - s.player.x), dy = Math.sign(ty - s.player.y);
  if ((dx || dy) && Math.abs(tx - s.player.x) <= 1 && Math.abs(ty - s.player.y) <= 1) tryMove(dx, dy);
});

// Deterministic screenshot staging through the game's own state and renderer.
function stageShot(kind) {
  newRun(params.get('seed') || 'mountain-7', 'play');
  const revealAll = () => { for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) s.explored.add(x + ',' + y); };
  const place = (region, dx = 0, dy = 0) => {
    const c = s.pass.centers[region - 1];
    s.player.x = c.x + dx; s.player.y = c.y + dy; s.region = region;
    s.regionsSeen = new Set(Array.from({ length: region }, (_, i) => i + 1));
  };
  if (kind === 'cover') {
    revealAll(); place(5); s.clueKnown = true; s.turn = 64;
    s.player.gear = ['cloak', 'axe', 'lantern']; s.player.hp = 14;
    const wolf = s.foes.find(f => f.kind === 'bandit') || s.foes[0];
    wolf.x = s.player.x + 1; wolf.y = s.player.y; wolf.intent = 'lunge'; wolf.hp = 5;
    log('The Toll Bandit winds up a LUNGE — Brace (2) counters it, Strike (1) trades blows.');
    computeVisible();
  } else if (kind === 'map') {
    revealAll(); place(3); s.clueKnown = true; s.turn = 31;
    s.player.gear = ['cloak', 'lantern']; s.player.hp = 17;
    log(s.pass.clueText);
    computeVisible();
  } else if (kind === 'return') {
    revealAll(); s.clueKnown = true; s.turn = 148;
    s.player.gear = ['cloak', 'crampons', 'axe']; s.player.hp = 9;
    triggerReturn(); place(6);
    const prowler = s.foes[s.foes.length - 3]; prowler.x = s.player.x + 1; prowler.y = s.player.y; prowler.intent = 'strike';
    log('Avalanche (A) seals the old road. The scree shortcut (/) is new — and so are the beasts.');
    computeVisible();
  } else if (kind === 'end') {
    revealAll(); s.clueKnown = true; s.turn = 171; s.kills = 6;
    s.player.gear = ['cloak', 'axe', 'lantern']; s.player.hp = 7;
    s.objectiveDone = true; place(1); s.regionsSeen = new Set([1,2,3,4,5,6,7,8,9]);
    endRun(true, 'You limp down to the trailhead as the storm seals the pass behind you.');
    computeVisible();
  }
  draw();
}

const shot = params.get('shot');
if (shot) stageShot(shot);
else { newRun(params.get('seed') || 'mountain-' + Math.floor(Math.random() * 1e6), 'title'); draw(); }
window.mountain = { get state() { return s; }, newRun, tryMove, takeStance };
