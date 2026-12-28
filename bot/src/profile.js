/* What people see when they tap the bot: the description on its profile (sent by /register) and the status line under its name
   (sent by chat.js each time it logs in, so it only shows while CHATTER is on). Discord makes links clickable in the description, not in the status. */
const site = (env) => String(env.PLANNER_URL || '').replace(/\/?$/, '/');
export const about = (env) => ['I help Kingdom 174 in Kingshot: translations, upgrade calculators, KvK sign-up and event reminders. Type / to see my commands.',
  env.PLANNER_URL ? '**Our website:** today\'s plan, KvK planner, calculators and guides in 12 languages, free\n' + site(env) : ''].filter(Boolean).join('\n\n');
export const presence = (env) => ({ since: null, afk: false, status: 'online', activities: env.PLANNER_URL ? [{ name: 'Custom Status', type: 4, state: '🏰 Plan your day: ' + site(env).replace(/^https?:\/\/|\/$/g, '') }] : [] });
export async function saveAbout(env) {
  try { return (await fetch('https://discord.com/api/v10/applications/@me', { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bot ' + env.DISCORD_TOKEN }, body: JSON.stringify({ description: about(env) }) })).ok; } catch (e) { return false; }
}
