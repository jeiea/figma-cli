import chalk from 'chalk';
import { findNodePath, normalizeNodeId } from '../utils/nodes.js';
import { getComments, getFile, getFileNodes, parseFileKey, FigmaComment, FigmaNode } from '../api.js';

interface CommentsOptions {
  format?: 'json' | 'text';
  unresolved?: boolean;
  limit?: string;
  nodeId?: string;
  page?: string;
  since?: string;
  until?: string;
  nodePreview?: boolean;
}

interface CommentView {
  id: string;
  message: string;
  author: string;
  createdAt: string;
  resolved: boolean;
  resolvedAt?: string;
  nodeId?: string;
  page?: string;
  nodeTextPreview?: string;
}

function formatDate(isoDate: string): string {
  const date = new Date(isoDate);
  return date.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface CommentNode {
  document: FigmaNode;
  page?: string;
}

function indexCommentNodes(document: FigmaNode, targetId: string): Map<string, CommentNode> {
  const root = findNodePath(document, targetId || document.id);
  if (!root) throw new Error(`Node ${targetId} not found.`);

  const nodes = new Map<string, CommentNode>();
  const walk = (node: FigmaNode, page?: string): void => {
    const pageName = node.type === 'CANVAS' ? node.name || 'Unknown page' : page;
    nodes.set(normalizeNodeId(node.id), { document: node, page: pageName });
    for (const child of node.children ?? []) walk(child, pageName);
  };
  walk(root.node, root.page?.name);
  return nodes;
}

function toCommentView(comment: FigmaComment): CommentView {
  return {
    id: comment.id,
    message: comment.message,
    author: comment.user?.handle || 'unknown',
    createdAt: comment.created_at,
    resolved: Boolean(comment.resolved_at),
    resolvedAt: comment.resolved_at,
    nodeId: comment.client_meta?.node_id,
  };
}

function collectNodeText(node: FigmaNode, out: string[]): void {
  if (node.type === 'TEXT') {
    const text = String(node.characters || '').trim();
    if (text) out.push(text);
  }

  if (!Array.isArray(node.children)) return;
  for (const child of node.children) {
    collectNodeText(child, out);
  }
}

function buildNodeTextPreview(node: FigmaNode, maxLength = 140): string | undefined {
  const parts: string[] = [];
  collectNodeText(node, parts);
  if (parts.length === 0) return undefined;

  const combined = parts.join(' ').replace(/\s+/g, ' ').trim();
  if (!combined) return undefined;
  if (combined.length <= maxLength) return combined;
  return `${combined.slice(0, maxLength - 1)}…`;
}

async function attachNodePreviews(
  comments: CommentView[],
  { fileKey, scope, isJson }: { fileKey: string; scope?: Map<string, CommentNode>; isJson: boolean }
): Promise<CommentView[]> {
  const ids = new Set(comments.flatMap(c => c.nodeId ? [normalizeNodeId(c.nodeId)] : []));
  if (!ids.size) return comments;

  let nodes = scope;
  if (!nodes) {
    const response = await getFileNodes(fileKey, [...ids]).catch((error) => {
      if (!isJson) {
        console.log(chalk.dim(`Skipping node previews: ${error instanceof Error ? error.message : error}`));
      }
      return null;
    });
    if (!response) return comments;
    nodes = new Map(Object.entries(response.nodes));
  }

  const previews = new Map<string, string>();
  for (const id of ids) {
    const node = nodes.get(id)?.document;
    if (!node) continue;
    const preview = buildNodeTextPreview(node);
    if (preview) previews.set(id, preview);
  }

  return comments.map(comment => comment.nodeId
    ? { ...comment, nodeTextPreview: previews.get(normalizeNodeId(comment.nodeId)) }
    : comment);
}

function printComments(comments: CommentView[], fileKey: string, unresolvedOnly: boolean): void {
  const title = unresolvedOnly ? 'Unresolved Comments' : 'Comments';
  console.log(chalk.bold(`${title} (${comments.length})`));
  console.log(chalk.dim(`File: ${fileKey}`));
  console.log('');

  if (comments.length === 0) {
    console.log(chalk.yellow('No comments found for this filter.'));
    return;
  }

  comments.forEach((comment, index) => {
    const status = comment.resolved ? chalk.green('resolved') : chalk.yellow('open');
    const header = `${index + 1}. ${status} ${chalk.cyan('@' + comment.author)} ${chalk.dim(formatDate(comment.createdAt))}`;
    console.log(header);

    if (comment.nodeId) {
      console.log(`   ${chalk.dim(`node: ${comment.nodeId}`)}`);
    }
    if (comment.page) {
      console.log(`   ${chalk.dim(`page: ${comment.page}`)}`);
    }
    if (comment.nodeTextPreview) {
      console.log(`   ${chalk.dim(`node text: "${comment.nodeTextPreview}"`)}`);
    }

    const lines = comment.message.split('\n').map(line => line.trim()).filter(Boolean);
    if (lines.length === 0) {
      console.log('   (empty)');
    } else {
      lines.forEach(line => console.log(`   ${line}`));
    }

    console.log('');
  });
}

export async function getDesignComments(fileKeyOrUrl: string, options: CommentsOptions): Promise<void> {
  const fileKey = parseFileKey(fileKeyOrUrl);
  const format = options.format || 'text';
  const isJson = format === 'json';
  const unresolvedOnly = Boolean(options.unresolved);
  const parsedLimit = options.limit ? parseInt(options.limit, 10) : NaN;
  const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : 100;
  const targetNodeId = options.nodeId ? normalizeNodeId(options.nodeId) : '';
  const targetPage = options.page?.trim().toLowerCase() || '';
  const includeNodePreview = options.nodePreview !== false;
  const since = options.since ? new Date(options.since) : null;
  const until = options.until ? new Date(options.until) : null;

  if (since && Number.isNaN(since.getTime())) {
    throw new Error(`Invalid --since date: ${options.since}`);
  }
  if (until && Number.isNaN(until.getTime())) {
    throw new Error(`Invalid --until date: ${options.until}`);
  }
  if (since && until && since > until) {
    throw new Error('--since must be earlier than --until');
  }

  if (!isJson) {
    console.log(chalk.dim(`Fetching comments for ${fileKey}...`));
  }

  const response = await getComments(fileKey);
  const allComments = response.comments.map(toCommentView);

  let scope: Map<string, CommentNode> | undefined;
  if (targetNodeId || targetPage) {
    const file = await getFile(fileKey, { nodeIds: targetNodeId ? [targetNodeId] : undefined });
    scope = indexCommentNodes(file.document, targetNodeId);
  }

  let filtered = allComments
    .filter((comment) => !scope || (comment.nodeId && scope.has(normalizeNodeId(comment.nodeId))))
    .map((comment) => targetPage && comment.nodeId
      ? { ...comment, page: scope?.get(normalizeNodeId(comment.nodeId))?.page }
      : comment)
    .filter((comment) => (unresolvedOnly ? !comment.resolved : true))
    .filter((comment) => (targetPage ? (comment.page || '').toLowerCase().includes(targetPage) : true))
    .filter((comment) => (since ? new Date(comment.createdAt) >= since : true))
    .filter((comment) => (until ? new Date(comment.createdAt) <= until : true))
    .slice(0, limit);

  if (includeNodePreview) {
    filtered = await attachNodePreviews(filtered, { fileKey, scope, isJson });
  }

  if (format === 'json') {
    console.log(JSON.stringify({
      fileKey,
      unresolvedOnly,
      nodeId: targetNodeId || undefined,
      page: targetPage || undefined,
      since: since?.toISOString(),
      until: until?.toISOString(),
      includeNodePreview,
      count: filtered.length,
      comments: filtered,
    }, null, 2));
    return;
  }

  printComments(filtered, fileKey, unresolvedOnly);
}
