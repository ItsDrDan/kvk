// Run: node test/test-calc.js   (forms, buttons and math of every calculator; no network; add SHOW=1 to print sample answers)
import { COMMANDS } from '../src/index.js';
import { CALCS, CALC_COMMANDS, amount, answer, form, handleCalc } from '../src/calc.js';
import { CHARM, GEAR_XP, SHARDS } from '../src/calcdata.js';

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'ok: ' : 'FAIL: ') + m); };
const NOW = Date.UTC(2026, 11, 28), text = (r) => r.error || r.title + '\n' + r.lines.join('\n');
const ask = (id, v, have) => text(answer(id, v, have || null, NOW));
const sum = (a) => a.reduce((x, y) => x + y, 0);

// ---------- costs, against totals the source pages state, or a hand count ----------
ok(sum(CHARM.map((c) => c[0])) === 10880 && sum(CHARM.map((c) => c[1])) === 19200, 'one charm to level 22: 10,880 Guides and 19,200 Designs');
ok(/36,450/.test(ask('charms', [0, 11, 18])) && /48,600/.test(ask('charms', [0, 11, 18])), 'all 18 charms to level 11: 36,450 and 48,600');
ok(/612,500 points|about 613,000 points/.test(ask('charms', [3, 4, 1])), 'one charm 3 → 4 is worth 8,750 score × 70');
const bear = ask('pets', [0, 1, 0, null]);
ok(/834,625/.test(bear) && /2,990/.test(bear) && /\*\*600\*\*/.test(bear) && /\*\*310\*\*/.test(bear) && /33\.\d+% attack/.test(bear), 'Mythic pet 1 → 100: 834,625 food, 2,990 / 600 / 310');
const adv = ask('pets', [0, 90, 0, 90]), food = ask('pets', [0, 90, 1, 100]);
ok(/585/.test(adv) && /115/.test(adv) && /\*\*80\*\*/.test(adv) && !/Pet Food/.test(adv), 'War Bear at 90, not advanced: 585 / 115 / 80 and no food');
ok(!/585/.test(food) && /730/.test(food) && /211,900|2\d\d,\d00/.test(food), 'already advanced at 90: only the level 100 advancement is left');
ok(/440/.test(ask('pets', [2, 80, 0, 80])) && /255/.test(ask('pets', [4, 70, 0, 70])) === false && /200/.test(ask('pets', [11, 60, 0, 60])) && /175/.test(ask('pets', [10, 60, 0, 60])), 'Lion, Cheetah and Lynx advancements match the game counts from Dec 2026');
ok(/stops at level 60/.test(ask('pets', [10, 65, 0, null])) && /must be higher/.test(ask('pets', [10, 60, 1, null])), 'refuses levels a pet cannot have, and a finished pet');
const hg = ask('herogear', [0, 200, 0, 20, 1]);
ok(/574,370/.test(hg) && /2,100/.test(hg) && /\*\*150\*\*/.test(hg) && /\*\*90\*\*/.test(hg) && GEAR_XP.length === 200, 'one gear piece to 200 and Mastery 20: 574,370 XP, 2,100 hammers, 150 Mithril, 55 + 35 Mythic gear');
ok(/\*\*550\*\*/.test(ask('herogear', [100, 100, 0, 10, 1])) && !/Mythic gear: \*\*/.test(ask('herogear', [100, 100, 0, 10, 1])) && /needs Mastery 12/.test(ask('herogear', [100, 140, 10, 11, 1])), 'Mastery 0 → 10 is 550 hammers; warns when Mastery is too low');
ok(sum(SHARDS) === 1065 && /1,065/.test(ask('shards', [3040, 0, 0, 5])) && /\*\*600\*\*/.test(ask('shards', [3040, 4, 0, 5])) && /3\.2 million/.test(ask('shards', [3040, 0, 0, 5])), 'hero 0 → 5 stars: 1,065 shards');
ok(/\*\*275\*\*/.test(ask('widgets', [0, 10])) && /2\.2 million/.test(ask('widgets', [0, 10])), 'exclusive gear 0 → 10: 275 widgets');
const tc = ask('truegold', [0, 0, 0, 10, null]), t8 = ask('truegold', [0, 8, 0, 10, 85]);
ok(/11,610/.test(tc) && /\*\*870\*\*/.test(tc) && /2,835/.test(t8) && /\*\*600\*\*/.test(t8), 'Town Center to TG10: 11,610 and 870; TG8 → TG10: 2,835 and 600');
const six = [0, 2, 3, 4].map((b) => ask('truegold', [b, 8, 0, 10, null])).concat(ask('truegold', [1, 8, 0, 9, null])).map((x) => ['Truegold: \\*\\*([\\d,]+)', 'Tempered Truegold: \\*\\*([\\d,]+)'].map((q) => Number(new RegExp('• ' + q).exec(x)[1].replace(/,/g, ''))));
ok(sum(six.map((x) => x[0])) === 6969 && sum(six.map((x) => x[1])) === 1441, 'TC, Barracks, Stable, Range to TG10 and Embassy to TG9: 6,969 and 1,441, as in the TG10 plan');
ok(/only have Infirmary costs up to TG8/.test(ask('truegold', [5, 8, 0, 9, null])) && /starts at TG1/.test(ask('truegold', [7, 0, 0, 2, null])), 'says what it has no costs for');
ok(/25,000/.test(ask('masters', [0, 1000])) && /10,000\*\*/.test(ask('masters', [0, 700])), 'Master Research 0 → 1000: 25,000 emblems; 0 → 700: 10,000');
ok(/\*\*50\*\*/.test(ask('troops', [0, 11, 1000, null])) && /75,000 points/.test(ask('troops', [0, 11, 1000, null])) && /15,000 points/.test(ask('troops', [10, 11, 1000, null])) && /get to:\*\* 500 troops/.test(ask('troops', [0, 11, 1000, null], [25])), 'T11: 180 s and 75 points each; promoting T10 scores the difference');
ok(/4,797,500/.test(ask('vip', [1, 12, 0])) === false && /4,800,000/.test(ask('vip', [1, 12, 0])) && /only needs/.test(ask('vip', [1, 3, 9999])), 'VIP 1 → 12: 4,800,000 XP');

