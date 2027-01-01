import { VERSION_NAME } from '../core/dev.ts';
import type { Past, Session } from '../core/session.ts';
import { tongue } from '../core/tongue.ts';
import { type Input, type MenuItem, sure } from '../input/index.ts';
import type { Page } from './pages.ts';

/** What the pages may do to the game that waits behind them. */
export interface Hands {
  session: Session; input: Input<any>;
  /** Another run, for the player: from a place's data, with this seed, and with what is known of how that place was reached. */ go(from: unknown, seed?: number, past?: Past): void;
  /** The menu closes and the game goes on. */ resume(): void;
  /** One picture further, and the pause shows that one. */ on(): void;
  /** The scenes of the title, and one of them now, played by the autopilot. */ readonly scenes: readonly string[]; scene(name: string): void;
  /** The free camera takes over, and the menu closes. */ fly(): void;
  /** Nothing but what the camera itself writes. */ bare: boolean;
  /** Shows a text to read or to photograph. */ show(title: string, text: string): void;
  /** Values have moved: the rows are painted again, or, with `anew`, made again. */ repaint(anew?: boolean): void;
}
/** Six sliders and two rows below them: more do not fit on a page that is read from the sofa. */
const ROWS = 6; // and those two have ids that no slider can have: a game's own begin with a letter
const SPEEDS = [0, 0.1, 0.25, 0.5, 1, 2, 4];

/** What a tester hands over: words for whoever reads, and what whoever makes the game types to see the same. */
export function report(s: Session): string {
  const { run, dev, choices, spec } = s, { made } = s.assets.source, from = run.from === null ? '' : `, from ${JSON.stringify(run.from)}`;
  return `${spec.title}, ${made ? `build ${made.build}` : VERSION_NAME}, seed ${run.seed}, ${run.time.toFixed(0)} s into the run${from}: ${[choices.words, dev.words].filter(Boolean).join(', ') || 'nothing is changed'}\n./gecam play games/<name> --seed ${run.seed}${choices.flags ? ` --choose ${choices.flags}` : ''}${dev.flags ? ` --tune ${dev.flags}` : ''}`;
}

