import { useState } from 'react';
import { authClient } from '../lib/auth-client';

/**
 * M1 login wall — the same three doors as the big AI apps:
 * Continue with Google · Continue with GitHub · email me a one-time code.
 * No passwords, ever. In dev the code prints to the `pnpm dev` terminal.
 */
export function LoginScreen() {
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [stage, setStage] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const social = async (provider: 'google' | 'github') => {
    setError(null);
    const { error: err } = await authClient.signIn.social({ provider, callbackURL: '/' });
    if (err) {
      setError(
        `${provider} sign-in isn't configured yet — add ${provider.toUpperCase()}_CLIENT_ID / _SECRET to .env (or use the email code below).`,
      );
    }
  };

  const sendCode = async () => {
    if (!email.trim() || busy) return;
    setBusy(true);
    setError(null);
    const { error: err } = await authClient.emailOtp.sendVerificationOtp({
      email: email.trim(),
      type: 'sign-in',
    });
    setBusy(false);
    if (err) return setError(err.message ?? 'could not send the code');
    setStage('code');
  };

  const verify = async () => {
    if (otp.trim().length < 6 || busy) return;
    setBusy(true);
    setError(null);
    const { error: err } = await authClient.signIn.emailOtp({
      email: email.trim(),
      otp: otp.trim(),
    });
    setBusy(false);
    if (err) return setError(err.message ?? 'invalid code');
    // nothing else to do: the auth client's useSession store updates
    // reactively and App swaps the wall for the workbench
  };

  return (
    <div className="login-wrap">
      <div className="login-card">
        <div className="login-logo">
          <span className="spark" />
          HAVEN
        </div>
        <div className="login-sub">sign in to your workbench</div>

        <button className="login-social" onClick={() => social('google')}>
          <span className="g">G</span> Continue with Google
        </button>
        <button className="login-social" onClick={() => social('github')}>
          <span className="gh"></span> Continue with GitHub
        </button>

        <div className="login-div"><span>or</span></div>

        {stage === 'email' ? (
          <>
            <input
              className="login-input"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && sendCode()}
              autoFocus
            />
            <button className="login-primary" onClick={sendCode} disabled={busy}>
              {busy ? 'Sending…' : 'Email me a one-time code'}
            </button>
            <div className="login-hint">
              dev mode: the code prints in the terminal running <b>pnpm dev</b>
            </div>
          </>
        ) : (
          <>
            <div className="login-hint" style={{ marginBottom: 8 }}>
              code sent to <b>{email}</b> — check the <b>pnpm dev</b> terminal
            </div>
            <input
              className="login-input code"
              inputMode="numeric"
              maxLength={6}
              placeholder="······"
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
              onKeyDown={(e) => e.key === 'Enter' && verify()}
              autoFocus
            />
            <button className="login-primary" onClick={verify} disabled={busy || otp.length < 6}>
              {busy ? 'Checking…' : 'Sign in'}
            </button>
            <button className="login-back" onClick={() => { setStage('email'); setOtp(''); }}>
              ← different email
            </button>
          </>
        )}

        {error && <div className="login-error">{error}</div>}
      </div>
    </div>
  );
}
