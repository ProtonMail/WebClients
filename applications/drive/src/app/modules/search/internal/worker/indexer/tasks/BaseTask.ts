import type { MainThreadBridge } from '../../../mainThread/MainThreadBridge';
import type { SearchDB } from '../../../shared/SearchDB';
import type { SearchMetrics } from '../../../shared/searchMetrics';
import type { IndexerTaskKind } from '../../../shared/types';
import type { IndexRegistry } from '../../index/IndexRegistry';
import type { TreeSubscriptionRegistry } from '../TreeSubscriptionRegistry';
import type { IndexPopulator } from '../indexPopulators/IndexPopulator';

export type { IndexerTaskKind };

/**
 * Minimal view of an IndexPopulator exposed to tasks via TaskContext.
 */
type ActiveIndexPopulator = Pick<IndexPopulator, 'indexPopulatorKind' | 'treeEventScopeId'>;

export interface TaskContext {
    readonly bridge: MainThreadBridge;
    readonly db: SearchDB;
    readonly indexRegistry: IndexRegistry;
    readonly treeSubscriptionRegistry: TreeSubscriptionRegistry;
    readonly signal: AbortSignal;
    /** Bridged metrics: every `mark*` call is forwarded to the main thread. */
    readonly searchMetrics: SearchMetrics;
    /** Set isIndexing to true (sticky — stays true until queue empties). */
    readonly markIndexing: () => void;
    /** Enqueue a task if one with the same UID isn't already queued. */
    readonly enqueueOnce: (task: BaseTask) => void;
    /** Enqueue a task after a delay. The task is deduplicated by UID. */
    readonly enqueueDelayed: (task: BaseTask, delayMs: number) => void;
    /** Request a broadcast of per-populator progress snapshots (throttled by the queue). */
    readonly notifyIndexingProgress: () => void;
    // A committed event batch can change matches without changing progress totals.
    readonly notifyIncrementalUpdate: () => void;
    /**
     * Index populators currently registered in the IndexerTaskQueue.
     */
    readonly activeIndexPopulators: readonly ActiveIndexPopulator[];
    /**
     * Resolve a full IndexPopulator by its uid, or undefined if it isn't registered this session.
     */
    readonly getIndexPopulator: (uid: string) => IndexPopulator | undefined;
}

export abstract class BaseTask {
    abstract getUid(): string;
    abstract getKind(): IndexerTaskKind;
    abstract execute(ctx: TaskContext): Promise<void>;
}
