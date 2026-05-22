// ==========================================================================
// weibo-me.js — 微博"我"页面
// ==========================================================================

function initWeiboMe() {
    if(typeof initWeiboAccounts === 'function') initWeiboAccounts();
    renderWeiboMePage();
    document.getElementById('wb-account-switch-trigger')
        ?.addEventListener('click', showWeiboAccountSwitcher);
}

function renderWeiboMePage() {
    if(typeof initWeiboAccounts === 'function') initWeiboAccounts();
    const ap  = getActiveProfile();
    const me  = getActiveWeiboAccount ? getActiveWeiboAccount() : weiboMeSettings;

    const verifyBadgeMap = {
        yellow: '<span style="background:#f5a623;color:#fff;font-size:10px;padding:1px 5px;border-radius:3px;font-weight:600;">🟡 黄V</span>',
        blue:   '<span style="background:#1565c0;color:#fff;font-size:10px;padding:1px 5px;border-radius:3px;font-weight:600;">🔵 蓝V</span>',
        star:   '<span style="background:#ff8200;color:#fff;font-size:10px;padding:1px 5px;border-radius:3px;font-weight:600;">⭐ 认证</span>',
        gov:    '<span style="background:#c62828;color:#fff;font-size:10px;padding:1px 5px;border-radius:3px;font-weight:600;">🔴 官方</span>',
        none:   '',
    };
    const badge = verifyBadgeMap[me.verifyType||'none'] || '';

    // 账号类型标签
    const accountTypeBadge = {
        main:   '',
        studio: '<span style="background:#5856d6;color:#fff;font-size:10px;padding:1px 5px;border-radius:3px;margin-left:4px;">工作室</span>',
        alt:    '<span style="background:#34c759;color:#fff;font-size:10px;padding:1px 5px;border-radius:3px;margin-left:4px;">小号</span>',
    }[me.accountType||'main'] || '';

    const avSrc = me.avatarBase64 || (me.accountType==='main'?ap?.avatarBase64:'') || '';
    const avHtml = avSrc
        ? `<img src="${avSrc}" style="width:50px;height:50px;border-radius:50%;object-fit:cover;">`
        : `<div style="width:50px;height:50px;border-radius:50%;background:${me.color||'#ff8200'};
             display:flex;align-items:center;justify-content:center;font-size:24px;">${me.avatar||'🏢'}</div>`;

    const nameEl   = document.getElementById('wb-current-user-name');
    const avatarEl = document.getElementById('wb-me-avatar-icon');
    const bioEl    = document.getElementById('wb-me-bio');

    if (nameEl) nameEl.innerHTML = `${escHtml(me.name||ap?.name||'S-Project')} ${badge}${accountTypeBadge}`;
    if (avatarEl) avatarEl.innerHTML = avHtml;
    if (bioEl) bioEl.textContent = me.bio || '';

    const fansEl   = document.getElementById('wb-my-fans-count');
    const followEl = document.getElementById('wb-my-follow-count');
    if (fansEl)   fansEl.textContent = formatNum(me.fansCount   || 0);
    if (followEl) followEl.textContent = formatNum(me.followCount || 0);

    bindStatEdit();
    document.getElementById('wb-account-switch-trigger')?.removeEventListener('click', showWeiboAccountSwitcher);
    document.getElementById('wb-account-switch-trigger')?.addEventListener('click', showWeiboAccountSwitcher);
    injectMePageActions();
    renderMyPostsList();
}

// ── 绑定粉丝数/关注数点击编辑 ─────────────────────────
function bindStatEdit() {
    // 粉丝数
    const fansBox = document.querySelector('.me-stat-box:nth-child(2)');
    if (fansBox && !fansBox.dataset.bound) {
        fansBox.dataset.bound = '1';
        fansBox.style.cursor = 'pointer';
        fansBox.addEventListener('click', () => showEditStatModal('fans'));
    }
    // 关注数
    const followBox = document.querySelector('.me-stat-box:nth-child(1)');
    if (followBox && !followBox.dataset.bound) {
        followBox.dataset.bound = '1';
        followBox.style.cursor = 'pointer';
        followBox.addEventListener('click', () => showEditStatModal('follow'));
    }
}

