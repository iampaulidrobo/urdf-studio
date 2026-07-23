import { Robot, ValidationIssue } from '../../shared/types';

/**
 * Validate a robot model, returning errors and warnings for common URDF issues.
 */
export function validateRobot(robot: Robot): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const linkNames = new Set<string>();

  for (const link of robot.links) {
    if (linkNames.has(link.name)) {
      issues.push({
        severity: 'error',
        message: `Duplicate link name "${link.name}".`,
        targetId: link.id
      });
    }
    linkNames.add(link.name);

    if (link.inertial.mass < 0) {
      issues.push({
        severity: 'error',
        message: `Link "${link.name}" has negative mass.`,
        targetId: link.id
      });
    }

    for (const visual of link.visuals) {
      if (visual.geometry.type === 'mesh' && visual.geometry.filename.trim() === '') {
        issues.push({
          severity: 'warning',
          message: `Link "${link.name}" has a mesh visual with no filename.`,
          targetId: link.id
        });
      }
    }
  }

  const jointNames = new Set<string>();
  for (const joint of robot.joints) {
    if (jointNames.has(joint.name)) {
      issues.push({
        severity: 'error',
        message: `Duplicate joint name "${joint.name}".`,
        targetId: joint.id
      });
    }
    jointNames.add(joint.name);

    if (!joint.parent) {
      issues.push({
        severity: 'error',
        message: `Joint "${joint.name}" is missing a parent link.`,
        targetId: joint.id
      });
    } else if (!linkNames.has(joint.parent)) {
      issues.push({
        severity: 'error',
        message: `Joint "${joint.name}" references unknown parent "${joint.parent}".`,
        targetId: joint.id
      });
    }

    if (!joint.child) {
      issues.push({
        severity: 'error',
        message: `Joint "${joint.name}" is missing a child link.`,
        targetId: joint.id
      });
    } else if (!linkNames.has(joint.child)) {
      issues.push({
        severity: 'error',
        message: `Joint "${joint.name}" references unknown child "${joint.child}".`,
        targetId: joint.id
      });
    }

    if (joint.parent && joint.parent === joint.child) {
      issues.push({
        severity: 'error',
        message: `Joint "${joint.name}" has the same parent and child.`,
        targetId: joint.id
      });
    }
  }

  // Detect links that are referenced as children by more than one joint.
  const childCounts = new Map<string, number>();
  for (const joint of robot.joints) {
    if (joint.child) {
      childCounts.set(joint.child, (childCounts.get(joint.child) ?? 0) + 1);
    }
  }
  for (const [child, count] of childCounts) {
    if (count > 1) {
      issues.push({
        severity: 'error',
        message: `Link "${child}" is the child of ${count} joints (must be exactly one).`
      });
    }
  }

  return issues;
}
