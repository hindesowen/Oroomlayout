import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { AtmosphereSettings, RoomState, ScanReference } from '../types/room';
import { extractRoomPolygons, pointInPolygon, polygonAreaSqFt } from '../engine/geometry';
import { AnalysisResult } from '../engine/analyzer';
import {
  buildFurnitureMesh,
  buildWallMeshes,
  disposeObject3D,
  getCustomTexture,
  getSharedTextures,
  S,
  WallMeshBundle,
} from '../engine/furniture3D';
import { Compass, Eye, Box, Layers, Moon, Sun, Sparkles } from 'lucide-react';

interface Viewport3DProps {
  room: RoomState;
  analysis: AnalysisResult;
  atmosphere: AtmosphereSettings;
  onChangeAtmosphere?: (patch: Partial<AtmosphereSettings>) => void;
  selectedId: string | null;
  selectedKind: 'furniture' | 'wall' | 'opening' | null;
  safeInsets?: { left: number; right: number; top: number; bottom: number };
  onSelect: (id: string | null, kind: 'furniture' | 'wall' | 'opening' | null) => void;
  scanRef?: ScanReference | null;
  focusGroupKey?: string | null;
}

const SCAN_UNIT_TO_THREE: Record<ScanReference['unit'], number> = {
  m: 39.3701 * S,
  ft: 1,
  cm: 0.393701 * S,
  in: S,
};

