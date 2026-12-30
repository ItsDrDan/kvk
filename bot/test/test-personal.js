// Run: node test/test-personal.js   (pretend Discord; nothing is sent)
import worker, { COMMANDS } from '../src/index.js';
import { LEADS, MOST, handleRemind, privateMessage, checkPersonal, runPersonal } from '../src/personal.js';
import { handleEvent, handleEventButton } from '../src/events.js';
import { cloud } from './fake.js';
import { WORDS } from '../src/personalwords.js';
let fails = 0, calls = [], refuse = {}; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'ok: ' : 'FAIL: ') + m); };
const M = 60000, H = 60 * M, D = 24 * H, NOW = Date.UTC(2026, 11, 27, 22, 0, 19), START = Date.UTC(2026, 11, 27, 23), G = '900';
const guild = { owner_id: '1', roles: [{ id: G, permissions: '1024' }, { id: 'r4', permissions: '1024' }] }, CH = { 555: { type: 0, permission_overwrites: [] }, 777: { type: 0, permission_overwrites: [{ id: G, type: 0, deny: '1024', allow: '0' }, { id: 'r4', type: 0, deny: '0', allow: '1024' }] }, 888: { type: 11 } };
let members = {};
globalThis.fetch = async (url, init) => {
  const p = String(url).replace('https://discord.com/api/v10', ''), body = init.body ? JSON.parse(init.body) : null, out = (o, s) => new Response(JSON.stringify(o), { status: s || 200 }); let m; calls.push({ p, body });
  if (p === '/users/@me/channels') return out({ id: '7' + body.recipient_id });
  if ((m = /^\/channels\/(\d+)\/messages$/.exec(p))) { const s = refuse[m[1]]; if (Array.isArray(s)) { const x = s.shift(); return out({ retry_after: 0.01 }, x || 200); } return out({}, s || 200); }
  if (p === '/guilds/' + G) return out(guild); if ((m = /^\/channels\/(\d+)$/.exec(p))) return CH[m[1]] ? out(CH[m[1]]) : out({}, 404);
  if ((m = /\/members\/(\d+)$/.exec(p))) return members[m[1]] === 'busy' ? out({}, 500) : members[m[1]] ? out({ roles: members[m[1]] }) : out({}, 404);
  throw new Error('unexpected fetch ' + url);
};
const ev = (id, name, at, repeat, channel, extra) => ({ id, name, at, repeat, before: 30, channel: channel || '555', note: '', ...extra });
let env; const EV = [ev('bear', 'Bear Hunt', START, '2days', '555', { note: 'Bring bows' }), ev('sword', 'Swordland', START, 'once'), ev('secret', 'Secret plan', START + H, 'daily', '777'), ev('thread', 'Thread', START + H, 'daily', '888')];
const fresh = (list) => { env = { ...cloud(), DISCORD_TOKEN: 'T', PLANNER_URL: 'https://k.test/' }; env.KV.m.set('events', JSON.stringify({ [G]: list || EV })); calls = []; refuse = {}; };
const who = (user, extra) => ({ type: 2, guild_id: G, channel_id: '555', locale: 'en-US', member: { permissions: '0', roles: [], user: { id: user } }, data: { name: 'remind' }, ...extra });
const open = async (user, extra, now) => (await handleRemind(env, who(user, extra), now || NOW)).data;
const act = async (user, msg, id, values, extra, now) => handleRemind(env, who(user, { type: 3, message: msg, data: { custom_id: id, values }, ...extra }), now || NOW);
const menu = (d, n) => d.components[n].components[0], sent = () => calls.filter((c) => /messages$/.test(c.p)), me = (u) => env.D.get('p:' + G + ':' + u);
const minutes = async (from, to) => { for (let t = from; t <= to; t += M) await runPersonal(env, t); };

