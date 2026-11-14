import * as THREE from 'three';
import {
  attachOrbitCamera,
  createThreeStage,
  type ActiveSceneHandle,
  type SceneRunContext,
} from './web3dEnginesA';
import { mountCanvas2DStage } from './web3dShared';

// ============================================================================
// 014 - Glass Physics Sandbox (Rigid-Body Cubes & Hero Sphere in Pure TS)
// ============================================================================
export function mountPhysicsSandboxScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, camera, disposeStage } = createThreeStage(ctx.container, 45);
  scene.background = new THREE.Color('#020308');
  const orbit = attachOrbitCamera(renderer.domElement, camera, {
    yaw: 0.45,
    pitch: 0.36,
    distance: 32,
    minDistance: 12,
    maxDistance: 54,
  });

  scene.add(new THREE.AmbientLight('#b8dcff', 0.55));
  const dir = new THREE.DirectionalLight('#ffffff', 2.4);
  dir.position.set(12, 28, 12);
  const cLight = new THREE.PointLight('#00ddff', 2.8, 60);
  cLight.position.set(-14, 14, -14);
  const mLight = new THREE.PointLight('#ff00dd', 2.6, 60);
  mLight.position.set(14, 10, 14);
  scene.add(dir, cLight, mLight);

  const floorGeo = new THREE.CylinderGeometry(24, 24, 0.8, 64);
  const floorMat = new THREE.MeshStandardMaterial({ color: '#07090e', roughness: 0.14, metalness: 0.72 });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.y = -0.4;
  const grid = new THREE.GridHelper(38, 24, '#1b3d5c', '#0e1b2c');
  grid.position.y = 0.01;
  scene.add(floor, grid);

  const WALL = 16;
  const CUBE_HALF = 0.75;
  const HERO_R = 2.4;
  const HERO_MASS = 5.5;
  const MAX_CUBES = 200;

  interface RigidCube {
    pos: THREE.Vector3;
    vel: THREE.Vector3;
    rot: THREE.Euler;
    angVel: THREE.Vector3;
    color: THREE.Color;
  }

  const palette = ['#00ffff', '#ff00ff', '#eef6ff', '#1166ff'].map((c) => new THREE.Color(c));
  const cubes: RigidCube[] = [];
  for (let i = 0; i < MAX_CUBES; i++) {
    cubes.push({
      pos: new THREE.Vector3((Math.random() - 0.5) * 18, 6 + Math.random() * 24, (Math.random() - 0.5) * 18),
      vel: new THREE.Vector3((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 4),
      rot: new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3),
      angVel: new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2),
      color: palette[i % palette.length],
    });
  }

  const cubeGeo = new THREE.BoxGeometry(CUBE_HALF * 2, CUBE_HALF * 2, CUBE_HALF * 2);
  const cubeMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    roughness: 0.08,
    metalness: 0.12,
    transmission: 0.68,
    transparent: true,
    opacity: 0.88,
    ior: 1.5,
  });
  const instCubes = new THREE.InstancedMesh(cubeGeo, cubeMat, MAX_CUBES);
  for (let i = 0; i < MAX_CUBES; i++) instCubes.setColorAt(i, cubes[i].color);
  if (instCubes.instanceColor) instCubes.instanceColor.needsUpdate = true;
  scene.add(instCubes);

  const heroGeo = new THREE.SphereGeometry(HERO_R, 48, 36);
  const heroMat = new THREE.MeshPhysicalMaterial({
    color: '#ff0055',
    emissive: '#330014',
    emissiveIntensity: 1.1,
    roughness: 0.12,
    metalness: 0.86,
    clearcoat: 1.0,
  });
  const heroMesh = new THREE.Mesh(heroGeo, heroMat);
  const heroPos = new THREE.Vector3(0, 10, 0);
  const heroVel = new THREE.Vector3(1.6, 0, -1.2);
  scene.add(heroMesh);

  let downX = 0;
  let downY = 0;
  const onDown = (e: PointerEvent) => { downX = e.clientX; downY = e.clientY; };
  const onUp = (e: PointerEvent) => {
    if (e.button !== 0 || Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
    heroVel.y = Math.max(heroVel.y + 15, 16);
    heroVel.x += (Math.random() - 0.5) * 14;
    heroVel.z += (Math.random() - 0.5) * 14;
    for (const c of cubes) {
      if (c.pos.y < 3.0) {
        c.vel.y += 8 + Math.random() * 8;
        c.vel.x += (Math.random() - 0.5) * 10;
        c.vel.z += (Math.random() - 0.5) * 10;
      }
    }
  };
  renderer.domElement.addEventListener('pointerdown', onDown);
  renderer.domElement.addEventListener('pointerup', onUp);

  const dummy = new THREE.Object3D();
  const deltaVec = new THREE.Vector3();
  let raf = 0;
  let lastNow = performance.now();
  let hudTick = 0;

  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const dt = Math.min((now - lastNow) * 0.001, 0.035);
    lastNow = now;
    const p = ctx.getParams();
    const gravity = Number(p.gravity ?? -9.81);
    const count = THREE.MathUtils.clamp(Math.round(Number(p.objectCount ?? 60)), 10, MAX_CUBES);
    instCubes.count = count;

    // Hero sphere step
    heroVel.y += gravity * dt;
    heroPos.addScaledVector(heroVel, dt);
    if (heroPos.y < HERO_R) { heroPos.y = HERO_R; heroVel.y = Math.abs(heroVel.y) * 0.86; heroVel.x *= 0.99; heroVel.z *= 0.99; }
    if (Math.abs(heroPos.x) > WALL - HERO_R) { heroPos.x = Math.sign(heroPos.x) * (WALL - HERO_R); heroVel.x *= -0.88; }
    if (Math.abs(heroPos.z) > WALL - HERO_R) { heroPos.z = Math.sign(heroPos.z) * (WALL - HERO_R); heroVel.z *= -0.88; }
    heroMesh.position.copy(heroPos);

    // Cubes step + collisions
    for (let i = 0; i < count; i++) {
      const c = cubes[i];
      c.vel.y += gravity * dt;
      c.pos.addScaledVector(c.vel, dt);
      c.rot.x += c.angVel.x * dt;
      c.rot.y += c.angVel.y * dt;
      c.rot.z += c.angVel.z * dt;

      if (c.pos.y < CUBE_HALF) {
        c.pos.y = CUBE_HALF;
        c.vel.y = Math.abs(c.vel.y) * 0.68;
        c.vel.x *= 0.94;
        c.vel.z *= 0.94;
        c.angVel.multiplyScalar(0.92);
      }
      if (Math.abs(c.pos.x) > WALL - CUBE_HALF) { c.pos.x = Math.sign(c.pos.x) * (WALL - CUBE_HALF); c.vel.x *= -0.76; }
      if (Math.abs(c.pos.z) > WALL - CUBE_HALF) { c.pos.z = Math.sign(c.pos.z) * (WALL - CUBE_HALF); c.vel.z *= -0.76; }

      // Hero collision
      deltaVec.subVectors(c.pos, heroPos);
      const dist = deltaVec.length();
      const minD = HERO_R + CUBE_HALF * 1.15;
      if (dist < minD && dist > 0.0001) {
        deltaVec.divideScalar(dist);
        c.pos.addScaledVector(deltaVec, minD - dist);
        const relVel = deltaVec.dot(c.vel) - deltaVec.dot(heroVel);
        if (relVel < 0) {
          const j = -1.75 * relVel;
          c.vel.addScaledVector(deltaVec, j);
          heroVel.addScaledVector(deltaVec, -j / HERO_MASS);
          c.angVel.set((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4);
        }
      }
    }

    // Cube-cube pair bounce
    const cubeMinD = CUBE_HALF * 1.95;
    for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) {
        deltaVec.subVectors(cubes[j].pos, cubes[i].pos);
        const d2 = deltaVec.lengthSq();
        if (d2 < cubeMinD * cubeMinD && d2 > 0.00001) {
          const d = Math.sqrt(d2);
          deltaVec.divideScalar(d);
          const overlap = (cubeMinD - d) * 0.5;
          cubes[i].pos.addScaledVector(deltaVec, -overlap);
          cubes[j].pos.addScaledVector(deltaVec, overlap);
          const rv = deltaVec.dot(cubes[j].vel) - deltaVec.dot(cubes[i].vel);
          if (rv < 0) {
            const imp = -0.84 * rv;
            cubes[i].vel.addScaledVector(deltaVec, -imp);
            cubes[j].vel.addScaledVector(deltaVec, imp);
          }
        }
      }
    }

    for (let i = 0; i < count; i++) {
      const c = cubes[i];
      dummy.position.copy(c.pos);
      dummy.rotation.copy(c.rot);
      dummy.updateMatrix();
      instCubes.setMatrixAt(i, dummy.matrix);
    }
    instCubes.instanceMatrix.needsUpdate = true;

    orbit.step(dt, 0.08);
    renderer.render(scene, camera);
    if (now - hudTick > 350) {
      hudTick = now;
      ctx.onHudUpdate(`刚体物理沙盒 (${count} 透射立方体 + 金属球) · g=${gravity.toFixed(2)} m/s² · 点击画布施加弹射脉冲`);
    }
  };
  raf = requestAnimationFrame(animate);

  return {
    reset() {
      heroPos.set(0, 10, 0);
      heroVel.set(1.6, 0, -1.2);
      for (const c of cubes) {
        c.pos.set((Math.random() - 0.5) * 18, 6 + Math.random() * 24, (Math.random() - 0.5) * 18);
        c.vel.set((Math.random() - 0.5) * 4, 0, (Math.random() - 0.5) * 4);
      }
    },
    dispose() {
      cancelAnimationFrame(raf);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      floorGeo.dispose(); floorMat.dispose();
      cubeGeo.dispose(); cubeMat.dispose();
      heroGeo.dispose(); heroMat.dispose();
      orbit.dispose();
      disposeStage();
    },
  };
}

