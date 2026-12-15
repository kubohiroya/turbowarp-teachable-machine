import {ClassAliasMap, type ClassAliases} from './class-aliases.js';
export type {ClassAliases} from './class-aliases.js';
import {
  requireComputeMode,
  type ComputeBackendSelection,
  type ComputeMode
} from './compute-backend.js';
import {
  TMExtension,
  type AccumulatedPoseChangedEventV2,
  type TMComputeController
} from './extension.js';
import {
  isPoseKeypointName,
  type PoseBoneStyle,
  type PoseJointStyle,
  type PoseKeypointName,
  type PoseOverlayConfidenceScaling
} from './pose-overlay.js';

export type {AccumulatedPoseChangedEventV2, TMComputeController} from './extension.js';
export type {
  ComputeBackendAttempt,
  ComputeBackendName,
  ComputeBackendSelection,
  ComputeMode
} from './compute-backend.js';
export type {
  PoseBoneStyle,
  PoseJointStyle,
  PoseKeypointName,
  PoseOverlayConfidenceScaling
} from './pose-overlay.js';

export interface TMCompositionRuntime {
  Webcam: new (width: number, height: number, flipHorizontal: boolean) => unknown;
  loadFromFiles(
    model: File,
    weights: File,
    metadata: File,
    options?: Readonly<{signal?: AbortSignal; parallelModelInitialization?: boolean}>
  ): Promise<unknown>;
}

export interface PoseModelFileInput {
  path: unknown;
  bytes: ArrayBuffer | Uint8Array;
}

export interface PoseModelRegistrationInput {
  name: unknown;
  files: ReadonlyArray<PoseModelFileInput>;
  classAliases?: ClassAliases;
  /** Canonical labels for the first N model classes, in metadata order. Mutually exclusive with classAliases. */
  classOrder?: ReadonlyArray<string>;
}

export interface PoseModelRegistration {
  readonly name: string;
  readonly labels: ReadonlyArray<string>;
}

export interface PoseModelRegistrationOptions {
  signal?: AbortSignal;
}

export type PoseModelInitializationPolicy = 'legacy' | 'latest-needed';

export interface AccumulatedPoseConfiguration {
  accumulationPerSecond: number;
  decayPerSecond: number;
  scoreThreshold: number;
}

export type PreviewMirroring = 'mirrored' | 'unmirrored';

export type PreviewPosition =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'center'
  | 'full-stage';

export type CameraPreference = 'default' | 'front' | 'back';

export type CameraSelection = CameraPreference | Readonly<{deviceId: string}>;

export interface CameraDevice {
  readonly deviceId: string;
  readonly label: string;
}

export type AccumulatedPoseListener = (event: Readonly<AccumulatedPoseChangedEventV2>) => void;

export interface TMComposition {
  registerPoseModel(
    input: PoseModelRegistrationInput,
    options?: PoseModelRegistrationOptions
  ): Promise<PoseModelRegistration>;
  activatePoseModel(name: unknown): void;
  releasePoseModel(name: unknown): Promise<void>;
  releaseAll(): Promise<void>;
  isPoseModelRegistered(name: unknown): boolean;
  getActivePoseModelName(): string | null;
  showPreview(): void;
  hidePreview(): void;
  isPreviewVisible(): boolean;
  setPreviewOpacity(opacity: number): void;
  setPreviewPosition(position: PreviewPosition): void;
  setPreviewMirroring(mode: PreviewMirroring): void;
  setRecognitionMirroring(mode: PreviewMirroring): void;
  showPoseOverlay(): void;
  hidePoseOverlay(): void;
  isPoseOverlayVisible(): boolean;
  setPoseJointStyle(part: PoseKeypointName, style: PoseJointStyle): void;
  setPoseBoneStyle(style: PoseBoneStyle): void;
  setPoseOverlayMinimumConfidence(confidence: number): void;
  setPoseOverlayConfidenceScaling(options: PoseOverlayConfidenceScaling): void;
  listCameraDevices(): Promise<ReadonlyArray<Readonly<CameraDevice>>>;
  selectCamera(selection: CameraSelection): Promise<void>;
  getCameraSelection(): CameraSelection;
  getActiveCamera(): Readonly<CameraDevice> | null;
  startCamera(): Promise<void>;
  stopCamera(): void;
  isCameraRunning(): boolean;
  startRecognition(): Promise<void>;
  stopRecognition(): void;
  isRecognizing(): boolean;
  currentPose(): string;
  confidence(): number;
  confidenceOf(name: unknown): number;
  setClassAliases(aliases: ClassAliases): void;
  addClassAlias(name: string, alias: string): void;
  removeClassAlias(name: string, alias: string): void;
  clearClassAliases(): void;
  configureAccumulatedPose(input: AccumulatedPoseConfiguration): void;
  resetAccumulatedPose(): void;
  accumulatedPose(): string;
  accumulatedScore(): number;
  accumulatedScoreOf(name: unknown): number;
  subscribeAccumulatedPose(listener: AccumulatedPoseListener): () => void;
  selectComputeBackend(mode?: unknown): Promise<ComputeBackendSelection>;
  getComputeBackend(): ComputeBackendSelection | null;
}

export interface TMCompositionOptions {
  runtime: TMCompositionRuntime;
  createFile?: (bytes: Uint8Array, name: string, mimeType: string) => File;
  modelInitializationPolicy?: PoseModelInitializationPolicy;
  parallelModelInitialization?: boolean;
  /**
   * The compute-backend controller published by the reviewed browser runtime as
   * `globalThis.tmCompute`. Without it the composition keeps whatever backend
   * TensorFlow.js selected for itself.
   */
  compute?: TMComputeController;
  computeMode?: ComputeMode;
}

type LoadedPoseModel = {
  dispose?: () => void | Promise<void>;
  getClassLabels?: () => unknown;
  estimatePose?: (input: unknown) => unknown;
  predict?: (input: unknown) => Promise<ReadonlyArray<{className: string; probability: number}>>;
  model?: unknown;
  posenetModel?: unknown;
};

type DisposableResource = {
  dispose: () => void | Promise<void>;
};

type ModelEntry = {
  model: LoadedPoseModel;
  registration: PoseModelRegistration;
  classAliases: ClassAliasMap;
  ordered: boolean;
};