/** The dev mode, in the shape of a camcorder's service menu: pages of sliders and switches, for whoever tries the game out. */
export function servicePages(h: Hands): Page[] {
  const { session: s, input } = h, { dev } = s, neat = (v: number, step: number): string => v.toFixed(Math.max(0, Math.min(3, (String(step).split('.')[1] ?? '').length))), knobs = dev.knobs, pages: Page[] = [];
  const last = (): MenuItem[] => [
    sure(input, '.usual', "Back to the game's values", () => { dev.back(); h.repaint(true); }),
    { id: '.copy', label: 'Copy the values', hint: 'What you have changed, with build and seed, for whoever makes the game.', onSelect() { const text = report(s); void (navigator.clipboard?.writeText(text) ?? Promise.reject()).then(() => { this.label = 'Copied'; h.repaint(); }, () => h.show('The values', text)); } },
  ];
  for (let i = 0; i < Math.max(1, knobs.length); i += ROWS) pages.push({ id: i ? `tune${i / ROWS + 1}` : 'tune', name: i ? tongue.line('Tune {number}', { number: i / ROWS + 1 }) : 'Tune', items: [...knobs.slice(i, i + ROWS).map((k): MenuItem => {
    const row: MenuItem = { kind: 'slider', id: k.id, label: k.label, value: k.value, min: k.min, max: k.max, step: k.step, changed: Math.abs(k.value - k.usual) > k.step * 0.01, ...(k.later && k.label.length < 19 ? { note: 'next try' } : {}), format: (v) => `${neat(v, k.step)}${k.unit ? ` ${k.unit}` : ''}`, hint: k.later ? `The game has ${neat(k.usual, k.step)}. Counts from the next try on.` : `The game has ${neat(k.usual, k.step)}.`, onChange: (v) => { dev.turn(k.id, v); row.changed = Math.abs(v - k.usual) > k.step * 0.01; } }; return row;
  }), ...last()] });
  pages.push({ id: 'rules', name: 'Rules', items: [
    { kind: 'toggle', id: 'safe', label: 'Nothing hurts me', value: dev.rules.safe, hint: 'What the game itself decides still ends the run.', onChange: (v) => dev.set('safe', v) },
    { kind: 'toggle', id: 'endless', label: 'Nothing runs out', value: dev.rules.endless, hint: 'Ammunition, battery and breath.', onChange: (v) => dev.set('endless', v) },
  ] });
  pages.push({ id: 'time', name: 'Time', items: [
    { kind: 'choice', id: 'speed', label: 'Speed', value: String(dev.speed), options: SPEEDS.map((v) => ({ value: String(v), label: v ? `${v * 100}%` : 'Stands still' })), hint: 'With the free camera one can walk round what stands still.', onChange: (v) => { dev.speed = +v; } },
    { id: 'picture', label: 'One picture on', onSelect: () => h.on() },
    { kind: 'toggle', id: 'autopilot', label: 'The autopilot plays', value: dev.autopilot, hint: 'From where you are now.', onChange: (v) => { dev.autopilot = v; s.steer(); } },
  ] });
  // What only this game has to show, or to have out of the way.
  for (let i = 0, all = dev.toggles; i < all.length; i += ROWS + 2) pages.push({ id: i ? `own${i}` : 'own', name: i ? 'Others' : 'Switches', items: all.slice(i, i + ROWS + 2).map((t): MenuItem => ({ kind: 'toggle', id: t.id, label: t.label, value: t.on, onChange: (v) => dev.flip(t.id, v) })) });
  const tests = Object.keys(s.spec.challenges ?? {}); let test = tests[0] ?? '';
  const places = [...dev.places.keys()], { seed } = s.run; let to = places.at(-1) ?? '', take = h.scenes[0] ?? '';
  pages.push({ id: 'goto', name: 'Go to', items: [
    ...(places.length ? [{ kind: 'choice', id: 'place', label: 'Place', value: to, options: places.map((p) => ({ value: p, label: p })), hint: 'Every checkpoint that was reached since the page was opened.', onChange: (v) => { to = v; } } as MenuItem, { id: 'there', label: 'Go there', onSelect: () => { const p = dev.places.get(to); h.go(p?.data ?? {}, p?.seed, { marked: true, choices: '' }); } } as MenuItem] : []),
    ...(h.scenes.length ? [{ kind: 'choice', id: 'scene', label: 'Scene', value: take, options: h.scenes.map((p) => ({ value: p, label: p })), hint: 'The scenes of the title: the autopilot plays them.', onChange: (v) => { take = v; } } as MenuItem, { id: 'show', label: 'Show it', onSelect: () => h.scene(take) } as MenuItem] : []),
    ...(tests.length ? [{ kind: 'choice', id: 'challenge', label: 'Challenge', value: test, options: tests.map((p) => ({ value: p, label: p })), hint: 'You play it yourself, as somebody does whom 52in1 has sent into it.', onChange: (v) => { test = v; } } as MenuItem, { id: 'try', label: 'Play it', onSelect: () => { dev.tries(test); h.go(null); } } as MenuItem] : []),
    { id: 'start', label: 'From the start', onSelect: () => h.go(null, seed) }, { id: 'other', label: 'Another run', hint: `This one is number ${seed}.`, onSelect: () => h.go(null, seed + 1) },
    ...(s.run.over ? [] : ([['won', 'Win now'], ['lost', 'Lose now']] as const).map(([id, label]): MenuItem => ({ id, label, onSelect: () => { dev.byHand(); s.run.end({ won: id === 'won' }); h.resume(); } }))),
  ] });
  pages.push({ id: 'view', name: 'View', items: [
    { kind: 'toggle', id: 'readings', label: 'Readings', value: s.readings.on, hint: 'Pictures a second, processor, graphics card, and how long a press takes to be seen.', onChange: (v) => { s.readings.on = v; } },
    { kind: 'toggle', id: 'bare', label: 'Nothing written', value: h.bare, hint: 'Only what the camera itself writes.', onChange: (v) => { h.bare = v; } },
    { id: 'free', label: 'Free camera', hint: 'Goes through walls. The game goes on meanwhile.', onSelect: () => h.fly() },
  ] });
  return pages;
}
