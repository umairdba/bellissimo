/** Decorative: a pair of scissors travels across the page cutting a bronze line (the scissors are drawn here, not borrowed). */
export function SnipDivider() {
  return (
    <div className="wrap" aria-hidden="true">
      <div className="snip" data-snip>
        <span className="snip-line" /><span className="snip-gem" />
        <svg className="snip-s" viewBox="0 0 52 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <g className="b1"><path d="M18 12 L50 6.5 L50 8.5 Z" fill="currentColor" /><circle cx="9" cy="6" r="4.4" /><path d="M12.4 8.4 L18 12" /></g>
          <g className="b2"><path d="M18 12 L50 17.5 L50 15.5 Z" fill="currentColor" /><circle cx="9" cy="18" r="4.4" /><path d="M12.4 15.6 L18 12" /></g>
        </svg>
      </div>
    </div>
  );
}
