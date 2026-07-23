import { Geometry, GeometryType, Joint, JointType, Link, Robot, Vec3 } from '../../shared/types';
import { Selection } from '../state/store';
import { ColorField, NumberField, SelectField, TextField, Vec3Field } from './fields';

interface PropertyPanelProps {
  robot: Robot;
  selection: Selection;
  onUpdateLink: (id: string, link: Link) => void;
  onUpdateJoint: (id: string, joint: Joint) => void;
}

const JOINT_TYPES: readonly JointType[] = [
  'fixed',
  'revolute',
  'continuous',
  'prismatic',
  'floating',
  'planar'
];

const GEOMETRY_TYPES: readonly GeometryType[] = ['box', 'cylinder', 'sphere', 'mesh'];

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function defaultGeometry(type: GeometryType): Geometry {
  switch (type) {
    case 'box':
      return { type: 'box', size: [0.2, 0.2, 0.2] };
    case 'cylinder':
      return { type: 'cylinder', radius: 0.1, length: 0.3 };
    case 'sphere':
      return { type: 'sphere', radius: 0.15 };
    case 'mesh':
      return { type: 'mesh', filename: '', scale: [1, 1, 1] };
  }
}

function GeometryEditor({
  geometry,
  onChange
}: {
  geometry: Geometry;
  onChange: (g: Geometry) => void;
}): JSX.Element {
  return (
    <div className="subsection">
      <SelectField
        label="Type"
        value={geometry.type}
        options={GEOMETRY_TYPES}
        onChange={(t) => onChange(defaultGeometry(t))}
      />
      {geometry.type === 'box' && (
        <Vec3Field
          label="Size (L W H)"
          value={geometry.size}
          onChange={(size) => onChange({ ...geometry, size })}
        />
      )}
      {geometry.type === 'cylinder' && (
        <>
          <NumberField
            label="Radius"
            value={geometry.radius}
            onChange={(radius) => onChange({ ...geometry, radius })}
          />
          <NumberField
            label="Length"
            value={geometry.length}
            onChange={(length) => onChange({ ...geometry, length })}
          />
        </>
      )}
      {geometry.type === 'sphere' && (
        <NumberField
          label="Radius"
          value={geometry.radius}
          onChange={(radius) => onChange({ ...geometry, radius })}
        />
      )}
      {geometry.type === 'mesh' && (
        <>
          <TextField
            label="Filename"
            value={geometry.filename}
            onChange={(filename) => onChange({ ...geometry, filename })}
          />
          <Vec3Field
            label="Scale"
            value={geometry.scale}
            onChange={(scale) => onChange({ ...geometry, scale })}
          />
        </>
      )}
    </div>
  );
}

function LinkEditor({
  link,
  onChange
}: {
  link: Link;
  onChange: (link: Link) => void;
}): JSX.Element {
  const visual = link.visuals[0];
  const collision = link.collisions[0];
  return (
    <div className="properties">
      <TextField label="Name" value={link.name} onChange={(name) => onChange({ ...link, name })} />

      {visual && (
        <fieldset>
          <legend>Visual</legend>
          <Vec3Field
            label="Origin XYZ"
            value={visual.origin.xyz}
            onChange={(xyz) => {
              const next = clone(link);
              next.visuals[0].origin.xyz = xyz;
              onChange(next);
            }}
          />
          <Vec3Field
            label="Origin RPY"
            value={visual.origin.rpy}
            onChange={(rpy) => {
              const next = clone(link);
              next.visuals[0].origin.rpy = rpy;
              onChange(next);
            }}
          />
          <GeometryEditor
            geometry={visual.geometry}
            onChange={(geometry) => {
              const next = clone(link);
              next.visuals[0].geometry = geometry;
              onChange(next);
            }}
          />
          {visual.material && (
            <>
              <TextField
                label="Material"
                value={visual.material.name}
                onChange={(name) => {
                  const next = clone(link);
                  if (next.visuals[0].material) {
                    next.visuals[0].material.name = name;
                  }
                  onChange(next);
                }}
              />
              <ColorField
                label="RGBA"
                rgba={visual.material.rgba}
                onChange={(rgba) => {
                  const next = clone(link);
                  if (next.visuals[0].material) {
                    next.visuals[0].material.rgba = rgba;
                  }
                  onChange(next);
                }}
              />
            </>
          )}
        </fieldset>
      )}

      {collision && (
        <fieldset>
          <legend>Collision</legend>
          <Vec3Field
            label="Origin XYZ"
            value={collision.origin.xyz}
            onChange={(xyz) => {
              const next = clone(link);
              next.collisions[0].origin.xyz = xyz;
              onChange(next);
            }}
          />
          <GeometryEditor
            geometry={collision.geometry}
            onChange={(geometry) => {
              const next = clone(link);
              next.collisions[0].geometry = geometry;
              onChange(next);
            }}
          />
        </fieldset>
      )}

      <fieldset>
        <legend>Inertial</legend>
        <NumberField
          label="Mass"
          value={link.inertial.mass}
          onChange={(mass) => {
            const next = clone(link);
            next.inertial.mass = mass;
            onChange(next);
          }}
        />
        <Vec3Field
          label="Origin XYZ"
          value={link.inertial.origin.xyz}
          onChange={(xyz) => {
            const next = clone(link);
            next.inertial.origin.xyz = xyz;
            onChange(next);
          }}
        />
        <div className="grid2">
          {(['ixx', 'iyy', 'izz', 'ixy', 'ixz', 'iyz'] as const).map((key) => (
            <NumberField
              key={key}
              label={key}
              step={0.0001}
              value={link.inertial.inertia[key]}
              onChange={(v) => {
                const next = clone(link);
                next.inertial.inertia[key] = v;
                onChange(next);
              }}
            />
          ))}
        </div>
      </fieldset>
    </div>
  );
}

