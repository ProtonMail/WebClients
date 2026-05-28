import { store } from 'proton-pass-web/app/Store/store';

import { type NativeAutofillService, createNativeAutofillService } from '@proton/pass/lib/native-autofill/service';
import { selectItem, selectVisibleLoginItems } from '@proton/pass/store/selectors/items';
import type { MaybeNull } from '@proton/pass/types';

export const nativeAutofill: MaybeNull<NativeAutofillService> =
    DESKTOP_BUILD && BUILD_TARGET === 'darwin'
        ? createNativeAutofillService({
              bridge: window.ctxBridge!,
              datasource: {
                  getItem: (shareId, itemId) => selectItem<'login'>(shareId, itemId)(store.getState()),
                  getItems: () => selectVisibleLoginItems(store.getState()),
                  getItemIcon: async () => {},
              },
          })
        : null;