// ============================================================================
// 020 - Water Wave Floats (Vertex Wave Mesh + Buoyancy Floats)
// ============================================================================
export function mountWaterWaveFloatsScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, camera, disposeStage } = createThreeStage(ctx.container, 42);
  scene.background = new THREE.Color('#020713');
  scene.fog = new THREE.Fog('#020713', 6.5, 16.5);
  const orbit = attachOrbitCamera(renderer.domElement, camera, {
    yaw: 0.05,
    pitch: 0.36,
    distance: 9.0,
    minDistance: 3.4,
    maxDistance: 16.0,
  });

  scene.add(new THREE.AmbientLight('#9deaff', 0.36));
  const dir = new THREE.DirectionalLight('#d9fbff', 1.45);
  dir.position.set(-2.4, 4.8, 3.1);
  const pLight = new THREE.PointLight('#46d7ff', 1.15, 25);
  pLight.position.set(2.8, 1.8, 2.3);
  scene.add(dir, pLight);

  const W = 14;
  const D = 10;
  const SX = 72;
  const SZ = 48;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let zi = 0; zi <= SZ; zi++) {
    const zr = zi / SZ;
    const z = (zr - 0.5) * D;
    for (let xi = 0; xi <= SX; xi++) {
      const xr = xi / SX;
      positions.push((xr - 0.5) * W, 0, z);
      uvs.push(xr, zr);
    }
  }
  const row = SX + 1;
  for (let zi = 0; zi < SZ; zi++) {
    for (let xi = 0; xi < SX; xi++) {
      const a = zi * row + xi;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const waterGeo = new THREE.BufferGeometry();
  waterGeo.setIndex(indices);
  waterGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  waterGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  const surfaceMat = new THREE.MeshStandardMaterial({
    color: '#087b9d',
    emissive: '#05354d',
    emissiveIntensity: 0.14,
    metalness: 0.04,
    roughness: 0.38,
    side: THREE.DoubleSide,
  });
  const wireMat = new THREE.MeshBasicMaterial({
    color: '#91f2ff',
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
    wireframe: true,
  });
  const waterMesh = new THREE.Mesh(waterGeo, surfaceMat);
  const wireMesh = new THREE.Mesh(waterGeo, wireMat);
  wireMesh.position.y = 0.012;
  scene.add(waterMesh, wireMesh);

  const floatsCfg = [
    { color: '#ffb65c', phase: 0.2, x: -1.45, z: -0.52 },
    { color: '#8ee9ff', phase: 1.4, x: 1.55, z: 0.64 },
  ];
  const floatGroups = floatsCfg.map((cfg) => {
    const g = new THREE.Group();
    const bGeo = new THREE.SphereGeometry(0.27, 36, 28);
    const bMat = new THREE.MeshStandardMaterial({
      color: cfg.color,
      emissive: cfg.color,
      emissiveIntensity: 0.1,
      metalness: 0.1,
      roughness: 0.3,
    });
    const capGeo = new THREE.SphereGeometry(0.095, 20, 16);
    const capMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.18, metalness: 0.05 });
    const body = new THREE.Mesh(bGeo, bMat);
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.set(0, 0.055, 0.045);
    g.add(body, cap);
    scene.add(g);
    return { g, bGeo, bMat, capGeo, capMat, cfg };
  });

  const sampleWave = (x: number, z: number, time: number, amp: number, freq: number, detail: number) => {
    const w1 = Math.sin(x * freq * 1.42 + time * 1.38) * 0.46;
    const w2 = Math.sin((x * 0.5 + z * 1.14) * freq - time * 1.08) * 0.36;
    const w3 = Math.sin((x * -0.86 + z * 0.72) * freq + time * 0.82) * 0.22;
    const w4 = Math.sin(Math.hypot(x - 0.45, z + 0.18) * freq * 1.46 - time * 1.72) * 0.18;
    const w5 = Math.sin((x * 3.4 - z * 2.2) * freq + time * 2.1) * 0.07 * detail;
    return (w1 + w2 + w3 + w4 + w5) * amp;
  };

  let simTime = 0;
  let frameTick = 0;
  let raf = 0;
  let lastNow = performance.now();
  let hudTick = 0;

  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const dt = Math.min((now - lastNow) * 0.001, 0.05);
    lastNow = now;
    const p = ctx.getParams();
    const amp = Number(p.amplitude ?? 0.48);
    const freq = Number(p.frequency ?? 1.08);
    const detail = Number(p.surfaceDetail ?? 0.48);
    const waveSpeed = Number(p.waveSpeed ?? 0.42);
    const ballScale = Number(p.ballScale ?? 1.0);
    simTime += dt * (0.32 + waveSpeed * 1.72);

    const posAttr = waterGeo.getAttribute('position') as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i + 1] = sampleWave(arr[i], arr[i + 2], simTime, amp, freq, detail);
    }
    posAttr.needsUpdate = true;
    frameTick = (frameTick + 1) % 3;
    if (frameTick === 0) waterGeo.computeVertexNormals();

    surfaceMat.roughness = 0.42 - detail * 0.08;
    wireMat.opacity = 0.13 + amp * 0.12;

    for (const f of floatGroups) {
      const h = sampleWave(f.cfg.x, f.cfg.z, simTime + f.cfg.phase * 0.08, amp, freq, detail);
      f.g.position.set(f.cfg.x, h + 0.27 * ballScale * 0.58, f.cfg.z);
      f.g.rotation.x = Math.sin(simTime * 0.92 + f.cfg.phase) * 0.12;
      f.g.rotation.z = Math.cos(simTime * 0.76 + f.cfg.phase) * 0.09;
      f.g.scale.setScalar(ballScale);
    }

    orbit.step(dt, 0.04);
    renderer.render(scene, camera);
    if (now - hudTick > 400) {
      hudTick = now;
      ctx.onHudUpdate(`多向叠加水面网格 (72×48) + 阿基米德浮标动力学 · 浪高 ${amp.toFixed(2)}`);
    }
  };
  raf = requestAnimationFrame(animate);

  return {
    dispose() {
      cancelAnimationFrame(raf);
      waterGeo.dispose(); surfaceMat.dispose(); wireMat.dispose();
      for (const f of floatGroups) {
        f.bGeo.dispose(); f.bMat.dispose(); f.capGeo.dispose(); f.capMat.dispose();
      }
      scene.fog = null;
      orbit.dispose();
      disposeStage();
    },
  };
}

