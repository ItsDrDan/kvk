/* Answers with a silly line when someone tags the bot (@Kingdom 174 Bot).
   Discord only tells a bot about messages over an always-open connection, so one Durable Object ("Chat") holds it. The one-minute timer
   checks on it and reconnects if needed. It runs apart from the commands and reminders: if it breaks, they keep working.
   Free plan: one object awake all day uses about 11,060 of the 13,000 GB-s per day, so there must never be a second one that stays awake (officer.js uses one that sleeps).
   Discord only sends this bot the text of messages that tag it; other messages arrive without text and are dropped. Nothing is stored.
   Turn it off: set CHATTER = "off" in wrangler.toml and deploy. The lines are in lines.js. */
import { book } from './book.js';
import { GENERAL, TOPICS, TIRED } from './lines.js';
import { presence } from './profile.js';
import { desk } from './officer.js';

const GATEWAY = 'https://gateway.discord.gg', GUILD_MESSAGES = 512;
const FATAL = [4004, 4010, 4011, 4012, 4013, 4014];   // wrong token or settings: trying again cannot help
const MAX_LOGINS = 200;                               // per UTC day. Discord resets the bot token after 1,000
const GAP = 4000, WINDOW = 5 * 60000, PER_PERSON = 6, PER_CHANNEL = 12, REMEMBER = 45;
const QUIET = ['1368787484699525160', '1368848374370926642', '1370314136612900956'];   // announcements, read-first, castle guide. The other guides block posting anyway
// Real-life trouble gets silence, not a joke.
const SERIOUS = /suicid|kill(ing)? my ?self|self.?harm|passed away|funeral|cancer|miscarr|\brape|\bdied\b|in the hospital|depress/i;

// Tagged by name in the text. A plain reply to one of the bot's posts does not count, so replies to reminders stay joke-free.
export const isTagged = (m, bot) => !!(bot && m && m.guild_id && m.author && !m.author.bot && !m.webhook_id && new RegExp('<@!?' + bot + '>').test(m.content || '') && !SERIOUS.test(m.content) && !QUIET.includes(String(m.channel_id)));

