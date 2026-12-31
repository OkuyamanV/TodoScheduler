const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
let count=0;function test(name,fn){fn();count++;console.log('PASS',name)}
const today='2026-12-05',past='2026-12-04',next='2026-12-06';
const legacyNotification=mode=>({useDefault:mode==='default',...Object.fromEntries(['start','end'].map(event=>[event,{inheritMethods:mode==='default',methods:mode==='default'?null:{inApp:mode==='all'||mode===event,sound:mode==='all'||mode===event},sound:'default'}]))});
const template={id:'routine',name:'routine',start:'08:00',end:'13:00',hasTime:true,taskType:'check',isCarryOver:true};
const rec=(id,date=today,props={})=>({...template,id,scheduledDate:date,...props});
const dataOf=(todos,date='Sat Dec 05 2026')=>({date,todos});
// DOMモックのCSS計算結果。実際のCSSとの一致はブラウザテストでも検証する。
const actionColors={light:{blue:'#1a73e8',pink:'#BF527F',purple:'#8055BC',green:'#31865C',yellow:'#D2A51B'},dark:{blue:'#5988C5',pink:'#B26586',purple:'#8C72B1',green:'#5C9479',yellow:'#B39B4D'}};
const week=(day,todos)=>Object.fromEntries(Array.from({length:7},(_,i)=>[i,i===day?todos:[]]));
function setup(saved={},date='2026-12-05T12:00:00+09:00',{fresh=false,width=1024,osDark=null,legacyMedia=false}={}){
 // 既存の空データを前提にしたテストと、初回起動テストを区別する。
 if(!fresh && !Object.keys(saved).length) saved={notifyConfig:{}};
 let stamp=new Date(date).getTime(), timer=0, visible=[], futureVisible=[], failSave=false;
 class FakeDate extends Date{constructor(...a){super(...(a.length?a:[stamp]))}static now(){return stamp}}
 const entries=Object.fromEntries(Object.entries(saved).map(([k,v])=>[k,JSON.stringify(v)]));
 const writes=[],sounds=[],effects=[],nodes=[],els=new Map(),stub=()=>{},callbacks=[],docListeners={},highlights=[],scrolls=[];
 function el(id=''){const classes=new Set();return {id,style:{},offsetWidth:280,children:[],hidden:false,scrollTop:0,scrollHeight:0,clientHeight:0,getBoundingClientRect:()=>({top:0,bottom:0,height:0}),appendChild(child){this.children.push(child);child.parent=this},setAttribute:stub,removeEventListener:stub,matches:()=>false,contains:()=>false,value:'',checked:false,dataset:{},classList:{contains:c=>classes.has(c),add:c=>classes.add(c),remove:c=>classes.delete(c),toggle(c,v){if(v)classes.add(c);else classes.delete(c)}},addEventListener:stub,remove(){const idx=nodes.indexOf(this);if(idx>=0)nodes.splice(idx,1);if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this)}}}
 function get(id){if(!['toast-container','toast-routine-panel','toast-routine-list','toast-priority-list','toast-toggle','toast-newest'].includes(id)&&id.startsWith('toast-'))return nodes.find(n=>n.id===id)||null;if(!els.has(id))els.set(id,el(id));return els.get(id)}
 for(const id of ['toast-routine-list','toast-priority-list']){
    const list=get(id),append=list.appendChild;
    list.appendChild=function(n){nodes.push(n);append.call(this,n)};
 }
 get('toast-routine-panel').hidden=get('toast-priority-list').hidden=true;
 const favicon=get('app-favicon'),faviconWrites=[];
 let faviconHref='images/favicon.png',reloads=0;
 favicon.getAttribute=k=>k==='href'?faviconHref:null;
 favicon.setAttribute=(k,v)=>{if(k==='href'){faviconHref=v;faviconWrites.push(v)}};
 const themeMeta=get('app-theme-color'),themeWrites=[];
 let themeColor='#1a73e8';
 themeMeta.getAttribute=k=>k==='content'?themeColor:null;
 themeMeta.setAttribute=(k,v)=>{if(k==='content'){themeColor=v;themeWrites.push(v)}};
 const doc={documentElement:{attributes:{},setAttribute(k,v){this.attributes[k]=v}},title:'TodoScheduler',getElementById:get,querySelector:()=>({value:'start'}),querySelectorAll:s=>s==='.toast-item'?[...nodes]:[],addEventListener:(type,fn)=>(docListeners[type]??=[]).push(fn),createElement:()=>el()};
 Object.entries({'input-todo-name':'edited','input-has-time':'true','input-task-type':'check','input-notify-override':'default','current-view-mode':'incomplete'}).forEach(([id,value])=>get(id).value=value);
 get('input-is-carry-over').checked=true;
 const mediaListeners=[];
 const media={matches:osDark===true,...(legacyMedia?{addListener:fn=>mediaListeners.push(fn)}:{addEventListener:(type,fn)=>{if(type==='change')mediaListeners.push(fn)}})};
 const ctx=vm.createContext({Date:FakeDate,localStorage:{getItem:k=>entries[k]??null,removeItem:k=>delete entries[k],setItem:(k,v)=>{if(failSave&&(k===(failSave===true?"currentTodoList":failSave)))throw Error("simulated write failure");entries[k]=v;writes.push(k)}},document:doc,window:{addEventListener:stub,innerWidth:width,getComputedStyle:root=>({getPropertyValue:k=>k==='--primary-action-background'?actionColors[root.attributes['data-color-mode']][root.attributes['data-theme-main']]:''}),...(osDark===null?{}:{matchMedia:q=>q==='(prefers-color-scheme: dark)'?media:{matches:width<=600}})},location:{hostname:"localhost",reload(){reloads++}},confirm:()=>true,SoundManager:{init:stub,subscribeAudioState:fn=>fn("ready"),playNotifier:(s,t)=>sounds.push(['notify',s,t]),getDurationMs:()=>1000,playComplete:(s,t)=>sounds.push(['complete',s,t])},EffectManager:{init:stub,play:id=>{if(id!=='none')effects.push(id)}},TodoRenderer:{renderCurrent:t=>visible=JSON.parse(JSON.stringify(t)),renderFuture:(t,sort,now,ids)=>{futureVisible=JSON.parse(JSON.stringify(t));highlights.push([...ids])},applyFutureHighlights:ids=>{highlights.push([...ids]);return [...ids][0]},scrollToFutureRow:row=>scrolls.push(row),renderDaily:stub,renderGrid:stub},TodoModal:{init:stub,close:stub,getTime:x=>x==='start'?'08:00':'13:00',getNotificationSettings:()=>run('NotificationSettings.normalize('+JSON.stringify(get('input-notify-override').value)+',TodoStore.notifyConfig)')},DayCopyModal:{init:stub},NotifySettingsModal:{init:stub},DeleteModal:{open:(_,cb)=>cb()},FullCompleteModal:{open:(_,cb)=>cb()},AllFullCompleteModal:{open:(_,cb)=>cb()},setTimeout:(fn,ms)=>{callbacks.push({fn,ms});return ++timer},clearTimeout:stub,setInterval:()=>++timer,clearInterval:stub});
 const run=s=>vm.runInContext(s,ctx);
 for(const file of ['../docs/script/effectDefinitions.js','../docs/script/soundDefinitions.js','../docs/script/colorSettings.js','../docs/script/store.js','../docs/script/toastManager.js','../docs/script/audioWarningToast.js','../docs/script/notifier.js','../docs/script/taskManager.js','../docs/script/dataManagement.js','../docs/script/choiceMenu.js','../docs/script/checkButtonInteraction.js','../docs/script/shopHeader.js','../docs/script/main.js'])run(fs.readFileSync(require('node:path').resolve(__dirname,file),'utf8'));
 return {run,highlights,scrolls,mediaListeners,themeWrites,themeColor:()=>themeColor,faviconWrites,faviconHref:()=>faviconHref,reloads:()=>reloads,setOSDark:matches=>{media.matches=matches;for(const fn of mediaListeners)fn({matches})},emit:(type,event)=>{for(const fn of docListeners[type]??[])fn(event)},failSave:v=>failSave=v,advance:d=>stamp=new Date(d).getTime(),records:()=>JSON.parse(run('JSON.stringify(TodoStore.currentData.todos)')),visible:()=>visible,futureVisible:()=>futureVisible,nodes,sounds,effects,doc,writes,entries,get,callbacks}
}
// Regression checks for Steps 1-2
test('local day key, leap year and invalid-date fallback',()=>{let {run}=setup();assert.equal(run('TaskDate.toKey(new Date("2026-12-04T16:00:00Z"))'),today);assert.equal(run('TaskDate.isValidKey("2024-02-29")'),true);assert.equal(run('TaskDate.isValidKey("2026-02-29")'),false);assert.equal(run('TaskDate.fromStoredDate("2026-02-30")'),today)});
test('old data migrates before rollover; valid date preserved',()=>{let h=setup({currentTodoList:dataOf([{...template,id:'old'},rec('known','2026-12-01')],'Fri Dec 04 2026')});assert.deepEqual(h.records().map(t=>t.scheduledDate),[past,'2026-12-01'])});
test('invalid legacy date uses current date',()=>{let h=setup({currentTodoList:dataOf([{...template,id:'old'}],'invalid')});assert.equal(h.records()[0].scheduledDate,today)});
test('template dates null, generated instances dated, migration idempotent',()=>{let h=setup({dailyTodo:[template],weeklyTodo:week(6,[{...template,id:'w'}])});assert.equal(h.run('TodoStore.dailyData[0].scheduledDate'),null);assert.equal(h.run('TodoStore.data[6][0].scheduledDate'),null);assert.deepEqual(h.records().map(t=>t.scheduledDate),[today,today]);let n=h.writes.length;h.run('TodoStore.migrateScheduledDates()');assert.equal(h.writes.length,n)});
test('manual creation for ad hoc/daily/weekly gets dated copies',()=>{let h=setup();for(const ctx of ['{todoId:null,isAdhoc:true}','{todoId:null,isDaily:true}','{todoId:null,dayIdx:6}'])h.run('App.currentContext='+ctx+';TaskManager.handleSave()');assert.equal(h.records().length,3);assert.ok(h.records().every(t=>t.scheduledDate===today));assert.equal(h.run('TodoStore.dailyData[0].scheduledDate'),null);assert.equal(h.run('TodoStore.data[6][0].scheduledDate'),null)});
test('edit/revert/rollover retain original date',()=>{let h=setup({currentTodoList:dataOf([rec('old',past)])});h.run('App.currentContext={todoId:"old",isCurrentEdit:true};TaskManager.handleSave();TodoStore.currentData.todos[0].isCompleted=true;App.currentContext={todoId:"old",isRevert:true};TaskManager.handleSave()');assert.equal(h.records()[0].scheduledDate,past);assert.equal(h.records()[0].isCompleted,false);h.advance('2026-12-06T12:00:00+09:00');h.run('App.updateView()');assert.equal(h.records()[0].scheduledDate,past)});
test('three daily instances, one per day',()=>{let h=setup({dailyTodo:[template]});for(const d of ['06','07']){h.advance('2026-12-'+d+'T12:00:00+09:00');h.run('App.tick();App.updateView();App.updateView()')}assert.deepEqual(h.records().map(t=>t.scheduledDate),[today,next,'2026-12-07']);assert.equal(new Set(h.records().map(t=>t.id)).size,3)});
test('weekly repeats after one week without generating skipped days',()=>{let h=setup({weeklyTodo:week(6,[template])});h.advance('2026-12-12T12:00:00+09:00');h.run('App.tick()');assert.deepEqual(h.records().map(t=>t.scheduledDate),[today,'2026-12-12'])});
test('same name/time does not merge separate sources',()=>{let h=setup({dailyTodo:[template],weeklyTodo:week(6,[{...template,id:'w1'},{...template,id:'w2'}])});assert.equal(h.records().length,3)});
test('completed/full/deleted records block today re-expansion',()=>{for(const flag of ['isCompleted','isFullCompleted','isDeleted'])for(const key of ['fromDailyId','fromWeeklyId']){let s={currentTodoList:dataOf([rec('a',today,{[flag]:true,[key]:'routine'})])};if(key==='fromDailyId')s.dailyTodo=[template];else s.weeklyTodo=week(6,[template]);let h=setup(s);h.run('App.updateView()');assert.deepEqual(h.records().map(t=>t.id),['a'])}});
test('rollover discards completed/full/deleted/noncarry, preserves today and old carry',()=>{let h=setup({currentTodoList:dataOf([rec('keep'),rec('done',today,{isCompleted:true}),rec('full',today,{isFullCompleted:true}),rec('deleted',today,{isDeleted:true}),rec('no',today,{isCarryOver:false})])});h.advance('2026-12-06T12:00:00+09:00');h.run('TodoStore.currentData.todos.push(TaskFactory.create({id:"new",scheduledDate:"2026-12-06",taskType:"check"}));App.updateView()');assert.deepEqual(h.records().map(t=>t.id),['keep','new'])});
test('source edits/deletes affect only today for both source types',()=>{for(const key of ['fromDailyId','fromWeeklyId']){let original=rec('past',past,{[key]:'routine',notifyOverride:legacyNotification('default')});let s={currentTodoList:dataOf([original,rec('today',today,{[key]:'routine'})])};let daily=key==='fromDailyId';if(daily)s.dailyTodo=[template];else s.weeklyTodo=week(6,[template]);let h=setup(s);h.run('App.currentContext={todoId:"routine",isDaily:'+daily+',dayIdx:6};TaskManager.handleSave()');assert.deepEqual(h.records()[0],original);assert.equal(h.records()[1].name,'edited');h.run(daily?'TaskManager.deleteDailyTodo("routine")':'TaskManager.deleteTodo(6,"routine")');assert.deepEqual(h.records(),[original])}});
test('daily weekday off removes only today, reenable creates today',()=>{let h=setup({dailyTodo:[template]});h.advance('2026-12-06T12:00:00+09:00');h.run('App.updateView();TodoStore.saveDailyActiveDays([1,2,3,4,5,6]);App.updateView()');assert.deepEqual(h.records().map(t=>t.scheduledDate),[today]);h.run('TodoStore.saveDailyActiveDays([0,1,2,3,4,5,6]);App.updateView()');assert.deepEqual(h.records().map(t=>t.scheduledDate),[today,next])});
test('only today auto-completes; past visible regardless of start',()=>{let h=setup({currentTodoList:dataOf([rec('today',today,{taskType:'duration',end:'11:00'}),rec('past',past,{taskType:'duration',end:'11:00'}),rec('latePast',past,{isCarryOver:false,start:'14:00',end:'15:00'}),rec('lateToday',today,{isCarryOver:false,start:'14:00',end:'15:00'})])});assert.equal(h.records()[0].isCompleted,true);assert.deepEqual(h.visible().map(t=>t.id),['past','latePast'])});
test('same-minute next day detected',()=>{let h=setup({dailyTodo:[template]});h.advance('2026-12-06T12:00:00+09:00');h.run('App.tick()');assert.equal(h.records().length,2);assert.equal(h.run('TodoStore.currentData.date'),'Sun Dec 06 2026')});
// Step 3
test('today start notifies once; past, future, completed/full/deleted are ignored',()=>{let h=setup({currentTodoList:dataOf([rec('today'),rec('past',past),rec('future',next),rec('done',today,{isCompleted:true}),rec('full',today,{isFullCompleted:true}),rec('deleted',today,{isDeleted:true})])});h.run('App.tick();App.tick()');assert.deepEqual(h.nodes.map(n=>n.id),['toast-today']);assert.deepEqual(h.sounds,[['notify','game1','start']])});
test('today end notifies once; old expired does not change endNotified',()=>{let h=setup({currentTodoList:dataOf([rec('old',past,{end:'11:00'}),rec('today',today,{end:'11:00'})])});h.run('App.tick();App.tick()');assert.deepEqual(h.nodes.map(n=>n.id),['toast-end-today']);assert.equal(h.records()[1].endNotified,true);assert.notEqual(h.records()[0].endNotified,true);assert.equal(h.sounds.length,1)});
test('normal duration end notification comes before auto-complete, fixed interval',()=>{let h=setup({currentTodoList:dataOf([rec('timed',today,{taskType:'duration',end:'12:01'})])});h.advance('2026-12-05T12:01:00+09:00');h.run('App.tick()');assert.equal(h.records()[0].isCompleted,true);assert.equal(h.records()[0].endNotified,true);assert.deepEqual(h.sounds,[['notify','game2','end']]);assert.equal(h.callbacks.at(-1).ms,10000)});
test('rollover clears old start/end toasts and both ID sets; new task notifies same tick',()=>{let h=setup({dailyTodo:[template],currentTodoList:dataOf([rec('old'),rec('removed',today,{isCarryOver:false})])});h.run('App.tick();TodoNotifier.send("end","end","end-old","chime");TodoNotifier.notifiedStartIds.add("removed");TodoNotifier.notifiedStartIds.add("orphan");TodoNotifier.unreadNotificationIds.add("end-orphan")');let oldIds=h.records().map(t=>t.id);h.advance('2026-12-06T12:00:00+09:00');h.run('App.tick()');let newId=h.records().find(t=>t.scheduledDate===next).id;assert.deepEqual(h.nodes.map(n=>n.id),['toast-'+newId]);assert.equal(h.run('TodoNotifier.notifiedStartIds.size'),1);assert.equal(h.run('TodoNotifier.unreadNotificationIds.size'),1);assert.ok(!oldIds.includes(newId));assert.ok(h.sounds.length>=1)});
test('cleanup preserves system and today toasts/IDs, keeps blinking',()=>{let h=setup({currentTodoList:dataOf([rec('new',next),rec('old')])});h.run('TodoNotifier.send("old","x","old","piano");TodoNotifier.send("end","x","end-old","chime");TodoNotifier.send("system","x","system","chime");TodoNotifier.send("new","x","new","piano");TodoNotifier.notifiedStartIds.add("new");TodoNotifier.notifiedStartIds.add("old")');h.advance('2026-12-06T12:00:00+09:00');h.run('App.updateView()');assert.deepEqual(h.nodes.map(n=>n.id),['toast-system','toast-new']);assert.equal(h.run('TodoNotifier.unreadNotificationIds.has("new")'),true);assert.equal(h.run('TodoNotifier.notifiedStartIds.has("new")'),true);assert.equal(h.run('TodoNotifier.notifiedStartIds.has("old")'),false);assert.notEqual(h.run('TodoNotifier.blinkInterval'),null)});
test('when last notification expires, title and blink restored even for manual update',()=>{let h=setup({currentTodoList:dataOf([rec('old')])});h.run('App.tick();document.title="【！】新着Todo"');h.advance('2026-12-06T12:00:00+09:00');h.run('App.updateView()');assert.equal(h.nodes.length,0);assert.equal(h.run('TodoNotifier.blinkInterval'),null);assert.equal(h.doc.title,'TodoScheduler')});
test('old toasts already animating out are also removed at rollover',()=>{let h=setup({currentTodoList:dataOf([rec('old')])});h.run('App.tick();TodoNotifier.dismiss("old")');assert.equal(h.nodes.length,1);h.advance('2026-12-06T12:00:00+09:00');h.run('App.updateView()');assert.equal(h.nodes.length,0);for(const c of h.callbacks.filter(c=>c.ms===500))c.fn();assert.equal(h.run('TodoNotifier.blinkInterval'),null)});
test('manual completion and full-completion sound/effect both unchanged for carried task',()=>{let h=setup({currentTodoList:dataOf([rec('past',past)])});h.run('TaskManager.completeTodo("past");TaskManager.confirmFullComplete("past")');assert.deepEqual(h.sounds,[['complete','game3','complete'],['complete','game4','fullComplete']]);assert.deepEqual(h.effects,['powa','confetti']);assert.equal(h.records()[0].scheduledDate,past);assert.equal(h.records()[0].isFullCompleted,true)});

// Step 5: missed-day expansion
const config=(maxMissedTaskDays=3,skipMissedTasks=false)=>({skipMissedTasks,maxMissedTaskDays});
const at=s=>new Date(s+'+09:00').getTime();
const oldData=(date,todos=[],time='18:00:00')=>({date:new Date(date+'T12:00:00+09:00').toDateString(),todos,lastTaskExpansionAt:at(date+'T'+time)});
const task=(id,start='20:00',props={})=>({...template,id,name:id,start,end:'23:59',hasTime:false,...props});
const missed=h=>h.records().filter(t=>t.scheduledDate<today);
test('config defaults, validation and persistence',()=>{let h=setup();assert.deepEqual(JSON.parse(h.run('JSON.stringify(TodoStore.taskConfig)')),config(1,true));h.run('TodoStore.saveTaskConfig({skipMissedTasks:false,maxMissedTaskDays:99})');assert.deepEqual(JSON.parse(h.entries.taskConfig),config(6));h.run('TodoStore.saveTaskConfig({maxMissedTaskDays:0})');assert.deepEqual(JSON.parse(h.entries.taskConfig),config(1));h.run('TodoStore.saveTaskConfig({maxMissedTaskDays:2.5})');assert.deepEqual(JSON.parse(h.entries.taskConfig),config(1));});
test('first run or invalid timestamp: no historical generation',()=>{for(const stamp of [undefined,null,0,-1,'invalid',1e16]){let h=setup({dailyTodo:[template],taskConfig:config(),currentTodoList:{...dataOf([], 'Fri Dec 04 2026'),lastTaskExpansionAt:stamp}});assert.equal(missed(h).length,0);assert.equal(JSON.parse(h.entries.currentTodoList).lastTaskExpansionAt,at('2026-12-05T12:00:00'));}});
test('skip true updates checkpoint and later disabling cannot restore skipped days',()=>{let h=setup({dailyTodo:[template],taskConfig:config(6,true),currentTodoList:oldData('2026-12-01')});assert.equal(missed(h).length,0);h.run('TodoStore.saveTaskConfig({skipMissedTasks:false});App.updateView()');assert.equal(missed(h).length,0);h.advance('2026-12-06T12:00:00+09:00');h.run('App.tick()');assert.deepEqual(h.records().map(t=>t.scheduledDate),[today,next]);});
test('1,3,6 day bounds: never expand more than cap and today separate',()=>{for(const n of [1,3,6]){let h=setup({dailyTodo:[template],taskConfig:config(n),currentTodoList:oldData('2026-11-20')});assert.equal(missed(h).length,n);assert.equal(h.records().length,n+1);assert.equal(h.records().at(-1).scheduledDate,today);}});
test('last active day: strict start minute boundary',()=>{let h=setup({dailyTodo:[task('before','17:59'),task('at','18:00'),task('after','18:01'),task('late','23:59')],taskConfig:config(),currentTodoList:oldData('2026-12-02')});let r=missed(h);assert.deepEqual(r.filter(t=>t.scheduledDate==='2026-12-02').map(t=>t.name),['after','late']);assert.equal(r.filter(t=>t.scheduledDate==='2026-12-03').length,4);assert.equal(r.filter(t=>t.scheduledDate==='2026-12-04').length,4);});
test('last date outside cap and earlier dates not backfilled',()=>{let h=setup({dailyTodo:[template],taskConfig:config(6),currentTodoList:oldData('2026-12-04')});assert.equal(missed(h).length,0);h=setup({dailyTodo:[template],taskConfig:config(1),currentTodoList:oldData('2026-12-02')});assert.deepEqual(missed(h).map(t=>t.scheduledDate),[past]);});
test('weekly/daily weekday filters and source namespace',()=>{const w=week(4,[task('same')]);w[5]=[task('w-fri')];let h=setup({dailyTodo:[task('same')],dailyActiveDays:[4],weeklyTodo:w,taskConfig:config(),currentTodoList:oldData('2026-12-02')});assert.deepEqual(missed(h).map(t=>[t.scheduledDate,t.fromWeeklyId,t.fromDailyId]),[['2026-12-03','same',null],['2026-12-03',null,'same'],['2026-12-04','w-fri',null]]);});
test('carry flag alone controls past expansion: valid types and future-type compatibility',()=>{let h=setup({dailyTodo:[task('check'),task('no','20:00',{isCarryOver:false}),task('duration','20:00',{taskType:'duration',isCarryOver:false,hasTime:true}),task('future-type','20:00',{taskType:'future'})],taskConfig:config(1),currentTodoList:oldData('2026-12-04')});assert.deepEqual(missed(h).map(t=>t.name),['check','future-type']);});
test('already carried beyond cap preserved; candidates exclude completed/deleted/full before rollover',()=>{let todos=[rec('ancient','2026-11-20',{fromDailyId:'routine'}),...['isCompleted','isDeleted','isFullCompleted'].map((f,i)=>rec('done'+i,past,{fromDailyId:'done'+i,[f]:true}))];let h=setup({dailyTodo:[template,...[0,1,2].map(i=>task('done'+i))],taskConfig:config(1),currentTodoList:oldData('2026-12-04',todos,'06:00:00')});assert.deepEqual(missed(h).map(t=>[t.id,t.fromDailyId]).map(([id,src])=>[id==='ancient'?'ancient':'generated',src]),[['ancient','routine'],['generated','routine']]);});
test('repeated redraw and reload do not duplicate, even if settings cap increased',()=>{let h=setup({dailyTodo:[template],taskConfig:config(1),currentTodoList:oldData('2026-12-01')});let records=h.records();h.run('App.updateView();TodoStore.saveTaskConfig({maxMissedTaskDays:6});App.updateView()');assert.deepEqual(h.records(),records);const saved=Object.fromEntries(Object.entries(h.entries).map(([k,v])=>[k,JSON.parse(v)]));let h2=setup(saved);assert.deepEqual(h2.records(),records);});
test('same day resume uses normal expansion only',()=>{let h=setup({dailyTodo:[template],taskConfig:config(),currentTodoList:oldData(today,[],'06:00:00')});assert.equal(h.records().length,1);assert.equal(h.records()[0].scheduledDate,today);});
test('day change while running and sleep gap catch up',()=>{let h=setup({dailyTodo:[task('late')],taskConfig:config()});assert.equal(h.records().length,0);h.advance('2026-12-08T21:00:00+09:00');h.run('App.tick()');assert.deepEqual(h.records().map(t=>t.scheduledDate),[today,next,'2026-12-07','2026-12-08']);});
test('completion records the confirmed click time and ignores duplicate/deleted/full-completed records',()=>{
 const h=setup({currentTodoList:dataOf([rec('click'),rec('deleted',today,{isDeleted:true}),rec('full',today,{isFullCompleted:true})])});
 h.run('App.completeTodo("click",new Date("2026-12-05T11:59:59+09:00"));App.completeTodo("click");App.completeTodo("deleted");App.completeTodo("full")');
 assert.equal(h.records().find(t=>t.id==='click').completedTime,'11:59');
 assert.deepEqual(h.sounds,[['complete','game3','complete']]);assert.deepEqual(h.effects,['powa']);
 assert.ok(h.records().filter(t=>t.id!=='click').every(t=>!t.isCompleted));
});
test('confirmed touch completion waiting for its visual never issues a new notification during a tick',()=>{
 const h=setup({currentTodoList:dataOf([rec('pending',today,{end:'12:01',endNotified:false}),rec('other',today,{end:'12:01',endNotified:false})])});
 h.run('CheckButtonInteraction.pending.set("pending",{todo:TodoStore.currentData.todos[0]})');
 h.advance('2026-12-05T12:01:00+09:00');h.run('App.tick()');
 assert.equal(h.records().find(t=>t.id==='pending').endNotified,false);
 assert.equal(h.records().find(t=>t.id==='other').endNotified,true);
 assert.ok(!h.nodes.some(n=>n.id==='toast-end-pending'));
});
test('new past instances do not auto-complete or notify; manual completion still works',()=>{let h=setup({dailyTodo:[template],taskConfig:config(1),currentTodoList:oldData('2026-12-03')});let old=missed(h)[0];h.run('App.tick()');assert.equal(h.records().find(t=>t.id===old.id).isCompleted,false);assert.ok(!h.nodes.some(n=>n.id.endsWith(old.id)));h.run('TaskManager.completeTodo('+JSON.stringify(old.id)+')');assert.equal(h.records().find(t=>t.id===old.id).isCompleted,true);});
test('month/year and leap day calendar bounds',()=>{for(const [from,to,expected] of [['2026-12-30','2027-01-02',['2026-12-30','2026-12-31','2027-01-01','2027-01-02']],['2028-02-28','2028-03-01',['2028-02-28','2028-02-29','2028-03-01']]]){let h=setup({dailyTodo:[template],taskConfig:config(6),currentTodoList:oldData(from,[],'06:00:00')},to+'T12:00:00+09:00');assert.deepEqual(h.records().map(t=>t.scheduledDate),expected);}});
test('future checkpoint: no backwards expansion or checkpoint rewind',()=>{let h=setup({dailyTodo:[template],taskConfig:config(),currentTodoList:oldData('2026-12-06')});assert.equal(missed(h).length,0);assert.equal(h.run('TodoStore.currentData.lastTaskExpansionAt'),at('2026-12-06T18:00:00'));});
test('failed write leaves checkpoint and rollover data intact; retry generates once',()=>{let h=setup({dailyTodo:[template],taskConfig:config()});const before=JSON.parse(h.entries.currentTodoList);h.advance('2026-12-08T12:00:00+09:00');h.failSave(true);assert.throws(()=>h.run('App.updateView()'),/simulated write failure/);assert.equal(h.entries.currentTodoList,JSON.stringify(before));assert.equal(h.run('TodoStore.currentData.lastTaskExpansionAt'),before.lastTaskExpansionAt);assert.equal(h.run('TodoStore.currentData.date'),before.date);h.failSave(false);h.run('App.updateView();App.updateView()');assert.deepEqual(h.records().map(t=>t.scheduledDate),[today,next,'2026-12-07','2026-12-08']);});

