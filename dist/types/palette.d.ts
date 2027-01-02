/** What the palette shows, in order. */
export interface PaletteSection {
    label: string;
    labelJa: string;
    opcodes: readonly string[];
    /** Shown after the button for more blocks is pressed. */
    more?: boolean;
}
export declare const PALETTE: readonly PaletteSection[];
type Block = Record<string, unknown> & {
    opcode?: string;
};
interface PaletteHost {
    BlockType: Record<string, string>;
    translate: {
        (text: string): string;
        readonly language?: string;
    };
}
/**
 * The blocks under headings, with the less common ones behind a button. `blocks` are those this extension
 * offers. One that is not shown is still declared, as a hidden one, because the VM learns the blocks of saved
 * projects from this list.
 */
export declare function paletteBlocks(scratch: PaletteHost, showsMore: boolean, blocks: readonly Block[]): Block[];
export {};
