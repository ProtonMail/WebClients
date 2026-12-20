import { existsSync, readFileSync, readdirSync } from 'fs';
import type { Compiler, Module, WebpackPluginInstance } from 'webpack';

const FILE_NAME = 'assets/third-party-notices.txt';
const LICENSE_FILE = /^(licen[sc]e|copying|notice)/i;
const LINE = '='.repeat(80);

const INTRODUCTION = `Proton Translate is free software, licensed under the GNU General Public License, version 3. Its source code is at
https://github.com/ProtonMail/WebClients.

It contains the software, fonts and data below, by other authors and under their own licenses.
`;

/** The folder of the app */
const ROOT = `${__dirname}/..`;
const ASSETS = 'src/app/layout/assets';
/** What is inside packages, but isn't in their own license files */
const INSIDE_PACKAGES: Record<string, string> = {
    '@embedpdf/pdfium': 'licenses/pdfium.txt',
    harfbuzzjs: 'licenses/harfbuzz.txt',
    hyphenopoly: `${ASSETS}/hyphenation-licenses.txt`,
    jszip: 'licenses/jszip.txt',
    'onnxruntime-web': 'licenses/onnxruntime.txt',
    'pptx-svg': 'licenses/pptx-svg.txt',
};
const NOT_IN_PACKAGES: [title: string, path: string][] = [
    ['Text detector (PP-OCRv6)', `${ASSETS}/text-detector-LICENSE.txt`],
    ['Liberation Fonts', `${ASSETS}/fonts/LICENSE`],
    ['Inter', '../../packages/styles/assets/fonts/Inter-LICENSE.txt'],
    ['Reicon', 'licenses/reicon.txt'],
];

const read = (path: string) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n').trim();

const toSection = (title: string, ...texts: string[]) => `${LINE}\n${title}\n${LINE}\n\n${texts.join('\n\n')}\n`;

/** Some packages have their license only at the end of the README. */
const readLicenseFromReadme = (folder: string) => {
    const readme = readdirSync(folder).find((name) => /^readme/i.test(name));
    const [, text] = (readme && /^#+ *licen[sc]e.*\n([^]*)/im.exec(read(`${folder}/${readme}`))) || [];
    return text && /permission is hereby granted|redistribution and use/i.test(text) ? [text.trim()] : [];
};

const describePackage = (folder: string): [name: string, section: string] => {
    const { name, version, license } = JSON.parse(read(`${folder}/package.json`));
    const files = readdirSync(folder, { withFileTypes: true })
        .filter((entry) => entry.isFile() && LICENSE_FILE.test(entry.name))
        .map((entry) => read(`${folder}/${entry.name}`));
    const texts = files.length ? files : readLicenseFromReadme(folder);
    const inside = INSIDE_PACKAGES[name] ? [read(`${ROOT}/${INSIDE_PACKAGES[name]}`)] : [];
    return [name, toSection(`${name} ${version}`, `License: ${license}`, ...texts, ...inside)];
};

/** The folder of the package a file is in. Nothing for our own files. */
const getPackageFolder = (file: string) =>
    /^.*\/node_modules\/(?:@[^/]+\/)?[^/]+(?=\/)/.exec(file.replace(/\\/g, '/'))?.[0];

/**
 * Most licenses ask for their text to be passed on with the software, and minifying removes it from the code. This writes
 * the notices of everything that ends up in the build into one file beside it.
 */
export class ThirdPartyNoticesPlugin implements WebpackPluginInstance {
    apply(compiler: Compiler) {
        const { Compilation, sources } = compiler.webpack;
        compiler.hooks.thisCompilation.tap('ThirdPartyNotices', (compilation) => {
            const stage = Compilation.PROCESS_ASSETS_STAGE_ADDITIONAL;
            compilation.hooks.processAssets.tap({ name: 'ThirdPartyNotices', stage }, () => {
                const folders = new Set<string>();
                const visit = (module: Module & { modules?: Module[] }) => {
                    const folder = getPackageFolder(module.nameForCondition() ?? '');
                    if (folder && existsSync(`${folder}/package.json`)) {
                        folders.add(folder);
                    }
                    module.modules?.forEach(visit);
                };
                for (const chunk of compilation.chunks) {
                    for (const module of compilation.chunkGraph.getChunkModulesIterable(chunk)) {
                        visit(module);
                    }
                }
                const packages = [...folders].map(describePackage).sort(([a], [b]) => a.localeCompare(b, 'en'));
                const others = NOT_IN_PACKAGES.map(([title, path]) => toSection(title, read(`${ROOT}/${path}`)));
                const text = [INTRODUCTION, ...packages.map(([, section]) => section), ...others].join('\n');
                compilation.emitAsset(FILE_NAME, new sources.RawSource(text));
            });
        });
    }
}
