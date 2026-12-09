import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { pageBySlug } from '@/data/catalog';
import {
  ControlSection,
  PresetPills,
  Readout,
  TickSlider,
  ToggleSwitch,
} from '@/components/lab/ConsolePanel';
import {
  ISLAND_BANDS,
  ISLAND_PEAK,
  islandContours,
  islandDistance,
  islandHeight,
  type IslandContourPolygon,
  type UV,
} from '@/data/island';
import {
  LessonBook,
  LessonNotesHead,
  LessonPager,
  LessonPoints,
  LessonQuiz,
  LessonThink,
  useLessonRuntime,
} from './_lessonKit';
import './profile.css';

const page = pageBySlug.get('profile')!;

const STEPS = ['沿 A—B 切开看', '四步画出剖面图', '剖面与路线配对', '垂直放大与通视'] as const;

const MAP_X = 40;
const MAP_Y = 42;
const MAP_W = 396;
const MAP_H = 286;
const CHART_X = 58;
const CHART_Y = 392;
const CHART_W = 596;
const CHART_H = 104;
const LEVELS = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200];

interface P2 {
  u: number;
  v: number;
}

function toPx(point: UV): { x: number; y: number } {
  return { x: MAP_X + point.u * MAP_W, y: MAP_Y + point.v * MAP_H };
}

function clampUV(point: P2): P2 {
  return { u: Math.max(0.02, Math.min(0.98, point.u)), v: Math.max(0.02, Math.min(0.98, point.v)) };
}

function bandColor(height: number): string {
  return ISLAND_BANDS.find((band) => height >= band.min && height < band.max)?.color ?? '#e6d7ae';
}

