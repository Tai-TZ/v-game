/**
 * The three.js classes the campus scene names as JSX elements (<mesh>, <group>...). R3F's
 * <Canvas> registers its whole `three` import as the element catalogue, which kept every three.js
 * export in the /play chunk; vite.config.ts points that one import here instead. A new element in
 * the scene needs its class here (catalogue.test.ts checks).
 */
export {
  CircleGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  RingGeometry,
} from "three";
