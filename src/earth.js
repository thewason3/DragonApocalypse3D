import * as THREE from 'three';

export const EARTH_RADIUS = 18;
export const EMERGE_DIR = new THREE.Vector3(0.25, 0.72, 0.65).normalize();
export const CITY_DIRS = [
  new THREE.Vector3(0.62, 0.54, 0.57).normalize(),   // Coastal Megacity 1 — East
  new THREE.Vector3(0.84, 0.18, -0.51).normalize(),  // Equatorial Metropolis 2
  new THREE.Vector3(-0.56, 0.58, 0.59).normalize(),  // Northern Skyline 3
  new THREE.Vector3(-0.74, -0.22, 0.63).normalize(), // Southern Harbor City 4
];

const SUN_DIR = new THREE.Vector3(55, 32, 40).normalize();
const UP = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------------------
// Deterministic 3D Noise Utilities (for seamless spherical procedural maps)
// ---------------------------------------------------------------------------
function hash3(x, y, z) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function valueNoise3D(x, y, z) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const xf = x - xi;
  const yf = y - yi;
  const zf = z - zi;

  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const w = zf * zf * (3 - 2 * zf);

  const n000 = hash3(xi, yi, zi);
  const n100 = hash3(xi + 1, yi, zi);
  const n010 = hash3(xi, yi + 1, zi);
  const n110 = hash3(xi + 1, yi + 1, zi);
  const n001 = hash3(xi, yi, zi + 1);
  const n101 = hash3(xi + 1, yi, zi + 1);
  const n011 = hash3(xi, yi + 1, zi + 1);
  const n111 = hash3(xi + 1, yi + 1, zi + 1);

  const nx00 = n000 + (n100 - n000) * u;
  const nx10 = n010 + (n110 - n010) * u;
  const nx01 = n001 + (n101 - n001) * u;
  const nx11 = n011 + (n111 - n011) * u;

  const nxy0 = nx00 + (nx10 - nx00) * v;
  const nxy1 = nx01 + (nx11 - nx01) * v;

  return nxy0 + (nxy1 - nxy0) * w;
}

function fbm3D(x, y, z, octaves = 5) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise3D(x * freq, y * freq, z * freq);
    norm += amp;
    freq *= 2.05;
    amp *= 0.5;
  }
  return sum / norm;
}

function ridged3D(x, y, z, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1.0 - Math.abs(valueNoise3D(x * freq, y * freq, z * freq) * 2.0 - 1.0);
    sum += amp * n * n;
    norm += amp;
    freq *= 2.1;
    amp *= 0.5;
  }
  return sum / norm;
}

