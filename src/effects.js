import * as THREE from 'three';

const EARTH_RADIUS = 18;
const EMERGE_DIR = new THREE.Vector3(0.25, 0.72, 0.65).normalize();
const DEFAULT_EMERGE_POS = EMERGE_DIR.clone().multiplyScalar(EARTH_RADIUS);

// Deterministic PRNG (Mulberry32) so starfield & planetary debris are 100% reproducible
function createRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

// ---------------------------------------------------------------------------
// Shaders
// ---------------------------------------------------------------------------

const SKY_DOME_VERT = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_DOME_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uExplosionGlow;
  varying vec3 vWorldDir;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(
        mix(hash(i + vec3(0, 0, 0)), hash(i + vec3(1, 0, 0)), f.x),
        mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x),
        f.y
      ),
      mix(
        mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
        mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x),
        f.y
      ),
      f.z
    );
  }

  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.52;
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p = p * 2.04 + vec3(13.7, -7.3, 5.1);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);

    // Tilted galactic plane for Milky Way dust band
    vec3 galNormal = normalize(vec3(0.28, 0.84, -0.46));
    float planeDist = abs(dot(dir, galNormal));
    float band = exp(-planeDist * planeDist * 14.0);

    float n1 = fbm(dir * 3.6 + vec3(0.0, uTime * 0.004, 0.0));
    float n2 = fbm(dir * 7.8 - vec3(4.2, 1.9, uTime * 0.003));
    float dustLane = smoothstep(0.42, 0.72, fbm(dir * 6.0 + vec3(2.1, -3.4, 1.7)));

    // Deep cosmos base
    vec3 col = mix(vec3(0.008, 0.013, 0.028), vec3(0.018, 0.032, 0.068), n1);

    // Subtle deep-space nebulae
    vec3 nebBlue = vec3(0.06, 0.14, 0.34);
    vec3 nebViolet = vec3(0.16, 0.06, 0.24);
    vec3 nebGold = vec3(0.26, 0.14, 0.07);

    float nebMask = smoothstep(0.46, 0.85, n1 * 0.7 + n2 * 0.3);
    col += nebBlue * nebMask * 0.55;
    col += nebViolet * smoothstep(0.55, 0.88, n2) * 0.35;

    // Milky Way luminous band with dark cosmic dust lanes
    float milky = band * (0.35 + 0.9 * n1) * (1.0 - 0.62 * dustLane);
    col += mix(vec3(0.16, 0.22, 0.36), nebGold, smoothstep(0.35, 0.75, n2)) * milky * 0.72;

    // Faint distant star shimmer in the galactic core
    float starDust = pow(max(0.0, noise(dir * 95.0)), 14.0) * (0.4 + 0.8 * band);
    col += vec3(0.75, 0.85, 1.0) * starDust * 0.55;

    // Warm atmospheric reflection from planetary explosion
    col += vec3(0.35, 0.11, 0.03) * uExplosionGlow * (0.35 + 0.65 * n1);

    gl_FragColor = vec4(col, 1.0);
  }
`;

const STARFIELD_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  uniform float uTime;
  uniform float uPixelRatio;
  varying vec3 vColor;
  varying float vTwinkle;

  void main() {
    vColor = color;
    vTwinkle = 0.72 + 0.28 * sin(uTime * (1.4 + mod(aPhase, 2.2)) + aPhase * 6.2831);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uPixelRatio * (260.0 / max(1.0, -mvPos.z));
    gl_PointSize = clamp(gl_PointSize, 1.0, 14.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const STARFIELD_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vTwinkle;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    float core = exp(-d * d * 28.0);
    float halo = smoothstep(0.5, 0.0, d) * 0.35;
    float alpha = (core + halo) * vTwinkle;
    gl_FragColor = vec4(vColor * (1.0 + core * 0.6), alpha);
  }
`;

const PARTICLE_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  uniform float uPixelRatio;
  uniform float uScale;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vColor = color;
    vAlpha = aAlpha;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale * uPixelRatio * (180.0 / max(1.0, -mvPos.z));
    gl_PointSize = clamp(gl_PointSize, 0.0, 64.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const PARTICLE_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    if (vAlpha <= 0.002) discard;
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    float glow = pow(1.0 - d * 2.0, 2.2);
    gl_FragColor = vec4(vColor, glow * vAlpha);
  }
`;

const BEAM_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vNormal = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const BEAM_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uSpeed;
  uniform float uNoiseScale;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  float hash2(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash2(i);
    float b = hash2(i + vec2(1.0, 0.0));
    float c = hash2(i + vec2(0.0, 1.0));
    float d = hash2(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    // Scroll plasma rapidly from mouth (vUv.y = 0) toward Earth (vUv.y = 1)
    vec2 flowUv1 = vec2(vUv.x * 4.0, vUv.y * uNoiseScale - uTime * uSpeed);
    vec2 flowUv2 = vec2(vUv.x * 8.0 + uTime * 1.4, vUv.y * (uNoiseScale * 1.8) - uTime * (uSpeed * 1.45));

    float plasma = noise2(flowUv1) * 0.65 + noise2(flowUv2) * 0.35;
    float pulse = 0.8 + 0.2 * sin(vUv.y * 24.0 - uTime * 22.0);
    float fresnel = pow(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.65);

    // Smooth fade at both ends of beam
    float endFade = smoothstep(0.0, 0.06, vUv.y) * smoothstep(1.0, 0.92, vUv.y);

    vec3 col = mix(uColorA, uColorB, clamp(plasma * pulse, 0.0, 1.0));
    float alpha = fresnel * endFade * (0.45 + 0.55 * plasma) * uIntensity;

    gl_FragColor = vec4(col * (1.2 + plasma * 0.8), alpha);
  }
`;

