const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
let count=0;
function test(name,fn){fn();console.log('PASS',name);count++}
function setup(viewport=1000, audioState="ready") {
    let now=0,next=0,hover=false,width=viewport;
    const timers=new Map(), docListeners={}, winListeners={}, writes=[], sounds=[],audioListeners=new Set(),unlocks=[];
    const add=(map,type,fn)=>(map[type]??=[]).push(fn);
    function element(tag='div'){
        const listeners={},classes=new Set(),attrs={},style={};
        const n={tag,id:'',className:'',textContent:'',children:[],parent:null,style,attrs,hidden:false,scrollTop:0,scrollHeight:0,clientHeight:0,
            getBoundingClientRect(){return {top:0,bottom:0,height:0}},
            classList:{add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k),toggle(k,v){if(v)classes.add(k);else classes.delete(k)}},
            setAttribute(k,v){attrs[k]=v},
            appendChild(child){child.parent=this;this.children.push(child)},
            remove(){if(this.parent){this.parent.children=this.parent.children.filter(c=>c!==this);this.parent=null}},
            contains(other){return this===other||this.children.some(c=>c.contains(other))},
            matches:s=>s===':hover'&&hover,
            addEventListener:(type,fn)=>add(listeners,type,fn),
            removeEventListener(type,fn){listeners[type]=(listeners[type]??[]).filter(f=>f!==fn)},
            emit(type,props={}){for(const fn of [...(listeners[type]??[])])fn({target:n,preventDefault(){},...props})},
            get naturalWidth(){return Math.max(325, 45+Math.max(...this.children.map(c=>c.textContent.length*9),0), this.children[1]?.textContent.length*9+45||0)}
        };return n;
    }
    const root=element();root.id='toast-container';
    const panel=element(),routine=element(),priority=element(),toggle=element('button'),newest=element('button');
    panel.hidden=priority.hidden=newest.hidden=true;
    panel.appendChild(toggle);panel.appendChild(newest);panel.appendChild(routine);
    root.appendChild(panel);root.appendChild(priority);
    const layout=new Map([['toast-routine-panel',panel],['toast-routine-list',routine],
        ['toast-priority-list',priority],['toast-toggle',toggle],['toast-newest',newest]]);
    // 既存の通知順・件数に関するテストはDOMの親ではなく発行順に対して実行する。
    const cards=[];
    for(const list of [routine,priority]){
        const append=list.appendChild;
        list.appendChild=function(child){cards.push(child);append.call(this,child);const remove=child.remove;child.remove=function(){cards.splice(cards.indexOf(this),1);remove.call(this)}};
    }
    const container={get children(){return cards},style:root.style};
    function mockScroll(list,limit=200){
        let top=0;
        const hidden=()=>list.hidden||(list===routine&&panel.hidden);
        const height=()=>hidden()?0:Math.min(limit,list.children.length*100);
        const total=()=>hidden()?0:list.children.length*100;
        Object.defineProperties(list,{
            scrollHeight:{get:total},clientHeight:{get:height},
            scrollTop:{get(){return Math.max(0,Math.min(top,total()-height()))},set(v){top=Math.max(0,Math.min(v,total()-height()))}}
        });
        list.getBoundingClientRect=()=>({top:0,bottom:height(),height:height(),left:0,right:325,width:325});
        const append=list.appendChild;
        list.appendChild=function(child){
            append.call(this,child);
            child.getBoundingClientRect=()=>{
                if(hidden())return {top:0,bottom:0,height:0};
                const y=list.children.indexOf(child)*100-list.scrollTop;
                return {top:y,bottom:y+100,height:100,left:0,right:325,width:325};
            };
        };
    }
    mockScroll(routine);mockScroll(priority);

    Object.defineProperty(root,'offsetWidth',{get(){
        if(!container.children.length)return 0;
        const natural=Math.max(...container.children.map(n=>n.naturalWidth));
        const selected=container.style.width?.endsWith('px')?parseFloat(container.style.width):natural;
        return Math.min(width-40,Math.max(325,selected));
    }});
    const doc={title:'TodoScheduler',createElement:element,getElementById(id){return id===root.id?root:layout.get(id)||cards.find(n=>n.id===id)||null},addEventListener:(type,fn)=>add(docListeners,type,fn)};
    const ctx=vm.createContext({document:doc,window:{addEventListener:(type,fn)=>add(winListeners,type,fn)},setTimeout(fn,ms){const token=++next;timers.set(token,{fn,at:now+ms});return token},clearTimeout:id=>timers.delete(id),setInterval:()=>++next,clearInterval(){},SoundManager:{playNotifier:s=>sounds.push(s),subscribeAudioState(fn){audioListeners.add(fn);fn(audioState);return ()=>audioListeners.delete(fn)},unlock(){unlocks.push(true)}},TodoStore:{notifyConfig:{showToast:true}},TaskDate:{}});
    const run=s=>vm.runInContext(s,ctx);
    for(const f of ['../docs/script/toastManager.js','../docs/script/audioWarningToast.js','../docs/script/effectDefinitions.js','../docs/script/soundDefinitions.js','../docs/script/notifier.js'])run(fs.readFileSync(__dirname+'/'+f,'utf8'));
    run('TodoNotifier.init();AudioWarningToast.init()');
    const emit=(type,target,props={})=>{for(const fn of docListeners[type]??[])fn({target:target===container?root:target,pointerType:'mouse',pointerId:1,...props})};
    const advance=ms=>{const end=now+ms;let safety=0;while(true){const due=[...timers.entries()].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!due)break;assert.ok(++safety<1000);timers.delete(due[0]);now=due[1].at;due[1].fn()}now=end};
    const show=(id,message,group='default')=>run('ToastManager.show('+JSON.stringify({id,title:'Todo開始',message,group})+')');
    const hide=toast=>{toast.onclick();toast.emit('animationend',{animationName:'toastFadeOut'})};
    return {container,root,panel,routine,priority,toggle,newest,run,emit,advance,show,hide,doc,sounds,timers,unlocks,audioListeners,setAudioState(state){audioState=state;for(const fn of audioListeners)fn(state)},hover(v){hover=v},resize(v){width=v;for(const fn of winListeners.resize??[])fn()},blur(){for(const fn of winListeners.blur??[])fn()},width:()=>root.offsetWidth};
}
const long='長'.repeat(60),short='洗濯';
test('first natural width; all share width; long arrival expands immediately',()=>{const h=setup();h.show('a',short);assert.equal(h.width(),325);h.show('b',long);assert.equal(h.width(),585);assert.equal(h.container.style.width,'585px')});
test('removal holds width until 1500ms after exit, then shrinks',()=>{const h=setup();h.show('a',short);const b=h.show('b',long);b.onclick();assert.equal(h.width(),585);b.emit('animationend',{animationName:'toastFadeOut'});h.advance(1499);assert.equal(h.width(),585);h.advance(1);assert.equal(h.width(),325)});
test('continuous removals extend wait until last removal',()=>{const h=setup();h.show('a',short);const b=h.show('b',long),c=h.show('c','中'.repeat(42));h.hide(b);h.advance(1200);h.hide(c);h.advance(1499);assert.equal(h.width(),585);h.advance(1);assert.equal(h.width(),325)});
test('mouse hover defers shrinking until idle; touch synthetic hover ignored',()=>{const h=setup();const a=h.show('a',short),b=h.show('b',long);h.emit('pointerover',a);h.hover(true);h.hide(b);h.advance(5000);assert.equal(h.width(),585);h.hover(false);h.advance(1500);assert.equal(h.width(),325);
 const c=h.show('c',long);h.emit('pointerdown',c,{pointerType:'touch'});h.emit('pointerup',c,{pointerType:'touch'});h.hover(true);h.hide(c);h.advance(1500);assert.equal(h.width(),325)});
