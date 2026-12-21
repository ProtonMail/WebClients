import type { SerializedSkill } from '../features/skills/types';
import { Role, type SerializedAttachment, type SerializedMessage } from '../types';
import { LumoDatabaseAdapter } from '../workers/search/adapters/DatabaseAdapter';
import { DbApi } from './db';

let counter = 0;
const newDb = () => new DbApi(`db-test-${++counter}`);

it('keeps the Drive manifest and its generation when clearing the search engine blobs', async () => {
    const db = newDb();
    await db.saveSearchBlob('drive_manifest', 'manifest ciphertext', undefined, {
        name: 'drive_manifest_generation',
        data: 'generation-1',
    });
    await db.saveSearchBlob('bm25_index', 'BM25 ciphertext');
    await db.saveSearchBlob('search_index_key', 'wrapped key');
    await db.saveSearchBlob('conversation_manifest', 'engine ciphertext');

    await new LumoDatabaseAdapter(db).clearEngineBlobs();

    expect(await db.loadSearchBlob('drive_manifest')).toBe('manifest ciphertext');
    expect(await db.loadSearchBlob('drive_manifest_generation')).toBe('generation-1');
    expect(await db.loadSearchBlob('bm25_index')).toBe('BM25 ciphertext');
    expect(await db.loadSearchBlob('search_index_key')).toBe('wrapped key');
    expect(await db.loadSearchBlob('conversation_manifest')).toBeNull();
});

const attachment = (id: string): SerializedAttachment => ({
    id,
    spaceId: 'space-1',
    uploadedAt: '2026-01-01T00:00:00.000Z',
    encrypted: `payload-${id}`,
});

const message = (id: string): SerializedMessage => ({
    id,
    conversationId: 'conversation-1',
    createdAt: '2026-01-01T00:00:00.000Z',
    role: Role.User,
    encrypted: `payload-${id}`,
});

describe('DbApi.findUnsyncedResources', () => {
    it('returns only the dirty resources', async () => {
        const db = newDb();
        await db.updateAttachment(attachment('attachment-clean'), { dirty: false });
        await db.updateAttachment(attachment('attachment-dirty'), { dirty: true });
        await db.updateMessage(message('message-clean'), { dirty: false });
        await db.updateMessage(message('message-dirty'), { dirty: true });

        const unsynced = await db.findUnsyncedResources();

        expect(Object.keys(unsynced.unsyncedAttachments)).toEqual(['attachment-dirty']);
        expect(unsynced.unsyncedAttachments['attachment-dirty']).toEqual({
            ...attachment('attachment-dirty'),
            dirty: true,
        });
        expect(Object.keys(unsynced.unsyncedMessages)).toEqual(['message-dirty']);
        expect(unsynced.unsyncedConversations).toEqual({});
        expect(unsynced.unsyncedSpaces).toEqual({});
    });

    it('returns empty maps when the stores are empty', async () => {
        const unsynced = await newDb().findUnsyncedResources();

        expect(unsynced).toEqual({
            unsyncedMessages: {},
            unsyncedConversations: {},
            unsyncedSpaces: {},
            unsyncedAttachments: {},
        });
    });
});

describe('DbApi.getAllAttachmentIds', () => {
    it('returns the ids of every stored attachment, soft-deleted ones included', async () => {
        const db = newDb();
        await db.updateAttachment(attachment('attachment-a'), { dirty: false });
        await db.updateAttachment(attachment('attachment-b'), { dirty: true });
        await db.softDeleteAttachment('attachment-b', { dirty: true });

        expect(await db.getAllAttachmentIds()).toEqual(['attachment-a', 'attachment-b']);
    });
});

describe('DbApi skill tombstones', () => {
    // As pulled from the server, which keeps `legacyAgentId` only in the encrypted part
    const pulledSkill = (id: string): SerializedSkill => ({
        id,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        wrappedSkillKey: 'key',
        encrypted: `payload-${id}`,
    });

    const getSkill = async (db: DbApi, id: string) => (await db.getAllSkills()).find((skill) => skill.id === id);

    it('keeps the agent id passed in when deleting a pulled skill', async () => {
        const db = newDb();
        await db.putRemoteSkill(pulledSkill('skill-1'), []);
        await db.softDeleteSkill('skill-1', 'agent-1');
        await db.markSkillDeletedFromRemote('skill-1');

        expect(await getSkill(db, 'skill-1')).toMatchObject({ legacyAgentId: 'agent-1', deleted: true, dirty: false });
    });

    it('keeps the backfilled agent id when a pulled skill is deleted on another device', async () => {
        const db = newDb();
        await db.putRemoteSkill(pulledSkill('skill-1'), []);
        await db.setSkillLegacyAgentId('skill-1', 'agent-1');
        expect(await getSkill(db, 'skill-1')).toMatchObject({ legacyAgentId: 'agent-1', dirty: false });

        await db.markSkillDeletedFromRemote('skill-1');
        expect(await getSkill(db, 'skill-1')).toMatchObject({ legacyAgentId: 'agent-1', deleted: true, dirty: false });
    });

    it('keeps the backfilled agent id when the skill is pulled again', async () => {
        const db = newDb();
        await db.putRemoteSkill(pulledSkill('skill-1'), []);
        await db.setSkillLegacyAgentId('skill-1', 'agent-1');
        await db.putRemoteSkill(pulledSkill('skill-1'), []);

        expect((await getSkill(db, 'skill-1'))?.legacyAgentId).toBe('agent-1');
    });
});
