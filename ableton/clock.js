/* Live's song position, made to run smoothly.
 *
 * Midi Evolver takes a position more than 0.02 beats (10 ms at 120) from its
 * own count for a jump, and starts its layers again from there. REAPER gives
 * the position of every block exactly; how finely Live gives current_song_time
 * to a device's script is not known (this has not run in Live), and a position
 * told in steps of 20 to 150 ms made the layers play up to four times as many
 * notes. So while Live plays, the position is counted here by the clock:
 *   - away from Live's by more than 300 ms, Live has jumped or looped: go there;
 *   - nearer, the difference is a step not yet told. Live's position is never
 *     ahead of the truth, so the largest difference in half a second is how far
 *     this count is out, and it is moved by that.
 * After kit/live.js: the device reads the song through Live.song. */
(function () {
  var told = Live.song, FAR = 0.3, WINDOW = 500, c = null;
  Live.song = function () {
    var s = told(), now = Date.now();
    if (!s.playing) { c = null; return s; }
    var bps = s.tempo / 60;
    if (c) {
      c.beat += Math.max(0, now - c.at) / 1000 * bps;
      c.at = now;
      var out = s.position - c.beat;
      if (Math.abs(out) > FAR * bps) c = null;
      else {
        c.most = Math.max(c.most, out);
        if (now - c.since >= WINDOW) {
          if (Math.abs(c.most) > 0.01) c.beat += c.most;
          c.since = now; c.most = -Infinity;
        }
      }
    }
    if (!c) c = { beat: s.position, at: now, since: now, most: -Infinity };
    s.position = c.beat;
    return s;
  };
})();
