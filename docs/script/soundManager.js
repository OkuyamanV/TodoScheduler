/* SoundManager: WAVの事前読み込み・単一サウンド再生・再生キュー管理。 */
const SoundManager = {
    ctx: null,
    buffers: new Map(),
    loading: null,
    MAX_CONCURRENT_LOADS: 4,
    LOAD_TIMEOUT_MS: 10_000,
    loadStates: new Map(),
    loadQueue: [],
    loadJobs: new Map(),
    resolveLoading: null,
    // 一般サウンドは種別ごとに最大1件（再生中も重複判定対象）。
    MAX_WAIT_MS: Object.freeze({
        start: 60_000,
        end: 60_000,
        complete: 3_000,
        fullComplete: 3_000
    }),
    PREVIEW_MAX_WAIT_MS: 3_000, // 読み込み・解除待ちの合計に適用
    queue: [],
    active: null,
    pendingPreview: null,
    queueExpiryTimer: null,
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

    // --------------------------------------------------------
    // 音源読み込み（再生キューから独立した優先読み込みキュー）
    // --------------------------------------------------------

    // 不明なIDはnull。読み込み待ちと失敗を区別する。
    getLoadState(key) {
        if (!Object.prototype.hasOwnProperty.call(SoundDefinitions, key)) return null;
        if (this.getDurationMs(key) > 0) return 'ready';
        return this.loadStates.get(key) || 'unloaded';
    },

    preload() {
        if (!this.ctx || this.ctx.state === 'closed') return Promise.resolve();
        if (this.loading) return this.loading;

        // 読み込み失敗した音源はこのページ内で自動再試行しない。
        this.loadQueue = Object.keys(SoundDefinitions).filter(id => this.getLoadState(id) === 'unloaded');
        if (!this.loadQueue.length) return Promise.resolve();

        const pending = new Promise(resolve => { this.resolveLoading = resolve; });
        this.loading = pending;
        this._pumpLoads();
        return pending;
    },

    _nextLoadIndex() {
        // 現在の再生要求 > 設定された4種 > その他。未開始分のみ並べ替える。
        const requested = [this.pendingPreview?.key, ...this.queue.map(item => item.key)];
        const config = TodoStore.notifyConfig || {};
        const configured = [config.startSound, config.endSound, config.completeSoundType, config.fullCompleteSoundType];
        const priority = [...new Set([...requested, ...configured])];
        let best = 0;
        let bestRank = Infinity;
        for (let i = 0; i < this.loadQueue.length; i++) {
            const rank = priority.indexOf(this.loadQueue[i]);
            if (rank !== -1 && rank < bestRank) {
                best = i;
                bestRank = rank;
            }
        }
        return best;
    },

    _pumpLoads() {
        if (!this.ctx || this.ctx.state === 'closed') return;
        while (this.loadQueue.length && this.loadJobs.size < this.MAX_CONCURRENT_LOADS) {
            const [id] = this.loadQueue.splice(this._nextLoadIndex(), 1);
            this._loadSound(id);
        }
        this._resolvePreloadIfDone();
    },

    _resolvePreloadIfDone() {
        if (this.loadQueue.length || this.loadJobs.size || !this.resolveLoading) return;
        const resolve = this.resolveLoading;
        this.resolveLoading = null;
        this.loading = null;
        resolve();
    },

    _loadSound(id) {
        const ctx = this.ctx;
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        const job = { controller, timer: null, startedAt: Date.now() };
        this.loadJobs.set(id, job);
        this.loadStates.set(id, 'loading');
        job.timer = setTimeout(() => {
            // fetchは中止し、デコードの遅延完了は無視する（デコード自体は中止不可）。
            controller?.abort();
            this._finishLoad(id, job, null, new Error('読み込みタイムアウト'));
        }, this.LOAD_TIMEOUT_MS);

        // Windowのfetchを直接呼ぶ（Illegal invocation防止）。
        const load = async () => {
            try {
                const options = controller ? { signal: controller.signal } : undefined;
                const response = await window.fetch(SoundDefinitions[id].path, options);
                if (!response.ok) throw new Error('HTTP ' + response.status);
                if (this.loadJobs.get(id) !== job) return;
                const raw = await response.arrayBuffer();
                if (this.loadJobs.get(id) !== job) return;
                const buffer = await ctx.decodeAudioData(raw);
                if (!(buffer?.duration > 0) || !Number.isFinite(buffer.duration)) throw new Error('音源の長さが不正です');
                this._finishLoad(id, job, buffer);
            } catch (error) {
                this._finishLoad(id, job, null, error);
            }
        };
        load();
    },

    _finishLoad(id, job, buffer, error = null) {
        // タイムアウト・終了後に古い非同期処理が完了しても無視する。
        if (this.loadJobs.get(id) !== job) return;
        clearTimeout(job.timer);
        this.loadJobs.delete(id);
        // バックグラウンド等でタイマーの実行が遅れても期限は厳守する。
        if (Date.now() - job.startedAt >= this.LOAD_TIMEOUT_MS) {
            job.controller?.abort();
            buffer = null;
            error = new Error('読み込みタイムアウト');
        }
        if (buffer && this.ctx.state !== 'closed') {
            this.buffers.set(id, buffer);
            this.loadStates.set(id, 'ready');
        } else {
            this.loadStates.set(id, 'failed');
            if (error) console.warn('サウンドの読み込みに失敗しました: ' + id, error);
        }

        // 全音源を待たず、この音源の完了時点で再生キューを進める。
        this._drain();
        this._pumpLoads();
    },

    _cancelLoads() {
        for (const id of this.loadQueue) this.loadStates.set(id, 'failed');
        this.loadQueue = [];
        for (const [id, job] of this.loadJobs) {
            this.loadStates.set(id, 'failed');
            clearTimeout(job.timer);
            job.controller?.abort();
        }
        this.loadJobs.clear();
        this._resolvePreloadIfDone();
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
            this._scheduleQueueExpiry();
            this._cancelLoads();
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
            if (this.pendingPreview?.waitingForUnlock) this.pendingPreview = null;
        }
        this._publishAudioState();
        this._drain();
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

    // 試聴は最新の要求のみ保持。再生可能になってから割り込む。
    playPreview(key, customVolume = null) {
        if (!this._canRequest(key)) return false;
        const waitingForUnlock = !this.isAudioUnlocked;
        if (waitingForUnlock && !this.unlockPromise) return false;
        const item = { type: 'preview', key, customVolume, requestedAt: Date.now(), waitingForUnlock };
        this._pruneExpired();

        if (waitingForUnlock || !this._hasSound(key)) {
            this.pendingPreview = item;
            this._drain();
            this.preload();
            return true;
        }

        this.pendingPreview = null;
        this._stopActive();
        const started = this._start(item);
        if (!started) this._drain();
        else this._scheduleQueueExpiry();
        return started;
    },

    getDurationMs(key) {
        return (this.buffers.get(key)?.duration || 0) * 1000;
    },

    _canRequest(key) {
        if (!this.ctx || this.ctx.state === 'closed') return false;
        const state = this.getLoadState(key);
        return state !== null && state !== 'failed';
    },

    _hasSound(key) {
        return this._canRequest(key) && this.getDurationMs(key) > 0;
    },

    _waitLimit(item) {
        return item.type === 'preview' ? this.PREVIEW_MAX_WAIT_MS : this.MAX_WAIT_MS[item.type];
    },

    _expired(item, now = Date.now()) {
        return now - item.requestedAt >= this._waitLimit(item);
    },

    _pruneExpired(now = Date.now()) {
        this.queue = this.queue.filter(item => !this._expired(item, now) && this._canRequest(item.key));
        if (this.pendingPreview && (this._expired(this.pendingPreview, now) || !this._canRequest(this.pendingPreview.key))) {
            this.pendingPreview = null;
        }
    },

    // 読み込みが止まっていても期限切れを放置しない。最も近い期限にだけタイマーを設定。
    _scheduleQueueExpiry() {
        clearTimeout(this.queueExpiryTimer);
        this.queueExpiryTimer = null;
        const items = this.pendingPreview ? [...this.queue, this.pendingPreview] : this.queue;
        if (!items.length) return;
        const deadline = Math.min(...items.map(item => item.requestedAt + this._waitLimit(item)));
        this.queueExpiryTimer = setTimeout(() => {
            this.queueExpiryTimer = null;
            this._drain();
        }, Math.max(0, deadline - Date.now()));
    },

    _remainingMs() {
        if (!this.active) return 0;
        const elapsedMs = (this.ctx.currentTime - this.active.startedAt) * 1000;
        return Math.max(0, this.active.durationMs - Math.max(0, elapsedMs));
    },

    _request(key, type, interactive) {
        if (!this._canRequest(key)) return false;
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
        // 未読込の長さは不明なので0として下限を見積もり、実際の期限でも判定する。
        // 待機中の試聴があれば、先に鳴る予定の音として見積もる。
        const previewMs = this.pendingPreview ? this.getDurationMs(this.pendingPreview.key) : 0;
        if (waitMs + previewMs >= this.MAX_WAIT_MS[type]) return false;

        this.queue.splice(index, 0, { type, key, requestedAt: now, waitingForUnlock });
        this._drain();
        if (!this._hasSound(key)) this.preload();
        return true;
    },

    // 読み込み完了・解除・再生終了・期限切れのイベントでキューを進める。
    _drain() {
        try {
            this._pruneExpired();
            if (!this.isAudioUnlocked) return;
            for (const item of this.queue) item.waitingForUnlock = false;

            // 試聴は音源が準備できた時だけ割り込む。待機中は通常再生を妨げない。
            if (this.pendingPreview) {
                this.pendingPreview.waitingForUnlock = false;
                if (this._hasSound(this.pendingPreview.key)) {
                    const item = this.pendingPreview;
                    this.pendingPreview = null;
                    this._stopActive();
                    if (this._start(item)) return;
                }
            }

            if (this.active) return;
            while (this.queue.length && this.isAudioUnlocked) {
                const item = this.queue[0];
                if (this._expired(item) || !this._canRequest(item.key)) {
                    this.queue.shift();
                    continue;
                }
                // キューの順序を保つ。読み込み完了または期限切れを待つ。
                if (!this._hasSound(item.key)) return;
                this.queue.shift();
                if (this._start(item)) return;
            }
        } finally {
            this._scheduleQueueExpiry();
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