// ============================================================================
// 024 - Elastic Collision Chamber (Conservation of Momentum & Energy)
// ============================================================================
export function mountElasticChamberScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, camera, disposeStage } = createThreeStage(ctx.container, 44);
  scene.background = new THREE.Color('#04070e');
  const orbit = attachOrbitCamera(renderer.domElement, camera, {
    yaw: 0.22,
    pitch: 0.18,
    distance: 15.5,
    minDistance: 8,
    maxDistance: 28,
  });

  scene.add(new THREE.AmbientLight('#b0d2ee', 0.5));
  const l1 = new THREE.DirectionalLight('#ffffff', 1.45);
  l1.position.set(6, 10, 8);
  const l2 = new THREE.PointLight('#6ce7ff', 1.2, 30);
  l2.position.set(-7, -4, 6);
  scene.add(l1, l2);

  const BOUNDS = { x: 6.2, y: 3.7, z: 2.4 };
  const boxGeo = new THREE.BoxGeometry(BOUNDS.x * 2, BOUNDS.y * 2, BOUNDS.z * 2);
  const edgeGeo = new THREE.EdgesGeometry(boxGeo);
  boxGeo.dispose();
  const edgeMat = new THREE.LineBasicMaterial({ color: '#66869a', transparent: true, opacity: 0.62 });
  scene.add(new THREE.LineSegments(edgeGeo, edgeMat));
  const grid = new THREE.GridHelper(BOUNDS.x * 2, 24, '#29485a', '#172732');
  grid.position.y = -BOUNDS.y;
  scene.add(grid);

  const PALETTES: Record<string, string[]> = {
    spectrum: ['#42e3cc', '#4c8dff', '#8c62e8', '#ff4f98', '#ffb347', '#b8ef55'],
    thermal: ['#50d6ff', '#7b79ff', '#d45cff', '#ff586f', '#ff9f43', '#ffe36a'],
    mineral: ['#77e0c2', '#53a8d8', '#7783c9', '#bd74b7', '#e59b65', '#d4d89b'],
  };

  interface Ball {
    pos: THREE.Vector3;
    vel: THREE.Vector3;
    colorIdx: number;
  }

  const MAX_BALLS = 48;
  const sphereGeo = new THREE.SphereGeometry(1, 24, 18);
  const sphereMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.2, metalness: 0.34 });
  const inst = new THREE.InstancedMesh(sphereGeo, sphereMat, MAX_BALLS);
  scene.add(inst);

  let balls: Ball[] = [];
  let collisions = 0;
  let builtCount = -1;
  let builtPalette = '';
  let builtRadius = -1;
  let targetSpeed = 4.2;

  const rebuildBalls = (count: number, radius: number, speed: number, paletteKey: string) => {
    builtCount = count;
    builtRadius = radius;
    builtPalette = paletteKey;
    targetSpeed = speed;
    collisions = 0;
    balls = [];
    const minDist = radius * 2.12;
    for (let i = 0; i < count; i++) {
      let placed: THREE.Vector3 | null = null;
      for (let attempt = 0; attempt < 400; attempt++) {
        const cand = new THREE.Vector3(
          (Math.random() * 2 - 1) * (BOUNDS.x - radius),
          (Math.random() * 2 - 1) * (BOUNDS.y - radius),
          (Math.random() * 2 - 1) * (BOUNDS.z - radius),
        );
        if (balls.every((b) => b.pos.distanceTo(cand) >= minDist)) {
          placed = cand;
          break;
        }
      }
      const pos = placed ?? new THREE.Vector3((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 4, 0);
      const vel = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1)
        .normalize()
        .multiplyScalar(speed);
      balls.push({ pos, vel, colorIdx: i % 6 });
    }
    const cols = (PALETTES[paletteKey] ?? PALETTES.spectrum).map((c) => new THREE.Color(c));
    for (let i = 0; i < balls.length; i++) inst.setColorAt(i, cols[balls[i].colorIdx]);
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.count = balls.length;
  };

  let downX = 0;
  let downY = 0;
  const onDown = (e: PointerEvent) => { downX = e.clientX; downY = e.clientY; };
  const onUp = (e: PointerEvent) => {
    if (e.button !== 0 || Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
    for (const b of balls) {
      const dir = b.pos.clone().normalize();
      if (dir.lengthSq() < 0.01) dir.set(1, 0.4, 0.2);
      b.vel.addScaledVector(dir, targetSpeed * 0.45);
      b.vel.normalize().multiplyScalar(targetSpeed);
    }
  };
  renderer.domElement.addEventListener('pointerdown', onDown);
  renderer.domElement.addEventListener('pointerup', onUp);

  const dummy = new THREE.Object3D();
  const delta = new THREE.Vector3();
  let raf = 0;
  let lastNow = performance.now();
  let hudTick = 0;

  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const dt = Math.min((now - lastNow) * 0.001, 0.03);
    lastNow = now;
    const p = ctx.getParams();
    const count = THREE.MathUtils.clamp(Math.round(Number(p.ballCount ?? 22)), 4, MAX_BALLS);
    const radius = THREE.MathUtils.clamp(Number(p.ballRadius ?? 0.44), 0.22, 0.68);
    const speed = THREE.MathUtils.clamp(Number(p.speed ?? 4.2), 1.5, 9.0);
    const paletteKey = String(p.palette ?? 'spectrum');
    targetSpeed = speed;

    if (count !== builtCount || Math.abs(radius - builtRadius) > 0.01 || paletteKey !== builtPalette) {
      rebuildBalls(count, radius, speed, paletteKey);
    }

    const substeps = 2;
    const h = dt / substeps;
    for (let s = 0; s < substeps; s++) {
      for (const b of balls) {
        b.pos.addScaledVector(b.vel, h);
        if (Math.abs(b.pos.x) > BOUNDS.x - radius) { b.pos.x = Math.sign(b.pos.x) * (BOUNDS.x - radius); b.vel.x *= -1; collisions++; }
        if (Math.abs(b.pos.y) > BOUNDS.y - radius) { b.pos.y = Math.sign(b.pos.y) * (BOUNDS.y - radius); b.vel.y *= -1; collisions++; }
        if (Math.abs(b.pos.z) > BOUNDS.z - radius) { b.pos.z = Math.sign(b.pos.z) * (BOUNDS.z - radius); b.vel.z *= -1; collisions++; }
      }
      const minD = radius * 2;
      for (let i = 0; i < balls.length; i++) {
        for (let j = i + 1; j < balls.length; j++) {
          delta.subVectors(balls[j].pos, balls[i].pos);
          const d2 = delta.lengthSq();
          if (d2 < minD * minD && d2 > 0.000001) {
            const d = Math.sqrt(d2);
            delta.divideScalar(d);
            const corr = (minD - d) * 0.5;
            balls[i].pos.addScaledVector(delta, -corr);
            balls[j].pos.addScaledVector(delta, corr);
            const rel = delta.dot(balls[j].vel) - delta.dot(balls[i].vel);
            if (rel < 0) {
              balls[i].vel.addScaledVector(delta, rel);
              balls[j].vel.addScaledVector(delta, -rel);
              collisions++;
            }
          }
        }
      }
    }

    let sumV2 = 0;
    for (let i = 0; i < balls.length; i++) {
      sumV2 += balls[i].vel.lengthSq();
      dummy.position.copy(balls[i].pos);
      dummy.scale.setScalar(radius);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;

    orbit.step(dt, 0.03);
    renderer.render(scene, camera);
    if (now - hudTick > 300) {
      hudTick = now;
      const energyRatio = (sumV2 / Math.max(1, balls.length * speed * speed)) * 100;
      ctx.onHudUpdate(`三维完全弹性碰撞腔 (${count} 球) · 累计碰撞 ${collisions} 次 · 动能守恒率 ${energyRatio.toFixed(1)}%`);
    }
  };
  raf = requestAnimationFrame(animate);

  return {
    reset() {
      rebuildBalls(builtCount, builtRadius, targetSpeed, builtPalette);
    },
    dispose() {
      cancelAnimationFrame(raf);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      edgeGeo.dispose(); edgeMat.dispose();
      sphereGeo.dispose(); sphereMat.dispose();
      orbit.dispose();
      disposeStage();
    },
  };
}

