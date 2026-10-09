import { GeometryType } from '../../shared/types';
import { TransformMode } from '../three/SceneManager';

interface ToolbarProps {
  onAddLink: (geometry: GeometryType) => void;
  onAddJoint: () => void;
  onDelete: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onExport: () => void;
  canUndo: boolean;
  canRedo: boolean;
  canDelete: boolean;
  transformMode: TransformMode;
  onTransformMode: (mode: TransformMode) => void;
  showGrid: boolean;
  onToggleGrid: () => void;
  wireframe: boolean;
  onToggleWireframe: () => void;
  showCollision: boolean;
  onToggleCollision: () => void;
  showFrames: boolean;
  onToggleFrames: () => void;
  measureActive: boolean;
  onToggleMeasure: () => void;
  onFit: () => void;
  onReset: () => void;
  onExportStlRobot: () => void;
  onExportStlLinks: () => void;
}

export function Toolbar(props: ToolbarProps): JSX.Element {
  return (
    <div className="toolbar">
      <div className="toolbar-group">
        <button onClick={() => props.onAddLink('box')} title="Add box link">
          + Box
        </button>
        <button onClick={() => props.onAddLink('cylinder')} title="Add cylinder link">
          + Cylinder
        </button>
        <button onClick={() => props.onAddLink('sphere')} title="Add sphere link">
          + Sphere
        </button>
        <button onClick={() => props.onAddLink('mesh')} title="Add mesh link">
          + Mesh
        </button>
        <button onClick={props.onAddJoint} title="Add joint">
          + Joint
        </button>
      </div>

      <div className="toolbar-group">
        <button onClick={props.onDelete} disabled={!props.canDelete} title="Delete selected">
          Delete
        </button>
        <button onClick={props.onUndo} disabled={!props.canUndo} title="Undo">
          Undo
        </button>
        <button onClick={props.onRedo} disabled={!props.canRedo} title="Redo">
          Redo
        </button>
      </div>

      <div className="toolbar-group">
        <button
          className={props.transformMode === 'translate' ? 'active' : ''}
          onClick={() => props.onTransformMode('translate')}
        >
          Move
        </button>
        <button
          className={props.transformMode === 'rotate' ? 'active' : ''}
          onClick={() => props.onTransformMode('rotate')}
        >
          Rotate
        </button>
        <button
          className={props.transformMode === 'scale' ? 'active' : ''}
          onClick={() => props.onTransformMode('scale')}
        >
          Scale
        </button>
      </div>

      <div className="toolbar-group">
        <button className={props.showGrid ? 'active' : ''} onClick={props.onToggleGrid}>
          Grid
        </button>
        <button className={props.wireframe ? 'active' : ''} onClick={props.onToggleWireframe}>
          Wireframe
        </button>
        <button className={props.showCollision ? 'active' : ''} onClick={props.onToggleCollision}>
          Collision
        </button>
        <button
          className={props.showFrames ? 'active' : ''}
          onClick={props.onToggleFrames}
          title="Show a coordinate-axes gizmo at every link frame (TF-style)"
        >
          Frames
        </button>
        <button
          className={props.measureActive ? 'active' : ''}
          onClick={props.onToggleMeasure}
          title="Click two link frames to measure the distance between them"
        >
          Measure
        </button>
        <button onClick={props.onFit}>Fit</button>
        <button onClick={props.onReset}>Reset Cam</button>
      </div>

      <div className="toolbar-group toolbar-right">
        <button onClick={props.onExportStlRobot} title="Export whole robot as a single STL">
          STL
        </button>
        <button onClick={props.onExportStlLinks} title="Export one STL per link">
          STL / link
        </button>
        <button className="primary" onClick={props.onExport} title="Export URDF">
          Export
        </button>
      </div>
    </div>
  );
}
