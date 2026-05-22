// ==========================================================================
// weibo-search.js — 搜索 / 热搜 / 世界书联动 v2
// ==========================================================================

let hotTrends = JSON.parse(localStorage.getItem('s_wb_hot_trends') || '[]');
let hotTrendsInitialized = hotTrends.length > 0;

function saveHotTrends() {
    localStorage.setItem('s_wb_hot_trends', JSON.stringify(hotTrends));
}

function initWeiboSearch() {
    if (!hotTrendsInitialized) {
        renderWeiboHotList(true);
        initHotTrends();
    } else {
        renderWeiboHotList();
    }
    bindSearchInput();
}

// ── 初始化热搜：保证5条AI + 最多5条真实 ──────────────
async function initHotTrends() {
    const [aiRes, realRes] = await Promise.allSettled([
        generateAIHotTrends(5),
        fetchRealHotTrends(5)
    ]);
    let aiList   = aiRes.status   === 'fulfilled' ? aiRes.value   : [];
    let realList = realRes.status === 'fulfilled' ? realRes.value : [];

    // AI不足时用本地补全到5条
    if (aiList.length < 5) {
        aiList = [...aiList, ...buildFallbackAITrends(5 - aiList.length)];
    }
    // 真实热搜：有多少用多少，不用占位补
    // 最终：5条AI在前，真实热搜跟后（最多5条）
    const merged = [...aiList.slice(0,5), ...realList.slice(0,5)];
    hotTrends = merged.map((t,i) => ({ num:i+1, title:t.title, tag:t.tag||'', source:t.source||'ai' }));
    hotTrendsInitialized = true;
    saveHotTrends();
    renderWeiboHotList();
}


// 5条AI热搜（角色+剧情+世界书）
async function generateAIHotTrends(count=5) {
    const ap = getActiveProfile();
    const names = wechatContacts.map(c=>c.name).join("、") || "";
    const wbCtx = (typeof wbCtxHot==="function"?wbCtxHot():weiboWorldBookContext("hot"));
    const chatCtx = getRecentChatContext();
    const raw = await callAI({
        systemPrompt: "你是微博热搜生成器。每条5-15字口语词条，像真实微博热搜。示例：「XX官宣新剧」「XX直播翻车」「XX回应黑料」。禁止文艺化和长句子。只输出JSON。",
        messages:[{role:"user",content:`角色：${names||"无"}\n用户：${ap?.name||"未知"}\n${wbCtx}${chatCtx}\n\n生成${count}条与角色、剧情、近期互动相关的热搜。角色信息不足时根据世界书和近期聊天补充。\n只返回JSON：[{"title":"词条","tag":"爆/热/新或空字符串"}]`}]
    });
    return parseAiJson(raw).slice(0,count).map(t=>({ title:t.title, tag:t.tag||"", source:"ai" }));
}

function buildFallbackAITrends(count) {
    const ap = getActiveProfile();
    const names = wechatContacts.slice(0,4).map(c=>c.name);
    const pool = [`${names[0]||"角色"}最新动态`,`${names[0]||"角色"}被拍到`,`${names[1]||"角色二"}新消息`,`${ap?.name||"用户"}今日动向`,`${names[2]||"角色三"}引发争议`,"剧情新进展","世界线更新"];
    return pool.slice(0,count).map(t=>({ title:t, tag:"", source:"ai" }));
}

async function fetchRealHotTrends(count=5) {
    return await fetchRealByAI('微博今日热搜榜', count, () => false);
}

function buildFallbackRealTrends(count) {
    const pool = [{title:"今日娱乐热点",tag:"热",source:"real"},{title:"明星最新资讯",tag:"",source:"real"},{title:"影视圈新动态",tag:"新",source:"real"},{title:"综艺节目播出",tag:"",source:"real"},{title:"网络热议话题",tag:"热",source:"real"}];
    return pool.slice(0,count);
}

