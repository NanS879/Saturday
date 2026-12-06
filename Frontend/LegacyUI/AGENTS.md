# 星期六 · 前端协作说明

React + TypeScript + Vite + Tailwind CSS 前端，已导出到本机 Windows 开发工程。先读[根目录协作规则](../../AGENTS.md)、[项目概要](../../Docs/项目概要.md) 和[开发说明](../../Docs/开发说明.md)。

## Development Server

源码包含 Figma Make 的配置与开发辅助文件，但本机没有经过验证的常驻开发服务器。不要据此假定 `$PORT`、预览面板或热更新已可用。

- 开发服务是否运行应按实际进程和依赖状态检查，不自动启动或安装。
- 前端持有 `pnpm-lock.yaml`，`.mise.toml` 声明 pnpm 10.34.3、Node 24.22.1；安装策略与已验证的构建入口见开发说明，不生成 npm 锁文件。
- `.figma/make/site.json` 被 `vite.config.ts` 直接引用，保留该配置。前端构建产物会被复制到 Windows 运行模板，修改收到的预览程序不会同步回源码。

## Project Structure

This is the canonical project structure. Start with task-relevant files below. Only follow imports or inspect other files when required, when a documented path is missing, or when the repository contradicts this guide.

- `src/main.tsx` - React entrypoint; imports `src/index.css` and mounts `src/App.tsx` into the `#root` element
- `src/App.tsx` - Primary application component and the usual starting point for UI work
- `src/index.css` - Global CSS entrypoint and Tailwind CSS v4 import
- `index.html` - Vite HTML shell containing the `#root` element and loading `src/main.tsx`
- `package.json` - Project dependencies and the Vite build, development, preview, and formatting scripts
- `vite.config.ts` - Vite configuration with React, Tailwind CSS v4, and Figma Make plugins plus the `@` alias for `src`
- `.mise.toml` - Toolchain versions for Node.js and pnpm

## Dependencies

- Runtime: React 19 and React DOM 19
- Styling: Tailwind CSS v4 with the `@tailwindcss/vite` plugin
- Build tooling: Vite 8, TypeScript 5.7, and `@vitejs/plugin-react`
- Formatting: oxfmt

## Styling

This project uses **Tailwind CSS v4** through the `@tailwindcss/vite` plugin configured in `vite.config.ts`. `src/index.css` imports Tailwind with `@import 'tailwindcss';`. Use Tailwind utility classes directly in JSX and put global CSS or Tailwind v4 theme customization in `src/index.css`. This scaffold does not need a Tailwind config file or PostCSS config.

`src/main.tsx` imports `src/index.css`, so global font wiring belongs in `src/index.css`. Keep CSS `@import` statements first, then add any `@font-face` rules and font-family defaults there.
