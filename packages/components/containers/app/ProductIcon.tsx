import { NewBadge } from '@proton/atoms/NewBadge/NewBadge';
import { APPS_CONFIGURATION, type APP_NAMES } from '@proton/shared/lib/constants';
import clsx from '@proton/utils/clsx';

import Logo from '../../components/logo/Logo';
import { useIsNgc } from '../../hooks/useIsNgc';

interface ProductIconProps {
    appToLinkTo: APP_NAMES;
    current?: boolean;
    hideName?: boolean;
}

const ProductIcon = ({ appToLinkTo, current, hideName }: ProductIconProps) => {
    const isNgc = useIsNgc();
    const { altName, bareName, isNew } = APPS_CONFIGURATION[appToLinkTo];
    const appToLinkToName = altName ?? bareName;

    return (
        <>
            <div
                className={clsx(
                    'apps-dropdown-logo-wrapper relative flex items-center justify-center rounded-lg w-custom h-custom mx-auto',
                    isNgc ? 'outline-none--at-all' : 'border border-weak'
                )}
                style={{ '--w-custom': '3.25rem', '--h-custom': '3.25rem' }}
            >
                <Logo appName={appToLinkTo} variant="glyph-only" className="shrink-0" size={9} />
                {isNew ? (
                    <span className="apps-dropdown-new-badge absolute">
                        <NewBadge />
                    </span>
                ) : null}
            </div>
            {!hideName && (
                <span
                    className={clsx(
                        'block text-center text-sm mt-1 apps-dropdown-app-name',
                        current ? 'color-norm text-semibold' : 'color-weak'
                    )}
                    aria-hidden
                >
                    {appToLinkToName}
                </span>
            )}
        </>
    );
};

export default ProductIcon;
