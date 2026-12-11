import * as THREE from 'three';

const SPINE_COUNT = 64;
const RADIAL_SEGMENTS = 14;
const RING_VERTS = RADIAL_SEGMENTS + 1;
const DORSAL_START = 2;
const DORSAL_COUNT = 56;
const FIN_COUNT = 54;
const SCUTE_START = 4;
const SCUTE_COUNT = 46;

const MAX_JAW_RAD = (76 * Math.PI) / 180;
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const FALLBACK_UP = new THREE.Vector3(0, 0, 1);

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Anatomical radius profile along normalized spine s in [0..1] (0 = neck base, 1 = tail tip).
 */
function computeBodyRadius(s) {
  // Strong muscular neck -> broad chest -> powerful torso -> haunches -> sleek whip tail
  const neck = 0.62 + 0.12 * smoothstep(0.0, 0.08, s);
  const chest = 0.44 * Math.exp(-Math.pow((s - 0.16) / 0.11, 2));
  const torso = 0.24 * Math.exp(-Math.pow((s - 0.38) / 0.18, 2));
  const pelvis = 0.18 * Math.exp(-Math.pow((s - 0.56) / 0.11, 2));
  const base = neck + chest + torso + pelvis;
  const tailTaper = 1.0 - 0.93 * Math.pow(smoothstep(0.22, 1.0, s), 1.48);
  return Math.max(0.045, base * tailTaper);
}

/**
 * Evaluates a single overlapping hexagonal/diamond dragon scale height and distance metrics
 * in tileable UV space (u, v in [0..1]).
 */
function evalScaleField(u, v, cols, rows) {
  let bestH = -1.0;
  let bestEdge = 1.0;
  let bestRidge = 0.0;
  let bestRowBias = 0.0;
  let bestSeed = 0.0;

  const gx = u * cols;
  const gy = v * rows;
  const baseRow = Math.floor(gy);

  // Check overlapping rows (lower rows overlap upper rows along spine direction)
  for (let dr = -1; dr <= 1; dr++) {
    const row = baseRow + dr;
    const rowMod = ((row % rows) + rows) % rows;
    const stagger = (rowMod & 1) ? 0.5 : 0.0;
    const colFloat = gx - stagger;
    const baseCol = Math.floor(colFloat);

    for (let dc = -1; dc <= 1; dc++) {
      const col = baseCol + dc;
      const colMod = ((col % cols) + cols) % cols;

      // Local coordinates relative to scale center: lx in [-1, 1], ly in [-1, 1]
      const lx = (colFloat - (col + 0.5)) * 2.0;
      const ly = (gy - (row + 0.5)) * 2.0;

      // Pointed hexagonal / diamond Eastern dragon scale silhouette
      const ax = Math.abs(lx);
      const ay = ly; // +ly is the overlapping pointed tip
      // Diamond-shield SDF: wider shoulders, pointed rear tip
      let d;
      if (ay >= -0.15) {
        d = ax * 0.88 + Math.pow(Math.max(0, (ay + 0.15) / 1.38), 1.35) * 0.95;
      } else {
        d = Math.hypot(ax * 0.92, (ay + 0.15) * 1.15);
      }

      if (d < 1.06) {
        // Deterministic per-scale subtle variation
        const seed = Math.sin(colMod * 127.1 + rowMod * 311.7) * 43758.5453;
        const frac = seed - Math.floor(seed);

        // Bevel profile: crisp raised rim, domed body, central longitudinal keel ridge
        const edgeDist = clamp(1.0 - d, 0, 1);
        const bevel = smoothstep(0.0, 0.24, edgeDist);
        const dome = Math.sqrt(clamp(1.0 - d * d * 0.72, 0.02, 1.0));
        const keel = Math.exp(-ax * ax * 14.0) * smoothstep(-0.6, 0.85, ay) * 0.22;
        const lipLift = smoothstep(-0.4, 0.9, ay) * 0.28;

        // Overlapping priority: scales further down (+dr) overlap scales above them
        const layerPriority = (dr + 1) * 0.42;
        const h = bevel * (0.55 * dome + 0.35 + keel + lipLift) + layerPriority;

        if (h > bestH) {
          bestH = h;
          bestEdge = edgeDist;
          bestRidge = keel;
          bestRowBias = clamp((ay + 0.8) / 1.8, 0, 1);
          bestSeed = frac;
        }
      }
    }
  }

  return { h: Math.max(0, bestH), edge: bestEdge, ridge: bestRidge, tip: bestRowBias, seed: bestSeed };
}

/**
 * Generates high-resolution procedural PBR dragon scale textures:
 * - Albedo (1024x1024): deep abyssal obsidian-sapphire scales with metallic gold-copper rims
 * - Normal (1024x1024): Sobel-derived tangent-space bevelled scale normal map
 * - Roughness (512x512): glossy wet/metallic scale faces with matte crevices
 * - EmissiveMask (512x512): glowing seams & scale rims for abyssal cyan / molten fire veins
 */
