import clsx from '@proton/utils/clsx';

import { LayoutCard, type LayoutCardProps } from './LayoutCard';

interface Props {
    list: LayoutCardProps[];
    className?: string;
    liClassName?: string;
    describedByID: string;
}

export const LayoutCards = ({ list = [], className, liClassName, describedByID }: Props) => {
    return (
        <ul className={clsx(['unstyled m-0 flex gap-4', className])}>
            {list.map(({ selected, label, src, onChange, disabled }) => {
                return (
                    <li className={liClassName} key={label}>
                        <LayoutCard
                            selected={selected}
                            label={label}
                            src={src}
                            onChange={onChange}
                            disabled={disabled}
                            describedByID={describedByID}
                        />
                    </li>
                );
            })}
        </ul>
    );
};
