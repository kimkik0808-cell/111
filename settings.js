// ==========================================================================
// settings.js — 设置页面
// ==========================================================================

function initSettingsPage() {
    initApiSettingsLogic();
    initCustomDesignLogic();
    initDisplayHardwareLogic();
}

function initApiSettingsLogic() {
    const tempInput    = document.getElementById('api-temp-input');
    const tempDisplay  = document.getElementById('temp-val-display');
    const modelSelect  = document.getElementById('model-select');
    const modelHint    = document.getElementById('model-hint');

    renderApiProfiles();

    tempInput?.addEventListener('input', e => {
        if (tempDisplay) tempDisplay.innerText = parseFloat(e.target.value).toFixed(2);
    });

    document.getElementById('fetch-models-btn')?.addEventListener('click', async () => {
        const urlVal = document.getElementById('api-url-input')?.value.trim();
        const keyVal = document.getElementById('api-key-input')?.value.trim();
        if (!urlVal || !keyVal) { showMobileToast('❌ 请先填写接口地址和API密钥'); return; }
        const btn = document.getElementById('fetch-models-btn');
        btn.disabled = true; btn.textContent = '拉取中…';
        try {
            const resp = await fetch(urlVal.replace(/\/$/,'') + '/models',
                { headers: { 'Authorization': `Bearer ${keyVal}` } });
            const data = await resp.json();
            const models = (data.data || data.models || []).map(m => m.id || m).filter(Boolean);
            if (!models.length) throw new Error('未获取到模型');
            modelSelect.innerHTML = models.map(m => `<option value="${m}">${m}</option>`).join('');
            modelSelect.classList.remove('hidden');
            modelHint?.classList.add('hidden');
            showMobileToast(`✅ 拉取到 ${models.length} 个模型`);
        } catch(err) {
            const fb = ['gpt-4o','gpt-4o-mini','claude-sonnet-4-20250514','deepseek-chat','gemini-1.5-pro'];
            modelSelect.innerHTML = fb.map(m => `<option value="${m}">${m}</option>`).join('');
            modelSelect.classList.remove('hidden');
            modelHint?.classList.add('hidden');
            showMobileToast('⚠️ 拉取失败，已显示常用模型');
        }
        btn.disabled = false; btn.textContent = '模型拉取';
    });

    document.getElementById('save-profile-btn')?.addEventListener('click', () => {
        const name = document.getElementById('config-profile-name')?.value.trim();
        if (!name) { showMobileToast('❌ 请输入配置别名'); return; }
        const p = {
            id: Date.now(), profileName: name,
            url:   document.getElementById('api-url-input')?.value  || '',
            key:   document.getElementById('api-key-input')?.value  || '',
            temp:  tempInput?.value || '1.00',
            selectedModel: modelSelect?.value || '',
            voiceUrl: document.getElementById('voice-url-input')?.value || '',
            voiceKey: document.getElementById('voice-key-input')?.value || ''
        };
        savedApiProfiles.push(p);
        save.apiProfiles();
        document.getElementById('config-profile-name').value = '';
        renderApiProfiles();
        showMobileToast(`💾 配置「${name}」已保存`);
    });
}

function activateApiProfile(profile) {
    const map = {
        'api-url-input':'url', 'api-key-input':'key',
        'voice-url-input':'voiceUrl', 'voice-key-input':'voiceKey'
    };
    Object.entries(map).forEach(([id, key]) => {
        const el = document.getElementById(id);
        if (el) el.value = profile[key] || '';
    });
    const ti = document.getElementById('api-temp-input');
    const td = document.getElementById('temp-val-display');
    if (ti) ti.value = profile.temp || 1;
    if (td) td.innerText = parseFloat(profile.temp || 1).toFixed(2);
    const ms = document.getElementById('model-select');
    if (profile.selectedModel && ms) {
        let opt = ms.querySelector(`option[value="${profile.selectedModel}"]`);
        if (!opt) {
            opt = document.createElement('option');
            opt.value = profile.selectedModel;
            opt.textContent = profile.selectedModel;
            ms.appendChild(opt);
        }
        ms.value = profile.selectedModel;
        ms.classList.remove('hidden');
        document.getElementById('model-hint')?.classList.add('hidden');
    }
    activeApiConfig = {
        url: profile.url || '', key: profile.key || '',
        model: profile.selectedModel || '', temp: parseFloat(profile.temp || 1)
    };
    localStorage.setItem('global_api_url',   profile.url   || '');
    localStorage.setItem('global_api_key',   profile.key   || '');
    localStorage.setItem('global_api_model', profile.selectedModel || '');
    localStorage.setItem('global_api_temp',  profile.temp  || '1');
    showMobileToast(`🎯 已激活「${profile.profileName}」，AI 调用同步生效！`);
}