export const Viewport3D: React.FC<Viewport3DProps> = ({
  room,
  analysis,
  atmosphere,
  onChangeAtmosphere,
  selectedId,
  selectedKind,
  safeInsets = { left: 16, right: 16, top: 64, bottom: 16 },
  onSelect,
  scanRef = null,
  focusGroupKey = null,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const worldGroupRef = useRef<THREE.Group | null>(null);
  const structureGroupRef = useRef<THREE.Group | null>(null);
  const furnitureGroupRef = useRef<THREE.Group | null>(null);
  const scanGroupRef = useRef<THREE.Group | null>(null);
  const scanRootRef = useRef<THREE.Object3D | null>(null);
  const sunRef = useRef<THREE.DirectionalLight | null>(null);
  const hemiRef = useRef<THREE.HemisphereLight | null>(null);
  const fillLightRef = useRef<THREE.DirectionalLight | null>(null);
  const warmBounceRef = useRef<THREE.PointLight | null>(null);
  const wallBundlesRef = useRef<WallMeshBundle[]>([]);
  const ceilingGroupRef = useRef<THREE.Group | null>(null);
  const structureCeilingGroupRef = useRef<THREE.Group | null>(null);
  const padCeilingGroupRef = useRef<THREE.Group | null>(null);
  const furnitureCacheRef = useRef<Map<string, { sig: string; mesh: THREE.Group }>>(new Map());
  const padCeilingSigRef = useRef<string>('');
  const [cutawayWalls, setCutawayWalls] = useState(true);
  const cutawayRef = useRef(true);
  const [eyeMode, setEyeMode] = useState(false);
  const eyeModeRef = useRef(false);
  const [walkFov, setWalkFov] = useState(72);
  const walkFovRef = useRef(72);
  const keysRef = useRef<Set<string>>(new Set());
  const fpsRef = useRef({ yaw: 0, pitch: -0.04, dragging: false, lastX: 0, lastY: 0 });
  const [texVersion, setTexVersion] = useState(0);

  useEffect(() => {
    cutawayRef.current = cutawayWalls;
  }, [cutawayWalls]);

  useEffect(() => {
    walkFovRef.current = walkFov;
    const cam = cameraRef.current;
    if (cam && eyeModeRef.current) {
      cam.fov = walkFov;
      cam.updateProjectionMatrix();
    }
  }, [walkFov]);

  useEffect(() => {
    eyeModeRef.current = eyeMode;
    const ctrl = controlsRef.current;
    const cam = cameraRef.current;
    const cg = ceilingGroupRef.current;
    if (ctrl) {
      ctrl.enabled = !eyeMode;
    }
    if (cg) {
      cg.visible = eyeMode;
    }
    if (cam) {
      cam.fov = eyeMode ? walkFovRef.current : 44;
      cam.updateProjectionMatrix();
    }
  }, [eyeMode]);

  const safeInsetsRef = useRef(safeInsets);
  useEffect(() => {
    safeInsetsRef.current = safeInsets;
    const cam = cameraRef.current;
    const el = mountRef.current;
    if (cam && el && el.clientWidth > 0 && el.clientHeight > 0) {
      const w = el.clientWidth;
      const h = el.clientHeight;
      cam.setViewOffset(
        w,
        h,
        (safeInsets.right - safeInsets.left) * 0.5,
        (safeInsets.bottom - safeInsets.top) * 0.35,
        w,
        h
      );
      cam.updateProjectionMatrix();
    }
  }, [safeInsets]);

  const textures = useMemo(() => getSharedTextures(), []);

  const roomMetrics = useMemo(() => {
    const xs: number[] = [];
    const ys: number[] = [];
    for (const w of room.walls) {
      xs.push(w.x1, w.x2);
      ys.push(w.y1, w.y2);
    }
    for (const f of room.furniture) {
      xs.push(f.x);
      ys.push(f.y);
    }
    if (xs.length === 0) return { x: 5, z: 7, radius: 9 };
    const minX = Math.min(...xs) * S;
    const maxX = Math.max(...xs) * S;
    const minZ = Math.min(...ys) * S;
    const maxZ = Math.max(...ys) * S;
    const span = Math.max(8, maxX - minX, maxZ - minZ);
    return {
      x: (minX + maxX) / 2,
      z: (minZ + maxZ) / 2,
      spanX: Math.max(8, maxX - minX),
      spanZ: Math.max(8, maxZ - minZ),
      radius: span * 0.72,
    };
  }, [room.walls, room.furniture]);

  const roomCenterRef = useRef(roomMetrics);
  useEffect(() => {
    roomCenterRef.current = roomMetrics;
  }, [roomMetrics]);

  // Setup Three.js scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#141922');
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      44,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      200
    );
    const r0 = roomMetrics.radius;
    camera.position.set(roomMetrics.x + r0 * 1.5, r0 * 1.48, roomMetrics.z + r0 * 1.6);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = atmosphere.exposure;
    rendererRef.current = renderer;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.minDistance = 4;
    controls.maxDistance = 65;
    controls.target.set(roomMetrics.x, 1.5, roomMetrics.z);
    controls.update();
    controlsRef.current = controls;

    const hemi = new THREE.HemisphereLight('#f1f5f9', '#3f3830', atmosphere.ambient);
    scene.add(hemi);
    hemiRef.current = hemi;

    const sun = new THREE.DirectionalLight('#fff5e6', 1.55);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.025;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 70;
    const d = 22;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    scene.add(sun);
    scene.add(sun.target);
    sunRef.current = sun;

    const fillLight = new THREE.DirectionalLight('#bae6fd', 0.42);
    fillLight.position.set(roomMetrics.x - 11, 10, roomMetrics.z - 9);
    scene.add(fillLight);
    fillLightRef.current = fillLight;

    const warmBounce = new THREE.PointLight('#fde68a', 0.35, 36);
    warmBounce.position.set(roomMetrics.x, 7.5, roomMetrics.z);
    scene.add(warmBounce);
    warmBounceRef.current = warmBounce;

    const grid = new THREE.GridHelper(64, 64, 0x2a3444, 0x1b222e);
    grid.position.set(roomMetrics.x, -0.02, roomMetrics.z);
    scene.add(grid);

    const worldGroup = new THREE.Group();
    scene.add(worldGroup);
    worldGroupRef.current = worldGroup;

    const structureGroup = new THREE.Group();
    worldGroup.add(structureGroup);
    structureGroupRef.current = structureGroup;

    const furnitureGroup = new THREE.Group();
    worldGroup.add(furnitureGroup);
    furnitureGroupRef.current = furnitureGroup;

    const ceilingGroup = new THREE.Group();
    ceilingGroup.visible = eyeModeRef.current;
    scene.add(ceilingGroup);
    ceilingGroupRef.current = ceilingGroup;

    const structureCeilingGroup = new THREE.Group();
    ceilingGroup.add(structureCeilingGroup);
    structureCeilingGroupRef.current = structureCeilingGroup;

    const padCeilingGroup = new THREE.Group();
    ceilingGroup.add(padCeilingGroup);
    padCeilingGroupRef.current = padCeilingGroup;

    const scanGroup = new THREE.Group();
    scene.add(scanGroup);
    scanGroupRef.current = scanGroup;

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPos = { x: 0, y: 0 };

    const onPointerDown = (e: PointerEvent) => {
      downPos = { x: e.clientX, y: e.clientY };
      if (eyeModeRef.current && e.button === 0) {
        fpsRef.current.dragging = true;
        fpsRef.current.lastX = e.clientX;
        fpsRef.current.lastY = e.clientY;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!eyeModeRef.current || !fpsRef.current.dragging) return;
      const dx = e.clientX - fpsRef.current.lastX;
      const dy = e.clientY - fpsRef.current.lastY;
      fpsRef.current.lastX = e.clientX;
      fpsRef.current.lastY = e.clientY;
      fpsRef.current.yaw -= dx * 0.0055;
      fpsRef.current.pitch = Math.max(
        -1.35,
        Math.min(1.35, fpsRef.current.pitch - dy * 0.005)
      );
    };

    const onPointerUp = (e: PointerEvent) => {
      fpsRef.current.dragging = false;
      if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 5) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(worldGroup.children, true);
      const hitWithData = hits.find((h) => h.object.userData?.id);
      if (hitWithData) {
        onSelect(hitWithData.object.userData.id, hitWithData.object.userData.kind);
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (!eyeModeRef.current) return;
      e.preventDefault();
      const yaw = fpsRef.current.yaw;
      const step = (-e.deltaY / 100) * 0.65;
      camera.position.x += -Math.sin(yaw) * step;
      camera.position.z += -Math.cos(yaw) * step;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      keysRef.current.add(e.key.toLowerCase());
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(1, entry.contentRect.width);
        const h = Math.max(1, entry.contentRect.height);
        camera.aspect = w / h;
        const si = safeInsetsRef.current;
        camera.setViewOffset(w, h, (si.right - si.left) * 0.5, (si.bottom - si.top) * 0.35, w, h);
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    ro.observe(container);

    let rafId = 0;
    let lastTime = performance.now();
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (eyeModeRef.current) {
        const ks = keysRef.current;
        const turnSpeed = 1.65;
        if (ks.has('q')) fpsRef.current.yaw += turnSpeed * dt;
        if (ks.has('e')) fpsRef.current.yaw -= turnSpeed * dt;

        const { yaw, pitch } = fpsRef.current;
        camera.rotation.order = 'YXZ';
        camera.rotation.set(pitch, yaw, 0);

        let fwd = 0;
        let strafe = 0;
        if (ks.has('w') || ks.has('arrowup')) fwd += 1;
        if (ks.has('s') || ks.has('arrowdown')) fwd -= 1;
        if (ks.has('d') || ks.has('arrowright')) strafe += 1;
        if (ks.has('a') || ks.has('arrowleft')) strafe -= 1;

        if (fwd !== 0 || strafe !== 0) {
          const mag = Math.hypot(fwd, strafe);
          const nf = fwd / mag;
          const ns = strafe / mag;
          const speed = (ks.has('shift') ? 13.5 : 7.0) * dt;
          const fx = -Math.sin(yaw);
          const fz = -Math.cos(yaw);
          const rx = Math.cos(yaw);
          const rz = -Math.sin(yaw);
          camera.position.x += (fx * nf + rx * ns) * speed;
          camera.position.z += (fz * nf + rz * ns) * speed;
        }
        camera.position.y = 64 * S;
      } else {
        controls.update();
      }

      const rc = roomCenterRef.current;
      const camDx = camera.position.x - rc.x;
      const camDz = camera.position.z - rc.z;
      const camHoriz = Math.hypot(camDx, camDz);
      const isTopDown = !eyeModeRef.current && camera.position.y > camHoriz * 2.4;

      // Clean cutaway toggle: in Eye Walk Mode always show full-height walls & ceiling
      for (const wb of wallBundlesRef.current) {
        let showCut = false;
        if (!eyeModeRef.current && cutawayRef.current && !isTopDown && camHoriz > 1) {
          const wallDx = wb.midX - rc.x;
          const wallDz = wb.midZ - rc.z;
          const dot =
            (wallDx * camDx + wallDz * camDz) / (Math.hypot(wallDx, wallDz) * camHoriz + 1e-5);
          if (dot > 0.15) {
            showCut = true;
          }
        }
        wb.fullGroup.visible = !showCut;
        wb.cutawayGroup.visible = showCut;
      }

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      disposeObject3D(worldGroup);
      disposeObject3D(ceilingGroup);
      disposeObject3D(scanGroup);
      furnitureCacheRef.current.clear();
      padCeilingSigRef.current = '';
      controls.dispose();
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Update lighting dynamically for Even vs Realistic + Day vs Night
  useEffect(() => {
    const sun = sunRef.current;
    const hemi = hemiRef.current;
    const fill = fillLightRef.current;
    const bounce = warmBounceRef.current;
    const renderer = rendererRef.current;
    const scene = sceneRef.current;

    const isRealistic = atmosphere.lightingMode === 'realistic';
    const isNight = isRealistic && atmosphere.timeOfDay === 'night';

    if (scene) {
      scene.background = new THREE.Color(isNight ? '#070a10' : '#141922');
    }
    if (renderer) {
      renderer.toneMappingExposure = isNight ? atmosphere.exposure * 1.1 : atmosphere.exposure;
    }

    if (hemi) {
      hemi.intensity = isNight
        ? Math.min(0.16, atmosphere.ambient * 0.14)
        : isRealistic
        ? atmosphere.ambient * 0.42
        : atmosphere.ambient;
    }
    if (fill) {
      fill.intensity = isNight ? 0.04 : isRealistic ? 0.12 : 0.42;
    }
    if (bounce) {
      bounce.intensity = isNight ? 0.0 : isRealistic ? 0.08 : 0.35;
    }

    if (sun) {
      const az = (atmosphere.sunAzimuth * Math.PI) / 180;
      const el = (atmosphere.sunElevation * Math.PI) / 180;
      const dist = 24;
      sun.position.set(
        roomMetrics.x + Math.cos(az) * Math.cos(el) * dist,
        Math.sin(el) * dist,
        roomMetrics.z + Math.sin(az) * Math.cos(el) * dist
      );
      sun.target.position.set(roomMetrics.x, 0, roomMetrics.z);
      sun.target.updateMatrixWorld();

      if (isNight) {
        sun.color.set('#6488d8');
        sun.intensity = 0.48;
      } else {
        sun.intensity = isRealistic ? 2.5 : 1.55;
        if (atmosphere.warmth >= 0) {
          sun.color.setRGB(1, 0.96 - atmosphere.warmth * 0.08, 0.9 - atmosphere.warmth * 0.18);
        } else {
          sun.color.setRGB(0.9 + atmosphere.warmth * 0.12, 0.96, 1);
        }
      }
    }
  }, [atmosphere, roomMetrics]);

  const lastFocusRef = useRef('');
  useEffect(() => {
    const key = `${room.name}::${focusGroupKey || 'all'}`;
    if (lastFocusRef.current !== key && controlsRef.current && cameraRef.current) {
      lastFocusRef.current = key;
      const r = roomMetrics.radius;
      if (eyeModeRef.current) {
        cameraRef.current.position.set(roomMetrics.x, 64 * S, roomMetrics.z);
      } else {
        controlsRef.current.target.set(roomMetrics.x, 1.5, roomMetrics.z);
        cameraRef.current.position.set(roomMetrics.x + r * 1.5, r * 1.48, roomMetrics.z + r * 1.6);
        controlsRef.current.update();
      }
    }
  }, [room.name, focusGroupKey, roomMetrics]);

  const isRealistic = atmosphere.lightingMode === 'realistic';
  const isNight = isRealistic && atmosphere.timeOfDay === 'night';

  const selectedWallId = selectedKind === 'wall' ? selectedId : null;
  const hasAnySceneContent = room.walls.length > 0 || room.furniture.length > 0;
  const maxWallHeight = useMemo(
    () => (room.walls.length > 0 ? Math.max(...room.walls.map((w) => w.height)) * S : 96 * S),
    [room.walls]
  );

  // Sync walls, floors, openings, and ceilings ONLY when structure/style changes (never on furniture drags)
  useEffect(() => {
    const structureGroup = structureGroupRef.current;
    const structureCeilingGroup = structureCeilingGroupRef.current;
    if (!structureGroup) return;

    disposeObject3D(structureGroup);
    structureGroup.clear();
    if (structureCeilingGroup) {
      disposeObject3D(structureCeilingGroup);
      structureCeilingGroup.clear();
    }
    wallBundlesRef.current = [];

    const onTexReady = () => setTexVersion((v) => v + 1);
    const customFloorTex = getCustomTexture(room.floorImage, onTexReady);

    const floorMat = new THREE.MeshStandardMaterial({
      color: customFloorTex ? '#ffffff' : room.floorColor || '#ffffff',
      map: customFloorTex || textures.floorMap,
      bumpMap: customFloorTex ? undefined : textures.floorBump,
      bumpScale: 0.018,
      roughness: 0.62,
      metalness: 0.06,
      side: THREE.DoubleSide,
    });
    const wallMat = new THREE.MeshStandardMaterial({
      map: textures.plaster,
      roughness: 0.86,
    });
    const baseboardMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45 });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.48 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#bae6fd',
      transparent: true,
      opacity: 0.34,
      roughness: 0.08,
      metalness: 0.25,
    });
    const doorWoodMat = new THREE.MeshStandardMaterial({
      color: '#b08660',
      map: textures.wood,
      roughness: 0.6,
    });
    // Invisible material that STILL writes depth into the sun shadow map so roof/cut-walls block overhead light!
    const shadowOnlyMat = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const eyeCeilingMat = new THREE.MeshStandardMaterial({
      color: '#f1f5f9',
      map: textures.plaster,
      roughness: 0.9,
      side: THREE.DoubleSide,
    });

    const polys = extractRoomPolygons(room.walls);

    if (polys.length > 0) {
      for (const poly of polys) {
        const shape = new THREE.Shape();
        poly.forEach((p, idx) => {
          if (idx === 0) shape.moveTo(p.x * S, -p.y * S);
          else shape.lineTo(p.x * S, -p.y * S);
        });
        shape.closePath();
        const geo = new THREE.ShapeGeometry(shape);
        geo.rotateX(-Math.PI / 2);
        geo.computeVertexNormals();
        const floorMesh = new THREE.Mesh(geo, floorMat);
        floorMesh.receiveShadow = true;
        floorMesh.position.y = 0.005;
        structureGroup.add(floorMesh);

        // Visible plaster ceiling (appears automatically in Eye Walk mode!)
        if (structureCeilingGroup) {
          const eyeCeilGeo = geo.clone();
          const eyeCeilMesh = new THREE.Mesh(eyeCeilGeo, eyeCeilingMat);
          eyeCeilMesh.receiveShadow = true;
          eyeCeilMesh.castShadow = isRealistic;
          eyeCeilMesh.position.y = maxWallHeight;
          structureCeilingGroup.add(eyeCeilMesh);
        }

        // Invisible ceiling for Realistic lighting when not in Eye mode: light enters ONLY through windows
        if (isRealistic && !eyeMode) {
          const ceilGeo = geo.clone();
          const ceilMesh = new THREE.Mesh(ceilGeo, shadowOnlyMat);
          ceilMesh.castShadow = true;
          ceilMesh.position.y = maxWallHeight;
          structureGroup.add(ceilMesh);
        }
      }
    } else if (hasAnySceneContent) {
      const rc = roomCenterRef.current;
      const padW = Math.max(18, (rc as { spanX?: number }).spanX || 18);
      const padD = Math.max(18, (rc as { spanZ?: number }).spanZ || 18);
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(padW, padD), floorMat);
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(rc.x, 0, rc.z);
      pad.receiveShadow = true;
      structureGroup.add(pad);
      if (structureCeilingGroup) {
        const ceilPad = new THREE.Mesh(new THREE.PlaneGeometry(padW, padD), eyeCeilingMat);
        ceilPad.rotation.x = -Math.PI / 2;
        ceilPad.position.set(rc.x, maxWallHeight, rc.z);
        structureCeilingGroup.add(ceilPad);
      }
    }

    for (const wall of room.walls) {
      const wallOps = room.openings.filter((o) => o.wallId === wall.id);
      const isSel = selectedWallId === wall.id;
      const bundle = buildWallMeshes(
        wall,
        wallOps,
        wallMat,
        baseboardMat,
        trimMat,
        glassMat,
        doorWoodMat,
        shadowOnlyMat,
        isSel,
        onTexReady
      );
      bundle.shadowGroup.visible = isRealistic;
      structureGroup.add(bundle.root);
      wallBundlesRef.current.push(bundle);
    }
  }, [
    room.walls,
    room.openings,
    room.floorColor,
    room.floorImage,
    selectedWallId,
    hasAnySceneContent,
    maxWallHeight,
    textures,
    texVersion,
    isRealistic,
    eyeMode,
  ]);

  // Incrementally sync furniture meshes: reuse geometries/materials on drags & rotations, dispose removed items, and cap night PointLights
  useEffect(() => {
    const furnitureGroup = furnitureGroupRef.current;
    const padCeilingGroup = padCeilingGroupRef.current;
    if (!furnitureGroup) return;

    const onTexReady = () => setTexVersion((v) => v + 1);
    const cache = furnitureCacheRef.current;
    const seenIds = new Set<string>();
    const padItems: typeof room.furniture = [];

    for (const item of room.furniture) {
      seenIds.add(item.id);
      if (item.type === 'floor_pad') padItems.push(item);

      const isSel = selectedKind === 'furniture' && selectedId === item.id;
      const hasErr = analysis.errorItemIds.has(item.id);
      const hasWarn = !hasErr && analysis.warningItemIds.has(item.id);
      const sig = [
        item.type,
        item.width,
        item.depth,
        item.height,
        item.elevation ?? 0,
        item.color ?? '',
        item.secondaryColor ?? '',
        item.frameColor ?? '',
        item.pillowColor ?? '',
        item.tvSize ?? '',
        item.woodTexture ? 1 : 0,
        item.variant ?? '',
        item.customImage ?? '',
        item.pipImage ?? '',
        item.showAccents === false ? 0 : 1,
        item.lightEnabled ? 1 : 0,
        item.lightIntensity ?? '',
        item.lightColor ?? '',
        isSel ? 1 : 0,
        hasErr ? 1 : 0,
        hasWarn ? 1 : 0,
        isNight ? 1 : 0,
        texVersion,
      ].join('|');

      const cached = cache.get(item.id);
      if (cached && cached.sig === sig) {
        // Fast path: position / rotation update only (zero geometry rebuild)
        cached.mesh.position.set(item.x * S, 0, item.y * S);
        cached.mesh.rotation.y = -(item.rotation * Math.PI) / 180;
      } else {
        if (cached) {
          furnitureGroup.remove(cached.mesh);
          disposeObject3D(cached.mesh);
        }
        const mesh = buildFurnitureMesh(item, textures, isSel, hasErr, hasWarn, onTexReady, isNight);
        furnitureGroup.add(mesh);
        cache.set(item.id, { sig, mesh });
      }
    }

    // Remove & dispose deleted items
    for (const [id, entry] of Array.from(cache.entries())) {
      if (!seenIds.has(id)) {
        furnitureGroup.remove(entry.mesh);
        disposeObject3D(entry.mesh);
        cache.delete(id);
      }
    }

    // Cap active dynamic PointLights to keep WebGL shader compilation / fragment light uniforms smooth
    const MAX_ACTIVE_POINT_LIGHTS = 8;
    let activePointLights = 0;
    furnitureGroup.traverse((obj) => {
      if ((obj as THREE.PointLight).isPointLight) {
        const pt = obj as THREE.PointLight;
        const allowed = isNight && activePointLights < MAX_ACTIVE_POINT_LIGHTS;
        pt.visible = allowed;
        if (allowed) activePointLights += 1;
      }
    });

    // Rebuild floor_pad ceilings only when floor slabs or ceiling height change
    if (padCeilingGroup) {
      const nextPadSig =
        `${maxWallHeight}|${isRealistic ? 1 : 0}|` +
        padItems
          .map((p) => `${p.id}:${p.x}:${p.y}:${p.width}:${p.depth}:${p.rotation}`)
          .join(';');
      if (padCeilingSigRef.current !== nextPadSig) {
        padCeilingSigRef.current = nextPadSig;
        disposeObject3D(padCeilingGroup);
        padCeilingGroup.clear();
        if (padItems.length > 0) {
          const padCeilMat = new THREE.MeshStandardMaterial({
            color: '#f1f5f9',
            map: textures.plaster,
            roughness: 0.9,
            side: THREE.DoubleSide,
          });
          for (const item of padItems) {
            const padCeil = new THREE.Mesh(
              new THREE.PlaneGeometry(item.width * S, item.depth * S),
              padCeilMat
            );
            padCeil.rotation.order = 'YXZ';
            padCeil.rotation.y = -(item.rotation * Math.PI) / 180;
            padCeil.rotation.x = -Math.PI / 2;
            padCeil.position.set(item.x * S, maxWallHeight, item.y * S);
            padCeil.receiveShadow = true;
            padCeil.castShadow = isRealistic;
            padCeilingGroup.add(padCeil);
          }
        }
      }
    }
  }, [
    room.furniture,
    analysis.errorItemIds,
    analysis.warningItemIds,
    selectedId,
    selectedKind,
    maxWallHeight,
    textures,
    texVersion,
    isNight,
    isRealistic,
  ]);

  // Load 3D apartment scan (.obj / .glb / .gltf) into scanGroupRef when URL changes
  useEffect(() => {
    const scanGroup = scanGroupRef.current;
    if (!scanGroup) return;

    disposeObject3D(scanGroup);
    scanGroup.clear();
    scanRootRef.current = null;

    if (!scanRef?.url) return;

    let cancelled = false;
    const attachModel = (obj: THREE.Object3D) => {
      if (cancelled) return;
      // Center scan horizontally around its bounding box center and ground floor to Y=0
      const box = new THREE.Box3().setFromObject(obj);
      if (!box.isEmpty()) {
        const center = box.getCenter(new THREE.Vector3());
        obj.position.set(-center.x, -box.min.y, -center.z);
      }
      const pivot = new THREE.Group();
      pivot.add(obj);
      pivot.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = child as THREE.Mesh;
          m.receiveShadow = true;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mat) => {
            if (!mat) return;
            mat.side = THREE.DoubleSide;
          });
        }
      });
      scanGroup.add(pivot);
      scanRootRef.current = pivot;
      // Apply current transform immediately after load
      const unitScale = SCAN_UNIT_TO_THREE[scanRef.unit] * (scanRef.scaleMultiplier || 1);
      pivot.scale.setScalar(unitScale);
      pivot.rotation.y = (scanRef.rotationY * Math.PI) / 180;
      pivot.position.set(
        roomMetrics.x + scanRef.offsetX * S,
        scanRef.offsetY * S,
        roomMetrics.z + scanRef.offsetZ * S
      );
      scanGroup.visible = scanRef.visible;
      pivot.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = child as THREE.Mesh;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mat) => {
            if (!mat) return;
            mat.transparent = scanRef.opacity < 0.99;
            mat.opacity = scanRef.opacity;
            mat.depthWrite = scanRef.opacity >= 0.98;
            mat.needsUpdate = true;
          });
        }
      });
    };

    if (scanRef.format === 'obj') {
      const loader = new OBJLoader();
      loader.load(scanRef.url, attachModel, undefined, (err) => {
        console.error('Failed to load OBJ scan', err);
      });
    } else {
      const loader = new GLTFLoader();
      loader.load(scanRef.url, (gltf) => attachModel(gltf.scene), undefined, (err) => {
        console.error('Failed to load GLTF/GLB scan', err);
      });
    }

    return () => {
      cancelled = true;
    };
  }, [scanRef?.url, scanRef?.format]);

  // Apply scan sizing, offset, rotation, visibility & opacity live without re-loading
  useEffect(() => {
    const scanGroup = scanGroupRef.current;
    const pivot = scanRootRef.current;
    if (!scanGroup || !pivot || !scanRef) return;
    scanGroup.visible = scanRef.visible;
    const unitScale = SCAN_UNIT_TO_THREE[scanRef.unit] * (scanRef.scaleMultiplier || 1);
    pivot.scale.setScalar(unitScale);
    pivot.rotation.y = (scanRef.rotationY * Math.PI) / 180;
    pivot.position.set(
      roomMetrics.x + scanRef.offsetX * S,
      scanRef.offsetY * S,
      roomMetrics.z + scanRef.offsetZ * S
    );
    pivot.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const m = child as THREE.Mesh;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mat) => {
          if (!mat) return;
          mat.transparent = scanRef.opacity < 0.99;
          mat.opacity = scanRef.opacity;
          mat.depthWrite = scanRef.opacity >= 0.98;
          mat.needsUpdate = true;
        });
      }
    });
  }, [scanRef, roomMetrics]);

  const setCameraPreset = (preset: 'iso' | 'eye' | 'top') => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const r = roomMetrics.radius;

    if (preset === 'eye') {
      setEyeMode(true);
      setCutawayWalls(false);
      // Spawn inside largest closed room polygon so eye view starts inside the space
      const polys = extractRoomPolygons(room.walls);
      let spawnX = roomMetrics.x;
      let spawnZ = roomMetrics.z;
      if (polys.length > 0) {
        const biggest = [...polys].sort((a, b) => polygonAreaSqFt(b) - polygonAreaSqFt(a))[0];
        const avgX = biggest.reduce((s, p) => s + p.x, 0) / biggest.length;
        const avgY = biggest.reduce((s, p) => s + p.y, 0) / biggest.length;
        if (pointInPolygon({ x: avgX, y: avgY }, biggest)) {
          spawnX = avgX * S;
          spawnZ = avgY * S;
        } else {
          spawnX = ((biggest[0].x + biggest[2 % biggest.length].x) / 2) * S;
          spawnZ = ((biggest[0].y + biggest[2 % biggest.length].y) / 2) * S;
        }
      }
      cam.position.set(spawnX, 64 * S, spawnZ);
      fpsRef.current.yaw = 0;
      fpsRef.current.pitch = -0.04;
      cam.rotation.order = 'YXZ';
      cam.rotation.set(-0.04, 0, 0);
      cam.fov = walkFovRef.current;
      cam.updateProjectionMatrix();
      return;
    }

    setEyeMode(false);
    cam.fov = 44;
    cam.updateProjectionMatrix();
    ctrl.target.set(roomMetrics.x, 1.5, roomMetrics.z);
    if (preset === 'iso') {
      setCutawayWalls(true);
      cam.position.set(roomMetrics.x + r * 1.5, r * 1.48, roomMetrics.z + r * 1.6);
    } else {
      cam.position.set(roomMetrics.x, Math.max(20, r * 2.45), roomMetrics.z + 0.3);
    }
    ctrl.update();
  };

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', background: isNight ? '#070a10' : '#141922' }}>
      <div ref={mountRef} style={{ width: '100%', height: '100%' }} />

      <div
        className="viewport-3d-bar glass-pill-bar"
        style={{
          top: safeInsets.top,
          left: safeInsets.left,
          maxWidth: `calc(100% - ${safeInsets.left + safeInsets.right}px)`,
          flexWrap: 'wrap',
        }}
      >
        <span className="viewport-badge">3D View</span>
        <button
          type="button"
          className={!eyeMode ? 'active' : ''}
          onClick={() => setCameraPreset('iso')}
          title="Isometric View"
        >
          <Box size={13} /> Iso
        </button>
        <button
          type="button"
          className={eyeMode ? 'active' : ''}
          onClick={() => setCameraPreset('eye')}
          title="Eye-Level Walk Mode (WASD + Ceiling + FOV)"
        >
          <Eye size={13} /> Eye
        </button>
        <button type="button" onClick={() => setCameraPreset('top')} title="Top-Down 3D">
          <Compass size={13} /> Top
        </button>
        {!eyeMode && (
          <button
            type="button"
            onClick={() => setCutawayWalls((v) => !v)}
            title="Toggle Smart Wall Cutaway"
            className={cutawayWalls ? 'active' : ''}
          >
            <Layers size={13} /> {cutawayWalls ? 'Cutaway' : 'Full Walls'}
          </button>
        )}

        {eyeMode && (
          <>
            <span className="v3d-sep" />
            <label className="v3d-fov-control" title="Camera Field of View">
              <span>FOV {walkFov}°</span>
              <input
                type="range"
                min={45}
                max={105}
                step={1}
                value={walkFov}
                onChange={(e) => setWalkFov(Number(e.target.value))}
              />
            </label>
          </>
        )}

        {onChangeAtmosphere && (
          <>
            <span className="v3d-sep" />
            <button
              type="button"
              className={!isRealistic ? 'active' : ''}
              onClick={() => onChangeAtmosphere({ lightingMode: 'even' })}
              title="Even Studio Lighting (no roof occlusion)"
            >
              <Sparkles size={12} /> Even
            </button>
            <button
              type="button"
              className={isRealistic && !isNight ? 'active' : ''}
              onClick={() => onChangeAtmosphere({ lightingMode: 'realistic', timeOfDay: 'day' })}
              title="Realistic Day (sunlight enters through windows only)"
            >
              <Sun size={12} /> Day
            </button>
            <button
              type="button"
              className={isNight ? 'active' : ''}
              onClick={() => onChangeAtmosphere({ lightingMode: 'realistic', timeOfDay: 'night' })}
              title="Realistic Night (interior lamps & TVs illuminate room)"
            >
              <Moon size={12} /> Night
            </button>
          </>
        )}
      </div>

      <div className="viewport-3d-hint" style={{ left: safeInsets.left, bottom: 12 }}>
        {eyeMode
          ? 'Eye Walk Mode: WASD / Arrows Move · Drag: Look · Q/E: Turn · Shift: Fast · Scroll: Step'
          : 'Orbit: Drag · Pan: Right-drag · Zoom: Scroll · Select: Click'}
      </div>
    </div>
  );
};
