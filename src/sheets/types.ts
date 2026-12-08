export interface SheetEntry {
  readonly id: string;
  readonly fn: (...args: unknown[]) => string;
}
