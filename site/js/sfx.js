/* Sound service: plays files from sounds/ when present,
   falls back to a tiny WebAudio synth when they're missing. */

let ctx = null;
const files = {};

for (const name of ["tap", "win"]) {
  fetch(`sounds/${name}.ogg`, { method: "HEAD" })
    .then(r => { if (r.ok) files[name] = new Audio(`sounds/${name}.ogg`); })
    .catch(() => {});
}

const ac = () => (ctx ||= new (window.AudioContext || window.webkitAudioContext)());

function blip(freq, dur, type = "sine", gain = 0.12, when = 0) {
  const a = ac();
  const t0 = a.currentTime + when;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(a.destination);
  o.start(t0);
  o.stop(t0 + dur);
}

function noiseTick(gain = 0.08) {
  const a = ac();
  const len = a.sampleRate * 0.04;
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = 900 + Math.random() * 300;
  const g = a.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(a.destination);
  src.start();
}

const play = (name, fallback) => {
  if (files[name]) {
    const el = files[name].cloneNode();
    el.volume = 0.5;
    el.play().catch(() => {});
  } else {
    try { fallback(); } catch { /* audio not allowed yet */ }
  }
};

// soft splash for steps taken in water
function splashTick() {
  const a = ac();
  const len = a.sampleRate * 0.09;
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const src = a.createBufferSource();
  src.buffer = buf;
  const lp = a.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 700 + Math.random() * 250;
  const g = a.createGain();
  g.gain.value = 0.13;
  src.connect(lp).connect(g).connect(a.destination);
  src.start();
  // tiny bright droplet sprinkle on top
  const src2 = a.createBufferSource();
  src2.buffer = buf;
  const bp = a.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 2600;
  const g2 = a.createGain();
  g2.gain.value = 0.03;
  src2.connect(bp).connect(g2).connect(a.destination);
  src2.start();
}

// looping ambience: flowing water + wandering wind (started on first tap)
let ambientOn = false;
function startAmbient() {
  if (ambientOn) return;
  ambientOn = true;
  const a = ac();
  const len = a.sampleRate * 2;
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    // brown-ish noise: smoother, more like moving water/air than white noise
    last = (last + (Math.random() * 2 - 1) * 0.18) * 0.985;
    d[i] = last;
  }
  const src = a.createBufferSource();
  src.buffer = buf;
  src.loop = true;

  const river = a.createBiquadFilter();
  river.type = "lowpass";
  river.frequency.value = 520;
  const riverGain = a.createGain();
  riverGain.gain.value = 0.055;
  src.connect(river).connect(riverGain).connect(a.destination);

  const wind = a.createBiquadFilter();
  wind.type = "bandpass";
  wind.frequency.value = 850;
  wind.Q.value = 0.6;
  const windGain = a.createGain();
  windGain.gain.value = 0.03;
  src.connect(wind).connect(windGain).connect(a.destination);

  // slow gusting: LFOs breathe the wind level and pitch
  const lfo = a.createOscillator();
  lfo.frequency.value = 0.11;
  const lfoAmp = a.createGain();
  lfoAmp.gain.value = 0.02;
  lfo.connect(lfoAmp).connect(windGain.gain);
  lfo.start();
  const lfo2 = a.createOscillator();
  lfo2.frequency.value = 0.07;
  const lfo2Amp = a.createGain();
  lfo2Amp.gain.value = 220;
  lfo2.connect(lfo2Amp).connect(wind.frequency);
  lfo2.start();

  src.start();
}

export const sfx = {
  ambient: () => { try { startAmbient(); } catch { /* audio not allowed yet */ } },
  tap:  () => play("tap",  () => blip(720, 0.09, "sine", 0.1)),
  // the original synthesized tick — the walking sound this game shipped with
  step: (inWater) => {
    try { inWater ? splashTick() : noiseTick(); } catch { /* audio not allowed yet */ }
  },
  win:  () => play("win",  () => {
    blip(523, 0.25, "sine", 0.12, 0);
    blip(659, 0.25, "sine", 0.12, 0.12);
    blip(784, 0.4, "sine", 0.14, 0.24);
  }),
};
