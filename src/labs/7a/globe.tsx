import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { geoDistance } from 'd3-geo';
import type { LabEngine3DBridge, TheaterViewOption } from '@/contracts/scene3d';
import { LabBookLayout } from '@/components/lab/LabBookLayout';
import { MapZoomLightbox } from '@/components/lab/MapZoomLightbox';
import { Theater3D } from '@/components/lab/Theater3D';
import { TeacherDrawer } from '@/components/lab/TeacherDrawer';
import { ControlSection, PresetPills, Readout, TickSlider, ToggleSwitch } from '@/components/lab/ConsolePanel';
import { InteractiveQuiz } from '@/components/lab/InteractiveQuiz';
import { pageBySlug } from '@/data/catalog';
import { visitPage } from '@/utils/storage';
import { useLabEngine, type LabEngineState } from '../shared/useLabEngine';
import { GlobeStage, formatLat, formatLon, type GlobeCam, type GlobeExtra, type GlobePin } from './globeStage';

const page = pageBySlug.get('globe')!;

const STEPS = ['认识地球仪', '纬线和纬度', '经线和经度', '用经纬网定位'] as const;
const VIEWS: TheaterViewOption[] = [
  ['front', '从侧面看', '侧面'],
  ['north', '从北极上空看', '北极'],
  ['south', '从南极上空看', '南极'],
  ['tilt', '斜着看', '斜看'],
];
const VIEW_KEYS = VIEWS.map(([key]) => key);

const INITIAL_EXTRA: GlobeExtra = {
  lat: 0,
  lon: 0,
  special: false,
  bands: false,
  hemi: false,
  angles: true,
  splitNS: false,
  splitEW: false,
  latAngle: false,
  lonAngle: false,
  pin: null,
  chal: 0,
  chalShow: true,
  cam: { lam: 0, k: 1, cy: 0.5, desk: 1 },
};

const STEP_DEFAULTS: Record<number, Partial<GlobeExtra>> = {
  0: {
    lat: 0,
    lon: 0,
    special: false,
    bands: false,
    hemi: false,
    angles: true,
    splitNS: false,
    splitEW: false,
    latAngle: false,
    lonAngle: false,
    pin: null,
    chalShow: false,
    cam: { lam: 0, k: 1, cy: 0.5, desk: 1 },
  },
  1: {
    lat: 40,
    lon: 0,
    special: true,
    bands: false,
    hemi: false,
    angles: false,
    splitNS: false,
    splitEW: false,
    latAngle: false,
    lonAngle: false,
    pin: null,
    chalShow: false,
    cam: { lam: 0, k: 1, cy: 0.5, desk: 1 },
  },
  2: {
    lat: 0,
    lon: 116.4,
    special: false,
    bands: false,
    hemi: true,
    angles: false,
    splitNS: false,
    splitEW: false,
    latAngle: false,
    lonAngle: false,
    pin: null,
    chalShow: false,
    cam: { lam: 116.4, k: 1, cy: 0.5, desk: 1 },
  },
  3: {
    lat: 39.9,
    lon: 116.4,
    special: false,
    bands: false,
    hemi: false,
    angles: false,
    splitNS: false,
    splitEW: false,
    latAngle: false,
    lonAngle: false,
    pin: { lat: 39.9, lon: 116.4, name: '北京' },
    chalShow: true,
    cam: { lam: 120, k: 1, cy: 0.5, desk: 1 },
  },
};

const CITIES: readonly GlobePin[] = [
  { name: '北京', lat: 39.9, lon: 116.4 },
  { name: '伦敦', lat: 51.5, lon: -0.1 },
  { name: '纽约', lat: 40.7, lon: -74 },
  { name: '悉尼', lat: -33.9, lon: 151.2 },
  { name: '开普敦', lat: -33.9, lon: 18.4 },
  { name: '里约热内卢', lat: -22.9, lon: -43.2 },
];

