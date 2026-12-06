import { existsSync } from 'node:fs';
import { chromium } from 'playwright';

export const chromePaths = [
  process.env.WARPGO_CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];
export function launchBrowser() {
  const executablePath=chromePaths.find(path=>path && existsSync(path));
  return chromium.launch({executablePath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage',
    '--use-angle=swiftshader','--enable-unsafe-swiftshader']});
}
