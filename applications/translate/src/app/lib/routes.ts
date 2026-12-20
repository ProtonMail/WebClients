import { c } from 'ttag';

import type { TranslateMode } from '../components/Header';

export const MODE_PATHS: Record<TranslateMode, string> = {
    text: '/',
    image: '/images',
    document: '/documents',
};

export const getModeFromPath = (pathname: string): TranslateMode | undefined => {
    const path = pathname.toLowerCase().replace(/\/+$/, '') || '/';
    return (Object.keys(MODE_PATHS) as TranslateMode[]).find((mode) => MODE_PATHS[mode] === path);
};

/** The text mode, where the app starts, has the name alone. */
export const getModeTitle = (mode: TranslateMode): string | undefined => {
    if (mode === 'image') {
        return c('Title').t`Images`;
    }
    if (mode === 'document') {
        return c('Title').t`Documents`;
    }
    return undefined;
};
