import downloadFile from '@proton/shared/lib/helpers/downloadFile';

import type { Language } from './languages';
import { getEnglishLanguageName, isCustomLanguage } from './languages';

/** Saves a file through file-saver, which revokes the link only once the browser has started the download. */
export const download = (content: Blob, fileName: string) => downloadFile(content, fileName);

const getFileNameSuffix = (target: Language) => {
    if (!isCustomLanguage(target)) {
        return target;
    }
    const slug = getEnglishLanguageName(target)
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '-')
        .replace(/^-|-$/g, '');
    return slug || 'translated';
};

/** `menu.jpg` becomes `menu.fr.jpg`. */
export const getTranslatedFileName = (name: string, target: Language, extension?: string) => {
    const dot = name.lastIndexOf('.');
    const base = dot > 0 ? name.slice(0, dot) : name;
    return `${base}.${getFileNameSuffix(target)}${extension ?? (dot > 0 ? name.slice(dot) : '.txt')}`;
};
