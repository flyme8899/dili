import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { geoEquirectangular, geoGraticule10, geoPath, type GeoPermissibleObjects } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import land110m from 'world-atlas/land-110m.json';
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
  numOf,
  strOf,
  useLessonRuntime,
} from './_lessonKit';
import './language.css';

const page = pageBySlug.get('language')!;

const STEPS = [
  '联合国六种正式语言',
  '人数最多与范围最广',
  '三大宗教的传播',
  '教堂 · 清真寺 · 佛寺',
] as const;

const VIEWS: TheaterViewOption[] = [
  ['overview', '语言与建筑全景', '全景'],
  ['globe', '看语言地球', '地球'],
  ['church', '看教堂', '教堂'],
  ['mosque', '看清真寺', '清真寺'],
  ['temple', '看佛寺', '佛寺'],
];

interface LangDef {
  key: string;
  zh: string;
  phrase: string;
  pinyin: string;
  speech: string;
  speechLang: string;
  color: string;
  lat: number;
  lon: number;
  speakers: number;
  countries: number;
  countriesText: string;
  spread: ReadonlyArray<readonly [number, number]>;
}

const LANGS: readonly LangDef[] = [
  {
    key: 'zh',
    zh: '汉语',
    phrase: '你好',
    pinyin: 'Nǐ hǎo',
    speech: '你好',
    speechLang: 'zh-CN',
    color: '#b23a38',
    lat: 34,
    lon: 108,
    speakers: 9.2,
    countries: 3,
    countriesText: '中国、新加坡等',
    spread: [[35, 139], [1.3, 103.8], [-6, 107], [22, 114], [45, -73], [49, -123], [21, 106]],
  },
  {
    key: 'en',
    zh: '英语',
    phrase: 'Hello',
    pinyin: 'Hello',
    speech: 'Hello',
    speechLang: 'en-US',
    color: '#2b67a3',
    lat: 51.5,
    lon: -0.1,
    speakers: 3.8,
    countries: 67,
    countriesText: '英国、美国、澳大利亚等',
    spread: [[40, -74], [-33.9, 151.2], [28.6, 77.2], [1.3, 103.8], [-26.2, 28], [6.5, 3.4], [-1.3, 36.8]],
  },
  {
    key: 'fr',
    zh: '法语',
    phrase: 'Bonjour',
    pinyin: 'Bonjour',
    speech: 'Bonjour',
    speechLang: 'fr-FR',
    color: '#7b4fa0',
    lat: 48.8,
    lon: 2.3,
    speakers: 0.8,
    countries: 29,
    countriesText: '法国、加拿大、非洲多国',
    spread: [[5.3, -4], [36.8, 3], [14.7, -17], [-18.9, 47.5], [45.5, -73.6], [50.8, 4.4]],
  },
  {
    key: 'ru',
    zh: '俄语',
    phrase: 'Привет',
    pinyin: 'Privet',
    speech: 'Привет',
    speechLang: 'ru-RU',
    color: '#3d7a4f',
    lat: 55.7,
    lon: 37.6,
    speakers: 1.5,
    countries: 4,
    countriesText: '俄罗斯、白俄罗斯等',
    spread: [[43.2, 76.9], [41.3, 69.3], [59.9, 30.3], [53.9, 27.6], [50.4, 30.5]],
  },
  {
    key: 'es',
    zh: '西班牙语',
    phrase: '¡Hola!',
    pinyin: 'Hola',
    speech: 'Hola',
    speechLang: 'es-ES',
    color: '#c9771a',
    lat: 40.4,
    lon: -3.7,
    speakers: 4.9,
    countries: 21,
    countriesText: '西班牙、墨西哥、阿根廷等',
    spread: [[19.4, -99.1], [-34.6, -58.4], [-33.4, -70.6], [4.7, -74], [-12, -77], [14.6, -90.5]],
  },
  {
    key: 'ar',
    zh: '阿拉伯语',
    phrase: 'مرحبا',
    pinyin: 'Marhaban',
    speech: 'مرحبا',
    speechLang: 'ar-SA',
    color: '#1d4f86',
    lat: 24.7,
    lon: 46.7,
    speakers: 3.2,
    countries: 25,
    countriesText: '沙特、埃及、阿尔及利亚等',
    spread: [[30, 31.2], [33.9, 35.5], [33.6, -7.6], [36.8, 3], [25.2, 55.3], [15.4, 44.2]],
  },
];

