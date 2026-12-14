import * as THREE from 'three';
import { FurnitureCatalogItem, FurnitureItem, Opening, Wall } from '../types/room';
import { getOpeningWorld, getWallVectors } from './geometry';

export const S = 1 / 12; // 1 foot = 1 Three.js unit

export interface ProceduralTextures {
  floorMap: THREE.CanvasTexture;
  floorBump: THREE.CanvasTexture;
  plaster: THREE.CanvasTexture;
  wood: THREE.CanvasTexture;
  weave: THREE.CanvasTexture;
  linen: THREE.CanvasTexture;
  rugPattern: THREE.CanvasTexture;
  metal: THREE.CanvasTexture;
}

const customTextureCache = new Map<string, THREE.Texture>();

export function getCustomTexture(
  dataUrl: string | undefined,
  onLoaded?: () => void
): THREE.Texture | null {
  if (!dataUrl) return null;
  const cached = customTextureCache.get(dataUrl);
  if (cached) return cached;

  const loader = new THREE.TextureLoader();
  const tex = loader.load(dataUrl, () => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    onLoaded?.();
  });
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  customTextureCache.set(dataUrl, tex);
  return tex;
}

export function createProceduralTextures(): ProceduralTextures {
  // Oak plank floor + bump
  const c = document.createElement('canvas');
  const b = document.createElement('canvas');
  c.width = b.width = 512;
  c.height = b.height = 512;
  const ctx = c.getContext('2d')!;
  const btx = b.getContext('2d')!;

  ctx.fillStyle = '#c8a882';
  ctx.fillRect(0, 0, 512, 512);
  btx.fillStyle = '#888888';
  btx.fillRect(0, 0, 512, 512);

  const plankH = 64;
  for (let row = 0; row < 8; row++) {
    const y = row * plankH;
    const toneShift = ((row * 19) % 21) - 10;
    const r = 198 + toneShift;
    const g = 165 + Math.round(toneShift * 0.8);
    const bl = 127 + Math.round(toneShift * 0.65);

    ctx.fillStyle = `rgb(${r}, ${g}, ${bl})`;
    ctx.fillRect(0, y, 512, plankH - 2);
    btx.fillStyle = '#aaaaaa';
    btx.fillRect(0, y, 512, plankH - 2);

    ctx.fillStyle = 'rgba(72, 48, 28, 0.35)';
    ctx.fillRect(0, y + plankH - 2, 512, 2);
    btx.fillStyle = '#222222';
    btx.fillRect(0, y + plankH - 2, 512, 2);

    const jointX = ((row * 163 + 95) % 440) + 36;
    ctx.fillRect(jointX, y, 2, plankH);
    btx.fillRect(jointX, y, 2, plankH);

    for (let s = 0; s < 10; s++) {
      const gy = y + 5 + s * 5.8;
      ctx.strokeStyle = s % 2 === 0 ? 'rgba(115, 76, 42, 0.12)' : 'rgba(255, 238, 214, 0.08)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(160, gy + ((s % 3) - 1) * 2.5, 350, gy - ((s % 3) - 1) * 2.5, 512, gy);
      ctx.stroke();

      btx.strokeStyle = 'rgba(60, 60, 60, 0.25)';
      btx.lineWidth = 1;
      btx.beginPath();
      btx.moveTo(0, gy);
      btx.bezierCurveTo(160, gy + 1.5, 350, gy - 1.5, 512, gy);
      btx.stroke();
    }
  }

  const floorMap = new THREE.CanvasTexture(c);
  floorMap.wrapS = floorMap.wrapT = THREE.RepeatWrapping;
  floorMap.repeat.set(0.22, 0.22);
  floorMap.colorSpace = THREE.SRGBColorSpace;

  const floorBump = new THREE.CanvasTexture(b);
  floorBump.wrapS = floorBump.wrapT = THREE.RepeatWrapping;
  floorBump.repeat.set(0.22, 0.22);

  // Plaster
  const pc = document.createElement('canvas');
  pc.width = pc.height = 256;
  const pctx = pc.getContext('2d')!;
  pctx.fillStyle = '#ede8e0';
  pctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2200; i++) {
    const x = (i * 73) % 256;
    const y = (i * 137) % 256;
    pctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(120,105,90,0.035)';
    pctx.fillRect(x, y, 2, 2);
  }
  const plaster = new THREE.CanvasTexture(pc);
  plaster.wrapS = plaster.wrapT = THREE.RepeatWrapping;
  plaster.repeat.set(2, 2);
  plaster.colorSpace = THREE.SRGBColorSpace;

  // Wood grain texture (neutral pale base so any hex color tints cleanly with visible grain)
  const wc = document.createElement('canvas');
  wc.width = wc.height = 256;
  const wctx = wc.getContext('2d')!;
  wctx.fillStyle = '#f3f1ed';
  wctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 3) {
    const shade = (y * 13) % 27;
    wctx.strokeStyle =
      y % 9 === 0
        ? `rgba(38, 28, 20, ${0.14 + shade * 0.004})`
        : y % 6 === 0
        ? 'rgba(65, 48, 32, 0.09)'
        : 'rgba(255, 255, 255, 0.14)';
    wctx.lineWidth = y % 9 === 0 ? 1.5 : 1.0;
    wctx.beginPath();
    wctx.moveTo(0, y);
    wctx.bezierCurveTo(75, y + 3.2, 165, y - 2.8, 256, y);
    wctx.stroke();
  }
  const wood = new THREE.CanvasTexture(wc);
  wood.wrapS = wood.wrapT = THREE.RepeatWrapping;
  wood.repeat.set(1.5, 1.5);
  wood.colorSpace = THREE.SRGBColorSpace;

  // Weave
  const vc = document.createElement('canvas');
  vc.width = vc.height = 128;
  const vctx = vc.getContext('2d')!;
  vctx.fillStyle = '#d4be9e';
  vctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 8) {
    for (let x = 0; x < 128; x += 8) {
      const alt = ((x + y) / 8) % 2 === 0;
      vctx.fillStyle = alt ? 'rgba(110, 82, 48, 0.22)' : 'rgba(255, 248, 235, 0.2)';
      vctx.fillRect(x + 1, y + 1, 6, 6);
    }
  }
  const weave = new THREE.CanvasTexture(vc);
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping;
  weave.repeat.set(3, 3);
  weave.colorSpace = THREE.SRGBColorSpace;

  // Linen
  const lc = document.createElement('canvas');
  lc.width = lc.height = 128;
  const lctx = lc.getContext('2d')!;
  lctx.fillStyle = '#ffffff';
  lctx.fillRect(0, 0, 128, 128);
  lctx.strokeStyle = 'rgba(100, 116, 139, 0.09)';
  lctx.lineWidth = 1;
  for (let i = 0; i < 128; i += 4) {
    lctx.beginPath();
    lctx.moveTo(i, 0);
    lctx.lineTo(i, 128);
    lctx.stroke();
    lctx.beginPath();
    lctx.moveTo(0, i);
    lctx.lineTo(128, i);
    lctx.stroke();
  }
  const linen = new THREE.CanvasTexture(lc);
  linen.wrapS = linen.wrapT = THREE.RepeatWrapping;
  linen.repeat.set(4, 4);
  linen.colorSpace = THREE.SRGBColorSpace;

  // Geometric Woven Rug pattern (inspired by uploaded floor plan!)
  const rc = document.createElement('canvas');
  rc.width = rc.height = 256;
  const rctx = rc.getContext('2d')!;
  rctx.fillStyle = '#f5f2ec';
  rctx.fillRect(0, 0, 256, 256);
  rctx.strokeStyle = 'rgba(71, 85, 105, 0.35)';
  rctx.lineWidth = 3;
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const cx = col * 64 + 32;
      const cy = row * 64 + 32;
      rctx.beginPath();
      rctx.moveTo(cx, cy - 22);
      rctx.lineTo(cx + 22, cy);
      rctx.lineTo(cx, cy + 22);
      rctx.lineTo(cx - 22, cy);
      rctx.closePath();
      rctx.stroke();
      rctx.fillStyle = (row + col) % 2 === 0 ? 'rgba(100, 116, 139, 0.25)' : 'rgba(148, 163, 184, 0.16)';
      rctx.fill();
    }
  }
  const rugPattern = new THREE.CanvasTexture(rc);
  rugPattern.wrapS = rugPattern.wrapT = THREE.RepeatWrapping;
  rugPattern.repeat.set(2, 2);
  rugPattern.colorSpace = THREE.SRGBColorSpace;

  // Brushed stainless metal
  const mc = document.createElement('canvas');
  mc.width = mc.height = 128;
  const mctx = mc.getContext('2d')!;
  mctx.fillStyle = '#d1d5db';
  mctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    mctx.fillStyle = y % 4 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.04)';
    mctx.fillRect(0, y, 128, 1);
  }
  const metal = new THREE.CanvasTexture(mc);
  metal.wrapS = metal.wrapT = THREE.RepeatWrapping;
  metal.colorSpace = THREE.SRGBColorSpace;

  return { floorMap, floorBump, plaster, wood, weave, linen, rugPattern, metal };
}

let sharedTexturesSingleton: ProceduralTextures | null = null;
const sharedTextureSet = new Set<THREE.Texture>();

export function getSharedTextures(): ProceduralTextures {
  if (!sharedTexturesSingleton) {
    sharedTexturesSingleton = createProceduralTextures();
    Object.values(sharedTexturesSingleton).forEach((t) => sharedTextureSet.add(t));
  }
  return sharedTexturesSingleton;
}

/** Disposes all BufferGeometries, Materials, and dynamically cloned textures inside an Object3D. */
export function disposeObject3D(
  root: THREE.Object3D,
  sharedMaterials?: Set<THREE.Material>
): void {
  root.traverse((child) => {
    const geom = (child as THREE.Mesh).geometry;
    if (geom && typeof geom.dispose === 'function') {
      geom.dispose();
    }
    const rawMat = (child as THREE.Mesh).material;
    if (!rawMat) return;
    const mats = Array.isArray(rawMat) ? rawMat : [rawMat];
    for (const m of mats) {
      if (!m || sharedMaterials?.has(m)) continue;
      const std = m as THREE.MeshStandardMaterial;
      if (std.map && !sharedTextureSet.has(std.map) && !Array.from(customTextureCache.values()).includes(std.map)) {
        std.map.dispose();
      }
      if (std.bumpMap && !sharedTextureSet.has(std.bumpMap)) {
        std.bumpMap.dispose();
      }
      m.dispose();
    }
  });
}

export interface WallMeshBundle {
  root: THREE.Group;
  fullGroup: THREE.Group;
  cutawayGroup: THREE.Group;
  shadowGroup: THREE.Group;
  midX: number;
  midZ: number;
}