// ── 核心：通过用户配置的AI联网搜索获取真实结果 ────────
async function fetchRealByAI(query, count, filterFn) {
    const isHotSearch = query.includes('热搜');
    const prompt = isHotSearch
        ? `请联网搜索当前微博/微信/抖音等平台真实热搜榜单，返回${count}条当前真实存在、关注度高的热搜词条。
必须是今天或近期真实发生的事件，不要编造。
优先选择：娱乐圈、明星、综艺、影视、社会热点类内容。
格式：5-15字口语词条，类似真实微博热搜。
只返回JSON：[{"title":"词条","tag":"热/新/爆或空","desc":"一句话事件说明"}]`
        : `请联网搜索「${query}」相关的娱乐/八卦/热点信息，返回${count}条真实存在、关注度高的相关词条。
必须是真实可查的信息（明星新闻、综艺播出、影视动态、八卦爆料等），不要编造。
优先选择：有争议性、有讨论度、接近娱乐八卦的内容。
格式：5-15字口语词条，类似真实微博热搜。
只返回JSON：[{"title":"词条","tag":"热/新/爆或空","desc":"一句话说明（必填，说明事件背景）"}]`;

    try {
        const raw = await callAI({
            systemPrompt: [
                '你是一个娱乐八卦信息检索助手，擅长搜索明星动态、娱乐圈新闻、热点事件。',
                '你必须联网获取真实信息，不编造内容。',
                '只输出JSON，不输出任何解释。'
            ].join('\n'),
            messages:[{role:'user',content:prompt}]
        });
        const items = parseAiJson(raw);
        const results = items
            .map(t => ({
                title:(t.title||'').trim().slice(0,25),
                tag:t.tag||'',
                desc:t.desc||'',
                source:'real'
            }))
            .filter(t => t.title && t.title.length > 2 && !filterFn(t.title));

        // 只有真实结果不足时才补fallback，不强制补全到count
        // （宁可少几条，也不用占位污染）
        return results.slice(0, count);
    } catch(e) {
        return [];
    }
}

// ── 热搜榜渲染 ────────────────────────────────────────
function renderWeiboHotList(loading=false) {
    const hotList = document.getElementById('weibo-hot-list-container');
    if (!hotList) return;
    if (loading) {
        hotList.innerHTML = `<div style="text-align:center;padding:30px;color:#8e8e93;font-size:13px;">
            正在生成专属热搜…</div>`;
        return;
    }
    hotTrends.forEach((t,i) => t.num = i+1);
    hotList.innerHTML = hotTrends.map(t => `
        <div class="wb-hot-item" data-title="${escHtml(t.title)}">
            <span class="wb-hot-num${t.num>3?' gray':''}">${t.num}</span>
            <div style="flex:1;display:flex;align-items:center;gap:4px;min-width:0;">
                <span style="font-size:14px;color:#333;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                    #${escHtml(t.title)}#</span>
                ${t.source==='real'?'<span style="font-size:10px;color:#1565c0;flex-shrink:0;">实时</span>':''}
            </div>
            ${t.tag ? `<span class="wb-hot-tag">${escHtml(t.tag)}</span>` : ''}
        </div>`).join('');
    hotList.querySelectorAll('.wb-hot-item').forEach(item => {
        item.addEventListener('click', () => {
            addToHotTrends(item.dataset.title);
            openHotDetail(item.dataset.title);
        });
    });
}

// 供顶部刷新按钮调用
async function weiboDiscoverRefresh() {
    hotTrendsInitialized = false;
    renderWeiboHotList(true);
    showMobileToast('正在刷新热搜…');
    try {
        await initHotTrends();
        showMobileToast('✅ 热搜已更新');
    } catch(e) {
        showMobileToast('⚠️ 刷新失败');
    }
}

function addToHotTrends(title) {
    if (hotTrends.some(t => t.title === title)) return;
    hotTrends.unshift({ num:1, title, tag:'新', source:'user' });
    if (hotTrends.length > 12) hotTrends = hotTrends.slice(0, 12);
    saveHotTrends();
    renderWeiboHotList();
}

// ── 搜索框（只保留搜索按钮，删除世界书按钮） ──────────
function bindSearchInput() {
    const searchInput = document.getElementById('wb-search-input');
    if (!searchInput) return;
    // 搜索按钮（HTML里已有，这里只绑事件）
    const searchBtn = document.getElementById('wb-search-btn');
    if (searchBtn && !searchBtn.dataset.bound) {
        searchBtn.dataset.bound = '1';
        searchBtn.addEventListener('click', () => doSearch(searchInput.value.trim()));
    }
    if (!searchInput.dataset.bound) {
        searchInput.dataset.bound = '1';
        searchInput.addEventListener('keypress', e => {
            if (e.key === 'Enter') doSearch(searchInput.value.trim());
        });
    }
}

