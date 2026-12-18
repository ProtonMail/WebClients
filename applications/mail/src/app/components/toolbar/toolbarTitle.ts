import { c } from 'ttag';

/** With the search dialog, the toolbar names a search by what it is rather than the folder it ran in. */
export const getToolbarTitle = (labelName: string, showsSearchResults: boolean): string => {
    return showsSearchResults ? c('Title').t`Search results` : labelName;
};
