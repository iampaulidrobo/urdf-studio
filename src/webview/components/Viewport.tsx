import { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import * as THREE from 'three';
import { Robot } from '../../shared/types';
import { SceneManager, SceneOptions, TransformMode } from '../three/SceneManager';
import { StlFile } from '../../shared/messages';

export interface ViewportHandle {
  resetCamera: () => void;
  fitCamera: () => void;
  exportRobotStl: () => StlFile | null;
  exportLinkStls: () => StlFile[];
}

interface ViewportProps {
  robot: Robot;
  selectedLinkId: string | null;
  options: SceneOptions;
  transformMode: TransformMode;
  onSelectLink: (linkId: string | null) => void;
  onTransformEnd: (linkId: string, position: THREE.Vector3, quaternion: THREE.Quaternion) => void;
}

export const Viewport = forwardRef<ViewportHandle, ViewportProps>(function Viewport(props, ref) {
  const containerRef = useRef<HTMLDivElement>(null);
  const managerRef = useRef<SceneManager | null>(null);
  const callbacks = useRef(props);
  callbacks.current = props;

  useEffect(() => {
    if (!containerRef.current) {
      return;
    }
    const manager = new SceneManager(containerRef.current, props.options, {
      onSelectLink: (id) => callbacks.current.onSelectLink(id),
      onTransformEnd: (id, pos, quat) => callbacks.current.onTransformEnd(id, pos, quat),
      onDraggingChanged: () => undefined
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

  useImperativeHandle(ref, () => ({
    resetCamera: () => managerRef.current?.resetCamera(),
    fitCamera: () => managerRef.current?.fitCamera(),
    exportRobotStl: () => managerRef.current?.exportRobotStl() ?? null,
    exportLinkStls: () => managerRef.current?.exportLinkStls() ?? []
  }));

  return <div className="viewport" ref={containerRef} />;
});
