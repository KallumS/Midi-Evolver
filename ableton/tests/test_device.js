/* The Max for Live device, run in Node on a pretend Max and a pretend Live.
 *   python3 ableton/kit/build.py ableton/device.json && node --test ableton/tests/ */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const suite = require('../kit/test/jsfx_suite.js');
require('../kit/test/palette_suite.js')();
require('../kit/test/safe_suite.js')({ bundle: path.join(__dirname, '..', 'MidiEvolver.js') });

const { device } = suite({ bundle: path.join(__dirname, '..', 'MidiEvolver.js'), name: 'Midi Evolver', window: [860, 780] });

test('a held chord grows: more notes come out than went in', () => {
  const d = device({ live: { song: { is_playing: 1 } } });
  d.run(50);
  [48, 55, 64].forEach((p) => d.note(true, p, 100));
  d.run(12000);
  const b = d.midi();
  const pitches = new Set();
  for (let i = 0; i + 2 < b.length; i += 3) if ((b[i] & 0xF0) === 0x90 && b[i + 2] > 0) pitches.add(b[i + 1]);
  assert.ok(pitches.size > 3, 'it played ' + [...pitches].join(' '));
});

test('Insert the Take puts what it played on a new track beside this one', () => {
  const d = device();
  d.send('action', 'insertTake');
  assert.ok(/Hold a chord first/.test(d.status()), d.status());
  d.run(50);
  [48, 55, 64].forEach((p) => d.note(true, p, 100));
  d.run(8000);
  [48, 55, 64].forEach((p) => d.note(false, p));
  d.run(3000);
  d.send('action', 'insertTake');
  assert.ok(/^Put the take on a new track/.test(d.status()), d.status());
  assert.strictEqual(d.set.tracks.length, 2);
  const clip = d.set.tracks[1].kids.clip_slots[0].kids.clip;
  assert.ok(clip.notes.length > 3, clip.notes.length + ' notes');
  assert.strictEqual(d.set.slots[0].props.has_clip, 0, 'nothing on the device’s own track');
});

test('the window’s own Insert is answered, as the REAPER helper answers it', () => {
  const d = device();
  d.run(50);
  [48, 55, 64].forEach((p) => d.note(true, p, 100));
  d.run(6000);
  [48, 55, 64].forEach((p) => d.note(false, p));
  d.run(3000);
  d.paint();
  assert.ok(!d.texts().some((t) => /run “Midi Evolver Helper”/.test(t)), 'the window sees the helper running');
  const fx = d.ctx.fx;
  fx.evalIn('F_send_take(2)');
  d.run(100);
  d.paint();
  assert.strictEqual(d.set.tracks.length, 2, 'the take went on a new track');
  assert.ok(d.texts().some((t) => /^Put the take on a new track/.test(t)), 'the window shows the answer: ' + d.texts().filter((t) => /take/i.test(t)).join(' | '));
});

// ------------------------------------------------------------------- 1.4 --
const slider = (d, i, v) => { d.ctx.fx.setSliderByIndex(i, v); d.ctx.fx.runSection('slider'); };
const hold = (d, on, keys) => (keys || [48, 55, 64]).forEach((p) => d.note(on, p, 100));
const takeOf = (d) => { const fx = d.ctx.fx, n = fx.getVar('rec_n') * 4, b = fx.getVar('rec_base'); return Array.from({ length: n }, (_, i) => fx.rd(b + i)); };
// what still sounds after everything that came out
function sounding(d) {
  const b = d.midi(), on = {};
  for (let i = 0; i + 2 < b.length; i += 3) {
    const st = b[i] & 0xF0, key = (b[i] & 15) + ':' + b[i + 1];
    if (st === 0x90 && b[i + 2] > 0) on[key] = 1; else if (st === 0x80 || st === 0x90) delete on[key];
  }
  return Object.keys(on);
}
function withTake(live, ms) {
  const d = device({ live });
  d.run(50); hold(d, true); d.run(ms || 4000); hold(d, false); d.run(3000); d.paint();
  return d;
}
const insert = (d, kind) => { d.ctx.fx.evalIn('F_send_take(' + (kind || 2) + ')'); d.run(100); d.paint(); };
const message = (d) => { const g = d.ctx.fx.gmem[d.ctx.fx.gmemName]; let s = ''; for (let i = 0; i < g[199]; i++) s += String.fromCharCode(g[200 + i]); return Buffer.from(s, 'latin1').toString('utf8'); };
const clipsOn = (t) => t.kids.clip_slots.filter((s) => s.kids.clip).map((s) => s.kids.clip);

