import { getState, setState, createId } from '../state.js';
import { FACTORY_PRESETS, savePreset, loadUserPresets, deleteUserPreset, stateToURL, loadFromURL } from '../presets.js';
import { MODE_NAMES } from '../visual/engine.js';

const NOISE_TYPES = ['white', 'pink', 'brown', 'blue', 'violet', 'grey'];
const OSC_TYPES = ['sine', 'square', 'sawtooth', 'triangle'];
const ALL_SOURCE_TYPES = [...NOISE_TYPES, ...OSC_TYPES, 'binaural', 'mic'];
const EFFECT_TYPES = ['eq', 'reverb', 'delay', 'compressor', 'distortion', 'chorus', 'bitcrusher'];
const LFO_SHAPES = ['sine', 'triangle', 'saw', 'square', 'random'];

// ─── TOOLTIPS ──────────────────────────────────────────────────
const TIPS = {
  // Sources
  white: 'Equal energy at all frequencies — like TV static or a waterfall',
  pink: '1/f spectrum — softer than white, sounds natural and warm',
  brown: '1/f\u00B2 spectrum — deep rumble, like thunder or heavy rain',
  blue: 'Energy increases with frequency — bright and hissy',
  violet: 'Energy increases steeply — very bright, almost piercing',
  grey: 'Perceptually flat — sounds equally loud at all frequencies',
  sine: 'Pure tone — single frequency, no harmonics',
  square: 'Hollow, buzzy tone — odd harmonics only',
  sawtooth: 'Bright, rich tone — all harmonics present',
  triangle: 'Soft, mellow tone — like a muted square wave',
  binaural: 'Two slightly detuned tones in L/R ears — creates a perceived "beat" frequency for meditation/focus',
  mic: 'Microphone input — visuals react to external audio (no audio output to prevent feedback)',

  // Effects
  eq: 'Parametric Equalizer — boost or cut specific frequency ranges',
  reverb: 'Simulates room reflections — adds space and depth',
  delay: 'Echo effect — repeats the signal after a time interval',
  compressor: 'Reduces dynamic range — makes loud parts quieter and quiet parts louder',
  distortion: 'Adds harmonic saturation — from warm overdrive to harsh clipping',
  chorus: 'Thickens the sound by adding slightly detuned copies',
  bitcrusher: 'Lo-fi effect — reduces bit depth and sample rate for digital grit',

  // Parameters
  volume: 'Output level of this source',
  pan: 'Stereo position: -1 = left, 0 = center, 1 = right',
  frequency: 'Base pitch in Hz',
  detune: 'Fine-tune pitch offset in cents (100 cents = 1 semitone)',
  baseFrequency: 'Center frequency for both ears',
  beatFrequency: 'Difference in Hz between L/R — lower = slower pulsing (delta 1-4Hz = sleep, theta 4-8Hz = meditation, alpha 8-14Hz = focus)',
  masterVolume: 'Final output level before speakers',
  fontSize: 'ASCII character size — smaller = more detail, larger = more visible',

  // EQ
  peaking: 'Bell curve — boosts/cuts around center frequency',
  lowshelf: 'Boosts/cuts all frequencies below the set frequency',
  highshelf: 'Boosts/cuts all frequencies above the set frequency',
  lowpass: 'Removes frequencies above the cutoff',
  highpass: 'Removes frequencies below the cutoff',
  notch: 'Removes a narrow band of frequencies',
  bandpass: 'Only lets through a narrow band of frequencies',
  allpass: 'Shifts phase without changing volume — used for phaser effects',
  Q: 'Filter width — higher = narrower/sharper, lower = wider/gentler',
  'gain_db': 'Amount of boost or cut in decibels',
  'eq_freq': 'Center frequency of this filter band',

  // Reverb
  decay: 'How long the reverb tail lasts (seconds)',
  dampening: 'High-frequency absorption — lower = darker/warmer reverb',
  wet: 'Balance between original (dry) and processed (wet) signal',

  // Delay
  time: 'Delay time between echoes',
  feedback: 'How much signal feeds back — higher = more repeats',
  filterFreq: 'Low-pass filter on the feedback loop — darkens successive echoes',
  pingPong: 'Alternates echoes between left and right',

  // Compressor
  threshold: 'Level above which compression starts (dB)',
  ratio: 'Compression strength — 4:1 means 4dB above threshold becomes 1dB',
  attack: 'How fast compression reacts to loud signals',
  release: 'How fast compression lets go after signal drops',
  knee: 'Smoothness of the compression curve — 0 = hard, higher = softer transition',

  // Distortion
  amount: 'Drive intensity — how hard the signal is pushed',
  soft: 'Smooth saturation — warm tube-like overdrive',
  hard: 'Aggressive clipping — digital, harsh',
  tube: 'Asymmetric saturation — emulates vacuum tube warmth',
  foldback: 'Signal folds back on itself — creates unusual harmonics',

  // Chorus
  rate_chorus: 'Speed of the modulation (Hz)',
  depth_chorus: 'Amount of pitch variation',
  delayTime: 'Base delay of the chorus voices',

  // Bitcrusher
  bits: 'Bit depth — lower = more distorted (1 = extreme, 16 = clean)',
  reduction: 'Sample rate reduction — higher = more aliasing artifacts',

  // LFO
  lfo_shape: 'Waveform shape of the modulation oscillator',
  lfo_rate: 'Speed of modulation — how fast parameters change',
  lfo_depth: 'Intensity of modulation — how much parameters are affected',

  sensitivity: 'How strongly audio affects the visuals — higher = more reactive',
  colorReact: 'Audio-reactive color shifting — bass adds warmth, highs add coolness',

  // Sections
  sources: 'Audio generators — noise types, oscillators, or mic input. Click to edit parameters.',
  effects: 'Signal processing chain — audio flows through these in order. Click to edit.',
  modulation: 'LFOs (Low Frequency Oscillators) that automatically move EQ filter frequencies over time.',
  output: 'Master controls — volume, visual settings.',

  // Visual modes
  waves: 'Overlapping sine waves reacting to audio levels',
  static: 'TV static noise density driven by frequency data',
  topology: 'Contour map lines that deform with bass and treble',
  fractal: 'Animated Julia set — parameters shift with audio',
  spectrum: 'Classic frequency spectrum analyzer bars',
  waveform: 'Oscilloscope view of the audio waveform',
  matrix: 'Matrix-style falling characters — speed follows audio',
  voronoi: 'Cellular pattern with edges reacting to volume',
  lissajous: 'Mathematical curves shaped by bass and mid frequencies',
  perlin: 'Flow field with arrows — direction and density follow audio',
  life: "Conway's Game of Life — birth/death rates driven by audio",
  mandelbrot: 'Infinite fractal zoom — speed controlled by audio level',
};

