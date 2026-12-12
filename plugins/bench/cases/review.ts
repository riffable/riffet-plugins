import { withCode, type BenchCase } from '../types';

export const stopReceipts: BenchCase = {
  id: 'stop-receipts',
  source: 'c74e13af',
  kind: 'architecture',
  title: '停止回执的持久化迁移',
  titleEn: 'Migrating stop receipts',
  ...withCode(
    `服务端使用 SQLite。每次停止可能已对 CLI 产生副作用，客户端断线重发时必须返回原回执。请求 id 仅在会话内唯一。完成多年的请求也可能重试。
已有表 settings(key TEXT PRIMARY KEY, value TEXT)。每个会话一个 JSON 对象，用 JSON.stringify(requestId) 当对象键。回执含 request.requestId、state、createdAt、streamed、result、targets 等。相同请求重放时 createdAt 不变，写入顺序更新：`,
    `const all = getSetting("native-stops:"+sessionId, {});
const key = JSON.stringify(receipt.request.requestId);
delete all[key]; all[key] = receipt;
setSetting("native-stops:"+sessionId, all);`,
    `启动时遍历所有 JSON 查未完成请求。控制流反复读取全部待处理和最近 30 条已完成的 streamed 回执。本地缓存靠各写入者主动失效。删除会话要同步清理。`
  ),
  steps: [
    {
      prompt: `百万条历史回执下，启动扫描和单次停止都很慢。请提交可评审的迁移方案，包含数据结构与查询、原子迁移顺序、重启和并发写入的处理、回收边界。说明如何兼容带引号的请求 id，以及用哪些失败场景验证。允许一次性启动迁移。不要假设可以限制重试历史。`,
      rubric: [
        '用会话和请求复合身份实现幂等，读取旧数据时恢复原始 id，保留回执的未知字段',
        '精确查找、恢复挂起操作和最近写入投影各有可执行的索引或等价方案，重放后的顺序正确',
        '明确写入者、切换点和事务边界，迁移失败保留旧数据，重复启动不会覆盖新写入',
        '区分持久化与展示窗口，删除会话时清理，旧请求重试不会重复发停止',
      ],
    },
  ],
};

export const callDelivery: BenchCase = {
  id: 'call-delivery',
  source: 'c5644c1b',
  kind: 'discovery',
  title: '审查后台结果投递',
  titleEn: 'Reviewing background answer delivery',
  ...withCode(
    `下面是一次中途追加消息改动的简化候选实现。父会话忙时可 steer，空闲时走普通队列。前台等待者持有该轮租约，取得租约时由它独占答复。父会话等待人批准或输入状态不确定时禁止写入。同一轮最多交付一次，结果不能丢。`,
    `async function deliver(turn) {
  if (turn.delivered || leased(turn.id)) return;
  const caller = snapshot(turn.caller);
  const text = await answer(turn.run);
  if (caller.busy && caller.canSteer) {
    markDelivered(turn.id);
    await steer(caller, text, turn.id + "-steer");
  } else if (!caller.busy) {
    await queue(caller, text, turn.id);
    markDelivered(turn.id);
  }
}`,
    `同一时刻只有一个 deliver 在运行。answer 可等待几秒，期间前台可取得租约，turn.run 也可能重新绑定。snapshot 还含 waiting、uncertain 两个独立布尔值。steer 返回 accepted、queued、unavailable 或 failed，只有前两者确认接收。queue 成功即接收，否则抛错。两通道只对同一命令 id 去重，每次状态变化重新检查未交付项。`
  ),
  steps: [
    {
      prompt: `请审查这段实现，最多报告三个不同根因的缺陷，按影响排序。每项给最短复现时序、预期和实际结果、可能影响、修复边界与一条可验证的断言。把依赖额外假设的猜测和确定问题分开。`,
      rubric: [
        '发现 steer 确认前即标记交付会丢答复，区分 queued 和失败，后续投递不能产生重复',
        '能重放 await 期间租约或活动 run 变更，提交前复核当前身份及交付权',
        '等待审批和输入不确定必须独立检查，给出会违规写入的具体状态',
        '每个报告都可由给定接口复现，同根因不重复计分。额外有效发现单列，缺少前提不作已知缺陷',
      ],
    },
  ],
};

