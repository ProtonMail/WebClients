import { generateAndImportKey } from '@protontech/crypto/subtle/aesGcm.ts';
import 'fake-indexeddb/auto';
import type * as HtmlToText from '@protontech/mail-html-to-text-fast-wasm';
import { readFileSync } from 'fs';

import type { NormalizedSearchParams } from '@proton/encrypted-search/models/mail';
import initFoundation, { type Engine } from '@proton/proton-foundation-search';
import type { MessageMetadata } from '@proton/shared/lib/interfaces/mail/Message';

import { BlobCache } from '../../cache/BlobCache';
import { EncryptedBlobTransaction } from '../../crypto/EncryptedBlobTransaction';
import { openContentSearchDB } from '../../db/open';
import { createMailSearchEngine } from '../../engine/create';
import { MessageCache } from '../../indexation/MessageCache';
import { MailDelegate } from '../../indexation/worker/MailDelegate';
import { EngineWrapper } from '../../indexation/worker/wrapper';
import type { HighlightOutcome } from '../highlights';
import SearchWorker from './SearchWorker';

/**
 * Real wasm, blob encryption, message cache and IndexedDB: index, search, then highlight what the search found.
 *
 * Only `SearchWorker.init` loads the wasm modules, through its own calls (given the bytes, as `fetch` fails under
 * Node), and each test writes after it: the tests fail if `init` leaves a module out.
 */
vi.mock('../../init', () => {
    return {
        initWasm: async () => {
            await initFoundation({
                module_or_path: readFileSync(
                    require.resolve('@proton/proton-foundation-search/proton_foundation_search_bg.wasm')
                ),
            });
        },
    };
});
vi.mock('@protontech/mail-html-to-text-fast-wasm', async (importOriginal) => {
    const actual = await importOriginal<typeof HtmlToText>();
    return {
        ...actual,
        default: () => {
            return actual.default({
                module_or_path: readFileSync(
                    require.resolve('@protontech/mail-html-to-text-fast-wasm/mail_html_to_text_fast_wasm_bg.wasm')
                ),
            });
        },
    };
});

const makeMessage = (
    id: string,
    subject: string,
    body: string,
    sender: { Address: string; Name: string } = { Address: 'carol@example.com', Name: 'Carol' },
    time = 1_700_000_000
) => {
    return {
        metadata: {
            ID: id,
            Subject: subject,
            Time: time,
            NumAttachments: 0,
            Sender: sender,
            ToList: [
                { Address: 'me@proton.me', Name: 'Me' },
                { Address: 'bob@example.com', Name: 'Bob' },
            ],
            CCList: [],
            BCCList: [],
            LabelIDs: ['0'],
            AddressID: 'address-1',
        } as any as MessageMetadata,
        body,
    };
};

const params = (keyword: string): NormalizedSearchParams => {
    return {
        labelIDs: [],
        sort: { sort: 'Time', desc: true },
        filter: {},
        search: { keyword },
        normalizedKeywords: undefined,
    } as unknown as NormalizedSearchParams;
};

