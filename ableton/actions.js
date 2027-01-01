/* Midi Evolver in Live: what "Midi Evolver Helper.lua" does in REAPER.
 *
 * The JSFX hands its take to the helper through shared memory (gmem
 * "MidiEvolver", the protocol in reascripts/me_place.lua). Here the device is
 * the helper: every tick moves the heartbeat, so the window's Insert and Drag
 * Out light up, and a request is answered in the same mailbox. The take never
 * goes on this device's own track, where it would be evolved again rather
 * than heard as played (decision 0013): Insert On says a new MIDI track beside
 * this one, or the track selected in Live. Live cannot start a drag from a
 * device, so Drag Out makes a new track and says so.
 *
 * The strip's Insert the Take reads the take from the device's own memory
 * (rec_n events of beat, status, data1, data2 from rec_base), as Middaw does,
 * and always makes a new track: the strip shows only while this device's own
 * track is the selected one.
 */
var EVOLVER = { MAGIC: 0, HEART: 1, REQ: 2, KIND: 3, QN0: 5, COUNT: 6, NUM: 8, DEN: 9, DONE: 11, RESULT: 12, LEN: 13,
                INST: 14, DONEINST: 15, TARGET: 16, MSGLEN: 199, MSG: 200, EVENTS: 1000, ME_MAGIC: 7301, DRAG: 1, INSERT: 2 };
var helper = { beat: 0, handled: null };

// A take's messages as notes, from the bar the first one starts in. The rules
// are notesOf's in reascripts/me_midi.lua, so Live and REAPER get the same
// notes: a note struck again while it sounds ends where it is struck, a pitch
// struck twice within a tick is one note, and one with no end stops with the
// take. Live's notes have no channel, so where two layers on channels of their
// own sound one pitch at once, the earlier ends where the later begins.
function takeNotes(read, n, length, num, den) {
  var TICK = 1 / 960, SHORTEST = 1 / 64, open = {}, last = {}, notes = [], ev = [];
  for (var i = 0; i < n; i++) {
    ev.push({ at: Math.max(0, read(i * 4)), status: Math.round(read(i * 4 + 1)), d1: Math.round(read(i * 4 + 2)),
              d2: Math.round(read(i * 4 + 3)), i: i });
  }
  ev.sort(function (a, b) { return a.at - b.at || a.i - b.i; });
  function close(key, at) {
    var x = open[key];
    if (x) { x.stop = Math.max(x.start + SHORTEST, at); delete open[key]; }
  }
  ev.forEach(function (e) {
    var kind = e.status & 0xF0, key = (e.status & 15) * 128 + e.d1;
    if (kind === 0x90 && e.d2 > 0) {
      close(key, e.at);
      var before = last[key];
      if (before && e.at - before.start < TICK) before.dropped = true;
      else if (before) before.stop = Math.min(before.stop, e.at);
      open[key] = last[key] = { start: e.at, pitch: e.d1, vel: e.d2 };
      notes.push(last[key]);
    } else if (kind === 0x80 || kind === 0x90) close(key, e.at);
    length = Math.max(length, e.at);
  });
  Object.keys(open).forEach(function (key) { close(key, length); });
  notes = notes.filter(function (x) { return !x.dropped; });
  notes.sort(function (a, b) { return a.start - b.start || a.pitch - b.pitch; });
  var on = {};
  notes.forEach(function (x) {
    var y = on[x.pitch];
    if (y && x.start - y.start < TICK) { y.stop = Math.max(y.stop, x.stop); y.vel = Math.max(y.vel, x.vel); x.dropped = true; return; }
    if (y) y.stop = Math.min(y.stop, x.start);
    on[x.pitch] = x;
  });
  notes = notes.filter(function (x) { return !x.dropped; });
  if (!notes.length) return null;
  var bar = (num > 0 ? num : 4) * 4 / (den > 0 ? den : 4), from = Math.floor(notes[0].start / bar + 1e-6) * bar;
  return { notes: notes.map(function (x) { return { start: Math.max(0, x.start - from), len: x.stop - x.start, pitch: x.pitch, vel: x.vel }; }),
           beats: Math.max(1, Math.ceil((length - from) / bar - 1e-6)) * bar };
}

function onNewTrack(take, Live) {
  var r = Live.newTrackClip(take.notes, take.beats, 'Midi Evolver take');
  return r.ok ? { code: 2, text: 'Put the take on a new track: ' + take.notes.length + ' notes. Add an instrument to hear it.' }
              : { code: -3, text: r.message };
}

// Live's selected track, if a take can go on it: a MIDI track with no Midi
// Evolver, which would take the notes for held keys. Found among the set's
// own tracks, so a return or the main track is not one.
function takeTrack() {
  var song = new LiveAPI(null, 'live_set'), picked = Number(new LiveAPI(null, 'live_set view selected_track').id);
  var own = Number(new LiveAPI(null, 'this_device canonical_parent').id);
  if (!picked || picked === own) return null;
  for (var i = 0; i < song.getcount('tracks'); i++) {
    var track = new LiveAPI(null, 'live_set tracks ' + i);
    if (Number(track.id) !== picked) continue;
    if (!+[].concat(track.get('has_midi_input'))[0]) return null;
    for (var k = 0; k < track.getcount('devices'); k++) {
      var name = [].concat(new LiveAPI(null, 'live_set tracks ' + i + ' devices ' + k).get('name'))[0];
      if (/Midi Evolver/.test(String(name))) return null;
    }
    return { path: 'live_set tracks ' + i, slots: track.getcount('clip_slots'), name: String([].concat(track.get('name'))[0] || 'track ' + (i + 1)) };
  }
  return null;
}

