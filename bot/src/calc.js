/* Kingshot calculators as pop-up forms: /calc shows the menu; /gear, /charms, /pets and /herogear open their form directly.
   Every calculator works the same way: a short form → a private answer → buttons to add materials, change numbers or show everyone.
   Nothing is stored. The numbers a person typed travel inside the buttons (custom_id, at most 100 characters):
     "c:<action>:<calculator>:<form values>:<materials>", values in base 36 joined by "."
   Cost tables: calcdata.js and gear.js. KvK points: Kingdom of Power prep scoring (kingshot.net, December 2026). */
import { BUILDINGS, CHARM, GEAR_XP, PETS, PET_FOOD, PET_KIND, PROMOTIONS, SHARDS, TROOPS, VIP } from './calcdata.js';
import { MAX_INF, PICK, gearAnswer, million, num } from './gear.js';

const EPHEMERAL = 64, COLOR = 0x5865f2;
const ADMIN = 8n, MANAGE_GUILD = 0x20n, SEND = 0x800n, MANAGE_EVENTS = 1n << 33n;
const TG9_OPENS = Date.UTC(2027, 1, 15);   // Truegold 9 and 10 in kingdom 174: an estimate

const NOT_SURE = 1;                        // the /gear answer then goes by the player's own Infusion level

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, k) => a + k);
const levels = (a, b, word) => range(a, b).map((n) => [word + n, n]);
const plural = (n, one, many) => num(n) + ' ' + (n === 1 ? one : many || one + 's');
const pct = (x) => '+' + (Math.round(x * 100) / 100) + '%';
const days = (h) => (h >= 48 ? (Math.round(h / 2.4) / 10) + ' days' : (Math.round(h * 10) / 10) + ' hours');

/* A calculator: fields for the form (pick: a menu; otherwise a number box), mats (materials it needs), and solve(values, now), which returns
   { error } or { title, steps: [{cost, pts, at}], gain, day, notes, noReach }. Steps run in the order the game asks for them. */
