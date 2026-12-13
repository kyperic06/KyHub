# KyOS

KyOS is a static, local-first workspace. GitHub Pages serves the files in this directory with no build step or backend.

## App registry

Notes, Calendar, Calculator and Clock are built in. Future apps belong in `installedApps` in `catalog.mjs`. An entry declares a unique ID, name, category, icon, keywords, description and a lazy `load()`. Its entry module exports `mount(container)`, which may return a cleanup function. The same registry drives the library, category listings, search, favourites and recent apps.

Appearance, wallpaper, layout, clock format and app lists are saved in the current browser. The clock uses the device's time zone.

## Built-in apps

Notes uses IndexedDB for text, formatting and attachments. Calendar, Calculator and Clock store their state locally in the browser. Calendar imports and exports iCalendar files using the vendored [ical.js 2.2.1](https://github.com/mozilla-comm/ical.js/tree/v2.2.1) module under the Mozilla Public License 2.0. See `ICAL-LICENSE.txt`.

Alarms, timers and calendar reminders can show in-app alerts while KyOS is able to run. Enable sound after opening KyOS. System notifications depend on browser support and permission. A closed or suspended page cannot reliably deliver scheduled alerts. Timer and stopwatch values use timestamps so they catch up when the page runs again.
