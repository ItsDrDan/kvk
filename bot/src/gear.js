/* /gear: should a governor gear piece get its next star or its next Infusion level, and how far will the player's materials go?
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
const PICK = TIERS.slice(0, 9);
const SET = [7, 8, 9, 10, 12, 14, 16.5, 19.5, 23, 26.5];   // set bonus % when all six pieces reach the tier
const MAX_INF = 80, PER_LEVEL = 0.015, PIECES = 6, KVK = 36;   // KvK points per point of score (prep Day 5)
// Score in thousands at Infusion 0, 1, 2 … 80.
const INF_SCORE = [0, 1.1, 2.2, 3.5, 4.8, 6.2, 7.7, 9.2, 10.9, 12.6, 14.4, 16.3, 18.2, 20.3, 22.4, 24.6, 26.9, 29.2, 31.7, 34.2, 36.8, 39.5, 42.2, 45.1, 48, 51, 54.1, 57.2, 60.5, 63.8, 67.2, 70.7, 74.2, 77.9, 81.6, 85.4, 89.3, 93.2, 97.3, 101.4, 105.6, 109.9, 114.2, 118.7, 123.2, 127.8, 132.5, 137.2, 142.1, 147, 152, 157.1, 162.2, 167.5, 172.8, 178.2, 183.7, 189.2, 194.9, 200.6, 206.4, 212.8, 219.8, 227.4, 235.6, 244.4, 253.8, 263.8, 274.4, 285.6, 297.4, 310.8, 325.8, 342.4, 360.6, 380.4, 401.8, 424.8, 449.4, 475.6, 504.6];
const OPENS = Date.UTC(2027, 0, 4);   // Infusion in kingdom 174: an estimate from kingshot.net

// Satin in thousands for one Infusion level. Threads are 10 and Vision 2 per thousand Satin.
export const infSatin = (l) => (l <= 60 ? l : l <= 70 ? 60 + 7.5 * (l - 60) : l < 80 ? 135 + 20 * (l - 70) : l === 80 ? 350 : 385);
const infCost = (l) => { const s = infSatin(l); return [s, s * 10, s * 2]; };
// The first 50 levels open together, then ten at a time. A player already past 50 has the block they are in.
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
export function plan(i, inf, have) {
  const cap = capFor(inf), left = have.slice(), p = Array.from({ length: PIECES }, () => ({ i, l: inf }));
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

// "600k", "1.2m", "600,000", "600.000" and "600 000" → a number; null when it is not one.
export function amount(t) {
  const s = String(t).trim().toLowerCase().replace(/[\s,_]/g, ''), m = /^(\d+(?:\.\d+)?)([km]?)$/.exec(/^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s);
  if (!m) return null;
  const n = Number(m[1]) * (m[2] === 'k' ? 1e3 : m[2] === 'm' ? 1e6 : 1);
  return n <= 1e9 ? Math.round(n) : null;
}

export const GEAR_COMMANDS = [{
  name: 'gear', description: 'Governor gear: buy the next star or the next Infusion level?',
  options: [
    { type: 4, name: 'tier', description: 'Your gear tier now', required: true, choices: PICK.map((n, v) => ({ name: n, value: v })) },
    { type: 4, name: 'stars', description: 'Stars on it now, 0 to 3', required: true, min_value: 0, max_value: 3 },
    { type: 4, name: 'infusion', description: 'Infusion level now (default: 0)', required: false, min_value: 0, max_value: MAX_INF },
    { type: 3, name: 'satin', description: 'Satin you have, for example 600k', required: false, max_length: 15 },
    { type: 3, name: 'threads', description: 'Gilded Threads you have, for example 7000', required: false, max_length: 15 },
    { type: 3, name: 'vision', description: 'Artisan\'s Vision you have, for example 1300', required: false, max_length: 15 },
    { type: 5, name: 'public', description: 'True shows the answer to everyone here (default: only you)', required: false }
  ]
}];

const num = (x) => Math.round(x).toLocaleString('en-US');
const starName = (n) => n + (n === 1 ? ' star' : ' stars');
const label = (i) => TIERS[Math.floor(i / 4)] + ' ' + starName(i % 4);
const price = (c, times) => num(c[0] * 1000 * (times || 1)) + ' Satin, ' + num(c[1] * (times || 1)) + ' Threads, ' + num(c[2] * (times || 1)) + ' Vision';
const infTotal = (a, b) => { const t = [0, 0, 0]; for (let l = a + 1; l <= b; l++) infCost(l).forEach((x, k) => { t[k] += x; }); return t; };
const million = (x) => (x >= 1e6 ? (x / 1e6).toFixed(1) + ' million' : num(Math.round(x / 1000) * 1000));

// [{i, l}, …] → "5 pieces at Red 1 star, Infusion 14"
function groups(p) {
  const m = new Map();
  p.forEach((q) => { const k = label(q.i) + ', Infusion ' + q.l; m.set(k, (m.get(k) || 0) + 1); });
  return [...m].map(([k, n]) => '• ' + (n === PIECES ? 'All 6 pieces' : n + (n === 1 ? ' piece' : ' pieces')) + ': ' + k);
}

function advice(i, inf) {
  const cap = capFor(inf), at = crossing(i, inf), next = label(i + 1), star = GEAR[i + 1].slice(0, 3);
  if (at === inf) return ['✅ **Buy the next star now:** ' + next, 'One piece: ' + price(star), 'All 6: ' + price(star, PIECES)];
  if (inf >= cap) return ['✅ **You are at the Infusion cap (' + cap + ').** Buy ' + next + ', or save for the next Infusion levels, which will be cheaper for the stats.', 'Star, one piece: ' + price(star)];
  const to = at === null ? cap : Math.min(at, cap), c = infTotal(inf, to);
  return ['✅ **Infuse to ' + to + (to < at || at === null ? ' (the cap)' : '') + ' first, then buy** ' + next,
    'Infusion ' + inf + ' → ' + to + ', one piece: ' + price(c), 'All 6: ' + price(c, PIECES), 'Then the star, one piece: ' + price(star)];
}

export function handleGear(it, now) {
  const o = {}; (it.data.options || []).forEach((x) => { o[x.name] = x.value; });
  const say = (lines, show) => ({ type: 4, data: { content: lines.join('\n').slice(0, 2000), flags: show ? 0 : 64, allowed_mentions: { parse: [] } } });
  const tier = Number(o.tier), stars = Number(o.stars), inf = Number(o.infusion || 0);
  if (!PICK[tier] || !(stars >= 0 && stars <= 3) || !(inf >= 0 && inf <= MAX_INF)) return say(['Pick a tier, 0 to 3 stars, and an Infusion level from 0 to ' + MAX_INF + '.']);
  const i = tier * 4 + stars, L = ['⚔️ **' + label(i) + ', Infusion ' + inf + '**'].concat(advice(i, inf));

  const names = ['satin', 'threads', 'vision'], given = names.filter((n) => o[n] != null);
  if (given.length) {
    const have = names.map((n) => (o[n] == null ? null : amount(o[n])));
    const bad = names.filter((n, k) => o[n] != null && have[k] === null);
    if (bad.length) return say(['I could not read the ' + bad.join(' and ') + ' amount. Type it like 600k, 1.2m or 7000.']);
    if (given.length < 3) L.push('', 'To see how far your materials go, fill in all three: satin, threads and vision.');
    else {
      const r = plan(i, inf, [have[0] / 1000, have[1], have[2]]);
      L.push('', '🎒 **With ' + num(have[0]) + ' Satin, ' + num(have[1]) + ' Threads, ' + num(have[2]) + ' Vision** (6 matching pieces)');
      if (r.kvk <= 0) L.push('Not enough for the next upgrade yet. Keep saving.');
      else {
        L.push(...groups(r.pieces), 'Gain: about +' + r.gain.toFixed(1) + '% attack and defense per piece');
        if (r.tier > tier) L.push('Set bonus: ' + SET[tier] + '% → ' + SET[r.tier] + '%');
        L.push('KvK: about ' + million(r.kvk) + ' points if you spend it on prep Day 5', 'Left over: ' + price(r.left));
      }
    }
  }
  L.push('', '-# ' + ((now || Date.now()) < OPENS && !inf ? 'Infusion should open here around ' + '<t:' + OPENS / 1000 + ':D>' + ' (estimate) and needs Town Center 22. ' : '') +
    'Fan-site numbers: check costs in the game before you spend.');
  return say(L, o.public === true);
}
