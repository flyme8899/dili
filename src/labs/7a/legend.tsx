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
import './legend.css';

const page = pageBySlug.get('legend')!;

const STEPS = ['一般定向法', '指向标定向法', '经纬网定向法', '图例、注记与寻路挑战'] as const;

const DIRS = [
  ['北', 'n'],
  ['东北', 'ne'],
  ['东', 'e'],
  ['东南', 'se'],
  ['南', 's'],
  ['西南', 'sw'],
  ['西', 'w'],
  ['西北', 'nw'],
] as const;

type DirKey = (typeof DIRS)[number][1];

const BEARING: Record<DirKey, number> = {
  n: 0,
  ne: 45,
  e: 90,
  se: 135,
  s: 180,
  sw: 225,
  w: 270,
  nw: 315,
};

const SYMBOLS = [
  { key: 'school', label: '学校', color: '#b23a38' },
  { key: 'hospital', label: '医院', color: '#b23a38' },
  { key: 'post', label: '邮局', color: '#2b67a3' },
  { key: 'rail', label: '铁路', color: '#2f261e' },
  { key: 'river', label: '河流', color: '#5f86a0' },
  { key: 'mountain', label: '山峰', color: '#8a5a2e' },
  { key: 'factory', label: '工厂', color: '#6f6150' },
  { key: 'restaurant', label: '餐厅', color: '#c06f17' },
] as const;

type SymbolKey = (typeof SYMBOLS)[number]['key'];

const GRID_W = 6;
const GRID_H = 4;
const CELL = 74;
const GRID_X = 64;
const GRID_Y = 76;

function cellCenter(x: number, y: number): { x: number; y: number } {
  return { x: GRID_X + x * CELL + CELL / 2, y: GRID_Y + y * CELL + CELL / 2 };
}

function dirFromBearing(bearing: number): DirKey {
  const normalized = ((bearing % 360) + 360) % 360;
  let best: DirKey = 'n';
  let min = 360;
  for (const [key, value] of Object.entries(BEARING) as [DirKey, number][]) {
    const diff = Math.abs(((normalized - value + 540) % 360) - 180);
    if (diff < min) {
      min = diff;
      best = key;
    }
  }
  return best;
}

function dirLabel(key: DirKey): string {
  return DIRS.find(([, value]) => value === key)?.[0] ?? '北';
}

function bearingOf(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return (Math.atan2(b.x - a.x, -(b.y - a.y)) * 180) / Math.PI;
}

function SymbolIcon({ kind, x, y, size = 22 }: { kind: SymbolKey; x: number; y: number; size?: number }) {
  const scale = size / 24;
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      {kind === 'school' ? (
        <>
          <path d="M-9 8 L-9 -2 L0 -9 L9 -2 L9 8 Z" fill="#fff8ea" stroke="#b23a38" strokeWidth="1.8" />
          <path d="M0 -9 L0 8 M-6 2 L6 2" stroke="#b23a38" strokeWidth="1.4" />
        </>
      ) : null}
      {kind === 'hospital' ? (
        <>
          <rect x="-8" y="-8" width="16" height="16" rx="3" fill="#fff8ea" stroke="#b23a38" strokeWidth="1.8" />
          <path d="M0 -5 L0 5 M-5 0 L5 0" stroke="#b23a38" strokeWidth="2.4" />
        </>
      ) : null}
      {kind === 'post' ? (
        <>
          <rect x="-9" y="-6" width="18" height="13" rx="2" fill="#fff8ea" stroke="#2b67a3" strokeWidth="1.7" />
          <path d="M-9 -5 L0 2 L9 -5" fill="none" stroke="#2b67a3" strokeWidth="1.6" />
        </>
      ) : null}
      {kind === 'rail' ? (
        <>
          <path d="M-10 7 L-3 -7 M0 7 L7 -7" stroke="#2f261e" strokeWidth="1.6" />
          <path d="M-6 -3 L3 -3 M-4 2 L5 2" stroke="#2f261e" strokeWidth="1.2" />
        </>
      ) : null}
      {kind === 'river' ? (
        <path d="M-10 5 C-5 -3 0 8 5 0 C8 -4 10 -4 10 -4" fill="none" stroke="#5f86a0" strokeWidth="3" strokeLinecap="round" />
      ) : null}
      {kind === 'mountain' ? (
        <>
          <path d="M-10 7 L-1 -8 L5 1 L8 -4 L11 7 Z" fill="#f3ead7" stroke="#8a5a2e" strokeWidth="1.5" />
          <path d="M-1 -8 L2 7" stroke="#8a5a2e" strokeWidth="0.8" />
        </>
      ) : null}
      {kind === 'factory' ? (
        <>
          <path d="M-9 7 L-9 -1 L-2 -4 L-2 -1 L4 -5 L4 7 Z" fill="#efe4cf" stroke="#6f6150" strokeWidth="1.5" />
          <path d="M7 7 L7 -9" stroke="#6f6150" strokeWidth="1.4" />
          <path d="M7 -9 C12 -9 12 -4 8 -4" fill="none" stroke="#6f6150" strokeWidth="1.2" />
        </>
      ) : null}
      {kind === 'restaurant' ? (
        <>
          <path d="M-8 -8 L-8 8 M-8 -8 C-3 -4 -3 2 -8 4" fill="none" stroke="#c06f17" strokeWidth="1.6" />
          <path d="M4 -8 L4 8 M4 -8 C9 -6 9 0 4 2" fill="none" stroke="#c06f17" strokeWidth="1.6" />
        </>
      ) : null}
    </g>
  );
}

