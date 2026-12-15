import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {createTMComposition} from '../src/composition.js';

type TestFile = File & {bytes: Uint8Array};

function model(labels = ['stand', 'jump']) {
  const classifier = {dispose: vi.fn()};
  const poseNet = {dispose: vi.fn()};
  return {
    model: classifier,
    posenetModel: poseNet,
    dispose: vi.fn(() => poseNet.dispose()),
    getClassLabels: vi.fn(() => labels),
    estimatePose: vi.fn(async () => ({posenetOutput: new Float32Array([1])})),
    predict: vi.fn(async () => [
      {className: 'stand', probability: 0.2},
      {className: 'jump', probability: 0.8}
    ])
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return {promise, resolve};
}

function files(seed = 1) {
  return [
    {path: 'model.json', bytes: new Uint8Array([seed, 1])},
    {path: 'weights.bin', bytes: new Uint8Array([seed, 2])},
    {path: 'metadata.json', bytes: new Uint8Array([seed, 3])}
  ];
}

function createFile(bytes: Uint8Array, name: string, type: string): File {
  return {bytes, name, type} as TestFile;
}

function element(tagName = 'DIV') {
  const attributes: Record<string, string> = {};
  const children: any[] = [];
  const value: any = {
    tagName,
    style: {},
    attributes,
    children,
    parentElement: null,
    parentNode: null,
    width: tagName === 'CANVAS' ? 480 : undefined,
    height: tagName === 'CANVAS' ? 360 : undefined,
    getContext: tagName === 'CANVAS' ? vi.fn(() => ({})) : undefined,
    getBoundingClientRect: vi.fn(() => ({
      left: 0, top: 0, right: 480, bottom: 360, width: 480, height: 360
    })),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    setAttribute(name: string, attributeValue: unknown) {
      attributes[name] = String(attributeValue);
    },
    getAttribute(name: string) {
      return attributes[name] ?? null;
    },
    appendChild(child: any) {
      if (!children.includes(child)) children.push(child);
      child.parentElement = value;
      child.parentNode = value;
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
  return value;
}

let registerExtension: ReturnType<typeof vi.fn>;
let appendScript: ReturnType<typeof vi.fn>;
let animationCallbacks: Array<() => void>;
let enumerateDevices: ReturnType<typeof vi.fn>;
let getUserMedia: ReturnType<typeof vi.fn>;

/** One video track, wrapped the way a MediaStream presents it. */
function asStream(track: unknown) {
  return {getVideoTracks: () => [track], getTracks: () => [track]};
}

beforeEach(() => {
  registerExtension = vi.fn();
  appendScript = vi.fn();
  animationCallbacks = [];
  enumerateDevices = vi.fn(async () => []);
  vi.stubGlobal('Scratch', {
    extensions: {unsandboxed: true, register: registerExtension}
  });
  vi.stubGlobal('document', {
    scripts: [],
    visibilityState: 'visible',
    head: {appendChild: appendScript},
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    createElement: vi.fn((tag: string) => element(tag.toUpperCase())),
    createElementNS: vi.fn((_namespace: string, tag: string) => element(tag.toUpperCase())),
    querySelector: vi.fn(() => null),
    querySelectorAll: vi.fn(() => [])
  });
  vi.stubGlobal('window', {
    getComputedStyle: vi.fn((target: any) => ({
      position: target.style.position || 'static',
      display: target.style.display || 'block',
      visibility: target.style.visibility || 'visible',
      opacity: target.style.opacity || '1'
    }))
  });
  vi.stubGlobal('requestAnimationFrame', vi.fn((callback: () => void) => {
    animationCallbacks.push(callback);
    return animationCallbacks.length;
  }));
  getUserMedia = vi.fn(async () => asStream({kind: 'video', label: '', getSettings: () => ({}), stop: vi.fn()}));
  vi.stubGlobal('navigator', {mediaDevices: {enumerateDevices, getUserMedia}});
});

afterEach(() => vi.unstubAllGlobals());

describe('TM composition API', () => {
  it('copies and loads the three canonical files without registering blocks', async () => {
    const loaded = model();
    const loadFromFiles = vi.fn(async () => loaded);
    const inputFiles = files();
    const composition = createTMComposition({
      runtime: {Webcam: class {}, loadFromFiles},
      createFile
    });
    const pending = composition.registerPoseModel({name: ' RescuePose ', files: inputFiles});
    inputFiles.forEach(({bytes}) => bytes.fill(9));

    await expect(pending).resolves.toEqual({name: 'RescuePose', labels: ['stand', 'jump']});
    expect(registerExtension).not.toHaveBeenCalled();
    expect(loadFromFiles).toHaveBeenCalledOnce();
    const [modelFile, weightsFile, metadataFile] = loadFromFiles.mock.calls[0] as TestFile[];
    expect([modelFile.name, weightsFile.name, metadataFile.name]).toEqual([
      'model.json', 'weights.bin', 'metadata.json'
    ]);
    expect([modelFile.type, weightsFile.type, metadataFile.type]).toEqual([
      'application/json', 'application/octet-stream', 'application/json'
    ]);
    expect([...modelFile.bytes]).toEqual([1, 1]);
    expect([...weightsFile.bytes]).toEqual([1, 2]);
    expect([...metadataFile.bytes]).toEqual([1, 3]);
  });

  it('rejects malformed model sets before invoking the runtime loader', async () => {
    const loadFromFiles = vi.fn();
    const composition = createTMComposition({
      runtime: {Webcam: class {}, loadFromFiles},
      createFile
    });
    const invalid = [
      {name: '', files: files()},
      {name: 'Missing', files: files().slice(0, 2)},
      {name: 'Extra', files: [...files(), {path: 'extra.bin', bytes: new Uint8Array([1])}]},
      {
        name: 'TwoWeights',
        files: [
          {path: 'model.json', bytes: new Uint8Array([1])},
          {path: 'first.bin', bytes: new Uint8Array([2])},
          {path: 'second.bin', bytes: new Uint8Array([3])}
        ]
      },
      {
        name: 'Nested',
        files: [
          {path: 'model.json', bytes: new Uint8Array([1])},
          {path: 'nested/weights.bin', bytes: new Uint8Array([2])},
          {path: 'metadata.json', bytes: new Uint8Array([3])}
        ]
      },
      {
        name: 'Empty',
        files: [
          {path: 'model.json', bytes: new Uint8Array()},
          {path: 'weights.bin', bytes: new Uint8Array([2])},
          {path: 'metadata.json', bytes: new Uint8Array([3])}
        ]
      }
    ];
    for (const input of invalid) {
      await expect(composition.registerPoseModel(input)).rejects.toThrow();
    }
    expect(loadFromFiles).not.toHaveBeenCalled();
    expect(() => createTMComposition({runtime: {} as never})).toThrow(/loadFromFiles/u);
    expect(() =>
      createTMComposition({
        runtime: {Webcam: class {}, loadFromFiles},
        modelInitializationPolicy: 'invalid' as never
      })
    ).toThrow(/modelInitializationPolicy/u);
    expect(() =>
      createTMComposition({
        runtime: {Webcam: class {}, loadFromFiles},
        parallelModelInitialization: 'yes' as never
      })
    ).toThrow(/parallelModelInitialization/u);
    await expect(
      composition.registerPoseModel(
        {name: 'Options', files: files()},
        {signal: {} as AbortSignal}
      )
    ).rejects.toMatchObject({code: 'TM-COMPOSITION-015'});
  });

  it('cancels a registration before the runtime loader starts', async () => {
    const loadFromFiles = vi.fn();
    const controller = new AbortController();
    controller.abort('scene-skipped');
    const composition = createTMComposition({
      runtime: {Webcam: class {}, loadFromFiles},
      createFile
    });

    const registration = composition.registerPoseModel(
      {name: 'Cancelled', files: files()},
      {signal: controller.signal}
    );

    await expect(registration).rejects.toMatchObject({
      name: 'AbortError',
      code: 'TM-COMPOSITION-015'
    });
    expect(loadFromFiles).not.toHaveBeenCalled();
    expect(composition.isPoseModelRegistered('Cancelled')).toBe(false);
  });

  it('disposes a running registration after its cooperative cancellation boundary', async () => {
    const pendingLoad = deferred<ReturnType<typeof model>>();
    const loadFromFiles = vi.fn(() => pendingLoad.promise);
    const controller = new AbortController();
    const composition = createTMComposition({
      runtime: {Webcam: class {}, loadFromFiles},
      createFile
    });
    const registration = composition.registerPoseModel(
      {name: 'Cancelled', files: files()},
      {signal: controller.signal}
    );
    await vi.waitFor(() => expect(loadFromFiles).toHaveBeenCalledOnce());
    expect(loadFromFiles.mock.calls[0]?.[3]).toEqual({signal: expect.any(AbortSignal)});

    controller.abort('action-skipped');
    const loaded = model(['cancelled']);
    pendingLoad.resolve(loaded);

    await expect(registration).rejects.toMatchObject({name: 'AbortError'});
    expect(loaded.model.dispose).toHaveBeenCalledOnce();
    expect(loaded.posenetModel.dispose).toHaveBeenCalledOnce();
    expect(composition.isPoseModelRegistered('Cancelled')).toBe(false);
  });

  it('forwards latency-first parallel initialization only when explicitly enabled', async () => {
    const loaded = model();
    const loadFromFiles = vi.fn(async () => loaded);
    const composition = createTMComposition({
      runtime: {Webcam: class {}, loadFromFiles},
      createFile,
      parallelModelInitialization: true
    });

    await composition.registerPoseModel({name: 'Parallel', files: files()});
    expect(loadFromFiles.mock.calls[0]?.[3]).toEqual({
      signal: expect.any(AbortSignal),
      parallelModelInitialization: true
    });
  });

  it('runs only the active and latest pending requests with latest-needed policy', async () => {
    const firstLoad = deferred<ReturnType<typeof model>>();
    const latestLoad = deferred<ReturnType<typeof model>>();
    const loadFromFiles = vi
      .fn()
      .mockImplementationOnce(() => firstLoad.promise)
      .mockImplementationOnce(() => latestLoad.promise);
    const composition = createTMComposition({
      runtime: {Webcam: class {}, loadFromFiles},
      createFile,
      modelInitializationPolicy: 'latest-needed'
    });

    const first = composition.registerPoseModel({name: 'A', files: files(1)});
    await vi.waitFor(() => expect(loadFromFiles).toHaveBeenCalledOnce());
    const intermediate = composition.registerPoseModel({name: 'B', files: files(2)});
    const intermediateResult = intermediate.catch((error) => error);
    const latest = composition.registerPoseModel({name: 'C', files: files(3)});

    await expect(intermediateResult).resolves.toMatchObject({name: 'AbortError'});
    expect(loadFromFiles).toHaveBeenCalledOnce();

    const staleModel = model(['stale']);
    firstLoad.resolve(staleModel);
    await expect(first).rejects.toMatchObject({name: 'AbortError'});
    expect(staleModel.model.dispose).toHaveBeenCalledOnce();
    expect(staleModel.posenetModel.dispose).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(loadFromFiles).toHaveBeenCalledTimes(2));

    const latestModel = model(['latest']);
    latestLoad.resolve(latestModel);
    await expect(latest).resolves.toEqual({name: 'C', labels: ['latest']});
    expect(composition.isPoseModelRegistered('A')).toBe(false);
    expect(composition.isPoseModelRegistered('B')).toBe(false);
    expect(composition.isPoseModelRegistered('C')).toBe(true);
    const latestModelFile = loadFromFiles.mock.calls[1]?.[0] as TestFile;
    expect([...latestModelFile.bytes]).toEqual([3, 1]);
  });

  it('deduplicates the same latest-needed model demand before runtime loading', async () => {
    const pendingLoad = deferred<ReturnType<typeof model>>();
    const loadFromFiles = vi.fn(() => pendingLoad.promise);
    const composition = createTMComposition({
      runtime: {Webcam: class {}, loadFromFiles},
      createFile,
      modelInitializationPolicy: 'latest-needed'
    });
    const firstInput = {name: 'SharedDemand', files: files(7)};
    const first = composition.registerPoseModel(firstInput);
    const duplicate = composition.registerPoseModel({
      name: 'SharedDemand',
      files: firstInput.files.map((file) => ({
        path: file.path,
        bytes: Uint8Array.from(file.bytes)
      }))
    });

    expect(duplicate).toBe(first);
    expect(loadFromFiles).toHaveBeenCalledOnce();
    pendingLoad.resolve(model(['shared']));
    await expect(Promise.all([first, duplicate])).resolves.toEqual([
      {name: 'SharedDemand', labels: ['shared']},
      {name: 'SharedDemand', labels: ['shared']}
    ]);
    expect(loadFromFiles).toHaveBeenCalledOnce();
  });

  it('settles active and pending latest-needed demands during releaseAll', async () => {
    const activeLoad = deferred<ReturnType<typeof model>>();
    const loadFromFiles = vi.fn(() => activeLoad.promise);
    const composition = createTMComposition({
      runtime: {Webcam: class {}, loadFromFiles},
      createFile,
      modelInitializationPolicy: 'latest-needed'
    });
    const active = composition.registerPoseModel({name: 'Active', files: files(1)});
    await vi.waitFor(() => expect(loadFromFiles).toHaveBeenCalledOnce());
    const pending = composition.registerPoseModel({name: 'Pending', files: files(2)});
    const pendingResult = pending.catch((error) => error);
    const release = composition.releaseAll();

    await expect(pendingResult).resolves.toMatchObject({name: 'AbortError'});
    expect(loadFromFiles).toHaveBeenCalledOnce();
    const stale = model(['stale']);
    activeLoad.resolve(stale);
    await expect(active).rejects.toMatchObject({name: 'AbortError'});
    await expect(release).resolves.toBeUndefined();
    expect(stale.model.dispose).toHaveBeenCalledOnce();
    expect(stale.posenetModel.dispose).toHaveBeenCalledOnce();
    expect(loadFromFiles).toHaveBeenCalledOnce();
  });

  it('leaves no pending initialization after skipping to a non-pose path', async () => {
    const pendingLoad = deferred<ReturnType<typeof model>>();
    const loadFromFiles = vi.fn(() => pendingLoad.promise);
    const controller = new AbortController();
    const composition = createTMComposition({
      runtime: {Webcam: class {}, loadFromFiles},
      createFile,
      modelInitializationPolicy: 'latest-needed'
    });
    const registration = composition.registerPoseModel(
      {name: 'SkippedScene', files: files()},
      {signal: controller.signal}
    );
    await vi.waitFor(() => expect(loadFromFiles).toHaveBeenCalledOnce());

    controller.abort('non-pose-scene');
    const skipped = model(['skipped']);
    pendingLoad.resolve(skipped);
    await expect(registration).rejects.toMatchObject({name: 'AbortError'});
    await Promise.resolve();

    expect(loadFromFiles).toHaveBeenCalledOnce();
    expect(composition.isPoseModelRegistered('SkippedScene')).toBe(false);
    expect(skipped.model.dispose).toHaveBeenCalledOnce();
    expect(skipped.posenetModel.dispose).toHaveBeenCalledOnce();
  });

  it('starts camera and model initialization independently', async () => {
    const cameraSetup = deferred<void>();
    const modelLoad = deferred<ReturnType<typeof model>>();
    vi.mocked(document.querySelector).mockReturnValue(element());
    const webcam = {
      canvas: element('CANVAS'),
      webcam: {srcObject: null},
      setup: vi.fn(() => cameraSetup.promise),
      play: vi.fn(async () => undefined),
      update: vi.fn()
    };
    const loadFromFiles = vi.fn(() => modelLoad.promise);
    const composition = createTMComposition({
      runtime: {
        Webcam: vi.fn(function () { return webcam; }) as never,
        loadFromFiles
      },
      createFile
    });

    const camera = composition.startCamera();
    const registration = composition.registerPoseModel({name: 'Concurrent', files: files()});
    await vi.waitFor(() => {
      expect(webcam.setup).toHaveBeenCalledOnce();
      expect(loadFromFiles).toHaveBeenCalledOnce();
    });

    cameraSetup.resolve();
    modelLoad.resolve(model(['ready']));
    await expect(Promise.all([camera, registration])).resolves.toEqual([
      undefined,
      {name: 'Concurrent', labels: ['ready']}
    ]);
    expect(webcam.play).toHaveBeenCalledOnce();
    expect(webcam.canvas.getContext).toHaveBeenCalledOnce();
    expect(webcam.canvas.getContext).toHaveBeenCalledWith('2d');
  });

  it('caches named models and isolates active state between instances', async () => {
    const firstModels = [model(['first']), model(['second'])];
    const secondModel = model(['isolated']);
    const first = createTMComposition({
      runtime: {
        Webcam: class {},
        loadFromFiles: vi.fn(async () => firstModels.shift()!)
      },
      createFile
    });
    const second = createTMComposition({
      runtime: {Webcam: class {}, loadFromFiles: vi.fn(async () => secondModel)},
      createFile
    });
    await first.registerPoseModel({name: 'First', files: files(1)});
    await first.registerPoseModel({name: 'Second', files: files(2)});
    await second.registerPoseModel({name: 'First', files: files(3)});
    first.activatePoseModel('Second');
    second.activatePoseModel('First');

    expect(first.getActivePoseModelName()).toBe('Second');
    expect(second.getActivePoseModelName()).toBe('First');
    await first.releasePoseModel('First');
    expect(first.isPoseModelRegistered('First')).toBe(false);
    expect(second.isPoseModelRegistered('First')).toBe(true);
  });

  it('disposes stale models from concurrent replace and pending release', async () => {
    const firstPending = deferred<ReturnType<typeof model>>();
    const secondPending = deferred<ReturnType<typeof model>>();
    const releasedPending = deferred<ReturnType<typeof model>>();
    const loadFromFiles = vi
      .fn()
      .mockImplementationOnce(() => firstPending.promise)
      .mockImplementationOnce(() => secondPending.promise)
      .mockImplementationOnce(() => releasedPending.promise);
    const composition = createTMComposition({
      runtime: {Webcam: class {}, loadFromFiles},
      createFile
    });
    const firstModel = model(['stale']);
    const secondModel = model(['latest']);
    const releasedModel = model(['released']);
    const first = composition.registerPoseModel({name: 'Shared', files: files(1)});
    const second = composition.registerPoseModel({name: 'Shared', files: files(2)});
    secondPending.resolve(secondModel);
    await expect(second).resolves.toEqual({name: 'Shared', labels: ['latest']});
    firstPending.resolve(firstModel);
    await expect(first).rejects.toMatchObject({name: 'AbortError'});
    expect(firstModel.model.dispose).toHaveBeenCalledOnce();
    expect(firstModel.posenetModel.dispose).toHaveBeenCalledOnce();
    expect(firstModel.dispose).not.toHaveBeenCalled();

    const pendingRelease = composition.registerPoseModel({name: 'Late', files: files(3)});
    let releaseCompleted = false;
    const release = composition.releasePoseModel('Late').then(() => {
      releaseCompleted = true;
    });
    await Promise.resolve();
    expect(releaseCompleted).toBe(false);
    releasedPending.resolve(releasedModel);
    await release;
    await expect(pendingRelease).rejects.toMatchObject({name: 'AbortError'});
    expect(releasedModel.model.dispose).toHaveBeenCalledOnce();
    expect(releasedModel.posenetModel.dispose).toHaveBeenCalledOnce();
    expect(releasedModel.dispose).not.toHaveBeenCalled();
    expect(composition.isPoseModelRegistered('Late')).toBe(false);
  });

  it('waits for pending load disposal before releaseAll completes', async () => {
    const pendingLoad = deferred<ReturnType<typeof model>>();
    const composition = createTMComposition({
      runtime: {Webcam: class {}, loadFromFiles: vi.fn(() => pendingLoad.promise)},
      createFile
    });
    const registration = composition.registerPoseModel({name: 'Pending', files: files()});
    let releaseCompleted = false;
    const release = composition.releaseAll().then(() => {
      releaseCompleted = true;
    });
    await Promise.resolve();
    expect(releaseCompleted).toBe(false);

    const loaded = model(['pending']);
    pendingLoad.resolve(loaded);
    await release;
    await expect(registration).rejects.toMatchObject({name: 'AbortError'});
    expect(loaded.model.dispose).toHaveBeenCalledOnce();
    expect(loaded.posenetModel.dispose).toHaveBeenCalledOnce();
    expect(loaded.dispose).not.toHaveBeenCalled();
    expect(releaseCompleted).toBe(true);
  });

  it('waits for a concurrent per-model release before releaseAll completes', async () => {
    const classifierDispose = deferred<void>();
    const loaded = model(['concurrent']);
    loaded.model.dispose.mockImplementation(
      (() => classifierDispose.promise) as unknown as () => void
    );
    const composition = createTMComposition({
      runtime: {Webcam: class {}, loadFromFiles: vi.fn(async () => loaded)},
      createFile
    });
    await composition.registerPoseModel({name: 'Concurrent', files: files()});

    let modelReleaseCompleted = false;
    let allReleaseCompleted = false;
    const modelRelease = composition.releasePoseModel('Concurrent').then(() => {
      modelReleaseCompleted = true;
    });
    const allRelease = composition.releaseAll().then(() => {
      allReleaseCompleted = true;
    });

    await vi.waitFor(() => expect(loaded.model.dispose).toHaveBeenCalledOnce());
    expect(modelReleaseCompleted).toBe(false);
    expect(allReleaseCompleted).toBe(false);
    expect(loaded.posenetModel.dispose).not.toHaveBeenCalled();

    classifierDispose.resolve(undefined);
    await Promise.all([modelRelease, allRelease]);
    expect(modelReleaseCompleted).toBe(true);
    expect(allReleaseCompleted).toBe(true);
    expect(loaded.model.dispose).toHaveBeenCalledOnce();
    expect(loaded.posenetModel.dispose).toHaveBeenCalledOnce();
    expect(loaded.dispose).not.toHaveBeenCalled();
  });

  it('falls back to one top-level disposer for non-Teachable-Machine runtimes', async () => {
    const legacy = {
      dispose: vi.fn(),
      getClassLabels: vi.fn(() => ['legacy']),
      estimatePose: vi.fn(),
      predict: vi.fn()
    };
    const composition = createTMComposition({
      runtime: {Webcam: class {}, loadFromFiles: vi.fn(async () => legacy)},
      createFile
    });
    await composition.registerPoseModel({name: 'Legacy', files: files()});
    await composition.releasePoseModel('Legacy');
    await composition.releasePoseModel('Legacy');

    expect(legacy.dispose).toHaveBeenCalledOnce();
  });

  it('rejects an incomplete official resource shape after disposing what it safely can', async () => {
    const classifier = {dispose: vi.fn()};
    const incomplete = {
      model: classifier,
      getClassLabels: vi.fn(() => ['incomplete'])
    };
    const composition = createTMComposition({
      runtime: {Webcam: class {}, loadFromFiles: vi.fn(async () => incomplete)},
      createFile
    });

    await expect(
      composition.registerPoseModel({name: 'Incomplete', files: files()})
    ).rejects.toMatchObject({code: 'TM-COMPOSITION-009'});
    expect(classifier.dispose).toHaveBeenCalledOnce();
    expect(composition.isPoseModelRegistered('Incomplete')).toBe(false);
  });

  it('attempts classifier and PoseNet disposal even when one resource throws', async () => {
    const loaded = model();
    loaded.model.dispose.mockImplementation(() => {
      throw new Error('classifier dispose failed');
    });
    const composition = createTMComposition({
      runtime: {Webcam: class {}, loadFromFiles: vi.fn(async () => loaded)},
      createFile
    });
    await composition.registerPoseModel({name: 'Failure', files: files()});

    await expect(composition.releasePoseModel('Failure')).rejects.toMatchObject({
      errors: [{code: 'TM-COMPOSITION-009'}]
    });
    expect(loaded.model.dispose).toHaveBeenCalledOnce();
    expect(loaded.posenetModel.dispose).toHaveBeenCalledOnce();
    expect(loaded.dispose).not.toHaveBeenCalled();
  });

  it('keeps initialized model count bounded across repeated scene-style retention', async () => {
    let activeModels = 0;
    let maximumActiveModels = 0;
    const loadedModels: ReturnType<typeof model>[] = [];
    const composition = createTMComposition({
      runtime: {
        Webcam: class {},
        loadFromFiles: vi.fn(async () => {
          activeModels += 1;
          maximumActiveModels = Math.max(maximumActiveModels, activeModels);
          const loaded = model(['scene']);
          loaded.posenetModel.dispose.mockImplementation(() => {
            activeModels -= 1;
          });
          loadedModels.push(loaded);
          return loaded;
        })
      },
      createFile
    });

    for (let visit = 0; visit < 20; visit += 1) {
      await composition.registerPoseModel({name: 'ScenePose', files: files(visit + 1)});
      await composition.releasePoseModel('ScenePose');
      expect(activeModels).toBe(0);
    }
    expect(maximumActiveModels).toBe(1);
    expect(loadedModels).toHaveLength(20);
    for (const loaded of loadedModels) {
      expect(loaded.model.dispose).toHaveBeenCalledOnce();
      expect(loaded.posenetModel.dispose).toHaveBeenCalledOnce();
      expect(loaded.dispose).not.toHaveBeenCalled();
    }
    await composition.releaseAll();
    expect(activeModels).toBe(0);
  });

  it('controls preview mirroring before startup and while the camera is running', async () => {
    const stage = element();
    const canvas = element('CANVAS');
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
    vi.mocked(document.querySelector).mockReturnValue(stage);
    const composition = createTMComposition({
      runtime: {Webcam: Webcam as never, loadFromFiles: vi.fn()},
      createFile
    });

    composition.setPreviewMirroring('unmirrored');
    await composition.startCamera();
    expect(Webcam).toHaveBeenCalledWith(320, 240, true);
    expect(canvas.style.transform).toBe('scaleX(-1)');

    composition.setPreviewMirroring('mirrored');
    expect(canvas.style.transform).toBe('');
    composition.stopCamera();
    composition.setPreviewMirroring('unmirrored');
    await composition.startCamera();
    expect(canvas.style.transform).toBe('scaleX(-1)');
  });

  it('controls preview visibility, opacity, and full-stage layout without stopping the camera', async () => {
    const stage = element();
    const canvas = element('CANVAS');
    const stopTrack = vi.fn();
    const webcam = {
      canvas,
      webcam: {srcObject: {getTracks: () => [{stop: stopTrack}]}},
      setup: vi.fn(async () => undefined),
      play: vi.fn(async () => undefined),
      update: vi.fn()
    };
    const Webcam = vi.fn(function () {
      return webcam;
    });
    vi.mocked(document.querySelector).mockReturnValue(stage);
    const composition = createTMComposition({
      runtime: {Webcam: Webcam as never, loadFromFiles: vi.fn()},
      createFile
    });

    composition.setPreviewOpacity(0.2);
    composition.setPreviewPosition('full-stage');
    await composition.startCamera();
    expect(canvas.style).toMatchObject({
      left: '0',
      top: '0',
      width: '100%',
      height: '100%',
      objectFit: 'cover',
      borderRadius: '0',
      opacity: '0.2'
    });
    expect(composition.isPreviewVisible()).toBe(true);

    composition.hidePreview();
    expect(composition.isPreviewVisible()).toBe(false);
    expect(canvas.style.display).toBe('none');
    expect(composition.isCameraRunning()).toBe(true);
    expect(stopTrack).not.toHaveBeenCalled();

    composition.showPreview();
    expect(composition.isPreviewVisible()).toBe(true);
    expect(canvas.style.display).toBe('block');
    expect(stopTrack).not.toHaveBeenCalled();

    composition.setPreviewOpacity(0.4);
    expect(canvas.style.opacity).toBe('0.4');

    composition.stopCamera();
    expect(stopTrack).toHaveBeenCalledOnce();
  });

  it('rejects invalid composition preview opacity without changing the preview', async () => {
    const stage = element();
    const canvas = element('CANVAS');
    const webcam = {
      canvas,
      webcam: {srcObject: null},
      setup: vi.fn(async () => undefined),
      play: vi.fn(async () => undefined),
      update: vi.fn()
    };
    vi.mocked(document.querySelector).mockReturnValue(stage);
    const composition = createTMComposition({
      runtime: {Webcam: vi.fn(function () { return webcam; }) as never, loadFromFiles: vi.fn()},
      createFile
    });

    composition.setPreviewOpacity(0.2);
    await composition.startCamera();
    for (const opacity of [-0.1, 1.1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => composition.setPreviewOpacity(opacity)).toThrow(
        expect.objectContaining({code: 'TM-COMPOSITION-014'})
      );
      expect(canvas.style.opacity).toBe('0.2');
    }
    composition.stopCamera();
  });

  it('rejects non-canonical composition preview positions', async () => {
    const composition = createTMComposition({
      runtime: {Webcam: class {}, loadFromFiles: vi.fn()},
      createFile
    });

    expect(() => composition.setPreviewPosition('full' as never)).toThrow(
      expect.objectContaining({code: 'TM-COMPOSITION-013'})
    );
    await composition.releaseAll();
    expect(() => composition.hidePreview()).toThrow(
      expect.objectContaining({code: 'TM-COMPOSITION-007'})
    );
  });

  it('rejects non-canonical composition preview mirroring values', async () => {
    const composition = createTMComposition({
      runtime: {Webcam: class {}, loadFromFiles: vi.fn()},
      createFile
    });

    expect(() => composition.setPreviewMirroring('normal' as never)).toThrow(
      expect.objectContaining({code: 'TM-COMPOSITION-010'})
    );
    await composition.releaseAll();
    expect(() => composition.setPreviewMirroring('mirrored')).toThrow(
      expect.objectContaining({code: 'TM-COMPOSITION-007'})
    );
  });

  it('configures and validates the public SVG pose overlay API', async () => {
    const composition = createTMComposition({
      runtime: {Webcam: class {}, loadFromFiles: vi.fn()},
      createFile
    });

    expect(composition.isPoseOverlayVisible()).toBe(true);
    composition.hidePoseOverlay();
    expect(composition.isPoseOverlayVisible()).toBe(false);
    composition.showPoseOverlay();
    composition.setPoseJointStyle('leftWrist', {
      color: '#ff00aa', opacity: 0.75, radius: 8
    });
    composition.setPoseBoneStyle({color: 'rgb(0 255 0)', opacity: 0.5, width: 4});
    composition.setPoseOverlayMinimumConfidence(0.25);
    composition.setPoseOverlayConfidenceScaling({
      jointOpacity: true,
      jointRadius: false,
      boneOpacity: true,
      boneWidth: false
    });

    const invalidCalls = [
      () => composition.setPoseJointStyle('neck' as never, {
        color: 'red', opacity: 1, radius: 1
      }),
      () => composition.setPoseJointStyle('nose', {
        color: '', opacity: 1, radius: 1
      }),
      () => composition.setPoseJointStyle('nose', {
        color: 'red', opacity: 1.1, radius: 1
      }),
      () => composition.setPoseBoneStyle({color: 'red', opacity: 1, width: -1}),
      () => composition.setPoseOverlayMinimumConfidence(Number.NaN),
      () => composition.setPoseOverlayConfidenceScaling({
        jointOpacity: true,
        jointRadius: false,
        boneOpacity: true
      } as never)
    ];
    for (const call of invalidCalls) {
      expect(call).toThrow(expect.objectContaining({code: 'TM-COMPOSITION-016'}));
    }

    await composition.releaseAll();
    expect(() => composition.showPoseOverlay()).toThrow(
      expect.objectContaining({code: 'TM-COMPOSITION-007'})
    );
  });

  it('returns canonical immutable camera devices from every fresh enumeration', async () => {
    const firstEnumeration = [
      {kind: 'audioinput', deviceId: 'microphone', label: 'Microphone'},
      {kind: 'videoinput', deviceId: 'first-id', label: ''},
      {kind: 'videoinput', deviceId: 'first-id', label: 'Duplicate'},
      {kind: 'videoinput', deviceId: '', label: 'No ID'},
      {kind: 'videoinput', deviceId: 'second-id', label: 'External Camera'}
    ];
    enumerateDevices
      .mockResolvedValueOnce(firstEnumeration)
      .mockResolvedValueOnce([
        {kind: 'videoinput', deviceId: 'third-id', label: 'Third Camera'}
      ]);
    const composition = createTMComposition({
      runtime: {Webcam: class {}, loadFromFiles: vi.fn()},
      createFile
    });

    const first = await composition.listCameraDevices();
    expect(first).toEqual([
      {deviceId: 'first-id', label: ''},
      {deviceId: 'second-id', label: 'External Camera'}
    ]);
    expect(Object.isFrozen(first)).toBe(true);
    expect(first.every((device) => Object.isFrozen(device))).toBe(true);
    firstEnumeration[1]!.label = 'Changed externally';
    expect(first[0]!.label).toBe('');

    await expect(composition.listCameraDevices()).resolves.toEqual([
      {deviceId: 'third-id', label: 'Third Camera'}
    ]);
    expect(enumerateDevices).toHaveBeenCalledTimes(2);
    await composition.releaseAll();
  });

  it('validates camera selections and reports unavailable enumeration deterministically', async () => {
    const composition = createTMComposition({
      runtime: {Webcam: class {}, loadFromFiles: vi.fn()},
      createFile
    });
    const invalidSelections = [
      'user',
      '',
      {},
      {deviceId: ''},
      {deviceId: 'camera-id', extra: true},
      {deviceId: 1}
    ];
    for (const selection of invalidSelections) {
      await expect(composition.selectCamera(selection as never)).rejects.toMatchObject({
        code: 'TM-COMPOSITION-011'
      });
    }

    vi.stubGlobal('navigator', {});
    await expect(composition.listCameraDevices()).rejects.toMatchObject({
      code: 'TM-COMPOSITION-012'
    });
    await composition.releaseAll();
  });

  it('distinguishes an explicit device ID from a same-named camera preference', async () => {
    const stage = element();
    const canvas = element('CANVAS');
    const stopTrack = vi.fn();
    const track = {
      kind: 'video',
      label: 'Literal Default Camera',
      getSettings: () => ({deviceId: 'default'}),
      stop: stopTrack
    };
    getUserMedia.mockResolvedValue(asStream(track));
    const webcam = {
      canvas,
      webcam: null,
      setup: vi.fn(async () => undefined),
      play: vi.fn(async () => undefined),
      update: vi.fn()
    };
    const Webcam = vi.fn(function () {
      return webcam;
    });
    vi.mocked(document.querySelector).mockReturnValue(stage);
    const composition = createTMComposition({
      runtime: {Webcam: Webcam as never, loadFromFiles: vi.fn()},
      createFile
    });

    await composition.selectCamera({deviceId: 'default'});
    const firstSelection = composition.getCameraSelection();
    const secondSelection = composition.getCameraSelection();
    expect(firstSelection).toEqual({deviceId: 'default'});
    expect(Object.isFrozen(firstSelection)).toBe(true);
    expect(firstSelection).not.toBe(secondSelection);
    expect(composition.getActiveCamera()).toBeNull();

    await composition.startCamera();
    expect(getUserMedia).toHaveBeenCalledWith({video: {deviceId: {exact: 'default'}}});
    const activeCamera = composition.getActiveCamera();
    expect(activeCamera).toEqual({deviceId: 'default', label: 'Literal Default Camera'});
    expect(Object.isFrozen(activeCamera)).toBe(true);
    await composition.releaseAll();
    expect(stopTrack).toHaveBeenCalledOnce();
  });

  it('switches cameras during recognition without changing model or preview mirroring', async () => {
    const stage = element();
    const createWebcam = () => ({
      canvas: element('CANVAS'),
      webcam: null,
      setup: vi.fn(async () => undefined),
      play: vi.fn(async () => undefined),
      update: vi.fn()
    });
    const firstStop = vi.fn();
    const secondStop = vi.fn();
    const streams = [
      asStream({kind: 'video', label: 'First Camera', getSettings: () => ({deviceId: 'first-id'}), stop: firstStop}),
      asStream({kind: 'video', label: 'Second Camera', getSettings: () => ({deviceId: 'second-id'}), stop: secondStop})
    ];
    getUserMedia.mockImplementation(async () => streams.shift());
    const firstWebcam = createWebcam();
    const secondWebcam = createWebcam();
    const webcams = [firstWebcam, secondWebcam];
    const Webcam = vi.fn(function () {
      return webcams.shift();
    });
    enumerateDevices.mockResolvedValue([
      {kind: 'videoinput', deviceId: 'first-id', label: 'First Camera'},
      {kind: 'videoinput', deviceId: 'second-id', label: 'Second Camera'}
    ]);
    vi.mocked(document.querySelector).mockReturnValue(stage);
    const activeModel = model();
    const composition = createTMComposition({
      runtime: {Webcam: Webcam as never, loadFromFiles: vi.fn(async () => activeModel)},
      createFile
    });
    await composition.registerPoseModel({name: 'Active', files: files()});
    composition.activatePoseModel('Active');
    composition.setPreviewMirroring('unmirrored');
    await composition.startRecognition();

    await composition.selectCamera({deviceId: 'second-id'});

    expect(firstStop).toHaveBeenCalledOnce();
    expect(getUserMedia).toHaveBeenLastCalledWith({video: {deviceId: {exact: 'second-id'}}});
    expect(secondWebcam.canvas.style.transform).toBe('scaleX(-1)');
    expect(composition.isRecognizing()).toBe(true);
    expect(composition.getActivePoseModelName()).toBe('Active');
    expect(composition.getActiveCamera()).toEqual({
      deviceId: 'second-id',
      label: 'Second Camera'
    });
    await composition.releaseAll();
    expect(secondStop).toHaveBeenCalledOnce();
  });

  it('serializes camera selections and keeps the latest successful state after rollback', async () => {
    const stage = element();
    const pendingSetup = deferred<void>();
    const createWebcam = (setup: () => Promise<void> = async () => undefined) => ({
      canvas: element('CANVAS'),
      webcam: null,
      setup: vi.fn(setup),
      play: vi.fn(async () => undefined),
      update: vi.fn()
    });
    // The camera is opened before setup() now, so that is where an unavailable one fails.
    getUserMedia.mockImplementation(async (request: {video?: {deviceId?: {exact: string}}}) => {
      const deviceId = request.video?.deviceId?.exact ?? 'initial-id';
      if (deviceId === 'missing-id') throw new Error('camera unavailable');
      return asStream({kind: 'video', label: deviceId, getSettings: () => ({deviceId}), stop: vi.fn()});
    });
    const initial = createWebcam();
    const selected = createWebcam(() => pendingSetup.promise);
    const failed = createWebcam();
    const rollback = createWebcam();
    const webcams = [initial, selected, failed, rollback];
    const Webcam = vi.fn(function () {
      return webcams.shift();
    });
    vi.mocked(document.querySelector).mockReturnValue(stage);
    const composition = createTMComposition({
      runtime: {Webcam: Webcam as never, loadFromFiles: vi.fn()},
      createFile
    });
    await composition.startCamera();

    const first = composition.selectCamera({deviceId: 'selected-id'});
    const second = composition.selectCamera({deviceId: 'missing-id'});
    await vi.waitFor(() => expect(selected.setup).toHaveBeenCalledOnce());
    expect(Webcam).toHaveBeenCalledTimes(2);
    expect(failed.setup).not.toHaveBeenCalled();

    pendingSetup.resolve(undefined);
    await expect(first).resolves.toBeUndefined();
    await expect(second).rejects.toThrow('camera unavailable');
    // It never got as far as setup(): opening the camera is what failed.
    expect(failed.setup).not.toHaveBeenCalled();
    expect(getUserMedia).toHaveBeenCalledWith({video: {deviceId: {exact: 'missing-id'}}});
    expect(getUserMedia).toHaveBeenLastCalledWith({video: {deviceId: {exact: 'selected-id'}}});
    expect(rollback.setup).toHaveBeenCalledWith();
    expect(composition.getCameraSelection()).toEqual({deviceId: 'selected-id'});
    expect(composition.getActiveCamera()).toEqual({
      deviceId: 'selected-id',
      label: 'selected-id'
    });
    await composition.releaseAll();
  });

  it('fails pending camera selections closed and stops the final stream during release', async () => {
    const stage = element();
    const pendingSetup = deferred<void>();
    const initialTrack = {
      kind: 'video', label: 'Initial', getSettings: () => ({deviceId: 'initial-id'}), stop: vi.fn()
    };
    const selectedTrack = {
      kind: 'video', label: 'Selected', getSettings: () => ({deviceId: 'selected-id'}), stop: vi.fn()
    };
    const initial = {
      canvas: element('CANVAS'),
      webcam: {srcObject: {getVideoTracks: () => [initialTrack], getTracks: () => [initialTrack]}},
      setup: vi.fn(async () => undefined), play: vi.fn(async () => undefined), update: vi.fn()
    };
    const selected = {
      canvas: element('CANVAS'),
      webcam: {srcObject: {getVideoTracks: () => [selectedTrack], getTracks: () => [selectedTrack]}},
      setup: vi.fn(() => pendingSetup.promise), play: vi.fn(async () => undefined), update: vi.fn()
    };
    const webcams = [initial, selected];
    const Webcam = vi.fn(function () {
      return webcams.shift();
    });
    vi.mocked(document.querySelector).mockReturnValue(stage);
    const composition = createTMComposition({
      runtime: {Webcam: Webcam as never, loadFromFiles: vi.fn()},
      createFile
    });
    await composition.startCamera();

    const selecting = composition.selectCamera({deviceId: 'selected-id'});
    const queued = composition.selectCamera('back');
    const selectingResult = selecting.catch((error) => error);
    const queuedResult = queued.catch((error) => error);
    await vi.waitFor(() => expect(selected.setup).toHaveBeenCalledOnce());
    const releasing = composition.releaseAll();
    let releaseCompleted = false;
    void releasing.then(() => {
      releaseCompleted = true;
    });
    await Promise.resolve();
    expect(releaseCompleted).toBe(false);

    pendingSetup.resolve(undefined);
    expect(await selectingResult).toMatchObject({code: 'TM-COMPOSITION-007'});
    expect(await queuedResult).toMatchObject({code: 'TM-COMPOSITION-007'});
    await releasing;
    expect(Webcam).toHaveBeenCalledTimes(2);
    expect(initialTrack.stop).toHaveBeenCalledOnce();
    expect(selectedTrack.stop).toHaveBeenCalledOnce();
    expect(composition.isCameraRunning()).toBe(false);
    await expect(composition.selectCamera('front')).rejects.toMatchObject({
      code: 'TM-COMPOSITION-007'
    });
    await expect(composition.listCameraDevices()).rejects.toMatchObject({
      code: 'TM-COMPOSITION-007'
    });
    expect(() => composition.getCameraSelection()).toThrow(
      expect.objectContaining({code: 'TM-COMPOSITION-007'})
    );
    expect(() => composition.getActiveCamera()).toThrow(
      expect.objectContaining({code: 'TM-COMPOSITION-007'})
    );
  });

  it('keeps class aliases with each model and exposes canonical recognition results', async () => {
    const webcam = {
      canvas: element('CANVAS'),
      webcam: {srcObject: {getTracks: () => []}},
      setup: vi.fn(async () => undefined), play: vi.fn(async () => undefined), update: vi.fn()
    };
    vi.mocked(document.querySelector).mockReturnValue(element());
    const first = model(['Class 1', 'Class 2']);
    first.predict.mockResolvedValue([{className: 'Class 1', probability: 0.2}, {className: 'Class 2', probability: 0.8}]);
    const second = model(['stand', 'jump']);
    const loaded = [first, second];
    const tm = createTMComposition({
      runtime: {Webcam: function () {return webcam;} as never, loadFromFiles: vi.fn(async () => loaded.shift()!)},
      createFile
    });
    await tm.registerPoseModel({name: 'first', files: files(1), classAliases: {stand: ['Class 1'], kime: ['Class 2']}});
    await tm.registerPoseModel({name: 'second', files: files(2)});
    tm.activatePoseModel('first');
    tm.addClassAlias('kime', '決めポーズ');
    await tm.startRecognition();
    animationCallbacks.shift()!();
    await vi.waitFor(() => expect(tm.currentPose()).toBe('kime'));
    expect(tm.confidenceOf('Class 2')).toBe(0.8);
    expect(tm.confidenceOf('決めポーズ')).toBe(0.8);
    expect(() => tm.clearClassAliases()).toThrow(/Stop recognition/);
    tm.stopRecognition();
    tm.activatePoseModel('second');
    await tm.startRecognition();
    animationCallbacks.shift()!();
    await vi.waitFor(() => expect(tm.currentPose()).toBe('jump'));
    expect(tm.confidenceOf('kime')).toBe(0);
    tm.stopRecognition();
    tm.activatePoseModel('first');
    await tm.startRecognition();
    animationCallbacks.shift()!();
    await vi.waitFor(() => expect(tm.currentPose()).toBe('kime'));
    expect(tm.confidenceOf('決めポーズ')).toBe(0.8);
    await tm.releaseAll();
  });

  it('assigns class names by model order even when original names collide, and preserves only noncolliding tails', async () => {
    const webcam = {
      canvas: element('CANVAS'),
      webcam: {srcObject: {getTracks: () => []}},
      setup: vi.fn(async () => undefined), play: vi.fn(async () => undefined), update: vi.fn()
    };
    vi.mocked(document.querySelector).mockReturnValue(element());
    const reversed = model(['kime', 'stand', 'Class 3']);
    reversed.predict.mockResolvedValue([
      {className: 'stand', probability: 0.7},
      {className: 'Class 3', probability: 0.1},
      {className: 'kime', probability: 0.2}
    ]);
    const collision = model(['Class 1', 'Class 2', 'stand']);
    collision.predict.mockResolvedValue([
      {className: 'Class 1', probability: 0.1},
      {className: 'stand', probability: 0.8},
      {className: 'Class 2', probability: 0.2}
    ]);
    const loaded = [reversed, collision];
    const tm = createTMComposition({
      runtime: {Webcam: function () {return webcam;} as never, loadFromFiles: vi.fn(async () => loaded.shift()!)},
      createFile
    });
    expect(await tm.registerPoseModel({name: 'reversed', files: files(1), classOrder: ['stand', 'kime']}))
      .toEqual({name: 'reversed', labels: ['stand', 'kime', 'Class 3']});
    expect(await tm.registerPoseModel({name: 'collision', files: files(2), classOrder: ['stand', 'kime']}))
      .toEqual({name: 'collision', labels: ['stand', 'kime']});
    tm.activatePoseModel('reversed');
    await tm.startRecognition();
    animationCallbacks.shift()!();
    await vi.waitFor(() => expect(tm.currentPose()).toBe('kime'));
    expect(tm.confidenceOf('kime')).toBe(0.7);
    expect(tm.confidenceOf('stand')).toBe(0.2);
    expect(tm.confidenceOf('Class 3')).toBe(0.1);
    tm.stopRecognition();
    tm.activatePoseModel('collision');
    await tm.startRecognition();
    animationCallbacks.shift()!();
    await vi.waitFor(() => expect(tm.currentPose()).toBe('kime'));
    expect(tm.confidenceOf('stand')).toBe(0.1);
    expect(tm.confidenceOf('Class 1')).toBe(0.1);
    expect(tm.confidenceOf('Class 2')).toBe(0.2);
    await tm.releaseAll();
    expect(reversed.model.dispose).toHaveBeenCalledTimes(1);
    expect(collision.posenetModel.dispose).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid classOrder and disposes a model with insufficient metadata classes', async () => {
    const short = model(['Class 1']);
    const loadFromFiles = vi.fn(async () => short);
    const tm = createTMComposition({runtime: {Webcam: class {} as never, loadFromFiles}, createFile});
    const input = {name: 'class-order', files: files(1)};
    await expect(tm.registerPoseModel({...input, classOrder: ['same', 'same']})).rejects.toThrow(/unique/);
    await expect(tm.registerPoseModel({...input, classOrder: ['stand'], classAliases: {}})).rejects.toThrow(/not both/);
    expect(loadFromFiles).not.toHaveBeenCalled();
    await expect(tm.registerPoseModel({...input, classOrder: ['stand', 'kime']})).rejects.toThrow(/enough distinct/);
    expect(short.model.dispose).toHaveBeenCalledTimes(1);
    expect(short.posenetModel.dispose).toHaveBeenCalledTimes(1);
    await tm.releaseAll();
  });

  it('runs recognition only with the active model and releases camera and models once', async () => {
    const stage = element();
    const canvas = element('CANVAS');
    const stopTrack = vi.fn();
    const webcam = {
      canvas,
      webcam: {srcObject: {getTracks: () => [{stop: stopTrack}]}},
      setup: vi.fn(async () => undefined),
      play: vi.fn(async () => undefined),
      update: vi.fn()
    };
    vi.mocked(document.querySelector).mockReturnValue(stage);
    const activeModel = model();
    const otherModel = model(['other']);
    const loaded = [activeModel, otherModel];
    function Webcam() {
      return webcam;
    }
    const composition = createTMComposition({
      runtime: {Webcam: Webcam as never, loadFromFiles: vi.fn(async () => loaded.shift()!)},
      createFile
    });
    await composition.registerPoseModel({name: 'Active', files: files(1)});
    await composition.registerPoseModel({name: 'Other', files: files(2)});
    composition.activatePoseModel('Active');
    await composition.startRecognition();
    expect(composition.isRecognizing()).toBe(true);
    expect(composition.isCameraRunning()).toBe(true);
    expect(appendScript).not.toHaveBeenCalled();
    expect(animationCallbacks).toHaveLength(1);
    animationCallbacks.shift()!();
    await vi.waitFor(() => expect(composition.currentPose()).toBe('jump'));
    expect(composition.confidence()).toBe(0.8);
    expect(composition.confidenceOf('stand')).toBe(0.2);
    expect(activeModel.predict).toHaveBeenCalledOnce();
    expect(otherModel.predict).not.toHaveBeenCalled();

    await composition.releasePoseModel('Active');
    expect(composition.isRecognizing()).toBe(false);
    expect(composition.isCameraRunning()).toBe(true);
    expect(stopTrack).not.toHaveBeenCalled();
    expect(activeModel.model.dispose).toHaveBeenCalledOnce();
    expect(activeModel.posenetModel.dispose).toHaveBeenCalledOnce();
    expect(activeModel.dispose).not.toHaveBeenCalled();
    expect(otherModel.model.dispose).not.toHaveBeenCalled();
    expect(otherModel.posenetModel.dispose).not.toHaveBeenCalled();

    await composition.releaseAll();
    await composition.releaseAll();
    expect(composition.isRecognizing()).toBe(false);
    expect(composition.isCameraRunning()).toBe(false);
    expect(stopTrack).toHaveBeenCalledOnce();
    expect(activeModel.model.dispose).toHaveBeenCalledOnce();
    expect(activeModel.posenetModel.dispose).toHaveBeenCalledOnce();
    expect(otherModel.model.dispose).toHaveBeenCalledOnce();
    expect(otherModel.posenetModel.dispose).toHaveBeenCalledOnce();
    expect(otherModel.dispose).not.toHaveBeenCalled();
  });

  it('preserves the camera when switching active models before releasing the old model', async () => {
    const stage = element();
    const canvas = element('CANVAS');
    const stopTrack = vi.fn();
    const webcam = {
      canvas,
      webcam: {srcObject: {getTracks: () => [{stop: stopTrack}]}},
      setup: vi.fn(async () => undefined),
      play: vi.fn(async () => undefined),
      update: vi.fn()
    };
    vi.mocked(document.querySelector).mockReturnValue(stage);
    const oldModel = model(['old']);
    const newModel = model(['new']);
    const oldEstimate = deferred<{posenetOutput: Float32Array}>();
    oldModel.estimatePose.mockImplementation(() => oldEstimate.promise);
    const loaded = [oldModel, newModel];
    function Webcam() {
      return webcam;
    }
    const composition = createTMComposition({
      runtime: {Webcam: Webcam as never, loadFromFiles: vi.fn(async () => loaded.shift()!)},
      createFile
    });
    await composition.registerPoseModel({name: 'Old', files: files(1)});
    await composition.registerPoseModel({name: 'New', files: files(2)});
    composition.activatePoseModel('Old');
    await composition.startRecognition();
    animationCallbacks.shift()!();
    await vi.waitFor(() => expect(oldModel.estimatePose).toHaveBeenCalledOnce());
    composition.stopRecognition();
    composition.activatePoseModel('New');
    let oldReleaseCompleted = false;
    const oldRelease = composition.releasePoseModel('Old').then(() => {
      oldReleaseCompleted = true;
    });
    await Promise.resolve();

    expect(oldReleaseCompleted).toBe(false);
    expect(oldModel.model.dispose).not.toHaveBeenCalled();
    oldEstimate.resolve({posenetOutput: new Float32Array([1])});
    await oldRelease;

    expect(composition.isCameraRunning()).toBe(true);
    expect(composition.getActivePoseModelName()).toBe('New');
    expect(stopTrack).not.toHaveBeenCalled();
    expect(oldModel.predict).toHaveBeenCalledOnce();
    expect(newModel.predict).not.toHaveBeenCalled();
    expect(oldModel.model.dispose).toHaveBeenCalledOnce();
    expect(oldModel.posenetModel.dispose).toHaveBeenCalledOnce();

    expect(animationCallbacks).toHaveLength(1);
    await composition.startRecognition();
    animationCallbacks.shift()!();
    await vi.waitFor(() => expect(newModel.predict).toHaveBeenCalledOnce());

    await composition.releasePoseModel('New');
    expect(composition.isCameraRunning()).toBe(true);
    expect(stopTrack).not.toHaveBeenCalled();
    expect(newModel.model.dispose).toHaveBeenCalledOnce();
    expect(newModel.posenetModel.dispose).toHaveBeenCalledOnce();

    await composition.releaseAll();
    expect(composition.isCameraRunning()).toBe(false);
    expect(stopTrack).toHaveBeenCalledOnce();
  });

  it('configures and publishes accumulated pose changes without score-only duplicates', async () => {
    const stage = element();
    const canvas = element('CANVAS');
    const webcam = {
      canvas,
      webcam: {srcObject: {getTracks: () => []}},
      setup: vi.fn(async () => undefined),
      play: vi.fn(async () => undefined),
      update: vi.fn()
    };
    vi.mocked(document.querySelector).mockReturnValue(stage);
    const predictions = [
      [
        {className: 'stand', probability: 0},
        {className: 'jump', probability: 1}
      ],
      [
        {className: 'stand', probability: 0},
        {className: 'jump', probability: 1}
      ],
      [
        {className: 'stand', probability: 1},
        {className: 'jump', probability: 0}
      ]
    ];
    const loaded = model();
    loaded.predict.mockImplementation(async () => predictions.shift() ?? []);
    function Webcam() {
      return webcam;
    }
    let now = 0;
    vi.stubGlobal('performance', {now: () => now});
    const composition = createTMComposition({
      runtime: {Webcam: Webcam as never, loadFromFiles: vi.fn(async () => loaded)},
      createFile
    });
    composition.configureAccumulatedPose({
      accumulationPerSecond: 1,
      decayPerSecond: 0,
      scoreThreshold: 1
    });
    const events: Array<Record<string, unknown>> = [];
    const unsubscribe = composition.subscribeAccumulatedPose((event) => events.push(event));
    await composition.registerPoseModel({name: 'Active', files: files(1)});
    composition.activatePoseModel('Active');
    await composition.startRecognition();

    for (const timestamp of [1000, 2000, 3000]) {
      now = timestamp;
      animationCallbacks.shift()!();
      await vi.waitFor(() => expect(loaded.predict).toHaveBeenCalledTimes(timestamp / 1000));
    }

    expect(events.map(({poseName}) => poseName)).toEqual(['jump', 'stand']);
    expect(events.every((event) => Object.isFrozen(event))).toBe(true);
    expect(composition.accumulatedPose()).toBe('stand');
    expect(composition.accumulatedScore()).toBe(1);
    expect(composition.accumulatedScoreOf('stand')).toBe(1);
    composition.resetAccumulatedPose();
    expect(events.map(({poseName}) => poseName)).toEqual(['jump', 'stand', '']);
    unsubscribe();
    unsubscribe();
    await composition.releaseAll();
    expect(document.removeEventListener).toHaveBeenCalledWith(
      'visibilitychange',
      expect.any(Function)
    );
  });

  it('validates accumulated pose contracts and releases subscribers as a final operation', async () => {
    const composition = createTMComposition({
      runtime: {Webcam: class {}, loadFromFiles: vi.fn()},
      createFile
    });
    const invalid = [
      {},
      {accumulationPerSecond: -1, decayPerSecond: 0.9, scoreThreshold: 0},
      {accumulationPerSecond: 1, decayPerSecond: 2, scoreThreshold: 0},
      {accumulationPerSecond: 1, decayPerSecond: 0.9, scoreThreshold: Number.NaN},
      {accumulationPerSecond: 1, decayPerSecond: 0.9, scoreThreshold: 0, extra: true}
    ];
    for (const value of invalid) {
      expect(() => composition.configureAccumulatedPose(value as never)).toThrow();
    }
    expect(() => composition.subscribeAccumulatedPose(null as never)).toThrow(/listener/u);
    const listener = vi.fn();
    composition.subscribeAccumulatedPose(listener);

    await composition.releaseAll();
    await composition.releaseAll();
    expect(() =>
      composition.configureAccumulatedPose({
        accumulationPerSecond: 1,
        decayPerSecond: 0.9,
        scoreThreshold: 0
      })
    ).toThrow(/released/u);
    expect(() => composition.resetAccumulatedPose()).toThrow(/released/u);
    expect(() => composition.subscribeAccumulatedPose(listener)).toThrow(/released/u);
    await expect(composition.registerPoseModel({name: 'Later', files: files()})).rejects.toThrow(
      /released/u
    );
    expect(composition.accumulatedPose()).toBe('');
    expect(composition.isRecognizing()).toBe(false);
  });

  it('isolates accumulated scores and listeners between composition instances', async () => {
    const stage = element();
    vi.mocked(document.querySelector).mockReturnValue(stage);
    const firstModel = model();
    const secondModel = model();
    firstModel.predict.mockResolvedValue([
      {className: 'jump', probability: 1},
      {className: 'stand', probability: 0}
    ]);
    secondModel.predict.mockResolvedValue([
      {className: 'jump', probability: 0},
      {className: 'stand', probability: 1}
    ]);
    const webcams = [firstModel, secondModel].map(() => ({
      canvas: element('CANVAS'),
      webcam: {srcObject: {getTracks: () => []}},
      setup: vi.fn(async () => undefined),
      play: vi.fn(async () => undefined),
      update: vi.fn()
    }));
    let webcamIndex = 0;
    function Webcam() {
      return webcams[webcamIndex++]!;
    }
    let now = 0;
    vi.stubGlobal('performance', {now: () => now});
    const first = createTMComposition({
      runtime: {Webcam: Webcam as never, loadFromFiles: vi.fn(async () => firstModel)},
      createFile
    });
    const second = createTMComposition({
      runtime: {Webcam: Webcam as never, loadFromFiles: vi.fn(async () => secondModel)},
      createFile
    });
    for (const composition of [first, second]) {
      composition.configureAccumulatedPose({
        accumulationPerSecond: 1,
        decayPerSecond: 1,
        scoreThreshold: 1
      });
      await composition.registerPoseModel({name: 'Shared', files: files()});
      composition.activatePoseModel('Shared');
    }
    const firstListener = vi.fn();
    const secondListener = vi.fn();
    first.subscribeAccumulatedPose(firstListener);
    second.subscribeAccumulatedPose(secondListener);
    await first.startRecognition();
    await second.startRecognition();

    now = 1000;
    for (const callback of animationCallbacks.splice(0)) callback();
    await vi.waitFor(() => {
      expect(firstModel.predict).toHaveBeenCalledOnce();
      expect(secondModel.predict).toHaveBeenCalledOnce();
    });

    expect(first.accumulatedPose()).toBe('jump');
    expect(second.accumulatedPose()).toBe('stand');
    expect(firstListener).toHaveBeenCalledOnce();
    expect(secondListener).toHaveBeenCalledOnce();
    first.resetAccumulatedPose();
    expect(first.accumulatedPose()).toBe('');
    expect(second.accumulatedPose()).toBe('stand');
    expect(firstListener).toHaveBeenCalledTimes(2);
    expect(secondListener).toHaveBeenCalledOnce();

    await first.releaseAll();
    await second.releaseAll();
  });

  it('constructs and configures the composition without global Scratch', async () => {
    vi.unstubAllGlobals();
    const composition = createTMComposition({
      runtime: {Webcam: class {}, loadFromFiles: vi.fn()},
      createFile
    });
    composition.configureAccumulatedPose({
      accumulationPerSecond: 1,
      decayPerSecond: 0.9,
      scoreThreshold: 0
    });
    const unsubscribe = composition.subscribeAccumulatedPose(() => undefined);
    unsubscribe();
    await composition.releaseAll();
  });
});

describe('TM composition compute backend', () => {
  function computeController(backend = 'webgpu') {
    let selection: unknown = null;
    const select = vi.fn(async (mode?: unknown) => {
      selection = {
        mode: mode === undefined ? 'auto' : String(mode),
        backend,
        requested: null,
        fallback: false,
        attempts: []
      };
      return selection;
    });
    return {select, getSelection: () => selection, getBackend: () => backend};
  }

  it('settles the backend before the first model allocates tensors', async () => {
    const order: string[] = [];
    const compute = computeController('wasm');
    compute.select.mockImplementation(async () => {
      order.push('select');
      return {mode: 'auto', backend: 'wasm', requested: null, fallback: false, attempts: []};
    });
    const composition = createTMComposition({
      runtime: {
        Webcam: class {},
        loadFromFiles: vi.fn(async () => {
          order.push('load');
          return model();
        })
      },
      createFile,
      compute: compute as never
    });

    await composition.registerPoseModel({name: 'pose', files: files()});

    expect(order).toEqual(['select', 'load']);
    expect(composition.getComputeBackend()).toMatchObject({backend: 'wasm'});
  });

  it('refuses a backend switch while registered models hold tensors', async () => {
    const composition = createTMComposition({
      runtime: {Webcam: class {}, loadFromFiles: vi.fn(async () => model())},
      createFile,
      compute: computeController() as never
    });
    await composition.registerPoseModel({name: 'pose', files: files()});

    await expect(composition.selectComputeBackend('wasm')).rejects.toMatchObject({
      code: 'TM-COMPOSITION-018'
    });

    await composition.releasePoseModel('pose');
    await expect(composition.selectComputeBackend('wasm')).resolves.toMatchObject({
      backend: 'webgpu'
    });
  });

  it('rejects an unknown compute mode and a missing controller', async () => {
    const withoutCompute = createTMComposition({
      runtime: {Webcam: class {}, loadFromFiles: vi.fn(async () => model())},
      createFile
    });

    await expect(withoutCompute.selectComputeBackend('wasm')).rejects.toMatchObject({
      code: 'TM-COMPOSITION-017'
    });
    expect(withoutCompute.getComputeBackend()).toBeNull();
    expect(() =>
      createTMComposition({
        runtime: {Webcam: class {}, loadFromFiles: vi.fn()},
        computeMode: 'quantum' as never
      })
    ).toThrow(/Unknown compute mode/u);
    expect(() =>
      createTMComposition({
        runtime: {Webcam: class {}, loadFromFiles: vi.fn()},
        compute: {} as never
      })
    ).toThrow(/compute controller/u);
  });

  it('keeps the requested mode from creation', async () => {
    const compute = computeController('wasm');
    const composition = createTMComposition({
      runtime: {Webcam: class {}, loadFromFiles: vi.fn(async () => model())},
      createFile,
      compute: compute as never,
      computeMode: 'wasm'
    });

    await composition.registerPoseModel({name: 'pose', files: files()});

    expect(compute.select).toHaveBeenCalledWith('wasm');
  });
});
