import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { geoEquirectangular, geoPath, type GeoPermissibleObjects } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import land110m from 'world-atlas/land-110m.json';
import { countryFeature } from '@/data/geo/countryOutlines';
import type { TheaterViewOption } from '@/contracts/scene3d';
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
  boolOf,
  numOf,
  strOf,
  useLessonRuntime,
} from './_lessonKit';
import './tshirt.css';

const page = pageBySlug.get('tshirt')!;

const STEPS = ['发展水平与 HDI', '一件 T 恤的旅行', '南极臭氧洞', '国际合作的形式'] as const;

const VIEWS: TheaterViewOption[] = [
  ['overview', '全球供应链全景', '全景'],
  ['supply', '贴近看供应链', '供应链'],
  ['southPole', '南极臭氧洞', '南极'],
  ['europeAsia', '欧亚大陆', '欧亚'],
];

const NODES = [
  { key: 'cotton', zh: '棉田', place: '中国新疆', lat: 41.2, lon: 80.3, note: '种出棉花' },
  { key: 'spin', zh: '纺纱', place: '中国河南', lat: 34.7, lon: 113.6, note: '棉纤维纺成纱线' },
  { key: 'weave', zh: '织布', place: '土耳其', lat: 41, lon: 29, note: '纱线织成坯布' },
  { key: 'dye', zh: '印染', place: '意大利', lat: 45.8, lon: 9.1, note: '染上颜色与图案' },
  { key: 'sew', zh: '缝制', place: '越南', lat: 10.8, lon: 106.7, note: '裁剪缝成 T 恤' },
  { key: 'port', zh: '港口', place: '中国深圳', lat: 22.6, lon: 114.3, note: '装进集装箱' },
  { key: 'closet', zh: '衣柜', place: '美国纽约', lat: 40.7, lon: -74, note: '走进你的衣柜' },
] as const;

const MODES = [
  { key: 'ship', label: '海运', icon: '🚢', cost: '低', time: '25–35 天' },
  { key: 'rail', label: '中欧班列', icon: '🚂', cost: '中', time: '12–18 天' },
  { key: 'air', label: '空运', icon: '✈️', cost: '高', time: '2–4 天' },
] as const;

/** 发展水平填色：沿国界，不再用矩形色块。 */
const HDI_FILLS: readonly (readonly [string, string])[] = [
  ['840', '#1f6fb8'],
  ['124', '#1f6fb8'],
  ['826', '#1f6fb8'],
  ['276', '#1f6fb8'],
  ['250', '#1f6fb8'],
  ['036', '#1f6fb8'],
  ['392', '#1f6fb8'],
  ['156', '#f0c36a'],
  ['076', '#f0c36a'],
  ['643', '#f0c36a'],
  ['484', '#f0c36a'],
  ['356', '#d9633a'],
  ['360', '#d9633a'],
  ['710', '#b23a38'],
  ['566', '#b23a38'],
];

const HDI_COUNTRIES = [
  { key: 'cn', zh: '中国', hdi: 0.79, tier: '高', color: '#f0c36a', gdp: '1.27 万美元', industry: '制造业大国' },
  { key: 'uk', zh: '英国', hdi: 0.94, tier: '极高', color: '#1f6fb8', gdp: '4.9 万美元', industry: '金融与高端制造' },
  { key: 'in', zh: '印度', hdi: 0.64, tier: '中', color: '#d9633a', gdp: '0.25 万美元', industry: '服务与纺织' },
] as const;

const CASES = [
  { id: 'c1', text: '中国与巴西合作研制地球资源卫星', answer: 'south' },
  { id: 'c2', text: '德国向尼日利亚提供气候适应资金', answer: 'north' },
  { id: 'c3', text: '印度与南非联合生产仿制药', answer: 'south' },
  { id: 'c4', text: '日本向越南转让节能工厂技术', answer: 'north' },
  { id: 'c5', text: '中国与埃及共建苏伊士经贸合作区', answer: 'south' },
  { id: 'c6', text: '法国与塞内加尔合建海水淡化厂', answer: 'north' },
  { id: 'c7', text: '巴西与阿根廷共建跨境输电线路', answer: 'south' },
  { id: 'c8', text: '加拿大与印度尼西亚合作碳交易', answer: 'north' },
] as const;