interface ReligionDef {
  key: string;
  zh: string;
  building: string;
  buildingZh: string;
  color: string;
  lat: number;
  lon: number;
  origin: string;
  year: string;
  note: string;
  spread: ReadonlyArray<{ lat: number; lon: number; y0: number; y1: number }>;
}

const RELIGIONS: readonly ReligionDef[] = [
  {
    key: 'christian',
    zh: '基督教',
    building: 'church',
    buildingZh: '哥特式尖顶教堂',
    color: '#c8452e',
    lat: 31.8,
    lon: 35.2,
    origin: '巴勒斯坦地区',
    year: '公元 1 世纪',
    note: '欧洲、美洲、大洋洲分布最广',
    spread: [
      { lat: 41.9, lon: 12.5, y0: 40, y1: 400 },
      { lat: 48.8, lon: 2.3, y0: 100, y1: 600 },
      { lat: 40, lon: -74, y0: 1500, y1: 1750 },
      { lat: -23.5, lon: -46.6, y0: 1500, y1: 1800 },
      { lat: 6.5, lon: 3.4, y0: 1500, y1: 1900 },
      { lat: -33.9, lon: 151.2, y0: 1780, y1: 1900 },
      { lat: 55.7, lon: 37.6, y0: 900, y1: 1400 },
    ],
  },
  {
    key: 'islam',
    zh: '伊斯兰教',
    building: 'mosque',
    buildingZh: '穹顶宣礼塔清真寺',
    color: '#3d7a4f',
    lat: 21.4,
    lon: 39.8,
    origin: '阿拉伯半岛',
    year: '公元 7 世纪',
    note: '西亚、北非、东南亚分布集中',
    spread: [
      { lat: 30, lon: 31.2, y0: 640, y1: 900 },
      { lat: 33.9, lon: 35.5, y0: 640, y1: 900 },
      { lat: 41, lon: 29, y0: 700, y1: 1100 },
      { lat: 6.5, lon: 3.4, y0: 1000, y1: 1500 },
      { lat: 24.7, lon: 46.7, y0: 610, y1: 800 },
      { lat: 33.6, lon: -7.6, y0: 700, y1: 1100 },
      { lat: 1.3, lon: 103.8, y0: 1200, y1: 1600 },
    ],
  },
  {
    key: 'buddhism',
    zh: '佛教',
    building: 'temple',
    buildingZh: '飞檐宝塔佛寺',
    color: '#c9771a',
    lat: 25.6,
    lon: 85.1,
    origin: '古印度北部',
    year: '公元前 6 世纪',
    note: '东亚、东南亚传播最广',
    spread: [
      { lat: 27.5, lon: 90.5, y0: -480, y1: -200 },
      { lat: 16.8, lon: 96.2, y0: -400, y1: 100 },
      { lat: 13.7, lon: 100.5, y0: -300, y1: 300 },
      { lat: 35, lon: 138, y0: 500, y1: 800 },
      { lat: 28.6, lon: 77.2, y0: -300, y1: 100 },
      { lat: 34, lon: 108, y0: 0, y1: 600 },
      { lat: -7, lon: 110, y0: 300, y1: 800 },
    ],
  },
];

const INITIAL_EXTRA = {
  selectedLang: 'zh',
  audioPhrase: '你好',
  religion: 'christian',
  timelineYear: 2020,
  buildingKey: '',
};

const topology = land110m as unknown as Topology<{ land: GeometryCollection }>;
const landFeature = feature(topology, topology.objects.land) as unknown as GeoPermissibleObjects;

const MAP_W = 660;
const MAP_H = 380;

type Metric = 'speakers' | 'countries';

const formatYear = (year: number): string =>
  year < 0 ? `公元前 ${Math.abs(Math.round(year))} 年` : `${Math.round(year)} 年`;

