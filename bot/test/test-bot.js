// Run: node test/test-bot.js   (add LIVE=1 to also read the real mock1 kingdom, read-only)
import worker, { handleCommand, runReminders, COMMANDS } from '../src/index.js';
import E from '../../engine.js';

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL: ' + m); } else console.log('ok: ' + m); };
const realFetch = globalThis.fetch;

function kv() { const m = new Map(); return { m, get: async (k, t) => (m.has(k) ? (t === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null), put: async (k, v) => { m.set(k, v); } }; }

const S = E.defaultSettings();
S.kvkStart = Date.UTC(2026, 11, 19);
const DB = {
  owner: 'own1', settings: S,
  members: { a: { name: 'Ghost Tower', tag: 'XXX', discord: '' }, b: { name: 'nPhyla', tag: 'XXX', discord: '123456789012345678' }, c: { name: 'Evil*Name', tag: 'W2P' } },
  signups: { 1: { a: { plan: { tg: 100 }, want: { con: { slots: [4] } }, t: 1 }, b: { plan: { tg: 500 }, want: { con: { slots: [4, 5] } }, t: 2 } } },
  assign: { 1: { con: { 4: 'a', 5: 'b' } } },
  rally: { pool: { a: { role: 'lead', cap: 900000, march: 150000, troop: 'Infantry', tc: 30, tier: 11 }, b: { role: 'join', cap: 0, march: 120000, troop: 'Archers', tc: 27, tier: 10 } } }
};
const posts = [];
function fakeFetch(url, init) {
  url = String(url);
  const J = (o, status) => Promise.resolve(new Response(JSON.stringify(o), { status: status || 200 }));
  if (url.includes('accounts:signUp')) return J({ idToken: 'tok', refreshToken: 'ref', expiresIn: '3600' });
  if (url.includes('securetoken')) return J({ id_token: 'tok2', refresh_token: 'ref2', expires_in: '3600' });
  if (url.includes('firebaseio.com')) {
    const m = url.match(/\/k\/([^/]+)\/(.+)\.json/); let cur = m[1] === 'mock1' ? DB : null;
    m[2].split('/').forEach((p) => { cur = cur == null ? null : cur[p]; });
    return J(cur === undefined ? null : cur);
  }
  if (url.includes('discord.com/api')) { posts.push({ url, body: init && init.body ? JSON.parse(init.body) : null, auth: init.headers.Authorization }); return J({ id: '1' }); }
  throw new Error('unexpected fetch ' + url);
}
const env = { KV: kv(), FIREBASE_API_KEY: 'k', FIREBASE_DB_URL: 'https://x.firebaseio.com', SITE_URL: 'https://itsdrdan.github.io/kvk/', DISCORD_TOKEN: 'T', DISCORD_APP_ID: '42' };
const it = (sub, options, extra) => Object.assign({ type: 2, guild_id: 'G1', data: { name: 'kvk', options: [{ name: sub, options: options || [] }] },
  member: { nick: '[XXX] Ghost Tower', permissions: '0', user: { id: '999', username: 'ghost', global_name: 'Ghost' } } }, extra || {});
const NOW = Date.UTC(2026, 11, 18, 20);

globalThis.fetch = fakeFetch;

let r = await handleCommand(env, it('schedule'), NOW);
ok(/not linked/.test(r.data.content) && r.data.flags === 64, 'unlinked server is told to run setup');
r = await handleCommand(env, it('setup', [{ name: 'kingdom', value: 'mock1' }, { name: 'channel', value: '555' }]), NOW);
ok(/Only people with the Manage Server/.test(r.data.content), 'setup refused without Manage Server');
const admin = { member: { nick: 'Dan', permissions: String(0x20), user: { id: '1', username: 'dan' } } };
r = await handleCommand(env, it('setup', [{ name: 'kingdom', value: 'nope' }, { name: 'channel', value: '555' }], admin), NOW);
ok(/Nobody has set up kingdom/.test(r.data.content), 'setup refuses a kingdom that does not exist');
r = await handleCommand(env, it('setup', [{ name: 'kingdom', value: 'MOCK1' }, { name: 'channel', value: '555' }], admin), NOW);
ok(/now uses kingdom `mock1`/.test(r.data.content) && JSON.parse(env.KV.m.get('guilds')).G1.channel === '555', 'setup links the server and saves the channel');

r = await handleCommand(env, it('link'), NOW);
ok(r.data.content.includes('https://itsdrdan.github.io/kvk/?k=mock1'), 'link gives the kingdom link');

r = await handleCommand(env, it('schedule', [{ name: 'day', value: 1 }]), NOW);
ok(r.data.content.includes('`02:00 UTC`') && r.data.content.includes('[XXX] Ghost Tower') && r.data.content.includes('<t:' + (Date.UTC(2026, 11, 19, 2) / 1000) + ':t>'), 'schedule lists slots with UTC and Discord times');
ok(r.data.allowed_mentions.parse.length === 0, 'command replies never ping anyone');
r = await handleCommand(env, it('schedule', [{ name: 'day', value: 3 }]), NOW);
ok(/No castle position is handed out on Day 3/.test(r.data.content), 'schedule on a day with no position');

r = await handleCommand(env, it('myslot'), NOW);
ok(/Ghost Tower/.test(r.data.content) && /Day 1/.test(r.data.content) && r.data.flags === 64, 'myslot matches a server nickname like "[XXX] Ghost Tower"');
r = await handleCommand(env, it('myslot', [], { member: { nick: 'someone else', permissions: '0', user: { id: '123456789012345678', username: 'zzz' } } }), NOW);
ok(/nPhyla/.test(r.data.content) && /02:30 UTC/.test(r.data.content), 'myslot matches by saved Discord user ID');
r = await handleCommand(env, it('myslot', [], { member: { nick: 'Stranger', permissions: '0', user: { id: '7', username: 'str' } } }), NOW);
ok(/could not match/.test(r.data.content), 'myslot explains when nobody matches');
r = await handleCommand(env, it('myslot', [{ name: 'name', value: 'nphyla' }], { member: { nick: 'Stranger', permissions: '0', user: { id: '7', username: 'str' } } }), NOW);
ok(/nPhyla/.test(r.data.content), 'myslot name: option finds the member');

r = await handleCommand(env, it('signups', [{ name: 'day', value: 1 }]), NOW);
ok(/2 signed up/.test(r.data.content) && /1\. \[XXX\] nPhyla/.test(r.data.content) && /2 would get a slot/.test(r.data.content), 'signups shows the rank order from the shared engine');
r = await handleCommand(env, it('missing', [{ name: 'day', value: 1 }]), NOW);
ok(/\(1\)/.test(r.data.content) && r.data.content.includes('[W2P] EvilName') && !r.data.content.includes('*Name'), 'missing lists the one member without a signup, markdown stripped from names');
r = await handleCommand(env, it('roster'), NOW);
ok(r.data.content.indexOf('Ghost Tower') < r.data.content.indexOf('nPhyla') && /TC 30, T11, Lead, rally 900,000/.test(r.data.content), 'roster sorted by TC level with tier and rally capacity');

// reminders: slot 4 on Dec 19 starts 02:00 UTC
let sent = await runReminders(env, Date.UTC(2026, 11, 19, 1, 40));
ok(sent.length === 0 && posts.length === 0, 'no reminder 20 minutes before');
sent = await runReminders(env, Date.UTC(2026, 11, 19, 1, 52));
ok(sent.length === 1 && posts.length === 1 && posts[0].url.endsWith('/channels/555/messages') && posts[0].auth === 'Bot T', 'one reminder 8 minutes before, in the chosen channel');
ok(posts[0].body.content.includes('[XXX] Ghost Tower') && posts[0].body.content.includes('Next up after that: <@123456789012345678>'), 'reminder names the holder and pings the next one by Discord ID');
sent = await runReminders(env, Date.UTC(2026, 11, 19, 1, 53));
ok(sent.length === 0 && posts.length === 1, 'the same reminder is not sent twice');
sent = await runReminders(env, Date.UTC(2026, 11, 19, 2, 22));
ok(sent.length === 1 && posts[1].body.content.startsWith('⏰ <@123456789012345678>'), 'the next slot gets its own reminder');
// Discord refuses once
env.KV.m.forEach((v, k) => { if (k.startsWith('m:sent:')) env.KV.m.delete(k); }); posts.length = 0;
sent = await runReminders(env, Date.UTC(2026, 11, 19, 1, 50));
ok(sent.length === 1 && posts.length === 1, 'the reminder goes out on the first minute of the window (10 minutes before)');
env.KV.m.forEach((v, k) => { if (k.startsWith('m:sent:')) env.KV.m.delete(k); }); const real = globalThis.fetch; globalThis.fetch = (u, i) => (/discord/.test(u) ? Promise.resolve(new Response('{}', { status: 503 })) : real(u, i));
await runReminders(env, Date.UTC(2026, 11, 19, 1, 50)); globalThis.fetch = real; posts.length = 0;
for (let i = 51; i < 60; i++) await runReminders(env, Date.UTC(2026, 11, 19, 1, i));
ok(posts.length === 1, 'when Discord refuses a slot reminder, the next minute tries again, and it still comes once');

// a full day: 48 slots must come back whole, not cut off
const fullDay = {}; for (let i = 0; i < 48; i++) fullDay[i] = i % 2 ? 'a' : 'b';
const keepAssign = DB.assign; DB.assign = { 1: { con: fullDay } };
r = await handleCommand(env, it('schedule', [{ name: 'day', value: 1 }]), NOW);
const fullText = r.data.content || r.data.embeds[0].description;
ok(!r.data.content && r.data.embeds[0].description.length <= 4096 && fullText.includes('`23:30 UTC`') && !fullText.includes('more. See'), 'a full 48-slot day is shown whole (' + fullText.length + ' characters, in an embed)');
DB.assign = keepAssign;
const g2 = JSON.parse(env.KV.m.get('guilds')); g2.G1.remind = false; env.KV.m.set('guilds', JSON.stringify(g2)); env.KV.m.forEach((v, k) => { if (k.startsWith('m:sent:')) env.KV.m.delete(k); });
sent = await runReminders(env, Date.UTC(2026, 11, 19, 1, 52));
ok(sent.length === 0, 'no reminders when they are turned off');

// request signature
const kp = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const toHex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
env.DISCORD_PUBLIC_KEY = toHex(await crypto.subtle.exportKey('raw', kp.publicKey));
async function signed(body, tamper) {
  const t = '1700000000', sig = toHex(await crypto.subtle.sign({ name: 'Ed25519' }, kp.privateKey, new TextEncoder().encode(t + body)));
  return new Request('https://bot.example/', { method: 'POST', body: tamper ? body + ' ' : body, headers: { 'X-Signature-Ed25519': sig, 'X-Signature-Timestamp': t } });
}
let res = await worker.fetch(await signed(JSON.stringify({ type: 1 })), env);
ok(res.status === 200 && (await res.json()).type === 1, 'signed ping is answered');
res = await worker.fetch(await signed(JSON.stringify({ type: 1 }), true), env);
ok(res.status === 401, 'tampered request is refused');
res = await worker.fetch(new Request('https://bot.example/', { method: 'POST', body: '{}' }), env);
ok(res.status === 401, 'unsigned request is refused');
res = await worker.fetch(await signed(JSON.stringify(it('link'))), env);
ok((await res.json()).data.content.includes('?k=mock1'), 'signed command goes through the whole path');
res = await worker.fetch(new Request('https://bot.example/register'), env);
ok(res.status === 200 && posts[posts.length - 1].url.endsWith('/applications/42/commands') && posts[posts.length - 1].body[0].name === 'kvk', 'register sends the command list');
ok(COMMANDS[0].options.length === 9 && COMMANDS.every((c) => JSON.stringify(c).length < 8000), 'command list is within Discord size limits');

if (process.env.LIVE) {
  globalThis.fetch = realFetch;
  const live = { KV: kv(), FIREBASE_API_KEY: 'AIzaSyCzvzFWFovAOfrMLMVyKlhxzIFLYT5N1tc', FIREBASE_DB_URL: 'https://kvk-signup-d6fda-default-rtdb.firebaseio.com', SITE_URL: 'https://itsdrdan.github.io/kvk/' };
  live.KV.m.set('guilds', JSON.stringify({ G1: { k: 'mock1', channel: '0', remind: false } }));
  for (const sub of ['signups', 'schedule', 'roster']) {
    const out = await handleCommand(live, it(sub, sub === 'roster' ? [] : [{ name: 'day', value: 1 }]));
    console.log('--- live /kvk ' + sub + ' ---\n' + out.data.content);
    ok(out.data.content.length > 20 && out.data.content.length <= 2000, 'live ' + sub + ' reply fits in one Discord message');
  }
  ok(live.KV.m.has('fbauth'), 'live Firebase sign-in is cached for reuse');
}
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
