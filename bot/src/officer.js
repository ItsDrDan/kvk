/* Officers of the sign-up page, by Discord role.
   /kvk officer-roles: someone with Manage Server picks the roles that count (R4, R5). /kvk officer: a person with one of those roles gets a private
   link that works once, for 10 minutes. The sign-up page sends the link's code here together with proof of which device it is (its Firebase sign-in),
   and that device becomes an officer. Once an hour, devices of people who no longer have the role lose it again.
   Only the home server can do this: anyone can link another server to any kingdom.
   Codes and the list of devices are kept in a Durable Object (a second Chat object that never connects to Discord), not in KV, so a code can never be used twice.
   The Firebase rules let this bot's own sign-in change officers of kingdom 174 only (firebase-rules.json). Officers made by hand are never touched. */
const CODE = /^[\w-]{22}$/, LIFE = 10 * 60000, MOST = 5;
const API = 'https://discord.com/api/v10', roles = (g) => (g && Array.isArray(g.officers) ? g.officers : []);
const say = (content) => ({ type: 4, data: { content, flags: 64, allowed_mentions: { parse: [] } } });

// ---------- inside the Chat object: one request at a time ----------
export async function desk(storage, op, b) {
  if (op === 'new') {
    for (const [k, c] of await storage.list({ prefix: 'claim:' })) if (c.user === b.user || b.now - c.at > LIFE) await storage.delete(k);
    await storage.put('claim:' + b.code, { user: b.user, gid: b.gid, k: b.k, at: b.now }); return true;
  }
  if (op === 'look' || op === 'take') {
    const key = 'claim:' + b.code, c = await storage.get(key), good = c && b.now - c.at <= LIFE;
    if (op === 'look' && good) return c;
    const mine = await storage.delete(key);            // true for one caller only, so two devices can never share a code
    return op === 'take' && good && mine ? c : null;
  }
  if (op === 'grant') { await storage.put('officer:' + b.k + ':' + b.uid, { user: b.user, gid: b.gid, k: b.k, uid: b.uid, at: b.now }); return true; }
  if (op === 'drop') { await storage.delete('officer:' + b.k + ':' + b.uid); return true; }
  if (op === 'all') return [...(await storage.list({ prefix: 'officer:' })).values()];
  return null;
}
// Its own object, not the one that holds the Discord connection: that one can keep running older code for a long time after an update.
// This one sleeps between uses, so it costs next to nothing.
const ask = async (env, op, b) => (await env.CHAT.get(env.CHAT.idFromName('officers')).fetch('https://chat/officer/' + op, { method: 'POST', body: JSON.stringify(b || {}) })).json();

// true or false only when Discord really said so; anything else is an error, so a Discord outage never adds or removes anyone
async function holds(env, gid, user, list) {
  const r = await fetch(API + '/guilds/' + gid + '/members/' + user, { headers: { Authorization: 'Bot ' + env.DISCORD_TOKEN } });
  if (r.status === 404) return false; if (!r.ok) throw new Error('Discord said ' + r.status);
  return ((await r.json()).roles || []).some((x) => list.includes(x));
}

// ---------- the two commands ----------
export async function setRoles(env, it, guilds, opts, allowed) {
  if (it.guild_id !== env.HOME_GUILD) return say('This only works in the Kingdom 174 server.');
  if (!allowed) return say('Only people with the Manage Server permission can choose the officer roles.');
  const g = guilds[it.guild_id]; if (!g) return say('Run `/kvk setup` first.');
  const list = [...new Set([opts.role, opts['second-role']].filter(Boolean).map(String))]; if (list.includes(it.guild_id)) return say('That would make everyone an officer. Pick another role.');
  g.officers = list; await env.KV.put('guilds', JSON.stringify(guilds));
  return say('People with ' + list.map((x) => '<@&' + x + '>').join(' or ') + ' can now run `/kvk officer` to become an officer on the sign-up page. It can take a minute to work everywhere.\nOfficers can change the settings, publish the schedule and remove members. Whoever loses the role loses officer access within an hour or so.');
}
export async function officerLink(env, it, g, now) {
  if (it.guild_id !== env.HOME_GUILD) return say('This only works in the Kingdom 174 server.');
  const list = roles(g); if (!list.length) return say('Nobody has picked the officer roles yet. Someone with Manage Server should run `/kvk officer-roles`.');
  const m = it.member || {}; if (!(m.roles || []).some((x) => list.includes(x))) return say('This is for ' + list.map((x) => '<@&' + x + '>').join(' and ') + '.');
  const code = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  await ask(env, 'new', { code, user: m.user.id, gid: it.guild_id, k: g.k, now });
  return say('**Your officer link.** It works once, for 10 minutes. Do not share it.\n<' + env.SITE_URL + '?k=' + g.k + '#officer=' + code + '>\nOpen it in the browser you will use for the sign-up page, save your name there, then tap **Make this device an officer**. For a second device, run this command again.');
}

