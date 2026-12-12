/* SoundManagerの状態を購読し、解除可能な再生制限をシステム警告として表示する。 */
const AudioWarningToast = {
    id: 'audio-unlock-warning',
    group: 'system-warning',
    initialized: false,

    init() {
        if (this.initialized) return;
        this.initialized = true;
        SoundManager.subscribeAudioState(state => this.update(state));
    },

    update(state) {
        // 解除処理中も表示を維持する。再生可能になるまでは手動で消さない。
        const needsWarning = state === 'locked' || state === 'unlocking' || state === 'interrupted';
        if (!needsWarning) {
            // 非対応・終了済み等は操作で解除できないため、解除案内を表示しない。
            ToastManager.remove(this.id, { group: this.group });
            return;
        }

        if (ToastManager.has(this.id, this.group, { includeExiting: false })) return;
        // 消去アニメーション中に再び制限された場合も、表示中は常に1件まで。
        ToastManager.removeWhere(id => id === this.id, this.group);
        ToastManager.show({
            id: this.id,
            group: this.group,
            variant: 'warning',
            title: 'サウンド再生が制限されています',
            message: '画面をクリック・タップすると、サウンドが有効になります。',
            action: {
                label: 'サウンドを有効にする',
                onActivate: event => {
                    // 通常の画面操作による解除と同じ処理。成功は状態変化で判定する。
                    if (event?.isTrusted === false) return;
                    SoundManager.unlock();
                }
            }
        });
    }
};
