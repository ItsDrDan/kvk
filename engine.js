/* KvK Signup — scoring and slot assignment. Pure functions: runs in the browser and in Node (tools/test-engine.js). */
(function (root) {
  'use strict';

  var TROOP_PTS = { 1: 3, 2: 4, 3: 5, 4: 8, 5: 12, 6: 18, 7: 25, 8: 35, 9: 45, 10: 60, 11: 75 };

  // Point values typed in by hand from the public KvK event tables (see README). Officers can edit all of them.
  // kind = which position buff speeds this work up ('' = none).
  function defaultSettings() {
    return {
      name: '',
      kvkStart: Date.UTC(2026, 11, 28),
      slotMinutes: 30,
      slotsPerMember: 1,
      rankMode: 'gain',
      remindMinutes: 10,
      troopPts: TROOP_PTS,
      positions: [
        { id: 'con', name: 'Construction position', kind: 'construction', pct: 10, days: [1] },
        { id: 'res', name: 'Research position', kind: 'research', pct: 10, days: [2] },
        { id: 'trn', name: 'Training position', kind: 'training', pct: 10, days: [4] }
      ],
      days: [
        { n: 1, theme: 'City Construction', tasks: [
          { id: 'spd', label: 'Construction speedups', unit: 'hours', pts: 1800, kind: '' },
          { id: 'tg', label: 'Truegold', unit: '', pts: 2000, kind: 'construction' },
          { id: 'ttg', label: 'Tempered Truegold', unit: '', pts: 30000, kind: 'construction' },
          { id: 'charm', label: 'Governor Charm score', unit: '', pts: 70, kind: '' },
          { id: 'intel', label: 'Intel missions', unit: '', pts: 6000, kind: '' } ] },
        { n: 2, theme: 'Basic Skills Up', tasks: [
          { id: 'spd', label: 'Research speedups', unit: 'hours', pts: 1800, kind: '' },
          { id: 'tg', label: 'Truegold', unit: '', pts: 2000, kind: 'research' },
          { id: 'ttg', label: 'Tempered Truegold', unit: '', pts: 30000, kind: 'research' },
          { id: 'roul', label: 'Hero Roulette spins', unit: '', pts: 8000, kind: '' },
          { id: 'myth', label: 'Mythic hero shards', unit: '', pts: 3040, kind: '' },
          { id: 'epic', label: 'Epic hero shards', unit: '', pts: 1220, kind: '' },
          { id: 'emb', label: 'Master Emblems', unit: '', pts: 6000, kind: '' } ] },
        { n: 3, theme: 'Pet Training', tasks: [
          { id: 'atm', label: 'Advanced Taming Marks', unit: '', pts: 15000, kind: '' },
          { id: 'ctm', label: 'Common Taming Marks', unit: '', pts: 1150, kind: '' },
          { id: 'roul', label: 'Hero Roulette spins', unit: '', pts: 8000, kind: '' },
          { id: 'myth', label: 'Mythic hero shards', unit: '', pts: 3040, kind: '' },
          { id: 'epic', label: 'Epic hero shards', unit: '', pts: 1220, kind: '' },
          { id: 'charm', label: 'Governor Charm score', unit: '', pts: 70, kind: '' },
          { id: 'intel', label: 'Intel missions', unit: '', pts: 6000, kind: '' } ] },
        { n: 4, theme: 'Hero Development', tasks: [
          { id: 'spd', label: 'Training speedups', unit: 'hours', pts: 1800, kind: '' },
          { id: 'troops', label: 'Troops trained', unit: 'troops', pts: 0, kind: 'training', troops: true },
          { id: 'mith', label: 'Mithril', unit: '', pts: 40000, kind: '' },
          { id: 'fh', label: 'Forgehammers', unit: '', pts: 4000, kind: '' },
          { id: 'wid', label: 'Exclusive Widgets', unit: '', pts: 8000, kind: '' },
          { id: 'charm', label: 'Governor Charm score', unit: '', pts: 70, kind: '' } ] },
        { n: 5, theme: 'Power Boost', tasks: [
          { id: 'spd', label: 'Speedups (any)', unit: 'hours', pts: 1800, kind: '' },
          { id: 'tg', label: 'Truegold', unit: '', pts: 2000, kind: '' },
          { id: 'ttg', label: 'Tempered Truegold', unit: '', pts: 30000, kind: '' },
          { id: 'mith', label: 'Mithril', unit: '', pts: 40000, kind: '' },
          { id: 'fh', label: 'Forgehammers', unit: '', pts: 4000, kind: '' },
          { id: 'wid', label: 'Exclusive Widgets', unit: '', pts: 8000, kind: '' },
          { id: 'gear', label: 'Governor Gear score', unit: '', pts: 36, kind: '' },
          { id: 'atm', label: 'Advanced Taming Marks', unit: '', pts: 15000, kind: '' },
          { id: 'ctm', label: 'Common Taming Marks', unit: '', pts: 1150, kind: '' },
          { id: 'intel', label: 'Intel missions', unit: '', pts: 6000, kind: '' } ] }
      ]
    };
  }

  // Firebase turns arrays with gaps into objects; this always gives back a clean array.
  function arr(x) {
    if (!x) return [];
    var a = Array.isArray(x) ? x : Object.keys(x).map(function (k) { return x[k]; });
    return a.filter(function (v) { return v !== null && v !== undefined; });
  }
  function num(x) { x = Number(x); return isFinite(x) && x > 0 ? x : 0; }

  function dayDef(settings, day) {
    return arr(settings.days).filter(function (d) { return Number(d.n) === Number(day); })[0] || { n: day, theme: '', tasks: [] };
  }
  function slotCount(settings) { return Math.round(1440 / (num(settings.slotMinutes) || 30)); }

  // Points for one member's plan on one day. byKind = points from work a buff of that kind speeds up.
  function planPoints(settings, day, plan) {
    plan = plan || {};
    var out = { total: 0, byKind: {}, rows: [] };
    arr(dayDef(settings, day).tasks).forEach(function (t) {
      var qty = num(plan[t.id]), each = num(t.pts);
      if (t.troops) each = num((settings.troopPts || TROOP_PTS)[Number(plan.troopTier) || 0]);
      var p = Math.round(qty * each);
      out.total += p;
      if (t.kind) out.byKind[t.kind] = (out.byKind[t.kind] || 0) + p;
      out.rows.push({ id: t.id, qty: qty, pts: p });
    });
    return out;
  }

  // Estimated extra points a member gets from holding the position: buff % of the points it speeds up.
  function gainFor(settings, day, pos, plan) {
    var p = planPoints(settings, day, plan);
    return Math.round(num(pos.pct) / 100 * (p.byKind[pos.kind] || 0));
  }

  function scoreFor(settings, day, pos, plan) {
    return settings.rankMode === 'total' ? planPoints(settings, day, plan).total : gainFor(settings, day, pos, plan);
  }

  /* Give out one position's time slots for one day.
     signups: { uid: { plan, want: { posId: { slots: [i, ...] } }, t } }
     pins:    { slotIndex: uid }  officer choices, always kept.
     Members are placed in rank order (highest score first, earlier signup wins a tie). A member already placed
     can be moved to another slot they listed to make room, but is never dropped for a lower-ranked member.
     For "each member's score counts once per slot held" this gives the highest possible total. */
  function assign(settings, day, pos, signups, pins) {
    var n = slotCount(settings), per = Math.max(1, Math.round(num(settings.slotsPerMember)) || 1);
    var slotOwner = {}, pinnedCount = {}, cands = [];
    pins = pins || {};
    Object.keys(pins).forEach(function (s) {
      var i = Number(s);
      if (pins[s] && i >= 0 && i < n) { slotOwner[i] = { uid: pins[s], pinned: true }; pinnedCount[pins[s]] = (pinnedCount[pins[s]] || 0) + 1; }
    });
    Object.keys(signups || {}).forEach(function (uid) {
      var su = signups[uid] || {}, w = su.want && su.want[pos.id];
      if (!w) return;
      var slots = arr(w.slots).map(Number).filter(function (i) { return i >= 0 && i < n; });
      cands.push({ uid: uid, slots: slots, score: scoreFor(settings, day, pos, su.plan), gain: gainFor(settings, day, pos, su.plan),
        total: planPoints(settings, day, su.plan).total, t: num(su.t) });
    });
    cands.sort(function (a, b) { return b.score - a.score || a.t - b.t || (a.uid < b.uid ? -1 : 1); });

    var match = {}; // slot -> node
    function tryPlace(node, seen) {
      for (var k = 0; k < node.slots.length; k++) {
        var s = node.slots[k];
        if (seen[s] || (slotOwner[s] && slotOwner[s].pinned)) continue;
        if (node.c.held.indexOf(s) >= 0) continue;
        seen[s] = true;
        if (!match[s] || tryPlace(match[s], seen)) {
          if (match[s] === undefined || match[s] !== node) { /* take it */ }
          node.slot = s; match[s] = node; return true;
        }
      }
      return false;
    }
    cands.forEach(function (c) { c.held = []; c.nodes = []; });
    for (var round = 0; round < per; round++) {
      cands.forEach(function (c) {
        if ((pinnedCount[c.uid] || 0) + c.nodes.length >= per) return;
        var node = { c: c, slots: c.slots, slot: -1 };
        // a member's other placed nodes may move, so rebuild "held" from the live match each time
        c.held = [];
        if (tryPlace(node, {})) c.nodes.push(node);
      });
    }
    var slots = {};
    Object.keys(slotOwner).forEach(function (s) { slots[s] = { uid: slotOwner[s].uid, pinned: true }; });
    Object.keys(match).forEach(function (s) { slots[s] = { uid: match[s].c.uid, pinned: false }; });
    // guard: the same member must not hold one slot twice (cannot happen: one owner per slot)
    var wait = [], totalScore = 0;
    cands.forEach(function (c) {
      var got = c.nodes.length + (pinnedCount[c.uid] || 0);
      totalScore += c.score * c.nodes.length;
      if (!got) wait.push({ uid: c.uid, score: c.score,
        reason: c.slots.length ? 'Every time they picked went to someone ranked higher' : 'No times picked' });
    });
    return { slots: slots, waitlist: wait, ranked: cands.map(function (c, i) {
      return { uid: c.uid, rank: i + 1, score: c.score, gain: c.gain, total: c.total, slots: c.slots, placed: c.nodes.length + (pinnedCount[c.uid] || 0) };
    }), totalScore: totalScore };
  }

  /* Build rally teams. leads: [{uid, cap, march}], joiners: [{uid, march}].
     Biggest marches go first, each into the team with the most room left. */
  function buildTeams(leads, joiners) {
    var teams = leads.slice().sort(function (a, b) { return num(b.cap) - num(a.cap); }).map(function (l) {
      return { lead: l.uid, cap: num(l.cap), room: Math.max(0, num(l.cap) - num(l.march)), joiners: [] };
    });
    var left = [];
    joiners.slice().sort(function (a, b) { return num(b.march) - num(a.march); }).forEach(function (j) {
      var best = null;
      teams.forEach(function (t) { if (t.lead !== j.uid && t.room >= num(j.march) && (!best || t.room > best.room)) best = t; });
      if (best && num(j.march) > 0) { best.joiners.push(j.uid); best.room -= num(j.march); } else left.push(j.uid);
    });
    return { teams: teams, left: left };
  }

  var api = { defaultSettings: defaultSettings, arr: arr, num: num, dayDef: dayDef, slotCount: slotCount, planPoints: planPoints,
    gainFor: gainFor, scoreFor: scoreFor, assign: assign, buildTeams: buildTeams, TROOP_PTS: TROOP_PTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.KvkEngine = api;
})(typeof window !== 'undefined' ? window : this);
