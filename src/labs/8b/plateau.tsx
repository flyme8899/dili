/**
 * `/plateau` 世界屋脊 · 青藏高原（八年级下册 8b-12 · 青藏地区）。
 *
 * 2D 书页：
 * - 步骤 0「世界屋脊」：4000 m 以上高原、大江之源、青藏铁路与“以桥代路”，`railProgress` 驱动列车；
 * - 步骤 1「拉萨河谷的一天」：`hourOfDay` 驱动 24 小时气温曲线、太阳高度与藏袍穿脱；
 * - 步骤 2「高寒牧区与光伏羊」：`solarTilt` 驱动光伏板倾角与发电量，牦牛 / 藏绵羊；
 * - 步骤 3「青稞种在哪里」：`fieldElevation` 在河谷与高海拔草地间拖拽，对比积温 / 冻害 / 成活率。
 *
 * 3D 联动（src/scenes3d/8b/plateau.ts）：
 * `sceneMode`（plateauMap / lhasaDay / villageSolar）、`hourOfDay`（默认 12）、
 * `fieldElevation`（3000–4600，默认 3600）、`railProgress`（0–1）、`solarTilt`（默认 28°）。
 */
import { useCallback, useMemo, useRef } from 'react';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider } from '@/components/lab/ConsolePanel';
import { pageBySlug } from '@/data/catalog';
import type { LabEngineState } from '../shared/useLabEngine';
import {
  BARLEY_FACTS,
  BARLEY_RANGE,
  LHASA,
  LHASA_HOURLY_TEMP,
  PASTORAL_ANIMALS,
  PLATEAU_BOUNDS,
  PLATEAU_CLIMATE_FACTS,
  PLATEAU_PEAKS,
  PLATEAU_RANGES,
  PLATEAU_SOURCES,
  QINGHAI_TIBET_RAIL,
  RAIL_FACTS,
  RAIL_STATIONS,
  SOLAR_FACTS,
  SOLAR_FARM,
  barleyModel,
  lhasaSunAlt,
  lhasaTempAt,
  plateauElevM,
  robeState,
  solarPowerAt,
  type PlateauMode,
} from '@/data/geo/chinaRegionsWestChina';
import {
  C8LabShell,
  C8Panel,
  C8Stage,
  ChinaOutline,
  ChinaRaster,
  DiagramSvg,
  ELEV_LEGEND,
  INK,
  MiniBars,
  NotesBody,
  NotesHead,
  RED,
  SOFT,
  StageHud,
  RegionFrame,
  clamp,
  createRegionProj,
  elevColor,
  isInChina,
  pickToLonLat,
  pointOnPath,
  pointsToPath,
  useC8Lab,
  type StageProj,
} from './_china8bSharedC';

const page = pageBySlug.get('plateau')!;

const STEPS = ['世界屋脊', '拉萨河谷的一天', '高寒牧区与光伏羊', '青稞种在哪里'] as const;

const VIEWS: readonly TheaterViewOption[] = [
  ['plateauMap', '世界屋脊地形', '地形'],
  ['lhasaDay', '拉萨河谷的一天', '河谷'],
  ['villageSolar', '光伏羊村落', '村落'],
];

interface PlateauExtra extends Record<string, unknown> {
  sceneMode: PlateauMode;
  hourOfDay: number;
  fieldElevation: number;
  railProgress: number;
  solarTilt: number;
}

const INITIAL_EXTRA: PlateauExtra = {
  sceneMode: 'plateauMap',
  hourOfDay: 12,
  fieldElevation: BARLEY_RANGE.def,
  railProgress: 0,
  solarTilt: SOLAR_FARM.defTilt,
};

const STEP_DEFAULTS: Record<number, Partial<PlateauExtra> & { view?: string }> = {
  0: { sceneMode: 'plateauMap', view: 'plateauMap', railProgress: 0 },
  1: { sceneMode: 'lhasaDay', view: 'lhasaDay', hourOfDay: 12 },
  2: { sceneMode: 'villageSolar', view: 'villageSolar', solarTilt: SOLAR_FARM.defTilt, fieldElevation: BARLEY_RANGE.def },
  3: { sceneMode: 'villageSolar', view: 'villageSolar', fieldElevation: BARLEY_RANGE.def },
};

