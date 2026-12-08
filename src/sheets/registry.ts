import type { SheetEntry } from './types';
import { sheetData } from './data';

type SheetGroup = {
  SHEETS: SheetEntry[];
  ICONS: Record<string, string>;
};

const loaders: ReadonlyArray<() => Promise<SheetGroup>> = [
  () => import('./group1') as unknown as Promise<SheetGroup>,
  () => import('./group2') as unknown as Promise<SheetGroup>,
  () => import('./group3') as unknown as Promise<SheetGroup>,
  () => import('./group4') as unknown as Promise<SheetGroup>,
  () => import('./group5') as unknown as Promise<SheetGroup>,
  () => import('./group6') as unknown as Promise<SheetGroup>,
  () => import('./group7') as unknown as Promise<SheetGroup>,
  () => import('./group8') as unknown as Promise<SheetGroup>,
];

const sheetMap = new Map<string, SheetEntry['fn']>();
const iconMap: Record<string, string> = {};
const listeners = new Set<() => void>();
let ready = false;
let loading: Promise<void> | null = null;

function settle(): void {
  ready = true;
  for (const listener of listeners) listener();
}

export function ensureSheets(): Promise<void> {
  if (loading) return loading;
  loading = Promise.all(loaders.map((load) => load()))
    .then((groups) => {
      for (const group of groups) {
        for (const sheet of group.SHEETS) sheetMap.set(sheet.id, sheet.fn);
        Object.assign(iconMap, group.ICONS);
      }
      settle();
    })
    .catch((reason) => {
      console.error('Failed to load hand-drawn sheets', reason);
      settle();
    });
  return loading;
}

export function subscribeSheets(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function sheetsReady(): boolean {
  return ready;
}

export function sheetRenderer(id: string): SheetEntry['fn'] | undefined {
  return sheetMap.get(id);
}

export function renderSheetById(id: string): string | undefined {
  const renderer = sheetMap.get(id);
  return renderer ? renderer(sheetData) : undefined;
}

export function sheetIconMarkup(id: string): string | undefined {
  return iconMap[id];
}

export function sheetIconNames(): string[] {
  return Object.keys(iconMap);
}

export function sheetCount(): number {
  return sheetMap.size;
}
