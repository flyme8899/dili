import { useEffect, useSyncExternalStore } from 'react';
import type { CatalogPage } from '@/data/catalog';
import { ensureSheets, renderSheet, sheetsReady, subscribeSheets } from './index';

export function SheetArt({ page, className }: { page: CatalogPage; className?: string }) {
  const ready = useSyncExternalStore(subscribeSheets, sheetsReady, () => false);

  useEffect(() => {
    void ensureSheets();
  }, []);

  return (
    <span className={className ? `sheet-art ${className}` : 'sheet-art'} data-sheet-ready={ready ? '1' : '0'}>
      {ready ? (
        <span className="sh-head" aria-hidden="true">
          <span className="sh-titles">
            <b>{page.lab}</b>
            <small>{page.sub}</small>
          </span>
          {page.cnt.length ? (
            <span className="sh-cnt">
              <b>{page.cnt[0]}</b>
              {page.cnt[1] ? <small>{page.cnt[1]}</small> : null}
            </span>
          ) : null}
        </span>
      ) : null}
      <span className="sh-svg" dangerouslySetInnerHTML={{ __html: renderSheet(page) }} />
      {ready && page.foot ? (
        <span className="sh-foot" aria-hidden="true">
          {page.foot}
        </span>
      ) : null}
    </span>
  );
}
