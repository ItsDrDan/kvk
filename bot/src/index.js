/* Kingdom 174 Bot (KvK Signup's Discord bot; Cloudflare Worker).
   - Slash commands arrive as HTTP posts from Discord (no always-on process).
   - A timer (cron) posts a reminder before each published slot.
   - Reads the same Firebase data as the web page, signed in as an anonymous reader. It writes only
     one thing there: who is an officer of kingdom 174 (officer.js).
   - Translate, Post translation, /language and /say live in translate.js.
   - New gift codes are announced by codes.js.
   - /event and its reminders live in events.js; /remind (private messages) in personal.js.
   - The calculators (/calc, /gear, /charms, /pets, /herogear) live in calc.js, with their numbers in gear.js and calcdata.js.
     sitelink.js adds the button that opens the same numbers on the Kingdom 174 website.
   - /kingdom (the website's kingdom page and the daily KvK prep post) lives in kingdom.js.
   - /guide lives in guides.js. Corrections from the website's guides (POST /report) live in reports.js.
   KV keys: "guilds" (server → kingdom settings), "fbauth" (Firebase sign-in), "sent:…" (reminders already posted). */
import E from '../../engine.js';
import { failed, newRun, once } from './book.js';
import { codesDue, runCodes } from './codes.js';
import { Chat, keepChatting } from './chat.js';
import { EVENT_COMMANDS, handleEvent, handleEventButton, runEvents } from './events.js';
import { CALC_COMMANDS, handleCalc } from './calc.js';
import { withSite } from './sitelink.js';
import { KINGDOM_COMMANDS, handleKingdom, kingdomJson, prepDay, runDaily } from './kingdom.js';
import { checkOfficers, claim, officerLink, officersDue, setRoles } from './officer.js';
import { GUIDE_COMMANDS, handleGuide } from './guides.js';
import { REMIND_COMMANDS, checkPersonal, handleRemind, runPersonal } from './personal.js';
import { takeReport } from './reports.js';
import { TRANSLATE_COMMANDS, handleTranslate } from './translate.js';

const EPHEMERAL = 64;
const MANAGE_GUILD = 0x20n;

export const COMMANDS = [{
  name: 'kvk',
  description: 'KvK signup: castle position schedule, your slot, roster',
  options: [
    { type: 1, name: 'link', description: 'Get the signup link' },
    { type: 1, name: 'myslot', description: 'Show your castle position slots',
      options: [{ type: 3, name: 'name', description: 'Your name in the game, if the bot cannot match you', required: false }] },
    { type: 1, name: 'schedule', description: 'Show the published schedule for a prep day',
      options: [{ type: 4, name: 'day', description: 'Prep day 1 to 5 (default: today)', required: false, min_value: 1, max_value: 5 }] },
    { type: 1, name: 'signups', description: 'Show who has asked for positions on a prep day, in rank order',
      options: [{ type: 4, name: 'day', description: 'Prep day 1 to 5 (default: today)', required: false, min_value: 1, max_value: 5 }] },
    { type: 1, name: 'missing', description: 'List members with no signup for a prep day',
      options: [{ type: 4, name: 'day', description: 'Prep day 1 to 5 (default: today)', required: false, min_value: 1, max_value: 5 }] },
    { type: 1, name: 'roster', description: 'Show the kingdom roster: TC level, troop tier, rally leads' },
    { type: 1, name: 'officer', description: 'R4 and R5: get a private link that makes your device an officer on the signup page' },
    { type: 1, name: 'officer-roles', description: 'Officers: pick which Discord roles can use /kvk officer',
      options: [{ type: 8, name: 'role', description: 'For example R4', required: true }, { type: 8, name: 'second-role', description: 'For example R5', required: false }] },
    { type: 1, name: 'setup', description: 'Officers: link this server to a kingdom and choose the reminder channel',
      options: [
        { type: 3, name: 'kingdom', description: 'Kingdom number or code used on the signup page', required: true },
        { type: 7, name: 'channel', description: 'Channel for slot reminders', required: true, channel_types: [0, 5] },
        { type: 5, name: 'reminders', description: 'Post a reminder before each slot (default: on)', required: false }
      ] }
  ]
}, ...EVENT_COMMANDS, ...CALC_COMMANDS, ...KINGDOM_COMMANDS, ...TRANSLATE_COMMANDS, ...GUIDE_COMMANDS, ...REMIND_COMMANDS];

