const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const legacyNotification=mode=>({useDefault:mode==='default',...Object.fromEntries(['start','end'].map(event=>[event,{inheritMethods:mode==='default',methods:mode==='default'?null:{inApp:mode==='all'||mode===event,sound:mode==='all'||mode===event},sound:'default'}]))});
const ids = ['todo-modal','day-copy-modal','delete-modal','full-complete-modal','all-full-complete-modal','notify-settings-modal','save-confirm-modal','weekly-edit-modal','schedule-skip-modal'];
let count = 0;
function test(name, fn) { fn(); count++; console.log('PASS', name); }
function setup({x=0,y=600,innerWidth=1280,clientWidth=1265}={}) {
    const nodes=new Map(), scrolls=[], props=new Map(), timers=[], listeners=new Map();
    let hit=null;
    let active=null;
    function get(id) {
        if(!nodes.has(id)) {
            const attrs=new Map(), classes=new Set(ids.includes(id)?['modal-overlay']:[]);
            const node={id, attrs, inert:false, isConnected:true, value:'', checked:false, style:{
                display:ids.includes(id)?'none':'',zIndex:'',
                removeProperty(k){if(k==='z-index')this.zIndex=''}
            },dataset:{},scrollTop:0,tagName:'DIV',
            classList:{contains:k=>classes.has(k),add:k=>classes.add(k),remove:k=>classes.delete(k),toggle(k,v){if(v??!classes.has(k))classes.add(k);else classes.delete(k)}},
            setAttribute(k,v){attrs.set(k,v)},removeAttribute(k){attrs.delete(k)},
            matches(sel){return sel.split(', ').some(s=>s.toUpperCase()===this.tagName)},
            contains(other){return this===other||!!other?.parent&&this.contains(other.parent)},
            closest(sel){if(sel==='.time-picker-block')return this.wheelBlock??null;return this.inert&&sel==='[inert]'?this:this.parent?.closest(sel)??null},
            querySelector(sel){if(sel==='.modal-header h3')return get(id+'-heading');if(ids.includes(id)&&['.modal-content','.modal-body'].includes(sel))return get(id+sel);return null},
            focus(){if(!this.closest('[inert]'))active=this},
            dispatchEvent(e){this['on'+e.type]?.(e)},addEventListener(){},
            scrollTo(o){this.scrollTop=o.top}
            };
            nodes.set(id,node);
        }
        return nodes.get(id);
    }
    const main=get('main'), header=get('header'), toast=get('toast-container'), script=get('script');
    script.tagName='SCRIPT';
    const button=get('opener');button.parent=header;button.focus();
    const overlays=ids.map(get);
    for(const suffix of ["title","cancel","discard","save","detail"])get("save-confirm-"+suffix).parent=get(ids[6]);
    const form=get('input-todo-name');form.parent=get('todo-modal');
    const startBlock=get('start-block'),endBlock=get('end-block');
    for(const prefix of ['start','end'])for(const unit of ['hour','min']){
        const el=get(prefix+'-'+unit);el.wheelBlock=prefix==='start'?startBlock:endBlock;el.scrollTop=80;
    }
    for(const id of ['delete-modal-info','delete-modal-question','delete-modal-note','delete-confirm','delete-cancel','todo-error-msg','todo-future-date-group','input-future-date','todo-scheduled-date-group','todo-time-picker-group','todo-has-time-group','task-type-group','notify-override-group','past-todo-note','modal-title','input-todo-scheduled-date','carry-over-group','input-is-carry-over','input-has-time','input-task-type','todo-notify-default','todo-notify-details','btn-preview-full-complete'])get(id);
    for(const event of ['start','end']){for(const suffix of ['group','inherit','in-app','sound-enabled','sound','empty'])get('todo-notify-'+event+'-'+suffix);get('todo-preview-'+event);}
    const dayButtons=Array.from({length:7},(_,i)=>{const b=get('day-'+i);b.dataset.idx=String(i);b.parent=get('day-copy-modal');return b});
    const root=get('root');root.clientWidth=clientWidth;root.style={setProperty:(k,v)=>props.set(k,v),removeProperty:k=>props.delete(k)};
    const win={scrollX:x,scrollY:y,innerWidth,scrollTo(o){scrolls.push({...o});this.scrollX=o.left;this.scrollY=o.top}};
    const data=Array.from({length:7},()=>[]);
    data[1].push({id:'seed',name:'seed',start:'08:00',end:'09:00',hasTime:true,taskType:'check'});
    let saves=0,updates=0;
    const document={addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(fn)},elementFromPoint(){return hit},documentElement:root,body:{children:[header,main,...overlays,toast,script]},getElementById:id=>nodes.get(id)??null,querySelector:s=>s==='.time-picker-block:first-child'?startBlock:endBlock,get activeElement(){return active},querySelectorAll:s=>s==='#copy-day-buttons .day-btn'?dayButtons:[]};
    const stored={weeklyTodo:JSON.stringify(data)};
    let clock='2026-12-07T12:00:00+09:00';
    class FakeDate extends Date {constructor(...args){super(...(args.length?args:[clock]))}static now(){return new FakeDate().getTime()}}
    const ctx=vm.createContext({document,window:win,Date:FakeDate,localStorage:{getItem:k=>stored[k]??null,setItem(k,v){stored[k]=v;saves++}},TodoNotifier:{clearTodoNotifications(){},resetNotification(){}},App:{currentContext:{},updateView(){updates++},scheduleNextTick(){}},Event:class{constructor(type){this.type=type}},setTimeout:(fn)=>timers.push(fn)});
    const run=s=>vm.runInContext(s,ctx);
    run(fs.readFileSync(__dirname+'/../docs/script/effectDefinitions.js','utf8'));
    run(fs.readFileSync(__dirname+'/../docs/script/soundDefinitions.js','utf8'));
    run(fs.readFileSync(__dirname+'/../docs/script/colorSettings.js','utf8'));
    run(fs.readFileSync(__dirname+'/../docs/script/store.js','utf8'));
    saves=0;
    run(fs.readFileSync(__dirname+'/../docs/script/choiceMenu.js','utf8'));
    run(fs.readFileSync(__dirname+'/../docs/script/modalManager.js','utf8'));
    run(fs.readFileSync(__dirname+'/../docs/script/dialogs.js','utf8'));
    run(fs.readFileSync(__dirname+'/../docs/script/todoModal.js','utf8'));
    const open=id=>run(`ModalManager.open('${id}')`),close=id=>run(`ModalManager.close('${id}')`);
    const top=()=>run('ModalManager.getTopModal()?.id ?? null'), stack=()=>JSON.parse(run('JSON.stringify(ModalManager.stack.map(e=>e.modal.id))'));
    run(fs.readFileSync(__dirname+'/../docs/script/taskManager.js','utf8'));
    run('TodoModal.bindUIEvents()');
    const dirty=id=>run(`ModalManager.hasUnsavedChanges(${id?JSON.stringify(id):''})`);
    const flush=()=>{while(timers.length)timers.shift()()};
    const locked=()=>root.classList.contains('modal-scroll-locked');
    function emit(type,target,overrides={}) {
        const event={target,button:0,isPrimary:true,pointerId:1,clientX:12,clientY:12,detail:1,
            defaultPrevented:false,stopped:false,
            preventDefault(){this.defaultPrevented=true},stopPropagation(){this.stopped=true},
            ...overrides};
        hit=overrides.hit??target;
        for(const fn of listeners.get(type)??[])fn(event);
        return event;
    }
    function tap(target,overrides={}) {
        emit('pointerdown',target,overrides);emit('pointerup',target,overrides);return emit('click',target,overrides);
    }
    return {advance:value=>{clock=value},dirty,flush,emit,tap,listeners,get,open,close,top,stack,locked,run,props,scrolls,win,active:()=>active,button,header,main,toast,script,form,dayButtons,data:run('TodoStore.data'),saves:()=>saves,updates:()=>updates,timers};
}
test('initial closed state leaves page unchanged',()=>{const h=setup();assert.equal(h.top(),null);assert.equal(h.locked(),false);assert.equal(h.main.inert,false);assert.equal(h.scrolls.length,0)});
test('all registered modals independently lock, focus, close and restore',()=>{for(const id of ids){const h=setup();assert.equal(h.open(id),true);assert.equal(h.top(),id);assert.equal(h.get(id).style.display,'flex');assert.equal(h.get(id).style.zIndex,'1000');assert.equal(h.get(id).attrs.get('role'),'dialog');assert.equal(h.get(id).attrs.get('aria-modal'),'true');assert.equal(h.get(id).inert,false);assert.ok(h.locked());assert.ok(h.main.inert&&h.header.inert&&!h.toast.inert);assert.ok(!h.script.inert);assert.equal(h.active(),h.get(id));assert.equal(h.close(id),true);assert.equal(h.get(id).style.display,'none');assert.equal(h.get(id).style.zIndex,'');assert.ok(!h.get(id).attrs.has('aria-modal'));assert.equal(h.top(),null);assert.ok(!h.locked());assert.equal(h.main.inert,false);assert.equal(h.active(),h.button);assert.deepEqual(h.scrolls,[{left:0,top:600,behavior:'instant'}])}});
test('opening DOM order backwards still stacks correctly and preserves underlying input and scroll',()=>{const h=setup(),a=ids[5],b=ids[2];h.open(a);h.get(a).value='unsaved';h.get(a).scrollTop=123;h.get(a).focus();h.open(b);assert.deepEqual(h.stack(),[a,b]);assert.equal(h.get(a).style.display,'flex');assert.equal(h.get(a).style.zIndex,'1000');assert.equal(h.get(b).style.zIndex,'1001');assert.equal(h.get(a).inert,true);assert.equal(h.get(b).inert,false);assert.ok(!h.get(a).attrs.has('aria-modal'));h.get(a).focus();assert.equal(h.active(),h.get(b));h.close(b);assert.equal(h.get(a).inert,false);assert.equal(h.get(a).value,'unsaved');assert.equal(h.get(a).scrollTop,123);assert.equal(h.get(a).attrs.get('aria-modal'),'true');assert.equal(h.active(),h.get(a));assert.equal(h.scrolls.length,0);h.close(a);assert.equal(h.scrolls.length,1)});
test('3 layers and non-top close update z-order without releasing lock or stealing focus',()=>{const h=setup();h.open(ids[0]);h.form.focus();h.open(ids[1]);h.open(ids[2]);h.close(ids[1]);assert.deepEqual(h.stack(),[ids[0],ids[2]]);assert.equal(h.get(ids[2]).style.zIndex,'1001');assert.equal(h.active(),h.get(ids[2]));h.close(ids[2]);assert.equal(h.active(),h.form);assert.ok(h.locked());h.close(ids[0]);assert.equal(h.active(),h.button);assert.equal(h.scrolls.length,1)});
test('closing bottom before top restores original trigger',()=>{const h=setup();h.open(ids[0]);h.form.focus();h.open(ids[2]);h.close(ids[0]);assert.ok(h.locked());assert.equal(h.get(ids[2]).style.zIndex,'1000');h.close(ids[2]);assert.equal(h.active(),h.button);assert.equal(h.scrolls.length,1)});
test('invalid ID, non-modal element, and duplicate open/close are harmless',()=>{const h=setup();assert.equal(h.open('missing'),false);assert.equal(h.open('main'),false);assert.equal(h.close(ids[0]),false);h.open(ids[0]);assert.equal(h.open(ids[0]),true);h.open(ids[2]);assert.equal(h.open(ids[0]),false);assert.deepEqual(h.stack(),[ids[0],ids[2]]);h.close(ids[2]);h.close(ids[2]);assert.deepEqual(h.stack(),[ids[0]]);h.close(ids[0]);assert.equal(h.scrolls.length,1)});
test('first lock captures original x/y and scrollbar width, no relock on nested opens',()=>{const h=setup({x:8,y:1234,clientWidth:1263});h.open(ids[0]);assert.equal(h.props.get('--modal-scroll-top'),'-1234px');assert.equal(h.props.get('--modal-scroll-left'),'-8px');assert.equal(h.props.get('--modal-scrollbar-width'),'17px');h.win.scrollX=0;h.win.scrollY=0;h.open(ids[2]);h.close(ids[0]);assert.equal(h.props.get('--modal-scroll-top'),'-1234px');h.close(ids[2]);assert.deepEqual(h.scrolls,[{left:8,top:1234,behavior:'instant'}]);assert.equal(h.props.size,0);h.win.scrollY=222;h.open(ids[1]);h.close(ids[1]);assert.equal(h.scrolls[1].top,222)});
test('mobile scrollbar width zero and pre-existing inert retained',()=>{const h=setup({innerWidth:390,clientWidth:390});h.toast.inert=true;h.open(ids[0]);assert.equal(h.props.get('--modal-scrollbar-width'),'0px');h.close(ids[0]);assert.equal(h.toast.inert,true);assert.equal(h.main.inert,false)});
test('delayed Todo autofocus cannot steal focus from confirmation or closed editor',()=>{const h=setup();h.open(ids[0]);h.run('TodoModal.focusName()');h.open(ids[2]);h.timers.shift()();assert.equal(h.active(),h.get(ids[2]));h.close(ids[2]);h.run('TodoModal.focusName()');h.close(ids[0]);h.timers.shift()();assert.equal(h.active(),h.button)});
test('delayed Todo autofocus still focuses input when editor topmost',()=>{const h=setup();h.open(ids[0]);h.run('TodoModal.focusName()');h.timers.shift()();assert.equal(h.active(),h.form)});
test('delayed Todo autofocus never steals focus after a user selects another field',()=>{const h=setup();h.open(ids[0]);h.run('TodoModal.focusName()');const selected=h.get('choice-option');selected.parent=h.get(ids[0]);selected.focus();h.timers.shift()();assert.equal(h.active(),selected)});
test('stale Todo autofocus cannot run in a reopened editing session',()=>{const h=setup();h.open(ids[0]);h.run('TodoModal.focusName()');h.close(ids[0]);h.open(ids[0]);h.run('TodoModal.focusName()');h.timers.shift()();assert.equal(h.active(),h.get(ids[0]));h.timers.shift()();assert.equal(h.active(),h.form)});
test('all 3 confirmation dialogs: cancel never executes callback, confirm executes once before close',()=>{for(const [name,id,prefix] of [['DeleteModal','delete-modal','delete'],['FullCompleteModal','full-complete-modal','full-complete'],['AllFullCompleteModal','all-full-complete-modal','all-full-complete']]){const h=setup();let confirmed=0;h.get(id+'-info');h.get(prefix+'-confirm');h.get(prefix+'-cancel');h.run('let count=0;let topAtConfirm=null;');h.open(ids[5]);for(const action of ['cancel','confirm']){h.run(`${name}.open('test',()=>{count++;topAtConfirm=ModalManager.getTopModal().id})`);assert.equal(h.top(),id);assert.equal(h.get(id+'-info').textContent,'test');h.get(prefix+'-'+action).onclick();assert.equal(h.top(),ids[5]);assert.ok(h.locked());assert.equal(h.run('count'),action==='cancel'?0:1);}assert.equal(h.run('topAtConfirm'),id);h.close(ids[5]);assert.equal(h.scrolls.length,1)}});
test('weekday dialog keeps selection and original cancel/save semantics',()=>{const h=setup();h.get('copy-cancel');h.get('copy-save');h.run('DayCopyModal.init();DayCopyModal.open(1,"seed")');assert.equal(h.top(),ids[1]);assert.equal(h.dayButtons[1].classList.contains('active'),true);h.dayButtons[3].onclick();h.get('copy-cancel').onclick();assert.equal(h.top(),null);assert.equal(h.data[3].length,0);assert.equal(h.saves(),0);h.run('DayCopyModal.open(1,"seed")');assert.equal(h.dayButtons[3].classList.contains('active'),false);h.dayButtons[3].onclick();h.get('copy-save').onclick();assert.equal(h.data[3].length,1);assert.equal(h.data[3][0].name,'seed');assert.equal(h.saves(),1);assert.equal(h.updates(),1);assert.equal(h.top(),null)});

