/* /kingdom: officers write the Kingdom 174 page on the website from Discord, and turn on the daily KvK prep post.
   /kingdom edit   a pop-up form with the text of one section. The website reads the texts from GET /kingdom.json (only the server in HOME_GUILD).
   /kingdom show   the texts as they are now.      /kingdom daily   posts what scores at the start of each KvK prep day (off until an officer turns it on).
   /kingdom reports   posts corrections from the website in that channel (reports.js).
   The page is public, so the form says so. KV keys: "page:<server>" { section: { text, at } }, "daily:<server>" { channel }, "day:<server>:<start>" (already posted). */
import { failed, once } from './book.js';
import { setReports } from './reports.js';
const MIN = 60000, DAY = 86400000, MANAGE_GUILD = 0x20n, ADMIN = 8n, MAX = 1500, LATE = 180;
export const SECTIONS = { news: 'News from the officers', buffs: 'Castle buffs', rules: 'Kingdom rules', more: 'Good to know' };
export const KINGDOM_COMMANDS = [{
  name: 'kingdom', description: 'The Kingdom 174 page on the website, and the daily KvK prep post', contexts: [0],
  options: [
    { type: 1, name: 'show', description: 'Show what the kingdom page says now' },
    { type: 1, name: 'edit', description: 'Officers: write a section of the kingdom page (anyone on the internet can read it)',
      options: [{ type: 3, name: 'section', description: 'Which part of the page', required: true, choices: Object.keys(SECTIONS).map((k) => ({ name: SECTIONS[k], value: k })) }] },
    { type: 1, name: 'daily', description: 'Officers: post in this channel what scores at the start of each KvK prep day',
      options: [{ type: 5, name: 'on', description: 'True turns it on in this channel, False turns it off', required: true }] },
    { type: 1, name: 'reports', description: 'Officers: post corrections from the website in this channel (pick a private one)',
      options: [{ type: 5, name: 'on', description: 'True turns it on in this channel, False turns it off', required: true }] }
  ]
}];
// The same calendar as the website's front page (todaydata.js): prep Day 1 starts at 00:00 UTC, every 28 days.
const KVK = Date.UTC(2026, 11, 28), LOOP = 28 * DAY;
export const PREP = [
  ['Truegold and buildings', 'Truegold, Tempered Truegold, building speedups and Intel missions', 'Pets, governor gear and hero gear'],
  ['Research and hero shards', 'Hero shards, Hero Roulette, Master Emblems, research speedups, Truegold Dust and gathering', 'Charms, pets, governor gear and hero gear'],
  ['Pets', 'Pet advancement, Taming Marks, Intel missions, and any hero shards or emblems you still have', 'Truegold, governor gear and hero gear'],
  ['Troops and charms', 'Troop training and promotion, charms and gathering', 'Governor gear, pets and Truegold. Hero gear scores today too, but keep it for Day 5 if you can'],
  ['Governor gear and hero gear', 'Governor gear, Forgehammers, Mithril, hero widgets, Intel missions, and Truegold or speedups you still have', '']
];
export function prepDay(now) { const at = KVK + Math.floor((now - KVK) / LOOP) * LOOP, d = Math.floor((now - at) / DAY); return now >= KVK && d < 5 ? { day: d + 1, at: at + d * DAY } : null; }
export function dailyPost(day, at, site) {
  const [name, use, save] = PREP[day - 1], end = at + (day === 5 ? 34 * 3600000 : DAY);
  return { content: '⚔️ **KvK prep Day ' + day + ': ' + name + '**\n✅ **Use today:** ' + use + '.' + (save ? '\n⛔ **Save:** ' + save + '.' : '') + '\n⏳ Ends <t:' + Math.floor(end / 1000) + ':R>.',
    allowed_mentions: { parse: [] }, components: site ? [{ type: 1, components: [{ type: 2, style: 5, label: 'My plan today', emoji: { name: '🌐' }, url: site + 'my-plan/' }, { type: 2, style: 5, label: 'KvK planner', url: site + 'kvk/' }] }] : [] };
}
const say = (content) => ({ type: 4, data: { content: content.slice(0, 2000), flags: 64, allowed_mentions: { parse: [] } } });
const officer = (it) => { try { return !!(BigInt((it.member && it.member.permissions) || '0') & (ADMIN | MANAGE_GUILD)); } catch (e) { return false; } };
const page = async (env, gid) => (await env.KV.get('page:' + gid, 'json')) || {};
const has = (k) => Object.prototype.hasOwnProperty.call(SECTIONS, k);

