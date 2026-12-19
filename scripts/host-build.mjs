// npm run build:host [-- <backend>/alco_compta/screens]: the screens for another application (note 0083).
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
// The esbuild of Angular's own builder.
const esbuild = createRequire(require.resolve('@angular/build/package.json'))('esbuild');

const BUILT = 'dist/host';
const OUT = 'dist/comptabilite';
const [destination] = process.argv.slice(2);

const angular = spawnSync(
  process.execPath,
  [
    '--require',
    './scripts/angular-context-leak.cjs',
    'node_modules/@angular/cli/bin/ng.js',
    'build',
    '--configuration',
    'host',
  ],
  { stdio: 'inherit' },
);
if (angular.status !== 0) {
  process.exit(angular.status ?? 1);
}
mkdirSync(OUT, { recursive: true });

// Angular splits the screens into some two hundred files: one for a host, kept by the browser.
await esbuild.build({
  entryPoints: [join(BUILT, 'main.js')],
  outfile: join(OUT, 'comptabilite.js'),
  bundle: true,
  format: 'esm',
  minify: true,
  legalComments: 'none',
  logLevel: 'warning',
});
copyFileSync(join(BUILT, 'comptabilite.css'), join(OUT, 'comptabilite.css'));

const menu = await esbuild.build({
  entryPoints: ['src/host-menu.ts'],
  bundle: true,
  format: 'esm',
  write: false,
  logLevel: 'warning',
});
const source = Buffer.from(menu.outputFiles[0].contents).toString('base64');
const { HOST_MENU } = await import(`data:text/javascript;base64,${source}`);
writeFileSync(join(OUT, 'menu.json'), `${JSON.stringify(HOST_MENU, null, 2)}\n`);

if (destination) {
  mkdirSync(join(destination, 'static', 'alco_compta'), { recursive: true });
  mkdirSync(join(destination, 'data'), { recursive: true });
  copyFileSync(join(OUT, 'menu.json'), join(destination, 'data', 'menu.json'));
  for (const name of ['comptabilite.js', 'comptabilite.css']) {
    copyFileSync(join(OUT, name), join(destination, 'static', 'alco_compta', name));
  }
}
for (const name of ['comptabilite.js', 'comptabilite.css', 'menu.json']) {
  console.log(`${name} : ${Math.round(statSync(join(OUT, name)).size / 1024)} Ko`);
}
