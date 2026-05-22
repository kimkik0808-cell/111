// ==========================================================================
// weibo-dm.js — 微博私信（粉丝Tab + 朋友Tab，朋友来自微信联系人）
// NPC_DM_SYSTEM 定义在 weibo-feed.js，加载顺序：weibo-feed.js 先于 weibo-dm.js
// ==========================================================================

function initWeiboDM() {
    buildDMTabs();
    renderWeiboDMList();
}

// ── 构建双Tab结构（只做一次）────────────────────────
function buildDMTabs() {
    const msgSub=document.getElementById('wb-subpage-messages');if(!msgSub)return;
    if(msgSub.querySelector('#wb-dm-tabs'))return;

    msgSub.innerHTML=`
        <div id="wb-dm-tabs" style="display:flex;background:#fff;border-bottom:0.5px solid #e5e5ea;flex-shrink:0;">
            <div class="wb-dm-tab wb-dm-tab-active" data-tab="fans"
                 style="flex:1;text-align:center;padding:12px 0;font-size:14px;cursor:pointer;
                 border-bottom:2px solid #ff8200;color:#ff8200;font-weight:600;">陌生人/粉丝</div>
            <div class="wb-dm-tab" data-tab="friends"
                 style="flex:1;text-align:center;padding:12px 0;font-size:14px;cursor:pointer;
                 border-bottom:2px solid transparent;color:#666;">朋友私信</div>
        </div>
        <!-- 粉丝面板 -->
        <div id="wb-dm-panel-fans" style="flex:1;display:flex;flex-direction:column;overflow:hidden;">
            <div style="padding:10px 16px;display:flex;gap:8px;flex-shrink:0;">
                <button id="wb-dm-refresh-btn"
                    style="flex:1;height:38px;background:#fff;border:0.5px solid #e5e5ea;
                    border-radius:10px;font-size:13px;color:#ff8200;cursor:pointer;font-weight:600;">
                    🤖 AI 生成粉丝私信</button>
                <button id="wb-dm-more-btn"
                    style="flex:1;height:38px;background:#fff;border:0.5px solid #e5e5ea;
                    border-radius:10px;font-size:13px;color:#8e8e93;cursor:pointer;font-weight:600;">
                    加载更多</button>
            </div>
            <div id="weibo-chat-list-container" style="flex:1;overflow-y:auto;"></div>
        </div>
        <!-- 朋友面板（来自微信联系人）-->
        <div id="wb-dm-panel-friends" style="flex:1;display:none;flex-direction:column;overflow:hidden;">
            <div id="wb-friend-dm-list" style="flex:1;overflow-y:auto;"></div>
        </div>`;

    // Tab 切换
    msgSub.querySelectorAll('.wb-dm-tab').forEach(tab=>{
        tab.addEventListener('click',function(){
            msgSub.querySelectorAll('.wb-dm-tab').forEach(t=>{
                t.style.borderBottomColor='transparent';t.style.color='#666';t.style.fontWeight='400';
            });
            this.style.borderBottomColor='#ff8200';this.style.color='#ff8200';this.style.fontWeight='600';
            const target=this.dataset.tab;
            document.getElementById('wb-dm-panel-fans').style.display    = target==='fans'    ? 'flex':'none';
            document.getElementById('wb-dm-panel-friends').style.display  = target==='friends' ? 'flex':'none';
            if(target==='friends') renderFriendDMList();
        });
    });

    document.getElementById('wb-dm-refresh-btn').addEventListener('click',()=>refreshWeiboDMs(false));
    document.getElementById('wb-dm-more-btn').addEventListener('click',()=>refreshWeiboDMs(true));
}

