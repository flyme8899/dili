import { useState } from 'react';
import type { CatalogPage } from '@/data/catalog';
import { SheetArt } from '@/sheets/SheetArt';

export function GenericStage({
  page,
  step,
  stepTitle,
  value,
  paused,
}: {
  page: CatalogPage;
  step: number;
  stepTitle: string;
  value: number;
  paused: boolean;
}) {
  const [marker, setMarker] = useState<{ x: number; y: number } | null>(null);
  return (
    <div className={`gen-stage${paused ? ' paused' : ''}`}>
      <div className="gen-paper">
        <SheetArt page={page} />
      </div>
      <div
        className="gen-hit"
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setMarker({
            x: ((event.clientX - rect.left) / rect.width) * 100,
            y: ((event.clientY - rect.top) / rect.height) * 100,
          });
        }}
        role="presentation"
      >
        {marker ? (
          <span className="gen-marker" style={{ left: `${marker.x}%`, top: `${marker.y}%` }}>
            <i />
            <b>
              {marker.x.toFixed(0)}, {marker.y.toFixed(0)}
            </b>
          </span>
        ) : null}
      </div>
      <span className="gen-step-badge">
        <i>{step + 1}</i>
        {stepTitle}
      </span>
      <span className="gen-readout">演示参数 {value}%</span>
      <span className="gen-compass" aria-hidden="true">
        <i>N</i>
      </span>
      <span className="gen-scale" aria-hidden="true">
        <i />
        <b>0</b>
        <b>1 km</b>
      </span>
    </div>
  );
}
