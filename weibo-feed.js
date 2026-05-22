// ==========================================================================
// weibo-feed.js — 微博 Feed / 发帖 / 转发
// ==========================================================================

// ── AI 生成 Feed（每角色独立 callAI，严格隔离） ───────
async function aiGenerateWeiboFeed(count=5) {
    if (wechatContacts.length===0) throw new Error('请先在微信中创建联系人角色！');
    const results = [];
    const pool = [...wechatContacts];
    for (let i=0; i<count; i++) {
        const c = pool[Math.floor(Math.random()*pool.length)];
        // Debug：显示当前角色和世界书
        debugLog({
            type:'微博发帖',
            role: c.name,
            rolePrompt: (c.systemPrompt||'无').slice(0,60),
            worldbook: worldBookEntries.filter(e=>e.enabled!==false).map(e=>e.title).join('、')||'无'
        });
        try {
            const raw = await callAI({
                systemPrompt: [
                    `你是「${c.name}」，一个真实存在的人，不是AI。`,
                    `你的人设：${c.systemPrompt||'无'}`,
                    '只以你自身视角和经历发言，禁止提及其他角色的经历。',
                    '',
                    '【发帖示例 — 你要像真人这样发微博】',
                    '✓ "今天真的累了，什么都不想说"',
                    '✓ "哈哈哈哈哈哈哈哈哈哈哈哈哈哈 不行了"',
                    '✓ "有时候觉得……算了"',
                    '✓ "突然很想吃麻辣烫"',
                    '✓ "这个事情很难解释，反正你们懂的"',
                    '✓ "刚才发生了一件小事 心情好了很多"',
                    '',
                    '【禁止这样发】',
                    '× "今天我深刻地感受到了生活的美好，令人深思。"',
                    '× "作为一名努力的……"',
                    worldBookContext(),
                    '只输出JSON，不输出任何解释。'
                ].filter(Boolean).join('\n'),
                messages:[{role:'user',content:
                    '以你的身份发一条微博（100字内，像真人，有情绪，只写内容本身）。\n只返回JSON：{"content":"内容"}'
                }]
            });
            let content = '';
            try {
                const obj = parseAiJson(raw);
                content = typeof obj === 'string' ? obj : (obj.content || JSON.stringify(obj));
            } catch(_) {
                content = raw.replace(/```json|```|\{.*?"content"\s*:\s*"|"\s*\}.*$/gs, '').trim() || raw.trim();
            }
            const e = realisticEngagement(weiboMeSettings.fansCount);
            // 头像统一读 avatarBase64
            const avSrc = c.avatarBase64 || '';
            results.push({
                id:`p_${Date.now()}_${Math.random().toString(36).slice(2,6)}`,
                accountId:c.id, accountName:c.name,
                accountAvatar: avSrc,
                accountAvatarIsBase64: avSrc.startsWith('data:'),
                accountColor: c.color||'#ff8200',
                verified:false, content, time:nowTime(),
                likes:e.likes, reposts:e.reposts,
                comments:[], commentsExpanded:false, commentsLoading:false,
                liked:false, reposted:false, isMyPost:false
            });
        } catch(e) { /* 单条失败不影响其他 */ }
    }
    return results;
}

// ── NPC活人感：示例驱动，规则放进 user message ────────
// system prompt 只做最简角色定义，不堆规则
const NPC_SYSTEM_BASE = '你是微博普通用户，只输出JSON，不输出任何解释。';

// 活人感示例库（覆盖多种情绪类型）
const NPC_EXAMPLES = `
【禁止生成这种（AI感/总结感）】
× "这条微博内容十分真实，令人感同身受。"
× "博主分享了深刻的人生感悟，值得学习。"
× "作为粉丝，我对此深感认同。"

【要生成这种（真实社交感）】
✓ "哥们你说啥呢我真服了"
✓ "老天爷咋这么准"
✓ "宝宝 你是我永远的宝宝"
✓ "啊这……算了不说了"
✓ "救命我刚好也是这样"
✓ "笑死 完全是我"
✓ "???这说的不是我吧"
✓ "嗯嗯嗯嗯嗯嗯 对的对的"
✓ "好家伙"
✓ "等一下……这个我有话说"
✓ "我的天哪 怎么有人说出了我的心声"
✓ "这个不行 我要截图发给我朋友"
`.trim();

const NPC_DM_EXAMPLES = `
【禁止】
× "您好，看了您的微博深受感动，特来发私信表达感谢。"
× "作为您的粉丝，我对您的才华十分钦佩。"

【要这种】
✓ "哥哥！！！！！！！！"
✓ "你今天的微博我看了三遍"
✓ "求求你快更新啊我等不了了"
✓ "你真的不知道你有多少人喜欢你"
✓ "我就想说……谢谢你"
✓ "能不能出来见我一面（玩笑）"
`.trim();

// ── AI 生成评论 ───────────────────────────────────────
async function aiGenerateMoreComments(postContent, existingCount=0, isRepostContext=null) {
    const ctx = worldBookContext();
    let userMsg;

    if (isRepostContext) {
        const { myName, originalName, comment } = isRepostContext;
        userMsg = `微博内容：「${postContent}」
转发者：${myName}，原作者：${originalName}，附言：「${comment||'无'}」
${ctx}

${NPC_EXAMPLES}

根据以上微博内容，生成10条评论。
要求：结合双方身份关系（合作/唯粉/CP粉/吃瓜/友情），口语化，有情绪，15-40字。
不重复，风格多样。
只返回JSON：[{"name":"用户名","content":"评论"}]`;
    } else {
        userMsg = `微博内容：「${postContent}」
${ctx}

${NPC_EXAMPLES}

根据以上微博内容，生成10条真实感强的评论（与已有${existingCount}条不重复）。
要求：口语化，有情绪，15-40字，风格多样（夸/调侃/好奇/吐槽/震惊/共鸣）。
只返回JSON：[{"name":"用户名","content":"评论"}]`;
    }

    const raw = await callAI({
        systemPrompt: NPC_SYSTEM_BASE,
        messages:[{role:'user',content:userMsg}]
    });
    const ap2=['😀','🌸','🔥','⭐','💎','🎭','🌙','🐱','🦊','🎵','🎪','🦋'];
    const cp=['#5856d6','#34c759','#ff2d55','#007aff','#ff9500','#af52de','#ff3b30','#30b0c7'];
    return parseAiJson(raw).map((c,i)=>({
        name:c.name, content:c.content,
        avatar:ap2[(existingCount+i)%ap2.length],
        color:cp[(existingCount+i)%cp.length]
    }));
}

// ── 发帖状态（模块级，供 submitWeibPost 读取） ───────────
let _composeImgDesc='';
let _composeAtList=[];