test('all registered modals close on mouse or touch backdrop, consume click and release lock',()=>{
    for(const id of ids)for(const pointerType of ['mouse','touch','pen']){
        const h=setup();h.open(id);const e=h.tap(h.get(id),{pointerType});
        assert.equal(h.top(),null);assert.ok(e.defaultPrevented&&e.stopped);assert.equal(h.scrolls.length,1);
    }
});
test('clicking inner content or buttons never dismisses',()=>{
    const h=setup();h.open(ids[0]);h.tap(h.form);assert.equal(h.top(),ids[0]);assert.equal(h.scrolls.length,0);
});
test('backdrop first dismisses a shared choice menu without requesting modal close',()=>{
    const h=setup();h.open(ids[0]);
    h.run("var choiceCloseCount=0;ChoiceMenu.active={trigger:document.getElementById('input-todo-name')};ChoiceMenu.close=function(){if(!this.active)return false;this.active=null;choiceCloseCount++;return true}");
    assert.equal(h.run("ChoiceMenu.isOpenIn(ModalManager.getTopModal())"),true);
    h.tap(h.get(ids[0]));assert.equal(h.run('choiceCloseCount'),1);assert.equal(h.top(),ids[0]);assert.ok(h.locked());
    h.tap(h.get(ids[0]));assert.equal(h.top(),null);assert.equal(h.run('choiceCloseCount'),1);
});
test('drag from content onto backdrop, or from backdrop onto content, does not dismiss',()=>{
    const h=setup();h.open(ids[0]);const modal=h.get(ids[0]);
    h.emit('pointerdown',h.form);h.emit('pointerup',modal);h.emit('click',modal);assert.equal(h.top(),ids[0]);
    h.emit('pointerdown',modal);h.emit('pointerup',h.form);h.emit('click',modal);assert.equal(h.top(),ids[0]);
    h.emit('pointerdown',modal,{pointerType:'touch'});h.emit('pointerup',modal,{hit:h.form,pointerType:'touch'});h.emit('click',modal);assert.equal(h.top(),ids[0]);
});
test('swipe, a drag that returns, cancel and missing pointerup do not dismiss',()=>{
    const h=setup();h.open(ids[0]);const modal=h.get(ids[0]);
    h.emit('pointerdown',modal);h.emit('pointermove',modal,{clientY:50});h.emit('pointerup',modal);h.emit('click',modal);assert.equal(h.top(),ids[0]);
    h.emit('pointerdown',modal);h.emit('pointerup',modal,{clientX:70});h.emit('click',modal);assert.equal(h.top(),ids[0]);
    h.emit('pointerdown',modal);h.emit('pointercancel',modal);h.emit('pointerup',modal);h.emit('click',modal);assert.equal(h.top(),ids[0]);
    h.emit('pointerdown',modal);h.emit('click',modal);assert.equal(h.top(),ids[0]);
    h.emit('pointerdown',modal);h.emit('pointerup',modal,{clientX:17,clientY:15});h.emit('click',modal);assert.equal(h.top(),null);
});
test('right click, nonprimary, second finger, mismatched pointer and synthetic click do not dismiss',()=>{
    const h=setup();h.open(ids[0]);const modal=h.get(ids[0]);
    h.tap(modal,{button:2});h.tap(modal,{isPrimary:false});h.tap(modal,{detail:0});
    h.emit('pointerdown',modal);h.emit('pointerdown',modal,{isPrimary:false,pointerId:2});h.emit('pointerup',modal);h.emit('click',modal);
    h.emit('pointerdown',modal);h.emit('pointerup',modal,{pointerId:3});h.emit('click',modal);
    assert.equal(h.top(),ids[0]);h.tap(modal);assert.equal(h.top(),null);
});
test('only top modal dismissed by backdrop; underlying remains locked and preserved',()=>{
    const h=setup();h.open(ids[5]);h.get(ids[5]).value='unsaved';h.open(ids[2]);h.tap(h.get(ids[5]));assert.equal(h.top(),ids[2]);
    h.tap(h.get(ids[2]));assert.equal(h.top(),ids[5]);assert.equal(h.get(ids[5]).value,'unsaved');assert.ok(h.locked());assert.equal(h.scrolls.length,0);
    h.tap(h.get(ids[5]));assert.equal(h.top(),null);assert.equal(h.scrolls.length,1);
});
test('modal stack changes invalidate pointer sequence, even if same modal reopens',()=>{
    const h=setup();h.open(ids[0]);const modal=h.get(ids[0]);h.emit('pointerdown',modal);
    h.open(ids[2]);h.close(ids[2]);h.emit('pointerup',modal);h.emit('click',modal);assert.equal(h.top(),ids[0]);
    h.emit('pointerdown',modal);h.emit('pointerup',modal);h.close(ids[0]);h.open(ids[0]);h.emit('click',modal);assert.equal(h.top(),ids[0]);
});
test('Escape closes only top and repeat cannot dismiss underlying layer',()=>{
    const h=setup();h.open(ids[5]);h.open(ids[2]);const e=h.emit('keydown',h.get(ids[2]),{key:'Escape'});assert.ok(e.defaultPrevented&&e.stopped);
    assert.equal(h.top(),ids[5]);assert.ok(h.locked());h.emit('keydown',h.get(ids[5]),{key:'Escape',repeat:true});assert.equal(h.top(),ids[5]);
    h.emit('keydown',h.get(ids[5]),{key:'Escape'});assert.equal(h.top(),null);assert.equal(h.scrolls.length,1);
    assert.equal(h.emit('keydown',h.main,{key:'Escape'}).defaultPrevented,false);
});
test('Escape during IME composition, consumed key, and other keys are ignored',()=>{
    const h=setup();h.open(ids[0]);
    for(const options of [{key:'Escape',isComposing:true},{key:'Escape',keyCode:229},{key:'Escape',defaultPrevented:true},{key:'Enter'},{key:'Tab'}])h.emit('keydown',h.form,options);
    assert.equal(h.top(),ids[0]);h.emit('keydown',h.form,{key:'Escape'});assert.equal(h.top(),null);
});
test('requestClose is top-only, default top and no modal are safe',()=>{
    const h=setup();assert.equal(h.run('ModalManager.requestClose()'),false);h.open(ids[0]);h.open(ids[2]);
    assert.equal(h.run('ModalManager.requestClose("todo-modal")'),false);assert.equal(h.top(),ids[2]);assert.equal(h.run('ModalManager.requestClose()'),true);assert.equal(h.top(),ids[0]);
});
test('listener registration only once across reopen and repeated init',()=>{
    const h=setup();for(const id of ids){h.open(id);h.close(id)}h.run('ModalManager.init()');
    assert.equal(h.listeners.size,6);for(const list of h.listeners.values())assert.equal(list.length,1);
});
test('all confirm dialogs dismiss on backdrop or Escape without executing destructive callback',()=>{
    for(const [name,id,prefix] of [['DeleteModal','delete-modal','delete'],['FullCompleteModal','full-complete-modal','full-complete'],['AllFullCompleteModal','all-full-complete-modal','all-full-complete']]){
        const h=setup();h.get(id+'-info');h.get(prefix+'-confirm');h.get(prefix+'-cancel');h.run('let confirms=0');
        h.run(`${name}.open('test',()=>confirms++)`);h.tap(h.get(id));assert.equal(h.top(),null);
        h.run(`${name}.open('test',()=>confirms++)`);h.emit('keydown',h.get(id),{key:'Escape'});assert.equal(h.top(),null);assert.equal(h.run('confirms'),0);
        h.run(`${name}.open('test',()=>confirms++)`);h.get(prefix+'-confirm').onclick();assert.equal(h.run('confirms'),1);
    }
});
test('backdrop and Esc route through requestClose, explicit cancel and save bypass it',()=>{
    const h=setup();h.get('copy-cancel');h.get('copy-save');h.run('DayCopyModal.init();let requests=[];ModalManager.requestClose=function(id){requests.push(id);return false}');h.run('DayCopyModal.open(1,"seed")');
    h.tap(h.get(ids[1]));h.emit('keydown',h.get(ids[1]),{key:'Escape'});
    assert.equal(h.run('requests.length'),2);assert.equal(h.top(),ids[1]);h.get('copy-cancel').onclick();assert.equal(h.run('requests.length'),2);assert.equal(h.top(),null);h.run('DayCopyModal.open(1,"seed")');h.get('copy-save').onclick();assert.equal(h.run('requests.length'),2);assert.equal(h.top(),null);
});