test('snippet fixture, replay and restore preserve original keys',()=>{const h=setup({dailyTodo:[template]});const keys=['currentTodoList','dailyTodo','dailyActiveDays','weeklyTodo','taskConfig'];const before=Object.fromEntries(keys.map(k=>[k,h.entries[k]??null]));const script=fs.readFileSync(require('node:path').resolve(__dirname,'fixtures/step5-setup.txt'),'utf8');const restore=fs.readFileSync(require('node:path').resolve(__dirname,'fixtures/step5-restore.txt'),'utf8');h.run(script);h.run(script);assert.deepEqual(JSON.parse(h.entries.todoSchedulerStep5DebugBackup),before);const fixture=Object.fromEntries(keys.filter(k=>h.entries[k]!=null).map(k=>[k,JSON.parse(h.entries[k])]));const h2=setup(fixture);assert.equal(missed(h2).length,11);h.run(restore);assert.deepEqual(Object.fromEntries(keys.map(k=>[k,h.entries[k]??null])),before);assert.equal(h.entries.todoSchedulerStep5DebugBackup,undefined);});
// Sound Step6-1
test('same tick all end before all start including newly expanded, only one batch write for flags',()=>{
 const h=setup({currentTodoList:dataOf([rec('first',today,{start:'12:01',end:'13:00'}),rec('e1',today,{end:'12:01',taskType:'duration'}),rec('e2',today,{end:'12:01'}),rec('last',today,{start:'12:01',end:'14:00'})]),dailyTodo:[{...template,id:'newDaily',start:'12:01',end:'14:00'}]});
 h.advance('2026-12-05T12:01:00+09:00');h.run('App.tick()');
 const id=h.records().find(t=>t.fromDailyId==='newDaily').id;
 assert.deepEqual(h.nodes.map(n=>n.id),['toast-end-e1','toast-end-e2','toast-first','toast-last','toast-'+id]);
 assert.deepEqual(h.sounds.map(x=>x[2]),['end','end','start','start','start']);
 assert.equal(h.records().find(t=>t.id==='e1').isCompleted,true);
 assert.ok(h.records().filter(t=>['e1','e2'].includes(t.id)).every(t=>t.endNotified));
 const length=h.sounds.length;h.run('App.tick();App.updateView()');assert.equal(h.sounds.length,length);
 assert.equal(h.callbacks.filter(c=>c.ms===10000).length,2);
});
test('check saves end flags once, no duration dependency, no repeats',()=>{
 const h=setup({currentTodoList:dataOf([rec('a',today,{end:'11:00'}),rec('b',today,{end:'11:01'})])});
 h.run('SoundManager.getDurationMs=()=>{throw Error("duration must never be called")}');let prev=h.writes.length;h.run('TodoNotifier.check(TodoStore.currentData.todos)');assert.equal(h.writes.length-prev,1);assert.equal(h.nodes.length,2);h.run('TodoNotifier.check(TodoStore.currentData.todos)');assert.equal(h.nodes.length,2);assert.equal(h.writes.length-prev,1);
});
test('edit rejects already-ended duration instead of instantly completing, valid edit still completes naturally',()=>{
 const h=setup({currentTodoList:dataOf([rec('edit',today,{taskType:'duration',end:'14:00'})])});
 h.get('input-task-type').value='duration';
 const before=h.entries.currentTodoList;
 for(const end of ['11:59','12:00']){
  h.run('TodoModal.getTime=k=>k==="start"?"08:00":'+JSON.stringify(end)+';App.currentContext={todoId:"edit",isCurrentEdit:true};TaskManager.handleSave()');
  assert.equal(h.entries.currentTodoList,before);assert.match(h.get('todo-error-msg').textContent,/終了時間は現在時刻より後/);assert.deepEqual(h.sounds,[]);
 }
 h.run('TodoModal.getTime=k=>k==="start"?"08:00":"12:01";TaskManager.handleSave()');
 assert.equal(h.records()[0].isCompleted,false);
 h.advance('2026-12-05T12:01:00+09:00');h.run('App.tick()');
 assert.equal(h.records()[0].endNotified,true);assert.equal(h.records()[0].isCompleted,true);assert.equal(h.sounds.at(-1)[2],'end');
});
test('editing future end resets old start and end toasts immediately, new start without fade delay',()=>{
 const h=setup({currentTodoList:dataOf([rec('edit',today,{end:'11:00',endNotified:true})])});
 h.run('TodoNotifier.send("old start","x","edit","game1");TodoNotifier.send("old end","x","end-edit","game2");TodoNotifier.dismiss("edit");App.currentContext={todoId:"edit",isCurrentEdit:true};TaskManager.handleSave()');
 assert.deepEqual(h.nodes.map(n=>n.id),['toast-edit']);assert.equal(h.records()[0].endNotified,false);
 for(const c of h.callbacks.filter(c=>c.ms===500))c.fn();
 assert.deepEqual(h.nodes.map(n=>n.id),['toast-edit']);assert.equal(h.run('TodoNotifier.notifiedStartIds.has("edit")'),true);
});
test('daily and weekly edits immediately detect eligible current copies; past not notified',()=>{
 for(const daily of [true,false]){
  const sourceKey=daily?'fromDailyId':'fromWeeklyId', s={currentTodoList:dataOf([rec('past',past,{[sourceKey]:'routine'}),rec('today',today,{[sourceKey]:'routine',end:'14:00'})])};
  if(daily)s.dailyTodo=[template];else s.weeklyTodo=week(6,[template]);
  const h=setup(s);h.run('TodoModal.getTime=k=>k==="start"?"08:00":"11:00";App.currentContext={todoId:"routine",isDaily:'+daily+',dayIdx:6};TaskManager.handleSave()');
  assert.deepEqual(h.nodes.map(n=>n.id),['toast-end-today']);assert.equal(h.records().find(t=>t.id==='past').endNotified,undefined);
 }
});
test('full completion closes only matching end notification, batch closes matching end notifications too',()=>{
 const h=setup({currentTodoList:dataOf([rec('a',today,{isCompleted:true}),rec('b',today,{isCompleted:true}),rec('c',today,{isCompleted:true}),rec('other',today,{end:'11:00'})])});
 h.run('for(const id of ["a","b","c","other"])TodoNotifier.send("end","x","end-"+id,"game2");TodoNotifier.send("system","x","system","game2");TodoStore.currentData.todos.find(t=>t.id==="other").endNotified=true;TaskManager.confirmFullComplete("a")');
 for(const c of h.callbacks.filter(c=>c.ms===500))c.fn();
 assert.deepEqual(h.nodes.map(n=>n.id),['toast-end-b','toast-end-c','toast-end-other','toast-system']);
 h.run('TaskManager.confirmAllFullComplete()');for(const c of h.callbacks.filter(c=>c.ms===500))c.fn();
 assert.deepEqual(h.nodes.map(n=>n.id),['toast-end-other','toast-system']);assert.ok(h.records().filter(t=>['a','b','c'].includes(t.id)).every(t=>t.isFullCompleted));
 assert.ok(!h.records().find(t=>t.id==='other').isFullCompleted);assert.equal(h.run('TodoNotifier.blinkInterval!==null'),true);
});
test('end flags rolled back on storage failure and retry sends each once',()=>{
 const h=setup({currentTodoList:dataOf([rec('a',today,{end:'11:00'}),rec('b',today,{end:'11:00'})])});
 h.failSave(true);assert.throws(()=>h.run('TodoNotifier.check(TodoStore.currentData.todos)'),/simulated write failure/);assert.equal(h.nodes.length,0);assert.ok(h.records().every(t=>!t.endNotified));
 h.failSave(false);h.run('TodoNotifier.check(TodoStore.currentData.todos);TodoNotifier.check(TodoStore.currentData.todos)');assert.equal(h.nodes.length,2);assert.ok(h.records().every(t=>t.endNotified));
});
test('individual overrides and no end for start-only, past excluded',()=>{
 const h=setup({notifyConfig:{startNotify:false,endNotify:false},currentTodoList:dataOf([rec('a',today,{notifyOverride:'all',end:'11:00'}),rec('b',today,{notifyOverride:'start'}),rec('c',today,{notifyOverride:'none'}),rec('d',today,{notifyOverride:'end',hasTime:false,end:'23:59'}),rec('old',past,{notifyOverride:'all',end:'11:00'})])});
 h.run('App.tick()');assert.deepEqual(h.nodes.map(n=>n.id),['toast-end-a','toast-b']);
});
test('end of task clears start history and unread but retains end notification',()=>{let h=setup({currentTodoList:dataOf([rec('a',today,{start:'11:00',end:'13:00'})])});h.run('App.tick()');assert.equal(h.run('TodoNotifier.notifiedStartIds.has("a")'),true);h.advance('2026-12-05T13:00:00+09:00');h.run('App.tick()');assert.equal(h.run('TodoNotifier.notifiedStartIds.has("a")'),false);for(const c of h.callbacks.filter(c=>c.ms===500))c.fn();assert.deepEqual(h.nodes.map(x=>x.id),['toast-end-a']);assert.equal(h.run('TodoNotifier.unreadNotificationIds.has("a")'),false);assert.equal(h.run('TodoNotifier.unreadNotificationIds.has("end-a")'),true);assert.equal(h.records()[0].endNotified,true)});
test('finished task cleans up start notification even if it has no toast',()=>{let h=setup({currentTodoList:dataOf([rec('a',today,{start:'11:00',end:'13:00'})])});h.run('TodoNotifier.showNotification=()=>{};App.tick()');assert.equal(h.run('TodoNotifier.unreadNotificationIds.has("a")'),true);h.advance('2026-12-05T13:00:00+09:00');h.run('App.tick()');assert.equal(h.run('TodoNotifier.unreadNotificationIds.has("a")'),false);assert.equal(h.run('TodoNotifier.unreadNotificationIds.has("end-a")'),true);assert.equal(h.run('TodoNotifier.notifiedStartIds.has("a")'),false)});
test('OFF still checks start and end, saves end history and excludes past day',()=>{let h=setup({notifyConfig:{showToast:false},currentTodoList:dataOf([rec('a'),rec('b',today,{end:'11:00'}),rec('old',past)])});h.run('App.tick();App.tick()');assert.equal(h.nodes.length,0);assert.deepEqual(h.sounds.map(s=>s[2]),['end','start']);assert.equal(h.records().find(t=>t.id==='b').endNotified,true);assert.equal(h.run('TodoNotifier.unreadNotificationIds.size'),2);h.advance('2026-12-06T12:00:00+09:00');h.run('App.updateView()');assert.equal(h.run('TodoNotifier.unreadNotificationIds.size'),0);assert.equal(h.run('TodoNotifier.blinkInterval'),null)});
console.log(count+' test groups passed');

test('zero eligible completed tasks: no dialog, storage, sound or effect',()=>{
 const h=setup({currentTodoList:dataOf([rec('incomplete'),rec('full',today,{isCompleted:true,isFullCompleted:true}),rec('deleted',today,{isCompleted:true,isDeleted:true})])});
 const baseline=h.writes.length;
 h.run('AllFullCompleteModal.open=()=>{throw Error("unexpected dialog")};TaskManager.confirmAllFullComplete()');
 assert.equal(h.writes.length,baseline);assert.deepEqual(h.effects,[]);assert.deepEqual(h.sounds,[]);
});
test('one eligible task: confirmation, cancel without modification, confirm with one effect and sound',()=>{
 const h=setup({notifyConfig:{startNotify:false,endNotify:false},currentTodoList:dataOf([rec('eligible',past,{name:'single',isCompleted:true}),rec('uncompleted'),rec('deleted',today,{isCompleted:true,isDeleted:true}),rec('full',today,{isCompleted:true,isFullCompleted:true})])});
 h.run('let modalText,confirmCallback;AllFullCompleteModal.open=(text,cb)=>{modalText=text;confirmCallback=cb};TodoNotifier.send("end","x","end-eligible","none");TodoNotifier.send("end","x","end-uncompleted","none")');
 const baseline=h.records(),writes=h.writes.length,sounds=h.sounds.length;
 h.run('TaskManager.confirmAllFullComplete()');
 assert.equal(h.run('modalText'),'single  2026/12/04');
 assert.deepEqual(h.records(),baseline);assert.equal(h.writes.length,writes);assert.equal(h.sounds.length,sounds);assert.deepEqual(h.effects,[]);
 // Simulated cancellation: discard callback and reopen.
 h.run('confirmCallback=null;TaskManager.confirmAllFullComplete();confirmCallback()');
 assert.equal(h.records().find(t=>t.id==='eligible').isFullCompleted,true);
 for(const t of h.records().filter(t=>t.id!=='eligible')) assert.deepEqual(t,baseline.find(x=>x.id===t.id));
 assert.deepEqual(h.effects,['confetti']);assert.deepEqual(h.sounds.slice(sounds),[['complete','game4','fullComplete']]);
 for(const c of h.callbacks.filter(c=>c.ms===500))c.fn();
 assert.ok(!h.nodes.some(n=>n.id==='toast-end-eligible'));
 assert.ok(h.nodes.some(n=>n.id==='toast-end-uncompleted'));
});
test('single automatic completion follows same all-complete flow with sound/effect disabled',()=>{
 const h=setup({notifyConfig:{fullCompleteSound:false,fullCompleteEffect:false,startNotify:false,endNotify:false},currentTodoList:dataOf([rec('timed',today,{taskType:'duration',end:'11:00'})])});
 assert.equal(h.records()[0].isCompleted,true);
 h.run('TaskManager.confirmAllFullComplete()');
 assert.equal(h.records()[0].isFullCompleted,true);assert.deepEqual(h.sounds,[]);assert.deepEqual(h.effects,[]);
});
console.log('TOTAL with new tests: '+count);

test('auto scroll callback runs only after confirm and only in completed mode',()=>{
 for(const mode of ['completed','incomplete']){
 const h=setup({notifyConfig:{startNotify:false,endNotify:false},currentTodoList:dataOf([rec('single',today,{isCompleted:true})])});
 h.get('current-view-mode').value=mode;
 h.run('let after,confirm,scrollTargets=[];TodoRenderer.scrollSectionIntoViewIfNeeded=id=>scrollTargets.push(id);AllFullCompleteModal.open=(text,cb,post)=>{confirm=cb;after=post};TaskManager.confirmAllFullComplete()');
 assert.equal(h.run('scrollTargets.length'),0);assert.equal(!!h.records()[0].isFullCompleted,false);
 h.run('confirm()');assert.equal(h.records()[0].isFullCompleted,true);assert.equal(h.run('scrollTargets.length'),0);
 h.run('after()');assert.deepEqual(JSON.parse(h.run('JSON.stringify(scrollTargets)')),mode==='completed'?['section-current']:[]);
 }
});
test('single-item individual full complete does not request auto scroll',()=>{
 const h=setup({currentTodoList:dataOf([rec('a',today,{isCompleted:true})])});
 h.get('current-view-mode').value='completed';
 h.run('TodoRenderer.scrollSectionIntoViewIfNeeded=()=>{throw Error("unexpected scroll")};TaskManager.confirmFullComplete("a")');
 assert.equal(h.records()[0].isFullCompleted,true);
});
console.log('STEP4 TOTAL: '+count);

test('duration source can manually complete early with actual finish time; later end does not notify or re-expand',()=>{
 for(const key of ['fromDailyId','fromWeeklyId']){
 const duration={...template,taskType:'duration',notifyOverride:'default'};
 const seed={currentTodoList:dataOf([rec('timed',today,{taskType:'duration',[key]:'routine'})])};
 if(key==='fromDailyId')seed.dailyTodo=[duration];else seed.weeklyTodo=week(6,[duration]);
 const h=setup(seed);
 h.run('App.tick()');
 const base=h.sounds.length;
 h.run('App.completeTodo("timed")');
 assert.equal(h.records()[0].isCompleted,true);assert.equal(h.records()[0].completedTime,'12:00');
 assert.deepEqual(h.visible(),[]);assert.deepEqual(h.sounds.slice(base),[['complete','game3','complete']]);assert.deepEqual(h.effects,['powa']);
 for(const c of h.callbacks.filter(c=>c.ms===500))c.fn();
 assert.ok(!h.nodes.some(n=>n.id==='toast-timed'));
 h.get('current-view-mode').value='completed';h.run('App.updateView()');assert.equal(h.visible()[0].id,'timed');
 h.advance('2026-12-05T13:01:00+09:00');h.run('App.tick();App.updateView()');
 assert.equal(h.records().length,1);assert.equal(h.records()[0].completedTime,'12:00');
 assert.deepEqual(h.sounds.slice(base),[['complete','game3','complete']]);
 }
});
test('early completed duration task can be reverted before scheduled end via existing save flow',()=>{
 const h=setup({currentTodoList:dataOf([rec('timed',today,{taskType:'duration'})])});
 h.run('App.completeTodo("timed")');h.get('input-task-type').value='duration';
 h.run('App.currentContext={todoId:"timed",isRevert:true};TaskManager.handleSave()');
 assert.equal(h.records().length,1);assert.equal(h.records()[0].isCompleted,false);assert.equal(h.records()[0].taskType,'duration');assert.equal(h.records()[0].end,'13:00');
 assert.equal(h.visible().length,1);
 h.advance('2026-12-05T13:01:00+09:00');h.run('App.tick()');assert.equal(h.records()[0].isCompleted,true);assert.equal(h.records()[0].completedTime,'13:00');
});
console.log('STEP5 TOTAL: '+count);

// Protect completed tasks Steps 1-2
const beforeProtectionTests=count;
const savedState=h=>Object.fromEntries(Object.entries(h.entries).map(([key,value])=>[key,JSON.parse(value)]));
const syncSeed=(daily,todos,extra={})=>({
    ...(daily?{dailyTodo:[template]}:{weeklyTodo:week(6,[template])}),
    currentTodoList:dataOf(todos),
    ...extra
});
const scheduleEdit=(h,daily,id='routine')=>h.run('App.currentContext={todoId:'+JSON.stringify(id)+',isDaily:'+daily+',dayIdx:6};TaskManager.handleSave()');
const scheduleDelete=(h,daily,id='routine')=>h.run(daily?'TaskManager.deleteDailyTodo('+JSON.stringify(id)+')':'TaskManager.deleteTodo(6,'+JSON.stringify(id)+')');
const originalSource=(h,daily)=>JSON.parse(h.run(daily?'JSON.stringify(TodoStore.dailyData)':'JSON.stringify(TodoStore.data[6])'));
test('sync predicate: only dated, linked, active instances are eligible; legacy absent flags work',()=>{
    const h=setup();
    const current = rec('a',today,{fromDailyId:'routine'});
    assert.equal(h.run('TaskSchedule.canSync('+JSON.stringify(current)+')'),true);
    assert.equal(h.run('TaskSchedule.canSync('+JSON.stringify(rec('b',today,{fromWeeklyId:'routine'}))+')'),true);
    const rejected=[null,rec('unlinked'),{...current,isCompleted:true},{...current,isFullCompleted:true},
        {...current,isDeleted:true},{...current,isAdhoc:true},{...current,scheduledDate:past},
        {...current,scheduledDate:next},{...current,scheduledDate:null},{...current,scheduledDate:undefined}];
    for(const candidate of rejected)assert.equal(h.run('TaskSchedule.canSync('+JSON.stringify(candidate)+')'),false);
    assert.equal(h.run('TaskSchedule.canSync('+JSON.stringify(current)+', "2026-12-06")'),false);
});
for(const daily of [true,false]){
    const label=daily?'daily':'weekly', key=daily?'fromDailyId':'fromWeeklyId', other=daily?'fromWeeklyId':'fromDailyId';
    for(const flag of ['isCompleted','isFullCompleted','isDeleted']){
        test(label+' '+flag+': edits preserve exact data and notification history; delete preserves record and reload',()=>{
            const original=rec('protected',today,{[key]:'routine',[flag]:true,completedTime:'10:15',endNotified:true,notifyOverride:'end',customLegacy:'preserve'});
            const h=setup(syncSeed(daily,[original]));
            const before=h.records();
            h.run('TodoNotifier.notifiedStartIds.add("protected");TodoNotifier.unreadNotificationIds.add("end-protected");TodoNotifier.showNotification("finished","x","end-protected")');
            const beforeNodes=h.nodes.map(n=>n.id);
            // Change all user-facing schedule settings.
            h.get('input-todo-name').value='new template';
            h.get('input-task-type').value='duration';
            h.get('input-has-time').value='false';
            h.get('input-is-carry-over').checked=false;
            h.get('input-notify-override').value='none';
            h.run('TodoModal.getTime=k=>k==="start"?"09:00":"15:00"');
            scheduleEdit(h,daily);
            assert.equal(originalSource(h,daily)[0].name,'new template');
            assert.equal(originalSource(h,daily)[0].start,'09:00');
            assert.equal(originalSource(h,daily)[0].end,'23:59');
            assert.deepEqual(originalSource(h,daily)[0].notifyOverride, legacyNotification('none'));
            assert.deepEqual(h.records(),before);
            assert.equal(h.run('TodoNotifier.notifiedStartIds.has("protected")'),true);
            assert.equal(h.run('TodoNotifier.unreadNotificationIds.has("end-protected")'),true);
            assert.deepEqual(h.nodes.map(n=>n.id),beforeNodes);
            assert.deepEqual(h.sounds,[]);
            h.run('App.tick();App.updateView()');
            assert.deepEqual(h.records(),before);
            const reloaded=setup(savedState(h));
            assert.deepEqual(reloaded.records(),before);
            scheduleDelete(reloaded,daily);
            assert.deepEqual(originalSource(reloaded,daily),[]);
            assert.deepEqual(reloaded.records(),before);
            reloaded.get('current-view-mode').value='completed';
            reloaded.run('App.updateView();App.tick()');
            assert.deepEqual(reloaded.visible().map(t=>t.id),flag==='isCompleted'?['protected']:[]);
            assert.deepEqual(setup(savedState(reloaded)).records(),before);
        });
    }
    test(label+' mixed records: edit/delete only the active source+date match, not same ID in other namespace',()=>{
        const originals=[
            rec('done',today,{[key]:'routine',isCompleted:true,completedTime:'11:00'}),
            rec('full',today,{[key]:'routine',isFullCompleted:true}),
            rec('deleted',today,{[key]:'routine',isDeleted:true}),
            rec('old',past,{[key]:'routine'}),
            rec('future',next,{[key]:'routine'}),
            rec('independent',today,{[key]:'routine',isAdhoc:true}),
            rec('other',today,{[other]:'routine'}),
            rec('unlinked',today,{isAdhoc:true}),
            rec('active',today,{[key]:'routine',endNotified:true})
        ];
        const h=setup(syncSeed(daily,originals,{notifyConfig:{startNotify:false,endNotify:false}}));
        const before=h.records();
        h.run('const resetIds=[];const resetOrig=TodoNotifier.clearTodoNotifications.bind(TodoNotifier);TodoNotifier.clearTodoNotifications=ids=>{resetIds.push(...ids);resetOrig(ids)}');
        h.get('input-todo-name').value='changed';
        h.get('input-has-time').value='true';
        h.get('input-task-type').value='check';
        h.get('input-is-carry-over').checked=false;
        h.get('input-notify-override').value='none';
        h.run('TodoModal.getTime=k=>k==="start"?"09:00":"16:00"');
        scheduleEdit(h,daily);
        const active=h.records().find(t=>t.id==='active');
        assert.equal(active.name,'changed');assert.equal(active.start,'09:00');assert.equal(active.end,'16:00');
        assert.equal(active.isCarryOver,false);assert.deepEqual(active.notifyOverride, legacyNotification('none'));assert.equal(active.endNotified,false);
        assert.equal(active[key],'routine');assert.equal(active.scheduledDate,today);
        assert.deepEqual(h.records().filter(t=>t.id!=='active'),before.filter(t=>t.id!=='active'));
        assert.deepEqual(JSON.parse(h.run('JSON.stringify(resetIds)')),['active','routine']);
        scheduleDelete(h,daily);
        assert.deepEqual(h.records(),before.filter(t=>t.id!=='active'));
        assert.deepEqual(originalSource(h,daily),[]);
        assert.deepEqual(setup(savedState(h)).records(),before.filter(t=>t.id!=='active'));
    });
    test(label+' deletion confirms before write and uses latest state, even if completed while dialog is open',()=>{
        const h=setup(syncSeed(daily,[rec('active',today,{[key]:'routine',notifyOverride:'none'})]));
        h.run('let pendingDelete; DeleteModal.open=(_,cb)=>pendingDelete=cb');
        const before=h.records(), writeCount=h.writes.length;
        scheduleDelete(h,daily);
        assert.deepEqual(h.records(),before);
        assert.equal(h.writes.length,writeCount);
        h.run('pendingDelete=null'); // cancel
        assert.equal(originalSource(h,daily).length,1);
        scheduleDelete(h,daily);
        h.run('TaskManager.completeTodo("active")');
        const completed=h.records()[0];
        h.run('pendingDelete()');
        assert.deepEqual(h.records(),[completed]);
        assert.equal(originalSource(h,daily).length,0);
    });
    test(label+' automatic duration completion protected after schedule edit and deletion',()=>{
        const t={...template,taskType:'duration',end:'11:00'};
        const h=setup(syncSeed(daily,[rec('timed',today,{[key]:'routine',taskType:'duration',end:'11:00'})],daily?{dailyTodo:[t]}:{weeklyTodo:week(6,[t])}));
        const completed=h.records()[0];
        assert.equal(completed.isCompleted,true);assert.equal(completed.completedTime,'11:00');
        scheduleEdit(h,daily);assert.deepEqual(h.records(),[completed]);
        scheduleDelete(h,daily);assert.deepEqual(h.records(),[completed]);
    });
    test(label+' completion protection does not block next scheduled date or change old rollover rules',()=>{
        const h=setup(syncSeed(daily,[rec('done',today,{[key]:'routine',isCompleted:true})]));
        scheduleEdit(h,daily);
        assert.equal(h.records()[0].name,'routine');
        const later=daily?'2026-12-06':'2026-12-12';
        h.advance(later+'T12:00:00+09:00');h.run('App.updateView();App.updateView()');
        assert.equal(h.records().length,1);
        const fresh=h.records()[0];assert.equal(fresh.name,'edited');assert.equal(fresh.scheduledDate,later);assert.equal(fresh.isCompleted,false);
    });
}
console.log('PROTECTION GROUPS: '+(count-beforeProtectionTests)+'; REGRESSION TOTAL: '+count);

// Protect completed todos Step 3: effective day toggles and weekly day-copy modal.
const beforeStep3=count;
const activeAll=[0,1,2,3,4,5,6], noSaturday=[0,1,2,3,4,5];
const snapshot=h=>Object.fromEntries(Object.entries(h.entries).map(([key,v])=>[key,JSON.parse(v)]));
const toggleDaily=(h,days)=>h.run('TodoStore.saveDailyActiveDays('+JSON.stringify(days)+');App.updateView()');
test('daily toggle OFF preserves completed/full/deleted, old, future and other namespace; ON only expands missing current todos',()=>{
    const seeds=[
        rec('completed',today,{fromDailyId:'completed-source',isCompleted:true,completedTime:'10:00',endNotified:true}),
        rec('full',today,{fromDailyId:'full-source',isFullCompleted:true}),
        rec('deleted',today,{fromDailyId:'deleted-source',isDeleted:true}),
        rec('active',today,{fromDailyId:'active-source'}),
        rec('other',today,{fromWeeklyId:'active-source'}),
        rec('old',past,{fromDailyId:'active-source'}),
        rec('future',next,{fromDailyId:'active-source'}),
        rec('single',today,{isAdhoc:true})
    ];
    const templates=['completed-source','full-source','deleted-source','active-source'].map(id=>({...template,id}));
    const h=setup({dailyTodo:templates,dailyActiveDays:activeAll,currentTodoList:dataOf(seeds),notifyConfig:{startNotify:false,endNotify:false}});
    const before=h.records();
    toggleDaily(h,noSaturday);
    assert.deepEqual(h.records(),before.filter(t=>t.id!=='active'));
    assert.equal(JSON.parse(h.entries.dailyTodo).length,4);
    const reloaded=setup(snapshot(h));assert.deepEqual(reloaded.records(),h.records());
    toggleDaily(reloaded,activeAll);
    const generated=reloaded.records().find(t=>t.fromDailyId==='active-source'&&t.scheduledDate===today);
    assert.ok(generated);assert.notEqual(generated.id,'active');
    assert.equal(reloaded.records().length,before.length);
    assert.deepEqual(reloaded.records().filter(t=>t.id!==generated.id),before.filter(t=>t.id!=='active'));
    reloaded.run('App.tick();App.updateView()');assert.equal(reloaded.records().length,before.length);
    assert.deepEqual(setup(snapshot(reloaded)).records(),reloaded.records());
});
test('daily repeated OFF/ON does not regenerate or change completed source instances',()=>{
    for(const flag of ['isCompleted','isFullCompleted','isDeleted']){
        const h=setup({dailyTodo:[template],currentTodoList:dataOf([rec('protected',today,{fromDailyId:'routine',[flag]:true,completedTime:'10:00',endNotified:true})])});
        const before=h.records();
        for(let i=0;i<3;i++){toggleDaily(h,noSaturday);assert.deepEqual(h.records(),before);toggleDaily(h,activeAll);assert.deepEqual(h.records(),before)}
        assert.deepEqual(setup(snapshot(h)).records(),before);assert.deepEqual(h.sounds,[]);
    }
});
test('daily toggle another weekday does not affect current or past copies',()=>{
    const h=setup({dailyTodo:[template],currentTodoList:dataOf([rec('current',today,{fromDailyId:'routine'}),rec('old',past,{fromDailyId:'routine'})]),notifyConfig:{startNotify:false,endNotify:false}});
    const before=h.records();toggleDaily(h,[1,2,3,4,5,6]);assert.deepEqual(h.records(),before);
});
test('daily toggle after ordinary and automatic completion retains completed time and reenable suppresses regeneration',()=>{
    for(const automatic of [false,true]){
        const s=automatic?{...template,taskType:'duration',end:'11:00'}:template;
        const h=setup({dailyTodo:[s],currentTodoList:dataOf([rec('current',today,{fromDailyId:'routine',taskType:s.taskType,end:s.end})])});
        if(!automatic)h.run('TaskManager.completeTodo("current")');
        assert.equal(h.records()[0].isCompleted,true);
        const before=h.records();toggleDaily(h,noSaturday);toggleDaily(h,activeAll);assert.deepEqual(h.records(),before);
    }
});
test('daily schedule remains protected when app boots with today already disabled',()=>{
    const h=setup({dailyTodo:[template],dailyActiveDays:noSaturday,currentTodoList:dataOf([rec('completed',today,{fromDailyId:'routine',isCompleted:true})])});
    assert.deepEqual(h.records().map(t=>t.id),['completed']);toggleDaily(h,activeAll);assert.deepEqual(h.records().map(t=>t.id),['completed']);
});
test('daily disabled today does not affect expansion on next enabled day',()=>{
    const h=setup({dailyTodo:[template],currentTodoList:dataOf([rec('done',today,{fromDailyId:'routine',isCompleted:true})])});
    toggleDaily(h,noSaturday);
    h.advance('2026-12-06T12:00:00+09:00');h.run('App.updateView();App.updateView()');
    assert.equal(h.records().length,1);assert.equal(h.records()[0].scheduledDate,next);assert.equal(h.records()[0].isCompleted,false);
});
const dialogCode=fs.readFileSync(require('node:path').resolve(__dirname,'../docs/script/dialogs.js'),'utf8');
function realDayCopy(h){
    h.run('const ModalManager={open(){},close(){},captureSnapshot(){}};');
    h.run(dialogCode);
    return h;
}
function chooseDays(h,day,id,days,save=true){
    h.run('DayCopyModal.open('+day+','+JSON.stringify(id)+');DayCopyModal.selectedDays='+JSON.stringify(activeAll.map(d=>days.includes(d)))+(save?';DayCopyModal.handleSave()':''));
}
const bothWeeks=()=>{const w=week(6,[{...template,id:'sat'}]);w[5]=[{...template,id:'fri'}];return w};
const weeklyIds=(h,d)=>JSON.parse(h.run('JSON.stringify(TodoStore.data['+d+'].map(t=>t.id))'));
for(const own of [true,false]){
    const label=own?'own weekday':'other weekday';
    for(const flag of ['isCompleted','isFullCompleted','isDeleted']){
        test('weekly '+label+' removal preserves '+flag+' exact record and does not regenerate after reload',()=>{
            const h=realDayCopy(setup({weeklyTodo:bothWeeks(),currentTodoList:dataOf([rec('protected',today,{fromWeeklyId:'sat',[flag]:true,endNotified:true,completedTime:'10:00'})])}));
            const before=h.records();
            chooseDays(h,own?6:5,own?'sat':'fri',[5]);
            assert.deepEqual(weeklyIds(h,6),[]);assert.deepEqual(weeklyIds(h,5),['fri']);
            assert.deepEqual(h.records(),before);
            h.run('App.tick();App.updateView()');assert.deepEqual(h.records(),before);
            assert.deepEqual(setup(snapshot(h)).records(),before);
        });
    }
    test('weekly '+label+' removal removes current active but keeps older carried, completed, daily and unrelated copies',()=>{
        const w=bothWeeks();w[6].push({...template,id:'unrelated',name:'unrelated'});
        const fixtures=[
            rec('manual',today,{fromWeeklyId:'sat',isCompleted:true,completedTime:'11:00'}),
            rec('current',today,{fromWeeklyId:'sat'}),
            rec('old',past,{fromWeeklyId:'sat'}),
            rec('daily',today,{fromDailyId:'sat'}),
            rec('unrelated-current',today,{fromWeeklyId:'unrelated'})
        ];
        const h=realDayCopy(setup({weeklyTodo:w,currentTodoList:dataOf(fixtures),notifyConfig:{startNotify:false,endNotify:false}}));
        const before=h.records();
        chooseDays(h,own?6:5,own?'sat':'fri',[5]);
        assert.deepEqual(weeklyIds(h,6),['unrelated']);
        assert.deepEqual(h.records(),before.filter(t=>t.id!=='current'));
        assert.deepEqual(setup(snapshot(h)).records(),before.filter(t=>t.id!=='current'));
    });
}
test('weekly modal cancel and unchanged selections do not mutate records or templates',()=>{
    const h=realDayCopy(setup({weeklyTodo:bothWeeks(),currentTodoList:dataOf([rec('current',today,{fromWeeklyId:'sat'})]),notifyConfig:{startNotify:false,endNotify:false}}));
    const before=h.records(), beforeWeek=JSON.parse(h.entries.weeklyTodo), n=h.writes.length;
    chooseDays(h,6,'sat',[5],false);h.run('DayCopyModal.close()');
    assert.deepEqual(h.records(),before);assert.equal(h.writes.length,n);
    h.run('DayCopyModal.open(6,"sat");DayCopyModal.handleSave()');
    assert.deepEqual(h.records(),before);assert.deepEqual(JSON.parse(h.entries.weeklyTodo),beforeWeek);
});
test('weekly removing non-today source does not delete past carried tasks or today selected instance',()=>{
    const h=realDayCopy(setup({weeklyTodo:bothWeeks(),currentTodoList:dataOf([rec('past',past,{fromWeeklyId:'fri'}),rec('today',today,{fromWeeklyId:'sat'})]),notifyConfig:{startNotify:false,endNotify:false}}));
    const before=h.records();
    chooseDays(h,5,'fri',[6]);assert.deepEqual(weeklyIds(h,5),[]);
    assert.deepEqual(weeklyIds(h,6),['sat']);assert.deepEqual(h.records(),before);
});
test('weekly newly selected today expands a new unique source as before, other newly selected days remain templates',()=>{
    const h=realDayCopy(setup({weeklyTodo:week(5,[{...template,id:'fri'}]),notifyConfig:{startNotify:false,endNotify:false}}));
    assert.equal(h.records().length,0);
    chooseDays(h,5,'fri',[0,5,6]);
    const id=weeklyIds(h,6)[0];assert.ok(id);assert.notEqual(id,'fri');assert.notEqual(id,weeklyIds(h,0)[0]);
    const current=h.records()[0];assert.equal(h.records().length,1);assert.equal(current.fromWeeklyId,id);assert.equal(current.scheduledDate,today);
    h.run('App.tick();App.updateView()');assert.equal(h.records().length,1);
});
test('weekly save after midnight evaluates actual day and removes only matching current instance',()=>{
    const h=realDayCopy(setup({weeklyTodo:bothWeeks(),currentTodoList:dataOf([rec('fri-carried',past,{fromWeeklyId:'fri'}),rec('sat-current',today,{fromWeeklyId:'sat'})]),notifyConfig:{startNotify:false,endNotify:false}}));
    h.run('DayCopyModal.open(5,"fri");DayCopyModal.selectedDays=[false,false,false,false,false,true,false]');
    h.advance('2026-12-06T00:01:00+09:00');h.run('DayCopyModal.handleSave()');
    assert.deepEqual(weeklyIds(h,6),[]);
    assert.deepEqual(h.records().map(t=>t.id),['fri-carried','sat-current']);
    assert.equal(h.records()[1].scheduledDate,today);
});
test('weekly remove then re-add today preserves history and reuses the original source ID',()=>{
    const h=realDayCopy(setup({weeklyTodo:bothWeeks(),currentTodoList:dataOf([rec('historic',today,{fromWeeklyId:'sat',isCompleted:true,completedTime:'10:00'})]),notifyConfig:{startNotify:false,endNotify:false}}));
    const old=h.records()[0];
    chooseDays(h,5,'fri',[5]);assert.deepEqual(h.records(),[old]);
    assert.equal(JSON.parse(h.entries.currentTodoList).weeklyDayCopyHistory[0].source.id,'sat');
    chooseDays(h,5,'fri',[5,6]);
    assert.deepEqual(weeklyIds(h,6),['sat']);
    assert.deepEqual(h.records(),[old]);
    assert.deepEqual(JSON.parse(h.entries.currentTodoList).weeklyDayCopyHistory,[]);
    h.run('App.updateView();App.tick()');assert.equal(h.records().length,1);
    assert.deepEqual(setup(snapshot(h)).records(),[old]);
});
console.log('STEP3 GROUPS: '+(count-beforeStep3)+'; REGRESSION TOTAL: '+count);

