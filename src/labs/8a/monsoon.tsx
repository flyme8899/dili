/**
 * `/monsoon` 夏天的风从海上来 · 季风（八年级上册 · 中国的自然环境）。
 *
 * 2D 书页：冬 / 夏季风箭头流场 + 季风源地 + 锋面雨带逐月推移 + 四地各月降水量 +
 * 年降水量分级与干湿区 + 1956—2022 年际变化。
 * 3D 联动（src/scenes3d/8a/monsoon.ts）：season / month / play / showIsohyets / rainYear，
 * 视角 winter / rainbelt / eastAsia / overview。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LabEngine3DBridge, LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { InteractiveQuiz } from '@/components/lab/InteractiveQuiz';
import { pageBySlug } from '@/data/catalog';
import {
  ANNUAL_RAIN_SERIES,
  DRY_WET_ZONES,
  MAP_BOUNDS,
  MONTH_NAMES,
  MONTHLY_RAIN,
  MONSOON_BOUNDARY,
  MONSOON_SOURCES,
  RAIN_BANDS,
  annualRainMm,
  dryWetAt,
  monsoonWind,
  pointInChina,
  rainBeltLat,
  rainBeltName,
  seasonOfMonth,
  type MonsoonSeason,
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
  linePath,
  useChinaLab,
} from './_chinaSharedB';

const page = pageBySlug.get('monsoon')!;

const STEPS = ['冬季风', '夏季风', '雨带逐月推移', '年降水量与干湿区'] as const;

const VIEWS: readonly TheaterViewOption[] = [
  ['winter', '冬季风', '冬季'],
  ['rainbelt', '夏季风雨带', '雨带'],
  ['eastAsia', '东亚全景', '东亚'],
  ['overview', '中国全景', '全景'],
];

interface MonsoonExtra extends Record<string, unknown> {
  season: MonsoonSeason;
  month: number;
  showIsohyets: boolean;
  rainYear: number;
}

const INITIAL_EXTRA: MonsoonExtra = {
  season: 'winter',
  month: 1,
  showIsohyets: false,
  rainYear: 0,
};

const STEP_DEFAULTS: Record<number, Partial<MonsoonExtra>> = {
  0: { season: 'winter', month: 1, showIsohyets: false, rainYear: 0 },
  1: { season: 'summer', month: 7, showIsohyets: true, rainYear: 0 },
  2: { season: 'summer', month: 6, showIsohyets: false, rainYear: 0 },
  3: { season: 'summer', month: 7, showIsohyets: true, rainYear: 2022 },
};

const STEP_VIEWS: Record<number, string> = { 0: 'winter', 1: 'rainbelt', 2: 'rainbelt', 3: 'overview' };

const STEP_LEADS = [
  '冬季，风从陆地吹向海洋：来自蒙古—西伯利亚的西北季风和东北季风，寒冷干燥。',
  '夏季，风从海洋吹向陆地：来自太平洋的东南季风和来自印度洋的西南季风，温暖湿润。',
  '雨带跟着夏季风走：4—5 月在华南，6 月到长江中下游（梅雨），7—8 月到华北、东北，9 月后南撤。',
  '年降水量从东南沿海向西北内陆递减；800mm 线大致沿秦岭—淮河，400mm 线呈东北—西南走向。',
];

const LEGENDS: Record<number, LegendItem[]> = {
  0: [
    ['冬季风', '#4a7db8', 'line'],
    ['季风源地', '#2f261e', 'dot'],
    ['季风区界线', '#8a7c68', 'line'],
  ],
  1: [
    ['夏季风', '#3aa88a', 'line'],
    ['雨带', '#8aabb8', 'fill'],
    ['季风源地', '#2f261e', 'dot'],
    ...RAIN_BANDS.map((band): LegendItem => [band.label, band.color, 'fill']),
  ],
  2: [
    ['雨带', '#8aabb8', 'fill'],
    ['广州 / 武汉 / 北京', '#b23a38', 'dot'],
    ['夏季风', '#3aa88a', 'line'],
    ...RAIN_BANDS.map((band): LegendItem => [band.label, band.color, 'fill']),
  ],
  3: RAIN_BANDS.map((band): LegendItem => [band.label, band.color, 'fill']),
};

function readExtra(state: LabEngineState): MonsoonExtra {
  const month = typeof state.month === 'number' ? Math.max(1, Math.min(12, Math.round(state.month))) : 1;
  const season = state.season === 'winter' || state.season === 'summer' ? state.season : seasonOfMonth(month);
  return {
    season,
    month,
    showIsohyets: typeof state.showIsohyets === 'boolean' ? state.showIsohyets : true,
    rainYear: typeof state.rainYear === 'number' ? state.rainYear : 0,
  };
}

/** 风向箭头（屏幕坐标） */
function arrowPath(x: number, y: number, dx: number, dy: number, len: number): { shaft: string; head: string } {
  const norm = Math.hypot(dx, dy) || 1;
  const ux = dx / norm;
  const uy = -dy / norm;
  const ex = x + ux * len;
  const ey = y + uy * len;
  const cx = x + ux * len * 0.5 - uy * len * 0.16;
  const cy = y + uy * len * 0.5 + ux * len * 0.16;
  const hx1 = ex - (ux * 8 - uy * 5);
  const hy1 = ey - (uy * 8 + ux * 5);
  const hx2 = ex - (ux * 8 + uy * 5);
  const hy2 = ey - (uy * 8 - ux * 5);
  return {
    shaft: `M${x.toFixed(1)},${y.toFixed(1)}Q${cx.toFixed(1)},${cy.toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)}`,
    head: `M${hx1.toFixed(1)},${hy1.toFixed(1)}L${ex.toFixed(1)},${ey.toFixed(1)}L${hx2.toFixed(1)},${hy2.toFixed(1)}`,
  };
}

