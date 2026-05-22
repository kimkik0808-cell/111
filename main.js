// ==========================================================================
// main.js — 开机初始化 + 微博顶部按钮多状态解耦
// ==========================================================================

window.addEventListener('DOMContentLoaded', () => {
    startLiveClock();
    initDisplayHardwareLogic();
    initWorldBook();
    initWeChatSimulator();
    initWeiboFeed();
    initWeiboDM();
    initWeiboMe();
    initWeiboSearch();
    initWeiboTabs();
    initSettingsPage();
    const cal = document.getElementById('cal-day-num');
    if (cal) cal.innerText = new Date().getDate();
    console.log('=== [S-Project OS v6.2] 就绪 ===');
});

// ── 微博底部Tab切换 + 顶部按钮联动 ───────────────────
let currentWeiboTab = 'home';

function initWeiboTabs() {
    const refreshBtn = document.getElementById('weibo-global-refresh');
    const writeBtn   = document.getElementById('weibo-global-write');

    document.querySelectorAll('.wb-bottom-nav .wb-nav-item').forEach(btn => {
        btn.addEventListener('click', function() {
            document.querySelectorAll('.wb-bottom-nav .wb-nav-item').forEach(i=>i.classList.remove('wb-nav-active'));
            this.classList.add('wb-nav-active');
            const target = this.getAttribute('data-target');
            currentWeiboTab = target;

            document.querySelectorAll('#weibo-sub-pages-container .wb-tab-content').forEach(p=>p.classList.add('wb-hidden'));
            document.getElementById(`wb-subpage-${target}`)?.classList.remove('wb-hidden');

            // 顶部按钮状态切换
            updateWeiboNavBtns(target);

            if (target === 'me') renderWeiboMePage();
            if (target === 'discover') initWeiboSearch();
        });
    });

    // 初始绑定（首页状态）
    updateWeiboNavBtns('home');

    // 刷新按钮统一入口
    refreshBtn?.addEventListener('click', () => {
        switch(currentWeiboTab) {
            case 'home':     weiboFeedRefresh(); break;
            case 'discover': weiboDiscoverRefresh(); break;
            case 'messages': refreshWeiboDMs(false); break;
        }
    });

    // 加号按钮统一入口
    writeBtn?.addEventListener('click', () => {
        switch(currentWeiboTab) {
            case 'home':     weiboOpenCompose(); break;
            case 'discover': showWeiboWorldBookPanel(); break;
            case 'messages': showWeiboWorldBookPanel(); break;
        }
    });
}

function updateWeiboNavBtns(tab) {
    const refreshBtn = document.getElementById('weibo-global-refresh');
    const writeBtn   = document.getElementById('weibo-global-write');
    if (!refreshBtn || !writeBtn) return;

    if (tab === 'me') {
        // 我页面：隐藏两个按钮
        refreshBtn.style.display = 'none';
        writeBtn.style.display   = 'none';
    } else {
        refreshBtn.style.display = '';
        writeBtn.style.display   = '';
    }

    // 更新图标和提示
    const iconMap = {
        home:     { r:'🔃', w:'✏️' },
        discover: { r:'🔄', w:'📖' },
        messages: { r:'🔃', w:'📖' },
    };
    const icons = iconMap[tab] || iconMap.home;
    refreshBtn.textContent = icons.r;
    writeBtn.textContent   = icons.w;
}