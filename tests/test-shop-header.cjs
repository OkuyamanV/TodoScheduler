const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const test=(name,fn)=>{fn();console.log('PASS',name)};
function setup(){
 const els=new Map(),docListeners={},modalCalls=[];
 const get=id=>{
  if(!els.has(id))els.set(id,{id,textContent:'',hidden:true,attrs:{},listeners:{},keyboardFocus:false,
   setAttribute(k,v){this.attrs[k]=v},addEventListener(k,fn){(this.listeners[k]??=[]).push(fn)},
   matches(q){return q===':focus-visible'&&this.keyboardFocus},contains(el){return el===this}});
  return els.get(id);
 };
 const ctx=vm.createContext({document:{getElementById:get,addEventListener(k,fn){(docListeners[k]??=[]).push(fn)}},
  ModalManager:{open:id=>modalCalls.push(['open',id]),requestClose:id=>modalCalls.push(['close',id])}});
 vm.runInContext(fs.readFileSync(__dirname+'/../docs/script/shopHeader.js','utf8'),ctx);
 const header=vm.runInContext('ShopHeader',ctx);header.init();
 const emit=(target,type,event={})=>{for(const fn of target.listeners[type]??[])fn(event)};
 const doc=(type,event)=>{for(const fn of docListeners[type]??[])fn(event)};
 const button=get('shop-points'),detail=get('shop-points-detail');
 return {get,header,button,detail,emit,doc,docListeners,modalCalls};
}
test('header points start at 0 and cap only the visible number above 9999',()=>{
 const h=setup();assert.equal(h.get('shop-points-count').textContent,'0');
 for(const [points,short,full] of [[9,'9','9'],[20,'20','20'],[999,'999','999'],[9999,'9999','9,999'],[10000,'9999+','10,000'],[Number.MAX_SAFE_INTEGER,'9999+','9,007,199,254,740,991']]){
  h.header.renderBalance(points);
  assert.equal(h.get('shop-points-count').textContent,short);
  assert.equal(h.get('shop-points-full').textContent,full);
  assert.equal(h.detail.textContent,'所持ポイント：'+full);
  assert.equal(h.button.attrs['aria-label'],h.detail.textContent);
 }
});
test('invalid balances do not alter the existing display',()=>{
 const h=setup();h.header.renderBalance(42);
 for(const invalid of [-1,0.5,Infinity,NaN,Number.MAX_SAFE_INTEGER+1,'42',null,undefined]){
  assert.throws(()=>h.header.renderBalance(invalid),{name:'RangeError'});
  assert.equal(h.get('shop-points-count').textContent,'42');
 }
});
test('mouse hover, keyboard focus and Escape reveal/dismiss exact balance',()=>{
 const h=setup();assert.equal(h.detail.hidden,true);
 h.emit(h.button,'pointerenter',{pointerType:'mouse'});assert.equal(h.detail.hidden,false);assert.equal(h.button.attrs['aria-expanded'],'true');
 h.emit(h.button,'pointerleave',{pointerType:'mouse'});assert.equal(h.detail.hidden,true);
 h.button.keyboardFocus=true;h.emit(h.button,'focus');assert.equal(h.detail.hidden,false);
 h.doc('keydown',{key:'Escape'});assert.equal(h.detail.hidden,true);assert.equal(h.button.attrs['aria-expanded'],'false');
 h.emit(h.button,'blur');assert.equal(h.detail.hidden,true);
});
test('touch opens on click only, supports toggle, and outside click closes',()=>{
 const h=setup();h.emit(h.button,'pointerenter',{pointerType:'touch'});assert.equal(h.detail.hidden,true);
 h.emit(h.button,'click');h.doc('click',{target:h.button});assert.equal(h.detail.hidden,false);
 h.emit(h.button,'pointerleave',{pointerType:'touch'});assert.equal(h.detail.hidden,false);
 h.emit(h.button,'click');assert.equal(h.detail.hidden,true);
 h.emit(h.button,'click');h.doc('click',{target:{}});assert.equal(h.detail.hidden,true);assert.equal(h.header.pinned,false);
});
test('shop entrance uses shared modal manager, clears exact balance popover, initializes only once',()=>{
 const h=setup();h.header.init();assert.equal(h.button.listeners.click.length,1);assert.equal(h.docListeners.click.length,1);
 h.emit(h.button,'click');h.get('shop-setup').onclick();assert.equal(h.detail.hidden,true);
 h.get('shop-close').onclick();assert.deepEqual(h.modalCalls,[['open','customization-shop-modal'],['close','customization-shop-modal']]);
});
test('silver coin is theme independent and fixed width reserve includes the icon and five display characters',()=>{
 const base=fs.readFileSync(__dirname+'/../docs/css/base.css','utf8'),css=fs.readFileSync(__dirname+'/../docs/css/components.css','utf8'),html=fs.readFileSync(__dirname+'/../docs/index.html','utf8');
 for(const name of ['background','border','highlight','text']){
  assert.equal([...base.matchAll(new RegExp('--point-coin-'+name+'\\s*:','g'))].length,1);
  assert.ok(css.includes('var(--point-coin-'+name+')'));
 }
 assert.match(css,/#shop-points::before\s*\{[^}]*content: '9999\+';[^}]*visibility: hidden;[^}]*padding-inline-start: calc\(var\(--coin-size\) \+ var\(--point-gap\)\)/);
 assert.match(css,/\.header-icon-button\s*\{[^}]*width: 44px;[^}]*height: 44px;/);
 assert.match(html,/id="shop-setup"[^>]*aria-label="カスタマイズショップ"/);
 assert.match(html,/id="notify-setup"[^>]*aria-label="設定"/);
 assert.ok(html.indexOf('script/shopHeader.js')<html.indexOf('script/main.js'));
});
test('filled storefront uses the existing theme-aware icon mask and preserves icon size',()=>{
 const css=fs.readFileSync(__dirname+'/../docs/css/components.css','utf8');
 const rule=css.match(/\.shop-icon\s*\{([^}]*--shop-mask:[^}]*)\}/)[1];
 const svg=decodeURIComponent(rule.match(/data:image\/svg\+xml,([^\"]+)"/)[1]);
 assert.match(svg,/viewBox='0 0 24 24'/);
 assert.match(svg,/<path fill-rule='evenodd'/);
 assert.doesNotMatch(svg,/fill='none'|stroke=/);
 assert.match(rule,/background-color: currentColor;/);
 assert.match(rule,/-webkit-mask: var\(--shop-mask\) center \/ contain no-repeat;/);
 assert.match(rule,/\bmask: var\(--shop-mask\) center \/ contain no-repeat;/);
 assert.match(css,/\.header-icon-button \.gear-icon,\s*\.header-icon-button \.shop-icon\s*\{[^}]*width: 22px;[^}]*height: 22px;/);
});