const STEP_LEADS = [
  '青藏高原平均海拔 4000 米以上，被称为“世界屋脊”；长江、黄河、澜沧江都发源于这里。',
  '拉萨河谷“一年无四季，一日见四季”：白天太阳辐射强、气温升得快，夜里气温骤降。',
  '高寒牧区放养牦牛、藏绵羊；高原上阳光充足，光伏电站下还能放羊——“光伏羊”。',
  '把青稞田从河谷搬到高处的草地上：海拔越高，气温越低、积温越少、冻害越重。',
];

const LEGENDS: Record<number, ReadonlyArray<LegendItem>> = {
  0: [
    ['山脉', '#7f6f8f', 'line'],
    ['大江之源', '#3a8fd8', 'dot'],
    ['青藏铁路（3D 联动）', '#b23a38', 'line'],
  ],
  1: [
    ['气温曲线', '#c9771a', 'line'],
    ['太阳高度', '#e5b45a', 'dot'],
    ['藏袍', '#8a4f6e', 'fill'],
  ],
  2: [
    ['光伏板', '#2a3a5a', 'fill'],
    ['羊群', '#f0ece0', 'dot'],
    ['碉房', '#8a6a50', 'fill'],
  ],
  3: [
    ['青稞田', '#6f9a50', 'fill'],
    ['冻害', '#b23a38', 'fill'],
    ['海拔', '#6f6150', 'line'],
  ],
};

const MAP_W = 900;
const MAP_H = 550;

function readExtra(state: LabEngineState): PlateauExtra {
  const mode = typeof state.sceneMode === 'string' ? state.sceneMode : 'plateauMap';
  const sceneMode: PlateauMode = mode === 'lhasaDay' || mode === 'villageSolar' ? mode : 'plateauMap';
  const hour = typeof state.hourOfDay === 'number' && Number.isFinite(state.hourOfDay) ? state.hourOfDay : 12;
  const elev =
    typeof state.fieldElevation === 'number' && Number.isFinite(state.fieldElevation)
      ? state.fieldElevation
      : BARLEY_RANGE.def;
  const rail = typeof state.railProgress === 'number' && Number.isFinite(state.railProgress) ? state.railProgress : 0;
  const tilt = typeof state.solarTilt === 'number' && Number.isFinite(state.solarTilt) ? state.solarTilt : SOLAR_FARM.defTilt;
  return {
    sceneMode,
    hourOfDay: clamp(hour, 0, 24),
    fieldElevation: clamp(elev, BARLEY_RANGE.min, BARLEY_RANGE.max),
    railProgress: clamp(rail, 0, 1),
    solarTilt: clamp(tilt, SOLAR_FARM.minTilt, SOLAR_FARM.maxTilt),
  };
}

const rasterColor = (lon: number, lat: number): readonly [number, number, number, number] =>
  isInChina(lon, lat) ? elevColor(plateauElevM(lon, lat)) : [233, 229, 216, 255];

/** 按字符数硬折行（书页里的说明文字不能溢出 SVG 右边框） */
function wrapText(text: string, maxChars: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const ch of text) {
    line += ch;
    if (line.length >= maxChars) {
      lines.push(line);
      line = '';
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** 点到折线的最近进度（与 `pointOnPath` 同一套按段长线性参数化） */
function progressNear(path: ReadonlyArray<readonly [number, number]>, lon: number, lat: number): number {
  if (path.length < 2) return 0;
  const lens: number[] = [];
  let total = 0;
  for (let i = 0; i < path.length - 1; i += 1) {
    const len = Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]);
    lens.push(len);
    total += len;
  }
  if (total <= 0) return 0;
  let best = 0;
  let bestDist = Number.POSITIVE_INFINITY;
  let acc = 0;
  for (let i = 0; i < path.length - 1; i += 1) {
    const [x0, y0] = path[i];
    const dx = path[i + 1][0] - x0;
    const dy = path[i + 1][1] - y0;
    const len2 = dx * dx + dy * dy;
    const k = len2 > 0 ? clamp(((lon - x0) * dx + (lat - y0) * dy) / len2, 0, 1) : 0;
    const dist = Math.hypot(x0 + dx * k - lon, y0 + dy * k - lat);
    if (dist < bestDist) {
      bestDist = dist;
      best = (acc + lens[i] * k) / total;
    }
    acc += lens[i];
  }
  return clamp(best, 0, 1);
}

