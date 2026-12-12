// Quiet loader for the moment before the browser opens the Team 401 sign-in
// page. It matches the Dashboard and Battery loader: no text and no status dot.
export function AuthLoading() {
  return (
    <main className="auth-wait" aria-busy="true" aria-label="Opening sign-in">
      <span className="team401-brand-mark">401</span>
      <span className="auth-wait__bar">
        <span />
      </span>
    </main>
  );
}
