const fs=require('fs'), vm=require('vm'), assert=require('assert/strict');
const script=fs.readFileSync(require('node:path').resolve(__dirname,'../docs/script/soundManager.js'),'utf8');
const defs=['effectDefinitions.js','soundDefinitions.js'].map(f=>fs.readFileSync(require('node:path').resolve(__dirname,'../docs/script',f),'utf8')).join('\n');
let count=0;
function test(name,fn){return Promise.resolve().then(fn).then(()=>{count++;console.log('PASS',name)})}
const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve()};
async function setup(locked=false,{deferLoads=false,notifyConfig={},deferDecode=[]}={}){
 let now=10000,nextTimer=0;const listeners={},warnings=[],timers=new Map(),loads=[],held=new Map(),decodes=new Map(),rawIds=new Map();
 class FakeAudioContext{
  constructor(){this.state=locked?'suspended':'running';this.currentTime=0;this.destination={};this.sources=[];this.listeners={};this.failStart=false;this.failResume=false;this.deferResume=false;this.resumeCalls=0;this.throwResume=false;this.resumeRequests=[]}
  addEventListener(t,fn){this.listeners[t]=fn}
  setState(s){this.state=s;this.listeners.statechange?.()}
  resume(){this.resumeCalls++;if(this.throwResume)throw Error('sync fail');if(this.failResume)return Promise.reject(Error('blocked'));if(this.deferResume)return new Promise((r,j)=>{this.release=()=>{this.setState('running');r()};this.resumeRequests.push({resolve:r,reject:j,release:this.release})});this.setState('running');return Promise.resolve()}
  async decodeAudioData(raw){const id=rawIds.get(raw);if(deferDecode.includes(id))return new Promise((resolve,reject)=>decodes.set(id,{resolve,reject}));const b=Buffer.from(raw);let rate,align,n;for(let p=12;p+8<=b.length;){const id=b.toString('ascii',p,p+4),len=b.readUInt32LE(p+4);if(id==='fmt '){rate=b.readUInt32LE(p+12);align=b.readUInt16LE(p+20)}if(id==='data')n=len;p+=8+len+(len%2)}return {duration:n/rate/align}}
  createGain(){return {gain:{value:1},connect(){},disconnect(){this.disconnected=true}}}
  createBufferSource(){const ctx=this,s={connect(g){this.gain=g},start(t){if(ctx.failStart){ctx.failStart=false;throw Error('start failure')}this.started=t},stop(){this.stopped=true},disconnect(){this.disconnected=true},finish(){this.onended?.()}};this.sources.push(s);return s}
 }
 const win={AudioContext:FakeAudioContext,addEventListener(t,fn){listeners[t]=fn},async fetch(path,options){assert.equal(this,win);const id=path.split('/').at(-1).replace('.wav','');loads.push(id);const b=fs.readFileSync(require('node:path').resolve(__dirname,'../docs',path.slice(2)));rawIds.set(b,id);const response={ok:true,arrayBuffer:async()=>b};if(deferLoads)return new Promise((resolve,reject)=>held.set(id,{resolve:()=>resolve(response),reject,signal:options?.signal}));return response}};
 const vmctx=vm.createContext({window:win,AbortController,Date:{now:()=>now},setTimeout:(fn,ms)=>{let id=++nextTimer;timers.set(id,{fn,due:now+ms});return id},clearTimeout:id=>timers.delete(id),console:{warn:(...args)=>warnings.push(args)},TodoStore:{notifyConfig:{volume:.5,...notifyConfig}}});
 vm.runInContext(defs+'\n'+script,vmctx);const m=vm.runInContext('SoundManager',vmctx);
 const initPromise=m.init();if(!deferLoads&&!deferDecode.length){await initPromise;assert.equal(m.buffers.size,20)}
 const a=m.ctx;
 const advance=(ms,audioMs=ms)=>{now+=ms;a.currentTime+=audioMs/1000;for(const [id,t] of [...timers])if(t.due<=now&&timers.delete(id))t.fn()};
 const duration=k=>m.getDurationMs(k);
 const finish=()=>{const active=m.active;assert.ok(active);advance(Math.max(0,active.durationMs-(a.currentTime-active.startedAt)*1000));active.source.finish();return active.source};
 const kind=()=>m.active?.item.type??null;
 const queued=()=>Array.from(m.queue,i=>i.type);
 const request=(type,key='game1')=>type==='start'||type==='end'?m.playNotifier(key,type):m.playComplete(key,type);
 return {m,a,advance,duration,finish,kind,queued,request,listeners,warnings,vmctx,timers,loads,held,decodes,initPromise,release:async id=>{assert(held.has(id),id);held.get(id).resolve();await flush()},fail:async id=>{held.get(id).reject(Error("fetch failed"));await flush()}};
}
(async()=>{
 await test('all four purposes deduplicate active / queued, independent even same ID',async()=>{
  for(const t of ['start','end','complete','fullComplete']){
   let h=await setup();assert(h.request(t));assert(!h.request(t,'game2'));assert.equal(h.kind(),t);
   h.finish();assert(h.request(t,'game2'));h.finish();
   h=await setup();h.m.playPreview('game1');assert(h.request(t));assert(!h.request(t,'game2'));assert.deepEqual(h.queued(),[t]);
  }
  const h=await setup();for(const t of ['start','end','complete','fullComplete'])assert(h.request(t));
  assert.equal(h.kind(),'start');assert.deepEqual(h.queued(),['end','complete','fullComplete']);
  const played=[];while(h.kind()){played.push(h.kind());h.finish()}assert.deepEqual(played,['start','end','complete','fullComplete']);
 });
 await test('end before waiting start, never interrupts active; FIFO otherwise',async()=>{
  const h=await setup();h.request('complete');h.request('fullComplete');h.request('start');h.request('end');
  assert.equal(h.kind(),'complete');assert.deepEqual(h.queued(),['fullComplete','end','start']);
  let played=[];while(h.kind()){played.push(h.kind());h.finish()}assert.deepEqual(played,['complete','fullComplete','end','start']);
 });
 await test('wait >= 3000ms rejected; remaining plus queued durations counted',async()=>{
  const h=await setup();h.m.buffers.set('game1',{duration:2});h.m.buffers.set('game2',{duration:1});h.request('start');h.request('end','game2');
  assert(!h.request('complete'));assert(!h.request('fullComplete'));h.advance(1);assert(h.request('complete'));
 });
 await test('remaining duration uses audio clock not wall time, suspended gap',async()=>{
  const h=await setup();h.m.buffers.set('game1',{duration:4});h.request('start');h.advance(5000,0);assert(!h.request('complete'));h.advance(1001);assert(h.request('complete'));
 });
 await test('completion expiry exactly 3 seconds; notification survives',async()=>{
  const h=await setup();h.request('start');h.request('complete');h.request('end');h.advance(3000,0);h.finish();assert.equal(h.kind(),'end');h.finish();assert.equal(h.kind(),null);
 });
 await test('completion starts at 2999ms and can finish after deadline',async()=>{
  const h=await setup();h.m.buffers.set('game1',{duration:2.999});h.request('start');h.request('complete','piano3');h.finish();assert.equal(h.kind(),'complete');h.finish();assert.equal(h.kind(),null);
 });
 await test('notification expiry at 60s, fresh same-type request accepted after pruning',async()=>{
  const h=await setup();h.m.playPreview('piano3');h.request('start');h.request('end');h.advance(60000,0);assert(h.request('start'));assert.deepEqual(h.queued(),['start']);h.finish();assert.equal(h.kind(),'start');h.finish();assert.equal(h.kind(),null);
 });
 await test('notification 59999ms still valid, boundary excluded',async()=>{
  const h=await setup();h.m.playPreview('game1');h.request('start');h.advance(59999,400);h.a.sources.at(-1).finish();assert.equal(h.kind(),'start');h.finish();
  const h2=await setup();h2.m.playPreview('game1');h2.request('end');h2.advance(60000,400);h2.a.sources.at(-1).finish();assert.equal(h2.kind(),null);
 });
 await test('preview interrupts active and preserves queue; stale onended cannot start another',async()=>{
  const h=await setup();h.request('start');h.request('end');const old=h.m.active.source,cb=old.onended;
  assert(h.m.playPreview('piano1',.7));assert(old.stopped&&old.disconnected&&old.gain.disconnected);assert.equal(h.kind(),'preview');assert.deepEqual(h.queued(),['end']);
  const preview=h.m.active.source;cb();assert.equal(h.m.active.source,preview);assert.equal(preview.gain.gain.value,.7);
  h.finish();assert.equal(h.kind(),'end');h.finish();assert.equal(h.kind(),null);
 });
 await test('rapid previews, invalid/none do not stop, pending completion expires',async()=>{
  const h=await setup();h.request('start');h.request('complete');const old=h.m.active.source;assert(!h.m.playPreview('none'));assert(!h.m.playPreview('bad'));assert(!old.stopped);
  h.m.playPreview('piano1');const prev=h.m.active.source,cb=prev.onended;h.m.playPreview('piano3');assert(prev.stopped);cb();assert.equal(h.m.active.item.key,'piano3');
  h.request('end');assert(!h.request('fullComplete'));h.finish();assert.equal(h.kind(),'end');h.finish();assert.equal(h.kind(),null);
 });
 await test('volume 0, current saved setting for queued normal, preview override',async()=>{
  const h=await setup();h.m.playPreview('game1',0);assert.equal(h.m.active.gain.gain.value,0);h.request('start');vm.runInContext('TodoStore.notifyConfig.volume=.8',h.vmctx);h.finish();assert.equal(h.m.active.gain.gain.value,.8);h.finish();
 });
 await test('start failure skips broken entry, cleanup and continue; preview failure resumes queue',async()=>{
  const h=await setup();h.request('start');h.request('end');h.request('complete');h.a.failStart=true;h.finish();assert.equal(h.kind(),'complete');assert(h.a.sources.at(-2).disconnected);h.request('start');h.a.failStart=true;assert(!h.m.playPreview('game1'));assert.equal(h.kind(),'start');h.finish();assert.equal(h.kind(),null);
 });
 await test('locked notification discarded; first gesture completion and preview play',async()=>{
  let h=await setup(true);assert(!h.request('start'));assert(!h.request('complete'));h.a.deferResume=true;h.listeners.click();assert(h.request('complete'));assert(!h.request('complete'));assert(!h.request('end'));h.a.release();await flush();assert.equal(h.kind(),'complete');h.finish();assert.equal(h.kind(),null);
  h=await setup(true);h.a.deferResume=true;h.listeners.click();assert(h.m.playPreview('game1'));assert(h.m.playPreview('game2'));h.a.release();await flush();assert.equal(h.kind(),'preview');assert.equal(h.m.active.item.key,'game2');h.finish();
 });
 await test('unlock failure clears pending interactive requests; retry works; expired pending preview skipped',async()=>{
  let h=await setup(true);h.a.failResume=true;h.listeners.click();assert(h.request('complete'));assert(h.m.playPreview('game1'));await flush();assert.deepEqual(h.queued(),[]);assert.equal(h.m.pendingPreview,null);
  h.a.failResume=false;h.listeners.click();await flush();assert.equal(h.kind(),null);assert(h.request('complete'));h.finish();
  h=await setup(true);h.a.deferResume=true;h.listeners.click();h.m.playPreview('game1');h.advance(3000,0);h.a.release();await flush();assert.equal(h.kind(),null);
 });
 await test('state suspension does not enqueue auto notification; pending items retained then pruned; closed cleanup',async()=>{
  const h=await setup();h.request('start');h.request('complete');h.a.setState('suspended');assert(!h.request('end'));h.advance(4000,0);h.a.setState('running');assert.deepEqual(h.queued(),[]);assert.equal(h.kind(),'start');const s=h.m.active.source;h.a.setState('closed');assert(s.stopped);assert.equal(h.kind(),null);
 });
 await test('real notifier and queue: all end/start toasts, one sound of each kind',async()=>{
  const h=await setup();
  const now=new Date('2026-12-05T12:01:00+09:00');
  vm.runInContext(`
    var document={title:'TodoScheduler'};
    var setInterval=()=>1, clearInterval=()=>{};
    var TaskDate={toKey:()=>'2026-12-05',toTimeKey:()=>'12:01'};
    var TaskSchedule={isSkipSuppressed:()=>false};
    var shown=[];
    var ToastManager={show(o){shown.push(o.id)},countFor(){return shown.length},has(id){return shown.includes(id)},remove(){}};
    TodoStore.notifyConfig={...SoundSettings.defaults};
    TodoStore.currentData={todos:[
      {id:'s1',start:'12:01',end:'13:00',hasTime:true,scheduledDate:'2026-12-05'},
      {id:'e1',start:'11:00',end:'12:01',hasTime:true,scheduledDate:'2026-12-05'},
      {id:'s2',start:'12:01',end:'13:00',hasTime:true,scheduledDate:'2026-12-05'},
      {id:'e2',start:'11:00',end:'12:01',hasTime:true,scheduledDate:'2026-12-05'}
    ]};
    TodoStore.saveCurrent=()=>{};
  `,h.vmctx);
  vm.runInContext(fs.readFileSync(require('node:path').resolve(__dirname,'../docs/script/notifier.js'),'utf8'),h.vmctx);
  h.vmctx.fakeNow=now;
  vm.runInContext('TodoNotifier.check(TodoStore.currentData.todos,fakeNow);TodoNotifier.check(TodoStore.currentData.todos,fakeNow)',h.vmctx);
  assert.equal(vm.runInContext('JSON.stringify(shown)',h.vmctx),JSON.stringify(['end-e1','end-e2','s1','s2']));
  assert.equal(h.kind(),'end');assert.deepEqual(h.queued(),['start']);h.finish();assert.equal(h.kind(),'start');h.finish();assert.equal(h.kind(),null);assert.equal(h.a.sources.length,2);
 });
 await test('unlock states: initial, pending, ready, interrupted, closed and unsubscribe',async()=>{
  const h=await setup(true),states=[];const unsub=h.m.subscribeAudioState(s=>states.push(s));assert.deepEqual(states,['locked']);
  h.a.deferResume=true;const pending=h.m.unlock();assert.equal(h.m.audioState,'unlocking');assert.equal(h.m.isAudioUnlocked,false);
  h.a.setState('running');assert.equal(await pending,true);assert.equal(h.m.audioState,'ready');h.a.release();await flush();
  h.a.setState('interrupted');h.a.setState('interrupted');h.a.setState('suspended');h.a.setState('closed');
  assert.deepEqual(states,['locked','unlocking','ready','interrupted','locked','unavailable']);unsub();assert.equal(h.m.audioStateListeners.size,0);assert.equal(await h.m.unlock(),false);
 });
 await test('mouse pointerdown, touch pointerup, trusted click and keydown; no synthetic or repeated calls',async()=>{
  const h=await setup(true);h.a.deferResume=true;
  h.listeners.pointerdown({type:'pointerdown',pointerType:'touch',isTrusted:true});
  h.listeners.click({type:'click',isTrusted:false});h.listeners.keydown({type:'keydown',key:'Escape',isTrusted:true});h.listeners.keydown({type:'keydown',repeat:true,isTrusted:true});assert.equal(h.a.resumeCalls,0);
  h.listeners.pointerdown({type:'pointerdown',pointerType:'mouse',isTrusted:true});const p=h.m.unlockPromise;assert(p);
  h.listeners.pointerup({type:'pointerup',pointerType:'mouse',isTrusted:true});h.listeners.click({type:'click',isTrusted:true});assert.equal(h.m.unlock(),p);assert.equal(h.a.resumeCalls,1);
  h.a.release();await p;assert.equal(h.timers.size,0);
  h.a.setState('suspended');h.listeners.pointerup({type:'pointerup',pointerType:'touch',isTrusted:true});assert.equal(h.a.resumeCalls,2);h.a.release();await flush();
  h.a.setState('suspended');h.listeners.keydown({type:'keydown',key:'Enter',isTrusted:true});assert.equal(h.a.resumeCalls,3);h.a.release();await flush();
 });
 await test('pending resume times out, drops operation sounds, allows retry; stale promise cannot overwrite retry',async()=>{
  const h=await setup(true),states=[];h.m.subscribeAudioState(s=>states.push(s));h.a.deferResume=true;
  const first=h.m.unlock();assert(h.request('complete'));assert(h.m.playPreview('game1'));assert(!h.request('start'));h.advance(2999,0);assert.equal(h.m.unlockPromise,first);h.advance(1,0);
  assert.equal(await first,false);assert.equal(h.m.audioState,'locked');assert.deepEqual(h.queued(),[]);assert.equal(h.m.pendingPreview,null);
  const second=h.m.unlock();assert.notEqual(first,second);assert(h.request('complete','game2'));h.a.resumeRequests[0].reject(Error('stale'));await flush();assert.equal(h.m.unlockPromise,second);assert.deepEqual(h.queued(),['complete']);h.a.release();assert.equal(await second,true);assert.equal(h.m.active.item.key,'game2');h.finish();assert.deepEqual(states,['locked','unlocking','locked','unlocking','ready']);assert.equal(h.timers.size,0);
 });
 await test('synchronous resume error and state staying suspended both remain retryable',async()=>{
  const h=await setup(true);h.a.throwResume=true;assert.equal(await h.m.unlock(),false);assert.equal(h.m.audioState,'locked');assert.equal(h.timers.size,0);h.a.throwResume=false;
  const realResume=h.a.resume;h.a.resume=()=>Promise.resolve();assert.equal(await h.m.unlock(),false);assert.equal(h.m.audioState,'locked');h.a.resume=realResume;assert.equal(await h.m.unlock(),true);
 });
 await test('closed context settles pending unlock and clears queued operation sounds',async()=>{
  const h=await setup(true);h.a.deferResume=true;const p=h.m.unlock();assert(h.request('complete'));h.a.setState('closed');assert.equal(await p,false);assert.equal(h.m.unlockPromise,null);assert.equal(h.m.audioState,'unavailable');assert.equal(h.timers.size,0);assert.deepEqual(h.queued(),[]);h.a.resumeRequests[0].reject(Error('closed'));await flush();assert.equal(h.m.audioState,'unavailable');
 });
 await test('already ready makes no resume requests; unrelated UI listener exceptions do not break audio',async()=>{
  const h=await setup();let states=[];h.m.subscribeAudioState(()=>{throw Error('UI error')});h.m.subscribeAudioState(s=>states.push(s));assert.equal(await h.m.unlock(),true);assert.equal(h.a.resumeCalls,0);h.a.setState('suspended');assert.equal(await h.m.unlock(),true);assert.deepEqual(states,['ready','locked','unlocking','ready']);assert(h.request('start'));h.finish();
 });
 await test('unavailable audio reports state and cannot unlock',async()=>{
  const ctx=vm.createContext({window:{},console:{warn(){}},TodoStore:{notifyConfig:{}}});vm.runInContext(defs+'\n'+script,ctx);const m=vm.runInContext('SoundManager',ctx),states=[];m.subscribeAudioState(s=>states.push(s));await m.init();assert.deepEqual(states,['uninitialized','unavailable']);assert.equal(await m.unlock(),false);
 });
 await test('configured four load first, four logical slots, same preload promise, all assets loaded once',async()=>{
  const h=await setup(false,{deferLoads:true,notifyConfig:{startSound:'game1',endSound:'game2',completeSoundType:'game3',fullCompleteSoundType:'game4'}});assert.deepEqual(h.loads,['game1','game2','game3','game4']);assert.equal(h.m.loadJobs.size,4);assert.equal(h.m.preload(),h.initPromise);assert.equal(h.m.getLoadState('piano1'),'unloaded');assert.equal(h.m.getLoadState('game1'),'loading');assert.equal(h.m.getLoadState('missing'),null);
  await h.release('game1');assert.equal(h.m.getLoadState('game1'),'ready');assert.equal(h.m.loadJobs.size,4);assert.equal(h.loads[4],'piano1');
  for(let i=1;i<20;i++)await h.release(h.loads[i]);
  await h.initPromise;assert.equal(h.m.buffers.size,20);assert.equal(h.m.loading,null);assert.equal(new Set(h.loads).size,20);assert.equal(h.timers.size,0);await h.m.preload();assert.equal(h.loads.length,20);
 });
 await test('new sets are prioritized, loaded and playable with the same stable IDs',async()=>{
  const h=await setup(false,{deferLoads:true,notifyConfig:{startSound:'everyday1',endSound:'classic2',completeSoundType:'japan3',fullCompleteSoundType:'everyday4'}});
  assert.deepEqual(h.loads,['everyday1','classic2','japan3','everyday4']);
  await h.release('everyday1');assert(h.request('start','everyday1'));assert.equal(h.m.active.item.key,'everyday1');
  assert(h.m.playPreview('japan4',.4));await h.release('classic2');assert.equal(h.loads.at(-1),'japan4');
  await h.release('japan4');assert.equal(h.m.active.item.key,'japan4');assert.equal(h.m.active.gain.gain.value,.4);h.finish();
 });
 await test('duplicate and none setting skipped; queued requests outrank settings and background',async()=>{
  const h=await setup(false,{deferLoads:true,notifyConfig:{startSound:'game1',endSound:'game1',completeSoundType:'none',fullCompleteSoundType:'game1'}});assert.deepEqual(h.loads,['game1','piano1','piano2','piano3']);assert(h.request('end','game3'));assert(h.m.playPreview('game4'));
  h.vmctx.TodoStore.notifyConfig.fullCompleteSoundType='game2';await h.release('game1');assert.equal(h.loads[4],'game4');await h.release('piano1');assert.equal(h.loads[5],'game3');await h.release('piano2');assert.equal(h.loads[6],'game2');assert.equal(h.m.loadJobs.size,4);
 });
 await test('ready sound can play immediately while others loading; locked notifications still discarded',async()=>{
  const h=await setup(false,{deferLoads:true});await h.release('piano1');assert(h.request('start','piano1'));assert.equal(h.kind(),'start');assert(h.m.loading);assert.equal(h.m.loadJobs.size,4);h.finish();
  const l=await setup(true,{deferLoads:true});assert(!l.request('start','game1'));assert(!l.request('end','piano1'));assert(!l.m.playPreview('piano1'));assert.deepEqual(l.queued(),[]);assert.equal(l.m.pendingPreview,null);
 });
 await test('loading queue maintains end priority, deduplicates and starts as soon as head ready',async()=>{
  const h=await setup(false,{deferLoads:true});assert(h.request('start','piano1'));assert(!h.request('start','piano3'));assert(h.request('end','piano2'));assert.deepEqual(h.queued(),['end','start']);
  await h.release('piano1');assert.equal(h.kind(),null);await h.release('piano2');assert.equal(h.kind(),'end');h.finish();assert.equal(h.kind(),'start');h.finish();assert.equal(h.kind(),null);assert(h.m.loading);
 });
 await test('load failure skips head and plays ready follower; no retry failed sound',async()=>{
  const h=await setup(false,{deferLoads:true});assert(h.request('end','piano1'));assert(h.request('start','piano2'));await h.release('piano2');assert.equal(h.kind(),null);await h.fail('piano1');assert.equal(h.m.getLoadState('piano1'),'failed');assert.equal(h.kind(),'start');assert(!h.request('end','piano1'));assert(!h.m.playPreview('piano1'));h.finish();assert.equal(h.loads.filter(id=>id==='piano1').length,1);
 });
 await test('load timeout aborts fetch, frees slot, ignores late fetch response',async()=>{
  const h=await setup(false,{deferLoads:true});assert(h.request('end','piano1'));await h.release('piano2');assert(h.request('start','piano2'));h.advance(9999,0);assert.equal(h.kind(),null);h.advance(1,0);await flush();assert.equal(h.m.getLoadState('piano1'),'failed');assert(h.held.get('piano1').signal.aborted);assert.equal(h.kind(),'start');assert.equal(h.loads.length,9);assert(h.m.loadJobs.size<=4);
  await h.release('piano1');assert.equal(h.m.getLoadState('piano1'),'failed');assert.equal(h.m.buffers.has('piano1'),false);h.finish();
 });
 await test('decode timeout ignores late valid buffer; starts next load and clears slot',async()=>{
  const h=await setup(false,{deferLoads:true,deferDecode:['piano1']});await h.release('piano1');assert(h.decodes.has('piano1'));h.advance(10000,0);await flush();assert.equal(h.m.getLoadState('piano1'),'failed');h.decodes.get('piano1').resolve({duration:1});await flush();assert.equal(h.m.buffers.has('piano1'),false);assert.equal(h.loads.length,8);
 });
 await test('completion and preview expire at 3s including loading, never play late',async()=>{
  const h=await setup(false,{deferLoads:true});assert(h.request('complete','piano1'));assert(h.m.playPreview('piano2'));h.advance(2999,0);assert.equal(h.m.pendingPreview.key,'piano2');assert.deepEqual(h.queued(),['complete']);h.advance(1,0);assert.equal(h.m.pendingPreview,null);assert.deepEqual(h.queued(),[]);await h.release('piano1');await h.release('piano2');assert.equal(h.kind(),null);
 });
 await test('completion starts at 2999ms if loaded and idle; wait includes unlock and loading',async()=>{
  const h=await setup(true,{deferLoads:true});h.a.deferResume=true;h.listeners.click();assert(h.request('complete','piano1'));h.advance(1000,0);h.a.release();await flush();assert.equal(h.kind(),null);h.advance(1999,0);await h.release('piano1');assert.equal(h.kind(),'complete');h.finish();
  const l=await setup(true,{deferLoads:true});l.a.deferResume=true;l.listeners.click();assert(l.m.playPreview('piano1'));await l.release('piano1');assert.equal(l.kind(),null);l.advance(3000,0);l.a.release();await flush();assert.equal(l.kind(),null);
 });
 await test('preview waits without stopping active; newer preview overrides pending; interrupt only after ready',async()=>{
  const h=await setup(false,{deferLoads:true});await h.release('piano1');h.request('start','piano1');const old=h.m.active.source;assert(h.m.playPreview('piano2',.17));assert(h.m.playPreview('piano3',.23));assert(!h.m.playPreview('none'));await h.release('piano2');assert.equal(h.m.active.source,old);assert(!old.stopped);await h.release('piano3');assert(old.stopped);assert.equal(h.kind(),'preview');assert.equal(h.m.active.item.key,'piano3');assert.equal(h.m.active.gain.gain.value,.23);h.finish();
 });
 await test('waiting preview does not block ordinary playback and failed/expired preview does not stop active',async()=>{
  let h=await setup(false,{deferLoads:true});h.m.playPreview('piano2');await h.release('piano1');h.request('start','piano1');let old=h.m.active.source;await h.fail('piano2');assert.equal(h.m.active.source,old);assert(!old.stopped);
  h=await setup(false,{deferLoads:true});await h.release('piano1');h.request('start','piano1');old=h.m.active.source;h.m.playPreview('piano2');h.advance(3000,0);await h.release('piano2');assert.equal(h.m.active.source,old);assert(!old.stopped);
 });
 await test('context close cancels all loading and playback waits, no late result or new fetch',async()=>{
  const h=await setup(false,{deferLoads:true});h.request('end','piano1');h.m.playPreview('piano2');const jobs=[...h.held.values()];h.a.setState('closed');await h.initPromise;assert.equal(h.m.loading,null);assert.equal(h.m.loadJobs.size,0);assert.equal(h.m.loadQueue.length,0);assert.equal(h.m.pendingPreview,null);assert.deepEqual(h.queued(),[]);assert.equal(h.timers.size,0);assert(jobs.every(j=>j.signal.aborted));await h.release('piano1');assert.equal(h.m.buffers.size,0);assert.equal(h.loads.length,4);assert(!h.request('start','piano3'));
 });
 console.log(count+' queue test groups passed');
})().catch(e=>{console.error(e);process.exitCode=1});
