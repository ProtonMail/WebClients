import { act } from '@testing-library/react';
import type { MockInstance } from 'vitest';

import { wait } from '@proton/shared/lib/helpers/promise';

import { renderHook } from '../../helpers/tests/render';
import { oneTimeCodesActions } from '../../store/oneTimeCodes/oneTimeCodesSlice';
import type { MailState, MailStore } from '../../store/store';
import type { OneTimeCodeToSave } from './useSaveOneTimeCode';
import { useSaveOneTimeCode } from './useSaveOneTimeCode';

const NOW = 1_800_000_000_000;

const entry: OneTimeCodeToSave = { messageID: 'm1', conversationID: 'c1', code: '123456', timestampMs: NOW - 1000 };

describe('useSaveOneTimeCode', () => {
    let dispatch: MockInstance<MailStore['dispatch']>;
    let current: OneTimeCodeToSave | null;

    const savesDispatched = () => {
        return dispatch.mock.calls.filter(([action]) => {
            return oneTimeCodesActions.save.match(action);
        }).length;
    };

    const render = (preloadedState?: Partial<MailState>) => {
        return renderHook({
            useCallback: () => {
                useSaveOneTimeCode(current);
            },
            preloadedState,
            init: (store) => {
                dispatch = vi.spyOn(store, 'dispatch');
            },
        });
    };

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(NOW);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('saves a new entry once, even across re-renders with an equal entry', async () => {
        current = entry;
        const { store, rerender } = await render();

        current = { ...entry };
        rerender();

        expect(store.getState().oneTimeCodes).toEqual({
            m1: { code: '123456', timestampMs: NOW - 1000, conversationID: 'c1' },
        });
        expect(savesDispatched()).toBe(1);
    });

    it('saves nothing without an entry', async () => {
        current = null;
        const { store } = await render();

        expect(store.getState().oneTimeCodes).toEqual({});
        expect(savesDispatched()).toBe(0);
    });

    it('saves nothing when the same entry is already stored', async () => {
        current = entry;
        await render({
            oneTimeCodes: { m1: { code: '123456', timestampMs: NOW - 1000, conversationID: 'c1' } },
        });

        expect(savesDispatched()).toBe(0);
    });

    it('saves again when the code changes', async () => {
        current = entry;
        const { store, rerender } = await render();

        current = { ...entry, code: '654321' };
        rerender();

        expect(store.getState().oneTimeCodes.m1.code).toBe('654321');
        expect(savesDispatched()).toBe(2);
    });

    describe('when only filling an empty entry', () => {
        it('saves when nothing is stored for the message', async () => {
            const { store } = await renderHook({
                useCallback: () => {
                    useSaveOneTimeCode(entry, { onlyWhenEmpty: true });
                },
            });

            expect(store.getState().oneTimeCodes.m1?.code).toBe('123456');
        });

        it('keeps an entry already stored with another code', async () => {
            const stored = { code: '735204', timestampMs: NOW - 1000, conversationID: 'c1' };
            const { store } = await renderHook({
                useCallback: () => {
                    useSaveOneTimeCode(entry, { onlyWhenEmpty: true });
                },
                preloadedState: { oneTimeCodes: { m1: stored } },
                init: (initStore) => {
                    dispatch = vi.spyOn(initStore, 'dispatch');
                },
            });

            expect(store.getState().oneTimeCodes.m1).toEqual(stored);
            expect(savesDispatched()).toBe(0);
        });

        it('lets the email opened after the list row save its code once, without saving back and forth', async () => {
            let openedEntry: OneTimeCodeToSave | null = null;
            const { store, rerender } = await renderHook({
                useCallback: () => {
                    useSaveOneTimeCode(entry, { onlyWhenEmpty: true });
                    useSaveOneTimeCode(openedEntry);
                },
                init: (initStore) => {
                    dispatch = vi.spyOn(initStore, 'dispatch');
                },
            });

            openedEntry = { ...entry, code: '735204' };
            rerender();
            await act(() => {
                return wait(0);
            });

            expect(store.getState().oneTimeCodes.m1?.code).toBe('735204');
            expect(savesDispatched()).toBe(2);
        });
    });
});
