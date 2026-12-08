import type { ReactNode } from 'react';
import type { CatalogPage } from '@/data/catalog';
import { IconClose } from '@/components/shell/Icons';

export function TeacherDrawer({
  open,
  onClose,
  page,
  steps,
  customBody,
}: {
  open: boolean;
  onClose: () => void;
  page: CatalogPage;
  steps: readonly string[];
  /** 可选：覆写教师提示主体（用于按步骤呈现专属教学建议与口径说明） */
  customBody?: ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="teach" role="dialog" aria-modal="true" aria-label="教师提示">
      <header className="teach-head">
        <div>
          <span>教师提示 / TEACHER</span>
          <h3>{page.lab}</h3>
        </div>
        <button type="button" onClick={onClose} aria-label="关闭教师提示">
          <IconClose />
        </button>
      </header>
      <div className="teach-body">
        {customBody ?? (
          <>
            <section>
              <h4>这一页要学生知道</h4>
              <ol>
                {page.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ol>
            </section>
            <section>
              <h4>可以这样上</h4>
              <p>{page.play}</p>
              <p className="teach-muted">先让学生动手拨一拨，再回到书页上描述看到的变化。</p>
            </section>
            <section>
              <h4>口径说明</h4>
              <p>{page.hint}</p>
              <p className="teach-muted">{page.sub}</p>
            </section>
            <section>
              <h4>学生常见错误</h4>
              <ul>
                <li>把“现象”直接当成“原因”，跳过了中间的推理过程。</li>
                <li>只看静止的一帧，没有比较不同步骤之间的变化。</li>
                <li>把示意图中的比例、方位或高度关系当成绝对数值。</li>
              </ul>
            </section>
            <section>
              <h4>本页步骤</h4>
              <ol>
                {steps.map((step, index) => (
                  <li key={step}>
                    <b>{index + 1}.</b> {step}
                  </li>
                ))}
              </ol>
            </section>
          </>
        )}
      </div>
      <footer className="teach-foot">
        <span>快捷键：← / → 切步骤 · V 换视角 · 空格 / P 播放/压平 · F 3D · H 控制台 · T 教师 · R 复位 · Esc 关闭 · 1–9 直达</span>
      </footer>
    </div>
  );
}
