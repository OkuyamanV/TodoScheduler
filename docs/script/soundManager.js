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
    UNLOCK_ATTEMPT_TIMEOUT_MS: 3_000,
    unlockAttempt: null,
    audioStateListeners: new Set(),
    lastPublishedAudioState: 'uninitialized',
    initialized: false,

    init() {
        if (this.initialized) return this.loading || Promise.resolve();
        this.initialized = true;
        const Context = window.AudioContext || window.webkitAudioContext;
        if (!Context) {
            console.warn('Web Audio APIに対応していません。');
            this._publishAudioState();
            return Promise.resolve();
        }
        try {
            this.ctx = new Context();
        } catch (error) {
            console.warn('AudioContextの初期化に失敗しました。', error);
            this._publishAudioState();
            return Promise.resolve();
        }
        this.initUnlock();
        this.ctx.addEventListener('statechange', () => this._handleAudioStateChange());
        this._publishAudioState();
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

    // --------------------------------------------------------
    // 再生制限解除と再生可能状態の管理
    // --------------------------------------------------------

    // ブラウザのユーザー操作の中で同期的に resume() を呼べるようにする。
    initUnlock() {
        const unlock = event => {
            if (event?.isTrusted === false) return;
            // Escapeやキーリピートで解除を試し続けない。
            if (event?.type === 'keydown' && (event.repeat || event.key === 'Escape')) return;
            // マウスは押下時、タッチ・ペンは離した時に解除を試みる。
            if (event?.type === 'pointerdown' && event.pointerType !== 'mouse') return;
            this.unlock();
        };
        window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
        window.addEventListener('pointerup', unlock, { capture: true, passive: true });
        window.addEventListener('click', unlock, { capture: true });
        window.addEventListener('keydown', unlock, { capture: true });
    },

    get isAudioUnlocked() {
        return this.ctx?.state === 'running';
    },

    get unlockPromise() {
        return this.unlockAttempt?.promise ?? null;
    },

    // UI側はこの状態を参照するだけでよい。操作の実行とは分離する。
    get audioState() {
        if (!this.initialized) return 'uninitialized';
        if (!this.ctx || this.ctx.state === 'closed') return 'unavailable';
        if (this.isAudioUnlocked) return 'ready';
        if (this.unlockAttempt) return 'unlocking';
        if (this.ctx.state === 'interrupted') return 'interrupted';
        return 'locked';
    },

    // 現在の状態を直ちに通知し、以後は変化時のみ通知する。
    // 戻り値は購読解除用の関数（次のStepの警告UIで使用する）。
    subscribeAudioState(listener) {
        this.audioStateListeners.add(listener);
        this._notifyAudioStateListener(listener, this.audioState);
        return () => this.audioStateListeners.delete(listener);
    },

    _notifyAudioStateListener(listener, state) {
        try { listener(state); }
        catch (error) { console.warn('サウンド状態の通知に失敗しました。', error); }
    },

    _publishAudioState() {
        const state = this.audioState;
        if (this.lastPublishedAudioState === state) return;
        this.lastPublishedAudioState = state;
        for (const listener of [...this.audioStateListeners]) {
            this._notifyAudioStateListener(listener, state);
        }
    },

    _handleAudioStateChange() {
        if (this.isAudioUnlocked) {
            // resume() のPromiseより先に再開イベントが来る場合もある。
            if (this.unlockAttempt) this._finishUnlock(this.unlockAttempt);
            else {
                this._publishAudioState();
                this._drain();
            }
        } else if (this.ctx.state === 'closed') {
            this.queue = [];
            this.pendingPreview = null;
            this._stopActive();
            if (this.unlockAttempt) this._finishUnlock(this.unlockAttempt);
            else this._publishAudioState();
        } else {
            this._publishAudioState();
        }
    },

    // 同じ操作で pointerup と click が発生しても、解除要求を重複させない。
    // 必ずユーザー操作のイベント内から呼ぶ（待機や fetch を挟まない）。
    unlock() {
        if (this.isAudioUnlocked) return Promise.resolve(true);
        if (!this.ctx || this.ctx.state === 'closed') return Promise.resolve(false);
        if (this.unlockAttempt) return this.unlockAttempt.promise;

        let resolve;
        const promise = new Promise(r => { resolve = r; });
        const attempt = { promise, resolve, timer: null };
        this.unlockAttempt = attempt;
        attempt.timer = setTimeout(() => {
            // ブラウザがresume()を保留したままでも、次の操作で再試行できるようにする。
            this._finishUnlock(attempt);
        }, this.UNLOCK_ATTEMPT_TIMEOUT_MS);

        this._publishAudioState();
        try {
            this.ctx.resume().then(
                () => this._finishUnlock(attempt),
                error => this._finishUnlock(attempt, error)
            );
        } catch (error) {
            this._finishUnlock(attempt, error);
        }
        return promise;
    },

    _finishUnlock(attempt, error = null) {
        // タイムアウト・再試行後に、古いPromiseが完了しても状態を上書きしない。
        if (this.unlockAttempt !== attempt) return;
        clearTimeout(attempt.timer);
        this.unlockAttempt = null;
        // 失敗通知が来た時点ですでに再生可能なら、成功として扱う。
        const ok = this.isAudioUnlocked;
        if (!ok) {
            if (error) console.warn('音声再生制限の解除に失敗しました。', error);
            // 解除に失敗した操作を次のクリックまで持ち越さない。
            this.queue = this.queue.filter(item => !item.waitingForUnlock);
            this.pendingPreview = null;
        }
        this._publishAudioState();
        if (ok) this._drain();
        attempt.resolve(ok);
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
