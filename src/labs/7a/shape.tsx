import { useEffect, useMemo, useState } from 'react';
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
import './shape.css';

const page = pageBySlug.get('shape')!;

const STEPS = [
  '从“天圆地方”到卫星照片',
  '麦哲伦船队一直向西',
  '三组看得见的证据',
  '给地球量一量大小',
] as const;

const ERAS = [
  {
    year: '古代',
    title: '天圆地方',
    body: '古人站在平地望远处，天像一口倒扣的锅，地像一块铺开的棋盘。',
    tag: '直觉',
  },
  {
    year: '公元前 4 世纪',
    title: '亚里士多德看月食',
    body: '月食时地球投在月面上的影子总是圆弧，说明地球可能是个球。',
    tag: '推理',
  },
  {
    year: '1519—1522',
    title: '麦哲伦船队环球',
    body: '船队一直向西，绕过美洲、穿过太平洋，最后从另一头回到西班牙。',
    tag: '实证',
  },
  {
    year: '20 世纪',
    title: '从太空看地球',
    body: '卫星照片把地球的蓝色轮廓完整拍了下来，球形再无争议。',
    tag: '亲眼所见',
  },
] as const;

const ROUTE = [
  { name: '西班牙', lon: -6, lat: 37, year: '1519.9', note: '五艘船出发' },
  { name: '加那利群岛', lon: -16, lat: 28, year: '1519.10', note: '补充补给' },
  { name: '南美东岸', lon: -35, lat: -10, year: '1520.1', note: '沿海南下' },
  { name: '麦哲伦海峡', lon: -70, lat: -52, year: '1520.10', note: '进入太平洋' },
  { name: '关岛', lon: 145, lat: 13, year: '1521.3', note: '横渡太平洋' },
  { name: '菲律宾', lon: 125, lat: 10, year: '1521.4', note: '麦哲伦遇难' },
  { name: '香料群岛', lon: 127, lat: 0, year: '1521.11', note: '只剩两艘' },
  { name: '好望角', lon: 18, lat: -34, year: '1522.5', note: '绕过非洲' },
  { name: '西班牙', lon: -6, lat: 37, year: '1522.9', note: '仅“维多利亚号”归来' },
] as const;

function wrapLon(value: number): number {
  let lon = value;
  while (lon > 180) lon -= 360;
  while (lon < -180) lon += 360;
  return lon;
}

function routePoint(progress: number): { lon: number; lat: number; index: number } {
  const t = Math.max(0, Math.min(1, progress / 100)) * (ROUTE.length - 1);
  const index = Math.min(ROUTE.length - 2, Math.floor(t));
  const local = t - index;
  const from = ROUTE[index];
  const to = ROUTE[index + 1];
  let dLon = to.lon - from.lon;
  if (dLon > 180) dLon -= 360;
  if (dLon < -180) dLon += 360;
  return {
    lon: wrapLon(from.lon + dLon * local),
    lat: from.lat + (to.lat - from.lat) * local,
    index,
  };
}

function project(lon: number, lat: number): { x: number; y: number } {
  return {
    x: 360 + (lon / 180) * 300,
    y: 235 - (lat / 90) * 150,
  };
}