// ── 初始化 Feed ───────────────────────────────────────
function initWeiboFeed() {
    renderWeibFeed();
    document.getElementById('compose-cancel')?.addEventListener('click',()=>
        document.getElementById('weibo-compose-modal')?.classList.add('wb-hidden'));
    document.getElementById('compose-submit-btn')?.addEventListener('click', submitWeibPost);
    updateFeedTabVisibility();
    // 绑定推荐/同城 Tab
    document.querySelectorAll('.wb-feed-tab').forEach(tab=>{
        tab.addEventListener('click',()=>{
            document.querySelectorAll('.wb-feed-tab').forEach(t=>{
                t.style.borderBottomColor='transparent'; t.style.color='#666'; t.style.fontWeight='400';
            });
            tab.style.borderBottomColor='#ff8200'; tab.style.color='#ff8200'; tab.style.fontWeight='600';
            const isNearby=tab.dataset.ftab==='nearby';
            document.getElementById('weibo-feed-container').style.display=isNearby?'none':'block';
            const nearbyEl=document.getElementById('weibo-nearby-container');
            if(nearbyEl) nearbyEl.style.display=isNearby?'block':'none';
            if(isNearby) renderNearbyFeed();
        });
    });
}

// 根据账号类型控制同城 Tab 的显示/隐藏
function updateFeedTabVisibility() {
    const isAlt = (typeof weiboActiveAccount!=='undefined' ? weiboActiveAccount : 'main') === 'alt';
    const nearbyTab = document.querySelector('.wb-feed-tab[data-ftab="nearby"]');
    const feedTabBar = nearbyTab?.parentElement;
    if(!feedTabBar) return;

    if(isAlt){
        // 小号：显示同城 Tab
        feedTabBar.style.display='flex';
        nearbyTab.style.display='flex';
    }else{
        // 大号/工作室：隐藏整个 Tab 栏（只有推荐，不需要切换）
        feedTabBar.style.display='none';
        // 确保 Feed 显示、同城隐藏
        const feedContainer=document.getElementById('weibo-feed-container');
        const nearbyContainer=document.getElementById('weibo-nearby-container');
        if(feedContainer) feedContainer.style.display='block';
        if(nearbyContainer) nearbyContainer.style.display='none';
        // 重置 Tab 高亮到推荐
        document.querySelectorAll('.wb-feed-tab').forEach(t=>{
            if(t.dataset.ftab==='recommend'){
                t.style.borderBottomColor='#ff8200'; t.style.color='#ff8200'; t.style.fontWeight='600';
            }else{
                t.style.borderBottomColor='transparent'; t.style.color='#666'; t.style.fontWeight='400';
            }
        });
    }
}

// ── 供顶部导航栏统一调用 ─────────────────────────────
async function weiboFeedRefresh() {
    const btn=document.getElementById('weibo-global-refresh');
    if(btn){btn.style.opacity='0.4';btn.style.pointerEvents='none';}

    const accountType = (typeof weiboActiveAccount!=='undefined' ? weiboActiveAccount : null)
                     || (typeof getActiveWeiboAccount!=='function' ? null : getActiveWeiboAccount()?.accountType)
                     || 'main';

    try{
        if(accountType==='studio'){
            await refreshStudioFeed();
        }else if(accountType==='alt'){
            await refreshAltFeed();
        }else{
            // 大号：角色帖子 + NPC帖子
            showMobileToast('🤖 生成角色帖子 + NPC帖子…');
            const [rolePosts, npcPosts] = await Promise.allSettled([
                wechatContacts.length>0 ? aiGenerateWeiboFeed(wechatContacts.length) : Promise.resolve([]),
                aiGenerateNPCPosts()
            ]);
            const newPosts=[
                ...(rolePosts.status==='fulfilled'?rolePosts.value:[]),
                ...(npcPosts.status==='fulfilled'?npcPosts.value:[])
            ];
            newPosts.sort(()=>Math.random()-0.5);
            weiboPosts=[...newPosts,...weiboPosts].slice(0,100);
            save.posts(); renderWeibFeed();
            showMobileToast(`✨ 已推送 ${newPosts.length} 条新内容！`);
        }
    }catch(e){showMobileToast(`❌ ${e.message}`);}
    if(btn){btn.style.opacity='1';btn.style.pointerEvents='auto';}
}

// ── 工作室账号 Feed ────────────────────────────────────
async function refreshStudioFeed() {
    showMobileToast('🎬 生成工作室Feed…');
    const ap=getActiveProfile();
    const me=typeof getActiveWeiboAccount==='function'?getActiveWeiboAccount():weiboMeSettings;
    const studioCtx=typeof wbCtxStudio==='function'?wbCtxStudio():weiboWorldBookContext('studio_feed');
    const roleNames=wechatContacts.map(c=>c.name).join('、')||'';

    const raw=await callAI({
        systemPrompt: NPC_SYSTEM_BASE,
        messages:[{role:'user',content:
`工作室账号：${me.name||''}
艺人：${ap?.name||''}，${ap?.systemPrompt||''}
${studioCtx}

生成10条工作室微博Feed帖子（5条大粉/官博/营销号发关于「${ap?.name||'艺人'}」的话题帖子，5条NPC路人/媒体/品牌）。
风格：真实微博运营号风格，有话题标签#xxx#，有数据互动，内容结合艺人当前动态。
${NPC_EXAMPLES}
只返回JSON：[{"name":"发帖账号名","type":"official/kol/media/brand/passerby","content":"帖子内容","verified":true或false,"fans":"粉丝数如10.2万"}]`
        }]
    });
    const items=parseAiJson(raw);
    const colorPool=['#ff8200','#5856d6','#e91e63','#007aff','#ff9500','#34c759'];
    const newPosts=items.slice(0,10).map((item,i)=>{
        const e=realisticEngagement(parseInt((item.fans||'10万').replace(/[^0-9]/g,''))*10000||100000);
        return {
            id:`studio_${Date.now()}_${i}`,
            accountId:`studio_npc_${i}`,
            accountName:item.name||`账号${i+1}`,
            accountAvatar:'',accountAvatarIsBase64:false,
            accountColor:colorPool[i%colorPool.length],
            verified:item.verified||false,
            content:item.content||'',
            time:nowTime(), likes:e.likes, reposts:e.reposts,
            comments:[],commentsExpanded:false,commentsLoading:false,
            liked:false,reposted:false,isMyPost:false,isNPC:true,npcType:'studio'
        };
    });
    newPosts.sort(()=>Math.random()-0.5);
    weiboPosts=[...newPosts,...weiboPosts].slice(0,100);
    save.posts(); renderWeibFeed();
    showMobileToast(`✨ 工作室Feed 已生成 ${newPosts.length} 条`);
}

