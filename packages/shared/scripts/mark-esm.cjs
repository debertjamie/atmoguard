// dist/esm berisi ESM di dalam paket "type": "commonjs"; tandai foldernya sebagai module.
require("node:fs").writeFileSync(
  require("node:path").join(__dirname, "..", "dist", "esm", "package.json"),
  '{ "type": "module", "sideEffects": false }\n',
);
