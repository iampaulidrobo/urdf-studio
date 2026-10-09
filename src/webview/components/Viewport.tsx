import { useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import * as THREE from 'three';
import { Robot } from '../../shared/types';
import { MeasureResult, SceneManager, SceneOptions, TransformMode } from '../three/SceneManager';
import { StlFile } from '../../shared/messages';

export interface ViewportHandle {
  resetCamera: () => void;
  fitCamera: () => void;
  exportRobotStl: () => StlFile | null;
  exportLinkStls: () => StlFile[];
  clearMeasurement: () => void;
}

interface ViewportProps {
  robot: Robot;
  selectedLinkId: string | null;
  options: SceneOptions;
  transformMode: TransformMode;
  measureActive: boolean;
  onSelectLink: (linkId: string | null) => void;
  onTransformEnd: (linkId: string, position: THREE.Vector3, quaternion: THREE.Quaternion) => void;
}

export const Viewport = forwardRef<ViewportHandle, ViewportProps>(function Viewport(props, ref) {
  const containerRef = useRef<HTMLDivElement>(null);
  const managerRef = useRef<SceneManager | null>(null);
  const callbacks = useRef(props);
  callbacks.current = props;
  const [measureResult, setMeasureResult] = useState<MeasureResult | null>(null);

  useEffect(() => {
    if (!containerRef.current) {
      return;
    }
    const manager = new SceneManager(containerRef.current, props.options, {
      onSelectLink: (id) => callbacks.current.onSelectLink(id),
      onTransformEnd: (id, pos, quat) => callbacks.current.onTransformEnd(id, pos, quat),
      onDraggingChanged: () => undefined,
      onMeasureChange: (result) => setMeasureResult(result)
    });
    managerRef.current = manager;
    manager.updateRobot(props.robot);
    manager.setSelection(props.selectedLinkId);
    return () => {
      manager.dispose();
      managerRef.current = null;
    };
  }, []);

  useEffect(() => {
    managerRef.current?.setOptions(props.options);
    managerRef.current?.updateRobot(props.robot);
  }, [props.robot, props.options]);

  useEffect(() => {
    managerRef.current?.setSelection(props.selectedLinkId);
  }, [props.selectedLinkId]);

  useEffect(() => {
    managerRef.current?.setTransformMode(props.transformMode);
  }, [props.transformMode]);

  useEffect(() => {
    managerRef.current?.setMeasureActive(props.measureActive);
  }, [props.measureActive]);

  useImperativeHandle(ref, () => ({
    resetCamera: () => managerRef.current?.resetCamera(),
    fitCamera: () => managerRef.current?.fitCamera(),
    exportRobotStl: () => managerRef.current?.exportRobotStl() ?? null,
    exportLinkStls: () => managerRef.current?.exportLinkStls() ?? [],
    clearMeasurement: () => managerRef.current?.clearMeasurement()
  }));

  return (
    <div className="viewport" ref={containerRef}>
      {props.measureActive && (
        <div className="measure-overlay">
          {!measureResult && <span>Click a link frame to start measuring…</span>}
          {measureResult && !measureResult.toName && (
            <span>
              From <strong>{measureResult.fromName}</strong> — click another frame…
            </span>
          )}
          {measureResult && measureResult.toName && measureResult.distance !== null && measureResult.delta && (
            <>
              <span>
                <strong>{measureResult.fromName}</strong> → <strong>{measureResult.toName}</strong>:{' '}
                {measureResult.distance.toFixed(4)} m
              </span>
              <span className="measure-delta">
                (Δx {measureResult.delta.x.toFixed(3)}, Δy {measureResult.delta.y.toFixed(3)}, Δz{' '}
                {measureResult.delta.z.toFixed(3)})
              </span>
              <button onClick={() => managerRef.current?.clearMeasurement()}>Clear</button>
            </>
          )}
        </div>
      )}
      <div className="viewport-watermark">pauliverse</div>
    </div>
  );
});
