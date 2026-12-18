import debounce from 'lodash/debounce';

import {
    selectCompromisedPasswordsReportCount,
    selectDuplicatePasswords,
    selectExcludedItems,
} from '../../store/selectors/monitor';
import { selectOwnedVaults } from '../../store/selectors/shares';
import { selectPassPlan } from '../../store/selectors/user';
import type { State } from '../../store/types';
import type { B2BEvent } from '../../types/data/b2b';
import { B2BEventName } from '../../types/data/b2b';
import type { EventDispatcher } from '../../utils/event/dispatcher';
import { prop } from '../../utils/fp/lens';
import { getEpoch } from '../../utils/time/epoch';
import { isBusinessPlan } from '../organization/helpers';
import type { MonitorService } from './service';
import type { MonitorScope } from './types';

export const createMonitorReport = debounce(
    async ({
        state,
        monitor,
        dispatch,
    }: {
        state: State;
        monitor: MonitorService;
        dispatch: EventDispatcher<B2BEvent>['push'];
    }) => {
        try {
            if (!isBusinessPlan(selectPassPlan(state))) return;

            const scope: MonitorScope = {
                shareIds: selectOwnedVaults(state).map(prop('shareId')),
                includeHidden: true,
            };
            const reusedCount = selectDuplicatePasswords(scope)(state).length;
            const excludedCount = selectExcludedItems(scope)(state).length;
            const compromisedCount = selectCompromisedPasswordsReportCount(scope)(state);
            const missing2FAs = await monitor.checkMissing2FAs(scope);
            const weakPasswords = await monitor.checkWeakPasswords(scope);

            await dispatch(
                {
                    name: B2BEventName.ReportMonitor,
                    timestamp: getEpoch(),
                    ExcludedItems: excludedCount,
                    ReusedPasswords: reusedCount,
                    Inactive2FA: missing2FAs.length,
                    WeakPasswords: weakPasswords.length,
                    CompromisedPasswords: compromisedCount,
                },
                { dedupeKey: 'name' }
            );
        } catch {}
    },
    5_000
);
