import { createRequire } from 'node:module';
import path from 'node:path';
import { defineConfig } from 'wxt';

const require = createRequire(import.meta.url);

// MediaPipe Tasks Vision WASM runtime, copied from node_modules at build time so
// it is bundled with the extension (MV3 forbids remotely hosted code). Only the
// classic (non-module) loader is used by FilesetResolver.forVisionTasks().
const MEDIAPIPE_WASM_DIR = path.dirname(
  require.resolve('@mediapipe/tasks-vision/vision_wasm_internal.wasm'),
);
const MEDIAPIPE_WASM_FILES = ['vision_wasm_internal.js', 'vision_wasm_internal.wasm'];

// See https://wxt.dev/api/config.html
// Note: since WXT 0.20, public/ resolves from the project root (not srcDir).
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  srcDir: 'src',
  manifestVersion: 3,
  manifest: {
    name: 'MemeMeet',
    description: 'Local Telugu Hi meme overlay on Google Meet upon hand wave',
    version: '0.1.0',
    minimum_chrome_version: '116',
    permissions: ['storage', 'offscreen'],
    host_permissions: ['https://meet.google.com/*'],
    // - 'wasm-unsafe-eval': required to run the bundled MediaPipe WebAssembly.
    // - connect-src 'self': extension pages may only fetch their own packaged
    //   files. This blocks MediaPipe Tasks' built-in usage-metrics upload to
    //   odml.pa.googleapis.com (see its README "Privacy Notice"); the logger
    //   fails closed and stops its timer. No remote sources of any kind.
    content_security_policy: {
      extension_pages:
        "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'; connect-src 'self';",
    },
    web_accessible_resources: [
      {
        resources: ['memes/hi.mp4'],
        matches: ['https://meet.google.com/*'],
      },
    ],
  },
  hooks: {
    // `wxt dev` only: WXT adds its dev server to script-src but not connect-src;
    // allow the local HMR server so dev reloads still work. Production builds
    // keep the strict connect-src 'self'.
    'build:manifestGenerated': (wxt, manifest) => {
      const csp = manifest.content_security_policy?.extension_pages;
      if (wxt.config.command !== 'serve' || !csp) return;
      manifest.content_security_policy!.extension_pages = csp.replace(
        "connect-src 'self'",
        "connect-src 'self' http://localhost:* ws://localhost:*",
      );
    },
    'build:publicAssets': (_wxt, files) => {
      for (const file of MEDIAPIPE_WASM_FILES) {
        files.push({
          absoluteSrc: path.join(MEDIAPIPE_WASM_DIR, file),
          relativeDest: `mediapipe/wasm/${file}`,
        });
      }
    },
  },
});
