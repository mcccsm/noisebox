import { createId } from './state.js';

function preset(name, description, build) {
  return { name, description, build };
}

export const FACTORY_PRESETS = [
  preset('Brown Noise', 'Pure brown noise with subtle EQ movement', () => ({
    sources: [{ id: createId(), type: 'brown', volume: 0.5, pan: 0, mute: false, solo: false, params: {} }],
    effects: [{
      id: createId(), type: 'eq', enabled: true,
      params: { bands: [
        { frequency: 200, Q: 3, gain: 8, type: 'peaking' },
        { frequency: 800, Q: 3, gain: 8, type: 'peaking' },
        { frequency: 2500, Q: 3, gain: 8, type: 'peaking' },
      ]},
    }],
    lfos: [{ id: createId(), shape: 'sine', rate: 0.15, depth: 1 }],
    modulations: [],
    visual: { mode: 'waves', fontSize: 14, mapping: {} },
  })),

  preset('Pink Meditation', 'Pink noise with long reverb and slow topology', () => ({
    sources: [{ id: createId(), type: 'pink', volume: 0.4, pan: 0, mute: false, solo: false, params: {} }],
    effects: [
      { id: createId(), type: 'reverb', enabled: true, params: { decay: 6, dampening: 3000, wet: 0.6 } },
      { id: createId(), type: 'eq', enabled: true, params: { bands: [
        { frequency: 100, Q: 1, gain: 4, type: 'peaking' },
        { frequency: 3000, Q: 1, gain: -3, type: 'peaking' },
      ]}},
    ],
    lfos: [{ id: createId(), shape: 'sine', rate: 0.05, depth: 0.6 }],
    modulations: [],
    visual: { mode: 'topology', fontSize: 14, mapping: {} },
  })),

  preset('Deep Focus', 'Brown noise + binaural alpha waves (10Hz)', () => ({
    sources: [
      { id: createId(), type: 'brown', volume: 0.4, pan: 0, mute: false, solo: false, params: {} },
      { id: createId(), type: 'binaural', volume: 0.15, pan: 0, mute: false, solo: false, params: { baseFrequency: 200, beatFrequency: 10 } },
    ],
    effects: [
      { id: createId(), type: 'eq', enabled: true, params: { bands: [
        { frequency: 500, Q: 2, gain: 6, type: 'peaking' },
        { frequency: 4000, Q: 2, gain: -6, type: 'peaking' },
      ]}},
    ],
    lfos: [{ id: createId(), shape: 'sine', rate: 0.08, depth: 0.5 }],
    modulations: [],
    visual: { mode: 'fractal', fontSize: 14, mapping: {} },
  })),

  preset('Rain on Tin', 'White noise filtered + rhythmic delay', () => ({
    sources: [{ id: createId(), type: 'white', volume: 0.25, pan: 0, mute: false, solo: false, params: {} }],
    effects: [
      { id: createId(), type: 'eq', enabled: true, params: { bands: [
        { frequency: 80, Q: 1, gain: -12, type: 'peaking' },
        { frequency: 6000, Q: 2, gain: -8, type: 'peaking' },
        { frequency: 2000, Q: 4, gain: 10, type: 'peaking' },
      ]}},
      { id: createId(), type: 'delay', enabled: true, params: { time: 0.12, feedback: 0.35, filterFreq: 3000, wet: 0.4, pingPong: true } },
      { id: createId(), type: 'compressor', enabled: true, params: { threshold: -18, ratio: 4, attack: 0.01, release: 0.15, knee: 6 } },
    ],
    lfos: [{ id: createId(), shape: 'random', rate: 0.4, depth: 0.8 }],
    modulations: [],
    visual: { mode: 'matrix', fontSize: 12, mapping: {} },
  })),

  preset('Drone', 'Detuned saw + infinite reverb', () => ({
    sources: [
      { id: createId(), type: 'sawtooth', volume: 0.15, pan: -0.3, mute: false, solo: false, params: { frequency: 55, detune: 0 } },
      { id: createId(), type: 'sawtooth', volume: 0.15, pan: 0.3, mute: false, solo: false, params: { frequency: 55, detune: 7 } },
      { id: createId(), type: 'sawtooth', volume: 0.1, pan: 0, mute: false, solo: false, params: { frequency: 110, detune: -5 } },
    ],
    effects: [
      { id: createId(), type: 'distortion', enabled: true, params: { amount: 0.15, curve: 'soft', wet: 0.3 } },
      { id: createId(), type: 'chorus', enabled: true, params: { rate: 0.3, depth: 0.005, delayTime: 0.015, wet: 0.5 } },
      { id: createId(), type: 'reverb', enabled: true, params: { decay: 10, dampening: 2000, wet: 0.7 } },
      { id: createId(), type: 'compressor', enabled: true, params: { threshold: -12, ratio: 6, attack: 0.05, release: 0.3, knee: 10 } },
    ],
    lfos: [
      { id: createId(), shape: 'sine', rate: 0.03, depth: 0.8 },
      { id: createId(), shape: 'triangle', rate: 0.07, depth: 0.4 },
    ],
    modulations: [],
    visual: { mode: 'perlin', fontSize: 14, mapping: {} },
  })),

  preset('Sleep', 'Very low brown noise, almost silence', () => ({
    sources: [{ id: createId(), type: 'brown', volume: 0.3, pan: 0, mute: false, solo: false, params: {} }],
    effects: [
      { id: createId(), type: 'eq', enabled: true, params: { bands: [
        { frequency: 200, Q: 0.7, gain: -6, type: 'highshelf' },
        { frequency: 80, Q: 1, gain: 3, type: 'peaking' },
      ]}},
      { id: createId(), type: 'reverb', enabled: true, params: { decay: 4, dampening: 1500, wet: 0.3 } },
    ],
    lfos: [{ id: createId(), shape: 'sine', rate: 0.02, depth: 0.3 }],
    modulations: [],
    visual: { mode: 'waves', fontSize: 16, mapping: {} },
  })),

  preset('Chaos', 'Everything maxed, sensory overload', () => ({
    sources: [
      { id: createId(), type: 'white', volume: 0.2, pan: -0.5, mute: false, solo: false, params: {} },
      { id: createId(), type: 'pink', volume: 0.2, pan: 0.5, mute: false, solo: false, params: {} },
      { id: createId(), type: 'brown', volume: 0.2, pan: 0, mute: false, solo: false, params: {} },
    ],
    effects: [
      { id: createId(), type: 'distortion', enabled: true, params: { amount: 0.5, curve: 'hard', wet: 0.4 } },
      { id: createId(), type: 'bitcrusher', enabled: true, params: { bits: 6, reduction: 4, wet: 0.5 } },
      { id: createId(), type: 'delay', enabled: true, params: { time: 0.08, feedback: 0.6, filterFreq: 5000, wet: 0.5, pingPong: true } },
      { id: createId(), type: 'compressor', enabled: true, params: { threshold: -6, ratio: 20, attack: 0.001, release: 0.05, knee: 0 } },
    ],
    lfos: [
      { id: createId(), shape: 'random', rate: 1.5, depth: 1 },
      { id: createId(), shape: 'saw', rate: 0.8, depth: 0.7 },
    ],
    modulations: [],
    visual: { mode: 'static', fontSize: 10, mapping: {} },
  })),

  preset('Lo-fi', 'Crushed pink noise, warm and fuzzy', () => ({
    sources: [{ id: createId(), type: 'pink', volume: 0.35, pan: 0, mute: false, solo: false, params: {} }],
    effects: [
      { id: createId(), type: 'bitcrusher', enabled: true, params: { bits: 10, reduction: 3, wet: 0.6 } },
      { id: createId(), type: 'eq', enabled: true, params: { bands: [
        { frequency: 100, Q: 0.7, gain: 4, type: 'peaking' },
        { frequency: 8000, Q: 0.7, gain: -10, type: 'highshelf' },
      ]}},
      { id: createId(), type: 'compressor', enabled: true, params: { threshold: -15, ratio: 8, attack: 0.02, release: 0.2, knee: 6 } },
      { id: createId(), type: 'reverb', enabled: true, params: { decay: 2, dampening: 2500, wet: 0.25 } },
    ],
    lfos: [{ id: createId(), shape: 'sine', rate: 0.1, depth: 0.4 }],
    modulations: [],
    visual: { mode: 'static', fontSize: 12, mapping: {} },
  })),

  preset('Ocean', 'Blue noise waves with gentle chorus', () => ({
    sources: [{ id: createId(), type: 'blue', volume: 0.3, pan: 0, mute: false, solo: false, params: {} }],
    effects: [
      { id: createId(), type: 'eq', enabled: true, params: { bands: [
        { frequency: 150, Q: 1, gain: 6, type: 'peaking' },
        { frequency: 3000, Q: 2, gain: -4, type: 'peaking' },
      ]}},
      { id: createId(), type: 'chorus', enabled: true, params: { rate: 0.15, depth: 0.008, delayTime: 0.02, wet: 0.6 } },
      { id: createId(), type: 'reverb', enabled: true, params: { decay: 5, dampening: 4000, wet: 0.5 } },
    ],
    lfos: [
      { id: createId(), shape: 'sine', rate: 0.06, depth: 0.7 },
      { id: createId(), shape: 'sine', rate: 0.15, depth: 0.3 },
    ],
    modulations: [],
    visual: { mode: 'waves', fontSize: 14, mapping: {} },
  })),

  preset('Violet Storm', 'Harsh violet noise sculpted by filters', () => ({
    sources: [{ id: createId(), type: 'violet', volume: 0.2, pan: 0, mute: false, solo: false, params: {} }],
    effects: [
      { id: createId(), type: 'eq', enabled: true, params: { bands: [
        { frequency: 200, Q: 2, gain: 12, type: 'peaking' },
        { frequency: 1000, Q: 3, gain: 10, type: 'peaking' },
        { frequency: 5000, Q: 2, gain: -8, type: 'peaking' },
        { frequency: 10000, Q: 1, gain: -15, type: 'highshelf' },
      ]}},
      { id: createId(), type: 'distortion', enabled: true, params: { amount: 0.2, curve: 'tube', wet: 0.3 } },
      { id: createId(), type: 'delay', enabled: true, params: { time: 0.2, feedback: 0.45, filterFreq: 2000, wet: 0.35 } },
    ],
    lfos: [{ id: createId(), shape: 'saw', rate: 0.2, depth: 1 }],
    modulations: [],
    visual: { mode: 'topology', fontSize: 12, mapping: {} },
  })),
];

