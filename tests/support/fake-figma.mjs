import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';

export const sampleDocument = {
  id: '0:0',
  name: 'Document',
  type: 'DOCUMENT',
  children: [
    {
      id: '1:1',
      name: 'Page A',
      type: 'CANVAS',
      children: [
        {
          id: '2:1',
          name: 'Frame',
          type: 'FRAME',
          fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1, a: 1 } }],
          absoluteBoundingBox: { x: 0, y: 0, width: 100, height: 50 },
          children: [
            { id: '3:1', name: 'Title', type: 'TEXT', characters: 'hello' },
          ],
        },
      ],
    },
  ],
};

export function makeTempDir() {
  return mkdtempSync(join(tmpdir(), 'fig-test-'));
}

export function useFakeFigma(t, { render = renderAll, postResponse, comments = [], previewResponse } = {}) {
  const requests = [];
  const posts = [];
  const logs = [];
  const originalFetch = globalThis.fetch;
  const originalToken = process.env.FIGMA_TOKEN;

  process.env.FIGMA_TOKEN = 'test-token';
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    requests.push(url);
    if (init?.method === 'POST') {
      posts.push({ file: url.pathname, body: JSON.parse(init.body) });
      return postResponse ?? Response.json({ id: '12345' });
    }
    if (url.pathname.endsWith('/nodes') && previewResponse) return previewResponse;
    if (url.pathname.endsWith('/comments')) return Response.json({ comments });
    return respond(url, render);
  };
  t.mock.method(console, 'log', (...args) => logs.push(args.join(' ')));
  t.after(() => {
    globalThis.fetch = originalFetch;
    if (originalToken === undefined) delete process.env.FIGMA_TOKEN;
    else process.env.FIGMA_TOKEN = originalToken;
  });

  return {
    requests,
    posts,
    logs,
    fileRequests: () => requests.filter((url) => url.pathname.startsWith('/v1/files/')),
    imageRequests: () => requests.filter((url) => url.pathname.startsWith('/v1/images/')),
  };
}

export function renderAll(ids) {
  return Object.fromEntries(ids.map((id) => [id, `https://images.example/${id}.png`]));
}

function respond(url, render) {
  if (url.hostname === 'images.example') {
    return new Response(PNG.sync.write(new PNG({ width: 2, height: 2 })));
  }
  if (url.pathname.startsWith('/v1/images/')) {
    const images = render(url.searchParams.get('ids').split(','));
    return images ? Response.json({ images }) : new Response('render failed', { status: 500 });
  }
  if (url.pathname.startsWith('/v1/files/')) {
    return Response.json({ name: 'Sample', document: sampleDocument, components: {}, styles: {} });
  }
  return new Response('not found', { status: 404 });
}
