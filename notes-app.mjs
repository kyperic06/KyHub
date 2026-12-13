import {icon} from './icons.mjs?v=3';
import {button,confirmAction,copyText,download,field,id,input,modal,node,readState,row,saveName,statusLine,text,title,writeState} from './app-kit.mjs';

const retention = 30 * 86400000;
const previewable = /^(image\/(png|jpeg|gif|webp|avif|bmp))$/i;
let database;
function notesDatabase() {
  if (!database) database = new Promise((resolve,reject) => {
    const open = indexedDB.open('kyos-notes',1);
    open.onupgradeneeded = () => open.result.createObjectStore('notes',{keyPath:'id'});
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  }).catch(error => { database = undefined; throw error; });
  return database;
}

async function transaction(mode, operation) {
  const db = await notesDatabase();
  return new Promise((resolve,reject) => {
    const tx = db.transaction('notes',mode);
    const request = operation(tx.objectStore('notes'));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error ?? Error('Notes storage was interrupted.'));
    tx.onerror = () => reject(tx.error ?? Error('Notes could not be saved.'));
  });
}

const allowed = new Set(['P','DIV','BR','H1','H2','H3','B','STRONG','I','EM','U','UL','OL','LI','BLOCKQUOTE','INPUT']);
function sanitise(source) {
  const template = document.createElement('template');
  template.innerHTML = source;
  for (const el of template.content.querySelectorAll('*')) {
    if (['SCRIPT','STYLE','IFRAME','OBJECT','SVG','MATH','TEMPLATE'].includes(el.tagName)) { el.remove(); continue; }
    if (!allowed.has(el.tagName)) { el.replaceWith(...el.childNodes); continue; }
    const checklist = el.tagName === 'UL' && el.hasAttribute('data-checklist');
    const box = el.tagName === 'INPUT' && el.type === 'checkbox' && el.parentElement?.tagName === 'LI' &&
      el.parentElement.parentElement?.hasAttribute('data-checklist');
    const checked = el.hasAttribute('checked');
    for (const attr of [...el.attributes]) el.removeAttribute(attr.name);
    if (checklist) el.dataset.checklist = '';
    if (box) {
      el.type = 'checkbox';
      el.checked = checked;
      if (checked) el.setAttribute('checked','');
      el.setAttribute('aria-label','Checklist item');
      el.setAttribute('contenteditable','false');
    } else if (el.tagName === 'INPUT') el.remove();
  }
  return template.innerHTML;
}

function noteText(html) {
  const temp = node('div');
  temp.innerHTML = sanitise(html);
  for (const item of temp.querySelectorAll('li')) {
    const check = item.querySelector(':scope > input');
    const prefix = check ? (check.checked ? '[x] ' : '[ ] ') : item.parentElement.tagName === 'OL' ?
      (Array.from(item.parentElement.children).indexOf(item)+1)+'. ' : '• ';
    check?.remove();
    item.prepend(prefix);
    item.append('\n');
  }
  for (const line of temp.querySelectorAll('br,p,div,h1,h2,h3')) line.append('\n');
  return temp.textContent.trim();
}
const headingOf = note => note.title.trim() || 'Untitled note';
const date = new Intl.DateTimeFormat(undefined,{dateStyle:'medium'});

