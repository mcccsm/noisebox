import { getState, setState, createId } from '../state.js';
import { FACTORY_PRESETS, savePreset, loadUserPresets, deleteUserPreset, stateToURL, loadFromURL } from '../presets.js';
import { MODE_NAMES } from '../visual/engine.js';

const NOISE_TYPES = ['white', 'pink', 'brown', 'blue', 'violet', 'grey'];
const OSC_TYPES = ['sine', 'square', 'sawtooth', 'triangle'];
const ALL_SOURCE_TYPES = [...NOISE_TYPES, ...OSC_TYPES, 'binaural', 'mic'];
const EFFECT_TYPES = ['eq', 'reverb', 'delay', 'compressor', 'distortion', 'chorus', 'bitcrusher'];
const LFO_SHAPES = ['sine', 'triangle', 'saw', 'square', 'random'];

function el(tag, attrs = {}, children = []) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'className') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2).toLowerCase(), v);
    else e.setAttribute(k, v);
  }
  for (const c of Array.isArray(children) ? children : [children]) {
    if (typeof c === 'string') e.appendChild(document.createTextNode(c));
    else if (c) e.appendChild(c);
  }
  return e;
}

function slider(label, value, min, max, step, onChange) {
  const wrap = el('div', { className: 'ctrl-row' });
  const lbl = el('label', {}, label);
  const val = el('span', { className: 'ctrl-val' }, String(typeof value === 'number' ? (Number.isInteger(step) ? value : value.toFixed(2)) : value));
  const inp = el('input', { type: 'range', min, max, step, value });
  inp.addEventListener('input', (e) => {
    const v = parseFloat(e.target.value);
    val.textContent = Number.isInteger(step) ? String(v) : v.toFixed(2);
    onChange(v);
  });
  wrap.append(lbl, val, inp);
  return wrap;
}

function selectInput(label, options, value, onChange) {
  const wrap = el('div', { className: 'ctrl-row' });
  const lbl = el('label', {}, label);
  const sel = el('select');
  for (const opt of options) {
    const o = el('option', { value: opt }, opt);
    if (opt === value) o.selected = true;
    sel.appendChild(o);
  }
  sel.addEventListener('change', () => onChange(sel.value));
  wrap.append(lbl, sel);
  return wrap;
}

// ─── UI CLASS ──────────────────────────────────────────────────
export class UI {
  constructor(audioEngine, visualEngine) {
    this.audio = audioEngine;
    this.visual = visualEngine;
    this.sidebarEl = null;
    this.panelEl = null;
    this.toolbarEl = null;
    this.hintEl = null;
  }

  init() {
    this._createToolbar();
    this._createSidebar();
    this._createPanel();
    this._createHint();
    this._bindKeys();
  }

  _createHint() {
    this.hintEl = el('div', { id: 'hint' }, 'CLICK TO START \u2014 [H] hide UI');
    document.body.appendChild(this.hintEl);
  }

  _createToolbar() {
    this.toolbarEl = el('div', { id: 'toolbar' });
    this._renderToolbar();
    document.body.appendChild(this.toolbarEl);
  }

  _renderToolbar() {
    const state = getState();
    this.toolbarEl.innerHTML = '';

    // Play button
    const playBtn = el('button', {
      className: `tb-btn${state.playing ? ' active' : ''}`,
      onClick: () => this._togglePlay(),
    }, state.playing ? '\u23F8 Pause' : '\u25B6 Play');

    // Preset selector
    const presetSel = el('select', { className: 'tb-select' });
    presetSel.appendChild(el('option', { value: '' }, '-- Preset --'));
    FACTORY_PRESETS.forEach((p, i) => {
      presetSel.appendChild(el('option', { value: `factory:${i}` }, p.name));
    });
    const userPresets = loadUserPresets();
    if (userPresets.length > 0) {
      presetSel.appendChild(el('option', { disabled: 'true' }, '\u2500\u2500 Saved \u2500\u2500'));
      userPresets.forEach((p, i) => {
        presetSel.appendChild(el('option', { value: `user:${i}` }, p.name));
      });
    }
    presetSel.addEventListener('change', () => {
      const v = presetSel.value;
      if (!v) return;
      this._loadPreset(v);
      presetSel.value = '';
    });

    // Visual mode
    const modeBtn = el('button', { className: 'tb-btn', onClick: () => this._cycleMode() },
      `Visual: ${state.visual.mode.toUpperCase()}`);

    // Sidebar toggle
    const sideBtn = el('button', {
      className: `tb-btn${state.ui.sidebarVisible ? ' active' : ''}`,
      onClick: () => this._toggleSidebar(),
    }, '\u2630 Rack');

    // Save preset
    const saveBtn = el('button', { className: 'tb-btn', onClick: () => this._savePreset() }, '\u2B73 Save');

    // Share URL
    const shareBtn = el('button', { className: 'tb-btn', onClick: () => this._shareURL() }, '\u2197 Share');

    this.toolbarEl.append(
      playBtn,
      el('div', { className: 'tb-sep' }),
      presetSel,
      el('div', { className: 'tb-sep' }),
      modeBtn,
      el('div', { className: 'tb-sep' }),
      sideBtn,
      saveBtn,
      shareBtn,
    );
  }

