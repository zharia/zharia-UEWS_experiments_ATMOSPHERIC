import * as THREE from 'three';
import { AtmosphericModel } from '../simulation/AtmosphericModel';
import { interpolateWeatherConfig, WEATHER_PRESET_TRANSITION_SECONDS } from '../simulation/weatherTransition';
import { advanceSimulationClock } from '../simulation/clock';
import { getSnowglobeEnvironmentState } from '../simulation/snowglobeEnvironment';
import { clamp } from '../simulation/prng';
import { MORPHOLOGY_PROFILES } from '../simulation/presets';
import type {
  CameraMode,
  CloudMorphology,
  DerivedAtmosphere,
  PerformanceDiagnostics,
  SimulationConfig,
} from '../types/atmosphere';
import { buildSnowglobeFloraSystem, type FloraSystem } from './flora/ecosystemDistribution';
import { buildTerrainDepthProxyGeometry } from './flora/terrainHeight';
import { createGeneratedTerrainField } from './worldgen/generatedTerrainField';
import type { GeneratedTerrainField } from './worldgen/generatedTerrainField';
import { deriveFreeControllerState, deriveOrbitControllerState } from './cameraSnapshot';
import { createProceduralTextureSet, type ProceduralTextureSet } from './noiseGenerator';
import {
  COMPOSITE_FRAGMENT,
  COMPOSITE_VERTEX,
} from './shaders/composite.glsl';
import { FLORA_FRAGMENT_GLSL3, FLORA_VERTEX_GLSL3 } from './shaders/flora.glsl';
import { POST_PROCESS_FRAGMENT, POST_PROCESS_VERTEX } from './shaders/postProcess.glsl';
import {
  TEMPORAL_REPROJECT_FRAGMENT,
  TEMPORAL_REPROJECT_VERTEX,
} from './shaders/temporalReproject.glsl';
import {
  VOLUMETRIC_CLOUD_FRAGMENT,
  VOLUMETRIC_CLOUD_VERTEX,
} from './shaders/volumetricCloud.glsl';

const MORPHOLOGY_INDEX: Record<CloudMorphology, number> = {
  cumulus: 0,
  cumulonimbus: 1,
  cirrus: 2,
  altocumulus: 3,
  stratus: 4,
  stratocumulus: 5,
};

// Reusable math objects (zero GC in render loop)
const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _moveDelta = new THREE.Vector3();
const _viewProj = new THREE.Matrix4();
const _sunColorVec = new THREE.Vector3();
const _zenithVec = new THREE.Vector3();
const _horizonVec = new THREE.Vector3();
const _sunViewVec = new THREE.Vector3();

export interface RendererCallbacks {
  onDiagnostics?: (diag: PerformanceDiagnostics, derived: DerivedAtmosphere, simTime: number) => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

export class CloudRenderer {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly gl: WebGL2RenderingContext;
  private readonly isSoftwareGl: boolean;
  private readonly rtType: THREE.TextureDataType;

  private readonly camera: THREE.PerspectiveCamera;
  private readonly quadGeo: THREE.PlaneGeometry;
  private readonly quadScene: THREE.Scene;
  private readonly orthoCam: THREE.OrthographicCamera;

  private cloudTarget: THREE.WebGLRenderTarget;
  private historyTargets: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private floraTarget: THREE.WebGLRenderTarget;
  private postTarget: THREE.WebGLRenderTarget;
  private historyIndex = 0;

  private readonly cloudMat: THREE.ShaderMaterial;
  private readonly temporalMat: THREE.ShaderMaterial;
  private readonly compositeMat: THREE.ShaderMaterial;
  private readonly postMat: THREE.ShaderMaterial;
  private readonly floraMat: THREE.ShaderMaterial;
  private readonly floraScene: THREE.Scene;
  private readonly terrainDepthMaterial: THREE.MeshBasicMaterial;
  private readonly terrainDepthMesh: THREE.Mesh;
  private terrainField: GeneratedTerrainField;
  private floraSystem: FloraSystem;
  private readonly quadMesh: THREE.Mesh;

  private textures: ProceduralTextureSet;
  private readonly model = new AtmosphericModel();

  private config: SimulationConfig;
  private presetTransitionFrom: SimulationConfig | null = null;
  private presetTransitionElapsed = 0;
  private callbacks: RendererCallbacks;

  private simTime = 0;
  private frameIndex = 0;
  private resetHistoryFrames = 2;
  private prevViewProj = new THREE.Matrix4();

  // Camera state
  private currentLookAt = new THREE.Vector3(0, 0.85, 0);
  private orbitYaw = 0.48;
  private orbitPitch = -0.20;
  private orbitRadius = 13.8;
  private orbitCenter = new THREE.Vector3(0, 0.85, 0);

  private freeYaw = 0.08;
  private freePitch = -0.06;
  private freePos = new THREE.Vector3(0, 1.85, 4.2);

  private isPointerDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private readonly keysPressed = new Set<string>();

  // Loop & performance tracking
  private frameId = 0;
  private disposed = false;
  private lastWallTime = performance.now();
  private fpsAccumTime = 0;
  private fpsFrameCount = 0;
  private currentFps = 60;
  private currentFrameMs = 16.6;
  private dynamicScaleMult = 1.0;
  private lastScaleUpdateTime = 0;
  private scaledWidth = 640;
  private scaledHeight = 360;
  private floraWidth = 640;
  private floraHeight = 360;

  private webgpuSupported = false;
  private webgpuAdapterName: string | null = null;
  private lastDerived: DerivedAtmosphere;

  constructor(
    container: HTMLElement,
    initialConfig: SimulationConfig,
    callbacks: RendererCallbacks = {}
  ) {
    this.container = container;
    this.config = initialConfig;
    this.callbacks = callbacks;

    this.isSoftwareGl = CloudRenderer.detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
      alpha: false,
      depth: false,
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );

    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);
    this.renderer.setSize(width, height);

    this.gl = this.renderer.getContext() as WebGL2RenderingContext;
    const hasFloatRt = !!(
      this.gl.getExtension('EXT_color_buffer_float') ||
      this.gl.getExtension('EXT_color_buffer_half_float')
    );
    this.rtType = hasFloatRt ? THREE.HalfFloatType : THREE.UnsignedByteType;

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // Probe optional WebGPU availability for diagnostics
    this.probeWebGPU();

