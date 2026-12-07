import { useCallback, useRef } from 'react';

import { InlineLinkButton } from '@proton/atoms/InlineLinkButton/InlineLinkButton';
import type { Cancellable } from '@proton/hooks/useHandler';

import { useSelectAll } from '../../../hooks/useSelectAll';
import { selectLabelID } from '../../../store/elements/elementsSelectors';
import { useMailSelector } from '../../../store/hooks';

interface Props {
    onCheckAll: ((check: boolean) => void) & Cancellable;
}

const SelectAllBanner = ({ onCheckAll }: Props) => {
    const labelID = useMailSelector(selectLabelID);
    const anchorRef = useRef<HTMLButtonElement>(null);
    const { selectAll, setSelectAll, getBannerText, getButtonText } = useSelectAll({ labelID });
    const buttonText = getButtonText();

    const handleClickButton = useCallback(() => {
        const currentValue = selectAll;
        setSelectAll(!selectAll);

        if (currentValue) {
            onCheckAll(false);
        }
    }, [selectAll, setSelectAll, onCheckAll]);

    return (
        <div className="flex shrink-0 text-center bg-norm" data-testid="select-all:banner">
            <div className="mx-auto m-2 px-2">
                <span className="m-0 mr-2 text-center text-ellipsis max-w-full inline-block align-middle">
                    {getBannerText()}
                </span>
                <InlineLinkButton
                    onClick={handleClickButton}
                    className="text-center text-ellipsis max-w-full align-middle"
                    color="norm"
                    title={buttonText}
                    ref={anchorRef}
                    data-testid="select-all:banner-button"
                >
                    {buttonText}
                </InlineLinkButton>
            </div>
        </div>
    );
};

export default SelectAllBanner;
