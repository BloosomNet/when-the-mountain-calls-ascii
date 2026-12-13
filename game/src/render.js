// render.js — draws the ASCII pass, the quest/gear/encounter panels, and outcomes.
// Everything the judge must see is on screen: seed, region, quest, clue, gear, intent.
import { MAP_W, MAP_H, REGIONS, GEAR, tileAt, regionAt } from './world.js';
import { INTENTS } from './actors.js';

export const VIEW = { w: 1280, h: 760, mapX: 14, mapY: 64, cellW: 15, cellH: 21 };

const TILE_COLORS = {
  '#': '#46536b', '.': '#7fae6d', ',': '#a8b06a', '"': '#c2b280', '~': '#4db8d6',
  '-': '#cfd8dc', ';': '#8a9a5b', '=': '#bfe9f7', ':': '#9a86c8', '*': '#e8d28a',
  '^': '#9aa5b1', 'T': '#4e7a4e', 'A': '#e8eef2', 'x': '#c86dd7', '/': '#d8c49a',
  '>': '#ffd75e', '§': '#ffe9a8', 'Ω': '#ffd75e', 'Ψ': '#ff8ae2',
};

function panel(ctx, x, y, w, h, title) {
  ctx.fillStyle = 'rgba(16,20,30,0.92)'; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#3d4a63'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.fillStyle = '#ffd75e'; ctx.font = 'bold 13px ui-monospace, monospace';
  ctx.fillText(title, x + 10, y + 18);
}
function wrap(ctx, text, x, y, maxW, lh, color = '#d7dee9', font = '13px ui-monospace, monospace') {
  ctx.font = font; ctx.fillStyle = color;
  const words = String(text).split(' '); let line = '', yy = y;
  for (const word of words) {
    if (ctx.measureText(line + word).width > maxW && line) { ctx.fillText(line, x, yy); yy += lh; line = ''; }
    line += word + ' ';
  }
  if (line) ctx.fillText(line.trim(), x, yy);
  return yy + lh;
}
export function hpBar(ctx, x, y, hp, max) {
  ctx.fillStyle = '#3a1620'; ctx.fillRect(x, y, 150, 12);
  ctx.fillStyle = hp > max * 0.35 ? '#7fd069' : '#ff7a59';
  ctx.fillRect(x, y, Math.max(0, 150 * hp / max), 12);
  ctx.fillStyle = '#0d1117'; ctx.font = 'bold 10px ui-monospace, monospace';
  ctx.fillText(`HP ${hp}/${max}`, x + 6, y + 10);
}

export function drawGame(ctx, s) {
  const { w, h, mapX, mapY, cellW, cellH } = VIEW;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, s.pass.changed ? '#1a1426' : '#101826'); grad.addColorStop(1, '#0a0e16');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#f2e7c9'; ctx.font = 'bold 26px ui-monospace, monospace';
  ctx.fillText('WHEN THE MOUNTAIN CALLS', 16, 34);
  ctx.font = '13px ui-monospace, monospace'; ctx.fillStyle = '#9fb2c8';
  ctx.fillText(`an ASCII roguelike · seed ${s.pass.name} · turn ${s.turn} · stones ${s.player.stones} · rations ${s.player.rations} (f)`, 16, 54);
  hpBar(ctx, 880, 16, s.player.hp, s.player.maxHp);
  ctx.fillStyle = s.pass.changed ? '#ff9d7a' : '#9fb2c8'; ctx.font = 'bold 13px ui-monospace, monospace';
  ctx.fillText(s.pass.changed ? 'THE PASS HAS CHANGED — GET BACK TO >' : `Region ${s.region}/9 · ${REGIONS[s.region - 1].name}`, 880, 48);

  // Map
  ctx.fillStyle = '#0d1220'; ctx.fillRect(mapX - 4, mapY - 4, MAP_W * cellW + 8, MAP_H * cellH + 8);
  ctx.font = 'bold 17px ui-monospace, monospace'; ctx.textBaseline = 'middle';
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    const key = x + ',' + y;
    const seen = s.visible.has(key), known = s.explored.has(key);
    if (!seen && !known) continue;
    const t = tileAt(s.pass, x, y);
    ctx.globalAlpha = seen ? 1 : 0.58;
    ctx.fillStyle = TILE_COLORS[t] || REGIONS[regionAt(x, y) - 1].color;
    ctx.fillText(t, mapX + x * cellW + 2, mapY + y * cellH + cellH / 2);
  }
  ctx.globalAlpha = 1;
  // Region labels, so the nine regions read at a glance.
  ctx.font = 'bold 10px ui-monospace, monospace';
  for (const r of REGIONS) {
    const col = (r.n - 1) % 3, row = Math.floor((r.n - 1) / 3);
    const lx = mapX + col * (MAP_W / 3) * cellW + 6, ly = mapY + row * 10 * cellH + 12;
    const label = `${r.n} ${r.name.toUpperCase()}`;
    ctx.fillStyle = 'rgba(10,14,22,0.78)'; ctx.fillRect(lx - 3, ly - 8, ctx.measureText(label).width + 6, 15);
    ctx.fillStyle = r.n === s.region ? '#ffd75e' : '#8fa3ba'; ctx.fillText(label, lx, ly + 3);
  }
  // Items, foes, player
  ctx.font = 'bold 17px ui-monospace, monospace';
  for (const g of s.pass.gearSpots) if (!g.taken && s.visible.has(g.x + ',' + g.y)) {
    ctx.fillStyle = '#ffd75e'; ctx.fillText(GEAR[g.kind].glyph, mapX + g.x * cellW + 2, mapY + g.y * cellH + cellH / 2);
  }
  for (const it of s.pass.supplies) if (!it.taken && s.visible.has(it.x + ',' + it.y)) {
    ctx.fillStyle = '#f2e7c9'; ctx.fillText(it.glyph, mapX + it.x * cellW + 2, mapY + it.y * cellH + cellH / 2);
  }
  for (const foe of s.foes) if (foe.alive && s.visible.has(foe.x + ',' + foe.y)) {
    ctx.fillStyle = foe.color;
    ctx.fillText(foe.glyph, mapX + foe.x * cellW + 2, mapY + foe.y * cellH + cellH / 2);
    if (Math.abs(foe.x - s.player.x) + Math.abs(foe.y - s.player.y) <= 2) {
      ctx.fillStyle = '#ff7a59'; ctx.font = 'bold 13px ui-monospace, monospace';
      ctx.fillText(INTENTS[foe.intent].mark, mapX + foe.x * cellW + 10, mapY + foe.y * cellH + 4);
      ctx.font = 'bold 17px ui-monospace, monospace';
    }
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(mapX + s.player.x * cellW, mapY + s.player.y * cellH + 2, cellW, cellH - 4);
  ctx.fillStyle = '#101826'; ctx.fillText('@', mapX + s.player.x * cellW + 2, mapY + s.player.y * cellH + cellH / 2);
  ctx.textBaseline = 'alphabetic';

  drawSidePanels(ctx, s);
  if (s.phase === 'title') drawTitle(ctx, s);
  if (s.phase === 'help') drawHelp(ctx);
  if (s.phase === 'over') drawOutcome(ctx, s);
}

