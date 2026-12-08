import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { allPages, bookById, books, pageBySlug } from '@/data/catalog';
import type { BookId, CatalogBook, CatalogPage, CatalogUnit } from '@/data/catalog';
import { SheetArt } from '@/sheets/SheetArt';
import { IconArrow } from './Icons';

export interface ShelfState {
  bookId: BookId;
  pageId: string;
}

function balanceUnits(units: readonly CatalogUnit[]): [CatalogUnit[], CatalogUnit[]] {
  const weights = units.map((unit) => 1.5 + unit.pages.length);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let running = 0;
  let bestIndex = 1;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let index = 1; index < units.length; index += 1) {
    running += weights[index - 1];
    const left = running;
    const right = total - running;
    const score = Math.max(left, right) + (left < right ? 0.5 : 0);
    if (score < bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  }
  return units.length > 1 ? [units.slice(0, bestIndex), units.slice(bestIndex)] : [[...units], []];
}

export function AtlasCatalog({
  shelf,
  onShelf,
  onVisit,
}: {
  shelf: ShelfState;
  onShelf: (shelf: ShelfState) => void;
  onVisit: (page: CatalogPage) => void;
}) {
  const book = bookById.get(shelf.bookId) ?? books[0];
  const page = pageBySlug.get(shelf.pageId as never) ?? book.units[0].pages[0];
  const [direction, setDirection] = useState(0);
  const [previewPage, setPreviewPage] = useState<CatalogPage>(page);
  const [turning, setTurning] = useState(false);
  const barRef = useRef<HTMLSpanElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const columns = useMemo(() => balanceUnits(book.units), [book]);

  useEffect(() => {
    setPreviewPage(page);
    setTurning(true);
    const timer = window.setTimeout(() => setTurning(false), 380);
    return () => window.clearTimeout(timer);
  }, [page]);

  useEffect(() => {
    const selected = tabsRef.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]');
    if (selected && barRef.current) {
      barRef.current.style.transform = `translateX(${selected.offsetLeft}px)`;
      barRef.current.style.width = `${selected.offsetWidth}px`;
      barRef.current.style.opacity = '1';
    }
  }, [book.id]);

  const changeBook = (nextId: BookId) => {
    if (nextId === book.id) return;
    const nextBook = bookById.get(nextId);
    if (!nextBook) return;
    setDirection(books.findIndex((item) => item.id === nextId) > books.findIndex((item) => item.id === book.id) ? 1 : -1);
    onShelf({ bookId: nextId, pageId: nextBook.units[0].pages[0].id });
  };

  const selectPage = (nextPage: CatalogPage) => {
    if (nextPage.id === page.id) return;
    onShelf({ bookId: nextPage.bookId, pageId: nextPage.id });
    if (window.matchMedia('(max-width: 640px)').matches) {
      document.querySelector<HTMLElement>(`[data-card="${nextPage.id}"]`)?.scrollIntoView({
        behavior: 'smooth',
        inline: 'start',
        block: 'nearest',
      });
    }
  };

  const onTabKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const delta = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    if (!delta) return;
    event.preventDefault();
    const index = books.findIndex((item) => item.id === book.id);
    const next = books[(index + delta + books.length) % books.length];
    changeBook(next.id);
  };

  return (
    <section className="gallery" id="gallery">
      <div className="g-head">
        <div>
          <h2>目录</h2>
          <p className="g-sub">依据人教版初中地理教材编排，涵盖七、八年级上下册。</p>
        </div>
        <div className="g-stats" aria-label="全站统计">
          <span>
            <b>4</b> 册
          </span>
          <span>
            <b>23</b> 单元
          </span>
          <span>
            <b>65</b> 课
          </span>
        </div>
      </div>
      <div className="atlas" id="atlas" style={{ ['--bc' as string]: book.color }}>
        <div className="atlas-tabs" role="tablist" aria-label="四册" onKeyDown={onTabKey} ref={tabsRef}>
          {books.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={`tab-${item.id}`}
              aria-selected={item.id === book.id}
              aria-controls="atlas-panel"
              tabIndex={item.id === book.id ? 0 : -1}
              className={item.id === book.id ? 'on' : undefined}
              style={{ ['--bc' as string]: item.color, ['--bt' as string]: item.tint }}
              onClick={() => changeBook(item.id)}
            >
              <i aria-hidden="true" />
              <span className="at-long">
                {item.grade}
                {item.vol}
              </span>
              <span className="at-short" aria-hidden="true">
                {item.grade[0]}
                {item.vol[0]}
              </span>
              <span className="at-count">{item.count}</span>
            </button>
          ))}
          <span className="at-bar" aria-hidden="true" ref={barRef} />
        </div>
        <div className="atlas-body" id="atlas-panel" role="tabpanel" aria-labelledby={`tab-${book.id}`}>
          <div className={`atlas-list${direction < 0 ? ' turned-back' : ''}${turning ? ' turning' : ''}`}>
            <div className="toc-wrap">
              <div className="toc">
                {columns.map((column, columnIndex) => (
                  <ol className="toc-col" key={columnIndex}>
                    {column.map((unit) => (
                      <li className="toc-unit" key={unit.name}>
                        <h4>{unit.name}</h4>
                        <ol>
                          {unit.pages.map((item) => (
                            <li key={item.id} className={`tp${item.id === page.id ? ' on' : ''}`}>
                              <button
                                type="button"
                                data-page={item.id}
                                className="tp-row"
                                aria-pressed={item.id === page.id}
                                onClick={() => selectPage(item)}
                                onFocus={() => setPreviewPage(item)}
                                onMouseEnter={() => setPreviewPage(item)}
                                onMouseLeave={() => setPreviewPage(page)}
                              >
                                <span className="tp-name">{item.name}</span>
                                <span className="tp-lab">{item.lab}</span>
                                {item.policy === 'free' ? <span className="tp-badge free">试看</span> : null}
                                <i className="tp-lead" aria-hidden="true" />
                                <span className="tp-no">{item.no}</span>
                              </button>
                            </li>
                          ))}
                        </ol>
                      </li>
                    ))}
                  </ol>
                ))}
              </div>
            </div>
          </div>
          <div className="atlas-view" onMouseLeave={() => setPreviewPage(page)}>
            <div className="plates">
              {book.units.flatMap((unit) =>
                unit.pages.map((item) => (
                  <Link
                    key={item.id}
                    className="card"
                    data-card={item.id}
                    to={`/${item.slug}`}
                    onClick={() => onVisit(item)}
                    aria-label={`打开小册：${item.lab}`}
                  >
                    <SheetArt page={item} />
                    <footer className="card-cap">
                      <h4>
                        {item.name}
                        {item.policy === 'free' ? <span className="tp-badge free">试看</span> : null}
                      </h4>
                      <p>{item.hint}</p>
                    </footer>
                  </Link>
                )),
              )}
            </div>
            <div className="pv-stack">
              <figure className={`preview pv-top${turning ? ' dealt' : ''}`} key={previewPage.id}>
                <Link className="pv-plate" to={`/${previewPage.slug}`} onClick={() => onVisit(previewPage)} aria-label={`打开小册：${previewPage.lab}`}>
                  <SheetArt page={previewPage} />
                </Link>
                <figcaption className="pv-cap">
                  <p>
                    <b>{previewPage.name}</b>
                    <span>{previewPage.hint}</span>
                  </p>
                  <Link className="pv-lab" to={`/${previewPage.slug}`} onClick={() => onVisit(previewPage)}>
                    打开小册
                    <IconArrow />
                  </Link>
                </figcaption>
              </figure>
            </div>
          </div>
        </div>
      </div>
      <p className="atlas-note">
        当前显示 <b>{book.label}</b> · {book.units.length} 个单元 · {book.count} 个实验
        {page.policy === 'free' ? ' · 本册含免费试看旗舰课' : ''}
      </p>
    </section>
  );
}
