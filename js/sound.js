// A few sounds, made here rather than loaded: a shot, a splash, a knock, and a plucked string for good news and bad.
let ac = null, on = true, out = null; const buf = {}; let paid = 0;
// Turning it off stops the tune that's playing, too: it fades in a blink, and what's left of it goes nowhere.
export const setSound = v => { on = v; if (v || !out) return; const o = out, t = ac.currentTime; out = null; o.gain.setValueAtTime(o.gain.value, t); o.gain.linearRampToValueAtTime(0, t + .03); setTimeout(() => o.disconnect(), 80); };
const ready = () => { if (!on) return null; try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (!out) { out = ac.createGain(); out.gain.value = .5; out.connect(ac.destination); } if (ac.state !== 'running') ac.resume().catch(() => {}); return ac; } catch { return null; } };
export const unlock = () => { ready(); }; // from a tap, since a phone lets nothing play before one, or after a call has cut in
const noise = () => { if (buf.n) return buf.n; const b = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return buf.n = b; };
function burst(type, f0, f1, len, vol, when = 0) { const a = ready(); if (!a) return; const t = a.currentTime + when, s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(); s.buffer = noise(); s.loop = true; f.type = type; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + len); s.connect(f).connect(g).connect(out); s.start(t, Math.random() * .5); s.stop(t + len); }
// A string: noise going round a short delay, a little duller each time (Karplus and Strong, 1983).
function string(freq) { const k = freq.toFixed(1); if (buf[k]) return buf[k]; const n = Math.round(ac.sampleRate / freq), len = Math.round(ac.sampleRate * 1.7), b = ac.createBuffer(1, len, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; for (let i = n; i < len; i++) d[i] = (d[i - n] + d[i - n + 1]) * .4982; for (let i = 0; i < len; i++) d[i] *= 1 - i / len; return buf[k] = b; }
function pluck(notes, gap, vol = .5) { const a = ready(); if (!a) return; notes.forEach((m, i) => { if (m === null) return; const s = a.createBufferSource(), g = a.createGain(); s.buffer = string(440 * 2 ** ((m - 69) / 12)); g.gain.value = vol; s.connect(g).connect(out); s.start(a.currentTime + i * gap); }); }
export const sfx = {
  shot() { burst('lowpass', 5200, 260, .32, .9); burst('lowpass', 420, 90, .55, .7, .02); }, splash() { burst('bandpass', 900, 2600, .4, .4); }, thud() { burst('lowpass', 260, 60, .2, 1); }, crack() { burst('highpass', 2400, 900, .07, .7); burst('lowpass', 500, 70, .35, .9, .05); }, coin() { pluck([88, 93], .05, .16); },
  click() { burst('highpass', 2600, 1800, .035, .16); }, // a trigger pulled before the rifle is loaded
  // Money changing hands, more quietly, and only so often when a finger is held down on +. Then two notes up, for whatever has just been put right.
  pay() { const t = performance.now(); if (t - paid < 170) return; paid = t; pluck([88, 93], .05, .07); }, better() { pluck([64, 71], .12, .24); },
  stop() { pluck([55, 62, 67, 71, 74], .09, .34); }, death() { pluck([50, 57, 53, 50, null, 45], .34, .4); }, arrive() { pluck([55, 59, 62, 67, 71, 74, 79, 74, 71, 74, 79, 83], .12, .36); }, start() { pluck([43, 55, 59, 62, 67, 62, 71], .13, .34); }, sick() { pluck([57, 56], .22, .28); },
};