function createDragonScaleTextures(texturesOut) {
  const SIZE = 1024;
  const RSIZE = 512;
  const COLS = 16;
  const ROWS = 20;

  const heightBuf = new Float32Array(SIZE * SIZE);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = SIZE;
  colorCanvas.height = SIZE;
  const colorCtx = colorCanvas.getContext('2d');
  const colorImg = colorCtx.createImageData(SIZE, SIZE);
  const cData = colorImg.data;

  // Pass 1: evaluate analytical scale field for 1024x1024 Albedo + Heightfield
  for (let y = 0; y < SIZE; y++) {
    const v = y / SIZE;
    for (let x = 0; x < SIZE; x++) {
      const u = x / SIZE;
      const f = evalScaleField(u, v, COLS, ROWS);
      const idx = y * SIZE + x;
      heightBuf[idx] = f.h;

      const p = idx * 4;
      const edge = f.edge;
      const seam = 1.0 - smoothstep(0.0, 0.14, edge);
      const rimMask = smoothstep(0.03, 0.11, edge) * (1.0 - smoothstep(0.11, 0.24, edge));
      const tipMask = smoothstep(0.45, 0.95, f.tip);
      const grain = ((Math.sin(u * 420.0 + v * 130.0) * Math.cos(v * 380.0 - u * 90.0)) * 0.5 + 0.5) * 0.08;

      // Base deep abyssal obsidian-sapphire palette
      const varShade = 0.86 + f.seed * 0.28;
      let r = (10 + 14 * f.tip + 22 * f.ridge) * varShade;
      let g = (20 + 28 * f.tip + 42 * f.ridge + 16 * grain) * varShade;
      let b = (42 + 48 * f.tip + 62 * f.ridge + 24 * grain) * varShade;

      // Subtle iridescent teal-azure highlight along center ridge
      r += f.ridge * 18;
      g += f.ridge * 46;
      b += f.ridge * 72;

      // Metallic gold-copper scale rims (stronger near pointed overlapping tips)
      const goldStrength = rimMask * (0.55 + 0.45 * tipMask);
      r = r * (1 - goldStrength) + (196 + f.seed * 34) * goldStrength;
      g = g * (1 - goldStrength) + (136 + f.seed * 26) * goldStrength;
      b = b * (1 - goldStrength) + (64 + f.seed * 18) * goldStrength;

      // Deep dark occlusion in seams between overlapping scales
      const ao = 1.0 - seam * 0.82;
      cData[p] = clamp(Math.round(r * ao), 0, 255);
      cData[p + 1] = clamp(Math.round(g * ao), 0, 255);
      cData[p + 2] = clamp(Math.round(b * ao), 0, 255);
      cData[p + 3] = 255;
    }
  }
  colorCtx.putImageData(colorImg, 0, 0);

  // Pass 2: 1024x1024 Tangent-Space Normal Map via Sobel on heightBuf
  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = SIZE;
  normalCanvas.height = SIZE;
  const normalCtx = normalCanvas.getContext('2d');
  const normalImg = normalCtx.createImageData(SIZE, SIZE);
  const nData = normalImg.data;
  const normalStrength = 4.2;

  for (let y = 0; y < SIZE; y++) {
    const ym = (y - 1 + SIZE) & (SIZE - 1);
    const yp = (y + 1) & (SIZE - 1);
    for (let x = 0; x < SIZE; x++) {
      const xm = (x - 1 + SIZE) & (SIZE - 1);
      const xp = (x + 1) & (SIZE - 1);

      const tl = heightBuf[ym * SIZE + xm];
      const t = heightBuf[ym * SIZE + x];
      const tr = heightBuf[ym * SIZE + xp];
      const l = heightBuf[y * SIZE + xm];
      const r = heightBuf[y * SIZE + xp];
      const bl = heightBuf[yp * SIZE + xm];
      const b = heightBuf[yp * SIZE + x];
      const br = heightBuf[yp * SIZE + xp];

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * normalStrength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * normalStrength;

      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const p = (y * SIZE + x) * 4;
      nData[p] = clamp(Math.round((nx * 0.5 + 0.5) * 255), 0, 255);
      nData[p + 1] = clamp(Math.round((ny * 0.5 + 0.5) * 255), 0, 255);
      nData[p + 2] = clamp(Math.round((nz * 0.5 + 0.5) * 255), 0, 255);
      nData[p + 3] = 255;
    }
  }
  normalCtx.putImageData(normalImg, 0, 0);

  // Pass 3: 512x512 Roughness Map & 512x512 Emissive Vein Map
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = RSIZE;
  roughCanvas.height = RSIZE;
  const roughCtx = roughCanvas.getContext('2d');
  const roughImg = roughCtx.createImageData(RSIZE, RSIZE);
  const rData = roughImg.data;

  const emCanvas = document.createElement('canvas');
  emCanvas.width = RSIZE;
  emCanvas.height = RSIZE;
  const emCtx = emCanvas.getContext('2d');
  const emImg = emCtx.createImageData(RSIZE, RSIZE);
  const eData = emImg.data;

  for (let y = 0; y < RSIZE; y++) {
    const v = y / RSIZE;
    for (let x = 0; x < RSIZE; x++) {
      const u = x / RSIZE;
      const f = evalScaleField(u, v, COLS, ROWS);
      const p = (y * RSIZE + x) * 4;

      const seam = 1.0 - smoothstep(0.0, 0.16, f.edge);
      const rimMask = smoothstep(0.03, 0.12, f.edge) * (1.0 - smoothstep(0.12, 0.25, f.edge));

      // Glossy metallic/wet scale center & golden rim (low roughness), matte dark crevices (high roughness)
      const roughVal = clamp(0.26 + seam * 0.62 - rimMask * 0.14 - f.ridge * 0.12 + (f.seed - 0.5) * 0.1, 0.1, 0.96);
      const rv = Math.round(roughVal * 255);
      rData[p] = rv;
      rData[p + 1] = rv;
      rData[p + 2] = rv;
      rData[p + 3] = 255;

      // Emissive magma/energy veins brightest in scale seams & subtle sheen on rims
      const emVal = clamp(0.16 + seam * 0.84 + rimMask * 0.35 + f.ridge * 0.12, 0.0, 1.0);
      const ev = Math.round(emVal * 255);
      eData[p] = ev;
      eData[p + 1] = ev;
      eData[p + 2] = ev;
      eData[p + 3] = 255;
    }
  }
  roughCtx.putImageData(roughImg, 0, 0);
  emCtx.putImageData(emImg, 0, 0);

  const setupTex = (canvas, isColor) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 16);
    tex.anisotropy = 8;
    if (isColor) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    tex.needsUpdate = true;
    texturesOut.push(tex);
    return tex;
  };

  return {
    map: setupTex(colorCanvas, true),
    normalMap: setupTex(normalCanvas, false),
    roughnessMap: setupTex(roughCanvas, false),
    emissiveMap: setupTex(emCanvas, false),
  };
}

/**
 * Generates a fierce luminous reptilian slit-pupil eye texture (256x256).
 */
function createSlitEyeTexture(texturesOut) {
  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');

  // Outer dark sclera rim
  ctx.fillStyle = '#070a10';
  ctx.fillRect(0, 0, S, S);

  // Luminous iris radial gradient (white-tinted so material color/emissive tints it cleanly!)
  const grad = ctx.createRadialGradient(S * 0.5, S * 0.5, S * 0.05, S * 0.5, S * 0.5, S * 0.46);
  grad.addColorStop(0.0, '#ffffff');
  grad.addColorStop(0.32, '#eefaff');
  grad.addColorStop(0.68, '#a8dcff');
  grad.addColorStop(0.88, '#284566');
  grad.addColorStop(1.0, '#04060a');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(S * 0.5, S * 0.5, S * 0.46, 0, Math.PI * 2);
  ctx.fill();

  // Radial iris striations
  ctx.save();
  ctx.translate(S * 0.5, S * 0.5);
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,255,255,0.28)' : 'rgba(10,20,35,0.22)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * S * 0.12, Math.sin(a) * S * 0.12);
    ctx.lineTo(Math.cos(a) * S * 0.44, Math.sin(a) * S * 0.44);
    ctx.stroke();
  }
  ctx.restore();

  // Razor-sharp vertical reptilian slit pupil
  ctx.fillStyle = '#020204';
  ctx.beginPath();
  ctx.ellipse(S * 0.5, S * 0.5, S * 0.062, S * 0.36, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle specular glint
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.arc(S * 0.41, S * 0.36, S * 0.045, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  texturesOut.push(tex);
  return tex;
}

/**
 * Builds a single continuous dynamically deformed tubular BufferGeometry (64 x 14).
 */
function createDynamicBodyGeometry(geometriesOut) {
  const vertexCount = SPINE_COUNT * RING_VERTS;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);

  for (let i = 0; i < SPINE_COUNT; i++) {
    const v = i / (SPINE_COUNT - 1);
    for (let j = 0; j < RING_VERTS; j++) {
      const u = j / RADIAL_SEGMENTS;
      const idx = i * RING_VERTS + j;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
      // Default non-zero normal
      normals[idx * 3 + 1] = 1;
    }
  }

  const indices = [];
  for (let i = 0; i < SPINE_COUNT - 1; i++) {
    const rowA = i * RING_VERTS;
    const rowB = (i + 1) * RING_VERTS;
    for (let j = 0; j < RADIAL_SEGMENTS; j++) {
      const a = rowA + j;
      const b = rowA + j + 1;
      const c = rowB + j;
      const d = rowB + j + 1;
      // Outward-facing CCW winding (spine advances from head i=0 toward tail i=63 along -Z)
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  const normAttr = new THREE.BufferAttribute(normals, 3);
  normAttr.setUsage(THREE.DynamicDrawUsage);

  geo.setAttribute('position', posAttr);
  geo.setAttribute('normal', normAttr);
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geometriesOut.push(geo);
  return geo;
}

/**
 * Builds a tapered organic curved horn / antler geometry along a CatmullRomCurve3.
 */
function createTaperedTubeGeometry(points, tubularSegments, radialSegments, rStart, rEnd, geometriesOut) {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, tubularSegments, 1.0, radialSegments, false);
  const pos = geo.attributes.position;
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const center = new THREE.Vector3();
  const v = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    curve.getPointAt(t, center);
    const radius = rStart * Math.pow(1.0 - t, 0.85) + rEnd * t;
    for (let j = 0; j <= radialSegments; j++) {
      const idx = i * (radialSegments + 1) + j;
      v.fromBufferAttribute(pos, idx).sub(center).multiplyScalar(radius).add(center);
      pos.setXYZ(idx, v.x, v.y, v.z);
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geometriesOut.push(geo);
  return geo;
}

/**
 * Builds a curved swept-back dorsal spine geometry.
 */
function createDorsalSpineGeometry(geometriesOut) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0.08, 0.24, -0.34, 0.68);
  shape.quadraticCurveTo(-0.18, 0.24, -0.22, 0.0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.04);
  // Rotate so spine blade lies in Y-Z plane (sweeping backward along -Z, rising along +Y)
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  geometriesOut.push(geo);
  return geo;
}