function Ship({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`} className="sh-ship">
      <path d="M-15 2 L15 2 L10 10 L-9 10 Z" fill="#8b5e3c" stroke="#2f261e" strokeWidth="1.2" />
      <path d="M0 2 L0 -18" stroke="#4a3f34" strokeWidth="1.6" />
      <path d="M1 -17 L14 -4 L1 -4 Z" fill="#fbf7ec" stroke="#2f261e" strokeWidth="1" />
      <path d="M-1 -14 L-12 -3 L-1 -3 Z" fill="#f3ead7" stroke="#2f261e" strokeWidth="1" />
      <path d="M-16 4 C-11 0 -6 8 0 4 C6 0 11 8 16 4" fill="none" stroke="#5f86a0" strokeWidth="1.2" />
    </g>
  );
}

function GlobeSketch({ mode }: { mode: number }) {
  if (mode === 0) {
    return (
      <g>
        <path d="M120 250 C190 180 300 180 360 250 C300 320 190 320 120 250 Z" fill="#e6d7ae" stroke="#2f261e" strokeWidth="2" />
        <path d="M104 250 C190 150 320 150 376 250" fill="none" stroke="#6f6150" strokeWidth="1.2" strokeDasharray="5 5" />
        <path d="M150 210 L240 200 L300 228 M160 275 L260 285 L320 260" fill="none" stroke="#86a46f" strokeWidth="2" />
        <text x="248" y="342" textAnchor="middle" fontSize="12">地是平的，天像一口锅</text>
      </g>
    );
  }
  if (mode === 1) {
    return (
      <g>
        <circle cx="240" cy="230" r="74" fill="#f4efe6" stroke="#2f261e" strokeWidth="2" />
        <circle cx="240" cy="230" r="50" fill="#fffdf6" stroke="#cdbfa8" strokeWidth="1" />
        <path d="M214 208 A40 40 0 0 0 214 252" fill="none" stroke="#b23a38" strokeWidth="8" strokeLinecap="round" opacity="0.85" />
        <circle cx="240" cy="230" r="120" fill="none" stroke="#cdbfa8" strokeDasharray="3 7" />
        <text x="360" y="218" fontSize="11">地球的影子</text>
        <text x="360" y="236" fontSize="11">总是一段圆弧</text>
        <path d="M318 220 L270 227" stroke="#6f6150" strokeWidth="1" />
      </g>
    );
  }
  if (mode === 2) {
    return (
      <g>
        <circle cx="260" cy="238" r="92" fill="#b4cfda" stroke="#2f261e" strokeWidth="2" />
        <path d="M206 208 C226 190 258 190 274 208 C260 222 224 224 206 208 Z" fill="#e6d7ae" stroke="#6f6150" />
        <path d="M300 238 C322 224 342 244 334 268 C316 282 296 270 300 238 Z" fill="#a9bf8c" stroke="#6f6150" />
        <path d="M192 284 C218 300 246 306 274 296" fill="none" stroke="#e6d7ae" strokeWidth="8" opacity="0.6" />
        <ellipse cx="260" cy="238" rx="132" ry="34" fill="none" stroke="#c98a2e" strokeWidth="1.4" strokeDasharray="6 5" transform="rotate(-18 260 238)" />
        <text x="260" y="360" textAnchor="middle" fontSize="11">一直向西，最后回到出发地</text>
      </g>
    );
  }
  return (
    <g>
      <circle cx="270" cy="230" r="96" fill="#2f6fb0" stroke="#2f261e" strokeWidth="2" />
      <path d="M196 206 C222 182 254 186 274 204 C258 218 224 220 196 206 Z" fill="#a9bf8c" stroke="#6f6150" />
      <path d="M292 242 C320 220 344 240 338 272 C318 290 292 274 292 242 Z" fill="#e6d7ae" stroke="#6f6150" />
      <path d="M220 276 C248 296 284 300 310 284" fill="none" stroke="#fbf7ec" strokeWidth="9" opacity="0.45" />
      <circle cx="238" cy="206" r="16" fill="#fffdf6" opacity="0.32" />
      <path d="M270 104 L270 70 M270 386 L270 420" stroke="#6f6150" strokeWidth="1" strokeDasharray="4 5" />
      <text x="270" y="62" textAnchor="middle" fontSize="10">卫星照片：一颗蓝色弹珠</text>
    </g>
  );
}

export default function ShapeLab() {
  const [era, setEra] = useState(1);
  const [voyage, setVoyage] = useState(0);
  const [sailing, setSailing] = useState(false);
  const [evidence, setEvidence] = useState<'ship' | 'horizon' | 'eclipse'>('ship');
  const [shipDistance, setShipDistance] = useState(28);
  const [eyeHeight, setEyeHeight] = useState(30);
  const [roundShadow, setRoundShadow] = useState(true);
  const [travelMode, setTravelMode] = useState<'walk' | 'rail' | 'plane' | 'light'>('plane');

  const runtime = useLessonRuntime({
    page,
    steps: STEPS,
    onPlay: () => {
      if (runtime.state.step === 1) setSailing((value) => !value);
    },
    onReset: () => {
      setEra(1);
      setVoyage(0);
      setSailing(false);
      setEvidence('ship');
      setShipDistance(28);
      setEyeHeight(30);
      setRoundShadow(true);
      setTravelMode('plane');
    },
  });
  const step = runtime.state.step;

  useEffect(() => {
    if (!sailing) return undefined;
    const timer = window.setInterval(() => {
      setVoyage((value) => {
        if (value >= 100) {
          setSailing(false);
          return 100;
        }
        return Math.min(100, value + 0.55);
      });
    }, 40);
    return () => window.clearInterval(timer);
  }, [sailing]);

  const position = routePoint(voyage);
  const point = project(position.lon, position.lat);
  const trail = useMemo(() => {
    const samples = 48;
    const upto = Math.round((voyage / 100) * samples);
    const points: string[] = [];
    for (let index = 0; index <= upto; index += 1) {
      const sample = routePoint((index / samples) * 100);
      const screen = project(sample.lon, sample.lat);
      points.push(`${index === 0 ? 'M' : 'L'}${screen.x.toFixed(1)} ${screen.y.toFixed(1)}`);
    }
    return points.join(' ');
  }, [voyage]);

  const horizonKm = Math.sqrt(2 * 6371 * (eyeHeight / 1000));
  const travelSpeed = { walk: 5, rail: 300, plane: 900, light: 300000 }[travelMode];
  const travelHours = 40075 / travelSpeed;
  const travelLabel =
    travelMode === 'light'
      ? `${(travelHours * 3600).toFixed(2)} 秒`
      : travelHours > 24
        ? `${(travelHours / 24).toFixed(1)} 天`
        : `${travelHours.toFixed(1)} 小时`;
  const shipsLeft = voyage < 18 ? 5 : voyage < 52 ? 4 : voyage < 78 ? 3 : voyage < 96 ? 2 : 1;
  const continentPaths = [
    'M93 176 C126 146 176 148 196 174 C182 194 160 198 138 196 C120 210 100 202 93 176 Z',
    'M182 236 C206 222 224 238 226 266 C214 296 198 310 188 294 C180 268 176 250 182 236 Z',
    'M330 156 C380 136 430 150 452 174 C444 198 416 206 392 200 C366 214 338 198 330 156 Z',
    'M350 222 C374 208 398 220 404 244 C398 272 380 292 364 280 C350 260 344 238 350 222 Z',
    'M470 176 C520 158 580 164 612 188 C598 206 562 208 536 202 C506 212 480 202 470 176 Z',
    'M564 268 C592 258 614 270 616 292 C604 310 582 314 568 298 C560 286 560 274 564 268 Z',
    'M300 70 C360 54 430 58 480 74 C450 90 386 92 340 86 Z',
  ];

  const stage = (
    <div className={`lv-stage sh-stage${runtime.paused2d ? ' paused' : ''}`}>
      <svg className="lv-svg" viewBox="0 0 720 430" role="img" aria-label="地球形状互动演示">
        <defs>
          <linearGradient id="sh-sea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#dbeaf0" />
            <stop offset="100%" stopColor="#b4cfda" />
          </linearGradient>
          <pattern id="sh-grid" width="30" height="30" patternUnits="userSpaceOnUse">
            <path d="M30 0H0V30" fill="none" stroke="#8a7c68" strokeWidth="0.4" opacity="0.28" />
          </pattern>
        </defs>

        {step === 0 ? (
          <g>
            <rect x="24" y="24" width="672" height="382" rx="12" fill="#fffdf6" stroke="#cdbfa8" />
            <GlobeSketch mode={era} />
            <line x1="80" y1="330" x2="640" y2="330" stroke="#8a7c68" strokeWidth="1.4" />
            {ERAS.map((item, index) => {
              const x = 100 + index * 156;
              return (
                <g
                  key={item.title}
                  onClick={() => setEra(index)}
                  style={{ cursor: 'pointer' }}
                  opacity={era === index ? 1 : 0.62}
                >
                  <circle cx={x} cy="330" r={era === index ? 9 : 6} fill={era === index ? '#b23a38' : '#fbf7ec'} stroke="#2f261e" strokeWidth="1.4" />
                  <text x={x} y="358" textAnchor="middle" fontSize="10">{item.year}</text>
                  <text x={x} y="374" textAnchor="middle" fontSize="9" fill="#6f6150">{item.tag}</text>
                </g>
              );
            })}
            <rect x="442" y="266" width="234" height="52" rx="9" fill="#fbf7ec" stroke="#cdbfa8" />
            <text x="456" y="286" fontSize="11" fill="#b23a38">证据：{ERAS[era].tag}</text>
            <text x="456" y="304" fontSize="9" fill="#4a3f34">{ERAS[era].body.slice(0, 26)}…</text>
          </g>
        ) : null}

        {step === 1 ? (
          <g>
            <rect x="24" y="30" width="672" height="372" rx="14" fill="url(#sh-sea)" stroke="#2f261e" strokeWidth="1.6" />
            <rect x="24" y="30" width="672" height="372" rx="14" fill="url(#sh-grid)" />
            {continentPaths.map((d, index) => (
              <path key={index} d={d} fill={index === 6 ? '#e8eceb' : '#e6d7ae'} stroke="#6f6150" strokeWidth="1.1" opacity="0.9" />
            ))}
            <path d="M70 250 C150 160 280 120 390 168 C500 214 620 214 640 150" fill="none" stroke="#b23a38" strokeWidth="2.2" strokeDasharray="7 6" opacity="0.5" />
            <path d={trail} fill="none" stroke="#b23a38" strokeWidth="3.4" strokeLinecap="round" />
            {ROUTE.slice(0, -1).map((stop, index) => {
              const p = project(stop.lon, stop.lat);
              return (
                <g key={`${stop.name}-${index}`}>
                  <circle cx={p.x} cy={p.y} r="3.4" fill="#fffdf6" stroke="#2f261e" strokeWidth="1" />
                  <text x={p.x + 5} y={p.y - 5} fontSize="8" fill="#4a3f34">{stop.name}</text>
                </g>
              );
            })}
            {point ? <Ship x={point.x} y={point.y} scale={1.15} /> : null}
            <g transform="translate(566 62)">
              <rect x="0" y="0" width="108" height="54" rx="9" fill="#fbf7ec" stroke="#cdbfa8" />
              <text x="10" y="18" fontSize="10" fill="#6f6150">船队</text>
              <text x="10" y="38" fontSize="17" fill="#b23a38">{shipsLeft} 艘</text>
              <text x="54" y="37" fontSize="9" fill="#4a3f34">{ROUTE[Math.min(ROUTE.length - 1, position.index + 1)].year}</text>
            </g>
            <g transform="translate(40 352)">
              <text x="0" y="0" fontSize="10" fill="#4a3f34">向西已走 {Math.round((voyage / 100) * 360)}° 经度</text>
              <text x="0" y="16" fontSize="9" fill="#6f6150">{voyage >= 100 ? '回到西班牙：地球是球体' : '继续向西，看看能不能回到出发地'}</text>
            </g>
            <g transform="translate(548 330)">
              <circle cx="0" cy="0" r="22" fill="none" stroke="#6f6150" strokeWidth="1" strokeDasharray="3 4" />
              <path d="M-14 4 A20 20 0 0 1 12 -12" fill="none" stroke="#b23a38" strokeWidth="2" />
              <path d="M12 -12 L5 -13 L10 -6" fill="none" stroke="#b23a38" strokeWidth="2" />
              <text x="0" y="36" textAnchor="middle" fontSize="8" fill="#6f6150">一路向西</text>
            </g>
          </g>
        ) : null}

        {step === 2 ? (
          <g>
            <rect x="24" y="24" width="672" height="382" rx="12" fill="#fffdf6" stroke="#cdbfa8" />
            {evidence === 'ship' ? (
              <g>
                <rect x="34" y="42" width="652" height="250" rx="8" fill="#dbeaf0" />
                <path d="M34 292 C160 280 260 286 360 282 C460 278 570 286 686 280 L686 314 L34 314 Z" fill="#94b6c8" />
                <line x1="34" y1="292" x2="686" y2="292" stroke="#2f261e" strokeWidth="1.4" />
                <text x="56" y="70" fontSize="10" fill="#4a3f34">海平面</text>
                <g transform={`translate(${560 - shipDistance * 4.4} 292)`}>
                  <path d="M0 0 L86 0 L72 16 L10 16 Z" fill="#8b5e3c" stroke="#2f261e" strokeWidth="1.1" />
                  <path d="M42 0 L42 -66" stroke="#4a3f34" strokeWidth="2.2" />
                  <path d="M44 -64 L92 -16 L44 -16 Z" fill="#fbf7ec" stroke="#2f261e" strokeWidth="1.2" />
                  <path d="M40 -54 L8 -18 L40 -18 Z" fill="#f3ead7" stroke="#2f261e" strokeWidth="1.2" />
                </g>
                <path d="M46 318 L660 318" stroke="#6f6150" strokeWidth="1" strokeDasharray="5 5" />
                <text x="46" y="338" fontSize="9" fill="#6f6150">近处：船身先出现</text>
                <text x="520" y="338" fontSize="9" fill="#6f6150">远处：先看到桅杆</text>
                <path d="M206 274 L330 236" stroke="#b23a38" strokeWidth="1.2" strokeDasharray="4 4" />
                <text x="208" y="264" fontSize="8" fill="#b23a38">视线被海面弧度挡住</text>
              </g>
            ) : null}
            {evidence === 'horizon' ? (
              <g>
                <circle cx="360" cy="520" r="330" fill="#dbeaf0" stroke="#2f261e" strokeWidth="1.4" />
                <path d="M30 300 A330 330 0 0 1 690 300" fill="none" stroke="#94b6c8" strokeWidth="18" opacity="0.5" />
                <g transform="translate(360 286)">
                  <line x1="0" y1="0" x2="0" y2={-24 - eyeHeight * 0.9} stroke="#8b5e3c" strokeWidth="4" />
                  <circle cx="0" cy={-28 - eyeHeight * 0.9} r="6" fill="#b23a38" stroke="#2f261e" />
                  <path d={`M0 ${-28 - eyeHeight * 0.9} L${Math.min(280, 22 + horizonKm * 18)} 286`} stroke="#b23a38" strokeWidth="1.3" strokeDasharray="5 4" />
                  <text x="16" y={-38 - eyeHeight * 0.9} fontSize="9" fill="#b23a38">视点高 {eyeHeight} 米</text>
                </g>
                <text x="360" y="120" textAnchor="middle" fontSize="12" fill="#2f261e">站得越高，看到的地平线越远</text>
                <text x="360" y="146" textAnchor="middle" fontSize="20" fill="#b23a38" className="lv-mono">d ≈ 3.57 × √h = {horizonKm.toFixed(1)} km</text>
                <path d="M360 280 L360 246" stroke="#6f6150" strokeWidth="1" />
              </g>
            ) : null}
            {evidence === 'eclipse' ? (
              <g>
                <circle cx="282" cy="210" r="94" fill="#f4efe6" stroke="#2f261e" strokeWidth="1.6" />
                <circle cx="282" cy="210" r="70" fill="#fffdf6" stroke="#cdbfa8" strokeWidth="1" />
                {roundShadow ? (
                  <path d="M214 184 A76 76 0 0 0 226 252" fill="none" stroke="#b23a38" strokeWidth="13" strokeLinecap="round" opacity="0.85" />
                ) : (
                  <path d="M206 178 L246 254 L296 250 L270 176 Z" fill="#b23a38" opacity="0.65" />
                )}
                <circle cx="282" cy="210" r="118" fill="none" stroke="#cdbfa8" strokeDasharray="3 7" />
                <text x="282" y="342" textAnchor="middle" fontSize="10" fill="#6f6150">月面上的地球影子</text>
                <g transform="translate(440 156)">
                  <rect x="0" y="0" width="224" height="104" rx="10" fill="#fbf7ec" stroke="#cdbfa8" />
                  <text x="12" y="22" fontSize="11" fill="#b23a38">{roundShadow ? '圆弧影子' : '方形影子'}</text>
                  <text x="12" y="42" fontSize="9" fill="#4a3f34">
                    {roundShadow ? '只有球体投下的影子，' : '如果地球是平的，'}
                  </text>
                  <text x="12" y="58" fontSize="9" fill="#4a3f34">
                    {roundShadow ? '边缘才会总是圆弧。' : '月食影子应出现直边。'}
                  </text>
                  <text x="12" y="82" fontSize="8" fill="#6f6150">点击下方按钮切换模型</text>
                </g>
                <path d="M424 220 C382 220 356 216 330 210" stroke="#6f6150" strokeWidth="1" strokeDasharray="4 4" />
              </g>
            ) : null}
            <g transform="translate(42 360)">
              {[
                ['ship', '海边看船'],
                ['horizon', '登高望远'],
                ['eclipse', '月食弧影'],
              ].map(([key, label], index) => (
                <g key={key} transform={`translate(${index * 132} 0)`} onClick={() => setEvidence(key as typeof evidence)} style={{ cursor: 'pointer' }}>
                  <rect x="0" y="-20" width="118" height="30" rx="15" fill={evidence === key ? '#b23a38' : '#fbf7ec'} stroke={evidence === key ? '#b23a38' : '#cdbfa8'} />
                  <text x="59" y="0" textAnchor="middle" fontSize="9" fill={evidence === key ? '#fff8ec' : '#4a3f34'}>{label}</text>
                </g>
              ))}
            </g>
          </g>
        ) : null}

        {step === 3 ? (
          <g>
            <rect x="24" y="24" width="672" height="382" rx="12" fill="#fffdf6" stroke="#cdbfa8" />
            <circle cx="244" cy="208" r="116" fill="#b4cfda" stroke="#2f261e" strokeWidth="2" />
            <ellipse cx="244" cy="208" rx="152" ry="38" fill="none" stroke="#c98a2e" strokeWidth="2" transform="rotate(-14 244 208)" />
            <path d="M130 208 A114 114 0 0 1 358 208" fill="none" stroke="#fbf7ec" strokeWidth="7" opacity="0.65" />
            <text x="244" y="188" textAnchor="middle" fontSize="10" fill="#2f261e">平均半径</text>
            <text x="244" y="216" textAnchor="middle" fontSize="24" fill="#b23a38" className="lv-mono">6371 km</text>
            <text x="244" y="240" textAnchor="middle" fontSize="10" fill="#4a3f34">赤道周长约 4 万 km</text>
            <path d="M142 322 L346 322" stroke="#6f6150" strokeWidth="1" />
            <text x="244" y="342" textAnchor="middle" fontSize="9" fill="#6f6150">表面积约 5.1 亿 km²</text>

            <g transform="translate(426 66)">
              <rect x="0" y="0" width="238" height="232" rx="10" fill="#fbf7ec" stroke="#cdbfa8" />
              <text x="14" y="24" fontSize="12" fill="#2f261e">绕赤道一圈要多久？</text>
              <text x="14" y="50" fontSize="9" fill="#6f6150">速度</text>
              <text x="196" y="50" textAnchor="end" fontSize="9" fill="#6f6150">约 4.0 万 km</text>
              <g transform="translate(14 66)">
                {[
                  ['walk', '步行 5 km/h'],
                  ['rail', '高铁 300 km/h'],
                  ['plane', '飞机 900 km/h'],
                  ['light', '光 30 万 km/s'],
                ].map(([key, label], index) => (
                  <g key={key} transform={`translate(0 ${index * 34})`} onClick={() => setTravelMode(key as typeof travelMode)} style={{ cursor: 'pointer' }}>
                    <rect x="0" y="0" width="210" height="27" rx="7" fill={travelMode === key ? '#b23a38' : '#fffdf6'} stroke={travelMode === key ? '#b23a38' : '#cdbfa8'} />
                    <text x="10" y="18" fontSize="9" fill={travelMode === key ? '#fff8ec' : '#4a3f34'}>{label}</text>
                  </g>
                ))}
              </g>
              <text x="14" y="212" fontSize="10" fill="#6f6150">需要</text>
              <text x="58" y="214" fontSize="18" fill="#b23a38" className="lv-mono">{travelLabel}</text>
            </g>
            <g transform="translate(52 296)">
              <rect x="0" y="0" width="322" height="82" rx="9" fill="#fbf7ec" stroke="#cdbfa8" />
              <text x="12" y="22" fontSize="10" fill="#b23a38">换个尺度看</text>
              <text x="12" y="42" fontSize="9" fill="#4a3f34">地球表面积 ≈ 7.1 万个标准足球场</text>
              <text x="12" y="60" fontSize="9" fill="#4a3f34">赤道周长 ≈ 400 个 100 km 马拉松</text>
              <text x="12" y="76" fontSize="8" fill="#6f6150">数据取近似值，用于建立尺度感。</text>
            </g>
          </g>
        ) : null}
      </svg>
      <div className="lv-legend">
        {step === 0 ? (
          <>
            <span><i style={{ borderColor: '#b23a38' }} />当前证据</span>
            <span><i style={{ borderColor: '#6f6150', borderStyle: 'dashed' }} />时间轴</span>
          </>
        ) : null}
        {step === 1 ? (
          <>
            <span><i style={{ borderColor: '#b23a38' }} />向西航线</span>
            <span><i style={{ borderColor: '#6f6150', borderStyle: 'dashed' }} />未走航段</span>
          </>
        ) : null}
        {step === 2 ? (
          <>
            <span><i style={{ borderColor: '#b23a38' }} />关键证据</span>
            <span><i style={{ borderColor: '#5f86a0' }} />海面 / 地平线</span>
          </>
        ) : null}
        {step === 3 ? (
          <>
            <span><i style={{ borderColor: '#b23a38' }} />半径</span>
            <span><i style={{ borderColor: '#c98a2e', borderStyle: 'dashed' }} />赤道</span>
          </>
        ) : null}
      </div>
      <div className="lv-hud">
        <div className="lv-hud-card">
          {step === 0 ? <><span>当前</span><b>{ERAS[era].title}</b></> : null}
          {step === 1 ? <><span>向西经度</span><b>{Math.round((voyage / 100) * 360)}°</b></> : null}
          {step === 2 ? <><span>{evidence === 'ship' ? '船离岸' : evidence === 'horizon' ? '地平线' : '影子'}</span><b>{evidence === 'ship' ? `${shipDistance} km` : evidence === 'horizon' ? `${horizonKm.toFixed(1)} km` : roundShadow ? '圆弧' : '方形'}</b></> : null}
          {step === 3 ? <><span>绕行时间</span><b>{travelLabel}</b></> : null}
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
            '人类对地球形状的认识，从猜想到推理，再到环球航行和卫星照片，经历了两千多年。',
            '1519 年，麦哲伦船队从西班牙出发，一直向西。三年后，唯一幸存的船回到了出发地。',
            '海边先见桅杆、登高看得更远、月食影子是圆弧——三组现象都指向同一个结论。',
            '地球很大，但可以用半径、赤道周长和表面积三个数字来描述它。',
          ][step]
        }
      />
      <div className="n-body">
        {step === 0 ? (
          <ControlSection title="时间轴" note="点选四个阶段">
            <PresetPills
              items={ERAS.map((item, index) => ({ key: String(index), label: item.year }))}
              active={String(era)}
              onSelect={(key) => setEra(Number(key))}
            />
            <div className="sh-era-card">
              <b>{ERAS[era].title}</b>
              <p>{ERAS[era].body}</p>
              <span>{ERAS[era].tag}</span>
            </div>
          </ControlSection>
        ) : null}

        {step === 1 ? (
          <ControlSection title="向西航行" note="拖动进度或播放">
            <TickSlider label="航程" value={Math.round(voyage)} unit="%" onChange={setVoyage} />
            <div className="sh-row">
              <button type="button" className={`lv-btn${sailing ? ' on' : ''}`} onClick={() => setSailing((value) => !value)}>
                {sailing ? '暂停航行' : '向西航行'}
              </button>
              <button type="button" className="lv-btn" onClick={() => { setVoyage(0); setSailing(false); }}>
                回到西班牙
              </button>
            </div>
            <div className="sh-milestones">
              {ROUTE.filter((_, index) => index > 0 && index < ROUTE.length - 1).map((stop) => (
                <span key={stop.name} className={voyage >= (ROUTE.indexOf(stop) / (ROUTE.length - 1)) * 100 ? 'on' : undefined}>
                  {stop.name}
                </span>
              ))}
            </div>
          </ControlSection>
        ) : null}

        {step === 2 ? (
          <ControlSection title="选择证据" note="三种现象互相印证">
            <PresetPills
              items={[
                { key: 'ship', label: '海边看船' },
                { key: 'horizon', label: '登高望远' },
                { key: 'eclipse', label: '月食弧影' },
              ]}
              active={evidence}
              onSelect={(key) => setEvidence(key as typeof evidence)}
            />
            {evidence === 'ship' ? (
              <TickSlider label="船离岸距离" value={shipDistance} min={2} max={100} unit="km" onChange={setShipDistance} />
            ) : null}
            {evidence === 'horizon' ? (
              <TickSlider label="视点高度" value={eyeHeight} min={1} max={120} unit="m" onChange={setEyeHeight} />
            ) : null}
            {evidence === 'eclipse' ? (
              <ToggleSwitch checked={roundShadow} onChange={setRoundShadow} label="按球体投影" hint="关掉后看看方形影子是否吻合" />
            ) : null}
            <p className="sh-note">
              {evidence === 'ship'
                ? '船身被海面弧度挡住，桅杆先露出，说明海面是弯曲的。'
                : evidence === 'horizon'
                  ? '视点越高，地平线越远；在平面上，这个关系不会成立。'
                  : '月食时地球影子边缘始终是圆弧，平面大地无法解释。'}
            </p>
          </ControlSection>
        ) : null}

        {step === 3 ? (
          <ControlSection title="绕行方式" note="比较不同速度">
            <PresetPills
              items={[
                { key: 'walk', label: '步行' },
                { key: 'rail', label: '高铁' },
                { key: 'plane', label: '飞机' },
                { key: 'light', label: '光' },
              ]}
              active={travelMode}
              onSelect={(key) => setTravelMode(key as typeof travelMode)}
            />
            <div className="sh-row">
              <span className="lv-chip">赤道周长 40075 km</span>
              <span className="lv-chip">平均半径 6371 km</span>
            </div>
          </ControlSection>
        ) : null}

        <div className="lv-readouts">
          <Readout label="证据阶段" value={step === 0 ? ERAS[era].tag : step === 1 ? `${shipsLeft} 艘` : step === 2 ? (evidence === 'ship' ? '先见桅杆' : evidence === 'horizon' ? '站高看远' : '圆弧影子') : '球体'} tone="red" />
          <Readout label={step === 1 ? '向西经度' : step === 2 ? '视点高度' : '赤道周长'} value={step === 1 ? Math.round((voyage / 100) * 360) : step === 2 ? eyeHeight : 40075} unit={step === 1 ? '°' : step === 2 ? 'm' : 'km'} tone="blue" />
          <Readout label={step === 3 ? '绕行时间' : step === 1 ? '船队' : '结论'} value={step === 3 ? travelLabel : step === 1 ? (voyage >= 100 ? '回到出发地' : '向西航行中') : '地球是球体'} tone="green" />
        </div>

        <LessonPoints page={page} step={step} />
        <LessonThink page={page} note="把“看到的证据”和“推出的形状”分开说：现象越能排除其他形状，结论就越可靠。" />
        <LessonQuiz page={page} />
      </div>
      <LessonPager step={step} total={STEPS.length} onStep={runtime.setStep} />
    </>
  );

  return <LessonBook runtime={runtime} stage={stage} notes={notes} />;
}