// ---------- materials ----------
const ch = ask('charms', [11, 12, 18], [7803, 7429]);
ok(/get to:\*\* 12 at level 12, 6 at level 11/.test(ch) && /short \*\*2,637\*\*/.test(ch), 'charms: 7,803 Guides and 7,429 Designs lift 12 charms to 12');
ok(/You can do this now/.test(ask('widgets', [0, 1], [5])) && /Not enough for the next step/.test(ask('widgets', [0, 1], [4])), 'exact amount is enough, one less is not');
ok(['600k', '600,000', '600.000', '600 000', '0.6m', '600K'].every((t) => amount(t) === 600000) && amount('85.2%') === 85 && amount('1.250.000') === 1250000 && ['', 'lots', '-5', '5kk', '1e9', '99999m'].every((t) => amount(t) === null), 'reads amounts typed in several ways and refuses the rest');

// ---------- forms fit Discord's limits ----------
let bad = [];
for (const id of Object.keys(CALCS)) for (const m of [form(id), handleCalc({ type: 3, data: { custom_id: 'c:mats:' + id + ':' + CALCS[id].fields.map((f) => (f.pick ? f.pick[0][1] : Math.max(f.min, 1)).toString(36)).join('.') + ':' } })]) {
  const d = m.data;
  if (m.type !== 9 || d.title.length > 45 || d.custom_id.length > 100 || d.components.length < 1 || d.components.length > 5) bad.push(id + ' form');
  d.components.forEach((l) => { const b = l.component;
    if (l.type !== 18 || l.label.length > 45 || (l.description || '').length > 100 || (b.placeholder || '').length > 100) bad.push(id + ' label: ' + l.label);
    if (b.type === 3 && (b.options.length > 25 || new Set(b.options.map((o) => o.value)).size !== b.options.length || b.options.filter((o) => o.default).length > 1)) bad.push(id + ' options: ' + l.label); });
}
ok(!bad.length, 'every form fits Discord\'s limits ' + bad.join('; '));

