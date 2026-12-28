import { isFocusable as tabbableIsFocusable } from 'tabbable';

export const isFocusable = (...args: Parameters<typeof tabbableIsFocusable>) => {
    try {
        return tabbableIsFocusable(...args);
    } catch {
        return false;
    }
};
