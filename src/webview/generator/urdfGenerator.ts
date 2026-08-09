import {
  Collision,
  Geometry,
  Inertial,
  Joint,
  Link,
  Material,
  Origin,
  Robot,
  Vec3,
  Visual
} from '../../shared/types';

function n(value: number): string {
  // Compact numeric formatting: trim trailing zeros, avoid "-0".
  if (Object.is(value, -0)) {
    value = 0;
  }
  const s = Number(value.toFixed(6)).toString();
  return s;
}

function vec(v: Vec3): string {
  return `${n(v[0])} ${n(v[1])} ${n(v[2])}`;
}

function basename(filename: string): string {
  const separators = filename.replace(/\\/g, '/').split('/');
  return separators[separators.length - 1] ?? filename;
}

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

class Writer {
  private lines: string[] = [];
  private depth = 0;

  line(text: string): void {
    this.lines.push('  '.repeat(this.depth) + text);
  }

  open(tag: string): void {
    this.line(`<${tag}>`);
    this.depth += 1;
  }

  close(tag: string): void {
    this.depth -= 1;
    this.line(`</${tag}>`);
  }

  selfClose(tag: string): void {
    this.line(`<${tag}/>`);
  }

  toString(): string {
    return this.lines.join('\n');
  }
}

function writeOrigin(w: Writer, origin: Origin): void {
  w.selfClose(`origin xyz="${vec(origin.xyz)}" rpy="${vec(origin.rpy)}"`);
}

function writeGeometry(w: Writer, geometry: Geometry): void {
  w.open('geometry');
  switch (geometry.type) {
    case 'box':
      w.selfClose(`box size="${vec(geometry.size)}"`);
      break;
    case 'cylinder':
      w.selfClose(`cylinder radius="${n(geometry.radius)}" length="${n(geometry.length)}"`);
      break;
    case 'sphere':
      w.selfClose(`sphere radius="${n(geometry.radius)}"`);
      break;
    case 'mesh':
      w.selfClose(`mesh filename="${esc(basename(geometry.filename))}" scale="${vec(geometry.scale)}"`);
      break;
  }
  w.close('geometry');
}

function writeMaterial(w: Writer, material: Material): void {
  w.open(`material name="${esc(material.name)}"`);
  w.selfClose(`color rgba="${material.rgba.map(n).join(' ')}"`);
  w.close('material');
}

function writeVisual(w: Writer, visual: Visual): void {
  const open = visual.name ? `visual name="${esc(visual.name)}"` : 'visual';
  w.open(open);
  writeOrigin(w, visual.origin);
  writeGeometry(w, visual.geometry);
  if (visual.material) {
    writeMaterial(w, visual.material);
  }
  w.close('visual');
}

function writeCollision(w: Writer, collision: Collision): void {
  const open = collision.name ? `collision name="${esc(collision.name)}"` : 'collision';
  w.open(open);
  writeOrigin(w, collision.origin);
  writeGeometry(w, collision.geometry);
  w.close('collision');
}

function writeInertial(w: Writer, inertial: Inertial): void {
  w.open('inertial');
  writeOrigin(w, inertial.origin);
  w.selfClose(`mass value="${n(inertial.mass)}"`);
  const i = inertial.inertia;
  w.selfClose(
    `inertia ixx="${n(i.ixx)}" ixy="${n(i.ixy)}" ixz="${n(i.ixz)}" ` +
      `iyy="${n(i.iyy)}" iyz="${n(i.iyz)}" izz="${n(i.izz)}"`
  );
  w.close('inertial');
}

function writeLink(w: Writer, link: Link): void {
  w.open(`link name="${esc(link.name)}"`);
  for (const visual of link.visuals) {
    writeVisual(w, visual);
  }
  for (const collision of link.collisions) {
    writeCollision(w, collision);
  }
  writeInertial(w, link.inertial);
  w.close('link');
}

function writeJoint(w: Writer, joint: Joint): void {
  w.open(`joint name="${esc(joint.name)}" type="${joint.type}"`);
  writeOrigin(w, joint.origin);
  w.selfClose(`parent link="${esc(joint.parent)}"`);
  w.selfClose(`child link="${esc(joint.child)}"`);
  if (joint.type !== 'fixed' && joint.type !== 'floating') {
    w.selfClose(`axis xyz="${vec(joint.axis)}"`);
  }
  if (joint.type === 'revolute' || joint.type === 'prismatic') {
    const l = joint.limit;
    w.selfClose(
      `limit lower="${n(l.lower)}" upper="${n(l.upper)}" ` +
        `effort="${n(l.effort)}" velocity="${n(l.velocity)}"`
    );
  }
  w.close('joint');
}

/** Serialize a {@link Robot} to a pretty-printed URDF XML string. */
export function generateUrdf(robot: Robot): string {
  const w = new Writer();
  w.line('<?xml version="1.0"?>');
  w.open(`robot name="${esc(robot.name)}"`);
  for (const material of robot.materials) {
    writeMaterial(w, material);
  }
  for (const link of robot.links) {
    writeLink(w, link);
  }
  for (const joint of robot.joints) {
    writeJoint(w, joint);
  }
  w.close('robot');
  return w.toString() + '\n';
}
