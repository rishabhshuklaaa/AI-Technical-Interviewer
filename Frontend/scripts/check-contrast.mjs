import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chartTextContrastPairs } from '../src/utils/chartTheme.js';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const css = fs.readFileSync(path.join(scriptDir, '../src/index.css'), 'utf8');
const tokens = Object.fromEntries(
  [...css.matchAll(/--([\w-]+)\s*:\s*(#[\da-fA-F]{3,8})\s*;/g)]
    .map(([, name, value]) => [name, value]),
);

const rgb = (hex) => {
  const value = hex.slice(1);
  const full = value.length === 3 ? [...value].map((digit) => digit + digit).join('') : value.slice(0, 6);
  return [0, 2, 4].map((offset) => parseInt(full.slice(offset, offset + 2), 16) / 255);
};
const luminance = (hex) => rgb(hex)
  .map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
  .reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);
const contrast = (foreground, background) => {
  const first = luminance(foreground);
  const second = luminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
};

const checks = [];
const addCheck = (label, foreground, background) => {
  if (!foreground || !background) throw new Error(`Missing colour token for ${label}.`);
  checks.push({ label, foreground, background, ratio: contrast(foreground, background) });
};
const lightSurfaces = ['bg', 'surface', 'surface-2'];
for (const textToken of ['text', 'text-muted', 'text-subtle']) {
  for (const surfaceToken of lightSurfaces) {
    addCheck(`--${textToken} on --${surfaceToken}`, tokens[textToken], tokens[surfaceToken]);
  }
}
for (const accentToken of ['accent-teal', 'accent-indigo', 'accent-emerald', 'accent-amber', 'accent-rose']) {
  for (const surfaceToken of lightSurfaces) {
    addCheck(`--${accentToken} on --${surfaceToken}`, tokens[accentToken], tokens[surfaceToken]);
  }
}
addCheck('--text-inverse on chart tooltip', tokens['text-inverse'], '#0f172a');
addCheck('--text-inverse on blue header', tokens['text-inverse'], '#2458d8');
addCheck('Auth hero text on deepest blue', '#ffffff', '#173da9');
addCheck('Auth hero text on middle blue', '#ffffff', '#2458d8');
addCheck('Auth hero text on lightest blue', '#ffffff', '#3269e3');
addCheck('Auth toggle selected text on pill', '#ffffff', '#3268e2');
addCheck('Disabled control text', tokens['text-muted'], '#e2e8f0');
for (const [label, foreground, background] of chartTextContrastPairs) addCheck(label, foreground, background);

let failed = false;
for (const result of checks) {
  const threshold = result.label.includes('large') ? 3 : 4.5;
  const passed = result.ratio >= threshold;
  if (!passed) failed = true;
  console.log(`${passed ? 'PASS' : 'FAIL'} ${result.label}: ${result.ratio.toFixed(2)}:1 (required ${threshold}:1)`);
}
if (failed) process.exitCode = 1;
else console.log(`All ${checks.length} colour-pair checks meet WCAG contrast requirements.`);