function MonthlyRainPanel({ month }: { month: number }) {
  const max = 320;
  return (
    <div className="cb-panel">
      <h5>四地各月降水量（mm）· {MONTH_NAMES[month - 1]}高亮</h5>
      <svg viewBox="0 0 640 150" role="img" aria-label="四地各月降水量柱状图">
        {MONTHLY_RAIN.map((row, r) => {
          const baseY = 24 + r * 30;
          return (
            <g key={row.id}>
              <text x={4} y={baseY + 12} fontSize="11" fill="#2f261e">
                {row.name}
              </text>
              {row.values.map((value, m) => {
                const h = Math.max(1, (value / max) * 20);
                return (
                  <rect
                    key={m}
                    x={56 + m * 46}
                    y={baseY + 20 - h}
                    width={38}
                    height={h}
                    fill={m === month - 1 ? '#b23a38' : '#8aabb8'}
                    rx={1.5}
                  />
                );
              })}
              <text x={56 + (month - 1) * 46 + 19} y={baseY - 2} fontSize="10" textAnchor="middle" fill="#b23a38">
                {row.values[month - 1]}
              </text>
            </g>
          );
        })}
        {MONTH_NAMES.map((name, m) => (
          <text key={name} x={56 + m * 46 + 19} y={148} fontSize="9" textAnchor="middle" fill="#6f6150">
            {name}
          </text>
        ))}
      </svg>
    </div>
  );
}

