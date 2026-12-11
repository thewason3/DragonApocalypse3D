import * as THREE from 'three';

export const SEQUENCE_DURATION = 36;

export const EARTH_RADIUS = 18;
export const EMERGE_DIR = new THREE.Vector3(0.25, 0.72, 0.65).normalize();
export const EMERGE_POS = EMERGE_DIR.clone().multiplyScalar(EARTH_RADIUS);

export const CITY_DIRS = [
  new THREE.Vector3(0.62, 0.54, 0.57).normalize(),
  new THREE.Vector3(0.84, 0.18, -0.51).normalize(),
  new THREE.Vector3(-0.56, 0.58, 0.59).normalize(),
  new THREE.Vector3(-0.74, -0.22, 0.63).normalize(),
];

export const FIREBALL_ORIGIN = new THREE.Vector3(0, 33, 18);

export const ACTS = [
  {
    id: 'sea',
    name: 'Emergencia del Mar',
    shortName: 'Mar',
    icon: '🌊',
    subtitle: 'El dragón oriental despierta rompiendo el océano',
    start: 0.0,
    end: 0.20,
  },
  {
    id: 'cities',
    name: 'Vuelo sobre Ciudades',
    shortName: 'Ciudades',
    icon: '🏙️',
    subtitle: 'Sobrevuela continentes y observa las metrópolis iluminadas',
    start: 0.20,
    end: 0.45,
  },
  {
    id: 'fireball',
    name: 'Bola de Fuego',
    shortName: 'Fuego',
    icon: '🔥',
    subtitle: 'Abre sus fauces y absorbe una esfera solar incandescente',
    start: 0.45,
    end: 0.68,
  },
  {
    id: 'explosion',
    name: 'Explosión Planetaria',
    shortName: 'Explosión',
    icon: '💥',
    subtitle: 'Lanza la bola de fuego contra la Tierra y hace estallar el planeta',
    start: 0.68,
    end: 0.90,
  },
  {
    id: 'epilogue',
    name: 'Epílogo Cósmico',
    shortName: 'Epílogo',
    icon: '✨',
    subtitle: 'El dragón reina entre los restos ardientes del planeta',
    start: 0.90,
    end: 1.00,
  },
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Helper to build a CatmullRomCurve3 keyed by explicit parameter `u` values,
 * enabling zero-allocation exact landmark timing via sample(u, outVec).
 */
function createKeyedCurve(keyframes) {
  const us = keyframes.map((k) => k.u);
  const pts = keyframes.map((k) => k.p);
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
  const maxSeg = pts.length - 1;
  const uMin = us[0];
  const uMax = us[maxSeg];

  function sample(u, outVec) {
    const uc = clamp(u, uMin, uMax);
    let idx = 0;
    for (let i = 0; i < maxSeg; i++) {
      if (uc <= us[i + 1]) {
        idx = i;
        break;
      }
      idx = i;
    }
    const u0 = us[idx];
    const u1 = us[idx + 1];
    const frac = u1 > u0 ? (uc - u0) / (u1 - u0) : 0;
    const s = clamp01((idx + frac) / maxSeg);
    return curve.getPoint(s, outVec);
  }

  return { curve, sample };
}

export function createSequenceController() {
  // Precompute 3D city surface positions (on Earth) and flyby positions (low altitude)
  const citySurfacePositions = CITY_DIRS.map((d) => d.clone().multiplyScalar(EARTH_RADIUS));
  const cityFlybyPositions = CITY_DIRS.map((d, idx) =>
    d.clone().multiplyScalar(idx === 1 ? 21.8 : 21.4)
  );
  const cityActTimes = [0.22, 0.29, 0.37, 0.44];

  // Local sea-level tangent basis at EMERGE_POS for true ocean-horizon framing in Act 1
  const seaUp = EMERGE_DIR.clone();
  const seaEast = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), seaUp).normalize();
  const seaNorth = new THREE.Vector3().crossVectors(seaUp, seaEast).normalize();

  function seaPoint(eastOff, northOff, altAboveSea) {
    return EMERGE_POS.clone()
      .addScaledVector(seaEast, eastOff)
      .addScaledVector(seaNorth, northOff)
      .addScaledVector(seaUp, altAboveSea);
  }

  // =========================================================================
  // 1. Dragon Flight Path (28 waypoints spanning u in [-0.08, 1.05])
  // =========================================================================
  const dragonWaypoints = [
    // Born deep inside Earth's ocean prior to breach
    { u: -0.08, p: EMERGE_DIR.clone().multiplyScalar(7.0) },
    { u: -0.04, p: EMERGE_DIR.clone().multiplyScalar(11.8) },
    { u: 0.00, p: EMERGE_DIR.clone().multiplyScalar(15.6) },
    // Act 1: Dramatic vertical breach straight out of the ocean waves (0.00..0.20)
    { u: 0.04, p: seaPoint(0.0, 0.0, 0.9) },
    { u: 0.09, p: seaPoint(0.6, 0.4, 4.4) },
    { u: 0.14, p: seaPoint(2.6, 1.2, 6.2) },
    { u: 0.18, p: seaPoint(5.4, 1.8, 5.2) },
    // Act 2: Low-Altitude World Tour looking down at 3D Cities (0.20..0.45)
    { u: 0.22, p: cityFlybyPositions[0].clone() },
    { u: 0.26, p: new THREE.Vector3(20.6, 7.6, 2.2) },
    { u: 0.29, p: cityFlybyPositions[1].clone() },
    { u: 0.33, p: new THREE.Vector3(4.0, 16.8, -13.8) },
    { u: 0.37, p: cityFlybyPositions[2].clone() },
    { u: 0.41, p: new THREE.Vector3(-16.2, 4.4, 14.6) },
    { u: 0.44, p: cityFlybyPositions[3].clone() },
    // Act 3: Ascend into Deep Space & Swallow the Solar Fireball (0.45..0.68)
    { u: 0.48, p: new THREE.Vector3(-18.5, 12.2, 18.5) },
    { u: 0.52, p: new THREE.Vector3(-12.5, 26.8, 19.6) },
    { u: 0.56, p: new THREE.Vector3(-6.8, 33.4, 19.6) },
    { u: 0.60, p: new THREE.Vector3(-4.6, 34.4, 22.4) },
    { u: 0.64, p: new THREE.Vector3(-2.0, 32.6, 24.8) },
    { u: 0.67, p: new THREE.Vector3(1.8, 30.2, 26.0) },
    // Act 4: Launch the Fireball at Earth & Planetary Explosion (0.68..0.90)
    { u: 0.70, p: new THREE.Vector3(4.0, 28.0, 26.0) },
    { u: 0.74, p: new THREE.Vector3(4.8, 27.2, 26.8) },
    { u: 0.78, p: new THREE.Vector3(14.5, 25.0, 29.2) },
    { u: 0.84, p: new THREE.Vector3(28.5, 18.5, 22.0) },
    { u: 0.90, p: new THREE.Vector3(32.0, 12.0, -4.0) },
    // Act 5: Cosmic Epilogue (0.90..1.05)
    { u: 0.95, p: new THREE.Vector3(18.0, 18.5, -24.0) },
    { u: 1.00, p: new THREE.Vector3(-4.0, 22.0, -22.0) },
    { u: 1.05, p: new THREE.Vector3(-18.0, 20.0, -10.0) },
  ];

  const dragonPath = createKeyedCurve(dragonWaypoints);

  // =========================================================================
  // 2. Director Camera Position & Target Curves
  //    Act 1 sits RIGHT ABOVE THE 3D OCEAN WAVES so the sea fills the frame!
  // =========================================================================
  const camPosCurve = createKeyedCurve([
    // Act 1: Looking slightly down across the rolling 3D ocean waves at the dragon breach!
    { u: 0.00, p: seaPoint(3.6, -4.2, 2.4) },
    { u: 0.08, p: seaPoint(5.0, -4.4, 3.2) },
    { u: 0.15, p: seaPoint(7.4, -3.6, 4.4) },
    // Act 2: Low-altitude chase flying closely over Earth's glowing 3D cities
    { u: 0.22, p: new THREE.Vector3(19.2, 13.8, 16.4) },
    { u: 0.29, p: new THREE.Vector3(27.5, 9.2, -14.2) },
    { u: 0.37, p: new THREE.Vector3(-14.2, 20.4, 18.5) },
    { u: 0.44, p: new THREE.Vector3(-24.5, 2.5, 21.8) },
    // Act 3: Climbing into space — dramatic side framing of fireball inhalation
    { u: 0.50, p: new THREE.Vector3(-24.0, 32.0, 34.0) },
    { u: 0.58, p: new THREE.Vector3(-14.0, 38.5, 37.5) },
    { u: 0.65, p: new THREE.Vector3(14.0, 39.5, 38.5) },
    // Act 4: Wide epic framing of Fireball Launch + Impact + Planetary Explosion
    { u: 0.70, p: new THREE.Vector3(26.0, 34.0, 48.0) },
    { u: 0.76, p: new THREE.Vector3(32.0, 30.0, 54.0) },
    { u: 0.84, p: new THREE.Vector3(46.0, 26.0, 56.0) },
    // Act 5: Majestic cosmic pull-back
    { u: 0.92, p: new THREE.Vector3(56.0, 30.0, 34.0) },
    { u: 1.00, p: new THREE.Vector3(34.0, 34.0, -56.0) },
  ]);

  const camTargetCurve = createKeyedCurve([
    // Act 1: Aimed right at the foaming sea breach so ocean waves fill the lower half of the frame
    { u: 0.00, p: seaPoint(0.0, 0.0, 0.35) },
    { u: 0.08, p: seaPoint(0.5, 0.3, 1.8) },
    { u: 0.15, p: seaPoint(2.6, 0.9, 3.0) },
    // Act 2: Framing dragon + illuminated 3D skyscrapers on Earth's horizon
    { u: 0.22, p: new THREE.Vector3(11.6, 10.2, 10.6) },
    { u: 0.29, p: new THREE.Vector3(16.2, 3.6, -9.6) },
    { u: 0.37, p: new THREE.Vector3(-10.2, 11.0, 10.8) },
    { u: 0.44, p: new THREE.Vector3(-14.0, -3.2, 12.0) },
    // Act 3: Midpoint between dragon jaws and solar fireball
    { u: 0.50, p: new THREE.Vector3(-6.0, 27.5, 18.5) },
    { u: 0.58, p: new THREE.Vector3(-2.5, 33.2, 19.5) },
    { u: 0.65, p: new THREE.Vector3(-0.5, 31.8, 22.0) },
    // Act 4: Framing dragon launching fireball into Earth + explosion center
    { u: 0.70, p: new THREE.Vector3(2.0, 14.0, 12.0) },
    { u: 0.76, p: new THREE.Vector3(1.5, 6.0, 4.0) },
    { u: 0.84, p: new THREE.Vector3(6.0, 5.0, 2.0) },
    // Act 5: Center of cosmic debris & triumphant dragon
    { u: 0.92, p: new THREE.Vector3(8.0, 8.0, -4.0) },
    { u: 1.00, p: new THREE.Vector3(0.0, 10.0, -6.0) },
  ]);

  // =========================================================================
  // 3. Reused State Object & Scratch Vectors (Zero per-frame allocations!)
  // =========================================================================
  const _origin = new THREE.Vector3(0, 0, 0);
  const _worldUp = new THREE.Vector3(0, 1, 0);
  const _headPos = new THREE.Vector3();
  const _lookTargetVec = new THREE.Vector3();
  const _lightColorStart = new THREE.Color();
  const _lightColorEnd = new THREE.Color();
  const _lightColorMix = new THREE.Color();

  const state = {
    actIndex: 0,
    dragon: {
      jawOpen: 0.15,
      fireCharge: 0,
      lookTarget: null,
      waveAmp: 0.75,
    },
    earth: {
      crackProgress: 0,
      burnProgress: 0,
      shatterProgress: 0,
      emergeRipple: 0,
      earthVisible: true,
    },
    fireball: {
      visible: false,
      position: FIREBALL_ORIGIN.clone(),
      scale: 0.1,
      intensity: 0,
      stretchToMouth: 0,
    },
    effects: {
      waterSpray: 0,
      emergePosition: EMERGE_POS.clone(),
      fireSuction: 0,
      fireballPos: FIREBALL_ORIGIN.clone(),
      mouthPos: new THREE.Vector3(),
      beamIntensity: 0,
      explosionProgress: 0,
      lightPosition: EMERGE_POS.clone(),
      lightColorHex: 0x22d8ff,
      lightIntensity: 1.5,
    },
    camera: {
      position: new THREE.Vector3(),
      target: new THREE.Vector3(),
      up: seaUp.clone(),
      shake: 0,
    },
  };

  function sampleDragonPath(u, outVec) {
    return dragonPath.sample(u, outVec);
  }

  function evaluate(rawT, mouthPos) {
    const t = clamp01(rawT);

    // Current dragon head position fallback
    dragonPath.sample(t, _headPos);
    if (mouthPos) {
      state.effects.mouthPos.copy(mouthPos);
    } else {
      state.effects.mouthPos.copy(_headPos);
    }

    // --- Act Index ---
    let actIndex = 4;
    for (let i = 0; i < ACTS.length; i++) {
      if (t < ACTS[i].end || i === ACTS.length - 1) {
        actIndex = i;
        break;
      }
    }
    state.actIndex = actIndex;

    // --- Dragon State ---
    if (t < 0.20) {
      // Act 1: Ocean emergence
      state.dragon.jawOpen = lerp(0.15, 0.08, smoothstep(0.16, 0.20, t));
      state.dragon.fireCharge = lerp(0.0, 0.05, smoothstep(0.17, 0.20, t));
      state.dragon.lookTarget = null;
      state.dragon.waveAmp = 0.85;
    } else if (t < 0.45) {
      // Act 2: Low-orbit city flyby — visibly look down at the nearest upcoming city
      state.dragon.jawOpen = 0.08;
      state.dragon.fireCharge = 0.05;
      state.dragon.waveAmp = 0.65;

      let chosenCity = 0;
      for (let i = 0; i < cityActTimes.length; i++) {
        if (t <= cityActTimes[i] + 0.025) {
          chosenCity = i;
          break;
        }
        chosenCity = i;
      }
      _lookTargetVec.copy(citySurfacePositions[chosenCity]);
      state.dragon.lookTarget = _lookTargetVec;
    } else if (t < 0.68) {
      // Act 3: High orbit & fireball inhalation
      const openRamp = smoothstep(0.46, 0.55, t);
      const endEase = smoothstep(0.65, 0.68, t);
      state.dragon.jawOpen = lerp(lerp(0.08, 0.95, openRamp), 0.85, endEase);
      state.dragon.fireCharge = lerp(0.05, 1.0, smoothstep(0.49, 0.66, t));
      _lookTargetVec.copy(FIREBALL_ORIGIN);
      state.dragon.lookTarget = _lookTargetVec;
      state.dragon.waveAmp = lerp(0.65, 0.42, smoothstep(0.46, 0.56, t));
    } else if (t < 0.90) {
      // Act 4: Solar beam discharge & planetary explosion
      if (t < 0.76) {
        state.dragon.jawOpen = 0.85;
        state.dragon.fireCharge = 0.92 + 0.08 * Math.sin(t * 140.0);
        state.dragon.waveAmp = 0.38;
      } else {
        state.dragon.jawOpen = lerp(0.85, 0.30, smoothstep(0.76, 0.82, t));
        state.dragon.fireCharge = lerp(1.0, 0.85, smoothstep(0.78, 0.90, t));
        state.dragon.waveAmp = lerp(0.42, 0.72, smoothstep(0.76, 0.86, t));
      }
      _lookTargetVec.copy(_origin);
      state.dragon.lookTarget = _lookTargetVec;
    } else {
      // Act 5: Cosmic epilogue
      state.dragon.jawOpen = lerp(0.30, 0.15, smoothstep(0.90, 0.94, t));
      state.dragon.fireCharge = lerp(0.85, 0.45, smoothstep(0.90, 1.00, t));
      _lookTargetVec.copy(_origin);
      state.dragon.lookTarget = _lookTargetVec;
      state.dragon.waveAmp = 0.75;
    }

    // --- Earth State ---
    state.earth.earthVisible = t < 0.76;
    state.earth.crackProgress = smoothstep(0.68, 0.76, t);
    state.earth.burnProgress = smoothstep(0.66, 0.76, t);
    state.earth.shatterProgress = smoothstep(0.73, 0.76, t);
    state.earth.emergeRipple =
      smoothstep(0.02, 0.06, t) * (1.0 - smoothstep(0.11, 0.20, t));

    // --- Fireball State ---
    // Act 3 (0.44..0.675): Fireball appears in space & gets swallowed into dragon's mouth
    // Act 4 (0.685..0.762): Dragon LAUNCHES the supercharged fireball straight into Earth!
    const fbInhale = t >= 0.44 && t <= 0.675;
    const fbLaunch = t >= 0.685 && t <= 0.762;
    state.fireball.visible = fbInhale || fbLaunch;

    if (fbInhale) {
      if (t <= 0.53) {
        const grow = smoothstep(0.44, 0.52, t);
        state.fireball.position.copy(FIREBALL_ORIGIN);
        state.fireball.scale = lerp(0.1, 4.3, grow);
        state.fireball.intensity = lerp(0.2, 1.25, grow);
        state.fireball.stretchToMouth = 0;
      } else {
        const pull = smoothstep(0.53, 0.67, t);
        const pullEased = pull * pull; // accelerates dramatically into the jaws
        state.fireball.position.lerpVectors(
          FIREBALL_ORIGIN,
          state.effects.mouthPos,
          pullEased
        );
        state.fireball.scale = lerp(4.3, 0.0, pull);
        state.fireball.intensity = lerp(1.25, 1.6, smoothstep(0.53, 0.62, t)) * (1.0 - smoothstep(0.64, 0.675, t));
        state.fireball.stretchToMouth = smoothstep(0.53, 0.65, t);
      }
    } else if (fbLaunch) {
      // Launched solar projectile hurtling from dragon's open jaws into Earth's core!
      const flight = smoothstep(0.685, 0.76, t);
      const flightAccel = flight * (0.45 + 0.55 * flight);
      state.fireball.position.lerpVectors(
        state.effects.mouthPos,
        _origin,
        flightAccel
      );
      const growOut = smoothstep(0.685, 0.705, t);
      state.fireball.scale = lerp(0.8, 4.6, growOut) * lerp(1.0, 1.45, flight);
      state.fireball.intensity = lerp(1.4, 2.3, flight);
      state.fireball.stretchToMouth = 0;
    } else {
      state.fireball.position.copy(FIREBALL_ORIGIN);
      state.fireball.scale = 0;
      state.fireball.intensity = 0;
      state.fireball.stretchToMouth = 0;
    }

    // --- Effects State ---
    state.effects.emergePosition.copy(EMERGE_POS);
    state.effects.waterSpray =
      smoothstep(0.01, 0.05, t) * (1.0 - smoothstep(0.12, 0.20, t));
    state.effects.fireSuction =
      smoothstep(0.51, 0.57, t) * (1.0 - smoothstep(0.65, 0.68, t));
    state.effects.fireballPos.copy(state.fireball.position);
    state.effects.beamIntensity =
      smoothstep(0.685, 0.705, t) * (1.0 - smoothstep(0.755, 0.77, t));
    state.effects.explosionProgress =
      t < 0.76 ? 0 : clamp01((t - 0.76) / 0.24);

    // Dynamic Action Light color, position, and intensity across all 5 Acts
    if (t < 0.20) {
      state.effects.lightPosition.copy(EMERGE_POS).multiplyScalar(1.12);
      state.effects.lightColorHex = 0x22d8ff; // ocean cyan
      state.effects.lightIntensity = 1.6 + state.effects.waterSpray * 3.4;
    } else if (t < 0.45) {
      const blendIn = smoothstep(0.20, 0.25, t);
      _lightColorStart.setHex(0x22d8ff);
      _lightColorEnd.setHex(0xffc966); // golden city glow
      _lightColorMix.copy(_lightColorStart).lerp(_lightColorEnd, blendIn);
      state.effects.lightColorHex = _lightColorMix.getHex();
      state.effects.lightPosition.copy(_headPos);
      state.effects.lightIntensity = 1.85;
    } else if (t < 0.68) {
      const blendFire = smoothstep(0.45, 0.52, t);
      _lightColorStart.setHex(0xffc966);
      _lightColorEnd.setHex(0xff6600); // intense solar fire orange
      _lightColorMix.copy(_lightColorStart).lerp(_lightColorEnd, blendFire);
      state.effects.lightColorHex = _lightColorMix.getHex();
      state.effects.lightPosition.copy(state.fireball.position);
      state.effects.lightIntensity = lerp(1.9, 5.4, smoothstep(0.45, 0.60, t));
    } else if (t < 0.90) {
      state.effects.lightColorHex = t >= 0.76 && t < 0.80 ? 0xffaa44 : 0xff6600;
      if (t < 0.76) {
        // Follow the launched fireball hurtling into Earth
        state.effects.lightPosition.copy(state.fireball.position);
        state.effects.lightIntensity = 5.2 + state.effects.beamIntensity * 3.0;
      } else {
        state.effects.lightPosition.copy(_origin);
        const flashSpike = 1.0 - smoothstep(0.76, 0.82, t);
        state.effects.lightIntensity = 3.2 + flashSpike * 7.5;
      }
    } else {
      state.effects.lightPosition.copy(_origin);
      state.effects.lightColorHex = 0xff5511;
      state.effects.lightIntensity = lerp(3.2, 1.6, smoothstep(0.90, 1.00, t));
    }

    // --- Director Camera ---
    camPosCurve.sample(t, state.camera.position);
    camTargetCurve.sample(t, state.camera.target);

    // Keep ocean horizon perfectly level during Act 1, then smoothly align to cosmic up
    const toCosmicUp = smoothstep(0.16, 0.30, t);
    state.camera.up.lerpVectors(seaUp, _worldUp, toCosmicUp).normalize();

    // Subtle damped impact shake during planetary detonation (t = 0.76..0.82)
    if (t >= 0.758 && t <= 0.825) {
      const attack = smoothstep(0.758, 0.765, t);
      const decay = 1.0 - smoothstep(0.768, 0.825, t);
      state.camera.shake = attack * decay * 1.0;
    } else {
      state.camera.shake = 0;
    }

    return state;
  }

  return {
    sampleDragonPath,
    evaluate,
  };
}
