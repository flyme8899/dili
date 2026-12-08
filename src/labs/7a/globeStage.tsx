import { useEffect, useMemo, useRef, useState } from 'react';
import {
  geoDistance,
  geoGraticule10,
  geoOrthographic,
  geoPath,
  type GeoPermissibleObjects,
} from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import land110m from 'world-atlas/land-110m.json';
import './globe.css';

const VIEW_W = 620;
const VIEW_H = 620;
const CX = 310;
const CY = 286;
const BASE_R = 178;
const DEG = Math.PI / 180;

const INK = '#2f261e';
const SOFT = '#6f6150';
const RED = '#b23a38';
const GOLD = '#c98a2e';
const BLUE = '#2b67a3';
const GREEN = '#3d7a4f';

export interface GlobePin {
  readonly lat: number;
  readonly lon: number;
  readonly name?: string;
}

export interface GlobeCam {
  readonly lam: number;
  readonly k: number;
  readonly cy: number;
  readonly desk: number;
}

export interface GlobeExtra {
  readonly lat: number;
  readonly lon: number;
  readonly special: boolean;
  readonly bands: boolean;
  readonly hemi: boolean;
  readonly angles: boolean;
  readonly splitNS: boolean;
  readonly splitEW: boolean;
  readonly latAngle: boolean;
  readonly lonAngle: boolean;
  readonly pin: GlobePin | null;
  readonly chal: number;
  readonly chalShow: boolean;
  readonly cam: GlobeCam;
}

interface GlobeStageProps {
  readonly extra: GlobeExtra;
  readonly step: number;
  readonly view: string;
  readonly spin: boolean;
  readonly paused: boolean;
  readonly challengeTarget?: GlobePin | null;
  readonly onRotate: (lam: number) => void;
  readonly onZoom: (k: number) => void;
  readonly onTap: (lon: number, lat: number) => void;
}

const topology = land110m as unknown as Topology<{ land: GeometryCollection }>;
const landFeature = feature(topology, topology.objects.land) as unknown as GeoPermissibleObjects;

const latCircle = (lat: number) => ({
  type: 'LineString' as const,
  coordinates: Array.from({ length: 181 }, (_, index) => [-180 + index * 2, lat] as [number, number]),
});

const lonCircle = (lon: number) => ({
  type: 'LineString' as const,
  coordinates: Array.from({ length: 91 }, (_, index) => [lon, -90 + index * 2] as [number, number]),
});

const bandPolygon = (lat0: number, lat1: number) => ({
  type: 'Polygon' as const,
  coordinates: [
    [
      ...Array.from({ length: 73 }, (_, index) => [-180 + index * 5, lat0] as [number, number]),
      ...Array.from({ length: 73 }, (_, index) => [180 - index * 5, lat1] as [number, number]),
      [-180, lat0] as [number, number],
    ],
  ],
});

const hemiPolygon = {
  type: 'Polygon' as const,
  coordinates: [
    [
      [-20, 90],
      [160, 90],
      [160, -90],
      [-20, -90],
      [-20, 90],
    ] as [number, number][],
  ],
};

export function formatLat(lat: number): string {
  if (Math.abs(lat) < 0.05) return '0°';
  return `${Math.abs(lat).toFixed(1)}°${lat > 0 ? 'N' : 'S'}`;
}

export function formatLon(lon: number): string {
  const wrapped = ((((lon + 180) % 360) + 360) % 360) - 180;
  if (Math.abs(wrapped) < 0.05) return '0°';
  if (Math.abs(Math.abs(wrapped) - 180) < 0.05) return '180°';
  return `${Math.abs(wrapped).toFixed(1)}°${wrapped > 0 ? 'E' : 'W'}`;
}

function insideDisk(x: number, y: number, cx: number, cy: number, radius: number): boolean {
  return Math.hypot(x - cx, y - cy) <= radius + 2;
}