export function pickLine(text, recent, rand) {
  rand = rand || Math.random;
  const said = String(text || '').replace(/<a?:\w+:\d+>|<[@#][!&]?\d+>/g, ' ').trim(), topic = TOPICS.find((t) => t.words.test(said));
  const from = topic && (topic.always || rand() < 0.75) ? topic.lines : GENERAL;
  let pool = from.filter((l) => !recent.includes(l));
  if (!pool.length && from !== GENERAL && !topic.always) pool = GENERAL.filter((l) => !recent.includes(l));
  if (!pool.length) pool = from.filter((l) => l !== recent[recent.length - 1]);
  const line = pool[Math.floor(rand() * pool.length)];
  recent.push(line); while (recent.length > REMEMBER) recent.shift();
  return line;
}

// 'yes', 'tired' (last answer for now) or 'no'
export function mayAnswer(log, person, channel, now) {
  for (const [k, v] of log) { const keep = v.filter((t) => now - t < WINDOW); if (keep.length) log.set(k, keep); else log.delete(k); }
  const mine = log.get('u' + person) || [], room = (log.get('c' + channel) || []).filter((t) => now - t < 60000);
  if (mine.length > PER_PERSON || (mine.length && now - mine[mine.length - 1] < GAP) || room.length >= PER_CHANNEL) return 'no';
  log.set('u' + person, mine.concat(now)); log.set('c' + channel, room.concat(now));
  return mine.length === PER_PERSON ? 'tired' : 'yes';
}

export class Chat {
  constructor(state, env) { this.state = state; this.env = env; this.ws = null; this.busy = false; this.fatal = 0; this.fails = 0; this.session = null; this.seq = null; this.url = null; this.recent = []; this.log = new Map(); this.heard = 0; }

  async fetch(request) {   // officer codes (officer.js), or the one-minute check
    const op = request && request.url && request.url.match(/\/officer\/(\w+)$/);
    if (op) return new Response(JSON.stringify(await desk(this.state.storage, op[1], await request.json())));
    const page = request && request.url && request.url.match(/\/book\/(\w+)$/);   // reminders and counters (book.js)
    if (page) return new Response(JSON.stringify(await book(this.state.storage, page[1], await request.json())));
    if (this.ws && Date.now() - this.heard > 100000) this.drop('no heartbeat answer');
    if (!this.ws) await this.connect();
    return new Response(JSON.stringify({ connected: !!this.ws, ready: !!this.session, fatal: this.fatal }));
  }

  async connect() {
    if (this.ws || this.busy || this.fatal) return;
    this.busy = true;
    try {
      const day = new Date().toISOString().slice(0, 10), used = (await this.state.storage.get('logins')) || {}, n = used.day === day ? used.n : 0;
      if (n >= MAX_LOGINS) { console.log('chat: too many logins today'); return; }
      await this.state.storage.put('logins', { day, n: n + 1 });
      const base = String((this.session && this.url) || this.env.GATEWAY_URL || GATEWAY).replace(/^ws/, 'http').replace(/\/$/, '');
      const r = await fetch(base + '/?v=10&encoding=json', { headers: { Upgrade: 'websocket' } }), ws = r.webSocket;
      if (!ws) throw new Error('no socket, status ' + r.status);
      this.ws = ws; this.heard = Date.now();
      ws.addEventListener('message', (e) => { if (this.ws === ws) this.hear(ws, e.data).catch((err) => console.log('chat: ' + (err && err.message || err))); });
      ws.addEventListener('close', (e) => { if (this.ws === ws) { if (FATAL.includes(e.code)) this.fatal = e.code; if ([4007, 4009].includes(e.code)) this.session = null; this.drop('closed ' + e.code); } });
      ws.addEventListener('error', () => { if (this.ws === ws) this.drop('error'); });
      ws.accept();
    } catch (e) { this.fails++; this.session = null; console.log('chat: ' + (e && e.message || e)); } finally { this.busy = false; }
  }

  drop(why) {
    const ws = this.ws; this.ws = null; clearTimeout(this.first); clearInterval(this.beat); clearTimeout(this.again);
    if (ws) try { ws.close(4900, 'reconnecting'); } catch (e) { /* already closed */ }   // any code but 1000/1001 keeps the session, so missed messages are sent again
    console.log('chat: ' + why);
    if (!this.fatal) this.again = setTimeout(() => this.connect(), Math.min(60000, 2000 * 2 ** Math.min(5, this.fails++)));
  }

  async hear(ws, data) {
    const p = JSON.parse(data), send = (op, d) => ws.send(JSON.stringify({ op, d }));
    if (p.s) this.seq = p.s;
    if (p.op === 11) { this.heard = Date.now(); return; }
    if (p.op === 1) return send(1, this.seq);
    if (p.op === 7) return this.drop('asked to reconnect');
    if (p.op === 9) { if (!p.d) this.session = null; return this.drop('session ended'); }
    if (p.op === 10) {
      const every = p.d.heartbeat_interval, beat = () => { try { send(1, this.seq); } catch (e) { if (this.ws === ws) this.drop('could not send'); } };
      clearTimeout(this.first); clearInterval(this.beat);
      this.first = setTimeout(() => { beat(); this.beat = setInterval(beat, every); }, every * Math.random());
      if (this.session) return send(6, { token: this.env.DISCORD_TOKEN, session_id: this.session, seq: this.seq });
      this.seq = null;
      return send(2, { token: this.env.DISCORD_TOKEN, intents: GUILD_MESSAGES, presence: presence(this.env), properties: { os: 'linux', browser: 'kingdom174', device: 'kingdom174' } });
    }
    if (p.op !== 0) return;
    if (p.t === 'READY') { this.session = p.d.session_id; this.url = p.d.resume_gateway_url; this.fails = 0; console.log('chat: ready'); }
    if (p.t === 'RESUMED') this.fails = 0;
    if (p.t === 'MESSAGE_CREATE' && isTagged(p.d, this.env.DISCORD_APP_ID)) await this.answer(p.d);
  }

  async answer(m) {
    const may = mayAnswer(this.log, m.author.id, m.channel_id, Date.now()); if (may === 'no') return;
    const content = may === 'tired' ? TIRED[Math.floor(Math.random() * TIRED.length)] : pickLine(m.content, this.recent);
    const r = await fetch((this.env.API_URL || 'https://discord.com') + '/api/v10/channels/' + m.channel_id + '/messages', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bot ' + this.env.DISCORD_TOKEN },
      body: JSON.stringify({ content, message_reference: { message_id: m.id, fail_if_not_exists: false }, allowed_mentions: { parse: [], replied_user: false } }) });
    if (!r.ok) console.log('chat: reply refused ' + r.status);
    if (r.body) await r.body.cancel();
  }
}

export const keepChatting = async (env) => {
  if (!env.CHAT || env.CHATTER !== 'on') return;
  try { console.log('chat: ' + await (await env.CHAT.get(env.CHAT.idFromName('main')).fetch('https://chat/check')).text()); }   // seen with: npx wrangler tail
  catch (e) { console.log('chat: ' + (e && e.message || e)); }
};