const CORE_FLASH_VERT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  void main() {
    vLocalPos = position;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vNormal = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const CORE_FLASH_FRAG = /* glsl */ `
  uniform float uProgress;
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(
        mix(hash(i + vec3(0, 0, 0)), hash(i + vec3(1, 0, 0)), f.x),
        mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x),
        f.y
      ),
      mix(
        mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
        mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x),
        f.y
      ),
      f.z
    );
  }

  void main() {
    float ndotv = clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);
    float edgeSoft = pow(ndotv, 1.55);

    vec3 p = normalize(vLocalPos) * 3.8 + vec3(uTime * 0.18, -uTime * 0.14, uProgress * 2.5);
    float turb = noise(p) * 0.65 + noise(p * 2.2) * 0.35;

    // Initial blinding white-orange flash (0.0..0.18), then glowing fiery nebula cloud
    float flashPhase = 1.0 - smoothstep(0.04, 0.22, uProgress);
    float nebulaFade = (1.0 - smoothstep(0.28, 1.0, uProgress)) * (0.45 + 0.55 * turb);

    vec3 flashCol = mix(vec3(1.0, 0.58, 0.14), vec3(1.0, 0.98, 0.92), clamp(edgeSoft * 1.4, 0.0, 1.0));
    vec3 nebulaCol = mix(vec3(0.85, 0.18, 0.04), vec3(1.0, 0.62, 0.18), turb);

    vec3 col = mix(nebulaCol, flashCol * 1.8, flashPhase);
    float alpha = edgeSoft * max(flashPhase * 0.95, nebulaFade * 0.62);

    gl_FragColor = vec4(col, alpha);
  }
`;

const SHOCKWAVE_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec2 vPos;
  void main() {
    vUv = uv;
    vPos = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SHOCKWAVE_FRAG = /* glsl */ `
  uniform float uProgress;
  varying vec2 vUv;
  varying vec2 vPos;

  void main() {
    float r = length(vPos); // ring spans 0.72 .. 1.0
    float band = smoothstep(0.72, 0.88, r) * smoothstep(1.0, 0.93, r);
    float leadingEdge = smoothstep(0.88, 0.96, r) * smoothstep(1.0, 0.965, r);

    float angle = atan(vPos.y, vPos.x);
    float ripple = 0.84 + 0.16 * sin(angle * 16.0 + uProgress * 14.0);

    vec3 trailOrange = vec3(1.0, 0.42, 0.08);
    vec3 leadCyan = vec3(0.45, 0.92, 1.0);
    vec3 col = mix(trailOrange, leadCyan, leadingEdge * 0.85) + vec3(0.65) * leadingEdge;

    float fadeIn = smoothstep(0.0, 0.04, uProgress);
    float fadeOut = 1.0 - smoothstep(0.28, 0.65, uProgress);
    float alpha = (band * 0.72 + leadingEdge * 0.95) * ripple * fadeIn * fadeOut;

    gl_FragColor = vec4(col, alpha);
  }
`;

// ---------------------------------------------------------------------------
// Main Factory
// ---------------------------------------------------------------------------

export function createSpaceAndEffects() {
  const group = new THREE.Group();
  group.name = 'SpaceAndEffects';

  const disposables = [];
  const track = (item) => {
    disposables.push(item);
    return item;
  };

  const pixelRatio = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;

  // =========================================================================
  // 1. Deep Space Sky Dome
  // =========================================================================
  const skyGeo = track(new THREE.SphereGeometry(260, 32, 20));
  const skyMat = track(
    new THREE.ShaderMaterial({
      vertexShader: SKY_DOME_VERT,
      fragmentShader: SKY_DOME_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uExplosionGlow: { value: 0 },
      },
      side: THREE.BackSide,
      depthWrite: false,
    })
  );
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.frustumCulled = false;
  group.add(skyDome);

  // =========================================================================
  // 2. Multi-Layer Crisp Starfield (~1800 stars)
  // =========================================================================
  const STAR_COUNT = 1800;
  const starRng = createRng(133742);
  const starPositions = new Float32Array(STAR_COUNT * 3);
  const starColors = new Float32Array(STAR_COUNT * 3);
  const starSizes = new Float32Array(STAR_COUNT);
  const starPhases = new Float32Array(STAR_COUNT);

  const starPalette = [
    new THREE.Color(0xffffff), // crisp white
    new THREE.Color(0xdbeeff), // cool ice white
    new THREE.Color(0xa6ceff), // bright blue
    new THREE.Color(0xffe9c4), // warm gold
    new THREE.Color(0xffd2a1), // amber gold
  ];

  for (let i = 0; i < STAR_COUNT; i++) {
    const u = starRng();
    const v = starRng();
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const radius = 160 + starRng() * 88;

    const sinPhi = Math.sin(phi);
    starPositions[i * 3] = radius * sinPhi * Math.cos(theta);
    starPositions[i * 3 + 1] = radius * Math.cos(phi);
    starPositions[i * 3 + 2] = radius * sinPhi * Math.sin(theta);

    const c = starPalette[Math.floor(starRng() * starPalette.length)];
    const brightness = 0.65 + starRng() * 0.35;
    starColors[i * 3] = c.r * brightness;
    starColors[i * 3 + 1] = c.g * brightness;
    starColors[i * 3 + 2] = c.b * brightness;

    const rSize = starRng();
    starSizes[i] = rSize > 0.94 ? 3.2 + starRng() * 2.2 : 1.1 + starRng() * 1.9;
    starPhases[i] = starRng() * 10.0;
  }

  const starGeo = track(new THREE.BufferGeometry());
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
  starGeo.setAttribute('aSize', new THREE.BufferAttribute(starSizes, 1));
  starGeo.setAttribute('aPhase', new THREE.BufferAttribute(starPhases, 1));

  const starMat = track(
    new THREE.ShaderMaterial({
      vertexShader: STARFIELD_VERT,
      fragmentShader: STARFIELD_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: pixelRatio },
      },
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const starPoints = new THREE.Points(starGeo, starMat);
  starPoints.frustumCulled = false;
  group.add(starPoints);

  // =========================================================================
  // 3. Dramatic 3-Point Space Lighting
  // =========================================================================
  const solarLight = new THREE.DirectionalLight(0xfff5e4, 2.6);
  solarLight.position.set(55, 32, 40);
  group.add(solarLight);

  const cosmicHemi = new THREE.HemisphereLight(0x4477bb, 0x0a1022, 0.55);
  group.add(cosmicHemi);

  const actionLight = new THREE.PointLight(0x33d6ff, 1.5, 160, 1.35);
  actionLight.position.copy(DEFAULT_EMERGE_POS);
  group.add(actionLight);

  // =========================================================================
  // 4. Act 1 — Ocean Splash & Spray Particle Pool (200 particles, zero-alloc)
  // =========================================================================
  const WATER_COUNT = 200;
  const waterRng = createRng(9001);
  const waterPositions = new Float32Array(WATER_COUNT * 3);
  const waterVelocities = new Float32Array(WATER_COUNT * 3);
  const waterColors = new Float32Array(WATER_COUNT * 3);
  const waterSizes = new Float32Array(WATER_COUNT);
  const waterAlphas = new Float32Array(WATER_COUNT);
  const waterAges = new Float32Array(WATER_COUNT);
  const waterLives = new Float32Array(WATER_COUNT);

  const waterPalette = [
    new THREE.Color(0xe8fbff),
    new THREE.Color(0x7beeff),
    new THREE.Color(0x38d2ff),
    new THREE.Color(0xb8f4ff),
  ];

  for (let i = 0; i < WATER_COUNT; i++) {
    waterAges[i] = 999; // inactive initially
    waterLives[i] = 0.9 + waterRng() * 1.1;
    waterSizes[i] = 1.6 + waterRng() * 2.8;
    waterAlphas[i] = 0;
    const c = waterPalette[i % waterPalette.length];
    waterColors[i * 3] = c.r;
    waterColors[i * 3 + 1] = c.g;
    waterColors[i * 3 + 2] = c.b;
  }

  const waterGeo = track(new THREE.BufferGeometry());
  const waterPosAttr = new THREE.BufferAttribute(waterPositions, 3);
  const waterAlphaAttr = new THREE.BufferAttribute(waterAlphas, 1);
  waterGeo.setAttribute('position', waterPosAttr);
  waterGeo.setAttribute('color', new THREE.BufferAttribute(waterColors, 3));
  waterGeo.setAttribute('aSize', new THREE.BufferAttribute(waterSizes, 1));
  waterGeo.setAttribute('aAlpha', waterAlphaAttr);

  const waterMat = track(
    new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      uniforms: {
        uPixelRatio: { value: pixelRatio },
        uScale: { value: 1.0 },
      },
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const waterPoints = new THREE.Points(waterGeo, waterMat);
  waterPoints.visible = false;
  waterPoints.frustumCulled = false;
  group.add(waterPoints);

  let waterCursor = 0;
  let waterSpawnAccum = 0;

  // =========================================================================
  // 5. Act 3 — Fire Suction Vortex Pool (240 particles, additive)
  // =========================================================================
  const SUCTION_COUNT = 240;
  const suctionRng = createRng(424242);
  const suctionPositions = new Float32Array(SUCTION_COUNT * 3);
  const suctionColors = new Float32Array(SUCTION_COUNT * 3);
  const suctionSizes = new Float32Array(SUCTION_COUNT);
  const suctionAlphas = new Float32Array(SUCTION_COUNT);
  const suctionProg = new Float32Array(SUCTION_COUNT);
  const suctionSpeed = new Float32Array(SUCTION_COUNT);
  const suctionTheta = new Float32Array(SUCTION_COUNT);
  const suctionRadius = new Float32Array(SUCTION_COUNT);

  const firePalette = [
    new THREE.Color(0xfff6d6), // white-gold core
    new THREE.Color(0xffc233), // solar gold
    new THREE.Color(0xff6b14), // blazing orange
    new THREE.Color(0xff3300), // crimson ember
  ];

  for (let i = 0; i < SUCTION_COUNT; i++) {
    suctionProg[i] = suctionRng();
    suctionSpeed[i] = 0.55 + suctionRng() * 0.75;
    suctionTheta[i] = suctionRng() * Math.PI * 2;
    suctionRadius[i] = 1.1 + suctionRng() * 3.6;
    suctionSizes[i] = 1.4 + suctionRng() * 2.8;
    suctionAlphas[i] = 0;

    const c = firePalette[Math.floor(suctionRng() * firePalette.length)];
    suctionColors[i * 3] = c.r;
    suctionColors[i * 3 + 1] = c.g;
    suctionColors[i * 3 + 2] = c.b;
  }

  const suctionGeo = track(new THREE.BufferGeometry());
  const suctionPosAttr = new THREE.BufferAttribute(suctionPositions, 3);
  const suctionAlphaAttr = new THREE.BufferAttribute(suctionAlphas, 1);
  suctionGeo.setAttribute('position', suctionPosAttr);
  suctionGeo.setAttribute('color', new THREE.BufferAttribute(suctionColors, 3));
  suctionGeo.setAttribute('aSize', new THREE.BufferAttribute(suctionSizes, 1));
  suctionGeo.setAttribute('aAlpha', suctionAlphaAttr);

  const suctionMat = track(
    new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      uniforms: {
        uPixelRatio: { value: pixelRatio },
        uScale: { value: 1.0 },
      },
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const suctionPoints = new THREE.Points(suctionGeo, suctionMat);
  suctionPoints.visible = false;
  suctionPoints.frustumCulled = false;
  group.add(suctionPoints);

  // =========================================================================
  // 6. Act 4 — Solar Discharge Beam (2 concentric plasma cylinders + impact glow)
  // =========================================================================
  const beamGroup = new THREE.Group();
  beamGroup.visible = false;
  group.add(beamGroup);

  const beamCylGeo = track(new THREE.CylinderGeometry(1, 1, 1, 24, 1, true));

  const beamCoreMat = track(
    new THREE.ShaderMaterial({
      vertexShader: BEAM_VERT,
      fragmentShader: BEAM_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 0 },
        uColorA: { value: new THREE.Color(0xfffbe6) },
        uColorB: { value: new THREE.Color(0xffb833) },
        uSpeed: { value: 14.0 },
        uNoiseScale: { value: 6.5 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    })
  );
  const beamCoreMesh = new THREE.Mesh(beamCylGeo, beamCoreMat);
  beamGroup.add(beamCoreMesh);

  const beamSheathMat = track(
    new THREE.ShaderMaterial({
      vertexShader: BEAM_VERT,
      fragmentShader: BEAM_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 0 },
        uColorA: { value: new THREE.Color(0xff5e00) },
        uColorB: { value: new THREE.Color(0xff1e00) },
        uSpeed: { value: 9.5 },
        uNoiseScale: { value: 4.5 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    })
  );
  const beamSheathMesh = new THREE.Mesh(beamCylGeo, beamSheathMat);
  beamGroup.add(beamSheathMesh);

  // Impact scorch flare on Earth's surface where beam hits
  const impactFlareGeo = track(new THREE.SphereGeometry(1, 16, 12));
  const impactFlareMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffaa44,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const impactFlareMesh = new THREE.Mesh(impactFlareGeo, impactFlareMat);
  impactFlareMesh.visible = false;
  group.add(impactFlareMesh);

  // =========================================================================
  // 7. Act 4–5 — Planetary Explosion System (100% Deterministic!)
  // =========================================================================
  const explosionGroup = new THREE.Group();
  explosionGroup.visible = false;
  group.add(explosionGroup);

  // 7a. 240 Instanced Continental Rock Shards
  const SHARD_COUNT = 240;
  const shardRng = createRng(20261211);

  const shardGeo = track(new THREE.IcosahedronGeometry(1.0, 1));
  const posAttr = shardGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vy = posAttr.getY(i);
    const vz = posAttr.getZ(i);
    // Deterministic craggy vertex displacement based on direction
    const n =
      0.78 +
      0.24 * Math.sin(vx * 5.3 + vy * 3.7) +
      0.16 * Math.cos(vz * 6.1 - vx * 2.9);
    posAttr.setXYZ(i, vx * n, vy * n, vz * n);
  }
  shardGeo.computeVertexNormals();

  const shardMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b2d2a,
      roughness: 0.84,
      metalness: 0.16,
      emissive: new THREE.Color(0xff4400),
      emissiveIntensity: 1.8,
      flatShading: true,
    })
  );

  const shardMesh = new THREE.InstancedMesh(shardGeo, shardMat, SHARD_COUNT);
  shardMesh.frustumCulled = false;

  const shardInitPos = new Float32Array(SHARD_COUNT * 3);
  const shardVel = new Float32Array(SHARD_COUNT * 3);
  const shardScale = new Float32Array(SHARD_COUNT * 3);
  const shardSpinAxis = new Float32Array(SHARD_COUNT * 3);
  const shardSpinSpeed = new Float32Array(SHARD_COUNT);
  const shardInitQuat = new Float32Array(SHARD_COUNT * 4);

  const tmpColor = new THREE.Color();
  const tmpAxis = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpQuat2 = new THREE.Quaternion();
  const tmpPos = new THREE.Vector3();
  const tmpScale = new THREE.Vector3();
  const tmpMat = new THREE.Matrix4();

  for (let i = 0; i < SHARD_COUNT; i++) {
    // Uniform spherical distribution on Earth's crust (r = 14..18)
    const u = shardRng();
    const v = shardRng();
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const r = 14.0 + shardRng() * 4.0;

    const sinPhi = Math.sin(phi);
    const dx = sinPhi * Math.cos(theta);
    const dy = Math.cos(phi);
    const dz = sinPhi * Math.sin(theta);

    shardInitPos[i * 3] = dx * r;
    shardInitPos[i * 3 + 1] = dy * r;
    shardInitPos[i * 3 + 2] = dz * r;

    // Radial blast velocity + slight chaotic scatter
    const speed = 26.0 + shardRng() * 52.0;
    const scatter = 0.22;
    const vx = dx + (shardRng() - 0.5) * scatter;
    const vy = dy + (shardRng() - 0.5) * scatter;
    const vz = dz + (shardRng() - 0.5) * scatter;
    const vLen = Math.hypot(vx, vy, vz) || 1;
    shardVel[i * 3] = (vx / vLen) * speed;
    shardVel[i * 3 + 1] = (vy / vLen) * speed;
    shardVel[i * 3 + 2] = (vz / vLen) * speed;

    // Varied continental slab & rock chunk scales
    const baseS = shardRng() > 0.82 ? 1.7 + shardRng() * 1.5 : 0.65 + shardRng() * 1.15;
    shardScale[i * 3] = baseS * (0.75 + shardRng() * 0.65);
    shardScale[i * 3 + 1] = baseS * (0.45 + shardRng() * 0.55);
    shardScale[i * 3 + 2] = baseS * (0.75 + shardRng() * 0.65);

    // Random tumbling axis & speed
    tmpAxis.set(shardRng() - 0.5, shardRng() - 0.5, shardRng() - 0.5).normalize();
    shardSpinAxis[i * 3] = tmpAxis.x;
    shardSpinAxis[i * 3 + 1] = tmpAxis.y;
    shardSpinAxis[i * 3 + 2] = tmpAxis.z;
    shardSpinSpeed[i] = 1.6 + shardRng() * 6.4;

    tmpQuat.setFromAxisAngle(tmpAxis, shardRng() * Math.PI * 2);
    shardInitQuat[i * 4] = tmpQuat.x;
    shardInitQuat[i * 4 + 1] = tmpQuat.y;
    shardInitQuat[i * 4 + 2] = tmpQuat.z;
    shardInitQuat[i * 4 + 3] = tmpQuat.w;

    // Crust/magma tint variation per shard
    const tone = shardRng();
    if (tone < 0.35) {
      tmpColor.setHex(0x4a3832); // dark basalt crust
    } else if (tone < 0.7) {
      tmpColor.setHex(0x70422e); // scorched continent
    } else {
      tmpColor.setHex(0xb84c20); // molten magma-veined chunk
    }
    shardMesh.setColorAt(i, tmpColor);
  }
  if (shardMesh.instanceColor) shardMesh.instanceColor.needsUpdate = true;
  explosionGroup.add(shardMesh);

  // 7b. Blinding Core Flash & Nebula Sphere
  const coreFlashGeo = track(new THREE.SphereGeometry(1.0, 24, 18));
  const coreFlashMat = track(
    new THREE.ShaderMaterial({
      vertexShader: CORE_FLASH_VERT,
      fragmentShader: CORE_FLASH_FRAG,
      uniforms: {
        uProgress: { value: 0 },
        uTime: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const coreFlashMesh = new THREE.Mesh(coreFlashGeo, coreFlashMat);
  explosionGroup.add(coreFlashMesh);

  // 7c. Expanding Shockwave Ring (radius 18 -> 95 over explosionProgress 0..0.65)
  const shockRingGeo = track(new THREE.RingGeometry(0.72, 1.0, 64, 1));
  const shockRingMat = track(
    new THREE.ShaderMaterial({
      vertexShader: SHOCKWAVE_VERT,
      fragmentShader: SHOCKWAVE_FRAG,
      uniforms: {
        uProgress: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    })
  );
  const shockRingMesh = new THREE.Mesh(shockRingGeo, shockRingMat);
  shockRingMesh.rotation.set(Math.PI * 0.36, 0.24, -0.18);
  explosionGroup.add(shockRingMesh);

  // 7d. 160 Deterministic Expanding Explosion Ember/Ash Particles
  const EMBER_COUNT = 160;
  const emberRng = createRng(777555);
  const emberInitPos = new Float32Array(EMBER_COUNT * 3);
  const emberVel = new Float32Array(EMBER_COUNT * 3);
  const emberPositions = new Float32Array(EMBER_COUNT * 3);
  const emberColors = new Float32Array(EMBER_COUNT * 3);
  const emberSizes = new Float32Array(EMBER_COUNT);
  const emberAlphas = new Float32Array(EMBER_COUNT);
  const emberSwirl = new Float32Array(EMBER_COUNT);

  for (let i = 0; i < EMBER_COUNT; i++) {
    const u = emberRng();
    const v = emberRng();
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const r = 10.0 + emberRng() * 9.0;
    const sinPhi = Math.sin(phi);
    const dx = sinPhi * Math.cos(theta);
    const dy = Math.cos(phi);
    const dz = sinPhi * Math.sin(theta);

    emberInitPos[i * 3] = dx * r;
    emberInitPos[i * 3 + 1] = dy * r;
    emberInitPos[i * 3 + 2] = dz * r;

    const speed = 30.0 + emberRng() * 68.0;
    emberVel[i * 3] = dx * speed;
    emberVel[i * 3 + 1] = dy * speed;
    emberVel[i * 3 + 2] = dz * speed;

    emberSizes[i] = 1.6 + emberRng() * 3.4;
    emberAlphas[i] = 0;
    emberSwirl[i] = (emberRng() - 0.5) * 3.5;

    const c = firePalette[Math.floor(emberRng() * firePalette.length)];
    emberColors[i * 3] = c.r;
    emberColors[i * 3 + 1] = c.g;
    emberColors[i * 3 + 2] = c.b;
  }

  const emberGeo = track(new THREE.BufferGeometry());
  const emberPosAttr = new THREE.BufferAttribute(emberPositions, 3);
  const emberAlphaAttr = new THREE.BufferAttribute(emberAlphas, 1);
  emberGeo.setAttribute('position', emberPosAttr);
  emberGeo.setAttribute('color', new THREE.BufferAttribute(emberColors, 3));
  emberGeo.setAttribute('aSize', new THREE.BufferAttribute(emberSizes, 1));
  emberGeo.setAttribute('aAlpha', emberAlphaAttr);

  const emberMat = track(
    new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      uniforms: {
        uPixelRatio: { value: pixelRatio },
        uScale: { value: 1.0 },
      },
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const emberPoints = new THREE.Points(emberGeo, emberMat);
  emberPoints.frustumCulled = false;
  explosionGroup.add(emberPoints);

  // =========================================================================
  // Scratch vectors (zero per-frame allocations!)
  // =========================================================================
  const _up = new THREE.Vector3(0, 1, 0);
  const _altAxis = new THREE.Vector3(1, 0, 0);
  const _normal = new THREE.Vector3();
  const _tangent = new THREE.Vector3();
  const _bitangent = new THREE.Vector3();
  const _beamDir = new THREE.Vector3();
  const _beamMid = new THREE.Vector3();
  const _beamQuat = new THREE.Quaternion();
  const _suctionAxis = new THREE.Vector3();
  const _targetColor = new THREE.Color();
  const _origin = new THREE.Vector3(0, 0, 0);

  function computeBasis(dir, outT, outB) {
    const ref = Math.abs(dir.y) > 0.9 ? _altAxis : _up;
    outT.crossVectors(dir, ref).normalize();
    outB.crossVectors(dir, outT).normalize();
  }

  // =========================================================================
  // Update Loop
  // =========================================================================
  function update(state, dt, elapsed) {
    const safeDt = Math.min(Math.max(dt || 0, 0), 0.1);
    const time = elapsed || 0;

    // Update ambient space uniforms
    skyMat.uniforms.uTime.value = time;
    starMat.uniforms.uTime.value = time;

    if (!state) return;

    // --- Dynamic Action PointLight ---
    if (state.lightPosition) {
      actionLight.position.lerp(state.lightPosition, Math.min(1, safeDt * 12 + 0.18));
    }
    if (state.lightColorHex !== undefined) {
      _targetColor.setHex(state.lightColorHex);
      actionLight.color.lerp(_targetColor, Math.min(1, safeDt * 10 + 0.15));
    }
    if (state.lightIntensity !== undefined) {
      actionLight.intensity = state.lightIntensity;
    }

    // --- Act 1: Ocean Splash & Spray Particle Pool ---
    const spray = clamp01(state.waterSpray || 0);
    const emergePos = state.emergePosition || DEFAULT_EMERGE_POS;
    let activeWater = 0;

    if (spray > 0.005) {
      _normal.copy(emergePos).normalize();
      computeBasis(_normal, _tangent, _bitangent);

      waterSpawnAccum += spray * 190 * safeDt;
      const toSpawn = Math.min(24, Math.floor(waterSpawnAccum));
      waterSpawnAccum -= toSpawn;

      for (let s = 0; s < toSpawn; s++) {
        const idx = waterCursor;
        waterCursor = (waterCursor + 1) % WATER_COUNT;

        const angle = (idx * 2.39996 + time * 7.1) % (Math.PI * 2);
        const radialOffset = 0.6 + ((idx * 37) % 100) * 0.022;
        const cA = Math.cos(angle);
        const sA = Math.sin(angle);

        waterPositions[idx * 3] =
          emergePos.x + (_tangent.x * cA + _bitangent.x * sA) * radialOffset;
        waterPositions[idx * 3 + 1] =
          emergePos.y + (_tangent.y * cA + _bitangent.y * sA) * radialOffset;
        waterPositions[idx * 3 + 2] =
          emergePos.z + (_tangent.z * cA + _bitangent.z * sA) * radialOffset;

        const upSpeed = (7.0 + ((idx * 53) % 100) * 0.085) * (0.55 + 0.65 * spray);
        const outSpeed = (2.8 + ((idx * 29) % 100) * 0.055) * (0.55 + 0.65 * spray);

        waterVelocities[idx * 3] =
          _normal.x * upSpeed + (_tangent.x * cA + _bitangent.x * sA) * outSpeed;
        waterVelocities[idx * 3 + 1] =
          _normal.y * upSpeed + (_tangent.y * cA + _bitangent.y * sA) * outSpeed;
        waterVelocities[idx * 3 + 2] =
          _normal.z * upSpeed + (_tangent.z * cA + _bitangent.z * sA) * outSpeed;

        waterAges[idx] = 0;
        waterLives[idx] = 0.75 + ((idx * 19) % 100) * 0.011;
      }
    }

    if (spray > 0.005 || waterPoints.visible) {
      _normal.copy(emergePos).normalize();
      for (let i = 0; i < WATER_COUNT; i++) {
        const age = waterAges[i];
        const life = waterLives[i];
        if (age < life) {
          activeWater++;
          const nextAge = age + safeDt;
          waterAges[i] = nextAge;

          // Subtle planetary gravity pulling spray back toward Earth
          const grav = -8.5 * safeDt;
          waterVelocities[i * 3] += _normal.x * grav;
          waterVelocities[i * 3 + 1] += _normal.y * grav;
          waterVelocities[i * 3 + 2] += _normal.z * grav;

          waterPositions[i * 3] += waterVelocities[i * 3] * safeDt;
          waterPositions[i * 3 + 1] += waterVelocities[i * 3 + 1] * safeDt;
          waterPositions[i * 3 + 2] += waterVelocities[i * 3 + 2] * safeDt;

          const u = nextAge / life;
          waterAlphas[i] = smoothstep(0.0, 0.14, u) * (1.0 - smoothstep(0.45, 1.0, u)) * 0.92;
        } else {
          waterAlphas[i] = 0;
        }
      }
      waterPoints.visible = activeWater > 0;
      if (waterPoints.visible) {
        waterPosAttr.needsUpdate = true;
        waterAlphaAttr.needsUpdate = true;
      }
    }

    // --- Act 3: Fire Suction Vortex Pool ---
    const suction = clamp01(state.fireSuction || 0);
    if (suction > 0.005 && state.fireballPos && state.mouthPos) {
      suctionPoints.visible = true;
      const fb = state.fireballPos;
      const mp = state.mouthPos;

      _suctionAxis.subVectors(mp, fb);
      const dist = _suctionAxis.length();
      if (dist > 0.001) {
        _suctionAxis.multiplyScalar(1 / dist);
      } else {
        _suctionAxis.set(0, 1, 0);
      }
      computeBasis(_suctionAxis, _tangent, _bitangent);

      const speedMul = 0.65 + 0.85 * suction;
      for (let i = 0; i < SUCTION_COUNT; i++) {
        let p = suctionProg[i] + safeDt * suctionSpeed[i] * speedMul;
        if (p >= 1.0) p -= Math.floor(p);
        suctionProg[i] = p;

        // Tighten spiral into dragon's jaws
        const taper = Math.pow(1.0 - p, 1.35);
        const rad = suctionRadius[i] * taper * (0.45 + 0.55 * suction);
        const angle = suctionTheta[i] + p * 11.5 + time * 4.8;
        const cA = Math.cos(angle);
        const sA = Math.sin(angle);

        const bx = fb.x + (mp.x - fb.x) * p;
        const by = fb.y + (mp.y - fb.y) * p;
        const bz = fb.z + (mp.z - fb.z) * p;

        suctionPositions[i * 3] = bx + (_tangent.x * cA + _bitangent.x * sA) * rad;
        suctionPositions[i * 3 + 1] = by + (_tangent.y * cA + _bitangent.y * sA) * rad;
        suctionPositions[i * 3 + 2] = bz + (_tangent.z * cA + _bitangent.z * sA) * rad;

        const fade = smoothstep(0.0, 0.14, p) * (1.0 - smoothstep(0.86, 1.0, p));
        suctionAlphas[i] = fade * suction * 0.95;
      }
      suctionPosAttr.needsUpdate = true;
      suctionAlphaAttr.needsUpdate = true;
    } else {
      suctionPoints.visible = false;
    }

    // --- Act 4: Solar Discharge Beam ---
    const beamInt = clamp01(state.beamIntensity || 0);
    if (beamInt > 0.005 && state.mouthPos) {
      beamGroup.visible = true;
      const mp = state.mouthPos;
      _beamDir.subVectors(_origin, mp);
      const beamLen = _beamDir.length();

      if (beamLen > 0.01) {
        _beamDir.multiplyScalar(1 / beamLen);
        _beamMid.addVectors(mp, _origin).multiplyScalar(0.5);
        _beamQuat.setFromUnitVectors(_up, _beamDir);

        beamGroup.position.copy(_beamMid);
        beamGroup.quaternion.copy(_beamQuat);

        const throb = 1.0 + 0.12 * Math.sin(time * 38.0);
        const coreR = (0.52 + 0.28 * beamInt) * throb;
        const sheathR = (1.35 + 0.65 * beamInt) * throb;

        beamCoreMesh.scale.set(coreR, beamLen, coreR);
        beamSheathMesh.scale.set(sheathR, beamLen, sheathR);

        beamCoreMat.uniforms.uTime.value = time;
        beamCoreMat.uniforms.uIntensity.value = beamInt;
        beamSheathMat.uniforms.uTime.value = time;
        beamSheathMat.uniforms.uIntensity.value = beamInt * 0.82;

        // Scorching flare on Earth's surface facing the dragon's mouth
        impactFlareMesh.visible = (state.explosionProgress || 0) <= 0.01;
        if (impactFlareMesh.visible) {
          impactFlareMesh.position.copy(mp).normalize().multiplyScalar(EARTH_RADIUS + 0.3);
          const flareS = (2.6 + 1.8 * beamInt) * throb;
          impactFlareMesh.scale.set(flareS, flareS, flareS);
          impactFlareMat.opacity = beamInt * 0.78;
        }
      }
    } else {
      beamGroup.visible = false;
      impactFlareMesh.visible = false;
    }

    // --- Act 4–5: Planetary Explosion System (100% Deterministic from explosionProgress) ---
    const expP = clamp01(state.explosionProgress || 0);
    skyMat.uniforms.uExplosionGlow.value =
      expP > 0 ? Math.sin(Math.min(1, expP * 3.5) * Math.PI * 0.5) * (1.0 - expP * 0.65) : 0;

    if (expP > 0.0001) {
      explosionGroup.visible = true;

      // 1. 240 Continental Rock Shards
      const blastCurve = 1.0 - Math.pow(1.0 - expP, 2.15);
      const popScale = Math.min(1.0, expP * 24.0);
      shardMat.emissiveIntensity = 2.6 * (1.0 - expP * 0.72) + 0.35;

      for (let i = 0; i < SHARD_COUNT; i++) {
        const i3 = i * 3;
        const i4 = i * 4;

        tmpPos.set(
          shardInitPos[i3] + shardVel[i3] * blastCurve * 1.45,
          shardInitPos[i3 + 1] + shardVel[i3 + 1] * blastCurve * 1.45,
          shardInitPos[i3 + 2] + shardVel[i3 + 2] * blastCurve * 1.45
        );

        tmpAxis.set(shardSpinAxis[i3], shardSpinAxis[i3 + 1], shardSpinAxis[i3 + 2]);
        tmpQuat.set(
          shardInitQuat[i4],
          shardInitQuat[i4 + 1],
          shardInitQuat[i4 + 2],
          shardInitQuat[i4 + 3]
        );
        tmpQuat2.setFromAxisAngle(tmpAxis, expP * shardSpinSpeed[i] * 4.5);
        tmpQuat.premultiply(tmpQuat2);

        tmpScale.set(
          shardScale[i3] * popScale,
          shardScale[i3 + 1] * popScale,
          shardScale[i3 + 2] * popScale
        );

        tmpMat.compose(tmpPos, tmpQuat, tmpScale);
        shardMesh.setMatrixAt(i, tmpMat);
      }
      shardMesh.instanceMatrix.needsUpdate = true;

      // 2. Blinding Core Flash Sphere -> Glowing Nebula Cloud
      coreFlashMat.uniforms.uProgress.value = expP;
      coreFlashMat.uniforms.uTime.value = time;
      const flashR =
        expP < 0.18
          ? 12.0 + smoothstep(0.0, 0.18, expP) * 30.0
          : 42.0 + (expP - 0.18) * 26.0;
      coreFlashMesh.scale.set(flashR, flashR, flashR);
      coreFlashMesh.visible = expP < 0.995;

      // 3. Expanding Shockwave Ring (radius 18 -> 95 over 0..0.65)
      if (expP < 0.66) {
        shockRingMesh.visible = true;
        const ringT = clamp01(expP / 0.65);
        const ringEase = 1.0 - Math.pow(1.0 - ringT, 2.0);
        const ringRadius = EARTH_RADIUS + ringEase * (95.0 - EARTH_RADIUS);
        shockRingMesh.scale.set(ringRadius, ringRadius, 1.0);
        shockRingMat.uniforms.uProgress.value = expP;
      } else {
        shockRingMesh.visible = false;
      }

      // 4. 160 Expanding Explosion Ember/Ash Particles
      const emberCurve = 1.0 - Math.pow(1.0 - expP, 1.85);
      const emberFade = smoothstep(0.0, 0.05, expP) * (1.0 - smoothstep(0.55, 1.0, expP) * 0.62);

      for (let i = 0; i < EMBER_COUNT; i++) {
        const i3 = i * 3;
        const swirl = emberSwirl[i] * expP;
        emberPositions[i3] = emberInitPos[i3] + emberVel[i3] * emberCurve + Math.sin(swirl) * 2.2;
        emberPositions[i3 + 1] =
          emberInitPos[i3 + 1] + emberVel[i3 + 1] * emberCurve + Math.cos(swirl) * 2.2;
        emberPositions[i3 + 2] =
          emberInitPos[i3 + 2] + emberVel[i3 + 2] * emberCurve + Math.sin(swirl * 1.3) * 2.2;
        emberAlphas[i] = emberFade * 0.92;
      }
      emberPosAttr.needsUpdate = true;
      emberAlphaAttr.needsUpdate = true;
    } else {
      explosionGroup.visible = false;
    }
  }

  function dispose() {
    for (let i = 0; i < disposables.length; i++) {
      const item = disposables[i];
      if (item && typeof item.dispose === 'function') {
        item.dispose();
      }
    }
    disposables.length = 0;
  }

  return { group, update, dispose };
}
