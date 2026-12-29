/* セットと曲の表示名・安定した音源IDを一元管理する。保存値は従来通り曲IDのみ。 */
const SoundCategories = Object.freeze([
    ['piano', 'オリジナル・ピアノ', [
        ['piano1', '朝のはじまり'], ['piano2', 'ひとときの休息'],
        ['piano3', '実りのよろこび'], ['piano4', '勇気の行進']
    ]],
    ['game', 'オリジナル・ゲーム風', [
        ['game1', 'お知らせ'], ['game2', '発見'],
        ['game3', 'クリア'], ['game4', 'ファンファーレ']
    ]],
    ['everyday', '暮らしのメロディ', [
        ['everyday1', 'ウェストミンスターの鐘'], ['everyday2', '蛍の光'],
        ['everyday3', 'アマリリス'], ['everyday4', '人形の夢と目覚め']
    ]],
    ['classic', 'クラシック', [
        ['classic1', 'メヌエットト長調'], ['classic2', '主よ人の望みの喜びよ'],
        ['classic3', 'ピアノソナタ K.545 第1楽章'], ['classic4', '楽しき農夫']
    ]],
    ['japan', '和の名曲', [
        ['japan1', '春の海'], ['japan2', 'さくらさくら'],
        ['japan3', 'お江戸日本橋'], ['japan4', '金毘羅船々']
    ]]
].map(([id, name, tracks]) => Object.freeze({
    id, name,
    tracks: Object.freeze(tracks.map(([id, name]) => Object.freeze({ id, name })))
})));

const SoundDefinitions = Object.freeze(Object.fromEntries(
    SoundCategories.flatMap(category => category.tracks.map(track => [
        track.id, Object.freeze({
            name: track.name,
            category: category.id,
            path: './sounds/' + track.id + '.wav'
        })
    ]))
));

const SoundCatalog = {
    // optgroupは共通選択UIの2階層を表す。個別通知の継承は種類に属さない直接選択肢。
    optionsHtml(includeDefault = false) {
        const groups = SoundCategories.map(category =>
            `<optgroup label="${category.name}" data-category="${category.id}">` +
            category.tracks.map(track => `<option value="${track.id}">${track.name}</option>`).join('') +
            '</optgroup>'
        ).join('');
        return (includeDefault ? '<option value="default">デフォルト</option>' : '') + groups;
    }
};

const SoundSettings = {
    defaults: Object.freeze({
        // CSSのスマホ幅（600px以下）と一致させ、読み込み時に一度だけ決定する。
        showToast: typeof window === 'undefined' || (typeof window.matchMedia === 'function'
            ? !window.matchMedia('(max-width: 600px)').matches
            : !(window.innerWidth <= 600)),
        startNotify: true,
        startInApp: true,
        startSoundEnabled: true,
        startSound: 'game1',
        endNotify: true,
        endInApp: true,
        endSoundEnabled: true,
        endSound: 'game2',
        volume: 0.5,
        ...EffectSettings.defaults,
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
        for (const event of ['start', 'end']) {
            for (const suffix of ['Notify', 'InApp', 'SoundEnabled']) {
                const key = event + suffix;
                if (typeof config[key] !== 'boolean') config[key] = this.defaults[key];
            }
            // 旧「音なし」は通知方法のサウンドOFFへ移す。音源は選択可能な初期値を保持。
            if (config[event + 'Sound'] === 'none') config[event + 'SoundEnabled'] = false;
        }
        for (const key of ['startSound', 'endSound', 'completeSoundType', 'fullCompleteSoundType']) {
            config[key] = this.resolveId(config[key], this.defaults[key]);
        }
        // 新しいIDがない場合は旧ON/OFFを、ONなら従来のエフェクトへ、OFFならなしへ移行。
        Object.assign(config, EffectSettings.normalize(saved));
        delete config.completeEffect;
        delete config.fullCompleteEffect;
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


/* 通知手段と音源の継承を独立して管理する。フォームや通知判定から共用。 */
const NotificationSettings = {
    events: ['start', 'end'],

    globalMethods(config, event) {
        const enabled = config[event + 'Notify'] !== false;
        return {
            inApp: enabled && config[event + 'InApp'] !== false,
            sound: enabled && config[event + 'SoundEnabled'] !== false && config[event + 'Sound'] !== 'none'
        };
    },

    normalize(value, config = SoundSettings.defaults) {
        const result = { useDefault: true };
        for (const event of this.events) {
            const entry = value?.[event];
            let methods = null;
            let inheritMethods = true;
            let sound = 'default';
            if (entry && typeof entry === 'object') {
                if (entry.methods && typeof entry.methods === 'object') {
                    methods = { inApp: entry.methods.inApp === true, sound: entry.methods.sound === true };
                }
                inheritMethods = entry.inheritMethods !== false || !methods;
                sound = SoundSettings.resolveId(entry.sound, 'default');
            } else if (['all', 'start', 'end', 'none'].includes(value)) {
                // 旧個別指定は全体ON/OFFを無視し、通知音「なし」だけは尊重していた。
                const enabled = value === 'all' || value === event;
                methods = {
                    inApp: enabled,
                    sound: enabled && config[event + 'SoundEnabled'] !== false && config[event + 'Sound'] !== 'none'
                };
                inheritMethods = false;
            }
            result[event] = { inheritMethods, methods, sound };
        }
        if (value && typeof value === 'object') result.useDefault = value.useDefault !== false;
        else if (['all', 'start', 'end', 'none'].includes(value)) result.useDefault = false;
        return result;
    },

    resolve(value, config, event) {
        const override = this.normalize(value, config);
        const entry = override[event];
        const methods = override.useDefault || entry.inheritMethods
            ? this.globalMethods(config, event) : entry.methods;
        const sound = override.useDefault || entry.sound === 'default'
            ? SoundSettings.resolveId(config[event + 'Sound'], SoundSettings.defaults[event + 'Sound'])
            : entry.sound;
        return { ...methods, soundId: sound };
    },

    equal(a, b, config = SoundSettings.defaults) {
        return JSON.stringify(this.normalize(a, config)) === JSON.stringify(this.normalize(b, config));
    }
};
