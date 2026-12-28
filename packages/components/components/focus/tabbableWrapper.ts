import { tabbable as tabbableTabbable } from 'tabbable';

export { isFocusable } from '@proton/atoms/helpers/isFocusable';
export type { FocusableElement } from 'tabbable';

export const tabbable = (...args: Parameters<typeof tabbableTabbable>) => {
    try {
        return tabbableTabbable(...args);
    } catch {
        return [];
    }
};
