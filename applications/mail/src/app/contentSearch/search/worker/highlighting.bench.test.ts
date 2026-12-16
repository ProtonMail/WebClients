import { generateAndImportKey } from '@protontech/crypto/subtle/aesGcm.ts';
import 'fake-indexeddb/auto';

import type { NormalizedSearchParams } from '@proton/encrypted-search/models/mail';
import type { Engine, InitOutput, QueryOptions, ResultSet, SearchEvent } from '@proton/proton-foundation-search';
import { Document, Highlighting, SearchEventKind, SerDes } from '@proton/proton-foundation-search';
import type { MessageMetadata } from '@proton/shared/lib/interfaces/mail/Message';

import { BlobCache } from '../../cache/BlobCache';
import { EncryptedBlobTransaction, type OpenBlobTransaction } from '../../crypto/EncryptedBlobTransaction';
import { openContentSearchDB } from '../../db/open';
import { createMailSearchEngine } from '../../engine/create';
import { MailDelegate } from '../../indexation/worker/MailDelegate';
import { EngineWrapper } from '../../indexation/worker/wrapper';
import { initContentSearchWasm } from '../../testing/initContentSearchWasm';
import { isLoadEvent } from '../../utils/eventTypeGuards';
import { buildQuery } from './query';
import { createLocalSearchQueryOptions } from './queryOptions';

/**
 * Step 1 of the highlighting plan: what `Highlighting.QueryHighlighter` costs over `Off`, and how much wasm memory a
 * kept result set holds. Synthetic mailbox, fake-indexeddb: compare the two modes, don't read the absolute numbers.
 *
 * CONTENT_SEARCH_BENCH=50000 pnpm --filter proton-mail exec vitest run src/app/contentSearch/search/worker/highlighting.bench.test.ts
 */
const MESSAGE_COUNT = Number(process.env.CONTENT_SEARCH_BENCH ?? 0);
const WRITE_BATCH = 1_000;
const RUNS = 5;
const BASE_TIME = 1_600_000_000;
const SPAN_SECONDS = 60 * 60 * 24 * 365 * 4;

// A Zipf-like vocabulary: low ranks are frequent, high ranks rare.
const VOCABULARY = Array.from({ length: 5_000 }, (_, i) => {
    return `w${i.toString(36)}ord${(i * 7919).toString(36)}`;
});

const makeRandom = (seed: number) => {
    let state = seed;
    return () => {
        state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
        return state / 2_147_483_648;
    };
};

const random = makeRandom(42);
const pickWord = () => {
    return VOCABULARY[Math.floor(VOCABULARY.length * random() ** 3)];
};
const words = (count: number) => {
    return Array.from({ length: count }, pickWord).join(' ');
};

const makeMessage = (index: number): { metadata: MessageMetadata; body: string } => {
    return {
        metadata: {
            ID: `msg-${index}`,
            Subject: words(6),
            Time: BASE_TIME + Math.floor((index / MESSAGE_COUNT) * SPAN_SECONDS),
            NumAttachments: 0,
            Sender: { Address: `sender${index % 300}@proton.me`, Name: `Sender ${index % 300}` },
            ToList: [{ Address: 'me@proton.me', Name: 'Me' }],
            CCList: [],
            BCCList: [],
            LabelIDs: ['0', '5'],
            AddressID: 'address-1',
        } as any as MessageMetadata,
        body: `<p>${words(250)}</p>`,
    };
};

const params = (keyword: string): NormalizedSearchParams => {
    return {
        labelIDs: ['5'],
        sort: { sort: 'Time', desc: true },
        filter: {},
        search: { keyword },
        normalizedKeywords: undefined,
    } as unknown as NormalizedSearchParams;
};

/** Runs the whole query at once (no time buckets) and returns its result set. */
const runQuery = async (
    engine: Engine,
    txn: OpenBlobTransaction,
    keyword: string,
    options: QueryOptions
): Promise<ResultSet> => {
    const run = engine
        .query()
        .withStructuredExpression(buildQuery(params(keyword)))
        .withOptions(options)
        .run();
    let set: ResultSet | undefined;
    try {
        let event: SearchEvent | undefined;
        while ((event = run.next())) {
            if (isLoadEvent(event)) {
                await txn.handleLoadEvent(event);
            } else if (event.kind() === SearchEventKind.Results) {
                set = event.results();
            } else if (event.kind() === SearchEventKind.Cardinality) {
                event.cardinality()?.free();
            }
        }
    } finally {
        run.free();
    }
    if (!set) {
        throw new Error('no results event');
    }
    return set;
};

const median = (values: number[]) => {
    const sorted = [...values].sort((a, b) => {
        return a - b;
    });
    return sorted[Math.floor(sorted.length / 2)];
};

