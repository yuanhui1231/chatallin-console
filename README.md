# ChatAllIn Console

ChatAllIn 的独立管理台，使用 Gateway 登录和管理员权限管理模型路由。

本地开发需要 Node.js、npm 和已启动的 ChatAllIn Gateway。安装依赖后运行
`npm run dev`；测试和生产构建分别使用 `npm test` 和 `npm run build`。
生产环境应将管理台和 Gateway API 部署到同一可信源。

多 Key 管理连接已启用路由扩展的 Gateway；密钥由服务端加密保存，界面只显示掩码。