function AnnualRainPanel({ year }: { year: number }) {
  const W = 640;
  const H = 140;
  const padL = 34;
  const padB = 20;
  const padT = 10;
  const min = 480;
  const max = 860;
  const sx = (index: number) => padL + (index / (ANNUAL_RAIN_SERIES.length - 1)) * (W - padL - 10);
  const sy = (mm: number) => padT + ((max - mm) / (max - min)) * (H - padT - padB);
  const path = ANNUAL_RAIN_SERIES.map((row, index) => `${index === 0 ? 'M' : 'L'}${sx(index).toFixed(1)},${sy(row.mm).toFixed(1)}`).join('');
  const avg = ANNUAL_RAIN_SERIES.reduce((sum, row) => sum + row.mm, 0) / ANNUAL_RAIN_SERIES.length;
  const index = ANNUAL_RAIN_SERIES.findIndex((row) => row.year === year);
  const current = ANNUAL_RAIN_SERIES[index];
  return (
    <div className="cb-panel">
      <h5>全国年降水量年际变化（1956—2022，示意）</h5>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="全国年降水量年际变化折线图">
        <line x1={padL} x2={W - 10} y1={sy(avg)} y2={sy(avg)} stroke="#2b67a3" strokeWidth={1} strokeDasharray="5 3" />
        <text x={padL - 4} y={sy(avg) + 3} fontSize="9" textAnchor="end" fill="#2b67a3">
          均值
        </text>
        <path d={path} fill="none" stroke="#3d7a4f" strokeWidth={1.6} />
        {ANNUAL_RAIN_SERIES.map((row, i) =>
          row.tag ? (
            <g key={row.year}>
              <circle cx={sx(i)} cy={sy(row.mm)} r={3} fill={row.tag === '涝' ? '#2b67a3' : '#c9771a'} />
              <text x={sx(i)} y={sy(row.mm) - 6} fontSize="9" textAnchor="middle" fill="#6f6150">
                {row.year} {row.tag}
              </text>
            </g>
          ) : null,
        )}
        {current ? (
          <g>
            <line x1={sx(index)} x2={sx(index)} y1={padT} y2={H - padB} stroke="#b23a38" strokeWidth={1.2} strokeDasharray="4 3" />
            <circle cx={sx(index)} cy={sy(current.mm)} r={4} fill="#b23a38" />
          </g>
        ) : null}
        {[1956, 1970, 1985, 2000, 2015, 2022].map((y) => {
          const i = ANNUAL_RAIN_SERIES.findIndex((row) => row.year === y);
          return (
            <text key={y} x={sx(i)} y={H - 6} fontSize="9" textAnchor="middle" fill="#6f6150">
              {y}
            </text>
          );
        })}
      </svg>
      <p className="cb-hintline">
        {current
          ? `${current.year} 年约 ${current.mm}mm${current.tag ? `（${current.tag}年）` : ''}，比多年平均${current.mm >= avg ? '多' : '少'} ${Math.abs(Math.round(current.mm - avg))}mm。`
          : '拖动年份滑块看年际变化。'}
      </p>
    </div>
  );
}

