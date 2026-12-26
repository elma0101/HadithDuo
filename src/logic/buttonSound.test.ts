import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { BUTTON_SOUNDS, buttonSoundFor, type ButtonPress, type SoundMoment } from './buttonSound';

const QUIET_ROOM: SoundMoment = { soundEnabled: true, voiceActive: false, recording: false, deviceSilent: false };
const press = (change: Partial<ButtonPress> = {}): ButtonPress => ({
  sound: null,
  disabled: false,
  before: QUIET_ROOM,
  after: QUIET_ROOM,
  effectPlayed: false,
  ...change,
});
const during = (state: Partial<SoundMoment>) => ({ ...QUIET_ROOM, ...state });

test('each kind plays its own sound, a button that says nothing plays tap', () => {
  for (const sound of BUTTON_SOUNDS) assert.equal(buttonSoundFor(press({ sound })), sound);
  assert.equal(buttonSoundFor(press()), 'tap');
  assert.equal(buttonSoundFor(press({ sound: 'none' })), null);
});

test('a disabled button is silent', () => {
  assert.equal(buttonSoundFor(press({ sound: 'main', disabled: true })), null);
});

test('one press, one sound: nothing beside correct, wrong, match, complete or welcome', () => {
  assert.equal(buttonSoundFor(press({ sound: 'main', effectPlayed: true })), null);
  assert.equal(buttonSoundFor(press({ effectPlayed: true })), null);
});

test('effects off: silent, but their own switch is heard once in both directions', () => {
  const off = during({ soundEnabled: false });
  assert.equal(buttonSoundFor(press({ before: off, after: off })), null);
  assert.equal(buttonSoundFor(press({ sound: 'on', before: off })), 'on');
  assert.equal(buttonSoundFor(press({ sound: 'off', after: off })), 'off');
});

test('silent while a hadith is read, a recitation is recorded or the phone is on silent', () => {
  for (const state of [{ voiceActive: true }, { recording: true }, { deviceSilent: true }]) {
    const moment = during(state);
    assert.equal(buttonSoundFor(press({ before: moment, after: moment })), null);
    // The press that starts it, and the one that ends it.
    assert.equal(buttonSoundFor(press({ after: moment })), null);
    assert.equal(buttonSoundFor(press({ before: moment })), null);
  }
});

test('the eight files are there, small, and every data-sound names one of them', () => {
  const folder = 'public/sounds/ui';
  assert.deepEqual(readdirSync(folder).sort(), BUTTON_SOUNDS.map((s) => `${s}.wav`).sort());
  assert.ok(readdirSync(folder).reduce((sum, f) => sum + statSync(path.join(folder, f)).size, 0) < 100_000);
  assert.equal(existsSync('src/utils/hoverSoundListener.ts'), false);
  const known = new Set<string>([...BUTTON_SOUNDS, 'none']);
  for (const file of readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.tsx'))) {
    const code = readFileSync(path.join('src', file), 'utf8');
    assert.ok(!code.includes('data-hover-sound'), file);
    for (const [, sound] of code.matchAll(/data-sound="([^"]*)"/g)) assert.ok(known.has(sound), `${file}: ${sound}`);
  }
});