// ---------- small helpers ----------
const pad = (x) => (x < 10 ? '0' : '') + x;
const utc = (ms) => { const t = new Date(ms); return pad(t.getUTCHours()) + ':' + pad(t.getUTCMinutes()); };
const ts = (ms, style) => '<t:' + Math.floor(ms / 1000) + ':' + style + '>';
const num = (x) => Math.round(E.num(x)).toLocaleString('en-US');
const slotStart = (s, d, i) => E.num(s.kvkStart) + (d - 1) * 86400000 + i * E.num(s.slotMinutes) * 60000;
const today = (s, now) => Math.min(5, Math.max(1, Math.floor((now - E.num(s.kvkStart)) / 86400000) + 1));
const positionsOn = (s, d) => E.arr(s.positions).filter((p) => E.arr(p.days).map(Number).includes(Number(d)));
const clean = (t) => String(t == null ? '' : t).replace(/[\\*_~`|>@#]/g, '').slice(0, 40);
const mname = (members, u) => { const m = (members || {})[u]; return m && m.name ? (m.tag ? '[' + clean(m.tag) + '] ' : '') + clean(m.name) : 'Unknown member'; };
const mention = (members, u) => { const m = (members || {})[u] || {}; return /^\d{15,20}$/.test(m.discord || '') ? '<@' + m.discord + '>' : mname(members, u); };
const norm = (t) => String(t || '').replace(/\[[^\]]*\]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
function fit(lines, max) {
  const out = []; let len = 0;
  for (let i = 0; i < lines.length; i++) {
    if (len + lines[i].length + 1 > (max || 1850)) { out.push('…and ' + (lines.length - i) + ' more. See the signup page for the full list.'); break; }
    out.push(lines[i]); len += lines[i].length + 1;
  }
  return out.join('\n');
}
// A message holds 2,000 characters; a long list (a full day of slots) goes in an embed, which holds 4,096.
const reply = (content, ephemeral) => ({ type: 4, data: Object.assign(content.length > 1900 ? { embeds: [{ description: content.slice(0, 4096) }] } : { content: content }, { flags: ephemeral ? EPHEMERAL : 0, allowed_mentions: { parse: [] } }) });
const LONG = 3900;

// ---------- Firebase ----------
// Several reads start at the same moment: they share one sign-in, so it is also saved only once.
const signing = new WeakMap();
function fbToken(env) {
  if (!signing.has(env)) signing.set(env, signIn(env).finally(() => signing.delete(env)));
  return signing.get(env);
}
async function signIn(env) {
  const now = Date.now();
  let a = await env.KV.get('fbauth', 'json');
  if (a && a.exp > now + 120000) return a.idToken;
  let r, j;
  if (a && a.refresh) {
    r = await fetch('https://securetoken.googleapis.com/v1/token?key=' + env.FIREBASE_API_KEY, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(a.refresh) });
    j = await r.json();
    // Only a sign-in that Firebase says is gone gets replaced: a new one could no longer change officers (its id is in the rules).
    if (!r.ok && !/TOKEN_EXPIRED|USER_DISABLED|USER_NOT_FOUND|INVALID_REFRESH_TOKEN/.test(JSON.stringify(j))) throw new Error('Firebase sign-in failed');
    if (r.ok && j.id_token) a = { idToken: j.id_token, refresh: j.refresh_token, exp: now + Number(j.expires_in) * 1000 };
    else a = null;
  }
  if (!a || !a.idToken || a.exp <= now + 120000) {
    r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=' + env.FIREBASE_API_KEY, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }) });
    j = await r.json();
    if (!r.ok || !j.idToken) throw new Error('Firebase sign-in failed');
    a = { idToken: j.idToken, refresh: j.refreshToken, exp: now + Number(j.expiresIn) * 1000 };
  }
  await env.KV.put('fbauth', JSON.stringify(a));
  return a.idToken;
}
async function fbGet(env, code, path) {
  const tok = await fbToken(env);
  const r = await fetch(env.FIREBASE_DB_URL + '/k/' + encodeURIComponent(code) + '/' + path + '.json?auth=' + tok);
  if (!r.ok) throw new Error('Firebase read failed (' + r.status + ')');
  return r.json();
}
async function fbPut(env, code, path, value) {
  const r = await fetch(env.FIREBASE_DB_URL + '/k/' + encodeURIComponent(code) + '/' + path + '.json?auth=' + await fbToken(env), { method: 'PUT', body: JSON.stringify(value) });
  if (r.body) await r.body.cancel(); return r.ok;
}
const db = (env) => ({ get: (k, p) => fbGet(env, k, p), put: (k, p, v) => fbPut(env, k, p, v) });
async function load(env, code, paths) {
  const vals = await Promise.all(paths.map((p) => fbGet(env, code, p)));
  const out = {}; paths.forEach((p, i) => { out[p] = vals[i]; });
  return out;
}

// ---------- commands ----------
const getGuilds = async (env) => (await env.KV.get('guilds', 'json')) || {};

function findMember(members, user, nick, wanted) {
  const ids = Object.keys(members || {});
  let hit = ids.filter((u) => members[u].discord && members[u].discord === user.id);
  if (hit.length) return hit;
  const names = wanted ? [norm(wanted)] : [norm(nick), norm(user.global_name), norm(user.username)];
  for (const n of names) {
    if (!n) continue;
    hit = ids.filter((u) => norm(members[u].name) === n);
    if (hit.length) return hit;
  }
  return [];
}

export async function handleCommand(env, it, now) {
  now = now || Date.now();
  const sub = (it.data.options || [])[0] || {}, opts = {};
  (sub.options || []).forEach((o) => { opts[o.name] = o.value; });
  const guilds = await getGuilds(env), g = guilds[it.guild_id];
  const user = (it.member && it.member.user) || it.user || {};

  if (sub.name === 'officer-roles') { let ok = false; try { ok = !!(BigInt((it.member && it.member.permissions) || '0') & MANAGE_GUILD); } catch (e) { /* none */ } return setRoles(env, it, guilds, opts, ok); }
  if (sub.name === 'setup') {
    let perms = 0n; try { perms = BigInt((it.member && it.member.permissions) || '0'); } catch (e) { /* none */ }
    if (!(perms & MANAGE_GUILD)) return reply('Only people with the Manage Server permission can run setup.', true);
    const code = String(opts.kingdom || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 20);
    if (code.length < 3) return reply('The kingdom code needs at least 3 letters or numbers.', true);
    const owner = await fbGet(env, code, 'owner');
    if (!owner) return reply('Nobody has set up kingdom `' + code + '` on the signup page yet. Open ' + env.SITE_URL + '?k=' + code + ' and tap Set up first.', true);
    guilds[it.guild_id] = Object.assign({ k: code, channel: String(opts.channel), remind: opts.reminders !== false }, g && g.officers ? { officers: g.officers } : {});
    await env.KV.put('guilds', JSON.stringify(guilds));
    return reply('This server now uses kingdom `' + code + '`. Slot reminders ' + (opts.reminders === false ? 'are off.' : 'will post in <#' + opts.channel + '>. Make sure I can send messages there.') +
      '\nIf an officer has "Post a Discord reminder" ticked on the signup page, untick it, or each reminder will post twice.', true);
  }
  if (!g) return reply('This server is not linked to a kingdom yet. Someone with Manage Server should run `/kvk setup`.', true);
  if (sub.name === 'officer') return officerLink(env, it, g, now);
  const link = env.SITE_URL + '?k=' + g.k;
  if (sub.name === 'link') return reply('Sign up for castle positions and rallies here: ' + link, false);

  const settings = await fbGet(env, g.k, 'settings');
  if (!settings) return reply('I could not read the settings for kingdom `' + g.k + '`.', true);
  const d = Number(opts.day) || today(settings, now), dd = E.dayDef(settings, d);

  if (sub.name === 'myslot') {
    const x = await load(env, g.k, ['members', 'assign']);
    const me = findMember(x.members, user, it.member && it.member.nick, opts.name);
    if (!me.length) return reply((opts.name ? 'I found no member named "' + clean(opts.name) + '".' : 'I could not match your Discord name to a member.') +
      ' Try `/kvk myslot name:` with your exact in-game name, or add your Discord user ID on the signup page: ' + link, true);
    const rows = [];
    Object.keys(x.assign || {}).forEach((day) => Object.keys(x.assign[day] || {}).forEach((p) => {
      const map = x.assign[day][p] || {};
      Object.keys(map).forEach((i) => { if (me.includes(map[i])) rows.push({ at: slotStart(settings, Number(day), Number(i)), d: day, p: p }); });
    }));
    rows.sort((a, b) => a.at - b.at);
    const pn = (id) => clean((E.arr(settings.positions).find((p) => p.id === id) || {}).name || 'Position');
    if (!rows.length) return reply('**' + mname(x.members, me[0]) + '**: no slot yet. Officers publish the schedule after signups close.', true);
    return reply(fit(['**' + mname(x.members, me[0]) + '**, your slots:'].concat(rows.map((r) =>
      'Day ' + r.d + ' · ' + pn(r.p) + ': ' + ts(r.at, 'F') + ' (`' + utc(r.at) + ' UTC`), ' + ts(r.at, 'R')))), true);
  }

  if (sub.name === 'schedule') {
    const x = await load(env, g.k, ['members', 'assign']);
    const L = [], poss = positionsOn(settings, d);
    if (!poss.length) return reply('No castle position is handed out on Day ' + d + '.', false);
    poss.forEach((p) => {
      const map = ((x.assign || {})[d] || {})[p.id] || {}, ks = Object.keys(map).map(Number).sort((a, b) => a - b);
      L.push('**Day ' + d + ' (' + clean(dd.theme) + '): ' + clean(p.name) + ' +' + E.num(p.pct) + '% ' + clean(p.kind) + '**');
      if (!ks.length) L.push('Not published yet.');
      ks.forEach((i) => { const at = slotStart(settings, d, i); L.push('`' + utc(at) + ' UTC` ' + ts(at, 't') + '  ' + mname(x.members, map[i])); });
    });
    return reply(fit(L, LONG), false);
  }

  if (sub.name === 'signups') {
    const x = await load(env, g.k, ['members', 'signups/' + d]);
    const sus = x['signups/' + d] || {}, L = [], poss = positionsOn(settings, d);
    let tot = 0; Object.keys(sus).forEach((u) => { tot += E.planPoints(settings, d, sus[u].plan).total; });
    L.push('**Day ' + d + ' (' + clean(dd.theme) + ')**: ' + Object.keys(sus).length + ' signed up, ' + num(tot) + ' planned points.');
    poss.forEach((p) => {
      const res = E.assign(settings, d, p, sus, {});
      L.push('**' + clean(p.name) + '**: ' + res.ranked.length + ' asked, ' + Object.keys(res.slots).length + ' would get a slot, ' + res.waitlist.length + ' on the waitlist.');
      res.ranked.forEach((r) => L.push(r.rank + '. ' + mname(x.members, r.uid) + ': ' + num(r.score) + (r.placed ? '' : ' (waitlist)')));
    });
    const foot = 'Draft ranking. Officer choices and the published schedule are on the page: ' + link;
    return reply(fit(L, LONG - foot.length) + '\n' + foot, false);
  }

  if (sub.name === 'missing') {
    const x = await load(env, g.k, ['members', 'signups/' + d]);
    const sus = x['signups/' + d] || {}, miss = Object.keys(x.members || {}).filter((u) => !sus[u]);
    return reply(fit(['**No Day ' + d + ' (' + clean(dd.theme) + ') signup yet (' + miss.length + '):**',
      miss.length ? miss.map((u) => mname(x.members, u)).join(', ') : 'Nobody. Everyone on the page is signed up.', 'Sign up: ' + link]), false);
  }

  if (sub.name === 'roster') {
    const x = await load(env, g.k, ['members', 'rally/pool']);
    const pool = x['rally/pool'] || {}, ids = Object.keys(pool).filter((u) => pool[u].role);
    if (!ids.length) return reply('Nobody has filled in rally info yet. Rallies tab: ' + link, false);
    ids.sort((a, b) => E.num(pool[b].tc) - E.num(pool[a].tc) || E.num(pool[b].tier) - E.num(pool[a].tier) || E.num(pool[b].march) - E.num(pool[a].march));
    const role = { lead: 'Lead', join: 'Joiner', both: 'Lead or joiner' };
    return reply(fit(['**Kingdom roster (' + ids.length + ')**'].concat(ids.map((u) => {
      const q = pool[u];
      return mname(x.members, u) + ': ' + [q.tc ? 'TC ' + E.num(q.tc) : '', q.tier ? 'T' + E.num(q.tier) : '', role[q.role], q.cap ? 'rally ' + num(q.cap) : '', 'march ' + num(q.march), clean(q.troop)].filter(Boolean).join(', ');
    })), LONG), false);
  }
  return reply('I do not know that command.', true);
}

// ---------- reminders ----------
export async function runReminders(env, now, run) {
  now = now || Date.now(); run = run || newRun();
  const guilds = await getGuilds(env), sent = [];
  for (const gid of Object.keys(guilds)) {
    const g = guilds[gid];
    if (!g.remind || !g.channel) continue;
    try {
      run.left -= 3;
      const x = await load(env, g.k, ['settings', 'assign']);
      const s = x.settings; if (!s || !x.assign) continue;
      const lead = (E.num(s.remindMinutes) || 10) * 60000;
      let members = null;
      for (const d of Object.keys(x.assign)) for (const p of Object.keys(x.assign[d] || {})) {
        const map = x.assign[d][p] || {};
        for (const i of Object.keys(map)) {
          const at = slotStart(s, Number(d), Number(i));
          const left = at - now;
          if (left <= 0 || left > lead) continue;
          // The timer runs once a minute. Later minutes catch up slots published late, and try again when Discord refused.
          const key = 'sent:' + g.k + ':' + d + ':' + p + ':' + i + ':' + at;
          if (run.left < 2 || !(await once(env, key, now))) continue;
          run.left--;
          if (!members) members = await fbGet(env, g.k, 'members');
          const pos = E.arr(s.positions).find((q) => q.id === p) || {}, next = map[Number(i) + 1];
          const content = '⏰ ' + mention(members, map[i]) + ' your **' + clean(pos.name || 'position') + '** slot starts ' + ts(at, 'R') + ' (`' + utc(at) + ' UTC`).' +
            (next ? ' Next up after that: ' + mention(members, next) + '.' : '');
          const r = await fetch('https://discord.com/api/v10/channels/' + g.channel + '/messages', {
            method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bot ' + env.DISCORD_TOKEN },
            body: JSON.stringify({ content: content, allowed_mentions: { parse: ['users'] } }) });
          if (!r.ok) await failed(env, key);
          sent.push({ guild: gid, key: key, ok: r.ok, status: r.status });
        }
      }
    } catch (e) { sent.push({ guild: gid, error: String(e && e.message || e) }); }
  }
  return sent;
}

// ---------- Discord plumbing ----------
const hex = (h) => new Uint8Array((h.match(/.{1,2}/g) || []).map((b) => parseInt(b, 16)));
async function verify(env, request, body) {
  const sig = request.headers.get('X-Signature-Ed25519'), t = request.headers.get('X-Signature-Timestamp');
  if (!sig || !t || !env.DISCORD_PUBLIC_KEY) return false;
  try {
    const key = await crypto.subtle.importKey('raw', hex(env.DISCORD_PUBLIC_KEY), { name: 'Ed25519' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'Ed25519' }, key, hex(sig), new TextEncoder().encode(t + body));
  } catch (e) { return false; }
}
const json = (o, status) => new Response(JSON.stringify(o), { status: status || 200, headers: { 'Content-Type': 'application/json' } });

import { saveAbout } from './profile.js';
export { Chat };   // answers when someone tags the bot (chat.js)
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/') return new Response('Kingdom 174 Bot is running.');
    if (request.method === 'GET' && url.pathname === '/kingdom.json') return kingdomJson(env);
    // Registers the fixed command list above and the description on the bot's profile. Safe to open more than once: it always sends the same list.
    if (request.method === 'GET' && url.pathname === '/register') {
      const told = await saveAbout(env);
      const r = await fetch('https://discord.com/api/v10/applications/' + env.DISCORD_APP_ID + '/commands', {
        method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: 'Bot ' + env.DISCORD_TOKEN }, body: JSON.stringify(COMMANDS) });
      return new Response(r.ok ? 'Commands registered. They can take a minute to show up in Discord.' + (told ? '' : ' The profile description was not saved.') : 'Discord refused the command list (' + r.status + '). Check the app id and bot token.', { status: r.ok ? 200 : 502 });
    }
    if (url.pathname === '/officer' && /^(POST|OPTIONS)$/.test(request.method)) return claim(env, request, await getGuilds(env), db(env), Date.now());
    if (url.pathname === '/report' && /^(POST|OPTIONS)$/.test(request.method)) return takeReport(env, request, Date.now());
    if (request.method !== 'POST') return new Response('Not found', { status: 404 });
    const body = await request.text();
    if (!(await verify(env, request, body))) return new Response('Bad request signature', { status: 401 });
    const it = JSON.parse(body);
    if (it.type === 1) return json({ type: 1 });
    if (it.type === 2 && it.data && it.data.name === 'kvk') {
      try { return json(await handleCommand(env, it)); }
      catch (e) { return json(reply('Something went wrong reading the signup data. Try again in a minute.', true)); }
    }
    if ((it.type === 2 && it.data && CALC_COMMANDS.some((c) => c.name === it.data.name)) || ((it.type === 3 || it.type === 5) && it.data && /^c:/.test(String(it.data.custom_id || '')))) {
      try { return json(withSite(it, handleCalc(it), env.PLANNER_URL) || reply('I do not know that button. Run `/calc` again.', true)); }
      catch (e) { return json(reply('Something went wrong. Try again in a minute.', true)); }
    }
    if ((it.type === 2 && it.data && it.data.name === 'kingdom') || (it.type === 5 && it.data && /^k:save:/.test(String(it.data.custom_id || '')))) {
      try { return json(await handleKingdom(env, it)); }
      catch (e) { return json(reply('Something went wrong. Try again in a minute.', true)); }
    }
    if ((it.type === 2 || it.type === 4) && it.data && it.data.name === 'event') {
      try { return json(await handleEvent(env, it, Date.now(), (p) => ctx.waitUntil(p))); }
      catch (e) { return json(it.type === 4 ? { type: 8, data: { choices: [] } } : reply('Something went wrong. Try again in a minute.', true)); }
    }
    if ((it.type === 2 || it.type === 4) && it.data && it.data.name === 'guide') {
      try { return json(await handleGuide(env, it)); }
      catch (e) { return json(it.type === 4 ? { type: 8, data: { choices: [] } } : reply('Something went wrong. Try again in a minute.', true)); }
    }
    if (it.type === 3 && it.data && /^ev:/.test(String(it.data.custom_id || ''))) {
      try { return json((await handleEventButton(env, it)) || reply('I do not know that button.', true)); }
      catch (e) { return json(reply('Something went wrong. Try again in a minute.', true)); }
    }
    if ((it.type === 2 && it.data && it.data.name === 'remind') || (it.type === 3 && it.data && /^me:/.test(String(it.data.custom_id || '')))) {
      try { return json((await handleRemind(env, it)) || reply('I do not know that button.', true)); }
      catch (e) { return json(reply('Something went wrong. Try again in a minute.', true)); }
    }
    if ((it.type === 2 || it.type === 3 || it.type === 4) && it.data) {
      try { const r = await handleTranslate(env, it, (p) => ctx.waitUntil(p)); if (r) return json(r); }
      catch (e) { return json(it.type === 4 ? { type: 8, data: { choices: [] } } : reply('Something went wrong. Try again in a minute.', true)); }
    }
    return json(reply('I do not know that command.', true));
  },
  async scheduled(event, env, ctx) {
    const now = (event && event.scheduledTime) || Date.now();
    ctx.waitUntil(keepChatting(env));
    // One run may make 50 requests. What people wait for goes first; checks that can wait use what is left.
    const officers = officersDue(now), run = newRun(officers ? 22 : 44), job = (name, f) => (async () => { try { await f(); } catch (e) { console.log(name + ': ' + (e && e.message || e)); } })();
    const slots = job('slots', () => runReminders(env, now, run));
    ctx.waitUntil(slots);
    ctx.waitUntil((async () => {
      await Promise.race([slots, new Promise((r) => setTimeout(r, 5000))]);   // a slow Firebase must not hold up the rest
      await job('events', () => runEvents(env, now, run));
      if (prepDay(now)) await job('daily', async () => runDaily(env, await getGuilds(env), now, run));
      if (codesDue(now)) await job('codes', async () => runCodes(env, await getGuilds(env), now, run));
      await job('remind', () => runPersonal(env, now, run));
      if (officers) await job('officer check', async () => checkOfficers(env, await getGuilds(env), db(env), now));
      else await job('remind check', () => checkPersonal(env, now, run));
    })());
  }
};