function showEditStatModal(type) {
    const shell = document.getElementById('phone-shell');
    document.getElementById('edit-stat-modal')?.remove();
    const isFans = type === 'fans';
    const current = isFans ? weiboMeSettings.fansCount : weiboMeSettings.followCount;
    const label   = isFans ? '粉丝数' : '关注数';

    const modal = document.createElement('div');
    modal.id = 'edit-stat-modal';
    modal.style.cssText = `position:absolute;top:0;left:0;width:100%;height:100%;
        background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:flex-end;`;
    modal.innerHTML = `
        <div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;
             padding:20px 16px 30px;animation:wbSlideUp 0.25s ease-out;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
                <span id="esm-cancel" style="color:#666;font-size:14px;cursor:pointer;">取消</span>
                <strong>设置${label}</strong>
                <span id="esm-save" style="color:#ff8200;font-size:14px;font-weight:600;cursor:pointer;">保存</span>
            </div>
            <div style="background:#fff;border-radius:12px;padding:14px;margin-bottom:12px;">
                <input id="esm-input" type="number" value="${current}"
                       style="width:100%;border:0.5px solid #e5e5ea;border-radius:8px;
                       padding:10px 12px;font-size:18px;color:#111;outline:none;text-align:center;">
            </div>
            ${isFans ? `
            <div style="display:flex;flex-wrap:wrap;gap:8px;padding:0 2px;">
                ${[['1万',10000],['5万',50000],['50万',500000],['100万',1000000],['500万',5000000],['1000万',10000000]]
                    .map(([l,v])=>`<button class="esm-preset" data-val="${v}"
                        style="background:#fff;border:0.5px solid #e5e5ea;border-radius:20px;
                        padding:6px 14px;font-size:13px;cursor:pointer;color:#ff8200;font-weight:500;">${l}</button>`).join('')}
            </div>
            <div style="font-size:11px;color:#8e8e93;margin-top:10px;padding:0 4px;">
                💡 粉丝数影响帖子点赞/转发/评论数的比例
            </div>` : ''}
        </div>`;
    shell.appendChild(modal);

    modal.querySelector('#esm-cancel').addEventListener('click', () => modal.remove());
    modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
    modal.querySelectorAll('.esm-preset')?.forEach(btn => {
        btn.addEventListener('click', () => {
            modal.querySelector('#esm-input').value = btn.dataset.val;
        });
    });
    modal.querySelector('#esm-save').addEventListener('click', () => {
        const val = parseInt(modal.querySelector('#esm-input').value) || 0;
        if (isFans)  weiboMeSettings.fansCount   = Math.max(0, val);
        else         weiboMeSettings.followCount  = Math.max(0, val);
        save.weiboMe(); renderWeiboMePage(); modal.remove();
        showMobileToast(`✅ ${label}已设置为 ${formatNum(val)}`);
    });
}


// ── 我的帖子列表（按当前账号过滤）────────────────────
function renderMyPostsList() {
    const container = document.getElementById('weibo-my-posts-container');
    if (!container) return;
    const acctType = weiboActiveAccount || 'main';
    // 大号和工作室共享帖子池，小号独立
    const myPosts = weiboPosts.filter(p => p.isMyPost);
    if (myPosts.length === 0) {
        container.innerHTML = `<div style="text-align:center;padding:24px;font-size:12px;color:#8e8e93;">还没有发过微博</div>`;
        return;
    }
    container.innerHTML = myPosts.map(p => `
        <div style="background:#fff;padding:14px 16px;border-bottom:0.5px solid #f2f2f7;">
            ${p.isRepost ? '<div style="font-size:11px;color:#5856d6;margin-bottom:4px;">🔁 转发微博</div>' : ''}
            <div style="font-size:14px;color:#1c1c1e;line-height:1.6;margin-bottom:8px;
                 white-space:pre-wrap;word-break:break-all;">${escHtml(p.content)}</div>
            <div style="display:flex;justify-content:space-between;align-items:center;">
                <span style="font-size:11px;color:#c7c7cc;">${p.time}</span>
                <div style="display:flex;gap:12px;align-items:center;font-size:12px;color:#8e8e93;">
                    <span>🔁 ${formatNum(p.reposts)}</span>
                    <span>💬 ${formatNum((p.comments||[]).length)}</span>
                    <span style="${p.liked?'color:#ff3b30':''}">${p.liked?'❤️':'🤍'} ${formatNum(p.likes)}</span>
                    <button class="wb-my-post-del" data-pid="${p.id}"
                        style="background:none;border:none;color:#ff3b30;font-size:14px;cursor:pointer;padding:2px;">🗑</button>
                </div>
            </div>
        </div>`).join('');

    container.querySelectorAll('.wb-my-post-del').forEach(btn => {
        btn.addEventListener('click', e => {
            e.stopPropagation();
            weiboPosts = weiboPosts.filter(p => p.id !== btn.dataset.pid);
            save.posts();
            if (typeof renderWeibFeed === 'function') renderWeibFeed();
            renderMyPostsList();
            showMobileToast('🗑️ 微博已删除');
        });
    });
}

