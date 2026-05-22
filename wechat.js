// ==========================================================================
// wechat.js — 微信完整重构版（四Tab + 图片上传 + 朋友圈 + 群聊）
// ==========================================================================

// ─── 模块级状态 ───────────────────────────────────────
let currentContactId  = null;   // 当前打开的单聊联系人ID
let currentChatSession = null;  // { type:'single'|'group', id, name, members:[] }
let momentAutoPost = JSON.parse(localStorage.getItem('s_wx_moment_auto') || 'false');

// ─── 工具：图片上传 → Base64 ──────────────────────────
function pickImage(onResult) {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*';
    input.style.display = 'none';
    document.body.appendChild(input);
    input.addEventListener('change', () => {
        const file = input.files[0];
        if (!file) { input.remove(); return; }
        const reader = new FileReader();
        reader.onload = ev => { onResult(ev.target.result); input.remove(); };
        reader.readAsDataURL(file);
    });
    input.click();
}

// ─── 头像渲染（支持 Base64 或 Emoji fallback） ────────
function avatarEl(src, size=40, radius='50%', name='') {
    if (src && src.startsWith('data:')) {
        return `<img src="${src}" style="width:${size}px;height:${size}px;border-radius:${radius};
                object-fit:cover;flex-shrink:0;" alt="${escHtml(name)}">`;
    }
    // Emoji 或首字母
    const display = src || (name ? name[0] : '?');
    return `<div style="width:${size}px;height:${size}px;border-radius:${radius};
            background:#07C160;display:flex;align-items:center;justify-content:center;
            font-size:${Math.floor(size*0.45)}px;flex-shrink:0;">${escHtml(display)}</div>`;
}

// ─── 初始化 ───────────────────────────────────────────
function initWeChatSimulator() {
    buildWeChatShell();
    switchWxTab('chats');
    bindWeChatBackBtn();
}

function buildWeChatShell() {
    const app = document.getElementById('app-wechat');
    if (!app || app.querySelector('#wx-tab-chats')) return;

    // 注入四个 Tab 容器
    const views = ['chats','contacts','discover','me'];
    views.forEach(v => {
        if (app.querySelector(`#wx-tab-${v}`)) return;
        const d = document.createElement('div');
        d.id = `wx-tab-${v}`;
        d.style.cssText = 'flex:1;display:none;flex-direction:column;overflow:hidden;';
        app.insertBefore(d, app.querySelector('.wx-bottom-nav') || null);
    });

    // 重建底部 Tab（4个）
    let nav = app.querySelector('.wx-bottom-nav');
    if (!nav) { nav = document.createElement('div'); nav.className='wx-bottom-nav'; app.appendChild(nav); }
    nav.innerHTML = `
        <div class="wx-nav-item wx-nav-active" data-tab="chats">
            <svg viewBox="0 0 24 24" width="22" height="22" style="margin-bottom:1px;"><path fill="currentColor" d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z"/></svg>
            <span class="wx-nav-label">聊天</span>
        </div>
        <div class="wx-nav-item" data-tab="contacts">
            <svg viewBox="0 0 24 24" width="22" height="22" style="margin-bottom:1px;"><path fill="currentColor" d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z"/></svg>
            <span class="wx-nav-label">通讯录</span>
        </div>
        <div class="wx-nav-item" data-tab="discover">
            <svg viewBox="0 0 24 24" width="22" height="22" style="margin-bottom:1px;"><path fill="currentColor" d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z"/></svg>
            <span class="wx-nav-label">发现</span>
        </div>
        <div class="wx-nav-item" data-tab="me">
            <svg viewBox="0 0 24 24" width="22" height="22" style="margin-bottom:1px;"><path fill="currentColor" d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg>
            <span class="wx-nav-label">我</span>
        </div>`;

    nav.querySelectorAll('.wx-nav-item').forEach(btn => {
        btn.addEventListener('click', function() {
            switchWxTab(this.dataset.tab);
        });
    });
}

function switchWxTab(tab) {
    // 隐藏所有 tab 容器
    ['chats','contacts','discover','me'].forEach(v => {
        const el = document.getElementById(`wx-tab-${v}`);
        if (el) el.style.display = 'none';
    });
    // 隐藏聊天详情
    const detailView = document.getElementById('wechat-detail-view');
    if (detailView) detailView.style.display = 'none';

    // 显示目标 tab
    const target = document.getElementById(`wx-tab-${tab}`);
    if (target) target.style.display = 'flex';

    // 更新 Tab 激活状态
    document.querySelectorAll('#app-wechat .wx-nav-item').forEach(i => i.classList.remove('wx-nav-active'));
    document.querySelector(`#app-wechat .wx-nav-item[data-tab="${tab}"]`)?.classList.add('wx-nav-active');

    // 更新导航栏标题和右上角按钮
    const titleMap = { chats:'微信', contacts:'通讯录', discover:'发现', me:'我' };
    const navTitle = document.getElementById('wechat-nav-title');
    if (navTitle) navTitle.textContent = titleMap[tab] || '微信';

    // 渲染各 Tab 内容
    const renderMap = {
        chats:    renderChatsList,
        contacts: renderContactsTab,
        discover: renderDiscoverTab,
        me:       renderMeTab,
    };
    renderMap[tab]?.();

    // 更新右上角按钮
    updateWxNavRight(tab);
}

function updateWxNavRight(tab) {
    const right = document.getElementById('wx-nav-right');
    if (!right) return;
    right.innerHTML = '';

    if (tab === 'chats') {
        right.innerHTML = `<span id="wx-plus-btn" style="color:#07C160;font-size:24px;cursor:pointer;line-height:1;">＋</span>`;
        right.querySelector('#wx-plus-btn').onclick = showNewChatMenu;
    } else if (tab === 'contacts') {
        right.innerHTML = `<span id="wx-contact-add-btn" style="color:#07C160;font-size:24px;cursor:pointer;line-height:1;">＋</span>`;
        right.querySelector('#wx-contact-add-btn').onclick = () => showCreateContactModal();
    } else if (tab === 'discover') {
        right.innerHTML = `<span style="font-size:20px;cursor:pointer;">⚙️</span>`;
        right.onclick = showMomentsSettings;
    } else if (tab === '_chat') {
        // 聊天详情页：显示齿轮
        right.innerHTML = `<span id="wx-chat-settings-btn" style="font-size:18px;cursor:pointer;">⚙️</span>`;
        right.querySelector('#wx-chat-settings-btn').onclick = () => showChatSettings();
    }
}

function bindWeChatBackBtn() {
    document.querySelector('#app-wechat .nav-back-btn')?.addEventListener('click', () => {
        const detailView = document.getElementById('wechat-detail-view');
        if (detailView?.style.display === 'flex') {
            // 退出聊天详情，返回聊天列表
            detailView.style.display = 'none';
            // 恢复底部导航栏
            document.querySelector('#app-wechat .wx-bottom-nav')?.classList.remove('hidden');
            const chatsTab = document.getElementById('wx-tab-chats');
            if (chatsTab) chatsTab.style.display = 'flex';
            document.getElementById('wechat-nav-title').textContent = '微信';
            updateWxNavRight('chats');
            document.querySelectorAll('#app-wechat .wx-nav-item').forEach(i=>i.classList.remove('wx-nav-active'));
            document.querySelector('#app-wechat .wx-nav-item[data-tab="chats"]')?.classList.add('wx-nav-active');
            currentContactId = null; currentChatSession = null;
            return;
        }
        closeApp();
    });
}

// ==========================================================================
// TAB 1: 聊天列表
// ==========================================================================
function renderChatsList() {
    let tab = document.getElementById('wx-tab-chats');
    if (!tab) return;

    // 搜索栏 + 列表容器（只注入一次）
    if (!tab.querySelector('#wx-chats-list')) {
        tab.innerHTML = `
            <div class="wx-search-bar">
                <div class="wx-search-wrap">
                    <svg viewBox="0 0 24 24" width="14" height="14"><path fill="#999" d="M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/></svg>
                    <input type="text" placeholder="搜索" class="wx-search-input">
                </div>
            </div>
            <div id="wx-chats-list" style="flex:1;overflow-y:auto;background:#fff;"></div>`;
    }

    const list = document.getElementById('wx-chats-list');
    if (!list) return;

    // 合并单聊会话 + 群聊会话
    const sessions = [
        ...wechatContacts.map(c => ({
            id: c.id, type: 'single', name: c.name, avatarSrc: c.avatarBase64||'',
            lastMsg: c.history?.length ? c.history[c.history.length-1].content : '点击开始对话',
            time: c.lastTime || ''
        })),
        ...(save._groupSessions?.() || getGroupSessions()).map(g => ({
            id: g.id, type: 'group', name: g.name, avatarSrc: '',
            lastMsg: g.history?.length ? `${g.history[g.history.length-1].sender}：${g.history[g.history.length-1].content}` : '群聊',
            time: g.lastTime || ''
        }))
    ];

    if (sessions.length === 0) {
        list.innerHTML = `<div style="text-align:center;padding:40px 20px;color:#8e8e93;font-size:13px;line-height:1.8;">
            还没有会话<br>点击右上角 <strong style="color:#07C160;">＋</strong> 开始</div>`;
        return;
    }

    list.innerHTML = sessions.map(s => {
        const preview = s.lastMsg.length > 22 ? s.lastMsg.slice(0,22)+'…' : s.lastMsg;
        const av = avatarEl(s.avatarSrc, 42, '8px', s.name);
        return `<div class="wx-session-item" data-id="${s.id}" data-type="${s.type}"
             style="display:flex;align-items:center;padding:12px 16px;
             border-bottom:1px solid rgba(0,0,0,0.05);cursor:pointer;background:#fff;">
            <div style="margin-right:12px;">${av}</div>
            <div style="flex:1;min-width:0;">
                <div style="font-size:15px;font-weight:500;color:#111;">${escHtml(s.name)}</div>
                <div style="font-size:12px;color:#8e8e93;margin-top:2px;
                     white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escHtml(preview)}</div>
            </div>
            <span style="font-size:11px;color:#c7c7cc;flex-shrink:0;">${s.time}</span>
        </div>`;
    }).join('');

    list.querySelectorAll('.wx-session-item').forEach(item => {
        item.addEventListener('click', () => {
            if (item.dataset.type === 'group') openGroupChat(item.dataset.id);
            else openSingleChat(item.dataset.id);
        });
    });
}

// ── 发起新聊天菜单 ────────────────────────────────────
function showNewChatMenu() {
    const shell = document.getElementById('phone-shell');
    document.getElementById('wx-new-chat-menu')?.remove();

    const menu = document.createElement('div');
    menu.id = 'wx-new-chat-menu';
    menu.style.cssText = `position:absolute;top:70px;right:12px;background:#fff;
        border-radius:10px;box-shadow:0 4px 20px rgba(0,0,0,0.18);z-index:3000;
        overflow:hidden;min-width:130px;`;
    menu.innerHTML = `
        <div id="ncm-single" style="padding:13px 16px;font-size:14px;color:#111;cursor:pointer;
             border-bottom:0.5px solid #f2f2f7;display:flex;align-items:center;gap:8px;">
            <span>💬</span> 发起单聊
        </div>
        <div id="ncm-group" style="padding:13px 16px;font-size:14px;color:#111;cursor:pointer;
             display:flex;align-items:center;gap:8px;">
            <span>👥</span> 发起群聊
        </div>`;
    shell.appendChild(menu);

    menu.querySelector('#ncm-single').addEventListener('click', () => { menu.remove(); showStartChatModal('single'); });
    menu.querySelector('#ncm-group').addEventListener('click',  () => { menu.remove(); showStartChatModal('group'); });
    setTimeout(() => { document.addEventListener('click', () => menu.remove(), { once: true }); }, 50);
}

function showStartChatModal(type) {
    const shell = document.getElementById('phone-shell');
    document.getElementById('wx-start-chat-modal')?.remove();
    if (wechatContacts.length === 0) { showMobileToast('⚠️ 请先在通讯录创建角色'); return; }

    const ap = getActiveProfile();
    const modal = document.createElement('div');
    modal.id = 'wx-start-chat-modal';
    modal.style.cssText = `position:absolute;top:0;left:0;width:100%;height:100%;
        background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:flex-end;`;

    const roleItems = wechatContacts.map(c => `
        <label style="display:flex;align-items:center;gap:10px;padding:12px 16px;
               border-bottom:0.5px solid #f2f2f7;cursor:pointer;background:#fff;">
            <input type="${type==='single'?'radio':'checkbox'}" name="chat-role" value="${c.id}"
                   style="width:18px;height:18px;accent-color:#07C160;">
            <div style="margin-right:4px;">${avatarEl(c.avatarBase64||'', 36, '8px', c.name)}</div>
            <span style="font-size:14px;">${escHtml(c.name)}</span>
        </label>`).join('');

    const profileItems = myProfiles.map(p => `
        <label style="display:flex;align-items:center;gap:10px;padding:12px 16px;
               border-bottom:0.5px solid #f2f2f7;cursor:pointer;background:#fff;
               ${p.id===activeProfileId?'background:#f0fff4':''}">
            <input type="radio" name="chat-profile" value="${p.id}"
                   ${p.id===activeProfileId?'checked':''} style="width:18px;height:18px;accent-color:#07C160;">
            <div style="margin-right:4px;">${avatarEl(p.avatarBase64||'', 36, '8px', p.name)}</div>
            <span style="font-size:14px;">${escHtml(p.name)}</span>
        </label>`).join('');

    modal.innerHTML = `
        <div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;
             padding:20px 16px 30px;animation:wbSlideUp 0.25s ease-out;max-height:88%;overflow-y:auto;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
                <span id="scm-cancel" style="color:#666;font-size:14px;cursor:pointer;">取消</span>
                <strong>${type==='single'?'发起单聊':'发起群聊'}</strong>
                <span id="scm-ok" style="color:#07C160;font-size:14px;font-weight:600;cursor:pointer;">开始</span>
            </div>
            <div style="font-size:12px;color:#6d6d72;margin:0 2px 6px;">选择对话角色${type==='group'?'（可多选）':''}</div>
            <div style="background:#fff;border-radius:12px;overflow:hidden;margin-bottom:12px;">${roleItems}</div>
            <div style="font-size:12px;color:#6d6d72;margin:0 2px 6px;">以哪个身份对话（我）</div>
            <div style="background:#fff;border-radius:12px;overflow:hidden;">${profileItems||'<div style="padding:12px 16px;font-size:13px;color:#8e8e93;">请先在「我」页面创建身份档案</div>'}</div>
        </div>`;
    shell.appendChild(modal);

    modal.querySelector('#scm-cancel').addEventListener('click', () => modal.remove());
    modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
    modal.querySelector('#scm-ok').addEventListener('click', () => {
        // 获取选中的身份
        const profileSel = modal.querySelector('input[name="chat-profile"]:checked');
        if (profileSel) { activeProfileId = profileSel.value; save.profiles(); }

        if (type === 'single') {
            const roleSel = modal.querySelector('input[name="chat-role"]:checked');
            if (!roleSel) { showMobileToast('⚠️ 请选择一个角色'); return; }
            modal.remove();
            openSingleChat(roleSel.value);
        } else {
            const checked = [...modal.querySelectorAll('input[name="chat-role"]:checked')].map(i=>i.value);
            if (checked.length < 2) { showMobileToast('⚠️ 群聊至少选2个角色'); return; }
            modal.remove();
            createGroupChat(checked);
        }
    });
}

// ==========================================================================
// 单聊
// ==========================================================================
function openSingleChat(contactId) {
    const contact = wechatContacts.find(c=>c.id===contactId);
    if (!contact) return;
    currentContactId = contactId;
    currentChatSession = { type:'single', id:contactId };

    // 切换显示 + 隐藏底部Tab
    ['chats','contacts','discover','me'].forEach(v => {
        const el = document.getElementById(`wx-tab-${v}`);
        if (el) el.style.display = 'none';
    });
    const detailView = document.getElementById('wechat-detail-view');
    if (detailView) detailView.style.display = 'flex';
    document.getElementById('wechat-nav-title').textContent = contact.name;
    // 隐藏底部导航栏
    document.querySelector('#app-wechat .wx-bottom-nav')?.classList.add('hidden');
    updateWxNavRight('_chat');

    // 渲染历史
    const msgBox = document.getElementById('wechat-messages');
    if (!msgBox) return;
    msgBox.innerHTML = `<div style="align-self:center;background:rgba(0,0,0,0.06);color:#8e8e93;
         font-size:11px;padding:3px 12px;border-radius:12px;margin-bottom:10px;">
         🔒 ${escHtml(contact.name)}</div>`;

    // 如有开场白且历史为空，展示开场白
    if ((!contact.history || contact.history.length===0) && contact.greeting) {
        contact.history = [{ role:'assistant', content:contact.greeting }];
        save.contacts();
    }
    (contact.history||[]).forEach(m => renderWxBubble(msgBox, m.role, m.content, contact, null));
    msgBox.scrollTop = msgBox.scrollHeight;

    bindSendButton();
}

function renderWxBubble(msgBox, role, content, contact, profileOverride) {
    const ap = profileOverride || getActiveProfile();
    if (role === 'user') {
        const avSrc = ap?.avatarBase64 || '';
        msgBox.innerHTML += `
            <div style="display:flex;gap:8px;align-self:flex-end;max-width:82%;
                 flex-direction:row-reverse;margin-bottom:10px;">
                ${avatarEl(avSrc, 34, '7px', ap?.name||'我')}
                <div class="wx-msg-bubble" data-content="${escHtml(content)}"
                     style="background:#95ec69;padding:9px 13px;border-radius:14px 3px 14px 14px;
                     font-size:14px;color:#111;line-height:1.5;word-break:break-all;cursor:pointer;"
                     >${escHtml(content)}</div>
            </div>`;
    } else {
        const c = contact || wechatContacts.find(x=>x.id===currentContactId);
        const avSrc = c?.avatarBase64 || '';
        msgBox.innerHTML += `
            <div style="display:flex;gap:8px;align-self:flex-start;max-width:82%;margin-bottom:10px;">
                ${avatarEl(avSrc, 34, '7px', c?.name||'')}
                <div class="wx-msg-bubble" data-content="${escHtml(content)}"
                     style="background:#fff;padding:9px 13px;border-radius:3px 14px 14px 14px;
                     font-size:14px;color:#111;line-height:1.5;word-break:break-all;cursor:pointer;
                     box-shadow:0 1px 3px rgba(0,0,0,0.06);">${escHtml(content)}</div>
            </div>`;
    }
    msgBox.scrollTop = msgBox.scrollHeight;
}

function bindSendButton() {
    // ── 替换 send 节点避免重复事件 ───────────────────────
    const oldSend = document.getElementById('wechat-send-btn');
    if (!oldSend) return;
    const newSend = oldSend.cloneNode(true);
    oldSend.parentNode.replaceChild(newSend, oldSend);
    const msgInput = document.getElementById('wechat-msg-input');

    // ── 发送消息核心 ──────────────────────────────────────
    const performSend = async (textOverride) => {
        const text = textOverride || msgInput.value.trim();
        if (!text) return;
        if (!textOverride) msgInput.value = '';

        // 关闭更多面板
        document.getElementById('wx-more-panel').style.display = 'none';

        const msgBox = document.getElementById('wechat-messages');
        const ap = getActiveProfile();

        if (currentChatSession?.type === 'group') {
            sendGroupMessage(text); return;
        }

        const contact = wechatContacts.find(c=>c.id===currentContactId);
        if (!contact) return;

        // 处理引用 —— 从 dataset.quoteContent 读取完整引用内容
        const quoteBar = document.getElementById('wx-quote-bar');
        let finalText = text;
        if (quoteBar && quoteBar.style.display !== 'none') {
            const quoteContent = quoteBar.dataset.quoteContent || document.getElementById('wx-quote-preview')?.textContent || '';
            if (quoteContent) {
                finalText = `${text}\n——引用「${quoteContent.slice(0,40)}${quoteContent.length>40?'…':''}」`;
                // 渲染时也在气泡里显示引用块
                const msgBox = document.getElementById('wechat-messages');
                const ap2 = getActiveProfile();
                msgBox.innerHTML += `
                    <div style="display:flex;gap:8px;align-self:flex-end;max-width:82%;flex-direction:row-reverse;margin-bottom:10px;">
                        ${avatarEl(ap2?.avatarBase64||'',34,'7px',ap2?.name||'我')}
                        <div class="wx-msg-bubble" data-content="${escHtml(finalText)}"
                             style="background:#95ec69;padding:9px 13px;border-radius:14px 3px 14px 14px;cursor:pointer;">
                            <div style="background:rgba(0,0,0,0.08);border-left:3px solid rgba(0,0,0,0.2);
                                 padding:4px 8px;border-radius:4px;font-size:12px;color:#333;margin-bottom:6px;
                                 max-width:200px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                                ${escHtml(quoteContent.slice(0,40))}${quoteContent.length>40?'…':''}
                            </div>
                            <div style="font-size:14px;color:#111;line-height:1.5;">${escHtml(text)}</div>
                        </div>
                    </div>`;
                msgBox.scrollTop=msgBox.scrollHeight;
            }
            quoteBar.style.display='none';
            quoteBar.dataset.quoteContent='';
            // 已在上方手动渲染，跳过后续的 renderWxBubble
            contact.history.push({role:'user',content:finalText});
            contact.lastTime=nowTime();
            updateRecentChatContext(finalText);
            save.contacts();
            return;
        }

        contact.history = contact.history||[];
        const memRounds = contact.settings?.memoryRounds || 100;
        if (contact.history.length > memRounds * 2) {
            contact.history = contact.history.slice(-memRounds * 2);
        }
        contact.history.push({ role:'user', content:finalText });
        contact.lastTime = nowTime();
        updateRecentChatContext(finalText);
        save.contacts();
        renderWxBubble(msgBox, 'user', text, contact, ap);
        msgBox.scrollTop = msgBox.scrollHeight;
        // 7. 点发送只发消息，不自动触发AI，点语音按钮才生成
    };

    newSend.addEventListener('click', () => performSend());
    msgInput.addEventListener('keypress', e => { if(e.key==='Enter'&&!e.shiftKey) performSend(); });

    // ── 语音符号 = 手动触发AI生成回复 ────────────────────
    const voiceGenBtn = document.getElementById('wx-btn-voice-gen');
    if (voiceGenBtn) {
        const newVoice = voiceGenBtn.cloneNode(true);
        voiceGenBtn.parentNode.replaceChild(newVoice, voiceGenBtn);
        newVoice.addEventListener('click', async () => {
            if (currentChatSession?.type === 'group') return;
            const contact = wechatContacts.find(c=>c.id===currentContactId);
            if (!contact) return;
            const msgBox = document.getElementById('wechat-messages');
            const ap = getActiveProfile();
            await triggerAIReply(contact, ap, msgBox);
        });
    }

    // ── ＋ 更多功能面板 ───────────────────────────────────
    const moreBtn = document.getElementById('wx-btn-more');
    if (moreBtn) {
        const newMore = moreBtn.cloneNode(true);
        moreBtn.parentNode.replaceChild(newMore, moreBtn);
        newMore.addEventListener('click', () => toggleMorePanel());
    }

    // ── 表情按钮 ─────────────────────────────────────────
    const emojiBtn = document.getElementById('wx-btn-emoji');
    if (emojiBtn) {
        const newEmoji = emojiBtn.cloneNode(true);
        emojiBtn.parentNode.replaceChild(newEmoji, emojiBtn);
        newEmoji.addEventListener('click', () => showEmojiPicker());
    }

    // ── 引用取消 ─────────────────────────────────────────
    document.getElementById('wx-quote-cancel')?.addEventListener('click', () => {
        document.getElementById('wx-quote-bar').style.display = 'none';
    });

    // ── 长按消息 ─────────────────────────────────────────
    bindLongPress();

    // 存 performSend 供外部调用（如重新生成）
    window._wxPerformSend = performSend;
}

