import type {
  BaseLab3DState,
  LabSlug,
  Scene3DLabSlug,
  Scene3DModule,
  Scene3DRegistry,
} from '@/contracts/scene3d';

type Loader = () => Promise<{ default: Scene3DModule<BaseLab3DState> }>;

/**
 * 60 个 3D 实验的懒加载入口（四册 7a/7b/8a/8b 全部 60/60 已落地，零 Stub 占位）。
 */
const loaders: Record<Scene3DLabSlug, Loader> = {
  solar: () => import('./7a/solar').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  globe: () => import('./7a/globe').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  rotation: () => import('./7a/rotation').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  revolution: () => import('./7a/revolution').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  contour: () => import('./7a/contour').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  world: () => import('./7a/world').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  drift: () => import('./7a/drift').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  plates: () => import('./7a/plates').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  weather: () => import('./7a/weather').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  altitude: () => import('./7a/altitude').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  rain: () => import('./7a/rain').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  climate: () => import('./7a/climate').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  zones: () => import('./7a/zones').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  people: () => import('./7a/people').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  language: () => import('./7a/language').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  settlement: () => import('./7a/settlement').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  tshirt: () => import('./7a/tshirt').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  asia: () => import('./7b/asia').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  asiarivers: () => import('./7b/asiarivers').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  asiapop: () => import('./7b/asiapop').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  japan: () => import('./7b/japan').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  malacca: () => import('./7b/malacca').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  india: () => import('./7b/india').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  russia: () => import('./7b/russia').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  mideast: () => import('./7b/mideast').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  westeurope: () => import('./7b/westeurope').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  savanna: () => import('./7b/savanna').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  australia: () => import('./7b/australia').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  usfarm: () => import('./7b/usfarm').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  rainforest: () => import('./7b/rainforest').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  antarctica: () => import('./7b/antarctica').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  territory: () => import('./8a/territory').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  provinces: () => import('./8a/provinces').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  huline: () => import('./8a/huline').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  ethnic: () => import('./8a/ethnic').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  steps: () => import('./8a/steps').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  isotherm: () => import('./8a/isotherm').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  monsoon: () => import('./8a/monsoon').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  rivers: () => import('./8a/rivers').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  resources: () => import('./8a/resources').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  landuse: () => import('./8a/landuse').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  water: () => import('./8a/water').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  transport: () => import('./8a/transport').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  ricewheat: () => import('./8a/ricewheat').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  industry: () => import('./8a/industry').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  typhoon: () => import('./8a/typhoon').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  regions: () => import('./8b/regions').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  north: () => import('./8b/north').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  northeast: () => import('./8b/northeast').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  loess: () => import('./8b/loess').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  beijing: () => import('./8b/beijing').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  south: () => import('./8b/south').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  delta: () => import('./8b/delta').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  hkmacao: () => import('./8b/hkmacao').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  taiwan: () => import('./8b/taiwan').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  northwest: () => import('./8b/northwest').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  tarim: () => import('./8b/tarim').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  plateau: () => import('./8b/plateau').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  sanjiang: () => import('./8b/sanjiang').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
  chinaworld: () => import('./8b/chinaworld').then((module) => ({ default: module.default as Scene3DModule<BaseLab3DState> })),
};

const cache = new Map<Scene3DLabSlug, Scene3DModule<BaseLab3DState>>();

const hasScene3D = (slug: LabSlug): slug is Scene3DLabSlug =>
  Object.prototype.hasOwnProperty.call(loaders, slug);

const loadScene3D = async <TState extends BaseLab3DState = BaseLab3DState>(
  slug: Scene3DLabSlug,
): Promise<Scene3DModule<TState>> => {
  const cached = cache.get(slug);
  if (cached) return cached as Scene3DModule<TState>;
  const loader = loaders[slug];
  if (!loader) throw new Error(`Unknown Scene3D slug: ${slug}`);
  const loaded = await loader();
  cache.set(slug, loaded.default);
  return loaded.default as Scene3DModule<TState>;
};

const IMPLEMENTED_SCENE_SLUGS = [
  // 7a (17)
  'solar',
  'globe',
  'rotation',
  'revolution',
  'contour',
  'world',
  'drift',
  'plates',
  'weather',
  'altitude',
  'rain',
  'climate',
  'zones',
  'people',
  'language',
  'settlement',
  'tshirt',
  // 7b (14)
  'asia',
  'asiarivers',
  'asiapop',
  'japan',
  'malacca',
  'india',
  'russia',
  'mideast',
  'westeurope',
  'savanna',
  'australia',
  'usfarm',
  'rainforest',
  'antarctica',
  // 8a (15)
  'territory',
  'provinces',
  'huline',
  'ethnic',
  'steps',
  'isotherm',
  'monsoon',
  'rivers',
  'resources',
  'landuse',
  'water',
  'transport',
  'ricewheat',
  'industry',
  'typhoon',
  // 8b (14)
  'regions',
  'north',
  'northeast',
  'loess',
  'beijing',
  'south',
  'delta',
  'hkmacao',
  'taiwan',
  'northwest',
  'tarim',
  'plateau',
  'sanjiang',
  'chinaworld',
] as const satisfies ReadonlyArray<Scene3DLabSlug>;

export const scene3dRegistry: Scene3DRegistry = {
  hasScene3D,
  loadScene3D,
  async preloadScene3D(slug, options) {
    const module = await loadScene3D(slug);
    await module.prepareStage({ idle: options?.idle ?? true });
  },
  getImplementedSceneSlugs() {
    // Wave 5 全量收口：四册 7a(17) + 7b(14) + 8a(15) + 8b(14) 共 60/60 个非占位 3D 场景已全部落地。
    return IMPLEMENTED_SCENE_SLUGS;
  },
};

export const { hasScene3D: hasScene, loadScene3D: loadScene, preloadScene3D, getImplementedSceneSlugs } =
  scene3dRegistry;

export const scene3dStubSlugs: ReadonlyArray<Scene3DLabSlug> = [];
