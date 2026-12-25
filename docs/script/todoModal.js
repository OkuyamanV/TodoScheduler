/* ============================
   TodoModal: モーダル（タスク入力・編集画面）のUI制御
   目的: ドラムロール（ホイール）式の時間選択UIの制御、入力フォーム間の連動、
         および新規作成・編集時のデータ流し込みを行う
   ============================ */
const TodoModal = {
    // 時刻ホイールの描画待ち中は、スクロール位置ではなく設定予定の時刻を使用する
    pendingTimes: {},
    timeDraft: null,
    isPast: false,
    isFuture: false,
    overrideRef: null,
    overrideLoadedDate: null,
    overrideLoadedSettings: null,
    nameFocusRequest: null,

    // --------------------------------------------------------
    // 1. 初期化
    // --------------------------------------------------------
    init() {
        this.setupWheels();
        this.bindUIEvents();
    },

    // --------------------------------------------------------
    // 2. ドラムロール式 時間ピッカーの制御 (Wheel UI Controls)
    // --------------------------------------------------------

    // 時間と分のスクロールホイール（00〜23, 00〜59）のHTML要素を生成し、スクロールイベントを紐付ける
    setupWheels() {
        const createWheelItems = (el, max) => {
            let html = '<div class="spacer"></div>'; // 上部の余白
            for (let i = 0; i <= max; i++) {
                html += `<div class="val-item">${i.toString().padStart(2, '0')}</div>`;
            }
            html += '<div class="spacer"></div>'; // 下部の余白
            el.innerHTML = html;

            // スクロール位置（scrollTop）から現在選択されている数値を計算する
            // ※ 1アイテムの高さが 40px に設定されている前提の計算式
            el.addEventListener('scroll', () => {
                const index = Math.round(el.scrollTop / 40);
                const items = el.querySelectorAll('.val-item');
                // 選択中の中央のアイテムだけに 'selected' クラスを付与（文字を大きくハイライト）
                items.forEach((item, i) => item.classList.toggle('selected', i === index));
            });
            // 初期化時に一度スクロールイベントを発火させて見た目を整える
            setTimeout(() => el.dispatchEvent(new Event('scroll')), 10);
        };

        // 開始・終了それぞれの時(hour)と分(min)のホイールを生成
        createWheelItems(document.getElementById('start-hour'), 23);
        createWheelItems(document.getElementById('start-min'), 59);
        createWheelItems(document.getElementById('end-hour'), 23);
        createWheelItems(document.getElementById('end-min'), 59);
    },

    // 指定した時間（"HH:MM"）に合わせてホイールを自動スクロールさせる
    setTime(idPrefix, timeStr) {
        const [h, m] = timeStr.split(':').map(Number);
        const hEl = document.getElementById(`${idPrefix}-hour`);
        const mEl = document.getElementById(`${idPrefix}-min`);

        // 要素が非表示（hidden）の時にスクロールさせるとバグるため、
        // 実際の表示とは別に、一時保存用として dataset（HTMLのカスタム属性）に時間を記録しておく
        document.getElementById('todo-modal').dataset[idPrefix] = timeStr;

        // 前回の予約を無効化する（連続設定や表示切替に対応）
        delete this.pendingTimes[idPrefix];
        const parentBlock = hEl.closest('.time-picker-block');
        if (parentBlock && parentBlock.classList.contains('hidden')) {
            return; // 非表示ならスクロール処理をスキップ
        }

        // モーダルが表示された直後は描画が追いつかないことがあるため、少し遅延させてからスクロールさせる
        const pending = { time: timeStr };
        this.pendingTimes[idPrefix] = pending;
        setTimeout(() => {
            // 古い予約や、閉じたモーダルへのスクロールを行わない
            if (this.pendingTimes[idPrefix] !== pending) return;
            if (!ModalManager.isOpen('todo-modal') ||
                parentBlock?.classList.contains('hidden')) {
                delete this.pendingTimes[idPrefix];
                return;
            }

            hEl.scrollTo({ top: h * 40, behavior: 'auto' });
            mEl.scrollTo({ top: m * 40, behavior: 'auto' });
            delete this.pendingTimes[idPrefix];

            // スクロール後にハイライト用のクラスを付与させるためのイベント発火
            setTimeout(() => {
                hEl.dispatchEvent(new Event('scroll'));
                mEl.dispatchEvent(new Event('scroll'));
            }, 50);
        }, 30);
    },

    // 現在ホイールで選択されている時間を "HH:MM" 形式で取得する
    getTime(idPrefix) {
        const pending = this.pendingTimes[idPrefix];
        if (pending) return pending.time;

        const hEl = document.getElementById(`${idPrefix}-hour`);
        const parentBlock = hEl.closest('.time-picker-block');

        // 「時間指定なし」などでホイールが非表示になっている場合は、dataset に退避してあった値を返す
        if (parentBlock && parentBlock.classList.contains('hidden')) {
            return document.getElementById('todo-modal').dataset[idPrefix] || "00:00";
        }

        // スクロール位置（px）から選択中のインデックスを逆算
        const hIndex = Math.round(hEl.scrollTop / 40);
        const mIndex = Math.round(document.getElementById(`${idPrefix}-min`).scrollTop / 40);
        return `${hIndex.toString().padStart(2, '0')}:${mIndex.toString().padStart(2, '0')}`;
    },

    // --------------------------------------------------------
    // 3. 入力フォームの連動・イベント定義 (Form Linkage)
    // --------------------------------------------------------
    bindUIEvents() {
        document.getElementById('input-has-time').onchange = () => this.applyTimeMode();
        document.getElementById('input-task-type').onchange = () => this.applyCompletionMethod();

        this.bindNotificationSettings();
        document.getElementById('input-future-date').onchange = () => this.handleOverrideDateChange();

        // ③ 完全完了サウンドのプレビュー再生ボタン
        document.getElementById('btn-preview-full-complete').onclick = () => {
            const type = document.getElementById('full-complete-sound-type').value;
            SoundManager.playPreview(type);
        };
    },

    // 新規・編集・特定日の読み直しごとに、入力中だけ有効な退避値を初期化する。
    applyTimeMode(initialize = false) {
        const hasTime = document.getElementById('input-has-time').value === 'true';
        const method = document.getElementById('input-task-type');
        const endBlock = document.querySelector('.time-picker-block:last-child');
        const modal = document.getElementById('todo-modal');
        const carry = document.getElementById('input-is-carry-over');

        if (initialize) {
            this.timeDraft = {
                hasTime,
                timedType: method.value,
                activeType: null,
                carryOver: method.value === 'check' && carry.checked
            };
        }
        const draft = this.timeDraft;
        if (!initialize && draft.hasTime === hasTime) return;

        if (!hasTime) {
            if (!initialize) {
                // 非表示にする前に、実際に選択した終了時刻（描画予約中も含む）を退避する。
                modal.dataset.end = this.getTime('end');
                draft.timedType = method.value;
            }
            delete this.pendingTimes.end;
            endBlock.classList.add('hidden');
            method.value = 'check';
            method.disabled = true;
        } else {
            endBlock.classList.remove('hidden');
            method.disabled = false;
            method.value = draft.timedType;
            this.setTime('end', modal.dataset.end || '00:00');
        }

        draft.hasTime = hasTime;
        this.applyCompletionMethod();
        this.refreshNotificationSettings();
        ChoiceMenu.refresh();
    },

    applyCompletionMethod() {
        const type = document.getElementById('input-task-type').value;
        const carry = document.getElementById('input-is-carry-over');
        const carryGroup = document.getElementById('carry-over-group');
        const draft = this.timeDraft;

        // チェックから離れる際に値を記録。自動完了では保存対象を従来通りOFFにする。
        if (draft.activeType === 'check') draft.carryOver = carry.checked;
        carry.checked = type === 'check' && draft.carryOver;
        carryGroup.classList.toggle('hidden', type !== 'check');
        draft.activeType = type;
    },

    // --------------------------------------------------------
    // 4. モーダルの開閉処理 (Modal Open/Close)
    // --------------------------------------------------------

    // モーダルを開き、必要なデータをフォームにセットする
    // dIdx: 曜日インデックス, todoId: 編集対象のID (新規ならnull), options: 特殊な初期状態の設定
    open(dIdx, todoId = null, options = { startTime: null, isStartLocked: false, isRevert: false }) {
        // 前回開いたときの非同期処理を無効化する
        this.pendingTimes = {};
        this.timeDraft = null;
        const startBlock = document.querySelector('.time-picker-block:first-child');

        // 前回の警告メッセージを非表示にリセット
        const error = document.getElementById('todo-error-msg');
        error.style.display = 'none';
        error.textContent = '';

        const dateGroup = document.getElementById('todo-scheduled-date-group');
        const timeGroups = ['todo-time-picker-group', 'todo-has-time-group', 'task-type-group', 'notify-override-group'];
        const currentTodo = todoId && (App.currentContext.isCurrentEdit || App.currentContext.isRevert || App.currentContext.isFuture)
            ? TodoStore.currentData.todos.find(t => t.id === todoId) : null;
        const now = new Date();
        const isPast = currentTodo && TaskDate.isValidKey(currentTodo.scheduledDate) &&
            currentTodo.scheduledDate < TaskDate.toKey(now);
        this.overrideRef = App.currentContext.dateOverride || null;
        this.overrideLoadedDate = null;
        this.overrideLoadedSettings = null;
        this.isFuture = !!App.currentContext.isFuture || !!this.overrideRef;
        const futureDate = document.getElementById('input-future-date');
        // 延期したスケジュール由来のTodoは、再展開防止のため元の予定日を保持する。
        const isDateLocked = this.isFuture && !!(currentTodo?.fromDailyId || currentTodo?.fromWeeklyId);
        document.getElementById('todo-future-date-group').classList.toggle('hidden', !this.isFuture || isDateLocked);
        if (this.isFuture) {
            futureDate.min = TaskDate.toKey(now);
            futureDate.value = this.overrideRef
                ? TaskSchedule.getNearestApplicableDate(this.overrideRef, now)
                : (currentTodo ? currentTodo.scheduledDate : TaskDate.toKey(now));
        }
        if (isPast || isDateLocked) {
            document.getElementById('input-todo-scheduled-date').value = currentTodo.scheduledDate.replace(/-/g, '/');
        }
        this.isPast = !!isPast;
        const screenName = this.overrideRef ? '特定日を変更する画面' : options.isRevert
            ? (isPast ? '過去のTodoを未完了に戻す画面' : 'Todoを未完了に戻す画面')
            : (isPast ? '過去のTodo編集画面' : (this.isFuture
                ? (todoId ? '未来のTodo編集画面' : '未来のTodo追加画面')
                : (todoId ? 'Todo編集画面' : 'Todo追加画面')));

        // 前回開いたモーダルの状態を引き継がず、対象ごとに表示項目を切り替える
        timeGroups.forEach(id => document.getElementById(id).classList.toggle('hidden', !!isPast));
        dateGroup.classList.toggle('hidden', !isPast && !isDateLocked);
        document.getElementById('past-todo-note').classList.toggle('hidden', !isPast);
        document.getElementById('modal-title').textContent = this.overrideRef ? '特定日を変更' : isPast
            ? (options.isRevert ? '過去のTodoを未完了に戻す' : '過去のTodoを編集')
            : (this.isFuture ? (todoId ? '未来のTodoを編集' : '未来のTodoに追加') : 'Todoを設定');
        ModalManager.open('todo-modal');

        if (isPast) {
            document.getElementById('input-todo-name').value = currentTodo.name;
            document.getElementById('carry-over-group').classList.remove('hidden');
            document.getElementById('input-is-carry-over').checked = !!currentTodo.isCarryOver;
            // 非表示の時間・タイプ・通知設定は読み込みも変更も行わない
            this.captureSnapshot(screenName);
            this.focusName();
            return;
        }

        if (this.overrideRef) {
            const target = TaskSchedule.getDateOverrideTarget(this.overrideRef, futureDate.value, now);
            this.loadTaskSettings(this.getOverrideInitialSettings(target));
            this.showOverrideError(target.error || '');
        } else if (todoId) {
            // 【編集モード】既存のタスクデータを探し出して各入力欄にセットする
            // 週間データ、現在のデータ、日間データを横断して対象のタスクを探す
            let todo = (dIdx !== null && TodoStore.data[dIdx] ? TodoStore.data[dIdx].find(t => t.id === todoId) : null) ||
                TodoStore.currentData.todos.find(t => t.id === todoId) ||
                TodoStore.dailyData.find(t => t.id === todoId);

            this.loadTaskSettings(todo);
        } else {
            // 【新規作成モード】入力欄をデフォルト値にリセットする
            document.getElementById('input-todo-name').value = '';
            document.getElementById('input-has-time').value = 'true';
            document.getElementById('input-task-type').value = 'duration';
            document.getElementById('input-is-carry-over').checked = false;
            this.loadNotificationSettings();

            // オプションで開始時間が指定されていればそれを、なければ「09:00」を初期値にする
            const startStr = options.startTime || '09:00';
            this.setTime('start', startStr);
            // 終了時間は開始時間の1時間後に自動セット
            this.setTime('end', options.startTime ? this._addOneHour(startStr) : '10:00');
        }

        // 呼び出し元の設定に従って、開始時間の操作可否を切り替える。
        if (options.isStartLocked) {
            startBlock.classList.add('locked'); // CSSで操作不能にするためのクラス
        } else {
            startBlock.classList.remove('locked');
        }

        // セットされた値に基づいて、フォームの連動処理（非表示など）を発火させる
        this.applyTimeMode(true);

        // フォームの連動処理完了後に初期状態を記録する。
        // getTime は描画待ちの間も正しい設定予定時刻を返す。
        if (this.overrideRef) {
            this.overrideLoadedDate = futureDate.value;
            this.overrideLoadedSettings = this.getOverrideSettingsSnapshot();
        }
        this.captureSnapshot(screenName);

        // 少し遅延させてからタスク名入力欄にフォーカスを当てる（すぐに文字入力できるようにする）
        this.focusName();
    },

    loadTaskSettings(todo) {
        document.getElementById('input-todo-name').value = todo.name;
        document.getElementById('input-has-time').value = todo.hasTime ? 'true' : 'false';
        document.getElementById('input-task-type').value = todo.taskType || 'duration';
        document.getElementById('input-is-carry-over').checked = !!todo.isCarryOver;
        this.loadNotificationSettings(todo.notifyOverride);
        this.setTime('start', todo.start);
        this.setTime('end', todo.end);
    },

    // 個別通知設定の編集中データ。継承表示用のチェックと保存済みの個別値は分離。
    bindNotificationSettings() {
        const get = id => document.getElementById(id);
        get('todo-notify-default').onchange = () => {
            this.notificationDraft.useDefault = get('todo-notify-default').checked;
            this.refreshNotificationSettings();
        };
        const soundOptions = '<option value="default">デフォルト</option>' +
            Object.entries(SoundDefinitions).map(([id, sound]) =>
                `<option value="${id}">${sound.name}</option>`).join('');
        for (const event of NotificationSettings.events) {
            const element = suffix => get(`todo-notify-${event}-${suffix}`);
            element('sound').innerHTML = soundOptions;
            element('inherit').onchange = () => {
                const entry = this.notificationDraft[event];
                entry.inheritMethods = element('inherit').checked;
                if (!entry.inheritMethods && !entry.methods) {
                    entry.methods = NotificationSettings.globalMethods(TodoStore.notifyConfig, event);
                }
                this.refreshNotificationSettings();
            };
            for (const suffix of ['in-app', 'sound-enabled']) {
                element(suffix).onchange = () => {
                    const entry = this.notificationDraft[event];
                    if (entry.inheritMethods || this.notificationDraft.useDefault) return;
                    entry.methods = { inApp: element('in-app').checked, sound: element('sound-enabled').checked };
                    this.refreshNotificationSettings();
                };
            }
            element('sound').onchange = () => {
                this.notificationDraft[event].sound = element('sound').value;
            };
            get(`todo-preview-${event}`).onclick = () => {
                const entry = this.notificationDraft[event];
                const sound = entry.sound === 'default'
                    ? TodoStore.notifyConfig[event + 'Sound'] : entry.sound;
                SoundManager.playPreview(SoundSettings.resolveId(sound, SoundSettings.defaults[event + 'Sound']));
            };
        }
    },

    loadNotificationSettings(value) {
        this.notificationDraft = NotificationSettings.normalize(value, TodoStore.notifyConfig);
        this.refreshNotificationSettings();
    },

    getNotificationSettings() {
        return NotificationSettings.normalize(this.notificationDraft, TodoStore.notifyConfig);
    },

    refreshNotificationSettings() {
        if (!this.notificationDraft) return;
        const get = id => document.getElementById(id);
        get('todo-notify-default').checked = this.notificationDraft.useDefault;
        get('todo-notify-details').classList.toggle('hidden', this.notificationDraft.useDefault);
        get('todo-notify-end-group').classList.toggle('hidden', get('input-has-time').value !== 'true');
        for (const event of NotificationSettings.events) {
            const element = suffix => get(`todo-notify-${event}-${suffix}`);
            const entry = this.notificationDraft[event];
            const methods = entry.inheritMethods
                ? NotificationSettings.globalMethods(TodoStore.notifyConfig, event) : entry.methods;
            element('inherit').checked = entry.inheritMethods;
            element('in-app').checked = methods.inApp;
            element('sound-enabled').checked = methods.sound;
            element('in-app').disabled = entry.inheritMethods;
            element('sound-enabled').disabled = entry.inheritMethods;
            element('sound').value = entry.sound;
            const disableSound = !entry.inheritMethods && !methods.sound;
            element('sound').disabled = disableSound;
            get(`todo-preview-${event}`).disabled = disableSound;
            element('empty').classList.toggle('hidden', methods.inApp || methods.sound);
        }
        ChoiceMenu.refresh();
    },

    getOverrideInitialSettings(target) {
        const existing = target.existing;
        // 削除済みは元設定から新しく入力する。完了済みは編集の対象にしない。
        const todo = existing && !existing.isDeleted && !existing.isCompleted && !existing.isFullCompleted
            ? existing : target.source;
        return TaskSchedule.getTaskSettings(todo || {});
    },

    getOverrideSettingsSnapshot() {
        const { scheduledDate, ...settings } = this.getSnapshot();
        return JSON.stringify(settings);
    },

    showOverrideError(message) {
        const error = document.getElementById('todo-error-msg');
        error.textContent = message;
        error.style.display = message ? 'block' : 'none';
    },

    handleOverrideDateChange() {
        if (!this.overrideRef || !ModalManager.isOpen('todo-modal')) return;
        const input = document.getElementById('input-future-date');
        const selected = input.value;
        const target = TaskSchedule.getDateOverrideTarget(this.overrideRef, selected);
        this.showOverrideError(target.error || '');
        // 不正な日付は警告のみ。入力中の値は変更しない。
        if (target.error || selected === this.overrideLoadedDate) return;

        const load = () => {
            input.value = selected;
            // 確認中の日付変更・元の削除・完了も再確認する。
            const latest = TaskSchedule.getDateOverrideTarget(this.overrideRef, selected);
            this.showOverrideError(latest.error || '');
            if (latest.error) return;
            this.loadTaskSettings(this.getOverrideInitialSettings(latest));
            this.applyTimeMode(true);
            this.overrideLoadedDate = selected;
            this.overrideLoadedSettings = this.getOverrideSettingsSnapshot();
        };
        if (this.getOverrideSettingsSnapshot() !== this.overrideLoadedSettings) {
            // 変更先の日付の内容を読む前に、現在の入力を破棄してよいか確認する。
            input.value = this.overrideLoadedDate;
            this.showOverrideError('');
            SaveConfirmModal.open({
                title: '入力内容を破棄して日付を変更しますか？',
                onDiscard: load,
                discardLabel: '日付を変更する'
            });
        } else {
            load();
        }
    },

    focusName() {
        const request = {};
        this.nameFocusRequest = request;
        setTimeout(() => {
            // 開いた直後の同じセッションで、まだモーダル自身にフォーカスがある場合だけ。
            // 先に入力欄や選択メニューを操作し始めたユーザーのフォーカスを奪わない。
            const modal = ModalManager.getTopModal();
            if (this.nameFocusRequest === request && modal?.id === 'todo-modal' &&
                document.activeElement === modal) {
                document.getElementById('input-todo-name').focus({ preventScroll: true });
            }
        }, 50);
    },

    close() {
        ModalManager.close('todo-modal');
    },

    // --------------------------------------------------------
    // 5. 未保存の変更内容の検出
    // --------------------------------------------------------
    captureSnapshot(screenName) {
        ModalManager.captureSnapshot('todo-modal', () => this.getSnapshot(), {
            title: `${screenName}を閉じますか？`,
            onSave: () => TaskManager.handleSave()
        });
    },

    getSnapshot() {
        const name = document.getElementById('input-todo-name').value;
        const isCarryOver = document.getElementById('input-is-carry-over').checked;

        // 過去のTodoでは名前・持ち越しだけが編集対象
        if (this.isPast) return { name, isCarryOver };

        const hasTime = document.getElementById('input-has-time').value === 'true';
        return {
            name,
            start: this.getTime('start'),
            // TaskManager.handleSave と同じ正規化（開始のみなら終了は固定値）
            end: hasTime ? this.getTime('end') : '23:59',
            hasTime,
            taskType: document.getElementById('input-task-type').value,
            isCarryOver,
            notifyOverride: this.getNotificationSettings(),
            ...(this.isFuture ? { scheduledDate: document.getElementById('input-future-date').value } : {})
        };
    },

    // --------------------------------------------------------
    // 6. ユーティリティ
    // --------------------------------------------------------

    // "HH:MM" 形式の文字列を受け取り、1時間後の時間を文字列で返す
    _addOneHour(timeStr) {
        let [h, m] = timeStr.split(':').map(Number);
        h = (h + 1) % 24; // 24時を超えたら0時にループさせる
        return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
    }
};