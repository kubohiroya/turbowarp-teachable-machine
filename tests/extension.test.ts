import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {
  cameraSourceRuntimeKey,
  readCameraSourceRuntime
} from '@kubohiroya/turbowarp-camera-source/runtime';
import {
  BLOCK_ICON_URI,
  BROWSER_RUNTIME_URL,
  DOCS_URI,
  initializeCameraReadbackContext,
  mapKeypointsToFrame,
  TMExtension,
  VERSION
} from '../src/extension.js';
import packageMetadata from '../package.json' with {type: 'json'};

const visibleRect = {left: 0, top: 0, right: 480, bottom: 360, width: 480, height: 360};

function createElement(tagName = 'DIV', rect = visibleRect) {
  const attributes: Record<string, string> = {};
  const children: any[] = [];
  const element: any = {
    tagName,
    style: {},
    dataset: {},
    attributes,
    children,
    parentElement: null,
    parentNode: null,
    width: tagName === 'CANVAS' ? 480 : undefined,
    height: tagName === 'CANVAS' ? 360 : undefined,
    getContext: tagName === 'CANVAS' ? vi.fn(() => ({})) : undefined,
    getBoundingClientRect: vi.fn(() => rect),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    setAttribute(name: string, value: unknown) {
      attributes[name] = String(value);
    },
    getAttribute(name: string) {
      return attributes[name] ?? null;
    },
    appendChild(child: any) {
      if (!children.includes(child)) children.push(child);
      child.parentElement = element;
      child.parentNode = element;
      return child;
    },
    removeChild(child: any) {
      const index = children.indexOf(child);
      if (index >= 0) children.splice(index, 1);
      child.parentElement = null;
      child.parentNode = null;
      return child;
    }
  };
  return element;
}

let querySelector: ReturnType<typeof vi.fn>;
let getUserMedia: ReturnType<typeof vi.fn>;

/** A stream whose single video track answers the way a real one does. */
function fakeStream(deviceId = 'default-id', label = 'Default Camera') {
  const track = {kind: 'video', label, stop: vi.fn(), getSettings: () => ({deviceId})};
  return {getVideoTracks: () => [track], getTracks: () => [track], track};
}
let querySelectorAll: ReturnType<typeof vi.fn>;
let enumerateDevices: ReturnType<typeof vi.fn>;
let scripts: any[];

beforeEach(() => {
  scripts = [];
  querySelector = vi.fn(() => null);
  querySelectorAll = vi.fn(() => []);
  enumerateDevices = vi.fn(async () => []);

  vi.stubGlobal('document', {
    scripts,
    visibilityState: 'visible',
    createElement: vi.fn((tag: string) => createElement(tag.toUpperCase())),
    createElementNS: vi.fn((_namespace: string, tag: string) => createElement(tag.toUpperCase())),
    head: {appendChild: vi.fn((script: any) => scripts.push(script))},
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    querySelector,
    querySelectorAll
  });
  vi.stubGlobal('window', {
    getComputedStyle: vi.fn((element: any) => ({
      position: element.style.position || 'static',
      display: element.style.display || 'block',
      visibility: element.style.visibility || 'visible',
      opacity: element.style.opacity || '1'
    }))
  });
  getUserMedia = vi.fn(async () => fakeStream());
  vi.stubGlobal('requestAnimationFrame', vi.fn());
  vi.stubGlobal('performance', {now: vi.fn(() => 100)});
  vi.stubGlobal('navigator', {mediaDevices: {enumerateDevices, getUserMedia}});
  vi.stubGlobal('Scratch', {
    BlockType: {COMMAND: 'command', REPORTER: 'reporter', BOOLEAN: 'boolean', HAT: 'hat'},
    ArgumentType: {STRING: 'string', NUMBER: 'number', BOOLEAN: 'boolean'},
    translate: (value: string | {default: string}) => typeof value === 'string' ? value : value.default,
    extensions: {unsandboxed: true, register: vi.fn()}
  });
});

afterEach(() => vi.unstubAllGlobals());

describe('initializeCameraReadbackContext', () => {
  it('uses a normal 2D context for the TensorFlow CPU backend', () => {
    const canvas = createElement('CANVAS');

    initializeCameraReadbackContext(canvas, 'cpu');

    expect(canvas.getContext).toHaveBeenCalledWith('2d');
  });

  it('does not query the loaded TensorFlow runtime', () => {
    const canvas = createElement('CANVAS');
    const getBackend = vi.fn(() => 'cpu');
    vi.stubGlobal('tf', {getBackend});

    initializeCameraReadbackContext(canvas);

    expect(getBackend).not.toHaveBeenCalled();
    expect(canvas.getContext).toHaveBeenCalledWith('2d');
  });

  it.each(['webgl', null])('uses a normal 2D context for the %s backend', (backend) => {
    const canvas = createElement('CANVAS');

    initializeCameraReadbackContext(canvas, backend);

    expect(canvas.getContext).toHaveBeenCalledWith('2d');
  });

  it('ignores a backend query that would fail', () => {
    const canvas = createElement('CANVAS');
    const getBackend = vi.fn(() => { throw new Error('not ready'); });
    vi.stubGlobal('tf', {getBackend});

    initializeCameraReadbackContext(canvas);

    expect(getBackend).not.toHaveBeenCalled();
    expect(canvas.getContext).toHaveBeenCalledWith('2d');
  });
});

