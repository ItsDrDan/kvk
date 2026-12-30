// Run: node test/test-translate.js   (the model and Discord are faked; nothing is sent)
import worker, { COMMANDS } from '../src/index.js';
import { findLang, suggest, messageText, LANGS, GAME_WORDS, languageMenu } from '../src/translate.js';

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL: ' + m); } else console.log('ok: ' + m); };
const store = new Map(); let puts = 0;
let refuse = false; const calls = []; let answer = 'ko\nhello', asked = null;
const kp = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const toHex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const env = {
  KV: { get: async (k) => store.get(k) ?? null, put: async (k, v) => { puts++; store.set(k, v); }, delete: async (k) => { store.delete(k); } },
  AI: { run: async (m, q) => { asked = q; if (answer instanceof Error) throw answer; return { choices: [{ finish_reason: 'stop', message: { content: answer } }] }; } },
  DISCORD_PUBLIC_KEY: toHex(await crypto.subtle.exportKey('raw', kp.publicKey))
};
globalThis.fetch = async (url, init) => { calls.push({ url: String(url), method: init.method, body: init.body ? JSON.parse(init.body) : null }); return new Response('{}', { status: refuse && init.method === 'POST' ? 403 : 200 }); };

// Sends a signed request through the whole worker, then waits for the background work.
async function send(it) {
  calls.length = 0; asked = null; const jobs = [];
  const text = JSON.stringify(Object.assign({ type: 2, application_id: '42', token: 'tok', guild_id: 'G', locale: 'en-US', member: { user: { id: '7' } } }, it));
  const sig = toHex(await crypto.subtle.sign({ name: 'Ed25519' }, kp.privateKey, new TextEncoder().encode('1' + text)));
  const res = await worker.fetch(new Request('https://b.example/', { method: 'POST', body: text, headers: { 'X-Signature-Ed25519': sig, 'X-Signature-Timestamp': '1' } }), env, { waitUntil: (p) => jobs.push(p) });
  const out = await res.json(); await Promise.all(jobs); return out;
}
const tr = (msg, extra) => send(Object.assign({ data: { type: 3, name: 'Translate', target_id: 'm', resolved: { messages: { m: typeof msg === 'string' ? { content: msg } : msg } } } }, extra));
const cmd = (name, o, extra) => send(Object.assign({ data: { name, options: Object.keys(o).map((k) => ({ name: k, value: o[k] })) } }, extra));

let r = await tr('안녕');
ok(r.type === 5 && r.data.flags === 64, 'Translate answers at once, private to the person who asked');
ok(calls.length === 1 && calls[0].method === 'PATCH' && calls[0].url.endsWith('/webhooks/42/tok/messages/@original') && calls[0].body.content === '-# 🌐 Korean → English\nhello', 'the translation fills in the waiting reply');
ok(calls[0].body.allowed_mentions.parse.length === 0, 'a translation never pings anyone');
await tr('hi', { locale: 'pt-BR' });
ok(asked.messages[0].content.includes('into Portuguese'), 'the default is the Discord app language');
await tr('hi', { locale: 'xx' });
ok(asked.messages[0].content.includes('into English'), 'an unknown app language falls back to English');

r = await cmd('language', { language: 'ar' });
ok(/Arabic/.test(r.data.content) && r.data.flags === 64 && store.get('lang:7') === 'ar', '/language saves a choice, private reply');
await cmd('language', { language: 'العربية' });
ok(puts === 1, 'picking the same language again writes nothing');
await tr('안녕');
ok(asked.messages[0].content.includes('into Arabic'), 'a saved choice wins over the app language');
await tr('안녕', { member: { user: { id: '8' } } });
ok(asked.messages[0].content.includes('into English'), "one person's choice does not change anyone else's");
r = await cmd('language', { language: 'klingon' });
ok(/do not know/.test(r.data.content) && store.get('lang:7') === 'ar', 'an unknown language is refused and the old choice stays');
r = await cmd('language', { language: 'auto' });
ok(!store.has('lang:7') && /English/.test(r.data.content), 'Automatic clears the choice');

answer = 'en\nhello'; await tr('hello');
ok(/already in English/.test(calls[0].body.content), 'a message already in your language says so');
answer = 'zh-CN\n谁来'; await tr('誰來', { locale: 'zh-CN' });
ok(calls[0].body.content.includes('Traditional) → Chinese (Simplified)'), 'traditional to simplified Chinese is translated');

