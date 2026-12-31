import { parseFileKey, postComment } from '../api.js';
import { normalizeNodeId } from '../utils/nodes.js';

interface CommentOptions {
  message: string;
  nodeId?: string;
  replyTo?: string;
}

export async function sendComment(fileKeyOrUrl: string, { message, nodeId, replyTo }: CommentOptions): Promise<void> {
  if (!message.trim()) throw new Error('--message cannot be blank.');
  if (nodeId !== undefined && !nodeId.trim()) throw new Error('--node-id cannot be blank.');
  if (replyTo !== undefined && !replyTo.trim()) throw new Error('--reply-to cannot be blank.');
  if (nodeId && replyTo) throw new Error('Use either --node-id or --reply-to, not both.');

  const comment = await postComment(parseFileKey(fileKeyOrUrl), {
    message,
    comment_id: replyTo?.trim(),
    client_meta: nodeId ? { node_id: normalizeNodeId(nodeId), node_offset: { x: 0, y: 0 } } : undefined,
  });
  console.log(`Posted comment ${comment.id}`);
}
