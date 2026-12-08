import { useState } from 'react';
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
  useLessonRuntime,
} from './_lessonKit';
import './mapchoice.css';

const page = pageBySlug.get('mapchoice')!;

const STEPS = ['出门先看目的', '比例尺与图层', '数字地图带路', '六趟出行闯关'] as const;

type MapKind = 'tour' | 'terrain' | 'transit' | 'weather' | 'admin' | 'satellite';

const MAPS: { key: MapKind; name: string; hint: string; color: string }[] = [
  { key: 'tour', name: '旅游图', hint: '景点、路线、服务设施', color: '#b23a38' },
  { key: 'terrain', name: '地形图', hint: '等高线、山峰、坡度', color: '#8a5a2e' },
  { key: 'transit', name: '交通图', hint: '线路、站点、换乘', color: '#2b67a3' },
  { key: 'weather', name: '天气图', hint: '云量、降水、气温', color: '#2b7471' },
  { key: 'admin', name: '政区图', hint: '省界、市界、行政中心', color: '#8a4f6e' },
  { key: 'satellite', name: '卫星影像', hint: '真实地表、变化对比', color: '#3d7a4f' },
];

const SCENES: { key: string; title: string; text: string; answer: MapKind }[] = [
  { key: 'palace', title: '去故宫游玩', text: '想知道景点在哪、洗手间和出口怎么走。', answer: 'tour' },
  { key: 'hike', title: '登香山', text: '想避开陡坡，找一条省力的上山路。', answer: 'terrain' },
  { key: 'metro', title: '坐地铁换乘', text: '想查从火车站到学校怎么换乘最快。', answer: 'transit' },
  { key: 'rain', title: '看明天天气', text: '想知道明天会不会下雨、要不要带伞。', answer: 'weather' },
  { key: 'province', title: '查省份位置', text: '想找各省的边界和省会城市。', answer: 'admin' },
  { key: 'change', title: '看家乡变化', text: '想对比十年前后同一块地方的样子。', answer: 'satellite' },
];

function MapThumb({ kind, active }: { kind: MapKind; active?: boolean }) {
  return (
    <g opacity={active ? 1 : 0.86}>
      <rect x="0" y="0" width="128" height="80" rx="6" fill="#f8f3e7" stroke="#cdbfa8" />
      {kind === 'tour' ? (
        <>
          <path d="M10 62 C30 54 30 28 52 26 C72 24 72 48 92 44 C108 40 110 20 122 18" fill="none" stroke="#b23a38" strokeWidth="2" strokeDasharray="5 4" />
          {[[26, 30], [58, 56], [94, 24]].map(([x, y], index) => (
            <g key={index}>
              <circle cx={x} cy={y} r="6" fill="#f3ead7" stroke="#b23a38" />
              <text x={x} y={y + 14} textAnchor="middle" fontSize="7">★</text>
            </g>
          ))}
        </>
      ) : null}
      {kind === 'terrain' ? (
        <>
          {[12, 22, 32].map((r, index) => (
            <ellipse key={r} cx={58 + index * 2} cy={40} rx={r * 1.3} ry={r} fill="none" stroke="#8a5a2e" strokeWidth="1" />
          ))}
          <path d="M96 50 C108 42 116 50 122 42" fill="none" stroke="#5f86a0" strokeWidth="2" />
          <text x="58" y="43" textAnchor="middle" fontSize="8" fill="#8a5a2e">△</text>
        </>
      ) : null}
      {kind === 'transit' ? (
        <>
          <path d="M8 60 L40 60 L40 22 L88 22 L88 56 L120 56" fill="none" stroke="#2b67a3" strokeWidth="3" />
          <path d="M20 12 L20 42 L68 42 L68 68 L112 68" fill="none" stroke="#c06f17" strokeWidth="2" strokeDasharray="4 3" />
          {[[40, 60], [40, 22], [88, 22], [88, 56], [20, 42], [68, 42]].map(([x, y], index) => (
            <circle key={index} cx={x} cy={y} r="3" fill="#fffdf6" stroke="#2f261e" />
          ))}
        </>
      ) : null}
      {kind === 'weather' ? (
        <>
          <circle cx="36" cy="26" r="12" fill="#e5b45a" />
          <path d="M66 38 C66 30 74 24 82 26 C86 16 100 16 104 28 C114 28 118 36 114 44 L68 44 C66 42 66 40 66 38 Z" fill="#fffdf6" stroke="#2b7471" strokeWidth="1.2" />
          {[84, 96, 108].map((x) => <path key={x} d={`M${x} 50 L${x - 3} 58`} stroke="#2b67a3" strokeWidth="1.4" />)}
          <text x="20" y="68" fontSize="8" fill="#2b7471">多云转小雨</text>
        </>
      ) : null}
      {kind === 'admin' ? (
        <>
          <path d="M10 34 L38 20 L62 30 L84 18 L118 28 L114 64 L88 70 L58 60 L30 66 Z" fill="#e8dcc4" stroke="#8a4f6e" strokeWidth="1.4" />
          <path d="M38 20 L42 64 M84 18 L88 70 M62 30 L58 60" stroke="#8a4f6e" strokeWidth="0.9" strokeDasharray="3 3" />
          {[[26, 44], [58, 40], [98, 42]].map(([x, y], index) => <circle key={index} cx={x} cy={y} r="2.6" fill="#b23a38" />)}
        </>
      ) : null}
      {kind === 'satellite' ? (
        <>
          <rect x="4" y="4" width="120" height="72" rx="5" fill="#9db4a0" />
          <path d="M4 52 C28 38 46 58 66 44 C88 30 106 42 124 28 L124 76 L4 76 Z" fill="#6f8f62" />
          <path d="M18 10 C42 20 54 12 78 22 C100 30 110 20 124 24" fill="none" stroke="#b4cfda" strokeWidth="8" opacity="0.6" />
          <rect x="76" y="12" width="22" height="16" fill="#c9b18a" stroke="#7a5a32" strokeWidth="0.6" />
          <text x="10" y="70" fontSize="7" fill="#fbf7ec">卫星影像</text>
        </>
      ) : null}
      <rect x="0" y="0" width="128" height="80" rx="6" fill="none" stroke={active ? '#b23a38' : 'transparent'} strokeWidth="2" />
    </g>
  );
}

