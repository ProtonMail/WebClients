import { splitExtension } from '@proton/shared/lib/helpers/file';

// Longer than any real extension: what follows the last dot of a sentence-like name is not one.
// Kept visible and unshrinkable, it would overflow the row instead of being shortened.
const MAX_EXTENSION_LENGTH = 10;

/** The extension and its dot, kept visible when a long name is shortened in the middle, like the Drive explorer. */
export const getExtensionLength = (name: string) => {
    const [base, extension] = splitExtension(name);
    // Code points, as MiddleEllipsis slices them: an emoji is one character, not two.
    const length = [...extension].length;
    if (!base || !length || length > MAX_EXTENSION_LENGTH) {
        return 0;
    }
    return length + 1;
};