/**
 * Builds a translucent swept dorsal membrane fin sail geometry.
 */
function createDorsalFinGeometry(geometriesOut) {
  const shape = new THREE.Shape();
  shape.moveTo(0.28, 0.0);
  shape.quadraticCurveTo(0.06, 0.56, -0.42, 0.82);
  shape.quadraticCurveTo(-0.34, 0.34, -0.48, 0.0);
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape, 8);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  geometriesOut.push(geo);
  return geo;
}

/**
 * Builds a curved Eastern dragon ventral belly scute plate.
 */
function createBellyScuteGeometry(geometriesOut) {
  const geo = new THREE.CylinderGeometry(0.98, 0.94, 0.42, 8, 1, true, Math.PI * 0.68, Math.PI * 0.64);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  geometriesOut.push(geo);
  return geo;
}

/**
 * Builds the detailed sculpted predatory Eastern dragon head with articulated hinged lower jaw.
 */
function buildDragonHead(mats, eyeTex, geometriesOut, materialsOut) {
  const headGroup = new THREE.Group();
  headGroup.name = 'DragonHead';

  const trackGeo = (g) => {
    geometriesOut.push(g);
    return g;
  };

  // 1. Upper Cranium / Skull
  const craniumGeo = trackGeo(new THREE.SphereGeometry(0.86, 20, 16));
  craniumGeo.scale(0.95, 0.82, 1.32);
  const cranium = new THREE.Mesh(craniumGeo, mats.body);
  cranium.position.set(0, 0.12, 0.08);
  headGroup.add(cranium);

  // 2. Sculpted Long Upper Snout
  const snoutGeo = trackGeo(new THREE.CylinderGeometry(0.36, 0.64, 1.85, 14, 4));
  snoutGeo.rotateX(Math.PI / 2);
  snoutGeo.scale(1.02, 0.62, 1.0);
  const snout = new THREE.Mesh(snoutGeo, mats.body);
  snout.position.set(0, 0.06, 1.32);
  headGroup.add(snout);

  // Dorsal nasal ridge crest along snout
  const nasalRidgeGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.24, 1.55));
  const nasalRidge = new THREE.Mesh(nasalRidgeGeo, mats.goldArmor);
  nasalRidge.position.set(0, 0.34, 1.24);
  nasalRidge.rotation.x = 0.09;
  headGroup.add(nasalRidge);

  // Upturned imperial nose tip & flared nostrils
  const noseTipGeo = trackGeo(new THREE.SphereGeometry(0.35, 14, 12));
  noseTipGeo.scale(1.18, 0.78, 0.92);
  const noseTip = new THREE.Mesh(noseTipGeo, mats.body);
  noseTip.position.set(0, 0.14, 2.22);
  headGroup.add(noseTip);

  const nostrilRidgeGeo = trackGeo(new THREE.TorusGeometry(0.13, 0.055, 8, 14, Math.PI * 1.4));
  const nostrilHoleGeo = trackGeo(new THREE.SphereGeometry(0.095, 8, 8));
  for (const side of [-1, 1]) {
    const nRidge = new THREE.Mesh(nostrilRidgeGeo, mats.goldArmor);
    nRidge.position.set(side * 0.27, 0.21, 2.15);
    nRidge.rotation.set(0.25, side * 0.75, side * 0.3);
    headGroup.add(nRidge);

    const nHole = new THREE.Mesh(nostrilHoleGeo, mats.darkInner);
    nHole.position.set(side * 0.27, 0.19, 2.22);
    headGroup.add(nHole);
  }

  // 3. Fierce Bony Brow Ridges & Cheek Armor Plates
  const browGeo = trackGeo(new THREE.ConeGeometry(0.18, 1.08, 7));
  browGeo.rotateX(-Math.PI * 0.56);
  const cheekGeo = trackGeo(new THREE.BoxGeometry(0.22, 0.36, 1.05));
  const spikeGeo = trackGeo(new THREE.ConeGeometry(0.09, 0.55, 6));
  spikeGeo.rotateX(-Math.PI * 0.45);

  for (const side of [-1, 1]) {
    const brow = new THREE.Mesh(browGeo, mats.goldArmor);
    brow.position.set(side * 0.56, 0.44, 0.58);
    brow.rotation.set(0.18, side * 0.24, side * -0.25);
    headGroup.add(brow);

    const cheek = new THREE.Mesh(cheekGeo, mats.goldArmor);
    cheek.position.set(side * 0.68, -0.08, 0.32);
    cheek.rotation.set(-0.08, side * 0.26, side * 0.22);
    headGroup.add(cheek);

    // Swept cheek spikes
    const cSpike = new THREE.Mesh(spikeGeo, mats.horn);
    cSpike.position.set(side * 0.82, -0.14, -0.22);
    cSpike.rotation.set(0.12, side * 0.35, 0);
    headGroup.add(cSpike);
  }

  // 4. Fierce Glowing Slit-Pupil Eyes
  const eyeMat = new THREE.MeshPhysicalMaterial({
    map: eyeTex,
    emissiveMap: eyeTex,
    color: new THREE.Color(0x00e5ff),
    emissive: new THREE.Color(0x00e5ff),
    emissiveIntensity: 2.2,
    roughness: 0.08,
    metalness: 0.1,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });
  materialsOut.push(eyeMat);

  const eyeGeo = trackGeo(new THREE.SphereGeometry(0.2, 16, 14));
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(side * 0.54, 0.24, 0.72);
    // SphereGeometry UV center (0.5, 0.5) sits at local +X; orient iris forward-outward
    eye.rotation.set(0, side > 0 ? -Math.PI * 0.28 : Math.PI * 1.28, 0);
    headGroup.add(eye);
  }

  // 5. Branching Golden-Ivory Antler Horns
  for (const side of [-1, 1]) {
    const mainBeamGeo = createTaperedTubeGeometry(
      [
        new THREE.Vector3(side * 0.36, 0.52, -0.05),
        new THREE.Vector3(side * 0.62, 0.92, -0.78),
        new THREE.Vector3(side * 0.82, 1.24, -1.68),
        new THREE.Vector3(side * 0.68, 1.56, -2.55),
      ],
      18,
      8,
      0.16,
      0.025,
      geometriesOut
    );
    headGroup.add(new THREE.Mesh(mainBeamGeo, mats.horn));

    const tine1Geo = createTaperedTubeGeometry(
      [
        new THREE.Vector3(side * 0.64, 0.94, -0.84),
        new THREE.Vector3(side * 0.96, 1.32, -1.16),
        new THREE.Vector3(side * 1.12, 1.72, -1.36),
      ],
      10,
      6,
      0.095,
      0.018,
      geometriesOut
    );
    headGroup.add(new THREE.Mesh(tine1Geo, mats.horn));

    const tine2Geo = createTaperedTubeGeometry(
      [
        new THREE.Vector3(side * 0.78, 1.22, -1.64),
        new THREE.Vector3(side * 1.15, 1.58, -2.02),
        new THREE.Vector3(side * 1.28, 1.92, -2.28),
      ],
      10,
      6,
      0.075,
      0.014,
      geometriesOut
    );
    headGroup.add(new THREE.Mesh(tine2Geo, mats.horn));
  }

  // 6. Flowing Twin Whiskers (TubeGeometry) - animated subtly in update()
  const whiskerMeshes = [];
  for (const side of [-1, 1]) {
    const whiskerGeo = createTaperedTubeGeometry(
      [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(side * 0.55, -0.14, -0.45),
        new THREE.Vector3(side * 1.18, 0.08, -1.35),
        new THREE.Vector3(side * 1.52, -0.22, -2.45),
        new THREE.Vector3(side * 1.38, 0.16, -3.45),
      ],
      22,
      6,
      0.048,
      0.008,
      geometriesOut
    );
    const whisker = new THREE.Mesh(whiskerGeo, mats.goldArmor);
    whisker.position.set(side * 0.34, 0.02, 2.02);
    headGroup.add(whisker);
    whiskerMeshes.push(whisker);
  }

  // 7. Swept-Back Translucent Mane Fins
  const maneFinGeo = createDorsalFinGeometry(geometriesOut);
  const maneConfigs = [
    { pos: [0, 0.56, -0.48], rot: [-0.22, 0, 0], scale: [1.0, 1.25, 1.35] },
    { pos: [0.58, 0.28, -0.42], rot: [-0.12, 0.28, -0.82], scale: [0.9, 1.15, 1.25] },
    { pos: [-0.58, 0.28, -0.42], rot: [-0.12, -0.28, 0.82], scale: [0.9, 1.15, 1.25] },
    { pos: [0.72, -0.06, -0.32], rot: [0.05, 0.36, -1.25], scale: [0.85, 1.0, 1.1] },
    { pos: [-0.72, -0.06, -0.32], rot: [0.05, -0.36, 1.25], scale: [0.85, 1.0, 1.1] },
  ];
  for (const cfg of maneConfigs) {
    const fin = new THREE.Mesh(maneFinGeo, mats.fin);
    fin.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
    fin.rotation.set(cfg.rot[0], cfg.rot[1], cfg.rot[2]);
    fin.scale.set(cfg.scale[0], cfg.scale[1], cfg.scale[2]);
    headGroup.add(fin);
  }

  // 8. Upper Jaw Fangs
  const bigFangGeo = trackGeo(new THREE.ConeGeometry(0.065, 0.42, 7));
  bigFangGeo.rotateX(Math.PI);
  const smallToothGeo = trackGeo(new THREE.ConeGeometry(0.038, 0.22, 6));
  smallToothGeo.rotateX(Math.PI);

  for (const side of [-1, 1]) {
    // Long curved upper canine
    const canine = new THREE.Mesh(bigFangGeo, mats.fang);
    canine.position.set(side * 0.29, -0.22, 1.92);
    canine.rotation.x = -0.14;
    headGroup.add(canine);

    // Mid-snout teeth
    for (let k = 0; k < 4; k++) {
      const tooth = new THREE.Mesh(smallToothGeo, mats.fang);
      tooth.position.set(side * (0.35 + k * 0.03), -0.16, 1.56 - k * 0.28);
      tooth.rotation.x = -0.1;
      headGroup.add(tooth);
    }
  }

  // 9. Articulated Hinged Lower Jaw (rotates open up to ~76 deg)
  const lowerJawGroup = new THREE.Group();
  lowerJawGroup.name = 'DragonLowerJaw';
  lowerJawGroup.position.set(0, -0.2, 0.18);
  headGroup.add(lowerJawGroup);

  const mandibleGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.54, 1.95, 12, 3));
  mandibleGeo.rotateX(Math.PI / 2);
  mandibleGeo.scale(0.95, 0.45, 1.0);
  const mandible = new THREE.Mesh(mandibleGeo, mats.body);
  mandible.position.set(0, -0.06, 0.96);
  lowerJawGroup.add(mandible);

  const chinPlateGeo = trackGeo(new THREE.SphereGeometry(0.32, 12, 10));
  chinPlateGeo.scale(0.92, 0.56, 1.35);
  const chinPlate = new THREE.Mesh(chinPlateGeo, mats.goldArmor);
  chinPlate.position.set(0, -0.16, 1.72);
  lowerJawGroup.add(chinPlate);

  // Chin mane tuft
  const chinFin = new THREE.Mesh(maneFinGeo, mats.fin);
  chinFin.position.set(0, -0.22, 1.18);
  chinFin.rotation.set(0.25, 0, Math.PI);
  chinFin.scale.set(0.7, 0.65, 0.85);
  lowerJawGroup.add(chinFin);

  // Lower jaw fangs
  const lowerFangGeo = trackGeo(new THREE.ConeGeometry(0.056, 0.34, 7));
  const lowerSmallGeo = trackGeo(new THREE.ConeGeometry(0.034, 0.19, 6));
  for (const side of [-1, 1]) {
    const lCanine = new THREE.Mesh(lowerFangGeo, mats.fang);
    lCanine.position.set(side * 0.24, 0.14, 1.66);
    lCanine.rotation.x = 0.16;
    lowerJawGroup.add(lCanine);

    for (let k = 0; k < 4; k++) {
      const lTooth = new THREE.Mesh(lowerSmallGeo, mats.fang);
      lTooth.position.set(side * (0.29 + k * 0.03), 0.1, 1.32 - k * 0.26);
      lTooth.rotation.x = 0.1;
      lowerJawGroup.add(lTooth);
    }
  }

  // 10. Glowing Inner Throat Plasma Core (flares intensely on jawOpen / fireCharge)
  const throatCoreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0x00d8ff),
    transparent: true,
    opacity: 0.2,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  materialsOut.push(throatCoreMat);

  const throatHaloMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0xff6600),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  materialsOut.push(throatHaloMat);

  const throatSphereGeo = trackGeo(new THREE.SphereGeometry(0.36, 14, 12));
  const throatCore = new THREE.Mesh(throatSphereGeo, throatCoreMat);
  throatCore.position.set(0, -0.06, 0.68);
  headGroup.add(throatCore);

  const throatConeGeo = trackGeo(new THREE.ConeGeometry(0.38, 1.35, 14, 1, true));
  throatConeGeo.rotateX(-Math.PI / 2);
  const throatCone = new THREE.Mesh(throatConeGeo, throatHaloMat);
  throatCone.position.set(0, -0.06, 1.24);
  headGroup.add(throatCone);

  // Exact world-space mouth anchor inside open jaws (for fireball suction & solar beam origin)
  const mouthAnchor = new THREE.Object3D();
  mouthAnchor.position.set(0, -0.1, 1.48);
  headGroup.add(mouthAnchor);

  return {
    headGroup,
    lowerJawGroup,
    eyeMat,
    throatCore,
    throatCone,
    throatCoreMat,
    throatHaloMat,
    whiskerMeshes,
    mouthAnchor,
  };
}

