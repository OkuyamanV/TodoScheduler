const { spawnSync } = require('node:child_process');
const path = require('node:path');

// Run each suite in its own process to isolate VM globals and mocked APIs.
const suites = [
    'regression', 'ui-logic', 'manager', 'weekly-modal',
    'queue', 'settings', 'choice-menu', 'toast', 'effects', 'check-button', 'shop-header'
];

let passed = 0;
const failed = [];
for (const suite of suites) {
    console.log('\n=== ' + suite + ' ===');
    const result = spawnSync(process.execPath, [path.join(__dirname, 'test-' + suite + '.cjs')], {
        cwd: path.resolve(__dirname, '..'),
        env: { ...process.env, TZ: 'Asia/Tokyo' },
        encoding: 'utf8',
        timeout: 60_000,
        maxBuffer: 8 * 1024 * 1024
    });
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    const groups = (result.stdout || '').split(/\r?\n/).filter(line => line.startsWith('PASS ')).length;
    passed += groups;
    if (result.error || result.status !== 0 || groups === 0) {
        if (result.error) console.error(result.error);
        failed.push(suite);
        console.error('FAIL ' + suite + ' (exit: ' + result.status + ', signal: ' + result.signal + ')');
    } else {
        console.log('OK ' + suite + ': ' + groups + ' groups');
    }
}
console.log('\n' + passed + ' passed groups; ' + (suites.length - failed.length) + '/' + suites.length + ' suites passed.');
if (failed.length) {
    console.error('Failed suites: ' + failed.join(', '));
    process.exitCode = 1;
}