const layersOff = (d) => [9, 10, 11, 12, 13].forEach((i) => slider(d, i, 0));
const pedal = (d, v) => [0xB0, 64, v].forEach((b) => d.send('msg_int', b));

test('MIDI In changed during a hold leaves no note sounding', () => {
  const d = device();
  d.run(50); slider(d, 30, 1); hold(d, true); d.run(1500);
  slider(d, 29, 5); d.run(500); hold(d, false); d.run(2000);
  assert.deepStrictEqual(sounding(d), []);
});

test('Held Keys set to Muted during a hold: a key already sounding still ends when let go', () => {
  const d = device();
  d.run(50); layersOff(d); slider(d, 30, 1); hold(d, true); d.run(500);
  assert.strictEqual(sounding(d).length, 3);
  slider(d, 30, 0); hold(d, false); d.run(500);
  assert.deepStrictEqual(sounding(d), []);
});

for (const [what, change] of [
  ['MIDI In changed, then the pedal lifted', (d) => { slider(d, 29, 2); pedal(d, 0); }],
  ['Sustain Pedal set to Ignored', (d) => slider(d, 31, 0)]]) {
  test('a chord the pedal is holding stops: ' + what, () => {
    const d = device();
    d.run(50); hold(d, true); pedal(d, 127); d.run(500); hold(d, false); d.run(1000);
    assert.strictEqual(d.ctx.fx.getVar('holding'), 1, 'the pedal holds it');
    change(d); d.run(1000);
    assert.strictEqual(d.ctx.fx.getVar('holding'), 0);
    assert.deepStrictEqual(sounding(d), []);
  });
}

test('Undo after Clear brings the whole take back, whatever was played since', () => {
  const d = withTake({}, 12000), was = takeOf(d);
  assert.ok(was.length > 40, was.length + ' numbers');
  d.click('Clear'); d.run(100); d.paint();
  assert.strictEqual(d.ctx.fx.getVar('rec_n'), 0, 'cleared');
  hold(d, true, [50, 57, 65]); d.run(3000); hold(d, false, [50, 57, 65]); d.run(3000); d.paint();
  assert.ok(takeOf(d).length > 0, 'something else was played');
  d.ctx.fx.evalIn('F_take_back()');
  assert.deepStrictEqual(takeOf(d), was);
});

test('Held Keys on Played: the keys that begin a hold are in the take', () => {
  const d = device();
  d.run(50); layersOff(d); slider(d, 30, 1);
  d.note(true, 60, 100); d.run(12); d.note(true, 64, 90); d.run(500); hold(d, false, [60, 64]); d.run(500);
  const t = takeOf(d), ons = [];
  for (let i = 0; i < t.length; i += 4) if ((t[i + 1] & 0xF0) === 0x90 && t[i + 3] > 0) ons.push(t[i + 2]);
  assert.deepStrictEqual(ons, [60, 64]);
});

test('the bass takes no fifth the chord doesn’t have', () => {
  for (const [chord, fifth] of [[[60, 64, 68], false], [[60, 63, 66], false], [[60, 63, 68], false], [[60, 64, 67], true]]) {
    const d = device(), heard = new Set();
    d.run(50); layersOff(d); [[4, 100], [3, 100], [8, 0], [6, 1], [7, 1], [9, 1]].forEach(([i, v]) => slider(d, i, v));
    hold(d, true, chord); d.run(32000);
    const b = d.midi();
    for (let i = 0; i + 2 < b.length; i += 3) if ((b[i] & 0xF0) === 0x90 && b[i + 2] > 0) heard.add(b[i + 1] % 12);
    const strange = [...heard].filter((p) => !chord.some((k) => k % 12 === p));
    assert.ok(heard.size > 0, 'the bass played');
    assert.deepStrictEqual(strange, [], chord.join(' '));
    if (fifth) assert.ok(heard.has(7), 'a plain chord keeps its fifth');
  }
});

