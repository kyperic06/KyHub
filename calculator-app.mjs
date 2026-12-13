import {button,confirmAction,copyText,field,input,node,readState,row,select,statusLine,tabs,text,title,writeState} from './app-kit.mjs';
import {calculate,calculateDetail,repeatCalculation,convert,measures} from './calculator-model.mjs?v=2';

const numberFormat=new Intl.NumberFormat(undefined,{maximumSignificantDigits:15});
const modes=[['standard','Standard'],['scientific','Scientific'],['convert','Convert']];
const initial={mode:'standard',degrees:true,memory:0,answer:0,expression:'',history:[],group:'Length',from:'0',to:'1',quantity:'1',lastOperation:null,solved:false};
const standard=[['AC','clear','Clear all'],['±','sign','Change sign'],['%','%','Percent'],['÷','/','Divide'],
  ['7','7'],['8','8'],['9','9'],['×','*','Multiply'],['4','4'],['5','5'],['6','6'],['−','-','Subtract'],
  ['1','1'],['2','2'],['3','3'],['+','+','Add'],['0','0'],['.','.','Decimal point'],['⌫','back','Delete last character'],['=','equals','Equals']];
const scientific=[['(', '('],[')', ')'],['π','π','Pi'],['e','e'],['Ans','ans','Previous answer'],
  ['sin','sin('],['cos','cos('],['tan','tan('],['√','sqrt(','Square root'],['∛','cbrt(','Cube root'],
  ['asin','asin('],['acos','acos('],['atan','atan('],['x²','^2','Square'],['xʸ','^','Raise to power'],
  ['log','log('],['ln','ln('],['exp','exp('],['|x|','abs(','Absolute value'],['x!','!','Factorial']];

