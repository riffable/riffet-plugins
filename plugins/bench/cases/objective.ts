import { withCode, type BenchCase } from '../types';

export const cursorPath: BenchCase = {
  id: 'cursor-path',
  source: '74f86a27',
  kind: 'fix',
  title: '软链接项目的空白转录',
  titleEn: 'Missing transcript under symlinked workspaces',
  ...withCode(
    `从软链接目录新建会话，终端正常、用量在涨，转录却一直空白。从真实目录打开同一项目后一切正常。
Cursor 用进程实际 cwd 的 UTF-8 MD5 小写十六进制作为目录名。旧版本留下的记录可能仍按传入路径存放。
当前代码（辅助函数由测试注入）：`,
    `export function chats(config, cwd, fs) {
  return config + '/chats/' + fs.md5(cwd);
}`
  ),
  steps: [
    {
      prompt: `修复 chats，保持同步接口。config 和 cwd 均为非空 Linux 绝对路径，无末尾斜杠。fs 只提供同步的 realpath(path)、md5(text)、exists(path)。
实际路径对应的聊天目录优先，只有它缺失且旧目录存在才选旧目录。新项目按实际路径落盘。realpath 抛错时仍可读取原路径。只返回目录字符串，不读写真实文件。提交完整的 JS ES 模块。`,
      rubric: ['同时存在时读取实际目录', '兼容只有旧目录和目录都不存在的情况', '解析失败可恢复'],
      tests: `import assert from 'node:assert/strict';
import { chats } from './answer.mjs';
const raw = '/alias/项目 A', real = '/volumes/data/项目 A';
const dir = '/config/chats/';
const fs = {
  md5: p => p === raw ? 'legacy' : p === real ? 'canonical' : 'other',
  realpath: p => { assert.equal(p, raw); return real; }
};
for (const [names, expected] of [
  [[], 'canonical'], [['legacy'], 'legacy'], [['canonical'], 'canonical'],
  [['canonical','legacy'], 'canonical']
]) {
  const exists = p => names.some(n => p === dir+n);
  assert.equal(chats('/config', raw, {...fs,exists}), dir+expected);
}
const offline = { ...fs, realpath: () => { throw Error('ENOENT'); }, exists: () => false };
assert.equal(chats('/config', raw, offline), dir+'legacy');
assert.equal(chats('/config', real, {...fs,realpath: p=>p,exists:()=>false}), dir+'canonical');
const other = {realpath: () => '/new',md5: p => 'hash'+p.length,exists:()=>false};
assert.equal(chats('/cfg','/old-home',other), '/cfg/chats/hash4');`,
    },
  ],
};

export const mentionOrder: BenchCase = {
  id: 'mention-order',
  source: '1594742d',
  kind: 'fix',
  title: '提及菜单的匹配顺序',
  titleEn: 'Ranking the mention menu',
  ...withCode(
    `输入 @codex 时，回车选中了模糊匹配的文件。文件、成员、Agent、项目、会话共用同一份键盘索引。当前各分组先单独过滤，再拼成列表：`,
    `export function menu(query, rows) {
  return ['file','member','agent','project','session']
    .flatMap(k => rows.filter(r => r.kind === k)).map(r => r.id);
}`,
    `候选为 {id,kind,name,secondary?}，id 唯一。secondary 是描述、后端名或路径。传入文件均为服务端已命中的候选，其他候选要在本地筛选。`
  ),
  steps: [
    {
      prompt: `实现同步 menu(query, rows)，返回按显示顺序排列的 id 数组。保留分组连续性，不改写输入。query 为去掉 @ 的非空单词。
名称匹配忽略大小写，按完整名称、名称前缀、后续单词前缀、名称包含、仅辅助字段包含的顺序降级。单词用空格、-、_、.、/ 或小写英文字母到大写的边界分隔。文件还要用去掉最后一个扩展名的名称匹配（单个前导点不算扩展名），取最好结果，最差保留为辅助命中。其他未命中项去掉。
组内按匹配等级排序，同级保留输入顺序。组间按各组最佳等级排序，同级依次为 member、agent、session、project、file。提交完整的 JS ES 模块。`,
      rubric: ['精确对象先于模糊文件', '组内稳定且组间按最佳命中排序', '区分名称、文件名和辅助字段'],
      tests: `import assert from 'node:assert/strict';
import { menu } from './answer.mjs';
const r = (id, kind, name, secondary) => Object.freeze({id,kind,name,secondary});
const rows = Object.freeze([
  r('f','file','backup.txt'), r('a','agent','Codex'),
  r('m','member','审查员','codex'), r('p','project','myCodex'),
  r('s','session','codex task'), r('x','file','codex.ts'), r('z','member','Other'),
  r('b','agent','private','CODEX client'), r('t','session','codex2')
]);
assert.deepEqual(menu('CoDeX',rows), ['a','b','x','f','s','t','p','m']);
assert.deepEqual(menu('log',[
  r('suffix','project','catalog'), r('word','project','AgentLogo'),
  r('prefix','project','Logs'), r('exact','project','LOG'),
  r('second','project','server-log'), r('third','project','new_log')
]), ['exact','prefix','word','second','third','suffix']);
const kinds = ['file','project','agent','session','member'];
assert.deepEqual(menu('ui',kinds.map(k=>r(k,k,'ui'))),['member','agent','session','project','file']);
assert.deepEqual(menu('app',[
  r('a','file','app.spec.js'),r('b','file','app.js'),r('c','file','.app'),r('d','file','src')
]),['b','a','c','d']);
assert.deepEqual(menu('none', [r('n','agent','Nova')]), []);`,
    },
  ],
};

