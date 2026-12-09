/**
 * `/resources` 用得完和用不完 · 自然资源（八年级上册 · 中国的自然资源）。
 *
 * 2D 书页：总量与人均对比、可再生 / 非可再生分类游戏、煤 / 油气 / 三稀分布与枯竭年份、
 * 近海渔场盐场油气平台与远洋航线。
 * 3D 联动（src/scenes3d/8a/resources.ts）：layer / categoryFilter / routeKey / depletionYear，
 * 视角 overview / northCoal / marine。
 */
import { useCallback, useMemo, useState } from 'react';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider } from '@/components/lab/ConsolePanel';
import { InteractiveQuiz } from '@/components/lab/InteractiveQuiz';
import { pageBySlug } from '@/data/catalog';
import {
  COAL_RESERVES,
  DEPLETION_CITIES,
  RESOURCE_LAYER_INFO,
  RESOURCE_SITES,
  RESOURCE_SORT_ITEMS,
  RESOURCE_TOTALS,
  SEA_ROUTES,
  type ResourceSite,
} from '@/data/geo/chinaClimate';
import type { LabEngineState } from '../shared/useLabEngine';
import {
  ChinaLabShell,
  ChinaMap,
  ChinaNotesTail,
  MapLegend,
  MapReadout,
  MapWrap,
  StageShell,
  ThinkBlock,
  useChinaLab,
} from './_chinaSharedB';

const page = pageBySlug.get('resources')!;

const STEPS = ['总量与人均', '可再生与非可再生', '煤与油气分布', '海洋资源与远洋'] as const;

const VIEWS: readonly TheaterViewOption[] = [
  ['overview', '全国分布', '全国'],
  ['northCoal', '北方煤炭', '北煤'],
  ['marine', '近海与远洋', '近海'],
];

interface ResourcesExtra extends Record<string, unknown> {
  layer: string;
  categoryFilter: string;
  routeKey: string;
  depletionYear: number;
}

const INITIAL_EXTRA: ResourcesExtra = {
  layer: 'all',
  categoryFilter: '',
  routeKey: '马六甲航线',
  depletionYear: 2020,
};

const STEP_DEFAULTS: Record<number, Partial<ResourcesExtra>> = {
  0: { layer: 'all', categoryFilter: '', routeKey: '马六甲航线', depletionYear: 2020 },
  1: { layer: 'all', categoryFilter: '', routeKey: '马六甲航线', depletionYear: 2020 },
  2: { layer: 'coal', categoryFilter: 'coal', depletionYear: 2020 },
  3: { layer: 'marine', categoryFilter: 'marine', routeKey: '马六甲航线', depletionYear: 2020 },
};

const STEP_VIEWS: Record<number, string> = { 0: 'overview', 1: 'overview', 2: 'northCoal', 3: 'marine' };

const STEP_LEADS = [
  '我国自然资源总量丰富，但因为人口多，人均占有量少——地大物博，也人多地少。',
  '把资源分到两个架子上：能用完后还能再生的，和用一点少一点的。',
  '煤炭北多南少、西多东少；油气分布在东北、华北、西北和海上；稀土等战略矿产也要合理开发。',
  '近海有渔场、盐场和油气田；我国还要从近海走向远洋，进口石油要经过马六甲海峡。',
];

const LEGENDS: Record<number, LegendItem[]> = {
  0: [
    ['煤炭', '#3a3029', 'dot'],
    ['油气', '#c9771a', 'dot'],
    ['三稀', '#3a9ec8', 'dot'],
    ['海洋', '#2b8fd6', 'dot'],
  ],
  1: [
    ['可再生', '#3d7a4f', 'fill'],
    ['非可再生', '#b23a38', 'fill'],
  ],
  2: [
    ['煤炭', '#3a3029', 'dot'],
    ['油气', '#c9771a', 'dot'],
    ['三稀', '#3a9ec8', 'dot'],
    ['枯竭型城市', '#b23a38', 'dot'],
  ],
  3: [
    ['渔场', '#2b8fd6', 'dot'],
    ['盐场', '#f2f0e6', 'dot'],
    ['油气平台', '#c9771a', 'dot'],
    ['远洋航线', '#2b67a3', 'line'],
  ],
};

const RESOURCE_LABEL_NUDGE: Record<string, { dx: number; dy: number }> = {
  'sx-coal': { dx: 12, dy: -16 },
  'nm-coal': { dx: -62, dy: -8 },
  'nmg-rare': { dx: 10, dy: -14 },
  'sl-oil': { dx: 12, dy: 14 },
  'changlu': { dx: -58, dy: -4 },
  'bohai': { dx: 10, dy: -16 },
};

