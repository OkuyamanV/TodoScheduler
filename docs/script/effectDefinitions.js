/* エフェクトのID・表示名・生成処理を一元管理する。選択肢は完了/完全完了で共通。 */
const EffectDefinitions = Object.freeze({
    none: Object.freeze({ name: 'なし', spawn: null }),
    powa: Object.freeze({ name: 'ふわふわ', spawn: (manager, preview) => manager.spawnFuwa(preview) }),
    confetti: Object.freeze({ name: '紙吹雪', spawn: (manager, preview) => manager.spawnConfetti(preview) }),
    sparkle: Object.freeze({ name: 'きらきら', spawn: (manager, preview) => manager.spawnSparkle(preview) }),
    petal: Object.freeze({ name: '花びら', spawn: (manager, preview) => manager.spawnPetals(preview) }),
    firework: Object.freeze({ name: '花火', spawn: (manager, preview) => manager.spawnFireworks(preview) })
});

const EffectSettings = {
    defaults: Object.freeze({ completeEffectType: 'powa', fullCompleteEffectType: 'confetti' }),

    isId(value) {
        return typeof value === 'string' && Object.hasOwn(EffectDefinitions, value);
    },

    // 旧ON/OFFのバックアップ・LocalStorageと新しいIDを同じ規則で解決する。
    // 不正値・欠落はnull。通常の読み込みは既定値へ、インポートは検証エラーへ。
    readType(config, key) {
        if (!config || typeof config !== 'object') return null;
        if (Object.hasOwn(config, key)) return this.isId(config[key]) ? config[key] : null;
        const legacyKey = key.replace(/Type$/, '');
        if (!Object.hasOwn(config, legacyKey) || typeof config[legacyKey] !== 'boolean') return null;
        return config[legacyKey] ? this.defaults[key] : 'none';
    },

    normalize(config) {
        return Object.fromEntries(Object.entries(this.defaults).map(([key, initial]) =>
            [key, this.readType(config, key) ?? initial]));
    }
};
