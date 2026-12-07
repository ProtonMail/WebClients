import { useId } from 'react';

import { c } from 'ttag';

import Table from '@proton/components/components/table/Table';
import TableBody from '@proton/components/components/table/TableBody';
import TableCell from '@proton/components/components/table/TableCell';
import TableHeaderCell from '@proton/components/components/table/TableHeaderCell';
import TableRow from '@proton/components/components/table/TableRow';
import { useMeetDispatch, useMeetSelector } from '@proton/meet/store/hooks';
import { MeetingSideBars, selectSideBarState, toggleSideBarState } from '@proton/meet/store/slices/uiStateSlice';
import { isMac } from '@proton/shared/lib/helpers/browser';
import clsx from '@proton/utils/clsx';

import { SideBar } from '../../atoms/SideBar/SideBar';
import { SideBarTitle } from '../../atoms/SideBar/SideBarTitle';

type KeyCombination = string[];

interface Shortcut {
    action: string;
    keys: [KeyCombination] | [KeyCombination, KeyCombination];
}

const getToolShortcuts = (): Shortcut[] => [
    { action: c('Keyboard shortcut name').t`Hand`, keys: [['H']] },
    { action: c('Keyboard shortcut name').t`Selection`, keys: [['V'], ['1']] },
    { action: c('Keyboard shortcut name').t`Rectangle`, keys: [['R'], ['2']] },
    { action: c('Keyboard shortcut name').t`Diamond`, keys: [['D'], ['3']] },
    { action: c('Keyboard shortcut name').t`Ellipse`, keys: [['O'], ['4']] },
    { action: c('Keyboard shortcut name').t`Arrow`, keys: [['A'], ['5']] },
    { action: c('Keyboard shortcut name').t`Line`, keys: [['L'], ['6']] },
    { action: c('Keyboard shortcut name').t`Draw`, keys: [['P'], ['7']] },
    { action: c('Keyboard shortcut name').t`Text`, keys: [['T'], ['8']] },
    { action: c('Keyboard shortcut name').t`Eraser`, keys: [['E'], ['0']] },
    { action: c('Keyboard shortcut name').t`Frame tool`, keys: [['F']] },
    { action: c('Keyboard shortcut name').t`Laser pointer`, keys: [['K']] },
];

const getActionShortcuts = (): Shortcut[] => {
    const ctrlOrCmd = isMac() ? c('Keyboard key').t`Cmd` : c('Keyboard key').t`Ctrl`;
    return [
        { action: c('Keyboard shortcut name').t`Undo`, keys: [[ctrlOrCmd, 'Z']] },
        { action: c('Keyboard shortcut name').t`Redo`, keys: [[ctrlOrCmd, c('Keyboard key').t`Shift`, 'Z']] },
        { action: c('Keyboard shortcut name').t`Select all`, keys: [[ctrlOrCmd, 'A']] },
        { action: c('Keyboard shortcut name').t`Delete`, keys: [[c('Keyboard key').t`Delete`]] },
        { action: c('Keyboard shortcut name').t`Zoom in`, keys: [[ctrlOrCmd, '+']] },
        { action: c('Keyboard shortcut name').t`Zoom out`, keys: [[ctrlOrCmd, '-']] },
    ];
};

// Browsers draw `kbd` in a monospace font; the design keeps the panel's font.
const keyStyle = { fontFamily: 'inherit' };

const tableStyle = { '--table-padding': '0.75rem 1.25rem 0.75rem 0' };
// Cells are border-box: a 6.5rem label plus the 1.25rem end padding before the keys.
const actionStyle = { '--w-custom': '7.75rem' };

const Keys = ({ keys }: { keys: KeyCombination }) => (
    <kbd style={keyStyle}>
        {keys.map((key, index) => (
            <span key={key}>
                {index > 0 && ' '}
                <kbd style={keyStyle}>{key}</kbd>
            </span>
        ))}
    </kbd>
);

const ShortcutKeys = ({ keys: [first, second] }: Pick<Shortcut, 'keys'>) => {
    if (!second) {
        return <Keys keys={first} />;
    }
    const firstKeys = <Keys key="first" keys={first} />;
    const secondKeys = <Keys key="second" keys={second} />;
    // translator: two keys that do the same thing, for example "V or 1"; each placeholder is a key or a key combination
    return <>{c('Keyboard shortcut').jt`${firstKeys} or ${secondKeys}`}</>;
};

const ShortcutGroup = ({
    title,
    shortcuts,
    className,
}: {
    title: string;
    shortcuts: Shortcut[];
    className?: string;
}) => {
    const titleId = useId();
    return (
        <div className={clsx('meeting-info-wrapper meet-radius px-4 py-6', className)}>
            <h3 id={titleId} className="text-semibold text-rg mb-4">
                {title}
            </h3>
            <Table className="mb-0" style={tableStyle} aria-labelledby={titleId}>
                <TableBody>
                    {shortcuts.map(({ action, keys }) => (
                        <TableRow key={action}>
                            <TableHeaderCell
                                scope="row"
                                className="align-top text-left color-weak w-custom"
                                style={actionStyle}
                            >
                                {action}
                            </TableHeaderCell>
                            <TableCell>
                                <ShortcutKeys keys={keys} />
                            </TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
        </div>
    );
};

export const WhiteboardShortcutsSideBar = () => {
    const dispatch = useMeetDispatch();
    const sideBarState = useMeetSelector(selectSideBarState);

    if (!sideBarState[MeetingSideBars.WhiteboardShortcuts]) {
        return null;
    }

    return (
        <SideBar
            onClose={() => dispatch(toggleSideBarState(MeetingSideBars.WhiteboardShortcuts))}
            aria-label={c('Title').t`Keyboard shortcuts`}
            absoluteHeader={true}
            paddingClassName="py-4"
            paddingHeaderClassName="px-4"
            header={<SideBarTitle className="text-3xl text-semibold">{c('Title').t`Keyboard shortcuts`}</SideBarTitle>}
        >
            <section
                className="flex-1 overflow-auto min-h-0 px-4"
                // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- the list scrolls and holds nothing focusable, so keyboard users need focus to scroll it
                tabIndex={0}
                aria-label={c('Title').t`Keyboard shortcuts`}
            >
                <ShortcutGroup
                    className="mt-20"
                    title={c('Keyboard shortcut section name').t`Tools`}
                    shortcuts={getToolShortcuts()}
                />
                <ShortcutGroup
                    className="mt-2"
                    title={c('Keyboard shortcut section name').t`Actions`}
                    shortcuts={getActionShortcuts()}
                />
            </section>
        </SideBar>
    );
};
