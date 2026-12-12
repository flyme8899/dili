/**
 * 8a-14 `/industry` 工业 · 从矿石到大国重器（2D/D3 中国工业地图 + 3D 剧场联动）
 *
 * 4 个知识点步骤：
 *  1. 工业生产链（开采 → 加工 → 再加工）与「洋钉洋油洋火」历史；
 *  2. 世界第一制造大国、世界领先产品与大国重器图鉴；
 *  3. 东部沿海 + 长江沿线约占全国工业增加值 80% 的分布图 + 新工厂选址决策器；
 *  4. 「东数西算」八大算力枢纽与低碳转型。
 *
 * 3D 联动字段（与 src/scenes3d/8a/industry.ts 完全一致）：
 *  beltFilter / factorySite / showEastDataWest / lowCarbonYear / heavyEquipId；机位 china / coastal / eastDataWest / 厂址。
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
  KeyValue,
  MapLabel,
  NoteBox,
  PointLabel,
  SparkChart,
  useChinaProjection,
  useClock,
} from './_chinaSharedC';
import {
  EDW_HUBS,
  EDW_LINKS,
  HEAVY_EQUIP,
  INDUSTRIAL_BASES,
  INDUSTRY_CHAINS,
  INDUSTRY_HISTORY,
  INDUSTRY_SITES,
  MANUFACTURING_SHARE,
  SITE_CHOICES,
  TOP_PRODUCTS,
  lowCarbonAt,
  type BeltKey,
  type IndustrySite,
} from '@/data/geo/chinaEconomy';

const page = pageBySlug.get('industry')!;

const STEPS = ['工业生产链', '制造大国', '沿海与长江沿线', '东数西算'] as const;
const VIEWS: TheaterViewOption[] = [
  ['china', '全景', '全景'],
  ['coastal', '东部沿海', '沿海'],
  ['eastDataWest', '东数西算', '东数'],
  ['site', '选中厂址', '厂址'],
];
const VIEW_KEYS = VIEWS.map(([key]) => key);

type BeltFilter = 'all' | 'coastal' | BeltKey;

interface IndustryExtra {
  beltFilter: BeltFilter;
  factorySite: string;
  showEastDataWest: boolean;
  lowCarbonYear: number;
  heavyEquipId: string;
  chainKey: 'steel' | 'oil';
  chainStep: number;
  historyYear: number;
  siteChoice: 'port' | 'city' | 'university';
}

const INITIAL_EXTRA: IndustryExtra = {
  beltFilter: 'all',
  factorySite: '',
  showEastDataWest: true,
  lowCarbonYear: 2020,
  heavyEquipId: 'c919',
  chainKey: 'steel',
  chainStep: 0,
  historyYear: 2023,
  siteChoice: 'port',
};

const STEP_DEFAULTS: Record<number, Partial<IndustryExtra> & { view?: string }> = {
  0: { beltFilter: 'all', chainKey: 'steel', chainStep: 0, historyYear: 2023, showEastDataWest: false, view: 'china' },
  1: { beltFilter: 'all', heavyEquipId: 'c919', showEastDataWest: false, view: 'china' },
  2: { beltFilter: 'coastal', factorySite: '', showEastDataWest: false, siteChoice: 'port', view: 'coastal' },
  3: { showEastDataWest: true, lowCarbonYear: 2020, beltFilter: 'all', view: 'eastDataWest' },
};

const LEGENDS: Record<number, ReadonlyArray<LegendItem>> = {
  0: [
    ['开采', '#8a6a4a', 'dot'],
    ['加工', '#2b67a3', 'dot'],
    ['再加工', '#3d7a4f', 'dot'],
  ],
  1: [
    ['大国重器', '#b23a38', 'dot'],
    ['工业城市', '#2b67a3', 'dot'],
  ],
  2: [
    ['东部沿海', '#2b67a3', 'fill'],
    ['长江沿线', '#2b7471', 'fill'],
    ['港口 / 工厂 / 科技园', '#c45c2a', 'dot'],
  ],
  3: [
    ['东部枢纽', '#5aa0ff', 'dot'],
    ['西部枢纽', '#7dffb0', 'dot'],
    ['风光基地', '#e5b45a', 'fill'],
  ],
};

const LEAD: readonly string[] = [
  '工业生产一般包括开采、加工、再加工三个环节：一条条产业链把矿山、油田和工厂连在一起。',
  '我国已成为门类齐全的世界第一工业制造大国，超过 40% 的主要工业产品产量居世界第一。',
  '东部沿海地区和长江沿线地区工业增加值合计约占全国的 80%，重要工业城市集中分布在这里。',
  '“东数西算”把东部算力需求引导到西部清洁能源富集地区，工业正加快向高端化、智能化、绿色低碳转型。',
];

const BELT_FILTERS: readonly { readonly key: BeltFilter; readonly label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'coastal', label: '东部沿海' },
  { key: 'liaozhongnan', label: '辽中南' },
  { key: 'jingjintang', label: '京津唐' },
  { key: 'huninghang', label: '沪宁杭' },
  { key: 'zhusanjiao', label: '珠三角' },
  { key: 'changjiang', label: '长江沿线' },
];

const BELT_CENTERS: Record<BeltKey, readonly [number, number]> = {
  liaozhongnan: [122.6, 40.4],
  jingjintang: [117.4, 39.5],
  huninghang: [120.6, 30.8],
  zhusanjiao: [113.7, 22.9],
  changjiang: [112.0, 30.2],
  west: [104.0, 36.0],
};

const BASE_LABEL_DY: Record<BeltKey, number> = {
  liaozhongnan: -46,
  jingjintang: -52,
  huninghang: -50,
  zhusanjiao: 38,
  changjiang: -38,
  west: -34,
};

const SITE_LABEL_DY: Record<string, number> = {
  beijing: -16,
  tianjin: 14,
  tangshan: -14,
  shanghai: -18,
  suzhou: 16,
  hangzhou: 18,
  ningbo: 16,
  nanjing: -16,
  guangzhou: -15,
  dongguan: 14,
  shenzhen: -17,
  dalian: -13,
  shenyang: 14,
};

const SITE_LABEL_DX: Record<string, number> = {
  shanghai: 40,
  suzhou: -46,
  hangzhou: -34,
  ningbo: 36,
  nanjing: -30,
};

const EDW_LABEL_DY: Record<string, number> = {
  jingjinji: -24,
  csj: 24,
  yuegangao: 26,
  lucheng: -24,
  neimeng: -24,
  guizhou: 24,
  gansu: -24,
  ningxia: -24,
};

function siteVisible(site: IndustrySite, filter: BeltFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'coastal') return site.belt !== 'changjiang' && site.belt !== 'west';
  return site.belt === filter;
}

function siteColor(kind: IndustrySite['kind']): string {
  if (kind === 'port') return '#c45c2a';
  if (kind === 'tech') return '#5aa0ff';
  if (kind === 'energy') return '#3d7a4f';
  return '#8a7a6a';
}

function readExtra(state: LabEngineState): IndustryExtra {
  const filter = state.beltFilter;
  const chain = state.chainKey;
  const choice = state.siteChoice;
  return {
    beltFilter:
      filter === 'coastal' ||
      filter === 'liaozhongnan' ||
      filter === 'jingjintang' ||
      filter === 'huninghang' ||
      filter === 'zhusanjiao' ||
      filter === 'changjiang' ||
      filter === 'west'
        ? filter
        : 'all',
    factorySite: typeof state.factorySite === 'string' ? state.factorySite : '',
    showEastDataWest: typeof state.showEastDataWest === 'boolean' ? state.showEastDataWest : true,
    lowCarbonYear: typeof state.lowCarbonYear === 'number' ? Math.max(2000, Math.min(2025, Math.round(state.lowCarbonYear))) : 2020,
    heavyEquipId: HEAVY_EQUIP.some((item) => item.key === state.heavyEquipId) ? String(state.heavyEquipId) : 'c919',
    chainKey: chain === 'oil' ? 'oil' : 'steel',
    chainStep: typeof state.chainStep === 'number' ? Math.max(0, Math.min(2, Math.round(state.chainStep))) : 0,
    historyYear: typeof state.historyYear === 'number' ? Math.max(1861, Math.min(2023, Math.round(state.historyYear))) : 2023,
    siteChoice: choice === 'city' || choice === 'university' ? choice : 'port',
  };
}

/** 工业链示意（SVG 卡片） */
function ChainDiagram({ chainKey, step }: { chainKey: 'steel' | 'oil'; step: number }) {
  const chain = INDUSTRY_CHAINS.find((item) => item.key === chainKey) ?? INDUSTRY_CHAINS[0];
  const w = 330;
  const h = 132;
  return (
    <g className="cn8c-chain">
      <rect x="0" y="0" width={w} height={h} rx="10" fill="#fffdf6" stroke="#8a7c68" strokeWidth="1" />
      <text x="14" y="22" fontSize="12" fill="#2f261e" fontFamily='"Noto Serif SC", serif'>
        {chain.name}：开采 → 加工 → 再加工
      </text>
      {chain.stages.map((stage, index) => {
        const x = 14 + index * 104;
        const on = index === step;
        return (
          <g key={stage.name}>
            <rect
              x={x}
              y="34"
              width="92"
              height="60"
              rx="8"
              fill={on ? '#2b67a3' : '#f1eadb'}
              stroke={on ? '#1a4a78' : '#8a7c68'}
              strokeWidth="1.2"
            />
            <text x={x + 46} y="54" textAnchor="middle" fontSize="12" fill={on ? '#fff' : '#2f261e'} fontFamily='"Noto Serif SC", serif'>
              {stage.name}
            </text>
            <text x={x + 46} y="70" textAnchor="middle" fontSize="9.5" fill={on ? '#e8f0f8' : '#4a3f34'} fontFamily='"Noto Serif SC", serif'>
              {stage.products}
            </text>
            <text x={x + 46} y="86" textAnchor="middle" fontSize="8.5" fill={on ? '#d8e4f0' : '#6f6150'} fontFamily='"Noto Serif SC", serif'>
              {stage.place}
            </text>
            {index < chain.stages.length - 1 ? (
              <path d={`M${x + 94},64 L${x + 102},64`} stroke="#8a7c68" strokeWidth="2" markerEnd="url(#cn8c-arrow)" />
            ) : null}
          </g>
        );
      })}
      <text x="14" y="116" fontSize="10" fill="#6f6150" fontFamily='"Noto Serif SC", serif'>
        越往后，技术含量越高，附加值越大
      </text>
    </g>
  );
}