// ── 触发AI回复（支持多条+MiniMax语音+世界书标签+双地点）──
async function triggerAIReply(contact, ap, msgBox) {
    if (!contact) return;
    const settings = contact.settings || {};

    // ─ 世界书上下文：标签分组
    const activeTags = settings.worldbookTags || [];
    const taggedWB = activeTags.length
        ? worldBookEntries.filter(e=>(e.tags||[]).some(t=>activeTags.includes(t))&&e.enabled!==false)
        : worldBookEntries.filter(e=>e.enabled!==false);
    const wbCtx = taggedWB.length
        ? '\n\n【世界书设定】\n'+taggedWB.map(e=>`[${e.title}]\n${e.content}`).join('\n\n')
        : '';

    // ─ 地点上下文
    const locCtx = [
        settings.myLocation   ? `用户当前位置：${settings.myLocation}`   : '',
        settings.charLocation ? `你当前位置：${settings.charLocation}` : '',
    ].filter(Boolean).join('\n');

    // ─ 共享群聊记忆
    const sharedCtx = (() => {
        const ids = settings.sharedGroupIds || [];
        if (!ids.length) return '';
        const gs = getGroupSessions();
        return ids.flatMap(gid=>{
            const g=gs.find(x=>x.id===gid);
            if(!g||!g.history?.length) return [];
            return [`\n[群聊「${g.name}」近期记忆]\n`+g.history.slice(-10).map(m=>`${m.sender||'?'}：${m.content}`).join('\n')];
        }).join('\n');
    })();

    const chatCtx = getRecentChatContext();
    const memRounds = settings.memoryRounds || 100;
    const history = contact.history?.slice(-memRounds*2) || [];

    const systemPrompt = [
        `你是「${contact.name}」，一个真实存在的人，不是AI。`,
        `你的人设：${contact.systemPrompt||''}`,
        '',
        '【重要：聊天格式规则】',
        '你的每次回复由多条消息组成（3-6条），用JSON数组返回。',
        '每条消息类型：text（普通文字），voice（语音，仅偶尔一条），image_desc（发图片，用文字描述图片内容）。',
        '消息长度：每条text不超过30字，短句，口语化，有情绪。',
        '不要写一整段，拆成多条发。',
        '',
        '【示例回复格式】',
        '[{"type":"text","content":"等等"},{"type":"text","content":"你说啥"},{"type":"text","content":"......不是吧"},{"type":"voice","content":"哈哈哈我真的没想到你会这么说"}]',
        '',
        '【禁止这样说话】',
        '× "我理解您的想法，作为……"',
        '× "我是AI语言模型……"',
        '',
        '不跳出角色。始终以自己身份回应。',
        wbCtx, chatCtx, sharedCtx,
        locCtx ? `\n${locCtx}` : '',
        ap ? `\n对话对象：${ap.name}。` : '',
    ].filter(Boolean).join('\n');

    debugLog({
        type:'微信聊天',
        role:contact.name,
        rolePrompt:(contact.systemPrompt||'无').slice(0,60),
        worldbook:taggedWB.map(e=>e.title).join('、')||'无',
        recentChat:recentChatContext.slice(-50)||'无'
    });

    // ─ 显示打字气泡
    const typingId=`sb_${Date.now()}`;
    const avSrc=contact.avatarBase64||'';
    msgBox.innerHTML+=`
        <div id="${typingId}" style="display:flex;gap:8px;align-self:flex-start;max-width:82%;margin-bottom:10px;">
            ${avatarEl(avSrc,34,'7px',contact.name)}
            <div class="stream-bubble" style="background:#fff;padding:9px 13px;border-radius:3px 14px 14px 14px;
                 font-size:14px;color:#aaa;line-height:1.5;box-shadow:0 1px 3px rgba(0,0,0,0.06);">···</div>
        </div>`;
    msgBox.scrollTop=msgBox.scrollHeight;

    try {
        const raw = await callAI({
            systemPrompt,
            messages: history.map(m=>({role:m.role,content:m.content})),
        });

        document.getElementById(typingId)?.remove();

        // 解析多条消息
        let msgs = [];
        try {
            msgs = parseAiJson(raw);
            if (!Array.isArray(msgs)) msgs = [{ type:'text', content: String(msgs) }];
        } catch(_) {
            msgs = [{ type:'text', content: raw.trim() }];
        }

        const minimaxOn = settings.minimaxEnabled;
        let voiceUsed = false;
        let fullReply = '';

        for (const msg of msgs) {
            const content = msg.content || '';
            fullReply += (fullReply?'\n':'')+content;
            await new Promise(r=>setTimeout(r,300+Math.random()*500));

            if (msg.type==='voice' && !voiceUsed) {
                voiceUsed = true;
                const dur = Math.max(1,Math.ceil(content.length/5));
                const bubId=`vb_${Date.now()}_${Math.random().toString(36).slice(2,5)}`;
                msgBox.innerHTML+=`
                    <div style="display:flex;gap:8px;align-self:flex-start;max-width:82%;margin-bottom:6px;">
                        ${avatarEl(avSrc,34,'7px',contact.name)}
                        <div class="wx-msg-bubble wx-voice-bubble" data-content="${escHtml(content)}"
                             data-bub-id="${bubId}"
                             style="background:#fff;padding:9px 16px;border-radius:3px 14px 14px 14px;
                             display:flex;flex-direction:column;gap:6px;cursor:pointer;min-width:80px;
                             box-shadow:0 1px 3px rgba(0,0,0,0.06);">
                            <div style="display:flex;align-items:center;gap:8px;">
                                <span style="font-size:16px;">🔊</span>
                                <div style="height:18px;display:flex;align-items:center;gap:2px;">
                                    ${[6,10,14,10,6].map(h=>`<div style="width:3px;height:${h}px;background:#07C160;border-radius:2px;"></div>`).join('')}
                                </div>
                                <span style="font-size:12px;color:#555;">${dur}"</span>
                                ${minimaxOn?'<span style="font-size:10px;color:#07C160;border:0.5px solid #07C160;border-radius:4px;padding:1px 4px;">AI语音</span>':''}
                            </div>
                            <div id="vbt_${bubId}" style="display:none;font-size:13px;color:#555;border-top:0.5px solid #f2f2f7;padding-top:6px;line-height:1.5;">${escHtml(content)}</div>
                        </div>
                    </div>`;
                // 绑定点击事件：展开文字 + 可选播放MiniMax
                await new Promise(r=>setTimeout(r,50));
                const bubEl=msgBox.querySelector(`[data-bub-id="${bubId}"]`);
                if(bubEl){
                    bubEl.addEventListener('click',()=>{
                        const textDiv=bubEl.querySelector(`#vbt_${bubId}`);
                        if(textDiv) textDiv.style.display=textDiv.style.display==='none'?'block':'none';
                    });
                    // MiniMax TTS
                    if(minimaxOn){
                        playMiniMaxTTS(content, contact, bubEl, bubId);
                    }
                }
            } else if (msg.type==='image_desc') {
                const imgBubId=`ib_${Date.now()}_${Math.random().toString(36).slice(2,5)}`;
                msgBox.innerHTML+=`
                    <div style="display:flex;gap:8px;align-self:flex-start;max-width:82%;margin-bottom:6px;">
                        ${avatarEl(avSrc,34,'7px',contact.name)}
                        <div class="wx-msg-bubble wx-img-bubble" data-content="${escHtml('[图片]'+content)}"
                             data-img-id="${imgBubId}"
                             style="background:#fff;border-radius:3px 14px 14px 14px;overflow:hidden;
                             width:140px;box-shadow:0 1px 3px rgba(0,0,0,0.06);cursor:pointer;">
                            <div style="background:#d8d8d8;height:110px;display:flex;align-items:center;
                                 justify-content:center;font-size:28px;position:relative;">
                                🖼️
                                <div style="position:absolute;bottom:4px;right:6px;font-size:10px;color:#888;">点击查看</div>
                            </div>
                        </div>
                    </div>`;
                // 绑定点击弹出描述
                await new Promise(r=>setTimeout(r,50));
                const imgBub=msgBox.querySelector(`[data-img-id="${imgBubId}"]`);
                if(imgBub){
                    imgBub.addEventListener('click',()=>showImageDescPopup(content, imgBub));
                }
            } else {
                msgBox.innerHTML+=`
                    <div style="display:flex;gap:8px;align-self:flex-start;max-width:82%;margin-bottom:6px;">
                        ${avatarEl(avSrc,34,'7px',contact.name)}
                        <div class="wx-msg-bubble" data-content="${escHtml(content)}"
                             style="background:#fff;padding:9px 13px;border-radius:3px 14px 14px 14px;
                             font-size:14px;color:#111;line-height:1.5;word-break:break-all;cursor:pointer;
                             box-shadow:0 1px 3px rgba(0,0,0,0.06);">${escHtml(content)}</div>
                    </div>`;
            }
            msgBox.scrollTop=msgBox.scrollHeight;
        }

        contact.history.push({ role:'assistant', content:fullReply });
        save.contacts(); renderChatsList();
    } catch(err) {
        document.getElementById(typingId)?.remove();
        msgBox.innerHTML+=`<div style="align-self:center;font-size:12px;color:#ff3b30;padding:4px;">❌ ${escHtml(err.message)}</div>`;
    }
}

// 2. 图片占位弹窗（全局，微信+微博共用）
function showImageDescPopup(desc, triggerEl) {
    const shell=document.getElementById('phone-shell');
    document.getElementById('wx-img-popup')?.remove();
    const modal=document.createElement('div');
    modal.id='wx-img-popup';
    modal.style.cssText=`position:absolute;top:0;left:0;width:100%;height:100%;
        background:rgba(0,0,0,0.85);z-index:5000;display:flex;align-items:center;justify-content:center;
        animation:fadeInOverlay 0.2s ease-out;`;
    modal.innerHTML=`
        <div style="width:calc(100% - 40px);background:#1c1c1e;border-radius:14px;overflow:hidden;
             box-shadow:0 20px 60px rgba(0,0,0,0.5);">
            <!-- 图片占位区 -->
            <div style="width:100%;aspect-ratio:4/3;background:linear-gradient(135deg,#2c2c2e,#3a3a3c);
                 display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;">
                <span style="font-size:48px;">🖼️</span>
                <span style="font-size:11px;color:#888;">（图片无法加载）</span>
            </div>
            <!-- 文字描述 -->
            <div style="padding:14px 16px;">
                <div style="font-size:11px;color:#888;margin-bottom:6px;">图片描述</div>
                <div style="font-size:14px;color:#e0e0e0;line-height:1.6;">${escHtml(desc)}</div>
            </div>
            <div style="padding:0 16px 14px;">
                <button id="img-popup-close" style="width:100%;height:38px;background:#2c2c2e;border:none;
                        border-radius:8px;font-size:14px;color:#aaa;cursor:pointer;">关闭</button>
            </div>
        </div>`;
    shell.appendChild(modal);
    modal.querySelector('#img-popup-close').addEventListener('click',()=>modal.remove());
    modal.addEventListener('click',e=>{if(e.target===modal)modal.remove();});
}

// ── MiniMax TTS 真实语音播放 ──────────────────────────
async function playMiniMaxTTS(text, contact, bubEl, bubId) {
    const voiceUrl = localStorage.getItem('global_api_url')?.replace(/\/v1.*$/,'')||'';
    const voiceKey = localStorage.getItem('global_api_key')||'';
    const voiceId  = contact?.voiceId || 'male-qn-qingse';
    if(!voiceKey) return;

    try {
        // MiniMax T2A v2 接口
        const resp = await fetch(`https://api.minimax.chat/v1/t2a_v2`, {
            method:'POST',
            headers:{'Content-Type':'application/json','Authorization':`Bearer ${voiceKey}`},
            body: JSON.stringify({
                model:'speech-01-turbo',
                text,
                stream:false,
                voice_setting:{ voice_id:voiceId, speed:1.0, vol:1.0, pitch:0 },
                audio_setting:{ sample_rate:32000, bitrate:128000, format:'mp3', channel:1 }
            })
        });
        const data=await resp.json();
        const audioHex=data?.data?.audio;
        if(!audioHex) return;
        // hex → Uint8Array → Blob → 播放
        const bytes=new Uint8Array(audioHex.match(/.{1,2}/g).map(b=>parseInt(b,16)));
        const blob=new Blob([bytes],{type:'audio/mp3'});
        const url=URL.createObjectURL(blob);
        const audio=new Audio(url);
        // 在气泡里加播放按钮
        const playBtn=bubEl?.querySelector('.voice-play-btn');
        if(playBtn){playBtn.style.display='inline-flex';}
        bubEl?.addEventListener('click',()=>{ audio.paused?audio.play():audio.pause(); },{once:false});
        audio.addEventListener('ended',()=>URL.revokeObjectURL(url));
    }catch(e){ /* TTS失败静默 */ }
}
function toggleMorePanel() {
    const panel = document.getElementById('wx-more-panel');
    if (!panel) return;
    const isOpen = panel.style.display !== 'none';
    if (isOpen) { panel.style.display = 'none'; return; }

    const isGroup = currentChatSession?.type === 'group';
    const items = isGroup ? [
        { icon:'🔄', label:'撤回',      fn:'wxMoreRecall' },
        { icon:'🖼️', label:'图片',      fn:'wxMoreImage' },
        { icon:'📸', label:'拍摄',      fn:'wxMoreCamera' },
        { icon:'🎵', label:'语音',      fn:'wxMoreVoice' },
        { icon:'📍', label:'定位',      fn:'wxMoreLocation' },
        { icon:'🧧', label:'红包',      fn:'wxMoreRedPacket' },
        { icon:'🎁', label:'礼物',      fn:'wxMoreGift' },
        { icon:'👤', label:'名片',      fn:'wxMoreCard' },
    ] : [
        { icon:'🔄', label:'重新生成',  fn:'wxMoreRegen' },
        { icon:'🖼️', label:'图片',      fn:'wxMoreImage' },
        { icon:'📸', label:'拍摄',      fn:'wxMoreCamera' },
        { icon:'📞', label:'语音通话',  fn:'wxMoreVoiceCall' },
        { icon:'📹', label:'视频通话',  fn:'wxMoreVideoCall' },
        { icon:'🎵', label:'语音消息',  fn:'wxMoreVoiceMsgSend' },
        { icon:'📍', label:'定位',      fn:'wxMoreLocation' },
        { icon:'💸', label:'转账',      fn:'wxMoreTransfer' },
        { icon:'🎁', label:'礼物',      fn:'wxMoreGift' },
        { icon:'👤', label:'名片',      fn:'wxMoreCard' },
        { icon:'📔', label:'日记',      fn:'wxMoreDiary' },
        { icon:'📝', label:'记事本',    fn:'wxMoreNote' },
        { icon:'✈️', label:'行程',      fn:'wxMoreTrip' },
        { icon:'📱', label:'手机',      fn:'wxMorePhone' },
    ];

    panel.style.display = 'block';
    panel.innerHTML = `
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;padding:4px;">
            ${items.map(item => `
                <div onclick="${item.fn}()" style="display:flex;flex-direction:column;align-items:center;
                     gap:4px;cursor:pointer;padding:6px 0;">
                    <div style="width:48px;height:48px;background:#fff;border-radius:10px;
                         display:flex;align-items:center;justify-content:center;font-size:22px;
                         box-shadow:0 1px 4px rgba(0,0,0,0.1);">${item.icon}</div>
                    <span style="font-size:11px;color:#555;">${item.label}</span>
                </div>`).join('')}
        </div>`;
}

// ── 更多功能具体实现 ──────────────────────────────────
function wxMoreRegen() {
    document.getElementById('wx-more-panel').style.display='none';
    const contact = wechatContacts.find(c=>c.id===currentContactId);
    if (!contact || !contact.history?.length) return;
    // 移除最后一条AI回复，重新生成
    const last = contact.history[contact.history.length-1];
    if (last.role === 'assistant') contact.history.pop();
    save.contacts();
    const msgBox = document.getElementById('wechat-messages');
    // 移除最后一个气泡
    const bubbles = msgBox.querySelectorAll('[id^="sb_"], div[style*="align-self:flex-start"]');
    if (bubbles.length) bubbles[bubbles.length-1].remove();
    triggerAIReply(contact, getActiveProfile(), msgBox);
}

function wxMoreImage() {
    document.getElementById('wx-more-panel').style.display='none';
    pickImage(base64 => {
        const msgBox = document.getElementById('wechat-messages');
        const ap = getActiveProfile();
        msgBox.innerHTML += `
            <div style="display:flex;gap:8px;align-self:flex-end;max-width:82%;flex-direction:row-reverse;margin-bottom:10px;">
                ${avatarEl(ap?.avatarBase64||'',34,'7px',ap?.name||'我')}
                <img src="${base64}" style="max-width:160px;max-height:160px;border-radius:10px;object-fit:cover;cursor:pointer;"
                     onclick="this.style.maxWidth='100%'">
            </div>`;
        msgBox.scrollTop = msgBox.scrollHeight;
        // 图片描述注入历史
        const contact = wechatContacts.find(c=>c.id===currentContactId);
        if (contact) {
            contact.history = contact.history||[];
            contact.history.push({ role:'user', content:'[用户发送了一张图片]' });
            save.contacts();
            triggerAIReply(contact, ap, msgBox);
        }
    });
}

function wxMoreCamera() {
    document.getElementById('wx-more-panel').style.display='none';
    const shell = document.getElementById('phone-shell');
    document.getElementById('wx-camera-modal')?.remove();
    const modal = document.createElement('div');
    modal.id = 'wx-camera-modal';
    modal.style.cssText=`position:absolute;top:0;left:0;width:100%;height:100%;
        background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:flex-end;`;
    modal.innerHTML=`
        <div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;padding:20px 16px 30px;animation:wbSlideUp 0.25s ease-out;">
            <div style="font-size:15px;font-weight:600;text-align:center;margin-bottom:12px;">拍摄（文字描述）</div>
            <div style="background:#fff;border-radius:12px;padding:12px;margin-bottom:12px;">
                <textarea id="wx-camera-desc" rows="4" placeholder="用文字描述拍摄内容，例如：一张咖啡馆的照片，阳光透过窗户照进来"
                    style="width:100%;border:none;outline:none;font-size:14px;color:#333;line-height:1.5;resize:none;background:transparent;"></textarea>
            </div>
            <div style="display:flex;gap:8px;">
                <button id="wx-camera-cancel" style="flex:1;height:44px;background:#fff;border:none;border-radius:10px;font-size:14px;color:#666;cursor:pointer;">取消</button>
                <button id="wx-camera-send" style="flex:1;height:44px;background:#07C160;border:none;border-radius:10px;font-size:14px;color:#fff;cursor:pointer;font-weight:600;">发送</button>
            </div>
        </div>`;
    shell.appendChild(modal);
    modal.querySelector('#wx-camera-cancel').addEventListener('click',()=>modal.remove());
    modal.addEventListener('click',e=>{if(e.target===modal)modal.remove();});
    modal.querySelector('#wx-camera-send').addEventListener('click',()=>{
        const desc=modal.querySelector('#wx-camera-desc').value.trim();
        if(!desc){showMobileToast('⚠️ 请输入描述');return;}
        const msgBox=document.getElementById('wechat-messages');
        const ap=getActiveProfile();
        msgBox.innerHTML+=`
            <div style="display:flex;gap:8px;align-self:flex-end;max-width:82%;flex-direction:row-reverse;margin-bottom:10px;">
                ${avatarEl(ap?.avatarBase64||'',34,'7px',ap?.name||'我')}
                <div style="background:#95ec69;padding:9px 13px;border-radius:14px 3px 14px 14px;font-size:14px;color:#111;">
                    📸 [拍摄] ${escHtml(desc)}</div>
            </div>`;
        msgBox.scrollTop=msgBox.scrollHeight;
        const contact=wechatContacts.find(c=>c.id===currentContactId);
        if(contact){
            contact.history.push({role:'user',content:`[用户拍摄了一张照片：${desc}]`});
            save.contacts(); triggerAIReply(contact,ap,msgBox);
        }
        modal.remove();
    });
}

function wxMoreVoiceCall() {
    document.getElementById('wx-more-panel').style.display='none';
    showCallModal('voice');
}
function wxMoreVideoCall() {
    document.getElementById('wx-more-panel').style.display='none';
    showCallModal('video');
}

// 2. 通话系统：带对话框和实时内容显示
function showCallModal(type) {
    const contact=wechatContacts.find(c=>c.id===currentContactId);
    if(!contact)return;
    const shell=document.getElementById("phone-shell");
    document.getElementById("wx-call-modal")?.remove();
    const modal=document.createElement("div");
    modal.id="wx-call-modal";
    modal.style.cssText="position:absolute;top:0;left:0;width:100%;height:100%;background:linear-gradient(180deg,#0d1b2a,#1a1a2e);z-index:3000;display:flex;flex-direction:column;animation:fadeInOverlay 0.25s ease-out;";
    const avH=contact.avatarBase64?`<img src="${contact.avatarBase64}" style="width:72px;height:72px;border-radius:50%;object-fit:cover;border:3px solid rgba(255,255,255,0.3);">`:(`<div style="width:72px;height:72px;border-radius:50%;background:#07C160;border:3px solid rgba(255,255,255,0.3);display:flex;align-items:center;justify-content:center;font-size:32px;">`+(contact.avatar||"👤")+"</div>");
    modal.innerHTML=`<div style="padding:44px 0 12px;display:flex;flex-direction:column;align-items:center;gap:8px;flex-shrink:0;">${avH}<div style="font-size:18px;font-weight:600;color:#fff;">${escHtml(contact.name)}</div><div id="call-status" style="font-size:12px;color:rgba(255,255,255,0.5);">正在连接…</div></div><div id="call-chat" style="flex:1;overflow-y:auto;padding:8px 14px;display:flex;flex-direction:column;gap:8px;"></div><div style="flex-shrink:0;background:rgba(0,0,0,0.35);padding:10px 14px 28px;"><div style="display:flex;align-items:center;gap:8px;margin-bottom:10px;"><input id="call-input" type="text" placeholder="说点什么…" style="flex:1;height:34px;background:rgba(255,255,255,0.12);border:none;border-radius:17px;padding:0 14px;font-size:13px;color:#fff;outline:none;"><button id="call-send" style="width:34px;height:34px;background:#07C160;border:none;border-radius:50%;cursor:pointer;display:flex;align-items:center;justify-content:center;flex-shrink:0;"><svg viewBox="0 0 24 24" width="14" height="14"><path fill="#fff" d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg></button></div><div style="display:flex;justify-content:space-around;"><div style="display:flex;flex-direction:column;align-items:center;gap:4px;cursor:pointer;"><div style="width:48px;height:48px;border-radius:50%;background:rgba(255,255,255,0.15);display:flex;align-items:center;justify-content:center;font-size:20px;">🔇</div><span style="font-size:10px;color:rgba(255,255,255,0.5);">静音</span></div><div id="call-end" style="display:flex;flex-direction:column;align-items:center;gap:4px;cursor:pointer;"><div style="width:56px;height:56px;border-radius:50%;background:#ff3b30;display:flex;align-items:center;justify-content:center;font-size:22px;">📵</div><span style="font-size:10px;color:rgba(255,255,255,0.5);">挂断</span></div><div style="display:flex;flex-direction:column;align-items:center;gap:4px;cursor:pointer;"><div style="width:48px;height:48px;border-radius:50%;background:rgba(255,255,255,0.15);display:flex;align-items:center;justify-content:center;font-size:20px;">🔊</div><span style="font-size:10px;color:rgba(255,255,255,0.5);">免提</span></div></div></div>`;
    shell.appendChild(modal);
    const callChat=modal.querySelector("#call-chat"),callStatus=modal.querySelector("#call-status"),callInput=modal.querySelector("#call-input"),ap=getActiveProfile();
    let callSeconds=0,callTimer=null,connected=false;
    const addMsg=(role,text)=>{ const isMe=role==="user"; callChat.innerHTML+=`<div style="display:flex;${isMe?"justify-content:flex-end;":""};gap:6px;align-items:flex-end;">${!isMe?`<div style="width:24px;height:24px;border-radius:50%;background:#07C160;display:flex;align-items:center;justify-content:center;font-size:11px;">${contact.avatar||"👤"}</div>`:""}<div style="max-width:70%;background:${isMe?"rgba(7,193,96,0.8)":"rgba(255,255,255,0.12)"};padding:7px 11px;border-radius:${isMe?"14px 14px 4px 14px":"14px 14px 14px 4px"};font-size:13px;color:#fff;line-height:1.4;">${escHtml(text)}</div></div>`; callChat.scrollTop=99999; };
    setTimeout(()=>{ connected=true; callStatus.textContent=(type==="voice"?"🎤":"📹")+" 通话中 0:00"; callTimer=setInterval(()=>{ callSeconds++; const m=Math.floor(callSeconds/60),s=callSeconds%60; callStatus.textContent=(type==="voice"?"🎤":"📹")+` 通话中 ${m}:${s.toString().padStart(2,"0")}`; },1000); if(type==="voice"){ callAI({systemPrompt:`你是「${contact.name}」，${contact.systemPrompt||""}。正在和「${ap?.name||"用户"}」语音通话刚接通，说50字内打招呼，然后用[方括号]描写一个声音细节。不要说再见。`,messages:[{role:"user",content:"通话接通了"}]}).then(r=>addMsg("assistant",r)).catch(()=>{}); }else{ callAI({systemPrompt:`你是「${contact.name}」，${contact.systemPrompt||""}。正在和「${ap?.name||"用户"}」视频通话刚接通，用[动作]和说话交织打招呼，2条，只输出JSON。不要说再见。`,messages:[{role:"user",content:"视频接通了\n只返回JSON：[{\"text\":\"内容\"}]"}]}).then(r=>{ try{ const msgs=JSON.parse(r.replace(/```json|```/g,"").trim()); msgs.forEach(m=>addMsg("assistant",m.text||m)); }catch(_){addMsg("assistant",r);} }).catch(()=>{}); } },1500+Math.random()*1000);
    const isVoice=type==='voice';
    const sendMsg=async()=>{
        const t=callInput.value.trim();
        if(!t||!connected)return;
        callInput.value='';
        addMsg('user',t);
        try{
            if(isVoice){
                // 语音：先输出语言(100-200字)，再用[]描写语气/声音
                const r=await callAI({
                    systemPrompt:[
                        `你是「${contact.name}」，${contact.systemPrompt||''}。`,
                        `正在和「${ap?.name||'用户'}」通话。`,
                        '回复格式：先输出说的话（100-200字，口语化），然后紧接着用[方括号]描写语气或声音（如：[声音有点哽咽][笑了笑][停顿了一下][背景有人说话的声音]）。',
                        '禁止说再见、挂断、结束通话等话语。通话会持续，不要主动结束。',
                    ].join('\n'),
                    messages:[{role:'user',content:t}]
                });
                addMsg('assistant',r);
            }else{
                // 视频：[动作描写]和说的话交织，3条以上，每条20-100字
                const r=await callAI({
                    systemPrompt:[
                        `你是「${contact.name}」，${contact.systemPrompt||''}。`,
                        `正在和「${ap?.name||'用户'}」视频通话。`,
                        '回复格式：生成3-5条消息，用JSON数组返回。每条20-100字。',
                        '动作描写用[方括号]，说的话直接写。可以交织出现，例如：',
                        '["[对着摄像头挥手] 等你好久了！","[扒拉了一下头发] 今天还好吗","[背景是一间温馨的房间]"]',
                        '禁止说再见、结束通话。通话持续中。只输出JSON不输出解释。',
                    ].join('\n'),
                    messages:[{role:'user',content:t+'\n只返回JSON：[{"text":"内容"}]'}]
                });
                try{
                    const msgs=parseAiJson(r);
                    for(const m of msgs){
                        await new Promise(res=>setTimeout(res,600+Math.random()*700));
                        addMsg('assistant',m.text||m);
                    }
                }catch(_){ addMsg('assistant',r); }
            }
        }catch(e){ addMsg('assistant','……'); }
    };
    modal.querySelector("#call-send").addEventListener("click",sendMsg);
    callInput.addEventListener("keypress",e=>{ if(e.key==="Enter")sendMsg(); });
    modal.querySelector("#call-end").addEventListener("click",()=>{ clearInterval(callTimer); const ds=callSeconds>0?`${Math.floor(callSeconds/60)}分${callSeconds%60}秒`:"未接通"; modal.remove(); const mb=document.getElementById("wechat-messages"); if(mb){ mb.innerHTML+=`<div style="align-self:center;background:rgba(0,0,0,0.06);color:#666;font-size:12px;padding:5px 16px;border-radius:20px;margin:6px 0;">${type==="voice"?"📞":"📹"} ${type==="voice"?"语音":"视频"}通话 · ${ds}</div>`; mb.scrollTop=99999; } if(contact&&callSeconds>0){contact.history.push({role:"assistant",content:`[${type==="voice"?"语音":"视频"}通话 ${ds}]`});save.contacts();} });
}
function wxMoreVoiceMsgSend() {
    document.getElementById("wx-more-panel").style.display="none";
    const text=document.getElementById("wechat-msg-input").value.trim();
    if(!text){showMobileToast("⚠️ 请先在输入框输入内容");return;}
    document.getElementById("wechat-msg-input").value="";
    const msgBox=document.getElementById("wechat-messages");
    const ap=getActiveProfile();
    const duration=Math.max(1,Math.ceil(text.length/5));
    msgBox.innerHTML+=`<div style="display:flex;gap:8px;align-self:flex-end;max-width:82%;flex-direction:row-reverse;margin-bottom:10px;">${avatarEl(ap?.avatarBase64||"",34,"7px",ap?.name||"我")}<div class="wx-msg-bubble" data-content="[语音消息] ${escHtml(text)}" style="background:#95ec69;padding:9px 16px;border-radius:14px 3px 14px 14px;display:flex;align-items:center;gap:8px;cursor:pointer;min-width:80px;" title="${escHtml(text)}"><span style="font-size:18px;">🎵</span><div style="height:20px;display:flex;align-items:center;gap:2px;">${Array(5).fill(0).map((_,i)=>`<div style="width:3px;height:${8+i*3}px;background:#333;border-radius:2px;opacity:0.7;"></div>`).join("")}</div><span style="font-size:12px;color:#555;">${duration}"</span></div></div>`;
    msgBox.scrollTop=msgBox.scrollHeight;
    const contact=wechatContacts.find(c=>c.id===currentContactId);
    if(contact){contact.history.push({role:"user",content:`[语音消息：${text}]`});save.contacts();}
}