export function savePreset(name, stateSlice) {
  const saved = JSON.parse(localStorage.getItem('noisebox_presets') || '[]');
  saved.push({ name, data: stateSlice, timestamp: Date.now() });
  localStorage.setItem('noisebox_presets', JSON.stringify(saved));
}

export function loadUserPresets() {
  return JSON.parse(localStorage.getItem('noisebox_presets') || '[]');
}

export function deleteUserPreset(index) {
  const saved = JSON.parse(localStorage.getItem('noisebox_presets') || '[]');
  saved.splice(index, 1);
  localStorage.setItem('noisebox_presets', JSON.stringify(saved));
}

// ─── URL SHARE ────────────────────────────────────────────────
// Strip IDs (they get regenerated) and compact the JSON
function stripIds(obj) {
  if (Array.isArray(obj)) return obj.map(stripIds);
  if (obj && typeof obj === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      if (k === 'id') continue;
      out[k] = stripIds(v);
    }
    return out;
  }
  return obj;
}

function restoreIds(obj) {
  if (Array.isArray(obj)) return obj.map(restoreIds);
  if (obj && typeof obj === 'object') {
    const out = { ...obj };
    // Add id to objects that look like sources/effects/lfos
    if (('type' in out && ('volume' in out || 'enabled' in out)) || ('shape' in out && 'rate' in out)) {
      out.id = createId();
    }
    for (const k of Object.keys(out)) {
      out[k] = restoreIds(out[k]);
    }
    return out;
  }
  return obj;
}

export function stateToURL(stateSlice) {
  const stripped = stripIds(stateSlice);
  const json = JSON.stringify(stripped);
  const compressed = btoa(encodeURIComponent(json));
  return `${window.location.origin}${window.location.pathname}#p=${compressed}`;
}

export function loadFromURL() {
  const hash = window.location.hash;
  if (!hash.startsWith('#p=')) return null;
  try {
    const compressed = hash.slice(3);
    const json = decodeURIComponent(atob(compressed));
    const data = JSON.parse(json);
    return restoreIds(data);
  } catch (e) {
    console.warn('Failed to load shared preset from URL', e);
    return null;
  }
}
