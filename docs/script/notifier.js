/* ============================
   TodoNotifier: 通知判定・通知履歴・未確認状態の管理
   目的: 通知の発生と確認状態を管理し、表示・サウンドの処理を各 Manager に委譲する
   ============================ */
const TodoNotifier = {
    // --------------------------------------------------------
    // 1. 状態管理（State Management）
    // --------------------------------------------------------

    // 通知済みの開始通知（トーストの表示状態とは無関係、ページ更新時に初期化）
    // 終了通知の履歴は従来通り Todo の endNotified で管理・保存する。
    notifiedStartIds: new Set(),

    // 未確認の通知ID（開始・終了・システム）。タブ点滅の判定に使用する。
    unreadNotificationIds: new Set(),

    // タブ点滅用の元のページタイトルと、点滅用タイマーID
    originalTitle: document.title,
    blinkInterval: null,
    initialized: false,
    initialCheckComplete: false,

    init() {
        if (this.initialized) return;
        this.initialized = true;

        // 非表示時は次のユーザー操作で未確認状態を解除。
        // キャプチャ段階で処理し、その操作自体で新たに発生する通知は確認済みにしない。
        const acknowledge = event => {
            if (event.isTrusted === false || this.isToastEnabled() || !this.unreadNotificationIds.size) return;
            this.clearUnreadNotifications();
        };
        document.addEventListener('pointerdown', acknowledge, { capture: true, passive: true });
        document.addEventListener('keydown', acknowledge, { capture: true });
        document.addEventListener('wheel', acknowledge, { capture: true, passive: true });
    },

    isToastEnabled() {
        return TodoStore.notifyConfig.showToast !== false;
    },

    // 設定が確定した時だけ呼ぶ。通知履歴・音のキューには触れない。
    applyToastSetting(previousEnabled) {
        const enabled = this.isToastEnabled();
        if (previousEnabled === enabled) return;

        if (enabled) {
            // 非表示中の通知を遡って再表示しない。確認済みとして扱う。
            this.clearUnreadNotifications();
        } else {
            // 通知トーストだけ閉じる。未確認状態は次の操作まで保持する。
            ToastManager.removeWhere(() => true, "todo-notification");
        }
    },

    // 設定画面のプレビューなどで「通知が鳴るか」をテストするためのダミー通知
    requestPermission() {
        this.send("通知設定", "通知が有効になりました。", "system", SoundSettings.defaults.endSound);
    },

    isStartNotification(id) {
        return id !== 'system' && !id.startsWith('end-');
    },

    // 削除・編集で不要になったTodoの開始/終了通知を一括で整理する。
    // 手動でトーストを閉じる処理とは異なり、通知履歴も消去する。
    clearTodoNotifications(todoIds) {
        const targetIds = new Set(todoIds.filter(id => id && id !== 'system'));
        if (!targetIds.size) return;

        const notificationIds = new Set();
        for (const todoId of targetIds) {
            this.notifiedStartIds.delete(todoId);
            notificationIds.add(todoId);
            notificationIds.add('end-' + todoId);
        }

        // 先に未確認状態を整理し、トースト消去時のコールバックによる重複更新を防ぐ。
        for (const id of notificationIds) {
            this.unreadNotificationIds.delete(id);
        }
        ToastManager.removeWhere(id => notificationIds.has(id), "todo-notification");
        this.updateBlinkingState();
    },

    // 編集直後の通知チェックを妨げないよう、古い通知を即時除去する。
    resetNotification(todoId, { preserveStart = false } = {}) {
        // 開始時刻が変わらない特定日編集では、確認済みの開始通知を再発行しない。
        const alreadyStarted = preserveStart && this.notifiedStartIds.has(todoId);
        this.clearTodoNotifications([todoId]);
        if (alreadyStarted) this.notifiedStartIds.add(todoId);
    },

    // 日替わり時、当日のタスク以外の通知・履歴・未確認状態を整理する。
    clearPreviousDayNotifications(todos, todayKey) {
        const todayIds = new Set(
            todos.filter(t => t.scheduledDate === todayKey).map(t => t.id)
        );
        const isPreviousDay = id => {
            if (id === 'system') return false;
            const todoId = id.startsWith('end-') ? id.slice('end-'.length) : id;
            return !todayIds.has(todoId);
        };

        for (const id of this.notifiedStartIds) {
            if (!todayIds.has(id)) this.notifiedStartIds.delete(id);
        }
        for (const id of this.unreadNotificationIds) {
            if (isPreviousDay(id)) this.unreadNotificationIds.delete(id);
        }

        // システム通知は日替わり処理の対象外。
        ToastManager.removeWhere(isPreviousDay, "todo-notification");
        this.updateBlinkingState();
    },

    // --------------------------------------------------------
    // 2. 通知の発行・確認 (Send / Read)
    // --------------------------------------------------------

    send(title, message, todoId, soundType, { inApp = true, sound = soundType !== 'none' } = {}) {
        // 開始通知は表示の有無にかかわらず、一度だけ発行する。
        const isStart = this.isStartNotification(todoId);
        if (isStart) {
            if (this.notifiedStartIds.has(todoId)) return;
            this.notifiedStartIds.add(todoId);
        }

        // 通知の発生を記録し、サウンドと表示をそれぞれの Manager に委譲する。
        if (sound) SoundManager.playNotifier(soundType, isStart ? 'start' : 'end');
        if (inApp) {
            this.unreadNotificationIds.add(todoId);
            if (this.isToastEnabled()) this.showNotification(title, message, todoId);
            this.updateBlinkingState();
        }
    },

    // トーストの生成・表示状態・アニメーションは ToastManager が管理する。
    showNotification(title, message, todoId) {
        ToastManager.show({
            id: todoId,
            group: "todo-notification",
            highlightNew: this.initialCheckComplete && todoId !== "system",
            title,
            message,
            onDismiss: toast => this.dismiss(todoId, toast),
            onRemoved: () => {
                // 同じIDのトーストが複数ある場合は最後の消去まで未確認扱い。
                if (this.isToastEnabled() && !ToastManager.has(todoId, "todo-notification")) {
                    this.markNotificationRead(todoId);
                }
            }
        });
    },

    // 確認済みにする。通知履歴には影響させない。
    markNotificationRead(todoId) {
        if (this.unreadNotificationIds.delete(todoId)) this.updateBlinkingState();
    },

    // 全通知を確認済みにする（トーストの消去や通知履歴の初期化は行わない）。
    clearUnreadNotifications() {
        this.unreadNotificationIds.clear();
        this.updateBlinkingState();
    },

    // ユーザーによる消去・タスク完了時の開始通知の復活を防ぐ。
    dismiss(todoId, toast = null) {
        if (this.isStartNotification(todoId)) this.notifiedStartIds.add(todoId);
        this.removeNotification(todoId, toast);
    },

    removeNotification(todoId, toast = null) {
        ToastManager.remove(todoId, { toast, group: "todo-notification" });
        // 表示がなければ即座に確認済み。表示中なら従来通り消去完了時に更新する。
        if (!ToastManager.has(todoId, "todo-notification")) {
            this.markNotificationRead(todoId);
        }
    },

    // --------------------------------------------------------
    // 3. メインループからの監視処理 (Check Routine)
    // --------------------------------------------------------

    // 当日分の通知を全件判定する。サウンドの再生時間・再生結果には依存しない。
    check(todos, now = new Date()) {
        const todayKey = TaskDate.toKey(now);
        const currentTime = TaskDate.toTimeKey(now);
        const config = TodoStore.notifyConfig;
        const endNotifications = [];
        const startNotifications = [];
        const finishedTodos = [];

        for (const t of todos) {
            // 当日の未完了タスクのみ開始・終了通知の対象。
            if (t.scheduledDate !== todayKey ||
                t.isCompleted || t.isFullCompleted || t.isDeleted ||
                TaskSchedule.isSkipSuppressed(t)) continue;

            const isRunning = t.start <= currentTime && t.end > currentTime;
            const isFinished = t.end <= currentTime;
            const start = NotificationSettings.resolve(t.notifyOverride, config, 'start');
            const end = NotificationSettings.resolve(t.notifyOverride, config, 'end');
            const shouldNotifyStart = start.inApp || start.sound;
            const shouldNotifyEnd = end.inApp || end.sound;

            if (isFinished) {
                finishedTodos.push(t);
                if (shouldNotifyEnd && t.hasTime && t.end !== "23:59" && !t.endNotified) {
                    endNotifications.push({ todo: t, methods: end });
                }
            } else if (isRunning && shouldNotifyStart &&
                !this.notifiedStartIds.has(t.id)) {
                startNotifications.push({ todo: t, methods: start });
            }
        }

        // 全終了通知のフラグを一度に保存してから通知する。
        if (endNotifications.length) {
            const previous = endNotifications.map(({ todo }) => todo.endNotified);
            endNotifications.forEach(({ todo }) => { todo.endNotified = true; });
            try {
                TodoStore.saveCurrent(TodoStore.currentData);
            } catch (error) {
                endNotifications.forEach(({ todo }, i) => { todo.endNotified = previous[i]; });
                throw error;
            }
        }

        // 配列上の並びに関係なく、終了通知を全件送ってから開始通知を送る。
        for (const { todo: t, methods } of endNotifications) {
            this.send("⏱ Todo終了の時間です", `${t.name} の終了時間になりました。`, `end-${t.id}`, methods.soundId, methods);
        }
        for (const t of finishedTodos) {
            this.notifiedStartIds.delete(t.id);
            if (this.unreadNotificationIds.has(t.id) || ToastManager.has(t.id, "todo-notification")) {
                this.removeNotification(t.id);
            }
        }
        for (const { todo: t, methods } of startNotifications) {
            const timeDisplay = t.end === "23:59" ? `${t.start}～` : `${t.start}～${t.end}`;
            this.send("⏱ Todo開始の時間です", `${t.name} (${timeDisplay})`, t.id, methods.soundId, methods);
        }
        this.initialCheckComplete = true;
    },

    // --------------------------------------------------------
    // 4. ブラウザタブの点滅演出 (Blinking Tab Title)
    // --------------------------------------------------------

    // 未確認通知の有無だけで点滅を開始/停止する。
    updateBlinkingState() {
        if (this.unreadNotificationIds.size > 0) {
            this.startBlinking();
        } else {
            this.stopBlinking();
        }
    },

    // 1秒間隔でタブのタイトルを「【！】新着Todo」と元のタイトルで切り替える
    startBlinking() {
        if (this.blinkInterval) return; // 既に点滅中ならスキップ
        this.blinkInterval = setInterval(() => {
            document.title = document.title === "【！】新着Todo" ? this.originalTitle : "【！】新着Todo";
        }, 1000);
    },

    // タイトルの点滅を終了し、元のタイトルに戻す
    stopBlinking() {
        if (this.blinkInterval) {
            clearInterval(this.blinkInterval);
            this.blinkInterval = null;
        }
        document.title = this.originalTitle;
    }
};