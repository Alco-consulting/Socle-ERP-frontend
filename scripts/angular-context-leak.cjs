// Angular 21 leaks esbuild contexts when components share a stylesheet, so `ng build` and
// `ng test` never exit (angular/angular-cli#33317, fixed in 22 only): same fix, at load time.
'use strict';

const { readFileSync } = require('node:fs');
const path = require('node:path');
const { isMainThread } = require('node:worker_threads');

function patch() {
  const sources = path.dirname(require.resolve('@angular/build', { paths: [process.cwd()] }));
  const { version } = JSON.parse(readFileSync(path.join(sources, '..', 'package.json'), 'utf8'));
  if (Number(version.split('.')[0]) >= 22) {
    console.warn(
      `scripts/angular-context-leak.cjs: fixed in @angular/build ${version}, remove it.`,
    );
    return;
  }
  const esbuild = path.join(sources, 'tools', 'esbuild');
  const { Cache } = require(path.join(esbuild, 'cache.js'));
  const { BundlerContext } = require(path.join(esbuild, 'bundler-context.js'));

  // One creation per key at a time: concurrent callers get the same context.
  const creating = new WeakMap();
  const getOrCreate = Cache.prototype.getOrCreate;
  Cache.prototype.getOrCreate = function (key, creator) {
    let pending = creating.get(this);
    if (!pending) {
      pending = new Map();
      creating.set(this, pending);
    }
    const active = pending.get(key);
    if (active) {
      return active;
    }
    const request = getOrCreate.call(this, key, creator).finally(() => pending.delete(key));
    pending.set(key, request);
    return request;
  };

  // One bundle per context at a time: concurrent callers share its result.
  const bundling = new WeakMap();
  const bundle = BundlerContext.prototype.bundle;
  BundlerContext.prototype.bundle = function (force) {
    const active = bundling.get(this);
    if (active && !force) {
      return active;
    }
    const request = bundle.call(this, force).finally(() => {
      if (bundling.get(this) === request) {
        bundling.delete(this);
      }
    });
    bundling.set(this, request);
    return request;
  };
}

if (isMainThread) {
  patch();
}