  _createSidebar() {
    this.sidebarEl = el('div', { id: 'sidebar' });
    document.body.appendChild(this.sidebarEl);
  }

  _renderSidebar() {
    const state = getState();
    this.sidebarEl.innerHTML = '';
    if (!state.ui.sidebarVisible) {
      this.sidebarEl.classList.remove('visible');
      return;
    }
    this.sidebarEl.classList.add('visible');

    // ─── MASTER ──────────────────────────────
    const masterSec = this._section('OUTPUT', null, [
      slider('Master Volume', state.masterVolume, 0, 1, 0.01, (v) => {
        setState({ masterVolume: v });
      }),
      slider('Font Size', state.visual.fontSize, 8, 24, 1, (v) => {
        setState(s => ({ visual: { ...s.visual, fontSize: v } }));
        this.visual.setFontSize(v);
      }),
      selectInput('Visual', MODE_NAMES, state.visual.mode, (v) => {
        setState(s => ({ visual: { ...s.visual, mode: v } }));
        this._renderToolbar();
      }),
    ]);

    // ─── SOURCES ─────────────────────────────
    const sourceItems = state.sources.map((src, i) => {
      const row = el('div', { className: 'rack-item' });
      const header = el('div', {
        className: `rack-item-header${state.ui.selectedNode?.id === src.id ? ' selected' : ''}`,
        onClick: () => {
          setState(s => ({ ui: { ...s.ui, selectedNode: { type: 'source', id: src.id }, panelVisible: true } }));
          this._renderPanel();
        },
      });
      header.append(
        el('span', { className: 'rack-item-name' }, `${src.type.toUpperCase()}`),
        el('button', {
          className: `rack-mini-btn${src.mute ? ' active' : ''}`,
          onClick: (e) => { e.stopPropagation(); this._toggleSourceProp(i, 'mute'); },
        }, 'M'),
        el('button', {
          className: `rack-mini-btn${src.solo ? ' active' : ''}`,
          onClick: (e) => { e.stopPropagation(); this._toggleSourceProp(i, 'solo'); },
        }, 'S'),
        el('button', {
          className: 'rack-mini-btn del',
          onClick: (e) => { e.stopPropagation(); this._removeSource(i); },
        }, '\u2715'),
      );
      row.appendChild(header);
      return row;
    });

    const addSourceBtn = el('button', { className: 'rack-add-btn', onClick: () => this._addSource() }, '+ Add Source');
    const sourcesSec = this._section('SOURCES', addSourceBtn, sourceItems);

    // ─── EFFECTS ─────────────────────────────
    const effectItems = state.effects.map((fx, i) => {
      const row = el('div', { className: 'rack-item' });
      const header = el('div', {
        className: `rack-item-header${state.ui.selectedNode?.id === fx.id ? ' selected' : ''}`,
        onClick: () => {
          setState(s => ({ ui: { ...s.ui, selectedNode: { type: 'effect', id: fx.id }, panelVisible: true } }));
          this._renderPanel();
        },
      });
      header.append(
        el('span', { className: 'rack-item-name' }, fx.type.toUpperCase()),
        el('button', {
          className: `rack-mini-btn${!fx.enabled ? ' active' : ''}`,
          onClick: (e) => { e.stopPropagation(); this._toggleEffect(i); },
        }, fx.enabled ? 'ON' : 'OFF'),
        el('button', {
          className: 'rack-mini-btn del',
          onClick: (e) => { e.stopPropagation(); this._removeEffect(i); },
        }, '\u2715'),
      );
      row.appendChild(header);
      return row;
    });

    const addEffectBtn = el('button', { className: 'rack-add-btn', onClick: () => this._addEffect() }, '+ Add Effect');
    const effectsSec = this._section('EFFECTS', addEffectBtn, effectItems);

    // ─── LFOs ────────────────────────────────
    const lfoItems = state.lfos.map((lfo, i) => {
      const row = el('div', { className: 'rack-item' });
      const header = el('div', {
        className: `rack-item-header${state.ui.selectedNode?.id === lfo.id ? ' selected' : ''}`,
        onClick: () => {
          setState(s => ({ ui: { ...s.ui, selectedNode: { type: 'lfo', id: lfo.id }, panelVisible: true } }));
          this._renderPanel();
        },
      });
      header.append(
        el('span', { className: 'rack-item-name' }, `LFO ${i + 1}: ${lfo.shape}`),
        el('button', {
          className: 'rack-mini-btn del',
          onClick: (e) => { e.stopPropagation(); this._removeLFO(i); },
        }, '\u2715'),
      );
      row.appendChild(header);
      return row;
    });

    const addLFOBtn = el('button', { className: 'rack-add-btn', onClick: () => this._addLFO() }, '+ Add LFO');
    const lfosSec = this._section('MODULATION', addLFOBtn, lfoItems);

    this.sidebarEl.append(masterSec, sourcesSec, effectsSec, lfosSec);
  }

