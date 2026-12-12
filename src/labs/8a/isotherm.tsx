/**
 * `/isotherm` 一月 0°C 等温线 · 气温（八年级上册 · 中国的自然环境）。
 *
 * 2D 书页：1 月 / 7 月气温分级色带 + 0°C 等温线与秦岭—淮河 + 可拖动温度计探针 +
 * 南北 / 30°N 剖面 + 五个温度带。
 * 3D 联动（src/scenes3d/8a/isotherm.ts）：month / probeLat / probeLon / showZeroPlane /
 * tempZone / sliceMode，视角 jan / jul / northSouth / qinghai / overview。
 */
import { useCallback, useMemo, useRef } from 'react';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { InteractiveQuiz } from '@/components/lab/InteractiveQuiz';
import { pageBySlug } from '@/data/catalog';
import {
  CHINA_LABELS,
  CLIMATE_CITIES,
  JAN_BANDS,
  JUL_BANDS,
  MAP_BOUNDS,
  QINLING_HUAIHE,
  TEMP_ZONES,
  tempAt,
  tempBands,
  tempZoneAt,
  pointInChina,
  type BandSpec,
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
  computeBands,
  crossLat,
  linePath,
  useChinaLab,
} from './_chinaSharedB';

const page = pageBySlug.get('isotherm')!;

const STEPS = ['1 月气温分布', '7 月气温分布', '南北温差与剖面', '五个温度带'] as const;

const VIEWS: readonly TheaterViewOption[] = [
  ['jan', '1 月气温地形', '1 月'],
  ['jul', '7 月气温地形', '7 月'],
  ['northSouth', '南北剖面', '南北'],
  ['qinghai', '青藏高原', '高原'],
  ['overview', '全景', '全景'],
];

interface IsothermExtra extends Record<string, unknown> {
  month: number;
  probeLon: number;
  probeLat: number;
  showZeroPlane: boolean;
  tempZone: string;
  sliceMode: string;
}

const INITIAL_EXTRA: IsothermExtra = {
  month: 1,
  probeLon: 126.6,
  probeLat: 45.8,
  showZeroPlane: true,
  tempZone: '',
  sliceMode: '',
};

const STEP_DEFAULTS: Record<number, Partial<IsothermExtra>> = {
  0: { month: 1, showZeroPlane: true, tempZone: '', sliceMode: '' },
  1: { month: 7, showZeroPlane: false, tempZone: '', sliceMode: '' },
  2: { month: 1, showZeroPlane: true, tempZone: '', sliceMode: 'ns' },
  3: { month: 1, showZeroPlane: false, tempZone: '', sliceMode: '' },
};

const STEP_VIEWS: Record<number, string> = { 0: 'jan', 1: 'jul', 2: 'northSouth', 3: 'overview' };

const STEP_LEADS = [
  '1 月等温线大致与纬线平行，越往北越冷；0°C 等温线沿着秦岭—淮河一线。',
  '7 月全国普遍高温，南北温差不大；只有青藏高原等高海拔地区气温较低。',
  '把温度计从哈尔滨一路拖到海口，看冬季南北温差有多大；再沿 30°N 看青藏高原。',
  '根据气温的南北差异和海拔，我国分为五个温度带和青藏高原区。',
];

const round1 = (value: number): number => Math.round(value * 10) / 10;

function readExtra(state: LabEngineState): IsothermExtra {
  return {
    month: state.month === 7 ? 7 : 1,
    probeLon: typeof state.probeLon === 'number' ? state.probeLon : INITIAL_EXTRA.probeLon,
    probeLat: typeof state.probeLat === 'number' ? state.probeLat : INITIAL_EXTRA.probeLat,
    showZeroPlane: typeof state.showZeroPlane === 'boolean' ? state.showZeroPlane : true,
    tempZone: typeof state.tempZone === 'string' ? state.tempZone : '',
    sliceMode: typeof state.sliceMode === 'string' ? state.sliceMode : '',
  };
}

/** 1 月 / 7 月图例 */
function bandLegend(specs: readonly BandSpec[]): LegendItem[] {
  const pick = [specs[0], specs[Math.floor(specs.length / 2)], specs[specs.length - 1]];
  return pick.map((spec) => [spec.label, spec.color, 'fill'] as LegendItem);
}

const ZONE_LEGEND: LegendItem[] = TEMP_ZONES.map((zone) => [zone.name, zone.color, 'fill'] as LegendItem);

