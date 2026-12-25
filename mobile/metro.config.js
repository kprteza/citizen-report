const fs = require("fs");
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

/**
 * `import()` of a file in `packages/map` is requested from the Expo app root
 * as `./packages/map/...`. That path does not exist under `mobile/`; the
 * files live at `../packages/map/`. Metro also strips `.json` from the id.
 */
function mapWatchFolderRequest(moduleName) {
  const prefixes = ["./packages/map/", "packages/map/", "../packages/map/"];
  const prefix = prefixes.find(
    (p) => moduleName === p.slice(0, -1) || moduleName.startsWith(p),
  );
  if (!prefix) return null;
  const rest = moduleName.startsWith(prefix) ? moduleName.slice(prefix.length) : "";
  let abs = path.join(mapPackage, rest);
  if (fs.existsSync(abs) && fs.statSync(abs).isFile()) return abs;
  if (fs.existsSync(abs + ".json")) return abs + ".json";
  return abs;
}

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const mapped = mapWatchFolderRequest(moduleName);
  const name = mapped ?? moduleName;

  // packages/map sits outside the app. Walk node_modules from the app so
  // react-native resolves, and leave every other import on Metro's defaults.
  if (
    context.originModulePath.startsWith(mapPackage + path.sep) &&
    !name.startsWith(".") &&
    !path.isAbsolute(name)
  ) {
    return context.resolveRequest(
      { ...context, originModulePath: appOrigin },
      name,
      platform,
    );
  }
  return context.resolveRequest(context, name, platform);
};

module.exports = config;