  _section(title, addBtn, children) {
    const sec = el('div', { className: 'sidebar-section' });
    const header = el('div', { className: 'section-header' });
    header.appendChild(el('span', {}, title));
    if (addBtn) header.appendChild(addBtn);
    sec.appendChild(header);
    const body = el('div', { className: 'section-body' });
    children.forEach(c => body.appendChild(c));
    sec.appendChild(body);
    return sec;
  }

  _createPanel() {
    this.panelEl = el('div', { id: 'panel' });
    document.body.appendChild(this.panelEl);
  }

  _renderPanel() {
    const state = getState();
    this.panelEl.innerHTML = '';

    if (!state.ui.panelVisible || !state.ui.selectedNode) {
      this.panelEl.classList.remove('visible');
      return;
    }
    this.panelEl.classList.add('visible');

    const { type, id } = state.ui.selectedNode;

    if (type === 'source') {
      const idx = state.sources.findIndex(s => s.id === id);
      if (idx === -1) return;
      const src = state.sources[idx];
      this._renderSourcePanel(src, idx);
    } else if (type === 'effect') {
      const idx = state.effects.findIndex(f => f.id === id);
      if (idx === -1) return;
      const fx = state.effects[idx];
      this._renderEffectPanel(fx, idx);
    } else if (type === 'lfo') {
      const idx = state.lfos.findIndex(l => l.id === id);
      if (idx === -1) return;
      const lfo = state.lfos[idx];
      this._renderLFOPanel(lfo, idx);
    }
  }