test('untracked confirm and closed or unknown modal report clean',()=>{
    const h=setup();assert.equal(h.dirty(),false);h.open(ids[2]);assert.equal(h.dirty(),false);assert.equal(h.dirty('unknown'),false);h.close(ids[2]);
    assert.equal(h.run('ModalManager.captureSnapshot("missing",()=>({x:1}))'),false);
});
test('snapshot data stored by value, isolated per stack entry and discarded on close',()=>{
    const h=setup();h.open(ids[0]);h.run('let state={arr:[1,2]};ModalManager.captureSnapshot("todo-modal",()=>state)');assert.equal(h.dirty(),false);
    h.run('state.arr[0]=3');assert.equal(h.dirty(),true);h.open(ids[5]);h.run('let settings={x:1};ModalManager.captureSnapshot("notify-settings-modal",()=>settings)');
    assert.equal(h.dirty(),false);assert.equal(h.dirty(ids[0]),true);h.close(ids[5]);assert.equal(h.dirty(ids[5]),false);assert.equal(h.dirty(),true);
    h.run('state.arr[0]=1');assert.equal(h.dirty(),false);h.close(ids[0]);assert.equal(h.dirty(ids[0]),false);h.open(ids[0]);assert.equal(h.dirty(),false);
});
test('weekday snapshot catches changes, restoring clean and recaptures on reopen',()=>{
    const h=setup();h.get('copy-cancel');h.get('copy-save');h.run('DayCopyModal.init();DayCopyModal.open(1,"seed")');assert.equal(h.dirty(),false);
    h.dayButtons[3].onclick();assert.equal(h.dirty(),true);h.dayButtons[3].onclick();assert.equal(h.dirty(),false);
    h.dayButtons[1].onclick();assert.equal(h.dirty(),true);h.get('copy-cancel').onclick();assert.equal(h.top(),null);assert.equal(h.dirty(ids[1]),false);
    h.run('DayCopyModal.open(1,"seed")');assert.equal(h.dirty(),false);assert.equal(h.saves(),0);
});
const formChange=(h,id,value)=>{h.get(id).value=value;h.get(id).dispatchEvent({type:'change'})};
const snapshot=h=>JSON.parse(h.run('JSON.stringify(TodoModal.getSnapshot())'));
test('new todo baseline uses initial planned times before and after async wheel initialization',()=>{
    const h=setup();h.run('TodoModal.open(null)');assert.equal(h.dirty(),false);assert.deepEqual(snapshot(h),{name:'',start:'09:00',end:'10:00',hasTime:true,taskType:'duration',isCarryOver:false,notifyOverride:legacyNotification('default')});
    h.flush();assert.equal(h.dirty(),false);assert.equal(h.get('start-hour').scrollTop,360);assert.equal(h.get('end-hour').scrollTop,400);
});
test('each editable Todo field detects changes; reverting all fields clears dirty',()=>{
    const h=setup();h.run('TodoModal.open(null)');h.flush();
    h.form.value='text';assert.equal(h.dirty(),true);h.form.value='';assert.equal(h.dirty(),false);
    h.get('start-min').scrollTop=200;assert.equal(h.dirty(),true);h.get('start-min').scrollTop=0;assert.equal(h.dirty(),false);
    h.get('end-hour').scrollTop=440;assert.equal(h.dirty(),true);h.get('end-hour').scrollTop=400;assert.equal(h.dirty(),false);
    formChange(h,'input-task-type','check');assert.equal(h.dirty(),true);h.get('input-is-carry-over').checked=true;assert.equal(h.dirty(),true);
    formChange(h,'input-task-type','duration');assert.equal(h.dirty(),false);
    h.run('TodoModal.loadNotificationSettings("none")');assert.equal(h.dirty(),true);h.run('TodoModal.loadNotificationSettings()');assert.equal(h.dirty(),false);
});
test('start-only task ignores hidden end time but detects name/start/carry/notification',()=>{
    const h=setup();h.run('TodoStore.dailyData=[{id:"short",name:"short",start:"07:30",end:"23:59",hasTime:false,taskType:"check",isCarryOver:false,notifyOverride:"default"}];TodoModal.open(null,"short")');
    assert.equal(h.dirty(),false);assert.equal(snapshot(h).end,'23:59');h.flush();assert.equal(h.dirty(),false);h.get('end-hour').scrollTop=480;assert.equal(h.dirty(),false);
    h.get('start-min').scrollTop=0;assert.equal(h.dirty(),true);h.get('start-min').scrollTop=1200;assert.equal(h.dirty(),false);
    h.get('input-is-carry-over').checked=true;assert.equal(h.dirty(),true);h.get('input-is-carry-over').checked=false;assert.equal(h.dirty(),false);
    formChange(h,'input-has-time','true');assert.equal(h.dirty(),true);formChange(h,'input-has-time','false');assert.equal(h.dirty(),false);h.flush();assert.equal(h.dirty(),false);
});
test('past edit and revert only compare name and carry, ignoring hidden fields/date',()=>{
    const h=setup();h.run('TodoStore.currentData.todos=[{id:"past",name:"past",scheduledDate:"2026-12-06",isCarryOver:true}];App.currentContext={isCurrentEdit:true};TodoModal.open(null,"past")');
    assert.deepEqual(snapshot(h),{name:'past',isCarryOver:true});assert.equal(h.dirty(),false);h.get('start-hour').scrollTop=1000;h.run('TodoModal.loadNotificationSettings("none")');h.get('input-todo-scheduled-date').value='2020/01/01';assert.equal(h.dirty(),false);
    h.get('input-is-carry-over').checked=false;assert.equal(h.dirty(),true);h.get('input-is-carry-over').checked=true;assert.equal(h.dirty(),false);
    h.form.value='new';assert.equal(h.dirty(),true);h.close(ids[0]);h.run('App.currentContext={isRevert:true};TodoModal.open(null,"past",{isRevert:true})');assert.equal(h.dirty(),false);assert.equal(h.form.value,'past');
});
test('normal edit, locked start and new session recapture fresh baseline; old wheel callbacks cannot override',()=>{
    const h=setup();h.run('TodoModal.open(null,null,{startTime:"14:15",isStartLocked:true})');assert.equal(snapshot(h).start,'14:15');assert.equal(h.dirty(),false);
    const oldCallbacks=h.timers.splice(0);h.close(ids[0]);h.run('TodoModal.open(null,null,{startTime:"16:45",isStartLocked:true})');assert.equal(snapshot(h).start,'16:45');
    for(const fn of oldCallbacks)fn();assert.equal(snapshot(h).start,'16:45');assert.equal(h.dirty(),false);h.flush();assert.equal(snapshot(h).end,'17:45');assert.equal(h.dirty(),false);
    h.close(ids[0]);h.run('TodoModal.open(1,"seed")');assert.equal(snapshot(h).start,"08:00");assert.equal(h.dirty(),false);h.flush();assert.equal(h.dirty(),false);
});
test('dirty Todo discard closes without storing',()=>{
    const h=setup();h.run('TodoModal.open(null)');h.form.value='unsaved';assert.equal(h.dirty(),true);
    h.run('ModalManager.requestClose("todo-modal")');assert.equal(h.top(),ids[6]);h.get('save-confirm-discard').onclick();assert.equal(h.top(),null);assert.equal(h.dirty(ids[0]),false);h.run('TodoModal.open(null)');assert.equal(h.form.value,'');assert.equal(h.dirty(),false);
});

