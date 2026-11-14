import * as THREE from 'three';

export type LifeRule = 'conway' | 'highlife' | 'seeds';
export type LifeResetMode = 'clear' | 'random';

export interface LifeStats {
  generation: number;
  population: number;
  species: number;
}

const BOARD_SIZE = 7.8;

const fullscreenVert = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const initFrag = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uDensity;
  uniform float uMode;
  uniform float uSeed;

  float hash(vec2 point) {
    return fract(sin(dot(point, vec2(127.1, 311.7)) + uSeed * 17.13) * 43758.5453123);
  }

  void main() {
    if (uMode < 0.5) {
      gl_FragColor = vec4(0.0);
      return;
    }
    float cluster = 0.72 + 0.28 * sin(vUv.x * 27.0 + sin(vUv.y * 19.0 + uSeed));
    float alive = step(hash(gl_FragCoord.xy), uDensity * cluster);
    float species = hash(gl_FragCoord.yx + vec2(73.0, 19.0));
    gl_FragColor = vec4(alive, species, alive, alive * 0.04);
  }
`;

const editFrag = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform vec4 uBrush;
  uniform sampler2D uState;
  uniform float uSpecies;

  void main() {
    vec4 state = texture2D(uState, vUv);
    float d = distance(vUv, uBrush.xy);
    if (d <= uBrush.z) {
      if (uBrush.w > 0.5) {
        float edge = smoothstep(uBrush.z, uBrush.z * 0.55, d);
        state = vec4(edge, uSpecies, max(state.b, edge), edge * 0.04);
      } else {
        state = vec4(0.0, state.g, max(state.b, 0.2), 0.0);
      }
    }
    gl_FragColor = state;
  }
`;

const stepFrag = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uMutation;
  uniform float uRule;
  uniform float uSeed;
  uniform float uTrailDecay;
  uniform sampler2D uState;
  uniform vec2 uTexel;

  float aliveAt(vec2 o) {
    return step(0.5, texture2D(uState, vUv + o * uTexel).r);
  }

  vec4 stateAt(vec2 o) {
    return texture2D(uState, vUv + o * uTexel);
  }

  float hash(vec2 point) {
    return fract(sin(dot(point, vec2(41.13, 289.91)) + uSeed * 11.7) * 45758.5453);
  }

  void main() {
    vec4 c = texture2D(uState, vUv);
    float n00 = aliveAt(vec2(-1.0, -1.0));
    float n10 = aliveAt(vec2(0.0, -1.0));
    float n20 = aliveAt(vec2(1.0, -1.0));
    float n01 = aliveAt(vec2(-1.0, 0.0));
    float n21 = aliveAt(vec2(1.0, 0.0));
    float n02 = aliveAt(vec2(-1.0, 1.0));
    float n12 = aliveAt(vec2(0.0, 1.0));
    float n22 = aliveAt(vec2(1.0, 1.0));
    float nb = n00 + n10 + n20 + n01 + n21 + n02 + n12 + n22;

    float alive = step(0.5, c.r);
    float born = 0.0;
    float survives = 0.0;
    if (uRule < 0.5) {
      born = 1.0 - step(0.1, abs(nb - 3.0));
      survives = max(1.0 - step(0.1, abs(nb - 2.0)), 1.0 - step(0.1, abs(nb - 3.0)));
    } else if (uRule < 1.5) {
      born = max(1.0 - step(0.1, abs(nb - 3.0)), 1.0 - step(0.1, abs(nb - 6.0)));
      survives = max(1.0 - step(0.1, abs(nb - 2.0)), 1.0 - step(0.1, abs(nb - 3.0)));
    } else {
      born = 1.0 - step(0.1, abs(nb - 2.0));
      survives = 0.0;
    }

    float nextAlive = max((1.0 - alive) * born, alive * survives);
    float spSum =
      stateAt(vec2(-1.0, -1.0)).g * n00 + stateAt(vec2(0.0, -1.0)).g * n10 + stateAt(vec2(1.0, -1.0)).g * n20 +
      stateAt(vec2(-1.0, 0.0)).g * n01 + stateAt(vec2(1.0, 0.0)).g * n21 +
      stateAt(vec2(-1.0, 1.0)).g * n02 + stateAt(vec2(0.0, 1.0)).g * n12 + stateAt(vec2(1.0, 1.0)).g * n22;

    float inh = spSum / max(1.0, nb);
    float mRoll = hash(gl_FragCoord.xy + vec2(uSeed, c.a * 97.0));
    float mShift = (hash(gl_FragCoord.yx + vec2(31.0, uSeed)) - 0.5) * 0.42;
    inh = fract(inh + step(mRoll, uMutation) * mShift);

    float nextSp = mix(inh, c.g, alive * nextAlive);
    float trail = max(c.b * uTrailDecay, alive * 0.96);
    float age = nextAlive > 0.5 ? min(1.0, c.a + 0.035) : 0.0;
    gl_FragColor = vec4(nextAlive, nextSp, trail, age);
  }
