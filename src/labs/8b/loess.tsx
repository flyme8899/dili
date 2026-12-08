/**
 * `/loess` 黄土高原 · 千沟万壑（八年级下册 8b-04）。
 *
 * 2D 书页：
 * - 步骤 0「四至与民俗」：黄土高原范围、窑洞与安塞腰鼓等民俗；
 * - 步骤 1「塬梁峁川」：四种地貌识别（landformType）；
 * - 步骤 2「水土流失模拟」：暴雨强度 / 植被覆盖 / 梯田 / 打坝淤地 → 径流与含沙量；
 * - 步骤 3「植被变绿」：MODIS 2000—2024 时间轴 + 绥德 / 洛川小流域对比。
 *
 * 3D 联动（src/scenes3d/8b/loess.ts）：basinSite / landformType / rainIntensity / vegCover /
 * hasTerrace / hasCheckDam / modisYear，视角 plateau / basin。
 */
import { useCallback, useMemo, useRef } from 'react';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { pageBySlug } from '@/data/catalog';
import { YELLOW_LINE, isInChina } from '@/data/geo/chinaBase';
import { chinaElevM } from '@/data/geo/chinaClimate';
import {
  LOESS_BASINS,
  LOESS_BASIN_BY_KEY,
  LOESS_BOUNDS,
  LOESS_EVIDENCE,
  LOESS_EXTENT,
  LOESS_FOLK,
  LOESS_LANDFORMS,
  MODIS_YEARS,
  NORTH_CITY_BY_KEY,
  loessGreen,
  loessSilt,
  type BasinKey,
  type LoessLandformKey,
} from '@/data/geo/chinaRegionsNorth';
import type { LabEngineState } from '../shared/useLabEngine';
import {
  BLUE,
  ChinaLabShell,
  ChinaRaster,
  ChinaStage,
  DotLabel,
  INK,
  LandLayer,
  MiniBars,
  NotesBody,
  NotesHead,
  Panel,
  PathLayer,
  RED,
  RegionMapFrame,
  SOFT,
  clamp,
  createRegionProjection,
  numOf,
  boolOf,
  strOf,
  useChinaLesson,
  usePlayDriver,
  type RasterColor,
} from './_china8bSharedA';

const page = pageBySlug.get('loess')!;

const STEPS = ['四至与民俗', '塬梁峁川', '水土流失模拟', '植被变绿'] as const;

const VIEWS: readonly TheaterViewOption[] = [
  ['plateau', '黄土高原', '高原'],
  ['basin', '小流域沙盘', '沙盘'],
];

interface LoessExtra {
  basinSite: string;
  landformType: string;
  rainIntensity: number;
  vegCover: number;
  hasTerrace: boolean;
  hasCheckDam: boolean;
  modisYear: number;
}

const INITIAL_EXTRA: LoessExtra = {
  basinSite: 'plateau',
  landformType: 'all',
  rainIntensity: 0,
  vegCover: 0.35,
  hasTerrace: false,
  hasCheckDam: false,
  modisYear: 2012,
};

const STEP_DEFAULTS: Record<number, Partial<LoessExtra> & { view?: string }> = {
  0: { view: 'plateau', basinSite: 'plateau', landformType: 'all', rainIntensity: 0 },
  1: { view: 'plateau', basinSite: 'plateau', landformType: 'all', rainIntensity: 0 },
  2: { view: 'basin', basinSite: 'suide', landformType: 'all', rainIntensity: 0.6, vegCover: 0.35, hasTerrace: false, hasCheckDam: false },
  3: { view: 'plateau', basinSite: 'plateau', rainIntensity: 0, modisYear: 2012 },
};

const LEADS = [
  '黄土高原是世界上面积最大的黄土堆积区，东起太行山，西至乌鞘岭，南连秦岭，北抵长城。',
  '流水把黄土切割成塬、梁、峁、川四种地貌：塬是平坦的高原面，梁是长条岭，峁是孤立的黄土丘，川是沟谷底部的平地。',
  '这里植被少、土质疏松、夏季多暴雨，水土流失严重；植树种草、修梯田、打坝淤地可以明显减少泥沙。',
  '2000 年以来，黄土高原植被覆盖度持续上升，绥德、洛川等小流域的侵蚀强度明显下降。',
];

