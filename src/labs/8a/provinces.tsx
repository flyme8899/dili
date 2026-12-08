/**
 * `/provinces` 行政区划 · 三十四个省级行政区（八年级上册 8a-02）。
 *
 * 2D 舞台：
 * - 步骤 0「省—县—乡三级」：三级行政区划缩放定位演示（34 → 约 2800 → 约 3.9 万）；
 * - 步骤 1「34 个省级行政区」：按省 / 自治区 / 直辖市 / 特别行政区四色分类筛选；
 * - 步骤 2「简称印章与行政中心」：翻牌盖简称印章 + 行政中心默写考一考；
 * - 步骤 3「拼图归位」：34 块示意拼图逐块放入 / 取出，可按沿海 / 长江 / 黄河筛选。
 *
 * 3D 联动字段：view（top / tilt / detail）、filterGroup、selectedProv、placedProvs、stampMode、quizActive。
 */
import { useCallback, useMemo, useState } from 'react';
import type { LegendItem, TheaterViewOption } from '@/contracts/scene3d';
import { ControlSection, PresetPills, Readout, TickSlider, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { pageBySlug } from '@/data/catalog';
import {
  ADMIN_LEVELS,
  CHINA_ISLANDS,
  CHINA_MAIN,
  FILTER_LABEL,
  GROUP_COUNTS,
  GROUP_LABEL,
  PROVINCES,
  PROVINCE_BY_ID,
  matchesFilter,
  type FilterGroup,
  type LonLat,
  type ProvinceDef,
  type ProvGroup,
} from '@/data/geo/chinaBase';
import type { LabEngineState } from '../shared/useLabEngine';
import {
  GOLD,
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

const page = pageBySlug.get('provinces')!;

const STEPS = ['省—县—乡三级', '34 个省级行政区', '简称印章与行政中心', '拼图归位'] as const;

const VIEWS: TheaterViewOption[] = [
  ['tilt', '斜看拼图', '斜看'],
  ['top', '正上方', '俯看'],
  ['detail', '看选中的一块', '特写'],
];

interface ProvincesExtra {
  filterGroup: FilterGroup;
  selectedProv: string;
  placedProvs: string[];
  stampMode: boolean;
  quizActive: boolean;
  adminLevel: number;
}

const INITIAL_EXTRA: ProvincesExtra = {
  filterGroup: 'all',
  selectedProv: '',
  placedProvs: [],
  stampMode: true,
  quizActive: false,
  adminLevel: 0,
};

const STEP_DEFAULTS: Record<number, Partial<ProvincesExtra> & { view?: string }> = {
  0: { adminLevel: 0, view: 'top' },
  1: { filterGroup: 'all', view: 'tilt' },
  2: { filterGroup: 'all', stampMode: true, quizActive: false, view: 'detail' },
  3: { filterGroup: 'all', view: 'top' },
};

const LEGENDS: Record<number, ReadonlyArray<LegendItem>> = {
  0: [
    ['省级 34', '#d9b57a', 'fill'],
    ['县级 约 2800', '#7fad7a', 'fill'],
    ['乡级 约 3.9 万', '#6a92c4', 'fill'],
  ],
  1: [
    ['省（23）', '#d9b57a', 'fill'],
    ['自治区（5）', '#7fad7a', 'fill'],
    ['直辖市（4）', '#c97a6a', 'fill'],
    ['特别行政区（2）', '#6a92c4', 'fill'],
  ],
  2: [
    ['简称印章', '#b23a38', 'dot'],
    ['行政中心', '#2b67a3', 'dot'],
    ['已放入拼图', '#3d7a4f', 'fill'],
  ],
  3: [
    ['已放入', '#3d7a4f', 'fill'],
    ['未放入', '#d9b57a', 'fill'],
    ['选中', '#b23a38', 'line'],
  ],
};

const LEADS = [
  '我国的行政区域基本上分为省级、县级、乡级三级：省级 34 个，县级约 2800 个，乡级约 3.9 万个。',
  '34 个省级行政区 = 23 个省 + 5 个自治区 + 4 个直辖市 + 2 个特别行政区。',
  '每个省级行政区都有自己的简称和行政中心。翻牌看印章，再考一考自己。',
  '把 34 块拼图逐块放回中国版图，沿海、长江、黄河流经的省区可以单独筛选。',
];

const FILTERS: readonly { key: FilterGroup; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'province', label: '省 23' },
  { key: 'autonomous', label: '自治区 5' },
  { key: 'municipality', label: '直辖市 4' },
  { key: 'sar', label: '特区 2' },
  { key: 'coastal', label: '沿海' },
  { key: 'yangtze', label: '长江' },
  { key: 'yellow', label: '黄河' },
];

const GROUP_ORDER: readonly ProvGroup[] = ['province', 'autonomous', 'municipality', 'sar'];

function readExtra(state: LabEngineState): ProvincesExtra {
  const rawFilter = typeof state.filterGroup === 'string' ? state.filterGroup : 'all';
  const filterGroup = (FILTERS.find((f) => f.key === rawFilter)?.key ?? 'all') as FilterGroup;
  const selectedProv =
    typeof state.selectedProv === 'string' && PROVINCE_BY_ID.has(state.selectedProv) ? state.selectedProv : '';
  const placedRaw = state.placedProvs;
  const placedProvs = Array.isArray(placedRaw)
    ? placedRaw.filter((id): id is string => typeof id === 'string' && PROVINCE_BY_ID.has(id))
    : [];
  const stampMode = typeof state.stampMode === 'boolean' ? state.stampMode : true;
  const quizActive = typeof state.quizActive === 'boolean' ? state.quizActive : false;
  const adminLevel =
    typeof state.adminLevel === 'number' && Number.isFinite(state.adminLevel)
      ? Math.max(0, Math.min(2, Math.round(state.adminLevel)))
      : 0;
  return { filterGroup, selectedProv, placedProvs, stampMode, quizActive, adminLevel };
}

/** 按位置估算的邻近省级行政区（示意，用于「邻省查询」） */
function nearProvinces(def: ProvinceDef, limit = 6): ProvinceDef[] {
  return PROVINCES.filter((p) => p.id !== def.id)
    .map((p) => ({ p, d: Math.hypot(p.lon - def.lon, p.lat - def.lat) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, limit)
    .map((item) => item.p);
}

interface Quiz {
  readonly target: ProvinceDef;
  readonly askAbbr: boolean;
  readonly options: readonly ProvinceDef[];
}

function quizFor(index: number): Quiz {
  const n = PROVINCES.length;
  const target = PROVINCES[((index % n) + n) % n];
  const picks = new Set<number>([((index % n) + n) % n]);
  let salt = 1;
  while (picks.size < 4) {
    picks.add((((index * 7 + salt * 11) % n) + n) % n);
    salt += 1;
  }
  const options = [...picks]
    .map((i) => PROVINCES[i])
    .sort((a, b) => a.id.localeCompare(b.id));
  return { target, askAbbr: index % 2 === 0, options };
}

// ───────────────────────── 三级行政区划（步骤 0） ─────────────────────────
function AdminLevels({
  proj,
  level,
  selected,
  onLevel,
}: {
  proj: StageProj;
  level: number;
  selected: ProvinceDef | null;
  onLevel: (level: number) => void;
}) {
  const mainland = useMemo(() => pointsToPath(proj, CHINA_MAIN, true), [proj]);
  const tiles = useMemo(
    () =>
      PROVINCES.map((def) => ({
        def,
        d: pointsToPath(proj, def.ring, true),
        at: proj.project(def.lon, def.lat),
      })),
    [proj],
  );

  const levelScale = [1, 2.1, 3.6][level] ?? 1;
  const focus = selected ?? PROVINCES[0];
  const focusAt = proj.project(focus.lon, focus.lat) ?? [STAGE_W / 2, STAGE_H / 2];
  const counties = 14;
  const towns = 12;

  return (
    <svg
      className="cn8-svg"
      viewBox={`0 0 ${STAGE_W} ${STAGE_H}`}
      role="img"
      aria-label="省县乡三级行政区划"
      overflow="hidden"
    >
      <defs>
        <clipPath id="prov-admin-clip">
          <rect x="0" y="0" width={STAGE_W} height={STAGE_H} />
        </clipPath>
      </defs>
      <g clipPath="url(#prov-admin-clip)">
      <rect x="0" y="0" width={STAGE_W} height={STAGE_H} fill={SEA} opacity="0.45" />
      <Graticule proj={proj} />
      <g
        transform={`translate(${STAGE_W / 2} ${STAGE_H / 2}) scale(${levelScale}) translate(${-focusAt[0]} ${-focusAt[1]})`}
        style={{ transition: 'transform 420ms cubic-bezier(.22,.8,.2,1)' }}
      >
        <path d={mainland} fill={LAND} stroke="#6b5a44" strokeWidth={1.3 / levelScale} strokeLinejoin="round" />
        {CHINA_ISLANDS.map((ring, index) => (
          <path key={index} d={pointsToPath(proj, ring, true)} fill={LAND} stroke="#6b5a44" strokeWidth={0.9 / levelScale} />
        ))}
        {tiles.map(({ def, d, at }) => (
          <path
            key={def.id}
            d={d}
            fill={def.color}
            stroke={def.id === focus.id ? RED : '#5a4630'}
            strokeWidth={(def.id === focus.id ? 1.6 : 0.7) / levelScale}
            opacity={level === 0 ? 0.95 : def.id === focus.id ? 1 : 0.45}
          />
        ))}
        {level === 0
          ? tiles.map(({ def, at }) =>
              at ? (
                <text key={def.id} x={at[0]} y={at[1] + 3} fontSize="7.5" fill={INK} textAnchor="middle" className="cn8-label">
                  {def.abbr}
                </text>
              ) : null,
            )
          : null}
        {level >= 1
          ? Array.from({ length: counties }, (_, i) => {
              const angle = (i / counties) * Math.PI * 2;
              const radius = 0.9 + (i % 3) * 0.55;
              const at = proj.project(focus.lon + Math.cos(angle) * radius, focus.lat + Math.sin(angle) * radius * 0.8);
              if (!at) return null;
              return (
                <g key={`c-${i}`}>
                  <circle cx={at[0]} cy={at[1]} r={2.4 / levelScale} fill="#7fad7a" stroke={INK} strokeWidth={0.5 / levelScale} />
                  {level === 1 ? (
                    <text x={at[0] + 4 / levelScale} y={at[1] + 3 / levelScale} fontSize={8 / levelScale} fill={INK} className="cn8-label">
                      县 {i + 1}
                    </text>
                  ) : null}
                </g>
              );
            })
          : null}
        {level === 2
          ? Array.from({ length: towns }, (_, i) => {
              const angle = (i / towns) * Math.PI * 2 + 0.3;
              const radius = 0.28 + (i % 2) * 0.22;
              const at = proj.project(focus.lon + Math.cos(angle) * radius, focus.lat + Math.sin(angle) * radius * 0.8);
              if (!at) return null;
              return (
                <circle key={`t-${i}`} cx={at[0]} cy={at[1]} r={1.5 / levelScale} fill="#6a92c4" stroke={INK} strokeWidth={0.4 / levelScale} />
              );
            })
          : null}
      </g>

      <g transform="translate(18 82)">
        {ADMIN_LEVELS.map((item, index) => (
          <g
            key={item.key}
            style={{ cursor: 'pointer' }}
            onPointerUp={() => onLevel(index)}
            transform={`translate(0 ${index * 30})`}
          >
            <rect
              x="0"
              y="0"
              width="214"
              height="24"
              rx="12"
              fill={level === index ? INK : '#fffdf6'}
              stroke={INK}
              strokeWidth="0.8"
              opacity={level === index ? 0.92 : 0.86}
            />
            <text x="12" y="16" fontSize="11.5" fill={level === index ? '#fffdf6' : INK} className="cn8-label cn8-plain">
              {item.name} · {item.count}
            </text>
          </g>
        ))}
      </g>

      <text x={STAGE_W - 18} y={STAGE_H - 20} fontSize="11" fill={SOFT} textAnchor="end" className="cn8-label cn8-plain">
        {level === 0
          ? '省级：34 个省级行政区'
          : level === 1
            ? `县级：${focus.name}下辖若干县、县级市、市辖区（示意）`
            : `乡级：县下辖乡、民族乡、镇、街道（示意）`}
      </text>
      </g>
    </svg>
  );
}

// ───────────────────────── 拼图地图（步骤 3） ─────────────────────────
function PuzzleMap({
  proj,
  placed,
  selected,
  filter,
  onPick,
}: {
  proj: StageProj;
  placed: ReadonlySet<string>;
  selected: string;
  filter: FilterGroup;
  onPick: (id: string) => void;
}) {
  const mainland = useMemo(() => pointsToPath(proj, CHINA_MAIN, true), [proj]);
  const tiles = useMemo(
    () =>
      PROVINCES.map((def) => ({
        def,
        d: pointsToPath(proj, def.ring, true),
        at: proj.project(def.lon, def.lat),
      })),
    [proj],
  );

  return (
    <svg
      className="cn8-svg"
      viewBox={`0 0 ${STAGE_W} ${STAGE_H}`}
      role="img"
      aria-label="34 块省级行政区拼图"
      overflow="hidden"
    >
      <defs>
        <clipPath id="prov-puzzle-clip">
          <rect x="0" y="0" width={STAGE_W} height={STAGE_H} />
        </clipPath>
      </defs>
      <g clipPath="url(#prov-puzzle-clip)">
      <rect x="0" y="0" width={STAGE_W} height={STAGE_H} fill={SEA} opacity="0.4" />
      <Graticule proj={proj} />
      <path d={mainland} fill="#efe6d2" stroke="#6b5a44" strokeWidth="1.3" strokeLinejoin="round" />
      {CHINA_ISLANDS.map((ring, index) => (
        <path key={index} d={pointsToPath(proj, ring, true)} fill="#efe6d2" stroke="#6b5a44" strokeWidth="0.9" />
      ))}
      {tiles.map(({ def, d, at }) => {
        const matched = matchesFilter(def, filter);
        const isPlaced = placed.has(def.id);
        const isSelected = def.id === selected;
        return (
          <g
            key={def.id}
            style={{ cursor: 'pointer' }}
            opacity={matched ? 1 : 0.28}
            onPointerUp={() => onPick(def.id)}
          >
            <path
              d={d}
              fill={isPlaced ? '#3d7a4f' : def.color}
              stroke={isSelected ? RED : '#4a3a28'}
              strokeWidth={isSelected ? 2 : 0.8}
              transform={isSelected ? 'translate(0 -4)' : undefined}
            />
            {at ? (
              <text x={at[0]} y={at[1] + 3} fontSize="7.5" fill={isPlaced ? '#fffdf6' : INK} textAnchor="middle" className="cn8-label">
                {def.abbr}
              </text>
            ) : null}
          </g>
        );
      })}
      <text x={STAGE_W - 18} y={STAGE_H - 20} fontSize="12.5" fill={INK} textAnchor="end" className="cn8-label cn8-plain">
        点一块选中 · 再点一次放入 / 取出拼图
      </text>
      </g>
    </svg>
  );
}

// ───────────────────────── 页面 ─────────────────────────
export default function ProvincesLab() {
  const rt = useChinaLesson({
    page,
    steps: STEPS,
    views: VIEWS,
    initialExtra: INITIAL_EXTRA as unknown as Record<string, unknown>,
    legend: (step) => LEGENDS[step] ?? LEGENDS[0],
    stepDefaults: (step) => (STEP_DEFAULTS[step] ?? {}) as Record<string, unknown>,
  });
  const { state, patch } = rt;
  const extra = useMemo(() => readExtra(state), [state]);
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizPick, setQuizPick] = useState<string | null>(null);
  const [score, setScore] = useState(0);

  const proj = useMemo(() => createChinaProjection(), []);
  const step = state.step;
  const placed = useMemo(() => new Set(extra.placedProvs), [extra.placedProvs]);
  const selected = extra.selectedProv ? PROVINCE_BY_ID.get(extra.selectedProv) ?? null : null;
  const quiz = useMemo(() => quizFor(quizIndex), [quizIndex]);

  const visible = useMemo(
    () =>
      step === 2
        ? PROVINCES
        : PROVINCES.filter((def) => matchesFilter(def, extra.filterGroup)),
    [extra.filterGroup, step],
  );

  const pickProv = useCallback(
    (id: string) => {
      if (step === 3) {
        if (extra.selectedProv === id) {
          const next = new Set(extra.placedProvs);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          patch({ placedProvs: [...next], selectedProv: id });
          return;
        }
        patch({ selectedProv: id });
        return;
      }
      patch({ selectedProv: extra.selectedProv === id ? '' : id });
    },
    [extra.placedProvs, extra.selectedProv, patch, step],
  );

  const answerQuiz = (id: string) => {
    if (quizPick !== null) return;
    setQuizPick(id);
    if (id === quiz.target.id) setScore((value) => value + 1);
  };

  const nextQuiz = () => {
    setQuizPick(null);
    setQuizIndex((value) => value + 1);
  };

  const stage = (
    <ChinaStage
      paused={rt.paused2d}
      legend={LEGENDS[step] ?? LEGENDS[0]}
      hud={[
        ['省级行政区', `${GROUP_COUNTS.total} 个`],
        ['已放入拼图', `${extra.placedProvs.length} / 34`],
        ['当前筛选', FILTER_LABEL[extra.filterGroup]],
        ['选中', selected ? `${selected.name}（${selected.abbr}）` : '未选'],
      ]}
    >
      {step === 0 ? (
        <ChinaMapFrame>
          <AdminLevels
            proj={proj}
            level={extra.adminLevel}
            selected={selected}
            onLevel={(level) => patch({ adminLevel: level })}
          />
        </ChinaMapFrame>
      ) : null}

      {step === 1 || step === 2 ? (
        <div className="cn8-panel cn8-scroll" style={{ marginTop: 62 }}>
          <div className="cn8-cards">
            {visible.map((def) => {
              const isSelected = def.id === extra.selectedProv;
              const isPlaced = placed.has(def.id);
              const showBack = step === 2 && isSelected;
              return (
                <button
                  key={def.id}
                  type="button"
                  className={`cn8-card${isSelected ? ' on' : ''}${isPlaced ? ' placed' : ''}`}
                  onClick={() => pickProv(def.id)}
                >
                  <span className="cn8-card-in">
                    {step === 2 && extra.stampMode ? <span className="cn8-stamp">{def.abbr}</span> : null}
                    <b>{def.name}</b>
                    <small>{showBack ? `行政中心 · ${def.capital}` : `简称 ${def.abbr}`}</small>
                    <small>
                      {showBack
                        ? `${GROUP_LABEL[def.group]} · 约 ${def.area} 万 km²`
                        : `${GROUP_LABEL[def.group]}${def.coastal ? ' · 沿海' : ''}`}
                    </small>
                    <span className="cn8-cat" style={{ background: def.color }}>
                      {GROUP_LABEL[def.group]}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {step === 3 ? (
        <ChinaMapFrame>
          <PuzzleMap
            proj={proj}
            placed={placed}
            selected={extra.selectedProv}
            filter={extra.filterGroup}
            onPick={pickProv}
          />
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
        thinkExtra="记简称时可以按「省名 + 简称」成对记：四川—川或蜀、贵州—贵或黔、云南—云或滇、陕西—陕或秦、甘肃—甘或陇。"
      >
        {step === 0 ? (
          <ControlSection title="三级行政区划" note="拖动滑块或点左上的层级">
            <TickSlider
              label="缩放层级"
              value={extra.adminLevel}
              min={0}
              max={2}
              step={1}
              onChange={(value) => patch({ adminLevel: value })}
            />
            <div className="cn8-grid2">
              {ADMIN_LEVELS.map((item) => (
                <div className="cn8-panel" key={item.key}>
                  <h5>
                    {item.name} · {item.count}
                  </h5>
                  <p className="cn8-note">{item.note}</p>
                </div>
              ))}
            </div>
            <p className="cn8-note">先点一块省级行政区，再放大看它下辖的县级、乡级（图中县乡点位为示意）。</p>
          </ControlSection>
        ) : null}

        {step === 1 ? (
          <ControlSection title="分类筛选" note="与 3D 拼图同步">
            <PresetPills
              items={FILTERS.map((item) => ({ key: item.key as string, label: item.label }))}
              active={extra.filterGroup}
              onSelect={(key) => patch({ filterGroup: key })}
            />
            <MiniBars
              items={GROUP_ORDER.map((group) => ({
                label: GROUP_LABEL[group],
                value: GROUP_COUNTS[group],
                color: PROVINCES.find((p) => p.group === group)?.color ?? '#2b67a3',
              }))}
              max={23}
              unit=" 个"
            />
            <p className="cn8-note">
              当前筛选「{FILTER_LABEL[extra.filterGroup]}」共 {visible.length} 个；沿海省级行政区 {PROVINCES.filter((p) => p.coastal).length} 个，
              长江干流相关 {PROVINCES.filter((p) => p.yangtze).length} 个，黄河干流相关 {PROVINCES.filter((p) => p.yellow).length} 个。
            </p>
          </ControlSection>
        ) : null}

        {step === 2 ? (
          <>
            <ControlSection title="翻牌盖印章" note="点一块牌子翻到背面">
              <ToggleSwitch
                checked={extra.stampMode}
                onChange={(checked) => patch({ stampMode: checked })}
                label="盖简称印章"
                hint="打开后卡片右上角出现红色简称印章，3D 剧场同步翻转"
              />
              <ToggleSwitch
                checked={extra.quizActive}
                onChange={(checked) => {
                  patch({ quizActive: checked });
                  setQuizPick(null);
                }}
                label="考一考"
                hint="随机出题：看省名选简称，或看简称选行政中心"
              />
            </ControlSection>
            {extra.quizActive ? (
              <div className="cn8-panel">
                <h5>
                  第 {quizIndex + 1} 题 · 已答对 {score} 题
                </h5>
                <div className="cn8-quiz">
                  <p className="cn8-quiz-q">
                    {quiz.askAbbr
                      ? `「${quiz.target.name}」的简称是？`
                      : `简称「${quiz.target.abbr}」的省级行政区，行政中心是？`}
                  </p>
                  <div className="cn8-quiz-opts">
                    {quiz.options.map((option) => {
                      const picked = quizPick === option.id;
                      const correct = option.id === quiz.target.id;
                      const cls = quizPick === null ? '' : correct ? ' ok' : picked ? ' no' : '';
                      return (
                        <button key={option.id} type="button" className={`cn8-btn${cls}`} onClick={() => answerQuiz(option.id)}>
                          {quiz.askAbbr ? option.abbr : option.capital}
                        </button>
                      );
                    })}
                  </div>
                  {quizPick ? (
                    <p className="cn8-quiz-fb">
                      {quizPick === quiz.target.id
                        ? `答对了：${quiz.target.name}，简称${quiz.target.abbr}，行政中心${quiz.target.capital}。`
                        : `正确答案：${quiz.target.name}，简称${quiz.target.abbr}，行政中心${quiz.target.capital}。`}
                    </p>
                  ) : null}
                  <div className="cn8-tools">
                    <button type="button" className="cn8-btn" onClick={nextQuiz}>
                      下一题 →
                    </button>
                    <button
                      type="button"
                      className="cn8-btn"
                      onClick={() => {
                        setQuizIndex(0);
                        setQuizPick(null);
                        setScore(0);
                      }}
                    >
                      重新开始
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </>
        ) : null}

        {step === 3 ? (
          <ControlSection title="拼图归位" note="点一块选中，再点一次放入 / 取出">
            <PresetPills
              items={FILTERS.map((item) => ({ key: item.key as string, label: item.label }))}
              active={extra.filterGroup}
              onSelect={(key) => patch({ filterGroup: key })}
            />
            <div className="cn8-tools">
              <button
                type="button"
                className="cn8-btn"
                onClick={() => patch({ placedProvs: PROVINCES.map((p) => p.id) })}
              >
                全部归位
              </button>
              <button type="button" className="cn8-btn" onClick={() => patch({ placedProvs: [] })}>
                全部取出
              </button>
              <button type="button" className="cn8-btn" onClick={() => patch({ selectedProv: '' })}>
                取消选中
              </button>
            </div>
            {selected ? (
              <div className="cn8-panel">
                <h5>
                  {selected.name}（{selected.abbr}）· 行政中心 {selected.capital}
                </h5>
                <div className="cn8-kv">
                  <b>类型</b>
                  <span>{GROUP_LABEL[selected.group]}</span>
                  <b>面积</b>
                  <span>约 {selected.area} 万 km²</span>
                  <b>沿海</b>
                  <span>{selected.coastal ? '是' : '否'}</span>
                  <b>长江 / 黄河</b>
                  <span>
                    {selected.yangtze ? '长江干流流经' : '—'} / {selected.yellow ? '黄河干流流经' : '—'}
                  </span>
                  <b>位置邻近</b>
                  <span>{nearProvinces(selected).map((p) => p.name).join('、')}（按位置估算，示意）</span>
                </div>
              </div>
            ) : (
              <p className="cn8-note">选中一块拼图后，这里会显示它的简称、行政中心、面积与邻近省区。</p>
            )}
          </ControlSection>
        ) : null}

        <div className="n-readouts">
          <Readout label="已放入" value={extra.placedProvs.length} unit="/34" tone="green" />
          <Readout label="筛选结果" value={visible.length} unit="个" tone="blue" />
          <Readout label="选中" value={selected ? selected.abbr : '—'} tone="red" />
        </div>

        <div className="cn8-panel">
          <h5>34 个省级行政区一览</h5>
          <table className="cn8-table">
            <thead>
              <tr>
                <th>名称</th>
                <th>简称</th>
                <th>行政中心</th>
                <th>类型</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((def) => (
                <tr key={def.id} onClick={() => pickProv(def.id)} style={{ cursor: 'pointer' }}>
                  <td>{def.name}</td>
                  <td>{def.abbr}</td>
                  <td>{def.capital}</td>
                  <td>{GROUP_LABEL[def.group]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </NotesBody>
    </>
  );

  return <ChinaLabShell rt={rt} stage={stage} notes={notes} />;
}
