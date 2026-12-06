# 开发与构建基础：修改与验证报告

日期：2026-11-13（北京时间）。本批仅处理 Windows 源码开发与构建，不实施后续产品路线。

## 结论

源码锁定安装、类型检查、前端构建、Windows 完整打包和临时数据启动已实际通过。最终开发基线为 **Node 24.22.1 x64、npm 11.13.0、pnpm 10.34.3**；Electron 仍为原来的 38.0.0，三份依赖锁文件均未改变。

本机系统 Node 24.16.0 保留。它与现有 ZIP 读取依赖组合出现过“解压未完成却返回 0”，所以最终使用本机另一份已安装的 Node 24.22.1 完成验证，没有替换系统工具。团队按开发说明切换到约定版本后再安装、构建。

## 修改内容

以下路径均相对工程根目录。

| 文件 | 修改用途 |
| --- | --- |
| .mise.toml、.node-version、Frontend/SaturdayUI/.mise.toml | 统一 Node 24.22.1 与 pnpm 10.34.3 |
| Frontend/SaturdayUI/package.json、.npmrc | 固定包管理器、Node 要求、类型检查和共用构建入口；不改业务依赖 |
| Frontend/SaturdayUI/scripts/build.mjs | 类型检查 → Vite → HTML 嵌入，CLI 通过 Node 调用，避免 shell 路径解析 |
| Frontend/SaturdayUI/scripts/embed-build.mjs | 使用 fileURLToPath，修正 Windows 盘符及中文、空格路径 |
| windows/package.json、.npmrc、tooling.cjs | npm 开发/检查命令、旧 Node 拦截；通过 Node + npm-cli.js 执行 npm 子进程 |
| windows/prepare.cjs | 共用资源准备，使用原运行锁文件 npm ci；替换旧 frontend，保留 OCR 数据和锁文件 |
| windows/build.cjs | 复用准备流程；校验实际产物；异步打包提前退出也返回非零 |
| windows/dev.cjs | 不生成完整发行目录的开发入口；支持跳过已完成的前端构建和安装 |
| windows/runtime-config.cjs | 首次读取前设置独立 userData/sessionData，拒绝相对目录或正常用户目录 |
| windows/main.cjs | 接入数据配置和明确启用的检查模式；页面加载失败返回非零。窗口关闭及业务处理保持原样 |
| windows/smoke-runtime.cjs、tools/check-startup.cjs | 临时数据启动检查、网络/权限和危险指令阻断、报告与截图；拒绝旧预览版作为检查目标 |
| windows/tools/check-paths.cjs、check-artifact.cjs | 临时路径构建/启动、旧产物清理、故意类型失败、最终资源及内容校验 |
| windows/tools/cache-electron.cjs | 可选官方下载缓存恢复；校验锁定版本 SHA256，失败不使用文件 |
| windows/tests/build.test.cjs | 9 项构建与隔离回归 |
| windows/app 内生成脚本、frontend | 由共用准备流程更新；清理 4 个原来混入的旧 JS/CSS 文件，不作为另一套源码维护 |
| README.md、Docs/开发说明.md、项目概要.md、前端 AGENTS.md、本报告 | 更新开发方式、实测记录和下一批交接 |

没有修改任务模型、保存机制、面板收起规则、默认位置、AI 行为、扫描算法、Mac 功能或整体视觉。

## 实际检查

本机 Windows x64，系统版本 10.0.26200。下表“通过”只覆盖该环境。

| 检查 | 实际结果与边界 |
| --- | --- |
| 修改前 Git 基线 | 新建本地仓库，基线 b2532c9；源码及文档原状已保存，无远端推送、无全局身份配置 |
| 前端安装 | 指定 pnpm 10.34.3，install --frozen-lockfile 通过；在最终 Node 下重跑，显示 Already up to date |
| Windows 依赖 | npm ci --no-audit --no-fund 通过，187 个包；Electron exe、path.txt、38.0.0 版本文件实际存在 |
| 运行生产依赖 | npm ci --omit=dev --no-audit --no-fund --ignore-scripts 通过，14 个包 |
| 类型检查及前端构建 | 通过；460 个模块。保留现有大于 500 kB 的 chunk 提示，未借机拆包或升级依赖 |
| 构建回归 | npm test：9 通过，0 失败、0 跳过；包括路径、坏输入、清旧文件、隔离、子进程失败、坏 SHA、旧模板拦截和未完成打包退出 |
| 普通路径 | 临时 ordinary 工程，连续两次真实前端构建和资源准备、实际隔离启动通过 |
| 中文与特殊路径 | 临时“中文 空格 ! &”工程，同样两次构建、准备、实际启动通过；依赖通过目录联接复用 |
| 不同工作目录 | 从临时父目录调用工程脚本，通过；不依赖终端当前在项目根目录 |
| 故意类型错误 | 两种临时路径各加入一个合成 TS2322 错误，准备过程明确失败、返回非零，没有进入应用 |
| Windows 完整打包 | 最终 Node 下实际执行两次，均生成 exe 及配套资源，并通过内容校验 |
| 重复完整打包 | 向 dist、运行模板 frontend、旧发行目录分别放入合成旧文件；重打包后三处全部清除 |
| 源码启动检查 | 全新临时目录；React 渲染、桥接、localStorage 通过，退出码 0 |
| 快速开发入口 | 实际运行 dev --skip-frontend --skip-install，以全新临时目录完成启动检查，退出码 0；未运行安装或完整打包 |
| 最终 exe 启动检查 | 两次构建后的 exe 均实际启动；最终版本用另一临时目录检查通过，未沿用第一次报告 |
| 旧 Node 拦截 | 系统 Node 24.16.0 调用工具检查，明确报版本错误、非零退出，不开始构建 |
| 保留资源 | 三份锁文件、OCR 数据、两份图标、Figma site.json、根 AGENTS.md 与修改前 Git 基线一致 |
| 原运行包与压缩包 | releases/preview 和 archives 共 348 个文件，与本轮保护快照逐一 SHA256 一致 |

