// A pretend Cloudflare for the tests: a KV that can refuse writes, and the Durable Object, which answers one request at a time.
import { Chat } from '../src/chat.js';
export function cloud() {
  const m = new Map(), D = new Map(), copy = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x))), use = { puts: 0, lists: 0, asks: 0, full: false };
  const KV = { m, get: async (k, t) => (m.get(k) == null ? null : t === 'json' ? JSON.parse(m.get(k)) : m.get(k)), delete: async (k) => { m.delete(k); },
    put: async (k, v) => { if (use.full) throw new Error('KV put() limit exceeded for the day.'); use.puts++; m.set(k, v); },
    list: async (q) => { use.lists++; return { keys: [...m.keys()].filter((k) => k.startsWith(q.prefix)).sort().slice(0, q.limit).map((name) => ({ name })) }; } };
  const slow = () => new Promise((r) => setImmediate(r)), storage = { get: async (k) => { await slow(); return copy(D.get(k)); }, put: async (k, v) => { D.set(k, copy(v)); }, delete: async (k) => D.delete(k), list: async ({ prefix }) => new Map([...D].filter(([k]) => k.startsWith(prefix)).sort().map(([k, v]) => [k, copy(v)])) };
  const chat = new Chat({ storage }, {}); let line = Promise.resolve();
  const CHAT = { idFromName: (n) => n, get: () => ({ fetch: (u, o) => { use.asks++; const r = line.then(() => chat.fetch(new Request(u, o))); line = r.catch(() => {}); return r; } }) };
  return { KV, CHAT, D, use };
}