export const CALCS = {
  gear: {
    emoji: '⚔️', name: 'Governor gear', mats: ['Satin', 'Gilded Threads', 'Artisan\'s Vision'],
    fields: [
      { label: 'Your gear tier now', pick: PICK.map((n, v) => [n, v]) },
      { label: 'Stars on it now', pick: levels(0, 3, '').map(([n, v]) => [n + (v === 1 ? ' star' : ' stars'), v]) },
      { label: 'Infusion level now', hint: '0 if you have not started', min: 0, max: MAX_INF, start: 0 },
      { label: 'Infusion open in my kingdom', pick: [['Not sure', NOT_SURE], ['Not open yet', 0]].concat([50, 60, 70, 80].map((n) => ['Up to level ' + n, n])), start: NOT_SURE, empty: true }   // empty: answers from before this question still work
    ],
    answer: (v, have, now) => gearAnswer(v[0], v[1], v[2], have, now, v[3] === NOT_SURE ? null : v[3])
  },
  charms: {
    emoji: '💎', name: 'Charms', mats: ['Charm Guides', 'Charm Designs'],
    fields: [
      { label: 'Charm level now', pick: levels(0, 21, 'Level ').map(([n, v]) => [v ? n : 'Not owned yet', v]) },
      { label: 'Charm level you want', pick: levels(1, 22, 'Level ') },
      { label: 'How many charms?', hint: '3 on each gear piece, 18 in all', min: 1, max: 18, start: 18 }
    ],
    solve([a, b, n]) {
      if (b <= a) return { error: 'The level you want must be higher than your level now.' };
      const steps = [];
      for (let l = a + 1; l <= b; l++) for (let k = 1; k <= n; k++) {
        steps.push({ cost: CHARM[l - 1].slice(0, 2), pts: (CHARM[l - 1][3] - (l > 1 ? CHARM[l - 2][3] : 0)) * 70,
          at: k === n ? (n === 1 ? 'level ' + l : 'all ' + n + ' at level ' + l) : k + ' at level ' + l + ', ' + (n - k) + (l > 1 ? ' at level ' + (l - 1) : ' not owned yet') });
      }
      return { title: (n === 1 ? '1 charm' : n + ' charms') + ': level ' + a + ' → ' + b, steps, day: '1, 3 or 4',
        gain: pct(CHARM[b - 1][2] - (a ? CHARM[a - 1][2] : 0)) + ' lethality and health per charm', notes: ['Leftovers may still buy the small steps between levels.'] };
    }
  },
  pets: {
    emoji: '🐾', name: 'Pets', mats: ['Pet Food', 'Growth Manuals', 'Nutrient Potions', 'Promotion Medallions'],
    fields: [
      { label: 'Which pet?', pick: PETS.map((p, i) => [p[0], i]) },
      { label: 'Pet level now', min: 1, max: 100 },
      { label: 'At 10, 20, 30…: already advanced?', hint: 'Pick No if your level does not end in 0', pick: [['No, not yet', 0], ['Yes, already advanced', 1]], start: 0 },
      { label: 'Pet level you want', hint: 'Leave empty for the highest level', min: 2, max: 100, empty: true }
    ],
    solve([p, a, done, want]) {
      const [name, kind] = PETS[p], K = PET_KIND[kind], b = want == null ? K.max : want;
      if (a > K.max || b > K.max) return { error: name + ' stops at level ' + K.max + '.' };
      const adv = Math.floor(a / 10) - (a % 10 === 0 && a && !done ? 1 : 0), goalAdv = Math.floor(b / 10), steps = [];
      if (b < a || (b === a && adv >= goalAdv)) return { error: 'The level you want must be higher than your level now.' };
      const food = (l) => (K.food ? K.food[l - 2] : Math.round(PET_FOOD[l - 2] * K.share));
      const advance = (k) => steps.push({ cost: [0].concat(K.adv[k - 1]), pts: 0, at: 'level ' + k * 10 + ', advanced' });
      if (a % 10 === 0 && adv < a / 10) advance(a / 10);
      for (let l = a + 1; l <= b; l++) { steps.push({ cost: [food(l), 0, 0, 0], pts: 0, at: 'level ' + l }); if (l % 10 === 0) advance(l / 10); }
      const stat = (l, k) => K.lv * l / K.max + (k ? K.av[k - 1] : 0);
      return { title: name + ': level ' + a + (a % 10 === 0 && adv === a / 10 ? ' (advanced)' : '') + ' → ' + b + (b % 10 === 0 ? ' (advanced)' : ''), steps,
        gain: pct(stat(b, goalAdv) - stat(a, adv)) + ' attack and defense for all squads', day: '3 or 5', noPoints: 'Pet advancements score' };
    }
  },
  herogear: {
    emoji: '🛡️', name: 'Hero gear', mats: ['Enhancement XP', 'Forgehammers', 'Mithril', 'Mythic gear'],
    fields: [
      { label: 'Enhancement level now', min: 0, max: 200 }, { label: 'Enhancement level you want', min: 0, max: 200 },
      { label: 'Mastery level now', min: 0, max: 20, start: 0 }, { label: 'Mastery level you want', min: 0, max: 20 },
      { label: 'How many pieces?', min: 1, max: 12, start: 1 }
    ],
    solve([a, b, m, w, n]) {
      if (b < a || w < m || (a === b && m === w)) return { error: 'What you want must be higher than what you have now.' };
      const cost = [0, 0, 0, 0], notes = [];
      for (let l = a; l < b; l++) cost[0] += GEAR_XP[l];
      for (let l = m + 1; l <= w; l++) { cost[1] += 10 * l; cost[3] += Math.max(0, l - 10); }
      let gate = 0;
      PROMOTIONS.forEach(([at, mith, gear, mastery]) => { if (at > a && at <= b) { cost[2] += mith; cost[3] += gear; if (mastery > w) gate = mastery; } });
      if (gate) notes.push('⚠️ Enhancement ' + b + ' needs Mastery ' + gate + ' first.');
      if (w > m && b < 20) notes.push('⚠️ Mastery needs Enhancement 20 first.');
      if (w > 0 && !m) notes.push('Mastery needs Mythic gear and Town Center 20.');
      const stat = (e, x) => (e <= 100 ? 15 + 0.35 * e : 50 + 0.5 * (e - 100)) * (1 + x / 10);
      return { title: 'Hero gear' + (n > 1 ? ' × ' + n : '') + ': +' + a + ' → +' + b + ', Mastery ' + m + ' → ' + w, notes, noReach: true,
        steps: [{ cost: cost.map((x) => x * n), pts: (cost[1] * 4000 + cost[2] * 40000) * n }], day: '4 or 5',
        gain: pct(stat(b, w) - stat(a, m)) + ' lethality or health per piece' };
    }
  },
  shards: {
    emoji: '⭐', name: 'Hero stars', mats: ['Hero shards'],
    fields: [
      { label: 'Hero quality', pick: [['Mythic', 3040], ['Epic', 1220], ['Rare', 350]], start: 3040 },
      { label: 'Full stars now', pick: levels(0, 4, '').map(([n, v]) => [n + (v === 1 ? ' star' : ' stars'), v]) },
      { label: 'Small steps done toward the next star', hint: 'Each star has 6 small steps', pick: levels(0, 5, '').map(([n, v]) => [n + ' of 6', v]), start: 0 },
      { label: 'Stars you want', pick: levels(1, 5, '').map(([n, v]) => [n + (v === 1 ? ' star' : ' stars'), v]), start: 5 }
    ],
    solve([worth, s, k, goal]) {
      const from = s * 6 + k, to = goal * 6;
      if (to <= from) return { error: 'The stars you want must be higher than your stars now.' };
      const at = (p) => plural(Math.floor(p / 6), 'star') + (p % 6 ? ' and ' + p % 6 + ' of 6 steps' : '');
      return { title: 'Hero: ' + at(from) + ' → ' + plural(goal, 'star'), day: '2 or 3', notes: ['Use the hero\'s own shards for points: general shards may not count.'],
        steps: range(from, to - 1).map((p) => ({ cost: [SHARDS[p]], pts: SHARDS[p] * worth, at: at(p + 1) })) };
    }
  },
  widgets: {
    emoji: '🔱', name: 'Hero widgets', mats: ['Widgets'],
    fields: [{ label: 'Exclusive gear level now', pick: levels(0, 9, 'Level ').map(([n, v]) => [v ? n : 'Not unlocked yet', v]) }, { label: 'Level you want', pick: levels(1, 10, 'Level '), start: 10 }],
    solve([a, b]) {
      if (b <= a) return { error: 'The level you want must be higher than your level now.' };
      return { title: 'Exclusive gear: level ' + a + ' → ' + b, day: '4 or 5', steps: range(a + 1, b).map((l) => ({ cost: [5 * l], pts: 40000 * l, at: 'level ' + l })), notes: a ? [] : ['Unlocking needs Town Center 15 and 1 star on the hero.'] };
    }
  },
  truegold: {
    emoji: '🏰', name: 'Truegold buildings', mats: ['Truegold', 'Tempered Truegold'],
    fields: [
      { label: 'Which building?', pick: [['Town Center', 0], ['Embassy', 1], ['Barracks', 2], ['Stable', 3], ['Range', 4], ['Infirmary', 5], ['Command Center', 6], ['War Academy', 7]] },
      { label: 'Truegold level now', pick: levels(0, 9, 'TG').map(([n, v]) => [v ? n : 'Level 30 (no Truegold yet)', v]) },
      { label: 'Small steps done toward the next TG', hint: 'TG8-2 means 2 steps done', pick: levels(0, 4, '').map(([n, v]) => [n + ' of 5', v]), start: 0 },
      { label: 'Truegold level you want', pick: levels(1, 10, 'TG') },
      { label: 'Your construction speed bonus %', hint: 'Leave empty to see the base time', min: 0, max: 1000, empty: true }
    ],
    solve([bd, tg, k, goal, speed], now) {
      const name = this.fields[0].pick[bd][0], T = BUILDINGS[['townCenter', 'embassy', 'barracks', 'stable', 'range', 'infirmary', 'commandCenter', 'warAcademy'][bd]];
      if (goal <= tg) return { error: 'The Truegold level you want must be higher than your level now.' };
      if (goal > T.length) return { error: 'I only have ' + name + ' costs up to TG' + T.length + '.' };
      if (!T[tg]) return { error: 'The War Academy starts at TG1.' };
      const steps = []; let hours = 0;
      for (let t = tg; t < goal; t++) for (let s = t === tg ? k : 0; s < 5; s++) {
        const r = T[t], c = s < 4 ? [r[0], r[1]] : [r[2], r[3]];
        hours += r[4]; steps.push({ cost: c, pts: c[0] * 2000 + c[1] * 30000, at: s < 4 ? (t ? 'TG' + t : 'Level 30') + ', ' + (s + 1) + ' of 5 steps' : 'TG' + (t + 1) });
      }
      const notes = ['⏱️ Build time: about ' + days(hours / (1 + (speed || 0) / 100)) + (speed ? ' with your +' + speed + '%' : ' before speed bonuses'), 'Other buildings may need upgrades first.'];
      if (goal > 8 && now < TG9_OPENS) notes.push('TG9 and TG10 should open here around <t:' + TG9_OPENS / 1000 + ':D> (estimate).');
      return { title: name + ': ' + (tg ? 'TG' + tg : 'level 30') + (k ? '-' + k : '') + ' → TG' + goal, steps, day: '1, 2 or 5', notes };
    }
  },
  masters: {
    emoji: '🎖️', name: 'Master emblems', mats: ['Master Emblems'],
    fields: [{ label: 'Master Research level now', min: 0, max: 999 }, { label: 'Master Research level you want', hint: 'The highest is 1000', min: 1, max: 1000 }],
    solve([a, b]) {
      if (b <= a) return { error: 'The level you want must be higher than your level now.' };
      const c = (l) => (l <= 200 ? 5 : l <= 400 ? 10 : l <= 600 ? 20 : l <= 800 ? 30 : 60);
      return { title: 'Master Research: level ' + num(a) + ' → ' + num(b), day: '2 or 3', steps: range(a + 1, b).map((l) => ({ cost: [c(l)], pts: c(l) * 6000, at: 'level ' + num(l) })) };
    }
  },
  troops: {
    emoji: '🪖', name: 'Train troops', mats: ['Hours of training speedups'],
    fields: [
      { label: 'Train new, or promote old troops?', pick: [['Train new troops', 0]].concat(range(1, 10).map((t) => ['Promote my T' + t + ' troops', t])), start: 0 },
      { label: 'Troop tier you want', pick: levels(1, 11, 'T') },
      { label: 'How many troops?', hint: 'For example 50000 or 50k', min: 1, max: 1e8 },
      { label: 'Your training speed bonus %', hint: 'Leave empty to see the base time', min: 0, max: 2000, empty: true }
    ],
    solve([f, t, n, speed]) {
      if (t <= f) return { error: 'The tier you want must be higher than the tier you promote.' };
      const [sec, pt] = TROOPS[t - 1], [sec0, pt0] = f ? TROOPS[f - 1] : [0, 0], each = (sec - sec0) / (1 + (speed || 0) / 100) / 3600;
      return { title: (f ? 'Promote ' + num(n) + ' T' + f + ' → T' + t : 'Train ' + num(n) + ' T' + t), day: '4', steps: [{ cost: [Math.ceil(each * n)], pts: (pt - pt0) * n }],
        reach: ([h]) => { const x = Math.min(n, Math.floor(h / each + 1e-9)); return x ? { at: num(x) + ' troops', pts: x * (pt - pt0) } : null; },
        notes: ['⏱️ That is ' + days(each * n) + ' in one camp' + (speed ? ' with your +' + speed + '%.' : ' before speed bonuses.'), 'Bread, wood, stone and iron are not counted here.'] };
    }
  },
  vip: {
    emoji: '👑', name: 'VIP', mats: ['VIP XP'],
    fields: [{ label: 'VIP level now', pick: levels(1, 11, 'VIP ') }, { label: 'VIP level you want', pick: levels(2, 12, 'VIP ') }, { label: 'XP already in this level', min: 0, max: 2400000, start: 0 }],
    solve([a, b, x]) {
      if (b <= a) return { error: 'The VIP level you want must be higher than your level now.' };
      if (x >= VIP[a - 1]) return { error: 'VIP ' + (a + 1) + ' only needs ' + num(VIP[a - 1]) + ' XP, so check the XP you typed.' };
      const steps = range(a + 1, b).map((l) => ({ cost: [VIP[l - 2] - (l === a + 1 ? x : 0)], pts: 0, at: 'VIP ' + l }));
      return { title: 'VIP ' + a + ' → ' + b, steps, notes: ['💠 With gems only: about ' + num(2 * steps.reduce((t, s) => t + s.cost[0], 0)) + ' gems.'] };
    }
  }
};
const SHORTCUTS = { gear: 'gear', charms: 'charms', pets: 'pets', herogear: 'herogear' };

