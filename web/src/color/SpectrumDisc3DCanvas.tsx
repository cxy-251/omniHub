import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  buildSpectrumDiscTerrain,
  darkenHex,
  lightenHex,
  type SpectrumColor,
} from './spectrumData';

interface SpectrumDisc3DCanvasProps {
  colors: SpectrumColor[];
  selectedColor: SpectrumColor;
  resetSignal: number;
  onSelect: (id: string) => void;
}

interface DiscPlacement3D {
  color: SpectrumColor;
  x: number;
  y: number;
  z: number;
  scale: number;
  angle: number;
}

function createDiscShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(128, 128, 12, 128, 128, 124);
  grad.addColorStop(0, 'rgba(18, 14, 10, 0.34)');
  grad.addColorStop(0.55, 'rgba(18, 14, 10, 0.14)');
  grad.addColorStop(1, 'rgba(18, 14, 10, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export function SpectrumDisc3DCanvas({
  colors,
  selectedColor,
  resetSignal,
  onSelect,
}: SpectrumDisc3DCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoveredColor, setHoveredColor] = useState<SpectrumColor | null>(null);

  const placements = useMemo<DiscPlacement3D[]>(() => {
    const raw = buildSpectrumDiscTerrain(colors);
    // 按环序加大椭圆半径与间距，保证任意相邻两枚圆盘中心距大于直径 (2 * 0.66 = 1.32)
    return raw.map(p => {
      const ringRadius = 3.6 + p.ringIndex * 2.15;
      return {
        color: p.color,
        x: Math.cos(p.angle) * ringRadius * 1.15,
        y: p.baseY * 0.55 - 0.1,
        z: Math.sin(p.angle) * ringRadius * 0.88 - 4.8,
        scale: 0.66,
        angle: p.angle,
      };
    });
  }, [colors]);

  const placementsRef = useRef(placements);
  placementsRef.current = placements;
  const selectedIdRef = useRef(selectedColor.id);
  selectedIdRef.current = selectedColor.id;
  const selectedHexRef = useRef(selectedColor.hex);
  selectedHexRef.current = selectedColor.hex;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const sceneRefs = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    fog: THREE.Fog;
    keyLight: THREE.DirectionalLight;
    spotLight: THREE.SpotLight;
    rimLight: THREE.PointLight;
    instanced: THREE.InstancedMesh;
    ringInner: THREE.Mesh;
    ringOuter: THREE.Mesh;
    ringInnerMat: THREE.MeshBasicMaterial;
    ringOuterMat: THREE.MeshBasicMaterial;
    dropGroup: THREE.Group;
    dropSphere: THREE.Mesh;
    dropSphereMat: THREE.MeshStandardMaterial;
    dropRipple: THREE.Mesh;
    dropRippleMat: THREE.MeshBasicMaterial;
    dropProgress: number;
    dropActive: boolean;
    dropScale: number;
    hoveredIndex: number;
    pointerX: number;
    pointerY: number;
    applyInstances: () => void;
    triggerDropForId: (id: string) => void;
  } | null>(null);

  // 初始化 Three.js WebGL 场景与圆盘拓扑
  useEffect(() => {
    const container = mountRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;

    const scene = new THREE.Scene();
    const fogColor = lightenHex(selectedHexRef.current, 0.42);
    const fog = new THREE.Fog(fogColor, 22, 64);
    scene.fog = fog;

    const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 140);
    camera.position.set(0, 9.2, 22.5);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = true;
    controls.enableZoom = true;
    controls.minDistance = 8;
    controls.maxDistance = 44;
    controls.minPolarAngle = 0.65;
    controls.maxPolarAngle = 1.48;
    controls.target.set(0, -0.8, -4.8);
    controls.update();

    const ambient = new THREE.AmbientLight(0xffffff, 1.15);
    const keyLight = new THREE.DirectionalLight(lightenHex(selectedHexRef.current, 0.65), 1.9);
    keyLight.position.set(-7, 12, 7);
    const spotLight = new THREE.SpotLight(lightenHex(selectedHexRef.current, 0.2), 38, 68, 0.58, 0.88, 1.2);
    spotLight.position.set(0, 16, 8);
    const rimLight = new THREE.PointLight(darkenHex(selectedHexRef.current, 0.2), 6.5, 52);
    rimLight.position.set(8, 4, -16);
    scene.add(ambient, keyLight, spotLight, spotLight.target, rimLight);
    spotLight.target.position.set(0, -1, -4.8);

    const shadowTex = createDiscShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(48, 40);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    });
    const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.set(0, -1.65, -4.8);
    scene.add(contactShadow);

    // 鼠标视差组与圆盘地形
    const rigGroup = new THREE.Group();
    const terrainGroup = new THREE.Group();
    terrainGroup.position.set(0, -1.25, 0);
    rigGroup.add(terrainGroup);
    scene.add(rigGroup);

    const count = Math.max(1, placementsRef.current.length);
    const discGeo = new THREE.CylinderGeometry(1, 1, 0.34, 64);
    const discMat = new THREE.MeshStandardMaterial({
      roughness: 0.56,
      metalness: 0.04,
    });
    const instanced = new THREE.InstancedMesh(discGeo, discMat, count);
    terrainGroup.add(instanced);

    // 选中双环光圈
    const ringInnerGeo = new THREE.RingGeometry(0.82, 1.04, 72);
    const ringOuterGeo = new THREE.RingGeometry(0.98, 1.03, 72);
    const ringInnerMat = new THREE.MeshBasicMaterial({
      color: lightenHex(selectedHexRef.current, 0.24),
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
    });
    const ringOuterMat = new THREE.MeshBasicMaterial({
      color: '#fff7e6',
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
    });
    const ringInner = new THREE.Mesh(ringInnerGeo, ringInnerMat);
    ringInner.rotation.x = -Math.PI / 2;
    const ringOuter = new THREE.Mesh(ringOuterGeo, ringOuterMat);
    ringOuter.rotation.x = -Math.PI / 2;
    terrainGroup.add(ringInner, ringOuter);

    // 凝露水滴与扩散波纹
    const dropGroup = new THREE.Group();
    dropGroup.visible = false;
    const dropSphereGeo = new THREE.SphereGeometry(1, 24, 16);
    const dropSphereMat = new THREE.MeshStandardMaterial({
      color: lightenHex(selectedHexRef.current, 0.5),
      emissive: lightenHex(selectedHexRef.current, 0.22),
      emissiveIntensity: 0.32,
      roughness: 0.22,
      transparent: true,
      opacity: 0.8,
    });
    const dropSphere = new THREE.Mesh(dropSphereGeo, dropSphereMat);
    const dropRippleGeo = new THREE.RingGeometry(0.62, 0.74, 72);
    const dropRippleMat = new THREE.MeshBasicMaterial({
      color: lightenHex(selectedHexRef.current, 0.28),
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });
    const dropRipple = new THREE.Mesh(dropRippleGeo, dropRippleMat);
    dropRipple.rotation.x = -Math.PI / 2;
    dropGroup.add(dropSphere, dropRipple);
    terrainGroup.add(dropGroup);

    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();
    const liftCurrent = new Float32Array(count);

    const refObj = {
      scene,
      camera,
      controls,
      fog,
      keyLight,
      spotLight,
      rimLight,
      instanced,
      ringInner,
      ringOuter,
      ringInnerMat,
      ringOuterMat,
      dropGroup,
      dropSphere,
      dropSphereMat,
      dropRipple,
      dropRippleMat,
      dropProgress: 0,
      dropActive: false,
      dropScale: 0.85,
      hoveredIndex: -1,
      pointerX: 0,
      pointerY: 0,
      applyInstances: () => {
        const list = placementsRef.current;
        const selId = selectedIdRef.current;
        list.forEach((p, i) => {
          const isSel = p.color.id === selId;
          const isHov = i === refObj.hoveredIndex;
          const lift = liftCurrent[i];
          const tiltX = isHov && !isSel ? -0.32 : 0;
          const tiltZ = isHov && !isSel ? 0.24 : 0;

          dummy.position.set(p.x, p.y + lift, p.z);
          dummy.rotation.set(tiltX, p.angle * 0.08, tiltZ, 'YXZ');
          dummy.scale.set(p.scale, 1, p.scale);
          dummy.updateMatrix();
          instanced.setMatrixAt(i, dummy.matrix);

          tmpColor.set(isSel ? lightenHex(p.color.hex, 0.08) : isHov ? lightenHex(p.color.hex, 0.16) : p.color.hex);
          instanced.setColorAt(i, tmpColor);

          if (isSel) {
            ringInner.position.set(p.x, p.y + lift + 0.21, p.z);
            ringOuter.position.set(p.x, p.y + lift + 0.215, p.z);
            ringInner.scale.setScalar(p.scale * 1.44);
            ringOuter.scale.setScalar(p.scale * 1.76);
            ringInnerMat.color.set(lightenHex(p.color.hex, 0.24));
          }
        });
        instanced.instanceMatrix.needsUpdate = true;
        if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
      },
      triggerDropForId: (id: string) => {
        const p = placementsRef.current.find(item => item.color.id === id);
        if (!p) return;
        refObj.dropActive = true;
        refObj.dropProgress = 0;
        refObj.dropScale = p.scale;
        dropGroup.visible = true;
        dropGroup.position.set(p.x, p.y + 0.18, p.z);
        dropSphereMat.color.set(lightenHex(p.color.hex, 0.52));
        dropSphereMat.emissive.set(lightenHex(p.color.hex, 0.22));
        dropRippleMat.color.set(lightenHex(p.color.hex, 0.28));
      },
    };
    sceneRefs.current = refObj;
    refObj.applyInstances();

    // 射线交互状态
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    let dragged = false;

    const updatePointerHit = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return -1;
      const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
      refObj.pointerX = nx;
      refObj.pointerY = ny;
      pointerNdc.set(nx, ny);
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObject(instanced, false);
      return hits.length > 0 && typeof hits[0].instanceId === 'number' ? hits[0].instanceId : -1;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) dragged = true;
      const idx = updatePointerHit(e.clientX, e.clientY);
      if (idx !== refObj.hoveredIndex) {
        refObj.hoveredIndex = idx;
        renderer.domElement.style.cursor = idx >= 0 ? 'pointer' : 'grab';
        setHoveredColor(idx >= 0 ? placementsRef.current[idx]?.color ?? null : null);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
      dragged = false;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (dragged) return;
      const idx = updatePointerHit(e.clientX, e.clientY);
      if (idx >= 0) {
        const picked = placementsRef.current[idx]?.color;
        if (picked) {
          onSelectRef.current(picked.id);
        }
      }
    };

    const onPointerLeave = () => {
      refObj.hoveredIndex = -1;
      setHoveredColor(null);
      renderer.domElement.style.cursor = 'grab';
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);

    let lastW = 0;
    let lastH = 0;
    let lastDpr = 0;
    let raf = 0;
    let lastNow = performance.now();

    const animate = (now: number) => {
      raf = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastNow) * 0.001);
      lastNow = now;

      const dpr = Math.min(window.devicePixelRatio || 1, 1.8);
      const rect = container.getBoundingClientRect();
      const w = Math.max(320, Math.floor(rect.width));
      const h = Math.max(360, Math.floor(rect.height));
      if (w !== lastW || h !== lastH || dpr !== lastDpr) {
        lastW = w;
        lastH = h;
        lastDpr = dpr;
        renderer.setPixelRatio(dpr);
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      }

      // 鼠标轻柔视差摆动
      const ease = 1 - Math.exp(-dt * 4.6);
      rigGroup.rotation.y += (refObj.pointerX * 0.16 - rigGroup.rotation.y) * ease;
      rigGroup.rotation.x += (refObj.pointerY * 0.05 - rigGroup.rotation.x) * ease;
      rigGroup.position.x += (refObj.pointerX * 0.72 - rigGroup.position.x) * ease;

      // 圆盘选中/悬停顺滑升降
      const list = placementsRef.current;
      const selId = selectedIdRef.current;
      for (let i = 0; i < list.length; i++) {
        const targetLift = list[i].color.id === selId ? 0.12 : i === refObj.hoveredIndex ? 0.06 : 0;
        liftCurrent[i] += (targetLift - liftCurrent[i]) * Math.min(1, dt * 10);
      }
      refObj.applyInstances();

      // 凝露水滴下落与涟漪波纹动画
      if (refObj.dropActive) {
        refObj.dropProgress = Math.min(1, refObj.dropProgress + dt / 0.95);
        const prog = refObj.dropProgress;
        const dropFrac = Math.min(1, prog / 0.58);
        const fade = Math.max(0, 1 - prog);
        dropSphere.position.y = 1.68 - dropFrac * 1.48;
        dropSphere.scale.setScalar(0.22 + fade * 0.28);
        dropSphereMat.opacity = Math.max(0, 0.78 - prog * 0.85);
        const rippleScale = refObj.dropScale * (0.85 + prog * 2.5);
        dropRipple.scale.setScalar(rippleScale);
        dropRippleMat.opacity = Math.max(0, 0.62 * fade);
        if (prog >= 1) {
          refObj.dropActive = false;
          dropGroup.visible = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };

    raf = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(raf);
      sceneRefs.current = null;
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      controls.dispose();
      discGeo.dispose();
      discMat.dispose();
      ringInnerGeo.dispose();
      ringOuterGeo.dispose();
      ringInnerMat.dispose();
      ringOuterMat.dispose();
      dropSphereGeo.dispose();
      dropSphereMat.dispose();
      dropRippleGeo.dispose();
      dropRippleMat.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      renderer.dispose();
    };
  }, [placements]);

  // 选中色变化时同步灯光、雾效并触发凝露水滴特效
  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs) return;
    refs.fog.color.set(lightenHex(selectedColor.hex, 0.42));
    refs.keyLight.color.set(lightenHex(selectedColor.hex, 0.65));
    refs.spotLight.color.set(lightenHex(selectedColor.hex, 0.2));
    refs.rimLight.color.set(darkenHex(selectedColor.hex, 0.2));
    refs.triggerDropForId(selectedColor.id);
  }, [selectedColor.id, selectedColor.hex]);

  // 复位视角
  useEffect(() => {
    if (resetSignal === 0) return;
    const refs = sceneRefs.current;
    if (!refs) return;
    refs.camera.position.set(0, 9.2, 22.5);
    refs.controls.target.set(0, -0.8, -4.8);
    refs.controls.update();
  }, [resetSignal]);

  return (
    <div
      ref={mountRef}
      style={{
        position: 'relative',
        flex: 1,
        height: '100%',
        minHeight: 460,
        borderRadius: 12,
        overflow: 'hidden',
        border: '1px solid rgba(20, 16, 12, 0.14)',
        background: 'rgba(255, 252, 244, 0.20)',
        backdropFilter: 'blur(4px)',
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          display: 'block',
          width: '100%',
          height: '100%',
          minHeight: 0,
          cursor: hoveredColor ? 'pointer' : 'grab',
        }}
      />

      {hoveredColor && (
        <div
          style={{
            position: 'absolute',
            left: 16,
            bottom: 16,
            padding: '8px 12px',
            borderRadius: 10,
            background: 'rgba(255, 251, 242, 0.88)',
            border: '1px solid rgba(20, 16, 12, 0.16)',
            boxShadow: '0 10px 30px rgba(0, 0, 0, 0.14)',
            backdropFilter: 'blur(12px)',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            pointerEvents: 'none',
          }}
        >
          <span
            style={{
              width: 14,
              height: 14,
              borderRadius: '50%',
              background: hoveredColor.hex,
              border: '1px solid rgba(0,0,0,0.2)',
            }}
          />
          <span style={{ fontSize: 13, fontWeight: 900, color: '#14110D' }}>
            {hoveredColor.name}
          </span>
          <span style={{ fontSize: 11, fontWeight: 700, color: 'rgba(20,16,12,0.62)' }}>
            {hoveredColor.pinyin} · {hoveredColor.hex}
          </span>
        </div>
      )}

      <div
        style={{
          position: 'absolute',
          right: 16,
          bottom: 16,
          padding: '6px 12px',
          borderRadius: 999,
          background: 'rgba(255, 251, 242, 0.72)',
          border: '1px solid rgba(20, 16, 12, 0.12)',
          fontSize: 11,
          fontWeight: 800,
          color: 'rgba(20, 16, 12, 0.72)',
          pointerEvents: 'none',
        }}
      >
        拖拽旋转 3D 地形 · 滚轮缩放 · 点击圆盘凝露定格
      </div>
    </div>
  );
}
