// actors.js — enemies with readable intents, and the stance triangle that makes
// an ordinary encounter a tactical choice: Strike, Brace, or Feint.
import { tileAt, regionAt } from './world.js';

export const ENEMY_KINDS = {
  wolf:   { glyph: 'w', name: 'Pass Wolf',   hp: 5, dmg: 2, color: '#d9a05b', habits: ['strike', 'lunge', 'strike'] },
  raven:  { glyph: 'r', name: 'Sleet Raven', hp: 3, dmg: 1, color: '#9db4d0', habits: ['lunge', 'guard', 'lunge'] },
  bandit: { glyph: 'b', name: 'Toll Bandit', hp: 7, dmg: 2, color: '#c96f6f', habits: ['guard', 'strike', 'strike'] },
  wraith: { glyph: 'W', name: 'Ice Wraith',  hp: 6, dmg: 3, color: '#a9d6e5', habits: ['strike', 'guard', 'lunge'] },
  beast:  { glyph: 'B', name: 'Hollow Beast', hp: 14, dmg: 3, color: '#ff7a59', habits: ['lunge', 'strike', 'guard'] },
};

export const INTENTS = {
  strike: { mark: '!', label: 'STRIKE', hint: 'Feint dodges it and leaves it exposed; Brace halves it.' },
  lunge:  { mark: '»', label: 'LUNGE',  hint: 'Brace counters a lunge hard; trading Strikes hurts.' },
  guard:  { mark: '◎', label: 'GUARD',  hint: 'Striking a guard recoils on you; Feint or wait it out.' },
};

export function spawnEnemies(pass, rng) {
  const plan = [
    ['wolf', 2], ['raven', 3], ['wolf', 4], ['bandit', 5], ['raven', 5],
    ['bandit', 6], ['wraith', 7], ['wolf', 7], ['wraith', 8], ['bandit', 8],
  ];
  const foes = plan.map(([kind, region], i) => {
    const c = pass.centers[region - 1];
    let x = c.x, y = c.y;
    for (let t = 0; t < 120; t++) {
      const px = c.x + rng.int(-7, 7), py = c.y + rng.int(-4, 4);
      if (tileAt(pass, px, py) !== '#' && regionAt(px, py) === region) { x = px; y = py; break; }
    }
    const base = ENEMY_KINDS[kind];
    return { id: i, kind, ...base, x, y, maxHp: base.hp, intent: base.habits[0], exposed: 0, alive: true };
  });
  if (pass.questKind === 'beast') {
    const base = ENEMY_KINDS.beast;
    foes.push({ id: 99, kind: 'beast', ...base, x: pass.objective.x, y: pass.objective.y, maxHp: base.hp, intent: 'lunge', exposed: 0, alive: true });
  }
  return foes;
}

export function nextIntent(foe, rng) {
  foe.intent = rng.chance(0.7)
    ? foe.habits[(foe.habits.indexOf(foe.intent) + 1) % foe.habits.length]
    : rng.pick(foe.habits);
  return foe.intent;
}

// Resolve one player stance against one adjacent foe. Returns a readable outcome;
// this triangle is the heart of every ordinary encounter.
export function resolveStance(stance, foe, player, rng) {
  const axeBonus = player.gear.includes('axe') ? 1 : 0;
  const exposedBonus = foe.exposed > 0 ? 2 : 0;
  if (stance === 'strike') {
    if (foe.intent === 'guard') return { foeDamage: 0, playerDamage: 1, text: `${foe.name} was GUARDING — your strike recoils for 1. Feint next time.` };
    const dmg = 2 + axeBonus + exposedBonus + rng.int(0, 1);
    return { foeDamage: dmg, playerDamage: foe.intent === 'lunge' ? foe.dmg : 0,
      text: `You Strike the ${foe.name} for ${dmg}${foe.intent === 'lunge' ? `, but its LUNGE lands for ${foe.dmg}` : ''}.` };
  }
  if (stance === 'brace') {
    if (foe.intent === 'lunge') { const dmg = 3 + axeBonus + exposedBonus; return { foeDamage: dmg, playerDamage: 0, text: `You Brace — the ${foe.name}'s LUNGE breaks on your guard, counter for ${dmg}!` }; }
    if (foe.intent === 'strike') return { foeDamage: 1, playerDamage: Math.max(0, foe.dmg - 2), text: `You Brace through the ${foe.name}'s STRIKE and shove it for 1.` };
    return { foeDamage: 0, playerDamage: 0, text: `You Brace. The ${foe.name} only GUARDS. Nothing is spent but a turn.` };
  }
  // feint
  if (foe.intent === 'strike') { foe.exposed = 2; return { foeDamage: 0, playerDamage: 0, text: `You Feint — the ${foe.name}'s STRIKE cuts empty air. It is EXPOSED (+2 to your next hit).` }; }
  if (foe.intent === 'guard') { foe.exposed = 2; return { foeDamage: 1, playerDamage: 0, text: `You Feint past the ${foe.name}'s GUARD and nick it for 1. It is EXPOSED.` }; }
  return { foeDamage: 0, playerDamage: foe.dmg, text: `You Feint, but the ${foe.name} LUNGES through it for ${foe.dmg}. Brace lunges.` };
}

export function foeStep(foe, player, pass, rng) {
  const dx = Math.sign(player.x - foe.x), dy = Math.sign(player.y - foe.y);
  const dist = Math.abs(player.x - foe.x) + Math.abs(player.y - foe.y);
  if (dist > 7 || dist <= 1) return;
  const tries = rng.chance(0.5) ? [[dx, 0], [0, dy]] : [[0, dy], [dx, 0]];
  for (const [mx, my] of tries) {
    const nx = foe.x + mx, ny = foe.y + my;
    const t = tileAt(pass, nx, ny);
    if (t !== '#' && t !== 'A' && !(nx === player.x && ny === player.y)) { foe.x = nx; foe.y = ny; return; }
  }
}
