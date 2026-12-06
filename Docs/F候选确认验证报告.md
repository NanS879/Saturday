# F：AI与核对确认验证报告

日期：2026-11-17（北京时间）。接手基线32b730a，工作区干净。只实施F，不实施G～K/PPT/复杂排期，不修改扫描识别算法、业务依赖和锁文件，不操作正常用户数据。E原交接包保持原样。

## 入口盘点与处理

| 入口 | 本轮处理 |
|---|---|
| CompactCompanion AI add_tasks | 移除直接add，转stage→candidateEnqueue→统一核对 |
| revise_tasks | 只产生单独修改建议，依据明确提示原草稿保留；不自动覆盖。发送时附当前待核对内容。用户需选择采用的候选并忽略不采用的原建议 |
| plan | 仅显示回复/已有任务建议，不新增、重排、完成、删除或写日历 |
| 关键词规则回退 | 删除原日期/关键词回退新增路径；闲聊/假设/问题不自动保存；结构化候选仍需确认 |
| 启动旧AI队列 saturday-review-queue-v1 | 幂等导入候选，成功后清原页面队列；失败保留原队列，不写正式任务 |
| 聊天 saturday-chat-review | 原扫描输出及App的日期解析仍作为候选依据，转入统一服务；不直接写任务。源项目/聊天/疑点原文保存在original |
| 畅课结果/旧课程核对队列 | 复用同一候选核对页面，可修改/忽略/选项目，不猜提交状态；新建项目转E入口，再回核对页选择 |
| 截图OCR | 原入口把文字送入输入框，仍由用户主动发送；AI结果同上 |
| 手动新增、项目内新增、任务编辑/完成 | 保留原明确保存操作，不增加二次确认；仍使用taskService |
| 主进程旧addTask/updateTask等动作 | 已拒绝旧接口，本轮继续拒绝；未新增绕过服务的任务写入 |

候选UI为CandidatePanel；原CourseReviewCard不再被App渲染，历史组件未作为第二套业务入口。左下“核对候选”可重新打开，关闭不是确认/忽略。日期不明确可留空；估时标为建议，原始信息中的提交状态需人工核对，用户决定不加入可忽略。选择存在的项目才允许确认，引用失败保留草稿。

## 存储与追溯

- 当前容器version:3，含legacyMigrated/revision/projects/tasks/candidates，仍在同一tasks.json中。旧数组、D v1、E v2、旧备份可读取/备份升级；原项目/任务/完成/归属保留。旧程序不能直接写v3，回退用独立目录与对应备份。
- 新动作candidateEnqueue、candidateUpdate、candidateConfirm、candidateIgnore共用原请求通道/requestId/写入队列/互斥/备份/原子替换。快照增加candidates，正式任务仍是同一tasks集合，不新增正式localStorage。
- 候选含稳定id、稳定taskId、source、original、draft、status、audit。audit记录接收、每次有效编辑、确认/忽略时刻与草稿；原始依据不被用户编辑覆盖。未知日期不补时间事实，AI建议估时不是实际用时。
- 确认在一次保存中同时写正式任务与confirmed状态。重复点击/重试同一候选不会新增第二条；确认后即使任务被删除，原确认标记仍保留，重放旧队列不会重新创建。
- 丢回执时前端保留该候选的核对状态供重试；服务端确认结果已保存，重试只返回已有结果。重启则按已保存状态恢复，不重复确认。
- 未确认时tasks/projects不变；为了可恢复草稿，candidates/revision会写入同一JSON文件。文件修改时间变化不代表任务已正式入库。本轮没有另建独立候选文件，因此并非保证“整个tasks.json字节不变”。

## DeepSeek核对