type RegistrationRequest = {
  name: string;
  files: ReturnType<typeof validateFiles>;
  classAliases: ClassAliasMap;
  classOrder: ReadonlyArray<string> | undefined;
  version: number;
  controller: AbortController;
  externalSignal?: AbortSignal;
  externalAbort?: () => void;
  promise: Promise<PoseModelRegistration>;
  resolve: (registration: PoseModelRegistration) => void;
  reject: (error: unknown) => void;
  started: boolean;
  settled: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function compositionError(code: string, message: string): Error {
  const error = new Error(message);
  Object.defineProperty(error, 'code', {value: code});
  return error;
}

function abortError(name: string): Error {
  const error = new Error(`TM model registration was cancelled: ${name}`);
  error.name = 'AbortError';
  Object.defineProperty(error, 'code', {value: 'TM-COMPOSITION-015'});
  return error;
}

function aggregateCompositionError(code: string, message: string, errors: unknown[]): AggregateError {
  const error = new AggregateError(errors, message);
  Object.defineProperty(error, 'code', {value: code});
  return error;
}

function disposableResource(value: unknown): DisposableResource | null {
  return isRecord(value) && typeof value.dispose === 'function'
    ? (value as unknown as DisposableResource)
    : null;
}

function hasOfficialResourceShape(model: LoadedPoseModel): boolean {
  return Object.hasOwn(model, 'model') || Object.hasOwn(model, 'posenetModel');
}

function hasCompleteDisposalContract(model: LoadedPoseModel): boolean {
  if (!hasOfficialResourceShape(model)) return disposableResource(model) !== null;
  const classifier = disposableResource(model.model);
  const poseNet = disposableResource(model.posenetModel);
  return classifier !== null && poseNet !== null && classifier !== poseNet;
}

function requireName(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw compositionError('TM-COMPOSITION-001', 'Pose model name must be a non-empty string.');
  }
  return value.trim();
}

function copyBytes(value: unknown, path: string): Uint8Array {
  let bytes: Uint8Array;
  if (value instanceof ArrayBuffer) bytes = new Uint8Array(value);
  else if (value instanceof Uint8Array) bytes = value;
  else {
    throw compositionError(
      'TM-COMPOSITION-002',
      `Pose model file ${path} must provide an ArrayBuffer or Uint8Array.`
    );
  }
  if (bytes.byteLength === 0) {
    throw compositionError('TM-COMPOSITION-002', `Pose model file ${path} is empty.`);
  }
  return Uint8Array.from(bytes);
}

function labelsFor(model: LoadedPoseModel): ReadonlyArray<string> {
  const labels = model.getClassLabels?.();
  if (labels === undefined) return Object.freeze([]);
  if (!Array.isArray(labels) || labels.some((label) => typeof label !== 'string')) {
    throw compositionError('TM-COMPOSITION-004', 'Loaded pose model returned invalid labels.');
  }
  return Object.freeze([...labels]);
}

function classOrderFor(input: PoseModelRegistrationInput): ReadonlyArray<string> | undefined {
  if (input.classOrder === undefined) return undefined;
  if (input.classAliases !== undefined) {
    throw compositionError('TM-COMPOSITION-001', 'Use classOrder or classAliases, not both.');
  }
  if (!Array.isArray(input.classOrder) || !input.classOrder.length ||
      [...input.classOrder].some(label => typeof label !== 'string' || !label.trim()) ||
      new Set(input.classOrder).size !== input.classOrder.length) {
    throw compositionError('TM-COMPOSITION-001', 'classOrder must contain unique, non-empty canonical labels.');
  }
  return Object.freeze([...input.classOrder]);
}

function orderedPoseModel(
  model: LoadedPoseModel,
  raw: ReadonlyArray<string>,
  order: ReadonlyArray<string>
): {model: LoadedPoseModel; labels: ReadonlyArray<string>; aliases: ClassAliasMap} {
  if (raw.length < order.length || new Set(raw).size !== raw.length || raw.some(label => !label.trim()) ||
      typeof model.predict !== 'function' || typeof model.estimatePose !== 'function') {
    throw compositionError('TM-COMPOSITION-004', 'Loaded pose model does not expose enough distinct classes for classOrder.');
  }
  const labels = Object.freeze([...order, ...raw.slice(order.length).filter(label => !order.includes(label))]);
  const remap = new Map<string, string>();
  const alternativeNames: Array<[string, string[]]> = [];
  for (const [index, inputLabel] of raw.entries()) {
    if (index >= order.length && order.includes(inputLabel)) continue;
    const canonical = order[index] ?? inputLabel;
    remap.set(inputLabel, canonical);
    if (canonical !== inputLabel && !labels.includes(inputLabel)) {
      alternativeNames.push([canonical, [inputLabel]]);
    }
  }
  const predict = model.predict.bind(model);
  return {
    labels,
    aliases: new ClassAliasMap(Object.fromEntries(alternativeNames)),
    model: {
      ...(Object.hasOwn(model, 'model') ? {model: model.model} : {}),
      ...(Object.hasOwn(model, 'posenetModel') ? {posenetModel: model.posenetModel} : {}),
      dispose: model.dispose?.bind(model),
      getClassLabels: () => labels,
      estimatePose: model.estimatePose.bind(model),
      predict: async (input) => (await predict(input)).flatMap(result => {
        const className = remap.get(result.className);
        return className === undefined ? [] : [{...result, className}];
      })
    }
  };
}

function defaultCreateFile(bytes: Uint8Array, name: string, mimeType: string): File {
  if (typeof File !== 'function') {
    throw compositionError('TM-COMPOSITION-003', 'The browser File API is not available.');
  }
  return new File([bytes], name, {type: mimeType});
}

function validateRuntime(value: unknown): TMCompositionRuntime {
  if (
    !isRecord(value) ||
    typeof value.loadFromFiles !== 'function' ||
    typeof value.Webcam !== 'function'
  ) {
    throw new TypeError('TM composition runtime must provide loadFromFiles and Webcam.');
  }
  return value as unknown as TMCompositionRuntime;
}

