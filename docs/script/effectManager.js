/* ============================
   EffectManager: 視覚エフェクト（パーティクル）エンジン
   目的: タスク完了時の「ポワポワ」や、完全完了時の「紙吹雪」といった
         リッチなパーティクル（粒子）アニメーションを生成・制御する
   ============================ */
const EffectManager = {
    container: null,    // エフェクトを描画する専用のフルスクリーン要素
    particles: [],      // 現在画面上に存在しているすべての粒子の配列
    animating: false,   // アニメーションループが実行中かどうかのフラグ

    // deltaTime制御用
    lastTimestamp: null,
    BASE_FRAME_MS: 1000 / 60,
    
    // アプリのテーマカラー（RGB値）。エフェクトの色を変更したい場合はここを書き換える
    themeColorRGB: '190, 225, 255',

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

            // 物理演算：速度（Velocity）を座標（x, y）に足し込み、重力を下方向の速度（vy）に足す
            // frameScaleを掛けることで、60FPS/120FPS/処理落ち時の動き方を近づける
            p.x += p.vx * frameScale;
            p.y += p.vy * frameScale;
            p.vy += p.gravity * frameScale;
            p.age += frameScale; // 粒子の年齢も60FPS基準で進める

            let currentOpacity = p.baseOpacity;

            /* === ①「ポワポワ」タイプ特有の動き === */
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

            // 寿命（lifespan）を過ぎたら、30フレーム相当で徐々に透明にしていく
            if (p.age > p.lifespan) {
                currentOpacity *= Math.max(0, 1 - (p.age - p.lifespan) / 30);
            }

            // 完全に消え去った、または画面の下端（innerHeight）よりも下に落ちた粒子はDOMから削除する
            if (p.age > p.lifespan + 30 || p.y > window.innerHeight + 50) {
                p.el.remove();
                this.particles.splice(i, 1);
                continue;
            }

            // 計算した座標と回転をHTML要素のCSS（transform）に適用する
            let transformStr = `translate(${p.x}px, ${p.y}px)`;
            if (p.type === 'confetti') {
                transformStr += ` rotate(${p.rotation}deg) skew(10deg, 10deg)`;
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
        if (!EffectSettings.isId(id) || !this.container) return;
        EffectDefinitions[id].spawn?.(this, preview);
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
    }
};