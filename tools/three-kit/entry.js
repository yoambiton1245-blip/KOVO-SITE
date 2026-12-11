/**
 * The parts of three.js the 3D kitchen uses, bundled into public/vendor/three-kit.js (one self-hosted file:
 * the CSP allows this site only, and an import map would need an inline script).
 *
 * Rebuild (three and esbuild are not project dependencies, so nothing extra is installed on Vercel):
 *   mkdir /tmp/tk && cd /tmp/tk && npm i three@0.187.0 esbuild
 *   cp <repo>/tools/three-kit/entry.js . && npx esbuild entry.js --bundle --format=esm --minify --legal-comments=inline --outfile=<repo>/public/vendor/three-kit.js
 */
export {
  WebGLRenderer, Scene, PerspectiveCamera, Color, Vector2, Vector3, Group, Mesh, Object3D,
  BoxGeometry, PlaneGeometry, CylinderGeometry, SphereGeometry, LatheGeometry, TorusGeometry, TubeGeometry,
  CatmullRomCurve3, EdgesGeometry, LineSegments, LineBasicMaterial,
  MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial,
  DirectionalLight, HemisphereLight, AmbientLight, PointLight, SpotLight,
  PMREMGenerator, CanvasTexture, SRGBColorSpace, NoColorSpace, RepeatWrapping, ClampToEdgeWrapping,
  PCFShadowMap, PCFSoftShadowMap, VSMShadowMap, NeutralToneMapping, ACESFilmicToneMapping, AgXToneMapping,
  MathUtils, DoubleSide, BackSide, FrontSide, WebGLRenderTarget, HalfFloatType, Box3, Fog,
  BufferGeometry, BufferAttribute, Float32BufferAttribute, InstancedMesh, Matrix4, Quaternion, Euler, Shape, ExtrudeGeometry
} from "three";
export { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
export { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
export { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
export { RenderPass } from "three/addons/postprocessing/RenderPass.js";
export { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
export { OutputPass } from "three/addons/postprocessing/OutputPass.js";
