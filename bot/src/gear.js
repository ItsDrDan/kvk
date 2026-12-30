/* Governor gear calculator (form and buttons are in calc.js): should a governor gear piece get its next star or its next Infusion level, and how far will the player's materials go?
   Rule: compare the Satin each one costs per +1% attack and defense, and take the cheaper.
   Infusion multiplies a piece's own stats, so a star is worth more on a well-infused piece.
   Nothing is stored. Costs, stats and scores were typed from kingshot.net (December 2026); T5 stops at 1 star and Infusion at 80.
   Not counted in the choice: set bonuses. Material Exchange trades are left out (they have weekly limits). */

// One row per star, from Mythic 0 stars: [Satin in thousands, Threads, Vision, attack and defense %, score in thousands].
const GEAR = [
  [22, 220, 40, 56.78, 55.25], [23, 230, 40, 59.33, 61.5], [25, 250, 45, 61.88, 67.75], [26, 260, 45, 64.43, 74],
  [28, 280, 45, 66.98, 80.25], [30, 300, 55, 69.53, 86.5], [32, 320, 55, 72.08, 92.75], [35, 340, 55, 74.63, 99],
  [38, 360, 55, 77.18, 105.25], [43, 430, 75, 79.73, 111.5], [45, 460, 80, 82.28, 117.75], [48, 500, 85, 84.83, 124],
  [60, 600, 120, 87.38, 133], [70, 700, 140, 89.93, 142], [80, 800, 160, 92.48, 151], [90, 900, 180, 95, 160],
  [108, 1080, 220, 97.5, 172], [114, 1140, 230, 100, 184], [121, 1210, 240, 102.5, 196], [128, 1280, 250, 105, 208],
  [154, 1540, 300, 107.5, 223], [163, 1630, 320, 110, 238], [173, 1730, 340, 112.5, 253], [183, 1830, 360, 115, 268],
  [220, 2200, 430, 117.5, 288], [233, 2330, 460, 120, 308], [247, 2470, 490, 122.5, 328], [262, 2620, 520, 125, 348],
  [288, 2880, 570, 127.75, 373], [302, 3020, 600, 130.5, 398], [317, 3170, 630, 133.25, 423], [333, 3330, 660, 136, 448],
  [366, 3660, 730, 138.75, 478], [384, 3840, 770, 141.5, 508], [403, 4030, 810, 144.25, 538], [423, 4230, 850, 147, 568],
  [465, 4650, 940, 150, 603], [479, 4790, 970, 153, 638],
];
const TIERS = ['Mythic', 'Mythic T1', 'Mythic T2', 'Mythic T3', 'Red', 'Red T1', 'Red T2', 'Red T3', 'Red T4', 'Red T5'];
export const PICK = TIERS.slice(0, 9);
const SET = [7, 8, 9, 10, 12, 14, 16.5, 19.5, 23, 26.5];   // set bonus % when all six pieces reach the tier
export const MAX_INF = 80;
const PER_LEVEL = 0.015, PIECES = 6, KVK = 36;   // KvK points per point of score (prep Day 5)
// Score in thousands at Infusion 0, 1, 2 … 80.
const INF_SCORE = [0, 1.1, 2.2, 3.5, 4.8, 6.2, 7.7, 9.2, 10.9, 12.6, 14.4, 16.3, 18.2, 20.3, 22.4, 24.6, 26.9, 29.2, 31.7, 34.2, 36.8, 39.5, 42.2, 45.1, 48, 51, 54.1, 57.2, 60.5, 63.8, 67.2, 70.7, 74.2, 77.9, 81.6, 85.4, 89.3, 93.2, 97.3, 101.4, 105.6, 109.9, 114.2, 118.7, 123.2, 127.8, 132.5, 137.2, 142.1, 147, 152, 157.1, 162.2, 167.5, 172.8, 178.2, 183.7, 189.2, 194.9, 200.6, 206.4, 212.8, 219.8, 227.4, 235.6, 244.4, 253.8, 263.8, 274.4, 285.6, 297.4, 310.8, 325.8, 342.4, 360.6, 380.4, 401.8, 424.8, 449.4, 475.6, 504.6];
const OPENS = Date.UTC(2027, 0, 4);   // Infusion in kingdom 174: an estimate from kingshot.net

// Satin in thousands for one Infusion level. Threads are 10 and Vision 2 per thousand Satin.
export const infSatin = (l) => (l <= 60 ? l : l <= 70 ? 60 + 7.5 * (l - 60) : l < 80 ? 135 + 20 * (l - 70) : l === 80 ? 350 : 385);
const infCost = (l) => { const s = infSatin(l); return [s, s * 10, s * 2]; };
// The first 50 levels open together, then ten at a time. When a player does not say what is open: one already past 50 has the block they are in.
const capFor = (inf) => Math.max(50, Math.ceil(inf / 10) * 10);

const perInf = (i, l) => infSatin(l + 1) / (PER_LEVEL * GEAR[i][3]);
const perStar = (i, l) => GEAR[i + 1][0] / ((GEAR[i + 1][3] - GEAR[i][3]) * (1 + PER_LEVEL * l));
const starWins = (i, l) => i + 1 < GEAR.length && perInf(i, l) >= perStar(i, l);

// First Infusion level (from "from") where the next star is the better buy; null when that is past level 80.
export function crossing(i, from) {
  for (let l = from || 0; l <= MAX_INF; l++) if (starWins(i, l)) return l;
  return null;
}

