import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type {
  Scene3DHandle,
  Scene3DLabSlug,
  TheaterPhase,
  TheaterViewOption,
} from '@/contracts/scene3d';
import { hasScene, loadScene } from '@/scenes3d/registry';
import type { LabEngineState } from '@/labs/shared/useLabEngine';
import type { CatalogPage } from '@/data/catalog';
import { installTouchGuard } from '@/utils/touchGuard';
import { IconClose, IconCube, IconPanel, IconRefresh, IconTeacher } from '@/components/shell/Icons';
import { useTheme } from '@/components/shell/ThemeProvider';
import { ConsolePanel, ControlSection, PresetPills, Readout, ToggleSwitch } from './ConsolePanel';
import { TeacherDrawer } from './TeacherDrawer';

const SPIN_SLUGS = new Set<string>([
  'globe',
  'rotation',
  'world',
  'drift',
  'plates',
  'weather',
  'altitude',
  'rain',
  'zones',
  'people',
  'language',
  'tshirt',
  'asia',
  'usfarm',
  'rainforest',
  'antarctica',
  'territory',
]);

const PLAY_UNSUPPORTED_SLUGS = new Set<string>([
  'globe',
  'rotation',
  'contour',
  'australia',
  'usfarm',
  'rainforest',
  'antarctica',
  'provinces',
  'huline',
  'ethnic',
  'steps',
]);

const POP_META: Record<string, { label: string; hint: string }> = {
  contour: { label: '长成小岛 / 压成地图', hint: '在立体小岛与平面等高线图之间切换' },
  world: { label: '立体浮雕 / 平铺地图', hint: '增强大洲大洋的立体起伏与抬升效果' },
  drift: { label: '抬升陆块 / 贴合球面', hint: '切换陆块浮雕厚度' },
  plates: { label: '拉开剖面 / 恢复默认', hint: '放大板块构造剖面张开幅度' },
  zones: { label: '压平地形 / 立体展示', hint: '在立体气候地形与平铺视图间切换' },
  people: { label: '立体柱状 / 平面色块', hint: '切换世界人口柱状立体高度' },
  language: { label: '压平底座 / 立体展示', hint: '切换文化建筑底座高度' },
  settlement: { label: '压平聚落 / 立体房屋', hint: '切换聚落房屋立体起伏' },
};

interface Theater3DProps {
  page: CatalogPage;
  steps: readonly string[];
  views: readonly TheaterViewOption[];
  state: LabEngineState;
  engine: import('@/contracts/scene3d').LabEngine3DBridge<LabEngineState>;
  onStep: (index: number) => void;
  onSetView: (key: string) => void;
  onReset: () => void;
  onClose: () => void;
  onToggleTeacher: () => void;
  onTogglePlay: () => void;
  /** 可选：注入当前实验专属的 3D 控制台交互区块（如 /globe 与 /contour 的实时参数滑块/开关）。 */
  consoleExtra?: ReactNode;
  /** 可选：覆写底部播放按钮激活态与文案（如 /globe 的「转一转 / 停一停」或 /contour 的「压成地图 / 长成小岛」）。 */
  playActive?: boolean;
  playLabels?: readonly [offLabel: string, onLabel: string];
  /** 可选：覆写底部操作提示文案 */
  hintText?: string;
  /** 可选：隐藏不适用于当前场景的通用控制台开关与读数 */
  hideSpin?: boolean;
  hidePlayToggle?: boolean;
  hideGenericReadouts?: boolean;
  /** 可选：按步骤定制教师提示主体 */
  teacherBody?: ReactNode;
}

