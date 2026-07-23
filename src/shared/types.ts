/**
 * Shared URDF data model. Used by both the extension host and the webview.
 * The model is a normalized, editable representation of a URDF robot.
 */

export type Vec3 = [number, number, number];
export type Rgba = [number, number, number, number];

export interface Origin {
  xyz: Vec3;
  rpy: Vec3;
}

export type GeometryType = 'box' | 'cylinder' | 'sphere' | 'mesh';

export interface BoxGeometry {
  type: 'box';
  /** URDF box size = [length(x), width(y), height(z)] */
  size: Vec3;
}

export interface CylinderGeometry {
  type: 'cylinder';
  radius: number;
  length: number;
}

export interface SphereGeometry {
  type: 'sphere';
  radius: number;
}

export interface MeshGeometry {
  type: 'mesh';
  filename: string;
  scale: Vec3;
}

export type Geometry = BoxGeometry | CylinderGeometry | SphereGeometry | MeshGeometry;

export interface Material {
  name: string;
  rgba: Rgba;
}

export interface Visual {
  name?: string;
  origin: Origin;
  geometry: Geometry;
  material?: Material;
}

export interface Collision {
  name?: string;
  origin: Origin;
  geometry: Geometry;
}

export interface Inertia {
  ixx: number;
  ixy: number;
  ixz: number;
  iyy: number;
  iyz: number;
  izz: number;
}

export interface Inertial {
  origin: Origin;
  mass: number;
  inertia: Inertia;
}

export interface Link {
  id: string;
  name: string;
  visuals: Visual[];
  collisions: Collision[];
  inertial: Inertial;
}

export type JointType = 'fixed' | 'revolute' | 'continuous' | 'prismatic' | 'floating' | 'planar';

export interface JointLimit {
  lower: number;
  upper: number;
  effort: number;
  velocity: number;
}

export interface Joint {
  id: string;
  name: string;
  type: JointType;
  parent: string;
  child: string;
  origin: Origin;
  axis: Vec3;
  limit: JointLimit;
}

export interface Robot {
  name: string;
  links: Link[];
  joints: Joint[];
  materials: Material[];
}

export interface ValidationIssue {
  severity: 'error' | 'warning';
  message: string;
  targetId?: string;
}

export function identityOrigin(): Origin {
  return { xyz: [0, 0, 0], rpy: [0, 0, 0] };
}

export function defaultInertial(): Inertial {
  return {
    origin: identityOrigin(),
    mass: 1,
    inertia: { ixx: 0.001, ixy: 0, ixz: 0, iyy: 0.001, iyz: 0, izz: 0.001 }
  };
}

export function defaultLimit(): JointLimit {
  return { lower: -3.14, upper: 3.14, effort: 100, velocity: 3 };
}
