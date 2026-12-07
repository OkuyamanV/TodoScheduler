/* ============================
   ModalManager: モーダル共通制御
   開閉・重なり順・操作制限・背面スクロールを一元管理する
   ============================ */
const ModalManager = {
    stack: [],
    scrollState: null,
    backgroundInertStates: new Map(),
    baseZIndex: 1000,

    // --------------------------------------------------------
    // 1. 開閉処理
    // --------------------------------------------------------
    open(id) {
        const modal = document.getElementById(id);
        if (!modal || !modal.classList.contains('modal-overlay')) return false;

        // 同じモーダルの重複登録を防ぐ（最前面なら既に表示済み）
        const existingIndex = this.stack.findIndex(entry => entry.modal === modal);
        if (existingIndex !== -1) return existingIndex === this.stack.length - 1;

        const returnFocus = document.activeElement;

        // 最初のモーダルを表示する前のスクロール位置を保存する
        if (this.stack.length === 0) {
            this.lockBackground();
            this.setBackgroundInert(true);
        }

        modal.style.display = 'flex';
        this.stack.push({ modal, returnFocus });
        this.syncLayers();

        // フォーム初期化・入力欄へのフォーカスは各モーダルで行う
        modal.setAttribute('tabindex', '-1');
        modal.focus({ preventScroll: true });
        return true;
    },

    close(id) {
        const index = this.stack.findIndex(entry => entry.modal.id === id);
        if (index === -1) return false;

        const wasTop = index === this.stack.length - 1;
        const [entry] = this.stack.splice(index, 1);
        const { modal, returnFocus } = entry;

        modal.style.display = 'none';
        modal.style.removeProperty('z-index');
        modal.inert = false;
        modal.removeAttribute('aria-modal');

        // 背面から閉じた場合、後続モーダルのフォーカス復帰先も更新する
        this.stack.forEach(other => {
            if (other.returnFocus && modal.contains(other.returnFocus)) {
                other.returnFocus = returnFocus;
            }
        });

        this.syncLayers();

        if (this.stack.length === 0) {
            this.setBackgroundInert(false);
            this.unlockBackground();
        }

        if (wasTop) {
            const top = this.getTopModal();
            if (returnFocus?.isConnected &&
                (!top || top.contains(returnFocus)) &&
                !returnFocus.closest('[inert]')) {
                returnFocus.focus({ preventScroll: true });
            } else if (top) {
                top.focus({ preventScroll: true });
            }
        }
        return true;
    },

    // --------------------------------------------------------
    // 2. 表示順・操作状態
    // --------------------------------------------------------
    getTopModal() {
        return this.stack[this.stack.length - 1]?.modal ?? null;
    },

    isOpen(id) {
        return this.stack.some(entry => entry.modal.id === id);
    },

    syncLayers() {
        const top = this.getTopModal();
        this.stack.forEach(({ modal }, index) => {
            // 上の暗幕が下のモーダルを自然に暗くする
            modal.style.zIndex = String(this.baseZIndex + index);
            modal.inert = modal !== top;

            // モーダルの名前を既存の見出しから取得する
            const title = modal.querySelector('.modal-header h3');
            if (title) {
                if (!title.id) title.id = modal.id + '-title';
                modal.setAttribute('aria-labelledby', title.id);
            }
            modal.setAttribute('role', 'dialog');
            if (modal === top) {
                modal.setAttribute('aria-modal', 'true');
            } else {
                modal.removeAttribute('aria-modal');
            }
        });
    },

    setBackgroundInert(locked) {
        if (locked) {
            // モーダルは body の直下に配置されている。アプリ本体のみ無効化する。
            for (const element of document.body.children) {
                if (element.classList.contains('modal-overlay') || element.matches('script, style, link')) continue;
                this.backgroundInertStates.set(element, element.inert);
                element.inert = true;
            }
        } else {
            // 元から inert だった要素はその状態を維持する
            this.backgroundInertStates.forEach((wasInert, element) => {
                element.inert = wasInert;
            });
            this.backgroundInertStates.clear();
        }
    },

    // --------------------------------------------------------
    // 3. 背面スクロールのロック・解除（Step2の処理を維持）
    // --------------------------------------------------------
    lockBackground() {
        if (this.scrollState !== null) return;

        const root = document.documentElement;
        this.scrollState = {
            x: window.scrollX,
            y: window.scrollY
        };
        const scrollbarWidth = Math.max(0, window.innerWidth - root.clientWidth);
        root.style.setProperty('--modal-scroll-top', `${-this.scrollState.y}px`);
        root.style.setProperty('--modal-scroll-left', `${-this.scrollState.x}px`);
        root.style.setProperty('--modal-scrollbar-width', `${scrollbarWidth}px`);
        root.classList.add('modal-scroll-locked');
    },

    unlockBackground() {
        if (this.scrollState === null) return;

        const root = document.documentElement;
        const { x, y } = this.scrollState;
        this.scrollState = null;

        root.classList.remove('modal-scroll-locked');
        root.style.removeProperty('--modal-scroll-top');
        root.style.removeProperty('--modal-scroll-left');
        root.style.removeProperty('--modal-scrollbar-width');

        window.scrollTo({ left: x, top: y, behavior: 'instant' });
    }
};
