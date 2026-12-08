import { describe, expect, it } from 'vitest';
import { allPages } from '@/data/catalog';
import { hasLab, labSlugs } from '@/labs/registry';
import { getImplementedSceneSlugs, hasScene, scene3dStubSlugs } from './registry';

describe('全站 65 课与 60 3D 场景注册表收口', () => {
  it('65 课全部存在独立 Lab 入口，且与目录一一对应', () => {
    expect(allPages).toHaveLength(65);
    expect(labSlugs).toHaveLength(65);
    for (const page of allPages) {
      expect(hasLab(page.slug)).toBe(true);
    }
  });

  it('getImplementedSceneSlugs() 收口为全部 60/60 个非占位 3D 场景', () => {
    const expected3d = allPages.filter((page) => page.has3d).map((page) => page.slug);
    const pure2d = allPages.filter((page) => !page.has3d).map((page) => page.slug);
    const implemented = getImplementedSceneSlugs();

    expect(expected3d).toHaveLength(60);
    expect(pure2d).toEqual(['shape', 'scale', 'legend', 'profile', 'mapchoice']);
    expect(implemented).toHaveLength(60);
    expect(new Set(implemented)).toEqual(new Set(expected3d));
    expect(scene3dStubSlugs).toHaveLength(0);

    for (const slug of expected3d) {
      expect(hasScene(slug)).toBe(true);
    }
    for (const slug of pure2d) {
      expect(hasScene(slug)).toBe(false);
    }
  });
});
