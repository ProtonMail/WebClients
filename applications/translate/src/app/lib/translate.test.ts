import type { Api } from '@proton/shared/lib/interfaces/Api';

import { UntranslatedError } from './errors';
import { AUTO_DETECT } from './languages';
import { complete } from './lumo';
import { translate } from './translate';
import { DEFAULT_STYLE } from './translationStyle';

vi.mock('./lumo', () => ({ complete: vi.fn() }));

const api = vi.fn() as unknown as Api;
const request = { text: 'Bonjour', source: 'fr', target: 'en', style: DEFAULT_STYLE } as const;

describe('translate', () => {
    it('fails when a text comes back without a translation', async () => {
        vi.mocked(complete).mockResolvedValueOnce(' \n');
        await expect(translate(api, request)).rejects.toBeInstanceOf(UntranslatedError);

        vi.mocked(complete).mockResolvedValueOnce('<<lang:fr>>\n');
        await expect(translate(api, { ...request, source: AUTO_DETECT })).rejects.toBeInstanceOf(UntranslatedError);
    });

    it('accepts an empty translation for an image, which may have no text', async () => {
        vi.mocked(complete).mockResolvedValueOnce('');
        await expect(translate(api, { ...request, text: '', image: 'aGk=' })).resolves.toMatchObject({
            translation: '',
        });
    });
});
