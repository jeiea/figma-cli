import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { exportAssets } from '../dist/commands/export.js';
import { makeTempDir, useFakeFigma } from './support/fake-figma.mjs';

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