// ============================================================================
// 033 - Geometric Breathing (Radial Phase-Wound Oscillator Chords)
// ============================================================================
export function mountGeometricBreathingScene(ctx: SceneRunContext): ActiveSceneHandle {
  const stage = mountCanvas2DStage(ctx.container);
  const TAU = Math.PI * 2;
  let raf = 0;
  let hudTick = 0;

  const draw = (now: number) => {
    raf = requestAnimationFrame(draw);
    const p = ctx.getParams();
    const N = Math.max(5, Math.min(18, Math.round(Number(p.nodes ?? 9))));
    const A = Number(p.amplitude ?? 0.24);
    const f = Number(p.frequency ?? 0.18);
    const m = Math.round(Number(p.phaseWinding ?? 1));
    const k = Math.max(1, Math.min(Math.floor(N / 2), Math.round(Number(p.chordStep ?? 2))));
    const R = Number(p.radius ?? 0.78);

    const { width, height } = stage.getSize();
    const c = stage.ctx2d;
    const t = now * 0.001;
    const tempPhase = TAU * f * t;
    const cx = width * 0.5;
    const cy = height * 0.48;
    const baseR = Math.min(width, height) * 0.34 * R;

    c.fillStyle = '#03050a';
    c.fillRect(0, 0, width, height);

    c.save();
    c.setLineDash([4, 7]);
    c.strokeStyle = 'rgba(218, 230, 248, 0.22)';
    c.lineWidth = 1;
    c.beginPath();
    c.arc(cx, cy, baseR, 0, TAU);
    c.stroke();
    c.restore();

    const pts: { x: number; y: number; bx: number; by: number; sig: number }[] = [];
    for (let i = 0; i < N; i++) {
      const th = (TAU * i) / N - Math.PI / 2;
      const sig = Math.sin(tempPhase + (TAU * m * i) / N);
      const r = baseR * (1 + A * sig);
      const bx = cx + Math.cos(th) * baseR;
      const by = cy + Math.sin(th) * baseR;
      pts.push({ x: cx + Math.cos(th) * r, y: cy + Math.sin(th) * r, bx, by, sig });

      c.strokeStyle = 'rgba(218, 230, 248, 0.1)';
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(cx + Math.cos(th) * baseR * (1 - A), cy + Math.sin(th) * baseR * (1 - A));
      c.lineTo(cx + Math.cos(th) * baseR * (1 + A), cy + Math.sin(th) * baseR * (1 + A));
      c.stroke();
    }

    c.lineWidth = 1.25;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + k) % pts.length];
      const e = (Math.abs(a.sig) + Math.abs(b.sig)) * 0.5;
      c.strokeStyle = `rgba(130, 205, 255, ${0.14 + e * 0.34})`;
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.stroke();
    }

    c.strokeStyle = 'rgba(241, 246, 255, 0.62)';
    c.lineWidth = 1.4;
    c.beginPath();
    pts.forEach((pt, idx) => (idx === 0 ? c.moveTo(pt.x, pt.y) : c.lineTo(pt.x, pt.y)));
    c.closePath();
    c.stroke();

    pts.forEach((pt, idx) => {
      const pos = pt.sig >= 0;
      c.strokeStyle = pos ? 'rgba(91, 220, 255, 0.75)' : 'rgba(255, 112, 190, 0.75)';
      c.lineWidth = 1.7;
      c.beginPath();
      c.moveTo(pt.bx, pt.by);
      c.lineTo(pt.x, pt.y);
      c.stroke();

      c.fillStyle = pos ? '#5bdcff' : '#ff70be';
      c.beginPath();
      c.arc(pt.x, pt.y, 4.0 + Math.abs(pt.sig) * 1.8, 0, TAU);
      c.fill();

      c.fillStyle = 'rgba(230, 237, 249, 0.68)';
      c.font = '10px ui-monospace, monospace';
      c.textAlign = 'center';
      c.fillText(`i${idx}`, pt.x, pt.y - 10);
    });

    if (now - hudTick > 250) {
      hudTick = now;
      const wrapped = ((tempPhase % TAU) + TAU) % TAU;
      ctx.onHudUpdate(`径向呼吸多边形 N=${N} · 弦步长 k=${k} · 缠绕数 m=${m} · 2πft = ${wrapped.toFixed(2)} rad`);
    }
  };
  raf = requestAnimationFrame(draw);

  return {
    dispose() {
      cancelAnimationFrame(raf);
      stage.dispose();
    },
  };
}

