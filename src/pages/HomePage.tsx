import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AtlasCatalog, type ShelfState } from '@/components/shell/AtlasCatalog';
import { DeskSky } from '@/components/shell/DeskSky';
import { HandWobbleDefs } from '@/components/shell/HandWobbleDefs';
import { HeroSection } from '@/components/shell/HeroSection';
import { Navbar } from '@/components/shell/Navbar';
import { allPages, bookById, pageBySlug, totalPages } from '@/data/catalog';
import type { CatalogPage } from '@/data/catalog';
import { readHistory, saveScroll, visitPage, type StudyHistory } from '@/utils/storage';

function initialShelf(): ShelfState {
  const params = new URLSearchParams(window.location.search);
  const requested = params.get('p');
  if (requested) {
    const page = pageBySlug.get(requested as never);
    if (page) return { bookId: page.bookId, pageId: page.id };
  }
  const globe = pageBySlug.get('globe');
  return globe ? { bookId: globe.bookId, pageId: globe.id } : { bookId: '7a', pageId: allPages[0].id };
}

export function HomePage() {
  const [shelf, setShelf] = useState<ShelfState>(initialShelf);
  const [history, setHistory] = useState<StudyHistory>(() => readHistory());
  const selectedPage = pageBySlug.get(shelf.pageId as never);

  useEffect(() => {
    saveScroll(window.scrollY);
    return () => saveScroll(window.scrollY);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (!params.get('p')) return;
    const timer = window.setTimeout(() => {
      document.getElementById('gallery')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 300);
    return () => window.clearTimeout(timer);
  }, []);

  const onShelf = useCallback((next: ShelfState) => {
    setShelf(next);
    const page = pageBySlug.get(next.pageId as never);
    const url = new URL(window.location.href);
    if (page) {
      url.searchParams.set('p', page.slug);
      window.history.replaceState(window.history.state, '', `${url.pathname}?${url.searchParams.toString()}`);
    }
  }, []);

  const onFind = useCallback((page: CatalogPage) => {
    setShelf({ bookId: page.bookId, pageId: page.id });
    const url = new URL(window.location.href);
    url.searchParams.set('p', page.slug);
    window.history.replaceState(window.history.state, '', `${url.pathname}?${url.searchParams.toString()}`);
    document.getElementById('gallery')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const onVisit = useCallback((page: CatalogPage) => {
    setHistory(visitPage(page));
  }, []);

  const bookCounts = useMemo(
    () => ({
      books: 4,
      units: allPages.reduce((set, page) => set.add(`${page.bookId}:${page.unit}`), new Set<string>()).size,
      pages: totalPages,
    }),
    [],
  );

  return (
    <>
      <HandWobbleDefs />
      <DeskSky />
      <Navbar
        history={history}
        onHistoryChange={setHistory}
        onOpenRecent={(page) => {
          onFind(page);
        }}
      />
      <main id="top">
        <HeroSection onFind={onFind} />
        <AtlasCatalog shelf={shelf} onShelf={onShelf} onVisit={onVisit} />
        <section className="home-strip" aria-label="全站概览">
          <div>
            <span className="hs-kicker">一本会动的地理书</span>
            <h3>四册 · {bookCounts.units} 个单元 · {bookCounts.pages} 个实验</h3>
            <p>
              从宇宙中的地球到奋进中的中国，每一页都有可以拖动、可以拨动、可以“拿出来看”的三维场景。
              本地离线版已解锁全部内容，适合课堂投影、平板触控与课后自学。
            </p>
          </div>
          <div className="home-strip-books">
            {[...bookById.values()].map((book) => (
              <button
                key={book.id}
                type="button"
                className="mini-cover"
                style={{ ['--bc' as string]: book.color, ['--bt' as string]: book.tint }}
                onClick={() => onShelf({ bookId: book.id, pageId: book.units[0].pages[0].id })}
              >
                <span>{book.grade}</span>
                <b>{book.vol}</b>
                <i>{book.count} 课</i>
              </button>
            ))}
          </div>
        </section>
      </main>
      <footer className="foot">
        <span>© 2026</span>
        <span>粒子先生的地理小册（本地复刻版）</span>
        <Link to="/agreement">会员服务协议</Link>
        <span className="foot-status">
          {selectedPage ? `当前目录：${selectedPage.bookLabel} · ${selectedPage.lab}` : '全站 65 课已解锁'}
        </span>
      </footer>
    </>
  );
}
