/* Event reminders: /event add, /event list, /event edit, /event remove, and the timer that posts one reminder before each event.
   Times are typed in UTC (the game's clock) and shown in each reader's own time zone by Discord.
   A reminder posts only in the channel where its event was added. Members see that channel's events; officers see them all.
   KV keys: "events" (server id → its events), "ev:<server>:<event>:<start>" (reminder already posted for that start). */
const MIN = 60000, DAY = 86400000, MAX_EVENTS = 25, RETRY = 5;
const MANAGE_GUILD = 0x20n, MANAGE_EVENTS = 1n << 33n, ADMIN = 8n, VIEW = 0x400n, SEND = 0x800n;
const REPEATS = [['once', 'Once', 0], ['daily', 'Every day', 1], ['2days', 'Every 2 days', 2], ['weekly', 'Every week', 7], ['2weeks', 'Every 2 weeks', 14], ['4weeks', 'Every 4 weeks', 28]];
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export const EVENT_COMMANDS = [{
  name: 'event', description: 'Event reminders for this server', contexts: [0],
  options: [
    { type: 1, name: 'add', description: 'Officers: add an event; its reminder posts in this channel',
      options: [
        { type: 3, name: 'name', description: 'Event name, for example Swordland Summit', required: true, max_length: 60 },
        { type: 3, name: 'date', description: 'UTC date of the next one: 2027-01-04, today, tomorrow, or a weekday like sat', required: true, max_length: 12 },
        { type: 3, name: 'time', description: 'Start time in UTC (game time), 24-hour: 14:00', required: true, max_length: 5 },
        { type: 3, name: 'repeat', description: 'How often it happens (default: once)', required: false, choices: REPEATS.map((r) => ({ name: r[1], value: r[0] })) },
        { type: 4, name: 'before', description: 'Minutes before the start to post the reminder (default: 30)', required: false, min_value: 5, max_value: 1440 },
        { type: 3, name: 'note', description: 'One extra line, for example: bring cavalry', required: false, max_length: 200 }
      ] },
    { type: 1, name: 'list', description: 'Show the events for this channel in your own time zone' },
    { type: 1, name: 'edit', description: 'Officers: change an event; fill in only what should change',
      options: [
        { type: 3, name: 'event', description: 'Pick the event', required: true, autocomplete: true },
        { type: 3, name: 'name', description: 'New name', required: false, max_length: 60 },
        { type: 3, name: 'date', description: 'New UTC date: 2027-01-04, today, tomorrow, or a weekday like sat', required: false, max_length: 12 },
        { type: 3, name: 'time', description: 'New start time in UTC (game time), 24-hour: 14:00', required: false, max_length: 5 },
        { type: 3, name: 'repeat', description: 'How often it happens', required: false, choices: REPEATS.map((r) => ({ name: r[1], value: r[0] })) },
        { type: 4, name: 'before', description: 'Minutes before the start to post the reminder', required: false, min_value: 5, max_value: 1440 },
        { type: 3, name: 'note', description: 'New extra line; type none to take it off', required: false, max_length: 200 }
      ] },
    { type: 1, name: 'remove', description: 'Officers: remove an event',
      options: [{ type: 3, name: 'event', description: 'Pick the event', required: true, autocomplete: true }] }
  ]
}];