test('clean editor or restored values close directly',()=>{
    const h=setup();h.run('TodoModal.open(null)');h.form.value='test';h.form.value='';h.tap(h.get(ids[0]));assert.equal(h.top(),null);
    h.run('TodoModal.open(null)');h.emit('keydown',h.form,{key:'Escape'});assert.equal(h.top(),null);
});
test('dirty editor cancel by button, Esc, backdrop preserves scroll, snapshot, input and lock',()=>{
    const h=setup();h.run('TodoModal.open(null)');h.flush();h.form.value='test';h.form.focus();h.get(ids[0]).scrollTop=120;
    for(const how of ['button','esc','backdrop']){
        h.tap(h.get(ids[0]));assert.deepEqual(h.stack(),[ids[0],ids[6]]);assert.equal(h.get(ids[0]).inert,true);assert.equal(h.active(),h.get('save-confirm-cancel'));
        const stale=h.get('save-confirm-save').onclick;
        if(how==='button')h.get('save-confirm-cancel').onclick();else if(how==='esc')h.emit('keydown',h.get(ids[6]),{key:'Escape'});else h.tap(h.get(ids[6]));
        assert.equal(h.top(),ids[0]);assert.equal(h.form.value,'test');assert.equal(h.get(ids[0]).scrollTop,120);assert.equal(h.dirty(),true);assert.equal(h.active(),h.form);assert.ok(h.locked());assert.equal(h.get('save-confirm-save').onclick,null);stale();assert.equal(h.top(),ids[0]);assert.equal(h.saves(),0);
    }
});
test('save confirmation delegates to actual weekday save exactly once',()=>{
    const h=setup();h.get('copy-cancel');h.get('copy-save');h.run('DayCopyModal.init();DayCopyModal.open(1,"seed")');h.dayButtons[3].onclick();h.tap(h.get(ids[1]));
    assert.equal(h.top(),ids[6]);assert.match(h.get('save-confirm-title').textContent,/曜日/);
    const save=h.get('save-confirm-save').onclick;save();save();assert.equal(h.top(),null);assert.equal(h.data[3].length,1);assert.equal(h.saves(),1);assert.equal(h.updates(),1);
});
test('invalid Todo time returns to editor; real past Todo save retains original date',()=>{
    const h=setup();h.run('TodoModal.open(null)');h.flush();h.form.value='name';h.get('end-hour').scrollTop=320;
    h.emit('keydown',h.form,{key:'Escape'});h.get('save-confirm-save').onclick();
    assert.equal(h.top(),ids[0]);assert.equal(h.get('todo-error-msg').style.display,'block');assert.equal(h.form.value,'name');assert.equal(h.saves(),0);assert.ok(h.dirty());
    h.close(ids[0]);h.run('TodoStore.currentData.todos=[{id:"past",name:"past",scheduledDate:"2026-12-06",isCarryOver:true}];App.currentContext={todoId:"past",isCurrentEdit:true};TodoModal.open(null,"past")');
    h.form.value='edited';h.tap(h.get(ids[0]));assert.match(h.get('save-confirm-title').textContent,/過去/);
    h.get('save-confirm-save').onclick();assert.equal(h.top(),null);assert.equal(h.run('TodoStore.currentData.todos[0].name'),'edited');assert.equal(h.run('TodoStore.currentData.todos[0].scheduledDate'),'2026-12-06');assert.equal(h.saves(),1);
});
test('old editor identity prevents stale save after direct close and reopen',()=>{
    const h=setup();h.run('TodoModal.open(null)');h.form.value='changed';h.tap(h.get(ids[0]));
    const callback=h.get('save-confirm-save').onclick;h.close(ids[0]);h.close(ids[6]);h.run('TodoModal.open(null)');callback();
    assert.equal(h.top(),ids[0]);assert.equal(h.dirty(),false);assert.equal(h.saves(),0);
});
test('actual main.js cancel binding discards dirty Todo without confirmation',()=>{
 const h=setup();h.get('modal-cancel');const line=fs.readFileSync(__dirname+'/../docs/script/main.js','utf8').split(/\r?\n/).find(s=>s.includes("getElementById('modal-cancel').onclick"));
 h.run(line);h.run('TodoModal.open(null)');h.form.value='dirty';assert.ok(h.dirty());h.get('modal-cancel').onclick();assert.equal(h.top(),null);assert.equal(h.saves(),0);h.run('TodoModal.open(null)');assert.equal(h.form.value,'');assert.equal(h.dirty(),false);
});
test('toast clicks leave dirty editor and confirmation alone; gaps still act as backdrop',()=>{
 const h=setup();h.run('TodoModal.open(null)');h.form.value='dirty';const item=h.get('toast-1');item.parent=h.toast;const cross=h.get('toast-cross');cross.parent=item;
 assert.equal(h.toast.inert,false);h.tap(cross);assert.equal(h.top(),ids[0]);assert.ok(h.dirty());
 h.tap(h.get(ids[0]));assert.equal(h.top(),ids[6]);h.tap(item);assert.equal(h.top(),ids[6]);assert.equal(h.toast.inert,false);h.tap(h.get(ids[6]));assert.equal(h.top(),ids[0]);assert.ok(h.dirty());
});
test('toast removed between pointerdown and pointerup cannot close modal',()=>{
 const h=setup();h.open(ids[0]);const item=h.get('toast-1');item.parent=h.toast;h.emit('pointerdown',item);h.emit('pointerup',h.get(ids[0]));h.emit('click',h.get(ids[0]));assert.equal(h.top(),ids[0]);
});
test('toast arriving between backdrop press and release invalidates dismissal',()=>{
 const h=setup();h.open(ids[0]);const item=h.get('toast-1');item.parent=h.toast;h.emit('pointerdown',h.get(ids[0]));h.emit('pointerup',h.get(ids[0]),{hit:item});h.emit('click',h.get(ids[0]));assert.equal(h.top(),ids[0]);
});
console.log(count+' modal manager test groups passed');