export const CALC_COMMANDS = [
  { name: 'calc', description: 'Kingshot calculators: gear, charms, pets, hero gear, Truegold and more', contexts: [0],
    options: [{ type: 5, name: 'post', description: 'Officers: True posts the calculator menu here for everyone', required: false }] },
  { name: 'gear', description: 'Governor gear: buy the next star or the next Infusion level?', contexts: [0] },
  { name: 'charms', description: 'Governor charms: what the next levels cost and how far your materials go', contexts: [0] },
  { name: 'pets', description: 'Pets: food and materials to reach the level you want', contexts: [0] },
  { name: 'herogear', description: 'Hero gear: XP, Forgehammers, Mithril and Mythic gear you need', contexts: [0] }
];

// Digits typed on Arabic, Japanese and Chinese keyboards, and the Russian letters for thousand and million, as plain ones.
export const digits = (t) => String(t).normalize('NFKC').replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (c) => String(c.charCodeAt(0) & 15)).replace(/\u066b/g, '.').replace(/[\u066c\u060c\u3001]/g, ',').toLowerCase().replace(/к$/, 'k').replace(/м$/, 'm');
/* "600k", "1.2m", "1,2m", "600,000", "600.000", "600 000" and "1.500,5" → a whole number; null when it is not one.
   Many languages write 1.5 as 1,5. A comma or dot with three digits after it groups thousands; with fewer it is a decimal. With both, the last one is the decimal. */
