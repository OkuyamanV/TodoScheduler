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
    collapsed: false,
    collapsedScroll: null,
    bottomTolerance: 8,

    get routinePanel() { return document.getElementById('toast-routine-panel'); },
    get routineList() { return document.getElementById('toast-routine-list'); },
    get priorityList() { return document.getElementById('toast-priority-list'); },
    get toggleButton() { return document.getElementById('toast-toggle'); },
    get newestButton() { return document.getElementById('toast-newest'); },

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

        this.toggleButton.addEventListener('click', () => this.toggleRoutine());
        this.newestButton.addEventListener('click', () => {
            this.scrollToBottom(this.routineList);
            this.refreshScrollState();
        });
        for (const list of [this.routineList, this.priorityList]) {
            list.addEventListener('scroll', () => this.refreshScrollState(), { passive: true });
        }
        // スクロールや展開だけで新着を解除しない。操作前に見えていたカードだけ対象。
        document.addEventListener('click', event => this.clearVisibleHighlights(event), true);
        document.addEventListener('keydown', event => {
            if (event.repeat || ['Shift', 'Control', 'Alt', 'Meta', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
                'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) return;
            this.clearVisibleHighlights(event);
        }, true);
        document.addEventListener('visibilitychange', () => this.refreshScrollState());
        // アドレスバーの開閉などで動的ビューポートが変わる場合も表示範囲を再評価する。
        if (typeof ResizeObserver !== 'undefined') {
            const observer = new ResizeObserver(() => this.refreshScrollState());
            observer.observe(this.routineList);
            observer.observe(this.priorityList);
        }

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
            this.refreshScrollState();
            this.scheduleResize();
        });
    },

    show({ id, title, message, group = "default", variant = "default", action = null, buttonAction = null, buttonActions = [], highlightNew = false, onDismiss, onRemoved }) {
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

        const routine = group === 'todo-notification' && id !== 'system' && variant === 'default' && !action && !hasButtons;
        const entry = { id, group, toast, routine, highlighted: routine && highlightNew,
            onRemoved, buttons: [], exiting: false, timer: null, finish: null };
        if (entry.highlighted) toast.classList.add('toast-new');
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

        const scroll = this.captureScroll();
        this.entries.add(entry);
        (routine ? this.routineList : this.priorityList).appendChild(toast);
        this.refreshLayout();
        // 重要案内の新着は独立領域の末尾へ。通常通知を読んでいる位置は維持する。
        if (!routine && !this.activePointers.size) scroll[1].bottom = true;

        // 新着は必要な場合のみ拡張。押下中の幅変更は延期。
        if (!this.activePointers.size) this.updateWidth(false);
        this.restoreScroll(scroll);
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
        entry.highlighted = false;
        entry.toast.classList.remove('toast-new');
        this.refreshScrollState();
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
        if (!this.entries.has(entry)) return;
        const scroll = this.captureScroll();
        this.entries.delete(entry);
        clearTimeout(entry.timer);
        if (entry.finish) entry.toast.removeEventListener('animationend', entry.finish);
        entry.toast.remove();
        this.refreshLayout();
        this.restoreScroll(scroll);
        this.scheduleResize();
        entry.onRemoved?.();
    },

    // --------------------------------------------------------
    // 表示領域：通常通知と重要な案内を独立させ、通知履歴には触れない
    // --------------------------------------------------------
    isAtBottom(list) {
        return list.scrollHeight - list.clientHeight - list.scrollTop <= this.bottomTolerance;
    },

    scrollToBottom(list) {
        list.scrollTop = list.scrollHeight;
    },

    captureScroll() {
        return [this.routineList, this.priorityList].map(list => {
            if (list.hidden || (list === this.routineList && this.routinePanel.hidden)) return { list, bottom: true, top: 0 };
            // 上のカードが消えても、読んでいるカードをできる限り同じ位置に保つ。
            const top = list.getBoundingClientRect().top;
            const anchor = [...list.children].find(card => card.getBoundingClientRect().bottom > top);
            return { list, bottom: this.isAtBottom(list), top: list.scrollTop, anchor,
                offset: anchor ? anchor.getBoundingClientRect().top - top : 0 };
        });
    },

    restoreScroll(states) {
        for (const { list, bottom, top, anchor, offset } of states) {
            if (list.hidden || (list === this.routineList && this.routinePanel.hidden)) continue;
            if (bottom && !this.activePointers.size) {
                this.scrollToBottom(list);
            } else if (anchor && list.contains(anchor)) {
                list.scrollTop += anchor.getBoundingClientRect().top - list.getBoundingClientRect().top - offset;
            } else {
                list.scrollTop = top;
            }
        }
        this.refreshScrollState();
    },

    refreshLayout() {
        const routineCount = [...this.entries].filter(entry => entry.routine).length;
        this.routinePanel.hidden = routineCount === 0;
        this.priorityList.hidden = this.count === routineCount;
        if (!routineCount) {
            this.collapsed = false;
            this.collapsedScroll = null;
        }
        this.routineList.hidden = this.collapsed;
        this.toggleButton.textContent = this.collapsed
            ? `未確認の通知が${routineCount}件あります ▴`
            : `通知 ${routineCount}件 ▾`;
        this.toggleButton.setAttribute('aria-expanded', String(!this.collapsed));
        this.refreshScrollState();
    },

    toggleRoutine() {
        if (this.routinePanel.hidden) return;
        const states = this.captureScroll();
        if (!this.collapsed) {
            this.collapsedScroll = states[0];
            this.collapsed = true;
        } else {
            this.collapsed = false;
            states[0] = this.collapsedScroll ?? states[0];
            this.collapsedScroll = null;
        }
        this.refreshLayout();
        if (!this.collapsed && !this.activePointers.size) this.updateWidth(false);
        this.restoreScroll(states);
        this.scheduleResize();
    },

    // ハイライトは表示中かつ先頭部分が見える場合にのみ解除する。
    isHeadingVisible(rect, bounds) {
        return rect.top >= bounds.top - 1 &&
            rect.top + Math.min(rect.height, 40, bounds.height) <= bounds.bottom + 1 &&
            rect.height > 0;
    },

    isVisible(entry, bounds) {
        const rect = entry.toast.getBoundingClientRect();
        // 出現アニメーションで横方向に画面外にいる間も解除しない。
        return this.isHeadingVisible(rect, bounds) &&
            rect.left + Math.min(rect.width, bounds.width, 80) <= bounds.right + 1;
    },

    clearVisibleHighlights(event) {
        if (event.isTrusted === false || document.hidden || this.collapsed || this.routinePanel.hidden ||
            this.toggleButton.contains(event.target) || this.newestButton.contains(event.target)) return;
        const bounds = this.routineList.getBoundingClientRect();
        if (!bounds.height) return;
        for (const entry of this.entries) {
            if (entry.highlighted && !entry.exiting && this.isVisible(entry, bounds)) {
                entry.highlighted = false;
                entry.toast.classList.remove('toast-new');
            }
        }
        this.refreshScrollState();
    },

    refreshScrollState() {
        for (const list of [this.routineList, this.priorityList]) {
            const scrollable = !list.hidden && list.clientHeight > 0 && list.scrollHeight > list.clientHeight + 1;
            list.classList.toggle('is-scrollable', scrollable);
            list.tabIndex = scrollable ? 0 : -1;
        }
        const bounds = this.routineList.getBoundingClientRect();
        const below = this.collapsed || !bounds.height ? 0 : [...this.entries].filter(entry => {
            if (!entry.highlighted || entry.exiting) return false;
            const rect = entry.toast.getBoundingClientRect();
            return rect.top >= bounds.top && !this.isHeadingVisible(rect, bounds);
        }).length;
        this.newestButton.hidden = below === 0;
        if (below) this.newestButton.textContent = `新着通知 ${below}件 ↓`;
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
            const scroll = this.captureScroll();
            this.updateWidth(true);
            this.restoreScroll(scroll);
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
