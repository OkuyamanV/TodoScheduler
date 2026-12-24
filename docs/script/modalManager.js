/* ============================
   ModalManager: モーダル共通制御
   開閉・重なり順・操作制限・背面スクロールを一元管理する
   ============================ */
const ModalManager = {
    stack: [],
    afterCloseCallbacks: [],
    scrollState: null,
    backgroundInertStates: new Map(),
    baseZIndex: 1000,
    initialized: false,
    backdropPress: null,
    backdropMoveLimit: 10, // CSS px：タップ時のごく小さな指の移動は許容

    // --------------------------------------------------------
    // 0. 共通イベントの登録（初回の open 時に一度だけ実行）
    // --------------------------------------------------------
    init() {
        if (this.initialized) return;
        this.initialized = true;

        document.addEventListener('pointerdown', event => this.onBackdropPointerDown(event), true);
        document.addEventListener('pointermove', event => this.onBackdropPointerMove(event), true);
        document.addEventListener('pointerup', event => this.onBackdropPointerUp(event), true);
        document.addEventListener('pointercancel', () => { this.backdropPress = null; }, true);
        document.addEventListener('click', event => this.onBackdropClick(event), true);
        document.addEventListener('keydown', event => this.onKeyDown(event));
    },

    // --------------------------------------------------------
    // 1. 開閉処理
    // --------------------------------------------------------
    open(id, { onClose = null } = {}) {
        const modal = document.getElementById(id);
        if (!modal || !modal.classList.contains('modal-overlay')) return false;

        // 同じモーダルの重複登録を防ぐ（最前面なら既に表示済み）
        const existingIndex = this.stack.findIndex(entry => entry.modal === modal);
        if (existingIndex !== -1) return existingIndex === this.stack.length - 1;

        this.init();
        ChoiceMenu.close(true);
        const returnFocus = document.activeElement;

        // 最初のモーダルを表示する前のスクロール位置を保存する
        if (this.stack.length === 0) {
            this.lockBackground();
            this.setBackgroundInert(true);
        }

        modal.style.display = 'flex';
        this.stack.push({ modal, returnFocus, onClose });
        this.syncLayers();
        ChoiceMenu.refresh();

        // フォーム初期化・入力欄へのフォーカスは各モーダルで行う
        modal.setAttribute('tabindex', '-1');
        modal.focus({ preventScroll: true });

        // 新しく開いたモーダルのみ、メインのスクロール領域を先頭に戻す。
        // 極端に高さが小さい場合は .modal-content 自体がスクロール領域になる。
        // 時刻ホイールなどの内部スクロールや、背面モーダルには触れない。
        const content = modal.querySelector('.modal-content');
        const body = modal.querySelector('.modal-body');
        if (content) content.scrollTop = 0;
        if (body) body.scrollTop = 0;
        return true;
    },

    // ユーザーからの閉じる要求。変更がある場合のみ確認する。
    requestClose(id = this.getTopModal()?.id) {
        const top = this.getTopModal();
        if (!top || top.id !== id) return false;

        const entry = this.stack[this.stack.length - 1];
        const confirmation = entry.closeConfirmation;

        if (confirmation && this.hasUnsavedChanges(id)) {
            // 確認が閉じた後も、同じ編集セッションが残っている場合だけ実行する
            const isOriginalTop = () => this.stack[this.stack.length - 1] === entry;
            SaveConfirmModal.open({
                title: confirmation.title,
                onSave: () => {
                    if (isOriginalTop()) confirmation.onSave();
                },
                onDiscard: () => {
                    if (isOriginalTop()) this.close(id);
                }
            });

            // 編集画面はまだ閉じていない
            return false;
        }

        return this.close(id);
    },

    // 閉じることが確定している場合（保存成功後など）
    close(id) {
        const index = this.stack.findIndex(entry => entry.modal.id === id);
        if (index === -1) return false;

        ChoiceMenu.close();
        const wasTop = index === this.stack.length - 1;
        const [entry] = this.stack.splice(index, 1);
        const { modal, returnFocus } = entry;

        modal.style.display = 'none';
        modal.style.removeProperty('z-index');
        modal.inert = false;
        modal.removeAttribute('aria-modal');
        entry.onClose?.();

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
        // トーストからの画面案内など、背面スクロールの解除後に実行する処理。
        if (!this.stack.length) {
            const callbacks = this.afterCloseCallbacks.splice(0);
            callbacks.forEach(callback => this.whenAllClosed(callback));
        }
        return true;
    },

    whenAllClosed(callback) {
        if (this.stack.length) this.afterCloseCallbacks.push(callback);
        else callback();
    },

    // --------------------------------------------------------
    // 2. 未保存の変更内容の検出
    // --------------------------------------------------------

    // 入力欄の初期化完了後に呼ぶ。各モーダルは固定順のJSON互換データを返す。
    captureSnapshot(id, getSnapshot, closeConfirmation = null) {
        const entry = this.stack.find(item => item.modal.id === id);
        if (!entry || typeof getSnapshot !== 'function') return false;

        // シリアライズして記録し、配列等の参照による意図しない変更を防ぐ
        entry.initialSnapshot = JSON.stringify(getSnapshot());
        entry.getSnapshot = getSnapshot;
        entry.closeConfirmation = closeConfirmation;
        return true;
    },

    hasUnsavedChanges(id = this.getTopModal()?.id) {
        const entry = this.stack.find(item => item.modal.id === id);
        if (!entry?.getSnapshot) return false;

        return JSON.stringify(entry.getSnapshot()) !== entry.initialSnapshot;
    },

    // --------------------------------------------------------
    // 3. 表示順・操作状態
    // --------------------------------------------------------
    getTopModal() {
        return this.stack[this.stack.length - 1]?.modal ?? null;
    },

    isOpen(id) {
        return this.stack.some(entry => entry.modal.id === id);
    },

    syncLayers() {
        // 表示順が変わったら、変更前のポインター操作を無効にする
        this.backdropPress = null;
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
            // モーダルと通知トーストは操作可能なまま、アプリ本体のみ無効化する。
            for (const element of document.body.children) {
                if (element.id === 'toast-container' ||
                    element.classList.contains('modal-overlay') ||
                    element.matches('script, style, link')) continue;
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
    // 4. 範囲外クリック・タップと Esc キー
    // --------------------------------------------------------
    onBackdropPointerDown(event) {
        this.backdropPress = null;
        const top = this.getTopModal();

        // 暗幕そのものを押した場合のみ。右クリック・複数指は対象外。
        if (!top || event.target !== top || !event.isPrimary || event.button !== 0) return;

        // 選択メニューが開いている場合は、最初の暗幕タップでメニューだけ閉じる。
        if (ChoiceMenu.isOpenIn(top)) {
            ChoiceMenu.close(true);
            return;
        }

        this.backdropPress = {
            modal: top,
            pointerId: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            released: false
        };
    },

    onBackdropPointerMove(event) {
        const press = this.backdropPress;
        if (!press || press.pointerId !== event.pointerId || press.released) return;
        if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > this.backdropMoveLimit) {
            this.backdropPress = null;
        }
    },

    onBackdropPointerUp(event) {
        const press = this.backdropPress;
        if (!press || press.pointerId !== event.pointerId) return;

        // タッチの暗黙ポインターキャプチャを考慮し、実際の指の位置も確認する
        if (press.modal !== this.getTopModal() ||
            event.target !== press.modal ||
            document.elementFromPoint(event.clientX, event.clientY) !== press.modal ||
            Math.hypot(event.clientX - press.x, event.clientY - press.y) > this.backdropMoveLimit) {
            this.backdropPress = null;
            return;
        }
        press.released = true;
    },

    onBackdropClick(event) {
        const press = this.backdropPress;
        this.backdropPress = null;

        // 押し始め・離した位置・click がすべて同じ最前面の暗幕の場合だけ閉じる。
        // pointerup ではなく click で閉じることで背面への誤クリックを防ぐ。
        if (!press?.released || event.detail === 0 || event.button !== 0 ||
            press.modal !== this.getTopModal() || event.target !== press.modal) return;

        event.preventDefault();
        event.stopPropagation();
        this.requestClose(press.modal.id);
    },

    onKeyDown(event) {
        if (event.key !== 'Escape' || event.defaultPrevented ||
            event.isComposing || event.keyCode === 229) return;
        const top = this.getTopModal();
        if (!top) return;

        event.preventDefault();
        event.stopPropagation();
        // 長押しで複数のモーダルが連続して閉じるのを防ぐ
        if (event.repeat) return;

        this.requestClose(top.id);
    },

    // --------------------------------------------------------
    // 5. 背面スクロールのロック・解除（Step2の処理を維持）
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
