const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),http=require('http'),assert=require('assert/strict');
const site=path.join(__dirname,'../docs');
const server=http.createServer((req,res)=>{
 const p=path.join(site,new URL(req.url,'http://localhost').pathname.replace(/^\//,'')||'index.html');
 if(!p.startsWith(site+path.sep)||!fs.existsSync(p)||fs.statSync(p).isDirectory()){res.statusCode=404;return res.end()}
 res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.wav':'audio/wav'})[path.extname(p)]||'application/octet-stream');
 fs.createReadStream(p).pipe(res);
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 const weekdays=[0,1,2,3,4,5,6];
 const base={id:'mon',name:'筋トレ',start:'00:00',end:'23:58',taskType:'check',hasTime:true,isCarryOver:true,notifyOverride:'start'};
 const seed=Object.fromEntries(weekdays.map(i=>[i,[]]));
 seed[1]=[base];seed[3]=[{...base,id:'wed',notifyOverride:'none',isCarryOver:false}];seed[5]=[{...base,id:'fri'}];seed[4]=[{...base,id:'other',name:'別Todo'}];
 const pageErrors=[];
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
 const openConfirm=async(page,name='変更後')=>{
  await page.locator('#input-todo-name').fill(name);
  await save(page);
  assert.equal(await top(page),'weekly-edit-modal');
 };
 try{
  for(const width of [320,390,1024]){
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
   assert.equal(after[3][0].id,'wed');assert.equal(after[3][0].name,'変更後');assert.equal(after[3][0].notifyOverride,'none');assert.equal(after[3][0].isCarryOver,false);
   assert.deepEqual(after[5],before[5]);
   assert.equal(after[4].length,2);assert.deepEqual(after[4][0],before[4][0]);assert.equal(after[4][1].name,'変更後');assert.equal(after[4][1].notifyOverride,'start');assert.equal(after[4][1].isCarryOver,true);
   assert.notEqual(after[4][1].id,'mon');
   assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('modal-scroll-locked')),false);
   await page.reload({waitUntil:'domcontentloaded'});assert.deepEqual(await storage(page),after);
   await ctx.close();
   console.log('PASS real browser '+width+'px: layout, locked source, cancel/Esc/backdrop, differential edit/new day/reload');
  }
  {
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
  }
  {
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
  }
  assert.deepEqual(pageErrors,[]);
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exit(1)});
