// Original sound: little synthesized effects, a made-up babble voice and a gentle generative soundtrack.
// Everything is made with Web Audio at runtime, so there are no audio files. Phones only allow sound after a tap.
let ctx = null, master = null, sfxBus = null, musicBus = null;
const prefs = (() => { try { return JSON.parse(localStorage.getItem("kfam-sound") || "{}"); } catch (e) { return {}; } })();
prefs.sfx ??= true; prefs.music ??= true;
const savePrefs = () => { try { localStorage.setItem("kfam-sound", JSON.stringify(prefs)); } catch (e) {} };
export const soundPrefs = prefs;

function ensure() {
  if (ctx) { if (ctx.state === "suspended") ctx.resume(); return ctx; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.gain.value = prefs.sfx ? 0.5 : 0; sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = prefs.music ? 0.22 : 0; musicBus.connect(master);
  return ctx;
}
// unlock on the first touch or click anywhere
for (const ev of ["pointerdown", "touchend", "keydown"]) addEventListener(ev, () => { ensure(); if (wantMusic && !playing) startLoop(); }, { capture: true, passive: true });

export function setSfx(on) { prefs.sfx = on; savePrefs(); if (sfxBus) sfxBus.gain.value = on ? 0.5 : 0; }
export function setMusic(on) { prefs.music = on; savePrefs(); if (musicBus) musicBus.gain.setTargetAtTime(on ? 0.22 : 0, ctx.currentTime, 0.3); }

// ---- building blocks ----
function tone(freq, t, dur, { type = "sine", vol = 0.3, bus = sfxBus, attack = 0.01, glide = 0, detune = 0 } = {}) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); o.detune.value = detune;
  if (glide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * glide), t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.05);
}
function noise(t, dur, { vol = 0.2, freq = 6000, q = 1, bus = sfxBus } = {}) {
  if (!ctx) return;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur)), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource(); src.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  src.connect(f); f.connect(g); g.connect(bus); src.start(t);
}
const N = n => 440 * Math.pow(2, (n - 69) / 12);   // MIDI note -> Hz

// ---- effects ----
const SFX = {
  tap:     t => tone(880, t, 0.06, { type: "triangle", vol: 0.12, glide: 1.4 }),
  open:    t => { tone(520, t, 0.12, { type: "sine", vol: 0.16, glide: 1.6 }); tone(780, t + 0.04, 0.12, { vol: 0.1, glide: 1.5 }); },
  pick:    t => { tone(660, t, 0.08, { type: "triangle", vol: 0.16 }); tone(990, t + 0.05, 0.12, { type: "triangle", vol: 0.12 }); },
  close:   t => tone(600, t, 0.08, { type: "sine", vol: 0.08, glide: 0.6 }),
  toast:   t => { tone(N(84), t, 0.35, { vol: 0.1 }); tone(N(91), t + 0.08, 0.45, { vol: 0.08 }); },
  level:   t => [72, 76, 79, 84].forEach((n, i) => tone(N(n), t + i * 0.08, 0.35, { type: "triangle", vol: 0.16 })),
  goal:    t => { [67, 72, 76, 79, 84, 88].forEach((n, i) => tone(N(n), t + i * 0.07, 0.5, { type: "triangle", vol: 0.15 })); noise(t + 0.4, 0.6, { vol: 0.05, freq: 9000 }); },
  cash:    t => { tone(N(88), t, 0.25, { type: "square", vol: 0.05 }); tone(N(93), t + 0.09, 0.4, { type: "square", vol: 0.05 }); noise(t, 0.12, { vol: 0.08, freq: 5000 }); },
  door:    t => { tone(N(76), t, 0.7, { vol: 0.2 }); tone(N(72), t + 0.35, 0.9, { vol: 0.2 }); },
  buy:     t => { noise(t, 0.08, { vol: 0.12, freq: 1500, q: 2 }); tone(220, t, 0.15, { type: "triangle", vol: 0.15, glide: 0.7 }); },
  sell:    t => { tone(N(79), t, 0.15, { type: "triangle", vol: 0.12 }); tone(N(74), t + 0.08, 0.2, { type: "triangle", vol: 0.12 }); },
  build:   t => { tone(300, t, 0.2, { type: "sine", vol: 0.15, glide: 1.8 }); },
  live:    t => { tone(500, t, 0.2, { type: "sine", vol: 0.12, glide: 0.6 }); },
  present: t => { noise(t, 0.35, { vol: 0.12, freq: 3000, q: 0.7 }); [79, 83, 86, 91].forEach((n, i) => tone(N(n), t + 0.25 + i * 0.06, 0.6, { vol: 0.1 })); },
  party:   t => { [60, 64, 67, 72].forEach((n, i) => tone(N(n), t + i * 0.05, 0.5, { type: "sawtooth", vol: 0.04 })); noise(t, 0.3, { vol: 0.06, freq: 8000 }); },
};
let lastSfx = {};
export function sfx(name) {
  if (!prefs.sfx || !ensure() || !SFX[name]) return;
  const now = ctx.currentTime;
  if (lastSfx[name] && now - lastSfx[name] < 0.06) return;
  lastSfx[name] = now; SFX[name](now + 0.01);
}

