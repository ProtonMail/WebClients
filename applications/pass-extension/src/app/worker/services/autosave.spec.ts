import type { MockedFunction } from 'vitest';

import { itemBuilder } from '@proton/pass/lib/items/item.builder';
import { intoSelectedItem } from '@proton/pass/lib/items/item.utils';
import { itemCreate, itemEdit } from '@proton/pass/store/actions/creators/item';
import type { State } from '@proton/pass/store/types';
import { PassFeature } from '@proton/pass/types/api/features';
import { ShareRole } from '@proton/pass/types/data/shares';
import { AutofillMode } from '@proton/pass/types/protobuf';
import { AutosaveMode } from '@proton/pass/types/worker/autosave';
import type { FormEntry } from '@proton/pass/types/worker/form';
import { FormEntryStatus } from '@proton/pass/types/worker/form';
import { deobfuscate } from '@proton/pass/utils/obfuscate/xor';
import { uniqueId } from '@proton/pass/utils/string/unique-id';
import { createTestShare } from '@proton/pass/utils/tests/fixtures/shares';
import { UNIX_HOUR } from '@proton/pass/utils/time/constants';
import { getEpoch } from '@proton/pass/utils/time/epoch';

import {
    getMockItemRevision,
    getMockPasskey,
    getMockState,
    mockShareId,
    setMockMessageSender,
} from '../../../__mocks__/mocks';
import { expectMessageFailure, expectMessageSuccess } from '../../../__mocks__/utils';
import { contentScriptMessage, sendMessage } from '../../../lib/message/send-message';
import { fetchRelatedOrigins } from '../../../lib/utils/webauthn';
import { WorkerMessageType } from '../../../types/messages';
import type * as ChannelMock from '../__mocks__/channel';
import store from '../__mocks__/store';
import { WorkerContext } from '../context/inject';
import { createAutoSaveService } from './autosave';

vi.mock('../channel');
vi.mock('../../config', () => ({ default: { SSO_URL: 'https://account.proton.me' } }));
vi.mock('../../../lib/utils/webauthn', () => ({ fetchRelatedOrigins: vi.fn() }));

const { default: WorkerMessageBroker } = (await import('../channel')) as typeof ChannelMock;

