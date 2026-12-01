type LogInfo = (message: string, ...args: unknown[]) => void;

export const MLS_LOG_CONTEXT = 'mls';

export interface MlsRelatedEventNamespace {
    on_mls_related_event: (entryJson: string) => void;
}

export const createMlsRelatedEventNamespace = (logInfo: LogInfo): MlsRelatedEventNamespace => {
    return {
        on_mls_related_event: (entryJson: string) => {
            logInfo('MLS-related event', JSON.parse(entryJson));
        },
    };
};
