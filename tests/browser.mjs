// Uses the browser already on this Mac when Playwright's own build is missing.
import { chromium } from 'playwright';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
const dir = `${homedir()}/Library/Caches/ms-playwright`;
const own = () => { try { return existsSync(chromium.executablePath()); } catch { return false; } };
export const launch = () => {
  if (own()) return chromium.launch();
  const d = readdirSync(dir).filter((x) => x.startsWith('chromium_headless_shell-')).sort().pop();
  const sub = readdirSync(`${dir}/${d}`).find((x) => x.startsWith('chrome-headless-shell'));
  return chromium.launch({ executablePath: `${dir}/${d}/${sub}/chrome-headless-shell` });
};
