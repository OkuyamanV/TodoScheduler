/* ============================
   ダイアログ系の制御まとめ
   目的: ユーザーへの確認ダイアログ（削除、完全完了）や、
         特殊な操作（曜日コピー）を行うための小規模なモーダル群を管理する
   ============================ */

/* --------------------------------------------------------
   DayCopyModal: 曜日複製モーダル
   目的: 週間スケジュールの特定のタスクを、他の曜日にも一括でコピー、
         または一括で削除するためのUIとロジックを提供する
   -------------------------------------------------------- */
const DayCopyModal = {
    // どの曜日の、どのタスクを元にして開いているかを保持
    currentContext: { dIdx: null, todoId: null },
    // 日〜土の7日分の選択状態（true: コピーする/維持する, false: コピーしない/削除する）
    selectedDays: new Array(7).fill(false),

    init() {
        // 各曜日のトグルボタンにクリックイベントを紐付ける
        const buttons = document.querySelectorAll('#copy-day-buttons .day-btn');
        buttons.forEach(btn => {
            btn.onclick = () => {
                const idx = parseInt(btn.dataset.idx);
                this.selectedDays[idx] = !this.selectedDays[idx]; // 状態を反転
                btn.classList.toggle('active', this.selectedDays[idx]); // 見た目を更新
            };
        });

        document.getElementById('copy-cancel').onclick = () => this.close();
        document.getElementById('copy-save').onclick = () => this.handleSave();
    },

    open(dIdx, todoId) {
        this.currentContext = { dIdx, todoId };
        this.selectedDays.fill(false); // 一旦すべて未選択にリセット

        const matches = TaskSchedule.findWeeklyMatches(dIdx, todoId);
        if (!matches) return;

        // 一括編集と同じ検索処理を使い、該当する曜日を最初から選択する。
        this.selectedDays = matches.map(Boolean);

        ModalManager.open('day-copy-modal');

        // 判定した選択状態をUI（ボタンの見た目）に反映させる
        const buttons = document.querySelectorAll('#copy-day-buttons .day-btn');
        buttons.forEach(btn => {
            const idx = parseInt(btn.dataset.idx);
            btn.classList.toggle('active', this.selectedDays[idx]);
        });

        ModalManager.captureSnapshot('day-copy-modal', () => this.getSnapshot(), {
            title: '出現曜日の設定画面を閉じますか？',
            onSave: () => this.handleSave()
        });
    },

    getSnapshot() {
        return [...this.selectedDays];
    },

    close() {
        ModalManager.close('day-copy-modal');
    },

    handleSave() {
        const { dIdx, todoId } = this.currentContext;
        const matches = TaskSchedule.findWeeklyMatches(dIdx, todoId);
        if (!matches) return;
        const baseTodo = matches[dIdx];

        // 保存時点の当日を基準に、展開済みTodoへの同期も行う。
        const now = new Date();
        const todayKey = TaskDate.toKey(now);
        const previousMissingFutureIds = TaskSchedule.getMissingFutureIds(now);
        const currentDay = now.getDay();
        const removedTodoIds = [];
        let history = TaskSchedule.getWeeklyDayCopyHistory(TodoStore.currentData, todayKey);
        let historyChanged = false;

        // 7つの曜日すべてに対して、追加・維持・削除の判定を行う
        for (let i = 0; i < 7; i++) {
            const isSelected = this.selectedDays[i];

            // その曜日に既に同じタスクが存在するかをチェック
            const existingTodo = matches[i];

            if (isSelected) {
                // 【選択されている場合】
                // 既存のものがなく、かつ自分自身（コピー元）でなければ新しくコピーを追加する
                if (!existingTodo && i !== dIdx) {
                    let restored = null;
                    if (i === currentDay) {
                        // 同日に曜日を戻す場合、保存した元IDで展開済み判定を引き継ぐ。
                        // 通常の新規作成・他曜日のコピーではこの記録を利用しない。
                        restored = TaskSchedule.takeWeeklyDayCopySource(history, baseTodo, todayKey);
                        if (restored) historyChanged = true;
                    }
                    const newId = restored?.id || "id-" + Date.now() + Math.random().toString(36).substr(2, 5);
                    // 新しい曜日のスキップ設定は個別。コピー元の期間を引き継がない。
                    const { skipPeriod, ...copy } = baseTodo;
                    const restoredPeriod = TaskSchedule.getSkipPeriod(restored);
                    TodoStore.data[i].push({ ...copy, id: newId,
                        notifyOverride: NotificationSettings.normalize(copy.notifyOverride, TodoStore.notifyConfig),
                        ...(restoredPeriod ? { skipPeriod: { ...restoredPeriod } } : {}) });
                }
            } else {
                // 【選択されていない（チェックが外された）場合】
                const removedTodo = i === dIdx ? baseTodo : existingTodo;
                if (!removedTodo) continue;
                const removedId = removedTodo.id;

                if (i === currentDay) {
                    // 完了済みなどの展開済み記録が残る場合は削除時点のテンプレートを記憶する。
                    // 完了済みTodo自体の内容は変更しない。
                    const hasProtectedRecord = TodoStore.currentData.todos.some(todo =>
                        todo.fromWeeklyId === removedId && todo.scheduledDate === todayKey &&
                        !TaskSchedule.canSync(todo, todayKey)
                    );
                    // 同じ曜日設定を再度外した場合は今回の操作を優先する。
                    // 以前の完了記録で新しく作った未完了Todoを抑止しない。
                    const previousCount = history.length;
                    history = history.filter(entry =>
                        entry.source.id !== removedId &&
                        !TaskSchedule.matchesWeeklyTodo(entry.source, removedTodo)
                    );
                    if (history.length !== previousCount) historyChanged = true;
                    if (hasProtectedRecord) {
                        history.unshift({ scheduledDate: todayKey, source: { ...removedTodo } });
                        historyChanged = true;
                    }
                }

                // コピー元自身または他の曜日にある一致タスクを削除する。
                TodoStore.data[i] = TodoStore.data[i].filter(t => t.id !== removedId);
                if (i === currentDay) {
                    // 通常の週間Todo削除と同じ同期判定で当日分の未完了Todoのみ撤去する。
                    removedTodoIds.push(...TaskManager.removeSyncedCurrentTodos('fromWeeklyId', removedId, todayKey));
                }
            }
        }

        // 週間スケジュールと、変更があった場合のみ現在のTodo・一時記録を保存する。
        TodoStore.saveWeekly(TodoStore.data);
        if (historyChanged || removedTodoIds.length) {
            TodoStore.saveCurrent({
                ...TodoStore.currentData,
                weeklyDayCopyHistory: history
            });
        }
        TodoNotifier.clearTodoNotifications(removedTodoIds);
        this.close();
        App.updateView(now, { previousMissingFutureIds });
    }
};