export function buildWallMeshes(
  wall: Wall,
  openings: Opening[],
  defaultWallMat: THREE.Material,
  baseboardMat: THREE.Material,
  trimMat: THREE.Material,
  glassMat: THREE.Material,
  doorWoodMat: THREE.Material,
  shadowOnlyMat: THREE.Material,
  isSelected: boolean,
  onTextureReady?: () => void
): WallMeshBundle {
  const root = new THREE.Group();
  const fullGroup = new THREE.Group();
  const cutawayGroup = new THREE.Group();
  const shadowGroup = new THREE.Group();
  cutawayGroup.visible = false;
  root.add(fullGroup, cutawayGroup, shadowGroup);

  const { len, ux, uy } = getWallVectors(wall);
  const midX = ((wall.x1 + wall.x2) / 2) * S;
  const midZ = ((wall.y1 + wall.y2) / 2) * S;
  if (len < 1) {
    return { root, fullGroup, cutawayGroup, shadowGroup, midX, midZ };
  }

  const angle = Math.atan2(uy, ux);
  root.position.set(wall.x1 * S, 0, wall.y1 * S);
  root.rotation.y = -angle;

  const wallThick = wall.thickness * S;
  const wallH = wall.height * S;
  const cutHIn = Math.min(14, wall.height);
  const wallpaperTex = getCustomTexture(wall.wallpaperImage, onTextureReady);

  let mat: THREE.Material = defaultWallMat;
  if (isSelected) {
    mat = new THREE.MeshStandardMaterial({
      color: '#93c5fd',
      map: wallpaperTex || undefined,
      roughness: 0.72,
    });
  } else if (wallpaperTex || wall.color) {
    mat = new THREE.MeshStandardMaterial({
      color: wallpaperTex ? '#ffffff' : wall.color || '#ede8e0',
      map: wallpaperTex || undefined,
      roughness: 0.84,
    });
  }

  const cutCapMat = new THREE.MeshStandardMaterial({
    color: isSelected ? '#38bdf8' : '#94a3b8',
    roughness: 0.7,
  });

  const sorted = [...openings].sort((a, b) => a.offset - b.offset);

  const addBox = (
    target: THREE.Group,
    startIn: number,
    endIn: number,
    bottomIn: number,
    topIn: number,
    m: THREE.Material,
    withBaseboard = false,
    castShadow = true
  ) => {
    const segLen = endIn - startIn;
    const segH = topIn - bottomIn;
    if (segLen <= 0.2 || segH <= 0.2) return;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(segLen * S, segH * S, wallThick), m);
    mesh.position.set(((startIn + endIn) / 2) * S, ((bottomIn + topIn) / 2) * S, 0);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = m !== shadowOnlyMat;
    mesh.userData = { id: wall.id, kind: 'wall' };
    target.add(mesh);

    if (withBaseboard && bottomIn < 1 && topIn >= 6) {
      const bb = new THREE.Mesh(
        new THREE.BoxGeometry(segLen * S, 4.2 * S, wallThick * 1.08),
        baseboardMat
      );
      bb.position.set(((startIn + endIn) / 2) * S, 2.1 * S, 0);
      bb.receiveShadow = true;
      target.add(bb);
    }
  };

  const addCutStub = (startIn: number, endIn: number, topIn = cutHIn) => {
    const segLen = endIn - startIn;
    if (segLen <= 0.2 || topIn <= 0.2) return;
    addBox(cutawayGroup, startIn, endIn, 0, topIn, mat, true, false);
    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(segLen * S, 0.05, wallThick * 1.03),
      cutCapMat
    );
    cap.position.set(((startIn + endIn) / 2) * S, topIn * S + 0.025, 0);
    cap.userData = { id: wall.id, kind: 'wall' };
    cutawayGroup.add(cap);
  };

  let cursor = 0;
  for (const op of sorted) {
    const opStart = Math.max(cursor, op.offset - op.width / 2);
    const opEnd = Math.min(len, op.offset + op.width / 2);
    if (opStart > cursor) {
      addBox(fullGroup, cursor, opStart, 0, wall.height, mat, true, true);
      addBox(shadowGroup, cursor, opStart, 0, wall.height, shadowOnlyMat, false, true);
      addCutStub(cursor, opStart);
    }

    const opTop = Math.min(wall.height, op.sillHeight + op.height);
    if (op.sillHeight > 0.5) {
      addBox(fullGroup, opStart, opEnd, 0, op.sillHeight, mat, true, true);
      addBox(shadowGroup, opStart, opEnd, 0, op.sillHeight, shadowOnlyMat, false, true);
      addCutStub(opStart, opEnd, Math.min(cutHIn, op.sillHeight));
    }
    if (opTop < wall.height - 0.5) {
      addBox(fullGroup, opStart, opEnd, opTop, wall.height, mat, false, true);
      addBox(shadowGroup, opStart, opEnd, opTop, wall.height, shadowOnlyMat, false, true);
    }

    const opW = (opEnd - opStart) * S;
    const opH = (opTop - op.sillHeight) * S;
    const opCx = ((opStart + opEnd) / 2) * S;
    const opCy = (op.sillHeight + (opTop - op.sillHeight) / 2) * S;

    if (op.type === 'window' && opW > 0.05 && opH > 0.05) {
      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(opW * 0.94, opH * 0.94, wallThick * 0.16),
        glassMat
      );
      glass.position.set(opCx, opCy, 0);
      glass.userData = { id: op.id, kind: 'opening' };
      fullGroup.add(glass);

      const frameT = 0.13;
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(opW, frameT, wallThick * 1.14), trimMat);
      topBar.position.set(opCx, opCy + opH / 2 - frameT / 2, 0);
      const botBar = new THREE.Mesh(new THREE.BoxGeometry(opW, frameT * 1.15, wallThick * 1.28), trimMat);
      botBar.position.set(opCx, opCy - opH / 2 + frameT / 2, 0);
      const leftBar = new THREE.Mesh(new THREE.BoxGeometry(frameT, opH, wallThick * 1.14), trimMat);
      leftBar.position.set(opStart * S + frameT / 2, opCy, 0);
      const rightBar = new THREE.Mesh(new THREE.BoxGeometry(frameT, opH, wallThick * 1.14), trimMat);
      rightBar.position.set(opEnd * S - frameT / 2, opCy, 0);
      const midBar = new THREE.Mesh(new THREE.BoxGeometry(frameT * 0.6, opH, wallThick * 0.5), trimMat);
      midBar.position.set(opCx, opCy, 0);

      const rod = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.03, opW + 0.5, 8),
        new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.7, roughness: 0.3 })
      );
      rod.rotation.z = Math.PI / 2;
      rod.position.set(opCx, opCy + opH / 2 + 0.2, wallThick * 0.7);
      const curtainMat = new THREE.MeshStandardMaterial({
        color: '#f5f5f4',
        transparent: true,
        opacity: 0.72,
        roughness: 0.9,
      });
      const cL = new THREE.Mesh(new THREE.BoxGeometry(opW * 0.16, opH + 0.6, 0.08), curtainMat);
      cL.position.set(opStart * S + opW * 0.06, opCy - 0.1, wallThick * 0.72);
      const cR = new THREE.Mesh(new THREE.BoxGeometry(opW * 0.16, opH + 0.6, 0.08), curtainMat);
      cR.position.set(opEnd * S - opW * 0.06, opCy - 0.1, wallThick * 0.72);

      fullGroup.add(topBar, botBar, leftBar, rightBar, midBar, rod, cL, cR);

      // Clean cutaway window marker (crisp sky-blue sill strip without squashed curtains!)
      const cutSillH = Math.min(cutHIn, op.sillHeight) * S;
      const cutWin = new THREE.Mesh(
        new THREE.BoxGeometry(opW, 0.14, wallThick * 1.1),
        new THREE.MeshStandardMaterial({ color: '#7dd3fc', roughness: 0.2 })
      );
      cutWin.position.set(opCx, cutSillH + 0.07, 0);
      cutWin.userData = { id: op.id, kind: 'opening' };
      cutawayGroup.add(cutWin);
    } else if (op.type === 'door' && opW > 0.05 && opH > 0.05) {
      const jambW = 0.14;
      const leftJamb = new THREE.Mesh(new THREE.BoxGeometry(jambW, opH, wallThick * 1.14), trimMat);
      leftJamb.position.set(opStart * S + jambW / 2, opCy, 0);
      const rightJamb = new THREE.Mesh(new THREE.BoxGeometry(jambW, opH, wallThick * 1.14), trimMat);
      rightJamb.position.set(opEnd * S - jambW / 2, opCy, 0);
      const headJamb = new THREE.Mesh(new THREE.BoxGeometry(opW, jambW, wallThick * 1.14), trimMat);
      headJamb.position.set(opCx, opCy + opH / 2 - jambW / 2, 0);
      fullGroup.add(leftJamb, rightJamb, headJamb);

      const pivot = new THREE.Group();
      const hingeX = op.hingeSide === 'start' ? opStart * S : opEnd * S;
      pivot.position.set(hingeX, 0, 0);

      const worldInfo = getOpeningWorld(wall, op);
      const localSwingSign = op.swingSide;
      const dirSign = op.hingeSide === 'start' ? 1 : -1;
      const doorLeaf = new THREE.Mesh(
        new THREE.BoxGeometry(opW * 0.94, opH * 0.98, 0.14),
        doorWoodMat
      );
      doorLeaf.position.set(dirSign * (opW * 0.47), opCy, 0);
      doorLeaf.castShadow = true;
      doorLeaf.receiveShadow = true;
      doorLeaf.userData = { id: op.id, kind: 'opening' };

      const knobMat = new THREE.MeshStandardMaterial({
        color: '#d4af37',
        metalness: 0.82,
        roughness: 0.24,
      });
      const knobX = dirSign * (opW * 0.37);
      const knobY = 36 * S - opCy;
      const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 8), knobMat);
      spindle.rotation.x = Math.PI / 2;
      spindle.position.set(knobX, knobY, 0);
      const knobFront = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 12), knobMat);
      knobFront.position.set(knobX, knobY, localSwingSign * 0.12);
      const knobBack = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 12), knobMat);
      knobBack.position.set(knobX, knobY, -localSwingSign * 0.12);
      doorLeaf.add(spindle, knobFront, knobBack);
      pivot.add(doorLeaf);

      const swingDir = worldInfo.normal.x * -uy + worldInfo.normal.y * ux >= 0 ? 1 : -1;
      pivot.rotation.y = (dirSign === 1 ? -1 : 1) * swingDir * 0.56;
      fullGroup.add(pivot);

      // Clean cutaway door threshold + floor door-swing marker (no squashed doorknob!)
      const thresh = new THREE.Mesh(
        new THREE.BoxGeometry(opW, 0.04, wallThick * 1.05),
        new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.6 })
      );
      thresh.position.set(opCx, 0.02, 0);
      thresh.userData = { id: op.id, kind: 'opening' };
      const cutDoorPivot = new THREE.Group();
      cutDoorPivot.position.set(hingeX, 0, 0);
      cutDoorPivot.rotation.y = pivot.rotation.y;
      const cutLeaf = new THREE.Mesh(
        new THREE.BoxGeometry(opW * 0.94, cutHIn * S, 0.12),
        doorWoodMat
      );
      cutLeaf.position.set(dirSign * (opW * 0.47), (cutHIn * S) / 2, 0);
      cutLeaf.userData = { id: op.id, kind: 'opening' };
      cutDoorPivot.add(cutLeaf);
      cutawayGroup.add(thresh, cutDoorPivot);
    }

    cursor = opEnd;
  }

  if (cursor < len) {
    addBox(fullGroup, cursor, len, 0, wall.height, mat, true, true);
    addBox(shadowGroup, cursor, len, 0, wall.height, shadowOnlyMat, false, true);
    addCutStub(cursor, len);
  }

  if (wallH > 0.4) {
    const hitPlane = new THREE.Mesh(
      new THREE.BoxGeometry(len * S, 0.02, wallThick),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitPlane.position.set((len / 2) * S, 0.01, 0);
    hitPlane.userData = { id: wall.id, kind: 'wall' };
    root.add(hitPlane);
  }

  return { root, fullGroup, cutawayGroup, shadowGroup, midX, midZ };
}