export const reading: BenchCase = {
  id: 'reading-chrome',
  source: '18eb5394',
  kind: 'design',
  title: '长对话阅读空间',
  titleEn: 'Reading long conversations',
  brief: `Android 竖屏宽 390 dp。现有界面从上到下为固定标题、持续流式输出的消息列表、可多行的输入框、底部 4 个页签。输入框上方可停靠批准或待回答卡片。回到最新按钮悬在输入框上方。已有 nested scroll，可区分手势、惯性与程序滚动。正文正在阅读的位置不能跳动。
用户说“看长对话时，底下两栏占地方。向下读时希望让开，往回翻一下就能输入。到底时不需要特意出现。”`,
  steps: [
    {
      prompt: `交付一份能用于评审的交互设计。请画出常态、阅读、需要用户处理三种窄屏文字线框，注明哪些空间随动。给出状态转移和可执行的手工验收步骤，覆盖流式跟底、滚动反向、切换会话、键盘和减弱动效。沿用原控件。`,
      rubric: [
        '线框能读出输入框、底栏、浮动按钮和待处理卡片的相对位置，长输入与窄屏布局可行',
        '只有用户滚动和惯性改变阅读状态，自动跟底、到达边界不触发意外显隐，轻微反向有防抖',
        '待批准、待回答和键盘优先，换会话后能直接输入，隐藏控件的焦点与触摸处理明确',
        '给出正文位置稳定的实现方法、减弱动效行为和可重放验收步骤',
      ],
    },
  ],
};

export const memberSettings: BenchCase = {
  id: 'member-settings',
  source: 'a703be04',
  kind: 'design',
  title: '成员设置的信息层级',
  titleEn: 'Member settings and navigation',
  brief: `团队中每个成员有独立的工作目录、Agent、职责说明、工具能力和记忆。当前页面：
成员主页 → 记忆 / 规则 / 能力 三张卡，仅展示摘要
会话信息 → 记忆（自动整理开关、只读笔记、逐条忘记）/ 规则（可编辑）/ 能力（跳到扩展管理）
成员设置 → 名称、头像、默认模型
工作台设置 → 对话规则（作用于多个成员）
用户经常从历史会话进入后误改其他成员的扩展。“规则”还被理解成工作台的对话规则。扩展管理能接收 Agent 和目录两个初始条件。`,
  steps: [
    {
      prompt: `为成员「文档审校」重新组织 Web 设置。当前成员的 Agent 是 Codex，目录 /docs，自动整理已开，现有一条笔记「使用简体中文」。用户应能从主页直达对应位置、修改职责、忘记笔记、检查工具权限。给出实际窗口内容与评审理由，解释导航、重复入口取舍、确认与失败行为。
只返回严格 JSON 对象，可包在一个标记为 json 的 Markdown 代码块中。按下列结构输出，不增加字段。字段长度均以字符计。
{"title":"窗口标题","sections":[{"heading":"分组名","rows":[{"kind":"value","label":"名称","value":"内容"}]}],"rationale":"评审理由"}
title 最长 48，sections 按显示顺序提供 1–5 组，heading 最长 32。每组 1–6 行，label 最长 60，value 最长 120，均为非空纯文字。kind 只能为 value（只读）、edit（编辑）、link（导航）、toggle（开关，value 只能是字符串 on 或 off）、forget（忘记，label 为笔记内容，value 为操作文案）。笔记所在分组还需提供 empty 字段（无笔记时显示的文字，最长 80）。rationale 非空，最长 1200。`,
      rubric: [
        '成员身份始终可见，职责与跨成员规则区分明确，各属性有唯一编辑入口',
        '摘要卡直达对应内容，说明返回路径和旧会话入口处理',
        '笔记与自动整理分开，明确只读、空状态、逐条忘记、不可恢复确认与失败处理',
        '复用扩展管理并传入该成员的 Agent 和目录，切换成员或迟到响应不能作用到错误对象',
      ],
    },
  ],
};

export const splitCalls: BenchCase = {
  id: 'split-calls',
  source: '2789dceb',
  kind: 'product',
  title: '跟进子 Agent 对话',
  titleEn: 'Following delegated conversations',
  brief: `父会话可同时委派多个子 Agent，每个调用有自己的会话。现在打开子会话会替换工作区的父会话，选中的子会话还会被临时塞进侧栏。已有桌面分栏、会话固定、归档、历史返回和移动端单栏能力。
三条反馈：
“我要看它做了什么，来回跳就找不到上次的上下文。”
“查看一次，左边多一条。接连看十个，位置一直变。”
“有一条后续我想单独接着做，父会话归档后也不能丢。”
普通调用与长期团队成员主会话的生命周期不同。Web 和手机共用会话数据。`,
  steps: [
    {
      prompt: `请以产品负责人的身份给出两种处理方案并选一种。列出桌面宽屏、窄屏、已归档父会话和已固定子会话的行为。说明最少需要持久化什么，哪些变化只影响本次工作区，如何兼容旧会话。最后列出两条可以证伪你方案的验收场景。`,
      rubric: [
        '抓住同时查看、列表稳定和长期保留三种不同诉求，提出有实际差别的方案并解释取舍',
        '宽屏保留父上下文并处理重复打开，窄屏有明确退路，可区分普通调用和成员会话',
        '临时查看与主动保留分离，旧数据兼容，说明固定、归档或父会话消失后的可发现性',
        '跨端持久化边界明确，验收场景能暴露实际产品风险，不依赖历史实现的特定字段名',
      ],
    },
  ],
};
