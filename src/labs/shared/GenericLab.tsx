import { useCallback, useEffect, useMemo, useState } from 'react';
import type { TheaterViewOption } from '@/contracts/scene3d';
import { LabBookLayout } from '@/components/lab/LabBookLayout';
import { MapZoomLightbox } from '@/components/lab/MapZoomLightbox';
import { Theater3D } from '@/components/lab/Theater3D';
import { TeacherDrawer } from '@/components/lab/TeacherDrawer';
import {
  ControlSection,
  PresetPills,
  Readout,
  TickSlider,
  ToggleSwitch,
} from '@/components/lab/ConsolePanel';
import { InteractiveQuiz } from '@/components/lab/InteractiveQuiz';
import type { CatalogPage } from '@/data/catalog';
import { useLabEngine } from './useLabEngine';
import { GenericStage } from './GenericStage';
import { visitPage } from '@/utils/storage';
import { IconArrow } from '@/components/shell/Icons';

function compactTitle(point: string): string {
  const clean = point.replace(/[。.]$/, '');
  const first = clean.split(/[，；、]/)[0];
  return first.length > 20 ? `${first.slice(0, 20)}…` : first;
}

function viewsFor(page: CatalogPage): TheaterViewOption[] {
  if (page.cat === 'earth') {
    return [
      ['front', '正面看', '正面'],
      ['north', '北极上空', '北极'],
      ['south', '南极上空', '南极'],
      ['tilt', '斜着看', '斜看'],
    ];
  }
  if (page.cat === 'land' || page.cat === 'china') {
    return [
      ['overview', '全景', '全景'],
      ['tilt', '斜看沙盘', '斜看'],
      ['top', '正上方', '俯看'],
      ['section', '剖开看', '剖切'],
    ];
  }
  return [
    ['overview', '全景', '全景'],
    ['tilt', '斜着看', '斜看'],
    ['top', '俯看', '俯看'],
  ];
}

export function GenericLab({ page }: { page: CatalogPage }) {
  const steps = useMemo(() => {
    const source = page.points.length ? page.points.map(compactTitle) : [page.name, page.unit, page.play.slice(0, 18)];
    return source.filter(Boolean).slice(0, 6);
  }, [page]);
  const viewOptions = useMemo(() => viewsFor(page), [page]);
  const viewKeys = useMemo(() => viewOptions.map(([key]) => key), [viewOptions]);
  const [paused2d, setPaused2d] = useState(false);
  const onPause2d = useCallback((paused: boolean) => setPaused2d(paused), []);
  const engineApi = useLabEngine({ page, steps, views: viewKeys, onPause2d });
  const { state, engine } = engineApi;

  const [value, setValue] = useState(52);
  const [showLabels, setShowLabels] = useState(true);
  const [preset, setPreset] = useState<'observe' | 'compare' | 'summarize'>('observe');
  const [zoomOpen, setZoomOpen] = useState(false);
  const [thinkOpen, setThinkOpen] = useState(false);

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

  const reset = useCallback(() => {
    engineApi.engine.reset();
    setValue(52);
    setShowLabels(true);
    setPreset('observe');
    setZoomOpen(false);
  }, [engineApi.engine]);

  const notes = (
    <>
      <div className="n-head">
        <span className="n-step">
          知识点 <b>{state.step + 1}</b> / {steps.length}
        </span>
        <h2 className="n-sub">{steps[state.step]}</h2>
        <p className="n-lead">{page.sub}</p>
      </div>
      <div className="n-body">
        <ControlSection title="本步操作" note="拖动看看变化">
          <TickSlider label={preset === 'compare' ? '对比位置' : '演示参数'} value={value} unit="%" onChange={setValue} />
          <ToggleSwitch
            checked={showLabels}
            onChange={setShowLabels}
            label="显示标注"
            hint="在地图上保留名称和读数"
          />
          <PresetPills
            items={[
              { key: 'observe', label: '观察' },
              { key: 'compare', label: '比较' },
              { key: 'summarize', label: '归纳' },
            ]}
            active={preset}
            onSelect={(key) => setPreset(key as typeof preset)}
          />
        </ControlSection>
        <div className="n-readouts">
          <Readout label="当前步骤" value={state.step + 1} unit={`/${steps.length}`} tone="red" />
          <Readout label="演示参数" value={value} unit="%" tone="blue" />
          <Readout label="学习模式" value={preset === 'observe' ? '观察' : preset === 'compare' ? '比较' : '归纳'} tone="green" />
        </div>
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
              <p className="think-muted">把“看到的现象”和“背后的原因”分开说，再回到地图上找证据。</p>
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
          {steps.map((_, index) => (
            <i key={index} className={index === state.step ? 'on' : undefined} />
          ))}
        </span>
        <button
          type="button"
          disabled={state.step === steps.length - 1}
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
        steps={steps}
        step={state.step}
        onStep={engineApi.setStep}
        onOpen3d={engineApi.openTheater}
        onReset={reset}
        onTeach={() => (state.teachVisible ? engine.closeTeacher() : engineApi.showTeacher())}
        stage={
          <GenericStage
            page={page}
            step={state.step}
            stepTitle={steps[state.step]}
            value={value}
            paused={paused2d}
          />
        }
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
        steps={steps}
      />
      <MapZoomLightbox open={zoomOpen} onClose={() => setZoomOpen(false)} page={page} />
      {state.full ? (
        <Theater3D
          page={page}
          steps={steps}
          views={viewOptions}
          state={state}
          engine={engine}
          onStep={engineApi.setStep}
          onSetView={engineApi.setView}
          onReset={reset}
          onClose={() => engine.finishClose()}
          onToggleTeacher={() => (state.teachVisible ? engine.closeTeacher() : engineApi.showTeacher())}
          onTogglePlay={() => engine.togglePlay?.()}
        />
      ) : null}
    </>
  );
}

export function GenericLabLink({ page }: { page: CatalogPage }) {
  return (
    <a href={`/${page.slug}`}>
      {page.lab}
      <IconArrow />
    </a>
  );
}
