import {appsById,categories,categoryById,defaults,installedApps,itemRoute,loadPreferences,savePreferences,searchCatalog,sections} from './catalog.mjs?v=8';
import {icon} from './icons.mjs?v=5';

const byId = id => document.getElementById(id);
const preferences = loadPreferences();
const view = byId('view');
const dialog = byId('spotlight');
const query = byId('query');
let disposeApp, currentRoute, clockFormat;
let lastSearchTrigger;

function element(tag, text = '', className = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function link(route, name, glyph, className = '') {
  const anchor = element('a','',className);
  anchor.href = '#' + route;
  anchor.append(icon(glyph),element('span',name));
  return anchor;
}

function tile(route, item) {
  const anchor = element('a','','tile');
  anchor.href = '#' + route;
  const badge = element('span','','tile-badge ' + (item.tone ?? 'violet'));
  badge.append(icon(item.icon));
  anchor.append(badge,element('span',item.name));
  return anchor;
}

for (const placeholder of document.querySelectorAll('[data-icon]')) placeholder.append(icon(placeholder.dataset.icon));
for (const section of sections) {
  const entry = link(section.id,section.name,section.icon,'sidebar-link');
  if (section.id === 'settings') entry.classList.add('settings-nav');
  byId('sidebar-nav').append(entry);
}
for (const id of ['home','apps','favourites','shortcuts','recent','settings']) {
  const item = sections.find(section => section.id === id) ?? categoryById.get(id);
  byId('dock').append(link(itemRoute(item),item.name,item.icon,'dock-link'));
}

function grid() {
  const node = element('div','','app-grid');
  view.append(node);
  return node;
}

function renderApps(apps, emptyText) {
  if (!apps.length) {
    const empty = element('div','','empty glass');
    empty.append(icon('apps'),element('p',emptyText));
    view.append(empty);
    return;
  }
  const area = grid();
  for (const app of apps) area.append(tile(itemRoute(app),app));
}

const groups = [
  {id:'wallpaper', title:'Wallpaper', label:'Choose a wallpaper', choices:[['moonlight','Moonlit lake'],['ultraviolet','Ultraviolet'],['midnight','Midnight']]},
  {id:'appearance', title:'Appearance', label:'Accent colour', choices:[['violet','Violet'],['amethyst','Amethyst'],['night','Night blue']]},
  {id:'layout', title:'Home layout', label:'Icon spacing', choices:[['comfortable','Comfortable'],['compact','Compact']]},
  {id:'clock', title:'Clock', label:'Time format', choices:[['12','12-hour'],['24','24-hour']]},
];

function renderSettings(focusGroup) {
  const settings = element('div','','settings-list');
  view.append(settings);
  for (const {id,title,label,choices} of groups) {
    const panel = element('section','','setting-panel glass');
    panel.append(element('h2',title));
    const field = element('fieldset','','choices ' + id);
    field.id = 'setting-' + id;
    field.append(element('legend',label,'sr-only'));
    for (const [value,name] of choices) {
      const choice = element('label','','choice');
      const input = element('input');
      Object.assign(input,{type:'radio',name:id,value,checked:preferences[id] === value});
      input.addEventListener('change',() => updatePreference(id,value));
      const preview = element('span',name,'choice-face');
      preview.dataset.choice = value;
      choice.append(input,preview);
      field.append(choice);
    }
    panel.append(field);
    settings.append(panel);
  }
  const panel = element('section','','setting-panel glass');
  panel.append(element('h2','Motion'));
  const motion = element('label','Allow interface animations','motion-toggle');
  const checkbox = element('input');
  Object.assign(checkbox,{type:'checkbox',checked:preferences.motion});
  checkbox.addEventListener('change',() => updatePreference('motion',checkbox.checked));
  motion.prepend(checkbox);
  const reset = element('button','Reset appearance','secondary');
  reset.type = 'button';
  reset.addEventListener('click',() => {
    for (const {id} of groups) preferences[id] = defaults[id];
    preferences.motion = defaults.motion;
    persist();
    view.replaceChildren();
    renderSettings();
    view.querySelector('button').focus({preventScroll:true});
  });
  panel.append(motion,reset);
  settings.append(panel);
  if (groups.some(({id}) => id === focusGroup)) {
    const target = byId('setting-' + focusGroup).querySelector(':checked');
    target.focus({preventScroll:true});
    target.closest('section').scrollIntoView({block:'nearest'});
  }
}

function applyPreferences() {
  const html = document.documentElement;
  for (const key of ['wallpaper','appearance','layout','motion']) html.dataset[key] = preferences[key];
  clockFormat = new Intl.DateTimeFormat('en-AU',{hour:'numeric',minute:'2-digit',hour12:preferences.clock === '12'});
  tick();
}
function persist() {
  if (!savePreferences(preferences) && !byId('storage-warning')) {
    const notice = element('p','Preferences could not be saved in this browser.','storage-warning glass');
    notice.id = 'storage-warning';
    notice.setAttribute('role','status');
    byId('main').prepend(notice);
  }
  applyPreferences();
}
function updatePreference(key,value) {
  preferences[key] = value;
  persist();
}

async function renderApp(app, route) {
  const area = element('section','','app-panel glass');
  const favourite = element('button','','secondary');
  function updateButton() {
    const pinned = preferences.favourites.includes(app.id);
    favourite.textContent = pinned ? 'Remove from favourites' : 'Add to favourites';
    favourite.setAttribute('aria-pressed',String(pinned));
  }
  updateButton();
  favourite.addEventListener('click',() => {
    preferences.favourites = preferences.favourites.includes(app.id) ?
      preferences.favourites.filter(id => id !== app.id) : [app.id,...preferences.favourites].slice(0,50);
    persist();
    updateButton();
  });
  const content = element('div','Opening…');
  const toolbar = element('div','','app-shell-tools');
  toolbar.append(link('library','App library','library'),favourite);
  area.append(toolbar,content);
  view.append(area);
  try {
    const module = await app.load();
    if (currentRoute !== route || !area.isConnected) return;
    content.replaceChildren();
    disposeApp = module.mount(content);
    preferences.recent = [app.id,...preferences.recent.filter(id => id !== app.id)].slice(0,25);
    persist();
  } catch {
    if (currentRoute === route && area.isConnected) content.textContent = 'This app could not be opened.';
  }
}

function render(initial = false) {
  if (location.hash === '#main') return;
  const [page,sub] = location.hash.slice(1).split('/');
  const category = page === 'category' && categoryById.get(sub);
  const app = page === 'app' && appsById.get(sub);
  const section = sections.find(item => item.id === page);
  const normalized = category || app ? page + '/' + sub : section?.id ?? 'home';
  const route = normalized === 'settings' && sub ? normalized + '/' + sub : normalized;
  if (currentRoute === route) return;
  if (typeof disposeApp === 'function') disposeApp();
  disposeApp = null;
  currentRoute = route;
  const home = route === 'home';
  document.body.dataset.page = home ? 'home' : 'inner';
  byId('home-cards').hidden = !home;
  const title = byId('page-title');
  title.textContent = home ? 'Welcome back, Ky.' : (category || app || section).name;
  byId('page-detail').textContent = home ? 'Your personal operating system.' :
    app?.description ?? {apps:'Browse by category.',library:'All apps available in KyOS.',
      favourites:'Keep frequently used apps close.',recent:'Pick up where you left off.',
      settings:'Make KyOS your own.'}[normalized] ?? 'App category';
  document.title = home ? 'KyOS' : title.textContent + ' · KyOS';
  const navRoute = category || app ? 'apps' : normalized;
  for (const entry of document.querySelectorAll('#sidebar-nav a, #dock a')) {
    const selected = entry.hash === '#' + navRoute || entry.hash === '#' + route;
    if (selected) entry.setAttribute('aria-current','page');
    else entry.removeAttribute('aria-current');
  }
  view.replaceChildren();
  if (!initial && !(normalized === 'settings' && sub)) title.focus({preventScroll:true});
  window.scrollTo(0,0);
  if (home || normalized === 'apps') {
    view.append(element('h2',home ? 'Your Apps' : 'Categories','section-title'));
    const area = grid();
    if (home) area.append(tile('apps',sections[1]));
    for (const item of categories) {
      const entry = home && item.id === 'notes' ? appsById.get('notes') : item;
      area.append(tile(itemRoute(entry),entry));
    }
    if (home) {
      area.append(tile('favourites',{name:'Favourites',icon:'star',tone:'pink'}));
      area.append(tile('library',{name:'App Library',icon:'plus',tone:'outline'}));
      for (const app of installedApps.filter(item => item.id !== 'notes')) area.append(tile(itemRoute(app),app));
    }
  } else if (category) {
    renderApps(installedApps.filter(item => item.category === category.id),'No apps in ' + category.name + ' yet.');
  } else if (app) {
    void renderApp(app,route);
  } else if (normalized === 'settings') {
    renderSettings(sub);
  } else if (normalized === 'favourites' || normalized === 'recent') {
    renderApps(preferences[normalized].map(id => appsById.get(id)).filter(Boolean),
      normalized === 'favourites' ? 'Your favourite apps will appear here.' : 'Apps you open will appear here.');
  } else {
    renderApps(installedApps,'The app library is empty.');
  }
}

function showSearchResults() {
  const results = searchCatalog(query.value);
  const output = byId('search-results');
  output.replaceChildren();
  byId('search-status').textContent = query.value.trim() ?
    (results.length ? results.length + (results.length === 1 ? ' result' : ' results') : 'No matches found.') :
    'Find apps, categories and workspace pages.';
  for (const item of results) {
    const result = link(itemRoute(item),item.name,item.icon,'search-result');
    result.addEventListener('click',() => dialog.close());
    output.append(result);
  }
}
function openSearch() {
  if (dialog.open) return;
  lastSearchTrigger = document.activeElement;
  query.value = '';
  showSearchResults();
  dialog.showModal();
  query.focus();
}

byId('open-search').addEventListener('click',openSearch);
byId('close-search').addEventListener('click',() => dialog.close());
dialog.addEventListener('close',() => lastSearchTrigger?.focus({preventScroll:true}));
query.addEventListener('input',showSearchResults);
query.addEventListener('keydown',event => {
  const first = byId('search-results').querySelector('a');
  if (!first || !['Enter','ArrowDown'].includes(event.key)) return;
  event.preventDefault();
  if (event.key === 'Enter') first.click();
  else first.focus();
});
document.addEventListener('keydown',event => {
  if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    openSearch();
  }
});
if (!/Mac|iPhone|iPad/.test(navigator.platform)) byId('search-shortcut').textContent = 'Ctrl K';

const dateFormat = new Intl.DateTimeFormat('en-AU',{weekday:'short',day:'numeric',month:'short'});
function tick() {
  const now = new Date();
  byId('clock-time').dateTime = now.toISOString();
  byId('clock-time').textContent = clockFormat.format(now).toUpperCase();
  byId('clock-date').textContent = dateFormat.format(now);
}
applyPreferences();
render(true);
window.addEventListener('hashchange',() => render());
window.addEventListener('pageshow',tick);
document.addEventListener('visibilitychange',() => { if (!document.hidden) tick(); });
setInterval(tick,1000);
