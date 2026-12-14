/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-afac4cd2'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "4f251de87adb8544a0ef86e57b72869f"
  }, {
    "url": "pwa-512x512.png",
    "revision": "cf8eaba30de6805342b574a29859e4c3"
  }, {
    "url": "pwa-192x192.png",
    "revision": "d2446f7f02b8ba3233e39c6d013129e9"
  }, {
    "url": "index.html",
    "revision": "6ebba14e10bcc0f6f205ce4671465a00"
  }, {
    "url": "icon.svg",
    "revision": "a0358e615fca999c7a1f70437fa8ee75"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "efd18c203ab1ff7c6018af89a0255e67"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/index-l0BJIn1Z.js",
    "revision": null
  }, {
    "url": "assets/index-BYtlkHOS.css",
    "revision": null
  }, {
    "url": "assets/aistudio/redeemCrown-BVSxo-0H_2816ad1b.png",
    "revision": null
  }, {
    "url": "assets/aistudio/IMG_20261201_123731_887_2b14b9f2.png",
    "revision": null
  }, {
    "url": "assets/aistudio/1796192705961-background-removed_55cac4ba.png",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "efd18c203ab1ff7c6018af89a0255e67"
  }, {
    "url": "icon.svg",
    "revision": "a0358e615fca999c7a1f70437fa8ee75"
  }, {
    "url": "pwa-192x192.png",
    "revision": "d2446f7f02b8ba3233e39c6d013129e9"
  }, {
    "url": "pwa-512x512.png",
    "revision": "cf8eaba30de6805342b574a29859e4c3"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "4f251de87adb8544a0ef86e57b72869f"
  }, {
    "url": "manifest.webmanifest",
    "revision": "5514a4f3542dbc8d9e3d07e5af96ac51"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html"), {
    denylist: [/^\/api\//]
  }));
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
