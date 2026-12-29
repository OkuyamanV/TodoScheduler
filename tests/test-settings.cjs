const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
let count=0;
const test=(name,fn)=>{fn();count++;console.log('PASS',name)};
function setup(config, sectionStates, {keys=["taskManagement","notification","taskCompletion"], failSectionWrite=false,width=1280,notifyConfig,colorConfig,osDark=false}={}){
 const entries={};if(notifyConfig!==undefined)entries.notifyConfig=JSON.stringify(notifyConfig);if(config)entries.taskConfig=JSON.stringify(config);
 if(colorConfig!==undefined)entries.colorConfig=JSON.stringify(colorConfig);
 if(sectionStates!==undefined)entries.settingsSectionStates=sectionStates;
 const nodes=new Map();const updates=[],toastChanges=[],effectEvents=[],documentHandlers=new Map();let activeElement=null;
 function get(id){if(!nodes.has(id)){const handlers={},classes=new Set(),attrs=new Map();nodes.set(id,{
   value:'',checked:false,disabled:false,style:{setProperty(k,v){this[k]=v}},textContent:'',innerHTML:'',dataset:{},inert:false,
   getAttribute(k){return attrs.get(k)??null},setAttribute(k,v){attrs.set(k,v)},
   contains(node){return this.children?.includes(node)??false},focus(){activeElement=this},
   classList:{toggle(c,v){if(v)classes.add(c);else classes.delete(c)},contains:c=>classes.has(c)},
   addEventListener(n,fn){handlers[n]=fn},
   getBoundingClientRect(){return {left:0,width:216}},
   setPointerCapture(id){this.capturedPointer=id},hasPointerCapture(id){return this.capturedPointer===id},releasePointerCapture(){this.capturedPointer=null},
   dispatchEvent(e){if(handlers[e.type])handlers[e.type](e);if(this['on'+e.type])this['on'+e.type](e)},
   click(){if(!this.disabled && this.onclick)this.onclick()}
 });}return nodes.get(id)}
 const headers=keys.map(k=>{const b=get('settings-section-'+k+'-toggle');b.dataset.sectionId=k;b.setAttribute('aria-controls','settings-section-'+k+'-panel');b.setAttribute('aria-expanded','false');return b});
 get('notify-settings-modal').querySelectorAll=()=>headers;get('notify-settings-modal').querySelector=()=>null;
 const overlay=get('notify-settings-modal');
 overlay.id='notify-settings-modal';overlay.classList.toggle('modal-overlay',true);
 overlay.style.removeProperty=k=>{if(k==='z-index')delete overlay.style.zIndex};
 overlay.removeAttribute=k=>overlay.setAttribute(k,null);
 overlay.isConnected=true;overlay.closest=()=>null;
 const confirm=get("save-confirm-modal");confirm.id="save-confirm-modal";confirm.classList.toggle("modal-overlay",true);confirm.style.removeProperty=k=>{if(k==="z-index")delete confirm.style.zIndex};confirm.removeAttribute=k=>confirm.setAttribute(k,null);confirm.isConnected=true;confirm.closest=()=>null;confirm.querySelector=()=>null;
 const root={attributes:{},setAttribute(k,v){this.attributes[k]=v},clientWidth:1280,style:{setProperty(){},removeProperty(){}},classList:{add(){},remove(){}}};
 let onOSChange;
 const media={matches:osDark,addEventListener(type,fn){assert.equal(type,'change');onOSChange=fn}};
 const setOSDark=matches=>{media.matches=matches;onOSChange?.({matches})};
 const ctx=vm.createContext({window:{scrollX:0,scrollY:0,innerWidth:width,matchMedia:q=>q==='(prefers-color-scheme: dark)'?media:({matches:width<=600}),getComputedStyle:()=>({getPropertyValue:k=>k==='--primary-action-background'?'': '16px'}),scrollTo(){}},localStorage:{getItem:k=>entries[k]??null,setItem:(k,v)=>{if(failSectionWrite&&k==='settingsSectionStates')throw Error('storage blocked');entries[k]=v}},document:{addEventListener(type,fn){if(!documentHandlers.has(type))documentHandlers.set(type,[]);documentHandlers.get(type).push(fn)},documentElement:root,body:{children:[overlay,confirm]},getElementById:get,get activeElement(){return activeElement}},Event:class{constructor(type){this.type=type}},App:{updateView(){updates.push('update')}},TodoNotifier:{isToastEnabled:()=>vm.runInContext('TodoStore.notifyConfig.showToast',ctx),applyToastSetting(previous){toastChanges.push([previous,vm.runInContext('TodoStore.notifyConfig.showToast',ctx)])}},SoundManager:{playPreview(){},playComplete(){}},EffectManager:{playPreview(id){effectEvents.push(id)},stopPreview(){effectEvents.push('stop')}}});
 const run=s=>vm.runInContext(s,ctx);
 for(const f of ['../docs/script/effectDefinitions.js','../docs/script/soundDefinitions.js','../docs/script/colorSettings.js','../docs/script/choiceMenu.js','../docs/script/store.js','../docs/script/modalManager.js','../docs/script/dialogs.js','../docs/script/settingsModal.js']) run(fs.readFileSync(require('node:path').resolve(__dirname,f),'utf8'));
 get('app-favicon').setAttribute('href','images/favicon.png');
 run('ColorSettings.applyCommitted(ColorSettings.load());ColorSettings.watchSystemMode();NotifySettingsModal.init();NotifySettingsModal.open()');
 const skip=get('skip-missed-tasks-toggle'),group=get('max-missed-task-days-group'),down=get('missed-task-days-decrease'),up=get('missed-task-days-increase'),value=get('missed-task-days-value'),stepper=get('max-missed-task-days-stepper');
 const changeSkip=v=>{skip.checked=v;skip.dispatchEvent({type:'change'})};
 function swipe(dx,dy,{cancel=false,verticalFirst=false,multi=false,cancelable=true}={}){
   const t=(x,y,id=1)=>({identifier:id,clientX:x,clientY:y});
   let prevent=false;
   stepper.dispatchEvent({type:'touchstart',touches:[t(100,100)]});
   if(verticalFirst)stepper.dispatchEvent({type:'touchmove',touches:[t(101,130)]});
   if(multi)stepper.dispatchEvent({type:'touchmove',touches:[t(100,100),t(120,100,2)]});
   if(cancel)stepper.dispatchEvent({type:'touchcancel'});
   stepper.dispatchEvent({type:'touchend',touches:[],changedTouches:[t(100+dx,100+dy)],cancelable,preventDefault(){prevent=true}});
   return prevent;
 }
 const volumePointer=(type,x,y=50,extra={},target=get('notify-volume-touch-surface'))=>{
   const event={type,clientX:x,clientY:y,pointerId:1,pointerType:'touch',isPrimary:true,button:0,target,...extra};
   for(const fn of documentHandlers.get(type)||[])fn(event);
   target.dispatchEvent(event);
 };
 return {setOSDark,initialNotifyConfig:entries.notifyConfig,toastChanges,effectEvents,dirty:()=>run('ModalManager.hasUnsavedChanges("notify-settings-modal")'),get,run,entries,updates,root,skip,group,up,down,value,changeSkip,swipe,volumePointer,headers,active:()=>activeElement,days:()=>run('NotifySettingsModal.missedTaskDays'),saved:()=>JSON.parse(run('JSON.stringify(TodoStore.taskConfig)'))};
}
test('new default 1 / skip ON hides row, no storage change',()=>{let h=setup();assert.equal(h.skip.checked,true);assert.equal(h.days(),1);assert.equal(h.group.classList.contains('hidden'),true);assert.equal(h.entries.taskConfig,undefined);h.changeSkip(false);assert.equal(h.group.classList.contains('hidden'),false);assert.equal(h.down.disabled,true);assert.equal(h.up.disabled,false);assert.equal(h.value.textContent,'1日')});
test('arrows change exactly one day and clamp both boundaries',()=>{let h=setup({skipMissedTasks:false,maxMissedTaskDays:1});h.down.click();assert.equal(h.days(),1);h.up.click();assert.equal(h.days(),2);for(let i=0;i<8;i++)h.up.click();assert.equal(h.days(),6);assert.equal(h.up.disabled,true);assert.equal(h.down.disabled,false);for(let i=0;i<8;i++)h.down.click();assert.equal(h.days(),1);assert.equal(h.down.disabled,true);assert.equal(h.value.textContent,'1日')});
test('existing saved 3 is preserved; toggling retains value',()=>{let h=setup({skipMissedTasks:false,maxMissedTaskDays:3});assert.equal(h.days(),3);h.up.click();h.changeSkip(true);assert.equal(h.group.classList.contains('hidden'),true);assert.equal(h.up.disabled,true);assert.equal(h.down.disabled,true);h.run('NotifySettingsModal.changeMissedTaskDays(1)');assert.equal(h.days(),4);h.changeSkip(false);assert.equal(h.value.textContent,'4日');assert.equal(h.group.classList.contains('hidden'),false)});
test('swipe left +1 right -1; consumes click only for valid swipe',()=>{let h=setup({skipMissedTasks:false,maxMissedTaskDays:3});assert.equal(h.swipe(-80,3),true);assert.equal(h.days(),4);assert.equal(h.swipe(65,8),true);assert.equal(h.days(),3);assert.equal(h.swipe(5,1),false);assert.equal(h.days(),3)});
test('vertical, diagonal, short, canceled, multi-touch gestures ignored',()=>{let h=setup({skipMissedTasks:false,maxMissedTaskDays:3});for(const [dx,dy,opt] of [[5,90,{}],[50,45,{}],[-31,0,{}],[-80,1,{verticalFirst:true}],[-80,1,{cancel:true}],[-80,1,{multi:true}],[-80,1,{cancelable:false}]])assert.equal(h.swipe(dx,dy,opt),false);assert.equal(h.days(),3)});
test('swipe bounds and hidden guard',()=>{let h=setup({skipMissedTasks:false,maxMissedTaskDays:1});h.swipe(80,0);assert.equal(h.days(),1);for(let i=0;i<7;i++)h.swipe(-80,0);assert.equal(h.days(),6);h.changeSkip(true);h.swipe(80,0);assert.equal(h.days(),6)});
test('cancel discards pending changes and reopen reads original values',()=>{let h=setup({skipMissedTasks:false,maxMissedTaskDays:2});const before=h.entries.taskConfig;h.up.click();h.changeSkip(true);h.get('notify-cancel').click();assert.equal(h.run('ModalManager.getTopModal()'),null);assert.equal(h.entries.taskConfig,before);assert.equal(h.updates.length,0);h.run('NotifySettingsModal.open()');assert.equal(h.skip.checked,false);assert.equal(h.days(),2);assert.equal(h.group.classList.contains('hidden'),false)});
test('save hidden value and restore when toggled OFF again; existing notification settings saved normally',()=>{let h=setup({skipMissedTasks:false,maxMissedTaskDays:2});h.up.click();h.up.click();h.changeSkip(true);h.get('notify-volume').value='70';h.get('notify-save-btn').click();assert.deepEqual(h.saved(),{skipMissedTasks:true,maxMissedTaskDays:4});assert.deepEqual(JSON.parse(h.entries.taskConfig),h.saved());assert.equal(JSON.parse(h.entries.notifyConfig).volume,.7);assert.equal(h.updates.length,1);assert.equal(h.get('notify-settings-modal').style.display,'none');h.run('NotifySettingsModal.open()');h.changeSkip(false);assert.equal(h.days(),4);h.get('notify-save-btn').click();assert.deepEqual(h.saved(),{skipMissedTasks:false,maxMissedTaskDays:4})});
test('invalid days normalized to 1, persisted out-of-range clamped',()=>{for(const [days,expected] of [[null,1],[0,1],[99,6],[2.5,1]]){let h=setup({skipMissedTasks:false,maxMissedTaskDays:days});assert.equal(h.days(),expected)}});
test('existing sound toggle and volume label interactions still work',()=>{let h=setup();const cb=h.get('notify-start-toggle');cb.checked=false;cb.dispatchEvent({type:'change'});assert.equal(h.get('notify-start-sound').disabled,true);assert.equal(h.get('btn-preview-start').disabled,true);h.get('notify-volume').value='75';h.get('notify-volume').dispatchEvent({type:'input'});assert.equal(h.get('notify-volume-value').textContent,'75%')});

