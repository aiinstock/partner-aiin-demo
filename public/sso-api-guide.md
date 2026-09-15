# AiinStock Desk SSO 核心接入说明

本文档面向合作方开发团队，只保留完成接入所需的核心流程。请先选择一种前端承载场景，不要把 iframe 与 WebView Bridge 逻辑混在同一个实现中。

## 1. 先选择接入场景

| 场景 | 承载方式 | Token 交付给 Desk 的方式 | 当前 Demo |
|---|---|---|---|
| 网页 iframe | 合作方网页嵌入 Desk H5 | 合作方前端设置带 Token 的 `iframe.src` | 可在线联调 |
| App WebView | 合作方 App 的 WebView 直接加载 Desk H5 | 原生 App 通过 JS Bridge 回调 Token | 协议演示，真实能力需确认 Desk 版本 |

两种场景只共用一项能力：**合作方后端调用 AiinStock API 获取一次性 SSO Token**。

## 2. 双方准备

AiinStock 提供：

- 测试和生产环境的 API 地址
- 合作方专属 `apiKey`
- 合作方专属 `apiSecret`
- 合作方专属 Desk H5 地址
- 如启用 iframe，允许嵌入 Desk 的合作方域名白名单

合作方完成：

- 在自己的系统中识别当前登录用户
- 在合作方后端安全保存 `apiSecret`
- 由合作方后端签名并请求一次性 SSO Token
- 根据所选场景，将 Token 交给 Desk

> `apiSecret` 不得返回前端、写入 App 安装包或输出到日志。

> **Demo 例外：** `partner-aiin-demo` 仓库为了开箱即用，内置的是一组明确允许公开的 dev sandbox 凭证。该例外只适用于 PartnerDemo；AiinStock 给真实合作方签发的测试/生产 `apiSecret` 仍按上述规则保管。

## 3. 公共后端流程

```text
合作方前端 / App
       ↓ 当前合作方用户
合作方后端
       ↓ HMAC-SHA256 签名请求
POST /member/sso/public/token
       ↓
返回 ssoToken、userCode、expiresIn
```

### 3.1 请求

```http
POST /member/sso/public/token
Content-Type: application/json
X-API-Key: {apiKey}
```

请求参数：

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `email` | String | 是 | 合作方用户唯一邮箱 |
| `nickname` | String | 否 | 首次创建用户时使用 |
| `walletAddress` | String | 否 | 钱包地址 |
| `timezone` | String | 否 | IANA 时区，如 `Asia/Shanghai` |
| `language` | String | 否 | 如 `zh-CN`、`en-US` |
| `timestamp` | Long | 是 | 当前毫秒时间戳 |
| `nonce` | String | 是 | 每次请求唯一，建议 UUID |
| `sign` | String | 是 | HMAC-SHA256 小写十六进制签名 |

请求示例：

```json
{
  "email": "user@example.com",
  "nickname": "Demo User",
  "timezone": "Asia/Shanghai",
  "language": "zh-CN",
  "timestamp": 1706400000000,
  "nonce": "550e8400-e29b-41d4-a716-446655440000",
  "sign": "hmac-sha256-hex"
}
```

### 3.2 响应

```json
{
  "code": 0,
  "message": "success",
  "data": {
    "status": "CREATED",
    "ssoToken": "one-time-token",
    "userCode": 123456,
    "expiresIn": 300
  }
}
```

- `CREATED`：该合作方用户在 AiinStock 中不存在，本次已创建。
- `EXISTING`：已存在对应用户，直接签发 Token。
- `ssoToken`：一次性短期凭证，使用后失效。
- `userCode`：AiinStock 用户标识，可用于账号切换识别。

## 4. 签名规则

1. 排除 `sign` 和 `apiKey`。
2. 忽略值为 `null` 或空字符串的可选参数。
3. 按参数名升序排列。
4. 对参数值进行 URL 编码。
5. 使用 `key=value&key=value` 格式拼接。
6. 使用 `apiSecret` 对拼接字符串执行 HMAC-SHA256。
7. 输出小写十六进制字符串。

```javascript
const signString = [
  `email=${urlEncode(email)}`,
  `language=${urlEncode(language)}`,
  `nickname=${urlEncode(nickname)}`,
  `nonce=${urlEncode(nonce)}`,
  `timestamp=${timestamp}`,
  `timezone=${urlEncode(timezone)}`
].join('&');

const sign = crypto
  .createHmac('sha256', apiSecret)
  .update(signString)
  .digest('hex');
```

