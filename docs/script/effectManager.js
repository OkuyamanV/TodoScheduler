/* ============================
   EffectManager: 視覚エフェクト（パーティクル）エンジン
   目的: タスク完了時の「ふわふわ」「紙吹雪」「きらきら」「花びら」「花火」といった
         リッチなパーティクル（粒子）アニメーションを生成・制御する
   ============================ */
const EffectManager = {
    container: null,    // エフェクトを描画する専用のフルスクリーン要素
    particles: [],      // 現在画面上に存在している粒子・演出グループの配列
    animating: false,   // アニメーションループが実行中かどうかのフラグ

    // deltaTime制御用
    lastTimestamp: null,
    BASE_FRAME_MS: 1000 / 60,
    
    // 再生開始時にコンプリート系のCSS変数を取得する（Canvasも同じRGBを使用）。
    themeColorRGB: null,

    // --------------------------------------------------------
    // 1. 初期化とループ制御
    // --------------------------------------------------------
    
    init() {
        // エフェクト表示用の透明なレイヤーを画面最前面に作成する
        this.container = document.createElement('div');
        this.container.id = 'effect-overlay';
        this.container.setAttribute('aria-hidden', 'true');
        
        // 画面全体を覆うが、クリック等は下の要素を透過させる（pointerEvents: 'none'）
        Object.assign(this.container.style, {
            position: 'fixed', top: '0', left: '0',
            width: '100vw', height: '100vh',
            pointerEvents: 'none', zIndex: '9999',
            overflow: 'hidden' // 画面外に出た粒子によるスクロールバー発生を防ぐ
        });
        document.body.appendChild(this.container);
    },

    // 指定範囲に値を収める
    clamp(value, min, max) {
        return Math.min(max, Math.max(min, value));
    },

    // 画面幅に応じてエフェクト量を補正する
    // 幅500px以下: 50% / 幅2000px以上: 100%
    getResponsiveEffectCount(baseCount) {
        const minWidth = 500;
        const maxWidth = 2000;
        const minRate = 0.5;
        const maxRate = 1.0;

        const width = window.innerWidth || minWidth;
        const t = this.clamp((width - minWidth) / (maxWidth - minWidth), 0, 1);
        const rate = minRate + (maxRate - minRate) * t;

        return Math.max(1, Math.round(baseCount * rate));
    },

    // アニメーションの描画ループを開始する
    startLoop() {
        if (this.animating) return; // 既にループ中なら何もしない

        this.animating = true;
        this.lastTimestamp = null;

        // requestAnimationFrameのtimestampを使って、環境差を吸収する
        const loop = (timestamp) => {
            const deltaMs = this.lastTimestamp === null
                ? this.BASE_FRAME_MS
                : timestamp - this.lastTimestamp;

            this.lastTimestamp = timestamp;

            // 60FPSの1フレームを「1.0」とする
            // タブ復帰時などに一気に飛びすぎないよう最大3フレーム分に制限
            const frameScale = this.clamp(deltaMs / this.BASE_FRAME_MS, 0.25, 3.0);

            this.update(frameScale);

            // 粒子が1つでも残っていればループを継続し、全滅したら停止してメモリを節約する
            if (this.particles.length > 0) {
                requestAnimationFrame(loop);
            } else {
                this.animating = false;
                this.lastTimestamp = null;
            }
        };

        requestAnimationFrame(loop);
    },

    // --------------------------------------------------------
    // 2. 物理演算と描画の更新 (Physics & Render Update)
    // --------------------------------------------------------
    update(frameScale = 1) {
        // 配列から要素を削除していくため、バグを防ぐ目的で「後ろから前に」ループを回す
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];

            // 花火は1つのCanvasにまとめて描画し、通常の粒子と同じ寿命・試し再生管理を使う。
            if (p.type === 'firework') {
                p.age += frameScale;
                if (p.age >= p.lifespan) {
                    p.el.remove();
                    this.particles.splice(i, 1);
                } else {
                    this.drawFireworks(p);
                }
                continue;
            }

            // 物理演算：速度（Velocity）を座標（x, y）に足し込み、重力を下方向の速度（vy）に足す
            // frameScaleを掛けることで、60FPS/120FPS/処理落ち時の動き方を近づける
            p.x += p.vx * frameScale;
            p.y += p.vy * frameScale;
            p.vy += p.gravity * frameScale;
            p.age += frameScale; // 粒子の年齢も60FPS基準で進める

            // 出現待ちの粒子は透明なままにしておく。
            if (p.age < 0) continue;

            let currentOpacity = p.baseOpacity;
            let scaleX = 1;

            /* === ①「ふわふわ」タイプ特有の動き === */
            if (p.type === 'powa') {
                // サイン波（Math.sin）を使って、年齢に応じてホタルのようにフワフワと明滅させる
                const twinkle = 0.4 + 0.6 * Math.sin(p.age * p.twinkleSpeed);
                currentOpacity = p.baseOpacity * Math.max(0, twinkle);

                // 左右にもサイン波を使ってユラユラと揺らしながら上昇させる
                p.x += Math.sin(p.age * 0.05) * 0.5 * frameScale;
            }

            /* === ②「紙吹雪」タイプ特有の動き === */
            if (p.type === 'confetti') {
                p.rotation += p.rotationSpeed * frameScale;

                // 空気抵抗（drag）もframeScaleに応じて補正する
                // 120FPSで減速しすぎる/低FPSで減速しなさすぎる問題を抑える
                const dragRate = Math.pow(p.drag, frameScale);
                p.vx *= dragRate;
                p.vy *= dragRate;
                p.rotationSpeed *= dragRate;
            }

            /* === ③「きらきら」タイプ特有の動き === */
            if (p.type === 'sparkle') {
                // 横方向だけ伸縮させ、同じサイン波で透明度も変えて輝きを演出する。
                const pulse = 0.5 + 0.5 * Math.sin(p.age * p.twinkleSpeed + p.phase);
                scaleX = 0.15 + 0.85 * pulse;
                currentOpacity *= (0.5 + 0.5 * pulse) * Math.min(1, p.age / 8); // 8フレームでフェードイン
            }

            /* === ④「花びら」タイプ特有の動き === */
            if (p.type === 'petal') {
                // 粒ごとに異なる左下への移動速度に、独立したサイン波の横揺れ・縦揺れを重ねる。
                // 初期位相分を差し引き、出現時は必ず生成位置から始まる。年齢から直接計算する。
                p.x = p.startX + p.driftX * p.age
                    + p.waveX * (Math.sin(p.age * p.waveSpeedX + p.phaseX) - Math.sin(p.phaseX));
                p.y = p.startY + p.driftY * p.age
                    + p.waveY * (Math.sin(p.age * p.waveSpeedY + p.phaseY) - Math.sin(p.phaseY));

                // 回転は従来の位相のまま、伸縮は独立した分散済みの位相で50〜100%に変える。
                const flutter = Math.sin(p.age * p.flutterSpeed + p.phase);
                p.rotation = p.startRotation + p.age * p.rotationSpeed + 15 * flutter;
                scaleX = 0.75 + 0.25 * Math.sin(p.age * p.flutterSpeed + p.scalePhase);
                currentOpacity *= Math.min(1, p.age / 8);
            }

            // 寿命（lifespan）を過ぎたら徐々に透明にする。既存演出の30フレームを既定値とする。
            const fadeFrames = p.fadeFrames ?? 30;
            if (p.age > p.lifespan) {
                currentOpacity *= Math.max(0, 1 - (p.age - p.lifespan) / fadeFrames);
            }

            // 完全に消え去った、または画面の下端（innerHeight）よりも下に落ちた粒子はDOMから削除する
            if (p.age > p.lifespan + fadeFrames || p.y > window.innerHeight + 50) {
                p.el.remove();
                this.particles.splice(i, 1);
                continue;
            }

            // 計算した座標と回転をHTML要素のCSS（transform）に適用する
            let transformStr = `translate(${p.x}px, ${p.y}px)`;
            if (p.type === 'confetti') {
                transformStr += ` rotate(${p.rotation}deg) skew(10deg, 10deg)`;
            } else if (p.type === 'sparkle') {
                transformStr += ` scaleX(${scaleX})`;
            } else if (p.type === 'petal') {
                transformStr += ` rotate(${p.rotation}deg) scaleX(${scaleX})`;
            }

            p.el.style.transform = transformStr;
            p.el.style.opacity = currentOpacity;
        }
    },

    // --------------------------------------------------------
    // 3. エフェクトの発動メソッド (Effect Triggers)
    // --------------------------------------------------------

    // 定義されたエフェクトIDだけを再生する。なし・未知のIDは何も生成しない。
    play(id, preview = false) {
        if (!EffectSettings.isId(id) || !this.container || !EffectDefinitions[id].spawn) return;
        // 粒子ごとのスタイル取得は避け、再生単位で色を確定する。
        this.themeColorRGB = window.getComputedStyle(document.documentElement)
            .getPropertyValue('--complete-effect-rgb').trim();
        EffectDefinitions[id].spawn(this, preview);
    },

    playPreview(id) {
        this.stopPreview();
        this.play(id, true);
    },

    // 試し再生の粒子だけを除去し、本来の完了演出には影響させない。
    stopPreview() {
        for (let i = this.particles.length - 1; i >= 0; i--) {
            if (!this.particles[i].preview) continue;
            this.particles[i].el.remove();
            this.particles.splice(i, 1);
        }
    },

    // 画面下からフワフワと上昇する「ふわふわ」エフェクト
    spawnFuwa(preview = false) {
        const count = this.getResponsiveEffectCount(25); // 粒の数
        const w = window.innerWidth;
        const h = window.innerHeight;

        for (let i = 0; i < count; i++) {
            const el = document.createElement('div');
            const size = Math.random() * 25 + 10; // 大きさは10px 〜 35pxの範囲でランダム
            
            Object.assign(el.style, {
                position: 'absolute', top: '0', left: '0',
                width: `${size}px`, height: `${size}px`,
                borderRadius: '50%', // 円形にする
                background: `rgba(${this.themeColorRGB}, 1)`,
                boxShadow: `0 0 15px rgba(${this.themeColorRGB}, 0.8)`, // ぼんやりとした光の広がり
                willChange: 'transform, opacity' // ブラウザにアニメーションの最適化を促す
            });
            this.container.appendChild(el);

            this.particles.push({
                el: el, type: 'powa', preview,
                x: Math.random() * w, // 横幅のどこかランダムな位置から発生
                y: h + 20,            // 画面の少し下からスタート
                
                vx: (Math.random() - 0.5) * 1.0,  // 横の揺れ
                vy: -(Math.random() * 1.7 + 0.8), // 上昇速度（マイナスなので上へ進む）
                gravity: 0, // 重力ゼロ（落ちてこない）
                age: 0,
                
                lifespan: Math.random() * 120 + 150, // 寿命
                baseOpacity: Math.random() * 0.4 + 0.4, 
                twinkleSpeed: Math.random() * 0.04 + 0.02 // またたきの速度
            });
        }
        this.startLoop();
    },

    // 画面の左右下端から中央へ向かって放たれる「紙吹雪」エフェクト
    spawnConfetti(preview = false) {
        const count = this.getResponsiveEffectCount(80); // 豪華にするため粒の数を多くする
        const w = window.innerWidth;
        const h = window.innerHeight;
        const opacities = [0.2, 0.4, 0.6, 0.8, 1]; // 遠近感を出すための透明度バリエーション

        for (let i = 0; i < count; i++) {
            const el = document.createElement('div');
            const size = Math.random() * 24 + 6; 
            
            Object.assign(el.style, {
                position: 'absolute', top: '0', left: '0',
                width: `${size}px`, height: `${size}px`,
                background: `rgba(${this.themeColorRGB}, 1)`,
                willChange: 'transform, opacity'
            });
            this.container.appendChild(el);

            const baseOp = opacities[Math.floor(Math.random() * opacities.length)];
            const isLeft = Math.random() > 0.5; // 半分の確率で左側から、残りは右側から発生

            const startY = h * 0.85 + (Math.random() * 100 - 50); // 画面下部のやや上から撃ち出す

            // 空気抵抗（1.0に近いほど摩擦ゼロで急ブレーキがかからずスーッと伸びる）
            const drag = 0.993 + Math.random() * 0.004;

            // 画面サイズに応じて初速を計算し、中央に向かって弧を描くようにする
            const baseVx = (w / 80) * (Math.random() * 0.7 + 0.3);
            const baseVy = (h / 70) * (Math.random() * 0.7 + 0.3);

            this.particles.push({
                el: el, type: 'confetti', preview,
                x: isLeft ? -50 : w + 50, // 画面外の左右どちらかからスタート
                y: startY, 
                
                vx: isLeft ? baseVx : -baseVx, // 左発なら右へ、右発なら左へ飛ばす
                vy: -baseVy, 
                
                // ゆっくり飛んでも落ちないよう、重力を極限まで軽く（羽のようなフワフワ感）
                gravity: 0.02 + Math.random() * 0.03, 
                
                drag: drag, 
                age: 0, 
                lifespan: Math.random() * 300 + 500, // 長く画面に滞在させる
                
                baseOpacity: baseOp,
                rotation: Math.random() * 360, 
                rotationSpeed: (Math.random() - 0.5) * 8 // クルクル回る速度
            });
        }
        this.startLoop();
    },

    // 画面内のランダムな位置で四芒星が輝く「きらきら」エフェクト
    spawnSparkle(preview = false) {
        const count = this.getResponsiveEffectCount(30);
        const w = window.innerWidth;
        const h = window.innerHeight;

        for (let i = 0; i < count; i++) {
            const el = document.createElement('div');
            const size = 16 + Math.random() * 32;
            const x = Math.random() * Math.max(0, w - size);
            const y = Math.random() * Math.max(0, h - size);
            const delay = Math.random() * 72; // 出現まで0〜1.2秒（60FPS基準）
            const duration = 72 + Math.random() * 72; // フェード込みで1.2〜2.4秒
            const fadeFrames = 24; // 0.4秒

            Object.assign(el.style, {
                position: 'absolute', top: '0', left: '0',
                width: `${size}px`, height: `${size}px`,
                background: `rgba(${this.themeColorRGB}, 1)`,
                clipPath: 'polygon(50% 0%, 58% 42%, 100% 50%, 58% 58%, 50% 100%, 42% 58%, 0% 50%, 42% 42%)',
                transformOrigin: 'center center',
                transform: `translate(${x}px, ${y}px) scaleX(0.15)`,
                opacity: 0,
                willChange: 'transform, opacity'
            });
            this.container.appendChild(el);

            this.particles.push({
                el, type: 'sparkle', preview,
                x, y, vx: 0, vy: 0, gravity: 0,
                age: -delay,
                lifespan: duration - fadeFrames,
                fadeFrames,
                baseOpacity: 1,
                twinkleSpeed: (0.625 + Math.random() * 0.375) * 2 * Math.PI / 60, // 0.625〜1Hz
                phase: Math.random() * 2 * Math.PI
            });
        }
        this.startLoop();
    },

    // 桜の花びらが画面の上辺・右辺全体から舞い落ちるエフェクト
    spawnPetals(preview = false) {
        const count = this.getResponsiveEffectCount(60);
        const w = window.innerWidth;
        const h = window.innerHeight;
        const svgNS = 'http://www.w3.org/2000/svg';
        // 狭い画面では風の横方向の勢いを強める。500px以下は2倍、800px以上は1倍。
        const windMultiplier = 1 + this.clamp((800 - w) / 300, 0, 1);

        // 画面の縦横比に応じて両辺に粒を配分する（上辺40〜65%）。
        // 辺を等間隔の区画に分けて区画内をランダムにすることで、出現位置の偏りを抑える。
        const topCount = this.clamp(Math.round(count * this.clamp(w / (w + h), 0.4, 0.65)), 1, count - 1);
        const rightCount = count - topCount;
        const origins = [];
        for (let i = 0; i < topCount; i++) {
            origins.push({ top: true, position: (i + Math.random()) / topCount });
        }
        for (let i = 0; i < rightCount; i++) {
            origins.push({ top: false, position: (i + Math.random()) / rightCount });
        }
        // 出現順も混ぜ、早い粒が片側や一箇所に集中しないようにする。
        for (let i = origins.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [origins[i], origins[j]] = [origins[j], origins[i]];
        }

        const petals = [];
        for (let i = 0; i < count; i++) {
            const size = 16 + Math.random() * 16;
            const origin = origins[i];
            const startX = origin.top ? origin.position * w - size / 2 : w - size * 0.45;
            const startY = origin.top ? -size * 0.5 : origin.position * h - size / 2;
            // 最初の約2割はすぐに出現し、残りが少し長い間隔で舞い込む。
            const delay = i < Math.ceil(count / 5) ? Math.random() * 6 : 6 + Math.random() * 63;
            const duration = 180 + Math.random() * 72; // 表示3〜4.2秒、出現待ちと合計で最大5.35秒
            const fadeFrames = 30;
            const startRotation = Math.random() * 360 - 180;

            // 滑らかな曲線と先端の切れ込みを持つ、共通の桜の花びらの形。
            const el = document.createElementNS(svgNS, 'svg');
            el.setAttribute('viewBox', '-34 -38 68 84');
            const shape = document.createElementNS(svgNS, 'path');
            shape.setAttribute('d', 'M0 45 C-17 29 -36 6 -31 -14 C-28 -33 -12 -44 0 -25 C12 -44 28 -33 31 -14 C36 6 17 29 0 45Z');
            shape.setAttribute('fill', `rgb(${this.themeColorRGB})`);
            el.appendChild(shape);

            Object.assign(el.style, {
                position: 'absolute', top: '0', left: '0',
                width: `${size}px`, height: `${size}px`,
                transformOrigin: 'center center',
                transform: `translate(${startX}px, ${startY}px) rotate(${startRotation}deg)`,
                opacity: 0,
                willChange: 'transform, opacity'
            });
            this.container.appendChild(el);

            petals.push({
                el, type: 'petal', preview,
                x: startX, y: startY, vx: 0, vy: 0, gravity: 0,
                startX, startY,
                // 60FPS基準の移動速度・振幅・位相を粒ごとに独立して設定。
                driftX: -w * (0.08 + Math.random() * 0.22) * windMultiplier / 60,
                driftY: h * (0.12 + Math.random() * 0.19) / 60,
                waveX: Math.min(w * 0.055, 32) * (0.45 + Math.random() * 0.55),
                waveY: Math.min(h * 0.035, 18) * (0.45 + Math.random() * 0.55),
                waveSpeedX: (0.35 + Math.random() * 0.55) * 2 * Math.PI / 60,
                waveSpeedY: (0.25 + Math.random() * 0.4) * 2 * Math.PI / 60,
                phaseX: Math.random() * 2 * Math.PI,
                phaseY: Math.random() * 2 * Math.PI,
                age: -delay,
                lifespan: duration - fadeFrames,
                fadeFrames,
                baseOpacity: 0.75 + Math.random() * 0.25,
                flutterSpeed: (0.45 + Math.random() * 0.4) * 2 * Math.PI / 60,
                phase: Math.random() * 2 * Math.PI,
                startRotation,
                rotation: startRotation,
                rotationSpeed: (Math.random() < 0.5 ? -1 : 1) * (20 + Math.random() * 45) / 60
            });
        }
        this.distributePetalScalePhases(petals);
        this.particles.push(...petals);
        this.startLoop();
    },

    // 伸縮が全体で同時に細くなる偏りを抑える。1回の再生分だけで位相を分散する。
    distributePetalScalePhases(petals) {
        const tau = 2 * Math.PI;
        // 早く出現する粒の中でも均等になるよう、出現待ちの短い順で6〜8枚程度の組に分ける。
        const ordered = [...petals].sort((a, b) => b.age - a.age);
        const groupCount = Math.ceil(ordered.length / 8);
        const referenceFrame = 36; // 再生開始から0.6秒（60FPS基準）

        for (let g = 0; g < groupCount; g++) {
            const group = ordered.slice(Math.floor(g * ordered.length / groupCount),
                Math.floor((g + 1) * ordered.length / groupCount));
            const spacing = tau / group.length;
            const offset = Math.random() * tau;
            const phases = group.map((_, i) => offset + spacing * (i + (Math.random() - 0.5) * 0.4));
            // 均等な区画内で微小な個体差を加え、出現順との対応もシャッフルする。
            for (let i = phases.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [phases[i], phases[j]] = [phases[j], phases[i]];
            }
            for (const [i, p] of group.entries()) {
                // 負の初期年齢（出現待ち）と個別の周波数を補正し、基準時刻で位相を分散する。
                const phase = phases[i] - (p.age + referenceFrame) * p.flutterSpeed;
                p.scalePhase = ((phase % tau) + tau) % tau;
            }
        }
    },

    // 菊のような花火を中・小・大の順に3発開く。
    spawnFireworks(preview = false) {
        const width = window.innerWidth;
        const height = window.innerHeight;
        if (width <= 0 || height <= 0) return;
        const short = Math.min(width, height);
        const el = document.createElement('canvas');
        const ctx = el.getContext('2d');
        if (!ctx) return;

        // 高DPIでも極端に大きな描画バッファを確保しない（最大約400万画素）。
        // 座標系にはCSSピクセルを使用し、画面サイズは再生開始時に確定する。
        const pixelScale = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(4000000 / (width * height)));
        el.width = Math.max(1, Math.floor(width * pixelScale));
        el.height = Math.max(1, Math.floor(height * pixelScale));
        Object.assign(el.style, {
            position: 'absolute', top: '0', left: '0',
            width: `${width}px`, height: `${height}px`, pointerEvents: 'none'
        });
        ctx.setTransform(el.width / width, 0, 0, el.height / height, 0, 0);

        const interval = 24; // 0.4秒、以下は60FPS基準
        const duration = 84; // 1.4秒（フェードアウト込み）
        const mobile = [[.28, .25], [.8, .44], [.5, .72]];
        const desktop = [[.28, .36], [.75, .29], [.55, .6]];
        const t = this.clamp((width - 500) / 300, 0, 1);
        const lerp = (a, b) => a + (b - a) * t;
        const diameters = [.45, .30, .65];
        const outerCounts = [24, 16, 32];
        const innerCounts = [16, 11, 21];

        const makeParticles = count => {
            const rotation = Math.random() * 2 * Math.PI;
            return Array.from({ length: count }, (_, i) => {
                const angle = rotation + (i + (Math.random() - .5) * .40) * 2 * Math.PI / count;
                return {
                    dx: Math.cos(angle), dy: Math.sin(angle),
                    reach: .955 + Math.random() * .09,
                    width: 2.6 + Math.random() * 1.65,
                    tail: .24 + Math.random() * .13,
                    opacity: .84 + Math.random() * .16
                };
            });
        };
        const bursts = outerCounts.map((count, i) => {
            const radius = short * diameters[i] / 2;
            const margin = radius * 1.045 + short * .015 + 5;
            const x = this.clamp(lerp(mobile[i][0], desktop[i][0]) * width + (Math.random() - .5) * short * .035, margin, width - margin);
            const y = this.clamp(lerp(mobile[i][1], desktop[i][1]) * height + (Math.random() - .5) * short * .035, margin, height - margin - short * .045);
            return {
                x, y, radius,
                outer: makeParticles(count), inner: makeParticles(innerCounts[i]),
                startFrame: i * interval
            };
        });
        const group = {
            el, ctx, type: 'firework', preview, width, height, short, bursts,
            age: 0, duration, lifespan: interval * 2 + duration, color: this.themeColorRGB
        };
        this.container.appendChild(el);
        this.particles.push(group);
        this.drawFireworks(group);
        this.startLoop();
    },

    // 外側の粒・輪・内側の粒・中心の円を、同じ広がり方とフェードで描画する。
    drawFireworks(group) {
        const { ctx, width, height, short, bursts, duration, color } = group;
        const rgba = alpha => `rgba(${color}, ${this.clamp(alpha, 0, 1)})`;
        const line = (x1, y1, x2, y2, size, alpha) => {
            if (Math.hypot(x2 - x1, y2 - y1) < .05 || alpha <= 0) return;
            const gradient = ctx.createLinearGradient(x1, y1, x2, y2);
            gradient.addColorStop(0, rgba(0));
            gradient.addColorStop(.55, rgba(alpha * .52));
            gradient.addColorStop(1, rgba(alpha));
            ctx.strokeStyle = gradient;
            ctx.lineWidth = size;
            ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        };
        const dot = (x, y, radius, alpha) => {
            if (radius <= 0 || alpha <= 0) return;
            ctx.fillStyle = rgba(alpha);
            ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
        };
        const drawParticles = (burst, particles, ratio, expansion, u, drop, fade) => {
            for (const p of particles) {
                const radius = burst.radius * ratio * p.reach * expansion;
                // 元の尾の長さ・横幅を3倍にするが、尾が花火の中心を突き抜けないようにする。
                const tailRadius = Math.max(0, radius - radius * p.tail * (1 - .35 * u) * 3);
                const x = burst.x + p.dx * radius;
                const y = burst.y + p.dy * radius + drop;
                const size = p.width * 3 * ratio * (1 - .32 * u);
                const alpha = fade * p.opacity;
                line(burst.x + p.dx * tailRadius, burst.y + p.dy * tailRadius + drop * .88, x, y, size, alpha);
                dot(x, y, size * .42, alpha);
            }
        };

        ctx.clearRect(0, 0, width, height);
        for (const burst of bursts) {
            const age = group.age - burst.startFrame;
            // 全ての花火は、指定した時刻まで描画せず、その場で開く。
            if (age < 0 || age >= duration) continue;
            const u = age / duration;
            const expansion = 1 - Math.pow(1 - u, 3.5);
            const fade = this.clamp((duration - age) / (60 * .62), 0, 1);
            const drop = short * .045 * u * u;
            const r = burst.radius * expansion;
            drawParticles(burst, burst.outer, 1, expansion, u, drop, fade);
            if (r > 0) {
                ctx.strokeStyle = rgba(.90 * fade);
                ctx.lineWidth = Math.max(2.6, burst.radius * .032) * (1 - .25 * u);
                ctx.beginPath(); ctx.arc(burst.x, burst.y + drop, r * .68, 0, Math.PI * 2); ctx.stroke();
            }
            drawParticles(burst, burst.inner, .46, expansion, u, drop, fade);
            dot(burst.x, burst.y + drop, r * .17, .84 * fade);
            const flash = Math.max(0, 1 - age / (60 * .14));
            if (flash > 0) dot(burst.x, burst.y, Math.max(1.2, short * .008 * flash), flash * .9);
        }
    }
};
