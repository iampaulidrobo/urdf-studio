import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import * as THREE from 'three';
import { HostToWebview } from '../../shared/messages';
import { Robot, Vec3, Origin } from '../../shared/types';
import { generateUrdf } from '../generator/urdfGenerator';
import { parseUrdf } from '../parser/urdfParser';
import { validateRobot } from '../validation/validate';
import { getVsCodeApi } from '../vscodeApi';
import { EditorState, Selection, initialState, reducer } from '../state/store';
import { SceneOptions, TransformMode } from '../three/SceneManager';
import { Toolbar } from './Toolbar';
import { TreeView } from './TreeView';
import { PropertyPanel } from './PropertyPanel';
import { XmlPanel } from './XmlPanel';
import { SplitPane } from './SplitPane';
import { Viewport, ViewportHandle } from './Viewport';

const api = getVsCodeApi();

const EMPTY_ROBOT: Robot = { name: 'robot', links: [], joints: [], materials: [] };

export function App(): JSX.Element {
  const [state, dispatch] = useReducer(reducer, initialState(EMPTY_ROBOT));
  const [transformMode, setTransformMode] = useState<TransformMode>('translate');
  const [measureActive, setMeasureActive] = useState(false);
  const [options, setOptions] = useState<SceneOptions>({
    showGrid: true,
    wireframe: false,
    showCollision: false,
    showFrames: false
  });
  const [parseError, setParseError] = useState<string | null>(null);

  const viewportRef = useRef<ViewportHandle>(null);
  const lastDocText = useRef<string>('');
  const stateRef = useRef<EditorState>(state);
  stateRef.current = state;
  const prevParseFailed = useRef(false);
  const prevLinkCount = useRef(0);
  const initialized = useRef(false);

  const liveXml = useMemo(() => generateUrdf(state.robot), [state.robot]);
  const issues = useMemo(() => validateRobot(state.robot), [state.robot]);

  const applyRemoteText = useCallback((text: string) => {
    try {
      const robot = parseUrdf(text);
      lastDocText.current = generateUrdf(robot);
      initialized.current = true;
      setParseError(null);
      dispatch({ type: 'setRobot', robot, recordHistory: false });
      if (prevParseFailed.current || prevLinkCount.current === 0) {
        setTimeout(() => viewportRef.current?.fitCamera(), 50);
      }
      prevParseFailed.current = false;
      prevLinkCount.current = robot.links.length;
    } catch (err) {
      setParseError(err instanceof Error ? err.message : String(err));
      prevParseFailed.current = true;
    }
  }, []);

  // Handle messages from the extension host.
  useEffect(() => {
    const handler = (event: MessageEvent<HostToWebview>): void => {
      const message = event.data;
      switch (message.type) {
        case 'init':
        case 'documentChanged':
          if (message.text !== lastDocText.current) {
            applyRemoteText(message.text);
          }
          break;
        case 'command':
          if (message.command === 'resetCamera') {
            viewportRef.current?.resetCamera();
          } else if (message.command === 'fitCamera') {
            viewportRef.current?.fitCamera();
          } else if (message.command === 'export') {
            api.postMessage({ type: 'export', text: generateUrdf(stateRef.current.robot) });
          } else if (message.command === 'exportStlRobot') {
            exportRobotStl();
          } else if (message.command === 'exportStlLinks') {
            exportLinkStls();
          }
          break;
      }
    };
    window.addEventListener('message', handler);
    api.postMessage({ type: 'ready' });
    return () => window.removeEventListener('message', handler);
  }, [applyRemoteText]);

  // Push local model changes back to the document as canonical URDF.
  useEffect(() => {
    if (!initialized.current) {
      return;
    }
    if (liveXml !== lastDocText.current) {
      lastDocText.current = liveXml;
      api.postMessage({ type: 'edit', text: liveXml });
    }
  }, [liveXml]);

  const select = useCallback((selection: Selection) => {
    dispatch({ type: 'select', selection });
  }, []);

  const onSelectLink = useCallback(
    (linkId: string | null) => {
      select(linkId ? { kind: 'link', id: linkId } : { kind: 'none' });
    },
    [select]
  );

  const transformOrigin = useCallback(
    (origin: Origin, position: THREE.Vector3, quaternion: THREE.Quaternion): Origin => {
      const xyz = new THREE.Vector3(origin.xyz[0], origin.xyz[1], origin.xyz[2]);
      xyz.applyQuaternion(quaternion).add(position);
      const originQuat = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(origin.rpy[0], origin.rpy[1], origin.rpy[2], 'ZYX')
      );
      const combinedQuat = quaternion.clone().multiply(originQuat);
      const rpyEuler = new THREE.Euler().setFromQuaternion(combinedQuat, 'ZYX');
      return {
        xyz: [xyz.x, xyz.y, xyz.z],
        rpy: [rpyEuler.x, rpyEuler.y, rpyEuler.z]
      };
    },
    []
  );

  const gatherDescendantLinks = useCallback((robot: Robot, rootName: string): Set<string> => {
    const descendants = new Set<string>();
    const queue = [rootName];
    while (queue.length > 0) {
      const parent = queue.shift();
      if (!parent) {
        continue;
      }
      for (const joint of robot.joints) {
        if (joint.parent === parent && !descendants.has(joint.child)) {
          descendants.add(joint.child);
          queue.push(joint.child);
        }
      }
    }
    return descendants;
  }, []);

  const onTransformEnd = useCallback(
    (linkId: string, position: THREE.Vector3, quaternion: THREE.Quaternion) => {
      const robot = stateRef.current.robot;
      const link = robot.links.find((l) => l.id === linkId);
      if (!link) {
        return;
      }
      const joint = robot.joints.find((j) => j.child === link.name);
      if (joint) {
        const euler = new THREE.Euler().setFromQuaternion(quaternion, 'ZYX');
        const xyz: Vec3 = [position.x, position.y, position.z];
        const rpy: Vec3 = [euler.x, euler.y, euler.z];
        dispatch({
          type: 'updateJoint',
          id: joint.id,
          joint: { ...joint, origin: { xyz, rpy } }
        });
        return;
      }

      const nextLink = JSON.parse(JSON.stringify(link)) as typeof link;
      nextLink.visuals = nextLink.visuals.map((visual) => ({
        ...visual,
        origin: transformOrigin(visual.origin, position, quaternion)
      }));
      nextLink.collisions = nextLink.collisions.map((collision) => ({
        ...collision,
        origin: transformOrigin(collision.origin, position, quaternion)
      }));
      const descendants = gatherDescendantLinks(robot, link.name);
      const joints = robot.joints.map((j) =>
        j.parent === link.name || descendants.has(j.parent)
          ? { ...j, origin: transformOrigin(j.origin, position, quaternion) }
          : j
      );

      dispatch({
        type: 'setRobot',
        robot: {
          ...robot,
          links: robot.links.map((l) => (l.id === link.id ? nextLink : l)),
          joints
        },
        recordHistory: true
      });
    },
    [gatherDescendantLinks, transformOrigin]
  );

  const onXmlEdit = useCallback((text: string) => {
    lastDocText.current = text;
    api.postMessage({ type: 'edit', text });
    try {
      const robot = parseUrdf(text);
      setParseError(null);
      dispatch({ type: 'setRobot', robot, recordHistory: true });
      if (prevParseFailed.current || prevLinkCount.current === 0) {
        setTimeout(() => viewportRef.current?.fitCamera(), 50);
      }
      prevParseFailed.current = false;
      prevLinkCount.current = robot.links.length;
    } catch (err) {
      setParseError(err instanceof Error ? err.message : String(err));
      prevParseFailed.current = true;
    }
  }, []);

  const onExport = useCallback(() => {
    api.postMessage({ type: 'export', text: liveXml });
  }, [liveXml]);

  const exportRobotStl = useCallback(() => {
    const file = viewportRef.current?.exportRobotStl() ?? null;
    if (!file) {
      api.postMessage({
        type: 'error',
        message: 'No exportable geometry (mesh files may be unresolved).'
      });
      return;
    }
    api.postMessage({ type: 'exportStl', scope: 'robot', files: [file] });
  }, []);

  const exportLinkStls = useCallback(() => {
    const files = viewportRef.current?.exportLinkStls() ?? [];
    if (files.length === 0) {
      api.postMessage({
        type: 'error',
        message: 'No exportable link geometry (mesh files may be unresolved).'
      });
      return;
    }
    api.postMessage({ type: 'exportStl', scope: 'links', files });
  }, []);

  const canDelete = state.selection.kind !== 'none';

  const leftPanel = (
    <TreeView
      robot={state.robot}
      selection={state.selection}
      onSelectLink={(id) => select({ kind: 'link', id })}
      onSelectJoint={(id) => select({ kind: 'joint', id })}
    />
  );

  const centerPanel = (
    <Viewport
      ref={viewportRef}
      robot={state.robot}
      selectedLinkId={state.selection.kind === 'link' ? state.selection.id : null}
      options={options}
      transformMode={transformMode}
      measureActive={measureActive}
      onSelectLink={onSelectLink}
      onTransformEnd={onTransformEnd}
    />
  );

  const rightPanel = (
    <PropertyPanel
      robot={state.robot}
      selection={state.selection}
      onUpdateLink={(id, link) => dispatch({ type: 'updateLink', id, link })}
      onUpdateJoint={(id, joint) => dispatch({ type: 'updateJoint', id, joint })}
    />
  );

  const topArea = (
    <SplitPane
      direction="horizontal"
      initial={260}
      min={160}
      max={420}
      first={leftPanel}
      second={
        <SplitPane
          direction="horizontal"
          initial={window.innerWidth - 260 - 320}
          min={300}
          max={window.innerWidth - 260 - 220}
          first={centerPanel}
          second={rightPanel}
        />
      }
    />
  );

  return (
    <div className="app">
      <Toolbar
        onAddLink={(geometry) => dispatch({ type: 'addLink', geometry })}
        onAddJoint={() => dispatch({ type: 'addJoint' })}
        onDelete={() => dispatch({ type: 'deleteSelected' })}
        onUndo={() => dispatch({ type: 'undo' })}
        onRedo={() => dispatch({ type: 'redo' })}
        onExport={onExport}
        canUndo={state.past.length > 0}
        canRedo={state.future.length > 0}
        canDelete={canDelete}
        transformMode={transformMode}
        onTransformMode={setTransformMode}
        showGrid={options.showGrid}
        onToggleGrid={() => setOptions((o) => ({ ...o, showGrid: !o.showGrid }))}
        wireframe={options.wireframe}
        onToggleWireframe={() => setOptions((o) => ({ ...o, wireframe: !o.wireframe }))}
        showCollision={options.showCollision}
        onToggleCollision={() => setOptions((o) => ({ ...o, showCollision: !o.showCollision }))}
        showFrames={options.showFrames}
        onToggleFrames={() => setOptions((o) => ({ ...o, showFrames: !o.showFrames }))}
        measureActive={measureActive}
        onToggleMeasure={() => setMeasureActive((m) => !m)}
        onFit={() => viewportRef.current?.fitCamera()}
        onReset={() => viewportRef.current?.resetCamera()}
        onExportStlRobot={exportRobotStl}
        onExportStlLinks={exportLinkStls}
      />
      <div className="main">
        <SplitPane
          direction="vertical"
          initial={window.innerHeight - 260}
          min={240}
          max={window.innerHeight - 120}
          first={topArea}
          second={
            <XmlPanel xml={liveXml} issues={issues} parseError={parseError} onEdit={onXmlEdit} />
          }
        />
      </div>
    </div>
  );
}
