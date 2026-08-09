"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const urdfParser_1 = require("./src/webview/parser/urdfParser");
const urdfGenerator_1 = require("./src/webview/generator/urdfGenerator");
const xml = `<?xml version="1.0"?>
<robot name="test_robot">
  <link name="sphere_link">
    <visual>
      <origin xyz="0 0 0" rpy="0 0 0"/>
      <geometry>
        <sphere radius="0.15"/>
      </geometry>
      <material name="sphere_link_material">
        <color rgba="0.4 0.6 0.9 1"/>
      </material>
    </visual>
  </link>
  <joint name="joint1" type="fixed">
    <origin xyz="0 0 0" rpy="0 0 0"/>
    <parent link="sphere_link"/>
    <child link="sphere_link"/>
  </joint>
</robot>`;
const robot = (0, urdfParser_1.parseUrdf)(xml);
console.log('robot', robot);
console.log('urdf:\n', (0, urdfGenerator_1.generateUrdf)(robot));