// Step 3.5: restore weekly template IDs for same-day day-copy reapplication.
const beforeStep35=count;
const historyOf=h=>JSON.parse(h.entries.currentTodoList).weeklyDayCopyHistory;
for(const own of [true,false])for(const flag of ['isCompleted','isFullCompleted','isDeleted']){
    test('weekly '+(own?'own':'other')+' removal and OFF->reload->ON preserves '+flag+' occurrence and original ID',()=>{
        const h=realDayCopy(setup({weeklyTodo:bothWeeks(),currentTodoList:dataOf([rec('protected',today,{fromWeeklyId:'sat',[flag]:true,completedTime:'11:45',endNotified:true,legacyField:'keep'})])}));
        const old=h.records()[0];
        chooseDays(h,own?6:5,own?'sat':'fri',[5]);
        assert.deepEqual(weeklyIds(h,6),[]);
        assert.equal(historyOf(h).length,1);assert.equal(historyOf(h)[0].scheduledDate,today);
        assert.equal(historyOf(h)[0].source.id,'sat');assert.deepEqual(h.records(),[old]);
        const r=realDayCopy(setup(snapshot(h)));
        assert.deepEqual(historyOf(r),historyOf(h));
        chooseDays(r,5,'fri',[5,6]);
        assert.deepEqual(weeklyIds(r,6),['sat']);assert.deepEqual(r.records(),[old]);
        assert.deepEqual(historyOf(r),[]);assert.deepEqual(r.sounds,[]);
        for(let i=0;i<3;i++){
            chooseDays(r,5,'fri',[5]);assert.equal(historyOf(r).length,1);
            chooseDays(r,5,'fri',[5,6]);assert.deepEqual(historyOf(r),[]);
            assert.deepEqual(weeklyIds(r,6),['sat']);assert.deepEqual(r.records(),[old]);
        }
        r.run('App.tick();App.updateView()');
        assert.deepEqual(setup(snapshot(r)).records(),[old]);
    });
}
test('incomplete weekly OFF->ON retains previous behavior: no cached ID, new instance',()=>{
    const h=realDayCopy(setup({weeklyTodo:bothWeeks(),currentTodoList:dataOf([rec('active',today,{fromWeeklyId:'sat'})]),notifyConfig:{startNotify:false,endNotify:false}}));
    chooseDays(h,5,'fri',[5]);assert.deepEqual(h.records(),[]);assert.deepEqual(historyOf(h),[]);
    chooseDays(h,5,'fri',[5,6]);const id=weeklyIds(h,6)[0];
    assert.notEqual(id,'sat');assert.equal(h.records().length,1);assert.equal(h.records()[0].fromWeeklyId,id);assert.equal(h.records()[0].isCompleted,false);
});
test('uses removed template snapshot rather than completed Todo content after a schedule edit',()=>{
    const w=bothWeeks();
    w[5][0].name=w[6][0].name='edited schedule';
    w[5][0].start=w[6][0].start='10:00';
    const h=realDayCopy(setup({weeklyTodo:w,currentTodoList:dataOf([rec('historic',today,{fromWeeklyId:'sat',name:'old name',start:'08:00',isCompleted:true,completedTime:'09:00'})]),notifyConfig:{startNotify:false,endNotify:false}}));
    const old=h.records()[0];
    chooseDays(h,5,'fri',[5]);assert.equal(historyOf(h)[0].source.name,'edited schedule');assert.equal(historyOf(h)[0].source.start,'10:00');
    chooseDays(h,5,'fri',[5,6]);assert.deepEqual(weeklyIds(h,6),['sat']);assert.deepEqual(h.records(),[old]);
});
test('matching uses exact existing five-field weekday grouping; optional settings from the new copy are retained',()=>{
    const w=bothWeeks();w[5][0].notifyOverride='none';w[5][0].isCarryOver=false;
    w[6][0].notifyOverride='end';w[6][0].isCarryOver=true;
    const h=realDayCopy(setup({weeklyTodo:w,currentTodoList:dataOf([rec('historic',today,{fromWeeklyId:'sat',isCompleted:true,notifyOverride:'end'})])}));
    const old=h.records()[0];
    chooseDays(h,5,'fri',[5]);chooseDays(h,5,'fri',[5,6]);
    assert.deepEqual(weeklyIds(h,6),['sat']);assert.deepEqual(h.records(),[old]);
    assert.deepEqual(JSON.parse(h.run('JSON.stringify(TodoStore.data[6][0].notifyOverride)')),legacyNotification('none'));
    assert.equal(h.run('TodoStore.data[6][0].isCarryOver'),false);
});
for(const [field,value] of [['name','another'],['start','09:00'],['end','15:00'],['hasTime',false],['taskType','duration']]){
    test('different '+field+' does not reuse removed source ID or hide new Todo',()=>{
        const h=realDayCopy(setup({weeklyTodo:bothWeeks(),currentTodoList:dataOf([rec('historic',today,{fromWeeklyId:'sat',isCompleted:true})]),notifyConfig:{startNotify:false,endNotify:false}}));
        const old=h.records()[0];
        chooseDays(h,5,'fri',[5]);h.run('TodoStore.data[5][0]['+JSON.stringify(field)+']='+JSON.stringify(value)+';TodoStore.saveWeekly(TodoStore.data)');
        chooseDays(h,5,'fri',[5,6]);
        const id=weeklyIds(h,6)[0];assert.notEqual(id,'sat');assert.equal(h.records().length,2);
        assert.deepEqual(h.records().find(t=>t.id==='historic'),old);
        assert.equal(h.records().find(t=>t.fromWeeklyId===id).isCompleted,false);
        assert.equal(historyOf(h).length,1);
    });
}
test('ordinary deletion then day-copy add does not restore an unrecorded source',()=>{
    const h=realDayCopy(setup({weeklyTodo:bothWeeks(),currentTodoList:dataOf([rec('historic',today,{fromWeeklyId:'sat',isCompleted:true})]),notifyConfig:{startNotify:false,endNotify:false}}));
    // Normal deletion is not the weekday OFF operation.
    h.run('DeleteModal.open=(_,cb)=>cb();TaskManager.deleteTodo(6,"sat")');
    assert.deepEqual(historyOf(h),[]);
    chooseDays(h,5,'fri',[5,6]);assert.notEqual(weeklyIds(h,6)[0],'sat');
    assert.equal(h.records().length,2);
});
test('normal manual creation does not reuse history or hide an intentionally identical template',()=>{
    const h=realDayCopy(setup({weeklyTodo:bothWeeks(),currentTodoList:dataOf([rec('historic',today,{fromWeeklyId:'sat',isCompleted:true})]),notifyConfig:{startNotify:false,endNotify:false}}));
    const old=h.records()[0];
    chooseDays(h,5,'fri',[5]);assert.equal(historyOf(h).length,1);
    h.get('input-todo-name').value=template.name;h.run('App.currentContext={todoId:null,dayIdx:6};TaskManager.handleSave()');
    const newId=weeklyIds(h,6)[0];assert.notEqual(newId,'sat');
    assert.equal(h.records().length,2);assert.deepEqual(h.records().find(t=>t.id==='historic'),old);
    assert.equal(h.records().find(t=>t.fromWeeklyId===newId).isCompleted,false);
});
test('history is scoped to today; adding other weekdays does not consume or reuse ID',()=>{
    const h=realDayCopy(setup({weeklyTodo:bothWeeks(),currentTodoList:dataOf([rec('historic',today,{fromWeeklyId:'sat',isCompleted:true})])}));
    chooseDays(h,5,'fri',[5]);chooseDays(h,5,'fri',[0,5]);
    assert.notEqual(weeklyIds(h,0)[0],'sat');assert.equal(historyOf(h)[0].source.id,'sat');
    chooseDays(h,5,'fri',[0,5,6]);assert.deepEqual(weeklyIds(h,6),['sat']);assert.deepEqual(historyOf(h),[]);
});
test('history discarded on day change while open, new week uses fresh source ID',()=>{
    const h=realDayCopy(setup({weeklyTodo:bothWeeks(),currentTodoList:dataOf([rec('historic',today,{fromWeeklyId:'sat',isCompleted:true})]),notifyConfig:{startNotify:false,endNotify:false}}));
    chooseDays(h,5,'fri',[5]);assert.equal(historyOf(h).length,1);
    h.advance('2026-12-06T00:00:00+09:00');h.run('App.tick();App.updateView()');assert.deepEqual(historyOf(h),[]);
    h.advance('2026-12-12T12:00:00+09:00');h.run('App.updateView()');chooseDays(h,5,'fri',[5,6]);
    assert.notEqual(weeklyIds(h,6)[0],'sat');assert.equal(h.records().length,1); // skip-missed default: only Saturday is expanded
    const fresh=h.records().find(t=>t.scheduledDate==='2026-12-12');assert.ok(fresh);assert.equal(fresh.isCompleted,false);
});
test('history discarded on startup after date change, including same weekday next week',()=>{
    const h=realDayCopy(setup({weeklyTodo:bothWeeks(),currentTodoList:dataOf([rec('historic',today,{fromWeeklyId:'sat',isCompleted:true})]),notifyConfig:{startNotify:false,endNotify:false}}));
    chooseDays(h,5,'fri',[5]);const loaded=realDayCopy(setup(snapshot(h),'2026-12-12T12:00:00+09:00'));
    assert.deepEqual(historyOf(loaded),[]);chooseDays(loaded,5,'fri',[5,6]);
    assert.notEqual(weeklyIds(loaded,6)[0],'sat');assert.ok(loaded.records().some(t=>t.scheduledDate==='2026-12-12'&&!t.isCompleted));
});
test('successful ID restoration still permits next-week normal expansion',()=>{
    const h=realDayCopy(setup({weeklyTodo:bothWeeks(),currentTodoList:dataOf([rec('historic',today,{fromWeeklyId:'sat',isCompleted:true})]),notifyConfig:{startNotify:false,endNotify:false}}));
    chooseDays(h,5,'fri',[5]);chooseDays(h,5,'fri',[5,6]);assert.equal(h.records().length,1);
    h.advance('2026-12-12T12:00:00+09:00');h.run('App.updateView();App.tick()');
    const fresh=h.records().find(t=>t.scheduledDate==='2026-12-12'&&t.fromWeeklyId==='sat');
    assert.ok(fresh);assert.notEqual(fresh.id,'historic');assert.equal(fresh.isCompleted,false);assert.deepEqual(historyOf(h),[]);
});
test('invalid/missing/old history cannot trigger reuse, sanitized at startup',()=>{
    const bad=[null,{scheduledDate:past,source:{...template,id:'sat'}},{scheduledDate:today,source:{}},{scheduledDate:today,source:{...template,id:22}}];
    for(const history of [null,{},bad]){
        const data={...dataOf([rec('historic',today,{fromWeeklyId:'sat',isCompleted:true})]),weeklyDayCopyHistory:history};
        const h=realDayCopy(setup({weeklyTodo:week(5,[{...template,id:'fri'}]),currentTodoList:data}));
        assert.deepEqual(historyOf(h),[]);chooseDays(h,5,'fri',[5,6]);assert.notEqual(weeklyIds(h,6)[0],'sat');
    }
});
test('cached ID cannot collide with a template already present in another weekday',()=>{
    const h=realDayCopy(setup({weeklyTodo:bothWeeks(),currentTodoList:dataOf([rec('historic',today,{fromWeeklyId:'sat',isCompleted:true})]),notifyConfig:{startNotify:false,endNotify:false}}));
    chooseDays(h,5,'fri',[5]);h.run('TodoStore.data[0].push({...TodoStore.data[5][0],id:"sat",name:"other"});TodoStore.saveWeekly(TodoStore.data)');
    chooseDays(h,5,'fri',[5,6]);assert.notEqual(weeklyIds(h,6)[0],'sat');assert.deepEqual(weeklyIds(h,0),['sat']);
});
test('cache without matching current instance does not prevent new Todo',()=>{
    const h=realDayCopy(setup({weeklyTodo:bothWeeks(),currentTodoList:dataOf([rec('historic',today,{fromWeeklyId:'sat',isCompleted:true})]),notifyConfig:{startNotify:false,endNotify:false}}));
    chooseDays(h,5,'fri',[5]);h.run('TodoStore.currentData.todos=[];TodoStore.saveCurrent(TodoStore.currentData)');
    chooseDays(h,5,'fri',[5,6]);assert.notEqual(weeklyIds(h,6)[0],'sat');assert.equal(h.records().length,1);
});
test('cancel of weekday changes never records or consumes history',()=>{
    const h=realDayCopy(setup({weeklyTodo:bothWeeks(),currentTodoList:dataOf([rec('historic',today,{fromWeeklyId:'sat',isCompleted:true})])}));
    chooseDays(h,5,'fri',[5],false);h.run('DayCopyModal.close()');assert.deepEqual(historyOf(h),[]);
    chooseDays(h,5,'fri',[5]);const before=historyOf(h);
    chooseDays(h,5,'fri',[5,6],false);h.run('DayCopyModal.close()');assert.deepEqual(historyOf(h),before);assert.deepEqual(weeklyIds(h,6),[]);
});
test('new manually created matching active template OFF->ON does not inherit stale completed ID',()=>{
    const h=realDayCopy(setup({weeklyTodo:bothWeeks(),currentTodoList:dataOf([rec('historic',today,{fromWeeklyId:'sat',isCompleted:true})]),notifyConfig:{startNotify:false,endNotify:false}}));
    chooseDays(h,5,'fri',[5]);assert.equal(historyOf(h).length,1);
    h.get('input-todo-name').value=template.name;h.run('App.currentContext={todoId:null,dayIdx:6};TaskManager.handleSave()');
    const manualId=weeklyIds(h,6)[0];assert.notEqual(manualId,'sat');
    chooseDays(h,5,'fri',[5]);assert.deepEqual(historyOf(h),[]);
    assert.equal(h.records().length,1);
    chooseDays(h,5,'fri',[5,6]);const latestId=weeklyIds(h,6)[0];assert.notEqual(latestId,'sat');assert.notEqual(latestId,manualId);
    assert.equal(h.records().length,2);assert.equal(h.records().find(t=>t.fromWeeklyId===latestId).isCompleted,false);
});
console.log('STEP3.5 GROUPS: '+(count-beforeStep35)+'; REGRESSION TOTAL: '+count);

// Step 4: restore matching schedule sync or preserve a detached occurrence.
const beforeStep4=count;
function setRevertForm(h,changes={}){
    const settings={name:'routine',start:'08:00',end:'13:00',hasTime:true,taskType:'check',isCarryOver:true,notifyOverride:'default',...changes};
    h.get('input-todo-name').value=settings.name;
    h.get('input-has-time').value=String(settings.hasTime);
    h.get('input-task-type').value=settings.taskType;
    h.get('input-is-carry-over').checked=settings.isCarryOver;
    h.get('input-notify-override').value=settings.notifyOverride;
    h.run('TodoModal.getTime=k=>k==="start"?'+JSON.stringify(settings.start)+':'+JSON.stringify(settings.end));
}
function revertRecord(h,id='historic',changes={}){
    setRevertForm(h,changes);
    h.run('App.currentContext={todoId:'+JSON.stringify(id)+',isRevert:true};TaskManager.handleSave()');
}
const notifyOff={startNotify:false,endNotify:false};
test('comparison covers all seven settings, canonical no-time end and legacy defaults; excludes runtime metadata',()=>{
    const h=setup();
    const cmp=(a,b)=>h.run('TaskSchedule.matchesTaskSettings('+JSON.stringify(a)+','+JSON.stringify(b)+')');
    const task=rec('one',today,{notifyOverride:'default',isCarryOver:true,isCompleted:true});
    const copy={...task,id:'two',scheduledDate:past,isCompleted:false,isFullCompleted:true,endNotified:true,completedTime:'10:00',isScheduleDetached:true,fromDailyId:'another'};
    assert.equal(cmp(task,copy),true);
    for(const [key,v] of Object.entries({name:'another',start:'09:00',end:'14:00',hasTime:false,taskType:'duration',isCarryOver:false,notifyOverride:'end'}))
        assert.equal(cmp(task,{...task,[key]:v}),false,key);
    assert.equal(cmp({...task,hasTime:false,end:'10:00'},{...task,hasTime:false,end:'23:59'}),true);
    assert.equal(cmp({name:'legacy'},{name:'legacy',start:'09:00',end:'10:00',hasTime:true,taskType:'duration',isCarryOver:false,notifyOverride:'default'}),true);
    assert.equal(cmp(task,null),false);assert.equal(cmp(null,null),false);
});
test('sync predicate and factory: detached is never synced, omitted flag stays compatible, factory preserves explicit flag',()=>{
    const h=setup();
    const v=rec('a',today,{fromDailyId:'routine'});
    assert.equal(h.run('TaskSchedule.canSync('+JSON.stringify(v)+')'),true);
    assert.equal(h.run('TaskSchedule.canSync('+JSON.stringify({...v,isScheduleDetached:true})+')'),false);
    assert.equal(h.run('TaskFactory.create({isScheduleDetached:true}).isScheduleDetached'),true);
    assert.equal(h.run('TaskFactory.create({}).isScheduleDetached'),false);
});
for(const daily of [true,false]){
    const label=daily?'daily':'weekly', key=daily?'fromDailyId':'fromWeeklyId';
    test(label+' matching revive rejoins sync; reset state/new ID, preserve source/date, then source edit and delete works',()=>{
        const h=setup(syncSeed(daily,[rec('historic',today,{[key]:'routine',isCompleted:true,completedTime:'10:15',endNotified:true})],{notifyConfig:notifyOff}));
        revertRecord(h);assert.equal(h.records().length,1);
        const r=h.records()[0];
        assert.notEqual(r.id,'historic');assert.equal(r[key],'routine');assert.equal(r.scheduledDate,today);
        assert.equal(r.isCompleted,false);assert.equal(r.isFullCompleted,false);assert.equal(r.isDeleted,false);
        assert.equal(r.completedTime,null);assert.equal(r.endNotified,false);assert.equal(r.isAdhoc,false);assert.equal(r.isScheduleDetached,false);
        assert.equal(h.run('TaskSchedule.canSync(TodoStore.currentData.todos[0])'),true);
        h.run('App.tick();App.updateView()');assert.deepEqual(h.records(),[r]);
        const loaded=setup(snapshot(h));assert.deepEqual(loaded.records(),[r]);
        setRevertForm(loaded,{name:'updated source',end:'14:00'});scheduleEdit(loaded,daily);
        assert.equal(loaded.records().length,1);assert.equal(loaded.records()[0].id,r.id);assert.equal(loaded.records()[0].name,'updated source');
        scheduleDelete(loaded,daily);assert.deepEqual(loaded.records(),[]);
    });
    for(const [field,value] of Object.entries({name:'separate',start:'09:00',end:'14:00',hasTime:false,taskType:'duration',isCarryOver:false,notifyOverride:'none'})){
        test(label+' differing '+field+' revive detaches and preserves expansion history; subsequent schedule editing/deletion has no effect',()=>{
            const h=setup(syncSeed(daily,[rec('historic',today,{[key]:'routine',isCompleted:true,endNotified:true})],{notifyConfig:notifyOff}));
            revertRecord(h,'historic',{[field]:value});
            assert.equal(h.records().length,1);
            const restored=h.records()[0];
            assert.notEqual(restored.id,'historic');assert.equal(restored[key],'routine');assert.equal(restored.scheduledDate,today);
            assert.deepEqual(restored[field],field==='notifyOverride'?legacyNotification(value):value);assert.equal(restored.isCompleted,false);assert.equal(restored.isAdhoc,false);assert.equal(restored.isScheduleDetached,true);
            assert.equal(h.run('TaskSchedule.canSync(TodoStore.currentData.todos[0])'),false);
            h.run('App.tick();App.updateView()');assert.deepEqual(h.records(),[restored]);
            const loaded=setup(snapshot(h));assert.deepEqual(loaded.records(),[restored]);
            setRevertForm(loaded,{name:'edited source later',end:'16:00'});scheduleEdit(loaded,daily);
            assert.equal(originalSource(loaded,daily)[0].name,'edited source later');
            assert.deepEqual(loaded.records(),[restored]);
            scheduleDelete(loaded,daily);assert.deepEqual(loaded.records(),[restored]);
        });
    }
    test(label+' source changed after completion: final settings matching current source reconnect, old settings detach',()=>{
        for(const match of [true,false]){
            const h=setup(syncSeed(daily,[rec('historic',today,{[key]:'routine',isCompleted:true})],{notifyConfig:notifyOff}));
            setRevertForm(h,{name:'new name',end:'14:00',notifyOverride:'none'});scheduleEdit(h,daily);
            assert.equal(h.records()[0].name,'routine');assert.equal(h.records()[0].end,'13:00');
            revertRecord(h,'historic',match?{name:'new name',end:'14:00',notifyOverride:'none'}:{});
            assert.equal(h.records().length,1);assert.equal(h.records()[0].isScheduleDetached,!match);
        }
    });
    test(label+' source removed: revive keeps original source ID, does not attach to identical template with different ID',()=>{
        const h=setup(syncSeed(daily,[rec('historic',today,{[key]:'routine',isCompleted:true})],{notifyConfig:notifyOff}));
        scheduleDelete(h,daily);assert.equal(h.records().length,1);
        // Add a new, identical but distinct template through the standard creation flow.
        setRevertForm(h);
        h.run('App.currentContext={todoId:null,isDaily:'+daily+',dayIdx:6};TaskManager.handleSave()');
        assert.equal(h.records().length,2);const replacement=h.records().find(t=>t.id!=='historic');
        assert.notEqual(replacement[key],'routine');
        revertRecord(h);assert.equal(h.records().length,2);
        const revived=h.records().find(t=>t[key]==='routine');assert.ok(revived.isScheduleDetached);
        setRevertForm(h,{name:'new template changed'});scheduleEdit(h,daily,replacement[key]);
        assert.deepEqual(h.records().find(t=>t.id===revived.id),revived);
        assert.equal(h.records().find(t=>t.id===replacement.id).name,'new template changed');
    });
    test(label+' detached direct edit retains flag; complete then restore with matching setting can rejoin',()=>{
        const h=setup(syncSeed(daily,[rec('historic',today,{[key]:'routine',isCompleted:true})],{notifyConfig:notifyOff}));
        revertRecord(h,'historic',{name:'independent'});let revived=h.records()[0];
        setRevertForm(h,{name:'routine'});h.run('App.currentContext={todoId:'+JSON.stringify(revived.id)+',isCurrentEdit:true};TaskManager.handleSave()');
        revived=h.records()[0];assert.equal(revived.name,'routine');assert.equal(revived.isScheduleDetached,true);
        h.run('TaskManager.completeTodo('+JSON.stringify(revived.id)+')');
        revertRecord(h,revived.id);assert.equal(h.records().length,1);assert.equal(h.records()[0].isScheduleDetached,false);
    });
    test(label+' deleted record revival uses same sync policy',()=>{
        for(const match of [true,false]){
            const h=setup(syncSeed(daily,[rec('historic',today,{[key]:'routine',isDeleted:true})],{notifyConfig:notifyOff}));
            revertRecord(h,'historic',match?{}:{name:'different'});
            assert.equal(h.records().length,1);assert.equal(h.records()[0].isDeleted,false);assert.equal(h.records()[0].isScheduleDetached,!match);
        }
    });
    test(label+' start-only legacy end normalization does not incorrectly detach',()=>{
        const source={...template,hasTime:false,end:'10:00',notifyOverride:undefined};
        const h=setup(syncSeed(daily,[rec('historic',today,{[key]:'routine',hasTime:false,end:'10:00',isCompleted:true,notifyOverride:undefined})],{...(daily?{dailyTodo:[source]}:{weeklyTodo:week(6,[source])}),notifyConfig:notifyOff}));
        revertRecord(h,'historic',{hasTime:false});assert.equal(h.records()[0].end,'23:59');assert.equal(h.records()[0].isScheduleDetached,false);
    });
}
test('daily disabled today: equal revive remains independent, survives daily ON/OFF and avoids re-expansion',()=>{
    const h=setup({dailyTodo:[template],dailyActiveDays:noSaturday,currentTodoList:dataOf([rec('historic',today,{fromDailyId:'routine',isCompleted:true})]),notifyConfig:notifyOff});
    revertRecord(h);assert.equal(h.records().length,1);const restored=h.records()[0];assert.ok(restored.isScheduleDetached);
    for(let i=0;i<3;i++){toggleDaily(h,activeAll);assert.deepEqual(h.records(),[restored]);toggleDaily(h,noSaturday);assert.deepEqual(h.records(),[restored])}
    assert.deepEqual(setup(snapshot(h)).records(),[restored]);
});
test('weekly weekday OFF then revive as independent, ON reuses ID and OFF again protects detached occurrence',()=>{
    const h=realDayCopy(setup({weeklyTodo:bothWeeks(),currentTodoList:dataOf([rec('historic',today,{fromWeeklyId:'sat',isCompleted:true})]),notifyConfig:notifyOff}));
    chooseDays(h,5,'fri',[5]);assert.equal(historyOf(h).length,1);
    revertRecord(h);const restored=h.records()[0];assert.ok(restored.isScheduleDetached);assert.equal(restored.fromWeeklyId,'sat');
    chooseDays(h,5,'fri',[5,6]);assert.deepEqual(weeklyIds(h,6),['sat']);assert.deepEqual(h.records(),[restored]);
    chooseDays(h,5,'fri',[5]);assert.equal(historyOf(h).length,1);assert.deepEqual(h.records(),[restored]);
    chooseDays(h,5,'fri',[5,6]);assert.deepEqual(weeklyIds(h,6),['sat']);assert.deepEqual(h.records(),[restored]);
    assert.deepEqual(setup(snapshot(h)).records(),[restored]);
});
test('weekly same source ID on non-current weekday is not an active template',()=>{
    const h=setup({weeklyTodo:week(5,[template]),currentTodoList:dataOf([rec('historic',today,{fromWeeklyId:'routine',isCompleted:true})]),notifyConfig:notifyOff});
    revertRecord(h);assert.equal(h.records().length,1);assert.ok(h.records()[0].isScheduleDetached);
});
test('same textual source ID in other namespace cannot reconnect missing source',()=>{
    for(const daily of [true,false]){
        const key=daily?'fromDailyId':'fromWeeklyId';
        const h=setup({...(daily?{weeklyTodo:week(6,[template])}:{dailyTodo:[template]}),currentTodoList:dataOf([rec('historic',today,{[key]:'routine',isCompleted:true})]),notifyConfig:notifyOff});
        // A different namespace may expand once independently; the restored record must stay detached.
        revertRecord(h);assert.equal(h.records().length,2);
        assert.ok(h.records().find(t=>t[key]==='routine').isScheduleDetached);
    }
});
test('ad hoc revive remains ad hoc, not detached, even with an identical schedule',()=>{
    const h=setup({dailyTodo:[template],currentTodoList:dataOf([rec('historic',today,{isAdhoc:true,isCompleted:true})]),notifyConfig:notifyOff});
    revertRecord(h);const restored=h.records().find(t=>t.isAdhoc);
    assert.equal(h.records().length,2);assert.ok(restored);assert.equal(restored.isScheduleDetached,false);assert.equal(restored.fromDailyId,null);
});
test('past revive ignores hidden time controls; keeps planned date and source; remains excluded from sync and notifications',()=>{
    const h=setup({dailyTodo:[template],currentTodoList:dataOf([rec('historic',past,{fromDailyId:'routine',isCompleted:true,endNotified:true,isScheduleDetached:true})]),notifyConfig:notifyOff});
    const old=h.records().find(t=>t.id==='historic');
    h.get('input-todo-name').value='past edited';h.get('input-is-carry-over').checked=true;
    h.run('TodoModal.getTime=()=>{throw Error("hidden time")};App.currentContext={todoId:"historic",isRevert:true};TaskManager.handleSave()');
    const v=h.records().find(t=>t.scheduledDate===past);assert.notEqual(v.id,old.id);
    assert.deepEqual(v,{...old,id:v.id,name:'past edited',isCompleted:false,isFullCompleted:false,isDeleted:false,endNotified:false,completedTime:null});
    assert.equal(h.run('TaskSchedule.canSync(TodoStore.currentData.todos.find(t=>t.scheduledDate==="'+past+'"))'),false);assert.deepEqual(h.sounds,[]);
});
test('detached carried task and next-day schedule occurrence coexist with same origin and different planned date',()=>{
    const h=setup({dailyTodo:[template],currentTodoList:dataOf([rec('historic',today,{fromDailyId:'routine',isCompleted:true})]),notifyConfig:notifyOff});
    revertRecord(h,'historic',{name:'independent'});const restored=h.records()[0];assert.ok(restored.isScheduleDetached);
    h.advance('2026-12-06T12:00:00+09:00');h.run('App.updateView();App.tick()');
    assert.equal(h.records().length,2);assert.deepEqual(h.records().find(t=>t.scheduledDate===today),restored);
    const fresh=h.records().find(t=>t.scheduledDate===next);assert.equal(fresh.fromDailyId,'routine');assert.equal(fresh.isScheduleDetached,false);
});
test('revival validation/cancel missing record does not mutate or create unexpected task',()=>{
    const h=setup(syncSeed(true,[rec('historic',today,{fromDailyId:'routine',isCompleted:true})],{notifyConfig:notifyOff}));
    const old=h.records();
    revertRecord(h,'historic',{start:'13:00',end:'12:00'});assert.deepEqual(h.records(),old);assert.equal(h.get('todo-error-msg').style.display,'block');
    revertRecord(h,'not-found');assert.deepEqual(h.records(),old);
});
console.log('STEP4 REVIVE GROUPS: '+(count-beforeStep4)+'; REGRESSION TOTAL: '+count);

