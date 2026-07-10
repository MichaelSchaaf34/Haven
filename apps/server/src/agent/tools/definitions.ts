import { z } from 'zod';

/**
 * The native loop's tool belt (BLUEPRINT.md "OwnLoop tools v1"):
 * read_file · write_file · edit_file · list_dir · grep · glob · run_command
 *
 * Each tool has a Zod schema (runtime validation of model-supplied args) and
 * a JSON-schema description sent to the model. Keeping both here means the
 * model's view and our validation can't drift apart.
 */

export const toolSchemas = {
  read_file: z.object({
    path: z.string().describe('File path relative to the project root'),
  }),
  write_file: z.object({
    path: z.string().describe('File path relative to the project root'),
    content: z.string().describe('Full new file content'),
  }),
  edit_file: z.object({
    path: z.string().describe('File path relative to the project root'),
    old_string: z.string().describe('Exact text to replace (must appear exactly once)'),
    new_string: z.string().describe('Replacement text'),
  }),
  list_dir: z.object({
    path: z.string().default('.').describe('Directory path relative to the project root'),
  }),
  grep: z.object({
    pattern: z.string().describe('Regular expression to search for'),
    path: z.string().default('.').describe('Directory to search, relative to the project root'),
  }),
  glob: z.object({
    pattern: z.string().describe('Glob pattern, e.g. "src/**/*.ts"'),
  }),
  run_command: z.object({
    command: z.string().describe('Shell command to run (PowerShell on Windows)'),
  }),
} as const;

export type ToolName = keyof typeof toolSchemas;

/** OpenAI/OpenRouter-style tool definitions derived from the Zod schemas. */
export function toolDefinitionsForModel() {
  const describe = (name: ToolName, description: string, params: object) => ({
    type: 'function' as const,
    function: { name, description, parameters: params },
  });
  const str = (desc: string) => ({ type: 'string', description: desc });
  return [
    describe('read_file', 'Read a file from the project.', {
      type: 'object',
      properties: { path: str('File path relative to the project root') },
      required: ['path'],
    }),
    describe('write_file', 'Create or overwrite a file in the project.', {
      type: 'object',
      properties: {
        path: str('File path relative to the project root'),
        content: str('Full new file content'),
      },
      required: ['path', 'content'],
    }),
    describe('edit_file', 'Replace an exact string in a file (must match exactly once).', {
      type: 'object',
      properties: {
        path: str('File path relative to the project root'),
        old_string: str('Exact text to replace'),
        new_string: str('Replacement text'),
      },
      required: ['path', 'old_string', 'new_string'],
    }),
    describe('list_dir', 'List the entries of a project directory.', {
      type: 'object',
      properties: { path: str('Directory path relative to the project root, "." for root') },
      required: [],
    }),
    describe('grep', 'Search project files with a regular expression.', {
      type: 'object',
      properties: {
        pattern: str('Regular expression to search for'),
        path: str('Directory to search, relative to the project root'),
      },
      required: ['pattern'],
    }),
    describe('glob', 'Find files matching a glob pattern like src/**/*.ts.', {
      type: 'object',
      properties: { pattern: str('Glob pattern') },
      required: ['pattern'],
    }),
    describe('run_command', 'Run a shell command in the project root and return its output.', {
      type: 'object',
      properties: { command: str('Command to run (PowerShell on Windows, sh elsewhere)') },
      required: ['command'],
    }),
  ];
}