/* --------------------------------------------------------
   WeeklyEditModal: 週間Todoの変更適用先を選ぶ確認モーダル
   編集元は必ず保存する。キャンセル・範囲外操作では編集画面に戻る。
   -------------------------------------------------------- */
const WeeklyEditModal = {
    id: 'weekly-edit-modal',

    open(edit, onConfirm) {
        if (ModalManager.isOpen(this.id)) return false;

        const cancel = document.getElementById('weekly-edit-cancel');
        const sourceOnly = document.getElementById('weekly-edit-source-only');
        const save = document.getElementById('weekly-edit-save');
        const buttons = [...document.querySelectorAll('#weekly-edit-days .day-btn')];
        const selected = edit.matchedIds.map(Boolean);
        selected[edit.dayIdx] = true;

        let handled = false;
        const cleanup = () => {
            handled = true;
            cancel.onclick = null;
            sourceOnly.onclick = null;
            save.onclick = null;
            buttons.forEach(btn => { btn.onclick = null; });
        };
        if (!ModalManager.open(this.id, { onClose: cleanup })) return false;

        const render = () => buttons.forEach(btn => {
            const idx = Number(btn.dataset.idx);
            btn.disabled = idx === edit.dayIdx;
            btn.classList.toggle('active', selected[idx]);
            btn.setAttribute('aria-pressed', String(selected[idx]));
        });
        buttons.forEach(btn => {
            btn.onclick = () => {
                const idx = Number(btn.dataset.idx);
                if (handled || idx === edit.dayIdx) return;
                selected[idx] = !selected[idx];
                render();
            };
        });
        render();

        const choose = days => {
            if (handled || ModalManager.getTopModal()?.id !== this.id) return;
            handled = true;
            // 確認画面だけ閉じる。保存が実行されない限り編集フォームはそのまま。
            ModalManager.close(this.id);
            if (days) onConfirm(days);
        };
        cancel.onclick = () => choose(null);
        sourceOnly.onclick = () => choose([edit.dayIdx]);
        save.onclick = () => choose(selected.flatMap((value, idx) => value ? [idx] : []));
        cancel.focus({ preventScroll: true });
        return true;
    }
};

