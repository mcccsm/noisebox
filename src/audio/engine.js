import { getState, setState } from '../state.js';

// ─── WORKLET CODE ──────────────────────────────────────────────
const NOISE_WORKLET = `
class NoiseProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.type = (options.processorOptions && options.processorOptions.type) || 'white';
    this.lastSample = 0;
    this.lastWhite = 0;
    this.lastBlue = 0;
    // Pink noise state (Paul Kellet)
    this.b0 = this.b1 = this.b2 = this.b3 = this.b4 = this.b5 = this.b6 = 0;
    // Box-Muller
    this.hasSpare = false;
    this.spare = 0;
  }

  gaussian() {
    if (this.hasSpare) { this.hasSpare = false; return this.spare; }
    let u, v, s;
    do { u = Math.random() * 2 - 1; v = Math.random() * 2 - 1; s = u * u + v * v; }
    while (s >= 1 || s === 0);
    const mul = Math.sqrt(-2 * Math.log(s) / s);
    this.spare = v * mul;
    this.hasSpare = true;
    return u * mul;
  }

  white() { return this.gaussian() * 0.5; }

  pink() {
    const w = this.gaussian() * 0.5;
    this.b0 = 0.99886 * this.b0 + w * 0.0555179;
    this.b1 = 0.99332 * this.b1 + w * 0.0750759;
    this.b2 = 0.96900 * this.b2 + w * 0.1538520;
    this.b3 = 0.86650 * this.b3 + w * 0.3104856;
    this.b4 = 0.55000 * this.b4 + w * 0.5329522;
    this.b5 = -0.7616 * this.b5 - w * 0.0168980;
    const pink = (this.b0 + this.b1 + this.b2 + this.b3 + this.b4 + this.b5 + this.b6 + w * 0.5362) * 0.11;
    this.b6 = w * 0.115926;
    return pink;
  }

  brown() {
    this.lastSample += this.gaussian() * 0.005;
    this.lastSample *= 0.99998;
    return this.lastSample;
  }

  blue() {
    const w = this.gaussian();
    const b = w - this.lastWhite;
    this.lastWhite = w;
    return b * 0.35;
  }

  violet() {
    const w = this.gaussian();
    const b = w - this.lastWhite;
    this.lastWhite = w;
    const v = b - this.lastBlue;
    this.lastBlue = b;
    return v * 0.2;
  }

  grey() {
    // Approximate grey noise: pink with boosted mids
    return this.pink() * 1.2;
  }

  process(inputs, outputs) {
    const output = outputs[0][0];
    if (!output) return true;
    const fn = this[this.type];
    if (!fn) return true;
    for (let i = 0; i < output.length; i++) {
      output[i] = fn.call(this);
    }
    return true;
  }
}
registerProcessor('noise-gen', NoiseProcessor);
`;

const BITCRUSHER_WORKLET = `
class BitcrusherProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'bits', defaultValue: 8, minValue: 1, maxValue: 16 },
      { name: 'reduction', defaultValue: 1, minValue: 1, maxValue: 50 }
    ];
  }

  constructor() {
    super();
    this.lastSample = 0;
    this.counter = 0;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || !input[0]) return true;

    const bits = parameters.bits.length > 1 ? parameters.bits : null;
    const reduction = parameters.reduction.length > 1 ? parameters.reduction : null;

    for (let ch = 0; ch < output.length; ch++) {
      const inp = input[ch] || input[0];
      const out = output[ch];
      for (let i = 0; i < out.length; i++) {
        const b = bits ? bits[i] : parameters.bits[0];
        const r = Math.floor(reduction ? reduction[i] : parameters.reduction[0]);
        if (this.counter % Math.max(1, r) === 0) {
          const step = Math.pow(0.5, b);
          this.lastSample = step * Math.floor(inp[i] / step + 0.5);
        }
        out[i] = this.lastSample;
        this.counter++;
      }
    }
    return true;
  }
}
registerProcessor('bitcrusher', BitcrusherProcessor);
`;

// ─── RAMP HELPERS ──────────────────────────────────────────────
const RAMP = 0.05;

function rampTo(param, value, ctx) {
  if (!isFinite(value)) return;
  param.cancelScheduledValues(ctx.currentTime);
  param.setValueAtTime(param.value, ctx.currentTime);
  param.linearRampToValueAtTime(value, ctx.currentTime + RAMP);
}

