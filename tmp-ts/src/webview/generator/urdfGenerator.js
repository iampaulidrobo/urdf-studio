"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateUrdf = generateUrdf;
function n(value) {
    // Compact numeric formatting: trim trailing zeros, avoid "-0".
    if (Object.is(value, -0)) {
        value = 0;
    }
    const s = Number(value.toFixed(6)).toString();
    return s;
}
function vec(v) {
    return `${n(v[0])} ${n(v[1])} ${n(v[2])}`;
}
function basename(filename) {
    const separators = filename.replace(/\\/g, '/').split('/');
    return separators[separators.length - 1] ?? filename;
}
function esc(value) {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}
class Writer {
    constructor() {
        this.lines = [];
        this.depth = 0;
    }
    line(text) {
        this.lines.push('  '.repeat(this.depth) + text);
    }
    open(tag) {
        this.line(`<${tag}>`);
        this.depth += 1;
    }
    close(tag) {
        this.depth -= 1;
        this.line(`</${tag}>`);
    }
    selfClose(tag) {
        this.line(`<${tag}/>`);
    }
    toString() {
        return this.lines.join('\n');
    }
}
function writeOrigin(w, origin) {
    w.selfClose(`origin xyz="${vec(origin.xyz)}" rpy="${vec(origin.rpy)}"`);
}
function writeGeometry(w, geometry) {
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
function writeMaterial(w, material) {
    w.open(`material name="${esc(material.name)}"`);
    w.selfClose(`color rgba="${material.rgba.map(n).join(' ')}"`);
    w.close('material');
}
function writeVisual(w, visual) {
    const open = visual.name ? `visual name="${esc(visual.name)}"` : 'visual';
    w.open(open);
    writeOrigin(w, visual.origin);
    writeGeometry(w, visual.geometry);
    if (visual.material) {
        writeMaterial(w, visual.material);
    }
    w.close('visual');
}
function writeCollision(w, collision) {
    const open = collision.name ? `collision name="${esc(collision.name)}"` : 'collision';
    w.open(open);
    writeOrigin(w, collision.origin);
    writeGeometry(w, collision.geometry);
    w.close('collision');
}
function writeInertial(w, inertial) {
    w.open('inertial');
    writeOrigin(w, inertial.origin);
    w.selfClose(`mass value="${n(inertial.mass)}"`);
    const i = inertial.inertia;
    w.selfClose(`inertia ixx="${n(i.ixx)}" ixy="${n(i.ixy)}" ixz="${n(i.ixz)}" ` +
        `iyy="${n(i.iyy)}" iyz="${n(i.iyz)}" izz="${n(i.izz)}"`);
    w.close('inertial');
}
function writeLink(w, link) {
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
function writeJoint(w, joint) {
    w.open(`joint name="${esc(joint.name)}" type="${joint.type}"`);
    writeOrigin(w, joint.origin);
    w.selfClose(`parent link="${esc(joint.parent)}"`);
    w.selfClose(`child link="${esc(joint.child)}"`);
    if (joint.type !== 'fixed' && joint.type !== 'floating') {
        w.selfClose(`axis xyz="${vec(joint.axis)}"`);
    }
    if (joint.type === 'revolute' || joint.type === 'prismatic') {
        const l = joint.limit;
        w.selfClose(`limit lower="${n(l.lower)}" upper="${n(l.upper)}" ` +
            `effort="${n(l.effort)}" velocity="${n(l.velocity)}"`);
    }
    w.close('joint');
}
/** Serialize a {@link Robot} to a pretty-printed URDF XML string. */
function generateUrdf(robot) {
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