export default function LanguageLab() {
  const [metric, setMetric] = useState<Metric>('speakers');
  const [showLabels, setShowLabels] = useState(true);
  const [hint, setHint] = useState('');
  const playRef = useRef<() => void>(() => {});
  const runtime = useLessonRuntime({
    page,
    steps: STEPS,
    views: VIEWS,
    initialExtra: INITIAL_EXTRA,
    legend: (step) =>
      step === 2
        ? RELIGIONS.map((item) => [item.zh, item.color, 'dot'] as const)
        : [
            ['选中的语言', '#b23a38', 'dot'],
            ['传播方向', '#2b67a3', 'line'],
            ['发源地', '#c98a2e', 'dot'],
          ],
    onPlay: (stepIndex) => {
      if (stepIndex < 3) playRef.current();
    },
    onReset: () => {
      setMetric('speakers');
      setShowLabels(true);
      setHint('');
    },
  });
  const { state, engine, patchExtra } = runtime;
  playRef.current = () => engine.togglePlay?.();
  const patchRef = useRef(patchExtra);
  patchRef.current = patchExtra;

  const selectedLang = useMemo(
    () => LANGS.find((item) => item.key === strOf(state, 'selectedLang', 'zh')) ?? LANGS[0],
    [state],
  );
  const religion = useMemo(
    () => RELIGIONS.find((item) => item.key === strOf(state, 'religion', 'christian')) ?? RELIGIONS[0],
    [state],
  );
  const timelineYear = numOf(state, 'timelineYear', 2020);
  const buildingKey = strOf(state, 'buildingKey', '');

  useEffect(() => {
    if (state.step === 0) {
      patchRef.current({ selectedLang: 'zh', audioPhrase: '你好', religion: '', buildingKey: '' });
      engine.setView('globe');
    } else if (state.step === 1) {
      engine.setView('globe');
    } else if (state.step === 2) {
      patchRef.current({ religion: 'christian', buildingKey: '' });
      engine.setView('globe');
    } else {
      patchRef.current({ buildingKey: 'church', religion: 'christian' });
      engine.setView('church');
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
          [24, 34],
          [MAP_W - 24, MAP_H - 34],
        ],
        landFeature,
      ),
    [],
  );
  const path = useMemo(() => geoPath(projection), [projection]);
  const landPath = useMemo(() => path(landFeature) ?? '', [path]);
  const graticulePath = useMemo(
    () => path(geoGraticule10() as unknown as GeoPermissibleObjects) ?? '',
    [path],
  );
  const halfSpan = useMemo(() => {
    const west = projection([-180, 0]);
    const east = projection([180, 0]);
    return west && east ? Math.abs(east[0] - west[0]) / 2 : MAP_W / 2;
  }, [projection]);

  const arcPath = (x0: number, y0: number, x1: number, y1: number, mode: 'rel' | 'lang'): string => {
    const mx = (x0 + x1) / 2;
    const my =
      mode === 'rel'
        ? (y0 + y1) / 2 - Math.abs(x1 - x0) * 0.18 - 16
        : Math.min(y0, y1) - 18 - Math.abs(x1 - x0) * 0.12;
    return `M${x0},${y0} Q${mx},${my} ${x1},${y1}`;
  };

  const wrappedArcs = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    mode: 'rel' | 'lang',
  ): Array<{ d: string; shift: number }> => {
    const dx = x1 - x0;
    if (Math.abs(dx) <= halfSpan + 4) return [{ d: arcPath(x0, y0, x1, y1, mode), shift: 0 }];
    const wrap = dx < 0 ? MAP_W : -MAP_W;
    const d = arcPath(x0, y0, x1 + wrap, y1, mode);
    return [
      { d, shift: 0 },
      { d, shift: -wrap },
    ];
  };

  const speak = (item: LangDef) => {
    patch({ selectedLang: item.key, audioPhrase: item.phrase, religion: '', buildingKey: '' });
    setHint(`正在朗读「${item.phrase}」 · ${item.zh}`);
    try {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(item.speech);
        utterance.lang = item.speechLang;
        utterance.rate = 0.82;
        utterance.pitch = 1;
        window.speechSynthesis.speak(utterance);
        return;
      }
    } catch {
      /* 继续使用 WebAudio 提示音兜底 */
    }
    try {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const audio = new Ctor();
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'sine';
      osc.frequency.value = 523.25;
      gain.gain.setValueAtTime(0.0001, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.12, audio.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.32);
      osc.connect(gain).connect(audio.destination);
      osc.start();
      osc.stop(audio.currentTime + 0.35);
      osc.addEventListener('ended', () => void audio.close());
    } catch {
      /* 静音环境不阻塞实验 */
    }
  };

  const pickReligion = (item: ReligionDef) => {
    patch({ religion: item.key, buildingKey: item.building, selectedLang: '', audioPhrase: '' });
    engine.setView(item.building);
    setHint(`${item.zh}发源于${item.origin}，${item.note}。`);
  };

  const pickBuilding = (building: string) => {
    const item = RELIGIONS.find((entry) => entry.building === building) ?? RELIGIONS[0];
    patch({ religion: item.key, buildingKey: item.building });
    engine.setView(item.building);
    setHint(`${item.zh} · ${item.buildingZh}`);
  };

  const step = state.step;
  const metricValue = (item: LangDef) => (metric === 'speakers' ? item.speakers : item.countries);
  const metricMax = metric === 'speakers' ? 9.2 : 67;
  const metricUnit = metric === 'speakers' ? '亿' : '个';
  const maxLang = [...LANGS].sort((a, b) => metricValue(b) - metricValue(a))[0];

  const stage = (
    <div className={`lv-stage lang-stage${runtime.paused2d ? ' paused' : ''}`}>
      <div className="lv-legend">
        {step === 2 ? (
          RELIGIONS.map((item) => (
            <span key={item.key}>
              <i style={{ borderColor: item.color }} />
              {item.zh}
            </span>
          ))
        ) : (
          <>
            <span>
              <i style={{ borderColor: selectedLang.color }} />
              {selectedLang.zh}
            </span>
            <span>
              <i style={{ borderColor: '#2b67a3', borderTopStyle: 'dashed' }} />
              传播与分布
            </span>
          </>
        )}
      </div>
      <svg className="lv-svg lg-svg" viewBox={`0 0 ${MAP_W} ${MAP_H}`} role="img" aria-label="语言与宗教分布图">
        <defs>
          <linearGradient id="lg-sea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#dce9ec" />
            <stop offset="100%" stopColor="#c7dce1" />
          </linearGradient>
          <filter id="lg-soft" x="-20%" y="-20%" width="140%" height="140%">
            <feTurbulence baseFrequency="0.012" numOctaves="2" seed="7" result="noise" />
            <feDisplacementMap in="SourceGraphic" in2="noise" scale="1.1" />
          </filter>
          <clipPath id="lg-map-clip">
            <rect x="10" y="10" width={MAP_W - 20} height={MAP_H - 20} rx="12" />
          </clipPath>
        </defs>
        <rect x="10" y="10" width={MAP_W - 20} height={MAP_H - 20} rx="12" fill="url(#lg-sea)" stroke="#b7a98f" />
        <path d={graticulePath} fill="none" stroke="#8aa2a6" strokeOpacity="0.28" strokeWidth="0.6" />
        <path d={landPath} fill="#efe4c8" stroke="#6f6150" strokeWidth="0.9" strokeLinejoin="round" filter="url(#lg-soft)" />

        {step === 2
          ? RELIGIONS.map((item) => {
              const active = item.key === religion.key;
              const origin = projection([item.lon, item.lat]);
              if (!origin) return null;
              return (
                <g key={item.key} className={active ? 'lg-rel on' : 'lg-rel'}>
                  <g clipPath="url(#lg-map-clip)">
                    {item.spread.map((point, index) => {
                      if (timelineYear < point.y0) return null;
                      const target = projection([point.lon, point.lat]);
                      if (!target) return null;
                      const grown = Math.min(1, (timelineYear - point.y0) / Math.max(60, point.y1 - point.y0));
                      return wrappedArcs(origin[0], origin[1], target[0], target[1], 'rel').map((arc, arcIndex) => (
                        <path
                          key={`${item.key}-${index}-${arcIndex}`}
                          d={arc.d}
                          transform={arc.shift ? `translate(${arc.shift} 0)` : undefined}
                          fill="none"
                          stroke={item.color}
                          strokeWidth={active ? 2 : 1}
                          strokeOpacity={active ? 0.35 + grown * 0.55 : 0.12}
                          strokeDasharray="5 4"
                        />
                      ));
                    })}
                  </g>
                  <circle cx={origin[0]} cy={origin[1]} r={active ? 7 : 4} fill={item.color} stroke="#fff8ec" strokeWidth="1.5" />
                  {showLabels ? (
                    <text x={origin[0] + 8} y={origin[1] - 7} fontSize="10" fill={item.color}>
                      {item.zh}
                    </text>
                  ) : null}
                </g>
              );
            })
          : LANGS.map((item) => {
              const active = item.key === selectedLang.key;
              const origin = projection([item.lon, item.lat]);
              if (!origin) return null;
              return (
                <g
                  key={item.key}
                  className={active ? 'lg-lang on' : 'lg-lang'}
                  onClick={() => speak(item)}
                  style={{ cursor: 'pointer' }}
                >
                  {active ? (
                    <g clipPath="url(#lg-map-clip)">
                      {item.spread.map((point, index) => {
                        const target = projection([point[0], point[1]]);
                        if (!target) return null;
                        return wrappedArcs(origin[0], origin[1], target[0], target[1], 'lang').map((arc, arcIndex) => (
                          <path
                            key={`${index}-${arcIndex}`}
                            d={arc.d}
                            transform={arc.shift ? `translate(${arc.shift} 0)` : undefined}
                            fill="none"
                            stroke={item.color}
                            strokeWidth="1.8"
                            strokeOpacity="0.62"
                            strokeDasharray="4 3"
                          />
                        ));
                      })}
                    </g>
                  ) : null}
                  <circle cx={origin[0]} cy={origin[1]} r={active ? 7 : 3.6} fill={item.color} stroke="#fff8ec" strokeWidth="1.4" />
                  <text
                    x={origin[0] + 8}
                    y={origin[1] - 6}
                    fontSize={active ? 11 : 9}
                    fill={active ? item.color : '#6f6150'}
                    opacity={active ? 1 : 0.75}
                  >
                    {item.zh}
                  </text>
                </g>
              );
            })}

        {step === 1 ? (
          <g className="lg-bars">
            <rect x="368" y="52" width="262" height="266" rx="10" fill="#fffdf6" fillOpacity="0.92" stroke="#cdbfa8" />
            <text x="386" y="78" fontSize="13" fill="#2f261e">
              {metric === 'speakers' ? '母语使用人数（亿）' : '使用国家数量（个）'}
            </text>
            {[...LANGS]
              .sort((a, b) => metricValue(b) - metricValue(a))
              .map((item, index) => {
                const width = (metricValue(item) / metricMax) * 190;
                const y = 96 + index * 32;
                return (
                  <g key={item.key}>
                    <text x="386" y={y + 10} fontSize="9.5" fill="#4a3f34">
                      {item.zh}
                    </text>
                    <rect x="430" y={y} width="200" height="12" rx="6" fill="#f1eadb" />
                    <rect x="430" y={y} width={width} height="12" rx="6" fill={item.color} fillOpacity="0.82" />
                    <text x="636" y={y + 9} fontSize="8.5" textAnchor="end" fill="#6f6150">
                      {metricValue(item)}
                      {metricUnit}
                    </text>
                  </g>
                );
              })}
            <text x="386" y="302" fontSize="8.5" fill="#6f6150">
              {metric === 'speakers' ? '汉语使用人数最多' : '英语使用范围最广'} · 数据为示意
            </text>
          </g>
        ) : null}

        {step === 3 ? (
          <g className="lg-buildings">
            <BuildingChurch x={140} y={270} active={buildingKey === 'church'} onClick={() => pickBuilding('church')} />
            <BuildingMosque x={330} y={270} active={buildingKey === 'mosque'} onClick={() => pickBuilding('mosque')} />
            <BuildingTemple x={520} y={270} active={buildingKey === 'temple'} onClick={() => pickBuilding('temple')} />
            {showLabels ? (
              <>
                <text x="140" y="300" textAnchor="middle" fontSize="11" fill="#2f261e">
                  哥特式教堂
                </text>
                <text x="330" y="300" textAnchor="middle" fontSize="11" fill="#2f261e">
                  穹顶清真寺
                </text>
                <text x="520" y="300" textAnchor="middle" fontSize="11" fill="#2f261e">
                  飞檐佛寺
                </text>
              </>
            ) : null}
          </g>
        ) : null}
      </svg>
      <div className="lv-hud">
        <div className="lv-hud-card">
          <span>{step === 2 ? '当前宗教' : '当前语言'}</span>
          <b>{step === 2 ? religion.zh : selectedLang.zh}</b>
          <span className="lv-mono">
            {step === 2
              ? formatYear(timelineYear)
              : `${selectedLang.speakers} 亿 · ${selectedLang.countries} 个国家`}
          </span>
        </div>
      </div>
      {hint ? <p className="lg-toast">{hint}</p> : null}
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
            '汉语、英语、法语、俄语、西班牙语和阿拉伯语，是联合国的六种正式语言。',
            '汉语使用人数最多，英语使用范围最广；比较时先问一句：比的是人数，还是国家数？',
            '基督教、伊斯兰教和佛教发源于亚洲，沿着商路、移民与传教路线传播到世界各地。',
            '教堂看尖顶，清真寺看穹顶与宣礼塔，佛寺看飞檐与宝塔；建筑是信仰最直观的“名片”。',
          ][step]
        }
      />
      <div className="n-body">
        {step === 0 ? (
          <ControlSection title="点一张语言卡片" note="会朗读，也会同步 3D 地球">
            <div className="lg-lang-grid">
              {LANGS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={item.key === selectedLang.key ? 'lg-lang-card on' : 'lg-lang-card'}
                  onClick={() => speak(item)}
                >
                  <i style={{ background: item.color }} />
                  <b>{item.zh}</b>
                  <small>{item.phrase}</small>
                </button>
              ))}
            </div>
            <button type="button" className="lg-sound" onClick={() => speak(selectedLang)}>
              ▶ 听一听「{selectedLang.phrase}」
            </button>
          </ControlSection>
        ) : null}

        {step === 1 ? (
          <ControlSection title="换一把尺子" note="人数 / 国家数">
            <PresetPills
              items={[
                { key: 'speakers', label: '按使用人数' },
                { key: 'countries', label: '按国家数量' },
              ]}
              active={metric}
              onSelect={(key) => setMetric(key as Metric)}
            />
            <ToggleSwitch
              checked={showLabels}
              onChange={setShowLabels}
              label="显示语言名称"
              hint="地图上的标注可以关掉，只留发源点"
            />
            <div className="lg-metric-note">
              排名第一：<b>{maxLang.zh}</b> · {metricValue(maxLang)}
              {metricUnit}
            </div>
          </ControlSection>
        ) : null}

        {step === 2 ? (
          <>
            <ControlSection title="拨动传播时间" note="弧线随年份生长">
              <TickSlider
                label="年份"
                value={timelineYear}
                min={-600}
                max={2025}
                step={25}
                unit="年"
                onChange={(value) => patch({ timelineYear: value })}
              />
              <PresetPills
                items={RELIGIONS.map((item) => ({ key: item.key, label: item.zh }))}
                active={religion.key}
                onSelect={(key) => {
                  const item = RELIGIONS.find((entry) => entry.key === key);
                  if (item) pickReligion(item);
                }}
              />
              <p className="lg-mini">
                {religion.origin} · {religion.year} · {religion.note}
              </p>
            </ControlSection>
            <div className="lv-readouts">
              <Readout label="当前年份" value={formatYear(timelineYear)} tone="red" />
              <Readout label="发源地" value={religion.origin} tone="amber" />
              <Readout
                label="传播点"
                value={religion.spread.filter((point) => timelineYear >= point.y0).length}
                unit="处"
                tone="green"
              />
            </div>
          </>
        ) : null}

        {step === 3 ? (
          <>
            <ControlSection title="选一座建筑" note="点图或点这里">
              <PresetPills
                items={RELIGIONS.map((item) => ({ key: item.building, label: item.buildingZh }))}
                active={buildingKey || 'church'}
                onSelect={pickBuilding}
              />
              <ToggleSwitch checked={showLabels} onChange={setShowLabels} label="显示建筑名称" />
            </ControlSection>
            <div className="lv-readouts">
              <Readout label="宗教" value={religion.zh} tone="red" />
              <Readout label="建筑" value={religion.buildingZh} tone="blue" />
              <Readout label="发源地" value={religion.origin} tone="green" />
            </div>
          </>
        ) : null}

        <LessonPoints page={page} step={step} />
        <LessonThink
          page={page}
          note={hint || '先看分布，再解释传播：商路、移民、传教，往往比“距离近”更能说明问题。'}
        />
        <LessonQuiz page={page} />
      </div>
      <LessonPager step={step} total={STEPS.length} onStep={runtime.setStep} />
    </>
  );

  return (
    <LessonBook
      runtime={runtime}
      stage={stage}
      notes={notes}
      onTogglePlay={() => engine.togglePlay?.()}
    />
  );
}

