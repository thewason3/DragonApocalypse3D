const DEFAULT_ACTS = [
  {
    id: 'sea',
    name: 'Emergencia del Mar',
    shortName: 'Mar',
    icon: '🌊',
    subtitle: 'El dragón oriental despierta rompiendo el océano',
  },
  {
    id: 'cities',
    name: 'Vuelo sobre Ciudades',
    shortName: 'Ciudades',
    icon: '🏙️',
    subtitle: 'Sobrevuela continentes y observa las metrópolis iluminadas',
  },
  {
    id: 'fireball',
    name: 'Bola de Fuego',
    shortName: 'Fuego',
    icon: '🔥',
    subtitle: 'Abre sus fauces y absorbe una esfera solar incandescente',
  },
  {
    id: 'explosion',
    name: 'Explosión Planetaria',
    shortName: 'Explosión',
    icon: '💥',
    subtitle: 'Desata el poder solar y hace estallar la Tierra',
  },
  {
    id: 'epilogue',
    name: 'Epílogo Cósmico',
    shortName: 'Epílogo',
    icon: '✨',
    subtitle: 'El dragón reina entre los restos ardientes del planeta',
  },
];

const STYLE_ID = 'dragon-apocalypse-ui-styles';

const UI_CSS = `
#ui-root {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 20;
  font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  color: #eef3ff;
  user-select: none;
  -webkit-user-select: none;
}

#ui-root *, #ui-root *::before, #ui-root *::after {
  box-sizing: border-box;
}

.da-interactive {
  pointer-events: auto;
}

.da-glass {
  background: linear-gradient(155deg, rgba(11, 16, 30, 0.78), rgba(6, 9, 18, 0.68));
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow: 0 10px 34px rgba(0, 0, 0, 0.48), inset 0 1px 0 rgba(255, 255, 255, 0.08);
}

/* Top-Left Brand + Act Banner */
.da-top-left {
  position: absolute;
  top: 18px;
  left: 20px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  max-width: min(390px, calc(100vw - 40px));
}

.da-brand-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.da-brand-badge {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  padding: 7px 14px;
  border-radius: 999px;
  letter-spacing: 0.12em;
  font-size: 11px;
  font-weight: 800;
  text-transform: uppercase;
  color: #f8fafc;
}

.da-brand-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: radial-gradient(circle, #ffe08a 0%, #ff6a00 65%, #b91c1c 100%);
  box-shadow: 0 0 10px rgba(255, 122, 26, 0.95);
  flex-shrink: 0;
}

.da-brand-title {
  background: linear-gradient(90deg, #ffffff 0%, #ffd29d 55%, #ff8a3d 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.da-help-btn {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(11, 16, 30, 0.76);
  backdrop-filter: blur(12px);
  color: #dbe7ff;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.16s ease, border-color 0.16s ease, background 0.16s ease, color 0.16s ease;
}

.da-help-btn:hover,
.da-help-btn.is-active {
  border-color: rgba(255, 148, 66, 0.7);
  background: rgba(255, 115, 28, 0.22);
  color: #fff;
  transform: translateY(-1px);
}

.da-act-card {
  padding: 10px 14px;
  border-radius: 14px;
  display: flex;
  align-items: center;
  gap: 11px;
  max-width: 100%;
  transition: border-color 0.25s ease;
}

.da-act-icon {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.09);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 19px;
  flex-shrink: 0;
}

.da-act-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.da-act-kicker {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: #ff9c4a;
}

.da-act-name {
  font-size: 15px;
  font-weight: 700;
  color: #ffffff;
  line-height: 1.2;
}

.da-act-subtitle {
  font-size: 12px;
  color: rgba(219, 231, 255, 0.76);
  line-height: 1.32;
}

/* Controls Help Popover */
.da-help-popover {
  margin-top: 2px;
  width: 310px;
  max-width: calc(100vw - 40px);
  padding: 12px 14px;
  border-radius: 14px;
  display: none;
  flex-direction: column;
  gap: 8px;
}

.da-help-popover.is-open {
  display: flex;
}

.da-help-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: #ffb56b;
  padding-bottom: 6px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.09);
}

.da-help-close {
  background: none;
  border: none;
  color: rgba(255, 255, 255, 0.65);
  cursor: pointer;
  font-size: 14px;
  line-height: 1;
  padding: 2px 4px;
}

.da-help-close:hover {
  color: #fff;
}

.da-help-list {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 6px 12px;
  align-items: center;
  font-size: 12px;
}

.da-kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 2px 6px;
  border-radius: 6px;
  font-size: 10.5px;
  font-weight: 700;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  background: rgba(255, 255, 255, 0.09);
  border: 1px solid rgba(255, 255, 255, 0.16);
  color: #f8fafc;
  white-space: nowrap;
}

.da-help-desc {
  color: rgba(226, 236, 255, 0.85);
}

/* Top-Right Toolbar & Stats */
.da-top-right {
  position: absolute;
  top: 18px;
  right: 20px;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  max-width: calc(100vw - 40px);
}

.da-toolbar {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: center;
  gap: 6px;
  padding: 6px;
  border-radius: 14px;
}

.da-btn {
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.05);
  color: #e6efff;
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  padding: 6px 10px;
  border-radius: 9px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease, transform 0.12s ease;
}

.da-btn:hover {
  background: rgba(255, 255, 255, 0.12);
  border-color: rgba(255, 255, 255, 0.24);
  color: #ffffff;
}

.da-btn:active {
  transform: scale(0.97);
}

.da-btn.is-accent {
  background: linear-gradient(135deg, rgba(255, 118, 28, 0.28), rgba(255, 68, 0, 0.18));
  border-color: rgba(255, 146, 66, 0.55);
  color: #fff6ed;
}

.da-btn.is-cyan {
  background: linear-gradient(135deg, rgba(56, 217, 255, 0.22), rgba(14, 165, 233, 0.14));
  border-color: rgba(56, 217, 255, 0.48);
  color: #e6fbff;
}

.da-btn.is-hidden {
  display: none;
}

.da-btn-key {
  font-size: 10px;
  font-weight: 700;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.35);
  border: 1px solid rgba(255, 255, 255, 0.15);
  color: rgba(255, 255, 255, 0.8);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.da-fps-pill {
  font-variant-numeric: tabular-nums;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11.5px;
}

.da-stats-panel {
  display: none;
  padding: 10px 14px;
  border-radius: 12px;
  min-width: 196px;
}

.da-stats-panel.is-open {
  display: block;
}

.da-stats-grid {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 5px 16px;
  font-size: 11.5px;
}

.da-stats-label {
  color: rgba(203, 218, 245, 0.72);
}

.da-stats-val {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
  font-weight: 700;
  color: #7ee7ff;
  text-align: right;
}

/* Bottom-Center Director Timeline Bar */
.da-bottom-bar {
  position: absolute;
  left: 50%;
  bottom: 18px;
  transform: translateX(-50%);
  width: min(760px, calc(100vw - 28px));
  padding: 11px 14px 10px;
  border-radius: 18px;
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.da-timeline-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.da-play-btn {
  height: 34px;
  min-width: 44px;
  padding: 0 11px;
  border-radius: 10px;
  border: 1px solid rgba(255, 148, 66, 0.5);
  background: linear-gradient(135deg, rgba(255, 122, 26, 0.34), rgba(234, 88, 12, 0.22));
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  flex-shrink: 0;
  transition: background 0.15s ease, transform 0.12s ease, box-shadow 0.15s ease;
}

.da-play-btn:hover {
  background: linear-gradient(135deg, rgba(255, 136, 46, 0.5), rgba(234, 88, 12, 0.36));
  box-shadow: 0 0 16px rgba(255, 122, 26, 0.35);
}

.da-play-btn:active {
  transform: scale(0.96);
}

.da-slider-wrap {
  position: relative;
  flex: 1;
  display: flex;
  align-items: center;
  height: 24px;
}

.da-slider {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 6px;
  border-radius: 999px;
  outline: none;
  cursor: pointer;
  background: linear-gradient(
    90deg,
    #38d9ff 0%,
    #ff8c2b calc(var(--progress, 0%) * 0.7),
    #ff4d1a var(--progress, 0%),
    rgba(255, 255, 255, 0.14) var(--progress, 0%),
    rgba(255, 255, 255, 0.14) 100%
  );
  box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.45);
}

.da-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 15px;
  height: 15px;
  border-radius: 50%;
  background: #ffffff;
  border: 2px solid #ff8c2b;
  box-shadow: 0 0 12px rgba(255, 130, 38, 0.9);
  cursor: pointer;
  transition: transform 0.12s ease;
}

.da-slider::-webkit-slider-thumb:hover {
  transform: scale(1.18);
}

.da-slider::-moz-range-thumb {
  width: 15px;
  height: 15px;
  border-radius: 50%;
  background: #ffffff;
  border: 2px solid #ff8c2b;
  box-shadow: 0 0 12px rgba(255, 130, 38, 0.9);
  cursor: pointer;
}

.da-time-display {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
  font-size: 12px;
  font-weight: 600;
  color: rgba(235, 243, 255, 0.88);
  white-space: nowrap;
  flex-shrink: 0;
  min-width: 84px;
  text-align: right;
}

.da-acts-row {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 6px;
}

.da-act-pill {
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.09);
  background: rgba(255, 255, 255, 0.04);
  color: rgba(226, 236, 255, 0.8);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 600;
  padding: 6px 8px;
  border-radius: 10px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: background 0.16s ease, border-color 0.16s ease, color 0.16s ease, box-shadow 0.16s ease;
}

.da-act-pill:hover {
  background: rgba(255, 255, 255, 0.11);
  border-color: rgba(255, 255, 255, 0.22);
  color: #ffffff;
}

.da-act-pill.is-active {
  background: linear-gradient(135deg, rgba(255, 122, 26, 0.34), rgba(56, 217, 255, 0.16));
  border-color: rgba(255, 154, 71, 0.72);
  color: #ffffff;
  box-shadow: 0 0 16px rgba(255, 118, 28, 0.28);
}

.da-act-num {
  font-size: 10px;
  font-weight: 800;
  opacity: 0.72;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

@media (max-width: 720px) {
  .da-top-left {
    top: 12px;
    left: 12px;
  }
  .da-top-right {
    top: 12px;
    right: 12px;
  }
  .da-act-subtitle {
    display: none;
  }
  .da-acts-row {
    gap: 4px;
  }
  .da-act-pill {
    padding: 5px 4px;
    font-size: 10.5px;
  }
}
`;

