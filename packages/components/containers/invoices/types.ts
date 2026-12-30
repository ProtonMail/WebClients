import type { usePaginationAsync } from '@proton/atoms/Pagination/usePaginationAsync';
import type { PaymentsVersion } from '@proton/payments/core/api/api';

export type DocumentHook = ReturnType<typeof usePaginationAsync> & {
    total: number;
    loading: boolean;
    request: (paymentsVersion?: PaymentsVersion) => Promise<any>;
    error: Error | undefined;
    type: 'invoices' | 'transactions';
};
