/**
 * What hands are heard doing, told from the words of a prompt: 'Open the drawer', 'Search', 'Take the pills'. So `player.usable()` is not silent where the game itself plays nothing.
 * The packer reads the same list (tools/lib/library.mjs), so nothing is imported here.
 */
const any = (words: string): RegExp => new RegExp(`\\b(?:${words})\\b`, 'i');
const OPEN = any('open|search|check|empty|raid|ransack|rummage|loot|look in|look into|look inside|hide in'), SHUT = any('close|shut'), MOVE = any('open|raise|lift|lower|pull|pull up|pull down|let down|draw|close|shut');
const TAKE = any('take|grab|get|pick up|collect|pocket|steal|count|shake|swallow|drop|give|put|use|empty|search|open');
const DRAWER = any('drawers?|desk|dresser|nightstand|(?:file|filing) cabinet'), FRIDGE = any('fridge|refrigerator|freezer|icebox'), CUPBOARD = any('cupboards?|cabinets?|wardrobe|closet|locker|pantry'), WINDOW = any('windows?');
/** The first line whose verb and thing both stand in the prompt. */
const RULES: readonly (readonly [verb: RegExp, thing: RegExp, id: string])[] = [
  [OPEN, DRAWER, 'drawer_open'], [SHUT, DRAWER, 'drawer_close'], [OPEN, FRIDGE, 'fridge_open'], [SHUT, FRIDGE, 'fridge_close'], [OPEN, CUPBOARD, 'cupboard_open'], [SHUT, CUPBOARD, 'cupboard_close'],
  [MOVE, any('curtains?|drapes'), 'curtain'], [MOVE, any('blinds?|shutters?'), 'blinds'], [any('open|raise|lift'), WINDOW, 'window_open'], [SHUT, WINDOW, 'window_close'],
  [TAKE, any('(?:plastic|carrier|shopping|grocery|bin|trash|garbage|rubbish) bags?'), 'plastic_bag'], [any('open|close|zip|unzip'), any('bag|backpack|rucksack|suitcase|holdall|purse|handbag|tent|jacket'), 'zipper'],
  [TAKE, any('pills?|tablets|painkillers|medicine|medication'), 'pills_rattle'], [TAKE, any('coins?'), 'coins'], [TAKE, any('(?:car |house |spare )?keys?'), 'keys_jingle'], [any('take|move|clear|wash|smash|put|stack|do'), any('dishes|plates|crockery'), 'dishes'],
  [any('take|grab|get|pick up|draw|holster|put away|drop'), any('gun|pistol|revolver|rifle|shotgun|weapon'), 'gun_handling'], [any('take|grab|get|pick up|read|open|look at'), any('notes?|letter|diary|map|papers?|files?|newspaper|page|document|notebook|log ?book'), 'paper'],
  [any('sit|move|push|pull|drag|take|grab|wedge|block|climb|stand'), any('chair|stool'), 'chair_scrape'], [any('lie|sit|sleep|rest|get in|get into|get on|get up|jump|stand'), any('bed|mattress|bunk'), 'bed_creak'], [any('kick'), any('(?:the|a|an|tin|beer|soda|empty) cans?'), 'can_kick'],
];
const SEARCH = any('search|rummage|ransack|frisk|loot'), PLANTS = any('bush|bushes|hedge|undergrowth|leaves|hay|straw|reeds|corn|brush'), CLOTHES = any('him|her(?! \\w)|body|corpse|suspect|coat|jacket|clothes');

/** `once` when it is done; `search` goes on for as long as the button is held. */
export interface Handling { once: string | null; search: string | null }
export function handling(label: string, person = false): Handling {
  return { once: person ? null : RULES.find(([verb, thing]) => verb.test(label) && thing.test(label))?.[2] ?? null, search: !SEARCH.test(label) ? null : person || CLOTHES.test(label) ? 'cloth_move' : PLANTS.test(label) ? 'crawl_brush' : 'rummage' };
}
/** Every sound the prompts in the source of a game may call for. Prompts are put together from pieces (`Take ${name}`), so verb and thing may stand in different strings; long ones are talk. */
export function handled(source: string): string[] {
  const said = [...source.matchAll(/(['"`])((?:\\.|(?!\1)[^\\\n]){2,42})\1/g)].map((m) => m[2]).join('\n'), ids = RULES.filter(([verb, thing]) => verb.test(said) && thing.test(said)).map((r) => r[2]);
  if (SEARCH.test(said)) ids.push('rummage', 'cloth_move', ...(PLANTS.test(said) ? ['crawl_brush'] : [])); return [...new Set(ids)];
}

interface Playing { stop(fade?: number): void; readonly done: boolean }
/** Follows the player's hands. `play` hands back null for what is not here (yet); `need` fetches it. */
export class Hands<At> {
  /** When the game, or a house, last played something near by: to that nothing is added. */
  asked = -1;
  private o: { need: (id: string) => void; play: (id: string, at: At) => Playing | null };
  private label = '';
  private known = new Set<string>();
  private what: Handling = { once: null, search: null };
  private busy: Playing | null = null;
  private holding = false;
  private was = 0;
  private next = 0;
  private due: { id: string; at: At; from: number; t: number }[] = [];
  constructor(o: Hands<At>['o']) { this.o = o; }
  /** Somewhere in the game there is a prompt with these words: at the moment of use it would be too late to fetch its sound. */
  expect(label: string): void { if (this.known.has(label)) return; this.known.add(label); const { once, search } = handling(label); for (const id of [once, search]) if (id) this.o.need(id); }
  /** `u`: the thing the prompt is about; `used`: it was used in this very step. */
  step(now: number, u: { label: string; hold: number; held: number } | null, person: boolean, used: boolean, at: () => At): void {
    if (u && u.label !== this.label) { this.label = u.label; this.what = handling(u.label, person); this.expect(u.label); if (person && this.what.search) this.o.need(this.what.search); }
    // Only while it grows: a thing taken away in the middle of it keeps its last number.
    const { once, search } = this.what, held = !!u && !!search && u.held > this.was; this.was = u?.held ?? 0;
    if (held && !this.holding) { this.holding = true; this.next = now; if (once && this.o.play(once, at())) this.next = now + 0.6; }
    if (held && now >= this.next && (!this.busy || this.busy.done)) this.busy = this.o.play(search!, at());
    if (!held && this.holding) { this.holding = false; this.busy?.stop(0.2); this.busy = null; }
    // One step later, for what `use` starts may be a script: only then it is known whether the game plays something of its own.
    if (this.due.length) this.due = this.due.filter((d) => { if (this.asked >= d.from) return false; if (now < d.t) return true; this.o.play(d.id, d.at); return false; });
    if (used && u && !(search && u.hold > 0)) { let t = now + 0.01; for (const id of [once, search]) if (id) { this.due.push({ id, at: at(), from: now, t }); t += 0.6; } }
  }
}
