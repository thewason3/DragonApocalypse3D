import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/**
 * Reads a 3D vector from a THREE.Vector3, { x, y, z } object, or [x, y, z] array
 * into `out` without allocating.
 */
function readVec3(src, out) {
  if (!src) return false;
  if (Array.isArray(src)) {
    out.set(src[0] ?? 0, src[1] ?? 0, src[2] ?? 0);
    return true;
  }
  if (typeof src.x === 'number') {
    out.set(src.x, src.y, src.z);
    return true;
  }
  return false;
}

function isEditableTarget(target) {
  if (!target || !target.tagName) return false;
  const tag = target.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (target.type || '').toLowerCase();
    return type !== 'range' && type !== 'button' && type !== 'checkbox';
  }
  return Boolean(target.isContentEditable);
}

/**
 * Creates a multi-mode camera controller supporting:
 * - 'director' (default): exponential damping toward cinematic directorCamera + damped impact shake
 * - 'orbit': OrbitControls + WASD/Arrows translation, Space ascend, Shift boost
 * - 'fly': Free-fly with WASD/Arrows, Space ascend, Q/E/Ctrl descend, Shift boost, drag-to-look
 *
 * @param {THREE.PerspectiveCamera} camera
 * @param {HTMLElement} domElement
 */
export function createCameraControls(camera, domElement) {
  const orbit = new OrbitControls(camera, domElement);
  orbit.enableDamping = true;
  orbit.dampingFactor = 0.06;
  orbit.minDistance = 8;
  orbit.maxDistance = 130;
  orbit.enablePan = true;
  orbit.rotateSpeed = 0.72;
  orbit.zoomSpeed = 0.9;
  orbit.panSpeed = 0.8;
  orbit.enabled = false;

  let mode = 'director';
  let lastFreeMode = 'orbit';

  // Damped director state (kept separate from shake so shake never causes drift)
  const basePos = camera.position.clone();
  const currentLookAt = new THREE.Vector3(0, 0, 0);
  let hasSnapped = false;
  let shakeAmount = 0;

  // Free-fly orientation state (YXZ Euler: yaw around Y, pitch around X)
  const flyEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  let yaw = 0;
  let pitch = 0;
  let targetYaw = 0;
  let targetPitch = 0;
  const MAX_PITCH = Math.PI * 0.485;

  // Drag-look state for fly mode (no pointer lock required)
  let isDragging = false;
  let activePointerId = -1;
  let lastPointerX = 0;
  let lastPointerY = 0;

  // Keyboard state (zero allocations per frame)
  const keys = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    up: false,
    down: false,
    boost: false,
  };

  // Preallocated scratch vectors for zero-allocation update()
  const _targetPos = new THREE.Vector3();
  const _targetLook = new THREE.Vector3();
  const _forward = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _worldUp = new THREE.Vector3(0, 1, 0);
  const _moveDelta = new THREE.Vector3();
  const _shakeOffset = new THREE.Vector3();
  const _camUp = new THREE.Vector3();

  const MAX_WORLD_RADIUS = 165;
  const ORBIT_MOVE_SPEED = 24;
  const FLY_MOVE_SPEED = 28;
  const BOOST_MULTIPLIER = 2.45;

  function syncFlyAnglesFromCamera() {
    flyEuler.setFromQuaternion(camera.quaternion, 'YXZ');
    yaw = flyEuler.y;
    pitch = THREE.MathUtils.clamp(flyEuler.x, -MAX_PITCH, MAX_PITCH);
    targetYaw = yaw;
    targetPitch = pitch;
  }

  function syncOrbitTargetFromCamera() {
    // Place orbit target ahead of the camera along its current view direction
    camera.getWorldDirection(_forward);
    const distToOrigin = camera.position.length();
    const lookDist = THREE.MathUtils.clamp(distToOrigin * 0.65, 14, 55);
    orbit.target.copy(camera.position).addScaledVector(_forward, lookDist);
    currentLookAt.copy(orbit.target);
    orbit.update();
  }

  function clearKeys() {
    keys.forward = false;
    keys.backward = false;
    keys.left = false;
    keys.right = false;
    keys.up = false;
    keys.down = false;
    keys.boost = false;
  }

  function setKeyState(code, pressed, event) {
    let handled = true;
    switch (code) {
      case 'KeyW':
      case 'ArrowUp':
        keys.forward = pressed;
        break;
      case 'KeyS':
      case 'ArrowDown':
        keys.backward = pressed;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        keys.left = pressed;
        break;
      case 'KeyD':
      case 'ArrowRight':
        keys.right = pressed;
        break;
      case 'Space':
        keys.up = pressed;
        break;
      case 'KeyQ':
      case 'KeyE':
      case 'ControlLeft':
      case 'ControlRight':
        keys.down = pressed;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        keys.boost = pressed;
        break;
      default:
        handled = false;
        break;
    }

    // Prevent page scroll on arrow keys / space when actively flying or orbiting
    if (handled && pressed && mode !== 'director' && event) {
      if (
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'Space'
      ) {
        event.preventDefault();
      }
    }
  }

  function onKeyDown(e) {
    if (isEditableTarget(e.target)) return;
    setKeyState(e.code, true, e);
  }

  function onKeyUp(e) {
    setKeyState(e.code, false, null);
  }

  function onWindowBlur() {
    clearKeys();
    isDragging = false;
    activePointerId = -1;
  }

  function onPointerDown(e) {
    if (mode !== 'fly') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    isDragging = true;
    activePointerId = e.pointerId;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    if (domElement.setPointerCapture) {
      try {
        domElement.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable
      }
    }
  }

  function onPointerMove(e) {
    if (mode !== 'fly' || !isDragging) return;
    if (activePointerId !== -1 && e.pointerId !== activePointerId) return;

    const dx = e.clientX - lastPointerX;
    const dy = e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;

    const sensitivity = e.pointerType === 'touch' ? 0.0046 : 0.0032;
    targetYaw -= dx * sensitivity;
    targetPitch = THREE.MathUtils.clamp(targetPitch - dy * sensitivity, -MAX_PITCH, MAX_PITCH);
  }

  function onPointerUp(e) {
    if (activePointerId !== -1 && e.pointerId !== activePointerId) return;
    isDragging = false;
    activePointerId = -1;
    if (domElement.releasePointerCapture) {
      try {
        domElement.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if already released
      }
    }
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);
  domElement.addEventListener('pointerdown', onPointerDown);
  domElement.addEventListener('pointermove', onPointerMove);
  domElement.addEventListener('pointerup', onPointerUp);
  domElement.addEventListener('pointercancel', onPointerUp);

  function setMode(nextMode) {
    if (nextMode !== 'director' && nextMode !== 'orbit' && nextMode !== 'fly') {
      return mode;
    }
    if (nextMode === mode) return mode;

    const prevMode = mode;
    mode = nextMode;
    isDragging = false;
    activePointerId = -1;

    if (mode === 'orbit' || mode === 'fly') {
      lastFreeMode = mode;
    }

    if (mode === 'director') {
      orbit.enabled = false;
      basePos.copy(camera.position);
      if (prevMode === 'orbit') {
        currentLookAt.copy(orbit.target);
      } else {
        camera.getWorldDirection(_forward);
        currentLookAt.copy(camera.position).addScaledVector(_forward, 25);
      }
      shakeAmount = 0;
    } else if (mode === 'orbit') {
      orbit.enabled = true;
      if (prevMode === 'director') {
        orbit.target.copy(currentLookAt);
        orbit.update();
      } else {
        syncOrbitTargetFromCamera();
      }
    } else if (mode === 'fly') {
      orbit.enabled = false;
      syncFlyAnglesFromCamera();
    }

    return mode;
  }

  function toggleDirector() {
    if (mode === 'director') {
      return setMode(lastFreeMode);
    }
    return setMode('director');
  }

  function toggleFreeSubmode() {
    const nextFree = lastFreeMode === 'orbit' ? 'fly' : 'orbit';
    lastFreeMode = nextFree;
    return setMode(nextFree);
  }

  function getMode() {
    return mode;
  }

  const _targetUp = new THREE.Vector3(0, 1, 0);

  function snapToDirector(directorCamera) {
    if (!directorCamera) return;
    if (readVec3(directorCamera.position, _targetPos)) {
      basePos.copy(_targetPos);
      camera.position.copy(_targetPos);
    }
    if (readVec3(directorCamera.target, _targetLook)) {
      currentLookAt.copy(_targetLook);
      orbit.target.copy(_targetLook);
    }
    if (readVec3(directorCamera.up, _targetUp) && _targetUp.lengthSq() > 0.001) {
      camera.up.copy(_targetUp).normalize();
    } else {
      camera.up.set(0, 1, 0);
    }
    shakeAmount = 0;
    hasSnapped = true;

    camera.lookAt(currentLookAt);
    syncFlyAnglesFromCamera();
    if (mode === 'orbit') {
      orbit.update();
    }
  }

  function clampPositionRadius(vec) {
    const lenSq = vec.lengthSq();
    if (lenSq > MAX_WORLD_RADIUS * MAX_WORLD_RADIUS) {
      vec.multiplyScalar(MAX_WORLD_RADIUS / Math.sqrt(lenSq));
    }
  }

  function computeKeyboardMove(dt, speed, allowDown) {
    _moveDelta.set(0, 0, 0);

    const moveZ = (keys.forward ? 1 : 0) - (keys.backward ? 1 : 0);
    const moveX = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    const moveY = (keys.up ? 1 : 0) - (allowDown && keys.down ? 1 : 0);

    if (moveZ === 0 && moveX === 0 && moveY === 0) return false;

    camera.getWorldDirection(_forward).normalize();
    _right.crossVectors(_forward, _worldUp);
    if (_right.lengthSq() < 1e-6) {
      _right.set(1, 0, 0);
    } else {
      _right.normalize();
    }

    if (moveZ !== 0) _moveDelta.addScaledVector(_forward, moveZ);
    if (moveX !== 0) _moveDelta.addScaledVector(_right, moveX);
    if (moveY !== 0) _moveDelta.addScaledVector(_worldUp, moveY);

    if (_moveDelta.lengthSq() > 0) {
      _moveDelta.normalize();
      const mult = keys.boost ? BOOST_MULTIPLIER : 1.0;
      _moveDelta.multiplyScalar(speed * mult * dt);
      return true;
    }
    return false;
  }

  function update(dt, elapsed, directorCamera) {
    const safeDt = Math.min(Math.max(dt || 0, 0), 0.1);

    if (mode === 'director') {
      if (directorCamera) {
        const hasPos = readVec3(directorCamera.position, _targetPos);
        const hasTarget = readVec3(directorCamera.target, _targetLook);
        const hasUp = readVec3(directorCamera.up, _targetUp) && _targetUp.lengthSq() > 0.001;

        if (!hasSnapped && hasPos && hasTarget) {
          snapToDirector(directorCamera);
        } else {
          const dampPos = 1 - Math.exp(-4.4 * safeDt);
          const dampLook = 1 - Math.exp(-5.6 * safeDt);
          if (hasPos) basePos.lerp(_targetPos, dampPos);
          if (hasTarget) currentLookAt.lerp(_targetLook, dampLook);
          if (hasUp) {
            camera.up.lerp(_targetUp.normalize(), dampLook).normalize();
          } else {
            camera.up.lerp(_worldUp, dampLook).normalize();
          }
        }

        // Exponentially damped impact shake (fast attack, smooth decay)
        const desiredShake = typeof directorCamera.shake === 'number' ? Math.max(0, directorCamera.shake) : 0;
        const shakeRate = desiredShake > shakeAmount ? 14.0 : 4.5;
        shakeAmount += (desiredShake - shakeAmount) * (1 - Math.exp(-shakeRate * safeDt));

        camera.position.copy(basePos);

        if (shakeAmount > 0.0005) {
          const t = elapsed || 0;
          const amp = shakeAmount * 0.85;
          camera.getWorldDirection(_forward).normalize();
          _right.crossVectors(_forward, camera.up);
          if (_right.lengthSq() < 1e-6) _right.set(1, 0, 0);
          else _right.normalize();
          _camUp.crossVectors(_right, _forward).normalize();

          const sx = (Math.sin(t * 37.3) * 0.6 + Math.sin(t * 61.7 + 1.1) * 0.4) * amp;
          const sy = (Math.cos(t * 43.1 + 0.5) * 0.6 + Math.sin(t * 71.3) * 0.4) * amp;
          const sz = Math.sin(t * 29.7 + 2.2) * amp * 0.35;

          _shakeOffset
            .set(0, 0, 0)
            .addScaledVector(_right, sx)
            .addScaledVector(_camUp, sy)
            .addScaledVector(_forward, sz);
          camera.position.add(_shakeOffset);
        }

        camera.lookAt(currentLookAt);
      }
      return;
    }

    if (mode === 'orbit') {
      if (computeKeyboardMove(safeDt, ORBIT_MOVE_SPEED, false)) {
        camera.position.add(_moveDelta);
        orbit.target.add(_moveDelta);
        clampPositionRadius(camera.position);
      }
      orbit.update();
      currentLookAt.copy(orbit.target);
      basePos.copy(camera.position);
      return;
    }

    if (mode === 'fly') {
      const lookDamp = 1 - Math.exp(-16.0 * safeDt);
      yaw += (targetYaw - yaw) * lookDamp;
      pitch += (targetPitch - pitch) * lookDamp;
      flyEuler.set(pitch, yaw, 0, 'YXZ');
      camera.quaternion.setFromEuler(flyEuler);

      if (computeKeyboardMove(safeDt, FLY_MOVE_SPEED, true)) {
        camera.position.add(_moveDelta);
        clampPositionRadius(camera.position);
      }
      basePos.copy(camera.position);
    }
  }

  function dispose() {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onWindowBlur);
    domElement.removeEventListener('pointerdown', onPointerDown);
    domElement.removeEventListener('pointermove', onPointerMove);
    domElement.removeEventListener('pointerup', onPointerUp);
    domElement.removeEventListener('pointercancel', onPointerUp);
    orbit.dispose();
  }

  return {
    setMode,
    toggleDirector,
    toggleFreeSubmode,
    getMode,
    snapToDirector,
    update,
    dispose,
  };
}