function validateComputeController(value: unknown): TMComputeController | null {
  if (value === undefined) return null;
  if (
    !isRecord(value) ||
    typeof value.select !== 'function' ||
    typeof value.getSelection !== 'function' ||
    typeof value.getBackend !== 'function'
  ) {
    throw new TypeError(
      'TM composition compute controller must provide select, getSelection, and getBackend.'
    );
  }
  return value as unknown as TMComputeController;
}

function validateComputeMode(value: unknown): ComputeMode {
  if (value === undefined) return 'auto';
  return requireComputeMode(value);
}

function validateModelInitializationPolicy(value: unknown): PoseModelInitializationPolicy {
  if (value === undefined || value === 'legacy') return 'legacy';
  if (value === 'latest-needed') return value;
  throw new TypeError('modelInitializationPolicy must be legacy or latest-needed.');
}

function validateParallelModelInitialization(value: unknown): boolean {
  if (value === undefined || value === false) return false;
  if (value === true) return true;
  throw new TypeError('parallelModelInitialization must be a boolean.');
}

function validateRegistrationOptions(value: unknown): PoseModelRegistrationOptions {
  if (value === undefined) return {};
  if (!isRecord(value)) {
    throw compositionError(
      'TM-COMPOSITION-015',
      'Pose model registration options must be an object.'
    );
  }
  if (Object.keys(value).some((key) => key !== 'signal')) {
    throw compositionError(
      'TM-COMPOSITION-015',
      'Pose model registration options may only provide signal.'
    );
  }
  const signal = value.signal;
  if (
    signal !== undefined &&
    (!isRecord(signal) ||
      typeof signal.aborted !== 'boolean' ||
      typeof signal.addEventListener !== 'function' ||
      typeof signal.removeEventListener !== 'function')
  ) {
    throw compositionError(
      'TM-COMPOSITION-015',
      'Pose model registration signal must be an AbortSignal.'
    );
  }
  return signal === undefined ? {} : {signal: signal as unknown as AbortSignal};
}

function validateAccumulatedPoseConfiguration(value: unknown): AccumulatedPoseConfiguration {
  if (
    !isRecord(value) ||
    Object.keys(value).length !== 3 ||
    !Object.hasOwn(value, 'accumulationPerSecond') ||
    !Object.hasOwn(value, 'decayPerSecond') ||
    !Object.hasOwn(value, 'scoreThreshold')
  ) {
    throw compositionError(
      'TM-COMPOSITION-008',
      'Accumulated pose configuration must provide accumulationPerSecond, decayPerSecond, and scoreThreshold.'
    );
  }
  const accumulationPerSecond = value.accumulationPerSecond;
  const decayPerSecond = value.decayPerSecond;
  const scoreThreshold = value.scoreThreshold;
  if (
    typeof accumulationPerSecond !== 'number' ||
    !Number.isFinite(accumulationPerSecond) ||
    accumulationPerSecond < 0 ||
    typeof decayPerSecond !== 'number' ||
    !Number.isFinite(decayPerSecond) ||
    decayPerSecond < 0 ||
    decayPerSecond > 1 ||
    typeof scoreThreshold !== 'number' ||
    !Number.isFinite(scoreThreshold) ||
    scoreThreshold < 0
  ) {
    throw compositionError(
      'TM-COMPOSITION-008',
      'Accumulated pose configuration values are out of range.'
    );
  }
  return {accumulationPerSecond, decayPerSecond, scoreThreshold};
}

function validatePreviewMirroring(value: unknown): PreviewMirroring {
  if (value !== 'mirrored' && value !== 'unmirrored') {
    throw compositionError(
      'TM-COMPOSITION-010',
      'Preview mirroring must be either mirrored or unmirrored.'
    );
  }
  return value;
}

function validatePreviewPosition(value: unknown): PreviewPosition {
  if (
    value !== 'top-left' &&
    value !== 'top-right' &&
    value !== 'bottom-left' &&
    value !== 'bottom-right' &&
    value !== 'center' &&
    value !== 'full-stage'
  ) {
    throw compositionError(
      'TM-COMPOSITION-013',
      'Preview position must be top-left, top-right, bottom-left, bottom-right, center, or full-stage.'
    );
  }
  return value;
}

function validatePreviewOpacity(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
    throw compositionError(
      'TM-COMPOSITION-014',
      'Preview opacity must be a finite number from 0 to 1.'
    );
  }
  return value;
}

function validatePoseStyleColor(value: unknown, property: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw compositionError(
      'TM-COMPOSITION-016',
      `Pose overlay ${property} must be a non-empty CSS color string.`
    );
  }
  return value.trim();
}

function validatePoseStyleNumber(
  value: unknown,
  property: string,
  maximum?: number
): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0 ||
    (maximum !== undefined && value > maximum)
  ) {
    const range = maximum === undefined ? 'a non-negative finite number' : `from 0 to ${maximum}`;
    throw compositionError(
      'TM-COMPOSITION-016',
      `Pose overlay ${property} must be ${range}.`
    );
  }
  return value;
}

function validatePoseKeypointName(value: unknown): PoseKeypointName {
  if (!isPoseKeypointName(value)) {
    throw compositionError('TM-COMPOSITION-016', 'Pose overlay joint name is invalid.');
  }
  return value;
}

function validatePoseJointStyle(value: unknown): PoseJointStyle {
  if (
    !isRecord(value) ||
    Object.keys(value).length !== 3 ||
    !Object.hasOwn(value, 'color') ||
    !Object.hasOwn(value, 'opacity') ||
    !Object.hasOwn(value, 'radius')
  ) {
    throw compositionError(
      'TM-COMPOSITION-016',
      'Pose joint style must provide color, opacity, and radius.'
    );
  }
  return {
    color: validatePoseStyleColor(value.color, 'joint color'),
    opacity: validatePoseStyleNumber(value.opacity, 'joint opacity', 1),
    radius: validatePoseStyleNumber(value.radius, 'joint radius')
  };
}

function validatePoseBoneStyle(value: unknown): PoseBoneStyle {
  if (
    !isRecord(value) ||
    Object.keys(value).length !== 3 ||
    !Object.hasOwn(value, 'color') ||
    !Object.hasOwn(value, 'opacity') ||
    !Object.hasOwn(value, 'width')
  ) {
    throw compositionError(
      'TM-COMPOSITION-016',
      'Pose bone style must provide color, opacity, and width.'
    );
  }
  return {
    color: validatePoseStyleColor(value.color, 'bone color'),
    opacity: validatePoseStyleNumber(value.opacity, 'bone opacity', 1),
    width: validatePoseStyleNumber(value.width, 'bone width')
  };
}