// ── 搜索：单次AI调用 + 真实引擎，共8条结果 ───────────
async function doSearch(keyword) {
    if (!keyword) return;
    const shell = document.getElementById('phone-shell');
    document.getElementById('wb-search-result-page')?.remove();

    const page = document.createElement('div');
    page.id = 'wb-search-result-page';
    page.style.cssText = `position:absolute;top:0;left:0;width:100%;height:100%;
        background:#f2f2f7;z-index:2000;display:flex;flex-direction:column;animation:slideInRight 0.25s ease-out;`;
    page.innerHTML = `
        <div class="app-nav" style="background:#fff;border-bottom:0.5px solid #e1e1e1;">
            <button id="wb-sr-back" style="background:none;border:none;color:#ff8200;font-size:16px;cursor:pointer;">‹ 返回</button>
            <div style="font-size:15px;font-weight:600;flex:1;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                #${escHtml(keyword)}#</div>
            <div style="width:45px;"></div>
        </div>
        <div id="wb-sr-body" style="flex:1;overflow-y:auto;">
            <div style="text-align:center;padding:40px;color:#8e8e93;font-size:13px;">检索中…</div>
        </div>`;
    shell.appendChild(page);
    page.querySelector('#wb-sr-back').addEventListener('click', () => page.remove());

    // 并行：单次AI调用（5条）+ 真实搜索（3条）
    const [aiRes, realRes] = await Promise.allSettled([
        searchAIItems(keyword, 5),
        searchRealItems(keyword, 3)
    ]);

    const aiList   = aiRes.status   === 'fulfilled' ? aiRes.value   : [];
    const realList = realRes.status === 'fulfilled' ? realRes.value : [];

    const body = document.getElementById('wb-sr-body');
    if (!body) return;

    // AI结果保证5条（已有补全逻辑），真实结果有多少显示多少（不占位）
    const allItems = [...aiList.slice(0,5), ...realList];
    if (allItems.length === 0) {
        body.innerHTML = `<div style="text-align:center;padding:40px;color:#8e8e93;font-size:13px;">未找到相关结果</div>`;
        return;
    }

    body.innerHTML = `
        <div style="font-size:12px;color:#6d6d72;padding:8px 16px;">
            ${aiList.length} 条角色相关 · ${realList.length} 条实时热点</div>
        <div style="background:#fff;">
            ${allItems.map((item,i) => `
                <div class="wb-sr-item" data-title="${escHtml(item.title)}"
                     style="display:flex;align-items:center;padding:14px 16px;
                     border-bottom:0.5px solid #f2f2f7;cursor:pointer;">
                    <span style="width:24px;font-weight:bold;color:${i<3?'#ff3b30':'#999'};font-size:15px;">${i+1}</span>
                    <div style="flex:1;min-width:0;">
                        <div style="font-size:14px;color:#111;font-weight:500;
                             overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                            #${escHtml(item.title)}#</div>
                        ${item.desc?`<div style="font-size:12px;color:#8e8e93;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(item.desc)}</div>`:''}
                    </div>
                    <div style="display:flex;align-items:center;gap:4px;flex-shrink:0;margin-left:6px;">
                        ${item.source==='real'?'<span style="font-size:10px;color:#1565c0;">实时</span>':'<span style="font-size:10px;color:#ff8200;">角色</span>'}
                        ${item.tag?`<span style="background:${item.tag==='爆'?'#ff3b30':'#ff9500'};color:#fff;font-size:10px;padding:1px 4px;border-radius:3px;">${item.tag}</span>`:''}
                    </div>
                </div>`).join('')}
        </div>`;

    body.querySelectorAll('.wb-sr-item').forEach(el => {
        el.addEventListener('click', () => {
            addToHotTrends(el.dataset.title);
            openHotDetail(el.dataset.title);
        });
    });
}

