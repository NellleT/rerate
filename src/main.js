// Entry point of app.html: the real extension, or the demo when the page is
// opened outside it (npm run demo).

import { mountApp } from './app.js';
import { createDemoPlatform } from './demo.js';
import { language } from './i18n.js';
import { createExtensionPlatform, isExtension } from './platform.js';

document.documentElement.lang = language();
mountApp(document.body, isExtension() ? createExtensionPlatform() : createDemoPlatform());
