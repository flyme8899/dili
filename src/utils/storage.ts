import type { CatalogPage } from '@/data/catalog';

export type Theme = 'light' | 'dark';

const THEME_KEY = 'geo-theme';
const SEEN_KEY = 'geo-seen';
const RECENT_KEY = 'geo-recent';
const SCROLL_KEY = 'geo-scroll';

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // 隐私模式下 localStorage 可能不可写，静默降级。
  }
}

function safeRemove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function getStoredTheme(): Theme {
  return safeGet(THEME_KEY) === 'dark' ? 'dark' : 'light';
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = theme === 'dark' ? '#1b1713' : '#fbf7ec';
}

export function setStoredTheme(theme: Theme): void {
  safeSet(THEME_KEY, theme);
  applyTheme(theme);
}

export function toggleTheme(): Theme {
  const next: Theme = getStoredTheme() === 'dark' ? 'light' : 'dark';
  setStoredTheme(next);
  return next;
}

export interface RecentPage {
  readonly id: string;
  readonly name: string;
  readonly sub: string;
  readonly href: string;
}

export interface StudyHistory {
  seen: Set<string>;
  recent: RecentPage[];
}

export function readSeen(): Set<string> {
  try {
    const parsed = JSON.parse(safeGet(SEEN_KEY) || '[]');
    return new Set(Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []);
  } catch {
    return new Set();
  }
}

export function readRecent(): RecentPage[] {
  try {
    const parsed = JSON.parse(safeGet(RECENT_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is RecentPage =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.sub === 'string' &&
        typeof item.href === 'string',
    );
  } catch {
    return [];
  }
}

export function readHistory(): StudyHistory {
  return { seen: readSeen(), recent: readRecent() };
}

export function visitPage(page: CatalogPage): StudyHistory {
  const seen = readSeen();
  seen.add(page.slug);
  const recent: RecentPage[] = [
    {
      id: page.slug,
      name: page.name,
      sub: `${page.bookLabel} · ${page.lab}`,
      href: `/${page.slug}`,
    },
    ...readRecent().filter((item) => item.id !== page.slug),
  ].slice(0, 5);
  safeSet(SEEN_KEY, JSON.stringify([...seen]));
  safeSet(RECENT_KEY, JSON.stringify(recent));
  return { seen, recent };
}

export function resetHistory(): StudyHistory {
  safeRemove(SEEN_KEY);
  safeRemove(RECENT_KEY);
  return { seen: new Set(), recent: [] };
}

export function saveScroll(y: number): void {
  try {
    sessionStorage.setItem(SCROLL_KEY, String(y));
  } catch {
    // ignore
  }
}

export function takeScroll(): number {
  try {
    const value = Number(sessionStorage.getItem(SCROLL_KEY) || 0);
    sessionStorage.removeItem(SCROLL_KEY);
    return Number.isFinite(value) ? value : 0;
  } catch {
    return 0;
  }
}
