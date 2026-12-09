/**
 * `/rivers` 长江和黄河 · 河流与湖泊（八年级上册 · 中国的自然环境）。
 *
 * 2D 书页：外流河 / 内流河与内外流区、淡水湖与咸水湖、长江 / 黄河纵剖面与上中下游、
 * 源头放船、三峡、凌汛河段、黄河下游地上河横剖面。
 * 3D 联动（src/scenes3d/8a/rivers.ts）：sceneMode / river / boatT / showBasins / siltLoad，
 * 视角 basin / boat / hangingRiver。
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { InteractiveQuiz } from '@/components/lab/InteractiveQuiz';
import { pageBySlug } from '@/data/catalog';
import {
  EXTERNAL_INTERNAL_BOUNDARY,
  HANGING_RIVER,
  ICE_FLOOD_SEGMENTS,
  LAKES,
  RIVERS,
  RIVER_NOTES,
  RIVER_PROFILES,
  THREE_GORGES,
  pointInChina,
  type LonLat,
  type RiverProfile,
  type RiverSpec,
} from '@/data/geo/chinaClimate';
import type { LabEngineState } from '../shared/useLabEngine';
import {
  ChinaLabShell,
  ChinaMap,
  ChinaNotesTail,
  MAIN_PROJ,
  MapLegend,
  MapReadout,
  MapWrap,
  StageShell,
  ThinkBlock,
  linePath,
  useChinaLab,
} from './_chinaSharedB';

const page = pageBySlug.get('rivers')!;

const STEPS = ['外流河与内流河', '长江：上中下游', '黄河：水少沙多', '地上河与凌汛'] as const;

const VIEWS: readonly TheaterViewOption[] = [
  ['basin', '水系全景', '水系'],
  ['boat', '跟船看', '跟船'],
  ['hangingRiver', '地上河剖面', '地上河'],
];

interface RiversExtra extends Record<string, unknown> {
  sceneMode: string;
  river: string;
  boatT: number;
  showBasins: boolean;
  siltLoad: number;
}

const INITIAL_EXTRA: RiversExtra = {
  sceneMode: 'basin',
  river: 'changjiang',
  boatT: 0,
  showBasins: true,
  siltLoad: 0.6,
};

const STEP_DEFAULTS: Record<number, Partial<RiversExtra>> = {
  0: { sceneMode: 'basin', showBasins: true, boatT: 0 },
  1: { sceneMode: 'basin', river: 'changjiang', boatT: 0 },
  2: { sceneMode: 'basin', river: 'huanghe', boatT: 0 },
  3: { sceneMode: 'hangingRiver', river: 'huanghe' },
};

const STEP_VIEWS: Record<number, string> = { 0: 'basin', 1: 'boat', 2: 'basin', 3: 'hangingRiver' };

const STEP_LEADS = [
  '我国河湖众多：最终流入海洋的是外流河，分布在东部季风区；没有流入海洋的是内流河，在西北内陆。',
  '长江全长 6300 多千米，发源于唐古拉山脉主峰各拉丹冬峰，注入东海；宜昌、湖口把干流分成上、中、下游。',
  '黄河发源于巴颜喀拉山脉，注入渤海；中游流经黄土高原，泥沙多，下游形成“地上河”。',
  '下游河床高出两岸地面，全靠堤防约束；泥沙来自中游，所以要“束水攻沙”、中游保持水土。',
];

const LEGENDS: Record<number, LegendItem[]> = {
  0: [
    ['外流河', '#2b8fd6', 'line'],
    ['内流河', '#6aa0b0', 'line'],
    ['淡水湖', '#4a9ec8', 'fill'],
    ['咸水湖', '#8a9a6a', 'fill'],
  ],
  1: [
    ['长江', '#2b8fd6', 'line'],
    ['小船', '#c0392b', 'dot'],
    ['三峡', '#6a7a88', 'dot'],
  ],
  2: [
    ['黄河', '#d4a017', 'line'],
    ['凌汛河段', '#b23a38', 'line'],
    ['小船', '#c0392b', 'dot'],
  ],
  3: [
    ['河床', '#c2a06a', 'fill'],
    ['含沙水流', '#c4a04a', 'fill'],
    ['堤防', '#8a7a5a', 'fill'],
  ],
};

function readExtra(state: LabEngineState): RiversExtra {
  return {
    sceneMode: typeof state.sceneMode === 'string' ? state.sceneMode : 'basin',
    river: typeof state.river === 'string' ? state.river : 'changjiang',
    boatT: typeof state.boatT === 'number' ? Math.max(0, Math.min(1, state.boatT)) : 0,
    showBasins: typeof state.showBasins === 'boolean' ? state.showBasins : true,
    siltLoad: typeof state.siltLoad === 'number' ? Math.max(0, Math.min(1, state.siltLoad)) : 0.6,
  };
}

/** 折线累计长度 */
function cumulative(pts: readonly LonLat[]): number[] {
  const out = [0];
  for (let i = 1; i < pts.length; i += 1) {
    out.push(out[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  return out;
}

/** 沿折线取点（t ∈ [0,1]） */
function pointAlong(pts: readonly LonLat[], t: number): LonLat {
  const lens = cumulative(pts);
  const total = lens[lens.length - 1] || 1;
  const target = Math.max(0, Math.min(1, t)) * total;
  for (let i = 1; i < pts.length; i += 1) {
    if (target <= lens[i] || i === pts.length - 1) {
      const span = lens[i] - lens[i - 1] || 1;
      const k = (target - lens[i - 1]) / span;
      return [
        pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k,
        pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k,
      ];
    }
  }
  return pts[pts.length - 1];
}

/** 找离点击位置最近的河流与沿程位置 */
function nearestRiver(lon: number, lat: number): { river: RiverSpec; t: number } | null {
  let best: { river: RiverSpec; t: number; dist: number } | null = null;
  for (const river of RIVERS) {
    const lens = cumulative(river.pts);
    const total = lens[lens.length - 1] || 1;
    for (let i = 1; i < river.pts.length; i += 1) {
      const [x1, y1] = river.pts[i - 1];
      const [x2, y2] = river.pts[i];
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len2 = dx * dx + dy * dy || 1;
      const k = Math.max(0, Math.min(1, ((lon - x1) * dx + (lat - y1) * dy) / len2));
      const px = x1 + dx * k;
      const py = y1 + dy * k;
      const dist = Math.hypot(lon - px, lat - py);
      if (!best || dist < best.dist) {
        best = { river, t: (lens[i - 1] + (lens[i] - lens[i - 1]) * k) / total, dist };
      }
    }
  }
  return best && best.dist < 4 ? { river: best.river, t: best.t } : null;
}

function elevAtKm(profile: RiverProfile, km: number): number {
  const pts = profile.points;
  if (km <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i += 1) {
    if (km <= pts[i][0]) {
      const span = pts[i][0] - pts[i - 1][0] || 1;
      const k = (km - pts[i - 1][0]) / span;
      return pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k;
    }
  }
  return pts[pts.length - 1][1];
}

function RiverProfileChart({ profile, boatT }: { profile: RiverProfile; boatT: number }) {
  const W = 640;
  const H = 170;
  const padL = 40;
  const padR = 12;
  const padT = 16;
  const padB = 26;
  const maxElev = profile.points[0][1];
  const sx = (km: number) => padL + (km / profile.totalKm) * (W - padL - padR);
  const sy = (m: number) => padT + ((maxElev - m) / maxElev) * (H - padT - padB);
  const line = profile.points.map(([km, m], i) => `${i === 0 ? 'M' : 'L'}${sx(km).toFixed(1)},${sy(m).toFixed(1)}`).join('');
  const area = `${line}L${sx(profile.totalKm).toFixed(1)},${(H - padB).toFixed(1)}L${sx(0).toFixed(1)},${(H - padB).toFixed(1)}Z`;
  const boatKm = boatT * profile.totalKm;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${profile.name}纵剖面`}>
      <path d={area} fill="rgba(43,143,214,.12)" />
      <path d={line} fill="none" stroke="#2b67a3" strokeWidth={2.2} />
      {profile.reaches.map((reach) => (
        <g key={reach.name}>
          <rect x={sx(reach.fromKm)} y={H - padB + 2} width={sx(reach.toKm) - sx(reach.fromKm)} height={8} fill={reach.color} rx={2} />
          <text x={(sx(reach.fromKm) + sx(reach.toKm)) / 2} y={H - 4} fontSize="9" textAnchor="middle" fill="#6f6150">
            {reach.name}
          </text>
        </g>
      ))}
      {profile.marks.map((mark) => (
        <g key={mark.name}>
          <line x1={sx(mark.km)} x2={sx(mark.km)} y1={padT} y2={H - padB} stroke="rgba(120,100,72,.35)" strokeWidth={0.9} strokeDasharray="3 3" />
          <circle cx={sx(mark.km)} cy={sy(elevAtKm(profile, mark.km))} r={3} fill="#fffdf6" stroke="#2f261e" strokeWidth={1.2} />
          <text x={sx(mark.km)} y={padT - 3} fontSize="9" textAnchor="middle" fill="#2f261e">
            {mark.name}
          </text>
        </g>
      ))}
      <text x={4} y={padT + 6} fontSize="9" fill="#6f6150">
        {maxElev}m
      </text>
      <text x={4} y={H - padB} fontSize="9" fill="#6f6150">
        0m
      </text>
      <g transform={`translate(${sx(boatKm).toFixed(1)},${sy(elevAtKm(profile, boatKm)).toFixed(1)})`}>
        <path d="M-7,-3 L7,-3 L4,3 L-4,3 Z" fill="#c0392b" />
        <text x={0} y={-8} fontSize="9" textAnchor="middle" fill="#c0392b">
          {Math.round(boatKm)}km
        </text>
      </g>
    </svg>
  );
}

function HangingRiverDiagram({ silt }: { silt: number }) {
  const W = 640;
  const H = 240;
  const xOf = (m: number) => W / 2 + m * 0.75;
  const yOf = (elev: number) => 190 - elev * 6;
  const half = HANGING_RIVER.riverWidthM / 2;
  const bed = HANGING_RIVER.bedAboveGroundM + silt * 6;
  const waterTop = bed + 2.4;
  const levee = Math.max(HANGING_RIVER.leveeHeightM, waterTop + 1.2);
  const waterColor = `rgb(${Math.round(120 + silt * 80)},${Math.round(170 - silt * 40)},${Math.round(200 - silt * 120)})`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="黄河下游地上河横剖面">
      <rect x={0} y={yOf(0)} width={W} height={H - yOf(0)} fill="#d8c9a8" />
      <line x1={0} x2={W} y1={yOf(0)} y2={yOf(0)} stroke="#8a7c68" strokeWidth={1} strokeDasharray="5 4" />
      <text x={8} y={yOf(0) + 14} fontSize="11" fill="#6f6150">
        两岸地面 0m
      </text>
      {/* 河床 */}
      <path
        d={`M${xOf(-half)},${yOf(levee)} L${xOf(-half + 40)},${yOf(bed)} L${xOf(half - 40)},${yOf(bed)} L${xOf(half)},${yOf(levee)} Z`}
        fill="#c2a06a"
      />
      {/* 堤防 */}
      <path
        d={`M${xOf(-half - 90)},${yOf(0)} L${xOf(-half - 56)},${yOf(levee)} L${xOf(-half - 12)},${yOf(levee)} L${xOf(-half + 6)},${yOf(0)} Z`}
        fill="#8a7a5a"
      />
      <path
        d={`M${xOf(half + 90)},${yOf(0)} L${xOf(half + 56)},${yOf(levee)} L${xOf(half + 12)},${yOf(levee)} L${xOf(half - 6)},${yOf(0)} Z`}
        fill="#8a7a5a"
      />
      {/* 含沙水流 */}
      <path
        d={`M${xOf(-half + 22)},${yOf(waterTop)} L${xOf(half - 22)},${yOf(waterTop)} L${xOf(half - 40)},${yOf(bed)} L${xOf(-half + 40)},${yOf(bed)} Z`}
        fill={waterColor}
        opacity={0.9}
      />
      {/* 两岸房屋 */}
      {[-290, -220, 220, 290].map((m) => (
        <g key={m}>
          <rect x={xOf(m) - 16} y={yOf(0) - 26} width={32} height={26} fill="#e8dcc8" stroke="#8a7c68" />
          <path d={`M${xOf(m) - 19},${yOf(0) - 26} L${xOf(m)},${yOf(0) - 40} L${xOf(m) + 19},${yOf(0) - 26} Z`} fill="#b0685a" />
        </g>
      ))}
      <line x1={xOf(0)} x2={xOf(0)} y1={yOf(bed)} y2={yOf(0)} stroke="#b23a38" strokeWidth={1.4} strokeDasharray="4 3" />
      <text x={xOf(0) + 6} y={(yOf(bed) + yOf(0)) / 2} fontSize="11" fill="#b23a38">
        河床高出两岸 {bed.toFixed(1)}m
      </text>
      <text x={xOf(0)} y={yOf(waterTop) - 8} fontSize="11" textAnchor="middle" fill="#2f261e">
        含沙水流
      </text>
      <text x={xOf(-half - 34)} y={yOf(levee) - 8} fontSize="11" textAnchor="middle" fill="#2f261e">
        堤防
      </text>
      <text x={W - 8} y={24} fontSize="11" textAnchor="end" fill="#6f6150">
        {HANGING_RIVER.name}（示意）
      </text>
    </svg>
  );
}

export default function RiversLab() {
  const read = useCallback((state: LabEngineState) => readExtra(state), []);
  const { state, engine, engineApi, extra, patch, reset, paused2d } = useChinaLab<RiversExtra>({
    page,
    steps: STEPS,
    views: VIEWS,
    initial: INITIAL_EXTRA,
    stepDefaults: STEP_DEFAULTS,
    stepViews: STEP_VIEWS,
    read,
    onPlay: () => {
      engine.togglePlay?.();
    },
  });

  // 播放：2D 推进 boatT，3D 跟随同一字段。只依赖 play，避免每拍拆掉定时器。
  const boatRef = useRef(extra.boatT);
  boatRef.current = extra.boatT;
  useEffect(() => {
    if (!state.play) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      const next = (boatRef.current + 0.006) % 1;
      boatRef.current = next;
      patch({ boatT: next });
    }, 100);
    return () => window.clearInterval(timer);
  }, [state.play, patch]);

  useEffect(() => {
    if (state.play) engine.patchState?.({ play: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.step]);

  const setSceneMode = useCallback(
    (mode: string) => {
      patch({ sceneMode: mode });
      engineApi.setView(mode === 'hangingRiver' ? 'hangingRiver' : 'basin');
    },
    [engineApi, patch],
  );

  const river = useMemo(
    () => RIVERS.find((item) => item.id === extra.river) ?? RIVERS[0],
    [extra.river],
  );
  const profile = useMemo(
    () => RIVER_PROFILES.find((item) => item.id === (extra.river === 'huanghe' ? 'huanghe' : 'changjiang')) ?? RIVER_PROFILES[0],
    [extra.river],
  );
  const boat = useMemo(() => pointAlong(river.pts, extra.boatT), [river, extra.boatT]);
  const hanging = extra.sceneMode === 'hangingRiver';

  const bridge = useMemo<LabEngine3DBridge<LabEngineState>>(
    () => ({
      ...engine,
      get state() {
        return engine.state;
      },
      pickAt3d(xOrLon, zOrLat) {
        // 3D 传入世界坐标 x / z；2D 点击传入经纬度
        const isWorld = Math.abs(xOrLon) <= 12 && Math.abs(zOrLat) <= 9;
        const lon = isWorld ? ((xOrLon / 22) + 0.5) * 70 + 70 : xOrLon;
        const lat = isWorld ? ((-zOrLat / 16) + 0.5) * 40 + 15 : zOrLat;
        const hit = nearestRiver(lon, lat);
        if (hit) patch({ river: hit.river.id, boatT: hit.t });
      },
    }),
    [engine, patch],
  );

  const stage = (
    <StageShell>
      {hanging ? (
        <div className="cb-mapwrap">
          <MapLegend items={LEGENDS[3]} />
          <MapReadout
            title="含沙量"
            value={`${Math.round(extra.siltLoad * 100)}%`}
            sub={`河床高出两岸 ${(HANGING_RIVER.bedAboveGroundM + extra.siltLoad * 6).toFixed(1)}m`}
          />
          <div style={{ width: '100%' }}>
            <HangingRiverDiagram silt={extra.siltLoad} />
          </div>
        </div>
      ) : (
        <MapWrap
          legend={<MapLegend items={LEGENDS[state.step] ?? LEGENDS[0]} />}
          readout={
            <MapReadout
              title={`${river.name} · 小船`}
              value={`${Math.round(extra.boatT * river.lengthKm)}km`}
              sub={`${river.kind} · 注入${river.sea}`}
            />
          }
        >
          <ChinaMap
            onPick={(lon, lat) => {
              const hit = nearestRiver(lon, lat);
              if (hit) patch({ river: hit.river.id, boatT: hit.t });
            }}
            paused={paused2d}
          >
            {({ proj: p }) => (
              <>
                <path d={linePath(EXTERNAL_INTERNAL_BOUNDARY, p)} fill="none" stroke="#8a7c68" strokeWidth={1.5} strokeDasharray="6 5" />
                <text className="cb-note" x={p.x(96)} y={p.y(42)}>
                  内流区
                </text>
                <text className="cb-note" x={p.x(113)} y={p.y(31)}>
                  外流区
                </text>
                {RIVERS.map((item) => {
                  const active = item.id === extra.river;
                  const dim = state.step >= 1 && !active;
                  return (
                    <path
                      key={item.id}
                      className={item.kind === '内流河' ? 'cb-river in' : 'cb-river'}
                      d={linePath(item.pts, p)}
                      strokeWidth={item.width + (active ? 1.6 : 0)}
                      stroke={active ? (item.id === 'huanghe' ? '#d4a017' : '#1f7fc0') : undefined}
                      opacity={dim ? 0.35 : 1}
                    />
                  );
                })}
                {extra.showBasins
                  ? LAKES.map((lake) => (
                      <g key={lake.id}>
                        <ellipse
                          cx={p.x(lake.lon)}
                          cy={p.y(lake.lat)}
                          rx={lake.rx}
                          ry={lake.ry}
                          fill={lake.fresh ? '#4a9ec8' : '#8a9a6a'}
                          stroke="#fffdf6"
                          strokeWidth={1}
                        />
                        <text className="cb-note" x={p.x(lake.lon) + lake.rx + 2} y={p.y(lake.lat) + 4}>
                          {lake.name}
                        </text>
                      </g>
                    ))
                  : null}
                {state.step === 1 ? (
                  <g>
                    <rect x={p.x(THREE_GORGES.lon) - 5} y={p.y(THREE_GORGES.lat) - 9} width={10} height={12} fill="#6a7a88" stroke="#2f261e" strokeWidth={1} />
                    <text className="cb-city-label" x={p.x(THREE_GORGES.lon) + 8} y={p.y(THREE_GORGES.lat) - 4}>
                      三峡
                    </text>
                  </g>
                ) : null}
                {state.step === 2 || state.step === 3
                  ? ICE_FLOOD_SEGMENTS.map((seg) => (
                      <g key={seg.id}>
                        <line
                          x1={p.x(seg.from[0])}
                          y1={p.y(seg.from[1])}
                          x2={p.x(seg.to[0])}
                          y2={p.y(seg.to[1])}
                          stroke="#b23a38"
                          strokeWidth={4}
                          strokeDasharray="7 5"
                          strokeLinecap="round"
                        />
                        <text className="cb-note" x={p.x(seg.from[0])} y={p.y(seg.from[1]) - 6}>
                          {seg.name} · 凌汛
                        </text>
                      </g>
                    ))
                  : null}
                <g transform={`translate(${p.x(boat[0])},${p.y(boat[1])})`}>
                  <path d="M-7,-3 L7,-3 L4,3 L-4,3 Z" fill="#c0392b" stroke="#fffdf6" strokeWidth={1} />
                  <text className="cb-city-label" x={9} y={4}>
                    小船
                  </text>
                </g>
              </>
            )}
          </ChinaMap>
        </MapWrap>
      )}
      {state.step === 1 || state.step === 2 ? (
        <div className="cb-panel">
          <h5>
            {profile.name}纵剖面 · {profile.source} → {profile.mouth}（全长 {profile.totalKm} 千米）
          </h5>
          <RiverProfileChart profile={profile} boatT={extra.boatT} />
          <p className="cb-hintline">
            {profile.reaches.map((reach) => `${reach.name}：${reach.note}`).join('；')}。
          </p>
        </div>
      ) : null}
      {state.step === 3 ? (
        <div className="cb-panel">
          <h5>凌汛河段与“束水攻沙”</h5>
          {ICE_FLOOD_SEGMENTS.map((seg) => (
            <p key={seg.id} className="cb-hintline">
              {seg.name}（{seg.months.map((m) => `${m}月`).join('、')}）：{seg.note}。
            </p>
          ))}
          <p className="cb-hintline">{RIVER_NOTES.find((item) => item.id === 'silt')?.text}。</p>
        </div>
      ) : null}
    </StageShell>
  );

  const notes = (
    <>
      <div className="n-head">
        <span className="n-step">
          知识点 <b>{state.step + 1}</b> / {STEPS.length}
        </span>
        <h2 className="n-sub">{STEPS[state.step]}</h2>
        <p className="n-lead">{STEP_LEADS[state.step]}</p>
      </div>
      <div className="n-body">
        <ControlSection title="河流与小船" note="点地图上的河也能跳过去">
          <PresetPills
            items={[
              { key: 'changjiang', label: '长江' },
              { key: 'huanghe', label: '黄河' },
            ]}
            active={extra.river}
            onSelect={(key) => patch({ river: key, boatT: 0 })}
          />
          <TickSlider
            label="小船位置"
            value={Math.round(extra.boatT * 100)}
            min={0}
            max={100}
            step={1}
            unit="%"
            onChange={(value) => patch({ boatT: value / 100 })}
          />
          <button type="button" className={`cb-chip${state.play ? ' on' : ''}`} onClick={() => engine.togglePlay?.()}>
            {state.play ? '暂停放船' : '从源头放船'}
          </button>
          <ToggleSwitch
            checked={extra.showBasins}
            onChange={(checked) => patch({ showBasins: checked })}
            label="显示湖泊与内流河"
            hint="淡水湖在外流区，咸水湖多在内流区"
          />
        </ControlSection>

        <ControlSection title="场景" note="水系模型 / 地上河剖面">
          <PresetPills
            items={[
              { key: 'basin', label: '中国水系' },
              { key: 'hangingRiver', label: '地上河剖面' },
            ]}
            active={extra.sceneMode === 'hangingRiver' ? 'hangingRiver' : 'basin'}
            onSelect={setSceneMode}
          />
          {hanging ? (
            <TickSlider
              label="含沙量"
              value={Math.round(extra.siltLoad * 100)}
              min={0}
              max={100}
              step={5}
              unit="%"
              onChange={(value) => patch({ siltLoad: value / 100 })}
            />
          ) : null}
        </ControlSection>

        {state.step === 0 ? (
          <ControlSection title="为什么湖有咸有淡" note="看水的进出">
            {RIVER_NOTES.filter((item) => item.id === 'exin' || item.id === 'lake').map((item) => (
              <p key={item.id} className="cb-hintline">
                <b>{item.title}：</b>
                {item.text}
              </p>
            ))}
          </ControlSection>
        ) : null}

        {state.step === 1 ? (
          <ControlSection title="长江分段" note="宜昌、湖口为界">
            {profile.reaches.map((reach) => (
              <p key={reach.name} className="cb-hintline">
                <b>{reach.name}</b>（{reach.fromKm}—{reach.toKm}km）：{reach.note}
              </p>
            ))}
            <p className="cb-hintline">{RIVER_NOTES.find((item) => item.id === 'gold')?.text}。</p>
          </ControlSection>
        ) : null}

        <div className="n-readouts">
          <Readout label="当前河流" value={river.name} tone="blue" />
          <Readout label="小船里程" value={Math.round(extra.boatT * river.lengthKm)} unit="km" tone="red" />
          <Readout label="注入" value={river.sea} tone="green" />
        </div>

        <ChinaNotesTail
          page={page}
          steps={STEPS}
          step={state.step}
          onStep={engineApi.setStep}
          think={<ThinkBlock page={page} extra="外流河的水主要靠雨水补给，径流量随季风涨落；内流河靠高山冰雪融水，夏季水量最大，冬季断流。黄河的泥沙来自中游黄土高原，所以治理黄河要“治沙”先“治土”。" />}
          quiz={<InteractiveQuiz page={page} />}
        />
      </div>
    </>
  );

  return (
    <ChinaLabShell
      page={page}
      steps={STEPS}
      views={VIEWS}
      state={state}
      engine={bridge}
      engineApi={engineApi}
      onStep={engineApi.setStep}
      onSetView={engineApi.setView}
      onReset={reset}
      onTogglePlay={() => engine.togglePlay?.()}
      onToggleTeacher={() => (state.teachVisible ? engine.closeTeacher() : engineApi.showTeacher())}
      stage={stage}
      notes={notes}
      legend={LEGENDS[state.step] ?? LEGENDS[0]}
      zoomTitle="河流与湖泊 · 水系与地上河"
    />
  );
}
