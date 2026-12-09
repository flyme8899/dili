/**
 * 从本仓库已依赖的 world-atlas/countries-110m 取出国家外环。
 * 只用于把示意色块换成沿国界走的填色，不引入仓库外的地图素材。
 */
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import countries110m from 'world-atlas/countries-110m.json';

export type LonLat = readonly [number, number];

type GeoFeature = {
  id?: string | number;
  geometry: {
    type: string;
    coordinates: number[][][] | number[][][][];
  };
};

const topology = countries110m as unknown as Topology<{ countries: GeometryCollection }>;
const countries = feature(topology, topology.objects.countries) as unknown as { features: GeoFeature[] };

export function countryFeature(id: string): GeoFeature | null {
  return countries.features.find((item) => String(item.id) === id) ?? null;
}

/** 每个多边形的外环（不含湖心岛）。 */
export function countryOuterRings(id: string): LonLat[][] {
  const item = countryFeature(id);
  if (!item) return [];
  const geometry = item.geometry;
  const polygons: number[][][][] =
    geometry.type === 'Polygon'
      ? [geometry.coordinates as number[][][]]
      : geometry.type === 'MultiPolygon'
        ? (geometry.coordinates as number[][][][])
        : [];
  const rings: LonLat[][] = [];
  for (const polygon of polygons) {
    const outer = polygon[0];
    if (outer && outer.length >= 4) rings.push(outer.map((point) => [point[0], point[1]] as LonLat));
  }
  return rings;
}

export function ringsInBox(
  rings: readonly (readonly LonLat[])[],
  box: { lon0: number; lon1: number; lat0: number; lat1: number },
): readonly (readonly LonLat[])[] {
  return rings.filter((ring) => {
    let lon = 0;
    let lat = 0;
    for (const [x, y] of ring) {
      lon += x;
      lat += y;
    }
    lon /= ring.length;
    lat /= ring.length;
    return lon >= box.lon0 && lon <= box.lon1 && lat >= box.lat0 && lat <= box.lat1;
  });
}