function expRampTo(param, value, ctx) {
  if (!isFinite(value) || value <= 0) return;
  const v = Math.max(0.001, value);
  param.cancelScheduledValues(ctx.currentTime);
  param.setValueAtTime(Math.max(0.001, param.value), ctx.currentTime);
  param.exponentialRampToValueAtTime(v, ctx.currentTime + RAMP);
}

// ─── IMPULSE RESPONSE GENERATOR ────────────────────────────────
function generateIR(ctx, decay = 3, dampening = 3000) {
  const sr = ctx.sampleRate;
  const length = Math.floor(sr * Math.min(decay, 12));
  const buffer = ctx.createBuffer(2, length, sr);
  // Pre-filter: exponential decay with frequency-dependent dampening
  const dampFactor = 1 - (dampening / 20000);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lpState = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const envelope = Math.pow(1 - t, 1 + decay * 0.3);
      const noise = (Math.random() * 2 - 1) * envelope;
      // Simple one-pole low-pass for dampening
      lpState += (noise - lpState) * (0.1 + dampFactor * 0.9);
      data[i] = lpState;
    }
  }
  return buffer;
}

// ─── DISTORTION CURVES ────────────────────────────────────────
function makeDistortionCurve(amount, type = 'soft') {
  const n = 8192;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    switch (type) {
      case 'soft':
        curve[i] = Math.tanh(x * (1 + amount * 10));
        break;
      case 'hard':
        curve[i] = Math.max(-1, Math.min(1, x * (1 + amount * 20)));
        break;
      case 'tube': {
        const k = amount * 50 + 1;
        curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
        break;
      }
      case 'foldback': {
        let v = x * (1 + amount * 5);
        while (Math.abs(v) > 1) v = Math.abs(Math.abs(v) - 2) - 1;
        curve[i] = v;
        break;
      }
      default:
        curve[i] = Math.tanh(x * (1 + amount * 10));
    }
  }
  return curve;
}

