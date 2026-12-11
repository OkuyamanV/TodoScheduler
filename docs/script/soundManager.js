/* SoundManager: WAVの事前読み込み・単一サウンド再生・再生キュー管理。 */
const SoundManager = {
    ctx: null,
    buffers: new Map(),
    loading: null,
    // 一般サウンドは種別ごとに最大1件（再生中も重複判定対象）。
    MAX_WAIT_MS: Object.freeze({
        start: 60_000,
        end: 60_000,
        complete: 3_000,
        fullComplete: 3_000
    }),
    PREVIEW_UNLOCK_MAX_WAIT_MS: 3_000, // 解除処理中の試聴だけに適用する安全策
    queue: [],
    active: null,
    pendingPreview: null,
    unlockPromise: null,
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
        this.ctx.addEventListener('statechange', () => {
            if (this.isAudioUnlocked) this._drain();
            else if (this.ctx.state === 'closed') {
                this.queue = [];
                this.pendingPreview = null;
                this._stopActive();
            }
        });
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
        pending.then(ok => {
            if (ok) this._drain();
            if (this.unlockPromise !== pending) return;
            this.unlockPromise = null;
            if (!ok) {
                // 解除に失敗した操作を次のクリックまで持ち越さない。
                this.queue = this.queue.filter(item => !item.waitingForUnlock);
                this.pendingPreview = null;
            }
        });
        return pending;
    },

    get isAudioUnlocked() {
        return this.ctx?.state === 'running';
    },


    // 自動通知は未解除時に蓄積しない。
    playNotifier(key, type) {
        if (type !== 'start' && type !== 'end') return false;
        return this._request(key, type, false);
    },

    // 完了操作は初回のユーザー操作による解除中のみ待機可能。
    playComplete(key, type = 'complete') {
        if (type !== 'complete' && type !== 'fullComplete') return false;
        return this._request(key, type, true);
    },

    // 試聴だけは割り込み可能。未読込・なしでは何も停止しない。
    playPreview(key, customVolume = null) {
        if (!this._hasSound(key)) return false;
        const item = { type: 'preview', key, customVolume, requestedAt: Date.now() };
        if (!this.isAudioUnlocked) {
            if (!this.unlockPromise) return false;
            this.pendingPreview = item; // 解除中も最新の試聴だけ
            return true;
        }
        this.pendingPreview = null;
        this._pruneExpired();
        this._stopActive();
        const started = this._start(item);
        if (!started) this._drain();
        return started;
    },

    // Step6で通知監視からの再生時間依存を削除するまで保持。
    getDurationMs(key) {
        return (this.buffers.get(key)?.duration || 0) * 1000;
    },

    _hasSound(key) {
        return !!this.ctx && this.ctx.state !== 'closed' &&
            Object.prototype.hasOwnProperty.call(SoundDefinitions, key) &&
            this.getDurationMs(key) > 0;
    },

    _expired(item, now = Date.now()) {
        return now - item.requestedAt >= this.MAX_WAIT_MS[item.type];
    },

    _pruneExpired(now = Date.now()) {
        this.queue = this.queue.filter(item => !this._expired(item, now));
        if (this.pendingPreview && now - this.pendingPreview.requestedAt >= this.PREVIEW_UNLOCK_MAX_WAIT_MS) {
            this.pendingPreview = null;
        }
    },

    _remainingMs() {
        if (!this.active) return 0;
        const elapsedMs = (this.ctx.currentTime - this.active.startedAt) * 1000;
        return Math.max(0, this.active.durationMs - Math.max(0, elapsedMs));
    },

    _request(key, type, interactive) {
        if (!this._hasSound(key)) return false;
        const waitingForUnlock = !this.isAudioUnlocked;
        if (waitingForUnlock && (!interactive || !this.unlockPromise)) return false;

        const now = Date.now();
        this._pruneExpired(now);
        if (this.active?.item.type === type || this.queue.some(item => item.type === type)) return false;

        // FIFOを基本に、終了通知だけ開始通知の前に挿入。
        let index = this.queue.length;
        if (type === 'end') {
            const startIndex = this.queue.findIndex(item => item.type === 'start');
            if (startIndex !== -1) index = startIndex;
        }

        const waitMs = this._remainingMs() +
            this.queue.slice(0, index).reduce((sum, item) => sum + this.getDurationMs(item.key), 0);
        // 解除待ちの試聴があれば、先に鳴る予定の音として見積もる。
        const previewMs = this.pendingPreview ? this.getDurationMs(this.pendingPreview.key) : 0;
        if (waitMs + previewMs >= this.MAX_WAIT_MS[type]) return false;

        this.queue.splice(index, 0, { type, key, requestedAt: now, waitingForUnlock });
        this._drain();
        return true;
    },

    // イベント駆動で次のサウンドへ進む。専用タイマーは不要。
    _drain() {
        this._pruneExpired();
        if (!this.isAudioUnlocked) return;
        for (const item of this.queue) item.waitingForUnlock = false;

        // 初回のユーザー操作で解除中だった試聴は最優先。
        if (this.pendingPreview) {
            const item = this.pendingPreview;
            this.pendingPreview = null;
            // 解除に時間がかかった場合、古い試聴要求は鳴らさない。
            if (Date.now() - item.requestedAt < this.PREVIEW_UNLOCK_MAX_WAIT_MS) {
                this._stopActive();
                if (this._start(item)) return;
            }
        }

        if (this.active) return;
        while (this.queue.length && this.isAudioUnlocked) {
            const item = this.queue.shift();
            if (this._expired(item) || !this._hasSound(item.key)) continue;
            if (this._start(item)) return;
        }
    },

    _dispose(playback) {
        playback.source.onended = null;
        try { playback.source.disconnect(); } catch (_) { }
        try { playback.gain.disconnect(); } catch (_) { }
    },

    _stopActive() {
        const playback = this.active;
        if (!playback) return;
        // 停止された音のonendedが後から来ても、次の再生には影響しない。
        this.active = null;
        playback.source.onended = null;
        try { playback.source.stop(); } catch (_) { }
        this._dispose(playback);
    },

    _start(item) {
        if (!this.isAudioUnlocked || !this._hasSound(item.key)) return false;
        const buffer = this.buffers.get(item.key);
        const volume = item.customVolume ?? TodoStore.notifyConfig.volume ?? 0.5;
        const gainValue = Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 0.5;
        let source, gain, playback;
        try {
            source = this.ctx.createBufferSource();
            gain = this.ctx.createGain();
            source.buffer = buffer;
            gain.gain.value = gainValue;
            source.connect(gain);
            gain.connect(this.ctx.destination);
            playback = {
                item, source, gain,
                durationMs: buffer.duration * 1000,
                startedAt: this.ctx.currentTime
            };
            source.onended = () => {
                if (this.active !== playback) return;
                this.active = null;
                this._dispose(playback);
                this._drain();
            };
            this.active = playback;
            // WAVの終了イベント直後に再生。意図的な待機時間を設けない。
            source.start(0);
            return true;
        } catch (error) {
            if (this.active === playback) this.active = null;
            if (source) {
                source.onended = null;
                try { source.disconnect(); } catch (_) { }
            }
            if (gain) { try { gain.disconnect(); } catch (_) { } }
            console.warn('サウンドの再生に失敗しました: ' + item.key, error);
            return false;
        }
    }
};