function readExtra(state: LabEngineState): ResourcesExtra {
  return {
    layer: typeof state.layer === 'string' ? state.layer : 'all',
    categoryFilter: typeof state.categoryFilter === 'string' ? state.categoryFilter : '',
    routeKey: typeof state.routeKey === 'string' ? state.routeKey : '马六甲航线',
    depletionYear: typeof state.depletionYear === 'number' ? state.depletionYear : 2020,
  };
}

/** 3D 场景里的远洋航线走向（上海 → 马六甲方向） */
const ROUTE_PATHS: Record<string, ReadonlyArray<readonly [number, number]>> = {
  马六甲航线: [
    [121.5, 31.2],
    [123.2, 27.0],
    [120.5, 22.4],
    [113.5, 18.6],
    [106.0, 17.3],
    [100.5, 17.1],
  ],
  太平洋航线: [
    [121.5, 31.2],
    [124.5, 28.0],
    [128.0, 24.5],
    [132.0, 21.0],
    [135.0, 18.6],
  ],
};

function SiteMarker({ site, x, y }: { site: ResourceSite; x: number; y: number }) {
  const color =
    site.layer === 'coal' ? '#3a3029' : site.layer === 'oil' ? '#c9771a' : site.layer === 'rare' ? '#3a9ec8' : '#2b8fd6';
  if (site.kind === 'pillar') {
    return (
      <g transform={`translate(${x},${y})`}>
        <rect x={-5} y={-16} width={10} height={16} fill={color} stroke="#fffdf6" strokeWidth={1} />
      </g>
    );
  }
  if (site.kind === 'crystal') {
    return (
      <g transform={`translate(${x},${y})`}>
        <path d="M0,-15 L7,-7 L0,0 L-7,-7 Z" fill={color} stroke="#fffdf6" strokeWidth={1} />
      </g>
    );
  }
  if (site.kind === 'rig' || site.kind === 'platform') {
    return (
      <g transform={`translate(${x},${y})`}>
        <path d="M-6,0 L0,-16 L6,0 Z" fill="none" stroke={color} strokeWidth={1.8} />
        <line x1={-8} y1={0} x2={8} y2={0} stroke={color} strokeWidth={2} />
      </g>
    );
  }
  if (site.kind === 'salt') {
    return <circle cx={x} cy={y - 6} r={5} fill="#f2f0e6" stroke={color} strokeWidth={1.6} />;
  }
  return <circle cx={x} cy={y - 6} r={5.5} fill={color} stroke="#fffdf6" strokeWidth={1.4} />;
}

function PerCapitaPanel() {
  return (
    <div className="cb-panel">
      <h5>总量丰富、人均不足（教材口径，约数）</h5>
      <div className="cb-bars">
        {RESOURCE_TOTALS.map((row) => (
          <div key={row.id} className="cb-bar" style={{ gridTemplateColumns: '58px 1fr 96px' }}>
            <span>{row.name}</span>
            <span style={{ fontSize: 11 }}>{row.total}</span>
            <b>{row.perCapita}</b>
          </div>
        ))}
      </div>
      <p className="cb-hintline">{RESOURCE_TOTALS.map((row) => `${row.name}：${row.world}`).join('；')}。</p>
    </div>
  );
}

