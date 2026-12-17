const { withAppBuildGradle } = require('expo/config-plugins');

/**
 * Ensures CMake hashes Ninja object paths on Windows so New Architecture
 * codegen targets (e.g. react-native-safe-area-context) stay below the 260-char MAX_PATH limit.
 */
module.exports = function withWindowsCmakePathFix(config) {
  return withAppBuildGradle(config, (mod) => {
    const contents = mod.modResults.contents;
    if (!contents.includes('CMAKE_OBJECT_PATH_MAX')) {
      mod.modResults.contents = contents.replace(
        /versionName\s+"[^"]+"/,
        (match) =>
          `${match}\n\n        externalNativeBuild {\n            cmake {\n                arguments "-DCMAKE_OBJECT_PATH_MAX=240"\n            }\n        }`
      );
    }
    return mod;
  });
};