// Deterministic PRNG for skyscraper placement
function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Procedural 1024x512 Earth Albedo, Roughness, and Bump Maps
// ---------------------------------------------------------------------------
function generateEarthTextures() {
  const W = 1024;
  const H = 512;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = W;
  albedoCanvas.height = H;
  const albedoCtx = albedoCanvas.getContext('2d');
  const albedoImg = albedoCtx.createImageData(W, H);
  const aData = albedoImg.data;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = W;
  roughCanvas.height = H;
  const roughCtx = roughCanvas.getContext('2d');
  const roughImg = roughCtx.createImageData(W, H);
  const rData = roughImg.data;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = W;
  bumpCanvas.height = H;
  const bumpCtx = bumpCanvas.getContext('2d');
  const bumpImg = bumpCtx.createImageData(W, H);
  const bData = bumpImg.data;

  const emX = EMERGE_DIR.x;
  const emY = EMERGE_DIR.y;
  const emZ = EMERGE_DIR.z;

  const cDirs = CITY_DIRS.map((d) => [d.x, d.y, d.z]);

  for (let py = 0; py < H; py++) {
    const vTop = (py + 0.5) / H;
    const theta = vTop * Math.PI;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const absLat = Math.abs(cosT);

    for (let px = 0; px < W; px++) {
      const u = (px + 0.5) / W;
      const phi = u * Math.PI * 2;
      const nx = -Math.cos(phi) * sinT;
      const ny = cosT;
      const nz = Math.sin(phi) * sinT;

      // Macro continental fBm + subtle domain warp
      const warpX = fbm3D(nx * 2.1 + 5.3, ny * 2.1 - 1.7, nz * 2.1 + 3.1, 3) - 0.5;
      const warpY = fbm3D(nx * 2.1 - 4.1, ny * 2.1 + 6.2, nz * 2.1 - 2.4, 3) - 0.5;
      const warpZ = fbm3D(nx * 2.1 + 2.8, ny * 2.1 + 3.9, nz * 2.1 - 5.5, 3) - 0.5;

      const wx = nx + warpX * 0.45;
      const wy = ny + warpY * 0.45;
      const wz = nz + warpZ * 0.45;

      let elev = fbm3D(wx * 2.35 + 1.2, wy * 2.35 - 0.8, wz * 2.35 + 2.4, 5);
      const detail = fbm3D(nx * 7.5 + 9.1, ny * 7.5 - 4.3, nz * 7.5 + 1.7, 3);
      elev = elev * 0.82 + detail * 0.18;

      // Guarantee open deep ocean around EMERGE_DIR
      const dEmerge = nx * emX + ny * emY + nz * emZ;
      const oceanForce = smoothstep(0.82, 0.96, dEmerge);
      elev -= oceanForce * 0.36;

      // Guarantee continental landmasses / coastlines around the 4 CITY_DIRS
      let cityBoost = 0;
      for (let c = 0; c < cDirs.length; c++) {
        const dCity = nx * cDirs[c][0] + ny * cDirs[c][1] + nz * cDirs[c][2];
        // Broad continental shelf + core land around each city
        const b = smoothstep(0.83, 0.965, dCity);
        if (b > cityBoost) cityBoost = b;
      }
      elev += cityBoost * 0.32;

      const seaLevel = 0.515;
      const moisture = fbm3D(nx * 3.6 - 7.1, ny * 3.6 + 2.9, nz * 3.6 - 3.3, 4);
      const ridges = ridged3D(nx * 5.2 + 3.4, ny * 5.2 - 2.1, nz * 5.2 + 6.8, 4);

      // Polar ice cap factor
      const polarNoise = (detail - 0.5) * 0.08;
      const iceFactor = smoothstep(0.82, 0.91, absLat + polarNoise);

      let r, g, b, rough, bump;

      if (elev < seaLevel) {
        // Ocean
        const depth = Math.min(1, (seaLevel - elev) / 0.32);
        const shallow = 1.0 - smoothstep(0.0, 0.22, depth);
        // Deep sapphire/navy -> mid ocean -> turquoise coastal shelf
        r = lerp(6, 18, 1.0 - depth) + shallow * 16;
        g = lerp(22, 56, 1.0 - depth) + shallow * 62;
        b = lerp(58, 118, 1.0 - depth) + shallow * 58;
        rough = lerp(0.26, 0.34, shallow);
        bump = 0.0;

        if (iceFactor > 0.01) {
          r = lerp(r, 224, iceFactor);
          g = lerp(g, 236, iceFactor);
          b = lerp(b, 246, iceFactor);
          rough = lerp(rough, 0.55, iceFactor);
          bump = lerp(bump, 0.14, iceFactor);
        }
      } else {
        // Continent
        const h = Math.min(1, (elev - seaLevel) / 0.35);
        const mountain = smoothstep(0.28, 0.78, h * 0.65 + ridges * 0.55);

        // Biome blending: desert in warm dry subtropical bands, lush green in humid/temperate
        const subtropical = 1.0 - smoothstep(0.18, 0.56, Math.abs(absLat - 0.32));
        const desert = smoothstep(0.42, 0.68, (1.0 - moisture) * 0.7 + subtropical * 0.45) * (1.0 - mountain * 0.8);

        // Lush green base
        let lr = lerp(30, 74, 1.0 - moisture);
        let lg = lerp(78, 114, 1.0 - moisture * 0.5);
        let lb = lerp(42, 54, 1.0 - moisture);

        // Blend desert sands
        lr = lerp(lr, 196, desert);
        lg = lerp(lg, 166, desert);
        lb = lerp(lb, 112, desert);

        // Blend rocky mountains
        lr = lerp(lr, 116, mountain * 0.82);
        lg = lerp(lg, 108, mountain * 0.82);
        lb = lerp(lb, 102, mountain * 0.82);

        // High altitude snow peaks
        const snowPeak = smoothstep(0.68, 0.88, h * 0.6 + mountain * 0.5);
        const snow = Math.max(iceFactor, snowPeak);

        r = lerp(lr, 232, snow);
        g = lerp(lg, 240, snow);
        b = lerp(lb, 248, snow);

        rough = lerp(0.86, 0.62, snow);
        bump = Math.min(1.0, 0.16 + h * 0.48 + mountain * 0.36);
      }

      const idx = (py * W + px) * 4;
      aData[idx] = Math.max(0, Math.min(255, r | 0));
      aData[idx + 1] = Math.max(0, Math.min(255, g | 0));
      aData[idx + 2] = Math.max(0, Math.min(255, b | 0));
      aData[idx + 3] = 255;

      const rByte = Math.max(0, Math.min(255, (rough * 255) | 0));
      rData[idx] = rByte;
      rData[idx + 1] = rByte;
      rData[idx + 2] = rByte;
      rData[idx + 3] = 255;

      const bByte = Math.max(0, Math.min(255, (bump * 255) | 0));
      bData[idx] = bByte;
      bData[idx + 1] = bByte;
      bData[idx + 2] = bByte;
      bData[idx + 3] = 255;
    }
  }

  albedoCtx.putImageData(albedoImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);

  const albedoTex = new THREE.CanvasTexture(albedoCanvas);
  albedoTex.colorSpace = THREE.SRGBColorSpace;
  albedoTex.wrapS = THREE.RepeatWrapping;
  albedoTex.anisotropy = 4;

  const roughnessTex = new THREE.CanvasTexture(roughCanvas);
  roughnessTex.wrapS = THREE.RepeatWrapping;

  const bumpTex = new THREE.CanvasTexture(bumpCanvas);
  bumpTex.wrapS = THREE.RepeatWrapping;

  return { albedoTex, roughnessTex, bumpTex };
}