const CHALLENGES: readonly GlobePin[] = [
  { name: '杭州', lat: 30, lon: 120 },
  { name: '几内亚湾', lat: 0, lon: 0 },
  { name: '纽约', lat: 40, lon: -74 },
  { name: '开普敦', lat: -34, lon: 18 },
  { name: '圣彼得堡', lat: 60, lon: 30 },
  { name: '圣保罗', lat: -23.5, lon: -46.6 },
  { name: '东京', lat: 35.7, lon: 139.7 },
];

const LEGENDS: Record<number, readonly [string, string, 'line' | 'dot' | 'fill'][]> = {
  0: [
    ['地轴 23.5°', '#c98a2e', 'line'],
    ['自西向东', '#b23a38', 'line'],
    ['南北极点', '#2f261e', 'dot'],
  ],
  1: [
    ['当前纬线', '#b23a38', 'line'],
    ['回归线 / 极圈', '#c98a2e', 'line'],
    ['低中高纬带', '#2b67a3', 'fill'],
  ],
  2: [
    ['本初子午线', '#b23a38', 'line'],
    ['180° 经线', '#b23a38', 'line'],
    ['东西半球', '#e5b45a', 'fill'],
  ],
  3: [
    ['图钉', '#b23a38', 'dot'],
    ['经纬网', '#6f6150', 'line'],
    ['挑战目标', '#3d7a4f', 'dot'],
  ],
};

const round1 = (value: number): number => Math.round(value * 10) / 10;

const normalizeCam = (value: unknown): GlobeCam => {
  const cam = (value && typeof value === 'object' ? value : {}) as Partial<GlobeCam>;
  const numberOr = (field: unknown, fallback: number): number =>
    typeof field === 'number' && Number.isFinite(field) ? field : fallback;
  return {
    lam: numberOr(cam.lam, INITIAL_EXTRA.cam.lam),
    k: numberOr(cam.k, INITIAL_EXTRA.cam.k),
    cy: numberOr(cam.cy, INITIAL_EXTRA.cam.cy),
    desk: numberOr(cam.desk, INITIAL_EXTRA.cam.desk),
  };
};

function readExtra(state: LabEngineState): GlobeExtra {
  const pin = state.pin as GlobePin | null | undefined;
  return {
    lat: typeof state.lat === 'number' ? state.lat : INITIAL_EXTRA.lat,
    lon: typeof state.lon === 'number' ? state.lon : INITIAL_EXTRA.lon,
    special: typeof state.special === 'boolean' ? state.special : INITIAL_EXTRA.special,
    bands: typeof state.bands === 'boolean' ? state.bands : INITIAL_EXTRA.bands,
    hemi: typeof state.hemi === 'boolean' ? state.hemi : INITIAL_EXTRA.hemi,
    angles: typeof state.angles === 'boolean' ? state.angles : INITIAL_EXTRA.angles,
    splitNS: typeof state.splitNS === 'boolean' ? state.splitNS : INITIAL_EXTRA.splitNS,
    splitEW: typeof state.splitEW === 'boolean' ? state.splitEW : INITIAL_EXTRA.splitEW,
    latAngle: typeof state.latAngle === 'boolean' ? state.latAngle : INITIAL_EXTRA.latAngle,
    lonAngle: typeof state.lonAngle === 'boolean' ? state.lonAngle : INITIAL_EXTRA.lonAngle,
    pin: pin && typeof pin === 'object' && typeof pin.lat === 'number' && typeof pin.lon === 'number' ? pin : null,
    chal: typeof state.chal === 'number' ? state.chal : 0,
    chalShow: typeof state.chalShow === 'boolean' ? state.chalShow : true,
    cam: normalizeCam(state.cam),
  };
}

interface Answer {
  readonly lon: number;
  readonly lat: number;
  readonly km: number;
  readonly ok: boolean;
}