const LEGENDS: Record<number, LegendItem[]> = {
  0: [...bandLegend(JAN_BANDS), ['0℃ 等温线', '#b23a38', 'line'], ['秦岭—淮河', '#2b67a3', 'line']],
  1: [...bandLegend(JUL_BANDS), ['温度计探针', '#c0392b', 'dot']],
  2: [['探针所在纬度', '#b23a38', 'line'], ['0℃ 线', '#2b67a3', 'line'], ['剖面位置', '#3d7a4f', 'line']],
  3: ZONE_LEGEND,
};

/** 同纬度城市 1 月气温对比（示意） */
const SAME_LAT_ROWS: readonly { lat: string; cn: string; cnTemp: string; abroad: string; abroadTemp: string; why: string }[] = [
  { lat: '约 47°N', cn: '齐齐哈尔', cnTemp: '−19℃', abroad: '巴黎', abroadTemp: '约 5℃', why: '巴黎受大西洋暖湿气流影响，冬季温和' },
  { lat: '约 40°N', cn: '北京', cnTemp: '−5℃', abroad: '纽约', abroadTemp: '约 0℃', why: '北京深居大陆东岸，冬季受寒冷冬季风影响' },
];

function SectionChart({ month, mode, probeLat }: { month: number; mode: string; probeLat: number }) {
  const W = 440;
  const H = 150;
  const padL = 34;
  const padR = 10;
  const padT = 12;
  const padB = 22;
  const ns = mode !== 'ew';
  const x0 = ns ? 53 : 85;
  const x1 = ns ? 18 : 125;
  const tMin = -30;
  const tMax = 32;
  const sx = (v: number) => padL + ((v - x0) / (x1 - x0)) * (W - padL - padR);
  const sy = (t: number) => padT + ((tMax - t) / (tMax - tMin)) * (H - padT - padB);

  const curve = useMemo(() => {
    let d = '';
    const steps = 60;
    for (let i = 0; i <= steps; i += 1) {
      const v = x0 + ((x1 - x0) * i) / steps;
      const t = ns ? tempAt(month, 110, v) : tempAt(month, v, 30);
      d += `${i === 0 ? 'M' : 'L'}${sx(v).toFixed(1)},${sy(t).toFixed(1)}`;
    }
    return d;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month, mode]);

  const ticks = ns ? [50, 40, 30, 20] : [90, 100, 110, 120];
  const probeValue = ns ? probeLat : null;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ns ? '沿 110°E 的南北气温剖面' : '沿 30°N 的东西气温剖面'}>
      <rect x={padL} y={padT} width={W - padL - padR} height={H - padT - padB} fill="rgba(255,253,246,.6)" stroke="rgba(120,100,72,.3)" />
      {[-20, -10, 0, 10, 20, 30].map((t) => (
        <g key={t}>
          <line x1={padL} x2={W - padR} y1={sy(t)} y2={sy(t)} stroke={t === 0 ? '#2b67a3' : 'rgba(120,100,72,.18)'} strokeWidth={t === 0 ? 1.4 : 0.8} strokeDasharray={t === 0 ? '5 3' : undefined} />
          <text x={padL - 4} y={sy(t) + 3} textAnchor="end" fontSize="9" fill="#6f6150">
            {t}℃
          </text>
        </g>
      ))}
      {ticks.map((v) => (
        <text key={v} x={sx(v)} y={H - 6} textAnchor="middle" fontSize="9" fill="#6f6150">
          {ns ? `${v}°N` : `${v}°E`}
        </text>
      ))}
      <path d={curve} fill="none" stroke={month === 7 ? '#c0392b' : '#2b67a3'} strokeWidth={2.2} />
      {probeValue !== null && probeValue >= Math.min(x0, x1) && probeValue <= Math.max(x0, x1) ? (
        <g>
          <line x1={sx(probeValue)} x2={sx(probeValue)} y1={padT} y2={H - padB} stroke="#b23a38" strokeWidth={1.4} strokeDasharray="4 3" />
          <circle cx={sx(probeValue)} cy={sy(tempAt(month, 110, probeValue))} r={4} fill="#b23a38" />
        </g>
      ) : null}
      {!ns ? (
        <>
          <text x={sx(93)} y={padT + 12} fontSize="9" fill="#6f6150" textAnchor="middle">
            青藏高原
          </text>
          <text x={sx(114)} y={padT + 12} fontSize="9" fill="#6f6150" textAnchor="middle">
            长江中下游
          </text>
        </>
      ) : (
        <>
          <text x={sx(46)} y={padT + 12} fontSize="9" fill="#6f6150" textAnchor="middle">
            东北
          </text>
          <text x={sx(24)} y={padT + 12} fontSize="9" fill="#6f6150" textAnchor="middle">
            华南
          </text>
        </>
      )}
    </svg>
  );
}

