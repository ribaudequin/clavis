import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import svgr from 'vite-plugin-svgr';

export default defineConfig({
  root: 'src/renderer',
  base: './',
  plugins: [react(), svgr()],
  server: {
    port: 3000,
  },
  build: {
    outDir: '../../dist/renderer',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          if (id.includes('node_modules')) {
            // react-hot-toast must be checked before the react/react-dom branch:
            // 'react-hot-toast'.includes('react') is true, so ordering it first is
            // the only way it reaches its own chunk instead of being swallowed by
            // react-vendor.
            if (id.includes('react-hot-toast')) {
              return 'toast-vendor';
            }
            if (id.includes('react') || id.includes('react-dom')) {
              return 'react-vendor';
            }
            return 'vendor';
          }
        },
      },
    },
    // 900 kB: the lazy CreateDrawerModal chunk carries the bundled SecLists
    // common-password list (~870 kB source, ~799 kB minified / ~406 kB gzip) and
    // loads only when the modal opens. No other chunk is close to 500 kB, so a
    // real regression elsewhere still warns.
    chunkSizeWarningLimit: 900,
  },
  clearScreen: false,
});