// Step 4.5: all deletion paths share Todo notification cleanup.
const beforeStep45=count;
const step45Routes=[
    ['current delete', null, h=>h.run('TaskManager.deleteCurrentTodo("target")')],
    ['daily delete','fromDailyId',h=>h.run('TaskManager.deleteDailyTodo("routine")')],
    ['weekly delete','fromWeeklyId',h=>h.run('TaskManager.deleteTodo(6,"sat")')],
    ['daily weekday off','fromDailyId',h=>toggleDaily(h,noSaturday)],
    ['weekly own weekday off','fromWeeklyId',h=>{realDayCopy(h);chooseDays(h,6,'sat',[5])}],
    ['weekly other weekday off','fromWeeklyId',h=>{realDayCopy(h);chooseDays(h,5,'fri',[5])}]
];
function step45Fixture(key,end='13:00',showToast=true,protectedRecords=false){
    const src=key==='fromWeeklyId'?'sat':'routine';
    const target=rec('target',today,{end,...(key?{[key]:src}:{isAdhoc:true})});
    const records=[target,rec('unrelated',today,{isAdhoc:true,start:'16:00',end:'18:00'})];
    if(protectedRecords&&key) records.push(
        rec('completed',today,{[key]:src,isCompleted:true,endNotified:true}),
        rec('full',today,{[key]:src,isFullCompleted:true}),
        rec('deleted',today,{[key]:src,isDeleted:true}),
        rec('detached',today,{[key]:src,isScheduleDetached:true}),
        rec('carried',past,{[key]:src})
    );
    const s={currentTodoList:dataOf(records),notifyConfig:{showToast,startNotify:true,endNotify:true}};
    if(key==='fromDailyId')s.dailyTodo=[{...template,end}];
    if(key==='fromWeeklyId'){
        s.weeklyTodo=week(6,[{...template,id:'sat',end}]);
        s.weeklyTodo[5]=[{...template,id:'fri',end}];
    }
    return setup(s);
}
const notify45=(h,id)=>h.run('TodoNotifier.send("start","x",'+JSON.stringify(id)+',"game1");TodoNotifier.send("end","x",'+JSON.stringify('end-'+id)+',"game2")');
function assertNotifications45(h,id,exists,showToast=true){
    for(const nid of [id,'end-'+id]){
        assert.equal(h.run('TodoNotifier.unreadNotificationIds.has('+JSON.stringify(nid)+')'),exists,nid+' unread');
        assert.equal(h.run('ToastManager.has('+JSON.stringify(nid)+',"todo-notification")'),exists&&showToast,nid+' toast');
    }
    assert.equal(h.run('TodoNotifier.notifiedStartIds.has('+JSON.stringify(id)+')'),exists,id+' history');
}
for(const [name,key,remove] of step45Routes){
    for(const end of ['13:00','11:00']){
        test(name+' clears real '+(end==='13:00'?'start':'end')+' notification immediately',()=>{
            const h=step45Fixture(key,end);
            h.run('TodoNotifier.check(TodoStore.currentData.todos)');
            assert.equal(h.nodes.length,1);
            assert.equal(h.nodes[0].id,end==='13:00'?'toast-target':'toast-end-target');
            const sounds=h.sounds.slice();
            h.run('document.title="【！】新着Todo"');
            remove(h);
            assert.equal(h.nodes.length,0);
            assertNotifications45(h,'target',false);
            assert.equal(h.run('TodoNotifier.blinkInterval'),null);
            assert.equal(h.doc.title,'TodoScheduler');
            assert.deepEqual(h.sounds,sounds);
            if(key)assert.ok(!h.records().some(t=>t.id==='target'));
            else assert.equal(h.records().find(t=>t.id==='target').isDeleted,true);
            h.run('App.updateView();App.tick()');
            assert.equal(h.nodes.length,0);
            assert.deepEqual(h.sounds,sounds);
        });
    }
    test(name+' clears only removed IDs, keeps unrelated and protected records, system notifications and warning',()=>{
        const h=step45Fixture(key,'13:00',true,true);
        const protectedIds=h.records().filter(t=>t.id!=='target').map(t=>t.id);
        const before=h.records().filter(t=>t.id!=='target');
        for(const id of ['target',...protectedIds])notify45(h,id);
        h.run('TodoNotifier.send("system","x","system","game2");ToastManager.show({id:"target",group:"system-warning",title:"warning",message:"x"});TodoNotifier.dismiss("target")');
        const sounds=h.sounds.slice();
        remove(h);
        assertNotifications45(h,'target',false);
        for(const id of protectedIds)assertNotifications45(h,id,true);
        assert.equal(h.run('ToastManager.has("system","todo-notification")'),true);
        assert.equal(h.run('TodoNotifier.unreadNotificationIds.has("system")'),true);
        assert.equal(h.run('ToastManager.has("target","system-warning")'),true);
        assert.notEqual(h.run('TodoNotifier.blinkInterval'),null);
        assert.deepEqual(h.records().filter(t=>t.id!=='target'),before);
        assert.deepEqual(h.sounds,sounds);
        // 既に退出アニメーション中だったトーストの保険タイマーが動いても副作用なし。
        for(const c of h.callbacks.filter(c=>c.ms===500))c.fn();
        assertNotifications45(h,'target',false);
        for(const id of protectedIds)assertNotifications45(h,id,true);
    });
    test(name+' clears invisible unread states when toast display is OFF',()=>{
        const h=step45Fixture(key,'13:00',false);
        notify45(h,'target');notify45(h,'unrelated');
        assert.equal(h.nodes.length,0);
        assertNotifications45(h,'target',true,false);
        remove(h);
        assertNotifications45(h,'target',false,false);
        assertNotifications45(h,'unrelated',true,false);
        assert.notEqual(h.run('TodoNotifier.blinkInterval'),null);
        h.run('TodoNotifier.clearTodoNotifications(["unrelated"])');
        assert.equal(h.run('TodoNotifier.blinkInterval'),null);
    });
}
test('daily weekday OFF batches all actually removed IDs and preserves completed/detached',()=>{
    const h=step45Fixture('fromDailyId','13:00',true,true);
    h.run('TodoStore.dailyData.push({...TodoStore.dailyData[0],id:"routine2",name:"second"});App.updateView()');
    const second=h.records().find(t=>t.fromDailyId==='routine2').id;
    notify45(h,'target');notify45(h,second);notify45(h,'completed');notify45(h,'detached');
    h.run('let clearedBatches=[];const originalClear=TodoNotifier.clearTodoNotifications;TodoNotifier.clearTodoNotifications=function(ids){if(ids.length)clearedBatches.push([...ids]);return originalClear.call(this,ids)}');
    toggleDaily(h,noSaturday);
    assertNotifications45(h,'target',false);
    assertNotifications45(h,second,false);
    assertNotifications45(h,'completed',true);
    assertNotifications45(h,'detached',true);
    assert.deepEqual(JSON.parse(h.run('JSON.stringify(clearedBatches)')),[['target',second]]);
});
test('clearing duplicate / nonexistent IDs is idempotent and protects system group and normal system notification',()=>{
    const h=setup();
    notify45(h,'a');notify45(h,'ab');
    h.run('TodoNotifier.showNotification("duplicate","x","a");TodoNotifier.send("system","x","system","game2");ToastManager.show({id:"a",group:"system-warning",title:"warning",message:"x"});TodoNotifier.clearTodoNotifications(["a","a","missing","system"]);TodoNotifier.clearTodoNotifications(["a"]);TodoNotifier.clearTodoNotifications([])');
    assertNotifications45(h,'a',false);
    assertNotifications45(h,'ab',true);
    assert.equal(h.run('ToastManager.has("system","todo-notification")'),true);
    assert.equal(h.run('ToastManager.has("a","system-warning")'),true);
    assert.notEqual(h.run('TodoNotifier.blinkInterval'),null);
});
test('resetNotification uses common cleanup and permits a new start notification',()=>{
    const h=setup();
    notify45(h,'a');h.run('TodoNotifier.resetNotification("a")');
    assertNotifications45(h,'a',false);
    h.run('TodoNotifier.send("new","x","a","game1")');
    assert.equal(h.run('TodoNotifier.notifiedStartIds.has("a")'),true);
    assert.equal(h.run('ToastManager.has("a","todo-notification")'),true);
    assert.equal(h.run('ToastManager.has("end-a","todo-notification")'),false);
});
test('failed daily weekday save does not clear notifications before commit',()=>{
    const h=step45Fixture('fromDailyId');
    notify45(h,'target');h.failSave(true);
    assert.throws(()=>toggleDaily(h,noSaturday),/simulated write failure/);
    assertNotifications45(h,'target',true);
});
test('daily and weekly weekday ON again regenerate unfinished Todo and new notification normally',()=>{
    for(const key of ['fromDailyId','fromWeeklyId']){
        const h=step45Fixture(key);
        h.run('TodoNotifier.check(TodoStore.currentData.todos)');
        if(key==='fromDailyId')toggleDaily(h,noSaturday);else{realDayCopy(h);chooseDays(h,5,'fri',[5])}
        assertNotifications45(h,'target',false);
        if(key==='fromDailyId')toggleDaily(h,activeAll);else chooseDays(h,5,'fri',[5,6]);
        const fresh=h.records().find(t=>t[key]);
        assert.ok(fresh);assert.notEqual(fresh.id,'target');
        assert.equal(h.run('ToastManager.has('+JSON.stringify(fresh.id)+',"todo-notification")'),true);
        assert.equal(h.run('TodoNotifier.notifiedStartIds.has('+JSON.stringify(fresh.id)+')'),true);
    }
});
console.log('STEP4.5 GROUPS: '+(count-beforeStep45)+'; REGRESSION TOTAL: '+count);

// Weekly batch edit: captured source + IDs, differential update, one commit.
const beforeWeeklyBatch=count;
const weeklyBase={...template,id:'source',name:'routine',start:'08:00',end:'13:00',notifyOverride:'start',isCarryOver:true};
function batchFixture({sourceDay=5,protectedFlag=null,carry=true}={}){
    const w=week(sourceDay,[weeklyBase]);
    w[6]=[{...weeklyBase,id:'today-match',notifyOverride:'none',isCarryOver:carry},
          {...weeklyBase,id:'distinct',name:'other'}];
    if(sourceDay===6){w[6]=[weeklyBase];w[5]=[{...weeklyBase,id:'fri-match',notifyOverride:'none',isCarryOver:carry}]}
    const todaySource=sourceDay===6?'source':'today-match';
    return setup({weeklyTodo:w,notifyConfig:{startNotify:false,endNotify:false},currentTodoList:dataOf([
        rec('today-copy',today,{fromWeeklyId:todaySource,notifyOverride:sourceDay===6?'start':'none',isCarryOver:sourceDay===6?true:carry,...(protectedFlag?{[protectedFlag]:true}:{})}),
        rec('past-copy',past,{fromWeeklyId:todaySource})
    ])});
}
function editSnapshot(h,day=5){return JSON.parse(h.run('JSON.stringify(TaskSchedule.captureWeeklyEdit('+day+',"source"))'))}
function batchSave(h,day,changes,selected){
    const e=editSnapshot(h,day);
    assert.ok(e);
    h.run('TaskManager.saveWeeklyEdit('+JSON.stringify(e)+','+JSON.stringify({...weeklyBase,...changes})+','+JSON.stringify(selected)+')');
}
const weeklyOf=h=>JSON.parse(h.run('JSON.stringify(TodoStore.data)'));
test('same-day matches selector identifies exact source by ID, each first other match, not optional setting differences',()=>{
    const h=batchFixture({carry:false});h.run('TodoStore.data[5].unshift({...TodoStore.data[5][0],id:"duplicate-source"});TodoStore.data[6].push({...TodoStore.data[6][0],id:"duplicate-other"})');
    const e=editSnapshot(h);
    assert.deepEqual(e.matchedIds,[null,null,null,null,null,'source','today-match']);
    h.run('TodoStore.data[5][1].name="after capture"');
    assert.equal(e.original.name,'routine');
});
test('selected existing destination retains different individual notification and carry when unchanged',()=>{
    const h=batchFixture({carry:false});const before=weeklyOf(h);const copies=h.records();
    const start=h.writes.length;
    batchSave(h,5,{name:'updated',start:'09:00'},[6]);
    const w=weeklyOf(h);
    assert.equal(w[5][0].id,'source');assert.equal(w[5][0].name,'updated');assert.deepEqual(w[5][0].notifyOverride, legacyNotification('start'));
    assert.equal(w[6][0].id,'today-match');assert.equal(w[6][0].name,'updated');assert.equal(w[6][0].start,'09:00');
    assert.deepEqual(w[6][0].notifyOverride, legacyNotification('none'));assert.equal(w[6][0].isCarryOver,false);
    assert.deepEqual(w[6][1],before[6][1]);assert.equal(h.records().find(t=>t.id==='today-copy').name,'updated');
    assert.deepEqual(h.records().find(t=>t.id==='today-copy').notifyOverride, legacyNotification('none'));
    assert.deepEqual(h.records().find(t=>t.id==='past-copy'),copies.find(t=>t.id==='past-copy'));
    assert.equal(h.writes.slice(start).filter(k=>k==='weeklyTodo').length,1);
});
test('changed individual setting is applied, unselected weekday unchanged, source always updated',()=>{
    const h=batchFixture();h.run('TodoStore.data[4].push({...TodoStore.data[5][0],id:"thu",notifyOverride:"end"})');
    const before=weeklyOf(h);
    batchSave(h,5,{notifyOverride:'all',isCarryOver:false},[4]);
    const w=weeklyOf(h);
    assert.deepEqual(w[6],before[6]);assert.deepEqual(w[4][0].notifyOverride, legacyNotification('all'));assert.equal(w[4][0].isCarryOver,false);
    assert.deepEqual(w[5][0].notifyOverride, legacyNotification('all'));assert.equal(w[5][0].isCarryOver,false);
});
test('newly selected day is a full copy, no duplicate ID, source locked even if omitted',()=>{
    const h=batchFixture({carry:false});
    batchSave(h,5,{name:'updated',notifyOverride:'end'},[1,6,1]);
    const w=weeklyOf(h);
    assert.equal(w[1].length,1);assert.equal(w[1][0].name,'updated');assert.deepEqual(w[1][0].notifyOverride, legacyNotification('end'));
    assert.equal(w[1][0].isCarryOver,true);assert.notEqual(w[1][0].id,'source');assert.notEqual(w[1][0].id,'today-match');
    assert.equal(w[5][0].name,'updated');assert.equal(w[6][0].isCarryOver,false);
    assert.deepEqual(weeklyOf(setup(snapshot(h))),w);
});
test('switching check to duration clears carry flag even if unedited source already false',()=>{
    const h=batchFixture({carry:true});h.run('TodoStore.data[5][0].isCarryOver=false');
    batchSave(h,5,{taskType:'duration',isCarryOver:false},[6]);
    const w=weeklyOf(h);assert.equal(w[6][0].taskType,'duration');assert.equal(w[6][0].isCarryOver,false);
});
test('switching to start-only canonicalizes end and type',()=>{
    const h=batchFixture();
    batchSave(h,5,{hasTime:false,end:'23:59',taskType:'check'},[6]);
    const t=weeklyOf(h)[6][0];
    assert.equal(t.hasTime,false);assert.equal(t.end,'23:59');assert.equal(t.taskType,'check');
});
for(const flag of ['isCompleted','isFullCompleted','isDeleted','isScheduleDetached']){
    test('batch edit protects '+flag+' in current Todo',()=>{
        const h=batchFixture({protectedFlag:flag});const before=h.records().find(t=>t.id==='today-copy');
        batchSave(h,5,{name:'updated'},[6]);
        assert.equal(weeklyOf(h)[6][0].name,'updated');
        assert.deepEqual(h.records().find(t=>t.id==='today-copy'),before);
        assert.equal(h.records().filter(t=>t.fromWeeklyId==='today-match'&&t.scheduledDate===today).length,1);
    });
}
test('source-only with today as origin updates today but leaves other matching days',()=>{
    const h=batchFixture({sourceDay:6});const before=weeklyOf(h);
    batchSave(h,6,{name:'only source'},[]);
    assert.deepEqual(weeklyOf(h)[5],before[5]);assert.equal(h.records().find(t=>t.id==='today-copy').name,'only source');
});
test('new today copy is expanded by normal schedule only when due, source ID is fresh',()=>{
    const w=week(5,[weeklyBase]);w[4]=[{...weeklyBase,id:'thu'}];
    for(const start of ['08:00','15:00']){
        const h=setup({weeklyTodo:w,notifyConfig:notifyOff});
        batchSave(h,5,{name:'new',start,end:'18:00'},[6]);
        const added=weeklyOf(h)[6][0];assert.equal(added.name,'new');
        const current=h.records().filter(t=>t.fromWeeklyId===added.id);assert.equal(current.length,start==='08:00'?1:0);
        if(current.length)assert.equal(current[0].scheduledDate,today);
    }
});
test('newly selected today can reuse weekday removal history, keeping completed record protected',()=>{
    const w=week(5,[weeklyBase]);w[6]=[{...weeklyBase,id:'historic-template'}];
    const h=realDayCopy(setup({weeklyTodo:w,notifyConfig:notifyOff,currentTodoList:dataOf([rec('historic',today,{fromWeeklyId:'historic-template',isCompleted:true})])}));
    chooseDays(h,5,'source',[5]);assert.equal(historyOf(h).length,1);
    const before=h.records()[0];
    batchSave(h,5,{name:'updated'},[6]);
    assert.equal(weeklyOf(h)[6][0].id,'historic-template');
    assert.equal(weeklyOf(h)[6][0].name,'updated');assert.deepEqual(h.records(),[before]);assert.deepEqual(historyOf(h),[]);
});
test('save uses current day after midnight, not edit opening day',()=>{
    const h=batchFixture();const e=editSnapshot(h);h.advance('2026-12-06T10:00:00+09:00');h.run('App.tick()');
    const old=h.records().find(t=>t.id==='today-copy');
    h.run('TaskManager.saveWeeklyEdit('+JSON.stringify(e)+','+JSON.stringify({...weeklyBase,name:'new'})+',[0,6])');
    const w=weeklyOf(h);assert.equal(w[0][0].name,'new');
    assert.deepEqual(h.records().find(t=>t.id==='today-copy'),old);
    assert.equal(h.records().find(t=>t.fromWeeklyId===w[0][0].id).scheduledDate,next);
});
test('missing captured target is skipped rather than modifying another same-name item',()=>{
    const h=batchFixture();const e=editSnapshot(h);
    h.run('TodoStore.data[6]=TodoStore.data[6].filter(t=>t.id!=="today-match");TodoStore.data[6].push({...TodoStore.data[5][0],id:"replacement"})');
    h.run('TaskManager.saveWeeklyEdit('+JSON.stringify(e)+','+JSON.stringify({...weeklyBase,name:'changed'})+',[6])');
    assert.equal(weeklyOf(h)[6].find(t=>t.id==='replacement').name,'routine');
});
console.log('WEEKLY BATCH GROUPS: '+(count-beforeWeeklyBatch)+'; REGRESSION TOTAL: '+count);

