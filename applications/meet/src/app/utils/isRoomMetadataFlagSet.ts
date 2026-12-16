export const isRoomMetadataFlagSet = (metadata: string | undefined, key: string): boolean => {
    if (!metadata) {
        return false;
    }
    try {
        const parsed: unknown = JSON.parse(metadata);
        if (typeof parsed !== 'object' || parsed === null) {
            return false;
        }
        return (parsed as Record<string, unknown>)[key] === true;
    } catch {
        return false;
    }
};
