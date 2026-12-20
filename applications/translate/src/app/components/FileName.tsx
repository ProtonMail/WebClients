import { clsx } from 'clsx';

interface Props {
    name: string;
    className?: string;
}

/**
 * A file's name on one line. One too long is cut before its extension, which stays in view with the end of the name
 * ("Quarterly planning…pdf" says what kind of file it is); the whole name is its title.
 */
export const FileName = ({ name, className }: Props) => {
    const dot = name.lastIndexOf('.');
    const [stem, extension] = dot > 0 && name.length - dot <= 8 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
    return (
        <span className={clsx('inline-flex flex-nowrap min-w-0 max-w-full', className)} title={name}>
            <span className="text-ellipsis">{stem}</span>
            {extension && <span className="shrink-0">{extension}</span>}
        </span>
    );
};