/**
 * Builds one articulated clawed Eastern dragon leg.
 */
function buildDragonLeg(side, isFront, mats, sharedGeos) {
  const hipGroup = new THREE.Group();

  const scale = isFront ? 1.0 : 0.92;
  hipGroup.scale.setScalar(scale);

  // Upper muscular limb
  const upperMesh = new THREE.Mesh(sharedGeos.upperLimb, mats.body);
  upperMesh.position.set(0, -0.58, 0);
  hipGroup.add(upperMesh);

  // Elbow / knee armor & swept mane fin
  const elbowFin = new THREE.Mesh(sharedGeos.elbowFin, mats.fin);
  elbowFin.position.set(side * 0.05, -1.06, -0.16);
  elbowFin.rotation.set(-0.25, side * 0.15, side * -0.2);
  elbowFin.scale.set(0.65, 0.72, 0.8);
  hipGroup.add(elbowFin);

  // Forearm pivot
  const forearmGroup = new THREE.Group();
  forearmGroup.position.set(0, -1.12, 0);
  hipGroup.add(forearmGroup);

  const lowerMesh = new THREE.Mesh(sharedGeos.lowerLimb, mats.body);
  lowerMesh.position.set(0, -0.5, 0.12);
  lowerMesh.rotation.x = 0.24;
  forearmGroup.add(lowerMesh);

  // Wrist & 4 imperial curved talons (3 forward + 1 rear dewclaw)
  const pawGroup = new THREE.Group();
  pawGroup.position.set(0, -0.96, 0.25);
  forearmGroup.add(pawGroup);

  const wrist = new THREE.Mesh(sharedGeos.wrist, mats.goldArmor);
  pawGroup.add(wrist);

  const clawAngles = [-0.36, 0, 0.36];
  for (let c = 0; c < 3; c++) {
    const claw = new THREE.Mesh(sharedGeos.claw, mats.fang);
    claw.position.set(clawAngles[c] * 0.34, -0.14, 0.24);
    claw.rotation.set(0.92, clawAngles[c] * 0.6, 0);
    pawGroup.add(claw);
  }
  // Opposable dewclaw
  const dewclaw = new THREE.Mesh(sharedGeos.claw, mats.fang);
  dewclaw.position.set(side * -0.12, -0.12, -0.16);
  dewclaw.rotation.set(-0.75, 0, 0);
  dewclaw.scale.setScalar(0.75);
  pawGroup.add(dewclaw);

  return { hipGroup, forearmGroup, side, isFront };
}