// ⑨ 定位：用户自行输入
function wxMoreLocation() {
    document.getElementById('wx-more-panel').style.display='none';
    const shell=document.getElementById('phone-shell');
    document.getElementById('wx-loc-modal')?.remove();
    const modal=document.createElement('div');
    modal.id='wx-loc-modal';
    modal.style.cssText=`position:absolute;top:0;left:0;width:100%;height:100%;
        background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:flex-end;`;
    modal.innerHTML=`
        <div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;padding:20px 16px 30px;animation:wbSlideUp 0.25s ease-out;">
            <div style="font-size:15px;font-weight:600;text-align:center;margin-bottom:12px;">发送位置</div>
            <div style="background:#fff;border-radius:12px;padding:14px;margin-bottom:12px;">
                <input id="wx-loc-input" type="text" placeholder="输入位置名称，例：上海·外滩"
                       style="width:100%;border:none;outline:none;font-size:15px;color:#111;">
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
                ${['上海','北京','成都','东京','首尔','纽约','巴黎'].map(l=>`
                    <button class="loc-preset" style="background:#fff;border:0.5px solid #e5e5ea;border-radius:20px;
                        padding:6px 14px;font-size:13px;cursor:pointer;color:#333;">${l}</button>`).join('')}
            </div>
            <div style="display:flex;gap:8px;">
                <button id="wx-loc-cancel" style="flex:1;height:44px;background:#fff;border:none;border-radius:10px;font-size:14px;color:#666;cursor:pointer;">取消</button>
                <button id="wx-loc-send" style="flex:1;height:44px;background:#07C160;border:none;border-radius:10px;font-size:14px;color:#fff;cursor:pointer;font-weight:600;">发送</button>
            </div>
        </div>`;
    shell.appendChild(modal);
    modal.querySelectorAll('.loc-preset').forEach(btn=>{
        btn.addEventListener('click',()=>{
            modal.querySelector('#wx-loc-input').value=btn.textContent;
            btn.style.background='#d4f5e0';
        });
    });
    modal.querySelector('#wx-loc-cancel').addEventListener('click',()=>modal.remove());
    modal.addEventListener('click',e=>{if(e.target===modal)modal.remove();});
    modal.querySelector('#wx-loc-send').addEventListener('click',()=>{
        const loc=modal.querySelector('#wx-loc-input').value.trim();
        if(!loc){showMobileToast('⚠️ 请输入位置');return;}
        const msgBox=document.getElementById('wechat-messages');
        const ap=getActiveProfile();
        msgBox.innerHTML+=`
            <div style="display:flex;gap:8px;align-self:flex-end;max-width:82%;flex-direction:row-reverse;margin-bottom:10px;">
                ${avatarEl(ap?.avatarBase64||'',34,'7px',ap?.name||'我')}
                <div class="wx-msg-bubble" data-content="[位置] ${escHtml(loc)}"
                     style="background:#95ec69;padding:10px 14px;border-radius:14px 3px 14px 14px;min-width:140px;cursor:pointer;">
                    <div style="font-size:13px;font-weight:600;color:#111;">📍 ${escHtml(loc)}</div>
                    <div style="font-size:11px;color:#555;margin-top:2px;">点击查看地图</div>
                </div>
            </div>`;
        msgBox.scrollTop=msgBox.scrollHeight;
        const contact=wechatContacts.find(c=>c.id===currentContactId);
        if(contact){contact.history.push({role:'user',content:`[发送了位置：${loc}]`});save.contacts();}
        modal.remove();
    });
}

// ⑩ 转账：用户自定义金额
function wxMoreTransfer() {
    document.getElementById('wx-more-panel').style.display='none';
    const shell=document.getElementById('phone-shell');
    document.getElementById('wx-transfer-modal')?.remove();
    const modal=document.createElement('div');
    modal.id='wx-transfer-modal';
    modal.style.cssText=`position:absolute;top:0;left:0;width:100%;height:100%;
        background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:flex-end;`;
    modal.innerHTML=`
        <div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;padding:20px 16px 30px;animation:wbSlideUp 0.25s ease-out;">
            <div style="font-size:15px;font-weight:600;text-align:center;margin-bottom:16px;">转账</div>
            <div style="background:#fff;border-radius:12px;padding:20px;margin-bottom:12px;text-align:center;">
                <div style="font-size:12px;color:#8e8e93;margin-bottom:8px;">转账金额（元）</div>
                <div style="display:flex;align-items:center;justify-content:center;gap:4px;">
                    <span style="font-size:24px;font-weight:600;color:#111;">¥</span>
                    <input id="wx-transfer-amount" type="number" min="0.01" step="0.01" placeholder="0.00"
                           style="border:none;outline:none;font-size:32px;font-weight:600;color:#111;
                           width:150px;text-align:center;background:transparent;">
                </div>
                <div style="height:1px;background:#e5e5ea;margin:12px 0;"></div>
                <input id="wx-transfer-note" type="text" placeholder="添加留言（可选）" maxlength="30"
                       style="width:100%;border:none;outline:none;font-size:14px;color:#666;text-align:center;background:transparent;">
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-bottom:12px;">
                ${[1,5,10,20,50,100,200,520].map(v=>`<button class="transfer-preset" data-val="${v}"
                    style="background:#fff;border:0.5px solid #e5e5ea;border-radius:20px;
                    padding:6px 14px;font-size:13px;cursor:pointer;color:#333;">¥${v}</button>`).join('')}
            </div>
            <div style="display:flex;gap:8px;">
                <button id="wx-transfer-cancel" style="flex:1;height:44px;background:#fff;border:none;border-radius:10px;font-size:14px;color:#666;cursor:pointer;">取消</button>
                <button id="wx-transfer-send" style="flex:1;height:44px;background:#07C160;border:none;border-radius:10px;font-size:14px;color:#fff;cursor:pointer;font-weight:600;">确认转账</button>
            </div>
        </div>`;
    shell.appendChild(modal);
    modal.querySelectorAll('.transfer-preset').forEach(btn=>{
        btn.addEventListener('click',()=>{ modal.querySelector('#wx-transfer-amount').value=btn.dataset.val; });
    });
    modal.querySelector('#wx-transfer-cancel').addEventListener('click',()=>modal.remove());
    modal.addEventListener('click',e=>{if(e.target===modal)modal.remove();});
    modal.querySelector('#wx-transfer-send').addEventListener('click',()=>{
        const amt=parseFloat(modal.querySelector('#wx-transfer-amount').value);
        if(!amt||amt<=0){showMobileToast('⚠️ 请输入有效金额');return;}
        const note=modal.querySelector('#wx-transfer-note').value.trim();
        const msgBox=document.getElementById('wechat-messages');
        const ap=getActiveProfile();
        msgBox.innerHTML+=`
            <div style="display:flex;gap:8px;align-self:flex-end;max-width:82%;flex-direction:row-reverse;margin-bottom:10px;">
                ${avatarEl(ap?.avatarBase64||'',34,'7px',ap?.name||'我')}
                <div class="wx-msg-bubble" data-content="[转账] ¥${amt}"
                     style="background:#fff;border-radius:10px;padding:14px;min-width:150px;box-shadow:0 1px 4px rgba(0,0,0,0.1);cursor:pointer;">
                    <div style="display:flex;align-items:center;gap:10px;">
                        <span style="font-size:22px;">💸</span>
                        <div>
                            <div style="font-size:16px;font-weight:700;color:#111;">¥ ${amt.toFixed(2)}</div>
                            <div style="font-size:11px;color:#8e8e93;">转账${note?'：'+note:''}</div>
                        </div>
                    </div>
                    <div style="height:0.5px;background:#f2f2f7;margin:10px 0;"></div>
                    <div style="font-size:11px;color:#8e8e93;text-align:center;">对方24小时内未领取将退回</div>
                </div>
            </div>`;
        msgBox.scrollTop=msgBox.scrollHeight;
        const contact=wechatContacts.find(c=>c.id===currentContactId);
        if(contact){contact.history.push({role:'user',content:`[转账¥${amt.toFixed(2)}${note?'，备注：'+note:''}]`});save.contacts();}
        // 更新钱包余额
        const wallet=JSON.parse(localStorage.getItem('wx_wallet')||'{"balance":888.88,"records":[]}');
        wallet.balance=Math.max(0,(wallet.balance-amt));
        wallet.records.unshift({type:'转账',amount:-amt,note,time:nowTime()});
        localStorage.setItem('wx_wallet',JSON.stringify(wallet));
        modal.remove();
        showMobileToast(`💸 已转账 ¥${amt.toFixed(2)}`);
    });
}

// ⑪ 礼物系统：模拟淘宝风格商城
function wxMoreGift() {
    document.getElementById('wx-more-panel').style.display='none';
    showGiftShop();
}

function showGiftShop() {
    const shell=document.getElementById('phone-shell');
    document.getElementById('wx-gift-shop')?.remove();
    const page=document.createElement('div');
    page.id='wx-gift-shop';
    page.style.cssText=`position:absolute;top:0;left:0;width:100%;height:100%;
        background:#f5f5f5;z-index:2000;display:flex;flex-direction:column;animation:slideInRight 0.25s ease-out;`;

    const products=[
        {id:'g1',name:'玫瑰花束',price:58,img:'🌹',desc:'99朵永生玫瑰'},
        {id:'g2',name:'星空熊',price:128,img:'🐻',desc:'发光星空毛绒熊'},
        {id:'g3',name:'马卡龙礼盒',price:89,img:'🍬',desc:'法式马卡龙12枚'},
        {id:'g4',name:'香氛蜡烛',price:168,img:'🕯️',desc:'玫瑰香氛手工蜡烛'},
        {id:'g5',name:'丝巾',price:320,img:'🧣',desc:'桑蚕丝印花丝巾'},
        {id:'g6',name:'香水礼盒',price:460,img:'💐',desc:'限定版香水套装'},
        {id:'g7',name:'钻石项链',price:1299,img:'💎',desc:'18K金钻石项链'},
        {id:'g8',name:'游戏手柄',price:299,img:'🎮',desc:'无线游戏手柄'},
        {id:'g9',name:'球鞋',price:699,img:'👟',desc:'限量联名款球鞋'},
    ];
    let cart=[];
    let searchKw='';

    const renderShop=()=>{
        const filtered=searchKw?products.filter(p=>p.name.includes(searchKw)||p.desc.includes(searchKw)):products;
        const cartCount=cart.reduce((s,i)=>s+i.qty,0);
        page.innerHTML=`
            <div style="background:#fff;padding:10px 16px 10px;flex-shrink:0;">
                <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">
                    <button id="gs-back" style="background:none;border:none;font-size:16px;color:#333;cursor:pointer;">‹</button>
                    <div style="flex:1;background:#f5f5f5;border-radius:16px;padding:7px 14px;display:flex;align-items:center;gap:6px;">
                        <span>🔍</span>
                        <input id="gs-search" type="text" placeholder="搜索礼物…" value="${escHtml(searchKw)}"
                               style="border:none;outline:none;font-size:13px;background:transparent;flex:1;">
                    </div>
                    <div id="gs-cart-btn" style="position:relative;cursor:pointer;padding:4px;">
                        <span style="font-size:22px;">🛒</span>
                        ${cartCount>0?`<div style="position:absolute;top:0;right:0;width:16px;height:16px;background:#ff3b30;border-radius:50%;font-size:10px;color:#fff;display:flex;align-items:center;justify-content:center;">${cartCount}</div>`:''}
                    </div>
                </div>
                <!-- 推荐banner -->
                <div style="background:linear-gradient(135deg,#ff8a80,#ff6f00);border-radius:10px;padding:10px 14px;color:#fff;">
                    <div style="font-size:13px;font-weight:600;">💝 今日推荐礼物</div>
                    <div style="font-size:11px;opacity:0.8;">精选好物，送出心意</div>
                </div>
            </div>
            <div style="flex:1;overflow-y:auto;padding:10px 12px;">
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                    ${filtered.map(p=>`
                        <div style="background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,0.08);">
                            <div style="background:#f9f0f0;height:90px;display:flex;align-items:center;justify-content:center;font-size:42px;">${p.img}</div>
                            <div style="padding:10px;">
                                <div style="font-size:13px;font-weight:600;color:#111;margin-bottom:2px;">${escHtml(p.name)}</div>
                                <div style="font-size:11px;color:#8e8e93;margin-bottom:8px;">${escHtml(p.desc)}</div>
                                <div style="display:flex;align-items:center;justify-content:space-between;">
                                    <span style="font-size:15px;font-weight:700;color:#ff3b30;">¥${p.price}</span>
                                    <button class="gs-gift-btn" data-id="${p.id}"
                                        style="background:#ff3b30;color:#fff;border:none;border-radius:14px;
                                        padding:5px 10px;font-size:11px;cursor:pointer;font-weight:600;">赠送</button>
                                </div>
                                <button class="gs-cart-add" data-id="${p.id}"
                                    style="width:100%;margin-top:6px;background:#fff;border:0.5px solid #ff8200;
                                    border-radius:14px;padding:5px;font-size:11px;color:#ff8200;cursor:pointer;">加入购物车</button>
                            </div>
                        </div>`).join('')}
                </div>
            </div>`;

        page.querySelector('#gs-back').addEventListener('click',()=>page.remove());
        page.querySelector('#gs-search').addEventListener('input',function(){searchKw=this.value;renderShop();});
        page.querySelector('#gs-cart-btn').addEventListener('click',()=>showCart(cart,products,page));

        page.querySelectorAll('.gs-gift-btn').forEach(btn=>{
            btn.addEventListener('click',()=>{
                const p=products.find(x=>x.id===btn.dataset.id);if(!p)return;
                sendGiftMessage(p); page.remove();
            });
        });
        page.querySelectorAll('.gs-cart-add').forEach(btn=>{
            btn.addEventListener('click',()=>{
                const p=products.find(x=>x.id===btn.dataset.id);if(!p)return;
                const existing=cart.find(c=>c.id===p.id);
                if(existing) existing.qty++;
                else cart.push({...p,qty:1});
                showMobileToast(`🛒 ${p.name} 已加入购物车`);
                renderShop();
            });
        });
    };
    shell.appendChild(page);
    renderShop();
}

function showCart(cart,products,giftPage) {
    const shell=document.getElementById('phone-shell');
    document.getElementById('wx-cart-modal')?.remove();
    const modal=document.createElement('div');
    modal.id='wx-cart-modal';
    modal.style.cssText=`position:absolute;top:0;left:0;width:100%;height:100%;
        background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:flex-end;`;
    const total=cart.reduce((s,i)=>s+i.price*i.qty,0);
    modal.innerHTML=`
        <div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;
             padding:20px 16px 30px;animation:wbSlideUp 0.25s ease-out;max-height:70%;overflow-y:auto;">
            <div style="font-size:16px;font-weight:600;text-align:center;margin-bottom:12px;">🛒 购物车</div>
            ${cart.length===0?'<div style="text-align:center;padding:20px;color:#8e8e93;font-size:13px;">购物车是空的</div>':
                `<div style="background:#fff;border-radius:12px;overflow:hidden;margin-bottom:12px;">
                    ${cart.map(item=>`
                        <div style="display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:0.5px solid #f2f2f7;">
                            <span style="font-size:28px;">${item.img}</span>
                            <div style="flex:1;">
                                <div style="font-size:13px;font-weight:600;">${escHtml(item.name)}</div>
                                <div style="font-size:13px;color:#ff3b30;font-weight:600;">¥${item.price} × ${item.qty}</div>
                            </div>
                            <button class="cart-gift" data-id="${item.id}"
                                style="background:#ff3b30;color:#fff;border:none;border-radius:10px;padding:6px 10px;font-size:11px;cursor:pointer;">赠送</button>
                        </div>`).join('')}
                </div>
                <div style="background:#fff;border-radius:12px;padding:14px;text-align:right;margin-bottom:12px;">
                    <span style="font-size:14px;color:#666;">合计：</span>
                    <span style="font-size:18px;font-weight:700;color:#ff3b30;">¥${total.toFixed(2)}</span>
                </div>
                <button id="cart-checkout" style="width:100%;height:46px;background:#ff3b30;color:#fff;border:none;
                    border-radius:12px;font-size:15px;cursor:pointer;font-weight:600;">结算（¥${total.toFixed(2)}）</button>`}
            <button id="cart-close" style="width:100%;height:44px;margin-top:10px;background:#fff;border:none;
                border-radius:12px;font-size:15px;color:#666;cursor:pointer;">关闭</button>
        </div>`;
    shell.appendChild(modal);
    modal.querySelector('#cart-close').addEventListener('click',()=>modal.remove());
    modal.addEventListener('click',e=>{if(e.target===modal)modal.remove();});
    modal.querySelectorAll('.cart-gift').forEach(btn=>{
        btn.addEventListener('click',()=>{
            const p=cart.find(x=>x.id===btn.dataset.id);
            if(p){sendGiftMessage(p);modal.remove();giftPage?.remove();}
        });
    });
    modal.querySelector('#cart-checkout')?.addEventListener('click',()=>{
        const wallet=JSON.parse(localStorage.getItem('wx_wallet')||'{"balance":888.88,"records":[]}');
        if(wallet.balance<total){showMobileToast('💰 余额不足');return;}
        wallet.balance-=total;
        cart.forEach(item=>{wallet.records.unshift({type:'礼物购买',amount:-item.price*item.qty,note:item.name,time:nowTime()});});
        localStorage.setItem('wx_wallet',JSON.stringify(wallet));
        cart.length=0;
        showMobileToast(`✅ 购买成功！已扣除 ¥${total.toFixed(2)}`);
        modal.remove();
    });
}

function sendGiftMessage(product) {
    const msgBox=document.getElementById('wechat-messages');
    const ap=getActiveProfile();
    msgBox.innerHTML+=`
        <div style="display:flex;gap:8px;align-self:flex-end;max-width:82%;flex-direction:row-reverse;margin-bottom:10px;">
            ${avatarEl(ap?.avatarBase64||'',34,'7px',ap?.name||'我')}
            <div class="wx-msg-bubble" data-content="[礼物] ${escHtml(product.name)}"
                 style="background:linear-gradient(135deg,#fff8e1,#fff3cd);border-radius:14px;padding:14px;
                 text-align:center;min-width:110px;box-shadow:0 1px 4px rgba(0,0,0,0.1);cursor:pointer;">
                <div style="font-size:38px;">${product.img}</div>
                <div style="font-size:12px;font-weight:600;color:#ff6f00;margin-top:4px;">${escHtml(product.name)}</div>
                <div style="font-size:10px;color:#ff9500;">送你礼物 💝</div>
            </div>
        </div>`;
    msgBox.scrollTop=msgBox.scrollHeight;
    const contact=wechatContacts.find(c=>c.id===currentContactId);
    if(contact){
        contact.history.push({role:'user',content:`[送出礼物：${product.name}，价值¥${product.price}]`});
        save.contacts();
        // 扣款
        const wallet=JSON.parse(localStorage.getItem('wx_wallet')||'{"balance":888.88,"records":[]}');
        wallet.balance=Math.max(0,wallet.balance-product.price);
        wallet.records.unshift({type:'礼物',amount:-product.price,note:`赠送${product.name}`,time:nowTime()});
        localStorage.setItem('wx_wallet',JSON.stringify(wallet));
        // 触发AI回应
        triggerAIReply(contact,getActiveProfile(),msgBox);
    }
}

// ⑫ 名片：选择角色或用户档案
function wxMoreCard() {
    document.getElementById('wx-more-panel').style.display='none';
    const shell=document.getElementById('phone-shell');
    document.getElementById('wx-card-modal')?.remove();
    const modal=document.createElement('div');
    modal.id='wx-card-modal';
    modal.style.cssText=`position:absolute;top:0;left:0;width:100%;height:100%;
        background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:flex-end;`;

    const ap=getActiveProfile();
    const allCards=[
        ...(ap?[{type:'profile',id:ap.id,name:ap.name,avatarBase64:ap.avatarBase64,sub:'我的名片'}]:[]),
        ...wechatContacts.map(c=>({type:'contact',id:c.id,name:c.name,avatarBase64:c.avatarBase64,sub:'联系人'}))
    ];
    modal.innerHTML=`
        <div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;
             padding:20px 16px 30px;animation:wbSlideUp 0.25s ease-out;max-height:60%;overflow-y:auto;">
            <div style="font-size:16px;font-weight:600;text-align:center;margin-bottom:12px;">选择名片</div>
            <div style="background:#fff;border-radius:12px;overflow:hidden;margin-bottom:12px;">
                ${allCards.map(c=>`
                    <div class="card-item" data-id="${c.id}" data-type="${c.type}"
                         style="display:flex;align-items:center;gap:10px;padding:12px 16px;
                         border-bottom:0.5px solid #f2f2f7;cursor:pointer;">
                        <div style="width:40px;height:40px;border-radius:8px;overflow:hidden;flex-shrink:0;">
                            ${c.avatarBase64?`<img src="${c.avatarBase64}" style="width:100%;height:100%;object-fit:cover;">`:
                              `<div style="width:100%;height:100%;background:#07C160;display:flex;align-items:center;justify-content:center;font-size:20px;">👤</div>`}
                        </div>
                        <div>
                            <div style="font-size:14px;font-weight:500;">${escHtml(c.name)}</div>
                            <div style="font-size:11px;color:#8e8e93;">${c.sub}</div>
                        </div>
                    </div>`).join('')}
            </div>
            <button id="card-cancel" style="width:100%;height:44px;background:#fff;border:none;
                border-radius:12px;font-size:15px;color:#ff3b30;cursor:pointer;">取消</button>
        </div>`;
    shell.appendChild(modal);
    modal.querySelector('#card-cancel').addEventListener('click',()=>modal.remove());
    modal.addEventListener('click',e=>{if(e.target===modal)modal.remove();});
    modal.querySelectorAll('.card-item').forEach(item=>{
        item.addEventListener('click',()=>{
            const name=item.querySelector('div div:first-child').textContent;
            const img=item.querySelector('img')?.src||'';
            const msgBox=document.getElementById('wechat-messages');
            const sender=getActiveProfile();
            msgBox.innerHTML+=`
                <div style="display:flex;gap:8px;align-self:flex-end;max-width:82%;flex-direction:row-reverse;margin-bottom:10px;">
                    ${avatarEl(sender?.avatarBase64||'',34,'7px',sender?.name||'我')}
                    <div class="wx-msg-bubble" data-content="[名片] ${escHtml(name)}"
                         style="background:#fff;border-radius:10px;padding:12px 14px;min-width:160px;
                         box-shadow:0 1px 4px rgba(0,0,0,0.1);cursor:pointer;">
                        <div style="font-size:11px;color:#8e8e93;margin-bottom:6px;">个人名片</div>
                        <div style="display:flex;align-items:center;gap:8px;">
                            ${img?`<img src="${img}" style="width:32px;height:32px;border-radius:6px;object-fit:cover;">`:
                              `<div style="width:32px;height:32px;border-radius:6px;background:#07C160;display:flex;align-items:center;justify-content:center;font-size:16px;">👤</div>`}
                            <span style="font-size:14px;font-weight:500;">${escHtml(name)}</span>
                        </div>
                    </div>
                </div>`;
            msgBox.scrollTop=msgBox.scrollHeight;
            modal.remove();
        });
    });
}

// ─── 6. 编辑消息 → 独立小页面（含格式转换）─────────────
function showEditMessagePage(originalContent, bubble) {
    const shell=document.getElementById('phone-shell');
    const page=document.createElement('div');
    page.style.cssText=`position:absolute;top:0;left:0;width:100%;height:100%;
        background:#f2f2f7;z-index:3000;display:flex;flex-direction:column;animation:slideInRight 0.25s ease-out;`;

    let selectedFormat='text';
    const formats=[
        {id:'text',  label:'文字',  icon:'💬'},
        {id:'voice', label:'语音',  icon:'🎵'},
        {id:'location',label:'定位',icon:'📍'},
        {id:'image', label:'图片',  icon:'🖼️'},
    ];

    page.innerHTML=`
        <div class="app-nav" style="background:#fff;border-bottom:0.5px solid #e1e1e1;">
            <button id="ep-cancel" style="background:none;border:none;color:#07C160;font-size:16px;cursor:pointer;">取消</button>
            <div style="font-size:15px;font-weight:600;">编辑消息</div>
            <button id="ep-save" style="background:none;border:none;color:#07C160;font-size:14px;font-weight:600;cursor:pointer;">完成</button>
        </div>
        <!-- 格式选择 -->
        <div style="background:#fff;border-bottom:0.5px solid #f2f2f7;padding:12px 16px;flex-shrink:0;">
            <div style="font-size:12px;color:#6d6d72;margin-bottom:8px;">转换为格式</div>
            <div style="display:flex;gap:8px;">
                ${formats.map(f=>`
                    <div class="fmt-btn" data-fmt="${f.id}"
                         style="flex:1;padding:8px 4px;border-radius:8px;text-align:center;cursor:pointer;
                         background:${f.id==='text'?'#07C160':'#f2f2f7'};color:${f.id==='text'?'#fff':'#555'};">
                        <div style="font-size:18px;">${f.icon}</div>
                        <div style="font-size:11px;margin-top:2px;">${f.label}</div>
                    </div>`).join('')}
            </div>
        </div>
        <!-- 编辑区 -->
        <div style="flex:1;padding:16px;overflow-y:auto;">
            <div style="background:#fff;border-radius:12px;padding:14px;">
                <div style="font-size:12px;color:#8e8e93;margin-bottom:8px;">编辑内容</div>
                <textarea id="ep-textarea" style="width:100%;min-height:120px;border:none;outline:none;
                    font-size:15px;color:#111;line-height:1.6;resize:none;background:transparent;"
                    >${escHtml(originalContent)}</textarea>
            </div>
        </div>`;
    shell.appendChild(page);

    // 格式切换
    page.querySelectorAll('.fmt-btn').forEach(btn=>{
        btn.addEventListener('click',()=>{
            page.querySelectorAll('.fmt-btn').forEach(b=>{b.style.background='#f2f2f7';b.style.color='#555';});
            btn.style.background='#07C160'; btn.style.color='#fff';
            selectedFormat=btn.dataset.fmt;
        });
    });

    page.querySelector('#ep-cancel').addEventListener('click',()=>page.remove());
    page.querySelector('#ep-save').addEventListener('click',()=>{
        const newText=page.querySelector('#ep-textarea').value.trim();
        if(!newText){page.remove();return;}
        const msgBox=document.getElementById('wechat-messages');
        const ap=getActiveProfile();
        const contact=wechatContacts.find(c=>c.id===currentContactId);

        // 先移除原气泡
        bubble?.closest('div[style*="margin-bottom"]')?.remove();

        // 按格式重新渲染
        if(selectedFormat==='text'){
            msgBox.innerHTML+=`<div style="display:flex;gap:8px;align-self:flex-end;max-width:82%;flex-direction:row-reverse;margin-bottom:10px;">
                ${avatarEl(ap?.avatarBase64||'',34,'7px',ap?.name||'我')}
                <div class="wx-msg-bubble" data-content="${escHtml(newText)}"
                     style="background:#95ec69;padding:9px 13px;border-radius:14px 3px 14px 14px;font-size:14px;color:#111;cursor:pointer;">${escHtml(newText)}</div></div>`;
        }else if(selectedFormat==='voice'){
            const dur=Math.max(1,Math.ceil(newText.length/5));
            const bid=`vb_${Date.now()}`;
            msgBox.innerHTML+=`<div style="display:flex;gap:8px;align-self:flex-end;max-width:82%;flex-direction:row-reverse;margin-bottom:10px;">
                ${avatarEl(ap?.avatarBase64||'',34,'7px',ap?.name||'我')}
                <div class="wx-msg-bubble" data-content="${escHtml(newText)}"
                     style="background:#95ec69;padding:9px 16px;border-radius:14px 3px 14px 14px;display:flex;flex-direction:column;gap:6px;cursor:pointer;">
                    <div style="display:flex;align-items:center;gap:8px;"><span style="font-size:16px;">🎵</span>
                        <div style="height:18px;display:flex;align-items:center;gap:2px;">${[6,10,14,10,6].map(h=>`<div style="width:3px;height:${h}px;background:#333;border-radius:2px;"></div>`).join('')}</div>
                        <span style="font-size:12px;color:#555;">${dur}"</span></div>
                    <div id="vbt_${bid}" style="display:none;font-size:13px;color:#555;border-top:0.5px solid rgba(0,0,0,0.1);padding-top:6px;">${escHtml(newText)}</div>
                </div></div>`;
            setTimeout(()=>{
                const el=msgBox.querySelector(`[data-content="${CSS.escape?CSS.escape(newText):newText}"]`);
                el?.addEventListener('click',()=>{ const t=document.getElementById(`vbt_${bid}`); if(t) t.style.display=t.style.display==='none'?'block':'none'; });
            },50);
        }else if(selectedFormat==='location'){
            msgBox.innerHTML+=`<div style="display:flex;gap:8px;align-self:flex-end;max-width:82%;flex-direction:row-reverse;margin-bottom:10px;">
                ${avatarEl(ap?.avatarBase64||'',34,'7px',ap?.name||'我')}
                <div class="wx-msg-bubble" data-content="[位置] ${escHtml(newText)}"
                     style="background:#95ec69;padding:10px 14px;border-radius:14px 3px 14px 14px;min-width:140px;cursor:pointer;">
                    <div style="font-size:13px;font-weight:600;color:#111;">📍 ${escHtml(newText)}</div>
                    <div style="font-size:11px;color:#555;margin-top:2px;">分享了位置</div>
                </div></div>`;
        }else if(selectedFormat==='image'){
            // 5. 图片格式：点开显示描述文字
            const imgId=`img_${Date.now()}`;
            msgBox.innerHTML+=`<div style="display:flex;gap:8px;align-self:flex-end;max-width:82%;flex-direction:row-reverse;margin-bottom:10px;">
                ${avatarEl(ap?.avatarBase64||'',34,'7px',ap?.name||'我')}
                <div class="wx-msg-bubble" data-content="[图片] ${escHtml(newText)}"
                     id="${imgId}" style="background:#95ec69;border-radius:14px 3px 14px 14px;overflow:hidden;cursor:pointer;max-width:160px;">
                    <div style="background:rgba(0,0,0,0.08);padding:30px 20px;text-align:center;font-size:24px;">🖼️</div>
                    <div id="${imgId}_desc" style="display:none;padding:8px 10px;font-size:12px;color:#333;line-height:1.5;">${escHtml(newText)}</div>
                </div></div>`;
            setTimeout(()=>{
                document.getElementById(imgId)?.addEventListener('click',()=>{
                    const d=document.getElementById(`${imgId}_desc`);
                    if(d) d.style.display=d.style.display==='none'?'block':'none';
                });
            },50);
        }
        msgBox.scrollTop=msgBox.scrollHeight;
        // 更新历史
        if(contact){
            const idx=contact.history.findIndex(h=>h.content===originalContent);
            if(idx>=0) contact.history[idx].content=newText;
            save.contacts();
        }
        page.remove();
        showMobileToast('✅ 消息已更新');
    });
}

