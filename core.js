// ==========================================================================
// core.js — 全局状态 / 工具函数 / AI调用 / 路由
// ==========================================================================

// ─── 全局状态 ─────────────────────────────────────────
let currentSettingsSubPage = null;

// 微信联系人（每人独立人设+对话历史）
let wechatContacts = JSON.parse(localStorage.getItem('s_project_wechat_contacts') || '[]');

// 用户身份档案（微信"我"页管理，全局使用）
let myProfiles    = JSON.parse(localStorage.getItem('s_project_my_profiles')     || '[]');
let activeProfileId = localStorage.getItem('s_project_active_profile')           || null;

// 微博数据（按账号类型隔离，大号和工作室共享帖子）
let weiboPosts = JSON.parse(localStorage.getItem('s_project_weibo_posts') || '[]');
let weiboDMs   = JSON.parse(localStorage.getItem('s_project_weibo_dms')   || '[]');

// 微博多账号体系
// accountType: 'main'(大号) | 'studio'(工作室) | 'alt'(小号)
let weiboAccounts      = JSON.parse(localStorage.getItem('s_weibo_accounts') || 'null') || null;
let weiboActiveAccount = localStorage.getItem('s_weibo_active_account') || 'main';

function initWeiboAccounts() {
    const ap = getActiveProfile();
    const baseName = ap?.name || 'S-Project';
    if (!weiboAccounts) {
        weiboAccounts = {
            main:   JSON.parse(localStorage.getItem('s_project_weibo_me') || 'null')
                    || { name:baseName, avatar:'🏢', color:'#ff8200', bio:'', fansCount:100000, followCount:142, fansLabel:'', verifyType:'star', accountType:'main', avatarBase64:'' },
            studio: { name:baseName+'工作室', avatar:'🎬', color:'#5856d6', bio:'', fansCount:50000, followCount:89, fansLabel:'', verifyType:'blue', accountType:'studio', avatarBase64:'' },
            alt:    { name:'', avatar:'👤', color:'#34c759', bio:'', fansCount:7, followCount:12, fansLabel:'', verifyType:'none', accountType:'alt', avatarBase64:'' }
        };
        saveWeiboAccounts();
    }
}

function saveWeiboAccounts() {
    localStorage.setItem('s_weibo_accounts', JSON.stringify(weiboAccounts));
}

function getActiveWeiboAccount() {
    if (!weiboAccounts) initWeiboAccounts();
    return weiboAccounts[weiboActiveAccount] || weiboAccounts.main;
}

// 三个账号 posts/DMs 全部独立
function getPostsKey(type) {
    const t = type || weiboActiveAccount;
    if (t === 'studio') return 's_weibo_posts_studio';
    if (t === 'alt')    return 's_weibo_posts_alt';
    return 's_project_weibo_posts';
}
function getDMsKey(type) {
    const t = type || weiboActiveAccount;
    if (t === 'studio') return 's_weibo_dms_studio';
    if (t === 'alt')    return 's_weibo_dms_alt';
    return 's_project_weibo_dms';
}

function switchWeiboAccount(type) {
    // 保存当前账号数据
    localStorage.setItem(getPostsKey(weiboActiveAccount), JSON.stringify(weiboPosts));
    localStorage.setItem(getDMsKey(weiboActiveAccount),   JSON.stringify(weiboDMs));

    weiboActiveAccount = type;
    localStorage.setItem('s_weibo_active_account', type);

    // 加载新账号数据
    weiboPosts   = JSON.parse(localStorage.getItem(getPostsKey(type))  || '[]');
    weiboDMs     = JSON.parse(localStorage.getItem(getDMsKey(type))    || '[]');
    weiboMeSettings = getActiveWeiboAccount();
}

let weiboMeSettings = JSON.parse(localStorage.getItem('s_project_weibo_me') || 'null')
                      || { name:'', avatar:'🏢', color:'#ff8200', bio:'', fansCount:10000, followCount:142, fansLabel:'', accountType:'main' };

// 世界书（全局，微博/搜索共用）
let worldBookEntries = JSON.parse(localStorage.getItem('s_project_worldbook') || '[]');

// 微博专用世界书（仅用于微博Feed NPC生成，在发现页右上角管理）
let weiboWorldBook = JSON.parse(localStorage.getItem('s_weibo_worldbook') || '[]');

// API 配置
let savedApiProfiles = JSON.parse(localStorage.getItem('s_project_api_profiles') || '[]');
let activeApiConfig  = {
    url:   localStorage.getItem('global_api_url')   || '',
    key:   localStorage.getItem('global_api_key')   || '',
    model: localStorage.getItem('global_api_model') || '',
    temp:  parseFloat(localStorage.getItem('global_api_temp') || '1.0')
};