test('fresh open resets both primary scroll containers of every modal',()=>{for(const id of ids){const h=setup(),body=h.get(id+'.modal-body'),content=h.get(id+'.modal-content');body.scrollTop=245;content.scrollTop=100;h.open(id);assert.equal(body.scrollTop,0);assert.equal(content.scrollTop,0);body.scrollTop=200;content.scrollTop=70;h.close(id);h.open(id);assert.equal(body.scrollTop,0);assert.equal(content.scrollTop,0);assert.equal(h.win.scrollY,600)}});
test('nested confirm reset only its own scroll; duplicate open and return preserve parent position',()=>{const h=setup(),a=ids[5],b=ids[6],body=h.get(a+'.modal-body'),content=h.get(a+'.modal-content');h.open(a);body.scrollTop=260;content.scrollTop=40;h.open(a);assert.equal(body.scrollTop,260);assert.equal(content.scrollTop,40);h.get(b+'.modal-body').scrollTop=99;h.get(b+'.modal-content').scrollTop=88;h.run('let changed=0;ModalManager.captureSnapshot("notify-settings-modal",()=>({changed}),{title:"設定画面を閉じますか？",onSave:()=>{}});changed=1;ModalManager.requestClose("notify-settings-modal")');assert.equal(h.top(),b);assert.equal(h.get(b+'.modal-body').scrollTop,0);assert.equal(h.get(b+'.modal-content').scrollTop,0);assert.equal(body.scrollTop,260);assert.equal(content.scrollTop,40);h.get('save-confirm-cancel').onclick();assert.equal(h.top(),a);assert.equal(body.scrollTop,260);assert.equal(content.scrollTop,40);assert.equal(h.dirty(),true);h.close(a);h.open(a);assert.equal(body.scrollTop,0);assert.equal(content.scrollTop,0)});
test('internal time wheels and page position are untouched by scroll reset',()=>{const h=setup({y:1234});const wheel=h.get('start-hour');wheel.scrollTop=320;h.get(ids[0]+'.modal-body').scrollTop=150;h.open(ids[0]);assert.equal(wheel.scrollTop,320);assert.equal(h.win.scrollY,1234);h.close(ids[0]);assert.equal(h.win.scrollY,1234)});
console.log('TOTAL with new scroll tests: '+count);

test('post-confirm callback follows successful modal close and background restoration',()=>{
 const h=setup({y:987});h.get('all-full-complete-modal-info');h.get('all-full-complete-cancel');h.get('all-full-complete-confirm');
 h.run('let events=[];AllFullCompleteModal.open("one",()=>{events.push(["confirm",ModalManager.getTopModal().id,document.documentElement.classList.contains("modal-scroll-locked")])},()=>{events.push(["after",ModalManager.getTopModal(),window.scrollY,document.documentElement.classList.contains("modal-scroll-locked")])})');
 h.get('all-full-complete-confirm').onclick();
 assert.deepEqual(JSON.parse(h.run('JSON.stringify(events)')),[['confirm','all-full-complete-modal',true],['after',null,987,false]]);
 assert.equal(h.scrolls.length,1);assert.equal(h.top(),null);
});
test('no post-confirm callback on cancel, Escape, backdrop or remaining parent modal',()=>{
 for(const action of ['cancel','escape','backdrop','nested']){
 const h=setup();h.get('all-full-complete-modal-info');h.get('all-full-complete-cancel');h.get('all-full-complete-confirm');
 if(action==='nested')h.open('notify-settings-modal');
 h.run('let calls=0;AllFullCompleteModal.open("one",()=>{},()=>calls++)');
 if(action==='cancel')h.get('all-full-complete-cancel').onclick();
 else if(action==='escape')h.emit('keydown',h.get('all-full-complete-modal'),{key:'Escape'});
 else if(action==='backdrop')h.tap(h.get('all-full-complete-modal'));
 else h.get('all-full-complete-confirm').onclick();
 assert.equal(h.run('calls'),0);
 }
});
console.log('STEP4 TOTAL: '+count);