// 未来のTodo：既存のTodo配列でのライフサイクル
const futureRec=(id,date=next,props={})=>rec(id,date,{name:id,isAdhoc:true,isCarryOver:false,...props});
const addFuture=(h,date)=>{
    h.get('input-future-date').value=date;
    h.run('App.currentContext={todoId:null,isAdhoc:true,isFuture:true};TaskManager.handleSave()');
};
test('future add: same array, local date, editable times, no notification or current display',()=>{
    const h=setup();
    h.get('input-task-type').value='duration';h.get('input-is-carry-over').checked=false;
    addFuture(h,next);
    const [t]=h.records();
    assert.equal(t.scheduledDate,next);assert.equal(t.isAdhoc,true);
    assert.equal(t.fromDailyId,null);assert.equal(t.fromWeeklyId,null);
    assert.equal(t.start,'08:00');assert.equal(t.end,'13:00');assert.equal(t.isCompleted,false);
    assert.deepEqual(h.futureVisible(),[t]);assert.deepEqual(h.visible(),[]);
    assert.deepEqual(JSON.parse(h.entries.currentTodoList).todos,[t]);
    assert.deepEqual(h.sounds,[]);assert.deepEqual(h.nodes,[]);
});
test('future date validation: past, empty, invalid calendar date, and changed day',()=>{
    const h=setup();
    for(const date of [past,'','2026-02-30','2026-12-6','10000-01-01']){
        const before=h.entries.currentTodoList;addFuture(h,date);
        assert.equal(h.entries.currentTodoList,before);assert.equal(h.get('todo-error-msg').style.display,'block');
        assert.equal(h.get('todo-error-msg').textContent,'予定日は今日以降の日付を設定してください');
    }
    h.advance('2026-12-06T08:00:00+09:00');addFuture(h,today);
    assert.equal(h.get('input-future-date').min,next);assert.equal(h.records().length,0);
    addFuture(h,'2026-12-07');assert.equal(h.records().length,1);
    assert.equal(h.get('todo-error-msg').style.display,'none');
});
test('future form keeps existing time validation and start-only normalization',()=>{
    const h=setup();h.run('TodoModal.getTime=k=>k==="start"?"17:00":"10:00"');
    addFuture(h,next);assert.equal(h.records().length,0);
    assert.equal(h.get('todo-error-msg').style.display,'block');
    h.get('input-has-time').value='false';addFuture(h,next);
    assert.equal(h.records()[0].start,'17:00');assert.equal(h.records()[0].end,'23:59');
    assert.equal(h.records()[0].hasTime,false);assert.equal(h.get('todo-error-msg').style.display,'none');
});
test('future edit preserves ID and changes all settings/date without syncing or notifying',()=>{
    const h=setup({currentTodoList:dataOf([futureRec('reserved')]),dailyTodo:[template]});
    h.get('input-future-date').value='2027-01-10';
    h.get('input-has-time').value='false';h.get('input-notify-override').value='none';
    h.run('App.currentContext={todoId:"reserved",isAdhoc:true,isFuture:true};TaskManager.handleSave()');
    const t=h.records().find(t=>t.id==='reserved');
    assert.equal(t.scheduledDate,'2027-01-10');assert.equal(t.name,'edited');
    assert.equal(t.hasTime,false);assert.equal(t.isCarryOver,true);assert.deepEqual(t.notifyOverride, legacyNotification('none'));
    assert.equal(t.fromDailyId,null);assert.equal(t.fromWeeklyId,null);
    assert.deepEqual(h.futureVisible(),[t]);assert.equal(h.sounds.length,1); // daily template only
    assert.ok(!h.nodes.some(n=>n.id.includes('reserved')));
});
test('future records survive intermediate rollover and reload regardless of carry flag',()=>{
    const later='2026-12-10',tasks=[futureRec('off',later),futureRec('on',later,{isCarryOver:true})];
    const h=setup({currentTodoList:oldData('2026-12-04',tasks)});
    assert.deepEqual(h.records(),tasks.map(t=>({...t,notifyOverride:legacyNotification("default")})));
    h.advance('2026-12-09T20:00:00+09:00');h.run('App.tick();App.updateView()');
    assert.deepEqual(h.records(),tasks.map(t=>({...t,notifyOverride:legacyNotification("default")})));
    const saved=Object.fromEntries(Object.entries(h.entries).map(([k,v])=>[k,JSON.parse(v)]));
    const reloaded=setup(saved,'2026-12-09T21:00:00+09:00');
    assert.deepEqual(reloaded.futureVisible(),tasks.map(t=>({...t,notifyOverride:legacyNotification("default")})));assert.deepEqual(reloaded.visible(),[]);
    assert.deepEqual(reloaded.sounds,[]);
});
test('due date uses same ID and existing start visibility, notification and duration completion',()=>{
    const duration=futureRec('timed',next,{start:'09:00',end:'10:00',taskType:'duration'});
    const h=setup({currentTodoList:dataOf([duration])});
    h.run('App.tick()');assert.deepEqual(h.sounds,[]);assert.equal(h.records()[0].isCompleted,undefined);
    h.advance('2026-12-06T00:00:00+09:00');h.run('App.tick()');
    assert.equal(h.futureVisible()[0].id,'timed');assert.deepEqual(h.visible(),[]);
    assert.equal(h.records()[0].id,'timed');assert.deepEqual(h.sounds,[]);
    h.advance('2026-12-06T09:00:00+09:00');h.run('App.tick();App.tick()');
    assert.deepEqual(h.futureVisible(),[]);assert.equal(h.visible()[0].id,'timed');assert.deepEqual(h.sounds,[['notify','game1','start']]);
    h.advance('2026-12-06T10:00:00+09:00');h.run('App.tick();App.tick()');
    assert.equal(h.records()[0].isCompleted,true);assert.equal(h.records()[0].id,'timed');
    assert.equal(h.records()[0].endNotified,true);assert.deepEqual(h.sounds.map(s=>s[2]),['start','end']);
    h.get('current-view-mode').value='completed';h.run('App.updateView()');assert.equal(h.visible()[0].id,'timed');
});
test('missed due date: carry survives independently of missed expansion config, other tasks disappear',()=>{
    for(const skip of [true,false]){
        const earlier='2026-11-29';
        const h=setup({taskConfig:config(1,skip),currentTodoList:oldData('2026-11-28',[
            futureRec('carry',earlier,{isCarryOver:true}),
            futureRec('drop',earlier),futureRec('duration',next,{taskType:'duration'}),
            futureRec('off',next),futureRec('on',next,{isCarryOver:true})
        ])},'2026-12-08T12:00:00+09:00');
        assert.deepEqual(h.records().map(t=>t.id),['carry','on']);
        assert.deepEqual(h.visible().map(t=>t.id),['carry','on']);assert.deepEqual(h.futureVisible(),[]);
        h.run('App.tick()');assert.deepEqual(h.sounds,[]);
        assert.ok(h.records().every(t=>!t.isCompleted));
    }
});
test('future is independent of completed view, not manually completed before due',()=>{
    const h=setup({currentTodoList:dataOf([futureRec('future'),rec('completed',today,{isCompleted:true})])});
    h.get('current-view-mode').value='completed';h.run('App.updateView();TaskManager.completeTodo("future");TaskManager.confirmAllFullComplete();');
    assert.equal(h.records().find(t=>t.id==='future').isCompleted,undefined);
    assert.equal(h.records().find(t=>t.id==='completed').isFullCompleted,true);
    assert.equal(h.futureVisible()[0].id,'future');
});
test('future delete removes record only, not same-name current or templates, and does not reappear',()=>{
    const h=setup({currentTodoList:dataOf([futureRec('future'),rec('today',today)]),dailyTodo:[template]});
    h.run('TaskManager.deleteFutureTodo("future")');
    assert.ok(!h.records().some(t=>t.id==='future'));
    assert.equal(h.run('TodoStore.dailyData.length'),1);
    assert.ok(h.records().some(t=>t.id==='today'));
    h.advance('2026-12-06T12:00:00+09:00');h.run('App.tick()');
    assert.ok(!h.records().some(t=>t.id==='future'));assert.deepEqual(h.futureVisible(),[]);
});
test('stale future edit cannot move a Todo that has already reached its due date',()=>{
    const h=setup({currentTodoList:dataOf([futureRec('future')])});
    h.advance('2026-12-06T12:00:00+09:00');h.get('input-future-date').value='2026-12-09';
    h.run('App.currentContext={todoId:"future",isAdhoc:true,isFuture:true};TaskManager.handleSave()');
    assert.equal(h.records()[0].scheduledDate,next);assert.equal(h.get('todo-error-msg').style.display,'block');
    assert.match(h.get('todo-error-msg').textContent,/編集対象が未来のTodoではなくなりました/);
});
test('local tomorrow across year and leap day',()=>{
    const h=setup();
    for(const [date,key] of [['2026-12-31','2027-01-01'],['2028-02-28','2028-02-29'],['2028-02-29','2028-03-01']]){
        assert.equal(h.run('TaskDate.tomorrowKey(new Date("'+date+'T23:59:00+09:00"))'),key);
    }
});
test('future deletion confirmation across midnight does not remove now-current record',()=>{
    const h=setup({currentTodoList:dataOf([futureRec('future')])});
    h.run('let confirmDelete; DeleteModal.open=(_,cb)=>{confirmDelete=cb};TaskManager.deleteFutureTodo("future")');
    h.advance('2026-12-06T12:00:00+09:00');
    h.run('confirmDelete()');
    assert.equal(h.records()[0].id,'future');assert.equal(h.records()[0].scheduledDate,next);
    assert.deepEqual(h.futureVisible(),[]);assert.equal(h.visible()[0].id,'future');
});
test('today reservation: later minute, carry ON/OFF stays future until then',()=>{
    for(const carry of [true,false]){
        const h=setup();
        h.get('input-is-carry-over').checked=carry;
        h.run('TodoModal.getTime=k=>k==="start"?"12:01":"14:00"');addFuture(h,today);
        const [t]=h.records();assert.equal(t.scheduledDate,today);assert.equal(t.isCarryOver,carry);
        assert.deepEqual(h.futureVisible(),[t]);assert.deepEqual(h.visible(),[]);
        h.run('App.tick();App.updateView()');assert.deepEqual(h.sounds,[]);
        const saved=Object.fromEntries(Object.entries(h.entries).map(([k,v])=>[k,JSON.parse(v)]));
        const reloaded=setup(saved,'2026-12-05T12:00:30+09:00');
        assert.deepEqual(reloaded.futureVisible(),[t]);assert.deepEqual(reloaded.visible(),[]);
        reloaded.advance('2026-12-05T12:01:00+09:00');reloaded.run('App.tick();App.tick()');
        assert.deepEqual(reloaded.futureVisible(),[]);assert.equal(reloaded.visible()[0].id,t.id);
        assert.deepEqual(reloaded.sounds,[['notify','game1','start']]);
    }
});
test('today start-only reservation can edit start/date and delete before start without source changes',()=>{
    const h=setup({currentTodoList:dataOf([futureRec('today-future',today,{start:'14:00',hasTime:false,end:'23:59'})]),dailyTodo:[template]});
    h.get('input-has-time').value='false';h.get('input-future-date').value=today;
    h.run('TodoModal.getTime=k=>"13:00";App.currentContext={todoId:"today-future",isAdhoc:true,isFuture:true};TaskManager.handleSave()');
    assert.equal(h.records().find(t=>t.id==='today-future').start,'13:00');
    assert.equal(h.futureVisible()[0].id,'today-future');
    h.get('input-future-date').value=next;h.run('TaskManager.handleSave()');
    assert.equal(h.records().find(t=>t.id==='today-future').scheduledDate,next);
    h.get('input-future-date').value=today;h.run('TaskManager.handleSave()');
    assert.equal(h.records().find(t=>t.id==='today-future').scheduledDate,today);
    h.run('TaskManager.deleteFutureTodo("today-future")');
    assert.ok(!h.records().some(t=>t.id==='today-future'));assert.equal(h.run('TodoStore.dailyData.length'),1);
});
test('future start guard blocks direct current actions and stale future edit/delete at start',()=>{
    const t=futureRec('today-future',today,{start:'12:01',end:'14:00'});
    const h=setup({currentTodoList:dataOf([t])});
    h.run('TaskManager.completeTodo("today-future");TaskManager.deleteCurrentTodo("today-future");TaskManager.confirmFullComplete("today-future")');
    assert.deepEqual(h.records(),[{...t,notifyOverride:legacyNotification("default")}]);assert.deepEqual(h.effects,[]);
    h.run('let onDelete; DeleteModal.open=(_,cb)=>{onDelete=cb};TaskManager.deleteFutureTodo("today-future")');
    h.advance('2026-12-05T12:01:00+09:00');
    h.get('input-future-date').value=next;
    h.run('App.currentContext={todoId:"today-future",isAdhoc:true,isFuture:true};TaskManager.handleSave()');
    assert.equal(h.records()[0].scheduledDate,today);assert.equal(h.get('todo-error-msg').style.display,'block');
    assert.match(h.get('todo-error-msg').textContent,/編集対象が未来のTodoではなくなりました/);
    h.run('onDelete()');assert.equal(h.records()[0].id,t.id);
    assert.equal(h.visible()[0].id,t.id);assert.deepEqual(h.futureVisible(),[]);
});
test('tomorrow reservation remains editable after midnight until its start, then merges normally',()=>{
    const h=setup({currentTodoList:dataOf([futureRec('carry',next,{start:'15:00',end:'16:00',isCarryOver:true})])});
    h.advance('2026-12-06T00:00:00+09:00');h.run('App.tick()');
    assert.equal(h.futureVisible()[0].id,'carry');assert.deepEqual(h.visible(),[]);
    assert.equal(h.run('TaskManager.isEditableFutureTodo(TodoStore.currentData.todos[0])'),true);
    h.get('input-future-date').value=next;h.run('TodoModal.getTime=k=>k==="start"?"01:00":"02:00";App.currentContext={todoId:"carry",isAdhoc:true,isFuture:true};TaskManager.handleSave()');
    assert.equal(h.records()[0].start,'01:00');assert.equal(h.futureVisible()[0].id,'carry');
    h.advance('2026-12-06T01:00:00+09:00');h.run('App.tick()');
    assert.equal(h.visible()[0].id,'carry');assert.deepEqual(h.futureVisible(),[]);
});
test('same-day unstarted schedule instances and completed records retain original visibility rules',()=>{
    const h=setup({currentTodoList:dataOf([
        rec('daily-on',today,{start:'14:00',end:'15:00',fromDailyId:'d',isCarryOver:true}),
        rec('weekly-off',today,{start:'14:00',end:'15:00',fromWeeklyId:'w',isCarryOver:false}),
        futureRec('source-on',today,{start:'14:00',end:'15:00',fromDailyId:'s',isCarryOver:true}),
        futureRec('completed',today,{start:'14:00',end:'15:00',isCompleted:true}),
        futureRec('pending',today,{start:'14:00',end:'15:00',isCarryOver:true}),
        futureRec('now',today,{start:'12:00',end:'15:00'})
    ])});
    assert.deepEqual(h.visible().map(t=>t.id),['daily-on','source-on','now']);
    assert.deepEqual(h.futureVisible().map(t=>t.id),['pending']);
    h.get('current-view-mode').value='completed';h.run('App.updateView()');
    assert.deepEqual(h.visible().map(t=>t.id),['completed']);
    assert.deepEqual(h.futureVisible().map(t=>t.id),['pending']);
});
test('last minute start-only today stays current, tomorrow at 00:00 stays valid',()=>{
    const h=setup({},'2026-12-05T23:59:00+09:00');
    h.get('input-has-time').value='false';h.get('input-is-carry-over').checked=false;
    h.run('TodoModal.getTime=k=>"23:59"');addFuture(h,today);
    assert.equal(h.records().length,1);assert.equal(h.visible()[0].start,'23:59');assert.deepEqual(h.futureVisible(),[]);
    h.run('TodoModal.getTime=k=>"00:00"');addFuture(h,next);
    assert.equal(h.records().length,2);assert.equal(h.futureVisible()[0].start,'00:00');
    h.advance('2026-12-06T00:00:00+09:00');h.run('App.tick()');
    assert.equal(h.visible().length,1);assert.deepEqual(h.futureVisible(),[]);
});
// 当日Todoの延期：現在と未来を同じ実体のまま往復する。
const rescheduleCurrent=(h,id,start,end,hasTime=true)=>{
    h.get('input-has-time').value=String(hasTime);
    h.run('TodoModal.getTime=k=>k==="start"?'+JSON.stringify(start)+':'+JSON.stringify(end)+';App.currentContext={todoId:'+JSON.stringify(id)+',isCurrentEdit:true};TaskManager.handleSave()');
};
test('current edit, add, and today revert unlock start; past edit/revert remain locked',()=>{
    const h=setup({currentTodoList:dataOf([futureRec('single',today),rec('daily',today,{fromDailyId:'d'}),rec('weekly',today,{fromWeeklyId:'w'}),rec('old',past),rec('done',today,{isCompleted:true}),rec('deleted',today,{isDeleted:true})])});
    h.run('let openArgs;TodoModal.open=(...args)=>openArgs=args');
    for(const id of ['single','daily','weekly','old']){
        h.run('App.editCurrentTodo('+JSON.stringify(id)+')');
        assert.equal(h.run('openArgs[1]'),id);assert.equal(h.run('openArgs[2].isStartLocked'),id==='old');
    }
    for(const id of ['done','deleted']){
        h.run('openArgs=null;App.editCurrentTodo('+JSON.stringify(id)+')');assert.equal(h.run('openArgs'),null);
    }
    h.run('App.addTodo(null,true)');assert.equal(h.run('openArgs[2].isStartLocked'),false);assert.equal(h.run('openArgs[2].startTime'),'12:00');
    h.run('App.revertToIncomplete("done")');assert.equal(h.run('openArgs[2].isStartLocked'),false);
    h.run('App.revertToIncomplete("old")');assert.equal(h.run('openArgs[2].isStartLocked'),true);
});
test('postpone single Todo: identical ID, no old alerts, new start/end and automatic completion',()=>{
    const h=setup({currentTodoList:dataOf([futureRec('postpone',today,{end:'13:00',taskType:'duration'})])});
    h.run('App.updateView()');assert.equal(h.run('TodoNotifier.notifiedStartIds.has("postpone")'),true);
    h.get('input-task-type').value='duration';h.get('input-is-carry-over').checked=false;
    rescheduleCurrent(h,'postpone','13:30','14:30');
    const [t]=h.records();assert.equal(t.id,'postpone');assert.equal(t.scheduledDate,today);assert.equal(t.start,'13:30');assert.equal(t.isAdhoc,true);
    assert.equal(t.endNotified,false);assert.deepEqual(h.visible(),[]);assert.deepEqual(h.futureVisible(),[t]);
    assert.equal(h.run('TodoNotifier.notifiedStartIds.has("postpone")'),false);assert.equal(h.nodes.length,0);
    const count=h.sounds.length;
    h.advance('2026-12-05T13:29:00+09:00');h.run('App.tick()');assert.equal(h.sounds.length,count);assert.equal(h.futureVisible().length,1);
    h.advance('2026-12-05T13:30:00+09:00');h.run('App.tick()');assert.deepEqual(h.futureVisible(),[]);assert.equal(h.visible()[0].id,'postpone');
    assert.equal(h.sounds.length,count+1);assert.equal(h.sounds.at(-1)[2],'start');
    h.advance('2026-12-05T14:30:00+09:00');h.run('App.tick()');assert.equal(h.sounds.at(-1)[2],'end');assert.equal(h.records()[0].isCompleted,true);
});
test('current edit at or before current minute stays current, invalid end never saves',()=>{
    for(const start of ['11:30','12:00']){
        const h=setup({currentTodoList:dataOf([futureRec('single',today)])});
        rescheduleCurrent(h,'single',start,'14:00');
        assert.equal(h.visible()[0].start,start);assert.deepEqual(h.futureVisible(),[]);
        const before=h.entries.currentTodoList;rescheduleCurrent(h,'single','15:00','14:00');
        assert.equal(h.entries.currentTodoList,before);assert.match(h.get('todo-error-msg').textContent,/終了時間は開始時間よりも後/);
    }
});
test('postponing current start-only Todo preserves start-only settings and carry-over flag',()=>{
    const h=setup({currentTodoList:dataOf([futureRec('single',today,{hasTime:false,end:'23:59',isCarryOver:true})])});
    rescheduleCurrent(h,'single','15:00','09:00',false);
    const [t]=h.futureVisible();assert.equal(t.start,'15:00');assert.equal(t.end,'23:59');assert.equal(t.hasTime,false);assert.equal(t.isCarryOver,true);
    h.advance('2026-12-05T15:00:00+09:00');h.run('App.tick()');assert.equal(h.visible()[0].id,'single');
});
for(const sourceKind of ['daily','weekly']){
    const daily=sourceKind==='daily',sourceKey=daily?'fromDailyId':'fromWeeklyId';
    const fixture=()=>setup(daily?{dailyTodo:[template]}:{weeklyTodo:week(6,[template])});
    test(sourceKind+' postponement retains source and date, detaches without re-expansion and survives reload',()=>{
        const h=fixture();const old=h.records()[0],id=old.id,sourceBefore=h.entries[daily?'dailyTodo':'weeklyTodo'];
        assert.equal(old[sourceKey],'routine');assert.equal(old.isScheduleDetached,false);
        rescheduleCurrent(h,id,'15:00','16:00');
        const [t]=h.records();assert.equal(t.id,id);assert.equal(t[sourceKey],'routine');assert.equal(t.scheduledDate,today);assert.equal(t.isAdhoc,false);assert.equal(t.isScheduleDetached,true);
        assert.equal(h.entries[daily?'dailyTodo':'weeklyTodo'],sourceBefore);assert.equal(h.visible().length,0);assert.equal(h.futureVisible()[0].id,id);
        assert.equal(h.run('TaskManager.isEditableFutureTodo(TodoStore.currentData.todos[0])'),true);
        h.run('App.updateView();App.tick()');assert.equal(h.records().length,1);
        const stored=Object.fromEntries(Object.entries(h.entries).map(([k,v])=>[k,JSON.parse(v)]));
        const reloaded=setup(stored);assert.equal(reloaded.futureVisible()[0].id,id);assert.equal(reloaded.records().length,1);
        // 元テンプレートの編集を受けないことを共通の同期処理で確認。
        reloaded.run('TaskManager._updateSyncedCurrentTodo('+JSON.stringify(sourceKey)+',"routine",'+JSON.stringify(today)+',{name:"changed source",start:"08:00"},true)');
        assert.equal(reloaded.records()[0].start,'15:00');assert.equal(reloaded.records()[0].name,t.name);
        // 開始時刻前は現在のメニューから操作不可。開始時刻に同一IDで戻る。
        reloaded.run('TaskManager.completeTodo('+JSON.stringify(id)+')');assert.equal(reloaded.records()[0].isCompleted,false);
        reloaded.advance('2026-12-05T15:00:00+09:00');reloaded.run('App.tick()');
        assert.equal(reloaded.visible()[0].id,id);assert.equal(reloaded.futureVisible().length,0);assert.equal(reloaded.sounds.at(-1)[2],'start');
    });
    test(sourceKind+' postponed future edit keeps source, rejects changed date/elapsed duration and stale edits',()=>{
        const h=fixture(),id=h.records()[0].id;rescheduleCurrent(h,id,'15:00','16:00');
        h.run('TodoModal.open=()=>{};App.editFutureTodo('+JSON.stringify(id)+');TodoModal.getTime=k=>k==="start"?"16:00":"17:00"');
        assert.equal(h.run('App.currentContext.isAdhoc'),false);assert.equal(h.run('App.currentContext.isFuture'),true);
        const before=h.entries.currentTodoList;h.get('input-future-date').value=next;h.run('TaskManager.handleSave()');
        assert.equal(h.entries.currentTodoList,before);assert.match(h.get('todo-error-msg').textContent,/予定日は変更できません/);
        h.get('input-future-date').value=today;h.get('input-task-type').value='duration';
        h.run('TodoModal.getTime=k=>k==="start"?"11:00":"12:00";TaskManager.handleSave()');
        assert.equal(h.entries.currentTodoList,before);assert.match(h.get('todo-error-msg').textContent,/終了時間は現在時刻より後/);
        h.get('input-task-type').value='check';h.run('TodoModal.getTime=k=>k==="start"?"16:00":"17:00";TaskManager.handleSave()');
        const [t]=h.futureVisible();assert.equal(t.id,id);assert.equal(t.start,'16:00');assert.equal(t.scheduledDate,today);assert.equal(t[sourceKey],'routine');assert.equal(t.isAdhoc,false);assert.equal(t.isScheduleDetached,true);
        h.advance('2026-12-05T16:00:00+09:00');h.run('App.tick();TaskManager.handleSave()');
        assert.match(h.get('todo-error-msg').textContent,/編集対象が未来のTodoではなくなりました/);assert.equal(h.records()[0].start,'16:00');
    });
    test(sourceKind+' postponed delete leaves tombstone, protects against re-expansion and normal next occurrence',()=>{
        const h=fixture(),id=h.records()[0].id;rescheduleCurrent(h,id,'15:00','16:00');
        h.run('let confirmDelete;DeleteModal.open=(_,cb)=>{confirmDelete=cb};TaskManager.deleteFutureTodo('+JSON.stringify(id)+')');assert.equal(h.records()[0].isDeleted,false);
        h.run('confirmDelete();App.updateView();App.tick()');
        assert.equal(h.records().length,1);assert.equal(h.records()[0].id,id);assert.equal(h.records()[0].isDeleted,true);assert.equal(h.records()[0][sourceKey],'routine');
        assert.deepEqual(h.futureVisible(),[]);assert.deepEqual(h.visible(),[]);
        h.advance(daily?'2026-12-06T12:00:00+09:00':'2026-12-12T12:00:00+09:00');h.run('App.tick()');
        assert.equal(h.records().length,1);assert.notEqual(h.records()[0].id,id);assert.equal(h.records()[0][sourceKey],'routine');assert.equal(h.records()[0].isScheduleDetached,false);
    });
}
test('postponed source is protected when its original template is deleted',()=>{
    for(const daily of [true,false]){
        const h=setup(daily?{dailyTodo:[template]}:{weeklyTodo:week(6,[template])}),id=h.records()[0].id;
        rescheduleCurrent(h,id,'15:00','16:00');
        h.run(daily?'TaskManager.deleteDailyTodo("routine")':'TaskManager.deleteTodo(6,"routine")');
        assert.equal(h.run(daily?'TodoStore.dailyData.length':'TodoStore.data[6].length'),0);
        assert.equal(h.records().length,1);assert.equal(h.futureVisible()[0].id,id);assert.equal(h.records()[0].isScheduleDetached,true);
    }
});
test('current edit crossing midnight preserves carried-over original date and times',()=>{
    const h=setup({currentTodoList:dataOf([futureRec('carried',today,{start:'08:00',end:'13:00',isCarryOver:true})])});
    h.advance('2026-12-06T00:01:00+09:00');h.run('App.tick()');
    rescheduleCurrent(h,'carried','15:00','16:00');
    assert.equal(h.records()[0].scheduledDate,today);assert.equal(h.records()[0].start,'08:00');
    assert.equal(h.records()[0].end,'13:00');assert.deepEqual(h.futureVisible(),[]);
});
test('postponed source confirmation crossing start does not delete now-current Todo',()=>{
    const h=setup({dailyTodo:[template]}),id=h.records()[0].id;rescheduleCurrent(h,id,'13:00','14:00');
    h.run('let confirmDelete;DeleteModal.open=(_,cb)=>{confirmDelete=cb};TaskManager.deleteFutureTodo('+JSON.stringify(id)+')');
    h.advance('2026-12-05T13:00:00+09:00');h.run('App.tick();confirmDelete()');assert.equal(h.records()[0].isDeleted,false);assert.equal(h.visible()[0].id,id);
});
test('normal source editing without a changed future start does not detach or alter its visibility',()=>{
    const h=setup({dailyTodo:[template]});const id=h.records()[0].id;
    rescheduleCurrent(h,id,'11:00','13:00');assert.equal(h.records()[0].isScheduleDetached,false);assert.equal(h.visible()[0].id,id);
});
test('current modal crossing auto-completion cannot reschedule a completed Todo',()=>{
    const h=setup({currentTodoList:dataOf([futureRec('elapsed',today,{taskType:'duration',end:'12:01'})])});
    h.advance('2026-12-05T12:01:00+09:00');h.run('App.tick()');assert.equal(h.records()[0].isCompleted,true);
    const before=h.entries.currentTodoList;rescheduleCurrent(h,'elapsed','15:00','16:00');
    assert.equal(h.entries.currentTodoList,before);assert.match(h.get('todo-error-msg').textContent,/現在の未完了Todoではなくなりました/);
});
// 統一された保存ルール：登録元ではなく予定日と開始時刻で表示先を決める。
const saveRoutes=[
    ['current add',null,{todoId:null,isAdhoc:true}],
    ['future add',null,{todoId:null,isAdhoc:true,isFuture:true}],
    ['current edit',futureRec('target',today),{todoId:'target',isCurrentEdit:true}],
    ['future edit',futureRec('target',next),{todoId:'target',isAdhoc:true,isFuture:true}],
    ['revert',futureRec('target',today,{isCompleted:true,endNotified:true,completedTime:'11:00'}),{todoId:'target',isRevert:true}]
];
function unifiedSave(h,context,start,end,type='duration',date=today,hasTime=true){
    h.get('input-future-date').value=date;h.get('input-has-time').value=String(hasTime);
    h.get('input-task-type').value=type;h.get('input-is-carry-over').checked=false;
    h.run('TodoModal.getTime=k=>k==="start"?'+JSON.stringify(start)+':'+JSON.stringify(end)+';App.currentContext='+JSON.stringify(context)+';TaskManager.handleSave()');
}
for(const [label,record,context] of saveRoutes){
    const fixture=()=>setup(record?{currentTodoList:dataOf([record])}:{});
    test(label+': past/equal start saves current, later start saves future',()=>{
        for(const [start,isFuture] of [['11:59',false],['12:00',false],['12:01',true]]){
            const h=fixture();unifiedSave(h,context,start,'14:00');
            const [t]=h.records();assert.equal(t.scheduledDate,today);assert.equal(t.start,start);assert.equal(t.isCompleted,false);
            assert.equal(h.futureVisible().length,isFuture?1:0);assert.equal(h.visible().length,isFuture?0:1);
            if(record)assert.equal(t.id===record.id,!context.isRevert);
            assert.equal(h.get('todo-error-msg').style.display,'none');
            if(isFuture){assert.deepEqual(h.sounds,[]);h.advance('2026-12-05T12:01:00+09:00');h.run('App.tick()');assert.equal(h.visible()[0].id,t.id);}
        }
    });
    test(label+': today duration rejects end <= current minute, overdue check and start-only remain valid',()=>{
        const h=fixture(),before=h.entries.currentTodoList;
        for(const end of ['11:59','12:00']){
            unifiedSave(h,context,'08:00',end);
            assert.equal(h.entries.currentTodoList,before);assert.match(h.get('todo-error-msg').textContent,/自動完了タイプの終了時間は現在時刻より後/);assert.deepEqual(h.sounds,[]);
        }
        unifiedSave(h,context,'08:00','11:59','check');
        assert.equal(h.records()[0].isCompleted,false);assert.equal(h.visible().length,1);assert.equal(h.get('todo-error-msg').style.display,'none');
        const startOnly=fixture();unifiedSave(startOnly,context,'08:00','09:00','check',today,false);
        assert.equal(startOnly.records()[0].hasTime,false);assert.equal(startOnly.records()[0].end,'23:59');assert.equal(startOnly.visible().length,1);
    });
}
test('future add/edit of tomorrow duration allows early end clock value',()=>{
    for(const [label,record,context] of saveRoutes.filter(x=>x[2].isFuture)){
        const h=setup(record?{currentTodoList:dataOf([record])}:{});
        unifiedSave(h,context,'08:00','09:00','duration',next);
        assert.equal(h.records()[0].scheduledDate,next,label);assert.equal(h.futureVisible().length,1);assert.deepEqual(h.sounds,[]);
    }
});
test('future source edits to earlier or equal start return to current, retain date and detachment',()=>{
    for(const key of ['fromDailyId','fromWeeklyId'])for(const start of ['11:00','12:00']){
        const daily=key==='fromDailyId';
        const h=setup({...(daily?{dailyTodo:[template]}:{weeklyTodo:week(6,[template])}),
            currentTodoList:dataOf([rec('target',today,{[key]:'routine',isScheduleDetached:true,start:'15:00',end:'16:00'})])});
        unifiedSave(h,{todoId:'target',isFuture:true},start,'14:00');
        const [t]=h.records();assert.equal(t.id,'target');assert.equal(t[key],'routine');assert.equal(t.isScheduleDetached,true);assert.equal(t.isAdhoc,false);
        assert.equal(t.scheduledDate,today);assert.equal(h.visible()[0].id,t.id);assert.deepEqual(h.futureVisible(),[]);
        h.run('App.updateView()');assert.equal(h.records().length,1);
    }
});
test('source revert into future is detached even when matching active template, retains origin and new ID',()=>{
    for(const daily of [true,false]){
        const key=daily?'fromDailyId':'fromWeeklyId';
        const lateSource={...template,start:'14:00',end:'15:00',taskType:'duration',isCarryOver:false,notifyOverride:'default',name:'edited'};
        const h=setup({...(daily?{dailyTodo:[lateSource]}:{weeklyTodo:week(6,[lateSource])}),
            currentTodoList:dataOf([rec('done',today,{[key]:'routine',isCompleted:true,completedTime:'11:00'})])});
        unifiedSave(h,{todoId:'done',isRevert:true},'14:00','15:00');
        const [t]=h.records();assert.notEqual(t.id,'done');assert.equal(t[key],'routine');assert.equal(t.scheduledDate,today);
        assert.equal(t.isScheduleDetached,true);assert.equal(h.run('TaskSchedule.canReconnect(TodoStore.currentData.todos[0])'),true);
        assert.equal(t.isCompleted,false);assert.equal(t.endNotified,false);assert.equal(t.completedTime,null);assert.equal(h.futureVisible()[0].id,t.id);
        h.advance('2026-12-05T14:00:00+09:00');h.run('App.tick()');assert.equal(h.records().length,1);assert.equal(h.visible()[0].id,t.id);
        assert.equal(h.sounds.at(-1)[2],'start');
    }
});
test('daily and weekly template time settings remain independent of current minute',()=>{
    for(const daily of [true,false]){
        const h=setup();
        unifiedSave(h,{todoId:null,isAdhoc:false,isDaily:daily,dayIdx:6},'08:00','09:00');
        const src=h.run(daily?'TodoStore.dailyData[0]':'TodoStore.data[6][0]');
        assert.equal(src.start,'08:00');assert.equal(src.end,'09:00');assert.equal(h.get('todo-error-msg').style.display,'none');
    }
});
test('duration validation uses actual save time even after modal was opened earlier',()=>{
    const h=setup();h.advance('2026-12-05T13:00:00+09:00');
    unifiedSave(h,{todoId:null,isAdhoc:true},'12:00','13:00');
    assert.equal(h.records().length,0);assert.match(h.get('todo-error-msg').textContent,/終了時間は現在時刻より後/);
});
// 特定日の変更: UIから独立した出自・予定日単位の保存。
const dateOverrideRef = daily => ({sourceKey: daily ? 'fromDailyId' : 'fromWeeklyId',sourceId:'routine',dayIdx:daily?null:6});
const dateOverrideFixture = (daily, extra={}) => setup({...(daily?{dailyTodo:[template]}:{weeklyTodo:week(6,[template])}),...extra});
function saveOverride(h,daily,date,settings={}){
    return JSON.parse(h.run('JSON.stringify(TaskManager.saveDateOverride('+JSON.stringify(dateOverrideRef(daily))+','+JSON.stringify(date)+','+
        JSON.stringify({...template,name:'変更した予定',start:'15:00',end:'16:00',...settings,id:undefined})+'))'));
}
test('nearest applicable date: today, weekly wrap, daily weekdays, empty weekdays, year boundary',()=>{
    const h=setup({dailyTodo:[template],dailyActiveDays:[1,3],weeklyTodo:week(6,[template])});
    assert.equal(h.run('TaskSchedule.getNearestApplicableDate({sourceKey:"fromDailyId",sourceId:"routine"})'),'2026-12-07');
    assert.equal(h.run('TaskSchedule.getNearestApplicableDate({sourceKey:"fromWeeklyId",sourceId:"routine",dayIdx:6})'),today);
    h.advance('2026-12-31T23:59:00+09:00');
    assert.equal(h.run('TaskSchedule.getNearestApplicableDate({sourceKey:"fromWeeklyId",sourceId:"routine",dayIdx:6})'),'2027-01-02');
    h.run('TodoStore.dailyActiveDays=[]');
    assert.equal(h.run('TaskSchedule.getNearestApplicableDate({sourceKey:"fromDailyId",sourceId:"routine"})'),'');
});
test('date override preserves separate source ID, local date, template and non-override records',()=>{
    for(const daily of [true,false]){
        const h=dateOverrideFixture(daily), key=daily?'fromDailyId':'fromWeeklyId', date='2026-12-12';
        const sourceBefore=h.entries[daily?'dailyTodo':'weeklyTodo'];
        const first=saveOverride(h,daily,date).todo;
        assert.equal(first[key],'routine');assert.equal(first.isDateOverride,true);assert.equal(first.isScheduleDetached,true);
        assert.equal(first.isAdhoc,false);assert.equal(first.scheduledDate,date);
        const updated=saveOverride(h,daily,date,{start:'16:00',end:'17:00'}).todo;
        assert.equal(updated.id,first.id);assert.equal(h.records().filter(t=>t.scheduledDate===date).length,1);
        assert.equal(h.entries[daily?'dailyTodo':'weeklyTodo'],sourceBefore);
        assert.equal(h.records().find(t=>t.scheduledDate===today).isDateOverride,false);
    }
});
test('today existing instance is updated; deleted occurrence replaced with fresh ID',()=>{
    for(const daily of [true,false]){
        const h=dateOverrideFixture(daily), old=h.records()[0];
        assert.equal(saveOverride(h,daily,today).todo.id,old.id);
        h.run('TodoStore.currentData.todos[0].isDeleted=true;TodoStore.currentData.todos[0].endNotified=true;TodoStore.saveCurrent(TodoStore.currentData);App.updateView()');
        const restored=saveOverride(h,daily,today).todo;
        assert.notEqual(restored.id,old.id);assert.equal(restored.isDeleted,false);assert.equal(restored.endNotified,false);
        assert.equal(h.records().length,1);
    }
});
test('date override validates source, weekdays, dates, completed/full records, and time without writing',()=>{
    for(const daily of [true,false]){
        for(const flag of ['isCompleted','isFullCompleted']){
            const h=dateOverrideFixture(daily,{currentTodoList:dataOf([rec('done',today,{[daily?'fromDailyId':'fromWeeklyId']:'routine',[flag]:true})])});
            const before=h.entries.currentTodoList;assert.match(saveOverride(h,daily,today).error,/完了済み/);assert.equal(h.entries.currentTodoList,before);
        }
        const h=dateOverrideFixture(daily,{dailyActiveDays:[6]}), before=h.entries.currentTodoList;
        for(const date of ['',past,'2026-02-30',next]){assert.ok(saveOverride(h,daily,date).error);assert.equal(h.entries.currentTodoList,before);}
        assert.match(saveOverride(h,daily,today,{start:'11:00',end:'12:00',taskType:'duration'}).error,/終了時間は現在時刻より後/);
        assert.match(saveOverride(h,daily,today,{start:'14:00',end:'13:00'}).error,/終了時間は開始時間よりも後/);
        assert.equal(h.entries.currentTodoList,before);
        h.run(daily?'TodoStore.dailyData=[]':'TodoStore.data[6]=[]');
        assert.match(saveOverride(h,daily,today).error,/元のスケジュール/);
    }
});
test('ordinary and legacy records are not date overrides; saving and reload preserve override marker',()=>{
    const h=dateOverrideFixture(true);
    assert.equal(h.run('TaskFactory.create().isDateOverride'),false);
    const first=saveOverride(h,true,next).todo;
    const restored=setup(Object.fromEntries(Object.entries(h.entries).map(([k,v])=>[k,JSON.parse(v)])));
    assert.equal(restored.records().find(t=>t.id===first.id).isDateOverride,true);
    assert.equal(restored.futureVisible()[0].id,first.id);
});
test('deleting future date override restores normal expansion; can override again on same date',()=>{
    for(const daily of [true,false]){
        const h=dateOverrideFixture(daily),date='2026-12-12',key=daily?'fromDailyId':'fromWeeklyId';
        const first=saveOverride(h,daily,date).todo;
        h.run('TaskManager.deleteFutureTodo('+JSON.stringify(first.id)+')');
        assert.equal(h.records().filter(t=>t.scheduledDate===date).length,0);
        const second=saveOverride(h,daily,date).todo;assert.notEqual(second.id,first.id);
        h.run('TaskManager.deleteFutureTodo('+JSON.stringify(second.id)+')');
        h.advance(date+'T12:00:00+09:00');h.run('App.tick();App.updateView()');
        const [regular]=h.records().filter(t=>t.scheduledDate===date&&t[key]==='routine');
        assert.equal(regular.start,template.start);assert.equal(regular.isDateOverride,false);assert.equal(regular.isScheduleDetached,false);
        assert.equal(h.records().filter(t=>t.scheduledDate===date).length,1);
    }
});
test('deleting upcoming override today restores eligible normal schedule without duplicate; current deletion stays deleted',()=>{
    for(const daily of [true,false]){
        const h=dateOverrideFixture(daily),t=saveOverride(h,daily,today).todo;
        h.run('TaskManager.deleteFutureTodo('+JSON.stringify(t.id)+');App.updateView()');
        const [regular]=h.records();assert.notEqual(regular.id,t.id);assert.equal(regular.start,template.start);assert.equal(regular.isDateOverride,false);
        const current=saveOverride(h,daily,today,{start:'11:00',end:'14:00'}).todo;
        h.run('TaskManager.deleteCurrentTodo('+JSON.stringify(current.id)+');App.updateView()');
        assert.equal(h.records().length,1);assert.equal(h.records()[0].isDeleted,true);
        const restored=saveOverride(h,daily,today,{start:'15:00',end:'16:00'}).todo;
        assert.notEqual(restored.id,current.id);assert.equal(h.records().length,1);assert.equal(restored.isDeleted,false);
    }
});
test('deleted source or disabled date: override can be removed without modifying template or leaving tombstone',()=>{
    for(const daily of [true,false]){
        const h=dateOverrideFixture(daily),t=saveOverride(h,daily,'2026-12-12').todo;
        h.run(daily?'TodoStore.saveDailyActiveDays([]);App.updateView()':'TaskManager.deleteTodo(6,"routine")');
        assert.ok(h.records().some(t=>t.isDateOverride));assert.equal(h.run('!!TaskSchedule.getOccurrenceSource(TodoStore.currentData.todos.find(t=>t.isDateOverride))'),false);
        h.run('TaskManager.deleteFutureTodo('+JSON.stringify(t.id)+')');
        assert.ok(!h.records().some(record=>record.id===t.id));
    }
});
test('date override future deletion rechecks classification after confirm is opened',()=>{
    const h=dateOverrideFixture(true),t=saveOverride(h,true,today,{start:'12:01',end:'13:00'}).todo;
    h.run('let confirmOverrideDelete;DeleteModal.open=(_,cb)=>confirmOverrideDelete=cb;TaskManager.deleteFutureTodo('+JSON.stringify(t.id)+')');
    h.advance('2026-12-05T12:01:00+09:00');h.run('App.tick();confirmOverrideDelete()');
    assert.equal(h.records()[0].id,t.id);assert.equal(h.records()[0].isDeleted,false);assert.equal(h.visible()[0].id,t.id);
});
test('date override notifies only changed schedule and resumes original next applicable day',()=>{
    for(const daily of [true,false]){
        const source={...template,start:'13:00',end:'14:00',taskType:'duration',isCarryOver:false};
        const h=setup(daily?{dailyTodo:[source]}:{weeklyTodo:week(6,[source])});
        const t=saveOverride(h,daily,today,{start:'15:00',end:'16:00',taskType:'duration',isCarryOver:false,notifyOverride:'all'}).todo;
        h.run('App.updateView()');assert.equal(h.futureVisible()[0].id,t.id);assert.deepEqual(h.sounds,[]);
        h.advance(today+'T13:00:00+09:00');h.run('App.tick();App.updateView()');
        assert.equal(h.records().length,1);assert.deepEqual(h.sounds,[]);assert.deepEqual(h.visible(),[]);
        h.advance(today+'T14:00:00+09:00');h.run('App.tick()');assert.deepEqual(h.sounds,[]);
        h.advance(today+'T15:00:00+09:00');h.run('App.tick();App.tick()');assert.equal(h.visible()[0].id,t.id);
        assert.deepEqual(h.sounds.map(s=>s[2]),['start']);
        h.advance(today+'T16:00:00+09:00');h.run('App.tick();App.tick()');
        assert.deepEqual(h.sounds.map(s=>s[2]),['start','end']);assert.equal(h.records()[0].isCompleted,true);
        const nextDay=daily?next:'2026-12-12';h.advance(nextDay+'T13:00:00+09:00');h.run('App.tick()');
        const [regular]=h.records();assert.equal(regular.start,source.start);assert.equal(regular.isDateOverride,false);
        assert.deepEqual(h.sounds.map(s=>s[2]),['start','end','start']);
    }
});
test('date override replaces only exact source and day, including other same-name/id namespace',()=>{
    const h=setup({dailyTodo:[template],weeklyTodo:week(6,[template])});
    saveOverride(h,true,'2026-12-12',{name:'daily changed'});
    saveOverride(h,false,'2026-12-12',{name:'weekly changed'});
    saveOverride(h,true,'2026-12-13',{name:'next changed'});
    const all=h.records().filter(t=>t.isDateOverride);
    assert.equal(all.length,3);assert.equal(new Set(all.map(t=>t.id)).size,3);
    assert.deepEqual(all.map(t=>[t.name,t.fromDailyId,t.fromWeeklyId,t.scheduledDate]),[
        ['daily changed','routine',null,'2026-12-12'],['weekly changed',null,'routine','2026-12-12'],['next changed','routine',null,'2026-12-13']]);
});
test('date override does not duplicate start notification when changing only name or end time',()=>{
    const h=dateOverrideFixture(true),id=h.records()[0].id;
    h.run('App.tick()');assert.deepEqual(h.sounds.map(s=>s[2]),['start']);
    saveOverride(h,true,today,{start:'08:00',end:'13:00',notifyOverride:'default'});h.run('App.updateView()');
    saveOverride(h,true,today,{start:'08:00',end:'14:00',notifyOverride:'default'});h.run('App.updateView();App.tick()');
    assert.deepEqual(h.sounds.map(s=>s[2]),['start']);assert.equal(h.records()[0].id,id);
    h.advance(today+'T14:00:00+09:00');h.run('App.tick();App.tick()');assert.deepEqual(h.sounds.map(s=>s[2]),['start','end']);
});
test('future override edit and current edit/revert maintain original date, source and marker',()=>{
    for(const daily of [true,false]){
        const h=dateOverrideFixture(daily),id=saveOverride(h,daily,today).todo.id;
        unifiedSave(h,{todoId:id,isFuture:true},'13:00','14:00','check',today);
        assert.equal(h.records()[0].isDateOverride,true);
        h.advance(today+'T13:00:00+09:00');h.run('App.tick()');
        rescheduleCurrent(h,id,'12:00','14:30');assert.equal(h.records()[0].isDateOverride,true);
        h.run('TaskManager.completeTodo('+JSON.stringify(id)+')');
        unifiedSave(h,{todoId:id,isRevert:true},'15:00','16:00','check',today);
        const restored=h.records()[0];assert.notEqual(restored.id,id);assert.equal(restored.isDateOverride,true);
        assert.equal(restored.isScheduleDetached,true);assert.equal(h.futureVisible()[0].id,restored.id);
        h.run('TaskManager.deleteFutureTodo('+JSON.stringify(restored.id)+')');
        assert.equal(h.records().length,1);assert.equal(h.records()[0].isDateOverride,false);
    }
});
test('template editing and deletion or weekday changes preserve date override settings including on due date',()=>{
    for(const daily of [true,false]){
        const h=dateOverrideFixture(daily),date='2026-12-12',t=saveOverride(h,daily,date).todo;
        h.advance(date+'T12:00:00+09:00');h.run('App.tick()');
        h.run('App.currentContext={todoId:"routine",isDaily:'+daily+',dayIdx:6};TaskManager.handleSave()');
        assert.deepEqual(h.records().find(r=>r.id===t.id),t);
        h.run(daily?'TodoStore.saveDailyActiveDays([]);App.updateView()':'TaskManager.deleteTodo(6,"routine")');
        assert.deepEqual(h.records().find(r=>r.id===t.id),t);
        assert.equal(h.futureVisible()[0].id,t.id);
        h.advance(date+'T15:00:00+09:00');h.run('App.tick()');assert.ok(h.visible().some(r=>r.id===t.id));
    }
});
test('missed day: stored override carry setting wins over template, never re-expands original, no historical notification',()=>{
    for(const daily of [true,false])for(const skip of [true,false])for(const carry of [true,false]){
        const source={...template,isCarryOver:!carry};const h=setup(daily?{dailyTodo:[source]}:{weeklyTodo:week(6,[source])});
        const date='2026-12-12';const t=saveOverride(h,daily,date,{isCarryOver:carry}).todo;
        h.run('TodoStore.saveTaskConfig({skipMissedTasks:'+skip+',maxMissedTaskDays:6});App.updateView()');
        const reloaded=setup(Object.fromEntries(Object.entries(h.entries).map(([key,v])=>[key,JSON.parse(v)])), '2026-12-13T07:00:00+09:00');
        const records=reloaded.records().filter(r=>r.scheduledDate===date);
        assert.equal(records.length,carry?1:0);if(carry)assert.equal(records[0].id,t.id);
        assert.deepEqual(reloaded.sounds,[]);
    }
});
test('date override save revalidates the completed state and current time, storage failure leaves old data intact',()=>{
    const h=dateOverrideFixture(true),id=h.records()[0].id;
    h.run('TaskManager.completeTodo('+JSON.stringify(id)+')');
    const before=h.entries.currentTodoList;
    assert.match(saveOverride(h,true,today).error,/完了済み/);assert.equal(h.entries.currentTodoList,before);
    h.failSave(true);assert.throws(()=>saveOverride(h,true,next),/simulated write failure/);
    assert.equal(h.entries.currentTodoList,before);assert.ok(h.records().every(t=>!t.isDateOverride));
});
test('App date override entry uses exact daily or weekly source and rejects missing source',()=>{
    const h=setup({dailyTodo:[template],weeklyTodo:week(6,[template])});
    h.run('let opened=[];TodoModal.open=(...args)=>opened.push(args);App.openDateOverride(null,"routine")');
    assert.deepEqual(JSON.parse(h.run('JSON.stringify(App.currentContext.dateOverride)')),dateOverrideRef(true));
    h.run('App.openDateOverride(6,"routine")');
    assert.deepEqual(JSON.parse(h.run('JSON.stringify(App.currentContext.dateOverride)')),dateOverrideRef(false));
    h.run('App.openDateOverride(5,"routine");App.openDateOverride(null,"missing")');
    assert.deepEqual(JSON.parse(h.run('JSON.stringify(opened)')),[[null],[6]]);
});
console.log('WITH FUTURE REGRESSION TOTAL: '+count);

