import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { ToolCall, ToolResult } from '@haven/shared';
import {
  IGNORED_DIRS,
  buildTree,
  readProjectFile,
  resolveInsideRoot,
  writeProjectFile,
} from '../../services/workspace';
import { toolSchemas, type ToolName } from './definitions';

const MAX_OUTPUT_CHARS = 16_000; // keep tool results model- and UI-sized
const COMMAND_TIMEOUT_MS = 60_000;
const MAX_GREP_MATCHES = 200;

/**
 * Executes validated tool calls inside one project root.
 * Every path passes through resolveInsideRoot — the model cannot reach
 * outside the project, no matter what arguments it invents.
 */
export class ToolRegistry {
  constructor(private root: string) {}

  async execute(call: ToolCall): Promise<ToolResult> {
    const name = call.name as ToolName;
    const schema = toolSchemas[name];
    if (!schema) {
      return this.fail(call, `unknown tool: ${call.name}`);
    }
    const parsed = schema.safeParse(call.args);
    if (!parsed.success) {
      return this.fail(call, `invalid arguments: ${parsed.error.issues.map((i) => i.message).join('; ')}`);
    }
    try {
      const output = await this.dispatch(name, parsed.data as never);
      return { id: call.id, name: call.name, ok: true, output: truncate(output) };
    } catch (err) {
      return this.fail(call, err instanceof Error ? err.message : String(err));
    }
  }

  private fail(call: ToolCall, message: string): ToolResult {
    return { id: call.id, name: call.name, ok: false, output: message };
  }

  private async dispatch(name: ToolName, args: Record<string, string>): Promise<string> {
    switch (name) {
      case 'read_file':
        return readProjectFile(this.root, args.path);
      case 'write_file':
        writeProjectFile(this.root, args.path, args.content);
        return `wrote ${args.path}`;
      case 'edit_file':
        return this.editFile(args.path, args.old_string, args.new_string);
      case 'list_dir':
        return this.listDir(args.path ?? '.');
      case 'grep':
        return this.grep(args.pattern, args.path ?? '.');
      case 'glob':
        return this.glob(args.pattern);
      case 'run_command':
        return this.runCommand(args.command);
    }
  }

  private editFile(rel: string, oldStr: string, newStr: string): string {
    const content = readProjectFile(this.root, rel);
    const first = content.indexOf(oldStr);
    if (first === -1) throw new Error(`old_string not found in ${rel}`);
    if (content.indexOf(oldStr, first + 1) !== -1) {
      throw new Error(`old_string appears more than once in ${rel} — provide more context`);
    }
    writeProjectFile(this.root, rel, content.replace(oldStr, newStr));
    return `edited ${rel}`;
  }

  private listDir(rel: string): string {
    const abs = resolveInsideRoot(this.root, rel);
    const entries = fs.readdirSync(abs, { withFileTypes: true });
    return entries
      .filter((e) => !IGNORED_DIRS.has(e.name))
      .map((e) => (e.isDirectory() ? `${e.name}/` : e.name))
      .sort()
      .join('\n');
  }

  private grep(pattern: string, rel: string): string {
    const re = new RegExp(pattern);
    const matches: string[] = [];
    const walk = (dir: string) => {
      if (matches.length >= MAX_GREP_MATCHES) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (matches.length >= MAX_GREP_MATCHES) return;
        if (entry.name.startsWith('.') || IGNORED_DIRS.has(entry.name)) continue;
        const abs = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(abs);
        } else if (entry.isFile()) {
          let text: string;
          try {
            text = fs.readFileSync(abs, 'utf8');
          } catch {
            continue; // binary or unreadable — skip
          }
          if (text.includes("\u0000")) continue;
          const relFile = path.relative(this.root, abs).split(path.sep).join('/');
          text.split('\n').forEach((line, i) => {
            if (matches.length < MAX_GREP_MATCHES && re.test(line)) {
              matches.push(`${relFile}:${i + 1}: ${line.trim()}`);
            }
          });
        }
      }
    };
    walk(resolveInsideRoot(this.root, rel));
    return matches.length ? matches.join('\n') : 'no matches';
  }

  private glob(pattern: string): string {
    const re = globToRegExp(pattern);
    const hits: string[] = [];
    const collect = (nodes: ReturnType<typeof buildTree>) => {
      for (const n of nodes) {
        if (n.type === 'file' && re.test(n.path)) hits.push(n.path);
        if (n.children) collect(n.children);
      }
    };
    collect(buildTree(this.root));
    return hits.length ? hits.join('\n') : 'no matches';
  }

  /**
   * Windows-first: PowerShell is the default shell there (CLAUDE.md ground
   * rule); everywhere else falls back to sh. cwd is always the project root.
   */
  private runCommand(command: string): Promise<string> {
    const isWindows = process.platform === 'win32';
    const shell = isWindows ? 'powershell.exe' : '/bin/sh';
    const shellArgs = isWindows ? ['-NoProfile', '-Command', command] : ['-c', command];
    return new Promise((resolve, reject) => {
      const child = spawn(shell, shellArgs, { cwd: this.root, windowsHide: true });
      let out = '';
      const timer = setTimeout(() => {
        child.kill();
        reject(new Error(`command timed out after ${COMMAND_TIMEOUT_MS / 1000}s`));
      }, COMMAND_TIMEOUT_MS);
      child.stdout.on('data', (d: Buffer) => (out += d.toString()));
      child.stderr.on('data', (d: Buffer) => (out += d.toString()));
      child.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        resolve(`${out.trim() || '(no output)'}\n[exit code ${code}]`);
      });
    });
  }
}

/**
 * Minimal glob → RegExp: supports **, * and ?. Enough for v1 (see BLUEPRINT:
 * agentic search now). Single pass on purpose — chained .replace() passes
 * would re-process the regex text emitted by earlier passes.
 */
export function globToRegExp(pattern: string): RegExp {
  let re = '';
  let i = 0;
  while (i < pattern.length) {
    const ch = pattern[i];
    if (ch === '*') {
      if (pattern[i + 1] === '*') {
        if (pattern[i + 2] === '/') {
          re += '(?:.*/)?'; // '**/' spans any number of directories, including none
          i += 3;
        } else {
          re += '.*'; // bare '**' matches across slashes
          i += 2;
        }
      } else {
        re += '[^/]*'; // '*' stays within one path segment
        i += 1;
      }
    } else if (ch === '?') {
      re += '[^/]';
      i += 1;
    } else {
      re += ch.replace(/[.+^${}()|[\]\\]/, '\\$&');
      i += 1;
    }
  }
  return new RegExp(`^${re}$`);
}

function truncate(s: string): string {
  return s.length > MAX_OUTPUT_CHARS
    ? `${s.slice(0, MAX_OUTPUT_CHARS)}\n… [truncated ${s.length - MAX_OUTPUT_CHARS} chars]`
    : s;
}
