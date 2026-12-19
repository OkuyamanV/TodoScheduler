const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const test=(name,fn)=>{fn();console.log('PASS',name)};
function setup(width=390,height=760){
    const body={children:[],appendChild(node){this.children.push(node);node.parent=this}};
    const frames=[];
    const makeNode=()=>({children:[],style:{},attrs:{},setAttribute(k,v){this.attrs[k]=v},
        appendChild(node){this.children.push(node);node.parent=this},
        remove(){this.parent.children.splice(this.parent.children.indexOf(this),1)}});
    const ctx=vm.createContext({document:{body,createElement:makeNode},window:{innerWidth:width,innerHeight:height},
        requestAnimationFrame:fn=>frames.push(fn)});
    const run=s=>vm.runInContext(s,ctx);
    for(const name of ['effectDefinitions.js','effectManager.js'])run(fs.readFileSync(path.join(__dirname,'../docs/script',name),'utf8'));
    run('EffectManager.init()');
    return {run,manager:run('EffectManager'),frames,body};
}
test('effect engine: known IDs dispatch common particle generator, none and invalid IDs are no-ops',()=>{
    const {manager:m,frames}=setup();
    assert.equal(m.container.attrs['aria-hidden'],'true');assert.equal(m.container.style.pointerEvents,'none');
    for(const id of ['none','unknown','__proto__','constructor',null])m.play(id);
    assert.equal(m.particles.length,0);assert.equal(frames.length,0);
    m.play('powa');assert.equal(m.particles.length,13);assert.ok(m.particles.every(p=>p.type==='powa'&&!p.preview));
    m.play('confetti');assert.equal(m.particles.length,53);assert.equal(m.particles.filter(p=>p.type==='confetti').length,40);
    assert.equal(frames.length,1);assert.equal(m.container.children.length,m.particles.length);
});
test('effect engine: responsive particle amounts preserve existing 500/2000px scaling',()=>{
    for(const [width,fuwa,confetti] of [[320,13,40],[500,13,40],[1250,19,60],[2000,25,80]]){
        const {manager:m}=setup(width);m.play('powa');m.play('confetti');
        assert.equal(m.particles.filter(p=>p.type==='powa').length,fuwa);
        assert.equal(m.particles.filter(p=>p.type==='confetti').length,confetti);
    }
});
test('effect engine: repeated preview replaces only preview particles; none clears only preview',()=>{
    const {manager:m,frames}=setup();
    m.play('confetti');const regular=[...m.particles];
    m.playPreview('powa');assert.equal(m.particles.filter(p=>p.preview).length,13);
    const old=m.particles.filter(p=>p.preview);
    m.playPreview('confetti');assert.equal(m.particles.filter(p=>p.preview).length,40);
    assert.ok(m.particles.filter(p=>p.preview).every(p=>p.type==='confetti'));
    assert.ok(old.every(p=>!m.container.children.includes(p.el)));
    assert.ok(regular.every(p=>m.particles.includes(p)));
    m.playPreview('none');assert.equal(m.particles.length,40);
    assert.ok(regular.every(p=>m.container.children.includes(p.el)));assert.equal(frames.length,1);
    m.stopPreview();assert.equal(m.particles.length,40);
});
test('effect engine: normal playback can coexist with preview and stopping preview preserves normal playback',()=>{
    const {manager:m,frames}=setup();
    m.playPreview('confetti');m.play('powa');m.stopPreview();
    assert.equal(m.particles.length,13);assert.ok(m.particles.every(p=>!p.preview&&p.type==='powa'));
    assert.equal(m.container.children.length,13);assert.equal(frames.length,1);
});
test('effect engine: frame loop stops with zero particles and restarts without duplicate callbacks',()=>{
    const {manager:m,frames}=setup();
    m.playPreview('powa');assert.equal(m.animating,true);m.stopPreview();
    frames.shift()(16);assert.equal(m.animating,false);assert.equal(m.lastTimestamp,null);assert.equal(frames.length,0);
    m.play('confetti');m.playPreview('powa');
    assert.equal(frames.length,1);
    for(const p of m.particles)p.age=p.lifespan+31;
    frames.shift()(32);
    assert.equal(m.particles.length,0);assert.equal(m.container.children.length,0);
    assert.equal(m.animating,false);assert.equal(frames.length,0);
});