// ── 小号 Feed ─────────────────────────────────────────
// ── 同城 Feed（小号账号专用，不理智粉丝内容）────────────
let nearbyPosts=[];
let nearbyInitialized=false;

function renderNearbyFeed() {
    const container=document.getElementById('weibo-nearby-container');
    if(!container)return;
    if(nearbyInitialized&&nearbyPosts.length>0){
        renderNearbyCards(); return;
    }
    if(!nearbyInitialized){
        container.innerHTML=`<div style="text-align:center;padding:40px 20px;color:#8e8e93;font-size:13px;line-height:2;">
            📍 正在加载同城内容…</div>`;
        generateNearbyPosts();
    }
}

function renderNearbyCards(){
    const container=document.getElementById('weibo-nearby-container');
    if(!container)return;
    container.innerHTML=`
        <div style="padding:8px 12px;background:#f2f2f7;font-size:12px;color:#8e8e93;
             display:flex;justify-content:space-between;align-items:center;">
            <span>📍 同城推荐</span>
            <button id="nearby-refresh" style="background:none;border:none;color:#ff8200;font-size:12px;cursor:pointer;">刷新</button>
        </div>
        ${nearbyPosts.map((p,i)=>`
            <div style="background:#fff;padding:14px 16px;border-bottom:0.5px solid #f2f2f7;">
                <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">
                    <div style="width:36px;height:36px;border-radius:50%;background:${p.color||'#ff8200'};
                         display:flex;align-items:center;justify-content:center;font-size:18px;flex-shrink:0;">${p.avatar||'👤'}</div>
                    <div style="flex:1;min-width:0;">
                        <div style="font-size:13px;font-weight:500;color:#111;">${escHtml(p.name)}</div>
                        <div style="font-size:11px;color:#8e8e93;">📍 ${escHtml(p.location||'同城')} · ${p.time||''}</div>
                    </div>
                </div>
                <div style="font-size:14px;color:#1c1c1e;line-height:1.6;white-space:pre-wrap;word-break:break-all;">${escHtml(p.content)}</div>
                <div style="display:flex;gap:20px;margin-top:8px;font-size:12px;color:#8e8e93;">
                    <span>🔁 ${formatNum(p.reposts||0)}</span>
                    <span>💬 ${formatNum(Math.floor((p.likes||0)*0.12+(p.reposts||0)*0.35)|0)}</span>
                    <span>🤍 ${formatNum(p.likes||0)}</span>
                </div>
            </div>`).join('')}`;
    container.querySelector('#nearby-refresh')?.addEventListener('click',()=>{
        nearbyInitialized=false; nearbyPosts=[];
        renderNearbyFeed();
    });
}

async function generateNearbyPosts(){
    const ap=getActiveProfile();
    const me=typeof getActiveWeiboAccount==='function'?getActiveWeiboAccount():weiboMeSettings;
    const altCtx=typeof wbCtxAlt==='function'?wbCtxAlt():weiboWorldBookContext('alt_feed');

    try{
        const raw=await callAI({
            systemPrompt: NPC_SYSTEM_BASE,
            messages:[{role:'user',content:
`艺人：${ap?.name||'明星'}，${ap?.systemPrompt||''}
${altCtx}

【核心任务：生成10条极度偏执的网络追星言论】
你现在需要针对艺人「${ap?.name||''}」，生成10条网络极化粉丝的发言。结合艺人具体人设和当前剧情，确保有极高的一线追星、前线代拍、唯粉和CP粉的真实黑话语感。

【言论类型分布】：
1.【前线内部数据与物料信息流通（核心特色）】：
用极其冰冷、明码标价、熟练的简写符号，分享前线蹲点抓拍的独家素材或内部行程，格式要求极其精简、符号化。
典型高频黑话：出fo（直拍）、出hb/路透、房间号、xx/s（秒数）。
* 格式要求：不要带情绪废话，全是密集符号和缩写（例：“26.6.15 user走路7s”“出hb+fj号”.

2.【极端前线线下围堵】：
透露出对艺人线下非公开露面点（保姆车、电梯口、下榻点）的严密关注和心理施压。
典型画风：跟车、18楼、等到了、就在对面、别逼我。

3.【逆向粉丝的情感宣泄与指责】：
因付出得不到情绪反馈而产生怨气。认为艺人的一切都是粉丝打投给的，用最挑剔的语言密集攻击艺人的生图状态、微表情或工作态度。

4.【自命不凡的内部消息爆料】：
以“掌控正主真实生活内幕”为傲，用轻蔑、笃定的语气向普通唯粉或路人炫耀自己知道的恋爱、社交圈亲密细节。
典型画风：“跟了这么久我还能不知道吗”、“车上开始和某某打视频了”、“想看的扣1”。

5.【偏执独占粉丝的手撕对家】：
极端唯粉，视剧组、合作演员为“吸血鬼”。不允许任何人分走光芒，用极具攻击性的语言抵制合作对象或对家。

6.【极端CP粉的圈地自萌与疯狂反扑】：
将两人的合作无限放大，坚信绝对在真谈。把所有日常都解读为“暗号”，并对澄清的唯粉进行反击。

【执行要求】：
- 语气要极度亢奋、充满压迫感：大量使用问号和感叹号，配合"微笑"、"吐"、"白眼"等情绪表达。
- 细节要极其垂直：精准到具体的地点、具体的剧组、或极其具体的饭圈黑话（如切号、大粉、洗广场、抬咖、点点头、白一眼、打视频、不敬业）。
- 杜绝 AI 味：没有反思，没有道德感，全是纯粹的、自私的情感宣泄。

${NPC_EXAMPLES}

每条内容结合艺人「${ap?.name||''}」的具体人设和当前剧情，有真实的饭圈语感。
只返回JSON：[{"name":"发帖用户名","content":"微博内容","location":"城市名","reposts":数字,"likes":数字,"avatar":"emoji"}]`
            }]
        });
        const items=parseAiJson(raw);
        const colorPool=['#f44336','#e91e63','#9c27b0','#3f51b5','#607d8b','#ff9800','#795548','#ff5722'];
        nearbyPosts=items.slice(0,10).map((item,i)=>({
            ...item,
            color: colorPool[i%colorPool.length],
            time: nowTime()
        }));
        nearbyInitialized=true;
        renderNearbyCards();
    }catch(e){
        const container=document.getElementById('weibo-nearby-container');
        if(container) container.innerHTML=`<div style="text-align:center;padding:30px;color:#ff3b30;font-size:13px;">❌ ${escHtml(e.message)}</div>`;
    }
}