  _renderSourcePanel(src, idx) {
    const grid = el('div', { className: 'panel-grid' });
    grid.appendChild(el('div', { className: 'panel-title' }, `SOURCE: ${src.type.toUpperCase()}`));

    grid.appendChild(selectInput('Type', ALL_SOURCE_TYPES, src.type, (v) => {
      this._updateSource(idx, { type: v, params: v === 'binaural' ? { baseFrequency: 200, beatFrequency: 10 } : OSC_TYPES.includes(v) ? { frequency: 220, detune: 0 } : {} });
      this.audio.rebuild();
      this._renderSidebar();
      this._renderPanel();
    }));

    grid.appendChild(slider('Volume', src.volume, 0, 1, 0.01, (v) => {
      this._updateSource(idx, { volume: v });
      this.audio.updateSource(src.id, { volume: v });
    }));

    grid.appendChild(slider('Pan', src.pan, -1, 1, 0.01, (v) => {
      this._updateSource(idx, { pan: v });
      this.audio.updateSource(src.id, { pan: v });
    }));

    if (OSC_TYPES.includes(src.type)) {
      grid.appendChild(slider('Frequency', src.params.frequency || 220, 20, 2000, 1, (v) => {
        this._updateSourceParam(idx, 'frequency', v);
        this.audio.updateSource(src.id, { frequency: v });
      }));
      grid.appendChild(slider('Detune', src.params.detune || 0, -100, 100, 1, (v) => {
        this._updateSourceParam(idx, 'detune', v);
        this.audio.updateSource(src.id, { detune: v });
      }));
    }

    if (src.type === 'binaural') {
      grid.appendChild(slider('Base Freq', src.params.baseFrequency || 200, 50, 500, 1, (v) => {
        this._updateSourceParam(idx, 'baseFrequency', v);
        this.audio.updateSource(src.id, { baseFrequency: v });
      }));
      grid.appendChild(slider('Beat Freq (Hz)', src.params.beatFrequency || 10, 1, 40, 0.5, (v) => {
        this._updateSourceParam(idx, 'beatFrequency', v);
        this.audio.updateSource(src.id, { beatFrequency: v });
      }));
    }

    this.panelEl.appendChild(grid);
  }

