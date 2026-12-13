const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const projectRoot = __dirname;
const mapPackage = path.resolve(projectRoot, "../packages/map");

const config = getDefaultConfig(projectRoot);

// The shared map module lives next to the Expo app so the dashboard and the
// WebView use one copy. Metro only resolves files inside the app unless they
// are listed here. Node modules are resolved from the app, not by walking up
// from packages/map (that walk never enters mobile/node_modules).
config.watchFolders = [...(config.watchFolders ?? []), mapPackage];

const appOrigin = path.join(projectRoot, "package.json");
config.resolver.resolveRequest = (context, moduleName, platform) => {
  // packages/map sits outside the app. Walk node_modules from the app so
  // react-native resolves, and leave every other import on Metro's defaults.
  if (
    context.originModulePath.startsWith(mapPackage + path.sep) &&
    !moduleName.startsWith(".") &&
    !path.isAbsolute(moduleName)
  ) {
    return context.resolveRequest(
      { ...context, originModulePath: appOrigin },
      moduleName,
      platform,
    );
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
