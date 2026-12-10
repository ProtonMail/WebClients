import { LinkURLType } from '@proton/shared/lib/drive/constants';

export const toLinkURLType = (isFile: boolean) => {
    return isFile ? LinkURLType.FILE : LinkURLType.FOLDER;
};
