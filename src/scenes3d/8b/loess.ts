/**
 * `/loess` 黄土高原 + 绥德/洛川小流域水土保持暴雨沙盘（Pattern B · Batch A）
 */
import * as THREE from 'three';
import type { BaseLab3DState, LabEngine3DBridge, Scene3DModule, World3DLabelHelper } from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import {
  DEFAULT_CAM,
  addWorldLights,
  buildChinaTerrain,
  boolOf,
  clamp,
  disposeObject3D,
  isDarkTheme,
  lerp,
  lonLatToXZ,
  xzToLonLat,
  numOf,
  poseAt,
  smoothstep,
  strOf,
  tagLonLat,
} from './_helpersA';

export interface LoessState extends BaseLab3DState {
  basinSite?: string;
  landformType?: string;
  rainIntensity?: number;
  vegCover?: number;
  hasTerrace?: boolean;
  hasCheckDam?: boolean;
  modisYear?: number;
}

function loessGreen(year: number): number {
  return smoothstep(2000, 2024, clamp(year, 2000, 2024));
}

function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<LoessState> {
  const scene = new THREE.Scene();
  const lights = addWorldLights(scene, '#f0e8d8');
  const terrain = buildChinaTerrain({ tint: 'natural' });
  scene.add(terrain.root);
  // 黄土高原：在陕北一带刻出沟壑，而不是平滑坡上的圆柱
  const loessPos = terrain.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < loessPos.count; i += 1) {
    const x = loessPos.getX(i);
    const z = loessPos.getZ(i);
    const { lon, lat } = xzToLonLat(x, z);
    if (lon < 105.5 || lon > 111.5 || lat < 34.2 || lat > 39.2) continue;
    const ridge = Math.abs(Math.sin((lon - 106) * 11) * Math.cos((lat - 34) * 9));
    const gully = (1 - ridge) ** 2 * 0.7;
    loessPos.setY(i, Math.max(0.04, loessPos.getY(i) * (0.72 + 0.28 * ridge) - gully * 0.35));
  }
  loessPos.needsUpdate = true;
  terrain.mesh.geometry.computeVertexNormals();

  const plateauRoot = new THREE.Group();
  const basinRoot = new THREE.Group();
  scene.add(plateauRoot, basinRoot);

  // 塬梁峁川示意柱
  const landforms: ReadonlyArray<{ key: string; name: string; lon: number; lat: number; h: number }> = [
    { key: 'yuan', name: '塬', lon: 108.5, lat: 36.2, h: 0.25 },
    { key: 'liang', name: '梁', lon: 109.2, lat: 37.1, h: 0.55 },
    { key: 'mao', name: '峁', lon: 110.1, lat: 36.5, h: 0.85 },
    { key: 'chuan', name: '川', lon: 109.8, lat: 35.8, h: 0.12 },
  ];
  const lfMeshes: Array<{ mesh: THREE.Mesh; key: string }> = [];
  for (const lf of landforms) {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.1, 0.12, 6),
      new THREE.MeshStandardMaterial({ color: '#c8a870', roughness: 0.92 }),
    );
    const { x, z } = lonLatToXZ(lf.lon, lf.lat);
    mesh.position.set(x, terrain.sampleY(lf.lon, lf.lat) + lf.h / 2, z);
    mesh.userData.landformKey = lf.key;
    plateauRoot.add(mesh);
    lfMeshes.push({ mesh, key: lf.key });
  }

  // 小流域沙盘
  const basin = new THREE.Group();
  basin.position.set(-7, 0, 3);
  basinRoot.add(basin);
  const basinGround = new THREE.Mesh(
    new THREE.BoxGeometry(8, 0.14, 6),
    new THREE.MeshStandardMaterial({ color: '#b89868', roughness: 0.95 }),
  );
  basin.add(basinGround);

  const slopeL = new THREE.Mesh(
    new THREE.BoxGeometry(3.5, 1.2, 6),
    new THREE.MeshStandardMaterial({ color: '#a88858', roughness: 0.94 }),
  );
  slopeL.position.set(-2, 0.55, 0);
  slopeL.rotation.z = 0.35;
  basin.add(slopeL);

  const terraceGroup = new THREE.Group();
  basin.add(terraceGroup);
  for (let i = 0; i < 5; i += 1) {
    const step = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 0.12, 0.55),
      new THREE.MeshStandardMaterial({ color: '#9a8868', roughness: 0.9 }),
    );
    step.position.set(1.2, 0.2 + i * 0.22, -2 + i * 0.9);
    terraceGroup.add(step);
  }

  const dam = new THREE.Mesh(
    new THREE.BoxGeometry(0.35, 0.9, 2.2),
    new THREE.MeshStandardMaterial({ color: '#8a7868', roughness: 0.88 }),
  );
  dam.position.set(3.4, 0.55, 1.2);
  basin.add(dam);

  const channel = new THREE.Mesh(
    new THREE.BoxGeometry(5, 0.06, 0.4),
    new THREE.MeshStandardMaterial({ color: '#8a7050', transparent: true, opacity: 0.9 }),
  );
  channel.position.set(0.5, 0.12, 2.2);
  basin.add(channel);

  const rainCount = 180;
  const rainGeo = new THREE.BufferGeometry();
  const rainPos = new Float32Array(rainCount * 3);
  for (let i = 0; i < rainCount; i += 1) {
    rainPos[i * 3] = (Math.random() - 0.5) * 7;
    rainPos[i * 3 + 1] = 2 + Math.random() * 2;
    rainPos[i * 3 + 2] = (Math.random() - 0.5) * 5;
  }
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rain = new THREE.Points(
    rainGeo,
    new THREE.PointsMaterial({ color: '#a8c8e8', size: 0.05, transparent: true, opacity: 0.7, depthWrite: false }),
  );
  basin.add(rain);

  const mudMat = new THREE.MeshStandardMaterial({ color: '#8a6838', roughness: 0.85, emissive: '#5a4020', emissiveIntensity: 0.15 });
  const flow = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.08, 0.35), mudMat);
  flow.position.set(0.6, 0.16, 2.25);
  basin.add(flow);

  let themeDark = isDarkTheme();
  const baseLoessCol = new THREE.Color('#c8a868');
  const greenCol = new THREE.Color('#6a9860');
  const scrV = new THREE.Vector3();
  const isBasin = (state: LoessState, viewKey?: string): boolean => {
    const v = viewKey ?? strOf(state, 'view', '');
    if (v === 'basin') return true;
    if (v === 'plateau') return false;
    const site = strOf(state, 'basinSite', 'plateau');
    return site === 'suide' || site === 'luochuan';
  };

  const definition: ThemedWorld3DDefinition<LoessState> = {
    scene,
    exposure: 0.93,
    style: { bgTop: '#e8e0d0', bgBottom: '#f4eee4' },
    theme: { dark: { bgTop: '#18140e', bgBottom: '#221e18', exposure: 0.74 } },
    cam: DEFAULT_CAM,

    poseKey(state) {
      return `${strOf(state, 'view', 'plateau')}|${strOf(state, 'basinSite', 'plateau')}`;
    },

    pose(state, viewKey) {
      if (isBasin(state, viewKey)) {
        return { target: new THREE.Vector3(-7, 0.8, 3), az: 30, el: 26, dist: 10 };
      }
      return poseAt(109, 36.5, terrain.sampleY, { az: -28, el: 44, dist: 20 });
    },

    update(state, dt) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        lights.applyTheme(dark);
      }
      const onBasin = isBasin(state);
      plateauRoot.visible = !onBasin && strOf(state, 'landformType', '') !== 'basin';
      basinRoot.visible = onBasin;

      const year = numOf(state, 'modisYear', 2012);
      const green = loessGreen(year);
      for (const lf of lfMeshes) {
        (lf.mesh.material as THREE.MeshStandardMaterial).color.copy(baseLoessCol).lerp(greenCol, green * 0.65);
      }
      (basinGround.material as THREE.MeshStandardMaterial).color.copy(baseLoessCol).lerp(greenCol, green * 0.35);

      const lfType = strOf(state, 'landformType', 'all');
      for (const lf of lfMeshes) {
        lf.mesh.visible = lfType === 'all' || lfType === lf.key || !lfType;
      }

      terraceGroup.visible = boolOf(state, 'hasTerrace', false);
      dam.visible = boolOf(state, 'hasCheckDam', false);

      const rainI = clamp(numOf(state, 'rainIntensity', 0), 0, 1);
      const veg = clamp(numOf(state, 'vegCover', 0.35), 0, 1);
      const terrace = boolOf(state, 'hasTerrace', false) ? 0.25 : 0;
      const damB = boolOf(state, 'hasCheckDam', false) ? 0.2 : 0;
      const silt = rainI * (1 - veg - terrace - damB);
      const mud = lerp(0.15, 0.95, silt);
      mudMat.color.setHSL(0.1, 0.45, lerp(0.42, 0.28, mud));
      mudMat.emissiveIntensity = mud * 0.35;
      flow.scale.x = 0.4 + rainI * 0.9;
      flow.visible = rainI > 0.05;

      (rain.material as THREE.PointsMaterial).opacity = rainI > 0.02 ? 0.35 + rainI * 0.5 : 0.02;
      const rp = rainGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < rainCount; i += 1) {
        let y = rp.getY(i) - dt * (6 + rainI * 18);
        if (y < 0.15) y = 2 + Math.random() * 2;
        rp.setY(i, y);
      }
      rp.needsUpdate = true;

      basin.position.x = strOf(state, 'basinSite', 'suide') === 'luochuan' ? -6.5 : -7;
    },

    labels(helper: World3DLabelHelper, state, alpha) {
      if (isBasin(state)) {
        const site = strOf(state, 'basinSite', 'suide');
        const p = helper.scr(scrV.set(-7, 1.8, 3));
        if (p) {
          const veg = numOf(state, 'vegCover', 0.35);
          helper.tag('basin', `${site === 'luochuan' ? '洛川' : '绥德'}小流域 · 植被 ${(veg * 100).toFixed(0)}%`, p.x, p.y, {
            key: '#8a6838',
            size: 0.9,
            op: alpha,
          });
        }
        return;
      }
      tagLonLat(helper, 'loess', '黄土高原', 109, 36.5, terrain.sampleY, { key: '#c8a868', size: 0.9, op: alpha });
      for (const lf of landforms) {
        tagLonLat(helper, lf.key, lf.name, lf.lon, lf.lat, terrain.sampleY, { size: 0.78, op: alpha * 0.9 }, 0.4);
      }
    },

    pick(raycaster, state, engine: LabEngine3DBridge<LoessState>) {
      const objs = lfMeshes.map((l) => l.mesh);
      const hit = raycaster.intersectObjects(objs, false)[0];
      if (hit) {
        const key = String(hit.object.userData.landformKey ?? 'all');
        const lf = landforms.find((l) => l.key === key);
        engine.patchState?.({ landformType: key });
        if (lf) engine.pickAt3d?.(lf.lon, lf.lat, key);
        return;
      }
      if (basinRoot.visible) {
        engine.patchState?.({ hasTerrace: !boolOf(state, 'hasTerrace', false) });
        engine.pickAt3d?.(109.2, 37.1, 'basin');
      }
    },

    dispose() {
      terrain.dispose();
      rainGeo.dispose();
      (rain.material as THREE.Material).dispose();
      mudMat.dispose();
      disposeObject3D(plateauRoot);
      disposeObject3D(basinRoot);
      releaseWorldResources(scene);
    },
  };

  return definition;
}

const module = createWorldSceneModule<LoessState>(buildWorld);
export default module as unknown as Scene3DModule<BaseLab3DState>;