const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const legacyNotification=mode=>({useDefault:mode==='default',...Object.fromEntries(['start','end'].map(event=>[event,{inheritMethods:mode==='default',methods:mode==='default'?null:{inApp:mode==='all'||mode===event,sound:mode==='all'||mode===event},sound:'default'}]))});
const ids = ['todo-modal','day-copy-modal','delete-modal','full-complete-modal','all-full-complete-modal','notify-settings-modal','save-confirm-modal','weekly-edit-modal'];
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
    for(const id of ['todo-error-msg','todo-future-date-group','input-future-date','todo-scheduled-date-group','todo-time-picker-group','todo-has-time-group','task-type-group','notify-override-group','past-todo-note','modal-title','input-todo-scheduled-date','carry-over-group','input-is-carry-over','input-has-time','input-task-type','todo-notify-default','todo-notify-details','btn-preview-full-complete'])get(id);
    for(const event of ['start','end']){for(const suffix of ['group','inherit','in-app','sound-enabled','sound','empty'])get('todo-notify-'+event+'-'+suffix);get('todo-preview-'+event);}
    const dayButtons=Array.from({length:7},(_,i)=>{const b=get('day-'+i);b.dataset.idx=String(i);b.parent=get('day-copy-modal');return b});
    const batchButtons=Array.from({length:7},(_,i)=>{const b=get('batch-'+i);b.dataset.idx=String(i);b.parent=get('weekly-edit-modal');return b});
    for(const id of ['weekly-edit-cancel','weekly-edit-source-only','weekly-edit-save'])get(id).parent=get('weekly-edit-modal');
    const root=get('root');root.clientWidth=clientWidth;root.style={setProperty:(k,v)=>props.set(k,v),removeProperty:k=>props.delete(k)};
    const win={scrollX:x,scrollY:y,innerWidth,scrollTo(o){scrolls.push({...o});this.scrollX=o.left;this.scrollY=o.top}};
    const data=Array.from({length:7},()=>[]);
    const base={id:'seed',name:'seed',start:'08:00',end:'09:00',hasTime:true,taskType:'check',isCarryOver:true,notifyOverride:'start'};
    data[1].push(base);
    data[3].push({...base,id:'wed',notifyOverride:'none',isCarryOver:false});
    data[5].push({...base,id:'fri'});
    data[4].push({...base,id:'other',name:'other'});
    const stored={weeklyTodo:JSON.stringify(Object.fromEntries(data.map((v,i)=>[i,v])))};
    let saves=0,updates=0;
    const document={addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(fn)},elementFromPoint(){return hit},documentElement:root,body:{children:[header,main,...overlays,toast,script]},getElementById:id=>nodes.get(id)??null,querySelector:s=>s==='.time-picker-block:first-child'?startBlock:endBlock,get activeElement(){return active},querySelectorAll:s=>s==='#copy-day-buttons .day-btn'?dayButtons:s==='#weekly-edit-days .day-btn'?batchButtons:[]};
    document.title='TodoScheduler';
    const ctx=vm.createContext({document,window:win,localStorage:{getItem:k=>stored[k]??null,setItem(k,v){stored[k]=v;saves++}},Event:class{constructor(type){this.type=type}},setTimeout:(fn)=>timers.push(fn),clearTimeout(){},TodoNotifier:{clearTodoNotifications(){},resetNotification(){}}});
    const run=s=>vm.runInContext(s,ctx);
    for(const f of ['../docs/script/effectDefinitions.js','../docs/script/soundDefinitions.js','../docs/script/colorSettings.js','../docs/script/store.js','../docs/script/modalManager.js','../docs/script/dialogs.js','../docs/script/todoModal.js','../docs/script/taskManager.js','../docs/script/choiceMenu.js','../docs/script/checkButtonInteraction.js','../docs/script/main.js']){
        let code=fs.readFileSync(__dirname+'/'+f,'utf8');
        if(f.endsWith('/main.js'))code=code.replace(/App.init\(\);\s*$/,'');
        run(code);
    }
    run('App.updateView=()=>{};TodoModal.bindUIEvents()');
    const open=id=>run(`ModalManager.open('${id}')`),close=id=>run(`ModalManager.close('${id}')`);
    const top=()=>run('ModalManager.getTopModal()?.id ?? null'), stack=()=>JSON.parse(run('JSON.stringify(ModalManager.stack.map(e=>e.modal.id))'));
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
    return {dirty,flush,emit,tap,listeners,get,open,close,top,stack,locked,run,props,scrolls,win,active:()=>active,button,header,main,toast,script,form,dayButtons,batchButtons,stored,data,saves:()=>saves,updates:()=>updates,timers};
}
function edit(h,day=1,id='seed'){h.run('App.editTodo('+day+','+JSON.stringify(id)+')');h.flush();}
function openConfirm(h,name='edited'){h.form.value=name;h.run('TaskManager.handleSave()');assert.equal(h.top(),'weekly-edit-modal')}
function weekly(h){return JSON.parse(h.run('JSON.stringify(TodoStore.data)'))}
function selected(h){return h.batchButtons.filter(b=>b.classList.contains('active')).map(b=>Number(b.dataset.idx))}
test('initial selection uses captured matches and locks source; no save on opening',()=>{
    const h=setup();edit(h);
    const before=weekly(h),n=h.saves();
    openConfirm(h);assert.deepEqual(selected(h),[1,3,5]);assert.equal(h.batchButtons[1].disabled,true);
    assert.equal(h.batchButtons[1].attrs.get('aria-pressed'),'true');
    assert.equal(h.active(),h.get('weekly-edit-cancel'));assert.equal(h.get('todo-modal').inert,true);
    h.batchButtons[1].onclick();assert.deepEqual(selected(h),[1,3,5]);assert.deepEqual(weekly(h),before);assert.equal(h.saves(),n);
});
for(const action of ['cancel','esc','backdrop']){
    test(action+' returns to same editor with draft intact and no writes',()=>{
        const h=setup();edit(h);const before=weekly(h),n=h.saves();
        openConfirm(h);h.batchButtons[3].onclick();
        const stale=h.get('weekly-edit-save').onclick;
        if(action==='cancel')h.get('weekly-edit-cancel').onclick();
        if(action==='esc')h.emit('keydown',h.get('weekly-edit-modal'),{key:'Escape'});
        if(action==='backdrop')h.tap(h.get('weekly-edit-modal'));
        assert.equal(h.top(),'todo-modal');assert.equal(h.form.value,'edited');assert.equal(h.get('todo-modal').inert,false);
        assert.ok(h.locked());assert.deepEqual(weekly(h),before);assert.equal(h.saves(),n);
        stale();assert.equal(h.saves(),n);h.run('TaskManager.handleSave()');assert.deepEqual(selected(h),[1,3,5]);
    });
}
test('selected existing and selected new updated; excluded day is not deleted; source saved; duplicate confirm ignored',()=>{
    const h=setup();edit(h);const before=weekly(h),n=h.saves();
    openConfirm(h);h.batchButtons[5].onclick();h.batchButtons[4].onclick();
    const action=h.get('weekly-edit-save').onclick;action();
    assert.equal(h.top(),null);assert.ok(!h.locked());
    const after=weekly(h);
    assert.equal(after[1][0].name,'edited');assert.equal(after[1][0].id,'seed');
    assert.equal(after[3][0].name,'edited');assert.equal(after[3][0].id,'wed');assert.deepEqual(after[3][0].notifyOverride, legacyNotification('none'));assert.equal(after[3][0].isCarryOver,false);
    assert.deepEqual(after[5],before[5]);assert.deepEqual(after[4][0],before[4][0]);
    assert.equal(after[4].length,2);assert.equal(after[4][1].name,'edited');assert.deepEqual(after[4][1].notifyOverride, legacyNotification('start'));assert.equal(after[4][1].isCarryOver,true);
    assert.notEqual(after[4][1].id,'seed');const saved=h.saves();assert.ok(saved>n);action();assert.equal(h.saves(),saved);
});
test('apply none saves source only, no sibling mutation',()=>{
    const h=setup();edit(h);const before=weekly(h);openConfirm(h);h.get('weekly-edit-source-only').onclick();
    const after=weekly(h);assert.equal(h.top(),null);assert.equal(after[1][0].name,'edited');for(const i of [0,2,3,4,5,6])assert.deepEqual(after[i],before[i]);
});
test('no other match or no actual changes saves directly',()=>{
    const h=setup();edit(h,4,'other');h.form.value='new name';h.run('TaskManager.handleSave()');assert.equal(h.top(),null);assert.equal(weekly(h)[4][0].name,'new name');
    edit(h,3,'wed');h.run('TaskManager.handleSave()');assert.equal(h.top(),null);
});
test('closing dirty editor via save confirmation opens weekly confirmation, then cancel returns to draft',()=>{
    const h=setup();edit(h);h.form.value='new';h.emit('keydown',h.get('todo-modal'),{key:'Escape'});
    assert.equal(h.top(),'save-confirm-modal');h.get('save-confirm-save').onclick();assert.equal(h.top(),'weekly-edit-modal');
    h.get('weekly-edit-cancel').onclick();assert.equal(h.top(),'todo-modal');assert.equal(h.form.value,'new');assert.equal(weekly(h)[1][0].name,'seed');
    h.run('TaskManager.handleSave()');h.get('weekly-edit-save').onclick();assert.equal(h.top(),null);assert.equal(weekly(h)[5][0].name,'new');
});
test('invalid time range never opens weekly confirmation',()=>{
    const h=setup();edit(h);h.run('TodoModal.setTime("start","10:00");TodoModal.setTime("end","09:00")');h.flush();h.run('TaskManager.handleSave()');assert.equal(h.top(),'todo-modal');assert.equal(h.get('todo-error-msg').style.display,'block');
});
test('HTML IDs and button order, circular seven-column day controls and three-column actions',()=>{
    const html=fs.readFileSync(__dirname+'/../docs/index.html','utf8');
    const css=fs.readFileSync(__dirname+'/../docs/css/modal.css','utf8');
    const block=html.slice(html.indexOf('id="weekly-edit-modal"'),html.indexOf('id="delete-modal"'));
    assert.deepEqual([...block.matchAll(/data-idx="(\d)"/g)].map(m=>+m[1]),[0,1,2,3,4,5,6]);
    assert.deepEqual([...block.matchAll(/id="weekly-edit-(cancel|source-only|save)"/g)].map(m=>m[1]),['cancel','source-only','save']);
    assert.match(block,/※編集元の曜日は操作できません/);
    assert.match(css,/\.weekly-edit-days\s*\{[^}]*repeat\(7, minmax\(0, 1fr\)\)/);
    assert.match(css,/\.weekly-edit-actions\s*\{[^}]*repeat\(3, minmax\(0, 1fr\)\)/);
    assert.match(css,/#weekly-edit-modal \.modal-content\s*\{[^}]*max-width: calc\(100% - 24px\)/);
    assert.match(css,/\.weekly-edit-actions button\s*\{[^}]*min-height: 44px/);
});
console.log('WEEKLY MODAL GROUPS: '+count);
