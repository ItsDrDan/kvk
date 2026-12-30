// Run: node test/test-gear.js   (governor gear math; no network)
import { crossing, gearAnswer, infSatin, plan } from '../src/gear.js';

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'ok: ' : 'FAIL: ') + m); };
const BEFORE = Date.UTC(2026, 11, 28), AFTER = Date.UTC(2027, 0, 10);
const ask = (t, s, i, have, now, open) => gearAnswer(t, s, i, have || null, now || AFTER, open).lines.join('\n');

// The table in the shared PDF "Star vs Infusion All Tiers 2026-12-27", from Mythic T1 to Red T4.
const PDF = [10, 11, 12, 13, 15, 17, 18, 22, 26, 29, 33, 39, 41, 44, 46, 54, 57, 60, 60, 62, 63, 64, 65, 65, 66, 67, 68, 69, 70, 70, 71, 71];
ok(PDF.every((l, k) => crossing(k + 4) === l), 'every star gets the same Infusion level as the shared PDF');
ok([1, 50, 60, 61, 70, 71, 79, 80].map(infSatin).join() === '1,50,60,67.5,135,155,315,350', 'Infusion costs match the table at each jump');
const r = plan(8, 0, [600, 7000, 1300]), sum = r.pieces.reduce((t, q) => t + q.l, 0), score = r.pieces.reduce((t, q) => t + { 13: 20.3, 14: 22.4 }[q.l], 0);
ok(r.pieces.every((q) => q.i === 8) && Math.abs(r.gain - 77.18 * 0.015 * sum / 6) < 0.01 && Math.abs(r.kvk - score * 36000) < 1, '600K Satin on Mythic T2: ' + r.gain.toFixed(2) + '%, ' + Math.round(r.kvk) + ' points');
let good = true;
for (let i = 0; i < 36; i++) for (const inf of [0, 14, 49, 50, 63, 80]) for (const h of [[0, 0, 0], [90, 5000, 900], [3000, 20000, 9000], [50000, 600000, 90000]]) {
  const x = plan(i, inf, h);
  if (x.left.some((v) => v < -1e-6) || x.pieces.some((q) => q.l > 80 || q.i > 37 || (inf <= 50 && q.l > 50)) || !Number.isFinite(x.kvk + x.gain)) good = false;
}
ok(good, 'never overspends, never passes the Infusion cap, never runs off the table');
ok(/Infuse to 15 first/.test(ask(2, 0, 0, null, BEFORE)) && /120,000 Satin, 1,200 Threads, 240 Vision/.test(ask(2, 0, 0)) && /should open here/.test(ask(2, 0, 0, null, BEFORE)) && !/should open/.test(ask(2, 0, 0)), 'Mythic T2: infuse to 15; the opening note goes away after the date');
ok(/Buy the next star now:\*\* Mythic T2 1 star/.test(ask(2, 0, 15)), 'at 15 it says to buy the star');
ok(/Infuse to 50 \(the cap\) first/.test(ask(6, 0, 0)) && /at the Infusion cap \(50\)/.test(ask(6, 0, 50)), 'Red T2: go to the cap, then star or save');
ok(/Buy the next star now:\*\* Red T5 0 stars/.test(ask(8, 3, 80)), 'top of the list still answers');
ok(/Not enough/.test(ask(6, 0, 0, [0, 0, 0])) && /Set bonus: 9% → 10%/.test(ask(2, 3, 22, [600000, 6000, 1200])), 'handles no materials, and shows the set bonus at a new tier');
// The Infusion level that is open.
{
  let fine = true; for (let i = 0; i < 36; i += 3) for (const inf of [0, 14, 50]) for (const open of [0, 50, 60, 70, 80]) { const x = plan(i, inf, [90000, 900000, 180000], open); if (x.pieces.some((q) => q.l > Math.max(inf, open) || q.l < inf) || x.left.some((v) => v < -1e-6)) fine = false; }
  ok(fine && plan(16, 50, [90000, 900000, 180000], 70).pieces.some((q) => q.l > 60), 'plans stop at the level that is open, and use it');
  ok(/Buy the next star:\*\* Mythic T2 1 star/.test(ask(2, 0, 0, null, AFTER, 0)) && !/Infuse|cap/.test(ask(2, 0, 0, null, AFTER, 0)) && !/Infusion/.test(ask(2, 0, 0, [600000, 7000, 1300], AFTER, 0).replace(/Infusion is not open.*|, Infusion 0/g, '')), 'not open: only stars');
  ok(/Infuse to 65 first/.test(ask(6, 3, 50, null, AFTER, 70)) && /at the Infusion cap \(50\)/.test(ask(6, 3, 50, null, AFTER, 50)) && /Infuse to 60 \(the cap\) first/.test(ask(6, 3, 50, null, AFTER, 60)), 'Red T2 at 50: the advice follows what is open');
  ok(/higher than the level you picked/.test(gearAnswer(4, 0, 63, null, AFTER, 60).error) && ask(4, 0, 63) === ask(4, 0, 63, null, AFTER, null) && !/should open here/.test(ask(2, 0, 0, null, BEFORE, 50)), 'numbers that do not fit are sent back; not sure works as before');
}
console.log(fails ? '\n' + fails + ' FAILED' : '\nAll passed'); process.exit(fails ? 1 : 0);
