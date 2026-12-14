import type { ReactNode } from 'react';

import { c } from 'ttag';

import { Button, type ButtonProps } from '@proton/atoms/Button/Button';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import Prompt from '@proton/components/components/prompt/Prompt';

// `group`, `shape`, `size` and `color` let a ButtonGroup style it like its other buttons
interface Props extends Pick<ButtonProps, 'group' | 'shape' | 'size' | 'color'> {
    onWipe: () => Promise<void>;
    className?: string;
    loading?: boolean;
    icon?: ReactNode;
}

const WipeLogsButton = ({ onWipe, className, loading, icon, shape = 'outline', ...buttonProps }: Props) => {
    const [modalProps, setModal, renderModal] = useModalState();

    return (
        <>
            {renderModal && (
                <Prompt
                    {...modalProps}
                    onClose={modalProps.onClose}
                    title={c('Action').t`Delete logs`}
                    buttons={[
                        <Button color="danger" onClick={onWipe}>
                            {c('Action').t`Delete logs`}
                        </Button>,
                        <Button onClick={modalProps.onClose}>{c('Action').t`Cancel`}</Button>,
                    ]}
                >
                    {c('Info').t`Are you sure you want to permanently delete all your logs?`}
                </Prompt>
            )}
            <Button
                {...buttonProps}
                shape={shape}
                className={className}
                loading={loading}
                onClick={() => {
                    setModal(true);
                }}
            >
                {icon}
                {c('Action').t`Wipe`}
            </Button>
        </>
    );
};

export default WipeLogsButton;
