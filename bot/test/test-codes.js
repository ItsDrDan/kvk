// Run: node test/test-codes.js   (pretend GitHub and Discord; nothing is posted)
import worker from '../src/index.js';
import { runCodes, freshCodes, codeMessage, codesDue } from '../src/codes.js';

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'ok: ' : 'FAIL: ') + m); };
const kv = () => { const m = new Map(); return { m, get: async (k, t) => (m.has(k) ? (t === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null), put: async (k, v) => { m.set(k, v); } }; };
let file = null, fileStatus = 200, discord = 200, posts = [], reads = 0;
globalThis.fetch = async (url, init) => {
  url = String(url);
  if (url === 'https://codes.test/codes.json') { reads++; return new Response(typeof file === 'string' ? file : JSON.stringify(file), { status: fileStatus }); }
  if (url.startsWith('https://discord.com/api')) { if (discord === 'down') throw new Error('network'); posts.push({ url, body: JSON.parse(init.body) }); return new Response('{}', { status: discord }); }
  throw new Error('unexpected fetch ' + url);
};
const NOW = Date.UTC(2026, 11, 27, 23, 50), G = { A: { k: '174', channel: '555', remind: false }, B: { k: 'mock1', channel: '777' } };
const line = (code, date, status) => ({ code, date: date || '2026-12-27', status: status || 'redeemed' });
const fresh = () => { posts = []; discord = 200; fileStatus = 200; return { KV: kv(), CODES_URL: 'https://codes.test/codes.json', DISCORD_TOKEN: 'T' }; };

let env = fresh(); file = { kingdom: '174', codes: [] };
await runCodes(env, G, NOW); ok(posts.length === 0 && env.KV.m.size === 0, 'an empty list posts nothing');

file.codes.push(line('SANTAHEARD'));
await runCodes(env, G, NOW);
ok(posts.length === 1 && posts[0].url.endsWith('/channels/555/messages') && posts[0].body.content.includes('SANTAHEARD'), 'a new code posts once, only in the server linked to that kingdom');
ok(posts[0].body.allowed_mentions.parse.length === 0, 'the post pings nobody');
await runCodes(env, G, NOW + 300000); ok(posts.length === 1, 'the same code is not posted again');
file.codes.push(line('Code2Two'), line('KS27TGS'));
await runCodes(env, G, NOW + 600000);
ok(posts.length === 2 && /New gift codes: \*\*Code2Two\*\*, \*\*KS27TGS\*\*/.test(posts[1].body.content) && !posts[1].body.content.includes('SANTA'), 'two new codes share one post, letter case kept');

env = fresh(); file = { kingdom: '174', codes: [line('OLDONE', '2026-12-20'), line('BADDATE', 'soon'), line('EXPIRED1', null, 'expired'), line('@everyone'), line('a b'), line('FUTURE', '2027-02-01'), null] };
await runCodes(env, G, NOW); ok(posts.length === 0, 'old, expired, future and malformed lines are ignored');
ok(freshCodes({ codes: [line('AAA'), line('AAA')] }, NOW).length === 1, 'a code listed twice counts once');
ok(freshCodes({ codes: [line('AAA', '2026-12-28')] }, NOW).length === 1, 'a date one time zone ahead still counts');

env = fresh(); file = { kingdom: '174', codes: [line('RETRYME')] }; discord = 403;
await runCodes(env, G, NOW); discord = 200; await runCodes(env, G, NOW + 300000);
ok(posts.length === 2 && JSON.parse(env.KV.m.get('codes:A')).length === 1, 'if Discord refuses, the next check tries again');
env = fresh(); discord = 'down'; await runCodes(env, G, NOW); discord = 200; await runCodes(env, G, NOW + 300000);
ok(posts.length === 0, 'if Discord never answers, it does not risk a double post');

env = fresh(); fileStatus = 404; await runCodes(env, G, NOW); fileStatus = 200; file = '<html>'; await runCodes(env, G, NOW); file = null; await runCodes(env, G, NOW);
ok(posts.length === 0, 'a missing or broken file is ignored');

ok(codesDue(Date.UTC(2026, 0, 1, 0, 5)) && !codesDue(Date.UTC(2026, 0, 1, 0, 6)), 'checks every 5 minutes');
env = fresh(); file = { kingdom: '174', codes: [line('TIMER1')] }; env.KV.m.set('guilds', JSON.stringify(G)); reads = 0;
const tick = async (t) => { const jobs = []; await worker.scheduled({ scheduledTime: t }, env, { waitUntil: (p) => jobs.push(p) }); await Promise.all(jobs); };
await tick(NOW + 60000); ok(reads === 0 && posts.length === 0, 'the timer skips the minutes in between');
await tick(NOW); ok(posts.length === 1, 'the timer posts a new code, even with slot reminders off');
file = null; globalThis.fetch = async () => { throw new Error('offline'); };
let threw = false; try { await tick(NOW); } catch (e) { threw = true; } ok(!threw, 'a network failure does not break the timer');

console.log('\n--- one code ---\n' + codeMessage('174', ['SANTAHEARD']) + '\n--- two codes ---\n' + codeMessage('174', ['SANTAHEARD', 'KS27TGS']) + '\n');
console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
