type GroupKeyListener = (key: string, epoch: bigint) => void;

const listeners = new Set<GroupKeyListener>();
let lastGroupKey: { key: string; epoch: bigint } | undefined;

export const subscribeToGroupKey = (listener: GroupKeyListener) => {
    listeners.add(listener);
    if (lastGroupKey) {
        listener(lastGroupKey.key, lastGroupKey.epoch);
    }
    return () => {
        listeners.delete(listener);
    };
};

export const publishGroupKey = (key: string, epoch: bigint) => {
    lastGroupKey = { key, epoch };
    listeners.forEach((listener) => listener(key, epoch));
};

export const forgetGroupKey = () => {
    lastGroupKey = undefined;
};