/**
 * Builds the ornate sweeping Eastern tail plume/fin attached to the final spine ring.
 */
function buildTailPlume(mats, geometriesOut) {
  const tailGroup = new THREE.Group();
  tailGroup.name = 'DragonTailPlume';

  const bladeGeo = createDorsalFinGeometry(geometriesOut);

  // Central golden spine spear
  const spearGeo = new THREE.ConeGeometry(0.11, 2.2, 8);
  spearGeo.rotateX(-Math.PI / 2);
  geometriesOut.push(spearGeo);
  const spear = new THREE.Mesh(spearGeo, mats.goldArmor);
  spear.position.set(0, 0, -1.05);
  tailGroup.add(spear);

  // Layered imperial fan blades
  const blades = [
    { pos: [0, 0.06, -0.4], rot: [0.08, 0, 0], scale: [1.1, 1.55, 2.35] },
    { pos: [0, -0.06, -0.45], rot: [-0.08, 0, Math.PI], scale: [1.0, 1.35, 2.1] },
    { pos: [0.06, 0.02, -0.5], rot: [0.0, 0.14, -Math.PI * 0.42], scale: [0.95, 1.25, 1.95] },
    { pos: [-0.06, 0.02, -0.5], rot: [0.0, -0.14, Math.PI * 0.42], scale: [0.95, 1.25, 1.95] },
    { pos: [0.05, -0.04, -0.95], rot: [0.0, 0.22, -Math.PI * 0.65], scale: [0.85, 1.05, 1.65] },
    { pos: [-0.05, -0.04, -0.95], rot: [0.0, -0.22, Math.PI * 0.65], scale: [0.85, 1.05, 1.65] },
  ];
  for (const b of blades) {
    const mesh = new THREE.Mesh(bladeGeo, mats.fin);
    mesh.position.set(b.pos[0], b.pos[1], b.pos[2]);
    mesh.rotation.set(b.rot[0], b.rot[1], b.rot[2]);
    mesh.scale.set(b.scale[0], b.scale[1], b.scale[2]);
    tailGroup.add(mesh);
  }

  return tailGroup;
}

/**
 * Creates a hyper-realistic procedural Eastern serpentine dragon in pure Three.js.
 */
