// Run: node test/test-events.js   (pretend Discord; nothing is posted)
import worker, { COMMANDS } from '../src/index.js';
import { cloud } from './fake.js';
import { handleEvent, handleEventButton, reminderPosts, runEvents, parseStart, nextStart } from '../src/events.js';

let fails = 0, posts = [], discord = 200;
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'ok: ' : 'FAIL: ') + m); };
const kv = () => { const m = new Map(); return { m, get: async (k, t) => (m.get(k) == null ? null : t === 'json' ? JSON.parse(m.get(k)) : m.get(k)), put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); },
  list: async (q) => ({ keys: [...m.keys()].filter((k) => k.startsWith(q.prefix)).sort().slice(0, q.limit).map((name) => ({ name })) }) }; };
globalThis.fetch = async (url, init) => {
  if (!String(url).startsWith('https://discord.com/api')) throw new Error('unexpected fetch ' + url);
  if (discord === 'down') throw new Error('network');
  posts.push({ url: String(url), body: JSON.parse(init.body), ok: discord === 200 }); return new Response('{}', { status: discord });
};
const M = 60000, H = 60 * M, D = 24 * H, NOW = Date.UTC(2026, 11, 27, 22, 0, 19);   // a Sunday; the real timer runs a few seconds past the minute
let env; const fresh = () => { env = { KV: kv(), DISCORD_TOKEN: 'T' }; posts = []; discord = 200; };
const officer = String(1n << 33n);
const it = (sub, opts, extra) => Object.assign({ type: 2, guild_id: 'G', channel_id: '555', app_permissions: '3072', member: { permissions: officer, user: { id: '1' } },
  data: { name: 'event', options: [{ name: sub, options: Object.keys(opts || {}).map((k) => ({ name: k, value: opts[k] })) }] } }, extra || {});
const run = async (sub, opts, extra, now) => (await handleEvent(env, it(sub, opts, extra), now || NOW)).data;
const stored = () => (JSON.parse(env.KV.m.get('events') || '{}').G || []);
const minutes = async (from, to) => { for (let t = from; t <= to; t += M) await runEvents(env, t); };

ok(parseStart('2027-01-04', '14:00', NOW) === Date.UTC(2027, 0, 4, 14), 'reads a full date');
ok(parseStart('Sat', '9:30', NOW) === Date.UTC(2027, 0, 2, 9, 30) && parseStart('wednesday', '00:00', NOW) === Date.UTC(2026, 11, 30), 'reads weekdays');
ok(parseStart('sun', '21:00', NOW) === Date.UTC(2027, 0, 3, 21) && parseStart('sun', '23:00', NOW) === Date.UTC(2026, 11, 27, 23), 'a weekday earlier today means next week, later today means today');
ok(parseStart('tomorrow', '01:00', NOW) === Date.UTC(2026, 11, 28, 1), 'reads tomorrow');
ok(['2027-02-30', '2027-13-01', 'soon', 'sunny', '1/4/2027'].every((d) => parseStart(d, '14:00', NOW) === null) && ['25:00', '14', '2pm', '12:60'].every((t) => parseStart('today', t, NOW) === null), 'refuses dates and times that are not real');
ok(nextStart({ at: NOW - D, repeat: '2weeks' }, NOW) === NOW + 13 * D && nextStart({ at: NOW, repeat: 'daily' }, NOW) === NOW + D && nextStart({ at: NOW - 1, repeat: 'once' }, NOW) === null, 'works out the next start of a repeating event');

fresh();
let r = await run('add', { name: 'X', date: 'tomorrow', time: '14:00' }, { member: { permissions: '0', user: { id: '2' } } });
ok(/Only people with/.test(r.content) && !stored().length, 'members without the permission cannot add events');
r = await run('add', { name: 'X', date: 'tomorrow', time: '14:00' }, { app_permissions: '1024' });
ok(/not allowed to post/.test(r.content) && !stored().length, 'refuses a channel the bot cannot post in');
r = await run('add', { name: 'X', date: 'today', time: '14:00' }); ok(/already passed/.test(r.content) && !stored().length, 'refuses a one-time event in the past');
r = await run('add', { name: 'Swordland **Summit**', date: 'today', time: '23:00', repeat: '2weeks', note: 'Bring your best march' });
const sample = r.content;
ok(r.flags === 64 && stored().length === 1 && /Swordland Summit/.test(r.content) && /every 2 weeks/.test(r.content), 'adds an event and answers only the officer');
r = await run('add', { name: 'swordland summit', date: 'today', time: '23:00' }); ok(/already on this channel/.test(r.content) && stored().length === 1, 'refuses the same event twice');

