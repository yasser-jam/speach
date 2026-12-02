import { createHash } from 'node:crypto';
import { newSessionData, sessionModel, SessionError } from './session.js';

const readState = `
local raw = redis.call('GET', KEYS[1])
if not raw then
  raw = ARGV[1]
  redis.call('SET', KEYS[1], raw)
end
local clock = redis.call('TIME')
local second = tonumber(clock[1])
if ARGV[2] ~= '' then
  redis.call('ZREMRANGEBYSCORE', KEYS[2], '-inf', second)
  redis.call('ZADD', KEYS[2], second + 18, ARGV[2])
  redis.call('EXPIRE', KEYS[2], 30)
end
return {raw, redis.call('ZCOUNT', KEYS[2], '(' .. second, '+inf'), clock}
`;

const replaceState = `
if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[1], ARGV[2])
return 1
`;

const recordAttempt = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('EXPIRE', KEYS[1], 60) end
return count
`;

const hash = value => createHash('sha256').update(value).digest('hex');

export function createHostedStore({
  url, token, secret, namespace, settings, fetcher = fetch,
}) {
  const available = Boolean(url && token && secret && secret.length >= 32);
  const prefix = 'speacah:' + namespace + ':';
  const stateKey = prefix + 'state';
  const presenceKey = prefix + 'presence';
  const initial = JSON.stringify(newSessionData(settings));

  async function redis(...command) {
    if (!available) throw new SessionError(503, 'لم تُهيّأ خدمة الجلسة المباشرة بعد. يمكنك تشغيل العرض الاحتياطي.');
    const response = await fetcher(url, {
      method: 'POST',
      cache: 'no-store',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(command),
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) throw new Error('Session store returned HTTP ' + response.status);
    const { result, error } = await response.json();
    if (error) throw new Error('Session store rejected ' + command[0]);
    return result;
  }

  return {
    available,
    secret,

    async snapshot(participant) {
      const [raw, connected, clock] = await redis('EVAL', readState, 2, stateKey, presenceKey, initial, participant || '');
      return {
        ...sessionModel(JSON.parse(raw)).snapshot({ connected, participant }),
        instance: stateKey,
        sequence: Number(clock[0]) * 1_000_000 + Number(clock[1]),
      };
    },

    async mutate(operation) {
      let raw = await redis('GET', stateKey);
      if (raw === null) {
        await redis('SET', stateKey, initial, 'NX');
        raw = await redis('GET', stateKey);
      }
      for (let attempt = 0; attempt < 12; attempt++) {
        let next;
        const result = operation(sessionModel(JSON.parse(raw), value => { next = value; }));
        if (next === undefined) return result;
        if (await redis('EVAL', replaceState, 1, stateKey, raw, JSON.stringify(next))) return result;
        raw = await redis('GET', stateKey);
      }
      throw new SessionError(503, 'الجلسة مشغولة الآن. حاول مجدداً.');
    },

    async loginAllowed(ip) {
      return await redis('EVAL', recordAttempt, 1, prefix + 'login:' + hash(ip)) <= 10;
    },

    clearAttempts(ip) {
      return redis('DEL', prefix + 'login:' + hash(ip));
    },

    async isRevoked(session) {
      return Boolean(await redis('EXISTS', prefix + 'logout:' + hash(session)));
    },

    revoke(session, seconds) {
      return redis('SET', prefix + 'logout:' + hash(session), '1', 'EX', seconds);
    },
  };
}
