import { truncateMore } from '@proton/shared/lib/helpers/string';

/** Longest name shown in full, ellipsis included: typically keeps a message within two lines at desktop width. */
const FILE_NAME_MAX_LENGTH = 26;

/** The name as Save to Drive's messages show it, cut in the middle so its start and extension both stay visible. */
export const getShownFileName = (fileName = '') => {
    return truncateMore({ string: fileName.trim(), charsToDisplay: FILE_NAME_MAX_LENGTH });
};
