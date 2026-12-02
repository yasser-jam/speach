import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createSession } from '../lib/session.js';
import { defaultSettings, stages, studentData } from '../public/content.js';
import { client, password, tempSession, testApp } from './helpers.js';

const status = (result, code = 200) => {
  assert.equal(result.status, code, JSON.stringify(result.value));
  return result.value;
};

test('session commands persist, reject stale transitions, and isolate the two modes', async t => {
  const dataFile = await tempSession(t);
  let session = createSession(dataFile);
  const command = (action, value) => session.command({ action, value, revision: session.snapshot().revision });
  assert.deepEqual(session.snapshot().settings, defaultSettings);
  assert.deepEqual(studentData[3], { month: 4, grade: 83, phone: 4, sleep: 6.8, absence: 3, late: 4 });
  command('start');
  const live = session.snapshot();
  assert.throws(() => session.command({ action: 'advance', revision: 0 }), { status: 409 });
  assert.throws(() => session.vote('guest', { session: live.session, stage: live.stage, value: 169 }), { status: 400 });
  assert.equal(session.vote('guest', { session: live.session, stage: live.stage, value: 0 }), true);
  command('mode', 'demo');
  const demo = session.snapshot();
  assert.notEqual(demo.session, live.session);
  assert.equal(demo.counts.time, 24);
  assert.throws(() => session.vote('guest', { session: live.session, stage: live.stage, value: 5 }), { status: 409 });
  command('start');
  command('reset');
  command('mode', 'live');
  session = createSession(dataFile, { savings: 0, weeks: 1 });
  assert.equal(session.snapshot({ participant: 'guest' }).submitted, true);
  assert.equal(session.snapshot().session, live.session);
  assert.deepEqual(session.snapshot().settings, defaultSettings);
  command('advance');
  assert.deepEqual(session.snapshot().results.time, { average: 0, total: 0, weeklySaved: 0, annualSaved: 0 });
  command('reset');
  assert.notEqual(session.snapshot().session, live.session);
  assert.equal(session.snapshot().counts.time, 0);
});

test('saved sessions from the old ending resume at the closing slide', async t => {
  const dataFile = await tempSession(t);
  const original = createSession(dataFile).snapshot();
  const old = JSON.parse(await readFile(dataFile, 'utf8'));
  old.version = 1;
  old.rounds.live.ballots.initial.guest = 2;
  old.rounds.live.ballots.revised = { guest: 3 };
  old.rounds.demo.stageIndex = 6;

  for (const stageIndex of [7, 8, 9]) {
    Object.assign(old.rounds.live, { stageIndex, votingOpen: true, paused: true });
    await writeFile(dataFile, JSON.stringify(old));
    const updated = createSession(dataFile);
    const state = updated.snapshot();
    assert.equal(state.session, original.session);
    assert.equal(state.stage, 'END');
    assert.equal(state.paused, false);
    assert.equal(state.acceptingOnResume, false);
    assert.deepEqual(state.counts, { time: 0, initial: 1 });
    updated.command({ action: 'mode', value: 'demo', revision: state.revision });
    assert.equal(updated.snapshot().stage, 'DATA_REVEAL');
    assert.equal(createSession(dataFile).snapshot().stage, 'DATA_REVEAL');
  }
});

test('HTTP protects presenter controls and runs one vote followed by the statistics and closing', async t => {
  const { origin } = await testApp(t);
  const presenter = client(origin);
  const display = client(origin);
  const people = [client(origin), client(origin), client(origin)];
  const displayState = async () => status(await display('/api/state?role=display'));
  await Promise.all(people.map(person => person('/join').then(result => status(result))));
  assert.equal((await presenter('/api/state?role=admin')).status, 401);
  assert.equal((await people[0]('/api/admin', { action: 'start', revision: 0 })).status, 401);
  assert.equal((await presenter('/api/login', { password: 'wrong' })).status, 401);
  assert.equal((await presenter('/api/login', { password }, { Origin: 'https://other.invalid' })).status, 403);
  status(await presenter('/api/login', { password }));
  const command = async (action, value) => status(await presenter('/api/admin', { action, value, revision: (await displayState()).revision }));
  const vote = async (person, value, expected = 200) => {
    const { session, stage } = await displayState();
    return status(await people[person]('/api/vote', { session, stage, value }), expected);
  };
  const link = status(await display('/api/join-link'));
  assert.equal(link.url, origin + '/join');
  const qr = await display('/api/qr.svg');
  assert.match(status(qr), /^<svg.+<path fill=/);
  assert.equal(qr.headers.get('content-type'), 'image/svg+xml');

  const visited = [(await displayState()).stage];
  const step = async (action = 'advance') => visited.push((await command(action)).stage);
  await command('settings', { savings: 25, weeks: 42 });
  await step('start');
  await command('close');
  await vote(0, 7, 409);
  await command('open');
  await command('pause');
  await vote(0, 7, 409);
  await command('resume');
  await vote(0, '9', 400);
  await Promise.all([vote(0, 5), vote(1, 7.5), vote(2, 11.5)]);
  await vote(0, 42);
  assert.equal((await displayState()).counts.time, 3);
  assert.equal((await displayState()).results.time, null);
  await people[0]('/join');
  assert.equal(status(await people[0]('/api/state?role=join')).submitted, true);
  await step();
  assert.deepEqual((await displayState()).results.time, { average: 8, total: 24, weeklySaved: 6, annualSaved: 252 });
  await step();
  await step();
  await Promise.all([vote(0, 0), vote(1, 1), vote(2, 3)]);
  await step();
  assert.deepEqual((await displayState()).results.initial, [1, 1, 0, 1, 0]);
  await step();
  const statistics = await displayState();
  assert.equal(statistics.stage, 'DATA_REVEAL');
  assert.equal(statistics.votingOpen, false);
  await vote(0, 4, 409);
  await step();
  const final = await displayState();
  assert.equal(final.stage, 'END');
  assert.equal(final.votingOpen, false);
  assert.deepEqual(final.results, { time: null, initial: null });
  assert.equal((await presenter('/api/admin', { action: 'advance', revision: final.revision })).status, 409);
  assert.deepEqual(visited, stages.map(stage => stage.id));
  await command('reset');
  assert.equal((await displayState()).participants, 0);
  assert.notEqual((await displayState()).session, final.session);
  status(await presenter('/api/logout', {}));
  assert.equal((await presenter('/api/state?role=admin')).status, 401);
});