test('future add defaults to today, unlocked start, date-only dirty detection and no leakage to normal form',()=>{
    const h=setup();h.run('App.currentContext={isFuture:true,isAdhoc:true,todoId:null};TodoModal.open(null)');
    assert.equal(h.get('input-future-date').value,'2026-12-07');
    assert.equal(h.get('input-future-date').min,'2026-12-07');
    assert.equal(h.get('todo-future-date-group').classList.contains('hidden'),false);
    assert.equal(h.get('start-block').classList.contains('locked'),false);
    assert.equal(snapshot(h).scheduledDate,'2026-12-07');assert.equal(h.dirty(),false);
    h.get('input-future-date').value='2026-12-20';assert.equal(h.dirty(),true);
    h.get('input-future-date').value='2026-12-07';assert.equal(h.dirty(),false);
    h.get('input-future-date').value='2026-12-20';h.run('ModalManager.requestClose("todo-modal")');
    assert.equal(h.top(),'save-confirm-modal');h.get('save-confirm-discard').onclick();assert.equal(h.top(),null);
    h.run('App.currentContext={};TodoModal.open(null,null,{isStartLocked:true})');
    assert.equal(h.get('todo-future-date-group').classList.contains('hidden'),true);
    assert.equal(h.get('start-block').classList.contains('locked'),true);
    assert.ok(!('scheduledDate' in snapshot(h)));assert.equal(h.dirty(),false);
});
test('future add recalculates the local date on each open, including after midnight',()=>{
    const h=setup();h.advance('2026-12-31T23:59:00+09:00');
    h.run('App.currentContext={todoId:null,isAdhoc:true,isFuture:true};TodoModal.open(null)');
    assert.equal(h.get('input-future-date').value,'2026-12-31');assert.equal(h.get('input-future-date').min,'2026-12-31');
    h.get('input-future-date').value='2027-01-03';h.run('TodoModal.close()');
    h.advance('2027-01-01T00:00:00+09:00');
    h.run('TodoModal.open(null)');
    assert.equal(h.get('input-future-date').value,'2027-01-01');assert.equal(h.get('input-future-date').min,'2027-01-01');
    assert.equal(snapshot(h).scheduledDate,'2027-01-01');assert.equal(h.dirty(),false);
    assert.equal(snapshot(h).start,'09:00');assert.equal(snapshot(h).end,'10:00');
});
test('future edit loads planned date and keeps all normal form fields, invalid date does not save',()=>{
    const h=setup();
    h.run('TodoStore.currentData.todos=[TaskFactory.create({id:"future",name:"予定",scheduledDate:"2026-12-30",start:"15:30",end:"16:00",taskType:"check",isAdhoc:true})];App.currentContext={todoId:"future",isAdhoc:true,isFuture:true};TodoModal.open(null,"future")');
    assert.equal(h.get('input-future-date').value,'2026-12-30');assert.equal(snapshot(h).start,'15:30');
    assert.equal(h.get('past-todo-note').classList.contains('hidden'),true);assert.equal(h.dirty(),false);
    h.get('input-future-date').value='2026-12-06';h.run('TaskManager.handleSave()');assert.equal(h.top(),'todo-modal');assert.equal(h.saves(),0);
    h.get('input-future-date').value='2027-01-03';h.run('TaskManager.handleSave()');
    assert.equal(h.top(),null);assert.equal(h.run('TodoStore.currentData.todos[0].id'),'future');
    assert.equal(h.run('TodoStore.currentData.todos[0].scheduledDate'),'2027-01-03');
});
test('future delete confirms date and time, cancel preserves record and confirm physically removes it',()=>{
    const h=setup();
    h.run('TodoStore.currentData.todos=[TaskFactory.create({id:"future",name:"予定",scheduledDate:"2026-12-10",start:"15:30",end:"16:00",taskType:"check",isAdhoc:true})];TaskManager.deleteFutureTodo("future")');
    assert.equal(h.top(),'delete-modal');
    assert.match(h.get('delete-modal-info').textContent,/2026\/12\/10.*15:30 ～ 16:00/);
    h.get('delete-cancel').onclick();
    assert.equal(h.top(),null);assert.equal(h.run('TodoStore.currentData.todos.length'),1);assert.equal(h.saves(),0);
    h.run('TaskManager.deleteFutureTodo("future")');h.get('delete-confirm').onclick();
    assert.equal(h.top(),null);assert.equal(h.run('TodoStore.currentData.todos.length'),0);assert.equal(h.saves(),1);
});
test('future modal accepts past, equal, and later starts when today duration end is later',()=>{
    for(const start of ['11:59','12:00','12:01']){
        const h=setup();h.run('App.currentContext={todoId:null,isAdhoc:true,isFuture:true};TodoModal.open(null)');
        assert.equal(h.get('input-future-date').value,'2026-12-07');
        h.run('TodoModal.setTime("start",'+JSON.stringify(start)+');TodoModal.setTime("end","13:00");TaskManager.handleSave()');
        assert.equal(h.top(),null);assert.equal(h.saves(),1);
        assert.equal(h.run('TodoStore.currentData.todos[0].scheduledDate'),'2026-12-07');assert.equal(h.run('TodoStore.currentData.todos[0].start'),start);
    }
});
test('date and time warnings share one header and retain priority, reset between validations and modal opens',()=>{
    const h=setup();h.run('App.currentContext={todoId:null,isAdhoc:true,isFuture:true};TodoModal.open(null)');
    const warning=h.get('todo-error-msg');
    h.get('input-future-date').value='2026-12-07';
    // 開始終了の前後関係を、時間経過タイプの終了時刻より先に警告する。
    h.run('TodoModal.setTime("start","12:00");TodoModal.setTime("end","11:00");TaskManager.handleSave()');
    assert.equal(warning.style.display,'block');assert.equal(warning.textContent,'終了時間は開始時間よりも後に設定する必要があります');assert.equal(h.saves(),0);
    h.run('TodoModal.setTime("start","10:00");TaskManager.handleSave()');
    assert.equal(warning.style.display,'block');assert.equal(warning.textContent,'自動完了タイプの終了時間は現在時刻より後に設定してください');assert.equal(h.saves(),0);
    // 日付が不正なら、時刻エラーより先に同じ領域で警告。
    for(const date of ['2026-12-06','']) {
        h.get('input-future-date').value=date;h.run('TaskManager.handleSave()');
        assert.equal(warning.style.display,'block');assert.equal(warning.textContent,'予定日は今日以降の日付を設定してください');assert.equal(h.saves(),0);
    }
    h.get('input-future-date').value='2026-12-07';h.run('TaskManager.handleSave()');
    assert.equal(warning.style.display,'block');assert.equal(warning.textContent,'自動完了タイプの終了時間は現在時刻より後に設定してください');
    h.run('TodoModal.close();App.currentContext={todoId:null,isAdhoc:true,isFuture:false};TodoModal.open(null)');
    assert.equal(warning.style.display,'none');assert.equal(warning.textContent,'');
    h.run('TodoModal.setTime("start","10:00");TodoModal.setTime("end","09:00");TaskManager.handleSave()');
    assert.equal(warning.textContent,'終了時間は開始時間よりも後に設定する必要があります');
    h.run('TodoModal.setTime("end","12:00");TaskManager.handleSave()');
    assert.equal(warning.textContent,'自動完了タイプの終了時間は現在時刻より後に設定してください');assert.equal(h.saves(),0);
    h.run('TodoModal.setTime("end","13:00");TaskManager.handleSave()');
    assert.equal(h.saves(),1);assert.equal(warning.style.display,'none');assert.equal(h.top(),null);
});
test('postponed schedule future editor shows fixed date, all time controls, and restores date picker for single reservations',()=>{
    for(const key of ['fromDailyId','fromWeeklyId']){
        const h=setup();h.run('TodoStore.currentData.todos=[TaskFactory.create({id:"source",name:"延期",scheduledDate:"2026-12-07",start:"15:00",end:"16:00",'+key+':"routine",isScheduleDetached:true})];App.currentContext={todoId:"source",isFuture:true,isAdhoc:false};TodoModal.open(null,"source")');
        assert.ok(h.get('todo-future-date-group').classList.contains('hidden'));
        assert.ok(!h.get('todo-scheduled-date-group').classList.contains('hidden'));
        assert.equal(h.get('input-todo-scheduled-date').value,'2026/12/07');
        assert.ok(h.get('past-todo-note').classList.contains('hidden'));assert.ok(!h.get('todo-time-picker-group').classList.contains('hidden'));
        assert.equal(h.get('start-block').classList.contains('locked'),false);assert.equal(h.dirty(),false);
        h.run('TodoModal.setTime("start","15:30");TaskManager.handleSave()');
        assert.equal(h.top(),null);assert.equal(h.run('TodoStore.currentData.todos[0].start'),'15:30');assert.equal(h.run('TodoStore.currentData.todos[0].'+key),'routine');
        h.run('App.currentContext={todoId:null,isFuture:true,isAdhoc:true};TodoModal.open(null)');
        assert.ok(!h.get('todo-future-date-group').classList.contains('hidden'));assert.ok(h.get('todo-scheduled-date-group').classList.contains('hidden'));
        assert.equal(h.get('input-future-date').value,'2026-12-07');assert.equal(h.dirty(),false);
    }
});
// 特定日を変更: 通常のTodoモーダルを再利用する。
function openOverride(h,daily=false){
    h.run('App.currentContext={todoId:null,dateOverride:{sourceKey:"'+(daily?'fromDailyId':'fromWeeklyId')+'",sourceId:"seed",dayIdx:'+(daily?'null':'1')+'}};TodoModal.open('+(daily?'null':'1')+')');
}
function selectOverrideDate(h,date){
    h.get('input-future-date').value=date;h.get('input-future-date').onchange();
}
test('date override modal loads nearest day and template, locks neither date nor start, saves only instance',()=>{
    for(const daily of [true,false]){
        const h=setup();
        if(daily)h.run('TodoStore.dailyData=[{...TodoStore.data[1][0]}];TodoStore.dailyActiveDays=[3]');
        openOverride(h,daily);
        assert.equal(h.get('modal-title').textContent,'特定日を変更');
        assert.equal(h.get('input-future-date').value,daily?'2026-12-09':'2026-12-07');
        assert.ok(!h.get('todo-future-date-group').classList.contains('hidden'));
        assert.ok(!h.get('start-block').classList.contains('locked'));
        assert.equal(snapshot(h).name,'seed');assert.equal(snapshot(h).start,'08:00');assert.equal(snapshot(h).end,'09:00');
        assert.equal(h.dirty(),false);
        selectOverrideDate(h,'2026-12-14');
        if(daily){assert.match(h.get('todo-error-msg').textContent,/適用曜日/);h.run('TaskManager.handleSave()');assert.equal(h.saves(),0);selectOverrideDate(h,'2026-12-16');}
        h.run('TodoModal.setTime("start","15:00");TodoModal.setTime("end","16:00");TaskManager.handleSave()');
        assert.equal(h.top(),null);
        assert.equal(h.run('TodoStore.currentData.todos[0].isDateOverride'),true);
        assert.equal(h.run('TodoStore.currentData.todos[0].scheduledDate'),daily?'2026-12-16':'2026-12-14');
        assert.equal(h.run('TodoStore.data[1][0].start'),'08:00');
        h.run('App.currentContext={isFuture:true,todoId:null};TodoModal.open(null)');
        assert.equal(h.get('modal-title').textContent,'未来のTodoに追加');
        assert.equal(h.get('input-future-date').value,'2026-12-07');
    }
});
test('date switch loads existing override, protects dirty inputs on cancel and discard, restores normal confirmation labels',()=>{
    const h=setup();
    h.run('TodoStore.currentData.todos=[TaskFactory.create({id:"override",fromWeeklyId:"seed",scheduledDate:"2026-12-14",name:"変更済み",start:"15:00",end:"16:00",isDateOverride:true,isScheduleDetached:true})]');
    openOverride(h);
    h.get('input-todo-name').value='編集中';
    selectOverrideDate(h,'2026-12-14');
    assert.equal(h.top(),'save-confirm-modal');assert.equal(h.get('save-confirm-save').style.display,'none');
    assert.equal(h.get('input-future-date').value,'2026-12-07');
    h.get('save-confirm-cancel').onclick();assert.equal(h.top(),'todo-modal');assert.equal(snapshot(h).name,'編集中');
    selectOverrideDate(h,'2026-12-14');h.get('save-confirm-discard').onclick();
    assert.equal(h.top(),'todo-modal');assert.equal(snapshot(h).name,'変更済み');assert.equal(snapshot(h).start,'15:00');
    assert.equal(h.get('input-future-date').value,'2026-12-14');assert.equal(h.dirty(),true);
    h.run('ModalManager.requestClose("todo-modal")');
    assert.equal(h.get('save-confirm-save').style.display,'');assert.equal(h.get('save-confirm-discard').textContent,'保存せずに閉じる');
    h.get('save-confirm-cancel').onclick();h.run('TaskManager.handleSave()');
    assert.equal(h.run('TodoStore.currentData.todos.length'),1);assert.equal(h.run('TodoStore.currentData.todos[0].id'),'override');
});
test('date override shows completed error immediately and on save; invalid date does not overwrite input',()=>{
    const h=setup();
    h.run('TodoStore.currentData.todos=[TaskFactory.create({id:"done",fromWeeklyId:"seed",scheduledDate:"2026-12-07",isCompleted:true})]');
    openOverride(h);assert.match(h.get('todo-error-msg').textContent,/完了済みの予定は変更できません/);
    h.run('TaskManager.handleSave()');assert.equal(h.top(),'todo-modal');assert.equal(h.saves(),0);
    selectOverrideDate(h,'2026-12-06');assert.match(h.get('todo-error-msg').textContent,/今日以降/);
    selectOverrideDate(h,'2026-12-14');assert.equal(h.get('todo-error-msg').style.display,'none');
    h.advance('2026-12-15T00:00:00+09:00');h.run('TaskManager.handleSave()');
    assert.equal(h.top(),'todo-modal');assert.equal(h.saves(),0);assert.match(h.get('todo-error-msg').textContent,/今日以降/);
});
test('deleted override loads original template and explicit save makes a new ID',()=>{
    const h=setup();
    h.run('TodoStore.currentData.todos=[TaskFactory.create({id:"removed",fromWeeklyId:"seed",scheduledDate:"2026-12-07",name:"削除前",start:"15:00",end:"16:00",isDateOverride:true,isScheduleDetached:true,isDeleted:true})]');
    openOverride(h);assert.equal(snapshot(h).name,'seed');
    h.run('TaskManager.handleSave()');
    assert.equal(h.top(),null);assert.notEqual(h.run('TodoStore.currentData.todos[0].id'),'removed');
    assert.equal(h.run('TodoStore.currentData.todos[0].isDeleted'),false);
});
test('date override delete confirms restoration only when source applies and resets wording next time',()=>{
    const h=setup();
    h.run('TodoStore.currentData.todos=[TaskFactory.create({id:"override",fromWeeklyId:"seed",scheduledDate:"2026-12-14",name:"変更済み",start:"15:00",end:"16:00",isDateOverride:true,isScheduleDetached:true})];TaskManager.deleteFutureTodo("override")');
    assert.equal(h.top(),'delete-modal');assert.equal(h.get('delete-modal-question').textContent,'変更した予定を削除しますか？');
    assert.ok(!h.get('delete-modal-note').classList.contains('hidden'));
    h.get('delete-cancel').onclick();assert.equal(h.run('TodoStore.currentData.todos.length'),1);assert.equal(h.saves(),0);
    h.run('TaskManager.deleteFutureTodo("override")');h.get('delete-confirm').onclick();
    assert.equal(h.run('TodoStore.currentData.todos.length'),0);assert.equal(h.saves(),1);
    h.run('TodoStore.currentData.todos=[TaskFactory.create({id:"orphan",fromWeeklyId:"missing",scheduledDate:"2026-12-14",isDateOverride:true,isScheduleDetached:true})];TaskManager.deleteFutureTodo("orphan")');
    assert.equal(h.get('delete-modal-question').textContent,'本当にこのTodoを削除しますか？');assert.ok(h.get('delete-modal-note').classList.contains('hidden'));
    h.get('delete-confirm').onclick();assert.equal(h.run('TodoStore.currentData.todos.length'),0);
});
test('no daily applicable weekdays: blank date, clear warning and no save',()=>{
    const h=setup();h.run('TodoStore.dailyData=[TodoStore.data[1][0]];TodoStore.dailyActiveDays=[]');
    openOverride(h,true);assert.equal(h.get('input-future-date').value,'');
    assert.match(h.get('todo-error-msg').textContent,/適用曜日が設定されていません/);
    h.run('TaskManager.handleSave()');assert.equal(h.top(),'todo-modal');assert.equal(h.saves(),0);
});
console.log('WITH FUTURE MODAL TOTAL: '+count);

