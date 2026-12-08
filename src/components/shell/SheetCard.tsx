import type { ReactNode } from 'react';
import type { CatalogPage } from '@/data/catalog';
import { SheetArt } from '@/sheets/SheetArt';

export function SheetCard({
  page,
  className,
  style,
  children,
  onClick,
}: {
  page: CatalogPage;
  className?: string;
  style?: React.CSSProperties;
  children?: ReactNode;
  onClick?: () => void;
}) {
  return (
    <div
      className={className ? `sheet ${className}` : 'sheet'}
      style={style}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onClick();
              }
            }
          : undefined
      }
    >
      <SheetArt page={page} />
      {children}
    </div>
  );
}
