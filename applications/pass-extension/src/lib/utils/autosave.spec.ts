import type { RelatedLoginMatch, RelatedLoginPreview } from '@proton/pass/types/worker/autosave';
import { AutosaveMode } from '@proton/pass/types/worker/autosave';
import type { FormEntry } from '@proton/pass/types/worker/form';
import { FormEntryStatus } from '@proton/pass/types/worker/form';

import { getAutosavePromptTelemetryDimensions, getRelatedMatchDimension } from './autosave';

const facebookLogin = (match: RelatedLoginMatch): RelatedLoginPreview => ({
    itemId: 'itemId',
    shareId: 'shareId',
    name: 'Facebook',
    userIdentifier: 'john@proton.me',
    match,
});

const onRelatedWebsite = () => facebookLogin('related_website');
const withoutWebsite = () => facebookLogin('no_website');

describe('getRelatedMatchDimension', () => {
    test('should be `related_website` when every login is on a related website', () => {
        expect(getRelatedMatchDimension([onRelatedWebsite(), onRelatedWebsite()])).toEqual('related_website');
    });

    test('should be `no_website` when every login has no website', () => {
        expect(getRelatedMatchDimension([withoutWebsite()])).toEqual('no_website');
    });

    test('should be `both` when the logins mix both cases', () => {
        expect(getRelatedMatchDimension([withoutWebsite(), onRelatedWebsite()])).toEqual('both');
    });
});

describe('getAutosavePromptTelemetryDimensions', () => {
    const now = Date.now();

    const loginEntry = (overrides: Partial<FormEntry> = {}): FormEntry => ({
        formId: 'formId',
        data: { userIdentifier: 'john@proton.me', password: 'p4ssw0rd' },
        submit: true,
        type: 'login',
        domain: 'proton.me',
        protocol: 'https:',
        port: null,
        url: 'https://proton.me/login',
        status: FormEntryStatus.COMMITTED,
        submittedAt: now,
        updatedAt: now,
        frameId: 0,
        ...overrides,
    });

    const notShownYet = () => loginEntry();
    const alreadyShown = () => loginEntry({ displayed: true });
    const passwordGenerated = () => loginEntry({ status: FormEntryStatus.STAGING, submit: false, submittedAt: null });

    test('should describe a "Save login" prompt shown after the login', () => {
        expect(getAutosavePromptTelemetryDimensions(notShownYet(), AutosaveMode.NEW)).toEqual({
            mode: 'new',
            trigger: 'submit',
            firstDisplay: '1',
        });
    });

    test('should describe an "Update login" prompt', () => {
        expect(getAutosavePromptTelemetryDimensions(notShownYet(), AutosaveMode.UPDATE).mode).toEqual('update');
    });

    test('should flag a prompt that was already shown', () => {
        expect(getAutosavePromptTelemetryDimensions(alreadyShown(), AutosaveMode.NEW).firstDisplay).toEqual('0');
    });

    test('should flag a prompt shown when Pass generates a password, before submit', () => {
        expect(getAutosavePromptTelemetryDimensions(passwordGenerated(), AutosaveMode.NEW)).toEqual({
            mode: 'new',
            trigger: 'password_generation',
            firstDisplay: '1',
        });
    });
});
