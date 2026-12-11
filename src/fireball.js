import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Inner Turbulent Solar Core Shader (animated 3D plasma & vertex pulsation)
// ---------------------------------------------------------------------------
const CORE_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;

  varying vec3 vNormalDir;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  varying float vDisp;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);

    float n000 = hash31(i + vec3(0,0,0));
    float n100 = hash31(i + vec3(1,0,0));
    float n010 = hash31(i + vec3(0,1,0));
    float n110 = hash31(i + vec3(1,1,0));
    float n001 = hash31(i + vec3(0,0,1));
    float n101 = hash31(i + vec3(1,0,1));
    float n011 = hash31(i + vec3(0,1,1));
    float n111 = hash31(i + vec3(1,1,1));

    float nx00 = mix(n000, n100, f.x);
    float nx10 = mix(n010, n110, f.x);
    float nx01 = mix(n001, n101, f.x);
    float nx11 = mix(n011, n111, f.x);
    float nxy0 = mix(nx00, nx10, f.y);
    float nxy1 = mix(nx01, nx11, f.y);
    return mix(nxy0, nxy1, f.z);
  }

  void main() {
    vec3 p = normalize(position);
    float t = uTime * 1.45;
    float n1 = noise3(p * 3.4 + vec3(t, -t * 0.7, t * 0.5));
    float n2 = noise3(p * 7.2 - vec3(t * 1.2, t * 0.9, -t * 0.8));
    float disp = (n1 * 0.65 + n2 * 0.35 - 0.5) * 0.14 * clamp(uIntensity, 0.3, 1.5);

    vec3 displaced = position + normal * disp;
    vec4 wp = modelMatrix * vec4(displaced, 1.0);

    vDisp = disp;
    vLocalPos = p;
    vWorldPos = wp.xyz;
    vNormalDir = normalize(mat3(modelMatrix) * normal);

    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const CORE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;

  varying vec3 vNormalDir;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  varying float vDisp;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);

    float n000 = hash31(i + vec3(0,0,0));
    float n100 = hash31(i + vec3(1,0,0));
    float n010 = hash31(i + vec3(0,1,0));
    float n110 = hash31(i + vec3(1,1,0));
    float n001 = hash31(i + vec3(0,0,1));
    float n101 = hash31(i + vec3(1,0,1));
    float n011 = hash31(i + vec3(0,1,1));
    float n111 = hash31(i + vec3(1,1,1));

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
      p = p * 2.08 + vec3(7.3, -4.1, 3.9);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 p = normalize(vLocalPos);
    float t = uTime * 0.95;

    // Domain-warped 3D plasma turbulence
    vec3 q = vec3(
      fbm(p * 3.0 + vec3(t, 0.0, -t * 0.6)),
      fbm(p * 3.0 + vec3(-t * 0.5, t * 0.8, 2.4)),
      fbm(p * 3.0 + vec3(1.7, -t * 0.7, t * 0.9))
    );
    float plasma = fbm(p * 4.4 + q * 2.35 - vec3(0.0, t * 0.7, 0.0));

    // Bright incandescent plasma veins
    float veins = pow(1.0 - abs(plasma * 2.0 - 1.0), 2.4);

    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 N = normalize(vNormalDir);
    float fresnel = pow(1.0 - max(0.0, dot(N, V)), 2.2);

    vec3 crimson = vec3(0.76, 0.08, 0.01);
    vec3 orange = vec3(1.0, 0.44, 0.04);
    vec3 gold = vec3(1.0, 0.82, 0.24);
    vec3 whiteHot = vec3(1.0, 0.99, 0.88);

    vec3 col = mix(crimson, orange, smoothstep(0.22, 0.58, plasma));
    col = mix(col, gold, smoothstep(0.52, 0.82, plasma + veins * 0.35));
    col = mix(col, whiteHot, clamp(veins * 0.75 + fresnel * 0.55 + vDisp * 2.5, 0.0, 1.0));

    float pulse = 0.94 + 0.06 * sin(uTime * 5.2);
    gl_FragColor = vec4(col * uIntensity * pulse * 1.18, 1.0);
  }
