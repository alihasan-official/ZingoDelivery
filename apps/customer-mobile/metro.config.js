const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, "../..");
const config = getDefaultConfig(projectRoot);

config.watchFolders = [
  ...(config.watchFolders ?? []),
  path.resolve(workspaceRoot, "packages/zingodelivery-domain"),
  path.resolve(workspaceRoot, "packages/zingo-design-system"),
];

config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, "node_modules"),
  path.resolve(workspaceRoot, "node_modules"),
];

config.resolver.extraNodeModules = {
  ...(config.resolver.extraNodeModules ?? {}),
  "@zingodelivery/domain": path.resolve(
    workspaceRoot,
    "packages/zingodelivery-domain/src/index.ts",
  ),
  "@zingo/design-system": path.resolve(
    workspaceRoot,
    "packages/zingo-design-system/src/index.ts",
  ),
  "@zingo/design-system/react-native": path.resolve(
    workspaceRoot,
    "packages/zingo-design-system/src/react-native.tsx",
  ),
};

module.exports = config;
