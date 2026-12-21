// Online saves: a player is a name plus a 4-digit number the game hands out ("Ann 3057").
// No password and no email. Runs as a Vercel Function and keeps saves in a Redis database
// (Upstash, from the Vercel Marketplace). Until that database is connected, GET answers
// { on: false } and the game hides its online save buttons.
//
// Plain JavaScript on purpose: Vercel would compile a .ts function with this project's own
// TypeScript 7, which may not offer the compiler API that Vercel's builder needs.
//
// The number is only good for signing in a new device, and tries are limited because there
// are just 9000 of them. Signing in returns a long random key that the device uses from then on.

import { randomBytes, randomInt } from 'node:crypto';

const URL_ = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;

// Optional, set in Vercel and never written here: "Name 1234" promises that number to the first
// player who takes that name. After that the name hands out random numbers like any other.
const RESERVED = /^(.+) (\d{4})$/.exec(process.env.RESERVED_PLAYER?.trim() ?? '');

const MAX_BODY = 60_000;
/** [tries, seconds] allowed. */
const LOGINS_PER_IP = [10, 15 * 60];
const LOGINS_PER_NAME = [30, 60 * 60];
const CREATES_PER_IP = [20, 24 * 60 * 60];

const CREATE = `
if redis.call('EXISTS', KEYS[1]) == 1 then return 0 end
redis.call('HSET', KEYS[1], 'name', ARGV[1], 'key', ARGV[2], 'by', ARGV[3], 'save', ARGV[4], 'at', ARGV[5], 'rev', 1)
return 1`;

// A push must be based on the newest save, or come from the device that wrote the newest one
// (its last answer may have been lost when the page closed).
const PUSH = `
local r = redis.call('HMGET', KEYS[1], 'key', 'rev', 'by')
if not r[1] or r[1] ~= ARGV[1] then return -1 end
if r[2] ~= ARGV[2] and r[3] ~= ARGV[3] then return 0 end
redis.call('HSET', KEYS[1], 'by', ARGV[3], 'save', ARGV[4], 'at', ARGV[5])
return redis.call('HINCRBY', KEYS[1], 'rev', 1)`;

const COUNT = `
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return n`;

async function redis(...command) {
  const res = await fetch(URL_, {
    method: 'POST',
    headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify(command),
  });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(`Redis: ${data.error ?? res.status}`);
  return data.result;
}

const reply = (status, body) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

async function tooMany(what, who, [tries, seconds]) {
  return (await redis('EVAL', COUNT, 1, `limit:${what}:${who}`, seconds)) > tries;
}

function cleanName(name) {
  if (typeof name !== 'string') return null;
  const n = name.normalize('NFKC').trim().replace(/\s+/g, ' ');
  return /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} '_-]{0,15}$/u.test(n) ? n : null;
}

/** The save as text to store, or null if it isn't a save. No markup: parts of a save are shown on the page. */
function cleanSave(save) {
  if (!save || typeof save !== 'object' || Array.isArray(save)) return null;
  if (!Number.isInteger(save.islandReached) || save.islandReached < 0 || !Number.isFinite(save.coin)) return null;
  const text = JSON.stringify(save);
  return /[<>]/.test(text) ? null : text;
}

const isToken = (s) => typeof s === 'string' && /^[0-9a-f]{16,64}$/.test(s);
const recordKey = (name, number) => `save:${name.toLowerCase()}:${number}`;

async function read(id) {
  const [name, key, rev, by, save] = await redis('HMGET', id, 'name', 'key', 'rev', 'by', 'save');
  return key ? { name, key, rev: Number(rev), by, save: JSON.parse(save) } : null;
}

async function create({ body, name, ip }) {
  // "Ann 3057" typed whole: the number would become part of the name.
  if (/(^|\D)\d{4}$/.test(name)) return reply(400, { error: 'name-number' });
  const save = cleanSave(body.save);
  if (!save) return reply(400, { error: 'bad-save' });
  if (await tooMany('create', ip, CREATES_PER_IP)) return reply(429, { error: 'slow-down' });
  const key = randomBytes(24).toString('hex');
  for (let i = 0; i < 25; i++) {
    const promised = i === 0 && RESERVED?.[1].toLowerCase() === name.toLowerCase();
    const number = promised ? RESERVED[2] : String(randomInt(1000, 10000));
    if (await redis('EVAL', CREATE, 1, recordKey(name, number), name, key, body.device, save, Date.now())) {
      return reply(200, { name, number, key, rev: 1 });
    }
  }
  return reply(409, { error: 'name-full' });
}

async function login({ name, id, ip }) {
  if (await tooMany('login-ip', ip, LOGINS_PER_IP)) return reply(429, { error: 'slow-down' });
  if (await tooMany('login-name', name.toLowerCase(), LOGINS_PER_NAME)) return reply(429, { error: 'slow-down' });
  const r = await read(id);
  if (!r) return reply(404, { error: 'not-found' });
  return reply(200, { name: r.name, key: r.key, rev: r.rev, save: r.save });
}

async function pull({ body, id }) {
  const r = await read(id);
  if (!r || r.key !== body.key) return reply(403, { error: 'signed-out' });
  return reply(200, { rev: r.rev, mine: r.by === body.device, save: r.save });
}

async function push({ body, id }) {
  const save = cleanSave(body.save);
  if (!save) return reply(400, { error: 'bad-save' });
  const rev = await redis('EVAL', PUSH, 1, id, body.key, String(body.base), body.device, save, Date.now());
  if (rev === -1) return reply(403, { error: 'signed-out' });
  if (rev === 0) return reply(409, { error: 'newer-save' });
  return reply(200, { rev });
}

const ACTIONS = { create, login, pull, push };

export function GET() {
  return reply(200, { on: !!(URL_ && TOKEN) });
}

export async function POST(request) {
  if (!URL_ || !TOKEN) return reply(503, { error: 'off' });
  const text = await request.text();
  if (text.length > MAX_BODY) return reply(413, { error: 'too-big' });
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return reply(400, { error: 'bad-request' });
  }
  const action = Object.hasOwn(ACTIONS, body?.action) ? body.action : null;
  if (!action || !isToken(body.device)) return reply(400, { error: 'bad-request' });
  const name = cleanName(body.name);
  if (!name) return reply(400, { error: 'bad-name' });
  if (action !== 'create' && !/^\d{4}$/.test(body.number)) return reply(404, { error: 'not-found' });
  if ((action === 'pull' || action === 'push') && !isToken(body.key)) return reply(403, { error: 'signed-out' });
  // Vercel sets x-real-ip itself; a visitor can't fake it.
  const ip = request.headers.get('x-real-ip') ?? 'unknown';
  try {
    return await ACTIONS[action]({ body, name, ip, id: recordKey(name, body.number) });
  } catch (e) {
    console.error(e);
    return reply(502, { error: 'database' });
  }
}
