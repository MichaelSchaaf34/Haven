import fs from 'node:fs';
import path from 'node:path';
import type { TreeNode } from '@haven/shared';

/** Directories that never belong in a file tree or a grep. */
const IGNORED_DIRS = new Set(['node_modules', '.git', 'dist', '.next', 'data', '__pycache__']);

const MAX_FILE_BYTES = 1_000_000; // don't ship megabyte blobs to the browser or the model

/**
 * Resolve a user/model-supplied relative path and guarantee the result stays
 * inside the project root. This is the security boundary for every file tool
 * and file API — reject `..` traversal, absolute paths outside the root, and
 * symlinks that escape it (CLAUDE.md hard rule).
 */
export function resolveInsideRoot(root: string, relPath: string): string {
  const rootReal = fs.realpathSync(path.resolve(root));
  const resolved = path.resolve(rootReal, relPath);
  const rel = path.relative(rootReal, resolved);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new PathEscapeError(relPath);
  }
  // If the target exists, also check its real path (symlink escape).
  if (fs.existsSync(resolved)) {
    const real = fs.realpathSync(resolved);
    const relReal = path.relative(rootReal, real);
    if (relReal.startsWith('..') || path.isAbsolute(relReal)) {
      throw new PathEscapeError(relPath);
    }
  }
  return resolved;
}

export class PathEscapeError extends Error {
  constructor(attempted: string) {
    super(`path escapes the project root: ${attempted}`);
    this.name = 'PathEscapeError';
  }
}

/** Build a nested file tree for the sidebar. Directories first, then files, both alphabetical. */
export function buildTree(root: string, relDir = '', depth = 0): TreeNode[] {
  if (depth > 12) return []; // sanity cap for pathological nesting
  const abs = resolveInsideRoot(root, relDir === '' ? '.' : relDir);
  const entries = fs.readdirSync(abs, { withFileTypes: true });
  const nodes: TreeNode[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.') && entry.name !== '.env.example') continue;
    if (IGNORED_DIRS.has(entry.name)) continue;
    // Always use forward slashes in the API so the web UI never sees "\" on Windows.
    const rel = relDir === '' ? entry.name : `${relDir}/${entry.name}`;
    if (entry.isDirectory()) {
      nodes.push({ name: entry.name, path: rel, type: 'dir', children: buildTree(root, rel, depth + 1) });
    } else if (entry.isFile()) {
      nodes.push({ name: entry.name, path: rel, type: 'file' });
    }
  }
  nodes.sort((a, b) =>
    a.type !== b.type ? (a.type === 'dir' ? -1 : 1) : a.name.localeCompare(b.name),
  );
  return nodes;
}

export function readProjectFile(root: string, relPath: string): string {
  const abs = resolveInsideRoot(root, relPath);
  const stat = fs.statSync(abs);
  if (!stat.isFile()) throw new Error(`not a file: ${relPath}`);
  if (stat.size > MAX_FILE_BYTES) throw new Error(`file too large to open: ${relPath}`);
  return fs.readFileSync(abs, 'utf8');
}

export function writeProjectFile(root: string, relPath: string, content: string): void {
  const abs = resolveInsideRoot(root, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf8');
}

export { IGNORED_DIRS };
