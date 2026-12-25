/* ============================
   NotifySettingsModal: アプリケーション設定モーダルの制御
   目的: 通知音、完了エフェクト、マスター音量などのユーザー設定UIを管理し、
         TodoStoreの notifyConfig / taskConfig / colorConfig と同期させる
   ============================ */
const NotifySettingsModal = {
    sectionStatesKey: 'settingsSectionStates', // 設定値とは独立した閲覧状態
    colorDraft: ColorSettings.normalize(),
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
        // 音なしは通知方法で管理し、音源選択には有効な音源だけを表示する。
        const notifyHtml = soundList.map(s => `<option value="${s.val}">${s.name}</option>`).join('');
        const completeHtml = notifyHtml;

        document.getElementById('notify-start-sound').innerHTML = notifyHtml;
        document.getElementById('notify-end-sound').innerHTML = notifyHtml;
        document.getElementById('complete-sound-type').innerHTML = completeHtml;
        document.getElementById('full-complete-sound-type').innerHTML = completeHtml;

        // 完了・完全完了のエフェクト選択肢は共通定義から生成する。
        const effectHtml = Object.entries(EffectDefinitions)
            .map(([id, effect]) => `<option value="${id}">${effect.name}</option>`).join('');
        for (const key of ['complete', 'full-complete']) {
            const select = document.getElementById(`${key}-effect-type`);
            const preview = document.getElementById(`btn-preview-${key}-effect`);
            select.innerHTML = effectHtml;
            select.addEventListener('change', () => {
                EffectManager.stopPreview();
                this.refreshEffectPreview(key);
            });
            preview.onclick = () => {
                if (select.value !== 'none') EffectManager.playPreview(select.value);
            };
        }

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

        // ③ 音量スライダーの表示とタッチ操作を設定する
        this.bindVolumeControl();

        // ④ UIの連動制御（ON/OFFトグルに応じて、関連する入力を有効化/無効化する）
        const setupToggleDependency = (checkboxId, selectId, buttonId) => {
            const cb = document.getElementById(checkboxId);
            const select = document.getElementById(selectId);
            const btn = document.getElementById(buttonId);

            cb.onchange = () => {
                // チェックが外れている(OFFの)時は、セレクトボックスとプレビューボタンを操作不可(disabled)にする
                select.disabled = !cb.checked;
                btn.disabled = !cb.checked;
                ChoiceMenu.refresh();
            };
        };

        // 各種サウンド設定に連動制御を適用
        for (const event of NotificationSettings.events) {
            for (const suffix of ['toggle', 'in-app', 'sound-enabled']) {
                document.getElementById(`notify-${event}-${suffix}`).onchange = () => this.refreshNotificationEvent(event);
            }
        }
        setupToggleDependency('complete-sound-toggle', 'complete-sound-type', 'btn-preview-complete');
        setupToggleDependency('full-complete-sound-toggle', 'full-complete-sound-type', 'btn-preview-full-complete');

        // タスク管理設定（日数の増減・表示切り替え・横スワイプ）
        this.bindTaskSettings();
        this.bindColorSettings();

        // セクションの開閉状態は設定の保存・キャンセルと独立して管理
        this.bindSettingsSections();

        // 保存・キャンセルボタンの紐付け
        document.getElementById('notify-cancel').onclick = () => this.close();
        document.getElementById('notify-save-btn').onclick = () => this.handleSave();
    },

    // 色見本の ID・表示名はプリセット定義から生成。選択は保存するまで画面内の一時値。
    bindColorSettings() {
        for (const [role, palette] of Object.entries(ColorSettings.palettes)) {
            const group = document.getElementById(`theme-${role}-choices`);
            group.innerHTML = Object.entries(palette).map(([id, label]) =>
                `<button type="button" class="theme-swatch" id="theme-${role}-${id}" data-theme-${role}="${id}" aria-pressed="false"><span class="theme-swatch-dot" aria-hidden="true"></span><span>${label}</span></button>`
            ).join('');
            for (const id of Object.keys(palette)) {
                document.getElementById(`theme-${role}-${id}`).onclick = () => {
                    this.updateColorDraft({ [role]: id });
                };
            }
        }
        const modeSelect = document.getElementById('theme-mode-select');
        modeSelect.onchange = () => {
            this.updateColorDraft({ mode: modeSelect.value });
        };
    },

    updateColorDraft(changes) {
        this.colorDraft = ColorSettings.normalize({ ...this.colorDraft, ...changes });
        this.refreshColorSettings();
        ColorSettings.preview(this.colorDraft);
    },

    refreshColorSettings() {
        document.getElementById('theme-mode-select').value = this.colorDraft.mode;
        ChoiceMenu.refresh();
        for (const [role, palette] of Object.entries(ColorSettings.palettes)) {
            for (const id of Object.keys(palette)) {
                document.getElementById(`theme-${role}-${id}`).setAttribute('aria-pressed', String(this.colorDraft[role] === id));
            }
        }
    },

    refreshNotificationEvent(event) {
        const get = suffix => document.getElementById(`notify-${event}-${suffix}`);
        const enabled = get('toggle').checked;
        const sound = get('sound-enabled').checked;
        get('details').classList.toggle('hidden', !enabled);
        get('empty').classList.toggle('hidden', !enabled || sound || get('in-app').checked);
        get('sound').disabled = !enabled || !sound;
        document.getElementById(`btn-preview-${event}`).disabled = !enabled || !sound;
        ChoiceMenu.refresh();
    },

    // 音量値の変更時・設定画面を開いた時に表示を更新する
    updateVolumeDisplay() {
        const percent = document.getElementById('notify-volume').value + '%';
        document.getElementById('notify-volume-value').textContent = percent;
        document.getElementById('notify-volume-track').style.setProperty('--volume-progress', percent);
    },

    bindVolumeControl() {
        const input = document.getElementById('notify-volume');
        const track = document.getElementById('notify-volume-track');
        const surface = document.getElementById('notify-volume-touch-surface');
        input.oninput = () => this.updateVolumeDisplay();
        this.updateVolumeDisplay();

        const moveLimit = 8; // CSS px：小さな指のブレはタップとして扱う
        let gesture = null;

        const setValue = value => {
            if (String(input.value) === String(value)) return;
            input.value = String(value);
            this.updateVolumeDisplay();
        };
        const setAt = (x, offset = 0) => {
            const percent = (x - offset - gesture.left) / gesture.width * 100;
            setValue(Math.round(Math.max(0, Math.min(100, percent))));
        };
        const finish = (restore = false) => {
            const previous = gesture;
            gesture = null; // capture 解除時の lostpointercapture との二重処理を防ぐ
            if (!previous) return;
            if (restore && previous.mode === 'dragging') setValue(previous.initialValue);
            if (surface.hasPointerCapture(previous.id)) surface.releasePointerCapture(previous.id);
        };
        this.cancelVolumeGesture = () => finish(true);

        const classify = event => {
            if (gesture.mode !== 'pending') return;
            const dx = Math.abs(event.clientX - gesture.x);
            const dy = Math.abs(event.clientY - gesture.y);
            if (Math.hypot(dx, dy) < moveLimit) return;
            // 横方向が明確な場合のみドラッグ。斜め・縦方向はスクロールを優先する。
            gesture.mode = dx > dy * 1.25 ? 'dragging' : 'scrolling';
        };
        const isActive = event => gesture?.id === event.pointerId;

        surface.addEventListener('pointerdown', event => {
            if (gesture || !event.isPrimary || event.button !== 0 || input.disabled) return;
            const rect = input.getBoundingClientRect();
            const thumbSize = parseFloat(window.getComputedStyle(track).getPropertyValue('--volume-thumb-size')) || 0;
            const radius = thumbSize / 2;
            const left = rect.left + radius, width = rect.width - thumbSize;
            if (width <= 0) return;

            const thumbCenter = left + width * Number(input.value) / 100;
            // つまみを直接つかんだ場合は、中心への不意なジャンプを避ける。
            const offset = Math.abs(event.clientX - thumbCenter) <= radius ? event.clientX - thumbCenter : 0;
            gesture = {
                id: event.pointerId, pointerType: event.pointerType,
                x: event.clientX, y: event.clientY, left, width, offset,
                initialValue: input.value,
                mode: event.pointerType === 'mouse' ? 'dragging' : 'pending'
            };
            surface.setPointerCapture(event.pointerId);
            // タッチ対応PCにマウスを接続した場合も、押した時点から音量を変更する。
            if (gesture.mode === 'dragging') {
                input.focus({ preventScroll: true });
                setAt(event.clientX, gesture.offset);
            }
        });
        surface.addEventListener('pointermove', event => {
            if (!isActive(event)) return;
            classify(event);
            if (gesture.mode === 'dragging') setAt(event.clientX, gesture.offset);
        });
        surface.addEventListener('pointerup', event => {
            if (!isActive(event)) return;
            classify(event);
            if (gesture.mode === 'pending') {
                setAt(gesture.x);
            } else if (gesture.mode === 'dragging') {
                setAt(event.clientX, gesture.offset);
            }
            if (gesture.mode !== 'scrolling') input.focus({ preventScroll: true });
            finish();
        });
        const cancel = event => { if (isActive(event)) finish(true); };
        surface.addEventListener('pointercancel', cancel);
        surface.addEventListener('lostpointercapture', cancel);
        // 別の指が画面に触れた場合は、ピンチ等を音量操作として扱わない。
        document.addEventListener('pointerdown', event => {
            if (gesture && gesture.pointerType !== 'mouse' && event.pointerType === 'touch' && !isActive(event)) finish(true);
        }, true);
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
        if (!expanded && button.dataset.sectionId === 'notification') this.cancelVolumeGesture();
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

    refreshEffectPreview(key) {
        const value = document.getElementById(`${key}-effect-type`).value;
        document.getElementById(`btn-preview-${key}-effect`).disabled =
            value === 'none' || !EffectSettings.isId(value);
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
        this.cancelVolumeGesture();
        document.getElementById('data-management-settings-note')?.classList.toggle('hidden', true);
        // TodoStoreから現在の設定データを読み込む
        const config = TodoStore.notifyConfig;

        // フォーム要素に現在の設定値をセットしていく
        document.getElementById('notify-toast-toggle').checked = config.showToast;
        document.getElementById('notify-start-toggle').checked = config.startNotify;
        document.getElementById('notify-end-toggle').checked = config.endNotify;
        for (const event of NotificationSettings.events) {
            document.getElementById(`notify-${event}-in-app`).checked = config[event + 'InApp'];
            document.getElementById(`notify-${event}-sound-enabled`).checked = config[event + 'SoundEnabled'];
        }
        document.getElementById('notify-start-sound').value = config.startSound || SoundSettings.defaults.startSound;
        document.getElementById('notify-end-sound').value = config.endSound || SoundSettings.defaults.endSound;

        const effects = EffectSettings.normalize(config);
        document.getElementById('complete-effect-type').value = effects.completeEffectType;
        document.getElementById('full-complete-effect-type').value = effects.fullCompleteEffectType;
        this.refreshEffectPreview('complete');
        this.refreshEffectPreview('full-complete');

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
        this.colorDraft = ColorSettings.normalize(TodoStore.colorConfig);
        this.refreshColorSettings();

        // モーダルを表示
        if (!ModalManager.open('notify-settings-modal', { onClose: () => {
            this.cancelVolumeGesture();
            EffectManager.stopPreview();
            ColorSettings.endPreview();
        } })) return;
        ColorSettings.preview(this.colorDraft);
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
            startInApp: document.getElementById('notify-start-in-app').checked,
            startSoundEnabled: document.getElementById('notify-start-sound-enabled').checked,
            endInApp: document.getElementById('notify-end-in-app').checked,
            endSoundEnabled: document.getElementById('notify-end-sound-enabled').checked,
            startSound: document.getElementById('notify-start-sound').value,
            endSound: document.getElementById('notify-end-sound').value,
            volume: parseInt(document.getElementById('notify-volume').value) / 100,
            completeEffectType: document.getElementById('complete-effect-type').value,
            fullCompleteEffectType: document.getElementById('full-complete-effect-type').value,
            completeSound: document.getElementById('complete-sound-toggle').checked,
            completeSoundType: document.getElementById('complete-sound-type').value,
            fullCompleteSound: document.getElementById('full-complete-sound-toggle').checked,
            fullCompleteSoundType: document.getElementById('full-complete-sound-type').value,

            // 非表示・無効化された項目も保存対象なので比較に含める
            skipMissedTasks: document.getElementById('skip-missed-tasks-toggle').checked,
            maxMissedTaskDays: this.missedTaskDays,
            colorConfig: { ...this.colorDraft }
        };
    },

    // --------------------------------------------------------
    // 4. 設定の保存処理
    // --------------------------------------------------------
    handleSave() {
        this.cancelVolumeGesture(); // 操作途中で中断された変更は保存しない
        const { skipMissedTasks, maxMissedTaskDays, colorConfig, ...notifyConfig } = this.getSnapshot();

        const previousToastEnabled = TodoNotifier.isToastEnabled();
        TodoStore.saveNotifyConfig(notifyConfig);
        TodoNotifier.applyToastSetting(previousToastEnabled);
        TodoStore.saveTaskConfig({ skipMissedTasks, maxMissedTaskDays });
        TodoStore.saveColorConfig(colorConfig);

        this.close();
        App.updateView();
    }
};
