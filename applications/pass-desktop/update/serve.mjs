/* eslint-disable no-console */
import { createHash } from 'node:crypto';
import { createReadStream, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values: args } = parseArgs({
    options: {
        dir: { type: 'string' },
        port: { type: 'string', default: '8099' },
        version: { type: 'string', default: '9.9.9' },
        'bad-checksum': { type: 'boolean', default: false },
    },
});

const root = args.dir ? resolve(args.dir) : dirname(fileURLToPath(import.meta.url));
const PLATFORMS = { '.zip': 'darwin/universal', '.msix': 'win32/x64' };

const sha512 = async (path) => {
    const hash = createHash('sha512');
    await pipeline(createReadStream(path), hash);
    const hex = hash.digest('hex');
    return args['bad-checksum'] ? `${hex.slice(0, -1)}${hex.at(-1) === '0' ? '1' : '0'}` : hex;
};

const newestArtifact = (ext) =>
    readdirSync(root)
        .filter((name) => extname(name) === ext)
        .map((name) => ({ name, path: join(root, name), mtime: statSync(join(root, name)).mtimeMs }))
        .sort((a, b) => b.mtime - a.mtime)[0];

const artifacts = {};
for (const [ext, platform] of Object.entries(PLATFORMS)) {
    const artifact = newestArtifact(ext);
    if (!artifact) continue;
    artifacts[platform] = { ...artifact, sha512: await sha512(artifact.path) };
    console.log(`[update] ${platform}: ${artifact.name}`);
}

if (Object.keys(artifacts).length === 0) {
    console.error(`[update] No .zip or .msix found in ${root}`);
    process.exit(1);
}

const artifactUrl = (host, platform) =>
    `http://${host}/PassDesktop/${platform}/${encodeURIComponent(artifacts[platform].name)}`;

const versionJson = (host, platform) => ({
    Releases: [
        {
            Version: args.version,
            RolloutPercentage: 1.0,
            CategoryName: 'Stable',
            File: [{ Url: artifactUrl(host, platform), Sha512CheckSum: artifacts[platform].sha512 }],
        },
    ],
});

const releasesJson = (host) => ({
    currentRelease: args.version,
    releases: [
        {
            version: args.version,
            updateTo: {
                name: `Proton Pass v${args.version}`,
                version: args.version,
                pub_date: new Date().toISOString(),
                url: artifactUrl(host, 'darwin/universal'),
                sha512: artifacts['darwin/universal'].sha512,
                notes: '',
            },
        },
    ],
});

const route = (pathname, host) => {
    const match = pathname.match(/^\/PassDesktop\/(darwin\/universal|win32\/x64)\/(.+)$/);
    const platform = match?.[1];
    if (!platform || !artifacts[platform]) return;

    const file = decodeURIComponent(match[2]);
    if (file === 'version.json') return { json: versionJson(host, platform) };
    if (platform === 'darwin/universal' && /^(beta\/)?RELEASES\.json$/.test(file)) return { json: releasesJson(host) };
    if (file === artifacts[platform].name) return { file: artifacts[platform].path };
};

createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    const target = route(pathname, req.headers.host);
    console.log(`[update] ${req.method} ${pathname} ${target ? 200 : 404}`);

    if (!target) return res.writeHead(404).end();
    if (target.json) return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(target.json));

    res.writeHead(200, { 'Content-Length': statSync(target.file).size, 'Content-Type': 'application/octet-stream' });
    if (req.method === 'HEAD') return res.end();
    createReadStream(target.file).pipe(res);
}).listen(Number(args.port), () => {
    const lanIps = Object.values(networkInterfaces())
        .flat()
        .filter((net) => net?.family === 'IPv4' && !net.internal)
        .map((net) => net.address);

    console.log(`[update] Announcing v${args.version}${args['bad-checksum'] ? ' with a wrong checksum' : ''}`);
    for (const host of ['localhost', ...lanIps]) {
        const baseUrl = `http://${host}:${args.port}/`;
        console.log(
            `[update] await window.ctxBridge.setUpdateStore({ mockUpdateBaseUrl: '${baseUrl}', mockDownload: false });`
        );
    }
});
