// ============ 配置 ============
let CONFIG = {
    tenantName: 'PartnerDemo',
    frontendUrl: 'https://demo.aiinstock.com'
};

// ============ 状态 ============
let currentUser = null;
let authToken = null;
let ssoData = null;  // 存储 ssoToken 和 userCode
let aiinstockLoaded = false;
let activeTab = 'tenant';

// ============ 租户名称应用 ============
function applyTenantName(name) {
    document.title = `${name} - 模拟合作方网站`;
    document.getElementById('tenantLogo').innerHTML = name;
    document.getElementById('loginTitle').textContent = `登录 ${name}`;
    document.getElementById('tenantTabName').textContent = name;
    document.getElementById('welcomeDesc').textContent =
        `这是 ${name} 模拟页面。请先选择「网页 iframe」或「App WebView」接入场景，再按对应页面完成联调。`;
}

// ============ 初始化 ============
async function init() {
    // 获取配置
    try {
        const resp = await fetch('/api/config');
        const data = await resp.json();
        CONFIG.tenantName = data.tenantName || CONFIG.tenantName;
        CONFIG.frontendUrl = data.frontendUrl;
        applyTenantName(CONFIG.tenantName);
    } catch (e) {
        console.error('获取配置失败', e);
    }

    // localStorage 保存的 URL 优先
    const savedUrl = localStorage.getItem('tenant_frontend_url');
    try {
        CONFIG.frontendUrl = normalizeFrontendUrl(savedUrl || CONFIG.frontendUrl);
        if (savedUrl && savedUrl !== CONFIG.frontendUrl) {
            localStorage.setItem('tenant_frontend_url', CONFIG.frontendUrl);
        }
    } catch (e) {
        console.warn('已忽略无效的历史 H5 地址', e);
        CONFIG.frontendUrl = 'https://demo.aiinstock.com';
        localStorage.removeItem('tenant_frontend_url');
    }
    document.getElementById('frontendUrlInput').value = CONFIG.frontendUrl;

    // 检查本地存储的登录状态
    const savedToken = localStorage.getItem('tenant_token');
    if (savedToken) {
        authToken = savedToken;
        await loadUserInfo();
    }

    log('info', '页面初始化完成');
}

// ============ H5 地址配置 ============
function normalizeFrontendUrl(value) {
    const rawUrl = String(value || '').trim();
    if (!rawUrl) {
        throw new Error('H5 地址不能为空');
    }

    const isLocalAddress = /^(localhost|127\.0\.0\.1)(:\d+)?(?:\/|$)/i.test(rawUrl);
    const hasProtocol = /^https?:\/\//i.test(rawUrl);
    const normalizedUrl = hasProtocol
        ? rawUrl
        : `${isLocalAddress ? 'http' : 'https'}://${rawUrl}`;
    const parsedUrl = new URL(normalizedUrl);

    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
        throw new Error('H5 地址仅支持 http 或 https');
    }

    return parsedUrl.toString().replace(/\/$/, '');
}

function applyFrontendUrl() {
    const input = document.getElementById('frontendUrlInput');
    let url;
    try {
        url = normalizeFrontendUrl(input.value);
    } catch (error) {
        log('error', error.message);
        return;
    }

    input.value = url;
    CONFIG.frontendUrl = url;
    localStorage.setItem('tenant_frontend_url', url);
    // 重置 iframe 状态，重新加载
    aiinstockLoaded = false;
    resetAiinStockTab();
    loadAiinStock();
    log('info', `H5 地址已更新: ${url}`);
}

// ============ 登录相关 ============
async function handleLogin(event) {
    event.preventDefault();
    const username = document.getElementById('username').value;
    const password = document.getElementById('password').value;
    const errorEl = document.getElementById('loginError');

    errorEl.classList.add('hidden');

    try {
        const resp = await fetch('/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password })
        });

        const data = await resp.json();

        if (data.success) {
            authToken = data.data.token;
            localStorage.setItem('tenant_token', authToken);
            currentUser = data.data.user;

            log('success', `登录成功: ${currentUser.email}`);
            await loadUserInfo();
        } else {
            errorEl.textContent = data.message;
            errorEl.classList.remove('hidden');
            log('error', `登录失败: ${data.message}`);
        }
    } catch (error) {
        errorEl.textContent = '网络错误，请重试';
        errorEl.classList.remove('hidden');
        log('error', `登录异常: ${error.message}`);
    }
}