export function buildFurnitureMesh(
  item: FurnitureItem,
  textures: ProceduralTextures,
  isSelected: boolean,
  hasError: boolean,
  hasWarning: boolean,
  onTextureReady?: () => void,
  isNight = false
): THREE.Group {
  const group = new THREE.Group();
  const baseElev = (item.elevation ?? 0) * S;
  group.position.set(item.x * S, 0, item.y * S);
  group.rotation.y = -(item.rotation * Math.PI) / 180;

  const w = item.width * S;
  const d = item.depth * S;
  const h = item.height * S;

  const baseColor = item.color || '#94a3b8';
  const secColor = item.secondaryColor || '#f5f5f4';
  const customTex = getCustomTexture(item.customImage, onTextureReady);

  const useWoodGrain = item.woodTexture !== false;
  const woodMat = new THREE.MeshStandardMaterial({
    color: customTex ? '#ffffff' : baseColor,
    map: customTex || (useWoodGrain ? textures.wood : null),
    roughness: useWoodGrain ? 0.52 : 0.45,
    metalness: 0.05,
  });
  const darkMetal = new THREE.MeshStandardMaterial({
    color: '#27303d',
    roughness: 0.34,
    metalness: 0.72,
  });
  const stainlessMat = new THREE.MeshStandardMaterial({
    color: baseColor,
    map: textures.metal,
    roughness: 0.25,
    metalness: 0.82,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: '#d4af37',
    roughness: 0.28,
    metalness: 0.82,
  });
  const whiteFabric = new THREE.MeshStandardMaterial({
    color: secColor,
    map: textures.linen,
    roughness: 0.9,
  });

  const tagMesh = (obj: THREE.Object3D) => {
    obj.traverse((child) => {
      child.userData = { id: item.id, kind: 'furniture' };
      if ((child as THREE.Mesh).isMesh) {
        child.castShadow = item.type !== 'rug' && item.type !== 'floor_pad';
        child.receiveShadow = true;
      }
    });
  };

  if (item.type === 'bed') {
    const isBunk = item.variant === 'bunk';
    const isWingPlatform = item.variant === 'integrated_wing';
    const frameHex = item.frameColor || '#334155';
    const pillowHex = item.pillowColor || '#f5f5f4';

    const frameMat = new THREE.MeshStandardMaterial({
      color: frameHex,
      map: useWoodGrain ? textures.wood : null,
      roughness: 0.56,
      metalness: 0.06,
    });
    const duvetMat = new THREE.MeshStandardMaterial({
      color: customTex ? '#ffffff' : baseColor,
      map: customTex || textures.linen,
      roughness: 0.88,
    });
    const pillowMat = new THREE.MeshStandardMaterial({
      color: pillowHex,
      map: textures.linen,
      roughness: 0.9,
    });

    if (isWingPlatform) {
      // Marketplace Platform Bed (105"W x 91"D) with attached curved side tables & full mattress
      const legBaseH = 5.5 * S;
      const sideRailH = 9.5 * S;
      const mattW = Math.min(w * 0.62, 56 * S);
      const mattD = Math.min(d * 0.88, 78 * S);
      const wingW = Math.max(14 * S, (w - mattW) / 2 - 2 * S);
      const wingD = Math.min(20 * S, d * 0.25);
      const wingH = 26 * S;

      // Full-width headboard + low recessed plinth
      const hb = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.85, 3.2 * S), frameMat);
      hb.position.set(0, (h * 0.85) / 2, -d / 2 + 1.6 * S);
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(mattW - 2 * S, legBaseH, mattD - 2 * S), frameMat);
      plinth.position.set(0, legBaseH / 2, 3 * S);
      const boxPlatform = new THREE.Mesh(new THREE.BoxGeometry(mattW + 3 * S, sideRailH, mattD + 3 * S), frameMat);
      boxPlatform.position.set(0, legBaseH + sideRailH / 2, 2.5 * S);
      group.add(hb, plinth, boxPlatform);

      // Under-bed drawer seam detail on left/right/foot
      for (const sx of [-1, 1]) {
        const drw = new THREE.Mesh(new THREE.BoxGeometry(0.06, legBaseH * 0.72, mattD * 0.42), frameMat);
        drw.position.set(sx * (mattW / 2 - 0.04), legBaseH * 0.48, mattD * 0.14);
        group.add(drw);
      }

      // Attached curved outer side tables (left & right wings)
      for (const sx of [-1, 1]) {
        const wx = sx * (mattW / 2 + wingW / 2 + 1.5 * S);
        const wBack = -d / 2 + wingD / 2 + 2.5 * S;

        // Curved front/outer D-shape shelf + top + drawer box
        const shelfTop = new THREE.Mesh(new THREE.BoxGeometry(wingW * 0.72, 1.4 * S, wingD), frameMat);
        shelfTop.position.set(wx - sx * wingW * 0.14, wingH, wBack);
        const curveCap = new THREE.Mesh(new THREE.CylinderGeometry(wingD / 2, wingD / 2, 1.4 * S, 18), frameMat);
        curveCap.position.set(wx + sx * wingW * 0.2, wingH, wBack);

        const midShelf = new THREE.Mesh(new THREE.BoxGeometry(wingW * 0.9, 1.2 * S, wingD * 0.88), frameMat);
        midShelf.position.set(wx, wingH * 0.48, wBack);

        const lowerBox = new THREE.Mesh(new THREE.BoxGeometry(wingW * 0.88, wingH * 0.42, wingD * 0.86), frameMat);
        lowerBox.position.set(wx, wingH * 0.22, wBack);

        const divider = new THREE.Mesh(new THREE.BoxGeometry(1.4 * S, wingH, wingD * 0.92), frameMat);
        divider.position.set(wx - sx * (wingW / 2 - 0.7 * S), wingH / 2, wBack);

        const outerPillar = new THREE.Mesh(new THREE.CylinderGeometry(1.2 * S, 1.2 * S, wingH, 12), frameMat);
        outerPillar.position.set(wx + sx * (wingW * 0.28), wingH / 2, wBack);

        group.add(shelfTop, curveCap, midShelf, lowerBox, divider, outerPillar);
      }

      // Centered full mattress + duvet + throw + pillows
      const matY = legBaseH + sideRailH;
      const matH = 9 * S;
      const mattress = new THREE.Mesh(
        new THREE.BoxGeometry(mattW, matH, mattD),
        new THREE.MeshStandardMaterial({ color: '#f8fafc', map: textures.linen, roughness: 0.92 })
      );
      mattress.position.set(0, matY + matH * 0.4, 2.5 * S);
      const duvet = new THREE.Mesh(new THREE.BoxGeometry(mattW * 1.02, matH * 0.65, mattD * 0.64), duvetMat);
      duvet.position.set(0, matY + matH * 0.56, 2.5 * S + mattD * 0.17);
      group.add(mattress, duvet);

      if (item.showAccents !== false) {
        const throwBlanket = new THREE.Mesh(
          new THREE.BoxGeometry(mattW * 1.03, 1.4 * S, mattD * 0.2),
          new THREE.MeshStandardMaterial({ color: secColor, map: textures.linen, roughness: 0.92 })
        );
        throwBlanket.position.set(0, matY + matH * 0.9, 2.5 * S + mattD * 0.34);
        group.add(throwBlanket);

        for (const px of [-mattW * 0.23, mattW * 0.23]) {
          const pillow = new THREE.Mesh(new THREE.SphereGeometry(0.5, 18, 14), pillowMat);
          pillow.scale.set(mattW * 0.39, 5 * S, 12 * S);
          pillow.position.set(px, matY + matH + 1.4 * S, -d / 2 + 12 * S);
          pillow.rotation.x = 0.16;
          group.add(pillow);
        }
      }
    } else if (isBunk) {
      const postT = 2.5 * S;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(postT, h, postT), frameMat);
          post.position.set(sx * (w / 2 - postT / 2), h / 2, sz * (d / 2 - postT / 2));
          group.add(post);
        }
      }
      for (const deckY of [11 * S, h * 0.62]) {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(w, 3 * S, d), frameMat);
        frame.position.y = deckY;
        const matt = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 6.5 * S, d * 0.92), whiteFabric);
        matt.position.y = deckY + 4.5 * S;
        const duvet = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 5 * S, d * 0.64), duvetMat);
        duvet.position.set(0, deckY + 5.5 * S, d * 0.14);
        const pillow = new THREE.Mesh(new THREE.BoxGeometry(w * 0.56, 3.8 * S, 11 * S), pillowMat);
        pillow.position.set(0, deckY + 9 * S, -d / 2 + 10 * S);
        group.add(frame, matt, duvet, pillow);
      }
      for (const lx of [-0.3, 0.3]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(1.5 * S, h * 0.85, 1.5 * S), frameMat);
        rail.position.set(w / 2 + 0.04, h * 0.43, lx * d * 0.35);
        group.add(rail);
      }
    } else {
      // Sculpted wood/upholstered frame rails + tapered legs + paneled headboard
      const legH = 5.5 * S;
      const frameH = 7.5 * S;
      const railMat = frameMat;

      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.06, legH, 12), frameMat);
          leg.position.set(sx * (w / 2 - 0.22), legH / 2, sz * (d / 2 - 0.22));
          const footCap = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.12, 10), brassMat);
          footCap.position.set(sx * (w / 2 - 0.22), 0.06, sz * (d / 2 - 0.22));
          group.add(leg, footCap);
        }
      }

      const baseFrame = new THREE.Mesh(new THREE.BoxGeometry(w, frameH, d), railMat);
      baseFrame.position.y = legH + frameH / 2;
      group.add(baseFrame);

      // Paneled headboard with crown trim
      const hb = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, h, 3.4 * S), frameMat);
      hb.position.set(0, h / 2, -d / 2 + 1.7 * S);
      const hbCrown = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 1.4 * S, 4 * S), frameMat);
      hbCrown.position.set(0, h + 0.7 * S, -d / 2 + 1.7 * S);
      group.add(hb, hbCrown);

      // Vertical tufted/chamfered panels on headboard
      const panelCount = item.width >= 58 ? 3 : 2;
      for (let p = 0; p < panelCount; p++) {
        const pw = (w * 0.88) / panelCount - 0.08;
        const px = -w * 0.44 + ((p + 0.5) * (w * 0.88)) / panelCount;
        const panel = new THREE.Mesh(
          new THREE.BoxGeometry(pw, h * 0.54, 0.8 * S),
          new THREE.MeshStandardMaterial({ color: frameHex, map: textures.linen, roughness: 0.85 })
        );
        panel.position.set(px, h * 0.66, -d / 2 + 3.6 * S);
        group.add(panel);
      }

      // Crisp thick mattress
      const matH = 9.5 * S;
      const mattress = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.94, matH, d * 0.92),
        new THREE.MeshStandardMaterial({ color: '#f8fafc', map: textures.linen, roughness: 0.92 })
      );
      mattress.position.set(0, legH + frameH * 0.85 + matH / 2, 1.4 * S);
      group.add(mattress);

      // Plush rounded duvet + folded top cuff
      const duvetTopY = legH + frameH * 0.85 + matH * 0.65;
      const duvet = new THREE.Mesh(new THREE.BoxGeometry(w * 0.98, matH * 0.72, d * 0.64), duvetMat);
      duvet.position.set(0, duvetTopY, d * 0.16);
      const duvetCuff = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.14, w * 0.97, 12),
        duvetMat
      );
      duvetCuff.rotation.z = Math.PI / 2;
      duvetCuff.position.set(0, duvetTopY + matH * 0.25, -d * 0.15);
      group.add(duvet, duvetCuff);

      if (item.showAccents !== false) {
        // Textured foot runner / throw blanket
        const throwBlanket = new THREE.Mesh(
          new THREE.BoxGeometry(w * 1.0, 1.4 * S, d * 0.2),
          new THREE.MeshStandardMaterial({ color: secColor, map: textures.linen, roughness: 0.92 })
        );
        throwBlanket.position.set(0, duvetTopY + matH * 0.38, d * 0.34);
        group.add(throwBlanket);

        // Sculpted plump pillows using scaled spheres/boxes for soft cushion silhouette
        const numPillows = item.width < 44 ? 1 : 2;
        for (let i = 0; i < numPillows; i++) {
          const px = numPillows === 1 ? 0 : (i === 0 ? -1 : 1) * (w * 0.23);
          const pW = numPillows === 1 ? w * 0.62 : w * 0.4;
          const pillow = new THREE.Mesh(new THREE.SphereGeometry(0.5, 18, 14), pillowMat);
          pillow.scale.set(pW, 5.4 * S, 13 * S);
          pillow.position.set(px, legH + frameH * 0.85 + matH + 1.8 * S, -d / 2 + 12 * S);
          pillow.rotation.x = 0.18;
          group.add(pillow);
        }
      }
    }
  } else if (item.type === 'couch') {
    const sofaMat = new THREE.MeshStandardMaterial({
      color: customTex ? '#ffffff' : baseColor,
      map: customTex || textures.linen,
      roughness: 0.88,
    });
    const cushionMat = new THREE.MeshStandardMaterial({
      color: secColor,
      map: textures.linen,
      roughness: 0.9,
    });

    const isL = item.variant === 'l_left' || item.variant === 'l_right';
    const seatH = 14 * S;
    const legH = 4 * S;
    const armW = 6 * S;
    const backT = 7 * S;

    if (isL) {
      const mainD = Math.min(d * 0.62, 36 * S);
      const chaiseW = Math.min(w * 0.44, 34 * S);
      const chaiseX = item.variant === 'l_left' ? -w / 2 + chaiseW / 2 : w / 2 - chaiseW / 2;

      // Main back base & cushions along -Z
      const mainBase = new THREE.Mesh(new THREE.BoxGeometry(w, seatH - legH, mainD), sofaMat);
      mainBase.position.set(0, legH + (seatH - legH) / 2, -d / 2 + mainD / 2);
      const backRest = new THREE.Mesh(new THREE.BoxGeometry(w, h - seatH, backT), sofaMat);
      backRest.position.set(0, seatH + (h - seatH) / 2, -d / 2 + backT / 2);

      // Chaise extension forward to +Z
      const chaiseBase = new THREE.Mesh(new THREE.BoxGeometry(chaiseW, seatH - legH, d), sofaMat);
      chaiseBase.position.set(chaiseX, legH + (seatH - legH) / 2, 0);

      // Side armrests
      const armL = new THREE.Mesh(new THREE.BoxGeometry(armW, h * 0.72 - legH, mainD), sofaMat);
      armL.position.set(-w / 2 + armW / 2, legH + (h * 0.72 - legH) / 2, -d / 2 + mainD / 2);
      const armR = new THREE.Mesh(new THREE.BoxGeometry(armW, h * 0.72 - legH, mainD), sofaMat);
      armR.position.set(w / 2 - armW / 2, legH + (h * 0.72 - legH) / 2, -d / 2 + mainD / 2);

      group.add(mainBase, backRest, chaiseBase, armL, armR);
    } else {
      const base = new THREE.Mesh(new THREE.BoxGeometry(w - armW * 1.4, seatH - legH, d), sofaMat);
      base.position.set(0, legH + (seatH - legH) / 2, 0);
      const backRest = new THREE.Mesh(new THREE.BoxGeometry(w, h - legH, backT), sofaMat);
      backRest.position.set(0, legH + (h - legH) / 2, -d / 2 + backT / 2);
      const armL = new THREE.Mesh(new THREE.BoxGeometry(armW, h * 0.74 - legH, d), sofaMat);
      armL.position.set(-w / 2 + armW / 2, legH + (h * 0.74 - legH) / 2, 0);
      const armR = new THREE.Mesh(new THREE.BoxGeometry(armW, h * 0.74 - legH, d), sofaMat);
      armR.position.set(w / 2 - armW / 2, legH + (h * 0.74 - legH) / 2, 0);

      group.add(base, backRest, armL, armR);

      // Seat cushions
      const count = item.variant === 'loveseat' ? 2 : 3;
      const cw = (w - armW * 2.1) / count;
      for (let i = 0; i < count; i++) {
        const cush = new THREE.Mesh(new THREE.BoxGeometry(cw - 0.06, 3.8 * S, d - backT), sofaMat);
        cush.position.set(-w / 2 + armW + cw * (i + 0.5), seatH + 1.8 * S, backT / 2);
        group.add(cush);
      }
    }

    if (item.showAccents !== false) {
      // Throw pillows
      for (const px of [-w * 0.34, w * 0.34]) {
        const tp = new THREE.Mesh(new THREE.BoxGeometry(14 * S, 13 * S, 4 * S), cushionMat);
        tp.position.set(px, seatH + 8 * S, -d / 2 + backT + 3.5 * S);
        tp.rotation.z = px < 0 ? 0.14 : -0.14;
        group.add(tp);
      }
    }
  } else if (item.type === 'tv_console') {
    const cabH = Math.min(h, 22 * S);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, cabH * 0.78, d), woodMat);
    body.position.y = cabH * 0.22 + (cabH * 0.78) / 2;
    group.add(body);

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.04, cabH * 0.22, 8), darkMetal);
        leg.position.set(sx * (w / 2 - 0.25), cabH * 0.11, sz * (d / 2 - 0.2));
        group.add(leg);
      }
    }

    // Center open shelf bay + side cabinet doors
    const bay = new THREE.Mesh(new THREE.BoxGeometry(w * 0.36, cabH * 0.45, 0.06), darkMetal);
    bay.position.set(0, cabH * 0.62, d / 2 + 0.02);
    group.add(bay);

    if (item.variant !== 'console_only' && h > 24 * S) {
      const diag = item.tvSize || 55;
      const tvW = Math.min(w * 1.15, diag * 0.87 * S);
      const tvH = Math.max(1.0, diag * 0.49 * S);
      const stand = new THREE.Mesh(new THREE.BoxGeometry(tvW * 0.28, 3 * S, 0.3), darkMetal);
      stand.position.set(0, cabH + 1.5 * S, -0.08);
      const bezel = new THREE.Mesh(new THREE.BoxGeometry(tvW, tvH, 1.5 * S), darkMetal);
      bezel.position.set(0, cabH + 3 * S + tvH / 2, -0.1);
      const screen = new THREE.Mesh(
        new THREE.BoxGeometry(tvW * 0.96, tvH * 0.93, 0.05),
        new THREE.MeshStandardMaterial({
          color: customTex ? '#ffffff' : isNight ? '#bae6fd' : '#0f172a',
          map: customTex || undefined,
          emissive: customTex ? '#ffffff' : '#60a5fa',
          emissiveMap: customTex || undefined,
          emissiveIntensity: isNight ? 1.55 : customTex ? 0.35 : 0.16,
          roughness: 0.18,
        })
      );
      screen.position.set(0, cabH + 3 * S + tvH / 2, -0.1 + 0.8 * S);
      group.add(stand, bezel, screen);

      if (isNight) {
        const tvGlow = new THREE.PointLight('#7dd3fc', 2.1, 14, 1.6);
        tvGlow.position.set(0, cabH + 3 * S + tvH * 0.5, 0.9);
        group.add(tvGlow);
      }
    }
  } else if (item.type === 'tv') {
    // Standalone TV (wall-mounted at elevation or freestanding, sized by diagonal inches)
    const diag = item.tvSize || 55;
    const tvW = Math.max(w * 0.95, diag * 0.8716 * S);
    const tvH = Math.max(h * 0.95, diag * 0.4903 * S);
    const mountY = baseElev > 0 ? baseElev : item.variant === 'wall_mount' ? 42 * S : 20 * S;
    const cy = mountY + tvH / 2;

    const bezel = new THREE.Mesh(new THREE.BoxGeometry(tvW, tvH, Math.min(d, 2.2 * S)), darkMetal);
    bezel.position.set(0, cy, 0);
    const screen = new THREE.Mesh(
      new THREE.BoxGeometry(tvW * 0.965, tvH * 0.94, 0.04),
      new THREE.MeshStandardMaterial({
        color: customTex ? '#ffffff' : isNight ? '#bae6fd' : '#0f172a',
        map: customTex || undefined,
        emissive: customTex ? '#ffffff' : '#60a5fa',
        emissiveMap: customTex || undefined,
        emissiveIntensity: isNight ? 1.65 : customTex ? 0.35 : 0.16,
        roughness: 0.16,
      })
    );
    screen.position.set(0, cy, Math.min(d, 2.2 * S) / 2 + 0.015);
    group.add(bezel, screen);

    if (item.variant === 'stand') {
      for (const sx of [-1, 1]) {
        const foot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3 * S, 0.75), darkMetal);
        foot.position.set(sx * tvW * 0.32, mountY - 1.5 * S, 0);
        group.add(foot);
      }
    } else {
      // Slim wall-mount bracket plate behind TV
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(tvW * 0.36, tvH * 0.36, 1.2 * S), darkMetal);
      bracket.position.set(0, cy, -0.14);
      group.add(bracket);
    }

    if (isNight) {
      const tvGlow = new THREE.PointLight('#7dd3fc', 2.2, 15, 1.6);
      tvGlow.position.set(0, cy, 1.0);
      group.add(tvGlow);
    }
  } else if (item.type === 'speaker') {
    const cabMat =
      item.variant === 'vintage_large'
        ? new THREE.MeshStandardMaterial({ color: secColor, map: textures.wood, roughness: 0.5 })
        : new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.48, metalness: 0.15 });
    const baffleMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.6 });
    const coneMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.4, metalness: 0.3 });
    const brassTrimMat = new THREE.MeshStandardMaterial({ color: '#d4a373', roughness: 0.35, metalness: 0.6 });
    const mountY = baseElev;

    if (item.variant === 'vintage_large') {
      // Big vintage square studio monitor (walnut enclosure + white waffle cone woofer + mid/tweeter)
      const cab = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), cabMat);
      cab.position.set(0, mountY + h / 2, 0);
      const baffle = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, h * 0.88, 0.04), baffleMat);
      baffle.position.set(0, mountY + h / 2, d / 2 - 0.01);
      const woofer = new THREE.Mesh(
        new THREE.CylinderGeometry(Math.min(w, h) * 0.3, Math.min(w, h) * 0.3, 0.06, 20),
        new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.75 })
      );
      woofer.rotation.x = Math.PI / 2;
      woofer.position.set(0, mountY + h * 0.36, d / 2 + 0.02);
      const dustCap = new THREE.Mesh(new THREE.SphereGeometry(Math.min(w, h) * 0.09, 10, 8), darkMetal);
      dustCap.position.set(0, mountY + h * 0.36, d / 2 + 0.04);
      const mid = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.14, w * 0.14, 0.06, 16), darkMetal);
      mid.rotation.x = Math.PI / 2;
      mid.position.set(-w * 0.18, mountY + h * 0.73, d / 2 + 0.02);
      const twt = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.08, w * 0.08, 0.06, 14), brassTrimMat);
      twt.rotation.x = Math.PI / 2;
      twt.position.set(w * 0.18, mountY + h * 0.75, d / 2 + 0.02);
      group.add(cab, baffle, woofer, dustCap, mid, twt);
    } else if (item.variant === 'center_channel') {
      // Horizontal Klipsch-style center channel: dual woofers flanking central horn tweeter
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), cabMat);
      body.position.set(0, mountY + h / 2, 0);
      const horn = new THREE.Mesh(new THREE.BoxGeometry(h * 0.55, h * 0.55, 0.05), baffleMat);
      horn.position.set(0, mountY + h / 2, d / 2 + 0.015);
      for (const sx of [-1, 1]) {
        const wfr = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.34, h * 0.25, 0.06, 18), coneMat);
        wfr.rotation.x = Math.PI / 2;
        wfr.position.set(sx * w * 0.31, mountY + h / 2, d / 2 + 0.02);
        group.add(wfr);
      }
      group.add(body, horn);
    } else if (item.variant === 'subwoofer') {
      const box = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.9, d), cabMat);
      box.position.set(0, mountY + h * 0.5, 0);
      const drv = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.36, w * 0.26, 0.06, 20), coneMat);
      drv.rotation.x = Math.PI / 2;
      drv.position.set(0, mountY + h * 0.5, d / 2 + 0.02);
      group.add(box, drv);
    } else {
      // Standard horn + woofer monitor on curved cradle stand (matching reference photo!)
      const cradleBase = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.42, w * 0.46, 0.06, 16, 1, false, 0, Math.PI * 1.4), darkMetal);
      cradleBase.position.set(0, mountY + 0.03, 0);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.86, d), cabMat);
      cab.position.set(0, mountY + h * 0.53, 0);
      const horn = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, w * 0.52, 0.05), baffleMat);
      horn.position.set(0, mountY + h * 0.72, d / 2 + 0.015);
      const twt = new THREE.Mesh(new THREE.SphereGeometry(w * 0.1, 10, 8), darkMetal);
      twt.position.set(0, mountY + h * 0.72, d / 2 + 0.03);
      const woofer = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.33, w * 0.24, 0.06, 18), coneMat);
      woofer.rotation.x = Math.PI / 2;
      woofer.position.set(0, mountY + h * 0.34, d / 2 + 0.02);
      group.add(cradleBase, cab, horn, twt, woofer);
    }
  } else if (item.type === 'coffee_table' || item.type === 'side_table') {
    const topThick = 1.6 * S;
    if (item.variant === 'kidney') {
      // Smooth organic asymmetric walnut kidney slab on 3 splayed tapered wood legs
      const shape = new THREE.Shape();
      shape.moveTo(-w * 0.48, 0);
      shape.bezierCurveTo(-w * 0.48, d * 0.55, -w * 0.1, d * 0.52, w * 0.12, d * 0.32);
      shape.bezierCurveTo(w * 0.34, d * 0.16, w * 0.5, d * 0.45, w * 0.48, -d * 0.06);
      shape.bezierCurveTo(w * 0.45, -d * 0.52, w * 0.05, -d * 0.46, -w * 0.18, -d * 0.34);
      shape.bezierCurveTo(-w * 0.38, -d * 0.24, -w * 0.48, -d * 0.36, -w * 0.48, 0);
      const geo = new THREE.ExtrudeGeometry(shape, { depth: topThick, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 });
      geo.rotateX(Math.PI / 2);
      const top = new THREE.Mesh(geo, woodMat);
      top.position.y = h;
      group.add(top);

      const legPts = [
        { x: -w * 0.34, z: -d * 0.16, rx: 0.12, rz: 0.14 },
        { x: 0.04, z: d * 0.18, rx: -0.1, rz: -0.02 },
        { x: w * 0.34, z: -d * 0.16, rx: 0.12, rz: -0.14 },
      ];
      for (const lp of legPts) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.045, h - topThick, 12), woodMat);
        leg.position.set(lp.x, (h - topThick) / 2, lp.z);
        leg.rotation.set(lp.rx, 0, lp.rz);
        group.add(leg);
      }
    } else if (item.variant === 'round' || item.variant === 'oval' || item.variant === 'hex') {
      const segs = item.variant === 'hex' ? 6 : 32;
      const r = 0.5;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(r, r, topThick, segs), woodMat);
      top.scale.set(w, 1, d);
      top.position.y = h - topThick / 2;
      const ped = new THREE.Mesh(
        new THREE.CylinderGeometry(Math.min(w, d) * 0.11, Math.min(w, d) * 0.19, h - topThick, 16),
        darkMetal
      );
      ped.position.y = (h - topThick) / 2;
      group.add(top, ped);
    } else if (item.variant === 'half_moon') {
      const shape = new THREE.Shape();
      shape.moveTo(-w / 2, -d / 2);
      shape.lineTo(w / 2, -d / 2);
      shape.absellipse(0, -d / 2, w / 2, d, 0, Math.PI, false, 0);
      const geo = new THREE.ExtrudeGeometry(shape, { depth: topThick, bevelEnabled: false });
      geo.rotateX(Math.PI / 2);
      const top = new THREE.Mesh(geo, woodMat);
      top.position.y = h;
      group.add(top);
      for (const lx of [-w * 0.36, 0, w * 0.36]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, h - topThick, 8), darkMetal);
        leg.position.set(lx, (h - topThick) / 2, lx === 0 ? d * 0.32 : -d * 0.3);
        group.add(leg);
      }
    } else {
      const top = new THREE.Mesh(new THREE.BoxGeometry(w, topThick, d), woodMat);
      top.position.y = h - topThick / 2;
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, 1 * S, d * 0.82), woodMat);
      shelf.position.y = 4.5 * S;
      group.add(top, shelf);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, h - topThick, 8), darkMetal);
          leg.position.set(sx * (w / 2 - 0.2), (h - topThick) / 2, sz * (d / 2 - 0.2));
          group.add(leg);
        }
      }
    }
  } else if (item.type === 'floor_pad') {
    let mapTex: THREE.Texture | null = customTex;
    if (!mapTex && item.variant !== 'solid' && item.woodTexture !== false) {
      const baseSrc = item.variant === 'tile' ? textures.rugPattern : textures.floorMap;
      const cloned = baseSrc.clone();
      cloned.needsUpdate = true;
      cloned.wrapS = cloned.wrapT = THREE.RepeatWrapping;
      cloned.repeat.set(Math.max(1, w / 8), Math.max(1, d / 8));
      mapTex = cloned;
    }
    const floorSlabMat = new THREE.MeshStandardMaterial({
      color: customTex ? '#ffffff' : baseColor,
      map: mapTex,
      roughness: item.variant === 'tile' ? 0.35 : 0.62,
      metalness: 0.05,
    });
    const slabMesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.02, d), floorSlabMat);
    slabMesh.position.y = 0.008;
    group.add(slabMesh);
  } else if (item.type === 'rug') {
    const rugMat = new THREE.MeshStandardMaterial({
      color: customTex ? '#ffffff' : baseColor,
      map: customTex || (item.variant === 'solid' ? textures.linen : textures.rugPattern),
      roughness: 0.95,
    });
    const rugMesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.025, d), rugMat);
    rugMesh.position.y = 0.015;
    group.add(rugMesh);
  } else if (item.type === 'plant') {
    const potH = h * 0.34;
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(w * 0.36, w * 0.26, potH, 18),
      new THREE.MeshStandardMaterial({ color: secColor, roughness: 0.6 })
    );
    pot.position.y = potH / 2;
    const soil = new THREE.Mesh(
      new THREE.CylinderGeometry(w * 0.34, w * 0.34, 0.06, 16),
      new THREE.MeshStandardMaterial({ color: '#3b2f2f', roughness: 0.95 })
    );
    soil.position.y = potH - 0.02;
    group.add(pot, soil);

    const leafMat = new THREE.MeshStandardMaterial({
      color: baseColor,
      roughness: 0.72,
      side: THREE.DoubleSide,
    });
    const leafCount = 7;
    for (let i = 0; i < leafCount; i++) {
      const a = (i / leafCount) * Math.PI * 2;
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(w * 0.26, 10, 8), leafMat);
      leaf.scale.set(0.7, 1.35, 0.25);
      leaf.position.set(Math.cos(a) * (w * 0.16), potH + h * 0.32 + (i % 2) * 0.22, Math.sin(a) * (w * 0.16));
      leaf.rotation.y = -a;
      leaf.rotation.x = 0.42;
      group.add(leaf);
    }
  } else if (item.type === 'empty_wall_shelf') {
    const mountY = baseElev > 0 ? baseElev : 54 * S;
    const plank = new THREE.Mesh(new THREE.BoxGeometry(w, Math.max(1.5 * S, 0.14), d), woodMat);
    plank.position.set(0, mountY, 0);
    group.add(plank);

    for (const bx of [-w * 0.35, w * 0.35]) {
      const br = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, d * 0.7), darkMetal);
      br.position.set(bx, mountY - 0.18, -d * 0.12);
      group.add(br);
    }

    if (item.variant === 'styled') {
      const book = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.65, d * 0.72),
        new THREE.MeshStandardMaterial({ color: '#60a5fa', roughness: 0.8 })
      );
      book.position.set(-w * 0.22, mountY + 0.38, 0);
      const vase = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.18, 0.55, 12),
        new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.35 })
      );
      vase.position.set(w * 0.22, mountY + 0.34, 0);
      group.add(book, vase);
    }
  } else if (item.type === 'bookshelf') {
    const sideT = 1.2 * S;
    const leftSide = new THREE.Mesh(new THREE.BoxGeometry(sideT, h, d), woodMat);
    leftSide.position.set(-w / 2 + sideT / 2, h / 2, 0);
    const rightSide = new THREE.Mesh(new THREE.BoxGeometry(sideT, h, d), woodMat);
    rightSide.position.set(w / 2 - sideT / 2, h / 2, 0);
    const backPanel = new THREE.Mesh(new THREE.BoxGeometry(w - sideT, h, 0.5 * S), woodMat);
    backPanel.position.set(0, h / 2, -d / 2 + 0.25 * S);
    group.add(leftSide, rightSide, backPanel);

    const tiers = h > 4 ? 5 : 3;
    for (let t = 0; t < tiers; t++) {
      const sy = (t / (tiers - 1)) * (h - 0.15) + 0.08;
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(w - sideT, 1.2 * S, d), woodMat);
      shelf.position.y = sy;
      group.add(shelf);

      if (item.variant === 'styled' && t < tiers - 1) {
        const bColors = ['#64748b', '#94a3b8', '#38bdf8', '#d97706', '#e2e8f0'];
        for (let b = 0; b < 5; b++) {
          const bk = new THREE.Mesh(
            new THREE.BoxGeometry(0.11, 0.65 + (b % 2) * 0.12, d * 0.65),
            new THREE.MeshStandardMaterial({ color: bColors[(b + t) % bColors.length], roughness: 0.82 })
          );
          bk.position.set(-w * 0.3 + b * 0.14, sy + 0.38, 0.04);
          group.add(bk);
        }
      }
    }
  } else if (item.type === 'dining_table') {
    const topThick = 1.6 * S;
    if (item.variant === 'round' || item.variant === 'oval') {
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, topThick, 32), woodMat);
      top.scale.set(w, 1, d);
      top.position.y = h - topThick / 2;
      const ped = new THREE.Mesh(
        new THREE.CylinderGeometry(Math.min(w, d) * 0.08, Math.min(w, d) * 0.14, h - topThick, 16),
        woodMat
      );
      ped.position.y = (h - topThick) / 2;
      group.add(top, ped);

      if (item.showAccents !== false) {
        const count = item.variant === 'oval' ? 6 : 4;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2;
          const ch = new THREE.Group();
          ch.position.set(Math.cos(a) * (w / 2 + 0.35), 0, Math.sin(a) * (d / 2 + 0.35));
          ch.rotation.y = -a + Math.PI / 2;
          const seat = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.12, 1.2), whiteFabric);
          seat.position.y = 1.45;
          const back = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 0.12), woodMat);
          back.position.set(0, 2.05, 0.54);
          ch.add(seat, back);
          group.add(ch);
        }
      }
    } else {
      const top = new THREE.Mesh(new THREE.BoxGeometry(w, topThick, d), woodMat);
      top.position.y = h - topThick / 2;
      group.add(top);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, h - topThick, 0.18), woodMat);
          leg.position.set(sx * (w / 2 - 0.25), (h - topThick) / 2, sz * (d / 2 - 0.25));
          group.add(leg);
        }
      }
    }
  } else if (item.type === 'kitchen_counter') {
    const cab = new THREE.Mesh(
      new THREE.BoxGeometry(w, h - 1.5 * S, d * 0.96),
      new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.55 })
    );
    cab.position.y = (h - 1.5 * S) / 2;
    const counterTop = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.08, 1.8 * S, d),
      new THREE.MeshStandardMaterial({ color: customTex ? '#ffffff' : '#f8fafc', map: customTex || undefined, roughness: 0.3 })
    );
    counterTop.position.y = h - 0.9 * S;
    group.add(cab, counterTop);

    if (item.variant === 'sink') {
      const basin = new THREE.Mesh(new THREE.BoxGeometry(24 * S, 0.15, 16 * S), stainlessMat);
      basin.position.set(0, h + 0.02, 0);
      const faucet = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.65, 10), stainlessMat);
      faucet.position.set(0, h + 0.32, -d * 0.3);
      group.add(basin, faucet);
    }
  } else if (item.type === 'fridge') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d * 0.92), stainlessMat);
    body.position.set(0, h / 2, -d * 0.04);
    const upperDoor = new THREE.Mesh(new THREE.BoxGeometry(w * 0.98, h * 0.64, 0.14), stainlessMat);
    upperDoor.position.set(0, h * 0.66, d * 0.45);
    const lowerDoor = new THREE.Mesh(new THREE.BoxGeometry(w * 0.98, h * 0.32, 0.14), stainlessMat);
    lowerDoor.position.set(0, h * 0.17, d * 0.45);
    const handle1 = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, h * 0.42, 8), darkMetal);
    handle1.position.set(-w * 0.38, h * 0.65, d * 0.52);
    const handle2 = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, h * 0.2, 8), darkMetal);
    handle2.position.set(-w * 0.38, h * 0.18, d * 0.52);
    group.add(body, upperDoor, lowerDoor, handle1, handle2);
  } else if (item.type === 'stove') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), stainlessMat);
    body.position.y = h / 2;
    const cooktop = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, 0.06, d * 0.92), darkMetal);
    cooktop.position.y = h + 0.02;
    const ovenWin = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.72, h * 0.42, 0.05),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.2, metalness: 0.5 })
    );
    ovenWin.position.set(0, h * 0.42, d / 2 + 0.02);
    group.add(body, cooktop, ovenWin);
    for (const bx of [-w * 0.24, w * 0.24]) {
      for (const bz of [-d * 0.2, d * 0.2]) {
        const burner = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.03, 8, 18), darkMetal);
        burner.rotation.x = Math.PI / 2;
        burner.position.set(bx, h + 0.07, bz);
        group.add(burner);
      }
    }
  } else if (item.type === 'bathtub') {
    const porcelain = new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.18, metalness: 0.08 });
    const outer = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), porcelain);
    outer.position.y = h / 2;
    const waterRim = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.84, 0.1, d * 0.74),
      new THREE.MeshStandardMaterial({ color: '#bae6fd', roughness: 0.15, opacity: 0.85, transparent: true })
    );
    waterRim.position.y = h - 0.15;
    group.add(outer, waterRim);
  } else if (item.type === 'sink_vanity') {
    const cab = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.9, d), woodMat);
    cab.position.y = (h * 0.9) / 2;
    const top = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.06, h * 0.1, d + 0.06),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.2 })
    );
    top.position.y = h * 0.95;
    const faucet = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.5, 8), stainlessMat);
    faucet.position.set(0, h + 0.22, -d * 0.3);
    group.add(cab, top, faucet);
  } else if (item.type === 'toilet') {
    const porcelain = new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.16 });
    const tank = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, h * 0.9, d * 0.32), porcelain);
    tank.position.set(0, (h * 0.9) / 2, -d * 0.32);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.42, w * 0.34, h * 0.52, 18), porcelain);
    bowl.position.set(0, (h * 0.52) / 2, d * 0.15);
    group.add(tank, bowl);
  } else if (item.type === 'bedside_table') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.75, d), woodMat);
    body.position.y = h * 0.25 + (h * 0.75) / 2;
    group.add(body);

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.04, h * 0.25, 8), woodMat);
        leg.position.set(sx * (w / 2 - 0.16), h * 0.125, sz * (d / 2 - 0.16));
        group.add(leg);
      }
    }

    const drawer = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.84, h * 0.28, 0.05),
      new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.55 })
    );
    drawer.position.set(0, h * 0.76, d / 2 + 0.02);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), brassMat);
    knob.position.set(0, h * 0.76, d / 2 + 0.07);
    group.add(drawer, knob);

    const lampOn = item.lightEnabled !== false;
    const lampCol = item.lightColor || '#ffcf87';
    const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.45, 16), brassMat);
    lampBase.position.set(0, h + 0.22, 0);
    const lampShade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.44, 0.55, 20),
      new THREE.MeshStandardMaterial({
        color: secColor,
        emissive: lampOn ? lampCol : '#000000',
        emissiveIntensity: lampOn ? (isNight ? 1.4 : 0.48) : 0,
        roughness: 0.75,
      })
    );
    lampShade.position.set(0, h + 0.65, 0);
    group.add(lampBase, lampShade);
    if (lampOn && isNight) {
      const pt = new THREE.PointLight(lampCol, (item.lightIntensity ?? 1.2) * 2.2, 13, 1.6);
      pt.position.set(0, h + 0.75, 0);
      group.add(pt);
    }
  } else if (item.type === 'dresser') {
    const isWalnut6 = item.variant === 'walnut_6drawer';
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.82, d), woodMat);
    body.position.y = h * 0.18 + (h * 0.82) / 2;
    const topCap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 1.1 * S, d + 0.06), woodMat);
    topCap.position.y = h;
    group.add(body, topCap);

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.04, h * 0.18, 8), darkMetal);
        leg.position.set(sx * (w / 2 - 0.25), h * 0.09, sz * (d / 2 - 0.22));
        group.add(leg);
      }
    }

    if (isWalnut6) {
      // 2-column × 3-row = 6 drawers with small dark round knobs (matching photo 3!)
      const colW = w * 0.455;
      for (const colX of [-w * 0.24, w * 0.24]) {
        for (let r = 0; r < 3; r++) {
          const dy = h * (0.31 + r * 0.255);
          const face = new THREE.Mesh(new THREE.BoxGeometry(colW, h * 0.21, 0.045), woodMat);
          face.position.set(colX, dy, d / 2 + 0.02);
          const knob = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), darkMetal);
          knob.position.set(colX, dy, d / 2 + 0.065);
          group.add(face, knob);
        }
      }
    } else {
      for (let r = 0; r < 3; r++) {
        const dy = h * (0.28 + r * 0.25);
        const face = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, h * 0.2, 0.04), woodMat);
        face.position.set(0, dy, d / 2 + 0.02);
        const handle = new THREE.Mesh(new THREE.BoxGeometry(w * 0.24, 0.05, 0.08), brassMat);
        handle.position.set(0, dy, d / 2 + 0.06);
        group.add(face, handle);
      }
    }
  } else if (item.type === 'vanity') {
    if (item.variant === 'trifold_walnut') {
      // Photo 1: Curved-end fluted walnut vanity (39"W x 14.5"D x 33"H table) + arched tri-fold mirror on top!
      const apronH = 7.2 * S;
      const pillBody = new THREE.Mesh(new THREE.BoxGeometry(w - d, apronH, d), woodMat);
      pillBody.position.y = h - apronH / 2 - 0.06;
      const topPlate = new THREE.Mesh(new THREE.BoxGeometry(w - d, 0.08, d), woodMat);
      topPlate.position.y = h - 0.04;
      group.add(pillBody, topPlate);

      for (const sx of [-1, 1]) {
        const endCyl = new THREE.Mesh(new THREE.CylinderGeometry(d / 2, d / 2, apronH, 18), woodMat);
        endCyl.position.set(sx * (w / 2 - d / 2), h - apronH / 2 - 0.06, 0);
        const topCap = new THREE.Mesh(new THREE.CylinderGeometry(d / 2 + 0.02, d / 2 + 0.02, 0.08, 18), woodMat);
        topCap.position.set(sx * (w / 2 - d / 2), h - 0.04, 0);

        // Thick fluted pedestal column legs
        const legCol = new THREE.Mesh(new THREE.CylinderGeometry(4.2 * S, 4.4 * S, h - apronH, 16), woodMat);
        legCol.scale.set(0.85, 1, 1.25);
        legCol.position.set(sx * (w * 0.26), (h - apronH) / 2, 0);
        group.add(endCyl, topCap, legCol);
      }

      // Fluted vertical slats + twin handles along front apron
      const slatCount = 16;
      for (let s = 0; s < slatCount; s++) {
        const sx = -w * 0.34 + (s / (slatCount - 1)) * (w * 0.68);
        const slat = new THREE.Mesh(new THREE.BoxGeometry(0.05, apronH * 0.92, 0.04), woodMat);
        slat.position.set(sx, h - apronH / 2 - 0.06, d / 2 + 0.015);
        group.add(slat);
      }
      for (const hx of [-0.07, 0.07]) {
        const hdl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.07), woodMat);
        hdl.position.set(hx, h - apronH / 2 - 0.06, d / 2 + 0.055);
        group.add(hdl);
      }

      // Arched wooden tri-fold mirror resting cleanly on top of the 33" table
      const mH = 22 * S;
      const cW = w * 0.42;
      const mirrorGlassMat = new THREE.MeshStandardMaterial({ color: '#dbeafe', metalness: 0.92, roughness: 0.07 });
      const centerFrame = new THREE.Mesh(new THREE.BoxGeometry(cW, mH * 0.85, 0.07), woodMat);
      centerFrame.position.set(0, h + mH * 0.425, -d * 0.28);
      const centerArch = new THREE.Mesh(new THREE.CylinderGeometry(cW * 0.45, cW * 0.45, 0.07, 16), woodMat);
      centerArch.rotation.x = Math.PI / 2;
      centerArch.position.set(0, h + mH * 0.76, -d * 0.28);
      const centerGlass = new THREE.Mesh(new THREE.BoxGeometry(cW * 0.88, mH * 0.78, 0.04), mirrorGlassMat);
      centerGlass.position.set(0, h + mH * 0.44, -d * 0.28 + 0.035);
      group.add(centerFrame, centerArch, centerGlass);

      for (const sx of [-1, 1]) {
        const wingW = w * 0.23;
        const wingGroup = new THREE.Group();
        wingGroup.position.set(sx * (cW / 2 + wingW * 0.46), h + mH * 0.36, -d * 0.22);
        wingGroup.rotation.y = sx * -0.28;
        const wf = new THREE.Mesh(new THREE.BoxGeometry(wingW, mH * 0.72, 0.06), woodMat);
        const wg = new THREE.Mesh(new THREE.BoxGeometry(wingW * 0.84, mH * 0.64, 0.04), mirrorGlassMat);
        wg.position.z = 0.03;
        wingGroup.add(wf, wg);
        group.add(wingGroup);
      }
    } else {
      const tableY = Math.min(h * 0.54, 30 * S);
      const top = new THREE.Mesh(new THREE.BoxGeometry(w, 2.5 * S, d), woodMat);
      top.position.y = tableY;
      group.add(top);

      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.045, tableY, 10), woodMat);
          leg.position.set(sx * (w / 2 - 2 * S), tableY / 2, sz * (d / 2 - 2 * S));
          group.add(leg);
        }
      }

      const mirrorH = Math.max(1.2, h - tableY);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, mirrorH, 1.5 * S), brassMat);
      frame.position.set(0, tableY + mirrorH / 2, -d / 2 + 1.5 * S);
      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.65, mirrorH * 0.9, 0.05),
        new THREE.MeshStandardMaterial({ color: '#dbeafe', metalness: 0.92, roughness: 0.08 })
      );
      glass.position.set(0, tableY + mirrorH / 2, -d / 2 + 2.3 * S);
      group.add(frame, glass);
    }
  } else if (item.type === 'desk') {
    if (item.variant === 'clean_walnut') {
      // Photo 2: Pure walnut desk (no clutter on top!) — left black fluted drawer, right open cubby, splayed tapered walnut legs
      const apronH = 5.2 * S;
      const topY = h - 1.2 * S;
      const top = new THREE.Mesh(new THREE.BoxGeometry(w, 1.4 * S, d), woodMat);
      top.position.y = h - 0.7 * S;
      const botShelf = new THREE.Mesh(new THREE.BoxGeometry(w * 0.98, 1.0 * S, d * 0.96), woodMat);
      botShelf.position.y = topY - apronH;
      const backApron = new THREE.Mesh(new THREE.BoxGeometry(w * 0.98, apronH, 0.06), woodMat);
      backApron.position.set(0, topY - apronH / 2, -d / 2 + 0.04);
      const sideR = new THREE.Mesh(new THREE.BoxGeometry(0.07, apronH, d * 0.96), woodMat);
      sideR.position.set(w / 2 - 0.04, topY - apronH / 2, 0);
      const divider = new THREE.Mesh(new THREE.BoxGeometry(0.07, apronH, d * 0.94), woodMat);
      divider.position.set(w * 0.14, topY - apronH / 2, 0);

      // Left 2/3 black ribbed fluted drawer front
      const drwW = w * 0.63;
      const blackDrawer = new THREE.Mesh(
        new THREE.BoxGeometry(drwW, apronH * 0.9, 0.08),
        new THREE.MeshStandardMaterial({ color: secColor, roughness: 0.65 })
      );
      blackDrawer.position.set(-w / 2 + drwW / 2 + 0.04, topY - apronH / 2, d / 2 - 0.04);
      group.add(top, botShelf, backApron, sideR, divider, blackDrawer);

      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const legH = topY - apronH;
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.045, legH, 12), woodMat);
          leg.position.set(sx * (w / 2 - 2.2 * S), legH / 2, sz * (d / 2 - 2 * S));
          leg.rotation.set(sz * 0.06, 0, sx * -0.06);
          group.add(leg);
        }
      }
    } else {
      const top = new THREE.Mesh(new THREE.BoxGeometry(w, 1.8 * S, d), woodMat);
      top.position.y = h - 0.9 * S;
      group.add(top);

      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.05, h - 1.4 * S, 10), darkMetal);
          leg.position.set(sx * (w / 2 - 2 * S), (h - 1.4 * S) / 2, sz * (d / 2 - 2 * S));
          group.add(leg);
        }
      }
    }
  } else if (item.type === 'chair') {
    const seatH = Math.min(h * 0.54, 18 * S);
    const seatMat = new THREE.MeshStandardMaterial({
      color: customTex ? '#ffffff' : baseColor,
      map: customTex || textures.linen,
      roughness: 0.85,
    });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, 2.6 * S, d * 0.85), seatMat);
    seat.position.y = seatH;
    group.add(seat);

    if (h > 22 * S) {
      const backH = h - seatH;
      const back = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, backH, 2.2 * S), seatMat);
      back.position.set(0, seatH + backH / 2, -d * 0.38);
      group.add(back);
    }

    if (item.variant === 'armchair') {
      for (const sx of [-1, 1]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(3.2 * S, 7 * S, d * 0.82), seatMat);
        arm.position.set(sx * (w * 0.42), seatH + 3.5 * S, 0);
        group.add(arm);
      }
    }

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.045, seatH, 10), darkMetal);
        leg.position.set(sx * (w * 0.35), seatH / 2, sz * (d * 0.34));
        group.add(leg);
      }
    }
  } else if (item.type === 'standing_mirror') {
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, 1.8 * S),
      new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.42, metalness: 0.4 })
    );
    frame.position.set(0, h / 2, 1.4 * S);
    frame.rotation.x = -0.09;

    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.9, h * 0.93, 0.05),
      new THREE.MeshStandardMaterial({ color: secColor, metalness: 0.95, roughness: 0.05 })
    );
    glass.position.set(0, h / 2, 2.4 * S);
    glass.rotation.x = -0.09;

    const easel = new THREE.Mesh(new THREE.BoxGeometry(w * 0.68, h * 0.7, 1.1 * S), darkMetal);
    easel.position.set(0, h * 0.35, -d * 0.25);
    easel.rotation.x = 0.26;

    group.add(frame, glass, easel);
  } else if (item.type === 'clothes_shelf') {
    const mountBottom = baseElev > 0 ? baseElev : 42 * S;
    const shelfTopY = mountBottom + h - 1.5 * S;

    const shelf = new THREE.Mesh(new THREE.BoxGeometry(w, 1.6 * S, d), woodMat);
    shelf.position.set(0, shelfTopY, 0);
    group.add(shelf);

    if (item.showAccents !== false) {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.3, 6 * S, d * 0.72),
        new THREE.MeshStandardMaterial({ color: '#e2e8f0', map: textures.linen, roughness: 0.9 })
      );
      box.position.set(-w * 0.24, shelfTopY + 3.8 * S, 0);
      const stack = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.26, 4.5 * S, d * 0.68),
        new THREE.MeshStandardMaterial({ color: '#94a3b8', map: textures.linen, roughness: 0.9 })
      );
      stack.position.set(w * 0.22, shelfTopY + 3 * S, 0);
      group.add(box, stack);
    }

    for (const bx of [-w * 0.36, w * 0.36]) {
      const vArm = new THREE.Mesh(new THREE.BoxGeometry(1.2 * S, 6 * S, 0.8 * S), darkMetal);
      vArm.position.set(bx, shelfTopY - 3.5 * S, -d / 2 + 0.4 * S);
      const hArm = new THREE.Mesh(new THREE.BoxGeometry(1.2 * S, 0.8 * S, d * 0.8), darkMetal);
      hArm.position.set(bx, shelfTopY - 1.1 * S, -d * 0.08);
      group.add(vArm, hArm);
    }

    const rodY = shelfTopY - 4.2 * S;
    for (const rx of [-w * 0.45, w * 0.45]) {
      const drop = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 4 * S, 8), darkMetal);
      drop.position.set(rx, shelfTopY - 2.1 * S, 0.05);
      group.add(drop);
    }
    const rod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, w * 0.92, 14),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.9, roughness: 0.18 })
    );
    rod.rotation.z = Math.PI / 2;
    rod.position.set(0, rodY, 0.05);
    group.add(rod);

    const shirtColors = ['#cbd5e1', '#60a5fa', '#e0b1cb', '#94a3b8', '#fbbf24', '#34d399', '#f8fafc'];
    const count = Math.max(4, Math.min(9, Math.floor((item.width - 6) / 5.2)));
    for (let i = 0; i < count; i++) {
      const gx = -w * 0.4 + (i / Math.max(1, count - 1)) * (w * 0.8);
      const dropMax = Math.max(1.2, rodY - mountBottom - 0.1);
      const shirtH = dropMax * (0.78 + (i % 3) * 0.1);

      const hanger = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, d * 0.72), woodMat);
      hanger.position.set(gx, rodY - 0.12, 0.05);
      const shirt = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, shirtH, d * 0.76),
        new THREE.MeshStandardMaterial({
          color: shirtColors[i % shirtColors.length],
          map: textures.linen,
          roughness: 0.88,
        })
      );
      shirt.position.set(gx, rodY - shirtH / 2 - 0.16, 0.05);
      group.add(hanger, shirt);
    }
  } else if (item.type === 'laundry_bin') {
    const binMat = new THREE.MeshStandardMaterial({
      color: customTex ? '#ffffff' : baseColor,
      map: customTex || textures.weave,
      roughness: 0.88,
    });
    if (item.variant === 'round') {
      const r = Math.min(w, d) / 2;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.94, r * 0.84, h * 0.92, 22), binMat);
      body.position.y = (h * 0.92) / 2;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.94, 0.06, 8, 24), woodMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = h - 0.06;
      group.add(body, rim);
    } else {
      const body = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, h * 0.92, d * 0.92), binMat);
      body.position.y = (h * 0.92) / 2;
      const rim = new THREE.Mesh(
        new THREE.BoxGeometry(w, 1.6 * S, d),
        new THREE.MeshStandardMaterial({ color: secColor, map: textures.wood, roughness: 0.62 })
      );
      rim.position.y = h - 0.8 * S;
      const liner = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.82, 2.2 * S, d * 0.82),
        new THREE.MeshStandardMaterial({ color: '#e2e8f0', map: textures.linen, roughness: 0.92 })
      );
      liner.position.y = h - 1.1 * S;
      group.add(body, rim, liner);
    }
  } else if (
    item.type === 'ceiling_light' ||
    item.type === 'floor_lamp' ||
    item.type === 'pendant_light' ||
    item.type === 'lone_light'
  ) {
    const isOn = item.lightEnabled !== false;
    const lCol = item.lightColor || '#ffe4b5';
    const emitInt = isOn ? (isNight ? 1.8 : 0.75) : 0;
    const glowMat = new THREE.MeshStandardMaterial({
      color: isOn ? '#ffffff' : '#64748b',
      emissive: isOn ? lCol : '#000000',
      emissiveIntensity: emitInt,
      roughness: 0.3,
    });

    if (item.type === 'ceiling_light') {
      const mountY = baseElev > 0 ? baseElev : 92 * S;
      const trim = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.48, w * 0.5, 0.14, 24), woodMat);
      trim.position.y = mountY;
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.38, w * 0.38, 0.16, 24), glowMat);
      lens.position.y = mountY - 0.02;
      group.add(trim, lens);
      if (isOn && isNight) {
        const pt = new THREE.PointLight(lCol, (item.lightIntensity ?? 1.8) * 3.2, 18, 1.5);
        pt.position.set(0, mountY - 0.6, 0);
        group.add(pt);
      }
    } else if (item.type === 'pendant_light') {
      const mountY = baseElev > 0 ? baseElev : 72 * S;
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.2, 8), darkMetal);
      cord.position.y = mountY + h + 0.9;
      const dome = new THREE.Mesh(new THREE.ConeGeometry(w * 0.5, h * 0.65, 24), woodMat);
      dome.position.y = mountY + h * 0.55;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(w * 0.22, 16, 16), glowMat);
      bulb.position.y = mountY + h * 0.3;
      group.add(cord, dome, bulb);
      if (isOn && isNight) {
        const pt = new THREE.PointLight(lCol, (item.lightIntensity ?? 1.75) * 3.0, 17, 1.5);
        pt.position.set(0, mountY + 0.1, 0);
        group.add(pt);
      }
    } else if (item.type === 'floor_lamp') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.38, w * 0.42, 0.12, 20), darkMetal);
      base.position.y = 0.06;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, h - 0.6, 12), darkMetal);
      pole.position.set(0, (h - 0.6) / 2, item.variant === 'arc' ? -d * 0.25 : 0);
      const shadeZ = item.variant === 'arc' ? d * 0.22 : 0;
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.34, w * 0.46, 0.85, 22), glowMat);
      shade.position.set(0, h - 0.45, shadeZ);
      group.add(base, pole, shade);
      if (item.variant === 'arc') {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, d * 0.5), darkMetal);
        arm.position.set(0, h - 0.05, 0);
        group.add(arm);
      }
      if (isOn && isNight) {
        const pt = new THREE.PointLight(lCol, (item.lightIntensity ?? 1.65) * 3.0, 16, 1.6);
        pt.position.set(0, h - 0.45, shadeZ);
        group.add(pt);
      }
    } else {
      // Lone Light / Wall Sconce
      const mountY = baseElev > 0 ? baseElev : 54 * S;
      const orb = new THREE.Mesh(
        item.variant === 'sconce'
          ? new THREE.CylinderGeometry(w * 0.4, w * 0.3, h * 0.9, 16)
          : new THREE.SphereGeometry(Math.min(w, d, h) * 0.48, 20, 16),
        glowMat
      );
      orb.position.y = mountY + h / 2;
      group.add(orb);
      if (isOn && isNight) {
        const pt = new THREE.PointLight(lCol, (item.lightIntensity ?? 2.1) * 3.5, 18, 1.5);
        pt.position.set(0, mountY + h / 2, 0);
        group.add(pt);
      }
    }
  } else if (item.type === 'custom_block') {
    const shapeMat = new THREE.MeshStandardMaterial({
      color: customTex ? '#ffffff' : baseColor,
      map: customTex || textures.wood,
      roughness: 0.55,
      metalness: 0.08,
    });
    const cy = baseElev + h / 2;
    const v = item.variant || 'box';
    if (v === 'cylinder') {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, h, 28), shapeMat);
      m.scale.set(w, 1, d);
      m.position.y = cy;
      group.add(m);
    } else if (v === 'sphere') {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 18), shapeMat);
      m.scale.set(w, h, d);
      m.position.y = cy;
      group.add(m);
    } else if (v === 'arch') {
      const shape = new THREE.Shape();
      shape.moveTo(-w / 2, 0);
      shape.lineTo(w / 2, 0);
      shape.lineTo(w / 2, Math.max(0.1, h - w * 0.35));
      shape.absarc(0, Math.max(0.1, h - w * 0.35), w / 2, 0, Math.PI, false);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
      geo.translate(0, 0, -d / 2);
      const m = new THREE.Mesh(geo, shapeMat);
      m.position.y = baseElev;
      group.add(m);
    } else if (v === 'l_block') {
      const shape = new THREE.Shape();
      shape.moveTo(-w / 2, -d / 2);
      shape.lineTo(w / 2, -d / 2);
      shape.lineTo(w / 2, 0);
      shape.lineTo(0, 0);
      shape.lineTo(0, d / 2);
      shape.lineTo(-w / 2, d / 2);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
      geo.rotateX(Math.PI / 2);
      const m = new THREE.Mesh(geo, shapeMat);
      m.position.y = baseElev + h;
      group.add(m);
    } else if (v === 'wedge') {
      const shape = new THREE.Shape();
      shape.moveTo(-d / 2, 0);
      shape.lineTo(d / 2, 0);
      shape.lineTo(-d / 2, h);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
      geo.rotateY(Math.PI / 2);
      geo.translate(-w / 2, 0, 0);
      const m = new THREE.Mesh(geo, shapeMat);
      m.position.y = baseElev;
      group.add(m);
    } else {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), shapeMat);
      m.position.y = cy;
      group.add(m);
    }
  } else if (item.type === 'hanging_lantern') {
    // Photo 5: Ribbed rice-paper globe pendant with concentric horizontal bamboo hoops + thin white cord
    const isOn = item.lightEnabled !== false;
    const lCol = item.lightColor || '#ffd18c';
    const mountY = baseElev > 0 ? baseElev : 68 * S;
    const cordMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.5 });
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 2.5, 8), cordMat);
    cord.position.y = mountY + h + 1.15;

    const shadeR = Math.min(w, d) * 0.5;
    const lanternMat = new THREE.MeshStandardMaterial({
      color: baseColor,
      emissive: isOn ? lCol : '#000000',
      emissiveIntensity: isOn ? (isNight ? 1.55 : 0.48) : 0,
      roughness: 0.85,
    });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 18), lanternMat);
    body.scale.set(w, h * (item.variant === 'bamboo' ? 1.08 : 0.94), d);
    body.position.y = mountY + h / 2;

    const topCollar = new THREE.Mesh(new THREE.CylinderGeometry(shadeR * 0.24, shadeR * 0.28, 0.05, 16), cordMat);
    topCollar.position.y = mountY + h - 0.04;
    const botCollar = new THREE.Mesh(new THREE.CylinderGeometry(shadeR * 0.18, shadeR * 0.16, 0.04, 16), cordMat);
    botCollar.position.y = mountY + 0.03;
    group.add(cord, body, topCollar, botCollar);

    // Fine concentric horizontal paper/bamboo ribbing all down the globe (matching reference photo!)
    const ringCount = 14;
    const ribMat = new THREE.MeshStandardMaterial({
      color: item.variant === 'bamboo' ? secColor : '#d6b48c',
      roughness: 0.72,
    });
    for (let r = 1; r <= ringCount; r++) {
      const frac = r / (ringCount + 1);
      const phi = frac * Math.PI;
      const ringRadius = Math.sin(phi) * shadeR * 1.006;
      const ringY = mountY + h / 2 - Math.cos(phi) * (h * 0.47);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(ringRadius, 0.008, 6, 24), ribMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = ringY;
      group.add(ring);
    }
    if (isOn && isNight) {
      const pt = new THREE.PointLight(lCol, (item.lightIntensity ?? 1.9) * 3.2, 18, 1.5);
      pt.position.set(0, mountY + h / 2, 0);
      group.add(pt);
    }
  } else if (item.type === 'string_lights') {
    const isOn = item.lightEnabled !== false;
    const lCol = item.lightColor || '#ffd896';
    const mountY = baseElev > 0 ? baseElev : 78 * S;
    const bulbCount = Math.max(6, Math.min(12, Math.floor(item.width / 8)));
    const curvePts: THREE.Vector3[] = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const sx = -w / 2 + t * w;
      const sag = Math.sin(t * Math.PI) * (h * 0.65);
      curvePts.push(new THREE.Vector3(sx, mountY + h - sag, 0));
    }
    const curve = new THREE.CatmullRomCurve3(curvePts);
    const wire = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 20, 0.022, 6, false),
      darkMetal
    );
    group.add(wire);

    const bulbMat = new THREE.MeshStandardMaterial({
      color: isOn ? '#fffbeb' : '#64748b',
      emissive: isOn ? lCol : '#000000',
      emissiveIntensity: isOn ? (isNight ? 2.2 : 0.7) : 0,
      roughness: 0.25,
    });
    for (let i = 1; i < bulbCount; i++) {
      const t = i / bulbCount;
      const p = curve.getPoint(t);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), bulbMat);
      bulb.position.set(p.x, p.y - 0.1, p.z);
      group.add(bulb);
    }
    if (isOn && isNight) {
      const pt = new THREE.PointLight(lCol, (item.lightIntensity ?? 1.5) * 2.2, 16, 1.6);
      pt.position.set(0, mountY + h * 0.4, 0.25);
      group.add(pt);
    }
  } else if (item.type === 'picture_frame') {
    const mountY = baseElev > 0 ? baseElev : 48 * S;
    const cy = mountY + h / 2;
    const frameOuter = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), woodMat);
    frameOuter.position.set(0, cy, 0);
    const matBoard = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.88, h * 0.88, 0.04),
      new THREE.MeshStandardMaterial({ color: secColor, roughness: 0.85 })
    );
    matBoard.position.set(0, cy, d / 2 + 0.01);

    const artMat = new THREE.MeshStandardMaterial({
      color: customTex ? '#ffffff' : '#64748b',
      map: customTex || textures.rugPattern,
      roughness: 0.45,
    });
    const mainPic = new THREE.Mesh(new THREE.BoxGeometry(w * 0.74, h * 0.74, 0.04), artMat);
    mainPic.position.set(0, cy, d / 2 + 0.03);
    group.add(frameOuter, matBoard, mainPic);

    if (item.variant === 'pip') {
      const pipTex = getCustomTexture(item.pipImage, onTextureReady);
      const pipFrame = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.34, h * 0.34, 0.05),
        new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.45 })
      );
      pipFrame.position.set(w * 0.22, cy - h * 0.2, d / 2 + 0.06);
      const pipPic = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.28, h * 0.28, 0.04),
        new THREE.MeshStandardMaterial({
          color: pipTex ? '#ffffff' : '#e2e8f0',
          map: pipTex || textures.linen,
          roughness: 0.35,
        })
      );
      pipPic.position.set(w * 0.22, cy - h * 0.2, d / 2 + 0.08);
      group.add(pipFrame, pipPic);
    }
  } else if (item.type === 'curtains') {
    const mountY = baseElev > 0 ? baseElev : 6 * S;
    const rod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, w + 0.4, 10),
      new THREE.MeshStandardMaterial({ color: secColor, metalness: 0.65, roughness: 0.35 })
    );
    rod.rotation.z = Math.PI / 2;
    rod.position.set(0, mountY + h, 0);
    group.add(rod);

    for (const sx of [-1, 1]) {
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), brassMat);
      finial.position.set(sx * (w / 2 + 0.22), mountY + h, 0);
      group.add(finial);
    }

    const fabricMat = new THREE.MeshStandardMaterial({
      color: customTex ? '#ffffff' : baseColor,
      map: customTex || textures.linen,
      transparent: item.variant === 'sheer',
      opacity: item.variant === 'sheer' ? 0.62 : 0.96,
      roughness: 0.9,
    });

    if (item.variant === 'sheer') {
      const pleats = 8;
      for (let p = 0; p < pleats; p++) {
        const px = -w * 0.46 + (p / (pleats - 1)) * (w * 0.92);
        const fold = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, h, 8), fabricMat);
        fold.position.set(px, mountY + h / 2, (p % 2 === 0 ? 1 : -1) * 0.05);
        group.add(fold);
      }
    } else {
      for (const side of [-1, 1]) {
        for (let p = 0; p < 4; p++) {
          const px = side * (w * 0.34 + (p - 1.5) * 0.14);
          const fold = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, h, 8), fabricMat);
          fold.position.set(px, mountY + h / 2, (p % 2 === 0 ? 1 : -1) * 0.05);
          group.add(fold);
        }
      }
    }
  } else if (item.type === 'books') {
    const cy = baseElev;
    const bColors = [baseColor, secColor, '#38bdf8', '#f43f5e', '#e2e8f0', '#34d399'];
    if (item.variant === 'stack') {
      for (let i = 0; i < 3; i++) {
        const bh = h / 3;
        const bk = new THREE.Mesh(
          new THREE.BoxGeometry(w * (1 - i * 0.08), bh * 0.9, d * (1 - i * 0.06)),
          new THREE.MeshStandardMaterial({ color: bColors[i % bColors.length], roughness: 0.82 })
        );
        bk.position.set(0, cy + bh * (i + 0.5), 0);
        bk.rotation.y = (i - 1) * 0.08;
        group.add(bk);
      }
    } else {
      const count = 6;
      const bw = (w * 0.9) / count;
      for (let i = 0; i < count; i++) {
        const bh = h * (0.78 + (i % 3) * 0.1);
        const bk = new THREE.Mesh(
          new THREE.BoxGeometry(bw * 0.88, bh, d * 0.9),
          new THREE.MeshStandardMaterial({ color: bColors[i % bColors.length], roughness: 0.8 })
        );
        bk.position.set(-w * 0.45 + bw * (i + 0.5), cy + bh / 2, 0);
        group.add(bk);
      }
    }
  } else if (item.type === 'monitor') {
    const mountY = baseElev;
    const count = item.variant === 'dual' ? 2 : 1;
    const singleW = count === 2 ? w * 0.47 : w;
    for (let i = 0; i < count; i++) {
      const mx = count === 2 ? (i === 0 ? -w * 0.25 : w * 0.25) : 0;
      const base = new THREE.Mesh(new THREE.BoxGeometry(singleW * 0.36, 0.06, d * 0.82), darkMetal);
      base.position.set(mx, mountY + 0.03, 0);
      const neck = new THREE.Mesh(new THREE.BoxGeometry(0.14, h * 0.42, 0.1), darkMetal);
      neck.position.set(mx, mountY + h * 0.22, -d * 0.16);
      const panelH = h * 0.68;
      const bezel = new THREE.Mesh(new THREE.BoxGeometry(singleW, panelH, 0.09), darkMetal);
      bezel.position.set(mx, mountY + h * 0.32 + panelH / 2, 0);
      const scr = new THREE.Mesh(
        new THREE.BoxGeometry(singleW * 0.95, panelH * 0.9, 0.04),
        new THREE.MeshStandardMaterial({
          color: customTex ? '#ffffff' : isNight ? '#bae6fd' : '#0f172a',
          map: customTex || undefined,
          emissive: customTex ? '#ffffff' : secColor,
          emissiveMap: customTex || undefined,
          emissiveIntensity: isNight ? 1.35 : 0.28,
          roughness: 0.2,
        })
      );
      scr.position.set(mx, mountY + h * 0.32 + panelH / 2, 0.05);
      group.add(base, neck, bezel, scr);
    }
  } else if (item.type === 'floor_trim') {
    const trimMat2 = new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.45 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.78, d), trimMat2);
    body.position.y = (h * 0.78) / 2;
    const topMolding = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.22, d * 0.72), trimMat2);
    topMolding.position.set(0, h * 0.89, -d * 0.1);
    group.add(body, topMolding);
  } else if (item.type === 'radiator') {
    const radMat = new THREE.MeshStandardMaterial({
      color: baseColor,
      metalness: 0.35,
      roughness: 0.45,
    });
    if (item.variant === 'modern') {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.88, d * 0.75), radMat);
      panel.position.y = h * 0.52;
      group.add(panel);
    } else {
      const fins = Math.max(6, Math.floor(item.width / 3));
      for (let f = 0; f < fins; f++) {
        const fx = -w * 0.46 + (f / (fins - 1)) * (w * 0.92);
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.14, h * 0.86, d * 0.9), radMat);
        fin.position.set(fx, h * 0.52, 0);
        group.add(fin);
      }
      const topPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, w * 0.96, 10), radMat);
      topPipe.rotation.z = Math.PI / 2;
      topPipe.position.y = h * 0.82;
      const botPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, w * 0.96, 10), radMat);
      botPipe.rotation.z = Math.PI / 2;
      botPipe.position.y = h * 0.18;
      const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.2, 8), brassMat);
      valve.position.set(w / 2 + 0.08, h * 0.18, 0);
      group.add(topPipe, botPipe, valve);
    }
  }

  tagMesh(group);

  if (isSelected || hasError || hasWarning) {
    const ringColor = hasError ? '#ef4444' : isSelected ? '#0a84ff' : '#f59e0b';
    const outlineGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(w + 0.14, 0.04, d + 0.14));
    const outline = new THREE.LineSegments(
      outlineGeo,
      new THREE.LineBasicMaterial({ color: ringColor })
    );
    outline.position.y = baseElev > 0 ? baseElev + h + 0.05 : 0.03;
    group.add(outline);
  }

  return group;
}