// ---- babble voice: short made-up syllables, each person with their own pitch ----
let voiceFree = 0;
export function babble(seed = 1, { syllables = 0, mood = "happy" } = {}) {
  if (!prefs.sfx || !ensure()) return;
  const now = ctx.currentTime; if (now < voiceFree) return;   // one voice at a time keeps it from getting noisy
  const base = 170 + (seed % 9) * 28, n = syllables || 3 + Math.floor(Math.random() * 4);
  let t = now + 0.02;
  for (let i = 0; i < n; i++) {
    const d = 0.07 + Math.random() * 0.07, f = base * (1 + (Math.random() - 0.4) * 0.35) * (mood === "sad" ? 0.85 : 1);
    const o = ctx.createOscillator(), g = ctx.createGain(), bp = ctx.createBiquadFilter();
    o.type = "sawtooth"; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * (i === n - 1 ? (mood === "happy" ? 1.25 : 0.8) : 0.95 + Math.random() * 0.1), t + d);
    bp.type = "bandpass"; bp.Q.value = 3; bp.frequency.setValueAtTime(600 + Math.random() * 1400, t);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16, t + 0.015); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    o.connect(bp); bp.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + d + 0.02);
    t += d + 0.025;
  }
  voiceFree = t + 0.15;
}

// ---- generative soundtrack ----
// Warm seventh chords, a soft pad and a plucked melody that wanders over them. "build" is slower and dreamier,
// December adds sleigh-bell shakes.
const PROGS = {
  live:  [[60, 64, 67, 71], [57, 60, 64, 67], [62, 65, 69, 72], [55, 59, 62, 65]],
  build: [[65, 69, 72, 76], [64, 67, 71, 74], [62, 65, 69, 72], [60, 64, 67, 71]],
};
let wantMusic = false, playing = false, mode = "live", timer = null, nextBar = 0, bar = 0, festive = false;
export function music(m, { holiday = false } = {}) { mode = m; festive = holiday; wantMusic = true; if (ctx && !playing) startLoop(); }
export function stopMusic() { wantMusic = false; playing = false; clearInterval(timer); timer = null; }
function startLoop() {
  if (!ctx || playing) return;
  playing = true; nextBar = ctx.currentTime + 0.2; bar = 0;
  clearInterval(timer); timer = setInterval(schedule, 200);
}
function schedule() {
  if (!playing || !ctx) return;
  while (nextBar < ctx.currentTime + 1.2) { playBar(nextBar); nextBar += barLen(); bar++; }
}
const barLen = () => mode === "build" ? 3.6 : 2.6;
function playBar(t) {
  const chord = PROGS[mode][bar % 4], L = barLen(), beat = L / 4;
  // pad
  for (const n of chord) for (const det of [-6, 6]) tone(N(n - 12), t, L * 1.05, { type: "triangle", vol: 0.035, bus: musicBus, attack: 0.5, detune: det });
  // bass
  tone(N(chord[0] - 24), t, beat * 1.8, { type: "sine", vol: 0.14, bus: musicBus, attack: 0.02 });
  if (mode === "live") tone(N(chord[0] - 24 + 7), t + beat * 2, beat * 1.5, { type: "sine", vol: 0.1, bus: musicBus, attack: 0.02 });
  // plucked melody from the chord plus a passing note
  const scale = [...chord, chord[0] + 12, chord[1] + 12, chord[0] + 2 + 12];
  const steps = mode === "build" ? 4 : 8;
  for (let i = 0; i < steps; i++) {
    if (Math.random() < (mode === "build" ? 0.35 : 0.3)) continue;
    const n = scale[Math.floor(Math.random() * scale.length)] + 12;
    tone(N(n), t + i * (L / steps) + (i % 2 ? 0.03 : 0), 0.5, { type: "triangle", vol: 0.07, bus: musicBus, attack: 0.005 });
  }
  // soft brush on the off-beats, sleigh bells in December
  if (mode === "live") for (let i = 0; i < 4; i++) noise(t + i * beat + beat / 2, 0.06, { vol: 0.025, freq: 7000, bus: musicBus });
  if (festive) for (let i = 0; i < 8; i++) noise(t + i * beat / 2, 0.09, { vol: 0.03, freq: 9500, q: 3, bus: musicBus });
}
