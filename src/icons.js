const svg = (body) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const ICONS = {
  pause: svg('<path d="M9 6v12M15 6v12"/>'),
  sound: svg('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor"/><path d="M15.5 9.2a4 4 0 0 1 0 5.6M18.2 6.5a8 8 0 0 1 0 11"/>'),
  muted: svg('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'),
  camera: svg('<path d="M3 8.5h11v8H3zM14 11.5l6-3v8l-6-3"/>'),
  back: svg('<path d="M14.5 5L7.5 12l7 7"/>'),
  left: svg('<path d="M14.5 5L7.5 12l7 7"/>'),
  right: svg('<path d="M9.5 5l7 7-7 7"/>'),
  go: svg('<path d="M12 19V5M6 11l6-6 6 6"/>'),
  brake: svg('<path d="M12 5v14M6 13l6 6 6-6"/>'),
  drift: svg('<path d="M5 19c0-8 4-11 13-11M13.5 3.5L18 8l-4.5 4.5"/><path d="M10 20c0-3 1-5 4-6"/>'),
  lock: svg('<rect x="5" y="11" width="14" height="9" rx="2" fill="currentColor"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  trophy: svg('<path d="M7 4h10v5a5 5 0 0 1-10 0z" fill="#f5b92e"/><path d="M7 5.5H3.5c0 3 1.5 4.5 4 4.5M17 5.5h3.5c0 3-1.5 4.5-4 4.5M12 14v3.5M8 20h8"/>'),
  engine: svg('<circle cx="12" cy="12" r="3.4"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M18.4 5.6l-2.2 2.2M7.8 16.2l-2.2 2.2"/>'),
  handling: svg('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.2"/><path d="M3.8 11h6M14.2 11h6M12 14.2v6"/>'),
  grip: svg('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/><path d="M12 3.5V6M12 18v2.5M3.5 12H6M18 12h2.5M6 6l1.7 1.7M16.3 16.3L18 18M18 6l-1.7 1.7M7.7 16.3L6 18"/>'),
  durability: svg('<path d="M12 3l7.5 2.5V11c0 5-3.5 8.3-7.5 10-4-1.7-7.5-5-7.5-10V5.5z"/><path d="M9 11.5l2.2 2.2L15 9.8"/>'),
  // Power-ups
  turbo: svg('<path d="M12 3c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.2 2-4 .3 1.5 1 2 1.6 2C11.5 9 10.5 6 12 3z" fill="#ff8a2a"/>'),
  emp: svg('<circle cx="12" cy="12" r="9" fill="#35d3f0"/><path d="M13.2 5.5L8 13h4l-1 5.5 5-7.5h-4z" fill="#fff6e4"/>'),
  paint: svg('<path d="M12 3c3 4.5 6 7.5 6 11a6 6 0 0 1-12 0c0-3.5 3-6.5 6-11z" fill="#ff3fa4"/><path d="M9.5 14.5a2.5 2.5 0 0 0 2 2.5" stroke="#fff6e4"/>'),
  foam: svg('<path d="M4 9.5h10v5H4z" fill="#ff7a1f"/><path d="M14 8.5h2a3.5 3.5 0 0 1 0 7h-2z" fill="#2f7fe0"/><path d="M7 9.5v5"/>'),
  bubble: svg('<circle cx="12" cy="12" r="9" fill="#9fe6ff"/><path d="M7.5 10.5a5 5 0 0 1 3.5-3.5" stroke="#fff"/><path d="M8.5 15h7l-1-2.5h-5z" fill="#d8392b"/>'),
  magnet: svg('<path d="M5 4v8a7 7 0 0 0 14 0V4h-4.5v8a2.5 2.5 0 0 1-5 0V4z" fill="#d8392b"/><path d="M5 8h4.5M14.5 8H19"/>'),
  ghost: svg('<path d="M5 20V11a7 7 0 0 1 14 0v9l-2.4-1.8L14.3 20 12 18.2 9.7 20l-2.3-1.8z" fill="#e9f7ff"/><path d="M9.5 11v.5M14.5 11v.5"/>'),
  confetti: svg('<path d="M4 20l4.5-11 6.5 6.5z" fill="#f5b92e"/><path d="M13 8c0-2 1-3.5 3-4M16 11c1.5-1 3-1 4.5 0M14.5 9.5L19 5M19.5 15v.5M10.5 4v.5"/>'),
  decoy: svg('<path d="M3.5 15.5v-3l3-1 2-3.5h6l2.5 3.5 3.5 1v3z" fill="#ff8be2" stroke-dasharray="3 2.6"/><circle cx="7.5" cy="16" r="1.8"/><circle cx="16.5" cy="16" r="1.8"/>'),
  repair: svg('<path d="M20 6.5l-3 3-2.5-2.5 3-3a5 5 0 0 0-6.5 6.3L4 17.3 6.7 20l7-7A5 5 0 0 0 20 6.5z" fill="#7cc95a"/>'),
};
export const COIN = '<i class="coin" aria-hidden="true"></i>';

const SUFFIX = ['th', 'st', 'nd', 'rd'];
export const ordinal = (n) => `${n}<sup>${SUFFIX[n] || 'th'}</sup>`;
export const clock = (t) => `${Math.floor(t / 60)}:${(Math.floor((t % 60) * 100) / 100).toFixed(2).padStart(5, '0')}`;
export const css = (hex) => `#${hex.toString(16).padStart(6, '0')}`;
export const num = (n) => Math.round(n).toLocaleString('en');
