/* KvK Signup — the page. Data lives in store.js; scoring and slot assignment in engine.js. */
(function () {
  'use strict';
  var E = window.KvkEngine, store, me = null, code = '';
  var S = { owner: undefined, officers: {}, settings: null, members: {}, signups: {}, assign: {}, pins: {}, pool: {}, teams: {}, sent: {}, admin: {} };
  var ui = { tab: 'signup', day: 0, act: null, draft: {}, prof: null, rally: null, showAll: {}, cfg: null,
    msg: { type: 'schedule', fmt: 'discord', day: 0, text: '' }, pending: false, adminWatched: false };
  var $ = function (id) { return document.getElementById(id); };
  var main = $('main');

  // ---------- small helpers ----------
  function h(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function n(x) { return Math.round(E.num(x)).toLocaleString('en-US'); }
  function clone(x) { return x == null ? x : JSON.parse(JSON.stringify(x)); }
  function st() { return S.settings || E.defaultSettings(); }
  function uid() { return ui.act || me; }
  function isOwner() { return !store.live || S.owner === me; }
  function isOfficer() { return isOwner() || S.officers[me] === true; }
  function toast(t) { var el = $('toast'); el.textContent = t; el.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(function () { el.style.display = 'none'; }, 3200); }
  function member(u) { return S.members[u] || {}; }
  function sameName(a, b) { function k(x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]/g, ''); } return !!k(a) && k(a) === k(b); }
  function mname(u) { var m = member(u); return m.name ? (m.tag ? '[' + m.tag + '] ' : '') + m.name : 'Unknown member'; }
  function positionsOn(d) { return E.arr(st().positions).filter(function (p) { return E.arr(p.days).map(Number).indexOf(Number(d)) >= 0; }); }
  function slotStart(d, i) { return E.num(st().kvkStart) + (d - 1) * 86400000 + i * E.num(st().slotMinutes) * 60000; }
  function slotEnd(d, i) { return slotStart(d, i) + E.num(st().slotMinutes) * 60000; }
  function pad(x) { return (x < 10 ? '0' : '') + x; }
  function utc(ms) { var t = new Date(ms); return pad(t.getUTCHours()) + ':' + pad(t.getUTCMinutes()); }
  // Speedups are stored in hours. The form shows days, hours and minutes; what the person typed is kept as typed until the page reloads.
  function dhmParts(dr, id) {
    dr.dhm = dr.dhm || {};
    if (!dr.dhm[id]) { var mins = Math.round(E.num(dr.plan[id]) * 60); dr.dhm[id] = { d: Math.floor(mins / 1440) || '', h: Math.floor(mins % 1440 / 60) || '', m: mins % 60 || '' }; }
    return dr.dhm[id];
  }
  function local(ms) { return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  function localDay(ms) { return new Date(ms).toLocaleDateString([], { weekday: 'short' }); }
  function tzUtc() { return localStorage.getItem('kvk-tz') === 'utc'; }
  function utcDay(ms) { return new Date(ms).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }); }
  function when(ms) { return tzUtc() ? utcDay(ms) + ' ' + utc(ms) + ' UTC' : localDay(ms) + ' ' + local(ms); }
  function alt(ms) { return tzUtc() ? localDay(ms) + ' ' + local(ms) + ' your time' : utc(ms) + ' UTC'; }
  function tzPills() {
    var u = tzUtc();
    return '<div class="pills" role="group" aria-label="Time zone for times"><span class="sub" style="align-self:center">Show times in</span>' +
      '<button class="small' + (u ? '' : ' on') + '" data-act="tz" data-tz="local" aria-pressed="' + !u + '">My local time</button>' +
      '<button class="small' + (u ? ' on' : '') + '" data-act="tz" data-tz="utc" aria-pressed="' + u + '">UTC (game time)</button></div>';
  }
  function utcDate(ms) { return new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }); }
  function today() { var d = Math.floor((Date.now() - E.num(st().kvkStart)) / 86400000) + 1; return Math.min(5, Math.max(1, d)); }
  function until(ms) {
    var m = Math.round((ms - Date.now()) / 60000);
    if (m < 0) return 'started';
    if (m < 60) return 'in ' + m + ' min';
    if (m < 1440) return 'in ' + Math.floor(m / 60) + ' h ' + (m % 60) + ' min';
    return 'in ' + Math.floor(m / 1440) + ' d ' + Math.floor((m % 1440) / 60) + ' h';
  }
  // Kingdom 174 signs up on its own website since December 2026. Its officers, and anyone whose details are saved here, can still use this page.
  var MOVED = { '174': 'https://kingdom174.kvk-signup-bot.workers.dev/signup/' };
  function moveOn() {
    if (MOVED[code] && store.live && S.owner !== undefined && ['officers', 'members'].every(function (k) { return ui['got_' + k]; }) && !isOfficer() && !S.members[me]) { ui.moved = true; location.replace(MOVED[code]); }
    return ui.moved;
  }
  function shareLink() { return MOVED[code] || location.origin + location.pathname + '?k=' + encodeURIComponent(code); }
  function save(path, val) {
    return store.set(path, val === null ? null : clone(val)).catch(function (e) {
      toast('Could not save. ' + (e && e.code === 'PERMISSION_DENIED' ? 'You do not have permission for that.' : 'Check your connection and try again.'));
      throw e;
    });
  }

  // ---------- start ----------
  function start() {
    var q = new URLSearchParams(location.search).get('k') || '';
    code = q.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 20);
    if (code.length < 3) return landing();
    store = window.KvkStore(code);
    store.init().then(function (u) {
      me = u;
      var keys = ['owner', 'officers', 'settings', 'members', 'signups', 'assign', 'pins', 'sent'];
      keys.forEach(function (k) {
        store.watch(k, function (v) { S[k] = k === 'owner' ? v : (k === 'settings' ? v : (v || {})); ui['got_' + k] = true; if (!moveOn()) afterData(); });
      });
      store.watch('rally/pool', function (v) { S.pool = v || {}; afterData(); });
      store.watch('rally/teams', function (v) { S.teams = v || {}; afterData(); });
      setInterval(tick, 20000);
      if (store.rest) store.rest(function () { return isOfficer() && !!S.admin.webhook && localStorage.getItem('kvk-auto-' + code) === '1'; });
      setTimeout(function () { if (S.owner === undefined) main.innerHTML = '<div class="card"><h2>Still connecting…</h2><p>The signup list is taking a long time to answer. It may be busy. Leave this page open, or reload it in a minute.</p></div>'; }, 12000);
    }).catch(function (e) {
      main.innerHTML = '<div class="card"><h2>Could not connect</h2><p>' + h(e && e.message || e) + '</p><p class="sub">Check your connection, then reload the page.</p></div>';
    });
  }
  function afterData() {
    if (isOfficer() && !ui.adminWatched && S.owner) {
      ui.adminWatched = true;
      store.watch('admin', function (v) { S.admin = v || {}; render(); });
    }
    render();
  }
  function landing() {
    main.innerHTML = '<div class="card"><h2>Open your kingdom</h2><label for="kc">Kingdom number or code</label>' +
      '<input id="kc" inputmode="text" autocomplete="off" maxlength="20" placeholder="for example 1234">' +
      '<div class="btns"><button class="primary" id="kgo">Open</button></div>' +
      '<p class="sub">Your kingdom\'s officers share a link that already has this filled in.</p></div>';
    function go() { var v = $('kc').value.toLowerCase().replace(/[^a-z0-9-]/g, ''); if (v.length < 3) return toast('Type at least 3 letters or numbers.'); location.search = '?k=' + encodeURIComponent(v); }
    $('kgo').onclick = go;
    $('kc').onkeydown = function (e) { if (e.key === 'Enter') go(); };
  }

  // ---------- render ----------
  function render(force) {
    if (!me) return;
    var a = document.activeElement;
    if (!force && a && main.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) { ui.pending = true; return; }
    ui.pending = false;
    if (S.owner === undefined) return;
    $('title').textContent = (st().name ? st().name + ' — ' : 'Kingdom ' + code + ' — ') + 'KvK Signup';
    $('subtitle').textContent = 'Prep Day 1 starts ' + utcDate(st().kvkStart) + ' 00:00 UTC' + (store.live ? '' : ' · this device only (not shared yet)');
    if (!S.owner || !S.settings) { $('tabs').hidden = true; return setupView(); }
    if (!ui.day) ui.day = today();
    if (!ui.msg.day) ui.msg.day = ui.day;
    var tabs = [['signup', 'Sign up'], ['schedule', 'Schedule'], ['rally', 'Rallies'], ['msg', 'Messages']];
    if (isOfficer()) tabs.push(['admin', 'Officers']);
    $('tabs').hidden = false;
    $('tabs').innerHTML = tabs.map(function (t) { return '<button data-tab="' + t[0] + '" class="' + (ui.tab === t[0] ? 'on' : '') + '"' + (ui.tab === t[0] ? ' aria-current="page"' : '') + '>' + t[1] + '</button>'; }).join('');
    var y = window.scrollY;
    main.innerHTML = actBanner() + ({ signup: vSignup, schedule: vSchedule, rally: vRally, msg: vMsg, admin: vAdmin }[ui.tab] || vSignup)();
    window.scrollTo(0, y);
  }
  function setupView() {
    main.innerHTML = '<div class="card"><h2>Set up kingdom ' + h(code) + '</h2>' +
      '<p>Nobody has set up this kingdom yet. The person who sets it up becomes the lead officer and can add other officers.</p>' +
      '<div class="btns"><button class="primary" data-act="setup">Set up, I\'m the lead officer</button></div></div>';
  }
  function actBanner() {
    return ui.act ? '<div class="note">Filling in for <b>' + h(mname(ui.act)) + '</b>. <button class="small" data-act="actStop">Back to me</button></div>' : '';
  }
  function dayPills() {
    return '<div class="pills" role="group" aria-label="Prep day">' + [1, 2, 3, 4, 5].map(function (d) {
      return '<button data-day="' + d + '" class="' + (ui.day === d ? 'on' : '') + '">Day ' + d + '<br><small>' + h(E.dayDef(st(), d).theme) + '</small></button>';
    }).join('') + '</div>';
  }

  // ---------- Sign up ----------
  function getDraft(d) {
    var key = uid() + ':' + d;
    if (!ui.draft[key] || !ui.draft[key].dirty) { // until the person changes something, always show what is saved (saved data can arrive after the first draw)
      var su = (S.signups[d] || {})[uid()] || {}, want = {};
      Object.keys(su.want || {}).forEach(function (p) { want[p] = E.arr(su.want[p].slots).map(Number); });
      ui.draft[key] = { plan: clone(su.plan) || {}, want: want, dirty: false };
    }
    return ui.draft[key];
  }
  function getProf() {
    // An untouched form follows the saved data, which can arrive after the first draw; a form the person has typed in is left alone.
    var m = member(uid()), base = JSON.stringify({ u: uid(), name: m.name || '', tag: m.tag || '', discord: m.discord || '' });
    if (!ui.prof || ui.prof.u !== uid() || (base !== ui.profBase && JSON.stringify(ui.prof) === ui.profBase)) { ui.prof = JSON.parse(base); ui.profBase = base; }
    return ui.prof;
  }
  function mySlots(u) {
    var out = [];
    Object.keys(S.assign).forEach(function (d) {
      Object.keys(S.assign[d] || {}).forEach(function (p) {
        var map = S.assign[d][p] || {};
        Object.keys(map).forEach(function (i) { if (map[i] === u) out.push({ d: Number(d), p: p, i: Number(i), at: slotStart(Number(d), Number(i)) }); });
      });
    });
    return out.sort(function (a, b) { return a.at - b.at; });
  }
  function posById(id) { return E.arr(st().positions).filter(function (p) { return p.id === id; })[0] || { id: id, name: 'Position', pct: 0, kind: '' }; }

  function vSignup() {
    var d = ui.day, u = uid(), dd = E.dayDef(st(), d), dr = getDraft(d), pr = getProf(), html = '';
    var hasName = !!member(u).name;
    html += '<div class="card"><h2>' + (ui.act ? 'Their details' : 'Your details') + '</h2><div class="row">' +
      '<div><label for="pn">Name in the game</label><input id="pn" data-prof="name" maxlength="24" autocomplete="off" value="' + h(pr.name) + '"></div>' +
      '<div><label for="pt">Alliance tag</label><input id="pt" data-prof="tag" maxlength="5" autocomplete="off" value="' + h(pr.tag) + '"></div>' +
      '<div><label for="pd">Discord user ID (optional)</label><input id="pd" data-prof="discord" inputmode="numeric" maxlength="20" autocomplete="off" value="' + h(pr.discord) + '"></div></div>' +
      '<details><summary>What is the Discord user ID for?</summary><p class="sub">With it, kingdom messages can @mention you when your slot is coming up. In Discord: Settings → Advanced → turn on Developer Mode, then tap your own name and choose Copy User ID. Everyone with this kingdom\'s link can see what you type here.</p></details>' +
      '<div class="btns"><button class="' + (hasName ? '' : 'primary') + '" data-act="saveProf">Save details</button></div></div>';

    var mine = mySlots(u);
    html += '<div class="card"><h2>' + (ui.act ? 'Their slots' : 'Your slots') + '</h2>';
    if (!mine.length) html += '<p class="sub">No slot yet. Officers publish the schedule after signups close.</p>';
    else html += '<table>' + mine.map(function (s) {
      return '<tr><td>Day ' + s.d + ' · ' + h(posById(s.p).name) + '</td><td>' + when(s.at) + ' <span class="mute">(' + alt(s.at) + ')</span></td><td class="n">' + until(s.at) + '</td></tr>';
    }).join('') + '</table>';
    if (!ui.act && 'Notification' in window && Notification.permission === 'default') html += '<div class="btns"><button class="small" data-act="notif">Alert me on this device before my slot</button></div><p class="sub">Alerts only show while this page is open.</p>';
    html += '</div>';

    html += dayPills() + tzPills();
    var pts = E.planPoints(st(), d, dr.plan);
    html += '<div class="card"><h2>Day ' + d + ': ' + h(dd.theme) + ' <span class="tag">' + utcDate(slotStart(d, 0)) + ' UTC</span></h2>' +
      '<p class="sub">Type what you plan to spend this day. Leave a box empty if you won\'t use that item.</p>';
    E.arr(dd.tasks).forEach(function (t) {
      if (t.troops) {
        html += '<div class="task"><div class="lab"><label for="tier" style="margin:0">Troop tier you will train</label></div><select id="tier" data-plan="troopTier">' +
          '<option value="">Pick</option>' + Object.keys(st().troopPts || E.TROOP_PTS).map(function (k) { return '<option value="' + k + '"' + (String(dr.plan.troopTier) === k ? ' selected' : '') + '>T' + k + '</option>'; }).join('') + '</select></div>';
      }
      if (t.unit === 'hours') {
        var p3 = dhmParts(dr, t.id);
        html += '<div class="task dhm"><div class="lab"><span style="color:var(--ink)">' + h(t.label) + '</span><small>' + n(t.pts) + ' points an hour. Fill in any of the boxes.</small></div><div class="dhmrow">' +
          [['d', 'Days'], ['h', 'Hours'], ['m', 'Minutes']].map(function (q) {
            return '<label>' + q[1] + '<input data-dhm="' + h(t.id) + '" data-part="' + q[0] + '" type="number" min="0" step="any" inputmode="decimal" value="' + (p3[q[0]] ? h(p3[q[0]]) : '') + '"></label>';
          }).join('') + '</div></div>';
        return;
      }
      html += '<div class="task"><div class="lab"><label for="t_' + h(t.id) + '" style="margin:0;color:var(--ink)">' + h(t.label) + (t.unit ? ' (' + h(t.unit) + ')' : '') + '</label>' +
        '<small>' + (t.troops ? 'points depend on tier' : n(t.pts) + ' points each') + '</small></div>' +
        '<input id="t_' + h(t.id) + '" data-plan="' + h(t.id) + '" type="number" min="0" step="any" inputmode="decimal" value="' + (dr.plan[t.id] ? h(dr.plan[t.id]) : '') + '"></div>';
    });
    html += '<p>Planned points this day: <span class="big" id="ptsTotal">' + n(pts.total) + '</span></p></div>';

    var poss = positionsOn(d);
    if (!poss.length) html += '<div class="note">No castle position is handed out on this day. Your plan still counts toward the kingdom total.</div>';
    poss.forEach(function (p) {
      var picks = dr.want[p.id], on = !!picks, others = S.signups[d] || {}, pub = (S.assign[d] || {})[p.id] || {};
      html += '<div class="card"><h2>' + h(p.name) + ' <span class="tag gold">+' + h(p.pct) + '% ' + h(p.kind) + '</span></h2>' +
        '<p>Estimated extra points for you: <b id="gain_' + h(p.id) + '">' + n(E.gainFor(st(), d, p, dr.plan)) + '</b>. ' +
        '<span class="sub">If two people want the same time, it goes to the one with ' + (st().rankMode === 'total' ? 'the most planned points that day' : 'the most extra points from the buff') + '.</span></p>' +
        '<div class="btns" style="margin:0 0 10px"><button data-act="wantToggle" data-pos="' + h(p.id) + '" class="' + (on ? 'on' : '') + '" aria-pressed="' + on + '">' + (on ? '✓ I want this position' : 'I want this position') + '</button></div>';
      if (on) {
        html += '<p class="sub">Tap every time you could take it (' + n(st().slotMinutes) + ' minutes each, shown in ' + (tzUtc() ? 'UTC' : 'your local time') + '). More times picked means a better chance. ' + picks.length + ' picked.</p><div class="grid">';
        for (var i = 0; i < E.slotCount(st()); i++) {
          var cnt = 0;
          Object.keys(others).forEach(function (o) { if (o !== u && others[o].want && others[o].want[p.id] && E.arr(others[o].want[p.id].slots).map(Number).indexOf(i) >= 0) cnt++; });
          var past = slotEnd(d, i) < Date.now(), sel = picks.indexOf(i) >= 0, at = slotStart(d, i);
          html += '<button class="slot' + (sel ? ' on' : '') + (past ? ' past' : '') + '" data-act="slot" data-pos="' + h(p.id) + '" data-slot="' + i + '" aria-pressed="' + sel + '"' + (past ? ' disabled' : '') + '>' +
            when(at) + '<small>' + (pub[i] ? (pub[i] === u ? 'yours' : 'taken') : (cnt ? cnt + ' other' + (cnt > 1 ? 's' : '') : 'open')) + '</small></button>';
        }
        html += '</div>';
      }
      html += '</div>';
    });
    var saved = (S.signups[d] || {})[u];
    html += '<div class="card"><div class="btns" style="margin:0"><button class="primary" data-act="saveSignup">' + (saved ? 'Update Day ' + d + ' signup' : 'Save Day ' + d + ' signup') + '</button>' +
      (saved ? '<button class="danger" data-act="delSignup">Remove it</button>' : '') + '</div>' +
      '<p class="sub">' + (dr.dirty ? '<span class="bad">You have changes that are not saved yet.</span>' : (saved ? '<span class="good">Saved.</span> You can change it until officers publish the schedule.' : 'Not signed up for this day yet.')) + '</p></div>';
    return html;
  }
  function liveTotals() {
    var d = ui.day, dr = getDraft(d), el = $('ptsTotal');
    if (el) el.textContent = n(E.planPoints(st(), d, dr.plan).total);
    positionsOn(d).forEach(function (p) { var g = $('gain_' + p.id); if (g) g.textContent = n(E.gainFor(st(), d, p, dr.plan)); });
  }

  // ---------- Schedule ----------
  function computed(d, p) { return E.assign(st(), d, p, S.signups[d] || {}, (S.pins[d] || {})[p.id] || {}); }
  function slotMap(res) { var m = {}; Object.keys(res.slots).forEach(function (i) { m[i] = res.slots[i].uid; }); return m; }
  function vSchedule() {
    var d = ui.day, html = dayPills() + tzPills(), sus = S.signups[d] || {}, tot = 0, off = isOfficer();
    Object.keys(sus).forEach(function (u) { tot += E.planPoints(st(), d, sus[u].plan).total; });
    html += '<div class="card"><h2>Day ' + d + ': ' + h(E.dayDef(st(), d).theme) + '</h2><div class="row"><div><div class="sub">Members signed up</div><div class="big">' + Object.keys(sus).length + '</div></div>' +
      '<div><div class="sub">Planned kingdom points</div><div class="big">' + n(tot) + '</div></div></div></div>';
    var poss = positionsOn(d);
    if (!poss.length) html += '<div class="note">No castle position is handed out on this day.</div>';
    poss.forEach(function (p) {
      var res = computed(d, p), pub = (S.assign[d] || {})[p.id] || {}, draft = slotMap(res), key = d + ':' + p.id;
      var isPub = Object.keys(pub).length > 0, same = JSON.stringify(Object.keys(draft).sort().map(function (k) { return k + draft[k]; })) === JSON.stringify(Object.keys(pub).sort().map(function (k) { return k + pub[k]; }));
      var show = off ? draft : pub, all = !!ui.showAll[key];
      html += '<div class="card"><h2>' + h(p.name) + ' <span class="tag gold">+' + h(p.pct) + '% ' + h(p.kind) + '</span></h2>';
      if (off) html += '<p class="sub">' + (isPub ? (same ? '<span class="good">Published.</span> Members see this list.' : '<span class="bad">Signups or pins changed since you published.</span> Publish again to update what members see.') : 'Draft only. Members can\'t see it until you publish.') + '</p>';
      else if (!isPub) html += '<p class="sub">The officers have not published this schedule yet.</p>';
      var rows = '';
      for (var i = 0; i < E.slotCount(st()); i++) {
        var who = show[i];
        if (!who && !all) continue;
        var at = slotStart(d, i), pinned = off && res.slots[i] && res.slots[i].pinned;
        rows += '<tr' + (who === me ? ' style="background:var(--card2)"' : '') + '><td>' + when(at) + '<br><span class="mute">' + alt(at) + '</span></td><td>' +
          (who ? h(mname(who)) + (who === me ? ' <span class="tag gold">you</span>' : '') + (pinned ? ' <span class="tag">set by officer</span>' : '') : '<span class="mute">open</span>') + '</td>';
        if (off) {
          rows += '<td><select aria-label="Set who holds ' + utc(at) + ' UTC" data-pin="' + i + '" data-pos="' + h(p.id) + '"><option value="">Auto</option>' +
            Object.keys(S.members).sort(function (a, b) { return mname(a).localeCompare(mname(b)); }).map(function (u) {
              return '<option value="' + h(u) + '"' + (pinned && who === u ? ' selected' : '') + '>' + h(mname(u)) + '</option>';
            }).join('') + '</select></td>';
        }
        rows += '</tr>';
      }
      html += rows ? '<div class="scroll"><table><tr><th>Time</th><th>Holder</th>' + (off ? '<th>Officer choice</th>' : '') + '</tr>' + rows + '</table></div>' : (off || isPub ? '<p class="sub">No slots filled yet.</p>' : '');
      html += '<div class="btns"><button class="small" data-act="showAll" data-key="' + h(key) + '">' + (all ? 'Show filled slots only' : 'Show all ' + E.slotCount(st()) + ' slots') + '</button>';
      if (off) html += '<button class="primary small" data-act="publish" data-pos="' + h(p.id) + '"' + (isPub && same ? ' disabled' : '') + '>Publish</button>' + (isPub ? '<button class="danger small" data-act="unpublish" data-pos="' + h(p.id) + '">Unpublish</button>' : '');
      html += '</div>';
      if (res.ranked.length) {
        html += '<h3>Ranking</h3><div class="scroll"><table><tr><th>#</th><th>Member</th><th class="n">Extra points</th><th class="n">Day total</th><th>Result</th></tr>' + res.ranked.map(function (r) {
          return '<tr><td>' + r.rank + '</td><td>' + h(mname(r.uid)) + '</td><td class="n">' + n(r.gain) + '</td><td class="n">' + n(r.total) + '</td><td>' +
            (r.placed ? '<span class="good">' + (isPub && same ? 'has a slot' : 'in line for a slot') + '</span>' : '<span class="bad">' + (r.slots.length ? 'waitlist: picked times all went to higher ranks' : 'no times picked') + '</span>') + '</td></tr>';
        }).join('') + '</table></div><p class="sub">Ranked by ' + (st().rankMode === 'total' ? 'day total' : 'extra points') + '. Ties go to whoever signed up first.' + (off ? ' Estimated extra points from this schedule: ' + n(res.totalScore) + '.' : '') + '</p>';
      } else html += '<p class="sub">Nobody has asked for this position yet.</p>';
      html += '</div>';
    });
    return html;
  }

  // ---------- Rallies ----------
  function getRally() {
    var r = S.pool[uid()] || {}, rb = JSON.stringify({ u: uid(), role: r.role || '', cap: r.cap || '', march: r.march || '', troop: r.troop || '', hero: r.hero || '', hours: r.hours || '', tc: r.tc || '', tier: r.tier || '' });
    if (!ui.rally || ui.rally.u !== uid() || (rb !== ui.rallyBase && JSON.stringify(ui.rally) === ui.rallyBase)) { ui.rally = JSON.parse(rb); ui.rallyBase = rb; }
    return ui.rally;
  }
  function inTeam(u) { return Object.keys(S.teams).some(function (t) { return S.teams[t].lead === u || (S.teams[t].joiners || {})[u]; }); }
  function vRally() {
    var r = getRally(), off = isOfficer(), html = '';
    function opt(v, l, cur) { return '<option value="' + v + '"' + (cur === v ? ' selected' : '') + '>' + l + '</option>'; }
    html += '<div class="card"><h2>' + (ui.act ? 'Their rally info' : 'Your rally info') + '</h2><div class="row">' +
      '<div><label for="rr">Castle battle role</label><select id="rr" data-rally="role">' + opt('', 'Not taking part', r.role) + opt('lead', 'Rally lead', r.role) + opt('join', 'Joiner', r.role) + opt('both', 'Can lead or join', r.role) + '</select></div>' +
      '<div><label for="rm">Your march size (troops)</label><input id="rm" data-rally="march" type="number" min="0" inputmode="numeric" value="' + h(r.march) + '"></div>' +
      '<div><label for="rc">Rally capacity, leads only (total troops)</label><input id="rc" data-rally="cap" type="number" min="0" inputmode="numeric" value="' + h(r.cap) + '"></div></div><div class="row">' +
      '<div><label for="rt">Main troop type</label><select id="rt" data-rally="troop">' + opt('', 'Pick', r.troop) + opt('Infantry', 'Infantry', r.troop) + opt('Cavalry', 'Cavalry', r.troop) + opt('Archers', 'Archers', r.troop) + opt('Mixed', 'Mixed', r.troop) + '</select></div>' +
      '<div><label for="rtc">Town Center level</label><input id="rtc" data-rally="tc" type="number" min="1" max="99" inputmode="numeric" value="' + h(r.tc) + '"></div>' +
      '<div><label for="rti">Highest troop tier</label><select id="rti" data-rally="tier">' + opt('', 'Pick', String(r.tier)) + Object.keys(st().troopPts || E.TROOP_PTS).map(function (k) { return opt(k, 'T' + k, String(r.tier)); }).join('') + '</select></div></div><div class="row">' +
      '<div><label for="rh">Best joiner hero</label><input id="rh" data-rally="hero" maxlength="30" autocomplete="off" value="' + h(r.hero) + '"></div>' +
      '<div><label for="ro">Hours you can play (UTC)</label><input id="ro" data-rally="hours" maxlength="40" autocomplete="off" placeholder="for example 12:00 to 16:00" value="' + h(r.hours) + '"></div></div>' +
      '<div class="btns"><button class="primary" data-act="saveRally">Save rally info</button></div></div>';

    var ids = Object.keys(S.teams).sort(function (a, b) { return (S.teams[a].n || 0) - (S.teams[b].n || 0); });
    html += '<div class="card"><h2>Rally teams</h2>';
    if (!ids.length) html += '<p class="sub">No teams yet.' + (off ? ' Use Build teams to make one team per rally lead and fill them with joiners.' : ' Officers build these from everyone\'s rally info.') + '</p>';
    if (off) html += '<div class="btns"><button class="primary small" data-act="buildTeams">Build teams from signups</button><button class="small" data-act="addTeam">Add an empty team</button></div>';
    html += '</div>';
    var free = Object.keys(S.pool).filter(function (u) { return S.pool[u].role && !inTeam(u); });
    ids.forEach(function (id) {
      var t = S.teams[id], js = Object.keys(t.joiners || {}), lead = S.pool[t.lead] || {}, used = E.num(lead.march);
      js.forEach(function (u) { used += E.num((S.pool[u] || {}).march); });
      var cap = E.num(lead.cap), mineT = t.lead === me || (t.joiners || {})[me];
      html += '<div class="card"' + (mineT ? ' style="border-color:var(--gold)"' : '') + '>';
      if (off) {
        html += '<div class="row"><div><label>Team name</label><input data-team="' + h(id) + '" data-tf="name" maxlength="30" value="' + h(t.name) + '"></div>' +
          '<div><label>Job</label><select data-team="' + h(id) + '" data-tf="type">' + ['Attack', 'Garrison', 'Reinforce', 'Reserve'].map(function (x) { return opt(x, x, t.type); }).join('') + '</select></div>' +
          '<div><label>Target</label><select data-team="' + h(id) + '" data-tf="target">' + ['Castle', 'Turret 1', 'Turret 2', 'Turret 3', 'Turret 4'].map(function (x) { return opt(x, x, t.target); }).join('') + '</select></div></div>' +
          '<div class="row"><div><label>Rally lead</label><select data-team="' + h(id) + '" data-tf="lead"><option value="">Pick a lead</option>' +
          Object.keys(S.pool).filter(function (u) { return /lead|both/.test(S.pool[u].role || '') && (u === t.lead || !inTeam(u)); }).map(function (u) { return opt(u, h(mname(u)) + ' (' + n(S.pool[u].cap) + ')', t.lead); }).join('') + '</select></div>' +
          '<div><label>Start time or note</label><input data-team="' + h(id) + '" data-tf="note" maxlength="60" value="' + h(t.note) + '"></div></div>';
      } else {
        html += '<h2>' + h(t.name) + ' <span class="tag">' + h(t.type) + '</span><span class="tag">' + h(t.target) + '</span>' + (mineT ? '<span class="tag gold">your team</span>' : '') + '</h2>' +
          (t.note ? '<p class="sub">' + h(t.note) + '</p>' : '') + '<p>Lead: <b>' + (t.lead ? h(mname(t.lead)) : 'not set') + '</b></p>';
      }
      html += '<table><tr><th>Joiner</th><th>Type</th><th>Hero</th><th class="n">March</th>' + (off ? '<th></th>' : '') + '</tr>' +
        (js.length ? js.map(function (u) { var q = S.pool[u] || {}; return '<tr><td>' + h(mname(u)) + '</td><td>' + h(q.troop) + '</td><td>' + h(q.hero) + '</td><td class="n">' + n(q.march) + '</td>' + (off ? '<td><button class="small" data-act="rmJoin" data-team="' + h(id) + '" data-u="' + h(u) + '" aria-label="Remove ' + h(mname(u)) + '">Remove</button></td>' : '') + '</tr>'; }).join('') : '<tr><td colspan="5" class="mute">No joiners yet.</td></tr>') + '</table>' +
        '<p>Troops: <b class="' + (cap && used > cap ? 'bad' : '') + '">' + n(used) + '</b> of ' + (cap ? n(cap) : '<span class="mute">capacity not given</span>') + (cap && used > cap ? ' <span class="bad">(over capacity)</span>' : '') + '</p>';
      if (off) html += '<div class="row"><select aria-label="Add a joiner to ' + h(t.name) + '" data-addjoin="' + h(id) + '"><option value="">Add a joiner…</option>' + free.filter(function (u) { return u !== t.lead; }).map(function (u) { return '<option value="' + h(u) + '">' + h(mname(u)) + ' (' + n(S.pool[u].march) + ')</option>'; }).join('') + '</select>' +
        '<button class="danger small" style="flex:0 0 auto" data-act="delTeam" data-team="' + h(id) + '">Delete team</button></div>';
      html += '</div>';
    });
    var pool = Object.keys(S.pool).filter(function (u) { return S.pool[u].role; }).sort(function (a, b) { return E.num(S.pool[b].cap) - E.num(S.pool[a].cap) || E.num(S.pool[b].march) - E.num(S.pool[a].march); });
    html += '<div class="card"><h2>Kingdom roster (' + pool.length + ')</h2><p class="sub">Everyone who filled in rally info, from every alliance.</p>' + (pool.length ? '<div class="scroll"><table><tr><th>Member</th><th>Role</th><th class="n">TC</th><th>Tier</th><th class="n">Rally cap.</th><th class="n">March</th><th>Type</th><th>Hours (UTC)</th><th>Team</th></tr>' + pool.map(function (u) {
      var q = S.pool[u]; return '<tr><td>' + h(mname(u)) + '</td><td>' + { lead: 'Lead', join: 'Joiner', both: 'Either' }[q.role] + '</td><td class="n">' + (q.tc || '') + '</td><td>' + (q.tier ? 'T' + h(q.tier) : '') + '</td><td class="n">' + (q.cap ? n(q.cap) : '') + '</td><td class="n">' + n(q.march) + '</td><td>' + h(q.troop) + '</td><td>' + h(q.hours) + '</td><td>' + (inTeam(u) ? '<span class="good">placed</span>' : '<span class="mute">free</span>') + '</td></tr>';
    }).join('') + '</table></div>' : '<p class="sub">Nobody has filled in rally info yet.</p>') + '</div>';
    return html;
  }

  // ---------- Messages ----------
  function mention(u, fmt) { var m = member(u); return fmt === 'discord' && /^\d{15,20}$/.test(m.discord || '') ? '<@' + m.discord + '>' : mname(u); }
  function B(s, fmt) { return fmt === 'discord' ? '**' + s + '**' : s; }
  function makeMsg() {
    var m = ui.msg, d = Number(m.day), f = m.fmt, L = [], dd = E.dayDef(st(), d);
    if (m.type === 'schedule') {
      positionsOn(d).forEach(function (p) {
        var pub = (S.assign[d] || {})[p.id] || {}, ks = Object.keys(pub).map(Number).sort(function (a, b) { return a - b; });
        L.push(B('Day ' + d + ' (' + dd.theme + '): ' + p.name + ' +' + p.pct + '% ' + p.kind, f));
        if (!ks.length) L.push('Schedule not published yet.');
        ks.forEach(function (i) { var at = slotStart(d, i); L.push((f === 'discord' ? '<t:' + Math.floor(at / 1000) + ':t>' : utc(at) + ' UTC') + '  ' + mention(pub[i], f)); });
        L.push('');
      });
      if (!positionsOn(d).length) L.push('No castle position is handed out on Day ' + d + '.');
      else L.push('Be online a few minutes early. If you can\'t make your time, tell an officer so the next person can take it.');
    } else if (m.type === 'remind') {
      L.push(B('KvK prep starts ' + utcDate(st().kvkStart) + ' at 00:00 UTC.', f));
      L.push('Sign up for castle position times here: ' + shareLink());
      L.push('Type in what you plan to spend each day. When two people want the same time, it goes to whoever gains the most points for the kingdom.');
      L.push('Signed up so far for Day ' + d + ': ' + Object.keys(S.signups[d] || {}).length + ' of ' + Object.keys(S.members).length + ' members.');
    } else if (m.type === 'missing') {
      var miss = Object.keys(S.members).filter(function (u) { return !(S.signups[d] || {})[u]; });
      L.push(B('Still need a Day ' + d + ' (' + dd.theme + ') signup from:', f));
      L.push(miss.length ? miss.map(function (u) { return mention(u, f); }).join(', ') : 'Nobody. Everyone is signed up.');
      L.push('Link: ' + shareLink());
    } else if (m.type === 'rally') {
      var ids = Object.keys(S.teams).sort(function (a, b) { return (S.teams[a].n || 0) - (S.teams[b].n || 0); });
      if (!ids.length) L.push('No rally teams yet.');
      ids.forEach(function (id) {
        var t = S.teams[id], js = Object.keys(t.joiners || {});
        L.push(B(t.name + ': ' + t.type + ', ' + t.target, f) + (t.note ? ' (' + t.note + ')' : ''));
        L.push('Lead: ' + (t.lead ? mention(t.lead, f) : 'not set'));
        L.push('Joiners: ' + (js.length ? js.map(function (u) { return mention(u, f); }).join(', ') : 'none yet'));
        L.push('');
      });
      if (ids.length) L.push('Joiners: send only when your lead calls the rally. Leads: turn on your buffs before you launch.');
    }
    m.text = L.join('\n').trim();
  }
  function mcount(t) { return t.length + ' characters' + (ui.msg.fmt === 'discord' && t.length > 2000 ? '. <span class="bad">Discord takes 2,000 in one message.</span> Post to Discord splits it for you; if you copy, paste it in two parts.' : ''); }
  function vMsg() {
    var m = ui.msg, off = isOfficer(), hook = S.admin.webhook;
    function opt(v, l, cur) { return '<option value="' + v + '"' + (String(cur) === String(v) ? ' selected' : '') + '>' + l + '</option>'; }
    return '<div class="card"><h2>Write a kingdom message</h2><div class="row">' +
      '<div><label for="mt">Message</label><select id="mt" data-msg="type">' + opt('schedule', 'Position schedule for a day', m.type) + opt('remind', 'Reminder to sign up', m.type) + opt('missing', 'Who has not signed up', m.type) + opt('rally', 'Rally teams', m.type) + opt('custom', 'Blank (write your own)', m.type) + '</select></div>' +
      '<div><label for="md">Day</label><select id="md" data-msg="day">' + [1, 2, 3, 4, 5].map(function (d) { return opt(d, 'Day ' + d + ': ' + h(E.dayDef(st(), d).theme), m.day); }).join('') + '</select></div>' +
      '<div><label for="mf">Written for</label><select id="mf" data-msg="fmt">' + opt('discord', 'Discord (local times, @mentions)', m.fmt) + opt('game', 'Game chat or mail (UTC, plain text)', m.fmt) + '</select></div></div>' +
      '<label for="mx">Message text (you can edit it)</label><textarea id="mx" data-msg="text">' + h(m.text) + '</textarea>' +
      '<p class="sub" id="mcount">' + mcount(m.text) + '</p>' +
      '<div class="btns"><button data-act="msgCopy" class="primary">Copy</button>' +
      (off ? '<button data-act="msgPost"' + (hook ? '' : ' disabled') + '>Post to Discord</button>' : '') + '</div>' +
      (off && !hook ? '<p class="sub">To post straight to Discord, add your channel\'s webhook link on the Officers tab.</p>' : '') +
      (m.fmt === 'discord' ? '<p class="sub">In Discord, each time shows in the reader\'s own time zone. Members who saved a Discord user ID get an @mention.</p>' : '') + '</div>';
  }
  function postDiscord(text) {
    var hook = S.admin.webhook;
    if (!hook) return Promise.reject(new Error('no webhook'));
    var chunks = [], cur = '';
    text.split('\n').forEach(function (line) {
      if ((cur + '\n' + line).length > 1900) { chunks.push(cur); cur = line.slice(0, 1900); } else cur = cur ? cur + '\n' + line : line;
    });
    if (cur) chunks.push(cur);
    return chunks.reduce(function (pr, c) {
      return pr.then(function () {
        return fetch(hook, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: c, allowed_mentions: { parse: ['users'] } }) })
          .then(function (r) { if (!r.ok) throw new Error('Discord said ' + r.status); });
      });
    }, Promise.resolve());
  }

  // ---------- Officers ----------
  function getCfg() { var b = JSON.stringify(st()); if (!ui.cfg || (b !== ui.cfgBase && JSON.stringify(ui.cfg) === ui.cfgBase)) { ui.cfg = JSON.parse(b); ui.cfgBase = b; } return ui.cfg; }
  function vAdmin() {
    if (!isOfficer()) return '<div class="card">Officers only.</div>';
    var c = getCfg(), html = '';
    function opt(v, l, cur) { return '<option value="' + v + '"' + (String(cur) === String(v) ? ' selected' : '') + '>' + l + '</option>'; }
    function kinds(cur) { return opt('', 'none', cur) + opt('construction', 'construction', cur) + opt('research', 'research', cur) + opt('training', 'training', cur); }
    html += '<div class="card"><h2>Share with your kingdom</h2><input readonly aria-label="Signup link" value="' + h(shareLink()) + '"><div class="btns"><button class="small" data-act="copyLink">Copy link</button></div>' +
      (store.live ? '' : '<div class="note warn">This copy is not shared yet: everything is saved on this device only. It becomes a live shared list once the Firebase settings are added to config.js.</div>') + '</div>';

    html += '<div class="card"><h2>Kingdom settings</h2><div class="row">' +
      '<div><label for="c1">Kingdom name</label><input id="c1" data-cfg="name" maxlength="30" value="' + h(c.name) + '"></div>' +
      '<div><label for="c2">Prep Day 1 date (UTC)</label><input id="c2" data-cfg="kvkStart" type="date" value="' + new Date(E.num(c.kvkStart)).toISOString().slice(0, 10) + '"></div></div><div class="row">' +
      '<div><label for="c3">Slot length</label><select id="c3" data-cfg="slotMinutes">' + [15, 20, 30, 60, 120].map(function (x) { return opt(x, x + ' minutes', c.slotMinutes); }).join('') + '</select></div>' +
      '<div><label for="c4">Slots per member, per position</label><select id="c4" data-cfg="slotsPerMember">' + [1, 2, 3, 4].map(function (x) { return opt(x, x, c.slotsPerMember); }).join('') + '</select></div>' +
      '<div><label for="c5">Rank contested slots by</label><select id="c5" data-cfg="rankMode">' + opt('gain', 'Extra points from the buff', c.rankMode) + opt('total', 'Total planned points that day', c.rankMode) + '</select></div></div>' +
      '<h3>Castle positions</h3><p class="sub">Use the names and buff sizes shown in your King\'s Castle. Days: which prep days the position is handed out, for example 1 or 1,5.</p>';
    E.arr(c.positions).forEach(function (p, i) {
      html += '<div class="row" style="border-top:1px solid var(--line);padding-top:6px;margin-top:8px"><div style="flex:2 1 180px"><label>Name</label><input data-pos-i="' + i + '" data-pf="name" maxlength="30" value="' + h(p.name) + '"></div>' +
        '<div><label>Speeds up</label><select data-pos-i="' + i + '" data-pf="kind">' + kinds(p.kind) + '</select></div>' +
        '<div style="flex:1 1 70px"><label>Buff %</label><input data-pos-i="' + i + '" data-pf="pct" type="number" min="0" step="any" inputmode="decimal" value="' + h(p.pct) + '"></div>' +
        '<div style="flex:1 1 70px"><label>Days</label><input data-pos-i="' + i + '" data-pf="days" maxlength="12" value="' + h(E.arr(p.days).join(',')) + '"></div>' +
        '<div style="flex:0 0 auto;align-self:flex-end"><button class="danger small" data-act="delPos" data-i="' + i + '" aria-label="Delete ' + h(p.name) + '">Delete</button></div></div>';
    });
    html += '<div class="btns"><button class="small" data-act="addPos">Add a position</button></div>';
    html += '<h3>Point values</h3><p class="sub">Typed in from the public KvK event tables. Check them against the event page in the game and fix any that differ. "Speeds up by" is the position buff that helps that work get done.</p>';
    E.arr(c.days).forEach(function (dd, di) {
      html += '<details><summary>Day ' + h(dd.n) + ': ' + h(dd.theme) + '</summary><label>Day theme</label><input data-day-i="' + di + '" data-df="theme" maxlength="30" value="' + h(dd.theme) + '">';
      E.arr(dd.tasks).forEach(function (t, ti) {
        html += '<div class="row"><div style="flex:2 1 160px"><label>Item</label><input data-day-i="' + di + '" data-task-i="' + ti + '" data-tf2="label" maxlength="40" value="' + h(t.label) + '"></div>' +
          (t.troops ? '<div><label>Points</label><input disabled value="by tier"></div>' : '<div><label>Points each</label><input data-day-i="' + di + '" data-task-i="' + ti + '" data-tf2="pts" type="number" min="0" step="any" inputmode="decimal" value="' + h(t.pts) + '"></div>') +
          '<div><label>Speeds up by</label><select data-day-i="' + di + '" data-task-i="' + ti + '" data-tf2="kind">' + kinds(t.kind) + '</select></div></div>';
      });
      html += '</details>';
    });
    html += '<div class="btns"><button class="primary" data-act="saveCfg">Save settings</button><button data-act="resetCfg">Undo my changes</button></div></div>';

    html += '<div class="card"><h2>Discord</h2><label for="wh">Channel webhook link (only officers can see it)</label><input id="wh" type="password" autocomplete="off" placeholder="https://discord.com/api/webhooks/…" value="' + h(S.admin.webhook || '') + '">' +
      '<details><summary>How to get a webhook link</summary><p class="sub">In Discord, open the channel\'s settings → Integrations → Webhooks → New Webhook → Copy Webhook URL. Anyone with this link can post in that channel, so only share it with officers.</p></details>' +
      '<div class="btns"><button class="small" data-act="saveHook">Save link</button><button class="small" data-act="testHook"' + (S.admin.webhook ? '' : ' disabled') + '>Send a test post</button></div>' +
      '<h3>Slot reminders</h3><label style="display:flex;gap:10px;align-items:center;color:var(--ink)"><input type="checkbox" id="auto" style="width:24px;min-height:24px"' + (localStorage.getItem('kvk-auto-' + code) === '1' ? ' checked' : '') + '> Post a Discord reminder before each slot while this page is open on this device</label>' +
      '<div class="row"><div><label for="c6">Minutes before the slot</label><select id="c6" data-cfg="remindMinutes">' + [5, 10, 15, 30].map(function (x) { return opt(x, x, c.remindMinutes); }).join('') + '</select></div></div>' +
      '<p class="sub">One officer should leave this page open on a computer during prep days. Each reminder is sent once, even if two officers have it on.</p></div>';

    var ms = Object.keys(S.members).sort(function (a, b) { return mname(a).localeCompare(mname(b)); });
    html += '<div class="card"><h2>Members (' + ms.length + ')</h2><div class="scroll"><table><tr><th>Member</th><th>Days signed up</th><th></th></tr>' + ms.map(function (u) {
      var days = [1, 2, 3, 4, 5].filter(function (d) { return (S.signups[d] || {})[u]; }), offc = S.officers[u] === true, own = S.owner === u;
      return '<tr><td>' + h(mname(u)) + (own ? '<span class="tag gold">lead officer</span>' : offc ? '<span class="tag gold">officer</span>' : '') + (member(u).proxy ? '<span class="tag">added by hand</span>' : '') + (ms.some(function (o) { return o !== u && sameName(member(o).name, member(u).name); }) ? '<span class="tag" style="color:var(--bad)">name is on the list twice</span>' : '') + '</td><td>' + (days.join(', ') || '<span class="mute">none</span>') + '</td><td><div class="btns" style="margin:0">' +
        (u !== me ? '<button class="small" data-act="actAs" data-u="' + h(u) + '">Fill in for them</button>' : '') +
        (isOwner() && !own && !member(u).proxy ? '<button class="small" data-act="officer" data-u="' + h(u) + '">' + (offc ? 'Remove officer' : 'Make officer') + '</button>' : '') +
        (u !== me && !own ? '<button class="small danger" data-act="delMember" data-u="' + h(u) + '">Remove</button>' : '') + '</div></td></tr>';
    }).join('') + '</table></div>' +
      '<h3>Add a member by hand</h3><p class="sub">For members who won\'t use the page. Add them, then use Fill in for them.</p><div class="row"><input id="nmName" maxlength="24" placeholder="Name in the game" aria-label="Name in the game" autocomplete="off"><input id="nmTag" maxlength="5" placeholder="Tag" aria-label="Alliance tag" autocomplete="off" style="flex:0 1 90px"><button class="small" style="flex:0 0 auto" data-act="addMember">Add</button></div>' +
      '<div class="btns"><button class="small" data-act="backup">Download a backup</button></div></div>';
    return html;
  }

  // ---------- reminders ----------
  function tick() {
    if (!S.settings) return;
    var lead = (E.num(st().remindMinutes) || 10) * 60000, now = Date.now();
    mySlots(me).forEach(function (s) {
      var k = 'kvk-n-' + code + '-' + s.d + '-' + s.p + '-' + s.i;
      if (s.at > now && s.at - now <= lead && !localStorage.getItem(k)) {
        localStorage.setItem(k, '1');
        var text = 'Your ' + posById(s.p).name + ' slot starts at ' + local(s.at) + ' (' + utc(s.at) + ' UTC).';
        toast(text);
        try { if ('Notification' in window && Notification.permission === 'granted') new Notification('KvK slot coming up', { body: text }); } catch (e) { /* some phones only allow alerts from installed apps */ }
      }
    });
    if (isOfficer() && S.admin.webhook && localStorage.getItem('kvk-auto-' + code) === '1') {
      Object.keys(S.assign).forEach(function (d) {
        Object.keys(S.assign[d] || {}).forEach(function (p) {
          var map = S.assign[d][p] || {};
          Object.keys(map).forEach(function (i) {
            var at = slotStart(Number(d), Number(i));
            if (at <= now || at - now > lead || ((S.sent[d] || {})[p] || {})[i]) return;
            var next = map[Number(i) + 1];
            save('sent/' + d + '/' + p + '/' + i, Date.now()).then(function () {
              return postDiscord('⏰ ' + mention(map[i], 'discord') + ' your **' + posById(p).name + '** slot starts <t:' + Math.floor(at / 1000) + ':R> (' + utc(at) + ' UTC).' + (next ? ' Next up after that: ' + mention(next, 'discord') + '.' : ''));
            }).catch(function () {});
          });
        });
      });
    }
    if (ui.tab === 'signup') render();
  }

  // ---------- events ----------
  $('tabs').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-tab]'); if (!b) return;
    ui.tab = b.dataset.tab; if (ui.tab === 'msg' && ui.msg.type !== 'custom') { ui.msg.day = ui.day; makeMsg(); } render(true); window.scrollTo(0, 0);
  });
  main.addEventListener('focusout', function () { setTimeout(function () { if (ui.pending) render(); }, 60); });

  main.addEventListener('input', function (e) {
    var t = e.target, ds = t.dataset;
    if (ds.dhm) { var d3 = getDraft(ui.day), p3 = dhmParts(d3, ds.dhm); p3[ds.part] = t.value; d3.plan[ds.dhm] = Math.round((E.num(p3.d) * 24 + E.num(p3.h) + E.num(p3.m) / 60) * 10000) / 10000; d3.dirty = true; liveTotals(); }
    if (ds.plan) { var dr = getDraft(ui.day); dr.plan[ds.plan] = ds.plan === 'troopTier' ? Number(t.value) || null : E.num(t.value); dr.dirty = true; liveTotals(); }
    else if (ds.prof) getProf()[ds.prof] = t.value;
    else if (ds.rally) getRally()[ds.rally] = t.value;
    else if (ds.msg === 'text') { ui.msg.text = t.value; var mc = $('mcount'); if (mc) mc.innerHTML = mcount(t.value); }
    else if (ds.cfg) { var c = getCfg(); c[ds.cfg] = ds.cfg === 'name' || ds.cfg === 'rankMode' ? t.value : (ds.cfg === 'kvkStart' ? (Date.parse(t.value + 'T00:00:00Z') || c.kvkStart) : Number(t.value)); }
    else if (ds.pf) { var p = getCfg().positions[ds.posI]; p[ds.pf] = ds.pf === 'pct' ? E.num(t.value) : ds.pf === 'days' ? t.value.split(/[^0-9]+/).map(Number).filter(function (x) { return x >= 1 && x <= 5; }) : t.value; }
    else if (ds.df) getCfg().days[ds.dayI][ds.df] = t.value;
    else if (ds.tf2) { var tk = getCfg().days[ds.dayI].tasks[ds.taskI]; tk[ds.tf2] = ds.tf2 === 'pts' ? E.num(t.value) : t.value; }
  });

  main.addEventListener('change', function (e) {
    var t = e.target, ds = t.dataset;
    if (ds.msg && ds.msg !== 'text') { ui.msg[ds.msg] = t.value; makeMsg(); render(true); }
    else if (ds.pin !== undefined) { save('pins/' + ui.day + '/' + ds.pos + '/' + ds.pin, t.value || null).then(function () { render(true); }); }
    else if (ds.team && ds.tf) { save('rally/teams/' + ds.team + '/' + ds.tf, t.value || null).then(function () { render(true); }); }
    else if (ds.addjoin && t.value) { save('rally/teams/' + ds.addjoin + '/joiners/' + t.value, true).then(function () { render(true); }); }
    else if (t.id === 'auto') { localStorage.setItem('kvk-auto-' + code, t.checked ? '1' : '0'); toast(t.checked ? 'Reminders on for this device.' : 'Reminders off.'); }
  });

  main.addEventListener('click', function (e) {
    var dayB = e.target.closest('button[data-day]');
    if (dayB) { ui.day = Number(dayB.dataset.day); return render(true); }
    var b = e.target.closest('button[data-act]'); if (!b) return;
    var a = b.dataset.act, d = ui.day, u = uid(), dr;
    if (a === 'setup') {
      save('owner', me).then(function () { return save('settings', E.defaultSettings()); }).then(function () { ui.tab = 'admin'; toast('Kingdom set up. Check the settings, then share the link.'); render(true); });
    } else if (a === 'tz') { localStorage.setItem('kvk-tz', b.dataset.tz); render(true); }
    else if (a === 'actStop') { ui.act = null; render(true); }
    else if (a === 'saveProf') {
      var pr = getProf(), nm = pr.name.trim();
      if (!nm) return toast('Type the name you use in the game.');
      if (pr.discord && !/^\d{15,20}$/.test(pr.discord.trim())) return toast('A Discord user ID is 15 to 20 digits. Leave it empty if unsure.');
      var same = Object.keys(S.members).filter(function (o) { return o !== u && sameName(S.members[o].name, nm); });
      if (same.length && !member(u).name && !confirm('"' + nm + '" is already on the list. If that is you on another phone or browser, your signups stay with that one: tap Cancel and use it, or ask an officer to remove the old entry. Save as a second entry anyway?')) return;
      var m = clone(member(u)); m.name = nm.slice(0, 24); m.tag = pr.tag.trim().slice(0, 5); m.discord = pr.discord.trim(); m.t = m.t || Date.now();
      save('members/' + u, m).then(function () { toast('Details saved.'); render(true); });
    } else if (a === 'notif') { Notification.requestPermission().then(function () { render(true); }); }
    else if (a === 'wantToggle') { dr = getDraft(d); if (dr.want[b.dataset.pos]) delete dr.want[b.dataset.pos]; else dr.want[b.dataset.pos] = []; dr.dirty = true; render(true); }
    else if (a === 'slot') {
      dr = getDraft(d); var list = dr.want[b.dataset.pos] || (dr.want[b.dataset.pos] = []), i = Number(b.dataset.slot), k = list.indexOf(i);
      if (k >= 0) list.splice(k, 1); else list.push(i);
      dr.dirty = true; render(true);
    } else if (a === 'saveSignup') {
      if (!member(u).name) return toast('Save your name first (top of this page).');
      dr = getDraft(d);
      var want = {}, empty = false;
      Object.keys(dr.want).forEach(function (p) { if (positionsOn(d).some(function (x) { return x.id === p; })) { want[p] = { slots: dr.want[p].slice().sort(function (x, y) { return x - y; }) }; if (!dr.want[p].length) empty = true; } });
      if (empty) return toast('Pick at least one time for the position, or tap "I want this position" again to turn it off.');
      var old = (S.signups[d] || {})[u] || {}, plan = {};
      Object.keys(dr.plan).forEach(function (k2) { if (dr.plan[k2]) plan[k2] = dr.plan[k2]; });
      save('signups/' + d + '/' + u, { plan: plan, want: want, t: old.t || Date.now() }).then(function () { delete ui.draft[u + ':' + d]; toast('Day ' + d + ' signup saved.'); render(true); });
    } else if (a === 'delSignup') {
      if (!confirm('Remove this Day ' + d + ' signup?')) return;
      save('signups/' + d + '/' + u, null).then(function () { delete ui.draft[u + ':' + d]; toast('Signup removed.'); render(true); });
    } else if (a === 'showAll') { ui.showAll[b.dataset.key] = !ui.showAll[b.dataset.key]; render(true); }
    else if (a === 'publish') {
      var pos = posById(b.dataset.pos), map = slotMap(computed(d, pos));
      save('assign/' + d + '/' + pos.id, Object.keys(map).length ? map : null).then(function () { toast('Published. Members can see it now.'); render(true); });
    } else if (a === 'unpublish') { save('assign/' + d + '/' + b.dataset.pos, null).then(function () { toast('Unpublished.'); render(true); }); }
    else if (a === 'saveRally') {
      if (!member(u).name) return toast('Save your name first, on the Sign up tab.');
      var r = getRally();
      if (/lead|both/.test(r.role) && !E.num(r.cap)) return toast('Rally leads: type your rally capacity.');
      if (r.role && !E.num(r.march)) return toast('Type your march size.');
      save('rally/pool/' + u, r.role ? { role: r.role, cap: E.num(r.cap), march: E.num(r.march), troop: r.troop, hero: r.hero.slice(0, 30), hours: r.hours.slice(0, 40), tc: Math.min(99, Math.round(E.num(r.tc))), tier: Math.min(11, Math.round(E.num(r.tier))) } : null).then(function () { toast('Rally info saved.'); render(true); });
    } else if (a === 'buildTeams') {
      var leads = [], joins = [];
      Object.keys(S.pool).forEach(function (x) {
        var q = S.pool[x]; if (!q.role || inTeam(x)) return;
        if (q.role === 'lead' || q.role === 'both') leads.push({ uid: x, cap: q.cap, march: q.march }); else joins.push({ uid: x, march: q.march });
      });
      if (!leads.length && !joins.length) return toast('Everyone available is already on a team.');
      if (!leads.length) return toast('No free rally leads. Add joiners to a team by hand.');
      var res = E.buildTeams(leads, joins), base = Object.keys(S.teams).length, all = clone(S.teams) || {};
      res.teams.forEach(function (t, i2) {
        var js = {}; t.joiners.forEach(function (x) { js[x] = true; });
        all['t' + Date.now().toString(36) + i2] = { n: base + i2 + 1, name: 'Rally ' + (base + i2 + 1), type: i2 % 2 ? 'Garrison' : 'Attack', target: 'Castle', lead: t.lead, joiners: js, note: '' };
      });
      save('rally/teams', all).then(function () { toast(res.teams.length + ' team' + (res.teams.length > 1 ? 's' : '') + ' built.' + (res.left.length ? ' ' + res.left.length + ' joiner' + (res.left.length > 1 ? 's' : '') + ' did not fit.' : '')); render(true); });
    } else if (a === 'addTeam') {
      var nn = Object.keys(S.teams).length + 1;
      save('rally/teams/t' + Date.now().toString(36), { n: nn, name: 'Rally ' + nn, type: 'Attack', target: 'Castle', lead: '', note: '' }).then(function () { render(true); });
    } else if (a === 'delTeam') { if (confirm('Delete this team?')) save('rally/teams/' + b.dataset.team, null).then(function () { render(true); }); }
    else if (a === 'rmJoin') { save('rally/teams/' + b.dataset.team + '/joiners/' + b.dataset.u, null).then(function () { render(true); }); }
    else if (a === 'msgCopy') {
      var text = ui.msg.text;
      (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { toast('Copied.'); }, function () { var x = $('mx'); x.focus(); x.select(); toast('Select all and copy.'); });
    } else if (a === 'msgPost') {
      if (!ui.msg.text.trim()) return toast('The message is empty.');
      if (!confirm('Post this message to your Discord channel?')) return;
      postDiscord(ui.msg.text).then(function () { toast('Posted to Discord.'); }, function (err) { toast('Could not post. ' + (err && err.message || '')); });
    } else if (a === 'copyLink') { navigator.clipboard.writeText(shareLink()).then(function () { toast('Link copied.'); }, function () { toast('Copy it from the box.'); }); }
    else if (a === 'addPos') { getCfg().positions = E.arr(getCfg().positions); getCfg().positions.push({ id: 'p' + Date.now().toString(36), name: 'New position', kind: 'construction', pct: 10, days: [1] }); render(true); }
    else if (a === 'delPos') { getCfg().positions = E.arr(getCfg().positions); getCfg().positions.splice(Number(b.dataset.i), 1); render(true); }
    else if (a === 'saveCfg') {
      if (Number(getCfg().slotMinutes) !== Number(st().slotMinutes) && (Object.keys(S.signups).length || Object.keys(S.assign).length) && !confirm('Changing the slot length moves every time that members already picked, and every published slot. Only do this before signups start. Change it anyway?')) return;
      save('settings', getCfg()).then(function () { ui.cfg = null; ui.draft = {}; toast('Settings saved.'); render(true); });
    }
    else if (a === 'resetCfg') { ui.cfg = null; render(true); }
    else if (a === 'saveHook') {
      var v = $('wh').value.trim();
      if (v && !/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(v)) return toast('That does not look like a Discord webhook link.');
      save('admin/webhook', v || null).then(function () { toast(v ? 'Webhook saved.' : 'Webhook removed.'); render(true); });
    } else if (a === 'testHook') { postDiscord('✅ KvK Signup is connected to this channel.').then(function () { toast('Test post sent.'); }, function (err) { toast('Could not post. ' + (err && err.message || '')); }); }
    else if (a === 'actAs') { ui.act = b.dataset.u; ui.tab = 'signup'; render(true); window.scrollTo(0, 0); }
    else if (a === 'officer') { save('officers/' + b.dataset.u, S.officers[b.dataset.u] === true ? null : true).then(function () { render(true); }); }
    else if (a === 'delMember') {
      var x = b.dataset.u;
      if (!confirm('Remove ' + mname(x) + ' and their signups?')) return;
      var jobs = [save('members/' + x, null), save('rally/pool/' + x, null)];
      if (S.officers[x] && isOwner()) jobs.push(save('officers/' + x, null));
      [1, 2, 3, 4, 5].forEach(function (dd) { if ((S.signups[dd] || {})[x]) jobs.push(save('signups/' + dd + '/' + x, null)); });
      Object.keys(S.teams).forEach(function (t) { if ((S.teams[t].joiners || {})[x]) jobs.push(save('rally/teams/' + t + '/joiners/' + x, null)); if (S.teams[t].lead === x) jobs.push(save('rally/teams/' + t + '/lead', null)); });
      Promise.all(jobs).then(function () { toast('Removed.'); render(true); });
    } else if (a === 'addMember') {
      var nm2 = $('nmName').value.trim(); if (!nm2) return toast('Type their name.');
      save('members/m' + Date.now().toString(36), { name: nm2.slice(0, 24), tag: $('nmTag').value.trim().slice(0, 5), proxy: true, t: Date.now() }).then(function () { toast('Added.'); render(true); });
    } else if (a === 'backup') {
      var data = { settings: S.settings, members: S.members, signups: S.signups, assign: S.assign, pins: S.pins, rally: { pool: S.pool, teams: S.teams } };
      var el = document.createElement('a'); el.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' })); el.download = 'kvk-' + code + '-backup.json'; el.click();
    }
  });

  start();
})();
