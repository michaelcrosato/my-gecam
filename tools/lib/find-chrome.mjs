// Which browser to use: CHROME_PATH, the one ./setup downloaded, or the one installed on the machine. One place for all who ask: the command line, ./setup, and tests that are run by themselves.
import fs from 'node:fs'; import path from 'node:path';
const OWN = path.resolve(import.meta.dirname, '../../.tools/chrome');
/** Its path, or null. `chromium: false`: only Chrome itself, for whoever could still download one. Where there is none for the machine (Linux on ARM) Chromium does as well. */
export function findChrome({ chromium = true } = {}) {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const own = ['chrome-linux64/chrome', 'chrome-win64/chrome.exe', 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing', 'chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'].map((p) => path.join(OWN, p)).find((p) => fs.existsSync(p));
  if (own) return own;
  const names = process.platform === 'darwin' ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ...(chromium ? ['/Applications/Chromium.app/Contents/MacOS/Chromium'] : [])] : process.platform === 'win32' ? ['ProgramFiles', 'ProgramFiles(x86)', 'LocalAppData'].filter((v) => process.env[v]).map((v) => path.join(process.env[v], 'Google/Chrome/Application/chrome.exe')) : ['google-chrome', 'google-chrome-stable', 'google-chrome-beta', ...(chromium ? ['chromium', 'chromium-browser'] : [])].flatMap((n) => (process.env.PATH ?? '').split(path.delimiter).filter(Boolean).map((d) => path.join(d, n)));
  return names.find((p) => fs.existsSync(p)) ?? null;
}
