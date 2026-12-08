import { act, renderHook } from '@testing-library/react';

import SecurityCenterDrawerAppButton from '@proton/components/components/drawer/drawerAppButtons/SecurityCenterDrawerAppButton';
import useDisplayFeatureTourDrawerButton from '@proton/components/components/featureTour/useDisplayFeatureTourDrawerButton';
import useAllowedProducts from '@proton/components/containers/organization/accessControl/useAllowedProducts';
import useDrawer from '@proton/components/hooks/drawer/useDrawer';
import { FeatureCode } from '@proton/features/interface';
import useFeature from '@proton/features/useFeature';
import { DRAWER_NATIVE_APPS } from '@proton/shared/lib/drawer/interfaces';
import type { OrganizationSettingsAllowedProduct } from '@proton/shared/lib/interfaces/Organization';
import { mockTracker } from '@proton/telemetry-tracker/testing';

import LumoSidebarButton from '../../components/drawer/LumoSidebarButton';
import { getStoreWrapper } from '../../helpers/tests/render';
import { useHasLumoFloatingPanel } from '../../lumo/floating/LumoFloatingPanelProvider';
import { layoutActions } from '../../store/layout/layoutSlice';
import { selectAliasSpotlightDue, selectAliasesOpenedFromSpotlight } from '../../store/layout/layoutSliceSelectors';
import useMailDrawer from './useMailDrawer';

vi.mock('../../lumo/floating/LumoFloatingPanelProvider', async () => ({
    ...(await vi.importActual('../../lumo/floating/LumoFloatingPanelProvider')),
    useHasLumoFloatingPanel: vi.fn(),
}));
vi.mock('@proton/components/components/featureTour/useDisplayFeatureTourDrawerButton', () => ({
    __esModule: true,
    default: vi.fn(),
}));
vi.mock('@proton/components/containers/organization/accessControl/useAllowedProducts', () => ({
    __esModule: true,
    default: vi.fn(),
}));
vi.mock('@proton/components/hooks/drawer/useDrawer', () => ({ __esModule: true, default: vi.fn() }));
vi.mock('@proton/features/useFeature', () => ({ __esModule: true, default: vi.fn() }));

const updateFeature = vi.fn();

const setAppInView = (appInView: string | undefined) => {
    vi.mocked(useDrawer).mockReturnValue({
        appInView,
        showDrawerSidebar: true,
    } as unknown as ReturnType<typeof useDrawer>);
};

beforeEach(() => {
    setAppInView(undefined);
    vi.mocked(useAllowedProducts).mockReturnValue([new Set<OrganizationSettingsAllowedProduct>(), false]);
    vi.mocked(useDisplayFeatureTourDrawerButton).mockReturnValue(false);
    updateFeature.mockReset().mockResolvedValue(undefined);
    vi.mocked(useFeature).mockReturnValue({ update: updateFeature } as unknown as ReturnType<typeof useFeature>);
});

const renderMailDrawer = () => {
    const { Wrapper, store } = getStoreWrapper({});
    const view = renderHook(() => useMailDrawer(), { wrapper: Wrapper });
    const getSecurityCenterButton = () => {
        const button = view.result.current.drawerSidebarButtons.find(
            (element) => element.type === SecurityCenterDrawerAppButton
        );
        if (!button) {
            throw new Error('Security center button not found');
        }
        return button;
    };
    return { ...view, store, getSecurityCenterButton };
};