async function refreshAltFeed() {
    showMobileToast('👤 生成小号Feed…');
    const altCtx=typeof wbCtxAlt==='function'?wbCtxAlt():weiboWorldBookContext('alt_feed');
    if(!altCtx){
        showMobileToast('⚠️ 请先在微博世界书中设置「小号关注博主」');
        return;
    }

    const raw=await callAI({
        systemPrompt: NPC_SYSTEM_BASE,
        messages:[{role:'user',content:
`这是一个普通用户的小号微博，关注了一些特定博主。
${altCtx}

根据上述「小号关注博主」设定，生成10条这些博主最近发布的微博帖子。
风格：真实普通微博用户/博主，内容贴近日常，口语化，有个人特色。
${NPC_EXAMPLES}
只返回JSON：[{"name":"博主名","content":"微博内容","verified":false,"fans":"粉丝数如1.2万"}]`
        }]
    });
    const items=parseAiJson(raw);
    const colorPool=['#ff8200','#5856d6','#e91e63','#007aff','#ff9500','#34c759','#af52de'];
    const newPosts=items.slice(0,10).map((item,i)=>{
        const e=realisticEngagement(parseInt((item.fans||'1万').replace(/[^0-9]/g,''))*10000||10000);
        return {
            id:`alt_${Date.now()}_${i}`,
            accountId:`alt_npc_${i}`,
            accountName:item.name||`博主${i+1}`,
            accountAvatar:'',accountAvatarIsBase64:false,
            accountColor:colorPool[i%colorPool.length],
            verified:item.verified||false,
            content:item.content||'',
            time:nowTime(), likes:e.likes, reposts:e.reposts,
            comments:[],commentsExpanded:false,commentsLoading:false,
            liked:false,reposted:false,isMyPost:false,isNPC:true,npcType:'alt'
        };
    });
    weiboPosts=[...newPosts,...weiboPosts].slice(0,100);
    save.posts(); renderWeibFeed();
    showMobileToast(`✨ 小号Feed 已生成 ${newPosts.length} 条`);
}

// ── NPC帖子生成（10条：真实艺人×3 粉丝×3 黑粉×1 CP粉×2 路人×2） ──
async function aiGenerateNPCPosts() {
    const wbCtx = weiboWorldBookContext();  // 只用微博专用世界书
    const ap    = getActiveProfile();
    const roleNames = wechatContacts.map(c=>c.name).join('、') || '未知角色';
    const myName    = ap?.name || '未知用户';

    if (!wbCtx && !ap) {
        // 微博世界书和档案都没有，跳过NPC生成
        return [];
    }

    const npcTypes = [
        { type:'celebrity', count:3, label:'真实艺人',
          desc:'以真实娱乐圈艺人身份发帖，内容关于自己的工作、日常、新作品，不要使用虚构名字，用真实存在的艺人名字' },
        { type:'fan', count:3, label:'粉丝',
          desc:`以${roleNames}的普通粉丝身份发帖，内容包括追星日常、为偶像应援、分享偶像动态` },
        { type:'anti', count:1, label:'黑粉',
          desc:`以${roleNames}的黑粉/不喜欢角色的用户发帖，内容包括吐槽、质疑、冷嘲热讽，但不要人身攻击` },
        { type:'cp_fan', count:2, label:'CP粉',
          desc:`以${roleNames}某个CP组合的粉丝身份发帖，内容包括磕CP、分享互动截图、喊话` },
        { type:'passerby', count:2, label:'路人',
          desc:'以普通路人身份随机发一条与当前热点相关的微博，话题随机，内容可以是生活日常、社会观点、娱乐资讯' },
    ];

    const raw = await callAI({
        systemPrompt: NPC_SYSTEM_BASE,
        messages:[{role:'user',content:
`以下是当前微博世界背景设定：
${wbCtx || '（无特定设定）'}

角色信息：${roleNames}
手机主人：${myName}
今天日期：${new Date().toLocaleDateString('zh-CN')}

请按照以下分类，各生成对应数量的微博帖子，共10条：
${npcTypes.map(t=>`- ${t.label}×${t.count}：${t.desc}`).join('\n')}

每条帖子要求：
✓ 口语化，有情绪，有真人感，15-80字
✓ 结合当前世界书设定和角色背景
✓ 粉丝/黑粉/CP粉的内容必须与角色相关
✓ 真实艺人使用真实存在的名字（如：周杰伦、蔡依林、肖战等）

${NPC_EXAMPLES}

只返回JSON数组（共10条）：
[{"npcName":"发帖人名","npcType":"celebrity/fan/anti/cp_fan/passerby","content":"帖子内容","verified":true或false}]`
        }]
    });

    const items = parseAiJson(raw);
    const colorPool = ['#e91e63','#9c27b0','#3f51b5','#009688','#ff5722','#795548','#607d8b','#f44336','#2196f3','#4caf50'];

    return items.slice(0,10).map((item, i) => {
        const isVerified = item.npcType === 'celebrity';
        const colorMap = {
            celebrity: '#ff8200',
            fan:       '#e91e63',
            anti:      '#607d8b',
            cp_fan:    '#9c27b0',
            passerby:  '#4caf50',
        };
        const e = realisticEngagement(
            item.npcType === 'celebrity' ? Math.floor(Math.random()*5000000+500000) :
            item.npcType === 'fan'       ? Math.floor(Math.random()*50000+1000)     :
            Math.floor(Math.random()*10000+100)
        );
        return {
            id: `npc_${Date.now()}_${i}`,
            accountId: `npc_${item.npcType}_${i}`,
            accountName: item.npcName || `NPC${i+1}`,
            accountAvatar: '',
            accountAvatarIsBase64: false,
            accountColor: colorMap[item.npcType] || colorPool[i%colorPool.length],
            verified: isVerified,
            npcType: item.npcType,
            content: item.content || '',
            time: nowTime(),
            likes: e.likes, reposts: e.reposts,
            comments: [], commentsExpanded: false, commentsLoading: false,
            liked: false, reposted: false,
            isMyPost: false, isNPC: true
        };
    });
}

