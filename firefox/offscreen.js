let audioCtx = null;
let loopSource = null;
let loopFilter = null;
let loopGain = null;

function getAudioContext() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!audioCtx) {
    audioCtx = new AudioCtx();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume();
  }
  return audioCtx;
}

function createBrownNoiseBuffer(ctx, seconds = 3) {
  const length = ctx.sampleRate * seconds;
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let lastOut = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    lastOut = (lastOut + 0.02 * white) / 1.02;
    data[i] = Math.max(-1, Math.min(1, lastOut * 3.2));
  }
  return buffer;
}

function startAmbientBrownNoise(volume = 0.5) {
  const ctx = getAudioContext();
  if (!ctx || loopSource) return;

  const source = ctx.createBufferSource();
  source.buffer = createBrownNoiseBuffer(ctx, 3);
  source.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(420, ctx.currentTime);

  const gain = ctx.createGain();
  const targetGain = Math.max(0, Math.min(1, volume)) * 0.35;
  gain.gain.setValueAtTime(0.0001, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(Math.max(0.0001, targetGain), ctx.currentTime + 0.25);

  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  source.start();
  loopSource = source;
  loopFilter = filter;
  loopGain = gain;
}

function setAmbientVolume(volume = 0.5) {
  if (!audioCtx || !loopGain) return;
  const targetGain = Math.max(0, Math.min(1, volume)) * 0.35;
  loopGain.gain.setTargetAtTime(Math.max(0.0001, targetGain), audioCtx.currentTime, 0.05);
}

function stopAmbientBrownNoise() {
  if (!loopSource || !audioCtx || !loopGain) return;
  const now = audioCtx.currentTime;
  loopGain.gain.setValueAtTime(Math.max(0.0001, loopGain.gain.value), now);
  loopGain.gain.linearRampToValueAtTime(0.0001, now + 0.2);

  const oldSource = loopSource;
  const oldFilter = loopFilter;
  const oldGain = loopGain;
  loopSource = null;
  loopFilter = null;
  loopGain = null;

  setTimeout(() => {
    try {
      oldSource.stop();
      oldSource.disconnect();
      oldFilter?.disconnect();
      oldGain.disconnect();
    } catch {}
  }, 220);
}

function playCheerfulBrownNoise(volume = 0.5) {
  const ctx = getAudioContext();
  if (!ctx) return;

  const durationSec = 1.1;
  const buffer = createBrownNoiseBuffer(ctx, durationSec);
  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.setValueAtTime(1.4, ctx.currentTime);
  filter.frequency.setValueAtTime(320, ctx.currentTime);
  filter.frequency.exponentialRampToValueAtTime(980, ctx.currentTime + 0.55);
  filter.frequency.exponentialRampToValueAtTime(640, ctx.currentTime + durationSec);

  const peakGain = Math.max(0, Math.min(1, volume)) * 0.45;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(Math.max(0.0001, peakGain), ctx.currentTime + 0.12);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + durationSec);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  src.start();
  src.stop(ctx.currentTime + durationSec);
  src.onended = () => {
    try {
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    } catch {}
  };
}

chrome.runtime.onMessage.addListener((msg) => {
  if (!msg || !msg.type) return;
  if (msg.type === "PLAY_CHEERFUL_BROWN_NOISE") {
    playCheerfulBrownNoise(msg.volume ?? 0.5);
  } else if (msg.type === "START_BROWN_NOISE") {
    startAmbientBrownNoise(msg.volume ?? 0.5);
  } else if (msg.type === "SET_BROWN_NOISE_VOLUME") {
    setAmbientVolume(msg.volume ?? 0.5);
  } else if (msg.type === "STOP_BROWN_NOISE") {
    stopAmbientBrownNoise();
  }
});