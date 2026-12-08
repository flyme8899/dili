import type { ComponentType } from 'react';
import type { LabSlug } from '@/contracts/scene3d';

export type LabPageComponent = ComponentType;
export type LabLoader = () => Promise<{ default: LabPageComponent }>;

/**
 * 全站 4 册 23 单元 65 课的统一懒加载路由表（65/65 独立交互实验均已落地，零 GenericLab 占位）。
 */
export const labLoaders: Record<LabSlug, LabLoader> = {
  solar: () => import('./7a/solar'),
  shape: () => import('./7a/shape'),
  globe: () => import('./7a/globe'),
  rotation: () => import('./7a/rotation'),
  revolution: () => import('./7a/revolution'),
  scale: () => import('./7a/scale'),
  legend: () => import('./7a/legend'),
  contour: () => import('./7a/contour'),
  profile: () => import('./7a/profile'),
  mapchoice: () => import('./7a/mapchoice'),
  world: () => import('./7a/world'),
  drift: () => import('./7a/drift'),
  plates: () => import('./7a/plates'),
  weather: () => import('./7a/weather'),
  altitude: () => import('./7a/altitude'),
  rain: () => import('./7a/rain'),
  climate: () => import('./7a/climate'),
  zones: () => import('./7a/zones'),
  people: () => import('./7a/people'),
  language: () => import('./7a/language'),
  settlement: () => import('./7a/settlement'),
  tshirt: () => import('./7a/tshirt'),
  asia: () => import('./7b/asia'),
  asiarivers: () => import('./7b/asiarivers'),
  asiapop: () => import('./7b/asiapop'),
  japan: () => import('./7b/japan'),
  malacca: () => import('./7b/malacca'),
  india: () => import('./7b/india'),
  russia: () => import('./7b/russia'),
  mideast: () => import('./7b/mideast'),
  westeurope: () => import('./7b/westeurope'),
  savanna: () => import('./7b/savanna'),
  australia: () => import('./7b/australia'),
  usfarm: () => import('./7b/usfarm'),
  rainforest: () => import('./7b/rainforest'),
  antarctica: () => import('./7b/antarctica'),
  territory: () => import('./8a/territory'),
  provinces: () => import('./8a/provinces'),
  huline: () => import('./8a/huline'),
  ethnic: () => import('./8a/ethnic'),
  steps: () => import('./8a/steps'),
  isotherm: () => import('./8a/isotherm'),
  monsoon: () => import('./8a/monsoon'),
  rivers: () => import('./8a/rivers'),
  resources: () => import('./8a/resources'),
  landuse: () => import('./8a/landuse'),
  water: () => import('./8a/water'),
  transport: () => import('./8a/transport'),
  ricewheat: () => import('./8a/ricewheat'),
  industry: () => import('./8a/industry'),
  typhoon: () => import('./8a/typhoon'),
  regions: () => import('./8b/regions'),
  north: () => import('./8b/north'),
  northeast: () => import('./8b/northeast'),
  loess: () => import('./8b/loess'),
  beijing: () => import('./8b/beijing'),
  south: () => import('./8b/south'),
  delta: () => import('./8b/delta'),
  hkmacao: () => import('./8b/hkmacao'),
  taiwan: () => import('./8b/taiwan'),
  northwest: () => import('./8b/northwest'),
  tarim: () => import('./8b/tarim'),
  plateau: () => import('./8b/plateau'),
  sanjiang: () => import('./8b/sanjiang'),
  chinaworld: () => import('./8b/chinaworld'),
};

export function hasLab(slug: string): slug is LabSlug {
  return Object.prototype.hasOwnProperty.call(labLoaders, slug);
}

export const labSlugs = Object.keys(labLoaders) as LabSlug[];
