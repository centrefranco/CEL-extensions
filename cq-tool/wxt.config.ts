import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  manifestVersion: 3,
  imports: false,
  debug: false,
  zip: {
    includeSources: ['src/**', 'public/**', '*.json', '*.ts', '*.md'],
    excludeSources: ['.aws/**', '.codex/**', '.agents/**', '.git/**', 'test-results/**', 'playwright-report/**'],
  },
  manifest: ({ browser }) => ({
    name: 'Inspecteur front-end',
    description: 'Inspectez le HTML, l’accessibilité et la typographie de la page directement dans le navigateur.',
    permissions: ['activeTab', 'scripting', 'storage', 'webNavigation'],
    host_permissions: ['http://*/*', 'https://*/*', 'file:///*'],
    action: { default_title: 'Vérifier cette page' },
    ...(browser === 'firefox' ? {
      browser_specific_settings: {
        gecko: {
          id: 'verification-pages-web@local.invalid',
          data_collection_permissions: { required: ['none'] },
        },
      },
    } : {}),
  }),
});
