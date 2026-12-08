import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { allPages, totalPages } from '@/data/catalog';
import type { CatalogPage } from '@/data/catalog';
import type { RecentPage, StudyHistory } from '@/utils/storage';
import { resetHistory } from '@/utils/storage';
import { useTheme } from './ThemeProvider';
import { IconClose, IconMoon, IconSearch, IconSun } from './Icons';
import { DemoAccountModal } from './DemoAccountModal';

interface NavbarProps {
  history: StudyHistory;
  onHistoryChange: (history: StudyHistory) => void;
  onOpenRecent: (page: CatalogPage) => void;
}

export function Navbar({ history, onHistoryChange, onOpenRecent }: NavbarProps) {
  const { theme, toggle } = useTheme();
  const [lifted, setLifted] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const userRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => setLifted(window.scrollY > 6);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (!userRef.current?.contains(event.target as Node)) setUserOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setUserOpen(false);
        setSearchOpen(false);
      }
      if ((event.key === 'k' && (event.metaKey || event.ctrlKey)) || event.key === '/') {
        const target = event.target as HTMLElement | null;
        if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const progress = Math.round((history.seen.size / totalPages) * 100);

  return (
    <header className={`nav${lifted ? ' lifted' : ''}`}>
      <a className="brand" href="#top" aria-label="粒子先生的地理小册 · 回到顶部">
        <img className="mark" src="/assets/img/logo.svg" alt="" width={48} height={48} />
        <span className="brand-name">
          <span className="bn-a">粒子先生的</span>
          <span className="bn-b">地理小册</span>
        </span>
      </a>
      <div className="nav-right">
        <button className="search-trigger" type="button" onClick={() => setSearchOpen(true)} aria-label="搜索全站 65 课">
          <IconSearch />
          <span>搜索 65 课</span>
          <kbd>K</kbd>
        </button>
        <button
          className="icon-btn theme-tg"
          type="button"
          aria-pressed={theme === 'dark'}
          aria-label={theme === 'dark' ? '切换到浅色' : '切换到深色'}
          title="切换浅色 / 深色"
          onClick={toggle}
        >
          <IconSun className="i-sun" />
          <IconMoon className="i-moon" />
        </button>
        <div className="user" ref={userRef}>
          <button
            className="user-btn"
            type="button"
            aria-expanded={userOpen}
            aria-haspopup="dialog"
            onClick={() => setUserOpen((open) => !open)}
          >
            <span className="user-avatar" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span className="user-progress">
              <b>{history.seen.size}</b>
              <span>/{totalPages}</span>
            </span>
          </button>
          {userOpen ? (
            <div className="um" role="dialog" aria-label="学习记录与账号">
              <div className="um-head">
                <div>
                  <strong>本地离线畅享版</strong>
                  <span>全站 65 课已解锁 · 无需登录</span>
                </div>
                <span className="um-badge">OFFLINE</span>
              </div>
              <div className="um-progress" aria-label={`已看 ${history.seen.size} 页，共 ${totalPages} 页`}>
                <span style={{ width: `${progress}%` }} />
              </div>
              <p className="um-progress-label">
                已看 {history.seen.size} / {totalPages} 页
              </p>
              <div className="um-title">
                <span>最近看过</span>
                <span>最多 5 条</span>
              </div>
              <ul className="um-list">
                {history.recent.length ? (
                  history.recent.map((item: RecentPage) => {
                    const page = allPages.find((candidate) => candidate.slug === item.id);
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setUserOpen(false);
                            if (page) onOpenRecent(page);
                          }}
                        >
                          <b>{item.name}</b>
                          <span>{item.sub}</span>
                        </button>
                      </li>
                    );
                  })
                ) : (
                  <li className="empty">还没有看过的页。点开任意一页，这里就会记下来。</li>
                )}
              </ul>
              <div className="um-actions">
                <button type="button" className="um-act" onClick={() => setAccountOpen(true)}>
                  <span>账号 / 会员信息</span>
                  <span>→</span>
                </button>
                <button
                  type="button"
                  className="um-act danger"
                  onClick={() => onHistoryChange(resetHistory())}
                >
                  <span>重置学习记录</span>
                  <span>→</span>
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
      {searchOpen ? <SearchOverlay onClose={() => setSearchOpen(false)} /> : null}
      <DemoAccountModal open={accountOpen} onClose={() => setAccountOpen(false)} />
    </header>
  );
}

function SearchOverlay({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.focus();
  }, []);
  const results = useMemo(() => {
    const value = query.trim().toLowerCase();
    const matched = value
      ? allPages.filter((page) =>
          [page.name, page.lab, page.unit, page.hint, page.sub, page.bookLabel]
            .join(' ')
            .toLowerCase()
            .includes(value),
        )
      : allPages.filter((page) => page.globalNo <= 10);
    return matched.slice(0, 24);
  }, [query]);

  return (
    <div className="search-layer" role="dialog" aria-modal="true" aria-label="站内搜索">
      <button className="search-scrim" type="button" aria-label="关闭搜索" onClick={onClose} />
      <div className="search-panel">
        <div className="search-input">
          <IconSearch />
          <input
            ref={inputRef}
            value={query}
            placeholder="按课名、实验标题、单元或知识点搜索全站 65 课…"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') onClose();
              if (event.key === 'Enter' && results[0]) {
                window.location.assign(`/${results[0].slug}`);
              }
            }}
          />
          <button type="button" className="search-close" onClick={onClose} aria-label="关闭">
            <IconClose />
          </button>
        </div>
        <div className="search-meta">
          <span>{query ? `找到 ${results.length} 页` : '从第一单元开始'}</span>
          <span>Enter 打开 · Esc 关闭</span>
        </div>
        <ul className="search-results">
          {results.map((page) => (
            <li key={page.slug}>
              <Link to={`/${page.slug}`} onClick={onClose}>
                <span className="sr-no">{String(page.globalNo).padStart(2, '0')}</span>
                <span className="sr-main">
                  <b>{page.lab}</b>
                  <span>
                    {page.bookLabel} · {page.unit} · {page.name}
                  </span>
                </span>
                <span className="sr-hint">{page.hint}</span>
              </Link>
            </li>
          ))}
          {!results.length ? <li className="search-empty">没有找到对应的页，换一个关键词试试。</li> : null}
        </ul>
      </div>
    </div>
  );
}
