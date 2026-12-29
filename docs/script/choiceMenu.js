/* 全select共通の選択メニュー。値・option・changeは元のselectが唯一の保持元。 */
const ChoiceMenu = {
    controls: [],
    menu: null,
    active: null,
    activeGroup: null,
    anchorRect: null,
    scrollOffsets: new Map(),
    viewportRect: null,
    anchorFrame: null,

    init() {
        const selects = document.querySelectorAll('select');
        if (!selects.length || this.menu) return;

        // 使用中のモーダル（なければbody）の直下に置く一つのメニュー。
        this.menu = document.createElement('div');
        this.menu.id = 'choice-menu';
        this.menu.className = 'choice-menu';
        this.menu.setAttribute('role', 'menu');
        this.menu.hidden = true;
        document.body.appendChild(this.menu);

        selects.forEach(select => {
            const isHeader = !!select.closest('.header-choice');
            const isSort = select.classList.contains('sort-select');
            const trigger = document.createElement('button');
            trigger.type = 'button';
            trigger.id = select.id + '-trigger';
            trigger.className = 'choice-trigger ' + (isHeader ? 'header-choice-trigger' : 'form-choice-trigger');
            trigger.setAttribute('aria-haspopup', 'menu');
            trigger.setAttribute('aria-controls', this.menu.id);
            trigger.setAttribute('aria-expanded', 'false');

            const label = document.createElement('span');
            label.className = 'choice-label' + (isHeader ? ' header-choice-label' : '');
            const icon = document.createElement('span');
            icon.className = isSort ? 'sort-icon' : 'choice-chevron';
            icon.setAttribute('aria-hidden', 'true');
            if (isSort) {
                icon.textContent = '⇅';
                trigger.append(icon, label);
            } else {
                trigger.append(label, icon);
            }
            const control = { select, trigger, label, isHeader, isSort };
            this.controls.push(control);
            select.before(trigger);
            select.hidden = true;

            trigger.addEventListener('click', () => {
                if (this.active === control) this.close(true);
                else this.open(control);
            });
            trigger.addEventListener('keydown', event => {
                if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
                event.preventDefault();
                this.open(control);
            });
            select.addEventListener('change', () => this.refresh());
            this.refreshControl(control);
        });

        this.menu.addEventListener('keydown', event => this.onMenuKey(event));
        document.addEventListener('pointerdown', event => {
            if (!this.active) return;
            // 暗幕そのものの操作は ModalManager が「メニューだけ閉じる」扱いにする。
            if (event.target === this.active.trigger.closest('.modal-overlay')) return;
            if (!this.active.trigger.contains(event.target) && !this.menu.contains(event.target)) this.close();
        }, true);
        document.addEventListener('focusin', event => {
            if (this.active && !this.active.trigger.contains(event.target) && !this.menu.contains(event.target)) this.close();
        });
        // ホイールで背面をスクロールしようとしたときは閉じる（メニュー内は除く）。
        // タッチによる背面スクロール/スクロールバー操作は外側pointerdownで閉じる。
        document.addEventListener('wheel', event => {
            if (this.active && !this.menu.contains(event.target)) this.close(true);
        }, { capture: true, passive: true });
        // 実際にトリガーの祖先が移動した場合のみ扱う。
        // 時刻ホイールやメニュー内スクロール、開く前の遅延scroll通知は無視する。
        window.addEventListener('scroll', event => this.onScroll(event.target), true);
        window.addEventListener('resize', () => this.close(true));
        window.visualViewport?.addEventListener('resize', () => this.onViewportChange());
        window.visualViewport?.addEventListener('scroll', () => this.onViewportChange());
    },

    getName(select) {
        const labelledBy = select.getAttribute('aria-labelledby');
        if (labelledBy) {
            const name = labelledBy.split(/\s+/).map(id => document.getElementById(id)?.textContent.trim()).filter(Boolean).join(' ');
            if (name) return name;
        }
        return select.getAttribute('aria-label') ||
            [...(select.labels || [])].map(label => label.textContent.trim()).filter(Boolean).join(' ') || '選択';
    },

    refreshControl(control) {
        const { select, trigger, label, isSort } = control;
        const valueLabel = select.selectedOptions[0]?.textContent || '';
        const text = isSort ? '並び替え' : valueLabel;
        if (label.textContent !== text) label.textContent = text;
        const name = this.getName(select) + '：' + valueLabel;
        if (trigger.getAttribute('aria-label') !== name) trigger.setAttribute('aria-label', name);
        if (trigger.disabled !== select.disabled) trigger.disabled = select.disabled;
    },

    // changeを経由しない初期化・復元、他入力に連動する値/disabledにも明示的に追従。
    refresh() {
        this.controls.forEach(control => this.refreshControl(control));
        if (!this.active) return;
        if (this.active.select.disabled || !this.active.trigger.getClientRects().length || this.active.trigger.closest('[inert]')) {
            this.close();
            return;
        }
        for (const button of this.menu.querySelectorAll('[role="menuitemradio"]')) {
            button.setAttribute('aria-checked', String(button.dataset.value === this.active.select.value));
        }
        const selectedGroup = this.active.select.selectedOptions[0]?.closest('optgroup');
        for (const button of this.menu.querySelectorAll('[data-choice-group]')) {
            button.setAttribute('aria-current', String(button.dataset.choiceGroup === this.groupKey(selectedGroup)));
        }
    },

    isOpenIn(modal) {
        return !!this.active && modal.contains(this.active.trigger);
    },

    open(control) {
        if (control.select.disabled || control.trigger.closest('[inert]') || !control.trigger.getClientRects().length) return;
        const modal = control.trigger.closest('.modal-overlay');
        const top = ModalManager.getTopModal();
        if (modal !== top) return;
        this.close();
        document.querySelectorAll('.dropdown').forEach(menu => menu.style.display = 'none');

        this.active = control;
        this.refreshControl(control);
        // モーダルの直下なら暗幕より前面・スクロール領域の外・最前面のinert管理下になる。
        (modal || document.body).appendChild(this.menu);
        this.menu.inert = false;
        control.trigger.setAttribute('aria-expanded', 'true');
        this.menu.setAttribute('aria-labelledby', control.trigger.id);
        this.activeGroup = null;
        if (!this.renderOptions()) {
            this.close(true);
            return;
        }
        this.captureScrollOffsets(control.trigger);
        this.watchAnchor();
    },

    groupKey(group) {
        return group?.dataset.category || group?.label;
    },

    // 同じselectを値の保持元とし、optgroupがある場合のみメニュー内で種類→曲と進む。
    // 種類の移動自体はchangeも設定の変更も発生させない。
    renderOptions(group = null, returnGroup = null) {
        if (!this.active) return false;
        this.activeGroup = group;
        const { select } = this.active;
        this.menu.replaceChildren();
        const groups = new Set();
        let preferred = null;
        let firstOption = null;
        const selectedGroup = select.selectedOptions[0]?.closest('optgroup');
        const append = (text, action, role, mark) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.tabIndex = -1;
            button.setAttribute('role', role);
            const label = document.createElement('span');
            label.className = 'choice-option-label';
            label.textContent = text;
            const icon = document.createElement('span');
            icon.className = role === 'menuitemradio' ? 'choice-menu-check' : 'choice-menu-navigation';
            icon.textContent = mark;
            icon.setAttribute('aria-hidden', 'true');
            button.append(label, icon);
            button.addEventListener('click', action);
            this.menu.appendChild(button);
            return button;
        };
        if (group) {
            const back = append('種類に戻る', () => this.renderOptions(null, group), 'menuitem', '‹');
            back.dataset.choiceBack = 'true';
            back.classList.add('choice-menu-back');
        }
        for (const option of select.options) {
            const parent = option.closest('optgroup');
            if (option.disabled || option.hidden || parent?.disabled || parent?.hidden) continue;
            if (group && parent !== group) continue;
            if (!group && parent) {
                if (groups.has(parent)) continue;
                groups.add(parent);
                const button = append(parent.label, () => this.renderOptions(parent), 'menuitem', '›');
                button.dataset.choiceGroup = this.groupKey(parent);
                button.setAttribute('aria-current', String(parent === selectedGroup));
                if (parent === (returnGroup || selectedGroup)) preferred = button;
            } else {
                const button = append(option.textContent, () => this.choose(option.value), 'menuitemradio', '✓');
                button.setAttribute('aria-checked', String(option.selected));
                button.dataset.value = option.value;
                firstOption ||= button;
                if (option.selected && !returnGroup) preferred = button;
            }
        }
        if (!this.menu.firstElementChild) return false;
        this.menu.hidden = false;
        this.position();
        this.focusItem(preferred || (group ? firstOption : null) || this.menu.firstElementChild);
        return true;
    },

    getScrollOffset(target) {
        return target === document ? [window.scrollX, window.scrollY] : [target.scrollLeft, target.scrollTop];
    },

    captureScrollOffsets(trigger) {
        this.scrollOffsets.clear();
        const modal = trigger.closest('.modal-overlay');
        for (let ancestor = trigger.parentElement; ancestor; ancestor = ancestor.parentElement) {
            this.scrollOffsets.set(ancestor, this.getScrollOffset(ancestor));
            if (ancestor === modal) break;
        }
        // fixedのモーダルはビューポート基準。背面のページスクロールでは動かない。
        if (!modal) this.scrollOffsets.set(document, this.getScrollOffset(document));
    },

    onScroll(target) {
        if (!this.active || !this.scrollOffsets.has(target)) return;
        const previous = this.scrollOffsets.get(target);
        const current = this.getScrollOffset(target);
        if (!current.some((value, i) => Math.abs(value - previous[i]) > 0.5)) return;
        this.scrollOffsets.set(target, current);
        // 狭いモーダル内では子設定の表示やフォーカスによるブラウザの自動スクロールが
        // 発生する。トリガーがまだ見えていれば追従し、ユーザーの選択を中断しない。
        const trigger = this.active.trigger;
        if (trigger.closest('.modal-overlay') && this.isAnchorVisible(trigger)) this.position(true);
        else this.close(true);
    },

    isAnchorVisible(trigger) {
        const rect = trigger.getBoundingClientRect();
        let { left, right, top, bottom } = this.getViewport();
        const modal = trigger.closest('.modal-overlay');
        // fixedのモーダルでは背面のbody/htmlはクリッピング祖先ではない。
        // スクロールロック中のhtmlの高さが0でも、モーダル内で見えている要素を誤判定しない。
        for (let ancestor = trigger.parentElement; ancestor && ancestor !== modal; ancestor = ancestor.parentElement) {
            const style = window.getComputedStyle(ancestor);
            const bounds = ancestor.getBoundingClientRect();
            if (style.overflowX !== 'visible') {
                left = Math.max(left, bounds.left);
                right = Math.min(right, bounds.right);
            }
            if (style.overflowY !== 'visible') {
                top = Math.max(top, bounds.top);
                bottom = Math.min(bottom, bounds.bottom);
            }
        }
        return Math.min(rect.right, right) > Math.max(rect.left, left) &&
            Math.min(rect.bottom, bottom) > Math.max(rect.top, top);
    },

    rectChanged(previous, current) {
        return !!previous && ['top', 'left', 'right', 'bottom'].some(key => Math.abs(current[key] - previous[key]) > 0.5);
    },

    onViewportChange() {
        if (this.active && this.rectChanged(this.viewportRect, this.getViewport())) this.close(true);
    },

    // 折り畳みアニメーション等でトリガーが動く場合はメニューを追従させる。
    // 背面スクロールによる閉鎖とは別処理とし、選択中だけ監視する。
    watchAnchor() {
        if (!this.active) return;
        this.anchorFrame = window.requestAnimationFrame(() => {
            this.anchorFrame = null;
            if (!this.active) return;
            const trigger = this.active.trigger;
            if (!trigger.getClientRects().length || trigger.closest('[inert]')) {
                this.close();
                return;
            }
            if (this.rectChanged(this.anchorRect, trigger.getBoundingClientRect())) this.position(true);
            this.watchAnchor();
        });
    },

    getViewport() {
        const visual = window.visualViewport;
        const left = visual?.offsetLeft || 0, top = visual?.offsetTop || 0;
        return { left, top, right: left + (visual?.width ?? document.documentElement.clientWidth),
            bottom: top + (visual?.height ?? window.innerHeight) };
    },

    // 旧HeaderChoiceと同じく、下に全体が収まらず上が広ければ上へ。それ以外は下へ。
    getPlacement(anchor, viewport, menuWidth, naturalHeight, preferredDirection = null) {
        const gap = 4, margin = 8;
        const above = Math.max(0, anchor.top - gap - viewport.top - margin);
        const below = Math.max(0, viewport.bottom - anchor.bottom - gap - margin);
        const openUp = preferredDirection ?? (below < naturalHeight && above > below);
        const maxHeight = openUp ? above : below;
        const height = Math.min(naturalHeight, maxHeight);
        const left = Math.max(viewport.left + margin, Math.min(anchor.right - menuWidth, viewport.right - margin - menuWidth));
        const top = openUp ? anchor.top - gap - height : anchor.bottom + gap;
        return { openUp, maxHeight, left, top: Math.max(viewport.top + margin, top) };
    },

    position(preserveScroll = false) {
        const anchor = this.active.trigger.getBoundingClientRect();
        this.anchorRect = anchor;
        const viewport = this.getViewport();
        this.viewportRect = viewport;
        const availableWidth = Math.max(0, viewport.right - viewport.left - 16);
        const menu = this.menu;
        const scrollTop = preserveScroll ? menu.scrollTop : 0;
        menu.style.maxHeight = '';
        menu.style.maxWidth = availableWidth + 'px';
        menu.style.minWidth = Math.min(availableWidth, this.active.isHeader ? 126 : Math.max(126, anchor.width)) + 'px';
        const placement = this.getPlacement(anchor, viewport, menu.offsetWidth, menu.offsetHeight);
        menu.style.maxHeight = placement.maxHeight + 'px';
        // 高さ制約でスクロールバーが出ても、右端の揃え方は変えない。
        const actual = this.getPlacement(anchor, viewport, menu.offsetWidth, menu.offsetHeight, placement.openUp);
        menu.style.left = actual.left + 'px';
        menu.style.top = actual.top + 'px';
        menu.scrollTop = scrollTop;
    },

    // フォーカス移動で背面をスクロールさせず、メニュー内だけを選択項目へ移動する。
    focusItem(item) {
        if (!item) return;
        item.focus({ preventScroll: true });
        const base = this.menu.getBoundingClientRect();
        const rect = item.getBoundingClientRect();
        const top = base.top + this.menu.clientTop;
        const bottom = top + this.menu.clientHeight;
        if (rect.top < top) this.menu.scrollTop -= top - rect.top;
        else if (rect.bottom > bottom) this.menu.scrollTop += rect.bottom - bottom;
    },

    choose(value) {
        if (!this.active) return;
        const { select } = this.active;
        this.close(true);
        if (!select.disabled && select.value !== value) {
            select.value = value;
            select.dispatchEvent(new Event('change', { bubbles: true }));
            this.refresh();
        }
    },

    close(restoreFocus = false) {
        const control = this.active;
        if (!control) return false;
        this.active = null;
        this.activeGroup = null;
        this.anchorRect = null;
        this.viewportRect = null;
        this.scrollOffsets.clear();
        if (this.anchorFrame !== null) window.cancelAnimationFrame(this.anchorFrame);
        this.anchorFrame = null;
        this.menu.hidden = true;
        control.trigger.setAttribute('aria-expanded', 'false');
        if (this.menu.parentElement !== document.body) document.body.appendChild(this.menu);
        this.menu.inert = !!ModalManager.getTopModal();
        if (restoreFocus && !control.trigger.disabled && !control.trigger.closest('[inert]')) control.trigger.focus({ preventScroll: true });
        return true;
    },

    onMenuKey(event) {
        if (!this.active) return;
        if (event.key === 'Escape' || event.key === 'Tab') {
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
            }
            this.close(true);
            return;
        }
        if (event.key === 'ArrowLeft' && this.activeGroup) {
            event.preventDefault();
            this.renderOptions(null, this.activeGroup);
            return;
        }
        if (event.key === 'ArrowRight' && document.activeElement?.dataset.choiceGroup) {
            event.preventDefault();
            document.activeElement.click();
            return;
        }
        const items = [...this.menu.querySelectorAll('[role="menuitem"], [role="menuitemradio"]')];
        if (!items.length) return;
        const index = items.indexOf(document.activeElement);
        let next;
        switch (event.key) {
            case 'ArrowDown': next = (index + 1) % items.length; break;
            case 'ArrowUp': next = (index - 1 + items.length) % items.length; break;
            case 'Home': next = 0; break;
            case 'End': next = items.length - 1; break;
            default: return; // Enter・Spaceはbutton標準のclick。
        }
        event.preventDefault();
        this.focusItem(items[next]);
    }
};
