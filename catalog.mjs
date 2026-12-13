export const categories = [
  ['games','Games','game','pink'],
  ['simulators','Simulators','layers','blue'],
  ['tools','Tools','tool','indigo'],
  ['shortcuts','Shortcuts','bolt','violet'],
  ['data','Data','chart','indigo'],
  ['files','Files','folder','blue'],
  ['notes','Notes','notes','amber'],
].map(([id,name,icon,tone]) => ({id,name,icon,tone}));

// App entries can supply id, name, category, icon, description, keywords,
// and a lazy load() that returns a module exporting mount(container).
export const installedApps = [
  {id:'notes', name:'Notes', category:'notes', icon:'notes', tone:'amber', description:'Write, organise and share notes.', keywords:['checklists','folders','attachments'], load:()=>import('./notes-app.mjs?v=3')},
  {id:'calendar', name:'Calendar', category:'tools', icon:'calendar', tone:'pink', description:'Plan events and manage your calendars.', keywords:['events','schedule','reminders','ics'], load:()=>import('./calendar-app.mjs')},
  {id:'calculator', name:'Calculator', category:'tools', icon:'calculator', tone:'indigo', description:'Calculate, convert and revisit results.', keywords:['math','scientific','units'], load:()=>import('./calculator-app.mjs?v=2')},
  {id:'clock', name:'Clock', category:'tools', icon:'clock', tone:'blue', description:'World clocks, alarms, stopwatch and timers.', keywords:['time','timezone','laps','countdown'], load:()=>import('./clock-app.mjs')},
  {id:'kyqueens', name:'KyQueens', category:'games', icon:'queens', tone:'amber', description:'Crown a different square in every row, column and region.', keywords:['queens','puzzle','logic','sudoku','crowns'], load:()=>import('./kyqueens-app.mjs?v=2')},
  {id:'kyrun', name:'KyRun', category:'games', icon:'kyrun', tone:'violet', description:'A 3D space runner with rotating tunnels.', keywords:['running','platformer','endless','gravity'], load:()=>import('./kyrun-app.mjs?v=3')},
];

export const sections = [
  ['home','Home','home'], ['apps','Apps','apps'], ['library','Library','library'],
  ['favourites','Favourites','star'], ['recent','Recent','clock'], ['settings','Settings','settings'],
].map(([id,name,icon]) => ({id,name,icon}));

export const categoryById = new Map(categories.map(item => [item.id,item]));
export const appsById = new Map(installedApps.map(item => [item.id,item]));

export function searchCatalog(query, apps = installedApps) {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  return [...sections, ...apps, ...categories.filter(category => !apps.some(app => app.name === category.name))].filter(item => {
    const text = [item.name,item.description,categoryById.get(item.category)?.name,...(item.keywords ?? [])]
      .join(' ').toLocaleLowerCase();
    return terms.every(term => text.includes(term));
  });
}

export function itemRoute(item) {
  if (categoryById.get(item.id) === item) return 'category/' + item.id;
  if (sections.includes(item)) return item.id;
  return 'app/' + item.id;
}

const optionValues = {
  wallpaper:['moonlight','ultraviolet','midnight'],
  appearance:['violet','amethyst','night'],
  layout:['comfortable','compact'],
  clock:['12','24'],
};
export const defaults = Object.freeze({
  wallpaper:'moonlight', appearance:'violet', layout:'comfortable', clock:'12',
  motion:true, favourites:Object.freeze([]), recent:Object.freeze([]),
});
const key = 'kyos.preferences.v1';
const cleanIds = value => Array.isArray(value) ? [...new Set(value.filter(id => typeof id === 'string'))].slice(0,50) : [];

export function normalizePreferences(value) {
  const clean = {...defaults};
  for (const [name,options] of Object.entries(optionValues)) {
    if (options.includes(value?.[name])) clean[name] = value[name];
  }
  if (typeof value?.motion === 'boolean') clean.motion = value.motion;
  clean.favourites = cleanIds(value?.favourites);
  clean.recent = cleanIds(value?.recent);
  return clean;
}

export function loadPreferences() {
  try { return normalizePreferences(JSON.parse(localStorage.getItem(key))); }
  catch { return normalizePreferences(null); }
}

export function savePreferences(preferences) {
  try {
    localStorage.setItem(key,JSON.stringify(normalizePreferences(preferences)));
    return true;
  } catch {
    return false;
  }
}
