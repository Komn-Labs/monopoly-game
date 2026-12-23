/** The small robot that marks a computer player, next to its name (docs/BOTS.md, section 1). */
export function BotMark({ className }: { className?: string }) {
  return (
    <span className={className ? `bot-mark ${className}` : "bot-mark"} role="img" aria-label="Computer player" title="Computer player">
      <svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden focusable="false">
        <path d="M12 2.5v3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
        <circle cx="12" cy="2.5" r="1.4" fill="currentColor" />
        <rect x="4" y="6" width="16" height="13" rx="3.5" fill="currentColor" />
        <circle cx="9" cy="12" r="2" fill="#fff" />
        <circle cx="15" cy="12" r="2" fill="#fff" />
        <rect x="9" y="15.2" width="6" height="1.6" rx="0.8" fill="#fff" />
        <path d="M2 11v4M22 11v4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
      </svg>
    </span>
  );
}