// ── 粉丝私信列表 ─────────────────────────────────────
function renderWeiboDMList() {
    const container=document.getElementById('weibo-chat-list-container');if(!container)return;
    if(weiboDMs.length===0){
        container.innerHTML=`<div style="text-align:center;padding:30px 20px;color:#8e8e93;font-size:13px;line-height:2;">
            暂无私信<br>点击上方按钮让 AI 生成粉丝私信</div>`;
        return;
    }
    container.innerHTML=weiboDMs.map(dm=>`
        <div class="wb-dm-item" data-id="${dm.id}"
             style="display:flex;align-items:center;gap:12px;padding:14px 16px;
             background:#fff;border-bottom:0.5px solid #f2f2f7;cursor:pointer;">
            <div style="width:40px;height:40px;border-radius:50%;background:${dm.color};
                 display:flex;align-items:center;justify-content:center;font-size:20px;flex-shrink:0;">${dm.avatar}</div>
            <div style="flex:1;min-width:0;">
                <div style="font-size:14px;font-weight:500;color:#111;">${escHtml(dm.name)}</div>
                <div style="font-size:12px;color:#8e8e93;margin-top:2px;
                     white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escHtml(dm.content)}</div>
            </div>
            <span style="font-size:11px;color:#c7c7cc;flex-shrink:0;">${dm.time}</span>
        </div>`).join('');
    container.querySelectorAll('.wb-dm-item').forEach(item=>{
        item.addEventListener('click',()=>openWeiboDMChat(item.dataset.id,'fans'));
    });
}

// ── 微博私信活人感 Prompt（完整版）────────────────────
const WB_DM_SYSTEM = `你是微博私信生成器。只输出JSON，不输出任何解释。`;

const WB_DM_PROMPT_CORE = `
# 核心理解
微博私信是极其复杂的非公开空间，没有任何控评过滤。粉丝、路人、黑粉面对同一个聊天框会产生截然不同的语境。

# 四种情绪张力（随机分布，自由交织）

1. 【活人感表达喜爱】
彻底抛弃公开评论区的大作文。这是粉丝在私密聊天框里极直接、高浓度、带点"发疯"的爱意宣泄。
精简、情绪饱满、极度口语化。常用：老婆、妈妈、宝宝、我操好美、美得我眼泪从嘴里流出来、咋这么美、我没招了。

2. 【高度饭圈化的黑话与焦虑】
防爆、对家、艳压、工作室不干活、撕番位、恋情绯闻 → 极度焦虑、紧绷、带窒息感。
常用：大粉、切号、撕、长点心、脱粉。

3. 【掏心窝子的私人情感羁绊】
考研、考公、离职、生病、被社会毒打 → 把私信当唯一宣泄口，语气疲惫，提到明星时像抓住最后一根稻草。

4. 【互联网刺客的直接攻击】
黑粉进私信：精简、恶毒、居高临下嘲讽。直戳痛点（年龄、身材、状态、热搜、恋爱、炒作、演技、大姐/大树）。

# 执行要求
- 字数长短不一：有几个字的直接感叹，也有上百字没换行的小作文
- 语感接地气：用微博表情包描述（[抱抱][呵呵][流泪]）或纯文字网络流行语
- 杜绝AI味：不要排比句，不要有教育意义的总结，像活人随手打出来的字

# 真实私信例子（风格参考，不要照抄）
"什么时候来哈尔滨呀，我好想在线下见到你呀！"
"xxx你能不能让工作室长点心？你工作室到底有几个真的在干活的人？"
"今天交了一百块电费"
"今天考研出分了，我过了国家线！复习得最崩溃的时候全靠看你撑过来的，谢谢你给我的力量，老婆等我的好消息！"
"天天买热搜不尴尬吗大姐 期待被艳压。"
"这是我在横店拍的路透图，九宫格已经发超话啦！天气开始热了，一定要注意防暑降温，照顾好自己。"
"今天在公司被组长甩锅，下班坐在地铁上哭了一路。突然想到你面对那么多恶评都熬过来了，我真的要向你学习大心脏。"
"女明星！今晚的抖音直播太可爱了，你吃辣条的时候工作室姐姐在旁边咳嗽你还偷偷往嘴里塞，笑死我了，少吃点辣的小心长痘！"
"你到底和xxx谈没谈恋爱，你要是谈了我就脱粉了，说明白行吗，粉丝都不是傻子。"
"第134天给蔓蔓发私信啦，我知道你肯定看不到我，毕竟每天有几万条私信。但还是想在这里打个卡，今天横店下雨了吗？爱你加油！"
`.trim();