const clean = (t, n) => String(t == null ? '' : t).replace(/[\\*_~`|<>#\n\r]/g, '').trim().slice(0, n);
const ts = (ms, f) => '<t:' + Math.floor(ms / 1000) + ':' + f + '>';
const utc = (ms) => new Date(ms).toISOString().slice(11, 16) + ' UTC';
const say = (content) => ({ type: 4, data: { content: content.slice(0, 2000), flags: 64, allowed_mentions: { parse: [] } } });
const every = (e) => (REPEATS.find((r) => r[0] === e.repeat) || REPEATS[0]);

// First start after "now" (null when a one-time event is over).
export function nextStart(e, now) {
  if (e.at > now) return e.at;
  const step = every(e)[2] * DAY;
  return step ? e.at + (Math.floor((now - e.at) / step) + 1) * step : null;
}

// Typed date and time (UTC) → milliseconds, or null when it is not a real date or time.
export function parseStart(date, time, now) {
  const t = /^(\d{1,2}):(\d\d)$/.exec(String(time).trim()); if (!t || +t[1] > 23 || +t[2] > 59) return null;
  const clock = (+t[1] * 60 + +t[2]) * MIN, midnight = Math.floor(now / DAY) * DAY, d = String(date).trim().toLowerCase();
  if (d === 'today') return midnight + clock;
  if (d === 'tomorrow') return midnight + DAY + clock;
  const w = /^(sun|mon|tues?|wed(nes)?|thu(rs?)?|fri|sat(ur)?)(day)?$/.test(d) ? WEEKDAYS.indexOf(d.slice(0, 3)) : -1;
  if (w >= 0) {
    const at = midnight + ((w - new Date(now).getUTCDay() + 7) % 7) * DAY + clock;
    return at > now ? at : at + 7 * DAY;
  }
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(d); if (!m) return null;
  const at = Date.UTC(+m[1], +m[2] - 1, +m[3]), back = new Date(at);
  return back.getUTCMonth() === +m[2] - 1 && back.getUTCDate() === +m[3] ? at + clock : null;
}

export const reminderText = (e, at) => '⏰ **' + e.name + '** starts at ' + ts(at, 't') + ' your time (' + ts(at, 'R') + ')' + (e.note ? '\n' + e.note : '');

const loadAll = async (env) => (await env.KV.get('events', 'json')) || {};
const soonest = (list, now) => list.map((e) => ({ e, at: nextStart(e, now) })).filter((x) => x.at).sort((a, b) => a.at - b.at);

export async function handleEvent(env, it, now) {
  now = now || Date.now();
  const sub = (it.data.options || [])[0] || {}, o = {};
  (sub.options || []).forEach((x) => { o[x.name] = x.value; });
  const gid = it.guild_id;
  if (!gid) return say('Event reminders only work inside a server.');
  const all = await loadAll(env), list = all[gid] || [], next = soonest(list, now);
  let perms = 0n; try { perms = BigInt((it.member && it.member.permissions) || '0'); } catch (e) { /* none */ }
  const officer = !!(perms & (MANAGE_GUILD | MANAGE_EVENTS | ADMIN));

  if (it.type === 4) {
    if (!officer) return { type: 8, data: { choices: [] } };
    const q = String(o.event || '').toLowerCase();
    return { type: 8, data: { choices: next.filter((x) => x.e.name.toLowerCase().includes(q)).slice(0, 25)
      .map((x) => ({ name: (x.e.name + ' · ' + new Date(x.at).toISOString().slice(0, 10) + ' ' + utc(x.at) + ' · ' + every(x.e)[1]).slice(0, 100), value: x.e.id })) } };
  }
  if (sub.name === 'list') {
    const mine = officer ? next : next.filter((x) => x.e.channel === String(it.channel_id));   // locked channels' events stay private
    if (!mine.length) return say((officer ? 'No events yet.' : 'No events in this channel yet.') + ' An officer can add one with `/event add`.');
    const lines = mine.map((x) => '• **' + x.e.name + '** ' + ts(x.at, 'f') + ' (' + ts(x.at, 'R') + ') · ' + every(x.e)[1].toLowerCase() + ' · <#' + x.e.channel + '>' +
      (x.e.failed ? ' ⚠️ last reminder could not post there' : ''));
    let text = '**Coming events, in your time**', left = lines.length;
    for (const l of lines) { if (text.length + l.length > 1900) break; text += '\n' + l; left--; }
    return say(text + (left ? '\n…and ' + left + ' more.' : ''));
  }

  if (!officer) return say('Only people with the Manage Server or Manage Events permission can change events.');

  if (sub.name === 'remove') {
    const hit = list.find((e) => e.id === o.event);
    if (!hit) return say('I could not find that event. Pick one from the list that pops up as you type.');
    all[gid] = list.filter((e) => e !== hit);
    await env.KV.put('events', JSON.stringify(all));
    return say('Removed **' + hit.name + '**. It can take a minute to stop.');
  }
  if (sub.name === 'edit') {
    const hit = next.find((x) => x.e.id === o.event);
    if (!hit) return say('I could not find that event. Pick one from the list that pops up as you type.');
    const old = hit.e, e = Object.assign({}, old);
    if (o.name != null) { e.name = clean(o.name, 60); if (!e.name) return say('The event needs a name.'); }
    if (o.repeat != null) e.repeat = every({ repeat: o.repeat })[0];
    if (o.before != null) e.before = Math.min(1440, Math.max(5, Number(o.before) || 30));
    if (o.note != null) e.note = /^none$/i.test(String(o.note).trim()) ? '' : clean(o.note, 200);
    // Keeps the part that was not typed. A new repeat counts from the next start, not from the day the event was first added.
    if (e.repeat !== old.repeat) e.at = hit.at;
    if (o.date != null || o.time != null) {
      const was = new Date(e.at).toISOString();
      e.at = parseStart(o.date != null ? o.date : was.slice(0, 10), o.time != null ? o.time : was.slice(11, 16), now);
      if (e.at == null) return say('I could not read that date and time, so nothing changed. Use UTC, like date `2027-01-04` (or `sat`) and time `14:00`.');
      if (e.at > now + 400 * DAY) return say('That date is more than a year away, so nothing changed. Check the year.');
    }
    const at = nextStart(e, now);
    if (!at) return say('That time has already passed (' + ts(e.at, 'f') + ' your time), so nothing changed. It is now ' + utc(now) + '.');
    if (at === hit.at && ['name', 'repeat', 'before', 'note'].every((k) => e[k] === old[k])) return say('Nothing changed. Fill in the boxes you want to change, like `time` or `note`.');
    if (next.some((x) => x.e !== old && x.e.name.toLowerCase() === e.name.toLowerCase() && x.e.channel === e.channel && x.at === at)) return say('**' + e.name + '** at that time is already on that channel\'s list, so nothing changed.');
    const posted = await env.KV.get('ev:' + gid + ':' + e.id + ':' + at);
    all[gid] = next.map((x) => (x.e === old ? e : x.e));
    await env.KV.put('events', JSON.stringify(all));
    return say('Changed **' + e.name + '**: ' + ts(at, 'F') + ' your time (' + utc(at) + '), ' + every(e)[1].toLowerCase() + '. ' +
      (posted ? 'The reminder for this start already posted in <#' + e.channel + '>, so I will not post it again.' : 'I will post in <#' + e.channel + '> ' + e.before + ' minutes before.') +
      (posted ? '' : '\n\nThe reminder will look like this:\n' + reminderText(e, at)));
  }
  if (sub.name === 'add') {
    const name = clean(o.name, 60), repeat = every({ repeat: o.repeat })[0], before = Math.min(1440, Math.max(5, Number(o.before) || 30));
    if (!name) return say('The event needs a name.');
    const typed = parseStart(o.date, o.time, now);
    if (typed == null) return say('I could not read that date and time. Use UTC, like date `2027-01-04` (or `sat`) and time `14:00`.');
    if (typed > now + 400 * DAY) return say('That date is more than a year away. Check the year.');
    const e = { id: Math.random().toString(36).slice(2, 10), name, at: typed, repeat, before, channel: String(it.channel_id), note: clean(o.note, 200) };
    const at = nextStart(e, now);
    if (!at) return say('That time has already passed (' + ts(typed, 'f') + ' your time). It is now ' + utc(now) + '.');
    const keep = next.map((x) => x.e);
    if (keep.length >= MAX_EVENTS) return say('This server already has ' + MAX_EVENTS + ' events. Remove one first.');
    if (keep.some((x) => x.name.toLowerCase() === name.toLowerCase() && x.channel === e.channel && nextStart(x, now) === at)) return say('**' + name + '** at that time is already on this channel\'s list.');
    if (it.app_permissions) {
      const p = BigInt(it.app_permissions);
      if (!(p & ADMIN) && (p & (VIEW | SEND)) !== (VIEW | SEND)) return say('I am not allowed to post in <#' + e.channel + '>. Let me view and send messages here first, or add the event in another channel.');
    }
    all[gid] = keep.concat(e);
    await env.KV.put('events', JSON.stringify(all));
    return say('Added **' + name + '**: ' + ts(at, 'F') + ' your time (' + utc(at) + '), ' + every(e)[1].toLowerCase() + '. I will post in <#' + e.channel + '> ' + before + ' minutes before.' +
      '\n\nThe reminder will look like this:\n' + reminderText(e, at));
  }
  return say('I do not know that command.');
}

export async function runEvents(env, now) {
  const all = await loadAll(env), minute = Math.floor(now / MIN), done = [];
  for (const gid of Object.keys(all)) for (const e of all[gid]) {
    const at = nextStart(e, now); if (!at) continue;
    // Posts in the reminder's own minute. If that was missed or refused, or the event was added late, tries again every 5 minutes until the start.
    const late = minute - Math.floor((at - e.before * MIN) / MIN);
    if (late < 0 || late % RETRY) continue;
    const key = 'ev:' + gid + ':' + e.id + ':' + at;
    try {
      if (await env.KV.get(key)) continue;
      await env.KV.put(key, '1', { expirationTtl: 172800 });
      const r = await fetch('https://discord.com/api/v10/channels/' + e.channel + '/messages', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bot ' + env.DISCORD_TOKEN },
        body: JSON.stringify({ content: reminderText(e, at), allowed_mentions: { parse: [] } }) });
      if (!r.ok) await env.KV.put(key, '', { expirationTtl: 172800 });
      if (!r.ok !== !!e.failed) {   // remembered so /event list can show the problem; re-read first so a new event is not lost
        const fresh = await loadAll(env), x = (fresh[gid] || []).find((q) => q.id === e.id);
        if (x) { if (r.ok) delete x.failed; else x.failed = r.status; await env.KV.put('events', JSON.stringify(fresh)); }
      }
      done.push({ id: e.id, ok: r.ok });
    } catch (err) { console.log('events: ' + (err && err.message || err)); }
  }
  return done;
}