export default function GlobeLab() {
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
  const patchExtra = engineApi.patchExtra;
  const patchRef = useRef(patchExtra);
  patchRef.current = patchExtra;
  const patch = useCallback((partial: Partial<GlobeExtra>) => {
    patchRef.current(partial as Record<string, unknown>);
  }, []);

  const [zoomOpen, setZoomOpen] = useState(false);
  const [thinkOpen, setThinkOpen] = useState(false);
  const [answer, setAnswer] = useState<Answer | null>(null);

  const challenge = CHALLENGES[Math.max(0, Math.min(CHALLENGES.length - 1, extra.chal))];

  useEffect(() => {
    document.title = `${page.lab} · 粒子先生的地理小册`;
    visitPage(page);
    if (new URLSearchParams(window.location.search).get('theater') === '1') {
      engineApi.openTheater();
    }
    return () => {
      document.title = '粒子先生的地理小册';
    };
  }, [page]);

  useEffect(() => {
    patchRef.current((STEP_DEFAULTS[state.step] ?? {}) as Record<string, unknown>);
    setAnswer(null);
  }, [state.step]);

  useEffect(() => {
    const onPlay = () => {
      if (state.step === 0) engine.toggleSpin?.();
      else engine.togglePlay?.();
    };
    window.addEventListener('lab-play', onPlay);
    return () => window.removeEventListener('lab-play', onPlay);
  }, [engine, state.step]);

  const reset = useCallback(() => {
    engineApi.engine.reset();
    setAnswer(null);
    setZoomOpen(false);
    setThinkOpen(false);
  }, [engineApi.engine]);

  const bridge = useMemo<LabEngine3DBridge<LabEngineState>>(() => {
    const currentCam = (): GlobeCam => {
      return normalizeCam(engineApi.engine.state.cam);
    };
    return {
      ...engineApi.engine,
      get state() {
        return engineApi.engine.state;
      },
      spinStart() {
        // 3D 场景自行处理按下状态，这里保证桥接方法存在。
      },
      spinBy(deltaLonDeg) {
        const cam = currentCam();
        engineApi.engine.patchState?.({ cam: { ...cam, lam: cam.lam + deltaLonDeg } });
      },
      spinEnd() {
        // 惯性由 3D 场景内部处理。
      },
      tapAt(lonDeg, latDeg) {
        engineApi.engine.patchState?.({ pin: { lon: lonDeg, lat: latDeg }, lon: lonDeg, lat: latDeg });
      },
      turnTo(lonDeg) {
        const cam = currentCam();
        engineApi.engine.patchState?.({ cam: { ...cam, lam: lonDeg } });
      },
    };
  }, [engineApi.engine]);

  const displayState = useMemo(
    () => ({ ...state, legend: LEGENDS[state.step] ?? LEGENDS[0] }),
    [state],
  );

  const handleTap = (lon: number, lat: number) => {
    const lonValue = round1(lon);
    const latValue = round1(lat);
    if (state.step === 0) return;
    if (state.step === 1) {
      patch({ lat: latValue });
      return;
    }
    if (state.step === 2) {
      patch({ lon: lonValue });
      return;
    }
    patch({ lon: lonValue, lat: latValue, pin: { lon: lonValue, lat: latValue, name: '图钉' } });
    if (state.step === 3) {
      const km = geoDistance([lonValue, latValue], [challenge.lon, challenge.lat]) * 6371;
      setAnswer({ lon: lonValue, lat: latValue, km, ok: km <= 450 });
    }
  };

  const chooseCity = (city: GlobePin) => {
    patch({ lat: city.lat, lon: city.lon, pin: city, cam: { ...extra.cam, lam: city.lon } });
    setAnswer(null);
  };

  const goChallenge = (next: number) => {
    const index = (next + CHALLENGES.length) % CHALLENGES.length;
    patch({ chal: index, chalShow: true, cam: { ...extra.cam, lam: CHALLENGES[index].lon } });
    setAnswer(null);
  };

  const stage = (
    <GlobeStage
      extra={extra}
      step={state.step}
      view={state.view}
      spin={Boolean(state.spin)}
      paused={paused2d}
      challengeTarget={challenge}
      onRotate={(lam) => patch({ cam: { ...extra.cam, lam } })}
      onZoom={(k) => patch({ cam: { ...extra.cam, k } })}
      onTap={handleTap}
    />
  );

  const renderStepControls = (includeViews: boolean) => (
    <>
      {state.step === 0 ? (
        <ControlSection title="本步操作" note="认识地球仪">
          <ToggleSwitch
            checked={extra.angles}
            onChange={(checked) => patch({ angles: checked })}
            label="标出倾斜角度"
            hint="地轴与水平面约 66.5°，与竖直方向约 23.5°"
          />
          <ToggleSwitch
            checked={Boolean(state.spin)}
            onChange={() => engine.toggleSpin?.()}
            label="转一转"
            hint="地球自西向东自转，从北极上空看是逆时针"
          />
          {includeViews ? (
            <PresetPills
              items={VIEWS.map(([key, label]) => ({ key, label }))}
              active={state.view}
              onSelect={engine.setView}
            />
          ) : null}
        </ControlSection>
      ) : null}

      {state.step === 1 ? (
        <ControlSection title="本步操作" note="拖动纬度标尺或点击地球仪">
          <TickSlider
            label="纬度"
            value={Math.round(extra.lat)}
            min={-90}
            max={90}
            step={1}
            unit="°"
            onChange={(value) => patch({ lat: value, pin: null })}
          />
          <ToggleSwitch
            checked={extra.special}
            onChange={(checked) => patch({ special: checked })}
            label="重要纬线"
            hint="南北回归线 ±23.44°，南北极圈 ±66.56°"
          />
          <ToggleSwitch
            checked={extra.bands}
            onChange={(checked) => patch({ bands: checked })}
            label="低中高纬度带"
            hint="0°–30° 低纬，30°–60° 中纬，60°–90° 高纬"
          />
          <ToggleSwitch
            checked={extra.splitNS}
            onChange={(checked) => patch({ splitNS: checked })}
            label="沿赤道切开南北半球"
            hint="观察赤道作为南北半球分界线"
          />
          <ToggleSwitch
            checked={extra.latAngle}
            onChange={(checked) => patch({ latAngle: checked })}
            label="切开看纬度角"
            hint="从地心量到纬线圈的夹角就是纬度"
          />
        </ControlSection>
      ) : null}

      {state.step === 2 ? (
        <ControlSection title="本步操作" note="拖动经度标尺或点击地球仪">
          <TickSlider
            label="经度"
            value={Math.round(extra.lon)}
            min={-180}
            max={180}
            step={1}
            unit="°"
            onChange={(value) => patch({ lon: value, pin: null })}
          />
          <ToggleSwitch
            checked={extra.hemi}
            onChange={(checked) => patch({ hemi: checked })}
            label="东西半球划分"
            hint="20°W 与 160°E 组成的经线圈是分界"
          />
          <ToggleSwitch
            checked={extra.splitEW}
            onChange={(checked) => patch({ splitEW: checked })}
            label="沿 20°W–160°E 切开东西半球"
            hint="切开后观察两个半球的经度范围"
          />
          <ToggleSwitch
            checked={extra.lonAngle}
            onChange={(checked) => patch({ lonAngle: checked })}
            label="切开看经度角"
            hint="从本初子午线量到所在经线的夹角就是经度"
          />
        </ControlSection>
      ) : null}

      {state.step === 3 ? (
        <>
          <ControlSection title="6 城快捷定位" note="点一下，图钉飞过去">
            <div className="ge-cities">
              {CITIES.map((city) => (
                <button
                  key={city.name}
                  type="button"
                  className={`ge-city${extra.pin?.name === city.name ? ' on' : ''}`}
                  onClick={() => chooseCity(city)}
                >
                  <b>{city.name}</b>
                  <small>
                    {formatLat(city.lat)} · {formatLon(city.lon)}
                  </small>
                </button>
              ))}
            </div>
          </ControlSection>
          <ControlSection title="7 题定位挑战" note={`第 ${extra.chal + 1} / ${CHALLENGES.length} 题`}>
            <div className="ge-challenge">
              <div className="ge-challenge-head">
                <span>在地球仪上点出</span>
                <b>{challenge.name}</b>
              </div>
              <p className="ge-challenge-q">
                <em>
                  {formatLat(challenge.lat)}，{formatLon(challenge.lon)}
                </em>
                <br />
                点击球面上你认为正确的位置，系统会给出距离反馈。
              </p>
              <div className="ge-challenge-actions">
                <button type="button" onClick={() => goChallenge(extra.chal - 1)}>
                  上一题
                </button>
                <button type="button" onClick={() => goChallenge(extra.chal + 1)}>
                  下一题
                </button>
                <button
                  type="button"
                  className={extra.chalShow ? 'on' : undefined}
                  onClick={() => patch({ chalShow: !extra.chalShow })}
                >
                  {extra.chalShow ? '隐藏目标' : '显示目标'}
                </button>
              </div>
              {answer ? (
                <div className={`ge-feedback ${answer.ok ? 'ok' : 'no'}`}>
                  <b>{answer.ok ? '定位正确。' : '还差一点。'}</b>
                  <br />
                  你点的位置：{formatLat(answer.lat)}，{formatLon(answer.lon)}；距目标约{' '}
                  {answer.km < 100 ? Math.round(answer.km) : Math.round(answer.km / 10) * 10} km。
                  {answer.ok ? ' 图钉已经落在地球仪上。' : ' 再对照经纬网试一次。'}
                </div>
              ) : null}
            </div>
          </ControlSection>
        </>
      ) : null}

      <div className="n-readouts">
        <Readout label="当前纬度" value={formatLat(extra.lat)} tone="red" />
        <Readout label="当前经度" value={formatLon(extra.lon)} tone="blue" />
        <Readout label="图钉" value={extra.pin?.name ?? '未落钉'} tone="green" />
      </div>
    </>
  );

  const notes = (
    <>
      <div className="n-head">
        <span className="n-step">
          知识点 <b>{state.step + 1}</b> / {STEPS.length}
        </span>
        <h2 className="n-sub">{STEPS[state.step]}</h2>
        <p className="n-lead">
          {
            [
              '地球仪上的地轴是假想的，它斜着穿过地心，和水平面大约成 66.5°。',
              '纬线是与赤道平行的圆圈，越靠近两极越短；纬度从赤道向两极各分 90°。',
              '经线连接南北两极，所有经线长度相等；经度从本初子午线向东、向西各分 180°。',
              '经度和纬度合在一起，就能给地球上的任何地点写出唯一“地址”。',
            ][state.step]
          }
        </p>
      </div>
      <div className="n-body">
        {renderStepControls(true)}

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
                比较“纬线长度”和“经线长度”时，先看方向，再看是否等长；经线都相等，纬线从赤道向两极变短。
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
        <button
          type="button"
          disabled={state.step === STEPS.length - 1}
          onClick={() => engineApi.setStep(state.step + 1)}
        >
          下一步 →
        </button>
      </div>
    </>
  );

  return (
    <>
      <LabBookLayout
        page={page}
        steps={STEPS}
        step={state.step}
        onStep={engineApi.setStep}
        onOpen3d={engineApi.openTheater}
        onReset={reset}
        onTeach={() => (state.teachVisible ? engine.closeTeacher() : engineApi.showTeacher())}
        stage={stage}
        notes={notes}
        stageFooter={
          <button type="button" className="zoom-btn" onClick={() => setZoomOpen(true)} title="放大看图">
            放大
          </button>
        }
      />
      <TeacherDrawer
        open={state.teachVisible}
        onClose={() => engine.closeTeacher()}
        page={page}
        steps={STEPS}
      />
      <MapZoomLightbox
        open={zoomOpen}
        onClose={() => setZoomOpen(false)}
        page={page}
        title={`${page.lab} · 实时矢量放大`}
        content={stage}
      />
      {state.full ? (
        <Theater3D
          page={page}
          steps={STEPS}
          views={VIEWS}
          state={displayState}
          engine={bridge}
          onStep={engineApi.setStep}
          onSetView={engineApi.setView}
          onReset={reset}
          onClose={() => engine.finishClose()}
          onToggleTeacher={() => (state.teachVisible ? engine.closeTeacher() : engineApi.showTeacher())}
          onTogglePlay={() => engine.toggleSpin?.()}
          playActive={Boolean(state.spin)}
          playLabels={['转一转', '停一停']}
          consoleExtra={renderStepControls(false)}
        />
      ) : null}
    </>
  );
}
