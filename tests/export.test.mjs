import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCropRect, resolveExportScale } from '../dist/commands/export.js';

test('parseCropRect parses valid crop value', () => {
  const rect = parseCropRect('0,10,800,120');
  assert.deepEqual(rect, { x: 0, y: 10, width: 800, height: 120 });
});

test('parseCropRect rejects invalid formats', () => {
  assert.throws(() => parseCropRect('0,10,800'));
  assert.throws(() => parseCropRect('0,10,a,120'));
  assert.throws(() => parseCropRect('0,10,0,120'));
});

test('export accepts any scale Figma renders and rejects the rest', () => {
  assert.equal(resolveExportScale(undefined, false), 2, 'default is 2x');
  assert.equal(resolveExportScale(undefined, true), 3, 'retina default is 3x');
  assert.equal(resolveExportScale(0.01, false), 0.01, 'Figma minimum');
  assert.equal(resolveExportScale(4, false), 4, 'Figma maximum');
  assert.throws(() => resolveExportScale(0.009, false), 'below Figma minimum');
  assert.throws(() => resolveExportScale(4.01, false), 'above Figma maximum');
  assert.throws(() => resolveExportScale(Number.NaN, false), 'not a number');
});
