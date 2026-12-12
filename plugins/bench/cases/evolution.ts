import type { BenchCase } from '../types';

const prelude = `import assert from 'node:assert/strict';
import { replay } from './answer.mjs';
`;

// Chronological scenarios abstracted from 8bffe884, 252bd4f4, fdbebc1d and c2f1b870.
// New constraints appear in the corresponding step only. Earlier acceptance scripts still apply.
export const dispatchHistory: BenchCase = {
  id: 'dispatch-history',
  source: '8bffe884',
  kind: 'evolve',
  title: '消息停止与队列恢复',
  titleEn: 'Stopping and resuming a message queue',
  brief: `为一个会话编写确定性回放器 export function replay(events)。每次从空状态开始，按输入顺序处理数组形式的事件，所有 id 是非空字符串，保留原样。不要改写输入。
返回 {writes,states}，writes 为按发生顺序实际写入的命令 id 数组，states 为以命令 id 为键、值为最终状态字符串的普通对象。只返回这两个字段。忽略未知事件和非法重复事件。每轮提交完整的 JS ES 模块，保留此前要求。`,
  steps: [
    {
      prompt: `第 1 轮。运行中追加的一条消息未被接收，已改为普通排队消息。上一轮的结束通知却携带了这条消息的命令 id，导致未写入的消息被提前结算。
支持 ['enqueue',id] 首次把命令放入 FIFO 并记为 queued。['pump'] 在无阻塞时只取出并写入一条，记为 sent，加入 writes。['end',id] 只能结束已经写入的命令，将其记为 done。sent 阻塞队列。只有 pump 能触发写入，同一个 id 终身只写一次。`,
      rubric: ['未写出的消息不会被提前结算', '重复追加和重复结束保持幂等', '仅显式调度按顺序写入'],
      tests:
        prelude +
        `const start = [['enqueue','a'],['pump'],['enqueue','b'],['end','b'],['pump']];
assert.deepEqual(replay(start),{writes:['a'],states:{a:'sent',b:'queued'}});
const next = [...start,['end','a'],['enqueue','a'],['enqueue','c'],['enqueue','b'],['pump'],['pump']];
assert.deepEqual(replay(next),{writes:['a','b'],states:{a:'done',b:'sent',c:'queued'}});
assert.deepEqual(replay([...next,['end','a'],['end','b'],['pump']]),{writes:['a','b','c'],states:{a:'done',b:'done',c:'sent'}});
assert.deepEqual(replay([['pump'],['end','other']]),{writes:[],states:{}});
assert.deepEqual(replay([['enqueue','constructor'],['pump']]),{writes:['constructor'],states:{constructor:'sent'}});`,
    },
    {
      prompt: `第 2 轮。CLI 可能在被推断结束后重新报告任务仍在运行，且不再发消息回显。
新增 ['guess',id] 令 sent 或 observed 进入 guessed，暂时解除阻塞。['running',id] 使 sent 或 guessed 进入 observed，即使没有回显。['echo',id] 只让 sent 进入 observed。['idle',id] 只会结束 observed，进入 done。end 对 sent、observed、guessed 都有效。observed 也阻塞，可能同时有多个阻塞者。done 不能重新打开。`,
      rubric: ['重新运行无需等待回显', '空闲信号不能结算仅已写入的命令', '所有阻塞者独立释放'],
      tests:
        prelude +
        `const sent=[['enqueue','a'],['pump'],['enqueue','b'],['idle','a']];
assert.equal(replay(sent).states.a,'sent');
const reopen=[...sent,['guess','a'],['running','a'],['pump']];
assert.deepEqual(replay(reopen),{writes:['a'],states:{a:'observed',b:'queued'}});
assert.deepEqual(replay([...reopen,['idle','a'],['echo','a'],['running','a'],['pump']]),{writes:['a','b'],states:{a:'done',b:'sent'}});
assert.equal(replay([...sent,['echo','a'],['idle','a']]).states.a,'done');
const both=[...sent,['guess','a'],['pump'],['running','a'],['enqueue','c']];
for(const id of ['a','b']) assert.deepEqual(replay([...both,['end',id],['pump']]).writes,['a','b']);
assert.deepEqual(replay([...both,['end','a'],['end','b'],['pump']]).writes,['a','b','c']);`,
    },
    {
      prompt: `第 3 轮。停止请求发出后，任务可能以同一命令 id 继续运行。需要把停止结果归到发起时的目标。
['stop',ticket,id] 仅在 sent 或 observed 时首次登记一个唯一的 ticket，不改变状态，也不改变 guess、running 等事件的语义。['result',ticket,ok] 首次匹配时消费登记。ok 为 true 则目标若仍为 sent、observed 或 guessed 就进入 stopped，终态且不阻塞。false 则保留当下状态。已登记的 ticket 不能重用，结果可能乱序或重复。停止请求本身不额外阻塞队列。`,
      rubric: ['按请求身份结算最初目标', '停止失败后仍运行的任务继续阻塞', '不干扰另一命令或更晚请求'],
      tests:
        prelude +
        `const start=[['enqueue','a'],['pump'],['stop','t','a'],['guess','a'],['enqueue','b'],['pump'],['stop','u','b'],['running','a']];
assert.deepEqual(replay(start).states,{a:'observed',b:'sent'});
assert.deepEqual(replay([...start,['result','u',true],['result','t',false],['result','t',true]]).states,{a:'observed',b:'stopped'});
assert.deepEqual(replay([...start,['stop','t','b'],['result','t',true],['running','a']]).states,{a:'stopped',b:'sent'});
assert.deepEqual(replay([...start,['end','a'],['result','t',true]]).states,{a:'done',b:'sent'});
assert.deepEqual(replay([...start,['result','t',false],['stop','t','a'],['result','t',true]]).states,{a:'observed',b:'sent'});`,
    },
    {
      prompt: `第 4 轮。用户确认放行后，迟到的回执和继续信号又让旧消息堵住了队列。
新增 ['release',id]，将 sent、observed 或 guessed 变为 released，立即解除这个命令的阻塞，所有后续事件都不能改写该终态。未写出的消息不能放行。最终返回额外的 lateEnds 数组，按首次收到 end 的顺序列出在 released 之后才收到 end 的命令 id，每个只记一次。为兼容旧消费者，数组为空时必须省略该字段。`,
      rubric: ['用户放行是不可逆终态', '迟到回执和停止结果不再阻塞队列', '迟到结束有序去重并兼容原输出'],
      tests:
        prelude +
        `const start=[['enqueue','a'],['pump'],['echo','a'],['stop','t','a'],['release','a'],['enqueue','b'],['release','b'],['pump']];
assert.deepEqual(replay(start),{writes:['a','b'],states:{a:'released',b:'sent'}});
const late=[...start,['release','b'],['end','b'],['echo','a'],['result','t',true],['end','a'],['running','a'],['guess','b'],['end','b'],['enqueue','c'],['pump']];
assert.deepEqual(replay(late),{writes:['a','b','c'],states:{a:'released',b:'released',c:'sent'},lateEnds:['b','a']});
assert.deepEqual(replay([['enqueue','z'],['pump'],['guess','z'],['release','z'],['running','z']]),{writes:['z'],states:{z:'released'}});`,
    },
  ],
};