const start = Date.UTC(2026, 11, 27, 23);
await minutes(NOW, start + 2 * H + 19000);
ok(posts.length === 1 && posts[0].url.endsWith('/channels/555/messages') && posts[0].body.allowed_mentions.parse.length === 0, 'posts exactly one reminder, with no pings');
fresh(); await run('add', { name: 'A', date: 'today', time: '23:00', repeat: 'daily' });
await minutes(NOW, start - 31 * M + 19000); ok(posts.length === 0, 'nothing 31 minutes before'); await runEvents(env, start - 30 * M + 19000); ok(posts.length === 1, 'posts 30 minutes before');
await minutes(NOW + D, start + D + 19000); ok(posts.length === 2, 'a daily event posts again the next day');
fresh(); await run('add', { name: 'Late', date: 'today', time: '22:12' }); await minutes(NOW + M, NOW + 20 * M); ok(posts.length === 1, 'an event added inside its reminder window still gets one post');

fresh(); await run('add', { name: 'A', date: 'today', time: '23:00' }); discord = 403;
await runEvents(env, start - 30 * M); ok(posts.length === 1 && stored()[0].failed === 403, 'a refused post is remembered');
r = await run('list'); ok(/could not post/.test(r.content), 'the list shows the problem');
discord = 200; await minutes(start - 29 * M, start); ok(posts.length === 2 && posts[1].ok && !stored()[0].failed, 'it tries again 5 minutes later and clears the warning');
fresh(); await run('add', { name: 'A', date: 'today', time: '23:00' }); discord = 'down'; await runEvents(env, start - 30 * M); discord = 200; await minutes(start - 29 * M, start);
ok(posts.length === 0, 'if Discord never answers, it does not risk a double post');