async function loadUserInfo() {
    try {
        const resp = await fetch('/api/user', {
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        const data = await resp.json();

        if (data.success) {
            currentUser = data.data;
            showMainPage();
        } else {
            logout();
        }
    } catch (error) {
        logout();
    }
}

function logout() {
    authToken = null;
    currentUser = null;
    ssoData = null;
    aiinstockLoaded = false;
    localStorage.removeItem('tenant_token');

    document.getElementById('loginPage').classList.remove('hidden');
    document.getElementById('mainPage').classList.add('hidden');
    document.getElementById('userInfo').classList.add('hidden');

    // 重置 iframe
    resetAiinStockTab();

    log('info', '已退出登录');
}

function showMainPage() {
    document.getElementById('loginPage').classList.add('hidden');
    document.getElementById('mainPage').classList.remove('hidden');
    document.getElementById('userInfo').classList.remove('hidden');

    // 更新用户信息显示
    const name = currentUser.nickname || currentUser.email;
    document.getElementById('userName').textContent = name;
    document.getElementById('userAvatar').textContent = name[0].toUpperCase();
    document.getElementById('welcomeName').textContent = name;

    // 更新账户信息
    document.getElementById('infoEmail').textContent = currentUser.email;
    document.getElementById('infoNickname').textContent = currentUser.nickname || '-';
    document.getElementById('infoTimezone').textContent = currentUser.timezone || '-';
    document.getElementById('infoLanguage').textContent = currentUser.language || '-';
}

// ============ Tab 切换 ============
function switchTab(tabName) {
    // 更新 tab 样式
    document.querySelectorAll('.tab-nav .tab').forEach(tab => {
        tab.classList.toggle('active', tab.dataset.tab === tabName);
    });

    // 更新内容显示
    document.querySelectorAll('.tab-content').forEach(content => {
        content.classList.toggle('active', content.id === `tab-${tabName}`);
    });

    const debugPanel = document.getElementById('debugPanel');
    const bridgeSim = document.getElementById('bridgeSim');
    const debugTitle = document.getElementById('debugTitle');
    const isIframeMode = tabName === 'web-iframe';
    const isWebViewMode = tabName === 'app-webview';
    const showsDebugPanel = isIframeMode || isWebViewMode;

    if (activeTab !== tabName && showsDebugPanel) {
        clearLogs();
    }
    activeTab = tabName;

    debugPanel.classList.toggle('hidden', !showsDebugPanel);
    debugPanel.classList.toggle('webview-mode', isWebViewMode);
    bridgeSim.classList.toggle('hidden', !isWebViewMode);
    debugTitle.textContent = isWebViewMode ? 'WebView Bridge 模拟' : 'iframe 联调日志';

    if (showsDebugPanel) {
        log('info', isWebViewMode ? '进入 App WebView 独立接入场景' : '进入网页 iframe 独立接入场景');
    }

    // 如果切换到 AiinStock 且未加载过，则加载
    if (isIframeMode && !aiinstockLoaded) {
        loadAiinStock();
    }

    if (isWebViewMode) {
        resetBridgeSteps();
    }
}

function resetIframeSteps() {
    document.querySelectorAll('#iframeSteps .scenario-step').forEach(step => {
        step.classList.remove('active', 'done', 'error');
        if (step.dataset.step === '1') {
            step.classList.add('done');
        }
    });
}

function setIframeStep(stepNumber, state) {
    const step = document.querySelector(`#iframeSteps .scenario-step[data-step="${stepNumber}"]`);
    if (!step) return;
    step.classList.remove('active', 'done', 'error');
    step.classList.add(state);
}

// ============ AiinStock 加载 ============
async function loadAiinStock() {
    const loading = document.getElementById('aiinstockLoading');
    const errorBox = document.getElementById('aiinstockError');
    const iframe = document.getElementById('aiinstockIframe');

    // 显示 loading
    loading.classList.remove('hidden');
    errorBox.classList.add('hidden');
    iframe.classList.add('hidden');
    resetIframeSteps();
    setIframeStep(2, 'active');

    try {
        // Step 1: 获取 SSO Token
        updateLoadingStatus('正在获取 SSO Token...', '调用 /api/aiinstock/sso-token');
        log('api', '请求获取 SSO Token...');

        const resp = await fetch('/api/aiinstock/sso-token', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authToken}`
            }
        });

        const data = await resp.json();

        if (!data.success) {
            throw new Error(data.message || '获取 SSO Token 失败');
        }

        ssoData = data.data;
        setIframeStep(2, 'done');
        setIframeStep(3, 'active');
        log('success', '合作方后端已获取一次性 SSO Token', { userCode: ssoData.userCode });

        // Step 2: 构造 URL 并加载 iframe
        updateLoadingStatus('正在加载 AiinStock...', '');

        const iframeUrl = new URL(CONFIG.frontendUrl);
        iframeUrl.searchParams.set('ssoToken', ssoData.ssoToken);
        iframeUrl.searchParams.set('userCode', ssoData.userCode);
        if (currentUser?.language) {
            iframeUrl.searchParams.set('lang', currentUser.language);
        }
        log('info', 'iframe 启动地址已生成（Token 已隐藏）', {
            origin: iframeUrl.origin,
            path: iframeUrl.pathname,
            userCode: ssoData.userCode
        });
        setIframeStep(3, 'done');
        setIframeStep(4, 'active');

        iframe.onload = () => {
            loading.classList.add('hidden');
            iframe.classList.remove('hidden');
            aiinstockLoaded = true;
            setIframeStep(4, 'done');
            log('success', 'iframe load 事件已触发；Token 兑换结果需由 Desk 控制台或 Network 确认');
        };

        iframe.onerror = () => {
            showAiinStockError('iframe 加载失败');
        };

        iframe.src = iframeUrl.toString();

    } catch (error) {
        const activeStep = document.querySelector('#iframeSteps .scenario-step.active');
        if (activeStep) {
            activeStep.classList.remove('active');
            activeStep.classList.add('error');
        }
        log('error', `加载失败: ${error.message}`);
        showAiinStockError(error.message);
    }
}

function updateLoadingStatus(status, detail) {
    document.getElementById('loadingStatus').textContent = status;
    document.getElementById('loadingDetail').textContent = detail;
}

function showAiinStockError(message) {
    document.getElementById('aiinstockLoading').classList.add('hidden');
    document.getElementById('aiinstockError').classList.remove('hidden');
    document.getElementById('errorMessage').textContent = message;
}

function resetAiinStockTab() {
    const loading = document.getElementById('aiinstockLoading');
    const errorBox = document.getElementById('aiinstockError');
    const iframe = document.getElementById('aiinstockIframe');

    loading.classList.remove('hidden');
    errorBox.classList.add('hidden');
    iframe.classList.add('hidden');
    iframe.src = 'about:blank';

    resetIframeSteps();
    updateLoadingStatus('正在获取登录凭证...', '');
}

// ============ 调试日志 ============
function log(type, message, data = null) {
    const logsEl = document.getElementById('debugLogs');
    const time = new Date().toLocaleTimeString('zh-CN', { hour12: false });

    const entry = document.createElement('div');
    entry.className = 'log-entry';

    // 为通信相关日志添加特殊样式
    if (type === 'msg-recv') {
        entry.classList.add('msg-recv');
    } else if (type === 'msg-send') {
        entry.classList.add('msg-send');
    }

    // 构建日志 HTML
    let html = `
        <div class="log-header">
            <span class="log-time">${time}</span>
            <span class="log-type ${type}">${formatLogType(type)}</span>
        </div>
        <div class="log-message">${escapeHtml(message)}</div>
    `;

    // 如果有数据，格式化显示
    if (data !== null) {
        const dataStr = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
        html += `<div class="log-data">${escapeHtml(dataStr)}</div>`;
    }

    entry.innerHTML = html;
    logsEl.insertBefore(entry, logsEl.firstChild);

    // 限制日志数量
    while (logsEl.children.length > 100) {
        logsEl.removeChild(logsEl.lastChild);
    }
}

function formatLogType(type) {
    const typeMap = {
        'info': 'INFO',
        'api': 'API',
        'error': 'ERROR',
        'success': 'OK',
        'msg-recv': 'RECV',
        'msg-send': 'SEND'
    };
    return typeMap[type] || type.toUpperCase();
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function clearLogs() {
    document.getElementById('debugLogs').innerHTML = '';
}

function toggleDebugPanel() {
    const panel = document.getElementById('debugPanel');
    const btn = panel.querySelector('.btns button:last-child');

    panel.classList.toggle('collapsed');
    btn.textContent = panel.classList.contains('collapsed') ? '展开' : '收起';
}

// ============ JS Bridge 模拟 ============

function toggleBridgeSim() {
    document.getElementById('bridgeSim').classList.toggle('collapsed');
}

/** 重置所有步骤到初始状态 */
function resetBridgeSteps() {
    for (let i = 1; i <= 5; i++) {
        const step = document.getElementById(`bridgeStep${i}`);
        step.className = 'bridge-step';
    }
    document.getElementById('bridgeStep1Code').textContent = 'window.AiinStockBridge — 等待启动';
    document.getElementById('bridgeStep2Code').textContent = '等待上一步...';
    document.getElementById('bridgeStep3Code').textContent = '等待上一步...';
    document.getElementById('bridgeStep4Code').textContent = '等待上一步...';
    document.getElementById('bridgeStep5Code').textContent = '等待上一步...';
}

/** 设置步骤状态 */
function setStepState(stepNum, state, codeText) {
    const step = document.getElementById(`bridgeStep${stepNum}`);
    step.className = `bridge-step ${state}`;
    if (codeText !== undefined) {
        document.getElementById(`bridgeStep${stepNum}Code`).textContent = codeText;
    }
}

/** 延迟工具 */
function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

/** 运行 JS Bridge 模拟流程 */
async function runBridgeSimulation() {
    const btn = document.getElementById('bridgeSimBtn');

    // 检查登录
    if (!authToken || !currentUser) {
        log('error', '[Bridge 模拟] 请先登录');
        return;
    }

    // 禁用按钮
    btn.disabled = true;
    btn.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" style="animation:spin 0.8s linear infinite"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="30 70"/></svg> 模拟中...';

    resetBridgeSteps();
    log('info', '[Bridge 模拟] ===== 开始 JS Bridge 模拟 =====');

    try {
        // ── Step 1: H5 检测 Bridge ──
        setStepState(1, 'active', 'typeof window.AiinStockBridge → "object" ✓');
        log('info', '[Bridge 模拟] Step 1: H5 检测到 window.AiinStockBridge 存在');
        await delay(600);
        setStepState(1, 'done');

        // ── Step 2: H5 调用 getSsoToken ──
        const callbackName = `__aiinstock_sso_cb_${Date.now()}`;
        setStepState(2, 'active', `AiinStockBridge.getSsoToken("${callbackName}")`);
        log('info', `[Bridge 模拟] Step 2: H5 调用 getSsoToken`, {
            code: `AiinStockBridge.getSsoToken("${callbackName}")`,
            callbackName: callbackName
        });
        await delay(800);
        setStepState(2, 'done');

        // ── Step 3: App 调用后端 ──
        setStepState(3, 'active', 'POST /api/aiinstock/sso-token ...');
        log('api', '[Bridge 模拟] Step 3: App 调用合作方后端获取 SSO Token...');

        const response = await fetch('/api/aiinstock/sso-token', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authToken}`
            }
        });

        const data = await response.json();

        if (!data.success) {
            throw new Error(data.message || '获取 SSO Token 失败');
        }

        ssoData = data.data;
        const tokenPreview = '***';

        setStepState(3, 'done', `✓ ssoToken=${tokenPreview}, userCode=${ssoData.userCode}`);
        log('success', '[Bridge 模拟] Step 3: 后端返回成功', {
            ssoToken: tokenPreview,
            userCode: ssoData.userCode
        });
        await delay(500);

        // ── Step 4: App 执行回调 ──
        const callbackCode = `window["${callbackName}"](${JSON.stringify({ ssoToken: tokenPreview, userCode: ssoData.userCode })})`;

        setStepState(4, 'active', callbackCode);
        log('info', `[Bridge 模拟] Step 4: App 执行回调`, {
            code: callbackCode,
            实际payload: { ssoToken: tokenPreview, userCode: ssoData.userCode }
        });

        // 真正在 window 上注册并执行回调，模拟完整流程
        window[callbackName] = function(result) {
            log('success', `[Bridge 模拟] 回调 ${callbackName} 被调用`, {
                ssoToken: result.ssoToken ? '***' : undefined,
                userCode: result.userCode
            });
        };
        window[callbackName]({ ssoToken: ssoData.ssoToken, userCode: ssoData.userCode });
        delete window[callbackName];

        await delay(600);
        setStepState(4, 'done');

        // ── Step 5: Bridge 协议交付完成 ──
        setStepState(5, 'active', '将结果交给 Desk Bridge 接入层...');
        log('info', '[Bridge 模拟] Step 5: Bridge 回调协议交付完成');
        await delay(500);
        setStepState(5, 'done', `✓ 协议完成 (userCode=${ssoData.userCode})`);

        log('success', '[Bridge 模拟] ===== Bridge 协议模拟完成（未驱动 Desk 登录） =====');

    } catch (error) {
        // 找到当前激活的步骤并标记为错误
        for (let i = 1; i <= 5; i++) {
            const step = document.getElementById(`bridgeStep${i}`);
            if (step.classList.contains('active')) {
                setStepState(i, 'error', `✗ ${error.message}`);
                break;
            }
        }
        log('error', `[Bridge 模拟] 失败: ${error.message}`);
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14"><polygon points="5,3 19,12 5,21" fill="currentColor"/></svg> 开始协议模拟';
    }
}

