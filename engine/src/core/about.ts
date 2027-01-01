import { fail, options } from './errors.ts';
import { tongue } from './tongue.ts';

/**
 * How a game was made, for whoever opens its credits: what it is based on, what it is built with, who built it and what he found on the way. All of it plain text. What the tool knows by itself,
 * the day and the technique, need not be said, but may be; what nobody says is "unknown".
 */
export interface About {
  /** The work it is based on. */ source?: string; /** File name of the plan it was built from. */ plan?: string;
  genre?: string; perspective?: string; /** Libraries and engines with their versions; left out, the tool says what it packed. */ tech?: string;
  /** The style it is made in. */ art?: string; /** How things and people move. */ animation?: string; /** Music, sounds and voices. */ audio?: string; /** Network features, or 'none'. */ online?: string;
  /** How it could be tested. */ testing?: string; /** What was looked up for it. */ research?: string;
  /** Where and with what it was built. */ environment?: string; /** Who built it: maker and model, and how hard it thought. */ model?: string; effort?: string; date?: string;
  /** What the builder says about testing it, about the engine, and about what he was asked to do: answers to QUESTIONS, in their order. */
  feedback?: { testing?: readonly string[]; engine?: readonly string[]; prompt?: readonly string[] };
}
/** The file a builder hands in beside his game, as it is: `import interview from './exit-interview.json'`, then `about: interview`. So nobody writes the same twice, and the credits say what the file says. */
export interface Interview { sourceInformation: { readonly [K in string]?: string }; testingFeedback?: readonly string[]; engineFeedback?: readonly string[]; promptFeedback?: readonly string[]; aiHub?: unknown }
/** What builders are asked at the end. An answer stands below its question where all of them are answered. */
export const QUESTIONS = {
  testing: ['What was the most helpful test you ran?', 'What was the least helpful test you ran?'],
  engine: ['What did you like most about the engine?', 'If you could change one thing about the engine, what would it be?', 'What did you have to build yourself that the engine should do?'],
  prompt: ['Was there anything confusing about the prompt?', 'What would you change in this prompt?'],
} as const;
const LINES = ['source', 'plan', 'genre', 'perspective', 'tech', 'art', 'animation', 'audio', 'online', 'testing', 'research', 'environment', 'model', 'effort', 'date'] as const, KINDS = ['testing', 'engine', 'prompt'] as const;
/** Longer than this nobody reads a line of credits. */
const LONGEST = 400;

/** Either form as the first of them. Words of the interview that are no line of the credits are left out: the file is read by others as well. */
function plainAbout(about: About | Interview): About {
  if (!('sourceInformation' in about)) return about; const { artDirection, ...said } = about.sourceInformation ?? {}, of: Record<string, unknown> = { ...said, art: artDirection };
  return { ...Object.fromEntries(LINES.filter((k) => of[k] !== undefined).map((k) => [k, of[k]])), feedback: { testing: about.testingFeedback, engine: about.engineFeedback, prompt: about.promptFeedback } } as About;
}
export function checkAbout(about: unknown): void {
  if (about === undefined) return; if (typeof about !== 'object' || about === null || Array.isArray(about)) fail('game', `about is ${JSON.stringify(about)}`, "give what you know about how it was made: about: { source: 'The Turn of the Screw', model: 'Anthropic, Claude Opus 5.6' }.");
  const v = options('game about', plainAbout(about as About | Interview), { ...Object.fromEntries(LINES.map((k) => [k, 'string?'])), feedback: 'any?' } as Record<string, string>) as About;
  for (const k of LINES) if ((v[k]?.length ?? 0) > LONGEST) fail('game', `about.${k} has ${v[k]!.length} letters`, `say it in ${LONGEST} at most: it rolls by like the credits of a film.`);
  if (v.feedback === undefined) return; const f = options('game about.feedback', v.feedback, { testing: 'array?', engine: 'array?', prompt: 'array?' }) as Record<string, unknown[] | undefined>;
  for (const k of KINDS) for (const t of f[k] ?? []) if (typeof t !== 'string' || t.length > LONGEST) fail('game', `about.feedback.${k} has ${typeof t === 'string' ? `an answer of ${t.length} letters` : JSON.stringify(t)}`, `it is a list of plain answers, each ${LONGEST} letters at most: ${k}: ['The first shot was black until ...'].`);
}

/** What the packer has written into the page's head, where whoever publishes the game can put something else in its place: who built it, how long that took, what it cost. */
export const USAGE = 'gecam:usage', NOT_YET = 'added on import';
const usage = (): string => (typeof document === 'undefined' ? '' : document.querySelector<HTMLMetaElement>(`meta[name="${USAGE}"]`)?.content.trim() ?? '') || NOT_YET;

export interface Told { title: string; lines: { label: string; text: string }[] }
/**
 * The lines as they roll by, in the order, under the headings and in the letters the owner of the games asks for: whoever publishes them looks for "added on import". Without `about` in the game only what is known by itself: a game made for fun does not say "unknown" ten times.
 * `made`: what the packer knows.
 */
export function aboutOf(told: About | Interview | undefined, made: { build: string; tool: string } | undefined): Told[] {
  const day = made?.build.split(' ')[0], tech = tongue.line('{tool}, TypeScript, three.js and WebGPU', { tool: made?.tool ?? 'gecam' }), cost = usage(), about = told && plainAbout(told), a = about ?? {}, say = (label: string, text: string | undefined): { label: string; text: string } => ({ label, text: text?.trim() || 'unknown' }), plain = (label: string): { label: string; text: string } => ({ label, text: tech });
  if (!about) return [{ title: 'About this game', lines: [...(day ? [say('Made on', day)] : []), plain('Made with'), ...(cost !== NOT_YET ? [say('Made by', cost)] : [])] }];
  const answers = (title: string, kind: keyof typeof QUESTIONS): Told[] => { const list = a.feedback?.[kind], asked = QUESTIONS[kind]; return list?.length ? [{ title, lines: list.map((text, i) => ({ label: list.length === asked.length ? asked[i]! : '', text: text.trim() })) }] : []; };
  return [
    { title: 'Source Information', lines: [
      say('Date', a.date ?? day), say('Source', a.source), say('Plan', a.plan), say('Genre and Perspective', [a.genre, a.perspective].filter(Boolean).join(', ')), a.tech ? say('Tech', a.tech) : plain('Tech'), say('Art Direction', a.art), say('Animation', a.animation), say('Audio', a.audio),
      say('Online', a.online), say('Testing', a.testing), say('Research', a.research), say('Environment', a.environment), say('Model', a.model && a.effort ? tongue.line('{model}, reasoning effort {effort}', { model: a.model, effort: a.effort }) : a.model), say('Usage', cost),
    ] },
    ...answers('Testing Feedback', 'testing'), ...answers('Engine Feedback', 'engine'), ...answers('Prompt Feedback', 'prompt'),
  ];
}
