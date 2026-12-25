const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
let groups=0;
const test=(name,fn)=>{fn();groups++;console.log('PASS',name)};
const pressed='is-touch-pressed';
function setup(){
 const a={id:'a'},b={id:'b'},todos=[a,b],calls=[],timers=new Map(),frames=[],listeners={},windowListeners={};
 let now=0,next=0,buttons=[];
 const button=id=>{
  const classes=new Set();
  const el={dataset:{todoId:id},isConnected:true,classList:{add:c=>classes.add(c),remove:c=>classes.delete(c),contains:c=>classes.has(c)},
   closest:()=>el,getBoundingClientRect:()=>({left:10,top:20,right:90,bottom:50})};
  buttons.push(el);return el;
 };
 const first=button('a'),second=button('b');
 const doc={hidden:false,addEventListener:(t,fn)=>listeners[t]=fn,getElementById:()=>({addEventListener:(t,fn)=>listeners[t]=fn}),querySelectorAll:()=>buttons};
 const ctx=vm.createContext({document:doc,window:{addEventListener:(t,fn)=>windowListeners[t]=fn},
  performance:{now:()=>now},requestAnimationFrame:fn=>frames.push(fn),Date:class extends Date{constructor(){super(now)}},
  setTimeout:(fn,delay)=>{timers.set(++next,{at:now+delay,fn});return next;},clearTimeout:id=>timers.delete(id),
  TodoStore:{currentData:{todos}},App:{completeTodo:(id,date)=>{calls.push({id,at:now,clicked:date?.getTime()});}}
 });
 vm.runInContext(fs.readFileSync(__dirname+'/../docs/script/checkButtonInteraction.js','utf8'),ctx);
 const control=vm.runInContext('CheckButtonInteraction',ctx);control.init();
 const advance=ms=>{
  const end=now+ms;
  for(;;){
   const due=[...timers].filter(([,timer])=>timer.at<=end).sort((x,y)=>x[1].at-y[1].at)[0];
   if(!due)break;
   now=due[1].at;timers.delete(due[0]);due[1].fn();
  }
  now=end;
 };
 const pointer=(el,props={})=>({target:el,pointerType:'touch',pointerId:1,isPrimary:true,button:0,clientX:40,clientY:35,...props});
 const down=(el=first,props)=>listeners.pointerdown(pointer(el,props));
 const up=(el=first,props)=>listeners.pointerup(pointer(el,props));
 const click=(el=first,props)=>control.activate({pointerType:'touch',detail:1,...props},el);
 const frame=()=>{for(const fn of frames.splice(0))fn(now)};
 const replace=id=>{buttons=buttons.filter(el=>{if(el.dataset.todoId!==id)return true;el.isConnected=false;return false});return button(id)};
 return {a,b,todos,calls,control,first,second,advance,down,up,click,frame,replace,listeners,windowListeners,doc};
}