// ─── 5. 日历 App（全局函数供日程功能调用）─────────────
let calendarSchedules=JSON.parse(localStorage.getItem('wx_schedules')||'[]');
function saveSchedules(){ localStorage.setItem('wx_schedules',JSON.stringify(calendarSchedules)); }

function openCalendarApp() {
    const shell=document.getElementById('phone-shell');
    const page=document.createElement('div');
    page.id='wx-calendar-page';
    page.style.cssText=`position:absolute;top:0;left:0;width:100%;height:100%;
        background:#f2f2f7;z-index:2000;display:flex;flex-direction:column;animation:slideInRight 0.25s ease-out;`;
    document.getElementById('wx-calendar-page')?.remove();
    const now=new Date();
    const year=now.getFullYear(),month=now.getMonth(),today=now.getDate();
    const firstDay=new Date(year,month,1).getDay();
    const daysInMonth=new Date(year,month+1,0).getDate();
    const monthNames=['一月','二月','三月','四月','五月','六月','七月','八月','九月','十月','十一月','十二月'];
    const cells=[];
    for(let i=0;i<firstDay;i++) cells.push('<div></div>');
    for(let d=1;d<=daysInMonth;d++){
        const dateStr=`${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
        const hasEvent=calendarSchedules.some(s=>s.date===dateStr);
        const isToday=d===today;
        cells.push(`<div class="cal-cell" data-date="${dateStr}"
            style="aspect-ratio:1;display:flex;flex-direction:column;align-items:center;justify-content:center;
            cursor:pointer;border-radius:50%;${isToday?'background:#07C160;color:#fff;font-weight:700;':''}">
            <span style="font-size:14px;">${d}</span>
            ${hasEvent?`<div style="width:4px;height:4px;border-radius:50%;background:${isToday?'#fff':'#07C160'};margin-top:2px;"></div>`:''}
        </div>`);
    }
    const scheduleHtml=calendarSchedules.length
        ? calendarSchedules.slice(0,10).map(s=>`
            <div style="background:#fff;border-radius:10px;padding:12px 14px;margin-bottom:8px;display:flex;gap:10px;align-items:flex-start;">
                <div style="width:4px;border-radius:2px;background:#07C160;align-self:stretch;flex-shrink:0;"></div>
                <div style="flex:1;">
                    <div style="font-size:13px;color:#8e8e93;">${s.date||''}</div>
                    <div style="font-size:14px;color:#111;margin-top:2px;">${escHtml(s.title)}</div>
                    ${s.detail?`<div style="font-size:12px;color:#555;margin-top:4px;line-height:1.4;">${escHtml(s.detail)}</div>`:''}
                </div>
                <button class="sch-del" data-id="${s.id}" style="background:none;border:none;color:#ff3b30;font-size:14px;cursor:pointer;flex-shrink:0;">🗑</button>
            </div>`).join('')
        : '<div style="text-align:center;padding:20px;font-size:13px;color:#8e8e93;">暂无日程</div>';
    page.innerHTML=`
        <div class="app-nav" style="background:#fff;border-bottom:0.5px solid #e1e1e1;">
            <button id="cal-back-btn" style="background:none;border:none;color:#07C160;font-size:16px;cursor:pointer;">‹ 返回</button>
            <div style="font-size:15px;font-weight:600;">${year}年${monthNames[month]}</div>
            <div style="width:45px;"></div>
        </div>
        <!-- 日历网格 -->
        <div style="background:#fff;padding:12px;border-bottom:0.5px solid #f2f2f7;flex-shrink:0;">
            <div style="display:grid;grid-template-columns:repeat(7,1fr);text-align:center;margin-bottom:8px;">
                ${['日','一','二','三','四','五','六'].map(d=>`<div style="font-size:12px;color:#8e8e93;padding:4px 0;">${d}</div>`).join('')}
            </div>
            <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:2px;">${cells.join('')}</div>
        </div>
        <!-- 日程列表 -->
        <div style="flex:1;overflow-y:auto;padding:12px 16px;">
            <div style="font-size:13px;font-weight:600;color:#333;margin-bottom:10px;">📅 全部日程</div>
            <div id="schedule-list">${scheduleHtml}</div>
        </div>`;
    shell.appendChild(page);
    // 1. 返回按钮修复
    page.querySelector('#cal-back-btn').addEventListener('click',()=>page.remove());
    page.querySelectorAll('.cal-cell').forEach(cell=>{
        cell.addEventListener('click',()=>{
            const ds=cell.dataset.date;
            const evts=calendarSchedules.filter(s=>s.date===ds);
            // 弹出：显示当天已有日程 + 添加新日程
            const sub=document.createElement('div');
            sub.style.cssText=`position:absolute;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:flex-end;`;
            sub.innerHTML=`
                <div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;padding:20px 16px 30px;animation:wbSlideUp 0.25s ease-out;">
                    <div style="font-size:15px;font-weight:600;text-align:center;margin-bottom:12px;">${ds}</div>
                    ${evts.length?`<div style="background:#fff;border-radius:10px;padding:10px 14px;margin-bottom:12px;">${evts.map(e=>`<div style="font-size:13px;color:#333;padding:4px 0;border-bottom:0.5px solid #f5f5f5;">📅 ${escHtml(e.title)}</div>`).join('')}</div>`:'<div style="font-size:12px;color:#8e8e93;text-align:center;margin-bottom:12px;">暂无日程</div>'}
                    <div style="background:#fff;border-radius:10px;padding:12px 14px;margin-bottom:12px;">
                        <div style="font-size:12px;color:#6d6d72;margin-bottom:6px;">添加日程</div>
                        <input id="cal-new-title" type="text" placeholder="日程标题" style="width:100%;border:none;outline:none;font-size:14px;color:#111;margin-bottom:8px;">
                        <input id="cal-new-detail" type="text" placeholder="详细说明（可选）" style="width:100%;border:none;outline:none;font-size:13px;color:#666;">
                    </div>
                    <div style="display:flex;gap:8px;">
                        <button onclick="this.closest('div').parentElement.remove()" style="flex:1;height:44px;background:#fff;border:none;border-radius:10px;font-size:14px;color:#ff3b30;cursor:pointer;">取消</button>
                        <button id="cal-add-btn" style="flex:1;height:44px;background:#07C160;border:none;border-radius:10px;font-size:14px;color:#fff;cursor:pointer;font-weight:600;">添加</button>
                    </div>
                </div>`;
            shell.appendChild(sub);
            sub.querySelector('#cal-add-btn').addEventListener('click',()=>{
                const title=sub.querySelector('#cal-new-title').value.trim();
                if(!title){showMobileToast('⚠️ 请输入日程标题');return;}
                const detail=sub.querySelector('#cal-new-detail').value.trim();
                calendarSchedules.unshift({id:`sch_${Date.now()}`,title,detail,date:ds});
                saveSchedules(); sub.remove(); page.remove(); openCalendarApp();
                showMobileToast(`📅 日程已添加`);
            });
            sub.addEventListener('click',e=>{if(e.target===sub)sub.remove();});
        });
    });
    page.querySelectorAll('.sch-del').forEach(btn=>{
        btn.addEventListener('click',()=>{
            calendarSchedules=calendarSchedules.filter(s=>s.id!==btn.dataset.id);
            saveSchedules(); page.remove(); openCalendarApp();
        });
    });
}

// 加入日程（从长按菜单调用）
async function addToSchedule(content) {
    try{
        const now=new Date();
        const dateStr=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
        const raw=await callAI({
            systemPrompt:'你是日程助手，只输出JSON。',
            messages:[{role:'user',content:`把以下聊天内容整理成日程：「${content}」\n返回JSON：{"title":"日程标题","detail":"简要说明","date":"${dateStr}"}`}]
        });
        const s=parseAiJson(raw);
        calendarSchedules.unshift({id:`sch_${Date.now()}`,title:s.title||content.slice(0,30),detail:s.detail||'',date:s.date||dateStr});
        saveSchedules();
        showMobileToast(`📅 已加入日程：${s.title||content.slice(0,20)}`);
    }catch(e){ showMobileToast('❌ 日程创建失败'); }
}

// ─── 7. 日记功能 ────────────────────────────────────────
let diaryList=JSON.parse(localStorage.getItem('wx_diary')||'[]');
function saveDiaryList(){ localStorage.setItem('wx_diary',JSON.stringify(diaryList)); }

function wxMoreDiary() {
    document.getElementById('wx-more-panel').style.display='none';
    showDiaryPage();
}

function showDiaryPage(forceRegen) {
    const shell=document.getElementById('phone-shell');
    document.getElementById('wx-diary-page')?.remove();
    const contact=wechatContacts.find(c=>c.id===currentContactId);
    const ap=getActiveProfile();
    const page=document.createElement('div');
    page.id='wx-diary-page';
    page.style.cssText=`position:absolute;top:0;left:0;width:100%;height:100%;
        background:#fff9f0;z-index:2000;display:flex;flex-direction:column;animation:slideInRight 0.25s ease-out;`;
    const now=new Date();
    const dateStr=now.toLocaleDateString('zh-CN',{year:'numeric',month:'long',day:'numeric',weekday:'long'});

    // 找今天的日记
    const todayKey=now.toISOString().slice(0,10);
    const existingDiary=diaryList.find(d=>d.date===todayKey);

    page.innerHTML=`
        <div class="app-nav" style="background:#fff9f0;border-bottom:0.5px solid #ffe0b2;">
            <button id="diary-back" style="background:none;border:none;color:#ff8200;font-size:16px;cursor:pointer;">‹ 返回</button>
            <div style="font-size:15px;font-weight:600;color:#e65100;">📔 ${escHtml(contact?.name||'角色')}的日记</div>
            <button id="diary-regen" style="background:none;border:none;color:#ff8200;font-size:13px;cursor:pointer;font-weight:600;">🔄 重新生成</button>
        </div>
        <div style="flex:1;overflow-y:auto;padding:20px 20px 30px;">
            <div style="font-size:13px;color:#ff8200;margin-bottom:16px;text-align:center;">${dateStr}</div>
            <div id="diary-content" style="font-size:15px;color:#3e2723;line-height:2;white-space:pre-wrap;min-height:200px;">
                ${existingDiary&&!forceRegen?escHtml(existingDiary.content):'<span style="color:#bbb;font-style:italic;">正在生成今日日记…</span>'}
            </div>
        </div>`;
    shell.appendChild(page);
    page.querySelector('#diary-back').addEventListener('click',()=>page.remove());
    page.querySelector('#diary-regen').addEventListener('click',()=>{ page.remove(); showDiaryPage(true); });

    if(!existingDiary || forceRegen) {
        const history=(contact?.history||[]).slice(-20);
        const histCtx=history.map(m=>`${m.role==='user'?ap?.name||'我':contact?.name||'对方'}：${m.content}`).join('\n');
        callAI({
            systemPrompt:`你是「${contact?.name||'角色'}」，${contact?.systemPrompt||''}。用第一人称写今日日记。文字真实有情感，符合角色人设，字数300-500字。`,
            messages:[{role:'user',content:`今天和用户「${ap?.name||'朋友'}」的聊天记录：\n${histCtx||'（无聊天记录）'}\n${worldBookContext()}\n\n请以「${contact?.name||'角色'}」的身份写今天的日记。日期：${dateStr}`}]
        }).then(raw=>{
            const el=page.querySelector('#diary-content');
            if(el) el.innerHTML=escHtml(raw).replace(/\n/g,'<br>');
            // 保存
            diaryList=diaryList.filter(d=>d.date!==todayKey);
            diaryList.unshift({id:`d_${Date.now()}`,date:todayKey,content:raw});
            if(diaryList.length>30) diaryList=diaryList.slice(0,30);
            saveDiaryList();
        }).catch(e=>{ const el=page.querySelector('#diary-content'); if(el) el.textContent='❌ 生成失败'; });
    }
}

// ─── 8. 行程功能 ─────────────────────────────────────────
function wxMoreTrip() {
    document.getElementById('wx-more-panel').style.display='none';
    showTripPage();
}

function showTripPage() {
    const shell=document.getElementById('phone-shell');
    document.getElementById('wx-trip-page')?.remove();
    const contact=wechatContacts.find(c=>c.id===currentContactId);
    if(!contact){ showMobileToast('⚠️ 请先选择角色'); return; }
    const ap=getActiveProfile();

    // 缓存key
    const cacheKey=`wx_trip_${contact.id}`;
    const cached=localStorage.getItem(cacheKey);

    const page=document.createElement('div');
    page.id='wx-trip-page';
    page.style.cssText=`position:absolute;top:0;left:0;width:100%;height:100%;
        background:#f2f2f7;z-index:2000;display:flex;flex-direction:column;animation:slideInRight 0.25s ease-out;`;
    page.innerHTML=`
        <div class="app-nav" style="background:#fff;border-bottom:0.5px solid #e1e1e1;">
            <button id="trip-back" style="background:none;border:none;color:#07C160;font-size:16px;cursor:pointer;">‹ 返回</button>
            <div style="font-size:15px;font-weight:600;">✈️ ${escHtml(contact.name)} 的行程</div>
            <button id="trip-regen" style="background:none;border:none;color:#07C160;font-size:13px;font-weight:600;cursor:pointer;">🔄 重新生成</button>
        </div>
        <div id="trip-content" style="flex:1;overflow-y:auto;padding:12px 16px;">
            ${cached ? '' : '<div style="text-align:center;padding:30px;color:#8e8e93;font-size:13px;">⏳ 正在生成行程…</div>'}
        </div>`;
    shell.appendChild(page);
    page.querySelector('#trip-back').addEventListener('click',()=>page.remove());

    const renderDays=(days)=>{
        const tc=page.querySelector('#trip-content');
        const now=new Date(); const today=now.toISOString().slice(0,10);
        tc.innerHTML=days.map(d=>{
            const isPast=d.date<today;
            const isToday=d.date===today;
            const loc=d.location?` · ${d.location}`:'';
            return `<div style="margin-bottom:14px;">
                <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">
                    <div style="font-size:12px;color:${isToday?'#07C160':isPast?'#bbb':'#555'};font-weight:${isToday?'700':'500'};">
                        ${isToday?'📍 今天  ':''}<strong>${d.date}</strong> ${d.day||''}${loc}
                    </div>
                </div>
                <div style="background:#fff;border-radius:10px;overflow:hidden;">
                    ${(d.items||[]).map(item=>`
                        <div style="padding:10px 14px;border-bottom:0.5px solid #f9f9f9;font-size:13px;
                             color:${isPast?'#bbb':'#333'};line-height:1.5;">${escHtml(item)}</div>`).join('')}
                </div>
            </div>`;
        }).join('');
    };

    if(cached){
        try{ renderDays(JSON.parse(cached)); }catch(_){}
    }

    const genTrip=async()=>{
        const tc=page.querySelector('#trip-content');
        tc.innerHTML='<div style="text-align:center;padding:30px;color:#8e8e93;font-size:13px;">⏳ 正在生成行程…</div>';
        const now=new Date(); const today=now.toISOString().slice(0,10);
        // 计算日期范围：前5天 + 今天 + 后15天 = 21天
        const dates=[];
        for(let i=-5;i<=15;i++){
            const d=new Date(now); d.setDate(d.getDate()+i);
            dates.push(d.toISOString().slice(0,10));
        }
        const dayNames=['星期日','星期一','星期二','星期三','星期四','星期五','星期六'];
        const history=(contact.history||[]).slice(-10).map(m=>`${m.role==='user'?ap?.name||'我':contact.name}：${m.content}`).join('\n');
        try{
            const raw=await callAI({
                systemPrompt:'你是明星行程规划师，只输出JSON，不输出任何解释。',
                messages:[{role:'user',content:
`角色：${contact.name}，${contact.systemPrompt||'明星艺人'}
${worldBookContext()}
近期聊天：${history||'无'}
今天：${today}

为${contact.name}生成21天行程（${dates[0]} 至 ${dates[dates.length-1]}）。
行程要符合真实明星规律，包括：官宣代言、综艺录制、剧组拍摄、品牌活动、采访、航班（含航班号）、演唱会、见面会、直播等。
每天要有地点（城市），跨城市要写航班信息。
参考风格：
2026-06-05 星期五 上海 — 上午11:00：官宣代言；下午：品牌直播一小时
2026-06-06 星期六 上海→巴黎（AF111）— 巴黎时装周高定秀
2026-06-12 星期五 北京→横店（CZ3102）— 进组
2026-06-15 星期一 横店 — 《xxx》正式开机，上午开机仪式，下午拍摄

只返回JSON数组（21条）：
[{"date":"2026-06-01","day":"星期X","location":"城市","items":["上午10:00：xxx","下午：xxx"]}]`
                }]
            });
            const days=parseAiJson(raw);
            renderDays(days);
            localStorage.setItem(cacheKey,JSON.stringify(days));
        }catch(e){
            tc.innerHTML=`<div style="text-align:center;padding:30px;color:#ff3b30;font-size:13px;">❌ ${escHtml(e.message)}</div>`;
        }
    };

    page.querySelector('#trip-regen').addEventListener('click',genTrip);
    if(!cached) genTrip();
}

// ─── 9. 手机功能（角色手机） ──────────────────────────────
function wxMorePhone() {
    document.getElementById('wx-more-panel').style.display='none';
    showCharPhone();
}


function showCharPhone() {
    const shell=document.getElementById('phone-shell');
    document.getElementById('wx-char-phone')?.remove();
    const contact=wechatContacts.find(c=>c.id===currentContactId);
    if(!contact){showMobileToast('⚠️ 请先选择角色');return;}
    const persona=`${contact.name}，${contact.systemPrompt||''}`;
    const tabs=[{id:'chats',icon:'💬',label:'聊天'},{id:'search',icon:'🔍',label:'搜索'},{id:'cart',icon:'🛒',label:'购物车'},{id:'inbox',icon:'📬',label:'提问箱'}];
    const page=document.createElement('div');
    page.id='wx-char-phone';
    page.style.cssText='position:absolute;top:0;left:0;width:100%;height:100%;background:#000;z-index:2000;display:flex;flex-direction:column;animation:slideInRight 0.25s ease-out;';
    page.innerHTML=`<div style="background:#1a1a1a;padding:12px 16px 8px;flex-shrink:0;"><div style="display:flex;justify-content:space-between;align-items:center;"><button onclick="document.getElementById('wx-char-phone').remove()" style="background:none;border:none;color:#aaa;font-size:16px;cursor:pointer;">‹</button><div style="font-size:13px;color:#aaa;">📱 ${escHtml(contact.name)} 的手机</div><button id="cp-regen" style="background:none;border:none;color:#07C160;font-size:12px;cursor:pointer;font-weight:600;">🔄</button></div></div><div id="cp-content" style="flex:1;overflow-y:auto;background:#fff;"></div><div style="display:flex;background:#1a1a1a;border-top:0.5px solid #333;flex-shrink:0;">${tabs.map(t=>`<div class="cp-tab" data-tab="${t.id}" style="flex:1;padding:10px 0;text-align:center;cursor:pointer;color:#888;"><div style="font-size:20px;">${t.icon}</div><div style="font-size:10px;margin-top:2px;">${t.label}</div></div>`).join('')}</div>`;
    shell.appendChild(page);
    let currentTab='chats';
    const ck=(tab)=>`wx_phone_${contact.id}_${tab}`;
    const loadTab=(tabId,force=false)=>{
        page.querySelectorAll('.cp-tab').forEach(t=>{t.style.color=t.dataset.tab===tabId?'#fff':'#888';});
        const content=page.querySelector('#cp-content');
        const cached=localStorage.getItem(ck(tabId));
        if(cached&&!force){try{const pd=JSON.parse(cached);if(tabId==='chats')pd.forEach(c=>{delete c._msgs;delete c._loading;});renderPhoneTab(tabId,pd,content,contact);return;}catch(_){}}
        content.innerHTML='<div style="text-align:center;padding:40px;color:#8e8e93;font-size:13px;">⏳ 生成中…</div>';
        const wbCtx=worldBookContext();
        const prompts={
            chats:`角色：${persona}\n${wbCtx}\n\n生成${contact.name}微信聊天列表5条（符合人设和世界观）。\n只返回JSON：[{"name":"联系人","preview":"最新消息","time":"时间","avatar":"emoji"}]`,
            search:`角色：${persona}\n${wbCtx}\n\n生成${contact.name}手机搜索历史10条（符合人设，涵盖工作/生活/八卦）。\n只返回JSON：[{"keyword":"搜索词","time":"时间描述"}]`,
            cart:`角色：${persona}\n${wbCtx}\n\n生成${contact.name}购物车8件商品（符合人设，含日常/奢侈品/爱好）。\n只返回JSON：[{"name":"商品名","price":128,"shop":"店铺","emoji":"emoji","status":"待付款/已收藏"}]`,
            inbox:`角色：${persona}\n${wbCtx}\n\n生成粉丝向${contact.name}提的8个问题和角色口语化回复。\n只返回JSON：[{"q":"问题","a":"回复"}]`
        };
        callAI({systemPrompt:'你是角色手机模拟器，只输出JSON，不输出任何解释。',messages:[{role:'user',content:prompts[tabId]}]})
        .then(raw=>{const data=parseAiJson(raw);localStorage.setItem(ck(tabId),JSON.stringify(data));renderPhoneTab(tabId,data,content,contact);})
        .catch(e=>{content.innerHTML=`<div style="padding:20px;color:#ff3b30;">❌ ${escHtml(e.message)}</div>`;});
    };
    page.querySelectorAll('.cp-tab').forEach(tab=>{tab.addEventListener('click',()=>{currentTab=tab.dataset.tab;loadTab(currentTab);});});
    page.querySelector('#cp-regen').addEventListener('click',()=>loadTab(currentTab,true));
    loadTab('chats');
}

function renderPhoneTab(tabId,data,content,contact){
    if(tabId==='chats'){
        const colors=['#f44336','#e91e63','#9c27b0','#3f51b5','#009688','#ff9800','#795548','#607d8b'];
    const renderChatList=()=>{
        content.innerHTML=`<div style="background:#ededed;min-height:100%;">
            <div style="background:#d1d1d1;padding:8px 12px;font-size:12px;color:#666;text-align:center;">${contact.name} 的微信</div>
            ${data.map((c,i)=>`
                <div class="phone-chat-item" data-idx="${i}" style="display:flex;align-items:center;gap:10px;padding:12px 14px;background:#fff;border-bottom:0.5px solid #e0e0e0;cursor:pointer;position:relative;">
                    <div style="width:44px;height:44px;border-radius:8px;background:${colors[i%colors.length]};display:flex;align-items:center;justify-content:center;font-size:22px;flex-shrink:0;">${c.avatar||'👤'}</div>
                    <div style="flex:1;min-width:0;">
                        <div style="font-size:14px;font-weight:500;color:#111;">${escHtml(c.name)}</div>
                        <div style="font-size:12px;color:#8e8e93;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escHtml(c.preview)}</div>
                    </div>
                    <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;flex-shrink:0;">
                        <span style="font-size:11px;color:#bbb;">${c.time||''}</span>
                        ${c._loading?'<span style="font-size:10px;color:#8e8e93;">生成中…</span>':
                          c._msgs?.length?'<span style="font-size:10px;color:#07C160;">●</span>':''}
                    </div>
                </div>`).join('')}
        </div>`;
        content.querySelectorAll('.phone-chat-item').forEach(item=>{
            item.addEventListener('click',()=>{
                const idx=parseInt(item.dataset.idx);
                const chatData=data[idx];
                openPhoneChatDetail(chatData, contact, colors[idx%colors.length], content, renderChatList, data, idx);
            });
        });
    };

    // 预生成所有聊天对话（后台并行）
    const pregenAll=async()=>{
        const wbCtx=worldBookContext();
        await Promise.allSettled(data.map(async(c,i)=>{
            if(c._msgs) return; // 已有缓存
            data[i]._loading=true;
            renderChatList();
            try{
                const raw=await callAI({
                    systemPrompt:'你是角色手机模拟器，只输出JSON，不输出任何解释。',
                    messages:[{role:'user',content:
`角色：${contact.name}，${contact.systemPrompt||''}
${wbCtx}

生成${contact.name}和「${c.name}」的聊天记录，3-5条，交替对话，符合双方身份和真实聊天习惯。
风格要求：口语化，有情绪，像真实的微信聊天，不要太正式，可以有表情、语气词、不完整句。
角色是${contact.name}，另一方是${c.name}（身份：${c.preview||'好友'}）。
只返回JSON：[{"sender":"${contact.name}或${c.name}","text":"消息内容"}]`
                    }]
                });
                data[i]._msgs=parseAiJson(raw);
            }catch(_){
                data[i]._msgs=[{sender:c.name,text:'你好'},{sender:contact.name,text:'嗯'}];
            }
            data[i]._loading=false;
            renderChatList();
        }));
    };

    renderChatList();
    pregenAll();
        renderChatList();
    }else if(tabId==='search'){
        let detail=null;
        const show=()=>{
            if(detail){
                content.innerHTML=`<div style="background:#f5f5f5;"><div style="display:flex;align-items:center;gap:8px;padding:10px 12px;background:#f5f5f5;border-bottom:0.5px solid #e0e0e0;"><button id="sb-back" style="background:none;border:none;font-size:16px;cursor:pointer;color:#333;flex-shrink:0;">‹</button><div style="flex:1;background:#fff;border-radius:16px;padding:6px 14px;font-size:13px;color:#333;">🔍 ${escHtml(detail)}</div></div><div id="sd-result" style="padding:0;"><div style="text-align:center;padding:20px;color:#8e8e93;font-size:13px;">搜索中…</div></div></div>`;
                content.querySelector('#sb-back').addEventListener('click',()=>{detail=null;show();});
                callAI({systemPrompt:'你是搜索引擎，根据关键词返回搜索结果。只输出JSON。',messages:[{role:'user',content:`搜索关键词：「${detail}」\n${worldBookContext()}\n\n返回3-5条搜索结果（新闻/百科/社媒）。\n只返回JSON：[{"title":"标题","source":"来源","snippet":"摘要50字内"}]`}]})
                .then(r=>{const res=parseAiJson(r);const el=content.querySelector('#sd-result');if(el)el.innerHTML=res.map(item=>`<div style="background:#fff;padding:12px 14px;border-bottom:0.5px solid #f5f5f5;"><div style="font-size:14px;color:#1a0dab;font-weight:500;margin-bottom:4px;">${escHtml(item.title)}</div><div style="font-size:11px;color:#006621;margin-bottom:4px;">${escHtml(item.source||'')}</div><div style="font-size:12px;color:#545454;line-height:1.4;">${escHtml(item.snippet||'')}</div></div>`).join('');}).catch(()=>{});
            }else{
                content.innerHTML=`<div style="padding:10px 14px;background:#f5f5f5;border-bottom:0.5px solid #e0e0e0;"><div style="font-size:12px;color:#8e8e93;">最近搜索</div></div>${data.map(s=>`<div class="si" data-kw="${escHtml(s.keyword)}" style="display:flex;align-items:center;padding:12px 16px;border-bottom:0.5px solid #f5f5f5;cursor:pointer;background:#fff;"><span style="font-size:16px;margin-right:10px;color:#8e8e93;">🔍</span><span style="flex:1;font-size:14px;color:#111;">${escHtml(s.keyword)}</span><span style="font-size:11px;color:#bbb;">${s.time||''}</span></div>`).join('')}`;
                content.querySelectorAll('.si').forEach(item=>{item.addEventListener('click',()=>{detail=item.dataset.kw;show();});});
            }
        };
        show();
    }else if(tabId==='cart'){
        content.innerHTML=`<div style="padding:10px 14px;background:#fff;border-bottom:0.5px solid #f5f5f5;"><div style="font-size:15px;font-weight:600;color:#e4393c;">🛒 购物车</div></div>${data.map(item=>`<div style="background:#fff;margin-bottom:8px;padding:12px 14px;display:flex;gap:10px;align-items:center;"><div style="width:56px;height:56px;background:#f5f5f5;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:28px;flex-shrink:0;">${item.emoji||'📦'}</div><div style="flex:1;min-width:0;"><div style="font-size:13px;color:#111;font-weight:500;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${escHtml(item.name)}</div><div style="font-size:11px;color:#8e8e93;margin-top:2px;">${escHtml(item.shop||'')}</div><div style="font-size:15px;color:#e4393c;font-weight:700;margin-top:4px;">¥${item.price||0}</div></div><div style="background:${item.status==='待付款'?'#e4393c':'#f5f5f5'};color:${item.status==='待付款'?'#fff':'#666'};font-size:11px;padding:4px 8px;border-radius:4px;flex-shrink:0;">${escHtml(item.status||'待付款')}</div></div>`).join('')}`;
    }else if(tabId==='inbox'){
        content.innerHTML=`<div style="background:linear-gradient(135deg,#667eea,#764ba2);padding:16px;text-align:center;"><div style="font-size:16px;font-weight:700;color:#fff;">${escHtml(contact.name)}的提问箱</div><div style="font-size:12px;color:rgba(255,255,255,0.7);margin-top:4px;">匿名提问 · ${data.length}条</div></div><div style="padding:12px;">${data.map(item=>`<div style="background:#fff;border-radius:12px;padding:14px;margin-bottom:10px;box-shadow:0 2px 8px rgba(0,0,0,0.06);"><div style="display:flex;gap:8px;margin-bottom:8px;"><div style="width:28px;height:28px;border-radius:50%;background:#f3e5f5;display:flex;align-items:center;justify-content:center;font-size:14px;flex-shrink:0;">❓</div><div style="font-size:13px;color:#444;line-height:1.5;flex:1;">${escHtml(item.q)}</div></div><div style="background:#f8f4ff;border-radius:8px;padding:10px 12px;display:flex;gap:8px;"><div style="width:28px;height:28px;border-radius:50%;overflow:hidden;flex-shrink:0;">${contact.avatarBase64?`<img src="${contact.avatarBase64}" style="width:100%;height:100%;object-fit:cover;">`:`<div style="width:100%;height:100%;background:#7c4dff;display:flex;align-items:center;justify-content:center;font-size:14px;">${contact.avatar||'💬'}</div>`}</div><div style="font-size:13px;color:#333;line-height:1.5;flex:1;">${escHtml(item.a)}</div></div></div>`).join('')}</div>`;
    }
}
// 3. 手机聊天详情页（使用预生成数据，角色在右，其他人在左）
function openPhoneChatDetail(chatData, charContact, avatarColor, content, backFn, allData, idx) {
    const msgs = chatData._msgs;

    // 如果还在生成中
    if(chatData._loading || !msgs){
        content.innerHTML=`
            <div style="background:#d1d1d1;padding:8px 12px;display:flex;align-items:center;gap:8px;">
                <button id="pchat-back" style="background:none;border:none;color:#333;font-size:16px;cursor:pointer;">‹</button>
                <div style="font-size:13px;font-weight:500;flex:1;text-align:center;">${escHtml(chatData.name)}</div>
                <div style="width:20px;"></div>
            </div>
            <div style="flex:1;display:flex;align-items:center;justify-content:center;background:#ededed;padding:40px 20px;text-align:center;color:#8e8e93;font-size:13px;">
                ⏳ 对话生成中，请稍候…
            </div>`;
        content.querySelector('#pchat-back')?.addEventListener('click',()=>backFn());
        // 等生成完再渲染
        const poll=setInterval(()=>{
            if(allData&&allData[idx]&&!allData[idx]._loading&&allData[idx]._msgs){
                clearInterval(poll);
                openPhoneChatDetail(allData[idx],charContact,avatarColor,content,backFn,allData,idx);
            }
        },500);
        return;
    }

    const charName=charContact.name;
    const charAvHtml=charContact.avatarBase64
        ?`<img src="${charContact.avatarBase64}" style="width:30px;height:30px;border-radius:6px;object-fit:cover;flex-shrink:0;">`
        :`<div style="width:30px;height:30px;border-radius:6px;background:${avatarColor};display:flex;align-items:center;justify-content:center;font-size:14px;flex-shrink:0;">${charContact.avatar||'👤'}</div>`;
    const otherAvHtml=`<div style="width:30px;height:30px;border-radius:6px;background:#888;display:flex;align-items:center;justify-content:center;font-size:14px;flex-shrink:0;">${chatData.avatar||'👤'}</div>`;

    content.innerHTML=`
        <div style="background:#ededed;display:flex;flex-direction:column;min-height:100%;">
            <div style="background:#d1d1d1;padding:8px 12px;display:flex;align-items:center;gap:8px;flex-shrink:0;">
                <button id="pchat-back" style="background:none;border:none;color:#333;font-size:16px;cursor:pointer;">‹</button>
                <div style="font-size:13px;color:#444;font-weight:500;flex:1;text-align:center;">${escHtml(chatData.name)}</div>
                <div style="width:20px;"></div>
            </div>
            <div style="flex:1;padding:12px 10px;display:flex;flex-direction:column;gap:10px;overflow-y:auto;">
                ${msgs.map(m=>{
                    const isChar=m.sender===charName;
                    // 角色（charContact）在右边，其他人在左边
                    return `<div style="display:flex;gap:8px;${isChar?'flex-direction:row-reverse;':''};align-items:flex-start;">
                        ${isChar ? charAvHtml : otherAvHtml}
                        <div style="max-width:70%;background:${isChar?'#95ec69':'#fff'};
                             padding:8px 12px;border-radius:${isChar?'12px 3px 12px 12px':'3px 12px 12px 12px'};
                             font-size:13px;color:#111;line-height:1.5;word-break:break-all;
                             box-shadow:0 1px 2px rgba(0,0,0,0.06);">${escHtml(m.text)}</div>
                    </div>`;
                }).join('')}
            </div>
        </div>`;
    content.querySelector('#pchat-back').addEventListener('click',()=>backFn());
}

function wxMoreNote() {
    document.getElementById('wx-more-panel').style.display='none';
    showMobileToast('📝 记事本功能即将开放');
}
function wxMoreRecall() {
    document.getElementById('wx-more-panel').style.display='none';
    showMobileToast('🔄 已撤回最后一条消息');
}
function wxMoreRedPacket() {
    document.getElementById("wx-more-panel").style.display="none";
    const shell=document.getElementById("phone-shell");
    document.getElementById("wx-rp-modal")?.remove();
    const modal=document.createElement("div"); modal.id="wx-rp-modal";
    modal.style.cssText="position:absolute;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:flex-end;";
    modal.innerHTML=`<div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;padding:20px 16px 30px;animation:wbSlideUp 0.25s ease-out;"><div style="font-size:15px;font-weight:600;text-align:center;margin-bottom:14px;">发红包</div><div style="background:#fff;border-radius:12px;padding:16px;margin-bottom:12px;text-align:center;"><div style="font-size:12px;color:#8e8e93;margin-bottom:8px;">红包金额（元）</div><div style="display:flex;align-items:center;justify-content:center;gap:4px;"><span style="font-size:22px;font-weight:600;color:#e74c3c;">¥</span><input id="rp-amount" type="number" min="0.01" step="0.01" value="8.88" style="border:none;outline:none;font-size:28px;font-weight:700;color:#e74c3c;width:120px;text-align:center;background:transparent;"></div><input id="rp-note" type="text" value="恭喜发财" maxlength="10" style="width:100%;border:none;outline:none;font-size:14px;color:#666;text-align:center;background:transparent;margin-top:8px;"></div><div style="display:flex;gap:8px;"><button id="rp-cancel" style="flex:1;height:44px;background:#fff;border:none;border-radius:10px;font-size:14px;color:#666;cursor:pointer;">取消</button><button id="rp-send" style="flex:1;height:44px;background:linear-gradient(135deg,#c0392b,#e74c3c);border:none;border-radius:10px;font-size:14px;color:#fff;cursor:pointer;font-weight:600;">塞红包</button></div></div>`;
    shell.appendChild(modal);
    modal.querySelector("#rp-cancel").addEventListener("click",()=>modal.remove());
    modal.addEventListener("click",e=>{if(e.target===modal)modal.remove();});
    modal.querySelector("#rp-send").addEventListener("click",()=>{ const amt=parseFloat(modal.querySelector("#rp-amount").value)||8.88; const note=modal.querySelector("#rp-note").value.trim()||"恭喜发财"; const msgBox=document.getElementById("wechat-messages"); const ap=getActiveProfile(); msgBox.innerHTML+=`<div style="display:flex;gap:8px;align-self:flex-end;max-width:82%;flex-direction:row-reverse;margin-bottom:10px;">${avatarEl(ap?.avatarBase64||"",34,"7px",ap?.name||"我")}<div class="wx-msg-bubble" data-content="[红包] ¥${amt}" style="background:linear-gradient(135deg,#c0392b,#e74c3c);border-radius:12px;padding:14px 18px;display:flex;align-items:center;gap:10px;min-width:140px;cursor:pointer;"><span style="font-size:28px;">🧧</span><div><div style="font-size:14px;color:#ffd700;font-weight:600;">${escHtml(note)}</div><div style="font-size:11px;color:rgba(255,255,255,0.7);">¥${amt.toFixed(2)}</div></div></div></div>`; msgBox.scrollTop=99999; const w=getWallet(); w.balance=Math.max(0,w.balance-amt); w.records.unshift({type:"红包",amount:-amt,note,time:nowTime()}); saveWallet(w); const c=wechatContacts.find(x=>x.id===currentContactId); if(c){c.history.push({role:"user",content:`[红包：${note} ¥${amt.toFixed(2)}]`});save.contacts();} modal.remove(); });
}

// ── 表情选择器 ────────────────────────────────────────
function showEmojiPicker() {
    const shell=document.getElementById('phone-shell');
    document.getElementById('wx-emoji-picker')?.remove();
    const picker=document.createElement('div');
    picker.id='wx-emoji-picker';
    picker.style.cssText=`position:absolute;bottom:120px;left:0;right:0;background:#f5f5f5;
        border-top:0.5px solid #e0e0e0;padding:12px;z-index:1000;animation:wbSlideUp 0.15s ease-out;`;

    const defaultEmojis=['😂','🥹','😭','🤣','😍','🥰','😘','😅','🤔','😏','🙃','😤',
        '🤯','🥳','😴','🫡','🫠','🥸','🤩','😎','😇','🤗','😶','🫥','😑','😬','🙄','😯','😦','😲'];
    const customEmojis = JSON.parse(localStorage.getItem('wx_custom_emojis')||'[]');
    const allEmojis = [...customEmojis.map(e=>({type:'custom',src:e})), ...defaultEmojis.map(e=>({type:'default',ch:e}))];

    picker.innerHTML = `
        <div style="display:flex;flex-wrap:wrap;gap:6px;max-height:120px;overflow-y:auto;margin-bottom:8px;">
            ${allEmojis.map(e=>
                e.type==='custom'
                    ?`<img src="${e.src}" style="width:36px;height:36px;border-radius:4px;object-fit:cover;cursor:pointer;" class="wx-emoji-item" data-type="custom" data-src="${e.src}">`
                    :`<span class="wx-emoji-item" data-type="default" data-ch="${e.ch}" style="font-size:26px;cursor:pointer;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">${e.ch}</span>`
            ).join('')}
        </div>
        <button id="wx-emoji-upload" style="background:#fff;border:0.5px solid #e0e0e0;border-radius:8px;
            padding:6px 14px;font-size:12px;color:#07C160;cursor:pointer;font-weight:600;">+ 上传表情包</button>`;
    shell.appendChild(picker);

    picker.querySelectorAll('.wx-emoji-item').forEach(item=>{
        item.addEventListener('click',()=>{
            const msgBox=document.getElementById('wechat-messages');
            const ap=getActiveProfile();
            if(item.dataset.type==='custom'){
                msgBox.innerHTML+=`
                    <div style="display:flex;gap:8px;align-self:flex-end;max-width:82%;flex-direction:row-reverse;margin-bottom:10px;">
                        ${avatarEl(ap?.avatarBase64||'',34,'7px',ap?.name||'我')}
                        <img src="${item.dataset.src}" style="max-width:100px;max-height:100px;border-radius:8px;">
                    </div>`;
            }else{
                const input=document.getElementById('wechat-msg-input');
                input.value+= item.dataset.ch;
            }
            msgBox.scrollTop=msgBox.scrollHeight;
            picker.remove();
        });
    });

    picker.querySelector('#wx-emoji-upload').addEventListener('click',()=>{
        pickImage(base64=>{
            const customs=JSON.parse(localStorage.getItem('wx_custom_emojis')||'[]');
            customs.unshift(base64);
            if(customs.length>30) customs.pop();
            localStorage.setItem('wx_custom_emojis',JSON.stringify(customs));
            picker.remove();
            showEmojiPicker();
        });
    });

    // 点击其他地方关闭
    setTimeout(()=>{
        document.addEventListener('click',function handler(e){
            if(!picker.contains(e.target)&&e.target.id!=='wx-btn-emoji'){
                picker.remove();
                document.removeEventListener('click',handler);
            }
        });
    },100);
}

// ── 长按消息菜单 ──────────────────────────────────────
function bindLongPress() {
    const msgBox=document.getElementById('wechat-messages');
    if(!msgBox||msgBox.dataset.longPressBound)return;
    msgBox.dataset.longPressBound='1';

    let pressTimer=null;
    msgBox.addEventListener('pointerdown',e=>{
        const bubble=e.target.closest('.wx-msg-bubble');
        if(!bubble)return;
        pressTimer=setTimeout(()=>showMsgContextMenu(e,bubble),500);
    });
    msgBox.addEventListener('pointerup',  ()=>clearTimeout(pressTimer));
    msgBox.addEventListener('pointermove',()=>clearTimeout(pressTimer));

    // ⑰ 双击头像：触发拍一拍
    let lastTap=0;
    msgBox.addEventListener('click',e=>{
        const isAvatar=e.target.tagName==='IMG'&&e.target.style.borderRadius||
            (e.target.style.borderRadius&&(e.target.style.borderRadius.includes('%')||e.target.style.borderRadius==='7px'));
        if(!isAvatar)return;
        const now=Date.now();
        if(now-lastTap<400) triggerPoke('user');
        lastTap=now;
    });

    scheduleCharPoke();
}

// ⑰ 拍一拍
function triggerPoke(initiator) {
    const contact=wechatContacts.find(c=>c.id===currentContactId);
    if(!contact)return;
    const ap=getActiveProfile();
    const pokeText=contact.settings?.pokeText||'';
    const msgBox=document.getElementById('wechat-messages');
    if(!msgBox)return;
    const myName=ap?.name||'你';
    const charName=contact.name;
    const msg=initiator==='user'
        ?`${myName}拍了拍${charName}`
        :`${charName}拍了拍${myName}${pokeText?' '+pokeText:''}`;
    msgBox.innerHTML+=`
        <div style="align-self:center;background:rgba(0,0,0,0.05);color:#8e8e93;
             font-size:12px;padding:4px 16px;border-radius:12px;margin:4px 0;">${escHtml(msg)}</div>`;
    msgBox.scrollTop=msgBox.scrollHeight;
}

function scheduleCharPoke() {
    const delay=90000+Math.random()*90000;
    setTimeout(()=>{
        const detail=document.getElementById('wechat-detail-view');
        if(detail?.style.display==='flex'&&currentContactId&&Math.random()<0.25) triggerPoke('char');
        scheduleCharPoke();
    },delay);
}

// ── 长按消息菜单（含多选、转发、想法、引用修复）────────
function showMsgContextMenu(e, bubble) {
    const shell=document.getElementById('phone-shell');
    document.getElementById('wx-ctx-menu')?.remove();
    const content=bubble.dataset.content||bubble.textContent||'';

    const actions=[
        {label:'复制',  icon:'📋', fn:()=>{ navigator.clipboard?.writeText(content); showMobileToast('已复制'); }},
        {label:'引用',  icon:'💬', fn:()=>{ showQuoteBar(content); }},
        {label:'转发',  icon:'↪️', fn:()=>{ showForwardModal([content]); }},
        {label:'编辑',  icon:'✏️', fn:()=>{ showEditMessagePage(content, bubble); }},
        {label:'多选',  icon:'☑️', fn:()=>{ enterMultiSelectMode(); }},
        {label:'想法',  icon:'💡', fn:()=>{ showIdeaModal(content); }},
        {label:'删除',  icon:'🗑',  fn:()=>{ deleteBubble(bubble,content); }},
        {label:'日程',  icon:'📅', fn:()=>{ addToSchedule(content); }},
    ];

    const menu=document.createElement('div');
    menu.id='wx-ctx-menu';
    const shellRect=shell.getBoundingClientRect();
    const bubbleRect=bubble.getBoundingClientRect();
    const top=Math.max(60,Math.min(bubbleRect.top-shellRect.top-56, shell.offsetHeight-120));
    menu.style.cssText=`position:absolute;top:${top}px;left:50%;transform:translateX(-50%);
        background:rgba(40,40,40,0.94);border-radius:12px;padding:4px 2px;z-index:4000;
        display:flex;flex-wrap:wrap;max-width:300px;justify-content:center;
        backdrop-filter:blur(10px);box-shadow:0 4px 20px rgba(0,0,0,0.3);`;
    menu.innerHTML=actions.map(a=>`
        <div class="ctx-action" style="display:flex;flex-direction:column;align-items:center;
             gap:3px;padding:8px 10px;cursor:pointer;color:#fff;min-width:50px;border-radius:8px;">
            <span style="font-size:18px;">${a.icon}</span>
            <span style="font-size:10px;white-space:nowrap;">${a.label}</span>
        </div>`).join('');
    shell.appendChild(menu);

    menu.querySelectorAll('.ctx-action').forEach((el,i)=>{
        el.addEventListener('click',()=>{ menu.remove(); actions[i].fn(); });
        el.addEventListener('mouseover',()=>el.style.background='rgba(255,255,255,0.1)');
        el.addEventListener('mouseout',()=>el.style.background='transparent');
    });
    setTimeout(()=>{
        document.addEventListener('click',function h(ev){
            if(!menu.contains(ev.target)&&ev.target!==bubble){ menu.remove(); document.removeEventListener('click',h); }
        });
    },50);
}

// ⑬ 引用：发送时正确显示引用内容
function showQuoteBar(content) {
    const qbar=document.getElementById('wx-quote-bar');
    const preview=document.getElementById('wx-quote-preview');
    if(qbar&&preview){
        preview.textContent=content.slice(0,50)+(content.length>50?'…':'');
        qbar.style.display='flex';
        qbar.style.alignItems='center';
        qbar.style.gap='8px';
        // 存引用内容供发送时使用
        qbar.dataset.quoteContent=content;
        document.getElementById('wechat-msg-input')?.focus();
    }
}

function deleteBubble(bubble,content) {
    bubble.closest('div[style*="margin-bottom"]')?.remove();
    const contact=wechatContacts.find(c=>c.id===currentContactId);
    if(contact){
        contact.history=contact.history.filter(h=>h.content!==content);
        save.contacts();
    }
}

// ⑭ 转发：选择目标聊天框
function showForwardModal(contents) {
    const shell=document.getElementById('phone-shell');
    document.getElementById('wx-forward-modal')?.remove();
    const modal=document.createElement('div');
    modal.id='wx-forward-modal';
    modal.style.cssText=`position:absolute;top:0;left:0;width:100%;height:100%;
        background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:flex-end;`;

    const isMulti=contents.length>1;
    const forwardText=isMulti?`[聊天记录]\n${contents.join('\n')}`:(contents[0]||'');
    const allTargets=[
        ...wechatContacts.map(c=>({id:c.id,name:c.name,avatarBase64:c.avatarBase64,type:'single'})),
        ...getGroupSessions().map(g=>({id:g.id,name:g.name,avatarBase64:'',type:'group'}))
    ];

    modal.innerHTML=`
        <div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;
             padding:20px 16px 30px;animation:wbSlideUp 0.25s ease-out;max-height:65%;overflow-y:auto;">
            <div style="font-size:16px;font-weight:600;text-align:center;margin-bottom:4px;">转发给…</div>
            <div style="font-size:12px;color:#8e8e93;text-align:center;margin-bottom:12px;">
                ${isMulti?`合并转发 ${contents.length} 条消息`:`"${forwardText.slice(0,30)}${forwardText.length>30?'…':''}"`}
            </div>
            <div style="background:#fff;border-radius:12px;overflow:hidden;margin-bottom:12px;">
                ${allTargets.map(t=>`
                    <div class="fwd-target" data-id="${t.id}" data-type="${t.type}"
                         style="display:flex;align-items:center;gap:10px;padding:12px 16px;
                         border-bottom:0.5px solid #f2f2f7;cursor:pointer;">
                        <div style="width:38px;height:38px;border-radius:${t.type==='group'?'8px':'50%'};overflow:hidden;flex-shrink:0;">
                            ${t.avatarBase64?`<img src="${t.avatarBase64}" style="width:100%;height:100%;object-fit:cover;">`:
                              `<div style="width:100%;height:100%;background:${t.type==='group'?'#5856d6':'#07C160'};display:flex;align-items:center;justify-content:center;font-size:18px;">${t.type==='group'?'👥':'👤'}</div>`}
                        </div>
                        <span style="font-size:14px;">${escHtml(t.name)}</span>
                        <div style="margin-left:auto;width:22px;height:22px;border-radius:50%;border:1.5px solid #d1d1d6;" class="fwd-check"></div>
                    </div>`).join('')}
            </div>
            <button id="fwd-send" style="width:100%;height:46px;background:#07C160;border:none;
                border-radius:12px;font-size:15px;color:#fff;cursor:pointer;font-weight:600;">发送</button>
            <button id="fwd-cancel" style="width:100%;height:44px;margin-top:8px;background:#fff;border:none;
                border-radius:12px;font-size:15px;color:#ff3b30;cursor:pointer;">取消</button>
        </div>`;
    shell.appendChild(modal);

    let selectedTarget=null;
    modal.querySelectorAll('.fwd-target').forEach(item=>{
        item.addEventListener('click',()=>{
            modal.querySelectorAll('.fwd-target').forEach(x=>{
                x.querySelector('.fwd-check').style.background='transparent';
                x.querySelector('.fwd-check').style.borderColor='#d1d1d6';
            });
            item.querySelector('.fwd-check').style.background='#07C160';
            item.querySelector('.fwd-check').style.borderColor='#07C160';
            item.querySelector('.fwd-check').innerHTML='<svg viewBox="0 0 24 24" width="14" height="14"><path fill="#fff" d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>';
            selectedTarget={id:item.dataset.id,type:item.dataset.type};
        });
    });
    modal.querySelector('#fwd-cancel').addEventListener('click',()=>modal.remove());
    modal.addEventListener('click',e=>{if(e.target===modal)modal.remove();});
    modal.querySelector('#fwd-send').addEventListener('click',()=>{
        if(!selectedTarget){showMobileToast('⚠️ 请选择转发目标');return;}
        const ap=getActiveProfile();
        if(selectedTarget.type==='single'){
            const tc=wechatContacts.find(c=>c.id===selectedTarget.id);
            if(tc){
                tc.history=tc.history||[];
                tc.history.push({role:'user',content:isMulti?`[转发聊天记录]\n${forwardText}`:forwardText});
                save.contacts();
            }
        }else{
            const gs=getGroupSessions();
            const tg=gs.find(g=>g.id===selectedTarget.id);
            if(tg){
                tg.history=tg.history||[];
                tg.history.push({isMe:true,sender:ap?.name||'我',senderId:'me',content:isMulti?`[转发聊天记录]\n${forwardText}`:forwardText});
                saveGroupSessions(gs);
            }
        }
        modal.remove();
        showMobileToast(`✅ 已转发`);
    });
}

// ⑮ 多选模式
let multiSelectMode=false;
let selectedBubbles=[];

function enterMultiSelectMode() {
    multiSelectMode=true;
    selectedBubbles=[];
    const msgBox=document.getElementById('wechat-messages');
    // 给所有气泡加选择框
    msgBox.querySelectorAll('.wx-msg-bubble').forEach(b=>{
        b.style.userSelect='none';
        const parent=b.closest('div[style*="margin-bottom"]');
        if(!parent||parent.querySelector('.multi-check'))return;
        const check=document.createElement('div');
        check.className='multi-check';
        check.style.cssText=`width:22px;height:22px;border-radius:50%;border:1.5px solid #d1d1d6;
            flex-shrink:0;cursor:pointer;display:flex;align-items:center;justify-content:center;
            background:transparent;align-self:center;`;
        parent.insertAdjacentElement('beforebegin',check);
        const wrapper=document.createElement('div');
        wrapper.style.cssText='display:flex;align-items:center;gap:8px;';
        parent.parentNode.insertBefore(wrapper,parent);
        wrapper.appendChild(check);
        wrapper.appendChild(parent);

        check.addEventListener('click',()=>{
            const content=b.dataset.content||b.textContent||'';
            if(selectedBubbles.includes(content)){
                selectedBubbles=selectedBubbles.filter(x=>x!==content);
                check.style.background='transparent'; check.style.borderColor='#d1d1d6'; check.innerHTML='';
            }else{
                selectedBubbles.push(content);
                check.style.background='#07C160'; check.style.borderColor='#07C160';
                check.innerHTML='<svg viewBox="0 0 24 24" width="14" height="14"><path fill="#fff" d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>';
            }
            updateMultiBar();
        });
    });
    // 底部操作栏
    showMultiBar();
}

function showMultiBar() {
    document.getElementById('wx-multi-bar')?.remove();
    const shell=document.getElementById('phone-shell');
    const bar=document.createElement('div');
    bar.id='wx-multi-bar';
    bar.style.cssText=`position:absolute;bottom:0;left:0;width:100%;background:#fff;
        border-top:0.5px solid #e5e5ea;padding:10px 16px;display:flex;gap:10px;z-index:1000;`;
    bar.innerHTML=`
        <button id="multi-cancel" style="flex:1;height:40px;background:#f2f2f7;border:none;border-radius:10px;font-size:14px;color:#333;cursor:pointer;">取消</button>
        <button id="multi-delete" style="flex:1;height:40px;background:#f2f2f7;border:none;border-radius:10px;font-size:14px;color:#ff3b30;cursor:pointer;">删除(0)</button>
        <button id="multi-forward" style="flex:1;height:40px;background:#07C160;border:none;border-radius:10px;font-size:14px;color:#fff;cursor:pointer;">转发(0)</button>`;
    shell.appendChild(bar);
    bar.querySelector('#multi-cancel').addEventListener('click',exitMultiSelectMode);
    bar.querySelector('#multi-delete').addEventListener('click',()=>{
        if(!selectedBubbles.length){showMobileToast('请先选择消息');return;}
        selectedBubbles.forEach(c=>{ const contact=wechatContacts.find(x=>x.id===currentContactId);
            if(contact){contact.history=contact.history.filter(h=>h.content!==c);save.contacts();}
        });
        exitMultiSelectMode();
        showMobileToast(`🗑️ 已删除 ${selectedBubbles.length} 条`);
    });
    bar.querySelector('#multi-forward').addEventListener('click',()=>{
        if(!selectedBubbles.length){showMobileToast('请先选择消息');return;}
        exitMultiSelectMode();
        showForwardModal(selectedBubbles);
    });
}

function updateMultiBar() {
    const n=selectedBubbles.length;
    document.querySelector('#multi-delete').textContent=`删除(${n})`;
    document.querySelector('#multi-forward').textContent=`转发(${n})`;
}

function exitMultiSelectMode() {
    multiSelectMode=false; selectedBubbles=[];
    document.getElementById('wx-multi-bar')?.remove();
    // 移除选择框
    document.querySelectorAll('.multi-check').forEach(c=>{
        const wrapper=c.closest('div[style*="align-items: center; gap: 8px"]')||c.parentElement;
        const bubble=c.nextElementSibling||c.parentElement?.querySelector('div[style*="margin-bottom"]');
        if(bubble&&wrapper&&wrapper.parentElement){
            wrapper.parentElement.insertBefore(bubble,wrapper);
            wrapper.remove();
        }else{ c.remove(); }
    });
}

// ⑯ 想法：AI生成用户发这条消息的内心独白
async function showIdeaModal(content) {
    const shell=document.getElementById('phone-shell');
    document.getElementById('wx-idea-modal')?.remove();
    const modal=document.createElement('div');
    modal.id='wx-idea-modal';
    modal.style.cssText=`position:absolute;top:0;left:0;width:100%;height:100%;
        background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:flex-end;`;
    modal.innerHTML=`
        <div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;
             padding:20px 16px 30px;animation:wbSlideUp 0.25s ease-out;">
            <div style="font-size:16px;font-weight:600;text-align:center;margin-bottom:12px;">💡 内心想法</div>
            <div style="background:#fff;border-radius:12px;padding:14px;margin-bottom:14px;">
                <div style="font-size:12px;color:#8e8e93;margin-bottom:6px;">你发送了：</div>
                <div style="font-size:13px;color:#333;font-style:italic;">"${escHtml(content.slice(0,60))}"</div>
            </div>
            <div id="idea-content" style="background:#fff8e1;border-radius:12px;padding:14px;margin-bottom:14px;
                 min-height:60px;font-size:14px;color:#555;line-height:1.6;">
                🤔 正在分析内心想法…
            </div>
            <button id="idea-close" style="width:100%;height:44px;background:#fff;border:none;
                border-radius:12px;font-size:15px;color:#ff3b30;cursor:pointer;">关闭</button>
        </div>`;
    shell.appendChild(modal);
    modal.querySelector('#idea-close').addEventListener('click',()=>modal.remove());
    modal.addEventListener('click',e=>{if(e.target===modal)modal.remove();});

    const ap=getActiveProfile();
    const contact=wechatContacts.find(c=>c.id===currentContactId);
    try {
        const idea=await callAI({
            systemPrompt:`你是心理分析师，分析用户发送消息时的真实内心想法。用第一人称"我"，生动直接，50-100字。`,
            messages:[{role:'user',content:`用户「${ap?.name||'我'}」在和「${contact?.name||'对方'}」聊天时发送了："${content}"\n\n请分析这条消息背后的真实心理和想法。`}]
        });
        const el=document.getElementById('idea-content');
        if(el) el.textContent=idea;
    }catch(e){
        const el=document.getElementById('idea-content');
        if(el) el.textContent=`❌ ${e.message}`;
    }
}

// ── 聊天设置页（完整版） ──────────────────────────────
function showChatSettings() {
    const contact  = wechatContacts.find(c=>c.id===currentContactId);
    const isGroup  = currentChatSession?.type==='group';
    if (!contact && !isGroup) return;

    const groups   = getGroupSessions();
    const group    = isGroup ? groups.find(g=>g.id===currentChatSession.id) : null;
    const settings = (isGroup ? group?.settings : contact?.settings) || {};
    const shell    = document.getElementById('phone-shell');

    document.getElementById('wx-chat-settings-page')?.remove();
    const page = document.createElement('div');
    page.id = 'wx-chat-settings-page';
    page.style.cssText = `position:absolute;top:0;left:0;width:100%;height:100%;
        background:#f2f2f7;z-index:2000;display:flex;flex-direction:column;animation:slideInRight 0.25s ease-out;`;

    // ─ 状态读取
    const memRounds      = settings.memoryRounds     || 100;
    const minimaxEnabled = settings.minimaxEnabled   || false;
    const myLocation     = settings.myLocation       || '';
    const charLocation   = settings.charLocation     || '';
    const bgColor        = settings.bgColor          || '#ededed';
    const sharedGroupIds = settings.sharedGroupIds   || [];
    const selectedTags   = settings.worldbookTags    || [];   // 1. 标签多选
    const pokeText       = settings.pokeText         || '';

    // ─ 1. 世界书标签
    const allTags = [...new Set(worldBookEntries.flatMap(e=>(e.tags||[])))].filter(Boolean);
    const tagHtml = allTags.length
        ? allTags.map(t=>`
            <button class="csp-wb-tag" data-tag="${escHtml(t)}"
                style="background:${selectedTags.includes(t)?'#07C160':'#f2f2f7'};
                color:${selectedTags.includes(t)?'#fff':'#333'};border:none;border-radius:20px;
                padding:5px 14px;font-size:13px;cursor:pointer;font-weight:${selectedTags.includes(t)?'600':'400'};">${escHtml(t)}</button>`).join('')
        : '<div style="font-size:12px;color:#8e8e93;padding:4px 0;">暂无标签，请先在世界书App为条目添加标签</div>';

    // ─ 3. 记忆轮数 50-200
    // ─ 4. 与群聊共享记忆：列出该角色参与的群聊（单聊设置专用）
    const contactGroups = isGroup ? [] : groups.filter(g=>g.memberIds?.includes(contact?.id));
    const sharedGroupsHtml = !isGroup && contactGroups.length > 0
        ? contactGroups.map(g=>`
            <label style="display:flex;align-items:center;gap:8px;padding:8px 0;cursor:pointer;">
                <input type="checkbox" class="csp-shared-group" value="${g.id}"
                       ${sharedGroupIds.includes(g.id)?'checked':''}
                       style="width:16px;height:16px;accent-color:#07C160;">
                <span style="font-size:14px;">${escHtml(g.name)}</span>
            </label>`).join('')
        : (!isGroup ? '<div style="font-size:12px;color:#8e8e93;">该角色未参与任何群聊</div>' : '');

    page.innerHTML = `
        <div class="app-nav" style="background:#fff;border-bottom:0.5px solid #e1e1e1;">
            <button id="csp-back" style="background:none;border:none;color:#07C160;font-size:16px;cursor:pointer;">‹ 返回</button>
            <div style="font-size:15px;font-weight:600;">聊天设置</div>
            <div style="width:45px;"></div>
        </div>
        <div style="flex:1;overflow-y:auto;padding:12px 0;">

            <!-- ①世界书标签 -->
            <div style="font-size:12px;color:#6d6d72;margin:0 24px 6px;">世界书</div>
            <div style="background:#fff;border-radius:12px;margin:0 16px 12px;padding:14px 16px;">
                <div style="font-size:13px;color:#444;margin-bottom:10px;">选择标签分组（多选，标签内所有条目均会被读取）</div>
                <div id="csp-wb-tags" style="display:flex;flex-wrap:wrap;gap:8px;">
                    ${tagHtml}
                </div>
                <div id="csp-wb-preview" style="margin-top:10px;font-size:12px;color:#8e8e93;line-height:1.6;"></div>
            </div>

            <!-- ②拍/戳 -->
            <div style="background:#fff;border-radius:12px;margin:0 16px 12px;overflow:hidden;">
                <div style="padding:14px 16px;display:flex;align-items:center;justify-content:space-between;">
                    <span style="font-size:14px;">${isGroup?'🫳 拍一拍后缀':'👈 戳一戳后缀'}</span>
                    <input type="text" id="csp-poke" value="${escHtml(pokeText)}"
                           placeholder="${isGroup?'拍一拍后缀文字':'戳一戳回应文字'}"
                           style="border:0.5px solid #e5e5ea;border-radius:8px;padding:6px 10px;
                           font-size:13px;outline:none;width:160px;text-align:right;">
                </div>
            </div>

            ${!isGroup?`
            <!-- ② MiniMax 语音 -->
            <div style="background:#fff;border-radius:12px;margin:0 16px 12px;overflow:hidden;">
                <div style="padding:14px 16px;display:flex;align-items:center;justify-content:space-between;">
                    <div>
                        <div style="font-size:14px;">🎙️ MiniMax 语音</div>
                        <div style="font-size:11px;color:#8e8e93;margin-top:2px;">开启后部分AI回复会以语音气泡形式展示</div>
                    </div>
                    <label style="position:relative;display:inline-block;width:44px;height:26px;flex-shrink:0;">
                        <input type="checkbox" id="csp-minimax" ${minimaxEnabled?'checked':''} style="opacity:0;width:0;height:0;">
                        <span id="csp-minimax-track" style="position:absolute;cursor:pointer;top:0;left:0;right:0;bottom:0;
                              background:${minimaxEnabled?'#07C160':'#ccc'};border-radius:26px;transition:0.3s;">
                            <span style="position:absolute;height:20px;width:20px;left:${minimaxEnabled?'20px':'3px'};
                                  bottom:3px;background:#fff;border-radius:50%;transition:0.3s;"></span>
                        </span>
                    </label>
                </div>
            </div>`:``}

            <!-- 聊天背景 -->
            <div style="background:#fff;border-radius:12px;margin:0 16px 12px;overflow:hidden;">
                <div id="csp-bg-row" style="padding:14px 16px;display:flex;align-items:center;
                     justify-content:space-between;cursor:pointer;">
                    <span style="font-size:14px;">🎨 聊天背景</span>
                    <div style="width:28px;height:28px;border-radius:6px;background:${bgColor};border:1px solid #e0e0e0;"></div>
                </div>
            </div>

            <!-- ③ 记忆轮数 50-200 -->
            <div style="background:#fff;border-radius:12px;margin:0 16px 12px;padding:14px 16px;">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                    <span style="font-size:14px;">🧠 记忆轮数</span>
                    <span id="csp-mem-val" style="font-weight:600;color:#07C160;">${memRounds}</span>
                </div>
                <input type="range" id="csp-memory" min="50" max="200" step="10" value="${memRounds}" style="width:100%;">
                <div style="display:flex;justify-content:space-between;font-size:11px;color:#8e8e93;margin-top:4px;">
                    <span>50</span><span>200</span>
                </div>
            </div>

            ${!isGroup?`
            <!-- ④ 与群聊共享记忆 -->
            <div style="font-size:12px;color:#6d6d72;margin:0 24px 6px;">与群聊共享记忆</div>
            <div style="background:#fff;border-radius:12px;margin:0 16px 12px;padding:14px 16px;">
                <div style="font-size:12px;color:#8e8e93;margin-bottom:8px;">选择要共享记忆的群聊（可多选）</div>
                ${sharedGroupsHtml}
            </div>`:``}

            ${isGroup?`
            <!-- 群名称 -->
            <div style="background:#fff;border-radius:12px;margin:0 16px 12px;padding:14px 16px;">
                <div style="font-size:14px;margin-bottom:6px;">✏️ 群名称</div>
                <input type="text" id="csp-groupname" value="${escHtml(group?.name||'')}"
                       style="width:100%;border:0.5px solid #e5e5ea;border-radius:8px;padding:8px 10px;font-size:14px;outline:none;">
            </div>

            <!-- ⑱群成员管理 -->
            <div style="font-size:12px;color:#6d6d72;margin:0 24px 6px;">群成员管理</div>
            <div id="csp-members-section" style="background:#fff;border-radius:12px;margin:0 16px 12px;padding:14px 16px;"></div>`:``}

            <!-- ⑤ 地点设置（双地点）-->
            <div style="font-size:12px;color:#6d6d72;margin:0 24px 6px;">地点设置</div>
            <div style="background:#fff;border-radius:12px;margin:0 16px 12px;overflow:hidden;">
                <div style="padding:12px 16px;border-bottom:0.5px solid #f2f2f7;">
                    <div style="font-size:12px;color:#6d6d72;margin-bottom:6px;">👤 我的位置（可选）</div>
                    <input type="text" id="csp-my-location" value="${escHtml(myLocation)}"
                           placeholder="例：上海 / 北京 / 魔法城市"
                           style="width:100%;border:0.5px solid #e5e5ea;border-radius:8px;padding:8px 10px;font-size:13px;outline:none;">
                </div>
                <div style="padding:12px 16px;">
                    <div style="font-size:12px;color:#6d6d72;margin-bottom:6px;">🎭 ${isGroup?'群所在位置':'角色位置'}（可选）</div>
                    <input type="text" id="csp-char-location" value="${escHtml(charLocation)}"
                           placeholder="例：东京 / 虚构城市"
                           style="width:100%;border:0.5px solid #e5e5ea;border-radius:8px;padding:8px 10px;font-size:13px;outline:none;">
                </div>
            </div>

            <!-- ⑥ 查找聊天内容（跳转独立页） -->
            <div style="background:#fff;border-radius:12px;margin:0 16px 12px;overflow:hidden;">
                <div id="csp-search-entry" style="padding:14px 16px;display:flex;align-items:center;cursor:pointer;">
                    <span style="font-size:14px;flex:1;">🔍 查找聊天内容</span>
                    <span style="color:#c4c4c6;font-size:20px;">›</span>
                </div>
            </div>

            <!-- 危险操作 -->
            <div style="background:#fff;border-radius:12px;margin:0 16px 12px;overflow:hidden;">
                ${!isGroup?`<div id="csp-block" style="padding:14px 16px;border-bottom:0.5px solid #f2f2f7;cursor:pointer;text-align:center;">
                    <span style="font-size:14px;color:#ff3b30;">🚫 拉黑</span>
                </div>`:''}
                <div id="csp-clear" style="padding:14px 16px;border-bottom:0.5px solid #f2f2f7;cursor:pointer;text-align:center;">
                    <span style="font-size:14px;color:#ff3b30;">🗑️ 清空聊天记录</span>
                </div>
                <div id="csp-delete" style="padding:14px 16px;cursor:pointer;text-align:center;">
                    <span style="font-size:14px;color:#ff3b30;">❌ 删除聊天</span>
                </div>
            </div>
        </div>`;
    shell.appendChild(page);

    // ─ 1. 世界书标签多选逻辑
    let activeTags = [...selectedTags];
    const updateWBPreview = () => {
        const matched = worldBookEntries.filter(e => (e.tags||[]).some(t=>activeTags.includes(t)));
        const preview = document.getElementById('csp-wb-preview');
        if (preview) {
            preview.textContent = matched.length
                ? `已选 ${matched.length} 个条目：${matched.map(e=>e.title).join('、').slice(0,60)}${matched.length>4?'…':''}`
                : '未选中任何条目';
        }
    };
    page.querySelectorAll('.csp-wb-tag').forEach(btn => {
        btn.addEventListener('click', () => {
            const tag = btn.dataset.tag;
            if (activeTags.includes(tag)) {
                activeTags = activeTags.filter(t=>t!==tag);
                btn.style.background='#f2f2f7'; btn.style.color='#333'; btn.style.fontWeight='400';
            } else {
                activeTags.push(tag);
                btn.style.background='#07C160'; btn.style.color='#fff'; btn.style.fontWeight='600';
            }
            updateWBPreview();
        });
    });
    updateWBPreview();

    // ─ 记忆轮数
    const memSlider = page.querySelector('#csp-memory');
    const memVal    = page.querySelector('#csp-mem-val');
    memSlider?.addEventListener('input', ()=>{ memVal.textContent=memSlider.value; });

    // ─ MiniMax toggle
    const minimaxCb    = page.querySelector('#csp-minimax');
    const minimaxTrack = page.querySelector('#csp-minimax-track');
    minimaxCb?.addEventListener('change',()=>{
        minimaxTrack.style.background = minimaxCb.checked?'#07C160':'#ccc';
        minimaxTrack.querySelector('span').style.left = minimaxCb.checked?'20px':'3px';
    });

    // ─ 背景色
    const bgColors=['#ededed','#ffffff','#f0f7e6','#e8f4fd','#fce4ec','#f3e5f5','#1a1a2e','#0d1b2a'];
    let curBgColor = bgColor;
    page.querySelector('#csp-bg-row')?.addEventListener('click',()=>{
        const sub=document.createElement('div');
        sub.style.cssText=`position:absolute;top:0;left:0;width:100%;height:100%;
            background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:flex-end;`;
        sub.innerHTML=`
            <div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;padding:20px 16px 30px;animation:wbSlideUp 0.25s ease-out;">
                <div style="font-size:15px;font-weight:600;text-align:center;margin-bottom:14px;">选择聊天背景</div>
                <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin-bottom:16px;">
                    ${bgColors.map(c=>`<div class="bg-opt" data-color="${c}"
                        style="width:44px;height:44px;border-radius:10px;background:${c};cursor:pointer;
                        border:2px solid ${c===curBgColor?'#07C160':'#e0e0e0'};"></div>`).join('')}
                </div>
                <button onclick="this.closest('div').parentElement.remove()" style="width:100%;height:44px;background:#fff;
                    border:none;border-radius:12px;font-size:15px;color:#ff3b30;cursor:pointer;">取消</button>
            </div>`;
        shell.appendChild(sub);
        sub.querySelectorAll('.bg-opt').forEach(opt=>{
            opt.addEventListener('click',()=>{
                curBgColor=opt.dataset.color;
                const msgBox=document.getElementById('wechat-messages');
                if(msgBox) msgBox.style.background=curBgColor;
                page.querySelector('#csp-bg-row div:last-child').style.background=curBgColor;
                sub.remove();
            });
        });
    });

    // ─ ⑱ 群成员管理（加减号）
    if (isGroup && group) {
        const memberSec = page.querySelector('#csp-members-section');
        const renderMembers = () => {
            const members = group.memberIds?.map(id=>wechatContacts.find(c=>c.id===id)).filter(Boolean)||[];
            memberSec.innerHTML = `
                <div style="display:flex;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
                    ${members.map(m=>`
                        <div style="display:flex;flex-direction:column;align-items:center;gap:4px;position:relative;">
                            <div style="width:46px;height:46px;border-radius:10px;overflow:hidden;">
                                ${m.avatarBase64 ? `<img src="${m.avatarBase64}" style="width:100%;height:100%;object-fit:cover;">` :
                                  `<div style="width:100%;height:100%;background:#07C160;display:flex;align-items:center;justify-content:center;font-size:22px;">${m.avatar||'👤'}</div>`}
                            </div>
                            <span style="font-size:10px;color:#555;max-width:46px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(m.name)}</span>
                            <div class="member-remove" data-id="${m.id}"
                                 style="position:absolute;top:-4px;right:-4px;width:18px;height:18px;
                                 border-radius:50%;background:#ff3b30;color:#fff;font-size:12px;
                                 display:flex;align-items:center;justify-content:center;cursor:pointer;font-weight:bold;line-height:1;">−</div>
                        </div>`).join('')}
                    <!-- 加号：添加成员 -->
                    <div id="member-add-btn" style="display:flex;flex-direction:column;align-items:center;gap:4px;cursor:pointer;">
                        <div style="width:46px;height:46px;border-radius:10px;background:#f2f2f7;
                             display:flex;align-items:center;justify-content:center;font-size:24px;color:#07C160;">＋</div>
                        <span style="font-size:10px;color:#8e8e93;">添加</span>
                    </div>
                </div>`;
            memberSec.querySelectorAll('.member-remove').forEach(btn=>{
                btn.addEventListener('click',()=>{
                    group.memberIds=group.memberIds.filter(id=>id!==btn.dataset.id);
                    saveGroupSessions(groups); renderMembers();
                });
            });
            memberSec.querySelector('#member-add-btn')?.addEventListener('click',()=>{
                // 从通讯录中选择未加入的成员
                const available=wechatContacts.filter(c=>!group.memberIds?.includes(c.id));
                if(available.length===0){showMobileToast('所有联系人已在群内');return;}
                const sub=document.createElement('div');
                sub.style.cssText=`position:absolute;top:0;left:0;width:100%;height:100%;
                    background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:flex-end;`;
                sub.innerHTML=`
                    <div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;
                         padding:20px 16px 30px;animation:wbSlideUp 0.25s ease-out;max-height:60%;overflow-y:auto;">
                        <div style="font-size:15px;font-weight:600;text-align:center;margin-bottom:12px;">选择要添加的成员</div>
                        <div style="background:#fff;border-radius:12px;overflow:hidden;">
                            ${available.map(c=>`
                                <div class="add-member-item" data-id="${c.id}"
                                     style="display:flex;align-items:center;gap:10px;padding:12px 16px;
                                     border-bottom:0.5px solid #f2f2f7;cursor:pointer;">
                                    <div style="width:36px;height:36px;border-radius:8px;overflow:hidden;">
                                        ${c.avatarBase64?`<img src="${c.avatarBase64}" style="width:100%;height:100%;object-fit:cover;">`:
                                          `<div style="width:100%;height:100%;background:#07C160;display:flex;align-items:center;justify-content:center;font-size:18px;">${c.avatar||'👤'}</div>`}
                                    </div>
                                    <span style="font-size:14px;">${escHtml(c.name)}</span>
                                </div>`).join('')}
                        </div>
                        <button onclick="this.closest('div').parentElement.remove()" style="width:100%;height:44px;margin-top:10px;
                            background:#fff;border:none;border-radius:12px;font-size:15px;color:#ff3b30;cursor:pointer;">取消</button>
                    </div>`;
                shell.appendChild(sub);
                sub.querySelectorAll('.add-member-item').forEach(item=>{
                    item.addEventListener('click',()=>{
                        if(!group.memberIds) group.memberIds=[];
                        group.memberIds.push(item.dataset.id);
                        saveGroupSessions(groups); sub.remove(); renderMembers();
                        showMobileToast('✅ 已添加成员');
                    });
                });
            });
        };
        renderMembers();
    }

    // ─ ⑥ 查找聊天内容（独立页）
    page.querySelector('#csp-search-entry')?.addEventListener('click',()=>{
        showChatSearchPage(contact, group, isGroup);
    });

    // ─ 危险操作
    page.querySelector('#csp-block')?.addEventListener('click',()=>{
        if(contact){contact.blocked=true;save.contacts();}
        showMobileToast('🚫 已拉黑'); page.remove();
    });
    page.querySelector('#csp-clear')?.addEventListener('click',()=>{
        if(contact){
            contact.history=[];   // 清空记忆
            save.contacts();
            // 1. 同步清除该角色相关账单记录
            const wallet=getWallet();
            const contactName=contact.name;
            wallet.records=wallet.records.filter(r=>!(r.note&&r.note.includes(contactName)));
            saveWallet(wallet);
        }
        if(group){ group.history=[]; saveGroupSessions(groups); }
        document.getElementById('wechat-messages').innerHTML='';
        showMobileToast('🗑️ 已清空聊天记录及记忆'); page.remove();
    });
    page.querySelector('#csp-delete')?.addEventListener('click',()=>{
        if(contact){wechatContacts=wechatContacts.filter(c=>c.id!==contact.id);save.contacts();renderChatsList();}
        showMobileToast('❌ 已删除'); page.remove(); backToWeChatList();
    });

    // ─ 保存设置
    const doSave = () => {
        const ns = {
            worldbookTags:   activeTags,
            pokeText:        page.querySelector('#csp-poke')?.value||'',
            minimaxEnabled:  page.querySelector('#csp-minimax')?.checked||false,
            memoryRounds:    parseInt(page.querySelector('#csp-memory')?.value||100),
            sharedGroupIds:  [...page.querySelectorAll('.csp-shared-group:checked')].map(el=>el.value),
            myLocation:      page.querySelector('#csp-my-location')?.value||'',
            charLocation:    page.querySelector('#csp-char-location')?.value||'',
            bgColor:         curBgColor,
        };
        if(contact){contact.settings=ns;save.contacts();}
        if(group){group.settings=ns;const gs=getGroupSessions();saveGroupSessions(gs);
            const gn=page.querySelector('#csp-groupname')?.value.trim();
            if(gn)group.name=gn;
        }
    };
    // 修复：返回按钮要先保存再关闭
    page.querySelector('#csp-back').addEventListener('click',()=>{doSave();page.remove();});
}

// ─ ⑥ 查找聊天内容独立页面
function showChatSearchPage(contact, group, isGroup) {
    const shell=document.getElementById('phone-shell');
    document.getElementById('wx-search-page')?.remove();
    const history=(isGroup?group?.history:contact?.history)||[];

    const page=document.createElement('div');
    page.id='wx-search-page';
    page.style.cssText=`position:absolute;top:0;left:0;width:100%;height:100%;
        background:#f2f2f7;z-index:3000;display:flex;flex-direction:column;animation:slideInRight 0.25s ease-out;`;
    page.innerHTML=`
        <div class="app-nav" style="background:#fff;border-bottom:0.5px solid #e1e1e1;">
            <button id="csp-search-back" style="background:none;border:none;color:#07C160;font-size:16px;cursor:pointer;">‹ 返回</button>
            <div style="font-size:15px;font-weight:600;flex:1;text-align:center;">查找聊天内容</div>
            <div style="width:45px;"></div>
        </div>
        <div style="padding:10px 16px;background:#fff;border-bottom:0.5px solid #e5e5ea;flex-shrink:0;">
            <input id="wx-chat-search-kw" type="text" placeholder="搜索关键词…" autofocus
                   style="width:100%;height:34px;background:#f2f2f7;border:none;border-radius:10px;
                   padding:0 14px;font-size:14px;outline:none;">
        </div>
        <div id="wx-search-results" style="flex:1;overflow-y:auto;padding:8px 16px;"></div>`;
    shell.appendChild(page);

    page.querySelector('#csp-search-back').addEventListener('click',()=>page.remove());
    const input=page.querySelector('#wx-chat-search-kw');
    const results=page.querySelector('#wx-search-results');
    input.addEventListener('input',()=>{
        const kw=input.value.trim().toLowerCase();
        if(!kw){results.innerHTML='';return;}
        const found=history.filter(m=>{
            const c=typeof m.content==='string'?m.content:(m.isMe?m.content:m.content);
            return c?.toLowerCase().includes(kw);
        });
        if(!found.length){results.innerHTML='<div style="text-align:center;padding:30px;color:#8e8e93;font-size:13px;">未找到相关内容</div>';return;}
        results.innerHTML=found.slice(-20).reverse().map(m=>{
            const isMe=m.role==='user'||m.isMe;
            const txt=m.content||'';
            const highlighted=escHtml(txt).replace(new RegExp(escHtml(kw),'gi'),s=>`<mark style="background:#fff176;border-radius:2px;">${s}</mark>`);
            return `<div style="background:#fff;border-radius:10px;padding:12px 14px;margin-bottom:8px;">
                <div style="font-size:11px;color:${isMe?'#007aff':'#8e8e93'};margin-bottom:4px;">${isMe?'我':'对方'}</div>
                <div style="font-size:14px;color:#333;line-height:1.5;">${highlighted}</div>
            </div>`;
        }).join('');
    });
}

// ==========================================================================
// 群聊
// ==========================================================================
function getGroupSessions() {
    return JSON.parse(localStorage.getItem('s_wx_groups') || '[]');
}
function saveGroupSessions(groups) {
    localStorage.setItem('s_wx_groups', JSON.stringify(groups));
}

function createGroupChat(contactIds) {
    const members = contactIds.map(id => wechatContacts.find(c=>c.id===id)).filter(Boolean);
    const groupName = members.map(c=>c.name).join('、');
    const group = {
        id: `g_${Date.now()}`, name: groupName,
        memberIds: contactIds, history: [], lastTime: nowTime()
    };
    const groups = getGroupSessions();
    groups.unshift(group);
    saveGroupSessions(groups);
    openGroupChat(group.id);
}

function openGroupChat(groupId) {
    const groups = getGroupSessions();
    const group = groups.find(g=>g.id===groupId);
    if (!group) return;
    currentChatSession = { type:'group', id:groupId };
    currentContactId = null;

    ['chats','contacts','discover','me'].forEach(v => {
        const el = document.getElementById(`wx-tab-${v}`);
        if (el) el.style.display = 'none';
    });
    const detailView = document.getElementById('wechat-detail-view');
    if (detailView) detailView.style.display = 'flex';
    document.getElementById('wechat-nav-title').textContent = group.name;
    // 隐藏底部导航栏
    document.querySelector('#app-wechat .wx-bottom-nav')?.classList.add('hidden');

    const msgBox = document.getElementById('wechat-messages');
    if (!msgBox) return;
    msgBox.innerHTML = `<div style="align-self:center;background:rgba(0,0,0,0.06);color:#8e8e93;
         font-size:11px;padding:3px 12px;border-radius:12px;margin-bottom:10px;">
         👥 ${escHtml(group.name)}</div>`;

    (group.history||[]).forEach(m => {
        const contact = wechatContacts.find(c=>c.id===m.senderId);
        if (m.isMe) renderWxBubble(msgBox,'user',m.content,null,null);
        else renderWxBubble(msgBox,'assistant',m.content,contact,null);
    });
    msgBox.scrollTop = msgBox.scrollHeight;
    updateWxNavRight('_chat');
    bindSendButton();
}

async function sendGroupMessage(text) {
    const groups = getGroupSessions();
    const group = groups.find(g=>g.id===currentChatSession.id);
    if (!group) return;

    const msgBox = document.getElementById('wechat-messages');
    const ap = getActiveProfile();
    group.history.push({ isMe:true, content:text, sender: ap?.name||'我', senderId:'me' });
    group.lastTime = nowTime();
    saveGroupSessions(groups);
    renderWxBubble(msgBox,'user',text,null,ap);

    // 随机让1-2个角色回复
    const members = group.memberIds.map(id=>wechatContacts.find(c=>c.id===id)).filter(Boolean);
    const responders = members.sort(()=>Math.random()-0.5).slice(0, 1+Math.floor(Math.random()*2));

    for (const contact of responders) {
        await new Promise(r => setTimeout(r, 500 + Math.random()*800));
        const bubbleId = `sb_${Date.now()}`;
        const avSrc = contact.avatarBase64||'';
        msgBox.innerHTML += `
            <div id="${bubbleId}" style="display:flex;gap:8px;align-self:flex-start;max-width:82%;margin-bottom:10px;">
                ${avatarEl(avSrc,34,'7px',contact.name)}
                <div style="display:flex;flex-direction:column;gap:2px;">
                    <span style="font-size:11px;color:#8e8e93;padding-left:2px;">${escHtml(contact.name)}</span>
                    <div class="stream-bubble" style="background:#fff;padding:9px 13px;border-radius:3px 14px 14px 14px;
                         font-size:14px;color:#111;line-height:1.5;word-break:break-all;
                         box-shadow:0 1px 3px rgba(0,0,0,0.06);">···</div>
                </div>
            </div>`;
        msgBox.scrollTop = msgBox.scrollHeight;
        const bubbleEl = document.querySelector(`#${bubbleId} .stream-bubble`);
        try {
            const history = group.history.filter(m=>!m.isMe||m.content!==text).slice(-10);
            const ctxMsgs = history.map(m=>({ role: m.isMe?'user':'assistant', content:`[${m.sender}]: ${m.content}` }));
            ctxMsgs.push({ role:'user', content:`[${ap?.name||'我'}]: ${text}` });
            const reply = await callAI({
                systemPrompt: [
                    `你是「${contact.name}」，一个真实存在的人，不是AI。`,
                    `你的人设：${contact.systemPrompt||''}`,
                    `这是一个群聊，参与者有：${members.map(c=>c.name).join('、')}。`,
                    '对话风格：口语化，有情绪，有真人语气，禁止AI感和客服语气。',
                    worldBookContext()
                ].filter(Boolean).join('\n'),
                messages: ctxMsgs,
                onChunk: (_,full) => { if(bubbleEl) bubbleEl.textContent=full; msgBox.scrollTop=99999; }
            });
            group.history.push({ isMe:false, content:reply, sender:contact.name, senderId:contact.id });
            saveGroupSessions(groups);
        } catch(err) { if(bubbleEl) bubbleEl.textContent=`❌ ${err.message}`; }
    }
}

// ==========================================================================
// TAB 2: 通讯录
// ==========================================================================
function renderContactsTab() {
    const tab = document.getElementById('wx-tab-contacts');
    if (!tab) return;

    const renderList = () => {
        const listEl = document.getElementById('wx-contacts-list');
        if (!listEl) return;
        if (wechatContacts.length === 0) {
            listEl.innerHTML = `<div style="text-align:center;padding:40px 20px;color:#8e8e93;font-size:13px;line-height:1.8;">
                还没有角色<br>点击右上角 <strong style="color:#07C160;">＋</strong> 创建</div>`;
            return;
        }
        listEl.innerHTML = wechatContacts.map(c => `
            <div style="display:flex;align-items:center;padding:12px 16px;
                 border-bottom:0.5px solid rgba(0,0,0,0.05);background:#fff;cursor:pointer;"
                 data-id="${c.id}" class="wx-contact-row">
                ${avatarEl(c.avatarBase64||'', 42, '8px', c.name)}
                <div style="flex:1;min-width:0;margin-left:12px;">
                    <div style="font-size:15px;font-weight:500;color:#111;">${escHtml(c.name)}</div>
                    <div style="font-size:12px;color:#8e8e93;margin-top:2px;
                         white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:200px;">
                         ${escHtml(c.systemPrompt?.slice(0,30)||'无人设')}…</div>
                </div>
                <button class="wx-del-contact-btn" data-id="${c.id}"
                    style="background:none;border:none;color:#ff3b30;font-size:16px;cursor:pointer;padding:4px;">🗑</button>
            </div>`).join('');

        listEl.querySelectorAll('.wx-contact-row').forEach(row => {
            row.addEventListener('click', e => {
                if (e.target.closest('.wx-del-contact-btn')) return;
                showEditContactModal(row.dataset.id);
            });
        });
        listEl.querySelectorAll('.wx-del-contact-btn').forEach(btn => {
            btn.addEventListener('click', e => {
                e.stopPropagation();
                wechatContacts = wechatContacts.filter(c=>c.id!==btn.dataset.id);
                save.contacts(); renderList();
                showMobileToast('🗑️ 角色已删除');
            });
        });
    };

    tab.innerHTML = `<div id="wx-contacts-list" style="flex:1;overflow-y:auto;background:#f2f2f7;"></div>`;
    renderList();
}

// ── 创建/编辑联系人 Modal（含图片上传）────────────────
function showCreateContactModal(existingId) {
    const shell = document.getElementById('phone-shell');
    document.getElementById('wx-contact-modal')?.remove();
    const existing = existingId ? wechatContacts.find(c=>c.id===existingId) : null;
    let avatarBase64 = existing?.avatarBase64 || '';

    const modal = document.createElement('div');
    modal.id = 'wx-contact-modal';
    modal.style.cssText = `position:absolute;top:0;left:0;width:100%;height:100%;
        background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:flex-end;`;
    modal.innerHTML = `
        <div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;
             padding:20px 16px 30px;animation:wbSlideUp 0.25s ease-out;max-height:92%;overflow-y:auto;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
                <span id="wcm-cancel" style="color:#666;font-size:14px;cursor:pointer;">取消</span>
                <strong>${existing?'编辑角色':'创建角色'}</strong>
                <span id="wcm-save" style="color:#07C160;font-size:14px;font-weight:600;cursor:pointer;">保存</span>
            </div>
            <!-- 头像上传 -->
            <div style="display:flex;justify-content:center;margin-bottom:16px;">
                <div id="wcm-avatar-preview" style="width:72px;height:72px;border-radius:14px;
                     background:#f2f2f7;border:2px dashed #d1d1d6;cursor:pointer;
                     display:flex;flex-direction:column;align-items:center;justify-content:center;
                     overflow:hidden;font-size:12px;color:#8e8e93;gap:4px;">
                    ${avatarBase64
                        ? `<img src="${avatarBase64}" style="width:100%;height:100%;object-fit:cover;">`
                        : `<span style="font-size:26px;">📷</span><span>上传头像</span>`}
                </div>
            </div>
            <div style="background:#fff;border-radius:12px;overflow:hidden;margin-bottom:10px;">
                <div style="padding:12px 14px;border-bottom:0.5px solid #e5e5ea;">
                    <div style="font-size:12px;color:#6d6d72;margin-bottom:4px;">姓名</div>
                    <input id="wcm-name" type="text" maxlength="20" value="${escHtml(existing?.name||'')}"
                           placeholder="角色名字" style="width:100%;border:none;outline:none;font-size:15px;color:#111;">
                </div>
                <div style="padding:12px 14px;border-bottom:0.5px solid #e5e5ea;">
                    <div style="font-size:12px;color:#6d6d72;margin-bottom:4px;">人设（System Prompt）</div>
                    <textarea id="wcm-prompt" rows="5" placeholder="例：你是著名演员林子舒，性格直率内心细腻…"
                        style="width:100%;border:none;outline:none;font-size:13px;color:#333;
                        line-height:1.5;resize:none;background:transparent;">${escHtml(existing?.systemPrompt||'')}</textarea>
                </div>
                <div style="padding:12px 14px;border-bottom:0.5px solid #e5e5ea;">
                    <div style="font-size:12px;color:#6d6d72;margin-bottom:4px;">开场白（可选）</div>
                    <input id="wcm-greeting" type="text" value="${escHtml(existing?.greeting||'')}"
                           placeholder="首次打开会话时显示的第一句话"
                           style="width:100%;border:none;outline:none;font-size:14px;color:#333;">
                </div>
                <div style="padding:12px 14px;">
                    <div style="font-size:12px;color:#6d6d72;margin-bottom:4px;">MiniMax 语音 ID（可选）</div>
                    <input id="wcm-voice" type="text" value="${escHtml(existing?.voiceId||'')}"
                           placeholder="留空则不启用语音"
                           style="width:100%;border:none;outline:none;font-size:13px;color:#333;">
                </div>
            </div>
        </div>`;
    shell.appendChild(modal);

    // 头像点击上传
    modal.querySelector('#wcm-avatar-preview').addEventListener('click', () => {
        pickImage(base64 => {
            avatarBase64 = base64;
            modal.querySelector('#wcm-avatar-preview').innerHTML =
                `<img src="${base64}" style="width:100%;height:100%;object-fit:cover;">`;
        });
    });

    modal.querySelector('#wcm-cancel').addEventListener('click', () => modal.remove());
    modal.addEventListener('click', e => { if(e.target===modal) modal.remove(); });
    modal.querySelector('#wcm-save').addEventListener('click', () => {
        const name     = modal.querySelector('#wcm-name').value.trim();
        const prompt   = modal.querySelector('#wcm-prompt').value.trim();
        const greeting = modal.querySelector('#wcm-greeting').value.trim();
        const voiceId  = modal.querySelector('#wcm-voice').value.trim();
        if (!name) { showMobileToast('⚠️ 请输入姓名'); return; }

        if (existing) {
            Object.assign(existing, { name, systemPrompt:prompt||`你是${name}。`,
                greeting, voiceId, avatarBase64: avatarBase64||existing.avatarBase64 });
        } else {
            wechatContacts.unshift({
                id: `c_${Date.now()}`, name,
                systemPrompt: prompt||`你是${name}，请用自然的风格对话。`,
                greeting, voiceId, avatarBase64, history: []
            });
        }
        save.contacts();
        renderContactsTab();
        renderChatsList();
        modal.remove();
        showMobileToast(`✅ 角色「${name}」${existing?'已更新':'已创建'}！`);
    });
}

function showEditContactModal(id) { showCreateContactModal(id); }

// ==========================================================================
// TAB 3: 发现（朋友圈）
// ==========================================================================
let moments = JSON.parse(localStorage.getItem('s_wx_moments') || '[]');
function saveMoments() { localStorage.setItem('s_wx_moments', JSON.stringify(moments)); }

function renderDiscoverTab() {
    const tab = document.getElementById('wx-tab-discover');
    if (!tab) return;

    const ap = getActiveProfile();
    const bgSrc = localStorage.getItem('s_wx_moments_bg') || '';
    const sig   = localStorage.getItem('s_wx_moments_sig') || '点击编辑个性签名';

    tab.innerHTML = `
        <!-- 顶部封面 -->
        <div id="moments-header" style="position:relative;height:160px;flex-shrink:0;
             background:${bgSrc?'transparent':'linear-gradient(135deg,#1a1a2e,#16213e)'};overflow:hidden;cursor:pointer;">
            ${bgSrc?`<img src="${bgSrc}" style="width:100%;height:100%;object-fit:cover;">`:''}
            <div style="position:absolute;bottom:12px;right:14px;display:flex;align-items:flex-end;gap:10px;">
                <div id="moments-sig" style="color:rgba(255,255,255,0.85);font-size:12px;text-align:right;
                     max-width:180px;line-height:1.4;cursor:pointer;">${escHtml(sig)}</div>
                <div style="flex-shrink:0;">${avatarEl(ap?.avatarBase64||'', 44, '8px', ap?.name||'我')}</div>
            </div>
        </div>
        <!-- 发帖入口 -->
        <div style="display:flex;justify-content:flex-end;padding:8px 14px;background:#f2f2f7;border-bottom:0.5px solid #e5e5ea;flex-shrink:0;">
            <button id="moments-post-btn" style="background:#07C160;color:#fff;border:none;
                    border-radius:8px;padding:6px 14px;font-size:13px;cursor:pointer;font-weight:600;">📷 发朋友圈</button>
        </div>
        <!-- 动态流 -->
        <div id="moments-feed" style="flex:1;overflow-y:auto;background:#f2f2f7;"></div>`;

    // 背景点击换图
    tab.querySelector('#moments-header').addEventListener('click', e => {
        if (e.target.closest('#moments-sig')) return;
        pickImage(base64 => {
            localStorage.setItem('s_wx_moments_bg', base64);
            renderDiscoverTab();
        });
    });

    // 签名点击编辑
    tab.querySelector('#moments-sig').addEventListener('click', e => {
        e.stopPropagation();
        const cur = localStorage.getItem('s_wx_moments_sig') || '';
        const newSig = prompt('编辑个性签名', cur);
        if (newSig !== null) {
            localStorage.setItem('s_wx_moments_sig', newSig);
            tab.querySelector('#moments-sig').textContent = newSig || '点击编辑个性签名';
        }
    });

    // 发帖按钮
    tab.querySelector('#moments-post-btn').addEventListener('click', showMomentsCompose);

    renderMomentsFeed();
}

function renderMomentsFeed() {
    const feed = document.getElementById('moments-feed');
    if (!feed) return;
    if (moments.length === 0) {
        feed.innerHTML = `<div style="text-align:center;padding:50px 20px;color:#8e8e93;font-size:13px;line-height:2;">
            还没有动态<br>点击上方按钮发一条</div>`;
        return;
    }
    feed.innerHTML = moments.map(m => renderMomentCard(m)).join('');
    bindMomentActions();
}

function renderMomentCard(m) {
    const ap = m.authorId === 'me'
        ? (getActiveProfile() || { name:'我', avatarBase64:'' })
        : (wechatContacts.find(c=>c.id===m.authorId) || { name:m.authorName||'角色', avatarBase64:'' });

    const imagesHtml = (m.images||[]).map(src=>
        `<img src="${src}" style="width:80px;height:80px;object-fit:cover;border-radius:4px;margin:2px;">`
    ).join('');

    const likesHtml = m.likes?.length
        ? `<div style="font-size:12px;color:#576b95;padding:4px 0;">❤️ ${escHtml(m.likes.map(l=>l.name).join('、'))}</div>`
        : '';

    const commentsHtml = (m.comments||[]).map(c=>`
        <div style="font-size:13px;color:#333;line-height:1.5;">
            <span style="color:#576b95;font-weight:600;">${escHtml(c.name)}：</span>${escHtml(c.content)}
        </div>`).join('');

    return `<div class="moment-card" data-mid="${m.id}"
         style="background:#fff;padding:14px 14px 10px;margin-bottom:8px;display:flex;gap:10px;">
        <div style="flex-shrink:0;">${avatarEl(ap.avatarBase64||'', 40, '6px', ap.name)}</div>
        <div style="flex:1;min-width:0;">
            <div style="font-size:14px;font-weight:600;color:#576b95;margin-bottom:6px;">${escHtml(ap.name)}</div>
            <div style="font-size:14px;color:#111;line-height:1.6;margin-bottom:6px;word-break:break-all;">${escHtml(m.content)}</div>
            ${imagesHtml?`<div style="display:flex;flex-wrap:wrap;gap:2px;margin-bottom:6px;">${imagesHtml}</div>`:''}
            ${m.location?`<div style="font-size:12px;color:#8e8e93;margin-bottom:4px;">📍 ${escHtml(m.location)}</div>`:''}
            <div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px;">
                <span style="font-size:11px;color:#c7c7cc;">${m.time}</span>
                <div style="display:flex;gap:12px;">
                    <button class="moment-like-btn" data-mid="${m.id}" style="background:none;border:none;font-size:12px;color:#576b95;cursor:pointer;">👍 赞</button>
                    <button class="moment-comment-btn" data-mid="${m.id}" style="background:none;border:none;font-size:12px;color:#576b95;cursor:pointer;">💬 评论</button>
                    <button class="moment-regen-btn" data-mid="${m.id}" style="background:none;border:none;font-size:12px;color:#576b95;cursor:pointer;">🔄</button>
                    ${m.authorId==='me'?`<button class="moment-del-btn" data-mid="${m.id}" style="background:none;border:none;font-size:12px;color:#ff3b30;cursor:pointer;">🗑</button>`:''}
                </div>
            </div>
            ${likesHtml||commentsHtml?`
            <div style="background:#f2f2f7;border-radius:4px;padding:6px 8px;margin-top:6px;">
                ${likesHtml}
                ${commentsHtml}
            </div>`:''}
            <!-- 评论输入框（展开时显示）-->
            <div class="moment-comment-box" data-mid="${m.id}" style="display:none;margin-top:8px;display:none;">
                <div style="display:flex;gap:6px;">
                    <input type="text" class="moment-comment-input" placeholder="评论…"
                           style="flex:1;border:0.5px solid #e5e5ea;border-radius:16px;padding:6px 12px;font-size:13px;outline:none;">
                    <button class="moment-comment-send" data-mid="${m.id}"
                            style="background:#07C160;color:#fff;border:none;border-radius:16px;
                            padding:6px 12px;font-size:12px;cursor:pointer;">发送</button>
                </div>
            </div>
        </div>
    </div>`;
}

function bindMomentActions() {
    const feed = document.getElementById('moments-feed');
    if (!feed) return;

    feed.querySelectorAll('.moment-like-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const m = moments.find(x=>x.id===btn.dataset.mid);
            if (!m) return;
            m.likes = m.likes||[];
            const ap = getActiveProfile();
            const myName = ap?.name||'我';
            const idx = m.likes.findIndex(l=>l.name===myName);
            if (idx>=0) m.likes.splice(idx,1); else m.likes.push({name:myName});
            saveMoments(); renderMomentsFeed();
        });
    });

    feed.querySelectorAll('.moment-comment-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const box = feed.querySelector(`.moment-comment-box[data-mid="${btn.dataset.mid}"]`);
            if (box) box.style.display = box.style.display==='none'?'block':'none';
        });
    });

    feed.querySelectorAll('.moment-comment-send').forEach(btn => {
        btn.addEventListener('click', () => {
            const input = feed.querySelector(`.moment-comment-box[data-mid="${btn.dataset.mid}"] .moment-comment-input`);
            const text = input?.value.trim(); if(!text) return;
            const m = moments.find(x=>x.id===btn.dataset.mid); if(!m) return;
            m.comments = m.comments||[];
            const ap = getActiveProfile();
            m.comments.push({ name:ap?.name||'我', content:text });
            if(input) input.value='';
            saveMoments(); renderMomentsFeed();
        });
    });

    feed.querySelectorAll('.moment-del-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            moments = moments.filter(x=>x.id!==btn.dataset.mid);
            saveMoments(); renderMomentsFeed();
            showMobileToast('🗑️ 已删除');
        });
    });

    feed.querySelectorAll('.moment-regen-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
            const m = moments.find(x=>x.id===btn.dataset.mid); if(!m) return;
            btn.textContent='⏳'; btn.disabled=true;
            try {
                const contact = wechatContacts.find(c=>c.id===m.authorId);
                const raw = await callAI({
                    systemPrompt: (contact?.systemPrompt||'你是一个用户') + worldBookContext(),
                    messages:[{role:'user',content:'请重新写一条朋友圈动态（不超过100字，自然真实）'}]
                });
                m.content = raw.trim();
                saveMoments(); renderMomentsFeed();
            } catch(e) { showMobileToast(`❌ ${e.message}`); }
            btn.textContent='🔄'; btn.disabled=false;
        });
    });
}

