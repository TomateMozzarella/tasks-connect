import { moduleBuild } from '@prusa/connect-ui/build';
import { defineConfig } from 'vite';

export default defineConfig(
  moduleBuild({
    entry: 'src/index.ts',
    outDir: '../dist/ui'
  })
);
