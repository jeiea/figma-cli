import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { printNodeTree } from '../dist/commands/tree.js';
import { inspectNode } from '../dist/commands/inspect.js';
import { getNodeStyles } from '../dist/commands/styles.js';
import { getNodeColors } from '../dist/commands/colors.js';
import { exportAssets } from '../dist/commands/export.js';
import { makeTempDir, useFakeFigma } from './support/fake-figma.mjs';

const fileKey = 'FILEKEY123456';

const nodeCommands = [
  ['tree', ['3:1'], () => printNodeTree(fileKey, { nodeId: '3-1', format: 'json' })],
  ['inspect', ['3:1'], () => inspectNode(fileKey, { nodeId: '3-1', format: 'json' })],
  ['styles', ['2:1', '3:1'], () => getNodeStyles(fileKey, { nodeIds: '3-1,2:1', format: 'json' })],
  ['colors', ['3:1'], () => getNodeColors(fileKey, { nodeId: '3-1', format: 'json' })],
];

for (const [name, expectedIds, run] of nodeCommands) {
  test(`${name} on nodes in a large file downloads only their branches`, async (t) => {
    const figma = useFakeFigma(t);

    await run();

    const requestedIds = figma.fileRequests().map((url) => url.searchParams.get('ids')?.split(',').sort());
    assert.deepEqual(requestedIds, [expectedIds], 'one file request scoped to exactly the given nodes');
  });
}

test('tree and inspect of a node still show where it sits in the file', async (t) => {
  const figma = useFakeFigma(t);

  await printNodeTree(fileKey, { nodeId: '3-1', format: 'json' });
  await inspectNode(fileKey, { nodeId: '3-1', format: 'json' });

  const [tree, inspect] = figma.logs.map((line) => JSON.parse(line));
  for (const result of [tree, inspect]) {
    assert.deepEqual(result.ancestors.map((node) => node.id), ['0:0', '1:1', '2:1']);
    assert.equal(result.page, 'Page A');
    assert.equal(result.parentId, '2:1');
  }
});

test('exporting chosen nodes renders them without downloading the file', async (t) => {
  const figma = useFakeFigma(t);

  await exportAssets(fileKey, { nodeIds: '3-1', output: makeTempDir() });

  assert.deepEqual(figma.fileRequests(), [], 'no file request');
  assert.equal(figma.imageRequests().length, 1);
});

test('exporting all frames still reads the file to find them', async (t) => {
  const figma = useFakeFigma(t);

  await exportAssets(fileKey, { frames: true, output: makeTempDir() });

  assert.equal(figma.fileRequests().length, 1);
  assert.equal(figma.fileRequests()[0].searchParams.get('ids'), null, 'frames need the whole file');
});

test('exporting without a selection saves each top-level frame', async (t) => {
  useFakeFigma(t);
  const output = makeTempDir();

  await exportAssets(fileKey, { output });

  assert.deepEqual(readdirSync(output), ['frame.png']);
});