function weiboOpenCompose() {
    const modal=document.getElementById('weibo-compose-modal');
    if(!modal)return;
    modal.classList.remove('wb-hidden');

    // 状态（同步到模块级供 submitWeibPost 读）
    let atList=[];
    let imgDesc='';
    _composeAtList=atList;
    _composeImgDesc=imgDesc;

    const textarea=document.getElementById('compose-text-area');
    const atTagsEl=document.getElementById('compose-at-tags');
    const imgPreviewEl=document.getElementById('compose-img-preview');

    // 重置
    if(textarea) textarea.value='';
    atList=[]; imgDesc='';
    if(atTagsEl){atTagsEl.innerHTML='';atTagsEl.style.display='none';}
    if(imgPreviewEl){imgPreviewEl.innerHTML='';imgPreviewEl.style.display='none';}

    // ─ 加话题按钮
    const topicBtn=document.getElementById('compose-topic-btn');
    if(topicBtn){
        topicBtn.onclick=()=>{
            const shell=document.getElementById('phone-shell');
            const sub=document.createElement('div');
            sub.style.cssText='position:absolute;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.5);z-index:6000;display:flex;align-items:flex-end;';
            sub.innerHTML=`
                <div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;padding:20px 16px 30px;animation:wbSlideUp 0.25s ease-out;">
                    <div style="font-size:15px;font-weight:600;text-align:center;margin-bottom:12px;">#加话题#</div>
                    <div style="background:#fff;border-radius:12px;padding:12px 14px;margin-bottom:12px;">
                        <input id="topic-input" type="text" placeholder="输入话题名称" maxlength="30"
                               style="width:100%;border:none;outline:none;font-size:15px;color:#111;">
                    </div>
                    <div style="display:flex;gap:8px;">
                        <button id="topic-cancel" style="flex:1;height:44px;background:#fff;border:none;border-radius:10px;font-size:14px;color:#666;cursor:pointer;">取消</button>
                        <button id="topic-add" style="flex:1;height:44px;background:#ff8200;border:none;border-radius:10px;font-size:14px;color:#fff;cursor:pointer;font-weight:600;">添加</button>
                    </div>
                </div>`;
            shell.appendChild(sub);
            sub.querySelector('#topic-cancel').addEventListener('click',()=>sub.remove());
            sub.addEventListener('click',e=>{if(e.target===sub)sub.remove();});
            sub.querySelector('#topic-add').addEventListener('click',()=>{
                const t=sub.querySelector('#topic-input').value.trim();
                if(!t){showMobileToast('⚠️ 请输入话题名称');return;}
                // 插入话题到输入框
                const cur=textarea.value;
                textarea.value=cur+(cur&&!cur.endsWith(' ')?' ':'')+`#${t}# `;
                // 同步加入热搜榜
                if(typeof addToHotTrends==='function') addToHotTrends(t);
                sub.remove();
            });
        };
    }

    // ─ 艾特按钮
    const atBtn=document.getElementById('compose-at-btn');
    if(atBtn){
        atBtn.onclick=()=>{
            const shell=document.getElementById('phone-shell');
            const sub=document.createElement('div');
            sub.style.cssText='position:absolute;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.5);z-index:6000;display:flex;align-items:flex-end;';
            const contacts=wechatContacts||[];
            sub.innerHTML=`
                <div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;padding:20px 16px 30px;animation:wbSlideUp 0.25s ease-out;max-height:70%;overflow-y:auto;">
                    <div style="font-size:15px;font-weight:600;text-align:center;margin-bottom:12px;">@艾特</div>
                    ${contacts.length?`
                    <div style="background:#fff;border-radius:12px;overflow:hidden;margin-bottom:10px;">
                        ${contacts.map(c=>`
                            <div class="at-contact" data-name="${escHtml(c.name)}"
                                 style="display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:0.5px solid #f2f2f7;cursor:pointer;">
                                <div style="width:36px;height:36px;border-radius:50%;overflow:hidden;flex-shrink:0;">
                                    ${c.avatarBase64?`<img src="${c.avatarBase64}" style="width:100%;height:100%;object-fit:cover;">`:
                                      `<div style="width:100%;height:100%;background:#ff8200;display:flex;align-items:center;justify-content:center;font-size:18px;">${c.avatar||'👤'}</div>`}
                                </div>
                                <span style="font-size:14px;">${escHtml(c.name)}</span>
                            </div>`).join('')}
                    </div>`:''}
                    <div style="background:#fff;border-radius:12px;padding:12px 14px;margin-bottom:10px;">
                        <div style="font-size:12px;color:#6d6d72;margin-bottom:6px;">或手动输入</div>
                        <input id="at-custom-input" type="text" placeholder="输入用户名"
                               style="width:100%;border:none;outline:none;font-size:14px;color:#111;">
                    </div>
                    <div style="display:flex;gap:8px;">
                        <button id="at-cancel" style="flex:1;height:44px;background:#fff;border:none;border-radius:10px;font-size:14px;color:#666;cursor:pointer;">取消</button>
                        <button id="at-confirm" style="flex:1;height:44px;background:#ff8200;border:none;border-radius:10px;font-size:14px;color:#fff;cursor:pointer;font-weight:600;">确认</button>
                    </div>
                </div>`;
            shell.appendChild(sub);
            let selectedName='';
            sub.querySelectorAll('.at-contact').forEach(item=>{
                item.addEventListener('click',()=>{
                    sub.querySelectorAll('.at-contact').forEach(x=>x.style.background='#fff');
                    item.style.background='#f0fff4';
                    selectedName=item.dataset.name;
                    sub.querySelector('#at-custom-input').value=selectedName;
                });
            });
            sub.querySelector('#at-cancel').addEventListener('click',()=>sub.remove());
            sub.addEventListener('click',e=>{if(e.target===sub)sub.remove();});
            sub.querySelector('#at-confirm').addEventListener('click',()=>{
                const name=sub.querySelector('#at-custom-input').value.trim()||selectedName;
                if(!name){showMobileToast('⚠️ 请选择或输入用户名');return;}
                if(!atList.includes(name)){
                    atList.push(name);
                    textarea.value=(textarea.value||'')+(textarea.value?'\n':'')+`@${name} `;
                    updateAtTags();
                }
                sub.remove();
            });
        };
    }

    const updateAtTags=()=>{
        _composeAtList=atList;
        if(!atTagsEl)return;
        if(atList.length===0){atTagsEl.style.display='none';return;}
        atTagsEl.style.display='flex';
        atTagsEl.innerHTML=atList.map(n=>`
            <span style="background:#fff3e0;color:#e65100;border-radius:12px;padding:3px 10px;font-size:12px;
                  display:flex;align-items:center;gap:4px;">
                @${escHtml(n)}
                <span class="at-rm" data-name="${escHtml(n)}" style="cursor:pointer;font-size:14px;color:#ff8200;">×</span>
            </span>`).join('');
        atTagsEl.querySelectorAll('.at-rm').forEach(btn=>{
            btn.addEventListener('click',()=>{
                atList=atList.filter(x=>x!==btn.dataset.name);
                updateAtTags();
            });
        });
    };

    // ─ 图片按钮（灰色占位，弹窗输入描述）
    const imgBtn=document.getElementById('compose-img-btn');
    if(imgBtn){
        imgBtn.onclick=()=>{
            const shell=document.getElementById('phone-shell');
            const sub=document.createElement('div');
            sub.style.cssText='position:absolute;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.5);z-index:6000;display:flex;align-items:flex-end;';
            sub.innerHTML=`
                <div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;padding:20px 16px 30px;animation:wbSlideUp 0.25s ease-out;">
                    <div style="font-size:15px;font-weight:600;text-align:center;margin-bottom:12px;">🖼️ 添加图片描述</div>
                    <div style="background:#fff;border-radius:12px;padding:12px 14px;margin-bottom:12px;">
                        <textarea id="img-desc-input" rows="4" placeholder="描述图片内容，例如：一张在北京三里屯拍的自拍，阳光很好"
                            style="width:100%;border:none;outline:none;font-size:14px;color:#333;line-height:1.5;resize:none;background:transparent;"></textarea>
                    </div>
                    <div style="display:flex;gap:8px;">
                        <button id="img-cancel" style="flex:1;height:44px;background:#fff;border:none;border-radius:10px;font-size:14px;color:#666;cursor:pointer;">取消</button>
                        <button id="img-add" style="flex:1;height:44px;background:#ff8200;border:none;border-radius:10px;font-size:14px;color:#fff;cursor:pointer;font-weight:600;">添加</button>
                    </div>
                </div>`;
            shell.appendChild(sub);
            sub.querySelector('#img-cancel').addEventListener('click',()=>sub.remove());
            sub.addEventListener('click',e=>{if(e.target===sub)sub.remove();});
            sub.querySelector('#img-add').addEventListener('click',()=>{
                const desc=sub.querySelector('#img-desc-input').value.trim();
                if(!desc){showMobileToast('⚠️ 请输入图片描述');return;}
                imgDesc=desc;
                _composeImgDesc=desc;
                // 显示占位预览
                if(imgPreviewEl){
                    imgPreviewEl.style.display='block';
                    imgPreviewEl.innerHTML=`
                        <div class="wb-img-placeholder" data-desc="${escHtml(desc)}"
                             style="width:80px;height:80px;background:#d8d8d8;border-radius:8px;
                             display:inline-flex;align-items:center;justify-content:center;
                             font-size:24px;cursor:pointer;position:relative;">
                            🖼️
                            <div style="position:absolute;bottom:2px;right:2px;background:rgba(0,0,0,0.5);
                                 color:#fff;font-size:9px;border-radius:4px;padding:1px 3px;">预览</div>
                        </div>`;
                    imgPreviewEl.querySelector('.wb-img-placeholder').addEventListener('click',()=>{
                        if(typeof showImageDescPopup==='function') showImageDescPopup(desc, null);
                        else showMobileToast(desc);
                    });
                }
                sub.remove();
            });
        };
    }
}