function CityMap({ satellite, route }: { satellite: boolean; route: 'fast' | 'short' | 'scenic' }) {
  const routes = {
    fast: 'M92 302 L172 302 L172 220 L300 220 L300 146 L430 146',
    short: 'M92 302 L206 302 L206 236 L330 236 L330 146 L430 146',
    scenic: 'M92 302 C150 270 180 320 240 286 C300 252 340 220 430 146',
  };
  return (
    <g>
      <rect x="58" y="54" width="430" height="300" rx="10" fill={satellite ? '#9db4a0' : '#f8f3e7'} stroke="#8a7c68" />
      {satellite ? (
        <>
          <path d="M58 240 C130 210 180 260 250 226 C320 192 380 222 488 186 L488 354 L58 354 Z" fill="#6f8f62" />
          <path d="M100 80 C152 100 200 80 260 100 C320 120 380 94 448 112" fill="none" stroke="#b4cfda" strokeWidth="12" opacity="0.5" />
          <rect x="270" y="120" width="40" height="36" fill="#c9b18a" opacity="0.75" />
          <rect x="340" y="220" width="52" height="30" fill="#c9b18a" opacity="0.65" />
        </>
      ) : (
        <>
          {[100, 170, 240, 310, 380, 450].map((x) => <line key={`v${x}`} x1={x} y1="66" x2={x} y2="342" stroke="#dfd2bd" strokeWidth="7" />)}
          {[100, 168, 236, 304, 342].map((y) => <line key={`h${y}`} x1="70" y1={y} x2="476" y2={y} stroke="#dfd2bd" strokeWidth="7" />)}
          <path d="M70 286 C120 260 150 300 200 270 C260 232 300 278 350 242 C396 210 430 226 476 200" fill="none" stroke="#b4cfda" strokeWidth="14" opacity="0.7" />
          <rect x="114" y="78" width="44" height="34" rx="3" fill="#e8dcc4" stroke="#8a7c68" />
          <rect x="258" y="248" width="58" height="42" rx="3" fill="#e8dcc4" stroke="#8a7c68" />
          <rect x="386" y="116" width="42" height="34" rx="3" fill="#e8dcc4" stroke="#8a7c68" />
          <text x="120" y="98" fontSize="7">车站</text>
          <text x="266" y="272" fontSize="7">学校</text>
          <text x="392" y="136" fontSize="7">公园</text>
        </>
      )}
      <path d={routes[route]} fill="none" stroke="#b23a38" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <path d={routes[route]} fill="none" stroke="#fffdf6" strokeWidth="1.4" strokeDasharray="6 6" />
      <circle cx="92" cy="302" r="9" fill="#3d7a4f" stroke="#fffdf6" strokeWidth="2" />
      <text x="82" y="326" fontSize="9" fill="#3d7a4f">起点</text>
      <circle cx="430" cy="146" r="9" fill="#b23a38" stroke="#fffdf6" strokeWidth="2" />
      <text x="416" y="130" fontSize="9" fill="#b23a38">终点</text>
      <g transform="translate(300 320)">
        <path d="M0 0 L0 -18" stroke="#b23a38" strokeWidth="2" />
        <path d="M0 -18 L-6 -8 L0 -11 L6 -8 Z" fill="#b23a38" />
        <text x="0" y="-24" textAnchor="middle" fontSize="9" fill="#b23a38">北</text>
      </g>
    </g>
  );
}

