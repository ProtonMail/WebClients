import type { Compiler } from 'webpack';
import { RuntimeGlobals, RuntimeModule, Template } from 'webpack';

interface Options {
    maxRetries: number;
    /** Delay before the first retry in ms, doubled on each following retry */
    retryDelay: number;
}

class RetryChunkLoadRuntimeModule extends RuntimeModule {
    constructor(private options: Options) {
        // Trigger stage runs after the runtime modules that define ensureChunk and getChunkScriptFilename
        super('retry chunk load', RuntimeModule.STAGE_TRIGGER);
    }

    generate() {
        const { ensureChunk, getChunkScriptFilename } = RuntimeGlobals;
        const { maxRetries, retryDelay } = this.options;
        return Template.asString([
            `var ensureChunk = ${ensureChunk};`,
            `var getChunkScriptFilename = ${getChunkScriptFilename};`,
            'var cacheBust = {};',
            `${getChunkScriptFilename} = function (chunkId) {`,
            Template.indent([
                'var filename = getChunkScriptFilename(chunkId);',
                "return cacheBust[chunkId] ? filename + '?retry=' + cacheBust[chunkId] : filename;",
            ]),
            '};',
            `${ensureChunk} = function (chunkId, fetchPriority) {`,
            Template.indent([
                'var attempt = 0;',
                'var load = function () {',
                Template.indent([
                    'return ensureChunk(chunkId, fetchPriority).catch(function (error) {',
                    Template.indent([
                        `if (++attempt > ${maxRetries}) throw error;`,
                        'return new Promise(function (resolve) {',
                        Template.indent(`setTimeout(resolve, ${retryDelay} * Math.pow(2, attempt - 1));`),
                        '}).then(function () {',
                        Template.indent(['cacheBust[chunkId] = Date.now();', 'return load();']),
                        '});',
                    ]),
                    '});',
                ]),
                '};',
                'return load();',
            ]),
            '};',
        ]);
    }
}

/** Retries a chunk that failed to load, with a cache-busting query on the script URL */
export default class RetryChunkLoadWebpackPlugin {
    constructor(private options: Options) {}

    apply(compiler: Compiler) {
        compiler.hooks.thisCompilation.tap('RetryChunkLoadWebpackPlugin', (compilation) => {
            compilation.hooks.runtimeRequirementInTree
                .for(RuntimeGlobals.ensureChunk)
                .tap('RetryChunkLoadWebpackPlugin', (chunk, set) => {
                    set.add(RuntimeGlobals.getChunkScriptFilename);
                    compilation.addRuntimeModule(chunk, new RetryChunkLoadRuntimeModule(this.options));
                });
        });
    }
}