// ───────────────────────── 世界屋脊地形图 ─────────────────────────
/** 标注是否落在图框内（留出右侧文字宽度）；贴边或出框的山峰（如喀喇昆仑的乔戈里峰，x≈8）不画 */
function inFrame(at: readonly [number, number] | null, rightPad = 96): at is readonly [number, number] {
  return !!at && at[0] >= 14 && at[0] <= MAP_W - rightPad && at[1] >= 10 && at[1] <= MAP_H - 10;
}

function PlateauLayers({ proj, extra }: { proj: StageProj; extra: PlateauExtra }) {
  const ranges = useMemo(
    () => plateauRanges(proj),
    [proj],
  );
  const rail = useMemo(() => pointsToPath(proj, QINGHAI_TIBET_RAIL), [proj]);
  const sources = useMemo(
    () => PLATEAU_SOURCES.map((item) => ({ item, at: proj.project(item.lon, item.lat) })),
    [proj],
  );
  const peaks = useMemo(() => PLATEAU_PEAKS.map((item) => ({ item, at: proj.project(item.lon, item.lat) })), [proj]);
  const stations = useMemo(() => RAIL_STATIONS.map((item) => ({ item, at: proj.project(item.lon, item.lat) })), [proj]);
  const train = useMemo(() => {
    const [lon, lat] = pointOnPath(QINGHAI_TIBET_RAIL, extra.railProgress);
    return proj.project(lon, lat);
  }, [extra.railProgress, proj]);

  return (
    <g>
      <defs>
        <clipPath id="cc-plateau-clip">
          <rect x={0} y={0} width={MAP_W} height={MAP_H} />
        </clipPath>
      </defs>
      <g clipPath="url(#cc-plateau-clip)">
        {ranges.map(({ range, d }) => (
          <path
            key={range.id}
            d={d}
            fill="none"
            stroke={range.color}
            strokeWidth={5}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={0.68}
          />
        ))}
        {sources.map(({ item, at }) => {
          if (!at) return null;
          const to = proj.project(item.lon + 2.4, item.lat - 1.6);
          if (!to) return null;
          return (
            <path
              key={item.name}
              className="cc-flow"
              d={`M${at[0].toFixed(1)},${at[1].toFixed(1)} L${to[0].toFixed(1)},${to[1].toFixed(1)}`}
              fill="none"
              stroke="#3a8fd8"
              strokeWidth={2.2}
            />
          );
        })}
        {/* 青藏铁路（西宁—格尔木—拉萨）：列车与 3D 场景跑同一条线 */}
        <path d={rail} fill="none" stroke={RED} strokeWidth={3} strokeLinecap="round" />
        {/* 国界必须放在 clipPath 内：区域投影下整条国界会向右上溢出到 x≈3483 */}
        <ChinaOutline proj={proj} />
        {train ? (
          <g>
            <circle cx={train[0]} cy={train[1]} r={7} fill="#d4382a" stroke="#fffdf6" strokeWidth={1.4} />
            <text x={train[0] + 10} y={train[1] - 8} fontSize={11} fill={RED} className="cc-label">
              列车 {Math.round(extra.railProgress * 100)}%
            </text>
          </g>
        ) : null}
      </g>
      {ranges.map(({ range, at }) =>
        at ? (
          <text key={`${range.id}-label`} x={at[0]} y={at[1]} fontSize={12} fill={INK} textAnchor="middle" className="cc-label">
            {range.name}
          </text>
        ) : null,
      )}
      {peaks.map(({ item, at }) =>
        inFrame(at) ? (
          <g key={item.name}>
            <path d={`M${at[0]},${at[1] - 9} l7,11 l-14,0 Z`} fill="#f4f8fc" stroke="#5f86a0" strokeWidth={1} />
            <text x={at[0] + 9} y={at[1] + 3} fontSize={10.5} fill={INK} className="cc-label">
              {item.name} {item.height} m
            </text>
          </g>
        ) : null,
      )}
      {sources.map(({ item, at }) =>
        at ? (
          <g key={`src-${item.name}`}>
            <circle cx={at[0]} cy={at[1]} r={4} fill="#3a8fd8" stroke="#fffdf6" strokeWidth={1} />
            <text x={at[0] + 7} y={at[1] - 4} fontSize={10.5} fill="#2b67a3" className="cc-label">
              {item.name}
            </text>
          </g>
        ) : null,
      )}
      {stations.map(({ item, at }) =>
        inFrame(at, 60) ? (
          <g key={item.name}>
            <rect x={at[0] - 4} y={at[1] - 4} width={8} height={8} fill="#fffdf6" stroke={RED} strokeWidth={1.4} />
            <text x={at[0] + 7} y={at[1] + 4} fontSize={10.5} fill={INK} className="cc-label">
              {item.name}
            </text>
          </g>
        ) : null,
      )}
      <text x={16} y={26} fontSize={13} fill={INK} className="cc-label cc-plain">
        世界屋脊 · 4000 m 以上
      </text>
      <text x={16} y={44} fontSize={10.5} fill={SOFT} className="cc-label cc-plain">
        红线：青藏铁路（西宁—格尔木—拉萨），列车与 3D 场景跑同一条线
      </text>
    </g>
  );
}

