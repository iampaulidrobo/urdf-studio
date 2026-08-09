"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseUrdf = parseUrdf;
const fast_xml_parser_1 = require("fast-xml-parser");
const types_1 = require("../../shared/types");
let idCounter = 0;
function nextId(prefix) {
    idCounter += 1;
    return `${prefix}_${Date.now().toString(36)}_${idCounter}`;
}
const parser = new fast_xml_parser_1.XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    allowBooleanAttributes: true,
    parseAttributeValue: false,
    trimValues: true
});
/** Normalize a possibly-single / possibly-array XML child into an array of nodes. */
function nodeArray(value) {
    if (value === undefined || value === null) {
        return [];
    }
    const arr = Array.isArray(value) ? value : [value];
    return arr.filter((v) => typeof v === 'object' && v !== null);
}
function parseVec3(value, fallback) {
    if (!value) {
        return [...fallback];
    }
    const parts = value.trim().split(/\s+/).map(Number);
    if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
        return [...fallback];
    }
    return [parts[0], parts[1], parts[2]];
}
function num(value, fallback) {
    if (value === undefined) {
        return fallback;
    }
    const n = Number(value);
    return Number.isNaN(n) ? fallback : n;
}
function parseOrigin(node) {
    if (!node) {
        return (0, types_1.identityOrigin)();
    }
    return {
        xyz: parseVec3(node['@_xyz'], [0, 0, 0]),
        rpy: parseVec3(node['@_rpy'], [0, 0, 0])
    };
}
function parseGeometry(node) {
    if (!node) {
        return { type: 'box', size: [0.1, 0.1, 0.1] };
    }
    if (node.box) {
        const box = node.box;
        return { type: 'box', size: parseVec3(box['@_size'], [0.1, 0.1, 0.1]) };
    }
    if (node.cylinder) {
        const cyl = node.cylinder;
        return {
            type: 'cylinder',
            radius: num(cyl['@_radius'], 0.1),
            length: num(cyl['@_length'], 0.2)
        };
    }
    if (node.sphere) {
        const sph = node.sphere;
        return { type: 'sphere', radius: num(sph['@_radius'], 0.1) };
    }
    if (node.mesh) {
        const mesh = node.mesh;
        return {
            type: 'mesh',
            filename: mesh['@_filename'] ?? '',
            scale: parseVec3(mesh['@_scale'], [1, 1, 1])
        };
    }
    return { type: 'box', size: [0.1, 0.1, 0.1] };
}
function parseMaterials(robotNode) {
    const materials = [];
    for (const mat of nodeArray(robotNode.material)) {
        const name = mat['@_name'] ?? 'material';
        const color = mat.color;
        const rgba = parseVec3(color?.['@_rgba'], [0.6, 0.6, 0.6]);
        materials.push({
            name,
            rgba: [rgba[0], rgba[1], rgba[2], num(color?.['@_rgba']?.split(/\s+/)[3], 1)]
        });
    }
    return materials;
}
function resolveMaterial(node, globals) {
    if (!node) {
        return undefined;
    }
    const name = node['@_name'];
    const color = node.color;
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
function parseInertial(node) {
    if (!node) {
        return (0, types_1.defaultInertial)();
    }
    const mass = node.mass;
    const inertia = node.inertia;
    return {
        origin: parseOrigin(node.origin),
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
function parseLink(node, globals) {
    const name = node['@_name'] ?? 'link';
    const visuals = nodeArray(node.visual).map((v) => ({
        name: v['@_name'],
        origin: parseOrigin(v.origin),
        geometry: parseGeometry(v.geometry),
        material: resolveMaterial(v.material, globals)
    }));
    const collisions = nodeArray(node.collision).map((c) => ({
        name: c['@_name'],
        origin: parseOrigin(c.origin),
        geometry: parseGeometry(c.geometry)
    }));
    return {
        id: nextId('link'),
        name,
        visuals,
        collisions,
        inertial: parseInertial(node.inertial)
    };
}
function parseJoint(node) {
    const parent = node.parent;
    const child = node.child;
    const axis = node.axis;
    const limit = node.limit;
    const base = (0, types_1.defaultLimit)();
    return {
        id: nextId('joint'),
        name: node['@_name'] ?? 'joint',
        type: (node['@_type'] ?? 'fixed'),
        parent: parent?.['@_link'] ?? '',
        child: child?.['@_link'] ?? '',
        origin: parseOrigin(node.origin),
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
function parseUrdf(xml) {
    const doc = parser.parse(xml);
    const robotNode = doc.robot;
    if (!robotNode) {
        throw new Error('No <robot> element found in URDF.');
    }
    const materials = parseMaterials(robotNode);
    const links = nodeArray(robotNode.link).map((l) => parseLink(l, materials));
    const joints = nodeArray(robotNode.joint).map(parseJoint);
    return {
        name: robotNode['@_name'] ?? 'robot',
        links,
        joints,
        materials
    };
}
