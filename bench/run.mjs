#!/usr/bin/env node
// Gives a brief to a fresh Claude agent, with or without the engine, and records what it cost.
//   node bench/run.mjs <engine|baseline> <brief number> [--round name] [--effort high] [--model id]
// The agent sees only its own folder: BRIEF.md, and for the engine arm a fresh clone of this repository.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

const [arm, num, ...rest] = process.argv.slice(2);
const flag = (n, d) => { const i = rest.indexOf('--' + n); return i < 0 ? d : rest[i + 1]; };
if (!['engine', 'baseline'].includes(arm) || !num) { console.error('usage: node bench/run.mjs <engine|baseline> <1-5> [--round r1] [--effort high]'); process.exit(2); }
const repo = path.resolve(import.meta.dirname, '..'), briefs = path.join(repo, 'bench/briefs');
const brief = fs.readdirSync(briefs).find((f) => f.startsWith(num + '-')) ?? (() => { throw new Error(`no brief starts with ${num}-`); })();
const id = `${arm}-${brief.replace('.md', '')}`, home = path.join(os.homedir(), 'gecam-bench', flag('round', 'r1'), id);
if (fs.existsSync(path.join(home, 'result.json'))) { console.error(`${home} already has a result; use another --round`); process.exit(2); }
fs.rmSync(home, { recursive: true, force: true });
const work = path.join(home, 'work'); fs.mkdirSync(work, { recursive: true });
fs.writeFileSync(path.join(work, 'BRIEF.md'), fs.readFileSync(path.join(briefs, brief), 'utf8') + '\n' + fs.readFileSync(path.join(briefs, '_every-game.md'), 'utf8'));

const common = `Build the game described in BRIEF.md in this folder. Read it first. Deliver the finished game as game.html in this folder.
Work only inside this folder; do not read or use anything elsewhere on this machine except installed programs. The machine has an RTX 4070 SUPER, Node 24, Google Chrome 159, Blender 5, ffmpeg and ImageMagick, and an internet connection.
Headless Chrome reaches the graphics card only when started directly (not with Playwright's default arguments) with: google-chrome --headless=new --use-angle=vulkan --enable-features=Vulkan --disable-vulkan-surface --enable-unsafe-webgpu. The first requestAdapter() after launch can return null, so retry. Other people use this machine: stop only processes you started.
You work alone from start to finish: nobody will answer questions. When the game is finished, reply with a short summary.`;
const prompt = arm === 'baseline' ? common : `${common}
An engine for exactly this kind of game is in ./engine, already set up. Read ./engine/GUIDE.md first: it replaces reading the source. Use its tools.`;
if (arm === 'engine') {
  execFileSync('git', ['clone', '--quiet', '--depth', '1', 'file://' + repo, path.join(work, 'engine')], { stdio: 'inherit' });
  fs.rmSync(path.join(work, 'engine/bench'), { recursive: true, force: true });
  // The downloads of ./setup (Chrome, voice model) are shared, so that five agents do not fetch them five times.
  // Hard links, not one link to the outside: the agent is told to stay inside its folder.
  if (fs.existsSync(path.join(repo, '.tools'))) execFileSync('cp', ['-al', path.join(repo, '.tools'), path.join(work, 'engine/.tools')]);
  execFileSync('./setup', [], { cwd: path.join(work, 'engine'), stdio: 'inherit' });
}
const TOOLS = 'Bash,Read,Write,Edit,WebSearch,WebFetch,Task,Monitor,TaskStop';
const args = ['-p', prompt, '--safe-mode', '--model', flag('model', 'claude-opus-5-6'), '--effort', flag('effort', 'high'), '--output-format', 'stream-json', '--verbose',
  '--permission-mode', 'acceptEdits', '--permission-prompts', 'none', '--tools', TOOLS, '--allowedTools', ...TOOLS.split(',')];
const t0 = Date.now(), log = fs.createWriteStream(path.join(home, 'transcript.jsonl'));
const env = { ...process.env }; for (const k of Object.keys(env)) if (/^CLAUDE(CODE|_CODE)|^CLAUDE_(?!CONFIG)/.test(k)) delete env[k];
const child = spawn('claude', args, { cwd: work, env, stdio: ['ignore', 'pipe', 'pipe'] });
child.stderr.pipe(fs.createWriteStream(path.join(home, 'stderr.log'))); child.stdout.pipe(log);
child.on('close', (code) => log.end(() => {
  const r = summarise(path.join(home, 'transcript.jsonl'));
  const game = path.join(work, 'game.html'), out = { id, code, minutes: +((Date.now() - t0) / 60000).toFixed(1), game: fs.existsSync(game) ? { mb: +(fs.statSync(game).size / 1e6).toFixed(2) } : null, ...r };
  fs.writeFileSync(path.join(home, 'result.json'), JSON.stringify(out, null, 2)); console.log(JSON.stringify(out, null, 2)); process.exit(code ?? 1);
}));

/** Token counts per kind, each API message counted once, subagents included. */
export function summarise(file) {
  const seen = new Map(); let turns = 0, final; const tools = {};
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line) continue; let j; try { j = JSON.parse(line); } catch { continue; }
    if (j.type === 'assistant' && j.message?.usage) { seen.set(j.message.id, j.message.usage); for (const c of j.message.content ?? []) if (c.type === 'tool_use') tools[c.name] = (tools[c.name] ?? 0) + 1; }
    if (j.type === 'result') { final = j; turns = j.num_turns; }
  }
  const t = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };
  for (const u of seen.values()) { t.input += u.input_tokens ?? 0; t.cacheWrite += u.cache_creation_input_tokens ?? 0; t.cacheRead += u.cache_read_input_tokens ?? 0; t.output += u.output_tokens ?? 0; }
  const m = Object.values(final?.modelUsage ?? {}).reduce((a, u) => ({ input: a.input + (u.inputTokens ?? 0), cacheWrite: a.cacheWrite + (u.cacheCreationInputTokens ?? 0), cacheRead: a.cacheRead + (u.cacheReadInputTokens ?? 0), output: a.output + (u.outputTokens ?? 0) }), { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 });
  const use = m.output ? m : t;
  return { tokens: { ...use, new: use.input + use.cacheWrite + use.output, total: use.input + use.cacheWrite + use.cacheRead + use.output }, costUsd: final?.total_cost_usd, turns, tools, said: String(final?.result ?? '').slice(0, 1500) };
}
