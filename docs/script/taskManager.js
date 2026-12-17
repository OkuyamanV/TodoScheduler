/* ============================
   TaskManager: タスクデータの操作（作成・更新・削除・状態変更）を担うコントローラー
   目的: モーダル等からの入力を受け取り、TodoStoreのデータを安全に書き換えて画面を更新する
   ============================ */
const TaskManager = {
    // --------------------------------------------------------
    // タスクの保存・更新（新規作成＆編集のすべてをここで処理）
    // --------------------------------------------------------
    handleSave() {
        // 1. 入力フォームから各種設定値を取得
        const name = document.getElementById('input-todo-name').value;
        const { dayIdx, todoId, isAdhoc, isDaily, isRevert, isCurrentEdit, isFuture, dateOverride } = App.currentContext;
        const now = new Date();
        const todayKey = TaskDate.toKey(now);
        const isCarryOver = document.getElementById('input-is-carry-over').checked;
        const error = document.getElementById('todo-error-msg');
        error.style.display = 'none';
        error.textContent = '';

        // 未来のTodoは、保存時のローカル日付・編集対象を再検証する。
        let scheduledDate = todayKey;
        if (isFuture) {
            const input = document.getElementById('input-future-date');
            input.min = todayKey;
            scheduledDate = input.value;
            if (todoId !== null) {
                const oldTodo = TodoStore.currentData.todos.find(t => t.id === todoId);
                if (!this.isEditableFutureTodo(oldTodo, now)) {
                    error.textContent = '編集対象が未来のTodoではなくなりました。画面を閉じて確認してください。';
                    error.style.display = 'block';
                    return;
                }
                if ((oldTodo.fromDailyId || oldTodo.fromWeeklyId) && scheduledDate !== oldTodo.scheduledDate) {
                    error.textContent = 'スケジュール由来のTodoの予定日は変更できません';
                    error.style.display = 'block';
                    return;
                }
            }
            if (!TaskDate.isValidKey(scheduledDate) || scheduledDate < todayKey) {
                error.textContent = '予定日は今日以降の日付を設定してください';
                error.style.display = 'block';
                return;
            }
        }

        // 過去分の編集・復活では非表示のフォーム項目を参照しない。
        // モーダルを開いている間に日付を跨いだ場合も、保存時点の予定日で判定する。
        if (isCurrentEdit || isRevert) {
            const index = TodoStore.currentData.todos.findIndex(t => t.id === todoId);
            if (index === -1) {
                TodoModal.close();
                App.updateView(now);
                return;
            }
            const oldTodo = TodoStore.currentData.todos[index];
            if (TaskSchedule.isUpcomingOrSkipped(oldTodo, now)) {
                TodoModal.close();
                App.updateView(now);
                return;
            }
            if (isRevert && oldTodo.scheduledDate === todayKey &&
                TaskSchedule.isSkippedOnDate(TaskSchedule.getLinkedSource(oldTodo), todayKey)) {
                error.textContent = 'スキップ中の予定は、スキップ設定を解除してから未完了に戻してください';
                error.style.display = 'block';
                return;
            }
            if (isCurrentEdit && (oldTodo.isCompleted || oldTodo.isFullCompleted || oldTodo.isDeleted)) {
                error.textContent = '編集対象が現在の未完了Todoではなくなりました。画面を閉じて確認してください。';
                error.style.display = 'block';
                return;
            }
            if (TaskDate.isValidKey(oldTodo.scheduledDate) && oldTodo.scheduledDate < todayKey) {
                const updated = { ...oldTodo, name, isCarryOver };
                if (isRevert) {
                    Object.assign(updated, {
                        id: "id-" + Date.now() + Math.random().toString(36).substr(2, 5),
                        isCompleted: false, isFullCompleted: false, isDeleted: false,
                        endNotified: false, completedTime: null
                    });
                }
                TodoStore.currentData.todos[index] = updated;
                TodoStore.saveCurrent(TodoStore.currentData);
                TodoModal.close();
                App.updateView(now);
                return;
            }
        }

        const hasTime = document.getElementById('input-has-time').value === 'true';
        const taskType = document.getElementById('input-task-type').value;
        const notifyOverride = TodoModal.getNotificationSettings();

        // 時間の取得（時間指定なしの場合は内部的に "23:59" として扱う）
        const start = TodoModal.getTime('start');
        const end = hasTime ? TodoModal.getTime('end') : "23:59";

        const currentTime = TaskDate.toTimeKey(now);

        if (dateOverride) {
            const input = document.getElementById('input-future-date');
            input.min = todayKey;
            const result = this.saveDateOverride(dateOverride, input.value,
                { name, start, end, hasTime, taskType, isCarryOver, notifyOverride }, now);
            if (result.error) {
                error.textContent = result.error;
                error.style.display = 'block';
                return;
            }
            TodoModal.close();
            App.updateView(now);
            if (TaskSchedule.isSkipSuppressed(result.todo)) {
                App.showSkipConflict(dateOverride, new Set([result.todo.id]), now);
            }
            return;
        }

        // 2. 日時ルールは当日実体Todoと日間・週間テンプレートで共通化する。
        const timeError = this.getTimeValidationError(start, end, hasTime, taskType,
            (isCurrentEdit || isRevert || isAdhoc || isFuture) && scheduledDate === todayKey, now);
        if (timeError) {
            error.textContent = timeError;
            error.style.display = 'block';
            return;
        }

        // 3. 実行コンテキスト（今、どの画面の何のタスクを編集/作成しているか）を取得
        let targetId = todoId; // 既存タスクの編集ならそのIDを引き継ぐ

        // 終了時間が未来に変更されたかどうかの判定（通知フラグの再リセットに使用）
        const isFutureMove = (todoId !== null && end > currentTime);

        /* --- ここからコンテキストに応じた保存処理の分岐 --- */

        // 【分岐A】現在のタスク（今日のリスト）の直接編集
        if (isCurrentEdit) {
            const index = TodoStore.currentData.todos.findIndex(t => t.id === todoId);
            if (index !== -1) {
                const oldTodo = TodoStore.currentData.todos[index];
                const hasSource = !!(oldTodo.fromDailyId || oldTodo.fromWeeklyId);
                const rescheduled = start !== oldTodo.start &&
                    TaskDate.isFutureStart(oldTodo.scheduledDate, start, now);
                const resetNotification = rescheduled || isFutureMove;

                // 延期時は予定日・ID・出自を保持し、元スケジュールからの再展開を防止する。
                // 通常の同期中Todoは、開始時刻を実際に未来へ変更した場合だけ切り離す。
                TodoStore.currentData.todos[index] = TaskFactory.create({
                    ...oldTodo,
                    name, start, end, hasTime, taskType, isCarryOver, notifyOverride,
                    isAdhoc: rescheduled ? !hasSource : oldTodo.isAdhoc,
                    isScheduleDetached: oldTodo.isScheduleDetached || (rescheduled && hasSource),
                    endNotified: resetNotification ? false : oldTodo.endNotified
                });

                // 新しい開始時刻に通知できるよう、古い通知をリセットする。
                if (resetNotification && typeof TodoNotifier !== 'undefined') TodoNotifier.resetNotification(todoId);
            }
            TodoStore.saveCurrent(TodoStore.currentData);
            TodoModal.close();
            App.updateView(now);
            return; // ここで処理完了
        }

        // 【分岐B】完了/削除済みタスクを「未完了」に戻す（復活処理）
        if (isRevert) {
            const oldIndex = TodoStore.currentData.todos.findIndex(t => t.id === todoId);
            if (oldIndex === -1) {
                TodoModal.close();
                App.updateView(now);
                return;
            }
            const oldTodo = TodoStore.currentData.todos[oldIndex];
            const hasSource = !!(oldTodo.fromWeeklyId || oldTodo.fromDailyId);

            // 新しいIDで復活させるが、展開元IDと予定日は保持して重複展開を防ぐ。
            targetId = "id-" + Date.now() + Math.random().toString(36).substr(2, 5);
            const restored = TaskFactory.create({
                id: targetId, name, start, end, hasTime, taskType, isCarryOver, notifyOverride,
                isCompleted: false, isFullCompleted: false, isDeleted: false,
                endNotified: false, completedTime: null,
                isAdhoc: !!oldTodo.isAdhoc || !hasSource,
                fromWeeklyId: oldTodo.fromWeeklyId,
                fromDailyId: oldTodo.fromDailyId,
                scheduledDate: oldTodo.scheduledDate,
                isDateOverride: !!oldTodo.isDateOverride
            });

            // 未来へ未完了化する場合は、元の設定と一致していても同期から切り離す。
            // 現在に戻す場合は従来通り、保存内容が元スケジュールと一致する場合だけ再同期。
            restored.isScheduleDetached = hasSource &&
                (restored.isDateOverride || TaskDate.isFutureStart(restored.scheduledDate, start, now) ||
                    !TaskSchedule.canReconnect(restored, now));

            TodoStore.currentData.todos.splice(oldIndex, 1);
            TodoStore.currentData.todos.push(restored);
            TodoStore.saveCurrent(TodoStore.currentData);
            if (typeof TodoNotifier !== 'undefined') TodoNotifier.resetNotification(targetId);
            TodoModal.close();
            App.updateView(now);
            return;
        }

        // 【分岐C】単発タスク・延期したスケジュール由来の未来Todoの保存
        if (isAdhoc || isFuture) {
            if (todoId !== null) {
                // 既存の単発タスクの編集
                const index = TodoStore.currentData.todos.findIndex(t => t.id === todoId);
                if (index !== -1) {
                    const oldTodo = TodoStore.currentData.todos[index];
                    const currentEndNotified = oldTodo.endNotified;
                    TodoStore.currentData.todos[index] = TaskFactory.create({
                        ...oldTodo,
                        name, start, end, hasTime, taskType, isCarryOver, notifyOverride,
                        scheduledDate: isFuture ? scheduledDate : oldTodo.scheduledDate,
                        endNotified: (isFuture || isFutureMove) ? false : currentEndNotified
                    });
                    if ((isFuture || isFutureMove) && typeof TodoNotifier !== 'undefined') TodoNotifier.resetNotification(todoId);
                }
            } else {
                // 新規の単発タスクの作成
                targetId = "id-" + Date.now() + Math.random().toString(36).substr(2, 5);
                TodoStore.currentData.todos.push(TaskFactory.create({
                    id: targetId, name, start, end, hasTime, taskType, isAdhoc: true, isCarryOver, notifyOverride,
                    scheduledDate
                }));
            }
            TodoStore.saveCurrent(TodoStore.currentData);
        }

        // 【分岐D】日間スケジュール（ルーチン）の保存
        else if (isDaily) {
            if (todoId !== null) {
                // 1. 日間の大元データを更新
                const index = TodoStore.dailyData.findIndex(t => t.id === todoId);
                if (index !== -1) {
                    const oldDaily = TodoStore.dailyData[index];
                    TodoStore.dailyData[index] = TaskFactory.create({
                        ...oldDaily,
                        name, start, end, hasTime, taskType, isCarryOver, notifyOverride
                    });
                }

                // 2. 同期対象の当日分のコピーにのみ編集を反映する
                this._updateSyncedCurrentTodo('fromDailyId', todoId, todayKey, {
                    name, start, end, hasTime, taskType, isCarryOver, notifyOverride
                }, isFutureMove);
            } else {
                // 新規の日間タスク作成
                targetId = "id-" + Date.now() + Math.random().toString(36).substr(2, 5);
                TodoStore.dailyData.push(TaskFactory.create({
                    id: targetId, name, start, end, hasTime, taskType, isCarryOver, notifyOverride
                }));

                // 追加した瞬間に「今日のリスト」にもコピーを展開する
                TodoStore.currentData.todos.push(TaskFactory.create({
                    fromDailyId: targetId,
                    scheduledDate: todayKey,
                    name, start, end, hasTime, taskType, isCarryOver, notifyOverride
                }));
            }
            TodoStore.saveDaily(TodoStore.dailyData);
            TodoStore.saveCurrent(TodoStore.currentData);
        }

        // 【分岐E】週間スケジュールの保存（デフォルト）
        else {
            if (todoId !== null) {
                const context = App.currentContext;
                const edit = context.weeklyEdit || TaskSchedule.captureWeeklyEdit(dayIdx, todoId);
                if (!edit || !TodoStore.data[dayIdx]?.some(todo => todo.id === todoId)) {
                    TodoModal.close();
                    App.updateView(now);
                    return;
                }
                const settings = { name, start, end, hasTime, taskType, isCarryOver, notifyOverride };
                const changes = TaskSchedule.getChangedTaskSettings(edit.original, settings);
                const hasOtherMatch = edit.matchedIds.some((id, idx) => id && idx !== dayIdx);

                // 他曜日に適用する場合は確認後まで保存しない。
                if (context.weeklyEdit && hasOtherMatch && Object.keys(changes).length) {
                    WeeklyEditModal.open(edit, selectedDays => {
                        if (App.currentContext !== context) return;
                        this.saveWeeklyEdit(edit, settings, selectedDays);
                    });
                    return;
                }

                this.saveWeeklyEdit(edit, settings, [dayIdx]);
                return;
            } else {
                // 新規の週間タスク作成
                targetId = "id-" + Date.now() + Math.random().toString(36).substr(2, 5);
                TodoStore.data[dayIdx].push(TaskFactory.create({
                    id: targetId, name, start, end, hasTime, taskType, isCarryOver, notifyOverride
                }));

                // 編集中の曜日が「今日」であれば、即座に今日のリストにもコピーを展開する
                if (dayIdx === new Date().getDay()) {
                    TodoStore.currentData.todos.push(TaskFactory.create({
                        fromWeeklyId: targetId,
                        scheduledDate: todayKey,
                        name, start, end, hasTime, taskType, isCarryOver, notifyOverride
                    }));
                }
            }
            TodoStore.saveWeekly(TodoStore.data);
            TodoStore.saveCurrent(TodoStore.currentData);
        }

        // 4. 保存後の事後処理（通知リセット、モーダルを閉じる、再描画）
        if (typeof TodoNotifier !== 'undefined') TodoNotifier.resetNotification(targetId);
        TodoModal.close();
        App.updateView(now);
    },

    // 元テンプレートの期間だけを保存する。空欄2つは解除。
    saveSkipPeriod(ref, startDate, endDate, now = new Date()) {
        const source = TaskSchedule.getSource(ref);
        const error = TaskSchedule.validateSkipPeriod(startDate, endDate, source, now);
        if (error) return { error };
        const previous = TaskSchedule.getSkipPeriod(source);
        const period = startDate ? { startDate, endDate } : null;
        if ((previous?.startDate || '') === startDate && (previous?.endDate || '') === endDate) {
            return { changed: false, period };
        }
        const updated = { ...source };
        if (period) updated.skipPeriod = period;
        else delete updated.skipPeriod;
        if (ref.sourceKey === 'fromDailyId') {
            TodoStore.saveDaily(TodoStore.dailyData.map(t => t.id === source.id ? updated : t));
        } else {
            const day = ref.dayIdx;
            TodoStore.saveWeekly({ ...TodoStore.data,
                [day]: TodoStore.data[day].map(t => t.id === source.id ? updated : t) });
        }
        return { changed: true, period };
    },

    // 特定日の実体Todoのみを変更する。テンプレートは変更しない。
    // 保存時にも元の適用曜日・完了状態を確認し、削除記録は明示的な保存でのみ置換する。
    saveDateOverride(ref, scheduledDate, settings, now = new Date()) {
        const { source, existing, error } = TaskSchedule.getDateOverrideTarget(ref, scheduledDate, now);
        if (error) return { error };

        const { start, end, hasTime, taskType } = settings;
        const timeError = this.getTimeValidationError(start, end, hasTime, taskType,
            scheduledDate === TaskDate.toKey(now), now);
        if (timeError) return { error: timeError };

        const previous = existing && !existing.isDeleted ? existing : null;
        const reset = !previous || previous.start !== start || previous.end !== end ||
            previous.hasTime !== hasTime || !NotificationSettings.equal(previous.notifyOverride, settings.notifyOverride, TodoStore.notifyConfig);
        const todo = TaskFactory.create({
            ...TaskSchedule.getTaskSettings(source),
            ...settings,
            id: previous?.id,
            scheduledDate,
            fromDailyId: ref.sourceKey === 'fromDailyId' ? source.id : null,
            fromWeeklyId: ref.sourceKey === 'fromWeeklyId' ? source.id : null,
            isAdhoc: false,
            isScheduleDetached: true,
            isDateOverride: true,
            endNotified: reset ? false : previous.endNotified
        });
        const todos = [...TodoStore.currentData.todos];
        if (existing) todos[todos.indexOf(existing)] = todo;
        else todos.push(todo);
        TodoStore.saveCurrent({ ...TodoStore.currentData, todos });
        if (existing && reset && typeof TodoNotifier !== 'undefined') {
            TodoNotifier.resetNotification(existing.id, { preserveStart: !!previous && previous.start === start });
        }
        return { todo };
    },

    getTimeValidationError(start, end, hasTime, taskType, isTodayInstance, now) {
        if (hasTime && start >= end) return '終了時間は開始時間よりも後に設定する必要があります';
        if (isTodayInstance && hasTime && taskType === 'duration' && end <= TaskDate.toTimeKey(now)) {
            return '時間経過タイプの終了時間は現在時刻より後に設定してください';
        }
        return '';
    },

    // 週間Todoの単体編集・一括編集を共通の保存処理で扱う。
    saveWeeklyEdit(edit, settings, selectedDays) {
        const { dayIdx, todoId, original, matchedIds } = edit;
        const source = TodoStore.data[dayIdx]?.find(todo => todo.id === todoId);
        if (!source) {
            TodoModal.close();
            App.updateView();
            return;
        }

        // 保存確定時の当日を用いる（選択モーダルを開いたまま日付を跨いだ場合も対応）。
        const now = new Date();
        const todayKey = TaskDate.toKey(now);
        const currentDay = now.getDay();
        const time = TaskDate.toTimeKey(now);
        const changes = TaskSchedule.getChangedTaskSettings(original, settings);
        const updatedSource = TaskSchedule.applyTaskSettings(source, settings);
        const days = new Set([dayIdx, ...selectedDays.filter(day => Number.isInteger(day) && day >= 0 && day < 7)]);
        const history = TaskSchedule.getWeeklyDayCopyHistory(TodoStore.currentData, todayKey);
        const historyLength = history.length;
        const data = Object.fromEntries(Object.entries(TodoStore.data).map(([day, todos]) => [day, [...todos]]));
        const updatedTemplates = [];
        const resetIds = [];

        for (const day of days) {
            const id = matchedIds[day];
            if (id) {
                const index = data[day].findIndex(todo => todo.id === id);
                // 元の編集対象が存在しなくなったときは、別のタスクに変更を適用しない。
                if (index === -1) continue;
                const old = data[day][index];
                const updated = day === dayIdx ? updatedSource : TaskSchedule.applyTaskSettings(old, changes);
                data[day][index] = updated;
                updatedTemplates.push({ day, todo: updated });
            } else {
                // 選択時点では存在しなかった曜日。編集後の全設定から新しいTodoを作る。
                // ただし、同日の曜日再設定で残した完了記録は通常の曜日設定と同様に保護する。
                const restored = day === currentDay
                    ? TaskSchedule.takeWeeklyDayCopySource(history, original, todayKey) : null;
                const added = TaskFactory.create({ ...settings, id: restored?.id, skipPeriod: restored?.skipPeriod });
                data[day].push(added);
            }
        }

        TodoStore.saveWeekly(data);

        // 更新済みテンプレートそれぞれの当日分だけを同期する。
        // 新規テンプレートの展開は既存のApp.updateViewに任せる。
        for (const { day, todo } of updatedTemplates) {
            if (day === currentDay) {
                const syncedSettings = TaskSchedule.getTaskSettings(todo);
                this._updateSyncedCurrentTodo(
                    'fromWeeklyId', todo.id, todayKey, syncedSettings, todo.end > time, resetIds
                );
            }
            resetIds.push(todo.id);
        }
        if (history.length !== historyLength) {
            TodoStore.currentData.weeklyDayCopyHistory = history;
        }
        TodoStore.saveCurrent(TodoStore.currentData);
        if (typeof TodoNotifier !== 'undefined') TodoNotifier.clearTodoNotifications(resetIds);

        TodoModal.close();
        App.updateView(now);
    },

    // --------------------------------------------------------
    // スケジュールと当日分の展開済みTodoとの同期
    // --------------------------------------------------------

    // 日間・週間の編集処理で共用する。同期対象外のTodo・通知履歴は変更しない。
    _updateSyncedCurrentTodo(sourceKey, sourceId, todayKey, changes, isFutureMove, deferredResetIds = null) {
        const index = TodoStore.currentData.todos.findIndex(todo =>
            todo[sourceKey] === sourceId && TaskSchedule.canSync(todo, todayKey)
        );
        if (index === -1) return;

        const todo = TodoStore.currentData.todos[index];
        TodoStore.currentData.todos[index] = TaskFactory.create({
            ...todo,
            ...changes,
            endNotified: isFutureMove ? false : todo.endNotified
        });
        if (isFutureMove && typeof TodoNotifier !== 'undefined') {
            if (deferredResetIds) deferredResetIds.push(todo.id);
            else TodoNotifier.resetNotification(todo.id);
        }
    },

    // 削除対象と保持対象を分け、実際に除去される現在のTodoのIDを取得する。
    // データの保存・通知の消去は呼び出し側で行う。
    partitionCurrentTodos(todos, shouldRemove) {
        const remainingTodos = [];
        const removedTodoIds = [];
        for (const todo of todos) {
            if (shouldRemove(todo)) removedTodoIds.push(todo.id);
            else remainingTodos.push(todo);
        }
        return { remainingTodos, removedTodoIds };
    },

    // 指定した展開元の同期対象だけを削除する。
    removeSyncedCurrentTodos(sourceKey, sourceId, todayKey = TaskDate.toKey()) {
        const { remainingTodos, removedTodoIds } = this.partitionCurrentTodos(
            TodoStore.currentData.todos,
            todo => todo[sourceKey] === sourceId && TaskSchedule.canSync(todo, todayKey)
        );
        TodoStore.currentData.todos = remainingTodos;
        return removedTodoIds;
    },

    // --------------------------------------------------------
    // タスクの削除（大元データの削除）
    // --------------------------------------------------------

    // 週間タスクの削除
    deleteTodo(dIdx, todoId) {
        const todo = TodoStore.data[dIdx].find(t => t.id === todoId);
        if (!todo) return;
        const timeStr = todo.end === "23:59" ? `${todo.start}～` : `${todo.start}～${todo.end}`;
        const infoText = `${todo.name}  ${timeStr} (${App.days[dIdx]}曜日)`;

        // 削除確認モーダルを表示
        DeleteModal.open(infoText, () => {
            const now = new Date();
            const previousMissingFutureIds = TaskSchedule.getMissingFutureIds(now);
            // 1. 週間の大元データから削除
            TodoStore.data[dIdx] = TodoStore.data[dIdx].filter(t => t.id !== todoId);
            TodoStore.saveWeekly(TodoStore.data);

            // 2. 同期対象の当日分のコピーのみ連動して削除する
            const removedTodoIds = this.removeSyncedCurrentTodos('fromWeeklyId', todoId, TaskDate.toKey(now));
            TodoStore.saveCurrent(TodoStore.currentData);
            TodoNotifier.clearTodoNotifications(removedTodoIds);
            App.updateView(now, { previousMissingFutureIds });
        });
    },

    // 日間タスクの削除
    deleteDailyTodo(todoId) {
        const todo = TodoStore.dailyData.find(t => t.id === todoId);
        if (!todo) return;
        const timeStr = todo.end === "23:59" ? `${todo.start}～` : `${todo.start}～${todo.end}`;
        const infoText = `${todo.name}  ${timeStr}`;

        DeleteModal.open(infoText, () => {
            const now = new Date();
            const previousMissingFutureIds = TaskSchedule.getMissingFutureIds(now);
            // 1. 日間の大元データから削除
            TodoStore.dailyData = TodoStore.dailyData.filter(t => t.id !== todoId);
            TodoStore.saveDaily(TodoStore.dailyData);

            // 2. 同期対象の当日分のコピーのみ連動して削除する
            const removedTodoIds = this.removeSyncedCurrentTodos('fromDailyId', todoId, TaskDate.toKey(now));
            TodoStore.saveCurrent(TodoStore.currentData);
            TodoNotifier.clearTodoNotifications(removedTodoIds);
            App.updateView(now, { previousMissingFutureIds });
        });
    },

    // --------------------------------------------------------
    // 現在のタスク（今日のタスク）の状態変更
    // --------------------------------------------------------

    // 単発または同期解除されたスケジュール由来の未来Todoを編集・削除できる。
    isEditableFutureTodo(todo, now = new Date()) {
        return TaskDate.isReservable(todo) && TaskSchedule.isUpcomingOrSkipped(todo, now);
    },

    deleteFutureTodo(todoId) {
        const todo = TodoStore.currentData.todos.find(t => t.id === todoId);
        if (!this.isEditableFutureTodo(todo)) return;
        const time = todo.hasTime && todo.end !== '23:59' ? `${todo.start} ～ ${todo.end}` : todo.start;
        DeleteModal.open(`${todo.name}  ${todo.scheduledDate.replace(/-/g, '/')}  ${time}`, () => {
            // 確認中に開始時刻を迎えていれば、現在分を未来の削除経路から消さない。
            const latest = TodoStore.currentData.todos.find(t => t.id === todoId);
            if (this.isEditableFutureTodo(latest)) {
                // 特定日の変更の削除は例外の取り消し。通常展開を妨げる記録を残さない。
                // 手動延期など、従来のスケジュール由来Todoの削除は再展開防止を維持。
                if (!latest.isDateOverride && (latest.fromDailyId || latest.fromWeeklyId)) {
                    latest.isDeleted = true;
                } else {
                    TodoStore.currentData.todos = TodoStore.currentData.todos.filter(t => t.id !== todoId);
                }
                TodoStore.saveCurrent(TodoStore.currentData);
                TodoNotifier.clearTodoNotifications([todoId]);
            }
            App.updateView();
        }, { restoresSchedule: !!todo.isDateOverride && !!TaskSchedule.getOccurrenceSource(todo) });
    },

    // 通常完了 (チェックボタンクリック)
    completeTodo(todoId) {
        const todo = TodoStore.currentData.todos.find(t => t.id === todoId);
        if (!todo || TaskSchedule.isUpcomingOrSkipped(todo)) return;
        todo.isCompleted = true;
        // 完了した時間を記録（UIの「何時何分に完了」表示用）
        const now = new Date();
        todo.completedTime = TaskDate.toTimeKey(now);

        // 完了したタスクの通知は不要になるためキャンセル
        if (typeof TodoNotifier !== 'undefined') {
            TodoNotifier.dismiss(todoId);
            TodoNotifier.dismiss('end-' + todoId);
        }

        // エフェクトとサウンドの再生
        const config = TodoStore.notifyConfig;
        if (config.completeSound) SoundManager.playComplete(config.completeSoundType, 'complete');
        if (config.completeEffect !== false) EffectManager.playComplete();

        TodoStore.saveCurrent(TodoStore.currentData);
        App.updateView();
    },

    // 現在のTodoの確認ダイアログでは、当日分は時刻、過去分は予定日を表示
    _currentTodoTimeText(todo) {
        if (TaskDate.isValidKey(todo.scheduledDate) && todo.scheduledDate !== TaskDate.toKey()) {
            return todo.scheduledDate.replace(/-/g, '/');
        }
        return !todo.hasTime || todo.end === "23:59" ? `${todo.start}～` : `${todo.start}～${todo.end}`;
    },

    // ゴミ箱への削除（Currentタスク専用）
    deleteCurrentTodo(todoId) {
        const todo = TodoStore.currentData.todos.find(t => t.id === todoId);
        if (!todo || TaskSchedule.isUpcomingOrSkipped(todo)) return;
        const timeStr = this._currentTodoTimeText(todo);
        const infoText = `${todo.name}  ${timeStr}`;

        DeleteModal.open(infoText, () => {
            // 確認中にスキップ・延期・撤去された場合は現在側から削除しない。
            const latest = TodoStore.currentData.todos.find(t => t.id === todoId);
            if (!latest || TaskSchedule.isUpcomingOrSkipped(latest)) return;
            // 完全に消すのではなく、isDeletedフラグを立ててゴミ箱タブに移動させる
            latest.isDeleted = true;
            TodoStore.saveCurrent(TodoStore.currentData);
            if (typeof TodoNotifier !== 'undefined') {
                TodoNotifier.clearTodoNotifications([todoId]);
            }
            App.updateView();
        });
    },

    // 完全完了 (画面からの完全消去)
    confirmFullComplete(todoId) {
        const todo = TodoStore.currentData.todos.find(t => t.id === todoId);
        if (!todo || TaskSchedule.isUpcomingOrSkipped(todo)) return;
        const timeStr = this._currentTodoTimeText(todo);
        const infoText = `${todo.name}  ${timeStr}`;

        // 完全完了確認モーダルを表示
        FullCompleteModal.open(infoText, () => {
            // isFullCompletedフラグを立てることで、どのタブ（未完了/完了/ゴミ箱）からも非表示になる
            todo.isFullCompleted = true;
            TodoStore.saveCurrent(TodoStore.currentData);
            // 自動完了したTodoにも終了通知が残るため、完全完了時に消去する。
            TodoNotifier.dismiss('end-' + todo.id);

            // 豪華なエフェクトとサウンドの再生
            const config = TodoStore.notifyConfig;
            if (config.fullCompleteSound) SoundManager.playComplete(config.fullCompleteSoundType, 'fullComplete');
            if (config.fullCompleteEffect !== false) EffectManager.playFullComplete();

            App.updateView();
        });
    },

    // --------------------------------------------------------
    // 全てのタスクを一括で完全完了
    // --------------------------------------------------------
    confirmAllFullComplete() {
        // 現在の完了済みタスク（完全完了・削除済みを除く）を抽出
        const completedTodos = TodoStore.currentData.todos.filter(t =>
            !TaskDate.isFuture(t.scheduledDate) && t.isCompleted && !t.isFullCompleted && !t.isDeleted);

        // 完全完了の対象がない場合は処理しない
        if (completedTodos.length === 0) return;

        // モーダルに表示する全タスクのテキストを生成（改行区切り）
        const infoText = completedTodos.map(todo => {
            const timeStr = this._currentTodoTimeText(todo);
            return `${todo.name}  ${timeStr}`;
        }).join('\n');

        // 一括完全完了確認モーダルを表示
        AllFullCompleteModal.open(infoText, () => {
            // 対象の全タスクに完全完了フラグを立てる
            completedTodos.forEach(todo => {
                todo.isFullCompleted = true;
            });
            TodoStore.saveCurrent(TodoStore.currentData);
            completedTodos.forEach(todo => TodoNotifier.dismiss('end-' + todo.id));

            // エフェクトとサウンドの再生（一括なので1回だけ鳴らす）
            const config = TodoStore.notifyConfig;
            if (config.fullCompleteSound) SoundManager.playComplete(config.fullCompleteSoundType, 'fullComplete');
            if (config.fullCompleteEffect !== false) EffectManager.playFullComplete();

            App.updateView();
        }, () => {
            // モーダルを閉じ、背面のスクロール位置が復元された後に判定する。
            // 現在は完了したTodoが section-current に統合されている。
            if (document.getElementById('current-view-mode')?.value === 'completed') {
                TodoRenderer.scrollSectionIntoViewIfNeeded('section-current');
            }
        });
    }
};