/* SoundManager: WAVの事前読み込み・キャッシュ・サウンドの再生。
   Step4では従来の再生種別ごとの挙動を維持し、再生キューはまだ導入しない。 */
const SoundManager = {
    ctx: null,
    buffers: new Map(),
    loading: null,
    activeCompleteSources: new Set(),
    unlockPromise: null,
    completeRequest: 0,
    initialized: false,

    init() {
        if (this.initialized) return this.loading || Promise.resolve();
        this.initialized = true;
        const Context = window.AudioContext || window.webkitAudioContext;
        if (!Context) {
            console.warn('Web Audio APIに対応していません。');
            return Promise.resolve();
        }
        try {
            this.ctx = new Context();
        } catch (error) {
            console.warn('AudioContextの初期化に失敗しました。', error);
            return Promise.resolve();
        }
        this.initUnlock();
        return this.preload();
    },

    // 音源の失敗がアプリや他の音源の読み込みを止めない。
    preload() {
        if (!this.ctx) return Promise.resolve();
        if (this.loading) return this.loading;
        const ctx = this.ctx;
        this.loading = Promise.all(Object.entries(SoundDefinitions).map(async ([id, sound]) => {
            if (this.buffers.has(id)) return;
            try {
                // Windowのfetchを直接呼び出す（Illegal invocationを防ぐ）。
                const response = await window.fetch(sound.path);
                if (!response.ok) throw new Error('HTTP ' + response.status);
                const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
                this.buffers.set(id, buffer);
            } catch (error) {
                console.warn('サウンドの読み込みに失敗しました: ' + id, error);
            }
        })).finally(() => { this.loading = null; });
        return this.loading;
    },

    // ブラウザの音声再生制限をユーザー操作で解除する。
    // 一度失敗しても、次の操作で再試行できる。
    initUnlock() {
        const unlock = () => {
            if (!this.ctx || this.ctx.state === 'running' || this.ctx.state === 'closed') return;
            this._resume();
        };
        window.addEventListener('click', unlock, { capture: true });
        window.addEventListener('pointerup', unlock, { capture: true });
        window.addEventListener('keydown', unlock, { capture: true });
    },

    _resume() {
        if (!this.ctx) return Promise.resolve(false);
        if (this.ctx.state === 'running') return Promise.resolve(true);
        if (this.ctx.state === 'closed') return Promise.resolve(false);
        // ユーザー操作のイベント内で直接resumeを呼ぶ。
        let pending;
        try {
            pending = this.ctx.resume().then(() => this.ctx.state === 'running', error => {
                console.warn('音声再生制限の解除に失敗しました。', error);
                return false;
            });
        } catch (error) {
            console.warn('音声再生制限の解除に失敗しました。', error);
            return Promise.resolve(false);
        }
        this.unlockPromise = pending;
        pending.finally(() => {
            if (this.unlockPromise === pending) this.unlockPromise = null;
        });
        return pending;
    },

    get isAudioUnlocked() {
        return this.ctx?.state === 'running';
    },

    // 通知音は従来どおり、再生要求ごとに再生する。
    // 未解除・未読込時の通知音は溜め込まない。
    playNotifier(key, customVolume = null) {
        return this._play(key, false, customVolume);
    },

    // 完了音と試聴は従来どおり前の完了音・試聴音を停止する。
    playComplete(key, customVolume = null) {
        if (!Object.prototype.hasOwnProperty.call(SoundDefinitions, key)) return false;
        this.stopComplete();
        if (!this.buffers.has(key) || !this.ctx) return false;
        if (this.isAudioUnlocked) return this._play(key, true, customVolume);

        // 初回のクリックで解除中の場合、最新の操作だけを解除直後に再生する。
        // 自動通知はこの待機処理の対象外。
        const pending = this.unlockPromise;
        const request = this.completeRequest;
        if (pending) {
            pending.then(ok => {
                if (ok && request === this.completeRequest) this._play(key, true, customVolume);
            });
        }
        return false;
    },

    stopComplete() {
        this.completeRequest++;
        for (const source of this.activeCompleteSources) {
            try { source.stop(); } catch (_) { /* 停止済み */ }
        }
        this.activeCompleteSources.clear();
    },

    // 既存の通知処理との互換用。Step6で再生時間への依存を除く予定。
    getDurationMs(key) {
        return (this.buffers.get(key)?.duration || 0) * 1000;
    },

    _play(key, isComplete, customVolume) {
        const buffer = this.buffers.get(key);
        if (!buffer || !this.isAudioUnlocked) return false;
        const volume = customVolume ?? TodoStore.notifyConfig.volume ?? 0.5;
        const gainValue = Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 0.5;
        let source, gain;
        try {
            source = this.ctx.createBufferSource();
            gain = this.ctx.createGain();
            source.buffer = buffer;
            gain.gain.value = gainValue;
            source.connect(gain);
            gain.connect(this.ctx.destination);
            source.onended = () => {
                this.activeCompleteSources.delete(source);
                source.disconnect();
                gain.disconnect();
            };
            if (isComplete) this.activeCompleteSources.add(source);
            // AudioBufferは事前ロード済み。意図的な50msの待機は行わない。
            source.start(0);
            return true;
        } catch (error) {
            if (source) {
                this.activeCompleteSources.delete(source);
                source.onended = null;
                try { source.disconnect(); } catch (_) { }
            }
            if (gain) { try { gain.disconnect(); } catch (_) { } }
            console.warn('サウンドの再生に失敗しました: ' + key, error);
            return false;
        }
    }
};
