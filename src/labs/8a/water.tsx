/**
 * 8a-11 `/water` 水资源 · 南水北调（2D/D3 中国水系图 + 3D 剧场联动）
 *
 * 4 个知识点步骤：
 *  1. 水系与径流：河道宽度按径流量缩放，南丰北缺对比；
 *  2. 丰枯与年际：1—12 月丰枯动态 + 1956—2025 年际变化与黄河断流；
 *  3. 京津冀缺水与家庭节水计算器；
 *  4. 水库调蓄、良渚水利与南水北调东/中/西三线水流动画 + 供需剖面。
 *
 * 3D 联动字段（与 src/scenes3d/8a/water.ts 完全一致）：
 *  month / waterYear / transferLine / reservoirLevel；机位 china / middleRoute / eastRoute / jingjinji。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { InteractiveQuiz } from '@/components/lab/InteractiveQuiz';
import { pageBySlug } from '@/data/catalog';
import { visitPage } from '@/utils/storage';
import { useLabEngine, type LabEngineState } from '../shared/useLabEngine';
import {
  BarList,
  ChinaLabFrame,
  ChinaStage,
  FlowDots,
  KeyValue,
  MapLabel,
  MapLine,
  NoteBox,
  PointLabel,
  SparkChart,
  useChinaProjection,
  useClock,
} from './_chinaSharedC';
import {
  HUANGHE_DRY_FACT,
  JINGJINJI_CENTER,
  LIANGZHU_FACT,
  MONTH_LABELS,
  RIVERS,
  SNWD_LINES,
  SUPPLY_DEMAND,
  WATER_COMPARE,
  WATER_SAVING_TIPS,
  huangheDryDays,
  monthFlowFactor,
  nationalRunoffIndex,
  reservoirEffect,
  type LonLat,
  type RiverDef,
} from '@/data/geo/chinaEconomy';

const page = pageBySlug.get('water')!;

const STEPS = ['水系与径流', '丰枯与年际', '京津冀缺水', '调蓄与南水北调'] as const;
const VIEWS: TheaterViewOption[] = [
  ['china', '全景', '全景'],
  ['middleRoute', '中线', '中线'],
  ['eastRoute', '东线', '东线'],
  ['jingjinji', '京津冀', '京津冀'],
];
const VIEW_KEYS = VIEWS.map(([key]) => key);

type TransferKey = 'all' | 'east' | 'mid' | 'west' | 'none';

interface WaterExtra {
  month: number;
  waterYear: number;
  transferLine: TransferKey;
  reservoirLevel: number;
  riverKey: string;
  familySize: number;
  waterUse: number;
  tips: readonly string[];
}

const INITIAL_EXTRA: WaterExtra = {
  month: 7,
  waterYear: 2020,
  transferLine: 'none',
  reservoirLevel: 0.7,
  riverKey: 'changjiang',
  familySize: 3,
  waterUse: 180,
  tips: [],
};

const STEP_DEFAULTS: Record<number, Partial<WaterExtra> & { view?: string }> = {
  0: { month: 7, transferLine: 'none', reservoirLevel: 0.7, riverKey: 'changjiang', view: 'china' },
  1: { month: 7, transferLine: 'none', waterYear: 2020, riverKey: 'huanghe', view: 'china' },
  2: { transferLine: 'none', riverKey: 'haihe', view: 'jingjinji' },
  3: { transferLine: 'all', reservoirLevel: 0.7, view: 'china' },
};

const LEGENDS: Record<number, ReadonlyArray<LegendItem>> = {
  0: [
    ['河道宽度 = 径流量', '#2f7ab8', 'line'],
    ['内流河', '#9aa8b8', 'dash'],
    ['南方 80% 水资源', '#3d7a4f', 'fill'],
  ],
  1: [
    ['丰水期（6—9 月）', '#2f7ab8', 'line'],
    ['枯水期（12—2 月）', '#c48a3a', 'line'],
    ['年际丰枯', '#2b67a3', 'dot'],
  ],
  2: [
    ['京津冀', '#c45c2a', 'fill'],
    ['海河', '#7aa8c0', 'line'],
    ['节水', '#3d7a4f', 'dot'],
  ],
  3: [
    ['东线', '#3aa0d8', 'line'],
    ['中线', '#2b67a3', 'line'],
    ['西线（规划）', '#6ec4e8', 'dash'],
  ],
};

const LEAD: readonly string[] = [
  '我国河流众多，但径流量差别很大：河道越宽，说明这条河的年径流量越大。',
  '同一条河，一年中夏秋丰、冬春枯；不同年份也有丰水年与枯水年。',
  '京津冀人均水资源量只有全国平均的 1/7 左右，是我国最“干渴”的地区之一。',
  '水库调节水资源的时间分配，跨流域调水调节空间分布——南水北调把长江的水送到北方。',
];

const YEARS: readonly number[] = Array.from({ length: 70 }, (_, index) => 1956 + index);

function riverWidth(river: RiverDef, month: number): number {
  const factor = monthFlowFactor(month);
  return 1.4 + (Math.sqrt(river.runoff) / 20) * factor;
}

function readExtra(state: LabEngineState): WaterExtra {
  const line = state.transferLine;
  return {
    month: typeof state.month === 'number' ? Math.max(1, Math.min(12, Math.round(state.month))) : INITIAL_EXTRA.month,
    waterYear: typeof state.waterYear === 'number' ? Math.max(1956, Math.min(2025, Math.round(state.waterYear))) : INITIAL_EXTRA.waterYear,
    transferLine: line === 'east' || line === 'mid' || line === 'west' || line === 'all' || line === 'none' ? line : 'all',
    reservoirLevel: typeof state.reservoirLevel === 'number' ? Math.max(0, Math.min(1, state.reservoirLevel)) : INITIAL_EXTRA.reservoirLevel,
    riverKey: typeof state.riverKey === 'string' ? state.riverKey : INITIAL_EXTRA.riverKey,
    familySize: typeof state.familySize === 'number' ? state.familySize : INITIAL_EXTRA.familySize,
    waterUse: typeof state.waterUse === 'number' ? state.waterUse : INITIAL_EXTRA.waterUse,
    tips: Array.isArray(state.tips) ? (state.tips as string[]) : [],
  };
}

function nearestRiver(lon: number, lat: number): RiverDef | null {
  let best: RiverDef | null = null;
  let bestDist = 2.6;
  for (const river of RIVERS) {
    for (const [plon, plat] of river.path) {
      const d = Math.hypot(plon - lon, plat - lat);
      if (d < bestDist) {
        bestDist = d;
        best = river;
      }
    }
  }
  return best;
}

export default function WaterLab() {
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
  const clock = useClock(paused2d);

  const [zoomOpen, setZoomOpen] = useState(false);
  const [thinkOpen, setThinkOpen] = useState(false);

  const patchRef = useRef(engineApi.patchExtra);
  patchRef.current = engineApi.patchExtra;
  const patch = useCallback((partial: Partial<WaterExtra>) => {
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

  const stepRef = useRef(state.step);
  stepRef.current = state.step;
  useEffect(() => {
    const defaults = STEP_DEFAULTS[state.step];
    if (!defaults) return;
    const { view, ...rest } = defaults;
    patchRef.current(rest as Record<string, unknown>);
    if (view && engineApi.engine.state.view !== view) engineApi.setView(view);
    // 仅在步骤切换时套用步骤默认值
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.step, state.resetSeq]);

  useEffect(() => {
    const onPlay = () => {
      if (stepRef.current === 1) {
        const next = (extra.month % 12) + 1;
        patch({ month: next });
      } else {
        engine.togglePlay?.();
      }
    };
    window.addEventListener('lab-play', onPlay);
    return () => window.removeEventListener('lab-play', onPlay);
  }, [engine, extra.month, patch]);

  const reset = useCallback(() => {
    engine.reset();
    setZoomOpen(false);
    setThinkOpen(false);
  }, [engine]);

  /** 2D 点击与 3D pickAt3d 共用：京津冀 → 京津冀机位；丹江口 → 中线；否则选中最近河流 */
  const handlePick = useCallback(
    (lon: number, lat: number) => {
      if (stepRef.current === 3 && Math.hypot(lon - JINGJINJI_CENTER[0], lat - JINGJINJI_CENTER[1]) < 3) {
        engine.setView('jingjinji');
        engine.patchState?.({ transferLine: 'all' });
        return;
      }
      if (stepRef.current === 3 && Math.hypot(lon - 111.5, lat - 32.7) < 2.6) {
        engine.setView('middleRoute');
        engine.patchState?.({ transferLine: 'mid' });
        return;
      }
      const river = nearestRiver(lon, lat);
      if (river) patch({ riverKey: river.key });
    },
    [engine, patch],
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

  const displayState = useMemo(
    () => ({ ...state, legend: LEGENDS[state.step] ?? LEGENDS[0] }),
    [state],
  );

  const flow = monthFlowFactor(extra.month);
  const selectedRiver = RIVERS.find((r) => r.key === extra.riverKey) ?? RIVERS[0];
  const dryDays = huangheDryDays(extra.waterYear);
  const runoffIndex = nationalRunoffIndex(extra.waterYear);
  const reservoir = reservoirEffect(extra.reservoirLevel);

  const tipSave = extra.tips.reduce((sum, key) => {
    const tip = WATER_SAVING_TIPS.find((t) => t.key === key);
    return sum + (tip ? tip.save : 0);
  }, 0);
  const familyDaily = Math.round(extra.familySize * extra.waterUse);
  const savedDaily = Math.round(familyDaily * Math.min(0.6, tipSave));
  const savedYearly = Math.round((savedDaily * 365) / 100) / 10;

  const activeLine = SNWD_LINES.find((line) => line.key === (extra.transferLine === 'all' ? 'mid' : extra.transferLine));

  /* ── 2D 舞台 ── */
  const stage = (
    <>
      <ChinaStage proj={proj} paused={paused2d} onPick={handlePick}>
        {/* 河流：宽度按径流量 × 月份丰枯缩放 */}
        {RIVERS.map((river) => {
          const on = river.key === selectedRiver.key;
          return (
            <MapLine
              key={river.key}
              proj={proj}
              path={river.path}
              color={river.color}
              width={riverWidth(river, extra.month)}
              dash={river.inner ? '6 4' : undefined}
              opacity={on ? 1 : 0.72}
              glow={on}
              onClick={() => patch({ riverKey: river.key })}
            />
          );
        })}
        {RIVERS.map((river) => {
          const mid = river.path[Math.floor(river.path.length / 2)];
          const [x, y] = proj.xy(mid[0], mid[1]);
          return (
            <MapLabel
              key={`lbl-${river.key}`}
              x={x}
              y={y}
              text={river.name}
              color={river.color}
              size={river.key === selectedRiver.key ? 12 : 10.5}
              anchor="middle"
              dy={-6}
              weight={river.key === selectedRiver.key ? 700 : 500}
            />
          );
        })}

        {/* 步骤 2：京津冀最“干渴” */}
        {state.step === 2 ? (
          <g className="cn8c-jjj">
            <circle
              cx={proj.xy(JINGJINJI_CENTER[0], JINGJINJI_CENTER[1])[0]}
              cy={proj.xy(JINGJINJI_CENTER[0], JINGJINJI_CENTER[1])[1]}
              r="34"
              fill="#c45c2a"
              opacity="0.16"
              className="cn8c-pulse"
            />
            <circle
              cx={proj.xy(JINGJINJI_CENTER[0], JINGJINJI_CENTER[1])[0]}
              cy={proj.xy(JINGJINJI_CENTER[0], JINGJINJI_CENTER[1])[1]}
              r="34"
              fill="none"
              stroke="#c45c2a"
              strokeWidth="1.6"
              strokeDasharray="5 4"
            />
            <MapLabel
              x={proj.xy(JINGJINJI_CENTER[0], JINGJINJI_CENTER[1])[0]}
              y={proj.xy(JINGJINJI_CENTER[0], JINGJINJI_CENTER[1])[1]}
              text="京津冀 · 人均 300 m³"
              color="#c45c2a"
              size={11}
              anchor="middle"
              dy={-40}
              weight={700}
            />
          </g>
        ) : null}

        {/* 步骤 3：南水北调三线 + 丹江口水库 */}
        {state.step === 3
          ? SNWD_LINES.map((line) => {
              const on = extra.transferLine === 'all' || extra.transferLine === line.key;
              const dashed = line.key === 'west';
              return (
                <g key={line.key} opacity={on ? 1 : 0.28}>
                  <MapLine
                    proj={proj}
                    path={line.path}
                    color={line.color}
                    width={on ? 3.6 : 2.2}
                    dash={dashed ? '7 5' : undefined}
                    flow={on && !dashed}
                    glow={on}
                    onClick={() => patch({ transferLine: line.key })}
                  />
                  {on && !dashed ? (
                    <FlowDots proj={proj} path={line.path} t={clock * 0.12} count={5} stroke={line.color} />
                  ) : null}
                  <PointLabel
                    proj={proj}
                    lon={line.path[0][0]}
                    lat={line.path[0][1]}
                    text={line.name}
                    color={line.color}
                    dot={line.color}
                    size={11}
                    dy={-8}
                    onClick={() => patch({ transferLine: line.key })}
                    active={extra.transferLine === line.key}
                  />
                </g>
              );
            })
          : null}

        {state.step === 3 ? (
          <g className="cn8c-reservoir">
            <rect
              x={proj.xy(111.5, 32.7)[0] - 9}
              y={proj.xy(111.5, 32.7)[1] - 22 - extra.reservoirLevel * 16}
              width="18"
              height={10 + extra.reservoirLevel * 16}
              rx="3"
              fill="#3a8ec8"
              stroke="#1a5a88"
              strokeWidth="1"
              opacity="0.85"
            />
            <MapLabel
              x={proj.xy(111.5, 32.7)[0]}
              y={proj.xy(111.5, 32.7)[1]}
              text={`丹江口水库 ${Math.round(extra.reservoirLevel * 100)}%`}
              color="#1a5a88"
              size={10.5}
              anchor="middle"
              dy={28}
            />
          </g>
        ) : null}

        {/* 步骤 1：丰枯月份角标 */}
        {state.step === 1 ? (
          <g>
            <rect x={proj.frame.x0 + 6} y={proj.frame.y0 + 6} width="150" height="44" rx="8" fill="#fffdf6" stroke="#8a7c68" opacity="0.92" />
            <text x={proj.frame.x0 + 16} y={proj.frame.y0 + 24} fontSize="12" fill="#2f261e" fontFamily='"Noto Serif SC", serif'>
              {MONTH_LABELS[extra.month - 1]} · {flow > 1.1 ? '丰水期' : flow < 0.8 ? '枯水期' : '平水期'}
            </text>
            <text x={proj.frame.x0 + 16} y={proj.frame.y0 + 41} fontSize="10.5" fill="#6f6150" fontFamily='"Noto Serif SC", serif'>
              径流系数 ×{flow.toFixed(2)}（{Math.round(flow * 100)}%）
            </text>
          </g>
        ) : null}

        {/* 步骤 0：南丰北缺角标 */}
        {state.step === 0 ? (
          <g>
            <rect x={proj.frame.x0 + 6} y={proj.frame.y0 + 6} width="168" height="48" rx="8" fill="#fffdf6" stroke="#8a7c68" opacity="0.92" />
            <text x={proj.frame.x0 + 16} y={proj.frame.y0 + 23} fontSize="11.5" fill="#2f261e" fontFamily='"Noto Serif SC", serif'>
              水资源：南方 {WATER_COMPARE.southShare}% · 北方 {WATER_COMPARE.northShare}%
            </text>
            <rect x={proj.frame.x0 + 16} y={proj.frame.y0 + 31} width={132 * (WATER_COMPARE.southShare / 100)} height="7" rx="3" fill="#2f7ab8" />
            <rect
              x={proj.frame.x0 + 16 + 132 * (WATER_COMPARE.southShare / 100)}
              y={proj.frame.y0 + 31}
              width={132 * (WATER_COMPARE.northShare / 100)}
              height="7"
              rx="3"
              fill="#c48a3a"
            />
            <text x={proj.frame.x0 + 16} y={proj.frame.y0 + 50} fontSize="9.5" fill="#6f6150" fontFamily='"Noto Serif SC", serif'>
              北方耕地却占全国 {WATER_COMPARE.northArable}%
            </text>
          </g>
        ) : null}
      </ChinaStage>
    </>
  );

  /* ── 右页控制台 ── */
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
          <ControlSection title="本步操作" note="点河流看径流量">
            <PresetPills
              items={RIVERS.map((river) => ({ key: river.key, label: river.name }))}
              active={extra.riverKey}
              onSelect={(key) => patch({ riverKey: key })}
            />
            <KeyValue
              items={[
                ['年径流量', `${selectedRiver.runoff} 亿 m³`],
                ['长度', `${selectedRiver.lengthKm} km`],
                ['注入', selectedRiver.mouth],
                ['类型', selectedRiver.inner ? '内流河（不入海）' : '外流河'],
              ]}
            />
            <NoteBox title="南丰北缺">
              南方水资源占全国 {WATER_COMPARE.southShare}%，北方只有 {WATER_COMPARE.northShare}%，而北方耕地占全国{' '}
              {WATER_COMPARE.northArable}%——水与地“错位”，需要跨流域调水。
            </NoteBox>
          </ControlSection>
        ) : null}

        {state.step === 1 ? (
          <ControlSection title="本步操作" note="拖月份 / 拖年份">
            <TickSlider
              label="月份"
              value={extra.month}
              min={1}
              max={12}
              step={1}
              unit=" 月"
              onChange={(value) => patch({ month: value })}
            />
            <TickSlider
              label="年份"
              value={extra.waterYear}
              min={1956}
              max={2025}
              step={1}
              unit=" 年"
              onChange={(value) => patch({ waterYear: value })}
            />
            <SparkChart
              data={YEARS.map((year) => ({ label: String(year), value: nationalRunoffIndex(year) }))}
              highlightIndex={extra.waterYear - 1956}
              color="#2b67a3"
              unit=""
              onSelect={(index) => patch({ waterYear: 1956 + index })}
            />
            <NoteBox tone={dryDays > 0 ? 'warn' : 'ok'} title={`${extra.waterYear} 年`}>
              全国年径流指数 {runoffIndex}（多年平均 = 100），{runoffIndex > 110 ? '丰水年' : runoffIndex < 90 ? '枯水年' : '平水年'}。
              {dryDays > 0 ? `黄河下游断流 ${dryDays} 天。` : '黄河下游未断流。'}
            </NoteBox>
            <NoteBox title="黄河断流">{HUANGHE_DRY_FACT}</NoteBox>
          </ControlSection>
        ) : null}

        {state.step === 2 ? (
          <>
            <ControlSection title="人均水资源对比" note="单位：立方米/人">
              <BarList
                data={[
                  { key: 'jjj', label: '京津冀', value: WATER_COMPARE.perCapitaJjj, color: '#c45c2a', note: '全国平均的 1/7 左右' },
                  { key: 'cn', label: '全国', value: WATER_COMPARE.perCapitaChina, color: '#2b67a3', note: '仅为世界平均的 1/4' },
                  { key: 'world', label: '世界平均', value: WATER_COMPARE.perCapitaWorld, color: '#3d7a4f' },
                ]}
                unit=" m³"
              />
            </ControlSection>
            <ControlSection title="家庭节水计算器" note="示意">
              <TickSlider
                label="家庭人数"
                value={extra.familySize}
                min={1}
                max={6}
                step={1}
                unit=" 人"
                onChange={(value) => patch({ familySize: value })}
              />
              <TickSlider
                label="人均日用水"
                value={extra.waterUse}
                min={80}
                max={300}
                step={10}
                unit=" L"
                onChange={(value) => patch({ waterUse: value })}
              />
              {WATER_SAVING_TIPS.map((tip) => {
                const on = extra.tips.includes(tip.key);
                return (
                  <ToggleSwitch
                    key={tip.key}
                    checked={on}
                    onChange={(checked) =>
                      patch({
                        tips: checked ? [...extra.tips, tip.key] : extra.tips.filter((key) => key !== tip.key),
                      })
                    }
                    label={tip.label}
                    hint={`${tip.note}（约省 ${Math.round(tip.save * 100)}%）`}
                  />
                );
              })}
              <NoteBox tone="ok" title="算一算">
                这个家每天用水 <b>{familyDaily} L</b>；选了 {extra.tips.length} 项节水措施后，每天可省 <b>{savedDaily} L</b>，
                一年约 <b>{savedYearly} m³</b>。
              </NoteBox>
            </ControlSection>
          </>
        ) : null}

        {state.step === 3 ? (
          <>
            <ControlSection title="南水北调三线" note="点线路或按钮切换">
              <PresetPills
                items={[
                  { key: 'all', label: '三线并输' },
                  { key: 'east', label: '东线' },
                  { key: 'mid', label: '中线' },
                  { key: 'west', label: '西线' },
                  { key: 'none', label: '关闭' },
                ]}
                active={extra.transferLine}
                onSelect={(key) => patch({ transferLine: key as TransferKey })}
              />
              {activeLine ? (
                <KeyValue
                  items={[
                    ['起点', activeLine.from],
                    ['终点', activeLine.to],
                    ['状态', `${activeLine.status}（${activeLine.statusYear}）`],
                    ['输水方式', activeLine.mode],
                    ['设计调水', `${activeLine.designFlow} 亿 m³/年`],
                  ]}
                />
              ) : (
                <NoteBox>已关闭输水线路，只看天然水系。</NoteBox>
              )}
              {activeLine ? <NoteBox>{activeLine.fact}</NoteBox> : null}
            </ControlSection>
            <ControlSection title="水库调蓄" note="拖动蓄水位">
              <TickSlider
                label="丹江口蓄水位"
                value={Math.round(extra.reservoirLevel * 100)}
                min={0}
                max={100}
                step={5}
                unit="%"
                onChange={(value) => patch({ reservoirLevel: value / 100 })}
              />
              <NoteBox tone={extra.reservoirLevel < 0.45 ? 'warn' : 'info'} title={`蓄水 ${reservoir.store}% · 下泄 ${reservoir.release}%`}>
                {reservoir.note}
              </NoteBox>
              <NoteBox title="良渚水利">{LIANGZHU_FACT}</NoteBox>
            </ControlSection>
            <ControlSection title="受水区供需剖面" note="亿 m³/年（示意）">
              <BarList
                data={SUPPLY_DEMAND.map((item) => ({
                  key: item.key,
                  label: item.name,
                  value: item.demand,
                  color: '#c9b24a',
                  note: `可供 ${item.supply} + 调水 ${item.transfer} = ${item.supply + item.transfer}`,
                }))}
                unit=" 需"
              />
              <p className="cn8c-hint">黄色条为需水量；note 里的“可供 + 调水”即南水北调补充后的供水能力。</p>
            </ControlSection>
          </>
        ) : null}

        <div className="n-readouts">
          <Readout label="月份" value={extra.month} unit=" 月" tone="blue" />
          <Readout label="年份" value={extra.waterYear} unit=" 年" tone="amber" />
          <Readout label="输水线路" value={extra.transferLine === 'all' ? '三线' : extra.transferLine === 'none' ? '关闭' : extra.transferLine} tone="green" />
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
                水资源“南丰北缺、夏秋多冬春少”是空间与时间两个角度；解决问题也要从这两方面入手：跨流域调水、兴建水库、节约用水。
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
