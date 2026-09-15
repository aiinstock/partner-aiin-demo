const express = require('express');
const crypto = require('crypto');
const path = require('path');

// 使用 node-fetch v2 (CommonJS)
const fetch = require('node-fetch');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ============ 配置 ============
const CONFIG = {
    // 租户名称（合作方名称，修改此处即可全局生效）
    tenantName: 'PartnerDemo',
    // AiinStock API 地址
    apiBaseUrl: 'https://dev-api.aiinstock.com',
    // AiinStock 前端地址（iframe 嵌入地址）
    frontendUrl: 'https://demo.aiinstock.com',
    // PartnerDemo 专用的公开 dev sandbox 凭证；真实合作方 / 生产凭证禁止写入公开仓库
    apiKey: 'G2UbbwueT76qJ7y55AjbHbAKloEmQyxpTmYuddGK8bVEo8khBxHzszKKcmm64Er2',
    apiSecret: '04LPm7FZS7xs4r96v376gR5CJNZaWjOsHg8YvsXmjJNzeXfav8TNf8Gkr9wwpWHQ'
};

// ============ 模拟用户数据库 ============
const MOCK_USERS = {
    'demo': {
        id: 1,
        email: 'demo@partnerdemo.com',
        nickname: 'Demo User',
        password: '123456',
        timezone: 'Asia/Shanghai',
        language: 'zh-CN'
    },
    'test': {
        id: 2,
        email: 'test@partnerdemo.com',
        nickname: 'Test User',
        password: '123456',
        timezone: 'America/New_York',
        language: 'en-US'
    }
};

// 用户会话存储（内存存储，仅用于演示）
const sessions = new Map();

// ============ 工具函数 ============

/** 按 Java URLEncoder.encode(value, UTF-8) 规则编码签名参数。 */
function javaFormEncode(value) {
    return encodeURIComponent(String(value))
        .replace(/%20/g, '+')
        .replace(/~/g, '%7E')
        .replace(/!/g, '%21')
        .replace(/'/g, '%27')
        .replace(/\(/g, '%28')
        .replace(/\)/g, '%29');
}

/**
 * 构造签名字符串（apiKey 不参与签名）
 */
function buildSignString(email, language, nickname, nonce, timestamp, timezone, walletAddress) {
    const params = [];
    if (email) params.push(`email=${javaFormEncode(email)}`);
    if (language) params.push(`language=${javaFormEncode(language)}`);
    if (nickname) params.push(`nickname=${javaFormEncode(nickname)}`);
    params.push(`nonce=${javaFormEncode(nonce)}`);
    params.push(`timestamp=${timestamp}`);
    if (timezone) params.push(`timezone=${javaFormEncode(timezone)}`);
    if (walletAddress) params.push(`walletAddress=${javaFormEncode(walletAddress)}`);
    return params.join('&');
}

/**
 * HMAC-SHA256 签名
 */
function sign(apiSecret, signString) {
    return crypto.createHmac('sha256', apiSecret).update(signString).digest('hex');
}

/**
 * 生成 UUID
 */
function generateUUID() {
    return crypto.randomUUID();
}

function maskEmail(email) {
    const [name, domain] = String(email || '').split('@');
    if (!domain) return '***';
    return `${name.slice(0, 2)}***@${domain}`;
}

async function requestAiinStockToken(user) {
    const timestamp = Date.now();
    const nonce = generateUUID();
    const email = String(user.email).trim().toLowerCase();
    const signString = buildSignString(
        email,
        user.language,
        user.nickname,
        nonce,
        timestamp,
        user.timezone,
        null
    );

    const requestBody = {
        email,
        nickname: user.nickname,
        timezone: user.timezone,
        language: user.language,
        timestamp,
        nonce,
        sign: sign(CONFIG.apiSecret, signString)
    };

    console.log(`[SSO] Requesting one-time token for ${maskEmail(email)}`);

    const response = await fetch(`${CONFIG.apiBaseUrl}/member/sso/public/token`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-API-Key': CONFIG.apiKey
        },
        body: JSON.stringify(requestBody)
    });
    const result = await response.json();

    console.log('[SSO] AiinStock response received', {
        success: result.success === true,
        code: result.code,
        status: result.data?.status,
        userCode: result.data?.userCode,
        expiresIn: result.data?.expiresIn
    });

    if (
        !response.ok ||
        result.success !== true ||
        !result.data?.ssoToken ||
        result.data?.userCode == null
    ) {
        const error = new Error(result.message || '获取 SSO Token 失败');
        error.code = result.code || response.status;
        throw error;
    }

    return {
        ssoToken: result.data.ssoToken,
        userCode: String(result.data.userCode),
        status: result.data.status,
        expiresIn: result.data.expiresIn
    };
}

