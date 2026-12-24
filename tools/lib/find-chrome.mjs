// Which browser to use: CHROME_PATH, the one ./setup downloaded, or the one installed on the machine.
import fs from 'node:fs'; import path from 'node:path';
const OWN = path.resolve(import.meta.dirname, '../../.tools/chrome');
export function findChrome() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const own = ['chrome-linux64/chrome', 'chrome-win64/chrome.exe', 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing', 'chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'].map((p) => path.join(OWN, p)).find((p) => fs.existsSync(p));
  if (own) return own;
  const names = process.platform === 'darwin' ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'] : process.platform === 'win32' ? ['ProgramFiles', 'ProgramFiles(x86)', 'LocalAppData'].filter((v) => process.env[v]).map((v) => path.join(process.env[v], 'Google/Chrome/Application/chrome.exe')) : ['google-chrome', 'google-chrome-stable'].flatMap((n) => (process.env.PATH ?? '').split(':').map((d) => path.join(d, n)));
  return names.find((p) => fs.existsSync(p)) ?? null;
}
