import { useMemo, useState } from 'react';
import { allPages } from '@/data/catalog';
import type { CatalogPage } from '@/data/catalog';
import { hash, rng } from '@/utils/draw';

export function InteractiveQuiz({ page }: { page: CatalogPage }) {
  const [picked, setPicked] = useState<string | null>(null);
  const options = useMemo(() => {
    const random = rng(hash(page.slug));
    const pool = allPages.filter((item) => item.slug !== page.slug && item.bookId === page.bookId);
    const wrong = [...pool].sort(() => random() - 0.5).slice(0, 3);
    const items = [page.lab, ...wrong.map((item) => item.lab)];
    return items.sort(() => random() - 0.5);
  }, [page]);

  const correct = page.lab;
  return (
    <section className="quiz">
      <div className="quiz-head">
        <span>随堂小测</span>
        <b>{page.unit}</b>
      </div>
      <p className="quiz-q">这一页正在研究哪一件事？</p>
      <div className="quiz-options">
        {options.map((option) => {
          const state = picked === null ? undefined : option === correct ? 'correct' : option === picked ? 'wrong' : 'muted';
          return (
            <button
              key={option}
              type="button"
              className={state}
              onClick={() => setPicked(option)}
              disabled={picked !== null}
            >
              {option}
            </button>
          );
        })}
      </div>
      {picked ? (
        <div className={`quiz-result${picked === correct ? ' ok' : ' no'}`}>
          <b>{picked === correct ? '答对了。' : `再想一想，答案是「${correct}」。`}</b>
          <span>{page.hint}</span>
        </div>
      ) : null}
    </section>
  );
}