describe('TMExtension', () => {
  it.each(['pose', 'image', 'audio'])('normalizes %s predictions, lookups and events once', (mode) => {
    const events: any[] = [];
    const tm = new TMExtension({accumulatedPoseEvents: true}, {
      onAccumulatedPoseChanged: event => events.push(event)
    });
    tm.setRecognitionMode({MODE: mode});
    tm.addClassAlias({NAME: 'stand', ALIAS: 'Class 1'});
    tm.addClassAlias({NAME: 'kime', ALIAS: 'Class 2'});
    tm.addClassAlias({NAME: 'kime', ALIAS: '決めポーズ'});
    vi.spyOn(performance, 'now').mockReturnValue(1000);
    tm.startAccumulatedPoseSession(0);
    tm.applyPredictions([{className: 'Class 1', probability: 0.2}, {className: 'Class 2', probability: 0.8}]);
    expect(tm.currentPoseReporter()).toBe('kime');
    expect(tm.accumulatedPoseReporter()).toBe('kime');
    expect(events.at(-1)?.poseName).toBe('kime');
    for (const name of ['kime', 'Class 2', '決めポーズ']) {
      expect(tm.poseScoreReporter({NAME: name})).toBe(0.8);
      expect(tm.accumulatedPoseScoreReporter({NAME: name})).toBeCloseTo(0.8);
      expect(tm.isPose({NAME: name})).toBe(true);
      expect(tm.isPoseWithThreshold({NAME: name, THRESHOLD: 0.9})).toBe(false);
    }
    tm.applyPredictions([{className: 'stand', probability: 0.1}, {className: 'kime', probability: 0.9}]);
    expect(tm.poseScoreReporter({NAME: 'Class 2'})).toBe(0.9);
    tm.removeClassAlias({NAME: 'kime', ALIAS: 'Class 2'});
    expect(tm.currentPoseReporter()).toBe('');
    expect(tm.accumulatedPoseReporter()).toBe('');
    tm.clearClassAliases();
    tm.applyPredictions([{className: 'Class 2', probability: 0.9}]);
    expect(tm.currentPoseReporter()).toBe('Class 2');
    expect(tm.poseScoreReporter({NAME: 'kime'})).toBe(0);
    tm.dispose();
  });

  it('rejects alias conflicts transactionally and never merges two model classes', () => {
    const tm = new TMExtension();
    tm.setClassAliases({stand: ['Class 1'], kime: ['Class 2']});
    expect(() => tm.addClassAlias({NAME: 'kime', ALIAS: 'Class 1'})).toThrow(/Conflicting/);
    expect(() => tm.addClassAlias({NAME: 'Class 1', ALIAS: 'new'})).toThrow(/Conflicting/);
    expect(() => tm.addClassAlias({NAME: '', ALIAS: 'new'})).toThrow(/non-empty/);
    expect(() => tm.usePreparedModel({getClassLabels: () => ['stand', 'Class 1']})).toThrow(/Multiple model/);
    expect(tm.isModelLoaded()).toBe(false);
    expect(() => tm.applyPredictions([{className: 'stand', probability: 0.6}, {className: 'Class 1', probability: 0.4}])).toThrow(/Multiple model/);
    expect(tm.getClassAliases()).toEqual({stand: ['Class 1'], kime: ['Class 2']});
    tm.recognizing = true;
    expect(() => tm.clearClassAliases()).toThrow(/Stop recognition/);
    tm.stopRecognition();
    tm.clearClassAliases();
    tm.dispose();
  });

  it('exposes the expected extension ID and blocks', () => {
    const info = new TMExtension().getInfo() as {
      id: string;
      docsURI: string;
      blockIconURI: string;
      blocks: Array<{opcode: string}>;
      menus: {cameraMenu: {items: string}};
    };
    expect(info.id).toBe('kubohiroyatm');
    expect(info.docsURI).toBe(DOCS_URI);
    expect(info.docsURI).toBe('https://kubohiroya.github.io/turbowarp-teachable-machine/');
    expect(info.blockIconURI).toBe(BLOCK_ICON_URI);
    const iconSvg = decodeURIComponent(BLOCK_ICON_URI.slice('data:image/svg+xml,'.length));
    expect(iconSvg).toContain('viewBox="0 0 48 48"');
    expect(iconSvg).toContain('<circle cx="24" cy="15" r="4"');
    expect(iconSvg).not.toContain('<rect');
    expect(new TMExtension().versionReporter()).toBe(VERSION);
    expect(VERSION).toBe(`${packageMetadata.version}-typescript`);
    expect(info.blocks).toHaveLength(53);
    const opcodes = info.blocks.map((block) => block.opcode);
    expect(opcodes).toEqual(expect.arrayContaining([
      'setRecognitionMode',
      'recognitionModeReporter',
      'startRecognition',
      'stopRecognition',
      'isRecognizing',
      'firstRecognitionMsReporter',
      'addClassAlias', 'removeClassAlias', 'clearClassAliases'
    ]));
    expect(opcodes).not.toEqual(expect.arrayContaining([
      'startPredict',
      'stopPredict',
      'isPredicting',
      'firstPredictMsReporter'
    ]));
    const extension = new TMExtension() as Record<string, unknown>;
    expect(extension.startPredict).toBeUndefined();
    expect(extension.stopPredict).toBeUndefined();
    expect(extension.isPredicting).toBeUndefined();
    expect(extension.firstPredictMsReporter).toBeUndefined();
    expect(info.menus.cameraMenu.items).toBe('getCameraMenuItems');
  });

  it('exposes accumulated pose blocks by default and can disable them with the feature flag', () => {
    expect(
      (new TMExtension({temporalPoseScoring: false}).getInfo() as {blocks: Array<{opcode: string}>})
        .blocks.map((block) => block.opcode)
    ).not.toContain('accumulatedPoseReporter');
    const info = new TMExtension({
      temporalPoseScoring: true,
      poseOverlay: false
    }).getInfo() as {
      blocks: Array<{opcode: string}>;
    };
    expect(info.blocks).toHaveLength(47);
    expect(info.blocks.map((block) => block.opcode)).toEqual(expect.arrayContaining([
      'setAccumulatedPoseParameters',
      'setAccumulatedPoseThreshold',
      'resetAccumulatedPose',
      'accumulatedPoseReporter',
      'accumulatedScoreReporter',
      'accumulatedPoseScoreReporter'
    ]));
  });

  it('exposes pose overlay blocks by default and can disable them with the feature flag', () => {
    const disabled = new TMExtension({poseOverlay: false}).getInfo() as {
      blocks: Array<{opcode: string}>;
    };
    const enabled = new TMExtension().getInfo() as {
      blocks: Array<{opcode: string}>;
      menus: {
        poseKeypointMenu: {items: Array<{value: string}>};
        poseConfidencePropertyMenu: {items: Array<{value: string}>};
      };
    };

    expect(disabled.blocks).toHaveLength(47);
    expect(disabled.blocks.map((block) => block.opcode)).not.toContain('setPoseJointStyle');
    expect(enabled.blocks).toHaveLength(53);
    expect(enabled.blocks.map((block) => block.opcode)).toEqual(expect.arrayContaining([
      'setPoseOverlayVisibility',
      'isPoseOverlayVisible',
      'setPoseJointStyle',
      'setPoseBoneStyle',
      'setPoseOverlayMinimumConfidence',
      'setPoseConfidenceScaling'
    ]));
    expect(enabled.menus.poseKeypointMenu.items).toHaveLength(17);
    expect(enabled.menus.poseConfidencePropertyMenu.items.map(({value}) => value)).toEqual([
      'joint-opacity', 'joint-radius', 'bone-opacity', 'bone-width'
    ]);
  });

  it('reports accumulated pose event capability only when both feature flags are enabled', () => {
    expect(new TMExtension().supportsAccumulatedPoseEvents()).toBe(false);
    expect(new TMExtension({
      temporalPoseScoring: true
    }).supportsAccumulatedPoseEvents()).toBe(false);
    expect(new TMExtension({
      temporalPoseScoring: true,
      accumulatedPoseEvents: true
    }).supportsAccumulatedPoseEvents()).toBe(true);
  });

  it('emits versioned events only when the accumulated pose name changes', () => {
    const emit = vi.fn();
    (Scratch as any).vm = {runtime: {emit}};
    const extension = new TMExtension({
      temporalPoseScoring: true,
      accumulatedPoseEvents: true
    });
    extension.setAccumulatedPoseParameters({ACCUMULATION: 1, DECAY: 0});
    extension.startAccumulatedPoseSession(0);

    extension.updateAccumulatedPose([
      {className: 'jump', probability: 1},
      {className: 'stand', probability: 0}
    ], 1000);
    extension.updateAccumulatedPose([
      {className: 'jump', probability: 1},
      {className: 'stand', probability: 0}
    ], 2000);
    extension.updateAccumulatedPose([
      {className: 'jump', probability: 0},
      {className: 'stand', probability: 1}
    ], 3000);

    expect(emit).toHaveBeenCalledTimes(2);
    expect(emit).toHaveBeenNthCalledWith(1, 'TM_ACCUMULATED_POSE_CHANGED', {
      version: 2,
      poseName: 'jump',
      previousPoseName: '',
      score: 1,
      reason: 'recognition',
      timestamp: 100
    });
    expect(emit).toHaveBeenNthCalledWith(2, 'TM_ACCUMULATED_POSE_CHANGED', {
      version: 2,
      poseName: 'stand',
      previousPoseName: 'jump',
      score: 1,
      reason: 'recognition',
      timestamp: 100
    });
  });

  it('emits one empty transition for reset or stop and does not duplicate it', () => {
    const emit = vi.fn();
    (Scratch as any).vm = {runtime: {emit}};
    const extension = new TMExtension({
      temporalPoseScoring: true,
      accumulatedPoseEvents: true
    });
    extension.setAccumulatedPoseParameters({ACCUMULATION: 1, DECAY: 1});
    extension.startAccumulatedPoseSession(0);
    extension.updateAccumulatedPose([{className: 'jump', probability: 1}], 1000);

    extension.resetAccumulatedPose();
    extension.stopRecognition();
    expect(emit).toHaveBeenLastCalledWith('TM_ACCUMULATED_POSE_CHANGED', {
      version: 2,
      poseName: '',
      previousPoseName: 'jump',
      score: 0,
      reason: 'reset',
      timestamp: 100
    });
    expect(emit).toHaveBeenCalledTimes(2);

    extension.startAccumulatedPoseSession(1000);
    extension.updateAccumulatedPose([{className: 'stand', probability: 1}], 2000);
    extension.stopCamera();
    expect(emit).toHaveBeenLastCalledWith('TM_ACCUMULATED_POSE_CHANGED', {
      version: 2,
      poseName: '',
      previousPoseName: 'stand',
      score: 0,
      reason: 'stop',
      timestamp: 100
    });
    expect(emit).toHaveBeenCalledTimes(4);
  });

  it('publishes its event capability on the TurboWarp runtime when registered', async () => {
    const runtime = {emit: vi.fn()};
    const register = vi.fn();
    (Scratch as any).vm = {runtime};
    (Scratch as any).extensions.register = register;

    await import('../src/index.js');

    const registeredExtension = register.mock.calls[0]?.[0];
    expect(runtime).toHaveProperty('ext_kubohiroyatm', registeredExtension);
    expect(typeof registeredExtension.supportsAccumulatedPoseEvents).toBe('function');
  });

  it('accumulates pose scores and decays previous values by elapsed time', () => {
    const extension = new TMExtension({temporalPoseScoring: true});
    extension.setAccumulatedPoseParameters({ACCUMULATION: 2, DECAY: 0.5});
    extension.startAccumulatedPoseSession(0);

    extension.updateAccumulatedPose([
      {className: 'jump', probability: 0.8},
      {className: 'stand', probability: 0.2}
    ], 1000);
    expect(extension.accumulatedPoseReporter()).toBe('jump');
    expect(extension.accumulatedScoreReporter()).toBe(1.6);

    extension.updateAccumulatedPose([
      {className: 'jump', probability: 0.1},
      {className: 'stand', probability: 0.9}
    ], 2000);
    expect(extension.accumulatedPoseScoreReporter({NAME: 'jump'})).toBe(1);
    expect(extension.accumulatedPoseScoreReporter({NAME: 'stand'})).toBe(2);
    expect(extension.accumulatedPoseReporter()).toBe('stand');
    expect(extension.accumulatedScoreReporter()).toBe(2);
  });

  it('reports an accumulated pose only while its score meets the threshold', () => {
    const extension = new TMExtension({temporalPoseScoring: true});
    extension.setAccumulatedPoseParameters({ACCUMULATION: 1, DECAY: 0.5});
    extension.setAccumulatedPoseThreshold({THRESHOLD: 0.75});
    extension.startAccumulatedPoseSession(0);

    extension.updateAccumulatedPose([{className: 'jump', probability: 1}], 1000);
    expect(extension.accumulatedPoseReporter()).toBe('jump');
    expect(extension.accumulatedScoreReporter()).toBe(1);

    extension.updateAccumulatedPose([{className: 'jump', probability: 0}], 2000);
    expect(extension.accumulatedPoseReporter()).toBe('');
    expect(extension.accumulatedScoreReporter()).toBe(0.5);

    extension.setAccumulatedPoseThreshold({THRESHOLD: 0.5});
    expect(extension.accumulatedPoseReporter()).toBe('jump');
    extension.setAccumulatedPoseThreshold({THRESHOLD: 0.51});
    expect(extension.accumulatedPoseReporter()).toBe('');

    extension.setAccumulatedPoseThreshold({THRESHOLD: -1});
    expect(extension.accumulatedPoseThreshold).toBe(0);
    expect(extension.accumulatedPoseReporter()).toBe('jump');
  });

  it('reports the unrounded accumulated score used by threshold selection', () => {
    const extension = new TMExtension({temporalPoseScoring: true});
    extension.setAccumulatedPoseParameters({ACCUMULATION: 1, DECAY: 1});
    extension.setAccumulatedPoseThreshold({THRESHOLD: 0.5});
    extension.startAccumulatedPoseSession(0);

    extension.updateAccumulatedPose([{className: 'jump', probability: 0.499}], 1000);
    expect(extension.accumulatedScoreReporter()).toBe(0.499);
    expect(extension.accumulatedPoseScoreReporter({NAME: 'jump'})).toBe(0.499);
    expect(extension.accumulatedPoseReporter()).toBe('');
  });

  it('normalizes accumulation by elapsed time across prediction rates', () => {
    const lowFps = new TMExtension({temporalPoseScoring: true});
    const highFps = new TMExtension({temporalPoseScoring: true});
    for (const extension of [lowFps, highFps]) {
      extension.setAccumulatedPoseParameters({ACCUMULATION: 2, DECAY: 1});
      extension.startAccumulatedPoseSession(0);
    }

    for (let now = 500; now <= 1000; now += 500) {
      lowFps.updateAccumulatedPose([{className: 'jump', probability: 0.5}], now);
    }
    for (let now = 100; now <= 1000; now += 100) {
      highFps.updateAccumulatedPose([{className: 'jump', probability: 0.5}], now);
    }

    expect(lowFps.accumulatedPoseScoreReporter({NAME: 'jump'})).toBe(1);
    expect(highFps.accumulatedPoseScoreReporter({NAME: 'jump'})).toBeCloseTo(1, 12);
  });

  it('pauses accumulation and decay while the document is hidden', () => {
    const extension = new TMExtension({temporalPoseScoring: true});
    extension.setAccumulatedPoseParameters({ACCUMULATION: 1, DECAY: 0.5});
    extension.startAccumulatedPoseSession(0);
    extension.recognizing = true;

    extension.updateAccumulatedPose([{className: 'jump', probability: 1}], 1000);
    expect(extension.accumulatedPoseScoreReporter({NAME: 'jump'})).toBe(1);

    (document as any).visibilityState = 'hidden';
    extension.handleDocumentVisibilityChange();
    extension.updateAccumulatedPose([{className: 'jump', probability: 1}], 61_000);
    expect(extension.accumulatedPoseScoreReporter({NAME: 'jump'})).toBe(1);

    vi.mocked(performance.now).mockReturnValue(61_000);
    (document as any).visibilityState = 'visible';
    extension.handleDocumentVisibilityChange();
    extension.updateAccumulatedPose([{className: 'jump', probability: 0}], 62_000);
    expect(extension.accumulatedPoseScoreReporter({NAME: 'jump'})).toBe(0.5);
  });

  it('supports accumulated scoring when document is unavailable', () => {
    vi.stubGlobal('document', undefined);
    const extension = new TMExtension({temporalPoseScoring: true});
    extension.setAccumulatedPoseParameters({ACCUMULATION: 1, DECAY: 1});
    extension.startAccumulatedPoseSession(0);

    expect(() => extension.handleDocumentVisibilityChange()).not.toThrow();
    extension.updateAccumulatedPose([{className: 'jump', probability: 1}], 1000);
    expect(extension.accumulatedPoseScoreReporter({NAME: 'jump'})).toBe(1);
  });

  it('applies decay changes made during recognition to the next session', async () => {
    const extension = new TMExtension({temporalPoseScoring: true});
    extension.cameraRunning = true;
    extension.model = {};
    extension.modelURL = 'https://example.com/model/';
    extension.setAccumulatedPoseParameters({ACCUMULATION: 1, DECAY: 0.5});

    await extension.startRecognition();
    expect(extension.activeDecayCoefficient).toBe(0.5);
    extension.setAccumulatedPoseParameters({ACCUMULATION: 1, DECAY: 0.1});
    expect(extension.decayCoefficient).toBe(0.1);
    expect(extension.activeDecayCoefficient).toBe(0.5);

    extension.stopRecognition();
    await extension.startRecognition();
    expect(extension.activeDecayCoefficient).toBe(0.1);
  });

  it('normalizes accumulated pose coefficients and resets temporal state', () => {
    const extension = new TMExtension({temporalPoseScoring: true});
    extension.setAccumulatedPoseParameters({ACCUMULATION: -2, DECAY: 4});
    expect(extension.accumulationCoefficient).toBe(0);
    expect(extension.decayCoefficient).toBe(1);

    extension.updateAccumulatedPose([{className: 'jump', probability: 1}], 1000);
    extension.setAccumulatedPoseParameters({ACCUMULATION: 1, DECAY: 0.9});
    extension.startAccumulatedPoseSession(1000);
    extension.updateAccumulatedPose([{className: 'jump', probability: 1}], 2000);
    extension.stopRecognition();
    expect(extension.accumulatedPoseReporter()).toBe('');
    expect(extension.accumulatedScoreReporter()).toBe(0);
    expect(extension.accumulatedPoseScoreReporter({NAME: 'jump'})).toBe(0);
    expect(extension.lastAccumulationTime).toBeNull();
  });

  it('normalizes a model URL with a trailing slash', () => {
    const extension = new TMExtension();
    extension.setModelURL({URL: 'https://example.com/model'});
    expect(extension.modelURL).toBe('https://example.com/model/');
  });

  it('switches between pose, image, and audio recognition modes before input startup', () => {
    const extension = new TMExtension();

    extension.setRecognitionMode({MODE: 'card'});
    expect(extension.recognitionModeReporter()).toBe('image');
    extension.setRecognitionMode({MODE: 'マイク'});
    expect(extension.recognitionModeReporter()).toBe('audio');
    extension.model = {};
    extension.modelURL = 'https://example.com/model/';
    extension.currentPoseName = 'card';
    extension.score = 0.9;
    extension.predictions = {card: 0.9};

    extension.setRecognitionMode({MODE: 'ポーズ'});
    expect(extension.recognitionModeReporter()).toBe('pose');
    expect(extension.model).toBeNull();
    expect(extension.modelURL).toBe('');
    expect(extension.currentPoseReporter()).toBe('');
    expect(extension.scoreReporter()).toBe(0);
    expect(extension.poseScoreReporter({NAME: 'card'})).toBe(0);
  });

  it('requires recognition to stop before changing mode', () => {
    const extension = new TMExtension();
    extension.recognizing = true;

    expect(() => extension.setRecognitionMode({MODE: 'image'})).toThrow(
      'Stop recognition before changing recognition mode'
    );
  });

  it('starts audio recognition without starting the camera', async () => {
    let callback: ((result: {scores: Float32Array}) => Promise<void>) | null = null;
    const listen = vi.fn(async (nextCallback) => {
      callback = nextCallback;
    });
    const model = {
      listen,
      stopListening: vi.fn(async () => {}),
      isListening: vi.fn(() => false),
      wordLabels: vi.fn(() => ['noise', 'clap'])
    };
    const audioRuntime = {
      load: vi.fn(async () => model)
    };
    const extension = new TMExtension({}, {audioRuntime});
    const startCamera = vi.spyOn(extension, 'startCamera');

    extension.setRecognitionMode({MODE: 'audio'});
    extension.setModelURL({URL: 'https://example.com/audio-model/'});
    await extension.startRecognition();

    expect(startCamera).not.toHaveBeenCalled();
    expect(audioRuntime.load).toHaveBeenCalledWith(
      'https://example.com/audio-model/model.json',
      'https://example.com/audio-model/metadata.json'
    );
    expect(listen).toHaveBeenCalledWith(expect.any(Function), expect.objectContaining({
      probabilityThreshold: 0
    }));

    await callback?.({scores: new Float32Array([0.2, 0.8])});
    expect(extension.currentPoseReporter()).toBe('clap');
    expect(extension.scoreReporter()).toBe(0.8);
    expect(extension.poseScoreReporter({NAME: 'noise'})).toBe(0.2);

    extension.stopRecognition();
    expect(model.stopListening).toHaveBeenCalled();
  });

  it('rejects camera startup in audio mode', async () => {
    const extension = new TMExtension();
    extension.setRecognitionMode({MODE: 'audio'});

    await expect(extension.startCamera()).rejects.toThrow('Audio mode uses the microphone');
  });

  it('finds the Desktop Editor stage wrapper directly', () => {
    const stage = createElement();
    querySelector.mockReturnValueOnce(stage);
    expect(new TMExtension().findStageElement()).toBe(stage);
  });

  it('uses the renderer canvas mount instead of the outer Editor wrapper', () => {
    const outerStage = createElement();
    const innerStage = createElement();
    const stageCanvas = createElement('CANVAS', visibleRect);
    const monitorWrapper = createElement();
    innerStage.appendChild(stageCanvas);
    outerStage.appendChild(innerStage);
    outerStage.appendChild(monitorWrapper);
    querySelector.mockReturnValue(outerStage);
    querySelectorAll.mockReturnValue([stageCanvas]);

    expect(new TMExtension().findStageElement()).toBe(innerStage);
  });

  it('finds a Packager stage canvas and prefers a 4:3 candidate', () => {
    const wide = createElement('CANVAS', {left: 0, top: 0, right: 800, bottom: 300, width: 800, height: 300});
    const stageCanvas = createElement('CANVAS', visibleRect);
    const stage = createElement();
    stage.appendChild(stageCanvas);
    querySelectorAll.mockReturnValue([wide, stageCanvas]);

    const extension = new TMExtension();
    expect(extension.findLikelyStageCanvas()).toBe(stageCanvas);
    expect(extension.findStageElement()).toBe(stage);
  });

  it('throws an explicit error when no stage can be found', () => {
    expect(() => new TMExtension().findStageElement()).toThrow(
      'TurboWarp stage element was not found'
    );
  });

  it('inserts the preview after the Stage canvas and behind Scratch overlays', () => {
    const stage = createElement();
    const stageCanvas = createElement('CANVAS');
    const renderOverlay = createElement();
    const previewCanvas = createElement('CANVAS');
    stage.appendChild(stageCanvas);
    stage.appendChild(renderOverlay);
    stageCanvas.nextSibling = renderOverlay;
    stage.insertBefore = vi.fn((child: any, before: any) => {
      expect(before).toBe(renderOverlay);
      child.parentElement = stage;
      child.parentNode = stage;
      return child;
    });
    querySelector.mockReturnValue(stage);
    querySelectorAll.mockReturnValue([stageCanvas]);

    const extension = new TMExtension();
    extension.webcam = {canvas: previewCanvas} as never;
    extension.attachPreviewToStage();

    expect(stage.insertBefore).toHaveBeenCalledWith(previewCanvas, renderOverlay);
    expect(previewCanvas.style.zIndex).toBe('auto');
  });

  it('keeps the Editor monitor wrapper outside and after the preview mount', () => {
    const outerStage = createElement();
    const innerStage = createElement();
    const stageCanvas = createElement('CANVAS');
    const monitorWrapper = createElement();
    const previewCanvas = createElement('CANVAS');
    innerStage.appendChild(stageCanvas);
    outerStage.appendChild(innerStage);
    outerStage.appendChild(monitorWrapper);
    stageCanvas.nextSibling = null;
    innerStage.insertBefore = vi.fn((child: any, before: any) => {
      expect(before).toBeNull();
      child.parentElement = innerStage;
      child.parentNode = innerStage;
      return child;
    });
    querySelector.mockReturnValue(outerStage);
    querySelectorAll.mockReturnValue([stageCanvas]);

    const extension = new TMExtension();
    extension.webcam = {canvas: previewCanvas} as never;
    extension.attachPreviewToStage();

    expect(innerStage.insertBefore).toHaveBeenCalledWith(previewCanvas, null);
    expect(previewCanvas.parentElement).toBe(innerStage);
    expect(monitorWrapper.parentElement).toBe(outerStage);
  });

  it('renders a configurable SVG pose overlay with confidence-scaled joints and bones', () => {
    const stage = createElement();
    const canvas = createElement('CANVAS');
    const extension = new TMExtension({poseOverlay: true});
    extension.webcam = {canvas, webcam: {srcObject: null}};
    vi.spyOn(extension, 'findStageElement').mockReturnValue(stage);
    extension.attachPreviewToStage();

    const svg = extension.poseOverlaySvg;
    expect(stage.children).toEqual([canvas, svg]);
    // The overlay spans what the preview shows. With no video to show, that is the readback
    // canvas, so the viewBox is its dimensions.
    expect(svg.getAttribute('viewBox')).toBe('0 0 480 360');
    expect(svg.children[0].getAttribute('data-layer')).toBe('bones');
    expect(svg.children[1].getAttribute('data-layer')).toBe('joints');
    expect(extension.poseOverlayJointElements.size).toBe(17);
    expect(extension.poseOverlayBoneElements).toHaveLength(12);

    extension.setPoseJointStyle({
      PART: 'leftShoulder', COLOR: '#ff0066', OPACITY: 0.6, RADIUS: 10
    });
    extension.setPoseBoneStyle({COLOR: 'lime', OPACITY: 0.8, WIDTH: 6});
    extension.setPoseOverlayMinimumConfidence({CONFIDENCE: 0.2});
    for (const property of ['joint-opacity', 'joint-radius', 'bone-opacity', 'bone-width']) {
      extension.setPoseConfidenceScaling({PROPERTY: property, STATE: 'on'});
    }
    extension.renderPoseOverlay([
      {part: 'leftShoulder', score: 0.5, position: {x: 100, y: 60}},
      {part: 'leftHip', score: 0.8, position: {x: 105, y: 130}},
      {part: 'nose', score: 0.1, position: {x: 160, y: 30}}
    ]);

    const shoulder = extension.poseOverlayJointElements.get('leftShoulder');
    expect(shoulder.style.display).toBe('block');
    expect(shoulder.getAttribute('cx')).toBe('100');
    expect(shoulder.getAttribute('cy')).toBe('60');
    expect(shoulder.getAttribute('fill')).toBe('#ff0066');
    expect(Number(shoulder.getAttribute('fill-opacity'))).toBeCloseTo(0.3);
    expect(Number(shoulder.getAttribute('r'))).toBeCloseTo(5);
    expect(extension.poseOverlayJointElements.get('nose').style.display).toBe('none');

    const hipShoulder = extension.poseOverlayBoneElements[0].line;
    expect(hipShoulder.style.display).toBe('block');
    expect(hipShoulder.getAttribute('stroke')).toBe('lime');
    expect(Number(hipShoulder.getAttribute('stroke-opacity'))).toBeCloseTo(0.4);
    expect(Number(hipShoulder.getAttribute('stroke-width'))).toBeCloseTo(3);

    for (const position of [
      'top-left', 'top-right', 'bottom-left', 'bottom-right', 'center', 'full-stage'
    ]) {
      extension.setPreviewPosition({POSITION: position});
      for (const property of [
        'left', 'right', 'top', 'bottom', 'width', 'height', 'transform', 'borderRadius', 'objectFit'
      ]) {
        expect(svg.style[property]).toBe(canvas.style[property]);
      }
      expect(svg.getAttribute('preserveAspectRatio')).toBe(
        position === 'full-stage' ? 'xMidYMid slice' : 'xMidYMid meet'
      );
    }

    extension.setPreviewMirroring({MIRRORING: 'unmirrored'});
    extension.setPreviewPosition({POSITION: 'full-stage'});
    expect(svg.style.transform).toBe('scaleX(-1)');
    expect(svg.style).toMatchObject({left: '0', top: '0', width: '100%', height: '100%'});
    expect(svg.getAttribute('preserveAspectRatio')).toBe('xMidYMid slice');

    extension.hidePoseOverlay();
    expect(svg.style.display).toBe('none');
    expect(canvas.style.display).toBe('block');
    extension.showPoseOverlay();
    expect(svg.style.display).toBe('block');
    extension.hidePreview();
    expect(svg.style.display).toBe('none');
    extension.showPreview();
    expect(svg.style.display).toBe('block');

    extension.stopRecognition();
    expect(shoulder.style.display).toBe('none');
    expect(hipShoulder.style.display).toBe('none');
    extension.cleanupCameraResources();
    expect(stage.children).toEqual([]);
    expect(extension.poseOverlaySvg).toBeNull();
  });

  it('routes estimated PoseNet keypoints into the SVG overlay during recognition', async () => {
    const stage = createElement();
    const canvas = createElement('CANVAS');
    const extension = new TMExtension({poseOverlay: true});
    extension.webcam = {canvas, update: vi.fn()};
    extension.cameraRunning = true;
    extension.recognizing = true;
    extension.loopGeneration = 1;
    extension.model = {
      estimatePose: vi.fn(async () => ({
        pose: {
          keypoints: [
            {part: 'leftWrist', score: 0.9, position: {x: 42, y: 84}}
          ]
        },
        posenetOutput: new Float32Array([1])
      })),
      predict: vi.fn(async () => [{className: 'wave', probability: 0.95}])
    };
    vi.spyOn(extension, 'findStageElement').mockReturnValue(stage);
    extension.attachPreviewToStage();

    await extension.loop(1);

    const wrist = extension.poseOverlayJointElements.get('leftWrist');
    expect(wrist.style.display).toBe('block');
    expect(wrist.getAttribute('cx')).toBe('42');
    expect(wrist.getAttribute('cy')).toBe('84');
    expect(extension.currentPoseReporter()).toBe('wave');
    expect(extension.score).toBe(0.95);
  });

  it('throws for a zero-size visible preview when stage layout is available', () => {
    const stage = createElement();
    const canvas = createElement('CANVAS', {left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0});
    stage.appendChild(canvas);
    const extension = new TMExtension();
    extension.previewVisible = true;
    expect(() => extension.validatePreviewAttachment(stage, canvas)).toThrow('zero size');
  });

  it('allows temporarily zero-size layout in a hidden document', () => {
    (document as any).visibilityState = 'hidden';
    const zero = {left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0};
    const stage = createElement('DIV', zero);
    const canvas = createElement('CANVAS', zero);
    stage.appendChild(canvas);
    expect(() => new TMExtension().validatePreviewAttachment(stage, canvas)).not.toThrow();
  });

  it('stops MediaStream tracks and rolls back when preview attachment fails', async () => {
    const stop = vi.fn();
    const canvas = createElement('CANVAS');
    getUserMedia.mockResolvedValue({getTracks: () => [{stop}], getVideoTracks: () => []});
    const webcam = {
      canvas,
      webcam: null,
      setup: vi.fn(async () => undefined),
      play: vi.fn(async () => undefined),
      update: vi.fn()
    };
    function Webcam() {
      return webcam;
    }
    vi.stubGlobal('tf', {});
    vi.stubGlobal('tmPose', {Webcam});
    vi.stubGlobal('tmImage', {Webcam});
    vi.stubGlobal('tmAudio', {});

    const extension = new TMExtension();
    vi.spyOn(extension, 'attachPreviewToStage').mockImplementation(() => {
      throw new Error('stage unavailable');
    });

    await expect(extension.startCamera()).rejects.toThrow('stage unavailable');
    expect(stop).toHaveBeenCalledOnce();
    expect(extension.webcam).toBeNull();
    expect(extension.cameraRunning).toBe(false);
    expect(extension.loopStarted).toBe(false);
    expect(extension.lastError).toContain('stage unavailable');
  });

  it('refreshes video inputs and exposes them through the dynamic camera menu', async () => {
    enumerateDevices.mockResolvedValue([
      {kind: 'audioinput', deviceId: 'microphone', label: 'Microphone'},
      {kind: 'videoinput', deviceId: 'front-id', label: 'Front Camera'},
      {kind: 'videoinput', deviceId: 'back-id', label: ''}
    ]);
    const extension = new TMExtension();

    await extension.refreshCameraList();

    expect(extension.cameraCountReporter()).toBe(2);
    expect(extension.getCameraMenuItems()).toEqual([
      {text: 'default camera', value: 'default'},
      {text: 'front camera', value: 'front'},
      {text: 'back camera', value: 'back'},
      {text: 'Front Camera', value: 'front-id'},
      {text: 'camera 2', value: 'back-id'}
    ]);
  });

  it('applies front camera constraints configured before startup', async () => {
    const stage = createElement();
    const canvas = createElement('CANVAS');
    const setup = vi.fn(async () => undefined);
    const videoTrack = {
      kind: 'video',
      label: 'Built-in Front Camera',
      getSettings: () => ({deviceId: 'front-id'}),
      stop: vi.fn()
    };
    getUserMedia.mockResolvedValue({
      getVideoTracks: () => [videoTrack],
      getTracks: () => [videoTrack]
    });
    const webcam = {
      canvas,
      webcam: null,
      setup,
      play: vi.fn(async () => undefined),
      update: vi.fn()
    };
    function Webcam() {
      return webcam;
    }
    enumerateDevices.mockResolvedValue([
      {kind: 'videoinput', deviceId: 'front-id', label: 'Built-in Front Camera'}
    ]);
    const extension = new TMExtension({}, {runtime: {Webcam} as never});
    vi.spyOn(extension, 'findStageElement').mockReturnValue(stage);

    await extension.setCameraSelection({CAMERA: 'front'});
    await extension.startCamera();

    // The selection has to reach getUserMedia here: letting setup() make the call is what
    // overwrites the width with 640.
    expect(getUserMedia).toHaveBeenCalledWith({video: {facingMode: {ideal: 'user'}}});
    expect(setup).toHaveBeenCalledWith();
    expect(canvas.getContext).toHaveBeenCalledOnce();
    expect(canvas.getContext).toHaveBeenCalledWith('2d');
    expect(extension.cameraDeviceIdReporter()).toBe('front-id');
    expect(extension.cameraDeviceNameReporter()).toBe('Built-in Front Camera');
  });

  it('leases the shared camera from Camera Source instead of opening one', async () => {
    const stage = createElement();
    const canvas = createElement('CANVAS');
    const videoTrack = {
      kind: 'video',
      label: 'Shared Camera',
      getSettings: () => ({deviceId: 'shared-id'}),
      stop: vi.fn()
    };
    const sharedVideo = {srcObject: {getVideoTracks: () => [videoTrack], getTracks: () => [videoTrack]}};
    const play = vi.fn(async () => undefined);
    // Upstream builds the readback canvas inside the branch that opens the camera, so a webcam
    // that already has an element comes back from setup() with no canvas at all. 3.4.0's fake
    // handed one over up front, which is why it did not notice that leasing left none.
    const webcam: Record<string, unknown> = {
      canvas: null,
      webcam: null,
      width: 320,
      height: 240,
      play,
      update: vi.fn()
    };
    const setup = vi.fn(async () => {
      if (!webcam.webcam) {
        webcam.webcam = {srcObject: null};
        webcam.canvas = canvas;
      }
    });
    webcam.setup = setup;
    function Webcam() {
      return webcam;
    }
    const release = vi.fn(async () => undefined);
    const acquireCamera = vi.fn(async () => ({
      getFrameSource: () => ({kind: 'video', element: sharedVideo, width: 640, height: 480}),
      release
    }));
    const cameraSourceRuntime = {[cameraSourceRuntimeKey]: {acquireCamera}};
    // Upstream's own narrowing has to accept this fake, so a renamed key or member fails here
    // instead of reading as "Camera Source is not loaded".
    expect(readCameraSourceRuntime(cameraSourceRuntime)).toBeDefined();
    (Scratch as any).vm = {runtime: cameraSourceRuntime};
    enumerateDevices.mockResolvedValue([
      {kind: 'videoinput', deviceId: 'shared-id', label: 'Shared Camera'}
    ]);
    const extension = new TMExtension({}, {runtime: {Webcam} as never});
    vi.spyOn(extension, 'findStageElement').mockReturnValue(stage);

    await extension.startCamera();

    expect(acquireCamera).toHaveBeenCalledWith({owner: expect.any(String), cameraId: 'pose'});
    // The leased element is injected before setup, which is what makes setup build only the canvas
    // and never reach getUserMedia. Camera Source already played it.
    expect(webcam.webcam).toBe(sharedVideo);
    expect(setup).toHaveBeenCalledWith();
    expect(play).not.toHaveBeenCalled();
    // setup() built nothing, so the extension owes the camera its readback canvas -- without one
    // the first context request throws and recognition never starts.
    expect(webcam.canvas).not.toBe(canvas);
    const leasedCanvas = webcam.canvas as {width: number; height: number; getContext: ReturnType<typeof vi.fn>};
    expect(leasedCanvas.width).toBe(320);
    expect(leasedCanvas.height).toBe(240);
    expect(leasedCanvas.getContext).toHaveBeenCalledWith('2d');
    expect(extension.cameraDeviceIdReporter()).toBe('shared-id');

    extension.stopCamera();

    // Camera Source stops the stream when the last lease goes. Stopping it here would take the
    // frames from every other consumer sharing the camera.
    expect(release).toHaveBeenCalledTimes(1);
    expect(videoTrack.stop).not.toHaveBeenCalled();
    expect(sharedVideo.srcObject).not.toBeNull();
  });

  it('opens the camera itself, so its own resolution survives', async () => {
    const stage = createElement();
    const canvas = createElement('CANVAS');
    const stream = fakeStream('native-id', 'Native Camera');
    getUserMedia.mockResolvedValue(stream);
    const setup = vi.fn(async () => undefined);
    const play = vi.fn(async () => undefined);
    const webcam: Record<string, unknown> = {
      canvas, webcam: null, width: 320, height: 240, setup, play, update: vi.fn()
    };
    function Webcam() { return webcam; }
    const extension = new TMExtension({}, {runtime: {Webcam} as never});
    vi.spyOn(extension, 'findStageElement').mockReturnValue(stage);

    await extension.startCamera();

    // `Webcam.getWebcam` overwrites `options.width` with 640 before every getUserMedia call it
    // makes, and a 1080p camera then negotiates 640x360 with resizeMode "crop-and-scale". The
    // constraint cannot be passed around, only avoided -- by having the element already.
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    const request = getUserMedia.mock.calls[0][0];
    expect(request.video).not.toHaveProperty('width');
    expect(request.video).not.toHaveProperty('height');
    // No element left for setup() to open, so getWebcam never runs.
    expect(setup).toHaveBeenCalledWith();
    expect(webcam.webcam).toBeTruthy();
    expect((webcam.webcam as {srcObject: unknown}).srcObject).toBe(stream);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('asks its own getUserMedia for the selected device', async () => {
    const stage = createElement();
    const canvas = createElement('CANVAS');
    getUserMedia.mockResolvedValue(fakeStream('external-id', 'External Camera'));
    const webcam: Record<string, unknown> = {
      canvas, webcam: null, width: 320, height: 240,
      setup: vi.fn(async () => undefined), play: vi.fn(async () => undefined), update: vi.fn()
    };
    function Webcam() { return webcam; }
    const extension = new TMExtension({}, {runtime: {Webcam} as never});
    vi.spyOn(extension, 'findStageElement').mockReturnValue(stage);
    extension.setCameraDeviceId('external-id');

    await extension.startCamera();

    expect(getUserMedia).toHaveBeenCalledWith({video: {deviceId: {exact: 'external-id'}}});
  });

  it('leaves the camera to setup() where this browser has no getUserMedia', async () => {
    const stage = createElement();
    const canvas = createElement('CANVAS');
    vi.stubGlobal('navigator', {mediaDevices: {enumerateDevices}});
    const setup = vi.fn(async function (this: Record<string, unknown>) {
      webcam.webcam = {srcObject: null};
    });
    const webcam: Record<string, unknown> = {
      canvas, webcam: null, width: 320, height: 240, setup, play: vi.fn(async () => undefined), update: vi.fn()
    };
    function Webcam() { return webcam; }
    const extension = new TMExtension({}, {runtime: {Webcam} as never});
    vi.spyOn(extension, 'findStageElement').mockReturnValue(stage);
    extension.setCameraDeviceId('external-id');

    await extension.startCamera();

    // Nothing to open the camera with here, so the library keeps its own path and its own error.
    expect(setup).toHaveBeenCalledWith({deviceId: {exact: 'external-id'}});
  });

  it('asks the lease for the selected device', async () => {
    const stage = createElement();
    const sharedVideo = {srcObject: {getVideoTracks: () => [], getTracks: () => []}};
    const webcam = {
      canvas: null,
      webcam: null,
      width: 320,
      height: 240,
      setup: vi.fn(async () => undefined),
      play: vi.fn(async () => undefined),
      update: vi.fn()
    };
    function Webcam() {
      return webcam;
    }
    const acquireCamera = vi.fn(async () => ({
      getFrameSource: () => ({kind: 'video', element: sharedVideo, width: 640, height: 480}),
      release: vi.fn(async () => undefined)
    }));
    const cameraSourceRuntime = {[cameraSourceRuntimeKey]: {acquireCamera}};
    // Upstream's own narrowing has to accept this fake, so a renamed key or member fails here
    // instead of reading as "Camera Source is not loaded".
    expect(readCameraSourceRuntime(cameraSourceRuntime)).toBeDefined();
    (Scratch as any).vm = {runtime: cameraSourceRuntime};
    enumerateDevices.mockResolvedValue([
      {kind: 'videoinput', deviceId: 'external-id', label: 'External Camera'}
    ]);
    const extension = new TMExtension({}, {runtime: {Webcam} as never});
    vi.spyOn(extension, 'findStageElement').mockReturnValue(stage);

    await extension.setCameraDeviceId('external-id');
    await extension.startCamera();

    expect(acquireCamera).toHaveBeenCalledWith({
      owner: expect.any(String),
      cameraId: 'pose',
      deviceId: 'external-id'
    });
  });

  it('opens its own camera when Camera Source is not loaded', async () => {
    const stage = createElement();
    const videoTrack = {kind: 'video', label: 'Own Camera', getSettings: () => ({deviceId: 'own-id'}), stop: vi.fn()};
    getUserMedia.mockResolvedValue({
      getVideoTracks: () => [videoTrack],
      getTracks: () => [videoTrack]
    });
    const play = vi.fn(async () => undefined);
    const webcam = {
      canvas: createElement('CANVAS'),
      webcam: null,
      setup: vi.fn(async () => undefined),
      play,
      update: vi.fn()
    };
    function Webcam() {
      return webcam;
    }
    // No ext_kubohiroyacamerasource on the runtime. The extension is distributed for standalone
    // URL loading, so this is an ordinary configuration and not a failure.
    (Scratch as any).vm = {runtime: {}};
    enumerateDevices.mockResolvedValue([
      {kind: 'videoinput', deviceId: 'own-id', label: 'Own Camera'}
    ]);
    const extension = new TMExtension({}, {runtime: {Webcam} as never});
    vi.spyOn(extension, 'findStageElement').mockReturnValue(stage);

    await extension.startCamera();
    expect(play).toHaveBeenCalledTimes(1);

    extension.stopCamera();
    expect(videoTrack.stop).toHaveBeenCalledTimes(1);
  });

  it('switches a running camera by device ID without stopping recognition state', async () => {
    const stage = createElement();
    const firstStop = vi.fn();
    const secondStop = vi.fn();
    const streamFor = (deviceId: string, label: string, stop: ReturnType<typeof vi.fn>) => {
      const track = {kind: 'video', label, getSettings: () => ({deviceId}), stop};
      return {getVideoTracks: () => [track], getTracks: () => [track]};
    };
    const streams = [
      streamFor('front-id', 'Front Camera', firstStop),
      streamFor('external-id', 'External Camera', secondStop)
    ];
    getUserMedia.mockImplementation(async () => streams.shift());
    const createWebcam = () => ({
      canvas: createElement('CANVAS'),
      webcam: null,
      setup: vi.fn(async () => undefined),
      play: vi.fn(async () => undefined),
      update: vi.fn()
    });
    const first = createWebcam();
    const second = createWebcam();
    const webcams = [first, second];
    function Webcam() {
      return webcams.shift();
    }
    enumerateDevices.mockResolvedValue([
      {kind: 'videoinput', deviceId: 'front-id', label: 'Front Camera'},
      {kind: 'videoinput', deviceId: 'external-id', label: 'External Camera'}
    ]);
    const extension = new TMExtension({}, {runtime: {Webcam} as never});
    vi.spyOn(extension, 'findStageElement').mockReturnValue(stage);
    await extension.startCamera();
    const model = {
      estimatePose: vi.fn(async () => ({posenetOutput: new Float32Array()})),
      predict: vi.fn(async () => [])
    };
    extension.model = model;
    extension.recognizing = true;
    extension.hidePreview();
    extension.setPreviewOpacity({OPACITY: 0.4});
    extension.setPreviewPosition({POSITION: 'center'});
    extension.setPreviewMirroring({MIRRORING: 'unmirrored'});

    await extension.setCameraSelection({CAMERA: 'external-id'});

    expect(firstStop).toHaveBeenCalledOnce();
    expect(getUserMedia).toHaveBeenLastCalledWith({video: {deviceId: {exact: 'external-id'}}});
    expect(extension.recognizing).toBe(true);
    expect(extension.model).toBe(model);
    expect(extension.cameraRunning).toBe(true);
    expect(extension.cameraDeviceIdReporter()).toBe('external-id');
    expect(extension.cameraDeviceNameReporter()).toBe('External Camera');
    expect(second.canvas.style.display).toBe('none');
    expect(second.canvas.style.opacity).toBe('0.4');
    expect(second.canvas.style.transform).toBe('translate(-50%, -50%) scaleX(-1)');
    expect(secondStop).not.toHaveBeenCalled();
  });

  it('rolls back to the previous camera when a running switch fails', async () => {
    const stage = createElement();
    const firstStop = vi.fn();
    const firstTrack = {kind: 'video', label: 'Default Camera', getSettings: () => ({deviceId: 'default-id'}), stop: firstStop};
    const rollbackTrack = {kind: 'video', label: 'Default Camera', getSettings: () => ({deviceId: 'default-id'}), stop: vi.fn()};
    const asStream = (track: unknown) => ({getVideoTracks: () => [track], getTracks: () => [track]});
    let opened = 0;
    getUserMedia.mockImplementation(async () => {
      opened += 1;
      if (opened === 1) return asStream(firstTrack);
      if (opened === 2) throw new Error('camera unavailable');
      return asStream(rollbackTrack);
    });
    const createWebcam = () => ({
      canvas: createElement('CANVAS'), webcam: null,
      setup: vi.fn(async () => undefined), play: vi.fn(async () => undefined), update: vi.fn()
    });
    const first = createWebcam();
    const failed = createWebcam();
    const rollback = createWebcam();
    const webcams = [first, failed, rollback];
    function Webcam() {
      return webcams.shift();
    }
    const extension = new TMExtension({}, {runtime: {Webcam} as never});
    vi.spyOn(extension, 'findStageElement').mockReturnValue(stage);
    await extension.startCamera();

    await expect(extension.setCameraSelection({CAMERA: 'missing-id'})).rejects.toThrow('camera unavailable');

    expect(firstStop).toHaveBeenCalledOnce();
    expect(getUserMedia).toHaveBeenNthCalledWith(2, {video: {deviceId: {exact: 'missing-id'}}});
    // The camera could not be opened, so setup() was never reached for that attempt.
    expect(failed.setup).not.toHaveBeenCalled();
    expect(rollback.setup).toHaveBeenCalledWith();
    expect(extension.cameraSelection).toBe('default');
    expect(extension.cameraRunning).toBe(true);
    expect(extension.cameraDeviceIdReporter()).toBe('default-id');
    expect(extension.lastError).toContain('camera unavailable');
  });

  it('supports hide then show preview', () => {
    const stage = createElement();
    const canvas = createElement('CANVAS');
    stage.appendChild(canvas);
    const extension = new TMExtension();
    extension.webcam = {canvas};
    extension.previewCanvas = canvas;
    extension.previewStageElement = stage;
    vi.spyOn(extension, 'findStageElement').mockReturnValue(stage);

    extension.hidePreview();
    expect(canvas.style.display).toBe('none');
    extension.showPreview();
    expect(canvas.style.display).toBe('block');
    expect(extension.isPreviewVisible()).toBe(true);
  });

  it('keeps mirrored preview as the default and switches display mirroring at runtime', () => {
    const canvas = createElement('CANVAS');
    const extension = new TMExtension();
    extension.previewCanvas = canvas;

    extension.updatePreviewStyle();
    expect(canvas.style.transform).toBe('');
    expect(extension.previewMirroringReporter()).toBe('mirrored');

    extension.setPreviewMirroring({MIRRORING: 'unmirrored'});
    expect(extension.previewMirrored).toBe(false);
    expect(canvas.style.transform).toBe('scaleX(-1)');
    expect(extension.previewMirroringReporter()).toBe('unmirrored');

    extension.setPreviewMirroring({MIRRORING: 'mirrored'});
    expect(extension.previewMirrored).toBe(true);
    expect(canvas.style.transform).toBe('');
    expect(extension.previewMirroringReporter()).toBe('mirrored');
  });

  it('composes preview mirroring with centered and full-stage layouts', () => {
    const stage = createElement();
    const canvas = createElement('CANVAS');
    stage.appendChild(canvas);
    const extension = new TMExtension();
    extension.previewCanvas = canvas;
    extension.previewStageElement = stage;
    extension.setPreviewMirroring({MIRRORING: 'unmirrored'});

    extension.setPreviewPosition({POSITION: 'center'});
    expect(canvas.style.transform).toBe('translate(-50%, -50%) scaleX(-1)');

    extension.setPreviewPosition({POSITION: 'full-stage'});
    expect(canvas.style.transform).toBe('scaleX(-1)');
  });

  it('can configure an unmirrored preview before startup without changing recognition input mirroring', async () => {
    const stage = createElement();
    const canvas = createElement('CANVAS');
    const webcam = {
      canvas,
      webcam: {srcObject: null},
      setup: vi.fn(async () => undefined),
      play: vi.fn(async () => undefined),
      update: vi.fn()
    };
    const Webcam = vi.fn(function () {
      return webcam;
    });
    const extension = new TMExtension({}, {runtime: {Webcam} as never});
    vi.spyOn(extension, 'findStageElement').mockReturnValue(stage);

    extension.setPreviewMirroring({MIRRORING: 'unmirrored'});
    await extension.startCamera();

    expect(Webcam).toHaveBeenCalledWith(320, 240, true);
    expect(canvas.style.transform).toBe('scaleX(-1)');
  });

  it('does not append scripts when required globals are already loaded', async () => {
    vi.stubGlobal('tf', {});
    vi.stubGlobal('tmPose', {});
    vi.stubGlobal('tmImage', {});
    vi.stubGlobal('tmAudio', {});
    await new TMExtension().ensureLibrariesLoaded();
    expect((document.head.appendChild as ReturnType<typeof vi.fn>)).not.toHaveBeenCalled();
  });

  it('loads one reviewed browser runtime when TensorFlow and Teachable Machine globals are absent', async () => {
    const pending = new TMExtension().ensureLibrariesLoaded();
    expect(document.head.appendChild).toHaveBeenCalledOnce();
    expect(scripts).toHaveLength(1);
    expect(scripts[0].src).toBe(BROWSER_RUNTIME_URL);
    vi.stubGlobal('tf', {version: '1.3.1'});
    vi.stubGlobal('tmPose', {Webcam: class {}});
    vi.stubGlobal('tmImage', {Webcam: class {}});
    vi.stubGlobal('tmAudio', {});
    const loadHandler = scripts[0].addEventListener.mock.calls.find(
      ([eventName]: [string]) => eventName === 'load'
    )?.[1];
    expect(loadHandler).toBeTypeOf('function');
    loadHandler();
    await expect(pending).resolves.toBeUndefined();
  });

  it('predicts image-mode labels from the camera frame without pose estimation', async () => {
    const extension = new TMExtension();
    const canvas = createElement('CANVAS');
    const video = createElement('VIDEO');
    const model = {
      estimatePose: vi.fn(),
      predict: vi.fn(async (source: unknown, flipped: unknown) => {
        expect(source).toBe(video);
        // The pixels come off the camera unmirrored, and the model was trained on mirrored
        // frames, so image mode asks `predict` to mirror -- the same square the pose path feeds.
        expect(flipped).toBe(true);
        return [
          {className: 'card', probability: 0.8},
          {className: 'empty', probability: 0.2}
        ];
      })
    };
    extension.webcam = {canvas, webcam: video};

    const recognition = await extension.recognizeFrame(model, 'image');

    expect(model.estimatePose).not.toHaveBeenCalled();
    expect(model.predict).toHaveBeenCalledWith(video, true);
    expect(recognition).toEqual({
      keypoints: [],
      prediction: [
        {className: 'card', probability: 0.8},
        {className: 'empty', probability: 0.2}
      ]
    });
  });

  it('leaves the already mirrored readback canvas unmirrored in image mode', async () => {
    const extension = new TMExtension();
    const canvas = createElement('CANVAS');
    const model = {
      estimatePose: vi.fn(),
      predict: vi.fn(async () => [{className: 'card', probability: 1}])
    };
    // `Webcam` built this canvas with flip on, so mirroring it again would hand the model the
    // frame the wrong way round.
    extension.webcam = {canvas, webcam: null};

    const recognition = await extension.recognizeFrame(model, 'image');

    expect(model.predict).toHaveBeenCalledWith(canvas, false);
    expect(recognition).toEqual({keypoints: [], prediction: [{className: 'card', probability: 1}]});
  });

  it('invalidates an old asynchronous loop generation on camera cleanup', () => {
    const extension = new TMExtension();
    extension.loopGeneration = 3;
    extension.webcam = {webcam: {srcObject: null}};
    extension.cameraRunning = true;
    extension.loopStarted = true;
    extension.cleanupCameraResources();
    expect(extension.loopGeneration).toBe(4);
    expect(extension.loopStarted).toBe(false);
    expect(extension.cameraRunning).toBe(false);
  });
});

function computeController(
  overrides: {
    backend?: string;
    requested?: string | null;
    fallback?: boolean;
    mode?: string;
  } = {}
) {
  const selection = {
    mode: overrides.mode ?? 'auto',
    backend: overrides.backend ?? 'webgpu',
    requested: overrides.requested ?? null,
    fallback: overrides.fallback ?? false,
    attempts: []
  };
  let current: typeof selection | null = null;
  const select = vi.fn(async (mode?: unknown) => {
    current = {...selection, ...(mode === undefined ? {} : {mode: String(mode)})};
    return current;
  });
  return {
    select,
    getSelection: () => current,
    getBackend: () => current?.backend ?? 'cpu'
  };
}

describe('TMExtension compute backend', () => {
  it('negotiates a backend before a model is loaded onto it', async () => {
    const order: string[] = [];
    const compute = computeController({backend: 'webgpu'});
    compute.select.mockImplementation(async () => {
      order.push('select');
      return {mode: 'auto', backend: 'webgpu', requested: null, fallback: false, attempts: []};
    });
    const load = vi.fn(async () => {
      order.push('load');
      return {estimatePose: vi.fn(), predict: vi.fn()};
    });
    const extension = new TMExtension({}, {
      runtime: {Webcam: class {}, load} as never,
      compute: compute as never
    });

    extension.setModelURL({URL: 'https://models.test/abc'});
    await extension.loadModel();

    expect(order).toEqual(['select', 'load']);
    expect(compute.select).toHaveBeenCalledWith('auto');
    expect(extension.computeModeReporter()).toBe('auto');
    expect(extension.computeBackendReporter()).toBe('webgpu');
  });

  it('reports a fallback backend through the last error', async () => {
    const compute = computeController({
      mode: 'webgpu',
      backend: 'webgl',
      requested: 'webgpu',
      fallback: true
    });
    const extension = new TMExtension({}, {
      runtime: {Webcam: class {}} as never,
      compute: compute as never,
      computeMode: 'webgpu'
    });

    await extension.ensureComputeBackend();

    expect(extension.computeBackendReporter()).toBe('webgl');
    expect(extension.lastErrorReporter()).toContain('webgpu');
    expect(extension.lastErrorReporter()).toContain('webgl');
  });

  it('refuses a compute mode change while recognition is running', async () => {
    const extension = new TMExtension({}, {
      runtime: {Webcam: class {}} as never,
      compute: computeController() as never
    });
    extension.recognizing = true;

    await expect(extension.setComputeMode({MODE: 'wasm'})).rejects.toThrow(
      /Stop recognition before changing the compute mode/u
    );
    expect(extension.computeModeReporter()).toBe('auto');
  });

  it('releases a URL-loaded model so it can be rebuilt on the new backend', async () => {
    const compute = computeController({backend: 'webgl'});
    const dispose = vi.fn();
    const extension = new TMExtension({}, {
      runtime: {
        Webcam: class {},
        load: vi.fn(async () => ({dispose, estimatePose: vi.fn(), predict: vi.fn()}))
      } as never,
      compute: compute as never
    });
    extension.setModelURL({URL: 'https://models.test/abc'});
    await extension.loadModel();
    expect(extension.isModelLoaded()).toBe(true);

    await extension.setComputeMode({MODE: 'wasm'});

    expect(dispose).toHaveBeenCalledOnce();
    expect(extension.isModelLoaded()).toBe(false);
    expect(extension.computeModeReporter()).toBe('wasm');
    expect(compute.select).toHaveBeenLastCalledWith('wasm');
  });

  it('keeps a prepared model instead of disposing state it does not own', async () => {
    const extension = new TMExtension({}, {
      runtime: {Webcam: class {}} as never,
      compute: computeController() as never
    });
    const prepared = {dispose: vi.fn(), estimatePose: vi.fn(), predict: vi.fn()};
    extension.usePreparedModel(prepared);

    await expect(extension.setComputeMode({MODE: 'cpu'})).rejects.toThrow(
      /Release the prepared model/u
    );
    expect(prepared.dispose).not.toHaveBeenCalled();
    expect(extension.isModelLoaded()).toBe(true);
    expect(extension.computeModeReporter()).toBe('auto');
  });

  it('ignores an unknown mode instead of dropping the loaded model', async () => {
    const extension = new TMExtension({}, {
      runtime: {Webcam: class {}} as never,
      compute: computeController() as never,
      computeMode: 'wasm'
    });

    await extension.setComputeMode({MODE: 'quantum'});

    expect(extension.computeModeReporter()).toBe('wasm');
  });

  it('uses the compute controller the browser runtime published', async () => {
    const compute = computeController({backend: 'wasm'});
    vi.stubGlobal('tf', {});
    vi.stubGlobal('tmPose', {Webcam: class {}});
    vi.stubGlobal('tmImage', {Webcam: class {}});
    vi.stubGlobal('tmAudio', {});
    vi.stubGlobal('tmCompute', compute);

    const extension = new TMExtension();
    await extension.ensureLibrariesLoaded();

    expect(compute.select).toHaveBeenCalledWith('auto');
    expect(extension.computeBackendReporter()).toBe('wasm');
  });

  it('leaves the backend alone when no compute controller is available', async () => {
    vi.stubGlobal('tf', {});
    vi.stubGlobal('tmPose', {Webcam: class {}});
    vi.stubGlobal('tmImage', {Webcam: class {}});
    vi.stubGlobal('tmAudio', {});

    const extension = new TMExtension();
    await extension.ensureLibrariesLoaded();

    expect(await extension.ensureComputeBackend()).toBeNull();
    expect(extension.computeBackendReporter()).toBe('');
  });

  it('offers every compute mode in the block menu', () => {
    const info = new TMExtension().getInfo() as {
      menus: {computeModeMenu: {acceptReporters: boolean; items: Array<{value: string}>}};
    };

    expect(info.menus.computeModeMenu.acceptReporters).toBe(true);
    expect(info.menus.computeModeMenu.items.map((item) => item.value)).toEqual([
      'auto',
      'webgpu',
      'webgl',
      'wasm',
      'cpu'
    ]);
  });
});

describe('pose inference input', () => {
  function tensorflowDouble() {
    const disposed: string[] = [];
    const tensor = (id: string, shape: number[]) => ({
      id,
      shape,
      dispose: () => disposed.push(id)
    });
    const calls: Array<[string, ...unknown[]]> = [];
    const tensorflow = {
      browser: {
        fromPixels: vi.fn((source: unknown) => {
          calls.push(['fromPixels', source]);
          return tensor('frame', [480, 640, 3]);
        })
      },
      tidy: vi.fn((work: () => unknown) => work()),
      slice: vi.fn((input: unknown, begin: number[], size: number[]) => {
        calls.push(['slice', begin, size]);
        return tensor('cropped', [size[0] as number, size[1] as number, 3]);
      }),
      reverse: vi.fn((input: unknown, axis: number[]) => {
        calls.push(['reverse', axis]);
        return tensor('mirrored', (input as {shape: number[]}).shape);
      })
    };
    return {calls, disposed, tensorflow};
  }

  it('takes the whole square off the camera and mirrors it on the way to the model', async () => {
    const {calls, disposed, tensorflow} = tensorflowDouble();
    vi.stubGlobal('tf', tensorflow);
    const extension = new TMExtension();
    extension.webcam = {
      webcam: {videoWidth: 640, videoHeight: 480},
      canvas: createElement('CANVAS')
    };
    const seen: unknown[] = [];
    const model = {
      estimatePose: vi.fn(async (sample: unknown) => {
        seen.push(sample);
        return {pose: {keypoints: [{part: 'nose', score: 1, position: {x: 240, y: 120}}]}, posenetOutput: new Float32Array(1)};
      }),
      predict: vi.fn(async () => [{className: 'guard', probability: 1}])
    };

    const recognition = await extension.recognizeFrame(model, 'pose');

    // The crop is the full centre square of the frame -- 480 of 480 rows, not the 240 the readback
    // canvas could hold -- and the pixels are mirrored, which is what the classifier was trained on.
    expect(calls).toEqual([
      ['fromPixels', extension.webcam.webcam],
      ['slice', [0, 80, 0], [480, 480, 3]],
      ['reverse', [1]]
    ]);
    expect(seen).toEqual([expect.objectContaining({id: 'mirrored'})]);
    // `estimatePose` is never asked to flip: that flips keypoints, not pixels.
    expect(model.estimatePose).toHaveBeenCalledWith(expect.objectContaining({id: 'mirrored'}));
    // Keypoints come back measured from the mirrored square's left edge; undoing the mirror and
    // adding the crop's offset puts them on the camera frame, which is what the preview shows.
    expect(recognition.keypoints).toEqual([
      {part: 'nose', score: 1, position: {x: 320, y: 120}}
    ]);
    // Nothing from the frame outlives the call.
    expect(disposed).toEqual(['frame', 'mirrored']);
  });

  it('falls back to the readback canvas when there is no frame to take', async () => {
    vi.stubGlobal('tf', undefined);
    const extension = new TMExtension();
    const canvas = createElement('CANVAS');
    extension.webcam = {webcam: {videoWidth: 0, videoHeight: 0}, canvas};
    const model = {
      estimatePose: vi.fn(async () => ({
        pose: {keypoints: [{part: 'nose', score: 1, position: {x: 10, y: 20}}]},
        posenetOutput: new Float32Array(1)
      })),
      predict: vi.fn(async () => [])
    };

    const recognition = await extension.recognizeFrame(model, 'pose');

    expect(model.estimatePose).toHaveBeenCalledWith(canvas);
    // Canvas space is preview space, so the keypoints pass through untouched.
    expect(recognition.keypoints).toEqual([{part: 'nose', score: 1, position: {x: 10, y: 20}}]);
  });

  it('releases the frame even when the model throws', async () => {
    const {disposed, tensorflow} = tensorflowDouble();
    vi.stubGlobal('tf', tensorflow);
    const extension = new TMExtension();
    extension.webcam = {webcam: {videoWidth: 640, videoHeight: 480}, canvas: createElement('CANVAS')};
    const failure = new Error('the model failed');

    await expect(
      extension.recognizeFrame(
        {
          estimatePose: async () => {
            throw failure;
          },
          predict: async () => []
        },
        'pose'
      )
    ).rejects.toBe(failure);

    expect(disposed).toEqual(['frame', 'mirrored']);
  });
});

describe('camera preview', () => {
  it('shows the camera at its own resolution and spans the overlay over it', () => {
    const stage = createElement();
    const canvas = createElement('CANVAS');
    const video = createElement('VIDEO') as unknown as {
      videoWidth: number;
      videoHeight: number;
      style: Record<string, string>;
    };
    video.videoWidth = 1920;
    video.videoHeight = 1080;
    const extension = new TMExtension({poseOverlay: true});
    extension.webcam = {canvas, webcam: video} as never;
    vi.spyOn(extension, 'findStageElement').mockReturnValue(stage);

    extension.attachPreviewToStage();

    // The stage shows the video, not the 320x240 readback canvas stretched to fit.
    expect(extension.previewCanvas).toBe(video);
    expect(stage.children[0]).toBe(video);
    expect(extension.poseOverlaySvg.getAttribute('viewBox')).toBe('0 0 1920 1080');
  });

  it('takes over the preview once the camera reports its size', async () => {
    const stage = createElement();
    const canvas = createElement('CANVAS');
    const video = createElement('VIDEO') as unknown as {
      videoWidth: number;
      videoHeight: number;
      style: Record<string, string>;
    };
    // Metadata has not arrived yet, so the camera cannot say how big its frames are.
    video.videoWidth = 0;
    video.videoHeight = 0;
    const update = vi.fn();
    const extension = new TMExtension({poseOverlay: true});
    extension.webcam = {canvas, webcam: video, update} as never;
    extension.cameraRunning = true;
    vi.spyOn(extension, 'findStageElement').mockReturnValue(stage);
    vi.stubGlobal('requestAnimationFrame', () => 0);

    extension.attachPreviewToStage();
    // Only the readback canvas can be shown while the frame size is unknown.
    expect(extension.previewCanvas).toBe(canvas);

    video.videoWidth = 1920;
    video.videoHeight = 1080;
    await extension.loop();

    // The camera's own frames are available now, so the preview has to become the video. Leaving
    // the readback canvas in place would both show 320x240 upscaled and freeze it, because the
    // frame loop draws that canvas only while it is itself the preview.
    expect(extension.previewCanvas).toBe(video);
    expect(stage.children).toContain(video);
    expect(stage.children).not.toContain(canvas);
    expect(extension.poseOverlaySvg.getAttribute('viewBox')).toBe('0 0 1920 1080');
  });

  it('resizes the overlay on the same video and discards keypoints from the old frame size', async () => {
    const stage = createElement();
    const canvas = createElement('CANVAS');
    const videoEvents = new EventTarget();
    const video = Object.assign(createElement('VIDEO'), {
      videoWidth: 640,
      videoHeight: 480,
      addEventListener: vi.fn(videoEvents.addEventListener.bind(videoEvents)),
      removeEventListener: vi.fn(videoEvents.removeEventListener.bind(videoEvents))
    });
    const extension = new TMExtension({poseOverlay: true});
    extension.webcam = {canvas, webcam: video};
    extension.cameraRunning = extension.recognizing = true;
    extension.model = {};
    vi.spyOn(extension, 'findStageElement').mockReturnValue(stage);
    vi.stubGlobal('requestAnimationFrame', () => 0);

    const keypoint = {part: 'nose', score: 1, position: {x: 50, y: 80}};
    const recognition = {keypoints: [keypoint], prediction: []};
    let finishOldFrame!: (result: typeof recognition) => void;
    const oldFrame = new Promise<typeof recognition>((resolve) => { finishOldFrame = resolve; });
    vi.spyOn(extension, 'recognizeFrame').mockReturnValueOnce(oldFrame).mockResolvedValue(recognition);

    extension.attachPreviewToStage();
    extension.attachPreviewToStage();
    expect(video.addEventListener).toHaveBeenCalledOnce();
    extension.renderPoseOverlay([keypoint]);
    const nose = extension.poseOverlayJointElements.get('nose');
    expect(nose.style.display).toBe('block');
    const oldLoop = extension.loop();
    Object.assign(video, {videoWidth: 480, videoHeight: 640});
    videoEvents.dispatchEvent(new Event('resize'));
    expect(extension.poseOverlaySvg.getAttribute('viewBox')).toBe('0 0 480 640');
    expect(nose.style.display).toBe('none');
    finishOldFrame(recognition);
    await oldLoop;

    expect(extension.previewCanvas).toBe(video);
    expect(extension.poseOverlaySvg.getAttribute('viewBox')).toBe('0 0 480 640');
    expect(nose.style.display).toBe('none');
    await extension.loop();
    expect(nose.style.display).toBe('block');

    extension.cleanupCameraResources();
    expect(video.removeEventListener).toHaveBeenCalledWith('resize', video.addEventListener.mock.calls[0]?.[1]);
  });

  it('mirrors the video for the mode that leaves the readback canvas alone', () => {
    const stage = createElement();
    const canvas = createElement('CANVAS');
    const video = createElement('VIDEO') as unknown as {videoWidth: number; videoHeight: number; style: Record<string, string>};
    video.videoWidth = 640;
    video.videoHeight = 480;
    const extension = new TMExtension({poseOverlay: true});
    extension.webcam = {canvas, webcam: video} as never;
    vi.spyOn(extension, 'findStageElement').mockReturnValue(stage);
    extension.attachPreviewToStage();

    // The canvas arrives mirrored because that is what the model is fed; the video does not. The
    // same requested mirroring therefore means opposite transforms.
    extension.setPreviewMirroring({MIRRORING: 'mirrored'});
    expect(video.style.transform).toBe('scaleX(-1)');
    extension.setPreviewMirroring({MIRRORING: 'unmirrored'});
    expect(video.style.transform).toBe('');
  });
});

describe('per-frame cost', () => {
  it('stops drawing the readback canvas once the video is the preview', async () => {
    const stage = createElement();
    const canvas = createElement('CANVAS');
    const video = createElement('VIDEO') as unknown as {videoWidth: number; videoHeight: number};
    video.videoWidth = 640;
    video.videoHeight = 480;
    const update = vi.fn();
    const extension = new TMExtension();
    extension.webcam = {canvas, webcam: video, update} as never;
    extension.cameraRunning = true;
    vi.spyOn(extension, 'findStageElement').mockReturnValue(stage);
    // One frame is the question; the loop asks for the next through requestAnimationFrame.
    vi.stubGlobal('requestAnimationFrame', () => 0);
    extension.attachPreviewToStage();

    await extension.loop();

    // Nothing reads that canvas now: the preview is the video and the model is fed tensors.
    expect(update).not.toHaveBeenCalled();
  });

  it('keeps drawing it while the canvas is still the preview', async () => {
    const stage = createElement();
    const canvas = createElement('CANVAS');
    const update = vi.fn();
    const extension = new TMExtension();
    extension.webcam = {canvas, webcam: {videoWidth: 0, videoHeight: 0}, update} as never;
    extension.cameraRunning = true;
    vi.spyOn(extension, 'findStageElement').mockReturnValue(stage);
    // One frame is the question; the loop asks for the next through requestAnimationFrame.
    vi.stubGlobal('requestAnimationFrame', () => 0);
    extension.attachPreviewToStage();

    await extension.loop();

    expect(update).toHaveBeenCalledOnce();
  });
});

describe('recognition input mirroring', () => {
  const crop = {left: 10, top: 5, size: 100};
  const keypoints = [{part: 'leftWrist', score: 1, position: {x: 20, y: 30}}];

  it('reflects keypoints back into raw frame coordinates when the input was mirrored', () => {
    const [mapped] = mapKeypointsToFrame(keypoints, crop, true) as Array<{position: {x: number; y: number}}>;
    expect(mapped.position).toEqual({x: 10 + (100 - 20), y: 5 + 30});
  });

  it('maps keypoints straight across when the input was not mirrored', () => {
    const [mapped] = mapKeypointsToFrame(keypoints, crop, false) as Array<{position: {x: number; y: number}}>;
    expect(mapped.position).toEqual({x: 10 + 20, y: 5 + 30});
  });

  it('defaults to the mirrored mapping so existing callers keep their behaviour', () => {
    expect(mapKeypointsToFrame(keypoints, crop)).toEqual(mapKeypointsToFrame(keypoints, crop, true));
  });

  it('exposes the recognition mirroring block and reporter', () => {
    const info = new TMExtension().getInfo() as {blocks: Array<{opcode: string}>};
    const opcodes = info.blocks.map((block) => block.opcode);
    expect(opcodes).toContain('setRecognitionMirroring');
    expect(opcodes).toContain('recognitionMirroringReporter');
  });

  it('defaults to mirrored and switches to unmirrored and back', () => {
    const extension = new TMExtension();
    expect(extension.recognitionMirroringReporter()).toBe('mirrored');
    extension.setRecognitionMirroring({MIRRORING: 'unmirrored'});
    expect(extension.recognitionMirroringReporter()).toBe('unmirrored');
    expect(extension.previewMirroringReporter()).toBe('mirrored');
    extension.setRecognitionMirroring({MIRRORING: '左右反転'});
    expect(extension.recognitionMirroringReporter()).toBe('mirrored');
  });
});