// ── 微博账号设置（头像上传、昵称、简介、认证） ────────
function injectMePageActions() {
    const switchBtn = document.getElementById('wb-account-switch-trigger');
    if (!switchBtn || switchBtn.parentNode.querySelector('#wb-edit-profile-btn')) return;
    const btn = document.createElement('button');
    btn.id = 'wb-edit-profile-btn';
    btn.style.cssText = `background:#fff;border:0.5px solid #d1d1d6;padding:6px 10px;
        border-radius:6px;font-size:12px;cursor:pointer;color:#333;font-weight:500;margin-left:6px;`;
    btn.textContent = '编辑资料';
    btn.addEventListener('click', showEditWeiboProfileModal);
    switchBtn.insertAdjacentElement('afterend', btn);
}

function showEditWeiboProfileModal() {
    const shell = document.getElementById('phone-shell');
    document.getElementById('wb-profile-modal')?.remove();
    const me = weiboMeSettings;
    let avatarBase64 = me.avatarBase64 || '';

    const verifyTypes = [
        { key:'none',   label:'无认证' },
        { key:'yellow', label:'🟡 黄V 普通用户认证' },
        { key:'blue',   label:'🔵 蓝V 企业/机构认证' },
        { key:'star',   label:'⭐ 明星认证' },
        { key:'gov',    label:'🔴 政府/官方认证' },
    ];

    const modal = document.createElement('div');
    modal.id = 'wb-profile-modal';
    modal.style.cssText = `position:absolute;top:0;left:0;width:100%;height:100%;
        background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:flex-end;`;
    modal.innerHTML = `
        <div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;
             padding:20px 16px 30px;animation:wbSlideUp 0.25s ease-out;max-height:92%;overflow-y:auto;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
                <span id="wpm-cancel" style="color:#666;font-size:14px;cursor:pointer;">取消</span>
                <strong>编辑微博资料</strong>
                <span id="wpm-save" style="color:#ff8200;font-size:14px;font-weight:600;cursor:pointer;">保存</span>
            </div>
            <div style="display:flex;justify-content:center;margin-bottom:16px;">
                <div id="wpm-avatar-preview" style="width:72px;height:72px;border-radius:50%;cursor:pointer;
                     overflow:hidden;border:2px dashed #d1d1d6;
                     display:flex;flex-direction:column;align-items:center;justify-content:center;
                     background:#f2f2f7;font-size:12px;color:#8e8e93;gap:4px;">
                    ${avatarBase64
                        ? `<img src="${avatarBase64}" style="width:100%;height:100%;object-fit:cover;">`
                        : `<span style="font-size:26px;">📷</span><span>上传头像</span>`}
                </div>
            </div>
            <div style="background:#fff;border-radius:12px;overflow:hidden;margin-bottom:10px;">
                <div style="padding:12px 14px;border-bottom:0.5px solid #e5e5ea;">
                    <div style="font-size:12px;color:#6d6d72;margin-bottom:4px;">微博昵称</div>
                    <input id="wpm-name" type="text" value="${escHtml(me.name||'')}" placeholder="设置微博昵称"
                           style="width:100%;border:none;outline:none;font-size:15px;color:#111;">
                </div>
                <div style="padding:12px 14px;border-bottom:0.5px solid #e5e5ea;">
                    <div style="font-size:12px;color:#6d6d72;margin-bottom:4px;">个人简介</div>
                    <textarea id="wpm-bio" rows="3" placeholder="介绍一下自己…"
                        style="width:100%;border:none;outline:none;font-size:13px;color:#333;
                        line-height:1.5;resize:none;background:transparent;">${escHtml(me.bio||'')}</textarea>
                </div>
                <div style="padding:12px 14px;border-bottom:0.5px solid #e5e5ea;">
                    <div style="font-size:12px;color:#6d6d72;margin-bottom:4px;">粉丝昵称</div>
                    <input id="wpm-fanslabel" type="text" value="${escHtml(me.fansLabel||'')}"
                           placeholder="例：舒宝、大哥哥"
                           style="width:100%;border:none;outline:none;font-size:14px;color:#111;">
                </div>
                <div style="padding:12px 14px;">
                    <div style="font-size:12px;color:#6d6d72;margin-bottom:8px;">认证类型</div>
                    <div style="display:flex;flex-direction:column;gap:8px;">
                        ${verifyTypes.map(v=>`
                            <label style="display:flex;align-items:center;gap:10px;cursor:pointer;">
                                <input type="radio" name="wpm-verify" value="${v.key}"
                                       ${(me.verifyType||'none')===v.key?'checked':''}
                                       style="width:16px;height:16px;accent-color:#ff8200;">
                                <span style="font-size:14px;color:#111;">${v.label}</span>
                            </label>`).join('')}
                    </div>
                </div>
            </div>
        </div>`;
    shell.appendChild(modal);

    modal.querySelector('#wpm-avatar-preview').addEventListener('click', () => {
        if (typeof pickImage === 'function') {
            pickImage(base64 => {
                avatarBase64 = base64;
                modal.querySelector('#wpm-avatar-preview').innerHTML =
                    `<img src="${base64}" style="width:100%;height:100%;object-fit:cover;">`;
            });
        }
    });
    modal.querySelector('#wpm-cancel').addEventListener('click', () => modal.remove());
    modal.addEventListener('click', e => { if(e.target===modal) modal.remove(); });
    modal.querySelector('#wpm-save').addEventListener('click', () => {
        weiboMeSettings.name       = modal.querySelector('#wpm-name').value.trim();
        weiboMeSettings.bio        = modal.querySelector('#wpm-bio').value.trim();
        weiboMeSettings.fansLabel  = modal.querySelector('#wpm-fanslabel').value.trim();
        weiboMeSettings.verifyType = modal.querySelector('input[name="wpm-verify"]:checked')?.value || 'none';
        if (avatarBase64) weiboMeSettings.avatarBase64 = avatarBase64;
        save.weiboMe(); renderWeiboMePage(); modal.remove();
        showMobileToast('✅ 微博资料已保存');
    });
}

