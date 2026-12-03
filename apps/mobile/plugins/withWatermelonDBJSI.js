/**
 * Config plugin que enlaza el módulo JSI nativo de WatermelonDB en Android
 * (native/android-jsi). Es idempotente: se puede aplicar varias veces sobre el
 * mismo proyecto nativo sin duplicar cambios.
 *
 * - settings.gradle: incluye el subproyecto :watermelondb-jsi.
 * - app/build.gradle: agrega la dependencia al subproyecto.
 * - gradle.properties: pickFirst de libc++_shared.so para evitar el choque con otras libs nativas.
 * - MainApplication.kt: registra WatermelonDBJSIPackage, que expone WMDatabaseJSIBridge.install().
 */
const {
  withSettingsGradle,
  withAppBuildGradle,
  withGradleProperties,
  withMainApplication,
} = require('@expo/config-plugins');

const SETTINGS_MARKER = ":watermelondb-jsi";
const SETTINGS_BLOCK = `
include ':watermelondb-jsi'
project(':watermelondb-jsi').projectDir =
    new File(["node", "--print", "require.resolve('@nozbe/watermelondb/package.json')"].execute(null, rootDir).text.trim(), "../native/android-jsi")
`;

const DEPENDENCY_LINE = "implementation project(':watermelondb-jsi')";
const DEPENDENCY_ANCHOR = 'implementation("com.facebook.react:react-android")';

const PICK_FIRST_KEY = 'android.packagingOptions.pickFirsts';
const PICK_FIRST_VALUE = '**/libc++_shared.so';

const PACKAGE_IMPORT = 'import com.nozbe.watermelondb.jsi.WatermelonDBJSIPackage';
const PACKAGE_REGISTRATION = 'packages.add(WatermelonDBJSIPackage())';
const PACKAGES_ANCHOR = 'val packages = PackageList(this).packages';
const IMPORT_ANCHOR = 'import com.facebook.react.PackageList';

function withSettings(config) {
  return withSettingsGradle(config, (mod) => {
    if (!mod.modResults.contents.includes(SETTINGS_MARKER)) {
      mod.modResults.contents += SETTINGS_BLOCK;
    }
    return mod;
  });
}

function withDependency(config) {
  return withAppBuildGradle(config, (mod) => {
    const contents = mod.modResults.contents;
    if (!contents.includes(DEPENDENCY_LINE)) {
      if (!contents.includes(DEPENDENCY_ANCHOR)) {
        throw new Error('withWatermelonDBJSI: no se encontró el ancla de dependencias en app/build.gradle');
      }
      mod.modResults.contents = contents.replace(
        DEPENDENCY_ANCHOR,
        `${DEPENDENCY_ANCHOR}\n    ${DEPENDENCY_LINE}`,
      );
    }
    return mod;
  });
}

function withPickFirst(config) {
  return withGradleProperties(config, (mod) => {
    const items = mod.modResults;
    const existing = items.find((item) => item.type === 'property' && item.key === PICK_FIRST_KEY);
    if (!existing) {
      items.push({ type: 'property', key: PICK_FIRST_KEY, value: PICK_FIRST_VALUE });
    } else if (!existing.value.split(',').includes(PICK_FIRST_VALUE)) {
      existing.value = `${existing.value},${PICK_FIRST_VALUE}`;
    }
    return mod;
  });
}

function withPackage(config) {
  return withMainApplication(config, (mod) => {
    let contents = mod.modResults.contents;
    if (!contents.includes(PACKAGE_REGISTRATION)) {
      if (!contents.includes(PACKAGES_ANCHOR) || !contents.includes(IMPORT_ANCHOR)) {
        throw new Error('withWatermelonDBJSI: no se encontraron los anclajes en MainApplication.kt');
      }
      contents = contents.replace(IMPORT_ANCHOR, `${IMPORT_ANCHOR}\n${PACKAGE_IMPORT}`);
      contents = contents.replace(
        PACKAGES_ANCHOR,
        `${PACKAGES_ANCHOR}\n            ${PACKAGE_REGISTRATION}`,
      );
      mod.modResults.contents = contents;
    }
    return mod;
  });
}

module.exports = function withWatermelonDBJSI(config) {
  config = withSettings(config);
  config = withDependency(config);
  config = withPickFirst(config);
  config = withPackage(config);
  return config;
};
