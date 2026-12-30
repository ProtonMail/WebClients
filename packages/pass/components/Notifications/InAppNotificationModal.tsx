import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';

import { InAppNotificationState } from '../../types/api/pass';
import { PassModal } from '../Layout/Modal/PassModal';
import { WithInAppNotification } from './WithInAppNotification';

export const InAppNotificationModal = WithInAppNotification(({ setNotificationState, onAction, notification }) => {
    const { content } = notification;

    return (
        <PassModal className="overflow-auto" size="small" open data-testid="modal:auto-open">
            <ModalHeader
                className="w-full"
                hasClose={false}
                title={content.title}
                titleClassName="text-center"
                subline={
                    <div className="flex items-center justify-center gap-5 mt-2">
                        {content.imageUrl && (
                            <img
                                className={'mt-2 rounded-lg pointer-events-none user-select-none w-full max-w-full'}
                                src={content.imageUrl}
                                alt=""
                            />
                        )}
                        <span className="text-weak text-center w-full">{content.message}</span>
                    </div>
                }
            />

            <ModalFooter className="flex flex-column items-stretch text-center gap-1">
                {content.cta && (
                    <Button
                        className="text-ellipsis"
                        color="norm"
                        shape="solid"
                        size="large"
                        fullWidth
                        onClick={() => onAction()}
                        pill
                    >
                        {content.cta.text}
                    </Button>
                )}

                <Button
                    color="weak"
                    shape="solid"
                    size="large"
                    data-testid="modal:dismiss"
                    onClick={() => setNotificationState(InAppNotificationState.DISMISSED)}
                    pill
                >
                    {c('Action').t`Not now`}
                </Button>
            </ModalFooter>
        </PassModal>
    );
});
