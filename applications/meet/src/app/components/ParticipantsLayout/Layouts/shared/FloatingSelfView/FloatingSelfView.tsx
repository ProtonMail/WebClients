import { type KeyboardEvent, type MouseEvent, useCallback, useState } from 'react';

import { Cursor, PointerActivationConstraints, PointerSensor, PreventSelection } from '@dnd-kit/dom';
import { DragDropProvider, useDragDropMonitor, useDraggable } from '@dnd-kit/react';
import { useLocalParticipant } from '@livekit/components-react';
import { c } from 'ttag';

import useActiveBreakpoint from '@proton/components/hooks/useActiveBreakpoint';
import clsx from '@proton/utils/clsx';

import { GRID_GAP } from '../../../../../utils/calculateBestGridLayout';
import { ParticipantTile } from '../ParticipantTile/ParticipantTile';

interface Corner {
    vertical: 'top' | 'bottom';
    horizontal: 'left' | 'right';
}

const CORNER_CHANGE_BY_KEY: Partial<Record<string, Partial<Corner>>> = {
    ArrowUp: { vertical: 'top' },
    ArrowDown: { vertical: 'bottom' },
    ArrowLeft: { horizontal: 'left' },
    ArrowRight: { horizontal: 'right' },
};

const CORNERS_CLOCKWISE: Corner[] = [
    { vertical: 'top', horizontal: 'left' },
    { vertical: 'top', horizontal: 'right' },
    { vertical: 'bottom', horizontal: 'right' },
    { vertical: 'bottom', horizontal: 'left' },
];

const getNextCornerClockwise = (corner: Corner) => {
    const index = CORNERS_CLOCKWISE.findIndex(
        ({ vertical, horizontal }) => vertical === corner.vertical && horizontal === corner.horizontal
    );

    return CORNERS_CLOCKWISE[(index + 1) % CORNERS_CLOCKWISE.length];
};

// A finger tap wobbles by a few pixels, which must still count as a tap and not as a drag.
const TAP_MAX_DISTANCE = 10;

const SENSORS = [
    PointerSensor.configure({
        activationConstraints: () => [new PointerActivationConstraints.Distance({ value: TAP_MAX_DISTANCE })],
    }),
];

const PLUGINS = [Cursor.configure({ cursor: 'grab' }), PreventSelection];

// The stage is the parent and focusable (tabIndex -1), so focus lands there instead of body.
const moveFocusToStageWhenRemoved = (selfView: HTMLDivElement) => {
    const stage = selfView.parentElement;

    return () => {
        if (selfView.contains(document.activeElement)) {
            stage?.focus();
        }
    };
};

interface FloatingSelfViewProps {
    stageSize: { width: number; height: number };
}

const DraggableSelfView = ({ stageSize }: FloatingSelfViewProps) => {
    const { localParticipant } = useLocalParticipant();
    const { viewportWidth } = useActiveBreakpoint();

    const [corner, setCorner] = useState<Corner>({ vertical: 'bottom', horizontal: 'right' });
    const [dragOffset, setDragOffset] = useState<{ x: number; y: number } | null>(null);

    const { ref: draggableRef } = useDraggable({ id: 'floating-self-view' });
    const selfViewRef = useCallback(
        (selfView: HTMLDivElement) => {
            draggableRef(selfView);
            return moveFocusToStageWhenRemoved(selfView);
        },
        [draggableRef]
    );

    // As tall as one tile of the 2x2 narrow gallery (ParticipantGalleryLayout), in a 3:4 portrait shape.
    const height = Math.floor(Math.min((stageSize.width - GRID_GAP) / 2, (stageSize.height - GRID_GAP) / 2));
    const width = Math.round((height * 3) / 4);

    const left = corner.horizontal === 'left' ? GRID_GAP : stageSize.width - width - GRID_GAP;
    const top = corner.vertical === 'top' ? GRID_GAP : stageSize.height - height - GRID_GAP;

    useDragDropMonitor({
        onDragMove: ({ to }, manager) => {
            if (!to) {
                return;
            }

            const { initial } = manager.dragOperation.position;
            setDragOffset({ x: to.x - initial.x, y: to.y - initial.y });
        },
        onDragEnd: ({ canceled, nativeEvent }, manager) => {
            if (!canceled && nativeEvent instanceof PointerEvent) {
                // dnd-kit applies a pointermove on the next frame, so a flick's last move only shows in the pointerup.
                const { initial } = manager.dragOperation.position;
                const centerX = left + nativeEvent.clientX - initial.x + width / 2;
                const centerY = top + nativeEvent.clientY - initial.y + height / 2;

                setCorner({
                    vertical: centerY < stageSize.height / 2 ? 'top' : 'bottom',
                    horizontal: centerX < stageSize.width / 2 ? 'left' : 'right',
                });
            }
            setDragOffset(null);
        },
    });

    if (height <= 0) {
        return null;
    }

    const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        const cornerChange = CORNER_CHANGE_BY_KEY[event.key];

        if (!cornerChange || event.altKey || event.ctrlKey || event.metaKey) {
            return;
        }

        event.preventDefault();
        setCorner((previousCorner) => ({ ...previousCorner, ...cornerChange }));
    };

    const handleClick = (event: MouseEvent<HTMLDivElement>) => {
        if ((event.target as Element).closest('button')) {
            return;
        }

        setCorner(getNextCornerClockwise(corner));
    };

    return (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- WAI-ARIA's application role is for custom keyboard handling like the arrow keys here, and it makes screen readers pass those keys through; jsx-a11y counts it as non-interactive
        <div
            ref={selfViewRef}
            aria-label={c('Accessibility')
                .t`Your self view. Use the arrow keys, or tap it, to move it to another corner.`}
            className={clsx(
                'floating-self-view absolute top-0 left-0 z-up w-custom h-custom radius-small cursor-grab user-select-none',
                !dragOffset && 'transition-all'
            )}
            data-corner={`${corner.vertical}-${corner.horizontal}`}
            role="application"
            style={{
                '--w-custom': `${width}px`,
                '--h-custom': `${height}px`,
                transform: `translate(${left + (dragOffset?.x ?? 0)}px, ${top + (dragOffset?.y ?? 0)}px)`,
                touchAction: 'none',
            }}
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- see the application role above
            tabIndex={0}
            onKeyDown={handleKeyDown}
            onClick={handleClick}
        >
            <ParticipantTile participant={localParticipant} viewSize={viewportWidth.xsmall ? 'small' : 'medium'} />
        </div>
    );
};

export const FloatingSelfView = ({ stageSize }: FloatingSelfViewProps) => (
    <DragDropProvider sensors={SENSORS} plugins={PLUGINS}>
        <DraggableSelfView stageSize={stageSize} />
    </DragDropProvider>
);