// ─── 存储工具 ─────────────────────────────────────────
const save = {
    contacts:    () => localStorage.setItem('s_project_wechat_contacts', JSON.stringify(wechatContacts)),
    profiles:    () => { localStorage.setItem('s_project_my_profiles', JSON.stringify(myProfiles));
                         localStorage.setItem('s_project_active_profile', activeProfileId||''); },
    posts:       () => localStorage.setItem(getPostsKey(), JSON.stringify(weiboPosts.map(p=>({...p,commentsExpanded:false,commentsLoading:false})))),
    dms:         () => localStorage.setItem(getDMsKey(),   JSON.stringify(weiboDMs)),
    weiboMe:     () => localStorage.setItem('s_project_weibo_me',          JSON.stringify(weiboMeSettings)),
    worldbook:   () => localStorage.setItem('s_project_worldbook',         JSON.stringify(worldBookEntries)),
    apiProfiles: () => localStorage.setItem('s_project_api_profiles',      JSON.stringify(savedApiProfiles)),
    weiboWB:     () => localStorage.setItem('s_weibo_worldbook',            JSON.stringify(weiboWorldBook)),
};

// 微博专用世界书上下文（按分类过滤）
function weiboWorldBookContext(category) {
    const active = weiboWorldBook.filter(e => e.enabled !== false && (!category || e.category === category));
    if (!active.length) return '';
    return '\n\n【微博世界书设定】\n' + active.map(e=>`[${e.title}]\n${e.content}`).join('\n\n');
}

// 分类快捷函数
function wbCtxMain()    { return weiboWorldBookContext('main_feed'); }
function wbCtxStudio()  { return weiboWorldBookContext('studio_feed'); }
function wbCtxAlt()     { return weiboWorldBookContext('alt_feed'); }
function wbCtxHot()     { return weiboWorldBookContext('hot'); }
function wbCtxSearch()  { return weiboWorldBookContext('search'); }