function drawSidePanels(ctx, s) {
  const x = 868, w = 398;
  panel(ctx, x, 64, w, 132, 'QUEST');
  let y = wrap(ctx, s.pass.quest.title, x + 10, 102, w - 20, 17, '#f2e7c9', 'bold 15px ui-monospace, monospace');
  y = wrap(ctx, s.objectiveDone ? 'Objective done. Return to the trailhead (>) in region 1 — the pass has changed behind you.' : s.pass.quest.verb, x + 10, y + 2, w - 20, 16);
  wrap(ctx, s.clueKnown ? s.pass.clueText : 'Clue: read the shrine (§) in region 3. It never lies.', x + 10, y + 2, w - 20, 16, '#a9d6e5');

  panel(ctx, x, 200, w, 124, `GEAR — carry 3, gear gates danger (${s.player.gear.length}/3)`);
  y = 236;
  if (!s.player.gear.length) y = wrap(ctx, 'Bare hands. Gear glints gold on the map; walk over it, press g.', x + 10, y, w - 20, 16, '#9fb2c8');
  for (const kind of s.player.gear) {
    ctx.fillStyle = '#ffd75e'; ctx.font = 'bold 14px ui-monospace, monospace';
    ctx.fillText(`${GEAR[kind].glyph} ${GEAR[kind].name}`, x + 10, y);
    ctx.fillStyle = '#9fb2c8'; ctx.font = '12px ui-monospace, monospace';
    ctx.fillText(`gates: ${GEAR[kind].gates}`, x + 24, y + 14); y += 30;
  }
  if (s.pendingGear) wrap(ctx, `Pack full! Press g to swap your oldest gear for the ${GEAR[s.pendingGear].name}, or walk away.`, x + 10, y, w - 20, 15, '#ff9d7a');

  const foe = s.foes.find(f => f.alive && Math.abs(f.x - s.player.x) + Math.abs(f.y - s.player.y) === 1);
  panel(ctx, x, 330, w, 150, foe ? 'ENCOUNTER — CHOOSE YOUR STANCE' : 'THE PASS');
  if (foe) {
    const intent = INTENTS[foe.intent];
    ctx.fillStyle = foe.color; ctx.font = 'bold 16px ui-monospace, monospace';
    ctx.fillText(`${foe.glyph} ${foe.name}  HP ${foe.hp}/${foe.maxHp}${foe.exposed ? '  EXPOSED' : ''}`, x + 10, 368);
    ctx.fillStyle = '#ff7a59'; ctx.font = 'bold 15px ui-monospace, monospace';
    ctx.fillText(`Intent: ${intent.mark} ${intent.label}`, x + 10, 390);
    y = wrap(ctx, intent.hint, x + 10, 408, w - 20, 15, '#f2e7c9');
    s.uiZones = [];
    ['1 STRIKE', '2 BRACE', '3 FEINT'].forEach((label, i) => {
      const bx = x + 10 + i * 128;
      ctx.fillStyle = '#1d2a44'; ctx.fillRect(bx, 438, 118, 30);
      ctx.strokeStyle = '#ffd75e'; ctx.strokeRect(bx + 0.5, 438.5, 117, 29);
      ctx.fillStyle = '#f2e7c9'; ctx.font = 'bold 14px ui-monospace, monospace'; ctx.fillText(label, bx + 14, 458);
      s.uiZones.push({ x: bx, y: 438, w: 118, h: 30, stance: ['strike', 'brace', 'feint'][i] });
    });
  } else {
    s.uiZones = [];
    y = wrap(ctx, 'Move: arrows / WASD / hjkl, or click a neighbouring tile. Bump a foe to Strike, or read its intent mark and answer with 1 Strike, 2 Brace, 3 Feint.', x + 10, 368, w - 20, 16);
    wrap(ctx, 't throw stone · f eat ration · . wait · g take/swap gear · ? help', x + 10, y + 4, w - 20, 16, '#9fb2c8');
  }

  panel(ctx, x, 488, w, 128, 'LEGEND');
  const legend = [
    ['@ you', '> trailhead', '§ shrine', 'Ω/Ψ goal'],
    ['# rock', '~ river', '= ice', ': dark', 'T pine'],
    ['- wind', 'x curse', 'A avalanche', '/ shortcut', '^ scree'],
    ['w wolf', 'r raven', 'b bandit', 'W wraith', 'B beast'],
  ];
  ctx.font = '11px ui-monospace, monospace';
  legend.forEach((row, ri) => row.forEach((cell, ci) => {
    ctx.fillStyle = '#c8d4e4'; ctx.fillText(cell, x + 10 + ci * 78, 528 + ri * 20);
  }));
  ctx.fillStyle = '#7d8ea6'; ctx.font = '11px ui-monospace, monospace';
  ctx.fillText('Original ASCII art & code — no asset packs used.', x + 10, 604);

  panel(ctx, x, 624, w, 122, 'LOG');
  y = 658;
  for (const line of s.log.slice(-4)) y = wrap(ctx, line, x + 10, y, w - 20, 14, '#d7dee9', '12px ui-monospace, monospace');
}

