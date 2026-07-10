/** Small display helpers for the status bar. */

export function formatTokens(n: number): string {
  return n.toLocaleString('en-US');
}

/** Rough blended cost estimate for the status bar readout — cosmetic only. */
export function formatCost(tokens: number, perMillion = 8): string {
  const dollars = (tokens / 1_000_000) * perMillion;
  return `$${dollars < 0.01 && tokens > 0 ? '<0.01' : dollars.toFixed(2)}`;
}

/** Map a file name to a Monaco language id for syntax highlighting. */
export function languageForFile(name: string): string {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  const map: Record<string, string> = {
    ts: 'typescript', tsx: 'typescript', js: 'javascript', jsx: 'javascript',
    json: 'json', md: 'markdown', css: 'css', html: 'html', yml: 'yaml',
    yaml: 'yaml', py: 'python', rs: 'rust', go: 'go', sql: 'sql',
    ps1: 'powershell', sh: 'shell', toml: 'ini',
  };
  return map[ext] ?? 'plaintext';
}