fresh(); await run('add', { name: 'Tyrant', date: 'sat', time: '20:00', repeat: 'weekly' }, { channel_id: '777' }); await run('add', { name: 'KvK', date: 'tomorrow', time: '10:00', before: 60 });
r = await run('list');
const listed = r.content; ok(r.flags === 64 && listed.indexOf('KvK') < listed.indexOf('Tyrant') && /<#777>/.test(listed), 'officers see every event, soonest first');
const member = { member: { permissions: '0', user: { id: '2' } } };
r = await run('list', {}, member); ok(/KvK/.test(r.content) && !/Tyrant/.test(r.content), 'members see only the events of the channel they are in');
ok((await handleEvent(env, it('remove', { event: 'tyr' }, Object.assign({ type: 4 }, member)), NOW)).data.choices.length === 0, 'remove suggests nothing to members');
await minutes(Date.UTC(2027, 0, 2, 19, 0), Date.UTC(2027, 0, 2, 20)); ok(posts.length === 1 && posts[0].url.endsWith('/channels/777/messages'), 'a reminder posts only in the channel where the event was added');
ok(!COMMANDS.find((c) => c.name === 'event').options[0].options.some((x) => x.name === 'channel'), 'there is no channel choice');
const auto = await handleEvent(env, it('remove', { event: 'tyr' }, { type: 4 }), NOW);
ok(auto.type === 8 && auto.data.choices.length === 1 && /Tyrant/.test(auto.data.choices[0].name), 'remove suggests matching events');
r = await run('remove', { event: auto.data.choices[0].value }, { member: { permissions: '0', user: { id: '2' } } }); ok(stored().length === 2, 'members cannot remove events');
r = await run('remove', { event: auto.data.choices[0].value }); ok(/Removed/.test(r.content) && stored().length === 1, 'officers can remove one');
for (let i = 0; i < 30; i++) await run('add', { name: 'E' + i + 'x'.repeat(55), date: 'tomorrow', time: '11:00' });
r = await run('list'); ok(stored().length === 25 && r.content.length <= 2000, 'stops at 25 events and the list still fits in one message');

fresh(); await run('add', { name: 'Bear', date: 'today', time: '23:00', repeat: 'daily', note: 'Bring bows' }); await run('add', { name: 'Castle', date: 'sat', time: '12:00' }, { channel_id: '777' });
const id = stored()[0].id, id2 = stored()[1].id, before0 = JSON.stringify(stored()), same = () => JSON.stringify(stored()) === before0;
r = await run('edit', { event: id, time: '20:00' }, member); ok(/Only people with/.test(r.content) && same(), 'members cannot edit events');
ok((await handleEvent(env, it('edit', { event: 'bea' }, { type: 4 }), NOW)).data.choices[0].value === id, 'edit suggests matching events');
r = await run('edit', { event: 'bear', time: '20:00' }); ok(/could not find/.test(r.content) && same(), 'edit needs an event from the list');
r = await run('edit', { event: id }); const r2 = await run('edit', { event: id, time: '23:00' }); ok(/Nothing changed/.test(r.content) && /Nothing changed/.test(r2.content) && same(), 'an edit with nothing new changes nothing');
r = await run('edit', { event: id2, time: '2pm' }); ok(/could not read/.test(r.content) && same(), 'a bad time changes nothing');
r = await run('edit', { event: id2, date: 'today', time: '10:00' }); ok(/already passed/.test(r.content) && same(), 'a one-time event cannot move into the past');
r = await run('edit', { event: id, time: '23:30' }); const edited = r.content; let e = stored()[0];
ok(e.at === start + 30 * M && e.repeat === 'daily' && e.note === 'Bring bows' && e.before === 30 && e.id === id && e.channel === '555' && stored().length === 2, 'changing the time keeps everything else');
await run('edit', { event: id2, date: 'fri' }); ok(stored()[1].at === Date.UTC(2027, 0, 1, 12) && stored()[1].channel === '777', 'changing the date keeps the time and the channel, from any channel');
await run('edit', { event: id, note: 'None', name: 'Bear Trap', before: 10 }); e = stored()[0]; ok(e.note === '' && e.name === 'Bear Trap' && e.before === 10 && e.at === start + 30 * M, 'changes the name, the minutes and takes off the note');
await minutes(NOW, start + 30 * M); ok(posts.length === 1 && /Bear Trap/.test(posts[0].body.content), 'an edited event posts one reminder with the new text');
fresh(); await run('add', { name: 'A', date: 'today', time: '23:00' }); await runEvents(env, start - 30 * M); r = await run('edit', { event: stored()[0].id, note: 'hi' }, {}, start - 20 * M); await minutes(start - 20 * M, start);
ok(posts.length === 1 && /already posted/.test(r.content), 'an edit after the reminder does not post it twice, and says so');
r = await run('edit', { event: stored()[0].id, time: '23:50' }, {}, start - 10 * M); await minutes(start - 10 * M, start + 50 * M); ok(posts.length === 2, 'a new start time gets its own reminder');
fresh(); await run('add', { name: 'A', date: 'today', time: '23:00', repeat: 'daily' }); await run('edit', { event: stored()[0].id, repeat: 'weekly' }, {}, NOW + 3 * D);
ok(nextStart(stored()[0], NOW + 3 * D) === start + 3 * D, 'a new repeat counts from the next start'); await run('edit', { event: stored()[0].id, repeat: 'once' }, {}, NOW + 4 * D);
ok(stored()[0].repeat === 'once' && nextStart(stored()[0], NOW + 4 * D) === start + 10 * D, 'a repeating event can become one-time');
await run('add', { name: 'B', date: 'today', time: '23:00' }); await run('add', { name: 'B', date: 'tomorrow', time: '23:00' }); r = await run('edit', { event: stored().find((x) => x.name === 'B' && x.at === start).id, date: 'tomorrow' }); ok(/already on that channel/.test(r.content) && stored().filter((x) => x.name === 'B' && x.at === start).length === 1, 'an edit cannot make a copy of another event');

// ----- role ping -----
const ALL = String(0x20000n | 0x800n | 0x400n), role = (mentionable, extra, opts) => { const x = Object.assign({ member: { permissions: String(1n << 33n | 0x20000n), user: { id: '1' } }, app_permissions: ALL }, extra || {});
  return handleEvent(env, (() => { const i = it(opts.sub, opts.o, x); i.data.resolved = { roles: { 900: { id: '900', mentionable } } }; return i; })(), opts.now || NOW).then((q) => q.data); };
const addPing = { sub: 'add', o: { name: 'Bear', date: 'today', time: '23:00', repeat: 'daily', ping: '900' } };
fresh(); r = await role(false, {}, addPing); const pingReply = r.content; ok(stored()[0].ping === '900' && /<@&900>/.test(r.content) && r.allowed_mentions.parse.length === 0, 'saves the role; the private preview pings nobody');
await runEvents(env, start - 30 * M); ok(/<@&900>/.test(posts[0].body.content) && posts[0].body.allowed_mentions.roles.join() === '900' && posts[0].body.allowed_mentions.parse.length === 0, 'the reminder pings only that role');
r = await role(false, {}, { sub: 'edit', o: { event: stored()[0].id, 'no-ping': true } }); ok(/^Changed/.test(r.content) && !stored()[0].ping, 'no-ping takes the role off');
r = await role(false, { app_permissions: '3072' }, { sub: 'edit', o: { event: stored()[0].id, ping: '900' } }); ok(/not allowed to ping/.test(r.content) && !stored()[0].ping, 'says so when the bot may not ping the role');
r = await role(true, { app_permissions: '3072', member: { permissions: officer, user: { id: '1' } } }, { sub: 'edit', o: { event: stored()[0].id, ping: '900' } }); ok(stored()[0].ping === '900', 'a role anyone can mention needs no extra permission');
r = await role(false, {}, { sub: 'edit', o: { event: stored()[0].id, ping: '900', 'no-ping': true } }); ok(/not both/.test(r.content), 'ping and no-ping together are refused');
fresh(); r = await role(false, { member: { permissions: officer, user: { id: '1' } } }, addPing); ok(/You are not allowed/.test(r.content) && !stored().length, 'an officer cannot ping a role through the bot that they cannot ping themselves');
r = await role(false, {}, { sub: 'add', o: Object.assign({}, addPing.o, { ping: 'G' }) }); ok(/@everyone/.test(r.content) && !stored().length, '@everyone is refused');
await run('add', { name: 'Else', date: 'today', time: '23:00' }, { channel_id: '777' }); r = await role(false, {}, { sub: 'edit', o: { event: stored()[0].id, ping: '900' } }); ok(/<#777>/.test(r.content) && !stored()[0].ping, 'checks the permission in the channel where the reminder posts');

// ----- opt in -----
const tap = async (id, user, now) => (await handleEventButton(env, { type: 3, guild_id: 'G', channel_id: '555', member: { permissions: '0', user: { id: user } }, data: { custom_id: id } }, now || NOW));
fresh(); await run('add', { name: 'Bear', date: 'today', time: '23:00', repeat: '2days' }); await run('add', { name: 'KvK', date: 'tomorrow', time: '10:00' }); await run('add', { name: 'Secret', date: 'tomorrow', time: '10:00' }, { channel_id: '777' });
r = await run('signup', {}, member); ok(/Only people with/.test(r.content) && r.flags === 64, 'members cannot post the sign-up buttons');
r = await run('signup'); const card = r.content, btn = r.components[0].components;
ok(!r.flags && btn.length === 2 && btn[0].label === 'Bear' && !/Secret/.test(card), 'the sign-up post is public and shows only this channel\'s events');
let t = await tap(btn[0].custom_id, '11'); const yes = t.data.content; ok(t.type === 4 && t.data.flags === 64 && /I will ping you/.test(yes), 'a tap opts in and answers privately');
await tap(btn[0].custom_id, '11'); await tap(btn[0].custom_id, '12'); await tap(btn[1].custom_id, '13');
await runEvents(env, start - 30 * M); const pinged = posts[0].body;
ok(posts.length === 1 && pinged.allowed_mentions.users.join() === '11,12' && pinged.content.split('<@11>').length === 2, 'the reminder pings each person who opted in to that event, once');
ok(pinged.components[0].components[0].custom_id === btn[0].custom_id && !reminderPosts(stored().find((x) => x.name === 'KvK'), NOW, []).some((p) => p.components), 'repeating reminders carry the button; one-time ones do not');
t = await tap(t.data.components[0].components[0].custom_id, '11'); ok(t.type === 7 && !t.data.components.length, 'the stop button answers in place');
await runEvents(env, start + 2 * D - 30 * M); ok(posts.pop().body.allowed_mentions.users.join() === '12', 'someone who stopped is not pinged the next time');
const gone = stored().find((x) => x.name === 'Bear').id; await run('edit', { event: gone, time: '22:50' }); ok([...env.KV.m.keys()].includes('sub:G:' + gone + ':12'), 'editing an event keeps the opt-ins');
await run('remove', { event: gone }); ok(![...env.KV.m.keys()].some((k) => k.startsWith('sub:G:' + gone)), 'removing an event clears its opt-ins'); t = await tap('ev:on:' + gone, '14'); ok(/over or was removed/.test(t.data.content) && ![...env.KV.m.keys()].some((k) => k.endsWith(':14')), 'an old button says the event is gone');
fresh(); await run('add', { name: 'N'.repeat(60), date: 'today', time: '23:00', repeat: 'daily', note: 'n'.repeat(200) }); for (let i = 0; i < 300; i++) env.KV.m.set('sub:G:' + stored()[0].id + ':' + (10n ** 19n + BigInt(i)), '1');
await runEvents(env, start - 30 * M); ok(posts.length === 4 && posts.every((p) => p.body.content.length <= 2000) && new Set(posts.flatMap((p) => p.body.allowed_mentions.users)).size === 240, 'a crowd is split into messages that fit, nobody twice');
fresh(); await run('add', { name: 'A', date: 'today', time: '23:00' }); env.KV.list = async () => { throw new Error('KV'); }; await runEvents(env, start - 30 * M); ok(posts.length === 1, 'the reminder still posts if the opt-in list cannot be read');
fresh(); for (let i = 0; i < 25; i++) await run('add', { name: 'E' + i + 'x'.repeat(55), date: 'tomorrow', time: '11:00' }); r = await run('signup'); ok(r.components.length === 5 && r.content.length <= 2000, '25 events fit in one sign-up post');

{ fresh(); await run('add', { name: 'Bear', date: 'today', time: '23:00', repeat: 'daily' }); const id = stored()[0].id; let puts = 0; const put = env.KV.put; env.KV.put = async (k, v) => { puts++; return put(k, v); };
  for (let i = 0; i < 5; i++) await tap('ev:on:' + id, '50'); ok(puts === 1, 'tapping the same bell five times saves once');
  for (let i = 0; i < 239; i++) env.KV.m.set('sub:G:' + id + ':9' + (1000 + i), '1'); t = await tap('ev:on:' + id, '51'); ok(/full/.test(t.data.content) && !env.KV.m.has('sub:G:' + id + ':51'), 'a full bell list says so instead of promising a ping'); }
{ const c = cloud(); fresh(); env = { ...c, DISCORD_TOKEN: 'T' }; await run('add', { name: 'A', date: 'today', time: '23:00' }); c.use.full = true; await minutes(NOW, start); ok(posts.length === 1, 'the reminder goes out even when the day’s KV writes are used up');
  const b = cloud(); env = { ...b, DISCORD_TOKEN: 'T' }; posts = []; await run('add', { name: 'A', date: 'tomorrow', time: '23:00', before: 1440 }); discord = 403; const n = b.use.puts; await minutes(NOW, start + D); ok(posts.length === 6 && b.use.puts - n <= 1, 'a channel that keeps refusing gets six tries, not a whole day of them'); }
fresh(); await run('add', { name: 'T', date: 'today', time: '23:00' }); const jobs = [];
await worker.scheduled({ scheduledTime: start - 30 * M + 19000 }, env, { waitUntil: (p) => jobs.push(p) }); await Promise.all(jobs);
ok(posts.length === 1, 'the live timer calls the reminders');
const names = COMMANDS.map((c) => c.name); ok(names.includes('event') && names.includes('kvk') && names.includes('Translate') && new Set(names).size === names.length, 'the command list keeps every old command');
const deep = (o) => o.every((x) => x.description.length <= 100 && deep(x.options || [])); ok(COMMANDS.filter((c) => c.description).every((c) => deep(c.options || [])), 'command text fits Discord limits');

console.log('\n--- reply to the officer ---\n' + sample + '\n\n--- list ---\n' + listed + '\n\n--- edit ---\n' + edited + '\n\n--- with a role ping ---\n' + pingReply + '\n\n--- sign-up post ---\n' + card + '\n\n--- after a tap ---\n' + yes + '\n\n--- reminder ---\n' + pinged.content + '\n');
console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