// 单次AI调用生成5条强相关词条
async function searchAIItems(keyword, count=5) {
    const ap = getActiveProfile();
    const wbCtx = (typeof wbCtxSearch==="function"?wbCtxSearch():weiboWorldBookContext("search"));

    // 检查是否为角色名
    const matchedContact = wechatContacts.find(c =>
        c.name === keyword || c.name.includes(keyword) || keyword.includes(c.name)
    );
    // 是角色名：优先用该角色完整档案；否则用全部相关信息
    const contextStr = matchedContact
        ? `角色档案——${matchedContact.name}：${matchedContact.systemPrompt||''}\n用户：${ap?.name||''}，${ap?.systemPrompt||''}\n${wbCtx}`
        : `用户：${ap?.name||''}，${ap?.systemPrompt||''}\n${wbCtx}`;

    const priorityNote = matchedContact
        ? `关键词「${keyword}」是已知角色名，必须围绕该角色生成，不要生成无关内容。`
        : `围绕关键词「${keyword}」生成，结合上述档案信息。`;

    const raw = await callAI({
        systemPrompt: [
            `你是微博搜索引擎，用户搜索：「${keyword}」`,
            priorityNote,
            '每条5-15字，口语化，类似真实微博热搜格式。',
            '禁止文艺化和长句子。只输出JSON，不输出解释。'
        ].join('\n'),
        messages:[{role:'user',content:
            `参考信息：\n${contextStr}\n\n生成${count}条与「${keyword}」强相关的词条，内容必须与关键词直接相关。\n只返回JSON：[{"title":"词条","desc":"可选简介","tag":"热/新/爆或空"}]`
        }]
    });
    const items = parseAiJson(raw).map(t=>({ ...t, source:'ai' }));
    // 不足时补全
    if (items.length < count) {
        const name = matchedContact?.name || keyword;
        const fallback = [`${name}相关话题`,`${name}最新消息`,`${name}引发讨论`,`#${keyword}#热议`,`关于${keyword}的一切`];
        for (let i=items.length; i<count; i++) {
            items.push({ title: fallback[i]||`${keyword}${i+1}`, desc:'', tag:'', source:'ai' });
        }
    }
    return items.slice(0, count);
}

// 真实搜索3条结果，过滤特定词条，不足时补全
async function searchRealItems(keyword, count=3) {
    const romanceWords = /恋爱|结婚|婚姻|出轨|分手|前任|男女朋友|情侣|约会|暧昧|在一起|恋情|官宣恋/;
    const ap = getActiveProfile();
    const roleNames = wechatContacts.map(c=>c.name);
    const myName = ap?.name || '';

    // 过滤规则：词条同时包含"已知角色名"+"非用户的其他名字"+"恋爱词汇"时才过滤
    const shouldFilter = (title) => {
        const hasRole = roleNames.some(n => title.includes(n));
        const hasRomance = romanceWords.test(title);
        if (!hasRole || !hasRomance) return false;
        // 检查是否还有非角色、非用户的其他名字（简单判断：有2个以上不同名词）
        const hasOtherName = roleNames.some(n => {
            // 词条中除了角色名外，还包含另一个非用户名字
            const titleWithoutRole = title.replace(n, '');
            return titleWithoutRole.length > 4 && !titleWithoutRole.includes(myName);
        });
        return hasOtherName;
    };

    // 用 AI 联网搜索获取真实结果（兼容所有API类型）
    const results = await fetchRealByAI(keyword, count, shouldFilter);
    return results;
}

