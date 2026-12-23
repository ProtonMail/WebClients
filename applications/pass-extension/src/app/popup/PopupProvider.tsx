import type { PropsWithChildren } from 'react';
import { type FC, createContext, useCallback, useEffect, useMemo, useState } from 'react';
import { useSelector, useStore } from 'react-redux';

import { useAppState } from '@proton/pass/components/Core/AppStateProvider';
import { usePassCore } from '@proton/pass/components/Core/PassCoreProvider';
import { useNavigationActions } from '@proton/pass/components/Navigation/NavigationActions';
import { getLocalPath } from '@proton/pass/components/Navigation/routing';
import { createUseContext } from '@proton/pass/hooks/useContextFactory';
import { clientBooted } from '@proton/pass/lib/client';
import { isEditItemDraft, isNewItemDraft } from '@proton/pass/lib/items/item.predicates';
import { syncRequest } from '@proton/pass/store/actions/requests';
import { selectRequestInFlight } from '@proton/pass/store/request/selectors';
import { selectLatestDraft } from '@proton/pass/store/selectors/items';
import type { State } from '@proton/pass/store/types';
import { NO_PAGE_CONTEXT_TELEMETRY_DIMENSIONS, TelemetryEventName } from '@proton/pass/types/data/telemetry';
import type { MaybeNull } from '@proton/pass/types/utils';
import type { PopupInitialState } from '@proton/pass/types/worker/state';
import { AppStatus } from '@proton/pass/types/worker/state';

import { useExtensionContext } from '../../lib/components/Extension/ExtensionSetup';
import { popupMessage, sendMessage } from '../../lib/message/send-message';
import { WorkerMessageType } from '../../types/messages';

type Props = { ready: boolean };
export interface PopupContextValue {
    initialized: boolean /* retrieved popup initial state */;
    interactive: boolean /* enable UI user actions */;
}

const PopupContext = createContext<MaybeNull<PopupContextValue>>(null);
export const usePopupContext = createUseContext(PopupContext);

/* this cannot be included directly in `PopupContextProvider` because
 * of the `useExtensionContext` call which requires this component to
 * be a descendant of `ExtensionConnect` */
export const PopupProvider: FC<PropsWithChildren<Props>> = ({ children, ready }) => {
    const { onTelemetry } = usePassCore();
    const store = useStore<State>();
    const { status, booted } = useAppState();
    const { tabId } = useExtensionContext();
    const { navigate, selectItem, getCurrentLocation } = useNavigationActions();

    const [initialized, setInitialized] = useState<boolean>(false);
    const sync = useSelector(selectRequestInFlight(syncRequest()));
    const syncing = sync || (status === AppStatus.BOOTING && !booted);
    const interactive = clientBooted(status) && ready && !syncing;

    const handleInit = useCallback((data: PopupInitialState) => {
        setInitialized(true);

        const { selectedItem } = data;
        const filters = { ...data.filters, search: data.search ?? '' };
        const draft = selectLatestDraft(store.getState());

        if (isNewItemDraft(draft)) {
            /** When supporting drafts v2: remove these as we will be able to leverage
             * the full draft state and give the user more control over the drafts */
            return navigate(getLocalPath(`item/new/${draft.type}`), { hash: 'draft', mode: 'replace', filters });
        }

        if (isEditItemDraft(draft)) {
            return selectItem(draft.shareId, draft.itemId, { hash: 'draft', mode: 'replace', view: 'edit', filters });
        }

        const bootPathname = getCurrentLocation().pathname;

        if (selectedItem) selectItem(selectedItem.shareId, selectedItem.itemId, { filters });
        /** An expanded popup boots on its target route (`popup.html#/u/4/monitor`): keep it */
        else if (bootPathname !== '/') navigate(bootPathname, { mode: 'replace', filters });
        else {
            /** The popup boots on `/`, never on the local root path (`/u/4/`), so
             * the item scope resolves to `undefined` and the vault selector shows
             * "All items" even with a vault in the restored filters. Restore its
             * route too (`/u/4/share/<shareId>`), as picking it from the menu would. */
            const { selectedShareId } = filters;
            const pathname = getLocalPath(selectedShareId ? `share/${selectedShareId}` : '');
            navigate(pathname, { mode: 'replace', filters });
        }

        onTelemetry(
            TelemetryEventName.ExtensionUsed,
            {},
            // no page DOM available here: this fires from the popup, not a content script
            NO_PAGE_CONTEXT_TELEMETRY_DIMENSIONS
        );
    }, []);

    useEffect(() => {
        if (clientBooted(status)) {
            void sendMessage.onSuccess(
                popupMessage({ type: WorkerMessageType.POPUP_INIT, payload: { tabId } }),
                handleInit
            );
        }
    }, [status]);

    const ctx = useMemo<PopupContextValue>(
        () => ({
            initialized /* `POPUP_INIT` response resolved */,
            interactive /* worker ready and no ongoing syncs */,
        }),
        [interactive, initialized]
    );

    return <PopupContext.Provider value={ctx}>{children}</PopupContext.Provider>;
};