// ---------- clicking through, the way Discord sends it ----------
const P = String(0x800n), member = { permissions: P, user: { id: '1' } };
const fill = (m, vals) => ({ type: 5, member, data: { custom_id: m.data.custom_id, components: m.data.components.map((l, k) => ({ type: 18, component: l.component.type === 3 ? { type: 3, custom_id: 'f' + k, values: [String(vals[k])] } : { type: 4, custom_id: 'f' + k, value: String(vals[k]) } })) } });
const press = (msg, label, flags) => handleCalc({ type: 3, member, message: { flags: flags == null ? 64 : flags }, data: { custom_id: msg.data.components.flatMap((r) => r.components).find((b) => b.label === label).custom_id } }, NOW);
const say = (m) => m.data.embeds[0].title + '\n' + m.data.embeds[0].description;
let m = handleCalc({ type: 2, member, data: { name: 'calc' } }, NOW);
ok(m.type === 4 && m.data.flags === 64 && m.data.components.flatMap((r) => r.components).length === Object.keys(CALCS).length && m.data.components.every((r) => r.components.length <= 5), '/calc shows a private menu with every calculator');
m = press(m, 'Charms'); ok(m.type === 9 && /Charms/.test(m.data.title), 'a menu button opens the form');
m = handleCalc(fill(m, [11, 12, 18]), NOW); ok(m.type === 4 && m.data.flags === 64 && /10,440/.test(say(m)), 'the filled-in form gives a private answer');
let bagForm = press(m, 'Add my materials'); ok(bagForm.type === 9 && bagForm.data.components.length === 2, 'Add my materials opens a second form');
let b = fill(bagForm, ['7803', '7,429']); b.message = { flags: 64 }; m = handleCalc(b, NOW);
ok(m.type === 7 && /12 at level 12/.test(say(m)) && press(m, 'Change my materials').data.components[0].component.value === '7803', 'materials update the same message and are remembered');
let e = press(m, 'Change numbers'); ok(e.data.components[0].component.options.find((o) => o.default).value === '11' && e.data.components[2].component.value === '18', 'Change numbers keeps what was typed');
b = fill(e, [11, 13, 6]); b.message = { flags: 64 }; ok(/6 charms: level 11 → 13/.test(say(handleCalc(b, NOW))) && /you have 7,429/.test(say(handleCalc(b, NOW))), 'and keeps the materials too');
let pub = press(m, 'Show everyone'); ok(pub.type === 4 && !(pub.data.flags & 64) && pub.data.components[0].components.length === 1, 'Show everyone posts it with one Try it button');
ok(press(pub, 'Try it with my numbers', 0).type === 9 && !/value"/.test(JSON.stringify(press(pub, 'Try it with my numbers', 0).data.components.filter((l) => l.component.type === 3).map((l) => l.component.value))), 'other people get an empty form');
const cantPost = handleCalc({ type: 3, member: { permissions: '0' }, message: { flags: 64 }, data: { custom_id: m.data.components[0].components[2].custom_id } }, NOW); ok(cantPost.data.flags === 64 && /cannot post/.test(cantPost.data.content), 'nobody can use it to post where they are not allowed to');
b = fill(form('charms'), [12, 12, 30]); m = handleCalc(b, NOW); ok(/must be 1 to 18/.test(say(m)) && press(m, 'Fix my numbers').data.components[0].component.options.some((o) => o.default && o.value === '12'), 'a number out of range is explained and can be fixed');
b = fill(form('charms'), [12, 12, 3]); ok(/must be higher/.test(say(handleCalc(b, NOW))), 'a goal below the start is explained');
b = fill(form('masters'), ['lots', '']); ok(/could not read/.test(say(handleCalc(b, NOW))) && /is empty/.test(say(handleCalc(b, NOW))), 'words and empty boxes are explained');
m = handleCalc({ type: 2, member, data: { name: 'calc', options: [{ name: 'post', value: true }] } }); ok(m.data.flags === 64 && /Only people/.test(m.data.content), 'members cannot post the menu');
m = handleCalc({ type: 2, member: { permissions: String(1n << 33n) }, data: { name: 'calc', options: [{ name: 'post', value: true }] } }); ok(!m.data.flags && m.type === 4, 'officers can post the menu');
b = fill(press(m, 'Pets', 0), [0, 40, 0, '']); b.message = { flags: 0 }; ok(handleCalc(b, NOW).type === 4 && handleCalc(b, NOW).data.flags === 64, 'an answer from the posted menu is private and leaves the menu alone');
ok(['c:show:charms:zz.zz.zz:', 'c:show:nope::', 'c:mats:constructor::', 'c:zap:charms:1.2.3:', 'c:show:charms::'].every((id) => { const r = handleCalc({ type: 3, member, data: { custom_id: id } }, NOW); return r === null || r.data.flags === 64; }), 'made-up buttons are refused');
ok(['gear', 'charms', 'pets', 'herogear'].every((n) => handleCalc({ type: 2, member, data: { name: n } }).type === 9), 'the four shortcuts open their forms');

// ---------- /gear: which Infusion level is open ----------
{ const q = handleCalc({ type: 2, member, data: { name: 'gear' } }), box = q.data.components[3], pick = (x) => box.component.options.map(x).join();
  ok(q.data.components.length === 4 && box.label === 'Infusion open in my kingdom' && pick((o) => o.value) === '1,0,50,60,70,80' && box.component.options.filter((o) => o.default).map((o) => o.label).join() === 'Not sure', '/gear asks which Infusion level is open');
  const get = (v) => handleCalc(fill(form('gear'), v), NOW), old = (act) => handleCalc({ type: 3, member, data: { custom_id: 'c:' + act + ':gear:4.0.1e:' }, message: { flags: 64 } }, NOW);
  ok(/Infuse to 60 \(the cap\)/.test(say(get([6, 3, 50, 60]))) && /Infusion cap \(50\)/.test(say(get([6, 3, 50, 1]))) && /not open in your kingdom/.test(say(get([2, 0, 0, 0]))), 'the answer follows it');
  ok(/Check your numbers/.test(say(get([4, 0, 63, 60]))) && press(get([4, 0, 63, 60]), 'Fix my numbers').data.components[3].component.options.find((o) => o.default).value === '60', 'a level above it can be fixed');
  ok(!old('show').data.flags && old('mats').type === 9 && old('edit').data.components[3].component.options.find((o) => o.default).value === '1', 'buttons from before the question still work'); }

// ---------- every calculator with many inputs ----------
let odd = '', long = 0, ids = 0, n = 0;
let seed = 7; const rnd = (k) => { seed = (seed * 48271) % 2147483647; return seed % k; };
for (const id of Object.keys(CALCS)) for (let k = 0; k < 400; k++) {
  const f = form(id), vals = CALCS[id].fields.map((q) => (q.pick ? q.pick[rnd(q.pick.length)][1] : q.empty && rnd(3) === 0 ? '' : q.min + rnd(Math.min(q.max, 3000) - q.min + 1)));
  let r = handleCalc(fill(f, vals), NOW); if (r.type !== 4) { odd = id; break; }
  if (/Check your/.test(say(r))) continue;
  n++; const bf = press(r, 'Add my materials'); r = handleCalc(fill(bf, CALCS[id].mats.map(() => (rnd(5) === 0 ? 1e9 : rnd(200000)))), NOW);
  if (/NaN|undefined|null|Infinity|[^G\d]-\d+ |\*\*0\*\*/.test(say(r).replace('+-', ''))) odd = id + ' ' + vals + ' ' + say(r);
  long = Math.max(long, say(r).length); r.data.components.forEach((x) => x.components.forEach((y) => { ids = Math.max(ids, y.custom_id.length); }));
}
ok(!odd && n > 1200, n + ' random answers read well ' + odd); ok(long < 2000 && ids <= 100, 'longest answer ' + long + ' characters, longest button id ' + ids);
ok(COMMANDS.map((c) => c.name).join() === 'kvk,event,calc,gear,charms,pets,herogear,kingdom,Translate,Post translation,language,say,guide,remind' && CALC_COMMANDS.every((c) => c.description.length <= 100), 'the command list has all fourteen commands');

if (process.env.SHOW) [['charms', [11, 13, 18], [7803, 7429]], ['pets', [11, 60, 0, null], [60000, 200, 50, 9]], ['herogear', [100, 140, 10, 12, 2]], ['truegold', [0, 8, 0, 10, 85], [9407, 985]], ['shards', [3040, 3, 2, 5], [300]], ['troops', [0, 10, 50000, 150]], ['vip', [9, 12, 0]], ['gear', [2, 0, 0], [600000, 7000, 1300]]].forEach((a) => console.log('\n' + CALCS[a[0]].emoji + ' ' + ask(...a)));
console.log(fails ? '\n' + fails + ' FAILED' : '\nAll passed'); process.exit(fails ? 1 : 0);