function BuildingChurch({
  x,
  y,
  active,
  onClick,
}: {
  x: number;
  y: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <g className={active ? 'lg-b on' : 'lg-b'} onClick={onClick} style={{ cursor: 'pointer' }}>
      <path d={`M${x - 58},${y} L${x - 58},${y - 66} L${x - 20},${y - 66} L${x - 20},${y} Z`} fill="#f6efe0" stroke="#6f6150" />
      <path d={`M${x - 20},${y} L${x - 20},${y - 84} L${x + 10},${y - 84} L${x + 10},${y} Z`} fill="#f6efe0" stroke="#6f6150" />
      <path d={`M${x - 20},${y - 84} L${x - 5},${y - 152} L${x + 10},${y - 84} Z`} fill="#c8695a" stroke="#6f6150" />
      <path d={`M${x + 10},${y} L${x + 10},${y - 54} L${x + 44},${y - 54} L${x + 44},${y} Z`} fill="#f6efe0" stroke="#6f6150" />
      <rect x={x - 5} y={y - 54} width="16" height="22" fill="#c8695a" stroke="#6f6150" strokeWidth="0.7" />
      <circle cx={x - 5} cy={y - 42} r="5.5" fill="#e5b45a" stroke="#6f6150" strokeWidth="0.7" />
      <path d={`M${x - 5},${y - 158} v-14 M${x - 12},${y - 166} h14`} stroke="#6f6150" fill="none" />
    </g>
  );
}