// ── 热搜详情页 ────────────────────────────────────────
function openHotDetail(title) {
    const shell = document.getElementById('phone-shell');
    document.getElementById('wb-hot-detail-page')?.remove();
    const page = document.createElement('div');
    page.id = 'wb-hot-detail-page';
    page.style.cssText = `position:absolute;top:0;left:0;width:100%;height:100%;
        background:#f2f2f7;z-index:2000;display:flex;flex-direction:column;animation:slideInRight 0.25s ease-out;`;
    let hotComments = [];
    page.innerHTML = `
        <div class="app-nav" style="background:#fff;border-bottom:0.5px solid #e1e1e1;">
            <button id="wb-hot-back" style="background:none;border:none;color:#ff8200;font-size:16px;cursor:pointer;">‹ 返回</button>
            <div style="font-size:15px;font-weight:600;color:#333;flex:1;text-align:center;
                 overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:200px;">
                 #${escHtml(title)}#</div>
            <div style="width:45px;"></div>
        </div>
        <div id="wb-hot-detail-body" style="flex:1;overflow-y:auto;">
            <div style="text-align:center;padding:40px;color:#8e8e93;font-size:13px;">正在生成话题详情…</div>
        </div>`;
    shell.appendChild(page);
    page.querySelector('#wb-hot-back').addEventListener('click', () => page.remove());

    const ap = getActiveProfile();
    const wbCtx = (typeof wbCtxHot==="function"?wbCtxHot():weiboWorldBookContext("hot"));
    const myInfo = ap ? `${ap.name}：${ap.systemPrompt||''}` : '';

    callAI({
        systemPrompt: '你是微博话题详情生成器，只输出JSON，不输出任何解释。',
        messages:[{role:'user',content:
            `话题：#${title}#\n用户：${myInfo}\n${wbCtx}\n\n生成：1.话题详情200字内 2.10条网友评论（30字内）\n只返回JSON：{"detail":"内容","comments":[{"name":"用户名","content":"评论"}]}`
        }]
    }).then(raw => {
        const data = parseAiJson(raw);
        hotComments = data.comments || [];
        const body = document.getElementById('wb-hot-detail-body');
        if (!body) return;

        const avPool = ['😀','🌸','🔥','⭐','💎','🎭','🌙','🐱','🦊','🎵'];
        const cpPool = ['#5856d6','#34c759','#ff2d55','#007aff','#ff9500','#af52de'];
        const renderItems = () => hotComments.map((c,i) => `
            <div style="display:flex;gap:10px;margin-bottom:12px;align-items:flex-start;">
                <div style="width:30px;height:30px;border-radius:50%;background:${cpPool[i%cpPool.length]};
                     display:flex;align-items:center;justify-content:center;font-size:15px;flex-shrink:0;">
                     ${avPool[i%avPool.length]}</div>
                <div style="flex:1;">
                    <div style="font-size:12px;font-weight:600;color:#333;">${escHtml(c.name)}</div>
                    <div style="font-size:13px;color:#444;line-height:1.5;margin-top:2px;">${escHtml(c.content)}</div>
                </div>
            </div>`).join('');

        body.innerHTML = `
            <div style="background:#fff;margin-bottom:8px;padding:16px;">
                <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px;">
                    <span style="background:#ff3b30;color:#fff;font-size:11px;padding:2px 8px;border-radius:4px;font-weight:700;">话题</span>
                    <span style="font-size:15px;font-weight:700;color:#222;">#${escHtml(title)}#</span>
                </div>
                <div style="font-size:14px;color:#444;line-height:1.7;">${escHtml(data.detail)}</div>
            </div>
            <div style="background:#fff;padding:12px 16px;">
                <div id="hot-cmt-title" style="font-size:13px;font-weight:600;color:#333;margin-bottom:10px;">
                    💬 网友热议（${hotComments.length}条）</div>
                <div id="hot-comments-list">${renderItems()}</div>
                <button id="hot-load-more" style="width:100%;background:none;border:0.5px solid #e5e5ea;
                    border-radius:8px;padding:8px;font-size:12px;color:#ff8200;cursor:pointer;margin-top:4px;">
                    加载更多评论</button>
            </div>`;

        body.querySelector('#hot-load-more').addEventListener('click', async function() {
            this.textContent = '生成中…'; this.disabled = true;
            try {
                const raw2 = await callAI({
                    systemPrompt: '你是微博评论生成器，只输出JSON。',
                    messages:[{role:'user',content:
                        `话题「${title}」再生成10条新评论（与已有${hotComments.length}条不重复），30字内。${wbCtx}\n只返回JSON：[{"name":"用户名","content":"评论"}]`
                    }]
                });
                hotComments = [...hotComments, ...parseAiJson(raw2)];
                document.getElementById('hot-comments-list').innerHTML = renderItems();
                document.getElementById('hot-cmt-title').textContent = `💬 网友热议（${hotComments.length}条）`;
                this.textContent = '加载更多评论'; this.disabled = false;
            } catch(e) {
                showMobileToast(`❌ ${e.message}`);
                this.textContent = '加载更多评论'; this.disabled = false;
            }
        });
    }).catch(e => {
        const body = document.getElementById('wb-hot-detail-body');
        if (body) body.innerHTML = `<div style="text-align:center;padding:40px;color:#ff3b30;font-size:13px;">❌ ${escHtml(e.message)}</div>`;
    });
}


