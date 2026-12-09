/**
 * 8a-13 `/ricewheat` 农业 · 南稻北麦（2D/D3 中国农业地图 + 拖拽作物 + 智能温室 + 3D 剧场联动）
 *
 * 4 个知识点步骤：
 *  1. 400mm 等降水量线的东西差异 + 秦岭—淮河南北水田/旱地 + 四带熟制 12 月农事历；
 *  2. 把作物拖到合适的产区（水稻/小麦/玉米/棉花/油菜/甘蔗/甜菜）；
 *  3. 各省粮食产量占比、地理标志与高标准农田；
 *  4. 科技农业（杂交水稻、灌溉机械化）与走进智能温室环境调控。
 *
 * 3D 联动字段（与 src/scenes3d/8a/ricewheat.ts 完全一致）：
 *  sceneMode / month / cropLayer / greenhouseTemp / greenhouseLight；机位 chinaAgri / 分界 / greenhouseInside。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider } from '@/components/lab/ConsolePanel';
import { InteractiveQuiz } from '@/components/lab/InteractiveQuiz';
import { pageBySlug } from '@/data/catalog';
import { visitPage } from '@/utils/storage';
import { useLabEngine, type LabEngineState } from '../shared/useLabEngine';
import {
  BarList,
  ChinaLabFrame,
  ChinaStage,
  KeyValue,
  MapLabel,
  MapLine,
  NoteBox,
  useChinaProjection,
} from './_chinaSharedC';
import {
  AGRI_CALENDAR,
  AGRI_FACTS,
  CROPS,
  CROP_ZONES,
  GEO_MARKS,
  GRAIN_PROVINCES,
  GREENHOUSE,
  LINE_400MM,
  MONTH_LABELS,
  QINLING_HUAIHE,
  greenhouseGrowth,
  type CropZone,
} from '@/data/geo/chinaEconomy';

const page = pageBySlug.get('ricewheat')!;

const STEPS = ['东西与南北', '作物拖到产区', '粮食产区', '科技与温室'] as const;
const VIEWS: TheaterViewOption[] = [
  ['chinaAgri', '全国农业', '全国'],
  ['divide', '秦岭—淮河', '分界'],
  ['greenhouseInside', '走进温室', '温室'],
];
const VIEW_KEYS = VIEWS.map(([key]) => key);

type CropLayer = 'all' | 'rice' | 'wheat' | 'pasture' | 'oasis' | 'ricewheat';

interface RiceWheatExtra {
  sceneMode: 'chinaAgri' | 'greenhouse';
  month: number;
  cropLayer: CropLayer;
  greenhouseTemp: number;
  greenhouseLight: number;
  greenhouseCo2: number;
  placed: Record<string, string>;
  provKey: string;
  selCrop: string;
}

const INITIAL_EXTRA: RiceWheatExtra = {
  sceneMode: 'chinaAgri',
  month: 6,
  cropLayer: 'all',
  greenhouseTemp: GREENHOUSE.tempDefault,
  greenhouseLight: GREENHOUSE.lightDefault,
  greenhouseCo2: GREENHOUSE.co2Default,
  placed: {},
  provKey: 'hlj',
  selCrop: '',
};

const STEP_DEFAULTS: Record<number, Partial<RiceWheatExtra> & { view?: string }> = {
  0: { sceneMode: 'chinaAgri', cropLayer: 'all', month: 6, view: 'chinaAgri' },
  1: { sceneMode: 'chinaAgri', cropLayer: 'all', view: 'divide' },
  2: { sceneMode: 'chinaAgri', cropLayer: 'all', view: 'chinaAgri' },
  3: { sceneMode: 'greenhouse', view: 'greenhouseInside' },
};

const LEGENDS: Record<number, ReadonlyArray<LegendItem>> = {
  0: [
    ['秦岭—淮河', '#e07030', 'line'],
    ['400mm 等降水量线', '#4aa0c8', 'dash'],
    ['水田 / 旱地', '#3f7a48', 'fill'],
  ],
  1: [
    ['种对了', '#3d7a4f', 'dot'],
    ['再想想', '#b23a38', 'dot'],
    ['产区', '#c9b24a', 'fill'],
  ],
  2: [
    ['粮食主产区', '#c9b24a', 'fill'],
    ['高标准农田', '#3d7a4f', 'line'],
  ],
  3: [
    ['补光灯', '#ff6ad5', 'dot'],
    ['雾化滴灌', '#4ac8ff', 'dash'],
    ['传感器', '#4ac8ff', 'dot'],
  ],
};

const LEAD: readonly string[] = [
  '400 毫米年等降水量线把我国分成东西两部分：东南种植业为主，西北畜牧业为主；秦岭—淮河又把东部分成南北方。',
  '不同作物需要不同的水热条件：把作物拖到合适的产区，看看哪里种稻、哪里种麦。',
  '我国粮食产量主要集中在东北、黄淮海、长江中下游等地区，高标准农田让“藏粮于地”落到实处。',
  '杂交水稻、灌溉机械化、智能温室，用科技提高农业产量和质量。',
];

function wheatColor(month: number): string {
  if (month >= 3 && month <= 5) return '#7f9a4a';
  if (month >= 6 && month <= 7) return '#c9b24a';
  if (month >= 8 && month <= 10) return '#a8883a';
  return '#8a9a6e';
}

function riceColor(month: number): string {
  if (month >= 4 && month <= 6) return '#5f9a58';
  if (month >= 7 && month <= 9) return '#3f7a48';
  if (month === 10) return '#8aaa4a';
  return '#6a8a78';
}

function zoneColor(zone: CropZone, month: number): string {
  if (zone.kind === 'rice') return riceColor(month);
  if (zone.kind === 'wheat') return wheatColor(month);
  if (zone.kind === 'pasture') return month >= 5 && month <= 9 ? '#6f9a4a' : '#8a9a6e';
  return '#5aaa6a';
}

function zoneVisible(zone: CropZone, layer: CropLayer): boolean {
  if (layer === 'all') return true;
  if (layer === 'ricewheat') return zone.kind === 'rice' || zone.kind === 'wheat';
  return zone.kind === layer;
}

function readExtra(state: LabEngineState): RiceWheatExtra {
  const mode = state.sceneMode;
  const layer = state.cropLayer;
  const placed = state.placed;
  return {
    sceneMode: mode === 'greenhouse' || mode === 'greenhouseInside' ? 'greenhouse' : 'chinaAgri',
    month: typeof state.month === 'number' ? Math.max(1, Math.min(12, Math.round(state.month))) : 6,
    cropLayer:
      layer === 'rice' || layer === 'wheat' || layer === 'pasture' || layer === 'oasis' || layer === 'ricewheat'
        ? layer
        : 'all',
    greenhouseTemp:
      typeof state.greenhouseTemp === 'number'
        ? Math.max(GREENHOUSE.tempRange[0], Math.min(GREENHOUSE.tempRange[1], state.greenhouseTemp))
        : GREENHOUSE.tempDefault,
    greenhouseLight:
      typeof state.greenhouseLight === 'number' ? Math.max(0, Math.min(1, state.greenhouseLight)) : GREENHOUSE.lightDefault,
    greenhouseCo2:
      typeof state.greenhouseCo2 === 'number'
        ? Math.max(GREENHOUSE.co2Range[0], Math.min(GREENHOUSE.co2Range[1], state.greenhouseCo2))
        : GREENHOUSE.co2Default,
    placed: placed && typeof placed === 'object' ? (placed as Record<string, string>) : {},
    provKey: typeof state.provKey === 'string' ? state.provKey : 'hlj',
    selCrop: typeof state.selCrop === 'string' ? state.selCrop : '',
  };
}

/** 智能温室 2D 剖面示意 */
function GreenhouseSketch({
  temp,
  light,
  co2,
  growth,
  paused,
}: {
  temp: number;
  light: number;
  co2: number;
  growth: number;
  paused: boolean;
}) {
  const w = 620;
  const h = 400;
  const plantH = 30 + growth * 60;
  return (
    <div className={`cn8c-stage${paused ? ' is-paused' : ''}`}>
      <svg className="cn8c-svg" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="智能温室剖面示意">
        <rect x="0" y="0" width={w} height={h} fill="#eef4ea" />
        <rect x="0" y={h - 60} width={w} height="60" fill="#d8d2c4" />
        {/* 玻璃穹顶 */}
        <path d="M60,340 L60,180 Q310,20 560,180 L560,340 Z" fill="#cfe8f4" opacity="0.45" stroke="#8aa0b0" strokeWidth="2" />
        {[120, 180, 240, 300, 360, 420, 480].map((x) => (
          <line key={x} x1={x} y1="340" x2={x} y2={x < 310 ? 150 - (310 - x) * 0.12 : 150 - (x - 310) * 0.12} stroke="#8aa0b0" strokeWidth="1" opacity="0.7" />
        ))}
        {/* 补光灯 */}
        {[170, 310, 450].map((x) => (
          <g key={x}>
            <rect x={x - 34} y="128" width="68" height="10" rx="4" fill="#222" />
            <rect x={x - 30} y="138" width="60" height="5" rx="2" fill="#ff6ad5" opacity={0.25 + light * 0.75} />
            <path
              d={`M${x - 30},143 L${x - 60},330 L${x + 60},330 L${x + 30},143 Z`}
              fill="#ff6ad5"
              opacity={0.05 + light * 0.16}
            />
          </g>
        ))}
        {/* 栽培架与作物 */}
        {[130, 250, 370, 490].map((x, index) => (
          <g key={x}>
            <rect x={x - 44} y="300" width="88" height="8" rx="3" fill="#9aa8b4" />
            <rect x={x - 40} y="308" width="8" height="32" fill="#8a96a2" />
            <rect x={x + 32} y="308" width="8" height="32" fill="#8a96a2" />
            {[-26, 0, 26].map((dx) => (
              <g key={dx}>
                <line x1={x + dx} y1="300" x2={x + dx} y2={300 - plantH} stroke="#3f7a48" strokeWidth="3" strokeLinecap="round" />
                <circle cx={x + dx} cy={300 - plantH} r={4 + growth * 5} fill="#4c9a4a" />
                <circle cx={x + dx - 6} cy={300 - plantH * 0.6} r={3 + growth * 3} fill="#5aaa5a" />
                <circle cx={x + dx + 6} cy={300 - plantH * 0.45} r={3 + growth * 3} fill="#5aaa5a" />
              </g>
            ))}
            <text x={x} y="352" textAnchor="middle" fontSize="9.5" fill="#6f6150" fontFamily='"Noto Serif SC", serif'>
              {index % 2 === 0 ? '番茄' : '黄瓜'} · {Math.round(growth * 100)}%
            </text>
          </g>
        ))}
        {/* 雾化滴灌 */}
        {Array.from({ length: 16 }, (_, index) => (
          <circle
            key={index}
            cx={110 + (index % 8) * 56}
            cy={190 + Math.floor(index / 8) * 40 + ((index * 37) % 24)}
            r="2.6"
            fill="#4ac8ff"
            opacity={0.3 + Math.min(0.6, Math.abs(temp - 24) / 30)}
            className="cn8c-pulse"
          />
        ))}
        {/* 传感器 */}
        <rect x="530" y="250" width="14" height="60" rx="3" fill="#e8eef4" stroke="#4ac8ff" strokeWidth="1.4" />
        <circle cx="537" cy="244" r="6" fill="#4ac8ff" className="cn8c-pulse" />
        <text x="537" y="330" textAnchor="middle" fontSize="9.5" fill="#2b67a3" fontFamily='"Noto Serif SC", serif'>
          温湿光 / CO₂ 传感器
        </text>
        {/* 读数 */}
        <g>
          <rect x="18" y="18" width="190" height="78" rx="8" fill="#fffdf6" stroke="#8a7c68" opacity="0.94" />
          <text x="30" y="40" fontSize="12" fill="#2f261e" fontFamily='"Noto Serif SC", serif'>
            温度 {temp.toFixed(0)}℃ · 光照 {(light * 100).toFixed(0)}%
          </text>
          <text x="30" y="58" fontSize="12" fill="#2f261e" fontFamily='"Noto Serif SC", serif'>
            CO₂ {co2.toFixed(0)} ppm
          </text>
          <text x="30" y="78" fontSize="12" fill="#3d7a4f" fontFamily='"Noto Serif SC", serif'>
            长势指数 {Math.round(growth * 100)}%
          </text>
        </g>
      </svg>
    </div>
  );
}

