# KyOS

KyOS Phase 1 is a static, local-first workspace. GitHub Pages serves the files in this directory with no build step or backend.

## App registry

The catalog begins empty. Future apps belong in `installedApps` in `catalog.mjs`. An entry declares a unique ID, name, category, icon, keywords, description and a lazy `load()`. Its entry module exports `mount(container)`, which may return a cleanup function. The same registry drives the library, category listings, search, favourites and recent apps.

Appearance, wallpaper, layout, clock format and app lists are saved in the current browser. The clock uses the device's time zone.