answer = 'es\nsend to [[0]] at [[1]] see [[2]]'; await tr('envia a <@123> a las <t:99:t> ver https://x.io/?k=1');
ok(!/<@123>|https/.test(asked.messages[1].content) && calls[0].body.content.endsWith('send to <@123> at <t:99:t> see https://x.io/?k=1'), 'mentions, times and links come through unchanged');
answer = 'es\nlook'; await tr('mira https://x.io/a');
ok(calls[0].body.content.endsWith('look https://x.io/a'), 'a link the model dropped is put back');

answer = 'ko\nhello'; r = await tr({ content: '', attachments: [{}] });
ok(r.type === 4 && r.data.flags === 64 && !asked, 'a picture with no text gets a clear answer and uses no allowance');
ok(messageText({ content: '', message_snapshots: [{ message: { content: 'fwd' } }] }) === 'fwd' && messageText({ embeds: [{ type: 'rich', title: 'A', description: 'B' }] }) === 'A\nB', 'forwarded messages and bot posts are read');
answer = 'ko\n' + 'x'.repeat(3000); await tr('길다');
ok(calls[0].body.content === '' && calls[0].body.embeds[0].description.length > 3000, 'a long translation goes in an embed');
answer = 'no form at all'; await tr('안녕');
ok(/could not translate/.test(calls[0].body.content), 'a badly formed answer is not shown as a translation');
answer = new Error('4006: you have used up your daily free allocation of 10,000 neurons'); await tr('안녕');
ok(/used up/.test(calls[0].body.content) && /<t:\d+:R>/.test(calls[0].body.content), 'the daily limit is explained with the reset time');

asked = null; r = await cmd('say', { text: 'New page @everyone' });
ok(r.type === 4 && !r.data.flags && r.data.content === 'New page @everyone' && r.data.allowed_mentions.parse.length === 0 && !asked && !calls.length, '/say with no language posts only the message, with no translation and no pings');
r = await cmd('say', { language: 'klingon', text: 'hi' }); ok(r.data.flags === 64 && /do not know/.test(r.data.content), '/say with an unknown language tells only the sender');
r = await cmd('say', { language: 'ko', text: 'secret plan' });
ok(calls[0].method === 'DELETE' && calls[1].body.flags === 64 && calls[1].body.content.includes('secret plan'), 'when /say fails, the public reply is removed and only the sender is told');
answer = 'en\n안녕 @everyone'; r = await cmd('say', { language: 'Korean', text: 'hi @everyone' });
ok(r.type === 5 && !r.data.flags && calls[0].body.content === 'hi @everyone\n-# 🌐 Korean\n안녕 @everyone' && calls[0].body.allowed_mentions.parse.length === 0, '/say posts both versions publicly and cannot ping everyone');

