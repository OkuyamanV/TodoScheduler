const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const test=(name,fn)=>{fn();console.log('PASS',name)};
function setup(width=390,height=760){
    const body={children:[],appendChild(node){this.children.push(node);node.parent=this}};
    const frames=[];
    const makeNode=()=>({children:[],style:{},attrs:{},setAttribute(k,v){this.attrs[k]=v},
        appendChild(node){this.children.push(node);node.parent=this},
        remove(){this.parent.children.splice(this.parent.children.indexOf(this),1)}});
    const ctx=vm.createContext({document:{body,createElement:makeNode,createElementNS:(namespaceURI,tagName)=>({...makeNode(),namespaceURI,tagName})},window:{innerWidth:width,innerHeight:height},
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
test('petal: responsive counts, SVG shape, colors, size, delay and full-edge distribution',()=>{
    const ns='http://www.w3.org/2000/svg';
    for(const [width,height,count,wind] of [[320,760,30,2],[390,760,30,2],[500,760,30,2],[650,760,33,1.5],[800,760,36,1],[1024,760,40,1],[1440,760,49,1],[2000,760,60,1],[1024,300,40,1]]){
        const {manager:m,frames}=setup(width,height);m.play('petal');
        assert.equal(m.particles.length,count);assert.equal(frames.length,1);
        const top=[],right=[];
        const inRange=(value,min,max)=>assert.ok(value>=min-1e-8&&value<=max+1e-8,`${value} outside [${min}, ${max}]`);
        for(const [i,p] of m.particles.entries()){
            assert.equal(p.type,'petal');assert.equal(p.preview,false);
            assert.equal(p.el.namespaceURI,ns);assert.equal(p.el.tagName,'svg');assert.equal(p.el.children.length,1);
            assert.equal(p.el.children[0].namespaceURI,ns);assert.equal(p.el.children[0].tagName,'path');
            assert.match(p.el.children[0].attrs.d,/^M0 45 C.*0 -25 C.*Z$/);
            assert.equal(p.el.children[0].attrs.fill,`rgb(${m.themeColorRGB})`);
            const size=parseFloat(p.el.style.width);
            inRange(size,16,32);assert.equal(p.el.style.height,p.el.style.width);
            if(p.startY===-size*.5){
                top.push((p.startX+size/2)/width);
            }else{
                assert.equal(p.startX,width-size*.45);
                right.push((p.startY+size/2)/height);
            }
            assert.equal(p.x,p.startX);assert.equal(p.y,p.startY);assert.equal(p.el.style.opacity,0);
            assert.ok(i<Math.ceil(count/5)?p.age>=-6&&p.age<=0:p.age>=-69&&p.age<=-6);
            inRange(p.lifespan+p.fadeFrames,180,252);
            assert.equal(p.fadeFrames,30);
            inRange(p.baseOpacity,.75,1);inRange(p.startRotation,-180,180);
            inRange(Math.abs(p.rotationSpeed),20/60,65/60);
            inRange(p.driftX,-width*.30*wind/60,-width*.08*wind/60);
            inRange(p.driftY,height*.12/60,height*.31/60);
            inRange(p.waveX,Math.min(width*.055,32)*.45,Math.min(width*.055,32));
            inRange(p.waveY,Math.min(height*.035,18)*.45,Math.min(height*.035,18));
            inRange(p.waveSpeedX,.35*2*Math.PI/60,.9*2*Math.PI/60);
            inRange(p.waveSpeedY,.25*2*Math.PI/60,.65*2*Math.PI/60);
            inRange(p.flutterSpeed,.45*2*Math.PI/60,.85*2*Math.PI/60);
            for(const phase of [p.phase,p.phaseX,p.phaseY])inRange(phase,0,2*Math.PI);
        }
        const topCount=Math.round(count*Math.min(.65,Math.max(.4,width/(width+height))));
        assert.equal(top.length,topCount);assert.equal(right.length,count-topCount);
        // 各辺の全区画から1粒ずつ生成し、特定の範囲に偏らない。
        for(const positions of [top,right]){
            positions.sort((a,b)=>a-b);
            for(const [i,position] of positions.entries())inRange(position,i/positions.length,(i+1)/positions.length);
        }
    }
});
test('petal: narrow-screen wind speed doubles and interpolates only horizontal drift between 500px and 800px',()=>{
    const cases=[[320,2],[390,2],[499,2],[500,2],[501,599/300],[600,5/3],[650,1.5],[700,4/3],[799,301/300],[800,1],[801,1],[1024,1],[2000,1]];
    const height=760;
    const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,`${actual} != ${expected}`);
    for(const [width,multiplier] of cases){
        const {manager:m,run}=setup(width,height);
        // ランダム値を固定し、幅補正そのものの影響だけを検証。
        run('Math.random=()=>0.5');
        m.play('petal');
        m.playPreview('petal');
        assert.equal(m.particles.filter(p=>p.preview).length,m.getResponsiveEffectCount(60));
        for(const p of m.particles){
            close(p.driftX,-width*.19*multiplier/60);
            close(p.driftY,height*.215/60);
            close(p.waveX,Math.min(width*.055,32)*.725);
            close(p.waveY,Math.min(height*.035,18)*.725);
            close(p.waveSpeedX,.625*2*Math.PI/60);
            close(p.waveSpeedY,.45*2*Math.PI/60);
            close(p.flutterSpeed,.65*2*Math.PI/60);
            close(p.lifespan+p.fadeFrames,216);
            close(parseFloat(p.el.style.width),24);
        }
    }
});
test('petal: seeded random distribution mixes both edges in the appearance order and varies drift and flutter',()=>{
    const {manager:m,run}=setup(1024);
    run('let seed=718123; Math.random=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;}');
    m.play('petal');
    const isTop=p=>p.startY===-parseFloat(p.el.style.height)*.5;
    const early=m.particles.slice(0,Math.ceil(m.particles.length/5));
    assert.ok(early.some(isTop)&&early.some(p=>!isTop(p)));
    for(const field of ['driftX','driftY','waveX','waveY','waveSpeedX','waveSpeedY','phaseX','phaseY','rotationSpeed','flutterSpeed','age']){
        assert.ok(new Set(m.particles.map(p=>p[field])).size>1,field);
    }
    assert.ok(m.particles.some(p=>p.rotationSpeed<0)&&m.particles.some(p=>p.rotationSpeed>0));
});
test('petal: delayed particles stay at their origin, drift with independent waves, rotate/flip and fade',()=>{
    const {manager:m}=setup();m.play('petal');const p=m.particles[0];
    const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,`${actual} != ${expected}`);
    // 画面外への早期除去とは独立して経路とフェードを検証する。
    Object.assign(p,{startX:250,startY:120,x:250,y:120,driftX:-1,driftY:1,waveX:18,waveY:12,
        waveSpeedX:Math.PI/30,waveSpeedY:Math.PI/60,phaseX:0,phaseY:Math.PI/2});
    p.age=-10;m.update(4);assert.equal(p.age,-6);assert.equal(p.x,p.startX);assert.equal(p.y,p.startY);assert.equal(p.el.style.opacity,0);
    p.age=0;m.update(0);close(p.x,p.startX);close(p.y,p.startY);close(p.el.style.opacity,0);
    p.age=4;m.update(0);close(p.el.style.opacity,p.baseOpacity/2);
    p.age=15;m.update(0);
    close(p.x,p.startX+p.driftX*15+p.waveX);
    close(p.y,p.startY+p.driftY*15+p.waveY*(Math.cos(Math.PI/4)-1));
    p.age=45;m.update(0);
    close(p.x,p.startX+p.driftX*45-p.waveX);
    close(p.y,p.startY+p.driftY*45+p.waveY*(Math.cos(3*Math.PI/4)-1));
    p.phase=Math.PI/2-p.age*p.flutterSpeed;m.update(0);assert.match(p.el.style.transform,/ rotate\([^)]*\) scaleX\(1\)$/);
    close(p.rotation,p.startRotation+p.age*p.rotationSpeed+15);
    p.phase=-Math.PI/2-p.age*p.flutterSpeed;m.update(0);assert.match(p.el.style.transform,/ scaleX\(0\.25\)$/);
    close(p.rotation,p.startRotation+p.age*p.rotationSpeed-15);
    p.age=p.lifespan+p.fadeFrames/2;m.update(0);close(p.el.style.opacity,p.baseOpacity/2);
    const duration=p.lifespan+p.fadeFrames;
    p.age=duration;m.update(0);close(p.el.style.opacity,0);
    m.update(1);assert.ok(!m.particles.includes(p));assert.ok(!m.container.children.includes(p.el));
});
test('petal: analytical path is frame-rate independent and all particles are cleared within their lifetime',()=>{
    let expected;
    for(const fps of [30,60,120]){
        const {manager:m,frames}=setup(2000);m.play('petal');
        const p=m.particles[0];
        Object.assign(p,{age:0,lifespan:222,startX:1500,startY:30,driftX:-5,driftY:2,
          phase:0.5,waveX:18,waveY:12,waveSpeedX:.07,waveSpeedY:.04,phaseX:1,phaseY:2,
          flutterSpeed:.06,startRotation:10,rotationSpeed:.5,baseOpacity:.9});
        for(let i=0;i<fps;i++)m.update(60/fps);
        const actual=[p.x,p.y,p.rotation,Number(p.el.style.opacity)];
        if(expected)for(const [i,value] of actual.entries())assert.ok(Math.abs(value-expected[i])<1e-8);
        else expected=actual;
        // 最大の出現待ちと寿命を持ち、下端除去されない粒で上限を確認する。
        p.age=-69;p.driftY=0;
        const delta=1000/fps;
        for(let t=0;t<=5450&&frames.length;t+=delta){assert.equal(frames.length,1);frames.shift()(t)}
        assert.equal(m.particles.length,0);assert.equal(m.container.children.length,0);assert.equal(m.animating,false);assert.equal(frames.length,0);
    }
});
test('petal: repeat preview and cancellation remove only preview particles including those waiting to appear',()=>{
    const {manager:m}=setup();m.play('sparkle');m.play('petal');const regular=[...m.particles];
    m.playPreview('petal');const first=m.particles.filter(p=>p.preview);
    assert.equal(first.length,30);assert.ok(first.every(p=>p.type==='petal'));
    for(const p of first)p.age=-24;
    m.playPreview('petal');assert.ok(first.every(p=>!m.container.children.includes(p.el)));
    assert.equal(m.particles.filter(p=>p.preview).length,30);
    m.playPreview('sparkle');assert.equal(m.particles.filter(p=>p.preview).length,15);
    m.stopPreview();assert.equal(m.particles.length,regular.length);
    assert.ok(regular.every(p=>m.particles.includes(p)&&m.container.children.includes(p.el)));
});
