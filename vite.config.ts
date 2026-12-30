import {normalizeBundleIndentation} from './vite-indent-plugin.js';
import {configDefaults, defineConfig} from 'vitest/config';
import {extensionManifestPlugin} from '@kubohiroya/turbowarp-extension-manifest';
import {extensionDistributionPlugin} from '@kubohiroya/turbowarp-extension-manifest/distribution-plugin';
import {turboWarpExtension} from '@kubohiroya/vite-plugin-turbowarp-extension';
import packageJson from './package.json' with {type: 'json'};
import definitions from './src/block-definitions.json' with {type: 'json'};
import {extensionConfig} from './src/config.js';
import {packageMetadataDefine} from './package-metadata.config.js';

export default defineConfig({
  define: packageMetadataDefine,
  plugins: [
    normalizeBundleIndentation(),
    turboWarpExtension({
      id: extensionConfig.id,
      name: extensionConfig.name,
      description: extensionConfig.description,
      author: extensionConfig.author,
      license: extensionConfig.license,
      package: packageJson,
      fileName: `${extensionConfig.slug}.js`
    }),
    extensionManifestPlugin({
      id: extensionConfig.id,
      definitions
    }),
    // An editor checks this file before it moves a project to another version.
    extensionDistributionPlugin({packageMetadata: packageJson, settings: extensionConfig})
  ],
  test: {
    // Tool artifacts, not this project's tests. `.claude/worktrees/<name>` holds a whole second
    // checkout of this repository, so the default globs sweep up its `tests/` as well and report
    // both trees as one run -- a doubled count, and a failure in either tree looking like a
    // failure of the other. Excluded here rather than left to each developer's setup, for the
    // same reason `.gitignore` lists it.
    exclude: [...configDefaults.exclude, '**/.claude/**']
  }
});
