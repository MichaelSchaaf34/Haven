import { useState } from 'react';
import type { TreeNode } from '@haven/shared';

interface Props {
  nodes: TreeNode[];
  activePath: string | null;
  onOpenFile: (node: TreeNode) => void;
  /** pinch zoom factor; applied INSIDE the scroll box so scrolling still works */
  zoom?: number;
}

/** Recursive file tree, Cursor-style: dirs toggle, files open in a tab. */
export function FileTree({ nodes, activePath, onOpenFile, zoom = 1 }: Props) {
  return (
    <div className="tree">
      <div style={{ zoom }}>
        {nodes.map((n) => (
          <TreeRow key={n.path} node={n} depth={0} activePath={activePath} onOpenFile={onOpenFile} />
        ))}
      </div>
    </div>
  );
}

function TreeRow({
  node,
  depth,
  activePath,
  onOpenFile,
}: {
  node: TreeNode;
  depth: number;
  activePath: string | null;
  onOpenFile: (node: TreeNode) => void;
}) {
  const [open, setOpen] = useState(depth === 0);
  const pad = 14 + depth * 16;

  if (node.type === 'dir') {
    return (
      <>
        <div
          className="tree-item folder"
          style={{ paddingLeft: pad }}
          onClick={() => setOpen((o) => !o)}
        >
          <span className="icon">{open ? '▾' : '▸'}</span>
          {node.name}
        </div>
        {open &&
          node.children?.map((c) => (
            <TreeRow
              key={c.path}
              node={c}
              depth={depth + 1}
              activePath={activePath}
              onOpenFile={onOpenFile}
            />
          ))}
      </>
    );
  }
  const active = node.path === activePath;
  return (
    <div
      className={`tree-item ${active ? 'active' : ''}`}
      style={{ paddingLeft: active ? pad - 2 : pad }}
      onClick={() => onOpenFile(node)}
    >
      <span className="icon">{/\.(ts|tsx|js|jsx)$/.test(node.name) ? '◆' : '◇'}</span>
      {node.name}
    </div>
  );
}
