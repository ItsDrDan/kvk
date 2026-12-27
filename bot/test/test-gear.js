// Run: node test/test-gear.js   (no network; add SHOW=1 to print sample answers)
import { COMMANDS } from '../src/index.js';
import { amount, crossing, handleGear, infSatin, plan } from '../src/gear.js';

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'ok: ' : 'FAIL: ') + m); };
const BEFORE = Date.UTC(2026, 11, 28), AFTER = Date.UTC(2027, 0, 10);
const ask = (o, now) => handleGear({ data: { name: 'gear', options: Object.keys(o).map((k) => ({ name: k, value: o[k] })) } }, now || AFTER).data;

// The table in the shared PDF "Star vs Infusion All Tiers 2026-12-27", from Mythic T1 to Red T4.
const PDF = [10, 11, 12, 13, 15, 17, 18, 22, 26, 29, 33, 39, 41, 44, 46, 54, 57, 60, 60, 62, 63, 64, 65, 65, 66, 67, 68, 69, 70, 70, 71, 71];
ok(PDF.every((l, k) => crossing(k + 4) === l), 'every star gets the same Infusion level as the shared PDF');
ok([1, 50, 60, 61, 70, 71, 79, 80].map(infSatin).join() === '1,50,60,67.5,135,155,315,350', 'Infusion costs match the table at each jump');

ok(['600k', '600,000', '600.000', '600 000', '0.6m', '600K'].every((t) => amount(t) === 600000) && amount('1.2m') === 1200000 && amount('7000') === 7000 && amount('1.250.000') === 1250000, 'reads amounts typed in several ways');
ok(['', 'lots', '-5', '5kk', '1e9', '99999m'].every((t) => amount(t) === null), 'refuses amounts it cannot read');

let r = plan(8, 0, [600, 7000, 1300]);
const lv = r.pieces.map((q) => q.l).sort((a, b) => a - b).join();
ok(lv === '13,13,13,13,14,14' || lv === '13,13,13,14,14,14', 'spends 600K Satin on Mythic T2 as Infusion: ' + lv);
const lsum = r.pieces.reduce((t, q) => t + q.l, 0), score = r.pieces.reduce((t, q) => t + { 13: 20.3, 14: 22.4 }[q.l], 0);
ok(Math.abs(r.gain - 77.18 * 0.015 * lsum / 6) < 0.01 && Math.abs(r.kvk - score * 36000) < 1, 'gain and KvK points add up: ' + r.gain.toFixed(2) + '%, ' + Math.round(r.kvk));
let good = true;
for (let i = 0; i < 36; i++) for (const inf of [0, 14, 49, 50, 63, 80]) for (const h of [[0, 0, 0], [90, 5000, 900], [3000, 20000, 9000], [50000, 600000, 90000]]) {
  const x = plan(i, inf, h);
  if (x.left.some((v) => v < -1e-6) || x.pieces.some((q) => q.l > 80 || q.i > 37 || (inf <= 50 && q.l > 50)) || !Number.isFinite(x.kvk + x.gain)) good = false;
}
ok(good, 'never overspends, never passes the Infusion cap, never runs off the table');

r = ask({ tier: 2, stars: 0 }, BEFORE);
ok(r.flags === 64 && /Infuse to 15 first/.test(r.content) && /120,000 Satin, 1,200 Threads, 240 Vision/.test(r.content) && /should open here around/.test(r.content), 'Mythic T2: infuse to 15, private answer, says Infusion is not open yet');
ok(!/should open/.test(ask({ tier: 2, stars: 0 }).content), 'the opening note goes away after the date');
ok(/Buy the next star now:\*\* Mythic T2 1 star/.test(ask({ tier: 2, stars: 0, infusion: 15 }).content), 'at 15 it says to buy the star');
ok(/Infuse to 50 \(the cap\) first/.test(ask({ tier: 6, stars: 0 }).content) && /at the Infusion cap \(50\)/.test(ask({ tier: 6, stars: 0, infusion: 50 }).content), 'Red T2: go to the cap, then star or save');
ok(/Buy the next star now:\*\* Red T5 0 stars/.test(ask({ tier: 8, stars: 3, infusion: 80 }).content), 'top of the list still answers');
ok(/fill in all three/.test(ask({ tier: 2, stars: 0, satin: '600k' }).content) && /could not read the satin/.test(ask({ tier: 2, stars: 0, satin: 'lots' }).content), 'asks for missing or unreadable materials');
ok(/Not enough/.test(ask({ tier: 6, stars: 0, satin: '0', threads: '0', vision: '0' }).content), 'says when nothing is affordable');
ok(/Set bonus: 9% → 10%/.test(ask({ tier: 2, stars: 3, infusion: 22, satin: '600k', threads: '6000', vision: '1200' }).content), 'shows the set bonus when all six reach the next tier');
ok(ask({ tier: 0, stars: 0, public: true }).flags === 0, 'public shows it to the channel');
let long = 0, odd = '';
for (let t = 0; t < 9; t++) for (let s = 0; s < 4; s++) for (const inf of [0, 30, 50, 72]) {
  const c = ask({ tier: t, stars: s, infusion: inf, satin: '3m', threads: '31111', vision: '6111' }, BEFORE).content;
  long = Math.max(long, c.length); if (/NaN|undefined|null|Infinity|%%/.test(c)) odd = c;
}
ok(!odd && long < 1500, 'no odd text; longest answer is ' + long + ' characters ' + odd);
const c = COMMANDS.find((x) => x.name === 'gear'); let seen = false, order = true;
c.options.forEach((o) => { if (!o.required) seen = true; else if (seen) order = false; });
ok(order && c.options.every((o) => o.description.length <= 100) && c.description.length <= 100 && c.options[0].choices.length === 9, 'command fits Discord\'s limits');

if (process.env.SHOW) [[{ tier: 2, stars: 0, satin: '600k', threads: '7k', vision: '1300' }, BEFORE], [{ tier: 6, stars: 0, satin: '769011', threads: '6674', vision: '2127' }, BEFORE], [{ tier: 4, stars: 0, infusion: 41 }]].forEach((a) => console.log('\n' + ask(...a).content));
console.log(fails ? '\n' + fails + ' FAILED' : '\nAll passed'); process.exit(fails ? 1 : 0);