const LEGENDS: Record<number, ReadonlyArray<LegendItem>> = {
  0: [
    ['黄土', '#c8a868', 'fill'],
    ['黄河', '#2b67a3', 'line'],
    ['四至界线', '#b23a38', 'dash'],
  ],
  1: [
    ['塬', '#c8a868', 'dot'],
    ['梁', '#b08a48', 'dot'],
    ['峁', '#8a6a38', 'dot'],
    ['川', '#3d7a4f', 'dot'],
  ],
  2: [
    ['植被', '#6a9860', 'fill'],
    ['梯田', '#9a8868', 'fill'],
    ['淤地坝', '#8a7868', 'fill'],
    ['径流含沙', '#8a6838', 'line'],
  ],
  3: [
    ['2000 年', '#c8a868', 'fill'],
    ['2024 年', '#6a9860', 'fill'],
    ['小流域', '#2b67a3', 'dot'],
  ],
};

const LANDFORM_COLORS: Record<string, string> = {
  yuan: '#c8a868',
  liang: '#b08a48',
  mao: '#8a6a38',
  chuan: '#3d7a4f',
};

function readExtra(state: LabEngineState): LoessExtra {
  return {
    basinSite: strOf(state, 'basinSite', 'suide'),
    landformType: strOf(state, 'landformType', 'all'),
    rainIntensity: clamp(numOf(state, 'rainIntensity', 0), 0, 1),
    vegCover: clamp(numOf(state, 'vegCover', 0.35), 0, 1),
    hasTerrace: boolOf(state, 'hasTerrace', false),
    hasCheckDam: boolOf(state, 'hasCheckDam', false),
    modisYear: clamp(Math.round(numOf(state, 'modisYear', 2012)), 2000, 2024),
  };
}

const LOESS_RGB: readonly [number, number, number] = [200, 168, 104];
const GREEN_RGB: readonly [number, number, number] = [106, 152, 96];
const SEA_RGB: readonly [number, number, number] = [180, 207, 218];

/** 小流域沙盘（与 3D basinRoot 对应） */
function BasinSandbox({ extra }: { extra: LoessExtra }) {
  const W = 860;
  const H = 240;
  const site = (extra.basinSite === 'luochuan' ? 'luochuan' : 'suide') as BasinKey;
  const basin = LOESS_BASIN_BY_KEY.get(site) ?? LOESS_BASINS[0];
  const result = loessSilt(extra.rainIntensity, extra.vegCover, extra.hasTerrace, extra.hasCheckDam);
  const green = extra.vegCover;
  const mud = clamp(result.silt, 0, 1);
  const mudColor = `hsl(${28 - mud * 10}, ${45 + mud * 10}%, ${52 - mud * 24}%)`;

  return (
    <svg className="cn8b-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="小流域水土流失沙盘">
      <rect x={0} y={0} width={W} height={H} fill="#fffdf6" opacity="0.6" rx="6" />
      {/* 坡面 */}
      <path d={`M60,${H - 30} L60,60 L${W - 60},${H - 30} Z`} fill="#b89868" stroke="#6b5a44" strokeWidth="1" />
      {/* 植被 */}
      {Array.from({ length: Math.round(green * 26) }, (_, i) => {
        const x = 90 + ((i * 53) % 640);
        const y = 78 + ((i * 37) % 110);
        return <circle key={i} cx={x} cy={y} r={5 + (i % 3)} fill="#6a9860" opacity={0.85} />;
      })}
      {/* 梯田 */}
      {extra.hasTerrace
        ? Array.from({ length: 5 }, (_, i) => (
            <rect key={i} x={120 + i * 110} y={110 + i * 16} width={100} height={10} fill="#9a8868" stroke="#6b5a44" strokeWidth="0.6" />
          ))
        : null}
      {/* 淤地坝 */}
      {extra.hasCheckDam ? (
        <g>
          <rect x={W - 150} y={92} width={26} height={96} fill="#8a7868" stroke="#5a4a3a" strokeWidth="0.8" />
          <text x={W - 137} y={84} fontSize="10.5" fill="#5a4a3a" textAnchor="middle">
            淤地坝
          </text>
        </g>
      ) : null}
      {/* 暴雨 */}
      {extra.rainIntensity > 0.02
        ? Array.from({ length: Math.round(30 + extra.rainIntensity * 50) }, (_, i) => {
            const x = 80 + ((i * 71) % 660);
            const y = 24 + ((i * 29) % 60);
            return <line key={i} x1={x} y1={y} x2={x - 5} y2={y + 16} stroke="#5f9ad8" strokeWidth="1.6" opacity={0.75} />;
          })
        : null}
      {/* 沟道径流 */}
      <rect x={60} y={H - 44} width={W - 120} height={12} rx={6} fill={mudColor} opacity={extra.rainIntensity > 0.05 ? 0.95 : 0.25} />
      <text x={60} y={H - 52} fontSize="10.5" fill={INK}>
        沟道径流 · 含沙量约 {result.sedimentKgM3.toFixed(0)} 千克/立方米
      </text>
      <text x={60} y={24} fontSize="12" fill={INK}>
        {basin.name}小流域 · 年降水约 {basin.rainMm} 毫米
      </text>
      <text x={W - 60} y={24} fontSize="10.5" fill={SOFT} textAnchor="end">
        植被 {Math.round(green * 100)}% · 梯田 {extra.hasTerrace ? '有' : '无'} · 淤地坝 {extra.hasCheckDam ? '有' : '无'}
      </text>
    </svg>
  );
}

