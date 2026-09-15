# Partner Demo：AiinStock SSO 接入演示

这个项目模拟一个已经登录用户的合作方系统，用于演示如何把 AiinStock Desk H5 接入合作方产品。

## 接入场景

页面将两种接入方式作为独立的一级场景展示，流程、代码和调试信息不会混用。

### 1. 网页 iframe 接入（当前可联调）

适用于合作方网页通过 `iframe` 嵌入 AiinStock Desk：

1. 用户先登录合作方系统。
2. 合作方前端请求自己的后端。
3. 合作方后端使用 `apiKey`、`apiSecret` 调用 AiinStock Token API。
4. 合作方前端把一次性 `ssoToken` 拼入 H5 URL。
5. 合作方前端设置 `iframe.src`，Desk 读取 Token 并完成登录。

```text
合作方网页 → 合作方后端 → AiinStock Token API
     └──── 设置 iframe.src（携带一次性 Token）────→ Desk H5
```

本方式不依赖 `AIINSTOCK_SSO_REQUEST` / `AIINSTOCK_SSO_RESPONSE`，也不需要用 `postMessage` 传递 SSO Token。

### 2. App WebView / JS Bridge（独立协议演示）

适用于合作方原生 App 使用 WebView 直接加载 AiinStock Desk：

```text
合作方 App → WebView 加载 Desk → Desk 调用 AiinStockBridge
     ↓                                  ↑
合作方后端 → AiinStock Token API → Bridge 回调
```

此页面只演示 Bridge 协议，不会加载 iframe，也不会把协议模拟结果冒充为 Desk 登录成功。Desk 真实调用 Bridge 的能力，需要在对应版本完成后再开放联调。

## 快速开始

```bash
npm install
npm start
```

浏览器访问：<http://localhost:3001>

Demo 默认连接已经部署的 AiinStock Desk 联调环境：

```text
https://demo.aiinstock.com
```

不需要在本地启动 Desk。登录后进入“网页 iframe 接入”即可开始联调。

测试账号：

| 用户名 | 密码 | 语种 / 时区 |
|---|---|---|
| `demo` | `123456` | `zh-CN` / `Asia/Shanghai` |
| `test` | `123456` | `en-US` / `America/New_York` |

## 可选：与本地 Desk 联调

先启动 Desk，例如运行在：

```text
http://localhost:5173
```

然后启动本项目，登录后进入“网页 iframe 接入”，将 H5 地址改为 `http://localhost:5173` 并点击“重新联调”。

联调成功时，页面会按以下顺序显示状态：

1. 合作方用户已登录
2. 后端获取一次性 Token
3. 设置 iframe 地址
4. iframe 导航完成

第 4 步只代表 iframe 的 `load` 事件已经触发。是否成功兑换 Token，应以 Desk 浏览器控制台中的 `[SSO] exchange completed` 或 Network 中 `/member/sso/public/exchange` 的成功响应为准。

## 配置

当前演示配置位于 `server.js` 的 `CONFIG`：

| 配置 | 用途 |
|---|---|
| `tenantName` | 模拟合作方名称 |
| `apiBaseUrl` | AiinStock 后端地址 |
| `frontendUrl` | AiinStock Desk H5 地址 |
| `apiKey` | 当前公开 Demo 使用的 dev sandbox Key |
| `apiSecret` | 当前公开 Demo 使用的 dev sandbox 签名值 |

页面中的 H5 地址可以临时修改，浏览器会将其保存到 `localStorage`。默认地址是 `https://demo.aiinstock.com`；如果只输入域名，Demo 会自动补充 `https://`，本地 `localhost` / `127.0.0.1` 地址则自动补充 `http://`。

## 安全边界

- 本仓库为了让任何人 clone 后可直接联调，**有意内置一组允许公开的 dev sandbox Key / Secret**；它们只代表 PartnerDemo，不得用于生产环境或真实合作方。
- 真实合作方拿到的 `apiSecret` 仍只能保存在合作方后端，不得提交到仓库、返回网页、写入 App 安装包或输出到日志。
- SSO Token 是一次性短期凭证，不应完整显示在调试面板。
- 不要复制本 Demo 的公开凭证作为正式接入配置；正式联调和生产凭证由 AiinStock 单独签发。

## 目录

```text
partner-aiin-demo/
├── server.js                 # 模拟合作方后端
├── public/
│   ├── index.html            # 分场景 Demo UI
│   ├── js/app.js             # 登录、Token 请求与场景交互
│   ├── css/styles.css        # 页面样式
│   └── sso-api-guide.md      # 可独立发送的核心接入说明
└── README.md
```
