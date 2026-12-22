/* ============================
   【データ構造仕様：タスクオブジェクト (Task Object Schema)】
   アプリ内でやり取りされるTodoデータは、以下のプロパティを持つオブジェクトとして扱われます。
   
   [基本情報]
   - id             : String  // 一意の識別子（例: "id-1623456789abcde"）
   - name           : String  // タスク名
   - scheduledDate  : String|null // 予定日（"YYYY-MM-DD"、日間・週間のテンプレートは null）
   - start          : String  // 開始時間（"HH:MM"）
   - end            : String  // 終了時間（"HH:MM"、時間指定なしの場合は "23:59"）
   
   [設定・タイプ]
   - hasTime        : Boolean // 時間指定の有無（true: あり, false: なし）
   - taskType       : String  // タスクの種類（'duration': 期間, 'check': 単発チェック）
   - isCarryOver    : Boolean // 翌日への持ち越し設定（true: 持ち越す）
   - notifyOverride : Object  // 個別通知設定（開始・終了の通知方法と音源の継承）
   
   [状態管理フラグ]
   - isCompleted    : Boolean // 通常完了フラグ（true: 完了済み）
   - isFullCompleted: Boolean // 完全完了フラグ（true: 完全に画面から消去）
   - isDeleted      : Boolean // 削除済みフラグ（true: ゴミ箱行き / ※現在は Current 以外は配列から直接消去）
   - endNotified    : Boolean // 終了時間の通知が実行されたかどうかのフラグ
   - completedTime  : String  // 完了ボタンを押した時間、または自動完了した時間（"HH:MM" / 未完了時は null）
   
   [出自・リンク情報]
   - isAdhoc        : Boolean // 単発で追加されたタスクかどうか（true: 単発）
   - fromWeeklyId   : String  // 週間スケジュールから生成された場合、その元データのID（単発・日間の場合は null）
   - fromDailyId    : String  // 日間スケジュールから生成された場合、その元データのID（単発・週間の場合は null）
   - isScheduleDetached : Boolean // 展開元IDは保持するが、スケジュールとの同期は行わない
   - isDateOverride : Boolean // 「特定日を変更」で指定した個別の予定（旧データは false 相当）
   - skipPeriod     : {startDate, endDate} // テンプレートのみ。両端を含む、未設定は省略
   ============================ */

/* ============================
   TaskDate: タスクの予定日を扱う共通ユーティリティ
   目的: UTCではなく端末のローカル日付を基準に、一貫した日付形式を扱う
   ============================ */
