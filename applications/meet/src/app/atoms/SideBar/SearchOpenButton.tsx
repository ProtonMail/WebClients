import { Button } from '@proton/atoms/Button/Button';
import { IcMagnifier } from '@proton/icons/icons/IcMagnifier';

interface SearchOpenButtonProps {
    onClick: () => void;
    'aria-label': string;
}

export const SearchOpenButton = ({ onClick, 'aria-label': ariaLabel }: SearchOpenButtonProps) => (
    <Button
        shape="ghost"
        className="settings-button settings-button-icon p-0 flex items-center justify-center shrink-0"
        aria-label={ariaLabel}
        onClick={onClick}
    >
        <IcMagnifier size={5} />
    </Button>
);
