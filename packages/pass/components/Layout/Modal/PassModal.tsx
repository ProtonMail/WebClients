import type { FC } from 'react';

import type { ModalProps } from '@proton/atoms/Modal/Modal';
import { Modal } from '@proton/atoms/Modal/Modal';

export const PassModal: FC<ModalProps> = ({ children, ...modalProps }) => <Modal {...modalProps}>{children}</Modal>;
