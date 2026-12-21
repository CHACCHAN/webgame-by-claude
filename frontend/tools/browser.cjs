// Shared by the local capture and measurement tools. A feature image can
// have the CLI and its matched browser before the devcontainer's postCreate
// symlink exists. Resolve the installed revision without downloading one.
const { existsSync } = require('node:fs');
const path = require('node:path');

function playwright() {
  if (process.env.PW_MODULE) return require(process.env.PW_MODULE);
  const cli = path.resolve(path.dirname(process.execPath), '../lib/node_modules/@playwright/cli');
  for (const [id, base] of [
    ['playwright', __dirname], ['playwright-core', __dirname],
    ['playwright-core', cli], ['playwright', path.resolve(__dirname, '../../e2e')],
  ]) {
    let file;
    try {
      file = require.resolve(id, { paths: [base] });
    } catch (e) {
      if (e.code === 'MODULE_NOT_FOUND') continue;
      throw e;
    }
    return require(file);
  }
  throw new Error('Playwright is unavailable. Set PW_MODULE to the installed playwright or playwright-core module.');
}

const { chromium } = playwright();
function browserPath() {
  // Keep explicit paths authoritative. The one exception is the project's
  // own link, which may be missing or point at a previous Chromium revision.
  const link = '/opt/chrome/chrome';
  const choice = process.env.CHROME;
  if (choice && choice !== link) return choice;
  return [link, '/usr/bin/google-chrome', chromium.executablePath()].find(file => file && existsSync(file));
}

module.exports = { chromium, executablePath: browserPath() };
