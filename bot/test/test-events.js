// Run: node test/test-events.js   (pretend Discord; nothing is posted)
import worker, { COMMANDS } from '../src/index.js';
import { handleEvent, runEvents, parseStart, nextStart } from '../src/events.js';

let fails = 0, posts = [], discord = 200;
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'ok: ' : 'FAIL: ') + m); };
const kv = () => { const m = new Map(); return { m, get: async (k, t) => (m.get(k) == null ? null : t === 'json' ? JSON.parse(m.get(k)) : m.get(k)), put: async (k, v) => { m.set(k, v); } }; };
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

fresh(); await run('add', { name: 'T', date: 'today', time: '23:00' }); const jobs = [];
await worker.scheduled({ scheduledTime: start - 30 * M + 19000 }, env, { waitUntil: (p) => jobs.push(p) }); await Promise.all(jobs);
ok(posts.length === 1, 'the live timer calls the reminders');
const names = COMMANDS.map((c) => c.name); ok(names.includes('event') && names.includes('kvk') && names.includes('Translate') && new Set(names).size === names.length, 'the command list keeps every old command');
const deep = (o) => o.every((x) => x.description.length <= 100 && deep(x.options || [])); ok(COMMANDS.filter((c) => c.description).every((c) => deep(c.options || [])), 'command text fits Discord limits');

console.log('\n--- reply to the officer ---\n' + sample + '\n\n--- list ---\n' + listed + '\n\n--- edit ---\n' + edited + '\n');
console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