r = await send({ type: 4, data: { name: 'say', options: [{ name: 'language', value: 'port', focused: true }] } });
ok(r.type === 8 && r.data.choices.length === 1 && r.data.choices[0].value === 'pt-BR', 'typing "port" suggests Portuguese');
r = await send({ type: 4, data: { name: 'language', options: [{ name: 'language', value: '', focused: true }] } });
ok(r.data.choices.length === 25 && r.data.choices[0].value === 'auto', 'the /language list starts with Automatic and stays within 25');
ok(Object.keys(LANGS).every((c) => findLang(c) === c && findLang(LANGS[c][0]) === c && findLang(LANGS[c][1]) === c), 'every language is found by code, English name and own name');
ok(['es-ES', 'en-GB', 'pt', 'zh', 'nb'].every(findLang) && suggest('espanol')[0].value === 'es-419', 'other codes and missing accents still work');
ok(COMMANDS.map((c) => c.name).join() === 'kvk,event,calc,gear,charms,pets,herogear,kingdom,Translate,Post translation,language,say,guide,remind' && !COMMANDS[8].description, 'register sends all fourteen commands in the form Discord expects');
ok(Object.keys(GAME_WORDS).every((c) => LANGS[c] && GAME_WORDS[c].length === 9 && GAME_WORDS[c].every(Boolean)), 'every game-word list is complete');
// Post translation
const mine = { id: '555', content: 'Rally at 14:30 <@9>', author: { id: '7', username: 'dan' } };
const pick = (msg, extra) => send(Object.assign({ channel_id: 'C', member: { nick: '[XXX] Dr*Dan', user: { id: '7' } }, data: { type: 3, name: 'Post translation', target_id: '555', resolved: { messages: { 555: msg } } } }, extra));
r = await pick(mine);
const shown = r.data;
ok(r.type === 4 && shown.flags === 64 && !asked && !calls.length, 'Post translation first shows a private menu and posts nothing');
ok(shown.components.slice(0, 3).flatMap((x) => x.components).map((b) => b.label).join() === 'Spanish,Russian,Korean,Japanese,Arabic,Turkish,French,Italian,Indonesian,Chinese (Simplified),Chinese (Traditional)' && shown.components.length <= 5, 'eleven one-tap language buttons, within the Discord row limit');
const ids = languageMenu().flatMap((x) => x.components.flatMap((c) => c.options ? c.options.map((o) => o.value) : [c.custom_id.slice(5)]));
ok(new Set(ids).size === Object.keys(LANGS).length && ids.length === Object.keys(LANGS).length && languageMenu().every((x) => !x.components[0].options || x.components[0].options.length <= 25), 'every language is offered once, within the Discord list limit');
const tap = (data) => send({ type: 3, data, message: { embeds: shown.embeds } });
answer = 'en\nRalli 14:30 [[0]] @everyone';
r = await tap({ custom_id: 'post:tr' });
ok(r.type === 7 && r.data.components.length === 0, 'the buttons disappear while it works, so it cannot post twice');
ok(asked.messages[0].content.includes('into Turkish') && calls[0].method === 'POST' && calls[0].url.endsWith('/webhooks/42/tok') && !calls[0].body.flags, 'tapping Turkish posts a Turkish translation for everyone');
ok(calls[0].body.content === '-# 🌐 **[XXX] DrDan** · English → Turkish · [original](<https://discord.com/channels/G/C/555>)\nRalli 14:30 <@9> @everyone' && calls[0].body.allowed_mentions.parse.length === 0, 'the post names the writer, links the original and pings nobody');
ok(calls[1].method === 'PATCH' && /Posted in Turkish/.test(calls[1].body.content) && calls[1].body.components.length === 5, 'the private menu comes back for another language');
await tap({ custom_id: 'postlist:0', values: ['de'] });
ok(asked.messages[0].content.includes('into German') && calls[0].method === 'POST', 'a language from the list works too');
answer = 'tr\nmerhaba'; await tap({ custom_id: 'post:tr' });
ok(calls.length === 1 && /already in Turkish/.test(calls[0].body.content), 'a message already in that language is not posted');
answer = new Error('boom'); await tap({ custom_id: 'post:tr' });
ok(calls.length === 1 && calls[0].method === 'PATCH' && /Nothing was posted/.test(calls[0].body.content), 'a failed translation stays private');
answer = 'en\nx'; refuse = true; await tap({ custom_id: 'post:tr' }); refuse = false;
ok(/Nothing was posted/.test(calls[1].body.content), 'when Discord refuses the post, the person is told');
r = await tap({ custom_id: 'other' });
ok(r.type === 4 && r.data.flags === 64 && !calls.length, 'an unknown button does nothing');
r = await pick({ id: '555', content: '', author: { id: '7' } });
ok(/no text/.test(r.data.content), 'a picture with no text cannot be posted');
const reader = { member: { permissions: '1024', user: { id: '7' } } }; calls.length = 0;
r = await pick({ id: '555', content: 'Hola', author: { username: 'a' } }, reader); ok(r.type === 4 && /cannot post in this channel/.test(r.data.content), 'Post translation does not write for someone who may only read');
r = await send(Object.assign({ data: { name: 'say', options: [{ name: 'text', value: 'hi' }] } }, reader)); ok(r.data.flags === 64 && /cannot post/.test(r.data.content) && !calls.length, 'and neither does /say');
r = await send({ data: { name: 'say', options: [{ name: 'text', value: 'hi' }] }, member: { permissions: String(1n << 38n), user: { id: '7' } }, channel: { type: 11 } }); ok(r.data.content === 'hi', 'in a thread the thread permission counts');
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
