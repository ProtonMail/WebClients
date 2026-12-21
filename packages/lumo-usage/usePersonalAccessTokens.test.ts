import { act, renderHook, waitFor } from '@testing-library/react';
import type { Mock } from 'vitest';

import { useApi } from '@proton/app-context/useApi';

import type { PersonalAccessToken } from './personalAccessToken';
import { useCreatePersonalAccessToken, usePersonalAccessTokens } from './usePersonalAccessTokens';

const createNotification = vi.fn();
vi.mock('@proton/app-context/useApi');
vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: () => ({ createNotification }) }));
vi.mock('@proton/account/userKeys/hooks', () => ({
    useGetUserKeys: () => () => Promise.resolve([{ publicKey: {} }]),
}));
vi.mock('./apiKeysHelpers', async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    buildPersonalAccessTokenKey: () => Promise.resolve('encrypted-key'),
}));

const token = (PersonalAccessTokenID: string, CreateTime: number): PersonalAccessToken => ({
    PersonalAccessTokenID,
    Name: PersonalAccessTokenID,
    PersonalAccessTokenKey: 'key',
    ExpireTime: 0,
    CreateTime,
    ModifyTime: 0,
    TokenMask: 0,
});

const listResponse = (tokens: PersonalAccessToken[]) => ({
    PersonalAccessTokens: { PersonalAccessTokens: tokens, Total: tokens.length, LastToken: null },
});

const deferred = <T>() => {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((done) => {
        resolve = done;
    });
    return { promise, resolve };
};

describe('usePersonalAccessTokens', () => {
    beforeEach(() => {
        createNotification.mockClear();
    });

    it('lists the keys newest first', async () => {
        (useApi as Mock).mockReturnValue(vi.fn().mockResolvedValue(listResponse([token('old', 1), token('new', 2)])));

        const { result } = renderHook(() => usePersonalAccessTokens());

        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(result.current.tokens.map(({ PersonalAccessTokenID }) => PersonalAccessTokenID)).toEqual(['new', 'old']);
    });

    it("doesn't bring back a deleted key from a list asked for before the delete finished", async () => {
        const staleList = deferred<unknown>();
        const api = vi
            .fn()
            .mockResolvedValueOnce(listResponse([token('a', 1), token('b', 2)]))
            .mockReturnValueOnce(staleList.promise)
            .mockResolvedValueOnce({ Code: 1000 });
        (useApi as Mock).mockReturnValue(api);
        const { result } = renderHook(() => usePersonalAccessTokens());
        await waitFor(() => expect(result.current.isLoading).toBe(false));

        let reload!: Promise<void>;
        act(() => {
            reload = result.current.reload();
        });
        await act(() => result.current.deleteToken('a'));
        await act(async () => {
            staleList.resolve(listResponse([token('a', 1), token('b', 2)]));
            await reload;
        });

        expect(result.current.tokens.map(({ PersonalAccessTokenID }) => PersonalAccessTokenID)).toEqual(['b']);
    });

    it('takes a key that is already gone as deleted', async () => {
        const api = vi
            .fn()
            .mockResolvedValueOnce(listResponse([token('a', 1)]))
            .mockRejectedValueOnce({ status: 404 });
        (useApi as Mock).mockReturnValue(api);
        const { result } = renderHook(() => usePersonalAccessTokens());
        await waitFor(() => expect(result.current.isLoading).toBe(false));

        await act(() => result.current.deleteToken('a'));

        expect(result.current.tokens).toEqual([]);
        expect(createNotification).toHaveBeenCalledWith({ text: 'API key deleted' });
    });
});

describe('useCreatePersonalAccessToken', () => {
    it('creates one key at a time', async () => {
        const created = deferred<unknown>();
        const api = vi.fn().mockReturnValue(created.promise);
        (useApi as Mock).mockReturnValue(api);
        const { result } = renderHook(() => useCreatePersonalAccessToken());

        const first = result.current('My script', 30);
        const second = await result.current('My script', 30);
        created.resolve({ PersonalAccessToken: { Token: 'secret' } });

        expect(second).toBeUndefined();
        expect(await first).toBe('secret');
        expect(api).toHaveBeenCalledTimes(1);
        expect(api).toHaveBeenCalledWith(
            expect.objectContaining({ method: 'post', data: expect.objectContaining({ Name: 'My script' }) })
        );
    });
});
