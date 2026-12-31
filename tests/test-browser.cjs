const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),http=require('http'),assert=require('assert/strict');
const legacyNotification=mode=>({useDefault:mode==='default',...Object.fromEntries(['start','end'].map(event=>[event,{inheritMethods:mode==='default',methods:mode==='default'?null:{inApp:mode==='all'||mode===event,sound:mode==='all'||mode===event},sound:'default'}]))});
const site=path.join(__dirname,'../docs');
const server=http.createServer((req,res)=>{
 const p=path.join(site,new URL(req.url,'http://localhost').pathname.replace(/^\//,'')||'index.html');
 if(!p.startsWith(site+path.sep)||!fs.existsSync(p)||fs.statSync(p).isDirectory()){res.statusCode=404;return res.end()}
 res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.wav':'audio/wav','.png':'image/png'})[path.extname(p)]||'application/octet-stream');
 fs.createReadStream(p).pipe(res);
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 // 音声自動再生制限そのものは専用のモックテストで検証。UI操作の回帰テストでは警告を出さない。
 const browser=await chromium.launch({headless:true,args:['--autoplay-policy=no-user-gesture-required'],...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 const weekdays=[0,1,2,3,4,5,6];
 const base={id:'mon',name:'筋トレ',start:'00:00',end:'23:58',taskType:'check',hasTime:true,isCarryOver:true,notifyOverride:'start'};
 const seed=Object.fromEntries(weekdays.map(i=>[i,[]]));
 seed[1]=[base];seed[3]=[{...base,id:'wed',notifyOverride:'none',isCarryOver:false}];seed[5]=[{...base,id:'fri'}];seed[4]=[{...base,id:'other',name:'別Todo'}];
 const pageErrors=[];
 const failures=[];
 // 1ケースの失敗で残りのケースを中断せず、最終的には必ず失敗終了する。
 async function runCase(name,fn){
  try{await fn()}
  catch(error){failures.push(name);console.error('FAIL '+name,error)}
  finally{for(const context of browser.contexts())await context.close()}
 }
 const url='http://127.0.0.1:'+server.address().port;
 async function open(width){
  const ctx=await browser.newContext({viewport:{width,height:760},timezoneId:'Asia/Tokyo'});
  const page=await ctx.newPage();
  await page.clock.setFixedTime(new Date('2026-12-14T12:00:00+09:00'));
  page.on('pageerror',e=>pageErrors.push(String(e)));
  await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
  await page.addInitScript(({seed})=>{if(!localStorage.getItem('weeklyTodo')){localStorage.setItem('weeklyTodo',JSON.stringify(seed));localStorage.setItem('notifyConfig',JSON.stringify({startNotify:false,endNotify:false}));}},{seed});
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.evaluate(()=>App.editTodo(1,'mon'));
  await page.waitForTimeout(140);
  return {page,ctx};
 }
 const top=page=>page.evaluate(()=>ModalManager.getTopModal()?.id??null);
 const storage=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('weeklyTodo')));
 const draft=page=>page.locator('#input-todo-name').inputValue();
 const save=page=>page.locator('#modal-save').click();
 const chooseOption=async(page,select,value)=>{
  const id=typeof select==='string'?select:await select.getAttribute('id');
  await page.evaluate(()=>{
   if(window.__choiceTrace)return;
   window.__choiceTrace=[];
   const getRect=el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom}};
   const scroll=ChoiceMenu.onScroll;
   ChoiceMenu.onScroll=function(target){
    if(this.active&&this.scrollOffsets.has(target)){
     const before=this.scrollOffsets.get(target),after=this.getScrollOffset(target);
     if(after.some((v,i)=>Math.abs(v-before[i])>0.5)){
      const trigger=this.active.trigger;
      const ancestors=[];
      for(let el=trigger;el;el=el.parentElement)ancestors.push({tag:el.tagName,id:el.id,rect:getRect(el),overflowY:getComputedStyle(el).overflowY});
      window.__choiceLastScroll={target:target.id||target.tagName||'document',before,after,ancestors};
     }
    }
    return scroll.call(this,target);
   };
   const close=ChoiceMenu.close;
   ChoiceMenu.close=function(...args){
    if(this.active){
     window.__choiceTrace.push({id:this.active.trigger.id,reason:new Error().stack,focus:document.activeElement?.id||document.activeElement?.dataset.value});
     if(window.__choiceTrace.length>8)window.__choiceTrace.shift();
    }
    return close.apply(this,args);
   };
  });
  await page.locator('#'+id+'-trigger').click();
  const menu=page.locator('#choice-menu');
  assert.equal(await menu.isVisible(),true);
  try{
   const group=await page.locator('#'+id).evaluate((el,v)=>[...el.options].find(opt=>opt.value===v)?.closest('optgroup')?.dataset.category??null,value);
   if(group)await menu.locator('[data-choice-group="'+group+'"]').click({timeout:5000});
   await menu.locator('[data-value="'+value+'"]').click({timeout:5000});
  }catch(error){
   console.error('Choice state',id,value,await page.evaluate(()=>({active:ChoiceMenu.active?.trigger.id??null,focus:document.activeElement?.id||document.activeElement?.dataset.value,topModal:ModalManager.getTopModal()?.id??null,hidden:ChoiceMenu.menu.hidden,closeTrace:window.__choiceTrace,lastScroll:JSON.stringify(window.__choiceLastScroll??null)})));
   throw error;
  }
  assert.equal(await page.locator('#'+id).inputValue(),value);
  assert.equal(await menu.isHidden(),true);
 };
 // 出現アニメーション中の一時的な translateX を、確定位置のはみ出しと混同しない。
 const waitForToastEntry=toast=>toast.evaluate(el=>Promise.all(el.getAnimations().map(animation=>animation.finished)));
 const openConfirm=async(page,name='変更後')=>{
  await page.locator('#input-todo-name').fill(name);
  await save(page);
  assert.equal(await top(page),'weekly-edit-modal');
 };
 try{
  for(const width of [320,390,1024])await runCase('customization shop header '+width+'px',async()=>{
   const isTouch=width<=600;
   const ctx=await browser.newContext({viewport:{width,height:760},timezoneId:'Asia/Tokyo',hasTouch:isTouch,isMobile:isTouch,reducedMotion:'reduce'});
   const page=await ctx.newPage();page.on('pageerror',e=>pageErrors.push(String(e)));
   await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
   await page.clock.setFixedTime(new Date('2026-12-14T12:00:00+09:00'));
   await page.addInitScript(()=>{if(!localStorage.getItem('notifyConfig'))localStorage.setItem('notifyConfig',JSON.stringify({startNotify:false,endNotify:false}));});
   await page.goto(url,{waitUntil:'domcontentloaded'});await page.evaluate(()=>document.fonts.ready);
   const points=page.locator('#shop-points'),detail=page.locator('#shop-points-detail'),shop=page.locator('#shop-setup'),settings=page.locator('#notify-setup');
   assert.equal(await page.locator('#shop-points-count').textContent(),'0');
   const layout=()=>page.evaluate(()=>{
    const measure=id=>{const el=document.querySelector(id),r=el.getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height,sw:el.scrollWidth,cw:el.clientWidth,font:getComputedStyle(el).fontSize}};
    return ['.logo','#shop-points','#shop-setup','#notify-setup'].map(measure);
   });
   const initial=await layout();
   assert.ok(initial.every((e,i)=>e.x>=0&&e.x+e.w<=width+1&&e.sw<=e.cw+1&&(i===0||e.x>=initial[i-1].x+initial[i-1].w-1)),JSON.stringify(initial));
   assert.ok(initial.slice(1).every(e=>e.h>=44));assert.ok(initial.slice(2).every(e=>e.w===44));
   for(const [n,expected] of [[20,'20'],[9999,'9999'],[10000,'9999+'],[Number.MAX_SAFE_INTEGER,'9999+']]){
    await page.evaluate(n=>ShopHeader.renderBalance(n),n);
    assert.equal(await page.locator('#shop-points-count').textContent(),expected);
    assert.deepEqual(await layout(),initial,'header geometry/font must stay fixed across digit changes');
   }
   assert.equal(await detail.isHidden(),true);
   if(isTouch)await points.tap();else await points.hover();
   assert.equal(await detail.isVisible(),true);assert.match(await detail.textContent(),/9,007,199,254,740,991/);
   const bounds=await detail.boundingBox();assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width+1,JSON.stringify(bounds));
   if(isTouch){await points.tap();assert.equal(await detail.isHidden(),true);await points.tap();await page.locator('.logo').tap();}
   else{await page.mouse.move(5,5);assert.equal(await detail.isHidden(),true);await page.keyboard.press('Tab');assert.equal(await points.evaluate(el=>document.activeElement===el),true);assert.equal(await detail.isVisible(),true);await page.keyboard.press('Escape');}
   assert.equal(await detail.isHidden(),true);
   // 全メイン色・モードでコインの色を保持し、ショップと設定の色はメインに連動する。
   const palette=await page.evaluate(()=>{
    const el=document.querySelector('.point-coin'),shop=document.querySelector('#shop-setup'),settings=document.querySelector('#notify-setup'),shopIcon=shop.querySelector('.shop-icon'),gearIcon=settings.querySelector('.gear-icon');
    const css=n=>getComputedStyle(n),coin=()=>[css(el).backgroundColor,css(el).borderTopColor,css(el).color,css(el).boxShadow].join('|');
    const before=coin();let valid=true;
    for(const mode of ['light','dark'])for(const main of ['blue','pink','purple','green','yellow']){
     ColorSettings.apply({main,complete:'light-blue',warning:'red',mode});
     valid&&=coin()===before&&css(shop).backgroundColor===css(settings).borderTopColor&&css(settings).backgroundColor===css(document.querySelector('header')).backgroundColor;
     for(const [icon,button] of [[shopIcon,shop],[gearIcon,settings]]){
      const style=css(icon);
      valid&&=style.backgroundColor===css(button).color&&style.maskImage!=='none'&&style.width==='22px'&&style.height==='22px';
     }
    }
    ColorSettings.apply(TodoStore.colorConfig);return valid;
   });assert.equal(palette,true);
   await shop.click();assert.equal(await top(page),'customization-shop-modal');assert.equal(await page.locator('#shop-points-full').textContent(),'9,007,199,254,740,991');
   await page.locator('#shop-close').click();assert.equal(await top(page),null);
   await settings.click();assert.equal(await top(page),'notify-settings-modal');await page.keyboard.press('Escape');assert.equal(await top(page),null);
   await page.reload({waitUntil:'domcontentloaded'});assert.equal(await page.locator('#shop-points-count').textContent(),'0');
   await ctx.close();console.log('PASS customization shop header '+width+'px: stable width, exact balance, fixed coin, shared modals');
  });
  for(const width of [320,390,1024])await runCase('weekly edit '+width+'px',async()=>{
   const {page,ctx}=await open(width);
   const before=await storage(page);
   await openConfirm(page);
   assert.deepEqual(await storage(page),before);
   assert.equal(await page.locator('#weekly-edit-days [data-idx="1"]').isDisabled(),true);
   assert.equal(await page.locator('#weekly-edit-days [data-idx="1"]').getAttribute('aria-pressed'),'true');
   assert.deepEqual(await page.locator('#weekly-edit-days .active').evaluateAll(els=>els.map(el=>Number(el.dataset.idx))),[1,3,5]);
   const sizes=await page.evaluate(()=>{
    const modal=document.querySelector('#weekly-edit-modal .modal-content');
    const box=modal.getBoundingClientRect();
    const buttons=[...modal.querySelectorAll('.weekly-edit-actions button')].map(b=>({top:b.getBoundingClientRect().top,scroll:b.scrollWidth,client:b.clientWidth,width:b.getBoundingClientRect().width,height:b.getBoundingClientRect().height}));
    const days=[...modal.querySelectorAll('.day-btn')].map(b=>({left:b.getBoundingClientRect().left,right:b.getBoundingClientRect().right,width:b.getBoundingClientRect().width}));
    return {left:box.left,right:box.right,innerWidth,buttons,days};
   });
   assert.ok(sizes.left>=0&&sizes.right<=width+1,JSON.stringify(sizes));
   assert.equal(new Set(sizes.buttons.map(b=>b.top)).size,1,JSON.stringify(sizes));
   assert.ok(sizes.buttons.every(b=>b.scroll<=b.client+1&&b.height>=44),JSON.stringify(sizes));
   assert.ok(sizes.days.every((d,i)=>d.width>=30&&d.left>=sizes.left&&d.right<=sizes.right&&(i===0||d.left>=sizes.days[i-1].right)),JSON.stringify(sizes));
   await page.locator('#weekly-edit-days [data-idx="3"]').click();
   await page.locator('#weekly-edit-cancel').click();
   assert.equal(await top(page),'todo-modal');assert.equal(await draft(page),'変更後');assert.deepEqual(await storage(page),before);
   await save(page);
   await page.keyboard.press('Escape');
   assert.equal(await top(page),'todo-modal');assert.equal(await draft(page),'変更後');
   await save(page);
   await page.mouse.click(5,5);
   assert.equal(await top(page),'todo-modal');assert.deepEqual(await storage(page),before);
   await save(page);
   await page.locator('#weekly-edit-days [data-idx="5"]').click();
   await page.locator('#weekly-edit-days [data-idx="4"]').click();
   await page.locator('#weekly-edit-save').click();
   assert.equal(await top(page),null);
   const after=await storage(page);
   assert.equal(after[1][0].id,'mon');assert.equal(after[1][0].name,'変更後');
   assert.equal(after[3][0].id,'wed');assert.equal(after[3][0].name,'変更後');assert.deepEqual(after[3][0].notifyOverride, legacyNotification('none'));assert.equal(after[3][0].isCarryOver,false);
   assert.deepEqual(after[5],before[5]);
   assert.equal(after[4].length,2);assert.deepEqual(after[4][0],before[4][0]);assert.equal(after[4][1].name,'変更後');assert.deepEqual(after[4][1].notifyOverride, legacyNotification('start'));assert.equal(after[4][1].isCarryOver,true);
   assert.notEqual(after[4][1].id,'mon');
   assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('modal-scroll-locked')),false);
   await page.reload({waitUntil:'domcontentloaded'});assert.deepEqual(await storage(page),after);
   await ctx.close();
   console.log('PASS real browser '+width+'px: layout, locked source, cancel/Esc/backdrop, differential edit/new day/reload');
  });
  await runCase('source-only edit',async()=>{
   const {page,ctx}=await open(390);const before=await storage(page);
   await openConfirm(page,'単体編集');
   await page.locator('#weekly-edit-source-only').click();assert.equal(await top(page),null);
   const after=await storage(page);
   assert.equal(after[1][0].name,'単体編集');assert.deepEqual(after[3],before[3]);assert.deepEqual(after[5],before[5]);
   // no match; single edit saves immediately.
   await page.evaluate(()=>App.editTodo(1,'mon'));await page.waitForTimeout(120);await page.locator('#input-todo-name').fill('単独');await save(page);
   assert.equal(await top(page),null);assert.equal((await storage(page))[1][0].name,'単独');
   // no changes in an actual edit session closes directly.
   await page.evaluate(()=>App.editTodo(3,'wed'));await page.waitForTimeout(120);await save(page);assert.equal(await top(page),null);
   console.log('PASS source-only, no other match, unchanged save');
   await ctx.close();
  });
  await runCase('unsaved confirmation',async()=>{
   const {page,ctx}=await open(390);const before=await storage(page);
   await page.locator('#input-todo-name').fill('閉じる経由');
   await page.keyboard.press('Escape');assert.equal(await top(page),'save-confirm-modal');
   await page.locator('#save-confirm-save').click();assert.equal(await top(page),'weekly-edit-modal');
   assert.deepEqual(await storage(page),before);
   await page.locator('#weekly-edit-cancel').click();assert.equal(await top(page),'todo-modal');assert.equal(await draft(page),'閉じる経由');
   await save(page);await page.locator('#weekly-edit-save').click();assert.equal(await top(page),null);
   const after=await storage(page);assert.equal(after[5][0].name,'閉じる経由');
   console.log('PASS save-confirm chain retains edit draft, then commits');
   await ctx.close();
  });
  for(const width of [320,390])await runCase('touch volume '+width+'px',async()=>{
   // 実際のタッチイベントで、ブラウザの縦スクロールと音量操作の競合を検証する。
   const ctx=await browser.newContext({viewport:{width,height:480},hasTouch:true,isMobile:true,reducedMotion:'reduce',timezoneId:'Asia/Tokyo'});
   const page=await ctx.newPage();
   page.on('pageerror',e=>pageErrors.push(String(e)));
   await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
   await page.goto(url,{waitUntil:'domcontentloaded'});
   await page.locator('#notify-setup').click();
   await page.locator('#settings-section-notification-toggle').click();
   await page.locator('#settings-section-taskCompletion-toggle').click();
   const slider=page.locator('#notify-volume'),surface=page.locator('#notify-volume-touch-surface');
   assert.equal(await surface.isVisible(),true);
   const centerSlider=async()=>{
    await page.evaluate(()=>{
     const body=document.querySelector('#notify-settings-modal .modal-body');
     const rect=document.getElementById('notify-volume').getBoundingClientRect(),b=body.getBoundingClientRect();
     body.scrollTop+=rect.top-b.top-(b.height-rect.height)/2;
    });
    const b=await surface.boundingBox();
    return {left:Math.round(b.x+4),right:Math.round(b.x+b.width-4),center:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2)};
   };
   const cdp=await ctx.newCDPSession(page);
   const touch=async(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'||type==='touchCancel'?[]:[{x,y,id:1}]});
   const volume=()=>slider.inputValue();
   const waitVolume=n=>page.waitForFunction(value=>document.getElementById('notify-volume').value===value,String(n));
   let p=await centerSlider();
   // 50% から100%へのタップ。指を離す前には値は変わらない。
   await touch('touchStart',p.right,p.y);assert.equal(await volume(),'50');
   await touch('touchEnd');await waitVolume(100);
   await touch('touchStart',p.left,p.y);await touch('touchEnd');await waitVolume(0);
   // 横ドラッグ中は連続して変更し、反対端まで移動できる。
   await touch('touchStart',p.left,p.y);
   await touch('touchMove',p.center,p.y);await page.waitForFunction(()=>Number(document.getElementById('notify-volume').value)>40 && Number(document.getElementById('notify-volume').value)<60);
   await touch('touchMove',p.right,p.y);await waitVolume(100);
   await touch('touchEnd');await waitVolume(100);
   // 指を離さずに操作がキャンセルされた場合は、直前の値へ戻る。
   await touch('touchStart',p.right,p.y);await touch('touchMove',p.center,p.y);
   await page.waitForFunction(()=>Number(document.getElementById('notify-volume').value)<70);
   await touch('touchCancel');await waitVolume(100);
   // バー上から縦スワイプし、値が変更されずモーダルの中身だけがスクロールする。
   p=await centerSlider();
   const scrollTop=()=>page.locator('#notify-settings-modal .modal-body').evaluate(el=>el.scrollTop);
   const before=await scrollTop();
   await touch('touchStart',p.left,p.y);assert.equal(await volume(),'100');
   for(const dy of [20,40,65,90]){await touch('touchMove',p.left,p.y-dy);await page.waitForTimeout(40);}
   await touch('touchEnd');
   await page.waitForFunction(initial=>document.querySelector('#notify-settings-modal .modal-body').scrollTop>initial+5,before);
   assert.equal(await volume(),'100');
   assert.equal(await page.locator('#notify-volume-value').textContent(),'100%');
   // タッチ対応端末でのマウスとキーボード操作、保存も確認する。
   p=await centerSlider();
   await page.mouse.move(p.left,p.y);await page.mouse.down();await waitVolume(0);
   await page.mouse.move(p.right,p.y);await page.mouse.up();await waitVolume(100);
   await slider.focus();await page.keyboard.press('ArrowLeft');await waitVolume(99);
   await page.locator('#notify-save-btn').click();
   assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('notifyConfig')).volume),.99);
   await ctx.close();
   console.log('PASS real touch browser '+width+'px: tap, horizontal drag, cancel, vertical scroll, mouse, keyboard and volume save');
  });
  for(const width of [320,390])await runCase('touch check button '+width+'px',async()=>{
   const mode=width===320?'light':'dark',complete=width===320?'light-blue':'light-pink';
   const ctx=await browser.newContext({viewport:{width,height:600},hasTouch:true,isMobile:true,timezoneId:'Asia/Tokyo'});
   const page=await ctx.newPage();page.on('pageerror',e=>pageErrors.push(String(e)));
   // アニメーションの実測ではClock APIでrAF/タイマーを置き換えない。
   await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
   await page.addInitScript(({mode,complete})=>{
    localStorage.setItem('colorConfig',JSON.stringify({main:'blue',complete,warning:'red',mode}));
    localStorage.setItem('notifyConfig',JSON.stringify({startNotify:false,endNotify:false,completeSound:true}));
    const now=new Date(),today=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
    localStorage.setItem('currentTodoList',JSON.stringify({date:now.toDateString(),todos:Array.from({length:9},(_,i)=>({
     id:'check-'+i,name:'テスト '+i,scheduledDate:today,start:'00:00',end:'23:59',
     taskType:'check',hasTime:false,isAdhoc:true,isCarryOver:true,isCompleted:false
    }))}));
   },{mode,complete});
   await page.goto(url,{waitUntil:'domcontentloaded'});
   await page.evaluate(()=>{
    // 実ブラウザのclick/描画/完了処理を変えずに順序と時刻を記録する。
    window.checkTrace={down:{},click:{},done:{},sync:{},activation:{},sounds:[],effects:[]};
    const trace=window.checkTrace;
    document.addEventListener('pointerdown',e=>{
     const button=e.target.closest('.check-btn');if(!button)return;
     trace.down[button.dataset.todoId]={at:performance.now(),pressed:button.classList.contains('is-touch-pressed'),type:e.pointerType};
    });
    document.addEventListener('click',e=>{
     const button=e.target.closest('.check-btn');if(button)trace.click[button.dataset.todoId]=performance.now();
    },true);
    const activate=CheckButtonInteraction.activate;
    CheckButtonInteraction.activate=function(event,button){
     const id=button.dataset.todoId,press=this.press;
     trace.activation[id]={at:performance.now(),type:event.pointerType,detail:event.detail,press:press?.button.dataset.todoId,
      visibleAt:press?.visibleAt,cancelled:press?.cancelled,remaining:this.remaining(press),sameButton:press?.button===button};
     const result=activate.call(this,event,button);
     trace.sync[id]=!!trace.done[id];
     return result;
    };
    const finish=App.completeTodo;
    App.completeTodo=function(id,...args){(trace.done[id]??=[]).push(performance.now());return finish.call(this,id,...args)};
    const sound=SoundManager.playComplete,effect=EffectManager.play;
    SoundManager.playComplete=function(...args){trace.sounds.push(args);return sound.apply(this,args)};
    EffectManager.play=function(...args){trace.effects.push(args);return effect.apply(this,args)};
   });
   const cdp=await ctx.newCDPSession(page);
   const touch=async(type,p)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'||type==='touchCancel'?[]:[{x:p.x,y:p.y,id:1}]});
   const check=i=>page.locator('.check-btn[data-todo-id="check-'+i+'"]');
   const center=async i=>{
    await check(i).scrollIntoViewIfNeeded();const b=await check(i).boundingBox();
    return {x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2)};
   };
   const waitCompleted=id=>page.waitForFunction(id=>TodoStore.currentData.todos.find(t=>t.id===id)?.isCompleted,id);
   const trace=()=>page.evaluate(()=>window.checkTrace);
   const isCompleted=id=>page.evaluate(id=>TodoStore.currentData.todos.find(t=>t.id===id)?.isCompleted,id);
   // 短いタップ：離す前は未完了。少なくとも120ms相当の表示後に一度だけ完了する。
   let p=await center(0);await touch('touchStart',p);await touch('touchEnd');await waitCompleted('check-0');
   let t=await trace();assert.equal(t.down['check-0'].type,'touch');assert.equal(t.down['check-0'].pressed,true);
   assert.equal(t.done['check-0'].length,1);assert.ok(t.done['check-0'][0]-t.down['check-0'].at>=115,JSON.stringify(t));
   // 長押し：40msのトランジションでコンプリート色と押し込みを表示し、離すまで完了しない。
   p=await center(1);await touch('touchStart',p);
   assert.equal(await check(1).evaluate(el=>el.classList.contains('is-touch-pressed')),true);
   assert.ok(await check(1).evaluate(el=>getComputedStyle(el).transitionDuration.split(',').every(d=>Math.abs(parseFloat(d)-0.04)<0.0001)));
   // 実際に描画が始まってから120msを経過したことを確認し、CIのフレーム遅延を
   // 長押し後の余計な待ち時間と混同しない。
   await page.waitForFunction(()=>CheckButtonInteraction.press?.visibleAt!=null&&
    CheckButtonInteraction.remaining(CheckButtonInteraction.press)===0,undefined,{timeout:1500});
   assert.equal(await isCompleted('check-1'),false);
   const style=await check(1).evaluate(el=>{
    const probe=document.createElement('span');probe.style.background='var(--complete-interaction-color)';document.body.append(probe);
    const result={actual:getComputedStyle(el).backgroundColor,expected:getComputedStyle(probe).backgroundColor,transform:getComputedStyle(el).transform};probe.remove();return result;
   });
   assert.equal(style.actual,style.expected);assert.equal(style.transform,'matrix(1, 0, 0, 1, 0, 2)');
   await touch('touchEnd');await waitCompleted('check-1');t=await trace();assert.equal(t.sync['check-1'],true,'long press completes in the click event: '+JSON.stringify(t));
   // 操作中断・スクロールでは完了しない。縦スワイプを妨げない。
   p=await center(2);await touch('touchStart',p);await touch('touchCancel');
   assert.equal(await check(2).evaluate(el=>el.classList.contains('is-touch-pressed')),false);
   assert.equal(await isCompleted('check-2'),false);
   await check(3).evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));p=await center(3);
   const before=await page.evaluate(()=>scrollY);
   await touch('touchStart',p);
   for(const dy of [20,40,65,90]){await touch('touchMove',{x:p.x,y:p.y-dy});await page.waitForTimeout(40);}
   await touch('touchEnd');await page.waitForFunction(before=>scrollY>before+5,before);
   assert.equal(await isCompleted('check-3'),false);
   assert.equal(await check(3).evaluate(el=>el.classList.contains('is-touch-pressed')),false);
   // タッチ対応PCにマウスを接続した場合・キーボードでも従来と同じ即時完了。
   await check(4).click();await waitCompleted('check-4');
   await check(5).focus();await page.keyboard.press('Enter');await waitCompleted('check-5');t=await trace();
   assert.equal(t.sync['check-4'],true,JSON.stringify(t));assert.equal(t.sync['check-5'],true,JSON.stringify(t));
   assert.deepEqual(Object.keys(t.done).sort(),['check-0','check-1','check-4','check-5']);
   assert.ok(Object.values(t.done).every(times=>times.length===1));
   assert.equal(t.sounds.length,4);assert.equal(t.effects.length,4);
   assert.equal(await page.evaluate(()=>CheckButtonInteraction.pending.size),0);
   await ctx.close();console.log('PASS touch check button '+width+'px: instant press, minimum duration, hold, cancel, scroll and mouse/keyboard');
  });
  await runCase('desktop volume',async()=>{
   const ctx=await browser.newContext({viewport:{width:1024,height:760},reducedMotion:'reduce',timezoneId:'Asia/Tokyo'});
   const page=await ctx.newPage();
   page.on('pageerror',e=>pageErrors.push(String(e)));
   await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
   await page.goto(url,{waitUntil:'domcontentloaded'});
   await page.locator('#notify-setup').click();
   await page.locator('#settings-section-notification-toggle').click();
   assert.equal(await page.locator('#notify-volume-touch-surface').isVisible(),false);
   const slider=page.locator('#notify-volume');
   await slider.scrollIntoViewIfNeeded();
   const box=await slider.boundingBox();
   await page.mouse.click(box.x+box.width-4,box.y+box.height/2);
   assert.equal(await slider.inputValue(),'100');
   await slider.focus();await page.keyboard.press('ArrowLeft');
   assert.equal(await slider.inputValue(),'99');
   await ctx.close();
   console.log('PASS desktop browser: native slider and keyboard remain available');
  });
  // 未来のTodo：ネイティブ日付入力、完全な追加・編集・削除経路、狭幅、日替わり。
  for(const width of [320,390,1024])await runCase('future Todo '+width+'px',async()=>{
   const ctx=await browser.newContext({viewport:{width,height:760},timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});
   const page=await ctx.newPage();
   page.on('pageerror',e=>pageErrors.push(String(e)));
   await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
   await page.clock.setFixedTime(new Date('2026-12-14T12:00:00+09:00'));
   // 既存の空データを前提にするケース。初回起動は別の専用ケースで検証。
   await page.addInitScript(()=>{if(localStorage.getItem('notifyConfig')===null)localStorage.setItem('notifyConfig','{}')});
   await page.goto(url,{waitUntil:'domcontentloaded'});
   const section=page.locator('#section-future'), rows=section.locator('.future-todo-row');
   const add=section.getByRole('button',{name:'+ 未来のTodoに追加'});
   const date=page.locator('#input-future-date'), name=page.locator('#input-todo-name');
   const todos=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('currentTodoList')).todos);
   assert.equal(await rows.count(),0);assert.ok(await add.isVisible());
   await add.click();assert.equal(await top(page),'todo-modal');
   assert.equal(await date.getAttribute('type'),'date');
   assert.equal(await date.getAttribute('min'),'2026-12-14');assert.equal(await date.inputValue(),'2026-12-14');
   assert.equal(await page.locator('.time-picker-block').first().evaluate(el=>el.classList.contains('locked')),false);
   const title=page.locator('#modal-title'), warningSlot=page.locator('#todo-error-msg');
   const titleSize=await title.boundingBox();
   const checkHeader=async(message)=>{
    assert.equal(await warningSlot.textContent(),message);
    assert.equal(await warningSlot.locator('br').count(),0);
    const layout=await page.evaluate(()=>{
     const header=document.querySelector('#todo-modal .modal-header'),title=document.getElementById('modal-title'),warning=document.getElementById('todo-error-msg');
     const rect=el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width,height:r.height}};
     return {header:rect(header),title:rect(title),warning:rect(warning),
      titleScroll:title.scrollWidth,titleClient:title.clientWidth,warningScroll:warning.scrollWidth,warningClient:warning.clientWidth};
    });
    assert.ok(Math.abs(layout.title.width-titleSize.width)<=1&&Math.abs(layout.title.height-titleSize.height)<=1,JSON.stringify(layout));
    assert.ok(layout.titleScroll<=layout.titleClient+1&&layout.warningScroll<=layout.warningClient+1,JSON.stringify(layout));
    assert.ok(layout.warning.left>=layout.title.right&&layout.warning.right<=layout.header.right+1&&layout.warning.width>0,JSON.stringify(layout));
   };
   await name.fill('開始のみの長いタスク名を省略する表示確認');
   await chooseOption(page,page.locator('#input-has-time'),'false');
   for(const invalidDate of ['2026-12-13','']){
    await date.fill(invalidDate);await save(page);assert.equal(await top(page),'todo-modal');
    await checkHeader('予定日は今日以降の日付を設定してください');assert.equal((await todos()).length,0);
   }
   await date.fill('2026-12-14');
   await chooseOption(page,page.locator('#input-has-time'),'true');await chooseOption(page,page.locator('#input-task-type'),'duration');
   await page.evaluate(()=>{TodoModal.setTime('start','11:00');TodoModal.setTime('end','12:00')});
   await save(page);assert.equal(await top(page),'todo-modal');assert.ok(await page.locator('#todo-error-msg').isVisible());
   assert.equal((await todos()).length,0);
   await checkHeader('自動完了タイプの終了時間は現在時刻より後に設定してください');
   await page.evaluate(()=>{TodoModal.setTime('start','12:01');TodoModal.setTime('end','12:00')});
   await save(page);assert.equal(await top(page),'todo-modal');
   await checkHeader('終了時間は開始時間よりも後に設定する必要があります');
   assert.equal((await todos()).length,0);
   await chooseOption(page,page.locator('#input-has-time'),'false');await page.evaluate(()=>TodoModal.setTime('start','09:00'));
   await date.fill('2026-12-16');await save(page);assert.equal(await top(page),null);
   assert.equal(await warningSlot.isVisible(),false);
   const [first]=await todos();
   assert.equal(first.scheduledDate,'2026-12-16');assert.equal(first.hasTime,false);
   assert.equal(await rows.count(),1);assert.equal(await rows.first().locator('.future-todo-time').textContent(),'09:00');
   await add.click();await name.fill('時間経過テスト');await date.fill('2026-12-15');
   await chooseOption(page,page.locator('#input-task-type'),'duration');await save(page);
   assert.equal(await rows.count(),2);
   assert.deepEqual(await rows.locator('.future-todo-date').allTextContents(),['2026/12/15','2026/12/16']);
   assert.equal(await rows.first().locator('.future-todo-time').textContent(),'09:00 ～ 10:00');
   assert.equal(await page.locator('#current-list .todo-item').count(),0);

   const sizes=await rows.evaluateAll(els=>els.map(el=>{
    const rect=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,height:r.height,width:r.width}};
    const parts=[...el.children].map(rect);
    const name=el.querySelector('.todo-name'),when=el.querySelector('.future-todo-when');
    return {row:rect(el),parts,nameWidth:name.clientWidth,nameScroll:name.scrollWidth,
      whenWidth:when.clientWidth,whenScroll:when.scrollWidth,typeWidth:el.children[0].clientWidth,typeScroll:el.children[0].scrollWidth};
   }));
   assert.ok(sizes.every(({row,parts,whenWidth,whenScroll,typeWidth,typeScroll})=>row.left>=0&&row.right<=width+1&&row.height<=56&&
    parts.every((p,i)=>p.left>=row.left&&p.right<=row.right&&(i===0||p.left>=parts[i-1].right-1))&&
    whenScroll<=whenWidth+1&&typeScroll<=typeWidth+1),JSON.stringify(sizes));
   if(width===320)assert.ok(sizes[1].nameScroll>sizes[1].nameWidth);
   await chooseOption(page,'current-view-mode','completed');assert.equal(await rows.count(),2);
   await chooseOption(page,'sort-future','end');assert.equal(await rows.count(),2);
   assert.equal(await page.locator('#sort-current').inputValue(),'start');

   // 編集、日付だけの未保存確認、キャンセル、削除確認。
   const firstRow=rows.filter({hasText:'開始のみの長いタスク名'});
   await firstRow.locator('.menu-dots').click();
   assert.deepEqual(await firstRow.locator('.dropdown button').allTextContents(),['編集','削除']);
   await firstRow.getByRole('button',{name:'編集'}).click();assert.equal(await date.inputValue(),'2026-12-16');
   await date.fill('2026-12-17');await page.keyboard.press('Escape');
   assert.equal(await top(page),'save-confirm-modal');await page.locator('#save-confirm-cancel').click();
   assert.equal(await top(page),'todo-modal');await save(page);
   assert.equal((await todos()).find(t=>t.id===first.id).scheduledDate,'2026-12-17');
   await firstRow.locator('.menu-dots').click();await firstRow.getByRole('button',{name:'削除'}).click();
   assert.equal(await top(page),'delete-modal');assert.match(await page.locator('#delete-modal-info').textContent(),/2026\/12\/17/);
   await page.locator('#delete-cancel').click();assert.equal(await rows.count(),2);
   await firstRow.locator('.menu-dots').click();await firstRow.getByRole('button',{name:'削除'}).click();
   await page.locator('#delete-confirm').click();assert.equal(await rows.count(),1);
   assert.ok(!(await todos()).some(t=>t.id===first.id));

   const [remaining]=await todos();await page.reload({waitUntil:'domcontentloaded'});
   assert.equal(await rows.count(),1);assert.equal((await todos())[0].id,remaining.id);
   // 日付が変わっても複製されず、開始時刻を迎えると現在のTodoへ。
   await page.clock.setFixedTime(new Date('2026-12-15T08:59:00+09:00'));
   await page.evaluate(()=>App.tick());assert.equal(await rows.count(),1);
   assert.equal(await page.locator('#current-list .todo-item').count(),0);
   assert.ok(await add.isVisible());assert.equal((await todos())[0].id,remaining.id);
   await page.clock.setFixedTime(new Date('2026-12-15T09:00:00+09:00'));
   await page.evaluate(()=>App.tick());assert.equal(await rows.count(),0);assert.equal(await page.locator('#current-list .todo-item').count(),1);
   assert.equal((await todos())[0].id,remaining.id);
   // 当日の時間経過タイプは終了時刻が現在時刻以前なら無効。未来の開始時刻は保存できる。
   await add.click();await name.fill('今日の予約');assert.equal(await date.inputValue(),'2026-12-15');
   await page.evaluate(()=>{TodoModal.setTime('start','08:00');TodoModal.setTime('end','09:00')});
   await save(page);assert.equal(await top(page),'todo-modal');assert.ok(await page.locator('#todo-error-msg').isVisible());
   await page.evaluate(()=>{TodoModal.setTime('start','09:05');TodoModal.setTime('end','10:00')});
   await save(page);assert.equal(await top(page),null);assert.equal(await rows.count(),1);
   const same=(await todos()).find(t=>t.name==='今日の予約');assert.equal(same.scheduledDate,'2026-12-15');
   await rows.first().locator('.menu-dots').click();await rows.first().getByRole('button',{name:'編集'}).click();
   assert.equal(await date.inputValue(),'2026-12-15');await page.locator('#modal-cancel').click();
   await page.clock.setFixedTime(new Date('2026-12-15T09:05:00+09:00'));
   await page.evaluate(()=>App.tick());assert.equal(await rows.count(),0);assert.equal(await page.locator('#current-list .todo-item').count(),2);
   assert.ok((await todos()).some(t=>t.id===same.id));
   // 現在の単発Todoを延期し、元のIDで未来へ移る。
   const current=page.locator('#current-list .todo-item').filter({hasText:'今日の予約'});
   await current.locator('.menu-dots').click();await current.getByRole('button',{name:'編集'}).click();
   assert.equal(await page.locator('.time-picker-block').first().evaluate(el=>el.classList.contains('locked')),false);
   assert.equal(await date.isVisible(),false);
   await page.evaluate(()=>{TodoModal.setTime('start','10:05');TodoModal.setTime('end','11:00')});
   await save(page);assert.equal(await top(page),null);
   assert.equal(await current.count(),0);assert.equal(await rows.count(),1);
   assert.equal((await todos()).find(t=>t.id===same.id).start,'10:05');
   // 日間由来の当日Todoを延期し、未来での編集は日付固定、削除は再展開防止記録を残す。
   await page.evaluate(()=>{
    TodoStore.saveDaily([TaskFactory.create({id:'reschedule-source',name:'日間延期テスト',start:'08:00',end:'10:00',taskType:'check'})]);App.updateView();
   });
   const source=(await todos()).find(t=>t.fromDailyId==='reschedule-source');
   const currentSource=page.locator('#current-list .todo-item').filter({hasText:'日間延期テスト'});
   await currentSource.locator('.menu-dots').click();await currentSource.getByRole('button',{name:'編集'}).click();
   assert.equal(await page.locator('.time-picker-block').first().evaluate(el=>el.classList.contains('locked')),false);
   await page.evaluate(()=>{TodoModal.setTime('start','11:05');TodoModal.setTime('end','12:00')});
   await save(page);assert.equal(await currentSource.count(),0);
   const delayed=rows.filter({hasText:'日間延期テスト'});
   assert.equal(await delayed.count(),1);assert.equal((await todos()).find(t=>t.id===source.id).isScheduleDetached,true);
   await delayed.locator('.menu-dots').click();await delayed.getByRole('button',{name:'編集'}).click();
   assert.equal(await date.isVisible(),false);
   assert.ok(await page.locator('#input-todo-scheduled-date').isVisible());assert.ok(await page.locator('#input-todo-scheduled-date').isDisabled());
   assert.equal(await page.locator('#input-todo-scheduled-date').inputValue(),'2026/12/15');
   await page.evaluate(()=>TodoModal.setTime('start','11:15'));await save(page);
   assert.equal((await todos()).find(t=>t.id===source.id).start,'11:15');
   await delayed.locator('.menu-dots').click();await delayed.getByRole('button',{name:'削除'}).click();
   await page.locator('#delete-confirm').click();
   assert.equal(await delayed.count(),0);assert.equal((await todos()).find(t=>t.id===source.id).isDeleted,true);
   await page.evaluate(()=>App.updateView());assert.equal((await todos()).filter(t=>t.fromDailyId==='reschedule-source').length,1);
   // 未来で開始を現在時刻以前に変えると、同じIDで現在へ戻り、未完了化でも未来に戻せる。
   const reserved=rows.filter({hasText:'今日の予約'});
   await reserved.locator('.menu-dots').click();await reserved.getByRole('button',{name:'編集'}).click();
   await page.evaluate(()=>{TodoModal.setTime('start','09:05');TodoModal.setTime('end','10:00')});
   await save(page);assert.equal(await reserved.count(),0);assert.equal(await current.count(),1);assert.equal((await todos()).find(t=>t.id===same.id).start,'09:05');
   await current.locator('.menu-dots').click();await current.getByRole('button',{name:'完了',exact:true}).click();
   await chooseOption(page,'current-view-mode','completed');
   await current.locator('.menu-dots').click();await current.getByRole('button',{name:'未完了にする'}).click();
   assert.equal(await page.locator('.time-picker-block').first().evaluate(el=>el.classList.contains('locked')),false);
   await page.evaluate(()=>{TodoModal.setTime('start','11:30');TodoModal.setTime('end','12:30')});
   await save(page);assert.equal(await reserved.count(),1);assert.equal(await current.count(),0);
   const restored=(await todos()).find(t=>t.name==='今日の予約');
   assert.notEqual(restored.id,same.id);assert.equal(restored.isCompleted,false);
   await chooseOption(page,'current-view-mode','incomplete');
   // 現在のTodoの追加は開始時刻の初期値を現在のまま維持し、変更して未来へ保存できる。
   await page.locator('#current-list .add-btn').click();assert.equal(await date.isVisible(),false);
   assert.equal(await page.locator('.time-picker-block').first().evaluate(el=>el.classList.contains('locked')),false);
   assert.equal(await page.evaluate(()=>TodoModal.getTime('start')),'09:05');
   await name.fill('現在から予約');
   await page.evaluate(()=>{TodoModal.setTime('start','12:10');TodoModal.setTime('end','13:00')});
   await save(page);assert.equal(await rows.filter({hasText:'現在から予約'}).count(),1);
   // 未来の追加でも開始済みの当日Todoを保存可能。
   await add.click();await name.fill('未来から開始済み');
   await page.evaluate(()=>{TodoModal.setTime('start','08:00');TodoModal.setTime('end','10:00')});
   await save(page);assert.equal(await top(page),null);
   assert.equal(await page.locator('#current-list .todo-item').filter({hasText:'未来から開始済み'}).count(),1);
   await ctx.close();
   console.log('PASS future Todo '+width+'px: add, validation, date-only dirty, sort/view independence, edit/delete/reload/rollover/layout');
  });
  // 特定日の変更：日間・週間メニューからの登録、初期値、変更済み再選択、削除で通常に戻す。
  for(const width of [320,390,768,1024])await runCase('date override '+width+'px',async()=>{
   const ctx=await browser.newContext({viewport:{width,height:760},timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});
   const page=await ctx.newPage();
   page.on('pageerror',e=>pageErrors.push(String(e)));
   await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
   await page.clock.setFixedTime(new Date('2026-12-14T12:00:00+09:00'));
   // 案内用Todoのない既存環境で、特定日変更の生成データを検証する。
   await page.addInitScript(()=>{if(localStorage.getItem('notifyConfig')===null)localStorage.setItem('notifyConfig','{}')});
   await page.goto(url,{waitUntil:'domcontentloaded'});
   await page.evaluate(()=>{
    TodoStore.saveDaily([TaskFactory.create({id:'daily-override',name:'日間の長い予定名を表示するテスト',start:'13:00',end:'14:00',taskType:'check'})]);
    TodoStore.saveDailyActiveDays([3]);
    const weekly=TodoStore.data;
    weekly[0]=[TaskFactory.create({id:'sunday-override',name:'日曜の予定',start:'13:00',end:'14:00',taskType:'check'})];
    weekly[1]=[TaskFactory.create({id:'weekly-override',name:'週間の予定',start:'13:00',end:'14:00',taskType:'check'})];
    TodoStore.saveWeekly(weekly);App.updateView();
   });
   const daily=page.locator('#daily-list-container .daily-todo-row').first(),weekly=page.locator('#week-grid .saved-todo').filter({hasText:'週間の予定'});
   const rows=page.locator('#section-future .future-todo-row'), date=page.locator('#input-future-date'),name=page.locator('#input-todo-name');
   const getTodos=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('currentTodoList')).todos);
   const openOverride=async row=>{
    await row.locator('.menu-dots').click();
    const menu=row.locator('.dropdown');
    const bounds=await menu.boundingBox();
    assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width+1,JSON.stringify(bounds));
    assert.equal(await menu.getByRole('button',{name:'削除',exact:true}).evaluate(el=>getComputedStyle(el).borderTopWidth),'1px');
    await menu.getByRole('button',{name:'特定日を変更'}).click();
    assert.equal(await top(page),'todo-modal');
    assert.equal(await page.locator('#modal-title').textContent(),'特定日を変更');
   };
   await openOverride(page.locator('#week-grid .saved-todo').filter({hasText:'日曜の予定'}));
   assert.equal(await date.inputValue(),'2026-12-20');await page.locator('#modal-cancel').click();
   await openOverride(daily);assert.equal(await date.inputValue(),'2026-12-16');
   assert.equal(await name.inputValue(),'日間の長い予定名を表示するテスト');
   await date.fill('2026-12-15');await save(page);
   assert.equal(await top(page),'todo-modal');
   assert.match(await page.locator('#todo-error-msg').textContent(),/適用曜日/);
   const layout=await page.evaluate(()=>{
    const h=document.querySelector('#todo-modal .modal-header').getBoundingClientRect(),t=document.getElementById('modal-title').getBoundingClientRect(),w=document.getElementById('todo-error-msg').getBoundingClientRect();
    return {headerRight:h.right,titleRight:t.right,warningLeft:w.left,warningRight:w.right,warningWidth:w.width};
   });
   assert.ok(layout.warningLeft>=layout.titleRight&&layout.warningRight<=layout.headerRight+1&&layout.warningWidth>0);
   await date.fill('2026-12-16');await name.fill('日間の変更後');
   await page.evaluate(()=>{TodoModal.setTime('start','15:00');TodoModal.setTime('end','16:00')});
   await save(page);assert.equal(await top(page),null);assert.equal(await rows.count(),1);
   const [first]=await getTodos();assert.ok(first.isDateOverride&&first.isScheduleDetached);assert.equal(first.fromDailyId,'daily-override');
   await openOverride(daily);assert.equal(await name.inputValue(),'日間の変更後');
   await name.fill('未保存の名前');await date.fill('2026-12-23');
   assert.equal(await top(page),'save-confirm-modal');await page.locator('#save-confirm-cancel').click();
   assert.equal(await name.inputValue(),'未保存の名前');assert.equal(await date.inputValue(),'2026-12-16');
   await date.fill('2026-12-23');await page.locator('#save-confirm-discard').click();
   assert.equal(await name.inputValue(),'日間の長い予定名を表示するテスト');
   await page.locator('#modal-cancel').click();
   await openOverride(weekly);assert.equal(await date.inputValue(),'2026-12-14');
   await date.fill('2026-12-21');await page.evaluate(()=>{TodoModal.setTime('start','15:00');TodoModal.setTime('end','16:00')});
   await save(page);assert.equal(await rows.count(),2);
   await page.reload({waitUntil:'domcontentloaded'});assert.equal(await rows.count(),2);
   const changed=rows.filter({hasText:'日間の変更後'});
   await changed.locator('.menu-dots').click();await changed.getByRole('button',{name:'編集'}).click();
   assert.ok(await date.isHidden());assert.equal(await page.locator('#input-todo-scheduled-date').inputValue(),'2026/12/16');
   await page.locator('#modal-cancel').click();
   await changed.locator('.menu-dots').click();await changed.getByRole('button',{name:'削除'}).click();
   assert.ok(await page.locator('#delete-modal-note').isVisible());await page.locator('#delete-cancel').click();
   assert.equal(await rows.count(),2);
   await changed.locator('.menu-dots').click();await changed.getByRole('button',{name:'削除'}).click();await page.locator('#delete-confirm').click();
   assert.equal(await rows.count(),1);assert.ok(!(await getTodos()).some(t=>t.id===first.id));
   await page.clock.setFixedTime(new Date('2026-12-16T13:00:00+09:00'));await page.evaluate(()=>App.updateView());
   assert.ok((await getTodos()).some(t=>t.fromDailyId==='daily-override'&&t.scheduledDate==='2026-12-16'&&t.start==='13:00'&&!t.isDateOverride));
   await ctx.close();
   console.log('PASS date override '+width+'px: menus, date validation, dirty date switch, future edit, reload, cancellation and normal expansion');
  });
  // 元の適用を失った未来のTodo：常時注意色、確認トースト、複数行への位置案内。
  for(const width of [320,390,1024])await runCase('schedule review '+width+'px',async()=>{
   const ctx=await browser.newContext({viewport:{width,height:760},timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});
   const page=await ctx.newPage();page.on('pageerror',e=>pageErrors.push(String(e)));
   await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
   await page.clock.setFixedTime(new Date('2026-12-14T12:00:00+09:00'));
   await page.goto(url,{waitUntil:'domcontentloaded'});
   await page.evaluate(()=>{
    TodoStore.saveDaily([TaskFactory.create({id:'review-source',name:'元の予定',start:'13:00',end:'14:00',taskType:'check'})]);
    TodoStore.saveDailyActiveDays([3,4]);
    const task=(id,scheduledDate)=>TaskFactory.create({id,name:id,scheduledDate,fromDailyId:'review-source',isScheduleDetached:true,isDateOverride:true,start:'15:00',end:'16:00',hasTime:true,taskType:'check'});
    TodoStore.saveCurrent({...TodoStore.currentData,todos:[task('review-first','2026-12-16'),task('review-other','2026-12-17'),task('review-second','2026-12-23')]});
    TodoStore.notifyConfig.showToast=false;App.updateView();
   });
   const row=id=>page.locator('.future-todo-row[data-todo-id="'+id+'"]');
   const marked=page.locator('.future-todo-row.source-missing'),highlighted=page.locator('.future-todo-row.todo-highlighted');
   const toast=page.locator('.toast-item.toast-attention:not(.exit)'),button=toast.getByRole('button',{name:'確認する'});
   const weekday=page.locator('#daily-header-days [data-idx="3"]');
   const normal=await row('review-other').evaluate(el=>getComputedStyle(el).backgroundColor);
   await weekday.click();assert.equal(await marked.count(),2);assert.match(await toast.innerText(),/2件/);
   const before=await row('review-first').evaluate(el=>({background:getComputedStyle(el).backgroundColor,border:getComputedStyle(el).borderLeftColor,height:el.offsetHeight}));
   assert.notEqual(before.background,normal);
   await waitForToastEntry(toast);
   const bounds=await toast.boundingBox(),actionBounds=await button.boundingBox();
   assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width+1,JSON.stringify(bounds));
   assert.ok(actionBounds.x>=bounds.x&&actionBounds.x+actionBounds.width<=bounds.x+bounds.width+1,JSON.stringify({bounds,actionBounds}));
   await button.focus();await page.keyboard.press('Enter');assert.equal(await highlighted.count(),2);
   const after=await row('review-first').evaluate(el=>({height:el.offsetHeight,shadow:getComputedStyle(el).boxShadow,top:el.getBoundingClientRect().top,bottom:el.getBoundingClientRect().bottom}));
   assert.equal(after.height,before.height);assert.notEqual(after.shadow,'none');assert.ok(after.top>=0&&after.bottom<=760,JSON.stringify(after));
   await page.evaluate(()=>App.updateView());assert.equal(await highlighted.count(),2);
   await page.mouse.wheel(0,80);assert.equal(await highlighted.count(),2);
   await page.locator('#section-future h2').click();assert.equal(await highlighted.count(),0);assert.equal(await marked.count(),2);
   await weekday.click();assert.equal(await marked.count(),0);
   await weekday.click();await toast.locator('.toast-header strong').click();assert.equal(await toast.count(),0);assert.equal(await highlighted.count(),0);
   await weekday.click();await weekday.click();await toast.getByRole('button',{name:'閉じる'}).click();assert.equal(await toast.count(),0);assert.equal(await marked.count(),2);
   await page.reload({waitUntil:'domcontentloaded'});assert.equal(await marked.count(),2);assert.equal(await toast.count(),0);
   await weekday.click();assert.equal(await marked.count(),0);assert.equal(await row('review-first').evaluate(el=>getComputedStyle(el).backgroundColor),normal);
   // 元スケジュールの削除経路でも、予約は残り、確認対象は全件になる。
   const daily=page.locator('#daily-list-container .daily-todo-row').first();
   await daily.locator('.menu-dots').click();await daily.getByRole('button',{name:'削除'}).click();await page.locator('#delete-cancel').click();assert.equal(await toast.count(),0);
   await daily.locator('.menu-dots').click();await daily.getByRole('button',{name:'削除'}).click();await page.locator('#delete-confirm').click();
   assert.equal(await marked.count(),3);assert.match(await toast.innerText(),/3件/);
   await page.evaluate(()=>NotifySettingsModal.open());await button.click();assert.equal(await highlighted.count(),0);assert.equal(await top(page),'notify-settings-modal');
   await page.evaluate(()=>ModalManager.close('notify-settings-modal'));assert.equal(await highlighted.count(),3);
   await ctx.close();console.log('PASS schedule review '+width+'px: attention colors, buttons, keyboard, viewport scroll, highlight lifetime, reload and deletion');
  });
  // すべてのselectを共通化し、モーダル内のメニュー配置・スクロール・無効化・開閉を実UIで検証。
  for(const width of [320,390,1024])await runCase('shared modal choices '+width+'px',async()=>{
   const ctx=await browser.newContext({viewport:{width,height:420},timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});
   const page=await ctx.newPage();page.on('pageerror',e=>pageErrors.push(String(e)));
   await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
   await page.clock.setFixedTime(new Date('2026-12-14T12:00:00+09:00'));
   await page.addInitScript(()=>{
    localStorage.setItem('notifyConfig',JSON.stringify({startNotify:true,endNotify:true,startInApp:true,endInApp:true,startSoundEnabled:true,endSoundEnabled:true,startSound:'game4',endSound:'piano2'}));
   });
   await page.goto(url,{waitUntil:'domcontentloaded'});
   const c=id=>page.locator('#'+id),menu=c('choice-menu'),trigger=id=>c(id+'-trigger');
   const openSection=async id=>{const b=c('settings-section-'+id+'-toggle');if(await b.getAttribute('aria-expanded')!=='true')await b.click()};
   const visibleMenu=()=>page.evaluate(()=>{const el=document.getElementById('choice-menu');const r=el.getBoundingClientRect();return {host:el.parentElement.id,left:r.left,right:r.right,top:r.top,bottom:r.bottom,height:r.height,scroll:el.scrollTop,scrollHeight:el.scrollHeight,clientHeight:el.clientHeight,inert:el.inert}});
   const controls=await page.locator('select').evaluateAll(els=>els.map(el=>({id:el.id,hidden:el.hidden,trigger:document.getElementById(el.id+'-trigger')?.getAttribute('aria-haspopup')})));
   assert.equal(controls.length,16);assert.ok(controls.every(el=>el.hidden&&el.trigger==='menu'));
   assert.equal(await menu.count(),1);
   await c('notify-setup').click();await openSection('notification');
   await trigger('notify-start-sound').scrollIntoViewIfNeeded();
   await trigger('notify-start-sound').click();
   assert.equal(await menu.isVisible(),true);
   let r=await visibleMenu();assert.equal(r.host,'notify-settings-modal');assert.equal(r.inert,false);
   assert.ok(r.left>=0&&r.right<=width+1&&r.top>=0&&r.bottom<=421&&r.height>0,JSON.stringify(r));
   const group=menu.locator('[data-choice-group="game"]');
   assert.equal(await group.getAttribute('aria-current'),'true');
   assert.equal(await group.evaluate(el=>document.activeElement===el),true);
   assert.deepEqual(await menu.locator('[data-choice-group]').evaluateAll(els=>els.map(el=>el.dataset.choiceGroup)),['piano','game','everyday','classic','japan']);
   assert.equal(await menu.locator('[data-value]').count(),0);
   // 種類の移動と戻るだけでは選択値も保存も変更しない。
   await page.keyboard.press('ArrowRight');
   assert.equal(await menu.locator('[data-choice-back]').count(),1);
   assert.equal(await c('notify-start-sound').inputValue(),'game4');
   const selected=menu.locator('[aria-checked="true"]');
   assert.equal(await selected.getAttribute('data-value'),'game4');
   r=await visibleMenu();
   assert.equal(await selected.evaluate(el=>document.activeElement===el),true);
   const bounds=await selected.boundingBox();assert.ok(bounds.y>=r.top-1&&bounds.y+bounds.height<=r.bottom+1);
   if(r.scrollHeight>r.clientHeight)assert.ok(r.scroll>0,'scroll selected item into view');
   await menu.evaluate(el=>{el.scrollTop=0;el.dispatchEvent(new Event('scroll'))});
   assert.equal(await menu.isVisible(),true);
   await page.keyboard.press('Home');await page.keyboard.press('End');assert.equal(await selected.evaluate(el=>document.activeElement===el),true);
   await page.keyboard.press('ArrowLeft');
   assert.equal(await group.evaluate(el=>document.activeElement===el),true);
   await menu.locator('[data-choice-group="classic"]').click();
   assert.deepEqual(await menu.locator('[data-value]').evaluateAll(els=>els.map(el=>el.dataset.value)),['classic1','classic2','classic3','classic4']);
   await menu.locator('[data-choice-back]').click();
   assert.equal(await c('notify-start-sound').inputValue(),'game4');
   await page.keyboard.press('Escape');assert.equal(await menu.isHidden(),true);assert.equal(await top(page),'notify-settings-modal');
   assert.equal(await trigger('notify-start-sound').evaluate(el=>el===document.activeElement),true);
   // Dark backdrop closes the menu only, regardless of the modal's dirty state.
   await trigger('notify-start-sound').click();await page.mouse.click(1,1);
   assert.equal(await menu.isHidden(),true);assert.equal(await top(page),'notify-settings-modal');
   // When a nested modal opens, the shared menu cannot remain above it or inert in the wrong place.
   await trigger('notify-start-sound').click();
   await page.evaluate(()=>ModalManager.open('data-management-modal'));
   assert.equal(await menu.isHidden(),true);assert.equal(await top(page),'data-management-modal');
   await page.evaluate(()=>ModalManager.close('data-management-modal'));
   await trigger('notify-start-sound').click();assert.equal((await visibleMenu()).host,'notify-settings-modal');
   await page.keyboard.press('Escape');
   await chooseOption(page,'notify-start-sound','piano3');
   assert.equal(await trigger('notify-start-sound').locator('.choice-label').textContent(),'実りのよろこび');
   await c('notify-start-sound-enabled').uncheck();assert.equal(await trigger('notify-start-sound').isDisabled(),true);
   await c('notify-start-sound-enabled').check();assert.equal(await trigger('notify-start-sound').isDisabled(),false);
   await trigger('notify-start-sound').click();
   // fixedのモーダルはスクロールロックされた背面のbody/htmlとは区別する。
   const geometry=await page.evaluate(()=>{
    const trigger=ChoiceMenu.active.trigger;
    const ancestors=[];
    for(let el=trigger;el;el=el.parentElement) {
     const r=el.getBoundingClientRect(),s=getComputedStyle(el);
     ancestors.push({id:el.id,tag:el.tagName,top:r.top,bottom:r.bottom,overflowY:s.overflowY});
    }
    return {visible:ChoiceMenu.isAnchorVisible(trigger),ancestors};
   });
   assert.equal(geometry.visible,true,JSON.stringify(geometry));
   // 自動的な小さな位置補正は選択を継続できる。ユーザーの背面ホイールでは閉じる。
   await page.locator('#notify-settings-modal .modal-body').evaluate(el=>{el.scrollTop+=el.scrollTop>5?-2:2});
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   assert.equal(await menu.isVisible(),true);
   await page.mouse.move(1,1);
   await page.mouse.wheel(0,100);
   await page.waitForFunction(()=>document.getElementById('choice-menu').hidden);
   await c('notify-cancel').click();assert.equal(await top(page),null);
   await c('notify-setup').click();await openSection('notification');
   assert.equal(await c('notify-start-sound').inputValue(),'game4');
   assert.equal(await trigger('notify-start-sound').locator('.choice-label').textContent(),'ファンファーレ');
   await c('notify-cancel').click();
   // Todo編集時間モードの連動・個別通知音の初期化も共通メニューで操作できる。
   await page.evaluate(()=>App.addFutureTodo());
   // 開いた直後の遅延フォーカスや時刻ホイールのscroll通知が選択メニューを閉じないこと。
   await trigger('input-task-type').click();
   await page.evaluate(()=>{TodoModal.focusName();document.getElementById('start-hour').dispatchEvent(new Event('scroll'))});
   await page.waitForTimeout(100);
   assert.equal(await menu.isVisible(),true,'delayed name autofocus must not dismiss the menu');
   await menu.locator('[data-value="check"]').click({timeout:5000});
   assert.equal(await c('input-task-type').inputValue(),'check');
   assert.equal(await menu.isHidden(),true);
   await chooseOption(page,'input-has-time','false');
   assert.equal(await trigger('input-task-type').isDisabled(),true);
   assert.equal(await trigger('input-task-type').locator('.choice-label').textContent(),'チェックして完了');
   await chooseOption(page,'input-has-time','true');
   assert.equal(await trigger('input-task-type').isDisabled(),false);
   await page.locator('label:has(#todo-notify-default)').click();
   await chooseOption(page,'todo-notify-start-sound','piano4');
   assert.equal(await trigger('todo-notify-start-sound').locator('.choice-label').textContent(),'勇気の行進');
   await c('modal-cancel').click();assert.equal(await top(page),null);
   assert.equal(await menu.count(),1);assert.equal(await menu.isHidden(),true);
   await ctx.close();
   console.log('PASS shared modal choices '+width+'px: all selects, viewport clipping, scrolling, keyboard, backdrop, nested modals, disabled and draft sync');
  });
  // スキップの実UI。狭幅、未保存確認、期間競合の2導線、解除と日替わり。
  for(const width of [320,390,768,1024])await runCase('schedule skip '+width+'px',async()=>{
   const ctx=await browser.newContext({viewport:{width,height:760},timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});
   const page=await ctx.newPage();page.on('pageerror',e=>pageErrors.push(String(e)));
   await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
   await page.clock.setFixedTime(new Date('2026-12-14T12:00:00+09:00'));
   await page.goto(url,{waitUntil:'domcontentloaded'});
   await page.evaluate(()=>{
    TodoStore.saveDaily([TaskFactory.create({id:'skip-source',name:'日間スキップ確認',start:'13:00',end:'14:00',taskType:'check',isCarryOver:true})]);
    TodoStore.saveDailyActiveDays([1,3,4]);
    const data=TodoStore.data;data[1]=[TaskFactory.create({id:'skip-week',name:'週間スキップ確認',start:'15:00',end:'16:00',taskType:'check'})];TodoStore.saveWeekly(data);
    const task=(id,scheduledDate)=>TaskFactory.create({id,name:id,scheduledDate,fromDailyId:'skip-source',isScheduleDetached:true,isDateOverride:true,start:'15:00',end:'16:00',hasTime:true,taskType:'check',isCarryOver:true});
    TodoStore.saveCurrent({...TodoStore.currentData,todos:[task('skip-first','2026-12-16'),task('skip-second','2026-12-17')]});
    TodoStore.notifyConfig.showToast=false;App.updateView();
   });
   const daily=page.locator('#daily-list-container .daily-todo-row').filter({hasText:'日間スキップ確認'});
   const weekly=page.locator('#week-grid .saved-todo').filter({hasText:'週間スキップ確認'});
   const start=page.locator('#skip-start-date'),end=page.locator('#skip-end-date');
   const reset=page.locator('#skip-reset'),saveSkip=page.locator('#skip-save'),cancel=page.locator('#skip-cancel');
   const modal=page.locator('#schedule-skip-modal'),toast=page.locator('.toast-item[id^="toast-skip-conflict-"]:not(.exit)');
   const skipped=page.locator('.future-todo-row.schedule-skipped'),highlighted=page.locator('.future-todo-row.todo-highlighted');
   const openSkip=async(row,configured=false)=>{
     const trigger=row.locator('.menu-dots'),dot=trigger.locator('.skip-trigger-mark');
     assert.equal(await dot.count(),configured?1:0);
     if(configured){
       assert.match(await trigger.getAttribute('aria-label'),/スキップ期間設定中/);
       assert.match(await trigger.getAttribute('title'),/スキップ期間：/);
       await trigger.scrollIntoViewIfNeeded();
       const badge=await dot.boundingBox(),area=await trigger.boundingBox();
       assert.ok(badge.width===8&&badge.height===8&&badge.x+badge.width/2>area.x+area.width/2&&badge.y+badge.height/2<area.y+area.height/2,JSON.stringify({badge,area}));
       // ドットが重なった座標でもメニュー本来の操作になる。
       await trigger.click({position:{x:badge.x-area.x+badge.width/2,y:badge.y-area.y+badge.height/2}});
     }else{
       await trigger.click();
     }
     const menu=row.locator('.dropdown'),bounds=await menu.boundingBox();
     assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width+1,JSON.stringify(bounds));
     const skipButton=menu.getByRole('button',{name:configured?'予定をスキップ（設定中）':'予定をスキップ',exact:true});
     const calendar=skipButton.locator('svg.skip-menu-mark');
     assert.equal(await calendar.count(),configured?1:0);
     if(configured){
       const icon=await calendar.boundingBox(),button=await skipButton.boundingBox();
       assert.ok(icon.width>0&&icon.height>0&&icon.x>button.x+button.width/2&&icon.x+icon.width<=button.x+button.width,JSON.stringify({icon,button}));
       assert.equal(await calendar.getAttribute('aria-hidden'),'true');
     }
     await skipButton.click();
     assert.equal(await top(page),'schedule-skip-modal');
   };
   await weekly.locator('.menu-dots').press('Enter');assert.ok(await weekly.locator('.dropdown').isVisible());
   await weekly.locator('.menu-dots').press('Space');assert.equal(await weekly.locator('.dropdown').isVisible(),false);
   await openSkip(weekly);assert.equal(await start.inputValue(),'');await start.fill('2026-12-14');await end.fill('2026-12-14');await saveSkip.click();assert.equal(await top(page),null);
   await openSkip(weekly,true);assert.equal(await start.inputValue(),'2026-12-14');await reset.click();await saveSkip.click();
   assert.equal(await weekly.locator('.skip-trigger-mark').count(),0);
   await openSkip(daily);assert.equal(await start.inputValue(),'');assert.equal(await end.inputValue(),'');assert.ok(await reset.isDisabled());
   for(const element of [modal.locator('.modal-content'),start,end,reset,saveSkip]){
     const rect=await element.boundingBox();assert.ok(rect.x>=0&&rect.x+rect.width<=width+1,JSON.stringify(rect));
   }
   await start.fill('2026-12-17');await end.fill('2026-12-16');await saveSkip.click();assert.match(await page.locator('#skip-error').innerText(),/終了日/);
   await page.keyboard.press('Escape');assert.equal(await top(page),'save-confirm-modal');await page.locator('#save-confirm-cancel').click();assert.equal(await top(page),'schedule-skip-modal');
   await start.fill('2026-12-16');await end.fill('2026-12-17');await saveSkip.click();
   assert.equal(await skipped.count(),2);assert.match(await skipped.first().locator('.future-todo-type').innerText(),/スキップ/);
   assert.match(await toast.innerText(),/2件/);
   await waitForToastEntry(toast);
   for(const button of await toast.locator('.toast-action').all()){
     const rect=await button.boundingBox();assert.ok(rect.x>=0&&rect.x+rect.width<=width+1,JSON.stringify(rect));
   }
   await toast.getByRole('button',{name:'変更した日程へ'}).click();assert.equal(await highlighted.count(),2);
   await page.evaluate(()=>App.updateView());assert.equal(await highlighted.count(),2);
   await page.locator('#section-future h2').click();assert.equal(await highlighted.count(),0);
   await openSkip(daily,true);assert.equal(await start.inputValue(),'2026-12-16');await reset.click();await cancel.click();assert.equal(await skipped.count(),2);
   await page.reload({waitUntil:'domcontentloaded'});assert.equal(await skipped.count(),2);assert.equal(await toast.count(),0);
   assert.equal(await daily.locator('.skip-trigger-mark').count(),1);
   // 期間変更で再度案内、設定ボタンから直接戻る。
   await openSkip(daily,true);await end.fill('2026-12-18');await saveSkip.click();await toast.getByRole('button',{name:'スキップ設定へ'}).click();assert.equal(await top(page),'schedule-skip-modal');assert.equal(await end.inputValue(),'2026-12-18');
   await reset.click();await saveSkip.click();assert.equal(await skipped.count(),0);
   assert.equal(await daily.locator('.skip-trigger-mark').count(),0);
   await openSkip(daily);await start.fill('2026-12-16');await end.fill('2026-12-17');await saveSkip.click();
   await toast.getByRole('button',{name:'閉じる'}).click();
   await page.clock.setFixedTime(new Date('2026-12-16T15:30:00+09:00'));await page.evaluate(()=>App.updateView());assert.equal(await skipped.count(),2);
   assert.equal(await page.locator('#current-list .todo-item').filter({hasText:'skip-first'}).count(),0);
   await page.clock.setFixedTime(new Date('2026-12-18T12:00:00+09:00'));await page.evaluate(()=>App.updateView());assert.equal(await skipped.count(),0);
   assert.equal(await page.evaluate(()=>TodoStore.dailyData[0].skipPeriod),undefined);
   assert.equal(await daily.locator('.skip-trigger-mark').count(),0);
   assert.equal(await page.evaluate(()=>TodoStore.currentData.todos.some(t=>['skip-first','skip-second'].includes(t.id))),false);
   await ctx.close();console.log('PASS schedule skip '+width+'px: modal, dates, reset, conflicts, navigation and rollover');
  });
  for(const width of [320,390,1024])await runCase('notification settings '+width+'px',async()=>{
   const ctx=await browser.newContext({viewport:{width,height:760},timezoneId:'Asia/Tokyo'});
   const page=await ctx.newPage();
   page.on('pageerror',e=>pageErrors.push(String(e)));
   await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
   await page.clock.setFixedTime(new Date('2026-12-14T12:00:00+09:00'));
   await page.addInitScript(()=>{if(!localStorage.getItem('notifyConfig'))localStorage.setItem('notifyConfig',JSON.stringify({startNotify:true,startSound:'none',endNotify:false,endSound:'piano3'}))});
   await page.goto(url,{waitUntil:'domcontentloaded'});
   const control=id=>page.locator('#'+id);
   await control('notify-setup').click();await control('settings-section-notification-toggle').click();
   assert.equal(await control('notify-start-in-app').isChecked(),true);
   assert.equal(await control('notify-start-sound-enabled').isChecked(),false);
   assert.equal(await control('notify-start-sound').isDisabled(),true);assert.equal(await control('notify-start-sound-trigger').isDisabled(),true);
   assert.equal(await control('notify-end-details').isVisible(),false);
   await control('notify-start-in-app').uncheck();
   assert.equal(await control('notify-start-empty').isVisible(),true);
   await control('notify-start-sound-enabled').check();
   await chooseOption(page,control('notify-start-sound'),'classic3');
   assert.equal(await control('notify-start-sound-trigger').locator('.choice-label').textContent(),'ピアノソナタ K.545 第1楽章');
   assert.equal(await control('notify-start-empty').isVisible(),false);
   await control('notify-save-btn').click();
   await page.evaluate(()=>App.addFutureTodo());
   await page.waitForTimeout(100);
   await control('input-todo-name').fill('通知テスト');
   await control('input-future-date').fill('2026-12-15');
   await page.locator('label:has(#todo-notify-default)').click();
   assert.equal(await control('todo-notify-start-sound-enabled').isChecked(),true);
   assert.equal(await control('todo-notify-start-in-app').isChecked(),false);
   assert.equal(await control('todo-notify-end-sound-enabled').isChecked(),false);
   // 通知方法の継承はトグル、実際の通知手段はチェックボックスのまま。
   for(const event of ['start','end']){
     const inherit=control('todo-notify-'+event+'-inherit');
     const row=page.locator('.notification-inherit-row').filter({has:inherit});
     const toggle=row.locator('.toggle-slider');
     const title=row.locator(':scope > span');
     const inApp=control('todo-notify-'+event+'-in-app');
     const sound=control('todo-notify-'+event+'-sound-enabled');
     assert.equal(await inherit.getAttribute('role'),'switch');
     assert.equal(await inherit.isChecked(),true);
     assert.equal(await inApp.isDisabled(),true);
     assert.equal(await sound.isDisabled(),true);
     const [rowBox,titleBox,toggleBox]=await Promise.all([row.boundingBox(),title.boundingBox(),toggle.boundingBox()]);
     assert.ok(rowBox&&titleBox&&toggleBox);
     assert.ok(Math.abs(titleBox.y+titleBox.height/2-toggleBox.y-toggleBox.height/2)<=1,'notification method title and switch must stay on one line');
     assert.ok(Math.abs((rowBox.x+rowBox.width)-(toggleBox.x+toggleBox.width))<=1,'notification switch must be right aligned');
     assert.ok(toggleBox.x>=titleBox.x+titleBox.width&&toggleBox.x+toggleBox.width<=width+1);
     assert.equal(toggleBox.width,42);
     assert.equal(toggleBox.height,22);
     await toggle.click();
     assert.equal(await inherit.isChecked(),false);
     assert.equal(await inApp.isDisabled(),false);
     assert.equal(await sound.isDisabled(),false);
     await inApp.check();
     // テキストもクリック可能。継承に戻しても個別指定した値は保持する。
     await row.getByText('デフォルト',{exact:true}).click();
     assert.equal(await inherit.isChecked(),true);
     assert.equal(await inApp.isChecked(),false);
     assert.equal(await inApp.isDisabled(),true);
     await inherit.focus();
     await page.keyboard.press('Space');
     assert.equal(await inherit.isChecked(),false);
     assert.equal(await inApp.isChecked(),true);
     assert.equal(await inApp.isDisabled(),false);
     if(event==='end'){
       await toggle.click();
       assert.equal(await inherit.isChecked(),true);
       assert.equal(await inApp.isDisabled(),true);
     }
   }
   await chooseOption(page,control('todo-notify-start-sound'),'japan4');
   await page.evaluate(()=>{window.previewed=[];SoundManager.playPreview=id=>window.previewed.push(id)});
   await control('todo-preview-start').click();
   await chooseOption(page,control('todo-notify-start-sound'),'default');
   await control('todo-preview-start').click();
   assert.deepEqual(await page.evaluate(()=>window.previewed),['japan4','classic3']);
   await chooseOption(page,control('todo-notify-start-sound'),'japan4');
   await chooseOption(page,control('input-has-time'),'false');assert.equal(await control('todo-notify-end-group').isVisible(),false);
   await chooseOption(page,control('input-has-time'),'true');assert.equal(await control('todo-notify-end-group').isVisible(),true);
   for(const id of ['todo-notify-start-in-app','todo-notify-start-sound-trigger','todo-preview-start','todo-notify-end-sound-trigger','todo-preview-end']){
     const rect=await control(id).boundingBox();assert.ok(rect&&rect.x>=0&&rect.x+rect.width<=width+1,id+' overflow');
   }
   await control('modal-save').click();assert.equal(await top(page),null);
   const task=await page.evaluate(()=>TodoStore.currentData.todos.find(t=>t.name==='通知テスト'));
   assert.ok(task);assert.equal(task.notifyOverride.start.sound,'japan4');assert.equal(task.notifyOverride.start.inheritMethods,false);assert.equal(task.notifyOverride.start.methods.inApp,true);assert.equal(task.notifyOverride.end.inheritMethods,true);
   await page.reload({waitUntil:'domcontentloaded'});
   assert.deepEqual(await page.evaluate(()=>TodoStore.currentData.todos.find(t=>t.name==='通知テスト').notifyOverride),task.notifyOverride);
   assert.equal(await page.evaluate(()=>TodoStore.notifyConfig.startSound),'classic3');
   await ctx.close();console.log('PASS notification settings '+width+'px: migration, controls, inheritance, preview, layout, save and reload');
  });
  // 設定画面の子設定・関連操作のグループ化・共通プレビューボタンを狭幅でも検証する。
  for(const width of [300,320,390,1024])await runCase('settings child layout '+width+'px',async()=>{
   const ctx=await browser.newContext({viewport:{width,height:760},timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});
   const page=await ctx.newPage();page.on('pageerror',e=>pageErrors.push(String(e)));
   await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
   await page.clock.setFixedTime(new Date('2026-12-14T12:00:00+09:00'));
   await page.addInitScript(()=>{
    localStorage.setItem('taskConfig',JSON.stringify({skipMissedTasks:true,maxMissedTaskDays:3}));
    localStorage.setItem('notifyConfig',JSON.stringify({startNotify:false,endNotify:false,startInApp:true,endInApp:true,startSoundEnabled:true,endSoundEnabled:true,completeSound:true,fullCompleteSound:true}));
   });
   await page.goto(url,{waitUntil:'domcontentloaded'});
   const control=id=>page.locator('#'+id);
   const toggle=id=>page.locator('label:has(#'+id+')').click();
   const showSection=async id=>{const button=control('settings-section-'+id+'-toggle');if(await button.getAttribute('aria-expanded')!=='true')await button.click()};
   const centerY=b=>b.y+b.height/2;
   const sameLine=(a,b)=>Math.abs(centerY(a)-centerY(b))<=1;
   const fits=(box,row)=>box.x>=row.x-1&&box.x+box.width<=row.x+row.width+1;
   const childStyle=el=>el.evaluate(n=>{const css=getComputedStyle(n);return [css.paddingInlineStart,css.borderInlineStartWidth,css.borderInlineStartColor]});
   await control('notify-setup').click();
   await showSection('taskManagement');
   const days=control('max-missed-task-days-group'),parent=page.locator('#notify-settings-modal .settings-child-parent');
   assert.equal(await days.isVisible(),false);
   assert.equal(await parent.evaluate(el=>getComputedStyle(el).marginBottom),'14px');
   await toggle('skip-missed-tasks-toggle');
   assert.equal(await days.isVisible(),true);
   assert.equal(await parent.evaluate(el=>getComputedStyle(el).marginBottom),'6px');
   const [pad,border,color]=await childStyle(days);assert.equal(pad,'8px');assert.equal(border,'2px');
   assert.equal(color,await page.locator('#notify-settings-modal .modal-header').evaluate(el=>getComputedStyle(el).borderBottomColor));
   await control('missed-task-days-increase').click();assert.equal(await control('missed-task-days-value').innerText(),'4日');
   await toggle('skip-missed-tasks-toggle');assert.equal(await days.isVisible(),false);
   await showSection('notification');
   for(const event of ['start','end']){
    const details=control('notify-'+event+'-details');
    assert.equal(await details.isVisible(),false);
    await toggle('notify-'+event+'-toggle');
    assert.equal(await details.isVisible(),true);
    assert.deepEqual(await childStyle(details),[pad,border,color]);
    assert.equal(await details.evaluate(el=>getComputedStyle(el).marginTop),'5px');
    const row=details.locator('.notification-method-row'),title=row.locator(':scope > span');
    const group=row.locator('.settings-notification-method-options');
    const [first,second]=await group.locator('.notification-checkbox').all();
    const [rowBox,titleBox,groupBox,firstBox,secondBox]=await Promise.all([row.boundingBox(),title.boundingBox(),group.boundingBox(),first.boundingBox(),second.boundingBox()]);
    assert.ok(sameLine(firstBox,secondBox),'both notification methods must stay together at '+width);
    assert.ok(Math.abs(secondBox.x-firstBox.x-firstBox.width-8)<=1,'methods must be left aligned with 8px gap');
    assert.ok(Math.abs(firstBox.x-groupBox.x)<=1&&fits(groupBox,rowBox),'checkbox group must fit its row');
    if(!sameLine(titleBox,groupBox)){
     assert.ok(titleBox.y+titleBox.height<=groupBox.y+1&&Math.abs(rowBox.x-groupBox.x)<=1,'only title may wrap');
    }
    if(width===1024)assert.ok(sameLine(titleBox,groupBox),'wide notification methods remain inline');
    const fontSize=await first.evaluate(el=>parseFloat(getComputedStyle(el).fontSize)/parseFloat(getComputedStyle(document.documentElement).fontSize));
    assert.ok(Math.abs(fontSize-.9)<.01,'notification text must not shrink');
    const soundRow=details.locator('.notification-sound-row'),soundLabel=soundRow.locator(':scope > label');
    const soundControls=soundRow.locator('.settings-notification-sound-controls');
    const select=control('notify-'+event+'-sound-trigger'),preview=control('btn-preview-'+event);
    const [soundRowBox,labelBox,controlsBox,selectBox,buttonBox]=await Promise.all([soundRow.boundingBox(),soundLabel.boundingBox(),soundControls.boundingBox(),select.boundingBox(),preview.boundingBox()]);
    assert.ok(sameLine(selectBox,buttonBox)&&Math.abs(buttonBox.x-selectBox.x-selectBox.width-8)<=1,'select and preview must stay together');
    assert.ok(fits(controlsBox,soundRowBox)&&fits(selectBox,controlsBox)&&fits(buttonBox,controlsBox),'sound controls must fit their row');
    if(!sameLine(labelBox,controlsBox)){
     assert.ok(labelBox.y+labelBox.height<=controlsBox.y+1&&Math.abs(soundRowBox.x-controlsBox.x)<=1,'only sound label may wrap');
    }
    if(width===1024)assert.ok(sameLine(labelBox,controlsBox),'wide sound controls remain inline');
    await control('notify-'+event+'-sound-enabled').uncheck();assert.equal(await preview.isDisabled(),true);assert.equal(await select.isDisabled(),true);
    await control('notify-'+event+'-sound-enabled').check();assert.equal(await preview.isDisabled(),false);assert.equal(await select.isDisabled(),false);
   }
   await showSection('taskCompletion');
   const sizes=await page.locator('#notify-settings-modal .notification-preview').evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect();return {x:r.x,width:r.width,height:r.height}}));
   assert.equal(sizes.length,6);assert.ok(sizes.every(b=>Math.abs(b.width-sizes[0].width)<=1&&Math.abs(b.height-sizes[0].height)<=1&&b.x>=0&&b.x+b.width<=width+1),JSON.stringify(sizes));
   for(const [selectId,buttonId] of [['complete-effect-type','btn-preview-complete-effect'],['full-complete-effect-type','btn-preview-full-complete-effect'],['complete-sound-type','btn-preview-complete'],['full-complete-sound-type','btn-preview-full-complete']]){
    const select=control(selectId+'-trigger'),button=control(buttonId);
    const [s,b]=await Promise.all([select.boundingBox(),button.boundingBox()]);
    assert.ok(sameLine(s,b)&&Math.abs(b.x-s.x-s.width-8)<=1,'completion preview rows stay aligned');
    assert.ok(Math.abs(b.x-sizes[2].x)<=1,'completion preview buttons align horizontally');
   }
   await control('notify-cancel').click();
   assert.equal(await top(page),null);
   await ctx.close();console.log('PASS settings child layout '+width+'px: indentation, grouped wrapping, consistent previews');
  });
  for(const width of [320,390,1024])await runCase('data management '+width+'px',async()=>{
   const ctx=await browser.newContext({viewport:{width,height:760},timezoneId:'Asia/Tokyo',acceptDownloads:true});
   const page=await ctx.newPage();
   page.on('pageerror',e=>pageErrors.push(String(e)));
   await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
   await page.clock.setFixedTime(new Date('2026-12-14T12:00:00+09:00'));
   await page.goto(url,{waitUntil:'domcontentloaded'});
   await page.evaluate(()=>{
     TodoStore.saveNotifyConfig({...TodoStore.notifyConfig,startNotify:false,endNotify:false,volume:.23});
     const make=props=>TaskFactory.create({name:'テスト',start:'08:00',end:'18:00',taskType:'check',...props});
     TodoStore.saveDaily([make({id:'routine',name:'日間ルーチン'})]);
     TodoStore.saveCurrent({...TodoStore.currentData,todos:[
       make({id:'local',name:'現在のタスク',isAdhoc:true,scheduledDate:'2026-12-14'}),
       make({id:'done',name:'完了タスク',isAdhoc:true,scheduledDate:'2026-12-14',isCompleted:true,completedTime:'09:00'}),
       make({id:'future',name:'未来の予定',isAdhoc:true,scheduledDate:'2026-12-15'})
     ]});
     localStorage.setItem('unrelated','keep');App.updateView();
   });
   const control=id=>page.locator('#'+id);
   const settingsOpen=async()=>{
     await control('notify-setup').click();
     if(await control('settings-section-dataManagement-toggle').getAttribute('aria-expanded')!=='true')await control('settings-section-dataManagement-toggle').click();
   };
   const toast=control('toast-data-management-result');
   const dismissToast=async()=>{if(await toast.isVisible()){await toast.click();await toast.waitFor({state:'detached'})}};
   const storage=()=>page.evaluate(()=>JSON.stringify(DataManagement.capture()));
   await settingsOpen();
   const btns=await page.locator('.data-management-buttons > button').evaluateAll(els=>els.map(el=>({x:el.getBoundingClientRect().x,w:el.getBoundingClientRect().width})));
   assert.equal(btns.length,4);assert.ok(btns.every(b=>b.x>=0&&b.x+b.w<=width+1&&Math.abs(b.w-btns[0].w)<=1));
   // 未保存の設定から操作を開始させず、説明を出す。
   await control('settings-section-taskManagement-toggle').click();
   await page.locator('label:has(#skip-missed-tasks-toggle)').click();
   await control('data-export-open').click();
   assert.equal(await top(page),'notify-settings-modal');assert.equal(await control('data-management-settings-note').isVisible(),true);
   await control('notify-cancel').click();await settingsOpen();
   assert.equal(await control('data-management-settings-note').isVisible(),false);
   const before=await storage();
   await control('data-export-open').click();
   assert.equal(await top(page),'data-management-modal');
   assert.equal(await control('data-management-all').isChecked(),true);
   assert.equal(await page.locator('#data-management-options input:checked').count(),6);
   await control('data-management-all').uncheck();assert.equal(await control('data-management-action').isDisabled(),true);
   await control('data-management-option-future').check();
   const downloadPromise=page.waitForEvent('download');
   await control('data-management-action').click();
   const download=await downloadPromise;
   assert.match(download.suggestedFilename(),/^TodoScheduler_.*\.json$/);
   const backup=JSON.parse(fs.readFileSync(await download.path(),'utf8'));
   assert.deepEqual(Object.keys(backup.data),['future']);assert.equal(backup.data.future[0].id,'future');
   assert.equal(await storage(),before);assert.equal(await top(page),'notify-settings-modal');
   await dismissToast();
   await control('data-import-open').click();assert.equal(await control('data-management-action').isDisabled(),true);
   assert.equal(await page.locator('#data-management-options input:disabled').count(),6);
   await control('data-management-file').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from('bad')});
   await page.waitForFunction(()=>document.getElementById('data-management-file-message').textContent==='JSONファイルとして読み込めませんでした。');
   assert.equal(await control('data-management-action').isDisabled(),true);assert.equal(await storage(),before);
   backup.data.future[0].id='imported';backup.data.future[0].name='取り込んだ未来の予定';
   await control('data-management-file').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});
   await page.waitForFunction(()=>document.getElementById('data-management-file-message').textContent==='読み込み可能なファイルです。');
   assert.equal(await control('data-management-option-future').isChecked(),true);
   assert.equal(await page.locator('#data-management-options input:disabled').count(),5);
   for(const id of ['data-management-title','data-management-file','data-management-all','data-management-action']){
     const b=await control(id).boundingBox();assert.ok(b&&b.x>=0&&b.x+b.width<=width+1,id+' overflow');
   }
   await control('data-management-action').click();
   assert.equal(await top(page),'data-management-confirm-modal');assert.equal(await storage(),before);
   assert.deepEqual(await control('data-management-confirm-items').locator('li').allTextContents(),['未来のTodo']);
   await control('data-management-confirm-cancel').click();assert.equal(await top(page),'data-management-modal');
   assert.equal(await control('data-management-option-future').isChecked(),true);
   await control('data-management-action').click();await control('data-management-confirm-action').click();
   assert.equal(await top(page),null);
   assert.equal(await page.locator('#future-list').getByText('取り込んだ未来の予定').count(),1);
   assert.equal(await page.locator('#current-list').getByText('現在のタスク').count(),1);
   assert.equal(await page.evaluate(()=>TodoStore.currentData.todos.some(t=>t.id==='done')),true);
   assert.equal(await page.evaluate(()=>TodoStore.notifyConfig.volume),.23);
   await dismissToast();await settingsOpen();await control('data-delete-open').click();
   assert.equal(await page.locator('#data-management-options input:checked').count(),0);assert.equal(await page.locator('#data-management-options input').count(),5);
   assert.equal(await control('data-management-action').isDisabled(),true);
   await control('data-management-option-current').check();await control('data-management-action').click();
   assert.equal(await top(page),'data-management-confirm-modal');
   assert.equal(await control('data-management-confirm-title').textContent(),'データ削除の確認');
   assert.equal(await control('data-management-confirm-title').evaluate(el=>getComputedStyle(el).color),
       await page.locator('#delete-modal h3').evaluate(el=>getComputedStyle(el).color));
   await page.keyboard.press('Escape');assert.equal(await top(page),'data-management-modal');
   assert.equal(await control('data-management-option-current').isChecked(),true);
   await control('data-management-action').click();await control('data-management-confirm-action').click();
   assert.equal(await top(page),null);await page.evaluate(()=>App.updateView());
   assert.equal(await page.locator('#current-list .todo-item').count(),0);
   assert.equal(await page.evaluate(()=>TodoStore.currentData.todos.some(t=>t.fromDailyId==='routine'&&t.isDeleted)),true);
   assert.equal(await page.locator('#future-list').getByText('取り込んだ未来の予定').count(),1);
   await dismissToast();await chooseOption(page,'current-view-mode','completed');await settingsOpen();await control('data-reset-open').click();
   assert.equal(await control('data-management-confirm-title').textContent(),'データリセットの確認');
   assert.equal(await control('data-management-confirm-title').evaluate(el=>getComputedStyle(el).color),
       await page.locator('#delete-modal h3').evaluate(el=>getComputedStyle(el).color));
   await control('data-management-confirm-cancel').click();assert.equal(await top(page),'notify-settings-modal');
   await control('data-reset-open').click();
   await control('data-management-confirm-action').click();
   assert.equal(await top(page),null);
   assert.equal(await page.evaluate(()=>TodoStore.currentData.todos.length),6);
   assert.equal(await control('current-view-mode').inputValue(),'incomplete');
   assert.equal(await page.locator('#current-view-mode-trigger .header-choice-label').textContent(),'進行中のタスク');
   assert.equal(await page.locator('#current-list .todo-item').count(),6);
   assert.equal(await page.evaluate(()=>TodoStore.dailyData.length),0);
   assert.equal(await page.evaluate(()=>TodoStore.notifyConfig.volume),.5);
   assert.equal(await page.evaluate(()=>localStorage.getItem('unrelated')),'keep');
   await page.reload({waitUntil:'domcontentloaded'});
   assert.equal(await page.evaluate(()=>TodoStore.currentData.todos.length),6);
   await control('notify-setup').click();
   assert.equal(await control('settings-section-dataManagement-toggle').getAttribute('aria-expanded'),'false');
   await ctx.close();console.log('PASS data management '+width+'px: buttons, export, file validation, partial import, confirmations, delete, reset and reload');
  });
  // 初回起動のチュートリアル：画面幅別文言と実DOMの表示、通常のデータとしての保存。
  for(const width of [320,390,1024])await runCase('initial dataset '+width+'px',async()=>{
   const ctx=await browser.newContext({viewport:{width,height:760},timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});
   const page=await ctx.newPage();page.on('pageerror',e=>pageErrors.push(String(e)));
   await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
   await page.clock.setFixedTime(new Date('2026-12-14T12:00:00+09:00'));
   await page.goto(url,{waitUntil:'domcontentloaded'});
   const rows=page.locator('#current-list .todo-item'),names=rows.locator('.todo-name');
   const expected=width<390
    ? ['未来の予定を追加','日間予定を設定','週間予定を設定','︙で編集・削除','完了済みを確認','通知音を設定']
    : ['未来の予定を追加','日間スケジュールを設定','週間スケジュールを設定','︙からTodoを編集・削除',width<=600?'完了済みタスクを確認':'現在のTodoを切り替えて完了済みタスクを確認','設定画面で通知音を設定'];
   const records=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('currentTodoList')).todos);
   assert.deepEqual(await names.allTextContents(),expected);
   assert.equal(await page.locator('#future-list .future-todo-row').count(),0);
   assert.equal(await page.locator('#daily-list-container .daily-todo-row').count(),0);
   assert.equal(await page.locator('#week-grid .saved-todo').count(),0);
   await page.evaluate(()=>document.fonts.ready);
   const clipped=await names.evaluateAll(els=>els.filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>({name:el.textContent,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth})));
   assert.deepEqual(clipped,[],'initial Todo names should fit the tested viewport');
   const original=await records();assert.ok(original.every(t=>t.isCarryOver&&t.isAdhoc&&t.start==='00:00'&&!t.hasTime&&t.notifyOverride.useDefault===false));
   await page.evaluate(()=>App.tick());
   assert.equal(await page.evaluate(()=>TodoNotifier.unreadNotificationIds.size),0);
   await page.setViewportSize({width:width===1024?320:1024,height:760});
   await page.reload({waitUntil:'domcontentloaded'});assert.deepEqual(await records(),original);
   // 一括削除後にブラウザを再起動してもチュートリアルを復活させない。
   await page.evaluate(()=>DataManagement.apply('delete',['current'],null,new Date(),()=>App.updateView(new Date(),{checkNotifications:false})));
   await page.reload({waitUntil:'domcontentloaded'});assert.equal(await rows.count(),0);assert.deepEqual(await records(),[]);
   await ctx.close();console.log('PASS initial dataset '+width+'px: names, fit, silence, resize/reload and no reseed after deletion');
  });
  for(const width of [320,390,1024])await runCase('time draft and section sorting '+width+'px',async()=>{
   const ctx=await browser.newContext({viewport:{width,height:760},timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});
   const page=await ctx.newPage();page.on('pageerror',e=>pageErrors.push(String(e)));
   await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
   await page.clock.setFixedTime(new Date('2026-12-14T12:00:00+09:00'));
   await page.addInitScript(()=>{if(localStorage.getItem('notifyConfig')===null)localStorage.setItem('notifyConfig','{}')});
   await page.goto(url,{waitUntil:'domcontentloaded'});
   await page.locator('#future-list .add-btn').click();
   const timeMode=page.locator('#input-has-time'),method=page.locator('#input-task-type'),carry=page.locator('#input-is-carry-over');
   assert.deepEqual(await timeMode.locator('option').allTextContents(),['開始時間と終了時間','開始時間のみ']);
   assert.deepEqual(await method.locator('option').allTextContents(),['終了時間に自動完了','チェックして完了']);
   assert.equal(await page.locator('#task-type-group > label').textContent(),'完了方法');
   const weights=await page.locator('#todo-modal .time-picker-block > label').evaluateAll(els=>els.map(el=>getComputedStyle(el).fontWeight));
   assert.deepEqual(weights,['700','700']);
   await page.waitForFunction(()=>!TodoModal.pendingTimes.end);
   // 実際のホイール位置を変更する（setTimeの初期値をそのまま使わない）。
   await page.evaluate(()=>{document.getElementById('end-hour').scrollTop=11*40;document.getElementById('end-min').scrollTop=30*40});
   await page.waitForFunction(()=>TodoModal.getTime('end')==='11:30');
   await chooseOption(page,method,'check');await carry.check();
   await chooseOption(page,timeMode,'false');assert.equal(await method.isDisabled(),true);assert.equal(await page.locator('#input-task-type-trigger').isDisabled(),true);assert.equal(await carry.isChecked(),true);
   await chooseOption(page,timeMode,'true');assert.equal(await method.inputValue(),'check');assert.equal(await page.locator('#input-task-type-trigger').isDisabled(),false);assert.equal(await carry.isChecked(),true);
   await page.waitForFunction(()=>!TodoModal.pendingTimes.end);assert.equal(await page.evaluate(()=>TodoModal.getTime('end')),'11:30');
   await chooseOption(page,method,'duration');assert.equal(await carry.isChecked(),false);
   await chooseOption(page,timeMode,'false');assert.equal(await method.inputValue(),'check');assert.equal(await carry.isChecked(),true);
   await chooseOption(page,timeMode,'true');assert.equal(await method.inputValue(),'duration');assert.equal(await carry.isChecked(),false);
   await page.waitForFunction(()=>!TodoModal.pendingTimes.end);assert.equal(await page.evaluate(()=>TodoModal.getTime('end')),'11:30');
   await page.locator('#modal-cancel').click();
   await page.locator('#future-list .add-btn').click();assert.equal(await page.evaluate(()=>TodoModal.getTime('end')),'10:00');assert.equal(await method.inputValue(),'duration');
   await page.locator('#modal-cancel').click();

   await page.evaluate(()=>{
     const create=(id,name,start,end,scheduledDate,extra={})=>TaskFactory.create({id,name,start,end,scheduledDate,taskType:'check',notifyOverride:'none',...extra});
     const task=(id,name,start,end,date,extra)=>create(id,name,start,end,date,{isAdhoc:true,...extra});
     TodoStore.saveCurrent({...TodoStore.currentData,todos:[
       task('c-b','かき','08:00','11:00','2026-12-14'),task('c-a','あさ','09:00','10:00','2026-12-14'),
       task('c-a-old','あさ','10:00','11:00','2026-12-13',{isCarryOver:true}),
       task('done-b','かき','08:00','11:00','2026-12-14',{isCompleted:true,completedTime:'09:00'}),
       task('done-a','あさ','09:00','10:00','2026-12-14',{isCompleted:true,completedTime:'10:00'}),
       task('f-b-first','かき','08:00','11:00','2026-12-15'),
       task('f-a-first','あさ','09:00','10:00','2026-12-15',{taskType:'duration'}),
       task('f-a-second','あさ','08:00','09:00','2026-12-16')
     ]});
     TodoStore.saveDaily([create('d-b','かき','13:00','16:00',null),create('d-a','あさ','14:00','15:00',null,{taskType:'duration'})]);
     const week=TodoStore.data;week[1]=[create('w-b','かき','13:00','16:00',null),create('w-a','あさ','14:00','15:00',null)];
     TodoStore.saveWeekly(week);App.updateView();
   });
   const currentNames=()=>page.locator('#current-list .todo-name').allTextContents();
   const futureNames=()=>page.locator('#future-list .todo-name').allTextContents();
   const dailyNames=()=>page.locator('#daily-list-container .daily-todo-name').allTextContents();
   const weekNames=()=>page.locator('#week-grid .day-column').nth(1).locator('.saved-todo b').allTextContents();
   const ids=()=>page.evaluate(()=>({current:TodoStore.currentData.todos.map(t=>t.id),daily:TodoStore.dailyData.map(t=>t.id),week:TodoStore.data[1].map(t=>t.id)}));
   const before=await ids();
   assert.deepEqual(await currentNames(),['あさ','かき','あさ']);assert.deepEqual(await futureNames(),['かき','あさ','あさ']);
   assert.deepEqual(await dailyNames(),['かき','あさ']);assert.deepEqual(await weekNames(),['かき','あさ']);
   for(const key of ['current','future','daily','week']){
     const control=page.locator('#sort-'+key);
     assert.deepEqual(await control.locator('option').allTextContents(),['開始順','終了順','名前順']);
     // 各コントロールがスクロール先でも操作領域を持つ。
     const trigger=page.locator('#sort-'+key+'-trigger');
     await trigger.scrollIntoViewIfNeeded();
     assert.equal(await trigger.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}),true);
     await chooseOption(page,'sort-'+key,'end');
     await chooseOption(page,'sort-'+key,'name');
   }
   assert.deepEqual(await currentNames(),['あさ','あさ','かき']);
   assert.deepEqual(await futureNames(),['あさ','あさ','かき']);
   assert.deepEqual(await page.locator('#future-list .future-todo-date').allTextContents(),['2026/12/15','2026/12/16','2026/12/15']);
   assert.deepEqual(await dailyNames(),['あさ','かき']);assert.deepEqual(await weekNames(),['あさ','かき']);
   assert.ok((await page.locator('#future-list .future-todo-type').allTextContents()).includes('自動完了'));
   assert.ok((await page.locator('#daily-list-container .daily-todo-type').allTextContents()).includes('自動完了'));
   await chooseOption(page,'current-view-mode','completed');assert.deepEqual(await currentNames(),['あさ','かき']);
   await chooseOption(page,'sort-current','start');assert.deepEqual(await currentNames(),['かき','あさ']);
   assert.equal(await page.locator('#sort-future').inputValue(),'name');
   assert.equal(await page.locator('#sort-week').inputValue(),'name');assert.equal(await page.locator('#sort-daily').inputValue(),'name');
   assert.deepEqual(await ids(),before);
   // 320pxを含め、見出し・表示切替・並び替えの占有範囲が重ならない。
   const headers=await page.locator('.section-header').evaluateAll(els=>els.map(el=>{
     const rect=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width}};
     const header=rect(el),children=[...el.children].map(rect);
     return {header,children};
   }));
   assert.ok(headers.every(({header,children})=>header.left>=0&&header.right<=width+1&&children.every((r,i)=>r.width>0&&r.left>=header.left-1&&r.right<=header.right+1&&(i===0||r.left>=children[i-1].right-1))),JSON.stringify(headers));
   await page.reload({waitUntil:'domcontentloaded'});assert.equal(await page.locator('#sort-future').inputValue(),'start');
   assert.deepEqual(await ids(),before);
   await ctx.close();console.log('PASS time draft and section sorting '+width+'px: form labels, wheel/carry restoration, name order, independent selectors, layout and persistence');
  });
  for(const width of [320,360,361,390,400,401,410,450,480,600,601,1024])await runCase('responsive header choices '+width+'px',async()=>{
   const ctx=await browser.newContext({viewport:{width,height:760},timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});
   const page=await ctx.newPage();page.on('pageerror',e=>pageErrors.push(String(e)));
   await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
   await page.clock.setFixedTime(new Date('2026-12-14T12:00:00+09:00'));
   await page.addInitScript(()=>{if(localStorage.getItem('notifyConfig')===null)localStorage.setItem('notifyConfig','{}')});
   await page.goto(url,{waitUntil:'domcontentloaded'});
   await page.evaluate(()=>document.fonts.ready);
   const view=page.locator('#current-view-mode-trigger'),sort=page.locator('#sort-current-trigger'),menu=page.locator('#choice-menu');
   const checkLayout=async()=>{
    const layout=await page.evaluate(()=>[...document.querySelectorAll('.logo,.section-header h2,.header-choice-trigger,.header-choice-label')].filter(el=>el.getClientRects().length).map(el=>({text:el.textContent,sw:el.scrollWidth,cw:el.clientWidth,left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right,height:el.getBoundingClientRect().height})));
    assert.ok(layout.every(e=>e.sw<=e.cw+1&&e.left>=0&&e.right<=width+1&&e.height>0),JSON.stringify(layout));
    assert.equal(await page.locator('.sort-control .header-choice-label:visible').count(),width<=400?0:4);
    // 見出しと16pxのTodo名の視覚的な階層を保ち、広めのスマホ幅は25.6pxで頭打ちにする。
    const expectedFont=width<=600?Math.min(25.6,Math.max(19.2,width*.057)):24;
    const fontSizes=await page.locator('.section-header h2').evaluateAll(els=>els.map(el=>parseFloat(getComputedStyle(el).fontSize)));
    assert.ok(fontSizes.every(size=>Math.abs(size-expectedFont)<.06),JSON.stringify({width,expectedFont,fontSizes}));
   };
   const checkMenu=async()=>{
    const bounds=await menu.boundingBox();
    assert.ok(bounds&&bounds.x>=0&&bounds.x+bounds.width<=width+1&&bounds.y>=0&&bounds.y+bounds.height<=760+1,JSON.stringify(bounds));
    assert.ok(await menu.locator('button').evaluateAll(els=>els.every(el=>el.scrollWidth<=el.clientWidth+1)));
   };
   await checkLayout();
   await view.click();await checkMenu();
   await page.evaluate(()=>document.dispatchEvent(new Event('scroll')));
   assert.equal(await menu.isVisible(),true); // 位置変更済みの遅延scroll通知では閉じない。
   assert.equal(await menu.locator('[aria-checked="true"]').getAttribute('data-value'),'incomplete');
   assert.equal(await menu.locator('[aria-checked="true"] .choice-menu-check').isVisible(),true);
   await menu.locator('[data-value="completed"]').click();
   assert.equal(await page.locator('#current-section-title').textContent(),'完了したTodo');
   assert.equal(await view.locator('.header-choice-label').textContent(),'完了済みのタスク');
   await checkLayout();
   await sort.click();await checkMenu();
   if(width<=400)assert.ok((await menu.boundingBox()).width>(await sort.boundingBox()).width*2);
   assert.equal(await menu.locator('[aria-checked="true"]').getAttribute('data-value'),'start');
   await page.keyboard.press('ArrowDown');await page.keyboard.press('End');await page.keyboard.press('Enter');
   assert.equal(await page.locator('#sort-current').inputValue(),'name');assert.equal(await sort.evaluate(el=>el===document.activeElement),true);
   assert.equal(await menu.isHidden(),true);
   await page.keyboard.press('ArrowDown');
   assert.equal(await menu.locator('[aria-checked="true"]').getAttribute('data-value'),'name');
   await page.keyboard.press('Home');await page.keyboard.press('Escape');
   assert.equal(await page.locator('#sort-current').inputValue(),'name');assert.equal(await menu.isHidden(),true);
   await view.click();await sort.click();assert.equal(await view.getAttribute('aria-expanded'),'false');assert.equal(await sort.getAttribute('aria-expanded'),'true');
   assert.equal(await page.locator('#choice-menu').count(),1);
   await page.locator('.logo').click();assert.equal(await menu.isHidden(),true);
   await view.click();await page.keyboard.press('Tab');assert.equal(await menu.isHidden(),true);
   assert.equal(await sort.evaluate(el=>el===document.activeElement),true);
   await sort.click();await page.locator('#notify-setup').click();assert.equal(await menu.isHidden(),true);
   assert.equal(await top(page),'notify-settings-modal');await page.locator('#notify-cancel').click();
   await chooseOption(page,'current-view-mode','incomplete');await checkLayout();
   await sort.click();await page.evaluate(()=>window.scrollTo(0,130));await page.waitForFunction(()=>document.getElementById('choice-menu').hidden);
   await page.evaluate(()=>window.scrollTo(0,0));await sort.click();
   await page.setViewportSize({width,height:700});await page.waitForFunction(()=>document.getElementById('choice-menu').hidden);
   await page.setViewportSize({width,height:760});
   // 下端付近で開く場合も、カードやビューポート外に選択肢が隠れない。
   const week=page.locator('#sort-week-trigger');
   await week.scrollIntoViewIfNeeded();await page.evaluate(()=>{const r=document.getElementById('sort-week-trigger').getBoundingClientRect();window.scrollBy(0,r.bottom-720)});
   await week.click();await checkMenu();await menu.locator('[data-value="end"]').click();
   assert.equal(await page.locator('#sort-week').inputValue(),'end');
   assert.equal(await page.locator('#sort-current').inputValue(),'name');
   await ctx.close();console.log('PASS responsive header choices '+width+'px: full titles, menu width, checked state, keyboard, outside/scroll/resize close, viewport placement');
  });
  for(const width of [320,390,1024])await runCase('completion effect selection '+width+'px',async()=>{
   const ctx=await browser.newContext({viewport:{width,height:760},timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});
   const page=await ctx.newPage();page.on('pageerror',e=>pageErrors.push(String(e)));
   await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
   await page.clock.setFixedTime(new Date('2026-12-14T12:00:00+09:00'));
   await page.addInitScript(()=>{
    if(localStorage.getItem('notifyConfig')===null)localStorage.setItem('notifyConfig',JSON.stringify({
      startNotify:false,endNotify:false,completeEffect:false,fullCompleteEffect:true,completeSound:false,fullCompleteSound:false
    }));
   });
   await page.goto(url,{waitUntil:'domcontentloaded'});
   await page.evaluate(()=>{
    const task=TaskFactory.create({id:'effect-task',name:'演出テスト',start:'09:00',end:'13:00',scheduledDate:'2026-12-14',taskType:'check',notifyOverride:'none',isAdhoc:true});
    TodoStore.saveCurrent({...TodoStore.currentData,todos:[task]});App.updateView();
   });
   const control=id=>page.locator('#'+id);
   const normal=control('complete-effect-type'),full=control('full-complete-effect-type'),normalPreview=control('btn-preview-complete-effect'),fullPreview=control('btn-preview-full-complete-effect');
   const settingsOpen=async()=>{
    await control('notify-setup').click();
    if(await control('settings-section-taskCompletion-toggle').getAttribute('aria-expanded')!=='true')await control('settings-section-taskCompletion-toggle').click();
   };
   const readConfig=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('notifyConfig')));
   const particles=()=>page.evaluate(()=>EffectManager.particles.map(p=>({type:p.type,preview:p.preview})));
   const before=await readConfig();assert.equal(before.completeEffectType,'none');assert.equal(before.fullCompleteEffectType,'confetti');
   assert.ok(!Object.hasOwn(before,'completeEffect')&&!Object.hasOwn(before,'fullCompleteEffect'));
   await settingsOpen();
   for(const select of [normal,full])assert.deepEqual(await select.locator('option').allTextContents(),['なし','ふわふわ','紙吹雪','きらきら','花びら','花火']);
   assert.equal(await normalPreview.isDisabled(),true);assert.equal(await fullPreview.isDisabled(),false);
   // 見出しは操作対象にしない。実際のトリガーだけがメニューを開き、元のselectは保存値を保持する。
   for(const [key,name] of [['complete','タスク完了時のエフェクト'],['full-complete','タスク完全完了時のエフェクト']]){
    const select=control(key+'-effect-type'),trigger=control(key+'-effect-type-trigger'),heading=control(key+'-effect-label');
    assert.equal(await select.isHidden(),true);
    assert.match(await trigger.getAttribute('aria-label'),new RegExp('^'+name+'：'));
    assert.deepEqual(await heading.evaluate(el=>[el.tagName,getComputedStyle(el).display,getComputedStyle(el).marginBottom]),['SPAN','block','8px']);
    const value=await select.inputValue();
    await trigger.focus();assert.equal(await trigger.evaluate(el=>document.activeElement===el),true);
    await heading.click();
    assert.equal(await control('choice-menu').isHidden(),true);
    assert.equal(await trigger.getAttribute('aria-expanded'),'false');
    assert.equal(await select.inputValue(),value);
   }
   assert.deepEqual(await readConfig(),before);
   const layout=await page.evaluate(()=>['complete','full-complete'].map(key=>{
    const select=document.getElementById(key+'-effect-type-trigger'),button=document.getElementById('btn-preview-'+key+'-effect');
    const s=select.getBoundingClientRect(),b=button.getBoundingClientRect(),r=select.parentElement.getBoundingClientRect();
    return {s:{x:s.left,right:s.right,y:s.top},b:{x:b.left,right:b.right,y:b.top,sw:button.scrollWidth,cw:button.clientWidth},r:{x:r.left,right:r.right}};
   }));
   assert.ok(layout.every(({s,b,r})=>s.x>=r.x-1&&s.right<=b.x&&b.right<=r.right+1&&Math.abs(s.y-b.y)<=5&&b.sw<=b.cw+1),JSON.stringify(layout));
   await fullPreview.click();assert.ok((await particles()).every(p=>p.preview&&p.type==='confetti'));
   assert.ok((await particles()).length>0);
   assert.deepEqual(await readConfig(),before);assert.equal(await page.evaluate(()=>ModalManager.hasUnsavedChanges('notify-settings-modal')),false);
   await chooseOption(page,normal,'powa');assert.equal(await normalPreview.isDisabled(),false);assert.deepEqual(await particles(),[]);
   await normalPreview.click();const count=await page.evaluate(()=>EffectManager.getResponsiveEffectCount(25));
   assert.equal((await particles()).length,count);
   await normalPreview.click();assert.equal((await particles()).length,count);assert.ok((await particles()).every(p=>p.preview&&p.type==='powa'));
   await control('notify-cancel').click();assert.deepEqual(await particles(),[]);assert.deepEqual(await readConfig(),before);
   await settingsOpen();assert.equal(await normal.inputValue(),'none');assert.equal(await full.inputValue(),'confetti');
   await chooseOption(page,normal,'confetti');await chooseOption(page,full,'powa');
   await fullPreview.click();await control('notify-save-btn').click();assert.equal(await top(page),null);assert.deepEqual(await particles(),[]);
   assert.equal((await readConfig()).completeEffectType,'confetti');assert.equal((await readConfig()).fullCompleteEffectType,'powa');
   await page.reload({waitUntil:'domcontentloaded'});
   await page.locator('#current-list .check-btn').click({timeout:5000});
   assert.ok((await particles()).length>0);assert.ok((await particles()).every(p=>!p.preview&&p.type==='confetti'));
   await settingsOpen();assert.equal(await normal.inputValue(),'confetti');assert.equal(await full.inputValue(),'powa');
   await fullPreview.click();assert.ok((await particles()).some(p=>p.preview&&p.type==='powa'));assert.ok((await particles()).some(p=>!p.preview&&p.type==='confetti'));
   await page.keyboard.press('Escape');assert.equal(await top(page),null);
   assert.ok((await particles()).every(p=>!p.preview));assert.ok((await particles()).some(p=>p.type==='confetti'));
   await chooseOption(page,'current-view-mode','completed');
   await page.locator('#current-list .menu-dots').click({timeout:5000});
   await page.locator('#menu-completed-effect-task .complete-btn').click({timeout:5000});assert.equal(await top(page),'full-complete-modal');
   await control('full-complete-confirm').click();
   assert.ok((await particles()).some(p=>!p.preview&&p.type==='powa'));
   assert.equal(await page.evaluate(()=>TodoStore.currentData.todos.find(t=>t.id==='effect-task').isFullCompleted),true);
   await ctx.close();console.log('PASS completion effect selection '+width+'px: migration, layout, non-interactive headings, preview, cancel/save, reload, normal/full effect dispatch, preview isolation');
  });
  for(const effect of ['sparkle','petal','firework'])for(const width of [320,390,1024])await runCase(effect+' effect '+width+'px',async()=>{
   const ctx=await browser.newContext({viewport:{width,height:760},timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});
   const page=await ctx.newPage();page.on('pageerror',e=>pageErrors.push(String(e)));
   await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
   await page.clock.setFixedTime(new Date('2026-12-14T12:00:00+09:00'));
   await page.addInitScript(()=>{
    if(localStorage.getItem('notifyConfig')===null)localStorage.setItem('notifyConfig',JSON.stringify({
     startNotify:false,endNotify:false,completeSound:false,fullCompleteSound:false
    }));
   });
   await page.goto(url,{waitUntil:'domcontentloaded'});
   await page.evaluate(()=>{
    const task=TaskFactory.create({id:'particle-task',name:'演出テスト',start:'09:00',end:'13:00',scheduledDate:'2026-12-14',taskType:'check',notifyOverride:'none',isAdhoc:true});
    TodoStore.saveCurrent({...TodoStore.currentData,todos:[task]});App.updateView();
   });
   const control=id=>page.locator('#'+id);
   const readConfig=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('notifyConfig')));
   const waitForParticle=preview=>page.waitForFunction(({effect,preview})=>EffectManager.particles.some(p=>{
    if(p.type!==effect||p.preview!==preview||!p.el.isConnected)return false;
    if(effect==='firework'){
     // 最初の花火の中心円がCanvasに描画されていることを実ピクセルで確認する。
     if(p.age<6||p.age>=p.duration)return false;
     const b=p.bursts[0],drop=p.short*.045*(p.age/p.duration)**2;
     const x=Math.floor(b.x*p.el.width/p.width),y=Math.floor((b.y+drop)*p.el.height/p.height);
     return p.el.tagName==='CANVAS'&&p.ctx.getImageData(x,y,1,1).data[3]>0;
    }
    const scaleX=Number(p.el.style.transform.match(/scaleX\(([^)]+)\)/)?.[1]);
    return Number(p.el.style.opacity)>0&&Number.isFinite(scaleX)&&
    (effect==='sparkle'?p.el.style.clipPath.startsWith('polygon('):
     scaleX>=.5&&scaleX<=1&&
     p.el.namespaceURI==='http://www.w3.org/2000/svg'&&p.el.querySelector('path')?.getAttribute('d')?.startsWith('M0 45 C')&&
     p.el.style.transform.includes('rotate(')&&p.x<p.startX&&p.y>p.startY&&
     p.x<innerWidth&&p.y<innerHeight&&p.x+parseFloat(p.el.style.width)>0&&p.y+parseFloat(p.el.style.height)>0);
   }),{effect,preview},{timeout:5000});
   const waitForCleanup=()=>page.waitForFunction(()=>!EffectManager.animating&&EffectManager.particles.length===0&&
    document.getElementById('effect-overlay').childElementCount===0,null,{timeout:8000});
   const before=await readConfig();
   await control('notify-setup').click();
   if(await control('settings-section-taskCompletion-toggle').getAttribute('aria-expanded')!=='true')await control('settings-section-taskCompletion-toggle').click();
   await chooseOption(page,control('complete-effect-type'),effect);
   await chooseOption(page,control('full-complete-effect-type'),effect);
   await control('btn-preview-complete-effect').click();await waitForParticle(true);
   assert.deepEqual(await readConfig(),before);
   await waitForCleanup();
   await control('btn-preview-full-complete-effect').click();await waitForParticle(true);
   await control('notify-save-btn').click();assert.equal(await top(page),null);
   assert.equal(await page.evaluate(()=>EffectManager.particles.length),0);
   for(const key of ['completeEffectType','fullCompleteEffectType'])assert.equal((await readConfig())[key],effect);
   await page.reload({waitUntil:'domcontentloaded'});
   await page.locator('#current-list .check-btn').click({timeout:5000});
   await waitForParticle(false);await waitForCleanup();
   await chooseOption(page,'current-view-mode','completed');
   await page.locator('#current-list .menu-dots').click({timeout:5000});
   await page.locator('#menu-completed-particle-task .complete-btn').click({timeout:5000});
   assert.equal(await top(page),'full-complete-modal');
   await control('full-complete-confirm').click();await waitForParticle(false);await waitForCleanup();
   assert.equal(await page.evaluate(()=>TodoStore.currentData.todos.find(t=>t.id==='particle-task').isFullCompleted),true);
   await ctx.close();console.log('PASS '+effect+' effect '+width+'px: delayed particles, preview, save/reload, complete/full complete, cleanup');
  });
  // 色だけをテスト用コンテキストで差し替え、設定保存やTodoの状態は変更しない。
  for(const width of [320,390,1024])await runCase('color foundation '+width+'px',async()=>{
   const {page}=await open(width);
   const result=await page.evaluate(()=>{
    const root=document.documentElement;
    const fixture=document.createElement('div');
    fixture.id='palette-fixture';fixture.style.display='none';
    fixture.innerHTML='<div class="todo-item normal"></div><div class="todo-item overdue"></div><div class="todo-item completed-item"></div><div class="todo-item completed-item overdue-completed"></div><div class="todo-badge badge-red"></div><div class="todo-badge badge-green"></div><div class="dropdown"><button class="complete-btn">完了</button><button class="complete-btn">完全完了</button></div><div class="future-todo-row schedule-skipped"></div><div class="future-todo-row source-missing"></div><button class="delete-btn"></button><button class="primary-btn data-danger-action"></button><div class="toast-item"></div><div class="toast-item toast-warning"></div>';
    document.body.append(fixture);
    const read=(selector,prop)=>getComputedStyle(document.querySelector(selector))[prop];
    const f=(selector,prop)=>read('#palette-fixture '+selector,prop);
    const colors=()=>({
      logo:read('.logo','backgroundImage'),button:read('#shop-setup','backgroundColor'),
      header:read('.section-header','borderBottomColor'),normal:f('.normal','backgroundColor'),
      future:read('#section-future .current-section','backgroundColor'),
      done:f('.completed-item:not(.overdue-completed)','borderLeftColor'),
      doneBg:f('.completed-item:not(.overdue-completed)','backgroundColor'),
      late:f('.overdue','borderLeftColor'),lateBg:f('.overdue','backgroundColor'),
      lateDone:f('.overdue-completed','borderLeftColor'),lateDoneBg:f('.overdue-completed','backgroundColor'),lateBadge:f('.badge-red','color'),
      doneBadge:f('.badge-green','color'),doneBadgeBg:f('.badge-green','backgroundColor'),
      completeMenu:f('.dropdown .complete-btn','color'),fullCompleteMenu:f('.dropdown .complete-btn:last-child','color'),
      confirmText:read('#full-complete-modal h3','color'),allConfirmText:read('#all-full-complete-modal h3','color'),
      confirmForeground:read('#full-complete-confirm','color'),allConfirmForeground:read('#all-full-complete-confirm','color'),
      doneConfirm:read('#full-complete-confirm','backgroundColor'),
      danger:f('.delete-btn','color'),dangerAction:f('.data-danger-action','backgroundColor'),
      deleteConfirm:read('#delete-confirm','backgroundColor'),error:read('#todo-error-msg','color'),
      skipped:f('.schedule-skipped','borderLeftColor'),attention:f('.source-missing','borderLeftColor'),
      toast:f('.toast-item:not(.toast-warning)','borderLeftColor'),
      systemWarning:f('.toast-warning','borderLeftColor'),
      nativeAccent:read('#input-is-carry-over','accentColor'),
      explicitAccent:read('#notify-start-in-app','accentColor'),
      toggle:read('#notify-start-toggle + .toggle-slider','backgroundColor'),
      modal:read('#todo-modal .modal-content','backgroundColor'),
    });
    const apply=values=>Object.entries(values).forEach(([key,value])=>root.style.setProperty(key,value));
    const before=colors();
    apply({'--primary-color':'#ab13ac','--primary-background':'#eed8ee','--primary-emphasis-background':'#cda8cd',
      '--primary-logo-start':'#810481','--primary-logo-middle':'#ab13ac','--primary-logo-end':'#d7a1d7','--primary-native-accent':'#ab13ac'});
    const main=colors();
    apply({'--complete-color':'#2da868','--complete-text':'#137c51','--complete-badge-background':'#cceedd','--complete-effect-rgb':'45, 168, 104'});
    const complete=colors();
    EffectManager.playPreview('petal');
    const petal=EffectManager.particles.find(p=>p.preview&&p.type==='petal').el.querySelector('path').getAttribute('fill');
    EffectManager.playPreview('firework');
    const firework=EffectManager.particles.find(p=>p.preview&&p.type==='firework').color;
    EffectManager.stopPreview();
    apply({'--warning-color':'#718090','--warning-background':'#e1e5e9'});
    const warning=colors();
    // 基本配色もテーマ色から独立して変更できることを確認。
    apply({'--card-bg':'#292935','--completed-task-background':'#313140'});
    const neutral=colors();
    return {before,main,complete,warning,neutral,petal,firework};
   });
   const {before,main,complete,warning,neutral,petal,firework}=result;
   assert.match(before.logo,/rgb\(0, 82, 212\).*rgb\(67, 100, 247\).*rgb\(111, 177, 252\)/);
   assert.equal(before.button,'rgb(26, 115, 232)');assert.equal(before.normal,'rgb(232, 240, 254)');
   assert.equal(before.done,'rgb(125, 195, 242)');assert.equal(before.doneBg,'rgb(248, 249, 250)');
   assert.equal(before.late,'rgb(217, 48, 37)');assert.equal(before.lateBg,'rgb(252, 232, 230)');
   assert.equal(before.nativeAccent,'auto');
   assert.equal(before.doneBadge,'rgb(48, 122, 187)');
   assert.equal(before.confirmForeground,'rgb(24, 58, 85)');
   for(const stage of [before,main,complete,warning,neutral]){
     for(const key of ['completeMenu','fullCompleteMenu','confirmText','allConfirmText'])assert.equal(stage[key],stage.doneBadge,key);
     for(const key of ['confirmForeground','allConfirmForeground'])assert.equal(stage[key],before.confirmForeground,key);
   }
   assert.equal(main.button,'rgb(171, 19, 172)');assert.equal(main.header,main.button);assert.equal(main.toast,main.button);
   assert.equal(main.explicitAccent,main.button);assert.equal(main.nativeAccent,main.button);
   assert.equal(main.normal,'rgb(238, 216, 238)');assert.match(main.logo,/rgb\(129, 4, 129\)/);
   assert.equal(main.done,before.done);assert.equal(main.late,before.late);
   assert.equal(complete.done,'rgb(45, 168, 104)');assert.equal(complete.doneConfirm,complete.done);
   assert.equal(complete.doneBg,before.doneBg);assert.equal(complete.doneBadge,'rgb(19, 124, 81)');
   assert.equal(complete.doneBadgeBg,'rgb(204, 238, 221)');assert.equal(complete.normal,main.normal);
   assert.equal(petal,'rgb(45, 168, 104)');assert.equal(firework,'45, 168, 104');
   assert.equal(warning.late,'rgb(113, 128, 144)');assert.equal(warning.lateDone,warning.late);assert.equal(warning.lateBadge,warning.late);
   assert.equal(warning.lateBg,'rgb(225, 229, 233)');assert.equal(warning.done,complete.done);assert.equal(warning.button,main.button);
   assert.equal(neutral.modal,'rgb(41, 41, 53)');assert.equal(neutral.future,neutral.modal);
   for(const stage of [before,main,complete,warning]){
     assert.equal(stage.doneBg,'rgb(248, 249, 250)');assert.equal(stage.lateDoneBg,stage.doneBg);
   }
   assert.equal(neutral.doneBg,'rgb(49, 49, 64)');assert.equal(neutral.lateDoneBg,neutral.doneBg);
   for(const stage of [before,main,complete,warning,neutral]){
     for(const key of ['danger','dangerAction','deleteConfirm','error'])assert.equal(stage[key],'rgb(217, 48, 37)',key);
     assert.equal(stage.attention,stage.late);assert.equal(stage.systemWarning,'rgb(160, 168, 178)');
     assert.equal(stage.skipped,'rgb(135, 145, 156)');
   }
   // 色付きボタンの影だけがコンプリート色の45%に連動する（形状と透明度は従来通り）。
   await page.evaluate(()=>{
    const button=document.createElement('button');button.type='button';button.id='palette-shadow-check';
    button.className='check-btn';button.textContent='✓ 完了';button.style.width='106px';
    document.querySelector('#todo-modal .modal-body').prepend(button);
   });
   const check=page.locator('#palette-shadow-check');
   const compareShadow=async expected=>{
    const pair=await check.evaluate((element,shadow)=>{
     const probe=document.createElement('div');probe.style.boxShadow=shadow;document.body.append(probe);
     const values={actual:getComputedStyle(element).boxShadow,expected:getComputedStyle(probe).boxShadow};
     probe.remove();return values;
    },expected);
    assert.equal(pair.actual,pair.expected);
   };
   for(const color of ['#7ac5f7','#e48ab7']){
    await page.evaluate(color=>document.documentElement.style.setProperty('--complete-interaction-color',color),color);
    await page.mouse.move(0,0);await page.waitForTimeout(180);
    await compareShadow('0 2px 0 rgba(60,64,67,.35), 0 3px 5px rgba(60,64,67,.15)');
    const shade=alpha=>'color-mix(in srgb, color-mix(in srgb, '+color+' 45%, black) '+alpha+'%, transparent)';
    await check.hover();await page.waitForTimeout(180);
    assert.equal(await check.evaluate(el=>getComputedStyle(el).color),'rgb(24, 58, 85)');
    await compareShadow('0 2px 0 '+shade(35)+', 0 3px 5px '+shade(15));
    await page.mouse.down();await page.waitForTimeout(180);
    assert.equal(await check.evaluate(el=>getComputedStyle(el).color),'rgb(24, 58, 85)');
    await compareShadow('0 1px 1px '+shade(18));
    await page.mouse.up();
   }
   console.log('PASS color foundation '+width+'px: default palette and independent main/complete/warning/fixed/neutral colors');
  });
  for(const width of [320,390,1024])await runCase('theme settings '+width+'px',async()=>{
   const ctx=await browser.newContext({viewport:{width,height:760},timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});
   const page=await ctx.newPage();page.on('pageerror',e=>pageErrors.push(String(e)));
   await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
   await page.goto(url,{waitUntil:'domcontentloaded'});
   const control=id=>page.locator('#'+id);
   const defaults={main:'blue',complete:'light-blue',warning:'red'};
   const mixed={main:'pink',complete:'lime',warning:'gray'};
   const stored=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('colorConfig')));
   const savedConfig=(colors,mode='light')=>({...colors,mode});
   const mode=()=>page.evaluate(()=>document.documentElement.getAttribute('data-color-mode'));
   const waitMode=expected=>page.waitForFunction(expected=>document.documentElement.getAttribute('data-color-mode')===expected,expected);
   const swatchColors=()=>page.locator('.theme-swatch-dot').evaluateAll(nodes=>nodes.map(node=>getComputedStyle(node).backgroundColor));
   const playedEffectColor=()=>page.evaluate(()=>{
    EffectManager.playPreview('confetti');const rgb=EffectManager.themeColorRGB;EffectManager.stopPreview();return rgb;
   });
   const previewFromSettings=async key=>{
    const section=control('settings-section-taskCompletion-toggle');
    if(await section.getAttribute('aria-expanded')!=='true')await section.click();
    const select=control(key+'-effect-type'),original=await select.inputValue();
    await chooseOption(page,select,'confetti');await control('btn-preview-'+key+'-effect').click();
    const rgb=await page.evaluate(()=>{const rgb=EffectManager.themeColorRGB;EffectManager.stopPreview();return rgb});
    await chooseOption(page,select,original);
    return rgb;
   };
   const active=()=>page.evaluate(()=>Object.fromEntries(['main','complete','warning'].map(role=>[role,document.documentElement.getAttribute('data-theme-'+role)])));
   const logo=()=>page.locator('.logo').evaluate(el=>getComputedStyle(el).backgroundImage);
   const initialLogo=await logo();
   const toggle=control('settings-section-colorSettings-toggle');
   const openSettings=async()=>{
    await control('notify-setup').click();
    if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();
   };
   const selected=async config=>{
    for(const [role,id] of Object.entries(config)){
     assert.equal(await control('theme-'+role+'-'+id).getAttribute('aria-pressed'),'true');
     assert.equal(await page.locator('#theme-'+role+'-choices [aria-pressed="true"]').count(),1);
    }
   };
   await openSettings();await selected(defaults);
   // 5列の位置、色名の実描画幅/行数、文字サイズの下限・上限を確認。
   // 選択時に太字になるため、未選択/選択の両CSS状態で全15色を実測する。
   const assertSwatchLayout=async(viewportWidth)=>{
    const metrics=await page.evaluate(()=>{
     const buttons=[...document.querySelectorAll('.theme-choices .theme-swatch')];
     const saved=buttons.map(b=>b.getAttribute('aria-pressed'));
     const read=()=>{
      const rootFont=parseFloat(getComputedStyle(document.documentElement).fontSize);
      return {rootFont,rows:[...document.querySelectorAll('.theme-choices')].map(el=>({
       width:el.clientWidth,scroll:el.scrollWidth,buttons:[...el.children].map(b=>{
        const r=b.getBoundingClientRect(),label=b.lastElementChild,style=getComputedStyle(label),dot=b.firstElementChild.getBoundingClientRect();
        const range=document.createRange();range.selectNodeContents(label);
        const labelRect=label.getBoundingClientRect();
        const lineTops=[...range.getClientRects()].map(rect=>Math.round(rect.top));
        return {name:label.textContent,left:r.left,right:r.right,width:b.clientWidth,scroll:b.scrollWidth,top:r.top,color:getComputedStyle(b.firstElementChild).backgroundColor,
         font:parseFloat(style.fontSize),lineHeight:parseFloat(style.lineHeight),labelHeight:labelRect.height,labelWidth:label.clientWidth,labelScroll:label.scrollWidth,lines:new Set(lineTops).size,dotWidth:dot.width,dotHeight:dot.height};
       })
      }))};
     };
     try{
      buttons.forEach(b=>b.setAttribute('aria-pressed','false'));const normal=read();
      buttons.forEach(b=>b.setAttribute('aria-pressed','true'));const bold=read();
      return {normal,bold};
     }finally{buttons.forEach((b,i)=>b.setAttribute('aria-pressed',saved[i]));}
    });
    const usage=await page.evaluate(()=>Array.from(document.querySelectorAll('.theme-role-heading'),heading=>{
     const label=heading.querySelector('.theme-role-label'),desc=heading.querySelector('.theme-role-description');
     const rect=node=>{const {left,right,top,bottom,width}=node.getBoundingClientRect();return {left,right,top,bottom,width,scroll:node.scrollWidth,client:node.clientWidth}};
     const group=heading.nextElementSibling,note=group.nextElementSibling;
     return {heading:rect(heading),label:rect(label),desc:rect(desc),group:rect(group),note:note?.classList.contains('theme-role-note')?rect(note):null,describedBy:group.getAttribute('aria-describedby'),descId:desc.id};
    }));
    assert.equal(usage.length,3);
    for(const u of usage){
     assert.ok(u.describedBy.split(' ').includes(u.descId));
     assert.ok(u.desc.right<=u.heading.right+1&&u.desc.left>=u.heading.left-1&&u.desc.scroll<=u.desc.client+1,JSON.stringify(u));
     if(viewportWidth<=600)assert.ok(u.desc.top>=u.label.bottom-1,JSON.stringify(u));
     else assert.ok(u.desc.left>=u.label.right-1&&u.desc.top<u.label.bottom,JSON.stringify(u));
     assert.ok(u.group.top>=u.heading.bottom-1,JSON.stringify(u));
     if(u.note){assert.ok(u.note.top>=u.group.bottom&&u.note.scroll<=u.note.client+1&&u.describedBy.includes('theme-warning-note'),JSON.stringify(u));}
    }
    for(const [state,layout] of Object.entries(metrics)){
     const expectedFont=Math.min(.72*layout.rootFont,Math.max(.648*layout.rootFont,.0324*viewportWidth));
     assert.equal(layout.rows.length,3);
     for(const row of layout.rows){
      assert.equal(row.buttons.length,5);assert.ok(row.scroll<=row.width+1);
      assert.equal(new Set(row.buttons.map(b=>b.color)).size,5);
      for(const b of row.buttons){
       const hint=state+' '+viewportWidth+'px '+b.name;
       assert.ok(b.left>=0&&b.right<=viewportWidth+1&&b.scroll<=b.width+1&&Math.abs(b.top-row.buttons[0].top)<1,hint+' bounds');
       assert.ok(Math.abs(b.font-expectedFont)<.06,hint+' font size '+b.font+' vs '+expectedFont);
       assert.ok(b.lines===1&&b.labelHeight<=b.lineHeight+.5&&b.labelScroll<=b.labelWidth+1,hint+' wraps or overflows: '+JSON.stringify(b));
       assert.equal(b.dotWidth,24);assert.equal(b.dotHeight,24);
      }
     }
    }
   };
   await assertSwatchLayout(width);
   if(width===320){
    for(const narrow of [321,340,356]){
     await page.setViewportSize({width:narrow,height:760});
     await assertSwatchLayout(narrow);
    }
    await page.setViewportSize({width,height:760});
    await assertSwatchLayout(width);
   }
   await selected(defaults);
   for(const [role,id] of Object.entries(mixed))await control('theme-'+role+'-'+id).click();
   await selected(mixed);assert.deepEqual(await active(),mixed);assert.deepEqual(await stored(),savedConfig(defaults));assert.notEqual(await logo(),initialLogo);
   assert.equal(await previewFromSettings('complete'),'204, 228, 168');
   assert.equal(await previewFromSettings('full-complete'),'204, 228, 168');
   await page.keyboard.press('Escape');assert.equal(await top(page),'save-confirm-modal');
   await control('save-confirm-cancel').click();assert.deepEqual(await active(),mixed);
   await page.keyboard.press('Escape');await control('save-confirm-discard').click();
   assert.deepEqual(await active(),defaults);assert.equal(await logo(),initialLogo);
   assert.deepEqual(await stored(),savedConfig(defaults));
   await openSettings();await selected(defaults);
   for(const [role,id] of Object.entries(mixed))await control('theme-'+role+'-'+id).click();
   await toggle.click();await control('notify-save-btn').click();
   assert.deepEqual(await stored(),savedConfig(mixed));assert.deepEqual(await active(),mixed);assert.notEqual(await logo(),initialLogo);
   const expectedLogo=await logo();
   await page.reload({waitUntil:'domcontentloaded'});assert.deepEqual(await active(),mixed);assert.equal(await logo(),expectedLogo);
   // 125通りで役割別の色と同系グラデーション、固定色を検証する。
   const combos=await page.evaluate(()=>{
    const root=document.documentElement;
    const value=(node,token)=>getComputedStyle(node).getPropertyValue(token).trim();
    const roles={main:'--primary-color',complete:'--complete-color',warning:'--warning-color'};
    const expected=Object.fromEntries(Object.entries(ColorSettings.palettes).map(([role,palette])=>[role,Object.fromEntries(Object.keys(palette).map(id=>[id,value(document.getElementById('theme-'+role+'-'+id),roles[role])]))]));
    const saved=TodoStore.colorConfig;
    const fixed=['--danger-color','--system-warning-color','--system-warning-background','--system-warning-text','--system-warning-message','--system-warning-hover','--skip-background','--skip-color','--skip-text','--card-bg','--completed-task-background'];
    const fixedBefore=fixed.map(token=>value(root,token));
    const fixture=document.createElement('div');fixture.hidden=true;
    fixture.innerHTML='<div class="todo-item completed-item"></div><div class="todo-item completed-item overdue-completed"></div>';
    document.body.append(fixture);
    const completedRows=[...fixture.children];
    const textFixture=document.createElement('div');textFixture.hidden=true;
    textFixture.innerHTML='<div class="todo-badge badge-green"></div><div class="dropdown"><button class="complete-btn">完了</button><button class="complete-btn">完全完了</button></div>';
    document.body.append(textFixture);
    const textNodes=[...textFixture.querySelectorAll('.badge-green, .complete-btn'),document.querySelector('#full-complete-modal h3'),document.querySelector('#all-full-complete-modal h3')];
    const confirmButtons=[document.getElementById('full-complete-confirm'),document.getElementById('all-full-complete-confirm')];
    const expectedComplete={
      'light-blue':['rgb(48, 122, 187)','rgb(125, 195, 242)','rgb(24, 58, 85)'],
      'light-pink':['rgb(178, 85, 137)','rgb(239, 191, 215)','rgb(85, 41, 62)'],
      'light-purple':['rgb(129, 101, 173)','rgb(195, 173, 238)','rgb(65, 43, 105)'],
      'lime':['rgb(97, 128, 47)','rgb(182, 217, 130)','rgb(52, 76, 25)'],
      'light-yellow':['rgb(146, 112, 24)','rgb(241, 216, 136)','rgb(90, 66, 16)']
    };
    const expectedEffects={
     'light-blue':'190, 225, 255',
     'light-pink':'244, 210, 227',
     'light-purple':'213, 198, 243',
     'lime':'204, 228, 168',
     'light-yellow':'245, 228, 172',
    };
    const logoByMain={};let valid=true,count=0;
    for(const main of Object.keys(expected.main))for(const complete of Object.keys(expected.complete))for(const warning of Object.keys(expected.warning)){
     const config={main,complete,warning};ColorSettings.apply(config);
     for(const [role,id] of Object.entries(config))valid&&=value(root,roles[role])===expected[role][id];
     valid&&=fixed.every((token,i)=>value(root,token)===fixedBefore[i]);
     valid&&=completedRows.every(row=>getComputedStyle(row).backgroundColor==='rgb(248, 249, 250)');
     valid&&=value(root,'--complete-effect-rgb')===expectedEffects[complete];
     const [text,bg,fg]=expectedComplete[complete];
     valid&&=textNodes.every(node=>getComputedStyle(node).color===text);
     valid&&=confirmButtons.every(node=>getComputedStyle(node).backgroundColor===bg&&getComputedStyle(node).color===fg);
     const gradient=getComputedStyle(document.querySelector('.logo')).backgroundImage;
     if(!logoByMain[main])logoByMain[main]=gradient;
     valid&&=logoByMain[main]===gradient;
     count++;
    }
    fixture.remove();textFixture.remove();ColorSettings.apply(saved);
    return {valid,count,logos:new Set(Object.values(logoByMain)).size};
   });
   assert.deepEqual(combos,{valid:true,count:125,logos:5});
   await openSettings();await selected(mixed);assert.equal(await control('theme-reset').count(),0);
   for(const [role,id] of Object.entries(defaults))await control('theme-'+role+'-'+id).click();
   await selected(defaults);assert.deepEqual(await active(),defaults);assert.deepEqual(await stored(),savedConfig(mixed));
   await control('notify-save-btn').click();assert.deepEqual(await active(),defaults);
   assert.deepEqual(await stored(),savedConfig(defaults));assert.equal(await logo(),initialLogo);
   // 固定ライトはOSのダーク設定に影響されない。
   await page.emulateMedia({colorScheme:'dark'});assert.equal(await mode(),'light');
   assert.equal(await page.locator('body').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(248, 249, 250)');
   await openSettings();const lightSwatches=await swatchColors();
   assert.equal(await control('theme-mode-select').inputValue(),'light');
   assert.equal(await control('theme-mode-select').locator('option[value="light"]').textContent(),'ライトモード');
   await chooseOption(page,control('theme-mode-select'),'dark');await waitMode('dark');
   assert.notDeepEqual(await swatchColors(),lightSwatches);assert.deepEqual(await stored(),savedConfig(defaults));
   assert.equal(await previewFromSettings('complete'),'137, 181, 219');
   await control('notify-cancel').click();await waitMode('light');assert.deepEqual(await swatchColors(),lightSwatches);
   await openSettings();assert.equal(await control('theme-mode-select').inputValue(),'light');
   await chooseOption(page,control('theme-mode-select'),'dark');
   for(const [role,id] of Object.entries(mixed))await control('theme-'+role+'-'+id).click();
   await control('notify-save-btn').click();await waitMode('dark');
   assert.deepEqual(await stored(),savedConfig(mixed,'dark'));assert.deepEqual(await active(),mixed);
   assert.equal(await page.locator('body').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(21, 23, 25)');
   assert.equal(await page.locator('html').evaluate(el=>getComputedStyle(el).colorScheme),'dark');
   await page.emulateMedia({colorScheme:'light'});assert.equal(await mode(),'dark');
   await page.reload({waitUntil:'domcontentloaded'});await waitMode('dark');assert.deepEqual(await active(),mixed);
   await openSettings();await selected(mixed);assert.equal(await control('theme-mode-select').inputValue(),'dark');
   const darkSwatches=await swatchColors();assert.notDeepEqual(darkSwatches,lightSwatches);
   await assertSwatchLayout(width);
   // 全125組についてモード/選択肢のCSS、固定色、完了カードを実測する。
   const darkCombos=await page.evaluate(()=>{
    const root=document.documentElement,style=node=>getComputedStyle(node);
    const token=(node,key)=>style(node).getPropertyValue(key).trim().toLowerCase();
    const roles={main:'--primary-color',complete:'--complete-color',warning:'--warning-color'};
    const expected=Object.fromEntries(Object.entries(ColorSettings.palettes).map(([role,palette])=>[role,Object.fromEntries(Object.keys(palette).map(id=>[id,token(document.getElementById('theme-'+role+'-'+id),roles[role])]))]));
    const fixed=['--danger-color','--system-warning-color','--system-warning-background','--system-warning-text','--system-warning-message','--system-warning-hover','--skip-background','--skip-color','--skip-text','--card-bg','--completed-task-background'];
    const before=fixed.map(key=>token(root,key));
    const fixture=document.createElement('div');fixture.hidden=true;
    fixture.innerHTML='<div class="todo-item completed-item"></div><div class="todo-item completed-item overdue-completed"></div><div class="todo-badge badge-green"></div><div class="dropdown"><button class="complete-btn">完全完了</button></div>';
    document.body.append(fixture);
    const textNodes=[...fixture.querySelectorAll('.badge-green,.complete-btn'),document.querySelector('#full-complete-modal h3'),document.querySelector('#all-full-complete-modal h3')];
    // 実際の完了リストの一括ボタンと見出しも、描画を保存状態と分離して検証する。
    const currentList=document.getElementById('current-list'),oldNodes=[...currentList.childNodes];
    const completedHeader=document.querySelector('#section-current .section-header');
    const oldBorder=completedHeader.style.borderBottomColor;
    const currentTitle=document.getElementById('current-section-title'),oldTitle=currentTitle.textContent;
    TodoRenderer.renderCurrent([TaskFactory.create({id:'palette-test',name:'配色検証',scheduledDate:TaskDate.toKey(),start:'09:00',end:'10:00',isCompleted:true,completedTime:'10:00'})],'start','completed');
    const buttons=[document.getElementById('full-complete-confirm'),document.getElementById('all-full-complete-confirm'),currentList.querySelector('.add-btn')];
    const mainButtons=[document.getElementById('shop-setup'),document.getElementById('notify-save-btn')];
    const settingsButton=document.getElementById('notify-setup');
    const mainHeader=document.querySelector('#section-future .section-header');
    const mix=(hex,card)=>'#'+hex.slice(1).match(/../g).map((v,i)=>Math.round(parseInt(v,16)*.75+parseInt(card.slice(i*2+1,i*2+3),16)*.25).toString(16).padStart(2,'0')).join('');
    const rgb=hex=>'rgb('+hex.slice(1).match(/../g).map(n=>parseInt(n,16)).join(', ')+')';
    const luminance=hex=>hex.slice(1).match(/../g).map(n=>parseInt(n,16)/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4).reduce((s,c,i)=>s+c*[.2126,.7152,.0722][i],0);
    const contrast=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
    const expectedLogos={
     blue:['#3F83DD','#5B9DEB','#7EB5F6'],
     pink:['#C75D8E','#D979A5','#EBA2C1'],
     purple:['#956DDB','#AE89E7','#C6A9F0'],
     green:['#4BA77F','#70B994','#9CD4B6'],
     yellow:['#C9A23A','#D2B556','#E4CD83'],
    };
    const expectedEffects={
     'light-blue':'137, 181, 219',
     'light-pink':'208, 136, 172',
     'light-purple':'150, 120, 209',
     'lime':'150, 197, 81',
     'light-yellow':'214, 184, 88',
    };
    const logos={};let valid=true,count=0,minContrast=Infinity;
    for(const main of Object.keys(expected.main))for(const complete of Object.keys(expected.complete))for(const warning of Object.keys(expected.warning)){
     const config={main,complete,warning,mode:'dark'};ColorSettings.apply(config);
     for(const role of Object.keys(roles))valid&&=token(root,roles[role])===expected[role][config[role]];
     valid&&=fixed.every((key,i)=>token(root,key)===before[i]);
     valid&&=[...fixture.querySelectorAll('.completed-item')].every(row=>style(row).backgroundColor==='rgb(41, 45, 49)');
     valid&&=textNodes.every(node=>style(node).color===rgb(token(root,'--complete-text')));
     valid&&=token(root,'--complete-effect-rgb')===expectedEffects[complete];
     for(const prefix of ['primary','complete'])valid&&=token(root,'--'+prefix+'-action-background')===mix(token(root,'--'+prefix+'-color'),token(root,'--card-bg'));
     const mainAction=rgb(token(root,'--primary-action-background')),completeAction=rgb(token(root,'--complete-action-background'));
     valid&&=mainButtons.every(node=>style(node).backgroundColor===mainAction&&style(node).color===rgb(token(root,'--primary-action-foreground')));
     valid&&=style(settingsButton).borderTopColor===mainAction&&style(settingsButton).backgroundColor===rgb(token(root,'--card-bg'))&&style(settingsButton).color===rgb(token(root,'--primary-text'));
     valid&&=buttons.every(node=>style(node).backgroundColor===completeAction&&style(node).color===rgb(token(root,'--complete-action-foreground')));
     valid&&=style(mainHeader).borderBottomColor===mainAction&&style(completedHeader).borderBottomColor===completeAction;
     valid&&=style(currentList.querySelector('.completed-item')).borderLeftColor===rgb(token(root,'--complete-color'));
     const gradient=style(document.querySelector('.logo')).backgroundImage;
     valid&&=expectedLogos[main].every(stop=>gradient.includes(rgb(stop)));
     if(!logos[main])logos[main]=gradient;valid&&=logos[main]===gradient;
     for(const [fg,bg] of [['--primary-foreground','--primary-color'],['--primary-action-foreground','--primary-action-background'],['--complete-action-foreground','--complete-action-background'],['--primary-text','--primary-background'],['--complete-text','--card-bg'],['--complete-text','--complete-badge-background'],['--complete-foreground','--complete-color'],['--complete-foreground','--complete-interaction-color'],['--warning-text','--warning-background'],['--danger-foreground','--danger-color'],['--danger-color','--card-bg'],['--text-primary','--control-bg'],['--text-secondary','--completed-task-background'],['--system-warning-message','--system-warning-background']]){
      minContrast=Math.min(minContrast,contrast(token(root,fg),token(root,bg)));
     }
     count++;
    }
    fixture.remove();currentList.replaceChildren(...oldNodes);completedHeader.style.borderBottomColor=oldBorder;currentTitle.textContent=oldTitle;ColorSettings.apply(TodoStore.colorConfig);
    return {valid,count,logos:new Set(Object.values(logos)).size,minContrast};
   });
   assert.equal(darkCombos.valid,true);assert.equal(darkCombos.count,125);assert.equal(darkCombos.logos,5);
   assert.ok(darkCombos.minContrast>=4.5,'dark palette text contrast: '+darkCombos.minContrast);
   await chooseOption(page,control('theme-mode-select'),'system');await waitMode('light');
   assert.deepEqual(await stored(),savedConfig(mixed,'dark'));assert.deepEqual(await swatchColors(),lightSwatches);
   await page.emulateMedia({colorScheme:'dark'});await waitMode('dark');assert.deepEqual(await swatchColors(),darkSwatches);
   assert.equal(await previewFromSettings('full-complete'),'150, 197, 81');
   await page.emulateMedia({colorScheme:'light'});await waitMode('light');
   assert.equal(await previewFromSettings('full-complete'),'204, 228, 168');
   await control('notify-save-btn').click();await waitMode('light');
   assert.deepEqual(await stored(),savedConfig(mixed,'system'));assert.deepEqual(await active(),mixed);
   assert.equal(await playedEffectColor(),'204, 228, 168');
   await openSettings();await chooseOption(page,control('theme-mode-select'),'light');
   await control('theme-main-blue').click();
   await page.emulateMedia({colorScheme:'dark'});assert.equal(await mode(),'light');
   assert.deepEqual(await swatchColors(),lightSwatches);
   assert.equal(await previewFromSettings('complete'),'204, 228, 168');
   assert.equal(await control('theme-mode-select').inputValue(),'light');
   assert.equal(await control('theme-main-blue').getAttribute('aria-pressed'),'true');
   assert.deepEqual(await active(),{...mixed,main:'blue'});assert.deepEqual(await stored(),savedConfig(mixed,'system'));
   await control('notify-cancel').click();await waitMode('dark');
   assert.deepEqual(await active(),mixed);assert.equal(await playedEffectColor(),'150, 197, 81');
   await openSettings();assert.equal(await control('theme-mode-select').inputValue(),'system');await selected(mixed);
   await page.emulateMedia({colorScheme:'light'});await waitMode('light');
   await control('notify-cancel').click();await page.emulateMedia({colorScheme:'dark'});await waitMode('dark');
   await page.reload({waitUntil:'domcontentloaded'});await waitMode('dark');assert.deepEqual(await stored(),savedConfig(mixed,'system'));
   await openSettings();await chooseOption(page,control('theme-mode-select'),'light');await control('notify-save-btn').click();await waitMode('light');
   assert.deepEqual(await stored(),savedConfig(mixed));
   assert.equal(await page.locator('meta[name="theme-color"]').getAttribute('content'),'#BF527F');
   console.log('PASS theme settings '+width+'px: five swatches per role, 125 combinations, live preview/effects/cancel/save/reload and fixed colors');
  });
  await runCase('committed favicon and browser theme color without reload',async()=>{
   const ctx=await browser.newContext({viewport:{width:1024,height:760},timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});
   const page=await ctx.newPage();page.on('pageerror',e=>pageErrors.push(String(e)));
   await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
   await page.goto(url,{waitUntil:'domcontentloaded'});
   const control=id=>page.locator('#'+id),favicon=()=>control('app-favicon').getAttribute('href');
   const themeColor=()=>control('app-theme-color').getAttribute('content');
   const actionColor=()=>page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--primary-action-background').trim());
   const colors={light:{blue:'#1a73e8',pink:'#BF527F',purple:'#8055BC',green:'#31865C',yellow:'#D2A51B'},dark:{blue:'#5988C5',pink:'#B26586',purple:'#8C72B1',green:'#5C9479',yellow:'#B39B4D'}};

   const openSettings=async()=>{
    await control('notify-setup').click();
    const toggle=control('settings-section-colorSettings-toggle');
    if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();
   };
   assert.equal(await favicon(),'images/favicon.png');assert.equal(await themeColor(),colors.light.blue);
   let navigations=0;page.on('framenavigated',f=>{if(f===page.mainFrame())navigations++});
   for(const mode of ['light','dark'])for(const main of ['pink','purple','green','yellow','blue']){
    const beforeTheme=await themeColor(),before=await favicon(),expected=main==='blue'?'images/favicon.png':`images/favicon-${main}.png`;
    await openSettings();await chooseOption(page,control('theme-mode-select'),mode);await control('theme-main-'+main).click();
    assert.equal(await favicon(),before);assert.equal(await themeColor(),beforeTheme);
    await control('notify-save-btn').click();assert.equal(await favicon(),expected);
    assert.equal(await themeColor(),colors[mode][main]);assert.equal(await themeColor(),await actionColor());
    const dimensions=await page.evaluate(async()=>{
     const image=new Image();image.src=document.getElementById('app-favicon').href;await image.decode();
     return [image.naturalWidth,image.naturalHeight];
    });
    assert.deepEqual(dimensions,[32,32]);assert.equal(navigations,0);
   }
   await openSettings();await control('theme-main-pink').click();await control('notify-cancel').click();
   assert.equal(await favicon(),'images/favicon.png');assert.equal(await themeColor(),colors.dark.blue);
   await openSettings();await control('theme-main-green').click();await control('notify-save-btn').click();
   assert.equal(await favicon(),'images/favicon-green.png');assert.equal(await themeColor(),colors.dark.green);assert.equal(navigations,0);
   await page.emulateMedia({colorScheme:'light'});assert.equal(await themeColor(),colors.dark.green);
   await openSettings();await chooseOption(page,control('theme-mode-select'),'system');await control('notify-save-btn').click();
   assert.equal(await themeColor(),colors.light.green);
   await page.emulateMedia({colorScheme:'dark'});await page.waitForFunction(expected=>document.querySelector('meta[name="theme-color"]').content===expected,colors.dark.green);
   await openSettings();await control('theme-main-pink').click();
   await page.emulateMedia({colorScheme:'light'});assert.equal(await themeColor(),colors.dark.green);
   await control('notify-cancel').click();assert.equal(await themeColor(),colors.light.green);
   assert.equal(navigations,0);
   await page.reload({waitUntil:'domcontentloaded'});assert.equal(await favicon(),'images/favicon-green.png');
   assert.equal(await page.locator('link[rel="apple-touch-icon"]').getAttribute('href'),'images/apple-touch-icon.png');
   assert.equal(await page.locator('link[rel="manifest"]').getAttribute('href'),'manifest.webmanifest');
   assert.equal(await themeColor(),colors.light.green);assert.equal(await themeColor(),await actionColor());
   assert.equal(await page.locator('meta[name="theme-color"]').count(),1);
   const manifest=await page.evaluate(async()=>await (await fetch('manifest.webmanifest')).json());assert.equal(manifest.theme_color,'#212428');assert.equal(manifest.background_color,'#f8f9fa');
   await ctx.close();console.log('PASS favicon and browser theme color: five valid PNGs, 10 action colors, preview/cancel/save/OS/reload, no navigation on save and fixed neutral manifest theme color');
  });
  await runCase('warning roles across light and dark palettes',async()=>{
   const ctx=await browser.newContext({viewport:{width:1024,height:760},timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});
   const page=await ctx.newPage();page.on('pageerror',e=>pageErrors.push(String(e)));
   await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
   await page.goto(url,{waitUntil:'domcontentloaded'});
   const cases=await page.evaluate(()=>{
    const root=document.documentElement,saved=TodoStore.colorConfig;
    const fixture=document.createElement('div');fixture.hidden=true;
    fixture.innerHTML='<div class="future-todo-row normal"><div class="future-todo-type">チェック</div></div><div class="future-todo-row source-missing"><div class="future-todo-type">チェック</div></div><div class="future-todo-row source-missing todo-highlighted"></div><div class="future-todo-row schedule-skipped"><div class="future-todo-type">スキップ</div></div><div class="future-todo-row schedule-skipped todo-highlighted"><div class="future-todo-type">スキップ</div></div><div class="future-todo-row source-missing schedule-skipped todo-highlighted"><div class="future-todo-type">スキップ</div></div><div class="toast-item toast-attention"><button class="toast-action">確認する</button></div><div class="toast-item toast-warning"><div class="toast-message">制限中</div></div><button class="delete-btn">削除</button>';
    document.body.append(fixture);
    const style=s=>getComputedStyle(fixture.querySelector(s)),token=name=>getComputedStyle(root).getPropertyValue('--'+name).trim();
    const probe=document.createElement('div');fixture.append(probe);
    const resolvedColor=css=>{probe.style.color=css;return getComputedStyle(probe).color};
    const resolvedShadow=css=>{probe.style.boxShadow=css;return getComputedStyle(probe).boxShadow};
    const row=(s)=>({bg:style(s).backgroundColor,line:style(s).borderLeftColor,shadow:style(s).boxShadow});
    const colors=[];
    for(const mode of ['light','dark'])for(const warning of Object.keys(ColorSettings.palettes.warning)){
     ColorSettings.apply({...saved,main:'blue',mode,warning});
     const color=resolvedColor(token('warning-color')),bg=resolvedColor(token('warning-background')),fg=resolvedColor(token('warning-text'));
     const skipColor=resolvedColor(token('skip-color')),skipBg=resolvedColor(token('skip-background')),skipText=resolvedColor(token('skip-text'));
     const expectedShadow=resolvedShadow('0 0 0 2px '+(mode==='light'?'#ffffff':'#212428')+', 0 0 0 3px '+color+', 0 0 10px 3px color-mix(in srgb, '+color+' '+(mode==='light'?78:65)+'%, transparent)');
     const missing=row('.source-missing:not(.todo-highlighted)'),highlighted=row('.source-missing.todo-highlighted:not(.schedule-skipped)');
     const skip=row('.schedule-skipped:not(.todo-highlighted)'),skipHighlighted=row('.schedule-skipped.todo-highlighted:not(.source-missing)'),both=row('.source-missing.schedule-skipped');
     const toast=style('.toast-attention'),system=style('.toast-warning');
     const expectedSystem=mode==='light'?['rgb(235, 237, 240)','rgb(160, 168, 178)','rgb(70, 81, 93)','rgb(83, 96, 108)']:['rgb(48, 53, 59)','rgb(154, 165, 176)','rgb(224, 227, 231)','rgb(192, 200, 208)'];
     const actualSystem=[system.backgroundColor,system.borderLeftColor,system.color,style('.toast-warning .toast-message').color];
     const expectedToastText=resolvedColor(mode==='light'?'color-mix(in srgb, '+fg+' 85%, black)':fg);
     const checks={
      normal:row('.normal').line===resolvedColor(token('primary-color')),
      missing:missing.bg===bg&&missing.line===color&&style('.source-missing:not(.todo-highlighted) .future-todo-type').color===fg,
      highlight:highlighted.bg===bg&&highlighted.line===color&&highlighted.shadow===expectedShadow,
      skip:skip.bg===skipBg&&skip.line===skipColor&&style('.schedule-skipped:not(.todo-highlighted) .future-todo-type').color===skipText,
      skipHighlight:skipHighlighted.bg===skipBg&&skipHighlighted.line===color&&skipHighlighted.shadow===expectedShadow&&style('.schedule-skipped.todo-highlighted:not(.source-missing) .future-todo-type').color===skipText,
      both:both.bg===bg&&both.line===color&&both.shadow===expectedShadow,
      toast:toast.backgroundColor===bg&&toast.borderLeftColor===color&&toast.color===expectedToastText&&style('.toast-attention .toast-action').borderTopColor===color&&style('.toast-attention .toast-action').color===expectedToastText,
      system:expectedSystem.every((expected,i)=>actualSystem[i]===expected)&&getComputedStyle(document.getElementById('notify-start-empty')).color===expectedSystem[2],
      danger:style('.delete-btn').color===(mode==='light'?'rgb(217, 48, 37)':'rgb(242, 139, 130)')
     };
     colors.push({mode,warning,checks});
    }
    fixture.remove();ColorSettings.apply(saved);return colors;
   });
   assert.equal(cases.length,10);
   for(const item of cases)for(const [key,ok] of Object.entries(item.checks))assert.equal(ok,true,item.mode+' '+item.warning+' '+key);
   await ctx.close();console.log('PASS warning roles: 10 palettes, review/toast/highlights, fixed skip/system gray/danger red');
  });
  for(const width of [320,390,1024])await runCase('toast scroll and fold '+width+'px',async()=>{
   const ctx=await browser.newContext({viewport:{width,height:760},timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});
   const page=await ctx.newPage();page.on('pageerror',e=>pageErrors.push(String(e)));
   await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
   await page.addInitScript(()=>localStorage.setItem('notifyConfig',JSON.stringify({startNotify:false,endNotify:false})));
   await page.goto(url,{waitUntil:'domcontentloaded'});
   const list=page.locator('#toast-routine-list'),priority=page.locator('#toast-priority-list');
   const toggle=page.locator('#toast-toggle'),newest=page.locator('#toast-newest');
   const card=id=>page.locator('#toast-'+id);
   const show=async(id,highlightNew=true,group='todo-notification')=>page.evaluate(({id,highlightNew,group})=>{
    ToastManager.show({id,title:'Todo開始の時間です',message:'テスト通知 '+id+' (10:00～11:00)',group,highlightNew});
   },{id,highlightNew,group});
   const state=()=>list.evaluate(el=>({top:el.scrollTop,max:el.scrollHeight-el.clientHeight,height:el.clientHeight}));
   const scroll=async(top)=>list.evaluate((el,top)=>{el.scrollTop=top;el.dispatchEvent(new Event('scroll'))},top);
   const fit=async()=>{
    const box=await page.locator('#toast-container').boundingBox();
    const viewport=page.viewportSize();assert.ok(box.height<=viewport.height/2+1,JSON.stringify({box,viewport}));
    assert.ok(box.y>=0&&box.y+box.height<=viewport.height&&box.x>=0&&box.x+box.width<=width+1,JSON.stringify(box));
   };
   await page.evaluate(()=>{for(const e of [...ToastManager.entries])ToastManager.finishRemoval(e)});
   for(let i=0;i<9;i++)await show('initial-'+i,false);
   assert.equal(await list.locator('.toast-item').count(),9);
   assert.equal(await list.locator('.toast-new').count(),0);
   await fit();let position=await state();assert.ok(position.max>0);assert.ok(Math.abs(position.top-position.max)<=1,JSON.stringify(position));
   await scroll(0);await show('new-a');await show('new-b');
   assert.equal((await state()).top,0);assert.match(await newest.innerText(),/2件/);
   // wheel/scroll and jump only reveal the cards; they do not acknowledge them.
   await newest.click();position=await state();assert.ok(Math.abs(position.top-position.max)<=1,JSON.stringify(position));
   assert.equal(await newest.isHidden(),true);assert.equal(await card('new-b').evaluate(el=>el.classList.contains('toast-new')),true);
   // 新着の出現アニメーション中は、まだ表示済みとみなさない。
   await page.bringToFront();
   await waitForToastEntry(card('new-b'));
   const visible=await card('new-b').evaluate(el=>{
    const bounds=ToastManager.routineList.getBoundingClientRect(),rect=el.getBoundingClientRect();
    return {hidden:document.hidden,rect:rect.toJSON(),bounds:bounds.toJSON(),
     visible:ToastManager.isVisible([...ToastManager.entries].find(e=>e.toast===el),bounds)};
   });
   assert.equal(visible.hidden,false,JSON.stringify(visible));assert.equal(visible.visible,true,JSON.stringify(visible));
   await page.locator('#section-current h2').click();
   assert.equal(await card('new-b').evaluate(el=>el.classList.contains('toast-new')),false,JSON.stringify(visible));
   // Pointer held at the bottom must not move the scroll position when new cards arrive.
   await card('new-b').scrollIntoViewIfNeeded();
   const r=await card('new-b').boundingBox();await page.mouse.move(r.x+20,r.y+20);await page.mouse.down();
   const held=await state();await show('held');assert.ok(Math.abs((await state()).top-held.top)<=1);
   await page.mouse.move(5,5);await page.mouse.up();
   await scroll(0);await toggle.click();assert.equal(await list.isHidden(),true);
   await show('folded');assert.match(await toggle.innerText(),/13件/);assert.equal(await card('folded').isHidden(),true);
   await show('important',false,'operation-result');
   assert.equal(await card('important').isVisible(),true);await fit();
   await toggle.click();assert.equal(await list.isVisible(),true);assert.equal((await state()).top,0);
   assert.ok(await card('folded').evaluate(el=>el.classList.contains('toast-new')));
   assert.ok(await newest.isVisible());await fit();
   // More important notices use their own scroll region within the shared height budget.
   for(let i=0;i<7;i++)await show('priority-'+i,false,'system-warning');
   assert.equal(await priority.locator('.toast-item').count(),8);
   assert.equal(await priority.evaluate(el=>el.scrollHeight>el.clientHeight),true);
   assert.ok(Math.abs(await priority.evaluate(el=>el.scrollHeight-el.clientHeight-el.scrollTop))<=1);
   await fit();await page.setViewportSize({width,height:500});await fit();
   assert.ok(await toggle.isVisible());await toggle.click();await fit();
   assert.equal(await list.isHidden(),true);assert.ok(await priority.isVisible());
   await page.evaluate(()=>ToastManager.removeWhere(()=>true,'todo-notification'));
   assert.equal(await toggle.isHidden(),true);assert.equal(await priority.locator('.toast-item').count(),8);await fit();
   await ctx.close();console.log('PASS toast scroll/fold '+width+'px: half viewport, individual cards, new arrival follow/hold/jump, independent priority');
  });
  assert.deepEqual(pageErrors,[], "unexpected browser page errors");
  assert.deepEqual(failures,[], "failed browser cases");
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exit(1)});