// ── 渲染 Feed ─────────────────────────────────────────
function renderWeibFeed() {
    const container=document.getElementById('weibo-feed-container');if(!container)return;
    // 切换账号后同步Tab可见性
    if(typeof updateFeedTabVisibility==='function') updateFeedTabVisibility();
    const acctType=typeof weiboActiveAccount!=='undefined'?weiboActiveAccount:'main';
    const acctLabel={'main':'大号','studio':'工作室','alt':'小号'}[acctType]||'';
    if(weiboPosts.length===0){
        container.innerHTML=`<div style="text-align:center;padding:50px 20px;color:#8e8e93;font-size:13px;line-height:2;">
            ${acctType==='alt'?`👤 ${acctLabel}还没有内容<br>点右上角 🔃 根据「小号关注博主」世界书生成`:
              acctType==='studio'?`🎬 ${acctLabel}还没有内容<br>点右上角 🔃 生成工作室相关话题帖`:
              `还没有内容<br>点右上角 🔃 让 AI 生成（需先在微信创建联系人）`}
        </div>`;
        return;
    }
    container.innerHTML=weiboPosts.map(p=>renderWeiboCard(p)).join('');
    bindFeedInteractions();
}

function renderWeiboCard(p) {
    // 头像渲染（支持 Base64 或 Emoji）
    const avHtml = p.accountAvatarIsBase64 && p.accountAvatar?.startsWith('data:')
        ? `<img src="${p.accountAvatar}" style="width:38px;height:38px;border-radius:50%;object-fit:cover;flex-shrink:0;" alt="">`
        : `<div class="weibo-avatar" style="background:${p.accountColor||'#ff8200'};">${p.accountAvatar||'👤'}</div>`;

    let commentsHtml='';
    if(p.commentsLoading){
        commentsHtml=`<div style="padding:12px;text-align:center;font-size:12px;color:#8e8e93;
            background:#f9f9f9;border-radius:8px;margin-top:4px;">🤖 AI 生成评论中…</div>`;
    }else if(p.commentsExpanded){
        const items=(p.comments||[]).map(c=>`
            <div style="display:flex;gap:8px;margin-bottom:8px;align-items:flex-start;">
                <div style="width:24px;height:24px;border-radius:50%;background:${c.color||'#8e8e93'};
                     display:flex;align-items:center;justify-content:center;font-size:12px;flex-shrink:0;">${c.avatar||'💬'}</div>
                <div style="flex:1;"><span style="font-size:12px;font-weight:600;color:#333;">${escHtml(c.name)}</span>
                    ${c.isMe?'<span style="font-size:10px;color:#007aff;margin-left:3px;">· 我</span>':''}<br>
                    <span style="font-size:12px;color:#444;line-height:1.4;">${escHtml(c.content)}</span></div>
            </div>`).join('');
        commentsHtml=`
            <div class="wb-comment-section" style="background:#f9f9f9;border-radius:8px;padding:10px 10px 6px;margin-top:4px;">
                ${items||'<div style="font-size:12px;color:#8e8e93;text-align:center;padding:4px 0;">暂无评论</div>'}
                <button class="wb-load-more-comments" data-pid="${p.id}"
                    style="width:100%;background:none;border:0.5px solid #e5e5ea;border-radius:8px;
                    padding:6px;font-size:12px;color:#ff8200;cursor:pointer;margin:6px 0;">🤖 加载更多评论</button>
                <div style="display:flex;gap:8px;border-top:0.5px solid #ebebeb;padding-top:8px;">
                    <input class="wb-comment-input" data-pid="${p.id}" type="text" placeholder="说点什么…"
                           style="flex:1;border:0.5px solid #e5e5ea;border-radius:16px;padding:6px 12px;
                           font-size:12px;outline:none;background:#fff;">
                    <button class="wb-comment-send" data-pid="${p.id}"
                            style="background:#ff8200;color:#fff;border:none;border-radius:16px;
                            padding:6px 12px;font-size:12px;cursor:pointer;font-weight:600;">发送</button>
                </div>
            </div>`;
    }
    // 渲染内容（支持图片占位）
    let contentHtml='';
    if(p.hasImage && p.imgDesc){
        const displayText=(p.content||'').replace(`[图片描述：${p.imgDesc}]`,'').trim();
        contentHtml=`
            <div class="weibo-content" style="white-space:pre-wrap;">${displayText?escHtml(displayText)+'\n':''}</div>
            <div class="wb-img-placeholder" data-desc="${escHtml(p.imgDesc)}"
                 style="width:100px;height:100px;background:#d8d8d8;border-radius:8px;margin:4px 0 8px;
                 display:inline-flex;align-items:center;justify-content:center;font-size:28px;
                 cursor:pointer;position:relative;overflow:hidden;">
                🖼️
                <div style="position:absolute;bottom:4px;right:4px;background:rgba(0,0,0,0.4);
                     color:#fff;font-size:9px;border-radius:4px;padding:1px 4px;">查看</div>
            </div>`;
    }else{
        contentHtml=`<div class="weibo-content" style="white-space:pre-wrap;">${escHtml(p.content||'')}</div>`;
    }
    return `
    <div class="weibo-card" data-pid="${p.id}">
        <div class="weibo-card-header">
            ${avHtml}
            <div class="weibo-user-info" style="margin-left:10px;">
                <div style="display:flex;align-items:center;gap:4px;">
                    <span class="weibo-username">${escHtml(p.accountName)}</span>
                    ${p.verified?'<span style="background:#ff8200;color:#fff;font-size:9px;padding:1px 4px;border-radius:3px;">认证</span>':''}
                    ${p.isMyPost?'<span style="background:#007aff;color:#fff;font-size:9px;padding:1px 4px;border-radius:3px;">我发的</span>':''}
                    ${p.isRepost?'<span style="background:#5856d6;color:#fff;font-size:9px;padding:1px 4px;border-radius:3px;">转发</span>':''}
                    ${p.isNPC&&p.npcType==='fan'    ?'<span style="background:#e91e63;color:#fff;font-size:9px;padding:1px 4px;border-radius:3px;">粉丝</span>':''}
                    ${p.isNPC&&p.npcType==='anti'   ?'<span style="background:#607d8b;color:#fff;font-size:9px;padding:1px 4px;border-radius:3px;">路人</span>':''}
                    ${p.isNPC&&p.npcType==='cp_fan' ?'<span style="background:#9c27b0;color:#fff;font-size:9px;padding:1px 4px;border-radius:3px;">CP粉</span>':''}
                    ${p.isNPC&&p.npcType==='passerby'?'<span style="background:#4caf50;color:#fff;font-size:9px;padding:1px 4px;border-radius:3px;">路人</span>':''}
                </div>
                <span class="weibo-time">${p.time}</span>
            </div>
            <!-- 删除按钮（所有帖子均可删） -->
            <button class="wb-feed-del" data-pid="${p.id}"
                style="margin-left:auto;background:none;border:none;color:#c7c7cc;
                font-size:16px;cursor:pointer;padding:4px;flex-shrink:0;">🗑</button>
        </div>
        ${contentHtml}
        <div class="weibo-footer-bar">
            <div class="weibo-action-btn wb-action-repost" data-pid="${p.id}"><span>🔁</span><span>${formatNum(p.reposts)}</span></div>
            <div class="weibo-action-btn wb-action-comment" data-pid="${p.id}"><span>💬</span><span>${formatNum(Math.floor((p.likes||0)*0.12 + (p.reposts||0)*0.35 + Math.random()*8)|0)}</span></div>
            <div class="weibo-action-btn wb-action-like" data-pid="${p.id}" style="${p.liked?'color:#ff3b30':''}">
                <span>${p.liked?'❤️':'🤍'}</span><span>${formatNum(p.likes)}</span></div>
        </div>
        ${commentsHtml}
    </div>`;
}