export default function RiceWheatLab() {
  const [paused2d, setPaused2d] = useState(false);
  const onPause2d = useCallback((paused: boolean) => setPaused2d(paused), []);
  const engineApi = useLabEngine({
    page,
    steps: STEPS,
    views: VIEW_KEYS,
    onPause2d,
    initialExtra: INITIAL_EXTRA as unknown as Record<string, unknown>,
  });
  const { state, engine } = engineApi;
  const extra = useMemo(() => readExtra(state), [state]);
  const proj = useChinaProjection();
  const wrapRef = useRef<HTMLDivElement>(null);

  const [zoomOpen, setZoomOpen] = useState(false);
  const [thinkOpen, setThinkOpen] = useState(false);
  const [drag, setDrag] = useState<{ key: string; x: number; y: number } | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const patchRef = useRef(engineApi.patchExtra);
  patchRef.current = engineApi.patchExtra;
  const patch = useCallback((partial: Partial<RiceWheatExtra>) => {
    patchRef.current(partial as Record<string, unknown>);
  }, []);

  useEffect(() => {
    document.title = `${page.lab} · 粒子先生的地理小册`;
    visitPage(page);
    if (new URLSearchParams(window.location.search).get('theater') === '1') engineApi.openTheater();
    return () => {
      document.title = '粒子先生的地理小册';
    };
  }, [page]);

  useEffect(() => {
    const defaults = STEP_DEFAULTS[state.step];
    if (!defaults) return;
    const { view, ...rest } = defaults;
    patchRef.current(rest as Record<string, unknown>);
    if (view && engineApi.engine.state.view !== view) engineApi.setView(view);
    setFeedback(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.step, state.resetSeq]);

  const stepRef = useRef(state.step);
  stepRef.current = state.step;
  useEffect(() => {
    const onPlay = () => {
      if (stepRef.current === 0) patch({ month: (extra.month % 12) + 1 });
      else engine.togglePlay?.();
    };
    window.addEventListener('lab-play', onPlay);
    return () => window.removeEventListener('lab-play', onPlay);
  }, [engine, extra.month, patch]);

  const reset = useCallback(() => {
    engine.reset();
    setZoomOpen(false);
    setThinkOpen(false);
    setFeedback(null);
    setDrag(null);
  }, [engine]);

  /** 放置作物到产区 */
  const placeCrop = useCallback(
    (cropKey: string, zoneKey: string) => {
      const crop = CROPS.find((c) => c.key === cropKey);
      const zone = CROP_ZONES.find((z) => z.key === zoneKey);
      if (!crop || !zone) return;
      const ok = crop.zones.includes(zoneKey);
      patch({
        placed: { ...extra.placed, [cropKey]: zoneKey },
        cropLayer:
          cropKey === 'rice' || cropKey === 'wheat'
            ? 'ricewheat'
            : extra.cropLayer,
      });
      setFeedback(
        ok
          ? { ok: true, text: `${crop.name}种在${zone.name}：合适！${crop.tip}` }
          : { ok: false, text: `${crop.name}不适合${zone.name}。${crop.tip}` },
      );
    },
    [extra.placed, patch],
  );

  /** 拖拽：窗口级 pointermove / pointerup */
  const dragRef = useRef(drag);
  dragRef.current = drag;
  useEffect(() => {
    if (!drag) return undefined;
    const toSvg = (clientX: number, clientY: number): { x: number; y: number } | null => {
      const svg = wrapRef.current?.querySelector('svg');
      if (!svg) return null;
      const rect = svg.getBoundingClientRect();
      return {
        x: ((clientX - rect.left) * proj.width) / Math.max(1, rect.width),
        y: ((clientY - rect.top) * proj.height) / Math.max(1, rect.height),
      };
    };
    const onMove = (event: PointerEvent) => {
      const p = toSvg(event.clientX, event.clientY);
      if (!p) return;
      setDrag((current) => (current ? { ...current, x: p.x, y: p.y } : null));
    };
    const onUp = (event: PointerEvent) => {
      const current = dragRef.current;
      const p = toSvg(event.clientX, event.clientY);
      setDrag(null);
      if (!current || !p) return;
      let hit: CropZone | null = null;
      let best = 30;
      for (const zone of CROP_ZONES) {
        const [zx, zy] = proj.xy(zone.lon, zone.lat);
        const d = Math.hypot(zx - p.x, zy - p.y);
        if (d < best) {
          best = d;
          hit = zone;
        }
      }
      if (hit) placeCrop(current.key, hit.key);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [drag, placeCrop, proj]);

  const handlePick = useCallback(
    (lon: number, lat: number) => {
      let hit: CropZone | null = null;
      let best = 3.2;
      for (const zone of CROP_ZONES) {
        const d = Math.hypot(zone.lon - lon, zone.lat - lat);
        if (d < best) {
          best = d;
          hit = zone;
        }
      }
      if (!hit) return;
      if (extra.selCrop) {
        placeCrop(extra.selCrop, hit.key);
        return;
      }
      engine.patchState?.({ cropLayer: hit.kind });
    },
    [engine, extra.selCrop, placeCrop],
  );

  const bridge = useMemo<LabEngine3DBridge<LabEngineState>>(
    () => ({
      ...engineApi.engine,
      get state() {
        return engineApi.engine.state;
      },
      pickAt3d(lon, lat) {
        handlePick(lon, lat);
      },
    }),
    [engineApi.engine, handlePick],
  );

  const displayState = useMemo(() => ({ ...state, legend: LEGENDS[state.step] ?? LEGENDS[0] }), [state]);

  const growth = greenhouseGrowth(extra.greenhouseTemp, extra.greenhouseLight, extra.greenhouseCo2);
  const province = GRAIN_PROVINCES.find((p) => p.key === extra.provKey) ?? GRAIN_PROVINCES[0];
  const placedCount = CROPS.filter((crop) => extra.placed[crop.key]).length;
  const correctCount = CROPS.filter((crop) => {
    const zoneKey = extra.placed[crop.key];
    return zoneKey && crop.zones.includes(zoneKey);
  }).length;

  const stage = (
    <div ref={wrapRef}>
      {state.step === 3 ? (
        <GreenhouseSketch
          temp={extra.greenhouseTemp}
          light={extra.greenhouseLight}
          co2={extra.greenhouseCo2}
          growth={growth}
          paused={paused2d}
        />
      ) : (
        <ChinaStage proj={proj} paused={paused2d} onPick={handlePick}>
          {/* 400mm 等降水量线与秦岭—淮河 */}
          <MapLine proj={proj} path={LINE_400MM} color="#4aa0c8" width={2.2} dash="8 5" />
          <MapLine proj={proj} path={QINLING_HUAIHE} color="#e07030" width={3} glow />
          <MapLabel x={proj.xy(108, 36)[0]} y={proj.xy(108, 36)[1]} text="400mm 等降水量线" color="#2a7098" size={10.5} dy={-8} />
          <MapLabel x={proj.xy(112, 33.2)[0]} y={proj.xy(112, 33.2)[1]} text="秦岭—淮河" color="#c0501a" size={11} dy={14} weight={700} />

          {/* 产区色块 */}
          {CROP_ZONES.map((zone) => {
            if (!zoneVisible(zone, extra.cropLayer)) return null;
            const [x, y] = proj.xy(zone.lon, zone.lat);
            const color = zoneColor(zone, extra.month);
            const placedCrops = CROPS.filter((crop) => extra.placed[crop.key] === zone.key);
            const wrong = placedCrops.some((crop) => !crop.zones.includes(zone.key));
            return (
              <g
                key={zone.key}
                className="cn8c-zone"
                onClick={() => (extra.selCrop ? placeCrop(extra.selCrop, zone.key) : patch({ cropLayer: zone.kind }))}
              >
                <rect
                  x={x - 26}
                  y={y - 20}
                  width="52"
                  height="40"
                  rx="8"
                  fill={color}
                  opacity="0.72"
                  stroke={wrong ? '#b23a38' : '#5a6a4a'}
                  strokeWidth={wrong ? 2.2 : 1.2}
                />
                <text x={x} y={y - 3} textAnchor="middle" fontSize="10" fill="#2f261e" fontFamily='"Noto Serif SC", serif'>
                  {zone.name}
                </text>
                <text x={x} y={y + 11} textAnchor="middle" fontSize="9" fill="#4a3f34" fontFamily='"Noto Serif SC", serif'>
                  {zone.ripening}
                </text>
                {placedCrops.length ? (
                  <text x={x} y={y + 33} textAnchor="middle" fontSize="10" fill={wrong ? '#b23a38' : '#3d7a4f'} fontFamily='"Noto Serif SC", serif'>
                    {placedCrops.map((crop) => crop.name).join('、')}
                  </text>
                ) : null}
              </g>
            );
          })}

          {/* 步骤 2：作物托盘 */}
          {state.step === 1
            ? CROPS.map((crop, index) => {
                const x = proj.frame.x0 + 10 + (index % 7) * 88;
                const y = proj.frame.y1 - 46;
                const placed = extra.placed[crop.key];
                const on = extra.selCrop === crop.key;
                return (
                  <g
                    key={crop.key}
                    transform={`translate(${x}, ${y})`}
                    style={{ cursor: 'grab' }}
                    onPointerDown={(event) => {
                      event.stopPropagation();
                      patch({ selCrop: crop.key });
                      setDrag({ key: crop.key, x, y });
                    }}
                  >
                    <rect
                      x="0"
                      y="0"
                      width="78"
                      height="30"
                      rx="15"
                      fill="#fffdf6"
                      stroke={on ? '#2b67a3' : '#8a7c68'}
                      strokeWidth={on ? 2.4 : 1}
                    />
                    <circle cx="15" cy="15" r="6" fill={crop.color} stroke="#6f6150" strokeWidth="0.8" />
                    <text x="27" y="19" fontSize="11.5" fill="#2f261e" fontFamily='"Noto Serif SC", serif'>
                      {crop.name}
                    </text>
                    {placed ? <circle cx="70" cy="8" r="4" fill="#3d7a4f" /> : null}
                  </g>
                );
              })
            : null}

          {/* 拖拽中的幽灵标签 */}
          {drag ? (
            <g transform={`translate(${drag.x - 39}, ${drag.y - 15})`} pointerEvents="none">
              <rect x="0" y="0" width="78" height="30" rx="15" fill="#2b67a3" opacity="0.88" />
              <text x="39" y="20" textAnchor="middle" fontSize="11.5" fill="#fff" fontFamily='"Noto Serif SC", serif'>
                {CROPS.find((c) => c.key === drag.key)?.name}
              </text>
            </g>
          ) : null}

          {/* 步骤 0：东西差异角标 */}
          {state.step === 0 ? (
            <g>
              <rect x={proj.frame.x0 + 6} y={proj.frame.y0 + 6} width="176" height="52" rx="8" fill="#fffdf6" stroke="#8a7c68" opacity="0.93" />
              <text x={proj.frame.x0 + 16} y={proj.frame.y0 + 24} fontSize="11.5" fill="#2f261e" fontFamily='"Noto Serif SC", serif'>
                {MONTH_LABELS[extra.month - 1]} · 东南种植业 / 西北畜牧业
              </text>
              <text x={proj.frame.x0 + 16} y={proj.frame.y0 + 41} fontSize="10.5" fill="#6f6150" fontFamily='"Noto Serif SC", serif'>
                北方旱地（麦）· 南方水田（稻）
              </text>
            </g>
          ) : null}
        </ChinaStage>
      )}
    </div>
  );

  const notes = (
    <>
      <div className="n-head">
        <span className="n-step">
          知识点 <b>{state.step + 1}</b> / {STEPS.length}
        </span>
        <h2 className="n-sub">{STEPS[state.step]}</h2>
        <p className="n-lead">{LEAD[state.step]}</p>
      </div>
      <div className="n-body">
        {state.step === 0 ? (
          <ControlSection title="本步操作" note="拖月份看农事">
            <PresetPills
              items={[
                { key: 'all', label: '全部' },
                { key: 'rice', label: '水田' },
                { key: 'wheat', label: '旱地' },
                { key: 'pasture', label: '牧区' },
                { key: 'oasis', label: '绿洲' },
              ]}
              active={extra.cropLayer}
              onSelect={(key) => patch({ cropLayer: key as CropLayer })}
            />
            <TickSlider
              label="月份"
              value={extra.month}
              min={1}
              max={12}
              step={1}
              unit=" 月"
              onChange={(value) => patch({ month: value })}
            />
            <div className="cn8c-card">
              {AGRI_CALENDAR.map((band) => (
                <p key={band.key} style={{ margin: '4px 0' }}>
                  <b style={{ color: band.color }}>{band.name}</b>
                  <br />
                  {band.months[extra.month - 1] || '农闲'}
                </p>
              ))}
            </div>
            <NoteBox title="南北差异">
              秦岭—淮河以北：耕地以旱地为主，主要种小麦、玉米；以南：耕地以水田为主，主要种水稻。
            </NoteBox>
          </ControlSection>
        ) : null}

        {state.step === 1 ? (
          <ControlSection title="把作物拖到产区" note={`已放 ${placedCount} / ${CROPS.length}，对 ${correctCount} 个`}>
            <p className="cn8c-hint">拖动地图下方的作物标签到产区色块；也可以先点作物，再点产区。</p>
            <PresetPills
              items={CROPS.map((crop) => ({ key: crop.key, label: crop.name }))}
              active={extra.selCrop}
              onSelect={(key) => patch({ selCrop: key })}
            />
            {feedback ? (
              <NoteBox tone={feedback.ok ? 'ok' : 'warn'} title={feedback.ok ? '种对了' : '再想想'}>
                {feedback.text}
              </NoteBox>
            ) : null}
            <KeyValue
              items={CROP_ZONES.slice(0, 4).map((zone) => [zone.name, `${zone.land} · ${zone.crops.join('、')}`])}
            />
            <button type="button" className="cn8c-pill" onClick={() => patch({ placed: {}, selCrop: '' })}>
              重新开始
            </button>
          </ControlSection>
        ) : null}

        {state.step === 2 ? (
          <>
            <ControlSection title="各省粮食产量占比" note="示意（2023 年量级）">
              <BarList
                data={GRAIN_PROVINCES.map((item) => ({
                  key: item.key,
                  label: item.name,
                  value: item.share,
                  color: item.key === extra.provKey ? '#b23a38' : '#c9b24a',
                  note: item.note,
                }))}
                unit="%"
                highlight={extra.provKey}
                onSelect={(key) => patch({ provKey: key })}
              />
              <NoteBox title={province.name}>{province.note}</NoteBox>
            </ControlSection>
            <ControlSection title="地理标志与高标准农田">
              <KeyValue items={GEO_MARKS.map((mark) => [mark.name, `${mark.province} · ${mark.note}`])} />
              <NoteBox tone="ok" title="高标准农田">
                {AGRI_FACTS.highStandard}
              </NoteBox>
            </ControlSection>
          </>
        ) : null}

        {state.step === 3 ? (
          <>
            <ControlSection title="智能温室环境调控" note="拖动滑块看长势">
              <TickSlider
                label="温度"
                value={Math.round(extra.greenhouseTemp)}
                min={GREENHOUSE.tempRange[0]}
                max={GREENHOUSE.tempRange[1]}
                step={1}
                unit="℃"
                onChange={(value) => patch({ greenhouseTemp: value })}
              />
              <TickSlider
                label="光照"
                value={Math.round(extra.greenhouseLight * 100)}
                min={0}
                max={100}
                step={5}
                unit="%"
                onChange={(value) => patch({ greenhouseLight: value / 100 })}
              />
              <TickSlider
                label="CO₂ 浓度"
                value={Math.round(extra.greenhouseCo2)}
                min={GREENHOUSE.co2Range[0]}
                max={GREENHOUSE.co2Range[1]}
                step={50}
                unit=" ppm"
                onChange={(value) => patch({ greenhouseCo2: value })}
              />
              <NoteBox tone={growth > 0.8 ? 'ok' : growth > 0.55 ? 'info' : 'warn'} title={`长势指数 ${Math.round(growth * 100)}%`}>
                适宜区间：温度 {GREENHOUSE.idealTemp[0]}—{GREENHOUSE.idealTemp[1]}℃、光照{' '}
                {Math.round(GREENHOUSE.idealLight[0] * 100)}—{Math.round(GREENHOUSE.idealLight[1] * 100)}%、CO₂{' '}
                {GREENHOUSE.idealCo2[0]}—{GREENHOUSE.idealCo2[1]} ppm。
              </NoteBox>
            </ControlSection>
            <ControlSection title="科技农业">
              <NoteBox title="杂交水稻">{AGRI_FACTS.hybridRice}</NoteBox>
              <NoteBox title="灌溉与机械化">{AGRI_FACTS.mechanization}</NoteBox>
              <NoteBox title="智能温室">{AGRI_FACTS.greenhouse}</NoteBox>
            </ControlSection>
          </>
        ) : null}

        <div className="n-readouts">
          <Readout label="月份" value={extra.month} unit=" 月" tone="green" />
          <Readout label="作物图层" value={extra.cropLayer} tone="amber" />
          <Readout label="温室长势" value={Math.round(growth * 100)} unit="%" tone="blue" />
        </div>

        <section className="points">
          <h4>教材知识点</h4>
          <ol>
            {page.points.map((point, index) => (
              <li key={point} className={index === state.step ? 'on' : undefined}>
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
              {page.hint}
            </span>
            <b>{thinkOpen ? '收起解析' : '看解析'}</b>
          </button>
          {thinkOpen ? (
            <div className="think-a">
              <p>{page.play}</p>
              <p className="think-muted">
                农业要“因地制宜”：光、热、水、土、地形、市场、技术都要考虑，所以不同地方种不同的作物。
              </p>
            </div>
          ) : null}
        </section>
        <InteractiveQuiz page={page} />
      </div>
      <div className="pager">
        <button type="button" disabled={state.step === 0} onClick={() => engineApi.setStep(state.step - 1)}>
          ← 上一步
        </button>
        <span>
          {STEPS.map((_, index) => (
            <i key={index} className={index === state.step ? 'on' : undefined} />
          ))}
        </span>
        <button type="button" disabled={state.step === STEPS.length - 1} onClick={() => engineApi.setStep(state.step + 1)}>
          下一步 →
        </button>
      </div>
    </>
  );

  return (
    <ChinaLabFrame
      page={page}
      steps={STEPS}
      views={VIEWS}
      state={state}
      displayState={displayState}
      engine={bridge}
      step={state.step}
      onStep={engineApi.setStep}
      onOpen3d={engineApi.openTheater}
      onReset={reset}
      onTeach={() => (state.teachVisible ? engine.closeTeacher() : engineApi.showTeacher())}
      onTogglePlay={() => engine.togglePlay?.()}
      teacherOpen={state.teachVisible}
      stage={stage}
      notes={notes}
      zoomOpen={zoomOpen}
      onZoom={setZoomOpen}
    />
  );
}
