import type { Store } from 'redux';

import type { State } from '../../store/types';
import { PassFeature } from '../../types/api/features';
import type { PassPlanResponse } from '../../types/api/pass';
import { PlanType } from '../../types/api/pass';
import type { ItemRevision } from '../../types/data/items';
import { ItemFlag } from '../../types/data/items';
import { ShareFlags } from '../../types/data/shares';
import { createTestLogin } from '../../utils/tests/fixtures/items';
import { createTestVault } from '../../utils/tests/fixtures/shares';
import { createTestState } from '../../utils/tests/state';
import { exposeApi } from '../api/api';
import { sendB2BEventsBundle } from '../b2b/b2b.requests';
import { getItemKey } from '../items/item.utils';
import { createRustWorkerProxy } from '../rust/worker/proxy';
import { createMonitorReport } from './monitor.report';
import { createMonitorService } from './service';

const api = vi.fn();
exposeApi(api as any);

const WEAK_PASSWORD = 'qwerty';

const visible = createTestVault({ name: 'Visible' });
const hidden = createTestVault({ name: 'Hidden', flags: ShareFlags.HIDDEN });
const notOwned = createTestVault({ name: 'Shared with me', owner: false });

const visibleWeak = createTestLogin({ shareId: visible.shareId, name: 'Visible weak', password: WEAK_PASSWORD });
const hiddenWeak = createTestLogin({ shareId: hidden.shareId, name: 'Hidden weak', password: WEAK_PASSWORD });
const hiddenMissing2FA = createTestLogin({ shareId: hidden.shareId, name: 'Hidden 2FA', urls: ['https://github.com'] });
const hiddenExcluded: ItemRevision = {
    ...createTestLogin({ shareId: hidden.shareId, name: 'Hidden excluded' }),
    flags: ItemFlag.SkipHealthCheck,
};
const notOwnedWeak = createTestLogin({ shareId: notOwned.shareId, name: 'Not owned weak', password: WEAK_PASSWORD });

const createReportState = (): State => {
    const state = createTestState({
        shares: [visible, hidden, notOwned],
        items: [visibleWeak, hiddenWeak, hiddenMissing2FA, hiddenExcluded, notOwnedWeak],
        features: { [PassFeature.PassCompromisedPasswords]: true },
        user: { plan: { Type: PlanType.BUSINESS } as PassPlanResponse },
    });

    return {
        ...state,
        compromisedPasswords: {
            ...state.compromisedPasswords,
            lastSyncedChange: 1,
            items: { [getItemKey(hiddenWeak)]: { compromised: true, etag: '', revision: hiddenWeak.revision } },
        },
    };
};

describe('B2B monitor report', () => {
    beforeEach(() => api.mockReset().mockResolvedValue({ Code: 1000 }));

    test('sends the counts of every owned vault, hidden ones included', async () => {
        const state = createReportState();
        const store = { getState: () => state } as Store<State>;
        const monitor = createMonitorService(createRustWorkerProxy({} as any), store);

        void createMonitorReport({
            state,
            monitor,
            dispatch: async (event) => {
                await sendB2BEventsBundle({ sendTime: 0, retryCount: 0, events: [event] });
                return true;
            },
        });
        await createMonitorReport.flush();

        expect(api).toHaveBeenCalledWith({
            url: 'pass/v1/organization/report/client_data',
            method: 'POST',
            data: {
                WeakPasswords: 2,
                ReusedPasswords: 1,
                Inactive2FA: 1,
                ExcludedItems: 1,
                CompromisedPasswords: 1,
            },
        });
    });
});