function TownGrid({
  path,
  school,
  start,
  onCell,
}: {
  path: readonly { x: number; y: number }[];
  school: { x: number; y: number };
  start: { x: number; y: number };
  onCell?: (x: number, y: number) => void;
}) {
  return (
    <g>
      <rect x={GRID_X - 12} y={GRID_Y - 12} width={GRID_W * CELL + 24} height={GRID_H * CELL + 24} rx="10" fill="#f8f3e7" stroke="#8a7c68" />
      {Array.from({ length: GRID_W + 1 }, (_, index) => (
        <line key={`v${index}`} x1={GRID_X + index * CELL} y1={GRID_Y} x2={GRID_X + index * CELL} y2={GRID_Y + GRID_H * CELL} stroke="#d8cbb5" strokeWidth="1" />
      ))}
      {Array.from({ length: GRID_H + 1 }, (_, index) => (
        <line key={`h${index}`} x1={GRID_X} y1={GRID_Y + index * CELL} x2={GRID_X + GRID_W * CELL} y2={GRID_Y + index * CELL} stroke="#d8cbb5" strokeWidth="1" />
      ))}
      {Array.from({ length: GRID_W }, (_, x) =>
        Array.from({ length: GRID_H }, (_, y) => {
          const c = cellCenter(x, y);
          return (
            <rect
              key={`${x}-${y}`}
              x={GRID_X + x * CELL}
              y={GRID_Y + y * CELL}
              width={CELL}
              height={CELL}
              fill="transparent"
              onClick={() => onCell?.(x, y)}
              style={{ cursor: onCell ? 'pointer' : undefined }}
            />
          );
        }),
      )}
      {path.length > 1 ? (
        <path
          d={path.map((point, index) => {
            const c = cellCenter(point.x, point.y);
            return `${index === 0 ? 'M' : 'L'}${c.x} ${c.y}`;
          }).join(' ')}
          fill="none"
          stroke="#b23a38"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="8 6"
        />
      ) : null}
      <g>
        <rect x={cellCenter(start.x, start.y).x - 13} y={cellCenter(start.x, start.y).y - 17} width="26" height="26" rx="4" fill="#f3ead7" stroke="#2f261e" />
        <path d={`M${cellCenter(start.x, start.y).x - 13} ${cellCenter(start.x, start.y).y - 4} L${cellCenter(start.x, start.y).x + 13} ${cellCenter(start.x, start.y).y - 4} L${cellCenter(start.x, start.y).x} ${cellCenter(start.x, start.y).y - 17} Z`} fill="#c8695a" stroke="#2f261e" />
        <text x={cellCenter(start.x, start.y).x} y={cellCenter(start.x, start.y).y + 22} textAnchor="middle" fontSize="8">家</text>
      </g>
      <g>
        <SymbolIcon kind="school" x={cellCenter(school.x, school.y).x} y={cellCenter(school.x, school.y).y} size={30} />
        <text x={cellCenter(school.x, school.y).x} y={cellCenter(school.x, school.y).y + 24} textAnchor="middle" fontSize="8">学校</text>
      </g>
      <g transform={`translate(${GRID_X + GRID_W * CELL + 20} ${GRID_Y + 12})`}>
        <path d="M0 44 L0 0" stroke="#b23a38" strokeWidth="2" />
        <path d="M0 0 L-5 9 L0 6 L5 9 Z" fill="#b23a38" />
        <text x="0" y="-6" textAnchor="middle" fontSize="8" fill="#b23a38">北</text>
      </g>
    </g>
  );
}

