const paths = {
  home:'<path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2h-4v-7H9v7H5a2 2 0 0 1-2-2z"/>',
  apps:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  library:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M10 4v16M6 8h1m-1 4h1m-1 4h1m6-8h4m-4 4h2"/>',
  star:'<path d="m12 2 3.1 6.3 7 .9-5.1 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5.1-5 7-.9z"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-14 4h2m4 0h2m-8 3h2"/>',
  calculator:'<rect x="5" y="2" width="14" height="20" rx="3"/><path d="M8 6h8v3H8zm0 7h1m3 0h1m3 0h.1M8 17h1m3 0h1m3 0h.1"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  settings:'<path d="m10 3 4 0 .7 2.5 2 .9 2.2-1.3 2 3.4-1.8 1.8.2 2.4 1.8 1.7-2 3.4-2.4-.7-2 1.2L14 21h-4l-.7-2.5-2-1.1-2.3.8-2-3.4 1.8-1.8v-2.5L3 8.8l2-3.4L7.4 6l2-1z"/><circle cx="12" cy="12" r="3"/>',
  queens:'<path d="m2 7 5 3 5-6 5 6 5-3-2 12H4zM6 22h12"/><path d="M12 13v3M10.5 14.5h3"/>',
  kyrun:'<path d="M12 2 3.4 7v10l8.6 5 8.6-5V7zM12 6 7 9v6l5 3 5-3V9zM12 10v4m-2-2h4"/>',
  game:'<path d="M7 7h10c2 0 3.4 1.5 4 3.6l1 4.8c.6 3-2 4.1-4 2.3L15 15H9l-3 2.7c-2 1.8-4.6.7-4-2.3l1-4.8C3.6 8.5 5 7 7 7z"/><path d="M8 9.5v4M6 11.5h4m6 0h.1m2-2h.1"/>',
  layers:'<path d="m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5"/>',
  tool:'<path d="M15 3a5 5 0 0 0-5 6.3l-6.5 6.5a2.6 2.6 0 1 0 3.7 3.7l6.5-6.5A5 5 0 0 0 20 7l-3.5 2-2-2L17 3.4z"/>',
  bolt:'<path d="m14 2-11 12h8l-1 8L21 10h-8z"/>',
  chart:'<rect x="4" y="13" width="3" height="7" rx="1"/><rect x="10.5" y="8" width="3" height="12" rx="1"/><rect x="17" y="3" width="3" height="17" rx="1"/>',
  folder:'<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18"/>',
  notes:'<rect x="4" y="4" width="16" height="17" rx="2"/><path d="M7 2v4m5-4v4m5-4v4M8 10h8m-8 4h8"/>',
  plus:'<path d="M12 4v16M4 12h16"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  crown:'<path d="m3 7 5 4 4-6 4 6 5-4-2 11H5zM6 21h12"/>',
  device:'<rect x="6" y="3" width="12" height="18" rx="3"/><path d="M10 17h4"/>',
  brush:'<path d="M8 16 3 21m2-7 5 5m-4-1c-.2-2.6 2.1-4.2 4-4.2L18 4a1.6 1.6 0 0 1 2.2 2.2L12 16c0 2-1.7 4-4 3.8"/>',
  image:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m3 17 5-4 3 2 4-5 6 6"/>',
  chevron:'<path d="m9 6 6 6-6 6"/>',
  attach:'<path d="m8 13 7-7a3 3 0 0 1 4 4l-9 9a5 5 0 0 1-7-7l9-9m6 6-8 8a2 2 0 0 1-3-3l7-7"/>',
  share:'<path d="M12 15V2m-4 4 4-4 4 4M7 9H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-2"/>',
  trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13m-8 4v5m4-5v5"/>',
  close:'<path d="m6 6 12 12m0-12L6 18"/>',
};
export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  for (const [key,value] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',
    'stroke-width':'1.75','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'})) svg.setAttribute(key,value);
  svg.innerHTML = paths[name] ?? paths.apps;
  return svg;
}
