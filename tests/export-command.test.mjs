import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { exportAssets } from '../dist/commands/export.js';
import { makeTempDir, renderAll, useFakeFigma } from './support/fake-figma.mjs';

const fileKey = 'FILEKEY123456';

test('export renders a small preview when asked for a scale below 1', async (t) => {
  const figma = useFakeFigma(t);

  await exportAssets(fileKey, { nodeIds: '3-1', scale: 0.5, output: makeTempDir() });

  assert.equal(figma.imageRequests()[0].searchParams.get('scale'), '0.5');
});

test('export tells where each saved file is so it can be opened directly', async (t) => {
  const figma = useFakeFigma(t);
  const cwd = realpathSync(makeTempDir());
  const previousCwd = process.cwd();
  process.chdir(cwd);
  t.after(() => process.chdir(previousCwd));

  await exportAssets(fileKey, { nodeIds: '3-1' });

  const savedPath = join(cwd, 'figma-exports', '3-1.png');
  assert.ok(existsSync(savedPath), 'saved under the default output folder');
  assert.ok(figma.logs.some((line) => line.includes(savedPath)), 'log names the absolute path');
});

const fiftyOneIds = Array.from({ length: 51 }, (_, i) => `10:${i + 1}`);

const incompleteExports = [
  {
    situation: 'no chosen node renders',
    options: { nodeIds: '3-1' },
    render: (ids) => Object.fromEntries(ids.map((id) => [id, null])),
    saved: 0,
  },
  {
    situation: 'one of the chosen nodes does not render',
    options: { nodeIds: '3-1,4-1' },
    render: (ids) => ({ ...renderAll(ids), '4:1': null }),
    saved: 1,
  },
  {
    situation: 'a later render batch fails',
    options: { nodeIds: fiftyOneIds.join(',') },
    render: (ids) => (ids.includes('10:51') ? undefined : renderAll(ids)),
    saved: 50,
  },
  {
    situation: 'the file has no components to export',
    options: { components: true },
    saved: 0,
  },
];

for (const { situation, options, render, saved } of incompleteExports) {
  test(`export fails when ${situation}`, async (t) => {
    useFakeFigma(t, render ? { render } : {});
    const output = makeTempDir();

    await assert.rejects(exportAssets(fileKey, { ...options, output }));

    assert.equal(readdirSync(output).length, saved, 'renderable nodes are still saved');
  });
}

for (const nodeIds of ['', ',']) {
  test(`export with node IDs "${nodeIds}" fails before calling Figma`, async (t) => {
    const figma = useFakeFigma(t);

    await assert.rejects(exportAssets(fileKey, { nodeIds, output: makeTempDir() }));

    assert.deepEqual(figma.requests, [], 'no request');
  });
}
