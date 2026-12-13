export function node(tag, {text, className, attrs = {}} = {}, ...children) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (className) el.className = className;
  for (const [name,value] of Object.entries(attrs)) {
    if (value != null && value !== false) el.setAttribute(name,value === true ? '' : value);
  }
  el.append(...children);
  return el;
}

export function button(text, action, attrs = {}) {
  const el = node('button',{text,attrs:{type:'button',...attrs}});
  el.addEventListener('click',action);
  return el;
}

export function input(label, type = 'text', value = '', attrs = {}) {
  const el = node('input',{attrs:{type,'aria-label':label,...attrs}});
  el.value = value;
  return el;
}

export function select(label, choices, value) {
  const el = node('select',{attrs:{'aria-label':label}});
  for (const [key,name] of choices) el.add(new Option(name,key));
  if (value != null) el.value = value;
  return el;
}

export const field = (label,control) => node('label',{className:'field'},node('span',{text:label}),control);
export const row = (...children) => node('div',{className:'app-row'},...children);
export const text = (message,className = 'app-muted') => node('p',{text:message,className});
export const title = message => node('h2',{text:message,className:'app-title'});
export const id = () => crypto.randomUUID();

export function tabs(items, active, choose, label) {
  const area = node('div',{className:'app-tabs',attrs:{role:'group','aria-label':label}});
  for (const [key,name] of items)
    area.append(button(name,() => choose(key),{'aria-pressed':String(key === active)}));
  return area;
}

export function modal(host, heading, onSubmit, label = 'Save') {
  const dialog = node('dialog',{className:'system-dialog',attrs:{'aria-label':heading}});
  const form = node('form');
  const body = node('div',{className:'modal-body'});
  const error = node('p',{className:'app-error',attrs:{role:'alert',hidden:true}});
  const cancel = button('Cancel',() => dialog.close());
  const submit = node('button',{text:label,attrs:{type:'submit',class:'app-primary'}});
  form.append(title(heading),body,error,row(cancel,submit));
  dialog.append(form);
  host.append(dialog);
  dialog.addEventListener('close',() => dialog.remove(),{once:true});
  form.addEventListener('submit',async event => {
    event.preventDefault();
    error.hidden = true;
    submit.disabled = true;
    try { await onSubmit(); dialog.close(); }
    catch (err) { error.textContent = err.message || 'Could not save.'; error.hidden = false; }
    finally { submit.disabled = false; }
  });
  return {body,dialog,open:() => dialog.showModal()};
}

export function confirmAction(host, heading, message, action, label = 'Delete') {
  const dialog = modal(host,heading,action,label);
  dialog.body.append(text(message));
  dialog.open();
}

const prefix = 'kyos.apps.';

export function readState(key, fallback) {
  try { return JSON.parse(localStorage.getItem(prefix+key)) ?? structuredClone(fallback); }
  catch { return structuredClone(fallback); }
}

export function writeState(key, data) {
  try {
    localStorage.setItem(prefix+key,JSON.stringify(data));
  } catch (error) {
    window.dispatchEvent(new CustomEvent('kyos-storage-error'));
    return false;
  }
  window.dispatchEvent(new CustomEvent('kyos-data',{detail:key}));
  return true;
}

export function download(data, filename, type = 'text/plain;charset=utf-8') {
  const blob = data instanceof Blob ? data : new Blob([data],{type});
  const url = URL.createObjectURL(blob);
  const link = node('a',{attrs:{href:url,download:filename}});
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url),30000);
}

export function saveName(name, extension) {
  return (name.trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g,'-').slice(0,120) || 'Untitled') + '.' + extension;
}

export async function copyText(value) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(value);
  const el = node('textarea');
  el.value = value;
  document.body.append(el);
  el.select();
  const copied = document.execCommand('copy');
  el.remove();
  if (!copied) throw Error('Clipboard access was blocked.');
}

export function statusLine() {
  return node('p',{className:'app-status',attrs:{role:'status'}});
}