// ─── 工具函数 ─────────────────────────────────────────
function escHtml(str) {
    return String(str ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;')
        .replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}
function formatNum(n) {
    n = Number(n)||0;
    if (n>=10000) return (n/10000).toFixed(1)+'万';
    if (n>=1000)  return (n/1000).toFixed(1)+'k';
    return String(n);
}
function nowTime() {
    const d=new Date();
    return `${d.getHours().toString().padStart(2,'0')}:${d.getMinutes().toString().padStart(2,'0')}`;
}
function parseAiJson(raw) {
    // 尝试从字符串中提取 JSON（容忍前后多余文字）
    const cleaned = raw.replace(/```json|```/g,'').trim();
    // 尝试找到第一个 [ 或 {
    const start = cleaned.search(/[\[{]/);
    if (start > 0) return JSON.parse(cleaned.slice(start));
    return JSON.parse(cleaned);
}
function getActiveProfile() {
    return myProfiles.find(p=>p.id===activeProfileId) || myProfiles[0] || null;
}
// 根据粉丝数生成真实感互动数据
function realisticEngagement(fansCount) {
    const f = Math.max(fansCount||10000, 1);
    return {
        likes:   Math.max(1, Math.floor(f*(0.003+Math.random()*0.02))),
        reposts: Math.max(1, Math.floor(f*(0.0005+Math.random()*0.005))),
        comments:Math.max(1, Math.floor(f*(0.001+Math.random()*0.008)))
    };
}
// 世界书拼接成 AI 上下文（只拼 enabled:true 的条目）
function worldBookContext() {
    const active = worldBookEntries.filter(e => e.enabled !== false);
    if (!active.length) return '';
    return '\n\n【世界书设定】\n' + active.map(e=>`[${e.title}]\n${e.content}`).join('\n\n');
}

// 近期聊天摘要（供朋友圈生成使用）
let recentChatContext = '';
function updateRecentChatContext(text) {
    // 保留最近500字
    recentChatContext = (recentChatContext + '\n' + text).slice(-500);
}
function getRecentChatContext() {
    return recentChatContext ? `\n\n【近期聊天话题摘要】\n${recentChatContext}` : '';
}

// ─── Debug 信息面板 ───────────────────────────────────
let debugEnabled = JSON.parse(localStorage.getItem('s_debug_enabled') || 'false');

function debugLog(info) {
    if (!debugEnabled) return;
    const shell = document.getElementById('phone-shell');
    if (!shell) return;
    shell.querySelector('.debug-panel')?.remove();
    const panel = document.createElement('div');
    panel.className = 'debug-panel';
    panel.style.cssText = `position:absolute;bottom:80px;left:8px;right:8px;
        background:rgba(0,0,0,0.82);color:#00ff88;font-size:10px;line-height:1.6;
        padding:8px 10px;border-radius:8px;z-index:99998;font-family:monospace;
        max-height:120px;overflow-y:auto;`;
    panel.innerHTML = Object.entries(info).map(([k,v])=>
        `<div><span style="color:#ffd700;">[${escHtml(k)}]</span> ${escHtml(String(v||''))}</div>`
    ).join('');
    shell.appendChild(panel);
    setTimeout(() => panel.remove(), 6000);
}

function toggleDebug() {
    debugEnabled = !debugEnabled;
    localStorage.setItem('s_debug_enabled', JSON.stringify(debugEnabled));
    showMobileToast(`🐞 Debug 模式：${debugEnabled ? '开启' : '关闭'}`);
}
function showMobileToast(message, duration=3500) {
    const shell = document.getElementById('phone-shell');
    if (!shell) return;
    shell.querySelector('.mobile-toast')?.remove();
    const t = document.createElement('div');
    t.className = 'mobile-toast';
    t.style.cssText = `position:absolute;top:55px;left:5%;width:90%;
        background:rgba(255,255,255,0.97);backdrop-filter:blur(15px);-webkit-backdrop-filter:blur(15px);
        color:#222;box-shadow:0 8px 24px rgba(0,0,0,0.15);padding:12px 16px;border-radius:14px;
        font-size:13px;line-height:1.4;z-index:99999;border-left:4px solid #ff9500;
        transform:translateY(-30px);opacity:0;transition:all 0.35s cubic-bezier(0.1,0.9,0.2,1);`;
    t.innerText = message;
    shell.appendChild(t);
    setTimeout(()=>{t.style.transform='translateY(0)';t.style.opacity='1';},20);
    setTimeout(()=>{t.style.transform='translateY(-30px)';t.style.opacity='0';
        setTimeout(()=>t.remove(),400);},duration);
}

// ─── 路由 ─────────────────────────────────────────────
function openApp(appId) {
    document.querySelectorAll('.screen').forEach(el=>el.classList.remove('active'));
    document.getElementById('home-screen')?.classList.remove('active');
    document.getElementById(`app-${appId}`)?.classList.add('active');
}
function closeApp() {
    document.querySelectorAll('.screen').forEach(el=>el.classList.remove('active'));
    document.getElementById('home-screen')?.classList.add('active');
    resetSettingsMenuState();
}
function openPendingApp(name) { showMobileToast(`📱 "${name}" 暂未开放`); }

function switchSettingsSubPage(id) {
    ['main-menu','page-api','page-voice','page-wallpaper','page-display']
        .forEach(p=>document.getElementById(`settings-${p}`)?.classList.add('hidden'));
    document.getElementById(`settings-page-${id}`)?.classList.remove('hidden');
    const map={api:'API & 模型设置',voice:'语音设置',wallpaper:'个性化美化',display:'显示设置'};
    document.getElementById('settings-nav-title').innerText = map[id]||'设置';
    document.getElementById('settings-back-btn').innerText  = '‹ 返回';
    currentSettingsSubPage = id;
}
function handleSettingsBack() {
    currentSettingsSubPage ? resetSettingsMenuState() : closeApp();
}
function resetSettingsMenuState() {
    ['page-api','page-voice','page-wallpaper','page-display']
        .forEach(p=>document.getElementById(`settings-${p}`)?.classList.add('hidden'));
    document.getElementById('settings-main-menu')?.classList.remove('hidden');
    document.getElementById('settings-nav-title').innerText = '设置';
    document.getElementById('settings-back-btn').innerText  = '‹ 首页';
    currentSettingsSubPage = null;
}

// ─── AI 调用核心 ──────────────────────────────────────
async function callAI({ systemPrompt, messages, onChunk, signal }) {
    const { url, key, model, temp } = activeApiConfig;
    if (!url || !key || !model) throw new Error('请先在设置中配置并激活 API！');
    const resp = await fetch(url.replace(/\/$/,'')+'/chat/completions', {
        method:'POST',
        headers:{'Content-Type':'application/json','Authorization':`Bearer ${key}`},
        body:JSON.stringify({ model, temperature:temp, stream:!!onChunk,
            messages:[{role:'system',content:systemPrompt||'你是一个助手。'},...messages] }),
        signal
    });
    if (!resp.ok) throw new Error(`API ${resp.status}: ${await resp.text()}`);
    if (onChunk) {
        const reader=resp.body.getReader(); const dec=new TextDecoder(); let full='';
        while(true){
            const {done,value}=await reader.read(); if(done)break;
            for(const line of dec.decode(value,{stream:true}).split('\n')){
                const t=line.trim();
                if(!t||t==='data: [DONE]')continue;
                if(t.startsWith('data: ')){
                    try{const d=JSON.parse(t.slice(6))?.choices?.[0]?.delta?.content||'';
                        full+=d;onChunk(d,full);}catch{}
                }
            }
        }
        return full;
    } else {
        return (await resp.json()).choices?.[0]?.message?.content||'';
    }
}

// ─── 时钟 ─────────────────────────────────────────────
function startLiveClock() {
    const el=document.getElementById('live-clock');
    const upd=()=>{if(el)el.innerText=nowTime();};
    upd(); setInterval(upd,1000);
}