describe('useMailDrawer', () => {
    it('puts Lumo first in the Drawer sidebar once the Lumo panel state is published', () => {
        vi.mocked(useHasLumoFloatingPanel).mockReturnValue(true);

        const { result } = renderMailDrawer();

        expect(result.current.drawerSidebarButtons[0].type).toBe(LumoSidebarButton);
    });

    it('leaves Lumo out of the Drawer sidebar while there is no Lumo panel state, as when Lumo is off', () => {
        vi.mocked(useHasLumoFloatingPanel).mockReturnValue(false);

        const { result } = renderMailDrawer();

        expect(result.current.drawerSidebarButtons.map((button) => button.type)).not.toContain(LumoSidebarButton);
    });

    it('passes showAliasSpotlight false by default', () => {
        const { getSecurityCenterButton } = renderMailDrawer();

        expect(getSecurityCenterButton().props.showAliasSpotlight).toBe(false);
    });

    it('passes true once the layout flag is set', () => {
        const { store, getSecurityCenterButton } = renderMailDrawer();

        act(() => {
            store.dispatch(layoutActions.setAliasSpotlightDue(true));
        });

        expect(getSecurityCenterButton().props.showAliasSpotlight).toBe(true);
    });

    it('onAliasSpotlightDisplayed records that the alias spotlight has shown, so it never shows again', () => {
        const { getSecurityCenterButton } = renderMailDrawer();

        act(() => {
            getSecurityCenterButton().props.onAliasSpotlightDisplayed();
        });

        expect(useFeature).toHaveBeenCalledWith(FeatureCode.BYOEInboxCleanupAliasSpotlight, false);
        expect(updateFeature).toHaveBeenCalledTimes(1);
        expect(updateFeature).toHaveBeenCalledWith(false);
    });

    it('onAliasSpotlightClose clears the flag', () => {
        const { store, getSecurityCenterButton } = renderMailDrawer();
        act(() => {
            store.dispatch(layoutActions.setAliasSpotlightDue(true));
        });

        act(() => {
            getSecurityCenterButton().props.onAliasSpotlightClose();
        });

        expect(selectAliasSpotlightDue(store.getState())).toBe(false);
    });

    describe('usage telemetry for the alias spotlight', () => {
        let tracked: ReturnType<typeof mockTracker>;

        const events = () => {
            return tracked.reports.map(({ event }) => event);
        };

        beforeEach(() => {
            tracked = mockTracker();
        });

        afterEach(() => {
            tracked.restore();
        });

        it('records it being shown', () => {
            const { getSecurityCenterButton } = renderMailDrawer();

            act(() => {
                getSecurityCenterButton().props.onAliasSpotlightDisplayed();
            });

            expect(events()).toEqual(['alias_spotlight_shown']);
        });

        it('records Security center opened from it, and remembers it so a new alias counts', () => {
            const { store, getSecurityCenterButton } = renderMailDrawer();
            expect(selectAliasesOpenedFromSpotlight(store.getState())).toBe(false);

            act(() => {
                getSecurityCenterButton().props.onSecurityCenterOpenedFromAliasSpotlight();
            });

            expect(events()).toEqual(['alias_spotlight_clicked']);
            expect(selectAliasesOpenedFromSpotlight(store.getState())).toBe(true);
        });

        it('keeps remembering it while Security center opens, and forgets it once Security center closes', () => {
            const { store, getSecurityCenterButton, rerender } = renderMailDrawer();

            act(() => {
                getSecurityCenterButton().props.onSecurityCenterOpenedFromAliasSpotlight();
            });
            setAppInView(DRAWER_NATIVE_APPS.SECURITY_CENTER);
            rerender();

            expect(selectAliasesOpenedFromSpotlight(store.getState())).toBe(true);

            setAppInView(undefined);
            rerender();

            expect(selectAliasesOpenedFromSpotlight(store.getState())).toBe(false);
        });

        it('forgets it when the drawer switches from Security center to another app', () => {
            setAppInView(DRAWER_NATIVE_APPS.SECURITY_CENTER);
            const { store, getSecurityCenterButton, rerender } = renderMailDrawer();

            act(() => {
                getSecurityCenterButton().props.onSecurityCenterOpenedFromAliasSpotlight();
            });
            setAppInView(DRAWER_NATIVE_APPS.CONTACTS);
            rerender();

            expect(selectAliasesOpenedFromSpotlight(store.getState())).toBe(false);
        });
    });
});
