const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const test=(name,fn)=>{fn();console.log('PASS',name)};
const defaultEffectRGB=fs.readFileSync(path.join(__dirname,'../docs/css/base.css'),'utf8').match(/--complete-effect-rgb:\s*([^;]+);/)[1];
function setup(width=390,height=760,dpr=1,canvasAvailable=true){
    const body={children:[],appendChild(node){this.children.push(node);node.parent=this}};
    const frames=[];
    let effectRGB=defaultEffectRGB, colorReads=0;
    const makeNode=()=>({children:[],style:{},attrs:{},setAttribute(k,v){this.attrs[k]=v},
        appendChild(node){this.children.push(node);node.parent=this},
        remove(){this.parent.children.splice(this.parent.children.indexOf(this),1)}});
    const makeCanvas=()=>{
        const drawing={
            strokes:[],fills:[],transform:null,currentPath:[],
            setTransform(...args){this.transform=args},
            clearRect(){this.strokes=[];this.fills=[]},
            beginPath(){this.currentPath=[]},
            moveTo(...args){this.currentPath.push(['move',...args])},
            lineTo(...args){this.currentPath.push(['line',...args])},
            arc(...args){this.currentPath.push(['arc',...args])},
            createLinearGradient(...args){return {args,stops:[],addColorStop(...stop){this.stops.push(stop)}}},
            stroke(){this.strokes.push({path:this.currentPath,width:this.lineWidth,style:this.strokeStyle})},
            fill(){this.fills.push({path:this.currentPath,style:this.fillStyle})}
        };
        return {...makeNode(),tagName:'canvas',getContext:()=>canvasAvailable?drawing:null};
    };
    const ctx=vm.createContext({document:{body,documentElement:{},createElement:tag=>tag==='canvas'?makeCanvas():makeNode(),createElementNS:(namespaceURI,tagName)=>({...makeNode(),namespaceURI,tagName})},window:{innerWidth:width,innerHeight:height,devicePixelRatio:dpr,getComputedStyle:()=>({getPropertyValue:key=>{assert.equal(key,'--complete-effect-rgb');colorReads++;return effectRGB}})},
        requestAnimationFrame:fn=>frames.push(fn)});
    const run=s=>vm.runInContext(s,ctx);
    for(const name of ['effectDefinitions.js','effectManager.js'])run(fs.readFileSync(path.join(__dirname,'../docs/script',name),'utf8'));
    run('EffectManager.init()');
    return {run,manager:run('EffectManager'),frames,body,setEffectRGB:rgb=>effectRGB=rgb,colorReads:()=>colorReads};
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
test('effect color: complete palette is read once per play for all DOM, SVG and canvas effects',()=>{
    assert.equal(defaultEffectRGB,'190, 225, 255');
    const {manager:m,setEffectRGB,colorReads}=setup();
    m.play('none');assert.equal(colorReads(),0);
    m.play('powa');
    const old=m.particles[0];assert.equal(old.el.style.background,'rgba(190, 225, 255, 1)');
    setEffectRGB(' 231, 121, 211 ');
    for(const id of ['powa','confetti','sparkle','petal','firework']){
        const before=colorReads();
        m.playPreview(id);assert.equal(colorReads(),before+1);
        const particles=m.particles.filter(p=>p.preview);
        assert.ok(particles.length);
        for(const p of particles){
            if(p.type==='firework')assert.equal(p.color,'231, 121, 211');
            else if(p.type==='petal')assert.equal(p.el.children[0].attrs.fill,'rgb(231, 121, 211)');
            else assert.equal(p.el.style.background,'rgba(231, 121, 211, 1)');
        }
        assert.equal(old.el.style.background,'rgba(190, 225, 255, 1)');
    }
    m.stopPreview();assert.ok(m.particles.includes(old));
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
            for(const phase of [p.phase,p.phaseX,p.phaseY,p.scalePhase])inRange(phase,0,2*Math.PI);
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
test('petal: scale phases are stratified by appearance time with bounded jitter, independent of movement and rotation',()=>{
    const tau=2*Math.PI;
    const normalize=phase=>((phase%tau)+tau)%tau;
    const verify=particles=>{
        const ordered=[...particles].sort((a,b)=>b.age-a.age);
        const groups=Math.ceil(ordered.length/8);
        for(let g=0;g<groups;g++){
            const group=ordered.slice(Math.floor(g*ordered.length/groups),Math.floor((g+1)*ordered.length/groups));
            const spacing=tau/group.length;
            assert.ok(group.length>=6&&group.length<=8);
            // 再生開始0.6秒時点の位相を計算。出現待ちが異なっても均等区画に分散する。
            const phases=group.map(p=>normalize(p.scalePhase+(36+p.age)*p.flutterSpeed)).sort((a,b)=>a-b);
            for(const [i,phase] of phases.entries()){
                const gap=i+1<phases.length?phases[i+1]-phase:phases[0]+tau-phase;
                assert.ok(gap>=spacing*.6-1e-8&&gap<=spacing*1.4+1e-8,`gap ${gap} / spacing ${spacing}`);
            }
        }
    };
    for(const width of [320,390,650,1024,1280,2000])for(const seed of [718123,14837,962119]){
        const {manager:m,run}=setup(width);
        run(`let seed=${seed}; Math.random=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;}`);
        m.play('petal');
        const regular=[...m.particles];
        verify(regular);
        assert.ok(regular.some(p=>Math.abs(p.scalePhase-p.phase)>1e-6));
        const before=regular.map(p=>p.scalePhase);
        m.playPreview('petal');
        verify(m.particles.filter(p=>p.preview));
        assert.deepEqual(regular.map(p=>p.scalePhase),before);
        m.stopPreview();
        assert.ok(regular.every(p=>m.particles.includes(p)));
    }
});
test('petal: phase assignment changes only scalePhase and does not reorder particles',()=>{
    const {manager:m,run}=setup(390);
    run('let seed=718123; Math.random=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;}');
    m.play('petal');
    const particles=[...m.particles];
    const withoutScale=()=>particles.map(({scalePhase,...rest})=>rest);
    const before=withoutScale(),phases=particles.map(p=>p.scalePhase);
    m.distributePetalScalePhases(particles);
    assert.deepEqual(withoutScale(),before);
    assert.ok(particles.some((p,i)=>p.scalePhase!==phases[i]));
    assert.ok(particles.every((p,i)=>p===m.particles[i]));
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
    // 回転と伸縮が互いに反対の位相でも、それぞれ独立して動くことを確認。
    p.phase=-Math.PI/2-p.age*p.flutterSpeed;
    p.scalePhase=Math.PI/2-p.age*p.flutterSpeed;m.update(0);assert.match(p.el.style.transform,/ rotate\([^)]*\) scaleX\(1\)$/);
    close(p.rotation,p.startRotation+p.age*p.rotationSpeed-15);
    p.phase=Math.PI/2-p.age*p.flutterSpeed;
    p.scalePhase=-Math.PI/2-p.age*p.flutterSpeed;m.update(0);assert.match(p.el.style.transform,/ scaleX\(0\.5\)$/);
    close(p.rotation,p.startRotation+p.age*p.rotationSpeed+15);
    p.scalePhase=-p.age*p.flutterSpeed;m.update(0);assert.match(p.el.style.transform,/ scaleX\(0\.75\)$/);
    close(p.rotation,p.startRotation+p.age*p.rotationSpeed+15);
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
          phase:0.5,scalePhase:1.2,waveX:18,waveY:12,waveSpeedX:.07,waveSpeedY:.04,phaseX:1,phaseY:2,
          flutterSpeed:.06,startRotation:10,rotationSpeed:.5,baseOpacity:.9});
        for(let i=0;i<fps;i++)m.update(60/fps);
        const actual=[p.x,p.y,p.rotation,Number(p.el.style.opacity),Number(p.el.style.transform.match(/scaleX\(([^)]+)\)/)[1])];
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


test('firework: three bursts retain 72 outer and 48 inner particles, interpolated placement and short-side sizes',()=>{
    const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,`${actual} != ${expected}`);
    for(const [width,height] of [[320,760],[390,760],[500,760],[501,760],[650,760],[799,760],[800,760],[1024,760],[1280,720],[1024,300],[3840,2160]]){
        const {manager:m,run,frames}=setup(width,height,3);
        run('Math.random=()=>0.5');
        m.play('firework');
        assert.equal(m.particles.length,1);assert.equal(m.container.children.length,1);assert.equal(frames.length,1);
        const g=m.particles[0],short=Math.min(width,height);
        assert.equal(g.type,'firework');assert.equal(g.preview,false);assert.equal(g.color,m.themeColorRGB);
        assert.equal(g.el.tagName,'canvas');assert.equal(g.el.style.pointerEvents,'none');
        assert.equal(g.el.style.width,width+'px');assert.equal(g.el.style.height,height+'px');
        assert.ok(g.el.width*g.el.height<=4000000);assert.ok(g.el.width<=width*2);
        assert.deepEqual(g.ctx.transform,[g.el.width/width,0,0,g.el.height/height,0,0]);
        assert.equal(g.duration,84);assert.equal(g.lifespan,132);
        assert.equal(g.bursts.length,3);
        const mobile=[[.28,.25],[.8,.44],[.5,.72]],desktop=[[.28,.36],[.75,.29],[.55,.6]];
        const t=Math.max(0,Math.min(1,(width-500)/300));
        for(const [i,b] of g.bursts.entries()){
            assert.equal(b.outer.length,[24,16,32][i]);assert.equal(b.inner.length,[16,11,21][i]);
            close(b.radius,short*[.45,.30,.65][i]/2);
            assert.equal(b.startFrame,i*24);
            const margin=b.radius*1.045+short*.015+5;
            close(b.x,Math.min(width-margin,Math.max(margin,width*(mobile[i][0]+(desktop[i][0]-mobile[i][0])*t))));
            close(b.y,Math.min(height-margin-short*.045,Math.max(margin,height*(mobile[i][1]+(desktop[i][1]-mobile[i][1])*t))));
            for(const p of [...b.outer,...b.inner]){
                close(Math.hypot(p.dx,p.dy),1);close(p.reach,1);close(p.width,3.425);close(p.tail,.305);close(p.opacity,.92);
            }
        }
    }
});
test('firework: no pre-burst drawing and four synchronized layers draw the approved threefold ray sizes',()=>{
    const {manager:m,run}=setup(1280,720);
    run('Math.random=()=>0.5');m.play('firework');
    const g=m.particles[0],ctx=g.ctx;
    const lines=()=>ctx.strokes.filter(s=>s.path[0][0]==='move');
    const rings=()=>ctx.strokes.filter(s=>s.path[0][0]==='arc');
    const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,`${actual} != ${expected}`);
    assert.equal(lines().length,0);assert.equal(rings().length,0);
    assert.equal(ctx.fills.length,41); // 40 radial heads at the center plus flash
    m.update(12); // .2s: only the first firework
    assert.equal(lines().length,40);assert.equal(rings().length,1);assert.equal(ctx.fills.length,41);
    m.update(11); // just before .4s: no drawing of the second firework
    assert.equal(lines().length,40);assert.equal(rings().length,1);assert.equal(ctx.fills.length,41);
    m.update(1); // .4s: second opens directly at its center
    assert.equal(lines().length,40);assert.equal(rings().length,1);assert.equal(ctx.fills.length,69);
    assert.ok(ctx.fills.slice(41).every(f=>f.path[0][1]===g.bursts[1].x&&f.path[0][2]===g.bursts[1].y));
    m.update(12); // .6s: two open, no drawing of the third
    assert.equal(lines().length,67);assert.equal(rings().length,2);assert.equal(ctx.fills.length,69);
    m.update(11); // just before .8s
    assert.equal(lines().length,67);assert.equal(rings().length,2);assert.equal(ctx.fills.length,69);
    m.update(1); // .8s: third opens directly at its center
    assert.equal(lines().length,67);assert.equal(rings().length,2);assert.equal(ctx.fills.length,123);
    assert.ok(ctx.fills.slice(69).every(f=>f.path[0][1]===g.bursts[2].x&&f.path[0][2]===g.bursts[2].y));
    m.update(15); // 1.05s: all three open
    assert.equal(lines().length,120);assert.equal(rings().length,3);assert.equal(ctx.fills.length,123);
    let lineIndex=0,fillIndex=0;
    for(const [i,b] of g.bursts.entries()){
        const age=g.age-b.startFrame,u=age/g.duration,expansion=1-Math.pow(1-u,3.5),drop=g.short*.045*u*u;
        const r=b.radius*expansion;
        const expectedWidth=b.outer[0].width*3*(1-.32*u);
        close(lines()[lineIndex].width,expectedWidth);
        close(lines()[lineIndex+b.outer.length].width,expectedWidth*.46);
        close(rings()[i].path[0][3],r*.68);
        const core=ctx.fills[fillIndex+b.outer.length+b.inner.length].path[0];
        close(core[1],b.x);close(core[2],b.y+drop);close(core[3],r*.17);
        close(Math.hypot(lines()[lineIndex].path[1][1]-b.x,lines()[lineIndex].path[1][2]-b.y-drop),r);
        const alpha=Number(lines()[lineIndex].style.stops[2][1].match(/, ([\d.]+)\)$/)[1]);
        close(alpha,b.outer[0].opacity*Math.min(1,(g.duration-age)/(60*.62)));
        lineIndex+=b.outer.length+b.inner.length;fillIndex+=b.outer.length+b.inner.length+1;
    }
    m.update(69);assert.equal(m.particles.length,0);assert.equal(m.container.children.length,0);
});
test('firework: analytical drawing is consistent across frame rates and the shared loop stops after 2.2 seconds',()=>{
    let expected;
    for(const fps of [30,60,120]){
        const {manager:m,run,frames}=setup(390);
        run('Math.random=()=>0.5');m.play('firework');
        const g=m.particles[0];
        for(let i=0;i<fps;i++)m.update(60/fps);
        const actual=JSON.stringify([g.ctx.strokes,g.ctx.fills]);
        if(expected)assert.equal(actual,expected);else expected=actual;
        // 年齢を戻して実際のRAFコールバックを進め、終了処理も確認する。
        g.age=0;
        const delta=1000/fps;
        for(let t=0;t<=2300&&frames.length;t+=delta){assert.equal(frames.length,1);frames.shift()(t)}
        assert.equal(m.particles.length,0);assert.equal(m.container.children.length,0);
        assert.equal(m.animating,false);assert.equal(m.lastTimestamp,null);assert.equal(frames.length,0);
    }
});
test('firework: repeated preview and cancellation remove canvases including bursts waiting to open but retain ordinary effects',()=>{
    const {manager:m,frames}=setup();
    m.play('powa');m.play('firework');const regular=[...m.particles];
    m.playPreview('firework');const first=m.particles.at(-1);
    assert.equal(first.preview,true);assert.equal(first.age,0);
    m.playPreview('firework');assert.ok(!m.container.children.includes(first.el));
    assert.equal(m.particles.filter(p=>p.preview).length,1);
    m.playPreview('sparkle');assert.ok(m.particles.filter(p=>p.preview).every(p=>p.type==='sparkle'));
    m.stopPreview();assert.equal(m.particles.length,regular.length);
    assert.ok(regular.every(p=>m.particles.includes(p)&&m.container.children.includes(p.el)));
    assert.equal(frames.length,1);
});
test('firework: missing canvas context or empty viewport is a safe no-op',()=>{
    for(const args of [[390,760,1,false],[0,760,1,true],[390,0,1,true]]){
        const {manager:m,frames}=setup(...args);
        m.playPreview('firework');assert.equal(m.particles.length,0);assert.equal(m.container.children.length,0);assert.equal(frames.length,0);
    }
});
