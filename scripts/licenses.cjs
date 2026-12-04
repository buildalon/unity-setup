// Writes dist/licenses.txt with the license of every package esbuild bundled, then removes the metafile.
const fs = require('fs');
const path = require('path');

const metafile = path.resolve('dist/meta.json');
const output = path.resolve('dist/licenses.txt');
const { inputs } = JSON.parse(fs.readFileSync(metafile, 'utf8'));

const packageDirectories = new Set();
for (const input of Object.keys(inputs)) {
    const parts = input.split(/[\\/]/);
    const index = parts.lastIndexOf('node_modules');
    if (index < 0 || index + 1 >= parts.length) { continue; }
    const length = parts[index + 1].startsWith('@') ? 2 : 1;
    packageDirectories.add(parts.slice(0, index + 1 + length).join('/'));
}

// a package can ship a prebuilt bundle of its own dependencies (glob does), so list those too
function findPackage(name, fromDirectory) {
    for (let directory = path.resolve(fromDirectory); ; directory = path.dirname(directory)) {
        const candidate = path.join(directory, 'node_modules', name);
        if (fs.existsSync(path.join(candidate, 'package.json'))) { return candidate; }
        if (path.dirname(directory) === directory) { return null; }
    }
}
const pending = [...packageDirectories];
while (pending.length > 0) {
    const directory = pending.pop();
    const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8'));
    for (const name of Object.keys(manifest.dependencies ?? {})) {
        const dependency = findPackage(name, directory);
        if (dependency && !packageDirectories.has(dependency)) {
            packageDirectories.add(dependency);
            pending.push(dependency);
        }
    }
}

const entries = new Map();
for (const directory of packageDirectories) {
    const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8'));
    const key = `${manifest.name}@${manifest.version}`;
    if (entries.has(key)) { continue; }
    const licenseFile = fs.readdirSync(directory).find(file => /^(licen[cs]e|copying)(\.|$)/i.test(file));
    const text = licenseFile ? fs.readFileSync(path.join(directory, licenseFile), 'utf8').replace(/\r\n/g, '\n').trim() : '';
    const license = typeof manifest.license === 'string' ? manifest.license : (manifest.license?.type ?? '');
    entries.set(key, [manifest.name, license, text].filter(line => line.length > 0).join('\n'));
}

const sorted = [...entries.keys()].sort().map(key => entries.get(key));
fs.writeFileSync(output, sorted.join('\n\n') + '\n');
fs.rmSync(metafile);