export async function handleKingdom(env, it, now) {
  now = now || Date.now(); const gid = String(it.guild_id || ''), site = env.PLANNER_URL || '';
  if (!gid) return say('Use this in the server.');
  if (it.type === 5) {
    const id = String(it.data.custom_id).split(':')[2]; if (!has(id)) return say('I do not know that section.');
    if (!officer(it)) return say('Only people with the Manage Server permission can change the kingdom page.');
    if (gid !== env.HOME_GUILD) return say('The website shows Kingdom 174 only, so I can only change it from the Kingdom 174 server.');
    const box = (it.data.components || []).map((c) => c.component || (c.components || [])[0] || {}).find((c) => c.custom_id === 'text'), text = String((box && box.value) || '').replace(/\r/g, '').trim().slice(0, MAX);
    const p = await page(env, gid); if (text) p[id] = { text, at: now }; else delete p[id];
    await env.KV.put('page:' + gid, JSON.stringify(p));
    return say((text ? '✅ Saved **' + SECTIONS[id] + '**.' : '✅ Removed **' + SECTIONS[id] + '** from the page.') + ' It can take a few minutes to show: ' + site + 'kingdom/');
  }
  const sub = (it.data.options || [])[0] || {}, opt = ((sub.options || [])[0] || {}).value;
  if (sub.name === 'show') {
    const p = await page(env, gid), ids = Object.keys(SECTIONS).filter((k) => p[k]);
    const text = ids.length ? ids.map((k) => '**' + SECTIONS[k] + '** (<t:' + Math.floor(p[k].at / 1000) + ':d>)\n' + (p[k].text.length > 400 ? p[k].text.slice(0, 400) + '…' : p[k].text)).join('\n\n') : 'The officers have not written anything yet.';
    return say(text + '\n\n' + site + 'kingdom/');
  }
  if (!officer(it)) return say('Only people with the Manage Server permission can do that.');
  if (sub.name === 'edit') {
    if (!has(opt)) return say('I do not know that section.');
    if (gid !== env.HOME_GUILD) return say('The website shows Kingdom 174 only, so I can only change it from the Kingdom 174 server.');
    const cur = (await page(env, gid))[opt];
    return { type: 9, data: { custom_id: 'k:save:' + opt, title: SECTIONS[opt].slice(0, 45), components: [{ type: 18, label: 'Text for the website', description: 'Anyone can read this page. Keep battle plans in Discord. Leave it empty to remove it.', component: { type: 4, custom_id: 'text', style: 2, required: false, max_length: MAX, value: cur ? cur.text : '' } }] } };
  }
  if (sub.name === 'daily') {
    if (opt !== true) { await env.KV.delete('daily:' + gid); return say('🔕 The daily KvK prep post is off.'); }
    await env.KV.put('daily:' + gid, JSON.stringify({ channel: String(it.channel_id) }));
    return say('✅ I will post here at 00:00 UTC on each of the five KvK prep days. Make sure I can send messages in this channel. `/kingdom daily on:False` turns it off.');
  }
  if (sub.name === 'reports') {
    if (gid !== env.HOME_GUILD) return say('Corrections go to the Kingdom 174 server only.');
    return say(await setReports(env, gid, String(it.channel_id), opt === true));
  }
  return say('I do not know that command.');
}

// What the website reads. Texts only: no names, no server id.
export async function kingdomJson(env) {
  const p = env.HOME_GUILD ? await page(env, env.HOME_GUILD) : {}, out = Object.keys(SECTIONS).filter((k) => p[k] && p[k].text).map((k) => ({ id: k, title: SECTIONS[k], text: p[k].text, at: p[k].at }));
  return new Response(JSON.stringify({ sections: out }), { headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=120' } });
}

// Runs every minute. Posts once for each prep day; for the first three hours it catches up after a failed or missed run.
export async function runDaily(env, guilds, now, run) {
  const d = prepDay(now), sent = []; if (!d) return sent;
  const late = Math.floor((now - d.at) / MIN); if (late > LATE || late % 5) return sent;   // every five minutes, so the "already posted" note has time to spread
  for (const gid of Object.keys(guilds)) {
    const c = await env.KV.get('daily:' + gid, 'json'), key = 'day:' + gid + ':' + d.at; if (!c || !c.channel || !(await once(env, key, now))) continue; if (run) run.left--;
    let r = null; try { r = await fetch('https://discord.com/api/v10/channels/' + c.channel + '/messages', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bot ' + env.DISCORD_TOKEN }, body: JSON.stringify(dailyPost(d.day, d.at, env.PLANNER_URL || '')) }); } catch (e) { /* no answer: it may have been posted, so do not try again */ }
    if (r && !r.ok) await failed(env, key);
    sent.push({ gid, day: d.day, status: r ? r.status : 0 });
  }
  return sent;
}