function BuildingMosque({
  x,
  y,
  active,
  onClick,
}: {
  x: number;
  y: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <g className={active ? 'lg-b on' : 'lg-b'} onClick={onClick} style={{ cursor: 'pointer' }}>
      <rect x={x - 70} y={y - 62} width="140" height="62" fill="#f6efe0" stroke="#6f6150" />
      <path
        d={`M${x - 52},${y - 62} Q${x - 52},${y - 122} ${x},${y - 122} Q${x + 52},${y - 122} ${x + 52},${y - 62} Z`}
        fill="#a9bf8c"
        stroke="#6f6150"
      />
      <path d={`M${x},${y - 122} v-12`} stroke="#6f6150" />
      <circle cx={x} cy={y - 136} r="4" fill="#e5b45a" stroke="#6f6150" strokeWidth="0.7" />
      <rect x={x - 92} y={y - 112} width="14" height="112" fill="#efe4c8" stroke="#6f6150" />
      <path d={`M${x - 96},${y - 112} L${x - 85},${y - 158} L${x - 74},${y - 112} Z`} fill="#c8695a" stroke="#6f6150" />
      <rect x={x + 78} y={y - 112} width="14" height="112" fill="#efe4c8" stroke="#6f6150" />
      <path d={`M${x + 74},${y - 112} L${x + 85},${y - 158} L${x + 96},${y - 112} Z`} fill="#c8695a" stroke="#6f6150" />
      <path d={`M${x - 22},${y} v-34 a22,22 0 0 1 44,0 v34`} fill="#c9771a" fillOpacity="0.18" stroke="#6f6150" />
    </g>
  );
}

