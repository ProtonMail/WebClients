import { tabbable as tabbableTabbable } from 'tabbable';

export const tabbable = (...args: Parameters<typeof tabbableTabbable>) => {
    try {
        return tabbableTabbable(...args);
    } catch {
        return [];
    }
};
