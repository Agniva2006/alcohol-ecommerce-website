// Syntax-checks every backend JS file with `node --check`.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const files = [];
(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith('.js')) files.push(full);
  }
})(root);

let failed = 0;
for (const file of files) {
  const res = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (res.status !== 0) {
    failed += 1;
    console.error(`✗ ${path.relative(root, file)}\n${res.stderr || res.stdout}`);
  }
}
if (failed) {
  console.error(`Lint failed: ${failed}/${files.length} files have syntax errors.`);
  process.exit(1);
}
console.log(`✓ Lint passed: ${files.length} backend files parse cleanly.`);