// ── 工作室账号专属私信 Prompt ─────────────────────────
const STUDIO_DM_PROMPT = `
# 场景定义
你现在要生成一组明星工作室微博后台的真实私信。
工作室在粉丝眼里是"拿钱办事的打工人"和"为正主保驾护航的工具人"。
工作室私信后台没有温情，充满高强度质问、维权、控评指令、打小报告和商务交涉，是饭圈窒息感和职场紧绷感的修罗场。

# 五种工作室专属张力（随机分布）

1. 【手撕团队与造型维权】
对服化道、造型、摄影、宣发极其不满。嫌衣服过季、发型难看、图修得敷衍。
关键词：长点心吧、换造型师、大光明、显得虎背熊腰、过期库存、要粉丝教你做事？

2. 【撕番位与极度紧绷】
剧方官宣、番位、商务Title升级或新剧传闻。粉丝寸步不让，疯狂施压，充满威胁。
关键词：压番、抬咖、撕番、平番、作践羽毛、粉丝立刻停工、给个说法。

3. 【大打小报告（抓内鬼/保镖助理维权）】
机场、横店现场路透中捕捉到的细节。专门挑刺助理/宣传/经纪人"眼里没活"。
典型画风：助理当太上皇、保镖干嘛吃的、让TA滚、心疼死了。

4. 【反黑控评与催促营业】
广场被黑、营销号联动、黑热搜高挂的紧急求援；或者进组后工作室失踪，催物料、催自拍。
典型画风：链接[网页链接]、黑粉屠广场了、去夹帖、撤热搜、宣发在装死吗、交十八宫格出来。

5. 【业内商务/合作敲门砖】
品牌PR、杂志编辑、活动执行直接私信工作室。
典型画风：您好/老师您好、我是XX品牌PR、符合艺人调性、期待回复。

# 执行要求
- 语气极度焦虑与凶狠：多用"！！"、"？？"
- 格式接地气：用[怒][呵呵][再见]等表情描述，链接用[网页链接]代替
- 杜绝AI味：像饭圈大粉带几百群民怒速打出来的质问，长短不一
`.trim();

// ── 小号账号专属私信 Prompt（掉马/隔空试探版）────────
const ALT_DM_PROMPT = `
# Role: 微博艺人秘密小号私信生成器（疯狂试探与窥秘版）

# Background:
你现在要生成一组明星微博后台的真实私信。接收账号是某个明星从未公开过的“微博秘密小号”。
极少数显微镜粉丝通过手机号、粉丝列表等蛛丝马迹顺藤摸瓜找了过来。这个后台的私信**全部且只能**是粉丝确认或怀疑该账号是明星小号的内容。这里的粉丝由于确信（或强烈怀疑）屏幕对面就是明星本人，卸下了在公开大号下的卑微与克制，展现出极强的窥秘欲、占有欲、隔空对暗号的疯狂试探，以及近距离窥探明星隐私的心理状态。

# Core Philosophy for Generation (去公式化核心):
抓住粉丝在面对明星“秘密私人空间”时，那种笃定、疯狂、甚至带有一丝掌控欲和自恋的心理状态。请严格按照以下4种真实的粉丝窥秘行为进行创作：

1. 【盖棺定论与隔空喊话】：
   语气极其笃定，直接挑明“我知道是你”，并利用这个私密通道对明星的私生活（如恋爱、事业、状态）指手画脚。
   - 典型画风：我知道是你、发在这你肯定能看见吧、别谈恋爱了、你再和xxx谈我就把我拍到的都发出去、xx号飞机商务舱见老公/老婆。

2. 【蛛丝马迹的质问与吐槽】：
   揪住IP地址、发帖时间、客户端、图片重合等硬核证据不放，语气带有一点看透一切的调侃或责备。
   - 典型画风：ip一直重合、你这小号故意让人扒的吗、真当粉丝是瞎子吗、你觉得这17pm不够明显是吗、你发的live图里那地板不就是你xx小区的房子吗。

3. 【强迫式的对暗号测试】：
   试图通过命令明星在大号做某些特定动作（如发特定表情、纯文字、改简介、推荐歌曲、对镜头做特定动作），来验证自己的猜想是否正确。
   - 典型画风：看到我的私信下条微博就发纯文字、明天发微博带个表情。

4. 【套近乎与私下送礼交易】：
   试图在小号里向明星刷存在感、刷大号ID，甚至提出私下赠送奢侈品、加微信、打电话等越界要求，并自认为和明星达成了“某种共同的秘密”。
   - 典型画风：后天机场给你送项链、想要梵克雅宝还是宝格丽、你微信号是不是xxxxx、你手机号是不是xxxxxxxxxxxxx、我给你发过短信你不记得我了吗、我id是XX你记得我吧、我肯定保密。

# Execution Guidelines:
- **纯粹性**：所有内容必须且只能围绕“粉丝笃定/怀疑该账号是明星小号，并进行隔空对话、试探或提要求
- **语感高度活人化**：字数长短不一。多用没用完的标点、连珠炮式的质问，或极其私人、无序的口语表达。
- **杜绝 AI 味**：不要出现工整的排比和任何正能量总结，要像追星女工在深夜或极度亢奋下打出的、带有窥私欲和情感宣泄的真实文字。
`.trim();