const BAKED_THUMB_CACHE: Record<string, string> = {};

export function getCachedThumbnails(): Record<string, string> {
  return BAKED_THUMB_CACHE;
}

/**
 * Generates crisp 3D preview PNG thumbnails lazily in small non-blocking slices (3 per frame)
 * into a persistent module-level cache so opening the Asset menu is always instant!
 */
export function scheduleLazyThumbnails(
  catalog: FurnitureCatalogItem[],
  presetSpecToBake: FurnitureCatalogItem | null,
  onProgress: (snapshot: Record<string, string>) => void
): () => void {
  if (typeof document === 'undefined') return () => {};

  const jobs: Array<{ key: string; aliasKey?: string; item: FurnitureItem }> = [];

  for (const spec of catalog) {
    const baseItem: FurnitureItem = {
      id: `${spec.type}-${spec.defaultVariant || 'default'}`,
      type: spec.type,
      name: spec.defaultName,
      x: 0,
      y: 0,
      width: spec.width,
      depth: spec.depth,
      height: spec.height,
      elevation: spec.defaultElevation,
      rotation: 0,
      color: spec.defaultColor,
      secondaryColor: spec.defaultSecondaryColor,
      frameColor: spec.defaultFrameColor,
      pillowColor: spec.defaultPillowColor,
      tvSize: spec.defaultTvSize,
      woodTexture: spec.defaultWoodTexture,
      variant: spec.defaultVariant,
      showAccents: spec.type === 'dining_table' ? false : true,
    };
    const vKey = `${spec.type}::variant::${spec.defaultVariant || 'default'}`;
    if (!BAKED_THUMB_CACHE[vKey]) {
      jobs.push({ key: vKey, aliasKey: !BAKED_THUMB_CACHE[spec.type] ? spec.type : undefined, item: baseItem });
    }
    if (presetSpecToBake && presetSpecToBake === spec && spec.presets) {
      for (const pr of spec.presets) {
        const pKey = `${spec.type}::${pr.label}`;
        if (!BAKED_THUMB_CACHE[pKey]) {
          jobs.push({
            key: pKey,
            item: {
              ...baseItem,
              id: pr.label,
              width: pr.width,
              depth: pr.depth,
              height: pr.height,
              elevation: pr.elevation ?? spec.defaultElevation,
              tvSize: pr.tvSize ?? spec.defaultTvSize,
              variant: pr.variant ?? spec.defaultVariant,
            },
          });
        }
      }
    }
  }

  if (jobs.length === 0) return () => {};

  const textures = getSharedTextures();
  const width = 220;
  const height = 152;
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  } catch {
    return () => {};
  }
  renderer.setSize(width, height);
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#232832');

  const stageMat = new THREE.MeshStandardMaterial({
    map: textures.floorMap,
    roughness: 0.72,
    metalness: 0.05,
  });
  const stageGeo = new THREE.PlaneGeometry(36, 36);
  const stage = new THREE.Mesh(stageGeo, stageMat);
  stage.rotation.x = -Math.PI / 2;
  scene.add(stage);

  const bgWallGeo = new THREE.PlaneGeometry(40, 20);
  const bgWallMat = new THREE.MeshStandardMaterial({ color: '#e5e7eb', roughness: 0.9 });
  const bgWall = new THREE.Mesh(bgWallGeo, bgWallMat);
  bgWall.position.set(0, 10, -9);
  scene.add(bgWall);

  const hemi = new THREE.HemisphereLight('#ffffff', '#475569', 1.15);
  const key = new THREE.DirectionalLight('#fff5e6', 1.35);
  key.position.set(6, 10, 7);
  scene.add(hemi, key);

  const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
  let idx = 0;
  let cancelled = false;
  let rafId = 0;

  const cleanup = () => {
    stageGeo.dispose();
    stageMat.dispose();
    bgWallGeo.dispose();
    bgWallMat.dispose();
    renderer.dispose();
  };

  const stepBatch = () => {
    if (cancelled) {
      cleanup();
      return;
    }
    const batchEnd = Math.min(jobs.length, idx + 3);
    for (; idx < batchEnd; idx++) {
      const job = jobs[idx];
      const previewItem: FurnitureItem = {
        ...job.item,
        x: 0,
        y: 0,
        elevation: job.item.elevation && job.item.elevation > 0 ? 12 : 0,
      };
      const mesh = buildFurnitureMesh(previewItem, textures, false, false, false);
      scene.add(mesh);

      const box = new THREE.Box3().setFromObject(mesh);
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z, 1.8);
      const dist = maxDim * 1.95;

      camera.position.set(center.x + dist * 0.72, center.y + dist * 0.62, center.z + dist * 0.85);
      camera.lookAt(center);
      renderer.render(scene, camera);
      const url = renderer.domElement.toDataURL('image/png');
      BAKED_THUMB_CACHE[job.key] = url;
      if (job.aliasKey && !BAKED_THUMB_CACHE[job.aliasKey]) {
        BAKED_THUMB_CACHE[job.aliasKey] = url;
      }
      scene.remove(mesh);
      disposeObject3D(mesh);
    }

    onProgress({ ...BAKED_THUMB_CACHE });

    if (idx < jobs.length) {
      rafId = requestAnimationFrame(stepBatch);
    } else {
      cleanup();
    }
  };

  rafId = requestAnimationFrame(stepBatch);

  return () => {
    cancelled = true;
    cancelAnimationFrame(rafId);
  };
}
