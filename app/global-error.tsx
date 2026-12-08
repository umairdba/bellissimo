"use client";

/** Last-resort page when even the root layout fails (database down, missing configuration). Inline styles on purpose: nothing else may be loaded. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", background: "#faf8f5", color: "#0f0f10", fontFamily: "system-ui, sans-serif", padding: 24 }}>
        <div style={{ maxWidth: 480, textAlign: "center" }}>
          <p style={{ letterSpacing: "0.2em", textTransform: "uppercase", fontSize: 13, color: "#A04A08" }}>Bellissimo Hair Salon</p>
          <h1 style={{ fontSize: 30, margin: "16px 0" }}>We&rsquo;ll be right back</h1>
          <p style={{ color: "#5B6270", lineHeight: 1.6 }}>The website is having a short problem. No booking was changed. Please try again in a moment.</p>
          <button onClick={reset} style={{ marginTop: 24, padding: "12px 24px", background: "#0f0f10", color: "#fff", border: 0, borderRadius: 999, fontSize: 16, cursor: "pointer" }}>Try again</button>
          {error.digest && <p style={{ marginTop: 24, fontSize: 12, color: "#5B6270" }}>Reference: {error.digest}</p>}
        </div>
      </body>
    </html>
  );
}
