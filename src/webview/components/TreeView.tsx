import { Joint, Link, Robot } from '../../shared/types';
import { Selection } from '../state/store';

interface TreeViewProps {
  robot: Robot;
  selection: Selection;
  onSelectLink: (id: string) => void;
  onSelectJoint: (id: string) => void;
}

interface LinkNode {
  link: Link;
  joint?: Joint;
  children: LinkNode[];
}

function buildTree(robot: Robot): LinkNode[] {
  const linkByName = new Map(robot.links.map((l) => [l.name, l]));
  const childNames = new Set(robot.joints.map((j) => j.child));
  const jointsByParent = new Map<string, Joint[]>();
  for (const joint of robot.joints) {
    const list = jointsByParent.get(joint.parent) ?? [];
    list.push(joint);
    jointsByParent.set(joint.parent, list);
  }

  const visited = new Set<string>();
  const buildNode = (link: Link, joint?: Joint): LinkNode => {
    visited.add(link.name);
    const childJoints = jointsByParent.get(link.name) ?? [];
    const children: LinkNode[] = [];
    for (const cj of childJoints) {
      const childLink = linkByName.get(cj.child);
      if (childLink && !visited.has(childLink.name)) {
        children.push(buildNode(childLink, cj));
      }
    }
    return { link, joint, children };
  };

  const roots: LinkNode[] = [];
  for (const link of robot.links) {
    if (!childNames.has(link.name) && !visited.has(link.name)) {
      roots.push(buildNode(link));
    }
  }
  // Any orphan links (e.g. from cycles) still get shown.
  for (const link of robot.links) {
    if (!visited.has(link.name)) {
      roots.push(buildNode(link));
    }
  }
  return roots;
}

function LinkTreeNode({ node, props }: { node: LinkNode; props: TreeViewProps }): JSX.Element {
  const { selection } = props;
  const linkSelected = selection.kind === 'link' && selection.id === node.link.id;
  return (
    <li>
      {node.joint && (
        <div
          className={
            'tree-item tree-joint' +
            (selection.kind === 'joint' && selection.id === node.joint.id ? ' selected' : '')
          }
          onClick={() => node.joint && props.onSelectJoint(node.joint.id)}
        >
          <span className="tree-icon">⚙</span>
          {node.joint.name}
          <span className="tree-tag">{node.joint.type}</span>
        </div>
      )}
      <div
        className={'tree-item tree-link' + (linkSelected ? ' selected' : '')}
        onClick={() => props.onSelectLink(node.link.id)}
      >
        <span className="tree-icon">◉</span>
        {node.link.name}
      </div>
      <ul className="tree-sub">
        {node.link.visuals.map((v, i) => (
          <li key={`v${i}`} className="tree-detail">
            <span className="tree-icon">▢</span> visual ({v.geometry.type})
          </li>
        ))}
        {node.link.collisions.map((c, i) => (
          <li key={`c${i}`} className="tree-detail">
            <span className="tree-icon">▨</span> collision ({c.geometry.type})
          </li>
        ))}
        <li className="tree-detail">
          <span className="tree-icon">⚖</span> inertial (m={node.link.inertial.mass})
        </li>
      </ul>
      {node.children.length > 0 && (
        <ul className="tree-children">
          {node.children.map((child) => (
            <LinkTreeNode key={child.link.id} node={child} props={props} />
          ))}
        </ul>
      )}
    </li>
  );
}

export function TreeView(props: TreeViewProps): JSX.Element {
  const roots = buildTree(props.robot);
  return (
    <div className="panel tree-view">
      <div className="panel-header">Robot: {props.robot.name}</div>
      <div className="panel-body">
        <ul className="tree-root">
          {roots.map((node) => (
            <LinkTreeNode key={node.link.id} node={node} props={props} />
          ))}
          {roots.length === 0 && <li className="tree-empty">No links.</li>}
        </ul>
      </div>
    </div>
  );
}
