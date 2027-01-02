import {createPalette} from '@kubohiroya/turbowarp-runtime-adapter/palette';
import {ClassAliasMap, type ClassAliases} from './class-aliases.js';
import {PALETTE} from './palette.js';
import {extensionConfig} from './config.js';
import {fixedInputRegistration} from './fixed-input-editors.js';
import definitions from './block-definitions.json' with {type: 'json'};
import {
  COMPUTE_MODES,
  normalizeComputeMode,
  type ComputeBackendSelection,
  type ComputeMode
} from './compute-backend.js';
import {FEATURE_FLAGS, type FeatureFlags} from './config/feature-flags.js';
import {
  confidenceMultiplier,
  DEFAULT_POSE_BONE_STYLE,
  DEFAULT_POSE_JOINT_STYLE,
  DEFAULT_POSE_OVERLAY_CONFIDENCE_SCALING,
  isPoseKeypointName,
  POSE_BONE_CONNECTIONS,
  POSE_KEYPOINT_NAMES,
  type PoseKeypointName,
  type PoseOverlayConfidenceProperty,
  type PoseOverlayKeypoint
} from './pose-overlay.js';
import type {
  CameraAcquireOptions,
  CameraLease,
  CameraSourceRuntime
} from '@kubohiroya/turbowarp-camera-source/runtime';
import {packageMetadata} from './package-metadata.js';

/**
 * Where Camera Source puts itself on the VM runtime.
 *
 * Declared here rather than imported as a value, because this file is bundled into a single-file
 * extension and no dependency's code has ever been inlined into it. The key and the member read
 * below are pinned against Camera Source's own published constant and narrowing function in the
 * tests, which import both and are not shipped, so a rename upstream fails here rather than
 * silently reading an absent extension as "not loaded".
 */
const CAMERA_SOURCE_RUNTIME_KEY = 'ext_kubohiroyacamerasource';

function readCameraSource(runtime: unknown): CameraSourceRuntime | undefined {
  if (typeof runtime !== 'object' || runtime === null) return undefined;
  const candidate = (runtime as Record<string, unknown>)[CAMERA_SOURCE_RUNTIME_KEY];
  if (typeof candidate !== 'object' || candidate === null) return undefined;
  const {acquireCamera} = candidate as {acquireCamera?: unknown};
  return typeof acquireCamera === 'function' ? (candidate as CameraSourceRuntime) : undefined;
}

export const EXTENSION_ID = 'kubohiroyatm';
export const VERSION = `${packageMetadata.version}-typescript`;
export const DOCS_URI = 'https://kubohiroya.github.io/turbowarp-teachable-machine/';
export const ACCUMULATED_POSE_CHANGED_EVENT = 'TM_ACCUMULATED_POSE_CHANGED';
/** The readback canvas size every downstream frame reader is written against. */
export const CAMERA_FRAME_WIDTH = 320;
export const CAMERA_FRAME_HEIGHT = 240;

export const BLOCK_ICON_URI = extensionConfig.blockIconURI;

export type RecognitionMode = 'pose' | 'image' | 'audio';

/** Where the square the model saw sits inside the camera's frame. */
export interface PoseCropWindow {
  readonly left: number;
  readonly top: number;
  readonly size: number;
}

/**
 * Put keypoints where the preview shows them: in the camera frame's own space.
 *
 * The model sees a square centre crop with the pixels mirrored, so a keypoint comes back measured
 * from the mirrored square's left edge. Undoing the mirror and adding the crop's offset puts it
 * back on the frame, which is what the preview shows and what the overlay's viewBox spans. The
 * preview's own mirroring is a CSS transform over both the video and the overlay, so these
 * coordinates stay in frame space either way.
 */