function validatePoseOverlayConfidenceScaling(value: unknown): PoseOverlayConfidenceScaling {
  const keys = ['jointOpacity', 'jointRadius', 'boneOpacity', 'boneWidth'] as const;
  if (
    !isRecord(value) ||
    Object.keys(value).length !== keys.length ||
    keys.some((key) => !Object.hasOwn(value, key) || typeof value[key] !== 'boolean')
  ) {
    throw compositionError(
      'TM-COMPOSITION-016',
      'Pose confidence scaling must provide four boolean style options.'
    );
  }
  return {
    jointOpacity: value.jointOpacity as boolean,
    jointRadius: value.jointRadius as boolean,
    boneOpacity: value.boneOpacity as boolean,
    boneWidth: value.boneWidth as boolean
  };
}

function validateCameraSelection(value: unknown): CameraSelection {
  if (value === 'default' || value === 'front' || value === 'back') return value;
  if (
    !isRecord(value) ||
    Object.keys(value).length !== 1 ||
    !Object.hasOwn(value, 'deviceId') ||
    typeof value.deviceId !== 'string' ||
    value.deviceId.trim().length === 0
  ) {
    throw compositionError(
      'TM-COMPOSITION-011',
      'Camera selection must be default, front, back, or an object with one non-empty deviceId.'
    );
  }
  return Object.freeze({deviceId: value.deviceId});
}

function copyCameraSelection(selection: CameraSelection): CameraSelection {
  return typeof selection === 'string'
    ? selection
    : Object.freeze({deviceId: selection.deviceId});
}

function canonicalCameraDevices(value: unknown): ReadonlyArray<Readonly<CameraDevice>> {
  if (!Array.isArray(value)) {
    throw compositionError(
      'TM-COMPOSITION-012',
      'Camera device enumeration returned an invalid result.'
    );
  }
  const devices: CameraDevice[] = [];
  const seenDeviceIds = new Set<string>();
  for (const candidate of value) {
    if (!isRecord(candidate) || typeof candidate.deviceId !== 'string') continue;
    const deviceId = candidate.deviceId;
    if (deviceId.trim().length === 0 || seenDeviceIds.has(deviceId)) continue;
    seenDeviceIds.add(deviceId);
    devices.push(Object.freeze({
      deviceId,
      label: typeof candidate.label === 'string' ? candidate.label : ''
    }));
  }
  return Object.freeze(devices);
}

function validateFiles(
  input: PoseModelRegistrationInput,
  createFile: NonNullable<TMCompositionOptions['createFile']>
): {
  model: File;
  weights: File;
  metadata: File;
  sourceBytes: Readonly<{model: Uint8Array; weights: Uint8Array; metadata: Uint8Array}>;
} {
  if (!Array.isArray(input.files) || input.files.length !== 3) {
    throw compositionError(
      'TM-COMPOSITION-002',
      'A pose model must contain model.json, metadata.json, and exactly one weights .bin file.'
    );
  }
  const files = new Map<string, {file: File; bytes: Uint8Array}>();
  for (const candidate of input.files) {
    if (!isRecord(candidate) || typeof candidate.path !== 'string' || candidate.path.length === 0) {
      throw compositionError('TM-COMPOSITION-002', 'Pose model file path is invalid.');
    }
    const path = candidate.path;
    if (path.includes('/') || path.includes('\\') || files.has(path)) {
      throw compositionError(
        'TM-COMPOSITION-002',
        `Pose model file path must be a unique root filename: ${path}`
      );
    }
    const validName = path === 'model.json' || path === 'metadata.json' || path.endsWith('.bin');
    if (!validName) {
      throw compositionError('TM-COMPOSITION-002', `Unsupported pose model file: ${path}`);
    }
    const mimeType = path.endsWith('.json') ? 'application/json' : 'application/octet-stream';
    const bytes = copyBytes(candidate.bytes, path);
    const file = createFile(bytes, path, mimeType);
    if (!isRecord(file) || file.name !== path) {
      throw compositionError('TM-COMPOSITION-003', `File factory returned an invalid ${path}.`);
    }
    files.set(path, {file: file as File, bytes});
  }
  const model = files.get('model.json');
  const metadata = files.get('metadata.json');
  const weights = [...files.entries()].filter(([path]) => path.endsWith('.bin'));
  if (!model || !metadata || weights.length !== 1) {
    throw compositionError(
      'TM-COMPOSITION-002',
      'A pose model must contain model.json, metadata.json, and exactly one weights .bin file.'
    );
  }
  return {
    model: model.file,
    weights: weights[0]![1].file,
    metadata: metadata.file,
    sourceBytes: Object.freeze({
      model: model.bytes,
      weights: weights[0]![1].bytes,
      metadata: metadata.bytes
    })
  };
}

function sameBytes(first: Uint8Array, second: Uint8Array): boolean {
  if (first.byteLength !== second.byteLength) return false;
  for (let index = 0; index < first.byteLength; index += 1) {
    if (first[index] !== second[index]) return false;
  }
  return true;
}

function sameValidatedFiles(
  first: ReturnType<typeof validateFiles>,
  second: ReturnType<typeof validateFiles>
): boolean {
  return (
    first.weights.name === second.weights.name &&
    sameBytes(first.sourceBytes.model, second.sourceBytes.model) &&
    sameBytes(first.sourceBytes.weights, second.sourceBytes.weights) &&
    sameBytes(first.sourceBytes.metadata, second.sourceBytes.metadata)
  );
}