// A clip in that track's first empty slot, from the selected scene down; one
// undo step, and taken back whole if Live refuses part of it (kit/live.js).
function onSelectedTrack(take) {
  var t = takeTrack();
  if (!t) return { code: -1, text: 'Select the MIDI track with your instrument, then click Insert again. It can’t be one with Midi Evolver on it. Or set Insert On to New Track.' };
  var song = new LiveAPI(null, 'live_set'), scene = Number(new LiveAPI(null, 'live_set view selected_scene').id), from = 0, slot = null, at = 0;
  for (var i = 0; i < t.slots; i++) if (Number(new LiveAPI(null, 'live_set scenes ' + i).id) === scene) from = i;
  for (var k = 0; k < t.slots && !slot; k++) {
    at = (from + k) % t.slots;
    var s = new LiveAPI(null, t.path + ' clip_slots ' + at);
    if (!+[].concat(s.get('has_clip'))[0]) slot = s;
  }
  if (!slot) return { code: -3, text: 'Every clip slot on “' + t.name + '” is full. Add a scene, then click Insert again.' };
  var made = false;
  try { song.call('begin_undo_step'); } catch (e) { /* Live before 11.1 */ }
  try {
    slot.call('create_clip', take.beats);
    made = !!+[].concat(slot.get('has_clip'))[0];
    if (!made) throw new Error('the clip wasn’t made');
    var clip = new LiveAPI(null, t.path + ' clip_slots ' + at + ' clip');
    clip.set('name', 'Midi Evolver take');
    clip.call('add_new_notes', { notes: take.notes.map(function (x) {
      return { pitch: x.pitch, start_time: x.start, duration: x.len, velocity: x.vel, mute: 0 };
    }) });
    var got = clip.call('get_notes_extended', 0, 128, 0, take.beats);
    if (!JSON.parse(String([].concat(got)[0])).notes.length) throw new Error('the notes weren’t added');
    try { new LiveAPI(null, 'live_set view').set('detail_clip', 'id', Number(clip.id)); } catch (e1) { /* the clip is made either way */ }
    return { code: 2, text: 'Put the take on “' + t.name + '”, in scene ' + (at + 1) + ': ' + take.notes.length + ' notes.' };
  } catch (e2) {
    var left = false;
    if (made) { try { slot.call('delete_clip'); } catch (e3) { left = true; } }
    return { code: -3, text: 'Live couldn’t finish this: ' + String(e2.message || e2) + '. ' +
             (left ? 'Part of the change is still there. Use Undo in Live to take it back.' : 'So nothing was changed.') };
  } finally { try { song.call('end_undo_step'); } catch (e4) { /* as above */ } }
}

// The answer, in the mailbox, as UTF-8 bytes, the request number last.
function answer(g, id, inst, code, text) {
  var bytes = unescape(encodeURIComponent(text)).slice(0, 600);
  g[EVOLVER.MSGLEN] = bytes.length;
  for (var i = 0; i < bytes.length; i++) g[EVOLVER.MSG + i] = bytes.charCodeAt(i);
  g[EVOLVER.RESULT] = code;
  g[EVOLVER.DONEINST] = inst;
  g[EVOLVER.DONE] = id;
}

var ACTIONS = {
  tick: function (fx) {
    var g = fx.gmem[fx.gmemName] || (fx.gmem[fx.gmemName] = {});
    helper.beat = (helper.beat % 1000000) + 1;
    if ((helper.beat & 15) === 1) g[EVOLVER.HEART] = helper.beat;
    var id = g[EVOLVER.REQ] || 0;
    if (helper.handled === null) { helper.handled = id; return; }   // older requests were already given up on
    if (id === helper.handled || g[EVOLVER.MAGIC] !== EVOLVER.ME_MAGIC) return;
    helper.handled = id;
    var kind = Math.round(g[EVOLVER.KIND] || 0), inst = g[EVOLVER.INST] || 0;
    var take = takeNotes(function (k) { return g[EVOLVER.EVENTS + k] || 0; }, Math.round(g[EVOLVER.COUNT] || 0), g[EVOLVER.LEN] || 0,
                         g[EVOLVER.NUM], g[EVOLVER.DEN]);
    var res;
    if (!take) res = { code: -4, text: 'The take is empty. Hold some keys, then try again.' };
    else if (kind === EVOLVER.INSERT || kind === EVOLVER.DRAG) {
      res = kind === EVOLVER.INSERT && Math.round(g[EVOLVER.TARGET] || 0) === 1 ? onSelectedTrack(take) : onNewTrack(take, Live);
      if (kind === EVOLVER.DRAG && res.code > 0) res.text = 'Live can’t drag from a device, so the take is on a new track. Drag the clip from there.';
    } else res = { code: -5, text: 'The device didn’t understand that request.' };
    answer(g, id, inst, res.code, res.text);
  },

  insertTake: function (fx, Live) {
    var n = Math.trunc(fx.getVar('rec_n')), base = Math.trunc(fx.getVar('rec_base'));
    if (!(n > 0)) return 'Hold a chord first: Midi Evolver keeps what it plays as the take.';
    var take = takeNotes(function (k) { return fx.rd(base + k); }, n, fx.getVar('take_len'),
                         fx.getVar('take_num'), fx.getVar('take_den'));
    if (!take) return 'The take has no notes yet. Hold a chord, then try again.';
    return onNewTrack(take, Live).text;
  }
};
