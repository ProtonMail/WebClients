/**
 * The whole percentage of a file uploaded to Drive, held at 99 until Drive confirms: the bytes sent are encrypted,
 * so they reach the file's size early. Undefined for an empty file, which has no percentage.
 */
export const getUploadPercentage = (uploadedBytes: number, fileSize: number) => {
    if (fileSize <= 0) {
        return undefined;
    }
    return Math.min(99, Math.floor((uploadedBytes / fileSize) * 100));
};