const reviewFixture=(id,date,props={})=>rec(id,date,{fromDailyId:'routine',isScheduleDetached:true,isDateOverride:true,start:'15:00',end:'16:00',...props});
const reviewToast=h=>h.nodes.find(n=>n.id==='toast-schedule-review');
const reviewIds=h=>JSON.parse(h.run('JSON.stringify([...App.scheduleReviewIds].sort())'));
const reviewButton=h=>reviewToast(h).children[2].children[0];
test('deleting daily template keeps future changes and postponed copies; operation toast independent of notification setting',()=>{
    const fixtures=[reviewFixture('a',next),reviewFixture('b',today,{isDateOverride:false}),reviewFixture('old',past),reviewFixture('already-missing',next,{fromDailyId:'removed'}),rec('adhoc',next,{isAdhoc:true})];
    const h=setup({dailyTodo:[template],currentTodoList:dataOf(fixtures),notifyConfig:{showToast:false,startNotify:false,endNotify:false}});
    const before=h.records();assert.equal(reviewToast(h),undefined);
    h.run('TaskManager.deleteDailyTodo("routine")');
    assert.deepEqual(h.records(),before);assert.deepEqual(reviewIds(h),['a','b']);
    const toast=reviewToast(h);assert.ok(toast.classList.contains('toast-attention'));assert.match(toast.children[1].textContent,/2件/);assert.equal(reviewButton(h).textContent,'確認する');
    assert.deepEqual(h.sounds,[]);assert.equal(h.run('TodoNotifier.blinkInterval'),null);
    h.run('App.updateView()');assert.equal(reviewToast(h),toast);
    toast.onclick();h.run('App.updateView()');assert.deepEqual(reviewIds(h),[]);assert.ok(toast.classList.contains('exit'));assert.equal(reviewToast(h),toast);
    assert.deepEqual(JSON.parse(h.run('JSON.stringify([...TaskSchedule.getMissingFutureIds()].sort())')),['a','already-missing','b']);
});
test('weekly source deletion and weekday removal both preserve reservations and aggregate only newly affected IDs',()=>{
    const weekly=bothWeeks();
    const h=realDayCopy(setup({weeklyTodo:weekly,currentTodoList:dataOf([
        reviewFixture('sat-future','2026-12-12',{fromDailyId:null,fromWeeklyId:'sat'}),
        reviewFixture('fri-future','2026-12-11',{fromDailyId:null,fromWeeklyId:'fri'})
    ]),notifyConfig:{startNotify:false,endNotify:false}}));
    const before=h.records();
    chooseDays(h,6,'sat',[6],false);h.run('DayCopyModal.close()');assert.equal(reviewToast(h),undefined);
    chooseDays(h,6,'sat',[6]);assert.deepEqual(reviewIds(h),['fri-future']);
    h.run('DeleteModal.open=(_,cb)=>cb();TaskManager.deleteTodo(6,"sat")');assert.deepEqual(reviewIds(h),['fri-future','sat-future']);assert.match(reviewToast(h).children[1].textContent,/2件/);
    assert.deepEqual(h.records(),before.filter(todo=>todo.isScheduleDetached));
});
test('daily weekday changes flag only matching dates; restoring weekday prunes pending toast and restores state',()=>{
    const h=setup({dailyTodo:[template],currentTodoList:dataOf([reviewFixture('sun',next),reviewFixture('mon','2026-12-07')]),notifyConfig:{startNotify:false,endNotify:false}});
    h.run('App.toggleDailyActiveDay(0)');assert.deepEqual(reviewIds(h),['sun']);assert.match(reviewToast(h).children[1].textContent,/1件/);
    h.run('App.toggleDailyActiveDay(1)');assert.deepEqual(reviewIds(h),['mon','sun']);assert.match(reviewToast(h).children[1].textContent,/2件/);
    h.run('App.toggleDailyActiveDay(0)');assert.deepEqual(reviewIds(h),['mon']);assert.match(reviewToast(h).children[1].textContent,/1件/);
    h.run('App.toggleDailyActiveDay(1)');assert.deepEqual(reviewIds(h),[]);assert.equal(reviewToast(h),undefined);
    assert.equal(h.run('TaskSchedule.getMissingFutureIds().size'),0);
});
test('confirm highlights all remaining targets, survives render, clears on next deliberate interaction; no stored highlight fields',()=>{
    const h=setup({dailyTodo:[template],currentTodoList:dataOf([reviewFixture('a',next),reviewFixture('b',today)]),notifyConfig:{startNotify:false,endNotify:false}});
    h.run('const ModalManager={whenAllClosed:callback=>callback()};TaskManager.deleteDailyTodo("routine")');
    h.emit('click',{isTrusted:true});reviewButton(h).onclick({stopPropagation(){}});
    assert.deepEqual(h.highlights.at(-1).sort(),['a','b']);assert.equal(h.scrolls.length,1);assert.deepEqual(reviewIds(h),[]);
    h.run('App.updateView()');assert.deepEqual(h.highlights.at(-1).sort(),['a','b']);assert.equal(h.scrolls.length,1);
    h.emit('keydown',{key:'Shift',isTrusted:true});h.emit('click',{isTrusted:false});assert.equal(h.run('App.highlightedFutureIds.size'),2);
    h.emit('click',{isTrusted:true});assert.deepEqual(h.highlights.at(-1),[]);assert.equal(h.run('App.highlightedFutureIds.size'),0);
    assert.ok(h.records().every(todo=>!Object.hasOwn(todo,'todo-highlighted')&&!Object.hasOwn(todo,'source-missing')));
});
test('operation toast targets are revalidated after modal closes; stale targets neither highlight nor scroll',()=>{
    const h=setup({dailyTodo:[template],currentTodoList:dataOf([reviewFixture('a',next)]),notifyConfig:{startNotify:false,endNotify:false}});
    h.run('let afterClose;const ModalManager={whenAllClosed:callback=>afterClose=callback};App.toggleDailyActiveDay(0)');
    reviewButton(h).onclick({stopPropagation(){}});assert.equal(h.scrolls.length,0);
    h.run('App.toggleDailyActiveDay(0);afterClose()');assert.equal(h.scrolls.length,0);assert.equal(h.run('App.highlightedFutureIds.size'),0);
});
test('starting or deleting affected reservation removes it from the pending review; highlight pruned on start',()=>{
    const h=setup({dailyTodo:[template],currentTodoList:dataOf([reviewFixture('a',today),reviewFixture('b',next)]),notifyConfig:{startNotify:false,endNotify:false}});
    h.run('TaskManager.deleteDailyTodo("routine");TaskManager.deleteFutureTodo("b")');
    assert.deepEqual(reviewIds(h),['a']);h.advance('2026-12-05T15:00:00+09:00');h.run('App.updateView()');assert.deepEqual(reviewIds(h),[]);assert.equal(reviewToast(h),undefined);
    const h2=setup({dailyTodo:[template],currentTodoList:dataOf([reviewFixture('a',today)]),notifyConfig:{startNotify:false,endNotify:false}});
    h2.run('const ModalManager={whenAllClosed:cb=>cb()};TaskManager.deleteDailyTodo("routine")');reviewButton(h2).onclick({stopPropagation(){}});assert.equal(h2.run('App.highlightedFutureIds.size'),1);
    h2.advance('2026-12-05T15:00:00+09:00');h2.run('App.updateView()');assert.equal(h2.run('App.highlightedFutureIds.size'),0);
});

const skipRef={sourceKey:'fromDailyId',sourceId:'routine',dayIdx:null};
const skipTemplate=(startDate,endDate,props={})=>({...template,...props,skipPeriod:{startDate,endDate}});
const setSkip=(h,start,end,ref=skipRef)=>JSON.parse(h.run('JSON.stringify(TaskManager.saveSkipPeriod('+JSON.stringify(ref)+','+JSON.stringify(start)+','+JSON.stringify(end)+'))'));
test('skip period inclusive local date, single day, invalid legacy and leap year',()=>{
    const h=setup();
    for(const [s,e,d,expected] of [[today,next,today,true],[today,next,next,true],[today,next,past,false],[today,today,today,true],[today,today,next,false],['2028-02-29','2028-02-29','2028-02-29',true],['2026-02-29',next,today,false],[next,today,today,false],[today,next,'invalid',false]]){
        assert.equal(h.run('TaskSchedule.isSkippedOnDate({skipPeriod:'+JSON.stringify({startDate:s,endDate:e})+'},'+JSON.stringify(d)+')'),expected);
    }
    assert.equal(h.run('TaskSchedule.isSkippedOnDate({},TaskDate.toKey())'),false);
});
test('skip save validates pair, order, past and missing source; reset and persistence by exact ID',()=>{
    const h=setup({dailyTodo:[template,{...template,id:'other'}]});
    const original=h.entries.dailyTodo;
    for(const [s,e,ref] of [[today,'',skipRef],['',next,skipRef],[next,today,skipRef],[past,next,skipRef],[today,'bad',skipRef],[today,next,{...skipRef,sourceId:'missing'}]]){
        assert.ok(setSkip(h,s,e,ref).error);assert.equal(h.entries.dailyTodo,original);
    }
    assert.equal(setSkip(h,today,today).changed,true);
    assert.equal(setSkip(h,today,today).changed,false);
    assert.deepEqual(JSON.parse(h.entries.dailyTodo)[0].skipPeriod,{startDate:today,endDate:today});
    assert.equal(JSON.parse(h.entries.dailyTodo)[1].skipPeriod,undefined);
    assert.equal(setSkip(h,'','').changed,true);
    assert.equal(JSON.parse(h.entries.dailyTodo)[0].skipPeriod,undefined);
});
test('ongoing skip can keep past start, extend its end or reset, but cannot invent past dates',()=>{
    const h=setup({dailyTodo:[skipTemplate(past,next)]});
    assert.equal(setSkip(h,past,'2026-12-07').changed,true);
    assert.ok(setSkip(h,'2026-12-03',next).error);
    assert.ok(setSkip(h,past,past).error);
    assert.equal(setSkip(h,'','').changed,true);
});
test('template editing keeps skip period; real Todo and other weekday copies do not inherit it',()=>{
    const h=realDayCopy(setup({dailyTodo:[skipTemplate(next,'2026-12-09')],weeklyTodo:week(6,[skipTemplate(next,'2026-12-09',{id:'weekly'})])}));
    assert.ok(h.records().every(t=>t.skipPeriod===undefined));
    h.run('App.currentContext={todoId:"routine",isDaily:true};TaskManager.handleSave()');
    assert.equal(h.run('TodoStore.dailyData[0].skipPeriod.startDate'),next);
    chooseDays(h,6,'weekly',[6,4]);
    assert.equal(h.run('TodoStore.data[6][0].skipPeriod.startDate'),next);
    assert.equal(h.run('TodoStore.data[4][0].skipPeriod'),undefined);
});

test('skip current daily and weekly removes only synced instances, preserves completion, older carry and other IDs',()=>{
    for(const daily of [true,false]){
        const key=daily?'fromDailyId':'fromWeeklyId';const ref=daily?skipRef:{sourceKey:key,sourceId:'routine',dayIdx:6};
        const h=setup({[daily?'dailyTodo':'weeklyTodo']:daily?[template]:week(6,[template]),currentTodoList:dataOf([
            rec('synced',today,{[key]:'routine'}),
            rec('older',past,{[key]:'routine'}),
            rec('completed',today,{[key]:'routine',isCompleted:true}),
            rec('standalone',today,{isAdhoc:true})
        ]),notifyConfig:{startNotify:true,endNotify:true}});
        h.run('App.tick()');assert.ok(h.nodes.some(n=>n.id==='toast-synced'));
        assert.equal(setSkip(h,today,today,ref).changed,true);h.run('App.updateView()');
        assert.deepEqual(h.records().map(t=>t.id),['older','completed','standalone']);
        assert.ok(!h.nodes.some(n=>n.id==='toast-synced'));
        assert.equal(h.run('TodoNotifier.notifiedStartIds.has("synced")'),false);
        h.run('App.updateView();App.tick()');assert.ok(!h.records().some(t=>t.id==='synced'));
        setSkip(h,'','',ref);h.run('App.updateView()');
        assert.deepEqual(h.records().map(t=>t.id),['older','completed','standalone']);
    }
});
test('single-day skip is reversible before and during normal start; unskip regenerates once and does not reissue on tick',()=>{
    const h=setup({dailyTodo:[skipTemplate(today,today)]});
    assert.equal(h.records().length,0);
    setSkip(h,'','');h.run('App.updateView();App.tick();App.updateView()');
    assert.equal(h.records().length,1);assert.equal(h.records()[0].scheduledDate,today);
    assert.equal(h.sounds.filter(x=>x[0]==='notify').length,1);
    setSkip(h,today,today);h.run('App.updateView();App.tick()');assert.equal(h.records().length,0);
    assert.equal(h.nodes.length,0);
});
test('daily and weekly periods resume at next eligible day; independent exact weekly IDs',()=>{
    const w=week(6,[skipTemplate(today,'2026-12-12',{id:'w'})]);w[0]=[{...template,id:'sun'}];
    const h=setup({dailyTodo:[skipTemplate(today,next)],weeklyTodo:w,notifyConfig:{startNotify:false,endNotify:false}});
    assert.equal(h.records().length,0);
    h.advance('2026-12-06T12:00:00+09:00');h.run('App.updateView()');assert.deepEqual(h.records().map(t=>t.fromWeeklyId),['sun']);
    h.advance('2026-12-07T12:00:00+09:00');h.run('App.updateView()');assert.equal(h.records().filter(t=>t.fromDailyId).length,1);assert.equal(h.run('TodoStore.dailyData[0].skipPeriod'),undefined);
    h.advance('2026-12-12T12:00:00+09:00');h.run('App.updateView()');assert.ok(!h.records().some(t=>t.fromWeeklyId==='w'));
    h.advance('2026-12-19T12:00:00+09:00');h.run('App.updateView();App.updateView()');assert.equal(h.records().filter(t=>t.fromWeeklyId==='w').length,1);assert.equal(h.run('TodoStore.data[6][0].skipPeriod'),undefined);
});
test('missed day expansion sees expired skip interval before cleanup, across reload and both task config modes',()=>{
    for(const skipMissed of [false,true]){
        const w=week(4,[skipTemplate('2026-12-02','2026-12-03',{id:'w'})]);w[5]=[{...template,id:'fri'}];
        const saved={dailyTodo:[skipTemplate('2026-12-02','2026-12-03')],weeklyTodo:w,taskConfig:config(6,skipMissed),currentTodoList:{date:'Tue Dec 01 2026',todos:[],lastTaskExpansionAt:new Date('2026-12-01T07:00:00+09:00').getTime()}};
        const h=setup(saved);const dates=h.records().filter(t=>t.fromDailyId).map(t=>t.scheduledDate);
        assert.deepEqual(dates,skipMissed?[today]:['2026-12-01','2026-12-04',today]);
        assert.ok(!h.records().some(t=>t.fromWeeklyId==='w'));
        assert.equal(h.run('TodoStore.dailyData[0].skipPeriod'),undefined);assert.equal(h.run('TodoStore.data[4][0].skipPeriod'),undefined);
        assert.deepEqual(setup(snapshot(h)).records(),h.records());
        assert.ok(!h.sounds.length);
    }
});
test('checkpoint write failure does not remove expired period or resurrect dates when retry succeeds',()=>{
    const h=setup({dailyTodo:[skipTemplate(today,next)],taskConfig:config(6,false)});
    h.advance('2026-12-07T12:00:00+09:00');h.failSave(true);
    assert.throws(()=>h.run('App.updateView()'),/simulated write failure/);
    assert.ok(h.run('TodoStore.dailyData[0].skipPeriod'));assert.ok(JSON.parse(h.entries.dailyTodo)[0].skipPeriod);
    h.failSave(false);h.run('App.updateView()');
    assert.deepEqual(h.records().map(t=>t.scheduledDate),['2026-12-07']);assert.equal(h.run('TodoStore.dailyData[0].skipPeriod'),undefined);
});
test('skip reservations stay visible for review on due day after start, no notifications or auto-completion; expire without carry',()=>{
    const reservations=[
        reviewFixture('override',today,{start:'09:00',end:'10:00',taskType:'duration',isCarryOver:false}),
        reviewFixture('postponed',today,{start:'08:00',end:'13:00',isDateOverride:false,isCarryOver:true}),
        reviewFixture('tomorrow',next,{start:'08:00',end:'13:00',isCarryOver:true}),
        rec('old',past,{fromDailyId:'routine',isCarryOver:true}),
        rec('done',today,{fromDailyId:'routine',isCompleted:true}),
        rec('single',today,{isAdhoc:true})
    ];
    const h=setup({dailyTodo:[skipTemplate(today,next)],currentTodoList:dataOf(reservations),notifyConfig:{startNotify:true,endNotify:true}});
    assert.deepEqual(h.futureVisible().map(t=>t.id),['override','postponed','tomorrow']);
    assert.deepEqual(h.visible().map(t=>t.id),['old','single']);
    h.run('App.tick()');assert.ok(!h.records().find(t=>t.id==='override').isCompleted);
    assert.ok(!h.nodes.some(n=>n.id.includes('override')||n.id.includes('postponed')));
    h.run('TaskManager.completeTodo("override")');assert.ok(!h.records().find(t=>t.id==='override').isCompleted);
    h.advance('2026-12-06T12:00:00+09:00');h.run('App.updateView()');
    assert.ok(!h.records().some(t=>['override','postponed'].includes(t.id)));
    assert.deepEqual(h.futureVisible().map(t=>t.id),['tomorrow']);
    h.advance('2026-12-07T12:00:00+09:00');h.run('App.updateView()');
    assert.ok(!h.records().some(t=>t.id==='tomorrow'));
    assert.ok(h.records().some(t=>t.id==='old'));assert.ok(h.records().some(t=>t.scheduledDate==='2026-12-07'&&t.fromDailyId==='routine'));
});
test('skip override with carry after missed day is consumed; other carry remains; no retroactive notifications',()=>{
    const h=setup({dailyTodo:[skipTemplate('2026-12-02','2026-12-03')],taskConfig:config(6,false),currentTodoList:{date:'Tue Dec 01 2026',lastTaskExpansionAt:new Date('2026-12-01T12:00:00+09:00').getTime(),todos:[
        reviewFixture('skipped-override','2026-12-02',{isCarryOver:true}),
        reviewFixture('kept-override','2026-12-04',{isCarryOver:true}),
        rec('preexisting','2026-11-30',{fromDailyId:'routine',isCarryOver:true})
    ]}});
    assert.ok(!h.records().some(t=>t.id==='skipped-override'||t.scheduledDate==='2026-12-03'));
    assert.ok(h.records().some(t=>t.id==='kept-override'));assert.ok(h.records().some(t=>t.id==='preexisting'));assert.equal(h.sounds.length,0);
});
test('unskip restores same modified ID and time before start or during run; no ordinary duplicate',()=>{
    for(const start of ['11:00','15:00']){
        const h=setup({dailyTodo:[skipTemplate(today,today)],currentTodoList:dataOf([reviewFixture('override',today,{start,end:'16:00'})])});
        assert.equal(h.futureVisible()[0].id,'override');setSkip(h,'','');h.run('App.updateView()');
        assert.deepEqual(h.records().map(t=>t.id),['override']);assert.equal(h.records()[0].start,start);
        if(start==='11:00'){assert.equal(h.visible()[0].id,'override');assert.ok(h.nodes.some(n=>n.id==='toast-override'));}
        else assert.equal(h.futureVisible()[0].id,'override');
    }
});
test('skip setting on completed source prevents destructive revert during skip and preserves completed record',()=>{
    const h=setup({dailyTodo:[skipTemplate(today,today)],currentTodoList:dataOf([rec('done',today,{fromDailyId:'routine',isCompleted:true})])});
    const before=h.records();h.run('App.currentContext={todoId:"done",isRevert:true};TaskManager.handleSave()');
    assert.deepEqual(h.records(),before);assert.match(h.get('todo-error-msg').textContent,/スキップ中/);
});