// ── 微博账号切换器 ─────────────────────────────────────
function showWeiboAccountSwitcher() {
    const shell=document.getElementById('phone-shell');
    document.getElementById('wb-acct-switcher')?.remove();
    if(typeof initWeiboAccounts==='function') initWeiboAccounts();
    const ap=getActiveProfile();
    const baseName=ap?.name||'S-Project';

    const accounts=[
        { type:'main',   icon:'⭐', label:weiboAccounts.main.name||baseName,       sub:`${formatNum(weiboAccounts.main.fansCount||0)} 粉丝 · 大号`,   color:'#ff8200' },
        { type:'studio', icon:'🎬', label:weiboAccounts.studio.name||(baseName+'工作室'), sub:`${formatNum(weiboAccounts.studio.fansCount||0)} 粉丝 · 工作室`, color:'#5856d6' },
        { type:'alt',    icon:'👤', label:weiboAccounts.alt.name||'我的小号',       sub:`${formatNum(weiboAccounts.alt.fansCount||7)} 粉丝 · 小号`,     color:'#34c759' },
    ];

    const modal=document.createElement('div');
    modal.id='wb-acct-switcher';
    modal.style.cssText='position:absolute;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:flex-end;';
    modal.innerHTML=`
        <div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;padding:20px 0 30px;animation:wbSlideUp 0.25s ease-out;">
            <div style="font-size:15px;font-weight:600;text-align:center;margin-bottom:16px;padding:0 16px;">切换账号</div>
            <div style="background:#fff;margin:0 16px 14px;border-radius:12px;overflow:hidden;">
                ${accounts.map(a=>`
                    <div class="acct-item" data-type="${a.type}"
                         style="display:flex;align-items:center;gap:12px;padding:14px 16px;
                         border-bottom:0.5px solid #f2f2f7;cursor:pointer;
                         background:${weiboActiveAccount===a.type?'#f0fff4':'#fff'};">
                        <div style="width:44px;height:44px;border-radius:50%;background:${a.color};
                             display:flex;align-items:center;justify-content:center;font-size:22px;flex-shrink:0;">${a.icon}</div>
                        <div style="flex:1;min-width:0;">
                            <div style="font-size:14px;font-weight:${weiboActiveAccount===a.type?'700':'500'};color:#111;
                                 display:flex;align-items:center;gap:6px;">
                                ${escHtml(a.label)}
                                ${weiboActiveAccount===a.type?'<span style="font-size:10px;color:#07C160;border:1px solid #07C160;padding:1px 5px;border-radius:8px;">当前</span>':''}
                            </div>
                            <div style="font-size:12px;color:#8e8e93;margin-top:2px;">${a.sub}</div>
                        </div>
                        <button class="acct-edit-btn" data-type="${a.type}"
                                style="background:none;border:0.5px solid #e5e5ea;border-radius:8px;
                                padding:4px 10px;font-size:12px;color:#555;cursor:pointer;">编辑</button>
                    </div>`).join('')}
            </div>
            <button id="acct-switcher-close" style="width:calc(100% - 32px);margin:0 16px;height:44px;
                background:#fff;border:none;border-radius:12px;font-size:15px;color:#ff3b30;cursor:pointer;">关闭</button>
        </div>`;
    shell.appendChild(modal);
    modal.addEventListener('click',e=>{if(e.target===modal)modal.remove();});
    modal.querySelector('#acct-switcher-close').addEventListener('click',()=>modal.remove());

    // 点击账号行切换
    modal.querySelectorAll('.acct-item').forEach(item=>{
        item.addEventListener('click',(e)=>{
            if(e.target.classList.contains('acct-edit-btn'))return;
            const type=item.dataset.type;
            if(typeof switchWeiboAccount==='function') switchWeiboAccount(type);
            else weiboActiveAccount=type;
            modal.remove();
            renderWeiboMePage();
            // 切换后刷新Feed和私信列表
            if(typeof renderWeibFeed==='function') renderWeibFeed();
            if(typeof renderWeiboDMList==='function') renderWeiboDMList();
            showMobileToast(`已切换到「${accounts.find(a=>a.type===type)?.label}」`);
        });
    });

    // 点击编辑按钮
    modal.querySelectorAll('.acct-edit-btn').forEach(btn=>{
        btn.addEventListener('click',(e)=>{
            e.stopPropagation();
            modal.remove();
            showWeiboAccountEditor(btn.dataset.type);
        });
    });
}

