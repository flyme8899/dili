import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { pageBySlug } from '@/data/catalog';
import {
  ISLAND_BANDS,
  ISLAND_PARTS,
  ISLAND_PEAK,
  ISLAND_PEAK2,
  ISLAND_SADDLE,
  bandForHeight,
  islandHeight,
} from '@/data/island';
import type { BookViewSnapshot, LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import type { LabEngineState } from '@/labs/shared/useLabEngine';
import { useLabEngine } from '@/labs/shared/useLabEngine';
import { LabBookLayout } from '@/components/lab/LabBookLayout';
import { MapZoomLightbox } from '@/components/lab/MapZoomLightbox';
import { Theater3D } from '@/components/lab/Theater3D';
import { TeacherDrawer } from '@/components/lab/TeacherDrawer';
import { ControlSection, PresetPills, TickSlider, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { visitPage } from '@/utils/storage';
import {
  CONTOUR_ROUTES,
  ContourStage,
  LANDFORM_SPOTS,
  LANDMARK_MAP,
  PART_MARKS,
  paintContourMap,
  type ContourSceneState,
  type ContourViewKey,
  type SnapLandmarkKey,
  type UV,
} from './contourStage';
import './contour.css';

const page = pageBySlug.get('contour')!;

const STEP_KEYS = ['alt', 'line', 'part', 'tint'] as const;
type StepKey = (typeof STEP_KEYS)[number];

const STEP_DEFAULT_VIEWS: readonly ContourViewKey[] = ['side', 'tilt', 'top', 'top'];

const LESSONS = [
  {
    key: 'alt',
    name: '海拔和相对高度',
    caption: '从海平面量起，小岛上每个地方都有自己的高度',
  },
  {
    key: 'line',
    name: '等高线',
    caption: '海水每涨 100 米，就在岸边留下一圈线',
  },
  {
    key: 'part',
    name: '山体的部位',
    caption: '在等高线地形图上找山峰、山脊、山谷、鞍部和陡崖',
  },
  {
    key: 'tint',
    name: '分层设色地形图',
    caption: '在等高线之间涂上颜色，一种颜色表示一段海拔',
  },
] as const;

const STEPS = LESSONS.map((lesson) => lesson.name);

const VIEWS: readonly TheaterViewOption[] = [
  ['side', '侧面看', '侧面'],
  ['tilt', '斜着看', '斜看'],
  ['top', '从正上方看', '正上方'],
];

const VIEW_KEYS: readonly ContourViewKey[] = ['side', 'tilt', 'top'];

const VIEW_LABELS: Record<ContourViewKey, string> = {
  side: '侧面看',
  tilt: '斜着看',
  top: '从正上方看',
};

const COMPARES: ReadonlyArray<{
  readonly key: string;
  readonly aKey: SnapLandmarkKey;
  readonly bKey: SnapLandmarkKey;
}> = [
  { key: 'peaks', aKey: 'peak', bKey: 'peak2' },
  { key: 'top', aKey: 'peak', bKey: 'village' },
  { key: 'light', aKey: 'light', bKey: 'village' },
  { key: 'east', aKey: 'peak2', bKey: 'light' },
];

const PART_DETAIL: Record<string, { readonly say: string; readonly look: string }> = {
  peak: {
    say: '中间高、四周低，等高线一圈套一圈。',
    look: '等高线闭合，数值从中间向四周越来越小',
  },
  ridge: {
    say: '从山顶往下伸出的一条高高的“背”，雨水从这里向两边流。',
    look: '等高线向海拔低的地方凸出',
  },
  valley: {
    say: '两侧高、中间低的长条凹地，常有河流。',
    look: '等高线向海拔高的地方凸出',
  },
  saddle: {
    say: '像一副马鞍：前后两头高，中间这一段低下去。',
    look: '两座山峰之间，相对低的地方',
  },
  cliff: {
    say: '近乎直上直下的崖壁，图上用专门的符号表示。',
    look: '几条等高线重叠在一起',
  },
};

const PART_WHY: Record<string, string> = {
  甲: '甲处的等高线闭合，数值从中间向四周越来越小，是山峰（东峰）。',
  乙: '乙处的等高线向海拔低的地方（西南）凸出，是山脊。',
  丙: '丙处的等高线向海拔高的地方（北）凸出，是山谷，谷里还有一条小河。',
  丁: '丁处在主峰和东峰两座山峰之间，比两边的山峰低，是鞍部。',
  戊: '戊处有好几条等高线重叠在一起，是陡崖。',
};

interface ChoiceQuestion {
  readonly q: string;
  readonly options: readonly string[];
  readonly answer: number;
  readonly why: string;
}

const ALT_QS: readonly ChoiceQuestion[] = [
  {
    q: '甲地海拔 1500 米，乙地海拔 600 米。两地的相对高度是多少？',
    options: ['900 米', '2100 米', '600 米'],
    answer: 0,
    why: '相对高度是两地海拔的差：1500 − 600 = 900 米。',
  },
  {
    q: '一座山峰海拔 2000 米，山脚下的村子海拔 400 米。山峰比村子高多少米？',
    options: ['400 米', '1600 米', '2400 米'],
    answer: 1,
    why: '比一比两地谁高、高多少，算的就是相对高度：2000 − 400 = 1600 米。',
  },
  {
    q: '某地的海拔是 −150 米，这说明什么？',
    options: ['比海平面高 150 米', '比海平面低 150 米', '比山脚低 150 米'],
    answer: 1,
    why: '海拔从海平面算起，海平面是 0 米。比海平面还低的地方，海拔写成负数。',
  },
  {
    q: '甲、乙两地的相对高度是 300 米，甲地海拔 500 米，乙地比甲地低。乙地海拔多少？',
    options: ['200 米', '300 米', '800 米'],
    answer: 0,
    why: '乙地比甲地低 300 米：500 − 300 = 200 米。',
  },
];

const LINE_QS: readonly ChoiceQuestion[] = [
  {
    q: '同一条等高线上的各点，海拔怎么样？',
    options: ['都相等', '越往东越高', '不一定'],
    answer: 0,
    why: '等高线就是把海拔相同的点连成的线，同一条线上的点海拔都相等。',
  },
  {
    q: '在等高距为 100 米的图上，A 点在 300 米和 400 米两条等高线之间。A 点的海拔可能是多少？',
    options: ['250 米', '350 米', '450 米'],
    answer: 1,
    why: 'A 点比 300 米高、比 400 米低，只能在 300—400 米之间。',
  },
  {
    q: '同一幅等高线地形图上，等高线越密集，说明坡怎么样？',
    options: ['越陡', '越缓', '和坡没关系'],
    answer: 0,
    why: '等高线密，说明走很短的水平距离就升高一个等高距，坡陡；等高线稀疏，坡缓。',
  },
  {
    q: '一幅图上相邻的两条等高线，一条是 200 米，一条是 400 米。这幅图的等高距是多少？',
    options: ['100 米', '200 米', '400 米'],
    answer: 1,
    why: '等高距是相邻两条等高线的高度差：400 − 200 = 200 米。',
  },
];

const TINT_QS: readonly ChoiceQuestion[] = [
  {
    q: '分层设色地形图上，蓝色一般表示什么？',
    options: ['海洋、湖泊等水域', '平原', '高山'],
    answer: 0,
    why: '蓝色表示水域，蓝色越深，水越深。',
  },
  {
    q: '小岛南边渔村一带涂的是绿色。这里的海拔大约在什么范围？',
    options: ['200 米以下', '500—1000 米', '1000 米以上'],
    answer: 0,
    why: '看图例：绿色是 0—200 米。',
  },
  {
    q: '从海边往主峰走，颜色从绿到黄、再到褐色。这说明海拔怎样变化？',
    options: ['越来越高', '越来越低', '没有变化'],
    answer: 0,
    why: '这幅图的图例从绿色到黄色、再到褐色，表示的海拔一段比一段高。',
  },
  {
    q: '小岛南部那片绿色的平地，海拔多在 200 米以下，地面平坦。它属于哪种地形？',
    options: ['山地', '平原', '丘陵'],
    answer: 1,
    why: '平原海拔多在 200 米以下，地面平坦开阔。',
  },
];

interface StepDidactics {
  readonly intro: string;
  readonly question: string;
  readonly answer: string;
  readonly points: readonly string[];
  readonly teacher: ReactNode;
}

const ROUTE_A = CONTOUR_ROUTES[0];
const ROUTE_B = CONTOUR_ROUTES[1];

const STEP_DIDACTICS: readonly StepDidactics[] = [
  {
    intro: `海拔是地面上一个地方高出海平面的垂直距离。小岛的主峰海拔 ${ISLAND_PEAK.z} 米，就是说它比海平面高 ${ISLAND_PEAK.z} 米。两个地方的海拔相减，得到的是它们之间的相对高度。`,
    question: '站在东峰上看主峰，主峰比你高多少米？站在渔村看主峰呢？',
    answer: `主峰比东峰高 ${ISLAND_PEAK.z} − ${ISLAND_PEAK2.z} = ${ISLAND_PEAK.z - ISLAND_PEAK2.z} 米，比渔村高 ${ISLAND_PEAK.z} − ${LANDMARK_MAP.village.z} = ${ISLAND_PEAK.z - LANDMARK_MAP.village.z} 米。海拔都从海平面量起，只有一个；相对高度要看和哪个地方比。`,
    points: [
      '海拔：地面上某个地点高出海平面的垂直距离。海平面的海拔是 0 米。',
      '相对高度：某个地点高出另一个地点的垂直距离，等于两地海拔的差。',
      '比海平面还低的地方，海拔写成负数。',
    ],
    teacher: (
      <>
        <h4>这一页要学生知道</h4>
        <p>海拔和相对高度的含义；已知两地海拔，会算相对高度。</p>
        <h4>可以这样上</h4>
        <ul>
          <li>依次点右页的四组地方，看水箱左边的标尺：红、蓝两段是两地的海拔，绿色那一段是相对高度。</li>
          <li>请学生上台拖小旗，自己挑两处，先估再读。</li>
          <li>点插图下面的“斜着看”，换个角度再看一遍；最后做“算一算”。</li>
        </ul>
        <h4>口径说明</h4>
        <p>
          小岛是虚构的。书里的模型高度放大了 3 倍（不然小岛扁得像一张饼），“拿出来看”时只放大约 2.2
          倍，更接近真实的样子；东西、南北方向都按比例。我国的海拔从黄海平均海平面起算，水准原点设在青岛。
        </p>
        <h4>学生常犯的错</h4>
        <ul>
          <li>把相对高度说成海拔。</li>
          <li>算相对高度时把两地的海拔相加。</li>
        </ul>
      </>
    ),
  },
  {
    intro:
      '把海拔相同的各点连成线，就是等高线。假如海平面一点点升高，每升高 100 米停一停：这时海水和小岛相接的那一圈，各处的海拔都一样，海水退下去后，留下的就是一条等高线。',
    question: '海水涨到 600 米时，岸边出现了两圈线；涨到 900 米时，又只剩一圈。这是为什么？',
    answer: `涨到 600 米时，主峰和东峰都还露在水面上，成了两座小岛，各有一圈岸线；东峰只有 ${ISLAND_PEAK2.z} 米高，涨到 900 米时已经淹没了，只剩主峰露在外面。等高线一圈套一圈，圈里面的地方比圈外面高。`,
    points: [
      '等高线：在地图上，把海拔相同的各点连接成的线。',
      '等高距：相邻两条等高线之间的高度差。同一幅图上，等高距相同。',
      '同一幅图上，等高线越密集，坡越陡；等高线越稀疏，坡越缓。',
      '用等高线表示地面高低起伏的地图，叫等高线地形图。',
    ],
    teacher: (
      <>
        <h4>这一页要学生知道</h4>
        <p>等高线、等高距的含义；同一幅图上，等高线的疏密和坡的陡缓。</p>
        <h4>可以这样上</h4>
        <ul>
          <li>点“一层层涨上去”，海水每涨到一个等高距停一下。请学生在停下时说出这圈线的海拔。</li>
          <li>涨完以后点“从正上方看”：模型上的一圈圈线，就成了一张等高线地形图。</li>
          <li>换一换等高距：50 米时线多、200 米时线少，地形还是那个地形。</li>
          <li>
            打开“比一比两条路”：两条路都从 100 米爬到 500 米，甲路走约 {ROUTE_A.runRounded} 米，乙路只走约{' '}
            {ROUTE_B.runRounded} 米。乙路那边等高线挤在一起，坡陡。
          </li>
        </ul>
        <h4>口径说明</h4>
        <p>
          “海平面升高”只是帮助理解等高线怎么画出来的比喻（常叫“水淹法”），不是真的海平面变化。两条路的长度按图上量的水平直线距离算，取到
          10 米。
        </p>
        <h4>学生常犯的错</h4>
        <ul>
          <li>以为等高线越密，山越高。</li>
          <li>以为两条等高线之间的地方，海拔就是两条线的数值之一。</li>
        </ul>
      </>
    ),
  },
  {
    intro:
      '等高线的形状，能告诉我们山的样子。山顶的线一圈套一圈；山脊和山谷的线都会弯出去，只是弯的方向相反；两座山之间低下去的地方是鞍部；好几条线挤成一条，就是陡崖。',
    question: '下雨的时候，雨水是顺着山脊流走，还是顺着山谷流走？小岛上的小河为什么在山谷里？',
    answer:
      '雨水从山脊向两边流下去，在山谷里汇集起来，所以山谷里常常有河流。山脊是“分水”的地方，山谷是“集水”的地方。',
    points: [
      '山峰：等高线闭合，数值从中间向四周逐渐降低。',
      '山脊：等高线向海拔低处凸出。',
      '山谷：等高线向海拔高处凸出，常有河流。',
      '鞍部：两座山峰之间相对低洼的部位。',
      '陡崖：几条等高线重叠的地方。',
    ],
    teacher: (
      <>
        <h4>这一页要学生知道</h4>
        <p>在等高线地形图上识别山峰、山脊、山谷、鞍部、陡崖。</p>
        <h4>可以这样上</h4>
        <ul>
          <li>点右页的五个部位，或者直接点图上的那个地方，图上会标出来；点插图下面的“斜着看”，对照模型看它真实的样子。</li>
          <li>山脊、山谷最容易混：先找到山顶，再看线往哪边弯。弯向低处是山脊，弯向高处是山谷。</li>
          <li>最后用“认一认”：图上标出甲、乙、丙、丁、戊，请学生说出是什么部位。</li>
        </ul>
        <h4>口径说明</h4>
        <p>鞍部的海拔约 {ISLAND_SADDLE.z} 米，是主峰和东峰之间最低的地方。陡崖的符号画成一道粗线，短齿朝向低处。</p>
        <h4>学生常犯的错</h4>
        <ul>
          <li>把山脊和山谷弄反。</li>
          <li>把等高线闭合的地方都当成山峰（闭合的圈里也可能更低，要看数值）。</li>
        </ul>
      </>
    ),
  },
  {
    intro:
      '在等高线地形图上，把不同的海拔范围涂上不同的颜色，就成了分层设色地形图。哪里高、哪里低，一眼就能看出来。',
    question:
      '这幅图上，渔村一带是绿色，主峰附近是褐色。假如另一幅图用别的颜色表示 0—200 米，还能只凭“绿色”判断哪里低吗？读分层设色地形图，先看什么？',
    answer:
      '不能只凭颜色猜。每幅图的颜色表示多高，要看它自己的图例，所以读图先看图例。一般的分层设色地形图上，绿色表示平原等低地，黄色、褐色表示较高的山地、高原，蓝色表示海洋，蓝色越深，海越深。',
    points: [
      '分层设色地形图：在等高线地形图上，用不同的颜色表示不同的海拔范围。',
      '一般用绿色表示平原等低地，黄色、褐色表示较高的山地、高原，蓝色表示海洋，颜色越深，海越深。',
      '读图先看图例。在分层设色地形图上，可以大致判断平原、丘陵、山地等地形。',
    ],
    teacher: (
      <>
        <h4>这一页要学生知道</h4>
        <p>分层设色地形图的读法；能在图上大致判断地形类型。</p>
        <h4>可以这样上</h4>
        <ul>
          <li>先关掉“涂上颜色”，再打开，对比同一张图有没有颜色时，哪个更容易看出高低。</li>
          <li>点图上的任意一处，读出那里的海拔，再到图例里找它的颜色。</li>
          <li>打开“标出地形类型”，看平原、丘陵、山地在图上各是什么颜色、等高线什么样子。</li>
        </ul>
        <h4>口径说明</h4>
        <p>
          小岛上只有平原、丘陵和山地；高原、盆地在大洲和中国的地形图上再认。这幅图的颜色分层（0—200、200—500、500—1000、1000
          米以上）是照着课本地图常用的分法画的。
        </p>
        <h4>学生常犯的错</h4>
        <ul>
          <li>不看图例，凭颜色深浅猜高低。</li>
          <li>把蓝色都当成河流湖泊，忘了海洋。</li>
        </ul>
      </>
    ),
  },
];

function legendFor(step: number, routes: boolean): readonly LegendItem[] {
  if (step === 0) {
    return [
      ['海拔：从海平面量起', '#b23a38', 'line'],
      ['相对高度：两地海拔的差', '#3d7a4f', 'line'],
      ['海平面', '#2b67a3', 'line'],
    ];
  }
  if (step === 1) {
    const items: LegendItem[] = [['海水留下的线（等高线）', '#5a3a22', 'line']];
    if (routes) items.push(['从 100 米爬到 500 米的两条路', '#b23a38', 'dash']);
    return items;
  }
  return [];
}

const INITIAL_EXTRA = {
  water: 0,
  mark: 0,
  interval: 100,
  tint: 0,
  part: null as string | null,
  flagA: [LANDMARK_MAP.peak.at[0], LANDMARK_MAP.peak.at[1]] as [number, number],
  flagB: [LANDMARK_MAP.peak2.at[0], LANDMARK_MAP.peak2.at[1]] as [number, number],
  snapA: 'peak' as string | null,
  snapB: 'peak2' as string | null,
  probe: null as [number, number] | null,
  allLines: false,
  kinds: false,
  routes: false,
  flooding: false,
  quizMark: null as string | null,
  quizAnswerPart: null as string | null,
  quizAnswered: false,
  legend: legendFor(0, false),
};

const num = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const bool = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback;

const strOrNull = (value: unknown): string | null => (typeof value === 'string' && value.length > 0 ? value : null);

const uv = (value: unknown, fallback: UV): UV => {
  if (Array.isArray(value) && value.length >= 2 && typeof value[0] === 'number' && typeof value[1] === 'number') {
    return [value[0], value[1]];
  }
  return fallback;
};

const viewKeyOf = (value: unknown, fallback: ContourViewKey = 'side'): ContourViewKey =>
  value === 'side' || value === 'tilt' || value === 'top' ? value : fallback;

function stepKeyOf(step: number): StepKey {
  return STEP_KEYS[Math.max(0, Math.min(STEP_KEYS.length - 1, step))];
}

function landmarkHeight(pt: UV, snap: string | null): number {
  if (snap && snap in LANDMARK_MAP) return LANDMARK_MAP[snap as SnapLandmarkKey].z;
  return Math.round(islandHeight(pt[0], pt[1]));
}

function landmarkName(snap: string | null, fallback: string): string {
  if (snap && snap in LANDMARK_MAP) return LANDMARK_MAP[snap as SnapLandmarkKey].name;
  return fallback;
}

function nearestLandmark(pt: UV, maxDist = 0.032): SnapLandmarkKey | null {
  let best: SnapLandmarkKey | null = null;
  let bestD = maxDist;
  for (const key of Object.keys(LANDMARK_MAP) as SnapLandmarkKey[]) {
    const lm = LANDMARK_MAP[key];
    const d = Math.hypot(lm.at[0] - pt[0], lm.at[1] - pt[1]);
    if (d < bestD) {
      bestD = d;
      best = key;
    }
  }
  return best;
}

function sceneStateFrom(state: LabEngineState): ContourSceneState {
  const step = Math.max(0, Math.min(3, Math.round(num(state.step, 0))));
  const key = stepKeyOf(step);
  return {
    step,
    view: viewKeyOf(state.view, STEP_DEFAULT_VIEWS[step]),
    water: num(state.water, 0),
    mark: num(state.mark, step >= 2 ? 9999 : 0),
    interval: num(state.interval, 100),
    tint: num(state.tint, key === 'tint' ? 1 : 0) > 0.5,
    allLines: bool(state.allLines, false),
    part: strOrNull(state.part),
    kinds: bool(state.kinds, false),
    routes: bool(state.routes, false),
    flagA: uv(state.flagA, LANDMARK_MAP.peak.at),
    flagB: uv(state.flagB, LANDMARK_MAP.peak2.at),
    snapA: strOrNull(state.snapA),
    snapB: strOrNull(state.snapB),
    probe: Array.isArray(state.probe) ? uv(state.probe, [0, 0]) : null,
    quizMark: strOrNull(state.quizMark),
    quizAnswerPart: strOrNull(state.quizAnswerPart),
    quizAnswered: bool(state.quizAnswered, false),
    labels: true,
  };
}

interface QuizCardProps {
  readonly stepKey: StepKey;
  readonly partQuizIndex: number;
  readonly partQuizPicked: number | null;
  readonly onStartPartQuiz: () => void;
  readonly onAnswerPartQuiz: (optionIndex: number) => void;
}

function ContourQuiz({
  stepKey,
  partQuizIndex,
  partQuizPicked,
  onStartPartQuiz,
  onAnswerPartQuiz,
}: QuizCardProps) {
  const [index, setIndex] = useState(-1);
  const [picked, setPicked] = useState<number | null>(null);

  useEffect(() => {
    setIndex(-1);
    setPicked(null);
  }, [stepKey]);

  if (stepKey === 'part') {
    const active = partQuizIndex >= 0 && partQuizIndex < PART_MARKS.length ? PART_MARKS[partQuizIndex] : null;
    const answerIndex = active ? ISLAND_PARTS.findIndex((item) => item.key === active.answer) : -1;
    const answerName = answerIndex >= 0 ? ISLAND_PARTS[answerIndex].name : '';
    return (
      <section className="quiz ct-quiz">
        <div className="quiz-head">
          <span>{active ? `认一认 · 第 ${partQuizIndex + 1} 题，共 ${PART_MARKS.length} 题` : '认一认'}</span>
          <b>5 题</b>
        </div>
        {active ? (
          <>
            <p className="quiz-q">图上标着“{active.mark}”的地方，是什么部位？</p>
            <div className="quiz-options">
              {ISLAND_PARTS.map((item, optIdx) => {
                const state =
                  partQuizPicked === null
                    ? undefined
                    : optIdx === answerIndex
                      ? 'correct'
                      : optIdx === partQuizPicked
                        ? 'wrong'
                        : 'muted';
                return (
                  <button
                    key={item.key}
                    type="button"
                    className={state}
                    onClick={() => onAnswerPartQuiz(optIdx)}
                    disabled={partQuizPicked !== null}
                  >
                    {item.name}
                  </button>
                );
              })}
            </div>
            {partQuizPicked !== null ? (
              <div className={`quiz-result${partQuizPicked === answerIndex ? ' ok' : ' no'}`}>
                <b>{partQuizPicked === answerIndex ? '答对了！' : `正确答案是“${answerName}”。`}</b>
                <span>{PART_WHY[active.mark]}</span>
              </div>
            ) : null}
            <div className="ct-quiz-actions">
              <button type="button" className="ct-btn-accent" onClick={onStartPartQuiz}>
                {partQuizIndex >= PART_MARKS.length - 1 ? '从头再来' : '下一题'}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="quiz-q">图上的五个地方，各是什么部位？</p>
            <p className="ct-quiz-sub">图上会标出甲、乙、丙、丁、戊。选好答案，图上会画出这个部位。</p>
            <div className="ct-quiz-actions">
              <button type="button" className="ct-btn-accent" onClick={onStartPartQuiz}>
                开始
              </button>
            </div>
          </>
        )}
      </section>
    );
  }

  const questions = stepKey === 'alt' ? ALT_QS : stepKey === 'line' ? LINE_QS : TINT_QS;
  const quizMeta =
    stepKey === 'alt'
      ? { label: '算一算', title: '算一算海拔和相对高度', sub: '四道题，用这一页的方法就能做。' }
      : stepKey === 'line'
        ? { label: '读一读', title: '读一读等高线地形图', sub: '四道题，看看等高线和坡度的规律。' }
        : { label: '看一看', title: '看颜色读分层设色地形图', sub: '四道题，先看图例再下结论。' };
  const question = index >= 0 ? questions[index] : null;

  const advance = () => {
    setIndex((prev) => (prev < 0 || prev >= questions.length - 1 ? 0 : prev + 1));
    setPicked(null);
  };

  return (
    <section className="quiz ct-quiz">
      <div className="quiz-head">
        <span>{question ? `${quizMeta.label} · 第 ${index + 1} 题，共 ${questions.length} 题` : quizMeta.label}</span>
        <b>{questions.length} 题</b>
      </div>
      {question ? (
        <>
          <p className="quiz-q">{question.q}</p>
          <div className="quiz-options">
            {question.options.map((option, optionIndex) => {
              const state =
                picked === null
                  ? undefined
                  : optionIndex === question.answer
                    ? 'correct'
                    : optionIndex === picked
                      ? 'wrong'
                      : 'muted';
              return (
                <button
                  key={option}
                  type="button"
                  className={state}
                  onClick={() => setPicked(optionIndex)}
                  disabled={picked !== null}
                >
                  {option}
                </button>
              );
            })}
          </div>
          {picked !== null ? (
            <div className={`quiz-result${picked === question.answer ? ' ok' : ' no'}`}>
              <b>{picked === question.answer ? '答对了！' : `正确答案是“${question.options[question.answer]}”。`}</b>
              <span>{question.why}</span>
            </div>
          ) : null}
          <div className="ct-quiz-actions">
            <button type="button" className="ct-btn-accent" onClick={advance}>
              {index >= questions.length - 1 ? '从头再来' : '下一题'}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="quiz-q">{quizMeta.title}</p>
          <p className="ct-quiz-sub">{quizMeta.sub}</p>
          <div className="ct-quiz-actions">
            <button type="button" className="ct-btn-accent" onClick={advance}>
              开始
            </button>
          </div>
        </>
      )}
    </section>
  );
}

export default function ContourLab() {
  const [paused2d, setPaused2d] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [sheetZoom, setSheetZoom] = useState(false);
  const [thinkOpen, setThinkOpen] = useState(false);
  const [partQuizIndex, setPartQuizIndex] = useState(-1);
  const [partQuizPicked, setPartQuizPicked] = useState<number | null>(null);

  const onPause2d = useCallback((paused: boolean) => setPaused2d(paused), []);
  const engineApi = useLabEngine({
    page,
    steps: STEPS,
    views: VIEW_KEYS,
    onPause2d,
    initialExtra: INITIAL_EXTRA,
  });
  const { state } = engineApi;
  const step = Math.max(0, Math.min(3, Math.round(num(state.step, 0))));
  const stepKey = stepKeyOf(step);
  const viewKey = viewKeyOf(state.view, STEP_DEFAULT_VIEWS[step]);
  const tintOn = num(state.tint, stepKey === 'tint' ? 1 : 0) > 0.5;
  const water = num(state.water, 0);
  const mark = num(state.mark, step >= 2 ? 9999 : 0);
  const interval = num(state.interval, 100);
  const flagA = uv(state.flagA, LANDMARK_MAP.peak.at);
  const flagB = uv(state.flagB, LANDMARK_MAP.peak2.at);
  const snapA = strOrNull(state.snapA);
  const snapB = strOrNull(state.snapB);
  const probe = Array.isArray(state.probe) ? uv(state.probe, [0, 0]) : null;
  const part = strOrNull(state.part);
  const allLines = bool(state.allLines, false);
  const kinds = bool(state.kinds, false);
  const routes = bool(state.routes, false);
  const flooding = bool(state.flooding, false);
  const quizMark = strOrNull(state.quizMark);
  const quizAnswerPart = strOrNull(state.quizAnswerPart);
  const quizAnswered = bool(state.quizAnswered, false);

  const stateRef = useRef(state);
  stateRef.current = state;
  const patchRef = useRef(engineApi.patchExtra);
  patchRef.current = engineApi.patchExtra;
  const bookViewRef = useRef<BookViewSnapshot>({ az: 0, el: 3, ox: 320, oy: 260, w: 640, h: 520, s: 460 });
  const prevStepRef = useRef<number | null>(null);

  // 页面标题与访问记录
  useEffect(() => {
    document.title = `${page.lab} · 粒子先生的地理小册`;
    visitPage(page);
    if (new URLSearchParams(window.location.search).get('theater') === '1') {
      engineApi.openTheater();
    }
    return () => {
      document.title = '粒子先生的地理小册';
    };
  }, [engineApi.openTheater]);

  // 切换知识点步骤时同步默认视角、图例与本步默认参数
  useEffect(() => {
    const isInitial = prevStepRef.current === null;
    prevStepRef.current = step;
    setThinkOpen(false);
    setPartQuizIndex(-1);
    setPartQuizPicked(null);

    const targetView = STEP_DEFAULT_VIEWS[step];
    if (!isInitial) {
      engineApi.engine.setView(targetView);
    }

    if (step === 0) {
      patchRef.current({
        water: 0,
        mark: 0,
        tint: 0,
        flooding: false,
        quizMark: null,
        quizAnswerPart: null,
        quizAnswered: false,
        legend: legendFor(0, false),
      });
      engineApi.engine.patchState?.({ pop: true });
    } else if (step === 1) {
      patchRef.current({
        water: 0,
        mark: 0,
        interval: 100,
        allLines: false,
        routes: false,
        tint: 0,
        flooding: false,
        quizMark: null,
        quizAnswerPart: null,
        quizAnswered: false,
        legend: legendFor(1, false),
      });
      engineApi.engine.patchState?.({ pop: true });
    } else if (step === 2) {
      patchRef.current({
        water: 0,
        mark: 9999,
        tint: 0,
        part: 'peak',
        flooding: false,
        quizMark: null,
        quizAnswerPart: null,
        quizAnswered: false,
        legend: legendFor(2, false),
      });
      engineApi.engine.patchState?.({ pop: true });
    } else {
      patchRef.current({
        water: 0,
        mark: 9999,
        tint: 1,
        kinds: false,
        probe: null,
        flooding: false,
        quizMark: null,
        quizAnswerPart: null,
        quizAnswered: false,
        legend: legendFor(3, false),
      });
      engineApi.engine.patchState?.({ pop: true });
    }
  }, [engineApi.engine, step]);

  // 第 2 步「一层层涨上去」：每涨到一个等高距停顿 420ms，2D 与 3D 共用
  useEffect(() => {
    if (!flooding || stepKey !== 'line') return;
    let raf = 0;
    let last = performance.now();
    let pauseUntil = 0;
    let current = num(stateRef.current.water, 0);
    let currentMark = num(stateRef.current.mark, 0);
    let stepSize = num(stateRef.current.interval, 100);
    let nextStop = Math.floor(current / stepSize + 1e-6) * stepSize + stepSize;

    const tick = (now: number) => {
      if (document.visibilityState === 'hidden') {
        last = now;
        raf = requestAnimationFrame(tick);
        return;
      }
      const dt = Math.min(0.06, (now - last) / 1000);
      last = now;
      if (now >= pauseUntil) {
        stepSize = num(stateRef.current.interval, 100);
        current = Math.min(1100, current + dt * 155);
        if (current >= nextStop && nextStop <= 1100) {
          current = nextStop;
          pauseUntil = now + 420;
          nextStop += stepSize;
        }
        currentMark = Math.max(currentMark, current);
        patchRef.current({ water: Math.round(current), mark: Math.round(currentMark) });
        if (current >= 1100) {
          patchRef.current({ water: 1100, mark: 1100, flooding: false });
          return;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [flooding, stepKey]);

  const setView = useCallback(
    (next: ContourViewKey) => {
      engineApi.setView(next);
    },
    [engineApi.setView],
  );

  const setFlag = useCallback((key: 'A' | 'B', next: UV, snap: string | null) => {
    patchRef.current(
      key === 'A'
        ? { flagA: [next[0], next[1]], snapA: snap }
        : { flagB: [next[0], next[1]], snapB: snap },
    );
  }, []);

  const setProbe = useCallback((next: UV) => {
    patchRef.current({ probe: [next[0], next[1]] });
  }, []);

  const clearPartQuiz = useCallback(() => {
    setPartQuizIndex(-1);
    setPartQuizPicked(null);
    patchRef.current({ quizMark: null, quizAnswerPart: null, quizAnswered: false });
  }, []);

  const setPart = useCallback(
    (next: string) => {
      setPartQuizIndex(-1);
      setPartQuizPicked(null);
      patchRef.current({ part: next, quizMark: null, quizAnswerPart: null, quizAnswered: false });
    },
    [],
  );

  const setWater = useCallback((next: number) => {
    const clamped = Math.max(0, Math.min(1100, Math.round(next)));
    const prevMark = num(stateRef.current.mark, 0);
    patchRef.current({
      water: clamped,
      mark: Math.max(prevMark, clamped),
      flooding: false,
    });
  }, []);

  const stepWater = useCallback((delta: 1 | -1) => {
    const curWater = num(stateRef.current.water, 0);
    const curInterval = num(stateRef.current.interval, 100);
    const prevMark = num(stateRef.current.mark, 0);
    const aligned =
      delta > 0
        ? (Math.floor(curWater / curInterval + 1e-6) + 1) * curInterval
        : (Math.ceil(curWater / curInterval - 1e-6) - 1) * curInterval;
    const clamped = Math.max(0, Math.min(1100, Math.round(aligned)));
    patchRef.current({
      water: clamped,
      mark: Math.max(prevMark, clamped),
      flooding: false,
    });
  }, []);

  const toggleFlood = useCallback(() => {
    const curFlood = bool(stateRef.current.flooding, false);
    if (curFlood) {
      patchRef.current({ flooding: false });
      return;
    }
    const curWater = num(stateRef.current.water, 0);
    if (curWater >= 1095) {
      patchRef.current({ water: 0, mark: 0, flooding: true });
    } else {
      patchRef.current({ flooding: true });
    }
  }, []);

  const eraseLines = useCallback(() => {
    patchRef.current({ water: 0, mark: 0, allLines: false, flooding: false });
  }, []);

  const setIntervalValue = useCallback((next: number) => {
    patchRef.current({ interval: next });
  }, []);

  const setTint = useCallback((next: boolean) => {
    patchRef.current({ tint: next ? 1 : 0 });
  }, []);

  const setAllLines = useCallback((next: boolean) => {
    patchRef.current({ allLines: next });
  }, []);

  const setKinds = useCallback((next: boolean) => {
    patchRef.current({ kinds: next });
  }, []);

  const setRoutes = useCallback((next: boolean) => {
    patchRef.current({
      routes: next,
      legend: legendFor(Math.round(num(stateRef.current.step, 1)), next),
    });
  }, []);

  const onBookView = useCallback((snap: BookViewSnapshot) => {
    bookViewRef.current = snap;
  }, []);

  // 第 3 步「认一认」测验（2D 与 3D 同步防剧透）
  const startPartQuiz = useCallback(() => {
    const nextIndex = partQuizIndex < 0 || partQuizIndex >= PART_MARKS.length - 1 ? 0 : partQuizIndex + 1;
    const item = PART_MARKS[nextIndex];
    setPartQuizIndex(nextIndex);
    setPartQuizPicked(null);
    patchRef.current({
      part: null,
      quizMark: item.mark,
      quizAnswerPart: item.answer,
      quizAnswered: false,
    });
    engineApi.setView('top');
  }, [engineApi.setView, partQuizIndex]);

  const answerPartQuiz = useCallback(
    (optionIndex: number) => {
      if (partQuizIndex < 0 || partQuizIndex >= PART_MARKS.length || partQuizPicked !== null) return;
      setPartQuizPicked(optionIndex);
      patchRef.current({ quizAnswered: true });
    },
    [partQuizIndex, partQuizPicked],
  );

  // 2D 书页快捷键（V 换视角、+/- 涨落水、P 涨水）
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (stateRef.current.full || zoomOpen || sheetZoom) return;
      const target = event.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;
      if (event.key === 'v' || event.key === 'V') {
        event.preventDefault();
        const cur = viewKeyOf(stateRef.current.view, STEP_DEFAULT_VIEWS[step]);
        const next = VIEW_KEYS[(VIEW_KEYS.indexOf(cur) + 1) % VIEW_KEYS.length];
        setView(next);
      } else if (stepKey === 'line' && (event.key === '+' || event.key === '=')) {
        event.preventDefault();
        stepWater(1);
      } else if (stepKey === 'line' && (event.key === '-' || event.key === '_')) {
        event.preventDefault();
        stepWater(-1);
      } else if (stepKey === 'line' && (event.key === 'p' || event.key === 'P')) {
        event.preventDefault();
        toggleFlood();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setView, sheetZoom, step, stepKey, stepWater, toggleFlood, zoomOpen]);

  // 3D 桥接对象
  const engine3d = useMemo(() => {
    const base = engineApi.engine;
    const proxy = Object.create(base) as LabEngine3DBridge<LabEngineState>;
    proxy.setFlagAt = (key, next, release) => {
      if (!next) return;
      const snap = nearestLandmark(next, release ? 0.036 : 0.026);
      const pos: UV = snap ? LANDMARK_MAP[snap].at : [next[0], next[1]];
      patchRef.current(
        key === 'A'
          ? { flagA: [pos[0], pos[1]], snapA: snap }
          : { flagB: [pos[0], pos[1]], snapB: snap },
      );
    };
    proxy.probeAt = (next) => {
      patchRef.current({ probe: [next[0], next[1]] });
    };
    proxy.pickPart = (next) => {
      setPartQuizIndex(-1);
      setPartQuizPicked(null);
      patchRef.current({ part: next, quizMark: null, quizAnswerPart: null, quizAnswered: false });
    };
    proxy.paintMap = (canvas) => {
      const rect = paintContourMap(canvas, {
        ...sceneStateFrom(stateRef.current),
        step: 2,
        view: 'top',
        water: 0,
        mark: 9999,
        allLines: true,
        tint: false,
        part: null,
        quizMark: null,
        routes: false,
      });
      return { x0: rect.x0, y0: rect.y0, x1: rect.x1, y1: rect.y1 };
    };
    proxy.bookView = () => bookViewRef.current;
    proxy.togglePop = () => {
      base.patchState?.({ pop: !Boolean(stateRef.current.pop) });
    };
    return proxy;
  }, [engineApi.engine]);

  const reset = useCallback(() => {
    clearPartQuiz();
    engineApi.engine.reset();
    engineApi.engine.setView(STEP_DEFAULT_VIEWS[0]);
    patchRef.current(INITIAL_EXTRA);
    engineApi.engine.patchState?.({ pop: true });
    setZoomOpen(false);
    setSheetZoom(false);
    setThinkOpen(false);
  }, [clearPartQuiz, engineApi.engine]);

  const lesson = LESSONS[step];
  const didactic = STEP_DIDACTICS[step];

  const aHeight = landmarkHeight(flagA, snapA);
  const bHeight = landmarkHeight(flagB, snapB);
  const aName = landmarkName(snapA, '红旗那里');
  const bName = landmarkName(snapB, '蓝旗那里');
  const hiHeight = Math.max(aHeight, bHeight);
  const loHeight = Math.min(aHeight, bHeight);
  const hiName = aHeight >= bHeight ? aName : bName;
  const loName = aHeight >= bHeight ? bName : aName;
  const diff = hiHeight - loHeight;
  const activePair =
    COMPARES.find(
      (item) => (item.aKey === snapA && item.bKey === snapB) || (item.aKey === snapB && item.bKey === snapA),
    )?.key ?? null;

  const probeHeight = probe ? Math.round(islandHeight(probe[0], probe[1])) : null;
  const probeBand = probeHeight === null ? null : bandForHeight(probeHeight);
  const activePart = ISLAND_PARTS.find((item) => item.key === part) ?? null;
  const activePartDetail = activePart ? PART_DETAIL[activePart.key] : null;
  const contourLimit = allLines ? ISLAND_PEAK.z : Math.min(mark, ISLAND_PEAK.z);
  const drawnContours = stepKey === 'line' ? Math.max(0, Math.floor(contourLimit / interval)) : 0;

  const renderViewButtons = (keys: readonly ContourViewKey[]) => (
    <div className="ct-inline-views">
      {keys.map((key) => (
        <button
          key={key}
          type="button"
          className={viewKey === key ? 'on' : undefined}
          aria-pressed={viewKey === key}
          onClick={() => setView(key)}
        >
          {VIEW_LABELS[key]}
        </button>
      ))}
    </div>
  );

  const buildStepControls = (in3d: boolean) => (
    <>
      {stepKey === 'alt' ? (
        <>
          <div className="ct-reading">
            <span className="big">{diff} 米</span>
            <span className="code">两地的相对高度</span>
          </div>
          <p className="ct-say">
            {aName}海拔 <b>{aHeight} 米</b>，{bName}海拔 <b>{bHeight} 米</b>。
            {diff > 0 ? (
              <>
                {hiName}比{loName}高 <b>{diff} 米</b>。
              </>
            ) : (
              '两个地方一样高。'
            )}
          </p>
          <div className="ct-calc">
            <div>
              <span>{aName}的海拔</span>
              <b>{aHeight} 米</b>
            </div>
            <div>
              <span>{bName}的海拔</span>
              <b>{bHeight} 米</b>
            </div>
            <div className="eq">
              <span>相对高度</span>
              <b>
                {hiHeight} − {loHeight} = {diff} 米
              </b>
            </div>
          </div>

          <ControlSection title="量哪两个地方" note="点一下，小旗插过去">
            <div className="ct-pairs">
              {COMPARES.map(({ key, aKey, bKey }) => {
                const lmA = LANDMARK_MAP[aKey];
                const lmB = LANDMARK_MAP[bKey];
                return (
                  <button
                    key={key}
                    type="button"
                    className={activePair === key ? 'on' : undefined}
                    aria-pressed={activePair === key}
                    onClick={() =>
                      patchRef.current({
                        flagA: [lmA.at[0], lmA.at[1]],
                        flagB: [lmB.at[0], lmB.at[1]],
                        snapA: aKey,
                        snapB: bKey,
                      })
                    }
                  >
                    <b>
                      {lmA.name} 和 {lmB.name}
                    </b>
                    <span>
                      {lmA.z} 米 · {lmB.z} 米
                    </span>
                  </button>
                );
              })}
            </div>
          </ControlSection>

          {!in3d ? (
            <ControlSection title="换个角度看" note="按 V 切换">
              {renderViewButtons(['side', 'tilt'])}
            </ControlSection>
          ) : null}
        </>
      ) : null}

      {stepKey === 'line' ? (
        <>
          <div className="ct-reading">
            <span className="big">{Math.round(water)} 米</span>
            <span className="code">
              {drawnContours > 0 ? `已留 ${drawnContours} 圈等高线` : '还没开始涨水'}
            </span>
          </div>

          <ControlSection title="让海水涨起来" note="每涨一个等高距留一圈线">
            <TickSlider label="海平面" value={water} min={0} max={1100} step={10} unit=" 米" onChange={setWater} />
            <div className="ct-action-row">
              <button
                type="button"
                className={`ct-pill${flooding ? ' on' : ''}`}
                aria-pressed={flooding}
                onClick={toggleFlood}
              >
                {flooding ? '停一停' : '一层层涨上去'}
              </button>
              <button type="button" className="ct-pill" onClick={eraseLines}>
                擦掉重来
              </button>
              <button
                type="button"
                className={`ct-pill${allLines ? ' on' : ''}`}
                aria-pressed={allLines}
                onClick={() => setAllLines(!allLines)}
              >
                画出所有的线
              </button>
            </div>
          </ControlSection>

          {!in3d ? (
            <ControlSection title="从正上方往下看" note="就是一张等高线地形图">
              {renderViewButtons(['tilt', 'top'])}
            </ControlSection>
          ) : (
            <ControlSection title="看一看" note="压扁对照纸面图">
              <div className="ct-action-row">
                <button
                  type="button"
                  className={`ct-pill${Boolean(state.pop) ? ' on' : ''}`}
                  aria-pressed={Boolean(state.pop)}
                  onClick={() => engine3d.togglePop?.()}
                >
                  {Boolean(state.pop) ? '压成地图' : '长成小岛'}
                </button>
              </div>
              <p className="ct-note-p">涨完以后点“压成地图”：小岛压扁，山坡上的线就是地图上的等高线。</p>
            </ControlSection>
          )}

          <ControlSection title="等高距" note="相邻两条等高线的高度差">
            <PresetPills
              items={[
                { key: '50', label: '50 米' },
                { key: '100', label: '100 米' },
                { key: '200', label: '200 米' },
              ]}
              active={String(interval)}
              onSelect={(key) => setIntervalValue(Number(key))}
            />
            <p className="ct-note-p">
              等高距 {interval} 米：每相差 {interval} 米画一圈线。线变密或变疏了，小岛本身并没有变。
            </p>
          </ControlSection>

          <ControlSection title="等高线的疏密和坡的陡缓" note="从 100 米爬到 500 米">
            <ToggleSwitch
              checked={routes}
              onChange={setRoutes}
              label="比一比两条路"
              hint="升高同样是 400 米，哪条路更省力"
            />
            {routes ? (
              <table className="ct-cmp-table">
                <thead>
                  <tr>
                    <th>路线</th>
                    <th>升高</th>
                    <th>水平距离</th>
                    <th>等高线</th>
                    <th>坡度</th>
                  </tr>
                </thead>
                <tbody>
                  {CONTOUR_ROUTES.map((route) => (
                    <tr key={route.key} style={{ ['--rc' as string]: route.tone }}>
                      <td>
                        <b className="ct-route-badge">{route.name}</b>
                      </td>
                      <td>400 米</td>
                      <td>约 {route.runRounded} 米</td>
                      <td>{route.key === 'a' ? '疏' : '密'}</td>
                      <td>
                        <b>{route.slopeLabel}</b>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </ControlSection>
        </>
      ) : null}

      {stepKey === 'part' ? (
        <>
          <ControlSection title="选一个山体部位" note="也可以直接点图上的部位">
            <div className="ct-part-cards">
              {ISLAND_PARTS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={part === item.key ? 'on' : undefined}
                  aria-pressed={part === item.key}
                  onClick={() => setPart(item.key)}
                  style={{ ['--pc' as string]: item.color }}
                >
                  <i />
                  <b>{item.name}</b>
                </button>
              ))}
            </div>
            {activePart && activePartDetail ? (
              <div className="ct-part-card" style={{ ['--pc' as string]: activePart.color }}>
                <p>
                  <b>{activePart.name}</b>：{activePartDetail.say}
                </p>
                <p className="look">
                  <span>在等高线地形图上</span>
                  {activePartDetail.look}
                </p>
              </div>
            ) : (
              <p className="ct-note-p">
                {quizMark ? `正在做“认一认”：请看图上标着“${quizMark}”的地方。` : '点上方按钮或图上的山体部位，查看等高线特征。'}
              </p>
            )}
          </ControlSection>

          {!in3d ? (
            <ControlSection title="对照着看" note="平面图 ↔ 立体模型">
              {renderViewButtons(['top', 'tilt'])}
            </ControlSection>
          ) : null}
        </>
      ) : null}

      {stepKey === 'tint' ? (
        <>
          <div className="ct-reading">
            <span className="big">
              {probeHeight === null ? '点一点' : probeHeight < 0 ? `水深 ${-probeHeight} 米` : `${probeHeight} 米`}
            </span>
            <span className="code">
              {probeHeight === null ? '图上任意一处' : probeHeight < 0 ? '海里' : '这里的海拔'}
            </span>
          </div>
          <p className="ct-say">
            {probeHeight === null ? (
              '点地图上的任意一处，读出它的海拔，再在图例里找到它的颜色。'
            ) : probeHeight < 0 ? (
              <>
                这里是海，涂的是<b>蓝色</b>。图上蓝色越深，海水越深。
              </>
            ) : (
              <>
                这里的海拔约 <b>{probeHeight} 米</b>，在图例里对应 <b>{probeBand?.label}</b>。
              </>
            )}
          </p>

          <div className="ct-band-legend">
            {ISLAND_BANDS.map((band) => (
              <div key={band.key} className={probeBand?.key === band.key ? 'on' : undefined}>
                <i style={{ background: band.color }} />
                <span>{band.label}</span>
              </div>
            ))}
          </div>

          <ControlSection title="给地图上色" note="一种颜色表示一段海拔">
            <ToggleSwitch checked={tintOn} onChange={setTint} label="涂上颜色（分层设色）" hint="用 6 档颜色表示不同海拔" />
            <ToggleSwitch checked={kinds} onChange={setKinds} label="标出地形类型" hint="在图上标出平原、丘陵、山地" />
          </ControlSection>

          <table className="ct-lf-table">
            <thead>
              <tr>
                <th>地形</th>
                <th>海拔</th>
                <th>样子</th>
              </tr>
            </thead>
            <tbody>
              {LANDFORM_SPOTS.map((spot) => (
                <tr key={spot.key}>
                  <td>
                    <b>{spot.name}</b>
                  </td>
                  <td>{spot.range}</td>
                  <td>{spot.look}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {!in3d ? (
            <ControlSection title="对照着看" note="平面图 ↔ 立体模型">
              {renderViewButtons(['top', 'tilt'])}
            </ControlSection>
          ) : null}
        </>
      ) : null}
    </>
  );

  const notes = (
    <>
      <div className="n-head">
        <span className="n-step">
          知识点 <b>{step + 1}</b> / 4
        </span>
        <h2 className="n-sub">{lesson.name}</h2>
        <p className="n-lead">{didactic.intro}</p>
      </div>
      <div className="n-body">
        {buildStepControls(false)}

        <section className="points">
          <h4>教材知识点</h4>
          <ol>
            {didactic.points.map((point, index) => (
              <li key={point}>
                <i>{index + 1}</i>
                <span>{point}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="think">
          <button type="button" className="think-q" onClick={() => setThinkOpen((open) => !open)}>
            <span>
              <em>想一想</em>
              {didactic.question}
            </span>
            <b>{thinkOpen ? '收起解析' : '看解析'}</b>
          </button>
          {thinkOpen ? (
            <div className="think-a">
              <p>{didactic.answer}</p>
            </div>
          ) : null}
        </section>

        <ContourQuiz
          stepKey={stepKey}
          partQuizIndex={partQuizIndex}
          partQuizPicked={partQuizPicked}
          onStartPartQuiz={startPartQuiz}
          onAnswerPartQuiz={answerPartQuiz}
        />
      </div>
      <div className="pager">
        <button type="button" disabled={step === 0} onClick={() => engineApi.setStep(step - 1)}>
          ← 上一步
        </button>
        <span>
          {STEPS.map((_, index) => (
            <i key={index} className={index === step ? 'on' : undefined} />
          ))}
        </span>
        <button type="button" disabled={step === STEPS.length - 1} onClick={() => engineApi.setStep(step + 1)}>
          下一步 →
        </button>
      </div>
    </>
  );

  return (
    <>
      <LabBookLayout
        page={page}
        steps={STEPS}
        step={step}
        onStep={engineApi.setStep}
        onOpen3d={engineApi.openTheater}
        onReset={reset}
        onTeach={() => (state.teachVisible ? engineApi.engine.closeTeacher() : engineApi.showTeacher())}
        stage={
          <ContourStage
            step={step}
            view={viewKey}
            water={water}
            mark={mark}
            interval={interval}
            tint={tintOn}
            allLines={allLines}
            part={part}
            kinds={kinds}
            routes={routes}
            flagA={flagA}
            flagB={flagB}
            snapA={snapA}
            snapB={snapB}
            probe={probe}
            quizMark={quizMark}
            quizAnswerPart={quizAnswerPart}
            quizAnswered={quizAnswered}
            paused={paused2d}
            onViewChange={setView}
            onFlag={setFlag}
            onProbe={setProbe}
            onPickPart={setPart}
            onStepWater={stepWater}
            onBookView={onBookView}
          />
        }
        notes={notes}
        stageFooter={
          <>
            <button type="button" className="zoom-btn" onClick={() => setZoomOpen(true)} title="放大看等高线图">
              放大
            </button>
            <button type="button" className="zoom-btn" onClick={() => setSheetZoom(true)} title="看书页插图">
              书页
            </button>
          </>
        }
      />
      <TeacherDrawer
        open={state.teachVisible}
        onClose={() => engineApi.engine.closeTeacher()}
        page={page}
        steps={STEPS}
        customBody={didactic.teacher}
      />
      <MapZoomLightbox open={sheetZoom} onClose={() => setSheetZoom(false)} page={page} />
      <MapZoomLightbox
        open={zoomOpen}
        onClose={() => setZoomOpen(false)}
        page={page}
        title={`一座小岛 · ${lesson.name}`}
        content={
          <ContourStage
            step={step}
            view={viewKey}
            water={water}
            mark={mark}
            interval={interval}
            tint={tintOn}
            allLines={allLines}
            part={part}
            kinds={kinds}
            routes={routes}
            flagA={flagA}
            flagB={flagB}
            snapA={snapA}
            snapB={snapB}
            probe={probe}
            quizMark={quizMark}
            quizAnswerPart={quizAnswerPart}
            quizAnswered={quizAnswered}
            compact
            onFlag={setFlag}
            onProbe={setProbe}
            onPickPart={setPart}
          />
        }
      />
      {state.full ? (
        <Theater3D
          page={page}
          steps={STEPS}
          views={VIEWS}
          state={state}
          engine={engine3d}
          onStep={engineApi.setStep}
          onSetView={engineApi.setView}
          onReset={reset}
          onClose={() => engine3d.finishClose()}
          onToggleTeacher={() => (state.teachVisible ? engine3d.closeTeacher() : engineApi.showTeacher())}
          onTogglePlay={() => engine3d.togglePop?.()}
          playActive={Boolean(state.pop)}
          playLabels={['长成小岛', '压成地图']}
          hintText="左键拖动旋转 · 右键或按住空格拖动平移 · 滚轮缩放 · 双击回位 · P 压成地图"
          hideSpin
          hidePlayToggle
          hideGenericReadouts
          teacherBody={didactic.teacher}
          consoleExtra={buildStepControls(true)}
        />
      ) : null}
    </>
  );
}
