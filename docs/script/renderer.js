/* ============================
   TodoRenderer: 画面描画（レンダリング）エンジン
   目的: TodoStoreのデータを元にHTML文字列を生成し、画面(DOM)に反映させる
   ============================ */
const TodoRenderer = {
    // 見出しが画面外にある場合のみ、対象セクションの先頭へ移動する。
    // DOMの位置を基準にするため、セクションの並び順には依存しない。
    scrollSectionIntoViewIfNeeded(sectionId) {
        const section = document.getElementById(sectionId);
        const heading = section?.querySelector('.section-header h2');
        if (!heading) return;

        const rect = heading.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return; // 非表示のセクション
        if (rect.top >= 0 && rect.bottom <= window.innerHeight) return;

        const margin = 12;
        const top = Math.max(0, window.scrollY + section.getBoundingClientRect().top - margin);
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        window.scrollTo({ top, behavior: reducedMotion ? 'instant' : 'smooth' });
    },

    // Todo名はテキストとして扱う（属性・HTMLの両方で使用）。
    escapeName(name) {
        return name.replace(/[&<>"']/g, char => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[char]);
    },

    // --------------------------------------------------------
    // 1. 現在のTodo（今日のリスト）の描画
    // --------------------------------------------------------
    // todos: 表示対象のタスク配列, sortType: 並び順('start'/'end'など), viewMode: 'incomplete'または'completed'
    renderCurrent(todos, sortType, viewMode = 'incomplete', now = new Date()) {
        const listEl = document.getElementById('current-list');

        const todayKey = TaskDate.toKey(now);
        const dateKey = t => TaskDate.isValidKey(t.scheduledDate) ? t.scheduledDate : todayKey;
        // 予定日が古い順。同じ予定日の中では設定された開始時間順・終了時間順
        const sorted = TaskSort.sort(todos, sortType, todayKey);

        // 過去分は時刻の代わりに予定日を表示する（終了時刻の判定対象からも除外）
        const renderTime = t => dateKey(t) !== todayKey
            ? `<span class="time-date">${dateKey(t).replace(/-/g, '/')}</span>`
            : `<span class="time-start">${t.start}</span>
               <span class="time-sep">～</span>
               <span class="time-end">${t.hasTime && t.end !== "23:59" ? t.end : ''}</span>`;

        const sectionHeader = document.querySelector('#section-current .section-header');
        if (sectionHeader) {
            if (viewMode === 'completed') {
                sectionHeader.style.borderBottomColor = 'var(--complete-action-background)';
            } else {
                sectionHeader.style.borderBottomColor = '';
            }
        }

        // 現在のモードに合わせてタイトルの内容を変更する
        const titleEl = document.getElementById('current-section-title');
        if (titleEl) {
            titleEl.textContent = viewMode === 'completed' ? '完了したTodo' : '現在のTodo';
        }

        const currentTime = now.getHours().toString().padStart(2, '0') + ":" + now.getMinutes().toString().padStart(2, '0');
        const todayIdx = now.getDay();

        // リストの一番下に追加する「+ 追加」ボタンのHTML
        const addButtonHtml = `<button class="add-btn" onclick="App.addTodo(${todayIdx}, true)">+ 現在のTodoに追加</button>`;

        /* === ① 完了済みタスクの表示モード === */
        if (viewMode === 'completed') {

            // リストが空の場合のメッセージ処理
            if (sorted.length === 0) {
                // 完全完了（画面から消去）したタスクの数をカウント
                const fullCompletedCount = TodoStore.currentData.todos.filter(t => !TaskDate.isFuture(t.scheduledDate, todayKey) && t.isFullCompleted && !t.isDeleted).length;

                if (fullCompletedCount > 0) {
                    // 全て完全完了済みの場合（達成感を演出）
                    listEl.innerHTML = `<p style="text-align: center; color: var(--text-secondary); font-weight: bold; margin-top: 25px; font-size: 1.05rem;">本日 ${fullCompletedCount} 件のタスクを完全完了しました</p>`;
                } else {
                    // まだ1つも完了していない場合
                    listEl.innerHTML = `<p style="text-align: center; color: var(--text-secondary); margin-top: 25px;">本日完了済みのタスクはありません</p>`;
                }
            } else {
                listEl.innerHTML = '';
            }

            // 完了済みタスクのHTML生成ループ
            sorted.forEach(t => {
                let badgeClass = 'badge-green'; // デフォルトは緑色の完了バッジ
                let isLate = false;

                // 遅刻判定（チェックタイプ かつ 時間指定あり かつ 終了時間を過ぎてから完了したか）
                if (t.taskType === 'check' && t.hasTime && t.end !== "23:59") {
                    if (dateKey(t) < todayKey || (dateKey(t) === todayKey && t.completedTime && t.completedTime > t.end)) {
                        badgeClass = 'badge-red'; // 遅刻時はバッジを赤に変更
                        isLate = true;
                    }
                }

                // 遅刻している場合は専用のクラス（赤い枠線や背景）を付与
                const isLongName = Array.from(t.name).length >= 13;

                const itemRowClass = [
                    'todo-item',
                    'completed-item',
                    'has-action',
                    dateKey(t) !== todayKey ? 'past-date-item' : '',
                    isLate ? 'overdue-completed' : '',
                    isLongName ? 'long-name' : 'short-name'
                ].filter(Boolean).join(' ');

                // バッジに表示する時間（完了時間があればそれ、なければ終了時間）
                const displayBadgeTime = t.completedTime || t.end;

                // HTMLを生成してリストに追記
                listEl.innerHTML += `
                    <div class="${itemRowClass}">
                        <div class="todo-action">
                            <div class="todo-badge ${badgeClass}">${displayBadgeTime}</div>
                        </div>
                        <div class="todo-name" title="${this.escapeName(t.name)}">${this.escapeName(t.name)}</div>
                        <div style="display: flex; align-items: center; justify-content: flex-end; gap: 10px;">
                            <div class="todo-time">
                                ${renderTime(t)}
                            </div>
                            <div style="position: relative; text-align: right; margin-left: 5px;">
                                <span class="menu-dots" onclick="App.toggleMenu('completed-${t.id}')">⋮</span>
                                <div class="dropdown" id="menu-completed-${t.id}">
                                    <button onclick="App.revertToIncomplete('${t.id}')">未完了にする</button>
                                    <button class="complete-btn" onclick="App.confirmFullComplete('${t.id}')">完全完了</button>
                                </div>
                            </div>
                        </div>
                    </div>
                `;
            });

            // 完了済みのタスクが1つ以上ある場合にボタンを表示する
            if (sorted.length >= 1) {
                const allCompleteBtnHtml = `<button class="add-btn" style="background: var(--complete-action-background); color: var(--complete-action-foreground); border: none; margin-top: 15px; font-weight: bold; border-radius: 6px; box-shadow: 0 2px 4px rgba(var(--complete-shadow-rgb), 0.4);" onclick="App.confirmAllFullComplete()">✓ 全てのタスクを完全完了</button>`;
                listEl.innerHTML += allCompleteBtnHtml;
            }

        }
        /* === ② 未完了タスクの表示モード === */
        else {
            listEl.innerHTML = sorted.length ? '' : '<p>予定なし</p>';

            sorted.forEach(t => {
                // 期限切れ（オーバーデュ）判定：チェックタイプ かつ 終了時間が現在時刻を過ぎている
                const isOverdue = t.taskType === 'check' && t.hasTime &&
                    (dateKey(t) < todayKey ? t.end !== '23:59' : dateKey(t) === todayKey && t.end < currentTime);
                const isCheckTask = t.taskType === 'check';
                const isLongName = Array.from(t.name).length >= 13;

                const className = [
                    'todo-item',
                    isOverdue ? 'overdue' : '',
                    dateKey(t) !== todayKey ? 'past-date-item' : '',
                    isCheckTask ? 'has-action' : 'no-action',
                    isLongName ? 'long-name' : 'short-name'
                ].filter(Boolean).join(' ');

                // チェックタイプのタスクのみ「✓ 完了」ボタンを表示する
                const checkButton = (isCheckTask && !t.isCompleted)
                    ? `<button class="check-btn" data-todo-id="${t.id}" onclick="CheckButtonInteraction.activate(event, this)"><span style="margin-right: 4px;">✓</span>完了</button>`
                    : '';

                listEl.innerHTML += `
                    <div class="${className}">
                        <div class="todo-action">${checkButton}</div>
                        <div class="todo-name" title="${this.escapeName(t.name)}">${this.escapeName(t.name)}</div>
                        <div style="display: flex; align-items: center; justify-content: flex-end; gap: 10px;">
                            <div class="todo-time">
                                ${renderTime(t)}
                            </div>
                            <div style="position: relative; text-align: right; margin-left: 5px;">
                                <span class="menu-dots" onclick="App.toggleMenu('incomplete-${t.id}')">⋮</span>
                                <div class="dropdown" id="menu-incomplete-${t.id}">
                                    <button onclick="App.editCurrentTodo('${t.id}')">編集</button>
                                    <button class="complete-btn" onclick="App.completeTodo('${t.id}')">完了</button>
                                    <button class="delete-btn" onclick="App.deleteCurrentTodo('${t.id}')">削除</button>
                                </div>
                            </div>
                        </div>
                    </div>
                `;
            });

            // 未完了リストの最後に「+ 追加」ボタンを配置
            listEl.innerHTML += addButtonHtml;
        }
    },

    // 未来のTodo：現在のTodoと同じ配列・日付順。操作は編集と削除のみ。
    renderFuture(todos, sortType, now = new Date(), highlightedIds = new Set()) {
        const list = document.getElementById('future-list');
        const todayKey = TaskDate.toKey(now);
        const sorted = TaskSort.sort(todos, sortType, todayKey);
        list.innerHTML = sorted.map(t => {
            const name = this.escapeName(t.name);
            const type = t.taskType === 'check' ? 'チェック' : '自動完了';
            const date = t.scheduledDate.replace(/-/g, '/');
            const time = t.hasTime && t.end !== '23:59' ? `${t.start} ～ ${t.end}` : t.start;
            // 時計を巻き戻した場合などの展開済みデータも保護する。
            // 通常の同期中の未来分には操作メニューを表示しない。
            const menu = TaskManager.isEditableFutureTodo(t, now) ? `
                <span class="menu-dots" onclick="App.toggleMenu('future-${t.id}')">⋮</span>
                <div class="dropdown" id="menu-future-${t.id}">
                    <button onclick="App.editFutureTodo('${t.id}')">編集</button>
                    <button class="delete-btn" onclick="App.deleteFutureTodo('${t.id}')">削除</button>
                </div>` : '';
            const missing = TaskSchedule.isMissingFutureSource(t, now);
            const skipped = TaskSchedule.isSkipSuppressed(t);
            const classes = 'future-todo-row' + (skipped ? ' schedule-skipped' : '') +
                (missing ? ' source-missing' : '') + (highlightedIds.has(t.id) ? ' todo-highlighted' : '');
            const status = [skipped ? 'スキップ期間中（' + type + '）' : '',
                missing ? '元のスケジュールが適用されていません' : ''].filter(Boolean).join('・');
            const statusLabel = status ? ' title="' + status + '" aria-label="' + status + '"' : '';
            return `
                <div class="${classes}" data-todo-id="${this.escapeName(t.id)}">
                    <div class="future-todo-type"${statusLabel}>${skipped ? 'スキップ' : type}</div>
                    <div class="todo-name" title="${name}">${name}</div>
                    <div class="future-todo-when">
                        <span class="future-todo-date">${date}</span>
                        <span class="future-todo-time">${time}</span>
                    </div>
                    <div class="future-todo-menu">${menu}</div>
                </div>
            `;
        }).join('') + '<button class="add-btn" onclick="App.addFutureTodo()">+ 未来のTodoに追加</button>';
    },

    // DOMの並び順で先頭の対象行を返す。再描画せずに一時強調だけを更新する。
    applyFutureHighlights(ids) {
        let first = null;
        document.querySelectorAll('#future-list .future-todo-row').forEach(row => {
            const highlighted = ids.has(row.dataset.todoId);
            row.classList.toggle('todo-highlighted', highlighted);
            if (highlighted && !first) first = row;
        });
        return first;
    },

    scrollToFutureRow(row) {
        if (!row) return;
        const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        row.scrollIntoView({ block: 'center', behavior: reducedMotion ? 'instant' : 'smooth' });
    },

    // 日間・週間共通。期間の有無だけを示し、今日スキップ中かどうかとは区別する。
    renderScheduleMenuTrigger(todo, dayIdx) {
        const period = TaskSchedule.getSkipPeriod(todo);
        const menuId = dayIdx === null ? `daily-${todo.id}` : todo.id;
        const label = period ? '操作メニュー（スキップ期間設定中）' : '操作メニュー';
        const title = period ? ` title="スキップ期間：${period.startDate} ～ ${period.endDate}"` : '';
        const marker = period ? '<span class="skip-trigger-mark" aria-hidden="true"></span>' : '';
        return `<span class="menu-dots schedule-menu-dots" role="button" tabindex="0" aria-label="${label}"${title}
            onclick="App.toggleMenu('${menuId}')" onkeydown="if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); this.click(); }">⋮${marker}</span>`;
    },

    renderSkipMenuButton(todo, dayIdx) {
        const period = TaskSchedule.getSkipPeriod(todo);
        const marker = period ? `<svg class="skip-menu-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
            <rect x="3" y="5" width="18" height="16" rx="2"/>
            <path d="M16 3v4M8 3v4M3 10h18M8 14h2m4 0h2m-8 4h2m4 0h2"/>
        </svg>` : '';
        const label = period ? ' aria-label="予定をスキップ（設定中）" title="' +
            period.startDate + ' ～ ' + period.endDate + '"' : '';
        return `<button class="skip-menu-button"${label} onclick="App.openScheduleSkip(${dayIdx}, '${todo.id}')">予定をスキップ${marker}</button>`;
    },

    // --------------------------------------------------------
    // 2. 週間スケジュール（7日分のグリッド）の描画
    // --------------------------------------------------------
    // allData: 0〜6の曜日別タスク配列, days: ['日',...], currentDay: 今日の曜日インデックス
    renderGrid(allData, days, currentDay) {
        const grid = document.getElementById('week-grid');
        grid.innerHTML = '';

        days.forEach((day, idx) => {
            const col = document.createElement('div');
            // 「今日」の曜日のカラム（列）には専用のハイライトクラスを付与する
            col.className = (idx === currentDay) ? 'day-column current-day-column' : 'day-column';

            // その曜日のタスク一覧をHTML化
            const todosHtml = allData[idx].map((t) => {
                const endPart = (t.hasTime && t.end !== "23:59") ? t.end : '';
                const timeDisplay = `<span class="schedule-time-start">${t.start}</span><span class="schedule-time-sep">～</span><span class="schedule-time-end">${endPart}</span>`;

                return `
                    <div class="saved-todo">
                        <b>${t.name}</b><br>
                        <small class="weekly-todo-time">${timeDisplay}</small>
                        ${this.renderScheduleMenuTrigger(t, idx)}
                        <div class="dropdown" id="menu-${t.id}">
                            <button onclick="App.editTodo(${idx}, '${t.id}')">編集</button>
                            <button onclick="App.openCopyModal(${idx}, '${t.id}')">曜日設定</button>
                            <button onclick="App.openDateOverride(${idx}, '${t.id}')">特定日を変更</button>
                            ${this.renderSkipMenuButton(t, idx)}
                            <button class="delete-btn" onclick="App.deleteTodo(${idx}, '${t.id}')">削除</button>
                        </div>
                    </div>
                `;
            }).join(''); // 配列を1つの文字列に結合

            // カラム全体（ヘッダー + タスク一覧 + 追加ボタン）の構築
            col.innerHTML = `
                <div class="day-header">${day}</div>
                ${todosHtml}
                <button class="add-btn" onclick="App.addTodo(${idx})">+ 追加</button>
            `;

            grid.appendChild(col);
        });
    },

    // --------------------------------------------------------
    // 3. 日間スケジュール（ルーチン）の描画
    // --------------------------------------------------------
    // todos: 日間タスクの配列, activeDays: 適用する曜日[0,1...], sortType: 並び順
    renderDaily(todos, activeDays, sortType) {
        // ① 適用曜日のトグルボタン（日〜土）の見た目を更新（選択されている曜日は色を変える）
        const dayButtons = document.querySelectorAll('#daily-header-days .day-btn');
        dayButtons.forEach(btn => {
            const idx = parseInt(btn.dataset.idx);
            btn.classList.toggle('active', activeDays.includes(idx));
        });

        // ② タスクリストの描画
        const container = document.getElementById('daily-list-container');
        const sorted = TaskSort.sort(todos, sortType);

        let html = '';

        sorted.forEach(t => {
            const endPart = (t.hasTime && t.end !== "23:59") ? t.end : '';
            const timeDisplay = `<span class="schedule-time-start">${t.start}</span><span class="schedule-time-sep">～</span><span class="schedule-time-end">${endPart}</span>`;
            const typeDisplay = t.taskType === 'check' ? 'チェック' : '自動完了';

            const isLongName = Array.from(t.name).length >= 13;
            const rowClass = `daily-todo-row ${isLongName ? 'long-name' : 'short-name'}`;

            html += `
            <div class="${rowClass}">
                <div class="daily-todo-type">${typeDisplay}</div>
                <div class="daily-todo-name" title="${t.name}">${t.name}</div>
                <div class="daily-todo-time">${timeDisplay}</div>
                <div style="position: relative; text-align: right;">
                    ${this.renderScheduleMenuTrigger(t, null)}
                    <div class="dropdown" id="menu-daily-${t.id}">
                        <button onclick="App.editDailyTodo('${t.id}')">編集</button>
                        <button onclick="App.openDateOverride(null, '${t.id}')">特定日を変更</button>
                        ${this.renderSkipMenuButton(t, null)}
                        <button class="delete-btn" onclick="App.deleteDailyTodo('${t.id}')">削除</button>
                    </div>
                </div>
            </div>
        `;
        });

        // リストの最後に「+ 追加」ボタンを配置
        html += `<button class="add-btn" onclick="App.addDailyTodo()" style="margin-top: 5px;">+ 日間スケジュールを追加</button>`;

        container.innerHTML = html;
    }
};