/**
 * Batch A 私有辅助（仅供 regions / north / northeast / loess / beijing）。
 * 复用 8a 已验收沙盘工具，并补充四大地理区域判定与批次内共享常量。
 */
import * as THREE from 'three';
import {
  CN,
  DEFAULT_CAM,
  addWorldLights,
  buildChinaTerrain,
  buildLonLatTube,
  buildGlowArc,
  chinaHeight,
  chinaLandMask,
  chinaOverviewPose,
  clamp,
  clearGroup,
  disposeObject3D,
  heightToY,
  isDarkTheme,
  lerp,
  lonLatToXZ,
  makeBoxBuilding,
  numOf,
  strOf,
  boolOf,
  pointOnLonLatPath,
  poseAt,
  smoothstep,
  tagLonLat,
  xzToLonLat,
} from '../8a/_helpersC';
import {
  QINLING_HUAIHE,
  annualRainMm,
  chinaElevM,
  defaultChinaPose,
  inChina,
  janTempC,
  julTempC,
  tempAt,
  createBasePlate,
  createOceanPlane,
  elevToY,
  latToZ,
  lonLatToWorld,
  lonToX,
} from '../8a/_helpersB';

export {
  CN,
  DEFAULT_CAM,
  addWorldLights,
  buildChinaTerrain,
  buildLonLatTube,
  buildGlowArc,
  chinaHeight,
  chinaLandMask,
  chinaOverviewPose,
  clamp,
  clearGroup,
  disposeObject3D,
  heightToY,
  isDarkTheme,
  lerp,
  lonLatToXZ,
  makeBoxBuilding,
  numOf,
  strOf,
  boolOf,
  pointOnLonLatPath,
  poseAt,
  smoothstep,
  tagLonLat,
  xzToLonLat,
  QINLING_HUAIHE,
  annualRainMm,
  chinaElevM,
  defaultChinaPose,
  inChina,
  janTempC,
  julTempC,
  tempAt,
  createBasePlate,
  createOceanPlane,
  elevToY,
  latToZ,
  lonLatToWorld,
  lonToX,
};

/** 四大地理区域 key（与 UI / 图例一致） */
export type GeoRegionKey = 'northwest' | 'north' | 'southwest' | 'south';

export const GEO_REGIONS: ReadonlyArray<{
  key: GeoRegionKey;
  name: string;
  color: string;
  emissive: string;
}> = [
  { key: 'northwest', name: '西北地区', color: '#c4a86a', emissive: '#8a6a38' },
  { key: 'north', name: '北方地区', color: '#8eb86a', emissive: '#5a8a3a' },
  { key: 'southwest', name: '青藏地区', color: '#9ab8d8', emissive: '#4a7aa8' },
  { key: 'south', name: '南方地区', color: '#6aaa78', emissive: '#3a7a4a' },
];

/** 按秦岭—淮河可调纬度划分南北；青藏按海拔与经度西段 */
export function geoRegionAt(lon: number, lat: number, dividerLat = 34): GeoRegionKey {
  const elev = chinaElevM(lon, lat);
  if (lon < 102 && elev > 2800) return 'southwest';
  if (lat >= dividerLat - 0.15) {
    if (lon < 108 && lat > 38) return 'northwest';
    return 'north';
  }
  if (lon < 103 && lat < 32 && elev > 2200) return 'southwest';
  return 'south';
}

export function regionColorFor(
  lon: number,
  lat: number,
  dividerLat: number,
  overlay: 'terrain' | 'rain' | 'temp',
): THREE.Color {
  if (overlay === 'rain') {
    const r = annualRainMm(lon, lat);
    const t = smoothstep(80, 1800, r);
    return new THREE.Color().setHSL(0.58 - t * 0.38, 0.55, 0.42 + t * 0.22);
  }
  if (overlay === 'temp') {
    const t = tempAt(1, lon, lat);
    const u = smoothstep(-18, 26, t);
    return new THREE.Color().setHSL(0.62 - u * 0.62, 0.65, 0.38 + u * 0.28);
  }
  const key = geoRegionAt(lon, lat, dividerLat);
  const meta = GEO_REGIONS.find((g) => g.key === key);
  return new THREE.Color(meta?.color ?? '#9a9a88');
}