// ── 朋友圈发帖页 ──────────────────────────────────────
function showMomentsCompose() {
    const shell = document.getElementById('phone-shell');
    document.getElementById('moments-compose-page')?.remove();
    const ap = getActiveProfile();
    let uploadedImages = [];
    let atIds = [];

    const page = document.createElement('div');
    page.id = 'moments-compose-page';
    page.style.cssText = `position:absolute;top:0;left:0;width:100%;height:100%;
        background:#f2f2f7;z-index:2000;display:flex;flex-direction:column;animation:slideInRight 0.25s ease-out;`;

    const locationPresets = ['北京','上海','成都','杭州','广州','深圳','武汉','南京'];

    page.innerHTML = `
        <div class="app-nav" style="background:#fff;border-bottom:0.5px solid #e1e1e1;">
            <button id="mc-back" style="background:none;border:none;color:#07C160;font-size:16px;cursor:pointer;">取消</button>
            <div style="font-size:15px;font-weight:600;">发朋友圈</div>
            <button id="mc-submit" style="background:#07C160;color:#fff;border:none;border-radius:8px;
                    padding:6px 14px;font-size:13px;cursor:pointer;font-weight:600;">发表</button>
        </div>
        <div style="flex:1;overflow-y:auto;padding:12px 16px;">
            <!-- 正文 -->
            <div style="background:#fff;border-radius:12px;padding:12px;margin-bottom:10px;">
                <textarea id="mc-text" rows="5" placeholder="这一刻，想说什么…"
                    style="width:100%;border:none;outline:none;font-size:15px;color:#111;
                    line-height:1.6;resize:none;background:transparent;"></textarea>
                <div id="mc-images-preview" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;"></div>
            </div>
            <div style="background:#fff;border-radius:12px;overflow:hidden;margin-bottom:10px;">
                <!-- 图片 -->
                <div id="mc-add-img" style="display:flex;align-items:center;padding:13px 16px;
                     border-bottom:0.5px solid #f2f2f7;cursor:pointer;">
                    <span style="font-size:18px;margin-right:12px;">🖼️</span>
                    <span style="font-size:14px;color:#111;">发表图片</span>
                    <span style="margin-left:auto;color:#c4c4c6;">›</span>
                </div>
                <!-- 位置 -->
                <div style="padding:13px 16px;border-bottom:0.5px solid #f2f2f7;">
                    <div style="display:flex;align-items:center;margin-bottom:8px;">
                        <span style="font-size:18px;margin-right:12px;">📍</span>
                        <span style="font-size:14px;color:#111;">所在位置</span>
                    </div>
                    <div style="display:flex;flex-wrap:wrap;gap:6px;">
                        ${locationPresets.map(loc=>`<button class="mc-loc-btn" data-loc="${loc}"
                            style="background:#f2f2f7;border:none;border-radius:16px;padding:5px 12px;
                            font-size:12px;color:#333;cursor:pointer;">${loc}</button>`).join('')}
                        <input id="mc-loc-custom" type="text" placeholder="自定义"
                               style="border:0.5px solid #e5e5ea;border-radius:16px;padding:5px 10px;
                               font-size:12px;outline:none;width:70px;">
                    </div>
                </div>
                <!-- 提醒谁看（Checkbox重构） -->
                <div style="padding:13px 16px;border-bottom:0.5px solid #f2f2f7;">
                    <div style="display:flex;align-items:center;margin-bottom:8px;">
                        <span style="font-size:18px;margin-right:12px;">@</span>
                        <span style="font-size:14px;color:#111;">提醒谁看</span>
                    </div>
                    <div id="mc-at-list" style="display:flex;flex-direction:column;gap:6px;">
                        ${wechatContacts.map(c=>`
                            <label style="display:flex;align-items:center;gap:10px;cursor:pointer;">
                                <div class="mc-at-checkbox" data-id="${c.id}"
                                     style="width:20px;height:20px;border-radius:50%;border:2px solid #d1d1d6;
                                     flex-shrink:0;display:flex;align-items:center;justify-content:center;
                                     transition:all 0.15s;cursor:pointer;"></div>
                                <span style="font-size:14px;color:#111;">${escHtml(c.name)}</span>
                            </label>`).join('')}
                    </div>
                </div>
                <!-- 可见范围 -->
                <div style="padding:13px 16px;">
                    <div style="display:flex;align-items:center;margin-bottom:8px;">
                        <span style="font-size:18px;margin-right:12px;">👁️</span>
                        <span style="font-size:14px;color:#111;">可见范围</span>
                    </div>
                    <div id="mc-visibility-opts" style="display:flex;gap:8px;flex-wrap:wrap;">
                        ${[['public','公开'],['private','仅自己'],['selected','指定角色']].map(([val,label],i)=>`
                            <button class="mc-vis-btn" data-val="${val}"
                                style="background:${i===0?'#07C160':'#f2f2f7'};color:${i===0?'#fff':'#333'};
                                border:none;border-radius:16px;padding:6px 14px;font-size:13px;cursor:pointer;">
                                ${label}</button>`).join('')}
                    </div>
                    <!-- 指定角色选择（初始隐藏）-->
                    <div id="mc-selected-roles" style="display:none;margin-top:8px;">
                        <div style="font-size:12px;color:#6d6d72;margin-bottom:6px;">选择可见角色：</div>
                        <div id="mc-selected-role-list" style="display:flex;flex-direction:column;gap:6px;">
                            ${wechatContacts.map(c=>`
                                <label style="display:flex;align-items:center;gap:10px;cursor:pointer;">
                                    <div class="mc-vis-checkbox" data-id="${c.id}"
                                         style="width:20px;height:20px;border-radius:4px;border:2px solid #d1d1d6;
                                         flex-shrink:0;display:flex;align-items:center;justify-content:center;
                                         transition:all 0.15s;cursor:pointer;"></div>
                                    <span style="font-size:14px;color:#111;">${escHtml(c.name)}</span>
                                </label>`).join('')}
                        </div>
                        <button id="mc-vis-confirm" style="margin-top:10px;width:100%;height:36px;
                                background:#07C160;color:#fff;border:none;border-radius:8px;
                                font-size:14px;cursor:pointer;font-weight:600;">确定</button>
                    </div>
                </div>
            </div>
        </div>`;
    shell.appendChild(page);

    let selectedLoc = '';
    let visibility = 'public';
    let visibleToIds = [];

    page.querySelector('#mc-back').addEventListener('click', () => page.remove());

    // 图片上传
    page.querySelector('#mc-add-img').addEventListener('click', () => {
        pickImage(base64 => {
            uploadedImages.push(base64);
            page.querySelector('#mc-images-preview').innerHTML +=
                `<img src="${base64}" style="width:72px;height:72px;object-fit:cover;border-radius:6px;">`;
        });
    });

    // 位置
    page.querySelectorAll('.mc-loc-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            page.querySelectorAll('.mc-loc-btn').forEach(b=>b.style.background='#f2f2f7');
            btn.style.background='#d4f5e0'; selectedLoc=btn.dataset.loc;
        });
    });

    // 提醒谁看 checkbox
    page.querySelectorAll('.mc-at-checkbox').forEach(box => {
        box.addEventListener('click', () => {
            const id = box.dataset.id;
            const selected = atIds.includes(id);
            if (selected) {
                atIds = atIds.filter(x=>x!==id);
                box.style.background=''; box.style.borderColor='#d1d1d6'; box.innerHTML='';
            } else {
                atIds.push(id);
                box.style.background='#07C160'; box.style.borderColor='#07C160';
                box.innerHTML='<span style="color:#fff;font-size:12px;">✓</span>';
            }
        });
    });

    // 可见范围选择
    page.querySelectorAll('.mc-vis-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            page.querySelectorAll('.mc-vis-btn').forEach(b=>{b.style.background='#f2f2f7';b.style.color='#333';});
            btn.style.background='#07C160'; btn.style.color='#fff';
            visibility = btn.dataset.val;
            page.querySelector('#mc-selected-roles').style.display = visibility==='selected'?'block':'none';
        });
    });

    // 指定角色 checkbox
    page.querySelectorAll('.mc-vis-checkbox').forEach(box => {
        box.addEventListener('click', () => {
            const id = box.dataset.id;
            const sel = visibleToIds.includes(id);
            if (sel) {
                visibleToIds = visibleToIds.filter(x=>x!==id);
                box.style.background=''; box.style.borderColor='#d1d1d6'; box.innerHTML='';
            } else {
                visibleToIds.push(id);
                box.style.background='#07C160'; box.style.borderColor='#07C160';
                box.innerHTML='<span style="color:#fff;font-size:11px;">✓</span>';
            }
        });
    });

    // 指定角色确定按钮
    page.querySelector('#mc-vis-confirm')?.addEventListener('click', () => {
        page.querySelector('#mc-selected-roles').style.display = 'none';
        showMobileToast(`✅ 已选 ${visibleToIds.length} 个角色可见`);
    });

    // 发表
    page.querySelector('#mc-submit').addEventListener('click', () => {
        const text = page.querySelector('#mc-text').value.trim();
        if (!text && uploadedImages.length===0) { showMobileToast('⚠️ 请输入内容或添加图片'); return; }
        const customLoc = page.querySelector('#mc-loc-custom').value.trim();

        const newMoment = {
            id: `m_${Date.now()}`, authorId:'me',
            content:text, images:uploadedImages,
            location: customLoc||selectedLoc, atIds,
            visibility, visibleToIds: visibility==='selected'?visibleToIds:[],
            time: nowTime(), likes:[], comments:[]
        };
        moments.unshift(newMoment);
        saveMoments(); page.remove();

        // 发布后：随机1-3个角色自动AI评论
        autoMomentCommentByRoles(newMoment.id);

        // @到的角色额外评论
        if (atIds.length > 0) autoRoleComment(newMoment.id, atIds);

        // 自动发帖
        if (momentAutoPost) setTimeout(() => triggerAutoMomentPost(), 2000+Math.random()*3000);

        renderDiscoverTab();
        showMobileToast('✅ 已发布朋友圈！');
    });
}

// 发帖后随机角色自动评论（1~3个）
async function autoMomentCommentByRoles(momentId) {
    if (wechatContacts.length === 0) return;
    const m = moments.find(x=>x.id===momentId); if(!m) return;
    const ap = getActiveProfile();
    const count = 1 + Math.floor(Math.random() * Math.min(2, wechatContacts.length));
    const respondents = [...wechatContacts].sort(()=>Math.random()-0.5).slice(0, count);

    for (const contact of respondents) {
        await new Promise(r=>setTimeout(r, 800+Math.random()*1200));
        try {
            const chatCtx = getRecentChatContext();
            const reply = await callAI({
                systemPrompt: [
                    `你是「${contact.name}」，一个真实存在的人，不是AI。`,
                    `你的人设：${contact.systemPrompt||''}`,
                    '评论风格：口语化，有情绪，15-40字，像真实朋友圈评论，禁止AI感。',
                    worldBookContext(), chatCtx
                ].filter(Boolean).join('\n'),
                messages:[{role:'user',content:
                    `${ap?.name||'朋友'}发了朋友圈：「${m.content}」\n以你的身份写一条15-40字的口语化真实评论，有情绪有真人感。`}]
            });
            m.comments = m.comments||[];
            m.comments.push({ name:contact.name, content:reply.trim() });
            saveMoments(); renderMomentsFeed();
        } catch(e) { /* 静默 */ }
    }
}

async function autoRoleComment(momentId, roleIds) {
    const m = moments.find(x=>x.id===momentId); if(!m) return;
    for (const rid of roleIds) {
        const contact = wechatContacts.find(c=>c.id===rid); if(!contact) continue;
        try {
            const ap = getActiveProfile();
            const reply = await callAI({
                systemPrompt: contact.systemPrompt + worldBookContext(),
                messages:[{role:'user',content:`看到${ap?.name||'朋友'}发了一条朋友圈：「${m.content}」，请用10-20字写一条自然真实的评论回复`}]
            });
            m.comments = m.comments||[];
            m.comments.push({ name:contact.name, content:reply.trim() });
            saveMoments(); renderMomentsFeed();
        } catch(e) { /* 静默 */ }
    }
}

async function triggerAutoMomentPost() {
    if (wechatContacts.length===0) return;
    const contact = wechatContacts[Math.floor(Math.random()*wechatContacts.length)];
    try {
        const raw = await callAI({
            systemPrompt: contact.systemPrompt + worldBookContext(),
            messages:[{role:'user',content:'请以你的身份发一条朋友圈动态，不超过80字，自然真实'}]
        });
        moments.unshift({
            id:`m_${Date.now()}`, authorId:contact.id, authorName:contact.name,
            content:raw.trim(), images:[], time:nowTime(), likes:[], comments:[]
        });
        saveMoments(); renderMomentsFeed();
        showMobileToast(`💬 ${contact.name} 发了一条朋友圈`);
    } catch(e) { /* 静默 */ }
}

// ── 朋友圈设置弹窗 ────────────────────────────────────
function showMomentsSettings() {
    const shell = document.getElementById('phone-shell');
    document.getElementById('moments-settings-modal')?.remove();

    const modal = document.createElement('div');
    modal.id = 'moments-settings-modal';
    modal.style.cssText = `position:absolute;top:0;left:0;width:100%;height:100%;
        background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:flex-end;`;

    const contactOptions = wechatContacts.map(c=>
        `<option value="${c.id}">${escHtml(c.name)}</option>`).join('');

    modal.innerHTML = `
        <div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;
             padding:20px 16px 30px;animation:wbSlideUp 0.25s ease-out;max-height:70%;overflow-y:auto;">
            <div style="font-size:16px;font-weight:600;text-align:center;margin-bottom:16px;">朋友圈设置</div>
            <div style="background:#fff;border-radius:12px;overflow:hidden;margin-bottom:10px;">
                <!-- 指定角色生成 -->
                <div style="padding:14px 16px;border-bottom:0.5px solid #f2f2f7;">
                    <div style="font-size:14px;color:#111;margin-bottom:8px;">🎭 指定角色立刻发朋友圈</div>
                    <select id="ms-role-select" style="width:100%;border:0.5px solid #e5e5ea;border-radius:8px;padding:6px;font-size:13px;outline:none;">
                        ${contactOptions||'<option disabled>暂无角色</option>'}
                    </select>
                    <button id="ms-force-post" style="width:100%;margin-top:8px;height:36px;background:#07C160;color:#fff;
                            border:none;border-radius:8px;font-size:13px;cursor:pointer;font-weight:600;">立刻发一条</button>
                </div>
                <!-- 自动发朋友圈 -->
                <div style="padding:14px 16px;display:flex;align-items:center;">
                    <div style="flex:1;">
                        <div style="font-size:14px;color:#111;">🤖 角色自动发朋友圈</div>
                        <div style="font-size:12px;color:#8e8e93;margin-top:2px;">开启后，触发事件时角色有概率自动发帖</div>
                    </div>
                    <label style="position:relative;display:inline-block;width:44px;height:26px;flex-shrink:0;">
                        <input type="checkbox" id="ms-auto-toggle" ${momentAutoPost?'checked':''} style="opacity:0;width:0;height:0;">
                        <span id="ms-toggle-track" style="position:absolute;cursor:pointer;top:0;left:0;right:0;bottom:0;
                              background:${momentAutoPost?'#07C160':'#ccc'};border-radius:26px;transition:0.3s;">
                            <span style="position:absolute;height:20px;width:20px;left:${momentAutoPost?'20px':'3px'};
                                  bottom:3px;background:#fff;border-radius:50%;transition:0.3s;"></span>
                        </span>
                    </label>
                </div>
            </div>
            <button id="ms-close" style="width:100%;height:44px;background:#fff;border:none;
                    border-radius:12px;font-size:15px;color:#ff3b30;cursor:pointer;">关闭</button>
        </div>`;
    shell.appendChild(modal);

    modal.querySelector('#ms-close').addEventListener('click', () => modal.remove());
    modal.addEventListener('click', e => { if(e.target===modal) modal.remove(); });

    // 自动发帖 toggle
    modal.querySelector('#ms-auto-toggle').addEventListener('change', function() {
        momentAutoPost = this.checked;
        localStorage.setItem('s_wx_moment_auto', JSON.stringify(momentAutoPost));
        const track = modal.querySelector('#ms-toggle-track');
        track.style.background = momentAutoPost?'#07C160':'#ccc';
        track.querySelector('span').style.left = momentAutoPost?'20px':'3px';
    });

    // 强制发帖
    modal.querySelector('#ms-force-post').addEventListener('click', async () => {
        const roleId = modal.querySelector('#ms-role-select').value;
        const contact = wechatContacts.find(c=>c.id===roleId);
        if (!contact) return;
        const btn = modal.querySelector('#ms-force-post');
        btn.textContent='🤖 生成中…'; btn.disabled=true;
        try {
            const raw = await callAI({
                systemPrompt: contact.systemPrompt + worldBookContext(),
                messages:[{role:'user',content:'请以你的身份发一条朋友圈动态（不超过80字，口语化，自然真实）'}]
            });
            moments.unshift({
                id:`m_${Date.now()}`, authorId:contact.id, authorName:contact.name,
                content:raw.trim(), images:[], time:nowTime(), likes:[], comments:[]
            });
            saveMoments(); renderMomentsFeed(); modal.remove();
            showMobileToast(`✅ ${contact.name} 发了一条朋友圈！`);
        } catch(e) {
            showMobileToast(`❌ ${e.message}`);
            btn.textContent='立刻发一条'; btn.disabled=false;
        }
    });
}

// ==========================================================================
// TAB 4: 我
// ==========================================================================
function renderMeTab() {
    const tab = document.getElementById('wx-tab-me');
    if (!tab) return;
    const ap = getActiveProfile();

    tab.innerHTML = `
        <!-- 个人信息头部 -->
        <div style="background:#fff;padding:20px 16px;display:flex;align-items:center;gap:14px;
             border-bottom:0.5px solid #f2f2f7;margin-bottom:8px;flex-shrink:0;">
            <div style="flex-shrink:0;">${avatarEl(ap?.avatarBase64||'', 56, '12px', ap?.name||'我')}</div>
            <div style="flex:1;">
                <div style="font-size:17px;font-weight:600;color:#111;">${escHtml(ap?.name||'未设置档案')}</div>
                <div style="font-size:12px;color:#8e8e93;margin-top:3px;line-height:1.4;
                     display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">
                     ${escHtml(ap?.systemPrompt||'点击下方创建身份档案')}</div>
            </div>
        </div>
        <!-- 菜单项 -->
        <div style="flex:1;overflow-y:auto;">
            <div style="background:#fff;border-radius:12px;margin:0 16px 12px;overflow:hidden;">
                <div id="me-wallet" class="wx-me-menu-row">
                    <span style="font-size:20px;margin-right:12px;">💰</span>
                    <span style="font-size:15px;color:#111;">钱包</span>
                    <span style="margin-left:auto;color:#c4c4c6;font-size:20px;">›</span>
                </div>
                <div id="me-my-roles" class="wx-me-menu-row" style="border-top:0.5px solid #f2f2f7;">
                    <span style="font-size:20px;margin-right:12px;">🎭</span>
                    <span style="font-size:15px;color:#111;">我的角色</span>
                    <span style="margin-left:auto;color:#c4c4c6;font-size:20px;">›</span>
                </div>
                <div id="me-stickers" class="wx-me-menu-row" style="border-top:0.5px solid #f2f2f7;">
                    <span style="font-size:20px;margin-right:12px;">😄</span>
                    <span style="font-size:15px;color:#111;">表情包</span>
                    <span style="margin-left:auto;color:#c4c4c6;font-size:20px;">›</span>
                </div>
            </div>
        </div>`;

    tab.querySelectorAll('.wx-me-menu-row').forEach(r => {
        r.style.cssText += 'display:flex;align-items:center;padding:14px 16px;cursor:pointer;';
        r.addEventListener('mousedown', () => r.style.background='#f5f5f5');
        r.addEventListener('mouseup',   () => r.style.background='');
    });

    tab.querySelector('#me-wallet').addEventListener('click', showWalletModal);
    tab.querySelector('#me-my-roles').addEventListener('click', showMyRolesModal);
    tab.querySelector('#me-stickers').addEventListener('click', showStickersModal);
}

// 3. 钱包：实时余额 + 账单记录
function getWallet() {
    const w=JSON.parse(localStorage.getItem('wx_wallet')||'null');
    if(!w) {
        const init={balance:7936, records:[]};
        localStorage.setItem('wx_wallet',JSON.stringify(init));
        return init;
    }
    return w;
}
function saveWallet(w){ localStorage.setItem('wx_wallet',JSON.stringify(w)); }

function showWalletModal() {
    const shell = document.getElementById('phone-shell');
    document.getElementById('wx-wallet-modal')?.remove();
    const wallet=getWallet();
    const modal = document.createElement('div');
    modal.id = 'wx-wallet-modal';
    modal.style.cssText = `position:absolute;top:0;left:0;width:100%;height:100%;
        background:#f2f2f7;z-index:3000;display:flex;flex-direction:column;animation:slideInRight 0.25s ease-out;`;

    const billHtml=wallet.records.length
        ? wallet.records.slice(0,20).map(r=>`
            <div style="display:flex;align-items:center;padding:12px 16px;border-bottom:0.5px solid #f2f2f7;background:#fff;">
                <div style="flex:1;">
                    <div style="font-size:14px;color:#111;">${escHtml(r.type)}${r.note?` · ${escHtml(r.note)}`:''}</div>
                    <div style="font-size:11px;color:#8e8e93;margin-top:2px;">${r.time||''}</div>
                </div>
                <div style="font-size:15px;font-weight:600;color:${r.amount<0?'#ff3b30':'#34c759'};">
                    ${r.amount>0?'+':''}¥${Math.abs(r.amount).toFixed(2)}
                </div>
            </div>`).join('')
        : '<div style="text-align:center;padding:20px;font-size:13px;color:#8e8e93;">暂无账单记录</div>';

    modal.innerHTML=`
        <div class="app-nav" style="background:#07C160;border-bottom:none;">
            <button onclick="document.getElementById('wx-wallet-modal').remove()"
                    style="background:none;border:none;color:#fff;font-size:16px;cursor:pointer;">‹ 返回</button>
            <div style="font-size:17px;font-weight:600;color:#fff;">微信钱包</div>
            <div style="width:45px;"></div>
        </div>
        <!-- 余额卡 -->
        <div style="background:linear-gradient(135deg,#07C160,#059a4e);padding:24px;text-align:center;flex-shrink:0;">
            <div style="font-size:12px;color:rgba(255,255,255,0.8);margin-bottom:8px;">零钱余额（元）</div>
            <div style="font-size:40px;font-weight:700;color:#fff;">¥ ${wallet.balance.toFixed(2)}</div>
        </div>
        <!-- 功能入口 -->
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr 1fr;background:#fff;
             border-bottom:0.5px solid #f2f2f7;flex-shrink:0;">
            ${[['收付款','💳'],['转账','↗️'],['红包','🧧'],['零钱通','📈']].map(([l,i])=>`
            <div style="padding:16px 0;text-align:center;cursor:pointer;border-right:0.5px solid #f2f2f7;">
                <div style="font-size:22px;">${i}</div>
                <div style="font-size:11px;color:#555;margin-top:4px;">${l}</div>
            </div>`).join('')}
        </div>
        <!-- 账单 -->
        <div style="font-size:12px;color:#6d6d72;padding:10px 16px 4px;flex-shrink:0;">账单记录</div>
        <div style="flex:1;overflow-y:auto;">${billHtml}</div>`;
    shell.appendChild(modal);
}

