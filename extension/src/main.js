// Entry point of app.html: the real extension, or the demo when the page is
// opened outside it (npm run demo).

import { mountApp } from './app.js';
import { createDemoPlatform } from './demo.js';
import { createExtensionPlatform, isExtension } from './platform.js';

mountApp(document.body, isExtension() ? createExtensionPlatform() : createDemoPlatform());
