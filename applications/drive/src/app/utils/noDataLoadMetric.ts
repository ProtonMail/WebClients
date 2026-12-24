import noop from '@proton/utils/noop';

// Used instead of driveMetrics.drivePerformance.startDataLoad by background
// loads, which record no performance metric.
export const noDataLoadMetric = { onItemsLoadedToState: noop, onFinished: noop };
