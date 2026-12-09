import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { pageBySlug } from '@/data/catalog';
import type { LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import {
  ControlSection,
  PresetPills,
  Readout,
  TickSlider,
  ToggleSwitch,
} from '@/components/lab/ConsolePanel';
import {
  LessonBook,
  LessonNotesHead,
  LessonPager,
  LessonPoints,
  LessonQuiz,
  LessonThink,
  boolOf,
  numOf,
  useLessonRuntime,
  type LessonRuntime,
} from './_lessonKit';
import './drift.css';

const page = pageBySlug.get('drift')!;

const STEPS = ['沧海桑田的证据', '拼回一块大陆', '化石与地层对上了', '两亿年的漂移'] as const;
const VIEWS: TheaterViewOption[] = [
  ['overview', '大西洋全景', '全景'],
  ['atlantic', '贴近大西洋', '大西洋'],
  ['southpole', '南极上空', '南极'],
  ['top', '正上方', '俯看'],
];

const EVIDENCE = [
  {
    key: 'himalaya',
    title: '喜马拉雅山的海洋化石',
    text: '在海拔数千米的岩层里，找到了珊瑚、腕足类等海洋生物化石。今天的“世界屋脊”，曾经是一片海洋。',
    tag: '地壳抬升',
    color: '#b23a38',
  },
  {
    key: 'taiwan',
    title: '台湾海峡的古河道与水井',
    text: '台湾海峡海底保存着古河道、古森林遗迹；两岸的井里也曾发现相同的陆生动物遗骸。',
    tag: '海陆变迁',
    color: '#2b67a3',
  },
  {
    key: 'netherlands',
    title: '荷兰的围海造陆',
    text: '荷兰有约四分之一的土地低于海平面，人们筑堤排水、围海造陆，让“沧海”变成“桑田”。',
    tag: '人类活动',
    color: '#3d7a4f',
  },
] as const;

const BLOCKS = [
  { key: 'southamerica', name: '南美洲', now: [178, 238], past: [286, 244], rotNow: -8, rotPast: 26, color: '#c9771a', shape: 'sa' },
  { key: 'africa', name: '非洲', now: [392, 220], past: [354, 236], rotNow: 3, rotPast: -8, color: '#b8862f', shape: 'africa' },
  { key: 'northamerica', name: '北美洲', now: [158, 126], past: [264, 142], rotNow: 6, rotPast: 22, color: '#8f9a5e', shape: 'na' },
  { key: 'eurasia', name: '欧亚大陆', now: [440, 120], past: [418, 138], rotNow: -2, rotPast: -10, color: '#7f9a78', shape: 'eurasia' },
  { key: 'antarctica', name: '南极洲', now: [330, 276], past: [352, 266], rotNow: 0, rotPast: 12, color: '#dfe8ee', shape: 'antarctica' },
  { key: 'australia', name: '澳大利亚', now: [512, 298], past: [458, 292], rotNow: 8, rotPast: -24, color: '#c2a25e', shape: 'australia' },
  { key: 'india', name: '印度', now: [438, 232], past: [396, 256], rotNow: -18, rotPast: -42, color: '#b23a38', shape: 'india' },
] as const;

const INITIAL_EXTRA = {
  mya: 200,
  fitProgress: 0,
  showFossils: true,
  showStrata: true,
  play: false,
} as const;

const STEP_DEFAULTS: Record<number, Record<string, unknown>> = {
  0: { mya: 200, fitProgress: 0, showFossils: true, showStrata: true, play: false },
  1: { mya: 0, fitProgress: 0, showFossils: true, showStrata: false, play: false },
  2: { mya: 0, fitProgress: 1, showFossils: true, showStrata: true, play: false },
  3: { mya: 200, fitProgress: 1, showFossils: true, showStrata: true, play: false },
};

const LEGENDS: Record<number, readonly LegendItem[]> = {
  0: [
    ['海洋化石', '#b23a38', 'dot'],
    ['古河道', '#2b67a3', 'line'],
    ['围海造陆', '#3d7a4f', 'fill'],
  ],
  1: [
    ['南美洲', '#c9771a', 'fill'],
    ['非洲', '#b8862f', 'fill'],
    ['拼合线', '#b23a38', 'line'],
  ],
  2: [
    ['中龙化石', '#b23a38', 'dot'],
    ['舌羊齿化石', '#3d7a4f', 'dot'],
    ['古老地层', '#8a7c68', 'line'],
  ],
  3: [
    ['泛大陆', '#b23a38', 'fill'],
    ['现代大陆', '#3d7a4f', 'fill'],
    ['漂移方向', '#c98a2e', 'line'],
  ],
};

interface DriftExtra {
  mya: number;
  fitProgress: number;
  showFossils: boolean;
  showStrata: boolean;
  play: boolean;
}

const readExtra = (state: Parameters<typeof numOf>[0]): DriftExtra => ({
  mya: Math.max(0, Math.min(200, numOf(state, 'mya', 200))),
  fitProgress: Math.max(0, Math.min(1, numOf(state, 'fitProgress', 0))),
  showFossils: boolOf(state, 'showFossils', true),
  showStrata: boolOf(state, 'showStrata', true),
  play: boolOf(state, 'play', false),
});

const SA_PATH = 'M -22 -78 C 8 -84 30 -58 27 -28 C 24 2 12 28 -2 66 C -12 52 -24 24 -28 -6 C -32 -36 -32 -62 -22 -78 Z';
const AFRICA_PATH = 'M -28 -68 C 2 -78 32 -62 36 -36 C 40 -12 30 16 14 42 C 8 56 3 70 -4 78 C -14 54 -24 26 -28 0 C -32 -26 -36 -52 -28 -68 Z';

const SHAPES: Record<string, { path: string; scale: number }> = {
  sa: { path: SA_PATH, scale: 1.35 },
  africa: { path: AFRICA_PATH, scale: 1.4 },
  na: {
    path: 'M -58 -28 C -34 -50 4 -52 34 -34 C 56 -20 60 4 44 22 C 28 38 6 34 -8 48 C -20 32 -42 30 -52 12 C -60 -2 -64 -18 -58 -28 Z',
    scale: 1.2,
  },
  eurasia: {
    path: 'M -82 -20 C -56 -46 -18 -52 18 -40 C 48 -30 78 -18 86 2 C 94 22 74 36 50 30 C 28 24 10 34 -10 28 C -34 22 -56 34 -72 18 C -86 6 -90 -8 -82 -20 Z',
    scale: 1.1,
  },
  antarctica: {
    path: 'M -84 4 C -58 -18 -18 -24 18 -16 C 50 -10 78 2 86 16 C 70 34 36 42 2 36 C -30 30 -62 28 -84 4 Z',
    scale: 0.9,
  },
  australia: {
    path: 'M -42 -18 C -22 -34 12 -32 30 -18 C 46 -6 48 14 30 24 C 10 36 -18 32 -32 18 C -44 8 -50 -6 -42 -18 Z',
    scale: 1,
  },
  india: {
    path: 'M -18 -28 C 2 -34 20 -22 22 -4 C 24 14 12 32 0 42 C -12 28 -24 10 -26 -6 C -28 -20 -26 -24 -18 -28 Z',
    scale: 1,
  },
};

function Shape({ kind, color, opacity = 1 }: { kind: string; color: string; opacity?: number }) {
  const shape = SHAPES[kind];
  return <path d={shape.path} transform={`scale(${shape.scale})`} fill={color} fillOpacity={opacity} stroke="#5d4a33" strokeWidth="1.1" strokeLinejoin="round" />;
}

function EvidenceStage({ active, onPick }: { active: string; onPick: (key: string) => void }) {
  return (
    <div className="lv-stage dr-stage">
      <div className="dr-evidence">
        {EVIDENCE.map((item) => (
          <button key={item.key} type="button" className={`dr-evidence-card${active === item.key ? ' on' : ''}`} onClick={() => onPick(item.key)}>
            <span className="dr-evidence-tag" style={{ background: item.color }}>{item.tag}</span>
            <svg viewBox="0 0 120 76" aria-hidden="true">
              <rect width="120" height="76" rx="8" fill="#f8f2e4" />
              {item.key === 'himalaya' ? (
                <g>
                  <path d="M 8 62 L 42 22 L 62 44 L 82 16 L 114 62 Z" fill="#d8c7aa" stroke="#6f6150" />
                  <path d="M 38 28 L 44 24 L 50 30 L 44 33 Z" fill="#fffdf6" />
                  <path d="M 78 22 L 84 18 L 90 26 L 84 29 Z" fill="#fffdf6" />
                  <path d="M 52 54 q 8 -6 16 0" fill="none" stroke="#b23a38" strokeWidth="2" />
                  <text x="60" y="70" textAnchor="middle" fontSize="7" fill="#6f6150">海洋化石</text>
                </g>
              ) : item.key === 'taiwan' ? (
                <g>
                  <rect x="8" y="42" width="104" height="22" fill="#b4cfda" />
                  <path d="M 8 42 q 30 -12 52 0 q 24 12 52 0" fill="none" stroke="#2b67a3" strokeWidth="1.5" />
                  <path d="M 32 42 q 8 20 0 22" fill="none" stroke="#8a5a1a" strokeWidth="2" />
                  <path d="M 80 42 q -8 20 0 22" fill="none" stroke="#8a5a1a" strokeWidth="2" />
                  <text x="60" y="70" textAnchor="middle" fontSize="7" fill="#6f6150">海底古河道</text>
                </g>
              ) : (
                <g>
                  <rect x="8" y="40" width="104" height="24" fill="#3d7a4f" opacity="0.5" />
                  <path d="M 8 40 q 20 -14 40 0 q 20 14 40 0 q 12 -8 24 0 v 24 H 8 Z" fill="#a9bf8c" />
                  {[0, 1, 2, 3].map((index) => (
                    <line key={index} x1={18 + index * 24} y1="40" x2={14 + index * 24} y2="64" stroke="#6f6150" strokeWidth="1" />
                  ))}
                  <text x="60" y="70" textAnchor="middle" fontSize="7" fill="#6f6150">围海造陆</text>
                </g>
              )}
            </svg>
            <b>{item.title}</b>
            <small>{item.text}</small>
          </button>
        ))}
      </div>
      <div className="dr-timeline">
        <span>1910 魏格纳观察世界地图</span>
        <i />
        <span>1912 提出大陆漂移说</span>
        <i />
        <span>20 世纪 60 年代 板块构造学说</span>
        <i />
        <span>今天 卫星测量继续验证</span>
      </div>
    </div>
  );
}

function PuzzleStage({
  extra,
  sa,
  dragging,
  onDown,
  onMove,
  onUp,
  onSnap,
}: {
  extra: DriftExtra;
  sa: { x: number; y: number };
  dragging: boolean;
  onDown: (event: ReactPointerEvent<SVGGElement>) => void;
  onMove: (event: ReactPointerEvent<SVGSVGElement>) => void;
  onUp: (event: ReactPointerEvent<SVGSVGElement>) => void;
  onSnap: () => void;
}) {
  const target = { x: 296, y: 212 };
  const fit = extra.fitProgress;
  return (
    <div className="lv-stage dr-stage">
      <svg
        className="lv-svg dr-svg"
        viewBox="0 0 660 390"
        role="img"
        aria-label="拖动南美洲与非洲拼合"
        onPointerMove={onMove}
      >
        <rect width="660" height="390" rx="18" fill="#e8f0f2" stroke="#b9cfd8" />
        <path d="M 20 300 Q 140 260 250 292 T 640 270 L 640 390 L 20 390 Z" fill="#cfe0e6" opacity="0.65" />
        <text x="330" y="30" textAnchor="middle" fontSize="11" fill="#2f261e">把南美洲拖到非洲西岸，看看轮廓和化石能不能对上</text>
        <g transform={`translate(${392} ${228})`} className="dr-africa">
          <Shape kind="africa" color="#b8862f" />
        </g>
        <g
          transform={`translate(${sa.x} ${sa.y}) rotate(${dragging ? -2 : 0})`}
          className={`dr-southamerica${dragging ? ' dragging' : ''}`}
          onPointerDown={onDown}
          onPointerUp={onUp}
        >
          <Shape kind="sa" color="#c9771a" />
        </g>
        <g transform={`translate(${target.x} ${target.y})`} opacity={fit > 0.8 ? 0 : 0.4}>
          <path d={SA_PATH} transform="scale(1.35)" fill="none" stroke="#b23a38" strokeWidth="1.2" strokeDasharray="5 5" />
        </g>
        {extra.showFossils ? (
          <g>
            <g transform={`translate(${sa.x - 7} ${sa.y + 6})`}>
              <circle r="4" fill="#b23a38" stroke="#fff8e8" />
              <text x="7" y="3" fontSize="8" fill="#b23a38">中龙化石</text>
            </g>
            <g transform={`translate(371 232)`}>
              <circle r="4" fill="#b23a38" stroke="#fff8e8" />
              <text x="7" y="3" fontSize="8" fill="#b23a38">中龙化石</text>
            </g>
            <g transform={`translate(${392} 270)`}>
              <circle r="4" fill="#3d7a4f" stroke="#fff8e8" />
              <text x="7" y="3" fontSize="8" fill="#3d7a4f">舌羊齿化石</text>
            </g>
            <g transform={`translate(${sa.x + 8} ${sa.y + 40})`}>
              <circle r="4" fill="#3d7a4f" stroke="#fff8e8" />
            </g>
          </g>
        ) : null}
        {fit > 0.82 ? (
          <g>
            <path d={`M ${sa.x + 18} ${sa.y + 8} Q 340 238 405 236`} fill="none" stroke="#3d7a4f" strokeWidth="1.4" strokeDasharray="3 3" />
            <text x="330" y="362" textAnchor="middle" fontSize="10" fill="#3d7a4f">拼合成功：两岸轮廓相合，中龙与舌羊齿化石落在同一块大陆上。</text>
          </g>
        ) : (
          <text x="330" y="362" textAnchor="middle" fontSize="9" fill="#8a7c68">拖动南美洲；靠近非洲西岸时会自动吸附。也可以点“一键拼合”。</text>
        )}
        <g transform="translate(24 24)">
          <rect width="150" height="54" rx="8" fill="#fffdf6" stroke="#d8c7aa" />
          <text x="10" y="17" fontSize="8.5" fill="#6f6150">拼合程度</text>
          <rect x="10" y="26" width="128" height="8" rx="4" fill="#e7dcc8" />
          <rect x="10" y="26" width={128 * fit} height="8" rx="4" fill="#3d7a4f" />
          <text x="10" y="48" fontSize="8" fill="#3d7a4f">{Math.round(fit * 100)}%</text>
        </g>
        <g transform="translate(506 24)">
          <rect width="128" height="54" rx="8" fill="#fffdf6" stroke="#d8c7aa" />
          <text x="10" y="17" fontSize="8.5" fill="#6f6150">目标</text>
          <text x="10" y="34" fontSize="9" fill="#2f261e">南美东岸 ⇄ 非洲西岸</text>
          <text x="10" y="47" fontSize="7.5" fill="#8a7c68">看轮廓 + 化石</text>
        </g>
      </svg>
      <button type="button" className="lv-btn" onClick={onSnap}>一键拼合</button>
    </div>
  );
}

function EvidenceLayers({ extra }: { extra: DriftExtra }) {
  return (
    <div className="lv-stage dr-stage">
      <svg className="lv-svg dr-svg" viewBox="0 0 660 390" role="img" aria-label="化石与古老地层证据">
        <rect width="660" height="390" rx="18" fill="#f4eddc" stroke="#d8c7aa" />
        <g transform="translate(250 196)">
          <Shape kind="africa" color="#b8862f" />
        </g>
        <g transform="translate(168 204)">
          <Shape kind="sa" color="#c9771a" />
        </g>
        <path d="M 312 206 Q 340 214 360 212" fill="none" stroke="#3d7a4f" strokeWidth="1.4" strokeDasharray="3 3" />
        <path d="M 306 168 Q 338 176 366 170" fill="none" stroke="#8a7c68" strokeWidth="1" strokeDasharray="4 3" />
        {extra.showStrata ? (
          <g transform="translate(0 0)">
            {[0, 1, 2, 3].map((index) => (
              <path
                key={index}
                d={`M 286 ${226 + index * 8} Q 320 ${232 + index * 8} 354 ${226 + index * 8}`}
                fill="none"
                stroke={['#8a7c68', '#b23a38', '#c98a2e', '#6f6150'][index]}
                strokeWidth="2"
              />
            ))}
            <text x="318" y="276" textAnchor="middle" fontSize="7.5" fill="#6f6150">两岸古老地层一一对应</text>
          </g>
        ) : null}
        {extra.showFossils ? (
          <g>
            <g transform="translate(176 214)">
              <circle r="5" fill="#b23a38" stroke="#fff8e8" />
              <text x="9" y="3" fontSize="8" fill="#b23a38">中龙</text>
            </g>
            <g transform="translate(300 214)">
              <circle r="5" fill="#b23a38" stroke="#fff8e8" />
              <text x="9" y="3" fontSize="8" fill="#b23a38">中龙</text>
            </g>
            <g transform="translate(192 168)">
              <circle r="5" fill="#3d7a4f" stroke="#fff8e8" />
              <text x="9" y="3" fontSize="8" fill="#3d7a4f">舌羊齿</text>
            </g>
            <g transform="translate(316 166)">
              <circle r="5" fill="#3d7a4f" stroke="#fff8e8" />
              <text x="9" y="3" fontSize="8" fill="#3d7a4f">舌羊齿</text>
            </g>
            <g transform="translate(330 318)">
              <rect x="-22" y="-10" width="44" height="20" rx="4" fill="#2f261e" />
              <text x="0" y="4" textAnchor="middle" fontSize="8" fill="#fff8e8">南极煤层</text>
            </g>
          </g>
        ) : null}
        <text x="330" y="34" textAnchor="middle" fontSize="11" fill="#2f261e">把两岸的化石和地层当成“拼图背面的编号”</text>
        <text x="330" y="52" textAnchor="middle" fontSize="8.5" fill="#8a7c68">中龙游不过大洋，舌羊齿的种子也漂不过去——它们曾经生活在同一块大陆上。</text>
        <g transform="translate(24 300)">
          <rect width="190" height="66" rx="8" fill="#fffdf6" stroke="#d8c7aa" />
          <text x="10" y="18" fontSize="8.5" fill="#6f6150">证据清单</text>
          <text x="10" y="34" fontSize="8" fill="#2f261e">· 两岸轮廓凹凸相合</text>
          <text x="10" y="48" fontSize="8" fill="#2f261e">· 中龙 / 舌羊齿化石相同</text>
          <text x="10" y="62" fontSize="8" fill="#2f261e">· 古老地层与南极煤层</text>
        </g>
      </svg>
    </div>
  );
}

function DriftTimeline({ extra }: { extra: DriftExtra }) {
  const t = extra.mya / 200;
  return (
    <div className="lv-stage dr-stage">
      <svg className="lv-svg dr-svg" viewBox="0 0 660 400" role="img" aria-label="两亿年大陆漂移时间轴">
        <rect width="660" height="400" rx="18" fill="#e8f0f2" stroke="#b9cfd8" />
        <path d="M 16 300 Q 160 280 300 296 T 644 276 L 644 400 L 16 400 Z" fill="#cfe0e6" opacity="0.6" />
        {BLOCKS.map((block) => {
          const x = block.past[0] * t + block.now[0] * (1 - t);
          const y = block.past[1] * t + block.now[1] * (1 - t);
          const rot = block.rotPast * t + block.rotNow * (1 - t);
          return (
            <g key={block.key} transform={`translate(${x} ${y}) rotate(${rot})`}>
              <Shape kind={block.shape} color={block.color} opacity={0.92} />
              <text x="0" y={block.shape === 'antarctica' ? 28 : 0} textAnchor="middle" fontSize="7.5" fill="#2f261e">{block.name}</text>
            </g>
          );
        })}
        <g transform="translate(24 24)">
          <rect width="188" height="66" rx="8" fill="#fffdf6" stroke="#d8c7aa" />
          <text x="10" y="18" fontSize="8.5" fill="#6f6150">时间轴</text>
          <text x="10" y="38" fontSize="17" fill="#b23a38">{extra.mya <= 0.5 ? '今天' : `距今 ${extra.mya.toFixed(0)} 百万年`}</text>
          <text x="10" y="55" fontSize="8" fill="#8a7c68">{extra.mya >= 199.5 ? '约 2 亿年前：泛大陆' : extra.mya <= 0.5 ? '七大洲、四大洋的现代格局' : '大陆正在彼此分离'}</text>
        </g>
        <g transform="translate(30 340)">
          <line x1="0" y1="0" x2="600" y2="0" stroke="#8a7c68" strokeWidth="2" />
          {[200, 150, 100, 50, 0].map((value) => {
            const x = ((200 - value) / 200) * 600;
            return (
              <g key={value}>
                <line x1={x} y1="-5" x2={x} y2="5" stroke="#8a7c68" />
                <text x={x} y="17" textAnchor="middle" fontSize="7.5" fill="#8a7c68">{value === 0 ? '今天' : `${value} Ma`}</text>
              </g>
            );
          })}
          <circle cx={((200 - extra.mya) / 200) * 600} cy="0" r="5" fill="#b23a38" stroke="#fff8e8" />
        </g>
        <g transform="translate(474 24)">
          <rect width="160" height="66" rx="8" fill="#fffdf6" stroke="#d8c7aa" />
          <text x="10" y="18" fontSize="8.5" fill="#6f6150">漂移方向</text>
          <path d="M 16 40 Q 44 28 70 40" fill="none" stroke="#c98a2e" strokeWidth="1.5" markerEnd="url(#dr-arrow)" />
          <text x="10" y="58" fontSize="7.5" fill="#8a7c68">南美、非洲继续分离</text>
          <defs>
            <marker id="dr-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#c98a2e" />
            </marker>
          </defs>
        </g>
      </svg>
    </div>
  );
}

export default function DriftLab() {
  const runtimeRef = useRef<LessonRuntime | null>(null);
  const [activeEvidence, setActiveEvidence] = useState('himalaya');
  const [sa, setSa] = useState({ x: 112, y: 230 });
  const [dragging, setDragging] = useState(false);
  const dragOffset = useRef({ x: 0, y: 0 });
  const snapTarget = { x: 296, y: 212 };

  const resetLocal = () => {
    setActiveEvidence('himalaya');
    setSa({ x: 112, y: 230 });
    setDragging(false);
  };
  const runtime = useLessonRuntime({
    page,
    steps: STEPS,
    views: VIEWS,
    initialExtra: INITIAL_EXTRA as unknown as Record<string, unknown>,
    legend: (step) => LEGENDS[step] ?? LEGENDS[0],
    onReset: resetLocal,
    onPlay: () => runtimeRef.current?.engine.togglePlay?.(),
  });
  runtimeRef.current = runtime;
  const { state } = runtime;
  const extra = useMemo(() => readExtra(state), [state]);
  const patch = runtime.patchExtra;
  const patchRef = useRef(patch);
  patchRef.current = patch;

  useEffect(() => {
    patchRef.current(STEP_DEFAULTS[state.step] ?? {});
    if (state.step === 1) setSa({ x: 112, y: 230 });
    else if (state.step >= 2) setSa({ x: 296, y: 212 });
  }, [state.step, state.resetSeq]);

  useEffect(() => {
    if (!extra.play) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      const cur = typeof runtime.engine.state.mya === 'number' ? runtime.engine.state.mya : 200;
      patchRef.current({ mya: cur <= 1 ? 200 : Math.max(0, cur - 1.5) });
    }, 50);
    return () => window.clearInterval(timer);
  }, [extra.play, runtime.engine]);

  const toLocal = (event: ReactPointerEvent<SVGSVGElement | SVGGElement>) => {
    const svg = (event.currentTarget as SVGGElement).ownerSVGElement ?? (event.currentTarget as SVGSVGElement);
    const rect = svg.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * 660,
      y: ((event.clientY - rect.top) / rect.height) * 390,
    };
  };

  const onDown = (event: ReactPointerEvent<SVGGElement>) => {
    event.stopPropagation();
    const local = toLocal(event);
    dragOffset.current = { x: sa.x - local.x, y: sa.y - local.y };
    setDragging(true);
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const onMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!dragging) return;
    const local = toLocal(event);
    const next = { x: local.x + dragOffset.current.x, y: local.y + dragOffset.current.y };
    setSa(next);
    const distance = Math.hypot(next.x - snapTarget.x, next.y - snapTarget.y);
    patchRef.current({ fitProgress: Math.max(0, Math.min(1, 1 - distance / 140)) });
  };

  const onUp = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!dragging) return;
    setDragging(false);
    const distance = Math.hypot(sa.x - snapTarget.x, sa.y - snapTarget.y);
    if (distance < 34) {
      setSa(snapTarget);
      patchRef.current({ fitProgress: 1 });
    }
    void event;
  };

  const snap = () => {
    setSa(snapTarget);
    patchRef.current({ fitProgress: 1 });
  };

  const notes = (
    <>
      <LessonNotesHead
        step={state.step}
        total={STEPS.length}
        title={STEPS[state.step]}
        lead={
          state.step === 0
            ? '海洋和陆地并不是固定不变的，证据就藏在山岩、海底和海岸线里。'
            : state.step === 1
              ? '把南美洲向东拖，和非洲西岸拼一拼，看看轮廓是否相合。'
              : state.step === 2
                ? '轮廓只是线索，化石和地层才是更有力的证据。'
                : '从 2 亿年前的泛大陆出发，看七大洲怎样漂到今天的位置。'
        }
      />
      <div className="n-body">
        {state.step === 0 ? (
          <ControlSection title="三大实证" note="点卡片看解释">
            <div className="dr-evidence-mini">
              {EVIDENCE.map((item) => (
                <button key={item.key} type="button" className={activeEvidence === item.key ? 'on' : undefined} onClick={() => setActiveEvidence(item.key)}>
                  {item.title}
                </button>
              ))}
            </div>
            <p className="dr-hint">{EVIDENCE.find((item) => item.key === activeEvidence)?.text}</p>
          </ControlSection>
        ) : null}
        {state.step === 1 ? (
          <ControlSection title="拼合实验" note="拖动或一键拼合">
            <TickSlider
              label="拼合程度"
              value={Math.round(extra.fitProgress * 100)}
              min={0}
              max={100}
              step={1}
              unit="%"
              onChange={(value) => {
                const ratio = value / 100;
                setSa({ x: 112 + (296 - 112) * ratio, y: 230 + (212 - 230) * ratio });
                patch({ fitProgress: ratio });
              }}
            />
            <button type="button" className="lv-btn" onClick={snap}>一键拼合</button>
            <ToggleSwitch checked={extra.showFossils} onChange={(checked) => patch({ showFossils: checked })} label="显示化石标记" hint="中龙与舌羊齿" />
          </ControlSection>
        ) : null}
        {state.step === 2 ? (
          <ControlSection title="证据图层" note="叠加查看">
            <ToggleSwitch checked={extra.showFossils} onChange={(checked) => patch({ showFossils: checked })} label="化石证据" hint="中龙 / 舌羊齿 / 南极煤层" />
            <ToggleSwitch checked={extra.showStrata} onChange={(checked) => patch({ showStrata: checked })} label="古老地层" hint="两岸地层一一对应" />
          </ControlSection>
        ) : null}
        {state.step === 3 ? (
          <ControlSection title="漂移时间轴" note="200 Ma → 今天">
            <TickSlider label="距今时间" value={Math.round(extra.mya)} min={0} max={200} step={1} unit="Ma" onChange={(value) => {
              if (state.play) runtime.engine.togglePlay?.();
              patch({ mya: value });
            }} />
            <PresetPills
              items={[
                { key: '200', label: '2 亿年前' },
                { key: '135', label: '1.35 亿年前' },
                { key: '65', label: '6500 万年前' },
                { key: '0', label: '今天' },
              ]}
              active={String(Math.round(extra.mya / 5) * 5)}
              onSelect={(key) => {
                if (state.play) runtime.engine.togglePlay?.();
                patch({ mya: Number(key) });
              }}
            />
            <ToggleSwitch checked={Boolean(state.play)} onChange={() => runtime.engine.togglePlay?.()} label="自动播放" hint="看大陆慢慢分开" />
          </ControlSection>
        ) : null}
        <div className="lv-readouts">
          <Readout label="距今" value={extra.mya <= 0.5 ? '今天' : `${extra.mya.toFixed(0)} Ma`} tone="red" />
          <Readout label="拼合程度" value={`${Math.round(extra.fitProgress * 100)}%`} tone="blue" />
          <Readout label="化石" value={extra.showFossils ? '显示' : '隐藏'} tone="green" />
        </div>
        <LessonPoints page={page} step={state.step} />
        <LessonThink page={page} note="轮廓相合只是线索；化石、地层和古气候证据一起出现，才更有说服力。" />
        <LessonQuiz page={page} />
      </div>
      <LessonPager step={state.step} total={STEPS.length} onStep={runtime.setStep} />
    </>
  );

  return (
    <LessonBook
      runtime={runtime}
      stage={
        state.step === 0 ? (
          <EvidenceStage active={activeEvidence} onPick={setActiveEvidence} />
        ) : state.step === 1 ? (
          <PuzzleStage extra={extra} sa={sa} dragging={dragging} onDown={onDown} onMove={onMove} onUp={onUp} onSnap={snap} />
        ) : state.step === 2 ? (
          <EvidenceLayers extra={extra} />
        ) : (
          <DriftTimeline extra={extra} />
        )
      }
      notes={notes}
      stageFooter={<span className="dr-footer">{state.step === 1 ? '轮廓拼合 · 化石验证' : state.step === 3 ? '泛大陆 → 七大洲' : '大陆漂移说'}</span>}
      onTogglePlay={() => runtime.engine.togglePlay?.()}
      zoomTitle="拼回一块大陆 · 矢量放大"
      theaterState={{ ...runtime.displayState, legend: LEGENDS[state.step] ?? LEGENDS[0] }}
    />
  );
}
