import type { SubjectIcon as IconName } from '../data/subjects';

export function SubjectIcon({ name, size = 28 }: { name: IconName; size?: number }) {
  const shared = { width: size, height: size, viewBox: '0 0 32 32', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true as const };
  switch (name) {
    case 'english': return <svg {...shared}><path d="M5 7.5c4-2 7.4-1.5 11 1v18c-3.6-2.5-7-3-11-1V7.5Z"/><path d="M27 7.5c-4-2-7.4-1.5-11 1v18c3.6-2.5 7-3 11-1V7.5Z"/><path d="M8 12h4M20 12h4M20 16h4"/></svg>;
    case 'math': return <svg {...shared}><rect x="5" y="5" width="22" height="22" rx="5"/><path d="M10 12h7M13.5 8.5v7M20 10l5 5M25 10l-5 5M10 21h7M20 21h5"/></svg>;
    case 'biology': return <svg {...shared}><path d="M26 5C12 5 5 12 6 21c.4 4 3 6 7 6 9 1 14-8 13-22Z"/><path d="M8 25c4-7 9-11 16-15M12 19l-2-6M18 15l1 6"/></svg>;
    case 'physics': return <svg {...shared}><ellipse cx="16" cy="16" rx="12" ry="4.5" transform="rotate(-36 16 16)"/><ellipse cx="16" cy="16" rx="12" ry="4.5" transform="rotate(36 16 16)"/><circle cx="16" cy="16" r="2.7" fill="currentColor" stroke="none"/></svg>;
    case 'chemistry': return <svg {...shared}><path d="M12 4h8M14 4v9l-8.5 12a2 2 0 0 0 1.6 3h17.8a2 2 0 0 0 1.6-3L18 13V4"/><path d="M10 21h12M13 18h.1M19 24h.1"/></svg>;
    case 'ai': return <svg {...shared}><path d="m16 3 2.3 8.7L27 14l-8.7 2.3L16 25l-2.3-8.7L5 14l8.7-2.3L16 3ZM25 23l.8 2.2L28 26l-2.2.8L25 29l-.8-2.2L22 26l2.2-.8L25 23Z"/></svg>;
  }
}
