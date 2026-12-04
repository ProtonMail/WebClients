import { clsx } from 'clsx';
import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import type { UPSELL_FEATURE } from '@proton/shared/lib/constants';
import lumoSad from '@proton/styles/assets/img/lumo/lumo-cat-sad.svg';

import { LumoIcon } from '../../components/LumoIcon/LumoIcon';
import type { TierError } from '../../redux/slices/meta/errors';
import LumoTierErrorUpsellButtons from '../composed/LumoTierErrorUpsellButtons';

import './UpsellCard.scss';

interface WrapperProps {
    children: React.ReactNode;
    error: Pick<TierError, 'errorTitle' | 'errorMessage'>;
    showSadCat?: boolean;
    /** In the chat rather than above the composer: no upward nudge over the content above. */
    inChat?: boolean;
    /** Keep the artwork, copy, and actions in one row at all viewport widths. */
    inlineLayout?: boolean;
    onDismiss?: () => void;
}

const UpsellCardWrapper = ({
    children,
    error,
    showSadCat = true,
    inChat = false,
    inlineLayout,
    onDismiss,
}: WrapperProps) => {
    return (
        <div
            className={clsx(
                'upsell-card relative flex flex-nowrap w-full radius-16',
                inlineLayout ? 'flex-row items-center gap-2 p-3' : 'flex-column lg:flex-row',
                !inlineLayout && (showSadCat ? 'gap-4 p-3 lg:gap-2' : 'gap-3 p-4 lg:items-center lg:gap-6'),
                onDismiss && 'upsell-card--dismissible',
                inChat && 'upsell-card--in-chat mt-2'
            )}
        >
            {showSadCat && (
                <div className="flex flex-col lg:flex-row items-center mr-1 shrink-0">
                    <img
                        className="w-custom h-custom mx-auto"
                        src={lumoSad}
                        alt=""
                        style={{ '--w-custom': '3.125rem', '--h-custom': '3.125rem' }}
                    />
                </div>
            )}
            <div
                className={clsx(
                    'flex flex-column flex-nowrap',
                    inlineLayout ? 'flex-1 gap-1 min-w-0 text-break' : 'gap-1 lg:flex-1'
                )}
            >
                <p className="error-card-title lumo-title-small m-0">{error.errorTitle}</p>
                <p className="error-card-message m-0">{error.errorMessage}</p>
            </div>
            <div
                className={clsx(
                    'flex flex-column flex-nowrap',
                    inlineLayout && 'shrink-0',
                    'gap-2',
                    showSadCat && 'my-auto'
                )}
            >
                {children}
            </div>
            {onDismiss && (
                <Button
                    icon
                    shape="ghost"
                    size="small"
                    className="upsell-card-dismiss-button absolute z-up shrink-0 lumo-border radius-full lumo-bg-panel"
                    onClick={onDismiss}
                    title={c('Action').t`Dismiss`}
                >
                    <LumoIcon
                        name="X"
                        width={12}
                        height={12}
                        className="lumo-color-glyph-mid"
                        aria-label={c('Action').t`Dismiss`}
                    />
                </Button>
            )}
        </div>
    );
};

UpsellCardWrapper.displayName = 'UpsellCardWrapper';

interface Props extends Omit<WrapperProps, 'children'> {
    /** The upsell path the Upgrade button reports; the question limit by default. */
    feature?: UPSELL_FEATURE;
}

const UpsellCard = ({ feature, ...wrapperProps }: Props) => {
    return (
        <UpsellCardWrapper {...wrapperProps}>
            <LumoTierErrorUpsellButtons feature={feature} />
        </UpsellCardWrapper>
    );
};

UpsellCard.displayName = 'UpsellCard';

export default UpsellCard;