const allKeys=['taskManagement','notification','taskCompletion'];
const header=(h,k)=>h.get('settings-section-'+k+'-toggle');
const panel=(h,k)=>h.get('settings-section-'+k+'-panel');
function expanded(h,k,v){assert.equal(header(h,k).getAttribute('aria-expanded'),String(v));assert.equal(panel(h,k).dataset.expanded,String(v));assert.equal(panel(h,k).inert,!v)}
test('first visit: all sections collapsed, no unnecessary storage write',()=>{let h=setup();for(const k of allKeys)expanded(h,k,false);assert.equal(h.entries.settingsSectionStates,undefined)});
test('independent toggles and immediate persistence, all may be open',()=>{let h=setup();for(const k of allKeys)header(h,k).click();for(const k of allKeys)expanded(h,k,true);assert.deepEqual(JSON.parse(h.entries.settingsSectionStates),{taskManagement:true,notification:true,taskCompletion:true});header(h,'notification').click();expanded(h,'notification',false);expanded(h,'taskManagement',true);expanded(h,'taskCompletion',true);assert.equal(h.entries.notifyConfig,h.initialNotifyConfig);assert.equal(h.entries.taskConfig,undefined)});
test('restore persisted booleans on reload, newly added section defaults closed',()=>{const h=setup(undefined,JSON.stringify({taskManagement:true,notification:false,unknown:true}),{keys:[...allKeys,'color']});expanded(h,'taskManagement',true);for(const k of ['notification','taskCompletion','color'])expanded(h,k,false);header(h,'color').click();assert.equal(JSON.parse(h.entries.settingsSectionStates).unknown,true)});
test('malformed states or wrong types default closed',()=>{for(const s of ['bad','null','[]','1','"foo"','{"taskManagement":"true","notification":1}']){const h=setup(undefined,s);for(const k of allKeys)expanded(h,k,false);header(h,'taskManagement').click();expanded(h,'taskManagement',true);assert.equal(JSON.parse(h.entries.settingsSectionStates).taskManagement,true)}});
test('collapse and expand preserve unsaved inputs and conditional disabled state',()=>{let h=setup();header(h,'taskManagement').click();h.changeSkip(false);h.up.click();header(h,'taskManagement').click();header(h,'taskManagement').click();assert.equal(h.days(),2);assert.equal(h.skip.checked,false);assert.equal(h.group.classList.contains('hidden'),false);assert.equal(h.down.disabled,false);header(h,'notification').click();const control=h.get('notify-start-toggle');control.checked=false;control.dispatchEvent({type:'change'});header(h,'notification').click();header(h,'notification').click();assert.equal(h.get('notify-start-sound').disabled,true)});
test('cancel discards setting values but retains section states',()=>{const h=setup({skipMissedTasks:false,maxMissedTaskDays:2});header(h,'taskManagement').click();h.up.click();h.get('notify-volume').value='80';header(h,'notification').click();h.get('notify-cancel').click();assert.equal(h.run('ModalManager.getTopModal()'),null);h.run('NotifySettingsModal.open()');assert.equal(h.days(),2);assert.equal(h.get('notify-volume').value,50);expanded(h,'taskManagement',true);expanded(h,'notification',true);assert.equal(h.entries.notifyConfig,h.initialNotifyConfig)});
test('save commits all inputs including those inside collapsed sections',()=>{const h=setup({skipMissedTasks:false,maxMissedTaskDays:2});header(h,'taskManagement').click();h.up.click();header(h,'taskManagement').click();header(h,'notification').click();h.get('notify-volume').value='80';header(h,'notification').click();h.get('notify-save-btn').click();assert.equal(JSON.parse(h.entries.taskConfig).maxMissedTaskDays,3);assert.equal(JSON.parse(h.entries.notifyConfig).volume,.8);h.run('NotifySettingsModal.open()');expanded(h,'taskManagement',false);expanded(h,'notification',false)});
test('focus moves from collapsed panel to its toggle',()=>{const h=setup();header(h,'notification').click();const p=panel(h,'notification'),input=h.get('notify-volume');p.children=[input];input.focus();header(h,'notification').click();assert.equal(h.active(),header(h,'notification'));expanded(h,'notification',false)});
test('storage write failure does not interrupt opening and closing',()=>{const h=setup(undefined,undefined,{failSectionWrite:true});header(h,'notification').click();expanded(h,'notification',true);header(h,'notification').click();expanded(h,'notification',false);assert.equal(h.entries.settingsSectionStates,undefined)});


