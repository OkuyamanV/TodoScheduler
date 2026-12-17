/* ============================
   ToastManager: トーストの表示・消去・レイアウト管理
   通知条件・通知履歴・通知音は呼び出し元が担当する
   ============================ */
const ToastManager = {
    entries: new Set(),
    initialized: false,
    resizeDelay: 1500,
    exitFallback: 500,
    resizeTimer: null,
    activePointers: new Set(),
    pointerType: '',
    nextSuffix: 0,

    get container() {
        return document.getElementById('toast-container');
    },

    get count() {
        return this.entries.size;
    },

    countFor(group) {
        return [...this.entries].filter(entry => entry.group === group).length;
    },

    has(id, group = "default", { includeExiting = true } = {}) {
        return [...this.entries].some(entry => entry.id === id && entry.group === group &&
            (includeExiting || !entry.exiting));
    },

    init() {
        if (this.initialized) return;
        this.initialized = true;

        // マウスのホバーとタッチ操作を区別する（タッチ後の擬似ホバーは無視）
        const trackType = event => { this.pointerType = event.pointerType; };
        document.addEventListener('pointerover', trackType, true);
        document.addEventListener('pointermove', trackType, true);
        document.addEventListener('pointerdown', event => {
            trackType(event);
            if (this.container?.contains(event.target)) {
                this.activePointers.add(event.pointerId);
                this.cancelResize();
            }
        }, true);

        const release = event => {
            if (this.activePointers.delete(event.pointerId)) this.scheduleResize();
        };
        document.addEventListener('pointerup', release, true);
        document.addEventListener('pointercancel', release, true);
        window.addEventListener('blur', () => {
            this.activePointers.clear();
            this.pointerType = '';
            this.scheduleResize();
        });
        window.addEventListener('resize', () => {
            // CSS の最大幅は即時に作用し、自然幅の再計算は操作終了後に行う
            this.scheduleResize();
        });
    },

    show({ id, title, message, group = "default", variant = "default", action = null, buttonAction = null, buttonActions = [], onDismiss, onRemoved }) {
        const container = this.container;
        if (!container) return null;
        this.init();
        // 既存の1ボタンAPIを維持し、複数の導線も同じ排他消去処理で扱う。
        const actionButtons = buttonAction ? [buttonAction] : buttonActions;
        const hasButtons = actionButtons.length > 0;

        const toast = document.createElement('div');
        // 同じ論理IDのシステム通知などが並んでも DOM ID は重複させない
        toast.id = 'toast-' + id;
        while (document.getElementById(toast.id)) {
            toast.id = 'toast-' + id + '-' + (++this.nextSuffix);
        }
        toast.className = 'toast-item';
        if (variant === 'warning') toast.classList.add('toast-warning');
        if (variant === 'attention') toast.classList.add('toast-attention');
        // ボタン付きの場合はネイティブボタンを使い、操作要素の入れ子を避ける。
        toast.setAttribute('role', hasButtons ? 'group' : 'button');
        if (!hasButtons) toast.setAttribute('tabindex', '0');
        toast.setAttribute('aria-label', title + '：' + message + (hasButtons ? '' : '（' + (action ? action.label : '閉じる') + '）'));

        const header = document.createElement('div');
        header.className = 'toast-header';
        const heading = document.createElement('strong');
        heading.textContent = title;
        header.appendChild(heading);
        // カード全体で行うアクション（音声解除）には閉じるボタンを付けない。
        let closeButton = null;
        if (!action || hasButtons) {
            const cross = document.createElement(hasButtons ? 'button' : 'span');
            cross.className = 'toast-close';
            cross.textContent = '×';
            if (hasButtons) {
                cross.type = 'button';
                cross.setAttribute('aria-label', '閉じる');
                closeButton = cross;
            } else {
                cross.setAttribute('aria-hidden', 'true');
            }
            header.appendChild(cross);
        }
        const body = document.createElement('div');
        body.className = 'toast-message';
        body.textContent = message;
        toast.appendChild(header);
        toast.appendChild(body);

        const entry = { id, group, toast, onRemoved, buttons: [], exiting: false, timer: null, finish: null };
        const activate = event => {
            if (entry.exiting || !this.entries.has(entry)) return;
            if (action && !hasButtons) action.onActivate(event);
            else if (onDismiss) onDismiss(toast);
            else this.remove(id, { toast, group });
        };
        toast.onclick = activate;
        if (hasButtons) {
            closeButton.onclick = event => {
                event.stopPropagation();
                activate(event);
            };
            entry.buttons.push(closeButton);
            const actions = document.createElement('div');
            actions.className = 'toast-actions';
            for (const buttonAction of actionButtons) {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'toast-action';
                button.textContent = buttonAction.label;
                button.onclick = event => {
                    event.stopPropagation();
                    if (this.remove(id, { toast, group })) buttonAction.onActivate(event);
                };
                entry.buttons.push(button);
                actions.appendChild(button);
            }
            toast.appendChild(actions);
        } else {
            toast.addEventListener('keydown', event => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                if (!event.repeat) activate(event);
            });
        }

        this.entries.add(entry);
        container.appendChild(toast);

        // 新着は必要な場合のみ拡張。押下中の幅変更は延期。
        if (!this.activePointers.size) this.updateWidth(false);
        this.scheduleResize();
        return toast;
    },

    remove(id, { immediate = false, toast = null, group = "default" } = {}) {
        const entry = [...this.entries].find(item => item.id === id && item.group === group && (!toast || item.toast === toast));
        if (!entry) return false;
        if (immediate) {
            this.finishRemoval(entry);
            return true;
        }
        if (entry.exiting) return false;

        entry.exiting = true;
        entry.toast.classList.add('exit');
        // フェード中もクリック判定を残し、二重消去・背面へのクリック抜けを防ぐ
        entry.toast.setAttribute('aria-disabled', 'true');
        entry.buttons.forEach(button => { button.disabled = true; });
        entry.finish = event => {
            if (event.target === entry.toast && event.animationName === 'toastFadeOut') {
                this.finishRemoval(entry);
            }
        };
        entry.toast.addEventListener('animationend', entry.finish);
        entry.timer = setTimeout(() => this.finishRemoval(entry), this.exitFallback);
        return true;
    },

    removeWhere(predicate, group = "default") {
        for (const entry of [...this.entries]) {
            if (entry.group === group && predicate(entry.id)) this.finishRemoval(entry);
        }
    },

    finishRemoval(entry) {
        // animationend と保険タイマーの両方が発火しても、後処理は一度だけ
        if (!this.entries.delete(entry)) return;
        clearTimeout(entry.timer);
        if (entry.finish) entry.toast.removeEventListener('animationend', entry.finish);
        entry.toast.remove();
        this.scheduleResize();
        entry.onRemoved?.();
    },

    // --------------------------------------------------------
    // 横幅の管理：表示中の共通幅と自然幅を分ける
    // --------------------------------------------------------
    cancelResize() {
        if (this.resizeTimer !== null) clearTimeout(this.resizeTimer);
        this.resizeTimer = null;
    },

    scheduleResize() {
        this.cancelResize();
        const container = this.container;
        if (!container) return;
        if (!this.count) {
            container.style.width = '';
            return;
        }

        this.resizeTimer = setTimeout(() => {
            this.resizeTimer = null;
            if (this.isInteracting()) {
                // ホバー中や長押し中に縮まないよう、操作終了を待つ
                this.scheduleResize();
                return;
            }
            this.updateWidth(true);
        }, this.resizeDelay);
    },

    isInteracting() {
        const hover = (this.pointerType === 'mouse' || this.pointerType === 'pen') &&
            this.container?.matches(':hover');
        return this.activePointers.size > 0 || hover ||
            [...this.entries].some(entry => entry.exiting);
    },

    updateWidth(allowShrink) {
        const container = this.container;
        if (!container || !this.count) return;

        // 同じレイアウト計算内で自然幅を測り、描画前に確定幅を戻す。
        // CSS の max-width が画面幅に応じた上限を適用する。
        const oldWidth = container.offsetWidth;
        container.style.width = 'max-content';
        const naturalWidth = container.offsetWidth;
        const width = allowShrink ? naturalWidth : Math.max(oldWidth, naturalWidth);
        container.style.width = width + 'px';
    }
};
