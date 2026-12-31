import test from 'node:test';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { sendComment } from '../dist/commands/comment.js';
import { useFakeFigma } from './support/fake-figma.mjs';

const file = 'https://www.figma.com/design/FILEKEY123456/Login';
const message = 'First line\nSecond line';

for (const [name, options, target] of [
  ['a file comment', {}, {}],
  ['a comment pinned to a node', { nodeId: '2-1' }, { client_meta: { node_id: '2:1', node_offset: { x: 0, y: 0 } } }],
  ['a reply to the root comment', { replyTo: '42' }, { comment_id: '42' }],
]) {
  test(`comment posts ${name}`, async (t) => {
    const figma = useFakeFigma(t);

    await sendComment(file, { message, ...options });

    assert.deepEqual(figma.posts, [{ file: '/v1/files/FILEKEY123456/comments', body: { message, ...target } }]);
    assert.match(figma.logs.join(''), /12345/, 'shows the new comment ID');
  });
}

test('a branch link posts to the branch, not the main file', async (t) => {
  const figma = useFakeFigma(t);

  await sendComment('https://www.figma.com/design/FILEKEY123456/branch/BRANCHKEY9999/Login', { message });

  assert.equal(figma.posts[0].file, '/v1/files/BRANCHKEY9999/comments');
});

test('unquoted text cannot post only the first word', () => {
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', `
    process.env.FIGMA_TOKEN = 'test-token';
    globalThis.fetch = () => process.exit(2);
    process.argv = ['node', 'fig', 'comment', 'FILEKEY123456', '-m', 'first', 'second'];
    await import('./dist/cli.js');
  `], { encoding: 'utf8' });

  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /too many arguments/);
});

test('comment refuses empty input or conflicting targets', async (t) => {
  const figma = useFakeFigma(t);

  for (const options of [{ message: ' ' }, { nodeId: '' }, { replyTo: ' ' }, { nodeId: '2:1', replyTo: '42' }]) {
    await assert.rejects(sendComment(file, { message, ...options }), /--message|--node-id|--reply-to/);
  }

  assert.equal(figma.requests.length, 0);
});

test('comment tells which permission is missing', async (t) => {
  const figma = useFakeFigma(t, { postResponse: new Response('access denied', { status: 403 }) });

  await assert.rejects(sendComment('FILEKEY123456', { message }), /403.*access denied.*file_comments:write/s);
  assert.equal(figma.requests.length, 1, 'posting must not be retried');
});
