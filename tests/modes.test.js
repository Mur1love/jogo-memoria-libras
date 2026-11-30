import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function loadModes() {
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync('js/core/modes.js', 'utf8'), sandbox);
  return sandbox.window.DVC_MODES;
}

function duelParticipants() {
  return [
    { id: 'p1', name: 'Ana', shape: 'circle', color: '#111111' },
    { id: 'p2', name: 'Bia', shape: 'square', color: '#222222' }
  ];
}

function teamParticipants() {
  return [
    { id: 't1', name: 'Equipe A', shape: 'circle', color: '#111111' },
    { id: 't2', name: 'Equipe B', shape: 'square', color: '#222222' },
    { id: 't3', name: 'Equipe C', shape: 'triangle', color: '#333333' }
  ];
}

test('duel_match_keeps_turn_and_scores_pair', () => {
  const session = loadModes().createSession({ mode: 'duelo', participants: duelParticipants(), requireSignal: false });

  session.resolvePair(true);

  assert.deepStrictEqual(session.getState().participants.map(({ id, score }) => ({ id, score })), [
    { id: 'p1', score: 1 },
    { id: 'p2', score: 0 }
  ]);
  assert.strictEqual(session.getState().activeIndex, 0);
});

test('duel_mismatch_passes_turn', () => {
  const session = loadModes().createSession({ mode: 'duelo', participants: duelParticipants(), requireSignal: false });

  session.resolvePair(false);

  assert.strictEqual(session.getState().activeIndex, 1);
  assert.deepStrictEqual(session.getState().participants.map(({ score }) => score), [0, 0]);
});

test('teams_rotate_in_order_after_mismatch', () => {
  const session = loadModes().createSession({ mode: 'equipes', participants: teamParticipants(), requireSignal: false });

  session.resolvePair(false);
  session.resolvePair(false);

  assert.strictEqual(session.getState().activeIndex, 2);
});

test('teams_match_keeps_turn', () => {
  const session = loadModes().createSession({ mode: 'equipes', participants: teamParticipants(), requireSignal: false });

  session.resolvePair(true);

  assert.strictEqual(session.getState().activeIndex, 0);
  assert.strictEqual(session.getState().participants[0].score, 1);
});

test('team_signal_is_required_and_consumed_per_flip', () => {
  const session = loadModes().createSession({ mode: 'equipes', participants: teamParticipants() });

  assert.strictEqual(session.getState().requireSignal, true);
  assert.strictEqual(session.canFlip(), false);
  session.confirmSignal();
  assert.strictEqual(session.canFlip(), true);
  assert.strictEqual(session.consumeSignal(), true);
  assert.strictEqual(session.canFlip(), false);
  session.confirmSignal();
  session.consumeSignal();
  assert.strictEqual(session.canFlip(), false);
});

test('team_pair_resolution_requires_two_confirmed_flips', () => {
  const session = loadModes().createSession({ mode: 'equipes', participants: teamParticipants() });

  assert.strictEqual(session.resolvePair(true), false);
  assert.strictEqual(session.getState().participants[0].score, 0);
  assert.strictEqual(session.getState().activeIndex, 0);

  session.confirmSignal();
  assert.strictEqual(session.consumeSignal(), true);
  assert.strictEqual(session.resolvePair(true), false);
  assert.strictEqual(session.getState().participants[0].score, 0);
  assert.strictEqual(session.getState().activeIndex, 0);

  session.confirmSignal();
  assert.strictEqual(session.consumeSignal(), true);
  assert.strictEqual(session.resolvePair(true), true);
  assert.strictEqual(session.getState().participants[0].score, 1);
  assert.strictEqual(session.getState().activeIndex, 0);

  assert.strictEqual(session.resolvePair(true), false);
  assert.strictEqual(session.getState().participants[0].score, 1);
});

test('competitive_hints_stop_after_three', () => {
  const session = loadModes().createSession({ mode: 'duelo', participants: duelParticipants() });

  assert.strictEqual(session.getState().hintsRemaining, 3);
  assert.strictEqual(session.consumeHint(), true);
  assert.strictEqual(session.consumeHint(), true);
  assert.strictEqual(session.consumeHint(), true);
  assert.strictEqual(session.consumeHint(), false);
  assert.deepStrictEqual(
    { hintsUsed: session.getState().hintsUsed, hintsRemaining: session.getState().hintsRemaining },
    { hintsUsed: 3, hintsRemaining: 0 }
  );
});

test('invalid_participant_counts_are_rejected', () => {
  const modes = loadModes();
  assert.throws(() => modes.createSession({ mode: 'duelo', participants: [duelParticipants()[0]] }), /2/);
  assert.throws(() => modes.createSession({ mode: 'equipes', participants: [duelParticipants()[0]] }), /2.*6|6.*2/);
  assert.throws(() => modes.createSession({ mode: 'equipes', participants: [
    ...teamParticipants(),
    { id: 't4', name: 'Equipe D', shape: 'diamond', color: '#444444' },
    { id: 't5', name: 'Equipe E', shape: 'star', color: '#555555' },
    { id: 't6', name: 'Equipe F', shape: 'cross', color: '#666666' },
    { id: 't7', name: 'Equipe G', shape: 'drop', color: '#777777' }
  ] }), /2.*6|6.*2/);
});

test('result_reports_all_winners_on_tie', () => {
  const session = loadModes().createSession({ mode: 'duelo', participants: duelParticipants(), requireSignal: false });

  const result = session.getResult();
  assert.strictEqual(result.scores.p1, 0);
  assert.strictEqual(result.scores.p2, 0);
  assert.strictEqual(result.winnerIds.join(','), 'p1,p2');
  assert.strictEqual(result.isTie, true);
});
