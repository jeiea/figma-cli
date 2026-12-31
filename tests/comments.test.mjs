import test from 'node:test';
import assert from 'node:assert/strict';
import { getDesignComments } from '../dist/commands/comments.js';
import { sampleDocument, useFakeFigma } from './support/fake-figma.mjs';

const file = 'FILEKEY123456';
const comments = [
  { id: 'ancestor', client_meta: { node_id: '1:1' } },
  { id: 'unattached' },
  { id: 'child', client_meta: { node_id: '3:1' } },
  { id: 'target', client_meta: { node_id: '2:1' } },
];

test('comments on a frame include those on its children', async (t) => {
  const figma = useFakeFigma(t, { comments });

  await getDesignComments(file, { nodeId: '2-1', page: 'Page A', format: 'json', limit: '2' });

  const result = JSON.parse(figma.logs[0]);
  assert.deepEqual(result.comments.map(c => [c.id, c.page, c.nodeTextPreview]), [
    ['child', 'Page A', 'hello'],
    ['target', 'Page A', 'hello'],
  ], 'apply the limit after excluding ancestors and unpinned comments');
  assert.deepEqual(figma.fileRequests().map(url => url.search), ['', '?ids=2%3A1'],
    'fetch comments and only the requested branch, including preview text');
});

test('grandchildren remain when previews are off', async (t) => {
  const figma = useFakeFigma(t, { comments });

  await getDesignComments(file, { nodeId: '1:1', format: 'json', nodePreview: false });

  assert.deepEqual(JSON.parse(figma.logs[0]).comments.map(c => c.id), ['ancestor', 'child', 'target']);
});

test('a page filter uses the page tree for previews', async (t) => {
  const figma = useFakeFigma(t, { comments });

  await getDesignComments(file, { page: 'Page A', format: 'json' });

  const result = JSON.parse(figma.logs[0]);
  assert.deepEqual(result.comments.map(c => c.id), ['ancestor', 'child', 'target']);
  assert.equal(result.comments[1].nodeTextPreview, 'hello');
});

test('unfiltered comments include linked node text', async (t) => {
  const frame = sampleDocument.children[0].children[0];
  const previewResponse = Response.json({ nodes: { '2:1': { document: frame } } });
  const figma = useFakeFigma(t, { comments, previewResponse });

  await getDesignComments(file, { format: 'json' });

  const target = JSON.parse(figma.logs[0]).comments.find(c => c.id === 'target');
  assert.equal(target.nodeTextPreview, 'hello');
});

test('file comments survive an unavailable preview', async (t) => {
  const figma = useFakeFigma(t, { comments, previewResponse: new Response('unavailable', { status: 503 }) });

  await getDesignComments(file, { format: 'json' });

  assert.deepEqual(JSON.parse(figma.logs[0]).comments.map(c => c.id), comments.map(c => c.id));
});

test('a missing node is not an empty comment list', async (t) => {
  useFakeFigma(t, { comments });

  await assert.rejects(getDesignComments(file, { nodeId: '9:9' }), /Node 9:9 not found/);
});