export default function IsothermLab() {
  const read = useCallback((state: LabEngineState) => readExtra(state), []);
  const { state, engine, engineApi, extra, patch, reset, paused2d } = useChinaLab<IsothermExtra>({
    page,
    steps: STEPS,
    views: VIEWS,
    initial: INITIAL_EXTRA,
    stepDefaults: STEP_DEFAULTS,
    stepViews: STEP_VIEWS,
    read,
    onPlay: ({ state: current }) => {
      patch({ month: current.month === 7 ? 1 : 7 });
    },
  });

  const specs = tempBands(extra.month);
  const proj = MAIN_PROJ;

  const bands = useMemo(
    () =>
      computeBands({
        bounds: MAP_BOUNDS,
        proj,
        nx: 128,
        ny: 74,
        value: (lon, lat) => tempAt(extra.month, lon, lat),
        thresholds: specs.map((spec) => spec.value),
      }),
    [extra.month, proj, specs],
  );

  const zeroBand = useMemo(() => bands.find((band) => band.value === 0), [bands]);

  const labels = useMemo(() => {
    const wanted = extra.month === 7 ? [8, 20, 28] : [-18, -6, 0, 12];
    return wanted
      .map((threshold) => {
        const lat = crossLat((lon, lat) => tempAt(extra.month, lon, lat), 105, threshold);
        return lat === null ? null : { threshold, lat };
      })
      .filter((item): item is { threshold: number; lat: number } => item !== null);
  }, [extra.month]);

  const probeTemp = tempAt(extra.month, extra.probeLon, extra.probeLat);
  const probeZone = tempZoneAt(extra.probeLon, extra.probeLat);
  const northSouth = tempAt(extra.month, 126.6, 45.8) - tempAt(extra.month, 110.3, 20.0);

  const probeRef = useRef({ lon: extra.probeLon, lat: extra.probeLat });
  probeRef.current = { lon: extra.probeLon, lat: extra.probeLat };

  const moveProbe = useCallback(
    (lon: number, lat: number) => {
      if (!pointInChina(lon, lat)) return;
      patch({ probeLon: round1(lon), probeLat: round1(lat) });
    },
    [patch],
  );

  const bridge = useMemo<LabEngine3DBridge<LabEngineState>>(
    () => ({
      ...engine,
      get state() {
        return engine.state;
      },
      pickAt3d(lon, lat) {
        moveProbe(lon, lat);
      },
    }),
    [engine, moveProbe],
  );

  const activeZone = TEMP_ZONES.find((zone) => zone.name === extra.tempZone) ?? null;

  const stage = (
    <StageShell>
      <MapWrap
        legend={<MapLegend items={LEGENDS[state.step] ?? LEGENDS[0]} />}
        readout={
          <MapReadout
            title={`探针 · ${extra.month} 月`}
            value={`${probeTemp.toFixed(1)}℃`}
            sub={`${probeZone.name} · ${extra.probeLat.toFixed(1)}°N ${extra.probeLon.toFixed(1)}°E`}
          />
        }
      >
        <ChinaMap
          onPick={(lon, lat) => {
            moveProbe(lon, lat);
            if (state.step === 3 && pointInChina(lon, lat)) {
              patch({ tempZone: tempZoneAt(lon, lat).name });
            }
          }}
          paused={paused2d}
        >
          {({ proj: p, clipId }) => (
            <>
              <g clipPath={`url(#${clipId})`}>
                <rect x={0} y={0} width={p.w} height={p.h} fill={specs[0].color} />
                {bands.map((band) => {
                  const index = specs.findIndex((item) => item.value === band.value);
                  const spec = specs[Math.min(Math.max(index, 0) + 1, specs.length - 1)];
                  return <path key={band.value} d={band.d} fill={spec?.color ?? '#ccc'} />;
                })}
                {bands.map((band) => (
                  <path key={`iso-${band.value}`} className="cb-iso" d={band.d} />
                ))}
                {extra.month === 1 && zeroBand && extra.showZeroPlane ? (
                  <path className="cb-iso-bold" d={zeroBand.d} />
                ) : null}
                {state.step === 3
                  ? TEMP_ZONES.map((zone) => (
                      <path
                        key={zone.key}
                        d={linePath([...zone.ring, zone.ring[0]], p) + 'Z'}
                        fill={zone.color}
                        fillOpacity={activeZone && activeZone.key !== zone.key ? 0.25 : 0.75}
                        stroke={activeZone?.key === zone.key ? '#b23a38' : 'rgba(47,38,30,.4)'}
                        strokeWidth={activeZone?.key === zone.key ? 2 : 0.8}
                      />
                    ))
                  : null}
              </g>
              {extra.month === 1 && extra.showZeroPlane ? (
                <>
                  <path className="cb-qh" d={linePath(QINLING_HUAIHE, p)} />
                  <text className="cb-hand" x={p.x(108)} y={p.y(34.6)}>
                    秦岭—淮河
                  </text>
                </>
              ) : null}
              {labels.map((item) => (
                <text key={item.threshold} className="cb-note" x={p.x(105) + 4} y={p.y(item.lat) - 3}>
                  {item.threshold > 0 ? `${item.threshold}℃` : `${item.threshold}℃`.replace('-', '−')}
                </text>
              ))}
              {state.step === 2 && extra.sliceMode === 'ns' ? (
                <line x1={p.x(110)} x2={p.x(110)} y1={p.y(53)} y2={p.y(18)} stroke="#3d7a4f" strokeWidth={2} strokeDasharray="6 4" />
              ) : null}
              {state.step === 2 && extra.sliceMode === 'ew' ? (
                <line x1={p.x(85)} x2={p.x(125)} y1={p.y(30)} y2={p.y(30)} stroke="#3d7a4f" strokeWidth={2} strokeDasharray="6 4" />
              ) : null}
              {[...CHINA_LABELS, ...CLIMATE_CITIES].map((city) => (
                <g key={city.id}>
                  <circle className="cb-city" cx={p.x(city.lon)} cy={p.y(city.lat)} r={3} />
                  <text className="cb-city-label" x={p.x(city.lon) + 5} y={p.y(city.lat) + 4}>
                    {city.name}
                  </text>
                </g>
              ))}
              <g className="cb-probe" transform={`translate(${p.x(extra.probeLon)},${p.y(extra.probeLat)})`}>
                <line x1={0} y1={0} x2={18} y2={-22} stroke="#2f261e" strokeWidth={2.2} />
                <circle cx={0} cy={0} r={6.5} fill={probeTemp < 0 ? '#3a7bd5' : '#c0392b'} stroke="#fffdf6" strokeWidth={2} />
                <rect x={10} y={-40} width={46} height={18} rx={4} fill="#fffdf6" stroke="#2f261e" strokeWidth={1} />
                <text x={33} y={-27} textAnchor="middle" fontSize="11" fontFamily="var(--sans)" fill={probeTemp < 0 ? '#3a7bd5' : '#c0392b'}>
                  {probeTemp.toFixed(1)}℃
                </text>
              </g>
            </>
          )}
        </ChinaMap>
      </MapWrap>
      {state.step === 2 ? (
        <div className="cb-panel">
          <h5>
            {extra.sliceMode === 'ew' ? '沿 30°N 的东西剖面 · 青藏高原气温低' : '沿 110°E 的南北剖面 · 冬季南北温差大'}
          </h5>
          <SectionChart month={extra.month} mode={extra.sliceMode || 'ns'} probeLat={extra.probeLat} />
          <p className="cb-hintline">
            {extra.month === 1
              ? `1 月：哈尔滨与海口相差约 ${Math.abs(northSouth).toFixed(0)}℃，越往北越冷。`
              : `7 月：哈尔滨与海口只相差约 ${Math.abs(northSouth).toFixed(0)}℃，全国普遍高温。`}
          </p>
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
        <ControlSection title="温度计探针" note="在地图上拖动，或用滑块">
          <TickSlider
            label="纬度"
            value={Math.round(extra.probeLat)}
            min={18}
            max={53}
            step={1}
            unit="°N"
            onChange={(value) => patch({ probeLat: value })}
          />
          <TickSlider
            label="经度"
            value={Math.round(extra.probeLon)}
            min={74}
            max={134}
            step={1}
            unit="°E"
            onChange={(value) => patch({ probeLon: value })}
          />
          <PresetPills
            items={[
              { key: 'mohe', label: '漠河' },
              { key: 'heb', label: '哈尔滨' },
              { key: 'bj', label: '北京' },
              { key: 'wh', label: '武汉' },
              { key: 'gz', label: '广州' },
              { key: 'hk', label: '海口' },
            ]}
            active=""
            onSelect={(key) => {
              const city = [...CHINA_LABELS, ...CLIMATE_CITIES].find((item) => item.id === key);
              if (city) patch({ probeLon: city.lon, probeLat: city.lat });
            }}
          />
        </ControlSection>

        {state.step === 0 ? (
          <ControlSection title="本步操作" note="1 月气温与 0℃ 线">
            <PresetPills
              items={[
                { key: '1', label: '1 月' },
                { key: '7', label: '7 月' },
              ]}
              active={String(extra.month)}
              onSelect={(key) => patch({ month: key === '7' ? 7 : 1 })}
            />
            <ToggleSwitch
              checked={extra.showZeroPlane}
              onChange={(checked) => patch({ showZeroPlane: checked })}
              label="0℃ 等温线与秦岭—淮河"
              hint="1 月 0℃ 等温线大致经过秦岭—淮河一线"
            />
          </ControlSection>
        ) : null}

        {state.step === 1 ? (
          <ControlSection title="本步操作" note="7 月全国普遍高温">
            <PresetPills
              items={[
                { key: '1', label: '1 月' },
                { key: '7', label: '7 月' },
              ]}
              active={String(extra.month)}
              onSelect={(key) => patch({ month: key === '7' ? 7 : 1 })}
            />
            <ToggleSwitch
              checked={extra.showZeroPlane}
              onChange={(checked) => patch({ showZeroPlane: checked })}
              label="显示秦岭—淮河"
              hint="7 月这条线两侧气温差别不大"
            />
            <p className="cb-hintline">
              7 月除青藏高原等地外，全国普遍高温；把探针拖到拉萨（海拔高）读数明显偏低。
            </p>
          </ControlSection>
        ) : null}

        {state.step === 2 ? (
          <>
            <ControlSection title="剖面" note="南北 / 东西">
              <PresetPills
                items={[
                  { key: 'ns', label: '南北剖面' },
                  { key: 'ew', label: '30°N 剖面' },
                  { key: '', label: '关闭' },
                ]}
                active={extra.sliceMode}
                onSelect={(key) => patch({ sliceMode: key })}
              />
              <PresetPills
                items={[
                  { key: '1', label: '1 月' },
                  { key: '7', label: '7 月' },
                ]}
                active={String(extra.month)}
                onSelect={(key) => patch({ month: key === '7' ? 7 : 1 })}
              />
            </ControlSection>
            <ControlSection title="同纬度城市 1 月气温（示意）" note="海陆位置不同">
              <div className="cb-bars">
                {SAME_LAT_ROWS.map((row) => (
                  <div key={row.cn} className="cb-bar" style={{ gridTemplateColumns: '54px 1fr 1fr' }}>
                    <span>{row.lat}</span>
                    <span>
                      {row.cn} <b>{row.cnTemp}</b>
                    </span>
                    <span>
                      {row.abroad} <b>{row.abroadTemp}</b>
                    </span>
                  </div>
                ))}
              </div>
              <p className="cb-hintline">{SAME_LAT_ROWS[0].why}。</p>
            </ControlSection>
          </>
        ) : null}

        {state.step === 3 ? (
          <ControlSection title="温度带" note="点地图也能选">
            <PresetPills
              items={TEMP_ZONES.map((zone) => ({ key: zone.name, label: zone.name }))}
              active={extra.tempZone}
              onSelect={(key) => patch({ tempZone: key })}
            />
            {activeZone ? (
              <p className="cb-hintline">
                {activeZone.name}：≥10℃ 积温 {activeZone.accumulated}，{activeZone.note}。
              </p>
            ) : (
              <p className="cb-hintline">选一个温度带，或直接点地图上的位置看它属于哪个温度带。</p>
            )}
          </ControlSection>
        ) : null}

        <div className="n-readouts">
          <Readout label="探针气温" value={`${probeTemp.toFixed(1)}`} unit="℃" tone="red" />
          <Readout label="所属温度带" value={probeZone.name} tone="blue" />
          <Readout label="哈—海温差" value={Math.abs(northSouth).toFixed(0)} unit="℃" tone="amber" />
        </div>

        <ChinaNotesTail
          page={page}
          steps={STEPS}
          step={state.step}
          onStep={engineApi.setStep}
          think={<ThinkBlock page={page} extra="冬季南北温差大，是因为北方正午太阳高度小、白昼短，又靠近冬季风源地；夏季全国普遍高温，是因为太阳直射北半球，北方白昼长。橘逾淮为枳：淮河以北的橘树移到淮河以南，结出的果实就变酸了。" />}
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
      onTogglePlay={() => patch({ month: extra.month === 7 ? 1 : 7 })}
      playActive={extra.month === 7}
      playLabels={['看七月', '看一月']}
      onToggleTeacher={() => (state.teachVisible ? engine.closeTeacher() : engineApi.showTeacher())}
      stage={stage}
      notes={notes}
      legend={LEGENDS[state.step] ?? LEGENDS[0]}
      zoomTitle="气温 · 等温线与温度带"
    />
  );
}