/* --------------------------------------------------------
   ScheduleSkipModal: 元スケジュール単位のスキップ期間設定
   -------------------------------------------------------- */
const ScheduleSkipModal = {
    ref: null,

    get start() { return document.getElementById('skip-start-date'); },
    get end() { return document.getElementById('skip-end-date'); },

    open(ref, now = new Date()) {
        const source = TaskSchedule.getSource(ref);
        if (!source || ModalManager.isOpen('schedule-skip-modal')) return false;
        if (!ModalManager.open('schedule-skip-modal')) return false;
        this.ref = { ...ref };
        const period = TaskSchedule.getSkipPeriod(source);
        document.getElementById('skip-task-name').textContent = source.name;
        const time = source.hasTime && source.end !== '23:59' ? source.start + ' ～ ' + source.end : source.start;
        document.getElementById('skip-task-time').textContent = ref.sourceKey === 'fromWeeklyId'
            ? time + '（' + ['日', '月', '火', '水', '木', '金', '土'][ref.dayIdx] + '）' : time;
        this.start.value = period?.startDate || '';
        this.end.value = period?.endDate || '';
        this.refresh(now);
        this.start.oninput = this.end.oninput = () => this.refresh();
        this.start.onchange = this.end.onchange = () => this.refresh();
        document.getElementById('skip-reset').onclick = () => {
            this.start.value = this.end.value = '';
            this.refresh();
        };
        document.getElementById('skip-save').onclick = () => this.handleSave();
        document.getElementById('skip-cancel').onclick = () => this.close();
        ModalManager.captureSnapshot('schedule-skip-modal', () => this.getSnapshot(), {
            title: '予定のスキップ設定を閉じますか？',
            onSave: () => this.handleSave()
        });
        return true;
    },

    getSnapshot() {
        return [this.start.value, this.end.value, !!this.start.validity?.badInput, !!this.end.validity?.badInput];
    },

    refresh(now = new Date()) {
        const today = TaskDate.toKey(now);
        const source = TaskSchedule.getSource(this.ref);
        const period = TaskSchedule.getSkipPeriod(source);
        // 標準カレンダーでは空欄のまま開く位置を指定できないため値は勝手に埋めない。
        this.start.min = period?.startDate < today ? period.startDate : today;
        this.end.min = this.start.value > today ? this.start.value : today;
        const badInput = this.start.validity?.badInput || this.end.validity?.badInput;
        const message = badInput ? '有効な日付を設定してください' :
            TaskSchedule.validateSkipPeriod(this.start.value, this.end.value, source, now);
        document.getElementById('skip-error').textContent = message;
        document.getElementById('skip-reset').disabled = !this.start.value && !this.end.value && !badInput;
        return message;
    },

    close() {
        ModalManager.close('schedule-skip-modal');
    },

    handleSave(now = new Date()) {
        if (this.refresh(now)) return;
        // モーダルを開いたまま日付が跨いだ場合、旧期間で未展開分を先に処理する。
        if (TodoStore.currentData.date !== now.toDateString()) {
            App.updateView(now, { checkNotifications: false });
            if (this.refresh(now)) return;
        }
        const ref = this.ref;
        const result = TaskManager.saveSkipPeriod(ref, this.start.value, this.end.value, now);
        if (result.error) {
            document.getElementById('skip-error').textContent = result.error;
            return;
        }
        this.close();
        if (result.changed) {
            App.updateView(now);
            const conflicts = TaskSchedule.getSkipConflictIds(ref, now);
            if (conflicts.size) App.showSkipConflict(ref, conflicts, now);
        }
    }
};

/* --------------------------------------------------------
   DeleteModal: 削除確認モーダル
   目的: 誤操作を防ぐための、汎用的な「本当に削除しますか？」のダイアログ
   -------------------------------------------------------- */