export function mount(host) {
  const state={...initial,...readState('calculator',initial)};
  const notice=statusLine();
  const panel=node('div',{className:'app-stack'});
  host.classList.add('app-stack','iphone-calc');
  let expression,result,history,memInfo;
  let solved=state.solved;
  let historyOpen=false;
  const save=()=>{state.solved=solved;return writeState('calculator',state);};
  function draw() {
    host.replaceChildren(tabs(modes,state.mode,mode=>{ state.mode=mode; save(); draw(); },'Calculator mode'),panel,notice);
    panel.replaceChildren();
    if (state.mode === 'convert') { drawConversion(); return; }
    expression=input('Calculation','text',state.expression,{placeholder:'0',maxlength:600,spellcheck:'false',autocomplete:'off'});
    result=node('output',{className:'calc-result',attrs:{'aria-label':'Calculation result','aria-live':'polite'}});
    const screen=node('div',{className:'calc-screen'},expression,result);
    const calc=node('section',{className:'app-section app-stack calc-main'},screen);
    const memory=[['MC','Clear memory'],['MR','Recall memory'],['M+','Add to memory'],['M−','Subtract from memory']];
    memInfo=text('');
    const toggleHistory=button('History',()=>{
      historyOpen=!historyOpen;history.hidden=!historyOpen;
      toggleHistory.setAttribute('aria-expanded',String(historyOpen));
    },{'aria-expanded':String(historyOpen)});
    const copy=button('Copy',async()=>{
      try{await copyText(String(current()));notice.textContent='Result copied.';}
      catch(error){notice.textContent=error.message;}
    },{'aria-label':'Copy result'});
    calc.append(row(toggleHistory,copy),node('div',{className:'calc-memory'},...memory.map(([label,aria])=>button(label,()=>changeMemory(label),{'aria-label':aria})),memInfo));
    if (state.mode==='scientific') {
      const unit=button(state.degrees?'DEG':'RAD',()=>{
        state.degrees=!state.degrees; unit.textContent=state.degrees?'DEG':'RAD';
        unit.setAttribute('aria-label',state.degrees?'Angle unit: degrees':'Angle unit: radians');
        save(); refresh();
      },{'aria-label':state.degrees?'Angle unit: degrees':'Angle unit: radians'});
      calc.append(row(unit),keypad(scientific,'scientific-keys'));
    }
    calc.append(keypad(standard,'standard-keys'));
    expression.addEventListener('input',()=>{
      solved=false; state.expression=expression.value; save(); refresh();
    });
    expression.addEventListener('keydown',event=>{
      if (event.key==='Enter' || event.key==='=') {event.preventDefault();evaluate();}
      if (event.key==='Escape') {event.preventDefault();act('clear');}
    });
    history=node('section',{className:'app-section app-stack calc-history',attrs:{hidden:!historyOpen}});
    panel.append(node('div',{className:'calc-layout'},calc,history));
    drawHistory(); refresh();
  }

  function keypad(keys,className) {
    const area=node('div',{className:'calc-keys '+className});
    for (const [label,key,aria] of keys)
      area.append(button(label,()=>act(key),{'aria-label':aria??label,class:key==='equals'?'calc-equals':'+-*/'.includes(key)?'operator':['clear','sign','%','back'].includes(key)?'calc-function':null}));
    return area;
  }
  function current() {
    return state.expression.trim() ? calculate(state.expression,state.degrees,state.answer) : 0;
  }
  function refresh() {
    result.classList.remove('app-error');
    try { result.textContent=numberFormat.format(current()); }
    catch { result.textContent='—'; }
    memInfo.textContent='Memory '+numberFormat.format(state.memory);
  }
  function set(value) {
    const clean=value.slice(0,600);
    state.expression=clean; expression.value=clean; save(); refresh();
  }
  function insert(value) {
    const selectionStart=expression.selectionStart ?? expression.value.length;
    const selectionEnd=expression.selectionEnd ?? selectionStart;
    const fresh=solved && /^(?:\d|\.|[a-zπ(])/.test(value);
    const start=fresh?0:selectionStart, end=fresh?expression.value.length:selectionEnd;
    solved=false;
    set(expression.value.slice(0,start)+value+expression.value.slice(end));
    expression.setSelectionRange(start+value.length,start+value.length);
  }
  function act(key) {
    notice.textContent='';
    if (key==='equals') { evaluate(); return; }
    if (key==='clear') { solved=false; state.lastOperation=null; set(''); }
    else if (key==='back') {
      const end=expression.selectionEnd ?? expression.value.length;
      const start=expression.selectionStart ?? end;
      const index=start===end?Math.max(0,start-1):start;
      solved=false;
      set(expression.value.slice(0,index)+expression.value.slice(end));
      expression.setSelectionRange(index,index);
    } else if (key==='sign') {
      const value=expression.value.trim();
      const negative=value.match(/\(-((?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\)$/i);
      const last=value.match(/(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i);
      solved=false;
      if (negative) set(value.slice(0,-negative[0].length)+negative[1]);
      else if (last&&last.index===1&&value.startsWith('-')) set(last[0]);
      else if(last) set(value.slice(0,last.index)+'(-'+last[0]+')');
      else set(value.endsWith('-')?value.slice(0,-1):value+'-');
    } else insert(key);
  }
  function evaluate() {
    if(!state.expression.trim()) return;
    try {
      const entry=state.expression;
      const parsed=calculateDetail(entry,state.degrees,state.answer);
      const repeating=!parsed.lastOperation&&state.lastOperation&&(solved||/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(entry));
      const value=repeating?repeatCalculation(parsed.value,state.lastOperation):parsed.value;
      if(parsed.lastOperation)state.lastOperation=parsed.lastOperation;
      state.history.unshift({expression:repeating?entry+' '+state.lastOperation.operator+' '+(state.lastOperation.percent?state.lastOperation.operand*100+'%':state.lastOperation.operand):entry,value,degrees:state.degrees,at:Date.now()});
      state.history=state.history.slice(0,100);
      state.answer=value; solved=true; set(String(value)); drawHistory();
      notice.textContent='';
    } catch(error) { result.classList.add('app-error'); result.textContent='Error'; notice.textContent=error.message; }
  }
  function changeMemory(key) {
    try {
      if (key==='MC') state.memory=0;
      else if (key==='MR') {
        const recalled=state.memory<0 ? '('+state.memory+')' : String(state.memory);
        if (/[+*/^(-]$/.test(state.expression)) insert(recalled);
        else { solved=false; set(recalled); }
        return;
      }
      else {
        const value=state.memory+(key==='M+'?1:-1)*current();
        if(!Number.isFinite(value))throw Error('Memory is outside the supported range.');
        state.memory=Number(value.toPrecision(15));
      }
      save(); refresh();
    } catch(error) { notice.textContent=error.message; }
  }
  function drawHistory() {
    history.replaceChildren(title('History'));
    if (!state.history.length) { history.append(text('Completed calculations will appear here.')); return; }
    const list=node('div',{className:'app-list calc-history-list'});
    for (const entry of state.history) {
      const pick=button('',()=>{
        state.degrees=entry.degrees; state.expression=entry.expression; solved=false; save(); draw(); expression.focus();
      },{class:'list-choice','aria-label':'Reuse '+entry.expression});
      pick.append(node('small',{text:entry.expression}),node('strong',{text:numberFormat.format(entry.value)}));
      list.append(pick);
    }
    history.append(list,button('Clear history',()=>confirmAction(host,'Clear history?','This removes saved calculations.',()=>{
      state.history=[]; save(); drawHistory();
    },'Clear')));
  }

  function drawConversion() {
    const section=node('section',{className:'app-section app-stack conversion'});
    const group=select('Measurement',Object.keys(measures).map(name=>[name,name]),state.group);
    const units=measures[state.group].map(([name],i)=>[String(i),name]);
    const from=select('From unit',units,state.from), to=select('To unit',units,state.to);
    const quantity=input('Value to convert','number',state.quantity,{step:'any',inputmode:'decimal'});
    const output=node('output',{className:'calc-result',attrs:{'aria-label':'Converted result','aria-live':'polite'}});
    let value;
    const update=()=>{
      state.from=from.value; state.to=to.value; state.quantity=quantity.value; save();
      value=quantity.value===''?NaN:convert(Number(quantity.value),state.group,state.from,state.to);
      output.textContent=Number.isFinite(value)?numberFormat.format(value)+' '+measures[state.group][state.to][0]:'—';
    };
    group.addEventListener('change',()=>{state.group=group.value;state.from='0';state.to='1';save();draw();});
    from.addEventListener('change',update); to.addEventListener('change',update); quantity.addEventListener('input',update);
    section.append(title('Convert units'),field('Measurement',group),field('Value',quantity),node('div',{className:'form-pair'},field('From',from),field('To',to)),
      row(button('Swap units',()=>{[from.value,to.value]=[to.value,from.value];update();})),
      output,button('Copy conversion',async()=>{
        if(!Number.isFinite(value))return;
        try {await copyText(output.textContent);notice.textContent='Conversion copied.';}catch(error){notice.textContent=error.message;}
      }));
    panel.append(section); update();
  }
  function keyboard(event) {
    if(state.mode==='convert'||event.metaKey||event.ctrlKey||event.altKey||event.defaultPrevented||
        event.target.closest('input,textarea,select,[contenteditable],dialog')||document.querySelector('dialog[open]'))return;
    const key=event.key;
    if (key==='Enter' && event.target.closest('button,a'))return;
    if (/^[0-9.+\-*/^%()]$/.test(key)||['=','Enter','Escape','Backspace'].includes(key)) {
      event.preventDefault();
      if(['Enter','='].includes(key))evaluate();else act({Escape:'clear',Backspace:'back'}[key]??key);
    }
  }
  document.addEventListener('keydown',keyboard);
  draw();
  return ()=>document.removeEventListener('keydown',keyboard);
}
