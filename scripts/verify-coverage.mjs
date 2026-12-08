import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const catalog = fs.readFileSync(path.join(root, 'src/data/catalog.ts'), 'utf8');
const labRegistry = fs.readFileSync(path.join(root, 'src/labs/registry.ts'), 'utf8');
const sceneRegistry = fs.readFileSync(path.join(root, 'src/scenes3d/registry.ts'), 'utf8');

const pages = [...catalog.matchAll(/slug:\s*"([a-z0-9]+)"/g)].map((m) => m[1]);
const has3d = [...catalog.matchAll(/has3d:\s*(true|false)/g)].map((m) => m[1] === 'true');
const sceneSlugs = pages.filter((_, i) => has3d[i]);
const labEntries = [...labRegistry.matchAll(/^\s{2}([a-z0-9]+): \(\) => import/gm)].map((m) => m[1]);
const sceneEntries = [...sceneRegistry.matchAll(/^\s{2}([a-z0-9]+): \(\) => import/gm)].map((m) => m[1]);

const bookCounts = { '7a': 0, '7b': 0, '8a': 0, '8b': 0 };
for (const [, id] of catalog.matchAll(/bookId: "(7a|7b|8a|8b)"/g)) bookCounts[id] += 1;

const problems = [];
const report = (label, ok, detail) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) problems.push(label);
};

const unique = new Set(pages);
report('65 实验页', pages.length === 65 && unique.size === 65, `${pages.length} 页 / ${unique.size} 唯一 slug`);
report('60 个 3D 实验', sceneSlugs.length === 60, `${sceneSlugs.length} 个`);
report('65 个 Lab 模块入口', labEntries.length === 65, `${labEntries.length} 条`);
report('60 个 3D 场景入口', sceneEntries.length === 60, `${sceneEntries.length} 条`);
report(
  '四册课数 22/14/15/14',
  bookCounts['7a'] === 22 && bookCounts['7b'] === 14 && bookCounts['8a'] === 15 && bookCounts['8b'] === 14,
  JSON.stringify(bookCounts),
);

const missingLabs = pages.filter((slug) => !labEntries.includes(slug));
const missingScenes = sceneSlugs.filter((slug) => !sceneEntries.includes(slug));
const extraLabs = labEntries.filter((slug) => !pages.includes(slug));
const extraScenes = sceneEntries.filter((slug) => !sceneSlugs.includes(slug));
report('目录 slug 全部有 Lab 模块', missingLabs.length === 0, missingLabs.join(', ') || '无缺失');
report('全部 3D slug 都有场景入口', missingScenes.length === 0, missingScenes.join(', ') || '无缺失');
report('Lab 模块无多余 slug', extraLabs.length === 0, extraLabs.join(', ') || '无多余');
report('场景入口无多余 slug', extraScenes.length === 0, extraScenes.join(', ') || '无多余');

const implementedBlock = sceneRegistry.match(/IMPLEMENTED_SCENE_SLUGS\s*=\s*\[([\s\S]*?)\]/);
const implementedSlugs = implementedBlock
  ? [...implementedBlock[1].matchAll(/'([a-z0-9]+)'/g)].map((m) => m[1])
  : [];
const missingImplemented = sceneSlugs.filter((slug) => !implementedSlugs.includes(slug));
const extraImplemented = implementedSlugs.filter((slug) => !sceneSlugs.includes(slug));
report(
  'getImplementedSceneSlugs() 收口 60/60',
  implementedSlugs.length === 60 && missingImplemented.length === 0 && extraImplemented.length === 0,
  `${implementedSlugs.length} 条${missingImplemented.length ? `，缺: ${missingImplemented.join(', ')}` : ''}`,
);

const books = ['7a', '7b', '8a', '8b'];
const genericHits = [];
const stubHits = [];
for (const slug of pages) {
  const dir = books.find((book) => fs.existsSync(path.join(root, 'src/labs', book, `${slug}.tsx`)));
  if (!dir) {
    report(`Lab 文件 ${slug}.tsx`, false, '缺失');
    continue;
  }
  const src = fs.readFileSync(path.join(root, 'src/labs', dir, `${slug}.tsx`), 'utf8');
  if (/\b(?:GenericLab|GenericStage)\b/.test(src)) genericHits.push(`${dir}/${slug}.tsx`);
}
for (const slug of sceneSlugs) {
  const dir = books.find((book) => fs.existsSync(path.join(root, 'src/scenes3d', book, `${slug}.ts`)));
  if (!dir) {
    report(`场景文件 ${slug}.ts`, false, '缺失');
    continue;
  }
  const src = fs.readFileSync(path.join(root, 'src/scenes3d', dir, `${slug}.ts`), 'utf8');
  if (/\b(?:stubScene|createStubScene)\b/.test(src)) stubHits.push(`${dir}/${slug}.ts`);
}
report('65 个 Lab 零 GenericLab/GenericStage 残留', genericHits.length === 0, genericHits.join(', ') || '无残留');
report('60 个 3D 场景零 Stub 残留', stubHits.length === 0, stubHits.join(', ') || '无残留');

const catalogSheets = [...catalog.matchAll(/sheet:\s*"([a-z0-9-]+)"/g)].map((m) => m[1]);
const sheetIds = new Set();
for (let i = 1; i <= 8; i += 1) {
  const file = path.join(root, `src/sheets/group${i}.ts`);
  if (!fs.existsSync(file)) continue;
  const src = fs.readFileSync(file, 'utf8');
  for (const [, id] of src.matchAll(/\{\s*id:\s*["']([a-z0-9-]+)["']\s*,\s*cat:/g)) sheetIds.add(id);
}
const missingSheets = catalogSheets.filter((id) => !sheetIds.has(id));
report(
  '65 张手绘书页插图完整覆盖',
  catalogSheets.length === 65 && sheetIds.size === 65 && missingSheets.length === 0,
  `${sheetIds.size} 张${missingSheets.length ? `，缺: ${missingSheets.join(', ')}` : ''}`,
);

if (problems.length > 0) {
  console.error(`\n${problems.length} 项未通过`);
  process.exit(1);
}
console.log('\n全站覆盖检查通过：4 册 65 实验（0 GenericLab）+ 60/60 个非占位 3D 场景 + 65 张手绘插图。');