async function refreshWeiboDMs(append=false) {
    const ap=getActiveProfile();
    const me=getActiveWeiboAccount ? getActiveWeiboAccount() : weiboMeSettings;
    const myName=me.name||ap?.name||'S-Project官方';
    const myPrompt=ap?.systemPrompt||'';
    const fansLabel=me.fansLabel||'';
    const accountType=me.accountType||weiboActiveAccount||'main';

    // 小号：生成"掉马确认"私信（粉丝怀疑是明星小号）
    if(accountType==='alt'){
        const btnId=append?'wb-dm-more-btn':'wb-dm-refresh-btn';
        const btn=document.getElementById(btnId);
        if(btn){btn.disabled=true;btn.textContent='🤖 生成中…';}
        try{
            const raw=await callAI({
                systemPrompt:'你是微博私信生成器。只输出JSON，不输出任何解释。',
                messages:[{role:'user',content:
`艺人：${ap?.name||'明星'}
人设：${myPrompt||''}
${weiboWorldBookContext('alt_feed')}

${ALT_DM_PROMPT}

生成4条私信，四种行为各占一条，风格截然不同，结合艺人「${ap?.name||''}」的具体人设让内容更贴合。
只返回JSON（4条）：[{"name":"发信人昵称","content":"私信内容","time":"HH:MM"}]`
                }]
            });
            const avPool=['👩','🌸','💎','⭐','🌙','🎭','🔮','🦋'];
            const clPool=['#e91e63','#9c27b0','#3f51b5','#009688','#ff9800','#795548','#607d8b','#f44336'];
            const base=append?weiboDMs.length:0;
            const newDMs=parseAiJson(raw).slice(0,4).map((d,i)=>({
                id:`dm_${Date.now()}_${base+i}`,
                name:d.name,content:d.content,time:d.time||nowTime(),
                avatar:avPool[(base+i)%avPool.length],
                color:clPool[(base+i)%clPool.length],
                history:[]
            }));
            weiboDMs=append?[...newDMs,...weiboDMs]:newDMs;
            save.dms(); renderWeiboDMList();
            showMobileToast(`✅ 已生成 ${newDMs.length} 条私信`);
        }catch(e){showMobileToast(`❌ ${e.message}`);}
        if(btn){btn.disabled=false;btn.textContent=append?'加载更多':'🤖 AI 生成私信';}
        return;
    }

    const btnId=append?'wb-dm-more-btn':'wb-dm-refresh-btn';
    const btn=document.getElementById(btnId);
    if(btn){btn.disabled=true;btn.textContent='🤖 生成中…';}

    try{
        const raw=await callAI({
            systemPrompt: WB_DM_SYSTEM,
            messages:[{role:'user',content: accountType==='studio'
                // 工作室账号专属 prompt
                ? `工作室账号：${myName}
明星艺人：${ap?.name||''}
人设：${myPrompt||'明星艺人'}
${weiboWorldBookContext('studio_feed')}

${STUDIO_DM_PROMPT}

生成10条工作室私信（与已有${append?weiboDMs.length:0}条不重复）。
完全按照五种张力随机分布，字数长短不一，语气要真实凶狠。
绝对禁止温情感谢和普通粉丝打招呼。
只返回JSON：[{"name":"发信人昵称","content":"私信内容","time":"HH:MM"}]`

                // 大号正常 prompt
                : `博主信息：
昵称：${myName}
人设：${myPrompt||'明星/知名博主'}
粉丝昵称：${fansLabel||'（未设置）'}
${weiboWorldBookContext('main_feed')}

${WB_DM_PROMPT_CORE}

现在请生成10条新的微博私信（与已有${append?weiboDMs.length:0}条完全不重复）。
要求：
- 完全按照上面四种情绪张力的风格，随机分布，不要固定比例
- 每条私信都要有鲜活的个体感，像不同的真实网民写的
- 字数必须长短不一（有3字的，有100字的，有中间的）
- 内容结合博主「${myName}」的具体人设和当前剧情，不要泛泛而谈
- 绝对禁止出现类型标签或分类描述
只返回JSON：[{"name":"发信人昵称","content":"私信内容","time":"HH:MM"}]`
            }]
        });
        const avPool=['👩','👨','🌟','💼','📰','🎬','🎵','🏆','🌸','🔥'];
        const clPool=['#5856d6','#34c759','#ff2d55','#007aff','#ff9500','#af52de','#ff3b30','#30b0c7','#e91e63','#9c27b0'];
        const base=append?weiboDMs.length:0;
        const newDMs=parseAiJson(raw).map((d,i)=>({
            id:`dm_${Date.now()}_${base+i}`,
            name:d.name,
            content:d.content,
            time:d.time||nowTime(),
            avatar:avPool[(base+i)%avPool.length],
            color:clPool[(base+i)%clPool.length],
            history:[]
        }));
        weiboDMs=append?[...newDMs,...weiboDMs]:newDMs;
        save.dms(); renderWeiboDMList();
        showMobileToast(`✅ 已${append?'追加':'生成'} ${newDMs.length} 条私信`);
    }catch(e){showMobileToast(`❌ ${e.message}`);}
    if(btn){btn.disabled=false;btn.textContent=append?'加载更多':'🤖 AI 生成私信';}
}

