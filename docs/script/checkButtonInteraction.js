/* ============================
   CheckButtonInteraction: タッチ時の完了ボタンの押下表示
   完了の確定は click のみ。保存・通知・演出は既存の完了処理に委譲する。
   ============================ */
const CheckButtonInteraction = {
    minimumMs: 120,
    press: null,
    pending: new Map(),

    init() {
        const list = document.getElementById('current-list');
        document.addEventListener('pointerdown', event => this.begin(event), true);
        document.addEventListener('pointerup', event => this.release(event));
        document.addEventListener('pointercancel', event => {
            if (this.press?.pointerId === event.pointerId) this.cancel();
        });
        list.addEventListener('contextmenu', () => this.cancel());
        window.addEventListener('blur', () => this.cancel());
        // 確定済みの操作を、アプリを閉じる/非表示にする際に取りこぼさない。
        const flush = () => {
            this.cancel();
            for (const id of this.pending.keys()) this.finish(id);
        };
        document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
        window.addEventListener('pagehide', flush);
    },

    begin(event) {
        this.cancel();
        if (!event.isPrimary) return;
        this.press = null;
        const button = event.target.closest?.('#current-list .check-btn[data-todo-id]');
        if (!button || event.pointerType !== 'touch' ||
            event.button !== 0 || this.pending.has(button.dataset.todoId)) return;
        const press = { button, pointerId: event.pointerId, bounds: button.getBoundingClientRect(),
            visibleAt: null, cancelled: false, releaseTimer: null };
        this.press = press;
        button.classList.add('is-touch-pressed');
        // 描画前にタップが終わる場合も、click から表示時間を確保する。
        requestAnimationFrame(() => { if (this.press === press && !press.cancelled) press.visibleAt = performance.now(); });
    },

    remaining(press) {
        return press?.visibleAt == null ? this.minimumMs :
            Math.max(0, Math.ceil(this.minimumMs - (performance.now() - press.visibleAt)));
    },

    release(event) {
        const press = this.press;
        if (!press || press.pointerId !== event.pointerId || press.cancelled) return;
        const { left, right, top, bottom } = press.bounds;
        // 2pxの押し込みや小さな指のブレは許容。ボタン外で離した操作は確定しない。
        if (!press.button.isConnected || event.clientX < left - 4 || event.clientX > right + 4 ||
            event.clientY < top - 4 || event.clientY > bottom + 4) {
            this.cancel();
            return;
        }
        // click が発生しなかったときも、押下状態を残さない。
        press.releaseTimer = setTimeout(() => press.button.classList.remove('is-touch-pressed'), this.remaining(press));
    },

    cancel() {
        if (!this.press) return;
        this.press.cancelled = true;
        clearTimeout(this.press.releaseTimer);
        this.press.button.classList.remove('is-touch-pressed');
    },

    activate(event, button) {
        const id = button.dataset.todoId;
        if (this.pending.has(id)) return;
        const press = this.press?.button === button ? this.press : null;
        const touch = event.pointerType === 'touch' ||
            (!event.pointerType && event.detail > 0 && !!press);
        if (!touch) {
            this.cancel();
            App.completeTodo(id);
            return;
        }
        if (press?.cancelled) return;
        clearTimeout(press?.releaseTimer);
        this.press = null;
        const todo = TodoStore.currentData.todos.find(t => t.id === id);
        if (!todo || todo.isCompleted || todo.isFullCompleted || todo.isDeleted) return;
        const delay = this.remaining(press);
        button.classList.add('is-touch-pressed');
        this.pending.set(id, { todo, completedAt: new Date(), button, timer: null });
        if (delay > 0) this.pending.get(id).timer = setTimeout(() => this.finish(id), delay);
        else this.finish(id);
    },

    // click は確定済みなので、表示待ち中に新たな開始/終了通知を発行しない。
    notificationTargets(todos) {
        return this.pending.size ? todos.filter(todo => this.pending.get(todo.id)?.todo !== todo) : todos;
    },

    // 定期更新や別のTodoの完了でDOMが再生成されても、確定済みの押下表示を復元する。
    sync() {
        if (!this.pending.size) return;
        for (const button of document.querySelectorAll('#current-list .check-btn[data-todo-id]')) {
            const pending = this.pending.get(button.dataset.todoId);
            if (pending && TodoStore.currentData.todos.includes(pending.todo)) {
                pending.button = button;
                button.classList.add('is-touch-pressed');
            }
        }
    },

    finish(id) {
        const pending = this.pending.get(id);
        if (!pending) return;
        this.pending.delete(id);
        clearTimeout(pending.timer);
        pending.button.classList.remove('is-touch-pressed');
        // 待機中の削除・編集・データ置換で同じIDの別レコードを完了させない。
        if (TodoStore.currentData.todos.includes(pending.todo)) App.completeTodo(id, pending.completedAt);
    }
};
