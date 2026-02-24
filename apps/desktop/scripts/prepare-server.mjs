#!/usr/bin/env node
/* global console */
/**
 * prepare-server.mjs
 *
 * Bundles the Next.js web app into a self-contained server-bundle/ directory
 * suitable for electron-builder's extraResources. No symlinks remain — every
 * workspace package is resolved to a real directory copy.
 *
 * Steps:
 *   1. Build apps/web with `next build`
 *   2. Bundle server.ts → server.js via esbuild (tree-shakes local imports)
 *   3. Copy .next/, public/, server.js, payload config, package.json
 *   4. Copy @rpg-mcp/* workspace packages that apps/web depends on
 *   5. Write a production package.json and run npm install --omit=dev
 *   6. Resolve any remaining symlinks to real directory copies
 */

import { execSync } from 'child_process';
import { cpSync, mkdirSync, rmSync, writeFileSync, readFileSync, realpathSync, lstatSync, readdirSync } from 'fs';
import { resolve, join, dirname, basename } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const DESKTOP_DIR = resolve(__dirname, '..');
const WEB_DIR = resolve(DESKTOP_DIR, '../web');
const MONO_ROOT = resolve(DESKTOP_DIR, '../..');
const BUNDLE_DIR = resolve(DESKTOP_DIR, 'server-bundle');

// Workspace packages that apps/web depends on (read from its package.json)
const webPkg = JSON.parse(readFileSync(join(WEB_DIR, 'package.json'), 'utf-8'));
const workspaceDeps = Object.keys(webPkg.dependencies || {}).filter((d) =>
  d.startsWith('@rpg-mcp/'),
);

// Also include transitive workspace deps (engine is used by tools but not
// directly listed in web's package.json)
const ALL_WORKSPACE_PKGS = [
  ...new Set([...workspaceDeps, '@rpg-mcp/engine']),
];

function log(msg) {
  console.log(`[prepare-server] ${msg}`);
}

function run(cmd, opts = {}) {
  log(`$ ${cmd}`);
  execSync(cmd, { stdio: 'inherit', ...opts });
}

// ---------------------------------------------------------------------------
// 1. Clean previous bundle
// ---------------------------------------------------------------------------
log('Cleaning previous server-bundle...');
rmSync(BUNDLE_DIR, { recursive: true, force: true });
mkdirSync(BUNDLE_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// 2. Build Next.js
// ---------------------------------------------------------------------------
log('Building Next.js app...');
run('pnpm build', { cwd: WEB_DIR });

// ---------------------------------------------------------------------------
// 3. Bundle custom server.ts → server.js with esbuild
// ---------------------------------------------------------------------------
log('Bundling server.ts with esbuild...');
run(
  [
    'npx esbuild',
    join(WEB_DIR, 'server.ts'),
    '--bundle',
    '--platform=node',
    '--target=node20',
    '--format=cjs',
    `--outfile=${join(BUNDLE_DIR, 'server.js')}`,
    // Externalize all node_modules (they'll be installed later)
    '--packages=external',
  ].join(' '),
  { cwd: MONO_ROOT },
);

// ---------------------------------------------------------------------------
// 4. Copy Next.js build output and static assets
// ---------------------------------------------------------------------------
log('Copying .next/ build output...');
cpSync(join(WEB_DIR, '.next'), join(BUNDLE_DIR, '.next'), {
  recursive: true,
  dereference: true,
});

log('Copying public/ assets...');
cpSync(join(WEB_DIR, 'public'), join(BUNDLE_DIR, 'public'), {
  recursive: true,
  dereference: true,
});

// Copy payload config (needed at runtime for DB path resolution)
log('Copying Payload config...');
mkdirSync(join(BUNDLE_DIR, 'src'), { recursive: true });
cpSync(
  join(WEB_DIR, 'src', 'payload.config.ts'),
  join(BUNDLE_DIR, 'src', 'payload.config.ts'),
);
// Also copy the payload-types if they exist
try {
  cpSync(
    join(WEB_DIR, 'src', 'payload-types.ts'),
    join(BUNDLE_DIR, 'src', 'payload-types.ts'),
  );
} catch {
  // Optional file
}

// Copy next.config.ts (needed by Next.js at runtime)
cpSync(join(WEB_DIR, 'next.config.ts'), join(BUNDLE_DIR, 'next.config.ts'));

// ---------------------------------------------------------------------------
// 5. Copy workspace packages (resolve symlinks to real copies)
// ---------------------------------------------------------------------------
log('Copying workspace packages...');
const nodeModulesDir = join(BUNDLE_DIR, 'node_modules');
const scopeDir = join(nodeModulesDir, '@rpg-mcp');
mkdirSync(scopeDir, { recursive: true });

for (const pkgName of ALL_WORKSPACE_PKGS) {
  const shortName = pkgName.replace('@rpg-mcp/', '');
  const srcDir = join(MONO_ROOT, 'packages', shortName);
  const destDir = join(scopeDir, shortName);

  log(`  ${pkgName} → node_modules/${pkgName}`);
  cpSync(srcDir, destDir, {
    recursive: true,
    dereference: true,
    filter: (src) => {
      const name = basename(src);
      // Skip dev artifacts and node_modules (they'll be resolved by npm install)
      return !['node_modules', '.turbo', '*.tsbuildinfo'].includes(name) &&
        !name.endsWith('.tsbuildinfo');
    },
  });
}

// ---------------------------------------------------------------------------
// 6. Write production package.json
// ---------------------------------------------------------------------------
log('Writing production package.json...');
const prodDeps = { ...webPkg.dependencies };

// Remove workspace protocol references — these are now local copies
for (const key of Object.keys(prodDeps)) {
  if (prodDeps[key] === 'workspace:*') {
    delete prodDeps[key];
  }
}

const prodPkg = {
  name: '@mythxengine/server-bundle',
  version: '0.1.0',
  private: true,
  dependencies: prodDeps,
};

writeFileSync(
  join(BUNDLE_DIR, 'package.json'),
  JSON.stringify(prodPkg, null, 2),
);

// ---------------------------------------------------------------------------
// 7. Install production dependencies
// ---------------------------------------------------------------------------
log('Installing production dependencies...');
run('npm install --omit=dev --ignore-scripts', { cwd: BUNDLE_DIR });

// ---------------------------------------------------------------------------
// 8. Resolve any remaining symlinks in node_modules
// ---------------------------------------------------------------------------
log('Resolving symlinks...');
resolveSymlinks(nodeModulesDir);

function resolveSymlinks(dir) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    const fullPath = join(dir, entry.name);

    try {
      const stat = lstatSync(fullPath);
      if (stat.isSymbolicLink()) {
        const realPath = realpathSync(fullPath);
        log(`  Resolving symlink: ${entry.name}`);
        rmSync(fullPath, { recursive: true, force: true });
        cpSync(realPath, fullPath, { recursive: true, dereference: true });
      } else if (stat.isDirectory()) {
        resolveSymlinks(fullPath);
      }
    } catch {
      // Skip inaccessible entries
    }
  }
}

// ---------------------------------------------------------------------------
// Done
// ---------------------------------------------------------------------------
log('Server bundle ready at: ' + BUNDLE_DIR);
log(`Bundle size: ${getDirSize(BUNDLE_DIR)}`);

function getDirSize(dir) {
  try {
    const result = execSync(`du -sh "${dir}" 2>/dev/null`).toString().trim();
    return result.split('\t')[0];
  } catch {
    return 'unknown';
  }
}