const conflictToast=h=>h.nodes.find(n=>n.id.startsWith('toast-skip-conflict-'));
function notifyConflict(h,start,end,ref=skipRef){
    const result=setSkip(h,start,end,ref);
    h.run('App.updateView()');
    if(result.changed)h.run('App.showSkipConflict('+JSON.stringify(ref)+',TaskSchedule.getSkipConflictIds('+JSON.stringify(ref)+'))');
    return result;
}
test('new skip covering changed dates aggregates only exact source and date; both navigation choices available without notifications',()=>{
    const h=setup({dailyTodo:[{...template,start:'15:00'}, {...template,id:'other',start:'15:00'}],currentTodoList:dataOf([
        reviewFixture('a',today),reviewFixture('b',next),reviewFixture('outside','2026-12-07'),
        reviewFixture('unrelated',next,{fromDailyId:'other'}),rec('single',next,{isAdhoc:true})
    ]),notifyConfig:{showToast:false,startNotify:false,endNotify:false}});
    notifyConflict(h,today,next);const toast=conflictToast(h);assert.ok(toast);assert.match(toast.children[1].textContent,/2件/);
    assert.deepEqual(toast.children[2].children.map(b=>b.textContent),['スキップ設定へ','変更した日程へ']);
    assert.equal(h.sounds.length,0);assert.equal(h.run('TodoNotifier.blinkInterval'),null);
    h.run('const ModalManager={whenAllClosed:cb=>cb()};App.updateView()');assert.equal(conflictToast(h),toast);
    toast.children[2].children[1].onclick({stopPropagation(){}});assert.deepEqual(h.highlights.at(-1).sort(),['a','b']);assert.equal(h.scrolls.length,1);
    h.run('App.updateView()');assert.deepEqual(h.highlights.at(-1).sort(),['a','b']);assert.equal(h.run('App.skipConflictNotices.size'),0);
    h.emit('click',{isTrusted:true});assert.equal(h.run('App.highlightedFutureIds.size'),0);
});
test('direct date override save under skip emits conflict with saved reservation, settings action opens exact ref',()=>{
    const h=setup({dailyTodo:[skipTemplate(today,next)],notifyConfig:{showToast:false,startNotify:false,endNotify:false}});
    h.get('input-future-date').value=next;
    h.run('let opened;const ModalManager={whenAllClosed:cb=>cb()};App.openScheduleSkip=(day,id)=>opened=[day,id];App.currentContext={dateOverride:'+JSON.stringify(skipRef)+'};TaskManager.handleSave()');
    assert.equal(h.records().length,1);assert.equal(h.records()[0].isDateOverride,true);assert.equal(h.records()[0].scheduledDate,next);assert.match(conflictToast(h).children[1].textContent,/1件/);
    conflictToast(h).children[2].children[0].onclick({stopPropagation(){}});
    assert.deepEqual(JSON.parse(h.run('JSON.stringify(opened)')),[null,'routine']);assert.equal(h.scrolls.length,0);
});
test('skip conflict revalidates after restoring settings or deleting changed dates; no stale navigation',()=>{
    const h=setup({dailyTodo:[template],currentTodoList:dataOf([reviewFixture('a',today),reviewFixture('b',next)]),notifyConfig:{startNotify:false,endNotify:false}});
    notifyConflict(h,today,next);h.run('TaskManager.deleteFutureTodo("a")');assert.match(conflictToast(h).children[1].textContent,/1件/);
    h.run('let afterClose;const ModalManager={whenAllClosed:cb=>afterClose=cb};App.openScheduleSkip=()=>{throw Error("stale settings navigation")}');
    conflictToast(h).children[2].children[0].onclick({stopPropagation(){}});
    setSkip(h,'','');h.run('App.updateView();afterClose()');assert.equal(h.scrolls.length,0);assert.equal(h.run('App.skipConflictNotices.size'),0);
});
test('dismissing or reloading conflict does not re-notify; deleting the source removes skip status while preserving reservation',()=>{
    const h=setup({dailyTodo:[template],currentTodoList:dataOf([reviewFixture('a',next)]),notifyConfig:{startNotify:false,endNotify:false}});
    notifyConflict(h,next,next);const t=conflictToast(h);t.onclick();h.run('App.updateView()');assert.equal(h.run('App.skipConflictNotices.size'),0);assert.equal(conflictToast(h),t);
    const r=setup(snapshot(h));assert.equal(conflictToast(r),undefined);assert.equal(r.run('TaskSchedule.isSkipSuppressed(TodoStore.currentData.todos.find(t=>t.id==="a"))'),true);
    r.run('TaskManager.deleteDailyTodo("routine")');assert.ok(r.records().some(t=>t.id==='a'));assert.equal(r.run('TaskSchedule.isSkipSuppressed(TodoStore.currentData.todos.find(t=>t.id==="a"))'),false);assert.ok(reviewToast(r));
});
test('canceling a skipped date override while still in period cannot generate original until unskip',()=>{
    const h=setup({dailyTodo:[skipTemplate(today,today)],currentTodoList:dataOf([reviewFixture('a',today,{start:'08:00',end:'13:00'})]),notifyConfig:{startNotify:false,endNotify:false}});
    h.run('TaskManager.deleteFutureTodo("a");App.updateView()');assert.equal(h.records().length,0);
    setSkip(h,'','');h.run('App.updateView()');assert.equal(h.records().length,1);assert.equal(h.records()[0].isDateOverride,false);
});
test('restoring the exact same-day weekly ID preserves that weekday own skip period, not the copy source period',()=>{
    const w=bothWeeks();w[6][0].skipPeriod={startDate:today,endDate:'2026-12-12'};
    w[5][0].skipPeriod={startDate:next,endDate:'2026-12-15'};
    const h=realDayCopy(setup({weeklyTodo:w,currentTodoList:dataOf([rec('done',today,{fromWeeklyId:'sat',isCompleted:true})]),notifyConfig:{startNotify:false,endNotify:false}}));
    chooseDays(h,5,'fri',[5]);assert.deepEqual(weeklyIds(h,6),[]);
    chooseDays(h,5,'fri',[5,6]);assert.deepEqual(weeklyIds(h,6),['sat']);
    assert.deepEqual(JSON.parse(h.run('JSON.stringify(TodoStore.data[6][0].skipPeriod)')),{startDate:today,endDate:'2026-12-12'});
    assert.deepEqual(h.records().map(t=>t.id),['done']);
});
test('actual skip modal save connects to update and conflict toast, reset restores the same reservation',()=>{
    const h=realDayCopy(setup({dailyTodo:[template],currentTodoList:dataOf([reviewFixture('a',next)]),notifyConfig:{startNotify:false,endNotify:false}}));
    h.run('ModalManager.isOpen=()=>false;ModalManager.open=()=>true;ScheduleSkipModal.open('+JSON.stringify(skipRef)+')');
    h.get('skip-start-date').value=next;h.get('skip-end-date').value=next;h.get('skip-save').onclick();
    assert.ok(conflictToast(h));assert.equal(h.run('TaskSchedule.isSkipSuppressed(TodoStore.currentData.todos.find(t=>t.id==="a"))'),true);
    h.run('ScheduleSkipModal.open('+JSON.stringify(skipRef)+')');h.get('skip-reset').onclick();h.get('skip-save').onclick();
    assert.equal(conflictToast(h),undefined);assert.ok(h.records().some(t=>t.id==='a'));assert.equal(h.run('TaskSchedule.isSkipSuppressed(TodoStore.currentData.todos.find(t=>t.id==="a"))'),false);
});
test('skip while active keeps completed and deleted records; a newly saved duration reservation is only auto-completed after unskip under existing rules',()=>{
    const h=setup({dailyTodo:[skipTemplate(today,today)],currentTodoList:dataOf([
        reviewFixture('duration',today,{start:'09:00',end:'10:00',taskType:'duration',isCarryOver:false}),
        rec('done',today,{fromDailyId:'routine',isCompleted:true}),
        rec('deleted',today,{fromDailyId:'routine',isDeleted:true})
    ]),notifyConfig:{startNotify:true,endNotify:true}});
    h.run('App.updateView()');assert.equal(h.records()[0].isCompleted,undefined);assert.equal(h.sounds.length,0);
    setSkip(h,'','');h.run('App.updateView()');
    assert.equal(h.records()[0].isCompleted,true);
    assert.equal(h.records().find(t=>t.id==='done').isCompleted,true);
    assert.equal(h.records().find(t=>t.id==='deleted').isDeleted,true);
    assert.ok(h.nodes.some(n=>n.id==='toast-end-duration'));
});

test('notification migration preserves every legacy mode, master toggle and no-sound combination',()=>{
    for(const startNotify of [false,true]) for(const endNotify of [false,true])
    for(const startSound of ['none','piano2']) for(const endSound of ['none','game4']) {
        const modes=['default','all','start','end','none'];
        const tasks=modes.map(mode=>rec(mode,today,{notifyOverride:mode}));
        const h=setup({notifyConfig:{startNotify,endNotify,startSound,endSound},currentTodoList:dataOf(tasks)});
        for(const task of h.records()) for(const event of ['start','end']){
            const mode=task.id, globalEnabled=event==='start'?startNotify:endNotify;
            const oldSound=event==='start'?startSound:endSound;
            const enabled=mode==='all'||mode===event||(mode==='default'&&globalEnabled);
            const actual=JSON.parse(h.run('JSON.stringify(NotificationSettings.resolve('+JSON.stringify(task.notifyOverride)+',TodoStore.notifyConfig,"'+event+'"))'));
            assert.equal(actual.inApp,enabled);assert.equal(actual.sound,enabled&&oldSound!=='none');
            if(actual.sound)assert.equal(actual.soundId,oldSound);
        }
        const before=h.writes.length;
        h.run('TodoStore.migrateNotificationSettings()');
        assert.equal(h.writes.length,before);
        assert.deepEqual(setup(snapshot(h)).records(),h.records());
    }
});
test('migration covers daily, weekly, past/future and removed weekday history without changing identity',()=>{
    const old=rec('past-notify',past,{notifyOverride:'end',isCompleted:true,endNotified:true});
    const future=rec('future-notify',next,{notifyOverride:'start',isDateOverride:true,fromDailyId:'routine'});
    const h=setup({dailyTodo:[{...template,notifyOverride:'all'}],weeklyTodo:week(5,[{...template,id:'w',notifyOverride:'none'}]),
        currentTodoList:{...dataOf([old,future]),weeklyDayCopyHistory:[{scheduledDate:today,source:{...template,id:'historical',notifyOverride:'end'}}]}});
    const data=JSON.parse(h.run('JSON.stringify(TodoStore.currentData)'));
    assert.deepEqual(data.todos.find(t=>t.id===old.id),{...old,notifyOverride:legacyNotification('end')});
    assert.deepEqual(data.todos.find(t=>t.id===future.id),{...future,notifyOverride:legacyNotification('start')});
    assert.deepEqual(data.weeklyDayCopyHistory[0].source.notifyOverride,legacyNotification('end'));
    assert.deepEqual(JSON.parse(h.entries.dailyTodo)[0].notifyOverride,legacyNotification('all'));
    assert.deepEqual(JSON.parse(h.entries.weeklyTodo)[5][0].notifyOverride,legacyNotification('none'));
});
test('sound-only start and end are recorded once without toast, unread or blinking',()=>{
    const h=setup({notifyConfig:{startInApp:false,endInApp:false,startSound:'piano2',endSound:'game4'},
        currentTodoList:dataOf([rec('start'),rec('end',today,{end:'11:00'})])});
    h.run('App.tick();App.tick()');
    assert.deepEqual(h.sounds,[['notify','game4','end'],['notify','piano2','start']]);
    assert.equal(h.nodes.length,0);assert.equal(h.run('TodoNotifier.unreadNotificationIds.size'),0);
    assert.equal(h.run('TodoNotifier.blinkInterval'),null);assert.equal(h.records().find(t=>t.id==='end').endNotified,true);
    assert.equal(h.run('TodoNotifier.notifiedStartIds.has("start")'),true);
});
test('app-only and no-method notifications preserve correct history without sound',()=>{
    const h=setup({notifyConfig:{startSoundEnabled:false,endSoundEnabled:false,showToast:false},
        currentTodoList:dataOf([rec('start'),rec('end',today,{end:'11:00'}),rec('silent',today,{notifyOverride:'none'})])});
    h.run('App.tick();App.tick()');assert.equal(h.sounds.length,0);assert.equal(h.nodes.length,0);
    assert.deepEqual(JSON.parse(h.run('JSON.stringify([...TodoNotifier.unreadNotificationIds])')),['end-end','start']);
    assert.equal(h.records().find(t=>t.id==='end').endNotified,true);
    assert.equal(h.run('TodoNotifier.notifiedStartIds.has("silent")'),false);
    h.run('TodoStore.notifyConfig.startInApp=false;TodoStore.notifyConfig.endInApp=false;TodoNotifier.clearUnreadNotifications();App.tick()');
    assert.equal(h.run('TodoNotifier.unreadNotificationIds.size'),0);
});
test('independent method and sound inheritance, override global OFF, and update default dynamically',()=>{
    const custom={useDefault:false,start:{inheritMethods:true,methods:null,sound:'piano3'},
        end:{inheritMethods:false,methods:{inApp:false,sound:true},sound:'default'}};
    const h=setup({notifyConfig:{startNotify:true,endNotify:false,startSound:'game1',endSound:'game2'},
        currentTodoList:dataOf([rec('custom-start',today,{notifyOverride:custom}),rec('custom-end',today,{end:'11:00',notifyOverride:custom})])});
    h.run('TodoStore.notifyConfig.endSound="piano4"; App.tick();App.tick()');
    assert.deepEqual(h.sounds,[['notify','piano4','end'],['notify','piano3','start']]);
    assert.deepEqual(h.nodes.map(n=>n.id),['toast-custom-start']);
    h.run('TodoStore.notifyConfig.startNotify=false');
    assert.equal(h.run('NotificationSettings.resolve(TodoStore.currentData.todos[0].notifyOverride,TodoStore.notifyConfig,"start").sound'),false);
});
test('custom settings copy independently to daily, weekly, future override and restored records',()=>{
    const custom={useDefault:false,start:{inheritMethods:false,methods:{inApp:false,sound:true},sound:'piano4'},
        end:{inheritMethods:true,methods:null,sound:'game3'}};
    const h=setup({dailyTodo:[{...template,notifyOverride:custom}],weeklyTodo:week(6,[{...template,id:'w',notifyOverride:custom}]),notifyConfig:notifyOff});
    assert.ok(h.records().every(t=>JSON.stringify(t.notifyOverride)===JSON.stringify(custom)));
    const override=h.run('TaskManager.saveDateOverride({sourceKey:"fromDailyId",sourceId:"routine"},'+JSON.stringify(next)+','+JSON.stringify({...template,notifyOverride:custom})+')');
    assert.equal(override.error,undefined);
    assert.deepEqual(h.records().find(t=>t.isDateOverride).notifyOverride,custom);
    h.run('TodoStore.dailyData[0].notifyOverride.start.methods.sound=false');
    assert.equal(h.records().find(t=>t.scheduledDate===today&&t.fromDailyId==='routine').notifyOverride.start.methods.sound,true);
    assert.equal(h.records().find(t=>t.isDateOverride).notifyOverride.start.methods.sound,true);
    assert.deepEqual(setup(snapshot(h)).records(),h.records());
});

// データ管理：本体と同じ展開・日替わり処理を通して検証する。
const allData = 'Object.keys(DataManagement.labels)';
const managedState = h => JSON.parse(h.run('JSON.stringify(DataManagement.capture())'));
const exportData = (h, keys) => JSON.parse(h.run('JSON.stringify(DataManagement.export('+JSON.stringify(keys)+'))'));
const loadBackup = (h, backup, keys) => h.run('DataManagement.apply("import",'+JSON.stringify(keys)+','+JSON.stringify(backup)+',new Date(),()=>App.updateView(new Date(),{checkNotifications:false}))');
const deleteData = (h, keys) => h.run('DataManagement.apply("delete",'+JSON.stringify(keys)+',null,new Date(),()=>App.updateView(new Date(),{checkNotifications:false}))');
const dataSeed = () => ({
    dailyTodo:[task('routine','08:00',{skipPeriod:{startDate:next,endDate:'2026-12-07'}}), task('done-source'), task('hidden-source')],
    dailyActiveDays:[0,6],
    weeklyTodo:week(6,[task('weekly','08:00')]),
    currentTodoList:dataOf([
        rec('active',today,{isAdhoc:true}), rec('future',next,{isAdhoc:true}),
        rec('done',today,{fromDailyId:'done-source',isCompleted:true,completedTime:'10:00'}),
        rec('hidden',today,{fromDailyId:'hidden-source',isCompleted:true,isFullCompleted:true,completedTime:'10:00'}),
        rec('override',next,{fromDailyId:'routine',isScheduleDetached:true,isDateOverride:true})
    ]),
    taskConfig:config(3,false),notifyConfig:{...notifyOff,volume:.27},
    settingsSectionStates:{taskCompletion:true}
});
test('sound catalog: twenty named IDs and matching categories, previous IDs and defaults unchanged',()=>{
 const h=setup();
 const groups=JSON.parse(h.run('JSON.stringify(SoundCategories)'));
 assert.deepEqual(groups.map(g=>[g.id,g.name]),[['piano','オリジナル・ピアノ'],['game','オリジナル・ゲーム風'],['everyday','暮らしのメロディ'],['classic','クラシック'],['japan','和の名曲']]);
 assert.deepEqual(groups.flatMap(g=>g.tracks.map(t=>t.name)),['朝のはじまり','ひとときの休息','実りのよろこび','勇気の行進','お知らせ','発見','クリア','ファンファーレ','ウェストミンスターの鐘','蛍の光','アマリリス','人形の夢と目覚め','メヌエットト長調','主よ人の望みの喜びよ','ピアノソナタ K.545 第1楽章','楽しき農夫','春の海','さくらさくら','お江戸日本橋','金毘羅船々']);
 const defs=JSON.parse(h.run('JSON.stringify(SoundDefinitions)'));
 assert.equal(Object.keys(defs).length,20);
 for(const group of groups)for(const track of group.tracks){
  assert.deepEqual(defs[track.id],{name:track.name,category:group.id,path:'./sounds/'+track.id+'.wav'});
  assert.equal(h.run('SoundSettings.resolveId('+JSON.stringify(track.id)+',"game1")'),track.id);
 }
 assert.deepEqual(JSON.parse(h.run('JSON.stringify([SoundSettings.defaults.startSound,SoundSettings.defaults.endSound,SoundSettings.defaults.completeSoundType,SoundSettings.defaults.fullCompleteSoundType])')),['game1','game2','game3','game4']);
 assert.equal(h.run('SoundSettings.resolveId("fanfare","piano1")'),'game4');
 assert.match(h.run('SoundCatalog.optionsHtml(true)'),/^<option value="default">デフォルト<\/option><optgroup/);
});
test('new sound IDs round-trip through settings and individual task backups and actual notification resolution',()=>{
 const config={startSound:'everyday1',endSound:'classic2',completeSoundType:'japan3',fullCompleteSoundType:'everyday4'};
 const override={useDefault:false,start:{inheritMethods:false,methods:{inApp:false,sound:true},sound:'japan1'},end:{inheritMethods:false,methods:{inApp:false,sound:true},sound:'default'}};
 const source=setup({notifyConfig:config,currentTodoList:dataOf([rec('new-sounds',today,{notifyOverride:override,isAdhoc:true})])});
 const backup=exportData(source,['settings','current']);
 const target=setup();loadBackup(target,backup,['settings','current']);
 assert.deepEqual(exportData(target,['settings','current']).data,backup.data);
 const reloaded=setup(snapshot(target));
 for(const [k,v] of Object.entries(config))assert.equal(reloaded.run('TodoStore.notifyConfig.'+k),v);
 assert.deepEqual(reloaded.records().find(t=>t.id==='new-sounds').notifyOverride,override);
 assert.equal(reloaded.run('NotificationSettings.resolve(TodoStore.currentData.todos.find(t=>t.id==="new-sounds").notifyOverride,TodoStore.notifyConfig,"start").soundId'),'japan1');
 assert.equal(reloaded.run('NotificationSettings.resolve(TodoStore.currentData.todos.find(t=>t.id==="new-sounds").notifyOverride,TodoStore.notifyConfig,"end").soundId'),'classic2');
});
test('data export: all six categories, skipped override, hidden history, settings and checkpoint',()=>{
    const h=setup(dataSeed());const before={...h.entries};const backup=JSON.parse(h.run('JSON.stringify(DataManagement.export('+allData+'))'));
    assert.deepEqual(Object.keys(backup.data),['current','completed','future','daily','weekly','settings']);
    assert.ok(backup.data.current.some(t=>t.id==='active'));
    assert.deepEqual(backup.data.completed.map(t=>t.id),['done','hidden']);
    assert.deepEqual(backup.data.future.map(t=>t.id),['future','override']);
    assert.deepEqual(backup.data.daily.activeDays,[0,6]);assert.deepEqual(backup.data.daily.todos[0].skipPeriod,{startDate:next,endDate:'2026-12-07'});
    assert.equal(backup.data.settings.notifyConfig.volume,.27);assert.equal(backup.data.settings.taskConfig.maxMissedTaskDays,3);
    assert.equal(backup.checkpoint.lastTaskExpansionAt,h.run('TodoStore.currentData.lastTaskExpansionAt'));
    assert.deepEqual(h.entries,before,'export must not write data');
});
test('data export: empty selected group distinct from omitted group; future export does not expose other data',()=>{
    const h=setup();const clean=exportData(h,['daily']);assert.deepEqual(Object.keys(clean.data),['daily']);assert.deepEqual(clean.data.daily.todos,[]);
    const populated=setup(dataSeed());const backed=exportData(populated,['future']);assert.deepEqual(Object.keys(backed.data),['future']);
    assert.ok(!('checkpoint' in backed));assert.deepEqual(backed.data.future.map(t=>t.id),['future','override']);
    assert.throws(()=>populated.run('DataManagement.export([])'),/対象データ/);
});
test('data export/import: full backup round trip preserves task identities, settings and history',()=>{
    const src=setup(dataSeed());const backup=JSON.parse(src.run('JSON.stringify(DataManagement.export('+allData+'))'));
    const target=setup({dailyTodo:[task('old')],currentTodoList:dataOf([rec('obsolete',today,{isAdhoc:true})])});
    loadBackup(target,backup,Object.keys(backup.data));
    const result=JSON.parse(target.run('JSON.stringify(DataManagement.export('+allData+'))'));
    for(const key of Object.keys(backup.data)){
        if(key==='current')assert.deepEqual([...result.data.current].sort((a,b)=>a.id.localeCompare(b.id)),[...backup.data.current].sort((a,b)=>a.id.localeCompare(b.id)));
        else assert.deepEqual(result.data[key],backup.data[key],key);
    }
    assert.deepEqual(result.checkpoint,backup.checkpoint);
    assert.ok(!target.records().some(t=>t.id==='obsolete'));
    const reloaded=setup(snapshot(target));assert.deepEqual(reloaded.records(),target.records());
});
test('data export: today future start and skipped override after start remain future',()=>{
    const h=setup({dailyTodo:[{...template,skipPeriod:{startDate:today,endDate:today}}],currentTodoList:dataOf([
      rec('today-future',today,{isAdhoc:true,start:'14:00',end:'15:00'}),
      rec('skipped',today,{fromDailyId:'routine',isScheduleDetached:true,isDateOverride:true}),
      rec('completed',today,{isCompleted:true})
    ])});
    assert.deepEqual(exportData(h,['future']).data.future.map(t=>t.id),['today-future','skipped']);
    assert.deepEqual(exportData(h,['completed']).data.completed.map(t=>t.id),['completed']);
});
test('data delete: current synchronized occurrences cannot immediately re-expand; other categories remain',()=>{
    const h=setup(dataSeed());const before=exportData(h,['completed','future','daily','weekly','settings']);
    deleteData(h,['current']);h.run('App.updateView();App.tick()');
    assert.equal(h.visible().length,0);assert.ok(h.records().some(t=>t.fromDailyId==='routine'&&t.isDeleted));
    assert.ok(h.records().some(t=>t.fromWeeklyId==='weekly'&&t.isDeleted));
    assert.deepEqual(exportData(h,['completed','future','daily','weekly','settings']).data,before.data);
    assert.equal(setup(snapshot(h)).visible().length,0);
    h.advance('2026-12-12T12:00:00+09:00');h.run('App.updateView()');
    assert.ok(h.visible().some(t=>t.fromDailyId==='routine'&&t.scheduledDate==='2026-12-12'));
});
test('data delete: completed and full-completed count removed without re-expansion',()=>{
    const h=setup(dataSeed());deleteData(h,['completed']);h.run('App.updateView()');
    assert.equal(h.records().filter(t=>t.isCompleted&&!t.isDeleted).length,0);
    assert.equal(h.records().filter(t=>t.isFullCompleted&&!t.isDeleted).length,0);
    for(const id of ['done','hidden'])assert.ok(h.records().some(t=>t.id===id&&t.isDeleted));
    assert.equal(h.records().filter(t=>t.fromDailyId==='done-source').length,1);
    assert.equal(h.records().filter(t=>t.fromDailyId==='hidden-source').length,1);
});
test('data delete: future date override cancellation restores normal schedule, deferred occurrence stays suppressed',()=>{
    const h=setup({dailyTodo:[template,task('deferred')],currentTodoList:dataOf([
        rec('override',today,{fromDailyId:'routine',start:'14:00',end:'15:00',isScheduleDetached:true,isDateOverride:true}),
        rec('defer',today,{fromDailyId:'deferred',start:'14:00',end:'15:00',isScheduleDetached:true}),
        rec('future',next,{isAdhoc:true})
    ])});
    deleteData(h,['future']);
    assert.ok(!h.records().some(t=>t.id==='override'||t.id==='future'));
    assert.ok(h.records().some(t=>t.id==='defer'&&t.isDeleted));
    assert.ok(h.visible().some(t=>t.fromDailyId==='routine'&&!t.isDateOverride));assert.equal(h.futureVisible().length,0);
});
test('data delete: daily and weekly remove only synced today, preserve override/carry/completion and weekday settings',()=>{
    const seed=dataSeed();seed.currentTodoList.todos.push(rec('old-carry',past,{fromDailyId:'routine'}));
    const h=setup(seed);deleteData(h,['daily','weekly']);
    assert.deepEqual(JSON.parse(h.entries.dailyTodo),[]);assert.deepEqual(JSON.parse(h.entries.weeklyTodo),week(6,[]));
    assert.deepEqual(h.run('JSON.stringify(TodoStore.dailyActiveDays)'),JSON.stringify([0,6]));
    assert.ok(h.records().every(t=>!['routine','weekly'].includes(t.fromDailyId||t.fromWeeklyId)||t.isScheduleDetached||t.scheduledDate===past));
    assert.ok(h.records().some(t=>t.id==='done'));assert.ok(h.records().some(t=>t.id==='old-carry'));
    assert.equal(h.run('TaskSchedule.isMissingFutureSource(TodoStore.currentData.todos.find(t=>t.id==="override"))'),true);
});
test('data import: selected future only replaces that category and leaves local current, completed and settings',()=>{
    const h=setup(dataSeed());const source=setup({currentTodoList:dataOf([rec('new-future',next,{isAdhoc:true})])});
    const before=exportData(h,['current','completed','daily','weekly','settings']);loadBackup(h,exportData(source,['future']),['future']);
    assert.deepEqual(h.futureVisible().map(t=>t.id),['new-future']);assert.deepEqual(exportData(h,['current','completed','daily','weekly','settings']).data,before.data);
});
test('data import: current-only replacement does not duplicate same occurrence and keeps deletion guards',()=>{
    const h=setup(dataSeed());const source=setup({dailyTodo:[template],currentTodoList:dataOf([rec('incoming',today,{fromDailyId:'routine'})])});
    loadBackup(h,exportData(source,['current']),['current']);
    assert.ok(h.visible().some(t=>t.id==='incoming'));assert.ok(!h.visible().some(t=>t.id==='active'));
    assert.equal(h.records().filter(t=>t.fromDailyId==='routine'&&t.scheduledDate===today).length,1);
    assert.ok(h.records().some(t=>t.fromWeeklyId==='weekly'&&t.isDeleted));
});
test('data import: conflict with unselected category aborts before writes',()=>{
    const h=setup({dailyTodo:[template],currentTodoList:dataOf([rec('done',today,{fromDailyId:'routine',isCompleted:true})])});
    const src=setup({dailyTodo:[template],currentTodoList:dataOf([rec('current',today,{fromDailyId:'routine'})])});
    const b=exportData(src,['current']);const before={...h.entries};
    assert.throws(()=>loadBackup(h,b,['current']),/重複する予定/);assert.deepEqual(h.entries,before);
    assert.equal(h.records()[0].id,'done');
});
test('data import: same occurrence can be explicitly restored from completed into current when both selected',()=>{
    const h=setup({dailyTodo:[template],currentTodoList:dataOf([rec('done',today,{fromDailyId:'routine',isCompleted:true})])});
    const src=setup({dailyTodo:[template],currentTodoList:dataOf([rec('current',today,{fromDailyId:'routine'})])});
    loadBackup(h,exportData(src,['current','completed']),['current','completed']);
    assert.deepEqual(h.visible().map(t=>t.id),['current']);assert.equal(h.records().length,1);
});
test('data import: schedules only preserve changed future and completion, update compatible current, clear removed source',()=>{
    const h=setup(dataSeed());const src=setup({dailyTodo:[{...template,name:'変更後'}],dailyActiveDays:[6]});
    loadBackup(h,exportData(src,['daily']),['daily']);
    assert.ok(h.visible().some(t=>t.fromDailyId==='routine'&&t.name==='変更後'));
    assert.ok(h.records().some(t=>t.id==='done'));assert.ok(h.records().some(t=>t.id==='hidden'));
    assert.ok(h.futureVisible().some(t=>t.id==='override'));assert.equal(h.run('TodoStore.dailyActiveDays.join(",")'),'6');
});
test('data import: linked future without template remains independent and highlighted',()=>{
    const h=setup();const source=setup(dataSeed());
    loadBackup(h,exportData(source,['future']),['future']);
    assert.ok(h.futureVisible().some(t=>t.id==='override'));
    assert.equal(h.run('TaskSchedule.isMissingFutureSource(TodoStore.currentData.todos.find(t=>t.id==="override"))'),true);
});
test('data import: across day follows normal rollover; previous noncarry and completed disappear, future/carry remain',()=>{
    const src=setup({currentTodoList:dataOf([rec('carry',today,{isAdhoc:true}),rec('no',today,{isAdhoc:true,isCarryOver:false}),rec('done',today,{isCompleted:true}),rec('future',next,{isAdhoc:true,start:'16:00',end:'18:00'})])});
    const b=JSON.parse(src.run('JSON.stringify(DataManagement.export('+allData+'))'));
    const target=setup({},'2026-12-06T12:00:00+09:00');
    loadBackup(target,b,Object.keys(b.data));
    assert.deepEqual(target.records().map(t=>t.id).sort(),['carry','future']);
    assert.deepEqual(target.futureVisible().map(t=>t.id),['future']);
});
test('data import: settings only preserve tasks and templates',()=>{
    const h=setup(dataSeed());const src=setup({notifyConfig:{...notifyOff,volume:.8},taskConfig:config(5),settingsSectionStates:{notification:true}});
    const before=exportData(h,['current','completed','future','daily','weekly']);
    loadBackup(h,exportData(src,['settings']),['settings']);
    assert.deepEqual(exportData(h,['current','completed','future','daily','weekly']).data,before.data);
    assert.equal(h.run('TodoStore.notifyConfig.volume'),.8);assert.equal(h.run('TodoStore.taskConfig.maxMissedTaskDays'),5);
    assert.deepEqual(JSON.parse(h.entries.settingsSectionStates),{notification:true});
});
test('data validation: malformed, unsupported, unknown or malicious data cannot modify storage',()=>{
    const h=setup(dataSeed());const base=exportData(h,['future']);const before={...h.entries};
    const invalid=[
        {...base,application:'Other'}, {...base,version:2}, {...base,data:{}}, {...base,data:{bad:[]}},
        {...base,data:{future:[{...base.data.future[0],id:"x');alert(1)//"}]}},
        {...base,data:{future:[{...base.data.future[0],scheduledDate:'2026-02-30'}]}},
        {...base,data:{future:[{...base.data.future[0],start:'<img>'}]}},
        {...base,data:{future:[{...base.data.future[0],isCompleted:true}]}},
        {...base,data:{future:[base.data.future[0],base.data.future[0]]}}
    ];
    for(const b of invalid)assert.throws(()=>h.run('DataManagement.parse('+JSON.stringify(JSON.stringify(b))+')'));
    assert.throws(()=>h.run('DataManagement.parse("not JSON")'),/JSON/);assert.deepEqual(h.entries,before);
});
test('data validation: malformed schedule, settings or skip period rejected',()=>{
    const h=setup(dataSeed());const b=JSON.parse(h.run('JSON.stringify(DataManagement.export('+allData+'))'));
    for(const mutate of [
        x=>x.data.daily.activeDays=[7],x=>x.data.daily.todos[0].skipPeriod.endDate='2026-01-01',
        x=>delete x.data.weekly.days[6],x=>x.data.settings.notifyConfig.volume=5,
        x=>x.data.settings.notifyConfig.startSound='invalid',x=>delete x.checkpoint
    ]){
        const bad=JSON.parse(JSON.stringify(b));mutate(bad);assert.throws(()=>h.run('DataManagement.validate('+JSON.stringify(bad)+')'));
    }
});
test('data import: safe markup-like name retained as text; unknown task fields discarded',()=>{
    const h=setup();const src=setup({currentTodoList:dataOf([rec('f',next,{isAdhoc:true})])});const b=exportData(src,['future']);
    b.data.future[0].name='<img onerror=x>';b.data.future[0].unknown='surprise';
    loadBackup(h,b,['future']);assert.equal(h.records()[0].name,'<img onerror=x>');assert.ok(!('unknown'in h.records()[0]));
});
test('data save failure: rollback raw storage and in-memory state even after earlier key written',()=>{
    const h=setup(dataSeed());const before={...h.entries},memory=managedState(h);
    h.failSave('weeklyTodo');assert.throws(()=>deleteData(h,['current','daily','weekly']),/操作前のデータを保持/);
    assert.deepEqual(h.entries,before);assert.deepEqual(managedState(h),memory);
    h.failSave(false);deleteData(h,['daily','weekly']);assert.deepEqual(JSON.parse(h.entries.dailyTodo),[]);
});
test('data refresh failure: restore missing keys, prior bytes and in-memory state',()=>{
    const h=setup(dataSeed());const before={...h.entries},memory=managedState(h);
    assert.throws(()=>h.run('DataManagement.apply("reset",[],null,new Date(),()=>{TodoStore.saveCurrent({...TodoStore.currentData,date:"broken"});throw Error("refresh failed")})'),/操作前のデータを保持/);
    assert.deepEqual(h.entries,before);assert.deepEqual(managedState(h),memory);
});
test('data reset: all managed data and state reset; unrelated storage preserved; no auto-expansion',()=>{
    const h=setup({...dataSeed(),unrelated:{keep:true}});h.run('DataManagement.apply("reset",[],null,new Date(),()=>App.updateView(new Date(),{checkNotifications:false}))');
    assert.equal(h.records().length,6);assert.deepEqual(JSON.parse(h.entries.dailyTodo),[]);assert.deepEqual(JSON.parse(h.entries.weeklyTodo),week(6,[]));
    assert.deepEqual(JSON.parse(h.entries.dailyActiveDays),[0,1,2,3,4,5,6]);assert.deepEqual(JSON.parse(h.entries.taskConfig),config(1,true));
    assert.equal(h.run('TodoStore.notifyConfig.volume'),.5);assert.deepEqual(JSON.parse(h.entries.settingsSectionStates),{});
    assert.deepEqual(JSON.parse(h.entries.unrelated),{keep:true});assert.deepEqual(setup(snapshot(h)).records(),h.records());
});
test('data import: incoming current with a mismatched local source retains settings as detached',()=>{
    const h=setup({dailyTodo:[{...template,name:'local template',start:'14:00',end:'16:00'}]});
    const src=setup({dailyTodo:[template],currentTodoList:dataOf([rec('incoming',today,{fromDailyId:'routine'})])});
    loadBackup(h,exportData(src,['current']),['current']);
    assert.equal(h.records()[0].id,'incoming');assert.equal(h.records()[0].isScheduleDetached,true);
    assert.equal(h.records()[0].name,'routine');
    assert.equal(h.run('TodoStore.dailyData[0].name'),'local template');
});
test('data backup: weekly day-copy history with protected occurrence round trips and remains usable',()=>{
    const src=setup({currentTodoList:{...dataOf([rec('protected',today,{fromWeeklyId:'removed',isCompleted:true})]),
        weeklyDayCopyHistory:[{scheduledDate:today,source:{...template,id:'removed',scheduledDate:null}}]}});
    const b=JSON.parse(src.run('JSON.stringify(DataManagement.export('+allData+'))'));
    assert.equal(b.data.weekly.dayCopyHistory[0].source.id,'removed');
    const h=setup();loadBackup(h,b,Object.keys(b.data));
    assert.equal(h.run('TaskSchedule.getWeeklyDayCopyHistory(TodoStore.currentData)[0].source.id'),'removed');
    assert.equal(h.run('TaskSchedule.takeWeeklyDayCopySource(TaskSchedule.getWeeklyDayCopyHistory(TodoStore.currentData),TodoStore.currentData.todos[0],TaskDate.toKey()).id'),'removed');
});
test('data reset write failure restores previously absent keys',()=>{
    const h=setup();const before={...h.entries},memory=managedState(h);
    h.failSave('notifyConfig');
    assert.throws(()=>h.run('DataManagement.apply("reset",[],null)'),/操作前のデータを保持/);
    assert.deepEqual(h.entries,before);assert.deepEqual(managedState(h),memory);
});
test('data deletion across midnight keeps yesterday occurrence guard until missed-day expansion finishes',()=>{
    const h=setup({dailyTodo:[task('late','20:00')],taskConfig:config(3,false),
        currentTodoList:dataOf([rec('already-known',today,{fromDailyId:'late',start:'20:00',end:'23:59',hasTime:false})])},'2026-12-05T19:00:00+09:00');
    h.advance('2026-12-06T12:00:00+09:00');
    deleteData(h,['current']);
    assert.ok(!h.records().some(t=>t.fromDailyId==='late'&&t.scheduledDate===today));
});