export function amount(t, most = 1e9) {
  const m = /^([\d.,]+)([kmb]?)$/.exec(digits(t).replace(/[\s_%'’]/g, '')); if (!m) return null; let s = m[1]; const c = s.split(',').length - 1, d = s.split('.').length - 1;
  if (c && d) { const dot = s.lastIndexOf('.') > s.lastIndexOf(','); if ((dot ? d : c) > 1 || !(dot ? /^\d+(,\d{2,3})*,\d{3}\./ : /^\d+(\.\d{3})+,/).test(s)) return null; s = dot ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.'); }
  else if (c) s = /^\d+(,\d{2,3})*,\d{3}$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s) && !m[2]) s = s.replace(/\./g, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s) * ({ k: 1e3, m: 1e6, b: 1e9 }[m[2]] || 1); return n <= most ? Math.round(n) : null;
}

const pack = (a) => (a || []).map((x) => (x == null ? '' : x.toString(36))).join('.');
const unpack = (s, n) => { const p = String(s || '').split('.'); return Array.from({ length: n }, (_, k) => (/^[0-9a-z]{1,7}$/.test(p[k] || '') ? parseInt(p[k], 36) : null)); };
const cid = (act, id, v, h) => ['c', act, id, pack(v), h && h.some((x) => x != null) ? pack(h) : ''].join(':');

// ---------- what Discord shows ----------
const button = (label, emoji, custom_id, style) => ({ type: 2, style: style || 2, label, emoji: { name: emoji }, custom_id });
const rows = (b) => range(0, Math.ceil(b.length / 5) - 1).map((k) => ({ type: 1, components: b.slice(k * 5, k * 5 + 5) }));
const send = (title, lines, buttons, open) => ({ type: 4, data: { content: '', embeds: [{ color: COLOR, title: title.slice(0, 256), description: lines.join('\n').slice(0, 4000) }],
  components: rows(buttons), flags: open ? 0 : EPHEMERAL, allowed_mentions: { parse: [] } } });
const oops = (text) => ({ type: 4, data: { content: text, flags: EPHEMERAL, allowed_mentions: { parse: [] } } });
const menu = (open) => send('🧮 Kingshot calculators', ['Tap one, fill in the short form, and get your answer.', open ? 'Only you see your answer.' : 'Tip: `/gear`, `/charms`, `/pets` and `/herogear` open those forms right away.'],
  Object.keys(CALCS).map((id) => button(CALCS[id].name, CALCS[id].emoji, cid('open', id))), open);

// The form. "v" fills in what the person typed before.
export function form(id, v, have) {
  const c = CALCS[id];
  return { type: 9, data: { custom_id: cid('go', id, null, have), title: (c.name + ' calculator').slice(0, 45), components: c.fields.map((f, k) => {
    const now = v && v[k] != null ? v[k] : v && !f.pick ? null : f.start;
    const box = f.pick
      ? { type: 3, custom_id: 'f' + k, required: true, placeholder: 'Tap to choose', options: f.pick.map(([label, value]) => Object.assign({ label, value: String(value) }, value === now ? { default: true } : {})) }
      : Object.assign({ type: 4, custom_id: 'f' + k, style: 1, required: !f.empty, max_length: 15, placeholder: f.empty ? 'You can leave this empty' : f.min + ' to ' + num(f.max) }, now == null ? {} : { value: String(now) });
    return Object.assign({ type: 18, label: f.label, component: box }, f.hint ? { description: f.hint } : {});
  }) } };
}
const bag = (id, v, have) => ({ type: 9, data: { custom_id: cid('bag', id, v), title: 'What do you have?', components: CALCS[id].mats.map((m, k) => ({ type: 18, label: m, component:
  Object.assign({ type: 4, custom_id: 'f' + k, style: 1, required: false, max_length: 15, placeholder: 'For example 7000, 600k or 1.2m. Empty means 0.' }, have && have[k] != null ? { value: String(have[k]) } : {}) })) } });

// The answer to one filled-in form.
export function answer(id, v, have, now) {
  const c = CALCS[id], has = !!have && have.some((x) => x != null), H = has ? have.map((x) => x || 0) : null;
  now = now || Date.now();
  if (c.answer) return c.answer(v, H, now);
  const r = c.solve(v, now); if (r.error) return r;
  const need = c.mats.map((_, k) => r.steps.reduce((t, s) => t + s.cost[k], 0)), pts = r.steps.reduce((t, s) => t + s.pts, 0), L = ['**You need**'];
  const short = need.map((n, k) => (H ? Math.max(0, n - H[k]) : 0)), enough = H && short.every((x) => !x);
  need.forEach((n, k) => { if (n) L.push('• ' + c.mats[k] + ': **' + num(n) + '**' + (!H ? '' : short[k] ? ' · you have ' + num(H[k]) + ' · ❌ short **' + num(short[k]) + '**' : ' · ✅ enough')); });
  if (enough) L.push('', '🎉 **You can do this now!**');
  else if (H && !r.noReach) {
    let got = null;
    if (r.reach) got = r.reach(H);
    else { const left = H.slice(); let p = 0; for (const s of r.steps) { if (s.cost.some((x, k) => x > left[k])) break; s.cost.forEach((x, k) => { left[k] -= x; }); p += s.pts; got = { at: s.at, pts: p }; } }
    L.push('', got ? '🎒 **You can get to:** ' + got.at + (got.pts ? ' (about ' + million(got.pts) + ' KvK points)' : '') : '🎒 Not enough for the next step yet. Keep saving.');
  }
  L.push('');
  if (r.gain) L.push('📈 ' + r.gain);
  if (pts) L.push('🏆 KvK: about ' + million(pts) + ' points. Spend on **Day ' + r.day + '**.');
  else if (r.noPoints) L.push('🏆 ' + r.noPoints + ' in KvK on **Day ' + r.day + '**.');
  (r.notes || []).forEach((n) => L.push(n));
  return { title: r.title, lines: L };
}
const FOOT = '-# Fan-site numbers. Check the cost in the game before you spend.';
const shown = (id, v, have, now, open) => {
  const r = answer(id, v, have, now), c = CALCS[id];
  if (r.error) return send('⚠️ Check your numbers', [r.error], [button('Fix my numbers', '✏️', cid('edit', id, v, have), 1)]);
  const L = r.lines.slice(); while (L[L.length - 1] === '') L.pop();
  const full = have && have.some((x) => x != null);
  return send(c.emoji + ' ' + r.title, L.concat('', FOOT), open ? [button('Try it with my numbers', c.emoji, cid('open', id), 1)] : [
    button(full ? 'Change my materials' : 'Add my materials', '🎒', cid('mats', id, v, have), full ? 2 : 1), button('Change numbers', '✏️', cid('edit', id, v, have)),
    button('Show everyone', '📢', cid('show', id, v, have)), button('All calculators', '🧮', cid('menu', ''))], open);
};

// Values out of a filled-in form: { v } or { bad: [labels], v } with null for what could not be read.
function read(it, fields) {
  const got = {}; (it.data.components || []).forEach((x) => { const q = x.component || (x.components || [])[0] || {}; got[q.custom_id] = q.values ? q.values[0] : q.value; });
  const bad = [], v = fields.map((f, k) => {
    const t = String(got['f' + k] == null ? '' : got['f' + k]).trim();
    if (!t) { if (!f.empty) bad.push('**' + f.label + '** is empty.'); return null; }
    const n = f.pick ? Number(t) : amount(t);
    if (f.pick ? !f.pick.some((p) => p[1] === n) : n === null) { bad.push('**' + f.label + '**: I could not read that. Type a number like 7000 or 600k.'); return null; }
    if (!f.pick && (n < f.min || n > f.max)) { bad.push('**' + f.label + '** must be ' + num(f.min) + ' to ' + num(f.max) + '.'); return null; }
    return n;
  });
  return { v, bad };
}
const allowed = (it, bits) => { try { return !!(BigInt((it.member && it.member.permissions) || '0') & bits); } catch (e) { return false; } };
const complete = (id, v) => CALCS[id].fields.every((f, k) => (v[k] == null ? f.empty : f.pick ? f.pick.some((p) => p[1] === v[k]) : v[k] >= f.min && v[k] <= f.max));

export function handleCalc(it, now) {
  if (it.type === 2) {
    if (SHORTCUTS[it.data.name]) return form(SHORTCUTS[it.data.name]);
    if (it.data.name !== 'calc') return null;
    if (!((it.data.options || []).find((o) => o.name === 'post') || {}).value) return menu(false);
    return allowed(it, ADMIN | MANAGE_GUILD | MANAGE_EVENTS) ? menu(true) : oops('Only people with Manage Server or Manage Events can post the menu. `/calc` on its own works for everyone.');
  }
  const [c, act, id, a, b] = String((it.data && it.data.custom_id) || '').split(':');
  if (c !== 'c') return null;
  // On a private answer, the next step replaces it, so answers do not pile up. A menu everyone sees is never changed.
  const mine = !!(it.message && (it.message.flags & EPHEMERAL)), put = (r) => (mine && r.type === 4 ? Object.assign(r, { type: 7 }) : r);
  if (act === 'menu') return put(menu(false));
  if (!Object.prototype.hasOwnProperty.call(CALCS, id)) return null;
  const C = CALCS[id], v = unpack(a, C.fields.length), have = unpack(b, C.mats.length), had = have.some((x) => x != null) ? have : null;
  if (it.type === 5 && act === 'go') {
    const r = read(it, C.fields);
    if (r.bad.length) return put(send('⚠️ Check your numbers', r.bad, [button('Fix my numbers', '✏️', cid('edit', id, r.v, had), 1)]));
    return put(shown(id, r.v, had, now));
  }
  if (act === 'open') return form(id);
  if (act === 'edit') return form(id, v, had);
  if (!complete(id, v)) return oops('Those buttons are out of date. Run `/calc` again.');
  if (act === 'mats') return bag(id, v, had);
  if (it.type === 5 && act === 'bag') {
    const r = read(it, C.mats.map((m) => ({ label: m, min: 0, max: 1e9, empty: true })));
    if (r.bad.length) return put(send('⚠️ Check your materials', r.bad, [button('Fix my materials', '🎒', cid('mats', id, v, r.v), 1)]));
    return put(shown(id, v, r.v.map((x) => x || 0), now));
  }
  if (act === 'show') return allowed(it, ADMIN | SEND) ? shown(id, v, had, now, true) : oops('You cannot post in this channel, so I cannot show it to everyone here.');
  return null;
}