function renderApiProfiles() {
    const container = document.getElementById('saved-profiles-list');
    if (!container) return;
    if (savedApiProfiles.length === 0) {
        container.innerHTML = `<div style="text-align:center;padding:14px;font-size:12px;color:#8e8e93;">暂无保存的配置档案</div>`;
        return;
    }
    container.innerHTML = '';
    savedApiProfiles.forEach(p => {
        const item = document.createElement('div');
        item.className = 'profile-item';
        item.innerHTML = `
            <div style="display:flex;flex-direction:column;gap:3px;flex:1;min-width:0;">
                <span class="p-name" style="font-size:14px;font-weight:600;color:#111;"></span>
                <span style="font-size:11px;color:#8e8e93;">🤖 ${p.selectedModel||'未选'} · 🌡️ ${parseFloat(p.temp||1).toFixed(2)}</span>
            </div>
            <div style="display:flex;gap:6px;flex-shrink:0;">
                <button class="profile-activate-btn" style="background:#34c759;color:#fff;border:none;
                        padding:4px 10px;border-radius:6px;font-size:11px;cursor:pointer;font-weight:600;">激活</button>
                <button class="profile-delete-btn" style="background:#ff3b30;color:#fff;border:none;
                        padding:4px 10px;border-radius:6px;font-size:11px;cursor:pointer;font-weight:600;">删除</button>
            </div>`;
        item.querySelector('.p-name').textContent = p.profileName;
        item.querySelector('.profile-activate-btn').addEventListener('click', e => {
            e.stopPropagation(); activateApiProfile(p);
        });
        item.querySelector('.profile-delete-btn').addEventListener('click', e => {
            e.stopPropagation();
            savedApiProfiles = savedApiProfiles.filter(x => x.id !== p.id);
            save.apiProfiles(); renderApiProfiles();
            showMobileToast(`🗑️ 配置「${p.profileName}」已删除`);
        });
        container.appendChild(item);
    });
}

function initCustomDesignLogic() {
    document.getElementById('wallpaper-file-input')?.addEventListener('change', e => {
        const file = e.target.files[0]; if (!file) return;
        const r = new FileReader();
        r.onload = ev => {
            const el = document.getElementById('main-wallpaper');
            if (el) { el.style.backgroundImage=`url('${ev.target.result}')`;el.style.backgroundSize='cover'; }
            showMobileToast('🖼️ 壁纸已更新');
        };
        r.readAsDataURL(file);
    });
    document.getElementById('widget-file-input')?.addEventListener('change', e => {
        const file = e.target.files[0]; if (!file) return;
        const r = new FileReader();
        r.onload = ev => {
            const el = document.getElementById('home-custom-widget');
            if (el) {
                el.style.backgroundImage=`url('${ev.target.result}')`;
                el.style.backgroundSize='cover';el.style.backgroundPosition='center';
            }
            document.getElementById('widget-display-text')?.style.setProperty('display','none','important');
            showMobileToast('🎨 组件封面已更新');
        };
        r.readAsDataURL(file);
    });
}

function initDisplayHardwareLogic() {
    const shell = document.getElementById('phone-shell');
    document.getElementById('save-settings-btn')?.addEventListener('click', () => {
        const fs = document.getElementById('fullscreen-select')?.value === 'yes';
        const w  = document.getElementById('screen-w-input')?.value  || 375;
        const h  = document.getElementById('screen-h-input')?.value  || 812;
        if (fs) {
            shell?.classList.add('fullscreen-mode');
        } else {
            shell?.classList.remove('fullscreen-mode');
            if (shell) {
                shell.style.width    = `${w}px`; shell.style.height    = `${h}px`;
                shell.style.maxWidth = `${w}px`; shell.style.maxHeight = `${h}px`;
            }
        }
        showMobileToast('💾 显示设置已应用');
        handleSettingsBack();
    });
}