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
        startNotify: true,
        startSound: 'piano1',
        endNotify: true,
        endSound: 'game1',
        volume: 0.5,
        completeEffect: true,
        fullCompleteEffect: true,
        completeSound: true,
        completeSoundType: 'game2',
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
        for (const key of ['startSound', 'endSound', 'completeSoundType', 'fullCompleteSoundType']) {
            config[key] = this.resolveId(config[key], this.defaults[key], key === 'startSound' || key === 'endSound');
        }
        return config;
    },

    load() {
        let raw = null;
        let saved = null;
        try {
            raw = localStorage.getItem('notifyConfig');
            if (raw !== null) saved = JSON.parse(raw);
        } catch (error) {
            console.warn('通知設定の読み込みに失敗しました。', error);
        }
        const config = this.normalize(saved);
        // 保存済みのデータのみ移行。初回起動時は保存を強制しない。
        if (saved && typeof saved === 'object' && !Array.isArray(saved) &&
            JSON.stringify(saved) !== JSON.stringify(config)) {
            try { localStorage.setItem('notifyConfig', JSON.stringify(config)); }
            catch (error) { console.warn('通知設定の移行結果を保存できませんでした。', error); }
        }
        return config;
    }
};
