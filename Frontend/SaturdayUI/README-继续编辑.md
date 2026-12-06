# 星期六整合版前端

本目录是整合后的唯一产品前端。请先阅读工程根目录 README.md 和 Docs/整合架构.md。

使用 Node 24.22.1+ x64（24.x）与 pnpm 10.34.3，保留 pnpm-lock.yaml，不在本目录生成 npm 锁。

工程根目录 `npm run dev` 会构建界面并在 Electron 中打开，正式业务通过 preload / IPC 连接主进程。单独运行 `pnpm dev` 仅供视觉开发，不连接本机存储、AI、采集或语音；保存提示会说明需要桌面入口。

所有正式数据接入 src/services/workspace.ts。项目任务不可另存 localStorage；项目资料与未提交输入经 v9 正式存档保存。运行产物为标准 Vite 模块目录，PDF.js 按需加载，Electron 不执行 eval。
