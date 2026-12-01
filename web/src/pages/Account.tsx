// The signed-in person changes their own password. This goes straight to Neon Auth from the browser
// (like the admin's "Reset password"); Neon Auth checks the current password, so only the person
// who knows it can change it.
import { useState, type FormEvent } from "react";
import { changePassword } from "../auth";
import { useApp } from "../context";
import { ErrorBox, Notice } from "../ui";

const MIN_LENGTH = 8;

/** Plain-language messages for what Neon Auth can answer. */
function explain(error: { message?: string; code?: string }): string {
  const text = `${error.code ?? ""} ${error.message ?? ""}`;
  if (/invalid.?password|incorrect/i.test(text)) return "Your current password isn't right. Check it and try again.";
  if (/too.?short/i.test(text)) return `The new password needs at least ${MIN_LENGTH} characters.`;
  if (/too.?long/i.test(text)) return "The new password is too long. Try a shorter one.";
  if (/credential|no password|account not found/i.test(text))
    return "Your account doesn't use a password (you sign in another way), so there's nothing to change here. Ask an admin to set one up if you need it.";
  return error.message || "The password couldn't be changed. Try again in a minute.";
}

export function Account() {
  const { me } = useApp();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [signOutOthers, setSignOutOthers] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setDone(false);
    if (next.length < MIN_LENGTH) return setError(`The new password needs at least ${MIN_LENGTH} characters.`);
    if (next !== again) return setError("The two new passwords don't match. Type them again.");
    if (next === current) return setError("The new password is the same as the current one.");
    setBusy(true);
    try {
      const { error: err } = await changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: signOutOthers });
      if (err) return setError(explain(err));
      setDone(true);
      setCurrent("");
      setNext("");
      setAgain("");
    } catch {
      setError("Can't reach the sign-in service. Check the internet connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card stack narrow">
      <h2>🔑 Change my password</h2>
      <p className="muted">
        Signed in as <b>{me.email}</b>. Forgot your current password? Ask an admin to reset it from Admin → Staff accounts.
      </p>
      {done && <Notice kind="ok">Your password is changed. Use the new one next time you sign in.</Notice>}
      <form className="stack" onSubmit={submit}>
        <div>
          <label htmlFor="pw-current">Current password</label>
          <input id="pw-current" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
        </div>
        <div>
          <label htmlFor="pw-new">New password</label>
          <input id="pw-new" type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" minLength={MIN_LENGTH} required />
          <p className="hint">At least {MIN_LENGTH} characters. A few words with a number is easy to remember, e.g. Cedar-Otter-4821.</p>
        </div>
        <div>
          <label htmlFor="pw-again">New password again</label>
          <input id="pw-again" type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" required />
        </div>
        <label className="check">
          <input type="checkbox" checked={signOutOthers} onChange={(e) => setSignOutOthers(e.target.checked)} /> Sign me out on other phones,
          tablets and computers
        </label>
        <ErrorBox error={error} />
        <div className="actions">
          <button className="primary" disabled={busy}>
            {busy ? "Changing…" : "Change password"}
          </button>
          <a className="button ghost" href="#/">
            Back to the front desk
          </a>
        </div>
      </form>
    </section>
  );
}
