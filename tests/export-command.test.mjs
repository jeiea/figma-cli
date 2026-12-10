import test from 'node:test';
import assert from 'node:assert/strict';
import { exportAssets } from '../dist/commands/export.js';
import { makeTempDir, useFakeFigma } from './support/fake-figma.mjs';

const fileKey = 'FILEKEY123456';

test('export renders a small preview when asked for a scale below 1', async (t) => {
  const figma = useFakeFigma(t);

  await exportAssets(fileKey, { nodeIds: '3-1', scale: 0.5, output: makeTempDir() });

  assert.equal(figma.imageRequests()[0].searchParams.get('scale'), '0.5');
});
