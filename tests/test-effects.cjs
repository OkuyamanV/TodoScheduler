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
test('sparkle: responsive counts, random positions, size, delay, lifetime and phase stay within bounds',()=>{
    for(const [width,count] of [[320,15],[390,15],[500,15],[1024,20],[1440,24],[2000,30]]){
        const {manager:m,frames}=setup(width);m.play('sparkle');
        assert.equal(m.particles.length,count);assert.equal(m.container.children.length,count);assert.equal(frames.length,1);
        for(const p of m.particles){
            const size=parseFloat(p.el.style.width);
            assert.ok(size>=16&&size<=48);assert.equal(p.el.style.height,p.el.style.width);
            assert.ok(p.x>=0&&p.x+size<=width&&p.y>=0&&p.y+size<=760);
            assert.ok(p.age>=-72&&p.age<=0);
            assert.ok(p.lifespan+p.fadeFrames>=72&&p.lifespan+p.fadeFrames<=144);
            assert.equal(p.fadeFrames,24);
            assert.ok(p.twinkleSpeed>=0.625*2*Math.PI/60&&p.twinkleSpeed<=2*Math.PI/60);
            assert.ok(p.phase>=0&&p.phase<2*Math.PI);
            assert.equal(p.el.style.opacity,0);assert.match(p.el.style.clipPath,/^polygon\(/);
            assert.equal(p.el.style.background,`rgba(${m.themeColorRGB}, 1)`);
            assert.equal(p.type,'sparkle');assert.equal(p.preview,false);
        }
    }
});
test('sparkle: delayed appearance, synchronized horizontal pulse and opacity, stable vertical size, fade',()=>{
    const {manager:m}=setup();m.play('sparkle');
    const p=m.particles[0],{x,y}=p;
    const scaleX=()=>Number(p.el.style.transform.match(/scaleX\(([^)]+)\)/)[1]);
    const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-9,`${actual} != ${expected}`);
    p.age=-6;m.update(2);assert.equal(p.age,-4);assert.equal(p.el.style.opacity,0);
    p.age=4;p.phase=Math.PI/2-p.age*p.twinkleSpeed;m.update(0);
    close(scaleX(),1);close(p.el.style.opacity,.5); // フェードイン途中
    p.age=10;p.phase=-Math.PI/2-p.age*p.twinkleSpeed;m.update(0);
    close(scaleX(),.15);close(p.el.style.opacity,.5);
    p.phase=-p.age*p.twinkleSpeed;m.update(0);
    close(scaleX(),.575);close(p.el.style.opacity,.75);
    p.phase=Math.PI/2-p.age*p.twinkleSpeed;m.update(0);
    close(scaleX(),1);close(p.el.style.opacity,1);
    assert.equal(p.x,x);assert.equal(p.y,y);
    assert.equal(p.el.style.transform,`translate(${x}px, ${y}px) scaleX(1)`);
    p.age=p.lifespan+p.fadeFrames/2;p.phase=Math.PI/2-p.age*p.twinkleSpeed;m.update(0);
    close(p.el.style.opacity,.5);
    m.update(p.fadeFrames);assert.ok(!m.particles.includes(p));assert.ok(!m.container.children.includes(p.el));
});
test('sparkle: frame loop removes every delayed particle and stops within lifetime plus delay',()=>{
    for(const fps of [30,60,120]){
        const {manager:m,frames}=setup(2000);m.play('sparkle');
        // 最大の出現待ち＋表示時間でも、3.6秒付近でループを停止する。
        const p=m.particles[0];p.age=-72;p.lifespan=120;
        const delta=1000/fps;
        for(let t=0;t<=3700&&frames.length;t+=delta){
            assert.equal(frames.length,1);frames.shift()(t);
        }
        assert.equal(m.particles.length,0);assert.equal(m.container.children.length,0);
        assert.equal(m.animating,false);assert.equal(m.lastTimestamp,null);assert.equal(frames.length,0);
    }
});
test('sparkle: preview replacement removes waiting particles without affecting normal effects',()=>{
    const {manager:m}=setup();m.play('sparkle');
    const regular=[...m.particles];
    m.playPreview('sparkle');const first=m.particles.filter(p=>p.preview);
    assert.equal(first.length,15);
    for(const p of first)p.age=-30;
    m.playPreview('sparkle');assert.ok(first.every(p=>!m.container.children.includes(p.el)));
    assert.equal(m.particles.filter(p=>p.preview).length,15);
    m.playPreview('confetti');assert.equal(m.particles.filter(p=>p.preview).length,40);
    m.stopPreview();assert.equal(m.particles.length,15);
    assert.ok(regular.every(p=>m.particles.includes(p)&&m.container.children.includes(p.el)));
});
