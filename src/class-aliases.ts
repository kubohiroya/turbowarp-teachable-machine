// A group has exactly one canonical name; aliases never form chains or merge model classes.
export type ClassAliases = Readonly<Record<string, ReadonlyArray<string>>>;

function requireLabel(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('TM: Class names and aliases must be non-empty strings.');
  }
  return value;
}

export class ClassAliasMap {
  private readonly aliases = new Map<string, string>();

  constructor(input: ClassAliases = {}) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new Error('TM: Class aliases must be an object.');
    }
    const names = new Set(Object.keys(input).map(requireLabel));
    for (const [canonical, aliases] of Object.entries(input)) {
      if (!Array.isArray(aliases)) throw new Error('TM: Class aliases must be arrays.');
      for (const candidate of aliases) {
        const alias = requireLabel(candidate);
        if (alias === canonical) continue;
        if (names.has(alias) || (this.aliases.has(alias) && this.aliases.get(alias) !== canonical)) {
          throw new Error('TM: Conflicting class alias: ' + alias);
        }
        this.aliases.set(alias, canonical);
      }
    }
  }

  resolve(name: string): string { return this.aliases.get(name) ?? name; }
  get empty(): boolean { return this.aliases.size === 0; }

  toConfig(): ClassAliases {
    const groups = new Map<string, string[]>();
    for (const [alias, canonical] of this.aliases) {
      if (!groups.has(canonical)) groups.set(canonical, []);
      groups.get(canonical)!.push(alias);
    }
    return Object.fromEntries([...groups].map(([canonical, aliases]) => [canonical, [...aliases]]));
  }

  add(canonical: string, alias: string): ClassAliasMap {
    requireLabel(canonical);
    requireLabel(alias);
    const config = this.toConfig();
    return new ClassAliasMap({
      ...config,
      [canonical]: [...(Object.hasOwn(config, canonical) ? config[canonical]! : []), alias]
    });
  }

  remove(canonical: string, alias: string): ClassAliasMap {
    requireLabel(canonical);
    requireLabel(alias);
    return new ClassAliasMap(Object.fromEntries(
      Object.entries(this.toConfig()).map(([name, aliases]) => [
        name, name === canonical ? aliases.filter(value => value !== alias) : aliases
      ])
    ));
  }

  equals(other: ClassAliasMap): boolean {
    return this.aliases.size === other.aliases.size &&
      [...this.aliases].every(([alias, canonical]) => other.aliases.get(alias) === canonical);
  }

  validateLabels(labels: ReadonlyArray<string>): void {
    if (this.empty) return;
    const seen = new Map<string, string>();
    for (const raw of labels) {
      const canonical = this.resolve(raw);
      if (seen.has(canonical) && seen.get(canonical) !== raw) {
        throw new Error('TM: Multiple model classes resolve to the same class: ' + canonical);
      }
      seen.set(canonical, raw);
    }
  }
}