// ── 微博专用世界书管理面板（按分类）────────────────────
const WB_WB_CATEGORIES = [
    { id:'main_feed',   label:'🌟 大号Feed',   desc:'大号Feed NPC帖子生成使用' },
    { id:'studio_feed', label:'🎬 工作室Feed',  desc:'工作室账号Feed内容生成使用' },
    { id:'alt_feed',    label:'👤 小号关注博主', desc:'小号Feed生成的关注博主设定' },
    { id:'hot',         label:'🔥 热搜',        desc:'热搜词条生成使用' },
    { id:'search',      label:'🔍 搜索',        desc:'搜索结果生成使用' },
];

function showWeiboWorldBookPanel() {
    const shell=document.getElementById('phone-shell');
    document.getElementById('wb-worldbook-panel')?.remove();
    const page=document.createElement('div');
    page.id='wb-worldbook-panel';
    page.style.cssText='position:absolute;top:0;left:0;width:100%;height:100%;background:#f2f2f7;z-index:2000;display:flex;flex-direction:column;animation:slideInRight 0.25s ease-out;';
    let activeCategory=WB_WB_CATEGORIES[0].id;

    const renderAll=()=>{
        page.innerHTML=`
            <div class="app-nav" style="background:#fff;border-bottom:0.5px solid #e1e1e1;">
                <button id="wbp-back" style="background:none;border:none;color:#ff8200;font-size:16px;cursor:pointer;">‹ 返回</button>
                <div style="font-size:15px;font-weight:600;">微博世界书</div>
                <button id="wbp-add" style="background:none;border:none;color:#ff8200;font-size:22px;cursor:pointer;padding:0 4px;">＋</button>
            </div>
            <div style="flex:1;overflow-y:auto;">
                ${WB_WB_CATEGORIES.map(cat=>{
                    const entries=weiboWorldBook.filter(e=>(e.category||'main_feed')===cat.id);
                    const entriesHtml = entries.length
                        ? entries.map(e=>{
                            const enabled=e.enabled!==false;
                            const preview=e.content.slice(0,100).replace(/\n/g,' ');
                            return `<div style="background:#fff;padding:12px 16px;border-bottom:0.5px solid #f5f5f5;${!enabled?'opacity:0.45':''}">
                                <div style="display:flex;align-items:flex-start;gap:8px;">
                                    <div style="flex:1;min-width:0;">
                                        <div style="font-size:13px;color:#333;line-height:1.5;
                                             display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${escHtml(preview)}${e.content.length>100?'…':''}</div>
                                    </div>
                                    <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;margin-top:2px;">
                                        <div class="wbwb-toggle" data-id="${e.id}"
                                             style="width:36px;height:22px;border-radius:11px;cursor:pointer;
                                             background:${enabled?'#ff8200':'#ccc'};position:relative;flex-shrink:0;">
                                            <div style="position:absolute;width:16px;height:16px;border-radius:50%;background:#fff;
                                                 top:3px;left:${enabled?'17px':'3px'};box-shadow:0 1px 3px rgba(0,0,0,0.2);transition:left 0.15s;"></div>
                                        </div>
                                        <button class="wbwb-del" data-id="${e.id}"
                                            style="background:none;border:none;color:#ff3b30;font-size:15px;cursor:pointer;padding:2px;">🗑</button>
                                    </div>
                                </div>
                            </div>`;
                        }).join('')
                        : `<div style="padding:12px 16px;font-size:12px;color:#c7c7cc;background:#fff;border-bottom:0.5px solid #f5f5f5;">暂无内容，点＋添加</div>`;

                    return `
                        <!-- 分类标签（竖排，点击展开添加） -->
                        <div class="wbwb-section" data-cat="${cat.id}">
                            <div style="display:flex;align-items:center;justify-content:space-between;
                                 padding:10px 16px 8px;background:#f2f2f7;position:sticky;top:0;z-index:1;">
                                <div style="display:flex;align-items:center;gap:8px;">
                                    <div style="background:#ff8200;color:#fff;font-size:12px;padding:3px 10px;
                                         border-radius:12px;font-weight:600;">${cat.label}</div>
                                    <span style="font-size:12px;color:#8e8e93;">${cat.desc}</span>
                                </div>
                                <button class="wbwb-section-add" data-cat="${cat.id}"
                                    style="background:none;border:none;color:#ff8200;font-size:20px;cursor:pointer;padding:0;line-height:1;">＋</button>
                            </div>
                            <div class="wbwb-entries">${entriesHtml}</div>
                        </div>`;
                }).join('')}
                <div style="height:30px;"></div>
            </div>`;

        page.querySelector('#wbp-back').addEventListener('click',()=>page.remove());
        page.querySelector('#wbp-add').addEventListener('click',()=>showAddWeiboWorldBookModal(activeCategory,renderAll));

        // 各分类的＋按钮
        page.querySelectorAll('.wbwb-section-add').forEach(btn=>{
            btn.addEventListener('click',()=>{
                activeCategory=btn.dataset.cat;
                showAddWeiboWorldBookModal(activeCategory, renderAll);
            });
        });

        // Toggle 开关
        page.querySelectorAll('.wbwb-toggle').forEach(tog=>{
            tog.addEventListener('click',()=>{
                const entry=weiboWorldBook.find(x=>x.id===tog.dataset.id);
                if(!entry)return;
                entry.enabled=entry.enabled===false?true:false;
                save.weiboWB(); renderAll();
            });
        });

        // 删除按钮
        page.querySelectorAll('.wbwb-del').forEach(btn=>{
            btn.addEventListener('click',()=>{
                weiboWorldBook=weiboWorldBook.filter(x=>x.id!==btn.dataset.id);
                save.weiboWB(); renderAll();
                showMobileToast('🗑️ 已删除');
            });
        });
    };

    renderAll();
    shell.appendChild(page);
}

