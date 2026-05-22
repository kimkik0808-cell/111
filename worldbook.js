// ==========================================================================
// worldbook.js — 世界书 App（独立应用，与微博搜索共享数据）
// ==========================================================================

function initWorldBook() {
    renderWorldBookList();

    document.getElementById('wb-book-add-btn')?.addEventListener('click', showAddWorldBookModal);
    document.querySelector('#app-worldbook .nav-back-btn')?.addEventListener('click', closeApp);
}

function renderWorldBookList() {
    const container = document.getElementById('worldbook-list');
    if (!container) return;

    if (worldBookEntries.length === 0) {
        container.innerHTML = `
            <div style="text-align:center;padding:50px 20px;color:#8e8e93;font-size:13px;line-height:2;">
                还没有世界书条目<br>点击右上角 <strong>＋</strong> 创建</div>`;
        return;
    }

    container.innerHTML = worldBookEntries.map(e => {
        const enabled = e.enabled !== false;
        return `
        <div class="wb-book-item" data-id="${e.id}"
             style="background:#fff;margin:0 0 1px;padding:16px;display:flex;flex-direction:column;
             gap:6px;border-bottom:0.5px solid #f2f2f7;cursor:pointer;
             ${!enabled?'opacity:0.5':''}">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;">
                <div style="flex:1;min-width:0;">
                    <div style="font-size:15px;font-weight:600;color:#111;margin-bottom:4px;">${escHtml(e.title)}</div>
                    <div style="font-size:12px;color:#8e8e93;line-height:1.5;
                         display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">
                         ${escHtml(e.content)}</div>
                </div>
                <div style="display:flex;align-items:center;gap:8px;flex-shrink:0;margin-left:10px;">
                    <!-- 开关 -->
                    <div class="wbbook-toggle" data-id="${e.id}"
                         style="width:40px;height:24px;border-radius:12px;cursor:pointer;
                         background:${enabled?'#34c759':'#ccc'};position:relative;transition:background 0.2s;flex-shrink:0;">
                        <div style="position:absolute;width:18px;height:18px;border-radius:50%;background:#fff;
                             top:3px;left:${enabled?'19px':'3px'};transition:left 0.2s;
                             box-shadow:0 1px 3px rgba(0,0,0,0.2);"></div>
                    </div>
                    <button class="wbbook-del" data-id="${e.id}"
                        style="background:none;border:none;color:#ff3b30;font-size:18px;
                        cursor:pointer;padding:0;flex-shrink:0;">🗑</button>
                </div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${(e.tags||[]).map(t=>`<span style="background:#fff3e0;color:#ff8200;font-size:11px;
                    padding:2px 8px;border-radius:10px;">${escHtml(t)}</span>`).join('')}
            </div>
        </div>`;
    }).join('');

    container.querySelectorAll('.wb-book-item').forEach(item => {
        item.addEventListener('click', e => {
            if (e.target.closest('.wbbook-del') || e.target.closest('.wbbook-toggle')) return;
            openWorldBookEntry(item.dataset.id);
        });
    });
    container.querySelectorAll('.wbbook-toggle').forEach(tog => {
        tog.addEventListener('click', e => {
            e.stopPropagation();
            const entry = worldBookEntries.find(x=>x.id===tog.dataset.id);
            if (!entry) return;
            entry.enabled = entry.enabled === false ? true : false;
            save.worldbook(); renderWorldBookList();
        });
    });
    container.querySelectorAll('.wbbook-del').forEach(btn => {
        btn.addEventListener('click', e => {
            e.stopPropagation();
            worldBookEntries = worldBookEntries.filter(x => x.id !== btn.dataset.id);
            save.worldbook(); renderWorldBookList();
            showMobileToast('🗑️ 条目已删除');
        });
    });
}

function showAddWorldBookModal() {
    const shell = document.getElementById('phone-shell');
    document.getElementById('wbbook-modal')?.remove();

    const modal = document.createElement('div');
    modal.id = 'wbbook-modal';
    modal.style.cssText = `position:absolute;top:0;left:0;width:100%;height:100%;
        background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:flex-end;`;
    modal.innerHTML = `
        <div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;
             padding:20px 16px 30px;animation:wbSlideUp 0.25s ease-out;max-height:88%;overflow-y:auto;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
                <span id="wbm-cancel" style="color:#666;font-size:14px;cursor:pointer;">取消</span>
                <strong style="font-size:16px;">新建世界书条目</strong>
                <span id="wbm-save" style="color:#5856d6;font-size:14px;font-weight:600;cursor:pointer;">保存</span>
            </div>
            <div style="background:#fff;border-radius:12px;overflow:hidden;margin-bottom:10px;">
                <div style="padding:12px 14px;border-bottom:0.5px solid #e5e5ea;">
                    <div style="font-size:12px;color:#6d6d72;margin-bottom:6px;">条目标题</div>
                    <input id="wbm-title" type="text" maxlength="40"
                           placeholder="例：角色关系、剧情背景、重要事件"
                           style="width:100%;border:none;outline:none;font-size:15px;color:#111;">
                </div>
                <div style="padding:12px 14px;border-bottom:0.5px solid #e5e5ea;">
                    <div style="font-size:12px;color:#6d6d72;margin-bottom:6px;">内容</div>
                    <textarea id="wbm-content" rows="8"
                        placeholder="在这里写设定大纲、剧情背景、角色关系等...&#10;&#10;这些内容会作为AI生成帖子、评论、热搜的参考依据。"
                        style="width:100%;border:none;outline:none;font-size:14px;color:#333;
                        line-height:1.6;resize:none;background:transparent;"></textarea>
                </div>
                <div style="padding:12px 14px;">
                    <div style="font-size:12px;color:#6d6d72;margin-bottom:6px;">标签（用逗号分隔）</div>
                    <input id="wbm-tags" type="text" placeholder="例：剧情,角色关系,背景"
                           style="width:100%;border:none;outline:none;font-size:13px;color:#333;">
                </div>
            </div>
            <div style="font-size:11px;color:#8e8e93;padding:0 4px;line-height:1.5;">
                💡 世界书内容会自动注入微博AI生成、搜索词条生成等功能，让AI产出更符合你的世界观设定。
            </div>
        </div>`;
    shell.appendChild(modal);

    modal.querySelector('#wbm-cancel').addEventListener('click', () => modal.remove());
    modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
    modal.querySelector('#wbm-save').addEventListener('click', () => {
        const title   = modal.querySelector('#wbm-title').value.trim();
        const content = modal.querySelector('#wbm-content').value.trim();
        if (!title) { showMobileToast('⚠️ 请输入条目标题'); return; }
        if (!content) { showMobileToast('⚠️ 请输入内容'); return; }
        const tags = modal.querySelector('#wbm-tags').value.split(/[,，]/).map(t=>t.trim()).filter(Boolean);
        worldBookEntries.unshift({ id:`wb_${Date.now()}`, title, content, tags, enabled:true, createdAt: nowTime() });
        save.worldbook(); renderWorldBookList(); modal.remove();
        showMobileToast(`✅ 条目「${title}」已创建`);
    });
}

function openWorldBookEntry(entryId) {
    const entry = worldBookEntries.find(e => e.id === entryId);
    if (!entry) return;
    const shell = document.getElementById('phone-shell');
    document.getElementById('wbbook-detail-page')?.remove();

    const page = document.createElement('div');
    page.id = 'wbbook-detail-page';
    page.style.cssText = `position:absolute;top:0;left:0;width:100%;height:100%;
        background:#f2f2f7;z-index:2000;display:flex;flex-direction:column;animation:slideInRight 0.25s ease-out;`;
    page.innerHTML = `
        <div class="app-nav" style="background:#fff;border-bottom:0.5px solid #e1e1e1;">
            <button id="wbd-back" style="background:none;border:none;color:#5856d6;font-size:16px;cursor:pointer;">‹ 返回</button>
            <div style="font-size:15px;font-weight:600;flex:1;text-align:center;
                 overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:200px;">${escHtml(entry.title)}</div>
            <button id="wbd-edit" style="background:none;border:none;color:#5856d6;font-size:14px;cursor:pointer;font-weight:600;">编辑</button>
        </div>
        <div style="flex:1;overflow-y:auto;padding:16px;">
            <div style="background:#fff;border-radius:12px;padding:16px;margin-bottom:12px;">
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;">
                    ${(entry.tags||[]).map(t=>`<span style="background:#ede7f6;color:#5856d6;font-size:11px;
                        padding:2px 8px;border-radius:10px;">${escHtml(t)}</span>`).join('')}
                </div>
                <div id="wbd-content" style="font-size:14px;color:#333;line-height:1.8;white-space:pre-wrap;">${escHtml(entry.content)}</div>
            </div>
        </div>`;
    shell.appendChild(page);
    page.querySelector('#wbd-back').addEventListener('click', () => page.remove());
    page.querySelector('#wbd-edit').addEventListener('click', () => {
        page.remove();
        showEditWorldBookModal(entry);
    });
}

function showEditWorldBookModal(entry) {
    const shell = document.getElementById('phone-shell');
    document.getElementById('wbbook-modal')?.remove();

    const modal = document.createElement('div');
    modal.id = 'wbbook-modal';
    modal.style.cssText = `position:absolute;top:0;left:0;width:100%;height:100%;
        background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:flex-end;`;
    modal.innerHTML = `
        <div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;
             padding:20px 16px 30px;animation:wbSlideUp 0.25s ease-out;max-height:88%;overflow-y:auto;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
                <span id="wbme-cancel" style="color:#666;font-size:14px;cursor:pointer;">取消</span>
                <strong>编辑条目</strong>
                <span id="wbme-save" style="color:#5856d6;font-size:14px;font-weight:600;cursor:pointer;">保存</span>
            </div>
            <div style="background:#fff;border-radius:12px;overflow:hidden;margin-bottom:10px;">
                <div style="padding:12px 14px;border-bottom:0.5px solid #e5e5ea;">
                    <input id="wbme-title" type="text" value="${escHtml(entry.title)}"
                           style="width:100%;border:none;outline:none;font-size:15px;color:#111;">
                </div>
                <div style="padding:12px 14px;border-bottom:0.5px solid #e5e5ea;">
                    <textarea id="wbme-content" rows="8"
                        style="width:100%;border:none;outline:none;font-size:14px;color:#333;
                        line-height:1.6;resize:none;background:transparent;">${escHtml(entry.content)}</textarea>
                </div>
                <div style="padding:12px 14px;">
                    <input id="wbme-tags" type="text" value="${escHtml((entry.tags||[]).join(','))}"
                           placeholder="标签（逗号分隔）"
                           style="width:100%;border:none;outline:none;font-size:13px;color:#333;">
                </div>
            </div>
        </div>`;
    shell.appendChild(modal);

    modal.querySelector('#wbme-cancel').addEventListener('click', () => modal.remove());
    modal.querySelector('#wbme-save').addEventListener('click', () => {
        entry.title   = modal.querySelector('#wbme-title').value.trim()   || entry.title;
        entry.content = modal.querySelector('#wbme-content').value.trim() || entry.content;
        entry.tags    = modal.querySelector('#wbme-tags').value.split(/[,，]/).map(t=>t.trim()).filter(Boolean);
        save.worldbook(); renderWorldBookList(); modal.remove();
        showMobileToast('✅ 已保存');
    });
}