test('callbacks awaiting all modals close run once after background scroll restoration',()=>{
    const h=setup();h.open(ids[0]);h.open(ids[2]);
    h.run('let after=[];ModalManager.whenAllClosed(()=>after.push([ModalManager.getTopModal(),document.documentElement.classList.contains("modal-scroll-locked"),window.scrollY]))');
    h.close(ids[2]);assert.equal(h.run('after.length'),0);
    h.close(ids[0]);assert.equal(h.run('after.length'),1);
    assert.equal(h.run('after[0][0]'),null);assert.equal(h.run('after[0][1]'),false);
    h.run('ModalManager.whenAllClosed(()=>after.push("immediate"))');assert.equal(h.run('after[1]'),'immediate');
});

function setupSkipModal(){
    const h=setup();for(const id of ['skip-start-date','skip-end-date','skip-task-name','skip-task-time','skip-error','skip-reset','skip-cancel','skip-save'])h.get(id);
    h.run('TodoStore.currentData.date=new Date().toDateString();const skipRef={sourceKey:"fromWeeklyId",sourceId:"seed",dayIdx:1}');
    return h;
}
test('skip modal starts empty, validates date pair, cancel preserves and save/reopen/reset update period',()=>{
    const h=setupSkipModal();h.run('ScheduleSkipModal.open(skipRef)');assert.equal(h.top(),'schedule-skip-modal');
    assert.equal(h.get('skip-start-date').value,'');assert.equal(h.get('skip-end-date').value,'');assert.equal(h.get('skip-reset').disabled,true);
    h.get('skip-start-date').value='2026-12-07';h.get('skip-start-date').oninput();h.get('skip-save').onclick();
    assert.ok(h.get('skip-error').textContent);assert.equal(h.top(),'schedule-skip-modal');assert.equal(h.saves(),0);
    h.get('skip-end-date').value='2026-12-07';h.get('skip-end-date').oninput();h.get('skip-cancel').onclick();assert.equal(h.saves(),0);
    h.run('ScheduleSkipModal.open(skipRef)');h.get('skip-start-date').value=h.get('skip-end-date').value='2026-12-07';h.get('skip-save').onclick();assert.equal(h.top(),null);assert.equal(h.run('TodoStore.data[1][0].skipPeriod.startDate'),'2026-12-07');
    h.run('ScheduleSkipModal.open(skipRef)');assert.equal(h.get('skip-start-date').value,'2026-12-07');assert.equal(h.get('skip-end-date').value,'2026-12-07');h.get('skip-reset').onclick();assert.equal(h.dirty('schedule-skip-modal'),true);h.get('skip-save').onclick();assert.equal(h.run('TodoStore.data[1][0].skipPeriod'),undefined);
});
test('skip modal unsaved Escape confirmation, discard, save validation and stale source protection',()=>{
    const h=setupSkipModal();h.run('ScheduleSkipModal.open(skipRef)');h.get('skip-start-date').value='2026-12-08';h.get('skip-end-date').value='2026-12-07';
    h.run('ModalManager.requestClose("schedule-skip-modal")');assert.equal(h.top(),'save-confirm-modal');h.get('save-confirm-save').onclick();assert.equal(h.top(),'schedule-skip-modal');assert.match(h.get('skip-error').textContent,/終了日/);
    h.run('ModalManager.requestClose("schedule-skip-modal")');h.get('save-confirm-discard').onclick();assert.equal(h.top(),null);
    h.run('ScheduleSkipModal.open(skipRef);TodoStore.data[1]=[]');h.get('skip-save').onclick();assert.match(h.get('skip-error').textContent,/見つかりません/);assert.equal(h.top(),'schedule-skip-modal');
});