function BuildingTemple({
  x,
  y,
  active,
  onClick,
}: {
  x: number;
  y: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <g className={active ? 'lg-b on' : 'lg-b'} onClick={onClick} style={{ cursor: 'pointer' }}>
      <rect x={x - 62} y={y - 52} width="124" height="52" fill="#f6efe0" stroke="#6f6150" />
      <path d={`M${x - 82},${y - 52} L${x - 52},${y - 76} L${x + 52},${y - 76} L${x + 82},${y - 52} Z`} fill="#c8695a" stroke="#6f6150" />
      <rect x={x - 38} y={y - 106} width="76" height="30" fill="#f6efe0" stroke="#6f6150" />
      <path d={`M${x - 52},${y - 106} L${x - 28},${y - 126} L${x + 28},${y - 126} L${x + 52},${y - 106} Z`} fill="#c8695a" stroke="#6f6150" />
      <rect x={x - 16} y={y - 152} width="32" height="26" fill="#f6efe0" stroke="#6f6150" />
      <path d={`M${x - 28},${y - 152} L${x - 10},${y - 168} L${x + 10},${y - 168} L${x + 28},${y - 152} Z`} fill="#c8695a" stroke="#6f6150" />
      <path d={`M${x},${y - 168} v-10`} stroke="#6f6150" />
      <rect x={x - 14} y={y - 26} width="28" height="26" fill="#c9771a" fillOpacity="0.2" stroke="#6f6150" />
      <path d={`M${x - 56},${y - 28} h20 v28 h-20 Z M${x + 36},${y - 28} h20 v28 h-20 Z`} fill="#f6efe0" stroke="#6f6150" />
    </g>
  );
}