const DeleteModal = {
    // infoText: ダイアログに表示するタスク名や時間のテキスト
    // onConfirm: ユーザーが「削除」ボタンを押した時に実行されるコールバック関数
    open(infoText, onConfirm, { restoresSchedule = false } = {}) {
        document.getElementById('delete-modal-info').textContent = infoText;
        document.getElementById('delete-modal-question').textContent = restoresSchedule
            ? '変更した予定を削除しますか？' : '本当にこのTodoを削除しますか？';
        document.getElementById('delete-modal-note').classList.toggle('hidden', !restoresSchedule);
        ModalManager.open('delete-modal');

        // OKボタンが押されたらコールバックを実行し、ダイアログを閉じる
        document.getElementById('delete-confirm').onclick = () => {
            onConfirm();
            this.close();
        };
        document.getElementById('delete-cancel').onclick = () => ModalManager.requestClose('delete-modal');
    },
    close() {
        ModalManager.close('delete-modal');
    }
};

/* --------------------------------------------------------
   FullCompleteModal: 完全完了確認モーダル
   目的: 誤操作を防ぐための、汎用的な「完全に完了にして非表示にしますか？」のダイアログ
   -------------------------------------------------------- */
const FullCompleteModal = {
    // DeleteModalとほぼ同じ構造で、表示テキストとボタンの色（クラス）が異なる
    open(infoText, onConfirm) {
        document.getElementById('full-complete-modal-info').textContent = infoText;
        ModalManager.open('full-complete-modal');

        document.getElementById('full-complete-confirm').onclick = () => {
            onConfirm();
            this.close();
        };
        document.getElementById('full-complete-cancel').onclick = () => ModalManager.requestClose('full-complete-modal');
    },
    close() {
        ModalManager.close('full-complete-modal');
    }
};

/* --------------------------------------------------------
   AllFullCompleteModal: 全て完全完了確認モーダル
   目的: 複数のタスクを一括で完全完了にする前の確認とリスト表示
   -------------------------------------------------------- */
const AllFullCompleteModal = {
    open(infoText, onConfirm, onAfterConfirm = null) {
        document.getElementById('all-full-complete-modal-info').textContent = infoText;
        ModalManager.open('all-full-complete-modal');

        document.getElementById('all-full-complete-confirm').onclick = () => {
            onConfirm();
            this.close();
            // 背面スクロールのロック解除・位置復元後にのみ実行する。
            if (!ModalManager.getTopModal()) onAfterConfirm?.();
        };
        document.getElementById('all-full-complete-cancel').onclick = () => ModalManager.requestClose('all-full-complete-modal');
    },
    close() {
        ModalManager.close('all-full-complete-modal');
    }
};

/* --------------------------------------------------------
   SaveConfirmModal: 未保存の変更がある場合の共通確認モーダル
   保存・破棄・編集継続の選択のみを担当し、各画面の保存処理は知らない
   -------------------------------------------------------- */
const SaveConfirmModal = {
    id: 'save-confirm-modal',

    open({ title, onSave, onDiscard, discardLabel = '保存せずに閉じる' }) {
        if (ModalManager.isOpen(this.id)) return false;

        const cancel = document.getElementById('save-confirm-cancel');
        const discard = document.getElementById('save-confirm-discard');
        const save = document.getElementById('save-confirm-save');
        document.getElementById('save-confirm-title').textContent = title;
        save.style.display = onSave ? '' : 'none';
        document.getElementById('save-confirm-detail').textContent = onSave
            ? '変更内容を保存して閉じますか？'
            : '別の日付の設定を読み込むと、入力中の変更は失われます。';
        discard.textContent = discardLabel;

        let handled = false;
        const cleanup = () => {
            handled = true;
            cancel.onclick = null;
            discard.onclick = null;
            save.onclick = null;
        };

        if (!ModalManager.open(this.id, { onClose: cleanup })) return false;

        const choose = action => {
            // 二重実行や、過去の確認画面に残ったコールバックの実行を防ぐ
            if (handled || ModalManager.getTopModal()?.id !== this.id) return;
            handled = true;

            // 確認画面だけ先に閉じ、既存の保存処理へ委譲する。
            // バリデーション失敗時は元の編集画面が残る。
            ModalManager.close(this.id);
            action?.();
        };

        cancel.onclick = () => choose();
        discard.onclick = () => choose(onDiscard);
        save.onclick = () => choose(onSave);

        // キーボードからの誤確定を避け、初期フォーカスは編集継続側にする
        cancel.focus({ preventScroll: true });
        return true;
    }
};
