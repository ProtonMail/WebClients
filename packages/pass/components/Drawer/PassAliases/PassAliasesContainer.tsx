import { Suspense, lazy } from 'react';

import { Loader } from '@proton/atoms/Loader/Loader';

const PassAliases = lazy(() => import(/* webpackChunkName: "SecurityCenterPassAliases" */ './PassAliases'));

type PassAliasesContainerProps = {
    onAliasCreated?: () => void;
};

/** Lazy load PassAliases main component */
const PassAliasesContainer = ({ onAliasCreated }: PassAliasesContainerProps) => {
    return (
        <Suspense fallback={<Loader size="large" />}>
            <PassAliases onAliasCreated={onAliasCreated} />
        </Suspense>
    );
};

export default PassAliasesContainer;
