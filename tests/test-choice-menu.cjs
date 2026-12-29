const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
let groups=0;
const test=(name,fn)=>{fn();groups++;console.log('PASS',name)};
const nodes=new Map(),events=[];
const doc={getElementById:id=>nodes.get(id)||null};
const ctx=vm.createContext({document:doc,window:{},Event:class{constructor(type,options){this.type=type;this.bubbles=options?.bubbles}},ModalManager:{getTopModal:()=>null}});
const run=s=>vm.runInContext(s,ctx);
run(fs.readFileSync(require('node:path').resolve(__dirname,'../docs/script/choiceMenu.js'),'utf8'));
const choice=run('ChoiceMenu');
const plain=v=>JSON.parse(JSON.stringify(v));

test('placement preserves existing down preference when menu fits; right edge aligns to trigger',()=>{
 const r=choice.getPlacement({top:100,bottom:140,right:180},{left:0,top:0,right:320,bottom:400},126,128);
 assert.deepEqual(plain(r),{openUp:false,maxHeight:248,left:54,top:144});
});
test('placement opens upward if lower side cannot fit and upper side is larger',()=>{
 const r=choice.getPlacement({top:270,bottom:310,right:280},{left:0,top:0,right:320,bottom:400},180,328);
 assert.deepEqual(plain(r),{openUp:true,maxHeight:258,left:100,top:8});
 const actual=choice.getPlacement({top:270,bottom:310,right:280},{left:0,top:0,right:320,bottom:400},195,258,r.openUp);
 assert.equal(actual.top,8);assert.equal(actual.left,85);
});
test('placement limits height below when that side is larger, including visual viewport offsets',()=>{
 const r=choice.getPlacement({top:80,bottom:120,right:340},{left:20,top:32,right:300,bottom:300},180,328);
 assert.deepEqual(plain(r),{openUp:false,maxHeight:168,left:112,top:124});
});
test('refresh mirrors selected text, accessible label and disabled state without changing select value',()=>{
 nodes.set('mode-label',{textContent:' 配色モード '});
 const select={value:'dark',disabled:true,selectedOptions:[{textContent:'ダークモード'}],getAttribute:k=>k==='aria-labelledby'?'mode-label':null};
 const attrs=new Map(),trigger={disabled:false,getAttribute:k=>attrs.get(k),setAttribute:(k,v)=>attrs.set(k,v)};
 const control={select,trigger,label:{textContent:''},isSort:false};
 choice.refreshControl(control);
 assert.equal(control.label.textContent,'ダークモード');assert.equal(attrs.get('aria-label'),'配色モード：ダークモード');assert.equal(trigger.disabled,true);
 select.disabled=false;select.value='light';select.selectedOptions=[{textContent:'ライトモード'}];
 choice.refreshControl(control);
 assert.equal(control.label.textContent,'ライトモード');assert.equal(trigger.disabled,false);assert.equal(select.value,'light');
 control.isSort=true;choice.refreshControl(control);assert.equal(control.label.textContent,'並び替え');
});
test('choice dispatches change exactly once for a new value, never for same or disabled value',()=>{
 const select={value:'piano1',disabled:false,dispatchEvent:e=>events.push([e.type,e.bubbles])};
 const originalClose=choice.close,originalRefresh=choice.refresh;
 choice.close=()=>{choice.active=null;return true};choice.refresh=()=>{};
 try{
  choice.active={select};choice.choose('piano2');assert.equal(select.value,'piano2');assert.deepEqual(events,[['change',true]]);
  choice.active={select};choice.choose('piano2');assert.equal(events.length,1);
  select.disabled=true;choice.active={select};choice.choose('piano3');assert.equal(select.value,'piano2');assert.equal(events.length,1);
 }finally{choice.active=null;choice.close=originalClose;choice.refresh=originalRefresh;}
});
test('selected or keyboard-focused item scrolls menu only and uses preventScroll for focus',()=>{
 const menu={scrollTop:30,clientTop:1,clientHeight:80,getBoundingClientRect:()=>({top:10})};
 choice.menu=menu;let prevent=false;
 const item={focus:o=>prevent=o.preventScroll,getBoundingClientRect:()=>({top:100,bottom:140})};
 choice.focusItem(item);assert.equal(prevent,true);assert.equal(menu.scrollTop,79);
 item.getBoundingClientRect=()=>({top:5,bottom:45});choice.focusItem(item);assert.equal(menu.scrollTop,73);
 choice.menu=null;
});
test('only genuine scroll offsets of trigger ancestors close the menu, not late or unrelated scroll events',()=>{
 const win=run('window');win.scrollX=0;win.scrollY=120;
 const root={scrollLeft:0,scrollTop:0,parentElement:null},modalBody={scrollLeft:0,scrollTop:40,parentElement:root},trigger={parentElement:modalBody,closest:()=>null},wheel={scrollLeft:0,scrollTop:200};
 let closes=0;const close=choice.close;choice.close=()=>{closes++;choice.active=null;return true};
 try{
  choice.active={trigger};choice.captureScrollOffsets(trigger);
  choice.onScroll(wheel);choice.onScroll(modalBody);choice.onScroll(doc);assert.equal(closes,0);
  modalBody.scrollTop=50;choice.onScroll(modalBody);assert.equal(closes,1);
  choice.active={trigger};choice.captureScrollOffsets(trigger);
  win.scrollY=130;choice.onScroll(doc);assert.equal(closes,2);
 }finally{choice.close=close;choice.active=null;choice.scrollOffsets.clear();}
});
test('anchor layout changes are reflected without closing, preserving the scroll position',()=>{
 const win=run('window'),callbacks=[];
 win.requestAnimationFrame=fn=>{callbacks.push(fn);return callbacks.length};
 const move=choice.position;let moves=0;
 choice.position=preserve=>{assert.equal(preserve,true);moves++};
 try{
  choice.anchorRect={top:20,bottom:60,left:10,right:200};
  choice.active={trigger:{getClientRects:()=>[1],closest:()=>null,getBoundingClientRect:()=>({top:25,bottom:65,left:10,right:200})}};
  choice.watchAnchor();callbacks.shift()();assert.equal(moves,1);assert.ok(choice.active);
 }finally{choice.active=null;choice.anchorFrame=null;choice.anchorRect=null;choice.position=move;}
});
test('modal automatic scroll follows a still-visible anchor; scrolling it out of view closes the menu',()=>{
 const win=run('window');win.scrollX=0;win.scrollY=0;
 const body={scrollLeft:0,scrollTop:40,parentElement:null};
 const trigger={parentElement:body,closest:()=>({})};
 const visible=choice.isAnchorVisible,position=choice.position,close=choice.close;
 let moves=0,closes=0,isVisible=true;
 choice.isAnchorVisible=()=>isVisible;choice.position=preserve=>{assert.equal(preserve,true);moves++};
 choice.close=()=>{closes++;choice.active=null;return true};
 try{
  choice.active={trigger};choice.captureScrollOffsets(trigger);
  body.scrollTop=42;choice.onScroll(body);assert.equal(moves,1);assert.equal(closes,0);
  choice.onScroll(body);assert.equal(moves,1);
  isVisible=false;body.scrollTop=90;choice.onScroll(body);assert.equal(closes,1);
 }finally{choice.active=null;choice.scrollOffsets.clear();choice.isAnchorVisible=visible;choice.position=position;choice.close=close;}
});
test('fixed modal visibility is clipped by its own scroll area, never the scroll-locked page',()=>{
 const win=run('window');
 const node=(parent,rect,overflowX='visible',overflowY='visible')=>({
  parentElement:parent,getBoundingClientRect:()=>rect,style:{overflowX,overflowY}
 });
 // With the body fixed, the root may have no in-flow height. The fixed overlay
 // is nevertheless laid out against the viewport, not against either ancestor.
 const html=node(null,{left:0,right:320,top:0,bottom:0},'hidden','hidden');
 const lockedBody=node(html,{left:0,right:320,top:-500,bottom:100},'hidden','hidden');
 const modal=node(lockedBody,{left:0,right:320,top:0,bottom:420});
 const clip=node(modal,{left:20,right:300,top:80,bottom:360},'hidden','auto');
 let rect={left:40,right:200,top:180,bottom:220};
 const trigger={parentElement:clip,closest:selector=>selector==='.modal-overlay'?modal:null,getBoundingClientRect:()=>rect};
 const getViewport=choice.getViewport,sty=win.getComputedStyle;
 choice.getViewport=()=>({left:0,right:320,top:0,bottom:420});
 win.getComputedStyle=el=>el.style;
 try{
  assert.equal(choice.isAnchorVisible(trigger),true,'background root and fixed body are not clipping ancestors');
  rect={left:40,right:200,top:370,bottom:410};assert.equal(choice.isAnchorVisible(trigger),false,'actual modal scrollport clips anchor');
  rect={left:40,right:200,top:340,bottom:380};assert.equal(choice.isAnchorVisible(trigger),true,'partially visible anchor is still usable');
 }finally{choice.getViewport=getViewport;win.getComputedStyle=sty;}
});
test('fixed modal scroll tracking stops at its overlay, not the locked page',()=>{
 const win=run('window');win.scrollX=0;win.scrollY=0;
 const html={parentElement:null,scrollLeft:0,scrollTop:0};
 const page={parentElement:html,scrollLeft:0,scrollTop:0};
 const modal={parentElement:page,scrollLeft:0,scrollTop:0};
 const panel={parentElement:modal,scrollLeft:0,scrollTop:20};
 const trigger={parentElement:panel,closest:()=>modal};
 const close=choice.close,position=choice.position,visible=choice.isAnchorVisible;
 let moves=0,closes=0;
 choice.close=()=>{closes++;choice.active=null;return true};
 choice.position=()=>{moves++};choice.isAnchorVisible=()=>true;
 try{
  choice.active={trigger};choice.captureScrollOffsets(trigger);
  assert.deepEqual([...choice.scrollOffsets.keys()],[panel,modal]);
  page.scrollTop=30;win.scrollY=60;choice.onScroll(page);choice.onScroll(doc);
  assert.equal(moves,0);assert.equal(closes,0);assert.ok(choice.active);
  panel.scrollTop=22;choice.onScroll(panel);assert.equal(moves,1);
 }finally{choice.active=null;choice.scrollOffsets.clear();choice.close=close;choice.position=position;choice.isAnchorVisible=visible;}
});
test('grouped choices navigate without change and choose a leaf exactly once; ungrouped default is direct',()=>{
 const group=(id,label)=>({label,dataset:{category:id},disabled:false});
 const piano=group('piano','オリジナル・ピアノ'),classic=group('classic','クラシック'),empty=group('empty','空');
 const select={value:'piano1',disabled:false,options:[],dispatchEvent:e=>events.push([e.type,e.bubbles])};
 const option=(value,textContent,parent=null,disabled=false)=>({value,textContent,disabled,closest:()=>parent,get selected(){return select.value===value}});
 select.options=[option('default','デフォルト'),option('piano1','朝のはじまり',piano),option('piano2','ひとときの休息',piano),option('classic1','メヌエットト長調',classic),option('unavailable','未開放',empty,true)];
 Object.defineProperty(select,'selectedOptions',{get(){return select.options.filter(opt=>opt.selected)}});
 const makeElement=()=>({dataset:{},attrs:{},children:[],classList:{add(){}},setAttribute(k,v){this.attrs[k]=v},append(...nodes){this.children.push(...nodes)},addEventListener(type,fn){this[type]=fn}});
 const menu={items:[],replaceChildren(){this.items=[]},appendChild(b){this.items.push(b)},get firstElementChild(){return this.items[0]},hidden:true};
 const original={menu:choice.menu,position:choice.position,focusItem:choice.focusItem,close:choice.close,refresh:choice.refresh,createElement:doc.createElement};
 let focused;doc.createElement=makeElement;
 choice.menu=menu;choice.position=()=>{};choice.focusItem=item=>{focused=item};choice.close=()=>{choice.active=null;choice.activeGroup=null;menu.hidden=true;return true};choice.refresh=()=>{};
 const originalCount=events.length;
 try{
  choice.active={select};assert(choice.renderOptions());
  assert.deepEqual(menu.items.map(x=>x.dataset.value||x.dataset.choiceGroup),['default','piano','classic']);
  assert.equal(focused.dataset.choiceGroup,'piano');assert.equal(focused.attrs['aria-current'],'true');
  menu.items[2].click();
  assert.equal(choice.activeGroup,classic);assert.equal(focused.dataset.value,'classic1');
  assert.equal(menu.items[0].dataset.choiceBack,'true');assert.equal(select.value,'piano1');assert.equal(events.length,originalCount);
  menu.items[0].click();assert.equal(focused.dataset.choiceGroup,'classic');assert.equal(select.value,'piano1');
  menu.items[1].click();assert.equal(focused.dataset.value,'piano1');assert.equal(focused.attrs['aria-checked'],'true');
  menu.items[2].click();assert.equal(select.value,'piano2');assert.equal(events.length,originalCount+1);assert.equal(menu.hidden,true);
  choice.active={select};choice.renderOptions();menu.items[0].click();assert.equal(select.value,'default');assert.equal(events.length,originalCount+2);
 }finally{choice.active=null;choice.activeGroup=null;doc.createElement=original.createElement;delete original.createElement;Object.assign(choice,original);}
});
console.log('Choice menu: '+groups+' test groups');