`;

const cellVert = /* glsl */ `
  attribute vec2 instanceOffset;
  attribute vec2 instanceUv;
  varying float vAge;
  varying float vAlive;
  varying vec3 vNormal;
  varying float vSpecies;
  varying float vTrail;
  uniform float uCellSize;
  uniform float uHeight;
  uniform sampler2D uState;

  void main() {
    vec4 st = texture2D(uState, instanceUv);
    float alive = step(0.5, st.r);
    float visTrail = smoothstep(0.025, 0.72, st.b) * (1.0 - alive);
    float h = alive * uHeight + visTrail * uHeight * 0.16;
    vec3 tr = position;
    tr.xy *= uCellSize * mix(0.72, 0.9, alive);
    tr.z = (position.z + 0.5) * max(0.018, h);
    tr.xy += instanceOffset;
    vAge = st.a;
    vAlive = alive;
    vNormal = normalize(normalMatrix * normal);
    vSpecies = st.g;
    vTrail = visTrail;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(tr, 1.0);
  }
`;

const cellFrag = /* glsl */ `
  precision highp float;
  varying float vAge;
  varying float vAlive;
  varying vec3 vNormal;
  varying float vSpecies;
  varying float vTrail;
  uniform float uPalette;

  vec3 palette(float v) {
    if (uPalette < 0.5) return 0.56 + 0.44 * cos(6.28318 * (v + vec3(0.0, 0.66, 0.34)));
    if (uPalette < 1.5) return mix(vec3(0.05, 0.85, 0.72), vec3(0.22, 0.34, 1.0), smoothstep(0.05, 0.95, v));
    vec3 low = mix(vec3(0.18, 0.92, 0.38), vec3(0.95, 0.78, 0.18), smoothstep(0.0, 0.55, v));
    return mix(low, vec3(0.92, 0.22, 0.62), smoothstep(0.58, 1.0, v));
  }

  void main() {
    if (vAlive < 0.5 && vTrail < 0.025) discard;
    vec3 base = palette(vSpecies);
    vec3 lDir = normalize(vec3(-0.42, 0.58, 0.7));
    float dif = 0.34 + max(0.0, dot(vNormal, lDir)) * 0.76;
    float rim = pow(1.0 - max(0.0, vNormal.z), 2.4);
    float flash = vAlive * (1.0 - smoothstep(0.0, 0.18, vAge));
    vec3 liveCol = base * dif + base * rim * 0.32 + flash * base * 0.42;
    vec3 trailCol = mix(vec3(0.015, 0.035, 0.07), base * 0.32, vTrail);
    gl_FragColor = vec4(mix(trailCol, liveCol, vAlive), 1.0);
  }
