import { defineConfig } from 'wxt';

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
    web_accessible_resources: [
      {
        resources: ['memes/hi.mp4'],
        matches: ['https://meet.google.com/*'],
      },
    ],
  },
});