describe('SearchWorker highlighting', () => {
    let userId: string;
    let key: CryptoKey;
    let worker: SearchWorker;
    let writerEngine: Engine | undefined;
    let dbCounter = 0;

    beforeEach(async () => {
        userId = `highlight-user-${dbCounter++}`;
        key = await generateAndImportKey();
        worker = new SearchWorker();
        await worker.init(userId, key, vi.fn());
    });

    afterEach(() => {
        writerEngine?.free();
        writerEngine = undefined;
    });

    /** indexes `messages`, and puts those in `cached` in the message cache */
    const write = async (messages: ReturnType<typeof makeMessage>[], cached = messages) => {
        const db = await openContentSearchDB(userId);
        const blobCache = new BlobCache();
        writerEngine ??= createMailSearchEngine();
        const writer = new EngineWrapper(writerEngine, new MailDelegate());
        const blobTxn = await EncryptedBlobTransaction.start(blobCache, db, key);
        const write = writer.write();
        try {
            for (const { metadata, body } of messages) {
                write.insertMessage(metadata, body);
            }
            await write.execute(blobTxn);
        } finally {
            write.dispose();
        }
        const messageCacheTxn = new MessageCache(key).startTransaction();
        for (const { metadata, body } of cached) {
            messageCacheTxn.addMessage({ ...metadata, decryptedBody: body, mimeType: undefined } as any);
        }
        const sealedBlobs = await blobTxn.encrypt();
        const sealedCache = await messageCacheTxn.encrypt(db);
        const txn = db.transaction(['config', 'index_blobs', 'message_cache'], 'readwrite');
        await sealedBlobs.verifyAndWrite(txn);
        sealedCache.write(txn);
        await txn.done;
        blobCache.free();
        db.close();
    };

    const search = async (searchId: string, keyword: string, keepForHighlighting = true) => {
        const ids: string[] = [];
        await worker.search(
            searchId,
            params(keyword),
            async ({ ids: batch }) => {
                ids.push(...batch);
            },
            { keepForHighlighting }
        );
        return ids;
    };

    it('highlights the subject, body and addresses of a found message, with the matched terms per field', async () => {
        await write([
            makeMessage('m1', 'Your invoice for March', '<p>Hello,</p><p>Your <b>invoice</b> is attached.</p>', {
                Address: 'billing@example.com',
                Name: 'Invoice Desk',
            }),
            makeMessage('m2', 'Lunch', '<p>Nothing to see</p>'),
        ]);

        expect(await search('s1', 'invoice')).toEqual(['m1']);
        const [outcome] = await worker.highlightResults('s1', [{ id: 'm1', time: 1_700_000_000 }]);

        expect(outcome.kind).toBe('highlighted');
        const highlights = outcome.kind === 'highlighted' ? outcome.highlights : undefined;
        expect(highlights?.subject).toEqual([
            { text: 'Your ', highlighted: false },
            { text: 'invoice', highlighted: true },
            { text: ' for March', highlighted: false },
        ]);
        expect(highlights?.bodySnippet?.matchCount).toBe(1);
        expect(
            highlights?.bodySnippet?.text.filter((run) => {
                return run.highlighted;
            })
        ).toEqual([{ text: 'invoice', highlighted: true }]);
        expect(highlights?.terms).toEqual({ subject: ['invoice'], body: ['invoice'], addresses: ['Invoice'] });
    });

    it('leaves out the subject without matches, and snippets the start of a body without matches', async () => {
        await write([makeMessage('m1', 'Lunch with Bob', '<p>See you, invoices later</p>')]);

        await search('s1', 'bob');
        const outcomes = await worker.highlightResults('s1', [{ id: 'm1', time: 1_700_000_000 }]);

        expect(outcomes).toEqual([
            {
                id: 'm1',
                kind: 'highlighted',
                highlights: {
                    subject: [
                        { text: 'Lunch with ', highlighted: false },
                        { text: 'Bob', highlighted: true },
                    ],
                    bodySnippet: { text: [{ text: 'See you, invoices later', highlighted: false }], matchCount: 0 },
                    terms: { subject: ['Bob'], body: [], addresses: ['bob', 'Bob'] },
                },
            },
        ]);
    });

    it('highlights the results of a batch while the search still runs', async () => {
        await write([makeMessage('m1', 'Your invoice', '')]);
        let searchDone = false;
        const outcomes: Promise<HighlightOutcome[]>[] = [];
        const doneWhenHighlighted: boolean[] = [];

        await worker
            .search(
                's1',
                params('invoice'),
                async ({ ids }) => {
                    const highlighted = worker.highlightResults(
                        's1',
                        ids.map((id) => {
                            return { id, time: 1_700_000_000 };
                        })
                    );
                    outcomes.push(highlighted);
                    // the search waits for its batches to be handled: it can't be done until this resolves
                    await highlighted;
                    doneWhenHighlighted.push(searchDone);
                },
                { keepForHighlighting: true }
            )
            .then(() => {
                searchDone = true;
            });

        expect(doneWhenHighlighted).toEqual([false]);
        const [[outcome]] = await Promise.all(outcomes);
        expect(outcome.kind === 'highlighted' && outcome.highlights.subject).toEqual([
            { text: 'Your ', highlighted: false },
            { text: 'invoice', highlighted: true },
        ]);
    });

    it('reports a message missing from the message cache, and one the search holds no entry for', async () => {
        const cached = makeMessage('m1', 'invoice one', '');
        const notCached = makeMessage('m2', 'invoice two', '');
        const other = makeMessage('m3', 'lunch', '');
        await write([cached, notCached, other], [cached, other]);

        await search('s1', 'invoice');
        const outcomes = await worker.highlightResults('s1', [
            { id: 'm2', time: 1_700_000_000 },
            { id: 'm3', time: 1_700_000_000 },
            { id: 'm1', time: 1_700_000_000 },
        ]);

        expect(
            outcomes.map(({ id, kind }) => {
                return [id, kind];
            })
        ).toEqual([
            ['m2', 'not-in-cache'],
            ['m3', 'no-entry'],
            ['m1', 'highlighted'],
        ]);
    });

    it('keeps two searches apart, and throws once one is released', async () => {
        await write([makeMessage('m1', 'invoice lunch', '')]);

        await search('s1', 'invoice');
        await search('s2', 'lunch');
        const [first] = await worker.highlightResults('s1', [{ id: 'm1', time: 1_700_000_000 }]);
        const [second] = await worker.highlightResults('s2', [{ id: 'm1', time: 1_700_000_000 }]);

        expect(first.kind === 'highlighted' && first.highlights.subject).toEqual([
            { text: 'invoice', highlighted: true },
            { text: ' lunch', highlighted: false },
        ]);
        expect(second.kind === 'highlighted' && second.highlights.subject).toEqual([
            { text: 'invoice ', highlighted: false },
            { text: 'lunch', highlighted: true },
        ]);

        worker.releaseSearch('s1');
        await expect(worker.highlightResults('s1', [{ id: 'm1', time: 1_700_000_000 }])).rejects.toThrow();
    });

    it('keeps nothing to highlight without keepForHighlighting', async () => {
        await write([makeMessage('m1', 'invoice', '')]);

        await search('s1', 'invoice', false);

        await expect(worker.highlightResults('s1', [{ id: 'm1', time: 1_700_000_000 }])).rejects.toThrow();
    });

    describe('addToResultSet', () => {
        const kindOf = async (searchId: string, id: string, time: number) => {
            const [outcome] = await worker.highlightResults(searchId, [{ id, time }]);
            return outcome.kind;
        };

        it('adds a message written after the search, so it highlights', async () => {
            await write([makeMessage('m1', 'invoice one', '', undefined, 1_000)]);
            await search('s1', 'invoice');

            await write([makeMessage('m2', 'invoice two', '', undefined, 2_000)]);
            expect(await kindOf('s1', 'm2', 2_000)).toBe('no-entry');

            await worker.addToResultSet('s1', [{ id: 'm2', time: 2_000 }]);

            expect(await kindOf('s1', 'm2', 2_000)).toBe('highlighted');
            expect(await kindOf('s1', 'm1', 1_000)).toBe('highlighted');
        });

        it('keeps the set apart when a message of the same second is in the search already, and both highlight', async () => {
            await write([makeMessage('m1', 'invoice one', '', undefined, 1_000)]);
            await search('s1', 'invoice');

            await write([makeMessage('m2', 'invoice two', '', undefined, 1_000)]);
            await worker.addToResultSet('s1', [{ id: 'm2', time: 1_000 }]);

            expect(await kindOf('s1', 'm2', 1_000)).toBe('highlighted');
            expect(await kindOf('s1', 'm1', 1_000)).toBe('highlighted');
        });

        it('adds nothing for a message that does not match', async () => {
            await write([makeMessage('m1', 'invoice one', '', undefined, 1_000)]);
            await search('s1', 'invoice');

            await write([makeMessage('m2', 'lunch', '', undefined, 2_000)]);
            await worker.addToResultSet('s1', [{ id: 'm2', time: 2_000 }]);

            expect(await kindOf('s1', 'm2', 2_000)).toBe('no-entry');
        });

        it('throws for a released search', async () => {
            await write([makeMessage('m1', 'invoice one', '')]);
            await search('s1', 'invoice');
            worker.releaseSearch('s1');

            await expect(worker.addToResultSet('s1', [{ id: 'm1', time: 1_700_000_000 }])).rejects.toThrow();
        });
    });
});
