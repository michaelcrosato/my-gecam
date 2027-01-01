// Line icons for touch buttons on a 24 x 24 grid, keyed by the action names of the presets. A game gives its own actions one of these, or a line of its own: `phone: { icon: 'record' }`, `phone: { icon: 'M4 12H20' }`.
const I: Record<string, string> = {
  fire: 'M12 2.5V7M12 17V21.5M2.5 12H7M17 12H21.5M12 7.5A4.5 4.5 0 1 0 12 16.5A4.5 4.5 0 1 0 12 7.5Z', aim: 'M12 3.5A8.5 8.5 0 1 0 12 20.5A8.5 8.5 0 1 0 12 3.5ZM12 8.5V15.5M8.5 12H15.5',
  jump: 'M12 17V4.5M6 10.5L12 4.5L18 10.5M6 21H18', crouch: 'M12 3V14.5M6 9L12 15L18 9M6 20.5H18', reload: 'M19 12A7 7 0 1 1 16.8 6.9M19.5 3V7.8H14.7',
  interact: 'M8 13V6A1.6 1.6 0 0 1 11.2 6V11.5M11.2 11V4.6A1.6 1.6 0 0 1 14.4 4.6V11.5M14.4 11V6.4A1.6 1.6 0 0 1 17.6 6.4V14.5A6.5 6.5 0 0 1 11.1 21C7.9 21 6.4 19.2 4.5 15.7L3.6 14.1A1.6 1.6 0 0 1 6.3 12.4L8 14.5',
  light: 'M7 7.5H17V10L14.2 13V22H9.8V13L7 10ZM12 15.5V17.5M12 4.5V1.8M6.8 5L4.8 2.9M17.2 5L19.2 2.9', zoom: 'M10.5 4A6.5 6.5 0 1 0 10.5 17A6.5 6.5 0 1 0 10.5 4ZM15.5 15.5L21 21M10.5 7.5V13.5M7.5 10.5H13.5', nightShot: 'M20 14.5A8.3 8.3 0 1 1 9.5 4A6.7 6.7 0 0 0 20 14.5Z',
  run: 'M5 5L12 12L5 19M12 5L19 12L12 19', notes: 'M6 3H15L19 7V21H6ZM9.5 11H15.5M9.5 15.5H15.5', map: 'M3 6L9 3.5L15 6L21 3.5V18L15 20.5L9 18L3 20.5ZM9 3.5V18M15 6V20.5', pause: 'M8.5 5V19M15.5 5V19',
  record: 'M12 5A7 7 0 1 0 12 19A7 7 0 1 0 12 5Z', camera: 'M3 7H15V17H3ZM15 11L21 7.5V16.5L15 13', horn: 'M4 10V14H7L13 18V6L7 10ZM16 9A4.2 4.2 0 0 1 16 15M18.5 6.5A8 8 0 0 1 18.5 17.5', shout: 'M3.5 9.5V14.5H7L16.5 19V5L7 9.5ZM7 14.5L8.4 20H11L9.8 15.8M19 9.6A3.4 3.4 0 0 1 19 14.4',
  handbrake: 'M12 3.5A8.5 8.5 0 1 0 12 20.5A8.5 8.5 0 1 0 12 3.5ZM10 16V8H12.7A2.5 2.5 0 0 1 12.7 13H10', brake: 'M5.5 4H18.5V14H5.5ZM12 14V20.5M9 7V11M12 7V11M15 7V11', throttle: 'M8 3H16V21H8ZM11 7.5H13M11 11.5H13M11 15.5H13',
  shiftUp: 'M12 20V5M6 11L12 5L18 11', shiftDown: 'M12 4V19M6 13L12 19L18 13', headlights: 'M11 5H9A7 7 0 0 0 9 19H11ZM14.5 7.5L21 6.5M14.5 12H21M14.5 16.5L21 17.5', lookBack: 'M9 19H15A5 5 0 0 0 15 9H4.5M9 4.5L4.5 9L9 13.5',
  autoFocus: 'M4 9V4H9M15 4H20V9M20 15V20H15M9 20H4V15M12 9.5V14.5M9.5 12H14.5', melee: 'M4 20L8 16M6 13L11 18M8.5 15.5L19.5 4.5V8L11 16', grenade: 'M12 8.5A6 6 0 1 0 12 20.5A6 6 0 1 0 12 8.5ZM9.5 8.5V5H14.5V8.5M14.5 6L19 8.5V12', gadget: 'M12 3L20 7.5V16.5L12 21L4 16.5V7.5ZM4 7.5L12 12L20 7.5M12 12V21',
  nextWeapon: 'M4 8H19M15 4L19 8L15 12M20 16H5M9 12L5 16L9 20', missile: 'M4 20L7.5 16.5M7 13L11 17M9 15L17 7C18.5 5.5 20 4 20 4M13 7H17V11', gear: 'M12 3V10.5M12 11A4.5 4.5 0 1 0 12 20A4.5 4.5 0 1 0 12 11ZM6 3H18', flaps: 'M3 10L14 8L21 10.5L14 12.5L3 12ZM15 15L21 19',
  airbrake: 'M12 7A5 5 0 1 0 12 17A5 5 0 1 0 12 7ZM5.2 4.5A10.5 10.5 0 0 0 5.2 19.5M18.8 4.5A10.5 10.5 0 0 1 18.8 19.5', boost: 'M12 21C8 21 6 18.4 6 15.4C6 11 11 9 11 3C15 5 18 9.5 18 14.5C18 18.5 16 21 12 21Z', steady: 'M8 3.5H16V9H8ZM12 9L6 21M12 9L18 21M12 9V21', close: 'M6 6L18 18M18 6L6 18',
};
const ALIAS: Record<string, string> = { sprint: 'run', reset: 'reload', focus: 'autoFocus' };
const FILLED = new Set(['record', 'pause']);
/** The names of all of them. */
export const ICONS: readonly string[] = [...Object.keys(I), ...Object.keys(ALIAS)];
/** A line of a game's own, in the language of SVG paths. */
export const drawn = (name: string): boolean => /^M[\d\s.,MmLlHhVvCcSsQqTtAaZz-]+$/.test(name);
/** The picture of an action: what the game has chosen for it, or the one of its name. */
const chosen = (name: string, def: object): string => { const { phone } = def as { phone?: false | { readonly icon?: string } }; return (phone && phone.icon) || name; };
export const iconOf = (name: string, def: object): string | null => icon(chosen(name, def)), pathOf = (name: string, def: object): string | null => lineOf(chosen(name, def));
/** The line itself, or null if there is none of that name. */
export const lineOf = (name: string): string | null => (drawn(name) ? name : I[ALIAS[name] ?? name] ?? null);
export function icon(name: string): string | null {
  const key = ALIAS[name] ?? name, d = lineOf(name); if (!d) return null;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true" fill="${FILLED.has(key) && key !== 'pause' ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="${key === 'pause' ? 3.6 : 1.9}" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
}