参考2026-11-17官方文档：[Chat Completions](https://api-docs.deepseek.com/api/create-chat-completion/)、[JSON Output](https://api-docs.deepseek.com/guides/json_mode/)、[错误码](https://api-docs.deepseek.com/quick_start/error_codes/)。JSON模式设置json_object、提示词包含JSON及示例，并对空白、截断、无效JSON/字段进行代码拒绝；不把JSON合法视为业务合法。

ai-service.cjs收拢请求/模型参数/解析/错误。设置当前支持deepseek-flash及deepseek-v4-pro，所选名称原样发送，未知模型明确报错，不自动映射。intent、标题/日期/估时/节奏、项目和suggestedTaskId校验后也只作为建议；无密钥、401/402/429/服务错误、断网、空回复、截断和解析失败都反馈，单次请求不自动循环重试。取消使用AbortController，旧ID回复不会重新进入队列；55秒超时配置保留。连接设置的模型列表检查是已有主动操作，不代表真实模型效果已验证。

## 实际验证

环境：本机Windows x64、Node24.22.1、npm11.13.0、Electron38.0.0；沿用本机150%系统缩放。全部写入专项在带随机标记/凭证的临时目录，假模型仅在测试入口，网络/权限保护继续开启，没有读取个人密钥、存档或聊天，没有真实AI、扫描、畅课、麦克风调用。

| 项目 | 结果 |
|---|---|
| 单元 | 37/37通过：原31项+F6项，包含候选幂等/事务/恢复、旧档、故障、模型参数、HTTP/空JSON/字段/未知引用、网络和超时/取消信号 |
| F专项 | check:f，两次Electron进程；合成聊天同名候选、改稿/选项目、关闭重开、失败/丢回执重试、忽略、AI仅候选、提问/假设/计划、取消迟到回复、修改建议不覆盖及旧队列恢复 |
| E专项 | check:projects通过；项目创建/编辑/同名任务/归属/重启及错误保留 |
| D专项 | check:tasks通过；回执/完整字段/同名独立/故障/恢复/空列表重启。旧AI直接新增测试按F规则改为候选与明确确认，假AI验证移至F专项 |
| 2A | 14组通过；核对草稿测试改为只读合成快照，不能为面板测试放开正式写入 |
| C | check:layout两次进程通过，默认布局/常显/记录方向/草稿和位置恢复 |
| 类型/构建 | Windows完整构建内实际执行TypeScript --noEmit和Vite；多次构建清理旧前端。最终以最后一次构建产物为准，运行模板由prepare刷新 |
| 产物/启动 | check:artifact、最终exe的只读check:startup通过；未生成个人密钥/正式任务，拒绝真实服务和写入 |
| UI截图 | outputs/f-validation/review.png已人工查看；关闭按钮初版被叠层挡住，修正后复验可见，表单和确认按钮完整显示 |

原始记录：outputs/f-validation/report.json、outputs/project-validation/report.json、outputs/task-validation/report.json、outputs/panel-validation、outputs/layout-validation、outputs/build-validation/packaged。注入的IPC丢回执报错是预期故障，不是实际服务调用失败。

## 未验证与边界

- 真实DeepSeek可用模型/权限/余额/网络、返回效果及长请求实际超时没有调用；仅假响应与Abort信号模拟，不冒充真实通过。
- 其他电脑/Windows版本、其他系统DPI、多显示器、原生日期选择器桌面点击与穿透、真实聊天/畅课、真实麦克风未实测。本轮2A/C使用合成事件和页面缩放，不是新增原生点击验收。
- 文件故障为模拟，未实测断电、磁盘满、ACL/杀毒锁文件等硬件/系统场景；未用个人旧档迁移。
- 修改建议作为独立提案，不自动替换旧候选；需要用户决定采用哪一项。复杂语义合并/排期仍不在本轮。
- 独立日历事件、聊天历史、偏好与计时仍不迁移。原有解析/识别算法未调整，不宣称日期推断或采集准确率已改善。
- 待确认候选和审计存储会改变容器文件，但不会改变正式tasks/projects；这是为同次确认一致性采用的一文件方案。

## 演示与交付

开发入口windows目录npm run dev，默认outputs/dev-data，继续保护正常用户目录。纯离线自动演示运行npm run check:f，不需要个人密钥。实际用户流程：E入口新建项目→用户主动发送要求或已有扫描结果→左下核对候选→查看来源/不确定项并修改→选择项目→确认加入。关闭重开与重启仍可核对；确认后相同任务ID出现在项目/今日待办或按日期显示的日历中。手动新增保持原确认即可。

最终程序：outputs/星期六-Windows-x64/星期六-win32-x64/星期六.exe；分发保留整个目录。保存本地Git版本，不推远端。下一批G仅在单独授权后做要求收集；H～K及PPT未实施。