test('new notification editor starts inherited; first unlink copies effective globals, subsequent toggles retain custom values',()=>{
 const h=setup();h.run('TodoStore.notifyConfig.startNotify=false;TodoStore.notifyConfig.endInApp=false;TodoModal.open(null)');
 const get=id=>h.get('todo-notify-'+id),change=(id,v)=>{get(id).checked=v;get(id).dispatchEvent({type:'change'})};
 assert.equal(get('default').checked,true);assert.equal(get('details').classList.contains('hidden'),true);
 change('default',false);assert.equal(get('start-inherit').checked,true);
 assert.equal(get('start-in-app').checked,false);assert.equal(get('start-sound-enabled').checked,false);
 assert.equal(get('start-sound').disabled,false);
 change('start-inherit',false);assert.equal(get('start-sound').disabled,true);
 change('start-sound-enabled',true);assert.equal(get('start-sound').disabled,false);
 get('start-sound').value='piano3';get('start-sound').dispatchEvent({type:'change'});
 change('start-inherit',true);assert.equal(get('start-sound-enabled').checked,false);
 change('start-inherit',false);assert.equal(get('start-sound-enabled').checked,true);
 assert.equal(get('start-sound').value,'piano3');
 change('default',true);change('default',false);assert.equal(get('start-sound-enabled').checked,true);
 assert.equal(get('end-in-app').checked,false);assert.equal(get('end-sound-enabled').checked,true);
 assert.equal(h.dirty(),true);
});
test('individual sound preview follows saved default even with global notification OFF and explicit sound overrides',()=>{
 const h=setup();h.run('var played=[];globalThis.SoundManager={playPreview:id=>played.push(id)};TodoStore.notifyConfig.startNotify=false;TodoStore.notifyConfig.startSound="piano2";TodoModal.open(null)');
 h.get('todo-notify-default').checked=false;h.get('todo-notify-default').dispatchEvent({type:'change'});
 h.get('todo-preview-start').onclick();
 h.get('todo-notify-start-sound').value='game4';h.get('todo-notify-start-sound').dispatchEvent({type:'change'});h.get('todo-preview-start').onclick();
 assert.deepEqual(JSON.parse(h.run('JSON.stringify(played)')),['piano2','game4']);
 const before=snapshot(h).notifyOverride;
 h.get('input-has-time').value='false';h.get('input-has-time').dispatchEvent({type:'change'});
 assert.equal(h.get('todo-notify-end-group').classList.contains('hidden'),true);
 h.get('input-has-time').value='true';h.get('input-has-time').dispatchEvent({type:'change'});
 assert.equal(h.get('todo-notify-end-group').classList.contains('hidden'),false);
 assert.deepEqual(snapshot(h).notifyOverride,before);
});

// 時間設定・完了方法の一時退避は、保存対象のスナップショットや別のTodoに漏らさない。
test('time mode toggle restores actual scrolled end and previous auto completion method',()=>{
    const h=setup();h.run('TodoModal.open(null)');h.flush();
    h.get('end-hour').scrollTop=11*40;h.get('end-min').scrollTop=30*40;
    assert.equal(snapshot(h).end,'11:30');
    formChange(h,'input-has-time','false');
    assert.equal(snapshot(h).end,'23:59');assert.equal(snapshot(h).taskType,'check');
    assert.equal(h.get('input-task-type').disabled,true);
    h.get('input-is-carry-over').checked=true;
    formChange(h,'input-has-time','true');
    assert.equal(snapshot(h).end,'11:30');assert.equal(snapshot(h).taskType,'duration');
    assert.equal(snapshot(h).isCarryOver,false);assert.equal(h.get('input-task-type').disabled,false);
    h.flush();assert.equal(snapshot(h).end,'11:30');
    formChange(h,'input-task-type','check');assert.equal(snapshot(h).isCarryOver,true);
});
test('rapid mode toggles preserve pending end time and check carry-over, including dirty detection',()=>{
    const h=setup();h.run('TodoModal.open(null)');h.flush();
    assert.equal(h.dirty(),false);
    h.run('TodoModal.setTime("end","10:00")');
    formChange(h,'input-has-time','false');formChange(h,'input-has-time','true');formChange(h,'input-has-time','false');formChange(h,'input-has-time','true');
    assert.equal(snapshot(h).end,'10:00');assert.equal(h.dirty(),false);
    h.flush();assert.equal(h.dirty(),false);
    formChange(h,'input-task-type','check');h.get('input-is-carry-over').checked=true;
    formChange(h,'input-task-type','duration');assert.equal(snapshot(h).isCarryOver,false);
    formChange(h,'input-task-type','check');assert.equal(snapshot(h).isCarryOver,true);
    formChange(h,'input-has-time','false');formChange(h,'input-has-time','true');h.flush();
    assert.equal(snapshot(h).taskType,'check');assert.equal(snapshot(h).isCarryOver,true);
});
test('time draft resets on editing another task and new modal; start-only save remains normalized',()=>{
    const h=setup();h.run('TodoModal.open(null)');h.flush();
    h.run('TodoModal.setTime("end","17:50")');formChange(h,'input-has-time','false');h.get('input-is-carry-over').checked=true;
    h.close('todo-modal');h.run('TodoModal.open(1,"seed")');h.flush();
    assert.equal(snapshot(h).end,'09:00');assert.equal(snapshot(h).taskType,'check');assert.equal(snapshot(h).isCarryOver,false);
    formChange(h,'input-has-time','false');h.close('todo-modal');
    h.run('TodoModal.open(null)');h.flush();assert.equal(snapshot(h).end,'10:00');assert.equal(snapshot(h).taskType,'duration');assert.equal(snapshot(h).isCarryOver,false);
    h.form.value='開始のみ';formChange(h,'input-has-time','false');h.get('input-is-carry-over').checked=true;
    h.run('App.currentContext={isDaily:true,todoId:null};TaskManager.handleSave()');
    const saved=JSON.parse(h.run('JSON.stringify(TodoStore.dailyData[0])'));
    assert.equal(saved.end,'23:59');assert.equal(saved.taskType,'check');assert.equal(saved.isCarryOver,true);assert.equal(saved.hasTime,false);
});
test('date override date change resets hidden draft to new source settings',()=>{
    const h=setup();
    h.run('TodoStore.dailyData=[TaskFactory.create({id:"daily-draft",name:"予定",start:"09:00",end:"10:00",taskType:"duration"})];App.currentContext={dateOverride:{sourceKey:"fromDailyId",sourceId:"daily-draft",dayIdx:null}};TodoModal.open(null)');h.flush();
    h.run('TodoModal.setTime("end","18:30")');formChange(h,'input-has-time','false');
    const date=h.get('input-future-date');date.value='2026-12-08';date.dispatchEvent({type:'change'});
    assert.equal(h.top(),'save-confirm-modal');h.get('save-confirm-discard').onclick();h.flush();
    assert.equal(snapshot(h).scheduledDate,'2026-12-08');assert.equal(snapshot(h).end,'10:00');assert.equal(snapshot(h).taskType,'duration');
    const afterDateChange=snapshot(h),dirtyAfterDateChange=h.dirty();
    formChange(h,'input-has-time','false');formChange(h,'input-has-time','true');h.flush();
    assert.deepEqual(snapshot(h),afterDateChange);assert.equal(h.dirty(),dirtyAfterDateChange);
});