  _renderEffectPanel(fx, idx) {
    const grid = el('div', { className: 'panel-grid' });
    grid.appendChild(el('div', { className: 'panel-title' }, `EFFECT: ${fx.type.toUpperCase()}`));

    switch (fx.type) {
      case 'eq':
        (fx.params.bands || []).forEach((band, bi) => {
          grid.appendChild(el('div', { className: 'panel-subtitle' }, `Band ${bi + 1}`));
          grid.appendChild(selectInput('Type', ['peaking', 'lowshelf', 'highshelf', 'lowpass', 'highpass', 'notch', 'bandpass', 'allpass'], band.type || 'peaking', (v) => {
            this._updateBand(idx, bi, 'type', v);
          }));
          grid.appendChild(slider('Frequency', band.frequency, 20, 20000, 1, (v) => {
            this._updateBand(idx, bi, 'frequency', v);
          }));
          grid.appendChild(slider('Q', band.Q, 0.1, 18, 0.1, (v) => {
            this._updateBand(idx, bi, 'Q', v);
          }));
          grid.appendChild(slider('Gain (dB)', band.gain, -24, 24, 0.5, (v) => {
            this._updateBand(idx, bi, 'gain', v);
          }));
        });
        grid.appendChild(el('button', { className: 'rack-add-btn', onClick: () => {
          const bands = [...(fx.params.bands || []), { frequency: 1000, Q: 1, gain: 0, type: 'peaking' }];
          this._updateEffectParams(idx, { bands });
          this.audio.rebuild();
          this._renderPanel();
        }}, '+ Add Band'));
        break;

      case 'reverb':
        grid.appendChild(slider('Decay', fx.params.decay || 3, 0.1, 12, 0.1, (v) => {
          this._updateEffectParams(idx, { decay: v });
          this.audio.updateEffect(fx.id, { decay: v });
        }));
        grid.appendChild(slider('Dampening', fx.params.dampening || 3000, 200, 15000, 100, (v) => {
          this._updateEffectParams(idx, { dampening: v });
          this.audio.updateEffect(fx.id, { dampening: v });
        }));
        grid.appendChild(slider('Dry/Wet', fx.params.wet ?? 0.5, 0, 1, 0.01, (v) => {
          this._updateEffectParams(idx, { wet: v });
          this.audio.updateEffect(fx.id, { wet: v });
        }));
        break;

      case 'delay':
        grid.appendChild(slider('Time (s)', fx.params.time || 0.3, 0.01, 2, 0.01, (v) => {
          this._updateEffectParams(idx, { time: v });
          this.audio.updateEffect(fx.id, { time: v });
        }));
        grid.appendChild(slider('Feedback', fx.params.feedback || 0.3, 0, 0.95, 0.01, (v) => {
          this._updateEffectParams(idx, { feedback: v });
          this.audio.updateEffect(fx.id, { feedback: v });
        }));
        grid.appendChild(slider('Filter (Hz)', fx.params.filterFreq || 5000, 200, 15000, 100, (v) => {
          this._updateEffectParams(idx, { filterFreq: v });
          this.audio.updateEffect(fx.id, { filterFreq: v });
        }));
        grid.appendChild(slider('Dry/Wet', fx.params.wet ?? 0.4, 0, 1, 0.01, (v) => {
          this._updateEffectParams(idx, { wet: v });
          this.audio.updateEffect(fx.id, { wet: v });
        }));
        break;

      case 'compressor':
        grid.appendChild(slider('Threshold (dB)', fx.params.threshold ?? -24, -60, 0, 1, (v) => {
          this._updateEffectParams(idx, { threshold: v });
          this.audio.updateEffect(fx.id, { threshold: v });
        }));
        grid.appendChild(slider('Ratio', fx.params.ratio ?? 4, 1, 20, 0.5, (v) => {
          this._updateEffectParams(idx, { ratio: v });
          this.audio.updateEffect(fx.id, { ratio: v });
        }));
        grid.appendChild(slider('Attack (s)', fx.params.attack ?? 0.003, 0, 0.5, 0.001, (v) => {
          this._updateEffectParams(idx, { attack: v });
          this.audio.updateEffect(fx.id, { attack: v });
        }));
        grid.appendChild(slider('Release (s)', fx.params.release ?? 0.25, 0.01, 2, 0.01, (v) => {
          this._updateEffectParams(idx, { release: v });
          this.audio.updateEffect(fx.id, { release: v });
        }));
        grid.appendChild(slider('Knee', fx.params.knee ?? 6, 0, 40, 1, (v) => {
          this._updateEffectParams(idx, { knee: v });
          this.audio.updateEffect(fx.id, { knee: v });
        }));
        break;

      case 'distortion':
        grid.appendChild(slider('Amount', fx.params.amount || 0.5, 0, 1, 0.01, (v) => {
          this._updateEffectParams(idx, { amount: v });
          this.audio.updateEffect(fx.id, { amount: v, curve: fx.params.curve });
        }));
        grid.appendChild(selectInput('Curve', ['soft', 'hard', 'tube', 'foldback'], fx.params.curve || 'soft', (v) => {
          this._updateEffectParams(idx, { curve: v });
          this.audio.updateEffect(fx.id, { amount: fx.params.amount, curve: v });
        }));
        grid.appendChild(slider('Dry/Wet', fx.params.wet ?? 0.5, 0, 1, 0.01, (v) => {
          this._updateEffectParams(idx, { wet: v });
          this.audio.updateEffect(fx.id, { wet: v });
        }));
        break;

      case 'chorus':
        grid.appendChild(slider('Rate (Hz)', fx.params.rate || 0.3, 0.01, 5, 0.01, (v) => {
          this._updateEffectParams(idx, { rate: v });
        }));
        grid.appendChild(slider('Depth', fx.params.depth || 0.005, 0.001, 0.02, 0.001, (v) => {
          this._updateEffectParams(idx, { depth: v });
        }));
        grid.appendChild(slider('Delay (s)', fx.params.delayTime || 0.015, 0.001, 0.05, 0.001, (v) => {
          this._updateEffectParams(idx, { delayTime: v });
        }));
        grid.appendChild(slider('Dry/Wet', fx.params.wet ?? 0.5, 0, 1, 0.01, (v) => {
          this._updateEffectParams(idx, { wet: v });
          this.audio.updateEffect(fx.id, { wet: v });
        }));
        break;

      case 'bitcrusher':
        grid.appendChild(slider('Bits', fx.params.bits || 8, 1, 16, 1, (v) => {
          this._updateEffectParams(idx, { bits: v });
          this.audio.updateEffect(fx.id, { bits: v });
        }));
        grid.appendChild(slider('Sample Reduction', fx.params.reduction || 1, 1, 50, 1, (v) => {
          this._updateEffectParams(idx, { reduction: v });
          this.audio.updateEffect(fx.id, { reduction: v });
        }));
        grid.appendChild(slider('Dry/Wet', fx.params.wet ?? 0.5, 0, 1, 0.01, (v) => {
          this._updateEffectParams(idx, { wet: v });
          this.audio.updateEffect(fx.id, { wet: v });
        }));
        break;
    }

    this.panelEl.appendChild(grid);
  }