// 账号编辑页（大号/工作室/小号通用）
function showWeiboAccountEditor(type) {
    const shell=document.getElementById('phone-shell');
    document.getElementById('wb-acct-editor')?.remove();
    if(typeof initWeiboAccounts==='function') initWeiboAccounts();
    const acct=weiboAccounts[type];
    const ap=getActiveProfile();

    const typeLabel={main:'大号',studio:'工作室账号',alt:'小号'}[type]||'账号';
    const verifyTypes=[
        {key:'none',  label:'无认证'},
        {key:'yellow',label:'🟡 黄V'},
        {key:'blue',  label:'🔵 蓝V'},
        {key:'star',  label:'⭐ 明星认证'},
        {key:'gov',   label:'🔴 官方'},
    ];

    let avatarBase64=acct.avatarBase64||'';
    const modal=document.createElement('div');
    modal.id='wb-acct-editor';
    modal.style.cssText='position:absolute;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:flex-end;';
    modal.innerHTML=`
        <div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;
             padding:20px 16px 30px;animation:wbSlideUp 0.25s ease-out;max-height:92%;overflow-y:auto;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
                <span id="ae-cancel" style="color:#666;font-size:14px;cursor:pointer;">取消</span>
                <strong>编辑${typeLabel}</strong>
                <span id="ae-save" style="color:#ff8200;font-size:14px;font-weight:600;cursor:pointer;">保存</span>
            </div>
            <!-- 头像 -->
            <div style="display:flex;justify-content:center;margin-bottom:16px;">
                <div id="ae-avatar" style="width:72px;height:72px;border-radius:50%;cursor:pointer;overflow:hidden;
                     border:2px dashed #d1d1d6;display:flex;flex-direction:column;align-items:center;justify-content:center;
                     background:#f2f2f7;font-size:12px;color:#8e8e93;gap:4px;">
                    ${avatarBase64?`<img src="${avatarBase64}" style="width:100%;height:100%;object-fit:cover;">`:
                      `<span style="font-size:26px;">📷</span><span>上传头像</span>`}
                </div>
            </div>
            <div style="background:#fff;border-radius:12px;overflow:hidden;margin-bottom:10px;">
                <div style="padding:12px 14px;border-bottom:0.5px solid #e5e5ea;">
                    <div style="font-size:12px;color:#6d6d72;margin-bottom:4px;">昵称${type==='studio'?'（固定为用户名+工作室，可修改）':''}</div>
                    <input id="ae-name" type="text"
                           value="${escHtml(acct.name||(type==='studio'?(ap?.name||'')+'工作室':''))}"
                           placeholder="设置昵称"
                           style="width:100%;border:none;outline:none;font-size:15px;color:#111;">
                </div>
                <div style="padding:12px 14px;border-bottom:0.5px solid #e5e5ea;">
                    <div style="font-size:12px;color:#6d6d72;margin-bottom:4px;">个人简介</div>
                    <textarea id="ae-bio" rows="3" placeholder="介绍一下…"
                        style="width:100%;border:none;outline:none;font-size:13px;color:#333;line-height:1.5;resize:none;background:transparent;"
                        >${escHtml(acct.bio||'')}</textarea>
                </div>
                <div style="padding:12px 14px;border-bottom:0.5px solid #e5e5ea;">
                    <div style="font-size:12px;color:#6d6d72;margin-bottom:4px;">粉丝数</div>
                    <input id="ae-fans" type="number" value="${acct.fansCount||0}"
                           style="width:100%;border:none;outline:none;font-size:14px;color:#111;">
                </div>
                ${type==='alt'?`
                <div style="padding:12px 14px;border-bottom:0.5px solid #e5e5ea;">
                    <div style="font-size:12px;color:#6d6d72;margin-bottom:4px;">粉丝昵称（用于小号私信生成）</div>
                    <input id="ae-fanslabel" type="text" value="${escHtml(acct.fansLabel||'')}"
                           placeholder="例：舒宝、宝贝"
                           style="width:100%;border:none;outline:none;font-size:14px;color:#111;">
                </div>`:''}
                <div style="padding:12px 14px;">
                    <div style="font-size:12px;color:#6d6d72;margin-bottom:8px;">认证类型</div>
                    <div style="display:flex;flex-direction:column;gap:6px;">
                        ${verifyTypes.map(v=>`
                            <label style="display:flex;align-items:center;gap:10px;cursor:pointer;">
                                <input type="radio" name="ae-verify" value="${v.key}"
                                       ${(acct.verifyType||'none')===v.key?'checked':''}
                                       style="width:16px;height:16px;accent-color:#ff8200;">
                                <span style="font-size:14px;">${v.label}</span>
                            </label>`).join('')}
                    </div>
                </div>
            </div>
        </div>`;
    shell.appendChild(modal);
    modal.querySelector('#ae-avatar').addEventListener('click',()=>{
        if(typeof pickImage==='function') pickImage(b64=>{
            avatarBase64=b64;
            modal.querySelector('#ae-avatar').innerHTML=`<img src="${b64}" style="width:100%;height:100%;object-fit:cover;">`;
        });
    });
    modal.querySelector('#ae-cancel').addEventListener('click',()=>modal.remove());
    modal.addEventListener('click',e=>{if(e.target===modal)modal.remove();});
    modal.querySelector('#ae-save').addEventListener('click',()=>{
        weiboAccounts[type].name       = modal.querySelector('#ae-name').value.trim();
        weiboAccounts[type].bio        = modal.querySelector('#ae-bio').value.trim();
        weiboAccounts[type].fansCount  = parseInt(modal.querySelector('#ae-fans').value)||0;
        weiboAccounts[type].verifyType = modal.querySelector('input[name="ae-verify"]:checked')?.value||'none';
        if(type==='alt') weiboAccounts[type].fansLabel = modal.querySelector('#ae-fanslabel')?.value.trim()||'';
        if(avatarBase64) weiboAccounts[type].avatarBase64=avatarBase64;
        if(typeof saveWeiboAccounts==='function') saveWeiboAccounts();
        // 同步 weiboMeSettings
        weiboMeSettings=getActiveWeiboAccount();
        if(typeof save?.weiboMe==='function') save.weiboMe();
        modal.remove();
        renderWeiboMePage();
        showMobileToast('✅ 账号资料已保存');
    });
}