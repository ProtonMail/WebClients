import type { KeyReactivationRequestState } from '@proton/shared/lib/keys/reactivation/interface';

export type ReactivateKeysEntryPoint = 'banner' | 'direct_link' | 'other';

export interface ReactivateKeysContentProps {
    keyReactivationStates: KeyReactivationRequestState[];
    entryPoint?: ReactivateKeysEntryPoint;
    loading: boolean;
    onLoading: (value: boolean) => void;
    onClose?: () => void;
}