function SortGame() {
  const [placed, setPlaced] = useState<Record<string, 'renew' | 'non'>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const unplaced = RESOURCE_SORT_ITEMS.filter((item) => !placed[item.id]);
  const assign = (bin: 'renew' | 'non') => {
    if (!selected) return;
    setPlaced((current) => ({ ...current, [selected]: bin }));
    setSelected(null);
  };
  const correct = RESOURCE_SORT_ITEMS.filter((item) => placed[item.id] && (item.renewable ? 'renew' : 'non') === placed[item.id]).length;
  return (
    <div className="cb-panel">
      <h5>把资源放进“可再生 / 非可再生”的架子（先点资源，再点架子）</h5>
      <div className="cb-sort">
        <div className="cb-sort-row">
          {unplaced.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`cb-chip${selected === item.id ? ' on' : ''}`}
              onClick={() => setSelected(item.id)}
            >
              {item.name}
            </button>
          ))}
          {unplaced.length === 0 ? <span className="cb-hintline">全部放完了，点“重新摆”再来一次。</span> : null}
        </div>
        <div className="cb-bins">
          {(['renew', 'non'] as const).map((bin) => (
            <div
              key={bin}
              className={`cb-bin${selected ? ' on' : ''}`}
              onClick={() => assign(bin)}
              role="button"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') assign(bin);
              }}
            >
              <h6>{bin === 'renew' ? '可再生资源' : '非可再生资源'}</h6>
              <div className="cb-bin-items">
                {RESOURCE_SORT_ITEMS.filter((item) => placed[item.id] === bin).map((item) => {
                  const ok = (item.renewable ? 'renew' : 'non') === bin;
                  return (
                    <span key={item.id} className={`cb-chip ${ok ? 'ok' : 'no'}`} title={item.note}>
                      {item.name}
                    </span>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <div className="cb-sort-row">
          <span className="cb-hintline">
            放对 {correct} / {RESOURCE_SORT_ITEMS.length}。
          </span>
          <button
            type="button"
            className="cb-chip"
            onClick={() => {
              setPlaced({});
              setSelected(null);
            }}
          >
            重新摆
          </button>
        </div>
      </div>
    </div>
  );
}

function CoalPanel({ year }: { year: number }) {
  const max = Math.max(...COAL_RESERVES.map((row) => row.share));
  return (
    <div className="cb-panel">
      <h5>煤炭储量省级分布（示意占比）与枯竭年份</h5>
      <div className="cb-bars">
        {COAL_RESERVES.map((row) => (
          <div key={row.name} className="cb-bar">
            <span>{row.name}</span>
            <i style={{ width: `${(row.share / max) * 100}%`, background: '#3a3029' }} />
            <b>{row.share}%</b>
          </div>
        ))}
      </div>
      <p className="cb-hintline">
        {year} 年：按现在的开采速度，煤柱越来越矮——煤炭是不可再生资源，用一点少一点。
      </p>
    </div>
  );
}

function MarinePanel({ routeKey }: { routeKey: string }) {
  const route = SEA_ROUTES.find((item) => item.key === routeKey);
  return (
    <div className="cb-panel">
      <h5>从近海走向远洋</h5>
      <p className="cb-hintline">
        近海：舟山渔场、渤海渔场、北部湾渔场；长芦盐场是我国最大的盐场；南海油气平台。
      </p>
      <p className="cb-hintline">
        远洋：{route && route.key ? `${route.name}——${route.note}` : '当前不显示远洋航线'}。
      </p>
    </div>
  );
}

export default function ResourcesLab() {
  const read = useCallback((state: LabEngineState) => readExtra(state), []);
  const { state, engine, engineApi, extra, patch, reset, paused2d } = useChinaLab<ResourcesExtra>({
    page,
    steps: STEPS,
    views: VIEWS,
    initial: INITIAL_EXTRA,
    stepDefaults: STEP_DEFAULTS,
    stepViews: STEP_VIEWS,
    read,
    onPlay: () => {
      const order = ['all', 'coal', 'oil', 'rare', 'marine'];
      const next = order[(order.indexOf(extra.layer) + 1) % order.length];
      patch({ layer: next, categoryFilter: next === 'all' ? '' : next });
    },
  });

  const [focusId, setFocusId] = useState<string | null>(null);
  const focus = useMemo(() => RESOURCE_SITES.find((site) => site.id === focusId) ?? null, [focusId]);
  const visible = useMemo(
    () => RESOURCE_SITES.filter((site) => extra.layer === 'all' || site.layer === extra.layer),
    [extra.layer],
  );
  const activeRoute = ROUTE_PATHS[extra.routeKey] ?? [];
  const routeVisible =
    activeRoute.length > 1 && (extra.layer === 'all' || extra.layer === 'marine');
  const layerInfo = RESOURCE_LAYER_INFO.find((item) => item.key === extra.layer) ?? RESOURCE_LAYER_INFO[0];

  const setLayer = useCallback(
    (layer: string) => {
      patch({ layer, categoryFilter: layer === 'all' ? '' : layer });
    },
    [patch],
  );

  const bridge = useMemo<LabEngine3DBridge<LabEngineState>>(
    () => ({
      ...engine,
      get state() {
        return engine.state;
      },
      pickAt3d(_lon, _lat, hitId) {
        if (hitId) setFocusId(hitId);
      },
    }),
    [engine],
  );

  const stage = (
    <StageShell>
      <MapWrap
        legend={<MapLegend items={LEGENDS[state.step] ?? LEGENDS[0]} />}
        readout={
          <MapReadout
            title={layerInfo.name}
            value={focus ? focus.name : `${visible.length} 处`}
            sub={focus ? focus.note : layerInfo.note}
          />
        }
      >
        <ChinaMap
          onPick={(lon, lat) => {
            let best: { id: string; dist: number } | null = null;
            for (const site of RESOURCE_SITES) {
              const dist = Math.hypot(site.lon - lon, site.lat - lat);
              if (!best || dist < best.dist) best = { id: site.id, dist };
            }
            if (best && best.dist < 3.5) setFocusId(best.id);
          }}
          paused={paused2d}
        >
          {({ proj: p }) => (
            <>
              {routeVisible ? (
                <path
                  d={activeRoute.map(([lon, lat], i) => `${i === 0 ? 'M' : 'L'}${p.x(lon).toFixed(1)},${p.y(lat).toFixed(1)}`).join('')}
                  fill="none"
                  stroke="#2b67a3"
                  strokeWidth={2.4}
                  strokeDasharray="8 5"
                />
              ) : null}
              {visible.map((site) => {
                const nudge = RESOURCE_LABEL_NUDGE[site.id] ?? { dx: 8, dy: -6 };
                return (
                <g key={site.id}>
                  <SiteMarker site={site} x={p.x(site.lon)} y={p.y(site.lat)} />
                  <text className="cb-city-label" x={p.x(site.lon) + nudge.dx} y={p.y(site.lat) + nudge.dy}>
                    {site.name}
                  </text>
                  {focus?.id === site.id ? (
                    <circle cx={p.x(site.lon)} cy={p.y(site.lat) - 7} r={14} fill="none" stroke="#b23a38" strokeWidth={1.6} />
                  ) : null}
                </g>
              );})}
              {state.step === 2
                ? DEPLETION_CITIES.map((city) => (
                    <g key={city.name}>
                      <circle cx={p.x(city.lon)} cy={p.y(city.lat)} r={4} fill="#b23a38" stroke="#fffdf6" strokeWidth={1.2} />
                      <text className="cb-note" x={p.x(city.lon) + 6} y={p.y(city.lat) + 12}>
                        {city.name}（资源枯竭型）
                      </text>
                    </g>
                  ))
                : null}
            </>
          )}
        </ChinaMap>
      </MapWrap>
      {state.step === 0 ? <PerCapitaPanel /> : null}
      {state.step === 1 ? <SortGame /> : null}
      {state.step === 2 ? <CoalPanel year={extra.depletionYear} /> : null}
      {state.step === 3 ? <MarinePanel routeKey={extra.routeKey} /> : null}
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
        <ControlSection title="资源图层" note="与 3D 同步">
          <PresetPills
            items={RESOURCE_LAYER_INFO.map((item) => ({ key: item.key, label: item.name }))}
            active={extra.layer}
            onSelect={setLayer}
          />
          <p className="cb-hintline">{layerInfo.title}——{layerInfo.note}。</p>
        </ControlSection>

        {state.step === 2 ? (
          <ControlSection title="开采年份" note="煤柱随年份变矮">
            <TickSlider
              label="年份"
              value={extra.depletionYear}
              min={1980}
              max={2060}
              step={5}
              unit="年"
              onChange={(value) => patch({ depletionYear: value })}
            />
            <p className="cb-hintline">煤、石油、天然气用一点少一点，要节约和综合利用。</p>
          </ControlSection>
        ) : null}

        {state.step === 3 ? (
          <ControlSection title="远洋航线" note="从近海走向远洋">
            <PresetPills
              items={SEA_ROUTES.map((route) => ({ key: route.key, label: route.name }))}
              active={extra.routeKey}
              onSelect={(key) => patch({ routeKey: key })}
            />
          </ControlSection>
        ) : null}

        <div className="n-readouts">
          <Readout label="图层" value={layerInfo.name} tone="blue" />
          <Readout label="站点" value={focus ? focus.name : '点地图'} tone="red" />
          <Readout label="开采年份" value={extra.depletionYear} unit="年" tone="amber" />
        </div>

        <ChinaNotesTail
          page={page}
          steps={STEPS}
          step={state.step}
          onStep={engineApi.setStep}
          think={<ThinkBlock page={page} extra="自然资源总量丰富，但我国有 14 亿多人口，一平均就远低于世界人均水平；矿产用一点少一点，所以要开源节流、循环利用。" />}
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
      onTogglePlay={() => {
        const order = ['all', 'coal', 'oil', 'rare', 'marine'];
        const next = order[(order.indexOf(extra.layer) + 1) % order.length];
        setLayer(next);
      }}
      playActive={false}
      playLabels={['下一图层', '下一图层']}
      onToggleTeacher={() => (state.teachVisible ? engine.closeTeacher() : engineApi.showTeacher())}
      stage={stage}
      notes={notes}
      legend={LEGENDS[state.step] ?? LEGENDS[0]}
      zoomTitle="自然资源 · 分布与人均"
    />
  );
}