// ── 朋友私信（直接用微信联系人，聊天记录独立）────────
// 朋友私信聊天记录存在各联系人的 wbHistory 字段
function renderFriendDMList() {
    const list=document.getElementById('wb-friend-dm-list');if(!list)return;
    if(wechatContacts.length===0){
        list.innerHTML=`<div style="text-align:center;padding:30px 20px;color:#8e8e93;font-size:13px;line-height:2;">
            还没有联系人<br>请先在微信中创建联系人</div>`;
        return;
    }
    list.innerHTML=wechatContacts.map(c=>{
        const lastMsg=c.wbHistory?.length
            ? c.wbHistory[c.wbHistory.length-1].content
            : '点击开始私信';
        const preview=lastMsg.length>24?lastMsg.slice(0,24)+'…':lastMsg;
        // 统一读 avatarBase64
        const avHtml = c.avatarBase64 && c.avatarBase64.startsWith('data:')
            ? `<img src="${c.avatarBase64}" style="width:40px;height:40px;border-radius:50%;object-fit:cover;flex-shrink:0;">`
            : `<div style="width:40px;height:40px;border-radius:50%;background:${c.color||'#07C160'};
                 display:flex;align-items:center;justify-content:center;font-size:20px;flex-shrink:0;">${c.avatar||'💬'}</div>`;
        return `
        <div class="wb-friend-dm-item" data-id="${c.id}"
             style="display:flex;align-items:center;gap:12px;padding:14px 16px;
             background:#fff;border-bottom:0.5px solid #f2f2f7;cursor:pointer;">
            ${avHtml}
            <div style="flex:1;min-width:0;">
                <div style="font-size:14px;font-weight:500;color:#111;">${escHtml(c.name)}</div>
                <div style="font-size:12px;color:#8e8e93;margin-top:2px;
                     white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escHtml(preview)}</div>
            </div>
        </div>`;
    }).join('');
    list.querySelectorAll('.wb-friend-dm-item').forEach(item=>{
        item.addEventListener('click',()=>openWeiboDMChat(item.dataset.id,'friends'));
    });
}