// ============================================================================
// 034 - Recursive Juggler (Self-Similar Fractal Juggling Tree)
// ============================================================================
export function mountRecursiveJugglerScene(ctx: SceneRunContext): ActiveSceneHandle {
  const stage = mountCanvas2DStage(ctx.container);
  const TAU = Math.PI * 2;
  let elapsed = 0;
  let paused = false;

  const onClick = () => { paused = !paused; };
  stage.canvas.addEventListener('click', onClick);

  const drawFigure = (
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    scale: number,
    phase: number,
    depth: number,
    opts: { childScale: number; tossSpread: number; delay: number; lineWeight: number; ink: string },
    accScale: number,
  ) => {
    c.save();
    c.translate(x, y);
    c.scale(scale, scale);
    c.strokeStyle = opts.ink;
    c.lineWidth = opts.lineWeight / Math.max(0.015, accScale);
    c.lineCap = 'round';
    c.lineJoin = 'round';

    const lhX = -24 + Math.sin(phase) * 5;
    const rhX = 24 - Math.sin(phase) * 5;
    c.beginPath();
    c.arc(0, -42, 9, 0, TAU);
    c.moveTo(0, -33); c.lineTo(0, 13);
    c.moveTo(0, -16); c.lineTo(lhX, -4);
    c.moveTo(0, -16); c.lineTo(rhX, -4);
    c.moveTo(0, 13); c.lineTo(-17, 42);
    c.moveTo(0, 13); c.lineTo(17, 42);
    c.stroke();

    if (depth > 0 && scale > 0.012) {
      for (let i = 0; i < 3; i++) {
        const tp = phase + (i / 3) * TAU;
        drawFigure(
          c,
          Math.sin(tp) * opts.tossSpread,
          -58 - Math.abs(Math.cos(tp)) * 62,
          opts.childScale,
          phase + opts.delay * (i + 1),
          depth - 1,
          opts,
          accScale * opts.childScale,
        );
      }
    }
    c.restore();
  };

  let raf = 0;
  let prev = performance.now();
  let hudTick = 0;
  const draw = (now: number) => {
    raf = requestAnimationFrame(draw);
    const dt = Math.min((now - prev) * 0.001, 0.04);
    prev = now;
    const p = ctx.getParams();
    const depth = Math.max(0, Math.min(5, Math.round(Number(p.depth ?? 3))));
    const speed = Number(p.speed ?? 0.68);
    if (!paused) elapsed += dt * speed;

    const { width, height } = stage.getSize();
    const c = stage.ctx2d;
    const grad = c.createRadialGradient(width / 2, height * 0.5, 0, width / 2, height * 0.5, Math.min(width, height) * 0.55);
    grad.addColorStop(0, '#101521');
    grad.addColorStop(1, '#05070b');
    c.fillStyle = grad;
    c.fillRect(0, 0, width, height);

    const baseScale = Math.min(width, height) * 0.0023;
    drawFigure(
      c,
      width / 2,
      height * 0.62,
      baseScale,
      elapsed * TAU,
      depth,
      {
        childScale: Number(p.childScale ?? 0.58),
        tossSpread: Number(p.tossSpread ?? 48),
        delay: Number(p.recursiveDelay ?? 0.42),
        lineWeight: Number(p.lineWeight ?? 1.35),
        ink: String(p.ink ?? '#eef5ff'),
      },
      baseScale,
    );

    if (now - hudTick > 350) {
      hudTick = now;
      const instances = Math.round((Math.pow(3, depth + 1) - 1) / 2);
      ctx.onHudUpdate(`分形递归杂耍者 · 深度 ${depth} · 自相似实例数 ${instances} · 点击画布${paused ? '继续' : '暂停'}`);
    }
  };
  raf = requestAnimationFrame(draw);

  return {
    reset() { elapsed = 0; paused = false; },
    dispose() {
      cancelAnimationFrame(raf);
      stage.canvas.removeEventListener('click', onClick);
      stage.dispose();
    },
  };
}

// ============================================================================
// 049 - Physics Instance Swarm (3D-Projected Sphere Field + Repulsion)
// ============================================================================
export function mountPhysicsInstanceLabScene(ctx: SceneRunContext): ActiveSceneHandle {
  const stage = mountCanvas2DStage(ctx.container);
  interface Body {
    x: number; y: number; z: number;
    vx: number; vy: number; vz: number;
    radius: number; hue: number; seed: number;
  }
  const fract = (v: number) => v - Math.floor(v);
  const rnd = (i: number, s = 1) => fract(Math.sin(i * 127.1 + s * 311.7) * 43758.5453);

  let bodies: Body[] = [];
  let builtCount = -1;
  const ptr = { x: 0, y: 0, active: false };

  const rebuild = (count: number) => {
    builtCount = count;
    const { width, height } = stage.getSize();
    const cx = width * 0.48;
    const cy = height * 0.5;
    const cluster = Math.min(width, height) * 0.21;
    bodies = Array.from({ length: count }, (_, i) => {
      const ang = rnd(i, 1) * Math.PI * 2;
      const rad = Math.sqrt(rnd(i, 2)) * cluster;
      return {
        x: cx + Math.cos(ang) * rad,
        y: cy + Math.sin(ang) * rad * 0.74,
        z: (rnd(i, 8) - 0.5) * cluster * 1.3,
        vx: (rnd(i, 3) - 0.5) * 1.3,
        vy: (rnd(i, 4) - 0.5) * 1.3,
        vz: (rnd(i, 9) - 0.5) * 1.0,
        radius: 5.0 + rnd(i, 5) * 8.2,
        hue: 178 + rnd(i, 6) * 188,
        seed: rnd(i, 7),
      };
    });
  };

  const onMove = (e: PointerEvent) => {
    const r = stage.canvas.getBoundingClientRect();
    ptr.x = e.clientX - r.left;
    ptr.y = e.clientY - r.top;
    ptr.active = true;
  };
  const onLeave = () => { ptr.active = false; };
  stage.canvas.addEventListener('pointermove', onMove);
  stage.canvas.addEventListener('pointerleave', onLeave);

  let raf = 0;
  let hudTick = 0;
  const draw = (now: number) => {
    raf = requestAnimationFrame(draw);
    const p = ctx.getParams();
    const count = Math.max(400, Math.min(3600, Math.round(Number(p.count ?? 1600))));
    const gravity = Number(p.gravity ?? 0.78);
    const colR = Number(p.collisionRadius ?? 0.62);
    const spread = Number(p.spread ?? 0.34);
    const damping = Number(p.damping ?? 0.88);
    if (count !== builtCount) rebuild(count);

    const { width, height } = stage.getSize();
    const cx = width * 0.48;
    const cy = height * 0.5;
    const orbit = Math.min(width, height) * (0.17 + spread * 0.1);

    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      const ta = b.seed * Math.PI * 2 + now * 0.00009 * (0.5 + b.seed);
      const tx = cx + Math.cos(ta) * orbit * (0.62 + b.seed * 0.8);
      const ty = cy + Math.sin(ta * 1.32) * orbit * (0.38 + b.seed * 0.38);
      const tz = Math.sin(ta * 1.7 + b.seed * 5) * orbit * 0.72;
      let ax = (tx - b.x) * 0.0009 * gravity;
      let ay = (ty - b.y) * 0.0009 * gravity;
      let az = (tz - b.z) * 0.0011 * gravity;

      if (ptr.active) {
        const dx = b.x - ptr.x;
        const dy = b.y - ptr.y;
        const d = Math.hypot(dx, dy) + 0.01;
        const push = Math.max(0, 1 - d / 190);
        ax += (dx / d) * push * 0.78;
        ay += (dy / d) * push * 0.78;
        az += push * 0.5;
      }

      if (i > 0) {
        const prev = bodies[i - 1];
        const dx = b.x - prev.x;
        const dy = b.y - prev.y;
        const dz = b.z - prev.z;
        const d = Math.hypot(dx, dy, dz) + 0.01;
        const minD = (b.radius + prev.radius) * colR;
        if (d < minD) {
          const f = (minD - d) * 0.0035;
          ax += (dx / d) * f;
          ay += (dy / d) * f;
          az += (dz / d) * f;
        }
      }

      b.vx = (b.vx + ax) * damping;
      b.vy = (b.vy + ay) * damping;
      b.vz = (b.vz + az) * damping;
      b.x += b.vx; b.y += b.vy; b.z += b.vz;
    }

    const c = stage.ctx2d;
    const bg = c.createRadialGradient(width * 0.45, height * 0.45, 0, width * 0.5, height * 0.5, Math.max(width, height) * 0.72);
    bg.addColorStop(0, '#111a29');
    bg.addColorStop(0.62, '#080d16');
    bg.addColorStop(1, '#020409');
    c.fillStyle = bg;
    c.fillRect(0, 0, width, height);

    c.fillStyle = 'rgba(0,0,0,0.42)';
    c.beginPath();
    c.ellipse(cx, height * 0.76, Math.min(width, height) * 0.3, Math.min(width, height) * 0.07, -0.08, 0, Math.PI * 2);
    c.fill();

    const sorted = [...bodies].sort((a, b) => a.z - b.z);
    for (const b of sorted) {
      const depth = 1 + b.z / Math.max(220, Math.min(width, height) * 0.52);
      const s = Math.max(0.42, Math.min(1.58, depth));
      const px = cx + (b.x - cx) * s + b.z * 0.1;
      const py = height * 0.54 + (b.y - cy) * s - b.z * 0.16;
      const pr = b.radius * s;
      const lit = 52 + s * 16 + b.seed * 10;
      c.fillStyle = `hsla(${b.hue}, 88%, ${Math.min(76, lit)}%, 0.92)`;
      c.beginPath();
      c.arc(px, py, pr, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.28)';
      c.beginPath();
      c.arc(px - pr * 0.32, py - pr * 0.36, Math.max(1.0, pr * 0.24), 0, Math.PI * 2);
      c.fill();
    }

    if (now - hudTick > 350) {
      hudTick = now;
      ctx.onHudUpdate(`GPU 风格实例球群 (${count} 球体) · 指针划过施加局部斥力场`);
    }
  };
  raf = requestAnimationFrame(draw);

  return {
    reset() { rebuild(builtCount); },
    dispose() {
      cancelAnimationFrame(raf);
      stage.canvas.removeEventListener('pointermove', onMove);
      stage.canvas.removeEventListener('pointerleave', onLeave);
      stage.dispose();
    },
  };
}

