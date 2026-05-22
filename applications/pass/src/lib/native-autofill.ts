import { type NativeAutofillService, createNativeAutofillService } from '@proton/pass/lib/native-autofill/service';
import type { MaybeNull } from '@proton/pass/types';

export const nativeAutofill: MaybeNull<NativeAutofillService> =
    DESKTOP_BUILD && BUILD_TARGET === 'darwin' ? createNativeAutofillService({ bridge: window.ctxBridge! }) : null;
