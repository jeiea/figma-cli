import type { FigmaNode } from '../api.js';
import { normalizeNodeId } from '../utils/nodes.js';
import { buildStyleDetails, getResolvedNodeColors, type NodeStyleDetails, type NodeResolvedColors } from './styles.js';

interface ReportOptions {
  source: string;
  page?: string;
  ancestors?: Array<{ name: string }>;
  textLength?: number;
}

type Annotations = Record<string, string>;

export function renderAnnotatedTree(root: FigmaNode, options: ReportOptions): string {
  const { source, page, ancestors, textLength = 120 } = options;
  const lines = [
    '# Figma Annotated Tree', '',
    `source: ${source}`,
    `root: \`${normalizeNodeId(root.id)}\` ${root.name} \`${root.type}\``,
  ];
  if (page) lines.push(`page: ${page.replaceAll('\b', '')}`);
  if (ancestors?.length) {
    const path = ancestors.map(node => node.name.replaceAll('\b', ''));
    lines.push(`path: ${[...path, root.name].join(' > ')}`);
  }

  const styles = new Map<string, string>();
  lines.push('', '```txt');
  visit(root, '', {});
  lines.push('```');
  if (styles.size) {
    lines.push('', '## Text Styles', '');
    for (const [style, id] of styles) lines.push(`- [${id}] ${style}`);
  }
  return lines.join('\n');

  function visit(node: FigmaNode, indent: string, parent: Annotations): void {
    lines.push(`${indent}${normalizeNodeId(node.id)} ${node.name} ${node.type}`);
    const pad = indent + '  ';
    const details = styledTypes.has(node.type) ? buildStyleDetails(node) : undefined;
    const colors = getResolvedNodeColors(node);
    const annotations = describeNode(details, colors);
    for (const [label, value] of Object.entries(annotations)) {
      if (value && value !== parent[label]) lines.push(`${pad}${label} ${value}`);
    }

    if (isIcon(node)) {
      lines.push(`${pad}asset svg/icon`);
      const palette = new Set<string>();
      collectIconColors(node, palette);
      if (palette.size) lines.push(`${pad}paint colors ${[...palette].join(',')}`);
      return;
    }

    if (node.type === 'TEXT' && node.characters?.trim()) {
      const style = textStyle(details?.css ?? {}, colors.fills[0]);
      if (style && !styles.has(style)) styles.set(style, `T${styles.size + 1}`);
      const ref = style ? ` [${styles.get(style)}]` : '';
      const text = node.characters.replace(/\s+/g, ' ').trim();
      const preview = text.length > textLength ? text.slice(0, textLength - 1) + '…' : text;
      lines.push(`${pad}text${ref} "${preview}"`);
    }

    for (const child of node.children ?? []) visit(child, pad, annotations);
  }
}

const styledTypes = new Set(['FRAME', 'GROUP', 'SECTION', 'COMPONENT', 'COMPONENT_SET', 'INSTANCE', 'TEXT']);

function describeNode(details: NodeStyleDetails | undefined, colors: NodeResolvedColors): Annotations {
  const { absoluteBoundingBox: box, css = {}, layout } = details ?? {};
  const sizing = [layout?.layoutSizingHorizontal, layout?.layoutSizingVertical].filter(Boolean).join('/');
  const align = [layout?.primaryAxisAlignItems, layout?.counterAxisAlignItems].filter(Boolean).join('/');
  const bg = css['background-color'];
  const shadow = css['box-shadow'];
  return {
    size: box ? `${Number(box.width.toFixed(3))}x${Number(box.height.toFixed(3))}` : '',
    layout: [layout?.mode, sizing, align && `align ${align}`].filter(Boolean).join(' '),
    space: [css.gap && `gap ${css.gap}`, css.padding && `padding ${css.padding}`].filter(Boolean).join(', '),
    paint: [
      bg && `bg ${bg}`,
      shadow && `shadow ${shadow}`,
      !bg && colors.fills.length && `fills ${colors.fills.join(',')}`,
      colors.strokes.length && `strokes ${colors.strokes.join(',')}`,
    ].filter(Boolean).join(', '),
  };
}

function textStyle(css: Record<string, string>, fill?: string): string {
  const size = css['font-size'];
  const height = css['line-height'];
  const spacing = css['letter-spacing'];
  return [
    css['font-family'], css['font-weight'],
    size && height ? `${size}/${height}` : size,
    spacing && `ls ${spacing}`, fill && `fill ${fill}`,
  ].filter(Boolean).join(' ');
}

const vectorTypes = new Set([
  'BOOLEAN_OPERATION', 'ELLIPSE', 'FRAME', 'GROUP', 'LINE', 'POLYGON', 'RECTANGLE', 'STAR', 'VECTOR',
]);

function isIcon(node: FigmaNode): boolean {
  const box = node.absoluteBoundingBox;
  const smallInstance = node.type === 'INSTANCE' && box && box.width <= 64 && box.height <= 64;
  if (!smallInstance && !node.name.toLowerCase().endsWith('.svg')) return false;
  return node.type !== 'TEXT' && vectorChildrenOnly(node);
}

function vectorChildrenOnly(node: FigmaNode): boolean {
  return (node.children ?? []).every(child => vectorTypes.has(child.type) && vectorChildrenOnly(child));
}

function collectIconColors(node: FigmaNode, palette: Set<string>): void {
  const { fills, strokes } = getResolvedNodeColors(node);
  for (const color of [...fills, ...strokes]) palette.add(color);
  for (const child of node.children ?? []) collectIconColors(child, palette);
}
