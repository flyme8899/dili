import { feature } from 'topojson-client';
import land110m from 'world-atlas/land-110m.json';

/** 原站传给全部书页绘制函数的共享数据（topojson land → GeoJSON Feature）。 */
export const sheetData = {
  land: feature(
    land110m as unknown as Parameters<typeof feature>[0],
    (land110m as unknown as { objects: { land: Parameters<typeof feature>[1] } }).objects.land,
  ),
};