export function Theater3D({
  page,
  steps,
  views,
  state,
  engine,
  onStep,
  onSetView,
  onReset,
  onClose,
  onToggleTeacher,
  onTogglePlay,
  consoleExtra,
  playActive,
  playLabels,
  hintText,
  hideSpin,
  hidePlayToggle,
  hideGenericReadouts,
  teacherBody,
}: Theater3DProps) {
  const { theme, toggle } = useTheme();
  const winRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const handleRef = useRef<Scene3DHandle | null>(null);
  const closingRef = useRef(false);
  const [phase, setPhase] = useState<TheaterPhase>('load');
  const [error, setError] = useState<string | null>(null);
  const [panMode, setPanMode] = useState<'turn' | 'move'>('turn');
  const [idle, setIdle] = useState(false);
  const idleTimer = useRef(0);
  const zoomHold = useRef<number | null>(null);

  useEffect(() => {
    document.body.classList.add('theater-open');
    return () => document.body.classList.remove('theater-open');
  }, []);

  useEffect(
    () => () => {
      if (zoomHold.current !== null) window.clearInterval(zoomHold.current);
      zoomHold.current = null;
    },
    [],
  );

  useEffect(() => {
    const win = winRef.current;
    const layer = layerRef.current;
    const svg = svgRef.current;
    if (!win || !layer || !svg || !hasScene(page.slug)) {
      setError(hasScene(page.slug) ? '3D 容器尚未准备好' : '这一课是纯 2D 实验，没有 3D 剧场');
      return;
    }
    const bookStage = document.querySelector<HTMLElement>('.book .stage') ?? win;
    const removeTouchGuard = installTouchGuard(win);
    engine.setPaused2d(true);
    setPhase('enter');
    let cancelled = false;
    let fallbackOpenTimer: number | null = null;

    loadScene(page.slug as Scene3DLabSlug)
      .then((module) =>
        module.mountScene({
          win,
          layer,
          svg,
          bookStage,
          engine,
          onPhase: (next) => {
            if (cancelled) return;
            if (next === 'open' && closingRef.current) return;
            setPhase(next);
          },
        }),
      )
      .then((handle) => {
        if (cancelled || closingRef.current) {
          handle.destroy();
          return;
        }
        handleRef.current = handle;
        handle.open();
        // 兜底：若场景自身超过 2.6s 仍未回调 onPhase('open')，则切至 open（不打断正常 1.1s 入场动画）
        fallbackOpenTimer = window.setTimeout(() => {
          if (!cancelled && !closingRef.current) {
            setPhase((current) => (current === 'enter' || current === 'load' ? 'open' : current));
          }
        }, 2600);
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setError(reason instanceof Error ? reason.message : String(reason));
          setPhase('open');
        }
      });

    return () => {
      cancelled = true;
      closingRef.current = false;
      if (fallbackOpenTimer !== null) window.clearTimeout(fallbackOpenTimer);
      removeTouchGuard();
      handleRef.current?.destroy();
      handleRef.current = null;
      engine.setPaused2d(false);
      setPhase('load');
    };
  }, [engine, page.slug]);

  useEffect(() => {
    if (!state.closing) {
      closingRef.current = false;
      return;
    }
    if (closingRef.current) return;
    closingRef.current = true;
    setPhase('closing');
    const handle = handleRef.current;
    if (handle) {
      handle.close(() => {
        closingRef.current = false;
        onClose();
      });
    } else {
      const timer = window.setTimeout(() => {
        closingRef.current = false;
        onClose();
      }, 280);
      return () => window.clearTimeout(timer);
    }
  }, [onClose, state.closing]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (document.querySelector('.mz')) return;
      const target = event.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;
      if (event.key === 'Escape') {
        event.preventDefault();
        if (state.teachVisible) engine.closeTeacher();
        else if (state.panel) engine.togglePanel(false);
        else engine.closeFull();
      } else if (event.key === 't' || event.key === 'T') {
        event.preventDefault();
        onToggleTeacher();
      } else if (event.key === 'h' || event.key === 'H') {
        event.preventDefault();
        engine.togglePanel();
      } else if (event.key === 'p' || event.key === 'P' || event.code === 'Space') {
        if (event.code === 'Space' && target?.closest('button, a, select, [contenteditable="true"]')) return;
        event.preventDefault();
        event.stopPropagation();
        onTogglePlay();
      } else if (event.key === 'r' || event.key === 'R') {
        event.preventDefault();
        onReset();
      } else if (event.key === 'f' || event.key === 'F') {
        event.preventDefault();
        engine.closeFull();
      } else if (event.key === 'v' || event.key === 'V') {
        if (views.length > 0) {
          event.preventDefault();
          const idx = views.findIndex(([key]) => key === state.view);
          const next = views[(idx + 1) % views.length]?.[0];
          if (next) onSetView(next);
        }
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        onStep(Math.max(0, state.step - 1));
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        onStep(Math.min(steps.length - 1, state.step + 1));
      } else if (/^[1-9]$/.test(event.key)) {
        event.preventDefault();
        onStep(Math.min(steps.length - 1, Number(event.key) - 1));
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [engine, onReset, onSetView, onStep, onTogglePlay, onToggleTeacher, state.panel, state.step, state.teachVisible, state.view, steps.length, views]);

  useEffect(() => {
    const wake = () => {
      setIdle(false);
      window.clearTimeout(idleTimer.current);
      idleTimer.current = window.setTimeout(() => setIdle(true), 6000);
    };
    wake();
    window.addEventListener('pointermove', wake, { passive: true });
    window.addEventListener('pointerdown', wake, { passive: true });
    return () => {
      window.removeEventListener('pointermove', wake);
      window.removeEventListener('pointerdown', wake);
      window.clearTimeout(idleTimer.current);
    };
  }, []);

  const zoomBy = (direction: 1 | -1) => {
    const canvas = winRef.current?.querySelector<HTMLCanvasElement>('canvas.th-gl');
    const rect = winRef.current?.getBoundingClientRect();
    canvas?.dispatchEvent(
      new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        deltaY: direction * -120,
        clientX: rect ? rect.left + rect.width / 2 : 0,
        clientY: rect ? rect.top + rect.height / 2 : 0,
      }),
    );
  };

  const startZoomHold = (direction: 1 | -1) => {
    if (zoomHold.current !== null) window.clearInterval(zoomHold.current);
    zoomBy(direction);
    zoomHold.current = window.setInterval(() => zoomBy(direction), 95);
  };

  const stopZoomHold = () => {
    if (zoomHold.current !== null) window.clearInterval(zoomHold.current);
    zoomHold.current = null;
  };

  const bookColor =
    page.bookId === '7a'
      ? '#b23a38'
      : page.bookId === '7b'
        ? '#c06f17'
        : page.bookId === '8a'
          ? '#2b67a3'
          : '#3d7a4f';

  const viewLabel = views.find(([key]) => key === state.view)?.[1] ?? state.view;
  const showSpin = !hideSpin && SPIN_SLUGS.has(page.slug);
  const showPlayToggle = !hidePlayToggle && !PLAY_UNSUPPORTED_SLUGS.has(page.slug);
  const popMeta = POP_META[page.slug] ?? null;
  const showMorphSection = showSpin || showPlayToggle || popMeta !== null;
  const effectivePlayActive = playActive ?? Boolean(state.play);

  const theater = (
    <div
      className={`theater ph-${phase}${state.panel ? ' panel' : ''}${idle ? ' idle' : ''}${panMode === 'move' ? ' panmode' : ''}`}
      style={{ ['--bc' as string]: bookColor }}
      role="dialog"
      aria-modal="true"
      aria-label={`${page.lab} 三维剧场`}
    >
      <div className="th-dim" />
      <div className="th-win" ref={winRef}>
        <div className="th-bg" />
        <div className="th-vig" />
        <svg className="th-svg" ref={svgRef} aria-hidden="true" />
        <div className="th-labels" ref={layerRef} />
        {error ? <div className="th-error">{error}</div> : null}
      </div>
      <div className="th-chrome">
        <header className="th-top">
          <button type="button" className="th-back" onClick={() => engine.closeFull()}>
            ← 放回书里
          </button>
          <div className="th-title">
            <span>
              {page.bookLabel} · {page.unit}
            </span>
            <b>{page.lab}</b>
          </div>
          <div className="th-tools">
            <button type="button" onClick={onToggleTeacher} title="教师提示 (T)">
              <IconTeacher />
              <span>教师</span>
            </button>
            <button type="button" onClick={toggle} title="明暗主题">
              {theme === 'dark' ? '☾' : '☀'}
            </button>
            <button type="button" onClick={() => engine.togglePanel()} title={state.panel ? '收起控制台 (H)' : '展开控制台 (H)'} aria-label={state.panel ? '收起控制台' : '展开控制台'}>
              <IconPanel />
              <span>{state.panel ? '收起' : '控制台'}</span>
            </button>
          </div>
        </header>

        <div className="th-tabs" role="tablist" aria-label="知识点步骤">
          {steps.map((step, index) => (
            <button
              key={step}
              type="button"
              role="tab"
              aria-selected={index === state.step}
              className={index === state.step ? 'on' : undefined}
              onClick={() => onStep(index)}
            >
              <i>{index + 1}</i>
              <span>{step}</span>
            </button>
          ))}
        </div>

        {state.legend.length > 0 ? (
          <div className="th-legend" aria-label="图例">
            {state.legend.map(([label, color, kind]) => (
              <span key={`${label}-${kind}`}>
                <i className={kind === 'dot' ? 'dot' : kind === 'fill' ? 'fill' : kind === 'dash' ? 'dash' : 'line'} style={{ background: kind === 'dash' ? 'transparent' : color, borderColor: color }} />
                {label}
              </span>
            ))}
          </div>
        ) : null}

        <div className="th-hint">
          <IconCube />
          <span>{hintText ?? page.hint}</span>
        </div>

        <div className="th-dock">
          <button
            type="button"
            className={`th-play${effectivePlayActive ? ' on' : ''}`}
            onClick={onTogglePlay}
          >
            {effectivePlayActive ? (playLabels?.[1] ?? '暂停') : (playLabels?.[0] ?? '播放')}
          </button>
          <div className="th-views">
            {views.map(([key, label, shortLabel]) => (
              <button
                key={key}
                type="button"
                className={!state.freeCam && state.view === key ? 'on' : undefined}
                onClick={() => onSetView(key)}
              >
                <span className="long">{label}</span>
                <span className="short">{shortLabel ?? label}</span>
              </button>
            ))}
          </div>
          <div className="th-mode" role="group" aria-label="手势模式">
            <button type="button" className={panMode === 'turn' ? 'on' : undefined} onClick={() => setPanMode('turn')}>
              转
            </button>
            <button type="button" className={panMode === 'move' ? 'on' : undefined} onClick={() => setPanMode('move')}>
              移
            </button>
          </div>
          <button
            type="button"
            className="th-zoom"
            onPointerDown={(event) => {
              event.preventDefault();
              startZoomHold(1);
            }}
            onPointerUp={stopZoomHold}
            onPointerLeave={stopZoomHold}
            onPointerCancel={stopZoomHold}
            onClick={(event) => {
              event.preventDefault();
              if (event.detail === 0) zoomBy(1);
            }}
            aria-label="放大（长按连续）"
          >
            ＋
          </button>
          <button
            type="button"
            className="th-zoom"
            onPointerDown={(event) => {
              event.preventDefault();
              startZoomHold(-1);
            }}
            onPointerUp={stopZoomHold}
            onPointerLeave={stopZoomHold}
            onPointerCancel={stopZoomHold}
            onClick={(event) => {
              event.preventDefault();
              if (event.detail === 0) zoomBy(-1);
            }}
            aria-label="缩小（长按连续）"
          >
            －
          </button>
          <button type="button" onClick={onReset} className="th-reset" title="复位 (R)">
            <IconRefresh />
          </button>
          <button type="button" className="th-close" onClick={() => engine.closeFull()} title="放回书里 (Esc)">
            <IconClose />
          </button>
        </div>
      </div>

      {!state.panel ? (
        <button type="button" className="th-pull" onClick={() => engine.togglePanel(true)} aria-label="展开控制台">
          控制台
        </button>
      ) : null}

      {state.panel ? (
        <ConsolePanel
          title={page.lab}
          subtitle={`${page.bookLabel} · ${page.unit} · 3D 剧场`}
          footer={
            <button type="button" className="cn-back" onClick={() => engine.closeFull()}>
              放回书里
            </button>
          }
        >
          <ControlSection title="知识点步骤" note={`${state.step + 1} / ${steps.length}`}>
            <div className="cn-steps">
              {steps.map((step, index) => (
                <button
                  key={step}
                  type="button"
                  className={index === state.step ? 'on' : undefined}
                  onClick={() => onStep(index)}
                >
                  <i>{index + 1}</i>
                  <span>{step}</span>
                </button>
              ))}
            </div>
          </ControlSection>
          <ControlSection title="视角" note="相机预设">
            <PresetPills
              items={views.map(([key, label]) => ({ key, label }))}
              active={state.freeCam ? '' : state.view}
              onSelect={onSetView}
            />
          </ControlSection>
          {consoleExtra}
          {!hideGenericReadouts ? (
            <div className="cn-readouts">
              <Readout label="当前步骤" value={state.step + 1} unit={`/${steps.length}`} tone="red" />
              <Readout label="相机视角" value={viewLabel} tone="blue" />
              <Readout label="控制台" value={state.panel ? '展开' : '收起'} tone="green" />
            </div>
          ) : null}
          {showMorphSection ? (
            <ControlSection title="动画与形态" note="可选开关">
              {showSpin ? (
                <ToggleSwitch checked={Boolean(state.spin)} onChange={() => engine.toggleSpin?.()} label="自动旋转" hint="让主体缓慢自转" />
              ) : null}
              {showPlayToggle ? (
                <ToggleSwitch
                  checked={effectivePlayActive}
                  onChange={onTogglePlay}
                  label={playLabels ? playLabels[effectivePlayActive ? 1 : 0] : '播放演示'}
                  hint={playLabels ? '和底部主按钮是同一个动作' : '播放当前步骤的关键动画'}
                />
              ) : null}
              {popMeta ? (
                <ToggleSwitch checked={Boolean(state.pop)} onChange={() => engine.togglePop?.()} label={popMeta.label} hint={popMeta.hint} />
              ) : null}
            </ControlSection>
          ) : null}
          <ControlSection title="3D 操作" note="手势与快捷键">
            <p className="cn-note">
              拖拽旋转，滚轮或双指缩放，切到「移」可单指平移。快捷键：<code>F</code> 放回书里、
              <code>H</code> 收起控制台、<code>T</code> 教师提示、<code>P</code> 播放/暂停、
              <code>R</code> 复位、<code>Esc</code> 逐层退出、<code>1–9</code> 切换步骤。
            </p>
          </ControlSection>
        </ConsolePanel>
      ) : null}

      <TeacherDrawer
        open={state.teachVisible}
        onClose={() => engine.closeTeacher()}
        page={page}
        steps={steps}
        customBody={teacherBody}
      />
    </div>
  );

  return createPortal(theater, document.body);
}