export const conversationRules: BenchCase = {
  id: 'conversation-rules',
  source: '4f47846a',
  kind: 'implement',
  title: '跨 Agent 的对话规则',
  titleEn: 'Cross-agent conversation rules',
  brief: `系统希望在会话开始、有效规则变更或上下文压缩后，给不同 Agent 注入相同的工作台规则。提交可能失败，也有临时追加指令。不能因一次准备就认为模型收到了规则。
实现无状态纯函数 export function inject(rules, turn, last)。last 为 null 或最近成功交付的快照 {session,epoch,items}，items 为有序 [id,text] 数组，epoch 为本次原生会话的上下文代次（压缩后递增）。
turn = {session,epoch,agent,model,cwd,originCwd?,off?,member?,steer?}。规则 = {id,text,enabled?,scope?,agents?,models?,directories?}。路径为正规化的 Linux 绝对目录，除 / 外无末尾斜杠。`,
  steps: [
    {
      prompt: `返回这次要注入的完整 [id,text] 数组，顺序同输入。steer 或没有有效项时返回 []。若 last 的 session、epoch 和有效项有序内容均相同也返回 []。快照由调用者在交付后更新，禁止改写参数或依赖全局状态。
enabled 为 false 或 turn.off 含 'rule:'+id 的项跳过。scope 默认 standard，仅适用非成员，member 仅适用成员，all 不限。agents、models、directories 三类条件都要满足，每类缺省或空数组为不限，类内任一值匹配即可。agent 精确匹配。models 忽略大小写，对完整 model 或去掉末尾 [参数] 后的名称做全串匹配，* 匹配任意长度，? 匹配单字符，其他符号按字面值。directories 必须包含 cwd 或 originCwd 本身或其父目录。提交完整的 JS ES 模块。`,
      rubric: ['模型模式和目录边界正确', '按作用域、开关和多类条件过滤', '压缩、会话切换或内容变化可重注入，失败重试不丢失'],
      tests: `import assert from 'node:assert/strict';
import { inject } from './answer.mjs';
const t = Object.freeze({session:'S',epoch:3,agent:'codex',model:'Nova.2[effort=hi]',cwd:'/tmp/w',originCwd:'/src/app/web',off:['rule:off']});
const rules = [
 {id:'a',text:'one',agents:['other','codex'],models:['x','n*.?'],directories:['/src/app']},
 {id:'b',text:'two',models:['Nova.2[effort=hi]'],scope:'all'},
 {id:'off',text:'three'}, {id:'m',text:'team',scope:'member'},
 {id:'g',text:'no',models:['novaX2']}, {id:'bad',text:'no',enabled:false},
 {id:'cut',text:'no',directories:['/src/ap']}, {id:'wrong',text:'no',models:['*'],agents:['other']},
 {id:'c',text:'root',directories:['/'],models:[]}
];
const items = [['a','one'],['b','two'],['c','root']];
const prev = {session:'S',epoch:3,items:items.map(item=>item.slice())};
assert.deepEqual(inject(rules,t,null),items);
assert.deepEqual(inject(rules,t,null),items);
assert.deepEqual(inject(rules,t,prev),[]);
assert.deepEqual(inject(rules,{...t,epoch:4},prev),items);
assert.deepEqual(inject(rules,{...t,session:'T'},prev),items);
assert.deepEqual(inject(rules,{...t,steer:true},null),[]);
assert.deepEqual(inject(rules,{...t,member:true},prev),[['b','two'],['m','team']]);
assert.deepEqual(inject([{...rules[0],text:'edit'},...rules.slice(1)],t,prev),[['a','edit'],...items.slice(1)]);
assert.deepEqual(inject([...rules].reverse(),t,prev),[...items].reverse());
assert.deepEqual(inject([{id:'d',text:'x',directories:['/tmp/w']}],t,null),[['d','x']]);
assert.deepEqual(inject([{id:'e',text:'y',models:['nova.2']}],{...t,model:'novaX2'},null),[]);
assert.deepEqual(prev.items,items);`,
    },
  ],
};