`;

// ---------------------------------------------------------------------------
// Outer Additive Fresnel Solar Corona Halo Shader
// ---------------------------------------------------------------------------
const CORONA_VERT = /* glsl */ `
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;

  void main() {
    vLocalPos = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const CORONA_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  uniform float uStretch;

  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash31(i + vec3(0,0,0));
    float n100 = hash31(i + vec3(1,0,0));
    float n010 = hash31(i + vec3(0,1,0));
    float n110 = hash31(i + vec3(1,1,0));
    float n001 = hash31(i + vec3(0,0,1));
    float n101 = hash31(i + vec3(1,0,1));
    float n011 = hash31(i + vec3(0,1,1));
    float n111 = hash31(i + vec3(1,1,1));
    return mix(
      mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
      mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
      f.z
    );
  }

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float ndotv = max(0.0, dot(N, V));

    // Smooth volumetric falloff: 0 at outer boundary, hot near inner solar surface
    float halo = pow(ndotv, 2.35);
    float stream = noise3(vLocalPos * 4.5 + vec3(uTime * 1.1, -uTime * 1.4, uTime * 0.8));
    float fine = noise3(vLocalPos * 9.0 - vec3(uTime * 1.8, uTime * 1.2, -uTime * 1.5));
    float wisps = 0.65 + 0.55 * (stream * 0.65 + fine * 0.35);

    // Slight forward prominence boost along +Z when stretched toward dragon mouth
    float pullBoost = 1.0 + uStretch * smoothstep(0.0, 1.0, vLocalPos.z) * 0.55;

    vec3 deepOrange = vec3(1.0, 0.24, 0.02);
    vec3 solarGold = vec3(1.0, 0.72, 0.18);
    vec3 col = mix(deepOrange, solarGold, clamp(halo * 1.25, 0.0, 1.0));

    float alpha = halo * wisps * pullBoost * uIntensity * 0.92;
    gl_FragColor = vec4(col * alpha, clamp(alpha, 0.0, 1.0));
  }
`;

// ---------------------------------------------------------------------------
// Camera-Facing Solar Flare Billboard Glow Shader (view-space billboard)
// ---------------------------------------------------------------------------
const FLARE_VERT = /* glsl */ `
  uniform float uBillboardScale;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    // Extract uniform world scale of the fireball group from modelMatrix column 0
    float worldScale = length(vec3(modelMatrix[0][0], modelMatrix[0][1], modelMatrix[0][2]));
    vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    mvCenter.xy += position.xy * worldScale * uBillboardScale;
    gl_Position = projectionMatrix * mvCenter;
  }
`;

const FLARE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;

  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;

    float ang = atan(p.y, p.x);

    // Soft radial bloom
    float radial = pow(1.0 - r, 2.8);

    // Subtle rotating solar flare rays
    float rays1 = 0.5 + 0.5 * sin(ang * 7.0 + uTime * 1.35);
    float rays2 = 0.5 + 0.5 * sin(ang * 13.0 - uTime * 2.1);
    float rays = pow(rays1 * 0.6 + rays2 * 0.4, 2.2) * pow(1.0 - r, 2.0) * smoothstep(0.12, 0.38, r);

    // Thin subtle solar prominence ring
    float ring = smoothstep(0.14, 0.0, abs(r - 0.52)) * (0.45 + 0.55 * sin(ang * 5.0 - uTime * 1.8));

    float glow = (radial * 0.72 + rays * 0.34 + ring * 0.18) * uIntensity;

    vec3 col = mix(vec3(1.0, 0.34, 0.04), vec3(1.0, 0.88, 0.48), clamp(radial * 1.3, 0.0, 1.0));
    gl_FragColor = vec4(col * glow, clamp(glow, 0.0, 1.0));
  }
`;

