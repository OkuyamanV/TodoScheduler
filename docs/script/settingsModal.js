/* ============================
   NotifySettingsModal: アプリケーション設定モーダルの制御
   目的: 通知音、完了エフェクト、マスター音量などのユーザー設定UIを管理し、
         TodoStoreの notifyConfig / taskConfig と同期させる
   ============================ */
const NotifySettingsModal = {
    sectionStatesKey: 'settingsSectionStates', // 設定値とは独立した閲覧状態
    missedTaskDays: 1, // 設定画面上の一時値（保存するまで変更を確定しない）
    // --------------------------------------------------------
    // 1. 初期化とイベント紐付け
    // --------------------------------------------------------
    init() {
        // ① サウンド定義から選択肢を生成（ID・表示名の一元管理）
        const soundList = Object.entries(SoundDefinitions).map(([val, sound]) => ({
            val, name: sound.name
        }));

        // HTMLのセレクトボックス（<select>）の中身を動的に生成する
        // 通知音用は「なし（none）」を選択肢に含め、完了音用はリストのみとする
        const notifyHtml = '<option value="none">なし</option>' +
            soundList.map(s => `<option value="${s.val}">${s.name}</option>`).join('');
        const completeHtml = soundList.map(s => `<option value="${s.val}">${s.name}</option>`).join('');

        document.getElementById('notify-start-sound').innerHTML = notifyHtml;
        document.getElementById('notify-end-sound').innerHTML = notifyHtml;
        document.getElementById('complete-sound-type').innerHTML = completeHtml;
        document.getElementById('full-complete-sound-type').innerHTML = completeHtml;

        // ② 各「▶ プレビュー」ボタンが押された時の処理（SoundManagerを呼び出して試し聴きする）
        document.getElementById('btn-preview-start').onclick = () => {
            const val = document.getElementById('notify-start-sound').value;
            const vol = parseInt(document.getElementById('notify-volume').value) / 100;
            SoundManager.playPreview(val, vol);
        };
        document.getElementById('btn-preview-end').onclick = () => {
            const val = document.getElementById('notify-end-sound').value;
            const vol = parseInt(document.getElementById('notify-volume').value) / 100;
            SoundManager.playPreview(val, vol);
        };
        document.getElementById('btn-preview-complete').onclick = () => {
            const val = document.getElementById('complete-sound-type').value;
            const vol = parseInt(document.getElementById('notify-volume').value) / 100;
            SoundManager.playPreview(val, vol);
        };
        document.getElementById('btn-preview-full-complete').onclick = () => {
            const val = document.getElementById('full-complete-sound-type').value;
            const vol = parseInt(document.getElementById('notify-volume').value) / 100;
            SoundManager.playPreview(val, vol);
        };

        // ③ 音量スライダーの表示（パーセントとバーの色）を同期する
        document.getElementById('notify-volume').oninput = () => this.updateVolumeDisplay();
        this.updateVolumeDisplay();

        // ④ UIの連動制御（ON/OFFトグルに応じて、関連する入力を有効化/無効化する）
        const setupToggleDependency = (checkboxId, selectId, buttonId) => {
            const cb = document.getElementById(checkboxId);
            const select = document.getElementById(selectId);
            const btn = document.getElementById(buttonId);

            cb.onchange = () => {
                // チェックが外れている(OFFの)時は、セレクトボックスとプレビューボタンを操作不可(disabled)にする
                select.disabled = !cb.checked;
                btn.disabled = !cb.checked;
            };
        };

        // 各種サウンド設定に連動制御を適用
        setupToggleDependency('notify-start-toggle', 'notify-start-sound', 'btn-preview-start');
        setupToggleDependency('notify-end-toggle', 'notify-end-sound', 'btn-preview-end');
        setupToggleDependency('complete-sound-toggle', 'complete-sound-type', 'btn-preview-complete');
        setupToggleDependency('full-complete-sound-toggle', 'full-complete-sound-type', 'btn-preview-full-complete');

        // タスク管理設定（日数の増減・表示切り替え・横スワイプ）
        this.bindTaskSettings();

        // セクションの開閉状態は設定の保存・キャンセルと独立して管理
        this.bindSettingsSections();

        // 保存・キャンセルボタンの紐付け
        document.getElementById('notify-cancel').onclick = () => this.close();
        document.getElementById('notify-save-btn').onclick = () => this.handleSave();
    },

    // 音量値の変更時・設定画面を開いた時に表示を更新する
    updateVolumeDisplay() {
        const percent = document.getElementById('notify-volume').value + '%';
        document.getElementById('notify-volume-value').textContent = percent;
        document.getElementById('notify-volume-track').style.setProperty('--volume-progress', percent);
    },

    // --------------------------------------------------------
    // 設定セクションの開閉（HTMLにセクションを追加するだけで対応）
    // --------------------------------------------------------
    bindSettingsSections() {
        const buttons = Array.from(document.getElementById('notify-settings-modal')
            .querySelectorAll('.settings-section-toggle[data-section-id]'));
        const saved = this.loadSectionStates();

        buttons.forEach(button => {
            const key = button.dataset.sectionId;
            const panel = document.getElementById(button.getAttribute('aria-controls'));
            if (!panel) return;

            // 初回・新規セクション・不正な保存値はいずれも閉じた状態
            this.setSectionExpanded(button, panel,
                Object.prototype.hasOwnProperty.call(saved, key) && saved[key] === true);

            button.onclick = () => {
                const expanded = button.getAttribute('aria-expanded') !== 'true';
                this.setSectionExpanded(button, panel, expanded);
                this.saveSectionStates(buttons);
            };
        });
    },

    setSectionExpanded(button, panel, expanded) {
        // 閉じる際に内部にフォーカスが残っていたら見出しへ戻す
        if (!expanded && panel.contains(document.activeElement)) button.focus();
        button.setAttribute('aria-expanded', String(expanded));
        panel.dataset.expanded = String(expanded);
        // 閉じたセクションの入力項目を操作不能にする（値・disabled状態は変更しない）
        panel.inert = !expanded;
    },

    loadSectionStates() {
        try {
            const saved = JSON.parse(localStorage.getItem(this.sectionStatesKey));
            return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
        } catch {
            return {};
        }
    },

    saveSectionStates(buttons) {
        // 将来追加されたセクションや一時的に非表示のセクションの保存値も維持
        const states = new Map(Object.entries(this.loadSectionStates()));
        buttons.forEach(button => {
            states.set(button.dataset.sectionId, button.getAttribute('aria-expanded') === 'true');
        });
        try {
            localStorage.setItem(this.sectionStatesKey, JSON.stringify(Object.fromEntries(states)));
        } catch {
            // 保存できない環境でも、そのページ内の開閉操作は利用可能
        }
    },

    // --------------------------------------------------------
    // タスク管理設定の操作
    // --------------------------------------------------------
    bindTaskSettings() {
        const skip = document.getElementById('skip-missed-tasks-toggle');
        const stepper = document.getElementById('max-missed-task-days-stepper');

        skip.onchange = () => this.refreshTaskSettings();
        document.getElementById('missed-task-days-decrease').onclick = () => this.changeMissedTaskDays(-1);
        document.getElementById('missed-task-days-increase').onclick = () => this.changeMissedTaskDays(1);

        // 横方向のスワイプだけを拾う（縦スクロールと複数指操作は妨げない）
        let touchStart = null;

        stepper.addEventListener('touchstart', event => {
            if (event.touches.length !== 1) {
                touchStart = null;
                return;
            }
            const touch = event.touches[0];
            touchStart = { id: touch.identifier, x: touch.clientX, y: touch.clientY };
        }, { passive: true });

        stepper.addEventListener('touchmove', event => {
            if (!touchStart) return;
            if (event.touches.length !== 1) {
                touchStart = null;
                return;
            }
            const touch = event.touches[0];
            const dx = touch.clientX - touchStart.x;
            const dy = touch.clientY - touchStart.y;
            // 縦方向のスクロールとして始まった操作は、途中で横に動いても無視
            if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) touchStart = null;
        }, { passive: true });

        stepper.addEventListener('touchcancel', () => { touchStart = null; });

        stepper.addEventListener('touchend', event => {
            const start = touchStart;
            touchStart = null;
            if (!start || event.touches.length !== 0 || !event.cancelable) return;
            const touch = Array.from(event.changedTouches).find(t => t.identifier === start.id);
            if (!touch) return;
            const dx = touch.clientX - start.x;
            const dy = touch.clientY - start.y;

            // 32px以上、かつ縦移動の1.5倍より大きい横移動をスワイプとみなす
            if (Math.abs(dx) >= 32 && Math.abs(dx) > Math.abs(dy) * 1.5) {
                // スワイプ後の合成クリックを抑え、2回増減するのを防ぐ
                event.preventDefault();
                this.changeMissedTaskDays(dx < 0 ? 1 : -1);
            }
        }, { passive: false });
    },

    changeMissedTaskDays(delta) {
        if (document.getElementById('skip-missed-tasks-toggle').checked) return;
        this.missedTaskDays = Math.max(1, Math.min(6, this.missedTaskDays + delta));
        this.refreshTaskSettings();
    },

    refreshTaskSettings() {
        const skip = document.getElementById('skip-missed-tasks-toggle').checked;
        document.getElementById('max-missed-task-days-group').classList.toggle('hidden', skip);
        document.getElementById('missed-task-days-value').textContent = `${this.missedTaskDays}日`;
        document.getElementById('missed-task-days-decrease').disabled = skip || this.missedTaskDays <= 1;
        document.getElementById('missed-task-days-increase').disabled = skip || this.missedTaskDays >= 6;
    },

    // --------------------------------------------------------
    // 2. モーダルの開閉処理
    // --------------------------------------------------------
    open() {
        // TodoStoreから現在の設定データを読み込む
        const config = TodoStore.notifyConfig;

        // フォーム要素に現在の設定値をセットしていく
        document.getElementById('notify-toast-toggle').checked = config.showToast;
        document.getElementById('notify-start-toggle').checked = config.startNotify;
        document.getElementById('notify-end-toggle').checked = config.endNotify;
        document.getElementById('notify-start-sound').value = config.startSound || SoundSettings.defaults.startSound;
        document.getElementById('notify-end-sound').value = config.endSound || SoundSettings.defaults.endSound;

        // ※ エフェクト系のトグルは、未設定(undefined)の場合はデフォルトでON(true)にする
        document.getElementById('complete-effect-toggle').checked = config.completeEffect !== undefined ? config.completeEffect : true;
        document.getElementById('full-complete-effect-toggle').checked = config.fullCompleteEffect !== undefined ? config.fullCompleteEffect : true;

        document.getElementById('complete-sound-toggle').checked = !!config.completeSound;
        document.getElementById('complete-sound-type').value = config.completeSoundType || SoundSettings.defaults.completeSoundType;
        document.getElementById('full-complete-sound-toggle').checked = !!config.fullCompleteSound;
        document.getElementById('full-complete-sound-type').value = config.fullCompleteSoundType || SoundSettings.defaults.fullCompleteSoundType;

        // 音量のセット（0.0〜1.0 の内部データを 0〜100 のパーセント表示に変換する）
        const savedVol = config.volume !== undefined ? config.volume : 0.5;
        const volPercent = Math.round(savedVol * 100);
        document.getElementById('notify-volume').value = volPercent;
        this.updateVolumeDisplay();

        // 値のセットアップが終わったら、手動で'change'イベントを発火させ、
        // 「トグルがOFFならセレクトボックスをグレーアウトする」というUI連動を即座に反映させる
        document.getElementById('notify-start-toggle').dispatchEvent(new Event('change'));
        document.getElementById('notify-end-toggle').dispatchEvent(new Event('change'));
        document.getElementById('complete-sound-toggle').dispatchEvent(new Event('change'));
        document.getElementById('full-complete-sound-toggle').dispatchEvent(new Event('change'));

        // 保存済みのタスク設定を読み込み、前回の未保存の変更は引き継がない
        const taskConfig = TaskConfig.normalize(TodoStore.taskConfig);
        document.getElementById('skip-missed-tasks-toggle').checked = taskConfig.skipMissedTasks;
        this.missedTaskDays = taskConfig.maxMissedTaskDays;
        this.refreshTaskSettings();

        // モーダルを表示
        ModalManager.open('notify-settings-modal');
        ModalManager.captureSnapshot('notify-settings-modal', () => this.getSnapshot(), {
            title: '設定画面を閉じますか？',
            onSave: () => this.handleSave()
        });
    },

    close() {
        ModalManager.close('notify-settings-modal');
    },

    // --------------------------------------------------------
    // 3. 保存対象の取得（未保存チェックと保存で共通使用）
    // --------------------------------------------------------
    getSnapshot() {
        return {
            showToast: document.getElementById('notify-toast-toggle').checked,
            startNotify: document.getElementById('notify-start-toggle').checked,
            endNotify: document.getElementById('notify-end-toggle').checked,
            startSound: document.getElementById('notify-start-sound').value,
            endSound: document.getElementById('notify-end-sound').value,
            volume: parseInt(document.getElementById('notify-volume').value) / 100,
            completeEffect: document.getElementById('complete-effect-toggle').checked,
            fullCompleteEffect: document.getElementById('full-complete-effect-toggle').checked,
            completeSound: document.getElementById('complete-sound-toggle').checked,
            completeSoundType: document.getElementById('complete-sound-type').value,
            fullCompleteSound: document.getElementById('full-complete-sound-toggle').checked,
            fullCompleteSoundType: document.getElementById('full-complete-sound-type').value,

            // 非表示・無効化された項目も保存対象なので比較に含める
            skipMissedTasks: document.getElementById('skip-missed-tasks-toggle').checked,
            maxMissedTaskDays: this.missedTaskDays
        };
    },

    // --------------------------------------------------------
    // 4. 設定の保存処理
    // --------------------------------------------------------
    handleSave() {
        const { skipMissedTasks, maxMissedTaskDays, ...notifyConfig } = this.getSnapshot();

        const previousToastEnabled = TodoNotifier.isToastEnabled();
        TodoStore.saveNotifyConfig(notifyConfig);
        TodoNotifier.applyToastSetting(previousToastEnabled);
        TodoStore.saveTaskConfig({ skipMissedTasks, maxMissedTaskDays });

        this.close();
        App.updateView();
    }
};