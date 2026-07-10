import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ToolRegistry, globToRegExp } from './registry';

let root: string;
let registry: ToolRegistry;

const call = (name: string, args: Record<string, unknown>) => ({ id: 't1', name, args });

beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'haven-tools-'));
  fs.mkdirSync(path.join(root, 'src'));
  fs.writeFileSync(path.join(root, 'src', 'main.ts'), 'const greeting = "hello haven";\n');
  fs.writeFileSync(path.join(root, 'README.md'), '# Haven\n');
  registry = new ToolRegistry(root);
});

afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

describe('ToolRegistry.execute (the dispatcher)', () => {
  it('executes a valid read_file call', async () => {
    const r = await registry.execute(call('read_file', { path: 'src/main.ts' }));
    expect(r.ok).toBe(true);
    expect(r.output).toContain('hello haven');
  });

  it('rejects an unknown tool without throwing', async () => {
    const r = await registry.execute(call('rm_rf_slash', {}));
    expect(r.ok).toBe(false);
    expect(r.output).toContain('unknown tool');
  });

  it('rejects bad arguments via Zod', async () => {
    const r = await registry.execute(call('read_file', { nope: true }));
    expect(r.ok).toBe(false);
    expect(r.output).toContain('invalid arguments');
  });

  it('blocks path escapes outside the project root', async () => {
    const r = await registry.execute(call('read_file', { path: '../../etc/passwd' }));
    expect(r.ok).toBe(false);
    expect(r.output).toContain('escapes the project root');
  });

  it('edit_file demands a unique match', async () => {
    fs.writeFileSync(path.join(root, 'dup.txt'), 'aaa aaa');
    const r = await registry.execute(
      call('edit_file', { path: 'dup.txt', old_string: 'aaa', new_string: 'bbb' }),
    );
    expect(r.ok).toBe(false);
    expect(r.output).toContain('more than once');
  });

  it('edit_file applies a unique replacement', async () => {
    const r = await registry.execute(
      call('edit_file', { path: 'src/main.ts', old_string: 'hello haven', new_string: 'hi haven' }),
    );
    expect(r.ok).toBe(true);
    expect(fs.readFileSync(path.join(root, 'src', 'main.ts'), 'utf8')).toContain('hi haven');
  });

  it('grep finds matches with file:line refs', async () => {
    const r = await registry.execute(call('grep', { pattern: 'haven' }));
    expect(r.ok).toBe(true);
    expect(r.output).toMatch(/src\/main\.ts:1/);
  });

  it('glob matches nested files', async () => {
    const r = await registry.execute(call('glob', { pattern: 'src/**/*.ts' }));
    expect(r.ok).toBe(true);
    expect(r.output).toContain('src/main.ts');
  });

  it('run_command executes in the project root and reports exit code', async () => {
    const cmd = process.platform === 'win32' ? 'Get-Location' : 'pwd';
    const r = await registry.execute(call('run_command', { command: cmd }));
    expect(r.ok).toBe(true);
    expect(r.output).toContain('[exit code 0]');
  });
});

describe('globToRegExp', () => {
  it('handles ** across directories and * within one', () => {
    expect(globToRegExp('src/**/*.ts').test('src/a/b/c.ts')).toBe(true);
    expect(globToRegExp('src/**/*.ts').test('src/c.ts')).toBe(true);
    expect(globToRegExp('*.md').test('README.md')).toBe(true);
    expect(globToRegExp('*.md').test('docs/README.md')).toBe(false);
  });
});