function plateauRanges(proj: StageProj) {
  return PLATEAU_RANGES.map((range) => ({
    range,
    d: pointsToPath(proj, range.path),
    at: proj.project(range.labelAt[0], range.labelAt[1]),
  }));
}

// ───────────────────────── 拉萨河谷的一天 ─────────────────────────
function LhasaDayDiagram({ hour }: { hour: number }) {
  const x0 = 56;
  const x1 = 600;
  const yTop = 60;
  const yBase = 250;
  const tMin = -6;
  const tMax = 16;
  const xOf = (h: number) => x0 + (h / 24) * (x1 - x0);
  const yOf = (t: number) => yBase - ((t - tMin) / (tMax - tMin)) * (yBase - yTop);
  const curve =
    `M${xOf(0).toFixed(1)},${yOf(LHASA_HOURLY_TEMP[0]).toFixed(1)} ` +
    LHASA_HOURLY_TEMP.map((t, i) => `L${xOf(i + 1).toFixed(1)},${yOf(LHASA_HOURLY_TEMP[(i + 1) % 24]).toFixed(1)}`).join(' ');
  const temp = lhasaTempAt(hour);
  const robe = robeState(temp);
  const alt = lhasaSunAlt(hour);
  const maxT = Math.max(...LHASA_HOURLY_TEMP);
  const minT = Math.min(...LHASA_HOURLY_TEMP);
  const sunX = 700 + Math.cos(((hour - 6) / 12) * Math.PI) * 110;
  const sunY = 210 - Math.max(0, Math.sin(((hour - 6) / 12) * Math.PI)) * 130;

  return (
    <DiagramSvg viewBox="0 0 900 330" label="拉萨河谷 24 小时气温与藏袍穿脱">
      <rect x={0} y={0} width={900} height={330} fill="#fbf7ec" />
      {[0, 6, 12, 18, 24].map((h) => (
        <g key={h}>
          <line x1={xOf(h)} x2={xOf(h)} y1={yTop} y2={yBase} stroke="#cdbfa8" strokeWidth={0.8} />
          <text x={xOf(h)} y={yBase + 16} fontSize={10} fill={SOFT} textAnchor="middle">
            {h} 时
          </text>
        </g>
      ))}
      {[-4, 0, 4, 8, 12, 16].map((t) => (
        <g key={t}>
          <line x1={x0} x2={x1} y1={yOf(t)} y2={yOf(t)} stroke="#cdbfa8" strokeWidth={0.8} strokeDasharray="3 3" />
          <text x={x0 - 8} y={yOf(t) + 4} fontSize={10} fill={SOFT} textAnchor="end">
            {t}℃
          </text>
        </g>
      ))}
      <path d={curve} fill="none" stroke="#c9771a" strokeWidth={3} strokeLinecap="round" />
      <line x1={xOf(hour)} x2={xOf(hour)} y1={yTop} y2={yBase} stroke={RED} strokeWidth={1.6} strokeDasharray="5 4" />
      <circle cx={xOf(hour)} cy={yOf(temp)} r={5.5} fill={RED} stroke="#fffdf6" strokeWidth={1.4} />
      <text x={xOf(hour) + 8} y={yOf(temp) - 8} fontSize={12} fill={RED} className="cc-label">
        {hour.toFixed(0)} 时 {temp.toFixed(1)}℃
      </text>
      <text x={x0} y={30} fontSize={13} fill={INK}>
        拉萨（海拔 {LHASA.elev} m）· 24 小时气温
      </text>
      <text x={x0} y={290} fontSize={11} fill={SOFT}>
        日较差约 {(maxT - minT).toFixed(1)}℃ —— “一日见四季”
      </text>
      <path d="M590,210 A110,130 0 0 1 810,210" fill="none" stroke="#e5b45a" strokeWidth={1.6} strokeDasharray="4 4" />
      <line x1={590} x2={810} y1={210} y2={210} stroke="#cdbfa8" strokeWidth={1.4} />
      <circle cx={sunX} cy={sunY} r={13} fill={alt > 0 ? '#ffd45a' : '#b8b0a0'} stroke="#fffdf6" strokeWidth={1.5} />
      <text x={700} y={232} fontSize={11} fill={SOFT} textAnchor="middle">
        太阳高度 {alt.toFixed(0)}°
      </text>
      <g transform="translate(650,250)">
        <rect x={0} y={0} width={24} height={44} rx={6} fill={robe.key === 'shirt' ? '#d8c8a0' : '#8a4f6e'} />
        <circle cx={12} cy={-9} r={9} fill="#e8c9a0" stroke="#6f6150" strokeWidth={1} />
        {robe.key !== 'shirt' ? <rect x={-4} y={6} width={32} height={20} rx={5} fill="#6a3a56" /> : null}
        {robe.key === 'tight' ? <path d="M-4,6 h32 v26 h-32 Z" fill="#4a2a3e" opacity={0.85} /> : null}
        <text x={50} y={14} fontSize={13} fill={INK}>
          {robe.name}
        </text>
        {wrapText(robe.text, 17).map((line, index) => (
          <text key={index} x={50} y={32 + index * 14} fontSize={10.5} fill={SOFT}>
            {line}
          </text>
        ))}
      </g>
    </DiagramSvg>
  );
}

