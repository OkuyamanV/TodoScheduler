/* セクション見出し用の共通選択UI。
   selectの値とoptionはそのまま利用し、固定幅のトリガーと展開メニューだけを独立させる。 */
const HeaderChoice = {
    controls: [],
    menu: null,
    active: null,
    anchorRect: null,

    init() {
        const selects = document.querySelectorAll('.header-choice select');
        if (!selects.length || this.menu) return;

        // 狭幅のカードのoverflowや直下のTodo行の重なりに左右されない共通メニュー。
        this.menu = document.createElement('div');
        this.menu.id = 'header-choice-menu';
        this.menu.className = 'header-choice-menu';
        this.menu.setAttribute('role', 'menu');
        this.menu.hidden = true;
        document.body.appendChild(this.menu);

        selects.forEach(select => {
            const isSort = select.classList.contains('sort-select');
            const trigger = document.createElement('button');
            trigger.type = 'button';
            trigger.id = select.id + '-trigger';
            trigger.className = 'header-choice-trigger';
            trigger.setAttribute('aria-haspopup', 'menu');
            trigger.setAttribute('aria-controls', this.menu.id);
            trigger.setAttribute('aria-expanded', 'false');

            const label = document.createElement('span');
            label.className = 'header-choice-label';
            const icon = document.createElement('span');
            icon.className = isSort ? 'sort-icon' : 'choice-chevron';
            icon.setAttribute('aria-hidden', 'true');
            if (isSort) {
                icon.textContent = '⇅';
                trigger.append(icon, label);
            } else {
                trigger.append(label, icon);
            }
            const control = { select, trigger, label, isSort };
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
            select.addEventListener('change', () => this.refreshControl(control));
            this.refreshControl(control);
        });

        this.menu.addEventListener('keydown', event => this.onMenuKey(event));
        const closeOutside = event => {
            if (this.active && !this.active.trigger.contains(event.target) && !this.menu.contains(event.target)) {
                this.close();
            }
        };
        document.addEventListener('pointerdown', closeOutside, true);
        document.addEventListener('focusin', closeOutside);
        // スクロール・画面回転時は古い位置のメニューを残さない。メニュー内のスクロールは許容。
        window.addEventListener('scroll', event => {
            if (!this.active || (event.target instanceof Node && this.menu.contains(event.target))) return;
            // トリガーまで移動した直後は、既に反映済みのscrollイベントが遅れて届くことがある。
            // 開いた時点から実際にトリガーが移動した場合だけ閉じる。
            const rect = this.active.trigger.getBoundingClientRect();
            if (this.anchorRect && ['top', 'left', 'right', 'bottom'].some(key => Math.abs(rect[key] - this.anchorRect[key]) > 0.5)) {
                this.close(true);
            }
        }, true);
        window.addEventListener('resize', () => this.close(true));
    },

    refreshControl(control) {
        const selected = control.select.selectedOptions[0];
        const valueLabel = selected?.textContent || '';
        control.label.textContent = control.isSort ? '並び替え' : valueLabel;
        control.trigger.setAttribute('aria-label', control.select.getAttribute('aria-label') + '：' + valueLabel);
    },

    // データリセットなど、changeイベントを経由しない表示モードの変更にも追従する。
    refresh() {
        this.controls.forEach(control => this.refreshControl(control));
        if (this.active) {
            this.menu.querySelectorAll('[role="menuitemradio"]').forEach(button => {
                button.setAttribute('aria-checked', String(button.dataset.value === this.active.select.value));
            });
        }
    },

    open(control) {
        this.close();
        // 行メニューと選択UIを同時に開かない。
        document.querySelectorAll('.dropdown').forEach(menu => menu.style.display = 'none');
        this.active = control;
        control.trigger.setAttribute('aria-expanded', 'true');
        this.menu.setAttribute('aria-labelledby', control.trigger.id);
        this.menu.replaceChildren();
        for (const option of control.select.options) {
            if (option.disabled) continue;
            const button = document.createElement('button');
            button.type = 'button';
            button.tabIndex = -1;
            button.setAttribute('role', 'menuitemradio');
            button.setAttribute('aria-checked', String(option.selected));
            button.dataset.value = option.value;
            const label = document.createElement('span');
            label.textContent = option.textContent;
            const check = document.createElement('span');
            check.className = 'header-choice-check';
            check.textContent = '✓';
            check.setAttribute('aria-hidden', 'true');
            button.append(label, check);
            button.addEventListener('click', () => this.choose(option.value));
            this.menu.appendChild(button);
        }
        this.menu.hidden = false;
        this.position();
        (this.menu.querySelector('[aria-checked="true"]') || this.menu.firstElementChild)?.focus({ preventScroll: true });
    },

    position() {
        const gap = 4, margin = 8;
        const anchor = this.active.trigger.getBoundingClientRect();
        this.anchorRect = anchor;
        const width = document.documentElement.clientWidth;
        const height = window.innerHeight;
        this.menu.style.maxHeight = '';
        const above = anchor.top - gap - margin;
        const below = height - anchor.bottom - gap - margin;
        const menuHeight = this.menu.offsetHeight;
        const openUp = below < menuHeight && above > below;
        this.menu.style.maxHeight = Math.max(0, openUp ? above : below) + 'px';
        const left = Math.max(margin, Math.min(anchor.right - this.menu.offsetWidth, width - margin - this.menu.offsetWidth));
        const top = openUp ? anchor.top - gap - this.menu.offsetHeight : anchor.bottom + gap;
        this.menu.style.left = left + 'px';
        this.menu.style.top = Math.max(margin, top) + 'px';
    },

    choose(value) {
        const { select } = this.active;
        this.close(true);
        if (select.value !== value) {
            select.value = value;
            select.dispatchEvent(new Event('change', { bubbles: true }));
        }
    },

    close(restoreFocus = false) {
        const control = this.active;
        if (!control) return;
        this.active = null;
        this.anchorRect = null;
        this.menu.hidden = true;
        control.trigger.setAttribute('aria-expanded', 'false');
        if (restoreFocus) control.trigger.focus({ preventScroll: true });
    },

    onMenuKey(event) {
        if (!this.active) return;
        if (event.key === 'Escape' || event.key === 'Tab') {
            // Tabはボタンに戻した後にブラウザ標準のフォーカス移動を任せる。
            if (event.key === 'Escape') event.preventDefault();
            this.close(true);
            return;
        }
        const items = [...this.menu.querySelectorAll('[role="menuitemradio"]')];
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
        items[next]?.focus();
    }
};
