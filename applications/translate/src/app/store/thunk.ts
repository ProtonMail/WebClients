import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import type { CoreEventV6Response } from '@proton/shared/lib/api/events';
import type { EventManager } from '@proton/shared/lib/eventManager/eventManager';

export interface TranslateThunkArguments extends ProtonThunkArguments {
    coreEventV6Manager: EventManager<CoreEventV6Response> | undefined;
}

/** Filled in while a signed-in session boots. */
export const extraThunkArguments = {} as TranslateThunkArguments;