function showAddWeiboWorldBookModal(category, onSave) {
    const shell=document.getElementById('phone-shell');
    document.getElementById('wbwb-add-modal')?.remove();
    const catInfo=WB_WB_CATEGORIES.find(c=>c.id===category)||WB_WB_CATEGORIES[0];
    const modal=document.createElement('div');
    modal.id='wbwb-add-modal';
    modal.style.cssText='position:absolute;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:flex-end;';
    modal.innerHTML=`
        <div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;
             padding:20px 16px 30px;animation:wbSlideUp 0.25s ease-out;max-height:85%;overflow-y:auto;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                <span id="wbwba-cancel" style="color:#666;font-size:14px;cursor:pointer;">取消</span>
                <strong>添加${catInfo.label}设定</strong>
                <span id="wbwba-save" style="color:#ff8200;font-size:14px;font-weight:600;cursor:pointer;">保存</span>
            </div>
            <div style="font-size:12px;color:#8e8e93;padding:0 4px;margin-bottom:10px;">${catInfo.desc}</div>
            <div style="background:#fff;border-radius:12px;overflow:hidden;margin-bottom:10px;">
                <div style="padding:12px 14px;">
                    <textarea id="wbwba-content" rows="9"
                        placeholder="${category==='alt_feed'
                            ?'例：\n关注博主：\n- 摄影师@光影，发街头纪实\n- 美食@深夜食堂，发夜宵探店\n- 好友@一颗糖，互相讨论剧情'
                            :category==='studio_feed'?'例：\n当前宣传任务：新剧《xxx》首播宣传期\n需要控评的热搜：#xxx首播#\n代言品牌：xxx护肤品'
                            :category==='hot'?'例：\n当前热点：角色A和角色B合作新剧官宣\n近期事件：角色A生日粉丝应援\n地点：横店拍摄中'
                            :'写入设定内容（直接写，无需标题格式）…'}"
                        style="width:100%;border:none;outline:none;font-size:13px;color:#333;
                        line-height:1.6;resize:none;background:transparent;min-height:160px;"></textarea>
                </div>
            </div>
            <div style="font-size:11px;color:#8e8e93;padding:0 4px;line-height:1.5;">
                💡 直接写入内容即可，AI生成时会读取并应用。
            </div>
        </div>`;
    shell.appendChild(modal);
    modal.querySelector('#wbwba-cancel').addEventListener('click',()=>modal.remove());
    modal.addEventListener('click',e=>{if(e.target===modal)modal.remove();});
    modal.querySelector('#wbwba-save').addEventListener('click',()=>{
        const content=modal.querySelector('#wbwba-content').value.trim();
        if(!content){showMobileToast('⚠️ 请填写内容');return;}
        // 用内容前20字作为内部标题（不显示给用户）
        const title=content.slice(0,20).replace(/\n/g,' ')+'…';
        weiboWorldBook.unshift({id:`wbwb_${Date.now()}`,title,content,category,enabled:true});
        save.weiboWB();
        modal.remove();
        if(typeof onSave==='function') onSave();
        showMobileToast(`✅ 已添加到${catInfo.label}`);
    });
}