// ── 私信对话页 ────────────────────────────────────────
function openWeiboDMChat(dmId, source='fans') {
    let dm, systemPrompt;
    if(source==='fans'){
        dm=weiboDMs.find(d=>d.id===dmId);if(!dm)return;
        const ap=getActiveProfile();
        const myName=weiboMeSettings.name||ap?.name||'博主';
        systemPrompt=`你是「${dm.name}」，一名微博用户，正在给博主「${myName}」发私信。风格自然真实。`;
    }else{
        dm=wechatContacts.find(c=>c.id===dmId);if(!dm)return;
        systemPrompt=dm.systemPrompt||`你是${dm.name}，正在通过微博私信与朋友聊天，风格亲切自然。`;
        // 用 wbHistory 字段存朋友私信历史
        dm.wbHistory=dm.wbHistory||[];
    }

    const shell=document.getElementById('phone-shell');if(!shell)return;
    document.getElementById('wb-dm-chat-page')?.remove();

    const page=document.createElement('div');
    page.id='wb-dm-chat-page';
    page.style.cssText=`position:absolute;top:0;left:0;width:100%;height:100%;
        background:#ededed;z-index:2000;display:flex;flex-direction:column;animation:slideInRight 0.25s ease-out;`;
    page.innerHTML=`
        <div class="app-nav" style="background:#fff;border-bottom:0.5px solid #e1e1e1;">
            <button id="wb-dm-chat-back" style="background:none;border:none;color:#ff8200;font-size:16px;cursor:pointer;">‹ 返回</button>
            <div style="display:flex;flex-direction:column;align-items:center;">
                <span style="font-size:15px;font-weight:600;">${escHtml(dm.name)}</span>
                <span style="font-size:11px;color:#8e8e93;">${source==='fans'?'粉丝私信':'朋友私信'}</span>
            </div>
            <div style="width:45px;"></div>
        </div>
        <div id="wb-dm-messages" style="flex:1;overflow-y:auto;padding:12px 10px;display:flex;flex-direction:column;gap:6px;"></div>
        <div style="display:flex;align-items:center;gap:6px;padding:8px 10px;
             background:#f5f5f5;border-top:0.5px solid #d1d1d6;flex-shrink:0;">
            <input id="wb-dm-input" type="text" placeholder="输入消息…"
                   style="flex:1;border:none;border-radius:18px;padding:8px 14px;
                   font-size:14px;background:#fff;outline:none;">
            <button id="wb-dm-send"
                    style="width:34px;height:34px;background:#ff8200;border:none;border-radius:50%;
                    display:flex;align-items:center;justify-content:center;cursor:pointer;">
                <svg viewBox="0 0 24 24" width="16" height="16"><path fill="#fff" d="M2 21L23 12 2 3v7l15 2-15 2z"/></svg>
            </button>
        </div>`;
    shell.appendChild(page);
    page.querySelector('#wb-dm-chat-back').addEventListener('click',()=>{
        page.remove();
        if(source==='friends') renderFriendDMList();
    });

    // 初始化历史
    const histKey = source==='fans' ? 'history' : 'wbHistory';
    dm[histKey]=dm[histKey]||[];
    if(source==='fans'&&dm[histKey].length===0){
        dm[histKey].push({role:'assistant',content:dm.content});
        save.dms();
    }

    const msgBox=page.querySelector('#wb-dm-messages');
    const renderHistory=()=>{
        const ap=getActiveProfile();
        const me=weiboMeSettings;
        const myAvatar=me.avatar||ap?.avatar||'👤';
        const myColor=me.color||ap?.color||'#007aff';
        msgBox.innerHTML=`<div style="align-self:center;background:rgba(0,0,0,0.06);color:#8e8e93;
             font-size:11px;padding:3px 12px;border-radius:12px;margin-bottom:6px;">
             🔒 ${escHtml(dm.name)} · ${source==='fans'?'粉丝私信':'朋友私信'}</div>`;
        (dm[histKey]||[]).forEach(m=>{
            if(m.role==='user'){
                msgBox.innerHTML+=`
                    <div style="display:flex;gap:8px;align-self:flex-end;max-width:82%;flex-direction:row-reverse;margin-bottom:6px;">
                        <div style="width:32px;height:32px;border-radius:50%;background:${myColor};
                             display:flex;align-items:center;justify-content:center;font-size:15px;flex-shrink:0;">${myAvatar}</div>
                        <div style="background:#95ec69;padding:9px 13px;border-radius:14px 4px 14px 14px;
                             font-size:14px;color:#111;line-height:1.5;word-break:break-all;">${escHtml(m.content)}</div>
                    </div>`;
            }else{
                msgBox.innerHTML+=`
                    <div style="display:flex;gap:8px;align-self:flex-start;max-width:82%;margin-bottom:6px;">
                        <div style="width:32px;height:32px;border-radius:50%;background:${dm.color||dm.color||'#ff8200'};
                             display:flex;align-items:center;justify-content:center;font-size:16px;flex-shrink:0;">${dm.avatar}</div>
                        <div style="background:#fff;padding:9px 13px;border-radius:4px 14px 14px 14px;
                             font-size:14px;color:#111;line-height:1.5;word-break:break-all;
                             box-shadow:0 1px 3px rgba(0,0,0,0.06);">${escHtml(m.content)}</div>
                    </div>`;
            }
        });
        msgBox.scrollTop=99999;
    };
    renderHistory();

    const sendDM=async()=>{
        const input=page.querySelector('#wb-dm-input');
        const text=input.value.trim();if(!text)return;
        input.value='';
        dm[histKey].push({role:'user',content:text});
        source==='fans'?save.dms():save.contacts();
        renderHistory();

        const bubbleId=`dmb_${Date.now()}`;
        msgBox.innerHTML+=`
            <div id="${bubbleId}" style="display:flex;gap:8px;align-self:flex-start;max-width:82%;margin-bottom:6px;">
                <div style="width:32px;height:32px;border-radius:50%;background:${dm.color};
                     display:flex;align-items:center;justify-content:center;font-size:16px;flex-shrink:0;">${dm.avatar}</div>
                <div class="dm-stream-bubble" style="background:#fff;padding:9px 13px;border-radius:4px 14px 14px 14px;
                     font-size:14px;color:#111;line-height:1.5;word-break:break-all;
                     box-shadow:0 1px 3px rgba(0,0,0,0.06);">···</div>
            </div>`;
        msgBox.scrollTop=99999;
        const bubbleEl=page.querySelector(`#${bubbleId} .dm-stream-bubble`);
        try{
            const ap=getActiveProfile();
            const sysCtx=worldBookContext();
            const reply=await callAI({
                systemPrompt: systemPrompt + (ap?`\n\n对方是「${weiboMeSettings.name||ap.name}」。`:'') + sysCtx,
                messages:dm[histKey].map(m=>({role:m.role,content:m.content})),
                onChunk:(_,full)=>{if(bubbleEl)bubbleEl.textContent=full;msgBox.scrollTop=99999;}
            });
            dm[histKey].push({role:'assistant',content:reply});
            source==='fans'?save.dms():save.contacts();
            if(source==='friends') renderFriendDMList();
        }catch(e){if(bubbleEl)bubbleEl.textContent=`❌ ${e.message}`;}
    };
    page.querySelector('#wb-dm-send').addEventListener('click',sendDM);
    page.querySelector('#wb-dm-input').addEventListener('keypress',e=>{if(e.key==='Enter')sendDM();});
}