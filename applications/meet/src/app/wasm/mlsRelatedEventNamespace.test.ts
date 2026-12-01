import { createMlsRelatedEventNamespace } from './mlsRelatedEventNamespace';

describe('createMlsRelatedEventNamespace', () => {
    it('logs each MLS-related entry as a structured object at info level', () => {
        const logInfo = vi.fn();
        const namespace = createMlsRelatedEventNamespace(logInfo);

        namespace.on_mls_related_event(
            JSON.stringify({ at_ms: 1, epoch: 4, length: 3, kind: 'CommitMerged', msg_ref: 'abc' })
        );

        expect(logInfo).toHaveBeenCalledWith('MLS-related event', {
            at_ms: 1,
            epoch: 4,
            length: 3,
            kind: 'CommitMerged',
            msg_ref: 'abc',
        });
    });
});