    // Camera setup (1 unit = 1 km)
    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.05, 250);
    if (initialConfig.worldFraming === 'snowglobe') {
      this.camera.position.set(6.2, 3.6, 11.8);
    } else {
      this.orbitYaw = 0.18;
      this.orbitPitch = -0.04;
      this.orbitRadius = 9.5;
      this.orbitCenter.set(0, 2.0, -5.5);
      this.currentLookAt.copy(this.orbitCenter);
      this.camera.position.set(0, 1.6, 5.2);
    }
    this.camera.lookAt(this.currentLookAt);
    this.camera.updateMatrixWorld();
    _viewProj.multiplyMatrices(
      this.camera.projectionMatrix,
      this.camera.matrixWorldInverse
    );
    this.prevViewProj.copy(_viewProj);

    // Procedural 3D & 2D textures
    this.textures = createProceduralTextureSet(initialConfig.seed);
    this.lastDerived = this.model.evaluate(initialConfig, 0);

    // Initial render target dimensions
    const initScale = this.computeEffectiveScale();
    this.scaledWidth = Math.max(64, Math.floor(width * initScale));
    this.scaledHeight = Math.max(64, Math.floor(height * initScale));

    const rtOptions: THREE.RenderTargetOptions = {
      type: this.rtType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    };

    this.cloudTarget = new THREE.WebGLRenderTarget(
      this.scaledWidth,
      this.scaledHeight,
      rtOptions
    );
    this.historyTargets = [
      new THREE.WebGLRenderTarget(this.scaledWidth, this.scaledHeight, rtOptions),
      new THREE.WebGLRenderTarget(this.scaledWidth, this.scaledHeight, rtOptions),
    ];

    this.floraWidth = width;
    this.floraHeight = height;
    const floraDepthTex = new THREE.DepthTexture(width, height);
    floraDepthTex.type = THREE.UnsignedIntType;
    floraDepthTex.minFilter = THREE.NearestFilter;
    floraDepthTex.magFilter = THREE.NearestFilter;
    this.floraTarget = new THREE.WebGLRenderTarget(width, height, {
      type: this.rtType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture: floraDepthTex,
      count: 3,
    });
    // Attachment 1 is a compact, discrete semantic material mask. Keep it
    // byte-precision and nearest-filtered so IDs never blend at boundaries.
    const floraMaterialTex = this.floraTarget.textures[1];
    floraMaterialTex.type = THREE.UnsignedByteType;
    floraMaterialTex.format = THREE.RGBAFormat;
    floraMaterialTex.minFilter = THREE.NearestFilter;
    floraMaterialTex.magFilter = THREE.NearestFilter;
    floraMaterialTex.generateMipmaps = false;
    const floraNormalTex = this.floraTarget.textures[2];
    floraNormalTex.type = THREE.UnsignedByteType;
    floraNormalTex.format = THREE.RGBAFormat;
    floraNormalTex.minFilter = THREE.NearestFilter;
    floraNormalTex.magFilter = THREE.NearestFilter;
    floraNormalTex.generateMipmaps = false;
    // Full-resolution colour target separates scene composition from the
    // configurable stylization stage. The flora pass supplies scene depth.
    this.postTarget = new THREE.WebGLRenderTarget(this.renderer.domElement.width, this.renderer.domElement.height, {
      type: this.rtType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });

    // Procedural 3D Botanical Flora Scene.
    // Terrain occlusion is evaluated against the exact analytic heightfield
    // in flora.glsl; a coarse proxy mesh can sit above the true surface and
    // incorrectly depth-occlude entire trees on steep slopes.
    this.floraScene = new THREE.Scene();
    this.terrainField = createGeneratedTerrainField(
      initialConfig.seed,
      initialConfig.floraPalette === 'tropical_subtropical' ? 'tropical_subtropical' : 'alpine'
    );

    // Populate the flora target's depth buffer with the same analytic terrain
    // used by the snowglobe surface. Flora behind a ridge must fail the normal
    // hardware depth test before it can enter the flora colour texture.
    this.terrainDepthMaterial = new THREE.MeshBasicMaterial({
      color: 0x000000,
      colorWrite: false,
      depthTest: true,
      depthWrite: true,
      side: THREE.DoubleSide,
    });
    this.terrainDepthMesh = new THREE.Mesh(
      buildTerrainDepthProxyGeometry(144, 192, 4.92, this.terrainField),
      this.terrainDepthMaterial
    );
    this.terrainDepthMesh.renderOrder = 0;
    this.terrainDepthMesh.frustumCulled = false;
    this.floraScene.add(this.terrainDepthMesh);

    this.floraMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FLORA_VERTEX_GLSL3,
      fragmentShader: FLORA_FRAGMENT_GLSL3,
      vertexColors: true,
      side: THREE.DoubleSide,
      depthTest: true,
      depthWrite: true,
      uniforms: {
        uCameraPos: { value: new THREE.Vector3() },
        uFloraPalette: { value: initialConfig.floraPalette ? 1.0 : 0.0 },
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(0, 0.3, -1) },
        uSunColor: { value: new THREE.Vector3(1, 0.9, 0.8) },
        uSkyZenithTint: { value: new THREE.Vector3(0.15, 0.35, 0.78) },
        uSkyHorizonTint: { value: new THREE.Vector3(0.75, 0.55, 0.45) },
        uHumidity: { value: 60 },
        uTemperature: { value: 21 },
        uFogDensity: { value: 0.2 },
        uRainIntensity: { value: 0 },
        uWindVector: { value: new THREE.Vector3() },
        uTurbulence: { value: 0.4 },
        uCloudBaseKm: { value: 1.5 },
        uCloudDensity: { value: 1.2 },
        uCloudCoverage: { value: 0.5 },
        uCloudShadows: { value: 1.0 },
        uLightningIntensity: { value: 0 },
        uLightningPos: { value: new THREE.Vector3(0, 2.5, 0) },
        uLightningColor: { value: new THREE.Vector3(0.75, 0.85, 1.0) },
      },
    });

    this.floraSystem = buildSnowglobeFloraSystem(initialConfig.seed, this.floraMat, initialConfig.floraPalette, this.terrainField);
    for (const batch of this.floraSystem.batches) {
      batch.mesh.renderOrder = 1;
      this.floraScene.add(batch.mesh);
    }

    this.quadGeo = new THREE.PlaneGeometry(2, 2);
    this.orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quadScene = new THREE.Scene();

    this.cloudMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VOLUMETRIC_CLOUD_VERTEX,
      fragmentShader: VOLUMETRIC_CLOUD_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uShapeNoise: { value: this.textures.shapeNoise },
        uDetailNoise: { value: this.textures.detailNoise },
        uBlueNoise: { value: this.textures.blueNoise },
        uWeatherMap: { value: this.textures.weatherMap },
        uFloraDepthTex: { value: this.floraTarget.depthTexture },
        uTerrainHeightMap: { value: this.terrainField.texture },
        uTerrainHeightTexel: { value: new THREE.Vector2(1 / this.terrainField.resolution, 1 / this.terrainField.resolution) },
        uInvProjection: { value: new THREE.Matrix4() },
        uInvView: { value: new THREE.Matrix4() },
        uCameraPos: { value: new THREE.Vector3() },
        uCameraForward: { value: new THREE.Vector3(0, 0, -1) },
        uCameraNear: { value: this.camera.near },
        uCameraFar: { value: this.camera.far },
        uResolution: { value: new THREE.Vector2(this.scaledWidth, this.scaledHeight) },
        uTime: { value: 0 },
        uFrameIndex: { value: 0 },
        uWorldFraming: { value: initialConfig.worldFraming === 'snowglobe' ? 0 : 1 },
        uSunDir: { value: new THREE.Vector3(0, 0.3, -1) },
        uSunColor: { value: new THREE.Vector3(1, 0.9, 0.8) },
        uSkyZenithTint: { value: new THREE.Vector3(0.15, 0.35, 0.78) },
        uSkyHorizonTint: { value: new THREE.Vector3(0.75, 0.55, 0.45) },
        uSolarIntensity: { value: 1.2 },
        uHumidity: { value: 60 },
        uMorphology: { value: 0 },
        uCellularScale: { value: 1.0 },
        uCloudBaseKm: { value: 1.5 },
        uCloudThicknessKm: { value: 2.8 },
        uDensity: { value: 1.2 },
        uCoverage: { value: 0.5 },
        uErosion: { value: 0.6 },
        uDomainWarp: { value: 0.35 },
        uAnvilFactor: { value: 0.0 },
        uWispyFactor: { value: 0.1 },
        uIridescence: { value: 0.0 },
        uWindVector: { value: new THREE.Vector3() },
        uShearVector: { value: new THREE.Vector2() },
        uTurbulence: { value: 0.4 },
        uRainIntensity: { value: 0 },
        uSleetIntensity: { value: 0 },
        uSnowIntensity: { value: 0 },
        uVirgaIntensity: { value: 0 },
        uFogDensity: { value: 0.2 },
        uLightningIntensity: { value: 0 },
        uLightningPos: { value: new THREE.Vector3(0, 3, -10) },
        uLightningColor: { value: new THREE.Vector3(0.75, 0.85, 1.0) },
        uRaySteps: { value: 64 },
        uNoiseOctaves: { value: 4 },
        uAnisotropy: { value: 0.68 },
        uCloudShadows: { value: 1.0 },
      },
    });

    this.temporalMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: TEMPORAL_REPROJECT_VERTEX,
      fragmentShader: TEMPORAL_REPROJECT_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uCurrentTex: { value: this.cloudTarget.texture },
        uHistoryTex: { value: this.historyTargets[0].texture },
        uWeatherMap: { value: this.textures.weatherMap },
        uInvProjection: { value: new THREE.Matrix4() },
        uInvView: { value: new THREE.Matrix4() },
        uPrevViewProj: { value: new THREE.Matrix4() },
        uCameraPos: { value: new THREE.Vector3() },
        uTexelSize: { value: new THREE.Vector2(1 / this.scaledWidth, 1 / this.scaledHeight) },
        uTemporalEnabled: { value: 1.0 },
        uResetHistory: { value: 1.0 },
      },
    });

    this.compositeMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: COMPOSITE_VERTEX,
      fragmentShader: COMPOSITE_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uCloudTex: { value: this.historyTargets[1].texture },
        uWeatherMap: { value: this.textures.weatherMap },
        uBlueNoise: { value: this.textures.blueNoise },
        uFloraTex: { value: this.floraTarget.texture },
        uFloraDepthTex: { value: this.floraTarget.depthTexture },
        uInvProjection: { value: new THREE.Matrix4() },
        uInvView: { value: new THREE.Matrix4() },
        uViewProj: { value: new THREE.Matrix4() },
        uCameraPos: { value: new THREE.Vector3() },
        uCameraForward: { value: new THREE.Vector3(0, 0, -1) },
        uCameraNear: { value: this.camera.near },
        uCameraFar: { value: this.camera.far },
        uResolution: { value: new THREE.Vector2(width, height) },
        uTime: { value: 0 },
        uWorldFraming: { value: initialConfig.worldFraming === 'snowglobe' ? 0 : 1 },
        uEnvironmentFrom: { value: 0 },
        uEnvironmentTo: { value: 1 },
        uEnvironmentBlend: { value: 0 },
        uEnvironmentSeed: { value: initialConfig.seed },
        uSunDir: { value: new THREE.Vector3(0, 0.3, -1) },
        uSunColor: { value: new THREE.Vector3(1, 0.9, 0.8) },
        uSkyZenithTint: { value: new THREE.Vector3(0.15, 0.35, 0.78) },
        uSkyHorizonTint: { value: new THREE.Vector3(0.75, 0.55, 0.45) },
        uSolarIntensity: { value: 1.2 },
        uHumidity: { value: 60 },
        uTemperature: { value: 21 },
        uFogDensity: { value: 0.2 },
        uIridescence: { value: 0 },
        uWindVector: { value: new THREE.Vector3() },
        uCloudBaseKm: { value: 1.5 },
        uCloudDensity: { value: 1.2 },
        uCloudCoverage: { value: 0.5 },
        uCloudShadows: { value: 1.0 },
        uVolumetricLighting: { value: 1.0 },
        uRainIntensity: { value: 0 },
        uPostProcessing: { value: 1.0 },
        uExposure: { value: 1.08 },
        uLightningIntensity: { value: 0 },
        uLightningPos: { value: new THREE.Vector3(0, 3, -10) },
        uLightningColor: { value: new THREE.Vector3(0.75, 0.85, 1.0) },
        uLightningBoltSeed: { value: 1.0 },
      },
    });

    this.postMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: POST_PROCESS_VERTEX,
      fragmentShader: POST_PROCESS_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uColorTex: { value: this.postTarget.texture },
        uDepthTex: { value: this.floraTarget.depthTexture },
        uMaterialTex: { value: this.floraTarget.textures[1] },
        uNormalTex: { value: this.floraTarget.textures[2] },
        uResolution: { value: new THREE.Vector2(this.postTarget.width, this.postTarget.height) },
        uDepthTexel: { value: new THREE.Vector2(1 / width, 1 / height) },
        uInvProjection: { value: this.camera.projectionMatrixInverse.clone() },
        uSunDirView: { value: new THREE.Vector3(0, 1, 0) },
        uNear: { value: this.camera.near },
        uFar: { value: this.camera.far },
        uEnabled: { value: 1.0 },
        uCelEnabled: { value: 1.0 },
        uEdgeEnabled: { value: 1.0 },
        uAoEnabled: { value: 1.0 },
        uBloomEnabled: { value: 0.0 },
        uCelStrength: { value: 0.42 },
        uEdgeStrength: { value: 0.38 },
        uFloraOutlineEnabled: { value: 1.0 },
        uFloraOutlineStrength: { value: 0.90 },
        uFloraOutlineWidth: { value: 1.8 },
        uAoStrength: { value: 0.52 },
        uBloomStrength: { value: 0.28 },
      },
    });

    this.quadMesh = new THREE.Mesh(this.quadGeo, this.cloudMat);
    this.quadMesh.frustumCulled = false;
    this.quadScene.add(this.quadMesh);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.quadScene, this.orthoCam);
      this.renderer.compile(this.floraScene, this.camera);
    }

    this.bindEvents();
    this.startLoop();
  }

  private static detectSoftwareWebGL(): boolean {
    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) || '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return true;
    }
  }

  private async probeWebGPU(): Promise<void> {
    try {
      const nav = navigator as Navigator & {
        gpu?: { requestAdapter: () => Promise<{ info?: { description?: string; vendor?: string } } | null> };
      };
      if (nav.gpu) {
        const adapter = await nav.gpu.requestAdapter();
        if (adapter) {
          this.webgpuSupported = true;
          const desc = adapter.info?.description || adapter.info?.vendor || 'WebGPU Adapter Ready';
          this.webgpuAdapterName = desc;
        }
      }
    } catch {
      this.webgpuSupported = false;
    }
  }

  public updateConfig(next: SimulationConfig): void {
    const previousConfig = this.config;
    const prevSeed = previousConfig.seed;
    const prevCam = previousConfig.cameraMode;
    const prevFraming = previousConfig.worldFraming;

    if (next.weatherPreset !== previousConfig.weatherPreset) {
      if (next.weatherPreset === 'custom') {
        // Direct manipulation must never inherit preset-transition latency.
        this.presetTransitionFrom = null;
        this.presetTransitionElapsed = 0;
      } else {
        // A second preset selection begins from the currently displayed state.
        this.presetTransitionFrom = this.getVisualConfig();
        this.presetTransitionElapsed = 0;
      }
    }

    if (next.seed !== prevSeed || next.worldFraming !== prevFraming) {
      this.presetTransitionFrom = null;
      this.presetTransitionElapsed = 0;
    }

    this.config = next;

    if (next.seed !== prevSeed) {
      const old = this.textures;
      this.textures = createProceduralTextureSet(next.seed);
      this.cloudMat.uniforms.uShapeNoise.value = this.textures.shapeNoise;
      this.cloudMat.uniforms.uDetailNoise.value = this.textures.detailNoise;
      this.cloudMat.uniforms.uBlueNoise.value = this.textures.blueNoise;
      this.cloudMat.uniforms.uWeatherMap.value = this.textures.weatherMap;
      this.compositeMat.uniforms.uWeatherMap.value = this.textures.weatherMap;
      this.compositeMat.uniforms.uBlueNoise.value = this.textures.blueNoise;
      this.floraMat.uniforms.uWeatherMap.value = this.textures.weatherMap;
      old.dispose();

      this.terrainField.dispose();
      this.terrainField = createGeneratedTerrainField(
        next.seed,
        next.floraPalette === 'tropical_subtropical' ? 'tropical_subtropical' : 'alpine'
      );
      this.terrainDepthMesh.geometry.dispose();
      this.terrainDepthMesh.geometry = buildTerrainDepthProxyGeometry(144, 192, 4.92, this.terrainField);
      this.cloudMat.uniforms.uTerrainHeightMap.value = this.terrainField.texture;
      this.cloudMat.uniforms.uTerrainHeightTexel.value.set(1 / this.terrainField.resolution, 1 / this.terrainField.resolution);

      // Rebuild deterministic procedural botanical ecosystem for new seed
      for (const batch of this.floraSystem.batches) {
        this.floraScene.remove(batch.mesh);
      }
      this.floraSystem.dispose();
      this.floraSystem = buildSnowglobeFloraSystem(next.seed, this.floraMat, next.floraPalette, this.terrainField);
      for (const batch of this.floraSystem.batches) {
        batch.mesh.renderOrder = 1;
        this.floraScene.add(batch.mesh);
      }

      this.resetHistoryFrames = 2;
    }

    // A palette-study switch also changes the lowland botanical architecture.
    // Rebuild only the flora batches; weather textures and cloud history remain
    // untouched. The seed-change path above already performs this rebuild.
    if (next.floraPalette !== previousConfig.floraPalette && next.seed === prevSeed) {
      for (const batch of this.floraSystem.batches) {
        this.floraScene.remove(batch.mesh);
      }
      this.floraSystem.dispose();
      this.terrainField.dispose();
      this.terrainField = createGeneratedTerrainField(
        next.seed,
        next.floraPalette === 'tropical_subtropical' ? 'tropical_subtropical' : 'alpine'
      );
      this.terrainDepthMesh.geometry.dispose();
      this.terrainDepthMesh.geometry = buildTerrainDepthProxyGeometry(144, 192, 4.92, this.terrainField);
      this.cloudMat.uniforms.uTerrainHeightMap.value = this.terrainField.texture;
      this.cloudMat.uniforms.uTerrainHeightTexel.value.set(1 / this.terrainField.resolution, 1 / this.terrainField.resolution);
      this.floraSystem = buildSnowglobeFloraSystem(
        next.seed,
        this.floraMat,
        next.floraPalette,
        this.terrainField
      );
      for (const batch of this.floraSystem.batches) {
        batch.mesh.renderOrder = 1;
        this.floraScene.add(batch.mesh);
      }
      this.resetHistoryFrames = 2;
    }

    if (next.worldFraming !== prevFraming) {
      this.resetCamera(next.cameraMode);
      this.resetHistoryFrames = 2;
    }

    if (next.cameraMode !== prevCam && next.cameraMode === 'free') {
      this.freePos.copy(this.camera.position);
      this.camera.getWorldDirection(_forward);
      this.freeYaw = Math.atan2(_forward.x, -_forward.z);
      this.freePitch = Math.asin(clamp(_forward.y, -0.95, 0.95));
    }
  }

  public triggerLightning(): void {
    this.model.requestManualLightning(this.simTime, this.config.seed);
  }

  public setSimTime(t: number): void {
    this.simTime = t;
    // Snapshot restore is an exact state operation, not a continuation of a
    // transient preset blend.
    this.presetTransitionFrom = null;
    this.presetTransitionElapsed = 0;
    this.resetHistoryFrames = 2;
  }

  private getVisualConfig(): SimulationConfig {
    if (!this.presetTransitionFrom) return this.config;

    const linearProgress = clamp(
      this.presetTransitionElapsed / WEATHER_PRESET_TRANSITION_SECONDS,
      0,
      1
    );
    const easedProgress = linearProgress * linearProgress * (3 - 2 * linearProgress);
    return interpolateWeatherConfig(this.presetTransitionFrom, this.config, easedProgress);
  }

  public getSimTime(): number {
    return this.simTime;
  }

  public getCameraSnapshot(): {
    position: [number, number, number];
    target: [number, number, number];
    fov: number;
  } {
    return {
      position: [this.camera.position.x, this.camera.position.y, this.camera.position.z],
      target: [this.currentLookAt.x, this.currentLookAt.y, this.currentLookAt.z],
      fov: this.camera.fov,
    };
  }

  public applyCameraSnapshot(
    pos: [number, number, number],
    target: [number, number, number],
    fov = 54,
    cameraMode: CameraMode = this.config.cameraMode
  ): void {
    this.camera.position.set(pos[0], pos[1], pos[2]);
    this.freePos.set(pos[0], pos[1], pos[2]);
    this.currentLookAt.set(target[0], target[1], target[2]);

    // Restore controller state as well as the visible pose. Otherwise the next
    // updateCamera() tick would snap an orbit/free camera back to stale controls.
    if (cameraMode === 'orbit') {
      const state = deriveOrbitControllerState(pos, target);
      this.orbitCenter.set(...state.center);
      this.orbitRadius = state.radius;
      this.orbitYaw = state.yaw;
      this.orbitPitch = state.pitch;
    } else if (cameraMode === 'free') {
      const state = deriveFreeControllerState(pos, target, this.freeYaw);
      if (state) {
        this.freeYaw = state.yaw;
        this.freePitch = state.pitch;
      }
    }

    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.currentLookAt);
    this.camera.updateMatrixWorld();
    this.resetHistoryFrames = 2;
  }

  public resetCamera(mode?: CameraMode): void {
    const active = mode ?? this.config.cameraMode;
    const isGlobe = this.config.worldFraming === 'snowglobe';
    if (active === 'orbit') {
      if (isGlobe) {
        this.orbitYaw = 0.48;
        this.orbitPitch = -0.20;
        this.orbitRadius = 13.8;
        this.orbitCenter.set(0, 0.85, 0);
      } else {
        this.orbitYaw = 0.18;
        this.orbitPitch = -0.04;
        this.orbitRadius = 9.5;
        this.orbitCenter.set(0, 2.0, -5.5);
      }
    } else if (active === 'free') {
      if (isGlobe) {
        this.freePos.set(0, 1.85, 4.2);
        this.freeYaw = 0.05;
        this.freePitch = -0.06;
      } else {
        this.freePos.set(0, 1.15, 6.5);
        this.freeYaw = 0.05;
        this.freePitch = 0.08;
      }
    }
  }

  public captureScreenshot(): string {
    this.renderFrame(0.016);
    return this.renderer.domElement.toDataURL('image/png');
  }

  private computeEffectiveScale(): number {
    const base = this.config.rendering.resolutionScale;
    const swCap = this.isSoftwareGl ? Math.min(base, 0.42) : base;
    if (this.config.rendering.dynamicResolution && !this.isSoftwareGl) {
      return clamp(swCap * this.dynamicScaleMult, 0.32, 1.0);
    }
    return clamp(swCap, 0.3, 1.0);
  }

  private ensureRenderTargetSize(): void {
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    const scale = this.computeEffectiveScale();
    const targetW = Math.max(64, Math.floor(w * scale));
    const targetH = Math.max(64, Math.floor(h * scale));

    if (
      Math.abs(targetW - this.scaledWidth) > 2 ||
      Math.abs(targetH - this.scaledHeight) > 2
    ) {
      this.scaledWidth = targetW;
      this.scaledHeight = targetH;
      this.cloudTarget.setSize(targetW, targetH);
      this.historyTargets[0].setSize(targetW, targetH);
      this.historyTargets[1].setSize(targetW, targetH);
      this.cloudMat.uniforms.uResolution.value.set(targetW, targetH);
      this.temporalMat.uniforms.uTexelSize.value.set(1 / targetW, 1 / targetH);
      this.resetHistoryFrames = 2;
    }

    if (w !== this.floraWidth || h !== this.floraHeight) {
      this.floraWidth = w;
      this.floraHeight = h;
      this.floraTarget.setSize(w, h);
      this.postTarget.setSize(this.renderer.domElement.width, this.renderer.domElement.height);
      this.postMat.uniforms.uResolution.value.set(this.postTarget.width, this.postTarget.height);
      this.postMat.uniforms.uDepthTexel.value.set(1 / w, 1 / h);
    }
  }

  private updateCamera(dt: number, derived: DerivedAtmosphere): void {
    const mode = this.config.cameraMode;
    const dampLambda = 6.5;

    const isGlobe = this.config.worldFraming === 'snowglobe';

    if (mode === 'orbit') {
      const cosP = Math.cos(this.orbitPitch);
      _targetPos.set(
        this.orbitCenter.x + Math.sin(this.orbitYaw) * cosP * this.orbitRadius,
        Math.max(isGlobe ? -0.5 : 0.22, this.orbitCenter.y - Math.sin(this.orbitPitch) * this.orbitRadius),
        this.orbitCenter.z + Math.cos(this.orbitYaw) * cosP * this.orbitRadius
      );
      _targetLook.copy(this.orbitCenter);
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _targetPos.x, dampLambda, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _targetPos.y, dampLambda, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _targetPos.z, dampLambda, dt);
    } else if (mode === 'free') {
      const speed = (this.keysPressed.has('shift') ? 6.5 : 2.6) * dt;
      _forward.set(
        Math.sin(this.freeYaw) * Math.cos(this.freePitch),
        Math.sin(this.freePitch),
        -Math.cos(this.freeYaw) * Math.cos(this.freePitch)
      ).normalize();
      _right.crossVectors(_forward, _up).normalize();
      _moveDelta.set(0, 0, 0);

      if (this.keysPressed.has('w') || this.keysPressed.has('arrowup')) _moveDelta.addScaledVector(_forward, speed);
      if (this.keysPressed.has('s') || this.keysPressed.has('arrowdown')) _moveDelta.addScaledVector(_forward, -speed);
      if (this.keysPressed.has('d') || this.keysPressed.has('arrowright')) _moveDelta.addScaledVector(_right, speed);
      if (this.keysPressed.has('a') || this.keysPressed.has('arrowleft')) _moveDelta.addScaledVector(_right, -speed);
      if (this.keysPressed.has('e') || this.keysPressed.has('pageup')) _moveDelta.y += speed;
      if (this.keysPressed.has('q') || this.keysPressed.has('pagedown')) _moveDelta.y -= speed;

      this.freePos.add(_moveDelta);
      this.freePos.y = clamp(this.freePos.y, 0.14, 16.0);

      _targetLook.copy(this.freePos).addScaledVector(_forward, 5.0);
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.freePos.x, 12.0, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.freePos.y, 12.0, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.freePos.z, 12.0, dt);
    } else if (mode === 'cinematic') {
      const t = this.simTime * 0.12;
      if (isGlobe) {
        _targetPos.set(Math.sin(t) * 12.6, 3.2 + Math.sin(t * 0.6) * 1.4, Math.cos(t) * 12.6);
        _targetLook.set(0.0, 1.0, 0.0);
      } else {
        _targetPos.set(
          Math.sin(t) * 8.5,
          1.25 + Math.sin(t * 0.65) * 0.85,
          5.5 + Math.cos(t * 0.7) * 3.5
        );
        _targetLook.set(
          Math.sin(t * 0.4) * 2.5,
          derived.effectiveBaseKm + derived.effectiveThicknessKm * 0.36,
          -9.0
        );
      }
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _targetPos.x, 2.4, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _targetPos.y, 2.4, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _targetPos.z, 2.4, dt);
    } else if (mode === 'diorama') {
      if (isGlobe) {
        _targetPos.set(10.8, 5.2, 10.8);
        _targetLook.set(0.0, 0.9, 0.0);
      } else {
        _targetPos.set(11.5, Math.max(4.8, derived.effectiveBaseKm + derived.effectiveThicknessKm * 0.8), 11.5);
        _targetLook.set(0.0, derived.effectiveBaseKm + derived.effectiveThicknessKm * 0.25, -4.5);
      }
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _targetPos.x, 3.8, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _targetPos.y, 3.8, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _targetPos.z, 3.8, dt);
    } else if (mode === 'follow') {
      const [cx, cy, cz] = derived.primaryCellPosition;
      if (isGlobe) {
        _targetPos.set(cx + 1.8, Math.max(0.55, cy - 0.35), cz + 3.4);
        _targetLook.set(cx, cy, cz);
      } else {
        _targetPos.set(cx + 3.2, Math.max(0.45, cy - 0.65), cz + 6.4);
        _targetLook.set(cx, cy + 0.15, cz - 1.5);
      }
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _targetPos.x, 2.8, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _targetPos.y, 2.8, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _targetPos.z, 2.8, dt);
    }

    this.currentLookAt.x = THREE.MathUtils.damp(this.currentLookAt.x, _targetLook.x, dampLambda, dt);
    this.currentLookAt.y = THREE.MathUtils.damp(this.currentLookAt.y, _targetLook.y, dampLambda, dt);
    this.currentLookAt.z = THREE.MathUtils.damp(this.currentLookAt.z, _targetLook.z, dampLambda, dt);

    this.camera.lookAt(this.currentLookAt);
    this.camera.updateMatrixWorld();
    this.camera.getWorldDirection(_forward);
  }

  private renderFrame(dt: number): void {
    if (this.presetTransitionFrom) {
      this.presetTransitionElapsed = Math.min(
        WEATHER_PRESET_TRANSITION_SECONDS,
        this.presetTransitionElapsed + dt
      );
    }
    const visualConfig = this.getVisualConfig();
    const derived = this.model.evaluate(visualConfig, this.simTime, this.config);
    this.lastDerived = derived;
    if (this.presetTransitionElapsed >= WEATHER_PRESET_TRANSITION_SECONDS) {
      this.presetTransitionFrom = null;
      this.presetTransitionElapsed = 0;
    }

    this.updateCamera(dt, derived);
    this.ensureRenderTargetSize();

    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);

    _sunColorVec.set(derived.sunColor[0], derived.sunColor[1], derived.sunColor[2]);
    _zenithVec.set(derived.skyZenithTint[0], derived.skyZenithTint[1], derived.skyZenithTint[2]);
    _horizonVec.set(derived.skyHorizonTint[0], derived.skyHorizonTint[1], derived.skyHorizonTint[2]);

    // 0. 3D Procedural Botanical Flora Pass (Snowglobe mode)
    const flu = this.floraMat.uniforms;
    flu.uCameraPos.value.copy(this.camera.position);
    flu.uFloraPalette.value = this.config.floraPalette === 'tropical_subtropical' ? 1.0 : 0.0;
    flu.uTime.value = this.simTime;
    flu.uSunDir.value.set(derived.sunDirection[0], derived.sunDirection[1], derived.sunDirection[2]);
    flu.uSunColor.value.copy(_sunColorVec);
    flu.uSkyZenithTint.value.copy(_zenithVec);
    flu.uSkyHorizonTint.value.copy(_horizonVec);
    flu.uHumidity.value = visualConfig.atmosphere.humidity;
    flu.uTemperature.value = visualConfig.atmosphere.temperature;
    flu.uFogDensity.value = derived.effectiveFog;
    flu.uRainIntensity.value = derived.effectiveRain;
    flu.uWindVector.value.set(derived.windVector[0], derived.windVector[1], derived.windVector[2]);
    flu.uTurbulence.value = visualConfig.atmosphere.turbulence;
    flu.uCloudBaseKm.value = derived.effectiveBaseKm;
    flu.uCloudDensity.value = derived.effectiveDensity;
    flu.uCloudCoverage.value = derived.effectiveCoverage;
    flu.uCloudShadows.value = this.config.rendering.cloudShadows ? 1.0 : 0.0;
    flu.uLightningIntensity.value = derived.lightning.intensity;
    flu.uLightningPos.value.set(
      derived.lightning.position[0],
      derived.lightning.position[1],
      derived.lightning.position[2]
    );
    flu.uLightningColor.value.set(
      derived.lightning.color[0],
      derived.lightning.color[1],
      derived.lightning.color[2]
    );

    this.renderer.setRenderTarget(this.floraTarget);
    this.renderer.setClearColor(0x000000, 0);
    if (this.config.worldFraming === 'snowglobe') {
      this.renderer.render(this.floraScene, this.camera);
    } else {
      this.renderer.clear(true, true, false);
    }

    // 1. Volumetric Ray-Marching Pass (Half-Res / Scaled)
    const cu = this.cloudMat.uniforms;
    cu.uInvProjection.value.copy(this.camera.projectionMatrixInverse);
    cu.uInvView.value.copy(this.camera.matrixWorld);
    cu.uCameraPos.value.copy(this.camera.position);
    cu.uCameraForward.value.copy(_forward);
    cu.uCameraNear.value = this.camera.near;
    cu.uCameraFar.value = this.camera.far;
    cu.uTime.value = this.simTime;
    cu.uFrameIndex.value = this.frameIndex;
    cu.uWorldFraming.value = this.config.worldFraming === 'snowglobe' ? 0 : 1;

    cu.uSunDir.value.set(derived.sunDirection[0], derived.sunDirection[1], derived.sunDirection[2]);
    cu.uSunColor.value.copy(_sunColorVec);
    cu.uSkyZenithTint.value.copy(_zenithVec);
    cu.uSkyHorizonTint.value.copy(_horizonVec);
    cu.uSolarIntensity.value = visualConfig.atmosphere.solarIntensity;
    cu.uHumidity.value = visualConfig.atmosphere.humidity;

    cu.uMorphology.value = MORPHOLOGY_INDEX[this.config.sculpture.morphology];
    cu.uCloudBaseKm.value = derived.effectiveBaseKm;
    cu.uCloudThicknessKm.value = derived.effectiveThicknessKm;
    cu.uDensity.value = derived.effectiveDensity;
    cu.uCoverage.value = derived.effectiveCoverage;
    cu.uErosion.value = derived.effectiveErosion;
    cu.uDomainWarp.value = derived.effectiveWarp;
    cu.uAnvilFactor.value = derived.effectiveAnvil;
    cu.uWispyFactor.value = derived.effectiveWispy;
    cu.uIridescence.value = visualConfig.sculpture.iridescence;

    cu.uWindVector.value.set(derived.windVector[0], derived.windVector[1], derived.windVector[2]);
    cu.uShearVector.value.set(derived.shearVector[0], derived.shearVector[1]);
    cu.uTurbulence.value = visualConfig.atmosphere.turbulence;
    cu.uRainIntensity.value = derived.effectiveRain;
    cu.uSleetIntensity.value = derived.effectiveSleet;
    cu.uSnowIntensity.value = derived.effectiveSnow;
    cu.uVirgaIntensity.value = derived.effectiveVirga;
    cu.uFogDensity.value = derived.effectiveFog;

    cu.uLightningIntensity.value = derived.lightning.intensity;
    cu.uLightningPos.value.set(
      derived.lightning.position[0],
      derived.lightning.position[1],
      derived.lightning.position[2]
    );
    cu.uLightningColor.value.set(
      derived.lightning.color[0],
      derived.lightning.color[1],
      derived.lightning.color[2]
    );

    const stepCap = this.isSoftwareGl
      ? Math.min(this.config.rendering.rayMarchSteps, 36)
      : this.config.rendering.rayMarchSteps;
    cu.uRaySteps.value = stepCap;
    cu.uNoiseOctaves.value = this.config.rendering.noiseOctaves;
    cu.uAnisotropy.value = this.config.rendering.scatteringAnisotropy;
    cu.uCloudShadows.value = this.config.rendering.cloudShadows ? 1.0 : 0.0;

    this.quadMesh.material = this.cloudMat;
    this.renderer.setRenderTarget(this.cloudTarget);
    this.renderer.render(this.quadScene, this.orthoCam);

    // 2. Temporal Accumulation / Reprojection Pass
    const readHist = this.historyTargets[this.historyIndex];
    const writeHist = this.historyTargets[1 - this.historyIndex];
    const tu = this.temporalMat.uniforms;
    tu.uCurrentTex.value = this.cloudTarget.texture;
    tu.uHistoryTex.value = readHist.texture;
    tu.uInvProjection.value.copy(this.camera.projectionMatrixInverse);
    tu.uInvView.value.copy(this.camera.matrixWorld);
    tu.uPrevViewProj.value.copy(this.prevViewProj);
    tu.uCameraPos.value.copy(this.camera.position);
    tu.uTemporalEnabled.value =
      this.config.rendering.temporalAccumulation && !this.isSoftwareGl ? 1.0 : 0.0;
    tu.uResetHistory.value = this.resetHistoryFrames > 0 ? 1.0 : 0.0;

    this.quadMesh.material = this.temporalMat;
    this.renderer.setRenderTarget(writeHist);
    this.renderer.render(this.quadScene, this.orthoCam);

    // 3. Full-Resolution Composite + Sky + Ocean/Shadows + God-Rays + ACES Pass
    _viewProj.multiplyMatrices(
      this.camera.projectionMatrix,
      this.camera.matrixWorldInverse
    );

    const fu = this.compositeMat.uniforms;
    fu.uCloudTex.value = writeHist.texture;
    fu.uInvProjection.value.copy(this.camera.projectionMatrixInverse);
    fu.uInvView.value.copy(this.camera.matrixWorld);
    fu.uViewProj.value.copy(_viewProj);
    fu.uCameraPos.value.copy(this.camera.position);
    fu.uCameraForward.value.copy(_forward);
    fu.uCameraNear.value = this.camera.near;
    fu.uCameraFar.value = this.camera.far;
    fu.uResolution.value.set(width, height);
    fu.uTime.value = this.simTime;
    fu.uWorldFraming.value = this.config.worldFraming === 'snowglobe' ? 0 : 1;
    const environment = getSnowglobeEnvironmentState(this.simTime, this.config.seed);
    fu.uEnvironmentFrom.value = environment.from;
    fu.uEnvironmentTo.value = environment.to;
    fu.uEnvironmentBlend.value = environment.blend;
    fu.uEnvironmentSeed.value = this.config.seed;

    fu.uSunDir.value.copy(cu.uSunDir.value);
    fu.uSunColor.value.copy(_sunColorVec);
    fu.uSkyZenithTint.value.copy(_zenithVec);
    fu.uSkyHorizonTint.value.copy(_horizonVec);
    fu.uSolarIntensity.value = visualConfig.atmosphere.solarIntensity;
    fu.uHumidity.value = visualConfig.atmosphere.humidity;
    fu.uTemperature.value = visualConfig.atmosphere.temperature;
    fu.uFogDensity.value = derived.effectiveFog;
    fu.uIridescence.value = visualConfig.sculpture.iridescence;

    fu.uWindVector.value.copy(cu.uWindVector.value);
    fu.uCloudBaseKm.value = derived.effectiveBaseKm;
    fu.uCloudDensity.value = derived.effectiveDensity;
    fu.uCloudCoverage.value = derived.effectiveCoverage;
    fu.uCloudShadows.value = this.config.rendering.cloudShadows ? 1.0 : 0.0;
    fu.uVolumetricLighting.value = this.config.rendering.volumetricLighting ? 1.0 : 0.0;
    fu.uRainIntensity.value = derived.effectiveRain;
    fu.uPostProcessing.value = this.config.rendering.postProcessing ? 1.0 : 0.0;
    fu.uExposure.value = this.config.rendering.exposure;

    fu.uLightningIntensity.value = derived.lightning.intensity;
    fu.uLightningPos.value.copy(cu.uLightningPos.value);
    fu.uLightningColor.value.copy(cu.uLightningColor.value);
    fu.uLightningBoltSeed.value = derived.lightning.boltSeed;

    this.quadMesh.material = this.compositeMat;
    this.renderer.setRenderTarget(this.postTarget);
    this.renderer.render(this.quadScene, this.orthoCam);

    // 4. Material-aware illustrated finish. Depth comes from the terrain +
    // flora depth prepass; effects are independently switchable and bypassed
    // by the master toggle for a true neutral comparison.
    const pu = this.postMat.uniforms;
    pu.uColorTex.value = this.postTarget.texture;
    pu.uDepthTex.value = this.floraTarget.depthTexture;
    pu.uResolution.value.set(this.postTarget.width, this.postTarget.height);
    pu.uDepthTexel.value.set(1 / this.floraWidth, 1 / this.floraHeight);
    pu.uInvProjection.value.copy(this.camera.projectionMatrixInverse);
    _sunViewVec.set(derived.sunDirection[0], derived.sunDirection[1], derived.sunDirection[2])
      .transformDirection(this.camera.matrixWorldInverse);
    pu.uSunDirView.value.copy(_sunViewVec);
    pu.uNear.value = this.camera.near;
    pu.uFar.value = this.camera.far;
    pu.uEnabled.value = this.config.rendering.postProcessing ? 1.0 : 0.0;
    pu.uCelEnabled.value = this.config.rendering.celShading === false ? 0.0 : 1.0;
    pu.uEdgeEnabled.value = this.config.rendering.edgeDefinition === false ? 0.0 : 1.0;
    pu.uFloraOutlineEnabled.value = this.config.rendering.floraOutlines === false ? 0.0 : 1.0;
    pu.uFloraOutlineStrength.value = this.config.rendering.floraOutlineStrength ?? 0.90;
    pu.uFloraOutlineWidth.value = this.config.rendering.floraOutlineWidth ?? 1.8;
    pu.uAoEnabled.value = this.config.rendering.ambientOcclusion === false ? 0.0 : 1.0;
    pu.uBloomEnabled.value = this.config.rendering.bloom ? 1.0 : 0.0;

    this.quadMesh.material = this.postMat;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.quadScene, this.orthoCam);

    // Swap history buffers & update previous view-projection matrix
    this.historyIndex = 1 - this.historyIndex;
    this.prevViewProj.copy(_viewProj);
    if (this.resetHistoryFrames > 0) this.resetHistoryFrames--;
    this.frameIndex++;
  }

  private afterDraw(cb: () => void): void {
    const sync = this.gl.fenceSync(this.gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    this.gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) this.gl.deleteSync(sync);
        return;
      }
      const state = sync ? this.gl.getSyncParameter(sync, this.gl.SYNC_STATUS) : this.gl.SIGNALED;
      if (state === this.gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) this.gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;

      const now = performance.now();
      const rawDt = Math.min(0.1, Math.max(0.001, (now - this.lastWallTime) / 1000));
      this.lastWallTime = now;

      if (!this.config.paused) {
        this.simTime += rawDt * this.config.timeScale;
      }

      this.renderFrame(rawDt);

      // Update FPS & dynamic resolution diagnostics every ~350ms
      this.fpsAccumTime += rawDt;
      this.fpsFrameCount++;
      if (this.fpsAccumTime >= 0.35) {
        this.currentFps = Math.round(this.fpsFrameCount / this.fpsAccumTime);
        this.currentFrameMs = (this.fpsAccumTime / this.fpsFrameCount) * 1000;
        this.fpsAccumTime = 0;
        this.fpsFrameCount = 0;

        // Dynamic resolution scaling with hysteresis
        if (
          this.config.rendering.dynamicResolution &&
          !this.isSoftwareGl &&
          now - this.lastScaleUpdateTime > 1200
        ) {
          if (this.currentFrameMs > 20.5 && this.dynamicScaleMult > 0.65) {
            this.dynamicScaleMult = clamp(this.dynamicScaleMult - 0.08, 0.65, 1.0);
            this.lastScaleUpdateTime = now;
          } else if (this.currentFrameMs < 13.0 && this.dynamicScaleMult < 1.0) {
            this.dynamicScaleMult = clamp(this.dynamicScaleMult + 0.05, 0.65, 1.0);
            this.lastScaleUpdateTime = now;
          }
        } else if (!this.config.rendering.dynamicResolution) {
          this.dynamicScaleMult = 1.0;
        }

        this.callbacks.onDiagnostics?.(
          {
            fps: this.currentFps,
            frameTimeMs: Number(this.currentFrameMs.toFixed(1)),
            renderWidth: this.scaledWidth,
            renderHeight: this.scaledHeight,
            effectiveScale: Number(this.computeEffectiveScale().toFixed(2)),
            backendLabel: this.isSoftwareGl ? 'WebGL 2 (Software)' : 'WebGL 2 (GPU)',
            webgpuSupported: this.webgpuSupported,
            webgpuAdapterName: this.webgpuAdapterName,
            isSoftwareGl: this.isSoftwareGl,
          },
          this.lastDerived,
          this.simTime
        );
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;

    const onResize = () => {
      const w = Math.max(1, this.container.clientWidth || window.innerWidth);
      const h = Math.max(1, this.container.clientHeight || window.innerHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.resetHistoryFrames = 2;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      this.isPointerDragging = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      dom.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!this.isPointerDragging) return;
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;

      if (this.config.cameraMode === 'orbit') {
        this.orbitYaw -= dx * 0.0055;
        this.orbitPitch = clamp(this.orbitPitch - dy * 0.0055, -1.15, 0.42);
      } else if (this.config.cameraMode === 'free') {
        this.freeYaw += dx * 0.0042;
        this.freePitch = clamp(this.freePitch - dy * 0.0042, -1.35, 1.35);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      this.isPointerDragging = false;
      if (dom.hasPointerCapture(e.pointerId)) {
        dom.releasePointerCapture(e.pointerId);
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (this.config.cameraMode === 'orbit') {
        const minR = this.config.worldFraming === 'snowglobe' ? 1.8 : 3.0;
        this.orbitRadius = clamp(this.orbitRadius + e.deltaY * 0.008, minR, 26.0);
      } else if (this.config.cameraMode === 'free') {
        this.camera.getWorldDirection(_forward);
        this.freePos.addScaledVector(_forward, -e.deltaY * 0.006);
        this.freePos.y = clamp(this.freePos.y, 0.14, 16.0);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      this.keysPressed.add(e.key.toLowerCase());
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.keysPressed.delete(e.key.toLowerCase());
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      this.callbacks.onContextLost?.();
    };

    const onContextRestored = () => {
      this.resetHistoryFrames = 2;
      this.callbacks.onContextRestored?.();
    };

    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('pointercancel', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: false });
    dom.addEventListener('webglcontextlost', onContextLost);
    dom.addEventListener('webglcontextrestored', onContextRestored);

    this.unbindEvents = () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('pointercancel', onPointerUp);
      dom.removeEventListener('wheel', onWheel);
      dom.removeEventListener('webglcontextlost', onContextLost);
      dom.removeEventListener('webglcontextrestored', onContextRestored);
    };
  }

  private unbindEvents: () => void = () => {};

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.unbindEvents();

    this.textures.dispose();
    this.terrainField.dispose();
    this.floraSystem.dispose();
    this.floraMat.dispose();
    this.terrainDepthMesh.geometry.dispose();
    this.terrainDepthMaterial.dispose();
    this.floraTarget.depthTexture?.dispose();
    this.floraTarget.dispose();
    this.postTarget.dispose();
    this.postMat.dispose();
    this.cloudTarget.dispose();
    this.historyTargets[0].dispose();
    this.historyTargets[1].dispose();
    this.quadGeo.dispose();
    this.cloudMat.dispose();
    this.temporalMat.dispose();
    this.compositeMat.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
