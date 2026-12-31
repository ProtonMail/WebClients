import type { AnswerNowPrompt } from '@proton/lumo-api-client/types-api';

import { MAX_SERIALIZED_ASSET_BYTES } from './constants';
import { base64ToMasterKey, decryptString, encryptString } from './crypto';
import { releaseCryptoProxy, setupCryptoProxyForTesting } from './crypto/testing';
import {
    deserializeAttachment,
    deserializeConversation,
    deserializeMessage,
    deserializeSpace,
    deserializeSpaceWithMasterKeys,
    serializeConversation,
    serializeAttachment,
    serializeMessage,
    serializeSpace,
} from './serialization';
import { createTestSchedule } from './tests/fixtures/schedules';
import type { Conversation, Message, Space } from './types';
import { Role, SpaceType, cleanConversation, getSpaceDek } from './types';

const mockSpace: Space = {
    spaceType: SpaceType.Default,
    id: 'SpaceId',
    createdAt: 'spaceCreationDate',
    updatedAt: 'spaceCreationDate',
    spaceKey: 'ABABABABABABABABABABABABABABABABABABABABABA=',
};

const answerNowPrompt: AnswerNowPrompt = {
    object: 'lumo.answer_now',
    job_id: 'job-1',
    wait: 4000,
};

describe('serialization', () => {
    beforeAll(async () => setupCryptoProxyForTesting());
    afterAll(async () => releaseCryptoProxy());

    it('space', async () => {
        const masterKey = await base64ToMasterKey('BBBBBAQQQQQEEEEEBBBBBAQQQQQEEEEEBBBBBAQQQQQ=');

        const serialized = await serializeSpace(mockSpace, masterKey);
        expect(serialized).not.toBeUndefined();
        const deserialized = await deserializeSpace(serialized!, masterKey);

        expect(deserialized).toEqual(mockSpace);
    });

    describe('attachment size guard', () => {
        const attachment = (size: number) =>
            ({
                id: 'att',
                spaceId: 'SpaceId',
                filename: 'big.bin',
                uploadedAt: 'now',
                data: new Uint8Array(size),
            }) as any;

        it('refuses a payload the backend would reject', async () => {
            const spaceDek = await getSpaceDek(mockSpace);
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

            expect(await serializeAttachment(attachment(MAX_SERIALIZED_ASSET_BYTES + 1), spaceDek)).toBeNull();
            warn.mockRestore();
        });

        it('never persists the rendered pages of a PDF', async () => {
            const spaceDek = await getSpaceDek(mockSpace);
            const withPages = {
                ...attachment(16),
                mimeType: 'application/pdf',
                pageImages: [{ page: 1, data: new Uint8Array(1024) }],
            };

            const serialized = await serializeAttachment(withPages, spaceDek);
            const restored = await deserializeAttachment(serialized!, spaceDek);

            expect(restored?.pageImages).toBeUndefined();
        });

        it('serializes a payload within the limit', async () => {
            const spaceDek = await getSpaceDek(mockSpace);

            expect(await serializeAttachment(attachment(1024), spaceDek)).not.toBeNull();
        });
    });

    it('round-trips schedule skill and sub-skill references only inside encrypted metadata', async () => {
        const masterKey = await base64ToMasterKey('BBBBBAQQQQQEEEEEBBBBBAQQQQQEEEEEBBBBBAQQQQQ=');
        const space: Space = {
            ...mockSpace,
            spaceType: SpaceType.Schedule,
            schedule: createTestSchedule({ skillIdsOrSubSkillRefs: ['skill-root', 'bundle/skills/draft'] }),
        };
        const serialized = await serializeSpace(space, masterKey);
        expect(serialized).not.toHaveProperty('schedule');
        expect(JSON.stringify(serialized)).not.toContain('skill-root');
        expect(JSON.stringify(serialized)).not.toContain('bundle/skills/draft');
        expect(await deserializeSpace(serialized, masterKey)).toEqual(space);
    });

    it('space decrypts with a legacy master key and flags migration', async () => {
        const legacyMasterKey = await base64ToMasterKey('BBBBBAQQQQQEEEEEBBBBBAQQQQQEEEEEBBBBBAQQQQQ=');
        const primaryMasterKey = await base64ToMasterKey('CCCCCAQQQQQFFFFECCCCCAQQQQQFFFFECCCCCAQQQQQ=');

        const serialized = await serializeSpace(mockSpace, legacyMasterKey);
        const { space, needsMasterKeyMigration } = await deserializeSpaceWithMasterKeys(serialized, {
            primary: primaryMasterKey,
            legacy: [legacyMasterKey],
        });

        expect(space).toEqual(mockSpace);
        expect(needsMasterKeyMigration).toBe(true);
    });

    describe('space type compatibility', () => {
        // Frozen legacy associated data: changing a space's discriminator must not change its encryption context.
        const ad = '{"app":"lumo","id":"SpaceId","type":"space"}';
        const projectMetadata = {
            projectName: 'Research',
            projectInstructions: 'Use these files',
            projectIcon: 'science',
            linkedDriveFolder: { folderId: 'folder', folderName: 'Sources', folderPath: '/Sources' },
        };
        const schedule = createTestSchedule();
        const createSpace = (type: SpaceType): Space => {
            switch (type) {
                case SpaceType.Project:
                    return { ...mockSpace, spaceType: type, ...projectMetadata };
                case SpaceType.Schedule:
                    return { ...mockSpace, spaceType: type, schedule };
                case SpaceType.Default:
                    return { ...mockSpace, spaceType: type };
            }
        };

        it.each([
            [{}, { spaceType: SpaceType.Default }],
            [{ isProject: false }, { spaceType: SpaceType.Default }],
            [{ isProject: null }, { spaceType: SpaceType.Default }],
            [{ isProject: 'true' }, { spaceType: SpaceType.Default }],
            [
                { isProject: true, ...projectMetadata },
                { spaceType: SpaceType.Project, ...projectMetadata },
            ],
        ])('reads legacy encrypted payloads without rewriting them: %p', async (legacy, expected) => {
            const masterKey = await base64ToMasterKey('BBBBBAQQQQQEEEEEBBBBBAQQQQQEEEEEBBBBBAQQQQQ=');
            const { spaceType: _spaceType, ...serialized } = await serializeSpace(mockSpace, masterKey);
            serialized.encrypted = await encryptString(JSON.stringify(legacy), await getSpaceDek(mockSpace), ad);
            const before = JSON.stringify(serialized);
            const restored = await deserializeSpace(serialized, masterKey);
            expect(restored).toEqual({ ...mockSpace, ...expected });
            expect(restored).not.toHaveProperty('isProject');
            expect(JSON.stringify(serialized)).toBe(before);
            const saved = await serializeSpace(restored!, masterKey);
            const savedPayload = JSON.parse(await decryptString(saved.encrypted!, await getSpaceDek(mockSpace), ad));
            const { spaceType: type, ...expectedPrivate } = expected;
            expect(saved.spaceType).toBe(type);
            expect(savedPayload).toEqual({
                ...expectedPrivate,
                ...(type === SpaceType.Project && { isProject: true }),
            });
            expect(savedPayload).not.toHaveProperty('type');
            expect(savedPayload).not.toHaveProperty('spaceType');
            if (type !== SpaceType.Project) expect(savedPayload).not.toHaveProperty('isProject');
        });

        it.each([SpaceType.Default, SpaceType.Project, SpaceType.Schedule])(
            'writes the %s discriminator publicly and keeps project metadata encrypted',
            async (type) => {
                const masterKey = await base64ToMasterKey('BBBBBAQQQQQEEEEEBBBBBAQQQQQEEEEEBBBBBAQQQQQ=');
                const space = createSpace(type);
                const serialized = await serializeSpace(space, masterKey);
                const payload = JSON.parse(await decryptString(serialized.encrypted!, await getSpaceDek(space), ad));
                expect(serialized.spaceType).toBe(type);
                expect(payload).toEqual(
                    type === SpaceType.Project
                        ? { ...projectMetadata, isProject: true }
                        : type === SpaceType.Schedule
                          ? { schedule }
                          : {}
                );
                expect(payload).not.toHaveProperty('type');
                expect(payload).not.toHaveProperty('spaceType');
                if (type !== SpaceType.Project) expect(payload).not.toHaveProperty('isProject');
                expect(await deserializeSpace(serialized, masterKey)).toEqual(space);
            }
        );

        it.each([SpaceType.Default, SpaceType.Project, SpaceType.Schedule])(
            'preserves %s when the API response omits public SpaceType',
            async (type) => {
                const masterKey = await base64ToMasterKey('BBBBBAQQQQQEEEEEBBBBBAQQQQQEEEEEBBBBBAQQQQQ=');
                const space = createSpace(type);
                const { spaceType: _spaceType, ...backendResponse } = await serializeSpace(space, masterKey);
                const restored = await deserializeSpace(backendResponse, masterKey);
                expect(restored).toEqual(space);
                expect(restored).not.toHaveProperty('isProject');
            }
        );

        it('prefers a public type over the legacy encrypted isProject flag', async () => {
            const masterKey = await base64ToMasterKey('BBBBBAQQQQQEEEEEBBBBBAQQQQQEEEEEBBBBBAQQQQQ=');
            const serialized = await serializeSpace(
                { ...mockSpace, spaceType: SpaceType.Project, ...projectMetadata },
                masterKey
            );
            serialized.encrypted = await encryptString(
                JSON.stringify({ isProject: false, ...projectMetadata }),
                await getSpaceDek(mockSpace),
                ad
            );
            expect(await deserializeSpace(serialized, masterKey)).toEqual({
                ...mockSpace,
                spaceType: SpaceType.Project,
                ...projectMetadata,
            });
        });

        it.each([SpaceType.Project, SpaceType.Schedule])(
            'keeps a legacy %s whose public SpaceType was backfilled as Default',
            async (type) => {
                const masterKey = await base64ToMasterKey('BBBBBAQQQQQEEEEEBBBBBAQQQQQEEEEEBBBBBAQQQQQ=');
                const space = createSpace(type);
                const serialized = await serializeSpace(space, masterKey);
                const backendResponse = { ...serialized, spaceType: SpaceType.Default };
                expect(await deserializeSpace(backendResponse, masterKey)).toEqual(space);
            }
        );

        it('rejects unknown future types without changing the stored ciphertext', async () => {
            const masterKey = await base64ToMasterKey('BBBBBAQQQQQEEEEEBBBBBAQQQQQEEEEEBBBBBAQQQQQ=');
            const serialized = await serializeSpace(mockSpace, masterKey);
            Object.assign(serialized, { spaceType: 'future-type' });
            const before = serialized.encrypted;
            expect(await deserializeSpace(serialized, masterKey)).toBeNull();
            expect(serialized.encrypted).toBe(before);
        });

        it.each([null, [], 'project'])('rejects invalid encrypted space metadata: %p', async (value) => {
            const masterKey = await base64ToMasterKey('BBBBBAQQQQQEEEEEBBBBBAQQQQQEEEEEBBBBBAQQQQQ=');
            const serialized = await serializeSpace(mockSpace, masterKey);
            serialized.encrypted = await encryptString(JSON.stringify(value), await getSpaceDek(mockSpace), ad);
            expect(await deserializeSpace(serialized, masterKey)).toBeNull();
        });

        it('defaults legacy spaces without encrypted private metadata to Simple', async () => {
            const masterKey = await base64ToMasterKey('BBBBBAQQQQQEEEEEBBBBBAQQQQQEEEEEBBBBBAQQQQQ=');
            const {
                encrypted: _encrypted,
                spaceType: _spaceType,
                ...serialized
            } = await serializeSpace(mockSpace, masterKey);
            expect(await deserializeSpace(serialized, masterKey)).toEqual(mockSpace);
        });
    });

    it('conversation', async () => {
        const mockConversation: Conversation = {
            id: 'ConversationId',
            title: 'Conversation Title',
            spaceId: mockSpace.id,
            createdAt: 'conversationCreationDate',
            updatedAt: 'conversationCreationDate',
            starred: false,
        };

        const spaceDek = await getSpaceDek(mockSpace);
        const serialized = await serializeConversation(mockConversation, spaceDek);
        const deserialized = await deserializeConversation(serialized, spaceDek);

        expect(deserialized).toEqual(mockConversation);
    });

    describe('encrypted conversation titles', () => {
        const conversation = {
            id: 'ConversationId',
            spaceId: mockSpace.id,
            createdAt: 'conversationCreationDate',
            updatedAt: 'conversationCreationDate',
        };
        const ad = '{"app":"lumo","id":"ConversationId","spaceId":"SpaceId","type":"conversation"}';

        it('reads a native null title as untitled and keeps Web writes compatible', async () => {
            const spaceDek = await getSpaceDek(mockSpace);
            const encrypted = await encryptString('{"title":null,"agentId":"agent-1"}', spaceDek, ad);
            const restored = await deserializeConversation({ ...conversation, encrypted }, spaceDek);
            expect(restored).toEqual({ ...conversation, title: '', agentId: 'agent-1' });

            const saved = await serializeConversation(restored!, spaceDek);
            expect(JSON.parse(await decryptString(saved.encrypted, spaceDek, ad))).toEqual({
                title: '',
                agentId: 'agent-1',
            });
        });

        it.each(['{}', '{"title":false}', '{"title":42}', '{"title":{}}', '{"title":[]}'])(
            'rejects missing or malformed titles in %s',
            async (metadata) => {
                const spaceDek = await getSpaceDek(mockSpace);
                const encrypted = await encryptString(metadata, spaceDek, ad);
                expect(await deserializeConversation({ ...conversation, encrypted }, spaceDek)).toBeNull();
            }
        );
    });

    it.each(['lumo-lite', 'lumo-max'] as const)(
        'preserves the conversation model choice %s through encryption',
        async (modelTier) => {
            const conversation: Conversation = {
                id: 'ConversationId',
                title: 'Answer Now conversation',
                spaceId: mockSpace.id,
                createdAt: '2026-10-21 00:00',
                updatedAt: '2026-10-21 00:00',
                modelTier,
                answerNowUsed: true,
            };
            const spaceDek = await getSpaceDek(mockSpace);
            const serialized = await serializeConversation(cleanConversation(conversation), spaceDek);
            const deserialized = await deserializeConversation(serialized, spaceDek);

            expect(deserialized).toEqual(conversation);
            expect(cleanConversation(deserialized!)).toEqual(conversation);
        }
    );

    it('message', async () => {
        const mockMessage: Message = {
            id: 'MessageId',
            createdAt: 'messageCreationData',
            role: Role.User,
            parentId: undefined,
            conversationId: 'ConversationId',
            placeholder: false,
            status: 'succeeded',
            content: 'this is a mocked message',
        };

        const spaceDek = await getSpaceDek(mockSpace);
        const serialized = await serializeMessage(mockMessage, spaceDek);
        expect(serialized).not.toBeNull();
        const deserialized = await deserializeMessage(serialized!, spaceDek);

        expect(deserialized).toEqual(mockMessage);
    });

    it('round-trips positioned reasoning and its text blocks', async () => {
        const message: Message = {
            id: 'MessageId',
            createdAt: 'messageCreationDate',
            role: Role.Assistant,
            conversationId: 'ConversationId',
            blocks: [
                { type: 'text', content: 'Now Paris.' },
                { type: 'text', content: ' It’ll be warmer.' },
            ],
            thinkingTimeline: [{ type: 'reasoning', content: 'Compare cities.', timestamp: 1, beforeBlockIndex: 1 }],
        };
        const key = await getSpaceDek(mockSpace);

        const serialized = await serializeMessage(message, key);
        expect(serialized).not.toBeNull();
        expect(await deserializeMessage(serialized!, key)).toMatchObject(message);
    });

    it('saves message content without the active Answer Now prompt', async () => {
        const message: Message = {
            id: 'MessageId',
            createdAt: 'messageCreationDate',
            role: Role.Assistant,
            conversationId: 'ConversationId',
            content: 'Keep this answer',
        };
        const spaceDek = await getSpaceDek(mockSpace);
        const serialized = await serializeMessage({ ...message, answerNowPrompt }, spaceDek);
        expect(serialized).not.toBeNull();
        expect(serialized).not.toHaveProperty('answerNowPrompt');
        const encryptedContent = JSON.parse(
            await decryptString(
                serialized!.encrypted!,
                spaceDek,
                '{"app":"lumo","conversationId":"ConversationId","id":"MessageId","role":"assistant","type":"message"}'
            )
        );
        expect(encryptedContent.content).toBe(message.content);
        expect(encryptedContent).not.toHaveProperty('answerNowPrompt');
        expect(JSON.stringify(encryptedContent)).not.toContain(answerNowPrompt.job_id);
        expect(await deserializeMessage(serialized!, spaceDek)).toEqual(message);
    });

    it('does not persist a placeholder whose only content is an Answer Now prompt', async () => {
        const message: Message = {
            id: 'MessageId',
            createdAt: 'messageCreationDate',
            role: Role.Assistant,
            conversationId: 'ConversationId',
            placeholder: true,
        };
        const serialized = await serializeMessage({ ...message, answerNowPrompt }, await getSpaceDek(mockSpace));
        expect(serialized).toEqual(message);
        expect(serialized).not.toHaveProperty('answerNowPrompt');
        expect(serialized?.encrypted).toBeUndefined();
    });

    it('message with usage round-trips through encryption and the MessagePriv guard', async () => {
        const mockMessage: Message = {
            id: 'MessageId',
            createdAt: 'messageCreationData',
            role: Role.Assistant,
            parentId: 'ParentId',
            conversationId: 'ConversationId',
            placeholder: false,
            status: 'succeeded',
            content: 'answer',
            usage: {
                promptTokens: 696,
                completionTokens: 7,
                totalTokens: 703,
                ctxFilesTokenEstimate: 512,
            },
        };

        const spaceDek = await getSpaceDek(mockSpace);
        const serialized = await serializeMessage(mockMessage, spaceDek);
        expect(serialized).not.toBeNull();
        const deserialized = await deserializeMessage(serialized!, spaceDek);

        expect(deserialized).toEqual(mockMessage);
        expect(deserialized?.usage).toEqual(mockMessage.usage);
    });

    it('message with multiple finance tool blocks round-trips through encryption', async () => {
        const makeFinanceResult = (company: string, price: number) =>
            JSON.stringify({
                current_price: price,
                monthly_trend: [{ date: '2026-09-04', price, volume: 1 }],
                company_info: { name: company },
            });
        const googlCall = JSON.stringify({ id: 'call_0', name: 'stock', arguments: { symbol: 'GOOGL' } });
        const aaplCall = JSON.stringify({ id: 'call_1', name: 'stock', arguments: { symbol: 'AAPL' } });
        const metaCall = JSON.stringify({ id: 'call_2', name: 'stock', arguments: { symbol: 'META' } });

        const mockMessage: Message = {
            id: 'MessageId',
            createdAt: 'messageCreationData',
            role: Role.Assistant,
            parentId: 'ParentId',
            conversationId: 'ConversationId',
            placeholder: false,
            status: 'succeeded',
            blocks: [
                { type: 'tool_call', content: googlCall, toolCall: JSON.parse(googlCall) },
                { type: 'tool_call', content: aaplCall, toolCall: JSON.parse(aaplCall) },
                { type: 'tool_call', content: metaCall, toolCall: JSON.parse(metaCall) },
                {
                    type: 'tool_result',
                    content: makeFinanceResult('Alphabet Inc Class A', 338.46),
                    tool_call_id: 'call_0',
                },
                {
                    type: 'tool_result',
                    content: makeFinanceResult('Apple Inc.', 319.97),
                    tool_call_id: 'call_1',
                },
                {
                    type: 'tool_result',
                    content: makeFinanceResult('Meta Platforms Inc.', 616.77),
                    tool_call_id: 'call_2',
                },
                { type: 'text', content: 'Here is a quick comparison of the three stocks.' },
            ],
        };

        const spaceDek = await getSpaceDek(mockSpace);
        const serialized = await serializeMessage(mockMessage, spaceDek);
        expect(serialized).not.toBeNull();
        const deserialized = await deserializeMessage(serialized!, spaceDek);

        expect(deserialized).toEqual(mockMessage);
    });
});
