/* データ管理は保存前の検証・次状態の構築と、実際の保存を分離する。
   JSONは外部入力。HTML内で使うID・時刻を含め、既知の項目だけを取り込む。 */
const DataManagement = {
    version: 1,
    maxFileSize: 16 * 1024 * 1024,
    labels: Object.freeze({
        current: '現在のTodo', completed: '完了したTodo', future: '未来のTodo',
        daily: '日間スケジュール設定', weekly: '週間スケジュール設定', settings: 'アプリ設定'
    }),
    todoKeys: ['current', 'completed', 'future'],
    storageKeys: TODO_STORAGE_KEYS,

    clone(value) { return JSON.parse(JSON.stringify(value)); },
    emptyWeek() { return Object.fromEntries(Array.from({ length: 7 }, (_, i) => [i, []])); },
    object(value) { return !!value && typeof value === 'object' && !Array.isArray(value); },
    require(condition, message) {
        if (!condition) throw new Error(message || 'データの形式が正しくありません。');
    },
    sectionStates() {
        try {
            const value = JSON.parse(localStorage.getItem('settingsSectionStates'));
            return this.object(value) ? Object.fromEntries(Object.entries(value).filter(
                ([key, state]) => /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(key) && typeof state === 'boolean'
            )) : {};
        } catch { return {}; }
    },
    capture() {
        return this.clone({
            currentData: TodoStore.currentData,
            daily: TodoStore.dailyData, activeDays: TodoStore.dailyActiveDays, weekly: TodoStore.data,
            settings: { taskConfig: TodoStore.taskConfig, notifyConfig: TodoStore.notifyConfig, colorConfig: TodoStore.colorConfig, sectionStates: this.sectionStates() }
        });
    },
    assign(state) {
        TodoStore.currentData = state.currentData;
        TodoStore.dailyData = state.daily;
        TodoStore.dailyActiveDays = state.activeDays;
        TodoStore.data = state.weekly;
        TodoStore.taskConfig = state.settings.taskConfig;
        TodoStore.notifyConfig = state.settings.notifyConfig;
        TodoStore.colorConfig = state.settings.colorConfig;
        ColorSettings.applyCommitted(TodoStore.colorConfig);
    },
    initialTodoNames(width) {
        // 文言専用の境界。描画・CSSのブレークポイントは変更しない。
        if (width < 390) return [
            '未来の予定を追加', '日間予定を設定', '週間予定を設定',
            '︙で編集・削除', '完了済みを確認', '通知音を設定'
        ];
        if (width <= 600) return [
            '未来の予定を追加', '日間スケジュールを設定', '週間スケジュールを設定',
            '︙からTodoを編集・削除', '完了済みタスクを確認', '設定画面で通知音を設定'
        ];
        return [
            '未来の予定を追加', '日間スケジュールを設定', '週間スケジュールを設定',
            '︙からTodoを編集・削除', '現在のTodoを切り替えて完了済みタスクを確認', '設定画面で通知音を設定'
        ];
    },
    initialState(now) {
        // 初回起動とリセットで共用。生成後は通常の単発Todoとして扱う。
        const scheduledDate = TaskDate.toKey(now);
        const todos = this.initialTodoNames(window.innerWidth).map(name => TaskFactory.create({
            name, scheduledDate, start: '00:00', end: '23:59', hasTime: false,
            taskType: 'check', isCarryOver: true, isAdhoc: true, notifyOverride: 'none'
        }));
        return {
            currentData: { date: now.toDateString(), todos, lastTaskExpansionAt: now.getTime(), weeklyDayCopyHistory: [] },
            daily: [], activeDays: [0, 1, 2, 3, 4, 5, 6], weekly: this.emptyWeek(),
            settings: { taskConfig: TaskConfig.normalize(), notifyConfig: { ...SoundSettings.defaults }, colorConfig: ColorSettings.normalize(), sectionStates: {} }
        };
    },
    source(todo, state, applicable = false) {
        const day = new Date(todo.scheduledDate + 'T00:00:00').getDay();
        if (todo.fromDailyId) {
            if (applicable && !state.activeDays.includes(day)) return null;
            return state.daily.find(t => t.id === todo.fromDailyId) || null;
        }
        return state.weekly[day]?.find(t => t.id === todo.fromWeeklyId) || null;
    },
    category(todo, state, now) {
        if (todo.isCompleted || todo.isFullCompleted) return 'completed';
        // 削除済み記録も元の予定日・予約の性質に従って分類する。
        const reservable = todo.isScheduleDetached || todo.isAdhoc;
        if (TaskDate.isFuture(todo.scheduledDate, TaskDate.toKey(now)) ||
            (reservable && TaskDate.isFutureStart(todo.scheduledDate, todo.start, now)) ||
            (reservable && !todo.isDeleted && todo.scheduledDate === TaskDate.toKey(now) &&
                TaskSchedule.isSkippedOnDate(this.source(todo, state), todo.scheduledDate))) return 'future';
        return 'current';
    },
    occurrence(todo) {
        return todo.fromDailyId ? 'd:' + todo.fromDailyId + ':' + todo.scheduledDate :
            todo.fromWeeklyId ? 'w:' + todo.fromWeeklyId + ':' + todo.scheduledDate : null;
    },
    hidden(todo) { return !!(todo.isDeleted || todo.isFullCompleted); },
    validateId(value) {
        this.require(typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value) &&
            !['system', '__proto__', 'constructor', 'prototype'].includes(value) && !value.startsWith('end-'), 'TodoのIDが正しくありません。');
        return value;
    },
    validTime(value) { return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value); },
    notification(value) {
        if (value === undefined || ['default', 'all', 'start', 'end', 'none'].includes(value)) {
            return NotificationSettings.normalize(value);
        }
        this.require(this.object(value) && typeof value.useDefault === 'boolean', '個別通知設定が正しくありません。');
        for (const event of NotificationSettings.events) {
            const e = value[event];
            this.require(this.object(e) && typeof e.inheritMethods === 'boolean' &&
                (e.methods === null ? e.inheritMethods : this.object(e.methods) &&
                    typeof e.methods.inApp === 'boolean' && typeof e.methods.sound === 'boolean') &&
                (typeof e.sound === 'string' && (e.sound === 'default' || Object.hasOwn(SoundDefinitions, e.sound))), '個別通知設定が正しくありません。');
        }
        return NotificationSettings.normalize(value);
    },
    task(value, template = false) {
        this.require(this.object(value));
        const id = this.validateId(value.id);
        this.require(typeof value.name === 'string' && value.name.length <= 1000 &&
            this.validTime(value.start) && this.validTime(value.end), 'Todoの名前または時刻が正しくありません。');
        this.require(template ? value.scheduledDate == null : TaskDate.isValidKey(value.scheduledDate), '予定日が正しくありません。');
        const hasTime = value.hasTime === undefined ? true : value.hasTime;
        const taskType = value.taskType === undefined ? 'duration' : value.taskType;
        this.require(typeof hasTime === 'boolean' && ['check', 'duration'].includes(taskType) &&
            (hasTime ? value.start < value.end : value.end === '23:59' && taskType === 'check'),
            'Todoの時間設定またはタイプが正しくありません。');
        const result = { id, name: value.name, scheduledDate: template ? null : value.scheduledDate,
            start: value.start, end: value.end, hasTime, taskType, notifyOverride: this.notification(value.notifyOverride) };
        for (const key of ['isCarryOver', 'isCompleted', 'isFullCompleted', 'isDeleted', 'endNotified', 'isAdhoc', 'isScheduleDetached', 'isDateOverride']) {
            this.require(value[key] === undefined || typeof value[key] === 'boolean');
            result[key] = value[key] === true;
        }
        result.completedTime = value.completedTime ?? null;
        this.require(result.completedTime === null || this.validTime(result.completedTime), '完了時刻が正しくありません。');
        for (const key of ['fromDailyId', 'fromWeeklyId']) result[key] = value[key] == null ? null : this.validateId(value[key]);
        this.require(!(result.fromDailyId && result.fromWeeklyId) &&
            !(result.isAdhoc && (result.fromDailyId || result.fromWeeklyId)) &&
            (!result.isDateOverride || (result.isScheduleDetached && (result.fromDailyId || result.fromWeeklyId))),
            'Todoの元スケジュール情報が正しくありません。');
        if (template) {
            this.require(!result.fromDailyId && !result.fromWeeklyId && !result.isCompleted &&
                !result.isDeleted && !result.isFullCompleted && !result.isAdhoc && !result.isDateOverride && !result.isScheduleDetached,
                'スケジュール設定に実体Todoが含まれています。');
            if (value.skipPeriod != null) {
                const period = TaskSchedule.getSkipPeriod(value);
                this.require(period, 'スキップ期間が正しくありません。');
                result.skipPeriod = { startDate: period.startDate, endDate: period.endDate };
            }
        } else this.require(value.skipPeriod == null, '実体Todoにスキップ期間が含まれています。');
        return result;
    },
    tasks(value, template = false) {
        this.require(Array.isArray(value));
        const list = value.map(item => this.task(item, template));
        this.require(new Set(list.map(t => t.id)).size === list.length, '重複するTodoのIDがあります。');
        return list;
    },
    validateOccurrences(list) {
        const ids = list.map(t => t.id);
        const occurrences = list.map(t => this.occurrence(t)).filter(Boolean);
        this.require(new Set(ids).size === ids.length && new Set(occurrences).size === occurrences.length,
            '重複するTodoのIDまたは同じ日程の予定があります。');
    },
    validateDays(value) {
        this.require(Array.isArray(value) && value.every(d => Number.isInteger(d) && d >= 0 && d <= 6) &&
            new Set(value).size === value.length, '日間スケジュールの適用曜日が正しくありません。');
        return [...value];
    },
    validateSettings(value) {
        this.require(this.object(value) && this.object(value.taskConfig) && this.object(value.notifyConfig) && this.object(value.sectionStates));
        const task = value.taskConfig;
        this.require(typeof task.skipMissedTasks === 'boolean' && Number.isInteger(task.maxMissedTaskDays) &&
            task.maxMissedTaskDays >= 1 && task.maxMissedTaskDays <= 6, 'タスク管理設定が正しくありません。');
        const notifyConfig = {};
        for (const [key, initial] of Object.entries(SoundSettings.defaults)) {
            if (Object.hasOwn(EffectSettings.defaults, key)) {
                const effectId = EffectSettings.readType(value.notifyConfig, key);
                this.require(effectId !== null, 'エフェクト設定が正しくありません。');
                notifyConfig[key] = effectId;
                continue;
            }
            const v = value.notifyConfig[key];
            this.require(typeof v === typeof initial &&
                (typeof initial !== 'number' || (Number.isFinite(v) && v >= 0 && v <= 1)) &&
                (typeof initial !== 'string' || Object.hasOwn(SoundDefinitions, v)), '通知設定が正しくありません。');
            notifyConfig[key] = v;
        }
        const sectionStates = {};
        for (const [key, v] of Object.entries(value.sectionStates)) {
            this.require(/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(key) && typeof v === 'boolean');
            // Object.fromEntries相当の安全な代入。プロトタイプに触れない。
            Object.defineProperty(sectionStates, key, { value: v, enumerable: true, writable: true, configurable: true });
        }
        // 旧版のバックアップには色彩設定が含まれない。含まれる場合は既知のIDのみ許可する。
        if (Object.hasOwn(value, 'colorConfig')) {
            this.require(this.object(value.colorConfig) && Object.keys(ColorSettings.palettes).every(role =>
                Object.hasOwn(value.colorConfig, role) && ColorSettings.isId(role, value.colorConfig[role])) &&
                (!Object.hasOwn(value.colorConfig, 'mode') || ColorSettings.isMode(value.colorConfig.mode)),
                '色彩設定が正しくありません。');
        }
        const colorConfig = ColorSettings.normalize(value.colorConfig);
        return { taskConfig: TaskConfig.normalize(task), notifyConfig, colorConfig, sectionStates };
    },
    validateCheckpoint(value) {
        this.require(this.object(value) && typeof value.date === 'string' &&
            (value.date === '' || new Date(value.date).toDateString() === value.date) &&
            (value.lastTaskExpansionAt === null || TaskDate.isValidTimestamp(value.lastTaskExpansionAt)),
            '最終展開日時が正しくありません。');
        return { date: value.date, lastTaskExpansionAt: value.lastTaskExpansionAt };
    },
    validate(value) {
        this.require(this.object(value) && value.application === 'TodoScheduler', 'Todo Schedulerのバックアップファイルを選択してください。');
        this.require(value.version === this.version, '対応していないデータ形式のバージョンです。');
        this.require(typeof value.exportedAt === 'string' && !Number.isNaN(Date.parse(value.exportedAt)) && this.object(value.data));
        const keys = Object.keys(value.data);
        this.require(keys.length > 0 && keys.every(k => Object.hasOwn(this.labels, k)), '取り込めるデータがありません。');
        const data = {};
        for (const key of this.todoKeys) if (Object.hasOwn(value.data, key)) {
            data[key] = this.tasks(value.data[key]);
            for (const todo of data[key]) {
                this.require(key === 'completed' ? todo.isCompleted || todo.isFullCompleted : !todo.isCompleted && !todo.isFullCompleted,
                    'Todoの分類と完了状態が一致しません。');
            }
        }
        this.validateOccurrences(this.todoKeys.flatMap(k => data[k] || []));
        if (Object.hasOwn(value.data, 'daily')) {
            const daily = value.data.daily;
            this.require(this.object(daily));
            data.daily = { todos: this.tasks(daily.todos, true), activeDays: this.validateDays(daily.activeDays) };
        }
        if (Object.hasOwn(value.data, 'weekly')) {
            const weekly = value.data.weekly;
            this.require(this.object(weekly) && this.object(weekly.days) && Object.keys(weekly.days).length === 7 &&
                Array.isArray(weekly.dayCopyHistory));
            const days = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [i, this.tasks(weekly.days[i], true)]));
            const ids = Object.values(days).flat().map(t => t.id);
            this.require(new Set(ids).size === ids.length, '週間スケジュールのIDが重複しています。');
            const dayCopyHistory = weekly.dayCopyHistory.map(entry => {
                this.require(this.object(entry) && TaskDate.isValidKey(entry.scheduledDate));
                return { scheduledDate: entry.scheduledDate, source: this.task(entry.source, true) };
            });
            this.require(new Set(dayCopyHistory.map(e => e.scheduledDate + ':' + e.source.id)).size === dayCopyHistory.length,
                '曜日復元履歴が重複しています。');
            data.weekly = { days, dayCopyHistory };
        }
        if (Object.hasOwn(value.data, 'settings')) data.settings = this.validateSettings(value.data.settings);
        const checkpoint = value.checkpoint === undefined ? undefined : this.validateCheckpoint(value.checkpoint);
        if ([...this.todoKeys, 'daily', 'weekly'].every(k => Object.hasOwn(data, k))) {
            this.require(checkpoint, 'バックアップに最終展開日時がありません。');
        }
        return { application: 'TodoScheduler', version: this.version, exportedAt: value.exportedAt, data,
            ...(checkpoint ? { checkpoint } : {}) };
    },
    parse(text) {
        this.require(typeof text === 'string' && text.length <= this.maxFileSize, 'ファイルが大きすぎます。');
        let parsed;
        try { parsed = JSON.parse(text); } catch { throw new Error('JSONファイルとして読み込めませんでした。'); }
        return this.validate(parsed);
    },
    selected(keys, allowed = Object.keys(this.labels)) {
        this.require(Array.isArray(keys) && keys.length > 0 && keys.every(k => allowed.includes(k)) &&
            new Set(keys).size === keys.length, '対象データを選択してください。');
        return new Set(keys);
    },
    export(keys, now = new Date()) {
        const selected = this.selected(keys), state = this.capture(), data = {};
        for (const key of this.todoKeys) if (selected.has(key)) {
            data[key] = state.currentData.todos.filter(t => this.category(t, state, now) === key);
        }
        if (selected.has('daily')) data.daily = { todos: state.daily, activeDays: state.activeDays };
        if (selected.has('weekly')) data.weekly = { days: state.weekly, dayCopyHistory: state.currentData.weeklyDayCopyHistory || [] };
        if (selected.has('settings')) data.settings = state.settings;
        const backup = { application: 'TodoScheduler', version: this.version, exportedAt: now.toISOString(), data };
        if ([...this.todoKeys, 'daily', 'weekly'].every(k => selected.has(k))) {
            backup.checkpoint = { date: state.currentData.date, lastTaskExpansionAt: state.currentData.lastTaskExpansionAt ?? null };
        }
        // 自分自身で取り込める形式であることを出力時にも保証する。
        return this.validate(backup);
    },

    // 選択的な削除・上書きでは、今後の再展開を止めるための出自付き記録だけを残す。
    deletionRecord(todo, key, today, dayChanged) {
        // 日替わり更新の直前なら、未起動日展開が終わるまで過去分の出自記録も残す。
        if (!this.occurrence(todo) || (todo.scheduledDate < today && !dayChanged) ||
            (key === 'future' && todo.isDateOverride && !todo.isDeleted)) return null;
        return { ...todo, isDeleted: true, isFullCompleted: false };
    },
    prepare(mode, keys, backup = null, now = new Date(), original = this.capture()) {
        if (mode === 'reset') return this.initialState(now);
        this.require(mode === 'delete' || mode === 'import');
        if (mode === 'import') backup = this.validate(backup);
        const selected = this.selected(keys, mode === 'import' ? Object.keys(backup.data) : Object.keys(this.labels).filter(k => k !== 'settings'));
        const next = this.clone(original), today = TaskDate.toKey(now);
        const importing = mode === 'import';
        const fullTasks = importing && [...this.todoKeys, 'daily', 'weekly'].every(k => selected.has(k));
        const data = importing ? backup.data : {};
        if (selected.has('daily')) {
            next.daily = importing ? data.daily.todos : [];
            if (importing) next.activeDays = data.daily.activeDays;
        }
        if (selected.has('weekly')) {
            next.weekly = importing ? data.weekly.days : this.emptyWeek();
            next.currentData.weeklyDayCopyHistory = importing ? data.weekly.dayCopyHistory : [];
        }
        if (selected.has('settings')) next.settings = data.settings;

        const kept = [], retainedGuards = [];
        for (const todo of original.currentData.todos) {
            const key = this.category(todo, original, now);
            if (fullTasks) continue;
            if (selected.has(key)) {
                const guard = this.deletionRecord(todo, key, today, original.currentData.date !== now.toDateString());
                if (guard) retainedGuards.push(guard);
                continue;
            }
            // テンプレートの置換・削除に対して、既存の削除機能と同じく同期中の当日分だけを連動させる。
            if (TaskSchedule.canSync(todo, today) &&
                ((selected.has('daily') && todo.fromDailyId) || (selected.has('weekly') && todo.fromWeeklyId))) {
                const source = this.source(todo, next, true);
                if (!source) continue;
                const fields = TaskSchedule.getTaskSettings(source);
                const changed = Object.keys(fields).some(k => JSON.stringify(fields[k]) !== JSON.stringify(todo[k]));
                kept.push(changed ? { ...todo, ...fields, endNotified: false } : todo);
            } else kept.push(todo);
        }
        const incoming = importing ? this.todoKeys.filter(k => selected.has(k)).flatMap(k => data[k]) : [];
        const imported = incoming.filter(t => fullTasks || t.scheduledDate >= today ||
            (!this.hidden(t) && !t.isCompleted && t.isCarryOver));
        const ids = new Set(imported.map(t => t.id));
        const occurrences = new Set(imported.map(t => this.occurrence(t)).filter(Boolean));
        const conflicts = t => ids.has(t.id) || (this.occurrence(t) && occurrences.has(this.occurrence(t)));
        // 未選択の表示データと衝突する場合は、データを勝手に上書きしない。
        this.require(!kept.some(t => !this.hidden(t) && conflicts(t)),
            '選択していないTodoと重複する予定があります。取り込み対象や既存データを確認してください。');
        // 同じIDで別の出自を持つ内部記録は、安全に置換できないため変更しない。
        const importedById = new Map(imported.map(t => [t.id, t]));
        this.require(![...kept, ...retainedGuards].some(t => importedById.has(t.id) &&
            this.occurrence(t) !== this.occurrence(importedById.get(t.id))),
            '同じIDを持つ別の予定があります。バックアップと既存データを確認してください。');
        const merged = [...kept.filter(t => !this.hidden(t) || !conflicts(t)),
            ...retainedGuards.filter(t => !conflicts(t)), ...imported.map(todo => {
                // 元が存在しないインポート済みTodoも独立した予定として保持する。
                const source = this.source(todo, next, true);
                const templateSelected = selected.has(todo.fromDailyId ? 'daily' : 'weekly');
                return !fullTasks && this.occurrence(todo) && !this.hidden(todo) && !todo.isCompleted &&
                    (!source || (!templateSelected && !TaskSchedule.matchesTaskSettings(todo, source)))
                    ? { ...todo, isScheduleDetached: true } : todo;
            })];
        this.validateOccurrences(merged);
        next.currentData.todos = merged;
        if (fullTasks && backup.checkpoint) Object.assign(next.currentData, backup.checkpoint);
        // 週間の曜日復元履歴は当日かつ対応する実体が存在する場合だけ維持。
        if (selected.has('weekly')) next.currentData.weeklyDayCopyHistory = next.currentData.weeklyDayCopyHistory.filter(entry =>
            entry.scheduledDate === today && merged.some(t => t.fromWeeklyId === entry.source.id && t.scheduledDate === today));
        return next;
    },
    toStorage(state) {
        return {
            currentTodoList: state.currentData, dailyTodo: state.daily, dailyActiveDays: state.activeDays,
            weeklyTodo: state.weekly, taskConfig: state.settings.taskConfig,
            notifyConfig: state.settings.notifyConfig, colorConfig: state.settings.colorConfig, settingsSectionStates: state.settings.sectionStates
        };
    },
    // 複数キーの保存はLocalStorageの単一トランザクションではない。
    // 同期的な書き込み・更新失敗時は保存前の生データとメモリを復元する。
    apply(mode, keys, backup, now = new Date(), refresh = null) {
        const before = this.capture();
        const next = this.prepare(mode, keys, backup, now, before);
        const original = Object.fromEntries(this.storageKeys.map(key => [key, localStorage.getItem(key)]));
        const beforeStorage = this.toStorage(before), storage = this.toStorage(next);
        const writes = this.storageKeys.filter(k => mode === 'reset' || JSON.stringify(storage[k]) !== JSON.stringify(beforeStorage[k]));
        const serialized = Object.fromEntries(writes.map(k => [k, JSON.stringify(storage[k])]));
        try {
            for (const key of writes) localStorage.setItem(key, serialized[key]);
            this.assign(next);
            if (refresh) refresh();
        } catch (error) {
            let rollbackFailed = false;
            for (const key of [...this.storageKeys].reverse()) {
                try {
                    if (localStorage.getItem(key) === original[key]) continue;
                    if (original[key] === null) localStorage.removeItem(key);
                    else localStorage.setItem(key, original[key]);
                } catch { rollbackFailed = true; }
            }
            this.assign(before);
            if (rollbackFailed) throw new Error('保存に失敗し、データの復元も完了できませんでした。操作を中止し、バックアップを確認してください。');
            throw new Error('保存に失敗しました。操作前のデータを保持しています。');
        }
        return before;
    }
};