function bindFeedInteractions() {
    const container=document.getElementById('weibo-feed-container');if(!container)return;

    // 图片占位点击弹出描述
    container.querySelectorAll('.wb-img-placeholder').forEach(el=>{
        el.addEventListener('click',e=>{
            e.stopPropagation();
            if(typeof showImageDescPopup==='function') showImageDescPopup(el.dataset.desc, el);
        });
    });

    // 删除帖子
    container.querySelectorAll('.wb-feed-del').forEach(btn=>{
        btn.addEventListener('click',e=>{
            e.stopPropagation();
            weiboPosts=weiboPosts.filter(x=>x.id!==btn.dataset.pid);
            save.posts(); renderWeibFeed();
            if(typeof renderWeiboMePage==='function') renderWeiboMePage();
        });
    });
    container.querySelectorAll('.wb-action-like').forEach(btn=>{
        btn.addEventListener('click',()=>{
            const p=weiboPosts.find(x=>x.id===btn.dataset.pid);if(!p)return;
            p.liked=!p.liked; p.likes+=p.liked?1:-1;
            save.posts(); renderWeibFeed();
        });
    });
    container.querySelectorAll('.wb-action-repost').forEach(btn=>{
        btn.addEventListener('click',()=>{
            const p=weiboPosts.find(x=>x.id===btn.dataset.pid);if(!p)return;
            showRepostModal(p);
        });
    });
    container.querySelectorAll('.wb-action-comment').forEach(btn=>{
        btn.addEventListener('click',async()=>{
            const p=weiboPosts.find(x=>x.id===btn.dataset.pid);if(!p)return;
            if(p.commentsExpanded){p.commentsExpanded=false;renderWeibFeed();return;}
            if(p.comments?.length>0){p.commentsExpanded=true;renderWeibFeed();return;}
            p.commentsLoading=true; renderWeibFeed();
            try{
                p.comments=await aiGenerateMoreComments(p.content,0);
                p.commentsExpanded=true;
            }catch(e){showMobileToast(`❌ ${e.message}`);}
            p.commentsLoading=false; save.posts(); renderWeibFeed();
        });
    });
    container.querySelectorAll('.wb-load-more-comments').forEach(btn=>{
        btn.addEventListener('click',async()=>{
            const p=weiboPosts.find(x=>x.id===btn.dataset.pid);if(!p)return;
            btn.textContent='🤖 生成中…';btn.disabled=true;
            try{
                const more=await aiGenerateMoreComments(p.content,(p.comments||[]).length);
                p.comments=[...(p.comments||[]),...more];
                save.posts(); renderWeibFeed();
            }catch(e){showMobileToast(`❌ ${e.message}`);btn.disabled=false;btn.textContent='🤖 加载更多评论';}
        });
    });
    container.querySelectorAll('.wb-comment-send').forEach(btn=>{
        btn.addEventListener('click',()=>sendWeiboComment(btn.dataset.pid));
    });
    container.querySelectorAll('.wb-comment-input').forEach(input=>{
        input.addEventListener('keypress',e=>{if(e.key==='Enter')sendWeiboComment(input.dataset.pid);});
    });
}