export default function MonsoonLab() {
  const read = useCallback((state: LabEngineState) => readExtra(state), []);
  const { state, engine, engineApi, extra, patch, reset, paused2d } = useChinaLab<MonsoonExtra>({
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

  const [picked, setPicked] = useState<{ lon: number; lat: number } | null>(null);

  const setMonth = useCallback(
    (month: number) => {
      const m = ((Math.round(month) - 1) % 12) + 1;
      patch({ month: m, season: seasonOfMonth(m) });
    },
    [patch],
  );

  // 播放：逐月推进雨带。月份从 ref 读取，定时器不随月份重建。
  const monthRef = useRef(extra.month);
  monthRef.current = extra.month;
  useEffect(() => {
    if (!state.play) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      const next = monthRef.current >= 12 ? 1 : monthRef.current + 1;
      monthRef.current = next;
      setMonth(next);
    }, 900);
    return () => window.clearInterval(timer);
  }, [state.play, setMonth]);

  // 换步骤时停掉播放
  useEffect(() => {
    if (state.play) engine.patchState?.({ play: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.step]);

  const proj = MAIN_PROJ;

  const rainBands = useMemo(() => {
    if (!extra.showIsohyets) return [];
    return computeBands({
      bounds: MAP_BOUNDS,
      proj,
      nx: 120,
      ny: 70,
      value: annualRainMm,
      thresholds: RAIN_BANDS.map((band) => band.value),
    });
  }, [extra.showIsohyets, proj]);

  const arrows = useMemo(() => {
    const out: { x: number; y: number; d: string; head: string; key: string }[] = [];
    for (let lat = 18; lat <= 50; lat += 4) {
      for (let lon = 76; lon <= 134; lon += 6) {
        const indianOceanEdge =
          extra.season === 'summer' && lon >= 86 && lon <= 104 && lat <= 23;
        if (!pointInChina(lon, lat) && !(lon > 118 && lat < 32) && !indianOceanEdge) continue;
        const wind = monsoonWind(lon, lat, extra.season);
        const { shaft, head } = arrowPath(proj.x(lon), proj.y(lat), wind.dx, wind.dy, 30);
        out.push({ x: proj.x(lon), y: proj.y(lat), d: shaft, head, key: `${lon}-${lat}` });
      }
    }
    return out;
  }, [extra.season, proj]);

  const beltLat = Math.max(
    MAP_BOUNDS.lat0 + 2,
    Math.min(MAP_BOUNDS.lat1 - 2, rainBeltLat(extra.month) - 4),
  );
  const beltVisible = extra.season === 'summer' || (extra.month >= 4 && extra.month <= 10);
  const windColor = extra.season === 'winter' ? '#4a7db8' : '#3aa88a';
  const pickedRain = picked ? annualRainMm(picked.lon, picked.lat) : null;

  const bridge = useMemo<LabEngine3DBridge<LabEngineState>>(
    () => ({
      ...engine,
      get state() {
        return engine.state;
      },
      pickAt3d(lon, lat) {
        setPicked({ lon, lat });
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
            title={`${extra.season === 'winter' ? '冬季风' : '夏季风'} · ${MONTH_NAMES[extra.month - 1]}`}
            value={beltVisible ? `雨带 ${beltLat}°N` : '雨带退出'}
            sub={rainBeltName(extra.month)}
          />
        }
      >
        <ChinaMap
          onPick={(lon, lat) => {
            if (pointInChina(lon, lat)) setPicked({ lon, lat });
          }}
          paused={paused2d}
        >
          {({ proj: p, clipId }) => (
            <>
              {extra.showIsohyets ? (
                <g clipPath={`url(#${clipId})`}>
                  <rect x={0} y={0} width={p.w} height={p.h} fill={RAIN_BANDS[0].color} />
                  {rainBands.map((band) => {
                    const index = RAIN_BANDS.findIndex((item) => item.value === band.value);
                    const spec = RAIN_BANDS[Math.min(Math.max(index, 0) + 1, RAIN_BANDS.length - 1)];
                    return <path key={band.value} d={band.d} fill={spec?.color ?? '#ccc'} />;
                  })}
                  {rainBands.map((band) => (
                    <path
                      key={`iso-${band.value}`}
                      d={band.d}
                      fill="none"
                      stroke={band.value === 800 ? '#2b67a3' : band.value === 400 ? '#c07828' : 'rgba(47,38,30,.4)'}
                      strokeWidth={band.value === 800 || band.value === 400 ? 2 : 0.9}
                    />
                  ))}
                </g>
              ) : null}
              <path d={linePath(MONSOON_BOUNDARY, p)} fill="none" stroke="#8a7c68" strokeWidth={1.6} strokeDasharray="6 5" />
              <text className="cb-note" x={p.x(106)} y={p.y(43.5)}>
                非季风区
              </text>
              <text className="cb-note" x={p.x(113)} y={p.y(33)}>
                季风区
              </text>
              {beltVisible ? (
                <g opacity={extra.season === 'summer' ? 0.85 : 0.4}>
                  <rect
                    x={p.x(100)}
                    y={p.y(beltLat + 2.4)}
                    width={p.x(126) - p.x(100)}
                    height={p.y(beltLat - 2.4) - p.y(beltLat + 2.4)}
                    fill="#8aabb8"
                    fillOpacity={0.42}
                    rx={10}
                  />
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <circle key={i} cx={p.x(102 + i * 4.6)} cy={p.y(beltLat) + (i % 2 ? 4 : -4)} r={7} fill="#eef3f6" fillOpacity={0.8} />
                  ))}
                  <text className="cb-hand" x={p.x(101)} y={p.y(beltLat + 3.4)}>
                    雨带 ≈ {beltLat}°N
                  </text>
                </g>
              ) : null}
              {arrows.map((arrow) => (
                <g key={arrow.key}>
                  <path className="cb-wind cb-flow" d={arrow.d} stroke={windColor} strokeWidth={2.4} />
                  <path className="cb-wind" d={arrow.head} stroke={windColor} strokeWidth={2.4} />
                </g>
              ))}
              {MONSOON_SOURCES.filter((source) => source.season === extra.season).map((source) => (
                <g key={source.id}>
                  {(() => {
                    const sourceLat = Math.max(MAP_BOUNDS.lat0 + 1.2, source.lat);
                    const clipped = sourceLat > source.lat;
                    return (
                      <>
                        <circle cx={p.x(source.lon)} cy={p.y(sourceLat)} r={6} fill="#fffdf6" stroke="#2f261e" strokeWidth={1.6} />
                        <text className="cb-city-label" x={p.x(source.lon) + 9} y={p.y(sourceLat) + 4}>
                          {source.name}
                          {clipped ? '（图幅南缘）' : ''}
                        </text>
                      </>
                    );
                  })()}
                </g>
              ))}
              {MONTHLY_RAIN.map((row) => (
                <g key={row.id}>
                  <circle className="cb-city" cx={p.x(row.lon)} cy={p.y(row.lat)} r={state.step === 2 ? 4 : 3} />
                  <text className="cb-city-label" x={p.x(row.lon) + 5} y={p.y(row.lat) + 4}>
                    {row.name}
                    {state.step === 2 ? ` ${row.values[extra.month - 1]}mm` : ''}
                  </text>
                </g>
              ))}
              {picked && pickedRain !== null ? (
                <g transform={`translate(${p.x(picked.lon)},${p.y(picked.lat)})`}>
                  <circle r={7} fill="none" stroke="#b23a38" strokeWidth={2} />
                  <circle r={2.5} fill="#b23a38" />
                </g>
              ) : null}
            </>
          )}
        </ChinaMap>
      </MapWrap>
      {state.step === 2 ? <MonthlyRainPanel month={extra.month} /> : null}
      {state.step === 3 ? <AnnualRainPanel year={extra.rainYear} /> : null}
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
        <ControlSection title="冬 / 夏季风" note="风向相反">
          <PresetPills
            items={[
              { key: 'winter', label: '冬季风' },
              { key: 'summer', label: '夏季风' },
            ]}
            active={extra.season}
            onSelect={(key) => {
              if (key === 'winter') patch({ season: 'winter', month: 1 });
              else patch({ season: 'summer', month: 7 });
            }}
          />
          <ToggleSwitch
            checked={extra.showIsohyets}
            onChange={(checked) => patch({ showIsohyets: checked })}
            label="年降水量分级与等降水量线"
            hint="800mm 线大致沿秦岭—淮河，400mm 线东北—西南走向"
          />
        </ControlSection>

        <ControlSection title="月份与雨带" note={state.play ? '播放中' : '拖动看雨带推移'}>
          <TickSlider
            label="月份"
            value={extra.month}
            min={1}
            max={12}
            step={1}
            unit="月"
            onChange={(value) => setMonth(value)}
          />
          <button type="button" className={`cb-chip${state.play ? ' on' : ''}`} onClick={() => engine.togglePlay?.()}>
            {state.play ? '暂停推移' : '播放雨带推移'}
          </button>
          <p className="cb-hintline">
            {MONTH_NAMES[extra.month - 1]}：{rainBeltName(extra.month)}
            {beltVisible ? `（雨带中心约 ${beltLat}°N）` : ''}。
          </p>
        </ControlSection>

        {state.step === 3 ? (
          <ControlSection title="年际变化" note="1956—2022（示意）">
            <TickSlider
              label="年份"
              value={extra.rainYear || 1956}
              min={1956}
              max={2022}
              step={1}
              unit="年"
              onChange={(value) => patch({ rainYear: value })}
            />
            <div className="cb-bars">
              {DRY_WET_ZONES.map((zone) => (
                <div key={zone.key} className="cb-bar">
                  <span>{zone.name}</span>
                  <i style={{ background: zone.color }} />
                  <b>{zone.range.replace('年降水量 ', '')}</b>
                </div>
              ))}
            </div>
          </ControlSection>
        ) : null}

        <div className="n-readouts">
          <Readout label="季节" value={extra.season === 'winter' ? '冬季风' : '夏季风'} tone="blue" />
          <Readout label="雨带纬度" value={beltVisible ? `${beltLat}°N` : '—'} tone="green" />
          <Readout
            label="点选地年降水"
            value={pickedRain !== null ? `${Math.round(pickedRain)}` : '点地图'}
            unit={pickedRain !== null ? 'mm' : undefined}
            tone="amber"
          />
        </div>
        {picked && pickedRain !== null ? (
          <p className="cb-hintline">
            该地年降水量约 {Math.round(pickedRain)}mm，属于{dryWetAt(picked.lon, picked.lat).name}（{dryWetAt(picked.lon, picked.lat).note}）。
          </p>
        ) : null}

        <ChinaNotesTail
          page={page}
          steps={STEPS}
          step={state.step}
          onStep={engineApi.setStep}
          think={<ThinkBlock page={page} extra="雨热同期：夏季风带来高温多雨，正好是农作物生长最快的季节，对农业有利；但夏季风不稳定，势力强弱的年际变化会造成旱涝。" />}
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
      zoomTitle="季风 · 风向与雨带"
    />
  );
}
