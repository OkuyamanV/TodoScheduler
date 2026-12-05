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

    // メインループの間隔（通常時は10秒ごと、通知が迫っている時は1秒ごとに早回しする）
    BASE_INTERVAL: 10000,
    SHORT_INTERVAL: 1000,
    currentInterval: 10000,
    timerId: null,

    // --------------------------------------------------------
    // 1. 初期化処理 (Initialization)
    // --------------------------------------------------------
    init() {
        // 各種機能（エフェクトエンジン、各モーダル）の初期化
        SoundManager.initUnlock();
        EffectManager.init();
        TodoModal.init();
        DayCopyModal.init();
        NotifySettingsModal.init();

        // ユーザー操作のイベントリスナーを登録
        this.bindEvents();

        // アプリ起動時の「現在時刻」を記録
        const now = new Date();
        this.lastUpdatedMinute = now.getHours().toString().padStart(2, '0') + ":" + now.getMinutes().toString().padStart(2, '0');

        // 日替わり処理より前に旧バージョンのタスクの予定日を補間する
        TodoStore.migrateScheduledDates();

        // 最初の画面描画を実行し、メインループ（タイマー）をスタート
        this.updateView(now);
        this.scheduleNextTick(1000);
    },

    // --------------------------------------------------------
    // 2. イベントの紐付け (Event Binding)
    // --------------------------------------------------------
    bindEvents() {
        // [オーディオ制約の解除] 
        // ブラウザの仕様で、ユーザーが画面をクリックするまで音が出せないため、最初のクリックでロックを解除する
        const unlockAudio = () => {
            if (typeof CelebrationEngine !== 'undefined' && CelebrationEngine.ctx.state === 'suspended') {
                CelebrationEngine.ctx.resume();
            }
            document.removeEventListener('click', unlockAudio);
        };
        document.addEventListener('click', unlockAudio);

        // 各セクションの「並び替え」ラジオボタンが変更されたら即座に画面を再描画
        document.querySelectorAll('input[name="sort-current"], input[name="sort-week"], input[name="sort-daily"]').forEach(input => {
            input.onchange = () => { this.updateView(); };
        });

        // 日間スケジュールの「適用曜日」ボタンのトグル（ON/OFF）処理
        document.querySelectorAll('#daily-header-days .day-btn').forEach(btn => {
            btn.onclick = () => {
                const idx = parseInt(btn.dataset.idx);
                let activeDays = [...TodoStore.dailyActiveDays];
                if (activeDays.includes(idx)) {
                    activeDays = activeDays.filter(d => d !== idx); // 選択解除
                } else {
                    activeDays.push(idx); // 選択追加
                }
                TodoStore.saveDailyActiveDays(activeDays);
                this.updateView();
            };
        });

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

    // 特定の曜日データを別の曜日にコピーするモーダル
    openCopyModal(dIdx, todoId) { DayCopyModal.open(dIdx, todoId); },

    // 新規タスクの追加
    addTodo(idx, isCurrent = false) {
        // どのモード（単発か、週間か）で追加しようとしているかをContextに記録
        this.currentContext = { dayIdx: idx, todoId: null, isAdhoc: isCurrent, isDaily: false };
        if (isCurrent) {
            // 今日のタスク（単発）を追加する場合は、開始時間を「現在時刻」でロックする
            const now = new Date();
            const currentTime = now.getHours().toString().padStart(2, '0') + ":" + now.getMinutes().toString().padStart(2, '0');
            TodoModal.open(idx, null, { startTime: currentTime, isStartLocked: true });
        } else {
            TodoModal.open(idx);
        }
    },

    // 日間（ルーチン）タスクの追加
    addDailyTodo() {
        this.currentContext = { dayIdx: null, todoId: null, isAdhoc: false, isDaily: true };
        TodoModal.open(null);
    },

    // 週間タスクの編集
    editTodo(dIdx, todoId) {
        let todo = TodoStore.data[dIdx].find(t => t.id === todoId) || TodoStore.currentData.todos.find(t => t.id === todoId);
        this.currentContext = { dayIdx: dIdx, todoId: todoId, isAdhoc: !!(todo && todo.isAdhoc), isDaily: false };
        TodoModal.open(dIdx, todoId, { isStartLocked: !!(todo && todo.isAdhoc) });
    },

    // 日間（ルーチン）タスクの編集
    editDailyTodo(todoId) {
        this.currentContext = { dayIdx: null, todoId: todoId, isAdhoc: false, isDaily: true };
        TodoModal.open(null, todoId);
    },

    // 今日のタスク（Current）の直接編集
    editCurrentTodo(todoId) {
        let todo = TodoStore.currentData.todos.find(t => t.id === todoId);
        if (!todo) return;
        this.currentContext = { dayIdx: null, todoId: todoId, isAdhoc: !!todo.isAdhoc, isDaily: !!todo.fromDailyId, isCurrentEdit: true };
        TodoModal.open(null, todoId, { isStartLocked: true });
    },

    // 完了/削除済みタスクを「未完了」に復活させる（実質的には現在時刻からの単発タスクとして再作成）
    revertToIncomplete(todoId) {
        let todo = TodoStore.currentData.todos.find(t => t.id === todoId);
        if (!todo) return;
        this.currentContext = { dayIdx: null, todoId: todoId, isAdhoc: !!todo.isAdhoc, isDaily: !!todo.fromDailyId, isRevert: true };
        TodoModal.open(null, todoId, { isStartLocked: true, isRevert: true });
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
    completeTodo(todoId) { TaskManager.completeTodo(todoId); },
    deleteCurrentTodo(todoId) { TaskManager.deleteCurrentTodo(todoId); },
    confirmFullComplete(todoId) { TaskManager.confirmFullComplete(todoId); },
    confirmAllFullComplete() { TaskManager.confirmAllFullComplete(); },

    // --------------------------------------------------------
    // 5. メインループ・システム稼働 (System Loop)
    // --------------------------------------------------------

    // 定期的に実行される「心臓部」。時間経過の監視と通知を行う。
    tick() {
        const now = new Date();
        const currentTime = now.getHours().toString().padStart(2, '0') + ":" + now.getMinutes().toString().padStart(2, '0');
        const isDayChanged = TodoStore.currentData.date !== now.toDateString();

        // 日替わり時のみ通知判定より先に持ち越し・通知整理・タスク展開を行う
        if (isDayChanged) {
            this.lastUpdatedMinute = currentTime;
            this.updateView(now);
        }

        // 通知システムに「今、通知すべきタスクはあるか？」をチェックさせる
        const reqShortInterval = TodoNotifier.check(TodoStore.currentData.todos, now);

        // 通常時は従来どおり、通知判定の後に再計算・再描画する
        // （時間経過タイプの終了通知が自動完了より先に行われるようにする）
        if (!isDayChanged && this.lastUpdatedMinute !== currentTime) {
            this.lastUpdatedMinute = currentTime;
            this.updateView(now);
        }

        // 通知が直前に迫っている場合はチェック頻度を上げ（1秒間隔）、そうでない場合は通常（10秒間隔）に戻す
        if (typeof reqShortInterval === 'number') {
            this.currentInterval = reqShortInterval;
        } else {
            this.currentInterval = reqShortInterval ? this.SHORT_INTERVAL : this.BASE_INTERVAL;
        }
        this.scheduleNextTick(this.currentInterval);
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
        if (todos.some(todo =>
            todo[sourceKey] === source.id && todo.scheduledDate === scheduledDate
        )) return;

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
    // この関数は「手動でデータが変更された時」または「分が変わった時（自動）」に呼ばれる。
    updateView(now = new Date()) {
        const currentDay = now.getDay(); // 0:日 〜 6:土
        const todayStr = now.toDateString();
        const scheduledDate = TaskDate.toKey(now);

        // 現在のUIの表示設定（並び順・表示モード）を取得
        const sortCurrent = document.querySelector('input[name="sort-current"]:checked').value;
        const sortWeek = document.querySelector('input[name="sort-week"]:checked').value;
        const sortDaily = document.querySelector('input[name="sort-daily"]:checked').value;
        const time = now.getHours().toString().padStart(2, '0') + ":" + now.getMinutes().toString().padStart(2, '0');
        const viewMode = document.getElementById('current-view-mode').value;

        // 保存済みのデータを基準に未展開分を判定し、日替わり前の履歴で重複を防ぐ
        const currentData = TodoStore.currentData;
        const isDayChanged = currentData.date !== todayStr;
        const missedTodos = this._collectMissedTodos(now, currentData);

        // 【自動処理A】日替わり処理（既存の持ち越し分には最大保存日数を適用しない）
        let todos = isDayChanged
            ? currentData.todos.filter(t =>
                t.scheduledDate === scheduledDate ||
                (!t.isCompleted && !t.isFullCompleted && !t.isDeleted && t.isCarryOver)
            )
            : [...currentData.todos];

        todos.push(...missedTodos);

        // 【自動処理B】当日分の時間経過タイプだけを自動完了
        todos.forEach(t => {
            if (t.scheduledDate === scheduledDate &&
                !t.isCompleted && !t.isFullCompleted && !t.isDeleted &&
                t.taskType === 'duration' && t.hasTime && t.end !== "23:59" && t.end <= time) {
                t.isCompleted = true;
                t.completedTime = t.end;
            }
        });

        // 【自動処理C・D】当日分の通常展開（過去分とは別の条件）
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
            // 日間スケジュールの適用曜日から外した場合、当日分だけ撤去
            todos = todos.filter(t => !(t.fromDailyId && t.scheduledDate === scheduledDate));
        }

        // 最終展開日時とTodoを同時に保存（端末の時計が戻った場合は記録を巻き戻さない）
        const last = currentData.lastTaskExpansionAt;
        const lastTaskExpansionAt = TaskDate.isValidTimestamp(last)
            ? Math.max(last, now.getTime()) : now.getTime();
        TodoStore.saveCurrent({
            ...currentData,
            date: todayStr,
            todos,
            lastTaskExpansionAt
        });

        if (isDayChanged) {
            TodoNotifier.clearPreviousDayNotifications(todos, scheduledDate);
        }

        // 【描画準備】データをソート（並び替え）する
        const sortedFullData = {};
        for (let i = 0; i < 7; i++) {
            sortedFullData[i] = [...TodoStore.data[i]].sort((a, b) => a[sortWeek].localeCompare(b[sortWeek]));
        }

        // 【描画準備】現在の表示モード（未完了/完了）に合わせて「今日のリスト」をフィルタリング
        let currentVisible = [];
        if (viewMode === 'incomplete') {
            // 未完了モード：完了・削除済みは非表示。開始時刻の制御は当日分にのみ適用する
            currentVisible = TodoStore.currentData.todos.filter(t => {
                if (t.isCompleted || t.isFullCompleted || !!t.isDeleted) return false;
                if (t.scheduledDate === scheduledDate && !t.isCarryOver && t.start > time) return false;
                return true;
            });
        } else {
            // 完了モード：完了フラグが立っており、かつ「完全完了」「削除」されていないものだけ表示
            currentVisible = TodoStore.currentData.todos.filter(t => t.isCompleted && !t.isFullCompleted && !t.isDeleted);
        }

        // --------------------------------------------------------
        // 8. レンダリングの実行（TodoRendererへ描画を依頼）
        // --------------------------------------------------------
        TodoRenderer.renderCurrent(currentVisible, sortCurrent, viewMode, now);
        TodoRenderer.renderGrid(sortedFullData, this.days, currentDay);
        TodoRenderer.renderDaily(TodoStore.dailyData, TodoStore.dailyActiveDays, sortDaily);
    }
};

// スクリプト読み込みの最後に、自動的にアプリを起動する
App.init();