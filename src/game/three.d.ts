declare module "three" {
  class Base {
    constructor(...args: any[]);
    [key: string]: any;
  }
  export class Object3D extends Base {}
  export class Group extends Base {}
  export class Mesh extends Base {}
  export class Light extends Base {}
  export class Scene extends Base {}
  export class WebGLRenderer extends Base {}
  export class WebGLRenderTarget extends Base {}
  export class PerspectiveCamera extends Base {}
  export class Fog extends Base {}
  export class Color extends Base {}
  export class HemisphereLight extends Base {}
  export class DirectionalLight extends Base {}
  export class AmbientLight extends Base {}
  export class ShaderMaterial extends Base {}
  export class MeshStandardMaterial extends Base {}
  export class MeshPhysicalMaterial extends Base {}
  export class MeshBasicMaterial extends Base {}
  export class Material extends Base {}
  export class SphereGeometry extends Base {}
  export class CircleGeometry extends Base {}
  export class BufferGeometry extends Base {}
  export class Float32BufferAttribute extends Base {}
  export class BoxGeometry extends Base {}
  export class InstancedMesh extends Base {}
  export class CylinderGeometry extends Base {}
  export class PlaneGeometry extends Base {}
  export class ConeGeometry extends Base {}
  export class TorusGeometry extends Base {}
  export class ExtrudeGeometry extends Base {}
  export class Shape extends Base {}
  export class IcosahedronGeometry extends Base {}
  export class PointLight extends Base {}
  export class Vector2 extends Base {}
  export class Vector3 extends Base {}
  export class CanvasTexture extends Base {}
  export class Texture extends Base {}
  export class TextureLoader extends Base {}
  export class PMREMGenerator extends Base {}
  export const SRGBColorSpace: any;
  export const NoColorSpace: any;
  export const ACESFilmicToneMapping: any;
  export const BackSide: any;
  export const DoubleSide: any;
  export const ClampToEdgeWrapping: any;
  export const RepeatWrapping: any;
  export const PCFSoftShadowMap: any;
  export const PCFShadowMap: any;
  export const HalfFloatType: any;
  export const AdditiveBlending: any;
  export const DynamicDrawUsage: any;
  export const StaticDrawUsage: any;
}

declare module "three/addons/geometries/RoundedBoxGeometry.js" {
  export class RoundedBoxGeometry {
    constructor(width?: number, height?: number, depth?: number, segments?: number, radius?: number);
    [key: string]: any;
  }
}

declare module "three/addons/loaders/GLTFLoader.js" {
  export class GLTFLoader {
    load(
      url: string,
      onLoad: (asset: { scene: import("three").Group }) => void,
      onProgress?: (event: ProgressEvent) => void,
      onError?: (error: unknown) => void,
    ): void;
  }
}

declare module "three/addons/loaders/HDRLoader.js" {
  export class HDRLoader {
    load(
      url: string,
      onLoad: (texture: import("three").CanvasTexture) => void,
      onProgress?: (event: ProgressEvent) => void,
      onError?: (error: unknown) => void,
    ): void;
  }
}

declare module "three/addons/utils/BufferGeometryUtils.js" {
  export function mergeVertices(geometry: any, tolerance?: number): any;
}

declare module "three/addons/environments/RoomEnvironment.js" {
  export class RoomEnvironment {
    constructor(...args: any[]);
    [key: string]: any;
  }
}

declare module "three/addons/postprocessing/EffectComposer.js" {
  export class EffectComposer {
    constructor(...args: any[]);
    [key: string]: any;
  }
}

declare module "three/addons/postprocessing/GTAOPass.js" {
  export class GTAOPass {
    constructor(...args: any[]);
    [key: string]: any;
  }
}

declare module "three/addons/postprocessing/OutputPass.js" {
  export class OutputPass {
    constructor(...args: any[]);
    [key: string]: any;
  }
}

declare module "three/addons/postprocessing/RenderPass.js" {
  export class RenderPass {
    constructor(...args: any[]);
    [key: string]: any;
  }
}

declare module "three/addons/postprocessing/UnrealBloomPass.js" {
  export class UnrealBloomPass {
    constructor(...args: any[]);
    [key: string]: any;
  }
}

declare module "three/addons/postprocessing/ShaderPass.js" {
  export class ShaderPass {
    constructor(...args: any[]);
    [key: string]: any;
  }
}
