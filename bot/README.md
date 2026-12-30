# KvK Signup Discord bot

Its name in Discord is **Kingdom 174 Bot**.

Slash commands and automatic slot reminders for the signup page. It runs as a Cloudflare Worker on the free plan: Discord sends each command to it over HTTPS, and a timer checks every minute for slots that start soon. The translation commands use Cloudflare Workers AI and see only the message someone picks or types; translated text is not stored. The bot only reads the signup data. It never writes to Firebase.

## When you add or change a feature

Update the players' guide too, every time. It is the page "How to use the Kingdom 174 bot" on the Kingdom 174 website.

1. Edit `src/botguide.js` in the website folder (`github/k174`): add or change the command and set `UPDATED` to today.
2. Run `node tools/test-botguide.js` there. It fails if the bot has a command that the guide does not, or the other way round.
3. Update the table below, then build and deploy the website.

## Commands

| Command | What it does | Who sees the reply |
|---|---|---|
| `/kvk link` | the signup link | everyone |
| `/kvk myslot` | your slots, matched by saved Discord user ID or by server nickname (`name:` if neither matches) | only you |
| `/kvk schedule day:` | the published schedule | everyone |
| `/kvk signups day:` | who asked for positions, in rank order | everyone |
| `/kvk missing day:` | members on the page with no signup that day | everyone |
| `/kvk roster` | TC level, troop tier, rally capacity and march size | everyone |
| `/kvk officer` | a private link, good once for 10 minutes, that makes that phone or computer an officer (needs one of the officer roles, home server only) | only you |
| `/kvk officer-roles role: second-role:` | pick which Discord roles count (needs Manage Server, home server only) | only you |
| `/kvk setup kingdom: channel: reminders:` | link the server to a kingdom and pick the reminder channel (needs Manage Server) | only you |

| `/kingdom show` | what the officers' texts on the website's Kingdom page say now | only you |
| `/kingdom edit section:` | a form to change one of them: news, castle buffs, rules, good to know (needs Manage Server, only in the Kingdom 174 server) | only you |
| `/kingdom daily on:` | posts in this channel at the start of each KvK prep day what to use and what to save (needs Manage Server) | only you |
| `/kingdom reports on:` | posts corrections from the website's guides in this channel; pick a private one (needs Manage Server, only in the Kingdom 174 server) | only you |
| Translate (press and hold or right-click a message → Apps) | that message in your language: your `/language` choice, or else your Discord app language | only you |
| Post translation (same menu) | pick a language, and the message is posted in it with a link to the original | everyone |
| `/language language:` | pick the language Translate gives you, or Automatic | only you |
| `/event add name: date: time: repeat: before: note: ping:` | add an event; its reminder posts in the channel you are in; times in UTC (needs Manage Server or Manage Events) | only you |
| `/event list` | this channel's events in your own time zone (officers see every channel's) | only you |
| `/event edit event: name: date: time: repeat: before: note: ping: no-ping:` | change one; fill in only what should change, `note: none` takes the note off and `no-ping: True` stops the role ping (same permission as add) | only you |
| `/remind` | pick events and how long before the start; the bot sends you a private message each time, in your language | only you |
| `/event signup` | posts 🔔 buttons for this channel's events, so people can opt in to a ping (same permission as add) | everyone |
| `/event remove event:` | remove one (same permission as add) | only you |
| `/guide topic: show:` | a guide's short answer and its link, in your `/language` or Discord app language; without a topic, the whole list. The texts come from the website: `node tools/bot-guides.js` in the k174 repo writes `src/guidesdata.js` | only you, or everyone with `show: True` |
| `/say text:` | posts your message; add `language:` to put a translation under it | everyone |

Command replies never ping anyone. KvK reminders ping members who saved a Discord user ID on the signup page.

## Event reminders

The bot posts one reminder before each event, only in the channel where the event was added (30 minutes unless `before:` says otherwise). It pings nobody unless an officer picks a role with `ping:` or people opt in. If Discord refuses the post, it tries again every 5 minutes, six times at most, and `/event list` shows a warning. Up to 25 events per server. An edited event stays in its channel; to move it, remove it and add it in the other channel.

**Pings.** A role can be pinged when it allows anyone to mention it, or when both the officer and the bot have Mention @everyone, @here, and All Roles in the channel; otherwise the bot says so and saves nothing. @everyone is refused. People opt in with a 🔔 button, on the `/event signup` post or on the reminder of a repeating event, and stop with the button in the private answer (tap 🔔 again to get it back). Opting in needs no permission. Up to 240 people per event.

**Private reminders (`/remind`, `src/personal.js`).** Each person picks events and one time (5 minutes to 1 day before the start), and gets a private message. The list shows only events in channels that person can see. The first pick sends a hello message, which also checks that Discord allows private messages; if they are closed, the bot says how to open them. Every private message has a stop button. The words are in `src/personalwords.js` (12 languages). Limits: 200 people per server, 20 messages a minute, the soonest start first. Four times a day the bot forgets people who left the server and events they can no longer see.

**What went out, and who wants what, is in `src/book.js`:** a Durable Object, not KV, because KV allows 1,000 writes a day for the whole bot and can show an old value for a minute. When Discord refuses a post, the bot tries again, six times at most. One timer run may make 50 requests; `newRun` in `book.js` counts them, and checks that can wait stop first.

## Tag it for a joke

Tag the bot in a message and it answers in a second or two with one of the lines in `src/lines.js`. Some lines match words such as bear, KvK, shield or "good bot". It pings nobody, ignores plain replies to its posts, stays quiet in #announcements, #read-first and the castle guide, and says nothing when a message is about something serious. One person gets six answers in five minutes, then a goodbye line and a short silence.

