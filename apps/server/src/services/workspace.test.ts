import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  buildTree,
  PathEscapeError,
  readProjectFile,
  resolveInsideRoot,
  writeProjectFile,
} from './workspace';

let root: string;
let outside: string;

beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'haven-ws-'));
  outside = fs.mkdtempSync(path.join(os.tmpdir(), 'haven-outside-'));
  fs.mkdirSync(path.join(root, 'src'));
  fs.writeFileSync(path.join(root, 'src', 'a.ts'), 'export const a = 1;\n');
  fs.writeFileSync(path.join(root, 'README.md'), '# hi\n');
  fs.writeFileSync(path.join(outside, 'secret.txt'), 'nope\n');
});

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true });
  fs.rmSync(outside, { recursive: true, force: true });
});

describe('resolveInsideRoot (the path-escape guard)', () => {
  it('resolves normal relative paths', () => {
    expect(resolveInsideRoot(root, 'src/a.ts')).toContain('a.ts');
  });

  it('rejects .. traversal', () => {
    expect(() => resolveInsideRoot(root, '../etc/passwd')).toThrow(PathEscapeError);
    expect(() => resolveInsideRoot(root, 'src/../../x')).toThrow(PathEscapeError);
  });

  it('rejects absolute paths outside the root', () => {
    expect(() => resolveInsideRoot(root, path.join(outside, 'secret.txt'))).toThrow(
      PathEscapeError,
    );
  });

  it('rejects symlinks that escape the root', function () {
    const link = path.join(root, 'sneaky');
    try {
      fs.symlinkSync(outside, link);
    } catch {
      return; // symlink creation needs privileges on some Windows setups — skip there
    }
    expect(() => resolveInsideRoot(root, 'sneaky/secret.txt')).toThrow(PathEscapeError);
  });
});

describe('read/write/tree', () => {
  it('reads a file inside the project', () => {
    expect(readProjectFile(root, 'src/a.ts')).toContain('const a');
  });

  it('writes a file inside the project (creating parent dirs)', () => {
    writeProjectFile(root, 'deep/nested/new.txt', 'hello');
    expect(readProjectFile(root, 'deep/nested/new.txt')).toBe('hello');
  });

  it('builds a tree with dirs first and forward-slash paths', () => {
    const tree = buildTree(root);
    const dir = tree.find((n) => n.name === 'src');
    expect(dir?.type).toBe('dir');
    expect(dir?.children?.[0]?.path).toBe('src/a.ts');
  });
});