const TaskDate = {
    // 日付を YYYY-MM-DD 形式に変換
    toKey(date = new Date()) {
        const y = date.getFullYear();
        const m = String(date.getMonth() + 1).padStart(2, '0');
        const d = String(date.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    },

    // 予定日前と当日・過去を区別する。日付だけで判定し、時刻には依存しない。
    isFuture(value, todayKey = this.toKey()) {
        return this.isValidKey(value) && value > todayKey;
    },

    // 未来に分類する開始日時：明日以降、または今日の現在時刻より後（分単位）。
    isFutureStart(value, start, now = new Date()) {
        const todayKey = this.toKey(now);
        return this.isFuture(value, todayKey) ||
            (value === todayKey && /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(start) &&
                start > this.toTimeKey(now));
    },

    // 単発または同期を切り離した未完了Todoは、開始時刻を予約・延期できる。
    isReservable(todo) {
        if (!todo || todo.isCompleted || todo.isFullCompleted || todo.isDeleted) return false;
        const hasSource = !!(todo.fromDailyId || todo.fromWeeklyId);
        return hasSource ? !!todo.isScheduleDetached : !!todo.isAdhoc;
    },

    // 未来日分は従来通り保護し、当日の開始前は予約可能な未完了Todoを未来扱いにする。
    // 通常の同期中のTodoや、完了記録の表示ルールは変更しない。
    isUpcoming(todo, now = new Date()) {
        if (!todo) return false;
        return this.isFuture(todo.scheduledDate, this.toKey(now)) ||
            (this.isReservable(todo) && this.isFutureStart(todo.scheduledDate, todo.start, now));
    },

    // 明日は端末のローカル暦で計算する（UTC変換や24時間の加算はしない）。
    tomorrowKey(now = new Date()) {
        const date = new Date(now);
        date.setDate(date.getDate() + 1);
        return this.toKey(date);
    },

    // ローカル時刻を HH:MM 形式に変換（展開判定は分単位）
    toTimeKey(date = new Date()) {
        return String(date.getHours()).padStart(2, '0') + ':' +
            String(date.getMinutes()).padStart(2, '0');
    },

    // 保存した展開日時（Unix時刻・ミリ秒）の検証
    isValidTimestamp(value) {
        return Number.isSafeInteger(value) && value > 0 &&
            !Number.isNaN(new Date(value).getTime());
    },

    // YYYY-MM-DD 形式の有効な日付か判定
    isValidKey(value) {
        if (typeof value !== 'string' ||
            !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
            return false;
        }

        const date = new Date(value + 'T00:00:00');
        return !Number.isNaN(date.getTime()) &&
            this.toKey(date) === value;
    },

    // 既存の保存形式（Date.toDateString()）から日付を取得
    // 有効な既存日付がない場合は当日の日付で補間する
    fromStoredDate(value) {
        if (this.isValidKey(value)) return value;

        const date = new Date(value || '');
        return !Number.isNaN(date.getTime()) &&
            date.toDateString() === value
            ? this.toKey(date)
            : this.toKey();
    }
};

/* ============================
   TaskSchedule: スケジュールと展開済みTodoの同期判定
   目的: 完了済み・過去分などを元スケジュールの変更から保護する
   ============================ */
const TaskSchedule = {
    // 展開済み判定とは別の判定。展開元ID・予定日は変更しない。
    canSync(todo, todayKey = TaskDate.toKey()) {
        return !!todo &&
            todo.scheduledDate === todayKey &&
            !!(todo.fromDailyId || todo.fromWeeklyId) &&
            !todo.isAdhoc &&
            !todo.isCompleted &&
            !todo.isFullCompleted &&
            !todo.isDeleted &&
            !todo.isScheduleDetached;
    },

    // 元の種類・曜日・IDを明示し、同名の別スケジュールに紐付けない。
    getSource(ref) {
        if (ref?.sourceKey === 'fromDailyId') {
            return TodoStore.dailyData.find(todo => todo.id === ref.sourceId) || null;
        }
        if (ref?.sourceKey === 'fromWeeklyId') {
            return TodoStore.data[ref.dayIdx]?.find(todo => todo.id === ref.sourceId) || null;
        }
        return null;
    },

    getApplicableDays(ref) {
        if (!this.getSource(ref)) return [];
        return ref.sourceKey === 'fromDailyId' ? TodoStore.dailyActiveDays : [ref.dayIdx];
    },

    getNearestApplicableDate(ref, now = new Date()) {
        const days = this.getApplicableDays(ref);
        for (let offset = 0; offset < 7; offset++) {
            const date = new Date(now);
            date.setDate(date.getDate() + offset);
            if (days.includes(date.getDay())) return TaskDate.toKey(date);
        }
        return '';
    },

    // 旧データの未定義・不正値は未設定として扱う。日付比較はローカル暦のキーで行う。
    getSkipPeriod(schedule) {
        const period = schedule?.skipPeriod;
        return period && TaskDate.isValidKey(period.startDate) && TaskDate.isValidKey(period.endDate) &&
            period.startDate <= period.endDate ? period : null;
    },

    isSkippedOnDate(schedule, scheduledDate) {
        const period = this.getSkipPeriod(schedule);
        return !!period && TaskDate.isValidKey(scheduledDate) &&
            period.startDate <= scheduledDate && scheduledDate <= period.endDate;
    },

    validateSkipPeriod(startDate, endDate, source, now = new Date()) {
        if (!source) return '元のスケジュールが見つかりません';
        if (startDate === '' && endDate === '') return '';
        if (!TaskDate.isValidKey(startDate) || !TaskDate.isValidKey(endDate)) {
            return '開始日と終了日の両方を設定してください';
        }
        if (endDate < startDate) return '終了日は開始日以降に設定してください';
        const today = TaskDate.toKey(now);
        // 継続中の期間の開始日だけは、過去の保存値をそのまま維持できる。
        if (endDate < today || (startDate < today && startDate !== this.getSkipPeriod(source)?.startDate)) {
            return '今日以降の日付を設定してください';
        }
        return '';
    },

    // 予定の出自から元テンプレートを取得する。日間の曜日OFFでも元のIDは変わらない。
    getLinkedSource(todo) {
        if (!todo || !TaskDate.isValidKey(todo.scheduledDate)) return null;
        const dayIdx = new Date(todo.scheduledDate + 'T00:00:00').getDay();
        return todo.fromDailyId
            ? this.getSource({ sourceKey: 'fromDailyId', sourceId: todo.fromDailyId, dayIdx: null })
            : this.getSource({ sourceKey: 'fromWeeklyId', sourceId: todo.fromWeeklyId, dayIdx });
    },

    // 期間に含まれる変更・延期済みの予約。元の種類・ID・曜日を厳密に照合する。
    getSkipConflictIds(ref, now = new Date()) {
        const source = this.getSource(ref);
        if (!source) return new Set();
        return new Set(TodoStore.currentData.todos.filter(todo =>
            TaskDate.isReservable(todo) && todo.scheduledDate >= TaskDate.toKey(now) &&
            this.getLinkedSource(todo) === source && this.isSkipSuppressed(todo)
        ).map(todo => todo.id));
    },

    // 実体の設定を消さず、未完了の出自付きTodoだけを抑制する。
    isSkipSuppressed(todo) {
        return !!todo && !todo.isCompleted && !todo.isFullCompleted && !todo.isDeleted &&
            !todo.isAdhoc && this.isSkippedOnDate(this.getLinkedSource(todo), todo.scheduledDate);
    },

    // スキップ中の予約は当日の開始時刻を過ぎても未来側で確認・取り消しできる。
    isUpcomingOrSkipped(todo, now = new Date()) {
        return TaskDate.isUpcoming(todo, now) ||
            (TaskDate.isReservable(todo) && todo.scheduledDate === TaskDate.toKey(now) &&
                this.isSkipSuppressed(todo));
    },

    // 必ず未起動日展開とチェックポイントの保存が成功した後で呼ぶ。
    clearExpiredSkipPeriods(todayKey) {
        const clear = todos => todos.map(todo => {
            const period = this.getSkipPeriod(todo);
            if (!period || period.endDate >= todayKey) return todo;
            const { skipPeriod, ...rest } = todo;
            return rest;
        });
        const daily = clear(TodoStore.dailyData);
        if (daily.some((todo, i) => todo !== TodoStore.dailyData[i])) TodoStore.saveDaily(daily);
        const weekly = Object.fromEntries(Object.entries(TodoStore.data).map(([day, todos]) => [day, clear(todos)]));
        if (Object.keys(weekly).some(day => weekly[day].some((todo, i) => todo !== TodoStore.data[day][i]))) {
            TodoStore.saveWeekly(weekly);
        }
    },

    // 指定された予定日に元のスケジュールが現在も適用されるかを確認する。
    getOccurrenceSource(todo) {
        if (!todo || !TaskDate.isValidKey(todo.scheduledDate)) return null;
        const dayIdx = new Date(todo.scheduledDate + 'T00:00:00').getDay();
        const ref = todo.fromDailyId
            ? { sourceKey: 'fromDailyId', sourceId: todo.fromDailyId, dayIdx: null }
            : { sourceKey: 'fromWeeklyId', sourceId: todo.fromWeeklyId, dayIdx };
        return this.getApplicableDays(ref).includes(dayIdx) ? this.getSource(ref) : null;
    },

    // 元の適用がなくなっても予約自体は維持する。状態は現在の出自・曜日から導出する。
    isMissingFutureSource(todo, now = new Date()) {
        return TaskDate.isReservable(todo) && this.isUpcomingOrSkipped(todo, now) &&
            !!(todo.fromDailyId || todo.fromWeeklyId) && !this.getOccurrenceSource(todo);
    },

    getMissingFutureIds(now = new Date()) {
        return new Set(TodoStore.currentData.todos
            .filter(todo => this.isMissingFutureSource(todo, now)).map(todo => todo.id));
    },

    // 展開済み判定と特定日の変更で同じ出自・予定日の組を使用する。
    findOccurrence(sourceKey, sourceId, scheduledDate, todos = TodoStore.currentData.todos) {
        return todos.find(todo => todo[sourceKey] === sourceId && todo.scheduledDate === scheduledDate);
    },

    getDateOverrideTarget(ref, scheduledDate, now = new Date()) {
        const source = this.getSource(ref);
        if (!source) return { error: '元のスケジュールが見つかりません' };
        const applicableDays = this.getApplicableDays(ref);
        if (!applicableDays.length) return { source, error: '適用曜日が設定されていません' };
        if (!TaskDate.isValidKey(scheduledDate) || scheduledDate < TaskDate.toKey(now)) {
            return { source, error: '予定日は今日以降の日付を設定してください' };
        }
        if (!applicableDays.includes(new Date(scheduledDate + 'T00:00:00').getDay())) {
            return { source, error: 'スケジュールの適用曜日を選択してください' };
        }
        const existing = this.findOccurrence(ref.sourceKey, ref.sourceId, scheduledDate);
        if (existing?.isCompleted || existing?.isFullCompleted) {
            return { source, existing, error: '完了済みの予定は変更できません' };
        }
        return { source, existing };
    },

    // 出現曜日設定で同じTodoとして扱う既存の比較条件。
    matchesWeeklyTodo(a, b) {
        return !!a && !!b &&
            a.name === b.name &&
            a.start === b.start &&
            a.end === b.end &&
            a.hasTime === b.hasTime &&
            a.taskType === b.taskType;
    },

    // 曜日設定と一括編集で共用する。同一曜日に複数ある場合は従来通り最初の一致を扱う。
    findWeeklyMatches(dayIdx, todoId) {
        const source = TodoStore.data[dayIdx]?.find(todo => todo.id === todoId);
        if (!source) return null;
        return Array.from({ length: 7 }, (_, i) =>
            i === dayIdx ? source :
                TodoStore.data[i].find(todo => this.matchesWeeklyTodo(todo, source)) || null
        );
    },

    // 編集開始時の元設定と対象IDを保持する。フォームを書き換えた後に再検索しない。
    captureWeeklyEdit(dayIdx, todoId) {
        const matches = this.findWeeklyMatches(dayIdx, todoId);
        if (!matches) return null;
        return {
            dayIdx,
            todoId,
            original: { ...matches[dayIdx] },
            matchedIds: matches.map(todo => todo?.id ?? null)
        };
    },

    // 曜日ごとに異なる設定を維持するため、編集元の変更箇所だけを抽出する。
    getChangedTaskSettings(original, edited) {
        const before = this.getTaskSettings(original);
        const after = this.getTaskSettings(edited);
        return Object.fromEntries(
            Object.entries(after).filter(([key, value]) => key === 'notifyOverride'
                ? !NotificationSettings.equal(before[key], value, TodoStore.notifyConfig)
                : before[key] !== value)
        );
    },

    // 変更後のタイプと時刻設定に従って、連動する項目を正規化する。
    applyTaskSettings(todo, changes) {
        const updated = { ...todo, ...changes };
        updated.notifyOverride = NotificationSettings.normalize(updated.notifyOverride, TodoStore.notifyConfig);
        if (!updated.hasTime) {
            updated.end = "23:59";
            updated.taskType = 'check';
        }
        if (updated.taskType !== 'check') updated.isCarryOver = false;
        return updated;
    },

    // 復活時の比較では、旧データの省略された初期値や開始のみの終了時刻を正規化する。
    getTaskSettings(todo) {
        const hasTime = todo.hasTime !== undefined ? !!todo.hasTime : true;
        return {
            name: todo.name || "",
            start: todo.start || "09:00",
            end: hasTime ? (todo.end || "10:00") : "23:59",
            hasTime,
            taskType: todo.taskType || "duration",
            isCarryOver: !!todo.isCarryOver,
            notifyOverride: NotificationSettings.normalize(todo.notifyOverride, TodoStore.notifyConfig)
        };
    },

    // 復活時は曜日設定の比較条件に加えて、持ち越し・個別通知設定も一致する必要がある。
    matchesTaskSettings(a, b) {
        if (!a || !b) return false;
        const left = this.getTaskSettings(a);
        const right = this.getTaskSettings(b);
        return this.matchesWeeklyTodo(left, right) &&
            left.isCarryOver === right.isCarryOver &&
            NotificationSettings.equal(left.notifyOverride, right.notifyOverride, TodoStore.notifyConfig);
    },

    // 保存時点で当日に適用されている元スケジュールを、出自IDから取得する。
    // 同名・同時刻の別タスクや一時保存中の週間テンプレートには紐付けない。
    getActiveSource(todo, now = new Date()) {
        if (!todo || todo.isAdhoc || todo.scheduledDate !== TaskDate.toKey(now)) return null;
        const day = now.getDay();
        if (todo.fromDailyId) {
            if (!TodoStore.dailyActiveDays.includes(day)) return null;
            return TodoStore.dailyData.find(source => source.id === todo.fromDailyId) || null;
        }
        if (todo.fromWeeklyId) {
            return TodoStore.data[day].find(source => source.id === todo.fromWeeklyId) || null;
        }
        return null;
    },

    // 完了時の内容ではなく、復活時に保存する設定と現在の元スケジュールを比較する。
    canReconnect(todo, now = new Date()) {
        return this.matchesTaskSettings(todo, this.getActiveSource(todo, now));
    },

    // 曜日設定と一括編集からの再追加で、当日分の保護された展開元IDを引き継ぐ。
    takeWeeklyDayCopySource(history, baseTodo, todayKey) {
        const index = history.findIndex(entry =>
            this.matchesWeeklyTodo(entry.source, baseTodo) &&
            TodoStore.currentData.todos.some(todo =>
                todo.fromWeeklyId === entry.source.id && todo.scheduledDate === todayKey
            ) &&
            !Object.values(TodoStore.data).some(todos =>
                todos.some(todo => todo.id === entry.source.id)
            )
        );
        if (index === -1) return null;
        return history.splice(index, 1)[0].source;
    },

    // 曜日設定で取り外した当日分の週間テンプレートの記録だけ取得する。
    // 日付を跨いだ記録や旧データの未定義フィールドは引き継がない。
    getWeeklyDayCopyHistory(currentData, todayKey = TaskDate.toKey()) {
        const history = currentData.weeklyDayCopyHistory;
        if (!Array.isArray(history)) return [];
        return history.filter(entry =>
            entry?.scheduledDate === todayKey &&
            typeof entry.source?.id === 'string' && entry.source.id.length > 0
        );
    }
};

/* 表示のためだけに配列をコピーして並べ替える。保存データの順序は変更しない。 */
const TaskSort = {
    nameCollator: new Intl.Collator('ja', { numeric: true }),

    sort(todos, mode, todayKey = null) {
        const dateOf = todo => TaskDate.isValidKey(todo.scheduledDate) ? todo.scheduledDate : todayKey;
        const compareDate = (a, b) => todayKey === null ? 0 : dateOf(a).localeCompare(dateOf(b));
        if (mode === 'name') {
            return [...todos].sort((a, b) =>
                this.nameCollator.compare(a.name, b.name) ||
                // 照合上同じ名前（かなの違い等）でも、完全一致を一つにまとめる。
                (a.name === b.name ? 0 : a.name < b.name ? -1 : 1) ||
                compareDate(a, b) || a.start.localeCompare(b.start)
            );
        }
        const timeKey = mode === 'end' ? 'end' : 'start';
        // 同日・同時刻の順序は従来通り入力順を維持する。
        return [...todos].sort((a, b) => compareDate(a, b) || a[timeKey].localeCompare(b[timeKey]));
    }
};

/* ============================
   TaskFactory: タスク生成の雛形関数
   目的: どこでタスクを作っても必ず同じプロパティを持つようにし、バグを防ぐ
   ============================ */
const TaskFactory = {
    create(params = {}) {
        return {
            id: params.id || "id-" + Date.now() + Math.random().toString(36).substr(2, 5),
            name: params.name || "",
            scheduledDate: params.scheduledDate || null,
            start: params.start || "09:00",
            end: params.end || "10:00",
            hasTime: params.hasTime !== undefined ? params.hasTime : true,
            taskType: params.taskType || "duration",
            isCarryOver: !!params.isCarryOver,
            notifyOverride: NotificationSettings.normalize(params.notifyOverride, TodoStore.notifyConfig),

            isCompleted: !!params.isCompleted,
            isFullCompleted: !!params.isFullCompleted,
            isDeleted: !!params.isDeleted,
            endNotified: !!params.endNotified,
            completedTime: params.completedTime || null,

            isAdhoc: !!params.isAdhoc,
            fromWeeklyId: params.fromWeeklyId || null,
            fromDailyId: params.fromDailyId || null,
            isScheduleDetached: !!params.isScheduleDetached,
            isDateOverride: !!params.isDateOverride,
            // 期間は元テンプレートの設定。展開した実体や新規の別曜日にはコピーしない。
            ...(!params.scheduledDate && TaskSchedule.getSkipPeriod(params)
                ? { skipPeriod: { ...TaskSchedule.getSkipPeriod(params) } } : {})
        };
    }
};

/* ============================
   TaskConfig: タスク管理設定の初期値と入力値の補正
   ============================ */
const TaskConfig = {
    normalize(config = {}) {
        const days = config?.maxMissedTaskDays;
        return {
            skipMissedTasks: config?.skipMissedTasks !== false,
            maxMissedTaskDays: Number.isInteger(days) ? Math.max(1, Math.min(6, days)) : 1
        };
    },

    load() {
        try {
            return this.normalize(JSON.parse(localStorage.getItem('taskConfig')));
        } catch {
            return this.normalize();
        }
    }
};

/* 色彩設定は用途別のプリセットIDのみを保存する。実際の色は base.css で定義。 */
const ColorSettings = {
    palettes: Object.freeze({
        main: Object.freeze({ blue: '青', pink: 'ピンク', purple: '紫', green: '緑', yellow: '黄色' }),
        complete: Object.freeze({ 'light-blue': '水色', 'light-pink': '薄ピンク', 'light-purple': '薄紫', lime: '黄緑', 'light-yellow': '薄黄色' }),
        warning: Object.freeze({ red: '赤', gray: 'グレー', yellow: '黄色', beige: '薄茶', purple: '紫' })
    }),
    defaults: Object.freeze({ main: 'blue', complete: 'light-blue', warning: 'red' }),

    isId(role, id) {
        return Object.hasOwn(this.palettes, role) && typeof id === 'string' &&
            Object.hasOwn(this.palettes[role], id);
    },

    normalize(value) {
        return Object.fromEntries(Object.entries(this.defaults).map(([role, fallback]) =>
            [role, this.isId(role, value?.[role]) ? value[role] : fallback]));
    },

    load() {
        try {
            return this.normalize(JSON.parse(localStorage.getItem('colorConfig')));
        } catch {
            return this.normalize();
        }
    },

    apply(value) {
        const config = this.normalize(value);
        if (typeof document === 'undefined') return;
        for (const [role, id] of Object.entries(config)) {
            document.documentElement?.setAttribute?.(`data-theme-${role}`, id);
        }
    }
};

/* ============================
   TodoStore: アプリケーションのデータ管理（LocalStorageとの通信と状態保持）
   目的: 週間、日間、現在のTodoデータ、および設定情報の保存と読み込みを行う
   ============================ */
// 管理対象のキーは初回起動判定とデータ管理で共用する。
const TODO_STORAGE_KEYS = Object.freeze([
    'currentTodoList', 'dailyTodo', 'dailyActiveDays', 'weeklyTodo',
    'taskConfig', 'notifyConfig', 'colorConfig', 'settingsSectionStates'
]);

const TodoStore = {
    // SoundSettings.load() が初期値を保存する前に判定する。
    // 空の配列・設定だけが保存されている既存環境も初回起動にはしない。
    isFirstLaunch: TODO_STORAGE_KEYS.every(key => localStorage.getItem(key) === null),

    // --------------------------------------------------------
    // 1. 週間スケジュール (Weekly Schedule)
    // --------------------------------------------------------
    // 各曜日（0:日曜日 〜 6:土曜日）ごとに固定で入るタスクのリストを管理。
    // LocalStorage Key: 'weeklyTodo'
    data: JSON.parse(localStorage.getItem('weeklyTodo')) || {
        0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: []
    },

    // --------------------------------------------------------
    // 2. 日間スケジュール (Daily Schedule)
    // --------------------------------------------------------
    // 毎日（指定した曜日に）共通で発生するルーチンタスクのリストを管理。
    // LocalStorage Key: 'dailyTodo'
    dailyData: JSON.parse(localStorage.getItem('dailyTodo')) || [],

    // 日間スケジュールを適用する「曜日」の配列（初期値は0〜6の毎日）。
    // LocalStorage Key: 'dailyActiveDays'
    dailyActiveDays: JSON.parse(localStorage.getItem('dailyActiveDays')) || [0, 1, 2, 3, 4, 5, 6],

    // --------------------------------------------------------
    // 3. 現在のTodo (Current Todo)
    // --------------------------------------------------------
    // 「今日」実行すべきタスクのリストと、その基準となる日付を管理。
    // 週間・日間スケジュールからコピーされたものや、今日単発で追加されたタスクが入る。
    // date: どの日付のデータか（日替わり判定に使用）
    // todos: 実際のタスクオブジェクトの配列
    // lastTaskExpansionAt: 最後に正常に保存された展開処理の日時（Unix時刻・ミリ秒 / 初回はnull）
    // weeklyDayCopyHistory: 出現曜日設定で削除した当日分の週間テンプレートの一時記録
    // LocalStorage Key: 'currentTodoList'
    currentData: {
        date: "",
        todos: [],
        lastTaskExpansionAt: null,
        weeklyDayCopyHistory: [],
        ...(JSON.parse(localStorage.getItem('currentTodoList')) || {})
    },

    // タスク管理設定（設定画面は Step 6 で追加）
    taskConfig: TaskConfig.load(),

    // --------------------------------------------------------
    // 4. アプリケーション設定 (Settings / Notify Config)
    // --------------------------------------------------------
    // 通知音、完了エフェクトなどのユーザー設定を管理。
    // LocalStorage Key: 'notifyConfig'
    notifyConfig: SoundSettings.load(),
    colorConfig: ColorSettings.load(),

    // ========================================================
    // データ保存用メソッド群 (Save Methods)
    // ========================================================

    // 週間スケジュールの保存
    saveWeekly(newData) {
        localStorage.setItem('weeklyTodo', JSON.stringify(newData));
        this.data = newData;
    },

    // 現在のTodo（今日やるタスクと日付）の保存
    saveCurrent(newCurrentData) {
        // Todoと最終展開日時を同じキーへ保存し、成功してから参照を更新
        localStorage.setItem('currentTodoList', JSON.stringify(newCurrentData));
        this.currentData = newCurrentData;
    },

    // 旧バージョンのデータに予定日を補間する（アプリ起動時に実行）
    migrateScheduledDates() {
        const fallbackDate = TaskDate.fromStoredDate(this.currentData.date);
        let currentChanged = false;

        this.currentData.todos.forEach(todo => {
            // 既に正しい予定日を持つタスクは上書きしない
            if (!TaskDate.isValidKey(todo.scheduledDate)) {
                todo.scheduledDate = fallbackDate;
                currentChanged = true;
            }
        });

        if (currentChanged) this.saveCurrent(this.currentData);

        // 日間・週間の元データは予定日を持たないテンプレート
        const normalizeTemplates = (todos) => {
            let changed = false;
            todos.forEach(todo => {
                if (todo.scheduledDate !== null) {
                    todo.scheduledDate = null;
                    changed = true;
                }
            });
            return changed;
        };

        if (normalizeTemplates(this.dailyData)) {
            this.saveDaily(this.dailyData);
        }

        let weeklyChanged = false;
        for (let i = 0; i < 7; i++) {
            if (normalizeTemplates(this.data[i])) weeklyChanged = true;
        }
        if (weeklyChanged) this.saveWeekly(this.data);
    },

    // 旧個別通知設定を全ての保存先で正規化する。予定日・ID・履歴は変更しない。
    migrateNotificationSettings() {
        const normalize = todo => {
            const value = NotificationSettings.normalize(todo.notifyOverride, this.notifyConfig);
            return JSON.stringify(todo.notifyOverride) === JSON.stringify(value)
                ? todo : { ...todo, notifyOverride: value };
        };
        const migrateList = todos => {
            const next = todos.map(normalize);
            return next.some((todo, i) => todo !== todos[i]) ? next : todos;
        };
        const current = this.currentData;
        const todos = migrateList(current.todos);
        const history = Array.isArray(current.weeklyDayCopyHistory) ? current.weeklyDayCopyHistory : [];
        const nextHistory = history.map(entry => {
            if (!entry?.source) return entry;
            const source = normalize(entry.source);
            return source === entry.source ? entry : { ...entry, source };
        });
        if (todos !== current.todos || nextHistory.some((entry, i) => entry !== history[i])) {
            this.saveCurrent({ ...current, todos, weeklyDayCopyHistory: nextHistory });
        }
        const daily = migrateList(this.dailyData);
        if (daily !== this.dailyData) this.saveDaily(daily);
        const weekly = Object.fromEntries(Object.entries(this.data).map(([day, list]) => [day, migrateList(list)]));
        if (Object.keys(weekly).some(day => weekly[day] !== this.data[day])) this.saveWeekly(weekly);
    },

    // 日間スケジュール（ルーチンタスク自体）の保存
    saveDaily(newDailyData) {
        localStorage.setItem('dailyTodo', JSON.stringify(newDailyData));
        this.dailyData = newDailyData;
    },

    // 日間スケジュールの適用曜日の保存
    saveDailyActiveDays(newActiveDays) {
        this.dailyActiveDays = newActiveDays;
        localStorage.setItem('dailyActiveDays', JSON.stringify(this.dailyActiveDays));
    },

    // タスク管理設定の保存（Step 6 の設定画面からも使用）
    saveTaskConfig(newConfig) {
        const config = TaskConfig.normalize({ ...this.taskConfig, ...newConfig });
        localStorage.setItem('taskConfig', JSON.stringify(config));
        this.taskConfig = config;
    },

    // アプリケーション設定の保存
    saveNotifyConfig(newConfig) {
        this.notifyConfig = SoundSettings.normalize(newConfig);
        localStorage.setItem('notifyConfig', JSON.stringify(this.notifyConfig));
    },

    saveColorConfig(newConfig) {
        const config = ColorSettings.normalize(newConfig);
        localStorage.setItem('colorConfig', JSON.stringify(config));
        this.colorConfig = config;
        ColorSettings.apply(config);
    },

    // ========================================================
    // データ取得用メソッド群 (Getter Methods)
    // ========================================================

    // 指定した曜日インデックス（0〜6）の週間スケジュール配列を取得
    getTodosByDay(dayIdx) {
        return this.data[dayIdx];
    }
};