Discord sends messages only over an always-open connection, so `src/chat.js` keeps one in a Durable Object, checked by the one-minute timer. It uses about 85% of the free daily allowance for Durable Objects, so never run a second one on the same account. It runs apart from the commands and reminders. To turn it off, set `CHATTER = "off"` in `wrangler.toml` and deploy.

## Gift codes

A separate scheduled task (the Kingshot gift code redeemer) adds a line to `codes.json` after it redeems a new code. The bot reads that file every 5 minutes and posts each new code once, in the channel chosen in `/kvk setup`, for servers linked to the kingdom named in the file. It pings nobody.

```json
{ "kingdom": "174", "codes": [{ "code": "SANTAHEARD", "date": "2026-12-27", "status": "redeemed" }] }
```

The file is public, so it holds codes and dates only, never player IDs or names. Lines more than 3 days old are never posted.

## Calculators

`/calc` shows a private menu of ten calculators: governor gear, charms, pets, hero gear, hero stars, hero widgets, Truegold buildings, Master emblems, troops and VIP. `/gear`, `/charms`, `/pets` and `/herogear` open their form directly. `/gear` also asks which Infusion level is open in the kingdom; “Not sure” goes by the player's own level.

1. Fill in the short pop-up form. The private answer shows the cost, the gain, and the KvK points with the best prep day to spend on.
2. **Add my materials** shows what is short and how far the materials go. **Change numbers** reopens the form filled in. **Show everyone** posts the answer in the channel (only for people who can post there).
3. **Open on the website** opens the same calculator on the Kingdom 174 website with the numbers filled in, so players can save them and plan further (`src/sitelink.js`; the address is `PLANNER_URL` in `wrangler.toml`).

Officers (Manage Server or Manage Events) can run `/calc post:True` to leave the menu in a channel. Nothing is stored: the numbers travel inside the buttons. To add a calculator, add an entry to `CALCS` in `src/calc.js`. Costs are fan-site numbers (December 2026) in `src/calcdata.js` and `src/gear.js`.

## Set it up (about 15 minutes, once)

Run the commands from this `bot` folder.

1. **Discord application.** At https://discord.com/developers/applications choose New Application, name it (for example "Kingdom 174 Bot"). On General Information copy the **Application ID** and **Public Key** into `wrangler.toml`. On the Bot page choose Reset Token and keep the token for step 4. Do not paste the token into any file or chat.
2. **Cloudflare login.** Make a free account at https://dash.cloudflare.com, then:
   ```bash
   npx wrangler login
   ```
3. **Storage.** Create the bot's small key-value store and copy the id it prints into `wrangler.toml`:
   ```bash
   npx wrangler kv namespace create KV
   ```
4. **Token and deploy.** The first command asks for the bot token and stores it as a secret:
   ```bash
   npx wrangler secret put DISCORD_TOKEN
   ```
   ```bash
   npx wrangler deploy
   ```
   The deploy prints the bot's address, like `https://kvk-signup-bot.<your-name>.workers.dev`.
5. **Point Discord at it.** In the developer portal, General Information, paste that address into **Interactions Endpoint URL** and save. Discord tests it on the spot.
6. **Register the commands.** Open `https://kvk-signup-bot.<your-name>.workers.dev/register` in a browser once.
7. **Invite the bot.** In the developer portal, OAuth2 → URL Generator: tick `bot` and `applications.commands`, then the permissions View Channels and Send Messages. Open the link it makes and pick the server. This needs Manage Server on that server.
8. **In Discord:** `/kvk setup kingdom:mock1 channel:#your-channel`.

On the signup page's Officers tab, untick "Post a Discord reminder before each slot" once the bot is running, or reminders post twice.

## The kingdom page, the daily post, and the bot's profile

- `src/officer.js`: officers by Discord role. The sign-up page posts the link's code and its Firebase sign-in to `/officer`; the bot checks the role again and writes `officers/<device>`. Once an hour it removes the devices of people who lost the role; officers added by hand are never touched. **The rule in `firebase-rules.json` names the bot's own Firebase sign-in, kept in KV as `fbauth`: if that key is ever deleted, the bot gets a new id and the rule must be changed.**
- `src/kingdom.js`: the texts officers write with `/kingdom edit` are kept in KV and served at `/kingdom.json`, which the website's Kingdom page reads. Anyone can read them. The daily post is off until an officer turns it on, and goes out once at the start of each prep day.
- `src/profile.js`: the description on the bot's profile and the status under its name, both with the website's address. The description is sent when you open `/register`; the status is sent each time the bot logs in (after a deploy). The status needs `CHATTER = "on"`.

## Test

```bash
node test/test-bot.js
```
```bash
node test/test-translate.js
```
```bash
node test/test-codes.js
```
```bash
node test/test-events.js
node test/test-chat.js
```
```bash
node test/test-gear.js
```
```bash
node test/test-calc.js
```
```bash
node test/test-sitelink.js
```
```bash
node test/test-kingdom.js
```
```bash
node test/test-profile.js
```

`LIVE=1 node test/test-bot.js` also reads the real `mock1` kingdom (read-only) and prints the replies.

## Limits

- Translations: Workers AI gives 10,000 free neurons a day, about 2,000 short chat messages (estimate from token counts). It resets at 00:00 UTC. After that the bot says so and gives the reset time.
- Free Cloudflare plan: 100,000 requests a day and 1,000 stored writes a day. The bot uses about 1,440 timer runs and a few dozen writes a day.
- Game words (rally, shield, castle and so on) for 15 languages are in `GAME_WORDS` in `src/translate.js`. They have not been checked by native speakers.
- Reminders can be up to a minute late.
- If nobody uses a command for a while, the first reply can take a second or two.
