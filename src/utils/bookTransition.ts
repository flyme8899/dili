import { flushSync } from 'react-dom';

type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void) => { ready: Promise<void>; finished: Promise<void> };
};

export function withBookTransition(update: () => void, kind: 'theme' | 'book' = 'book'): void {
  const doc = document as ViewTransitionDocument;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!doc.startViewTransition || reduced) {
    update();
    return;
  }
  document.documentElement.classList.add(kind === 'theme' ? 'theme-fade' : 'book-fade');
  const transition = doc.startViewTransition(() => flushSync(update));
  const cleanup = () => document.documentElement.classList.remove(kind === 'theme' ? 'theme-fade' : 'book-fade');
  transition.ready.catch(() => undefined);
  transition.finished.then(cleanup, cleanup);
}

export function markBookReady(element: HTMLElement | null): void {
  if (!element) return;
  element.classList.remove('book-ready', 'book-emerge');
  requestAnimationFrame(() => {
    element.classList.add('book-ready');
    requestAnimationFrame(() => element.classList.add('book-emerge'));
  });
}