function showMyRolesModal() {
    const shell = document.getElementById('phone-shell');
    document.getElementById('wx-myroles-modal')?.remove();
    const modal = document.createElement('div');
    modal.id = 'wx-myroles-modal';
    modal.style.cssText = `position:absolute;top:0;left:0;width:100%;height:100%;
        background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:flex-end;`;

    const renderProfiles = () => {
        const list = modal.querySelector('#myroles-list');
        if (!list) return;
        list.innerHTML = myProfiles.map(p => `
            <div style="display:flex;align-items:center;padding:12px 16px;
                 border-bottom:0.5px solid #f2f2f7;${p.id===activeProfileId?'background:#f0fff4':''}">
                <div style="flex-shrink:0;margin-right:10px;">${avatarEl(p.avatarBase64||'',38,'8px',p.name)}</div>
                <div style="flex:1;min-width:0;">
                    <div style="font-size:14px;font-weight:500;">${escHtml(p.name)}
                        ${p.id===activeProfileId?'<span style="background:#34c759;color:#fff;font-size:9px;padding:1px 5px;border-radius:4px;margin-left:4px;">当前</span>':''}
                    </div>
                    <div style="font-size:11px;color:#8e8e93;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:150px;">${escHtml(p.systemPrompt||'无人设')}</div>
                </div>
                <div style="display:flex;gap:4px;flex-shrink:0;">
                    <button class="mr-edit" data-id="${p.id}" style="background:#ff9500;color:#fff;border:none;padding:4px 8px;border-radius:6px;font-size:11px;cursor:pointer;">编辑</button>
                    <button class="mr-switch" data-id="${p.id}" style="background:#34c759;color:#fff;border:none;padding:4px 8px;border-radius:6px;font-size:11px;cursor:pointer;">切换</button>
                    <button class="mr-del" data-id="${p.id}" style="background:#ff3b30;color:#fff;border:none;padding:4px 8px;border-radius:6px;font-size:11px;cursor:pointer;">删除</button>
                </div>
            </div>`).join('');
        list.querySelectorAll('.mr-edit').forEach(btn => {
            btn.addEventListener('click', () => {
                modal.remove();
                showEditProfileModal(btn.dataset.id, () => showMyRolesModal());
            });
        });
        list.querySelectorAll('.mr-switch').forEach(btn => {
            btn.addEventListener('click', () => {
                activeProfileId = btn.dataset.id; save.profiles(); renderProfiles();
                showMobileToast(`🔄 已切换至「${myProfiles.find(p=>p.id===activeProfileId)?.name}」`);
            });
        });
        list.querySelectorAll('.mr-del').forEach(btn => {
            btn.addEventListener('click', () => {
                myProfiles = myProfiles.filter(p=>p.id!==btn.dataset.id);
                if(activeProfileId===btn.dataset.id) activeProfileId=myProfiles[0]?.id||null;
                save.profiles(); renderProfiles();
            });
        });
    };

    modal.innerHTML = `
        <div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;
             padding:20px 16px 30px;animation:wbSlideUp 0.25s ease-out;max-height:88%;overflow-y:auto;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
                <span id="mr-close" style="color:#666;font-size:14px;cursor:pointer;">关闭</span>
                <strong>我的角色</strong>
                <span id="mr-add" style="color:#07C160;font-size:14px;font-weight:600;cursor:pointer;">＋ 新建</span>
            </div>
            <div id="myroles-list" style="background:#fff;border-radius:12px;overflow:hidden;margin-bottom:10px;"></div>
        </div>`;
    shell.appendChild(modal);
    renderProfiles();
    modal.querySelector('#mr-close').addEventListener('click', () => modal.remove());
    modal.addEventListener('click', e => { if(e.target===modal) modal.remove(); });
    modal.querySelector('#mr-add').addEventListener('click', () => {
        modal.remove();
        showCreateProfileModal(() => showMyRolesModal());
    });
}

