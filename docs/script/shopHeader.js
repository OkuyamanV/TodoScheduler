/* カスタマイズショップの入口・残高の表示専用。獲得・購入・永続化は後続で実装する。 */
const ShopHeader = {
    displayLimit: 9999,
    initialized: false,
    pinned: false,
    hovered: false,

    init() {
        if (this.initialized) return;
        this.initialized = true;
        const button = document.getElementById('shop-points');
        const detail = document.getElementById('shop-points-detail');

        button.addEventListener('pointerenter', event => {
            if (event.pointerType !== 'mouse') return;
            this.hovered = true;
            this.setDetailVisible(true);
        });
        button.addEventListener('pointerleave', event => {
            if (event.pointerType !== 'mouse') return;
            this.hovered = false;
            if (!this.pinned && !button.matches(':focus-visible')) this.setDetailVisible(false);
        });
        button.addEventListener('focus', () => {
            if (button.matches(':focus-visible')) this.setDetailVisible(true);
        });
        button.addEventListener('blur', () => {
            this.pinned = false;
            if (!this.hovered) this.setDetailVisible(false);
        });
        button.addEventListener('click', () => {
            this.pinned = !this.pinned;
            this.setDetailVisible(this.pinned);
        });

        // タップ・クリックの双方に対応し、外側の操作とEscで閉じる。
        document.addEventListener('click', event => {
            if (!button.contains(event.target) && !detail.contains(event.target)) this.dismissDetail();
        });
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape' && !detail.hidden) this.dismissDetail();
        });

        document.getElementById('shop-setup').onclick = () => {
            this.dismissDetail();
            ModalManager.open('customization-shop-modal');
        };
        document.getElementById('shop-close').onclick = () => ModalManager.requestClose('customization-shop-modal');
        this.renderBalance(0);
        this.setDetailVisible(false);
    },

    // 将来の残高管理から確定した整数を受け取る。表示上限は実際の残高に影響させない。
    renderBalance(points) {
        if (!Number.isSafeInteger(points) || points < 0) throw new RangeError('Invalid point balance');
        const full = points.toLocaleString('ja-JP');
        const detail = '所持ポイント：' + full;
        document.getElementById('shop-points-count').textContent = points > this.displayLimit
            ? String(this.displayLimit) + '+' : String(points);
        document.getElementById('shop-points-detail').textContent = detail;
        document.getElementById('shop-points-full').textContent = full;
        document.getElementById('shop-points').setAttribute('aria-label', detail);
    },

    setDetailVisible(visible) {
        document.getElementById('shop-points-detail').hidden = !visible;
        document.getElementById('shop-points').setAttribute('aria-expanded', String(visible));
    },

    dismissDetail() {
        this.pinned = false;
        this.hovered = false;
        this.setDetailVisible(false);
    }
};
