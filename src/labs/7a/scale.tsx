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
  LessonBook,
  LessonNotesHead,
  LessonPager,
  LessonPoints,
  LessonQuiz,
  LessonThink,
  useLessonRuntime,
} from './_lessonKit';
import './scale.css';

const page = pageBySlug.get('scale')!;

const STEPS = ['比例尺怎么算', '三种写法互相转换', '用直尺量校园', '大比例尺还是小比例尺'] as const;

const DENOMS = [500, 1000, 2000, 5000, 10000, 50000, 100000] as const;

interface Point {
  x: number;
  y: number;
}

const MAP_LEFT = 46;
const MAP_TOP = 62;
const MAP_W = 420;
const MAP_H = 310;
const UNITS_PER_CM = 34;

function clampPoint(value: Point): Point {
  return {
    x: Math.max(MAP_LEFT + 10, Math.min(MAP_LEFT + MAP_W - 10, value.x)),
    y: Math.max(MAP_TOP + 10, Math.min(MAP_TOP + MAP_H - 10, value.y)),
  };
}

function formatDistance(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(meters >= 10000 ? 0 : 1)} 千米`;
  return `${meters.toFixed(meters >= 100 ? 0 : 1)} 米`;
}

function textScale(denom: number): string {
  const perCm = denom / 100;
  if (perCm >= 1000) return `图上 1 厘米代表实地 ${(perCm / 1000).toFixed(perCm % 1000 === 0 ? 0 : 1)} 千米`;
  return `图上 1 厘米代表实地 ${perCm.toFixed(perCm % 1 === 0 ? 0 : 1)} 米`;
}

function CampusBase({ children }: { children?: React.ReactNode }) {
  return (
    <g>
      <rect x={MAP_LEFT} y={MAP_TOP} width={MAP_W} height={MAP_H} rx="10" fill="#f8f3e7" stroke="#8a7c68" strokeWidth="1.2" />
      <rect x={MAP_LEFT + 8} y={MAP_TOP + 8} width={MAP_W - 16} height={MAP_H - 16} fill="none" stroke="#d8cbb5" strokeDasharray="3 5" />
      <path d={`M${MAP_LEFT + 18} ${MAP_TOP + 248} L${MAP_LEFT + MAP_W - 18} ${MAP_TOP + 248}`} stroke="#d7c6aa" strokeWidth="18" />
      <path d={`M${MAP_LEFT + 230} ${MAP_TOP + 20} L${MAP_LEFT + 230} ${MAP_TOP + MAP_H - 18}`} stroke="#d7c6aa" strokeWidth="14" />
      <path d={`M${MAP_LEFT + 18} ${MAP_TOP + 248} L${MAP_LEFT + MAP_W - 18} ${MAP_TOP + 248}`} stroke="#fffdf6" strokeWidth="2" strokeDasharray="7 6" />
      <path d={`M${MAP_LEFT + 230} ${MAP_TOP + 20} L${MAP_LEFT + 230} ${MAP_TOP + MAP_H - 18}`} stroke="#fffdf6" strokeWidth="2" strokeDasharray="7 6" />
      <g>
        <rect x={MAP_LEFT + 54} y={MAP_TOP + 42} width="112" height="72" rx="5" fill="#e8dcc4" stroke="#6f6150" />
        <path d={`M${MAP_LEFT + 54} ${MAP_TOP + 42} L${MAP_LEFT + 110} ${MAP_TOP + 18} L${MAP_LEFT + 166} ${MAP_TOP + 42} Z`} fill="#c8695a" stroke="#6f6150" />
        <text x={MAP_LEFT + 110} y={MAP_TOP + 82} textAnchor="middle" fontSize="9">教学楼</text>
      </g>
      <g>
        <rect x={MAP_LEFT + 270} y={MAP_TOP + 40} width="116" height="58" rx="8" fill="#d9e4c8" stroke="#6f6150" />
        <circle cx={MAP_LEFT + 328} cy={MAP_TOP + 69} r="17" fill="none" stroke="#86a46f" strokeWidth="2" />
        <path d={`M${MAP_LEFT + 328} ${MAP_TOP + 46} L${MAP_LEFT + 328} ${MAP_TOP + 92}`} stroke="#86a46f" />
        <text x={MAP_LEFT + 328} y={MAP_TOP + 112} textAnchor="middle" fontSize="9">操场</text>
      </g>
      <g>
        <rect x={MAP_LEFT + 54} y={MAP_TOP + 184} width="106" height="42" rx="4" fill="#efe4cf" stroke="#6f6150" />
        <text x={MAP_LEFT + 107} y={MAP_TOP + 210} textAnchor="middle" fontSize="9">图书馆</text>
      </g>
      <g>
        <rect x={MAP_LEFT + 268} y={MAP_TOP + 184} width="118" height="42" rx="4" fill="#efe4cf" stroke="#6f6150" />
        <text x={MAP_LEFT + 327} y={MAP_TOP + 210} textAnchor="middle" fontSize="9">食堂</text>
      </g>
      <g>
        <path d={`M${MAP_LEFT + 10} ${MAP_TOP + 235} L${MAP_LEFT + 78} ${MAP_TOP + 261} L${MAP_LEFT + 78} ${MAP_TOP + 278} L${MAP_LEFT + 10} ${MAP_TOP + 252} Z`} fill="#e6d7ae" stroke="#6f6150" />
        <text x={MAP_LEFT + 44} y={MAP_TOP + 300} textAnchor="middle" fontSize="9">校门</text>
      </g>
      <g>
        <ellipse cx={MAP_LEFT + 378} cy={MAP_TOP + 274} rx="34" ry="18" fill="#b4cfda" stroke="#5f86a0" />
        <text x={MAP_LEFT + 378} y={MAP_TOP + 302} textAnchor="middle" fontSize="8">小池塘</text>
      </g>
      {children}
    </g>
  );
}

function ScaleBar({ denom, y = 396 }: { denom: number; y?: number }) {
  const metersPerCm = denom / 100;
  const total = metersPerCm * 4;
  return (
    <g transform={`translate(46 ${y})`}>
      <rect x="0" y="-8" width="220" height="14" fill="#fffdf6" stroke="#2f261e" />
      <rect x="0" y="-8" width="55" height="14" fill="#2f261e" />
      <rect x="110" y="-8" width="55" height="14" fill="#2f261e" />
      <text x="0" y="20" fontSize="8" fill="#4a3f34">0</text>
      <text x="55" y="20" textAnchor="middle" fontSize="8" fill="#4a3f34">{formatDistance(total / 4)}</text>
      <text x="110" y="20" textAnchor="middle" fontSize="8" fill="#4a3f34">{formatDistance(total / 2)}</text>
      <text x="165" y="20" textAnchor="middle" fontSize="8" fill="#4a3f34">{formatDistance((total / 4) * 3)}</text>
      <text x="220" y="20" textAnchor="end" fontSize="8" fill="#4a3f34">{formatDistance(total)}</text>
    </g>
  );
}

function SchoolRuler({
  a,
  b,
  onDown,
}: {
  a: Point;
  b: Point;
  onDown: (key: 'a' | 'b') => (event: ReactPointerEvent<SVGCircleElement>) => void;
}) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const ticks = Math.max(2, Math.round(length / 34));
  return (
    <g>
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#b23a38" strokeWidth="3" />
      <g transform={`translate(${a.x} ${a.y}) rotate(${angle})`}>
        <rect x="-4" y="-15" width={length + 8} height="10" rx="3" fill="#f2dfae" stroke="#8a6a32" strokeWidth="1" opacity="0.92" />
        {Array.from({ length: ticks + 1 }, (_, index) => {
          const x = (index / ticks) * length;
          const tall = index % 2 === 0;
          return <line key={index} x1={x} y1="-15" x2={x} y2={tall ? -8 : -11} stroke="#6f5a32" strokeWidth="0.8" />;
        })}
      </g>
      <circle cx={a.x} cy={a.y} r="8" fill="#b23a38" stroke="#fffdf6" strokeWidth="2" onPointerDown={onDown('a')} style={{ cursor: 'grab' }} />
      <circle cx={b.x} cy={b.y} r="8" fill="#2b67a3" stroke="#fffdf6" strokeWidth="2" onPointerDown={onDown('b')} style={{ cursor: 'grab' }} />
      <text x={a.x + 10} y={a.y - 10} fontSize="9" fill="#b23a38">A</text>
      <text x={b.x + 10} y={b.y - 10} fontSize="9" fill="#2b67a3">B</text>
    </g>
  );
}

export default function ScaleLab() {
  const [mapCm, setMapCm] = useState(4.5);
  const [denom, setDenom] = useState(2000);
  const [points, setPoints] = useState<{ a: Point; b: Point }>({
    a: { x: MAP_LEFT + 42, y: MAP_TOP + 250 },
    b: { x: MAP_LEFT + 322, y: MAP_TOP + 92 },
  });
  const [drag, setDrag] = useState<'a' | 'b' | null>(null);
  const [zoom, setZoom] = useState(5);
  const [showDetail, setShowDetail] = useState(true);
  const svgRef = useRef<SVGSVGElement>(null);

  const runtime = useLessonRuntime({
    page,
    steps: STEPS,
    onReset: () => {
      setMapCm(4.5);
      setDenom(2000);
      setPoints({ a: { x: MAP_LEFT + 42, y: MAP_TOP + 250 }, b: { x: MAP_LEFT + 322, y: MAP_TOP + 92 } });
      setDrag(null);
      setZoom(5);
      setShowDetail(true);
    },
  });
  const step = runtime.state.step;

  const realMeters = (mapCm * denom) / 100;
  const screenCm =
    Math.hypot(points.b.x - points.a.x, points.b.y - points.a.y) / UNITS_PER_CM;
  const measuredMeters = (screenCm * denom) / 100;
  const zoomExtent = 20 / zoom;
  const zoomDenom = Math.max(500, Math.round(2000 / (zoom / 2)));
  const shownDenom = step === 3 ? zoomDenom : denom;
  const detailLevel = zoom / 10;

  const onPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!drag || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const point = clampPoint({
      x: ((event.clientX - rect.left) / rect.width) * 720,
      y: ((event.clientY - rect.top) / rect.height) * 430,
    });
    setPoints((current) => ({ ...current, [drag]: point }));
  };

  const stage = (
    <div className={`lv-stage sc-stage${runtime.paused2d ? ' paused' : ''}`}>
      <svg
        ref={svgRef}
        className="lv-svg"
        viewBox="0 0 720 430"
        role="img"
        aria-label="比例尺互动演示"
        onPointerMove={onPointerMove}
        onPointerUp={() => setDrag(null)}
        onPointerLeave={() => setDrag(null)}
      >
        <defs>
          <pattern id="sc-paper" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M20 0H0V20" fill="none" stroke="#cdbfa8" strokeWidth="0.4" opacity="0.5" />
          </pattern>
        </defs>

        {step === 0 ? (
          <g>
            <rect x="24" y="24" width="672" height="382" rx="12" fill="#fffdf6" stroke="#cdbfa8" />
            <text x="52" y="58" fontSize="14" fill="#2f261e">比例尺 = 图上距离 ÷ 实地距离</text>
            <g transform="translate(60 92)">
              <line x1="0" y1="0" x2={mapCm * UNITS_PER_CM} y2="0" stroke="#b23a38" strokeWidth="4" />
              <line x1="0" y1="-16" x2="0" y2="16" stroke="#b23a38" strokeWidth="2" />
              <line x1={mapCm * UNITS_PER_CM} y1="-16" x2={mapCm * UNITS_PER_CM} y2="16" stroke="#b23a38" strokeWidth="2" />
              <text x={(mapCm * UNITS_PER_CM) / 2} y="-24" textAnchor="middle" fontSize="11" fill="#b23a38">图上 {mapCm.toFixed(1)} cm</text>
            </g>
            <g transform="translate(60 170)">
              <line x1="0" y1="0" x2="540" y2="0" stroke="#2b67a3" strokeWidth="3" strokeDasharray="8 7" />
              <line x1="0" y1="-14" x2="0" y2="14" stroke="#2b67a3" strokeWidth="2" />
              <line x1="540" y1="-14" x2="540" y2="14" stroke="#2b67a3" strokeWidth="2" />
              <text x="270" y="-22" textAnchor="middle" fontSize="11" fill="#2b67a3">实地 {formatDistance(realMeters)}</text>
              <text x="270" y="30" textAnchor="middle" fontSize="9" fill="#6f6150">比例尺 1∶{denom.toLocaleString('zh-CN')}</text>
            </g>
            <g transform="translate(58 230)">
              <rect x="0" y="0" width="600" height="132" rx="10" fill="#fbf7ec" stroke="#cdbfa8" />
              <text x="16" y="24" fontSize="11" fill="#2f261e">换一把尺子，实时算一算</text>
              <text x="16" y="48" fontSize="9" fill="#6f6150">图上距离每增加 1 cm，实地距离就增加 {(denom / 100).toFixed(0)} m。</text>
              <text x="16" y="70" fontSize="9" fill="#6f6150">分母越大，图上 1 cm 代表的实地距离越远。</text>
              <g transform="translate(16 88)">
                <rect x="0" y="0" width={Math.min(560, realMeters * 2)} height="22" rx="6" fill="#dfe7ef" stroke="#2b67a3" />
                <text x="8" y="16" fontSize="9" fill="#2b67a3">{formatDistance(realMeters)}</text>
              </g>
              <text x="16" y="128" fontSize="8" fill="#6f6150">换算：1 m = 100 cm，1 km = 100000 cm</text>
            </g>
            <g transform="translate(480 74)">
              <rect x="0" y="0" width="190" height="78" rx="10" fill="#f3ead7" stroke="#cdbfa8" />
              <text x="14" y="24" fontSize="10" fill="#6f6150">当前比例尺</text>
              <text x="14" y="48" fontSize="18" fill="#b23a38" className="lv-mono">1∶{denom.toLocaleString('zh-CN')}</text>
              <text x="14" y="66" fontSize="8" fill="#4a3f34">{textScale(denom)}</text>
            </g>
          </g>
        ) : null}

        {step === 1 ? (
          <g>
            <rect x="24" y="24" width="672" height="382" rx="12" fill="#fffdf6" stroke="#cdbfa8" />
            <text x="52" y="58" fontSize="14" fill="#2f261e">同一个比例尺，三种写法</text>
            <g transform="translate(52 90)">
              <rect x="0" y="0" width="608" height="66" rx="10" fill="#fbf7ec" stroke="#cdbfa8" />
              <text x="16" y="24" fontSize="9" fill="#6f6150">数字式</text>
              <text x="16" y="50" fontSize="20" fill="#b23a38" className="lv-mono">1∶{denom.toLocaleString('zh-CN')}</text>
              <text x="270" y="42" fontSize="9" fill="#4a3f34">图上 1 份 = 实地 {denom.toLocaleString('zh-CN')} 份</text>
            </g>
            <g transform="translate(52 176)">
              <rect x="0" y="0" width="608" height="66" rx="10" fill="#fbf7ec" stroke="#cdbfa8" />
              <text x="16" y="24" fontSize="9" fill="#6f6150">文字式</text>
              <text x="16" y="50" fontSize="15" fill="#2b67a3">{textScale(denom)}</text>
            </g>
            <g transform="translate(52 262)">
              <rect x="0" y="0" width="608" height="96" rx="10" fill="#fbf7ec" stroke="#cdbfa8" />
              <text x="16" y="24" fontSize="9" fill="#6f6150">线段式</text>
              <ScaleBar denom={denom} y={58} />
            </g>
            <g transform="translate(52 372)">
              <rect x="0" y="-16" width="608" height="22" rx="11" fill="#f3ead7" />
              <text x="16" y="0" fontSize="8" fill="#6f6150">记忆：分母越大，比例尺越小；图上 1 cm 代表的实地距离越远。</text>
            </g>
            <g transform="translate(478 82)">
              <circle cx="0" cy="0" r="42" fill="#dfe7ef" stroke="#2b67a3" />
              <path d="M0 0 L0 -34" stroke="#b23a38" strokeWidth="2" />
              <path d="M0 0 L25 22" stroke="#2b67a3" strokeWidth="2" />
              <text x="0" y="58" textAnchor="middle" fontSize="8" fill="#4a3f34">图上一份</text>
            </g>
          </g>
        ) : null}

        {step === 2 ? (
          <g>
            <rect x="24" y="24" width="672" height="382" rx="12" fill="#fffdf6" stroke="#cdbfa8" />
            <CampusBase>
              <SchoolRuler
                a={points.a}
                b={points.b}
                onDown={(key) => (event) => {
                  event.stopPropagation();
                  setDrag(key);
                  (event.target as Element).setPointerCapture?.(event.pointerId);
                }}
              />
            </CampusBase>
            <g transform="translate(500 64)">
              <rect x="0" y="0" width="172" height="118" rx="10" fill="#fbf7ec" stroke="#cdbfa8" />
              <text x="12" y="22" fontSize="9" fill="#6f6150">图上量得</text>
              <text x="12" y="46" fontSize="18" fill="#b23a38" className="lv-mono">{screenCm.toFixed(1)} cm</text>
              <text x="12" y="70" fontSize="9" fill="#6f6150">比例尺 1∶{denom.toLocaleString('zh-CN')}</text>
              <text x="12" y="92" fontSize="13" fill="#2b67a3">{formatDistance(measuredMeters)}</text>
              <text x="12" y="108" fontSize="8" fill="#6f6150">拖动 A / B 两点</text>
            </g>
            <g transform="translate(500 196)">
              <rect x="0" y="0" width="172" height="96" rx="10" fill="#f3ead7" stroke="#cdbfa8" />
              <text x="12" y="22" fontSize="9" fill="#6f6150">换算步骤</text>
              <text x="12" y="42" fontSize="8" fill="#4a3f34">① 量图上距离</text>
              <text x="12" y="58" fontSize="8" fill="#4a3f34">② 乘比例尺分母</text>
              <text x="12" y="74" fontSize="8" fill="#4a3f34">③ 厘米换算成米</text>
              <text x="12" y="88" fontSize="8" fill="#b23a38">= {screenCm.toFixed(1)} × {denom.toLocaleString('zh-CN')} cm</text>
            </g>
            <g transform="translate(52 386)">
              <path d="M0 0 L572 0" stroke="#6f6150" strokeWidth="1" />
              {Array.from({ length: 17 }, (_, index) => (
                <path
                  key={index}
                  d={`M${index * UNITS_PER_CM} 0 V${index % 5 === 0 ? 8 : 4}`}
                  stroke="#6f6150"
                  strokeWidth="1"
                />
              ))}
              <text x="0" y="20" fontSize="8" fill="#6f6150">
                图面刻度：1 cm = {UNITS_PER_CM} 图面单位（固定，不随屏幕缩放变化）；A、B 的距离按这个刻度换算。
              </text>
            </g>
          </g>
        ) : null}

        {step === 3 ? (
          <g>
            <rect x="24" y="24" width="672" height="382" rx="12" fill="#fffdf6" stroke="#cdbfa8" />
            <g transform="translate(54 54)">
              <rect x="0" y="0" width="410" height="318" rx="10" fill="#f8f3e7" stroke="#8a7c68" />
              <rect x="8" y="8" width="394" height="302" fill="url(#sc-paper)" />
              <g transform={`translate(205 159) scale(${0.5 + zoom * 0.13}) translate(-205 -159)`}>
                {zoom >= 4 ? (
                  <g>
                    <rect x="54" y="48" width="86" height="54" rx="4" fill="#e8dcc4" stroke="#6f6150" />
                    <rect x="260" y="54" width="96" height="48" rx="8" fill="#d9e4c8" stroke="#6f6150" />
                    <rect x="70" y="196" width="78" height="38" rx="4" fill="#efe4cf" stroke="#6f6150" />
                    <rect x="248" y="196" width="88" height="38" rx="4" fill="#efe4cf" stroke="#6f6150" />
                    <path d="M30 244 L330 244" stroke="#d7c6aa" strokeWidth="12" />
                    {showDetail ? (
                      <>
                        <text x="96" y="80" textAnchor="middle" fontSize="8">教学楼</text>
                        <text x="308" y="82" textAnchor="middle" fontSize="8">操场</text>
                        <text x="109" y="220" textAnchor="middle" fontSize="8">图书馆</text>
                        <text x="292" y="220" textAnchor="middle" fontSize="8">食堂</text>
                      </>
                    ) : null}
                  </g>
                ) : null}
                {zoom >= 2 && zoom < 4 ? (
                  <g>
                    <path d="M36 160 C120 120 280 124 372 168" fill="none" stroke="#d7c6aa" strokeWidth="14" />
                    <path d="M198 28 L210 292" stroke="#d7c6aa" strokeWidth="10" />
                    {[[86, 74], [286, 78], [104, 228], [282, 228], [190, 150]].map(([x, y], index) => (
                      <rect key={index} x={x} y={y} width="38" height="26" rx="3" fill={index === 4 ? '#c8695a' : '#e8dcc4'} stroke="#6f6150" />
                    ))}
                    <text x="205" y="148" textAnchor="middle" fontSize="8">校园平面图</text>
                  </g>
                ) : null}
                {zoom < 2 ? (
                  <g>
                    <path d="M24 180 C110 112 294 112 386 180 C306 238 108 238 24 180 Z" fill="#e6d7ae" stroke="#6f6150" />
                    <path d="M120 154 L190 144 L232 168 M140 208 L214 214 L270 196" stroke="#a9bf8c" strokeWidth="5" />
                    <text x="205" y="182" textAnchor="middle" fontSize="10">城市 / 区域</text>
                    <text x="205" y="200" textAnchor="middle" fontSize="8" fill="#6f6150">范围更大，细节更少</text>
                  </g>
                ) : null}
              </g>
              <rect x="0" y="0" width="410" height="318" rx="10" fill="none" stroke="#2f261e" strokeWidth="1.2" />
              <text x="205" y="338" textAnchor="middle" fontSize="9" fill="#6f6150">同一图幅 · 比例尺 1∶{zoomDenom.toLocaleString('zh-CN')}</text>
            </g>
            <g transform="translate(490 62)">
              <rect x="0" y="0" width="184" height="164" rx="10" fill="#fbf7ec" stroke="#cdbfa8" />
              <text x="12" y="22" fontSize="10" fill="#b23a38">看得见的范围</text>
              <text x="12" y="52" fontSize="20" fill="#2b67a3" className="lv-mono">{zoomExtent.toFixed(1)} km</text>
              <text x="12" y="76" fontSize="9" fill="#6f6150">内容详略</text>
              <rect x="12" y="86" width="152" height="8" rx="4" fill="#e8e0cf" />
              <rect x="12" y="86" width={Math.max(8, 152 * (1 - detailLevel) * 0.5 + 76)} height="8" rx="4" fill="#b23a38" />
              <text x="12" y="114" fontSize="9" fill="#4a3f34">{zoom >= 7 ? '大到能看清教学楼、操场' : zoom >= 3 ? '看到校园和周边道路' : '只看到城市轮廓'}</text>
              <text x="12" y="138" fontSize="8" fill="#6f6150">大比例尺：范围小、内容详细</text>
              <text x="12" y="152" fontSize="8" fill="#6f6150">小比例尺：范围大、内容简略</text>
            </g>
            <g transform="translate(490 244)">
              <rect x="0" y="0" width="184" height="90" rx="10" fill="#f3ead7" stroke="#cdbfa8" />
              <text x="12" y="22" fontSize="9" fill="#6f6150">选图口诀</text>
              <text x="12" y="42" fontSize="8" fill="#4a3f34">看范围 → 选小比例尺</text>
              <text x="12" y="58" fontSize="8" fill="#4a3f34">看细节 → 选大比例尺</text>
              <text x="12" y="78" fontSize="8" fill="#b23a38">图幅相同，二者不可兼得</text>
            </g>
          </g>
        ) : null}
      </svg>
      <div className="lv-legend">
        {step === 2 ? (
          <>
            <span><i style={{ borderColor: '#b23a38' }} />A 点</span>
            <span><i style={{ borderColor: '#2b67a3' }} />B 点</span>
            <span><i style={{ borderColor: '#8a6a32' }} />直尺</span>
          </>
        ) : (
          <>
            <span><i style={{ borderColor: '#b23a38' }} />图上距离</span>
            <span><i style={{ borderColor: '#2b67a3' }} />实地距离</span>
          </>
        )}
      </div>
      <div className="lv-hud">
        <div className="lv-hud-card">
          {step === 2 ? <><span>量得距离</span><b>{formatDistance(measuredMeters)}</b></> : <><span>当前比例尺</span><b>1∶{shownDenom.toLocaleString('zh-CN')}</b></>}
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
            '比例尺是图上距离与实地距离的比。先统一单位，再代入公式。',
            '数字式、文字式和线段式说的是同一件事，只是写法不同。',
            '在校园图上量出两点间的图上距离，再乘比例尺分母，就能得到实地距离。',
            '图幅一样大时，比例尺越大，表示的范围越小，内容越详细；反过来也一样。',
          ][step]
        }
      />
      <div className="n-body">
        {step === 0 ? (
          <ControlSection title="调一调" note="图上距离与分母">
            <TickSlider label="图上距离" value={mapCm} min={1} max={10} step={0.5} unit="cm" onChange={setMapCm} />
            <TickSlider label="比例尺分母" value={denom} min={500} max={100000} step={500} onChange={setDenom} />
            <p className="sc-formula">实地距离 = {mapCm.toFixed(1)} × {denom.toLocaleString('zh-CN')} cm = {formatDistance(realMeters)}</p>
          </ControlSection>
        ) : null}

        {step === 1 ? (
          <ControlSection title="换一种写法" note="点选常用比例尺">
            <PresetPills
              items={DENOMS.map((value) => ({ key: String(value), label: `1∶${value.toLocaleString('zh-CN')}` }))}
              active={String(denom)}
              onSelect={(key) => setDenom(Number(key))}
            />
            <div className="sc-convert">
              <span>数字式</span><b>1∶{denom.toLocaleString('zh-CN')}</b>
              <span>文字式</span><b>{textScale(denom)}</b>
              <span>线段式</span><b>0 — {formatDistance(denom / 100)} — {formatDistance(denom / 50)}</b>
            </div>
          </ControlSection>
        ) : null}

        {step === 2 ? (
          <ControlSection title="量一量" note="拖动 A、B 两点">
            <TickSlider label="比例尺分母" value={denom} min={500} max={10000} step={500} onChange={setDenom} />
            <div className="sc-measure">
              <span>图上距离 <b>{screenCm.toFixed(1)} cm</b></span>
              <span>实地距离 <b>{formatDistance(measuredMeters)}</b></span>
            </div>
            <button type="button" className="lv-btn" onClick={() => setPoints({ a: { x: MAP_LEFT + 42, y: MAP_TOP + 250 }, b: { x: MAP_LEFT + 322, y: MAP_TOP + 92 } })}>
              复位 A / B
            </button>
          </ControlSection>
        ) : null}

        {step === 3 ? (
          <ControlSection title="缩放对比" note="拖动看范围与详略">
            <TickSlider label="放大倍数" value={zoom} min={1} max={10} unit="×" onChange={setZoom} />
            <ToggleSwitch checked={showDetail} onChange={setShowDetail} label="显示细节标注" hint="放大时出现建筑名称" />
            <div className="sc-measure">
              <span>可见范围 <b>{zoomExtent.toFixed(1)} km</b></span>
              <span>细节程度 <b>{zoom >= 7 ? '详细' : zoom >= 3 ? '中等' : '简略'}</b></span>
            </div>
          </ControlSection>
        ) : null}

        <div className="lv-readouts">
          <Readout label="比例尺" value={`1∶${shownDenom.toLocaleString('zh-CN')}`} tone="red" />
          <Readout label={step === 2 ? '实地距离' : '1 厘米代表'} value={step === 2 ? formatDistance(measuredMeters) : formatDistance(shownDenom / 100)} tone="blue" />
          <Readout label={step === 3 ? '可见范围' : '换算'} value={step === 3 ? `${zoomExtent.toFixed(1)} km` : `${mapCm.toFixed(1)} cm`} tone="green" />
        </div>

        <LessonPoints page={page} step={step} />
        <LessonThink page={page} note="做比例尺题时，先把图上距离和实地距离换成同一单位；不要被“分母大”误当成“比例尺大”。" />
        <LessonQuiz page={page} />
      </div>
      <LessonPager step={step} total={STEPS.length} onStep={runtime.setStep} />
    </>
  );

  return <LessonBook runtime={runtime} stage={stage} notes={notes} />;
}
