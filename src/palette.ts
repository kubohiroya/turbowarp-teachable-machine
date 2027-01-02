import type {PaletteSection} from '@kubohiroya/turbowarp-runtime-adapter/palette';

/** What the palette shows, in order. `satisfies` keeps the bundled package out of the published types. */
export const PALETTE = [
  {
    label: 'Prepare',
    labelJa: '準備する',
    opcodes: ['setRecognitionMode', 'setModelURL', 'loadModel', 'startCamera', 'stopCamera']
  },
  {
    label: 'Recognize',
    labelJa: '認識する',
    opcodes: [
      'startRecognition', 'stopRecognition', 'currentPoseReporter', 'scoreReporter', 'poseScoreReporter', 'isPose'
    ]
  },
  {
    label: 'Camera picture',
    labelJa: 'カメラの映像',
    opcodes: ['showPreview', 'hidePreview', 'setPreviewOpacity']
  },
  {
    label: 'When something goes wrong',
    labelJa: 'うまくいかないとき',
    opcodes: ['lastErrorReporter']
  },
  {
    label: 'Check the state',
    labelJa: '状態を調べる',
    more: true,
    opcodes: [
      'isModelLoaded', 'isCameraRunning', 'isRecognizing', 'isPreviewVisible', 'isPoseWithThreshold',
      'recognitionModeReporter'
    ]
  },
  {
    label: 'Choose a camera',
    labelJa: 'カメラを選ぶ',
    more: true,
    opcodes: [
      'refreshCameraList', 'setCameraSelection', 'cameraCountReporter', 'cameraDeviceIdReporter',
      'cameraDeviceNameReporter'
    ]
  },
  {
    label: 'Position and mirroring',
    labelJa: '映像の位置と左右反転',
    more: true,
    opcodes: [
      'setPreviewPosition', 'setPreviewMirroring', 'previewMirroringReporter', 'setRecognitionMirroring',
      'recognitionMirroringReporter'
    ]
  },
  {
    label: 'Pose skeleton',
    labelJa: '骨格の表示',
    more: true,
    opcodes: [
      'setPoseOverlayVisibility', 'isPoseOverlayVisible', 'setPoseJointStyle', 'setPoseBoneStyle',
      'setPoseOverlayMinimumConfidence', 'setPoseConfidenceScaling'
    ]
  },
  {
    label: 'Accumulated pose',
    labelJa: 'ポーズの累積判定',
    more: true,
    opcodes: [
      'setAccumulatedPoseParameters', 'setAccumulatedPoseThreshold', 'resetAccumulatedPose',
      'accumulatedPoseReporter', 'accumulatedScoreReporter', 'accumulatedPoseScoreReporter'
    ]
  },
  {
    label: 'Other names for labels',
    labelJa: 'ラベルの別名',
    more: true,
    opcodes: ['addClassAlias', 'removeClassAlias', 'clearClassAliases']
  },
  {
    label: 'Speed and version',
    labelJa: '計算方法・所要時間・版',
    more: true,
    opcodes: [
      'setComputeMode', 'computeModeReporter', 'computeBackendReporter', 'cameraMsReporter', 'modelLoadMsReporter',
      'firstRecognitionMsReporter', 'versionReporter'
    ]
  }
] satisfies readonly PaletteSection[];