function getAuthenticatedUser(req) {
    const token = req.headers['authorization']?.replace('Bearer ', '');
    const session = sessions.get(token);
    return session ? MOCK_USERS[session.username] : null;
}

function sendSsoError(res, error) {
    console.error('[SSO] Token request failed:', error.message);
    res.status(400).json({
        success: false,
        code: error.code,
        message: error.message
    });
}

// ============ API 路由 ============

/**
 * 模拟登录接口
 */
app.post('/api/login', (req, res) => {
    const { username, password } = req.body;

    const user = MOCK_USERS[username];
    if (!user || user.password !== password) {
        return res.status(401).json({ success: false, message: '用户名或密码错误' });
    }

    // 生成会话 token
    const sessionToken = generateUUID();
    sessions.set(sessionToken, { userId: user.id, username });

    res.json({
        success: true,
        data: {
            token: sessionToken,
            user: {
                id: user.id,
                email: user.email,
                nickname: user.nickname
            }
        }
    });
});

/**
 * 获取当前用户信息
 */
app.get('/api/user', (req, res) => {
    const token = req.headers['authorization']?.replace('Bearer ', '');
    const session = sessions.get(token);

    if (!session) {
        return res.status(401).json({ success: false, message: '未登录' });
    }

    const user = MOCK_USERS[session.username];
    res.json({
        success: true,
        data: {
            id: user.id,
            email: user.email,
            nickname: user.nickname,
            timezone: user.timezone,
            language: user.language
        }
    });
});

/**
 * App WebView 协议模拟专用：返回原始 Token，网页 iframe 场景不要调用。
 */
app.post('/api/aiinstock/sso-token', async (req, res) => {
    const user = getAuthenticatedUser(req);
    if (!user) {
        return res.status(401).json({ success: false, message: '未登录' });
    }

    try {
        const tokenData = await requestAiinStockToken(user);
        res.json({ success: true, data: tokenData });
    } catch (error) {
        sendSsoError(res, error);
    }
});

/**
 * 网页 iframe 场景：后端生成完整启动地址，前端只负责赋值给 iframe.src。
 */
app.post('/api/aiinstock/launch-url', async (req, res) => {
    const user = getAuthenticatedUser(req);
    if (!user) {
        return res.status(401).json({ success: false, message: '未登录' });
    }

    try {
        const launchUrl = new URL(CONFIG.frontendUrl);
        const tokenData = await requestAiinStockToken(user);
        launchUrl.searchParams.set('ssoToken', tokenData.ssoToken);
        launchUrl.searchParams.set('userCode', tokenData.userCode);

        res.json({ launchUrl: launchUrl.toString() });
    } catch (error) {
        sendSsoError(res, error);
    }
});

/**
 * 获取配置信息（前端使用）
 */
app.get('/api/config', (req, res) => {
    res.json({
        tenantName: CONFIG.tenantName,
        frontendUrl: CONFIG.frontendUrl
    });
});

// ============ 启动服务 ============
const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
    console.log('');
    console.log('========================================');
    console.log(`  ${CONFIG.tenantName} Demo Server`);
    console.log('========================================');
    console.log(`  本地地址: http://localhost:${PORT}`);
    console.log('');
    console.log('  测试账号:');
    console.log('    用户名: demo  密码: 123456');
    console.log('    用户名: test  密码: 123456');
    console.log('');
    console.log('  AiinStock H5: ' + CONFIG.frontendUrl);
    console.log('========================================');
    console.log('');
});