test('a take becomes the same notes the REAPER helper makes', () => {
  const d = device(), T = (ev, len, num, den) => {
    const a = ev.flat(), r = d.ctx.takeNotes((k) => a[k], ev.length, len, num, den);
    return r && { beats: r.beats, notes: Array.from(r.notes, (x) => [x.start, x.len, x.pitch, x.vel]) };
  };
  assert.deepStrictEqual(T([[0, 0x90, 60, 90], [1, 0x90, 60, 80], [1.5, 0x80, 60, 0]], 2), { beats: 4, notes: [[0, 1, 60, 90], [1, 0.5, 60, 80]] }, 'struck again while it sounds');
  assert.deepStrictEqual(T([[0, 0x90, 60, 90]], 3), { beats: 4, notes: [[0, 3, 60, 90]] }, 'no end: it stops with the take');
  assert.deepStrictEqual(T([[0, 0x90, 60, 90], [0.001, 0x80, 60, 0]], 1).notes, [[0, 1 / 64, 60, 90]], 'a very short one');
  assert.deepStrictEqual(T([[0, 0x90, 60, 90], [0, 0x90, 60, 70], [1, 0x80, 60, 0]], 1).notes, [[0, 1, 60, 70]], 'twice within a tick');
  assert.deepStrictEqual(T([[0, 0x90, 60, 90], [1, 0x91, 60, 70], [2, 0x81, 60, 0], [3, 0x80, 60, 0]], 3).notes, [[0, 1, 60, 90], [1, 1, 60, 70]], 'two channels, one pitch');
  assert.strictEqual(T([[0, 0x90, 60, 90], [3.5, 0x80, 60, 0]], 3.5, 3, 4).beats, 6, 'whole bars of 3/4');
  assert.strictEqual(T([[0, 0xB0, 1, 90]], 1), null, 'controllers alone are no take');
});

test('Insert On, Selected Track: the take goes on the track selected in Live, in an empty slot', () => {
  const d = withTake({ tracks: 3 }), to = d.set.tracks[2];
  d.set.view.kids.selected_track = to;
  to.kids.clip_slots[0].fns.create_clip(4);
  const kept = to.kids.clip_slots[0].kids.clip;
  slider(d, 36, 1); insert(d);
  assert.match(message(d), /^Put the take on “3-MIDI”, in scene 2: \d+ notes\.$/);
  assert.strictEqual(d.set.tracks.length, 3, 'no new track');
  assert.strictEqual(to.kids.clip_slots[0].kids.clip, kept, 'the clip that was there stays');
  assert.ok(to.kids.clip_slots[1].kids.clip.notes.length > 3);
  assert.strictEqual(clipsOn(d.set.track).length, 0, 'nothing on the device’s own track');
  assert.strictEqual(d.set.undo, 1); assert.strictEqual(d.set.undoEnds, 1);
  slider(d, 36, 0); insert(d);
  assert.strictEqual(d.set.tracks.length, 4, 'New Track still makes one');
  slider(d, 36, 1); insert(d, 1);
  assert.strictEqual(d.set.tracks.length, 5, 'Drag Out always makes one, as it says');
});

test('Insert On, Selected Track: never a track that would evolve the take again, or can’t hold it', () => {
  const cases = {
    'its own': (d) => d.set.track, 'nothing selected': () => null,
    'another Midi Evolver': (d) => { const t = d.set.tracks[1]; t.kids.devices = [{ id: 900, props: { name: 'Midi Evolver' }, fns: {}, kids: {} }]; return t; },
    'audio': (d) => { d.set.tracks[1].props.has_midi_input = 0; return d.set.tracks[1]; },
    'the main track': () => ({ id: 901, props: { has_midi_input: 1 }, fns: {}, kids: {} })
  };
  for (const [what, pick] of Object.entries(cases)) {
    const d = withTake({ tracks: 2 });
    d.set.view.kids.selected_track = pick(d);
    slider(d, 36, 1); insert(d);
    assert.match(message(d), /^Select the MIDI track with your instrument/, what);
    assert.strictEqual(d.set.tracks.length, 2, what);
    assert.strictEqual(d.set.tracks.flatMap(clipsOn).length, 0, what);
  }
  const d = withTake({ tracks: 2, scenes: 1 });
  d.set.tracks[1].kids.clip_slots[0].fns.create_clip(4);
  d.set.view.kids.selected_track = d.set.tracks[1]; slider(d, 36, 1); insert(d);
  assert.match(message(d), /is full/);
});

for (const throws of [false, true]) for (const what of ['create_clip', 'add_new_notes']) {
  test('Insert On, Selected Track: ' + what + ' refused ' + (throws ? 'with an error' : 'silently') + ' leaves nothing behind, and says so', () => {
    const d = withTake({ tracks: 2 });
    d.set.view.kids.selected_track = d.set.tracks[1];
    d.set.throws = throws; d.set.fail = { [what]: 1 };
    slider(d, 36, 1); insert(d);
    assert.match(message(d), /^Live couldn’t finish this: .*So nothing was changed\.$/);
    assert.strictEqual(clipsOn(d.set.tracks[1]).length, 0);
    assert.strictEqual(d.set.undo, d.set.undoEnds);
  });
}