test('short touch before the first frame retains the pressed class for 120ms after the confirmed click',()=>{
 const h=setup();h.down();assert.ok(h.first.classList.contains(pressed));assert.equal(h.calls.length,0);
 h.advance(5);h.up();h.click();h.frame();
 h.advance(119);assert.ok(h.first.classList.contains(pressed));assert.equal(h.calls.length,0);
 h.advance(1);assert.equal(h.first.classList.contains(pressed),false);assert.deepEqual(h.calls,[{id:'a',at:125,clicked:5}]);
});
test('short touch after a frame waits only for the remaining minimum time',()=>{
 const h=setup();h.down();h.advance(16);h.frame();h.advance(30);h.up();h.click();
 h.advance(89);assert.equal(h.calls.length,0);h.advance(1);
 assert.deepEqual(h.calls,[{id:'a',at:136,clicked:46}]);
});
test('long press shows immediately but never completes until release/click; no extra delay',()=>{
 const h=setup();h.down();h.advance(16);h.frame();h.advance(200);
 assert.ok(h.first.classList.contains(pressed));assert.equal(h.calls.length,0);
 h.up();h.click();assert.deepEqual(h.calls,[{id:'a',at:216,clicked:216}]);
 h.advance(1000);assert.equal(h.calls.length,1);
});
test('scroll cancellation and release outside restore visuals without completion',()=>{
 for(const cancelled of ['scroll','outside','contextmenu','blur','second finger']){
  const h=setup();h.down();h.frame();
  if(cancelled==='scroll')h.listeners.pointercancel({pointerId:1});
  if(cancelled==='outside')h.up(h.first,{clientX:150});
  if(cancelled==='contextmenu')h.listeners.contextmenu();
  if(cancelled==='blur')h.windowListeners.blur();
  if(cancelled==='second finger')h.down(h.second,{pointerId:2,isPrimary:false});
  assert.equal(h.first.classList.contains(pressed),false,cancelled);
  h.click();h.advance(200);assert.equal(h.calls.length,0,cancelled);
 }
});
test('release without a click clears the visual and never completes',()=>{
 const h=setup();h.down();h.frame();h.advance(20);h.up();h.advance(100);
 assert.equal(h.first.classList.contains(pressed),false);assert.equal(h.calls.length,0);
});
test('mouse and keyboard remain synchronous, even in a touch context',()=>{
 const h=setup();h.down(h.first,{pointerType:'mouse'});assert.equal(h.first.classList.contains(pressed),false);
 h.click(h.first,{pointerType:'mouse'});h.click(h.second,{pointerType:'',detail:0});
 assert.deepEqual(h.calls.map(c=>[c.id,c.at]),[['a',0],['b',0]]);
});
test('legacy click without pointerType uses the preceding touch instead of treating it as mouse',()=>{
 const h=setup();h.down();h.frame();h.up();h.click(h.first,{pointerType:undefined});
 h.advance(119);assert.equal(h.calls.length,0);h.advance(1);assert.equal(h.calls.length,1);
});
test('duplicate activations cannot reset the timer; redraw restores confirmed pressed state',()=>{
 const h=setup();h.down();h.frame();h.up();h.click();h.advance(30);
 const replacement=h.replace('a');h.control.sync();assert.ok(replacement.classList.contains(pressed));
 h.down(replacement);h.up(replacement);h.click(replacement);h.click(replacement,{pointerType:'mouse'});
 h.advance(89);assert.equal(h.calls.length,0);h.advance(1);
 assert.equal(replacement.classList.contains(pressed),false);assert.deepEqual(h.calls.map(c=>c.id),['a']);
});
test('different Todo buttons can be pending independently during rapid taps',()=>{
 const h=setup();h.down();h.frame();h.up();h.click();h.advance(10);
 h.down(h.second);h.frame();h.up(h.second);h.click(h.second);
 h.advance(110);assert.deepEqual(h.calls.map(c=>c.id),['a']);
 assert.ok(h.second.classList.contains(pressed));h.advance(10);assert.deepEqual(h.calls.map(c=>c.id),['a','b']);
});
test('replacement or removal of the pending data record cannot complete a different record',()=>{
 for(const replacement of [[],[{id:'a'}]]){
  const h=setup();h.down();h.frame();h.up();h.click();
  h.todos.splice(0,1,...replacement);h.advance(120);assert.equal(h.calls.length,0);
 }
});
test('only confirmed clicks are flushed when the app is hidden or closed',()=>{
 const h=setup();h.down();h.frame();h.up();h.click();
 h.down(h.second);h.doc.hidden=true;h.listeners.visibilitychange();
 assert.deepEqual(h.calls.map(c=>c.id),['a']);assert.equal(h.second.classList.contains(pressed),false);
 h.windowListeners.pagehide();h.advance(200);assert.equal(h.calls.length,1);
});
console.log('Check button: '+groups+' test groups');
