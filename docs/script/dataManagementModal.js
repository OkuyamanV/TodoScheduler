/* 選択フォームと最終確認は別モーダル。キャンセル時は選択・ファイルを保持する。 */
const DataManagementModal = {
    modalId: 'data-management-modal',
    confirmId: 'data-management-confirm-modal',
    session: 0,
    backup: null,
    mode: null,
    get(suffix) { return document.getElementById('data-management-' + suffix); },
    setError(message = '', confirm = false) {
        const el = this.get(confirm ? 'confirm-error' : 'error');
        el.textContent = message;
        el.classList.toggle('hidden', !message);
    },
    open(mode) {
        if (ModalManager.getTopModal()?.id !== 'notify-settings-modal') return;
        const pending = ModalManager.hasUnsavedChanges('notify-settings-modal');
        this.get('settings-note').classList.toggle('hidden', !pending);
        if (pending) return;
        this.mode = mode;
        this.backup = null;
        this.session++;
        if (mode === 'reset') {
            this.confirm([]);
            return;
        }
        const isImport = mode === 'import';
        const title = { export: 'エクスポート', import: 'インポート', delete: 'データ削除' }[mode];
        this.get('title').textContent = title;
        this.get('title').classList.toggle('data-danger', mode === 'delete');
        this.get('prompt').textContent = (mode === 'delete' ? '削除' : title) + 'するデータを選択';
        this.get('file-group').classList.toggle('hidden', !isImport);
        this.get('file').value = '';
        this.get('file-message').textContent = '';
        this.get('file-message').classList.remove('data-danger');
        this.get('note').textContent = isImport ? '選択した項目の既存データは上書きされます。予定日は取り込み時の日時で判定されます。' :
            mode === 'delete' ? 'スケジュール設定を削除すると、同期中の当日Todoも削除されます。' : '';
        this.setError();
        const action = this.get('action');
        action.textContent = mode === 'delete' ? '削除する' : title;
        action.classList.toggle('data-danger-action', mode === 'delete');
        action.onclick = () => this.submit();
        this.get('cancel').onclick = () => ModalManager.close(this.modalId);
        this.get('file').onchange = () => this.readFile();
        this.get('all').onchange = () => {
            for (const input of this.inputs()) if (!input.disabled) input.checked = this.get('all').checked;
            this.refresh();
        };
        this.renderOptions(mode === 'export' ? Object.keys(DataManagement.labels) : []);
        ModalManager.open(this.modalId, { onClose: () => { this.session++; this.backup = null; } });
    },
    inputs() { return [...this.get('options').querySelectorAll('input[type=checkbox]')]; },
    chosen() { return this.inputs().filter(input => !input.disabled && input.checked).map(input => input.value); },
    renderOptions(checked) {
        const container = this.get('options');
        container.replaceChildren();
        for (const [key, label] of Object.entries(DataManagement.labels)) {
            if (this.mode === 'delete' && key === 'settings') continue;
            const row = document.createElement('label');
            row.className = 'data-management-option';
            const input = document.createElement('input');
            input.type = 'checkbox';
            input.value = key;
            input.id = 'data-management-option-' + key;
            input.disabled = this.mode === 'import' && !Object.hasOwn(this.backup?.data || {}, key);
            input.checked = !input.disabled && checked.includes(key);
            input.onchange = () => this.refresh();
            row.append(input, document.createTextNode(label));
            container.append(row);
        }
        this.refresh();
    },
    refresh() {
        const enabled = this.inputs().filter(input => !input.disabled);
        const count = this.chosen().length;
        const all = this.get('all');
        all.disabled = enabled.length === 0;
        all.checked = enabled.length > 0 && count === enabled.length;
        all.indeterminate = count > 0 && count < enabled.length;
        this.get('action').disabled = count === 0;
        this.setError();
    },
    async readFile() {
        const token = ++this.session;
        const file = this.get('file').files[0];
        this.backup = null;
        this.renderOptions([]);
        const status = this.get('file-message');
        status.classList.remove('data-danger');
        if (!file) { status.textContent = ''; return; }
        status.textContent = 'ファイルを確認しています…';
        try {
            DataManagement.require(file.size <= DataManagement.maxFileSize, 'ファイルが大きすぎます。');
            const parsed = DataManagement.parse(await file.text());
            if (token !== this.session) return;
            this.backup = parsed;
            this.renderOptions(Object.keys(parsed.data));
            status.textContent = '読み込み可能なファイルです。';
        } catch (error) {
            if (token !== this.session) return;
            status.classList.add('data-danger');
            status.textContent = error.message || 'ファイルを読み込めませんでした。';
        }
    },
    download(backup, now) {
        // 任意のファイル名やURLはバックアップから使用しない。
        let file = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
        // 整形でサイズ上限を超える場合は圧縮したJSONを使う。
        if (file.size > DataManagement.maxFileSize) file = new Blob([JSON.stringify(backup)], { type: 'application/json' });
        DataManagement.require(file.size <= DataManagement.maxFileSize, 'ファイルが大きすぎます。対象を分けてエクスポートしてください。');
        const url = URL.createObjectURL(file);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'TodoScheduler_' + TaskDate.toKey(now) + '_' + TaskDate.toTimeKey(now).replace(':', '-') +
            '-' + String(now.getSeconds()).padStart(2, '0') + '.json';
        document.body.append(a);
        try { a.click(); } finally {
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
        }
    },
    submit() {
        const keys = this.chosen();
        if (!keys.length) return;
        if (this.mode !== 'export') { this.confirm(keys); return; }
        try {
            const now = new Date();
            this.download(DataManagement.export(keys, now), now);
            ModalManager.close(this.modalId);
            this.resultToast('エクスポート', 'バックアップファイルのダウンロードを開始しました。');
        } catch (error) { this.setError(error.message || 'エクスポートできませんでした。'); }
    },
    confirm(keys) {
        const mode = this.mode;
        const reset = mode === 'reset', importing = mode === 'import';
        const title = reset ? 'データリセット' : importing ? 'インポート' : 'データ削除';
        this.get('confirm-title').textContent = title + 'の確認';
        this.get('confirm-title').classList.toggle('data-danger', !importing);
        this.get('confirm-question').textContent = reset ? '本当にデータをリセットしますか？' :
            importing ? '以下のデータを上書きしますか？' : '本当に以下のデータを削除しますか？';
        const list = this.get('confirm-items');
        list.replaceChildren();
        for (const key of keys) {
            const item = document.createElement('li');
            item.textContent = DataManagement.labels[key];
            list.append(item);
        }
        this.get('confirm-note').textContent = reset ? 'すべてのTodo・スケジュール・アプリ設定が初期状態に戻ります。この操作は取り消せません。' :
            importing ? '選択していない項目は保持します。ただし元スケジュールの変更は当日の同期中Todoに反映されます。' :
                'この操作は取り消せません。元スケジュールを削除すると当日の同期中Todoも削除されます。特定日の変更を削除すると元の予定に戻ります。';
        this.setError('', true);
        const action = this.get('confirm-action');
        action.textContent = reset ? 'リセット' : importing ? 'インポート' : '削除する';
        action.classList.toggle('data-danger-action', !importing);
        action.disabled = false;
        action.onclick = () => this.apply(mode, keys);
        this.get('confirm-cancel').onclick = () => ModalManager.close(this.confirmId);
        ModalManager.open(this.confirmId);
    },
    apply(mode, keys) {
        const action = this.get('confirm-action');
        if (action.disabled) return;
        action.disabled = true;
        const now = new Date();
        let before;
        const viewMode = document.getElementById('current-view-mode');
        const previousViewMode = viewMode.value;
        try {
            const previousMissingFutureIds = TaskSchedule.getMissingFutureIds(now);
            before = DataManagement.apply(mode, keys, this.backup, now, () => {
                // リセットした初期Todoをすぐ確認できるように通常表示へ戻す。
                if (mode === 'reset') viewMode.value = 'incomplete';
                App.updateView(now, { checkNotifications: false, previousMissingFutureIds });
            });
        } catch (error) {
            viewMode.value = previousViewMode;
            HeaderChoice.refresh();
            this.setError(error.message || 'データを保存できませんでした。', true);
            action.disabled = false;
            return;
        }
        // 保存成功後に、置換・削除されたTodoの古い通知だけを消す。
        const after = new Map(TodoStore.currentData.todos.map(t => [t.id, JSON.stringify(t)]));
        TodoNotifier.clearTodoNotifications(before.currentData.todos.filter(t => after.get(t.id) !== JSON.stringify(t)).map(t => t.id));
        TodoNotifier.applyToastSetting(before.settings.notifyConfig.showToast !== false);
        if (mode === 'reset' || keys.includes('settings')) NotifySettingsModal.bindSettingsSections();
        ModalManager.close(this.confirmId);
        ModalManager.close(this.modalId);
        NotifySettingsModal.close();
        const messages = {
            import: ['インポート完了', '選択したデータを取り込みました。'],
            delete: ['データ削除完了', '選択したデータを削除しました。'],
            reset: ['データリセット完了', 'データを初期状態に戻しました。']
        };
        this.resultToast(...messages[mode]);
    },
    resultToast(title, message) {
        const id = 'data-management-result', group = 'operation-result';
        ToastManager.removeWhere(candidate => candidate === id, group);
        ToastManager.show({ id, group, title, message, onDismiss: toast => ToastManager.remove(id, { group, toast }) });
    }
};