const same = Object.keys(WORDS.en); ok(Object.keys(WORDS).length === 12 && Object.values(WORDS).every((w) => same.every((k) => w[k] && w[k].length) && w.when.length === LEADS.length && w.when.every((t) => t.length <= 100) && w.stop.length <= 80 && w.open.length <= 80 && w.events.length <= 150 && w.closed.includes('`/remind`') && ['{n}', '{t}', '{r}'].every((x) => w.starts.includes(x)) && ['{n}', '{t}'].every((x) => w.next.includes(x)) && !/—/.test(JSON.stringify(w))), 'twelve languages, complete and short enough');
ok(Object.entries(WORDS).every(([, w]) => [5, 10, 15, 30].every((n, i) => w.when[i].includes(String(n))) && w.when[5].includes('3')), 'every language offers the same times');

fresh(); let d = await open('11'); ok(d.flags === 64 && menu(d, 0).options.map((o) => o.value).join() === 'bear,sword' && d.components.length === 2 && /no private reminders/.test(d.content), 'a member sees only events in channels they can see');
ok((await open('11', { member: { permissions: '0', roles: ['r4'], user: { id: '11' } } })).components[0].components[0].options.some((o) => o.value === 'secret'), 'someone with the role sees the private channel’s event'); ok(menu(await open('1'), 0).options.length === 4, 'the owner sees them all');
ok(menu(await open('11', { channel_id: '777' }), 0).options.some((o) => o.value === 'secret'), 'inside a channel, its own events always show');
fresh(); d = await open('11'); let r = await act('11', d, menu(d, 0).custom_id, ['bear']); d = r.data; ok(r.type === 7 && me('11').e.join() === 'bear' && me('11').b === 30 && me('11').d === '711' && sent().length === 1 && /all set/.test(sent()[0].body.content), 'the first pick says hello in private and saves');
ok(menu(d, 0).options.find((o) => o.value === 'bear').default && d.content.includes('<t:' + (START - 30 * M) / 1000 + ':f>') && d.components.length === 3, 'the panel shows the pick and the next message');
r = await act('11', d, menu(d, 1).custom_id, ['10']); ok(me('11').b === 10 && me('11').e.join() === 'bear' && sent().length === 1, 'changing the time right away keeps the picks');
await runPersonal(env, START - 30 * M); ok(sent().length === 1, 'nothing at the old time'); await minutes(START - 11 * M, START + 5 * M); const dm = sent()[1];
ok(sent().length === 2 && dm.p === '/channels/711/messages' && /Bear Hunt/.test(dm.body.content) && /Bring bows/.test(dm.body.content) && !/Swordland/.test(dm.body.content), 'one private message, at the time they chose, only for their event');
ok(dm.body.components[0].components[0].url === 'https://k.test/bear-hunt/' && dm.body.components[0].components.at(-1).custom_id === 'me:off:' + G, 'it links to our page and has a stop button');
await minutes(START + 2 * D - 12 * M, START + 2 * D); ok(sent().length === 3, 'a repeating event sends again the next time');
r = await handleRemind(env, { type: 3, locale: 'en-US', user: { id: '11' }, data: { custom_id: 'me:off:' + G } }, NOW); ok(r.type === 4 && /will not send/.test(r.data.content) && !me('11'), 'the stop button works inside the private chat'); await minutes(START + 4 * D - 12 * M, START + 4 * D); ok(sent().length === 3, 'and then nothing more comes');