`;

export function createGpuLifeEngine(renderer: THREE.WebGLRenderer, initialGridSize = 96) {
  let gridSize = initialGridSize;
  const gpgpuScene = new THREE.Scene();
  const gpgpuCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const makeTarget = (size: number) =>
    new THREE.WebGLRenderTarget(size, size, {
      depthBuffer: false,
      format: THREE.RGBAFormat,
      magFilter: THREE.NearestFilter,
      minFilter: THREE.NearestFilter,
      type: THREE.UnsignedByteType,
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
    });

  let targets: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget] = [makeTarget(gridSize), makeTarget(gridSize)];
  let curTarget: 0 | 1 = 0;
  let generation = 0;
  let seed = 1;
  let pixelBuffer = new Uint8Array(gridSize * gridSize * 4);

  const initMat = new THREE.ShaderMaterial({
    vertexShader: fullscreenVert,
    fragmentShader: initFrag,
    uniforms: {
      uDensity: { value: 0.25 },
      uMode: { value: 1 },
      uSeed: { value: 1 },
    },
  });

  const editMat = new THREE.ShaderMaterial({
    vertexShader: fullscreenVert,
    fragmentShader: editFrag,
    uniforms: {
      uBrush: { value: new THREE.Vector4(0.5, 0.5, 0.03, 1) },
      uSpecies: { value: 0.5 },
      uState: { value: null },
    },
  });

  const stepMat = new THREE.ShaderMaterial({
    vertexShader: fullscreenVert,
    fragmentShader: stepFrag,
    uniforms: {
      uMutation: { value: 0.05 },
      uRule: { value: 0 },
      uSeed: { value: 1 },
      uState: { value: null },
      uTexel: { value: new THREE.Vector2(1 / gridSize, 1 / gridSize) },
      uTrailDecay: { value: 0.92 },
    },
  });

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), initMat);
  gpgpuScene.add(quad);

  const buildLifeGeo = (size: number) => {
    const box = new THREE.BoxGeometry(1, 1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setIndex(box.index?.clone() ?? null);
    Object.entries(box.attributes).forEach(([k, attr]) => geo.setAttribute(k, attr.clone()));
    box.dispose();

    const cellCount = size * size;
    const offsets = new Float32Array(cellCount * 2);
    const uvs = new Float32Array(cellCount * 2);
    let cur = 0;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        offsets[cur * 2] = ((x + 0.5) / size - 0.5) * BOARD_SIZE;
        offsets[cur * 2 + 1] = ((y + 0.5) / size - 0.5) * BOARD_SIZE;
        uvs[cur * 2] = (x + 0.5) / size;
        uvs[cur * 2 + 1] = (y + 0.5) / size;
        cur++;
      }
    }
    geo.setAttribute('instanceOffset', new THREE.InstancedBufferAttribute(offsets, 2));
    geo.setAttribute('instanceUv', new THREE.InstancedBufferAttribute(uvs, 2));
    geo.instanceCount = cellCount;
    return geo;
  };

  const cellMat = new THREE.ShaderMaterial({
    vertexShader: cellVert,
    fragmentShader: cellFrag,
    uniforms: {
      uCellSize: { value: BOARD_SIZE / gridSize },
      uHeight: { value: 0.14 },
      uPalette: { value: 0 },
      uState: { value: targets[0].texture },
    },
  });

  // Y-up 水平摆放在 XZ 平面上，确保所有轨道相机旋转自然不翻滚
  const boardGroup = new THREE.Group();
  boardGroup.rotation.x = -Math.PI / 2;

  const instMesh = new THREE.Mesh(buildLifeGeo(gridSize), cellMat);
  instMesh.frustumCulled = false;

  const baseBoard = new THREE.Mesh(
    new THREE.PlaneGeometry(BOARD_SIZE + 0.18, BOARD_SIZE + 0.18),
    new THREE.MeshBasicMaterial({ color: '#0b1019' }),
  );
  baseBoard.position.z = -0.02;

  const gridFrame = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(BOARD_SIZE + 0.2, BOARD_SIZE + 0.2, 0.04)),
    new THREE.LineBasicMaterial({ color: '#1e3a5f', transparent: true, opacity: 0.55 }),
  );
  gridFrame.position.z = -0.02;

  boardGroup.add(baseBoard, gridFrame, instMesh);

  const renderFbo = (mat: THREE.ShaderMaterial, idx: 0 | 1) => {
    const prev = renderer.getRenderTarget();
    quad.material = mat;
    renderer.setRenderTarget(targets[idx]);
    renderer.render(gpgpuScene, gpgpuCam);
    renderer.setRenderTarget(prev);
  };

  const reset = (mode: LifeResetMode = 'random', density = 0.25) => {
    seed += 1;
    initMat.uniforms.uSeed.value = seed;
    initMat.uniforms.uDensity.value = THREE.MathUtils.clamp(density, 0.05, 0.55);
    initMat.uniforms.uMode.value = mode === 'random' ? 1 : 0;
    renderFbo(initMat, 0);
    renderFbo(initMat, 1);
    curTarget = 0;
    generation = 0;
    cellMat.uniforms.uState.value = targets[0].texture;
  };

  const setGridSize = (nextSize: number, density = 0.25) => {
    const allowed = [64, 96, 128, 160];
    const resolved = allowed.reduce((a, b) => (Math.abs(b - nextSize) < Math.abs(a - nextSize) ? b : a), allowed[1]);
    if (resolved === gridSize) return;
    gridSize = resolved;
    targets.forEach(t => t.dispose());
    targets = [makeTarget(gridSize), makeTarget(gridSize)];
    pixelBuffer = new Uint8Array(gridSize * gridSize * 4);
    stepMat.uniforms.uTexel.value.set(1 / gridSize, 1 / gridSize);
    cellMat.uniforms.uCellSize.value = BOARD_SIZE / gridSize;
    instMesh.geometry.dispose();
    instMesh.geometry = buildLifeGeo(gridSize);
    reset('random', density);
  };

  const paintUv = (uvX: number, uvY: number, brushCells: number, erase: boolean, speciesVal: number) => {
    const nxt: 0 | 1 = curTarget === 0 ? 1 : 0;
    editMat.uniforms.uState.value = targets[curTarget].texture;
    editMat.uniforms.uBrush.value.set(uvX, uvY, Math.max(0.5, brushCells) / gridSize, erase ? 0 : 1);
    editMat.uniforms.uSpecies.value = speciesVal;
    renderFbo(editMat, nxt);
    curTarget = nxt;
    cellMat.uniforms.uState.value = targets[curTarget].texture;
  };

  const step = (rule: LifeRule, mutation: number, trailDecay: number) => {
    const nxt: 0 | 1 = curTarget === 0 ? 1 : 0;
    stepMat.uniforms.uMutation.value = mutation;
    stepMat.uniforms.uRule.value = rule === 'conway' ? 0 : rule === 'highlife' ? 1 : 2;
    stepMat.uniforms.uSeed.value = seed + generation * 0.0013;
    stepMat.uniforms.uTrailDecay.value = trailDecay;
    stepMat.uniforms.uState.value = targets[curTarget].texture;
    renderFbo(stepMat, nxt);
    curTarget = nxt;
    generation++;
    cellMat.uniforms.uState.value = targets[curTarget].texture;
  };

  const updateAppearance = (cellHeight: number, palette: number) => {
    cellMat.uniforms.uHeight.value = cellHeight;
    cellMat.uniforms.uPalette.value = palette;
    cellMat.uniforms.uState.value = targets[curTarget].texture;
  };

  const readStats = (): LifeStats => {
    renderer.readRenderTargetPixels(targets[curTarget], 0, 0, gridSize, gridSize, pixelBuffer);
    let population = 0;
    const bins = [0, 0, 0, 0];
    for (let i = 0; i < pixelBuffer.length; i += 4) {
      if (pixelBuffer[i] < 128) continue;
      population++;
      const sIdx = Math.min(3, Math.floor((pixelBuffer[i + 1] / 256) * 4));
      bins[sIdx]++;
    }
    const floor = Math.max(3, population * 0.025);
    return {
      generation,
      population,
      species: bins.filter(c => c >= floor).length,
    };
  };

  const dispose = () => {
    targets.forEach(t => t.dispose());
    initMat.dispose();
    editMat.dispose();
    stepMat.dispose();
    quad.geometry.dispose();
    instMesh.geometry.dispose();
    cellMat.dispose();
    baseBoard.geometry.dispose();
    (baseBoard.material as THREE.Material).dispose();
    gridFrame.geometry.dispose();
    (gridFrame.material as THREE.Material).dispose();
  };

  reset('random', 0.25);

  return {
    boardSize: BOARD_SIZE,
    boardGroup,
    baseBoard,
    getGridSize: () => gridSize,
    getGeneration: () => generation,
    reset,
    setGridSize,
    paintUv,
    step,
    updateAppearance,
    readStats,
    dispose,
  };
}