export function GlobeStage({
  extra,
  step,
  view,
  spin,
  paused,
  challengeTarget,
  onRotate,
  onZoom,
  onTap,
}: GlobeStageProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{ x: number; y: number; lam: number; moved: boolean } | null>(null);
  const [spinOffset, setSpinOffset] = useState(0);
  const [hover, setHover] = useState<{ lon: number; lat: number; x: number; y: number } | null>(null);

  useEffect(() => {
    if (!spin || paused) return undefined;
    let frame = 0;
    let last = performance.now();
    let acc = 0;
    const tick = (now: number) => {
      const delta = Math.min(64, now - last);
      last = now;
      acc += delta;
      if (acc >= 33) {
        acc = 0;
        setSpinOffset((value) => value + delta * 0.018);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [paused, spin]);

  useEffect(() => {
    setSpinOffset(0);
  }, [extra.cam.lam]);

  const zoom = Math.max(0.72, Math.min(2.15, extra.cam.k || 1));
  const radius = BASE_R * zoom;
  const viewLat = view === 'north' ? 66 : view === 'south' ? -66 : view === 'tilt' ? 24 : 8;
  const centerLat = Math.max(-78, Math.min(78, viewLat + (step === 1 ? extra.lat * 0.38 : step === 3 ? extra.lat * 0.2 : 0)));
  const centerLon = extra.cam.lam + spinOffset;

  const projection = useMemo(
    () =>
      geoOrthographic()
        .translate([CX, CY])
        .scale(radius)
        .rotate([-centerLon, -centerLat])
        .clipAngle(90),
    [centerLat, centerLon, radius],
  );
  const path = useMemo(() => geoPath(projection), [projection]);
  const graticule = useMemo(() => geoGraticule10(), []);

  const project = (lon: number, lat: number): [number, number] | null => {
    const point = projection([lon, lat]);
    return point ? [point[0], point[1]] : null;
  };

  const isVisible = (lon: number, lat: number): boolean =>
    geoDistance([lon, lat], [centerLon, centerLat]) < Math.PI / 2 - 0.025;

  const pin = step === 3 ? extra.pin ?? { lat: 39.9, lon: 116.4, name: '北京' } : null;
  const pinPoint = pin && isVisible(pin.lon, pin.lat) ? project(pin.lon, pin.lat) : null;

  const trajectory = useMemo(() => {
    if (!pin) return null;
    const samples: [number, number][] = [];
    const lonSteps = Math.max(6, Math.round(Math.abs(pin.lon) / 5) + 2);
    for (let index = 0; index <= lonSteps; index += 1) {
      const lon = (pin.lon * index) / lonSteps;
      const point = project(lon, 0);
      if (point) samples.push(point);
    }
    const latSteps = Math.max(6, Math.round(Math.abs(pin.lat) / 4) + 2);
    for (let index = 1; index <= latSteps; index += 1) {
      const lat = (pin.lat * index) / latSteps;
      const point = project(pin.lon, lat);
      if (point) samples.push(point);
    }
    if (samples.length < 2) return null;
    return samples.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  }, [centerLon, centerLat, pin, radius]);

  const targetPoint =
    challengeTarget && extra.chalShow && isVisible(challengeTarget.lon, challengeTarget.lat)
      ? project(challengeTarget.lon, challengeTarget.lat)
      : null;

  const sphere = (
    <>
      <circle cx={CX} cy={CY} r={radius} fill="url(#ge-sea)" stroke={INK} strokeWidth="1.3" />
      <path d={path(landFeature) ?? ''} fill="#d9c9a2" stroke="#6b5a44" strokeWidth="0.85" strokeLinejoin="round" />
      <path d={path(graticule) ?? ''} fill="none" stroke={INK} strokeOpacity="0.2" strokeWidth="0.65" />
    </>
  );

  const splitSphere = extra.splitNS ? (
    <>
      <g clipPath="url(#ge-north-clip)" transform="translate(0 -11)">
        {sphere}
      </g>
      <g clipPath="url(#ge-south-clip)" transform="translate(0 11)">
        {sphere}
      </g>
      <line x1={CX - radius} y1={CY} x2={CX + radius} y2={CY} stroke={RED} strokeWidth="1.1" strokeDasharray="4 4" />
    </>
  ) : extra.splitEW ? (
    <>
      <g clipPath="url(#ge-west-clip)" transform="translate(-11 0)">
        {sphere}
      </g>
      <g clipPath="url(#ge-east-clip)" transform="translate(11 0)">
        {sphere}
      </g>
      <line x1={CX} y1={CY - radius} x2={CX} y2={CY + radius} stroke={BLUE} strokeWidth="1.1" strokeDasharray="4 4" />
    </>
  ) : (
    sphere
  );

  const handlePointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * VIEW_W;
    const y = ((event.clientY - rect.top) / rect.height) * VIEW_H;
    if (!insideDisk(x, y, CX, CY, radius)) return;
    dragRef.current = { x: event.clientX, y: event.clientY, lam: extra.cam.lam, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * VIEW_W;
    const y = ((event.clientY - rect.top) / rect.height) * VIEW_H;
    const drag = dragRef.current;
    if (drag) {
      const dx = event.clientX - drag.x;
      if (Math.abs(dx) > 3) drag.moved = true;
      onRotate(drag.lam + dx * 0.4);
      return;
    }
    if (!insideDisk(x, y, CX, CY, radius)) {
      if (hover) setHover(null);
      return;
    }
    const inverted = projection.invert?.([x, y]);
    if (!inverted) return;
    const [lon, lat] = inverted;
    if (Math.abs(lat) > 90) return;
    setHover({ lon, lat, x, y });
  };

  const handlePointerUp = (event: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || drag.moved) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * VIEW_W;
    const y = ((event.clientY - rect.top) / rect.height) * VIEW_H;
    if (!insideDisk(x, y, CX, CY, radius)) return;
    const inverted = projection.invert?.([x, y]);
    if (!inverted) return;
    const [lon, lat] = inverted;
    if (Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lat) <= 90) onTap(lon, lat);
  };

  const latPoint = project(centerLon, extra.lat);
  const lonPoint = project(extra.lon, 0);

  return (
    <div className={`ge-stage${paused ? ' paused' : ''}`}>
      <div className="ge-legend" aria-label="图例">
        <span><i className="red" />赤道 / 本初子午线</span>
        <span><i className="gold" />回归线 / 极圈</span>
        <span><i className="blue" />经线 / 东西半球</span>
      </div>
      <svg
        ref={svgRef}
        className="ge-svg"
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        role="img"
        aria-label="桌上的地球仪"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
        onPointerLeave={() => {
          dragRef.current = null;
          setHover(null);
        }}
        onWheel={(event) => {
          event.preventDefault();
          onZoom(Math.max(0.72, Math.min(2.15, zoom * Math.exp(-event.deltaY * 0.0011))));
        }}
      >
        <defs>
          <radialGradient id="ge-sea" cx="38%" cy="30%" r="76%">
            <stop offset="0%" stopColor="#e3eff2" />
            <stop offset="58%" stopColor="#bcd6df" />
            <stop offset="100%" stopColor="#7fa5b9" />
          </radialGradient>
          <linearGradient id="ge-brass" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#e3bf72" />
            <stop offset="48%" stopColor="#a9772f" />
            <stop offset="100%" stopColor="#d9ad5b" />
          </linearGradient>
          <linearGradient id="ge-wood" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#a9743f" />
            <stop offset="100%" stopColor="#754921" />
          </linearGradient>
          <clipPath id="ge-north-clip"><rect x="0" y="0" width={VIEW_W} height={CY} /></clipPath>
          <clipPath id="ge-south-clip"><rect x="0" y={CY} width={VIEW_W} height={VIEW_H - CY} /></clipPath>
          <clipPath id="ge-west-clip"><rect x="0" y="0" width={CX} height={VIEW_H} /></clipPath>
          <clipPath id="ge-east-clip"><rect x={CX} y="0" width={VIEW_W - CX} height={VIEW_H} /></clipPath>
          <clipPath id="ge-disk"><circle cx={CX} cy={CY} r={radius} /></clipPath>
          <filter id="ge-soft" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="3" />
          </filter>
        </defs>

        <ellipse cx={CX + 8} cy={CY + radius + 58} rx={radius * 0.58} ry="17" fill="rgba(60,42,22,.16)" filter="url(#ge-soft)" />
        <circle cx={CX} cy={CY} r={radius + 15} fill="none" stroke="url(#ge-brass)" strokeWidth="5" opacity="0.72" />
        <circle cx={CX} cy={CY} r={radius + 10} fill="none" stroke="#7a4f1f" strokeWidth="0.8" opacity="0.45" />

        <g>
          <rect x={CX - 11} y={CY + radius + 12} width="22" height="42" rx="6" fill="url(#ge-wood)" stroke={INK} strokeWidth="0.8" />
          <ellipse cx={CX} cy={CY + radius + 55} rx="58" ry="15" fill="url(#ge-wood)" stroke={INK} strokeWidth="0.9" />
          <ellipse cx={CX} cy={CY + radius + 50} rx="52" ry="11" fill="#b7834b" stroke={INK} strokeWidth="0.5" opacity="0.8" />
          <circle cx={CX} cy={CY + radius + 10} r="7" fill="url(#ge-brass)" stroke={INK} strokeWidth="0.7" />
        </g>

        {extra.bands ? (
          <g clipPath="url(#ge-disk)" opacity="0.9">
            <path d={path(bandPolygon(0, 30)) ?? ''} fill="#b23a38" opacity="0.1" />
            <path d={path(bandPolygon(30, 60)) ?? ''} fill="#2b67a3" opacity="0.09" />
            <path d={path(bandPolygon(60, 90)) ?? ''} fill="#7b4fa0" opacity="0.1" />
            <path d={path(bandPolygon(-30, 0)) ?? ''} fill="#b23a38" opacity="0.1" />
            <path d={path(bandPolygon(-60, -30)) ?? ''} fill="#2b67a3" opacity="0.09" />
            <path d={path(bandPolygon(-90, -60)) ?? ''} fill="#7b4fa0" opacity="0.1" />
          </g>
        ) : null}

        {extra.hemi ? (
          <g clipPath="url(#ge-disk)">
            <path d={path(hemiPolygon) ?? ''} fill="#e5b45a" opacity="0.13" />
            <path d={path(lonCircle(-20)) ?? ''} fill="none" stroke={RED} strokeWidth="1.2" strokeDasharray="5 4" />
            <path d={path(lonCircle(160)) ?? ''} fill="none" stroke={RED} strokeWidth="1.2" strokeDasharray="5 4" />
          </g>
        ) : null}

        {splitSphere}
        <circle cx={CX} cy={CY} r={radius} fill="none" stroke={INK} strokeWidth="1.1" />

        <g clipPath="url(#ge-disk)">
          {extra.special ? (
            <>
              <path d={path(latCircle(23.44)) ?? ''} fill="none" stroke={GOLD} strokeWidth="1.25" strokeDasharray="5 4" />
              <path d={path(latCircle(-23.44)) ?? ''} fill="none" stroke={GOLD} strokeWidth="1.25" strokeDasharray="5 4" />
              <path d={path(latCircle(66.56)) ?? ''} fill="none" stroke={BLUE} strokeWidth="1.1" strokeDasharray="3 3" />
              <path d={path(latCircle(-66.56)) ?? ''} fill="none" stroke={BLUE} strokeWidth="1.1" strokeDasharray="3 3" />
            </>
          ) : null}
          <path d={path(latCircle(0)) ?? ''} fill="none" stroke={RED} strokeWidth={step === 1 ? 1.7 : 1.2} />
          <path d={path(lonCircle(0)) ?? ''} fill="none" stroke={RED} strokeWidth={step === 2 ? 1.7 : 1} />
          <path d={path(lonCircle(180)) ?? ''} fill="none" stroke={RED} strokeWidth="0.9" strokeDasharray="5 4" />
        </g>

        {step === 1 && latPoint ? (
          <g>
            <path d={path(latCircle(extra.lat)) ?? ''} fill="none" stroke={RED} strokeWidth="3" />
            <line x1={CX} y1={CY} x2={latPoint[0]} y2={latPoint[1]} stroke={RED} strokeWidth="1.1" strokeDasharray="3 3" />
            <circle cx={latPoint[0]} cy={latPoint[1]} r="4.5" fill={RED} stroke="#fffdf6" strokeWidth="1.2" />
          </g>
        ) : null}

        {step === 2 && lonPoint ? (
          <g>
            <path d={path(lonCircle(extra.lon)) ?? ''} fill="none" stroke={BLUE} strokeWidth="3" />
            <line x1={CX} y1={CY} x2={lonPoint[0]} y2={lonPoint[1]} stroke={BLUE} strokeWidth="1.1" strokeDasharray="3 3" />
            <circle cx={lonPoint[0]} cy={lonPoint[1]} r="4.5" fill={BLUE} stroke="#fffdf6" strokeWidth="1.2" />
          </g>
        ) : null}

        {extra.latAngle && latPoint ? (
          <g>
            <path
              d={`M${CX + 58},${CY} A58,58 0 0 ${extra.lat >= 0 ? 0 : 1} ${CX + 58 * Math.cos(extra.lat * DEG)},${CY + 58 * Math.sin(-extra.lat * DEG)}`}
              fill="none"
              stroke={RED}
              strokeWidth="1.5"
            />
            <text x={CX + 68} y={CY - 16} className="ge-svg-label" fill={RED} fontSize="12">
              纬度 {Math.abs(extra.lat).toFixed(0)}°
            </text>
          </g>
        ) : null}

        {extra.lonAngle && lonPoint ? (
          <g>
            <path
              d={`M${CX + 62},${CY} A62,62 0 0 ${extra.lon >= 0 ? 0 : 1} ${CX + 62 * Math.cos(extra.lon * DEG)},${CY - 62 * Math.sin(extra.lon * DEG)}`}
              fill="none"
              stroke={BLUE}
              strokeWidth="1.5"
            />
            <text x={CX + 72} y={CY + 24} className="ge-svg-label" fill={BLUE} fontSize="12">
              经度 {Math.abs(extra.lon).toFixed(0)}°
            </text>
          </g>
        ) : null}

        <g className="ge-axis" transform={`rotate(-23.5 ${CX} ${CY})`}>
          <line x1={CX} y1={CY - radius - 34} x2={CX} y2={CY + radius + 30} stroke={INK} strokeWidth="1.3" strokeDasharray="7 5" />
          <circle cx={CX} cy={CY - radius - 34} r="4.5" fill="#fffdf6" stroke={INK} strokeWidth="1" />
          <circle cx={CX} cy={CY + radius + 30} r="4.5" fill="#fffdf6" stroke={INK} strokeWidth="1" />
          <text x={CX + 10} y={CY - radius - 36} fontSize="13" fill={INK} className="ge-svg-label">N</text>
          <text x={CX + 10} y={CY + radius + 38} fontSize="13" fill={INK} className="ge-svg-label">S</text>
        </g>

        {step === 0 ? (
          <g>
            <path
              d={`M${CX - 70},${CY + radius + 2} A${radius + 18},${radius + 18} 0 0 0 ${CX + 28},${CY + radius + 42}`}
              fill="none"
              stroke={RED}
              strokeWidth="2"
              strokeDasharray="6 4"
            />
            <path d={`M${CX + 28},${CY + radius + 42} l-14,-1 l6,-11 z`} fill={RED} />
            <text x={CX - 98} y={CY + radius + 56} fontSize="12.5" fill={RED} className="ge-svg-label">
              自西向东
            </text>
            {extra.angles ? (
              <>
                <path d={`M${CX - radius - 34},${CY} A${radius + 34},${radius + 34} 0 0 1 ${CX - 20},${CY - radius - 20}`} fill="none" stroke={GOLD} strokeWidth="1.6" />
                <text x={CX - 118} y={CY - 54} fontSize="12.5" fill={GOLD} className="ge-svg-label">23.5°</text>
                <path d={`M${CX - radius - 20},${CY + 44} L${CX - radius + 46},${CY + 44}`} stroke={SOFT} strokeWidth="1" strokeDasharray="4 3" />
                <text x={CX - radius - 8} y={CY + 64} fontSize="12" fill={SOFT} className="ge-svg-label">水平面</text>
              </>
            ) : null}
          </g>
        ) : null}

        {step === 3 ? (
          <g clipPath="url(#ge-disk)">
            {trajectory ? (
              <>
                <path d={trajectory} fill="none" stroke={RED} strokeWidth="1.5" strokeDasharray="5 4" opacity="0.75" />
                <circle key={`${pin?.lon}-${pin?.lat}`} r="4.2" fill={RED} stroke="#fffdf6" strokeWidth="1">
                  <animateMotion dur="1.35s" path={trajectory} fill="freeze" repeatCount="1" />
                </circle>
              </>
            ) : null}
          </g>
        ) : null}

        {targetPoint ? (
          <g>
            <circle cx={targetPoint[0]} cy={targetPoint[1]} r="17" fill="none" stroke={GREEN} strokeWidth="1.8">
              <animate attributeName="r" values="10;19;10" dur="1.8s" repeatCount="indefinite" />
              <animate attributeName="opacity" values="0.9;0.2;0.9" dur="1.8s" repeatCount="indefinite" />
            </circle>
            <circle cx={targetPoint[0]} cy={targetPoint[1]} r="7" fill="none" stroke={GREEN} strokeWidth="1.6" />
          </g>
        ) : null}

        {pinPoint ? (
          <g transform={`translate(${pinPoint[0]} ${pinPoint[1]})`} className="ge-pin">
            <path d="M0,0 C-9,-13 -8,-25 0,-28 C8,-25 9,-13 0,0 Z" fill={RED} stroke={INK} strokeWidth="1" />
            <circle cx="0" cy="-19" r="3.5" fill="#fffdf6" stroke={INK} strokeWidth="0.8" />
            <rect x="10" y="-27" width={Math.max(64, (pin?.name?.length ?? 2) * 13 + 58)} height="20" rx="10" fill="#fffdf6" stroke={INK} strokeWidth="0.7" opacity="0.96" />
            <text x="18" y="-13" fontSize="11" fill={INK} className="ge-svg-label">
              {pin?.name ? `${pin.name} ` : ''}{formatLat(pin?.lat ?? 0)}，{formatLon(pin?.lon ?? 0)}
            </text>
          </g>
        ) : null}

        {hover && !dragRef.current ? (
          <g pointerEvents="none">
            <line x1={hover.x} y1={CY - radius} x2={hover.x} y2={CY + radius} stroke={INK} strokeWidth="0.6" strokeDasharray="3 3" opacity="0.45" />
            <line x1={CX - radius} y1={hover.y} x2={CX + radius} y2={hover.y} stroke={INK} strokeWidth="0.6" strokeDasharray="3 3" opacity="0.45" />
            <circle cx={hover.x} cy={hover.y} r="3.4" fill={INK} stroke="#fffdf6" strokeWidth="1" />
            <g transform={`translate(${Math.min(hover.x + 12, VIEW_W - 150)} ${Math.max(hover.y - 32, 16)})`}>
              <rect width="136" height="24" rx="12" fill="#fffdf6" stroke={INK} strokeWidth="0.7" opacity="0.96" />
              <text x="68" y="16" textAnchor="middle" fontSize="11.5" fill={INK} className="ge-svg-label">
                {formatLat(hover.lat)} · {formatLon(hover.lon)}
              </text>
            </g>
          </g>
        ) : null}
      </svg>

      <div className="ge-hud">
        {step === 0 ? (
          <div className="ge-stats">
            <span><b>6371</b><small>km 平均半径</small></span>
            <span><b>4 万</b><small>km 赤道周长</small></span>
            <span><b>5.1 亿</b><small>km² 表面积</small></span>
          </div>
        ) : null}
        {step === 1 ? (
          <div className="ge-chip">
            <b>纬线圈长度</b>
            <span>
              ≈ 赤道 × {Math.max(0, Math.cos(extra.lat * DEG)).toFixed(2)}
              {Math.abs(Math.abs(extra.lat) - 60) < 2 ? '（60° 约为赤道一半）' : ''}
            </span>
          </div>
        ) : null}
        {step === 2 ? (
          <div className="ge-chip">
            <b>经度差 15° = 时间差 1 小时</b>
            <span>本初子午线 0° · 180° 经线在同一条经线圈上</span>
          </div>
        ) : null}
        {step === 3 ? (
          <div className="ge-chip">
            <b>当前图钉</b>
            <span>{formatLat(pin?.lat ?? 0)} · {formatLon(pin?.lon ?? 0)}</span>
          </div>
        ) : null}
      </div>
      <div className="ge-readout" aria-live="polite">
        <span>纬度 <b>{formatLat(extra.lat)}</b></span>
        <span>经度 <b>{formatLon(extra.lon)}</b></span>
      </div>
    </div>
  );
}