// ───────────────────────── 光伏羊村落 / 青稞田 ─────────────────────────
function VillageSolarDiagram({ extra, focusField }: { extra: PlateauExtra; focusField: boolean }) {
  const model = barleyModel(extra.fieldElevation);
  const power = solarPowerAt(extra.solarTilt);
  const tilt = extra.solarTilt;
  const fieldColor =
    model.frostPct > 60 ? '#a8a08a' : model.frostPct > 20 ? '#b0a060' : '#6f9a50';
  return (
    <DiagramSvg viewBox="0 0 900 330" label="光伏羊与青稞田">
      <rect x={0} y={0} width={900} height={330} fill="#eef4f8" />
      <path d="M0,250 L900,250 L900,330 L0,330 Z" fill="#8a9a6a" />
      <path d="M0,250 L240,196 L420,236 L640,186 L900,238 L900,250 Z" fill="#c6d0dc" opacity={0.7} />
      <circle cx={800} cy={62} r={22} fill="#ffd45a" stroke="#fffdf6" strokeWidth={2} />
      {[0, 1, 2].map((row) =>
        [0, 1, 2, 3, 4].map((col) => (
          <g key={`${row}-${col}`} transform={`translate(${110 + col * 62},${190 + row * 22}) rotate(${-tilt})`}>
            <rect x={0} y={-14} width={50} height={12} fill="#2a3a5a" stroke="#8fb0d8" strokeWidth={1} />
          </g>
        )),
      )}
      <rect x={380} y={186} width={92} height={64} fill="#8a6a50" stroke="#6f6150" strokeWidth={1.2} />
      <path d="M372,190 L426,160 L480,190 Z" fill="#6a4a38" />
      <rect x={404} y={214} width={20} height={36} fill="#4a3024" />
      <text x={426} y={270} fontSize={11} fill={INK} textAnchor="middle" className="cc-label">
        碉房
      </text>
      {Array.from({ length: 9 }, (_, i) => (
        <g key={`sheep-${i}`} transform={`translate(${540 + (i % 5) * 42},${244 + Math.floor(i / 5) * 24})`}>
          <ellipse cx={10} cy={8} rx={11} ry={7} fill="#f0ece0" stroke="#6f6150" strokeWidth={0.8} />
          <circle cx={22} cy={4} r={4} fill="#3a3028" />
        </g>
      ))}
      <rect
        x={60}
        y={262}
        width={300}
        height={40}
        fill={fieldColor}
        stroke="#6f6150"
        strokeWidth={1.2}
        opacity={focusField ? 1 : 0.85}
      />
      <text x={210} y={287} fontSize={12} fill="#fffdf6" textAnchor="middle">
        青稞田 · {extra.fieldElevation.toFixed(0)} m
      </text>
      <text x={20} y={30} fontSize={13} fill={INK}>
        光伏板倾角 {tilt.toFixed(0)}° · 相对发电量 {power}%
      </text>
      <text x={20} y={50} fontSize={11} fill={SOFT}>
        当地纬度约 {SOLAR_FARM.lat}°N，倾角越接近纬度，全年发电越多。
      </text>
      <text x={20} y={318} fontSize={11} fill={model.frostPct > 20 ? RED : '#3d7a4f'}>
        海拔 {extra.fieldElevation.toFixed(0)} m：积温 {model.accumTemp}℃ · 冻害 {model.frostPct}% · 成活率{' '}
        {model.survivalPct}%
      </text>
    </DiagramSvg>
  );
}

