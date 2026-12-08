import { useEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { CatalogPage } from '@/data/catalog';
import { hasScene, preloadScene3D } from '@/scenes3d/registry';
import { markBookReady } from '@/utils/bookTransition';
import { scheduleIdlePreload } from '@/utils/idlePreload';
import { useTheme } from '@/components/shell/ThemeProvider';
import { IconCube, IconReset, IconTeacher } from '@/components/shell/Icons';

interface LabBookLayoutProps {
  page: CatalogPage;
  steps: readonly string[];
  step: number;
  onStep: (index: number) => void;
  onOpen3d: () => void;
  onReset: () => void;
  onTeach: () => void;
  stage: ReactNode;
  notes: ReactNode;
  stageFooter?: ReactNode;
}

const STEP_COLORS = ['var(--t1)', 'var(--t2)', 'var(--t3)', 'var(--t4)', 'var(--t5)', 'var(--t6)', 'var(--t7)'];

export function LabBookLayout({
  page,
  steps,
  step,
  onStep,
  onOpen3d,
  onReset,
  onTeach,
  stage,
  notes,
  stageFooter,
}: LabBookLayoutProps) {
  const { theme, toggle } = useTheme();
  const bookRef = useRef<HTMLDivElement>(null);
  const threeAvailable = hasScene(page.slug);

  useEffect(() => {
    markBookReady(bookRef.current);
  }, []);

  useEffect(() => {
    if (!hasScene(page.slug)) return undefined;
    const slug = page.slug;
    let alive = true;
    const cancel = scheduleIdlePreload(() => {
      if (!alive) return;
      preloadScene3D(slug, { idle: true }).catch(() => {
        /* 静默预热失败不打断 2D 书页 */
      });
    }, 1200);
    return () => {
      alive = false;
      cancel();
    };
  }, [page.slug]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (document.querySelector('.theater') || document.querySelector('.mz')) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        onStep(Math.max(0, step - 1));
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        onStep(Math.min(steps.length - 1, step + 1));
      } else if (/^[1-9]$/.test(event.key)) {
        event.preventDefault();
        onStep(Math.min(steps.length - 1, Number(event.key) - 1));
      } else if (event.key === 'f' || event.key === 'F') {
        if (threeAvailable) {
          event.preventDefault();
          onOpen3d();
        }
      } else if (event.key === 't' || event.key === 'T') {
        event.preventDefault();
        onTeach();
      } else if (event.key === 'r' || event.key === 'R') {
        event.preventDefault();
        onReset();
      } else if (event.code === 'Space' || event.key === 'p' || event.key === 'P') {
        if (target?.closest('button, a')) return;
        event.preventDefault();
        window.dispatchEvent(new CustomEvent('lab-play'));
      } else if (event.key === 'Escape') {
        if (document.querySelector('.theater') || document.querySelector('.mz')) return;
        if (document.querySelector('.teach')) {
          event.preventDefault();
          onTeach();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onOpen3d, onReset, onStep, onTeach, step, steps.length, threeAvailable]);

  return (
    <div
      className="lab-shell"
      style={{ ['--bc' as string]: page.bookId === '7a' ? '#b23a38' : page.bookId === '7b' ? '#c06f17' : page.bookId === '8a' ? '#2b67a3' : '#3d7a4f' }}
    >
      <header className="lab-top">
        <Link className="lab-back" to={`/?p=${page.slug}`}>
          ← 回到地理小册
        </Link>
        <div className="lab-crumb">
          <span>
            {page.bookLabel} · {page.unit}
          </span>
          <b>{page.lab}</b>
        </div>
        <div className="lab-tools">
          <button type="button" onClick={onTeach} title="教师提示 (T)">
            <IconTeacher />
            <span>教师提示 (T)</span>
          </button>
          <button type="button" onClick={onReset} title="复位 (R)">
            <IconReset />
            <span>复位 (R)</span>
          </button>
          <button type="button" onClick={toggle} title="明暗主题" className="lab-theme">
            {theme === 'dark' ? '☾' : '☀'}
          </button>
        </div>
      </header>
      <div className="book" ref={bookRef}>
        <section className="stage" aria-label="2D 互动舞台">
          <div className="hint">
            <span>{page.hint}</span>
          </div>
          {stage}
          <div className="views">
            <span className="view-step">
              {String(step + 1).padStart(2, '0')} / {String(steps.length).padStart(2, '0')} · {steps[step]}
            </span>
            {stageFooter}
            {threeAvailable ? (
              <button type="button" className="takeout" onClick={onOpen3d}>
                <IconCube />
                <span>拿出来看</span>
                <kbd>F</kbd>
              </button>
            ) : (
              <span className="pure2d">纯 2D 实验</span>
            )}
          </div>
        </section>
        <section className="notes" aria-label="知识与控制">
          {notes}
        </section>
        <div className="spine" aria-hidden="true" />
      </div>
      <div className="tabs" role="tablist" aria-label="知识点步骤">
        {steps.map((item, index) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={index === step}
            className={index === step ? 'on' : undefined}
            style={{ ['--tc' as string]: STEP_COLORS[index % STEP_COLORS.length] }}
            onClick={() => onStep(index)}
          >
            <i>{index + 1}</i>
            <span>{item}</span>
          </button>
        ))}
      </div>
      <footer className="lab-foot">
        <span>{page.bookLabel}</span>
        <span>
          {page.unit} · {page.name}
        </span>
        <span>快捷键：← / → 切步骤 · 空格 / P 播放 · F 3D · T 教师 · R 复位 · Esc 关闭</span>
      </footer>
    </div>
  );
}