// ============ 代码示例 Tab 切换 ============
function switchCodeTab(tabName) {
    // 更新 tab 高亮
    document.querySelectorAll('.code-tab').forEach(tab => {
        tab.classList.toggle('active', tab.dataset.codeTab === tabName);
    });
    // 切换内容
    document.querySelectorAll('.code-tab-content').forEach(content => {
        content.classList.toggle('active', content.id === `codeTab-${tabName}`);
    });
    // 切换后重新初始化复制按钮（新显示的 pre 需要按钮）
    initCopyButtons();
}

// ============ 文档模块切换 ============
function initGuideNav() {
    document.querySelectorAll('.guide-nav .nav-item').forEach(item => {
        item.addEventListener('click', () => {
            const section = item.dataset.section;
            // 更新导航高亮
            document.querySelectorAll('.guide-nav .nav-item').forEach(n => n.classList.remove('active'));
            item.classList.add('active');
            // 切换内容区
            document.querySelectorAll('.guide-section').forEach(s => s.classList.remove('active'));
            document.getElementById(`guide-${section}`).classList.add('active');
        });
    });
}

// ============ 代码块复制按钮 ============
function initCopyButtons() {
    // 复制图标 SVG
    const copyIcon = '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
    // 勾选图标 SVG
    const checkIcon = '<svg viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>';

    document.querySelectorAll('.guide-page pre, .tenant-page .code-block pre, .webview-card pre').forEach(pre => {
        // 避免重复添加
        if (pre.querySelector('.btn-copy')) return;
        const btn = document.createElement('button');
        btn.className = 'btn-copy';
        btn.title = '复制代码';
        btn.innerHTML = copyIcon;
        btn.addEventListener('click', async () => {
            const code = pre.querySelector('code');
            const text = (code || pre).textContent;
            try {
                await navigator.clipboard.writeText(text);
                btn.innerHTML = checkIcon;
                btn.classList.add('copied');
                setTimeout(() => {
                    btn.innerHTML = copyIcon;
                    btn.classList.remove('copied');
                }, 2000);
            } catch (e) {
                // fallback
                const ta = document.createElement('textarea');
                ta.value = text;
                ta.style.cssText = 'position:fixed;opacity:0';
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
                btn.innerHTML = checkIcon;
                btn.classList.add('copied');
                setTimeout(() => {
                    btn.innerHTML = copyIcon;
                    btn.classList.remove('copied');
                }, 2000);
            }
        });
        pre.appendChild(btn);
    });
}

// ============ 启动 ============
init();
initGuideNav();
initCopyButtons();