// ============================================================================
// 063 - Double Pendulum Wave (RK4 Chaotic Solver + 30 Iridescent Ribbons)
// ============================================================================
export function mountDoublePendulumWaveScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, camera, disposeStage } = createThreeStage(ctx.container, 44);
  scene.background = new THREE.Color('#020308');
  camera.position.set(0, 0.2, 5.4);
  camera.lookAt(0, 0.15, 0);

  const ORIGIN_X = 0;
  const ORIGIN_Y = 1.38;
  const MAX_TRAIL = 720;
  const MAX_RIBBONS = 40;
  const MAX_PARTS = 48;

  // RK4 solver state [theta1, theta2, omega1, omega2]
  const state = new Float64Array([1.24, 2.08, -0.08, 0.04]);
  const origin = new Float64Array(4);
  const tmp = new Float64Array(4);
  const k1 = new Float64Array(4);
  const k2 = new Float64Array(4);
  const k3 = new Float64Array(4);
  const k4 = new Float64Array(4);

  const deriv = (src: Float64Array, out: Float64Array, g: number, l1: number, l2: number, m1: number, m2: number) => {
    const t1 = src[0], t2 = src[1], w1 = src[2], w2 = src[3];
    const d = t1 - t2;
    const den = 2 * m1 + m2 - m2 * Math.cos(2 * d);
    const sd = Math.sin(d), cd = Math.cos(d);
    out[0] = w1;
    out[1] = w2;
    out[2] = (-g * (2 * m1 + m2) * Math.sin(t1) - m2 * g * Math.sin(t1 - 2 * t2) - 2 * sd * m2 * (w2 * w2 * l2 + w1 * w1 * l1 * cd)) / (l1 * den);
    out[3] = (2 * sd * (w1 * w1 * l1 * (m1 + m2) + g * (m1 + m2) * Math.cos(t1) + w2 * w2 * l2 * m2 * cd)) / (l2 * den);
  };

  const stepRK4 = (h: number, g: number, damp: number, l1: number, l2: number, m1: number, m2: number) => {
    origin.set(state);
    deriv(origin, k1, g, l1, l2, m1, m2);
    for (let i = 0; i < 4; i++) tmp[i] = origin[i] + k1[i] * h * 0.5;
    deriv(tmp, k2, g, l1, l2, m1, m2);
    for (let i = 0; i < 4; i++) tmp[i] = origin[i] + k2[i] * h * 0.5;
    deriv(tmp, k3, g, l1, l2, m1, m2);
    for (let i = 0; i < 4; i++) tmp[i] = origin[i] + k3[i] * h;
    deriv(tmp, k4, g, l1, l2, m1, m2);
    for (let i = 0; i < 4; i++) state[i] = origin[i] + (h * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i])) / 6;
    const df = Math.exp(-damp * h);
    state[2] *= df;
    state[3] *= df;
  };

  // Ring buffer
  const hx1 = new Float32Array(MAX_TRAIL);
  const hy1 = new Float32Array(MAX_TRAIL);
  const hx2 = new Float32Array(MAX_TRAIL);
  const hy2 = new Float32Array(MAX_TRAIL);
  const hSpd = new Float32Array(MAX_TRAIL);
  const hCurv = new Float32Array(MAX_TRAIL);
  let hSize = 0;
  let hHead = 0;
  let prevX = 0;
  let prevY = 0;
  let prevDx = 0;
  let prevDy = -1;
  let hasPrev = false;

  const pushSample = (x1: number, y1: number, x2: number, y2: number) => {
    let spd = 0;
    let curv = 0;
    if (hasPrev) {
      const dx = x2 - prevX;
      const dy = y2 - prevY;
      const d = Math.hypot(dx, dy);
      if (d > 1e-5) {
        const dirX = dx / d;
        const dirY = dy / d;
        spd = d * 60;
        curv = Math.min(1, Math.abs(dirX * prevDy - dirY * prevDx));
        prevDx = dirX;
        prevDy = dirY;
      }
    }
    hx1[hHead] = x1; hy1[hHead] = y1;
    hx2[hHead] = x2; hy2[hHead] = y2;
    hSpd[hHead] = spd; hCurv[hHead] = curv;
    hHead = (hHead + 1) % MAX_TRAIL;
    hSize = Math.min(MAX_TRAIL, hSize + 1);
    prevX = x2; prevY = y2; hasPrev = true;
  };

  const indexAt = (logical: number, visCount: number) => {
    const start = hSize - visCount;
    const oldest = (hHead - hSize + MAX_TRAIL) % MAX_TRAIL;
    return (oldest + start + logical) % MAX_TRAIL;
  };

  // Ribbon geometry
  const vCap = MAX_RIBBONS * MAX_TRAIL * 2;
  const rPos = new Float32Array(vCap * 3);
  const rSide = new Float32Array(vCap);
  const rProg = new Float32Array(vCap);
  const rRib = new Float32Array(vCap);
  const rSpd = new Float32Array(vCap);
  const rIdx = new Uint16Array(MAX_RIBBONS * (MAX_TRAIL - 1) * 6);
  const ribbonGeo = new THREE.BufferGeometry();
  ribbonGeo.setAttribute('position', new THREE.BufferAttribute(rPos, 3).setUsage(THREE.DynamicDrawUsage));
  ribbonGeo.setAttribute('aSide', new THREE.BufferAttribute(rSide, 1).setUsage(THREE.DynamicDrawUsage));
  ribbonGeo.setAttribute('aProgress', new THREE.BufferAttribute(rProg, 1).setUsage(THREE.DynamicDrawUsage));
  ribbonGeo.setAttribute('aRibbon', new THREE.BufferAttribute(rRib, 1).setUsage(THREE.DynamicDrawUsage));
  ribbonGeo.setAttribute('aSpeed', new THREE.BufferAttribute(rSpd, 1).setUsage(THREE.DynamicDrawUsage));
  ribbonGeo.setIndex(new THREE.BufferAttribute(rIdx, 1).setUsage(THREE.DynamicDrawUsage));
  ribbonGeo.setDrawRange(0, 0);

  const ribbonUniforms = { uTime: { value: 0 }, uColorSpeed: { value: 0.055 }, uRibbonCount: { value: 30 } };
  const ribbonMat = new THREE.ShaderMaterial({
    uniforms: ribbonUniforms,
    vertexShader: `
      attribute float aSide, aProgress, aRibbon, aSpeed;
      varying float vSide, vProgress, vRibbon, vSpeed;
      void main() { vSide = aSide; vProgress = aProgress; vRibbon = aRibbon; vSpeed = aSpeed; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: `
      uniform float uTime, uColorSpeed, uRibbonCount;
      varying float vSide, vProgress, vRibbon, vSpeed;
      vec3 hsv2rgb(vec3 c) {
        vec3 p = abs(fract(c.xxx + vec3(0.0, 0.6666667, 0.3333333)) * 6.0 - 3.0);
        return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
      }
      void main() {
        float edge = 1.0 - smoothstep(0.28, 1.0, abs(vSide));
        float tail = smoothstep(0.0, 0.24, vProgress);
        float shim = 0.9 + 0.1 * sin(vProgress * 97.0 + vRibbon * 4.7);
        vec3 col = hsv2rgb(vec3(fract(vRibbon / max(1.0, uRibbonCount) + vProgress * 0.34 + uTime * uColorSpeed), 0.78, 1.0));
        float spdLight = 0.88 + min(vSpeed * 0.12, 0.34);
        gl_FragColor = vec4(col * spdLight * (0.72 + edge * 0.48), edge * tail * shim * (0.24 + 0.28 * vProgress));
      }
    `,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  scene.add(new THREE.Mesh(ribbonGeo, ribbonMat));

  // Spark particles
  const pPos = new Float32Array(MAX_PARTS * 3);
  const pSize = new Float32Array(MAX_PARTS);
  const pAlpha = new Float32Array(MAX_PARTS);
  const partGeo = new THREE.BufferGeometry();
  partGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage));
  partGeo.setAttribute('aSize', new THREE.BufferAttribute(pSize, 1).setUsage(THREE.DynamicDrawUsage));
  partGeo.setAttribute('aAlpha', new THREE.BufferAttribute(pAlpha, 1).setUsage(THREE.DynamicDrawUsage));
  const partMat = new THREE.ShaderMaterial({
    vertexShader: `attribute float aSize, aAlpha; varying float vAlpha; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = aSize * (7.0 / max(1.0, -mv.z)); vAlpha = aAlpha; }`,
    fragmentShader: `varying float vAlpha; void main(){ float r = length(gl_PointCoord - 0.5); float c = 1.0 - smoothstep(0.04, 0.48, r); float h = 1.0 - smoothstep(0.1, 0.5, r); gl_FragColor = vec4(vec3(1.2 + c * 0.8), (c * 0.8 + h * 0.2) * vAlpha); }`,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  scene.add(new THREE.Points(partGeo, partMat));

  // Rods + joints
  const rodGeo = new THREE.PlaneGeometry(1, 1);
  const nodeGeo = new THREE.CircleGeometry(0.045, 28);
  const pendMat = new THREE.MeshBasicMaterial({ color: '#eef7ff' });
  const rod1 = new THREE.Mesh(rodGeo, pendMat);
  const rod2 = new THREE.Mesh(rodGeo, pendMat);
  const originNode = new THREE.Mesh(nodeGeo, pendMat);
  originNode.position.set(ORIGIN_X, ORIGIN_Y, 0.12);
  originNode.scale.setScalar(0.75);
  const jointNode = new THREE.Mesh(nodeGeo, pendMat);
  const endNode = new THREE.Mesh(nodeGeo, pendMat);
  scene.add(rod1, rod2, originNode, jointNode, endNode);

  const resetPendulum = (randomize = false) => {
    hSize = 0;
    hHead = 0;
    hasPrev = false;
    if (randomize) {
      state[0] = 0.92 + Math.random() * 0.85;
      state[1] = 1.72 + Math.random() * 0.95;
      state[2] = (Math.random() - 0.5) * 0.32;
      state[3] = (Math.random() - 0.5) * 0.32;
    } else {
      state[0] = 1.24; state[1] = 2.08; state[2] = -0.08; state[3] = 0.04;
    }
  };
  renderer.domElement.addEventListener('click', () => resetPendulum(true));

  let acc = 0;
  let recAcc = 0;
  let simElapsed = 0;
  let raf = 0;
  let lastNow = performance.now();
  let hudTick = 0;

  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const dt = Math.min((now - lastNow) * 0.001, 0.05);
    lastNow = now;
    const p = ctx.getParams();
    const simSpeed = Number(p.simulationSpeed ?? 0.78);
    const g = Number(p.gravity ?? 9.81);
    const damp = Number(p.damping ?? 0.015);
    const l1 = Number(p.length1 ?? 1.08);
    const l2 = Number(p.length2 ?? 1.16);
    const ribbonCount = Math.max(1, Math.min(MAX_RIBBONS, Math.round(Number(p.ribbonCount ?? 30))));
    const trailLength = Math.max(40, Math.min(MAX_TRAIL, Math.round(Number(p.trailLength ?? 580))));
    const waveAmp = Number(p.waveAmplitude ?? 0.2);
    const waveFreq = Number(p.waveFrequency ?? 2.7);
    const spacing = Number(p.ribbonSpacing ?? 0.026);
    const lineW = Number(p.lineWidth ?? 0.009);

    const stepDt = dt * simSpeed;
    simElapsed += stepDt;
    acc += stepDt;
    recAcc += stepDt;
    while (acc >= 1 / 180) {
      stepRK4(1 / 180, g, damp, l1, l2, 1, 1);
      acc -= 1 / 180;
    }
    const x1 = ORIGIN_X + l1 * Math.sin(state[0]);
    const y1 = ORIGIN_Y - l1 * Math.cos(state[0]);
    const x2 = x1 + l2 * Math.sin(state[1]);
    const y2 = y1 - l2 * Math.cos(state[1]);
    if (recAcc >= 1 / 60 || hSize === 0) {
      pushSample(x1, y1, x2, y2);
      recAcc = 0;
    }

    const placeRod = (mesh: THREE.Mesh, ax: number, ay: number, bx: number, by: number) => {
      mesh.position.set((ax + bx) * 0.5, (ay + by) * 0.5, 0.1);
      mesh.rotation.set(0, 0, Math.atan2(by - ay, bx - ax));
      mesh.scale.set(Math.hypot(bx - ax, by - ay), 0.018, 1);
    };
    placeRod(rod1, ORIGIN_X, ORIGIN_Y, x1, y1);
    placeRod(rod2, x1, y1, x2, y2);
    jointNode.position.set(x1, y1, 0.12);
    endNode.position.set(x2, y2, 0.12);

    const vis = Math.min(hSize, trailLength);
    if (vis >= 2) {
      let vc = 0;
      let ic = 0;
      const halfRib = Math.max(1, (ribbonCount - 1) * 0.5);
      for (let ri = 0; ri < ribbonCount; ri++) {
        const cRib = ri - (ribbonCount - 1) * 0.5;
        const nRib = cRib / halfRib;
        const mixR = 0.03 + Math.abs(nRib) * 0.22;
        const vStart = vc;
        for (let si = 0; si < vis; si++) {
          const prog = si / (vis - 1);
          const hi = indexAt(si, vis);
          const hi0 = indexAt(Math.max(0, si - 1), vis);
          const hi1 = indexAt(Math.min(vis - 1, si + 1), vis);
          const bx = hx2[hi] + (hx1[hi] - hx2[hi]) * mixR;
          const by = hy2[hi] + (hy1[hi] - hy2[hi]) * mixR;
          const px0 = hx2[hi0] + (hx1[hi0] - hx2[hi0]) * mixR;
          const py0 = hy2[hi0] + (hy1[hi0] - hy2[hi0]) * mixR;
          const px1 = hx2[hi1] + (hx1[hi1] - hx2[hi1]) * mixR;
          const py1 = hy2[hi1] + (hy1[hi1] - hy2[hi1]) * mixR;
          const tx = px1 - px0;
          const ty = py1 - py0;
          const tl = Math.max(1e-5, Math.hypot(tx, ty));
          const ux = tx / tl;
          const uy = ty / tl;
          const nx = -uy;
          const ny = ux;
          const env = 0.2 + 0.8 * Math.pow(Math.sin(prog * Math.PI), 0.72);
          const ph = prog * waveFreq * Math.PI * 2 + ri * 0.49 + simElapsed * 0.42;
          const nOff = cRib * spacing * env * (1 + Math.sin(ph) * waveAmp);
          const wOff = Math.sin(ph * 0.53 + cRib * 0.31) * spacing * 0.42 * env;
          const lift = Math.abs(nRib) * Math.abs(nRib) * spacing * ribbonCount * 0.15 * (0.25 + prog * 0.75);
          const cx = bx + nx * nOff + ux * wOff;
          const cy = by + ny * nOff + uy * wOff + lift;
          const lw = lineW * (0.82 + 0.24 * Math.min(1, hSpd[hi]) + hCurv[hi] * 0.18);
          for (let s = 0; s < 2; s++) {
            const side = s === 0 ? -1 : 1;
            rPos[vc * 3] = cx + nx * lw * side;
            rPos[vc * 3 + 1] = cy + ny * lw * side;
            rPos[vc * 3 + 2] = -0.008 * Math.abs(nRib);
            rSide[vc] = side;
            rProg[vc] = prog;
            rRib[vc] = ri;
            rSpd[vc] = hSpd[hi];
            vc++;
          }
        }
        for (let si = 0; si < vis - 1; si++) {
          const a = vStart + si * 2;
          rIdx[ic++] = a; rIdx[ic++] = a + 1; rIdx[ic++] = a + 2;
          rIdx[ic++] = a + 1; rIdx[ic++] = a + 3; rIdx[ic++] = a + 2;
        }
      }
      for (const n of ['position', 'aSide', 'aProgress', 'aRibbon', 'aSpeed']) {
        (ribbonGeo.getAttribute(n) as THREE.BufferAttribute).needsUpdate = true;
      }
      ribbonGeo.index!.needsUpdate = true;
      ribbonGeo.setDrawRange(0, ic);

      const pCount = 18;
      for (let pi = 0; pi < pCount; pi++) {
        const prog = (pi / pCount + simElapsed * (0.035 + (pi % 7) * 0.006)) % 1;
        const li = Math.min(vis - 1, Math.floor(prog * (vis - 1)));
        const hi = indexAt(li, vis);
        const hi0 = indexAt(Math.max(0, li - 1), vis);
        const hi1 = indexAt(Math.min(vis - 1, li + 1), vis);
        const tx = hx2[hi1] - hx2[hi0];
        const ty = hy2[hi1] - hy2[hi0];
        const tl = Math.max(1e-5, Math.hypot(tx, ty));
        const lane = ((pi % 5) - 2) * 0.012;
        pPos[pi * 3] = hx2[hi] - (ty / tl) * lane;
        pPos[pi * 3 + 1] = hy2[hi] + (tx / tl) * lane;
        pPos[pi * 3 + 2] = 0.045;
        pSize[pi] = 5.5 + (pi % 4) * 1.15;
        pAlpha[pi] = 0.42 + hCurv[hi] * 0.58;
      }
      (partGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (partGeo.getAttribute('aSize') as THREE.BufferAttribute).needsUpdate = true;
      (partGeo.getAttribute('aAlpha') as THREE.BufferAttribute).needsUpdate = true;
      partGeo.setDrawRange(0, pCount);
    }

    ribbonUniforms.uTime.value = simElapsed;
    ribbonUniforms.uRibbonCount.value = ribbonCount;
    renderer.render(scene, camera);

    if (now - hudTick > 350) {
      hudTick = now;
      ctx.onHudUpdate(`RK4 混沌双摆波谱 (${ribbonCount} 虹彩带 · 轨迹样本 ${vis}) · 点击画布随机重构初态`);
    }
  };
  raf = requestAnimationFrame(animate);

  return {
    reset() { resetPendulum(false); },
    dispose() {
      cancelAnimationFrame(raf);
      ribbonGeo.dispose(); ribbonMat.dispose();
      partGeo.dispose(); partMat.dispose();
      rodGeo.dispose(); nodeGeo.dispose(); pendMat.dispose();
      disposeStage();
    },
  };
}
