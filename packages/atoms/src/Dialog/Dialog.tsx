import type { DialogHTMLAttributes, Ref } from 'react';
import { forwardRef } from 'react';

type Props = DialogHTMLAttributes<HTMLDialogElement>;
export const Dialog = forwardRef((props: Props, ref: Ref<HTMLDialogElement>) => <dialog ref={ref} {...props} />);
Dialog.displayName = 'Dialog';
