// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';

// https://astro.build/config
export default defineConfig({
  site: 'https://shaderbridge.manpuc.me',
  integrations: [react()],
  vite: {
    worker: {
      format: 'es',
    },
  },
  i18n: {
    defaultLocale: 'ja',
    locales: ['ja'],
    routing: {
      prefixDefaultLocale: false,
    },
  },
});