test('all saved settings are compared with initial values; restoration clears dirty',()=>{
    const h=setup({skipMissedTasks:false,maxMissedTaskDays:2});assert.equal(h.dirty(),false);
    for(const id of ['notify-start-toggle','notify-end-toggle','complete-sound-toggle','full-complete-sound-toggle','skip-missed-tasks-toggle']){
        const e=h.get(id);e.checked=!e.checked;e.dispatchEvent({type:'change'});assert.equal(h.dirty(),true,id);e.checked=!e.checked;e.dispatchEvent({type:'change'});assert.equal(h.dirty(),false,id);
    }
    for(const id of ['notify-start-sound','notify-end-sound','complete-sound-type','full-complete-sound-type','complete-effect-type','full-complete-effect-type','notify-volume']){
        const e=h.get(id),original=e.value;e.value=id==='notify-volume'?'80':id.endsWith('-effect-type')?'none':original==='beep'?'piano':'beep';assert.equal(h.dirty(),true,id);e.value=original;assert.equal(h.dirty(),false,id);
    }
    h.up.click();assert.equal(h.dirty(),true);h.down.click();assert.equal(h.dirty(),false);
});
test('hidden day and disabled notification sound are still compared, matching save',()=>{
    const h=setup({skipMissedTasks:true,maxMissedTaskDays:2});assert.equal(h.dirty(),false);h.changeSkip(false);h.up.click();h.changeSkip(true);assert.equal(h.dirty(),true);
    h.changeSkip(false);h.down.click();h.changeSkip(true);assert.equal(h.dirty(),false);
    const cb=h.get('notify-start-toggle'),sound=h.get('notify-start-sound'),original=cb.checked,old=sound.value;cb.checked=true;cb.dispatchEvent({type:'change'});sound.value=old==='piano'?'chime':'piano';cb.checked=original;cb.dispatchEvent({type:'change'});assert.equal(h.dirty(),true);sound.value=old;assert.equal(h.dirty(),false);
});
test('folding, preview, focus and scroll are clean; saving and reopening create new baseline',()=>{
    const h=setup();assert.equal(h.dirty(),false);for(const k of allKeys)header(h,k).click();h.get('btn-preview-start').click();h.get('notify-volume').focus();h.get('notify-settings-modal').scrollTop=333;assert.equal(h.dirty(),false);
    h.get('notify-volume').value='75';assert.equal(h.dirty(),true);h.get('notify-save-btn').click();assert.equal(h.dirty(),false);h.run('NotifySettingsModal.open()');assert.equal(h.dirty(),false);assert.equal(h.get('notify-volume').value,75);
});
test('settings confirmation cancel preserves pending changes, then save uses existing handler',()=>{
    const h=setup({skipMissedTasks:false,maxMissedTaskDays:2});h.up.click();h.get('notify-volume').value='80';h.run('ModalManager.requestClose("notify-settings-modal")');
    assert.equal(h.run('ModalManager.getTopModal().id'),'save-confirm-modal');assert.match(h.get('save-confirm-title').textContent,/設定画面/);assert.equal(h.entries.notifyConfig,h.initialNotifyConfig);
    h.get('save-confirm-cancel').click();assert.equal(h.run('ModalManager.getTopModal().id'),'notify-settings-modal');assert.equal(h.days(),3);assert.ok(h.dirty());assert.equal(h.get('notify-volume').value,'80');
    h.run('ModalManager.requestClose("notify-settings-modal")');h.get('save-confirm-save').click();assert.equal(h.run('ModalManager.getTopModal()'),null);assert.equal(h.saved().maxMissedTaskDays,3);assert.equal(JSON.parse(h.entries.notifyConfig).volume,.8);assert.equal(h.updates.length,1);
});
test('volume fill and label stay synchronized on input, save and reopen',()=>{const h=setup();const v=h.get('notify-volume'),t=h.get('notify-volume-track'),label=h.get('notify-volume-value');assert.equal(t.style['--volume-progress'],'50%');for(const n of [0,1,25,50,99,100]){v.value=String(n);v.dispatchEvent({type:'input'});assert.equal(t.style['--volume-progress'],n+'%');assert.equal(label.textContent,n+'%')}h.get('notify-save-btn').click();assert.equal(JSON.parse(h.entries.notifyConfig).volume,1);h.run('NotifySettingsModal.open()');assert.equal(t.style['--volume-progress'],'100%');v.value='0';v.dispatchEvent({type:'input'});h.get('notify-cancel').click();h.run('NotifySettingsModal.open()');assert.equal(t.style['--volume-progress'],'100%');assert.equal(label.textContent,'100%')});
const volumeIs=(h,n)=>{
    assert.equal(Number(h.get('notify-volume').value),n);
    assert.equal(h.get('notify-volume-value').textContent,n+'%');
    assert.equal(h.get('notify-volume-track').style['--volume-progress'],n+'%');
};
test('touch tap changes volume only on release; small movement keeps the original tap position',()=>{
    const h=setup();h.volumePointer('pointerdown',208);volumeIs(h,50);assert.equal(h.dirty(),false);
    h.volumePointer('pointermove',205,53);volumeIs(h,50);
    h.volumePointer('pointerup',205,53);volumeIs(h,100);assert.equal(h.dirty(),true);
    h.volumePointer('pointerdown',8);h.volumePointer('pointerup',8);volumeIs(h,0);
    assert.equal(h.entries.notifyConfig,h.initialNotifyConfig);
    h.get('notify-save-btn').click();assert.equal(JSON.parse(h.entries.notifyConfig).volume,0);
});
test('horizontal touch drag updates only after threshold and stays horizontal; values clamp at edges',()=>{
    const h=setup();h.volumePointer('pointerdown',108);
    h.volumePointer('pointermove',114,51);volumeIs(h,50);
    h.volumePointer('pointermove',128,54);volumeIs(h,60);
    h.volumePointer('pointermove',158,80);volumeIs(h,75);
    h.volumePointer('pointermove',250,80);volumeIs(h,100);
    h.volumePointer('pointerup',-30,80);volumeIs(h,0);
});
test('vertical or diagonal movement is locked to scroll; release and later horizontal movement never change volume',()=>{
    for(const [dx,dy] of [[1,15],[10,10],[5,12]]){
        const h=setup();h.volumePointer('pointerdown',180);h.volumePointer('pointermove',180+dx,50+dy);volumeIs(h,50);
        h.volumePointer('pointermove',120,50);h.volumePointer('pointerup',120,50);volumeIs(h,50);assert.equal(h.dirty(),false);
    }
    const h=setup();h.volumePointer('pointerdown',180);h.volumePointer('pointerup',180,80);volumeIs(h,50);
});
test('touch cancellation and lost pointer capture restore the pre-gesture draft and release state',()=>{
    for(const event of ['pointercancel','lostpointercapture']){
        const h=setup();h.get('notify-volume').value='30';h.get('notify-volume').dispatchEvent({type:'input'});
        h.volumePointer('pointerdown',120);h.volumePointer('pointermove',168);volumeIs(h,80);
        h.volumePointer(event,168);volumeIs(h,30);h.volumePointer('pointerup',208);volumeIs(h,30);
        h.volumePointer('pointerdown',108);h.volumePointer('pointerup',108);volumeIs(h,50);
    }
    const h=setup();h.volumePointer('pointerdown',208);h.volumePointer('pointercancel',208);volumeIs(h,50);
});
test('a second touch cancels the first gesture even outside the surface; non-primary input is ignored',()=>{
    const h=setup();h.volumePointer('pointerdown',108);h.volumePointer('pointermove',168);volumeIs(h,80);
    h.volumePointer('pointerdown',80,50,{pointerId:2,isPrimary:false},h.get('outside'));volumeIs(h,50);
    h.volumePointer('pointerup',208);h.volumePointer('pointerup',80,50,{pointerId:2,isPrimary:false});volumeIs(h,50);
    h.volumePointer('pointerdown',208,50,{pointerId:2,isPrimary:false});h.volumePointer('pointerup',208,50,{pointerId:2,isPrimary:false});volumeIs(h,50);
});
test('mouse on touch-capable devices keeps immediate click and drag; non-left buttons are ignored',()=>{
    const h=setup(),mouse={pointerType:'mouse'};
    h.volumePointer('pointerdown',208,50,{...mouse,button:2});volumeIs(h,50);
    h.volumePointer('pointerdown',208,50,mouse);volumeIs(h,100);
    h.volumePointer('pointermove',108,50,mouse);volumeIs(h,50);
    h.volumePointer('pointerup',58,50,mouse);volumeIs(h,25);
    assert.equal(h.active(),h.get('notify-volume'));
});
test('drag from the edge of the thumb keeps the grabbed offset',()=>{
    const h=setup();
    h.volumePointer('pointerdown',114);h.volumePointer('pointermove',134);volumeIs(h,60);
    h.volumePointer('pointermove',174);h.volumePointer('pointerup',174);volumeIs(h,80);
});
test('closing or saving during a gesture discards only the unfinished gesture',()=>{
    const h=setup();h.volumePointer('pointerdown',68);h.volumePointer('pointerup',68);volumeIs(h,30);
    h.volumePointer('pointerdown',108);h.volumePointer('pointermove',168);volumeIs(h,80);
    h.get('notify-save-btn').click();assert.equal(JSON.parse(h.entries.notifyConfig).volume,.3);
    h.run('NotifySettingsModal.open()');volumeIs(h,30);h.volumePointer('pointerup',208);volumeIs(h,30);
    h.volumePointer('pointerdown',108);h.volumePointer('pointermove',168);h.get('notify-cancel').click();
    h.run('NotifySettingsModal.open()');volumeIs(h,30);h.volumePointer('pointerup',208);volumeIs(h,30);
});
test('volume touch surface leaves native labeled range intact and allows vertical browser scrolling',()=>{
    const html=fs.readFileSync(require('node:path').resolve(__dirname,'../docs/index.html'),'utf8');
    const css=fs.readFileSync(require('node:path').resolve(__dirname,'../docs/css/components.css'),'utf8');
    assert.match(html,/<input type="range" id="notify-volume" min="0" max="100" step="1"[^>]*aria-labelledby="notify-volume-label">/);
    assert.match(html,/<span id="notify-volume-touch-surface" aria-hidden="true"><\/span>/);
    assert.match(css,/#notify-volume-touch-surface\s*\{[^}]*display: none;[^}]*touch-action: pan-y pinch-zoom;/);
    assert.match(css,/@media \(any-pointer: coarse\)\s*\{\s*#notify-volume-touch-surface\s*\{[^}]*display: block;/);
});
test('all four preview controls pass selected ID and unsaved volume to playPreview',()=>{const h=setup();h.run('var previewCalls=[];SoundManager.playPreview=(...a)=>previewCalls.push(a)');h.get('notify-volume').value='23';for(const [button,select] of [['btn-preview-start','notify-start-sound'],['btn-preview-end','notify-end-sound'],['btn-preview-complete','complete-sound-type'],['btn-preview-full-complete','full-complete-sound-type']]){h.get(select).value='game4';h.get(button).click()}assert.equal(h.run('JSON.stringify(previewCalls)'),JSON.stringify(Array(4).fill(['game4',.23])))});
test('all four sound selectors share five categories and twenty track IDs; selected new songs preview/save/reopen',()=>{
 const h=setup();
 const controls=['notify-start-sound','notify-end-sound','complete-sound-type','full-complete-sound-type'];
 const ids=['everyday1','classic2','japan3','everyday4'];
 const expected=['piano','game','everyday','classic','japan'];
 for(let i=0;i<controls.length;i++){
  const node=h.get(controls[i]);assert.deepEqual([...node.innerHTML.matchAll(/data-category="([^"]+)"/g)].map(m=>m[1]),expected);
  assert.equal((node.innerHTML.match(/<option /g)||[]).length,20);assert.ok(!node.innerHTML.includes('value="default"'));
  node.value=ids[i];
 }
 h.run('var selectedPreview=[];SoundManager.playPreview=(...a)=>selectedPreview.push(a)');
 for(const btn of ['start','end','complete','full-complete'])h.get('btn-preview-'+btn).click();
 assert.deepEqual(JSON.parse(h.run('JSON.stringify(selectedPreview)')).map(x=>x[0]),ids);
 assert.ok(h.dirty());h.get('notify-save-btn').click();h.run('NotifySettingsModal.open()');
 assert.deepEqual(controls.map(id=>h.get(id).value),ids);assert.equal(h.dirty(),false);
 const saved=JSON.parse(h.entries.notifyConfig);assert.deepEqual(['startSound','endSound','completeSoundType','fullCompleteSoundType'].map(k=>saved[k]),ids);
});
test('toast default uses 600px breakpoint and persists across reload and resize',()=>{for(const [width,expected] of [[320,false],[600,false],[601,true],[1920,true]]){let h=setup(undefined,undefined,{width});assert.equal(h.get('notify-toast-toggle').checked,expected);assert.equal(JSON.parse(h.entries.notifyConfig).showToast,expected);let reload=setup(undefined,undefined,{width:expected?320:1920,notifyConfig:JSON.parse(h.entries.notifyConfig)});assert.equal(reload.get('notify-toast-toggle').checked,expected)}});
test('migration preserves existing sound settings and explicit ON/OFF, repairs invalid value',()=>{for(const [width,old,expected] of [[320,{startSound:'piano3',volume:.23},false],[1280,{showToast:false},false],[320,{showToast:true},true],[320,{showToast:'false'},false]]){const h=setup(undefined,undefined,{width,notifyConfig:old});assert.equal(h.get('notify-toast-toggle').checked,expected);assert.equal(JSON.parse(h.entries.notifyConfig).showToast,expected);if(old.startSound)assert.equal(h.get('notify-start-sound').value,old.startSound);if(old.volume)assert.equal(h.get('notify-volume').value,23)}});
test('unsaved toast toggle dirty; cancel restores previous value and has no runtime effect',()=>{let h=setup();h.get('notify-toast-toggle').checked=false;assert.equal(h.dirty(),true);assert.equal(h.run('TodoStore.notifyConfig.showToast'),true);h.get('notify-cancel').click();h.run('NotifySettingsModal.open()');assert.equal(h.get('notify-toast-toggle').checked,true);assert.equal(h.dirty(),false);assert.deepEqual(h.toastChanges,[])});
test('save via confirmation applies toggle before update; reopen uses saved preference',()=>{let h=setup();h.get('notify-toast-toggle').checked=false;h.run('ModalManager.requestClose("notify-settings-modal")');h.get('save-confirm-save').click();assert.deepEqual(h.toastChanges,[[true,false]]);assert.equal(JSON.parse(h.entries.notifyConfig).showToast,false);assert.equal(h.updates.length,1);h.run('NotifySettingsModal.open()');assert.equal(h.get('notify-toast-toggle').checked,false);assert.equal(h.dirty(),false);h.get('notify-toast-toggle').checked=true;h.get('notify-save-btn').click();assert.deepEqual(h.toastChanges,[[true,false],[false,true]])});
test('toast switch is in notification section and has accessible label; existing switches intact',()=>{const html=fs.readFileSync(require('node:path').resolve(__dirname,'../docs/index.html'),'utf8');const section=html.slice(html.indexOf('id="settings-section-notification-panel"'),html.indexOf('id="settings-section-taskCompletion-toggle"'));assert.match(section,/id="notify-toast-toggle" aria-labelledby="notify-toast-label"/);assert.match(section,/id="notify-toast-label">アプリ画面内に通知を表示/);assert.match(section,/id="notify-start-toggle"/);assert.match(section,/id="notify-end-toggle"/)});

test('legacy none migrates to sound disabled with valid retained sound option',()=>{
 const h=setup(undefined,undefined,{notifyConfig:{startSound:'none',endSound:'piano3',startNotify:false}});
 const saved=JSON.parse(h.entries.notifyConfig);
 assert.equal(saved.startSoundEnabled,false);assert.equal(saved.startSound,'game1');assert.equal(saved.startInApp,true);
 assert.equal(saved.endSound,'piano3');assert.equal(saved.endSoundEnabled,true);
 assert.ok(!h.get('notify-start-sound').innerHTML.includes('value="none"'));
 assert.equal(h.get('notify-start-details').classList.contains('hidden'),true);
});
test('each global event expands, warns for no methods and retains disabled values through save and reopen',()=>{
 const h=setup();for(const event of ['start','end']){
  const get=s=>h.get('notify-'+event+'-'+s), change=(s,v)=>{get(s).checked=v;get(s).dispatchEvent({type:'change'})};
  assert.equal(get('details').classList.contains('hidden'),false);
  get('sound').value='piano3';change('sound-enabled',false);assert.equal(get('sound').disabled,true);
  assert.equal(h.get('btn-preview-'+event).disabled,true);
  change('in-app',false);assert.equal(get('empty').classList.contains('hidden'),false);
  change('toggle',false);assert.equal(get('details').classList.contains('hidden'),true);
  change('toggle',true);assert.equal(get('sound').value,'piano3');assert.equal(get('sound-enabled').checked,false);
 }
 assert.equal(h.dirty(),true);h.get('notify-save-btn').click();h.run('NotifySettingsModal.open()');
 for(const event of ['start','end']){
  const saved=JSON.parse(h.entries.notifyConfig);
  assert.equal(saved[event+'Sound'],'piano3');assert.equal(saved[event+'SoundEnabled'],false);assert.equal(saved[event+'InApp'],false);
  assert.equal(h.get('notify-'+event+'-empty').classList.contains('hidden'),false);
 }
});

test('settings layout groups only dependent settings and unifies preview controls without changing individual Todo forms',()=>{
    const read=name=>fs.readFileSync(require('node:path').resolve(__dirname,'../docs/',name),'utf8');
    const html=read('index.html'),css=read('css/modal.css');
    const modal=html.slice(html.indexOf('<div id="notify-settings-modal"'),html.indexOf('<div id="data-management-modal"'));
    const todo=html.slice(html.indexOf('<div id="todo-modal"'),html.indexOf('<div id="day-copy-modal"'));
    assert.match(modal,/class="input-group settings-child-parent"/);
    assert.match(modal,/class="input-group settings-child hidden" id="max-missed-task-days-group"/);
    for(const event of ['start','end']){
        assert.ok(modal.includes(`id="notify-${event}-details" class="notification-event settings-child hidden"`));
        const choices=modal.split('<div class="settings-notification-method-options">').find((part,i)=>i>0&&part.split('</div>')[0].includes(`id="notify-${event}-in-app"`)).split('</div>')[0];
        assert.ok(choices.includes(`id="notify-${event}-sound-enabled"`));
        const sound=modal.split('<div class="settings-notification-sound-controls">').find((part,i)=>i>0&&part.split('</div>')[0].includes(`id="notify-${event}-sound"`)).split('</div>')[0];
        assert.ok(sound.includes(`id="btn-preview-${event}" class="secondary-btn notification-preview"`));
    }
    for(const id of ['complete','full-complete','complete-effect','full-complete-effect'])
        assert.ok(modal.includes(`id="btn-preview-${id}" class="secondary-btn notification-preview"`));
    assert.equal((modal.match(/class="notification-sound-row completion-sound-row"/g)||[]).length,2);
    assert.doesNotMatch(todo,/settings-child|settings-notification-method-options|settings-notification-sound-controls/);
    assert.match(css,/#notify-settings-modal \.settings-child\s*\{[^}]*padding-inline-start: 8px;[^}]*border-inline-start: 2px solid var\(--border-color\)/);
    assert.match(css,/\.settings-notification-method-options\s*\{[^}]*justify-content: flex-start;[^}]*gap: 8px;/);
    assert.match(css,/\.settings-notification-sound-controls\s*\{[^}]*display: flex;[^}]*flex: 1 1 180px;[^}]*min-width: 0;/);
    assert.match(css,/#notify-settings-modal \.notification-preview\s*\{[^}]*inline-size: 5\.75em;[^}]*padding: 10px 15px;/);
});
test('completion effect headings are non-interactive text and label both native selects accessibly',()=>{
    const html=fs.readFileSync(require('node:path').resolve(__dirname,'../docs/index.html'),'utf8');
    for(const [key,name] of [['complete','タスク完了時のエフェクト'],['full-complete','タスク完全完了時のエフェクト']]){
        assert.ok(html.includes(`<span class="setting-item-label" id="${key}-effect-label">${name}</span>`));
        assert.ok(html.includes(`<select id="${key}-effect-type" aria-labelledby="${key}-effect-label"></select>`));
        assert.ok(!html.includes(`for="${key}-effect-type"`));
    }
});
test('effect forms share the six options, previews use unsaved selection and do not save',()=>{
    const h=setup(undefined,undefined,{notifyConfig:{completeEffect:false,fullCompleteEffect:true}});
    const normal=h.get('complete-effect-type'),full=h.get('full-complete-effect-type');
    const preview=h.get('btn-preview-complete-effect'),fullPreview=h.get('btn-preview-full-complete-effect');
    assert.equal(normal.innerHTML,full.innerHTML);
    for(const [id,label] of [['none','なし'],['powa','ふわふわ'],['confetti','紙吹雪'],['sparkle','きらきら'],['petal','花びら'],['firework','花火']])
        assert.ok(normal.innerHTML.includes(`<option value="${id}">${label}</option>`));
    assert.equal(normal.value,'none');assert.equal(full.value,'confetti');
    assert.equal(preview.disabled,true);assert.equal(fullPreview.disabled,false);assert.equal(h.dirty(),false);
    preview.click();assert.deepEqual(h.effectEvents,[]);
    fullPreview.click();assert.deepEqual(h.effectEvents,['confetti']);assert.equal(h.dirty(),false);
    normal.value='sparkle';normal.dispatchEvent({type:'change'});assert.equal(preview.disabled,false);
    preview.click();assert.deepEqual(h.effectEvents,['confetti','stop','sparkle']);
    normal.value='petal';normal.dispatchEvent({type:'change'});
    preview.click();assert.deepEqual(h.effectEvents,['confetti','stop','sparkle','stop','petal']);
    normal.value='firework';normal.dispatchEvent({type:'change'});
    preview.click();assert.deepEqual(h.effectEvents,['confetti','stop','sparkle','stop','petal','stop','firework']);
    assert.equal(h.dirty(),true);assert.equal(h.entries.notifyConfig,h.initialNotifyConfig);
    h.get('notify-cancel').click();assert.equal(h.effectEvents.at(-1),'stop');
    h.run('NotifySettingsModal.open()');assert.equal(normal.value,'none');assert.equal(preview.disabled,true);
});
test('effect selections save independently, pass through closed panels and keep normal sounds',()=>{
    const h=setup(undefined,undefined,{notifyConfig:{completeSound:true,fullCompleteSound:false}});
    h.get('complete-effect-type').value='confetti';h.get('full-complete-effect-type').value='none';
    h.get('notify-save-btn').click();
    const saved=JSON.parse(h.entries.notifyConfig);
    assert.equal(saved.completeEffectType,'confetti');assert.equal(saved.fullCompleteEffectType,'none');
    assert.equal(saved.completeSound,true);assert.equal(saved.fullCompleteSound,false);
    assert.equal(h.effectEvents.at(-1),'stop');
    h.run('NotifySettingsModal.open()');
    assert.equal(h.get('complete-effect-type').value,'confetti');
    assert.equal(h.get('full-complete-effect-type').value,'none');
    assert.equal(h.get('btn-preview-full-complete-effect').disabled,true);assert.equal(h.dirty(),false);
});

const defaultColors={main:'blue',complete:'light-blue',warning:'red',mode:'light'};
const mixedColors={main:'pink',complete:'lime',warning:'gray',mode:'light'};
const roleEntries=config=>Object.entries(config).filter(([role])=>role!=='mode');
const shownColors=h=>({main:h.root.attributes['data-theme-main'],complete:h.root.attributes['data-theme-complete'],warning:h.root.attributes['data-theme-warning'],mode:h.root.attributes['data-color-mode']});
const savedColors=h=>JSON.parse(h.run('JSON.stringify(TodoStore.colorConfig)'));
const changeMode=(h,mode)=>{const select=h.get('theme-mode-select');select.value=mode;select.dispatchEvent({type:'change'})};
test('color settings: five swatches per role, current selection and section order',()=>{
 const h=setup(undefined,undefined,{keys:[...allKeys,'colorSettings','dataManagement'],colorConfig:mixedColors});
 const palettes=JSON.parse(h.run('JSON.stringify(ColorSettings.palettes)'));
 for(const [role,choices] of Object.entries(palettes)){
  assert.equal(Object.keys(choices).length,5);
  for(const id of Object.keys(choices))assert.equal(h.get('theme-'+role+'-'+id).getAttribute('aria-pressed'),String(mixedColors[role]===id));
 }
 expanded(h,'colorSettings',false);
 const html=fs.readFileSync(require('node:path').resolve(__dirname,'../docs/index.html'),'utf8');
 assert.ok(html.indexOf('id="settings-section-taskCompletion-toggle"')<html.indexOf('id="settings-section-colorSettings-toggle"'));
 assert.ok(html.indexOf('id="settings-section-colorSettings-toggle"')<html.indexOf('id="settings-section-dataManagement-toggle"'));
});
test('color settings: usage descriptions are visible and associated with each color group, including fixed-color note',()=>{
 const html=fs.readFileSync(require('node:path').resolve(__dirname,'../docs/index.html'),'utf8');
 const css=fs.readFileSync(require('node:path').resolve(__dirname,'../docs/css/modal.css'),'utf8');
 for(const [role,desc] of Object.entries({main:'タイトル・設定ボタン・アイコンなど',complete:'完了ボタン・完了時刻・エフェクトなど',warning:'時間超過・確認が必要な予定など'})){
  assert.ok(html.includes('id="theme-'+role+'-description">'+desc+'</div>'));
  const describedBy='theme-'+role+'-description'+(role==='warning'?' theme-warning-note':'');
  assert.ok(html.includes('id="theme-'+role+'-choices" role="group" aria-labelledby="theme-'+role+'-label" aria-describedby="'+describedBy+'"'));
 }
 assert.match(html,/id="theme-warning-note">※ 削除・エラー・システム通知・スキップは固定色<\/p>/);
 assert.match(css,/\.theme-role-heading\s*\{[^}]*flex-wrap: wrap;/);
 assert.match(css,/@media \(max-width: 600px\) \{\s*\.theme-role-heading \{[^}]*flex-direction: column;/);
});
test('color settings: live preview without persistence, cancel and explicit confirmation save',()=>{
 const h=setup(undefined,undefined,{colorConfig:defaultColors});
 for(const [role,id] of roleEntries(mixedColors)) h.get('theme-'+role+'-'+id).click();
 assert.equal(h.dirty(),true);
 assert.deepEqual(JSON.parse(h.entries.colorConfig),defaultColors);
 assert.deepEqual(shownColors(h),mixedColors);assert.deepEqual(savedColors(h),defaultColors);
 h.get('notify-cancel').click();assert.deepEqual(shownColors(h),defaultColors);h.run('NotifySettingsModal.open()');
 assert.equal(h.dirty(),false);
 for(const [role,id] of roleEntries(defaultColors))assert.equal(h.get('theme-'+role+'-'+id).getAttribute('aria-pressed'),'true');
 h.get('theme-main-pink').click();h.get('theme-complete-lime').click();h.get('theme-warning-gray').click();
 h.run('ModalManager.requestClose("notify-settings-modal")');h.get('save-confirm-save').click();
 assert.deepEqual(JSON.parse(h.entries.colorConfig),mixedColors);
 assert.deepEqual(h.root.attributes,{'data-color-mode':'light','data-theme-main':'pink','data-theme-complete':'lime','data-theme-warning':'gray'});
 assert.equal(Object.hasOwn(JSON.parse(h.entries.notifyConfig),'colorConfig'),false);
 h.run('NotifySettingsModal.open()');assert.equal(h.dirty(),false);
});
test('favicon: main preview, cancel, discard, save and non-main changes',()=>{
 const h=setup(undefined,undefined,{colorConfig:mixedColors});
 const link=h.get('app-favicon'),href=()=>link.getAttribute('href');
 assert.equal(href(),'images/favicon-pink.png');
 h.get('theme-main-purple').click();assert.equal(href(),'images/favicon-pink.png');
 h.get('notify-cancel').click();assert.equal(href(),'images/favicon-pink.png');
 h.run('NotifySettingsModal.open()');h.get('theme-main-green').click();
 h.run('ModalManager.requestClose("notify-settings-modal")');h.get('save-confirm-cancel').click();
 assert.equal(href(),'images/favicon-pink.png');
 h.run('ModalManager.requestClose("notify-settings-modal")');h.get('save-confirm-discard').click();
 assert.equal(href(),'images/favicon-pink.png');
 h.run('NotifySettingsModal.open()');h.get('theme-main-yellow').click();
 h.get('notify-save-btn').click();assert.equal(href(),'images/favicon-yellow.png');
 h.run('NotifySettingsModal.open()');changeMode(h,'system');h.get('theme-complete-light-blue').click();h.get('theme-warning-red').click();
 h.get('notify-save-btn').click();h.setOSDark(true);assert.equal(href(),'images/favicon-yellow.png');
 h.run('NotifySettingsModal.open()');h.get('theme-main-blue').click();
 h.run('ModalManager.requestClose("notify-settings-modal")');h.get('save-confirm-save').click();
 assert.equal(href(),'images/favicon.png');
});
test('color settings: dropdown previews mode, cancel and save preserve role presets',()=>{
 const h=setup(undefined,undefined,{colorConfig:mixedColors,keys:[...allKeys,'colorSettings']});
 assert.equal(h.get('theme-mode-select').value,'light');
 header(h,'colorSettings').click();changeMode(h,'dark');header(h,'colorSettings').click();
 assert.equal(h.dirty(),true);assert.deepEqual(JSON.parse(h.entries.colorConfig),mixedColors);
 assert.deepEqual(shownColors(h),{...mixedColors,mode:'dark'});assert.deepEqual(savedColors(h),mixedColors);
 h.get('notify-cancel').click();assert.deepEqual(shownColors(h),mixedColors);h.run('NotifySettingsModal.open()');
 assert.equal(h.get('theme-mode-select').value,'light');
 assert.equal(h.get('theme-main-pink').getAttribute('aria-pressed'),'true');
 changeMode(h,'dark');h.get('notify-save-btn').click();h.run('NotifySettingsModal.open()');
 assert.deepEqual(JSON.parse(h.entries.colorConfig),{...mixedColors,mode:'dark'});assert.equal(h.dirty(),false);
 assert.equal(h.root.attributes['data-color-mode'],'dark');
 assert.equal(h.get('theme-mode-select').value,'dark');
 for(const [role,id] of roleEntries(mixedColors))assert.equal(h.get('theme-'+role+'-'+id).getAttribute('aria-pressed'),'true');
 changeMode(h,'system');assert.equal(h.dirty(),true);changeMode(h,'dark');assert.equal(h.dirty(),false);
 const html=fs.readFileSync(require('node:path').resolve(__dirname,'../docs/index.html'),'utf8');
 assert.doesNotMatch(html,/theme-reset|初期配色に戻す/);
 assert.match(html,/<label[^>]*for="theme-mode-select">配色モード<\/label>/);
 assert.match(html,/<option value="light">ライトモード<\/option>[\s\S]*<option value="dark">ダークモード<\/option>[\s\S]*<option value="system">OSに追従させる<\/option>/);
 assert.ok(html.indexOf('id="theme-mode-select"')<html.indexOf('id="theme-main-choices"'));
});
test('color settings: unsaved confirmation keeps preview on return and restores on discard',()=>{
 const h=setup(undefined,undefined,{colorConfig:defaultColors});
 h.get('theme-complete-light-pink').click();changeMode(h,'dark');
 const draft={...defaultColors,complete:'light-pink',mode:'dark'};
 h.run('ModalManager.requestClose("notify-settings-modal")');
 assert.deepEqual(shownColors(h),draft);assert.equal(h.run('ModalManager.getTopModal().id'),'save-confirm-modal');
 h.get('save-confirm-cancel').click();
 assert.deepEqual(shownColors(h),draft);assert.ok(h.dirty());assert.deepEqual(savedColors(h),defaultColors);
 h.run('ModalManager.requestClose("notify-settings-modal")');h.get('save-confirm-discard').click();
 assert.deepEqual(shownColors(h),defaultColors);assert.deepEqual(JSON.parse(h.entries.colorConfig),defaultColors);
 assert.equal(h.run('ColorSettings.previewConfig'),null);
});
test('color settings: draft system follows OS, fixed draft ignores OS, and cancel resolves latest saved mode',()=>{
 const h=setup(undefined,undefined,{colorConfig:defaultColors});
 changeMode(h,'system');h.get('theme-main-pink').click();
 h.setOSDark(true);assert.deepEqual(shownColors(h),{...defaultColors,main:'pink',mode:'dark'});
 h.setOSDark(false);assert.deepEqual(shownColors(h),{...defaultColors,main:'pink'});
 assert.deepEqual(savedColors(h),defaultColors);assert.deepEqual(JSON.parse(h.entries.colorConfig),defaultColors);
 h.get('notify-save-btn').click();const system={...defaultColors,main:'pink',mode:'system'};
 assert.deepEqual(savedColors(h),system);assert.equal(h.run('ColorSettings.previewConfig'),null);
 h.run('NotifySettingsModal.open()');h.setOSDark(true);assert.equal(h.dirty(),false);assert.equal(shownColors(h).mode,'dark');
 changeMode(h,'light');h.get('theme-warning-gray').click();
 h.setOSDark(false);h.setOSDark(true);
 assert.deepEqual(shownColors(h),{...defaultColors,main:'pink',warning:'gray'});assert.deepEqual(savedColors(h),system);
 h.get('notify-cancel').click();assert.deepEqual(shownColors(h),{...defaultColors,main:'pink',mode:'dark'});
 h.setOSDark(false);assert.deepEqual(shownColors(h),{...defaultColors,main:'pink'});
});
test('color settings: end of a clean preview restores newly applied saved data',()=>{
 const h=setup(undefined,undefined,{colorConfig:defaultColors});
 assert.equal(h.dirty(),false);h.run('TodoStore.saveColorConfig({main:"green",complete:"light-yellow",warning:"beige",mode:"dark"});NotifySettingsModal.close()');
 const imported={main:'green',complete:'light-yellow',warning:'beige',mode:'dark'};
 assert.deepEqual(shownColors(h),imported);assert.deepEqual(savedColors(h),imported);assert.equal(h.run('ColorSettings.previewConfig'),null);
 h.run('NotifySettingsModal.open()');assert.equal(h.dirty(),false);assert.equal(h.get('theme-mode-select').value,'dark');
});
console.log(count+' settings test groups passed');