// Spends the materials on six matching pieces, best buy first. When the best buy is out of reach, takes the next one that fits.
export function plan(i, inf, have, open) {
  const cap = open == null ? capFor(inf) : Math.max(inf, open), left = have.slice(), p = Array.from({ length: PIECES }, () => ({ i, l: inf }));
  const fits = (c) => c.every((x, k) => x <= left[k] + 1e-6);
  for (;;) {
    const buys = [];
    p.forEach((q, n) => {
      if (q.l < cap) buys.push({ n, per: perInf(q.i, q.l), cost: infCost(q.l + 1), star: 0 });
      if (q.i + 1 < GEAR.length) buys.push({ n, per: perStar(q.i, q.l), cost: GEAR[q.i + 1].slice(0, 3), star: 1 });
    });
    buys.sort((a, b) => a.per - b.per || b.star - a.star || a.n - b.n);
    const b = buys.find((x) => fits(x.cost)); if (!b) break;
    b.cost.forEach((x, k) => { left[k] -= x; });
    if (b.star) p[b.n].i++; else p[b.n].l++;
  }
  const stat = (q) => GEAR[q.i][3] * (1 + PER_LEVEL * q.l), score = (q) => GEAR[q.i][4] + INF_SCORE[q.l], start = { i, l: inf };
  const sum = (f) => p.reduce((t, q) => t + f(q) - f(start), 0);
  return { pieces: p, left, gain: sum(stat) / PIECES, kvk: sum(score) * 1000 * KVK, tier: Math.floor(Math.min(...p.map((q) => q.i)) / 4) };
}

export const num = (x) => Math.round(x).toLocaleString('en-US');
const starName = (n) => n + (n === 1 ? ' star' : ' stars');
const label = (i) => TIERS[Math.floor(i / 4)] + ' ' + starName(i % 4);
const price = (c, times) => num(c[0] * 1000 * (times || 1)) + ' Satin, ' + num(c[1] * (times || 1)) + ' Threads, ' + num(c[2] * (times || 1)) + ' Vision';
const infTotal = (a, b) => { const t = [0, 0, 0]; for (let l = a + 1; l <= b; l++) infCost(l).forEach((x, k) => { t[k] += x; }); return t; };
export const million = (x) => (x >= 999500 ? (x / 1e6).toFixed(1) + ' million' : x >= 1000 ? num(Math.round(x / 1000) * 1000) : num(x));

// [{i, l}, …] → "5 pieces at Red 1 star, Infusion 14"
function groups(p) {
  const m = new Map();
  p.forEach((q) => { const k = label(q.i) + ', Infusion ' + q.l; m.set(k, (m.get(k) || 0) + 1); });
  return [...m].map(([k, n]) => '• ' + (n === PIECES ? 'All 6 pieces' : n + (n === 1 ? ' piece' : ' pieces')) + ': ' + k);
}

function advice(i, inf, open) {
  const cap = open == null ? capFor(inf) : open, at = crossing(i, inf), next = label(i + 1), star = GEAR[i + 1].slice(0, 3);
  if (at === inf) return ['✅ **Buy the next star now:** ' + next, '', '**Cost**', '• One piece: ' + price(star), '• All 6: ' + price(star, PIECES)];
  if (!cap) return ['✅ **Buy the next star:** ' + next, 'Infusion is not open in your kingdom yet, so a star is the only upgrade.', '', '**Cost**', '• One piece: ' + price(star), '• All 6: ' + price(star, PIECES)];
  if (inf >= cap) return ['✅ **You are at the Infusion cap (' + cap + ').** Buy ' + next + ', or save for the next Infusion levels. Those give more stats for your Satin.', '', '**Cost of the star**', '• One piece: ' + price(star), '• All 6: ' + price(star, PIECES)];
  const to = at === null ? cap : Math.min(at, cap), c = infTotal(inf, to);
  return ['✅ **Infuse to ' + to + (to < at || at === null ? ' (the cap)' : '') + ' first.** Then buy ' + next + '.', '',
    '**Infusion ' + inf + ' → ' + to + '**', '• One piece: ' + price(c), '• All 6: ' + price(c, PIECES), '**Then the star**', '• One piece: ' + price(star)];
}

// The /gear answer. have: [Satin, Threads, Vision] or null. open: the highest Infusion level open in the kingdom (0 = none), or null when the player is not sure.
export function gearAnswer(tier, stars, inf, have, now, open) {
  if (open != null && inf > open) return { error: 'Your Infusion level now is higher than the level you picked as open. Check both.' };
  const i = tier * 4 + stars, L = advice(i, inf, open);
  if (have) {
    const r = plan(i, inf, [have[0] / 1000, have[1], have[2]], open);
    L.push('', '🎒 **Best way to spend your materials** (6 matching pieces)');
    if (r.kvk <= 0) L.push('Not enough for the next upgrade yet. Keep saving.');
    else {
      L.push(...groups(r.pieces), '📈 About +' + r.gain.toFixed(1) + '% attack and defense per piece');
      if (r.tier > tier) L.push('✨ Set bonus: ' + SET[tier] + '% → ' + SET[r.tier] + '%');
      L.push('🏆 KvK: about ' + million(r.kvk) + ' points. Spend on **Day 5**.', 'Left over: ' + price(r.left));
    }
  }
  if ((now || Date.now()) < OPENS && !inf && !open) L.push('', 'ℹ️ Infusion should open here around <t:' + OPENS / 1000 + ':D> (estimate). It needs Town Center 22.');
  return { title: label(i) + ', Infusion ' + inf, lines: L };
}
