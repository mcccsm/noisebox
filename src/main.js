import { initState, getState } from './state.js';
import { AudioEngine } from './audio/engine.js';
import { VisualEngine } from './visual/engine.js';
import { UI } from './ui/index.js';
import './styles.css';

// Init state
initState();

// Expose getState for visual engine (avoids circular imports)
window.__noisebox_getState = getState;

// Create engines
const canvas = document.getElementById('c');
const audio = new AudioEngine();
const visual = new VisualEngine(canvas, audio);
const ui = new UI(audio, visual);

// Start
visual.start();
ui.init();
ui.loadFromURLIfPresent();