// ---------------------------------------------------------------------------
// Main Factory: createFireball()
// ---------------------------------------------------------------------------
export function createFireball() {
  const group = new THREE.Group();
  group.name = 'SolarFireballGroup';
  group.visible = false;

  // 1. Inner turbulent plasma core
  const coreGeom = new THREE.IcosahedronGeometry(1, 5);
  const coreMat = new THREE.ShaderMaterial({
    vertexShader: CORE_VERT,
    fragmentShader: CORE_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1.0 },
    },
  });
  const coreMesh = new THREE.Mesh(coreGeom, coreMat);
  coreMesh.name = 'FireballCore';
  group.add(coreMesh);

  // 2. Outer additive Fresnel solar corona halo (wrapped in pivot for mouth stretch)
  const coronaPivot = new THREE.Group();
  coronaPivot.name = 'FireballCoronaPivot';
  const coronaGeom = new THREE.IcosahedronGeometry(1, 4);
  const coronaMat = new THREE.ShaderMaterial({
    vertexShader: CORONA_VERT,
    fragmentShader: CORONA_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1.0 },
      uStretch: { value: 0.0 },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const coronaMesh = new THREE.Mesh(coronaGeom, coronaMat);
  coronaMesh.scale.setScalar(1.42);
  coronaPivot.add(coronaMesh);
  group.add(coronaPivot);

  // 3. Subtle camera-facing solar flare billboard glow
  const flareGeom = new THREE.PlaneGeometry(2, 2);
  const flareMat = new THREE.ShaderMaterial({
    vertexShader: FLARE_VERT,
    fragmentShader: FLARE_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1.0 },
      uBillboardScale: { value: 2.35 },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flareMesh = new THREE.Mesh(flareGeom, flareMat);
  flareMesh.name = 'FireballSolarFlare';
  flareMesh.frustumCulled = false;
  group.add(flareMesh);

  // Scratch math objects for zero-allocation update()
  const dirToMouth = new THREE.Vector3();
  const zAxis = new THREE.Vector3(0, 0, 1);
  const targetQuat = new THREE.Quaternion();
  const identityQuat = new THREE.Quaternion();

  function update(state, dt = 0, elapsed = 0) {
    const s = state || {};
    const visible = !!s.visible;
    const scale = s.scale !== undefined ? s.scale : 4.2;
    const intensity = s.intensity !== undefined ? s.intensity : 1.0;

    if (!visible || scale <= 0.001) {
      group.visible = false;
      return;
    }

    group.visible = true;
    if (s.position) {
      group.position.copy(s.position);
    }
    group.scale.setScalar(scale);

    // Slowly rotate the turbulent core for living solar motion
    coreMesh.rotation.y = elapsed * 0.28;
    coreMesh.rotation.x = Math.sin(elapsed * 0.21) * 0.25;

    coreMat.uniforms.uTime.value = elapsed;
    coreMat.uniforms.uIntensity.value = intensity;

    coronaMat.uniforms.uTime.value = elapsed;
    coronaMat.uniforms.uIntensity.value = intensity;

    flareMat.uniforms.uTime.value = elapsed;
    flareMat.uniforms.uIntensity.value = intensity;

    // Gentle elongation of the outer corona toward the dragon's open mouth during Act 3 suction
    if (s.stretchToMouth && s.position) {
      dirToMouth.subVectors(s.stretchToMouth, s.position);
      const dist = dirToMouth.length();
      if (dist > 0.05) {
        dirToMouth.divideScalar(dist);
        targetQuat.setFromUnitVectors(zAxis, dirToMouth);
        coronaPivot.quaternion.slerp(targetQuat, Math.min(1, dt * 8.0 + 0.15));

        const stretchFactor = Math.max(0.0, Math.min(1.0, 1.0 - dist / 28.0));
        const zScale = 1.42 + stretchFactor * 0.95;
        const xyScale = 1.42 - stretchFactor * 0.14;
        coronaMesh.scale.set(xyScale, xyScale, zScale);
        coronaMesh.position.set(0, 0, stretchFactor * 0.38);
        coronaMat.uniforms.uStretch.value = stretchFactor;
      }
    } else {
      coronaPivot.quaternion.slerp(identityQuat, Math.min(1, dt * 6.0 + 0.1));
      coronaMesh.scale.set(1.42, 1.42, 1.42);
      coronaMesh.position.set(0, 0, 0);
      coronaMat.uniforms.uStretch.value = 0.0;
    }
  }

  function dispose() {
    coreGeom.dispose();
    coreMat.dispose();
    coronaGeom.dispose();
    coronaMat.dispose();
    flareGeom.dispose();
    flareMat.dispose();
  }

  return {
    group,
    update,
    dispose,
  };
}
