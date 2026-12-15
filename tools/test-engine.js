// Run: node tools/test-engine.js
const E = require('../engine.js');
let fails = 0;
function ok(c, m) { if (!c) { fails++; console.log('FAIL: ' + m); } else console.log('ok: ' + m); }

const S = E.defaultSettings();
const trn = S.positions[2];

// scoring
let p = E.planPoints(S, 4, { spd: 10, troops: 1000, troopTier: 10 });
ok(p.total === 10 * 1800 + 1000 * 60, 'day 4 total = speedups + troops');
ok(E.gainFor(S, 4, trn, { troops: 1000, troopTier: 10 }) === 6000, 'gain = 10% of troop points');
ok(E.planPoints(S, 1, { tg: 5, ttg: 1 }).byKind.construction === 40000, 'day 1 construction-linked points');
ok(E.planPoints(S, 4, { troops: -5, spd: 'abc' }).total === 0, 'bad numbers count as 0');

// contested slot: higher gain wins, loser goes to waitlist
let su = {
  a: { plan: { troops: 1000, troopTier: 10 }, want: { trn: { slots: [4] } }, t: 2 },
  b: { plan: { troops: 5000, troopTier: 10 }, want: { trn: { slots: [4] } }, t: 3 }
};
let r = E.assign(S, 4, trn, su, {});
ok(r.slots[4].uid === 'b' && r.waitlist.length === 1 && r.waitlist[0].uid === 'a', 'higher gain takes the contested slot');

// lower-ranked member with a second choice: top member is moved, both placed
su = {
  a: { plan: { troops: 9000, troopTier: 10 }, want: { trn: { slots: [4, 5] } }, t: 1 },
  b: { plan: { troops: 5000, troopTier: 10 }, want: { trn: { slots: [4] } }, t: 2 }
};
r = E.assign(S, 4, trn, su, {});
ok(r.slots[5].uid === 'a' && r.slots[4].uid === 'b' && !r.waitlist.length, 'top member moves to their other pick so both fit');

// tie: earlier signup wins
su = {
  a: { plan: { troops: 100, troopTier: 9 }, want: { trn: { slots: [0] } }, t: 50 },
  b: { plan: { troops: 100, troopTier: 9 }, want: { trn: { slots: [0] } }, t: 10 }
};
ok(E.assign(S, 4, trn, su, {}).slots[0].uid === 'b', 'tie goes to the earlier signup');

// pins are kept
su = { a: { plan: { troops: 9000, troopTier: 11 }, want: { trn: { slots: [7] } }, t: 1 } };
r = E.assign(S, 4, trn, su, { 7: 'z' });
ok(r.slots[7].uid === 'z' && r.slots[7].pinned && r.waitlist[0].uid === 'a', 'officer pin beats the ranking');

// best total: compare with brute force on random cases
function brute(cands, n) {
  let best = 0;
  (function rec(i, used, sum) {
    if (i === cands.length) { best = Math.max(best, sum); return; }
    rec(i + 1, used, sum);
    cands[i].slots.forEach(s => { if (!used[s]) { used[s] = 1; rec(i + 1, used, sum + cands[i].g); used[s] = 0; } });
  })(0, {}, 0);
  return best;
}
let allBest = true;
for (let k = 0; k < 300; k++) {
  const sg = {}, cands = [];
  const m = 2 + Math.floor(Math.random() * 6);
  for (let i = 0; i < m; i++) {
    const slots = [];
    for (let s = 0; s < 5; s++) if (Math.random() < 0.4) slots.push(s);
    const troops = 100 * (1 + Math.floor(Math.random() * 50));
    sg['u' + i] = { plan: { troops, troopTier: 10 }, want: { trn: { slots } }, t: i };
    cands.push({ slots, g: troops * 6 });
  }
  if (E.assign(S, 4, trn, sg, {}).totalScore !== brute(cands, 5)) allBest = false;
}
ok(allBest, '300 random cases: assignment total equals the brute-force best');

// two slots per member
const S2 = E.defaultSettings(); S2.slotsPerMember = 2;
su = { a: { plan: { troops: 9000, troopTier: 10 }, want: { trn: { slots: [1, 2, 3] } }, t: 1 },
       b: { plan: { troops: 10, troopTier: 10 }, want: { trn: { slots: [1] } }, t: 2 } };
r = E.assign(S2, 4, trn, su, {});
ok(r.ranked[0].placed === 2 && r.slots[1].uid === 'b', 'two slots per member, and the second member still gets their only pick');

// rally teams
const t = E.buildTeams([{ uid: 'L1', cap: 1000, march: 200 }, { uid: 'L2', cap: 600, march: 200 }],
  [{ uid: 'j1', march: 300 }, { uid: 'j2', march: 300 }, { uid: 'j3', march: 300 }, { uid: 'j4', march: 300 }, { uid: 'L1', march: 200 }]);
ok(t.teams[0].joiners.length + t.teams[1].joiners.length >= 3 && t.teams.every(x => x.room >= 0), 'teams never go over capacity');
ok(t.teams[0].joiners.indexOf('L1') < 0, 'a lead is not a joiner on their own team');

console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