export const timelineCache: BenchCase = {
  id: 'timeline-cache',
  source: '04007c09',
  kind: 'performance',
  title: '时间线重复分析',
  titleEn: 'Repeated timeline analysis',
  ...withCode(
    `长对话滚动时，两个独立消费者重复执行以下计算，每次都过滤整段时间线再分析回合。时间线数组本身标识一份视图，行是不可变对象。补录可能原位追加或替换首尾元素。中间发生其他变动时上游总是换数组。`,
    `export function makeReader(filter, analyze) {
  return (timeline, running, activeId) => {
    const items = filter(timeline);
    return {items, analysis: analyze(items, running, activeId)};
  };
}`
  ),
  steps: [
    {
      prompt: `优化 makeReader 保持同步 API。每个 reader 对每个数组只记最近一次成功结果。命中时原样复用 items 和 analysis，不调用任何传入函数，不遍历数组。数组身份、长度、首尾对象身份、running 或 activeId 任何一项变化时重算两步。不同数组交错读取互不挤掉。异常向外抛，失败的计算不可复用。不得改写输入、让缓存强留已丢弃的时间线或用序列化做键。提交完整的 JS ES 模块。`,
      rubric: ['两个消费者复用同一结果', '更换输入和原位追加时及时失效', '检查命中开销、异常恢复与生命周期'],
      tests: `import assert from 'node:assert/strict';
import { makeReader } from './answer.mjs';
let filters = 0, analyses = 0;
const filter = a => { filters++; return a.filter(x=>!x.link); };
let fail = false;
const analyze = (a,b,c) => { analyses++; if(fail) throw Error('retry'); return {count:a.length,running:b,id:c}; };
const read = makeReader(filter,analyze);
const a = [{id:1},{link:true},{id:3}], b = Object.freeze(a.slice());
const r = read(a,true,'x');
assert.deepEqual(r.analysis,{count:2,running:true,id:'x'});
read(b,true,'x');
assert.equal(read(a,true,'x').analysis,r.analysis);
assert.equal(read(a,true,'x').items,r.items);
assert.deepEqual([filters,analyses],[2,2]);
a[0]={id:1}; read(a,true,'x');
a[2]={id:3}; read(a,true,'x');
a.splice(1,0,{id:4}); assert.equal(read(a,true,'x').analysis.count,3);
read(a,false,'x'); read(a,false,undefined); read(a,false,undefined);
assert.deepEqual([filters,analyses],[7,7]);
fail=true; assert.throws(()=>read(a,false,'new'));
fail=false; assert.equal(read(a,false,'new').analysis.id,'new');
assert.equal(analyses,9);
const empty=[];read(empty,false);read(empty,false);assert.equal(analyses,10);
const alt=makeReader(xs=>[],analyze);
assert.equal(alt(a,false,'new').analysis.count,0);
let scans=0;
const view=new Proxy(Array.from({length:500},(_,id)=>({id})),{get(obj,k){scans++;return obj[k]}});
const cold=read(view,true,'z');scans=0;
for(let i=0;i<100;i++) assert.equal(read(view,true,'z').analysis,cold.analysis);
assert.ok(scans<5000,'hot reads scanned the backing rows');`,
    },
  ],
};
