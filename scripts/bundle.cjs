// Bundles src/index.ts into dist/ with esbuild and writes dist/licenses.txt with the license of every bundled package.
const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

const dist = path.resolve('dist');

async function main() {
    fs.rmSync(dist, { recursive: true, force: true });
    const { metafile } = await esbuild.build({
        entryPoints: ['src/index.ts'],
        bundle: true,
        platform: 'node',
        target: 'node24',
        format: 'cjs',
        outfile: path.join(dist, 'main.js'),
        sourcemap: true,
        metafile: true,
        logLevel: 'warning'
    });
    // node only applies source maps to modules loaded after they're enabled, so a small entry point enables them first
    fs.writeFileSync(path.join(dist, 'index.js'), "process.setSourceMapsEnabled(true);\nrequire('./main.js');\n");
    fs.writeFileSync(path.join(dist, 'licenses.txt'), licenses(Object.keys(metafile.inputs)));
}

function licenses(inputs) {
    const packageDirectories = new Set();
    for (const input of inputs) {
        const parts = input.split(/[\\/]/);
        const index = parts.lastIndexOf('node_modules');
        if (index < 0 || index + 1 >= parts.length) { continue; }
        const length = parts[index + 1].startsWith('@') ? 2 : 1;
        packageDirectories.add(path.resolve(parts.slice(0, index + 1 + length).join('/')));
    }
    // a package can ship a prebuilt bundle of its own dependencies (glob does), so list those too
    const pending = [...packageDirectories];
    while (pending.length > 0) {
        const directory = pending.pop();
        for (const name of Object.keys(readManifest(directory).dependencies ?? {})) {
            const dependency = findPackage(name, directory);
            if (dependency && !packageDirectories.has(dependency)) {
                packageDirectories.add(dependency);
                pending.push(dependency);
            }
        }
    }
    const entries = new Map();
    for (const directory of packageDirectories) {
        const manifest = readManifest(directory);
        const key = `${manifest.name}@${manifest.version}`;
        if (entries.has(key)) { continue; }
        // LICENSE, LICENCE.md, LICENSE-MIT.txt, COPYING
        const licenseFile = fs.readdirSync(directory).find(file => /^(licen[cs]e|copying)([.-]|$)/i.test(file));
        const text = licenseFile ? fs.readFileSync(path.join(directory, licenseFile), 'utf8').replace(/\r\n/g, '\n').trim() : '';
        const license = typeof manifest.license === 'string' ? manifest.license : (manifest.license?.type ?? '');
        entries.set(key, [manifest.name, license, text].filter(line => line.length > 0).join('\n'));
    }
    return [...entries.keys()].sort().map(key => entries.get(key)).join('\n\n') + '\n';
}

function readManifest(directory) {
    return JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8'));
}

function findPackage(name, fromDirectory) {
    for (let directory = fromDirectory; ; directory = path.dirname(directory)) {
        const candidate = path.join(directory, 'node_modules', name);
        if (fs.existsSync(path.join(candidate, 'package.json'))) { return candidate; }
        if (path.dirname(directory) === directory) { return null; }
    }
}

main().catch(error => {
    console.error(error);
    process.exit(1);
});