function showStickersModal() {
    const shell = document.getElementById('phone-shell');
    document.getElementById('wx-stickers-modal')?.remove();
    const emojis = ['😂','🥹','😭','🤣','😍','🥰','😘','😅','🤔','😏','🙃','😤','🤯','🥳','😴',
                    '🫡','🫠','🥸','🤩','😎','🤡','👻','💀','🎉','🔥','💯','✨','💪','🙏','❤️'];
    const modal = document.createElement('div');
    modal.id = 'wx-stickers-modal';
    modal.style.cssText = `position:absolute;top:0;left:0;width:100%;height:100%;
        background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:flex-end;`;
    modal.innerHTML = `
        <div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;
             padding:20px 16px 30px;animation:wbSlideUp 0.25s ease-out;">
            <div style="font-size:16px;font-weight:600;text-align:center;margin-bottom:14px;">表情包收藏</div>
            <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-bottom:16px;">
                ${emojis.map(e=>`<div style="width:44px;height:44px;font-size:28px;display:flex;
                    align-items:center;justify-content:center;cursor:pointer;">${e}</div>`).join('')}
            </div>
            <button id="stickers-close" style="width:100%;height:44px;background:#fff;border:none;
                    border-radius:12px;font-size:15px;color:#ff3b30;cursor:pointer;">关闭</button>
        </div>`;
    shell.appendChild(modal);
    modal.querySelector('#stickers-close').addEventListener('click', () => modal.remove());
    modal.addEventListener('click', e => { if(e.target===modal) modal.remove(); });
}

// ── 创建"我"的身份档案（含图片上传）────────────────
function showCreateProfileModal(callback) {
    const shell = document.getElementById('phone-shell');
    document.getElementById('create-profile-modal')?.remove();
    let avatarBase64 = '';

    const modal = document.createElement('div');
    modal.id = 'create-profile-modal';
    modal.style.cssText = `position:absolute;top:0;left:0;width:100%;height:100%;
        background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:flex-end;`;
    modal.innerHTML = `
        <div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;
             padding:20px 16px 30px;animation:wbSlideUp 0.25s ease-out;max-height:88%;overflow-y:auto;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
                <span id="cpm-cancel" style="color:#666;font-size:14px;cursor:pointer;">取消</span>
                <strong>创建身份档案</strong>
                <span id="cpm-save" style="color:#007aff;font-size:14px;font-weight:600;cursor:pointer;">保存</span>
            </div>
            <!-- 头像上传 -->
            <div style="display:flex;justify-content:center;margin-bottom:16px;">
                <div id="cpm-avatar-preview" style="width:72px;height:72px;border-radius:14px;
                     background:#f2f2f7;border:2px dashed #d1d1d6;cursor:pointer;
                     display:flex;flex-direction:column;align-items:center;justify-content:center;
                     overflow:hidden;font-size:12px;color:#8e8e93;gap:4px;">
                    <span style="font-size:26px;">📷</span><span>上传头像</span>
                </div>
            </div>
            <div style="background:#fff;border-radius:12px;overflow:hidden;margin-bottom:10px;">
                <div style="padding:12px 14px;border-bottom:0.5px solid #e5e5ea;">
                    <div style="font-size:12px;color:#6d6d72;margin-bottom:4px;">身份名称</div>
                    <input id="cpm-name" type="text" maxlength="20" placeholder="例：我的大号"
                           style="width:100%;border:none;outline:none;font-size:15px;color:#111;">
                </div>
                <div style="padding:12px 14px;">
                    <div style="font-size:12px;color:#6d6d72;margin-bottom:4px;">人设描述（全局影响AI生成）</div>
                    <textarea id="cpm-prompt" rows="5"
                        placeholder="例：我是S-Project工作室负责人，女，25岁，粉丝昵称：舒宝。"
                        style="width:100%;border:none;outline:none;font-size:13px;color:#333;
                        line-height:1.5;resize:none;background:transparent;"></textarea>
                </div>
            </div>
        </div>`;
    shell.appendChild(modal);

    modal.querySelector('#cpm-avatar-preview').addEventListener('click', () => {
        pickImage(base64 => {
            avatarBase64 = base64;
            modal.querySelector('#cpm-avatar-preview').innerHTML =
                `<img src="${base64}" style="width:100%;height:100%;object-fit:cover;">`;
        });
    });

    modal.querySelector('#cpm-cancel').addEventListener('click', () => modal.remove());
    modal.addEventListener('click', e => { if(e.target===modal) modal.remove(); });
    modal.querySelector('#cpm-save').addEventListener('click', () => {
        const name   = modal.querySelector('#cpm-name').value.trim();
        const prompt = modal.querySelector('#cpm-prompt').value.trim();
        if (!name) { showMobileToast('⚠️ 请输入身份名称'); return; }
        const newP = { id:`p_${Date.now()}`, name, avatarBase64,
            systemPrompt: prompt||`我是${name}。` };
        myProfiles.push(newP);
        if (!activeProfileId) activeProfileId = newP.id;
        save.profiles(); modal.remove();
        showMobileToast(`✅ 档案「${name}」已创建！`);
        if (typeof callback==='function') callback();
        else renderMeTab();
    });
}

// ── 编辑"我"的身份档案 ───────────────────────────────
function showEditProfileModal(profileId, callback) {
    const p = myProfiles.find(x=>x.id===profileId);
    if (!p) return;
    const shell = document.getElementById('phone-shell');
    document.getElementById('edit-profile-modal')?.remove();
    let avatarBase64 = p.avatarBase64 || '';

    const modal = document.createElement('div');
    modal.id = 'edit-profile-modal';
    modal.style.cssText = `position:absolute;top:0;left:0;width:100%;height:100%;
        background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:flex-end;`;
    modal.innerHTML = `
        <div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;
             padding:20px 16px 30px;animation:wbSlideUp 0.25s ease-out;max-height:88%;overflow-y:auto;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
                <span id="epm-cancel" style="color:#666;font-size:14px;cursor:pointer;">取消</span>
                <strong>编辑身份档案</strong>
                <span id="epm-save" style="color:#007aff;font-size:14px;font-weight:600;cursor:pointer;">保存</span>
            </div>
            <div style="display:flex;justify-content:center;margin-bottom:16px;">
                <div id="epm-avatar-preview" style="width:72px;height:72px;border-radius:14px;
                     background:#f2f2f7;border:2px dashed #d1d1d6;cursor:pointer;
                     display:flex;flex-direction:column;align-items:center;justify-content:center;
                     overflow:hidden;">
                    ${avatarBase64
                        ? `<img src="${avatarBase64}" style="width:100%;height:100%;object-fit:cover;">`
                        : `<span style="font-size:26px;">📷</span><span style="font-size:12px;color:#8e8e93;">点击换头像</span>`}
                </div>
            </div>
            <div style="background:#fff;border-radius:12px;overflow:hidden;">
                <div style="padding:12px 14px;border-bottom:0.5px solid #e5e5ea;">
                    <div style="font-size:12px;color:#6d6d72;margin-bottom:4px;">身份名称</div>
                    <input id="epm-name" type="text" value="${escHtml(p.name)}"
                           style="width:100%;border:none;outline:none;font-size:15px;color:#111;">
                </div>
                <div style="padding:12px 14px;">
                    <div style="font-size:12px;color:#6d6d72;margin-bottom:4px;">人设描述</div>
                    <textarea id="epm-prompt" rows="6"
                        style="width:100%;border:none;outline:none;font-size:13px;color:#333;
                        line-height:1.5;resize:none;background:transparent;">${escHtml(p.systemPrompt||'')}</textarea>
                </div>
            </div>
        </div>`;
    shell.appendChild(modal);

    modal.querySelector('#epm-avatar-preview').addEventListener('click', () => {
        pickImage(base64 => {
            avatarBase64 = base64;
            modal.querySelector('#epm-avatar-preview').innerHTML =
                `<img src="${base64}" style="width:100%;height:100%;object-fit:cover;">`;
        });
    });
    modal.querySelector('#epm-cancel').addEventListener('click', () => modal.remove());
    modal.addEventListener('click', e => { if(e.target===modal) modal.remove(); });
    modal.querySelector('#epm-save').addEventListener('click', () => {
        const name   = modal.querySelector('#epm-name').value.trim();
        const prompt = modal.querySelector('#epm-prompt').value.trim();
        if (!name) { showMobileToast('⚠️ 请输入名称'); return; }
        p.name = name;
        p.systemPrompt = prompt || `我是${name}。`;
        if (avatarBase64) p.avatarBase64 = avatarBase64;
        save.profiles(); modal.remove();
        showMobileToast('✅ 档案已更新');
        if (typeof callback==='function') callback();
        else renderMeTab();
    });
}

// ── 供外部（微博模块）调用的切换档案弹窗 ─────────────
function showSwitchProfileModal() {
    showMyRolesModal();
}