// ───────────────────────── 页面 ─────────────────────────
export default function PlateauLab() {
  const patchRef = useRef<(partial: Partial<PlateauExtra>) => void>(() => {});

  const bridge = useMemo<Partial<LabEngine3DBridge<LabEngineState>>>(
    () => ({
      pickAt3d(xOrLon, zOrLat) {
        const ll = pickToLonLat(xOrLon, zOrLat);
        if (!ll) return;
        // 3D 场景点选会循环切换 sceneMode；这里把点击位置换算成列车在线路上的进度读数
        patchRef.current({ railProgress: progressNear(QINGHAI_TIBET_RAIL, ll.lon, ll.lat) });
      },
    }),
    [],
  );

  const rt = useC8Lab<PlateauExtra>({
    page,
    steps: STEPS,
    views: VIEWS,
    initial: INITIAL_EXTRA,
    read: readExtra,
    legend: (step) => LEGENDS[step] ?? LEGENDS[0],
    stepDefaults: STEP_DEFAULTS,
    bridge,
    onPlay: ({ step, extra, patch }) => {
      if (step === 0) patch({ railProgress: (extra.railProgress + 0.1) % 1 });
      else if (step === 1) patch({ hourOfDay: (extra.hourOfDay + 2) % 24 });
      else patch({ fieldElevation: extra.fieldElevation >= 4400 ? 3400 : extra.fieldElevation + 200 });
    },
  });
  const { state, extra, patch } = rt;
  patchRef.current = patch;

  const regionProj = useMemo(() => createRegionProj(PLATEAU_BOUNDS, MAP_W, MAP_H), []);
  const raster = useMemo(
    () => <ChinaRaster proj={regionProj} width={MAP_W} height={MAP_H} cell={3} colorAt={rasterColor} className="cc-raster" />,
    [regionProj],
  );

  const setMode = useCallback(
    (mode: PlateauMode) => {
      patch({ sceneMode: mode });
      rt.setView(mode);
    },
    [patch, rt],
  );

  const model = barleyModel(extra.fieldElevation);
  const temp = lhasaTempAt(extra.hourOfDay);
  const robe = robeState(temp);
  const power = solarPowerAt(extra.solarTilt);

  const stage = (
    <C8Stage paused={rt.paused2d}>
      {extra.sceneMode === 'plateauMap' ? (
        <RegionFrame proj={regionProj} width={MAP_W} height={MAP_H} raster={raster} label="青藏高原地图">
          <PlateauLayers proj={regionProj} extra={extra} />
        </RegionFrame>
      ) : extra.sceneMode === 'lhasaDay' ? (
        <LhasaDayDiagram hour={extra.hourOfDay} />
      ) : (
        <VillageSolarDiagram extra={extra} focusField={state.step === 3} />
      )}
      <StageHud
        items={[
          ['场景', extra.sceneMode === 'plateauMap' ? '地形' : extra.sceneMode === 'lhasaDay' ? '河谷' : '村落'],
          ['列车', `${Math.round(extra.railProgress * 100)}%`],
          ['时刻', `${extra.hourOfDay.toFixed(0)} 时 · ${temp.toFixed(1)}℃`],
          ['青稞田', `${extra.fieldElevation.toFixed(0)} m`],
        ]}
      />
      {extra.sceneMode === 'plateauMap' ? (
        <C8Panel title="青藏铁路 · 以桥代路">
          <div className="cn8-grid2">
            {RAIL_FACTS.map((item) => (
              <div key={item.title}>
                <b style={{ fontSize: 12, color: INK }}>{item.title}</b>
                <p className="cn8-note">{item.text}</p>
              </div>
            ))}
          </div>
        </C8Panel>
      ) : null}
      {extra.sceneMode === 'lhasaDay' ? (
        <C8Panel title="高原山地气候">
          <div className="cn8-kv">
            {PLATEAU_CLIMATE_FACTS.map((fact) => (
              <span key={fact.label} style={{ display: 'contents' }}>
                <b>{fact.label}</b>
                <span>
                  {fact.value} · {fact.note}
                </span>
              </span>
            ))}
          </div>
        </C8Panel>
      ) : null}
      {extra.sceneMode === 'villageSolar' ? (
        <C8Panel title="高寒牧区与光伏羊">
          <div className="cn8-grid2">
            {PASTORAL_ANIMALS.map((animal) => (
              <div key={animal.name}>
                <b style={{ fontSize: 12, color: INK }}>{animal.name}</b>
                <p className="cn8-note">{animal.note}</p>
              </div>
            ))}
            {SOLAR_FACTS.map((fact) => (
              <div key={fact.title}>
                <b style={{ fontSize: 12, color: INK }}>{fact.title}</b>
                <p className="cn8-note">{fact.text}</p>
              </div>
            ))}
          </div>
        </C8Panel>
      ) : null}
    </C8Stage>
  );

  const notes = (
    <>
      <NotesHead steps={STEPS} step={state.step} lead={STEP_LEADS[state.step] ?? STEP_LEADS[0]} />
      <NotesBody
        page={page}
        steps={STEPS}
        step={state.step}
        onStep={rt.setStep}
        thinkOpen={rt.thinkOpen}
        onToggleThink={() => rt.setThinkOpen(!rt.thinkOpen)}
        thinkExtra="海拔每升高 1000 米，气温约下降 6℃。河谷海拔低、热量足，所以青稞种在河谷而不是高原面上。"
      >
        <ControlSection title="场景" note="2D 与 3D 同步切换">
          <PresetPills
            items={VIEWS.map(([key, label]) => ({ key, label }))}
            active={extra.sceneMode}
            onSelect={(key) => setMode(key as PlateauMode)}
          />
        </ControlSection>

        {extra.sceneMode === 'plateauMap' ? (
          <ControlSection title="青藏铁路" note="拖动列车，3D 同步">
            <TickSlider
              label="列车位置"
              value={Math.round(extra.railProgress * 100)}
              min={0}
              max={100}
              step={1}
              unit="%"
              onChange={(value) => patch({ railProgress: value / 100 })}
            />
            <p className="cn8-note">3D 场景里列车沿同一条铁路线行驶（示意线路）。</p>
          </ControlSection>
        ) : null}

        {extra.sceneMode === 'lhasaDay' ? (
          <ControlSection title="拉萨河谷的一天" note="拖动时刻">
            <TickSlider
              label="时刻"
              value={extra.hourOfDay}
              min={0}
              max={24}
              step={1}
              unit="时"
              onChange={(value) => patch({ hourOfDay: value })}
            />
            <p className="cn8-note">
              {extra.hourOfDay.toFixed(0)} 时气温 {temp.toFixed(1)}℃，太阳高度 {lhasaSunAlt(extra.hourOfDay).toFixed(0)}°，
              {robe.name}。
            </p>
          </ControlSection>
        ) : null}

        {extra.sceneMode === 'villageSolar' ? (
          <ControlSection title="光伏与青稞" note="与 3D 村落沙盘同步">
            <TickSlider
              label="光伏板倾角"
              value={extra.solarTilt}
              min={SOLAR_FARM.minTilt}
              max={SOLAR_FARM.maxTilt}
              step={1}
              unit="°"
              onChange={(value) => patch({ solarTilt: value })}
            />
            <TickSlider
              label="青稞田海拔"
              value={extra.fieldElevation}
              min={BARLEY_RANGE.min}
              max={BARLEY_RANGE.max}
              step={50}
              unit="m"
              onChange={(value) => patch({ fieldElevation: value })}
            />
            <PresetPills
              items={[
                { key: '3400', label: '河谷 3400 m' },
                { key: '3600', label: '3600 m' },
                { key: '4000', label: '草地 4000 m' },
                { key: '4400', label: '4400 m' },
              ]}
              active={String(extra.fieldElevation)}
              onSelect={(key) => patch({ fieldElevation: Number(key) })}
            />
          </ControlSection>
        ) : null}

        <div className="n-readouts">
          <Readout
            label="当前场景"
            value={extra.sceneMode === 'plateauMap' ? '地形' : extra.sceneMode === 'lhasaDay' ? '河谷' : '村落'}
            tone="blue"
          />
          <Readout label="气温" value={temp.toFixed(1)} unit="℃" tone="amber" />
          <Readout label="发电量" value={power} unit="%" tone="green" />
          <Readout label="冻害" value={model.frostPct} unit="%" tone="red" />
        </div>

        {extra.sceneMode === 'villageSolar' ? (
          <C8Panel title={`青稞种在哪里 · 海拔 ${extra.fieldElevation.toFixed(0)} m`}>
            <MiniBars
              items={[
                { label: '成活率', value: model.survivalPct, color: '#3d7a4f' },
                { label: '冻害', value: model.frostPct, color: '#b23a38' },
              ]}
              max={100}
              unit="%"
            />
            <div className="cn8-kv" style={{ marginTop: 6 }}>
              <b>≥10℃ 积温</b>
              <span>{model.accumTemp} ℃</span>
              <b>亩产（示意）</b>
              <span>{model.yieldKg} kg</span>
            </div>
            {BARLEY_FACTS.map((fact) => (
              <p key={fact.title} className="cn8-note">
                <b style={{ color: INK }}>{fact.title}</b>：{fact.text}
              </p>
            ))}
          </C8Panel>
        ) : null}

        <C8Panel title="海拔设色图例">
          <div className="cn8-tools">
            {ELEV_LEGEND.map(([label, color]) => (
              <span key={label} className="cn8-chip">
                <i
                  style={{
                    display: 'inline-block',
                    width: 12,
                    height: 10,
                    borderRadius: 2,
                    background: color,
                    border: '1px solid rgba(47,38,30,.25)',
                  }}
                />
                {label}
              </span>
            ))}
          </div>
        </C8Panel>
      </NotesBody>
    </>
  );

  return (
    <C8LabShell
      rt={rt}
      stage={stage}
      notes={notes}
      legend={LEGENDS[state.step] ?? LEGENDS[0]}
      zoomTitle="青藏高原 · 世界屋脊"
    />
  );
}
