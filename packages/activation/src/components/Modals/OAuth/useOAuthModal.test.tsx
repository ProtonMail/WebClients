import type { ReactNode } from 'react';
import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, renderHook } from '@testing-library/react';
import { vi } from 'vitest';

import { EASY_SWITCH_SOURCES, ImportProvider, ImportType } from '../../../interface';
import { changeOAuthStep, startOauthDraft } from '../../../logic/draft/oauthDraft/oauthDraft.actions';
import oauthDraft from '../../../logic/draft/oauthDraft/oauthDraft.slice';
import useOAuthModal from './useOAuthModal';

const mockTriggerOAuthPopup = vi.fn();
const mockCreateNotification = vi.fn();

vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification: mockCreateNotification }),
}));
vi.mock('@proton/account/addresses/hooks', () => ({ useAddresses: () => [[], false] }));
vi.mock('@proton/account/user/hooks', () => ({ useUser: () => [{}, false] }));
vi.mock('@proton/calendar/calendars/hooks', () => ({ useCalendars: () => [[], false] }));
vi.mock('@proton/mail/store/labels/hooks', () => ({ useFolders: () => [[], false], useLabels: () => [[], false] }));
vi.mock('../../../hooks/useAvailableAddresses', () => ({ default: () => ({ availableAddresses: [] }) }));
vi.mock('../../../hooks/useOAuthPopup', () => ({
    default: () => ({ triggerOAuthPopup: mockTriggerOAuthPopup, loadingConfig: false }),
}));
vi.mock('../../../telemetry/accountImportFlow', () => ({ trackAccountImportEasySwitchError: vi.fn() }));

const setup = (products: ImportType[], handlesOAuthError: boolean) => {
    const store = configureStore({
        reducer: { oauthDraft },
        middleware: (getDefaultMiddleware) =>
            getDefaultMiddleware({ thunk: { extraArgument: { api: vi.fn() } }, serializableCheck: false }),
    });
    store.dispatch(startOauthDraft({ provider: ImportProvider.GOOGLE, products, source: EASY_SWITCH_SOURCES.UNKNOWN }));
    store.dispatch(changeOAuthStep('instructions'));

    const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>;
    const { result } = renderHook(() => useOAuthModal({ handlesOAuthError }), { wrapper });
    act(() => result.current.triggerOAuth());

    const args = mockTriggerOAuthPopup.mock.calls[0][0];
    return { store, args, getState: () => store.getState().oauthDraft };
};

describe('useOAuthModal', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('when the active views handle the OAuth error', () => {
        it('flags an OAuth state mismatch', () => {
            const { args, getState } = setup([ImportType.DRIVE], true);

            act(() => args.onError('state-mismatch'));

            expect(getState().mailImport?.hasOAuthError).toBe(true);
        });

        it('does nothing when the user cancels, so they can try again from the instructions', () => {
            const { args, getState } = setup([ImportType.DRIVE], true);

            act(() => args.onError('cancelled'));

            expect(getState().mailImport?.hasOAuthError).toBeFalsy();
            expect(getState().mailImport?.step).toBe('instructions');
        });
    });

    describe('when the active views do not handle the OAuth error', () => {
        it('leaves the error to the default notification, even for a Drive-only draft', () => {
            const { args } = setup([ImportType.DRIVE], false);

            expect(args.onError).toBeUndefined();
        });

        it('shows a notification and closes the import when there is no Proton address', async () => {
            const { args, getState } = setup([ImportType.MAIL], false);

            await act(() => args.callback({ Code: 'code', Provider: 1, RedirectUri: 'https://proton.me' }));

            expect(mockCreateNotification).toHaveBeenCalledTimes(1);
            expect(mockCreateNotification).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));
            expect(getState().step).toBe('idle');
        });

        it('does not stay on the loading step when the importer creation fails for a Drive-only draft', async () => {
            const { args, getState } = setup([ImportType.DRIVE], false);

            // The api mock returns undefined, so the token creation fails
            await act(() => args.callback({ Code: 'code', Provider: 1, RedirectUri: 'https://proton.me' }));

            expect(getState().mailImport).toBeUndefined();
            expect(mockCreateNotification).not.toHaveBeenCalled();
        });
    });

    it('keeps the draft and flags the error when the views handle it and the importer creation fails', async () => {
        const { args, getState } = setup([ImportType.DRIVE], true);

        await act(() => args.callback({ Code: 'code', Provider: 1, RedirectUri: 'https://proton.me' }));

        expect(getState().mailImport?.hasOAuthError).toBe(true);
        expect(mockCreateNotification).not.toHaveBeenCalled();
    });
});