  _renderLFOPanel(lfo, idx) {
    const grid = el('div', { className: 'panel-grid' });
    grid.appendChild(el('div', { className: 'panel-title' }, `LFO ${idx + 1}`));

    grid.appendChild(selectInput('Shape', LFO_SHAPES, lfo.shape, (v) => {
      this._updateLFO(idx, { shape: v });
      this._renderSidebar();
    }));

    grid.appendChild(slider('Rate', lfo.rate, 0.01, 5, 0.01, (v) => {
      this._updateLFO(idx, { rate: v });
    }));

    grid.appendChild(slider('Depth', lfo.depth, 0, 1, 0.01, (v) => {
      this._updateLFO(idx, { depth: v });
    }));

    this.panelEl.appendChild(grid);
  }

  // ─── STATE MUTATIONS ──────────────────────────────────────
  _updateSource(idx, updates) {
    setState(s => {
      const sources = [...s.sources];
      sources[idx] = { ...sources[idx], ...updates };
      return { sources };
    });
  }

  _updateSourceParam(idx, key, value) {
    setState(s => {
      const sources = [...s.sources];
      sources[idx] = { ...sources[idx], params: { ...sources[idx].params, [key]: value } };
      return { sources };
    });
  }

  _toggleSourceProp(idx, prop) {
    setState(s => {
      const sources = [...s.sources];
      sources[idx] = { ...sources[idx], [prop]: !sources[idx][prop] };
      return { sources };
    });
    this.audio.rebuild();
    this._renderSidebar();
  }

  _addSource() {
    setState(s => ({
      sources: [...s.sources, { id: createId(), type: 'brown', volume: 0.5, pan: 0, mute: false, solo: false, params: {} }],
    }));
    this.audio.rebuild();
    this._renderSidebar();
  }

  _removeSource(idx) {
    setState(s => {
      const sources = [...s.sources];
      sources.splice(idx, 1);
      return { sources };
    });
    this.audio.rebuild();
    this._renderSidebar();
  }

  _toggleEffect(idx) {
    setState(s => {
      const effects = [...s.effects];
      effects[idx] = { ...effects[idx], enabled: !effects[idx].enabled };
      return { effects };
    });
    this.audio.rebuild();
    this._renderSidebar();
  }

  _removeEffect(idx) {
    setState(s => {
      const effects = [...s.effects];
      effects.splice(idx, 1);
      return { effects };
    });
    this.audio.rebuild();
    this._renderSidebar();
  }

  _addEffect() {
    const type = 'eq';
    const defaults = {
      eq: { bands: [{ frequency: 1000, Q: 1, gain: 0, type: 'peaking' }] },
      reverb: { decay: 3, dampening: 3000, wet: 0.5 },
      delay: { time: 0.3, feedback: 0.3, filterFreq: 5000, wet: 0.4, pingPong: false },
      compressor: { threshold: -24, ratio: 4, attack: 0.003, release: 0.25, knee: 6 },
      distortion: { amount: 0.3, curve: 'soft', wet: 0.5 },
      chorus: { rate: 0.3, depth: 0.005, delayTime: 0.015, wet: 0.5 },
      bitcrusher: { bits: 8, reduction: 1, wet: 0.5 },
    };
    setState(s => ({
      effects: [...s.effects, { id: createId(), type, enabled: true, params: defaults[type] }],
    }));
    this.audio.rebuild();
    this._renderSidebar();
  }

  _updateEffectParams(idx, paramUpdates) {
    setState(s => {
      const effects = [...s.effects];
      effects[idx] = { ...effects[idx], params: { ...effects[idx].params, ...paramUpdates } };
      return { effects };
    });
  }

  _updateBand(fxIdx, bandIdx, key, value) {
    setState(s => {
      const effects = [...s.effects];
      const fx = { ...effects[fxIdx] };
      const bands = [...fx.params.bands];
      bands[bandIdx] = { ...bands[bandIdx], [key]: value };
      fx.params = { ...fx.params, bands };
      effects[fxIdx] = fx;
      return { effects };
    });
    // EQ bands need rebuild since they're individual BiquadFilter nodes
    this.audio.rebuild();
  }

  _addLFO() {
    setState(s => ({
      lfos: [...s.lfos, { id: createId(), shape: 'sine', rate: 0.5, depth: 0.5 }],
    }));
    this._renderSidebar();
  }