function polygonPath(polygons: readonly IslandContourPolygon[]): string {
  return polygons
    .map((rings) =>
      rings
        .map((ring) => {
          const points = ring.map(([u, v]) => {
            const p = toPx({ u, v });
            return `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
          });
          return `M${points.join('L')}Z`;
        })
        .join(' '),
    )
    .join(' ');
}

interface Sample {
  t: number;
  u: number;
  v: number;
  h: number;
}

function sampleProfile(a: P2, b: P2, count = 121): Sample[] {
  return Array.from({ length: count }, (_, index) => {
    const t = index / (count - 1);
    const u = a.u + (b.u - a.u) * t;
    const v = a.v + (b.v - a.v) * t;
    // 海面以外的解析挖空会落到海平面以下，剖面图按海平面 0 米截断
    return { t, u, v, h: Math.max(0, islandHeight(u, v)) };
  });
}

const ROUTES = [
  {
    key: 'ab',
    name: 'A — B',
    a: { u: 0.14, v: 0.76 },
    b: { u: 0.84, v: 0.2 },
    note: '穿过主峰和东峰',
  },
  {
    key: 'cd',
    name: 'C — D',
    a: { u: 0.1, v: 0.22 },
    b: { u: 0.9, v: 0.74 },
    note: '横穿山脊与河谷',
  },
  {
    key: 'ef',
    name: 'E — F',
    a: { u: 0.08, v: 0.48 },
    b: { u: 0.92, v: 0.46 },
    note: '沿东西方向切过岛心',
  },
] as const;

function MiniProfile({ a, b, width = 150, height = 54 }: { a: P2; b: P2; width?: number; height?: number }) {
  const samples = useMemo(() => sampleProfile(a, b, 80), [a, b]);
  const max = 1400;
  const path = samples
    .map((sample, index) => {
      const x = (index / (samples.length - 1)) * width;
      const y = height - (sample.h / max) * height;
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg viewBox={`0 0 ${width} ${height + 8}`} className="pf-mini" aria-hidden="true">
      <path d={`${path} L${width} ${height} L0 ${height} Z`} fill="#e9dfc9" opacity="0.7" />
      <path d={path} fill="none" stroke="#b23a38" strokeWidth="1.8" />
    </svg>
  );
}

export default function ProfileLab() {
  const [a, setA] = useState<P2>({ u: 0.14, v: 0.76 });
  const [b, setB] = useState<P2>({ u: 0.84, v: 0.2 });
  const [drag, setDrag] = useState<'a' | 'b' | null>(null);
  const [phase, setPhase] = useState(3);
  const [routePick, setRoutePick] = useState<string | null>(null);
  const [profilePick, setProfilePick] = useState<string | null>(null);
  const [exaggeration, setExaggeration] = useState(2);
  const [showSight, setShowSight] = useState(true);
  const svgRef = useRef<SVGSVGElement>(null);

  const runtime = useLessonRuntime({
    page,
    steps: STEPS,
    onReset: () => {
      setA({ u: 0.14, v: 0.76 });
      setB({ u: 0.84, v: 0.2 });
      setDrag(null);
      setPhase(3);
      setRoutePick(null);
      setProfilePick(null);
      setExaggeration(2);
      setShowSight(true);
    },
  });
  const step = runtime.state.step;

  const coastline = useMemo(() => polygonPath(islandContours(1)), []);
  const contourShapes = useMemo(
    () =>
      LEVELS.map((level) => ({
        level,
        d: polygonPath(islandContours(level)),
      })),
    [],
  );
  const samples = useMemo(() => sampleProfile(a, b), [a, b]);
  const totalKm = islandDistance(a, b) / 1000;
  const maxHeight = Math.max(...samples.map((sample) => sample.h));
  const minHeight = Math.min(...samples.map((sample) => sample.h));
  const chartMax = 1400;
  const chartHeight = CHART_H * (exaggeration / 2);
  const chartBase = CHART_Y + chartHeight;
  const svgHeight = chartBase + 56;

  const chartPoints = samples.map((sample, index) => {
    const x = CHART_X + (index / (samples.length - 1)) * CHART_W;
    const y = chartBase - (sample.h / chartMax) * chartHeight;
    return { x, y, sample };
  });
  const chartPath = chartPoints.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ');

  const sight = useMemo(() => {
    const start = samples[0];
    const end = samples[samples.length - 1];
    const blocks = samples
      .map((sample, index) => {
        const sightH = start.h + (end.h - start.h) * sample.t;
        return { index, sample, sightH, blocked: sample.h > sightH + 4 };
      })
      .filter((item) => item.blocked);
    const highest = blocks.reduce<(typeof blocks)[number] | null>(
      (best, item) => (!best || item.sample.h > best.sample.h ? item : best),
      null,
    );
    return { start, end, blocks, highest };
  }, [samples]);

  const onPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!drag || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const u = (((event.clientX - rect.left) / rect.width) * 720 - MAP_X) / MAP_W;
    const v = (((event.clientY - rect.top) / rect.height) * svgHeight - MAP_Y) / MAP_H;
    const point = clampUV({ u, v });
    if (drag === 'a') setA(point);
    else setB(point);
  };

  const matched = routePick !== null && profilePick === routePick;

  const stage = (
    <div className={`lv-stage pf-stage${runtime.paused2d ? ' paused' : ''}`}>
      <svg
        ref={svgRef}
        className="lv-svg"
        viewBox={`0 0 720 ${svgHeight}`}
        role="img"
        aria-label="地形剖面图互动演示"
        onPointerMove={onPointerMove}
        onPointerUp={() => setDrag(null)}
        onPointerLeave={() => setDrag(null)}
      >
        <defs>
          <clipPath id="pf-chart-clip">
            <rect x={CHART_X} y={CHART_Y - 8} width={CHART_W} height={chartHeight + 8} />
          </clipPath>
          <linearGradient id="pf-sea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#dbeaf0" />
            <stop offset="100%" stopColor="#b4cfda" />
          </linearGradient>
        </defs>

        <rect x="18" y="18" width="684" height={svgHeight - 36} rx="12" fill="#fffdf6" stroke="#cdbfa8" />
        <g>
          <rect x={MAP_X} y={MAP_Y} width={MAP_W} height={MAP_H} rx="10" fill="url(#pf-sea)" stroke="#8a7c68" />
          <path d={coastline} fill="#e6d7ae" stroke="#6f6150" strokeWidth="1.2" />
          {contourShapes.map(({ level, d }) => (
            <path key={level} d={d} fill={bandColor(level + 30)} fillOpacity={0.72} stroke="#8a6a32" strokeWidth="0.65" />
          ))}
          <path d={coastline} fill="none" stroke="#2f261e" strokeWidth="1.5" />
          <g transform={`translate(${toPx(ISLAND_PEAK).x} ${toPx(ISLAND_PEAK).y})`}>
            <path d="M0 -5 L4 3 L-4 3 Z" fill="#b23a38" stroke="#fffdf6" strokeWidth="1" />
            <text x="6" y="2" fontSize="7" fill="#b23a38">主峰</text>
          </g>
          <g>
            <text x={MAP_X + 8} y={MAP_Y + 16} fontSize="8" fill="#6f6150">等高距 100 m</text>
            <text x={MAP_X + 8} y={MAP_Y + 30} fontSize="7" fill="#8a7c68">1∶{((Math.round((8000 / MAP_W) * 100) * 1000).toLocaleString('zh-CN'))}</text>
          </g>
        </g>

        <g>
          <line x1={toPx(a).x} y1={toPx(a).y} x2={toPx(b).x} y2={toPx(b).y} stroke="#b23a38" strokeWidth="2.6" strokeDasharray="8 5" />
          <g transform={`translate(${toPx(a).x} ${toPx(a).y})`}>
            <circle r="9" fill="#b23a38" stroke="#fffdf6" strokeWidth="2" onPointerDown={() => setDrag('a')} style={{ cursor: 'grab' }} />
            <text x="12" y="-8" fontSize="10" fill="#b23a38">A</text>
          </g>
          <g transform={`translate(${toPx(b).x} ${toPx(b).y})`}>
            <circle r="9" fill="#2b67a3" stroke="#fffdf6" strokeWidth="2" onPointerDown={() => setDrag('b')} style={{ cursor: 'grab' }} />
            <text x="12" y="-8" fontSize="10" fill="#2b67a3">B</text>
          </g>
        </g>

        <g>
          <rect x={CHART_X - 30} y={CHART_Y - 16} width={CHART_W + 48} height={chartHeight + 52} rx="9" fill="#f8f3e7" stroke="#cdbfa8" />
          {[0, 400, 800, 1200].map((value) => {
            const y = chartBase - (value / chartMax) * chartHeight;
            return (
              <g key={value}>
                <line x1={CHART_X} y1={y} x2={CHART_X + CHART_W} y2={y} stroke="#d8cbb5" strokeWidth="0.8" strokeDasharray="4 4" />
                <text x={CHART_X - 5} y={y + 3} textAnchor="end" fontSize="7" fill="#6f6150">{value}</text>
              </g>
            );
          })}
          <line x1={CHART_X} y1={chartBase} x2={CHART_X + CHART_W} y2={chartBase} stroke="#6f6150" strokeWidth="1" />
          <text x={CHART_X - 26} y={CHART_Y - 4} fontSize="8" fill="#6f6150">海拔 m</text>
          <text x={CHART_X + CHART_W} y={chartBase + 16} textAnchor="end" fontSize="8" fill="#6f6150">水平距离 {totalKm.toFixed(1)} km</text>

          <g clipPath="url(#pf-chart-clip)">
            <path d={`${chartPath} L${CHART_X + CHART_W} ${chartBase} L${CHART_X} ${chartBase} Z`} fill="#e9dfc9" opacity="0.7" />
            {phase >= 3 ? <path d={chartPath} fill="none" stroke="#b23a38" strokeWidth="2.6" /> : null}
            {phase === 2 ? chartPoints.filter((_, index) => index % 8 === 0).map((point, index) => (
              <circle key={index} cx={point.x} cy={point.y} r="3" fill="#2b67a3" stroke="#fffdf6" strokeWidth="1" />
            )) : null}
            {phase === 1 ? (
              <g>
                {LEVELS.filter((level) => level % 200 === 0).map((level) => {
                  const y = chartBase - (level / chartMax) * chartHeight;
                  return <line key={level} x1={CHART_X} y1={y} x2={CHART_X + CHART_W} y2={y} stroke="#c06f17" strokeWidth="0.8" strokeDasharray="2 4" />;
                })}
              </g>
            ) : null}
            {showSight && step === 3 ? (
              <g>
                <line
                  x1={CHART_X}
                  y1={chartBase - (samples[0].h / chartMax) * chartHeight}
                  x2={CHART_X + CHART_W}
                  y2={chartBase - (samples[samples.length - 1].h / chartMax) * chartHeight}
                  stroke="#3d7a4f"
                  strokeWidth="1.4"
                  strokeDasharray="7 4"
                />
                {sight.blocks.map((item) => {
                  const x = CHART_X + item.sample.t * CHART_W;
                  const y = chartBase - (item.sample.h / chartMax) * chartHeight;
                  return <circle key={item.index} cx={x} cy={y} r="3.2" fill="#b23a38" opacity="0.5" />;
                })}
                {sight.highest ? (() => {
                  const x = CHART_X + sight.highest.sample.t * CHART_W;
                  const y = chartBase - (sight.highest.sample.h / chartMax) * chartHeight;
                  return (
                    <g>
                      <circle cx={x} cy={y} r="5.6" fill="#b23a38" stroke="#fffdf6" strokeWidth="1.2" />
                      <text x={x} y={y - 9} textAnchor="middle" fontSize="7.5" fill="#b23a38">最高遮挡 {Math.round(sight.highest.sample.h)} m</text>
                    </g>
                  );
                })() : null}
              </g>
            ) : null}
          </g>
          <g transform={`translate(${CHART_X} ${chartBase + 4})`}>
            {[0, 0.25, 0.5, 0.75, 1].map((t) => (
              <g key={t}>
                <line y1="0" y2="4" stroke="#6f6150" />
                <text x={t * CHART_W} y="12" textAnchor="middle" fontSize="7" fill="#6f6150">{(t * totalKm).toFixed(1)}</text>
              </g>
            ))}
          </g>
        </g>

        {step === 2 ? (
          <g transform="translate(454 62)">
            <rect x="0" y="0" width="224" height="254" rx="10" fill="#fbf7ec" stroke="#cdbfa8" />
            <text x="12" y="22" fontSize="10" fill="#6f6150">路线与剖面配对</text>
            {ROUTES.map((routeName, index) => (
              <g key={routeName.key} transform={`translate(12 ${36 + index * 66})`}>
                <text x="0" y="0" fontSize="8.5" fill="#4a3f34">{routeName.name} · {routeName.note}</text>
                <g
                  onClick={() => { setRoutePick(routeName.key); setProfilePick(null); }}
                  style={{ cursor: 'pointer' }}
                  opacity={routePick === routeName.key ? 1 : 0.78}
                >
                  <rect x="0" y="8" width="120" height="46" rx="6" fill={routePick === routeName.key ? '#f3d7d2' : '#fffdf6'} stroke={routePick === routeName.key ? '#b23a38' : '#cdbfa8'} />
                  <MiniProfile a={routeName.a} b={routeName.b} width={110} height={34} />
                </g>
                <g
                  transform="translate(130 8)"
                  onClick={() => setProfilePick(routeName.key)}
                  style={{ cursor: 'pointer' }}
                >
                  <rect x="0" y="0" width="72" height="26" rx="6" fill={profilePick === routeName.key ? '#b23a38' : '#fffdf6'} stroke={profilePick === routeName.key ? '#b23a38' : '#cdbfa8'} />
                  <text x="36" y="17" textAnchor="middle" fontSize="8" fill={profilePick === routeName.key ? '#fff8ec' : '#4a3f34'}>选剖面</text>
                </g>
              </g>
            ))}
            <text x="12" y="236" fontSize="8.5" fill={matched ? '#3d7a4f' : '#6f6150'}>
              {matched ? '配对正确：先看点，再连成起伏。' : '先选一条路线，再选它对应的剖面。'}
            </text>
          </g>
        ) : null}

        {step === 1 ? (
          <g transform="translate(454 66)">
            <rect x="0" y="0" width="224" height="220" rx="10" fill="#fbf7ec" stroke="#cdbfa8" />
            <text x="12" y="22" fontSize="10" fill="#6f6150">四步作图法</text>
            {[
              ['① 定线', '在等高线图上画出 A—B'],
              ['② 读点', '读出路线与各等高线的交点'],
              ['③ 描点', '按“距离—海拔”落到坐标里'],
              ['④ 连线', '用平滑曲线连接各点'],
            ].map(([title, body], index) => (
              <g key={title} transform={`translate(12 ${38 + index * 42})`} opacity={phase >= index ? 1 : 0.42}>
                <circle cx="10" cy="10" r="9" fill={phase >= index ? '#b23a38' : '#e8e0cf'} />
                <text x="10" y="13" textAnchor="middle" fontSize="8" fill={phase >= index ? '#fff8ec' : '#6f6150'}>{index + 1}</text>
                <text x="26" y="8" fontSize="8.5" fill="#4a3f34">{title}</text>
                <text x="26" y="22" fontSize="7.5" fill="#6f6150">{body}</text>
              </g>
            ))}
            <text x="12" y="208" fontSize="8" fill="#4a3f34">当前：{['定线', '读交点', '描点', '连线'][phase]}</text>
          </g>
        ) : null}
      </svg>
      <div className="lv-legend">
        <span><i style={{ borderColor: '#b23a38' }} />剖面线 A—B</span>
        <span><i style={{ borderColor: '#8a6a32' }} />等高线</span>
        <span><i style={{ borderColor: '#3d7a4f', borderStyle: 'dashed' }} />视线</span>
      </div>
      <div className="lv-hud">
        <div className="lv-hud-card">
          <span>最高点</span><b>{Math.round(maxHeight)} m</b>
          <span>最低点</span><b>{Math.round(minHeight)} m</b>
          <span>通视</span><b>{sight.blocks.length ? '被遮挡' : '可通视'}</b>
        </div>
      </div>
    </div>
  );

  const notes = (
    <>
      <LessonNotesHead
        step={step}
        total={STEPS.length}
        title={STEPS[step]}
        lead={
          [
            '沿着 A—B 画一条线，把线上的高度一点点量出来，就得到地形剖面图。',
            '定线、读交点、描点、连线——四步把立体的山坡压到一张纸上。',
            '同一条等高线图可以切出不同的剖面，关键看剖面线穿过了哪些地形部位。',
            '垂直方向放大，起伏会更明显；但放大后坡度也被夸大，读图时要说明比例。',
          ][step]
        }
      />
      <div className="n-body">
        {step === 0 ? (
          <ControlSection title="拖动剖面线" note="A、B 两点可移动">
            <div className="pf-row">
              <span className="lv-chip">A ({a.u.toFixed(2)}, {a.v.toFixed(2)})</span>
              <span className="lv-chip">B ({b.u.toFixed(2)}, {b.v.toFixed(2)})</span>
            </div>
            <button type="button" className="lv-btn" onClick={() => { setA({ u: 0.14, v: 0.76 }); setB({ u: 0.84, v: 0.2 }); }}>
              恢复默认 A—B
            </button>
          </ControlSection>
        ) : null}

        {step === 1 ? (
          <ControlSection title="一步一步作图" note={`第 ${phase + 1} / 4 步`}>
            <PresetPills
              items={[
                { key: '0', label: '定线' },
                { key: '1', label: '读交点' },
                { key: '2', label: '描点' },
                { key: '3', label: '连线' },
              ]}
              active={String(phase)}
              onSelect={(key) => setPhase(Number(key))}
            />
            <button type="button" className="lv-btn" onClick={() => setPhase((value) => Math.min(3, value + 1))}>
              下一步 →
            </button>
            <p className="pf-note">图上蓝色小点是路线与等高线的交点；把它们按水平距离和海拔放进坐标，再连起来。</p>
          </ControlSection>
        ) : null}

        {step === 2 ? (
          <ControlSection title="配对挑战" note="三选三">
            <PresetPills
              items={ROUTES.map((routeName) => ({ key: routeName.key, label: routeName.name }))}
              active={routePick ?? ''}
              onSelect={setRoutePick}
            />
            <p className={`pf-feedback ${matched ? 'ok' : routePick && profilePick ? 'no' : ''}`}>
              {matched
                ? '配对正确：剖面线的起伏与路线穿过的地形一致。'
                : routePick && profilePick
                  ? '还不对：比较一下经过的山峰、鞍部和河谷。'
                  : '先选路线，再在右图选择对应剖面。'}
            </p>
          </ControlSection>
        ) : null}

        {step === 3 ? (
          <ControlSection title="放大与通视" note="垂直比例尺会改变坡度观感">
            <TickSlider label="垂直放大" value={exaggeration} min={1} max={5} unit="×" onChange={setExaggeration} />
            <ToggleSwitch checked={showSight} onChange={setShowSight} label="显示视线" hint="从 A 望向 B，看中间山脊是否挡住" />
            <p className={`pf-feedback ${sight.blocks.length ? 'no' : 'ok'}`}>
              {sight.highest
                ? `视线被山脊挡住：最高遮挡点高出视线约 ${Math.round(sight.highest.sample.h - sight.highest.sightH)} m。`
                : '视线没有被挡住，A 点可以看到 B 点。'}
            </p>
          </ControlSection>
        ) : null}

        <div className="lv-readouts">
          <Readout label="剖面长度" value={totalKm.toFixed(1)} unit="km" tone="red" />
          <Readout label="最高海拔" value={Math.round(maxHeight)} unit="m" tone="blue" />
          <Readout label={step === 3 ? '通视判断' : '垂直放大'} value={step === 3 ? (sight.blocks.length ? '被遮挡' : '可通视') : `${exaggeration}×`} tone="green" />
        </div>

        <LessonPoints page={page} step={step} />
        <LessonThink page={page} note="剖面图的横轴是水平距离，纵轴是海拔；等高线越密，剖面上的坡越陡。" />
        <LessonQuiz page={page} />
      </div>
      <LessonPager step={step} total={STEPS.length} onStep={runtime.setStep} />
    </>
  );

  return <LessonBook runtime={runtime} stage={stage} notes={notes} />;
}
