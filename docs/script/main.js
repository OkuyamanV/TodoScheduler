/* ============================
   App: アプリケーション全体の制御（メインループ、初期化、イベント紐付け）
   目的: タイマーによる定期的な時間チェックと画面更新、各モジュール間の橋渡しを行う
   ============================ */
const App = {
    // ======== 定数・状態管理 ========
    days: ['日', '月', '火', '水', '木', '金', '土'],

    // 現在ユーザーが何を操作しているか（どの日の、どのタスクを、どんなモードで編集しているか）
    currentContext: { dayIdx: null, todoId: null, isDaily: false },

    // 最後に画面を更新した「分」（分が変わった時だけ画面を再描画するためのキャッシュ）
    lastUpdatedMinute: "",
    highlightedFutureIds: new Set(),

    // 操作結果トーストは通知履歴とは独立した一時状態。未確認分をひとつに集約する。
    scheduleReviewIds: new Set(),
    scheduleReviewKey: '',
    skipConflictNotices: new Map(),

    // メインループはサウンドと無関係な固定間隔で動作する。
    BASE_INTERVAL: 10000,
    timerId: null,

    // --------------------------------------------------------
    // 1. 初期化処理 (Initialization)
    // --------------------------------------------------------
    init() {
        const now = new Date();
        // 既存の保存データがない環境でのみ、リセットと同じ初期状態を保存する。
        if (TodoStore.isFirstLaunch) {
            DataManagement.apply('reset', [], null, now);
            TodoStore.isFirstLaunch = false;
        }

        ColorSettings.watchSystemMode();
        ColorSettings.applyCommitted(TodoStore.colorConfig);

        // 各種機能（エフェクトエンジン、各モーダル）の初期化
        SoundManager.init(); // 音源ロードは非同期。タスク処理は待たない。
        AudioWarningToast.init();
        EffectManager.init();
        TodoModal.init();
        DayCopyModal.init();
        NotifySettingsModal.init();
        TodoNotifier.init();

        // ユーザー操作のイベントリスナーを登録
        ChoiceMenu.init();
        CheckButtonInteraction.init();
        ShopHeader.init();
        this.bindEvents();

        // アプリ起動時の「現在時刻」を記録
        this.lastUpdatedMinute = now.getHours().toString().padStart(2, '0') + ":" + now.getMinutes().toString().padStart(2, '0');

        // 日替わり処理より前に旧バージョンのタスクの予定日を補間する
        TodoStore.migrateScheduledDates();
        TodoStore.migrateNotificationSettings();

        // 最初の画面描画を実行し、メインループ（タイマー）をスタート
        // 起動時の過去の時間経過タスクの扱いと初回チェックのタイミングは維持する。
        this.updateView(now, { checkNotifications: false });
        this.scheduleNextTick(1000);
    },

    // --------------------------------------------------------
    // 2. イベントの紐付け (Event Binding)
    // --------------------------------------------------------
    bindEvents() {
        // 各セクションの並び替えは選択メニューの値を独立して保持する。
        document.querySelectorAll('.sort-select').forEach(select => {
            select.onchange = () => { this.updateView(); };
        });

        // 日間スケジュールの「適用曜日」ボタンのトグル（ON/OFF）処理
        document.querySelectorAll('#daily-header-days .day-btn').forEach(btn => {
            btn.onclick = () => {
                const idx = parseInt(btn.dataset.idx);
                this.toggleDailyActiveDay(idx);
            };
        });

        // 自動更新や閲覧中のスクロールでは消さない。次のクリック/キー操作で解除する。
        // キャプチャ段階で処理するため、トーストの確認クリック自体では新しい強調を消さない。
        const clearHighlights = event => {
            if (event.isTrusted !== false && !event.repeat &&
                !['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) this.clearFutureHighlights();
        };
        document.addEventListener('click', clearHighlights, true);
        document.addEventListener('keydown', clearHighlights, true);

        // ヘッダーの操作類
        document.getElementById('current-view-mode').onchange = () => this.updateView(); // 未完了/完了/ゴミ箱 の切り替え
        document.getElementById('notify-setup').onclick = () => NotifySettingsModal.open(); // 設定モーダルを開く

        // Todo編集モーダルの操作
        document.getElementById('modal-cancel').onclick = () => TodoModal.close();
        document.getElementById('modal-save').onclick = () => TaskManager.handleSave(); // 保存処理はTaskManagerへ丸投げ

        // 画面のどこかをクリックした時、開いているドロップダウンメニュー（･･･）があれば閉じる
        window.onclick = (e) => {
            if (!e.target.matches('.menu-dots')) {
                document.querySelectorAll('.dropdown').forEach(d => d.style.display = 'none');
            }
        };
    },

    // --------------------------------------------------------
    // 3. UI・モーダル呼び出しの窓口 (Modal Openers)
    // --------------------------------------------------------

    toggleDailyActiveDay(idx, now = new Date()) {
        const previousMissingFutureIds = TaskSchedule.getMissingFutureIds(now);
        const activeDays = TodoStore.dailyActiveDays.includes(idx)
            ? TodoStore.dailyActiveDays.filter(d => d !== idx)
            : [...TodoStore.dailyActiveDays, idx];
        TodoStore.saveDailyActiveDays(activeDays);
        this.updateView(now, { previousMissingFutureIds });
    },

    // 特定の曜日データを別の曜日にコピーするモーダル
    openCopyModal(dIdx, todoId) { DayCopyModal.open(dIdx, todoId); },

    // 新規タスクの追加
    addTodo(idx, isCurrent = false) {
        // どのモード（単発か、週間か）で追加しようとしているかをContextに記録
        this.currentContext = { dayIdx: idx, todoId: null, isAdhoc: isCurrent, isDaily: false };
        if (isCurrent) {
            // 今日の単発Todoは現在時刻を初期値にし、開始時間の変更も許可する。
            TodoModal.open(idx, null, { startTime: TaskDate.toTimeKey(), isStartLocked: false });
        } else {
            TodoModal.open(idx);
        }
    },

    // 未来の単発Todoは開始時刻を自由に指定できる。
    addFutureTodo() {
        this.currentContext = { dayIdx: null, todoId: null, isAdhoc: true, isDaily: false, isFuture: true };
        TodoModal.open(null);
    },

    editFutureTodo(todoId) {
        const todo = TodoStore.currentData.todos.find(t => t.id === todoId);
        if (!TaskManager.isEditableFutureTodo(todo)) return;
        this.currentContext = { dayIdx: null, todoId, isAdhoc: !!todo.isAdhoc, isDaily: false, isFuture: true };
        TodoModal.open(null, todoId);
    },

    // 元スケジュールの特定日だけを変更する。曜日ごとのIDを指定する。
    openDateOverride(dayIdx, sourceId) {
        const ref = { sourceKey: dayIdx === null ? 'fromDailyId' : 'fromWeeklyId', sourceId, dayIdx };
        if (!TaskSchedule.getSource(ref)) return;
        this.currentContext = { dayIdx, todoId: null, dateOverride: ref };
        TodoModal.open(dayIdx);
    },

    openScheduleSkip(dayIdx, sourceId) {
        const ref = { sourceKey: dayIdx === null ? 'fromDailyId' : 'fromWeeklyId', sourceId, dayIdx };
        ScheduleSkipModal.open(ref);
    },

    // 日間（ルーチン）タスクの追加
    addDailyTodo() {
        this.currentContext = { dayIdx: null, todoId: null, isAdhoc: false, isDaily: true };
        TodoModal.open(null);
    },

    // 週間タスクの編集
    editTodo(dIdx, todoId) {
        const weeklyEdit = TaskSchedule.captureWeeklyEdit(dIdx, todoId);
        const todo = weeklyEdit?.original || TodoStore.currentData.todos.find(t => t.id === todoId);
        if (!todo) return;
        this.currentContext = { dayIdx: dIdx, todoId, isAdhoc: !!todo.isAdhoc, isDaily: false, weeklyEdit };
        TodoModal.open(dIdx, todoId, { isStartLocked: !!todo.isAdhoc });
    },

    // 日間（ルーチン）タスクの編集
    editDailyTodo(todoId) {
        this.currentContext = { dayIdx: null, todoId: todoId, isAdhoc: false, isDaily: true };
        TodoModal.open(null, todoId);
    },

    // 今日のタスク（Current）の直接編集
    editCurrentTodo(todoId) {
        let todo = TodoStore.currentData.todos.find(t => t.id === todoId);
        const now = new Date();
        if (!todo || TaskSchedule.isUpcomingOrSkipped(todo, now) || todo.isCompleted || todo.isFullCompleted || todo.isDeleted) return;
        this.currentContext = { dayIdx: null, todoId: todoId, isAdhoc: !!todo.isAdhoc, isDaily: !!todo.fromDailyId, isCurrentEdit: true };
        TodoModal.open(null, todoId, { isStartLocked: todo.scheduledDate !== TaskDate.toKey(now) });
    },

    // 完了/削除済みタスクを「未完了」に復活させる。当日分は開始時刻も変更できる。
    revertToIncomplete(todoId) {
        const todo = TodoStore.currentData.todos.find(t => t.id === todoId);
        const now = new Date();
        if (!todo || TaskSchedule.isUpcomingOrSkipped(todo, now)) return;
        this.currentContext = { dayIdx: null, todoId: todoId, isAdhoc: !!todo.isAdhoc, isDaily: !!todo.fromDailyId, isRevert: true };
        TodoModal.open(null, todoId, { isStartLocked: todo.scheduledDate !== TaskDate.toKey(now), isRevert: true });
    },

    // 各タスク右上の「･･･（メニュー）」を開閉する
    toggleMenu(todoId) {
        const el = document.getElementById(`menu-${todoId}`);
        const isVisible = el.style.display === 'block';
        document.querySelectorAll('.dropdown').forEach(d => d.style.display = 'none'); // 他をすべて閉じる
        if (!isVisible) el.style.display = 'block';
    },

    // --------------------------------------------------------
    // 4. TaskManagerへの橋渡し (Controller Delegates)
    // --------------------------------------------------------
    // ※ HTML側（onclick="App.xxx"）から呼ばれ、実際の処理はTaskManagerに委譲する
    deleteTodo(dIdx, todoId) { TaskManager.deleteTodo(dIdx, todoId); },
    deleteDailyTodo(todoId) { TaskManager.deleteDailyTodo(todoId); },
    completeTodo(todoId, completedAt) { TaskManager.completeTodo(todoId, completedAt); },
    deleteCurrentTodo(todoId) { TaskManager.deleteCurrentTodo(todoId); },
    deleteFutureTodo(todoId) { TaskManager.deleteFutureTodo(todoId); },
    confirmFullComplete(todoId) { TaskManager.confirmFullComplete(todoId); },
    confirmAllFullComplete() { TaskManager.confirmAllFullComplete(); },

    // --------------------------------------------------------
    // 5. メインループ・システム稼働 (System Loop)
    // --------------------------------------------------------

    // 定期的に実行される「心臓部」。時間経過の監視と通知を行う。
    tick() {
        const now = new Date();
        const currentTime = TaskDate.toTimeKey(now);
        const isDayChanged = TodoStore.currentData.date !== now.toDateString();

        if (isDayChanged || this.lastUpdatedMinute !== currentTime) {
            // 新規展開も含めた通知チェックを、自動完了より先に行う。
            this.updateView(now);
        } else {
            TodoNotifier.check(CheckButtonInteraction.notificationTargets(TodoStore.currentData.todos), now);
        }
        this.scheduleNextTick(this.BASE_INTERVAL);
    },

    // 次の tick() をスケジュールする
    scheduleNextTick(ms) {
        if (this.timerId) clearTimeout(this.timerId);
        this.timerId = setTimeout(() => this.tick(), ms);
    },

    // --------------------------------------------------------
    // 6. スケジュールから現在のTodoへの展開
    // --------------------------------------------------------
    // 展開元の種類・IDと予定日が一致する場合は、状態を問わず展開済み
    _expandScheduledTodo(source, sourceKey, scheduledDate, todos) {
        if (TaskSchedule.isSkippedOnDate(source, scheduledDate) ||
            TaskSchedule.findOccurrence(sourceKey, source.id, scheduledDate, todos)) return;

        const prefix = sourceKey === 'fromWeeklyId' ? 'current-w-' : 'current-d-';
        todos.push(TaskFactory.create({
            ...source,
            id: prefix + Date.now() + Math.random().toString(36).substr(2, 5),
            scheduledDate,
            fromWeeklyId: sourceKey === 'fromWeeklyId' ? source.id : null,
            fromDailyId: sourceKey === 'fromDailyId' ? source.id : null,
            isAdhoc: false,
            isCompleted: false,
            isFullCompleted: false,
            isDeleted: false,
            endNotified: false,
            completedTime: null
        }));
    },

    // 未起動の期間から、翌日に持ち越せる予定だけを新規展開する
    // 日替わり処理の前のデータを参照し、完了・削除された予定の復活も防ぐ
    _collectMissedTodos(now, currentData) {
        const config = TaskConfig.normalize(TodoStore.taskConfig);
        const last = currentData.lastTaskExpansionAt;
        if (config.skipMissedTasks || !TaskDate.isValidTimestamp(last) ||
            last >= now.getTime()) return [];

        const lastDate = new Date(last);
        const lastDateKey = TaskDate.toKey(lastDate);
        const todayKey = TaskDate.toKey(now);
        if (lastDateKey >= todayKey) return []; // 当日分は通常展開に任せる

        const lastTime = TaskDate.toTimeKey(lastDate);
        const todos = [...currentData.todos];
        const originalCount = todos.length;

        // 端末のローカル暦で最大1〜6日を遡る。今日自身は含めない
        for (let offset = config.maxMissedTaskDays; offset >= 1; offset--) {
            const date = new Date(now);
            date.setDate(date.getDate() - offset);
            const key = TaskDate.toKey(date);
            if (key < lastDateKey || key >= todayKey) continue;

            // 最終展開日は、最後に判定した分より後の開始予定だけを対象にする
            const eligible = todo => todo.isCarryOver &&
                (key !== lastDateKey || todo.start > lastTime);
            const day = date.getDay();

            TodoStore.data[day].filter(eligible).forEach(todo =>
                this._expandScheduledTodo(todo, 'fromWeeklyId', key, todos)
            );
            if (TodoStore.dailyActiveDays.includes(day)) {
                TodoStore.dailyData.filter(eligible).forEach(todo =>
                    this._expandScheduledTodo(todo, 'fromDailyId', key, todos)
                );
            }
        }

        return todos.slice(originalCount);
    },

    // --------------------------------------------------------
    // 7. 画面の再計算・再描画 (View Update & Automation)
    // --------------------------------------------------------
    // セクション配置・表示モードとは独立して、同じTodo配列から表示対象を抽出する。
    getVisibleTodos(todos, now) {
        const todayKey = TaskDate.toKey(now);
        const time = TaskDate.toTimeKey(now);
        const incomplete = [], completed = [], future = [];
        for (const todo of todos) {
            if (todo.isFullCompleted || todo.isDeleted) continue;
            if (todo.scheduledDate === todayKey && TaskSchedule.isSkipSuppressed(todo) && !TaskDate.isReservable(todo)) continue;
            if (TaskSchedule.isUpcomingOrSkipped(todo, now)) {
                if (!todo.isCompleted) future.push(todo);
            } else if (todo.isCompleted) {
                completed.push(todo);
            } else if (todo.scheduledDate !== todayKey || todo.isCarryOver || todo.start <= time) {
                incomplete.push(todo);
            }
        }
        return { incomplete, completed, future };
    },

    // 確認対象はIDで保持し、分が変わって描画し直しても強調を維持する。
    highlightFutureTodos(ids, now = new Date()) {
        const visible = new Set(this.getVisibleTodos(TodoStore.currentData.todos, now).future.map(todo => todo.id));
        this.highlightedFutureIds = new Set([...ids].filter(id => visible.has(id)));
        const first = TodoRenderer.applyFutureHighlights(this.highlightedFutureIds);
        TodoRenderer.scrollToFutureRow(first);
    },

    clearFutureHighlights() {
        if (!this.highlightedFutureIds.size) return;
        this.highlightedFutureIds.clear();
        TodoRenderer.applyFutureHighlights(this.highlightedFutureIds);
    },

    // 操作によって新しく元の適用を失った予約だけを追加し、その後は有効な対象に絞る。
    // 確認済みの注意行は黄色のまま保持するが、毎分の更新でトーストを再発行しない。
    syncScheduleReviewToast(now, previousMissingFutureIds = null) {
        if (!previousMissingFutureIds && !this.scheduleReviewIds.size && !this.scheduleReviewKey) return;
        const missing = TaskSchedule.getMissingFutureIds(now);
        if (previousMissingFutureIds) {
            for (const id of missing) {
                if (!previousMissingFutureIds.has(id)) this.scheduleReviewIds.add(id);
            }
        }
        for (const id of this.scheduleReviewIds) {
            if (!missing.has(id)) this.scheduleReviewIds.delete(id);
        }

        const key = this.scheduleReviewIds.size ? JSON.stringify([...this.scheduleReviewIds].sort()) : '';
        if (key === this.scheduleReviewKey) return;
        this.scheduleReviewKey = key;

        const id = 'schedule-review', group = 'operation-result';
        ToastManager.removeWhere(candidate => candidate === id, group);
        if (!key) return;

        const clearReview = () => {
            this.scheduleReviewIds.clear();
            this.scheduleReviewKey = '';
        };
        ToastManager.show({
            id, group, variant: 'attention',
            title: '変更済みの予定が残っています',
            message: '元のスケジュールが適用されなくなった未来のTodoが' + this.scheduleReviewIds.size + '件あります。',
            onDismiss: toast => {
                clearReview();
                ToastManager.remove(id, { group, toast });
            },
            buttonAction: {
                label: '確認する',
                onActivate: () => {
                    const ids = [...this.scheduleReviewIds];
                    clearReview();
                    // 他のモーダルを勝手に閉じず、背面ロック解除後に最新の対象へ移動する。
                    ModalManager.whenAllClosed(() => {
                        const now = new Date();
                        const missing = TaskSchedule.getMissingFutureIds(now);
                        const targets = ids.filter(id => missing.has(id));
                        if (targets.length) this.highlightFutureTodos(targets, now);
                    });
                }
            }
        });
    },

    // 操作結果の競合案内は通常通知と独立。元ごとに未確認分を集約する。
    showSkipConflict(ref, ids, now = new Date()) {
        if (!ids.size) return;
        const id = 'skip-conflict-' + ref.sourceKey + '-' + ref.sourceId + '-' + ref.dayIdx;
        const previous = this.skipConflictNotices.get(id);
        this.skipConflictNotices.set(id, {
            ref: { ...ref }, ids: new Set([...(previous?.ids || []), ...ids]),
            key: previous?.key || ''
        });
        this.syncSkipConflictToasts(now);
    },

    syncSkipConflictToasts(now) {
        const group = 'skip-conflict';
        for (const [id, notice] of this.skipConflictNotices) {
            const relevant = TaskSchedule.getSkipConflictIds(notice.ref, now);
            notice.ids = new Set([...notice.ids].filter(target => relevant.has(target)));
            const key = JSON.stringify([...notice.ids].sort());
            if (!notice.ids.size) {
                this.skipConflictNotices.delete(id);
                ToastManager.removeWhere(candidate => candidate === id, group);
                continue;
            }
            if (notice.key === key) continue;
            notice.key = key;
            ToastManager.removeWhere(candidate => candidate === id, group);

            const dismiss = () => this.skipConflictNotices.delete(id);
            const navigate = destination => {
                const targets = [...notice.ids];
                dismiss();
                ModalManager.whenAllClosed(() => {
                    const now = new Date();
                    const latest = TaskSchedule.getSkipConflictIds(notice.ref, now);
                    const remaining = targets.filter(target => latest.has(target));
                    if (!remaining.length) return;
                    if (destination === 'settings') {
                        this.openScheduleSkip(notice.ref.dayIdx, notice.ref.sourceId);
                    } else {
                        this.highlightFutureTodos(remaining, now);
                    }
                });
            };
            ToastManager.show({
                id, group, variant: 'attention',
                title: '変更した予定がスキップ対象です',
                message: 'スキップ期間に変更済みの予定が' + notice.ids.size +
                    '件含まれています。予定は保持されますが、スキップが優先されます。',
                onDismiss: toast => {
                    dismiss();
                    ToastManager.remove(id, { group, toast });
                },
                buttonActions: [
                    { label: 'スキップ設定へ', onActivate: () => navigate('settings') },
                    { label: '変更した日程へ', onActivate: () => navigate('future') }
                ]
            });
        }
    },

    // この関数は「手動でデータが変更された時」または「分が変わった時（自動）」に呼ばれる。
    updateView(now = new Date(), { checkNotifications = true, previousMissingFutureIds = null } = {}) {
        const currentDay = now.getDay(); // 0:日 〜 6:土
        const todayStr = now.toDateString();
        const scheduledDate = TaskDate.toKey(now);

        // 現在のUIの表示設定（並び順・表示モード）を取得
        const sortCurrent = document.querySelector('#sort-current').value;
        const sortFuture = document.querySelector('#sort-future').value;
        const sortWeek = document.querySelector('#sort-week').value;
        const sortDaily = document.querySelector('#sort-daily').value;
        const time = now.getHours().toString().padStart(2, '0') + ":" + now.getMinutes().toString().padStart(2, '0');
        const viewMode = document.getElementById('current-view-mode').value;
        ChoiceMenu.refresh();

        // 保存済みのデータを基準に未展開分を判定し、日替わり前の履歴で重複を防ぐ
        const currentData = TodoStore.currentData;
        const isDayChanged = currentData.date !== todayStr;
        const missedTodos = this._collectMissedTodos(now, currentData);

        // 【自動処理A】日替わり処理（既存の持ち越し分には最大保存日数を適用しない）
        let todos = isDayChanged
            ? currentData.todos.filter(t =>
                t.scheduledDate === scheduledDate || TaskDate.isFuture(t.scheduledDate, scheduledDate) ||
                (!t.isCompleted && !t.isFullCompleted && !t.isDeleted && t.isCarryOver)
            )
            : [...currentData.todos];

        todos.push(...missedTodos);
        let removedDailyTodoIds = [];

        // スキップ中の当日同期対象は撤去し、変更予約は予定日中だけ保持する。
        // 前回画面の日付より前の既存持ち越しは、現在の期間設定で遡って消さない。
        const previousDay = TaskDate.fromStoredDate(currentData.date);
        const suppressedTodoIds = [];
        todos = todos.filter(todo => {
            if (!TaskSchedule.isSkipSuppressed(todo)) return true;
            if (todo.scheduledDate === scheduledDate) {
                suppressedTodoIds.push(todo.id);
                return !TaskSchedule.canSync(todo, scheduledDate);
            }
            if (isDayChanged && todo.scheduledDate < scheduledDate && todo.scheduledDate >= previousDay) {
                suppressedTodoIds.push(todo.id);
                return false;
            }
            return true;
        });

        // 【自動処理B・C】当日分の通常展開（過去分とは別の条件）
        const isStarted = todo => todo.start <= time &&
            !(todo.taskType === 'duration' && todo.hasTime && todo.end <= time);

        TodoStore.data[currentDay].filter(isStarted).forEach(todo =>
            this._expandScheduledTodo(todo, 'fromWeeklyId', scheduledDate, todos)
        );

        if (TodoStore.dailyActiveDays.includes(currentDay)) {
            TodoStore.dailyData.filter(isStarted).forEach(todo =>
                this._expandScheduledTodo(todo, 'fromDailyId', scheduledDate, todos)
            );
        } else {
            // 適用曜日から外した場合も、同期対象の当日分だけ撤去する。
            // 完了済みなどの展開済み情報は残し、再適用時の重複展開を防ぐ。
            const { remainingTodos, removedTodoIds } = TaskManager.partitionCurrentTodos(
                todos, t => t.fromDailyId && TaskSchedule.canSync(t, scheduledDate)
            );
            todos = remainingTodos;
            removedDailyTodoIds = removedTodoIds;
        }

        // 最終展開日時とTodoを同時に保存（端末の時計が戻った場合は記録を巻き戻さない）
        const last = currentData.lastTaskExpansionAt;
        const lastTaskExpansionAt = TaskDate.isValidTimestamp(last)
            ? Math.max(last, now.getTime()) : now.getTime();
        TodoStore.saveCurrent({
            ...currentData,
            date: todayStr,
            todos,
            lastTaskExpansionAt,
            // 曜日再設定用のIDは当日限り。日替わり時に古い記録を破棄する。
            weeklyDayCopyHistory: TaskSchedule.getWeeklyDayCopyHistory(currentData, scheduledDate)
        });

        // 展開済み記録と最終日時の保存後にだけ、期限切れ期間を整理する。
        // 保存に失敗した場合は期間が残るため、次回も同じ判定を再試行できる。
        TaskSchedule.clearExpiredSkipPeriods(scheduledDate);

        // 適用曜日の変更・スキップで不要になった通知を、保存後に消去する。
        TodoNotifier.clearTodoNotifications([...removedDailyTodoIds, ...suppressedTodoIds]);
        if (isDayChanged) {
            TodoNotifier.clearPreviousDayNotifications(todos, scheduledDate);
        }

        // 展開済みデータに対して通知を即時判定する。
        // 終了通知が自動完了によって取りこぼされないように、必ず先に行う。
        if (checkNotifications) TodoNotifier.check(CheckButtonInteraction.notificationTargets(TodoStore.currentData.todos), now);

        // 【自動処理D】当日分の時間経過タイプだけを自動完了
        let autoCompleted = false;
        TodoStore.currentData.todos.forEach(t => {
            if (t.scheduledDate === scheduledDate &&
                !t.isCompleted && !t.isFullCompleted && !t.isDeleted &&
                !TaskSchedule.isSkipSuppressed(t) &&
                t.taskType === 'duration' && t.hasTime && t.end !== "23:59" && t.end <= time) {
                t.isCompleted = true;
                t.completedTime = t.end;
                autoCompleted = true;
            }
        });
        if (autoCompleted) TodoStore.saveCurrent(TodoStore.currentData);
        this.lastUpdatedMinute = time;

        // 【描画準備】データをソート（並び替え）する
        const sortedFullData = {};
        for (let i = 0; i < 7; i++) {
            sortedFullData[i] = TaskSort.sort(TodoStore.data[i], sortWeek);
        }

        const visible = this.getVisibleTodos(TodoStore.currentData.todos, now);

        // 各リストの抽出と描画を分離しているため、将来のセクション統合にも対応しやすい。
        TodoRenderer.renderCurrent(viewMode === 'completed' ? visible.completed : visible.incomplete,
            sortCurrent, viewMode, now);
        CheckButtonInteraction.sync();
        const futureIds = new Set(visible.future.map(todo => todo.id));
        for (const id of this.highlightedFutureIds) {
            if (!futureIds.has(id)) this.highlightedFutureIds.delete(id);
        }
        TodoRenderer.renderFuture(visible.future, sortFuture, now, this.highlightedFutureIds);
        TodoRenderer.renderGrid(sortedFullData, this.days, currentDay);
        TodoRenderer.renderDaily(TodoStore.dailyData, TodoStore.dailyActiveDays, sortDaily);
        this.syncScheduleReviewToast(now, previousMissingFutureIds);
        this.syncSkipConflictToasts(now);
    }
};

// スクリプト読み込みの最後に、自動的にアプリを起動する
App.init();
