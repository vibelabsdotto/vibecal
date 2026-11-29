/**
 * Jest transformer for ESM-only dependencies (better-auth and its deps ship
 * .mjs only). esbuild converts them to CommonJS, and literal dynamic imports
 * become lazy requires because Jest's CommonJS runtime cannot run import()
 * without --experimental-vm-modules.
 */
const esbuild = require('esbuild');

module.exports = {
  process(sourceText, sourcePath) {
    const { code, warnings } = esbuild.transformSync(sourceText, {
      loader: 'js',
      format: 'cjs',
      target: 'node22',
      sourcefile: sourcePath,
    });
    for (const warning of warnings) {
      console.warn(`[esbuild-transformer] ${sourcePath}: ${warning.text}`);
    }
    const rewritten = code.replace(
      /\bimport\(\s*(?:\/\*[^*]*\*\/\s*)*(['"])([^'"\n]+)\1\s*\)/g,
      (_match, quote, specifier) =>
        `Promise.resolve().then(() => require(${quote}${specifier}${quote}))`,
    );
    return { code: rewritten };
  },
};