function tip(key) {
  return TIPS[key] || '';
}

function track(event, data) {
  if (typeof umami !== 'undefined') umami.track(event, data);
}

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

function fmtVal(v, step) {
  if (Number.isInteger(step)) return String(v);
  const dec = Math.max(1, Math.min(4, -Math.floor(Math.log10(step))));
  return v.toFixed(dec);
}

function slider(label, value, min, max, step, onChange, tooltip) {
  const wrap = el('div', { className: 'ctrl-row' });
  const lbl = el('label', {}, label);
  if (tooltip) lbl.title = tooltip;
  const val = el('span', { className: 'ctrl-val' }, typeof value === 'number' ? fmtVal(value, step) : String(value));
  const inp = el('input', { type: 'range', min, max, step, value });
  if (tooltip) inp.title = tooltip;
  inp.addEventListener('input', (e) => {
    const v = parseFloat(e.target.value);
    val.textContent = fmtVal(v, step);
    onChange(v);
  });
  wrap.append(lbl, val, inp);
  return wrap;
}

function selectInput(label, options, value, onChange, tooltipMap) {
  const wrap = el('div', { className: 'ctrl-row' });
  const lbl = el('label', {}, label);
  const sel = el('select');
  for (const opt of options) {
    const o = el('option', { value: opt }, opt);
    if (opt === value) o.selected = true;
    sel.appendChild(o);
  }
  sel.addEventListener('change', () => onChange(sel.value));
  // Show tooltip of current value
  if (tooltipMap) {
    sel.title = tooltipMap[value] || '';
    sel.addEventListener('change', () => { sel.title = tooltipMap[sel.value] || ''; });
  }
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
    this._collapsedSections = {};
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
      title: 'Start or pause audio and visuals (Space)',
      onClick: () => this._togglePlay(),
    }, state.playing ? '\u23F8 Pause' : '\u25B6 Play');

    // Preset selector
    const presetSel = el('select', { className: 'tb-select', title: 'Load a preset configuration' });
    presetSel.appendChild(el('option', { value: '' }, '-- Preset --'));
    FACTORY_PRESETS.forEach((p, i) => {
      const o = el('option', { value: `factory:${i}` }, p.name);
      o.title = p.description;
      presetSel.appendChild(o);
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

    // Visual mode — DROPDOWN
    const modeSel = el('select', { className: 'tb-select', title: 'Choose ASCII visual mode' });
    MODE_NAMES.forEach(m => {
      const o = el('option', { value: m }, m.toUpperCase());
      o.title = tip(m);
      if (m === state.visual.mode) o.selected = true;
      modeSel.appendChild(o);
    });
    modeSel.addEventListener('change', () => {
      track('visual-mode', { mode: modeSel.value });
      setState(s => ({ visual: { ...s.visual, mode: modeSel.value } }));
      this._renderSidebar();
    });

    // Sidebar toggle
    const sideBtn = el('button', {
      className: `tb-btn${state.ui.sidebarVisible ? ' active' : ''}`,
      title: 'Open the audio rack — sources, effects, modulation',
      onClick: () => this._toggleSidebar(),
    }, '\u2630 Rack');

    // Save preset
    const saveBtn = el('button', { className: 'tb-btn', title: 'Save current setup to browser storage', onClick: () => this._savePreset() }, '\u2B73 Save');

    // Delete preset (only if user presets exist)
    let delPresetBtn = null;
    if (userPresets.length > 0) {
      delPresetBtn = el('button', { className: 'tb-btn', title: 'Delete a saved preset', onClick: () => this._deletePreset() }, '\u2715 Del');
    }

    // Share URL
    const shareBtn = el('button', { className: 'tb-btn', title: 'Copy a shareable link with your current setup', onClick: () => this._shareURL() }, '\u2197 Share');

    this.toolbarEl.append(
      playBtn,
      el('div', { className: 'tb-sep' }),
      presetSel,
      el('div', { className: 'tb-sep' }),
      modeSel,
      el('div', { className: 'tb-sep' }),
      sideBtn,
      saveBtn,
    );
    if (delPresetBtn) this.toolbarEl.appendChild(delPresetBtn);
    this.toolbarEl.append(shareBtn);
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
    const masterSec = this._section('OUTPUT', tip('output'), null, [
      slider('Master Volume', state.masterVolume, 0, 1, 0.01, (v) => {
        setState({ masterVolume: v });
      }, tip('masterVolume')),
      slider('Font Size', state.visual.fontSize, 8, 24, 1, (v) => {
        setState(s => ({ visual: { ...s.visual, fontSize: v } }));
        this.visual.setFontSize(v);
      }, tip('fontSize')),
      slider('Sensitivity', state.visual.sensitivity ?? 1, 0.1, 5, 0.1, (v) => {
        track('sensitivity', { value: v });
        setState(s => ({ visual: { ...s.visual, sensitivity: v } }));
      }, tip('sensitivity')),
      slider('Color React', state.visual.colorReact ?? 0, 0, 2, 0.1, (v) => {
        track('color-react', { value: v });
        setState(s => ({ visual: { ...s.visual, colorReact: v } }));
      }, tip('colorReact')),
      selectInput('Visual', MODE_NAMES, state.visual.mode, (v) => {
        track('visual-mode', { mode: v });
        setState(s => ({ visual: { ...s.visual, mode: v } }));
        this._renderToolbar();
      }, TIPS),
    ]);

    // ─── SOURCES ─────────────────────────────
    const sourceItems = state.sources.map((src, i) => {
      const row = el('div', { className: 'rack-item' });
      const header = el('div', {
        className: `rack-item-header${state.ui.selectedNode?.id === src.id ? ' selected' : ''}`,
        title: tip(src.type),
        onClick: () => {
          track('select-source', { type: src.type });
          setState(s => ({ ui: { ...s.ui, selectedNode: { type: 'source', id: src.id }, panelVisible: true } }));
          this._renderPanel();
        },
      });
      header.append(
        el('span', { className: 'rack-item-name' }, `${src.type.toUpperCase()}`),
        el('button', {
          className: `rack-mini-btn${src.mute ? ' active' : ''}`,
          title: 'Mute this source',
          onClick: (e) => { e.stopPropagation(); this._toggleSourceProp(i, 'mute'); },
        }, 'M'),
        el('button', {
          className: `rack-mini-btn${src.solo ? ' active' : ''}`,
          title: 'Solo — mute all other sources',
          onClick: (e) => { e.stopPropagation(); this._toggleSourceProp(i, 'solo'); },
        }, 'S'),
        el('button', {
          className: 'rack-mini-btn del',
          title: 'Remove this source',
          onClick: (e) => { e.stopPropagation(); this._removeSource(i); },
        }, '\u2715'),
      );
      row.appendChild(header);
      return row;
    });

    const addSourceBtn = el('button', { className: 'rack-add-btn', title: 'Add a new audio source', onClick: () => this._addSource() }, '+ Add Source');
    const sourcesSec = this._section('SOURCES', tip('sources'), addSourceBtn, sourceItems);

    // ─── EFFECTS ─────────────────────────────
    const effectItems = state.effects.map((fx, i) => {
      const row = el('div', { className: 'rack-item' });
      const header = el('div', {
        className: `rack-item-header${state.ui.selectedNode?.id === fx.id ? ' selected' : ''}`,
        title: tip(fx.type),
        onClick: () => {
          track('select-effect', { type: fx.type });
          setState(s => ({ ui: { ...s.ui, selectedNode: { type: 'effect', id: fx.id }, panelVisible: true } }));
          this._renderPanel();
        },
      });
      header.append(
        el('span', { className: 'rack-item-name' }, fx.type.toUpperCase()),
        el('button', {
          className: `rack-mini-btn${!fx.enabled ? ' active' : ''}`,
          title: 'Toggle this effect on/off',
          onClick: (e) => { e.stopPropagation(); this._toggleEffect(i); },
        }, fx.enabled ? 'ON' : 'OFF'),
        el('button', {
          className: 'rack-mini-btn del',
          title: 'Remove this effect',
          onClick: (e) => { e.stopPropagation(); this._removeEffect(i); },
        }, '\u2715'),
      );
      row.appendChild(header);
      return row;
    });

    const addEffectBtn = el('button', { className: 'rack-add-btn', title: 'Add a new effect to the chain', onClick: () => this._addEffect() }, '+ Add Effect');
    const effectsSec = this._section('EFFECTS', tip('effects'), addEffectBtn, effectItems);

    // ─── LFOs ────────────────────────────────
    const lfoItems = state.lfos.map((lfo, i) => {
      const row = el('div', { className: 'rack-item' });
      const header = el('div', {
        className: `rack-item-header${state.ui.selectedNode?.id === lfo.id ? ' selected' : ''}`,
        title: 'Low Frequency Oscillator — automatically moves EQ frequencies over time',
        onClick: () => {
          track('select-lfo', { shape: lfo.shape });
          setState(s => ({ ui: { ...s.ui, selectedNode: { type: 'lfo', id: lfo.id }, panelVisible: true } }));
          this._renderPanel();
        },
      });
      header.append(
        el('span', { className: 'rack-item-name' }, `LFO ${i + 1}: ${lfo.shape}`),
        el('button', {
          className: 'rack-mini-btn del',
          title: 'Remove this LFO',
          onClick: (e) => { e.stopPropagation(); this._removeLFO(i); },
        }, '\u2715'),
      );
      row.appendChild(header);
      return row;
    });

    const addLFOBtn = el('button', { className: 'rack-add-btn', title: 'Add a modulation source', onClick: () => this._addLFO() }, '+ Add LFO');
    const lfosSec = this._section('MODULATION', tip('modulation'), addLFOBtn, lfoItems);

    this.sidebarEl.append(masterSec, sourcesSec, effectsSec, lfosSec);
  }

  _section(title, tooltip, addBtn, children) {
    const sec = el('div', { className: 'sidebar-section' });
    const header = el('div', { className: 'section-header' });
    if (tooltip) header.title = tooltip;
    const collapsed = this._collapsedSections[title] || false;
    const arrow = el('span', { className: 'section-arrow' }, collapsed ? '\u25B6' : '\u25BC');
    const label = el('span', {}, ` ${title}`);
    const left = el('span', { className: 'section-toggle' });
    left.append(arrow, label);
    left.style.cursor = 'pointer';
    left.addEventListener('click', () => {
      this._collapsedSections[title] = !this._collapsedSections[title];
      track('section-toggle', { section: title, collapsed: this._collapsedSections[title] });
      this._renderSidebar();
    });
    header.appendChild(left);
    if (addBtn) header.appendChild(addBtn);
    sec.appendChild(header);

    if (!collapsed) {
      const body = el('div', { className: 'section-body' });
      children.forEach(c => body.appendChild(c));
      sec.appendChild(body);
    }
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

    // Close button
    const closeBtn = el('button', {
      className: 'panel-close',
      title: 'Close this panel',
      onClick: () => {
        track('close-panel');
        this._closePanel();
        this._renderSidebar();
      },
    }, '\u2715');
    this.panelEl.appendChild(closeBtn);

    const { type, id } = state.ui.selectedNode;

    if (type === 'source') {
      const idx = state.sources.findIndex(s => s.id === id);
      if (idx === -1) { this._closePanel(); return; }
      const src = state.sources[idx];
      this._renderSourcePanel(src, idx);
    } else if (type === 'effect') {
      const idx = state.effects.findIndex(f => f.id === id);
      if (idx === -1) { this._closePanel(); return; }
      const fx = state.effects[idx];
      this._renderEffectPanel(fx, idx);
    } else if (type === 'lfo') {
      const idx = state.lfos.findIndex(l => l.id === id);
      if (idx === -1) { this._closePanel(); return; }
      const lfo = state.lfos[idx];
      this._renderLFOPanel(lfo, idx);
    }
  }

  _closePanel() {
    setState(s => ({ ui: { ...s.ui, panelVisible: false, selectedNode: null } }));
    this.panelEl.innerHTML = '';
    this.panelEl.classList.remove('visible');
  }

  _renderSourcePanel(src, idx) {
    const grid = el('div', { className: 'panel-grid' });
    grid.appendChild(el('div', { className: 'panel-title' }, `SOURCE: ${src.type.toUpperCase()}`));

    const sourceTooltips = {};
    ALL_SOURCE_TYPES.forEach(t => { sourceTooltips[t] = tip(t); });
    grid.appendChild(selectInput('Type', ALL_SOURCE_TYPES, src.type, (v) => {
      track('change-source-type', { from: src.type, to: v });
      const params = v === 'binaural' ? { baseFrequency: 200, beatFrequency: 10 }
        : OSC_TYPES.includes(v) ? { frequency: 220, detune: 0 } : {};
      const volume = v === 'mic' ? 0 : 0.5;
      this._updateSource(idx, { type: v, volume, params });
      this.audio.rebuild();
      this._renderSidebar();
      this._renderPanel();
    }, sourceTooltips));

    grid.appendChild(slider('Volume', src.volume, 0, 1, 0.01, (v) => {
      this._updateSource(idx, { volume: v });
      this.audio.updateSource(src.id, { volume: v });
    }, src.type === 'mic' ? 'Monitor level — keep at 0 to avoid feedback, increase only with headphones' : tip('volume')));

    grid.appendChild(slider('Pan', src.pan, -1, 1, 0.01, (v) => {
      this._updateSource(idx, { pan: v });
      this.audio.updateSource(src.id, { pan: v });
    }, tip('pan')));

    if (OSC_TYPES.includes(src.type)) {
      grid.appendChild(slider('Frequency', src.params.frequency || 220, 20, 2000, 1, (v) => {
        this._updateSourceParam(idx, 'frequency', v);
        this.audio.updateSource(src.id, { frequency: v });
      }, tip('frequency')));
      grid.appendChild(slider('Detune', src.params.detune || 0, -100, 100, 1, (v) => {
        this._updateSourceParam(idx, 'detune', v);
        this.audio.updateSource(src.id, { detune: v });
      }, tip('detune')));
    }

    if (src.type === 'binaural') {
      grid.appendChild(slider('Base Freq', src.params.baseFrequency || 200, 50, 500, 1, (v) => {
        this._updateSourceParam(idx, 'baseFrequency', v);
        this.audio.updateSource(src.id, { baseFrequency: v });
      }, tip('baseFrequency')));
      grid.appendChild(slider('Beat Freq (Hz)', src.params.beatFrequency || 10, 1, 40, 0.5, (v) => {
        this._updateSourceParam(idx, 'beatFrequency', v);
        this.audio.updateSource(src.id, { beatFrequency: v });
      }, tip('beatFrequency')));
    }

    if (src.type === 'mic') {
      const note = el('div', { className: 'panel-note' }, 'Mic feeds visuals only. Volume = monitor level (keep at 0 unless using headphones).');
      grid.appendChild(note);
    }

    this.panelEl.appendChild(grid);
  }

  _renderEffectPanel(fx, idx) {
    const grid = el('div', { className: 'panel-grid' });
    grid.appendChild(el('div', { className: 'panel-title', title: tip(fx.type) }, `EFFECT: ${fx.type.toUpperCase()}`));

    const effectTooltips = {};
    EFFECT_TYPES.forEach(t => { effectTooltips[t] = tip(t); });
    grid.appendChild(selectInput('Type', EFFECT_TYPES, fx.type, (v) => {
      track('change-effect-type', { from: fx.type, to: v });
      const defaults = {
        eq: { bands: [{ frequency: 1000, Q: 1, gain: 0, type: 'peaking' }] },
        reverb: { decay: 3, dampening: 3000, wet: 0.5 },
        delay: { time: 0.3, feedback: 0.3, filterFreq: 5000, wet: 0.4, pingPong: false },
        compressor: { threshold: -24, ratio: 4, attack: 0.003, release: 0.25, knee: 6 },
        distortion: { amount: 0.3, curve: 'soft', wet: 0.5 },
        chorus: { rate: 0.3, depth: 0.005, delayTime: 0.015, wet: 0.5 },
        bitcrusher: { bits: 8, reduction: 1, wet: 0.5 },
      };
      setState(s => {
        const effects = [...s.effects];
        effects[idx] = { ...effects[idx], type: v, params: defaults[v] };
        return { effects };
      });
      this.audio.rebuild();
      this._renderSidebar();
      this._renderPanel();
    }, effectTooltips));

    switch (fx.type) {
      case 'eq':
        (fx.params.bands || []).forEach((band, bi) => {
          const bandHeader = el('div', { className: 'panel-subtitle', style: 'display:flex;justify-content:space-between;align-items:center' });
          bandHeader.appendChild(el('span', {}, `Band ${bi + 1}`));
          bandHeader.appendChild(el('button', {
            className: 'rack-mini-btn del',
            title: 'Remove this EQ band',
            onClick: () => {
              track('remove-eq-band', { band: bi });
              const bands = [...(fx.params.bands || [])];
              bands.splice(bi, 1);
              this._updateEffectParams(idx, { bands });
              this.audio.rebuild();
              this._renderPanel();
            },
          }, '\u2715'));
          grid.appendChild(bandHeader);
          const filterTooltips = {};
          ['peaking','lowshelf','highshelf','lowpass','highpass','notch','bandpass','allpass'].forEach(t => { filterTooltips[t] = tip(t); });
          grid.appendChild(selectInput('Type', ['peaking', 'lowshelf', 'highshelf', 'lowpass', 'highpass', 'notch', 'bandpass', 'allpass'], band.type || 'peaking', (v) => {
            track('change-eq-band-type', { type: v, band: bi });
            this._updateBand(idx, bi, 'type', v);
          }, filterTooltips));
          grid.appendChild(slider('Frequency', band.frequency, 20, 20000, 1, (v) => {
            this._updateBand(idx, bi, 'frequency', v);
          }, tip('eq_freq')));
          grid.appendChild(slider('Q', band.Q, 0.1, 18, 0.1, (v) => {
            this._updateBand(idx, bi, 'Q', v);
          }, tip('Q')));
          grid.appendChild(slider('Gain (dB)', band.gain, -24, 24, 0.5, (v) => {
            this._updateBand(idx, bi, 'gain', v);
          }, tip('gain_db')));
        });
        grid.appendChild(el('button', { className: 'rack-add-btn', title: 'Add another EQ band', onClick: () => {
          const bands = [...(fx.params.bands || []), { frequency: 1000, Q: 1, gain: 0, type: 'peaking' }];
          track('add-eq-band', { total: bands.length });
          this._updateEffectParams(idx, { bands });
          this.audio.rebuild();
          this._renderPanel();
        }}, '+ Add Band'));
        break;

      case 'reverb':
        grid.appendChild(slider('Decay', fx.params.decay || 3, 0.1, 12, 0.1, (v) => {
          this._updateEffectParams(idx, { decay: v });
          this.audio.updateEffect(fx.id, { decay: v });
        }, tip('decay')));
        grid.appendChild(slider('Dampening', fx.params.dampening || 3000, 200, 15000, 100, (v) => {
          this._updateEffectParams(idx, { dampening: v });
          this.audio.updateEffect(fx.id, { dampening: v });
        }, tip('dampening')));
        grid.appendChild(slider('Dry/Wet', fx.params.wet ?? 0.5, 0, 1, 0.01, (v) => {
          this._updateEffectParams(idx, { wet: v });
          this.audio.updateEffect(fx.id, { wet: v });
        }, tip('wet')));
        break;

      case 'delay':
        grid.appendChild(slider('Time (s)', fx.params.time || 0.3, 0.01, 2, 0.01, (v) => {
          this._updateEffectParams(idx, { time: v });
          this.audio.updateEffect(fx.id, { time: v });
        }, tip('time')));
        grid.appendChild(slider('Feedback', fx.params.feedback || 0.3, 0, 0.95, 0.01, (v) => {
          this._updateEffectParams(idx, { feedback: v });
          this.audio.updateEffect(fx.id, { feedback: v });
        }, tip('feedback')));
        grid.appendChild(slider('Filter (Hz)', fx.params.filterFreq || 5000, 200, 15000, 100, (v) => {
          this._updateEffectParams(idx, { filterFreq: v });
          this.audio.updateEffect(fx.id, { filterFreq: v });
        }, tip('filterFreq')));
        grid.appendChild(slider('Dry/Wet', fx.params.wet ?? 0.4, 0, 1, 0.01, (v) => {
          this._updateEffectParams(idx, { wet: v });
          this.audio.updateEffect(fx.id, { wet: v });
        }, tip('wet')));
        break;

      case 'compressor':
        grid.appendChild(slider('Threshold (dB)', fx.params.threshold ?? -24, -60, 0, 1, (v) => {
          this._updateEffectParams(idx, { threshold: v });
          this.audio.updateEffect(fx.id, { threshold: v });
        }, tip('threshold')));
        grid.appendChild(slider('Ratio', fx.params.ratio ?? 4, 1, 20, 0.5, (v) => {
          this._updateEffectParams(idx, { ratio: v });
          this.audio.updateEffect(fx.id, { ratio: v });
        }, tip('ratio')));
        grid.appendChild(slider('Attack (s)', fx.params.attack ?? 0.003, 0, 0.5, 0.001, (v) => {
          this._updateEffectParams(idx, { attack: v });
          this.audio.updateEffect(fx.id, { attack: v });
        }, tip('attack')));
        grid.appendChild(slider('Release (s)', fx.params.release ?? 0.25, 0.01, 2, 0.01, (v) => {
          this._updateEffectParams(idx, { release: v });
          this.audio.updateEffect(fx.id, { release: v });
        }, tip('release')));
        grid.appendChild(slider('Knee', fx.params.knee ?? 6, 0, 40, 1, (v) => {
          this._updateEffectParams(idx, { knee: v });
          this.audio.updateEffect(fx.id, { knee: v });
        }, tip('knee')));
        break;

      case 'distortion': {
        grid.appendChild(slider('Amount', fx.params.amount || 0.5, 0, 1, 0.01, (v) => {
          this._updateEffectParams(idx, { amount: v });
          this.audio.updateEffect(fx.id, { amount: v, curve: fx.params.curve });
        }, tip('amount')));
        const curveTooltips = {};
        ['soft','hard','tube','foldback'].forEach(t => { curveTooltips[t] = tip(t); });
        grid.appendChild(selectInput('Curve', ['soft', 'hard', 'tube', 'foldback'], fx.params.curve || 'soft', (v) => {
          track('change-distortion-curve', { curve: v });
          this._updateEffectParams(idx, { curve: v });
          this.audio.updateEffect(fx.id, { amount: fx.params.amount, curve: v });
        }, curveTooltips));
        grid.appendChild(slider('Dry/Wet', fx.params.wet ?? 0.5, 0, 1, 0.01, (v) => {
          this._updateEffectParams(idx, { wet: v });
          this.audio.updateEffect(fx.id, { wet: v });
        }, tip('wet')));
        break;
      }

      case 'chorus':
        grid.appendChild(slider('Rate (Hz)', fx.params.rate || 0.3, 0.01, 5, 0.01, (v) => {
          this._updateEffectParams(idx, { rate: v });
        }, tip('rate_chorus')));
        grid.appendChild(slider('Depth', fx.params.depth || 0.005, 0.001, 0.02, 0.001, (v) => {
          this._updateEffectParams(idx, { depth: v });
        }, tip('depth_chorus')));
        grid.appendChild(slider('Delay (s)', fx.params.delayTime || 0.015, 0.001, 0.05, 0.001, (v) => {
          this._updateEffectParams(idx, { delayTime: v });
        }, tip('delayTime')));
        grid.appendChild(slider('Dry/Wet', fx.params.wet ?? 0.5, 0, 1, 0.01, (v) => {
          this._updateEffectParams(idx, { wet: v });
          this.audio.updateEffect(fx.id, { wet: v });
        }, tip('wet')));
        break;

      case 'bitcrusher':
        grid.appendChild(slider('Bits', fx.params.bits || 8, 1, 16, 1, (v) => {
          this._updateEffectParams(idx, { bits: v });
          this.audio.updateEffect(fx.id, { bits: v });
        }, tip('bits')));
        grid.appendChild(slider('Sample Reduction', fx.params.reduction || 1, 1, 50, 1, (v) => {
          this._updateEffectParams(idx, { reduction: v });
          this.audio.updateEffect(fx.id, { reduction: v });
        }, tip('reduction')));
        grid.appendChild(slider('Dry/Wet', fx.params.wet ?? 0.5, 0, 1, 0.01, (v) => {
          this._updateEffectParams(idx, { wet: v });
          this.audio.updateEffect(fx.id, { wet: v });
        }, tip('wet')));
        break;
    }

    this.panelEl.appendChild(grid);
  }

  _renderLFOPanel(lfo, idx) {
    const grid = el('div', { className: 'panel-grid' });
    grid.appendChild(el('div', { className: 'panel-title' }, `LFO ${idx + 1}`));

    const shapeTooltips = {
      sine: 'Smooth, natural oscillation', triangle: 'Linear ramp up and down',
      saw: 'Rising ramp with sudden drop', square: 'Switches between two values',
      random: 'Sample & Hold — random value each cycle',
    };
    grid.appendChild(selectInput('Shape', LFO_SHAPES, lfo.shape, (v) => {
      track('change-lfo-shape', { shape: v });
      this._updateLFO(idx, { shape: v });
      this._renderSidebar();
    }, shapeTooltips));

    grid.appendChild(slider('Rate', lfo.rate, 0.01, 5, 0.01, (v) => {
      this._updateLFO(idx, { rate: v });
    }, tip('lfo_rate')));

    grid.appendChild(slider('Depth', lfo.depth, 0, 1, 0.01, (v) => {
      this._updateLFO(idx, { depth: v });
    }, tip('lfo_depth')));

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
    const newVal = !getState().sources[idx][prop];
    track(`source-${prop}`, { type: getState().sources[idx].type, enabled: newVal });
    setState(s => {
      const sources = [...s.sources];
      sources[idx] = { ...sources[idx], [prop]: !sources[idx][prop] };
      return { sources };
    });
    this.audio.updateRouting();
    this._renderSidebar();
  }

  _addSource() {
    setState(s => ({
      sources: [...s.sources, { id: createId(), type: 'brown', volume: 0.5, pan: 0, mute: false, solo: false, params: {} }],
    }));
    track('add-source', { type: 'brown' });
    this.audio.rebuild();
    this._renderSidebar();
  }

  _removeSource(idx) {
    const src = getState().sources[idx];
    track('remove-source', { type: src?.type });
    setState(s => {
      const sources = [...s.sources];
      sources.splice(idx, 1);
      return { sources };
    });
    this.audio.rebuild();
    this._renderSidebar();
    this._renderPanel();
  }

  _toggleEffect(idx) {
    const fx = getState().effects[idx];
    track('toggle-effect', { type: fx.type, enabled: !fx.enabled });
    setState(s => {
      const effects = [...s.effects];
      effects[idx] = { ...effects[idx], enabled: !effects[idx].enabled };
      return { effects };
    });
    this.audio.updateRouting();
    this._renderSidebar();
  }

  _removeEffect(idx) {
    const fx = getState().effects[idx];
    track('remove-effect', { type: fx?.type });
    setState(s => {
      const effects = [...s.effects];
      effects.splice(idx, 1);
      return { effects };
    });
    this.audio.rebuild();
    this._renderSidebar();
    this._renderPanel();
  }

  _addEffect(type = null) {
    if (!type) {
      // Show inline picker
      this._showEffectPicker();
      return;
    }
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
    track('add-effect', { type });
    this.audio.rebuild();
    this._renderSidebar();
  }

  _showEffectPicker() {
    const sel = el('select', { className: 'rack-add-btn', style: 'width:100%;margin-top:5px' });
    sel.appendChild(el('option', { value: '' }, '-- Choose Effect --'));
    EFFECT_TYPES.forEach(t => {
      const o = el('option', { value: t }, t.toUpperCase());
      o.title = tip(t);
      sel.appendChild(o);
    });
    sel.addEventListener('change', () => {
      if (sel.value) this._addEffect(sel.value);
    });
    // Find the effects section body by looking for the header with "EFFECTS"
    const headers = this.sidebarEl.querySelectorAll('.section-header');
    for (const h of headers) {
      if (h.textContent.includes('EFFECTS')) {
        const body = h.nextElementSibling;
        if (body && body.classList.contains('section-body')) {
          body.appendChild(sel);
          sel.focus();
          return;
        }
      }
    }
  }

  _updateEffectParams(idx, paramUpdates) {
    setState(s => {
      const effects = [...s.effects];
      effects[idx] = { ...effects[idx], params: { ...effects[idx].params, ...paramUpdates } };
      return { effects };
    });
  }

  _updateBand(fxIdx, bandIdx, key, value) {
    const fxId = getState().effects[fxIdx].id;
    setState(s => {
      const effects = [...s.effects];
      const fx = { ...effects[fxIdx] };
      const bands = [...fx.params.bands];
      bands[bandIdx] = { ...bands[bandIdx], [key]: value };
      fx.params = { ...fx.params, bands };
      effects[fxIdx] = fx;
      return { effects };
    });
    if (key === 'type') {
      this.audio.rebuild(); // filter type change needs new node
    } else {
      this.audio.updateEQBand(fxId, bandIdx, { [key]: value });
    }
  }

  _addLFO() {
    setState(s => ({
      lfos: [...s.lfos, { id: createId(), shape: 'sine', rate: 0.5, depth: 0.5 }],
    }));
    track('add-lfo');
    this._renderSidebar();
  }

  _removeLFO(idx) {
    track('remove-lfo');
    setState(s => {
      const lfos = [...s.lfos];
      lfos.splice(idx, 1);
      return { lfos };
    });
    this._renderSidebar();
    this._renderPanel();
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
      track('play');
      if (this.hintEl) this.hintEl.style.opacity = '0';
    } else {
      await this.audio.stop();
      setState({ playing: false });
      track('pause');
    }
    this._renderToolbar();
  }

  _toggleSidebar() {
    const willOpen = !getState().ui.sidebarVisible;
    setState(s => ({ ui: { ...s.ui, sidebarVisible: willOpen } }));
    track('sidebar', { action: willOpen ? 'open' : 'close' });
    this._renderSidebar();
    this._renderToolbar();
  }

  _toggleUI() {
    const state = getState();
    const visible = !state.ui.uiVisible;
    setState(s => ({
      ui: { ...s.ui, uiVisible: visible, sidebarVisible: false, panelVisible: false },
    }));
    track('toggle-ui', { visible });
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
    const presetName = type === 'factory' ? FACTORY_PRESETS[idx].name : loadUserPresets()[idx]?.name;
    track('load-preset', { type, name: presetName });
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
    track('save-preset', { name });
    this._renderToolbar();
  }

  _deletePreset() {
    const presets = loadUserPresets();
    if (presets.length === 0) return;
    const names = presets.map((p, i) => `${i + 1}. ${p.name}`).join('\n');
    const input = prompt(`Delete which preset?\n${names}\n\nEnter number:`);
    if (!input) return;
    const idx = parseInt(input) - 1;
    if (idx >= 0 && idx < presets.length) {
      track('delete-preset', { name: presets[idx].name });
      deleteUserPreset(idx);
      this._renderToolbar();
    }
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
    track('share-url');
    navigator.clipboard.writeText(url).then(() => {
      const btn = this.toolbarEl.querySelector('.tb-btn:last-child');
      if (btn) { btn.textContent = '\u2713 Copied!'; setTimeout(() => { btn.textContent = '\u2197 Share'; }, 1500); }
    }).catch(() => {
      prompt('Share URL:', url);
    });
  }

  loadFromURLIfPresent() {
    const data = loadFromURL();
    if (!data) return;
    track('load-from-url');
    setState(s => ({
      ...data,
      playing: s.playing,
      ui: s.ui,
    }));
    if (data.visual?.fontSize) this.visual.setFontSize(data.visual.fontSize);
    if (this.audio.ready) this.audio.rebuild();
    this._renderToolbar();
    this._renderSidebar();
    history.replaceState(null, '', window.location.pathname);
  }

  // ─── KEYBOARD ─────────────────────────────────────────────
  _bindKeys() {
    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        track('keyboard', { key: 'space' });
        this._togglePlay();
      }
      if (e.code === 'KeyH') {
        track('keyboard', { key: 'h' });
        this._toggleUI();
      }
    });

    // Click canvas to start
    document.querySelector('canvas').addEventListener('click', () => {
      if (!getState().playing) {
        track('canvas-click-start');
        this._togglePlay();
      }
    });
  }
}
