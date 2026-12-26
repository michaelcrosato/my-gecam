/**
 * Long searches with small answers: where in a country aircraft can land, for one. The packer plays a game once anyway; what was worked out then goes into the file, and a player's page
 * looks it up. A question has to name everything its answer depends on. What stands in no list is worked out as ever, and comes out the same.
 */
const answers = new Map<string, string>();
export function known<T>(question: readonly unknown[], work: () => T): T {
  const key = JSON.stringify(question); let text = answers.get(key); if (text === undefined) answers.set(key, (text = JSON.stringify(work()))); return JSON.parse(text) as T; // one way for both, so that both give the same
}
/** Every answer so far, for the packer. */
export const learned = (): Record<string, string> => Object.fromEntries(answers);
export function learn(list: Record<string, string>): void { for (const [k, v] of Object.entries(list)) answers.set(k, v); }