function sendWeiboComment(postId) {
    const p=weiboPosts.find(x=>x.id===postId);if(!p)return;
    const input=document.querySelector(`.wb-comment-input[data-pid="${postId}"]`);
    const text=(input?.value||'').trim();if(!text)return;
    const ap=getActiveProfile();
    p.comments=[...(p.comments||[]),{
        name:weiboMeSettings.name||ap?.name||'我',
        avatar:weiboMeSettings.avatar||ap?.avatar||'👤',
        color:weiboMeSettings.color||ap?.color||'#007aff',
        content:text, isMe:true
    }];
    p.commentsExpanded=true; if(input)input.value='';
    save.posts(); renderWeibFeed();
}

// ── 发帖 ──────────────────────────────────────────────
function submitWeibPost() {
    const textArea=document.getElementById('compose-text-area');
    let text=textArea?.value.trim(); if(!text&&!_composeImgDesc)return;
    const me=weiboMeSettings;
    const ap=getActiveProfile();
    const eng=realisticEngagement(me.fansCount);

    // 拼接最终内容
    let finalContent=text||'';

    // 图片占位（用特殊标记，渲染时识别）
    let hasImage=false;
    if(_composeImgDesc){
        hasImage=true;
        finalContent=(finalContent?finalContent+'\n':'')+`[图片描述：${_composeImgDesc}]`;
    }

    weiboPosts.unshift({
        id:`p_${Date.now()}`,
        accountId:'me',
        accountName:  me.name||ap?.name||'我',
        accountAvatar: me.avatarBase64||me.avatar||ap?.avatarBase64||ap?.avatar||'👤',
        accountAvatarIsBase64: !!(me.avatarBase64||ap?.avatarBase64),
        accountColor:  me.color||ap?.color||'#ff8200',
        verified:false,
        content: finalContent,
        imgDesc: _composeImgDesc||'',
        hasImage,
        time:nowTime(),
        likes:eng.likes, reposts:eng.reposts,
        comments:[], liked:false, reposted:false,
        commentsExpanded:false, commentsLoading:false,
        isMyPost:true
    });
    save.posts(); renderWeibFeed();
    if(typeof renderWeiboMePage==='function') renderWeiboMePage();

    // 重置
    if(textArea) textArea.value='';
    _composeImgDesc=''; _composeAtList=[];
    const atTagsEl=document.getElementById('compose-at-tags');
    const imgPreviewEl=document.getElementById('compose-img-preview');
    if(atTagsEl){atTagsEl.innerHTML='';atTagsEl.style.display='none';}
    if(imgPreviewEl){imgPreviewEl.innerHTML='';imgPreviewEl.style.display='none';}
    document.getElementById('weibo-compose-modal')?.classList.add('wb-hidden');
    showMobileToast('✅ 发布成功！');
}

// ── 转发弹窗 ──────────────────────────────────────────
function showRepostModal(originalPost) {
    const shell=document.getElementById('phone-shell');if(!shell)return;
    document.getElementById('wb-repost-modal')?.remove();
    const me=weiboMeSettings; const ap=getActiveProfile();
    const myName=me.name||ap?.name||'我';
    const myAvatar=me.avatar||ap?.avatar||'👤';
    const myColor=me.color||ap?.color||'#ff8200';

    const modal=document.createElement('div');
    modal.id='wb-repost-modal';
    modal.style.cssText=`position:absolute;top:0;left:0;width:100%;height:100%;
        background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:flex-end;`;
    modal.innerHTML=`
        <div style="width:100%;background:#f2f2f7;border-radius:16px 16px 0 0;
             padding:16px 16px 30px;animation:wbSlideUp 0.25s ease-out;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
                <span id="rp-cancel" style="color:#666;font-size:14px;cursor:pointer;">取消</span>
                <strong style="font-size:15px;">转发微博</strong>
                <button id="rp-submit" style="background:#ff8200;color:#fff;border:none;
                        padding:6px 16px;border-radius:16px;font-weight:600;font-size:13px;cursor:pointer;">转发</button>
            </div>
            <div style="background:#fff;border-radius:12px;padding:12px;margin-bottom:10px;">
                <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">
                    <div style="width:28px;height:28px;border-radius:6px;background:${myColor};
                         display:flex;align-items:center;justify-content:center;font-size:14px;">${myAvatar}</div>
                    <span style="font-size:13px;font-weight:600;color:#333;">${escHtml(myName)}</span>
                </div>
                <textarea id="rp-text" rows="3" placeholder="说点什么…（可留空直接转发）"
                    style="width:100%;border:none;outline:none;font-size:14px;color:#333;
                    line-height:1.5;resize:none;background:transparent;"></textarea>
            </div>
            <div style="background:#f9f9f9;border-radius:10px;padding:10px 12px;border:0.5px solid #e5e5ea;">
                <div style="display:flex;align-items:center;gap:6px;margin-bottom:6px;">
                    <div style="width:20px;height:20px;border-radius:4px;background:${originalPost.accountColor};
                         display:flex;align-items:center;justify-content:center;font-size:11px;">${originalPost.accountAvatar}</div>
                    <span style="font-size:12px;font-weight:600;color:#333;">@${escHtml(originalPost.accountName)}</span>
                </div>
                <div style="font-size:13px;color:#666;line-height:1.5;
                     display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;">
                    ${escHtml(originalPost.content)}</div>
            </div>
        </div>`;
    shell.appendChild(modal);

    modal.querySelector('#rp-cancel').addEventListener('click',()=>modal.remove());
    modal.addEventListener('click',e=>{if(e.target===modal)modal.remove();});
    modal.querySelector('#rp-submit').addEventListener('click',async()=>{
        const comment=modal.querySelector('#rp-text').value.trim();
        const eng=realisticEngagement(weiboMeSettings.fansCount);
        originalPost.reposts++;
        const repostContent=comment
            ?`${comment}\n//@${originalPost.accountName}：${originalPost.content}`
            :`//@${originalPost.accountName}：${originalPost.content}`;
        const newPost={
            id:`p_${Date.now()}`,accountId:'me',
            accountName:myName,accountAvatar:myAvatar,accountColor:myColor,
            verified:false,content:repostContent,time:nowTime(),
            likes:eng.likes,reposts:0,
            comments:[],liked:false,reposted:false,
            commentsExpanded:false,commentsLoading:false,
            isMyPost:true,isRepost:true,
            // 保存转发上下文用于评论生成
            _repostCtx:{ myName, originalName:originalPost.accountName, comment }
        };
        weiboPosts.unshift(newPost);
        save.posts(); renderWeibFeed();
        if(typeof renderWeiboMePage==='function') renderWeiboMePage();
        modal.remove();
        showMobileToast('🔁 转发成功！正在生成评论…');

        // 转发后自动生成评论
        try{
            const comments=await aiGenerateMoreComments(
                originalPost.content, 0, newPost._repostCtx
            );
            newPost.comments=comments;
            newPost.commentsExpanded=false;
            save.posts();
        }catch(e){ /* 静默失败 */ }
    });
}