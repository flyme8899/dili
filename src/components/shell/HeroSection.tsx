import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { allPages, pageBySlug } from '@/data/catalog';
import type { CatalogPage } from '@/data/catalog';
import { SheetCard } from './SheetCard';
import { IconRefresh } from './Icons';

const QUESTIONS: readonly (readonly [question: string, slug: string])[] = [
  ['为什么地球上有春夏秋冬？', 'revolution'],
  ['海水一层层涨上来，小岛会变成什么图？', 'contour'],
  ['同一时刻，为什么北京比伦敦先天亮？', 'rotation'],
  ['为什么山顶总比山脚冷？', 'altitude'],
  ['为什么中东石油很多，淡水却很少？', 'mideast'],
  ['为什么日本多火山、多地震？', 'japan'],
  ['一件 T 恤，为什么要走遍世界？', 'tshirt'],
  ['地球在宇宙中，到底排在哪里？', 'solar'],
];

const SLOTS = [
  'translate(0%, 15%) rotate(-5deg)',
  'translate(62%, 0%) rotate(4deg)',
  'translate(34%, 39%) rotate(-1.2deg)',
];

export function HeroSection({ onFind }: { onFind: (page: CatalogPage) => void }) {
  const [questionIndex, setQuestionIndex] = useState(0);
  const [stack, setStack] = useState<CatalogPage[]>(() => {
    const pages = QUESTIONS.slice(0, 3)
      .map(([, slug]) => pageBySlug.get(slug as never))
      .filter((page): page is CatalogPage => Boolean(page));
    return pages;
  });

  const question = QUESTIONS[questionIndex];
  const answerPage = pageBySlug.get(question[1] as never);

  const next = () => {
    const nextIndex = (questionIndex + 1) % QUESTIONS.length;
    setQuestionIndex(nextIndex);
    const nextPage = pageBySlug.get(QUESTIONS[nextIndex][1] as never);
    if (!nextPage) return;
    setStack((current) => {
      const without = current.filter((page) => page.slug !== nextPage.slug);
      return [...without.slice(-2), nextPage];
    });
  };

  const dealPages = useMemo(() => {
    const wanted = new Set(stack.map((page) => page.slug));
    answerPage && wanted.add(answerPage.slug);
    return [...stack, ...allPages.filter((page) => wanted.has(page.slug) && !stack.some((item) => item.slug === page.slug))];
  }, [stack, answerPage]);

  return (
    <section className="hero" id="top">
      <div className="hero-copy">
        <p className="hero-kicker">人教版初中地理 · 七、八年级</p>
        <h1>地理小册</h1>
        <p className="hero-lead">
          “地球自西向东自转”“等高线越密，坡越陡”，课本上的这些话，光靠读总隔着一层。这本小册把知识点做成了能动的图：地球仪可以拿在手里转，小岛四周的海水可以涨落。上课投在大屏上用，课后学生也能自己点开看。
        </p>
        <div className="notes hero-think">
          <div className="q-card">
            <div className="q-top">
              <em>想一想</em>
              <button className="q-next" type="button" onClick={next}>
                <IconRefresh />
                <span>换一个</span>
              </button>
            </div>
            <div className="q-body">
              <p className="q-text" aria-live="polite" key={questionIndex}>
                <span>{question[0]}</span>
              </p>
              {answerPage ? (
                <button className="q-go" type="button" onClick={() => onFind(answerPage)}>
                  找答案 →
                </button>
              ) : null}
            </div>
          </div>
        </div>
        <div className="hero-cta">
          <a className="btn-red" href="#gallery">
            随便翻翻
          </a>
          <Link className="btn-link" to="/globe">
            从地球仪开始 →
          </Link>
        </div>
      </div>
      <div className="hero-sheets" aria-label="书页预览">
        {dealPages.map((page) => {
          const slot = stack.findIndex((item) => item.slug === page.slug);
          return (
            <SheetCard
              key={page.slug}
              page={page}
              className={slot >= 0 ? `hero-sheet slot-${slot}` : 'hero-sheet gone'}
              style={{
                transform: SLOTS[Math.max(slot, 0)],
                zIndex: slot + 1,
              }}
              onClick={() => onFind(page)}
            />
          );
        })}
      </div>
    </section>
  );
}
