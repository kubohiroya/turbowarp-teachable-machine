import {afterEach, describe, expect, it, vi} from 'vitest';
import definitions from '../src/block-definitions.json';
import {TMExtension} from '../src/extension.js';
import {PALETTE} from '../src/palette.js';

type Shown = {opcode?: string; blockType: string; text: string; hideFromPalette?: boolean};
const all = definitions.blocks.map(({opcode}) => opcode).sort();
const refreshBlocks = vi.fn(() => Promise.resolve());
const host = (language = 'en') => vi.stubGlobal('Scratch', {
  BlockType: {COMMAND: 'command', REPORTER: 'reporter', BOOLEAN: 'Boolean', HAT: 'hat', LABEL: 'label', BUTTON: 'button'},
  ArgumentType: {STRING: 'string', NUMBER: 'number', BOOLEAN: 'Boolean'},
  translate: Object.assign((text: string) => text, {language}),
  vm: {extensionManager: {refreshBlocks}}
});
const read = (extension: TMExtension) => extension.getInfo().blocks as Shown[];
const shown = (blocks: Shown[]) => blocks.filter((block) => block.opcode && !block.hideFromPalette).map(({opcode}) => opcode);
const declared = (blocks: Shown[]) => blocks.flatMap(({opcode}) => opcode ? [opcode] : []).sort();
const labels = (blocks: Shown[]) => blocks.filter(({blockType}) => blockType === 'label').map(({text}) => text);

describe('palette', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('puts every block in exactly one section', () => {
    expect(PALETTE.flatMap(({opcodes}) => opcodes).sort()).toEqual(all);
  });

  it('shows the common blocks first and still declares the others for saved projects', () => {
    host('ja');
    const blocks = read(new TMExtension());
    expect(shown(blocks)).toHaveLength(15);
    expect(declared(blocks)).toEqual(all);
    expect(labels(blocks)).toEqual(['準備する', '認識する', 'カメラの映像', 'うまくいかないとき']);
  });

  it('shows all of them after the button is pressed, and hides them again', () => {
    host();
    const extension = new TMExtension();
    extension.toggleMoreBlocks();
    expect(refreshBlocks).toHaveBeenCalledWith('kubohiroyatm');
    expect([...shown(read(extension))].sort()).toEqual(all);
    expect(labels(read(extension))).toHaveLength(PALETTE.length);
    extension.toggleMoreBlocks();
    expect(shown(read(extension))).toHaveLength(15);
  });

  it('leaves out the heading of a feature that is off', () => {
    host();
    const extension = new TMExtension({poseOverlay: false});
    extension.toggleMoreBlocks();
    expect(labels(read(extension))).not.toContain('Pose skeleton');
    expect(declared(read(extension))).not.toContain('setPoseJointStyle');
  });
});