export default function MapChoiceLab() {
  const [scene, setScene] = useState(SCENES[0]);
  const [scenePick, setScenePick] = useState<MapKind | null>(null);
  const [scaleLevel, setScaleLevel] = useState(2);
  const [layer, setLayer] = useState<'admin' | 'terrain' | 'transit' | 'weather'>('admin');
  const [satellite, setSatellite] = useState(false);
  const [route, setRoute] = useState<'fast' | 'short' | 'scenic'>('fast');
  const [answers, setAnswers] = useState<Record<string, MapKind>>({});
  const [challenge, setChallenge] = useState(SCENES[0].key);

  const runtime = useLessonRuntime({
    page,
    steps: STEPS,
    onReset: () => {
      setScene(SCENES[0]);
      setScenePick(null);
      setScaleLevel(2);
      setLayer('admin');
      setSatellite(false);
      setRoute('fast');
      setAnswers({});
      setChallenge(SCENES[0].key);
    },
  });
  const step = runtime.state.step;
  const challengeScene = SCENES.find((item) => item.key === challenge) ?? SCENES[0];
  const correctCount = SCENES.filter((item) => answers[item.key] === item.answer).length;

  const mapScale = scaleLevel === 1 ? '1∶5000' : scaleLevel === 2 ? '1∶50000' : '1∶500000';
  const mapExtent = scaleLevel === 1 ? '校园周边 2 km' : scaleLevel === 2 ? '城市 20 km' : '省域 200 km';
  const detail = scaleLevel === 1 ? '能看清楼栋和小路' : scaleLevel === 2 ? '能看清街区和主干道' : '只能看清城市和山脉';

  const stage = (
    <div className={`lv-stage mc-stage${runtime.paused2d ? ' paused' : ''}`}>
      <svg className="lv-svg" viewBox="0 0 720 430" role="img" aria-label="地图选择互动演示">
        <defs>
          <clipPath id="mc-frame-clip">
            <rect x="0" y="0" width="424" height="310" rx="10" />
          </clipPath>
        </defs>
        <rect x="24" y="24" width="672" height="382" rx="12" fill="#fffdf6" stroke="#cdbfa8" />

        {step === 0 ? (
          <g>
            <g transform="translate(44 54)">
              <rect x="0" y="0" width="286" height="300" rx="10" fill="#f8f3e7" stroke="#8a7c68" />
              <text x="16" y="28" fontSize="10" fill="#6f6150">这次出门要做什么？</text>
              <text x="16" y="58" fontSize="18" fill="#2f261e">{scene.title}</text>
              <text x="16" y="82" fontSize="9" fill="#4a3f34">{scene.text}</text>
              <g transform="translate(16 106)">
                {SCENES.slice(0, 6).map((item, index) => (
                  <g
                    key={item.key}
                    transform={`translate(0 ${index * 31})`}
                    onClick={() => { setScene(item); setScenePick(null); }}
                    style={{ cursor: 'pointer' }}
                  >
                    <rect x="0" y="0" width="254" height="26" rx="6" fill={scene.key === item.key ? '#f3d7d2' : '#fffdf6'} stroke={scene.key === item.key ? '#b23a38' : '#cdbfa8'} />
                    <text x="10" y="17" fontSize="8.5" fill="#4a3f34">{item.title}</text>
                  </g>
                ))}
              </g>
            </g>
            <g transform="translate(356 54)">
              {MAPS.map((item, index) => {
                const x = (index % 3) * 112;
                const y = Math.floor(index / 3) * 118;
                const active = scenePick === item.key;
                const ok = active && scene.answer === item.key;
                return (
                  <g key={item.key} transform={`translate(${x} ${y}) scale(0.86)`} onClick={() => setScenePick(item.key)} style={{ cursor: 'pointer' }}>
                    <MapThumb kind={item.key} active={active} />
                    <rect x="0" y="86" width="128" height="42" rx="6" fill={active ? (ok ? '#e2ecd9' : '#f3d7d2') : '#fbf7ec'} stroke={active ? (ok ? '#3d7a4f' : '#b23a38') : '#cdbfa8'} />
                    <text x="64" y="102" textAnchor="middle" fontSize="9" fill="#2f261e">{item.name}</text>
                    <text x="64" y="118" textAnchor="middle" fontSize="7" fill="#6f6150">{item.hint}</text>
                  </g>
                );
              })}
            </g>
            <g transform="translate(44 372)">
              <text x="0" y="0" fontSize="9" fill={scenePick ? (scenePick === scene.answer ? '#3d7a4f' : '#b23a38') : '#6f6150'}>
                {scenePick
                  ? scenePick === scene.answer
                    ? `选对了：${scene.title}适合用${MAPS.find((item) => item.key === scene.answer)?.name}。`
                    : `再想想：这件事最需要的是“${scene.answer === 'terrain' ? '高低起伏' : scene.answer === 'transit' ? '线路换乘' : scene.answer === 'weather' ? '阴晴雨雪' : scene.answer === 'admin' ? '行政边界' : scene.answer === 'satellite' ? '真实地表' : '景点位置'}”。`
                  : '先选一件事，再选一张最合适的地图。'}
              </text>
            </g>
          </g>
        ) : null}

        {step === 1 ? (
          <g>
            <g transform="translate(44 54)">
              <rect x="0" y="0" width="424" height="310" rx="10" fill="#f8f3e7" stroke="#8a7c68" />
              <g clipPath="url(#mc-frame-clip)">
                <g transform={`translate(212 155) scale(${scaleLevel === 1 ? 1.7 : scaleLevel === 2 ? 1 : 0.62}) translate(-212 -155)`}>
                  <rect x="24" y="24" width="376" height="262" rx="8" fill="#fbf7ec" />
                {layer === 'admin' ? (
                  <>
                    <path d="M42 54 L150 32 L232 60 L350 40 L386 116 L352 272 L248 246 L146 274 L48 230 Z" fill="#e8dcc4" stroke="#8a4f6e" strokeWidth="1.4" />
                    <path d="M150 32 L146 274 M232 60 L248 246 M350 40 L352 272" stroke="#8a4f6e" strokeWidth="0.9" strokeDasharray="4 3" />
                    {[[98, 112], [190, 110], [296, 126], [120, 214], [282, 208]].map(([x, y], index) => (
                      <g key={index}><circle cx={x} cy={y} r="4" fill="#b23a38" /><text x={x + 7} y={y + 3} fontSize="7">{['甲市', '乙市', '丙市', '丁市', '戊市'][index]}</text></g>
                    ))}
                  </>
                ) : null}
                {layer === 'terrain' ? (
                  <>
                    {[40, 70, 100, 130].map((r, index) => (
                      <ellipse key={r} cx={150 + index * 8} cy={150} rx={r} ry={r * 0.7} fill="none" stroke="#8a5a2e" strokeWidth="1" />
                    ))}
                    {[28, 54, 80].map((r, index) => (
                      <ellipse key={r} cx={318 - index * 5} cy={126} rx={r} ry={r * 0.66} fill="none" stroke="#8a5a2e" strokeWidth="1" />
                    ))}
                    <text x="150" y="154" textAnchor="middle" fontSize="8">△ 主峰</text>
                    <path d="M196 66 C240 150 250 210 286 262" fill="none" stroke="#5f86a0" strokeWidth="3" />
                  </>
                ) : null}
                {layer === 'transit' ? (
                  <>
                    <path d="M52 86 L150 86 L150 178 L258 178 L258 108 L374 108" fill="none" stroke="#2b67a3" strokeWidth="5" />
                    <path d="M74 246 L154 246 L154 160 L238 160 L238 236 L358 236" fill="none" stroke="#c06f17" strokeWidth="4" strokeDasharray="7 4" />
                    {[[150, 86], [150, 178], [258, 178], [258, 108], [154, 246], [154, 160], [238, 160]].map(([x, y], index) => (
                      <g key={index}><circle cx={x} cy={y} r="5" fill="#fffdf6" stroke="#2f261e" strokeWidth="1.4" /><text x={x + 7} y={y - 5} fontSize="7">{index + 1} 站</text></g>
                    ))}
                  </>
                ) : null}
                {layer === 'weather' ? (
                  <>
                    <rect x="24" y="24" width="376" height="262" fill="#e4eef1" />
                    <circle cx="110" cy="92" r="26" fill="#e5b45a" />
                    <path d="M176 98 C176 76 198 62 218 68 C228 44 266 44 276 72 C302 72 314 92 304 112 L184 112 C180 108 176 104 176 98 Z" fill="#fffdf6" stroke="#2b7471" />
                    <path d="M220 142 C220 120 242 106 262 112 C272 88 310 88 320 116 C346 116 358 136 348 156 L228 156 C224 152 220 148 220 142 Z" fill="#f3f7f8" stroke="#2b7471" />
                    {[210, 238, 266, 294].map((x) => <path key={x} d={`M${x} 168 L${x - 5} 190`} stroke="#2b67a3" strokeWidth="2" />)}
                    <text x="36" y="36" fontSize="9">多云转小雨 18~26℃</text>
                  </>
                ) : null}
                </g>
              </g>
              <rect x="0" y="0" width="424" height="310" rx="10" fill="none" stroke="#2f261e" />
              <text x="212" y="330" textAnchor="middle" fontSize="9" fill="#6f6150">比例尺 {mapScale} · {mapExtent}</text>
            </g>
            <g transform="translate(488 54)">
              <rect x="0" y="0" width="184" height="300" rx="10" fill="#fbf7ec" stroke="#cdbfa8" />
              <text x="12" y="22" fontSize="10" fill="#6f6150">图层与详略</text>
              <text x="12" y="48" fontSize="18" fill="#b23a38" className="lv-mono">{mapExtent}</text>
              <text x="12" y="72" fontSize="8.5" fill="#4a3f34">{detail}</text>
              <text x="12" y="100" fontSize="9" fill="#6f6150">当前图层</text>
              <text x="12" y="122" fontSize="13" fill="#2b67a3">{MAPS.find((item) => item.key === layer)?.name}</text>
              <text x="12" y="148" fontSize="8.5" fill="#6f6150">看范围大 → 小比例尺</text>
              <text x="12" y="164" fontSize="8.5" fill="#6f6150">看内容细 → 大比例尺</text>
              <text x="12" y="192" fontSize="8.5" fill="#6f6150">同一个地方，换图层，</text>
              <text x="12" y="208" fontSize="8.5" fill="#6f6150">读到的信息就不同。</text>
              <g transform="translate(12 232)">
                <rect x="0" y="0" width="160" height="52" rx="6" fill="#f3ead7" />
                <text x="8" y="18" fontSize="8" fill="#4a3f34">比例尺越大</text>
                <text x="8" y="34" fontSize="8" fill="#b23a38">范围越小 · 内容越详</text>
                <text x="8" y="48" fontSize="8" fill="#6f6150">图幅相同，取舍不同</text>
              </g>
            </g>
          </g>
        ) : null}

        {step === 2 ? (
          <g>
            <CityMap satellite={satellite} route={route} />
            <g transform="translate(516 58)">
              <rect x="0" y="0" width="158" height="288" rx="10" fill="#fbf7ec" stroke="#cdbfa8" />
              <text x="12" y="22" fontSize="10" fill="#6f6150">数字地图</text>
              <text x="12" y="44" fontSize="9" fill="#4a3f34">从火车站到学校</text>
              <text x="12" y="72" fontSize="8.5" fill="#6f6150">路线方案</text>
              {[
                ['fast', '最快', '28 分钟 · 6.4 km'],
                ['short', '最短', '6.1 km · 31 分钟'],
                ['scenic', '少红绿灯', '33 分钟 · 6.8 km'],
              ].map(([key, name, note], index) => (
                <g key={key} transform={`translate(12 ${84 + index * 48})`} onClick={() => setRoute(key as typeof route)} style={{ cursor: 'pointer' }}>
                  <rect x="0" y="0" width="134" height="40" rx="7" fill={route === key ? '#f3d7d2' : '#fffdf6'} stroke={route === key ? '#b23a38' : '#cdbfa8'} />
                  <text x="9" y="17" fontSize="9" fill="#4a3f34">{name}</text>
                  <text x="9" y="31" fontSize="7.5" fill="#6f6150">{note}</text>
                </g>
              ))}
              <text x="12" y="242" fontSize="8.5" fill="#6f6150">卫星影像：看真实地表</text>
              <text x="12" y="258" fontSize="8.5" fill="#6f6150">路线：看道路与实时路况</text>
              <text x="12" y="274" fontSize="8.5" fill="#6f6150">二者可以叠加使用</text>
            </g>
          </g>
        ) : null}

        {step === 3 ? (
          <g>
            <g transform="translate(40 50)">
              <rect x="0" y="0" width="296" height="318" rx="10" fill="#f8f3e7" stroke="#8a7c68" />
              <text x="14" y="24" fontSize="10" fill="#6f6150">六趟出行</text>
              {SCENES.map((item, index) => {
                const picked = answers[item.key];
                const done = picked !== undefined;
                const ok = picked === item.answer;
                return (
                  <g key={item.key} transform={`translate(14 ${38 + index * 44})`} onClick={() => setChallenge(item.key)} style={{ cursor: 'pointer' }}>
                    <rect x="0" y="0" width="268" height="36" rx="7" fill={challenge === item.key ? '#f3d7d2' : done ? (ok ? '#e2ecd9' : '#f6e3dc') : '#fffdf6'} stroke={challenge === item.key ? '#b23a38' : '#cdbfa8'} />
                    <text x="9" y="15" fontSize="8.5" fill="#4a3f34">{item.title}</text>
                    <text x="9" y="29" fontSize="7" fill="#6f6150">{item.text}</text>
                    <text x="258" y="22" textAnchor="end" fontSize="11" fill={done ? (ok ? '#3d7a4f' : '#b23a38') : '#8a7c68'}>{done ? (ok ? '✓' : '×') : '→'}</text>
                  </g>
                );
              })}
            </g>
            <g transform="translate(356 50)">
              <rect x="0" y="0" width="316" height="318" rx="10" fill="#fbf7ec" stroke="#cdbfa8" />
              <text x="14" y="24" fontSize="10" fill="#6f6150">给“{challengeScene.title}”配一张图</text>
              {MAPS.slice(0, 6).map((item, index) => {
                const picked = answers[challengeScene.key];
                const isPicked = picked === item.key;
                const ok = item.key === challengeScene.answer;
                return (
                  <g
                    key={item.key}
                    transform={`translate(${14 + (index % 2) * 148} ${38 + Math.floor(index / 2) * 88})`}
                    onClick={() => setAnswers((current) => ({ ...current, [challengeScene.key]: item.key }))}
                    style={{ cursor: 'pointer' }}
                  >
                    <g transform="scale(0.9)">
                      <MapThumb kind={item.key} active={isPicked} />
                    </g>
                    <text x="58" y="84" textAnchor="middle" fontSize="8" fill={isPicked ? (ok ? '#3d7a4f' : '#b23a38') : '#4a3f34'}>{item.name}{isPicked ? (ok ? ' ✓' : ' ×') : ''}</text>
                  </g>
                );
              })}
              <text x="14" y="304" fontSize="9" fill={correctCount === 6 ? '#3d7a4f' : '#6f6150'}>已答对 {correctCount} / 6 趟</text>
            </g>
            <g transform="translate(44 386)">
              <text x="0" y="0" fontSize="9" fill="#6f6150">每趟出行只选一张最合适的地图；选完会自动记录对错。</text>
            </g>
          </g>
        ) : null}
      </svg>
      <div className="lv-legend">
        <span><i style={{ borderColor: '#b23a38' }} />推荐 / 路线</span>
        <span><i style={{ borderColor: '#2b67a3' }} />交通 / 水系</span>
        <span><i style={{ borderColor: '#8a4f6e' }} />行政边界</span>
      </div>
      <div className="lv-hud">
        <div className="lv-hud-card">
          {step === 0 ? <><span>当前场景</span><b>{scene.title}</b></> : null}
          {step === 1 ? <><span>比例尺</span><b>{mapScale}</b></> : null}
          {step === 2 ? <><span>路线</span><b>{route === 'fast' ? '最快' : route === 'short' ? '最短' : '少红绿灯'}</b></> : null}
          {step === 3 ? <><span>答对</span><b>{correctCount} / 6</b></> : null}
        </div>
      </div>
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
            '地图的种类很多，先问“我要做什么”，再选用哪张图。',
            '同一块地方可以画成政区图、地形图、交通图或天气图；图层不同，读到的信息不同。',
            '数字地图把路线、路况和卫星影像叠在一起，出发前先比较时间、距离和红绿灯。',
            '六趟出行，六种目的；选图不是选“好看”，而是选“能解决问题”。',
          ][step]
        }
      />
      <div className="n-body">
        {step === 0 ? (
          <ControlSection title="选场景" note="先明确目的">
            <PresetPills
              items={SCENES.map((item) => ({ key: item.key, label: item.title }))}
              active={scene.key}
              onSelect={(key) => { setScene(SCENES.find((item) => item.key === key) ?? SCENES[0]); setScenePick(null); }}
            />
            <p className="mc-note">点地图卡片作答；答对后卡片会变绿。</p>
          </ControlSection>
        ) : null}

        {step === 1 ? (
          <ControlSection title="换图层与比例尺" note="看范围、看详略">
            <PresetPills
              items={[
                { key: 'admin', label: '政区' },
                { key: 'terrain', label: '地形' },
                { key: 'transit', label: '交通' },
                { key: 'weather', label: '天气' },
              ]}
              active={layer}
              onSelect={(key) => setLayer(key as typeof layer)}
            />
            <TickSlider label="缩放级别" value={scaleLevel} min={1} max={3} onChange={setScaleLevel} />
            <span className="lv-chip">{mapScale} · {mapExtent}</span>
          </ControlSection>
        ) : null}

        {step === 2 ? (
          <ControlSection title="路线方案" note="比较时间、距离与路况">
            <PresetPills
              items={[
                { key: 'fast', label: '最快' },
                { key: 'short', label: '最短' },
                { key: 'scenic', label: '少红绿灯' },
              ]}
              active={route}
              onSelect={(key) => setRoute(key as typeof route)}
            />
            <ToggleSwitch checked={satellite} onChange={setSatellite} label="叠加卫星影像" hint="看真实地表，但道路信息仍来自矢量图层" />
          </ControlSection>
        ) : null}

        {step === 3 ? (
          <ControlSection title="配图闯关" note={`已答对 ${correctCount} / 6`}>
            <div className="mc-scenes">
              {SCENES.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={`lv-btn${challenge === item.key ? ' on' : ''}`}
                  onClick={() => setChallenge(item.key)}
                >
                  {item.title}
                </button>
              ))}
            </div>
            <p className="mc-note">当前：{challengeScene.title}。在右侧选择一张地图。</p>
          </ControlSection>
        ) : null}

        <div className="lv-readouts">
          <Readout label={step === 0 ? '当前场景' : step === 1 ? '比例尺' : step === 2 ? '路线' : '答对'} value={step === 0 ? scene.title : step === 1 ? mapScale : step === 2 ? (route === 'fast' ? '最快' : route === 'short' ? '最短' : '少红绿灯') : `${correctCount}/6`} tone="red" />
          <Readout label={step === 0 ? '合适地图' : step === 1 ? '可见范围' : step === 2 ? '图层' : '挑战题'} value={step === 0 ? MAPS.find((item) => item.key === scene.answer)?.name ?? '' : step === 1 ? mapExtent : step === 2 ? (satellite ? '卫星 + 矢量' : '矢量地图') : challengeScene.title} tone="blue" />
          <Readout label="选图原则" value="按目的" tone="green" />
        </div>

        <LessonPoints page={page} step={step} />
        <LessonThink page={page} note="先确定“要解决什么问题”，再比较地图的范围、内容和更新速度。" />
        <LessonQuiz page={page} />
      </div>
      <LessonPager step={step} total={STEPS.length} onStep={runtime.setStep} />
    </>
  );

  return <LessonBook runtime={runtime} stage={stage} notes={notes} />;
}