export default function LoessLab() {
  const engineRef = useRef<LabEngine3DBridge<LabEngineState> | null>(null);

  const rt = useChinaLesson({
    page,
    steps: STEPS,
    views: VIEWS,
    initialExtra: INITIAL_EXTRA as unknown as Record<string, unknown>,
    legend: (step) => LEGENDS[step] ?? LEGENDS[0],
    stepDefaults: (step) => (STEP_DEFAULTS[step] ?? {}) as Record<string, unknown>,
    onPlay: () => {
      engineRef.current?.togglePlay?.();
    },
    bridge: (engine) => ({
      pickAt3d: (lon, lat, hitId) => {
        const state = engine.state;
        const site = strOf(state, 'basinSite', 'suide');
        const onBasin = site === 'suide' || site === 'luochuan';
        if (typeof hitId === 'string' && hitId && hitId !== 'terrain') {
          engine.patchState?.({ landformType: hitId });
          return;
        }
        if (onBasin) {
          engine.patchState?.({ hasTerrace: !boolOf(state, 'hasTerrace', false) });
          return;
        }
        if (typeof lon === 'number' && typeof lat === 'number') {
          const near = LOESS_LANDFORMS.find((item) => Math.hypot(item.lon - lon, item.lat - lat) < 0.9);
          if (near) engine.patchState?.({ landformType: near.key });
        }
      },
    }),
  });
  const { state, patch } = rt;
  engineRef.current = rt.engine;
  const extra = useMemo(() => readExtra(state), [state]);
  const step = state.step;
  const proj = useMemo(() => createRegionProjection(LOESS_BOUNDS), []);
  const extraRef = useRef(extra);
  extraRef.current = extra;
  const stepRef = useRef(step);
  stepRef.current = step;

  const onBasin = extra.basinSite === 'suide' || extra.basinSite === 'luochuan';

  /** 播放：沙盘步骤下一场暴雨；其余步骤推进 MODIS 年份 */
  const stormDir = useRef(1);
  usePlayDriver(state.play === true, (dt) => {
    if (stepRef.current === 2) {
      let next = extraRef.current.rainIntensity + stormDir.current * dt * 0.5;
      if (next >= 1) {
        next = 1;
        stormDir.current = -1;
      } else if (next <= 0) {
        next = 0;
        stormDir.current = 1;
      }
      patch({ rainIntensity: Math.round(next * 100) / 100 });
      return;
    }
    const nextYear = extraRef.current.modisYear >= 2024 ? 2000 : extraRef.current.modisYear + 1;
    patch({ modisYear: nextYear });
  });

  const green = loessGreen(extra.modisYear);

  const colorAt = useCallback(
    (lon: number, lat: number): RasterColor | null => {
      if (!isInChina(lon, lat)) return [SEA_RGB[0], SEA_RGB[1], SEA_RGB[2], 255];
      const h = clamp(Math.max(0, chinaElevM(lon, lat)) / 2500, 0, 1);
      const t = green * 0.65;
      const shade = 0.82 + 0.3 * h;
      return [
        Math.round((LOESS_RGB[0] + (GREEN_RGB[0] - LOESS_RGB[0]) * t) * shade),
        Math.round((LOESS_RGB[1] + (GREEN_RGB[1] - LOESS_RGB[1]) * t) * shade),
        Math.round((LOESS_RGB[2] + (GREEN_RGB[2] - LOESS_RGB[2]) * t) * shade),
        255,
      ];
    },
    [green],
  );

  const result = useMemo(
    () => loessSilt(extra.rainIntensity, extra.vegCover, extra.hasTerrace, extra.hasCheckDam),
    [extra.rainIntensity, extra.vegCover, extra.hasTerrace, extra.hasCheckDam],
  );
  const yanan = NORTH_CITY_BY_KEY.get('yanan');

  const stage = (
    <ChinaStage
      paused={rt.paused2d}
      legend={LEGENDS[step] ?? LEGENDS[0]}
      hud={
        onBasin
          ? [
              ['小流域', LOESS_BASIN_BY_KEY.get(extra.basinSite as BasinKey)?.name ?? '绥德'],
              ['暴雨', `${Math.round(extra.rainIntensity * 100)}%`],
              ['植被', `${Math.round(extra.vegCover * 100)}%`],
              ['含沙量', `${result.sedimentKgM3.toFixed(0)} kg/m³`],
            ]
          : [
              ['MODIS 年份', `${extra.modisYear}`],
              ['植被变绿', `${Math.round(green * 100)}%`],
              ['地貌', extra.landformType === 'all' ? '全部' : extra.landformType],
            ]
      }
    >
      {onBasin ? (
        <BasinSandbox extra={extra} />
      ) : (
        <RegionMapFrame
          label="黄土高原"
          raster={<ChinaRaster proj={proj} colorAt={colorAt} cell={3} />}
          svgProps={{ style: { cursor: 'pointer' } }}
        >
          <LandLayer proj={proj} fill="none" stroke="#5a4630" strokeWidth={1} />
          <PathLayer proj={proj} path={YELLOW_LINE} color="#2b67a3" width={2.6} />
          {[LOESS_EXTENT.east, LOESS_EXTENT.west, LOESS_EXTENT.south, LOESS_EXTENT.north].map((mark) => (
            <DotLabel
              key={mark.name}
              at={proj.project(mark.lon, mark.lat)}
              label={mark.name}
              color={RED}
              r={4}
              anchor="middle"
            />
          ))}
          {LOESS_LANDFORMS.map((landform) => {
            const active = extra.landformType === 'all' || extra.landformType === landform.key;
            return (
              <DotLabel
                key={landform.key}
                at={proj.project(landform.lon, landform.lat)}
                label={`${landform.name}`}
                color={LANDFORM_COLORS[landform.key] ?? '#8a6a38'}
                r={5.5}
                active={active}
                onClick={() => patch({ landformType: landform.key as LoessLandformKey })}
              />
            );
          })}
          {yanan ? (
            <DotLabel at={proj.project(yanan.lon, yanan.lat)} label={yanan.name} color={INK} r={3.5} fontSize={10} />
          ) : null}
          {LOESS_BASINS.map((basin) => (
            <DotLabel
              key={basin.key}
              at={proj.project(basin.lon, basin.lat)}
              label={`${basin.name}小流域`}
              color={BLUE}
              r={4}
              fontSize={10}
              onClick={() => patch({ basinSite: basin.key })}
            />
          ))}
        </RegionMapFrame>
      )}

      {step === 0 ? (
        <>
          <Panel title={LOESS_EXTENT.note}>
            <div className="cn8b-split">
              {LOESS_FOLK.map((folk) => (
                <div className="cn8-panel" key={folk.key}>
                  <h5>{folk.name}</h5>
                  <p className="cn8-note">{folk.text}</p>
                </div>
              ))}
            </div>
          </Panel>
          <Panel title="风成黄土的证据">
            <div className="cn8b-split">
              {LOESS_EVIDENCE.map((item) => (
                <div className="cn8-panel" key={item.title}>
                  <h5>{item.title}</h5>
                  <p className="cn8-note">{item.text}</p>
                </div>
              ))}
            </div>
          </Panel>
        </>
      ) : null}

      {step === 1 ? (
        <Panel title="塬、梁、峁、川">
          <div className="cn8b-split">
            {LOESS_LANDFORMS.map((landform) => (
              <div className="cn8-panel" key={landform.key}>
                <h5 style={{ color: LANDFORM_COLORS[landform.key] }}>{landform.name}</h5>
                <p className="cn8-note">
                  {landform.desc}；{landform.feature}。
                </p>
              </div>
            ))}
          </div>
        </Panel>
      ) : null}

      {step === 2 ? (
        <Panel title="水土流失模拟器">
          <MiniBars
            items={[
              { label: '径流深', value: Math.round(result.runoffMm), color: '#5f9ad8' },
              { label: '含沙量', value: Math.round(result.sedimentKgM3), color: '#8a6838' },
            ]}
            max={420}
          />
          <p className="cn8b-hint">
            相对含沙量 {Math.round(result.silt * 100)}%（与 3D 沙盘同一公式：暴雨 × (1 − 植被 − 梯田 25% − 淤地坝 20%)）。
          </p>
        </Panel>
      ) : null}

      {step === 3 ? (
        <>
          <Panel title={`MODIS 2000—2024 · ${extra.modisYear} 年`}>
            <div className="cn8b-cal">
              {MODIS_YEARS.map((year) => {
                const g = loessGreen(year);
                return (
                  <i
                    key={year}
                    className={year === extra.modisYear ? 'on' : undefined}
                    style={{
                      ['--c' as string]: `rgb(${Math.round(LOESS_RGB[0] + (GREEN_RGB[0] - LOESS_RGB[0]) * g * 0.65)},${Math.round(
                        LOESS_RGB[1] + (GREEN_RGB[1] - LOESS_RGB[1]) * g * 0.65,
                      )},${Math.round(LOESS_RGB[2] + (GREEN_RGB[2] - LOESS_RGB[2]) * g * 0.65)})`,
                      cursor: 'pointer',
                      height: 26,
                    }}
                    onClick={() => patch({ modisYear: year })}
                  >
                    {String(year).slice(2)}
                  </i>
                );
              })}
            </div>
            <p className="cn8b-hint">植被覆盖度随年份上升（示意）：2000 年最黄，2024 年最绿。</p>
          </Panel>
          <Panel title="绥德 / 洛川小流域对比">
            <MiniBars
              items={LOESS_BASINS.map((basin) => ({ label: `${basin.name}治理前`, value: basin.erosionBefore, color: '#b08a48' }))}
              max={20000}
              unit=" t/km²"
            />
            <MiniBars
              items={LOESS_BASINS.map((basin) => ({ label: `${basin.name}治理后`, value: basin.erosionAfter, color: '#6a9860' }))}
              max={20000}
              unit=" t/km²"
            />
            <p className="cn8b-hint">{LOESS_BASINS.map((basin) => `${basin.name}：${basin.note}`).join(' ')}</p>
          </Panel>
        </>
      ) : null}
    </ChinaStage>
  );

  const notes = (
    <>
      <NotesHead steps={STEPS} step={step} lead={LEADS[step] ?? LEADS[0]} />
      <NotesBody
        page={page}
        steps={STEPS}
        step={step}
        onStep={rt.setStep}
        thinkOpen={rt.thinkOpen}
        onToggleThink={() => rt.setThinkOpen(!rt.thinkOpen)}
        thinkExtra="治理水土流失要「因地制宜」：坡度大的耕地退耕还林还草，缓坡修梯田，沟谷打坝淤地，同时合理安排生产活动。"
      >
        <ControlSection title="视角" note="与 3D 剧场同步">
          <PresetPills
            items={VIEWS.map(([key, label]) => ({ key, label }))}
            active={state.view}
            onSelect={(key) => {
              rt.setView(key);
              patch({ basinSite: key === 'basin' ? 'suide' : 'plateau' });
            }}
          />
        </ControlSection>

        {step === 1 ? (
          <ControlSection title="地貌类型" note="点图上的圆点也能选">
            <PresetPills
              items={[
                { key: 'all', label: '全部' },
                ...LOESS_LANDFORMS.map((landform) => ({ key: landform.key, label: landform.name })),
              ]}
              active={extra.landformType}
              onSelect={(key) => patch({ landformType: key })}
            />
          </ControlSection>
        ) : null}

        {step === 2 ? (
          <>
            <ControlSection title="小流域" note="绥德 / 洛川">
              <PresetPills
                items={LOESS_BASINS.map((basin) => ({ key: basin.key, label: basin.name }))}
                active={extra.basinSite}
                onSelect={(key) => {
                  patch({ basinSite: key });
                  rt.setView('basin');
                }}
              />
            </ControlSection>
            <ControlSection title="暴雨与植被" note="夏季多暴雨">
              <TickSlider
                label="暴雨强度"
                value={Math.round(extra.rainIntensity * 100)}
                min={0}
                max={100}
                step={5}
                unit="%"
                onChange={(value) => patch({ rainIntensity: value / 100 })}
              />
              <TickSlider
                label="植被覆盖率"
                value={Math.round(extra.vegCover * 100)}
                min={0}
                max={100}
                step={5}
                unit="%"
                onChange={(value) => patch({ vegCover: value / 100 })}
              />
            </ControlSection>
            <ControlSection title="工程措施" note="修梯田 / 打坝淤地">
              <ToggleSwitch
                checked={extra.hasTerrace}
                onChange={(checked) => patch({ hasTerrace: checked })}
                label="修梯田"
                hint="减缓坡度，含沙量约减少 25%"
              />
              <ToggleSwitch
                checked={extra.hasCheckDam}
                onChange={(checked) => patch({ hasCheckDam: checked })}
                label="打坝淤地"
                hint="拦截泥沙，含沙量约减少 20%"
              />
            </ControlSection>
          </>
        ) : null}

        {step === 3 ? (
          <ControlSection title="MODIS 植被时间轴" note="2000—2024">
            <TickSlider
              label="年份"
              value={extra.modisYear}
              min={2000}
              max={2024}
              step={1}
              onChange={(value) => patch({ modisYear: value })}
            />
            <p className="cn8b-hint">植被变绿 {Math.round(green * 100)}%（示意）。</p>
          </ControlSection>
        ) : null}

        <div className="n-readouts">
          <Readout label="含沙量" value={result.sedimentKgM3.toFixed(0)} unit="kg/m³" tone="red" />
          <Readout label="径流深" value={result.runoffMm.toFixed(0)} unit="mm" tone="blue" />
          <Readout label="植被" value={Math.round(extra.vegCover * 100)} unit="%" tone="green" />
          <Readout label="MODIS" value={extra.modisYear} tone="amber" />
        </div>

        <div className="cn8-tools">
          <button type="button" className="cn8-btn" onClick={() => rt.engine.togglePlay?.()}>
            {state.play ? '暂停' : step === 2 ? '下一场暴雨' : '播放变绿过程'}
          </button>
        </div>
      </NotesBody>
    </>
  );

  return <ChinaLabShell rt={rt} stage={stage} notes={notes} />;
}
