import JSZip from 'jszip';

import { PaperTrailParseError, formatPaperTrailFileReadError, parseExportFile, parseExportText } from './index';
import { mergeConversationJsonTexts } from './zipConversations';

describe('parseExportText', () => {
    it('routes ChatGPT exports', () => {
        const result = parseExportText(
            JSON.stringify([
                {
                    title: 'T',
                    mapping: { a: { message: { author: { role: 'user' }, content: { parts: ['hi'] } } } },
                },
            ])
        );
        expect(result.source).toBe('chatgpt');
    });

    it('routes Claude exports', () => {
        const result = parseExportText(
            JSON.stringify([{ name: 'T', chat_messages: [{ sender: 'human', text: 'hi' }] }])
        );
        expect(result.source).toBe('claude');
    });

    it('throws on invalid JSON', () => {
        expect(() => parseExportText('not json')).toThrow(PaperTrailParseError);
    });

    it('throws on unrecognised shapes', () => {
        expect(() => parseExportText(JSON.stringify([{ foo: 'bar' }]))).toThrow(PaperTrailParseError);
    });
});

describe('mergeConversationJsonTexts', () => {
    it('merges chunked conversation files into one export', () => {
        const merged = mergeConversationJsonTexts([
            JSON.stringify([
                {
                    title: 'First chunk',
                    mapping: {
                        a: {
                            message: {
                                author: { role: 'user' },
                                content: { parts: ['from chunk 0'] },
                            },
                        },
                    },
                },
            ]),
            JSON.stringify([
                {
                    title: 'Second chunk',
                    mapping: {
                        b: {
                            message: {
                                author: { role: 'user' },
                                content: { parts: ['from chunk 1'] },
                            },
                        },
                    },
                },
            ]),
        ]);

        const result = parseExportText(merged);
        expect(result.conversations.map((conversation) => conversation.title)).toEqual(['First chunk', 'Second chunk']);
    });
});

describe('formatPaperTrailFileReadError', () => {
    it('maps NotReadableError to a friendly upload message', () => {
        const error = new DOMException(
            'The requested file could not be read, typically due to permission problems that have occurred after a reference to a file was acquired.',
            'NotReadableError'
        );

        expect(formatPaperTrailFileReadError(error)).toBe(
            'We could not read this file. Select it again, or move it out of cloud storage before uploading.'
        );
    });
});

describe('parseExportFile', () => {
    const makeManifest = (dataFiles: unknown[]) =>
        new File(
            [JSON.stringify({ version: '1.0', total_files: dataFiles.length, data_files: dataFiles })],
            'manifest.json',
            { type: 'application/json' }
        );

    it('returns each distinct conversation download and skips metadata', async () => {
        const first = {
            category: 'conversations',
            filename: 'conversations-000.zip',
            export_url: 'https://claude.ai/export/example/download/first',
        };
        const second = {
            category: 'conversations',
            filename: 'conversations-001.zip',
            export_url: 'https://claude.ai/export/example/download/second',
        };
        const manifest = makeManifest([
            {
                category: 'light_metadata',
                filename: 'light_metadata-000.zip',
                export_url: 'https://claude.ai/export/example/download/metadata',
            },
            first,
            null,
            first,
            second,
        ]);

        await expect(parseExportFile(manifest)).resolves.toEqual({
            kind: 'claude-manifest',
            downloads: [
                { filename: 'conversations-000.zip', url: 'https://claude.ai/export/example/download/first' },
                { filename: 'conversations-001.zip', url: 'https://claude.ai/export/example/download/second' },
            ],
        });
    });

    it.each([
        'javascript:alert(1)',
        'http://claude.ai/export/example/download/file',
        'https://claude.ai.example.com/export/example/download/file',
        'https://example@claude.ai/export/example/download/file',
        'https://claude.ai/export/example/download/file?redirect=https://example.com',
        'https://claude.ai/login',
    ])('omits an unsafe manifest link: %s', async (url) => {
        const manifest = makeManifest([
            { category: 'conversations', filename: 'conversations-000.zip', export_url: url },
        ]);

        await expect(parseExportFile(manifest)).resolves.toEqual({ kind: 'claude-manifest', downloads: [] });
    });

    it('recognizes an empty Claude manifest', async () => {
        await expect(parseExportFile(makeManifest([]))).resolves.toEqual({ kind: 'claude-manifest', downloads: [] });
    });

    it('parses conversations.json inside a Claude conversation ZIP', async () => {
        const zip = new JSZip().file(
            'conversations.json',
            JSON.stringify([{ name: 'Example', chat_messages: [{ sender: 'human', text: 'hello from Claude' }] }])
        );
        const blob = await zip.generateAsync({ type: 'blob' });
        const file = new File([blob], 'conversations-000.zip', { type: 'application/zip' });

        await expect(parseExportFile(file)).resolves.toMatchObject({
            kind: 'conversations',
            exportData: {
                source: 'claude',
                conversations: [{ title: 'Example', userPrompts: [{ text: 'hello from Claude' }] }],
            },
        });
    });

    it('parses ChatGPT zip exports with conversations-NNN.json files', async () => {
        const zip = new JSZip();
        zip.file(
            'conversations-000.json',
            JSON.stringify([
                {
                    title: 'Chunk 0',
                    mapping: {
                        a: {
                            message: {
                                author: { role: 'user' },
                                content: { parts: ['hello from 000'] },
                            },
                        },
                    },
                },
            ])
        );
        zip.file(
            'conversations-001.json',
            JSON.stringify([
                {
                    title: 'Chunk 1',
                    mapping: {
                        b: {
                            message: {
                                author: { role: 'user' },
                                content: { parts: ['hello from 001'] },
                            },
                        },
                    },
                },
            ])
        );

        const blob = await zip.generateAsync({ type: 'blob' });
        const file = new File([blob], 'chatgpt-export.zip', { type: 'application/zip' });
        const result = await parseExportFile(file);

        expect(result).toMatchObject({
            kind: 'conversations',
            exportData: {
                source: 'chatgpt',
                conversations: [
                    { userPrompts: [{ text: 'hello from 000' }] },
                    { userPrompts: [{ text: 'hello from 001' }] },
                ],
            },
        });
    });

    it('parses privacy-portal exports with nested Conversations zip files', async () => {
        const conversationsZip = new JSZip();
        conversationsZip.file(
            'conversations-000.json',
            JSON.stringify([
                {
                    title: 'Nested export',
                    mapping: {
                        a: {
                            message: {
                                author: { role: 'user' },
                                content: { parts: ['hello from nested zip'] },
                            },
                        },
                    },
                },
            ])
        );

        const outerZip = new JSZip();
        outerZip.file(
            'Conversations__user-chatgpt-0001.zip',
            await conversationsZip.generateAsync({ type: 'uint8array' })
        );

        const blob = await outerZip.generateAsync({ type: 'blob' });
        const file = new File([blob], 'chatgpt-privacy-export.zip', { type: 'application/zip' });
        const result = await parseExportFile(file);

        expect(result).toMatchObject({
            kind: 'conversations',
            exportData: {
                source: 'chatgpt',
                conversations: [{ userPrompts: [{ text: 'hello from nested zip' }] }],
            },
        });
    });
});
