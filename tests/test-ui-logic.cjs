const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
let count=0;const test=(name,fn)=>{fn();count++;console.log('PASS',name)};
const els=new Map(),get=id=>{if(!els.has(id)){let classes=new Set();els.set(id,{style:{},dataset:{},value:'',checked:false,innerHTML:'',textContent:'',classList:{add:c=>classes.add(c),remove:c=>classes.delete(c),contains:c=>classes.has(c),toggle(c,v){if(v??!classes.has(c))classes.add(c);else classes.delete(c)}},focus(){},dispatchEvent(){},closest(){return get('startBlock')}})}return els.get(id)};
const context=vm.createContext({ModalManager:{open:id=>get(id).style.display='flex',close:id=>get(id).style.display='none',getTopModal:()=>({id:'todo-modal'}),captureSnapshot(){},isOpen:()=>true},localStorage:{getItem:()=>null,setItem(){}},document:{getElementById:get,querySelector:()=>get('startBlock')},setTimeout(){},Event:class{},App:{currentContext:{},updateView(){},scheduleNextTick(){}},DeleteModal:{open:t=>get('deleteText').textContent=t},FullCompleteModal:{open:t=>get('fullText').textContent=t},AllFullCompleteModal:{open:t=>get('allText').textContent=t}});
const run=s=>vm.runInContext(s,context);
for(const f of ['../docs/script/effectDefinitions.js','../docs/script/soundDefinitions.js','../docs/script/colorSettings.js','../docs/script/choiceMenu.js','../docs/script/store.js','../docs/script/renderer.js','../docs/script/todoModal.js','../docs/script/taskManager.js'])run(fs.readFileSync(require('node:path').resolve(__dirname,f),'utf8'));
run(`const today=TaskDate.toKey(),past=TaskDate.toKey(new Date(Date.now()-86400000)),older=TaskDate.toKey(new Date(Date.now()-2*86400000)); 
const make=(id,date,props={})=>TaskFactory.create({id,name:id,scheduledDate:date,start:'07:00',end:'18:00',hasTime:true,taskType:'check',isCarryOver:true,...props});
const old=make('old',past,{start:'19:00',end:'20:00',fromDailyId:'routine',notifyOverride:'end',endNotified:true}), earliest=make('earliest',older,{hasTime:false,end:'23:59'}), short=make('short',today,{hasTime:false,end:'23:59'}), full=make('full',today,{start:'06:00',end:'16:00'});
TodoStore.currentData={todos:[short,full,old,earliest]};TodoStore.saveCurrent=()=>{};
`);
function html(mode='incomplete',sort='start',tasks='[short,full,old,earliest]'){run(`TodoRenderer.renderCurrent(${tasks},'${sort}','${mode}')`);return get('current-list').innerHTML}
function rows(h){return [...h.matchAll(/<div class="([^"]*todo-item[^"]*)">([\s\S]*?)(?=<div class="[^"]*todo-item|$)/g)].map(m=>({cls:m[1],html:m[2],id:m[2].match(/class="todo-name" title="([^"]+)"/)[1]}))}
test('palette: UI color literals are centralized and warning, danger and complete interaction roles are distinct',()=>{
 const read=name=>fs.readFileSync(require('node:path').resolve(__dirname,'../docs/',name),'utf8');
 const base=read('css/base.css'),palette=[...base.matchAll(/:root(?:, \[data-theme-[^\]]+\])?\s*\{([^}]+)\}/g)].map(m=>m[1]).join('\n');
 const values=Object.fromEntries([...palette.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(m=>[m[1],m[2].trim()]));
 assert.equal(values['--warning-color'],'#d93025');assert.equal(values['--danger-color'],'#d93025');
 assert.equal(values['--complete-interaction-color'],'#7ac5f7');
 const components=read('css/components.css'),modal=read('css/modal.css'),toast=read('css/toast.css');
 const index=read('index.html').replace(/<meta name="theme-color"[^>]+>/,'');
 const renderer=read('script/renderer.js');
 for(const [name,source] of [['base',base.replace(/^(?::root(?:\[data-color-mode="(?:light|dark)"\])?(?:\[data-theme-[^\]]+\]|, \[data-theme-[^\]]+\])?|\[data-theme-(?:main|complete|warning)="[a-z-]+"\]|:root\[data-color-mode="dark"\]\[data-theme-[^\]]+\],\n:root\[data-color-mode="dark"\] \[data-theme-[^\]]+\])\s*\{[^}]+\}/gm,'')],['components',components],['modal',modal],['toast',toast],['index',index],['renderer',renderer]]){
  const code=source.replace(/\/\*[\s\S]*?\*\//g,'').replace(/<!--[\s\S]*?-->/g,'');
  assert.doesNotMatch(code,/#(?:[a-f0-9]{8}|[a-f0-9]{6}|[a-f0-9]{4}|[a-f0-9]{3})(?![\w-])|rgba?\(\s*\d+\s*,/i,name);
 }
 for(const rule of ['.todo-item.overdue {','.todo-item.completed-item.overdue-completed {']){
  assert.match(components.slice(components.indexOf(rule),components.indexOf('}',components.indexOf(rule))),/var\(--warning-color\)/,rule);
 }
 assert.match(components,/\.todo-badge\.badge-red\s*\{[^}]*var\(--warning-text\)[^}]*var\(--warning-background\)/);
 assert.match(components,/\.delete-btn\s*\{\s*color: var\(--danger-color\)/);
 assert.match(components,/\.check-btn:hover\s*\{[^}]*var\(--complete-interaction-color\)/);
 assert.match(components,/\.check-btn:active\s*\{[^}]*var\(--complete-interaction-color\)/);
 assert.match(modal,/\.primary-btn\.data-danger-action\s*\{[^}]*var\(--danger-color\)/);
 assert.match(index,/background: var\(--danger-color\); color: var\(--danger-foreground\)/);
 assert.match(index,/var\(--primary-logo-start\).*var\(--primary-logo-middle\).*var\(--primary-logo-end\)/);
});
test('PWA manifest uses fixed neutral theme color, retaining background, identity and icons',()=>{
 const read=name=>fs.readFileSync(require('node:path').resolve(__dirname,'../docs/',name),'utf8');
 const manifest=JSON.parse(read('manifest.webmanifest'));
 assert.equal(manifest.theme_color,'#212428');
 assert.equal(manifest.background_color,'#f8f9fa');
 assert.equal(manifest.start_url,'./');assert.equal(manifest.scope,'./');assert.equal(manifest.display,'standalone');
 assert.deepEqual(manifest.icons,[
  {src:'images/icon-192.png',sizes:'192x192',type:'image/png'},
  {src:'images/icon-512.png',sizes:'512x512',type:'image/png'}
 ]);
 const index=read('index.html');
 assert.match(index,/<link rel="manifest" href="manifest\.webmanifest">/);
 assert.match(index,/<meta name="theme-color" id="app-theme-color" content="#1a73e8">/);
});
test('completed Todo backgrounds are neutral for both on-time and overdue completion, not palette colors',()=>{
 const base=fs.readFileSync(require('node:path').resolve(__dirname,'../docs/css/base.css'),'utf8');
 const css=fs.readFileSync(require('node:path').resolve(__dirname,'../docs/css/components.css'),'utf8');
 const neutral=base.match(/:root\s*\{([^}]+)\}/)[1];
 assert.match(neutral,/--completed-task-background: #f8f9fa;/);
 assert.equal([...base.matchAll(/--completed-task-background\s*:/g)].length,2);
 assert.match(base,/\:root\[data-color-mode="dark"\]\s*\{[^}]*--completed-task-background: #292D31;/);
 assert.doesNotMatch(base,/--complete-background\s*:/);
 const rule=selector=>css.slice(css.indexOf(selector),css.indexOf('}',css.indexOf(selector)));
 assert.match(rule('.todo-item.completed-item {'),/background: var\(--completed-task-background\)/);
 assert.match(rule('.todo-item.completed-item.overdue-completed {'),/background-color: var\(--completed-task-background\)/);
 assert.match(rule('.todo-item.completed-item {'),/border-left-color: var\(--complete-color\)/);
 assert.match(rule('.todo-item.completed-item.overdue-completed {'),/border-left-color: var\(--warning-color\)/);
 assert.match(rule('.todo-item.overdue {'),/background-color: var\(--warning-background\)/);
});
test('complete text palette: badges, headings and action menus share text; filled buttons use separate palette colors',()=>{
 const read=name=>fs.readFileSync(require('node:path').resolve(__dirname,'../docs/',name),'utf8');
 const base=read('css/base.css'),css=read('css/components.css'),index=read('index.html'),renderer=read('script/renderer.js');
 const expected={
  'light-blue':['#307ABB','#7DC3F2','#183A55','#7AC5F7'],
  'light-pink':['#B25589','#EFBFD7','#55293E','#E48AB7'],
  'light-purple':['#8165AD','#C3ADEE','#412B69','#AC9AD8'],
  'lime':['#61802F','#B6D982','#344C19','#A7D26C'],
  'light-yellow':['#927018','#F1D888','#5A4210','#ECC96B']
 };
 for(const [id,values] of Object.entries(expected)){
  const sel='[data-theme-complete="'+id+'"] {';
  const rule=base.slice(base.indexOf(sel),base.indexOf('}',base.indexOf(sel)));
  const tokens=['--complete-text','--complete-color','--complete-foreground','--complete-interaction-color'];
  for(const [i,key] of tokens.entries())assert.equal(rule.match(new RegExp(key+':\\s*([^;]+);'))?.[1].toUpperCase(),values[i],id+' '+key);
 }
 assert.doesNotMatch(base+'\n'+css,/--complete-badge-text/);
 assert.match(css,/\.todo-badge\.badge-green\s*\{[^}]*color: var\(--complete-text\)/);
 assert.match(css,/\.dropdown button\.complete-btn\s*\{[^}]*color: var\(--complete-text\);[^}]*font-weight: bold/);
 assert.equal([...index.matchAll(/<h3 style="color: var\(--complete-text\); font-weight: bold;">(?:全て)?完全完了しますか？/g)].length,2);
 assert.equal([...index.matchAll(/id="(?:all-)?full-complete-confirm"[^>]*background: var\(--complete-action-background\); color: var\(--complete-action-foreground\)/g)].length,2);
 assert.match(renderer,/class="add-btn" style="background: var\(--complete-action-background\); color: var\(--complete-action-foreground\)/);
 assert.equal([...renderer.matchAll(/class="complete-btn" onclick="App\.(?:confirmFullComplete|completeTodo)\(/g)].length,2);
 assert.match(css,/\.todo-badge\.badge-red\s*\{[^}]*color: var\(--warning-text\)/);
 assert.match(css,/\.check-btn:hover\s*\{[^}]*color: var\(--complete-foreground\)/);
 assert.match(css,/\.check-btn:active\s*\{[^}]*color: var\(--complete-foreground\)/);
});
test('dark filled actions and section lines: 25% muted accent, independent of left lines, swatches and interaction colors',()=>{
 const read=name=>fs.readFileSync(require('node:path').resolve(__dirname,'../docs/',name),'utf8');
 const base=read('css/base.css'),css=read('css/components.css'),renderer=read('script/renderer.js');
 const root=base.match(/:root\s*\{([^}]+)\}/)[1];
 for(const role of ['primary','complete']){
  assert.match(root,new RegExp('--'+role+'-action-background: var\\(--'+role+'-color\\);'));
  assert.match(root,new RegExp('--'+role+'-action-foreground: var\\(--'+role+'-foreground\\);'));
 }
 const variables=rule=>Object.fromEntries([...rule.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(m=>[m[1],m[2].toUpperCase()]));
 const neutral=variables(base.match(/:root\[data-color-mode="dark"\]\s*\{([^}]+)\}/)[1]);
 const mix=(hex,card)=>'#'+hex.slice(1).match(/../g).map((c,i)=>Math.round(parseInt(c,16)*.75+parseInt(card.slice(1+2*i,3+2*i),16)*.25).toString(16).padStart(2,'0')).join('').toUpperCase();
 const lum=hex=>hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
 const expectedLogos={
  blue:['#3F83DD','#5B9DEB','#7EB5F6'],
  pink:['#C75D8E','#D979A5','#EBA2C1'],
  purple:['#956DDB','#AE89E7','#C6A9F0'],
  green:['#4BA77F','#70B994','#9CD4B6'],
  yellow:['#C9A23A','#D2B556','#E4CD83'],
 };
 const expectedLightEffects={
  'light-blue':'190, 225, 255',
  'light-pink':'244, 210, 227',
  'light-purple':'213, 198, 243',
  'lime':'204, 228, 168',
  'light-yellow':'245, 228, 172',
 };
 const expectedDarkEffects={
  'light-blue':'137, 181, 219',
  'light-pink':'208, 136, 172',
  'light-purple':'150, 120, 209',
  'lime':'150, 197, 81',
  'light-yellow':'214, 184, 88',
 };
 for(const [role,palette,prefix] of [['main',['blue','pink','purple','green','yellow'],'primary'],['complete',['light-blue','light-pink','light-purple','lime','light-yellow'],'complete']]){
  for(const id of palette){
   const selector='[data-theme-'+role+'="'+id+'"] {';
   const light=variables(base.slice(base.indexOf(selector),base.indexOf('}',base.indexOf(selector))));
   const darkStart=base.indexOf(':root[data-color-mode="dark"] '+selector);
   const dark=variables(base.slice(darkStart,base.indexOf('}',darkStart)));
   const color=dark['--'+prefix+'-color']??light['--'+prefix+'-color'];
   const bg=dark['--'+prefix+'-action-background'];
   const fg=dark['--'+prefix+'-action-foreground']??neutral['--'+prefix+'-action-foreground'];
   assert.equal(bg,mix(color,neutral['--card-bg']),id);
   assert.ok((lum(bg)+.05)/(lum(fg)+.05)>=4.5,id+' contrast');
   if(role==='main')assert.deepEqual(['start','middle','end'].map(key=>dark['--primary-logo-'+key]),expectedLogos[id],id+' logo');
   else{
    assert.equal(light['--complete-effect-rgb'],expectedLightEffects[id],id+' light effect');
    assert.equal(dark['--complete-effect-rgb'],expectedDarkEffects[id],id+' dark effect');
   }
  }
 }
 assert.match(base,/\.section-header\s*\{[^}]*border-bottom: 2px solid var\(--primary-action-background\)/);
 for(const selector of ['.primary-btn {','#shop-setup {']){
  const rule=css.slice(css.indexOf(selector),css.indexOf('}',css.indexOf(selector)));
  assert.match(rule,/background: var\(--primary-action-background\);/);
  assert.match(rule,/color: var\(--primary-action-foreground\);/);
 }
 const settings=css.slice(css.indexOf('#notify-setup {'),css.indexOf('}',css.indexOf('#notify-setup {')));
 assert.match(settings,/background: var\(--card-bg\);/);
 assert.match(settings,/color: var\(--primary-text\);/);
 assert.match(settings,/border: 1px solid var\(--primary-action-background\);/);
 assert.match(renderer,/sectionHeader\.style\.borderBottomColor = 'var\(--complete-action-background\)'/);
 assert.match(css,/\.todo-item\s*\{[^}]*border-left: 5px solid var\(--primary-color\)/);
 assert.match(read('css/modal.css'),/\.theme-swatch\[data-theme-main\] \{ --swatch-color: var\(--primary-color\)/);
 assert.match(read('css/modal.css'),/\.theme-swatch\[data-theme-complete\] \{ --swatch-color: var\(--complete-color\)/);
});
test('schedule review and highlight follow warning while system gray, skipped gray and danger red stay independent',()=>{
 const read=name=>fs.readFileSync(require('node:path').resolve(__dirname,'../docs/',name),'utf8');
 const base=read('css/base.css'),components=read('css/components.css'),toast=read('css/toast.css'),modal=read('css/modal.css');
 const rule=(css,selector)=>css.slice(css.indexOf(selector),css.indexOf('}',css.indexOf(selector))+1);
 for(const property of ['color','background','text'])assert.ok(base.includes('--attention-'+property+': var(--warning-'+property+');'));
 assert.match(base,/--highlight-color: var\(--warning-color\)/);
 for(const opacity of [78,65])assert.ok(base.includes('--highlight-glow: color-mix(in srgb, var(--highlight-color) '+opacity+'%, transparent);'));
 assert.match(rule(components,'.future-todo-row.source-missing {'),/background: var\(--attention-background\);[\s\S]*border-left-color: var\(--attention-color\);/);
 assert.match(rule(components,'.future-todo-row.source-missing .future-todo-type {'),/color: var\(--attention-text\)/);
 assert.match(rule(components,'.future-todo-row.schedule-skipped {'),/background: var\(--skip-background\);[\s\S]*border-left-color: var\(--skip-color\);/);
 assert.match(rule(components,'.future-todo-row.todo-highlighted {'),/border-left-color: var\(--highlight-color\);[\s\S]*0 0 0 2px var\(--highlight-ring\), 0 0 0 3px var\(--highlight-color\),[\s\S]*0 0 10px 3px var\(--highlight-glow\)/);
 assert.doesNotMatch(rule(components,'.future-todo-row.todo-highlighted {'),/background:/);
 assert.ok(components.indexOf('.future-todo-row.todo-highlighted {')>components.indexOf('.future-todo-row.schedule-skipped {'));
 assert.match(rule(toast,'.toast-item.toast-attention {'),/background: var\(--attention-background\);[\s\S]*border-left-color: var\(--attention-color\);[\s\S]*color: var\(--attention-toast-text\)/);
 assert.match(rule(modal,'.notification-warning {'),/var\(--system-warning-text\)/);
 const dark=rule(base,':root[data-color-mode="dark"] {');
 for(const [token,color] of [['system-warning-background','#30353B'],['system-warning-color','#9AA5B0'],['danger-color','#F28B82'],['skip-color','#9AA5B0']])assert.ok(dark.includes('--'+token+': '+color+';'));
 for(const token of ['attention-color','attention-background','attention-text','highlight-color'])assert.doesNotMatch(dark,new RegExp('--'+token+':'));
});
test('theme swatch labels scale from 90% to the original size without changing swatch geometry',()=>{
 const css=fs.readFileSync(require('node:path').resolve(__dirname,'../docs/css/modal.css'),'utf8');
 const button=css.match(/\.theme-swatch\s*\{([^}]+)\}/)[1];
 const label=css.match(/\.theme-swatch > span:last-child\s*\{([^}]+)\}/)[1];
 assert.match(button,/font-size: 0\.72rem;/);
 assert.match(button,/min-height: 54px;/);
 assert.match(label,/font-size: clamp\(0\.648rem, 3\.24vw, 0\.72rem\);/);
 assert.match(label,/overflow-wrap: anywhere;/);
 assert.doesNotMatch(label,/white-space:\s*nowrap/);
 assert.match(css,/\.theme-swatch-dot\s*\{[^}]*width: 24px;[^}]*height: 24px;/);
 assert.match(css,/\.theme-choices\s*\{[^}]*grid-template-columns: repeat\(5, minmax\(0, 1fr\)\)/);
});
test('complete button shadow: normal stays neutral, colored hover and press use 45% complete interaction RGB',()=>{
 const base=fs.readFileSync(require('node:path').resolve(__dirname,'../docs/css/base.css'),'utf8');
 const css=fs.readFileSync(require('node:path').resolve(__dirname,'../docs/css/components.css'),'utf8');
 assert.match(base,/--complete-interaction-shadow-color: color-mix\(in srgb, var\(--complete-interaction-color\) 45%, black\)/);
 const rule=selector=>css.slice(css.indexOf(selector),css.indexOf('}',css.indexOf(selector)));
 assert.match(rule('.check-btn {'),/box-shadow: 0 2px 0 rgba\(var\(--check-shadow-rgb\), 0.35\), 0 3px 5px rgba\(var\(--check-shadow-rgb\), 0.15\)/);
 assert.match(rule('.check-btn:hover {'),/0 2px 0 color-mix\(in srgb, var\(--complete-interaction-shadow-color\) 35%, transparent\),\s*0 3px 5px color-mix\(in srgb, var\(--complete-interaction-shadow-color\) 15%, transparent\)/);
 assert.match(rule('.check-btn:active {'),/box-shadow: 0 1px 1px color-mix\(in srgb, var\(--complete-interaction-shadow-color\) 18%, transparent\)/);
 assert.match(rule('.check-btn:active {'),/transform: translateY\(2px\)/);
});
test('both modes: dates, sorted first and end/start within date',()=>{for(const mode of ['incomplete','completed'])for(const sort of ['start','end']){const r=rows(html(mode,sort));assert.deepEqual(r.map(x=>x.id),['earliest','old','full','short']);for(const x of r.slice(0,2)){assert.ok(x.cls.includes('past-date-item'));assert.match(x.html,/class="time-date">\d{4}\/\d{2}\/\d{2}/);assert.ok(!x.html.includes('class="time-end"'))}assert.match(r[2].html,/class="time-end">16:00/);assert.match(r[3].html,/class="time-end"><\/span>/)}});
test('date rows never emit end time, even when originally timed',()=>{for(const mode of ['incomplete','completed']){const r=rows(html(mode,'start','[old,short]'));assert.ok(!r[0].html.includes('time-end'));assert.match(r[1].html,/class="time-end"><\/span>/)}});
test('past timed tasks overdue; start-only past task not overdue',()=>{let r=rows(html());assert.ok(r.find(x=>x.id==='old').cls.includes('overdue'));assert.ok(!r.find(x=>x.id==='earliest').cls.includes('overdue'));r=rows(html('completed','start','[{...old,completedTime:"07:00"},earliest]'));assert.ok(r.find(x=>x.id==='old').html.includes('badge-red'));assert.ok(r.find(x=>x.id==='earliest').html.includes('badge-green'))});
test('past modal shows name,date,carry; normal modal restores controls',()=>{run('App.currentContext={todoId:"old",isCurrentEdit:true};TodoModal.open(null,"old",{isStartLocked:true})');assert.equal(get('todo-scheduled-date-group').classList.contains('hidden'),false);assert.equal(get('past-todo-note').classList.contains('hidden'),false);assert.match(get('input-todo-scheduled-date').value,/^\d{4}\/\d{2}\/\d{2}$/);assert.equal(get('carry-over-group').classList.contains('hidden'),false);for(const id of ['todo-time-picker-group','todo-has-time-group','task-type-group','notify-override-group'])assert.ok(get(id).classList.contains('hidden'));run('App.currentContext={todoId:"short",isCurrentEdit:true};TodoModal.open(null,"short",{isStartLocked:true})');assert.ok(get('todo-scheduled-date-group').classList.contains('hidden'));assert.ok(get('past-todo-note').classList.contains('hidden'));for(const id of ['todo-time-picker-group','todo-has-time-group','task-type-group','notify-override-group'])assert.ok(!get(id).classList.contains('hidden'))});
test('past editing does not read hidden time or change original attributes',()=>{run('App.currentContext={todoId:"old",isCurrentEdit:true};TodoModal.open(null,"old",{isStartLocked:true});TodoModal.getTime=()=>{throw Error("hidden time accessed")}');get('input-todo-name').value='edited';get('input-is-carry-over').checked=false;run('TaskManager.handleSave()');assert.deepEqual(JSON.parse(run('JSON.stringify(TodoStore.currentData.todos.find(t=>t.id==="old"))')),JSON.parse(run('JSON.stringify({...old,name:"edited",isCarryOver:false})')))});
test('past revert preserves planned date and original fields',()=>{run('const beforeRevert=TodoStore.currentData.todos.find(t=>t.id==="old");beforeRevert.isCompleted=true;beforeRevert.completedTime="07:00";App.currentContext={todoId:"old",isRevert:true};TodoModal.open(null,"old",{isStartLocked:true,isRevert:true});TaskManager.handleSave()');const v=JSON.parse(run('JSON.stringify(TodoStore.currentData.todos.find(t=>t.name==="edited"))')),old=JSON.parse(run('JSON.stringify(beforeRevert)'));assert.notEqual(v.id,old.id);assert.deepEqual(v,{...old,id:v.id,isCompleted:false,isFullCompleted:false,isDeleted:false,endNotified:false,completedTime:null})});
test('delete/full/all confirmation shows planned date for past',()=>{run('const restored=TodoStore.currentData.todos.find(t=>t.name==="edited");TaskManager.deleteCurrentTodo(restored.id);TaskManager.confirmFullComplete(restored.id);restored.isCompleted=true;short.isCompleted=true;TaskManager.confirmAllFullComplete()');const date=run('past.replace(/-/g,"/")');for(const id of ['deleteText','fullText','allText'])assert.ok(get(id).textContent.includes(date))});
test('CSS compact rules explicitly exclude date rows in both breakpoints',()=>{const css=fs.readFileSync(require('node:path').resolve(__dirname,'../docs/css/components.css'),'utf8');const compact=css.slice(css.indexOf('終了時間が全て非表示の場合の空白削減'));const lines=compact.split(/\r?\n/).filter(x=>x.includes('#current-list'));assert.equal(lines.length,6);for(const line of lines){assert.ok(line.includes(':has(> .todo-item:not(.past-date-item) .time-end:not(:empty))'));assert.match(line,/> \.todo-item(?:\.no-action)?:not\(\.past-date-item\)/)}assert.ok(css.includes('.todo-time .time-date {'));});
console.log(count+' UI logic groups passed');

test('all full-complete button appears for one and multiple eligible rows, but not zero or incomplete mode',()=>{
 for(const t of ['[old]','[short,full]'])assert.equal((html('completed','start',t).match(/App.confirmAllFullComplete\(\)/g)||[]).length,1);
 assert.ok(!html('completed','start','[]').includes('App.confirmAllFullComplete()'));
 assert.ok(!html('incomplete','start','[short]').includes('App.confirmAllFullComplete()'));
});
console.log('TOTAL with new tests: '+count);

function runScroll({id='section-current',top=20,bottom=50,width=100,height=30,sectionTop=0,scrollY=500,viewport=600,reduced=false,missing=false,noHeading=false}={}){
 const calls=[];
 const section={querySelector:sel=>{assert.equal(sel,'.section-header h2');return noHeading?null:{getBoundingClientRect:()=>({top,bottom,width,height})}},getBoundingClientRect:()=>({top:sectionTop})};
 const original=context.document.getElementById;
 context.document.getElementById=key=>key===id?(missing?null:section):original(key);
 context.window={scrollY,innerHeight:viewport,matchMedia:q=>{assert.equal(q,'(prefers-reduced-motion: reduce)');return {matches:reduced}},scrollTo:o=>calls.push(JSON.parse(JSON.stringify(o)))};
 try{run('TodoRenderer.scrollSectionIntoViewIfNeeded('+JSON.stringify(id)+')')}finally{context.document.getElementById=original}
 return calls;
}
test('fully visible heading including viewport boundaries does not move',()=>{for(const [top,bottom] of [[0,30],[20,50],[570,600]])assert.deepEqual(runScroll({top,bottom}),[])});
test('partial and complete clipping above or below scroll to section top plus margin',()=>{
 for(const [top,bottom,sectionTop] of [[-10,20,-30],[-40,-10,-60],[580,610,560],[620,650,600]])assert.deepEqual(runScroll({top,bottom,sectionTop}),[{top:500+sectionTop-12,behavior:'smooth'}]);
});
test('generic section ID, reduced motion, scroll clamp, missing and hidden sections',()=>{
 assert.deepEqual(runScroll({id:'section-completed',top:-40,bottom:-10,sectionTop:-100,scrollY:20,reduced:true}),[{top:0,behavior:'instant'}]);
 for(const o of [{missing:true},{noHeading:true},{height:0},{width:0}])assert.deepEqual(runScroll({...o,top:-10,bottom:20}),[]);
});
console.log('STEP4 TOTAL: '+count);

test('incomplete menus have edit, complete, delete in that order with semantic color for both task types',()=>{
 const h=html('incomplete','start','[{...short,taskType:"check",isCompleted:false},{...full,taskType:"duration"},{...old,isCompleted:false}]');
 for(const id of ['short','full','old']){
 const menu=h.match(new RegExp('id="menu-incomplete-'+id+'">([\\s\\S]*?)</div>'))?.[1];
 assert.ok(menu);
 const buttons=Array.from(menu.matchAll(/<button[^>]*>([^<]*)<\/button>/g),m=>m[1]);
 assert.deepEqual(buttons,['編集','完了','削除']);
 assert.ok(menu.includes('class="complete-btn" onclick="App.completeTodo(\''+id+'\')">完了'));
 }
 assert.equal((h.match(/class="check-btn"/g)||[]).length,2);
 assert.ok(!html('completed','start','[short]').includes('App.completeTodo('));
});
console.log('STEP5 TOTAL: '+count);

test('future rows sort by date first, then selected time, with start-only time and edit/delete only',()=>{
 const future=run('TaskDate.tomorrowKey()');
 const late=run('TaskDate.tomorrowKey(new Date(Date.now()+86400000))');
 run(`const futureRows=[
   make('last',"${late}",{isAdhoc:true,start:'00:00',end:'01:00'}),
   make('starts-early',"${future}",{isAdhoc:true,start:'08:00',end:'20:00'}),
   make('ends-early',"${future}",{isAdhoc:true,start:'09:00',end:'10:00',taskType:'duration'}),
   make('start-only',"${future}",{isAdhoc:true,start:'12:00',end:'23:59',hasTime:false})
 ];`);
 for(const [sort,expected] of [['start',['starts-early','ends-early','start-only','last']],['end',['ends-early','starts-early','start-only','last']]]){
   run(`TodoRenderer.renderFuture(futureRows,"${sort}")`);
   const h=get('future-list').innerHTML;
   assert.deepEqual([...h.matchAll(/class="todo-name" title="([^"]+)"/g)].map(m=>m[1]),expected);
   assert.match(h,/<span class="future-todo-time">12:00<\/span>/);
   assert.match(h,/<span class="future-todo-time">09:00 ～ 10:00<\/span>/);
   assert.match(h,/自動完了/);assert.match(h,/チェック/);assert.match(h,/未来のTodoに追加/);
   assert.equal((h.match(/App.editFutureTodo/g)||[]).length,4);assert.equal((h.match(/App.deleteFutureTodo/g)||[]).length,4);
   assert.ok(!h.includes('completeTodo'));
 }
 run('TodoRenderer.renderFuture([],"start")');assert.match(get('future-list').innerHTML,/未来のTodoに追加/);
});
test('future and promoted current names render as text, not HTML',()=>{
 run('const special=make("special",TaskDate.tomorrowKey(),{isAdhoc:true,name:\'a"<b>&\'});TodoRenderer.renderFuture([special],"start")');
 assert.match(get('future-list').innerHTML,/title="a&quot;&lt;b&gt;&amp;">a&quot;&lt;b&gt;&amp;<\/div>/);
 run('TodoRenderer.renderCurrent([{...special,scheduledDate:today}],"start","incomplete")');
 assert.match(get('current-list').innerHTML,/title="a&quot;&lt;b&gt;&amp;">a&quot;&lt;b&gt;&amp;<\/div>/);
});
test('same-day upcoming row renders editable/deletable menu until its planned start',()=>{
 const now='2026-12-05T12:00:00+09:00';
 run(`const sameDay=make('same-day',"2026-12-05",{isAdhoc:true,start:'12:01',end:'13:00'});
 TodoRenderer.renderFuture([sameDay],"start",new Date("${now}"))`);
 const h=get('future-list').innerHTML;assert.match(h,/2026\/12\/05/);assert.match(h,/12:01 ～ 13:00/);
 assert.match(h,/App.editFutureTodo\('same-day'\)/);assert.match(h,/App.deleteFutureTodo\('same-day'\)/);
});
test('postponed schedule rows have future edit/delete menus, ordinary protected source rows do not',()=>{
 const now='2026-12-05T12:00:00+09:00';
 run(`const delayed=make('delayed',"2026-12-05",{fromDailyId:"daily",isAdhoc:false,isScheduleDetached:true,start:'13:00',end:'14:00'});
 const protectedSource=make('protected-source',"2026-12-06",{fromWeeklyId:"weekly",isAdhoc:false,start:'13:00',end:'14:00'});
 TodoRenderer.renderFuture([delayed,protectedSource],"start",new Date("${now}"))`);
 const h=get('future-list').innerHTML;
 assert.match(h,/App.editFutureTodo\('delayed'\)/);assert.match(h,/App.deleteFutureTodo\('delayed'\)/);
 assert.doesNotMatch(h,/App.(?:edit|delete)FutureTodo\('protected-source'\)/);
});
test('Todo modal header preserves title width and uses natural wrapping for one validation warning',()=>{
 const html=fs.readFileSync(require('node:path').resolve(__dirname,'../docs/index.html'),'utf8');
 const css=fs.readFileSync(require('node:path').resolve(__dirname,'../docs/css/modal.css'),'utf8');
 assert.match(html,/<h3 id="modal-title">[^<]*<\/h3>\s*<div id="todo-error-msg" role="alert"><\/div>/);
 assert.match(html,/<input type="date" id="input-future-date" aria-describedby="todo-error-msg" required>/);
 assert.doesNotMatch(html,/id="(?:time|date)-error-msg"/);
 assert.doesNotMatch(css,/#(?:time|date)-error-msg/);
 const title=css.match(/#modal-title\s*\{([^}]+)\}/)[1];
 const warning=css.match(/#todo-error-msg\s*\{([^}]+)\}/)[1];
 assert.match(title,/flex:\s*0 0 auto/);assert.match(title,/white-space:\s*nowrap/);
 assert.match(warning,/flex:\s*1 1 0/);assert.match(warning,/min-width:\s*0/);assert.match(warning,/white-space:\s*normal/);
});
test('daily and weekly menus use edit, weekday settings (weekly only), date override, delete; shared deletion separator',()=>{
    const originalAll=context.document.querySelectorAll,originalCreate=context.document.createElement;
    const grid=get('week-grid'),columns=[];
    grid.appendChild=node=>columns.push(node);
    context.document.createElement=()=>({innerHTML:''});
    context.document.querySelectorAll=()=>[];
    try{
        run('TodoRenderer.renderDaily([make("daily-menu",null)], [1], "start");TodoRenderer.renderGrid({0:[],1:[make("weekly-menu",null)],2:[],3:[],4:[],5:[],6:[]},["日","月","火","水","木","金","土"],1)');
        const buttonLabels=html=>Array.from(html.matchAll(/<button[^>]*>([^<]*)<\/button>/g),m=>m[1]);
        const daily=get('daily-list-container').innerHTML.match(/id="menu-daily-daily-menu">([\s\S]*?)<\/div>/)[1];
        const weekly=columns[1].innerHTML.match(/id="menu-weekly-menu">([\s\S]*?)<\/div>/)[1];
        assert.deepEqual(buttonLabels(daily),['編集','特定日を変更','予定をスキップ','削除']);
        assert.deepEqual(buttonLabels(weekly),['編集','曜日設定','特定日を変更','予定をスキップ','削除']);
        assert.match(daily,/App.openDateOverride\(null, 'daily-menu'\)/);
        assert.match(weekly,/App.openDateOverride\(1, 'weekly-menu'\)/);
        const css=fs.readFileSync(require('node:path').resolve(__dirname,'../docs/css/components.css'),'utf8');
        assert.match(css,/\.dropdown button\.delete-btn\s*\{[^}]*border-top:[^}]*margin-top:/);
    }finally{context.document.querySelectorAll=originalAll;context.document.createElement=originalCreate;}
});
console.log('WITH FUTURE UI TOTAL: '+count);

test('missing-source future colors derive from exact source and weekday, not task name or standalone status',()=>{
    run(`const reviewNow=new Date(2026,11,5,12);
    TodoStore.dailyData=[{id:"review-daily"}];TodoStore.dailyActiveDays=[0,6];
    TodoStore.data[0]=[{id:"review-week"}];
    const reviewRows=[
        make("valid","2026-12-06",{fromDailyId:"review-daily",isScheduleDetached:true,isDateOverride:true}),
        make("off-day","2026-12-07",{fromDailyId:"review-daily",isScheduleDetached:true,isDateOverride:true}),
        make("deleted","2026-12-06",{fromDailyId:"removed",isScheduleDetached:true,isDateOverride:true}),
        make("weekly-valid","2026-12-06",{fromWeeklyId:"review-week",isScheduleDetached:true,isDateOverride:true}),
        make("weekly-wrong-day","2026-12-07",{fromWeeklyId:"review-week",isScheduleDetached:true}),
        make("single","2026-12-06",{isAdhoc:true}),
        make("protected","2026-12-06",{fromDailyId:"removed"}),
        make("completed","2026-12-06",{fromDailyId:"removed",isScheduleDetached:true,isCompleted:true}),
        make("started","2026-12-05",{fromDailyId:"removed",isScheduleDetached:true})
    ];TodoRenderer.renderFuture(reviewRows,"start",reviewNow,new Set(["off-day","single"]));`);
    const row=id=>get('future-list').innerHTML.match(new RegExp('<div class="([^"]+)" data-todo-id="'+id+'">'))[1];
    for(const id of ['off-day','deleted','weekly-wrong-day'])assert.match(row(id),/source-missing/);
    for(const id of ['valid','weekly-valid','single','protected','completed','started'])assert.doesNotMatch(row(id),/source-missing/);
    for(const id of ['off-day','single'])assert.match(row(id),/todo-highlighted/);
    assert.match(get('future-list').innerHTML,/元のスケジュールが適用されていません/);
    run('TodoStore.dailyActiveDays.push(1);TodoRenderer.renderFuture(reviewRows,"start",reviewNow)');
    assert.doesNotMatch(row('off-day'),/source-missing|todo-highlighted/);
});

test('future highlight updates without rebuilding rows, returns first in rendered order and honors reduced motion',()=>{
    const rows=['a','b','c'].map(id=>get('highlight-'+id));
    rows.forEach((row,i)=>row.dataset.todoId=['a','b','c'][i]);
    const originalAll=context.document.querySelectorAll;
    context.document.querySelectorAll=selector=>{assert.equal(selector,'#future-list .future-todo-row');return rows};
    try {
        assert.equal(run('TodoRenderer.applyFutureHighlights(new Set(["c","b"]))'),rows[1]);
        assert.ok(!rows[0].classList.contains('todo-highlighted'));assert.ok(rows[1].classList.contains('todo-highlighted'));assert.ok(rows[2].classList.contains('todo-highlighted'));
        let scroll;rows[1].scrollIntoView=options=>scroll=options;
        context.window={matchMedia:()=>({matches:true})};
        run('TodoRenderer.scrollToFutureRow(TodoRenderer.applyFutureHighlights(new Set(["b"])))');
        assert.equal(scroll.block,'center');assert.equal(scroll.behavior,'instant');assert.ok(!rows[2].classList.contains('todo-highlighted'));
        context.window.matchMedia=()=>({matches:false});
        run('TodoRenderer.scrollToFutureRow(TodoRenderer.applyFutureHighlights(new Set(["b"])))');assert.equal(scroll.behavior,'smooth');
        assert.equal(run('TodoRenderer.applyFutureHighlights(new Set())'),null);assert.ok(rows.every(row=>!row.classList.contains('todo-highlighted')));
    } finally {context.document.querySelectorAll=originalAll;}
});

test('skip menu marker is shown only when configured and uses explicit source and date label',()=>{
    run('const skipMenuTask=make("skip-menu",null);');
    const plain=run('TodoRenderer.renderSkipMenuButton(skipMenuTask,null)');
    assert.match(plain,/App.openScheduleSkip\(null, 'skip-menu'\)/);assert.doesNotMatch(plain,/skip-menu-mark/);
    const active=run('TodoRenderer.renderSkipMenuButton({...skipMenuTask,skipPeriod:{startDate:"2026-12-05",endDate:"2026-12-06"}},6)');
    assert.match(active,/App.openScheduleSkip\(6, 'skip-menu'\)/);assert.match(active,/<svg class="skip-menu-mark"[^>]+aria-hidden="true"[^>]+focusable="false">/);assert.match(active,/予定をスキップ（設定中）/);
    assert.match(active,/title="2026-12-05 ～ 2026-12-06"/);assert.doesNotMatch(active,/●/);
    const css=fs.readFileSync(require('node:path').resolve(__dirname,'../docs/css/components.css'),'utf8');
    assert.match(css,/\.dropdown button\.skip-menu-button\s*\{[^}]*justify-content: space-between/);
    assert.match(css,/\.skip-menu-mark\s*\{[^}]*color: var\(--skip-mark\)/);
});
test('schedule menu triggers identify configured periods in daily and weekly rows without changing menu IDs',()=>{
    const originalAll=context.document.querySelectorAll,originalCreate=context.document.createElement;
    const grid=get('week-grid'),columns=[];
    grid.appendChild=node=>columns.push(node);
    context.document.createElement=()=>({innerHTML:''});
    context.document.querySelectorAll=()=>[];
    try{
        run(`const triggerPeriod={startDate:"2026-12-20",endDate:"2026-12-22"};
        const dailyTrigger=make("daily-trigger",null),weeklyTrigger=make("weekly-trigger",null);
        TodoRenderer.renderDaily([{...dailyTrigger,skipPeriod:triggerPeriod},make("normal",null)], [1], "start");
        TodoRenderer.renderGrid({0:[],1:[{...weeklyTrigger,skipPeriod:triggerPeriod}],2:[],3:[],4:[],5:[],6:[]},["日","月","火","水","木","金","土"],1)`);
        const daily=get('daily-list-container').innerHTML,weekly=columns[1].innerHTML;
        for(const [html,id] of [[daily,'daily-daily-trigger'],[weekly,'weekly-trigger']]){
            assert.equal([...html.matchAll(/class="skip-trigger-mark"/g)].length,1);
            assert.match(html,/role="button" tabindex="0" aria-label="操作メニュー（スキップ期間設定中）"/);
            assert.match(html,/title="スキップ期間：2026-12-20 ～ 2026-12-22"/);
            assert.ok(html.includes("App.toggleMenu('"+id+"')"));
            assert.match(html,/class="skip-trigger-mark" aria-hidden="true"/);
        }
        run('TodoRenderer.renderDaily([dailyTrigger], [1], "start");');
        assert.doesNotMatch(get('daily-list-container').innerHTML,/skip-trigger-mark|スキップ期間設定中/);
        assert.doesNotMatch(run('TodoRenderer.renderScheduleMenuTrigger({...weeklyTrigger,skipPeriod:{startDate:"2026-12-22",endDate:"2026-12-20"}},1)'),/skip-trigger-mark/);
        const css=fs.readFileSync(require('node:path').resolve(__dirname,'../docs/css/components.css'),'utf8');
        assert.match(css,/\.schedule-menu-dots\s*\{[^}]*position: relative/);
        assert.match(css,/\.skip-trigger-mark\s*\{[^}]*position: absolute[^}]*width: 8px[^}]*height: 8px[^}]*background: var\(--skip-mark\)[^}]*pointer-events: none/);
    }finally{context.document.querySelectorAll=originalAll;context.document.createElement=originalCreate;}
});
test('skipped future row shows neutral state and original type in title, distinct from missing source',()=>{
    run(`const skipUiNow=new Date(2026,11,5,12);
    TodoStore.dailyData=[{id:"skip-ui",skipPeriod:{startDate:"2026-12-05",endDate:"2026-12-06"}}];TodoStore.dailyActiveDays=[6,0];
    const skippedUi=make("skipped-ui","2026-12-05",{fromDailyId:"skip-ui",isScheduleDetached:true,taskType:"duration"});
    TodoRenderer.renderFuture([skippedUi],"start",skipUiNow,new Set(["skipped-ui"]));`);
    const html=get('future-list').innerHTML;assert.match(html,/future-todo-row schedule-skipped todo-highlighted/);assert.match(html,/スキップ期間中（自動完了）/);assert.match(html,/>スキップ<\/div>/);assert.doesNotMatch(html,/source-missing/);assert.match(html,/App.editFutureTodo/);
    run('TodoStore.dailyData=[];TodoRenderer.renderFuture([{...skippedUi,scheduledDate:"2026-12-06"}],"start",skipUiNow)');
    assert.match(get('future-list').innerHTML,/source-missing/);assert.doesNotMatch(get('future-list').innerHTML,/schedule-skipped/);
});

test('name sort groups exact names across dates, then date and start; does not mutate source',()=>{
 const result=JSON.parse(run(`JSON.stringify((()=>{
    const source=[
     make('b-late',today,{name:'夕会',start:'11:00',end:'12:00'}),
     make('a-late',today,{name:'1on1',start:'12:00',end:'13:00'}),
     make('a-old',past,{name:'1on1',start:'15:00',end:'16:00'}),
     make('b-old',past,{name:'夕会',start:'10:00',end:'11:00'}),
     make('a-early',today,{name:'1on1',start:'09:00',end:'14:00'})
    ];
    const sort=mode=>TaskSort.sort(source,mode,today).map(t=>t.id);
    return {name:sort('name'),start:sort('start'),end:sort('end'),original:source.map(t=>t.id)};
 })())`));
 assert.deepEqual(result.name,['a-old','a-early','a-late','b-old','b-late']);
 assert.deepEqual(result.start,['b-old','a-old','a-early','b-late','a-late']);
 assert.deepEqual(result.end,['b-old','a-old','b-late','a-late','a-early']);
 assert.deepEqual(result.original,['b-late','a-late','a-old','b-old','a-early']);
});
test('template name sort is Japanese-aware, numeric, and start-ordered within same name, without date priority',()=>{
 const result=JSON.parse(run(`JSON.stringify(TaskSort.sort([
  make('ka',null,{name:'かき'}),
  make('n10',null,{name:'Todo10'}),
  make('a-late',null,{name:'あさ',start:'11:00'}),
  make('n2',null,{name:'Todo2'}),
  make('a-early',null,{name:'あさ',start:'09:00'})
 ],'name').map(t=>t.id))`));
 assert.ok(result.indexOf('n2')<result.indexOf('n10'));
 assert.deepEqual(result.slice(result.indexOf('a-early'),result.indexOf('a-early')+3),['a-early','a-late','ka']);
});
test('same dates/times preserve input order and equivalent but different spellings do not split identical names',()=>{
 const result=JSON.parse(run(`JSON.stringify((()=>{
  const source=[make('a',today,{name:'あ'}),make('other',today,{name:'ア'}),make('b',today,{name:'あ'})];
  return {time:TaskSort.sort(source,'start',today).map(t=>t.id),name:TaskSort.sort(source,'name',today).map(t=>t.id)};
 })())`));assert.deepEqual(result.time,['a','other','b']);assert.equal(result.name.indexOf('b'),result.name.indexOf('a')+1);
});