export function mount(host) {
  host.classList.add('ky-notes','app-stack');
  const prefs = readState('notes',{folders:[],sort:'modified'});
  const notes = new Map();
  const noteMap = new Map();
  const status = statusLine();
  const search = input('Search notes','search','',{placeholder:'Search notes'});
  const folders = node('div',{className:'notes-folders'});
  const noteList = node('div',{className:'notes-list'});
  const editor = node('div',{className:'notes-editor'});
  const workspace = node('div',{className:'notes-workspace'},folders,noteList,editor);
  let active = '', folder = 'all', disposed = false, loading = true, saving = false;
  let selection = null, screen = 'folders', saveTimer, currentEditor;
  const foldersTitle = node('h2',{text:'Folders',attrs:{tabindex:'-1'}});
  const listTitle = node('h2',{attrs:{tabindex:'-1'}});
  const folderEntries = node('nav',{className:'folder-buttons',attrs:{'aria-label':'Notes folders'}});
  const folderTools = node('div',{className:'notes-folder-tools'});
  const listEntries = node('div',{className:'notes-list-entries'});
  const urls = new Set();

  const releaseUrls = () => {
    for (const url of urls) URL.revokeObjectURL(url);
    urls.clear();
  };

  const sorts = [['modified','Last edited'],['created','Date created'],['name','Name']];
  const sort = actionMenu('Sort notes','↕',sorts.map(([key,label]) => [label,() => {
    prefs.sort = key; writeState('notes',prefs); drawList();
    for (const choice of sort.querySelectorAll('button')) choice.setAttribute('aria-pressed',String(choice.textContent===label));
  },{'aria-pressed':String(prefs.sort===key)}]));
  const newNote = button('New note',() => {
    const now = Date.now();
    const note = {id:id(),title:'',html:'',folder:['all','trash'].includes(folder) ? '' : folder,created:now,modified:now,deleted:0,pinned:false,attachments:[]};
    if (folder === 'trash') { folder = 'all'; drawFolders(); }
    search.value = '';
    notes.set(note.id,note);
    changed(note,true);
    openNote(note.id,true);
  },{class:'app-primary'});
  const folderBack = button('‹ Folders',() => showPane('folders',foldersTitle),{class:'notes-back'});
  const folderHeader = node('div',{className:'notes-pane-header'},foldersTitle,
    iconButton('New folder','+',()=>editFolder()));
  folders.append(folderHeader,folderEntries,folderTools);
  const listHeader = node('div',{className:'notes-pane-header'},listTitle,sort,newNote);
  noteList.append(folderBack,listHeader,node('div',{className:'notes-search'},icon('search'),search),listEntries);
  host.dataset.notesPane = screen;
  host.append(workspace,status);
  host.addEventListener('click',closeOtherMenus);
  document.addEventListener('click',closeMenusOutside);
  document.addEventListener('keydown',closeMenuOnEscape);
  newNote.disabled = true;
  search.addEventListener('input',drawList);

  function changed(note, immediate = false) {
    note.modified = Date.now();
    noteMap.set(note.id,note);
    clearTimeout(saveTimer);
    status.textContent = 'Saving…';
    if (immediate) void flush();
    else saveTimer = setTimeout(flush,275);
  }

  async function flush() {
    clearTimeout(saveTimer);
    if (saving || !noteMap.size) return;
    saving = true;
    try {
      while (noteMap.size) {
        const batch = [...noteMap.values()].map(note => structuredClone(note));
        noteMap.clear();
        try { await transaction('readwrite',store => { let last; for (const note of batch) last = store.put(note); return last; }); }
        catch (error) {
          for (const note of batch) if (!noteMap.has(note.id)) noteMap.set(note.id,note);
          throw error;
        }
      }
      status.textContent = 'Saved on this device';
    } catch (error) {
      status.replaceChildren(text('Could not save your changes. Check browser storage and try again.'),button('Retry save',flush));
    } finally { saving = false; }
  }

  function visibleNotes() {
    const term = search.value.trim().toLocaleLowerCase();
    const view = [...notes.values()].filter(note => {
      const matchesFolder = term && folder !== 'trash' ? !note.deleted :
        folder === 'trash' ? note.deleted : !note.deleted && (folder === 'all' || folder === note.folder);
      return matchesFolder && (!term || (note.title+' '+noteText(note.html)).toLocaleLowerCase().includes(term));
    });
    return view.sort((a,b) => Number(b.pinned)-Number(a.pinned) ||
      (prefs.sort === 'name' ? headingOf(a).localeCompare(headingOf(b)) : b[prefs.sort]-a[prefs.sort]));
  }

  function iconButton(label,symbol,action,attrs={}) {
    return button(symbol,action,{class:'notes-icon','aria-label':label,title:label,...attrs});
  }
  function actionMenu(label,symbol,actions) {
    const trigger = node('summary',{text:symbol,attrs:{'aria-label':label,title:label}});
    const options = node('div',{className:'notes-menu-items'});
    const menu = node('details',{className:'notes-menu'},trigger,options);
    for (const [name,act,attrs] of actions) {
      options.append(button(name,()=>{
        menu.open = false;
        trigger.focus({preventScroll:true});
        act();
      },attrs));
    }
    return menu;
  }
  function closeOtherMenus(event) {
    const keep = event.target.closest('.notes-menu');
    for (const item of host.querySelectorAll('.notes-menu[open]')) if (item !== keep) item.open = false;
  }
  function closeMenusOutside(event) {
    if (!host.contains(event.target)) closeOtherMenus(event);
  }
  function closeMenuOnEscape(event) {
    if (event.key !== 'Escape') return;
    const menu = host.querySelector('.notes-menu[open]');
    if (menu && !host.querySelector('dialog[open]')) {
      event.preventDefault();
      menu.open = false;
      menu.querySelector('summary').focus();
    }
  }
  function showPane(next,heading) {
    screen = next;
    host.dataset.notesPane = next;
    if (heading) heading.focus({preventScroll:true});
  }
  function updateCounts() {
    const counts = new Map([['all',0],['trash',0]]);
    for (const note of notes.values()) {
      if (note.deleted) counts.set('trash',counts.get('trash')+1);
      else {
        counts.set('all',counts.get('all')+1);
        if (note.folder) counts.set(note.folder,(counts.get(note.folder)??0)+1);
      }
    }
    for (const count of folderEntries.querySelectorAll('[data-count]'))
      count.textContent = counts.get(count.dataset.count) ?? 0;
  }
  function drawFolders() {
    const options = [['all','All notes','notes'],...prefs.folders.map(item=>[item.id,item.name,'folder']),['trash','Recently Deleted','trash']];
    folderEntries.replaceChildren();
    for (const [key,label,glyph] of options) {
      const entry = button('',() => chooseFolder(key),{class:'notes-folder-choice','aria-pressed':String(key === folder)});
      entry.append(icon(glyph),node('span',{text:label}),node('small',{attrs:{'data-count':key,'aria-hidden':'true'}}));
      folderEntries.append(entry);
    }
    updateCounts();
    const current = prefs.folders.find(item => item.id === folder);
    folderTools.replaceChildren();
    if (current) folderTools.append(actionMenu('Folder actions','⋯',[
      ['Rename folder',()=>editFolder(current)],
      ['Delete folder',()=>confirmAction(host,'Delete folder','Its notes will move to All notes.',() => {
        prefs.folders = prefs.folders.filter(item=>item !== current);
        for (const note of notes.values()) if (note.folder === current.id) { note.folder = ''; changed(note); }
        writeState('notes',prefs);
        chooseFolder('all');
      }),{'data-danger':true}],
    ]));
  }

  function chooseFolder(key) {
    folder = key; active = ''; search.value = '';
    showPane('list');
    drawFolders(); drawList(); drawEditor();
    listTitle.focus({preventScroll:true});
  }

  function editFolder(current) {
    const name = input('Folder name','text',current?.name ?? '',{required:true,maxlength:80});
    const form = modal(host,current ? 'Rename folder' : 'New folder',() => {
      const value = name.value.trim();
      if (!value) throw Error('Enter a folder name.');
      if (prefs.folders.some(item => item.id !== current?.id && item.name.toLocaleLowerCase() === value.toLocaleLowerCase()))
        throw Error('That folder name is already in use.');
      if (current) current.name = value;
      else prefs.folders.push({id:id(),name:value});
      writeState('notes',prefs);
      chooseFolder(current?.id ?? prefs.folders.at(-1).id);
    });
    form.body.append(field('Name',name));
    form.open();
  }

  function drawList() {
    const found = visibleNotes();
    const searching = Boolean(search.value.trim());
    listTitle.textContent = searching ? 'Search results' :
      folder === 'all' ? 'All notes' : folder === 'trash' ? 'Recently Deleted' : prefs.folders.find(item=>item.id===folder)?.name ?? 'All notes';
    listEntries.replaceChildren();
    updateCounts();
    if (loading) { listEntries.append(text('Loading your notes…')); return; }
    if (!found.length) listEntries.append(text(searching ? 'No matching notes.' : 'No notes here.'));
    for (const [label,group] of [['Pinned',found.filter(note=>note.pinned&&folder!=='trash')],
      ['Notes',found.filter(note=>!note.pinned||folder==='trash')]]) {
      if (!group.length) continue;
      if (label==='Pinned'||(folder!=='trash'&&found.some(note=>note.pinned))) listEntries.append(node('h3',{text:label}));
      for (const note of group) {
        const option = button('',()=>openNote(note.id),{class:'notes-note-choice','aria-pressed':String(note.id === active)});
        option.append(node('strong',{text:headingOf(note)}),node('span',{className:'notes-note-preview'},
          node('time',{text:date.format(note.modified),attrs:{datetime:new Date(note.modified).toISOString()}}),
          node('span',{text:noteText(note.html).replace(/\s+/g,' ').slice(0,76) || 'No additional text'})));
        listEntries.append(option);
      }
    }
  }

  function openNote(key, focus = false) {
    active = key; showPane('editor');
    drawList(); drawEditor();
    if (focus) editor.querySelector('input[aria-label="Note title"]')?.focus();
    else editor.querySelector('.notes-back')?.focus({preventScroll:true});
  }

  function editorCommand(editable, command, value) {
    editable.focus({preventScroll:true});
    if (selection && editable.contains(selection.commonAncestorContainer)) {
      const selected = window.getSelection();
      selected.removeAllRanges(); selected.addRange(selection);
    }
    document.execCommand(command,false,value);
    editable.dispatchEvent(new Event('input'));
  }

  function drawEditor() {
    releaseUrls();
    selection = null;
    currentEditor = null;
    editor.replaceChildren();
    const note = notes.get(active);
    if (!note) { editor.append(text('Select a note, or create one.')); return; }
    const back = button('‹ Notes',()=>showPane('list',listTitle),{class:'notes-back','aria-label':'Back to notes'});
    if (note.deleted) {
      editor.append(back,title(headingOf(note)),text('Recoverable until '+date.format(note.deleted+retention)+'.'),
        row(button('Restore',()=>{
          note.deleted = 0;
          if (note.folder && !prefs.folders.some(item=>item.id === note.folder)) note.folder='';
          changed(note,true); chooseFolder('all'); openNote(note.id);
        }),button('Delete permanently',()=>confirmAction(host,'Permanently delete note?',headingOf(note),async () => {
          await flush();
          await transaction('readwrite',store=>store.delete(note.id));
          noteMap.delete(note.id); notes.delete(note.id); active=''; showPane('list',listTitle); drawList(); drawEditor();
        }),{'data-danger':true})));
      const content = node('div',{className:'note-content'});
      content.innerHTML = sanitise(note.html);
      for (const box of content.querySelectorAll('input')) box.disabled = true;
      editor.append(content);
      return;
    }
    const name = input('Note title','text',note.title,{placeholder:'Untitled note',maxlength:300});
    const edited = node('div',{className:'note-content',attrs:{contenteditable:'true',role:'textbox','aria-multiline':'true','aria-label':'Note body',spellcheck:'true'}});
    edited.innerHTML = sanitise(note.html);
    currentEditor = edited;
    const format = actionMenu('Text style','Aa',[['Body','p'],['Heading','h1'],['Subheading','h2'],['Quote','blockquote']]
      .map(([label,tag])=>[label,()=>editorCommand(edited,'formatBlock',tag)]));
    format.addEventListener('mousedown',event=>event.preventDefault());
    const commands = [['B','Bold','bold'],['I','Italic','italic'],['U','Underline','underline'],['• List','Bullet list','insertUnorderedList'],['1. List','Numbered list','insertOrderedList']];
    const controls = node('div',{className:'notes-format-bar',attrs:{role:'group','aria-label':'Formatting'}},format,...commands.map(([label,aria,cmd]) => {
      const control=iconButton(aria,label,()=>editorCommand(edited,cmd));
      control.addEventListener('mousedown',event=>event.preventDefault());
      return control;
    }));
    const checklist = iconButton('Checklist','☑',()=>{
      edited.focus({preventScroll:true});
      const ranges = window.getSelection();
      if (selection && edited.contains(selection.commonAncestorContainer)) { ranges.removeAllRanges(); ranges.addRange(selection); }
      let anchor = ranges.anchorNode;
      let list = (anchor?.nodeType === 1 ? anchor : anchor?.parentElement)?.closest('ul');
      if (!list || !edited.contains(list)) {
        document.execCommand('insertUnorderedList');
        anchor = ranges.anchorNode;
        list = (anchor?.nodeType === 1 ? anchor : anchor?.parentElement)?.closest('ul');
      }
      if (!list || !edited.contains(list)) return;
      const turningOn = !list.hasAttribute('data-checklist');
      list.toggleAttribute('data-checklist',turningOn);
      if (!turningOn) for (const box of list.querySelectorAll(':scope > li > input')) box.remove();
      syncChecks(edited);
      edited.dispatchEvent(new Event('input'));
    });
    checklist.addEventListener('mousedown',event=>event.preventDefault());
    controls.append(checklist);
    function refreshNote() {
      note.html = sanitise(edited.innerHTML);
      note.title = name.value;
      changed(note);
      drawList();
    }
    name.addEventListener('input',refreshNote);
    edited.addEventListener('input',()=>{
      syncChecks(edited);
      refreshNote();
    });
    edited.addEventListener('change',event=>{
      if (event.target.type !== 'checkbox') return;
      event.target.toggleAttribute('checked',event.target.checked);
      refreshNote();
    });
    edited.addEventListener('paste',event=>{
      const files = [...(event.clipboardData?.files ?? [])];
      if (files.length) { event.preventDefault(); addFiles(files); return; }
      event.preventDefault();
      const html = event.clipboardData?.getData('text/html');
      if (html) document.execCommand('insertHTML',false,sanitise(html));
      else document.execCommand('insertText',false,event.clipboardData?.getData('text/plain') ?? '');
    });
    edited.addEventListener('drop',event=>{
      event.preventDefault();
      const files = [...(event.dataTransfer?.files ?? [])];
      if (files.length) addFiles(files);
    });
    edited.addEventListener('dragover',event=>event.preventDefault());

    function moveNote() {
      const picker = node('dialog',{className:'system-dialog notes-move-dialog',attrs:{'aria-label':'Move note'}});
      const choices = node('div',{className:'app-stack'},title('Move note'));
      for (const [key,label] of [['','No folder'],...prefs.folders.map(item=>[item.id,item.name])]) {
        const choice = button(label,()=>{
          note.folder=key; changed(note,true); drawList(); picker.close();
        },{class:'list-choice','aria-pressed':String(note.folder===key)});
        choices.append(choice);
      }
      choices.append(button('Cancel',()=>picker.close()));
      picker.append(choices); host.append(picker);
      picker.addEventListener('close',()=>picker.remove(),{once:true});
      picker.showModal();
    }
    async function noteAction(action) {
      const content = headingOf(note)+'\n\n'+noteText(note.html);
      try {
        if (action === 'duplicate') {
          const clone = {...structuredClone(note),id:id(),title:headingOf(note)+' copy',created:Date.now(),pinned:false};
          notes.set(clone.id,clone); changed(clone,true); openNote(clone.id);
        }
        if (action === 'copy') { await copyText(content); status.textContent='Copied to clipboard'; }
        if (action === 'share') {
          if (navigator.share) await navigator.share({title:headingOf(note),text:content});
          else { await copyText(content); status.textContent='Sharing is unavailable here. Note text copied.'; }
        }
        if (action === 'txt') download(content,saveName(headingOf(note),'txt'));
        if (action === 'html') await exportHtml(note);
        if (action === 'delete') { note.deleted=Date.now(); changed(note,true); active=''; showPane('list',listTitle); drawList(); drawEditor(); }
      } catch (error) {
        if (error.name !== 'AbortError') status.textContent = error.message || 'This action could not be completed.';
      }
    }
    const more = actionMenu('Note actions','⋯',[
      [note.pinned ? 'Unpin note' : 'Pin note',()=>{
        note.pinned=!note.pinned; changed(note,true); drawList();
        more.querySelector('button').textContent=note.pinned ? 'Unpin note' : 'Pin note';
      }],
      ['Move to folder',moveNote],['Duplicate',()=>noteAction('duplicate')],
      ['Copy text',()=>noteAction('copy')],['Share',()=>noteAction('share')],
      ['Export HTML',()=>noteAction('html')],['Export text',()=>noteAction('txt')],
      ['Move to Recently Deleted',()=>noteAction('delete'),{'data-danger':true}],
    ]);
    const picker = input('Add attachments','file','',{multiple:true,hidden:true});
    picker.addEventListener('change',()=>{ addFiles([...picker.files]); picker.value=''; });
    const files = node('div',{className:'note-files'});
    function addFiles(items) {
      if (!items.length) return;
      for (const file of items) note.attachments.push({id:id(),name:file.name,type:file.type,blob:file});
      changed(note,true);
      showFiles();
    }
    function showFiles() {
      releaseUrls();
      files.replaceChildren();
      for (const file of note.attachments) {
        const card = node('div',{className:'note-file'});
        if (previewable.test(file.type)) {
          const url = URL.createObjectURL(file.blob);
          urls.add(url);
          card.append(node('img',{attrs:{src:url,alt:file.name,loading:'lazy'}}));
        }
        card.append(row(button(file.name,()=>download(file.blob,file.name),{'aria-label':'Download '+file.name}),
          button('Remove',()=>{ note.attachments=note.attachments.filter(item=>item!==file); changed(note,true); showFiles(); },
            {'aria-label':'Remove '+file.name})));
        files.append(card);
      }
    }
    const attach = iconButton('Attach files','',()=>picker.click());
    attach.append(icon('attach'));
    const share = iconButton('Share note','',()=>noteAction('share'));
    share.append(icon('share'));
    const editorActions = node('div',{className:'notes-editor-actions'},attach,share,more);
    const editorHeader = node('div',{className:'notes-editor-toolbar'},back,controls,editorActions);
    const stamp = node('time',{className:'notes-editor-date',text:date.format(note.modified)});
    editor.append(editorHeader,picker,node('div',{className:'notes-paper'},stamp,name,edited,files));
    showFiles();
  }

  function rememberSelection() {
    const selectionNow = window.getSelection();
    if (currentEditor && selectionNow?.rangeCount && currentEditor.contains(selectionNow.anchorNode))
      selection = selectionNow.getRangeAt(0).cloneRange();
  }

  document.addEventListener('selectionchange',rememberSelection);
  window.addEventListener('pagehide',flush);
  drawFolders(); drawList(); drawEditor();
  void transaction('readonly',store=>store.getAll()).then(async records=>{
    if (disposed) return;
    for (const note of records) {
      if (note.deleted && note.deleted+retention <= Date.now()) await transaction('readwrite',store=>store.delete(note.id));
      else notes.set(note.id,note);
    }
    if (disposed) return;
    loading=false; newNote.disabled=false; drawList();
  }).catch(()=>{ loading=false; drawList(); status.textContent='Notes storage is unavailable in this browser.'; });
  return () => {
    disposed=true; releaseUrls(); void flush();
    document.removeEventListener('selectionchange',rememberSelection);
    document.removeEventListener('click',closeMenusOutside);
    document.removeEventListener('keydown',closeMenuOnEscape);
    window.removeEventListener('pagehide',flush);
  };
}

function syncChecks(editor) {
  for (const item of editor.querySelectorAll('ul[data-checklist] > li')) {
    const boxes = [...item.querySelectorAll(':scope > input')];
    if (!boxes.length) item.prepend(node('input',{attrs:{type:'checkbox','aria-label':'Checklist item',contenteditable:'false'}}));
    else for (const duplicate of boxes.slice(1)) duplicate.remove();
  }
}

async function exportHtml(note) {
  const wrapper = node('div',{},node('h1',{text:headingOf(note)}));
  const content = node('div');
  content.innerHTML = sanitise(note.html);
  wrapper.append(content);
  for (const file of note.attachments) {
    const url = await new Promise((resolve,reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(previewable.test(file.type) ? file.blob : new Blob([file.blob],{type:'application/octet-stream'}));
    });
    if (previewable.test(file.type)) wrapper.append(node('img',{attrs:{src:url,alt:file.name,style:'max-width:100%'}}));
    wrapper.append(node('p',{},node('a',{text:file.name,attrs:{href:url,download:file.name}})));
  }
  download('<!doctype html><meta charset="utf-8"><title>KyOS note</title>'+wrapper.innerHTML,saveName(headingOf(note),'html'),'text/html;charset=utf-8');
}
