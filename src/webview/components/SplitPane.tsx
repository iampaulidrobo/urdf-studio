import React, { useCallback, useRef, useState } from 'react';

interface SplitPaneProps {
  direction: 'horizontal' | 'vertical';
  /** Initial size of the first pane in pixels. */
  initial: number;
  min: number;
  max: number;
  first: React.ReactNode;
  second: React.ReactNode;
}

/** A two-pane resizable splitter using a draggable divider. */
export function SplitPane({
  direction,
  initial,
  min,
  max,
  first,
  second
}: SplitPaneProps): JSX.Element {
  const [size, setSize] = useState(initial);
  const dragging = useRef(false);
  const isHorizontal = direction === 'horizontal';

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    dragging.current = true;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }, []);

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!dragging.current) {
        return;
      }
      const container = (e.currentTarget as HTMLElement).parentElement;
      if (!container) {
        return;
      }
      const rect = container.getBoundingClientRect();
      const value = isHorizontal ? e.clientX - rect.left : e.clientY - rect.top;
      setSize(Math.max(min, Math.min(max, value)));
    },
    [isHorizontal, min, max]
  );

  const onPointerUp = useCallback((e: React.PointerEvent) => {
    dragging.current = false;
    (e.target as HTMLElement).releasePointerCapture(e.pointerId);
  }, []);

  const firstStyle: React.CSSProperties = isHorizontal
    ? { width: size, minWidth: size }
    : { height: size, minHeight: size };

  return (
    <div className={`split split-${direction}`}>
      <div className="split-pane" style={firstStyle}>
        {first}
      </div>
      <div
        className={`split-divider split-divider-${direction}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
      />
      <div className="split-pane split-pane-grow">{second}</div>
    </div>
  );
}
