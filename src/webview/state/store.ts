import {
  Geometry,
  GeometryType,
  Joint,
  Link,
  Material,
  Robot,
  defaultInertial,
  defaultLimit,
  identityOrigin
} from '../../shared/types';

export type Selection =
  { kind: 'none' } | { kind: 'link'; id: string } | { kind: 'joint'; id: string };

export interface EditorState {
  robot: Robot;
  selection: Selection;
  past: Robot[];
  future: Robot[];
}

export type Action =
  | { type: 'setRobot'; robot: Robot; recordHistory?: boolean }
  | { type: 'select'; selection: Selection }
  | { type: 'addLink'; geometry: GeometryType }
  | { type: 'addJoint' }
  | { type: 'updateLink'; id: string; link: Link }
  | { type: 'updateJoint'; id: string; joint: Joint }
  | { type: 'updateMaterial'; index: number; material: Material }
  | { type: 'deleteSelected' }
  | { type: 'undo' }
  | { type: 'redo' };

const MAX_HISTORY = 100;
let counter = 0;

function uid(prefix: string): string {
  counter += 1;
  return `${prefix}_${Date.now().toString(36)}_${counter}`;
}

function uniqueName(base: string, existing: string[]): string {
  if (!existing.includes(base)) {
    return base;
  }
  let i = 1;
  while (existing.includes(`${base}_${i}`)) {
    i += 1;
  }
  return `${base}_${i}`;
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
      return { type: 'mesh', filename: 'package://my_robot/meshes/part.stl', scale: [1, 1, 1] };
  }
}

function makeLink(geometry: GeometryType, existingNames: string[]): Link {
  const name = uniqueName(`${geometry}_link`, existingNames);
  const geom = defaultGeometry(geometry);
  const material: Material = { name: `${name}_material`, rgba: [0.4, 0.6, 0.9, 1] };
  return {
    id: uid('link'),
    name,
    visuals: [
      {
        origin: identityOrigin(),
        geometry: geom,
        material
      }
    ],
    collisions: [
      {
        origin: identityOrigin(),
        geometry: JSON.parse(JSON.stringify(geom)) as Geometry
      }
    ],
    inertial: defaultInertial()
  };
}

function withHistory(state: EditorState, next: Robot): EditorState {
  return {
    ...state,
    past: [...state.past, state.robot].slice(-MAX_HISTORY),
    future: [],
    robot: next
  };
}

export function initialState(robot: Robot): EditorState {
  return { robot, selection: { kind: 'none' }, past: [], future: [] };
}

export function reducer(state: EditorState, action: Action): EditorState {
  switch (action.type) {
    case 'setRobot': {
      if (action.recordHistory) {
        return withHistory(state, action.robot);
      }
      return { ...state, robot: action.robot };
    }

    case 'select':
      return { ...state, selection: action.selection };

    case 'addLink': {
      const link = makeLink(
        action.geometry,
        state.robot.links.map((l) => l.name)
      );
      const links = [...state.robot.links, link];
      const joints = [...state.robot.joints];
      // Auto-attach to base_link (or first link) with a fixed joint.
      if (state.robot.links.length > 0) {
        const parent = state.robot.links[0].name;
        joints.push({
          id: uid('joint'),
          name: uniqueName(
            `${link.name}_joint`,
            state.robot.joints.map((j) => j.name)
          ),
          type: 'fixed',
          parent,
          child: link.name,
          origin: { xyz: [0, 0, 0.3], rpy: [0, 0, 0] },
          axis: [1, 0, 0],
          limit: defaultLimit()
        });
      }
      const next = { ...state.robot, links, joints };
      return {
        ...withHistory(state, next),
        selection: { kind: 'link', id: link.id }
      };
    }

    case 'addJoint': {
      if (state.robot.links.length < 2) {
        return state;
      }
      const joint: Joint = {
        id: uid('joint'),
        name: uniqueName(
          'joint',
          state.robot.joints.map((j) => j.name)
        ),
        type: 'revolute',
        parent: state.robot.links[0].name,
        child: state.robot.links[state.robot.links.length - 1].name,
        origin: identityOrigin(),
        axis: [0, 0, 1],
        limit: defaultLimit()
      };
      const next = { ...state.robot, joints: [...state.robot.joints, joint] };
      return { ...withHistory(state, next), selection: { kind: 'joint', id: joint.id } };
    }

    case 'updateLink': {
      const links = state.robot.links.map((l) => (l.id === action.id ? action.link : l));
      return withHistory(state, { ...state.robot, links });
    }

    case 'updateJoint': {
      const joints = state.robot.joints.map((j) => (j.id === action.id ? action.joint : j));
      return withHistory(state, { ...state.robot, joints });
    }

    case 'updateMaterial': {
      const materials = state.robot.materials.map((m, i) =>
        i === action.index ? action.material : m
      );
      return withHistory(state, { ...state.robot, materials });
    }

    case 'deleteSelected': {
      if (state.selection.kind === 'link') {
        const id = state.selection.id;
        const target = state.robot.links.find((l) => l.id === id);
        if (!target) {
          return state;
        }
        const links = state.robot.links.filter((l) => l.id !== id);
        const joints = state.robot.joints.filter(
          (j) => j.parent !== target.name && j.child !== target.name
        );
        return {
          ...withHistory(state, { ...state.robot, links, joints }),
          selection: { kind: 'none' }
        };
      }
      if (state.selection.kind === 'joint') {
        const id = state.selection.id;
        const joints = state.robot.joints.filter((j) => j.id !== id);
        return {
          ...withHistory(state, { ...state.robot, joints }),
          selection: { kind: 'none' }
        };
      }
      return state;
    }

    case 'undo': {
      if (state.past.length === 0) {
        return state;
      }
      const previous = state.past[state.past.length - 1];
      return {
        ...state,
        robot: previous,
        past: state.past.slice(0, -1),
        future: [state.robot, ...state.future].slice(0, MAX_HISTORY)
      };
    }

    case 'redo': {
      if (state.future.length === 0) {
        return state;
      }
      const next = state.future[0];
      return {
        ...state,
        robot: next,
        past: [...state.past, state.robot].slice(-MAX_HISTORY),
        future: state.future.slice(1)
      };
    }

    default:
      return state;
  }
}
