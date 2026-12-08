/**
 * `/ethnic` 民族 · 五十六个民族（八年级上册 8a-04）。
 *
 * 2D 舞台：
 * - 步骤 0「56 个民族的人口」：七普 56 个民族人口柱图 + 汉族 / 少数民族占比；
 * - 步骤 1「民族文字」：藏 / 蒙 / 维 / 壮 / 朝文对照卡与普通话意义；
 * - 步骤 2「传统民居」：蒙古包 / 傣族竹楼 / 藏族碉房 / 湘西吊脚楼 / 陕北窑洞 / 北京四合院与服饰节庆；
 * - 步骤 3「民族分布」：中国民族分布图点选少数民族，理解「大杂居、小聚居、交错居住」。
 *
 * 3D 联动字段：sceneMode（map / house）、selectedEthnic、houseKey、scriptKey、view。
 */
import { useCallback, useMemo, useState } from 'react';
import type { LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { pageBySlug } from '@/data/catalog';
import {
  CHINA_ISLANDS,
  CHINA_MAIN,
  ETHNICS,
  ETHNIC_FEATURES,
  ETHNIC_POP_SORTED,
  ETHNIC_SCRIPTS,
  HAN_SHARE,
  HOUSES,
  MINORITY_SHARE,
  type EthnicRegion,
  type HouseDef,
  type HouseKey,
  type ScriptKey,
} from '@/data/geo/chinaBase';
import type { LabEngineState } from '../shared/useLabEngine';
import {
  BLUE,
  GOLD,
  GREEN,
  INK,
  LAND,
  MiniBars,
  NotesBody,
  NotesHead,
  RED,
  SEA,
  SOFT,
  STAGE_H,
  STAGE_W,
  ChinaLabShell,
  ChinaMapFrame,
  ChinaStage,
  Graticule,
  createChinaProjection,
  pointsToPath,
  useChinaLesson,
  type StageProj,
} from './_chinaShared';

const page = pageBySlug.get('ethnic')!;

const STEPS = ['56 个民族的人口', '民族文字', '传统民居', '民族分布'] as const;

const VIEWS: TheaterViewOption[] = [
  ['map', '全国分布', '分布'],
  ['focus', '聚焦所选民族', '聚焦'],
  ['house', '民居模型', '民居'],
];

interface EthnicExtra {
  sceneMode: 'map' | 'house';
  selectedEthnic: string;
  houseKey: DwellingKey;
  scriptKey: ScriptKey;
}

type DwellingKey = HouseKey | 'huiFlat' | 'uyghurFlat' | 'koreanKang';

interface DwellingInfo extends Omit<HouseDef, 'key'> {
  readonly key: DwellingKey;
}

const INITIAL_EXTRA: EthnicExtra = {
  sceneMode: 'map',
  selectedEthnic: '',
  houseKey: 'yurt',
  scriptKey: 'tibetan',
};

type StepDefaults = Partial<EthnicExtra> & { view?: string };

const STEP_DEFAULTS: Record<number, StepDefaults> = {
  0: { sceneMode: 'map', view: 'map' },
  1: { sceneMode: 'map', view: 'map', scriptKey: 'tibetan' },
  2: { sceneMode: 'house', view: 'house', houseKey: 'yurt' },
  3: { sceneMode: 'map', view: 'map' },
};

const LEGENDS: Record<number, ReadonlyArray<LegendItem>> = {
  0: [
    ['汉族', '#b23a38', 'fill'],
    ['少数民族', '#3d7a4f', 'fill'],
    ['人口（万人）', '#2b67a3', 'line'],
  ],
  1: [
    ['民族文字', '#2b67a3', 'fill'],
    ['音译', '#c06f17', 'dot'],
    ['普通话意义', '#3d7a4f', 'dot'],
  ],
  2: [
    ['民居', '#8a6a4a', 'fill'],
    ['气候', '#2b67a3', 'dot'],
    ['服饰 / 节庆', '#b23a38', 'dot'],
  ],
  3: [
    ['民族聚居点', '#3f9a6a', 'dot'],
    ['选中民族', '#b23a38', 'dot'],
    ['国界', '#6b5a44', 'line'],
  ],
};

const LEADS = [
  '我国是统一的多民族国家，共有 56 个民族。汉族人口最多，约占全国人口的 91%；少数民族中壮族人口最多。',
  '我国各民族都有自己的语言和文字。藏、蒙、维、壮、朝鲜等民族都有本民族的文字。',
  '不同民族的传统民居与当地的自然环境密切相关：草原上的蒙古包、湿热地区的竹楼、高原上的碉房。',
  '我国民族分布具有「大杂居、小聚居、交错居住」的特点。',
];

const EXTRA_DWELLINGS: readonly DwellingInfo[] = [
  {
    key: 'huiFlat',
    name: '回族平顶合院',
    ethnic: '回族',
    climate: '温带大陆性 · 干旱少雨',
    feature: '土坯或砖砌平顶 · 围合成院 · 便于晾晒',
    material: '土坯 + 砖木 + 白灰',
  },
  {
    key: 'uyghurFlat',
    name: '维吾尔族阿以旺',
    ethnic: '维吾尔族',
    climate: '温带大陆性 · 昼夜温差大',
    feature: '厚墙小窗 · 平顶 · 夏廊冬室',
    material: '土坯 + 木材 + 葡萄架',
  },
  {
    key: 'koreanKang',
    name: '朝鲜族温突民居',
    ethnic: '朝鲜族',
    climate: '温带季风 · 冬季严寒',
    feature: '矮墙大窗 · 地炕取暖 · 屋顶平缓',
    material: '木构 + 白灰 + 青瓦',
  },
];

const DWELLING_BY_KEY: ReadonlyMap<DwellingKey, DwellingInfo> = new Map([
  ...HOUSES.map((house) => [house.key as DwellingKey, house as DwellingInfo] as const),
  ...EXTRA_DWELLINGS.map((house) => [house.key, house] as const),
]);

const DWELLING_ORDER: readonly DwellingKey[] = [
  ...HOUSES.map((house) => house.key as DwellingKey),
  ...EXTRA_DWELLINGS.map((house) => house.key),
];

const ETHNIC_DWELLING: Readonly<Record<string, DwellingKey>> = {
  hui: 'huiFlat',
  uyghur: 'uyghurFlat',
  korean: 'koreanKang',
};

function dwellingForEthnic(key: string): DwellingKey {
  const override = ETHNIC_DWELLING[key];
  if (override) return override;
  const ethnic = ETHNICS.find((item) => item.key === key);
  return (ethnic?.house as DwellingKey) ?? 'yurt';
}

const HOUSE_FACTS: Record<DwellingKey, { dress: string; festival: string }> = {
  yurt: { dress: '蒙古袍 · 腰带 · 靴子', festival: '那达慕大会（摔跤、赛马、射箭）' },
  bamboo: { dress: '筒裙 · 窄袖短衫', festival: '泼水节' },
  diaofang: { dress: '藏袍 · 氆氇 · 哈达', festival: '雪顿节 · 锅庄舞' },
  diaojiao: { dress: '银饰 · 绣花衣 · 百褶裙', festival: '芦笙节 · 苗年' },
  yaodong: { dress: '对襟棉袄 · 白羊肚手巾', festival: '安塞腰鼓 · 春节' },
  siheyuan: { dress: '传统汉服 / 现代服饰', festival: '春节 · 元宵节' },
  huiFlat: { dress: '白帽 · 盖头 · 素雅长衣', festival: '开斋节 · 古尔邦节' },
  uyghurFlat: { dress: '花帽 · 袷袢 · 艾德莱斯绸', festival: '古尔邦节 · 肉孜节 · 麦西热甫' },
  koreanKang: { dress: '朝鲜族短衣长裙 · 船形鞋', festival: '岁首节 · 秋夕' },
};

function readExtra(state: LabEngineState): EthnicExtra {
  const sceneMode = state.sceneMode === 'house' || state.view === 'house' ? 'house' : 'map';
  const rawEthnic = typeof state.selectedEthnic === 'string' ? state.selectedEthnic : '';
  const selectedEthnic = ETHNICS.some((e) => e.key === rawEthnic) ? rawEthnic : '';
  const rawHouse = typeof state.houseKey === 'string' ? state.houseKey : '';
  const houseKey = (DWELLING_BY_KEY.has(rawHouse as DwellingKey) ? rawHouse : 'yurt') as DwellingKey;
  const rawScript = typeof state.scriptKey === 'string' ? state.scriptKey : '';
  const scriptKey = (ETHNIC_SCRIPTS.find((s) => s.key === rawScript)?.key ?? 'tibetan') as ScriptKey;
  return { sceneMode, selectedEthnic, houseKey, scriptKey };
}

const TOP_N = 18;
const OTHER_ETHNIC = '其他少数民族';
const REST_COUNT = ETHNIC_POP_SORTED.length - TOP_N;
const REST_POP = ETHNIC_POP_SORTED.slice(TOP_N).reduce((sum, item) => sum + item.popWan, 0);

// ───────────────────────── 步骤 0：人口柱图 ─────────────────────────
function PopChart({ picked, onPick }: { picked: string; onPick: (name: string) => void }) {
  const top = ETHNIC_POP_SORTED.slice(0, TOP_N);
  const max = top[0]?.popWan ?? 1;
  const barWidth = (value: number) => Math.max(2, Math.sqrt(Math.max(0, value) / max) * (right - left));
  const left = 96;
  const right = STAGE_W - 60;
  const top0 = 46;
  const bottom = STAGE_H - 64;
  const rowH = (bottom - top0) / (TOP_N + 1);
  const total = ETHNIC_POP_SORTED.reduce((sum, item) => sum + item.popWan, 0);

  return (
    <svg className="cn8-svg" viewBox={`0 0 ${STAGE_W} ${STAGE_H}`} role="img" aria-label="七普 56 个民族人口柱图">
      <rect x="0" y="0" width={STAGE_W} height={STAGE_H} fill="#fffdf6" opacity="0.5" />
      <text x="18" y="26" fontSize="13" fill={INK} className="cn8-label cn8-plain">
        七普 56 个民族人口（万人）· 条形为平方根刻度 · 点一条看占比
      </text>
      {top.map((item, index) => {
        const width = barWidth(item.popWan);
        const y = top0 + index * rowH;
        const isHan = item.name === '汉族';
        const active = picked === item.name;
        return (
          <g key={item.name} style={{ cursor: 'pointer' }} onPointerUp={() => onPick(item.name)}>
            <text x={left - 10} y={y + rowH * 0.62} fontSize="11" fill={active ? RED : INK} textAnchor="end" className="cn8-label cn8-plain">
              {item.name}
            </text>
            <rect
              x={left}
              y={y + 3}
              width={width}
              height={rowH - 7}
              rx="4"
              fill={isHan ? RED : GREEN}
              opacity={active ? 1 : 0.82}
            />
            <text x={left + width + 8} y={y + rowH * 0.62} fontSize="10.5" fill={SOFT} className="cn8-label cn8-plain">
              {item.popWan >= 100 ? Math.round(item.popWan) : item.popWan}
            </text>
          </g>
        );
      })}
      <g style={{ cursor: 'pointer' }} onPointerUp={() => onPick(OTHER_ETHNIC)}>
        <text x={left - 10} y={top0 + TOP_N * rowH + rowH * 0.62} fontSize="11" fill={INK} textAnchor="end" className="cn8-label cn8-plain">
          其他 {REST_COUNT} 个民族
        </text>
        <rect
          x={left}
          y={top0 + TOP_N * rowH + 3}
          width={barWidth(REST_POP)}
          height={rowH - 7}
          rx="4"
          fill={BLUE}
          opacity="0.7"
        />
        <text
          x={left + barWidth(REST_POP) + 8}
          y={top0 + TOP_N * rowH + rowH * 0.62}
          fontSize="10.5"
          fill={SOFT}
          className="cn8-label cn8-plain"
        >
          {Math.round(REST_POP)}
        </text>
      </g>
      <text x={STAGE_W - 18} y={STAGE_H - 22} fontSize="11" fill={SOFT} textAnchor="end" className="cn8-label cn8-plain">
        全国总人口约 {Math.round(total / 10000)} 亿 · 汉族 {HAN_SHARE}% · 少数民族 {MINORITY_SHARE}%
      </text>
    </svg>
  );
}

// ───────────────────────── 步骤 1：文字对照卡 ─────────────────────────
function ScriptCard({ scriptKey }: { scriptKey: ScriptKey }) {
  const item = ETHNIC_SCRIPTS.find((s) => s.key === scriptKey) ?? ETHNIC_SCRIPTS[0];
  return (
    <svg className="cn8-svg" viewBox={`0 0 ${STAGE_W} ${STAGE_H}`} role="img" aria-label="民族文字对照卡">
      <rect x="0" y="0" width={STAGE_W} height={STAGE_H} fill="#fffdf6" opacity="0.5" />
      <text x="18" y="28" fontSize="13" fill={INK} className="cn8-label cn8-plain">
        {item.ethnic} · {item.script}
      </text>
      <g transform="translate(60 80)">
        <rect x="0" y="0" width={STAGE_W - 120} height="170" rx="14" fill="#fffdf6" stroke={INK} strokeOpacity="0.35" />
        <text
          x={(STAGE_W - 120) / 2}
          y="96"
          fontSize="54"
          fill={INK}
          textAnchor="middle"
          className="cn8-label cn8-plain"
        >
          {item.sample}
        </text>
      </g>
      <g transform="translate(60 280)">
        <rect x="0" y="0" width="340" height="110" rx="12" fill="#fff8e6" stroke={GOLD} />
        <text x="18" y="30" fontSize="12" fill={SOFT} className="cn8-label cn8-plain">
          音译
        </text>
        <text x="18" y="62" fontSize="26" fill={INK} className="cn8-label cn8-plain">
          {item.pinyin}
        </text>
        <text x="18" y="92" fontSize="11.5" fill={SOFT} className="cn8-label cn8-plain">
          读作「{item.pinyin}」
        </text>
      </g>
      <g transform="translate(430 280)">
        <rect x="0" y="0" width={STAGE_W - 490} height="110" rx="12" fill="#eef4ea" stroke={GREEN} />
        <text x="18" y="30" fontSize="12" fill={SOFT} className="cn8-label cn8-plain">
          普通话意义
        </text>
        <text x="18" y="62" fontSize="26" fill={INK} className="cn8-label cn8-plain">
          {item.meaning}
        </text>
        <text x="18" y="92" fontSize="11.5" fill={SOFT} className="cn8-label cn8-plain">
          {item.ethnic}日常问候语
        </text>
      </g>
      <text x="18" y={STAGE_H - 40} fontSize="11.5" fill={SOFT} className="cn8-label cn8-plain">
        汉语是全国通用语言，各民族之间用普通话交流；国家推广普通话，同时保护各民族的语言文字。
      </text>
    </svg>
  );
}

// ───────────────────────── 步骤 2：民居示意 ─────────────────────────
function HouseArt({ houseKey }: { houseKey: DwellingKey }) {
  const common = { stroke: INK, strokeWidth: 2, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };
  switch (houseKey) {
    case 'yurt':
      return (
        <g>
          <ellipse cx="120" cy="150" rx="84" ry="16" fill="rgba(60,42,22,.12)" />
          <path d="M40 150 L40 96 Q120 40 200 96 L200 150 Z" fill="#f3ead7" {...common} />
          <path d="M40 96 Q120 76 200 96" fill="none" {...common} />
          <path d="M120 66 L120 40" {...common} />
          <rect x="104" y="112" width="32" height="38" rx="4" fill="#c8695a" {...common} />
          <path d="M60 120 L60 150 M90 112 L90 150 M150 112 L150 150 M180 120 L180 150" stroke={INK} strokeWidth="1" opacity="0.4" />
        </g>
      );
    case 'bamboo':
      return (
        <g>
          <ellipse cx="120" cy="164" rx="88" ry="12" fill="rgba(60,42,22,.12)" />
          <path d="M52 164 L52 112 M88 164 L88 112 M152 164 L152 112 M188 164 L188 112" {...common} />
          <rect x="40" y="92" width="160" height="22" fill="#d4ad78" {...common} />
          <rect x="52" y="58" width="136" height="34" fill="#e6d7ae" {...common} />
          <path d="M30 62 L120 14 L210 62 Z" fill="#a9bf8c" {...common} />
          <rect x="104" y="70" width="32" height="22" fill="#6b5a44" {...common} />
        </g>
      );
    case 'diaofang':
      return (
        <g>
          <ellipse cx="120" cy="164" rx="80" ry="12" fill="rgba(60,42,22,.12)" />
          <path d="M62 164 L62 52 L178 52 L178 164 Z" fill="#cfc6b6" {...common} />
          <path d="M56 52 L184 52" stroke={INK} strokeWidth="4" strokeLinecap="round" />
          <rect x="82" y="76" width="20" height="24" fill="#6b5a44" {...common} />
          <rect x="138" y="76" width="20" height="24" fill="#6b5a44" {...common} />
          <rect x="108" y="118" width="24" height="46" fill="#8a6a4a" {...common} />
          <path d="M62 100 L178 100 M62 128 L178 128" stroke={INK} strokeWidth="0.9" opacity="0.35" />
        </g>
      );
    case 'diaojiao':
      return (
        <g>
          <path d="M20 168 L220 128 L220 168 Z" fill="rgba(60,42,22,.14)" />
          <path d="M60 160 L60 118 M92 152 L92 112 M148 142 L148 106 M180 136 L180 100" {...common} />
          <rect x="52" y="76" width="136" height="38" fill="#d4ad78" {...common} />
          <path d="M36 80 L120 34 L204 80 Z" fill="#6b5a44" {...common} />
          <rect x="70" y="88" width="22" height="20" fill="#8a6a4a" {...common} />
          <rect x="150" y="88" width="22" height="20" fill="#8a6a4a" {...common} />
        </g>
      );
    case 'yaodong':
      return (
        <g>
          <path d="M20 168 L20 76 Q120 44 220 76 L220 168 Z" fill="#e6d7ae" {...common} />
          <path d="M56 168 L56 124 Q80 98 104 124 L104 168 Z" fill="#6b5a44" {...common} />
          <path d="M136 168 L136 124 Q160 98 184 124 L184 168 Z" fill="#6b5a44" {...common} />
          <path d="M20 96 Q120 68 220 96" fill="none" stroke={INK} strokeWidth="1" opacity="0.4" />
        </g>
      );
    case 'huiFlat':
      return (
        <g>
          <ellipse cx="120" cy="164" rx="92" ry="12" fill="rgba(60,42,22,.12)" />
          <path d="M36 164 L36 86 L204 86 L204 164 Z" fill="#e8dcc4" {...common} />
          <path d="M30 86 L210 86 L210 70 L30 70 Z" fill="#cbb894" {...common} />
          <path d="M36 70 L204 70" stroke={INK} strokeWidth="3" strokeLinecap="round" />
          <rect x="58" y="104" width="34" height="34" fill="#fffdf6" {...common} />
          <rect x="148" y="104" width="34" height="34" fill="#fffdf6" {...common} />
          <path d="M96 164 L96 128 Q120 108 144 128 L144 164 Z" fill="#7d5a3c" {...common} />
          <path d="M58 148 L92 148 M148 148 L182 148" stroke={INK} strokeWidth="0.9" opacity="0.35" />
        </g>
      );
    case 'uyghurFlat':
      return (
        <g>
          <ellipse cx="120" cy="166" rx="90" ry="12" fill="rgba(60,42,22,.12)" />
          <path d="M42 166 L42 92 L198 92 L198 166 Z" fill="#e4cfaa" {...common} />
          <path d="M36 92 L204 78 L204 90 L36 104 Z" fill="#c9a86e" {...common} />
          <rect x="62" y="108" width="28" height="28" fill="#8a6a4a" {...common} />
          <rect x="150" y="108" width="28" height="28" fill="#8a6a4a" {...common} />
          <path d="M100 166 L100 126 L140 126 L140 166 Z" fill="#6b5a44" {...common} />
          <path d="M42 120 L198 120" stroke={INK} strokeWidth="0.8" opacity="0.3" />
          <path d="M56 62 Q120 38 184 62" fill="none" stroke={GREEN} strokeWidth="1.6" />
          <circle cx="76" cy="58" r="4" fill="#7fae6a" />
          <circle cx="112" cy="48" r="4" fill="#7fae6a" />
          <circle cx="150" cy="50" r="4" fill="#7fae6a" />
          <circle cx="178" cy="61" r="4" fill="#7fae6a" />
        </g>
      );
    case 'koreanKang':
      return (
        <g>
          <ellipse cx="120" cy="166" rx="92" ry="12" fill="rgba(60,42,22,.12)" />
          <path d="M40 166 L40 96 L200 96 L200 166 Z" fill="#f4efe2" {...common} />
          <path d="M28 96 L120 52 L212 96 Z" fill="#5c5a58" {...common} />
          <path d="M28 96 Q120 74 212 96" fill="none" stroke={INK} strokeWidth="1.2" opacity="0.45" />
          <rect x="58" y="112" width="34" height="30" fill="#fffdf6" {...common} />
          <rect x="148" y="112" width="34" height="30" fill="#fffdf6" {...common} />
          <path d="M100 166 L100 138 L140 138 L140 166 Z" fill="#8a6a4a" {...common} />
          <rect x="164" y="60" width="10" height="34" fill="#6b5a44" {...common} />
          <path d="M40 154 L200 154" stroke={INK} strokeWidth="1" opacity="0.35" />
        </g>
      );
    default:
      return (
        <g>
          <rect x="40" y="60" width="160" height="100" fill="#f3ead7" {...common} />
          <rect x="92" y="88" width="56" height="44" fill="#fffdf6" {...common} />
          <path d="M36 62 L120 26 L204 62 Z" fill="#6b5a44" {...common} />
          <rect x="110" y="128" width="20" height="32" fill="#c8695a" {...common} />
          <path d="M40 110 L92 110 M148 110 L200 110" stroke={INK} strokeWidth="1" opacity="0.4" />
        </g>
      );
  }
}

function HousePanel({ houseKey }: { houseKey: DwellingKey }) {
  const info = DWELLING_BY_KEY.get(houseKey) ?? HOUSES[0];
  const facts = HOUSE_FACTS[houseKey];
  return (
    <svg className="cn8-svg" viewBox={`0 0 ${STAGE_W} ${STAGE_H}`} role="img" aria-label={`${info.name}示意`}>
      <rect x="0" y="0" width={STAGE_W} height={STAGE_H} fill="#fffdf6" opacity="0.5" />
      <text x="18" y="28" fontSize="13" fill={INK} className="cn8-label cn8-plain">
        {info.name} · {info.ethnic}
      </text>
      <g transform="translate(70 70) scale(1.6)">
        <HouseArt houseKey={houseKey} />
      </g>
      <g transform="translate(60 390)">
        <rect x="0" y="0" width={STAGE_W - 120} height="130" rx="12" fill="#fffdf6" stroke={INK} strokeOpacity="0.3" />
        <text x="20" y="30" fontSize="12" fill={SOFT} className="cn8-label cn8-plain">
          气候
        </text>
        <text x="80" y="30" fontSize="13" fill={INK} className="cn8-label cn8-plain">
          {info.climate}
        </text>
        <text x="20" y="58" fontSize="12" fill={SOFT} className="cn8-label cn8-plain">
          特点
        </text>
        <text x="80" y="58" fontSize="13" fill={INK} className="cn8-label cn8-plain">
          {info.feature}
        </text>
        <text x="20" y="86" fontSize="12" fill={SOFT} className="cn8-label cn8-plain">
          材料
        </text>
        <text x="80" y="86" fontSize="13" fill={INK} className="cn8-label cn8-plain">
          {info.material}
        </text>
        <text x="20" y="114" fontSize="12" fill={SOFT} className="cn8-label cn8-plain">
          服饰 / 节庆
        </text>
        <text x="110" y="114" fontSize="13" fill={RED} className="cn8-label cn8-plain">
          {facts.dress} · {facts.festival}
        </text>
      </g>
      <text x="18" y={STAGE_H - 24} fontSize="11.5" fill={SOFT} className="cn8-label cn8-plain">
        民居是自然环境的镜子：屋顶形状、墙体厚薄、是否架空，都写在气候和地形里。
      </text>
    </svg>
  );
}

// ───────────────────────── 步骤 3：民族分布 ─────────────────────────
function EthnicMap({
  proj,
  selected,
  onPick,
}: {
  proj: StageProj;
  selected: string;
  onPick: (key: string) => void;
}) {
  const mainland = useMemo(() => pointsToPath(proj, CHINA_MAIN, true), [proj]);
  const marks = useMemo(
    () => ETHNICS.map((item) => ({ item, at: proj.project(item.lon, item.lat) })),
    [proj],
  );

  return (
    <svg className="cn8-svg" viewBox={`0 0 ${STAGE_W} ${STAGE_H}`} role="img" aria-label="中国民族分布图">
      <rect x="0" y="0" width={STAGE_W} height={STAGE_H} fill={SEA} opacity="0.4" />
      <Graticule proj={proj} />
      <path d={mainland} fill={LAND} stroke="#6b5a44" strokeWidth="1.2" strokeLinejoin="round" />
      {CHINA_ISLANDS.map((ring, index) => (
        <path key={index} d={pointsToPath(proj, ring, true)} fill={LAND} stroke="#6b5a44" strokeWidth="0.9" />
      ))}
      {marks.map(({ item, at }) => {
        if (!at) return null;
        const active = item.key === selected;
        return (
          <g key={item.key} style={{ cursor: 'pointer' }} onPointerUp={() => onPick(item.key)}>
            <circle cx={at[0]} cy={at[1]} r={active ? 20 : 13} fill={item.color} fillOpacity={active ? 0.35 : 0.22} />
            <circle
              cx={at[0]}
              cy={at[1]}
              r={active ? 6 : 4.4}
              fill={item.color}
              stroke={active ? RED : '#fffdf6'}
              strokeWidth={active ? 2 : 1.1}
            />
            <text x={at[0] + 8} y={at[1] + 4} fontSize={active ? 13 : 11.5} fill={active ? RED : INK} className="cn8-label">
              {item.name}
            </text>
          </g>
        );
      })}
      <text x="18" y="26" fontSize="12.5" fill={INK} className="cn8-label cn8-plain">
        点一点民族聚居点 · 大杂居、小聚居、交错居住
      </text>
    </svg>
  );
}

// ───────────────────────── 页面 ─────────────────────────
export default function EthnicLab() {
  const rt = useChinaLesson({
    page,
    steps: STEPS,
    views: VIEWS,
    initialExtra: INITIAL_EXTRA as unknown as Record<string, unknown>,
    legend: (step) => LEGENDS[step] ?? LEGENDS[0],
    stepDefaults: (step) => (STEP_DEFAULTS[step] ?? {}) as Record<string, unknown>,
    bridge: (engine) => ({
      pickAt3d: (_lon, _lat, hitId) => {
        if (typeof hitId === 'string' && ETHNICS.some((item) => item.key === hitId)) {
          engine.patchState?.({ view: 'focus' });
        }
      },
    }),
  });
  const { state, patch } = rt;
  const extra = useMemo(() => readExtra(state), [state]);
  const [pickedName, setPickedName] = useState('汉族');

  const proj = useMemo(() => createChinaProjection(), []);
  const step = state.step;
  const selected: EthnicRegion | null = useMemo(
    () => ETHNICS.find((item) => item.key === extra.selectedEthnic) ?? null,
    [extra.selectedEthnic],
  );
  const picked = useMemo(
    () =>
      pickedName === OTHER_ETHNIC
        ? { name: `其他 ${REST_COUNT} 个民族`, popWan: REST_POP }
        : ETHNIC_POP_SORTED.find((item) => item.name === pickedName) ?? ETHNIC_POP_SORTED[0],
    [pickedName],
  );
  const totalPop = useMemo(() => ETHNIC_POP_SORTED.reduce((sum, item) => sum + item.popWan, 0), []);
  const houseInfo = DWELLING_BY_KEY.get(extra.houseKey) ?? HOUSES[0];
  const selectedDwelling = selected ? dwellingForEthnic(selected.key) : null;

  const pickEthnic = useCallback(
    (key: string) => {
      const next = extra.selectedEthnic === key ? '' : key;
      const ethnic = ETHNICS.find((item) => item.key === next);
      patch({
        selectedEthnic: next,
        houseKey: ethnic ? dwellingForEthnic(ethnic.key) : extra.houseKey,
        sceneMode: 'map',
      });
      rt.setView(next ? 'focus' : 'map');
    },
    [extra.houseKey, extra.selectedEthnic, patch, rt],
  );

  const stage = (
    <ChinaStage
      paused={rt.paused2d}
      legend={LEGENDS[step] ?? LEGENDS[0]}
      hud={
        step === 0
          ? [
              ['56 个民族', '汉族 1 个 + 少数民族 55 个'],
              ['汉族占比', `${HAN_SHARE}%`],
              ['少数民族占比', `${MINORITY_SHARE}%`],
              ['人口最多的少数民族', '壮族'],
            ]
          : (step === 2 || step === 3) && extra.sceneMode === 'house'
            ? [
                ['民居', houseInfo.name],
                ['民族', houseInfo.ethnic],
                ['气候', houseInfo.climate],
              ]
            : [
                ['当前场景', '民族分布'],
                ['选中民族', selected ? selected.name : '未选'],
                ['对应民居', selectedDwelling ? DWELLING_BY_KEY.get(selectedDwelling)?.name ?? '—' : '—'],
              ]
      }
    >
      {step === 0 ? (
        <ChinaMapFrame>
          <PopChart picked={pickedName} onPick={setPickedName} />
        </ChinaMapFrame>
      ) : null}
      {step === 1 ? (
        <ChinaMapFrame>
          <ScriptCard scriptKey={extra.scriptKey} />
        </ChinaMapFrame>
      ) : null}
      {step === 2 && extra.sceneMode === 'house' ? (
        <ChinaMapFrame>
          <HousePanel houseKey={extra.houseKey} />
        </ChinaMapFrame>
      ) : null}
      {(step === 2 || step === 3) && extra.sceneMode === 'map' ? (
        <ChinaMapFrame>
          <EthnicMap proj={proj} selected={extra.selectedEthnic} onPick={pickEthnic} />
        </ChinaMapFrame>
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
        thinkExtra="民族分布的「大杂居」是就全国范围说的，「小聚居」是指少数民族相对集中的地区，如西南、西北、东北。"
      >
        <ControlSection title="场景" note="2D 与 3D 同步">
          <PresetPills
            items={[
              { key: 'map', label: '民族分布图' },
              { key: 'house', label: '民居模型' },
            ]}
            active={extra.sceneMode}
            onSelect={(key) => {
              patch({ sceneMode: key });
              rt.setView(key === 'house' ? 'house' : 'map');
            }}
          />
          <PresetPills
            items={VIEWS.map(([key, label]) => ({ key, label }))}
            active={state.view}
            onSelect={(key) => {
              rt.setView(key);
              patch({ sceneMode: key === 'house' ? 'house' : 'map' });
            }}
          />
        </ControlSection>

        {step === 0 ? (
          <ControlSection title="七普 56 个民族人口" note="点柱条看占比">
            <MiniBars
              items={ETHNIC_POP_SORTED.slice(0, 8).map((item) => ({
                label: item.name,
                value: Math.round(item.popWan),
                color: item.name === '汉族' ? RED : GREEN,
              }))}
              unit=" 万"
            />
            <p className="cn8-note">
              {picked.name}：约 {picked.popWan >= 100 ? Math.round(picked.popWan) : picked.popWan} 万人，
              占全国人口约 {((picked.popWan / totalPop) * 100).toFixed(2)}%。
            </p>
          </ControlSection>
        ) : null}

        {step === 1 ? (
          <ControlSection title="民族文字对照卡" note="藏 / 蒙 / 维 / 壮 / 朝">
            <PresetPills
              items={ETHNIC_SCRIPTS.map((item) => ({ key: item.key as string, label: `${item.ethnic} · ${item.script}` }))}
              active={extra.scriptKey}
              onSelect={(key) => patch({ scriptKey: key })}
            />
            <p className="cn8-note">
              汉语是我国通用语言，普通话是全国通用语言；各民族都有使用和发展自己语言文字的自由。
            </p>
          </ControlSection>
        ) : null}

        {step === 2 ? (
          <ControlSection title="传统民居" note="与 3D 民居模型同步">
            <PresetPills
              items={DWELLING_ORDER.map((key) => ({
                key,
                label: DWELLING_BY_KEY.get(key)?.name ?? key,
              }))}
              active={extra.houseKey}
              onSelect={(key) => {
                patch({ houseKey: key, sceneMode: 'house' });
                rt.setView('house');
              }}
            />
            <ToggleSwitch
              checked={extra.sceneMode === 'house'}
              onChange={(checked) => {
                patch({ sceneMode: checked ? 'house' : 'map' });
                rt.setView(checked ? 'house' : 'map');
              }}
              label="打开 3D 民居模型"
              hint="在 3D 剧场里可以转着看民居结构"
            />
            <p className="cn8-note">
              {houseInfo.name}：{houseInfo.feature}；{houseInfo.material}。服饰：{HOUSE_FACTS[extra.houseKey].dress}；
              节庆：{HOUSE_FACTS[extra.houseKey].festival}。
            </p>
          </ControlSection>
        ) : null}

        {step === 3 ? (
          <ControlSection title="点选民族" note="点图上的聚居点">
            <div className="cn8-tools">
              {ETHNICS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={`cn8-btn${extra.selectedEthnic === item.key ? ' on' : ''}`}
                  onClick={() => pickEthnic(item.key)}
                >
                  {item.name}
                </button>
              ))}
            </div>
            {selected ? (
              <div className="cn8-panel">
                <h5>
                  {selected.name} · {selected.note}
                </h5>
                <div className="cn8-kv">
                  <b>聚居地</b>
                  <span>
                    {selected.lon.toFixed(1)}°E，{selected.lat.toFixed(1)}°N
                  </span>
                  <b>传统民居</b>
                  <span>{selectedDwelling ? DWELLING_BY_KEY.get(selectedDwelling)?.name ?? '—' : '—'}</span>
                  <b>人口</b>
                  <span>
                    {ETHNIC_POP_SORTED.find((item) => item.name === selected.name)?.popWan ?? '—'} 万人（七普）
                  </span>
                </div>
              </div>
            ) : (
              <p className="cn8-note">选中一个民族后，这里显示它的聚居地、传统民居与人口。</p>
            )}
            <div className="cn8-grid2">
              {ETHNIC_FEATURES.map((item) => (
                <div className="cn8-panel" key={item.key}>
                  <h5>{item.name}</h5>
                  <p className="cn8-note">{item.note}</p>
                </div>
              ))}
            </div>
          </ControlSection>
        ) : null}

        <div className="n-readouts">
          <Readout label="民族总数" value={56} unit="个" tone="blue" />
          <Readout label="汉族占比" value={HAN_SHARE} unit="%" tone="red" />
          <Readout label="少数民族" value={55} unit="个" tone="green" />
        </div>
      </NotesBody>
    </>
  );

  return <ChinaLabShell rt={rt} stage={stage} notes={notes} />;
}
