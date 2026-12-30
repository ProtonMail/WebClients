import type { FC, ReactNode } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import { Progress } from '@proton/atoms/Progress/Progress';

import { PassModal } from '../Layout/Modal/PassModal';

type Props = {
    message?: ReactNode;
    progress: number;
    title: string;
    onCancel: () => void;
};

export const ProgressModal: FC<Props> = ({ message, progress, title, onCancel }) => (
    <PassModal open size="small">
        <ModalHeader className="text-sm" title={title} hasClose={false} />
        <ModalContent className="flex flex-column gap-6">
            <span>{message}</span>
            <div className="flex flex-nowrap items-center gap-3">
                <Progress className="progress-bar--norm is-thin" value={progress} />
                <div className="text-xs">{progress}%</div>
            </div>
        </ModalContent>

        <ModalFooter>
            <Button shape="outline" color="danger" pill onClick={onCancel}>
                {c('Action').t`Cancel`}
            </Button>
        </ModalFooter>
    </PassModal>
);
