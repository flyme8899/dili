/**
 * `/asiapop` 亚洲人口与人均 GDP 三维柱图（Pattern B）。
 */
import * as THREE from 'three';
import type { BaseLab3DState, World3DLabelHelper } from '@/contracts/scene3d';
import { createWorldSceneModule, releaseWorldResources, type ThemedWorld3DDefinition, type WorldHostContext } from '@/components/three/worldHost';
import {
  SANDBOX_CAM,
  addSandboxLights,
  applySandboxTheme,
  clamp,
  createAsiaTerrain,
  createBasePlate,
  createOceanPlane,
  defaultAsiaPose,
  elevToY,
  gdpFactor,
  isDarkTheme,
  latToZ,
  lonToX,
  numOf,
  popFactor,
  strOf,
} from './_helpersA';

export interface AsiapopState extends BaseLab3DState {
  year?: number;
  barMetric?: string;
  overlay?: string;
  subregion?: string;
}

const BAR_COLS = 28;
const BAR_ROWS = 21;
const BAR_COUNT = BAR_COLS * BAR_ROWS;

function buildWorld(_host: WorldHostContext): ThemedWorld3DDefinition<AsiapopState> {
  const scene = new THREE.Scene();
  const sun = addSandboxLights(scene, { sun: 1.05 });
  scene.add(createBasePlate());
  scene.add(createOceanPlane());
  const terrain = createAsiaTerrain(64, '#b8c8a8');
  scene.add(terrain.mesh);

  const barGeo = new THREE.BoxGeometry(0.1, 1, 0.1);
  const barMat = new THREE.MeshStandardMaterial({ color: '#e85a4f', roughness: 0.55, metalness: 0.08 });
  const bars = new THREE.InstancedMesh(barGeo, barMat, BAR_COUNT);
  bars.castShadow = true;
  scene.add(bars);

  const shareCanvas = document.createElement('canvas');
  shareCanvas.width = 900;
  shareCanvas.height = 280;
  const shareCtx = shareCanvas.getContext('2d');
  if (shareCtx) {
    shareCtx.fillStyle = '#f4efe4';
    shareCtx.fillRect(0, 0, 900, 280);
    shareCtx.fillStyle = '#8c2f2a';
    shareCtx.font = 'bold 48px "PingFang SC", "Microsoft YaHei", sans-serif';
    shareCtx.fillText('亚洲人口约占世界的 59%', 36, 100);
    shareCtx.fillStyle = '#3a342c';
    shareCtx.font = '32px "PingFang SC", "Microsoft YaHei", sans-serif';
    shareCtx.fillText('东部、南部平原和沿海稠密', 36, 175);
    shareCtx.fillText('北部、中部稀少（2023）', 36, 230);
  }
  const shareTex = new THREE.CanvasTexture(shareCanvas);
  shareTex.colorSpace = THREE.SRGBColorSpace;
  const shareBoard = new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 1.62),
    new THREE.MeshBasicMaterial({ map: shareTex, toneMapped: false }),
  );
  shareBoard.visible = false;

  const people = new THREE.Group();
  const deck = new THREE.Mesh(
    new THREE.PlaneGeometry(7.4, 7.4),
    new THREE.MeshStandardMaterial({ color: '#efe6d4', roughness: 0.9 }),
  );
  deck.rotation.x = -Math.PI / 2;
  deck.position.set(lonToX(100), 0.08, latToZ(24));
  people.add(deck);
  const personGeo = new THREE.CapsuleGeometry(0.16, 0.28, 3, 8);
  const headGeo = new THREE.SphereGeometry(0.13, 8, 6);
  const shares: ReadonlyArray<readonly [number, string]> = [
    [59, '#d23b2e'],
    [18, '#3d8f4a'],
    [9, '#3a6fbf'],
    [8, '#e0a030'],
    [5, '#7a4ea3'],
    [1, '#4aa0c8'],
  ];
  let personIndex = 0;
  for (const [count, color] of shares) {
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
    for (let n = 0; n < count; n += 1) {
      const fig = new THREE.Mesh(personGeo, mat);
      const head = new THREE.Mesh(headGeo, mat);
      head.position.y = 0.38;
      fig.add(head);
      const col = personIndex % 10;
      const row = Math.floor(personIndex / 10);
      fig.position.set(lonToX(100) + (col - 4.5) * 0.42, 0.36, latToZ(24) + (4.5 - row) * 0.42);
      people.add(fig);
      personIndex += 1;
    }
  }
  scene.add(people);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const barMeta: Array<{ lon: number; lat: number }> = [];
  for (let row = 0; row < BAR_ROWS; row += 1) {
    for (let col = 0; col < BAR_COLS; col += 1) {
      const u = (col + 0.5) / BAR_COLS;
      const v = (row + 0.5) / BAR_ROWS;
      const lon = 40 + u * 110;
      const lat = -10 + v * 65;
      barMeta.push({ lon, lat });
    }
  }

  let themeDark = isDarkTheme();
  let smoothYear = 2000;
  const labelVec = new THREE.Vector3();

  const updateBars = (state: AsiapopState): void => {
    const year = clamp(numOf(state, 'year', 2000), 1950, 2024);
    smoothYear += (year - smoothYear) * 0.12;
    const metric = strOf(state, 'barMetric', 'pop');
    const popEra = (smoothYear - 1950) / 74;

    for (let i = 0; i < BAR_COUNT; i += 1) {
      const { lon, lat } = barMeta[i];
      const baseY = terrain.sampleY(lon, lat) + 0.02;
      let h = 0.05;
      let f = popFactor(lon, lat);
      if (metric === 'gdp') f = gdpFactor(lon, lat, smoothYear) * 0.7;
      if (metric === 'gdpPerCapita') f = gdpFactor(lon, lat, smoothYear) / (popFactor(lon, lat) + 0.2);
      h = 0.08 + f * (metric === 'pop' ? 2.8 * (0.4 + popEra) : 2.2);
      if (f < 0.06) h = 0.02;

      dummy.position.set(lonToX(lon), baseY + h / 2, latToZ(lat));
      dummy.scale.set(1, h, 1);
      dummy.updateMatrix();
      bars.setMatrixAt(i, dummy.matrix);

      const t = clamp(f / 1.5, 0, 1);
      if (metric === 'gdp' || metric === 'gdpPerCapita') {
        color.setHSL(0.12 + t * 0.08, 0.55, 0.45 + t * 0.15);
      } else {
        color.setHSL(0.02, 0.7, 0.42 + t * 0.22);
      }
      bars.setColorAt(i, color);
    }
    bars.instanceMatrix.needsUpdate = true;
    if (bars.instanceColor) bars.instanceColor.needsUpdate = true;
  };

  updateBars({ step: 0, full: true, closing: false, panel: false, teachVisible: false, view: 'overview', freeCam: false, viewSeq: 0, resetSeq: 0, legend: [] });

  return {
    scene,
    exposure: 0.95,
    style: { bgTop: '#dce8f0', bgBottom: '#f0ebe3' },
    theme: { dark: { bgTop: '#10161e', bgBottom: '#1a222a', exposure: 0.84 } },
    cam: SANDBOX_CAM,
    poseKey: (s) => `${s.view}|${strOf(s, 'barMetric', 'pop')}`,
    pose: (state, view) => {
      const v = view || state.view || 'overview';
      if (v === 'eastAsia') return defaultAsiaPose('eastAsia');
      if (v === 'southAsia') return defaultAsiaPose('southAsia');
      if (v === 'westAsia') return defaultAsiaPose('westAsia');
      return {
        target: new THREE.Vector3(lonToX(100), 0.6, latToZ(24)),
        az: 4,
        el: 50,
        dist: 16,
      };
    },
    update(state) {
      const dark = isDarkTheme();
      if (dark !== themeDark) {
        themeDark = dark;
        applySandboxTheme(scene, dark, { sun });
        barMat.emissive.set(dark ? '#2a1010' : '#000000');
        barMat.emissiveIntensity = dark ? 0.15 : 0;
      }
      const overlay = strOf(state, 'overlay', 'none');
      const terrainMat = terrain.mesh.material as THREE.MeshStandardMaterial;
      terrain.mesh.visible = overlay !== 'climate';
      terrainMat.transparent = overlay !== 'none';
      terrainMat.opacity = overlay === 'none' ? 1 : overlay === 'relief' ? 0.82 : 0.55;
      terrainMat.needsUpdate = true;
      updateBars(state);
      const viewName = strOf(state, 'view', 'overview');
      const showPeople = viewName === 'overview' && strOf(state, 'barMetric', 'pop') === 'pop';
      people.visible = showPeople;
      bars.visible = !showPeople;
    },
    labels(helper: World3DLabelHelper, state, alpha) {
      const metric = strOf(state, 'barMetric', 'pop');
      const titles: Record<string, string> = {
        pop: '人口分布 · 东亚与南亚最为稠密',
        gdp: '经济总量（示意柱高）',
        gdpPerCapita: '人均 GDP（示意）',
      };
      const viewName = strOf(state, 'view', 'overview');
      const peopleTitle = metric === 'pop' && (viewName === 'overview' || viewName === '');
      helper.hand('metric', peopleTitle ? '100 人里约 59 人在亚洲' : (titles[metric] ?? titles.pop), helper.VW * 0.5, helper.VH * 0.06, {
        color: '#c06f17',
        size: 0.86,
        op: alpha,
      });
      helper.tag('year', `${Math.round(smoothYear)} 年`, helper.VW * 0.5, helper.VH * 0.93, { key: '#8a5a2b', op: alpha });
      const ea = helper.scr(labelVec.set(lonToX(118), elevToY(200) + 1.2, latToZ(35)));
      if (ea) helper.tag('ea', '东亚稠密区', ea.x, ea.y, { op: alpha * 0.9, size: 0.8 });
    },
    hover(raycaster) {
      return raycaster.intersectObject(bars, false).length > 0 || raycaster.intersectObject(terrain.mesh, false).length > 0;
    },
    dispose() {
      terrain.dispose();
      barGeo.dispose();
      barMat.dispose();
      releaseWorldResources(scene);
    },
  };
}

export default createWorldSceneModule<AsiapopState>((host) => buildWorld(host));