test('a set saved with 1.0 opens with its settings and its take, and new settings at their start', () => {
  const text = require('node:fs').readFileSync(path.join(__dirname, 'fixtures', 'saved-by-1.0.json'), 'utf8');
  const d = device();
  d.send('restore', text); d.run(100); d.paint();
  const fx = d.ctx.fx;
  [[2, 4], [3, 70], [6, 1], [7, 1234], [24, 61], [30, 1], [36, 0]].forEach(([i, v]) => assert.strictEqual(fx.sliderByIndex(i), v, 'slider ' + i));
  assert.ok(fx.getVar('rec_n') > 10, 'the take');
  d.send('action', 'insertTake');
  assert.match(d.status(), /^Put the take on a new track/);
  assert.ok(!/stopped/.test(d.status()));
});

test('the window keeps to Live’s colours: Insert On is there, Theme and Fades are not, and nothing it uses is missing', () => {
  const said = [], log = console.log, err = console.error;
  console.log = (...a) => said.push(a.join(' ')); console.error = console.log;
  let d, menu = null;
  try {
    d = withTake();
    for (let y = 5; y < 60 && !menu; y += 6) for (let x = 500; x < 860 && !menu; x += 10) {
      d.ctx.onclick(x, y, 1, 0, 0, 0, 0, 0); d.paint(); d.ctx.ondrag(x, y, 0); d.paint();
      if (d.ctx.D.menu) menu = d.ctx.D.menu.items.map((i) => i.label).join('|');
    }
  } finally { console.log = log; console.error = err; }
  assert.strictEqual(d.ctx.fx.getVar('kt_host'), 1);
  assert.ok(menu, 'Options opened');
  assert.ok(!/Theme|Fades/.test(menu), menu);
  assert.deepStrictEqual(said.filter((s) => /JSFX: no/.test(s)), []);
  if (d.ctx.D.menu) d.ctx.onclick(-5, -5, 1, 0, 0, 0, 0, 0);
  assert.ok(d.texts().some((t) => /Insert On/.test(t)), d.texts().join(' | '));
});

// ---------------------------------------------------- Live's position --
// A chord held for nine seconds while Live plays, its position told as `told` gives it.
function playing(told, ms, change) {
  const d = device({ live: { song: { is_playing: 1 } } });
  let t = 0;
  const run = (n) => { for (let i = 0; i < n; i += 4) { t += 4; d.set.song.props.current_song_time = told(t); d.run(4); } };
  run(300); slider(d, 6, 1); slider(d, 7, 42); hold(d, true); run(ms || 9000);
  const b = d.midi(); let n = 0;
  for (let i = 0; i + 2 < b.length; i += 3) if ((b[i] & 0xF0) === 0x90 && b[i + 2] > 0) n++;
  return { n, d, at: () => d.ctx.D.song.position, run, t: () => t };
}

test('Live’s position told in steps plays no more notes than told smoothly', () => {
  const smooth = playing((t) => t / 500).n;
  assert.ok(smooth > 15 && smooth < 60, smooth + ' notes');
  [20, 50, 60, 100, 150].forEach((q) => {
    const n = playing((t) => Math.floor(t / q) * q / 500).n;
    assert.ok(Math.abs(n - smooth) <= smooth * 0.2, 'every ' + q + ' ms: ' + n + ' against ' + smooth);
  });
});

test('the device’s position stays with Live’s: in steps, over a loop, and after a clock that runs differently', () => {
  for (const q of [4, 60, 150]) {
    const p = playing((t) => Math.floor(t / q) * q / 500);
    assert.ok(Math.abs(p.at() - p.t() / 500) < 0.05, 'steps of ' + q + ': ' + p.at() + ' against ' + p.t() / 500);
  }
  const loop = playing((t) => (t / 500) % 4);
  assert.ok(Math.abs(loop.at() - (loop.t() / 500) % 4) < 0.05, 'a loop of a bar');
  for (const k of [0.995, 1.005]) {
    const p = playing((t) => k * t / 500, 20000);
    assert.ok(Math.abs(p.at() - k * p.t() / 500) < 0.05, 'a clock ' + k + ' as fast: ' + p.at() + ' against ' + k * p.t() / 500);
  }
});