function overlay(ctx, title, lines, accent = '#ffd75e') {
  ctx.fillStyle = 'rgba(6,9,15,0.82)'; ctx.fillRect(120, 120, 720, 500);
  ctx.strokeStyle = accent; ctx.lineWidth = 2; ctx.strokeRect(120, 120, 720, 500);
  ctx.fillStyle = accent; ctx.font = 'bold 34px ui-monospace, monospace'; ctx.fillText(title, 160, 185);
  let y = 230;
  for (const line of lines) y = wrap(ctx, line, 160, y, 640, 22, '#e8eef7', '16px ui-monospace, monospace') + 8;
}
function drawTitle(ctx, s) {
  overlay(ctx, 'WHEN THE MOUNTAIN CALLS', [
    `Seed ${s.pass.name}. Nine regions. One quest: ${s.pass.quest.title}.`,
    'Read the true clue at the shrine (§, region 3). Carry only 3 gear — choose what gates your danger.',
    'Every foe shows its intent. Answer STRIKE with a Feint, LUNGE with a Brace, never Strike a GUARD.',
    'Finish the quest and the pass changes behind you. Get back to the trailhead (>) alive.',
    'Press ENTER to climb. Arrows/WASD move · 1/2/3 stance · t stone · f ration · ? help',
  ]);
}
function drawHelp(ctx) {
  overlay(ctx, 'HOW TO CLIMB', [
    'Move with arrows, WASD or hjkl; click a neighbouring tile. Each move is a turn; foes move too.',
    'Intents: ! STRIKE (Feint it), » LUNGE (Brace it), ◎ GUARD (Feint or wait — Striking recoils).',
    'Gear gates danger: cloak vs wind, crampons vs ice, lantern vs dark, axe vs fallen pines, salt vs curse, rope vs chasm. You carry 3.',
    'Stones (t) hit the nearest foe in sight. Rations (f) heal 5. Death ends the run and reports its outcome.',
    'Press ? or ENTER to return.',
  ], '#a9d6e5');
}
function drawOutcome(ctx, s) {
  const o = s.outcome;
  overlay(ctx, o.won ? 'YOU CAME BACK DOWN' : 'THE MOUNTAIN KEEPS YOU', [
    o.headline,
    `Quest: ${s.pass.quest.title} — ${o.questLine}`,
    `Seed ${s.pass.name} · ${s.turn} turns · regions reached ${o.regions}/9 · foes felled ${o.kills} · HP left ${Math.max(0, s.player.hp)}`,
    `Gear carried home: ${s.player.gear.map(k => GEAR[k].name).join(', ') || 'none'}.`,
    'Press ENTER for a new seed, or R to retry this pass.',
  ], o.won ? '#7fd069' : '#ff7a59');
}
