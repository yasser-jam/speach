import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { defaultSettings, demoPeople, demoSummary, interventions, stages, summarize, visibleResults } from '../public/content.js';

export class SessionError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function newRound() {
  return {
    id: randomUUID(),
    stageIndex: 0,
    paused: false,
    votingOpen: false,
    ballots: { time: {}, initial: {} },
  };
}

function settingsFrom({ savings, weeks }) {
  if (!Number.isInteger(savings) || savings < 0 || savings > 100 || !Number.isInteger(weeks) || weeks < 1 || weeks > 52) {
    throw new SessionError(400, 'أدخل نسبة بين ٠ و١٠٠ وعدد أسابيع بين ١ و٥٢.');
  }
  return { savings, weeks };
}

export function createSession(file, initialSettings = defaultSettings) {
  let data;
  try {
    data = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    data = newSessionData(initialSettings);
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    persist(data);
  }
  if (data.version === 1) {
    const closingIndex = stages.length - 1;
    // The removed stages and the old closing slide were at indexes 7 through 9.
    for (const round of Object.values(data.rounds)) {
      if (round.stageIndex < 7) continue;
      round.stageIndex = closingIndex;
      round.paused = false;
      round.votingOpen = false;
    }
    data.version = 2;
    data.revision++;
    persist(data);
  }
  if (data.version !== 2) throw new Error('Unsupported session file version');

  function persist(next) {
    const temporary = file + '.tmp';
    writeFileSync(temporary, JSON.stringify(next), { mode: 0o600, flush: true });
    renameSync(temporary, file);
  }

  return sessionModel(data, persist);
}

export function newSessionData(initialSettings = defaultSettings) {
  return {
    version: 2,
    secret: randomBytes(32).toString('hex'),
    revision: 0,
    mode: 'live',
    settings: settingsFrom(initialSettings),
    rounds: { live: newRound(), demo: newRound() },
  };
}

export function sessionModel(data, persist) {
  return {
    secret: data.secret,

    hasSubmitted(participant) {
      const round = data.rounds[data.mode];
      const ballot = stages[round.stageIndex].ballot;
      return Boolean(ballot && Object.hasOwn(round.ballots[ballot], participant));
    },

    snapshot({ connected = 0, participant } = {}) {
      const round = data.rounds[data.mode];
      const stage = stages[round.stageIndex];
      const summary = data.mode === 'demo' ? demoSummary(data.settings) : summarize(round.ballots, data.settings);
      return {
        session: round.id,
        revision: data.revision,
        mode: data.mode,
        stage: stage.id,
        paused: round.paused,
        votingOpen: round.votingOpen && !round.paused && data.mode === 'live',
        acceptingOnResume: round.votingOpen,
        participants: data.mode === 'demo' ? demoPeople : connected,
        counts: summary.counts,
        settings: data.settings,
        results: visibleResults(summary, stage.id),
        submitted: Boolean(participant && stage.ballot && Object.hasOwn(round.ballots[stage.ballot], participant)),
      };
    },

    command({ action, revision, value }) {
      if (revision !== data.revision) throw new SessionError(409, 'تغيّرت حالة الجلسة. راجع الحالة الحالية وأعد المحاولة.');
      const next = structuredClone(data);
      const round = next.rounds[next.mode];
      const stage = stages[round.stageIndex];
      switch (action) {
        case 'start':
        case 'advance':
          if (round.paused || round.stageIndex >= stages.length - 1 || (action === 'start') !== (stage.id === 'LOBBY')) {
            throw new SessionError(409, 'يتعذّر الانتقال من المرحلة الحالية.');
          }
          round.stageIndex++;
          round.votingOpen = next.mode === 'live' && Boolean(stages[round.stageIndex].ballot);
          break;
        case 'pause':
        case 'resume':
          if (stage.id === 'END' || stage.id === 'LOBBY' || round.paused === (action === 'pause')) {
            throw new SessionError(409, 'تعذّر تغيير حالة الإيقاف المؤقت.');
          }
          round.paused = action === 'pause';
          break;
        case 'open':
        case 'close':
          if (next.mode !== 'live' || !stage.ballot || round.paused) throw new SessionError(409, 'المرحلة الحالية لا تستقبل تصويتاً.');
          round.votingOpen = action === 'open';
          break;
        case 'settings':
          if (!value || typeof value !== 'object') throw new SessionError(400, 'إعدادات غير صالحة.');
          next.settings = settingsFrom(value);
          break;
        case 'mode':
          if (value !== 'live' && value !== 'demo') throw new SessionError(400, 'وضع غير صالح.');
          next.mode = value;
          break;
        case 'reset':
          next.rounds[next.mode] = newRound();
          break;
        default:
          throw new SessionError(400, 'أمر غير معروف.');
      }
      next.revision++;
      persist(next);
      data = next;
    },

    vote(participant, { session, stage: expectedStage, value }) {
      const round = data.rounds.live;
      const stage = stages[round.stageIndex];
      if (data.mode !== 'live' || round.id !== session || stage.id !== expectedStage || !stage.ballot) {
        throw new SessionError(409, 'تغيّرت المرحلة الحالية.');
      }
      if (Object.hasOwn(round.ballots[stage.ballot], participant)) return false;
      if (round.paused || !round.votingOpen) throw new SessionError(409, 'المشاركة مغلقة الآن.');
      const valid = typeof value === 'number' && (stage.ballot === 'time'
        ? Number.isFinite(value) && value >= 0 && value <= 168
        : Number.isInteger(value) && value >= 0 && value < interventions.length);
      if (!valid) throw new SessionError(400, 'الإجابة خارج النطاق المسموح.');
      const next = structuredClone(data);
      next.rounds.live.ballots[stage.ballot][participant] = value;
      persist(next);
      data = next;
      return true;
    },
  };
}