// ---------------------------------------------------------------------------
// Procedural 1024x512 Cloud Texture (seamless spherical wispy fBm)
// ---------------------------------------------------------------------------
function generateCloudTexture() {
  const W = 1024;
  const H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(W, H);
  const data = img.data;

  const emX = EMERGE_DIR.x;
  const emY = EMERGE_DIR.y;
  const emZ = EMERGE_DIR.z;

  for (let py = 0; py < H; py++) {
    const theta = ((py + 0.5) / H) * Math.PI;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);

    for (let px = 0; px < W; px++) {
      const phi = ((px + 0.5) / W) * Math.PI * 2;
      const nx = -Math.cos(phi) * sinT;
      const ny = cosT;
      const nz = Math.sin(phi) * sinT;

      // Swirling trade-wind domain warp
      const wx = nx + (fbm3D(nx * 2.5 + 1.1, ny * 2.5, nz * 2.5 - 2.3, 3) - 0.5) * 0.65;
      const wy = ny + (fbm3D(nx * 2.5 - 3.2, ny * 2.5 + 1.4, nz * 2.5, 3) - 0.5) * 0.35;
      const wz = nz + (fbm3D(nx * 2.5 + 4.0, ny * 2.5 - 2.1, nz * 2.5 + 1.5, 3) - 0.5) * 0.65;

      let c = fbm3D(wx * 3.4, wy * 4.4, wz * 3.4, 5);
      c = smoothstep(0.47, 0.74, c);

      // Keep a clear eye right around the ocean emergence point
      const dEmerge = nx * emX + ny * emY + nz * emZ;
      const clearEye = 1.0 - smoothstep(0.92, 0.99, dEmerge) * 0.8;
      const alpha = Math.max(0, Math.min(255, (c * clearEye * 255) | 0));

      const idx = (py * W + px) * 4;
      data[idx] = 250;
      data[idx + 1] = 252;
      data[idx + 2] = 255;
      data[idx + 3] = alpha;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

// ---------------------------------------------------------------------------
// Procedural Skyscraper Lit-Window Emissive Texture
// ---------------------------------------------------------------------------
function generateBuildingWindowTexture() {
  const W = 256;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Dark glass/steel facade base
  ctx.fillStyle = '#0d1522';
  ctx.fillRect(0, 0, W, H);

  const rng = createRng(90210);
  const cols = 16;
  const rows = 32;
  const cw = W / cols;
  const ch = H / rows;

  for (let r = 0; r < rows; r++) {
    const floorLitProb = 0.42 + rng() * 0.38;
    for (let c = 0; c < cols; c++) {
      if (rng() < floorLitProb) {
        const isCyan = rng() < 0.32;
        const bright = 0.65 + rng() * 0.35;
        if (isCyan) {
          ctx.fillStyle = `rgba(${(110 * bright) | 0}, ${(235 * bright) | 0}, ${(255 * bright) | 0}, 1)`;
        } else {
          ctx.fillStyle = `rgba(${(255 * bright) | 0}, ${(208 * bright) | 0}, ${(110 * bright) | 0}, 1)`;
        }
        ctx.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 3);
      } else {
        ctx.fillStyle = '#142033';
        ctx.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 3);
      }
    }
  }

  // Bright rooftop crown accent line
  ctx.fillStyle = '#ffe599';
  ctx.fillRect(0, 0, W, 5);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// ---------------------------------------------------------------------------
// Custom Shaders: Magma Fractures + Night City Lights
// ---------------------------------------------------------------------------
const MAGMA_VERT = /* glsl */ `
  varying vec3 vNormalObj;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vNormalObj = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const MAGMA_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uCrackProgress;
  uniform float uBurnProgress;
  uniform vec3 uSunDir;
  uniform vec3 uCityDirs[4];

  varying vec3 vNormalObj;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  vec3 hash33(vec3 p) {
    p = vec3(
      dot(p, vec3(127.1, 311.7, 74.7)),
      dot(p, vec3(269.5, 183.3, 246.1)),
      dot(p, vec3(113.5, 271.9, 124.6))
    );
    return fract(sin(p) * 43758.5453123);
  }

  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);

    float n000 = fract(sin(dot(i + vec3(0,0,0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    float n100 = fract(sin(dot(i + vec3(1,0,0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    float n010 = fract(sin(dot(i + vec3(0,1,0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    float n110 = fract(sin(dot(i + vec3(1,1,0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    float n001 = fract(sin(dot(i + vec3(0,0,1), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    float n101 = fract(sin(dot(i + vec3(1,0,1), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    float n011 = fract(sin(dot(i + vec3(0,1,1), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    float n111 = fract(sin(dot(i + vec3(1,1,1), vec3(12.9898, 78.233, 37.719))) * 43758.5453);

    float nx00 = mix(n000, n100, f.x);
    float nx10 = mix(n010, n110, f.x);
    float nx01 = mix(n001, n101, f.x);
    float nx11 = mix(n011, n111, f.x);
    float nxy0 = mix(nx00, nx10, f.y);
    float nxy1 = mix(nx01, nx11, f.y);
    return mix(nxy0, nxy1, f.z);
  }

  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise3(p);
      p = p * 2.07 + vec3(13.1, 7.7, 5.3);
      a *= 0.5;
    }
    return v;
  }

  // 3D Voronoi edge distance (F2 - F1) for jagged tectonic fracture lines
  float voronoiEdge(vec3 p) {
    vec3 n = floor(p);
    vec3 f = fract(p);
    float f1 = 8.0;
    float f2 = 8.0;

    for (int z = -1; z <= 1; z++) {
      for (int y = -1; y <= 1; y++) {
        for (int x = -1; x <= 1; x++) {
          vec3 g = vec3(float(x), float(y), float(z));
          vec3 o = hash33(n + g);
          vec3 r = g + o - f;
          float d = dot(r, r);
          if (d < f1) {
            f2 = f1;
            f1 = d;
          } else if (d < f2) {
            f2 = d;
          }
        }
      }
    }
    return sqrt(f2) - sqrt(f1);
  }

  void main() {
    vec3 n = normalize(vNormalObj);
    vec3 wn = normalize(vWorldNormal);

    vec3 totalColor = vec3(0.0);

    // (a) Subtle golden city-light glow clusters around the 4 megacities
    float nightFactor = mix(0.45, 1.25, smoothstep(0.35, -0.35, dot(wn, uSunDir)));
    float cityGlow = 0.0;
    for (int i = 0; i < 4; i++) {
      float d = dot(n, uCityDirs[i]);
      float cluster = smoothstep(0.955, 0.999, d);
      float sprawl = smoothstep(0.915, 0.985, d) * 0.45;
      cityGlow = max(cityGlow, cluster + sprawl);
    }

    if (cityGlow > 0.001) {
      float grid = noise3(n * 55.0) * noise3(n * 110.0 + 3.7);
      float sparks = smoothstep(0.18, 0.62, grid);
      vec3 gold = vec3(1.0, 0.74, 0.30);
      vec3 cyan = vec3(0.38, 0.92, 1.0);
      vec3 cCol = mix(gold, cyan, smoothstep(0.55, 0.85, noise3(n * 42.0 + 11.0)));
      float cityFade = 1.0 - smoothstep(0.55, 1.0, uBurnProgress) * 0.7;
      totalColor += cCol * (cityGlow * (0.28 + sparks * 0.95)) * nightFactor * cityFade;
    }

    // (b) Propagating volcanic magma cracks driven by uCrackProgress
    if (uCrackProgress > 0.001) {
      vec3 warp = vec3(
        fbm(n * 4.5 + vec3(1.7, 3.2, 0.9)),
        fbm(n * 4.5 + vec3(5.2, 1.3, 4.1)),
        fbm(n * 4.5 + vec3(2.8, 6.1, 2.2))
      ) - 0.5;

      // Primary tectonic rifts
      float e1 = voronoiEdge(n * 3.8 + warp * 0.95);
      // Secondary finer fracture network
      float e2 = voronoiEdge(n * 7.6 + warp * 1.25 + vec3(4.3, -2.1, 1.7));

      // Directional propagation mask from beam impact hemisphere outward
      vec3 impactDir = normalize(vec3(0.14, 0.70, 0.70));
      float waveFront = dot(n, impactDir) * 0.5 + 0.5; // 1 at impact, 0 antipode
      float noiseOffset = fbm(n * 3.0) * 0.35;
      float localProg = clamp(uCrackProgress * 1.55 - (1.0 - waveFront) * 0.75 + noiseOffset * uCrackProgress, 0.0, 1.0);

      float width1 = mix(0.015, 0.145, localProg);
      float width2 = mix(0.008, 0.085, smoothstep(0.25, 1.0, localProg));

      float crack1 = (1.0 - smoothstep(0.0, width1, e1)) * smoothstep(0.02, 0.25, localProg);
      float crack2 = (1.0 - smoothstep(0.0, width2, e2)) * smoothstep(0.28, 0.72, localProg) * 0.78;
      float crack = clamp(max(crack1, crack2), 0.0, 1.0);

      float pulse = 0.85 + 0.15 * sin(uTime * 6.5 + fbm(n * 8.0) * 12.0);
      float core = pow(crack, 3.2);
      float mid = pow(crack, 1.5);

      vec3 magma = vec3(0.95, 0.10, 0.01) * crack * 1.15
                 + vec3(1.0, 0.48, 0.05) * mid * 1.45
                 + vec3(1.0, 0.97, 0.82) * core * 2.1;

      totalColor += magma * pulse * (0.4 + 0.85 * uCrackProgress);
    }

    // Scorched atmospheric surface ember glow at high burnProgress
    if (uBurnProgress > 0.15) {
      float ember = smoothstep(0.45, 0.85, fbm(n * 6.5 + vec3(uTime * 0.15, -uTime * 0.1, 0.0)));
      float bAmt = smoothstep(0.15, 1.0, uBurnProgress);
      totalColor += vec3(1.0, 0.26, 0.02) * ember * bAmt * 0.42;
    }

    float lum = max(totalColor.r, max(totalColor.g, totalColor.b));
    if (lum < 0.004) discard;
    gl_FragColor = vec4(totalColor, clamp(lum, 0.0, 1.0));
  }
`;

// ---------------------------------------------------------------------------
// Custom Shaders: Atmospheric Scattering Halo (Earth-Blue -> Fiery Crimson)
// ---------------------------------------------------------------------------
const ATMO_VERT = /* glsl */ `
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const ATMO_OUTER_FRAG = /* glsl */ `
  uniform float uBurnProgress;
  uniform vec3 uSunDir;
  uniform float uTime;

  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    // BackSide normal points away from camera at the rim; -dot(N, V) is 0 at silhouette, >0 inside
    float ndotv = max(0.0, -dot(N, V));
    float outerFade = smoothstep(0.0, 0.38, ndotv);
    float rim = pow(clamp(1.0 - ndotv * 0.85, 0.0, 1.0), 2.0);
    float glow = outerFade * rim * 1.45;

    float sunLight = smoothstep(-0.45, 0.65, dot(N, uSunDir));
    float dayBoost = mix(0.38, 1.15, sunLight);

    vec3 earthBlue = mix(vec3(0.12, 0.44, 1.0), vec3(0.45, 0.80, 1.0), rim);
    vec3 fireCrimson = mix(vec3(0.95, 0.14, 0.02), vec3(1.0, 0.62, 0.14), rim);
    float flicker = 1.0 + uBurnProgress * 0.12 * sin(uTime * 8.0 + N.y * 6.0);

    vec3 col = mix(earthBlue, fireCrimson, uBurnProgress);
    float intensity = glow * mix(dayBoost, 1.55, uBurnProgress) * flicker;

    gl_FragColor = vec4(col * intensity, clamp(intensity, 0.0, 1.0));
  }
