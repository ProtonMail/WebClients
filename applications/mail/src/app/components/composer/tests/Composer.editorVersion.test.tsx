// @vitest-environment jsdom
// jsdom kept: the rooster editor iframe needs iframe.contentDocument, which happy-dom lacks
import { waitFor } from '@testing-library/react';
import { useFlag } from '@unleash/proxy-client-react';

import { getModelState } from '@proton/account/testing/getModelState';
import { initRoosterEditor } from '@proton/mail-composer/components/editor/rooster/helpers/initRoosterEditor';
import { MIME_TYPES } from '@proton/shared/lib/constants';
import { setSentryTags } from '@proton/shared/lib/helpers/sentry';
import type { MailSettings } from '@proton/shared/lib/interfaces/MailSettings';

import { getCompleteAddress, minimalCache } from '../../../helpers/tests/cache';
import { clearAll } from '../../../helpers/tests/helper';
import { renderComposer } from './Composer.test.helpers';

vi.mock('@proton/shared/lib/helpers/sentry', async () => ({
    ...(await vi.importActual('@proton/shared/lib/helpers/sentry')),
    setSentryTags: vi.fn(),
}));

// Spied on so that the test can wait for the editor's modules, which it loads after tagging Sentry.
vi.mock('@proton/mail-composer/components/editor/rooster/helpers/initRoosterEditor', async (importOriginal) => {
    const original = await importOriginal<{ initRoosterEditor: typeof initRoosterEditor }>();
    return { ...original, initRoosterEditor: vi.fn(original.initRoosterEditor) };
});

describe('Composer editor version', () => {
    const address = getCompleteAddress({ ID: 'AddressID', Email: 'me@home.net' });

    afterEach(() => {
        clearAll();
        vi.mocked(useFlag).mockReset();
        vi.mocked(initRoosterEditor).mockClear();
    });

    it.each([
        [false, 'roosterjs-8'],
        [true, 'roosterjs-9'],
    ])('should tag Sentry errors with the editor version when MailComposerRoosterV9 is %s', async (isOn, version) => {
        vi.mocked(useFlag).mockImplementation((name) => isOn && name === 'MailComposerRoosterV9');

        minimalCache();
        await renderComposer({
            preloadedState: {
                mailSettings: getModelState({ DraftMIMEType: MIME_TYPES.DEFAULT } as MailSettings),
                addresses: getModelState([address]),
            },
            message: { data: { MIMEType: MIME_TYPES.DEFAULT } },
        });

        await waitFor(() => expect(setSentryTags).toHaveBeenCalledWith({ editorVersion: version }));
        // Otherwise the editor's imports can outlive the test file, and fail on the closed module runner.
        await waitFor(() => expect(initRoosterEditor).toHaveBeenCalledOnce());
        await vi.mocked(initRoosterEditor).mock.results[0].value;
    });
});
