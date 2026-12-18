import type { CategoryLabelID } from '@proton/shared/lib/constants';
import { MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';
import type { Label } from '@proton/shared/lib/interfaces/Label';
import type { SearchParameters } from '@proton/shared/lib/mail/search';

import type { MailState } from '../../store';
import { selectSearchCategoryIDs, selectSearchedCategoryIDs } from '../elementsSelectors';

const category = (ID: CategoryLabelID, Display: boolean) => {
    return { ID, Display } as unknown as Label;
};

const toMailState = ({
    labelID = MAILBOX_LABEL_IDS.INBOX,
    categoryIDs = [],
    search = {},
}: {
    labelID?: string;
    categoryIDs?: CategoryLabelID[];
    search?: SearchParameters;
}) => {
    return {
        elements: { params: { labelID, categoryIDs, search } },
        categories: {
            value: [
                category(MAILBOX_LABEL_IDS.CATEGORY_DEFAULT, true),
                category(MAILBOX_LABEL_IDS.CATEGORY_SOCIAL, true),
                category(MAILBOX_LABEL_IDS.CATEGORY_UPDATES, false),
            ],
        },
    } as unknown as MailState;
};

describe('search category selectors', () => {
    it('searches Primary in the disabled categories and the legacy forum category too, like its tab', () => {
        const state = toMailState({
            labelID: MAILBOX_LABEL_IDS.ARCHIVE,
            search: { category: MAILBOX_LABEL_IDS.CATEGORY_DEFAULT },
        });

        expect(selectSearchedCategoryIDs(state)).toEqual([
            MAILBOX_LABEL_IDS.CATEGORY_DEFAULT,
            MAILBOX_LABEL_IDS.CATEGORY_UPDATES,
            '23',
        ]);
    });

    it('searches another category alone', () => {
        const state = toMailState({ search: { category: MAILBOX_LABEL_IDS.CATEGORY_SOCIAL } });

        expect(selectSearchedCategoryIDs(state)).toEqual([MAILBOX_LABEL_IDS.CATEGORY_SOCIAL]);
    });

    it('replaces the inbox tab categories with those of the category searched for', () => {
        const state = toMailState({
            categoryIDs: [MAILBOX_LABEL_IDS.CATEGORY_SOCIAL],
            search: { category: MAILBOX_LABEL_IDS.CATEGORY_DEFAULT },
        });

        expect(selectSearchCategoryIDs(state)).toEqual(selectSearchedCategoryIDs(state));
    });

    it('searches in the inbox tab categories without a category searched for', () => {
        const state = toMailState({ categoryIDs: [MAILBOX_LABEL_IDS.CATEGORY_SOCIAL], search: { keyword: 'x' } });

        expect(selectSearchedCategoryIDs(state)).toEqual([]);
        expect(selectSearchCategoryIDs(state)).toEqual([MAILBOX_LABEL_IDS.CATEGORY_SOCIAL]);
    });
});