export function mapKeypointsToFrame(keypoints: unknown, crop: PoseCropWindow, mirrored = true) {
  if (!Array.isArray(keypoints) || !(crop.size > 0)) return keypoints;
  return keypoints.map((keypoint) => {
    if (typeof keypoint !== 'object' || keypoint === null) return keypoint;
    const position = (keypoint as {position?: {x?: unknown; y?: unknown}}).position;
    const x = Number(position?.x);
    const y = Number(position?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return keypoint;
    return {
      ...keypoint,
      // The overlay works in raw frame coordinates. A mirrored input reflects x once more here;
      // an unmirrored input was never reflected, so its x maps straight across.
      position: {...position, x: crop.left + (mirrored ? crop.size - x : x), y: crop.top + y}
    };
  });
}

export interface TeachableMachineRuntime {
  Webcam: new (width: number, height: number, flipHorizontal: boolean) => any;
  load?(modelURL: string, metadataURL: string): Promise<any>;
  loadFromFiles?(model: File, weights: File, metadata: File): Promise<any>;
}

export interface TeachableMachineAudioRuntime {
  load(modelURL: string, metadataURL: string): Promise<any>;
}

export type TMRuntime = TeachableMachineRuntime;

/**
 * The compute-backend control surface published by the reviewed browser runtime
 * as `globalThis.tmCompute`. Hosts that preload their own runtime can inject an
 * equivalent object instead.
 */
export interface TMComputeController {
  select(mode?: unknown): Promise<ComputeBackendSelection>;
  getSelection(): ComputeBackendSelection | null;
  getBackend(): string;
}

export interface TMExtensionDependencies {
  runtime?: TeachableMachineRuntime;
  poseRuntime?: TeachableMachineRuntime;
  imageRuntime?: TeachableMachineRuntime;
  audioRuntime?: TeachableMachineAudioRuntime;
  compute?: TMComputeController;
  computeMode?: ComputeMode;
  allowRemoteLibraries?: boolean;
  onAccumulatedPoseChanged?: (event: AccumulatedPoseChangedEventV2) => void;
}

export interface AccumulatedPoseChangedEventV2 {
  version: 2;
  poseName: string;
  previousPoseName: string;
  score: number;
  reason: 'recognition' | 'reset' | 'stop';
  timestamp: number;
}

export const BROWSER_RUNTIME_URL =
  `https://cdn.jsdelivr.net/npm/${packageMetadata.name}@${packageMetadata.version}/dist/runtime.js`;

const POSITION_ITEMS = [
  {text: 'top left', value: 'top-left'},
  {text: 'top right', value: 'top-right'},
  {text: 'bottom left', value: 'bottom-left'},
  {text: 'bottom right', value: 'bottom-right'},
  {text: 'center', value: 'center'},
  {text: 'full stage', value: 'full-stage'}
];

const POSITION_ALIASES: Record<string, string> = {
  左上: 'top-left', 右上: 'top-right', 左下: 'bottom-left', 右下: 'bottom-right',
  中央: 'center', ステージ全体: 'full-stage',
  'top-left': 'top-left', 'top-right': 'top-right', 'bottom-left': 'bottom-left',
  'bottom-right': 'bottom-right', center: 'center', 'full-stage': 'full-stage'
};

const PREVIEW_MIRRORING_ITEMS = [
  {text: 'mirrored', value: 'mirrored'},
  {text: 'unmirrored', value: 'unmirrored'}
];

const PREVIEW_MIRRORING_ALIASES: Record<string, boolean> = {
  mirrored: true,
  unmirrored: false,
  mirror: true,
  normal: false,
  '左右反転': true,
  'そのまま': false
};

const COMPUTE_MODE_ITEMS: ReadonlyArray<{text: string; value: ComputeMode}> = COMPUTE_MODES.map(
  (value) => ({text: value, value})
);

const RECOGNITION_MODE_ITEMS: ReadonlyArray<{text: string; value: RecognitionMode}> = [
  {text: 'pose', value: 'pose'},
  {text: 'image', value: 'image'},
  {text: 'audio', value: 'audio'}
];

const RECOGNITION_MODE_ALIASES: Record<string, RecognitionMode> = {
  pose: 'pose',
  poses: 'pose',
  body: 'pose',
  image: 'image',
  images: 'image',
  object: 'image',
  card: 'image',
  marker: 'image',
  audio: 'audio',
  sound: 'audio',
  voice: 'audio',
  microphone: 'audio',
  mic: 'audio',
  'ポーズ': 'pose',
  '姿勢': 'pose',
  '画像': 'image',
  '物体': 'image',
  'カード': 'image',
  '記号': 'image',
  '音声': 'audio',
  '音': 'audio',
  '声': 'audio',
  'マイク': 'audio'
};

const POSE_OVERLAY_VISIBILITY_ITEMS = [
  {text: 'on', value: 'on'},
  {text: 'off', value: 'off'}
];

const POSE_OVERLAY_VISIBILITY_ALIASES: Record<string, boolean> = {
  on: true,
  off: false,
  show: true,
  hide: false,
  true: true,
  false: false,
  表示: true,
  非表示: false
};

const POSE_CONFIDENCE_PROPERTY_ITEMS: ReadonlyArray<{
  text: string;
  value: PoseOverlayConfidenceProperty;
}> = [
  {text: 'joint opacity', value: 'joint-opacity'},
  {text: 'joint radius', value: 'joint-radius'},
  {text: 'bone opacity', value: 'bone-opacity'},
  {text: 'bone width', value: 'bone-width'}
];

const CAMERA_SELECTION_ITEMS = [
  {text: 'default camera', value: 'default'},
  {text: 'front camera', value: 'front'},
  {text: 'back camera', value: 'back'}
];

const CAMERA_SELECTION_ALIASES: Record<string, string> = {
  default: 'default',
  front: 'front',
  back: 'back',
  user: 'front',
  environment: 'back',
  '既定': 'default',
  'インカメラ': 'front',
  '前面カメラ': 'front',
  '背面カメラ': 'back'
};

type CameraPreference = 'default' | 'front' | 'back';

type ResolvedCameraSelection =
  | {kind: 'preference'; value: CameraPreference}
  | {kind: 'device'; value: string};

const loadingPromises = new Map<string, Promise<void>>();

function normalizePosition(value: unknown): string {
  return POSITION_ALIASES[String(value ?? 'bottom-right')] ?? 'bottom-right';
}

function normalizePreviewMirroring(value: unknown): boolean {
  return PREVIEW_MIRRORING_ALIASES[String(value ?? 'mirrored').trim().toLowerCase()] ?? true;
}

function normalizeRecognitionMode(value: unknown): RecognitionMode {
  return RECOGNITION_MODE_ALIASES[String(value ?? 'pose').trim().toLowerCase()] ?? 'pose';
}

function normalizeCameraSelection(value: unknown): ResolvedCameraSelection {
  const selection = String(value ?? 'default').trim();
  const normalized = CAMERA_SELECTION_ALIASES[selection.toLowerCase() || 'default'];
  if (normalized === 'default' || normalized === 'front' || normalized === 'back') {
    return {kind: 'preference', value: normalized};
  }
  return {kind: 'device', value: selection};
}

function normalizePoseOverlayVisibility(value: unknown): boolean {
  return POSE_OVERLAY_VISIBILITY_ALIASES[String(value ?? 'on').trim().toLowerCase()] ?? true;
}

function normalizePoseStyleNumber(value: unknown, fallback: number, maximum?: number): number {
  const number = value === '' ? fallback : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(0, maximum === undefined ? number : Math.min(maximum, number));
}

function normalizePoseColor(value: unknown, fallback: string): string {
  const color = String(value ?? '').trim();
  return color || fallback;
}

function cameraConstraints(selection: ResolvedCameraSelection): MediaTrackConstraints | undefined {
  if (selection.kind === 'device') return {deviceId: {exact: selection.value}};
  if (selection.value === 'front') return {facingMode: {ideal: 'user'}};
  if (selection.value === 'back') return {facingMode: {ideal: 'environment'}};
  return undefined;
}

function scriptLoadedFor(src: string): boolean {
  if (src === BROWSER_RUNTIME_URL) {
    return (
      typeof globalThis.tf !== 'undefined' &&
      typeof globalThis.tmPose !== 'undefined' &&
      typeof globalThis.tmImage !== 'undefined' &&
      typeof globalThis.tmAudio !== 'undefined'
    );
  }
  return false;
}

export function loadScript(src: string): Promise<void> {
  if (scriptLoadedFor(src)) return Promise.resolve();

  const active = loadingPromises.get(src);
  if (active) return active;

  const existing = Array.from(document.scripts).find((script) => script.src === src);
  if (existing?.dataset.kubohiroyatmLoaded === 'true') return Promise.resolve();

  const promise = new Promise<void>((resolve, reject) => {
    const script = existing ?? document.createElement('script');
    const cleanup = () => {
      script.removeEventListener('load', handleLoad);
      script.removeEventListener('error', handleError);
    };
    const handleLoad = () => {
      cleanup();
      script.dataset.kubohiroyatmLoaded = 'true';
      resolve();
    };
    const handleError = () => {
      cleanup();
      loadingPromises.delete(src);
      reject(new Error('TM: Failed to load script: ' + src));
    };

    script.addEventListener('load', handleLoad, {once: true});
    script.addEventListener('error', handleError, {once: true});

    if (!existing) {
      script.src = src;
      document.head.appendChild(script);
    } else {
      queueMicrotask(() => {
        if (scriptLoadedFor(src)) handleLoad();
      });
    }
  });

  loadingPromises.set(src, promise);
  return promise;
}

function rectanglesIntersect(left: DOMRect, right: DOMRect): boolean {
  return left.right > right.left && left.left < right.right && left.bottom > right.top && left.top < right.bottom;
}

function canvasScore(width: number, height: number): number {
  if (width <= 0 || height <= 0) return Number.NEGATIVE_INFINITY;
  const area = width * height;
  const aspectPenalty = Math.abs(width / height - 4 / 3);
  return area / (1 + aspectPenalty * 4);
}

function isDocumentHidden(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden';
}

/**
 * Initialize the camera canvas before Teachable Machine or TensorFlow.js requests its context.
 * The camera path is independent of the selected compute mode: whichever backend recognition runs
 * on, TM intentionally uses the browser's normal Canvas2D context here. Its one-draw/one-read
 * camera path does not demonstrate a repeatable end-to-end benefit from forcing a
 * readback-optimized context, and the legacy backend parameter remains accepted for compatibility.
 */
export function initializeCameraReadbackContext(
  canvas: unknown,
  _tensorflowBackend?: string | null
): CanvasRenderingContext2D {
  if (
    typeof canvas !== 'object' ||
    canvas === null ||
    typeof (canvas as {getContext?: unknown}).getContext !== 'function'
  ) {
    throw new Error('TM: Webcam canvas does not provide a 2D context.');
  }
  const context = (canvas as HTMLCanvasElement).getContext('2d');
  if (!context) throw new Error('TM: Webcam canvas 2D context is unavailable.');
  return context;
}

export class TMExtension {
  [key: string]: any;
  private classAliases = new ClassAliasMap();
  private classAliasRevision = 0;
  private readonly palette = createPalette(EXTENSION_ID, PALETTE);
  private poseOverlayViewportRevision = 0;
  private readonly handlePosePreviewResize = () => this.updatePoseOverlayViewBox();

  constructor(
    featureFlags: Partial<FeatureFlags> = {},
    dependencies: TMExtensionDependencies = {}
  ) {
    this.featureFlags = {...FEATURE_FLAGS, ...featureFlags};
    this.tmPoseRuntime = dependencies.poseRuntime ?? dependencies.runtime ?? null;
    this.tmImageRuntime = dependencies.imageRuntime ?? null;
    this.tmAudioRuntime = dependencies.audioRuntime ?? null;
    this.tmComputeRuntime = dependencies.compute ?? null;
    this.computeMode = normalizeComputeMode(dependencies.computeMode);
    this.computeSelection = null;
    this.modelOwnedByExtension = false;
    this.allowRemoteLibraries = dependencies.allowRemoteLibraries ?? true;
    this.onAccumulatedPoseChanged = dependencies.onAccumulatedPoseChanged ?? null;
    this.recognitionMode = 'pose';
    this.modelURL = '';
    this.model = null;
    this.webcam = null;
    this.cameraLease = null;
    this.cameraRunning = false;
    this.cameraSelection = 'default';
    this.cameraSelectionIsDeviceId = false;
    this.cameraDevices = [];
    this.activeCameraDeviceId = '';
    this.activeCameraDeviceName = '';
    this.cameraSelectionQueue = Promise.resolve();
    this.recognizing = false;
    this.audioListening = false;
    this.loopStarted = false;
    this.loopGeneration = 0;
    this.activeModelOperations = new Map();
    this.currentPoseName = '';
    this.score = 0;
    this.predictions = Object.create(null);
    this.accumulationCoefficient = 1;
    this.decayCoefficient = 0.9;
    this.activeDecayCoefficient = 0.9;
    this.accumulatedPoseThreshold = 0;
    this.accumulatedPoseName = '';
    this.accumulatedScore = 0;
    this.accumulatedPredictions = Object.create(null);
    this.lastAccumulationTime = null;
    this.previewOpacity = 0.6;
    this.previewPosition = 'bottom-right';
    this.previewMirrored = true;
    this.recognitionMirrored = true;
    this.previewVisible = true;
    this.previewCanvas = null;
    this.previewStageElement = null;
    this.poseOverlayVisible = true;
    this.poseOverlayMinimumConfidence = 0.5;
    this.poseJointStyles = Object.fromEntries(
      POSE_KEYPOINT_NAMES.map((part) => [part, {...DEFAULT_POSE_JOINT_STYLE}])
    );
    this.poseBoneStyle = {...DEFAULT_POSE_BONE_STYLE};
    this.poseConfidenceScaling = {...DEFAULT_POSE_OVERLAY_CONFIDENCE_SCALING};
    this.poseOverlaySvg = null;
    this.poseOverlayJointElements = new Map();
    this.poseOverlayBoneElements = [];
    this.latestPoseKeypoints = [];
    this.cameraMs = 0;
    this.modelLoadMs = 0;
    this.firstRecognitionMs = 0;
    this.lastError = '';
    this.accumulatedPosePausedForBackground = isDocumentHidden();
    this.visibilityChangeListener = () => this.handleDocumentVisibilityChange();
    if (this.featureFlags.temporalPoseScoring && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.visibilityChangeListener);
    }
  }

  private readonly fixedEditors = fixedInputRegistration(typeof Scratch === 'undefined' ? undefined : Scratch);

  /** The button under the blocks. */
  toggleMoreBlocks(): void {
    this.palette.toggleMore(Scratch.vm?.extensionManager);
  }

  getInfo() {
    const visibleOpcodes = definitions.blocks.filter((block: any) => !block.featureFlag || this.featureFlags[block.featureFlag]).map((block: any) => `${EXTENSION_ID}_${block.opcode}`);
    this.fixedEditors.ensure(visibleOpcodes);
    return {
      id: EXTENSION_ID,
      name: Scratch.translate(definitions.extensionName),
      docsURI: DOCS_URI,
      blockIconURI: BLOCK_ICON_URI,
      blocks: this.palette.arrange(Scratch, definitions.blocks
        .filter((block: any) => !block.featureFlag || this.featureFlags[block.featureFlag])
        .map((block: any) => ({
          opcode: block.opcode,
          blockType: Scratch.BlockType[block.blockType],
          text: Scratch.translate(block.text),
          ...(block.disableMonitor ? {disableMonitor: true} : {}),
          ...(block.arguments ? {
            arguments: Object.fromEntries(Object.entries(block.arguments).map(([name, argument]: [string, any]) => [
              name,
              {
                type: Scratch.ArgumentType[argument.type],
                defaultValue: argument.defaultValue,
                ...(argument.menu ? {menu: argument.menu} : {})
              }
            ]))
          } : {})
        }))) as Array<Record<string, unknown> & {opcode?: string; hideFromPalette?: boolean}>,
      menus: {
        positionMenu: {
          ...definitions.menus.positionMenu,
          items: POSITION_ITEMS.map((item) => ({text: Scratch.translate(item.text), value: item.value}))
        },
        previewMirroringMenu: {
          ...definitions.menus.previewMirroringMenu,
          items: PREVIEW_MIRRORING_ITEMS.map((item) => ({text: Scratch.translate(item.text), value: item.value}))
        },
        recognitionMirroringMenu: {
          ...definitions.menus.recognitionMirroringMenu,
          items: PREVIEW_MIRRORING_ITEMS.map((item) => ({text: Scratch.translate(item.text), value: item.value}))
        },
        recognitionModeMenu: {
          ...definitions.menus.recognitionModeMenu,
          items: RECOGNITION_MODE_ITEMS.map((item) => ({
            text: Scratch.translate(item.text),
            value: item.value
          }))
        },
        computeModeMenu: {
          ...definitions.menus.computeModeMenu,
          items: COMPUTE_MODE_ITEMS.map((item) => ({
            text: Scratch.translate(item.text),
            value: item.value
          }))
        },
        poseOverlayVisibilityMenu: {
          ...definitions.menus.poseOverlayVisibilityMenu,
          items: POSE_OVERLAY_VISIBILITY_ITEMS.map((item) => ({
            text: Scratch.translate(item.text),
            value: item.value
          }))
        },
        poseKeypointMenu: {
          ...definitions.menus.poseKeypointMenu,
          items: POSE_KEYPOINT_NAMES.map((part) => ({text: part, value: part}))
        },
        poseConfidencePropertyMenu: {
          ...definitions.menus.poseConfidencePropertyMenu,
          items: POSE_CONFIDENCE_PROPERTY_ITEMS.map((item) => ({
            text: Scratch.translate(item.text),
            value: item.value
          }))
        },
        cameraMenu: {
          ...definitions.menus.cameraMenu,
          items: 'getCameraMenuItems'
        }
      }
    };
  }

  versionReporter() { return VERSION; }
  setLastError(error) { this.lastError = String(error?.message ?? error); }

  setRecognitionMode(args) {
    const mode = normalizeRecognitionMode(args.MODE);
    if (mode === this.recognitionMode) return;
    if (this.recognizing) {
      throw new Error('Teachable Machine: Stop recognition before changing recognition mode.');
    }
    if (this.cameraRunning) {
      throw new Error('Teachable Machine: Stop the camera before changing recognition mode.');
    }
    this.recognitionMode = mode;
    this.model = null;
    this.modelOwnedByExtension = false;
    this.modelURL = '';
    this.modelLoadMs = 0;
    this.firstRecognitionMs = 0;
    this.currentPoseName = '';
    this.score = 0;
    this.predictions = Object.create(null);
    this.clearPoseOverlay();
    this.resetAccumulatedPose();
  }

  recognitionModeReporter() {
    return this.recognitionMode;
  }

  activeComputeRuntime(): TMComputeController | null {
    if (this.tmComputeRuntime) return this.tmComputeRuntime;
    const runtime = (globalThis as {tmCompute?: TMComputeController}).tmCompute;
    return runtime && typeof runtime.select === 'function' ? runtime : null;
  }

  /**
   * TensorFlow.js binds every tensor to the backend that was active when the
   * tensor was created, so the backend is negotiated before any model loads. A
   * host that preloads a runtime without a compute controller keeps whatever
   * backend TensorFlow.js selected for itself.
   */
  async ensureComputeBackend(): Promise<ComputeBackendSelection | null> {
    const compute = this.activeComputeRuntime();
    if (!compute) return null;
    const selection = await compute.select(this.computeMode);
    this.computeSelection = selection;
    if (selection.fallback) {
      this.setLastError(
        new Error(
          `Teachable Machine: The ${selection.requested} compute backend was unavailable, ` +
            `so ${selection.backend} is in use.`
        )
      );
    }
    return selection;
  }

  async setComputeMode(args) {
    const mode = normalizeComputeMode(args.MODE, this.computeMode);
    if (mode === this.computeMode) return;
    if (this.recognizing) {
      throw new Error('Teachable Machine: Stop recognition before changing the compute mode.');
    }
    if (this.model && !this.modelOwnedByExtension) {
      throw new Error(
        'Teachable Machine: Release the prepared model before changing the compute mode.'
      );
    }
    const previousModel = this.model;
    this.computeMode = mode;
    this.computeSelection = null;
    this.model = null;
    this.modelOwnedByExtension = false;
    this.modelLoadMs = 0;
    this.firstRecognitionMs = 0;
    // Model weights live in the memory of the backend that loaded them, so the
    // previous copy is released instead of being stranded in a backend that
    // nothing reads from again.
    if (previousModel) await this.releaseOwnedModel(previousModel);
    if (this.activeComputeRuntime()) await this.ensureComputeBackend();
  }

  async releaseOwnedModel(model: object): Promise<void> {
    try {
      await this.waitForPreparedModelIdle(model);
      await (model as {dispose?: () => void | Promise<void>}).dispose?.();
    } catch (error) {
      this.setLastError(error);
    }
  }

  computeModeReporter() {
    return this.computeMode;
  }

  computeBackendReporter() {
    const compute = this.activeComputeRuntime();
    if (!compute) return '';
    return this.computeSelection?.backend ?? compute.getBackend() ?? '';
  }

  setModelURL(args) {
    this.modelURL = String(args.URL || '').trim();
    if (this.modelURL && !this.modelURL.endsWith('/')) this.modelURL += '/';
    this.model = null;
    this.modelLoadMs = 0;
    this.firstRecognitionMs = 0;
  }

  activeRuntime(): TeachableMachineRuntime | TeachableMachineAudioRuntime | null {
    if (this.recognitionMode === 'audio') return this.tmAudioRuntime;
    return this.recognitionMode === 'image' ? this.tmImageRuntime : this.tmPoseRuntime;
  }

  async ensureLibrariesLoaded() {
    if (this.activeRuntime()) {
      // A host without a compute controller keeps its original scheduling.
      if (this.activeComputeRuntime()) await this.ensureComputeBackend();
      return;
    }
    if (!this.allowRemoteLibraries) {
      throw new Error('Teachable Machine: A preloaded runtime is required.');
    }
    if (
      typeof globalThis.tf === 'undefined' ||
      typeof globalThis.tmPose === 'undefined' ||
      typeof globalThis.tmImage === 'undefined' ||
      typeof globalThis.tmAudio === 'undefined'
    ) {
      await loadScript(BROWSER_RUNTIME_URL);
    }
    if (
      typeof globalThis.tf === 'undefined' ||
      typeof globalThis.tmPose === 'undefined' ||
      typeof globalThis.tmImage === 'undefined' ||
      typeof globalThis.tmAudio === 'undefined'
    ) {
      throw new Error('Teachable Machine: The reviewed browser runtime could not be loaded.');
    }
    this.tmPoseRuntime = globalThis.tmPose;
    this.tmImageRuntime = globalThis.tmImage;
    this.tmAudioRuntime = globalThis.tmAudio;
    await this.ensureComputeBackend();
  }

  cleanupCameraResources() {
    const lease = this.cameraLease;
    this.cameraLease = null;
    const video = this.webcam?.webcam;
    if (lease) {
      // The lease owns the stream, and Camera Source stops it when the last lease goes. Nothing
      // here touches the element either: it is shared, so detaching its stream would take the
      // frames from every other consumer of the same camera.
      //
      // Released without awaiting because this runs from synchronous teardown. Camera Source
      // forgets the lease before anything asynchronous, so a later acquisition already sees it
      // gone.
      void lease.release();
    } else if (video?.srcObject) {
      video.srcObject.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    }
    this.previewCanvas?.removeEventListener?.('resize', this.handlePosePreviewResize);
    this.previewCanvas?.parentNode?.removeChild(this.previewCanvas);
    this.poseOverlaySvg?.parentNode?.removeChild(this.poseOverlaySvg);
    this.previewCanvas = null;
    this.previewStageElement = null;
    this.poseOverlaySvg = null;
    this.poseOverlayJointElements = new Map();
    this.poseOverlayBoneElements = [];
    this.latestPoseKeypoints = [];
    this.webcam = null;
    this.cameraRunning = false;
    this.activeCameraDeviceId = '';
    this.activeCameraDeviceName = '';
    this.loopStarted = false;
    this.loopGeneration += 1;
  }

  async startCamera() {
    if (this.recognitionMode === 'audio') {
      throw new Error('Teachable Machine: Audio mode uses the microphone through start recognition.');
    }
    if (this.cameraRunning && this.webcam) {
      this.attachPreviewToStage();
      return;
    }
    try {
      this.lastError = '';
      const startedAt = performance.now();
      await this.ensureLibrariesLoaded();
      const runtime = this.activeRuntime();
      if (!runtime) throw new Error('Teachable Machine: Runtime is unavailable.');
      if (!('Webcam' in runtime)) {
        throw new Error('Teachable Machine: Camera runtime is unavailable in the current mode.');
      }
      this.webcam = new runtime.Webcam(CAMERA_FRAME_WIDTH, CAMERA_FRAME_HEIGHT, true);
      const selection = this.resolvedCameraSelection();
      const lease = await this.acquireSharedCamera();
      if (lease) {
        this.cameraLease = lease;
        // Injecting the element is what keeps `setup()` away from `getUserMedia`, and Camera
        // Source has already played it, so there is nothing to play either.
        this.webcam.webcam = lease.getFrameSource().element;
      }
      if (!this.webcam.webcam) {
        const element = await this.openCameraElement(cameraConstraints(selection));
        if (element) this.webcam.webcam = element;
      }
      // An element of our own leaves `setup()` nothing to open, so its 640 never runs. Only a
      // browser without `getUserMedia` reaches the second branch, where the library tries, and
      // fails, in its own words.
      if (this.webcam.webcam) await this.webcam.setup();
      else await this.webcam.setup(cameraConstraints(selection));
      this.ensureCameraCanvas();
      initializeCameraReadbackContext(this.webcam.canvas);
      if (!lease) await this.webcam.play();
      this.attachPreviewToStage();
      this.cameraRunning = true;
      try {
        await this.refreshCameraDevices();
      } catch {
        // Camera capture can still work when device enumeration is unavailable.
      }
      this.updateActiveCameraInfo();
      this.cameraMs = Math.round(performance.now() - startedAt);
      this.startLoopIfNeeded();
    } catch (error) {
      this.cleanupCameraResources();
      this.setLastError(error);
      throw error;
    }
  }

  /**
   * Give the camera the readback canvas `setup()` did not build.
   *
   * Upstream creates that canvas inside the same branch that opens the camera, so an injected
   * element skips the canvas with the `getUserMedia` call. 3.4.0 shipped assuming the two were
   * separate, and every leased start then failed at the first context request with "Webcam canvas
   * does not provide a 2D context" -- which is to say pose recognition did not start at all
   * wherever Camera Source was present. The canvas built here is the one upstream would have
   * built, so the mirrored centre crop every downstream reader expects is unchanged.
   */
  ensureCameraCanvas() {
    if (!this.webcam || this.webcam.canvas) return;
    const canvas = document.createElement('canvas');
    canvas.width = this.webcam.width ?? CAMERA_FRAME_WIDTH;
    canvas.height = this.webcam.height ?? CAMERA_FRAME_HEIGHT;
    this.webcam.canvas = canvas;
  }

  /**
   * A lease on the shared camera, or null when Camera Source is not loaded.
   *
   * Camera Source owns the device and decides when a stream stops, which is what lets one camera
   * serve pose recognition and anything else reading frames at the same time. It is a separate
   * TurboWarp extension, and this one is also distributed for standalone URL loading, so its
   * absence is ordinary rather than a failure: the self-acquired path stays for it.
   *
   * One camera id for every visual recognition mode. Opening a second device for a work that
   * recognises both poses and images is not what sharing is for, and `pose` is the role name
   * Camera Source's own documentation uses for this consumer.
   */
  /**
   * Open the camera here, so the frames arrive at the resolution the camera itself offers.
   *
   * `Webcam.setup()` hands its options to `getWebcam`, which overwrites `options.width` with 640
   * before every `getUserMedia` call it makes. A 1080p camera then negotiates 640x360 with
   * `resizeMode: "crop-and-scale"` -- the browser downscales, and the native frame is gone before
   * anything here can show it. The constraint cannot be passed around, only avoided: `setup()`
   * skips `getWebcam` entirely once the element is there, which is the door the Camera Source
   * lease already goes through.
   *
   * No size is asked for. That is deliberate, and it is what Camera Source passes too: both paths
   * leave the mode to the browser and the camera rather than this extension naming one.
   *
   * Null where the browser has no `getUserMedia`. There the library keeps its own path, and its
   * own error, rather than this reporting a different failure for the same missing capability.
   */
  private async openCameraElement(
    constraints: MediaTrackConstraints | undefined
  ): Promise<HTMLVideoElement | null> {
    const mediaDevices = typeof navigator === 'undefined' ? undefined : navigator.mediaDevices;
    if (typeof mediaDevices?.getUserMedia !== 'function') return null;
    const stream = await mediaDevices.getUserMedia({video: constraints ?? true});
    const video = document.createElement('video');
    video.autoplay = true;
    video.muted = true;
    video.playsInline = true;
    // What `getWebcam` put on the element, kept because callers may still read the attributes --
    // posenet reads `.width`/`.height` rather than `videoWidth` when it is handed an element.
    video.addEventListener('loadedmetadata', () => {
      video.width = video.videoWidth;
      video.height = video.videoHeight;
    });
    video.srcObject = stream;
    return video;
  }

  private async acquireSharedCamera(): Promise<CameraLease | null> {
    const cameraSource = readCameraSource(Scratch.vm?.runtime);
    if (!cameraSource) return null;
    const selection = this.resolvedCameraSelection();
    const options: CameraAcquireOptions = {owner: packageMetadata.name, cameraId: 'pose'};
    if (selection.kind === 'device') options.deviceId = selection.value;
    return cameraSource.acquireCamera(options);
  }

  stopCamera() {
    try {
      this.stopRecognition();
      this.cleanupCameraResources();
      this.currentPoseName = '';
      this.score = 0;
      this.predictions = Object.create(null);
    } catch (error) {
      this.setLastError(error);
      throw error;
    }
  }

  isCameraRunning() { return this.cameraRunning; }

  getCameraMenuItems() {
    const fixedItems = CAMERA_SELECTION_ITEMS.map((item) => ({
      text: Scratch.translate(item.text),
      value: item.value
    }));
    const seen = new Set<string>();
    const deviceItems = [];
    this.cameraDevices.forEach((device, index) => {
      if (!device.deviceId || seen.has(device.deviceId)) return;
      seen.add(device.deviceId);
      deviceItems.push({
        text: device.label || `${Scratch.translate('camera')} ${index + 1}`,
        value: device.deviceId
      });
    });
    return [...fixedItems, ...deviceItems];
  }

  async refreshCameraDevices() {
    const mediaDevices = typeof navigator === 'undefined' ? undefined : navigator.mediaDevices;
    if (!mediaDevices || typeof mediaDevices.enumerateDevices !== 'function') {
      throw new Error('TM: Camera enumeration is not available in this browser.');
    }
    const devices = await mediaDevices.enumerateDevices();
    this.cameraDevices = devices
      .filter((device) => device.kind === 'videoinput')
      .map((device) => ({deviceId: device.deviceId, label: device.label}));
    return this.cameraDevices;
  }

  async refreshCameraList() {
    try {
      this.lastError = '';
      await this.refreshCameraDevices();
      if (this.cameraRunning) this.updateActiveCameraInfo();
    } catch (error) {
      this.setLastError(error);
      throw error;
    }
  }

  setCameraSelection(args) {
    const selection = normalizeCameraSelection(args.CAMERA);
    return this.enqueueCameraSelection(selection);
  }

  setCameraDeviceId(deviceId) {
    if (typeof deviceId !== 'string' || deviceId.trim().length === 0) {
      return Promise.reject(new Error('TM: Camera device ID must be a non-empty string.'));
    }
    return this.enqueueCameraSelection({kind: 'device', value: deviceId});
  }

  private resolvedCameraSelection(): ResolvedCameraSelection {
    return this.cameraSelectionIsDeviceId
      ? {kind: 'device', value: this.cameraSelection}
      : {kind: 'preference', value: this.cameraSelection as CameraPreference};
  }

  private enqueueCameraSelection(selection: ResolvedCameraSelection) {
    const operation = this.cameraSelectionQueue.then(() => this.applyCameraSelection(selection));
    this.cameraSelectionQueue = operation.catch(() => undefined);
    return operation;
  }

  private async applyCameraSelection(selection: ResolvedCameraSelection) {
    const previousSelection = this.cameraSelection;
    const previousSelectionIsDeviceId = this.cameraSelectionIsDeviceId;
    const wasRunning = this.cameraRunning;
    this.cameraSelection = selection.value;
    this.cameraSelectionIsDeviceId = selection.kind === 'device';
    if (!wasRunning) return;

    this.cleanupCameraResources();
    try {
      await this.startCamera();
    } catch (switchError) {
      this.cameraSelection = previousSelection;
      this.cameraSelectionIsDeviceId = previousSelectionIsDeviceId;
      try {
        await this.startCamera();
      } catch (rollbackError) {
        const error = new AggregateError(
          [switchError, rollbackError],
          'TM: Camera switch and rollback both failed.'
        );
        this.setLastError(error);
        throw error;
      }
      this.setLastError(switchError);
      throw switchError;
    }
  }

  updateActiveCameraInfo() {
    const stream = this.webcam?.webcam?.srcObject;
    const videoTrack = stream?.getVideoTracks?.()[0] ??
      stream?.getTracks?.().find((track) => track.kind === 'video' || track.kind === undefined);
    const settings = videoTrack?.getSettings?.() ?? {};
    const selectedDeviceId = this.cameraSelectionIsDeviceId ? this.cameraSelection : '';
    this.activeCameraDeviceId = String(settings.deviceId || selectedDeviceId);
    const device = this.cameraDevices.find((candidate) => candidate.deviceId === this.activeCameraDeviceId);
    this.activeCameraDeviceName = String(videoTrack?.label || device?.label || '');
  }

  cameraCountReporter() { return this.cameraDevices.length; }
  cameraDeviceIdReporter() { return this.activeCameraDeviceId; }
  cameraDeviceNameReporter() { return this.activeCameraDeviceName; }

  showPreview() {
    try {
      this.previewVisible = true;
      if (!this.webcam?.canvas) throw new Error('TM: Start the camera before showing the preview.');
      this.attachPreviewToStage();
      this.previewCanvas.style.display = 'block';
      this.updatePoseOverlayVisibility();
      this.validatePreviewAttachment(this.previewStageElement, this.previewCanvas);
    } catch (error) {
      this.setLastError(error);
      throw error;
    }
  }

  hidePreview() {
    this.previewVisible = false;
    if (this.previewCanvas) this.previewCanvas.style.display = 'none';
    this.updatePoseOverlayVisibility();
  }

  isPreviewVisible() { return this.previewVisible; }

  setPreviewOpacity(args) {
    let opacity = args.OPACITY === '' ? 0.6 : Number(args.OPACITY);
    if (Number.isNaN(opacity)) opacity = 0.6;
    this.previewOpacity = Math.max(0, Math.min(1, opacity));
    if (this.previewCanvas) this.previewCanvas.style.opacity = String(this.previewOpacity);
  }

  setPreviewPosition(args) {
    this.previewPosition = normalizePosition(args.POSITION);
    if (this.previewCanvas) {
      this.updatePreviewStyle();
      this.validatePreviewAttachment(this.previewStageElement, this.previewCanvas);
    }
  }

  setPreviewMirroring(args) {
    this.previewMirrored = normalizePreviewMirroring(args.MIRRORING);
    if (this.previewCanvas) this.updatePreviewStyle();
  }

  previewMirroringReporter() {
    return this.previewMirrored ? 'mirrored' : 'unmirrored';
  }

  setRecognitionMirroring(args) {
    this.recognitionMirrored = normalizePreviewMirroring(args.MIRRORING);
  }

  recognitionMirroringReporter() {
    return this.recognitionMirrored ? 'mirrored' : 'unmirrored';
  }

  setPoseOverlayVisibility(args) {
    this.poseOverlayVisible = normalizePoseOverlayVisibility(args.VISIBILITY);
    this.updatePoseOverlayVisibility();
  }

  showPoseOverlay() {
    this.poseOverlayVisible = true;
    this.updatePoseOverlayVisibility();
  }

  hidePoseOverlay() {
    this.poseOverlayVisible = false;
    this.updatePoseOverlayVisibility();
  }

  isPoseOverlayVisible() {
    return this.featureFlags.poseOverlay && this.poseOverlayVisible;
  }

  setPoseJointStyle(args) {
    const part = String(args.PART ?? '') as PoseKeypointName;
    if (!isPoseKeypointName(part)) throw new Error(`TM: Unknown PoseNet joint: ${part}`);
    const previous = this.poseJointStyles[part];
    this.poseJointStyles[part] = {
      color: normalizePoseColor(args.COLOR, previous.color),
      opacity: normalizePoseStyleNumber(args.OPACITY, previous.opacity, 1),
      radius: normalizePoseStyleNumber(args.RADIUS, previous.radius)
    };
    this.redrawPoseOverlay();
  }

  setPoseBoneStyle(args) {
    this.poseBoneStyle = {
      color: normalizePoseColor(args.COLOR, this.poseBoneStyle.color),
      opacity: normalizePoseStyleNumber(args.OPACITY, this.poseBoneStyle.opacity, 1),
      width: normalizePoseStyleNumber(args.WIDTH, this.poseBoneStyle.width)
    };
    this.redrawPoseOverlay();
  }

  setPoseOverlayMinimumConfidence(args) {
    this.poseOverlayMinimumConfidence = normalizePoseStyleNumber(
      args.CONFIDENCE,
      this.poseOverlayMinimumConfidence,
      1
    );
    this.redrawPoseOverlay();
  }

  setPoseConfidenceScaling(args) {
    const property = String(args.PROPERTY ?? '') as PoseOverlayConfidenceProperty;
    const key = {
      'joint-opacity': 'jointOpacity',
      'joint-radius': 'jointRadius',
      'bone-opacity': 'boneOpacity',
      'bone-width': 'boneWidth'
    }[property];
    if (!key) throw new Error(`TM: Unknown confidence-scaled property: ${property}`);
    this.poseConfidenceScaling[key] = normalizePoseOverlayVisibility(args.STATE);
    this.redrawPoseOverlay();
  }

  async loadModel() {
    if (this.model) return;
    if (!this.modelURL) throw new Error('Teachable Machine: Set the model URL first.');
    try {
      this.lastError = '';
      const startedAt = performance.now();
      await this.ensureLibrariesLoaded();
      const runtime = this.activeRuntime();
      if (!runtime || typeof runtime.load !== 'function') {
        throw new Error('Teachable Machine: The URL loader is not available.');
      }
      const loadedModel = await runtime.load(
        this.modelURL + 'model.json',
        this.modelURL + 'metadata.json'
      );
      try {
        this.validateClassAliases(this.classAliases, loadedModel);
      } catch (error) {
        await this.releaseOwnedModel(loadedModel);
        throw error;
      }
      this.model = loadedModel;
      this.modelOwnedByExtension = true;
      this.modelLoadMs = Math.round(performance.now() - startedAt);
    } catch (error) {
      this.setLastError(error);
      throw error;
    }
  }

  isModelLoaded() { return Boolean(this.model); }

  usePreparedModel(model, classAliases?: ClassAliases) {
    if (!model || typeof model !== 'object') {
      throw new TypeError('TM: Prepared model must be an object.');
    }
    if (this.recognizing && this.model !== model) {
      throw new Error('TM: Stop recognition before changing the active model.');
    }
    const aliases = classAliases === undefined ? this.classAliases : new ClassAliasMap(classAliases);
    if (this.recognizing && !this.classAliases.equals(aliases)) {
      throw new Error('TM: Stop recognition before changing class aliases.');
    }
    this.validateClassAliases(aliases, model);
    const changed = !this.classAliases.equals(aliases);
    this.model = model;
    if (changed) this.replaceClassAliases(aliases);
    this.modelOwnedByExtension = false;
    this.modelURL = '';
    this.modelLoadMs = 0;
    this.firstRecognitionMs = 0;
  }

  clearPreparedModel(model) {
    if (model !== undefined && this.model !== model) return;
    this.stopRecognition();
    this.model = null;
    this.modelOwnedByExtension = false;
    this.modelURL = '';
    this.modelLoadMs = 0;
    this.firstRecognitionMs = 0;
  }

  async startRecognition() {
    try {
      this.lastError = '';
      const startingNewSession = !this.recognizing;
      if (this.recognitionMode !== 'audio' && !this.cameraRunning) await this.startCamera();
      await this.loadModel();
      this.validateClassAliases(this.classAliases);
      if (startingNewSession && this.featureFlags.temporalPoseScoring) {
        this.startAccumulatedPoseSession();
      }
      this.recognizing = true;
      if (this.recognitionMode === 'audio') await this.startAudioRecognition();
      else this.startLoopIfNeeded();
    } catch (error) {
      this.setLastError(error);
      throw error;
    }
  }

  stopRecognition() {
    this.recognizing = false;
    this.stopAudioRecognition();
    this.currentPoseName = '';
    this.score = 0;
    this.predictions = Object.create(null);
    this.clearPoseOverlay();
    this.resetAccumulatedPose('stop');
  }

  isRecognizing() { return this.recognizing; }

  async startAudioRecognition() {
    if (!this.model || typeof this.model.listen !== 'function') {
      throw new Error('Teachable Machine: The active model does not support audio recognition.');
    }
    if (typeof this.model.isListening === 'function' && this.model.isListening()) {
      this.audioListening = true;
      return;
    }
    const first = this.firstRecognitionMs === 0;
    const startedAt = first ? performance.now() : 0;
    await this.model.listen(
      async (result) => {
        if (!this.recognizing || this.recognitionMode !== 'audio' || this.model === null) return;
        if (first && this.firstRecognitionMs === 0) {
          this.firstRecognitionMs = Math.round(performance.now() - startedAt);
        }
        this.applyPredictions(this.audioPredictionFromResult(this.model, result));
      },
      {
        probabilityThreshold: 0,
        overlapFactor: 0.5,
        invokeCallbackOnNoiseAndUnknown: true
      }
    );
    this.audioListening = true;
  }

  stopAudioRecognition() {
    if (!this.audioListening || !this.model || typeof this.model.stopListening !== 'function') {
      this.audioListening = false;
      return;
    }
    this.audioListening = false;
    void this.model.stopListening().catch((error) => this.setLastError(error));
  }

  audioPredictionFromResult(model, result) {
    const labels = typeof model.wordLabels === 'function' ? model.wordLabels() : [];
    const scores = Array.isArray(result?.scores) ? result.scores[0] : result?.scores;
    if (!labels.length || !scores || typeof scores.length !== 'number') {
      throw new Error('Teachable Machine: Audio recognition did not return labels and scores.');
    }
    return labels.map((className, index) => ({
      className,
      probability: Number(scores[index] ?? 0)
    }));
  }

  private validateClassAliases(aliases: ClassAliasMap, model = this.model) {
    if (aliases.empty || !model) return;
    const labels = this.recognitionMode === 'audio'
      ? model.wordLabels?.() : model.getClassLabels?.();
    if (Array.isArray(labels)) aliases.validateLabels(labels);
  }

  getClassAliases(): ClassAliases { return this.classAliases.toConfig(); }

  private replaceClassAliases(aliases: ClassAliasMap) {
    if (this.classAliases.equals(aliases)) return;
    if (this.recognizing) throw new Error('TM: Stop recognition before changing class aliases.');
    this.validateClassAliases(aliases);
    this.classAliases = aliases;
    this.classAliasRevision++;
    this.currentPoseName = '';
    this.score = 0;
    this.predictions = Object.create(null);
    this.resetAccumulatedPose();
  }

  setClassAliases(aliases: ClassAliases) {
    this.replaceClassAliases(new ClassAliasMap(aliases));
  }

  addClassAlias(args) {
    this.replaceClassAliases(this.classAliases.add(String(args.NAME ?? ''), String(args.ALIAS ?? '')));
  }

  removeClassAlias(args) {
    this.replaceClassAliases(this.classAliases.remove(String(args.NAME ?? ''), String(args.ALIAS ?? '')));
  }

  clearClassAliases() { this.setClassAliases({}); }

  private resolveClassName(value: unknown): string {
    return this.classAliases.resolve(String(value || ''));
  }

  applyPredictions(prediction) {
    this.classAliases.validateLabels(prediction.map(result => result.className));
    if (!this.classAliases.empty) {
      prediction = prediction.map(result => ({
        ...result, className: this.classAliases.resolve(result.className)
      }));
    }
    let best = {className: '', probability: 0};
    this.predictions = Object.create(null);
    for (const result of prediction) {
      this.predictions[result.className] = result.probability;
      if (result.probability > best.probability) best = result;
    }
    this.currentPoseName = best.className;
    this.score = best.probability;
    if (this.featureFlags.temporalPoseScoring) {
      this.updateAccumulatedPose(prediction);
    }
  }

  findStageElement() {
    try {
      const stageCanvas = this.findLikelyStageCanvas();
      if (stageCanvas.parentElement) return stageCanvas.parentElement;
    } catch {
      // Desktop Editor layouts can expose a wrapper before their renderer canvas is measurable.
    }
    const editorStage =
      document.querySelector('.stage_stage-wrapper_2bejr') ||
      document.querySelector('[class*="stage_stage-wrapper"]') ||
      document.querySelector('[class*="stage-wrapper"]') ||
      document.querySelector('[class*="stage-wrapper_stage-wrapper"]');
    if (editorStage) return editorStage;
    throw new Error('TM: TurboWarp stage element was not found.');
  }

  findLikelyStageCanvas() {
    const webcamCanvas = this.webcam?.canvas ?? null;
    const allCanvases = Array.from(document.querySelectorAll('canvas'))
      .filter((canvas) => canvas !== webcamCanvas && canvas !== this.previewCanvas);

    const visibleCandidates = allCanvases
      .map((canvas) => {
        const rect = canvas.getBoundingClientRect();
        const style = window.getComputedStyle(canvas);
        return {canvas, rect, style, score: canvasScore(rect.width, rect.height)};
      })
      .filter((item) => item.rect.width >= 200 && item.rect.height >= 150)
      .filter((item) => item.style.display !== 'none')
      .filter((item) => item.style.visibility !== 'hidden')
      .filter((item) => Number(item.style.opacity || 1) !== 0)
      .sort((left, right) => right.score - left.score);

    if (visibleCandidates[0]) return visibleCandidates[0].canvas;

    const fallbackCandidates = allCanvases
      .map((canvas) => ({canvas, score: canvasScore(canvas.width, canvas.height)}))
      .filter((item) => item.canvas.width >= 200 && item.canvas.height >= 150)
      .sort((left, right) => right.score - left.score);

    if (fallbackCandidates[0]) return fallbackCandidates[0].canvas;
    throw new Error('TM: No likely stage canvas was found. The editor or packager DOM may be unsupported.');
  }

  validatePreviewAttachment(stage, canvas) {
    if (!stage || !canvas || canvas.parentElement !== stage) {
      throw new Error('TM: Preview canvas was not attached to the stage.');
    }

    const canvasStyle = window.getComputedStyle(canvas);
    if (canvasStyle.display === 'none' && this.previewVisible) {
      throw new Error('TM: Preview canvas is hidden by display:none.');
    }
    if (canvasStyle.visibility === 'hidden' && this.previewVisible) {
      throw new Error('TM: Preview canvas is hidden by visibility:hidden.');
    }

    const stageRect = stage.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    const documentHidden = typeof document.visibilityState === 'string' && document.visibilityState === 'hidden';
    const layoutUnavailable = stageRect.width === 0 || stageRect.height === 0;

    if (!documentHidden && !layoutUnavailable && this.previewVisible) {
      if (canvasRect.width <= 0 || canvasRect.height <= 0) {
        throw new Error('TM: Preview canvas was attached but has zero size.');
      }
      if (!rectanglesIntersect(stageRect, canvasRect)) {
        throw new Error('TM: Preview canvas does not intersect the stage.');
      }
    }
  }

  createSvgElement(name: string): SVGElement {
    if (typeof document.createElementNS === 'function') {
      return document.createElementNS('http://www.w3.org/2000/svg', name);
    }
    return document.createElement(name) as unknown as SVGElement;
  }

  ensurePoseOverlayElement(): SVGSVGElement | null {
    if (!this.featureFlags.poseOverlay) return null;
    if (this.poseOverlaySvg) return this.poseOverlaySvg;

    const svg = this.createSvgElement('svg') as SVGSVGElement;
    // Replaced by the preview's own dimensions as soon as there is a preview; this is only
    // what the element carries until then.
    svg.setAttribute('viewBox', `0 0 ${CAMERA_FRAME_WIDTH} ${CAMERA_FRAME_HEIGHT}`);
    svg.setAttribute('width', '320');
    svg.setAttribute('height', '240');
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');

    const boneGroup = this.createSvgElement('g');
    boneGroup.setAttribute('data-layer', 'bones');
    this.poseOverlayBoneElements = POSE_BONE_CONNECTIONS.map(([first, second]) => {
      const line = this.createSvgElement('line') as SVGLineElement;
      line.setAttribute('data-bone', `${first}-${second}`);
      line.setAttribute('stroke-linecap', 'round');
      line.style.display = 'none';
      boneGroup.appendChild(line);
      return {first, second, line};
    });
    svg.appendChild(boneGroup);

    const jointGroup = this.createSvgElement('g');
    jointGroup.setAttribute('data-layer', 'joints');
    this.poseOverlayJointElements = new Map();
    for (const part of POSE_KEYPOINT_NAMES) {
      const circle = this.createSvgElement('circle') as SVGCircleElement;
      circle.setAttribute('data-joint', part);
      circle.style.display = 'none';
      jointGroup.appendChild(circle);
      this.poseOverlayJointElements.set(part, circle);
    }
    svg.appendChild(jointGroup);
    this.poseOverlaySvg = svg;
    return svg;
  }

  updatePoseOverlayVisibility() {
    if (!this.poseOverlaySvg) return;
    this.poseOverlaySvg.style.display =
      this.previewVisible && this.poseOverlayVisible ? 'block' : 'none';
  }

  clearPoseOverlay() {
    this.latestPoseKeypoints = [];
    for (const circle of this.poseOverlayJointElements.values()) {
      circle.style.display = 'none';
    }
    for (const {line} of this.poseOverlayBoneElements) line.style.display = 'none';
  }

  redrawPoseOverlay() {
    if (this.latestPoseKeypoints.length > 0) {
      this.renderPoseOverlay(this.latestPoseKeypoints);
    }
  }

  renderPoseOverlay(keypoints: unknown) {
    if (!this.featureFlags.poseOverlay || !this.poseOverlaySvg || !Array.isArray(keypoints)) {
      this.clearPoseOverlay();
      return;
    }
    this.latestPoseKeypoints = keypoints;
    const recognized = new Map<PoseKeypointName, PoseOverlayKeypoint>();
    for (const candidate of keypoints) {
      if (
        typeof candidate !== 'object' ||
        candidate === null ||
        !isPoseKeypointName((candidate as PoseOverlayKeypoint).part)
      ) {
        continue;
      }
      const keypoint = candidate as PoseOverlayKeypoint;
      const x = Number(keypoint.position?.x);
      const y = Number(keypoint.position?.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      recognized.set(keypoint.part as PoseKeypointName, {
        part: keypoint.part,
        score: confidenceMultiplier(keypoint.score),
        position: {x, y}
      });
    }

    for (const part of POSE_KEYPOINT_NAMES) {
      const circle = this.poseOverlayJointElements.get(part);
      const keypoint = recognized.get(part);
      if (!circle || !keypoint || keypoint.score < this.poseOverlayMinimumConfidence) {
        if (circle) circle.style.display = 'none';
        continue;
      }
      const style = this.poseJointStyles[part];
      const opacityMultiplier = this.poseConfidenceScaling.jointOpacity ? keypoint.score : 1;
      const radiusMultiplier = this.poseConfidenceScaling.jointRadius ? keypoint.score : 1;
      circle.setAttribute('cx', String(keypoint.position.x));
      circle.setAttribute('cy', String(keypoint.position.y));
      circle.setAttribute('r', String(style.radius * radiusMultiplier));
      circle.setAttribute('fill', style.color);
      circle.setAttribute('fill-opacity', String(style.opacity * opacityMultiplier));
      circle.style.display = 'block';
    }

    for (const {first, second, line} of this.poseOverlayBoneElements) {
      const firstKeypoint = recognized.get(first);
      const secondKeypoint = recognized.get(second);
      if (
        !firstKeypoint ||
        !secondKeypoint ||
        firstKeypoint.score < this.poseOverlayMinimumConfidence ||
        secondKeypoint.score < this.poseOverlayMinimumConfidence
      ) {
        line.style.display = 'none';
        continue;
      }
      const confidence = Math.min(firstKeypoint.score, secondKeypoint.score);
      const opacityMultiplier = this.poseConfidenceScaling.boneOpacity ? confidence : 1;
      const widthMultiplier = this.poseConfidenceScaling.boneWidth ? confidence : 1;
      line.setAttribute('x1', String(firstKeypoint.position.x));
      line.setAttribute('y1', String(firstKeypoint.position.y));
      line.setAttribute('x2', String(secondKeypoint.position.x));
      line.setAttribute('y2', String(secondKeypoint.position.y));
      line.setAttribute('stroke', this.poseBoneStyle.color);
      line.setAttribute('stroke-opacity', String(this.poseBoneStyle.opacity * opacityMultiplier));
      line.setAttribute('stroke-width', String(this.poseBoneStyle.width * widthMultiplier));
      line.style.display = 'block';
    }
  }

  /**
   * The element the stage shows.
   *
   * The camera's own video, when there is one: it carries the camera's resolution and its aspect,
   * so the preview stops being a 320x240 readback canvas stretched to fit. The canvas remains the
   * preview only where there is no video to show, which is the same place inference falls back to
   * it.
   */
  /**
   * Hand the preview over to the camera's own video once the camera says how big its frames are.
   *
   * `Webcam.setup()` resolves as soon as `getUserMedia` does and only then registers the
   * `loadedmetadata` listener, so the first attach can land while `videoWidth` is still 0 -- and
   * while it is, the readback canvas is the only thing that can be shown. The handover has to
   * happen when the size arrives, or the preview keeps the 320x240 upscale this extension stopped
   * showing, and freezes on top of that: the frame loop draws the readback canvas only while that
   * canvas is the preview.
   */
  refreshPreviewSource() {
    if (!this.webcam || !this.previewStageElement) return;
    const source = this.previewSourceElement();
    if (!source) return;
    if (source === this.previewCanvas) {
      this.updatePoseOverlayViewBox();
      return;
    }
    this.previewCanvas?.parentNode?.removeChild(this.previewCanvas);
    this.attachPreviewToStage();
  }

  previewSourceElement() {
    const video = this.webcam?.webcam;
    return video && video.videoWidth > 0 ? video : this.webcam?.canvas;
  }

  attachPreviewToStage() {
    if (!this.webcam) throw new Error('TM: Start the camera before attaching the preview.');
    if (!this.webcam.canvas) throw new Error('TM: webcam.canvas is unavailable.');
    const stage = this.findStageElement();
    const canvas = this.previewSourceElement();
    let stageCanvas: HTMLCanvasElement | null = null;
    try {
      const candidate = this.findLikelyStageCanvas();
      if (candidate.parentElement === stage) stageCanvas = candidate;
    } catch {
      // Desktop Editor layouts can expose the wrapper directly without another discoverable canvas.
    }
    if (this.previewCanvas !== canvas) {
      this.previewCanvas?.removeEventListener?.('resize', this.handlePosePreviewResize);
      if (this.featureFlags.poseOverlay && canvas === this.webcam.webcam) {
        canvas.addEventListener?.('resize', this.handlePosePreviewResize);
      }
    }
    this.previewCanvas = canvas;
    this.previewStageElement = stage;
    const overlay = this.ensurePoseOverlayElement();
    const computed = window.getComputedStyle(stage);
    if (computed.position === 'static') stage.style.position = 'relative';
    stage.style.overflow = 'hidden';
    Object.assign(canvas.style, {
      position: 'absolute', zIndex: 'auto', pointerEvents: 'none',
      border: '2px solid rgba(255, 255, 255, 0.7)', borderRadius: '8px',
      background: '#000', opacity: String(this.previewOpacity),
      display: this.previewVisible ? 'block' : 'none', boxSizing: 'border-box'
    });
    if (overlay) {
      Object.assign(overlay.style, {
        position: 'absolute',
        zIndex: 'auto',
        pointerEvents: 'none',
        border: '2px solid transparent',
        background: 'transparent',
        display: this.previewVisible && this.poseOverlayVisible ? 'block' : 'none',
        boxSizing: 'border-box',
        overflow: 'hidden'
      });
    }
    let insertionPoint = stageCanvas?.nextSibling ?? null;
    while (insertionPoint && (insertionPoint === canvas || insertionPoint === overlay)) {
      insertionPoint = insertionPoint.nextSibling;
    }
    if (stageCanvas && typeof stage.insertBefore === 'function') {
      stage.insertBefore(canvas, insertionPoint);
    } else if (canvas.parentNode !== stage) {
      stage.appendChild(canvas);
    }
    if (overlay) {
      if (stageCanvas && typeof stage.insertBefore === 'function') {
        stage.insertBefore(overlay, insertionPoint);
      } else if (overlay.parentNode !== stage) {
        stage.appendChild(overlay);
      }
    }
    this.updatePreviewStyle();
    this.updatePoseOverlayVisibility();
    this.validatePreviewAttachment(stage, canvas);
  }

  /**
   * Span the overlay over what the preview is showing.
   *
   * Keypoints are in the camera frame's space, so the viewBox has to be the frame -- the video's
   * own width and height, not the readback canvas's fixed 320x240. On the canvas fallback the two
   * are the same thing.
   */
  updatePoseOverlayViewBox() {
    const svg = this.poseOverlaySvg;
    const preview = this.previewCanvas;
    if (!svg || !preview) return;
    const width = preview.videoWidth ?? preview.width;
    const height = preview.videoHeight ?? preview.height;
    if (!(width > 0) || !(height > 0)) return;
    const viewBox = `0 0 ${width} ${height}`;
    if (svg.getAttribute('viewBox') === viewBox) return;
    this.poseOverlayViewportRevision += 1;
    this.clearPoseOverlay();
    svg.setAttribute('viewBox', viewBox);
  }

  updatePreviewStyle() {
    const canvas = this.previewCanvas;
    if (!canvas) throw new Error('TM: Start the camera before positioning the preview.');
    const targets = [canvas, this.poseOverlaySvg].filter(Boolean);
    for (const target of targets) {
      Object.assign(target.style, {
        left: '', right: '', top: '', bottom: '', transform: '', objectFit: '',
        width: '35%', height: 'auto', borderRadius: '8px'
      });
    }
    let positionTransform = '';
    switch (this.previewPosition) {
      case 'top-left':
        for (const target of targets) { target.style.left = '8px'; target.style.top = '8px'; }
        break;
      case 'top-right':
        for (const target of targets) { target.style.right = '8px'; target.style.top = '8px'; }
        break;
      case 'bottom-left':
        for (const target of targets) { target.style.left = '8px'; target.style.bottom = '8px'; }
        break;
      case 'center':
        for (const target of targets) { target.style.left = '50%'; target.style.top = '50%'; }
        positionTransform = 'translate(-50%, -50%)'; break;
      case 'full-stage':
        for (const target of targets) {
          target.style.left = '0'; target.style.top = '0'; target.style.width = '100%';
          target.style.height = '100%'; target.style.objectFit = 'cover'; target.style.borderRadius = '0';
        }
        break;
      default:
        for (const target of targets) { target.style.right = '8px'; target.style.bottom = '8px'; }
    }
    // The readback canvas arrives mirrored, because that is what the model is fed; the camera's
    // video does not. So the same requested mirroring means opposite transforms.
    const showingVideo = this.previewCanvas === this.webcam?.webcam;
    const mirroringTransform = showingVideo
      ? this.previewMirrored
        ? 'scaleX(-1)'
        : ''
      : this.previewMirrored
        ? ''
        : 'scaleX(-1)';
    for (const target of targets) {
      target.style.transform = [positionTransform, mirroringTransform].filter(Boolean).join(' ');
    }
    this.poseOverlaySvg?.setAttribute(
      'preserveAspectRatio',
      this.previewPosition === 'full-stage' ? 'xMidYMid slice' : 'xMidYMid meet'
    );
    this.updatePoseOverlayViewBox();
  }

  startLoopIfNeeded() {
    if (this.loopStarted || !this.cameraRunning || !this.webcam) return;
    this.loopStarted = true;
    const generation = ++this.loopGeneration;
    void this.loop(generation);
  }

  private trackPreparedModelOperation<T>(model: object, operation: Promise<T>): Promise<T> {
    let active = this.activeModelOperations.get(model);
    if (!active) {
      active = new Set();
      this.activeModelOperations.set(model, active);
    }
    active.add(operation);
    void operation.then(
      () => {
        active.delete(operation);
        if (active.size === 0) this.activeModelOperations.delete(model);
      },
      () => {
        active.delete(operation);
        if (active.size === 0) this.activeModelOperations.delete(model);
      }
    );
    return operation;
  }

  async waitForPreparedModelIdle(model: object): Promise<void> {
    await Promise.allSettled([...(this.activeModelOperations.get(model) ?? [])]);
  }

  async loop(generation = this.loopGeneration) {
    if (generation !== this.loopGeneration || !this.cameraRunning || !this.webcam) {
      if (generation === this.loopGeneration) this.loopStarted = false;
      return;
    }
    try {
      // Drawing the readback canvas costs a Canvas2D pass and a fresh canvas allocation every
      // frame. Nothing reads it while the camera's own video is the preview and the model is fed
      // tensors, so it is drawn only while it is itself what the stage shows.
      if (this.previewCanvas && this.previewCanvas !== this.webcam.webcam) this.webcam.update();
      // Drawn first, so a handover that fails leaves a live preview rather than a frozen one.
      this.refreshPreviewSource();
      if (this.recognizing && this.model) {
        const model = this.model;
        const recognitionMode = this.recognitionMode;
        const viewportRevision = this.poseOverlayViewportRevision;
        const aliasRevision = this.classAliasRevision;
        const first = this.firstRecognitionMs === 0;
        const startedAt = first ? performance.now() : 0;
        const recognition = await this.trackPreparedModelOperation(
          model,
          this.recognizeFrame(model, recognitionMode)
        );
        if (
          generation !== this.loopGeneration ||
          !this.cameraRunning ||
          !this.recognizing ||
          this.model !== model ||
          aliasRevision !== this.classAliasRevision ||
          this.recognitionMode !== recognitionMode
        ) {
          // The old result is stale, but a still-running camera keeps its frame loop alive.
        } else {
          if (first) this.firstRecognitionMs = Math.round(performance.now() - startedAt);
          this.refreshPreviewSource();
          if (this.poseOverlayViewportRevision === viewportRevision) {
            this.renderPoseOverlay(recognition.keypoints);
          }
          this.applyPredictions(recognition.prediction);
        }
      }
    } catch (error) {
      this.setLastError(error);
    }
    if (generation === this.loopGeneration && this.cameraRunning && this.webcam) {
      requestAnimationFrame(() => void this.loop(generation));
    } else if (generation === this.loopGeneration) {
      this.loopStarted = false;
    }
  }

  /**
   * The square the model looks at, as a tensor, taken straight off the camera.
   *
   * The readback canvas is 320x240 and holds a 320x320 centre crop drawn into it, so its bottom
   * quarter -- 25% of the subject's height -- never reaches the model. Cropping the frame itself
   * keeps the whole square. The crop and the mirroring both run as tensor ops, which is where the
   * backend can keep them on the GPU; `fromPixels` uploads a video element directly to a texture
   * on the WebGL and WebGPU backends, so no Canvas2D stage sits in the path.
   *
   * The pixels are mirrored here rather than through `estimatePose(sample, flipHorizontal)`:
   * that flag flips the returned keypoints, not the image, and the classifier head was trained on
   * mirrored frames. Flipping the pixels is what keeps the model's input the same as before.
   *
   * The WASM and CPU backends have no texture to upload to, so `fromPixels` reads the frame back
   * through Canvas2D there and this path loses its advantage -- but not its correctness. Driving
   * one deterministic frame through every backend returns the same probabilities to two decimals
   * (webgl / wasm / cpu: 0.08, 0.90, 0.02, 0.00) and `tf.memory().numTensors` stays flat over a
   * six-second run on each, so nothing here depends on which backend `compute-backend.ts` picked.
   *
   * Returns null when there is no frame to take, and the canvas path answers instead.
   */
  captureSquareFrame() {
    const tensorflow = globalThis.tf;
    const video = this.webcam?.webcam;
    if (
      typeof tensorflow?.browser?.fromPixels !== 'function' ||
      typeof tensorflow.tidy !== 'function' ||
      !video ||
      !(video.videoWidth > 0) ||
      !(video.videoHeight > 0)
    ) {
      return null;
    }
    const size = Math.min(video.videoWidth, video.videoHeight);
    const frame = tensorflow.browser.fromPixels(video);
    try {
      const top = (frame.shape[0] - size) >> 1;
      const left = (frame.shape[1] - size) >> 1;
      const crop = () => tensorflow.slice(frame, [top, left, 0], [size, size, 3]);
      const square = this.recognitionMirrored
        ? tensorflow.tidy(() => tensorflow.reverse(crop(), [1]))
        : tensorflow.tidy(crop);
      return {tensor: square, crop: {left, top, size}};
    } finally {
      frame.dispose();
    }
  }

  async recognizeFrame(model, recognitionMode: RecognitionMode) {
    if (recognitionMode === 'pose') {
      if (typeof model.estimatePose !== 'function') {
        throw new Error('Teachable Machine: The active model does not support pose recognition.');
      }
      const square = this.captureSquareFrame();
      if (!square) {
        // No frame to take, so the readback canvas answers -- and it is also what the preview is
        // showing, which is why these keypoints need no mapping.
        this.webcam.update?.();
        const estimate = await model.estimatePose(this.webcam.canvas);
        const prediction = await model.predict(estimate.posenetOutput);
        return {keypoints: estimate.pose?.keypoints, prediction};
      }
      try {
        const estimate = await model.estimatePose(square.tensor);
        const prediction = await model.predict(estimate.posenetOutput);
        return {
          keypoints: mapKeypointsToFrame(estimate.pose?.keypoints, square.crop, this.recognitionMirrored),
          prediction
        };
      } finally {
        square.tensor.dispose();
      }
    }
    // Image models see the same square as pose models: `predict` centre-crops whatever it is
    // given, reading `videoWidth`/`videoHeight` off a video element, so the whole centre square
    // of the frame reaches the model -- not the readback canvas's top three quarters.
    //
    // The mirroring has to be asked for. Teachable Machine's own guidance for passing the camera's
    // video element is `predict(element, true)`, because training mirrored the preview in CSS and
    // left the pixels alone. The readback canvas is the opposite case: `Webcam` built it with
    // flip on, so it arrives mirrored already and must not be mirrored twice.
    const video = this.webcam.webcam;
    const source = video ?? this.webcam.canvas;
    const prediction = await model.predict(source, video ? this.recognitionMirrored : false);
    return {keypoints: [], prediction};
  }

  currentPoseReporter() { return this.currentPoseName; }
  scoreReporter() { return Math.round(this.score * 100) / 100; }

  poseScoreReporter(args) {
    const value = this.predictions[this.resolveClassName(args.NAME)] || 0;
    return Math.round(value * 100) / 100;
  }

  setAccumulatedPoseParameters(args) {
    const accumulation = args.ACCUMULATION === '' ? 1 : Number(args.ACCUMULATION);
    const decay = args.DECAY === '' ? 0.9 : Number(args.DECAY);
    this.accumulationCoefficient = Number.isFinite(accumulation) ? Math.max(0, accumulation) : 1;
    this.decayCoefficient = Number.isFinite(decay) ? Math.max(0, Math.min(1, decay)) : 0.9;
  }

  setAccumulatedPoseThreshold(args) {
    const threshold = args.THRESHOLD === '' ? 0 : Number(args.THRESHOLD);
    this.accumulatedPoseThreshold = Number.isFinite(threshold) ? Math.max(0, threshold) : 0;
    this.updateAccumulatedPoseSelection();
  }

  startAccumulatedPoseSession(now = performance.now()) {
    this.activeDecayCoefficient = this.decayCoefficient;
    this.lastAccumulationTime = now;
  }

  supportsAccumulatedPoseEvents() {
    return this.featureFlags.temporalPoseScoring && this.featureFlags.accumulatedPoseEvents;
  }

  emitAccumulatedPoseChanged(
    previousPoseName: string,
    reason: AccumulatedPoseChangedEventV2['reason']
  ) {
    if (!this.supportsAccumulatedPoseEvents() || previousPoseName === this.accumulatedPoseName) return;
    const payload: AccumulatedPoseChangedEventV2 = {
      version: 2,
      poseName: this.accumulatedPoseName,
      previousPoseName,
      score: this.accumulatedScore,
      reason,
      timestamp: performance.now()
    };
    if (this.onAccumulatedPoseChanged) {
      try {
        this.onAccumulatedPoseChanged(payload);
      } catch {
        // Observers cannot change recognition semantics.
      }
    } else if (typeof Scratch !== 'undefined') {
      Scratch.vm?.runtime?.emit(ACCUMULATED_POSE_CHANGED_EVENT, payload);
    }
  }

  dispose() {
    this.fixedEditors.dispose();
    this.stopCamera();
    if (this.featureFlags.temporalPoseScoring && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityChangeListener);
    }
    this.onAccumulatedPoseChanged = null;
  }

  resetAccumulatedPose(reason: AccumulatedPoseChangedEventV2['reason'] = 'reset') {
    const previousPoseName = this.accumulatedPoseName;
    this.accumulatedPoseName = '';
    this.accumulatedScore = 0;
    this.accumulatedPredictions = Object.create(null);
    this.lastAccumulationTime = this.recognizing ? performance.now() : null;
    this.emitAccumulatedPoseChanged(previousPoseName, reason);
  }

  handleDocumentVisibilityChange() {
    if (typeof document === 'undefined') return;
    if (isDocumentHidden()) {
      this.accumulatedPosePausedForBackground = true;
      return;
    }
    if (this.accumulatedPosePausedForBackground) {
      this.accumulatedPosePausedForBackground = false;
      this.lastAccumulationTime = this.recognizing ? performance.now() : null;
    }
  }

  updateAccumulatedPose(prediction, now = performance.now()) {
    if (isDocumentHidden()) {
      this.accumulatedPosePausedForBackground = true;
      return;
    }
    if (this.accumulatedPosePausedForBackground) return;

    const elapsedSeconds = this.lastAccumulationTime === null
      ? 0
      : Math.max(0, (now - this.lastAccumulationTime) / 1000);
    const decayMultiplier = elapsedSeconds === 0
      ? 1
      : Math.pow(this.activeDecayCoefficient, elapsedSeconds);

    for (const name of Object.keys(this.accumulatedPredictions)) {
      this.accumulatedPredictions[name] *= decayMultiplier;
    }

    for (const result of prediction) {
      const name = String(result.className || '');
      const probability = Number(result.probability);
      if (!name || !Number.isFinite(probability)) continue;
      const contribution =
        Math.max(0, Math.min(1, probability)) * this.accumulationCoefficient * elapsedSeconds;
      this.accumulatedPredictions[name] = (this.accumulatedPredictions[name] || 0) + contribution;
    }

    this.lastAccumulationTime = now;
    this.updateAccumulatedPoseSelection();
  }

  updateAccumulatedPoseSelection() {
    const previousPoseName = this.accumulatedPoseName;
    this.accumulatedPoseName = '';
    this.accumulatedScore = 0;
    let bestPoseName = '';
    for (const [name, value] of Object.entries(this.accumulatedPredictions)) {
      if ((value as number) > this.accumulatedScore) {
        bestPoseName = name;
        this.accumulatedScore = value as number;
      }
    }
    if (bestPoseName && this.accumulatedScore >= this.accumulatedPoseThreshold) {
      this.accumulatedPoseName = bestPoseName;
    }
    this.emitAccumulatedPoseChanged(previousPoseName, 'recognition');
  }

  accumulatedPoseReporter() { return this.accumulatedPoseName; }
  accumulatedScoreReporter() { return this.accumulatedScore; }

  accumulatedPoseScoreReporter(args) {
    const value = this.accumulatedPredictions[this.resolveClassName(args.NAME)] || 0;
    return value;
  }

  isPose(args) {
    return (this.predictions[this.resolveClassName(args.NAME)] || 0) >= 0.75;
  }

  isPoseWithThreshold(args) {
    const name = this.resolveClassName(args.NAME);
    let threshold = args.THRESHOLD === '' ? 0.75 : Number(args.THRESHOLD);
    if (Number.isNaN(threshold)) threshold = 0.75;
    threshold = Math.max(0, Math.min(1, threshold));
    return (this.predictions[name] || 0) >= threshold;
  }

  cameraMsReporter() { return this.cameraMs; }
  modelLoadMsReporter() { return this.modelLoadMs; }
  firstRecognitionMsReporter() { return this.firstRecognitionMs; }
  lastErrorReporter() { return this.lastError; }
}
