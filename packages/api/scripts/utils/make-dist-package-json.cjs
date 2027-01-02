const pkgJson = require(process.env['PKG_JSON_PATH'] || '../../package.json');

function processExportMap(m) {
  for (const key in m) {
    const value = m[key];
    if (typeof value === 'string') m[key] = value.replace(/^\.\/dist\//, './');
    else processExportMap(value);
  }
}
processExportMap(pkgJson.exports);

for (const key of ['types', 'main', 'module']) {
  if (typeof pkgJson[key] === 'string') pkgJson[key] = pkgJson[key].replace(/^(\.\/)?dist\//, './');
}

// The SDK publishes from dist with npm, which cannot resolve workspace ranges.
pkgJson.dependencies['@limrun/device-keys'] = '^' + require('../../../device-keys/package.json').version;
delete pkgJson.devDependencies;
delete pkgJson.publishConfig.directory;
delete pkgJson.scripts.prepack;
delete pkgJson.scripts.prepublishOnly;

console.log(JSON.stringify(pkgJson, null, 2));