  _removeLFO(idx) {
    setState(s => {
      const lfos = [...s.lfos];
      lfos.splice(idx, 1);
      return { lfos };
    });
    this._renderSidebar();
  }

  _updateLFO(idx, updates) {
    setState(s => {
      const lfos = [...s.lfos];
      lfos[idx] = { ...lfos[idx], ...updates };
      return { lfos };
    });
  }

  // ─── ACTIONS ──────────────────────────────────────────────
  async _togglePlay() {
    const state = getState();
    if (!state.playing) {
      await this.audio.start();
      setState({ playing: true });
      if (this.hintEl) this.hintEl.style.opacity = '0';
    } else {
      await this.audio.stop();
      setState({ playing: false });
    }
    this._renderToolbar();
  }

  _cycleMode() {
    const state = getState();
    const currentIdx = MODE_NAMES.indexOf(state.visual.mode);
    const nextIdx = (currentIdx + 1) % MODE_NAMES.length;
    setState(s => ({ visual: { ...s.visual, mode: MODE_NAMES[nextIdx] } }));
    this._renderToolbar();
    this._renderSidebar();
  }

  _toggleSidebar() {
    setState(s => ({ ui: { ...s.ui, sidebarVisible: !s.ui.sidebarVisible } }));
    this._renderSidebar();
    this._renderToolbar();
  }

  _toggleUI() {
    const state = getState();
    const visible = !state.ui.uiVisible;
    setState(s => ({
      ui: { ...s.ui, uiVisible: visible, sidebarVisible: false, panelVisible: false },
    }));
    this.toolbarEl.classList.toggle('hidden', !visible);
    this.sidebarEl.classList.remove('visible');
    this.panelEl.classList.remove('visible');
    if (this.hintEl) this.hintEl.style.opacity = '0';
  }

  _loadPreset(key) {
    const [type, idxStr] = key.split(':');
    const idx = parseInt(idxStr);
    let data;
    if (type === 'factory') {
      data = FACTORY_PRESETS[idx].build();
    } else {
      const saved = loadUserPresets();
      data = saved[idx]?.data;
    }
    if (!data) return;
    setState(s => ({
      ...data,
      playing: s.playing,
      masterVolume: s.masterVolume,
      ui: s.ui,
    }));
    if (data.visual?.fontSize) this.visual.setFontSize(data.visual.fontSize);
    this.audio.rebuild();
    this._renderToolbar();
    this._renderSidebar();
    this._renderPanel();
  }

  _savePreset() {
    const name = prompt('Preset name:');
    if (!name) return;
    const state = getState();
    savePreset(name, {
      sources: state.sources,
      effects: state.effects,
      lfos: state.lfos,
      modulations: state.modulations,
      visual: state.visual,
    });
    this._renderToolbar();
  }

  _shareURL() {
    const state = getState();
    const url = stateToURL({
      sources: state.sources,
      effects: state.effects,
      lfos: state.lfos,
      modulations: state.modulations,
      visual: state.visual,
      masterVolume: state.masterVolume,
    });
    navigator.clipboard.writeText(url).then(() => {
      // Brief visual feedback
      const btn = this.toolbarEl.querySelector('.tb-btn:last-child');
      if (btn) { btn.textContent = '\u2713 Copied!'; setTimeout(() => { btn.textContent = '\u2197 Share'; }, 1500); }
    }).catch(() => {
      prompt('Share URL:', url);
    });
  }

  loadFromURLIfPresent() {
    const data = loadFromURL();
    if (!data) return;
    setState(s => ({
      ...data,
      playing: s.playing,
      ui: s.ui,
    }));
    if (data.visual?.fontSize) this.visual.setFontSize(data.visual.fontSize);
    if (this.audio.ready) this.audio.rebuild();
    this._renderToolbar();
    this._renderSidebar();
    // Clear hash so refresh doesn't reload the shared preset
    history.replaceState(null, '', window.location.pathname);
  }

  // ─── KEYBOARD ─────────────────────────────────────────────
  _bindKeys() {
    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        this._togglePlay();
      }
      if (e.code === 'KeyH') this._toggleUI();
      if (e.code === 'KeyV') this._cycleMode();
    });

    // Click canvas to start
    document.querySelector('canvas').addEventListener('click', () => {
      if (!getState().playing) this._togglePlay();
    });
  }
}
