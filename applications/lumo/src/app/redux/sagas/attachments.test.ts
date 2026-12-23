import { configureStore } from '@reduxjs/toolkit';
import { runSaga } from 'redux-saga';

import { prepareRequest } from '../../llm';
import { fillAttachmentData } from '../../llm/attachments';
import { serializeAttachment } from '../../serialization';
import { attachmentDataCache } from '../../services/attachmentDataCache';
import type { Message } from '../../types';
import { getSpaceDek, Role } from '../../types';
import { attachmentLoadingStateReducer } from '../slices/attachmentLoadingState';
import attachmentsReducer, { addAttachment } from '../slices/core/attachments';
import { pullAttachment } from './attachments';

const space = { id: 'space', spaceKey: crypto.getRandomValues(new Uint8Array(32)).toBase64() };
const file = { id: 'file', filename: 'sample.txt', mimeType: 'text/plain', uploadedAt: '2026-01-01T00:00:00Z' };
const payload = { id: file.id, spaceId: space.id };

function setup() {
    const store = configureStore({
        reducer: {
            attachments: attachmentsReducer,
            attachmentLoadingState: attachmentLoadingStateReducer,
            spaces: () => ({ space }),
            idmap: () => ({ local2remote: { attachment: { file: 'remote' } } }),
        },
    });
    const dbApi = { getAttachmentById: vi.fn(), updateAttachment: vi.fn() };
    const lumoApi = { getAttachment: vi.fn() };
    const restore = () =>
        runSaga({ dispatch: store.dispatch, getState: store.getState, context: { dbApi, lumoApi } }, pullAttachment, {
            payload,
        }).toPromise();
    return { dispatch: store.dispatch, restore, getState: store.getState, dbApi, lumoApi };
}

afterEach(() => attachmentDataCache.clear());

describe('restoring a conversation upload', () => {
    it('includes decrypted text in a follow-up without opening the preview', async () => {
        const { restore, getState, lumoApi } = setup();
        const dek = await getSpaceDek(space);
        const serialized = await serializeAttachment({ ...file, ...payload, markdown: 'Ticket number 382' }, dek);
        lumoApi.getAttachment.mockResolvedValue({ ...serialized, remoteId: 'remote' });
        await restore();
        expect(lumoApi.getAttachment).toHaveBeenCalledWith('remote', space.id);
        expect(getState().attachmentLoadingState.file).toBeUndefined();
        const attachments = await fillAttachmentData([file], getState().attachments, undefined, dek, space.id);
        const message: Message = {
            id: 'm',
            role: Role.User,
            conversationId: 'chat',
            createdAt: file.uploadedAt,
            attachments: [file],
            content: 'Read this',
        };
        const { turns } = prepareRequest({
            messageChain: [message, { ...message, id: 'next', content: 'What was the number?', attachments: [] }],
            attachments,
        });
        expect(turns.some((turn) => turn.content?.includes('Ticket number 382'))).toBe(true);
    });

    it('uses local encrypted data without downloading again', async () => {
        const { restore, getState, dbApi, lumoApi } = setup();
        dbApi.getAttachmentById.mockResolvedValue(
            await serializeAttachment({ ...file, ...payload, markdown: 'Cached text' }, await getSpaceDek(space))
        );
        await restore();
        expect(getState().attachments.file?.markdown).toBe('Cached text');
        expect(lumoApi.getAttachment).not.toHaveBeenCalled();
    });

    it('skips an upload already deleted locally', async () => {
        const { restore, getState, dbApi, lumoApi } = setup();
        dbApi.getAttachmentById.mockResolvedValue({ ...payload, deleted: true });
        await restore();
        expect(lumoApi.getAttachment).not.toHaveBeenCalled();
        expect(getState().attachmentLoadingState.file).toEqual({ loading: false, deleted: true });
    });

    it.each([true, false])('ignores a stale download after deletion (dirty=%s)', async (dirty) => {
        const { restore, getState, dbApi, lumoApi } = setup();
        const serialized = await serializeAttachment(
            { ...file, ...payload, markdown: 'Deleted text' },
            await getSpaceDek(space)
        );
        lumoApi.getAttachment.mockImplementation(async () => {
            dbApi.getAttachmentById.mockResolvedValue({ ...payload, deleted: true, dirty });
            return { ...serialized, remoteId: 'remote' };
        });
        await restore();
        expect(lumoApi.getAttachment).toHaveBeenCalledOnce();
        expect(getState().attachments.file).toBeUndefined();
        expect(dbApi.updateAttachment).not.toHaveBeenCalled();
        expect(getState().attachmentLoadingState.file).toEqual({ loading: false, deleted: true });
    });

    it('releases loading and exposes a failed download for retry', async () => {
        const { restore, getState, lumoApi } = setup();
        lumoApi.getAttachment.mockResolvedValue(null);
        await restore();
        expect(getState().attachmentLoadingState.file).toEqual({ loading: false, error: expect.any(String) });
    });
});

it('restores missing image bytes when Redux already has matching metadata', async () => {
    const { restore, dispatch, lumoApi } = setup();
    const image = { ...file, ...payload, filename: 'image.png', mimeType: 'image/png' };
    const data = new Uint8Array([1, 2, 3]);
    dispatch(addAttachment(image));
    const serialized = await serializeAttachment({ ...image, data }, await getSpaceDek(space));
    lumoApi.getAttachment.mockResolvedValue({ ...serialized, remoteId: 'remote' });
    await restore();
    expect(attachmentDataCache.getData(file.id)).toEqual(data);
});

it('records a server deletion until the upload is restored', async () => {
    const { restore, dispatch, getState, lumoApi } = setup();
    lumoApi.getAttachment.mockResolvedValue({ ...payload, deleted: true });
    await restore();
    expect(getState().attachmentLoadingState.file).toEqual({ loading: false, deleted: true });
    dispatch(addAttachment({ ...file, ...payload, markdown: 'Restored' }));
    expect(getState().attachmentLoadingState.file).toBeUndefined();
});