type CaseAnswer = 'north' | 'south';

const INITIAL_EXTRA = {
  supplyStep: 7,
  transportMode: 'ship',
  ozoneYear: 2022,
  showHdi: true,
};

const topology = land110m as unknown as Topology<{ land: GeometryCollection }>;
const landFeature = feature(topology, topology.objects.land) as unknown as GeoPermissibleObjects;
const MAP_W = 660;
const MAP_H = 380;

const OZONE_TABLE: ReadonlyArray<readonly [number, number]> = [
  [1979, 100],
  [1985, 1800],
  [1990, 2100],
  [2000, 2800],
  [2006, 2950],
  [2015, 2600],
  [2022, 2480],
  [2025, 2300],
];

const ozoneArea = (year: number): number => {
  const y = Math.max(1979, Math.min(2025, year));
  for (let index = 1; index < OZONE_TABLE.length; index += 1) {
    const [y0, a0] = OZONE_TABLE[index - 1];
    const [y1, a1] = OZONE_TABLE[index];
    if (y <= y1) return a0 + ((a1 - a0) * (y - y0)) / (y1 - y0);
  }
  return OZONE_TABLE[OZONE_TABLE.length - 1][1];
};

export default function TshirtLab() {
  const [hint, setHint] = useState('');
  const [answers, setAnswers] = useState<Record<string, CaseAnswer>>({});
  const playRef = useRef<() => void>(() => {});
  const runtime = useLessonRuntime({
    page,
    steps: STEPS,
    views: VIEWS,
    initialExtra: INITIAL_EXTRA,
    legend: (stepIndex) =>
      stepIndex === 2
        ? [
            ['臭氧洞', '#8a4f6e', 'fill'],
            ['南极大陆', '#dfe8ee', 'fill'],
            ['观测年份', '#b23a38', 'dot'],
          ]
        : [
            ['极高 HDI', '#1f6fb8', 'fill'],
            ['高 HDI', '#f0c36a', 'fill'],
            ['中 / 低 HDI', '#d9633a', 'fill'],
          ],
    onPlay: (stepIndex) => {
      if (stepIndex === 1 || stepIndex === 2) playRef.current();
    },
    onReset: () => {
      setHint('');
      setAnswers({});
    },
  });
  const { state, engine, patchExtra } = runtime;
  playRef.current = () => engine.togglePlay?.();
  const patchRef = useRef(patchExtra);
  patchRef.current = patchExtra;

  const supplyStep = numOf(state, 'supplyStep', 7);
  const transportMode = strOf(state, 'transportMode', 'ship');
  const ozoneYear = numOf(state, 'ozoneYear', 2022);
  const showHdi = boolOf(state, 'showHdi', true);
  const area = Math.round(ozoneArea(ozoneYear));
  const step = state.step;

  useEffect(() => {
    if (state.step === 0) {
      patchRef.current({ showHdi: true });
      engine.setView('overview');
    } else if (state.step === 1) {
      patchRef.current({ supplyStep: 7, transportMode: 'ship' });
      engine.setView('supply');
    } else if (state.step === 2) {
      patchRef.current({ ozoneYear: 2022 });
      engine.setView('southPole');
    } else {
      engine.setView('europeAsia');
    }
    setHint('');
    // 仅在切步时对齐 3D 默认机位与字段
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.step, state.resetSeq]);

  const patch = useCallback((partial: Record<string, unknown>) => patchRef.current(partial), []);

  const projection = useMemo(
    () =>
      geoEquirectangular().fitExtent(
        [
          [22, 34],
          [MAP_W - 22, MAP_H - 34],
        ],
        landFeature,
      ),
    [],
  );
  const path = useMemo(() => geoPath(projection), [projection]);
  const landPath = useMemo(() => path(landFeature) ?? '', [path]);
  const hdiPaths = useMemo(
    () =>
      HDI_FILLS.map(([id, color]) => {
        const item = countryFeature(id);
        const d = item ? path(item as unknown as GeoPermissibleObjects) ?? '' : '';
        return { id, color, d };
      }).filter((item) => item.d),
    [path],
  );

  const startJourney = () => {
    patch({ supplyStep: 0 });
    playRef.current();
    setHint('从棉田开始，按顺序点击 7 个节点。');
  };

  const tryNode = (index: number) => {
    if (index === supplyStep) {
      patch({ supplyStep: index + 1 });
      setHint(index === 6 ? 'T 恤已经走进纽约的衣柜。' : `到达「${NODES[index].zh}」：${NODES[index].note}。`);
    } else if (index < supplyStep) {
      setHint(`「${NODES[index].zh}」已经走过，继续找下一站。`);
    } else {
      setHint(`还没轮到「${NODES[index].zh}」，先找第 ${supplyStep + 1} 站。`);
    }
  };

  const classify = (id: string, answer: CaseAnswer) => {
    if (answers[id]) return;
    const item = CASES.find((entry) => entry.id === id);
    if (!item) return;
    setAnswers((current) => ({ ...current, [id]: answer }));
    setHint(
      item.answer === answer
        ? `答对了：${item.answer === 'north' ? '发达国家与发展中国家之间是南北对话。' : '发展中国家之间是南南合作。'}`
        : `再想想：${item.answer === 'north' ? '这类合作跨越发展中与发达经济体，是南北对话。' : '双方都是发展中国家，属于南南合作。'}`,
    );
  };

  const score = Object.entries(answers).filter(([id, answer]) => CASES.find((item) => item.id === id)?.answer === answer).length;

  const stage = (
    <div className={`lv-stage ts-stage${runtime.paused2d ? ' paused' : ''}`} key={step}>
      {step === 2 ? (
        <svg className="lv-svg ts-svg" viewBox={`0 0 ${MAP_W} ${MAP_H}`} role="img" aria-label="南极臭氧洞">
          <defs>
            <radialGradient id="ts-hole" cx="50%" cy="46%" r="52%">
              <stop offset="0%" stopColor="#6b3a5c" stopOpacity="0.9" />
              <stop offset="70%" stopColor="#8a4f6e" stopOpacity="0.62" />
              <stop offset="100%" stopColor="#8a4f6e" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect x="10" y="10" width={MAP_W - 20} height={MAP_H - 20} rx="12" fill="#e8eef0" stroke="#b7a98f" />
          <g transform="translate(196 196)">
            <circle r="142" fill="#d6e2e5" stroke="#6f6150" strokeWidth="1" />
            <circle r="112" fill="none" stroke="#9aa9ab" strokeWidth="0.7" strokeDasharray="3 4" />
            <circle r="82" fill="none" stroke="#9aa9ab" strokeWidth="0.7" strokeDasharray="3 4" />
            <circle r="52" fill="none" stroke="#9aa9ab" strokeWidth="0.7" strokeDasharray="3 4" />
            <path
              d="M0,-142 L122,-72 L122,72 L0,142 L-122,72 L-122,-72 Z"
              fill="#eef4f5"
              stroke="#8fa3a6"
              strokeWidth="0.8"
              strokeDasharray="4 3"
            />
            <ellipse cx="-12" cy="-26" rx={34 + (area / 2950) * 74} ry={26 + (area / 2950) * 58} fill="url(#ts-hole)" />
            <text x="0" y="-122" textAnchor="middle" fontSize="10" fill="#6f6150">
              南极洲
            </text>
            <text x="0" y="168" textAnchor="middle" fontSize="11" fill="#8a4f6e">
              {Math.round(ozoneYear)} 年 · 臭氧洞约 {area} 万 km²
            </text>
          </g>
          <g transform="translate(392 62)">
            <rect width="242" height="256" rx="10" fill="#fffdf6" fillOpacity="0.94" stroke="#cdbfa8" />
            <text x="16" y="24" fontSize="12" fill="#2f261e">
              臭氧洞面积变化（万 km²）
            </text>
            <path d="M20 214 H226" stroke="#cdbfa8" />
            <path d="M20 54 V214" stroke="#cdbfa8" />
            {OZONE_TABLE.map(([year, value], index) => {
              const x = 20 + ((year - 1979) / (2025 - 1979)) * 200;
              const y = 214 - (value / 3200) * 154;
              return index === 0 ? (
                <circle key={year} cx={x} cy={y} r="2.5" fill="#8a4f6e" />
              ) : (
                <circle key={year} cx={x} cy={y} r="2.5" fill="#8a4f6e" />
              );
            })}
            <polyline
              points={OZONE_TABLE.map(([year, value]) => `${20 + ((year - 1979) / 46) * 200},${214 - (value / 3200) * 154}`).join(' ')}
              fill="none"
              stroke="#8a4f6e"
              strokeWidth="2"
            />
            <line
              x1={20 + ((ozoneYear - 1979) / 46) * 200}
              y1="48"
              x2={20 + ((ozoneYear - 1979) / 46) * 200}
              y2="214"
              stroke="#b23a38"
              strokeDasharray="3 3"
            />
            <text x="20" y="232" fontSize="8" fill="#6f6150">
              1979
            </text>
            <text x="198" y="232" fontSize="8" fill="#6f6150">
              2025
            </text>
            <text x="16" y="250" fontSize="8.5" fill="#6f6150">
              2006 年前后达到峰值，之后缓慢恢复。
            </text>
          </g>
        </svg>
      ) : (
        <svg className="lv-svg ts-svg" viewBox={`0 0 ${MAP_W} ${MAP_H}`} role="img" aria-label="全球发展与供应链">
          <defs>
            <clipPath id="ts-land">
              <path d={landPath} />
            </clipPath>
          </defs>
          <rect x="10" y="10" width={MAP_W - 20} height={MAP_H - 20} rx="12" fill="#e3edf0" stroke="#b7a98f" />
          <path d={landPath} fill="#efe4c8" stroke="#6f6150" strokeWidth="0.9" strokeLinejoin="round" />
          {step === 0 && showHdi ? (
            <g clipPath="url(#ts-land)" opacity="0.86">
              {hdiPaths.map((item) => (
                <path key={item.id} d={item.d} fill={item.color} />
              ))}
            </g>
          ) : null}
          {step === 1
            ? NODES.map((node, index) => {
                const point = projection([node.lon, node.lat]);
                if (!point) return null;
                const active = index < supplyStep;
                const current = index === supplyStep - 1;
                const next = NODES[index + 1];
                const nextPoint = next ? projection([next.lon, next.lat]) : null;
                return (
                  <g key={node.key}>
                    {nextPoint && active ? (
                      <path
                        d={`M${point[0]},${point[1]} Q${(point[0] + nextPoint[0]) / 2},${(point[1] + nextPoint[1]) / 2 - 24} ${nextPoint[0]},${nextPoint[1]}`}
                        fill="none"
                        stroke="#c9771a"
                        strokeWidth="2"
                        strokeOpacity="0.7"
                        strokeDasharray="5 3"
                      />
                    ) : null}
                    <g onClick={() => tryNode(index)} style={{ cursor: 'pointer' }}>
                      <circle
                        cx={point[0]}
                        cy={point[1]}
                        r={current ? 9 : 6}
                        fill={active ? '#b23a38' : '#fffdf6'}
                        stroke={active ? '#b23a38' : '#6f6150'}
                        strokeWidth="1.4"
                      />
                      <text x={point[0]} y={point[1] + 3} textAnchor="middle" fontSize={current ? 8 : 6.5} fill={active ? '#fff8ec' : '#6f6150'}>
                        {index + 1}
                      </text>
                      <text x={point[0] + 10} y={point[1] - 8} fontSize="9" fill={active ? '#b23a38' : '#4a3f34'}>
                        {node.zh}
                      </text>
                    </g>
                  </g>
                );
              })
            : null}
          {step === 0
            ? HDI_COUNTRIES.map((country, index) => (
                <g key={country.key} transform={`translate(${498 - index * 96} ${332})`}>
                  <rect width="84" height="30" rx="8" fill="#fffdf6" stroke="#cdbfa8" />
                  <circle cx="13" cy="15" r="5" fill={country.color} />
                  <text x="23" y="12" fontSize="8.5" fill="#2f261e">
                    {country.zh}
                  </text>
                  <text x="23" y="23" fontSize="7.5" fill="#6f6150">
                    HDI {country.hdi}
                  </text>
                </g>
              ))
            : null}
          {step === 3 ? (
            <g>
              <circle cx="555" cy="104" r="5" fill="#2b67a3" />
              <text x="564" y="101" fontSize="8.5" fill="#2b67a3">
                WTO · 日内瓦
              </text>
              <circle cx="150" cy="116" r="5" fill="#b23a38" />
              <text x="159" y="113" fontSize="8.5" fill="#b23a38">
                UN · 纽约
              </text>
              <text x="24" y="356" fontSize="9" fill="#6f6150">
                案例：8 组合作，判断它们属于“南北对话”还是“南南合作”。
              </text>
            </g>
          ) : null}
        </svg>
      )}
      {step === 3 ? (
        <div className="ts-cases">
          {CASES.map((item) => {
            const picked = answers[item.id];
            return (
              <div key={item.id} className={`ts-case${picked ? (picked === item.answer ? ' ok' : ' no') : ''}`}>
                <span>{item.text}</span>
                <div>
                  <button type="button" className={picked === 'north' ? 'on' : undefined} onClick={() => classify(item.id, 'north')} disabled={Boolean(picked)}>
                    南北对话
                  </button>
                  <button type="button" className={picked === 'south' ? 'on' : undefined} onClick={() => classify(item.id, 'south')} disabled={Boolean(picked)}>
                    南南合作
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
      <div className="lv-hud">
        <div className="lv-hud-card">
          <span>{step === 0 ? 'HDI' : step === 1 ? '供应链' : step === 2 ? '臭氧洞' : '合作得分'}</span>
          <b>
            {step === 0
              ? '四档'
              : step === 1
                ? `${supplyStep} / 7`
                : step === 2
                  ? `${area} 万 km²`
                  : `${score} / 8`}
          </b>
          <span className="lv-mono">
            {step === 1 ? MODES.find((mode) => mode.key === transportMode)?.label : step === 2 ? `${Math.round(ozoneYear)} 年` : '示意数据'}
          </span>
        </div>
      </div>
      {hint ? <p className="ts-toast">{hint}</p> : null}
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
            '人类发展指数把收入、教育和健康放在一起看；国家之间的发展水平差异，是国际合作的起点。',
            '一件 T 恤的 7 个环节可能分布在 5 个国家；海运、班列、空运各有成本与时效。',
            '1979—2025 年，南极臭氧洞先扩大后缓慢恢复；这是一个全球环境治理的长期案例。',
            '发达国家与发展中国家之间的合作叫南北对话；发展中国家之间的合作叫南南合作。',
          ][step]
        }
      />
      <div className="n-body">
        {step === 0 ? (
          <>
            <ControlSection title="三国对照" note="HDI 越高，发展水平越高">
              <div className="ts-hdi-list">
                {HDI_COUNTRIES.map((country) => (
                  <div key={country.key} className="ts-hdi-row">
                    <i style={{ background: country.color }} />
                    <b>{country.zh}</b>
                    <span>HDI {country.hdi}</span>
                    <small>{country.industry}</small>
                  </div>
                ))}
              </div>
              <ToggleSwitch checked={showHdi} onChange={(value) => patch({ showHdi: value })} label="显示 HDI 分色" hint="关掉后回到自然地表" />
            </ControlSection>
            <div className="lv-readouts">
              <Readout label="中国 HDI" value={0.79} tone="amber" />
              <Readout label="英国 HDI" value={0.94} tone="blue" />
              <Readout label="印度 HDI" value={0.64} tone="red" />
            </div>
          </>
        ) : null}

        {step === 1 ? (
          <>
            <ControlSection title="按顺序走完供应链" note="点地图节点或下面按钮">
              <div className="ts-node-list">
                {NODES.map((node, index) => (
                  <button
                    key={node.key}
                    type="button"
                    className={`ts-node${index < supplyStep ? ' done' : ''}${index === supplyStep ? ' next' : ''}`}
                    onClick={() => tryNode(index)}
                  >
                    <i>{index + 1}</i>
                    <span>
                      <b>{node.zh}</b>
                      <small>{node.place}</small>
                    </span>
                  </button>
                ))}
              </div>
              <button type="button" className="ts-reset" onClick={startJourney}>
                从头走一遍
              </button>
            </ControlSection>
            <ControlSection title="换一种运输方式" note="成本 / 时效">
              <PresetPills
                items={MODES.map((mode) => ({ key: mode.key, label: `${mode.icon} ${mode.label}` }))}
                active={transportMode}
                onSelect={(key) => patch({ transportMode: key })}
              />
              <p className="ts-mini">
                {MODES.find((mode) => mode.key === transportMode)?.label}：成本
                {MODES.find((mode) => mode.key === transportMode)?.cost}，约
                {MODES.find((mode) => mode.key === transportMode)?.time}。
              </p>
            </ControlSection>
          </>
        ) : null}

        {step === 2 ? (
          <>
            <ControlSection title="拨动观测年份" note="看臭氧洞面积">
              <TickSlider
                label="年份"
                value={Math.round(ozoneYear)}
                min={1979}
                max={2025}
                step={1}
                unit="年"
                onChange={(value) => patch({ ozoneYear: value })}
              />
              <PresetPills
                items={[
                  { key: '1985', label: '1985' },
                  { key: '2000', label: '2000' },
                  { key: '2006', label: '2006' },
                  { key: '2022', label: '2022' },
                  { key: '2025', label: '2025' },
                ]}
                active={String(Math.round(ozoneYear))}
                onSelect={(key) => patch({ ozoneYear: Number(key) })}
              />
            </ControlSection>
            <div className="lv-readouts">
              <Readout label="臭氧洞面积" value={area} unit="万 km²" tone="red" />
              <Readout label="峰值年份" value="2006" tone="amber" />
              <Readout label="保护行动" value="蒙特利尔议定书" tone="green" />
            </div>
          </>
        ) : null}

        {step === 3 ? (
          <>
            <ControlSection title="判断合作类型" note={`已答 ${Object.keys(answers).length} / 8`}>
              <div className="ts-legend-row">
                <span>
                  <i className="north" /> 南北对话：发达 + 发展中
                </span>
                <span>
                  <i className="south" /> 南南合作：发展中 + 发展中
                </span>
              </div>
              <button
                type="button"
                className="ts-reset"
                onClick={() => {
                  setAnswers({});
                  setHint('');
                }}
              >
                重新作答
              </button>
            </ControlSection>
            <div className="lv-readouts">
              <Readout label="答对" value={score} unit="/ 8" tone="green" />
              <Readout label="总部" value="UN / WTO" tone="blue" />
              <Readout label="主题" value="合作与发展" tone="red" />
            </div>
          </>
        ) : null}

        <LessonPoints page={page} step={step} />
        <LessonThink page={page} note={hint || '判断合作类型时，先看双方是谁：发达与发展中之间，还是发展中国家之间。'} />
        <LessonQuiz page={page} />
      </div>
      <LessonPager step={step} total={STEPS.length} onStep={runtime.setStep} />
    </>
  );

  return <LessonBook runtime={runtime} stage={stage} notes={notes} onTogglePlay={() => engine.togglePlay?.()} />;
}
