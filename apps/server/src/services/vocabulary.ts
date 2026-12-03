import type { TreeNode } from '@haven/shared';

/**
 * Builds the "vocabulary hint" sent with each dictation.
 *
 * Speech models are trained on everyday speech, so "use agent socket" comes
 * back as three plain words. Transcription APIs accept a short text prompt
 * that nudges spelling toward words it contains, so we give it the names
 * from YOUR code: the open file's identifiers first (what you're most likely
 * talking about), then file and folder names from the project.
 *
 * Whisper only reads about the last 224 tokens of the prompt, and code
 * identifiers tokenize poorly (~3 chars/token), so we cap at ~600 chars.
 */
export const MAX_PROMPT_CHARS = 600;

// words too generic to be worth spending the budget on
const SKIP = new Set([
  'index', 'main', 'test', 'tests', 'src', 'lib', 'dist', 'build', 'public', 'assets',
  'readme', 'license', 'package', 'components', 'utils', 'types', 'const', 'function',
  'return', 'import', 'export', 'default', 'from', 'this', 'true', 'false', 'null',
  'undefined', 'string', 'number', 'boolean', 'async', 'await', 'interface', 'class',
]);

/** Declared names in a source file: functions, classes, consts, types, etc. */
export function identifiersFromSource(source: string): string[] {
  const out: string[] = [];
  const decl =
    /\b(?:function\*?|class|interface|type|enum|const|let|var|def|struct|fn)\s+([A-Za-z_$][\w$]{3,})/g;
  for (const m of source.matchAll(decl)) out.push(m[1]);
  return out;
}

/** Interesting names from the tree, breadth-first so top-level names win. */
export function namesFromTree(nodes: TreeNode[], limit = 200): string[] {
  const out: string[] = [];
  const queue = [...nodes];
  while (queue.length && out.length < limit) {
    const n = queue.shift()!;
    const stem = n.name.replace(/\.[^.]+$/, ''); // "useAgentSocket.ts" → "useAgentSocket"
    if (stem.length >= 4) out.push(stem);
    if (n.children) queue.push(...n.children);
  }
  return out;
}

/** "Words worth hinting": camelCase, PascalCase, snake_case, kebab-case, or acronyms. */
function isDistinctive(word: string): boolean {
  if (SKIP.has(word.toLowerCase())) return false;
  // generated names nobody says out loud: "0001_stale_menace" (migrations),
  // "_journal", "vite-env.d", "pnpm-lock", "*_snapshot"
  if (/^[\d_]|\.|-lock$|_snapshot$/i.test(word)) return false;
  return /[a-z][A-Z]|[_-]|^[A-Z]{2,}|\d/.test(word) || /^[A-Z][a-z]+[A-Z]/.test(word);
}

export function buildVocabularyPrompt(opts: {
  projectName?: string;
  activeFileSource?: string;
  tree?: TreeNode[];
}): string {
  const candidates = [
    ...(opts.projectName ? [opts.projectName] : []),
    ...(opts.activeFileSource ? identifiersFromSource(opts.activeFileSource) : []),
    ...(opts.tree ? namesFromTree(opts.tree) : []),
  ];

  const seen = new Set<string>();
  const words: string[] = [];
  let length = 0;
  for (const w of candidates) {
    const isProject = w === opts.projectName;
    if (!isProject && !isDistinctive(w)) continue;
    const key = w.toLowerCase();
    if (seen.has(key)) continue;
    if (length + w.length + 2 > MAX_PROMPT_CHARS) break;
    seen.add(key);
    words.push(w);
    length += w.length + 2;
  }
  if (words.length === 0) return '';
  // A natural sentence works better as a prompt than a bare list: the model
  // treats the prompt as "text that came before", so make it look like speech
  // about code.
  return `Talking about code. Names: ${words.join(', ')}.`;
}