`;

const ATMO_INNER_FRAG = /* glsl */ `
  uniform float uBurnProgress;
  uniform vec3 uSunDir;

  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(clamp(1.0 - max(0.0, dot(N, V)), 0.0, 1.0), 3.6);
    float sunLight = smoothstep(-0.35, 0.65, dot(N, uSunDir));

    vec3 blueCol = vec3(0.32, 0.72, 1.0);
    vec3 burnCol = vec3(1.0, 0.34, 0.04);
    vec3 col = mix(blueCol, burnCol, uBurnProgress);

    float alpha = fresnel * mix(0.55 * mix(0.25, 1.0, sunLight), 0.92, uBurnProgress);
    gl_FragColor = vec4(col * alpha, alpha);
  }
`;

// ---------------------------------------------------------------------------
// Custom Shader: Realistic 3D Animated Ocean Surface & Breach Foam (Act 1)
// ---------------------------------------------------------------------------
const RIPPLE_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uRipple;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vSurfaceNormal;
  varying float vWaveHeight;

  void main() {
    vUv = uv;
    vec2 p = uv * 2.0 - 1.0;
    float r = length(p);

    // Radial outward direction from Earth center
    vec3 radialN = normalize(position);

    // Multi-directional rolling 3D ocean swells
    float w1 = sin(p.x * 26.0 + uTime * 2.4 + p.y * 8.0) * 0.14;
    float w2 = cos(p.y * 30.0 - uTime * 2.1 + p.x * 12.0) * 0.11;
    float w3 = sin((p.x - p.y) * 42.0 + uTime * 3.4) * 0.06;

    // Expanding surge crest + central breach swell where the dragon bursts out
    float breachWave = sin(r * 28.0 - uTime * 6.5) * 0.22 * smoothstep(0.9, 0.05, r) * uRipple;
    float centralMound = smoothstep(0.28, 0.0, r) * 0.65 * uRipple;

    float edgeDamp = smoothstep(1.0, 0.68, r);
    float h = (w1 + w2 + w3 + breachWave + centralMound) * edgeDamp;
    vWaveHeight = h;

    vec3 displaced = position + radialN * h;
    vec4 wp = modelMatrix * vec4(displaced, 1.0);
    vWorldPos = wp.xyz;
    vSurfaceNormal = normalize(mat3(modelMatrix) * radialN);

    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const RIPPLE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uRipple;
  uniform vec3 uSunDir;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vSurfaceNormal;
  varying float vWaveHeight;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;

    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 baseN = normalize(vSurfaceNormal);

    // Perturb water normal for crisp ocean ripples & solar glitter
    float nA = noise2(p * 24.0 + vec2(uTime * 0.75, -uTime * 0.55));
    float nB = noise2(p * 52.0 - vec2(uTime * 1.15, uTime * 0.85));
    float nC = noise2(p * 110.0 + vec2(uTime * 1.6, uTime * 1.2));

    // Build tangent frame on sphere
    vec3 refAxis = abs(baseN.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 T = normalize(cross(refAxis, baseN));
    vec3 B = normalize(cross(baseN, T));
    vec3 N = normalize(baseN + T * ((nA - 0.5) * 0.42 + (nB - 0.5) * 0.28) + B * ((nB - 0.5) * 0.42 + (nC - 0.5) * 0.22));

    float fresnel = pow(1.0 - max(0.0, dot(N, V)), 3.2);
    float sunDiff = max(0.0, dot(N, uSunDir));
    vec3 H = normalize(uSunDir + V);
    float sunSpec = pow(max(0.0, dot(N, H)), 96.0) * 1.85;
    float broadSpec = pow(max(0.0, dot(N, H)), 18.0) * 0.35;

    // Deep abyssal ocean color -> turquoise crest subsurface scatter -> sky reflection
    vec3 deepWater = vec3(0.015, 0.075, 0.17);
    vec3 midOcean = vec3(0.03, 0.20, 0.36);
    vec3 crestTeal = vec3(0.07, 0.44, 0.56);
    vec3 skyReflect = vec3(0.32, 0.62, 0.92);

    float crestFactor = smoothstep(-0.08, 0.25, vWaveHeight);
    vec3 waterCol = mix(deepWater, midOcean, 0.45 + 0.55 * sunDiff);
    waterCol = mix(waterCol, crestTeal, crestFactor * 0.55);
    waterCol = mix(waterCol, skyReflect, fresnel * 0.68);
    waterCol += vec3(1.0, 0.94, 0.82) * (sunSpec + broadSpec);

    // Churning white sea foam around dragon emergence + breaking concentric wave crests
    float angle = atan(p.y, p.x);
    float foamTex = noise2(vec2(angle * 6.0, r * 14.0 - uTime * 3.8)) * 0.55
                  + noise2(p * 36.0 - vec2(uTime * 1.4)) * 0.45;
    float waveRing = fract(r * 3.6 - uTime * 1.1);
    float ringFoam = smoothstep(0.16, 0.0, abs(waveRing - 0.5)) * smoothstep(0.85, 0.12, r) * foamTex;
    float coreChurn = smoothstep(0.32, 0.04, r) * (0.55 + 0.65 * foamTex);
    float whitecaps = smoothstep(0.68, 0.88, nB * 0.6 + crestFactor * 0.55) * 0.32;

    float foam = clamp((coreChurn * 1.25 + ringFoam * 1.1) * uRipple + whitecaps, 0.0, 1.0);
    vec3 foamCol = mix(vec3(0.62, 0.92, 1.0), vec3(0.96, 0.99, 1.0), foam);
    vec3 finalCol = mix(waterCol, foamCol, foam);

    // Smooth blend into Earth's ocean at horizon edge of the 3D ocean cap
    float edgeFade = smoothstep(1.0, 0.62, r);
    float alpha = edgeFade * clamp(0.88 + foam * 0.12, 0.0, 1.0);

    gl_FragColor = vec4(finalCol, alpha);
  }
`;