function JointEditor({
  joint,
  linkNames,
  onChange
}: {
  joint: Joint;
  linkNames: string[];
  onChange: (joint: Joint) => void;
}): JSX.Element {
  const showAxis = joint.type !== 'fixed' && joint.type !== 'floating';
  const showLimit = joint.type === 'revolute' || joint.type === 'prismatic';
  return (
    <div className="properties">
      <TextField
        label="Name"
        value={joint.name}
        onChange={(name) => onChange({ ...joint, name })}
      />
      <SelectField
        label="Type"
        value={joint.type}
        options={JOINT_TYPES}
        onChange={(type) => onChange({ ...joint, type })}
      />
      <SelectField
        label="Parent"
        value={joint.parent}
        options={linkNames.length ? linkNames : ['']}
        onChange={(parent) => onChange({ ...joint, parent })}
      />
      <SelectField
        label="Child"
        value={joint.child}
        options={linkNames.length ? linkNames : ['']}
        onChange={(child) => onChange({ ...joint, child })}
      />
      <fieldset>
        <legend>Origin</legend>
        <Vec3Field
          label="XYZ"
          value={joint.origin.xyz}
          onChange={(xyz) => onChange({ ...joint, origin: { ...joint.origin, xyz } })}
        />
        <Vec3Field
          label="RPY"
          value={joint.origin.rpy}
          onChange={(rpy) => onChange({ ...joint, origin: { ...joint.origin, rpy } })}
        />
      </fieldset>
      {showAxis && (
        <Vec3Field
          label="Axis"
          step={1}
          value={joint.axis}
          onChange={(axis: Vec3) => onChange({ ...joint, axis })}
        />
      )}
      {showLimit && (
        <fieldset>
          <legend>Limits</legend>
          <div className="grid2">
            <NumberField
              label="Lower"
              value={joint.limit.lower}
              onChange={(lower) => onChange({ ...joint, limit: { ...joint.limit, lower } })}
            />
            <NumberField
              label="Upper"
              value={joint.limit.upper}
              onChange={(upper) => onChange({ ...joint, limit: { ...joint.limit, upper } })}
            />
            <NumberField
              label="Effort"
              step={1}
              value={joint.limit.effort}
              onChange={(effort) => onChange({ ...joint, limit: { ...joint.limit, effort } })}
            />
            <NumberField
              label="Velocity"
              step={0.1}
              value={joint.limit.velocity}
              onChange={(velocity) => onChange({ ...joint, limit: { ...joint.limit, velocity } })}
            />
          </div>
        </fieldset>
      )}
    </div>
  );
}

export function PropertyPanel(props: PropertyPanelProps): JSX.Element {
  const { robot, selection } = props;
  const linkNames = robot.links.map((l) => l.name);

  let content: JSX.Element;
  if (selection.kind === 'link') {
    const link = robot.links.find((l) => l.id === selection.id);
    content = link ? (
      <LinkEditor link={link} onChange={(l) => props.onUpdateLink(link.id, l)} />
    ) : (
      <div className="empty">Link not found.</div>
    );
  } else if (selection.kind === 'joint') {
    const joint = robot.joints.find((j) => j.id === selection.id);
    content = joint ? (
      <JointEditor
        joint={joint}
        linkNames={linkNames}
        onChange={(j) => props.onUpdateJoint(joint.id, j)}
      />
    ) : (
      <div className="empty">Joint not found.</div>
    );
  } else {
    content = <div className="empty">Select a link or joint to edit its properties.</div>;
  }

  return (
    <div className="panel property-panel">
      <div className="panel-header">Properties</div>
      <div className="panel-body">{content}</div>
    </div>
  );
}
