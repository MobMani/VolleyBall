import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';

// Page addresses use "#" (e.g. /#/login) so they work on any static host. If someone types
// /login instead, move it after the "#" so the right page opens rather than Home.
const base = new URL(document.baseURI).pathname;
const typed = location.pathname.startsWith(base) ? location.pathname.slice(base.length) : '';
if (typed && !location.hash && !typed.includes('.')) {
  history.replaceState(null, '', base + location.search + '#/' + typed);
}

bootstrapApplication(App, appConfig).catch((err) => console.error(err));
