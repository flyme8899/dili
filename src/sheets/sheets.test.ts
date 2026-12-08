import { describe, expect, it } from 'vitest';
import { books } from '@/data/catalog';
import * as group1 from './group1';
import * as group2 from './group2';
import * as group3 from './group3';
import * as group4 from './group4';
import * as group5 from './group5';
import * as group6 from './group6';
import * as group7 from './group7';
import * as group8 from './group8';
import { sheetData } from './data';

const groups = [group1, group2, group3, group4, group5, group6, group7, group8];

describe('hand-drawn sheets', () => {
  it('covers all 65 catalog sheets exactly once', () => {
    const ids = groups.flatMap((group) => group.SHEETS.map((sheet) => sheet.id));
    expect(new Set(ids).size).toBe(65);
    expect(ids.length).toBe(65);
    const catalogSheets = books.flatMap((book) => book.units.flatMap((unit) => unit.pages.map((page) => page.sheet)));
    expect(new Set(catalogSheets)).toEqual(new Set(ids));
    const icons = Object.assign({}, ...groups.map((group) => group.ICONS));
    for (const book of books) {
      for (const unit of book.units) {
        for (const page of unit.pages) {
          expect(icons[page.icon], `${page.slug}:${page.icon}`).toBeTruthy();
        }
      }
    }
  });

  it('renders every sheet as a non-trivial 400x400 SVG', () => {
    for (const group of groups) {
      for (const sheet of group.SHEETS) {
        const svg = sheet.fn(sheetData);
        expect(svg.startsWith('<svg'), sheet.id).toBe(true);
        expect(svg).toContain('viewBox="0 0 400 400"');
        expect(svg.length, sheet.id).toBeGreaterThan(500);
        expect(svg, sheet.id).not.toContain('undefined');
        expect(svg, sheet.id).not.toContain('NaN');
      }
    }
  });
});