// Build a curved spherical cap disk hugging Earth's surface around EMERGE_DIR
function createSphericalRippleGeometry(radius, maxAngleRad, radialSegs = 24, angularSegs = 48) {
  const geom = new THREE.PlaneGeometry(2, 2, angularSegs, radialSegs);
  const pos = geom.attributes.position;
  const uv = geom.attributes.uv;

  // Orthonormal basis tangent to EMERGE_DIR
  const normal = EMERGE_DIR.clone();
  const ref = Math.abs(normal.y) < 0.9 ? UP : new THREE.Vector3(1, 0, 0);
  const tangentU = new THREE.Vector3().crossVectors(ref, normal).normalize();
  const tangentV = new THREE.Vector3().crossVectors(normal, tangentU).normalize();
  const tmp = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i); // -1..1
    const uy = pos.getY(i); // -1..1
    const r = Math.min(1.0, Math.hypot(ux, uy));
    const ang = Math.atan2(uy, ux);
    const phi = r * maxAngleRad;

    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);

    tmp
      .copy(normal)
      .multiplyScalar(cosP)
      .addScaledVector(tangentU, Math.cos(ang) * sinP)
      .addScaledVector(tangentV, Math.sin(ang) * sinP)
      .multiplyScalar(radius);

    pos.setXYZ(i, tmp.x, tmp.y, tmp.z);
    uv.setXY(i, ux * 0.5 + 0.5, uy * 0.5 + 0.5);
  }

  geom.computeVertexNormals();
  return geom;
}

