import clsx from '@proton/utils/clsx';

import type { ProviderDisplay } from '../../constants';

interface Props {
    provider: ProviderDisplay;
    className?: string;
}

export const EasySwitchProviderName = ({ provider: { getName, logo, width, height }, className, ...rest }: Props) => {
    return (
        <div className={clsx('gap-2 flex', className)}>
            <img src={logo} alt="" className="self-center" width={width} height={height} {...rest} />
            <span className="self-center">{getName()}</span>
        </div>
    );
};
