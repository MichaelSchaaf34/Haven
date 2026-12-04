#!/usr/bin/env node
/**
 * pnpm remote      → share Haven to YOUR devices over Tailscale HTTPS
 * pnpm remote off  → stop sharing
 *
 * What it does: asks the Tailscale app for this machine's tailnet name, then
 * runs `tailscale serve`, which gives you https://<machine>.<tailnet>.ts.net
 * with a real certificate, forwarding to Haven's dev server on localhost:5173.
 *
 * Who can reach it: only devices signed in to YOUR tailnet. This uses
 * `serve`, never `funnel` (funnel would put Haven on the public internet,
 * and Haven can run commands on this PC: never do that).
 *
 * Plain Node, no dependencies, works in PowerShell. Full guide: docs/REMOTE-ACCESS.md
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB_PORT = 5173;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envPath = path.join(root, '.env');

/** Find the tailscale CLI: on PATH, or the Windows/macOS install locations. */
function findTailscale() {
  const candidates = [
    'tailscale',
    'C:\\Program Files\\Tailscale\\tailscale.exe',
    '/Applications/Tailscale.app/Contents/MacOS/Tailscale',
  ];
  for (const bin of candidates) {
    const r = spawnSync(bin, ['version'], { encoding: 'utf8' });
    if (r.status === 0) return bin;
  }
  return null;
}

function run(bin, args) {
  return spawnSync(bin, args, { encoding: 'utf8' });
}

function fail(lines) {
  console.error(['', ...lines.map((l) => `  ${l}`), ''].join('\n'));
  process.exit(1);
}

const ts = findTailscale();
if (!ts) {
  fail([
    '✗ Tailscale is not installed (or not on PATH).',
    '  Install it from https://tailscale.com/download, sign in, then run `pnpm remote` again.',
  ]);
}

if (process.argv[2] === 'off') {
  const r = run(ts, ['serve', `--https=443`, 'off']);
  if (r.status !== 0) fail(['✗ Could not stop sharing:', (r.stderr || r.stdout).trim()]);
  console.log('\n  ✓ Haven is no longer shared over Tailscale.\n');
  process.exit(0);
}

// 1. who am I on the tailnet?
const status = run(ts, ['status', '--json']);
if (status.status !== 0) {
  fail(['✗ Tailscale is installed but not running or not signed in.', '  Open the Tailscale app, sign in, then try again.']);
}
let self;
try {
  self = JSON.parse(status.stdout).Self;
} catch {
  fail(['✗ Could not read `tailscale status --json` output.']);
}
const dnsName = (self?.DNSName ?? '').replace(/\.$/, '');
if (!dnsName.endsWith('.ts.net')) {
  fail([
    '✗ This machine has no Tailscale DNS name yet.',
    '  In the admin console (https://login.tailscale.com/admin/dns) turn on MagicDNS.',
  ]);
}
const url = `https://${dnsName}`;

// 2. share localhost:5173 at that name, in the background
const serve = run(ts, ['serve', '--bg', String(WEB_PORT)]);
if (serve.status !== 0) {
  const out = (serve.stderr || serve.stdout).trim();
  const lines = ['✗ `tailscale serve` failed:', out];
  if (/https/i.test(out) && /(enable|disabled|not enabled)/i.test(out)) {
    lines.push('', 'Turn on "HTTPS Certificates" at https://login.tailscale.com/admin/dns, then run `pnpm remote` again.');
  }
  fail(lines);
}

// 3. make sure Haven trusts that address for sign-in
const env = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
const current = env.match(/^HAVEN_PUBLIC_URL=(.*)$/m)?.[1] ?? '';
const listed = current.split(',').map((s) => s.trim().replace(/\/$/, ''));
const envOk = listed.includes(url);

console.log(`
  ✓ Haven is shared to your tailnet at:

      ${url}

  Open that on your phone (with the Tailscale app connected).
  Only devices signed in to your tailnet can reach it.
`);
if (!envOk) {
  console.log(`  ! One more step: add this line to .env, then restart \`pnpm dev\`:

      HAVEN_PUBLIC_URL=${current ? `${current},${url}` : url}

    (sign-in rejects addresses it doesn't know, which is CSRF protection)
`);
}
console.log('  Stop sharing any time with:  pnpm remote off\n');