describe.skipIf(!MESSAGE_COUNT)('highlighting benchmark', () => {
    let wasm: InitOutput;
    let engine: Engine;
    let db: Awaited<ReturnType<typeof openContentSearchDB>>;
    let key: CryptoKey;
    const messages = new Map<string, { metadata: MessageMetadata; body: string }>();

    beforeAll(async () => {
        [wasm] = (await initContentSearchWasm()) as [InitOutput];
        db = await openContentSearchDB('highlighting-bench');
        key = await generateAndImportKey();
        engine = createMailSearchEngine();
        const writer = new EngineWrapper(engine, new MailDelegate());
        const blobCache = new BlobCache();
        const started = performance.now();
        for (let offset = 0; offset < MESSAGE_COUNT; offset += WRITE_BATCH) {
            const blobTxn = await EncryptedBlobTransaction.start(blobCache, db, key);
            const write = writer.write();
            try {
                for (let i = offset; i < Math.min(offset + WRITE_BATCH, MESSAGE_COUNT); i++) {
                    const message = makeMessage(i);
                    messages.set(message.metadata.ID, message);
                    write.insertMessage(message.metadata, message.body);
                }
                await write.execute(blobTxn);
            } finally {
                write.dispose();
            }
            const sealed = await blobTxn.encrypt();
            const txn = db.transaction(['config', 'index_blobs'], 'readwrite');
            await sealed.verifyAndWrite(txn);
            await txn.done;
        }
        blobCache.free();
        console.log(`indexed ${MESSAGE_COUNT} messages in ${Math.round(performance.now() - started)}ms`);
    }, 3_600_000);

    afterAll(() => {
        engine?.free();
        db?.close();
    });

    // frequent word, mid-frequency word, rare word, fuzzy prefix of a frequent word
    const keywords = [VOCABULARY[0], VOCABULARY[40], VOCABULARY[3_000], VOCABULARY[1].slice(0, -1)];

    it('compares search latency, kept set memory and highlight cost', async () => {
        const rows: Record<string, string | number>[] = [];
        const kept: ResultSet[] = [];
        for (const keyword of keywords) {
            const timings: Record<string, number[]> = { off: [], query: [] };
            let hits = 0;
            for (let run = 0; run < RUNS; run++) {
                for (const [mode, highlighting] of [
                    ['off', Highlighting.Off],
                    ['query', Highlighting.QueryHighlighter],
                ] as const) {
                    // a warm cache per run, as one search reads with today
                    const blobCache = new BlobCache();
                    const txn = await EncryptedBlobTransaction.start(blobCache, db, key);
                    const started = performance.now();
                    const set = await runQuery(engine, txn, keyword, createLocalSearchQueryOptions({ highlighting }));
                    timings[mode].push(performance.now() - started);
                    hits = set.len();
                    set.free();
                    blobCache.free();
                }
            }

            const blobCache = new BlobCache();
            const txn = await EncryptedBlobTransaction.start(blobCache, db, key);
            const memoryBefore = wasm.memory.buffer.byteLength;
            const set = await runQuery(
                engine,
                txn,
                keyword,
                createLocalSearchQueryOptions({ highlighting: Highlighting.QueryHighlighter })
            );
            blobCache.free();
            kept.push(set);
            const memoryAfter = wasm.memory.buffer.byteLength;

            const delegate = new MailDelegate();
            const entries = set.results().slice(0, 50);
            const highlightStarted = performance.now();
            let spans = 0;
            for (const entry of entries) {
                const message = messages.get(entry.identifier())!;
                const doc = new Document(message.metadata.ID);
                delegate.stageMetadata(message.metadata as any, doc);
                delegate.stageBody(message.body, doc);
                const highlights = set.highlight(entry, doc);
                spans += highlights.length;
                for (const highlight of highlights) {
                    highlight.free();
                }
                doc.free();
                entry.free();
            }
            const highlightMs = performance.now() - highlightStarted;

            rows.push({
                keyword,
                hits,
                offMs: Math.round(median(timings.off)),
                queryHighlighterMs: Math.round(median(timings.query)),
                keptSetCborKB: Math.round(set.serialize(SerDes.Cbor).byteLength / 1024),
                wasmGrowthKB: Math.round((memoryAfter - memoryBefore) / 1024),
                highlight50Ms: Math.round(highlightMs),
                spansIn50: spans,
            });
        }
        console.table(rows);
        console.log(`wasm memory with every set kept: ${Math.round(wasm.memory.buffer.byteLength / 1024 / 1024)}MB`);
        for (const set of kept) {
            set.free();
        }
        expect(rows).toHaveLength(keywords.length);
    }, 3_600_000);
});
