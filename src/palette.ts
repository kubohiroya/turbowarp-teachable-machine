/** What the palette shows, in order. */
export interface PaletteSection {
  label: string;
  labelJa: string;
  opcodes: readonly string[];
  /** Shown after the button for more blocks is pressed. */
  more?: boolean;
}

export const PALETTE: readonly PaletteSection[] = [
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
];

type Block = Record<string, unknown> & {opcode?: string};

interface PaletteHost {
  BlockType: Record<string, string>;
  translate: {(text: string): string; readonly language?: string};
}

/**
 * The blocks under headings, with the less common ones behind a button. `blocks` are those this extension
 * offers. One that is not shown is still declared, as a hidden one, because the VM learns the blocks of saved
 * projects from this list.
 */
export function paletteBlocks(scratch: PaletteHost, showsMore: boolean, blocks: readonly Block[]): Block[] {
  const {LABEL, BUTTON} = scratch.BlockType;
  const japanese = /^ja(?:-|$)/iu.test(scratch.translate.language ?? '');
  const text = (en: string, ja: string): string => (japanese ? ja : scratch.translate(en));
  const inSection = ({opcodes}: PaletteSection): Block[] =>
    opcodes.flatMap((opcode) => blocks.filter((block) => block.opcode === opcode));
  const sections = (more: boolean) => PALETTE.filter((section) => Boolean(section.more) === more);
  const list = (more: boolean): Block[] => sections(more).flatMap((section) => {
    const members = inSection(section);
    return members.length === 0 ? []
      : [...(LABEL ? [{blockType: LABEL, text: text(section.label, section.labelJa)}] : []), ...members];
  });
  // A host without buttons could never open the rest, so it shows everything.
  if (!BUTTON) return [...list(false), ...list(true)];
  const button = {
    blockType: BUTTON,
    func: 'toggleMoreBlocks',
    text: showsMore ? text('Hide more blocks', '詳しいブロックを隠す') : text('Show more blocks', '詳しいブロックを表示')
  };
  return [
    ...list(false),
    button,
    ...(showsMore ? list(true) : sections(true).flatMap(inSection).map((block) => ({...block, hideFromPalette: true})))
  ];
}