// ---------------------------------------------------------------------------
// 3D Glowing Skyscraper City Clusters (InstancedMesh)
// ---------------------------------------------------------------------------
function createCityClusters(windowTex) {
  const towersPerCity = 55;
  const totalTowers = CITY_DIRS.length * towersPerCity; // 220 towers

  // Box shifted +0.5 on Y so base sits at y=0 and extends radially outward
  const towerGeom = new THREE.BoxGeometry(1, 1, 1);
  towerGeom.translate(0, 0.5, 0);

  const towerMat = new THREE.MeshStandardMaterial({
    map: windowTex,
    emissiveMap: windowTex,
    emissive: new THREE.Color(0xffd27a),
    emissiveIntensity: 1.9,
    roughness: 0.35,
    metalness: 0.6,
  });

  const mesh = new THREE.InstancedMesh(towerGeom, towerMat, totalTowers);
  mesh.frustumCulled = false;

  const rng = createRng(133742);
  const dummy = new THREE.Object3D();
  const dir = new THREE.Vector3();
  const tangentU = new THREE.Vector3();
  const tangentV = new THREE.Vector3();
  const qAlign = new THREE.Quaternion();
  const qSpin = new THREE.Quaternion();
  const color = new THREE.Color();

  let idx = 0;
  for (let c = 0; c < CITY_DIRS.length; c++) {
    const centerDir = CITY_DIRS[c];
    const ref = Math.abs(centerDir.y) < 0.9 ? UP : new THREE.Vector3(1, 0, 0);
    tangentU.crossVectors(ref, centerDir).normalize();
    tangentV.crossVectors(centerDir, tangentU).normalize();

    for (let t = 0; t < towersPerCity; t++) {
      // Downtown core (tighter & taller) vs outer skyline ring
      const isCore = t < 20;
      const spreadRad = isCore
        ? 0.006 + Math.pow(rng(), 0.7) * 0.042
        : 0.032 + rng() * 0.068;
      const angle = rng() * Math.PI * 2;

      const sinA = Math.sin(spreadRad);
      const cosA = Math.cos(spreadRad);
      dir
        .copy(centerDir)
        .multiplyScalar(cosA)
        .addScaledVector(tangentU, Math.cos(angle) * sinA)
        .addScaledVector(tangentV, Math.sin(angle) * sinA)
        .normalize();

      const height = isCore
        ? 0.78 + rng() * 0.67 // 0.78..1.45
        : 0.35 + rng() * 0.55; // 0.35..0.90
      const widthX = isCore ? 0.11 + rng() * 0.09 : 0.08 + rng() * 0.08;
      const widthZ = isCore ? 0.11 + rng() * 0.09 : 0.08 + rng() * 0.08;

      // Embed base slightly (-0.06) into Earth's crust so no tower floats
      dummy.position.copy(dir).multiplyScalar(EARTH_RADIUS - 0.06);
      qAlign.setFromUnitVectors(UP, dir);
      qSpin.setFromAxisAngle(UP, rng() * Math.PI * 2);
      dummy.quaternion.copy(qAlign).multiply(qSpin);
      dummy.scale.set(widthX, height, widthZ);
      dummy.updateMatrix();

      mesh.setMatrixAt(idx, dummy.matrix);

      // Subtle skyline palette variation (warm gold, cyan glass, silver steel)
      const tintPick = rng();
      if (tintPick < 0.45) {
        color.setRGB(1.0, 0.92, 0.74);
      } else if (tintPick < 0.78) {
        color.setRGB(0.76, 0.94, 1.0);
      } else {
        color.setRGB(0.95, 0.96, 1.0);
      }
      mesh.setColorAt(idx, color);
      idx++;
    }
  }

  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  return { mesh, geom: towerGeom, mat: towerMat };
}

