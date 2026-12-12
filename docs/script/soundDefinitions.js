/* サウンドのID・表示名・ファイルパスを一元管理する。 */
const SoundDefinitions = Object.freeze(Object.fromEntries(
    ['piano', 'game'].flatMap(category =>
        [1, 2, 3, 4].map(number => {
            const id = category + number;
            return [id, Object.freeze({
                name: (category === 'piano' ? 'ピアノ' : 'ゲーム') + number,
                path: './sounds/' + id + '.wav'
            })];
        })
    )
));

const SoundSettings = {
    defaults: Object.freeze({
        // CSSのスマホ幅（600px以下）と一致させ、読み込み時に一度だけ決定する。
        showToast: typeof window === 'undefined' || (typeof window.matchMedia === 'function'
            ? !window.matchMedia('(max-width: 600px)').matches
            : !(window.innerWidth <= 600)),
        startNotify: true,
        startSound: 'game1',
        endNotify: true,
        endSound: 'game2',
        volume: 0.5,
        completeEffect: true,
        fullCompleteEffect: true,
        completeSound: true,
        completeSoundType: 'game3',
        fullCompleteSound: true,
        fullCompleteSoundType: 'game4'
    }),

    legacyIds: Object.freeze({
        beep: 'game1',
        melody: 'game2',
        levelUp: 'game3',
        fanfare: 'game4',
        piano: 'piano1',
        calm: 'piano2',
        clear: 'piano4',
        chime: 'game1' // 廃止されたチャイムの代替
    }),

    resolveId(id, fallback, allowNone = false) {
        if (allowNone && id === 'none') return id;
        if (Object.prototype.hasOwnProperty.call(SoundDefinitions, id)) return id;
        if (Object.prototype.hasOwnProperty.call(this.legacyIds, id)) return this.legacyIds[id];
        return fallback;
    },

    normalize(saved) {
        const config = { ...this.defaults, ...(saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}) };
        if (typeof config.showToast !== 'boolean') config.showToast = this.defaults.showToast;
        for (const key of ['startSound', 'endSound', 'completeSoundType', 'fullCompleteSoundType']) {
            config[key] = this.resolveId(config[key], this.defaults[key], key === 'startSound' || key === 'endSound');
        }
        return config;
    },

    load() {
        let raw = null;
        let saved = null;
        let readSucceeded = false;
        try {
            raw = localStorage.getItem('notifyConfig');
            readSucceeded = true;
            if (raw !== null) saved = JSON.parse(raw);
        } catch (error) {
            console.warn('通知設定の読み込みに失敗しました。', error);
        }
        const config = this.normalize(saved);
        // 初回も初期値を保存し、再起動や画面幅の変更で設定が変わらないようにする。
        // 既存設定に新項目がなければ補間する。読み込み失敗時は上書きしない。
        if (readSucceeded && (raw === null || (saved && typeof saved === 'object' && !Array.isArray(saved) &&
            JSON.stringify(saved) !== JSON.stringify(config)))) {
            try { localStorage.setItem('notifyConfig', JSON.stringify(config)); }
            catch (error) { console.warn('通知設定の移行結果を保存できませんでした。', error); }
        }
        return config;
    }
};
