/**
 * Narrower kits. A place without a seed is another one in every run, so a packed game holds everything it may ever need: its kit. With some options that is
 * far less, and those have kits of their own: `place:street:suburb` beside `place:street`. From narrow to wide: the first whose options fit is the one.
 * Only plain data: library/make/models/kits.mjs makes the kits from it and writes it into the index, where the packer (tools/lib/library.mjs) reads it.
 */
export interface Narrow {
  /** What the generator takes when the option is left out. */
  defaults: Record<string, unknown>;
  /** All words an option knows, if it knows words. */
  words: Record<string, readonly string[]>;
  kits: readonly { name: string; when: Record<string, unknown> }[];
}
const STATES = ['tidy', 'lived_in', 'squalid', 'abandoned', 'christmas', 'birthday'], KINDS = ['main', 'rowhouses', 'suburb', 'tokyo', 'desert'];
export const NARROW: Record<string, Narrow> = {
  // Fronts: a street without houses one can walk into, which weigh more than the street.
  street: { defaults: { kind: 'main', enter: 0, open: [] }, words: { kind: KINDS }, kits: KINDS.flatMap((kind) => [...(kind === 'tokyo' ? [] : [{ name: `${kind}:fronts`, when: { kind, enter: 0, open: [] } }]), { name: kind, when: { kind } }]) },
  house: { defaults: { state: 'lived_in', garden: true }, words: { state: STATES }, kits: [{ name: 'abandoned', when: { state: 'abandoned' } }, { name: 'no_garden', when: { garden: false } }] },
  rowhouse: { defaults: { state: 'squalid', street: true }, words: { state: STATES }, kits: [{ name: 'abandoned', when: { state: 'abandoned' } }, { name: 'no_street', when: { street: false } }] },
  cabin: { defaults: { state: 'abandoned' }, words: { state: STATES }, kits: [{ name: 'abandoned', when: { state: 'abandoned' } }] },
};
/** The kit for a call of g.place.<name>: 'place:street:suburb:fronts', or 'place:shop' where there is only the one. */
export function kitOf(name: string, options: Record<string, unknown> | undefined): string {
  const n = Object.hasOwn(NARROW, name) ? NARROW[name] : null, same = (p: unknown, q: unknown) => p === q || (Array.isArray(p) && Array.isArray(q) && !p.length && !q.length);
  const k = n?.kits.find(({ when }) => Object.entries(when).every(([key, want]) => same(options?.[key] ?? n.defaults[key], want)));
  return `place:${name}${k ? `:${k.name}` : ''}`;
}
