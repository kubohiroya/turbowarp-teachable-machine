export type ClassAliases = Readonly<Record<string, ReadonlyArray<string>>>;
export declare class ClassAliasMap {
    private readonly aliases;
    constructor(input?: ClassAliases);
    resolve(name: string): string;
    get empty(): boolean;
    toConfig(): ClassAliases;
    add(canonical: string, alias: string): ClassAliasMap;
    remove(canonical: string, alias: string): ClassAliasMap;
    equals(other: ClassAliasMap): boolean;
    validateLabels(labels: ReadonlyArray<string>): void;
}
