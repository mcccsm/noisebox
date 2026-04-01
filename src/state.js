// Simple reactive state with pub/sub
let _state = {};
const _listeners = new Map();
let _idCounter = 0;

export function createId() {
  return `n${++_idCounter}`;
}

export function getState() {
  return _state;
}

export function setState(updater) {
  const prev = _state;
  const patch = typeof updater === 'function' ? updater(_state) : updater;
  _state = { ..._state, ...patch };
  _listeners.forEach((fn) => fn(_state, prev));
}

export function subscribe(fn) {
  const id = Symbol();
  _listeners.set(id, fn);
  return () => _listeners.delete(id);
}

// Deep get: path like 'sources.0.volume'
export function getPath(obj, path) {
  return path.split('.').reduce((o, k) => o?.[k], obj);
}

// Deep set (immutable)
export function setPath(obj, path, value) {
  const keys = path.split('.');
  const clone = Array.isArray(obj) ? [...obj] : { ...obj };
  if (keys.length === 1) {
    clone[keys[0]] = value;
    return clone;
  }
  clone[keys[0]] = setPath(clone[keys[0]] ?? {}, keys.slice(1).join('.'), value);
  return clone;
}

export function initState() {
  _state = {
    playing: false,
    masterVolume: 0.7,

    sources: [
      { id: createId(), type: 'brown', volume: 0.5, pan: 0, mute: false, solo: false, params: {} },
    ],

    effects: [
      {
        id: createId(), type: 'eq', enabled: true,
        params: {
          bands: [
            { frequency: 200, Q: 3, gain: 8, type: 'peaking' },
            { frequency: 800, Q: 3, gain: 8, type: 'peaking' },
            { frequency: 2500, Q: 3, gain: 8, type: 'peaking' },
          ],
        },
      },
    ],

    lfos: [
      { id: createId(), shape: 'sine', rate: 0.15, depth: 1 },
    ],

    modulations: [],

    visual: {
      mode: 'waves',
      fontSize: 14,
      sensitivity: 1,
      colorReact: 0,
      mapping: {},
    },

    ui: {
      sidebarVisible: false,
      panelVisible: false,
      uiVisible: true,
      selectedNode: null,
    },
  };

  return _state;
}
