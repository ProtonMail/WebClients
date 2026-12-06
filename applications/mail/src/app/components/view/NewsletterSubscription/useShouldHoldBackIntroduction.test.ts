import { act } from '@testing-library/react';

import { useAddresses } from '@proton/account/addresses/hooks';
import { ApiImportProvider, ApiImporterState, ApiReportState } from '@proton/activation/src/api/api.interface';
import { ImportType } from '@proton/activation/src/interface';
import type { ReportsState } from '@proton/activation/src/logic/reports/reports.interface';
import {
    selectReportEntriesByDate,
    selectReportsLoading,
} from '@proton/activation/src/logic/reports/reports.selectors';
import { useEasySwitchSelector } from '@proton/activation/src/logic/store';
import { FeatureCode } from '@proton/features/interface';
import { getFeatureFlagsState } from '@proton/features/testing/features';
import useFeature from '@proton/features/useFeature';
import { ADDRESS_FLAGS } from '@proton/shared/lib/constants';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import { useFlag } from '@proton/unleash/useFlag';

import { addApiResolver } from '../../../helpers/tests/api';
import { renderHook } from '../../../helpers/tests/render';
import { useShouldHoldBackIntroduction } from './useShouldHoldBackIntroduction';

vi.mock('@proton/unleash/useFlag');
// The real hook, watched for the arguments it's given
vi.mock('@proton/features/useFeature', async () => {
    const actual = await vi.importActual<{ default: typeof useFeature }>('@proton/features/useFeature');
    return { __esModule: true, default: vi.fn(actual.default) };
});
vi.mock('@proton/activation/src/logic/store', () => ({ useEasySwitchSelector: vi.fn() }));
vi.mock('@proton/account/addresses/hooks', () => ({ useAddresses: vi.fn() }));

const FEATURES_URL = 'core/v4/features';
const CONNECTION_TIME_BYOE = 1_700_000_000;
const byoeAddress = { ID: 'byoe', Email: 'test@gmail.com', Flags: ADDRESS_FLAGS.BYOE } as Address;

type ReportEntry = ReturnType<typeof selectReportEntriesByDate>[number];

const buildImport = (state: ApiImporterState): ReportEntry => {
    const endDate = CONNECTION_TIME_BYOE + 600;
    return {
        report: {
            ID: 'report',
            state: ApiReportState.SENT,
            account: byoeAddress.Email,
            startDate: endDate - 1200,
            endDate,
            size: 0,
            provider: ApiImportProvider.GOOGLE,
        },
        summary: {
            localID: `report-${ImportType.MAIL}`,
            reportID: 'report',
            product: ImportType.MAIL,
            state,
            size: 0,
            rollbackState: undefined,
        },
    };
};

interface SetupOptions {
    enabled: boolean;
    // The cleanup code's value in the store, or `undefined` when Mail hasn't read it yet
    cleanupDue?: boolean;
    // The value came from an earlier load (persisted), so this load hasn't confirmed it yet
    fromEarlierLoad?: boolean;
    reportsLoading?: ReportsState['loading'];
    imports?: ReportEntry[];
    addresses?: Address[];
    isLoadingAddresses?: boolean;
}

const getCleanupState = ({ cleanupDue, fromEarlierLoad }: SetupOptions) => {
    if (cleanupDue === undefined) {
        return {};
    }
    const state = getFeatureFlagsState([[FeatureCode.BYOEInboxCleanupModal, cleanupDue]]);
    state[FeatureCode.BYOEInboxCleanupModal].value.UpdateTime = CONNECTION_TIME_BYOE;
    if (fromEarlierLoad) {
        // Mail drops this marker when it persists the store between loads
        delete (state[FeatureCode.BYOEInboxCleanupModal].meta as { fetchedEphemeral?: boolean }).fetchedEphemeral;
    }
    return state;
};

