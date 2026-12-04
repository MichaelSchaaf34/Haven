# Remote access — Haven on your phone over Tailscale HTTPS

Goal: open Haven from your iPhone (or any of your devices, anywhere) at
`https://<your-pc>.<tailnet>.ts.net`, with a real certificate, so the
microphone works and nobody outside your tailnet can reach it.

Why HTTPS at all: browsers only allow the microphone (and some other APIs) on
secure origins: `https://…`, or `http://localhost`. On your PC, `localhost`
counts. From your phone, `http://192.168.1.20:5173` doesn't, so voice silently
fails. Tailscale gives your PC a proper HTTPS name for free.

## One-time setup (≈10 minutes)

### 1. Tailscale on the PC (Windows)
1. Install from <https://tailscale.com/download/windows> and sign in (Google, GitHub,
   Microsoft or Apple account; this creates your *tailnet*).
2. Optional but recommended: give the PC a neutral name in the admin console
   (Machines → ⋯ → Edit machine name), e.g. `workbench`. See the privacy note below.

### 2. Turn on HTTPS for your tailnet
In the admin console → **DNS** (<https://login.tailscale.com/admin/dns>):
- **MagicDNS**: on (it's on by default for new tailnets)
- **HTTPS Certificates**: click **Enable**

### 3. Tailscale on the iPhone
Install **Tailscale** from the App Store, sign in with the **same account**, and
allow it to add a VPN configuration. Toggle it on.

### 4. Share Haven
In PowerShell, from the repo:
```powershell
pnpm dev          # as usual (leave it running)
pnpm remote       # in a second terminal
```
`pnpm remote` prints your address, e.g. `https://workbench.tail1234.ts.net`, and,
the first time, tells you to add one line to `.env`:
```
HAVEN_PUBLIC_URL=https://workbench.tail1234.ts.net
```
Add it, restart `pnpm dev`, and open the address on your phone. Sign in with
the email code as usual (it prints in the `pnpm dev` terminal). The first load
can take a few seconds while Tailscale fetches the certificate.

**Tip:** in Safari, Share → *Add to Home Screen* for an app-like icon.

Stop sharing: `pnpm remote off`. Sharing survives reboots until you turn it off
(but `pnpm dev` itself has to be running for the page to load).

## What's actually happening (networking notes)

```
iPhone Safari ──https──▶ workbench.tail1234.ts.net (MagicDNS → 100.x.y.z)
      │  encrypted WireGuard tunnel, peer-to-peer when possible
      ▼
PC: tailscaled  ── `tailscale serve` terminates TLS ──▶ http://localhost:5173 (Vite)
                                                         ├─ /api, /ws ──▶ localhost:3001 (Fastify)
                                                         └─ the React app
```
- **Tailscale** is a mesh VPN built on WireGuard. Every device gets a stable
  `100.x.y.z` address on your private network (the *tailnet*). It works across
  NATs and mobile networks, with no router port-forwarding.
- **MagicDNS** gives those addresses names under your tailnet's `*.ts.net` domain.
- **HTTPS Certificates**: Tailscale gets a real Let's Encrypt certificate for your
  machine's name (via a DNS-01 challenge it handles for you), so browsers trust it.
- **`tailscale serve`** is a reverse proxy inside the Tailscale app: it accepts
  HTTPS on 443 *only from your tailnet* and forwards to localhost:5173. Haven's
  servers keep listening on localhost only; nothing is exposed on your Wi-Fi/LAN.
- **`tailscale funnel`** would publish to the public internet. **Never use it for
  Haven**: the agent can run commands on your PC.

What Haven does to make this work:
- Vite accepts `*.ts.net` hostnames (`server.allowedHosts`). By default it only
  answers to `localhost`, as a defence against DNS rebinding.
- Sign-in trusts the origins in `HAVEN_PUBLIC_URL`. Better Auth rejects
  cookie-carrying requests from unknown origins (CSRF protection), so without
  this line the phone could load the page but not stay signed in.

## Privacy note
Every public HTTPS certificate is recorded in public *Certificate Transparency*
logs, so your machine name and tailnet name (e.g. `workbench.tail1234.ts.net`)
become publicly visible. Nobody can *connect* without being in your tailnet,
but don't name the machine after yourself or a client.

## Troubleshooting
| Symptom | Fix |
|---|---|
| `pnpm remote`: "Tailscale is not installed" | Install it; reopen PowerShell so PATH updates |
| "not running or not signed in" | Open the Tailscale app (tray icon) and sign in |
| "HTTPS is not enabled" | Admin console → DNS → HTTPS Certificates → Enable |
| Phone: page doesn't load | Tailscale toggle on in the iPhone app? `pnpm dev` running on the PC? |
| Phone: "Blocked request. This host is not allowed" | You're on an old Haven version; `git pull` |
| Phone: signed out immediately / sign-in fails | `HAVEN_PUBLIC_URL` missing or misspelled in `.env`; restart `pnpm dev` after editing |
| Mic says it needs HTTPS | You opened `http://…` or an IP address; use the `https://….ts.net` name |
| Mic permission denied on iPhone | Settings → Safari → Microphone → Ask/Allow, then reload |

## Later: the native iPhone app
The App Store build (see FUTURE.md) will talk to this same HTTPS address, so
this setup carries over: the app needs a reachable HTTPS Haven server, and
Tailscale is how your phone reaches your PC.