describe('AutosaveService [worker]', () => {
    const autosave = createAutoSaveService();
    const registeredMessages = [...WorkerMessageBroker.registerMessage.mock.calls];

    beforeEach(() => {
        WorkerContext.set({ service: { store } } as any);
        store.getState.mockReturnValue(getMockState());
    });

    afterEach(() => {
        WorkerContext.clear();
        store.getState.mockClear();
        store.dispatch.mockClear();
        store.dispatchAsyncRequest.mockClear();
    });

    describe('resolve', () => {
        const submission: FormEntry<FormEntryStatus.COMMITTED> = {
            data: { userIdentifier: 'test@proton.me', password: 'p4ssw0rd' },
            domain: 'domain.com',
            port: null,
            protocol: 'https:',
            url: 'https://domain.com',
            formId: uniqueId(),
            status: FormEntryStatus.COMMITTED,
            submit: false,
            type: 'login',
            updatedAt: -1,
            submittedAt: -1,
            frameId: 0,
        };

        const defaultOnDomain = { url: 'https://domain.com/', mode: AutofillMode.Default };

        const withSavedLogin = (login: {
            itemEmail?: string;
            itemUsername?: string;
            password: string;
            autofillUrls?: { url: string; mode: AutofillMode }[];
        }) => {
            const item = itemBuilder('login');
            item.get('metadata').set('name', 'Domain.com');
            item.get('content')
                .set('itemEmail', login.itemEmail ?? '')
                .set('itemUsername', login.itemUsername ?? '')
                .set('password', login.password)
                .set('autofillUrls', login.autofillUrls ?? [defaultOnDomain]);

            const revision = getMockItemRevision({ data: item.data });
            const state = getMockState();
            state.items.byShareId[mockShareId][revision.itemId] = revision;
            store.getState.mockReturnValueOnce(state);

            return revision;
        };

        test('should prompt for new item if no match', () => {
            const result = autosave.resolve(submission);
            expect(result).toEqual({
                shouldPrompt: true,
                data: { type: AutosaveMode.NEW, isCurrentProtonAccount: false },
            });
        });

        describe('current Proton account detection', () => {
            const protonSubmission = { ...submission, domain: 'proton.me', url: 'https://account.proton.me/login' };

            const getStateWithUser = () => {
                const state = getMockState();
                state.user.user = { Name: 'john', Email: 'john@proton.me' } as any;
                state.user.addresses = { addressId: { Email: 'john.doe@pm.me' } } as any;
                return state;
            };

            test.each(['john', 'John@proton.me', 'john.doe@pm.me', 'johndoe@pm.me'])(
                'should flag login for current account `%s` on proton domain',
                (userIdentifier) => {
                    store.getState.mockReturnValueOnce(getStateWithUser());
                    const result = autosave.resolve({
                        ...protonSubmission,
                        data: { ...submission.data, userIdentifier },
                    });
                    expect(result).toEqual({
                        shouldPrompt: true,
                        data: { type: AutosaveMode.NEW, isCurrentProtonAccount: true },
                    });
                }
            );

            test('should not flag login for another proton account', () => {
                store.getState.mockReturnValueOnce(getStateWithUser());
                const data = { ...submission.data, userIdentifier: 'jane@proton.me' };
                const result = autosave.resolve({ ...protonSubmission, data });
                expect(result).toEqual({
                    shouldPrompt: true,
                    data: { type: AutosaveMode.NEW, isCurrentProtonAccount: false },
                });
            });

            test('should not flag current account email on non-proton domain', () => {
                store.getState.mockReturnValueOnce(getStateWithUser());
                const data = { ...submission.data, userIdentifier: 'john@proton.me' };
                const result = autosave.resolve({ ...submission, data });
                expect(result).toEqual({
                    shouldPrompt: true,
                    data: { type: AutosaveMode.NEW, isCurrentProtonAccount: false },
                });
            });
        });

        test('should not prompt if form credentials are invalid', () => {
            const result = autosave.resolve({ ...submission, data: { userIdentifier: '', password: '' } });
            expect(result).toEqual({ shouldPrompt: false });
        });

        test('should prompt for item update if matching email and password change', () => {
            const item = itemBuilder('login');
            item.get('metadata').set('name', 'Domain.com');
            item.get('content')
                .set('itemEmail', submission.data.userIdentifier)
                .set('itemUsername', '')
                .set('password', '') /* different password */
                .set('autofillUrls', [{ url: 'https://domain.com/', mode: AutofillMode.Default }]);

            const revision = getMockItemRevision({ data: item.data });
            const state = getMockState();
            state.items.byShareId[mockShareId][revision.itemId] = revision;
            store.getState.mockReturnValueOnce(state);

            expect(autosave.resolve(submission)).toEqual({
                shouldPrompt: true,
                data: {
                    type: AutosaveMode.UPDATE,
                    candidates: [
                        {
                            itemId: revision.itemId,
                            shareId: mockShareId,
                            name: 'Domain.com',
                            url: 'https://domain.com/',
                            userIdentifier: 'test@proton.me',
                        },
                    ],
                    isCurrentProtonAccount: false,
                },
            });
        });

        test('should prompt for item update if matching username and password change', () => {
            const item = itemBuilder('login');
            item.get('metadata').set('name', 'Domain.com');
            item.get('content')
                .set('itemEmail', '')
                .set('itemUsername', submission.data.userIdentifier)
                .set('password', '') /* different password */
                .set('autofillUrls', [{ url: 'https://domain.com/', mode: AutofillMode.Default }]);

            const revision = getMockItemRevision({ data: item.data });
            const state = getMockState();
            state.items.byShareId[mockShareId][revision.itemId] = revision;
            store.getState.mockReturnValueOnce(state);

            expect(autosave.resolve(submission)).toEqual({
                shouldPrompt: true,
                data: {
                    type: AutosaveMode.UPDATE,
                    candidates: [
                        {
                            itemId: revision.itemId,
                            shareId: mockShareId,
                            name: 'Domain.com',
                            url: 'https://domain.com/',
                            userIdentifier: 'test@proton.me',
                        },
                    ],
                    isCurrentProtonAccount: false,
                },
            });
        });

        test('should not prompt for item update if matching email and no password change', () => {
            const item = itemBuilder('login');
            item.get('metadata').set('name', 'Domain.com');
            item.get('content')
                .set('itemEmail', submission.data.userIdentifier)
                .set('password', submission.data.password) /* same password */
                .set('autofillUrls', [{ url: 'https://domain.com/', mode: AutofillMode.Default }]);

            const revision = getMockItemRevision({ data: item.data });
            const state = getMockState();
            state.items.byShareId[mockShareId][revision.itemId] = revision;
            store.getState.mockReturnValueOnce(state);

            expect(autosave.resolve(submission)).toEqual({ shouldPrompt: false });
        });

        test('should not prompt for item update if matching username and no password change', () => {
            const item = itemBuilder('login');
            item.get('metadata').set('name', 'Domain.com');
            item.get('content')
                .set('itemUsername', submission.data.userIdentifier)
                .set('password', submission.data.password) /* same password */
                .set('autofillUrls', [{ url: 'https://domain.com/', mode: AutofillMode.Default }]);

            const revision = getMockItemRevision({ data: item.data });
            const state = getMockState();
            state.items.byShareId[mockShareId][revision.itemId] = revision;
            store.getState.mockReturnValueOnce(state);

            expect(autosave.resolve(submission)).toEqual({ shouldPrompt: false });
        });

        test.each([
            { label: 'no port specified while browsing', value: 'https://domain.com:3000/' },
            { label: 'browsing with an upgraded https protocol', value: 'http://domain.com/' },
        ])("should not prompt on $label (matches the engine's own port/protocol leniency)", (testCase) => {
            const item = itemBuilder('login');
            item.get('metadata').set('name', 'Domain.com');
            item.get('content')
                .set('itemEmail', submission.data.userIdentifier)
                .set('password', submission.data.password) /* same password */
                .set('autofillUrls', [{ url: testCase.value, mode: AutofillMode.Default }]);

            const revision = getMockItemRevision({ data: item.data });
            const state = getMockState();
            state.items.byShareId[mockShareId][revision.itemId] = revision;
            store.getState.mockReturnValueOnce(state);

            expect(autosave.resolve(submission)).toEqual({ shouldPrompt: false });
        });

        test('should not prompt if identical credentials exist on a subdomain of the current page', () => {
            const item = itemBuilder('login');
            item.get('metadata').set('name', 'Domain.com');
            item.get('content')
                .set('itemEmail', submission.data.userIdentifier)
                .set('password', submission.data.password) /* same password */
                .set('autofillUrls', [{ url: 'https://accounts.domain.com', mode: AutofillMode.Default }]);

            const revision = getMockItemRevision({ data: item.data });
            const state = getMockState();
            state.items.byShareId[mockShareId][revision.itemId] = revision;
            store.getState.mockReturnValueOnce(state);

            expect(autosave.resolve(submission)).toEqual({ shouldPrompt: false });
        });

        test('should not prompt if identical credentials exist on a sibling subdomain of the current page', () => {
            const item = itemBuilder('login');
            item.get('metadata').set('name', 'Domain.com');
            item.get('content')
                .set('itemEmail', submission.data.userIdentifier)
                .set('password', submission.data.password) /* same password */
                .set('autofillUrls', [{ url: 'https://auth.domain.com', mode: AutofillMode.Default }]);

            const revision = getMockItemRevision({ data: item.data });
            const state = getMockState();
            state.items.byShareId[mockShareId][revision.itemId] = revision;
            store.getState.mockReturnValueOnce(state);

            expect(autosave.resolve({ ...submission, url: 'https://sub.domain.com' })).toEqual({
                shouldPrompt: false,
            });
        });

        /* Candidate selection scores the full page URL, so every rule autofill
         * honours also suppresses autosave (IDTEAM-6487) */
        test.each([
            {
                label: 'Pattern',
                mode: AutofillMode.Pattern,
                rule: 'https://*.domain.com',
                page: 'https://sub.domain.com/login',
            },
            {
                label: 'Exact',
                mode: AutofillMode.Exact,
                rule: 'https://sub.domain.com',
                page: 'https://sub.domain.com',
            },
            {
                label: 'ExactPath',
                mode: AutofillMode.ExactPath,
                rule: 'https://domain.com/login',
                page: 'https://domain.com/login',
            },
            {
                label: 'StartWith',
                mode: AutofillMode.StartWith,
                rule: 'https://domain.com/app',
                page: 'https://domain.com/app/login',
            },
        ])('should not prompt if identical credentials exist under a $label rule', ({ mode, rule, page }) => {
            const item = itemBuilder('login');
            item.get('metadata').set('name', 'Domain.com');
            item.get('content')
                .set('itemEmail', submission.data.userIdentifier)
                .set('password', submission.data.password) /* same password */
                .set('autofillUrls', [{ url: rule, mode }]);

            const revision = getMockItemRevision({ data: item.data });
            const state = getMockState();
            state.items.byShareId[mockShareId][revision.itemId] = revision;
            store.getState.mockReturnValueOnce(state);

            expect(autosave.resolve({ ...submission, url: page })).toEqual({ shouldPrompt: false });
        });

        test('should prompt for new item if the form page is outside a StartWith rule', () => {
            const item = itemBuilder('login');
            item.get('metadata').set('name', 'Domain.com');
            item.get('content')
                .set('itemEmail', submission.data.userIdentifier)
                .set('password', submission.data.password) /* same password */
                .set('autofillUrls', [{ url: 'https://domain.com/app', mode: AutofillMode.StartWith }]);

            const revision = getMockItemRevision({ data: item.data });
            const state = getMockState();
            state.items.byShareId[mockShareId][revision.itemId] = revision;
            store.getState.mockReturnValueOnce(state);

            expect(autosave.resolve({ ...submission, url: 'https://domain.com/other/login' })).toEqual({
                shouldPrompt: true,
                data: { type: AutosaveMode.NEW, isCurrentProtonAccount: false },
            });
        });

        test('should not prompt if identical credentials exist under a RegularExpression rule', () => {
            const item = itemBuilder('login');
            item.get('metadata').set('name', 'Domain.com');
            item.get('content')
                .set('itemEmail', submission.data.userIdentifier)
                .set('password', submission.data.password) /* same password */
                .set('autofillUrls', [
                    { url: '^https://sub\\.domain\\.com/login$', mode: AutofillMode.RegularExpression },
                ]);

            const revision = getMockItemRevision({ data: item.data });
            const state = getMockState();
            state.items.byShareId[mockShareId][revision.itemId] = revision;
            state.user.features = { [PassFeature.PassAutofillUrlRegex]: true };
            store.getState.mockReturnValueOnce(state);

            expect(autosave.resolve({ ...submission, url: 'https://sub.domain.com/login' })).toEqual({
                shouldPrompt: false,
            });
        });

        test('should prompt for update if identical username but different password on a subdomain', () => {
            const item = itemBuilder('login');
            item.get('metadata').set('name', 'Domain.com');
            item.get('content')
                .set('itemEmail', submission.data.userIdentifier)
                .set('password', 'something-else') /* different password */
                .set('autofillUrls', [{ url: 'https://accounts.domain.com', mode: AutofillMode.Default }]);

            const revision = getMockItemRevision({ data: item.data });
            const state = getMockState();
            state.items.byShareId[mockShareId][revision.itemId] = revision;
            store.getState.mockReturnValueOnce(state);

            expect(autosave.resolve(submission)).toEqual({
                shouldPrompt: true,
                data: {
                    type: AutosaveMode.UPDATE,
                    candidates: [
                        {
                            itemId: revision.itemId,
                            shareId: mockShareId,
                            name: 'Domain.com',
                            url: 'https://accounts.domain.com',
                            userIdentifier: 'test@proton.me',
                        },
                    ],
                    isCurrentProtonAccount: false,
                },
            });
        });

        test('should not prompt if identical credentials exist in a legacy `urls` item homed on a subdomain', () => {
            /* Pre-5512 regression: item autosaved on a subdomain page before the
             * matching update, used afterwards on the apex page — data unchanged,
             * only suppression semantics tightened around it (IDTEAM-6487) */
            const item = itemBuilder('login');
            item.get('metadata').set('name', 'Domain.com');
            item.get('content')
                .set('itemEmail', submission.data.userIdentifier)
                .set('password', submission.data.password) /* same password */
                .set('autofillUrls', [{ url: 'https://sub.domain.com', mode: AutofillMode.Default }]);

            const revision = getMockItemRevision({ data: item.data });
            const state = getMockState();
            state.items.byShareId[mockShareId][revision.itemId] = revision;
            store.getState.mockReturnValueOnce(state);

            expect(autosave.resolve(submission)).toEqual({ shouldPrompt: false });
        });

        describe('email or username typed with another case', () => {
            test('should not prompt when the saved email only differs by case', () => {
                withSavedLogin({ itemEmail: 'Test@Proton.me', password: submission.data.password });
                expect(autosave.resolve(submission)).toEqual({ shouldPrompt: false });
            });

            test('should not prompt when the saved username only differs by case', () => {
                withSavedLogin({ itemUsername: 'JohnDoe', password: submission.data.password });
                expect(
                    autosave.resolve({ ...submission, data: { ...submission.data, userIdentifier: 'johndoe' } })
                ).toEqual({
                    shouldPrompt: false,
                });
            });

            test('should prompt for an update of the saved login when the password changed', () => {
                const revision = withSavedLogin({ itemEmail: 'Test@Proton.me', password: 'old-password' });

                expect(autosave.resolve(submission)).toEqual({
                    shouldPrompt: true,
                    data: {
                        type: AutosaveMode.UPDATE,
                        isCurrentProtonAccount: false,
                        candidates: [expect.objectContaining({ itemId: revision.itemId })],
                    },
                });
            });
        });

        describe('login with a "Never" rule for the page', () => {
            const loginPage = 'https://domain.com/login';
            const neverOnLoginPage = { url: loginPage, mode: AutofillMode.Never };
            const blockedOnLoginPage = [defaultOnDomain, neverOnLoginPage];

            test.each([
                { label: 'alongside a Default rule', autofillUrls: blockedOnLoginPage },
                { label: 'as its only rule', autofillUrls: [neverOnLoginPage] },
            ])('should not prompt if the same credentials are saved with the Never rule $label', ({ autofillUrls }) => {
                withSavedLogin({
                    itemEmail: submission.data.userIdentifier,
                    password: submission.data.password,
                    autofillUrls,
                });
                expect(autosave.resolve({ ...submission, url: loginPage })).toEqual({ shouldPrompt: false });
            });

            test('should prompt for an update of that login if the password changed', () => {
                const revision = withSavedLogin({
                    itemEmail: submission.data.userIdentifier,
                    password: 'old-password',
                    autofillUrls: blockedOnLoginPage,
                });

                expect(autosave.resolve({ ...submission, url: loginPage })).toEqual({
                    shouldPrompt: true,
                    data: {
                        type: AutosaveMode.UPDATE,
                        isCurrentProtonAccount: false,
                        candidates: [
                            expect.objectContaining({ itemId: revision.itemId, userIdentifier: 'test@proton.me' }),
                        ],
                    },
                });
            });

            test('should prompt for a new item if the user logs in with another account', () => {
                withSavedLogin({
                    itemEmail: 'other@proton.me',
                    password: submission.data.password,
                    autofillUrls: blockedOnLoginPage,
                });

                expect(autosave.resolve({ ...submission, url: loginPage })).toEqual({
                    shouldPrompt: true,
                    data: { type: AutosaveMode.NEW, isCurrentProtonAccount: false },
                });
            });

            test('should not prompt on a signup form if the same credentials are saved', () => {
                withSavedLogin({
                    itemEmail: submission.data.userIdentifier,
                    password: submission.data.password,
                    autofillUrls: blockedOnLoginPage,
                });
                expect(autosave.resolve({ ...submission, type: 'register', url: loginPage })).toEqual({
                    shouldPrompt: false,
                });
            });

            test('should prompt for an update on a signup form if only the password is saved', () => {
                const revision = withSavedLogin({
                    itemEmail: 'other@proton.me',
                    password: submission.data.password,
                    autofillUrls: blockedOnLoginPage,
                });

                expect(autosave.resolve({ ...submission, type: 'register', url: loginPage })).toEqual({
                    shouldPrompt: true,
                    data: {
                        type: AutosaveMode.UPDATE,
                        isCurrentProtonAccount: false,
                        candidates: [
                            expect.objectContaining({ itemId: revision.itemId, userIdentifier: 'other@proton.me' }),
                        ],
                    },
                });
            });
        });

        describe('register', () => {
            const registration: FormEntry<FormEntryStatus.COMMITTED> = { ...submission, type: 'register' };

            test('should prompt for a new item if no saved login shares the password', () => {
                withSavedLogin({ itemEmail: 'other@proton.me', password: 'other-password' });
                expect(autosave.resolve(registration)).toEqual({
                    shouldPrompt: true,
                    data: { type: AutosaveMode.NEW, isCurrentProtonAccount: false },
                });
            });

            test('should prompt for an update of the saved logins sharing the password', () => {
                const revision = withSavedLogin({ itemEmail: 'other@proton.me', password: registration.data.password });

                expect(autosave.resolve(registration)).toEqual({
                    shouldPrompt: true,
                    data: {
                        type: AutosaveMode.UPDATE,
                        candidates: [
                            expect.objectContaining({ itemId: revision.itemId, userIdentifier: 'other@proton.me' }),
                        ],
                        isCurrentProtonAccount: false,
                    },
                });
            });

            test('should not prompt if the exact credentials are already saved', () => {
                withSavedLogin({ itemEmail: registration.data.userIdentifier, password: registration.data.password });
                expect(autosave.resolve(registration)).toEqual({ shouldPrompt: false });
            });

            test('should not prompt if the saved email only differs by case', () => {
                withSavedLogin({ itemEmail: 'Test@Proton.me', password: registration.data.password });
                expect(autosave.resolve(registration)).toEqual({ shouldPrompt: false });
            });
        });
    });

    describe('`AUTOSAVE_REQUEST`', () => {
        beforeEach(() => setMockMessageSender('https://proton.me'));

        test('should setup message handler', () => {
            const [type] = registeredMessages[0];
            expect(type).toEqual(WorkerMessageType.AUTOSAVE_REQUEST);
        });

        test('should handle new item with email', async () => {
            store.dispatchAsyncRequest.mockImplementationOnce(async () => ({ type: 'success' }));

            const response = await sendMessage(
                contentScriptMessage({
                    type: WorkerMessageType.AUTOSAVE_REQUEST,
                    payload: {
                        type: AutosaveMode.NEW,
                        optimisticId: uniqueId(),
                        folderId: null,
                        shareId: mockShareId,
                        userIdentifier: 'john@proton.me',
                        password: '123',
                        name: 'Test item',
                    },
                })
            );

            const [actions, created] = store.dispatchAsyncRequest.mock.lastCall!;

            expectMessageSuccess(response);
            expect(actions).toEqual(itemCreate);
            expect(created.metadata.name).toEqual('Test item');
            expect(created.content.autofillUrls).toEqual([{ url: 'https://proton.me/', mode: AutofillMode.Default }]);
            expect(deobfuscate(created.content.itemEmail)).toEqual('john@proton.me');
            expect(deobfuscate(created.content.password)).toEqual('123');
        });

        test('should handle new item with username', async () => {
            store.dispatchAsyncRequest.mockImplementationOnce(async () => ({ type: 'success' }));

            const response = await sendMessage(
                contentScriptMessage({
                    type: WorkerMessageType.AUTOSAVE_REQUEST,
                    payload: {
                        type: AutosaveMode.NEW,
                        optimisticId: uniqueId(),
                        folderId: null,
                        shareId: mockShareId,
                        userIdentifier: 'john',
                        password: '123',
                        name: 'Test item',
                    },
                })
            );

            const [actions, created] = store.dispatchAsyncRequest.mock.lastCall!;

            expectMessageSuccess(response);
            expect(actions).toEqual(itemCreate);
            expect(created.metadata.name).toEqual('Test item');
            expect(created.content.autofillUrls).toEqual([{ url: 'https://proton.me/', mode: AutofillMode.Default }]);
            expect(deobfuscate(created.content.itemUsername)).toEqual('john');
            expect(deobfuscate(created.content.password)).toEqual('123');
        });

        test('should handle new item with passkey', async () => {
            store.dispatchAsyncRequest.mockImplementationOnce(async () => ({ type: 'success' }));

            const passkey = getMockPasskey();
            const response = await sendMessage(
                contentScriptMessage({
                    type: WorkerMessageType.AUTOSAVE_REQUEST,
                    payload: {
                        type: AutosaveMode.NEW,
                        optimisticId: uniqueId(),
                        folderId: null,
                        shareId: mockShareId,
                        userIdentifier: passkey.userName,
                        password: '',
                        passkey,
                        name: 'Test passkey',
                    },
                })
            );

            const [actions, created] = store.dispatchAsyncRequest.mock.lastCall!;

            expectMessageSuccess(response);
            expect(actions).toEqual(itemCreate);
            expect(created.metadata.name).toEqual('Test passkey');
            expect(created.content.autofillUrls).toEqual([{ url: 'https://proton.me/', mode: AutofillMode.Default }]);
            expect(deobfuscate(created.content.itemEmail)).toEqual(passkey.userName);
            expect(deobfuscate(created.content.password)).toEqual('');
            expect(created.content.passkeys).toEqual([passkey]);
        });

        test('should fail if malformed request', async () => {
            const response = await sendMessage(
                contentScriptMessage({
                    type: WorkerMessageType.AUTOSAVE_REQUEST,
                    payload: {} as any,
                })
            );

            expectMessageFailure(response);
        });

        test('should return error if item to update does not exist', async () => {
            const response = await sendMessage(
                contentScriptMessage({
                    type: WorkerMessageType.AUTOSAVE_REQUEST,
                    payload: {
                        itemId: 'unknown-item-id',
                        name: 'Domain.com#Update',
                        password: 'new-password',
                        shareId: mockShareId,
                        type: AutosaveMode.UPDATE,
                        userIdentifier: 'test@proton.me',
                    },
                })
            );

            expectMessageFailure(response);
            expect(response.error).toBe('Item does not exist');
        });

        test('should keep autofill rules untouched on item update', async () => {
            setMockMessageSender('https://sub.domain.com');
            const item = itemBuilder('login');
            const passkey = getMockPasskey();

            item.get('metadata').set('name', 'Domain.com');
            item.get('content')
                .set('itemEmail', 'test@proton.me')
                .set('passkeys', [passkey])
                .set('autofillUrls', [{ url: 'https://domain.com/', mode: AutofillMode.Default }]);

            const revision = getMockItemRevision({ data: item.data });
            const state = getMockState();

            state.items.byShareId[mockShareId][revision.itemId] = revision;
            store.getState.mockReturnValueOnce(state);
            store.dispatchAsyncRequest.mockImplementationOnce(async () => ({ type: 'success' }));

            const response = await sendMessage(
                contentScriptMessage({
                    type: WorkerMessageType.AUTOSAVE_REQUEST,
                    payload: {
                        itemId: revision.itemId,
                        name: 'Domain.com#Update',
                        password: 'new-password',
                        shareId: mockShareId,
                        type: AutosaveMode.UPDATE,
                        userIdentifier: 'test@proton.me',
                    },
                })
            );

            const [actions, updated] = store.dispatchAsyncRequest.mock.lastCall!;

            expectMessageSuccess(response);
            expect(actions).toEqual(itemEdit);
            expect(updated.metadata.name).toEqual('Domain.com#Update');
            expect(updated.content.autofillUrls).toEqual([{ url: 'https://domain.com/', mode: AutofillMode.Default }]);
            expect(deobfuscate(updated.content.itemEmail)).toEqual('test@proton.me');
            expect(deobfuscate(updated.content.password)).toEqual('new-password');
            expect(updated.content.passkeys).toEqual([passkey]);
        });

        test('should handle item update with passkey', async () => {
            setMockMessageSender('https://domain.com');

            const item = itemBuilder('login');
            const passkey = getMockPasskey();
            const newPasskey = getMockPasskey();

            item.get('metadata').set('name', 'Domain.com');
            item.get('content')
                .set('itemEmail', 'test@proton.me')
                .set('password', 'existing-password')
                .set('passkeys', [passkey])
                .set('autofillUrls', [{ url: 'https://domain.com/', mode: AutofillMode.Default }]);

            const revision = getMockItemRevision({ data: item.data });
            const state = getMockState();

            state.items.byShareId[mockShareId][revision.itemId] = revision;
            store.getState.mockReturnValueOnce(state);
            store.dispatchAsyncRequest.mockImplementationOnce(async () => ({ type: 'success' }));

            const response = await sendMessage(
                contentScriptMessage({
                    type: WorkerMessageType.AUTOSAVE_REQUEST,
                    payload: {
                        itemId: revision.itemId,
                        name: 'Domain.com#Update',
                        passkey: newPasskey,
                        password: '',
                        shareId: mockShareId,
                        type: AutosaveMode.UPDATE,
                        userIdentifier: newPasskey.userName,
                    },
                })
            );

            const [actions, updated] = store.dispatchAsyncRequest.mock.lastCall!;

            expectMessageSuccess(response);
            expect(actions).toEqual(itemEdit);
            expect(updated.metadata.name).toEqual('Domain.com#Update');
            expect(updated.content.autofillUrls).toEqual([{ url: 'https://domain.com/', mode: AutofillMode.Default }]);
            expect(deobfuscate(updated.content.itemEmail)).toEqual('test@proton.me');
            expect(deobfuscate(updated.content.password)).toEqual('existing-password');
            expect(updated.content.passkeys).toEqual([passkey, newPasskey]);
        });

        test('should handle new item in url with port', async () => {
            setMockMessageSender('https://localhost:3000');
            store.dispatchAsyncRequest.mockImplementationOnce(async () => ({ type: 'success' }));

            const response = await sendMessage(
                contentScriptMessage({
                    type: WorkerMessageType.AUTOSAVE_REQUEST,
                    payload: {
                        type: AutosaveMode.NEW,
                        optimisticId: uniqueId(),
                        folderId: null,
                        shareId: mockShareId,
                        userIdentifier: 'john@proton.me',
                        password: '123',
                        name: 'Test item',
                    },
                })
            );

            const [actions, created] = store.dispatchAsyncRequest.mock.lastCall!;

            expectMessageSuccess(response);
            expect(actions).toEqual(itemCreate);
            expect(created.metadata.name).toEqual('Test item');
            expect(created.content.autofillUrls).toEqual([
                { url: 'https://localhost:3000/', mode: AutofillMode.Default },
            ]);
            expect(deobfuscate(created.content.itemEmail)).toEqual('john@proton.me');
            expect(deobfuscate(created.content.password)).toEqual('123');
        });
    });

    type LoginOptions = {
        email?: string;
        password?: string;
        shareId?: string;
        mode?: AutofillMode;
        lastUseTime?: number;
    };

    const addLogin = (
        state: State,
        urls: (string | { url: string; mode: AutofillMode })[],
        options: LoginOptions = {}
    ) => {
        const {
            email = 'john@proton.me',
            password = 'p4ssw0rd',
            shareId = mockShareId,
            lastUseTime = getEpoch(),
        } = options;
        const mode = options.mode ?? AutofillMode.Default;

        const item = itemBuilder('login');
        item.get('metadata').set('name', 'Facebook');
        item.get('content')
            .set('itemEmail', email)
            .set('password', password)
            .set(
                'autofillUrls',
                urls.map((url) => (typeof url === 'string' ? { url, mode } : url))
            );

        const revision = getMockItemRevision({ data: item.data, shareId, lastUseTime });
        state.items.byShareId[shareId] = { ...state.items.byShareId[shareId], [revision.itemId]: revision };
        return revision;
    };

    /** Scenario: a login saved on Facebook, and the user signs in on Instagram,
     * which facebook.com lists in its `/.well-known/webauthn` file */
    const FACEBOOK_URL = 'https://www.facebook.com/';
    const INSTAGRAM_LOGIN_PAGE = 'https://www.instagram.com/accounts/login';
    const INSTAGRAM_ORIGIN = 'https://www.instagram.com';
    const INSTAGRAM_SAVED_URL = 'https://instagram.com/';

    describe('`AUTOSAVE_RELATED_LOGINS`', () => {
        const credentials = { userIdentifier: 'john@proton.me', password: 'p4ssw0rd' };
        const fetcher = fetchRelatedOrigins as MockedFunction<typeof fetchRelatedOrigins>;
        let state: State;

        const addFacebookLogin = (options?: LoginOptions) => addLogin(state, [FACEBOOK_URL], options);
        const facebookListsOrigins = (origins: string[]) => fetcher.mockResolvedValue(origins);

        const requestRelatedLogins = async () => {
            const response = await sendMessage(
                contentScriptMessage({ type: WorkerMessageType.AUTOSAVE_RELATED_LOGINS, payload: credentials })
            );
            expectMessageSuccess(response);
            return response.candidates;
        };

        beforeEach(() => {
            createAutoSaveService();
            setMockMessageSender(INSTAGRAM_LOGIN_PAGE);
            state = getMockState();
            state.user.features = { [PassFeature.PassAutosaveRelatedOrigins]: true };
            store.getState.mockReturnValue(state);
            fetcher.mockReset();
            facebookListsOrigins([INSTAGRAM_ORIGIN]);
        });

        test('should offer the Facebook login on Instagram when facebook.com lists Instagram', async () => {
            const revision = addFacebookLogin();

            expect(await requestRelatedLogins()).toEqual([
                {
                    itemId: revision.itemId,
                    shareId: mockShareId,
                    name: 'Facebook',
                    url: FACEBOOK_URL,
                    userIdentifier: credentials.userIdentifier,
                    match: 'related_website',
                },
            ]);
            expect(fetcher).toHaveBeenCalledWith('facebook.com');
        });

        test('should not offer it when facebook.com lists Instagram without www (exact origin only)', async () => {
            addFacebookLogin();
            facebookListsOrigins(['https://instagram.com']);
            expect(await requestRelatedLogins()).toEqual([]);
        });

        test('should not offer it when only the password matches', async () => {
            addFacebookLogin({ email: 'jane@proton.me' });
            expect(await requestRelatedLogins()).toEqual([]);
            expect(fetcher).not.toHaveBeenCalled();
        });

        test('should not offer it when only the username matches', async () => {
            addFacebookLogin({ password: 'other' });
            expect(await requestRelatedLogins()).toEqual([]);
            expect(fetcher).not.toHaveBeenCalled();
        });

        test('should not offer it from a read-only vault', async () => {
            const readOnlyShareId = uniqueId();
            state.shares[readOnlyShareId] = createTestShare({ shareId: readOnlyShareId, shareRoleId: ShareRole.READ });
            state.sharesDedupe.dedupe.push(readOnlyShareId);
            state.sharesDedupe.dedupeAndVisible.push(readOnlyShareId);
            addFacebookLogin({ shareId: readOnlyShareId });

            expect(await requestRelatedLogins()).toEqual([]);
            expect(fetcher).not.toHaveBeenCalled();
        });

        test('should not fetch anything when the feature flag is off', async () => {
            state.user.features = {};
            addFacebookLogin();

            expect(await requestRelatedLogins()).toEqual([]);
            expect(fetcher).not.toHaveBeenCalled();
        });

        test('should not count Facebook when the login is blocked there', async () => {
            addFacebookLogin({ mode: AutofillMode.Never });

            expect(await requestRelatedLogins()).toEqual([]);
            expect(fetcher).not.toHaveBeenCalled();
        });

        test('should not offer it when the user blocked Instagram on that login', async () => {
            addLogin(state, [FACEBOOK_URL, { url: INSTAGRAM_SAVED_URL, mode: AutofillMode.Never }]);

            expect(await requestRelatedLogins()).toEqual([]);
        });

        test('should not fetch a router or other local host saved with the same password', async () => {
            addLogin(state, ['http://192.168.1.1/', 'http://router.local/', 'http://localhost:8080/']);

            expect(await requestRelatedLogins()).toEqual([]);
            expect(fetcher).not.toHaveBeenCalled();
        });

        test('should not fetch for a login already saved on Instagram', async () => {
            addLogin(state, [INSTAGRAM_SAVED_URL]);
            expect(await requestRelatedLogins()).toEqual([]);
            expect(fetcher).not.toHaveBeenCalled();
        });

        test('should fetch facebook.com once when several logins use it', async () => {
            addFacebookLogin();
            addLogin(state, ['https://m.facebook.com/']);

            expect(await requestRelatedLogins()).toHaveLength(2);
            expect(fetcher).toHaveBeenCalledTimes(1);
        });

        test('should list the most recently used login first', async () => {
            const usedFirst = addFacebookLogin();
            const usedLast = addFacebookLogin({ lastUseTime: getEpoch() + UNIX_HOUR });

            const candidates = await requestRelatedLogins();

            expect(candidates.map(({ itemId }) => itemId)).toEqual([usedLast.itemId, usedFirst.itemId]);
        });

        describe('login without a website', () => {
            const addLoginWithoutWebsite = (options?: LoginOptions) => addLogin(state, [], options);

            test('should offer it on Instagram without fetching anything', async () => {
                const revision = addLoginWithoutWebsite();

                expect(await requestRelatedLogins()).toEqual([
                    {
                        itemId: revision.itemId,
                        shareId: mockShareId,
                        name: 'Facebook',
                        url: undefined,
                        userIdentifier: credentials.userIdentifier,
                        match: 'no_website',
                    },
                ]);
                expect(fetcher).not.toHaveBeenCalled();
            });

            test('should not offer it when only the password matches', async () => {
                addLoginWithoutWebsite({ email: 'jane@proton.me' });
                expect(await requestRelatedLogins()).toEqual([]);
            });

            test('should not offer it when the feature flag is off', async () => {
                state.user.features = {};
                addLoginWithoutWebsite();
                expect(await requestRelatedLogins()).toEqual([]);
            });

            test('should list it with the Facebook login, most recently used first', async () => {
                const withoutWebsite = addLoginWithoutWebsite();
                const facebook = addFacebookLogin({ lastUseTime: getEpoch() + UNIX_HOUR });

                const candidates = await requestRelatedLogins();

                expect(candidates.map(({ itemId }) => itemId)).toEqual([facebook.itemId, withoutWebsite.itemId]);
            });
        });
    });

    describe('`AUTOSAVE_ADD_URL`', () => {
        let state: State;

        const addUrl = (...revisions: ReturnType<typeof getMockItemRevision>[]) =>
            sendMessage(
                contentScriptMessage({
                    type: WorkerMessageType.AUTOSAVE_ADD_URL,
                    payload: { items: revisions.map(intoSelectedItem) },
                })
            );

        beforeEach(() => {
            createAutoSaveService();
            setMockMessageSender(INSTAGRAM_LOGIN_PAGE);
            state = getMockState();
            store.getState.mockReturnValue(state);
            store.dispatchAsyncRequest.mockImplementation(async () => ({ type: 'success' }));
        });

        test('should add Instagram to the Facebook login', async () => {
            const revision = addLogin(state, [FACEBOOK_URL]);
            const response = await addUrl(revision);
            const [action, updated] = store.dispatchAsyncRequest.mock.lastCall!;

            expectMessageSuccess(response);
            expect(action).toEqual(itemEdit);
            expect(updated.metadata.name).toEqual('Facebook');
            expect(deobfuscate(updated.content.itemEmail)).toEqual('john@proton.me');
            expect(deobfuscate(updated.content.password)).toEqual('p4ssw0rd');
            expect(updated.content.autofillUrls).toEqual([
                { url: FACEBOOK_URL, mode: AutofillMode.Default },
                { url: INSTAGRAM_SAVED_URL, mode: AutofillMode.Default },
            ]);
        });

        test('should add Instagram to both Facebook logins', async () => {
            const personal = addLogin(state, [FACEBOOK_URL]);
            const work = addLogin(state, [FACEBOOK_URL]);
            const response = await addUrl(personal, work);
            const edited = store.dispatchAsyncRequest.mock.calls.map(([, updated]) => updated);

            expectMessageSuccess(response);
            expect(edited.map(({ itemId }) => itemId)).toEqual([personal.itemId, work.itemId]);
            edited.forEach((updated) =>
                expect(updated.content.autofillUrls).toEqual([
                    { url: FACEBOOK_URL, mode: AutofillMode.Default },
                    { url: INSTAGRAM_SAVED_URL, mode: AutofillMode.Default },
                ])
            );
        });

        test('should fail when one of the logins could not be updated', async () => {
            const personal = addLogin(state, [FACEBOOK_URL]);
            const work = addLogin(state, [FACEBOOK_URL]);
            store.dispatchAsyncRequest
                .mockImplementationOnce(async () => ({ type: 'success' }))
                .mockImplementationOnce(async () => ({ type: 'failure' }));

            expectMessageFailure(await addUrl(personal, work));
        });

        test('should not add Instagram twice', async () => {
            const revision = addLogin(state, [FACEBOOK_URL, INSTAGRAM_SAVED_URL]);
            await addUrl(revision);
            const [, updated] = store.dispatchAsyncRequest.mock.lastCall!;

            expect(updated.content.autofillUrls).toHaveLength(2);
        });

        test('should add Instagram as the only website of a login without one', async () => {
            const revision = addLogin(state, []);
            await addUrl(revision);
            const [, updated] = store.dispatchAsyncRequest.mock.lastCall!;

            expect(updated.content.autofillUrls).toEqual([{ url: INSTAGRAM_SAVED_URL, mode: AutofillMode.Default }]);
        });
    });
});