// 初回起動とデータリセットに共通の初期データセット。
const compactInitialNames=['未来の予定を追加','日間予定を設定','週間予定を設定','︙で編集・削除','完了済みを確認','通知音を設定'];
const mobileInitialNames=['未来の予定を追加','日間スケジュールを設定','週間スケジュールを設定','︙からTodoを編集・削除','完了済みタスクを確認','設定画面で通知音を設定'];
const desktopInitialNames=mobileInitialNames.map((name,index)=>index===4?'現在のTodoを切り替えて完了済みタスクを確認':name);
test('initial dataset: viewport boundaries, exactly six ordered current tasks and default empty schedules/settings',()=>{
    for(const [width,names] of [[320,compactInitialNames],[389,compactInitialNames],[390,mobileInitialNames],[600,mobileInitialNames],[601,desktopInitialNames],[1024,desktopInitialNames]]){
        const h=setup({},'2026-12-05T00:00:00+09:00',{fresh:true,width});
        assert.deepEqual(h.records().map(t=>t.name),names);
        assert.deepEqual(h.visible().map(t=>t.name),names);assert.deepEqual(h.futureVisible(),[]);
        assert.equal(new Set(h.records().map(t=>t.id)).size,6);
        for(const t of h.records()){
            assert.equal(t.scheduledDate,today);assert.equal(t.start,'00:00');assert.equal(t.end,'23:59');
            assert.equal(t.hasTime,false);assert.equal(t.taskType,'check');assert.equal(t.isCarryOver,true);
            assert.equal(t.isAdhoc,true);assert.equal(t.fromDailyId,null);assert.equal(t.fromWeeklyId,null);
            assert.equal(t.isScheduleDetached,false);assert.equal(t.isDateOverride,false);
            assert.equal(t.isCompleted,false);assert.equal(t.isFullCompleted,false);assert.equal(t.isDeleted,false);
            assert.deepEqual(t.notifyOverride,legacyNotification('none'));
            assert.ok(t.name.length<=30);
        }
        assert.deepEqual(JSON.parse(h.entries.dailyTodo),[]);assert.deepEqual(JSON.parse(h.entries.weeklyTodo),week(6,[]));
        assert.deepEqual(JSON.parse(h.entries.dailyActiveDays),[0,1,2,3,4,5,6]);assert.deepEqual(JSON.parse(h.entries.taskConfig),config(1,true));
        assert.equal(h.run('TodoStore.notifyConfig.showToast'),width>600);
        assert.equal(h.run('TodoStore.notifyConfig.volume'),.5);assert.deepEqual(JSON.parse(h.entries.settingsSectionStates),{});
        assert.equal(h.run('TodoStore.currentData.lastTaskExpansionAt'),new Date('2026-12-05T00:00:00+09:00').getTime());
        h.run('App.tick();App.updateView();App.tick()');
        assert.deepEqual(h.sounds,[]);assert.deepEqual(h.nodes,[]);assert.equal(h.run('TodoNotifier.unreadNotificationIds.size'),0);
        assert.deepEqual(h.records().map(t=>t.name),names);
    }
});
test('initial dataset: no regeneration for existing empty data, settings-only or templates-only storage',()=>{
    for(const existing of [
        {currentTodoList:dataOf([])}, {weeklyTodo:week(0,[])}, {dailyTodo:[]}, {dailyActiveDays:[]},
        {taskConfig:config(3,false)}, {notifyConfig:{volume:.23}}, {settingsSectionStates:{notification:true}}
    ]){
        const h=setup(existing,undefined,{fresh:true,width:320});
        assert.deepEqual(h.records(),[]);
        assert.equal(h.run('TodoStore.isFirstLaunch'),false);
    }
    const h=setup({currentTodoList:dataOf([rec('existing',today,{isAdhoc:true})])},undefined,{fresh:true,width:320});
    assert.deepEqual(h.records().map(t=>t.id),['existing']);
});
test('initial dataset: unrelated storage does not block fresh start and is preserved',()=>{
    const h=setup({unrelated:{keep:true}},undefined,{fresh:true,width:390});
    assert.deepEqual(h.records().map(t=>t.name),mobileInitialNames);
    assert.deepEqual(JSON.parse(h.entries.unrelated),{keep:true});
});
test('initial dataset: resize/reload retains names and IDs; reset regenerates using current width',()=>{
    const h=setup({},undefined,{fresh:true,width:320});const initial=h.records();
    h.run('window.innerWidth=1024;App.updateView()');assert.deepEqual(h.records(),initial);
    const reloaded=setup(snapshot(h),undefined,{fresh:true,width:390});
    assert.deepEqual(reloaded.records(),initial);
    reloaded.advance('2026-12-06T12:00:00+09:00');
    reloaded.run('DataManagement.apply("reset",[],null,new Date(),()=>App.updateView(new Date(),{checkNotifications:false}))');
    assert.deepEqual(reloaded.records().map(t=>t.name),mobileInitialNames);
    assert.ok(reloaded.records().every(t=>t.scheduledDate===next));
    assert.ok(reloaded.records().every(t=>!initial.some(i=>i.id===t.id)));
    assert.deepEqual(setup(snapshot(reloaded),undefined,{fresh:true,width:1024}).records(),reloaded.records());
});
test('initial dataset: deletion or completion does not recreate tasks on reload or day change',()=>{
    const h=setup({},undefined,{fresh:true,width:390});
    const [first,second,...remaining]=h.records();
    h.run('TodoStore.currentData.todos[0].isCompleted=true;TodoStore.currentData.todos[1].isDeleted=true;TodoStore.saveCurrent(TodoStore.currentData);App.updateView()');
    const reloaded=setup(snapshot(h),'2026-12-07T12:00:00+09:00',{fresh:true,width:320});
    assert.deepEqual(reloaded.records(),remaining);assert.ok(reloaded.records().every(t=>t.scheduledDate===today));
    deleteData(reloaded,['current']);assert.deepEqual(reloaded.records(),[]);
    const empty=setup(snapshot(reloaded),'2026-12-08T12:00:00+09:00',{fresh:true,width:1024});
    assert.deepEqual(empty.records(),[]);assert.deepEqual(empty.visible(),[]);
});
test('initial dataset: exporting/importing tutorial or empty full backup does not adapt names to target width',()=>{
    const h=setup({},undefined,{fresh:true,width:320});
    const backup=exportData(h,Object.keys(h.run('DataManagement.labels')));
    const target=setup({},undefined,{fresh:true,width:1024});
    loadBackup(target,backup,Object.keys(backup.data));
    assert.deepEqual(target.records(),h.records());
    deleteData(h,['current']);
    const emptyBackup=exportData(h,Object.keys(h.run('DataManagement.labels')));
    loadBackup(target,emptyBackup,Object.keys(emptyBackup.data));
    assert.deepEqual(target.records(),[]);
    assert.deepEqual(setup(snapshot(target),undefined,{fresh:true,width:390}).records(),[]);
});

// 完了エフェクトの選択・旧設定・バックアップ互換性。
test('effect settings: migrate both legacy toggles independently and preserve unrelated settings',()=>{
    for(const complete of [true,false])for(const full of [true,false]){
        const h=setup({notifyConfig:{completeEffect:complete,fullCompleteEffect:full,volume:.27,completeSound:false}});
        const saved=JSON.parse(h.entries.notifyConfig);
        assert.equal(saved.completeEffectType,complete?'powa':'none');
        assert.equal(saved.fullCompleteEffectType,full?'confetti':'none');
        assert.equal(saved.volume,.27);assert.equal(saved.completeSound,false);
        assert.ok(!Object.hasOwn(saved,'completeEffect')&&!Object.hasOwn(saved,'fullCompleteEffect'));
        assert.deepEqual(JSON.parse(setup({notifyConfig:saved}).entries.notifyConfig),saved);
    }
});
test('effect settings: valid new ID wins over legacy, malformed persisted values fall back safely',()=>{
    for(const value of ['unknown','constructor','__proto__',true,null,{},[]]){
        const h=setup({notifyConfig:{completeEffectType:value,fullCompleteEffectType:'none',completeEffect:false,fullCompleteEffect:true}});
        const saved=JSON.parse(h.entries.notifyConfig);
        assert.equal(saved.completeEffectType,'powa');assert.equal(saved.fullCompleteEffectType,'none');
    }
    const h=setup({notifyConfig:{completeEffectType:'confetti',fullCompleteEffectType:'powa',completeEffect:false}});
    assert.equal(h.run('TodoStore.notifyConfig.completeEffectType'),'confetti');
    assert.equal(h.run('TodoStore.notifyConfig.fullCompleteEffectType'),'powa');
});
test('effect settings: swapped effects play for manual completion and full completion; batch plays once',()=>{
    const h=setup({notifyConfig:{completeEffectType:'confetti',fullCompleteEffectType:'powa',completeSound:false,fullCompleteSound:false,startNotify:false,endNotify:false},
      currentTodoList:dataOf([rec('a'),rec('b'),rec('c',today,{isCompleted:true})])});
    h.run('TaskManager.completeTodo("a");TaskManager.confirmFullComplete("a");TaskManager.completeTodo("b");TaskManager.confirmAllFullComplete()');
    assert.deepEqual(h.effects,['confetti','powa','confetti','powa']);
    assert.deepEqual(h.sounds,[]);assert.ok(h.records().every(t=>t.isFullCompleted));
});
test('effect settings: none suppresses effects independently of completion sounds',()=>{
    const h=setup({notifyConfig:{completeEffectType:'none',fullCompleteEffectType:'none',startNotify:false,endNotify:false},
      currentTodoList:dataOf([rec('a')])});
    h.run('TaskManager.completeTodo("a");TaskManager.confirmFullComplete("a")');
    assert.deepEqual(h.effects,[]);
    assert.deepEqual(h.sounds,[['complete','game3','complete'],['complete','game4','fullComplete']]);
    assert.equal(h.records()[0].isFullCompleted,true);
});
test('effect settings: old backup is accepted, canonical export round-trips, reset restores defaults',()=>{
    const source=setup(dataSeed());
    const backup=exportData(source,['settings']);
    const config=backup.data.settings.notifyConfig;
    delete config.completeEffectType;delete config.fullCompleteEffectType;
    config.completeEffect=false;config.fullCompleteEffect=true;
    const h=setup();loadBackup(h,backup,['settings']);
    assert.equal(h.run('TodoStore.notifyConfig.completeEffectType'),'none');
    assert.equal(h.run('TodoStore.notifyConfig.fullCompleteEffectType'),'confetti');
    const canonical=exportData(h,['settings']);
    assert.ok(!Object.hasOwn(canonical.data.settings.notifyConfig,'completeEffect'));
    const target=setup();loadBackup(target,canonical,['settings']);
    assert.deepEqual(exportData(target,['settings']).data.settings,canonical.data.settings);
    target.run('DataManagement.apply("reset",[],null,new Date())');
    assert.equal(target.run('TodoStore.notifyConfig.completeEffectType'),'powa');
    assert.equal(target.run('TodoStore.notifyConfig.fullCompleteEffectType'),'confetti');
});
test('effect settings: malformed effect IDs and legacy flags in backup are rejected without modifying storage',()=>{
    const h=setup(dataSeed()),backup=exportData(h,['settings']),before={...h.entries};
    for(const mutate of [
        c=>c.completeEffectType='unknown',c=>c.fullCompleteEffectType='__proto__',
        c=>c.completeEffectType=true,c=>delete c.fullCompleteEffectType,
        c=>{delete c.completeEffectType;c.completeEffect='true'}
    ]){
        const bad=structuredClone(backup);mutate(bad.data.settings.notifyConfig);
        assert.throws(()=>loadBackup(h,bad,['settings']),/エフェクト設定/);
        assert.deepEqual(h.entries,before);
    }
});
for(const effect of ['sparkle','petal','firework'])test(effect+' settings: saved ID round-trips through backup, manual and batch completion play, automatic completion does not',()=>{
    const source=setup({notifyConfig:{completeEffectType:effect,fullCompleteEffectType:effect,
      completeSound:false,fullCompleteSound:false,startNotify:false,endNotify:false}});
    const backup=exportData(source,['settings']);
    for(const key of ['completeEffectType','fullCompleteEffectType'])assert.equal(backup.data.settings.notifyConfig[key],effect);
    const h=setup({currentTodoList:dataOf([rec('a'),rec('b'),rec('timed',today,{taskType:'duration',end:'12:01'})])});
    loadBackup(h,backup,['settings']);
    assert.deepEqual(exportData(h,['settings']).data.settings,backup.data.settings);
    assert.ok(!h.records().find(t=>t.id==='timed').isCompleted);
    h.advance('2026-12-05T12:01:00+09:00');h.run('App.tick()');
    assert.equal(h.records().find(t=>t.id==='timed').isCompleted,true);
    assert.deepEqual(h.effects,[]);
    h.run('TaskManager.completeTodo("a");TaskManager.confirmFullComplete("a");TaskManager.completeTodo("b");TaskManager.confirmAllFullComplete()');
    assert.deepEqual(h.effects,[effect,effect,effect,effect]);
    assert.deepEqual(h.sounds,[]);assert.ok(h.records().every(t=>t.isFullCompleted));
    const after=setup({notifyConfig:JSON.parse(h.entries.notifyConfig)});
    assert.equal(after.run('TodoStore.notifyConfig.completeEffectType'),effect);
    assert.equal(after.run('TodoStore.notifyConfig.fullCompleteEffectType'),effect);
});

const initialColors={main:'blue',complete:'light-blue',warning:'red',mode:'light'};
const customColors={main:'pink',complete:'lime',warning:'gray',mode:'dark'};
const faviconFor=main=>main==='blue'?'images/favicon.png':`images/favicon-${main}.png`;
const themeAttrs=(colors,resolved=colors.mode==='dark'?'dark':'light')=>({'data-color-mode':resolved,...Object.fromEntries(Object.entries(colors).filter(([role])=>role!=='mode').map(([role,id])=>['data-theme-'+role,id]))});
test('theme: all 125 ID combinations in each of three modes normalize independently, save and reload',()=>{
 const h=setup({});
 const palettes=JSON.parse(h.run('JSON.stringify(ColorSettings.palettes)'));
 let combinations=0;
 for(const mode of ['light','dark','system'])for(const main of Object.keys(palettes.main))for(const complete of Object.keys(palettes.complete))for(const warning of Object.keys(palettes.warning)){
  const config={main,complete,warning,mode};
  h.run('TodoStore.saveColorConfig('+JSON.stringify(config)+')');
  assert.deepEqual(JSON.parse(h.entries.colorConfig),config);
  assert.deepEqual(h.doc.documentElement.attributes,themeAttrs(config));assert.equal(h.faviconHref(),faviconFor(main));assert.equal(h.themeColor(),actionColors[mode==='dark'?'dark':'light'][main]);combinations++;
 }
 assert.equal(combinations,375);
 assert.equal(h.faviconWrites.length,14); // 15 main-color runs; initial blue is already present.
 const reloaded=setup({colorConfig:JSON.parse(h.entries.colorConfig)});
 assert.deepEqual(reloaded.doc.documentElement.attributes,themeAttrs(JSON.parse(h.entries.colorConfig)));assert.equal(reloaded.themeColor(),h.themeColor());
 for(const main of Object.keys(palettes.main)){const loaded=setup({colorConfig:{...initialColors,main}});assert.equal(loaded.faviconHref(),faviconFor(main));}
});
test('theme: missing, invalid and corrupt stored values fall back independently without first-launch reset',()=>{
 for(const colorConfig of [null,42,[],{main:'pink',complete:'constructor',warning:'__proto__'}, {main:'unknown',complete:'lime',mode:'bad'}, {...initialColors,mode:null}]){
  const h=setup({colorConfig});const expected={...initialColors,...(colorConfig?.main==='pink'?{main:'pink'}:{}),...(colorConfig?.complete==='lime'?{complete:'lime'}:{})};
  assert.deepEqual(JSON.parse(h.run('JSON.stringify(TodoStore.colorConfig)')),expected);
  assert.deepEqual(h.doc.documentElement.attributes,themeAttrs(expected));assert.equal(h.faviconHref(),faviconFor(expected.main));assert.equal(h.records().length,0);
 }
 const h=setup();h.entries.colorConfig='not-json';
 assert.deepEqual(JSON.parse(h.run('JSON.stringify(ColorSettings.load())')),initialColors);
 h.run('ColorSettings.applyCommitted(ColorSettings.load())');assert.equal(h.faviconHref(),faviconFor('blue'));
});
test('theme: settings export, partial import, legacy backup, reset and storage rollback',()=>{
 const source=setup({colorConfig:customColors});const backup=exportData(source,['settings','future']);
 assert.deepEqual(backup.data.settings.colorConfig,customColors);
 const target=setup({colorConfig:{main:'yellow',complete:'light-purple',warning:'beige',mode:'light'}});
 const previous=JSON.parse(target.entries.colorConfig);
 loadBackup(target,backup,['future']);assert.deepEqual(JSON.parse(target.entries.colorConfig),previous);assert.equal(target.faviconHref(),faviconFor(previous.main));assert.equal(target.themeColor(),actionColors[previous.mode][previous.main]);
 target.failSave('colorConfig');assert.throws(()=>loadBackup(target,backup,['settings']),/保存に失敗/);
 assert.deepEqual(JSON.parse(target.entries.colorConfig),previous);assert.deepEqual(target.doc.documentElement.attributes,themeAttrs(previous));assert.equal(target.faviconHref(),faviconFor(previous.main));assert.equal(target.themeColor(),actionColors[previous.mode][previous.main]);
 target.failSave(false);loadBackup(target,backup,['settings']);assert.deepEqual(target.doc.documentElement.attributes,themeAttrs(customColors));assert.equal(target.faviconHref(),faviconFor(customColors.main));assert.equal(target.themeColor(),actionColors[customColors.mode][customColors.main]);
 const before={...target.entries};
 assert.throws(()=>target.run('DataManagement.apply("import",["settings"],'+JSON.stringify({...backup,data:{...backup.data,settings:{...backup.data.settings,colorConfig:initialColors}}})+',new Date(),()=>{throw Error("refresh failed")})'),/保存に失敗/);
 assert.deepEqual(target.entries,before);assert.deepEqual(target.doc.documentElement.attributes,themeAttrs(customColors));assert.equal(target.faviconHref(),faviconFor(customColors.main));assert.equal(target.themeColor(),actionColors[customColors.mode][customColors.main]);
 const legacyTheme=structuredClone(backup);delete legacyTheme.data.settings.colorConfig.mode;
 loadBackup(target,legacyTheme,['settings']);assert.deepEqual(JSON.parse(target.entries.colorConfig),{...customColors,mode:'light'});
 assert.deepEqual(target.doc.documentElement.attributes,themeAttrs({...customColors,mode:'light'}));
 const legacy=structuredClone(backup);delete legacy.data.settings.colorConfig;
 loadBackup(target,legacy,['settings']);assert.deepEqual(JSON.parse(target.entries.colorConfig),initialColors);
 assert.deepEqual(target.doc.documentElement.attributes,themeAttrs(initialColors));assert.equal(target.faviconHref(),faviconFor(initialColors.main));assert.equal(target.themeColor(),actionColors.light.blue);
 loadBackup(target,backup,['settings']);target.run('DataManagement.apply("reset",[],null,new Date())');
 assert.deepEqual(JSON.parse(target.entries.colorConfig),initialColors);assert.deepEqual(target.doc.documentElement.attributes,themeAttrs(initialColors));assert.equal(target.faviconHref(),faviconFor(initialColors.main));assert.equal(target.themeColor(),actionColors.light.blue);
});
test('theme: explicit invalid backup config rejected before any storage or appearance change',()=>{
 const h=setup({colorConfig:customColors});const backup=exportData(h,['settings']);const before={...h.entries};
 for(const bad of [null,[],{main:'pink',complete:'lime'},{...customColors,warning:'constructor'},{...customColors,main:'#aabbcc'}, {...customColors,mode:'sepia'}, {...customColors,mode:null}, {...customColors,mode:'constructor'}]){
  const broken=structuredClone(backup);broken.data.settings.colorConfig=bad;
  assert.throws(()=>loadBackup(h,broken,['settings']),/色彩設定/);
  assert.deepEqual(h.entries,before);assert.deepEqual(h.doc.documentElement.attributes,themeAttrs(customColors));assert.equal(h.faviconHref(),faviconFor(customColors.main));
 }
});

test('favicon: committed main change retains notifications and never reloads',()=>{
 const h=setup({currentTodoList:dataOf([rec('favicon-start')])});
 h.run('App.tick()');assert.equal(h.run('TodoNotifier.notifiedStartIds.has("favicon-start")'),true);
 const sounds=h.sounds.slice(),nodes=h.nodes.map(n=>n.id);
 for(const main of ['pink','purple','green','yellow','blue']){
  h.run('TodoStore.saveColorConfig('+JSON.stringify({...initialColors,main})+');App.updateView();App.tick()');
  assert.equal(h.faviconHref(),faviconFor(main));assert.equal(h.themeColor(),actionColors.light[main]);
  assert.equal(h.run('TodoNotifier.notifiedStartIds.has("favicon-start")'),true);
  assert.deepEqual(h.sounds,sounds);assert.deepEqual(h.nodes.map(n=>n.id),nodes);
 }
 assert.equal(sounds.length,1);assert.equal(h.reloads(),0);
});
test('color mode: saved system follows OS live, fixed modes ignore changes and listeners are registered once',()=>{
 for(const legacyMedia of [false,true]){
  const h=setup({colorConfig:initialColors},undefined,{osDark:true,legacyMedia});
  assert.deepEqual(h.doc.documentElement.attributes,themeAttrs(initialColors));
  assert.equal(h.mediaListeners.length,1);h.run('ColorSettings.watchSystemMode()');assert.equal(h.mediaListeners.length,1);
  const system={...customColors,mode:'system'};
  h.run('TodoStore.saveColorConfig('+JSON.stringify(system)+')');
  assert.deepEqual(h.doc.documentElement.attributes,themeAttrs(system,'dark'));
  const before={...h.entries},writes=h.writes.length,iconWrites=h.faviconWrites.length;
  h.setOSDark(false);assert.deepEqual(h.doc.documentElement.attributes,themeAttrs(system,'light'));assert.equal(h.themeColor(),actionColors.light[system.main]);
  h.setOSDark(true);assert.deepEqual(h.doc.documentElement.attributes,themeAttrs(system,'dark'));assert.equal(h.themeColor(),actionColors.dark[system.main]);
  assert.deepEqual(h.entries,before);assert.equal(h.writes.length,writes);assert.equal(h.faviconWrites.length,iconWrites);
  h.run('TodoStore.saveColorConfig('+JSON.stringify(customColors)+')');
  h.setOSDark(false);assert.deepEqual(h.doc.documentElement.attributes,themeAttrs(customColors));
  h.run('TodoStore.saveColorConfig('+JSON.stringify(initialColors)+')');
  h.setOSDark(true);assert.deepEqual(h.doc.documentElement.attributes,themeAttrs(initialColors));
 }
});
test('browser theme color: unchanged values are not rewritten; preview defers OS change to close',()=>{
 const h=setup({colorConfig:{...customColors,mode:'system'}},undefined,{osDark:false});
 assert.equal(h.themeColor(),actionColors.light.pink);
 const writes=h.themeWrites.length;
 h.run('TodoStore.saveColorConfig({...TodoStore.colorConfig,warning:"purple",complete:"light-blue"})');
 assert.equal(h.themeWrites.length,writes);
 h.run('ColorSettings.preview({...TodoStore.colorConfig,main:"green",mode:"dark"})');
 h.setOSDark(true);assert.equal(h.themeColor(),actionColors.light.pink);
 assert.equal(h.doc.documentElement.attributes['data-theme-main'],'green');assert.equal(h.themeWrites.length,writes);
 h.run('ColorSettings.endPreview()');
 assert.equal(h.themeColor(),actionColors.dark.pink);assert.equal(h.themeWrites.length,writes+1);
 assert.equal(h.reloads(),0);
});
test('color mode: system backup follows receiving device; full reset defaults to light',()=>{
 const system={...customColors,mode:'system'};
 const source=setup({colorConfig:system},undefined,{osDark:true});
 const backup=exportData(source,['settings']);assert.deepEqual(backup.data.settings.colorConfig,system);
 const target=setup({colorConfig:customColors,currentTodoList:dataOf([rec('untouched')])},undefined,{osDark:false});
 loadBackup(target,backup,['settings']);assert.deepEqual(JSON.parse(target.entries.colorConfig),system);
 assert.deepEqual(target.doc.documentElement.attributes,themeAttrs(system,'light'));
 assert.equal(target.records()[0].id,'untouched');target.setOSDark(true);
 assert.deepEqual(target.doc.documentElement.attributes,themeAttrs(system,'dark'));
 target.run('DataManagement.apply("reset",[],null,new Date())');
 assert.deepEqual(JSON.parse(target.entries.colorConfig),initialColors);
 assert.deepEqual(target.doc.documentElement.attributes,themeAttrs(initialColors));assert.equal(target.faviconHref(),faviconFor(initialColors.main));assert.equal(target.themeColor(),actionColors.light.blue);assert.ok(!target.records().some(t=>t.id==='untouched'));
});


test('first real notification check suppresses startup highlight but later arrivals use it',()=>{
    const h=setup({currentTodoList:dataOf([rec('early',today,{start:'10:00',end:'14:00'}),rec('later',today,{start:'12:01',end:'14:00'})]),notifyConfig:{startNotify:true,endNotify:false,showToast:true}});
    h.run('TodoNotifier.check(TodoStore.currentData.todos)');
    assert.equal(h.run('TodoNotifier.initialCheckComplete'),true);
    assert.ok(h.nodes.some(n=>n.id==='toast-early'));
    assert.ok(h.nodes.every(n=>!n.classList.contains('toast-new')));
    h.advance('2026-12-05T12:01:00+09:00');h.run('TodoNotifier.check(TodoStore.currentData.todos)');
    const later=h.nodes.find(n=>n.id==='toast-later');assert.ok(later);
    assert.ok(later.classList.contains('toast-new'));
    assert.equal(h.run('TodoNotifier.unreadNotificationIds.has("later")'),true);
});
