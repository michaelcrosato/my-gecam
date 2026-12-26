// Which game this is, whatever its title says, and which build of it: goes into every packed file as made.json.
import { execFileSync } from 'node:child_process'; import { randomBytes } from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path';
import { ROOT } from './library.mjs';

/**
 * The game's own name for as long as it lives: ten letters by chance, written beside it as `id` with the first build. What players keep in their browsers hangs on it, so it belongs to the game
 * like its source: another game with the same title has another one, and a new build has the same. Whoever begins a game with a copy of another one's folder has copied its name as well, and has to hear it.
 */
export function identityOf(dir) {
  const idIn = (d) => { try { return fs.readFileSync(path.join(d, 'id'), 'utf8').trim(); } catch { return ''; } }, here = path.resolve(dir), f = path.join(dir, 'id'), had = idIn(here);
  if (/^[a-z0-9]{6,24}$/.test(had)) {
    const all = path.dirname(here), twin = fs.readdirSync(all).map((n) => path.join(all, n)).find((d) => idIn(d) === had && fs.realpathSync(d) !== fs.realpathSync(here)); if (!twin) return had; // a link to this very folder is no other game
    const [a, b] = [here, twin].map((d) => path.relative(process.cwd(), d) || '.');
    throw new Error(`${a} and ${b} have the same id, "${had}": best scores, settings and places that players keep in their browsers would be one and the same for both\n  Fix: if ${a} is the new one, delete ${path.join(a, 'id')} and build again: it gets an id of its own. If ${b} is, do that there. The older game keeps its id, or its players begin without what they had kept.`);
  }
  if (had) throw new Error(`${path.relative(process.cwd(), f)} holds "${had.slice(0, 40)}"\n  Fix: it is the game's name in the browsers of its players, 6 to 24 small letters and digits. Put back what stood there, or delete the file: then the game gets a new one, and players begin without what they had kept.`);
  const id = [...randomBytes(10)].map((b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b & 31]).join(''); fs.writeFileSync(f, `${id}\n`); return id;
}
/** '2026-12-25 8c3fa2a': the day, and the engine as it was then; a + for one that was changed since. */
export function buildStamp(now = new Date()) {
  const git = (...a) => { try { return execFileSync('git', ['-C', ROOT, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } }, at = git('rev-parse', '--short', 'HEAD');
  return `${now.toISOString().slice(0, 10)}${at ? ` ${at}${git('status', '--porcelain', '--untracked-files=no', '--', 'engine') ? '+' : ''}` : ''}`;
}
/**
 * What has to stand readable in the page's head, for the game itself is packed. "added on import" is where whoever publishes the game writes who built it, how long that took and what it cost: the
 * credits show what stands there. And that the page reads the player's 52in1 settings.
 */
export const HEAD = '<meta name="gecam:usage" content="added on import"><!-- The game reads the player\'s 52in1 settings from window.AIHubSettings. -->';
export const made = (dir) => ({ id: identityOf(dir), build: buildStamp(), tool: `gecam ${JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version}` });