function formatTime(sec) {
  const safe = Number.isFinite(sec) ? Math.max(0, Math.floor(sec)) : 0;
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function isolatePointerEvents(el) {
  const stop = (e) => e.stopPropagation();
  const events = ['pointerdown', 'mousedown', 'touchstart', 'wheel'];
  for (const evt of events) {
    el.addEventListener(evt, stop, { passive: evt === 'wheel' || evt === 'touchstart' });
  }
  return () => {
    for (const evt of events) {
      el.removeEventListener(evt, stop);
    }
  };
}

/**
 * Creates the dark-glass cinematic HUD & Director Timeline UI in Spanish.
 *
 * @param {object} callbacks
 * @param {Array} [callbacks.acts]
 * @param {(t: number) => void} [callbacks.onSeek]
 * @param {(actIndex: number) => void} [callbacks.onJumpAct]
 * @param {() => void} [callbacks.onTogglePlay]
 * @param {() => void} [callbacks.onCycleSpeed]
 * @param {() => void} [callbacks.onToggleDirector]
 * @param {() => void} [callbacks.onToggleFreeSubmode]
 * @param {() => void} [callbacks.onToggleQuality]
 * @param {() => void} [callbacks.onReset]
 */
export function createUI(callbacks = {}) {
  const {
    acts = DEFAULT_ACTS,
    onSeek,
    onJumpAct,
    onTogglePlay,
    onCycleSpeed,
    onToggleDirector,
    onToggleFreeSubmode,
    onToggleQuality,
    onReset,
  } = callbacks;

  const actList = Array.isArray(acts) && acts.length > 0 ? acts : DEFAULT_ACTS;

  // Inject scoped stylesheet
  let styleEl = document.getElementById(STYLE_ID);
  let createdStyle = false;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = STYLE_ID;
    styleEl.textContent = UI_CSS;
    document.head.appendChild(styleEl);
    createdStyle = true;
  }

  // Reuse or create #ui-root
  let root = document.getElementById('ui-root');
  let createdRoot = false;
  if (!root) {
    root = document.createElement('div');
    root.id = 'ui-root';
    document.body.appendChild(root);
    createdRoot = true;
  } else {
    root.innerHTML = '';
  }

  const cleanups = [];

  // -------------------------------------------------------------------------
  // TOP-LEFT: Brand badge + ? Help Popover + Active Act Banner
  // -------------------------------------------------------------------------
  const topLeft = document.createElement('div');
  topLeft.className = 'da-top-left';

  const brandRow = document.createElement('div');
  brandRow.className = 'da-brand-row da-interactive';

  const brandBadge = document.createElement('div');
  brandBadge.className = 'da-brand-badge da-glass';
  brandBadge.innerHTML = `<span class="da-brand-dot"></span><span class="da-brand-title">DRAGON APOCALYPSE 3D</span>`;

  const helpBtn = document.createElement('button');
  helpBtn.type = 'button';
  helpBtn.className = 'da-help-btn';
  helpBtn.textContent = '?';
  helpBtn.title = 'Controles y atajos';
  helpBtn.setAttribute('aria-label', 'Mostrar ayuda de controles');

  brandRow.append(brandBadge, helpBtn);

  const actCard = document.createElement('div');
  actCard.className = 'da-act-card da-glass';
  actCard.innerHTML = `
    <div class="da-act-icon" data-role="act-icon">🌊</div>
    <div class="da-act-meta">
      <div class="da-act-kicker" data-role="act-kicker">ACTO 1 / ${actList.length}</div>
      <div class="da-act-name" data-role="act-name"></div>
      <div class="da-act-subtitle" data-role="act-subtitle"></div>
    </div>
  `;

  const helpPopover = document.createElement('div');
  helpPopover.className = 'da-help-popover da-glass da-interactive';
  helpPopover.innerHTML = `
    <div class="da-help-header">
      <span>Controles</span>
      <button type="button" class="da-help-close" aria-label="Cerrar">✕</button>
    </div>
    <div class="da-help-list">
      <span class="da-kbd">Espacio / P</span><span class="da-help-desc">Reproducir / Pausar</span>
      <span class="da-kbd">C</span><span class="da-help-desc">Cámara Director / Libre</span>
      <span class="da-kbd">F</span><span class="da-help-desc">Alternar Órbita / Vuelo Libre</span>
      <span class="da-kbd">1–5</span><span class="da-help-desc">Saltar al acto seleccionado</span>
      <span class="da-kbd">R</span><span class="da-help-desc">Reiniciar secuencia y cámara</span>
      <span class="da-kbd">WASD</span><span class="da-help-desc">Mover cámara libre (+ Shift turbo)</span>
      <span class="da-kbd">Drag</span><span class="da-help-desc">Rotar vista / Rueda para zoom</span>
    </div>
  `;

  topLeft.append(brandRow, actCard, helpPopover);
  cleanups.push(isolatePointerEvents(brandRow));
  cleanups.push(isolatePointerEvents(helpPopover));

  // -------------------------------------------------------------------------
  // TOP-RIGHT: Compact Toolbar + Stats Panel
  // -------------------------------------------------------------------------
  const topRight = document.createElement('div');
  topRight.className = 'da-top-right';

  const toolbar = document.createElement('div');
  toolbar.className = 'da-toolbar da-glass da-interactive';

  const cameraBtn = document.createElement('button');
  cameraBtn.type = 'button';
  cameraBtn.className = 'da-btn is-accent';
  cameraBtn.title = 'Alternar entre Cámara Director y Modo Libre (C)';

  const submodeBtn = document.createElement('button');
  submodeBtn.type = 'button';
  submodeBtn.className = 'da-btn is-cyan is-hidden';
  submodeBtn.title = 'Cambiar entre Órbita Libre y Vuelo Libre (F)';

  const speedBtn = document.createElement('button');
  speedBtn.type = 'button';
  speedBtn.className = 'da-btn';
  speedBtn.title = 'Cambiar velocidad de reproducción';

  const qualityBtn = document.createElement('button');
  qualityBtn.type = 'button';
  qualityBtn.className = 'da-btn';
  qualityBtn.title = 'Alternar calidad gráfica y bloom';

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'da-btn';
  resetBtn.title = 'Reiniciar secuencia desde el inicio (R)';
  resetBtn.innerHTML = `<span class="da-btn-key">R</span><span>Reiniciar</span>`;

  const statsBtn = document.createElement('button');
  statsBtn.type = 'button';
  statsBtn.className = 'da-btn da-fps-pill';
  statsBtn.title = 'Mostrar / ocultar estadísticas de rendimiento';
  statsBtn.textContent = '-- FPS';

  toolbar.append(cameraBtn, submodeBtn, speedBtn, qualityBtn, resetBtn, statsBtn);

  const statsPanel = document.createElement('div');
  statsPanel.className = 'da-stats-panel da-glass da-interactive';
  statsPanel.innerHTML = `
    <div class="da-stats-grid">
      <span class="da-stats-label">FPS</span><span class="da-stats-val" data-stat="fps">--</span>
      <span class="da-stats-label">Frame ms</span><span class="da-stats-val" data-stat="frameMs">--</span>
      <span class="da-stats-label">Draw Calls</span><span class="da-stats-val" data-stat="drawCalls">--</span>
      <span class="da-stats-label">Triangles</span><span class="da-stats-val" data-stat="triangles">--</span>
    </div>
  `;

  topRight.append(toolbar, statsPanel);
  cleanups.push(isolatePointerEvents(toolbar));
  cleanups.push(isolatePointerEvents(statsPanel));

  // -------------------------------------------------------------------------
  // BOTTOM-CENTER: Director Timeline Bar
  // -------------------------------------------------------------------------
  const bottomBar = document.createElement('div');
  bottomBar.className = 'da-bottom-bar da-glass da-interactive';

  const timelineRow = document.createElement('div');
  timelineRow.className = 'da-timeline-row';

  const playBtn = document.createElement('button');
  playBtn.type = 'button';
  playBtn.className = 'da-play-btn';
  playBtn.title = 'Reproducir / Pausar (Espacio o P)';

  const sliderWrap = document.createElement('div');
  sliderWrap.className = 'da-slider-wrap';

  const slider = document.createElement('input');
  slider.type = 'range';
  slider.className = 'da-slider';
  slider.min = '0';
  slider.max = '1000';
  slider.step = '1';
  slider.value = '0';
  slider.setAttribute('aria-label', 'Línea de tiempo de la secuencia');
  sliderWrap.appendChild(slider);

  const timeDisplay = document.createElement('div');
  timeDisplay.className = 'da-time-display';
  timeDisplay.textContent = '00:00 / 00:36';

  timelineRow.append(playBtn, sliderWrap, timeDisplay);

  const actsRow = document.createElement('div');
  actsRow.className = 'da-acts-row';

  const actButtons = actList.map((act, index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'da-act-pill';
    btn.title = `${index + 1}. ${act.name || act.shortName || ''}`;
    const shortLabel = act.shortName || act.name || `Acto ${index + 1}`;
    const icon = act.icon || '';
    btn.innerHTML = `<span class="da-act-num">${index + 1}</span><span>${icon}</span><span>${shortLabel}</span>`;
    btn.addEventListener('click', () => {
      btn.blur();
      if (typeof onJumpAct === 'function') onJumpAct(index);
    });
    actsRow.appendChild(btn);
    return btn;
  });

  bottomBar.append(timelineRow, actsRow);
  cleanups.push(isolatePointerEvents(bottomBar));

  root.append(topLeft, topRight, bottomBar);

  // Cached element references
  const actIconEl = actCard.querySelector('[data-role="act-icon"]');
  const actKickerEl = actCard.querySelector('[data-role="act-kicker"]');
  const actNameEl = actCard.querySelector('[data-role="act-name"]');
  const actSubtitleEl = actCard.querySelector('[data-role="act-subtitle"]');
  const helpCloseBtn = helpPopover.querySelector('.da-help-close');

  const statFpsEl = statsPanel.querySelector('[data-stat="fps"]');
  const statFrameMsEl = statsPanel.querySelector('[data-stat="frameMs"]');
  const statDrawCallsEl = statsPanel.querySelector('[data-stat="drawCalls"]');
  const statTrianglesEl = statsPanel.querySelector('[data-stat="triangles"]');

  // Internal UI state
  let isScrubbing = false;
  let helpOpen = false;
  let statsOpen = false;
  let currentActIndex = -1;

  // Wire interactive controls
  function setHelpOpen(open) {
    helpOpen = Boolean(open);
    helpPopover.classList.toggle('is-open', helpOpen);
    helpBtn.classList.toggle('is-active', helpOpen);
  }

  helpBtn.addEventListener('click', () => {
    helpBtn.blur();
    setHelpOpen(!helpOpen);
  });

  helpCloseBtn.addEventListener('click', () => {
    setHelpOpen(false);
  });

  cameraBtn.addEventListener('click', () => {
    cameraBtn.blur();
    if (typeof onToggleDirector === 'function') onToggleDirector();
  });

  submodeBtn.addEventListener('click', () => {
    submodeBtn.blur();
    if (typeof onToggleFreeSubmode === 'function') onToggleFreeSubmode();
  });

  speedBtn.addEventListener('click', () => {
    speedBtn.blur();
    if (typeof onCycleSpeed === 'function') onCycleSpeed();
  });

  qualityBtn.addEventListener('click', () => {
    qualityBtn.blur();
    if (typeof onToggleQuality === 'function') onToggleQuality();
  });

  resetBtn.addEventListener('click', () => {
    resetBtn.blur();
    if (typeof onReset === 'function') onReset();
  });

  statsBtn.addEventListener('click', () => {
    statsBtn.blur();
    statsOpen = !statsOpen;
    statsPanel.classList.toggle('is-open', statsOpen);
    statsBtn.classList.toggle('is-cyan', statsOpen);
  });

  playBtn.addEventListener('click', () => {
    playBtn.blur();
    if (typeof onTogglePlay === 'function') onTogglePlay();
  });

  // Scrubbing handlers
  const startScrub = () => {
    isScrubbing = true;
  };
  const endScrub = () => {
    isScrubbing = false;
  };

  slider.addEventListener('pointerdown', startScrub);
  slider.addEventListener('mousedown', startScrub);
  slider.addEventListener('touchstart', startScrub, { passive: true });
  window.addEventListener('pointerup', endScrub);
  window.addEventListener('mouseup', endScrub);
  window.addEventListener('touchend', endScrub);
  slider.addEventListener('change', endScrub);

  slider.addEventListener('input', () => {
    const val = Number(slider.value) || 0;
    const t = Math.min(1, Math.max(0, val / 1000));
    slider.style.setProperty('--progress', `${(t * 100).toFixed(2)}%`);
    if (typeof onSeek === 'function') onSeek(t);
  });

  cleanups.push(() => {
    window.removeEventListener('pointerup', endScrub);
    window.removeEventListener('mouseup', endScrub);
    window.removeEventListener('touchend', endScrub);
  });

  // -------------------------------------------------------------------------
  // Public Handle Methods
  // -------------------------------------------------------------------------
  function setAct(actIndex) {
    const idx = Math.min(actList.length - 1, Math.max(0, Number(actIndex) || 0));
    if (idx === currentActIndex) return;
    currentActIndex = idx;

    const act = actList[idx];
    actIconEl.textContent = act.icon || '✨';
    actKickerEl.textContent = `ACTO ${idx + 1} / ${actList.length}`;
    actNameEl.textContent = act.name || act.shortName || `Acto ${idx + 1}`;
    actSubtitleEl.textContent = act.subtitle || '';

    for (let i = 0; i < actButtons.length; i++) {
      actButtons[i].classList.toggle('is-active', i === idx);
    }
  }

  function setProgress(t, currentSec, totalSec) {
    const clamped = Number.isFinite(t) ? Math.min(1, Math.max(0, t)) : 0;
    if (!isScrubbing) {
      slider.value = String(Math.round(clamped * 1000));
      slider.style.setProperty('--progress', `${(clamped * 100).toFixed(2)}%`);
    }
    timeDisplay.textContent = `${formatTime(currentSec)} / ${formatTime(totalSec)}`;
  }

  function setPlaying(playing) {
    const isPlaying = Boolean(playing);
    playBtn.innerHTML = isPlaying
      ? `<span>⏸</span><span class="da-btn-key">P</span>`
      : `<span>▶</span><span class="da-btn-key">P</span>`;
    playBtn.setAttribute('aria-label', isPlaying ? 'Pausar' : 'Reproducir');
  }

  function setSpeed(speed) {
    const s = Number(speed) || 1;
    const label = s < 1 ? `${s}x Lenta` : '1x';
    speedBtn.innerHTML = `<span>⏱</span><span>${label}</span>`;
    speedBtn.classList.toggle('is-accent', s < 1);
  }

  function setCameraMode(mode) {
    if (mode === 'orbit') {
      cameraBtn.innerHTML = `<span class="da-btn-key">C</span><span>Órbita Libre</span>`;
      cameraBtn.classList.remove('is-accent');
      cameraBtn.classList.add('is-cyan');
      submodeBtn.classList.remove('is-hidden');
      submodeBtn.innerHTML = `<span class="da-btn-key">F</span><span>Órbita</span>`;
    } else if (mode === 'fly') {
      cameraBtn.innerHTML = `<span class="da-btn-key">C</span><span>Vuelo Libre</span>`;
      cameraBtn.classList.remove('is-accent');
      cameraBtn.classList.add('is-cyan');
      submodeBtn.classList.remove('is-hidden');
      submodeBtn.innerHTML = `<span class="da-btn-key">F</span><span>Vuelo</span>`;
    } else {
      cameraBtn.innerHTML = `<span class="da-btn-key">C</span><span>Director</span>`;
      cameraBtn.classList.add('is-accent');
      cameraBtn.classList.remove('is-cyan');
      submodeBtn.classList.add('is-hidden');
    }
  }

  function setQuality(quality) {
    const isPerf = quality === 'performance';
    qualityBtn.innerHTML = isPerf
      ? `<span>⚡</span><span>Calidad: Rendimiento</span>`
      : `<span>✦</span><span>Calidad: Alta</span>`;
    qualityBtn.classList.toggle('is-accent', !isPerf);
  }

  function updateStats(fps, frameMs, drawCalls, triangles) {
    const fpsNum = Number(fps);
    const frameMsNum = Number(frameMs);
    const drawNum = Number(drawCalls);
    const triNum = Number(triangles);

    const fpsText = Number.isFinite(fpsNum) ? String(Math.round(fpsNum)) : '--';
    statsBtn.textContent = `${fpsText} FPS`;

    if (statsOpen) {
      statFpsEl.textContent = fpsText;
      statFrameMsEl.textContent = Number.isFinite(frameMsNum) ? `${frameMsNum.toFixed(1)} ms` : '--';
      statDrawCallsEl.textContent = Number.isFinite(drawNum) ? String(Math.round(drawNum)) : '--';
      statTrianglesEl.textContent = Number.isFinite(triNum)
        ? Math.round(triNum).toLocaleString('es-ES')
        : '--';
    }
  }

  function dispose() {
    for (const fn of cleanups) fn();
    cleanups.length = 0;
    if (createdRoot && root && root.parentNode) {
      root.parentNode.removeChild(root);
    } else if (root) {
      root.innerHTML = '';
    }
    if (createdStyle && styleEl && styleEl.parentNode) {
      styleEl.parentNode.removeChild(styleEl);
    }
  }

  // Initialize defaults
  setAct(0);
  setProgress(0, 0, 36);
  setPlaying(true);
  setSpeed(1);
  setCameraMode('director');
  setQuality('high');

  return {
    setAct,
    setProgress,
    setPlaying,
    setSpeed,
    setCameraMode,
    setQuality,
    updateStats,
    dispose,
  };
}