// ---------- the sign-up page sends the code here ----------
// db: { get(k, path), put(k, path, value) → true or false }, signed in as this bot
export async function claim(env, request, guilds, db, now) {
  const from = request.headers.get('Origin'), site = from && from === env.SITE_ALSO ? from : new URL(env.SITE_URL).origin;
  const head = { 'Access-Control-Allow-Origin': site, 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'POST', Vary: 'Origin', 'Cache-Control': 'no-store', 'Content-Type': 'application/json' };
  const out = (why, status) => new Response(JSON.stringify(why === 'ok' ? { ok: true } : { ok: false, why }), { status: status || 200, headers: head });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: head });
  let b; try { const t = await request.text(); if (t.length > 6000) throw 0; b = JSON.parse(t); } catch (e) { return out('bad', 400); }
  if (!b || !CODE.test(String(b.code)) || typeof b.token !== 'string' || !b.token) return out('bad', 400);
  try {
    const c = await ask(env, 'look', { code: b.code, now }); if (!c) return out('old', 410);
    const g = guilds[c.gid], list = roles(g); if (c.gid !== env.HOME_GUILD || !g || g.k !== c.k || !list.length) return out('role', 403);
    const r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + env.FIREBASE_API_KEY, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: b.token }) });
    const uid = r.ok ? (((await r.json()).users || [])[0] || {}).localId : ''; if (!uid || !/^[\w-]{1,128}$/.test(uid)) return out('bad', 401);
    if (!(await holds(env, c.gid, c.user, list))) return out('role', 403);
    if (!((await db.get(c.k, 'members/' + uid)) || {}).name) return out('name', 409);
    if ((await ask(env, 'all')).filter((x) => x.user === c.user && x.uid !== uid).length >= MOST) return out('many', 409);
    if (!(await ask(env, 'take', { code: b.code, now }))) return out('old', 410);
    if ((await db.get(c.k, 'owner')) === uid || (await db.get(c.k, 'officers/' + uid)) === true) return out('ok');
    await ask(env, 'grant', { uid, user: c.user, gid: c.gid, k: c.k, now });          // written down first, so it can always be taken back
    if (await db.put(c.k, 'officers/' + uid, true)) return out('ok');
    await ask(env, 'drop', { uid, k: c.k }); console.log('officer: Firebase refused. Are the new rules published?'); return out('busy', 502);
  } catch (e) { console.log('officer: ' + (e && e.message || e)); return out('busy', 502); }
}

// ---------- once an hour ----------
export const officersDue = (now) => Math.floor(now / 60000) % 60 === 17;
export async function checkOfficers(env, guilds, db, now) {
  if (!env.CHAT) return []; const gone = [], all = await ask(env, 'all'), who = [...new Set(all.map((x) => x.user))], n = 20, at = who.length > n ? (Math.floor(now / 3600000) * n) % who.length : 0;
  for (const user of who.concat(who).slice(at, at + Math.min(n, who.length))) {
    const mine = all.filter((x) => x.user === user), list = roles(guilds[mine[0].gid]); if (!list.length) continue;
    try { if (await holds(env, mine[0].gid, user, list)) continue; for (const x of mine) if (await db.put(x.k, 'officers/' + x.uid, null)) { await ask(env, 'drop', x); gone.push(x.uid); } }
    catch (e) { console.log('officer check: ' + (e && e.message || e)); }
  }
  return gone;
}
