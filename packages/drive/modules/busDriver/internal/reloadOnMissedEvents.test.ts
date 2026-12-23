import { handleSdkError } from '../../../legacy/errorHandling';
import { getBusDriver, resetBusDriverForTest } from './BusDriver';
import type { BusDriverClient } from './BusDriverTypes';
import { BusDriverEventName } from './BusDriverTypes';
import { reloadOnMissedEvents } from './reloadOnMissedEvents';

vi.mock('../../../legacy/errorHandling');

vi.mock('@proton/shared/lib/helpers/promise', async () => ({
    ...(await vi.importActual('@proton/shared/lib/helpers/promise')),
    wait: vi.fn(() => Promise.resolve()),
}));

const emitRefreshTree = (treeEventScopeId: string) =>
    getBusDriver().emit({ type: BusDriverEventName.REFRESH_TREE, treeEventScopeId }, {} as BusDriverClient);

describe('reloadOnMissedEvents', () => {
    let unsubscribe: () => void;
    // Reloads stay in progress, unless a test ends them.
    const reload = vi.fn((_treeEventScopeId: string, _signal: AbortSignal) => new Promise<void>(() => {}));
    const isShownScope = (treeEventScopeId: string) => treeEventScopeId !== 'other-scope';
    const signalOfCall = (call: number) => reload.mock.calls[call][1];

    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        unsubscribe();
        resetBusDriverForTest();
    });

    it('reloads only the shown scopes', async () => {
        unsubscribe = reloadOnMissedEvents(getBusDriver(), { isShownScope, reload });

        await emitRefreshTree('other-scope');
        expect(reload).not.toHaveBeenCalled();

        await emitRefreshTree('scope-a');
        expect(reload).toHaveBeenCalledWith('scope-a', expect.any(AbortSignal));
    });

    it('aborts the previous reload of the same scope only', async () => {
        unsubscribe = reloadOnMissedEvents(getBusDriver(), { isShownScope, reload });

        await emitRefreshTree('scope-a');
        await emitRefreshTree('scope-b');
        expect(signalOfCall(0).aborted).toBe(false);

        await emitRefreshTree('scope-a');
        expect(signalOfCall(0).aborted).toBe(true);
        expect(signalOfCall(1).aborted).toBe(false);
        expect(signalOfCall(2).aborted).toBe(false);
    });

    it('aborts the previous reload of any scope when asked', async () => {
        unsubscribe = reloadOnMissedEvents(getBusDriver(), { isShownScope, reload, abortPrevious: 'anyScope' });

        await emitRefreshTree('scope-a');
        await emitRefreshTree('scope-b');

        expect(signalOfCall(0).aborted).toBe(true);
        expect(signalOfCall(1).aborted).toBe(false);
    });

    it('does not abort the previous reload when the scope is not shown', async () => {
        unsubscribe = reloadOnMissedEvents(getBusDriver(), { isShownScope, reload, abortPrevious: 'anyScope' });

        await emitRefreshTree('scope-a');
        await emitRefreshTree('other-scope');

        expect(signalOfCall(0).aborted).toBe(false);
    });

    it('aborts every reload in progress and stops reloading on unsubscribe', async () => {
        unsubscribe = reloadOnMissedEvents(getBusDriver(), { isShownScope, reload });
        await emitRefreshTree('scope-a');
        await emitRefreshTree('scope-b');

        unsubscribe();
        await emitRefreshTree('scope-a');

        expect(reload).toHaveBeenCalledTimes(2);
        expect(signalOfCall(0).aborted).toBe(true);
        expect(signalOfCall(1).aborted).toBe(true);
    });

    it('reports a failed reload once, without a notification', async () => {
        const error = new Error('Offline');
        reload.mockRejectedValueOnce(error);
        unsubscribe = reloadOnMissedEvents(getBusDriver(), { isShownScope, reload });

        await emitRefreshTree('scope-a');
        await vi.waitFor(() => expect(handleSdkError).toHaveBeenCalledTimes(1));

        expect(handleSdkError).toHaveBeenCalledWith(error, { showNotification: false });
    });

    it('forgets a reload once it ended, so unsubscribing does not abort it', async () => {
        reload.mockResolvedValueOnce();
        unsubscribe = reloadOnMissedEvents(getBusDriver(), { isShownScope, reload });
        await emitRefreshTree('scope-a');
        await Promise.resolve();

        unsubscribe();

        expect(signalOfCall(0).aborted).toBe(false);
    });

    it('keeps the current reload when an older one of the same scope ends', async () => {
        const { promise: firstEnds, resolve: endFirst } = Promise.withResolvers<void>();
        reload.mockReturnValueOnce(firstEnds);
        unsubscribe = reloadOnMissedEvents(getBusDriver(), { isShownScope, reload });
        await emitRefreshTree('scope-a');
        await emitRefreshTree('scope-a');

        endFirst();
        await firstEnds;
        await Promise.resolve();
        unsubscribe();

        expect(signalOfCall(1).aborted).toBe(true);
    });

    it('does not wait for the reload to deliver the event', async () => {
        unsubscribe = reloadOnMissedEvents(getBusDriver(), { isShownScope, reload });

        // The reload never ends: the event would never be delivered if it waited for it.
        await emitRefreshTree('scope-a');

        expect(reload).toHaveBeenCalledTimes(1);
    });
});