const setup = async (options: SetupOptions) => {
    const {
        enabled,
        reportsLoading = 'success',
        imports = [],
        addresses = [byoeAddress],
        isLoadingAddresses = false,
    } = options;
    vi.mocked(useFlag).mockImplementation((name) => {
        return name === 'InboxBringYourOwnEmailCleanup' && enabled;
    });
    vi.mocked(useEasySwitchSelector).mockImplementation((selector: unknown) => {
        if (selector === selectReportsLoading) {
            return reportsLoading;
        }
        if (selector === selectReportEntriesByDate) {
            return imports;
        }
        return undefined;
    });
    vi.mocked(useAddresses).mockReturnValue([addresses, isLoadingAddresses] as any);
    // Holds the refetch so the test sees the value before it lands
    let resolver: ReturnType<typeof addApiResolver> | undefined;
    const { result } = await renderHook({
        useCallback: () => useShouldHoldBackIntroduction(),
        preloadedState: { features: getCleanupState(options) } as any,
        init: () => {
            resolver = addApiResolver(FEATURES_URL, 'get');
        },
    });
    const resolveRefetch = async (cleanupDue: boolean) => {
        await act(async () => {
            resolver?.resolve({ Features: [{ Code: FeatureCode.BYOEInboxCleanupModal, Value: cleanupDue }] });
        });
    };
    return { result, resolveRefetch };
};

describe('useShouldHoldBackIntroduction', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("fetches the cleanup's setting only when the cleanup is on", async () => {
        const getLastCleanupCall = () => {
            return vi
                .mocked(useFeature)
                .mock.calls.filter(([code]) => code === FeatureCode.BYOEInboxCleanupModal)
                .at(-1);
        };

        await setup({ enabled: false, cleanupDue: false });
        expect(getLastCleanupCall()).toEqual([FeatureCode.BYOEInboxCleanupModal, false]);

        await setup({ enabled: true, cleanupDue: false });
        expect(getLastCleanupCall()).toEqual([FeatureCode.BYOEInboxCleanupModal, true]);
    });

    it('holds back while a finished import into the BYOE address can still open the cleanup', async () => {
        const { result } = await setup({
            enabled: true,
            cleanupDue: true,
            imports: [buildImport(ApiImporterState.DONE)],
        });
        expect(result.current).toBe(true);
    });

    it('holds back while the import reports are still loading', async () => {
        const { result } = await setup({ enabled: true, cleanupDue: true, reportsLoading: 'pending' });
        expect(result.current).toBe(true);
    });

    it("holds back while the reports haven't been asked for yet", async () => {
        const { result } = await setup({ enabled: true, cleanupDue: true, reportsLoading: 'idle' });
        expect(result.current).toBe(true);
    });

    it('holds back while the addresses are still loading', async () => {
        const { result } = await setup({
            enabled: true,
            cleanupDue: true,
            imports: [buildImport(ApiImporterState.DONE)],
            addresses: [],
            isLoadingAddresses: true,
        });
        expect(result.current).toBe(true);
    });

    it('lets the introduction show when the setting says due but no finished import matches', async () => {
        const { result } = await setup({ enabled: true, cleanupDue: true, imports: [] });
        expect(result.current).toBe(false);
    });

    it('lets the introduction show when the BYOE address the import was for is gone', async () => {
        const { result } = await setup({
            enabled: true,
            cleanupDue: true,
            imports: [buildImport(ApiImporterState.DONE)],
            addresses: [],
        });
        expect(result.current).toBe(false);
    });

    it('lets the introduction show when the import failed', async () => {
        const { result } = await setup({
            enabled: true,
            cleanupDue: true,
            imports: [buildImport(ApiImporterState.FAILED)],
        });
        expect(result.current).toBe(false);
    });

    it("lets the introduction show when the reports couldn't load", async () => {
        const { result } = await setup({ enabled: true, cleanupDue: true, reportsLoading: 'failed' });
        expect(result.current).toBe(false);
    });

    it('holds back while the setting is still loading', async () => {
        const { result, resolveRefetch } = await setup({ enabled: true });
        expect(result.current).toBe(true);
        await resolveRefetch(false);
    });

    it('lets the introduction show once the setting is false', async () => {
        const { result } = await setup({ enabled: true, cleanupDue: false });
        expect(result.current).toBe(false);
    });

    it('lets the introduction show when the cleanup is off, even with the setting true and an import ready', async () => {
        const { result } = await setup({
            enabled: false,
            cleanupDue: true,
            imports: [buildImport(ApiImporterState.DONE)],
        });
        expect(result.current).toBe(false);
    });

    it('treats a "not due" value from an earlier load as unknown, holding back until this load has refetched it', async () => {
        const { result, resolveRefetch } = await setup({ enabled: true, cleanupDue: false, fromEarlierLoad: true });
        expect(result.current).toBe(true);

        await resolveRefetch(false);
        expect(result.current).toBe(false);
    });
});