export function createDragon() {
  const group = new THREE.Group();
  group.name = 'EasternSerpentineDragon';

  const geometries = [];
  const materials = [];
  const textures = [];

  // 1. Procedural High-Resolution PBR Scale & Eye Textures
  const scaleTex = createDragonScaleTextures(textures);
  const eyeTex = createSlitEyeTexture(textures);

  // 2. Materials
  const bodyMat = new THREE.MeshPhysicalMaterial({
    map: scaleTex.map,
    normalMap: scaleTex.normalMap,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughnessMap: scaleTex.roughnessMap,
    emissiveMap: scaleTex.emissiveMap,
    metalness: 0.5,
    roughness: 0.34,
    clearcoat: 0.45,
    clearcoatRoughness: 0.22,
    iridescence: 0.55,
    emissive: new THREE.Color(0x00aaff),
    emissiveIntensity: 0.15,
  });

  const goldArmorMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xc89a48),
    metalness: 0.82,
    roughness: 0.26,
    clearcoat: 0.35,
    clearcoatRoughness: 0.2,
    emissive: new THREE.Color(0x005588),
    emissiveIntensity: 0.08,
  });

  const hornMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xe6d3a7),
    metalness: 0.28,
    roughness: 0.36,
    clearcoat: 0.3,
    emissive: new THREE.Color(0x22180a),
    emissiveIntensity: 0.05,
  });

  const fangMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xf6f0e2),
    metalness: 0.08,
    roughness: 0.18,
    clearcoat: 0.65,
  });

  const finMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x165a8a),
    emissive: new THREE.Color(0x00aaff),
    emissiveIntensity: 0.35,
    metalness: 0.2,
    roughness: 0.25,
    transparent: true,
    opacity: 0.68,
    side: THREE.DoubleSide,
    depthWrite: false,
    iridescence: 0.75,
  });

  const darkInnerMat = new THREE.MeshBasicMaterial({ color: 0x050304 });

  materials.push(bodyMat, goldArmorMat, hornMat, fangMat, finMat, darkInnerMat);

  const mats = {
    body: bodyMat,
    goldArmor: goldArmorMat,
    horn: hornMat,
    fang: fangMat,
    fin: finMat,
    darkInner: darkInnerMat,
  };

  // 3. Continuous Muscular Tubular Body Mesh (64 spine rings x 14 radial segments)
  const bodyGeo = createDynamicBodyGeometry(geometries);
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.frustumCulled = false;
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  group.add(bodyMesh);

  // Precompute radial cross-section profile (dorsal crest + muscular flanks + ventral belly ridge)
  const bodyRadii = new Float32Array(SPINE_COUNT);
  for (let i = 0; i < SPINE_COUNT; i++) {
    bodyRadii[i] = computeBodyRadius(i / (SPINE_COUNT - 1));
  }

  const radialX = new Float32Array(RING_VERTS);
  const radialY = new Float32Array(RING_VERTS);
  for (let j = 0; j < RING_VERTS; j++) {
    const theta = (j / RADIAL_SEGMENTS) * Math.PI * 2; // 0 = dorsal +Y, PI = ventral -Y
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);

    // Subtle dorsal peak at theta=0, slight lateral oval, flattened ventral belly with central keel at theta=PI
    const dorsalCrest = Math.pow(Math.max(0, cosT), 6) * 0.11;
    const bellyFlat = Math.pow(Math.max(0, -cosT), 2) * 0.14;
    const bellyKeel = Math.pow(Math.max(0, -cosT), 8) * 0.09;

    radialX[j] = sinT * 0.94;
    radialY[j] = cosT * (1.06 + dorsalCrest - bellyFlat + bellyKeel);
  }

  // 4. Sculpted Predatory Eastern Head
  const headRig = buildDragonHead(mats, eyeTex, geometries, materials);
  group.add(headRig.headGroup);

  // 5. Dorsal Ridge Spines, Dorsal Membrane Fins, Ventral Belly Scutes (InstancedMesh)
  const dorsalSpineGeo = createDorsalSpineGeometry(geometries);
  const dorsalSpines = new THREE.InstancedMesh(dorsalSpineGeo, goldArmorMat, DORSAL_COUNT);
  dorsalSpines.frustumCulled = false;
  dorsalSpines.castShadow = true;
  group.add(dorsalSpines);

  const dorsalFinGeo = createDorsalFinGeometry(geometries);
  const dorsalFins = new THREE.InstancedMesh(dorsalFinGeo, finMat, FIN_COUNT);
  dorsalFins.frustumCulled = false;
  group.add(dorsalFins);

  const bellyScuteGeo = createBellyScuteGeometry(geometries);
  const bellyScutes = new THREE.InstancedMesh(bellyScuteGeo, goldArmorMat, SCUTE_COUNT);
  bellyScutes.frustumCulled = false;
  group.add(bellyScutes);

  // 6. Four Articulated Clawed Eastern Legs (shared geometries)
  const legGeos = {
    upperLimb: new THREE.CapsuleGeometry(0.24, 0.72, 6, 10),
    lowerLimb: new THREE.CapsuleGeometry(0.17, 0.68, 6, 10),
    wrist: new THREE.SphereGeometry(0.2, 8, 8),
    claw: new THREE.ConeGeometry(0.058, 0.44, 6),
    elbowFin: dorsalFinGeo,
  };
  geometries.push(legGeos.upperLimb, legGeos.lowerLimb, legGeos.wrist, legGeos.claw);

  const legs = [
    buildDragonLeg(1, true, mats, legGeos),
    buildDragonLeg(-1, true, mats, legGeos),
    buildDragonLeg(1, false, mats, legGeos),
    buildDragonLeg(-1, false, mats, legGeos),
  ];
  for (const leg of legs) {
    group.add(leg.hipGroup);
  }

  // 7. Ornate Sweeping Tail Plume
  const tailPlume = buildTailPlume(mats, geometries);
  group.add(tailPlume);

  // --- Preallocated Zero-Allocation Pools for update() ---
  const rawSpine = Array.from({ length: SPINE_COUNT }, () => new THREE.Vector3());
  const spinePts = Array.from({ length: SPINE_COUNT }, () => new THREE.Vector3());
  const tangents = Array.from({ length: SPINE_COUNT }, () => new THREE.Vector3(0, 0, 1));
  const upVecs = Array.from({ length: SPINE_COUNT }, () => new THREE.Vector3(0, 1, 0));
  const sideVecs = Array.from({ length: SPINE_COUNT }, () => new THREE.Vector3(1, 0, 0));

  const prevHeadUp = new THREE.Vector3(0, 1, 0);
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const tmpC = new THREE.Vector3();
  const tmpFwd = new THREE.Vector3();
  const tmpUp = new THREE.Vector3();
  const tmpSide = new THREE.Vector3();
  const tmpScale = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpQuat2 = new THREE.Quaternion();
  const tmpMat = new THREE.Matrix4();

  // Dynamic color palettes (preallocated)
  const colCyanBody = new THREE.Color(0x00aaff);
  const colFireMid = new THREE.Color(0xff5500);
  const colFireHigh = new THREE.Color(0xffaa22);
  const colCyanEye = new THREE.Color(0x00eeff);
  const colFireEye = new THREE.Color(0xffaa18);
  const colCyanFin = new THREE.Color(0x00aaff);
  const colFireFin = new THREE.Color(0xff6600);
  const colCyanGold = new THREE.Color(0x004477);
  const colFireGold = new THREE.Color(0xff5500);
  const colThroatCool = new THREE.Color(0x00ccff);
  const colThroatHot = new THREE.Color(0xffcc55);
  const tmpColor = new THREE.Color();

  /**
   * Builds parallel-transport (Bishop) frames along a spine array (zero allocations).
   */
  function buildParallelTransportFrames(pts, updateHeadMemory) {
    // 1. Compute forward-pointing tangents (towards head i=0)
    for (let i = 0; i < SPINE_COUNT; i++) {
      if (i === 0) {
        tangents[0].subVectors(pts[0], pts[1]);
      } else if (i === SPINE_COUNT - 1) {
        tangents[i].subVectors(pts[i - 1], pts[i]);
      } else {
        tangents[i].subVectors(pts[i - 1], pts[i + 1]);
      }
      const lenSq = tangents[i].lengthSq();
      if (lenSq > 1e-10) {
        tangents[i].multiplyScalar(1 / Math.sqrt(lenSq));
      } else if (i > 0) {
        tangents[i].copy(tangents[i - 1]);
      } else {
        tangents[0].set(0, 0, 1);
      }
    }

    // 2. Stable initial up vector at head (no gimbal flip on vertical dives)
    const t0 = tangents[0];
    tmpA.copy(prevHeadUp);
    // Gently pull toward WORLD_UP when not diving nearly vertically
    if (Math.abs(t0.y) < 0.92) {
      tmpA.lerp(WORLD_UP, 0.14);
    }
    // Project orthogonal to t0
    const dot0 = tmpA.dot(t0);
    tmpA.addScaledVector(t0, -dot0);
    if (tmpA.lengthSq() < 1e-6) {
      tmpA.copy(FALLBACK_UP);
      tmpA.addScaledVector(t0, -tmpA.dot(t0));
    }
    tmpA.normalize();
    upVecs[0].copy(tmpA);
    if (updateHeadMemory) {
      prevHeadUp.copy(tmpA);
    }
    // Right-handed basis: X = Y x Z (so X x Y = Z = forward)
    sideVecs[0].crossVectors(upVecs[0], t0).normalize();
    upVecs[0].crossVectors(t0, sideVecs[0]).normalize();

    // 3. Parallel transport down the spine
    for (let i = 1; i < SPINE_COUNT; i++) {
      const tPrev = tangents[i - 1];
      const tCurr = tangents[i];
      const dot = clamp(tPrev.dot(tCurr), -1, 1);
      if (dot < 0.999999) {
        tmpQuat.setFromUnitVectors(tPrev, tCurr);
        upVecs[i].copy(upVecs[i - 1]).applyQuaternion(tmpQuat);
      } else {
        upVecs[i].copy(upVecs[i - 1]);
      }

      // Subtle world-up bias along torso so belly naturally stays down on gentle paths
      if (Math.abs(tCurr.y) < 0.88) {
        upVecs[i].lerp(WORLD_UP, 0.035);
      }

      // Re-orthogonalize
      sideVecs[i].crossVectors(upVecs[i], tCurr);
      if (sideVecs[i].lengthSq() < 1e-8) {
        sideVecs[i].copy(sideVecs[i - 1]);
      } else {
        sideVecs[i].normalize();
      }
      upVecs[i].crossVectors(tCurr, sideVecs[i]).normalize();
    }
  }

  /**
   * Deforms the continuous tubular body geometry in-place and computes seam-free smooth normals.
   */
  function updateBodyMesh(elapsed) {
    const posArr = bodyGeo.attributes.position.array;
    const normArr = bodyGeo.attributes.normal.array;

    // 1. Update vertex positions
    for (let i = 0; i < SPINE_COUNT; i++) {
      const s = i / (SPINE_COUNT - 1);
      const center = spinePts[i];
      const sx = sideVecs[i];
      const uy = upVecs[i];

      // Subtle organic breathing pulse in chest/torso
      const breath = 1.0 + 0.032 * Math.sin(elapsed * 2.6 - s * 4.0) * smoothstep(0.02, 0.16, s) * (1.0 - smoothstep(0.45, 0.72, s));
      const r = bodyRadii[i] * breath;
      const ringOffset = i * RING_VERTS;

      for (let j = 0; j < RING_VERTS; j++) {
        const rx = radialX[j] * r;
        const ry = radialY[j] * r;
        const p = (ringOffset + j) * 3;
        posArr[p] = center.x + sx.x * rx + uy.x * ry;
        posArr[p + 1] = center.y + sx.y * rx + uy.y * ry;
        posArr[p + 2] = center.z + sx.z * rx + uy.z * ry;
      }
    }

    // 2. Compute smooth seam-free vertex normals via central differences
    for (let i = 0; i < SPINE_COUNT; i++) {
      const iPrev = i > 0 ? i - 1 : 0;
      const iNext = i < SPINE_COUNT - 1 ? i + 1 : SPINE_COUNT - 1;
      const rowPrev = iPrev * RING_VERTS;
      const rowCurr = i * RING_VERTS;
      const rowNext = iNext * RING_VERTS;

      for (let j = 0; j < RADIAL_SEGMENTS; j++) {
        const jPrev = j === 0 ? RADIAL_SEGMENTS - 1 : j - 1;
        const jNext = j === RADIAL_SEGMENTS - 1 ? 0 : j + 1;

        // Tangent along spine (from iPrev toward iNext = -forward)
        const pPrev = (rowPrev + j) * 3;
        const pNext = (rowNext + j) * 3;
        const ax = posArr[pNext] - posArr[pPrev];
        const ay = posArr[pNext + 1] - posArr[pPrev + 1];
        const az = posArr[pNext + 2] - posArr[pPrev + 2];

        // Tangent around ring (from jPrev toward jNext)
        const rPrev = (rowCurr + jPrev) * 3;
        const rNext = (rowCurr + jNext) * 3;
        const bx = posArr[rNext] - posArr[rPrev];
        const by = posArr[rNext + 1] - posArr[rPrev + 1];
        const bz = posArr[rNext + 2] - posArr[rPrev + 2];

        // Outward normal: ringDir x spineDir
        let nx = by * az - bz * ay;
        let ny = bz * ax - bx * az;
        let nz = bx * ay - by * ax;
        const len = Math.hypot(nx, ny, nz);
        if (len > 1e-8) {
          const inv = 1.0 / len;
          nx *= inv;
          ny *= inv;
          nz *= inv;
        } else {
          nx = 0;
          ny = 1;
          nz = 0;
        }

        const pOut = (rowCurr + j) * 3;
        normArr[pOut] = nx;
        normArr[pOut + 1] = ny;
        normArr[pOut + 2] = nz;
      }

      // Copy seam vertex j=0 -> j=RADIAL_SEGMENTS for zero lighting crease
      const pFirst = rowCurr * 3;
      const pLast = (rowCurr + RADIAL_SEGMENTS) * 3;
      normArr[pLast] = normArr[pFirst];
      normArr[pLast + 1] = normArr[pFirst + 1];
      normArr[pLast + 2] = normArr[pFirst + 2];
    }

    bodyGeo.attributes.position.needsUpdate = true;
    bodyGeo.attributes.normal.needsUpdate = true;
  }

  /**
   * Main deterministic per-frame pose & shader update.
   */
  function update(samplePathFn, t, opts = {}) {
    const jawOpen = clamp(opts.jawOpen ?? 0, 0, 1);
    const fireCharge = clamp(opts.fireCharge ?? 0, 0, 1);
    const lookTarget = opts.lookTarget ?? null;
    const waveAmp = opts.waveAmp ?? 0.45;
    const elapsed = opts.elapsed ?? 0;
    const dtStep = opts.dtStep ?? 0.0022;

    // 1. Sample 64 spine points backwards from t (handling clamped splines safely)
    let fallbackStepLen = 0.46;
    for (let i = 0; i < SPINE_COUNT; i++) {
      const u = t - i * dtStep;
      samplePathFn(u, rawSpine[i]);
    }

    // Detect collapsed endpoints (e.g., if samplePathFn clamps u < 0 at t ≈ 0)
    // and extrapolate backward cleanly along the valid forward tangent.
    let validDirFound = false;
    tmpFwd.set(0, 0, 1);
    for (let i = 1; i < SPINE_COUNT; i++) {
      tmpA.subVectors(rawSpine[i - 1], rawSpine[i]);
      const dSq = tmpA.lengthSq();
      if (dSq > 1e-6) {
        const d = Math.sqrt(dSq);
        tmpFwd.copy(tmpA).multiplyScalar(1 / d);
        fallbackStepLen = d;
        validDirFound = true;
      } else {
        if (!validDirFound) {
          // Sample slightly ahead of t to obtain forward direction
          samplePathFn(Math.min(1.0, t + dtStep), tmpB);
          tmpA.subVectors(tmpB, rawSpine[0]);
          if (tmpA.lengthSq() > 1e-6) {
            const d = tmpA.length();
            tmpFwd.copy(tmpA).multiplyScalar(1 / d);
            fallbackStepLen = d;
            validDirFound = true;
          }
        }
        rawSpine[i].copy(rawSpine[i - 1]).addScaledVector(tmpFwd, -fallbackStepLen);
      }
    }

    // 2. Build base parallel-transport frames on raw spine
    buildParallelTransportFrames(rawSpine, true);

    // 3. Apply sinuous Eastern serpentine lateral + vertical undulation wave
    for (let i = 0; i < SPINE_COUNT; i++) {
      const s = i / (SPINE_COUNT - 1);
      const env = smoothstep(0.0, 0.14, s) * (1.0 + 0.58 * s);
      const phase = elapsed * 4.2 - s * 11.5;
      const lat = Math.sin(phase) * waveAmp * env;
      const vert = Math.cos(phase * 0.86 + 0.55) * waveAmp * 0.34 * env;

      spinePts[i]
        .copy(rawSpine[i])
        .addScaledVector(sideVecs[i], lat)
        .addScaledVector(upVecs[i], vert);
    }

    // 4. Rebuild frames on the waved spine so cross-sections & attachments follow curves exactly
    buildParallelTransportFrames(spinePts, false);

    // 5. Deform continuous tubular body in-place + update normals
    updateBodyMesh(elapsed);

    // 6. Position & orient sculpted head (with subtle lookTarget tracking)
    headRig.headGroup.position.copy(spinePts[0]);
    tmpFwd.copy(tangents[0]);
    tmpUp.copy(upVecs[0]);

    if (lookTarget) {
      tmpA.subVectors(lookTarget, spinePts[0]);
      if (tmpA.lengthSq() > 1e-4) {
        tmpA.normalize();
        // Clamp deflection to ~34 degrees so the neck stays anatomically natural
        const dot = clamp(tmpFwd.dot(tmpA), -1, 1);
        const angle = Math.acos(dot);
        const maxLook = 0.59; // ~34 deg
        const blend = angle > 1e-4 ? Math.min(0.68, maxLook / angle) : 0;
        tmpFwd.lerp(tmpA, blend).normalize();
      }
    }
    tmpSide.crossVectors(tmpUp, tmpFwd);
    if (tmpSide.lengthSq() > 1e-8) {
      tmpSide.normalize();
      tmpUp.crossVectors(tmpFwd, tmpSide).normalize();
      tmpMat.makeBasis(tmpSide, tmpUp, tmpFwd);
      headRig.headGroup.quaternion.setFromRotationMatrix(tmpMat);
    }

    // Articulate hinged lower jaw (up to ~76 degrees) + subtle idle breathing
    const idleBreathJaw = (0.03 + 0.025 * Math.sin(elapsed * 2.6)) * (1.0 - jawOpen);
    headRig.lowerJawGroup.rotation.x = clamp(jawOpen + idleBreathJaw, 0, 1) * MAX_JAW_RAD;

    // Gentle whisker sway
    const wSway = Math.sin(elapsed * 4.8) * 0.14;
    headRig.whiskerMeshes[0].rotation.set(wSway * 0.6, wSway, wSway * 0.4);
    headRig.whiskerMeshes[1].rotation.set(-wSway * 0.6, -wSway, -wSway * 0.4);

    // 7. Update Dorsal Ridge Spines (InstancedMesh)
    for (let k = 0; k < DORSAL_COUNT; k++) {
      const idx = DORSAL_START + k;
      const r = bodyRadii[idx];
      const s = idx / (SPINE_COUNT - 1);
      tmpA.copy(spinePts[idx]).addScaledVector(upVecs[idx], r * 0.98);
      tmpMat.makeBasis(sideVecs[idx], upVecs[idx], tangents[idx]);
      tmpQuat.setFromRotationMatrix(tmpMat);
      const spScale = (0.42 + r * 0.95) * (1.0 - 0.35 * s);
      tmpScale.set(spScale * 0.85, spScale * 1.25, spScale * 1.15);
      tmpMat.compose(tmpA, tmpQuat, tmpScale);
      dorsalSpines.setMatrixAt(k, tmpMat);
    }
    dorsalSpines.instanceMatrix.needsUpdate = true;

    // 8. Update Translucent Dorsal Membrane Fins (InstancedMesh)
    for (let k = 0; k < FIN_COUNT; k++) {
      const idx = DORSAL_START + 1 + k;
      const r = bodyRadii[idx];
      const s = idx / (SPINE_COUNT - 1);
      tmpA.copy(spinePts[idx]).addScaledVector(upVecs[idx], r * 0.88);
      tmpMat.makeBasis(sideVecs[idx], upVecs[idx], tangents[idx]);
      tmpQuat.setFromRotationMatrix(tmpMat);
      const finScale = (0.38 + r * 1.05) * (1.0 - 0.25 * s);
      tmpScale.set(finScale, finScale * 1.2, finScale * 1.35);
      tmpMat.compose(tmpA, tmpQuat, tmpScale);
      dorsalFins.setMatrixAt(k, tmpMat);
    }
    dorsalFins.instanceMatrix.needsUpdate = true;

    // 9. Update Ventral Belly Scutes (InstancedMesh)
    for (let k = 0; k < SCUTE_COUNT; k++) {
      const idx = SCUTE_START + k;
      const r = bodyRadii[idx];
      tmpA.copy(spinePts[idx]).addScaledVector(upVecs[idx], -r * 0.08);
      tmpMat.makeBasis(sideVecs[idx], upVecs[idx], tangents[idx]);
      tmpQuat.setFromRotationMatrix(tmpMat);
      tmpScale.set(r * 0.94, r * 0.96, Math.max(0.45, fallbackStepLen * 1.65));
      tmpMat.compose(tmpA, tmpQuat, tmpScale);
      bellyScutes.setMatrixAt(k, tmpMat);
    }
    bellyScutes.instanceMatrix.needsUpdate = true;

    // 10. Update 4 Articulated Clawed Eastern Legs (tucked gracefully & gently paddling)
    for (let l = 0; l < legs.length; l++) {
      const leg = legs[l];
      const idx = leg.isFront ? 10 : 35;
      const r = bodyRadii[idx];

      // Position at shoulder / hip flank
      leg.hipGroup.position
        .copy(spinePts[idx])
        .addScaledVector(sideVecs[idx], leg.side * r * 0.78)
        .addScaledVector(upVecs[idx], -r * 0.36);

      // Align hip base frame with spine
      tmpMat.makeBasis(sideVecs[idx], upVecs[idx], tangents[idx]);
      tmpQuat.setFromRotationMatrix(tmpMat);

      // Tucked aerodynamic flight pose + gentle sinuous paddling
      const phase = elapsed * 3.1 + (leg.isFront ? 0.0 : 1.9) + (leg.side > 0 ? 0.0 : 0.75);
      const paddle = Math.sin(phase) * 0.22;
      const splay = leg.side * (0.28 + Math.cos(phase) * 0.08);
      const tuckPitch = (leg.isFront ? -0.78 : -1.02) + paddle;

      tmpC.set(1, 0, 0);
      tmpQuat2.setFromAxisAngle(tmpC, tuckPitch);
      tmpQuat.multiply(tmpQuat2);
      tmpC.set(0, 0, 1);
      tmpQuat2.setFromAxisAngle(tmpC, splay);
      tmpQuat.multiply(tmpQuat2);
      leg.hipGroup.quaternion.copy(tmpQuat);

      // Elbow/knee flex
      leg.forearmGroup.rotation.x = (leg.isFront ? 0.72 : 0.88) - paddle * 0.65;
    }

    // 11. Update Ornate Tail Plume
    const lastIdx = SPINE_COUNT - 1;
    tailPlume.position.copy(spinePts[lastIdx]);
    tmpMat.makeBasis(sideVecs[lastIdx], upVecs[lastIdx], tangents[lastIdx]);
    tailPlume.quaternion.setFromRotationMatrix(tmpMat);

    // 12. Dynamic Fire-Charge & Throat Plasma Emissive Glow
    const pulse = 1.0 + 0.08 * Math.sin(elapsed * 14.0) * fireCharge;

    // Body scales: faint abyssal cyan (0.15) -> blazing molten solar fire (up to 2.4)
    if (fireCharge < 0.5) {
      tmpColor.lerpColors(colCyanBody, colFireMid, fireCharge * 2.0);
    } else {
      tmpColor.lerpColors(colFireMid, colFireHigh, (fireCharge - 0.5) * 2.0);
    }
    bodyMat.emissive.copy(tmpColor);
    bodyMat.emissiveIntensity = (0.15 + Math.pow(fireCharge, 1.35) * 2.25) * pulse;

    // Eyes: bright cyan -> blazing solar gold-orange
    headRig.eyeMat.color.lerpColors(colCyanEye, colFireEye, fireCharge);
    headRig.eyeMat.emissive.copy(headRig.eyeMat.color);
    headRig.eyeMat.emissiveIntensity = (2.1 + fireCharge * 2.6) * pulse;

    // Dorsal & mane fins: bioluminescent cyan -> solar ember
    finMat.emissive.lerpColors(colCyanFin, colFireFin, fireCharge);
    finMat.emissiveIntensity = (0.35 + fireCharge * 2.1) * pulse;

    // Gold armor subtle molten heat reflection
    goldArmorMat.emissive.lerpColors(colCyanGold, colFireGold, fireCharge);
    goldArmorMat.emissiveIntensity = 0.08 + fireCharge * 0.75;

    // Inner throat plasma core flares intensely when jawOpen > 0.1 or fireCharge > 0.1
    const throatPower = Math.max(smoothstep(0.08, 0.85, jawOpen) * 0.65, fireCharge);
    headRig.throatCoreMat.color.lerpColors(colThroatCool, colThroatHot, clamp(fireCharge * 1.25, 0, 1));
    headRig.throatCoreMat.opacity = clamp(0.12 + throatPower * 0.88, 0, 1);
    const coreScale = 0.55 + throatPower * 0.95 * pulse;
    headRig.throatCore.scale.setScalar(coreScale);

    headRig.throatHaloMat.color.lerpColors(colFireMid, colFireHigh, fireCharge);
    headRig.throatHaloMat.opacity = clamp(throatPower * 0.78 * (0.35 + jawOpen * 0.65), 0, 0.92);
    headRig.throatCone.scale.set(0.6 + throatPower * 0.7, 0.6 + throatPower * 0.7, 0.7 + throatPower * 0.8);
  }

  /**
   * Fills and returns the head world position.
   */
  function getHeadPosition(outVec = new THREE.Vector3()) {
    headRig.headGroup.updateWorldMatrix(true, false);
    return headRig.headGroup.getWorldPosition(outVec);
  }

  /**
   * Fills and returns the exact world position inside the open jaws
   * (for fireball suction & solar beam origin).
   */
  function getMouthPosition(outVec = new THREE.Vector3()) {
    headRig.mouthAnchor.updateWorldMatrix(true, false);
    return headRig.mouthAnchor.getWorldPosition(outVec);
  }

  /**
   * Fills and returns the normalized head forward direction vector in world space.
   */
  function getForwardDirection(outVec = new THREE.Vector3()) {
    headRig.headGroup.updateWorldMatrix(true, false);
    return headRig.headGroup.getWorldDirection(outVec).normalize();
  }

  /**
   * Frees all geometries, materials, and procedural canvas textures cleanly.
   */
  function dispose() {
    for (let i = 0; i < geometries.length; i++) {
      geometries[i].dispose();
    }
    for (let i = 0; i < materials.length; i++) {
      materials[i].dispose();
    }
    for (let i = 0; i < textures.length; i++) {
      textures[i].dispose();
    }
    geometries.length = 0;
    materials.length = 0;
    textures.length = 0;
  }

  return {
    group,
    update,
    getHeadPosition,
    getMouthPosition,
    getForwardDirection,
    dispose,
  };
}
