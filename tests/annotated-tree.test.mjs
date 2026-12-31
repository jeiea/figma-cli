import test from 'node:test';
import assert from 'node:assert/strict';
import { renderAnnotatedTree } from '../dist/commands/annotated-tree.js';
import { printNodeTree } from '../dist/commands/tree.js';
import { useFakeFigma } from './support/fake-figma.mjs';

const file = 'FILEKEY123456';

test('a single branch download produces a Markdown tree', async (t) => {
  const figma = useFakeFigma(t);

  await printNodeTree(file, { annotated: true, nodeId: '2-1' });

  assert.deepEqual(figma.requests.map(url => url.searchParams.get('ids')), ['2:1']);
  assert.equal(figma.logs.join('\n'), [
    '# Figma Annotated Tree',
    '',
    'source: FILEKEY123456',
    'root: `2:1` Frame `FRAME`',
    'page: Page A',
    'path: Document > Page A > Frame',
    '',
    '```txt',
    '2:1 Frame FRAME',
    '  size 100x50',
    '  paint bg #ffffff',
    '  3:1 Title TEXT',
    '    text "hello"',
    '```',
  ].join('\n'));
});

test('invalid annotations fail before downloading a file', async (t) => {
  const figma = useFakeFigma(t);

  await assert.rejects(printNodeTree(file, { annotated: true }), /--node-id/);
  await assert.rejects(printNodeTree(file, { annotated: true, nodeId: '2:1', textLength: 9 }), /--text-length/);
  assert.equal(figma.requests.length, 0);
});

const black = [{ type: 'SOLID', color: { r: 0, g: 0, b: 0, a: 1 } }];
const frame = { id: '2:1', name: 'Frame', type: 'FRAME', fills: black };

test('deep text shares styles and shows changed spacing', () => {
  const title = {
    id: '5:1', name: 'Title', type: 'TEXT', characters: 'hello\nworld', fills: black,
    style: { fontFamily: 'Inter', fontWeight: 700, fontSize: 20, lineHeightPx: 28, letterSpacing: 1 },
  };
  const row = {
    ...frame, id: '4:1', layoutMode: 'HORIZONTAL', itemSpacing: 8, paddingLeft: 4,
    children: [title, { ...title, id: '5:2', characters: 'Copy' }],
  };
  const root = { ...frame, children: [{ ...frame, id: '3:1', children: [row] }] };

  const report = renderAnnotatedTree(root, { source: file, textLength: 10 });

  assert.equal(report.match(/paint bg/g).length, 1, 'inherited paint is not repeated');
  assert.match(report, /layout HORIZONTAL\n +space gap 8px, padding 0px 0px 0px 4px/);
  assert.match(report, /text \[T1\] "hello wor…"/);
  assert.match(report, /text \[T1\] "Copy"/);
  assert.equal(report.split('## Text Styles\n\n')[1], '- [T1] Inter 700 20px/28px ls 1px fill #000000');
});

test('vector icons collapse without hiding text badges', () => {
  const icon = {
    id: '3:1', name: 'Alert', type: 'INSTANCE', absoluteBoundingBox: { width: 18, height: 18 },
    children: [
      { id: '4:1', name: 'Union', type: 'BOOLEAN_OPERATION', fills: black },
      { id: '4:2', name: 'Ring', type: 'ELLIPSE', strokes: black },
    ],
  };
  const badge = { ...icon, id: '3:2', children: [{ id: '4:3', type: 'TEXT', name: 'Count', characters: '2' }] };

  const report = renderAnnotatedTree({ ...frame, children: [icon, badge] }, { source: file });

  assert.match(report, /3:1 Alert INSTANCE\n +size 18x18\n +asset svg\/icon\n +paint colors #000000\n/);
  assert.doesNotMatch(report, /Union|Ring/);
  assert.match(report, /text "2"/);
});