export function createTMComposition(options: TMCompositionOptions): TMComposition {
  if (!isRecord(options)) throw new TypeError('TM composition options must be an object.');
  const runtime = validateRuntime(options.runtime);
  const createFile = options.createFile ?? defaultCreateFile;
  if (typeof createFile !== 'function') throw new TypeError('createFile must be a function.');
  const modelInitializationPolicy = validateModelInitializationPolicy(
    options.modelInitializationPolicy
  );
  const parallelModelInitialization = validateParallelModelInitialization(
    options.parallelModelInitialization
  );
  const compute = validateComputeController(options.compute);
  let computeMode = validateComputeMode(options.computeMode);
  let computeSelection: ComputeBackendSelection | null = null;
  const accumulatedPoseListeners = new Set<AccumulatedPoseListener>();
  const extension = new TMExtension(
    {temporalPoseScoring: true, accumulatedPoseEvents: true, poseOverlay: true},
    {
      runtime,
      ...(compute ? {compute} : {}),
      computeMode,
      allowRemoteLibraries: false,
      onAccumulatedPoseChanged(event) {
        const immutableEvent = Object.freeze({...event});
        for (const listener of [...accumulatedPoseListeners]) {
          try {
            listener(immutableEvent);
          } catch {
            // Observers cannot change recognition semantics.
          }
        }
      }
    }
  );
  const models = new Map<string, ModelEntry>();
  const versions = new Map<string, number>();
  const pendingRegistrations = new Map<string, Set<Promise<PoseModelRegistration>>>();
  const registrationRequests = new Set<RegistrationRequest>();
  const modelDisposals = new WeakMap<object, Promise<void>>();
  const activeModelDisposals = new Set<Promise<void>>();
  const resourceDisposals = new WeakMap<object, Promise<void>>();
  let activeName: string | null = null;
  let cameraSelection: CameraSelection = 'default';
  let cameraSelectionQueue: Promise<void> = Promise.resolve();
  let released = false;
  let releasePromise: Promise<void> | null = null;
  let latestActiveRequest: RegistrationRequest | null = null;
  let latestPendingRequest: RegistrationRequest | null = null;

  function ensureActive(): void {
    if (released) {
      throw compositionError('TM-COMPOSITION-007', 'TM composition has been released.');
    }
  }

  function nextVersion(name: string): number {
    const version = (versions.get(name) ?? 0) + 1;
    versions.set(name, version);
    return version;
  }

  function trackRegistration(
    name: string,
    operation: Promise<PoseModelRegistration>
  ): Promise<PoseModelRegistration> {
    let pending = pendingRegistrations.get(name);
    if (!pending) {
      pending = new Set();
      pendingRegistrations.set(name, pending);
    }
    pending.add(operation);
    void operation.then(
      () => {
        pending!.delete(operation);
        if (pending!.size === 0) pendingRegistrations.delete(name);
      },
      () => {
        pending!.delete(operation);
        if (pending!.size === 0) pendingRegistrations.delete(name);
      }
    );
    return operation;
  }

  async function waitForRegistrations(
    operations: ReadonlyArray<Promise<PoseModelRegistration>>,
    errors: unknown[]
  ): Promise<void> {
    const results = await Promise.allSettled(operations);
    for (const result of results) {
      if (result.status === 'rejected' && result.reason?.name !== 'AbortError') {
        errors.push(result.reason);
      }
    }
  }

  async function waitForModelDisposals(
    operations: ReadonlyArray<Promise<void>>,
    errors: unknown[]
  ): Promise<void> {
    const results = await Promise.allSettled(operations);
    for (const result of results) {
      if (result.status === 'rejected') errors.push(result.reason);
    }
  }

  async function disposeResource(resource: DisposableResource): Promise<void> {
    const existing = resourceDisposals.get(resource);
    if (existing) return existing;
    const operation = Promise.resolve().then(() => resource.dispose());
    resourceDisposals.set(resource, operation);
    return operation;
  }

  function disposeModel(model: LoadedPoseModel): Promise<void> {
    const existing = modelDisposals.get(model);
    if (existing) return existing;
    const operation = Promise.resolve().then(async () => {
      await extension.waitForPreparedModelIdle(model);
      const errors: unknown[] = [];
      let resources: DisposableResource[];
      if (hasOfficialResourceShape(model)) {
        const classifier = disposableResource(model.model);
        const poseNet = disposableResource(model.posenetModel);
        resources = [classifier, poseNet].filter(
          (resource): resource is DisposableResource => resource !== null
        );
        if (!classifier || !poseNet || classifier === poseNet) {
          errors.push(
            compositionError(
              'TM-COMPOSITION-009',
              'Loaded pose model does not expose distinct disposable classifier and PoseNet resources.'
            )
          );
        }
      } else {
        const legacy = disposableResource(model);
        resources = legacy ? [legacy] : [];
        if (!legacy) {
          errors.push(
            compositionError(
              'TM-COMPOSITION-009',
              'Loaded pose model does not expose a complete disposal contract.'
            )
          );
        }
      }
      for (const resource of resources) {
        try {
          await disposeResource(resource);
        } catch (error) {
          errors.push(error);
        }
      }
      if (errors.length > 0) {
        throw aggregateCompositionError(
          'TM-COMPOSITION-009',
          'TM could not completely dispose a loaded pose model.',
          errors
        );
      }
    });
    modelDisposals.set(model, operation);
    activeModelDisposals.add(operation);
    void operation.then(
      () => activeModelDisposals.delete(operation),
      () => activeModelDisposals.delete(operation)
    );
    return operation;
  }

  function stopActiveModel(model: LoadedPoseModel): unknown[] {
    const errors: unknown[] = [];
    try {
      extension.clearPreparedModel(model);
      extension.clearClassAliases();
    } catch (error) {
      errors.push(error);
    }
    activeName = null;
    return errors;
  }

  function requestWasCancelled(request: RegistrationRequest): boolean {
    return (
      request.controller.signal.aborted ||
      released ||
      versions.get(request.name) !== request.version
    );
  }

  function settleRegistrationRequest(
    request: RegistrationRequest,
    result: {registration: PoseModelRegistration} | {error: unknown}
  ): void {
    if (request.settled) return;
    request.settled = true;
    if (request.externalSignal && request.externalAbort) {
      request.externalSignal.removeEventListener('abort', request.externalAbort);
    }
    registrationRequests.delete(request);
    if ('registration' in result) request.resolve(result.registration);
    else request.reject(result.error);
  }

  function cancelRegistrationRequest(request: RegistrationRequest, reason?: unknown): void {
    if (!request.controller.signal.aborted) request.controller.abort(reason);
    if (latestPendingRequest === request) latestPendingRequest = null;
    if (!request.started) {
      settleRegistrationRequest(request, {error: abortError(request.name)});
    }
  }

  // The extension owns the requested mode so the composition and the block
  // surface can never negotiate against two different targets.
  async function ensureComputeBackend(): Promise<void> {
    if (!compute) return;
    computeSelection = await extension.ensureComputeBackend();
  }

  async function executeRegistrationRequest(
    request: RegistrationRequest
  ): Promise<PoseModelRegistration> {
    if (requestWasCancelled(request)) throw abortError(request.name);
    // TensorFlow.js binds tensors to the active backend, so the backend has to
    // be settled before the first model allocates anything. Compositions
    // without a compute controller keep their original scheduling.
    if (compute) {
      await ensureComputeBackend();
      if (requestWasCancelled(request)) throw abortError(request.name);
    }
    let loaded: unknown;
    try {
      loaded = await runtime.loadFromFiles(
        request.files.model,
        request.files.weights,
        request.files.metadata,
        {
          signal: request.controller.signal,
          ...(parallelModelInitialization ? {parallelModelInitialization: true} : {})
        }
      );
    } catch (error) {
      if (requestWasCancelled(request) && (error as {name?: unknown})?.name === 'AbortError') {
        throw abortError(request.name);
      }
      throw error;
    }
    if (!isRecord(loaded)) {
      if (requestWasCancelled(request)) throw abortError(request.name);
      throw compositionError(
        'TM-COMPOSITION-004',
        `TM failed to load model ${request.name}.`
      );
    }
    let model = loaded as LoadedPoseModel;
    if (!hasCompleteDisposalContract(model)) {
      await disposeModel(model);
    }
    if (requestWasCancelled(request)) {
      await disposeModel(model);
      throw abortError(request.name);
    }
    let registration: PoseModelRegistration;
    let aliases = request.classAliases;
    try {
      let labels = labelsFor(model);
      if (request.classOrder) {
        const ordered = orderedPoseModel(model, labels, request.classOrder);
        ({model, labels, aliases} = ordered);
      }
      registration = Object.freeze({name: request.name, labels});
      aliases.validateLabels(labels);
      if (activeName === request.name) extension.usePreparedModel(model, aliases.toConfig());
    } catch (error) {
      await disposeModel(model);
      throw error;
    }
    const previous = models.get(request.name);
    models.set(request.name, {model, registration, classAliases: aliases, ordered: Boolean(request.classOrder)});
    if (previous) await disposeModel(previous.model);
    if (requestWasCancelled(request)) {
      if (models.get(request.name)?.model === model) models.delete(request.name);
      if (activeName === request.name) stopActiveModel(model);
      await disposeModel(model);
      throw abortError(request.name);
    }
    return registration;
  }

  function advanceLatestNeededQueue(request: RegistrationRequest): void {
    if (latestActiveRequest !== request) return;
    latestActiveRequest = null;
    const next = latestPendingRequest;
    latestPendingRequest = null;
    if (!next || next.settled) return;
    latestActiveRequest = next;
    startRegistrationRequest(next);
  }

  function startRegistrationRequest(request: RegistrationRequest): void {
    if (request.started || request.settled) return;
    request.started = true;
    void executeRegistrationRequest(request)
      .then(
        (registration) => settleRegistrationRequest(request, {registration}),
        (error) => settleRegistrationRequest(request, {error})
      )
      .finally(() => {
        if (modelInitializationPolicy === 'latest-needed') {
          advanceLatestNeededQueue(request);
        }
      });
  }

  function scheduleRegistrationRequest(request: RegistrationRequest): void {
    if (modelInitializationPolicy === 'legacy') {
      startRegistrationRequest(request);
      return;
    }
    if (!latestActiveRequest) {
      latestActiveRequest = request;
      startRegistrationRequest(request);
      return;
    }
    cancelRegistrationRequest(latestActiveRequest, 'superseded');
    if (latestPendingRequest) {
      cancelRegistrationRequest(latestPendingRequest, 'superseded');
    }
    latestPendingRequest = request;
  }

  function createRegistrationRequest(
    name: string,
    files: ReturnType<typeof validateFiles>,
    classAliases: ClassAliasMap,
    classOrder: ReadonlyArray<string> | undefined,
    version: number,
    externalSignal?: AbortSignal
  ): RegistrationRequest {
    let resolve!: (registration: PoseModelRegistration) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<PoseModelRegistration>((resolvePromise, rejectPromise) => {
      resolve = resolvePromise;
      reject = rejectPromise;
    });
    const request: RegistrationRequest = {
      name,
      files,
      classAliases,
      classOrder,
      version,
      controller: new AbortController(),
      externalSignal,
      promise,
      resolve,
      reject,
      started: false,
      settled: false
    };
    registrationRequests.add(request);
    if (externalSignal) {
      request.externalAbort = () => cancelRegistrationRequest(request, externalSignal.reason);
      externalSignal.addEventListener('abort', request.externalAbort, {once: true});
      if (externalSignal.aborted) request.externalAbort();
    }
    return request;
  }

  function equivalentRegistrationRequest(
    name: string,
    files: ReturnType<typeof validateFiles>,
    classAliases: ClassAliasMap,
    classOrder: ReadonlyArray<string> | undefined,
    externalSignal?: AbortSignal
  ): RegistrationRequest | undefined {
    if (modelInitializationPolicy !== 'latest-needed') return undefined;
    for (const request of registrationRequests) {
      if (
        !request.settled &&
        request.name === name &&
        request.externalSignal === externalSignal &&
        request.classAliases.equals(classAliases) &&
        request.classOrder?.length === classOrder?.length &&
        (classOrder === undefined || classOrder.every((name, index) => request.classOrder?.[index] === name)) &&
        sameValidatedFiles(request.files, files)
      ) {
        return request;
      }
    }
    return undefined;
  }

  function activeAliasEntry(): ModelEntry {
    ensureActive();
    const entry = activeName === null ? undefined : models.get(activeName);
    if (!entry) throw compositionError('TM-COMPOSITION-006', 'Activate a pose model before configuring aliases.');
    if (entry.ordered) throw compositionError('TM-COMPOSITION-001', 'Class aliases are fixed for a model registered with classOrder.');
    return entry;
  }

  function setActiveClassAliases(aliases: ClassAliasMap): void {
    const entry = activeAliasEntry();
    aliases.validateLabels(entry.registration.labels);
    extension.setClassAliases(aliases.toConfig());
    entry.classAliases = aliases;
  }

  const composition: TMComposition = {
    registerPoseModel(input, registrationOptions) {
      let name: string;
      let files: ReturnType<typeof validateFiles>;
      let version: number;
      let classAliases: ClassAliasMap;
      let classOrder: ReadonlyArray<string> | undefined;
      let signal: AbortSignal | undefined;
      try {
        ensureActive();
        if (!isRecord(input)) {
          throw compositionError('TM-COMPOSITION-001', 'Pose model input must be an object.');
        }
        name = requireName(input.name);
        ({signal} = validateRegistrationOptions(registrationOptions));
        if (signal?.aborted) throw abortError(name);
        files = validateFiles(input, createFile);
        classOrder = classOrderFor(input);
        classAliases = new ClassAliasMap(input.classAliases);
        if (activeName === name && extension.isRecognizing()) {
          throw compositionError(
            'TM-COMPOSITION-005',
            `Stop recognition before replacing active pose model ${name}.`
          );
        }
        const equivalent = equivalentRegistrationRequest(name, files, classAliases, classOrder, signal);
        if (equivalent) return equivalent.promise;
        version = nextVersion(name);
      } catch (error) {
        return Promise.reject(error);
      }
      const request = createRegistrationRequest(name, files, classAliases, classOrder, version, signal);
      const operation = trackRegistration(name, request.promise);
      if (!request.settled) scheduleRegistrationRequest(request);
      return operation;
    },

    activatePoseModel(name) {
      ensureActive();
      const normalizedName = requireName(name);
      const entry = models.get(normalizedName);
      if (!entry) {
        throw compositionError(
          'TM-COMPOSITION-006',
          `Pose model is not registered: ${normalizedName}`
        );
      }
      if (extension.isRecognizing() && activeName !== normalizedName) {
        throw compositionError(
          'TM-COMPOSITION-005',
          'Stop recognition before changing the active pose model.'
        );
      }
      extension.usePreparedModel(entry.model, entry.classAliases.toConfig());
      activeName = normalizedName;
    },

    async releasePoseModel(name) {
      ensureActive();
      const normalizedName = requireName(name);
      nextVersion(normalizedName);
      const pending = [...(pendingRegistrations.get(normalizedName) ?? [])];
      for (const request of registrationRequests) {
        if (request.name === normalizedName) {
          cancelRegistrationRequest(request, 'model-released');
        }
      }
      const entry = models.get(normalizedName);
      const errors: unknown[] = [];
      if (entry) {
        models.delete(normalizedName);
        if (activeName === normalizedName) errors.push(...stopActiveModel(entry.model));
        try {
          await disposeModel(entry.model);
        } catch (error) {
          errors.push(error);
        }
      }
      await waitForRegistrations(pending, errors);
      if (errors.length > 0) {
        throw new AggregateError(errors, `Failed to release pose model ${normalizedName}.`);
      }
    },

    async releaseAll() {
      if (releasePromise) return releasePromise;
      released = true;
      accumulatedPoseListeners.clear();
      releasePromise = (async () => {
        await cameraSelectionQueue;
        cameraSelection = 'default';
        for (const name of versions.keys()) nextVersion(name);
        const startedDisposals = [...activeModelDisposals];
        const pending = [...pendingRegistrations.values()].flatMap((operations) => [
          ...operations
        ]);
        for (const request of [...registrationRequests]) {
          cancelRegistrationRequest(request, 'composition-released');
        }
        const entries = [...models.values()].reverse();
        const activeEntry = activeName ? models.get(activeName) : null;
        models.clear();
        const errors: unknown[] = [];
        if (activeEntry) {
          errors.push(...stopActiveModel(activeEntry.model));
        }
        try {
          extension.stopCamera();
        } catch (error) {
          errors.push(error);
        }
        activeName = null;
        for (const entry of entries) {
          try {
            await disposeModel(entry.model);
          } catch (error) {
            errors.push(error);
          }
        }
        await waitForRegistrations(pending, errors);
        await waitForModelDisposals(startedDisposals, errors);
        try {
          extension.dispose();
        } catch (error) {
          errors.push(error);
        }
        if (errors.length > 0) {
          throw new AggregateError(errors, 'Failed to release all pose models.');
        }
      })();
      return releasePromise;
    },

    isPoseModelRegistered(name) {
      return models.has(requireName(name));
    },

    getActivePoseModelName() {
      return activeName;
    },

    showPreview() {
      ensureActive();
      extension.showPreview();
    },

    hidePreview() {
      ensureActive();
      extension.hidePreview();
    },

    isPreviewVisible() {
      ensureActive();
      return extension.isPreviewVisible();
    },

    setPreviewOpacity(opacity) {
      ensureActive();
      extension.setPreviewOpacity({OPACITY: validatePreviewOpacity(opacity)});
    },

    setPreviewPosition(position) {
      ensureActive();
      extension.setPreviewPosition({POSITION: validatePreviewPosition(position)});
    },

    setPreviewMirroring(mode) {
      ensureActive();
      extension.setPreviewMirroring({MIRRORING: validatePreviewMirroring(mode)});
    },

    setRecognitionMirroring(mode) {
      ensureActive();
      extension.setRecognitionMirroring({MIRRORING: validatePreviewMirroring(mode)});
    },

    showPoseOverlay() {
      ensureActive();
      extension.showPoseOverlay();
    },

    hidePoseOverlay() {
      ensureActive();
      extension.hidePoseOverlay();
    },

    isPoseOverlayVisible() {
      ensureActive();
      return extension.isPoseOverlayVisible();
    },

    setPoseJointStyle(part, style) {
      ensureActive();
      const normalizedPart = validatePoseKeypointName(part);
      const normalizedStyle = validatePoseJointStyle(style);
      extension.setPoseJointStyle({
        PART: normalizedPart,
        COLOR: normalizedStyle.color,
        OPACITY: normalizedStyle.opacity,
        RADIUS: normalizedStyle.radius
      });
    },

    setPoseBoneStyle(style) {
      ensureActive();
      const normalizedStyle = validatePoseBoneStyle(style);
      extension.setPoseBoneStyle({
        COLOR: normalizedStyle.color,
        OPACITY: normalizedStyle.opacity,
        WIDTH: normalizedStyle.width
      });
    },

    setPoseOverlayMinimumConfidence(confidence) {
      ensureActive();
      extension.setPoseOverlayMinimumConfidence({
        CONFIDENCE: validatePoseStyleNumber(confidence, 'minimum confidence', 1)
      });
    },

    setPoseOverlayConfidenceScaling(options) {
      ensureActive();
      const scaling = validatePoseOverlayConfidenceScaling(options);
      const properties = [
        ['joint-opacity', scaling.jointOpacity],
        ['joint-radius', scaling.jointRadius],
        ['bone-opacity', scaling.boneOpacity],
        ['bone-width', scaling.boneWidth]
      ] as const;
      for (const [property, enabled] of properties) {
        extension.setPoseConfidenceScaling({PROPERTY: property, STATE: enabled ? 'on' : 'off'});
      }
    },

    async listCameraDevices() {
      ensureActive();
      try {
        const devices = await extension.refreshCameraDevices();
        ensureActive();
        return canonicalCameraDevices(devices);
      } catch (error) {
        if (released) ensureActive();
        const wrapped = compositionError(
          'TM-COMPOSITION-012',
          'Camera device enumeration is unavailable.'
        );
        Object.defineProperty(wrapped, 'cause', {value: error});
        throw wrapped;
      }
    },

    selectCamera(selection) {
      let canonicalSelection: CameraSelection;
      try {
        ensureActive();
        canonicalSelection = validateCameraSelection(selection);
      } catch (error) {
        return Promise.reject(error);
      }
      const operation = cameraSelectionQueue.then(async () => {
        ensureActive();
        if (typeof canonicalSelection === 'string') {
          await extension.setCameraSelection({CAMERA: canonicalSelection});
        } else {
          await extension.setCameraDeviceId(canonicalSelection.deviceId);
        }
        ensureActive();
        cameraSelection = canonicalSelection;
      });
      cameraSelectionQueue = operation.catch(() => undefined);
      return operation;
    },

    getCameraSelection() {
      ensureActive();
      return copyCameraSelection(cameraSelection);
    },

    getActiveCamera() {
      ensureActive();
      if (!extension.isCameraRunning()) return null;
      const deviceId = String(extension.cameraDeviceIdReporter());
      if (deviceId.trim().length === 0) return null;
      return Object.freeze({
        deviceId,
        label: String(extension.cameraDeviceNameReporter())
      });
    },

    startCamera() {
      ensureActive();
      return extension.startCamera();
    },

    stopCamera() {
      extension.stopCamera();
    },

    isCameraRunning() {
      return extension.isCameraRunning();
    },

    async startRecognition() {
      ensureActive();
      if (!activeName) {
        throw compositionError('TM-COMPOSITION-006', 'Activate a pose model first.');
      }
      await extension.startRecognition();
    },

    stopRecognition() {
      extension.stopRecognition();
    },

    isRecognizing() {
      return extension.isRecognizing();
    },

    currentPose() {
      return String(extension.currentPoseReporter());
    },

    confidence() {
      return Number(extension.scoreReporter());
    },

    confidenceOf(name) {
      return Number(extension.poseScoreReporter({NAME: requireName(name)}));
    },

    setClassAliases(aliases) {
      setActiveClassAliases(new ClassAliasMap(aliases));
    },

    addClassAlias(name, alias) {
      setActiveClassAliases(activeAliasEntry().classAliases.add(name, alias));
    },

    removeClassAlias(name, alias) {
      setActiveClassAliases(activeAliasEntry().classAliases.remove(name, alias));
    },

    clearClassAliases() {
      setActiveClassAliases(new ClassAliasMap());
    },

    configureAccumulatedPose(input) {
      ensureActive();
      const configuration = validateAccumulatedPoseConfiguration(input);
      extension.setAccumulatedPoseParameters({
        ACCUMULATION: configuration.accumulationPerSecond,
        DECAY: configuration.decayPerSecond
      });
      extension.setAccumulatedPoseThreshold({THRESHOLD: configuration.scoreThreshold});
    },

    resetAccumulatedPose() {
      ensureActive();
      extension.resetAccumulatedPose();
    },

    accumulatedPose() {
      return String(extension.accumulatedPoseReporter());
    },

    accumulatedScore() {
      return Number(extension.accumulatedScoreReporter());
    },

    accumulatedScoreOf(name) {
      return Number(extension.accumulatedPoseScoreReporter({NAME: requireName(name)}));
    },

    async selectComputeBackend(mode) {
      ensureActive();
      if (!compute) {
        throw compositionError(
          'TM-COMPOSITION-017',
          'TM composition was created without a compute controller.'
        );
      }
      const requested = validateComputeMode(mode);
      if (requested !== computeMode && (models.size > 0 || registrationRequests.size > 0)) {
        // Registered models hold tensors in the memory of the backend that
        // loaded them, so they cannot survive a backend switch.
        throw compositionError(
          'TM-COMPOSITION-018',
          'Release every registered pose model before changing the compute backend.'
        );
      }
      computeMode = requested;
      await extension.setComputeMode({MODE: requested});
      computeSelection = await extension.ensureComputeBackend();
      if (!computeSelection) {
        throw compositionError(
          'TM-COMPOSITION-019',
          'TM compute controller did not report a backend selection.'
        );
      }
      return computeSelection;
    },

    getComputeBackend() {
      return computeSelection;
    },

    subscribeAccumulatedPose(listener) {
      ensureActive();
      if (typeof listener !== 'function') {
        throw compositionError(
          'TM-COMPOSITION-008',
          'Accumulated pose listener must be a function.'
        );
      }
      accumulatedPoseListeners.add(listener);
      let subscribed = true;
      return () => {
        if (!subscribed) return;
        subscribed = false;
        accumulatedPoseListeners.delete(listener);
      };
    }
  };
  return Object.freeze(composition);
}