// ─── AUDIO ENGINE CLASS ────────────────────────────────────────
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.analyser = null;
    this.freqData = null;
    this.timeData = null;

    // Nodes keyed by source/effect id
    this.sourceNodes = new Map();
    this.effectNodes = new Map();

    this._workletReady = false;
    this._lfoTime = 0;
    this._rebuildGen = 0; // guards async mic setup against stale callbacks
  }

  async init() {
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();

    // Register worklets
    const noiseBlob = new Blob([NOISE_WORKLET], { type: 'application/javascript' });
    const crusherBlob = new Blob([BITCRUSHER_WORKLET], { type: 'application/javascript' });
    const noiseUrl = URL.createObjectURL(noiseBlob);
    const crusherUrl = URL.createObjectURL(crusherBlob);
    await Promise.all([
      this.ctx.audioWorklet.addModule(noiseUrl),
      this.ctx.audioWorklet.addModule(crusherUrl),
    ]);
    URL.revokeObjectURL(noiseUrl);
    URL.revokeObjectURL(crusherUrl);

    // Master output chain
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = getState().masterVolume;

    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 16384;
    this.analyser.smoothingTimeConstant = 0.7;
    this.analyser.minDecibels = -100;
    this.analyser.maxDecibels = -10;
    this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
    this.timeData = new Uint8Array(this.analyser.fftSize);

    this.masterGain.connect(this.analyser);      // for visual analysis (dead-end)
    this.masterGain.connect(this.ctx.destination); // for audio output

    this._workletReady = true;
    this.rebuild();
  }

  get ready() { return this._workletReady; }

  // ─── FULL REBUILD ──────────────────────────────────────────
  rebuild() {
    if (!this._workletReady) return;
    this._rebuildGen++;
    const state = getState();

    // Tear down old nodes
    this.sourceNodes.forEach(n => this._destroySourceNode(n));
    this.sourceNodes.clear();
    this.effectNodes.forEach(n => this._destroyEffectNode(n));
    this.effectNodes.clear();

    // Create sources
    for (const src of state.sources) {
      this._createSource(src);
    }

    // Create effects
    for (const fx of state.effects) {
      this._createEffect(fx);
    }

    // Wire: sources → effect chain → master
    this._reconnect();
  }

  _reconnect() {
    const state = getState();

    // Determine chain input point
    // sources → first effect → ... → last effect → masterGain
    const effectChain = state.effects.filter(fx => fx.enabled).map(fx => this.effectNodes.get(fx.id)).filter(Boolean);

    // Disconnect all source outputs
    this.sourceNodes.forEach(n => {
      try { n.panner.disconnect(); } catch(e) {}
    });

    // Disconnect ALL effect outputs (including disabled ones from previous wiring)
    this.effectNodes.forEach(n => {
      try { n.output.disconnect(); } catch(e) {}
    });

    const chainInput = effectChain.length > 0 ? effectChain[0].input : this.masterGain;

    // Connect sources to chain input
    const hasSolo = state.sources.some(s => s.solo);
    for (const src of state.sources) {
      const n = this.sourceNodes.get(src.id);
      if (!n) continue;
      const audible = src.mute ? false : (hasSolo ? src.solo : true);
      n.gain.gain.value = audible ? src.volume : 0;
      if (n.micAnalyserGain) n.micAnalyserGain.gain.value = audible ? 1 : 0;
      n.panner.pan.value = src.pan;
      n.panner.connect(chainInput);
    }

    // Chain effects
    for (let i = 0; i < effectChain.length; i++) {
      const next = i < effectChain.length - 1 ? effectChain[i + 1].input : this.masterGain;
      effectChain[i].output.connect(next);
    }
  }

  // ─── SOURCE CREATION ───────────────────────────────────────
  _createSource(src) {
    const ctx = this.ctx;
    const gain = ctx.createGain();
    gain.gain.value = src.volume;
    const panner = ctx.createStereoPanner();
    panner.pan.value = src.pan;

    let node;
    const noiseTypes = ['white', 'pink', 'brown', 'blue', 'violet', 'grey'];
    const oscTypes = ['sine', 'square', 'sawtooth', 'triangle'];

    if (noiseTypes.includes(src.type)) {
      node = new AudioWorkletNode(ctx, 'noise-gen', { processorOptions: { type: src.type } });
      // DC blocker
      const dc = ctx.createBiquadFilter();
      dc.type = 'highpass';
      dc.frequency.value = 20;
      dc.Q.value = 0.707;
      node.connect(dc);
      dc.connect(gain);
      gain.connect(panner);
      this.sourceNodes.set(src.id, { type: 'noise', node, dc, gain, panner });

    } else if (oscTypes.includes(src.type)) {
      node = ctx.createOscillator();
      node.type = src.type;
      node.frequency.value = src.params.frequency || 220;
      node.detune.value = src.params.detune || 0;
      node.connect(gain);
      gain.connect(panner);
      node.start();
      this.sourceNodes.set(src.id, { type: 'osc', node, gain, panner });

    } else if (src.type === 'binaural') {
      const baseFreq = src.params.baseFrequency || 200;
      const beatFreq = src.params.beatFrequency || 10;
      const oscL = ctx.createOscillator();
      const oscR = ctx.createOscillator();
      oscL.frequency.value = baseFreq - beatFreq / 2;
      oscR.frequency.value = baseFreq + beatFreq / 2;
      const mergerNode = ctx.createChannelMerger(2);
      oscL.connect(mergerNode, 0, 0);
      oscR.connect(mergerNode, 0, 1);
      mergerNode.connect(gain);
      gain.connect(panner);
      oscL.start();
      oscR.start();
      this.sourceNodes.set(src.id, { type: 'binaural', oscL, oscR, merger: mergerNode, gain, panner });

    } else if (src.type === 'mic') {
      // Mic input — request permission and connect
      const gen = this._rebuildGen;
      gain.connect(panner);
      // Dedicated gain for analyser path — controlled by mute/solo, independent of volume
      const micAnalyserGain = ctx.createGain();
      micAnalyserGain.gain.value = 1;
      if (this.analyser) micAnalyserGain.connect(this.analyser);
      this.sourceNodes.set(src.id, { type: 'mic-pending', gain, panner, micAnalyserGain });
      navigator.mediaDevices.getUserMedia({ audio: true }).then(stream => {
        // Guard: if rebuild happened since we started, this callback is stale
        if (this._rebuildGen !== gen) {
          stream.getTracks().forEach(t => t.stop());
          return;
        }
        const micNode = ctx.createMediaStreamSource(stream);
        // Monitor path (volume-controlled): micNode → gain → panner → chain → speakers
        micNode.connect(gain);
        // Analyser path (mute-controlled, no speakers): micNode → micAnalyserGain → analyser
        micNode.connect(micAnalyserGain);
        this.sourceNodes.set(src.id, { type: 'mic', node: micNode, stream, gain, panner, micAnalyserGain });
        this._reconnect();
      }).catch((err) => {
        console.warn('Mic access denied:', err);
        // Show visible feedback
        const msg = document.createElement('div');
        msg.textContent = 'MIC ACCESS DENIED';
        msg.style.cssText = 'position:fixed;top:60px;left:50%;transform:translateX(-50%);color:#f88;font-family:monospace;font-size:13px;background:rgba(255,50,50,0.1);border:1px solid rgba(255,50,50,0.3);padding:8px 16px;border-radius:4px;z-index:100;pointer-events:none';
        document.body.appendChild(msg);
        setTimeout(() => msg.remove(), 3000);
      });
    }
  }

  _destroySourceNode(n) {
    try {
      if (n.stream) n.stream.getTracks().forEach(t => t.stop());
      if (n.node) { n.node.disconnect(); if (n.node.stop) n.node.stop(); }
      if (n.dc) n.dc.disconnect();
      if (n.oscL) { n.oscL.disconnect(); n.oscL.stop(); }
      if (n.oscR) { n.oscR.disconnect(); n.oscR.stop(); }
      if (n.merger) n.merger.disconnect();
      if (n.gain) n.gain.disconnect();
      if (n.panner) n.panner.disconnect();
      if (n.micAnalyserGain) n.micAnalyserGain.disconnect();
    } catch(e) {}
  }

  // ─── EFFECT CREATION ───────────────────────────────────────
  _createEffect(fx) {
    const ctx = this.ctx;
    const input = ctx.createGain();
    const output = ctx.createGain();
    const dryGain = ctx.createGain();
    const wetGain = ctx.createGain();
    let nodes = [];

    const wet = fx.params.wet != null ? fx.params.wet : 1;
    dryGain.gain.value = 1 - wet;
    wetGain.gain.value = wet;

    switch (fx.type) {
      case 'eq': {
        const bands = (fx.params.bands || []).map(b => {
          const f = ctx.createBiquadFilter();
          f.type = b.type || 'peaking';
          f.frequency.value = b.frequency || 1000;
          f.Q.value = b.Q || 1;
          f.gain.value = b.gain || 0;
          return f;
        });
        // EQ is always 100% wet
        dryGain.gain.value = 0;
        wetGain.gain.value = 1;
        if (bands.length > 0) {
          input.connect(bands[0]);
          for (let i = 1; i < bands.length; i++) bands[i - 1].connect(bands[i]);
          bands[bands.length - 1].connect(wetGain);
        } else {
          input.connect(wetGain);
        }
        input.connect(dryGain);
        dryGain.connect(output);
        wetGain.connect(output);
        nodes = bands;
        this.effectNodes.set(fx.id, { type: 'eq', input, output, dryGain, wetGain, bands, nodes });
        return;
      }

      case 'reverb': {
        const convolver = ctx.createConvolver();
        convolver.buffer = generateIR(ctx, fx.params.decay || 3, fx.params.dampening || 3000);
        input.connect(dryGain);
        input.connect(convolver);
        convolver.connect(wetGain);
        dryGain.connect(output);
        wetGain.connect(output);
        nodes = [convolver];
        this.effectNodes.set(fx.id, { type: 'reverb', input, output, dryGain, wetGain, convolver, nodes });
        return;
      }

      case 'delay': {
        const delay = ctx.createDelay(5);
        delay.delayTime.value = fx.params.time || 0.3;
        const feedback = ctx.createGain();
        feedback.gain.value = fx.params.feedback || 0.3;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = fx.params.filterFreq || 5000;

        input.connect(dryGain);
        input.connect(delay);
        delay.connect(filter);
        filter.connect(feedback);
        feedback.connect(delay);
        filter.connect(wetGain);
        dryGain.connect(output);
        wetGain.connect(output);
        nodes = [delay, feedback, filter];
        this.effectNodes.set(fx.id, { type: 'delay', input, output, dryGain, wetGain, delay, feedback, filter, nodes });
        return;
      }

      case 'compressor': {
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = fx.params.threshold ?? -24;
        comp.ratio.value = fx.params.ratio ?? 4;
        comp.attack.value = fx.params.attack ?? 0.003;
        comp.release.value = fx.params.release ?? 0.25;
        comp.knee.value = fx.params.knee ?? 6;
        // Compressor usually 100% wet
        dryGain.gain.value = 0;
        wetGain.gain.value = 1;
        input.connect(dryGain);
        input.connect(comp);
        comp.connect(wetGain);
        dryGain.connect(output);
        wetGain.connect(output);
        nodes = [comp];
        this.effectNodes.set(fx.id, { type: 'compressor', input, output, dryGain, wetGain, comp, nodes });
        return;
      }

      case 'distortion': {
        const shaper = ctx.createWaveShaper();
        shaper.curve = makeDistortionCurve(fx.params.amount || 0.5, fx.params.curve || 'soft');
        shaper.oversample = '4x';
        input.connect(dryGain);
        input.connect(shaper);
        shaper.connect(wetGain);
        dryGain.connect(output);
        wetGain.connect(output);
        nodes = [shaper];
        this.effectNodes.set(fx.id, { type: 'distortion', input, output, dryGain, wetGain, shaper, nodes });
        return;
      }

      case 'chorus': {
        const delayL = ctx.createDelay(0.1);
        const delayR = ctx.createDelay(0.1);
        delayL.delayTime.value = fx.params.delayTime || 0.015;
        delayR.delayTime.value = (fx.params.delayTime || 0.015) * 1.1;
        // LFO for chorus modulation is handled in update loop
        input.connect(dryGain);
        input.connect(delayL);
        input.connect(delayR);
        delayL.connect(wetGain);
        delayR.connect(wetGain);
        dryGain.connect(output);
        wetGain.connect(output);
        nodes = [delayL, delayR];
        this.effectNodes.set(fx.id, { type: 'chorus', input, output, dryGain, wetGain, delayL, delayR, nodes, phase: Math.random() * Math.PI * 2 });
        return;
      }

      case 'bitcrusher': {
        const crusher = new AudioWorkletNode(ctx, 'bitcrusher');
        crusher.parameters.get('bits').value = fx.params.bits || 8;
        crusher.parameters.get('reduction').value = fx.params.reduction || 1;
        input.connect(dryGain);
        input.connect(crusher);
        crusher.connect(wetGain);
        dryGain.connect(output);
        wetGain.connect(output);
        nodes = [crusher];
        this.effectNodes.set(fx.id, { type: 'bitcrusher', input, output, dryGain, wetGain, crusher, nodes });
        return;
      }

      default: {
        // Pass-through
        input.connect(output);
        this.effectNodes.set(fx.id, { type: 'passthrough', input, output, dryGain, wetGain, nodes: [] });
        return;
      }
    }
  }

  _destroyEffectNode(n) {
    try {
      n.input.disconnect();
      n.output.disconnect();
      n.dryGain.disconnect();
      n.wetGain.disconnect();
      (n.nodes || []).forEach(nd => { try { nd.disconnect(); } catch(e) {} });
      if (n.bands) n.bands.forEach(b => { try { b.disconnect(); } catch(e) {} });
      if (n.convolver) n.convolver.disconnect();
      if (n.crusher) n.crusher.disconnect();
    } catch(e) {}
  }

  // ─── UPDATE (called from render loop) ──────────────────────
  update(dt) {
    if (!this._workletReady || !this.ctx || this.ctx.state !== 'running' || !this.analyser) return;

    this._lfoTime += dt;
    const state = getState();

    // Update analyser data
    this.analyser.getByteFrequencyData(this.freqData);
    this.analyser.getByteTimeDomainData(this.timeData);

    // Update master volume
    rampTo(this.masterGain.gain, state.masterVolume, this.ctx);

    // Update LFOs → modulate EQ bands (default behavior when no explicit mod matrix)
    this._updateDefaultModulation(state);

    // Update chorus LFOs
    for (const fx of state.effects) {
      if (fx.type === 'chorus' && fx.enabled) {
        const n = this.effectNodes.get(fx.id);
        if (n) {
          const rate = fx.params.rate || 0.3;
          const depth = fx.params.depth || 0.005;
          const baseDelay = fx.params.delayTime || 0.015;
          const mod = Math.sin(this._lfoTime * rate * Math.PI * 2 + (n.phase || 0)) * depth;
          n.delayL.delayTime.value = Math.max(0.001, baseDelay + mod);
          n.delayR.delayTime.value = Math.max(0.001, baseDelay * 1.1 - mod);
        }
      }
    }
  }

  _updateDefaultModulation(state) {
    // Apply LFOs to EQ bands (the original brown noise behavior, generalized)
    if (state.lfos.length === 0) return;

    for (const fx of state.effects) {
      if (fx.type !== 'eq' || !fx.enabled) continue;
      const n = this.effectNodes.get(fx.id);
      if (!n || !n.bands) continue;

      for (let bi = 0; bi < n.bands.length; bi++) {
        const band = n.bands[bi];
        const baseBand = fx.params.bands[bi];
        if (!baseBand) continue;

        // Each band gets modulated by LFOs with different phases
        let freqMod = 0;
        let gainMod = 0;

        for (let li = 0; li < state.lfos.length; li++) {
          const lfo = state.lfos[li];
          const phase = (bi * 2.1 + li * 1.7); // deterministic phase offset
          const speed = lfo.rate * (0.6 + (bi / Math.max(1, n.bands.length)) * 0.8);
          const v = this._computeLFO(lfo.shape, this._lfoTime * speed + phase);
          freqMod += v * lfo.depth * 3000; // frequency modulation range
          gainMod += v * lfo.depth * 4; // gain modulation range
        }

        const targetFreq = Math.max(20, Math.min(20000, baseBand.frequency + freqMod));
        const targetGain = baseBand.gain + gainMod;

        expRampTo(band.frequency, targetFreq, this.ctx);
        rampTo(band.Q, baseBand.Q, this.ctx);
        rampTo(band.gain, targetGain, this.ctx);
      }
    }
  }

  _computeLFO(shape, phase) {
    const p = phase % (Math.PI * 2);
    const norm = p / (Math.PI * 2); // 0-1
    switch (shape) {
      case 'sine': return Math.sin(phase);
      case 'triangle': return 1 - 4 * Math.abs(norm - 0.5);
      case 'saw': return 2 * norm - 1;
      case 'square': return norm < 0.5 ? 1 : -1;
      case 'random':
      case 'sh': {
        // Sample & Hold: new random value every cycle
        const seed = Math.floor(phase / (Math.PI * 2));
        // Simple deterministic hash
        const h = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
        return (h - Math.floor(h)) * 2 - 1;
      }
      default: return Math.sin(phase);
    }
  }

  // ─── EQ BAND UPDATE (lightweight, no rebuild) ──────────────
  updateEQBand(effectId, bandIdx, params) {
    if (!this._workletReady) return;
    const n = this.effectNodes.get(effectId);
    if (!n || n.type !== 'eq' || !n.bands[bandIdx]) return;
    const band = n.bands[bandIdx];
    if (params.frequency != null) expRampTo(band.frequency, params.frequency, this.ctx);
    if (params.Q != null) rampTo(band.Q, params.Q, this.ctx);
    if (params.gain != null) rampTo(band.gain, params.gain, this.ctx);
    if (params.type != null) band.type = params.type;
  }

  // ─── ROUTING UPDATE (lightweight, no rebuild) ──────────────
  updateRouting() {
    if (!this._workletReady) return;
    const state = getState();
    const hasSolo = state.sources.some(s => s.solo);
    for (const src of state.sources) {
      const n = this.sourceNodes.get(src.id);
      if (!n) continue;
      const audible = src.mute ? false : (hasSolo ? src.solo : true);
      rampTo(n.gain.gain, audible ? src.volume : 0, this.ctx);
      // Mic analyser path: mute kills visuals too, but volume=0 keeps visuals alive
      if (n.micAnalyserGain) {
        rampTo(n.micAnalyserGain.gain, audible ? 1 : 0, this.ctx);
      }
    }
    // Rewire effect chain to respect enabled flags
    this._reconnect();
  }

  // ─── PARAM UPDATES (called from UI) ────────────────────────
  updateSource(id, params) {
    if (!this._workletReady) return;
    const n = this.sourceNodes.get(id);
    if (!n) return;
    if (params.volume != null) {
      const state = getState();
      const src = state.sources.find(s => s.id === id);
      const hasSolo = state.sources.some(s => s.solo);
      const audible = src ? (src.mute ? false : (hasSolo ? src.solo : true)) : true;
      rampTo(n.gain.gain, audible ? params.volume : 0, this.ctx);
    }
    if (params.pan != null) rampTo(n.panner.pan, params.pan, this.ctx);
    if (n.type === 'osc' && params.frequency != null) expRampTo(n.node.frequency, params.frequency, this.ctx);
    if (n.type === 'osc' && params.detune != null) rampTo(n.node.detune, params.detune, this.ctx);
    if (n.type === 'binaural') {
      if (params.baseFrequency != null || params.beatFrequency != null) {
        const state = getState();
        const src = state.sources.find(s => s.id === id);
        const base = params.baseFrequency ?? src.params.baseFrequency ?? 200;
        const beat = params.beatFrequency ?? src.params.beatFrequency ?? 10;
        expRampTo(n.oscL.frequency, base - beat / 2, this.ctx);
        expRampTo(n.oscR.frequency, base + beat / 2, this.ctx);
      }
    }
  }

  updateEffect(id, params) {
    if (!this._workletReady) return;
    const n = this.effectNodes.get(id);
    if (!n) return;
    if (params.wet != null) {
      rampTo(n.wetGain.gain, params.wet, this.ctx);
      rampTo(n.dryGain.gain, 1 - params.wet, this.ctx);
    }
    if (n.type === 'reverb' && (params.decay != null || params.dampening != null)) {
      const state = getState();
      const fx = state.effects.find(f => f.id === id);
      n.convolver.buffer = generateIR(this.ctx, params.decay ?? fx.params.decay, params.dampening ?? fx.params.dampening);
    }
    if (n.type === 'delay') {
      if (params.time != null) n.delay.delayTime.value = params.time;
      if (params.feedback != null) rampTo(n.feedback.gain, params.feedback, this.ctx);
      if (params.filterFreq != null) expRampTo(n.filter.frequency, params.filterFreq, this.ctx);
    }
    if (n.type === 'compressor') {
      const c = n.comp;
      if (params.threshold != null) c.threshold.value = params.threshold;
      if (params.ratio != null) c.ratio.value = params.ratio;
      if (params.attack != null) c.attack.value = params.attack;
      if (params.release != null) c.release.value = params.release;
      if (params.knee != null) c.knee.value = params.knee;
    }
    if (n.type === 'distortion' && params.amount != null) {
      n.shaper.curve = makeDistortionCurve(params.amount, params.curve || 'soft');
    }
    if (n.type === 'bitcrusher') {
      if (params.bits != null) n.crusher.parameters.get('bits').value = params.bits;
      if (params.reduction != null) n.crusher.parameters.get('reduction').value = params.reduction;
    }
  }

  // ─── ANALYSIS ──────────────────────────────────────────────
  getFreqData() { return this.freqData; }
  getTimeData() { return this.timeData; }

  getLevel() {
    if (!this.freqData) return 0;
    let sum = 0;
    for (let i = 0; i < this.freqData.length; i++) sum += this.freqData[i];
    return sum / this.freqData.length / 255;
  }

  getBand(lo, hi) {
    if (!this.freqData) return 0;
    const n = this.freqData.length;
    const loI = Math.floor(lo * n);
    const hiI = Math.floor(hi * n);
    let sum = 0, count = 0;
    for (let i = loI; i < hiI && i < n; i++) { sum += this.freqData[i]; count++; }
    return count > 0 ? sum / count / 255 : 0;
  }

  getSpectralCentroid() {
    if (!this.freqData) return 0;
    let weightedSum = 0, sum = 0;
    for (let i = 0; i < this.freqData.length; i++) {
      weightedSum += i * this.freqData[i];
      sum += this.freqData[i];
    }
    return sum > 0 ? weightedSum / sum / this.freqData.length : 0;
  }

  // ─── TRANSPORT ─────────────────────────────────────────────
  async start() {
    if (!this.ctx) await this.init();
    await this.ctx.resume();
  }

  async stop() {
    if (this.ctx) await this.ctx.suspend();
  }
}