fresh(); d = await open('12', { locale: 'es-ES' }); r = await act('12', d, menu(d, 0).custom_id, ['bear', 'sword'], { locale: 'es-ES' }); await runPersonal(env, START - 30 * M); const es = sent()[1].body;
ok(sent().length === 2 && /Bear Hunt.*empieza/.test(es.content) && /Swordland.*empieza/.test(es.content) && es.components[0].components.some((c) => /\/es\/guides\/swordland\//.test(c.url || '')), 'two events at the same moment make one message, in their language');
r = await act('12', r.data, 'me:pick:712', []); ok(!me('12') && r.type === 7, 'picking nothing turns it off'); r = await act('12', d, 'me:stop'); ok(r.type === 7 && !r.data.components.length, 'the stop button on the panel answers in place');

fresh(); refuse['713'] = 403; d = await open('13'); r = await act('13', d, menu(d, 0).custom_id, ['bear']); ok(/Privacy Settings/.test(r.data.content) && !me('13'), 'closed private messages: says how to open them and saves nothing');
refuse = {}; d = await open('13'); await act('13', d, menu(d, 0).custom_id, ['bear']); refuse['713'] = 403; await runPersonal(env, START - 30 * M); ok(me('13').x === 1, 'closed later: it remembers'); const n0 = sent().length; await minutes(START + 2 * D - 31 * M, START + 2 * D); ok(sent().length === n0, 'and stops trying');
d = await open('13'); ok(/Privacy Settings/.test(d.content) && me('13').x === 1, 'the panel says so'); refuse = {}; d = await open('13'); ok(!me('13').x && me('13').e.join() === 'bear' && !/Privacy/.test(d.content), 'once they are open again, opening the panel is enough');
fresh(); const put = async (u, e, b, l) => env.D.set('p:' + G + ':' + u, { e, b: b || 30, l: l || 'en', d: '7' + u, s: {}, c: 0 }); await put('14', ['bear']); refuse['714'] = [429, 200]; await runPersonal(env, START - 30 * M); ok(sent().length === 2 && !me('14').x, 'too many at once: it waits and tries again'); 

fresh(); for (let i = 0; i < 70; i++) await put(String(1000 + i), ['bear']); let most = 0; for (let t = START - 30 * M; t < START; t += M) { const a = calls.length; await runPersonal(env, t); most = Math.max(most, calls.length - a); }
ok(sent().length === 70 && new Set(sent().map((c) => c.p)).size === 70 && most <= 30, 'seventy people each get one, a few a minute, within the free plan (at most ' + most + ' requests a minute)');
fresh(); for (let i = 0; i < 20; i++) { await put(String(1000 + i), ['bear'], 30); await put(String(2000 + i), ['secret'], 60); await put(String(3000 + i), ['bear'], 30); } await minutes(START - 30 * M, START + 59 * M); ok(sent().length === 60, 'events that fall in the same minute all get through');
fresh(); await put('15', ['bear']); await minutes(START - 27 * M, START); ok(sent().length === 1, 'a missed minute is made up for later'); fresh(); await put('15', ['bear'], 5); await minutes(START, START + 10 * M); ok(!sent().length, 'never after the start');
fresh(); await put('16', ['bear'], 1440); await runPersonal(env, START + D); ok(sent().length === 1, 'a day before works'); fresh(); await put('16', ['bear']); env.use.asks = 0; await minutes(NOW, NOW + D); ok(env.use.asks < 700 && !env.use.puts && !env.use.lists, 'it asks who is due ' + env.use.asks + ' times a day, and uses no KV writes or lists');
fresh(); for (let i = 0; i < MOST; i++) await put(String(1000 + i), ['bear']); d = await open('17'); r = await act('17', d, menu(d, 0).custom_id, ['bear']); ok(/full/.test(r.data.content) && !me('17'), 'a full list says so');
const many = Array.from({ length: 25 }, (_, i) => ev('event0' + (10 + i), 'E' + i + 'x'.repeat(56), START, 'daily', '555', { note: 'n'.repeat(200) })); fresh(many); d = await open('18'); r = await act('18', d, menu(d, 0).custom_id, many.map((e) => e.id)); ok(r.data.content.length <= 2000 && me('18').e.length === 25, 'twenty-five events fit'); ok(privateMessage(G, { l: 'ru' }, many.map((e) => ({ e, at: START })), 'https://k.test/').content.length <= 2000, 'and fit in one message');

fresh(); members = { 21: [], 22: ['r4'], 23: 'busy' }; await put('20', ['bear']); await put('21', ['bear', 'secret', 'gone']); await put('22', ['secret']); await put('23', ['secret']); const CHECK = Date.UTC(2026, 11, 28, 4, 2); await checkPersonal(env, CHECK);
ok(!me('20') && me('21').e.join() === 'bear' && me('22').e.join() === 'secret' && me('23').e.join() === 'secret' && me('21').d === '721', 'the check forgets people who left and events they can no longer see, and changes nothing when Discord does not answer');
fresh(); members = {}; for (let i = 0; i < 200; i++) { await put(String(1000 + i), ['bear', 'secret']); if (i % 2) members[1000 + i] = []; } let top = 0; for (let t = CHECK; t < CHECK + 2 * H; t += M) { const a = calls.length; await checkPersonal(env, t); top = Math.max(top, calls.length - a); }
ok([...env.D.values()].filter((x) => x.e).length === 100 && [...env.D.values()].every((x) => !x.e || x.e.join() === 'bear') && top <= 20, 'two hundred people: nobody is skipped (at most ' + top + ' requests a minute)');

fresh(); d = await open('31', {}, START - 20 * M); r = await act('31', d, menu(d, 0).custom_id, ['sword'], {}, START - 20 * M); ok(r.data.content.includes('<t:' + (START - 20 * M) / 1000 + ':f>'), 'picked too late for the chosen time: the panel says the message comes now'); await minutes(START - 19 * M, START); ok(sent().length === 2, 'and it comes');
d = await open('31', {}, START - 10 * M); ok(!d.content.includes('<t:' + (START - 10 * M) / 1000), 'after that the panel does not promise it again');
fresh([ev('bear', 'Bear', START + 3 * H, 'once')]); await put('32', ['bear'], 60); await runPersonal(env, NOW); env.KV.m.set('events', JSON.stringify({ [G]: [ev('bear', 'Bear', START, 'once')] })); await minutes(START - 40 * M, START); ok(sent().length === 1, 'an event that an officer moves closer still gets its message');
fresh(); await put('33', ['bear']); refuse['733'] = 500; for (let t = START - 30 * M; t < START; t += 5 * M) { const a = Date.now(); void a; await runPersonal(env, t); if (sent().length >= 2) refuse = {}; } ok(sent().length === 3 && !me('33').x, 'Discord out of order for a moment: it comes a few minutes later');
fresh(); await put('34', ['bear']); env.use.full = true; await runPersonal(env, START - 30 * M); ok(sent().length === 1, 'it works even when the day’s KV writes are used up');
fresh(Array.from({ length: 5 }, (_, i) => ev('e' + i, 'E' + i, START, 'daily', String(555 + i)))); for (let i = 0; i < 5; i++) CH[555 + i] = CH[555]; members = {}; for (let i = 0; i < 40; i++) { await put(String(1000 + i), ['e0', 'e1', 'e2', 'e3', 'e4']); members[1000 + i] = []; }
{ let max = 0; for (let t = START - 32 * M; t < START; t += M) { const a = calls.length, jobs = []; await worker.scheduled({ scheduledTime: t }, env, { waitUntil: (p) => jobs.push(p) }); await Promise.all(jobs); max = Math.max(max, calls.length - a); } ok(max <= 45 && sent().filter((x) => /^.channels.7\d{4}/.test(x.p)).length === 40, 'one whole timer run, with everything at once, stays under 50 requests (' + max + ')'); }

fresh(); const t = await handleEventButton(env, { type: 3, guild_id: G, channel_id: '555', locale: 'fr', member: { user: { id: '30' } }, data: { custom_id: 'ev:on:bear' } }, NOW), b = t.data.components[0].components[1]; ok(b.custom_id === 'me:open' && b.label === WORDS.fr.open, 'after a tap on 🔔 there is a button for private messages'); ok((await act('30', t.data, 'me:open')).type === 4, 'and it opens the panel as a new private answer');
const post = (await handleEvent(env, { type: 2, guild_id: G, channel_id: '555', member: { permissions: String(1n << 33n), user: { id: '1' } }, data: { options: [{ name: 'signup' }] } }, NOW)).data; ok(post.components.at(-1).components[0].custom_id === 'me:open', 'the sign-up post has it too');
const c = COMMANDS.find((x) => x.name === 'remind'); ok(c && c.description.length <= 100 && c.contexts.join() === '0', 'the command is in the list');
fresh(); await put('40', ['bear']); const jobs = []; await worker.scheduled({ scheduledTime: START - 30 * M }, env, { waitUntil: (p) => jobs.push(p) }); await Promise.all(jobs); ok(sent().some((x) => x.p === '/channels/740/messages'), 'the live timer sends them');
console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
