import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { createDragon } from './dragon.js';
import { createEarth } from './earth.js';
import { createFireball } from './fireball.js';
import { createSpaceAndEffects } from './effects.js';
import { ACTS, SEQUENCE_DURATION, createSequenceController } from './sequence.js';
import { createCameraControls } from './controls.js';
import { createUI } from './ui.js';

/**
 * DragonApocalypse3D — Main entry point.
 * Orchestrates the 5-act cinematic sequence (Ocean Emergence -> City Flyby ->
 * Solar Fireball Absorption -> Planetary Explosion -> Cosmic Epilogue) with
 * realistic procedural PBR assets, optional lightweight bloom, and full free-camera control.
 */
function initApp() {
  const container = document.getElementById('canvas-container');
  if (!container) {
    throw new Error('Missing #canvas-container element');
  }

  // --- Renderer ---
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    stencil: false,
  });
  let quality = 'high'; // 'high' | 'performance'
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = false;
  container.appendChild(renderer.domElement);

  // --- Scene & Camera ---
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x02040a);

  const camera = new THREE.PerspectiveCamera(
    52,
    window.innerWidth / window.innerHeight,
    0.25,
    600
  );

  // --- Lightweight Selective Bloom Composer (for 'high' quality mode) ---
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.52, // strength (subtle cinematic glow)
    0.45, // radius
    0.76  // threshold (only bright plasma, magma, atmosphere, eyes bloom)
  );
  const outputPass = new OutputPass();
  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);

  // --- Core World & Actors ---
  const spaceEffects = createSpaceAndEffects();
  scene.add(spaceEffects.group);

  const earth = createEarth();
  scene.add(earth.group);

  const fireball = createFireball();
  scene.add(fireball.group);

  const dragon = createDragon();
  scene.add(dragon.group);

  const sequence = createSequenceController();
  const controls = createCameraControls(camera, renderer.domElement);

  // --- Playback & Timeline State ---
  let progress = 0.0; // normalized [0..1]
  let playing = true;
  const speedOptions = [1, 0.5, 0.25];
  let speedIndex = 0;
  let elapsed = 0;
  let lastActIndex = -1;

  // Scratch vectors (zero per-frame allocations)
  const tmpMouthPos = new THREE.Vector3();

  function applyQuality(nextQuality) {
    quality = nextQuality;
    const dpr = quality === 'high'
      ? Math.min(window.devicePixelRatio || 1, 2)
      : Math.min(window.devicePixelRatio || 1, 1.25);
    renderer.setPixelRatio(dpr);
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
    ui.setQuality(quality);
  }

  function jumpToAct(actIndex, snapCamera = true) {
    const safeIdx = Math.max(0, Math.min(ACTS.length - 1, actIndex));
    // Jump slightly inside the act so its signature visuals are immediately visible
    const act = ACTS[safeIdx];
    progress = Math.min(act.start + 0.018, act.end - 0.01);
    const state = evaluateAndApply(0.016);
    if (snapCamera && state && state.camera) {
      controls.snapToDirector(state.camera);
    }
    ui.setAct(safeIdx);
    ui.setProgress(progress, progress * SEQUENCE_DURATION, SEQUENCE_DURATION);
  }

  function evaluateAndApply(dt) {
    // 1. Evaluate sequence using previous frame's mouth position first
    dragon.getMouthPosition(tmpMouthPos);
    const state = sequence.evaluate(progress, tmpMouthPos);

    // 2. Update dragon pose deterministically along the spline at current progress
    dragon.update(sequence.sampleDragonPath, progress, {
      jawOpen: state.dragon.jawOpen,
      fireCharge: state.dragon.fireCharge,
      lookTarget: state.dragon.lookTarget,
      waveAmp: state.dragon.waveAmp,
      elapsed,
    });

    // Refresh exact mouth position after dragon update for beam & fireball suction
    dragon.getMouthPosition(tmpMouthPos);
    state.effects.mouthPos.copy(tmpMouthPos);
    if (state.fireball.stretchToMouth) {
      state.fireball.stretchToMouth.copy(tmpMouthPos);
    }

    // 3. Update Earth, Fireball, Space & Effects
    earth.update(state.earth, dt, elapsed);
    fireball.update(state.fireball, dt, elapsed);
    spaceEffects.update(state.effects, dt, elapsed);

    if (state.actIndex !== lastActIndex) {
      lastActIndex = state.actIndex;
      ui.setAct(state.actIndex);
    }

    return state;
  }

  // --- UI ---
  const ui = createUI({
    acts: ACTS,
    onSeek: (t) => {
      progress = Math.max(0, Math.min(0.999, t));
      const state = evaluateAndApply(0.016);
      if (controls.getMode() === 'director' && state?.camera) {
        controls.snapToDirector(state.camera);
      }
      ui.setProgress(progress, progress * SEQUENCE_DURATION, SEQUENCE_DURATION);
    },
    onJumpAct: (idx) => jumpToAct(idx, true),
    onTogglePlay: () => {
      playing = !playing;
      ui.setPlaying(playing);
    },
    onCycleSpeed: () => {
      speedIndex = (speedIndex + 1) % speedOptions.length;
      ui.setSpeed(speedOptions[speedIndex]);
    },
    onToggleDirector: () => {
      controls.toggleDirector();
      ui.setCameraMode(controls.getMode());
    },
    onToggleFreeSubmode: () => {
      controls.toggleFreeSubmode();
      ui.setCameraMode(controls.getMode());
    },
    onToggleQuality: () => {
      applyQuality(quality === 'high' ? 'performance' : 'high');
    },
    onReset: () => {
      progress = 0;
      playing = true;
      ui.setPlaying(true);
      const state = evaluateAndApply(0.016);
      if (state?.camera) {
        controls.snapToDirector(state.camera);
      }
      ui.setProgress(0, 0, SEQUENCE_DURATION);
    },
  });

  // Initial pose & camera snap at Act 1
  const initialState = evaluateAndApply(0.016);
  if (initialState?.camera) {
    controls.snapToDirector(initialState.camera);
  }
  ui.setPlaying(playing);
  ui.setSpeed(speedOptions[speedIndex]);
  ui.setCameraMode(controls.getMode());
  ui.setQuality(quality);
  ui.setProgress(progress, 0, SEQUENCE_DURATION);

  // --- Keyboard Shortcuts ---
  function onKeyDown(e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
      return;
    }
    if (e.repeat) return;

    const key = e.key.toLowerCase();
    if (key >= '1' && key <= '5') {
      jumpToAct(parseInt(key, 10) - 1, true);
    } else if (key === 'p') {
      playing = !playing;
      ui.setPlaying(playing);
    } else if (key === 'c') {
      controls.toggleDirector();
      ui.setCameraMode(controls.getMode());
    } else if (key === 'f') {
      controls.toggleFreeSubmode();
      ui.setCameraMode(controls.getMode());
    } else if (key === 'r') {
      progress = 0;
      playing = true;
      ui.setPlaying(true);
      const st = evaluateAndApply(0.016);
      if (st?.camera) controls.snapToDirector(st.camera);
    } else if (key === 'q') {
      applyQuality(quality === 'high' ? 'performance' : 'high');
    }
  }
  window.addEventListener('keydown', onKeyDown);

  // --- Resize ---
  function onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const dpr = quality === 'high'
      ? Math.min(window.devicePixelRatio || 1, 2)
      : Math.min(window.devicePixelRatio || 1, 1.25);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h);
    composer.setSize(w, h);
  }
  window.addEventListener('resize', onResize);

  // --- Main Render Loop ---
  let lastTime = performance.now();
  let animId = 0;
  let fpsFrames = 0;
  let fpsAccum = 0;
  let statsTimer = 0;

  function animate(now) {
    animId = requestAnimationFrame(animate);

    const rawDt = (now - lastTime) * 0.001;
    lastTime = now;
    const dt = Math.min(rawDt, 0.05);

    const speed = speedOptions[speedIndex];
    elapsed += dt * speed;

    if (playing) {
      progress += (dt * speed) / SEQUENCE_DURATION;
      if (progress >= 1.0) {
        progress -= 1.0;
      }
    }

    const state = evaluateAndApply(dt * speed);
    controls.update(dt, elapsed, state.camera);
    ui.setProgress(progress, progress * SEQUENCE_DURATION, SEQUENCE_DURATION);

    if (quality === 'high') {
      composer.render();
    } else {
      renderer.render(scene, camera);
    }

    // Telemetry update (4x/sec)
    fpsFrames++;
    fpsAccum += rawDt;
    statsTimer += rawDt;
    if (statsTimer >= 0.25) {
      const avgFrameSec = fpsAccum / Math.max(fpsFrames, 1);
      const fps = avgFrameSec > 0 ? Math.round(1 / avgFrameSec) : 60;
      const frameMs = avgFrameSec * 1000;
      const info = renderer.info.render;
      ui.updateStats(fps, frameMs, info.calls, info.triangles);
      fpsFrames = 0;
      fpsAccum = 0;
      statsTimer = 0;
    }
  }

  animId = requestAnimationFrame(animate);

  // Cleanup on unload
  window.addEventListener('beforeunload', () => {
    cancelAnimationFrame(animId);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('resize', onResize);
    controls.dispose();
    ui.dispose();
    dragon.dispose();
    earth.dispose();
    fireball.dispose();
    spaceEffects.dispose();
    composer.dispose();
    renderer.dispose();
  });
}

initApp();