export default function LegendLab() {
  const [path, setPath] = useState([{ x: 0, y: GRID_H - 1 }]);
  const [compass, setCompass] = useState(30);
  const [rotatePaper, setRotatePaper] = useState(false);
  const [compassPick, setCompassPick] = useState<DirKey | null>(null);
  const [gridMode, setGridMode] = useState<'grid' | 'arc' | 'polar'>('grid');
  const [target, setTarget] = useState({ x: 330, y: 156 });
  const [gridPick, setGridPick] = useState<DirKey | null>(null);
  const [pickedSymbol, setPickedSymbol] = useState<SymbolKey | null>(null);
  const [matched, setMatched] = useState<SymbolKey[]>([]);
  const [walkIndex, setWalkIndex] = useState(0);
  const [walkError, setWalkError] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragTarget = useRef(false);

  const runtime = useLessonRuntime({
    page,
    steps: STEPS,
    onReset: () => {
      setPath([{ x: 0, y: GRID_H - 1 }]);
      setCompass(30);
      setRotatePaper(false);
      setCompassPick(null);
      setGridMode('grid');
      setTarget({ x: 330, y: 156 });
      setGridPick(null);
      setPickedSymbol(null);
      setMatched([]);
      setWalkIndex(0);
      setWalkError(false);
    },
  });
  const step = runtime.state.step;
  const here = path[path.length - 1];
  const reached = here.x === GRID_W - 1 && here.y === 0;
  const school = { x: GRID_W - 1, y: 0 };
  const start = { x: 0, y: GRID_H - 1 };

  const move = (dx: number, dy: number) => {
    setPath((current) => {
      const last = current[current.length - 1];
      const next = {
        x: Math.max(0, Math.min(GRID_W - 1, last.x + dx)),
        y: Math.max(0, Math.min(GRID_H - 1, last.y + dy)),
      };
      if (next.x === last.x && next.y === last.y) return current;
      return [...current, next];
    });
  };

  const compassAnswer = useMemo(() => {
    const a = { x: 176, y: 250 };
    const b = { x: 328, y: 156 };
    return dirFromBearing(bearingOf(a, b) - compass);
  }, [compass]);

  const gridAnswer = useMemo(() => {
    const a = gridMode === 'polar' ? null : { x: 178, y: 256 };
    if (a) return dirFromBearing(bearingOf(a, target));
    return dirFromBearing(bearingOf({ x: 318, y: 210 }, target) + (rotatePaper ? 0 : 0));
  }, [gridMode, target, rotatePaper]);

  const gridCorrect = useMemo(() => {
    if (gridMode === 'polar') {
      const center = { x: 330, y: 212 };
      const a = { x: 250, y: 212 };
      const radial = Math.hypot(target.x - center.x, target.y - center.y) - Math.hypot(a.x - center.x, a.y - center.y);
      const cross = (target.x - center.x) * (a.y - center.y) - (target.y - center.y) * (a.x - center.x);
      if (Math.abs(radial) < 18) return cross > 0 ? 'w' : 'e';
      if (radial > 0) return cross > 0 ? 'sw' : 'se';
      return cross > 0 ? 'nw' : 'ne';
    }
    return gridAnswer;
  }, [gridAnswer, gridMode, target]);

  const onPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!dragTarget.current || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    setTarget({
      x: Math.max(120, Math.min(540, ((event.clientX - rect.left) / rect.width) * 720)),
      y: Math.max(90, Math.min(340, ((event.clientY - rect.top) / rect.height) * 430)),
    });
    setGridPick(null);
  };

  const compassBearingRelative = ((bearingOf({ x: 176, y: 250 }, { x: 328, y: 156 }) - compass) % 360 + 360) % 360;
  const compassMapRotation = rotatePaper ? -compass : 0;

  const routeSteps: DirKey[] = ['e', 'e', 'e', 'e', 'e', 'n', 'n', 'n'];

  const pickSymbolLabel = (label: string) => {
    if (!pickedSymbol) return;
    const symbol = SYMBOLS.find((item) => item.key === pickedSymbol);
    if (!symbol) return;
    if (symbol.label === label) {
      setMatched((current) => (current.includes(pickedSymbol) ? current : [...current, pickedSymbol]));
      setPickedSymbol(null);
    } else {
      setPickedSymbol(null);
    }
  };

  const tryRoute = (key: DirKey) => {
    if (routeSteps[walkIndex] === key) {
      const next = walkIndex + 1;
      setWalkIndex(next);
      setWalkError(false);
      if (next >= routeSteps.length) {
        let point = { ...start };
        const walked = [point];
        for (const dir of routeSteps) {
          if (dir === 'e') point = { ...point, x: point.x + 1 };
          else if (dir === 'w') point = { ...point, x: point.x - 1 };
          else if (dir === 'n') point = { ...point, y: point.y - 1 };
          else if (dir === 's') point = { ...point, y: point.y + 1 };
          walked.push(point);
        }
        setPath(walked);
      }
    } else {
      setWalkError(true);
      setWalkIndex(0);
      setPath([start]);
    }
  };

  const stage = (
    <div className={`lv-stage lg-stage${runtime.paused2d ? ' paused' : ''}`}>
      <svg
        ref={svgRef}
        className="lv-svg"
        viewBox="0 0 720 430"
        role="img"
        aria-label="方向与图例互动地图"
        onPointerMove={onPointerMove}
        onPointerUp={() => { dragTarget.current = false; }}
        onPointerLeave={() => { dragTarget.current = false; }}
      >
        <defs>
          <pattern id="lg-paper" width="18" height="18" patternUnits="userSpaceOnUse">
            <path d="M18 0H0V18" fill="none" stroke="#cdbfa8" strokeWidth="0.35" opacity="0.45" />
          </pattern>
        </defs>

        {step === 0 ? (
          <g>
            <rect x="24" y="24" width="672" height="382" rx="12" fill="#fffdf6" stroke="#cdbfa8" />
            <TownGrid path={path} school={school} start={start} />
            <g transform="translate(550 70)">
              <rect x="0" y="0" width="122" height="128" rx="10" fill="#fbf7ec" stroke="#cdbfa8" />
              <text x="12" y="22" fontSize="10" fill="#6f6150">一般定向法</text>
              <text x="12" y="44" fontSize="9" fill="#4a3f34">上北下南</text>
              <text x="12" y="62" fontSize="9" fill="#4a3f34">左西右东</text>
              <path d="M61 98 L61 78 M61 78 L55 88 M61 78 L67 88" stroke="#b23a38" strokeWidth="2" fill="none" />
              <text x="61" y="116" textAnchor="middle" fontSize="8" fill="#b23a38">北</text>
            </g>
            <g transform="translate(54 374)">
              <text x="0" y="0" fontSize="9" fill="#6f6150">从家出发，走到学校：{reached ? '到达！' : `已走 ${path.length - 1} 步`}</text>
              {path.length > 1 ? <text x="300" y="0" fontSize="9" fill="#b23a38">路线已画出</text> : null}
            </g>
          </g>
        ) : null}

        {step === 1 ? (
          <g>
            <rect x="24" y="24" width="672" height="382" rx="12" fill="#fffdf6" stroke="#cdbfa8" />
            <g transform={`rotate(${compassMapRotation} 300 215)`}>
              <rect x="48" y="54" width="484" height="322" rx="10" fill="#f8f3e7" stroke="#8a7c68" />
              <rect x="56" y="62" width="468" height="306" fill="url(#lg-paper)" />
              <path d="M80 300 C160 250 220 330 330 286 C414 252 470 286 510 256" fill="none" stroke="#b4cfda" strokeWidth="12" opacity="0.8" />
              <path d="M110 100 L210 100 L210 200 L420 200 L420 132" fill="none" stroke="#d7c6aa" strokeWidth="16" />
              <path d="M110 100 L210 100 L210 200 L420 200 L420 132" fill="none" stroke="#fffdf6" strokeWidth="2" strokeDasharray="6 6" />
              <g>
                <circle cx="176" cy="250" r="7" fill="#b23a38" stroke="#fffdf6" strokeWidth="2" />
                <text x="176" y="270" textAnchor="middle" fontSize="9">A</text>
              </g>
              <g>
                <circle cx="328" cy="156" r="7" fill="#2b67a3" stroke="#fffdf6" strokeWidth="2" />
                <text x="328" y="140" textAnchor="middle" fontSize="9">B</text>
              </g>
              <g transform={`translate(456 96) rotate(${compass})`}>
                <circle cx="0" cy="0" r="34" fill="#fbf7ec" stroke="#8a7c68" opacity="0.95" />
                <path d="M0 20 L0 -22" stroke="#b23a38" strokeWidth="2.4" />
                <path d="M0 -22 L-7 -8 L0 -12 L7 -8 Z" fill="#b23a38" />
                <text x="0" y="-30" textAnchor="middle" fontSize="10" fill="#b23a38">北</text>
              </g>
            </g>
            <g transform="translate(550 64)">
              <rect x="0" y="0" width="122" height="146" rx="10" fill="#fbf7ec" stroke="#cdbfa8" />
              <text x="12" y="22" fontSize="10" fill="#6f6150">指向标定向</text>
              <text x="12" y="44" fontSize="9" fill="#4a3f34">箭头指向北方</text>
              <text x="12" y="62" fontSize="9" fill="#4a3f34">先看指向标</text>
              <text x="12" y="80" fontSize="9" fill="#4a3f34">再看目标方位</text>
              <text x="12" y="106" fontSize="9" fill="#b23a38">B 在 A 的</text>
              <text x="12" y="128" fontSize="17" fill="#b23a38">{dirLabel(compassAnswer)}方</text>
            </g>
            <g transform="translate(54 390)">
              <text x="0" y="0" fontSize="9" fill="#6f6150">指向标现在偏离正北 {compass}°；点“转正”可以把整张纸转回来。</text>
            </g>
          </g>
        ) : null}

        {step === 2 ? (
          <g>
            <rect x="24" y="24" width="672" height="382" rx="12" fill="#fffdf6" stroke="#cdbfa8" />
            <g>
              <rect x="48" y="54" width="484" height="322" rx="10" fill="#f8f3e7" stroke="#8a7c68" />
              <rect x="56" y="62" width="468" height="306" fill="url(#lg-paper)" />
              {gridMode === 'grid' ? (
                <g>
                  {Array.from({ length: 7 }, (_, index) => (
                    <line key={`gv${index}`} x1={120 + index * 56} y1="100" x2={120 + index * 56} y2="336" stroke="#cdbfa8" strokeWidth="1" />
                  ))}
                  {Array.from({ length: 5 }, (_, index) => (
                    <line key={`gh${index}`} x1="120" y1={100 + index * 59} x2="456" y2={100 + index * 59} stroke="#cdbfa8" strokeWidth="1" />
                  ))}
                  <text x="456" y="92" textAnchor="end" fontSize="8" fill="#6f6150">经线指示南北</text>
                  <text x="456" y="350" textAnchor="end" fontSize="8" fill="#6f6150">纬线指示东西</text>
                </g>
              ) : null}
              {gridMode === 'arc' ? (
                <g>
                  {Array.from({ length: 6 }, (_, index) => (
                    <path key={`a${index}`} d={`M${140 + index * 56} 88 C${150 + index * 56} 180 ${120 + index * 56} 280 ${140 + index * 56} 350`} fill="none" stroke="#cdbfa8" strokeWidth="1" />
                  ))}
                  {Array.from({ length: 5 }, (_, index) => (
                    <path key={`b${index}`} d={`M110 ${120 + index * 54} C220 ${96 + index * 54} 340 ${150 + index * 54} 464 ${118 + index * 54}`} fill="none" stroke="#cdbfa8" strokeWidth="1" />
                  ))}
                </g>
              ) : null}
              {gridMode === 'polar' ? (
                <g>
                  {[60, 110, 160].map((r) => (
                    <circle key={r} cx="330" cy="212" r={r} fill="none" stroke="#cdbfa8" strokeWidth="1" />
                  ))}
                  {Array.from({ length: 8 }, (_, index) => (
                    <line key={index} x1="330" y1="52" x2="330" y2="372" stroke="#cdbfa8" strokeWidth="0.8" transform={`rotate(${index * 45} 330 212)`} />
                  ))}
                  <text x="330" y="196" textAnchor="middle" fontSize="10" fill="#6f6150">北极</text>
                  <text x="330" y="228" textAnchor="middle" fontSize="8" fill="#6f6150">北在中心</text>
                  <text x="384" y="112" fontSize="8" fill="#b23a38">东：逆时针</text>
                </g>
              ) : null}
              <g>
                <circle cx={gridMode === 'polar' ? 250 : 178} cy={gridMode === 'polar' ? 212 : 256} r="7" fill="#b23a38" stroke="#fffdf6" strokeWidth="2" />
                <text x={gridMode === 'polar' ? 250 : 178} y={gridMode === 'polar' ? 232 : 276} textAnchor="middle" fontSize="9">A</text>
              </g>
              <g
                onPointerDown={(event) => {
                  dragTarget.current = true;
                  (event.target as Element).setPointerCapture?.(event.pointerId);
                }}
                style={{ cursor: 'grab' }}
              >
                <circle cx={target.x} cy={target.y} r="10" fill="#2b67a3" opacity="0.18" />
                <circle cx={target.x} cy={target.y} r="7" fill="#2b67a3" stroke="#fffdf6" strokeWidth="2" />
                <text x={target.x} y={target.y - 14} textAnchor="middle" fontSize="9">B</text>
              </g>
            </g>
            <g transform="translate(550 64)">
              <rect x="0" y="0" width="122" height="166" rx="10" fill="#fbf7ec" stroke="#cdbfa8" />
              <text x="12" y="22" fontSize="10" fill="#6f6150">经纬网定向</text>
              <text x="12" y="42" fontSize="8" fill="#4a3f34">经线：南北</text>
              <text x="12" y="58" fontSize="8" fill="#4a3f34">纬线：东西</text>
              <text x="12" y="78" fontSize="8" fill="#4a3f34">极地俯视：</text>
              <text x="12" y="94" fontSize="8" fill="#4a3f34">北在中心</text>
              <text x="12" y="120" fontSize="9" fill="#b23a38">B 在 A 的</text>
              <text x="12" y="144" fontSize="17" fill="#b23a38">{dirLabel(gridCorrect)}方</text>
            </g>
            <g transform="translate(54 390)">
              <text x="0" y="0" fontSize="9" fill="#6f6150">拖动蓝色 B 点，看看方位怎样变化。</text>
            </g>
          </g>
        ) : null}

        {step === 3 ? (
          <g>
            <rect x="24" y="24" width="672" height="382" rx="12" fill="#fffdf6" stroke="#cdbfa8" />
            <g transform="translate(44 48)">
              <rect x="0" y="0" width="316" height="330" rx="10" fill="#f8f3e7" stroke="#8a7c68" />
              <rect x="8" y="8" width="300" height="314" fill="url(#lg-paper)" />
              <text x="16" y="26" fontSize="10" fill="#6f6150">图例符号 · 点符号再点名称</text>
              {SYMBOLS.slice(0, 6).map((symbol, index) => {
                const x = 42 + (index % 3) * 92;
                const y = 70 + Math.floor(index / 3) * 88;
                const done = matched.includes(symbol.key);
                return (
                  <g
                    key={symbol.key}
                    transform={`translate(${x} ${y})`}
                    onClick={() => setPickedSymbol(symbol.key)}
                    style={{ cursor: 'pointer' }}
                  >
                    <rect x="-24" y="-24" width="76" height="64" rx="8" fill={pickedSymbol === symbol.key ? '#f3d7d2' : done ? '#e2ecd9' : '#fffdf6'} stroke={pickedSymbol === symbol.key ? '#b23a38' : done ? '#3d7a4f' : '#cdbfa8'} />
                    <SymbolIcon kind={symbol.key} x={13} y={5} size={22} />
                    <text x="13" y="30" textAnchor="middle" fontSize="8">{done ? '✓ 已配对' : '?'}</text>
                  </g>
                );
              })}
              <g transform="translate(254 244)">
                <text x="0" y="0" fontSize="9" fill="#6f6150">图例</text>
                <text x="0" y="18" fontSize="8" fill="#4a3f34">符号 + 文字 + 数字</text>
                <text x="0" y="34" fontSize="8" fill="#4a3f34">= 地图的语言</text>
              </g>
            </g>
            <g transform="translate(382 54)">
              <rect x="0" y="0" width="292" height="164" rx="10" fill="#fbf7ec" stroke="#cdbfa8" />
              <text x="12" y="22" fontSize="10" fill="#6f6150">把符号和名称配对</text>
              {SYMBOLS.slice(0, 6).map((symbol, index) => {
                const done = matched.includes(symbol.key);
                return (
                  <g key={symbol.key} transform={`translate(${12 + (index % 2) * 134} ${34 + Math.floor(index / 2) * 38})`} onClick={() => pickSymbolLabel(symbol.label)} style={{ cursor: 'pointer' }}>
                    <rect x="0" y="0" width="122" height="28" rx="6" fill={done ? '#e2ecd9' : '#fffdf6'} stroke={done ? '#3d7a4f' : '#cdbfa8'} />
                    <text x="10" y="18" fontSize="8.5" fill={done ? '#3d7a4f' : '#4a3f34'}>{symbol.label}{done ? ' ✓' : ''}</text>
                  </g>
                );
              })}
            </g>
            <g transform="translate(382 234)">
              <rect x="0" y="0" width="292" height="168" rx="10" fill="#f3ead7" stroke="#cdbfa8" />
              <text x="12" y="22" fontSize="10" fill="#6f6150">从家走到学校，按顺序报方向</text>
              <text x="12" y="44" fontSize="8.5" fill="#4a3f34">路线：向东 5 格，再向北 3 格</text>
              <g transform="translate(12 58)">
                {routeSteps.map((key, index) => (
                  <g key={`${key}-${index}`} transform={`translate(${(index % 4) * 66} ${Math.floor(index / 4) * 32} 0)`}>
                    <rect x="0" y="0" width="56" height="26" rx="6" fill={walkIndex > index ? '#b23a38' : '#fffdf6'} stroke={walkIndex > index ? '#b23a38' : '#cdbfa8'} />
                    <text x="28" y="17" textAnchor="middle" fontSize="8.5" fill={walkIndex > index ? '#fff8ec' : '#4a3f34'}>{dirLabel(key)}</text>
                  </g>
                ))}
              </g>
              <text x="12" y="136" fontSize="9" fill={walkError ? '#b23a38' : '#4a3f34'}>{walkError ? '走错了，回到起点再试。' : reached ? '到达学校！' : `下一步：${dirLabel(routeSteps[walkIndex])}`}</text>
              <text x="12" y="156" fontSize="8" fill="#6f6150">配齐 6 个图例后再完成路线。</text>
            </g>
          </g>
        ) : null}
      </svg>
      <div className="lv-legend">
        <span><i style={{ borderColor: '#b23a38' }} />路线 / A</span>
        <span><i style={{ borderColor: '#2b67a3' }} />目标 B</span>
        <span><i style={{ borderColor: '#6f6150' }} />网格</span>
      </div>
      <div className="lv-hud">
        <div className="lv-hud-card">
          {step === 0 ? <><span>已走</span><b>{path.length - 1} 步</b></> : null}
          {step === 1 ? <><span>指向标</span><b>{compass}°</b></> : null}
          {step === 2 ? <><span>B 点方位</span><b>{dirLabel(gridCorrect)}</b></> : null}
          {step === 3 ? <><span>已配对</span><b>{matched.length} / 6</b></> : null}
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
            '没有指向标和经纬网时，一般地图按“上北下南，左西右东”判断方向。',
            '有指向标时，先找到箭头指向的北方，再判断目标在哪个方向。',
            '经纬网地图上，经线指示南北，纬线指示东西；极地俯视图要抓住“北在中心”。',
            '图例是符号，注记是文字和数字。读懂它们，才能在图上找到路。',
          ][step]
        }
      />
      <div className="n-body">
        {step === 0 ? (
          <ControlSection title="走一走" note="每次走一格">
            <div className="lg-pad">
              <button type="button" className="lv-btn" onClick={() => move(0, -1)}>↑ 北</button>
              <div>
                <button type="button" className="lv-btn" onClick={() => move(-1, 0)}>← 西</button>
                <button type="button" className="lv-btn" onClick={() => move(1, 0)}>东 →</button>
              </div>
              <button type="button" className="lv-btn" onClick={() => move(0, 1)}>↓ 南</button>
            </div>
            <button type="button" className="lv-btn" onClick={() => setPath([start])}>回到起点</button>
            <p className="lg-note">从家（西南角）走到学校（东北角），试着用最少的步数。</p>
          </ControlSection>
        ) : null}

        {step === 1 ? (
          <ControlSection title="转一转指向标" note="看 B 在 A 的哪边">
            <TickSlider label="指向标偏转" value={compass} min={0} max={330} step={30} unit="°" onChange={setCompass} />
            <ToggleSwitch checked={rotatePaper} onChange={setRotatePaper} label="把整张纸转正" hint="纸转正后，指向标回到正上方" />
            <div className="lg-choice">
              {DIRS.map(([label, key]) => (
                <button
                  key={key}
                  type="button"
                  className={`lv-btn${compassPick === key ? ' on' : ''}`}
                  onClick={() => setCompassPick(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            {compassPick ? (
              <p className={`lg-feedback ${compassPick === compassAnswer ? 'ok' : 'no'}`}>
                {compassPick === compassAnswer ? `对了，B 在 A 的${dirLabel(compassAnswer)}方。` : `再想想：以指向标箭头为北，B 在 A 的${dirLabel(compassAnswer)}方。`}
              </p>
            ) : null}
          </ControlSection>
        ) : null}

        {step === 2 ? (
          <ControlSection title="换一种经纬网" note="拖动 B 点">
            <PresetPills
              items={[
                { key: 'grid', label: '方格网' },
                { key: 'arc', label: '弧线网' },
                { key: 'polar', label: '极地俯视' },
              ]}
              active={gridMode}
              onSelect={(key) => {
                setGridMode(key as typeof gridMode);
                setTarget(key === 'polar' ? { x: 414, y: 174 } : { x: 330, y: 156 });
                setGridPick(null);
              }}
            />
            <div className="lg-choice">
              {DIRS.map(([label, key]) => (
                <button key={key} type="button" className={`lv-btn${gridPick === key ? ' on' : ''}`} onClick={() => setGridPick(key)}>
                  {label}
                </button>
              ))}
            </div>
            {gridPick ? (
              <p className={`lg-feedback ${gridPick === gridCorrect ? 'ok' : 'no'}`}>
                {gridPick === gridCorrect ? `对了，B 在 A 的${dirLabel(gridCorrect)}方。` : `再看一眼：B 在 A 的${dirLabel(gridCorrect)}方。`}
              </p>
            ) : null}
          </ControlSection>
        ) : null}

        {step === 3 ? (
          <ControlSection title="图例配对与寻路" note="先配对，再走路线">
            <div className="lg-choices">
              {['学校', '医院', '邮局', '铁路', '河流', '山峰'].map((label) => (
                <button key={label} type="button" className="lv-btn" onClick={() => pickSymbolLabel(label)}>{label}</button>
              ))}
            </div>
            <div className="lg-choice">
              <button type="button" className="lv-btn" onClick={() => tryRoute('e')}>东</button>
              <button type="button" className="lv-btn" onClick={() => tryRoute('n')}>北</button>
              <button type="button" className="lv-btn" onClick={() => tryRoute('w')}>西</button>
              <button type="button" className="lv-btn" onClick={() => tryRoute('s')}>南</button>
            </div>
            <p className="lg-note">当前进度：{walkIndex} / {routeSteps.length}。答错会回到起点。</p>
          </ControlSection>
        ) : null}

        <div className="lv-readouts">
          <Readout label={step === 0 ? '已走步数' : step === 1 ? '指向标' : step === 2 ? 'B 点方位' : '图例配对'} value={step === 0 ? path.length - 1 : step === 1 ? `${compass}°` : step === 2 ? dirLabel(gridCorrect) : `${matched.length}/6`} tone="red" />
          <Readout label={step === 0 ? '位置' : step === 1 ? 'A → B' : step === 2 ? '定向依据' : '路线进度'} value={step === 0 ? (reached ? '到校' : '在路上') : step === 1 ? dirLabel(compassAnswer) : step === 2 ? (gridMode === 'polar' ? '北在中心' : '经纬线') : `${walkIndex}/${routeSteps.length}`} tone="blue" />
          <Readout label="定向方法" value={step === 0 ? '一般定向' : step === 1 ? '指向标' : step === 2 ? '经纬网' : '图例注记'} tone="green" />
        </div>

        <LessonPoints page={page} step={step} />
        <LessonThink page={page} note="先确定“北”在哪里，再判断东西。指向标、经纬网、一般定向法，本质都是先找北方。" />
        <LessonQuiz page={page} />
      </div>
      <LessonPager step={step} total={STEPS.length} onStep={runtime.setStep} />
    </>
  );

  return <LessonBook runtime={runtime} stage={stage} notes={notes} />;
}
