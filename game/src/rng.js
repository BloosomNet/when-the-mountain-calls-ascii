// rng.js — deterministic seeded random numbers: one seed, one mountain pass.
export function hashSeed(text) {
  let h = 2166136261;
  for (const ch of String(text)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function makeRng(seed) {
  let s = hashSeed(seed) || 1;
  const next = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  return {
    next,
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    chance: (p) => next() < p,
    shuffle: (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; },
  };
}
export function seedName(seed) {
  const a = ['ASH', 'BELL', 'COLD', 'EMBER', 'FROST', 'GALE', 'HAIL', 'IRON', 'LARCH', 'MIST', 'PINE', 'RIME', 'SLATE', 'THAW', 'WOLF'];
  const b = ['PASS', 'GATE', 'STAIR', 'SHOULDER', 'CROWN', 'THROAT', 'LEDGE', 'SADDLE'];
  const r = makeRng('name:' + seed);
  return `${r.pick(a)}-${r.pick(b)} ${100 + (hashSeed(seed) % 900)}`;
}
