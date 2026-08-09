"use strict";
/**
 * Shared URDF data model. Used by both the extension host and the webview.
 * The model is a normalized, editable representation of a URDF robot.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.identityOrigin = identityOrigin;
exports.defaultInertial = defaultInertial;
exports.defaultLimit = defaultLimit;
function identityOrigin() {
    return { xyz: [0, 0, 0], rpy: [0, 0, 0] };
}
function defaultInertial() {
    return {
        origin: identityOrigin(),
        mass: 1,
        inertia: { ixx: 0.001, ixy: 0, ixz: 0, iyy: 0.001, iyz: 0, izz: 0.001 }
    };
}
function defaultLimit() {
    return { lower: -3.14, upper: 3.14, effort: 100, velocity: 3 };
}
