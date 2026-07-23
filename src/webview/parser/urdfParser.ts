import { XMLParser } from 'fast-xml-parser';
import {
  Collision,
  Geometry,
  Inertial,
  Joint,
  JointType,
  Link,
  Material,
  Origin,
  Robot,
  Vec3,
  defaultInertial,
  defaultLimit,
  identityOrigin
} from '../../shared/types';

let idCounter = 0;
function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter}`;
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  allowBooleanAttributes: true,
  parseAttributeValue: false,
  trimValues: true
});

type XmlNode = Record<string, unknown>;

/** Normalize a possibly-single / possibly-array XML child into an array of nodes. */
function nodeArray(value: unknown): XmlNode[] {
  if (value === undefined || value === null) {
    return [];
  }
  const arr = Array.isArray(value) ? value : [value];
  return arr.filter((v): v is XmlNode => typeof v === 'object' && v !== null);
}

function parseVec3(value: string | undefined, fallback: Vec3): Vec3 {
  if (!value) {
    return [...fallback] as Vec3;
  }
  const parts = value.trim().split(/\s+/).map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return [...fallback] as Vec3;
  }
  return [parts[0], parts[1], parts[2]];
}

function num(value: string | undefined, fallback: number): number {
  if (value === undefined) {
    return fallback;
  }
  const n = Number(value);
  return Number.isNaN(n) ? fallback : n;
}

function parseOrigin(node: Record<string, unknown> | undefined): Origin {
  if (!node) {
    return identityOrigin();
  }
  return {
    xyz: parseVec3(node['@_xyz'] as string, [0, 0, 0]),
    rpy: parseVec3(node['@_rpy'] as string, [0, 0, 0])
  };
}

function parseGeometry(node: Record<string, unknown> | undefined): Geometry {
  if (!node) {
    return { type: 'box', size: [0.1, 0.1, 0.1] };
  }
  if (node.box) {
    const box = node.box as Record<string, string>;
    return { type: 'box', size: parseVec3(box['@_size'], [0.1, 0.1, 0.1]) };
  }
  if (node.cylinder) {
    const cyl = node.cylinder as Record<string, string>;
    return {
      type: 'cylinder',
      radius: num(cyl['@_radius'], 0.1),
      length: num(cyl['@_length'], 0.2)
    };
  }
  if (node.sphere) {
    const sph = node.sphere as Record<string, string>;
    return { type: 'sphere', radius: num(sph['@_radius'], 0.1) };
  }
  if (node.mesh) {
    const mesh = node.mesh as Record<string, string>;
    return {
      type: 'mesh',
      filename: mesh['@_filename'] ?? '',
      scale: parseVec3(mesh['@_scale'], [1, 1, 1])
    };
  }
  return { type: 'box', size: [0.1, 0.1, 0.1] };
}

function parseMaterials(robotNode: Record<string, unknown>): Material[] {
  const materials: Material[] = [];
  for (const mat of nodeArray(robotNode.material)) {
    const name = (mat['@_name'] as string) ?? 'material';
    const color = mat.color as Record<string, string> | undefined;
    const rgba = parseVec3(color?.['@_rgba'], [0.6, 0.6, 0.6]);
    materials.push({
      name,
      rgba: [rgba[0], rgba[1], rgba[2], num(color?.['@_rgba']?.split(/\s+/)[3], 1)]
    });
  }
  return materials;
}

function resolveMaterial(
  node: Record<string, unknown> | undefined,
  globals: Material[]
): Material | undefined {
  if (!node) {
    return undefined;
  }
  const name = node['@_name'] as string | undefined;
  const color = node.color as Record<string, string> | undefined;
  if (color?.['@_rgba']) {
    const rgba = parseVec3(color['@_rgba'], [0.6, 0.6, 0.6]);
    const alpha = num(color['@_rgba'].split(/\s+/)[3], 1);
    return { name: name ?? 'material', rgba: [rgba[0], rgba[1], rgba[2], alpha] };
  }
  if (name) {
    const found = globals.find((m) => m.name === name);
    if (found) {
      return { ...found, rgba: [...found.rgba] };
    }
    return { name, rgba: [0.6, 0.6, 0.6, 1] };
  }
  return undefined;
}

function parseInertial(node: Record<string, unknown> | undefined): Inertial {
  if (!node) {
    return defaultInertial();
  }
  const mass = node.mass as Record<string, string> | undefined;
  const inertia = node.inertia as Record<string, string> | undefined;
  return {
    origin: parseOrigin(node.origin as Record<string, unknown>),
    mass: num(mass?.['@_value'], 1),
    inertia: {
      ixx: num(inertia?.['@_ixx'], 0.001),
      ixy: num(inertia?.['@_ixy'], 0),
      ixz: num(inertia?.['@_ixz'], 0),
      iyy: num(inertia?.['@_iyy'], 0.001),
      iyz: num(inertia?.['@_iyz'], 0),
      izz: num(inertia?.['@_izz'], 0.001)
    }
  };
}

function parseLink(node: Record<string, unknown>, globals: Material[]): Link {
  const name = (node['@_name'] as string) ?? 'link';
  const visuals = nodeArray(node.visual).map((v) => ({
    name: v['@_name'] as string | undefined,
    origin: parseOrigin(v.origin as Record<string, unknown>),
    geometry: parseGeometry(v.geometry as Record<string, unknown>),
    material: resolveMaterial(v.material as Record<string, unknown>, globals)
  }));
  const collisions: Collision[] = nodeArray(node.collision).map((c) => ({
    name: c['@_name'] as string | undefined,
    origin: parseOrigin(c.origin as Record<string, unknown>),
    geometry: parseGeometry(c.geometry as Record<string, unknown>)
  }));
  return {
    id: nextId('link'),
    name,
    visuals,
    collisions,
    inertial: parseInertial(node.inertial as Record<string, unknown>)
  };
}

function parseJoint(node: Record<string, unknown>): Joint {
  const parent = node.parent as Record<string, string> | undefined;
  const child = node.child as Record<string, string> | undefined;
  const axis = node.axis as Record<string, string> | undefined;
  const limit = node.limit as Record<string, string> | undefined;
  const base = defaultLimit();
  return {
    id: nextId('joint'),
    name: (node['@_name'] as string) ?? 'joint',
    type: ((node['@_type'] as string) ?? 'fixed') as JointType,
    parent: parent?.['@_link'] ?? '',
    child: child?.['@_link'] ?? '',
    origin: parseOrigin(node.origin as Record<string, unknown>),
    axis: parseVec3(axis?.['@_xyz'], [1, 0, 0]),
    limit: {
      lower: num(limit?.['@_lower'], base.lower),
      upper: num(limit?.['@_upper'], base.upper),
      effort: num(limit?.['@_effort'], base.effort),
      velocity: num(limit?.['@_velocity'], base.velocity)
    }
  };
}

/**
 * Parse a URDF XML string into a normalized {@link Robot}. Throws on malformed
 * XML so the caller can surface a validation error.
 */
export function parseUrdf(xml: string): Robot {
  const doc = parser.parse(xml) as Record<string, unknown>;
  const robotNode = doc.robot as Record<string, unknown> | undefined;
  if (!robotNode) {
    throw new Error('No <robot> element found in URDF.');
  }
  const materials = parseMaterials(robotNode);
  const links = nodeArray(robotNode.link).map((l) => parseLink(l, materials));
  const joints = nodeArray(robotNode.joint).map(parseJoint);
  return {
    name: (robotNode['@_name'] as string) ?? 'robot',
    links,
    joints,
    materials
  };
}