启动检查均禁止任务修改、密钥读写、AI、扫描和录音指令；浏览会话拒绝权限申请和 HTTP/HTTPS/WebSocket，主进程 fetch 同样禁用。仅使用临时数据和合成错误输入，没有读取真实微信、正常待办或密钥，没有调用真实 AI 或麦克风。

## 遇到的失败及处理

1. 沙箱下 npm 官方域名解析失败：原始安装未通过；允许网络后重试。没有换未知镜像或关闭证书校验。
2. Electron 官方文件单连接下载慢：通过同一官方发布地址下载并合并，核对 SHA256 后写入官方缓存。校验值为 950591d9f3f97700973d5b594ae3833728192b9efd32b94be4d44ca0ef435e40。
3. Node 24.16.0 安装/打包提前结束：最初命令返回 0，但 Electron 解压及 exe 均不完整，**该轮判为失败**。使用已有 Node 24.22.1 读取同一包的全部 73 个条目、重新安装及完整打包后通过。新增版本限制、beforeExit 未完成检测和最终文件校验，避免再把这种情况误报成功。
4. Vite 大 chunk、旧依赖弃用提示仍保留：本批不升级或重构业务依赖。

检索并核对了 [yauzl 上游同类故障](https://github.com/thejoshwolfe/yauzl/issues/177)，并阅读本机锁定的 yauzl 2.10.0（MIT）、extract-zip 2.0.1（BSD-2-Clause）及 Electron 安装、打包源码。仅参考故障信息，没有复制第三方实现或增加依赖。本轮选择 24.22.1 的依据是本机实测；[Node 官方校验清单](https://nodejs.org/dist/v24.22.1/SHASUMS256.txt)也确认有该 Windows x64 发行文件。没有据此宣称其他 Node 版本均已测试。

## 产物与证据

- 完整发行目录：outputs/星期六-Windows-x64/星期六-win32-x64。
- 程序：该目录的 星期六.exe；需要连同旁边所有资源一起分发。
- 本轮最终发行目录：345 个文件，合计 432,544,888 字节；不是安装器。
- 启动报告及截图：outputs/build-validation 下的 source、dev、packaged、path-ordinary、path-unicode。
- 启动报告显示 Electron 38.0.0、其内部 Node 22.18.0，rootChildren 非零、bridge/storage 为 true。内部 Node 与构建工具 Node 是两回事。
- 截图已查看：现有左上工具栏、右下桌宠和输入区能渲染；透明窗口截图在部分查看器中呈黑底。这不是整体 UI 或交互验收。
- 本机开发默认数据：outputs/dev-data；本轮自动检查实际用系统临时目录。具体位置由报告记录，不打包或提交用户会话数据。
- 修改后本地提交使用本报告内容作为记录，可用 git log -2 查看修改前后两次版本；未推送远端。

## 未验证与下一批交接

未验证其他组员电脑、其他 Windows 版本、ARM64、多显示器、缩放、公司代理、离线新电脑安装，以及真实 AI、聊天扫描、麦克风、任务重启一致性和完整界面操作。macOS 本轮未改、未测。

下一批先处理面板生命周期和默认布局：浏览面板只在真正点击外部时收起，设置/编辑面板保持打开；保护核对卡草稿；让工具栏和桌宠默认同侧相邻，并保存各自位置。随后再按单独任务推进数据确认与项目闭环，不在本批扩展。

预期结果：开发者先切到约定 Node，按开发说明安装后，可用 dev 启动现有程序且数据独立；检查命令会显示 PASS 或明确的错误，完整打包会生成含 exe 和配套资源的目录。窗口消失等交互问题仍需第二批修复。