test('pointerdown prevents expansion and shrink; release restarts idle timer',()=>{const h=setup(),a=h.show('a',short);h.emit('pointerdown',a,{pointerType:'touch'});const b=h.show('b',long);h.advance(6000);assert.equal(h.width(),325);h.emit('pointerup',a,{pointerType:'touch'});h.advance(1499);assert.equal(h.width(),325);h.advance(1);assert.equal(h.width(),585);h.emit('pointerdown',a,{pointerType:'touch'});h.hide(b);h.advance(5000);assert.equal(h.width(),585);h.emit('pointercancel',a,{pointerType:'touch'});h.advance(1500);assert.equal(h.width(),325)});
test('multiple touch pointers and blur release safely',()=>{const h=setup(),a=h.show('a',short);h.emit('pointerdown',a,{pointerType:'touch',pointerId:1});h.emit('pointerdown',a,{pointerType:'touch',pointerId:2});h.show('b',long);h.emit('pointerup',a,{pointerType:'touch',pointerId:1});h.advance(3000);assert.equal(h.width(),325);h.blur();h.advance(1500);assert.equal(h.width(),585)});
test('new short notification never shrinks held width prematurely',()=>{const h=setup();h.show('a',short);const b=h.show('b',long);h.hide(b);h.advance(1000);h.show('new',short);h.advance(1499);assert.equal(h.width(),585);h.advance(1);assert.equal(h.width(),325)});
test('screen width clamp while pressed; recompute after resize',()=>{const h=setup();h.show('a',long);h.resize(320);assert.equal(h.width(),280);h.advance(1500);assert.equal(h.container.style.width,'280px');h.resize(1000);h.advance(1500);assert.equal(h.width(),585)});
test('last toast clears lock and timer immediately, next is clean',()=>{const h=setup(),b=h.show('b',long);h.hide(b);assert.equal(h.container.style.width,'');assert.equal(h.timers.size,0);h.show('a',short);assert.equal(h.width(),325)});
test('animationend validates name and target; fallback only fires once',()=>{const h=setup();h.run('let removed=0;ToastManager.show({id:"x",title:"x",message:"x",onRemoved:()=>removed++})');const a=h.container.children[0];a.onclick();a.onclick();a.emit('animationend',{animationName:'slideIn'});assert.equal(h.run('removed'),0);a.emit('animationend',{animationName:'toastFadeOut',target:a.children[0]});assert.equal(h.run('removed'),0);a.emit('animationend',{animationName:'toastFadeOut'});h.advance(1000);assert.equal(h.run('removed'),1);assert.equal(h.run('ToastManager.count'),0)});
test('fallback removes when animation event is absent',()=>{const h=setup(),a=h.show('a',short);a.onclick();h.advance(499);assert.equal(h.container.children.length,1);h.advance(1);assert.equal(h.container.children.length,0)});
test('immediate removal cancels stale completion and prevents deleting same-id replacement',()=>{const h=setup();const a=h.show('a',short);a.onclick();h.run('ToastManager.removeWhere(id=>id==="a")');const b=h.show('a',long);h.advance(2000);assert.equal(h.container.children[0],b);assert.equal(h.run('ToastManager.count'),1)});
test('literal names rendered as text, not HTML',()=>{const h=setup();const a=h.show('a','<img src=x onerror=alert(1)>');assert.equal(a.children[1].textContent,'<img src=x onerror=alert(1)>')});
test('duplicate IDs are distinct elements and clicking each dismisses correct entry',()=>{const h=setup();const a=h.show('system',short),b=h.show('system',long);assert.notEqual(a.id,b.id);h.hide(b);assert.equal(h.container.children[0],a);h.hide(a);assert.equal(h.container.children.length,0)});
test('generic toast does not cause tab blinking or day-change removal',()=>{const h=setup();const generic=h.show('generic',short);h.run('TodoNotifier.send("title","msg","today","piano")');assert.notEqual(h.run('TodoNotifier.blinkInterval'),null);h.run('TodoNotifier.clearPreviousDayNotifications([], "2026-12-08")');assert.equal(h.container.children[0],generic);assert.equal(h.run('TodoNotifier.blinkInterval'),null);assert.deepEqual(h.sounds,['piano'])});
test('start dismiss remains suppressed; end and system cleanup do not interfere',()=>{const h=setup();h.run('TodoNotifier.send("title","msg","a","piano");TodoNotifier.send("title","msg","end-a","chime");TodoNotifier.send("title","msg","system","chime")');const start=h.container.children[0];h.hide(start);h.run('TodoNotifier.send("title","msg","a","piano")');assert.deepEqual(h.sounds,['piano','chime','chime']);assert.equal(h.run('TodoNotifier.notifiedStartIds.has("a")'),true);assert.equal(h.run('TodoNotifier.unreadNotificationIds.has("a")'),false);h.run('TodoNotifier.clearPreviousDayNotifications([],"2026-12-08")');assert.deepEqual(h.container.children.map(x=>x.id),['toast-system'])});
test('keyboard dismiss works and repeat is ignored',()=>{const h=setup(),a=h.show('a',short);a.emit('keydown',{key:'Enter',repeat:true});assert.equal(a.classList.contains('exit'),false);a.emit('keydown',{key:' '});assert.equal(a.classList.contains('exit'),true);h.advance(500);assert.equal(h.run('ToastManager.count'),0)});
test('history survives independent removal by ToastManager',()=>{const h=setup();h.run('TodoNotifier.send("title","msg","a","piano");ToastManager.removeWhere(id=>id==="a","todo-notification")');assert.equal(h.container.children.length,0);assert.equal(h.run('TodoNotifier.unreadNotificationIds.size'),0);assert.equal(h.run('TodoNotifier.notifiedStartIds.has("a")'),true);assert.equal(h.run('TodoNotifier.blinkInterval'),null);h.run('TodoNotifier.send("title","msg","a","piano")');assert.deepEqual(h.sounds,['piano'])});
test('unread even without any toast, read clears blink but not history',()=>{const h=setup();h.run('TodoNotifier.showNotification=()=>{};TodoNotifier.send("title","msg","a","piano");TodoNotifier.send("title","msg","end-b","chime")');assert.equal(h.container.children.length,0);assert.equal(h.run('TodoNotifier.unreadNotificationIds.size'),2);assert.notEqual(h.run('TodoNotifier.blinkInterval'),null);h.run('TodoNotifier.markNotificationRead("a")');assert.notEqual(h.run('TodoNotifier.blinkInterval'),null);h.run('TodoNotifier.dismiss("end-b")');assert.equal(h.run('TodoNotifier.blinkInterval'),null);h.run('TodoNotifier.send("title","msg","a","piano")');assert.deepEqual(h.sounds,['piano','chime'])});
test('clearing unread does not clear history or manipulate the toast UI',()=>{const h=setup();h.run('TodoNotifier.send("title","msg","a","piano");TodoNotifier.send("title","msg","end-b","chime");TodoNotifier.clearUnreadNotifications()');assert.equal(h.container.children.length,2);assert.equal(h.run('TodoNotifier.blinkInterval'),null);assert.equal(h.run('TodoNotifier.notifiedStartIds.has("a")'),true);h.run('TodoNotifier.send("title","msg","a","piano")');assert.deepEqual(h.sounds,['piano','chime']);h.hide(h.container.children[0]);assert.equal(h.run('TodoNotifier.blinkInterval'),null)});
test('duplicate system notifications remain unread until last exit finishes',()=>{const h=setup();h.run('TodoNotifier.requestPermission();TodoNotifier.requestPermission()');const [a,b]=h.container.children;h.hide(a);assert.equal(h.run('TodoNotifier.unreadNotificationIds.has("system")'),true);b.onclick();assert.notEqual(h.run('TodoNotifier.blinkInterval'),null);h.advance(500);assert.equal(h.run('TodoNotifier.unreadNotificationIds.size'),0);assert.equal(h.run('TodoNotifier.blinkInterval'),null)});
test('editing clears both unread types even without display; a new start can notify',()=>{const h=setup();h.run('TodoNotifier.showNotification=()=>{};TodoNotifier.send("title","msg","a","piano");TodoNotifier.send("title","msg","end-a","chime");TodoNotifier.resetNotification("a")');assert.equal(h.run('TodoNotifier.notifiedStartIds.size'),0);assert.equal(h.run('TodoNotifier.unreadNotificationIds.size'),0);assert.equal(h.run('TodoNotifier.blinkInterval'),null);h.run('TodoNotifier.send("title","msg","a","piano")');assert.deepEqual(h.sounds,['piano','chime','piano'])});
test('OFF suppresses only Todo toasts, preserves sound and blinks until next interaction',()=>{const h=setup();h.run('TodoStore.notifyConfig.showToast=false;TodoNotifier.send("title","msg","a","game1");TodoNotifier.send("title","msg","end-b","game2")');assert.equal(h.container.children.length,0);assert.deepEqual(h.sounds,['game1','game2']);assert.equal(h.run('TodoNotifier.unreadNotificationIds.size'),2);assert.notEqual(h.run('TodoNotifier.blinkInterval'),null);h.emit('pointerdown',h.container,{isTrusted:false});assert.notEqual(h.run('TodoNotifier.blinkInterval'),null);h.emit('pointerdown',h.container,{isTrusted:true,pointerType:'touch'});assert.equal(h.run('TodoNotifier.blinkInterval'),null);h.run('TodoNotifier.send("title","msg","a","game1")');assert.deepEqual(h.sounds,['game1','game2']);const generic=h.show('generic',short);assert.deepEqual(h.container.children,[generic])});
test('OFF keyboard and wheel acknowledge only existing notifications; subsequent notification blinks',()=>{const h=setup();h.run('TodoStore.notifyConfig.showToast=false;TodoNotifier.send("title","msg","a","game1")');h.emit('keydown',h.container,{isTrusted:true,key:'Enter'});assert.equal(h.run('TodoNotifier.blinkInterval'),null);h.run('TodoNotifier.send("title","msg","b","game1")');assert.notEqual(h.run('TodoNotifier.blinkInterval'),null);h.emit('wheel',h.container,{isTrusted:true});assert.equal(h.run('TodoNotifier.blinkInterval'),null);assert.equal(h.run('TodoNotifier.notifiedStartIds.size'),2)});
test('ON does not acknowledge on unrelated screen interactions',()=>{const h=setup();h.run('TodoNotifier.send("title","msg","a","game1")');for(const type of ['pointerdown','keydown','wheel'])h.emit(type,h.container,{isTrusted:true});assert.notEqual(h.run('TodoNotifier.blinkInterval'),null);assert.equal(h.run('TodoNotifier.unreadNotificationIds.size'),1);h.hide(h.container.children[0]);assert.equal(h.run('TodoNotifier.blinkInterval'),null)});
test('switch OFF closes existing and exiting todo toasts only, preserving unread until next action',()=>{const h=setup();const generic=h.show('generic',short);h.run('TodoNotifier.send("title","msg","a","game1");TodoNotifier.send("title","msg","end-b","game2");TodoNotifier.dismiss("a");TodoStore.notifyConfig.showToast=false;TodoNotifier.applyToastSetting(true)');assert.deepEqual(h.container.children,[generic]);assert.equal(h.run('TodoNotifier.unreadNotificationIds.size'),2);assert.notEqual(h.run('TodoNotifier.blinkInterval'),null);h.advance(500);assert.equal(h.run('TodoNotifier.unreadNotificationIds.size'),2);h.emit('pointerdown',generic,{isTrusted:true});assert.equal(h.run('TodoNotifier.blinkInterval'),null);assert.equal(h.run('TodoNotifier.notifiedStartIds.has("a")'),true)});
test('switch ON clears invisible unread without replay; new notifications show normally',()=>{const h=setup();h.run('TodoStore.notifyConfig.showToast=false;TodoNotifier.send("title","msg","a","game1");TodoStore.notifyConfig.showToast=true;TodoNotifier.applyToastSetting(false)');assert.equal(h.run('TodoNotifier.blinkInterval'),null);assert.equal(h.container.children.length,0);h.run('TodoNotifier.send("title","msg","a","game1");TodoNotifier.send("title","msg","b","game2")');assert.deepEqual(h.sounds,['game1','game2']);assert.deepEqual(h.container.children.map(n=>n.id),['toast-b']);assert.notEqual(h.run('TodoNotifier.blinkInterval'),null)});
test('same-value save leaves unread and display unchanged',()=>{const h=setup();h.run('TodoNotifier.send("title","msg","a","game1");TodoNotifier.applyToastSetting(true)');assert.equal(h.container.children.length,1);assert.equal(h.run('TodoNotifier.unreadNotificationIds.size'),1);h.run('TodoStore.notifyConfig.showToast=false;TodoNotifier.applyToastSetting(true);TodoNotifier.applyToastSetting(false)');assert.equal(h.run('TodoNotifier.unreadNotificationIds.size'),1);assert.notEqual(h.run('TodoNotifier.blinkInterval'),null)});
test('already ready and unavailable at startup, never show unlock warning',()=>{for(const state of ['ready','unavailable','uninitialized']){const h=setup(1000,state);assert.equal(h.container.children.length,0);assert.equal(h.run('TodoNotifier.blinkInterval'),null);assert.deepEqual(h.sounds,[])}});
test('locked startup shows one fixed yellow warning with no close cross, correct label and message',()=>{const h=setup(390,'locked'),w=h.container.children[0];assert.equal(w.id,'toast-audio-unlock-warning');assert.equal(w.classList.contains('toast-warning'),true);assert.equal(w.children[0].children.length,1);assert.equal(w.children[0].children[0].textContent,'サウンド再生が制限されています');assert.equal(w.children[1].textContent,'画面をクリック・タップすると、サウンドが有効になります。');assert.match(w.attrs['aria-label'],/サウンドを有効にする/);assert.equal(w.attrs.role,'button');assert.equal(w.attrs.tabindex,'0');h.run('AudioWarningToast.init()');h.setAudioState('unlocking');h.setAudioState('locked');assert.equal(h.audioListeners.size,1);assert.deepEqual(h.container.children,[w]);assert.equal(h.run('ToastManager.countFor("system-warning")'),1);assert.deepEqual(h.sounds,[]);assert.equal(h.run('TodoNotifier.blinkInterval'),null)});
test('warning clicks and keyboard try unlock without dismissal or automatic expiry',()=>{const h=setup(1000,'locked'),w=h.container.children[0];w.onclick({isTrusted:false});assert.equal(h.unlocks.length,0);w.onclick({isTrusted:true});w.emit('keydown',{key:'Enter',repeat:true,isTrusted:true});w.emit('keydown',{key:' ',isTrusted:true});assert.equal(h.unlocks.length,2);h.setAudioState('unlocking');h.setAudioState('locked');h.advance(120000);assert.deepEqual(h.container.children,[w]);assert.equal(w.classList.contains('exit'),false)});
test('only ready removes warning with ordinary fade; unrelated toasts survive',()=>{const h=setup(1000,'locked'),warning=h.container.children[0],g=h.show('other',short);h.run('TodoNotifier.send("title","msg","a","game1")');const todo=h.container.children[2];h.setAudioState('unlocking');assert.equal(warning.classList.contains('exit'),false);h.setAudioState('ready');assert.equal(warning.classList.contains('exit'),true);assert.equal(warning.attrs['aria-disabled'],'true');h.advance(500);assert.deepEqual(h.container.children,[g,todo]);assert.notEqual(h.run('TodoNotifier.blinkInterval'),null);h.hide(todo);assert.equal(h.run('TodoNotifier.blinkInterval'),null)});
test('rapid relock during fade replaces stale warning, old timer cannot remove new warning',()=>{const h=setup(1000,'locked'),old=h.container.children[0];h.setAudioState('ready');assert.equal(old.classList.contains('exit'),true);h.setAudioState('interrupted');const current=h.container.children[0];assert.notEqual(current,old);assert.equal(h.container.children.length,1);assert.equal(current.classList.contains('exit'),false);h.advance(1000);assert.deepEqual(h.container.children,[current]);h.setAudioState('ready');h.advance(500);assert.equal(h.container.children.length,0)});
test('warning independent of Todo toast OFF, rollover, reset and title blinking',()=>{const h=setup(320,'locked'),warning=h.container.children[0];h.run('TodoStore.notifyConfig.showToast=false;TodoNotifier.applyToastSetting(true);TodoNotifier.send("title","msg","a","game1");TodoNotifier.clearPreviousDayNotifications([], "2026-12-08");TodoNotifier.resetNotification("a")');assert.deepEqual(h.container.children,[warning]);assert.equal(h.run('TodoNotifier.blinkInterval'),null);assert.equal(h.run('TodoNotifier.unreadNotificationIds.size'),0);h.setAudioState('ready');h.advance(500);assert.equal(h.container.children.length,0)});
test('closed/unavailable removes unlock advice, does not falsely ask user to unlock',()=>{const h=setup(1000,'locked');h.setAudioState('unavailable');h.advance(500);assert.equal(h.container.children.length,0)});
test('warning css uses fixed gray system tokens and compact padding; normal toast remains unchanged',()=>{const css=fs.readFileSync(__dirname+'/../docs/css/toast.css','utf8');const palette=fs.readFileSync(__dirname+'/../docs/css/base.css','utf8');assert.match(palette,/--system-warning-background: #EBEDF0/);assert.match(palette,/--system-warning-color: #A0A8B2/);assert.match(css,/background: var\(--system-warning-background\)/);assert.match(css,/border-left-color: var\(--system-warning-color\)/);assert.match(css,/\.toast-item\.toast-warning \{[\s\S]*?padding: 10px 14px;/);assert.match(css,/\.toast-item \{[\s\S]*?border-left: 5px solid var\(--primary-color\)/);const html=fs.readFileSync(__dirname+'/../docs/index.html','utf8');assert.ok(html.indexOf('script/toastManager.js')<html.indexOf('script/audioWarningToast.js'));assert.ok(html.indexOf('script/audioWarningToast.js')<html.indexOf('script/main.js'))});
test('button action uses native buttons, stops propagation, removes exactly once and does not dismiss',()=>{
    const h=setup();const t=h.run('let acted=0,dismissed=0;ToastManager.show({id:"review",title:"確認",message:"予定",variant:"attention",group:"operation-result",buttonAction:{label:"確認する",onActivate:()=>acted++},onDismiss:()=>dismissed++})');
    const close=t.children[0].children[1],button=t.children[2].children[0];let stopped=0;
    const event={stopPropagation(){stopped++}};
    assert.equal(t.attrs.role,'group');assert.equal(t.attrs.tabindex,undefined);assert.equal(close.tag,'button');assert.equal(close.attrs['aria-label'],'閉じる');assert.equal(button.tag,'button');assert.equal(button.textContent,'確認する');assert.ok(t.classList.contains('toast-attention'));
    t.emit('keydown',{key:'Enter',target:button});assert.equal(t.classList.contains('exit'),false);
    button.onclick(event);button.onclick(event);t.onclick();assert.equal(stopped,2);assert.equal(h.run('acted'),1);assert.equal(h.run('dismissed'),0);assert.equal(button.disabled,true);assert.equal(close.disabled,true);h.advance(500);assert.equal(h.container.children.length,0);
});
test('button toast body and cross dismiss without action; independent of normal notification settings',()=>{
    for(const cross of [false,true]){const h=setup();h.run('TodoStore.notifyConfig.showToast=false;let acted=0;ToastManager.show({id:"review",title:"確認",message:"予定",group:"operation-result",buttonAction:{label:"確認する",onActivate:()=>acted++}})');const t=h.container.children[0];
        if(cross)t.children[0].children[1].onclick({stopPropagation(){}});else t.onclick();
        h.advance(500);assert.equal(h.run('acted'),0);assert.equal(h.container.children.length,0);assert.deepEqual(h.sounds,[]);assert.equal(h.run('TodoNotifier.blinkInterval'),null);
    }
});
test('multiple action buttons on one toast activate only selected callback once and both become disabled',()=>{
    const h=setup();
    const t=h.run('let selected=[];ToastManager.show({id:"multi",title:"競合",message:"予定",buttonActions:[{label:"設定へ",onActivate:()=>selected.push("settings")},{label:"日程へ",onActivate:()=>selected.push("future")}]})');
    const [a,b]=t.children[2].children;
    assert.equal(a.textContent,'設定へ');assert.equal(b.textContent,'日程へ');let stops=0;
    b.onclick({stopPropagation(){stops++}});a.onclick({stopPropagation(){stops++}});t.onclick();
    assert.equal(stops,2);assert.deepEqual(JSON.parse(h.run('JSON.stringify(selected)')),['future']);assert.equal(a.disabled,true);assert.equal(b.disabled,true);
    h.advance(500);assert.equal(h.container.children.length,0);
});


const routineToast=(h,id,highlightNew=true)=>h.run('ToastManager.show('+JSON.stringify({id,title:'Todo開始',message:id,group:'todo-notification',highlightNew})+')');
test('routine collapse retains every card; system and operation notices stay independent',()=>{
    const h=setup();const a=routineToast(h,'a'),b=routineToast(h,'b'),p=h.show('important',short);
    assert.deepEqual(h.routine.children,[a,b]);assert.deepEqual(h.priority.children,[p]);
    assert.equal(h.toggle.attrs['aria-expanded'],'true');
    h.toggle.emit('click');assert.equal(h.routine.hidden,true);assert.equal(h.priority.hidden,false);
    const c=routineToast(h,'c');assert.match(h.toggle.textContent,/3件/);assert.equal(h.routine.hidden,true);
    assert.equal(h.run('ToastManager.count'),4);assert.equal(h.newest.hidden,true);
    h.toggle.emit('click');assert.equal(h.routine.hidden,false);assert.deepEqual(h.routine.children,[a,b,c]);assert.equal(h.routine.scrollTop,100);
    assert.ok(c.classList.contains('toast-new'));h.run('ToastManager.removeWhere(()=>true,"todo-notification")');
    assert.equal(h.panel.hidden,true);assert.equal(h.run('ToastManager.collapsed'),false);assert.deepEqual(h.priority.children,[p]);
});
test('new notices follow bottom unless reading older cards; jump does not clear highlights',()=>{
    const h=setup();for(let i=0;i<5;i++)routineToast(h,'r'+i,false);
    assert.equal(h.routine.scrollTop,300);h.routine.scrollTop=100;h.routine.emit('scroll');
    const a=routineToast(h,'new-a'),b=routineToast(h,'new-b');
    assert.equal(h.routine.scrollTop,100);assert.match(h.newest.textContent,/2件/);assert.equal(h.newest.hidden,false);
    h.emit('click',h.newest,{isTrusted:true});h.newest.emit('click');
    assert.equal(h.routine.scrollTop,500);assert.equal(h.newest.hidden,true);
    assert.ok(a.classList.contains('toast-new'));assert.ok(b.classList.contains('toast-new'));
    h.emit('wheel',h.root,{isTrusted:true});assert.ok(a.classList.contains('toast-new'));
    h.emit('click',h.root,{isTrusted:false});assert.ok(a.classList.contains('toast-new'));
    h.emit('click',h.root,{isTrusted:true});assert.equal(a.classList.contains('toast-new'),false);assert.equal(b.classList.contains('toast-new'),false);
    const c=routineToast(h,'new-c');assert.equal(h.routine.scrollTop,600);assert.ok(c.classList.contains('toast-new'));
});
test('pointer-held append does not auto-follow; highlight clearing affects only visible cards not unread IDs',()=>{
    const h=setup();h.run('TodoNotifier.initialCheckComplete=true;TodoNotifier.send("開始","a","a","piano");TodoNotifier.send("開始","b","b","piano")');
    const [a,b]=h.routine.children;
    h.emit('pointerdown',a,{isTrusted:true,pointerType:'touch'});h.run('TodoNotifier.send("開始","c","c","piano")');
    const c=h.routine.children[2];assert.equal(h.routine.scrollTop,0);assert.match(h.newest.textContent,/1件/);
    h.emit('pointerup',a,{isTrusted:true,pointerType:'touch'});assert.equal(h.routine.scrollTop,0);
    h.emit('click',h.root,{isTrusted:true});assert.equal(a.classList.contains('toast-new'),false);assert.equal(b.classList.contains('toast-new'),false);assert.equal(c.classList.contains('toast-new'),true);
    assert.equal(h.run('TodoNotifier.unreadNotificationIds.size'),3);assert.equal(h.run('TodoNotifier.notifiedStartIds.size'),3);
    h.routine.scrollTop=100;h.routine.emit('scroll');assert.ok(c.classList.contains('toast-new'));
    h.doc.hidden=true;h.emit('click',h.root,{isTrusted:true});assert.ok(c.classList.contains('toast-new'));
    h.doc.hidden=false;h.emit('keydown',h.root,{isTrusted:true,key:'ArrowDown'});assert.ok(c.classList.contains('toast-new'));
    h.emit('keydown',h.root,{isTrusted:true,key:'Enter'});assert.equal(c.classList.contains('toast-new'),false);
});
test('folding preserves reading position and hidden highlights; priority notices scroll independently',()=>{
    const h=setup();for(let i=0;i<5;i++)routineToast(h,'r'+i);
    h.routine.scrollTop=100;h.routine.emit('scroll');h.toggle.emit('click');
    const n=routineToast(h,'later');h.emit('click',h.root,{isTrusted:true});assert.ok(n.classList.contains('toast-new'));
    for(let i=0;i<5;i++)h.show('p'+i,short);assert.equal(h.priority.scrollTop,300);
    h.toggle.emit('click');assert.equal(h.routine.scrollTop,100);assert.equal(h.priority.scrollTop,300);
    assert.ok(n.classList.contains('toast-new'));assert.equal(h.newest.hidden,false);
    h.run('ToastManager.remove("r0",{immediate:true,group:"todo-notification"})');assert.equal(h.routine.scrollTop,0);
});
test('startup batch has no highlight; subsequent routine cards do; system notices never get routine highlight',()=>{
    const h=setup();h.run('TodoNotifier.send("開始","a","a","piano");TodoNotifier.send("終了","b","end-b","piano")');
    assert.ok(h.routine.children.every(card=>!card.classList.contains('toast-new')));
    h.run('TodoNotifier.initialCheckComplete=true;TodoNotifier.send("開始","c","c","piano");TodoNotifier.requestPermission()');
    assert.ok(h.routine.children[2].classList.contains('toast-new'));
    assert.equal(h.priority.children.length,1);assert.ok(!h.priority.children[0].classList.contains('toast-new'));
});
console.log(count+' toast test groups passed');
