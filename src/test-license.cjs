// Check the actual download, including the copyright and permission notice.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8').replace(/\r\n/g, '\n');
const notice = read('LICENSE').trimEnd();
const page = read('Scanbench.html');
assert.match(notice, /^MIT License\n\nCopyright /);
assert.equal(page.split(notice).length, 2, 'Expected exactly one full license notice');
assert.ok(page.includes('<!--\n' + notice + '\n-->'));
assert.ok(!page.includes('SCANBENCH_LICENSE'));
assert.ok(Buffer.from(page).subarray(0, 1024).includes('<meta charset="utf-8">'));
console.log('PASS • Standalone HTML includes the complete MIT license once and declares UTF-8 early.');
