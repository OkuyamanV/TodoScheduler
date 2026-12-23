/* 色彩設定は配色モードと用途別のプリセットIDを保存する。実際の色は base.css で定義。 */
const ColorSettings = {
    palettes: Object.freeze({
        main: Object.freeze({ blue: '青', pink: 'ピンク', purple: '紫', green: '緑', yellow: '黄色' }),
        complete: Object.freeze({ 'light-blue': '水色', 'light-pink': '薄ピンク', 'light-purple': '薄紫', lime: '黄緑', 'light-yellow': '薄黄色' }),
        warning: Object.freeze({ red: '赤', gray: 'グレー', yellow: '黄色', beige: '薄茶', purple: '紫' })
    }),
    modes: Object.freeze(['light', 'dark', 'system']),
    defaults: Object.freeze({ main: 'blue', complete: 'light-blue', warning: 'red', mode: 'light' }),
    systemPreference: null,
    previewConfig: null,

    isMode(mode) {
        return this.modes.includes(mode);
    },

    isId(role, id) {
        return Object.hasOwn(this.palettes, role) && typeof id === 'string' &&
            Object.hasOwn(this.palettes[role], id);
    },

    normalize(value) {
        const colors = Object.fromEntries(Object.keys(this.palettes).map(role =>
            [role, this.isId(role, value?.[role]) ? value[role] : this.defaults[role]]));
        return { ...colors, mode: this.isMode(value?.mode) ? value.mode : this.defaults.mode };
    },

    load() {
        try {
            return this.normalize(JSON.parse(localStorage.getItem('colorConfig')));
        } catch {
            return this.normalize();
        }
    },

    // OS追従の判定は保存値とは分離する。リスナーは起動時に一度だけ登録。
    getSystemPreference() {
        if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null;
        return this.systemPreference ?? window.matchMedia('(prefers-color-scheme: dark)');
    },

    watchSystemMode() {
        if (this.systemPreference) return;
        this.systemPreference = this.getSystemPreference();
        if (!this.systemPreference) return;
        const onChange = () => {
            // 設定を開いている間は、保存値ではなくプレビュー中のモードに従う。
            const config = this.previewConfig ?? TodoStore.colorConfig;
            if (config.mode === 'system') this.apply(config);
            // 設定画面のプレビュー色はブラウザUIに反映しない。閉じる時に最新のOS設定で同期。
            if (!this.previewConfig && config.mode === 'system') this.syncBrowserThemeColor();
        };
        if (typeof this.systemPreference.addEventListener === 'function') {
            this.systemPreference.addEventListener('change', onChange);
        } else {
            this.systemPreference.addListener?.(onChange);
        }
    },

    // 保存データには触れず、表示だけを変更する。
    preview(value) {
        this.previewConfig = this.normalize(value);
        this.apply(this.previewConfig);
    },

    endPreview() {
        this.previewConfig = null;
        // 保存・破棄・インポートのいずれでも、その時点の確定値に戻す。
        this.apply(TodoStore.colorConfig);
        this.syncBrowserThemeColor();
    },

    // faviconとブラウザUI色は確定値に連動し、プレビューでは変更しない。
    applyCommitted(value) {
        this.apply(value);
        this.syncBrowserThemeColor();
        if (typeof document === 'undefined') return;
        const link = document.getElementById('app-favicon');
        if (!link) return;
        const { main } = this.normalize(value);
        const href = main === 'blue' ? 'images/favicon.png' : `images/favicon-${main}.png`;
        if (link.getAttribute('href') !== href) link.setAttribute('href', href);
    },

    // 設定ボタンと共通の色を使う。manifestやページの再読み込みは不要。
    syncBrowserThemeColor() {
        if (typeof document === 'undefined' || typeof window === 'undefined') return;
        const meta = document.getElementById('app-theme-color');
        if (!meta || typeof window.getComputedStyle !== 'function') return;
        const color = window.getComputedStyle(document.documentElement)
            .getPropertyValue('--primary-action-background').trim();
        if (color && meta.getAttribute('content') !== color) meta.setAttribute('content', color);
    },

    apply(value) {
        const config = this.normalize(value);
        if (typeof document === 'undefined') return;
        const root = document.documentElement;
        const mode = config.mode === 'system'
            ? (this.getSystemPreference()?.matches ? 'dark' : 'light')
            : config.mode;
        root?.setAttribute?.('data-color-mode', mode);
        for (const role of Object.keys(this.palettes)) {
            root?.setAttribute?.(`data-theme-${role}`, config[role]);
        }
    }
};