`apiKey` 只放在请求 Header 中，不参与签名。

## 5. 场景一：网页 iframe 接入

这是当前 Demo 和 Desk 已联调的方式。

### 5.1 完整流程

```text
1. 用户登录合作方网页
2. 合作方前端请求自己的后端
3. 合作方后端调用 AiinStock Token API
4. 合作方后端把 ssoToken、userCode 返回合作方前端
5. 合作方前端生成 Desk 启动 URL
6. 合作方前端设置 iframe.src
7. Desk 读取 ssoToken，兑换并建立 AiinStock 登录会话
```

### 5.2 前端核心代码

```javascript
async function openAiinStock() {
  const response = await fetch('/api/aiinstock/sso-token', {
    method: 'POST',
    credentials: 'include'
  });

  if (!response.ok) {
    throw new Error('Failed to obtain the AiinStock launch token');
  }

  const { data } = await response.json();
  // Demo 联调使用 https://demo.aiinstock.com；正式接入时替换为 AiinStock 分配的地址。
  const url = new URL('https://demo.aiinstock.com/');
  url.searchParams.set('ssoToken', data.ssoToken);
  url.searchParams.set('userCode', data.userCode);
  url.searchParams.set('lang', 'zh-CN');

  document.querySelector('#aiinstock-frame').src = url.toString();
}
```

```html
<iframe
  id="aiinstock-frame"
  title="AiinStock Desk"
  sandbox="allow-popups allow-scripts allow-same-origin"
  allow="clipboard-read; clipboard-write"
></iframe>
```

### 5.3 边界

- 前端不持有 `apiSecret`。
- 每次需要建立或切换用户会话时获取新的 Token。
- 不使用 `postMessage` 请求或返回 SSO Token。
- iframe 的允许来源由 AiinStock 服务端配置，不应使用无限制通配符。
- 页面 `onload` 只说明 Desk 文档完成加载，不等于 Token 一定兑换成功。

联调时以以下结果为准：

- Desk 浏览器控制台出现 `[SSO] exchange completed`
- Network 中 `/member/sso/public/exchange` 返回成功

## 6. 场景二：App WebView / JS Bridge

这是独立的原生 App 场景：**合作方 App 的 WebView 直接加载 Desk**，不是合作方网页再套一层 iframe。

### 6.1 目标流程

```text
1. 用户登录合作方 App
2. App 创建 WebView 并直接加载 Desk H5
3. App 向 Desk 页面注入 window.AiinStockBridge
4. Desk 调用 AiinStockBridge.getSsoToken(callbackName)
5. App 请求合作方后端
6. 合作方后端获取一次性 SSO Token
7. App 执行 Desk 提供的 callbackName，返回 Token
8. Desk 兑换 Token 并建立登录会话
```

### 6.2 Bridge 契约

```javascript
window.AiinStockBridge = {
  getSsoToken(callbackName) {
    PartnerApp.requestSsoToken((result) => {
      window[callbackName](result);
    });
  }
};
```

成功回调：

```javascript
window[callbackName]({
  ssoToken: 'one-time-token',
  userCode: 123456
});
```

失败回调：

```javascript
window[callbackName]({
  error: 'Failed to obtain the SSO token'
});
```

### 6.3 边界

- App 只调用合作方后端，不直接持有 AiinStock `apiSecret`。
- WebView 只允许加载经过白名单校验的 AiinStock 域名。
- 回调函数只调用一次，调用后由 Desk 清理。
- 当前 Demo 只验证 Bridge 协议形状，不代表 Desk 已完成真实 Bridge 登录。

## 7. 验收清单

### 网页 iframe

- [ ] 合作方登录态能够映射到正确用户
- [ ] Secret 只存在于合作方后端
- [ ] 后端能够成功获取一次性 Token
- [ ] iframe URL 使用 Query 参数传递 Token
- [ ] Desk 成功调用 `/member/sso/public/exchange`
- [ ] 合作方切换用户后，Desk 会切换为相同用户
- [ ] Token 不出现在业务日志、截图或错误上报中

### App WebView

- [ ] WebView 直接加载 Desk，不再嵌套 iframe
- [ ] App 在页面运行前完成 Bridge 注入
- [ ] Bridge 接口名、回调名和数据结构一致
- [ ] App 只向合作方后端请求 Token
- [ ] Desk 对应版本已确认支持 Bridge
- [ ] 回调失败、超时与用户切换路径完成联调