export default function IndustryLab() {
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
  const patch = useCallback((partial: Partial<IndustryExtra>) => {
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.step, state.resetSeq]);

  const reset = useCallback(() => {
    engine.reset();
    setZoomOpen(false);
    setThinkOpen(false);
  }, [engine]);

  const handlePick = useCallback(
    (lon: number, lat: number, hitId?: string) => {
      if (hitId && INDUSTRY_SITES.some((site) => site.key === hitId)) {
        engine.patchState?.({ factorySite: hitId });
        engine.setView('site');
        return;
      }
      let best: IndustrySite | null = null;
      let bestDist = 2.4;
      for (const site of INDUSTRY_SITES) {
        const d = Math.hypot(site.lon - lon, site.lat - lat);
        if (d < bestDist) {
          bestDist = d;
          best = site;
        }
      }
      if (best) {
        engine.patchState?.({ factorySite: best.key });
        engine.setView('site');
      }
    },
    [engine],
  );

  const bridge = useMemo<LabEngine3DBridge<LabEngineState>>(
    () => ({
      ...engineApi.engine,
      get state() {
        return engineApi.engine.state;
      },
      pickAt3d(lon, lat, hitId) {
        handlePick(lon, lat, hitId);
      },
    }),
    [engineApi.engine, handlePick],
  );

  const displayState = useMemo(() => ({ ...state, legend: LEGENDS[state.step] ?? LEGENDS[0] }), [state]);

  const selectedSite = INDUSTRY_SITES.find((site) => site.key === extra.factorySite) ?? null;
  const equip = HEAVY_EQUIP.find((item) => item.key === extra.heavyEquipId) ?? HEAVY_EQUIP[0];
  const choice = SITE_CHOICES.find((item) => item.key === extra.siteChoice) ?? SITE_CHOICES[0];
  const carbon = lowCarbonAt(extra.lowCarbonYear);
  const historyItem =
    [...INDUSTRY_HISTORY].reverse().find((item) => item.year <= extra.historyYear) ?? INDUSTRY_HISTORY[0];

  const stage = (
    <>
      <ChinaStage proj={proj} paused={paused2d} onPick={(lon, lat) => handlePick(lon, lat)}>
        <defs>
          <marker id="cn8c-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="#8a7c68" />
          </marker>
        </defs>

        {/* 工业基地范围 */}
        {INDUSTRIAL_BASES.map((base) => {
          const [lon, lat] = BELT_CENTERS[base.key];
          const [x, y] = proj.xy(lon, lat);
          const on = extra.beltFilter === 'all' || extra.beltFilter === base.key || (extra.beltFilter === 'coastal' && base.key !== 'changjiang');
          return (
            <g key={base.key} opacity={on ? 1 : 0.25}>
              <ellipse cx={x} cy={y} rx="44" ry="30" fill={base.color} opacity="0.16" stroke={base.color} strokeWidth="1.4" strokeDasharray="6 4" />
              <MapLabel x={x} y={y} text={base.name} color={base.color} size={10.5} anchor="middle" dy={BASE_LABEL_DY[base.key]} weight={700} />
            </g>
          );
        })}

        {/* 东数西算枢纽与数据弧 */}
        {extra.showEastDataWest ? (
          <g className="cn8c-edw">
            {EDW_LINKS.map(([a, b]) => {
              const from = EDW_HUBS.find((hub) => hub.key === a);
              const to = EDW_HUBS.find((hub) => hub.key === b);
              if (!from || !to) return null;
              const [x1, y1] = proj.xy(from.lon, from.lat);
              const [x2, y2] = proj.xy(to.lon, to.lat);
              const mx = (x1 + x2) / 2;
              const my = (y1 + y2) / 2 - Math.hypot(x2 - x1, y2 - y1) * 0.18;
              return (
                <path
                  key={`${a}-${b}`}
                  d={`M${x1.toFixed(1)},${y1.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`}
                  fill="none"
                  stroke="#5ec8ff"
                  strokeWidth="1.8"
                  className="cn8c-flow"
                  opacity={0.55 + 0.35 * Math.sin(clock * 2 + a.length)}
                />
              );
            })}
            {EDW_HUBS.map((hub) => (
              <PointLabel
                key={hub.key}
                proj={proj}
                lon={hub.lon}
                lat={hub.lat}
                text={hub.name}
                color={hub.east ? '#2b67a3' : '#1f7a4a'}
                dot={hub.east ? '#5aa0ff' : '#7dffb0'}
                size={10}
                dy={EDW_LABEL_DY[hub.key] ?? -8}
              />
            ))}
          </g>
        ) : null}

        {/* 工业城市 */}
        {INDUSTRY_SITES.map((site) => {
          if (!siteVisible(site, extra.beltFilter)) return null;
          const on = site.key === extra.factorySite;
          return (
            <PointLabel
              key={site.key}
              proj={proj}
              lon={site.lon}
              lat={site.lat}
              text={site.name}
              color={on ? '#b23a38' : '#2f261e'}
              dot={siteColor(site.kind)}
              size={on ? 12 : 10}
              dy={SITE_LABEL_DY[site.key] ?? -7}
              dx={SITE_LABEL_DX[site.key] ?? 0}
              active={on}
              onClick={() => handlePick(site.lon, site.lat, site.key)}
            />
          );
        })}

        {/* 步骤 0：工业链卡片 */}
        {state.step === 0 ? (
          <g transform={`translate(${proj.frame.x0 + 8}, ${proj.frame.y0 + 8})`}>
            <ChainDiagram chainKey={extra.chainKey} step={extra.chainStep} />
          </g>
        ) : null}

        {/* 步骤 1：大国重器卡片 */}
        {state.step === 1 ? (
          <g transform={`translate(${proj.frame.x0 + 8}, ${proj.frame.y0 + 8})`}>
            <rect x="0" y="0" width="270" height="96" rx="10" fill="#fffdf6" stroke="#8a7c68" />
            <text x="14" y="24" fontSize="13" fill="#b23a38" fontFamily='"Noto Serif SC", serif'>
              {equip.name}
            </text>
            <text x="14" y="42" fontSize="10.5" fill="#6f6150" fontFamily='"Noto Serif SC", serif'>
              {equip.year} · {equip.tag}
            </text>
            <text x="14" y="62" fontSize="10.5" fill="#2f261e" fontFamily='"Noto Serif SC", serif'>
              {equip.fact.slice(0, 22)}
            </text>
            <text x="14" y="78" fontSize="10.5" fill="#2f261e" fontFamily='"Noto Serif SC", serif'>
              {equip.fact.slice(22, 44)}
            </text>
          </g>
        ) : null}

        {/* 步骤 3：低碳年份角标 */}
        {state.step === 3 ? (
          <g>
            <rect x={proj.frame.x0 + 6} y={proj.frame.y0 + 6} width="190" height="52" rx="8" fill="#fffdf6" stroke="#8a7c68" opacity="0.94" />
            <text x={proj.frame.x0 + 16} y={proj.frame.y0 + 24} fontSize="11.5" fill="#2f261e" fontFamily='"Noto Serif SC", serif'>
              {extra.lowCarbonYear} 年 · 单位 GDP 能耗 {carbon.energy}
            </text>
            <text x={proj.frame.x0 + 16} y={proj.frame.y0 + 41} fontSize="10.5" fill="#3d7a4f" fontFamily='"Noto Serif SC", serif'>
              非化石能源占比 {carbon.clean}%（2005 = 100，示意）
            </text>
          </g>
        ) : null}
      </ChinaStage>
    </>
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
          <ControlSection title="工业生产链" note="切换链条与环节">
            <PresetPills
              items={INDUSTRY_CHAINS.map((chain) => ({ key: chain.key, label: chain.name }))}
              active={extra.chainKey}
              onSelect={(key) => patch({ chainKey: key as IndustryExtra['chainKey'] })}
            />
            <PresetPills
              items={[
                { key: '0', label: '开采' },
                { key: '1', label: '加工' },
                { key: '2', label: '再加工' },
              ]}
              active={String(extra.chainStep)}
              onSelect={(key) => patch({ chainStep: Number(key) })}
            />
            <TickSlider
              label="历史年份"
              value={extra.historyYear}
              min={1861}
              max={2023}
              step={1}
              unit=" 年"
              onChange={(value) => patch({ historyYear: value })}
            />
            <NoteBox title={`${historyItem.year} · ${historyItem.title}`}>{historyItem.detail}</NoteBox>
            <NoteBox title="洋钉、洋油、洋火">
              新中国成立初期，我国工业基础薄弱，连钉子、煤油、火柴都要进口；今天我国已成为世界第一工业制造大国。
            </NoteBox>
          </ControlSection>
        ) : null}

        {state.step === 1 ? (
          <>
            <ControlSection title="制造业占全球比重" note="示意">
              <SparkChart
                data={MANUFACTURING_SHARE.map((item) => ({ label: String(item.year), value: item.share }))}
                color="#2b67a3"
                unit="%"
                highlightIndex={MANUFACTURING_SHARE.length - 1}
              />
              <NoteBox tone="ok" title="世界领先产品">
                {TOP_PRODUCTS.map((item) => (
                  <div key={item.name}>
                    · <b>{item.name}</b>：{item.note}
                  </div>
                ))}
              </NoteBox>
            </ControlSection>
            <ControlSection title="大国重器图鉴" note="点选切换">
              <PresetPills
                items={HEAVY_EQUIP.map((item) => ({ key: item.key, label: item.name }))}
                active={extra.heavyEquipId}
                onSelect={(key) => patch({ heavyEquipId: key })}
              />
              <KeyValue
                items={[
                  ['名称', equip.name],
                  ['时间', equip.year],
                  ['领域', equip.tag],
                  ['意义', equip.fact],
                ]}
              />
            </ControlSection>
          </>
        ) : null}

        {state.step === 2 ? (
          <>
            <ControlSection title="工业分布" note="东部沿海 + 长江沿线约占 80%">
              <PresetPills
                items={BELT_FILTERS.map((item) => ({ key: item.key, label: item.label }))}
                active={extra.beltFilter}
                onSelect={(key) => patch({ beltFilter: key as BeltFilter })}
              />
              {INDUSTRIAL_BASES.filter((base) => extra.beltFilter === 'all' || extra.beltFilter === base.key || (extra.beltFilter === 'coastal' && base.key !== 'changjiang')).map(
                (base) => (
                  <NoteBox key={base.key} title={base.name}>
                    中心：{base.centers}；特点：{base.feature}；优势：{base.advantage}；限制：{base.limit}
                  </NoteBox>
                ),
              )}
            </ControlSection>
            <ControlSection title="新工厂选址决策器" note="三种方案比一比">
              <PresetPills
                items={SITE_CHOICES.map((item) => ({ key: item.key, label: item.name }))}
                active={extra.siteChoice}
                onSelect={(key) => patch({ siteChoice: key as IndustryExtra['siteChoice'] })}
              />
              <KeyValue
                items={[
                  ['好处', choice.benefit],
                  ['代价', choice.cost],
                ]}
              />
              <NoteBox title="结论">
                选址要看企业类型：外向型大进大出的企业靠近港口；劳动密集型企业靠近城市；高新技术产业靠近高校和科研院所。
              </NoteBox>
              {selectedSite ? (
                <NoteBox tone="ok" title={`选中：${selectedSite.name}`}>
                  {selectedSite.note}
                </NoteBox>
              ) : (
                <p className="cn8c-hint">点地图上的城市可以选中厂址，3D 剧场会飞过去。</p>
              )}
            </ControlSection>
          </>
        ) : null}

        {state.step === 3 ? (
          <ControlSection title="东数西算与低碳转型" note="拖年份看变化">
            <ToggleSwitch
              checked={extra.showEastDataWest}
              onChange={(checked) => patch({ showEastDataWest: checked })}
              label="显示八大算力枢纽"
              hint="东部枢纽处理实时需求，西部枢纽承接后台算力"
            />
            <TickSlider
              label="年份"
              value={extra.lowCarbonYear}
              min={2000}
              max={2025}
              step={1}
              unit=" 年"
              onChange={(value) => patch({ lowCarbonYear: value })}
            />
            <BarList
              data={[
                { key: 'energy', label: '单位 GDP 能耗', value: carbon.energy, color: '#c9a24a', note: '以 2005 年为 100' },
                { key: 'clean', label: '非化石能源占比', value: carbon.clean, color: '#3d7a4f', note: '风、光、水、核等' },
              ]}
            />
            <NoteBox title="东数西算">
              东部算力需求大但能源紧张；西部清洁能源丰富、气候凉爽，适合建大型数据中心。八大枢纽把“数据”送到“绿电”身边。
            </NoteBox>
          </ControlSection>
        ) : null}

        <div className="n-readouts">
          <Readout label="工业基地" value={BELT_FILTERS.find((item) => item.key === extra.beltFilter)?.label ?? '全部'} tone="red" />
          <Readout label="选中厂址" value={selectedSite ? selectedSite.name : '未选'} tone="blue" />
          <Readout label="低碳年份" value={extra.lowCarbonYear} unit=" 年" tone="green" />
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
                工业分布跟着资源、交通、市场、技术走：沿海和沿江交通便利、人口稠密、市场大，所以工业最集中。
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
