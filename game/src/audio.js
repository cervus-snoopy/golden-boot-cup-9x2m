// Golden Boot Cup — synthesized sound effects (WebAudio, no audio files).
// Everything is generated with oscillators and filtered noise at run time.

let ctx = null;
let muted = false;
let cheerGain = null;

export function ensureAudio() {
  if (!ctx) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
    } catch (e) { ctx = null; }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

export function setMuted(m) { muted = m; if (cheerGain) cheerGain.gain.value = m ? 0 : 0.05; }
export function isMuted() { return muted; }

function env(gainNode, t0, peak, decay) {
  gainNode.gain.setValueAtTime(0.0001, t0);
  gainNode.gain.exponentialRampToValueAtTime(peak, t0 + 0.012);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
}

function tone(freq0, freq1, dur, type, peak) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq0, t0);
  if (freq1 !== freq0) osc.frequency.exponentialRampToValueAtTime(Math.max(1, freq1), t0 + dur);
  env(g, t0, peak, dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.05);
}

function noiseBurst(dur, filterFreq, peak, type = 'bandpass') {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = type; f.frequency.value = filterFreq; f.Q.value = 0.8;
  const g = ctx.createGain();
  env(g, t0, peak, dur);
  src.connect(f).connect(g).connect(ctx.destination);
  src.start(t0);
}

export const sfx = {
  click() { tone(660, 520, 0.07, 'triangle', 0.12); },
  kick(power = 0.5) {
    noiseBurst(0.09, 300 + power * 500, 0.25 + power * 0.3, 'lowpass');
    tone(160, 60, 0.12, 'sine', 0.3);
  },
  pass() { noiseBurst(0.06, 700, 0.14, 'bandpass'); tone(300, 220, 0.06, 'sine', 0.1); },
  whistle(long = false) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime;
    [0, long ? 0.45 : 0.18].forEach((off) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square'; osc.frequency.value = 2350;
      const g2 = ctx.createGain(); g2.gain.value = 0.5;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 28;
      const lg = ctx.createGain(); lg.gain.value = 0.25;
      lfo.connect(lg).connect(g2.gain);
      env(g, t0 + off, 0.1, long ? 0.4 : 0.16);
      osc.connect(g2).connect(g).connect(ctx.destination);
      osc.start(t0 + off); osc.stop(t0 + off + 0.5);
      lfo.start(t0 + off); lfo.stop(t0 + off + 0.5);
    });
  },
  goalCheer() {
    if (!ctx || muted) return;
    noiseBurst(1.6, 900, 0.35, 'bandpass');
    tone(523, 523, 0.5, 'triangle', 0.08);
    tone(659, 659, 0.5, 'triangle', 0.08);
    tone(784, 784, 0.7, 'triangle', 0.1);
  },
  save() { tone(220, 140, 0.18, 'sawtooth', 0.12); noiseBurst(0.15, 500, 0.2, 'lowpass'); },
  post() { tone(1240, 900, 0.22, 'triangle', 0.2); tone(620, 620, 0.15, 'sine', 0.12); },
  bounce() { tone(140, 90, 0.05, 'sine', 0.1); },
};

// Low crowd bed that swells after goals; call startCrowd once per match.
export function startCrowd() {
  if (!ctx || cheerGain) return;
  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf; src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass'; f.frequency.value = 500; f.Q.value = 0.4;
  cheerGain = ctx.createGain();
  cheerGain.gain.value = muted ? 0 : 0.05;
  src.connect(f).connect(cheerGain).connect(ctx.destination);
  src.start();
}

export function swellCrowd() {
  if (!ctx || !cheerGain) return;
  const t0 = ctx.currentTime;
  cheerGain.gain.cancelScheduledValues(t0);
  cheerGain.gain.setValueAtTime(cheerGain.gain.value, t0);
  cheerGain.gain.linearRampToValueAtTime(muted ? 0 : 0.22, t0 + 0.25);
  cheerGain.gain.linearRampToValueAtTime(muted ? 0 : 0.05, t0 + 2.2);
}