// ---------------------------------------------------------------------------
// Main Factory: createEarth()
// ---------------------------------------------------------------------------
export function createEarth() {
  const group = new THREE.Group();
  group.name = 'EarthGroup';

  const emergePosition = EMERGE_DIR.clone().multiplyScalar(EARTH_RADIUS);
  const cityPositions = CITY_DIRS.map((d) => d.clone().multiplyScalar(EARTH_RADIUS));

  // 1. Procedural Earth Surface Textures & Mesh
  const { albedoTex, roughnessTex, bumpTex } = generateEarthTextures();
  const earthGeom = new THREE.SphereGeometry(EARTH_RADIUS, 72, 48);
  const earthMat = new THREE.MeshStandardMaterial({
    map: albedoTex,
    roughnessMap: roughnessTex,
    roughness: 1.0,
    metalness: 0.08,
    bumpMap: bumpTex,
    bumpScale: 0.42,
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0.0,
  });
  const earthMesh = new THREE.Mesh(earthGeom, earthMat);
  earthMesh.name = 'EarthSurface';
  group.add(earthMesh);

  // 2. Magma Fracture + Night City Lights Overlay Sphere (radius = 18.04)
  const magmaGeom = new THREE.SphereGeometry(EARTH_RADIUS + 0.04, 72, 48);
  const magmaMat = new THREE.ShaderMaterial({
    vertexShader: MAGMA_VERT,
    fragmentShader: MAGMA_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uCrackProgress: { value: 0 },
      uBurnProgress: { value: 0 },
      uSunDir: { value: SUN_DIR.clone() },
      uCityDirs: { value: CITY_DIRS.map((d) => d.clone()) },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const magmaMesh = new THREE.Mesh(magmaGeom, magmaMat);
  magmaMesh.name = 'EarthMagmaAndLights';
  group.add(magmaMesh);

  // 3. 3D Glowing Skyscraper City Clusters (InstancedMesh)
  const windowTex = generateBuildingWindowTexture();
  const { mesh: citiesMesh, geom: towerGeom, mat: towerMat } = createCityClusters(windowTex);
  citiesMesh.name = 'EarthCities';
  group.add(citiesMesh);

  // 4. Cloud Layer (radius = 18.28)
  const cloudTex = generateCloudTexture();
  const cloudGeom = new THREE.SphereGeometry(EARTH_RADIUS + 0.28, 64, 40);
  const cloudMat = new THREE.MeshStandardMaterial({
    map: cloudTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    roughness: 0.94,
    metalness: 0.0,
    color: new THREE.Color(0xffffff),
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0.0,
  });
  const cloudMesh = new THREE.Mesh(cloudGeom, cloudMat);
  cloudMesh.name = 'EarthClouds';
  group.add(cloudMesh);

  // 5. Atmospheric Scattering Halo (Outer BackSide + Thin Inner Rim)
  const atmoOuterGeom = new THREE.SphereGeometry(EARTH_RADIUS + 1.35, 64, 40);
  const atmoOuterMat = new THREE.ShaderMaterial({
    vertexShader: ATMO_VERT,
    fragmentShader: ATMO_OUTER_FRAG,
    uniforms: {
      uBurnProgress: { value: 0 },
      uSunDir: { value: SUN_DIR.clone() },
      uTime: { value: 0 },
    },
    side: THREE.BackSide,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const atmoOuterMesh = new THREE.Mesh(atmoOuterGeom, atmoOuterMat);
  atmoOuterMesh.name = 'EarthAtmosphereOuter';
  group.add(atmoOuterMesh);

  const atmoInnerGeom = new THREE.SphereGeometry(EARTH_RADIUS + 0.38, 64, 40);
  const atmoInnerMat = new THREE.ShaderMaterial({
    vertexShader: ATMO_VERT,
    fragmentShader: ATMO_INNER_FRAG,
    uniforms: {
      uBurnProgress: { value: 0 },
      uSunDir: { value: SUN_DIR.clone() },
    },
    side: THREE.FrontSide,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const atmoInnerMesh = new THREE.Mesh(atmoInnerGeom, atmoInnerMat);
  atmoInnerMesh.name = 'EarthAtmosphereInner';
  group.add(atmoInnerMesh);

  // 6. Localized 3D Animated Ocean Surface & Emergence Foam Cap (Act 1 sea-level realism)
  const rippleGeom = createSphericalRippleGeometry(EARTH_RADIUS + 0.07, 0.62, 36, 64);
  const rippleMat = new THREE.ShaderMaterial({
    vertexShader: RIPPLE_VERT,
    fragmentShader: RIPPLE_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uRipple: { value: 0 },
      uSunDir: { value: SUN_DIR.clone() },
    },
    transparent: true,
    blending: THREE.NormalBlending,
    depthWrite: true,
    side: THREE.FrontSide,
  });
  const rippleMesh = new THREE.Mesh(rippleGeom, rippleMat);
  rippleMesh.name = 'OceanSurfaceCap';
  rippleMesh.visible = true;
  group.add(rippleMesh);

  // Pre-allocated scratch colors for zero-allocation update()
  const cloudWhite = new THREE.Color(0xffffff);
  const cloudBurn = new THREE.Color(0xff5a18);
  const cityNormalEmissive = new THREE.Color(0xffd27a);
  const cityBurnEmissive = new THREE.Color(0xff420a);
  const crustHeatColor = new THREE.Color(0x551200);

  function update(state, dt = 0, elapsed = 0) {
    const s = state || {};
    const crackProgress = s.crackProgress ?? 0;
    const burnProgress = s.burnProgress ?? 0;
    const shatterProgress = s.shatterProgress ?? 0;
    const emergeRipple = s.emergeRipple ?? 0;
    const earthVisible = s.earthVisible !== undefined ? s.earthVisible : true;

    group.visible = !!earthVisible;
    if (!earthVisible) {
      return;
    }

    // Update magma fractures & city lights
    magmaMat.uniforms.uTime.value = elapsed;
    magmaMat.uniforms.uCrackProgress.value = crackProgress;
    magmaMat.uniforms.uBurnProgress.value = burnProgress;

    // Subtle crust heating as planetary burn intensifies
    earthMat.emissive.copy(crustHeatColor);
    earthMat.emissiveIntensity = burnProgress * 0.45 + crackProgress * 0.35;

    // Clouds drift slowly and burn fiery orange / dissipate with burnProgress
    cloudMesh.rotation.y += dt * 0.018;
    cloudMat.color.copy(cloudWhite).lerp(cloudBurn, burnProgress);
    cloudMat.emissive.setRGB(burnProgress * 0.85, burnProgress * 0.22, 0.0);
    cloudMat.emissiveIntensity = burnProgress * 1.1;
    cloudMat.opacity = Math.max(0.08, 0.72 * (1.0 - burnProgress * 0.82));

    // Atmosphere shifts from Earth-blue to violent crimson-orange
    atmoOuterMat.uniforms.uBurnProgress.value = burnProgress;
    atmoOuterMat.uniforms.uTime.value = elapsed;
    atmoInnerMat.uniforms.uBurnProgress.value = burnProgress;

    // 3D skyscraper cities hide when shatterProgress > 0.05
    citiesMesh.visible = shatterProgress <= 0.05;
    if (citiesMesh.visible) {
      towerMat.emissive.copy(cityNormalEmissive).lerp(cityBurnEmissive, burnProgress);
      towerMat.emissiveIntensity = 1.9 + burnProgress * 0.8;
    }

    // 3D wavy ocean surface active during ocean emergence (Act 1) so zero z-fighting in space acts
    rippleMesh.visible = emergeRipple > 0.005 && burnProgress < 0.01;
    if (rippleMesh.visible) {
      rippleMat.uniforms.uTime.value = elapsed;
      rippleMat.uniforms.uRipple.value = emergeRipple;
    }
  }

  function dispose() {
    earthGeom.dispose();
    earthMat.dispose();
    albedoTex.dispose();
    roughnessTex.dispose();
    bumpTex.dispose();

    magmaGeom.dispose();
    magmaMat.dispose();

    towerGeom.dispose();
    towerMat.dispose();
    windowTex.dispose();

    cloudGeom.dispose();
    cloudMat.dispose();
    cloudTex.dispose();

    atmoOuterGeom.dispose();
    atmoOuterMat.dispose();
    atmoInnerGeom.dispose();
    atmoInnerMat.dispose();

    rippleGeom.dispose();
    rippleMat.dispose();
  }

  return {
    group,
    radius: EARTH_RADIUS,
    emergePosition,
    cityPositions,
    update,
    dispose,
  };
}
