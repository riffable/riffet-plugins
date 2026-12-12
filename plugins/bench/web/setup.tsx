import { React } from './controls.js';
import { type App, assessment, modeName, question, tr } from './ui.js';
import type { Catalog, Entry, Experiment, Plan } from '../types.js';
const {
  Button,
  Checkbox,
  Field,
  Input,
  IconPlus,
  IconTrash2,
  ModelPicker,
  Segmented,
  Select,
  SettingsGroup,
  SettingsRow,
  Spinner,
  Tip,
  TooltipProvider,
} = React;
type Root = ReturnType<typeof React.createRoot>;
let catalog: Catalog | undefined;
let draft: Plan;
// Keep the inactive choices out of the plan sent to the runner.
let alternate: Pick<Plan, 'entries' | 'project'> | undefined;
export const newKey = () =>
  Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16).padStart(8, '0')).join('');
function blank(): Plan {
  return { key: newKey(), mode: 'standard', control: 'own', entries: [], tasks: [], repeat: 1, timeout: 120 };
}
export function prepare(app: App, from?: Experiment, task?: string) {
  draft = from
    ? {
        ...structuredClone(from.plan),
        key: newKey(),
      }
    : blank();
  if (task) draft.tasks = [task];
  alternate = undefined;
  catalog = undefined;
  app.go('new');
}
function options(cat: Catalog) {
  return draft.mode === 'agent' ? cat.agents : cat.models;
}
function extra(cat: Catalog) {
  const t = options(cat).find((t) => !draft.entries.some((e) => e.id === t.id)) ?? options(cat)[0];
  if (t) draft.entries.push({ id: t.id, ...('defaultModel' in t ? { model: t.defaultModel } : {}) });
}
function validate(cat: Catalog) {
  if (!draft.tasks.length || !draft.entries.length) return tr('至少选择一道题和一套配置', 'Select a case and a configuration');
  if (draft.control === 'handoff' && draft.entries.length < 2)
    return tr('交叉接手需要两套以上配置', 'Handoff needs at least two configurations');
  if (draft.mode === 'agent' && !cat.projects.some((p) => p.id === draft.project)) return tr('选择运行项目', 'Choose a project');
  if (draft.entries.some((e) => !options(cat).some((t) => t.id === e.id) || (draft.mode === 'agent' && !e.model?.trim())))
    return tr('配置不完整', 'Complete each configuration');
  if (draft.entries.some((e) => e.prices?.some((p) => !Number.isFinite(p) || p < 0)))
    return tr('请填写完整的非负单价', 'Enter all four non-negative prices');
  if (
    draft.spendThreshold !== undefined &&
    (!(draft.spendThreshold > 0) || !Number.isFinite(draft.spendThreshold) || draft.entries.some((e) => !e.prices))
  )
    return tr('设置费用阈值需填写正数和所有配置的单价', 'Enter a positive threshold and rates for every configuration');
  if (new Set(draft.entries.map((e) => JSON.stringify([e.id, e.effort, e.model?.trim()]))).size !== draft.entries.length)
    return tr('存在重复配置', 'Duplicate configuration');
  if (JSON.stringify({ op: 'start', plan: draft }).length > 4096)
    return tr('超出请求长度，请减少配置数量', 'Request too large. Select fewer configurations.');
  return '';
}

export async function setup(app: App, confirm: boolean, root: Root) {
  if (!draft) draft = blank();
  if (!catalog) {
    root.render(
      <div className="rb-row">
        <Spinner />
        {tr('检查模型和验收环境…', 'Checking providers and verifier…')}
      </div>
    );
    const result = await app.query<Catalog>('catalog');
    if (!app.isCurrent()) return;
    catalog = result;
    if (!draft.entries.length) {
      if (!catalog.models.length && catalog.agents.length) draft.mode = 'agent';
      extra(catalog);
      if (options(catalog).length > 1) extra(catalog);
    }
  }
  const cat = catalog;
  let project = draft.project;
  let pending = new Set<string>();
  const paint = (error = '') => {
    if (!app.isCurrent()) return;
    if (project !== draft.project) {
      project = draft.project;
      pending = new Set();
      for (const backend of cat.agents) delete backend.models;
    }
    if (!confirm && draft.mode === 'agent') {
      for (const backend of cat.agents) {
        if (backend.models || pending.has(backend.id) || !draft.entries.some((entry) => entry.id === backend.id)) continue;
        const requests = pending;
        requests.add(backend.id);
        void app
          .query<NonNullable<Catalog['agents'][number]['models']>>('agent-models', {
            backendId: backend.id,
            ...(project ? { projectId: project } : {}),
          })
          .catch(() => [])
          .then((models) => {
            if (!app.isCurrent() || requests !== pending) return;
            backend.models = models;
            requests.delete(backend.id);
            if (draft.mode === 'agent' && draft.entries.some((entry) => entry.id === backend.id)) paint();
          });
      }
    }
    root.render(<TooltipProvider>{form(app, cat, confirm, paint, error)}</TooltipProvider>);
  };
  paint();
}

function form(app: App, cat: Catalog, confirm: boolean, paint: (error?: string) => void, error: string) {
  const agent = draft.mode === 'agent';
  const tasks = app.questions.filter((q) => draft.tasks.includes(q.id));
  const blocked = tasks.some((q) => q.auto) && !cat.sandbox;
  const n = draft.entries.length * draft.repeat;
  const calls = n * tasks.reduce((s, t) => s + t.steps.length, 0);
  const control = {
    own: tr('沿用自己的实现', 'Own implementation'),
    reference: tr('历史参考对照', 'Reference baseline'),
    handoff: tr('交叉接手', 'Cross-configuration handoff'),
  };
  const summary =
    tasks.length +
    tr(' 题 × ', ' cases × ') +
    draft.entries.length +
    tr(' 套 × ', ' configs × ') +
    draft.repeat +
    tr(' 次 · 最多 ', ' trials · up to ') +
    calls +
    tr(' 轮', ' turns');
  const modeLabel = tr('运行方式', 'Mode');
  const projectLabel = tr('会话项目', 'Project');
  const configsLabel = agent ? tr('参评 Agent', 'Agents') : tr('参评模型', 'Models');
  const timeoutLabel = tr('每轮超时', 'Timeout per turn');
  const repeatLabel = tr('独立尝试次数', 'Trials');
  const items = options(cat);
  if (confirm)
    return (
      <div className="rb-document">
        <div className="rb-row rb-between">
          <h2>{tr('核对实验', 'Review experiment')}</h2>
          <Button size="sm" variant="ghost" onClick={() => app.go('new')}>
            {tr('返回', 'Back')}
          </Button>
        </div>
        <SettingsGroup title={summary}>
          <div className="rb-stack rb-block">
            <p>{tasks.map(question).join(' · ')}</p>
            <p className="rb-note">
              {[
                modeName(draft.mode),
                agent && cat.projects.find((p) => p.id === draft.project)?.name,
                draft.timeout + ' s / ' + tr('轮', 'turn'),
                control[draft.control ?? 'own'],
                tasks.some((q) => q.auto) && cat.sandbox,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        </SettingsGroup>
        <SettingsGroup title={tr('接收评测材料的配置', 'Recipients of case material')}>
          {draft.entries.map((e, i) => (
            <div key={i} className="rb-block">
              {[items.find((t) => t.id === e.id)?.label, e.effort, e.model, e.prices && '$ / 1M · ' + e.prices.join(' / ')]
                .filter(Boolean)
                .join(' · ')}
            </div>
          ))}
        </SettingsGroup>
        <div className="rb-stack rb-note">
          <p>
            {agent
              ? tr(
                  '每轮创建真实 Agent 咨询会话，请使用不含敏感资料和答案的专用项目。',
                  'Each turn opens an Agent consultation. Use a dedicated project without private data or solutions.'
                )
              : tr(
                  '各轮只发送案例、已公开的轮次和上一轮交付物。',
                  'Each request contains case material, disclosed steps and the preceding solution.'
                )}
          </p>
          <p>
            {draft.spendThreshold
              ? tr(
                  '每轮结束后检查估算费用，达到 $' + draft.spendThreshold + ' 或计量缺失时停止派发，实际费用可能更高。',
                  'Checked after each turn. Dispatch stops at an estimated $' +
                    draft.spendThreshold +
                    ' or on missing usage. Actual charges may be higher.'
                )
              : tr(
                  '费用按实际调用产生，单轮超时不限制总费用。',
                  'Calls may incur charges. The per-turn timeout is not a spending cap.'
                )}
          </p>
        </div>
        <div className="rb-end">
          <Button variant="primary" onClick={() => app.run({ op: 'start', plan: draft }, 'runs', draft.key)}>
            {tr('开始评测', 'Start evaluation')}
          </Button>
        </div>
      </div>
    );
  function toggle(ids: string[], checked: boolean) {
    draft.tasks = checked ? [...new Set([...draft.tasks, ...ids])] : draft.tasks.filter((k) => !ids.includes(k));
    if (draft.tasks.length !== 1 || draft.tasks[0] !== 'dispatch-history') draft.control = 'own';
    paint();
  }
  const controlLabel = tr('后续轮次起点', 'Starting point for later turns');
  const spend = tr('费用停止阈值（美元）', 'Spend threshold (USD)');
  return (
    <div className="rb-document">
      <div className="rb-row rb-between">
        <h2>{tr('新建实验', 'New experiment')}</h2>
        <Button size="sm" variant="ghost" onClick={() => app.go('runs')}>
          {tr('取消', 'Cancel')}
        </Button>
      </div>
      <SettingsGroup>
        <SettingsRow
          title={modeLabel}
          description={
            agent
              ? tr(
                  '每轮新建咨询会话，Agent 可按权限读取项目文件。',
                  'Each turn starts a consultation. The Agent may read project files.'
                )
              : tr(
                  '只发送题目和前序答案，模型无法访问项目或调用工具。',
                  'The model receives the task and previous answers, without project or tool access.'
                )
          }
        >
          <Segmented
            ariaLabel={modeLabel}
            value={draft.mode}
            options={[
              { value: 'standard', label: modeName('standard') },
              { value: 'agent', label: modeName('agent') },
            ]}
            onChange={(v) => {
              if (draft.mode === v) return;
              const { entries, project } = draft;
              draft.mode = v as Plan['mode'];
              draft.entries = alternate?.entries ?? [];
              draft.project = alternate?.project;
              if (!alternate) extra(cat);
              alternate = { entries, project };
              paint();
            }}
          />
        </SettingsRow>
        {agent && (
          <div className="rb-block">
            <Field label={projectLabel}>
              <Select
                label={projectLabel}
                placeholder={tr('选择项目', 'Choose a project')}
                value={draft.project ?? ''}
                options={cat.projects.map((p) => ({ value: p.id, label: p.name }))}
                onChange={(v) => {
                  draft.project = v;
                  paint();
                }}
              />
            </Field>
          </div>
        )}
      </SettingsGroup>
      <SettingsGroup
        title={configsLabel}
        action={
          <Button
            size="xs"
            variant="ghost"
            disabled={draft.entries.length >= 12 || !items.length}
            onClick={() => {
              extra(cat);
              paint();
            }}
          >
            <IconPlus aria-hidden />
            {tr('添加配置', 'Add configuration')}
          </Button>
        }
      >
        {!items.length && (
          <p className="rb-block rb-note">
            {agent
              ? tr('需要可中断且支持咨询权限的 Agent。', 'Requires an interruptible Agent with consult permissions.')
              : tr('暂无可用模型，请检查辅助模型中的 HTTP 档案。', 'No models. Check HTTP profiles in Auxiliary models.')}
          </p>
        )}
        {draft.entries.map((e, i) => configuration(cat, e, i, paint))}
      </SettingsGroup>
      <SettingsGroup
        title={tr('题目', 'Cases')}
        action={
          <small className="rb-note">
            {tasks.length} / {app.questions.length}
          </small>
        }
        note={
          !cat.sandbox &&
          tr('自动验收需要 bwrap 或本机 node:24-alpine 镜像。', 'Automatic checks require bwrap or a local node:24-alpine image.')
        }
      >
        <div className="rb-twin rb-block">
          {[true, false].map((auto) => {
            const group = app.questions.filter((q) => q.auto === auto);
            const selected = group.filter((q) => draft.tasks.includes(q.id)).length;
            const disabled = auto && !cat.sandbox;
            return (
              <div key={String(auto)} role="group" aria-label={assessment(auto)}>
                <label className="rb-check rb-group-label">
                  <Checkbox
                    disabled={disabled}
                    checked={!selected ? false : selected === group.length ? true : 'indeterminate'}
                    onCheckedChange={(v) =>
                      toggle(
                        group.map((q) => q.id),
                        v
                      )
                    }
                  />
                  {assessment(auto)}
                </label>
                {group.map((q) => (
                  <label key={q.id} className="rb-check">
                    <Checkbox
                      disabled={disabled && !draft.tasks.includes(q.id)}
                      checked={draft.tasks.includes(q.id)}
                      onCheckedChange={(v) => toggle([q.id], v)}
                    />
                    {question(q)}
                  </label>
                ))}
              </div>
            );
          })}
        </div>
        {tasks.length === 1 && tasks[0].id === 'dispatch-history' && (
          <div className="rb-block">
            <Field
              label={controlLabel}
              hint={
                draft.control === 'handoff' &&
                tr(
                  '每轮按配置顺序接手前一套的合格实现，第一套接手最后一套。',
                  'Each configuration receives its predecessor’s passing solution in a ring.'
                )
              }
            >
              <Select
                label={controlLabel}
                options={Object.entries(control).map(([value, label]) => ({ value, label }))}
                value={draft.control ?? 'own'}
                onChange={(v) => {
                  draft.control = v as Plan['control'];
                  paint();
                }}
              />
            </Field>
          </div>
        )}
      </SettingsGroup>
      <SettingsGroup>
        <SettingsRow title={repeatLabel}>
          <Segmented
            ariaLabel={repeatLabel}
            value={String(draft.repeat)}
            options={['1', '3'].map((value) => ({ value, label: value }))}
            onChange={(v) => {
              draft.repeat = Number(v);
              paint();
            }}
          />
        </SettingsRow>
        <SettingsRow title={timeoutLabel}>
          <Segmented
            ariaLabel={timeoutLabel}
            value={String(draft.timeout)}
            options={['30', '60', '120'].map((value) => ({ value, label: value + ' s' }))}
            onChange={(v) => {
              draft.timeout = Number(v);
              paint();
            }}
          />
        </SettingsRow>
        <SettingsRow title={spend}>
          <Input
            type="number"
            step="any"
            min="0"
            aria-label={spend}
            placeholder={tr('可选', 'Optional')}
            defaultValue={draft.spendThreshold}
            onChange={(e) => {
              draft.spendThreshold = e.currentTarget.value ? e.currentTarget.valueAsNumber : undefined;
            }}
          />
        </SettingsRow>
      </SettingsGroup>
      {error && (
        <p className="rb-warn" role="alert">
          {error}
        </p>
      )}
      <div className="rb-row rb-between">
        <small className="rb-note">{summary}</small>
        <Button
          variant="primary"
          disabled={blocked || !tasks.length || !draft.entries.length}
          onClick={() => {
            const message = validate(cat);
            if (message) paint(message);
            else app.go('confirm');
          }}
        >
          {tr('核对实验', 'Review experiment')}
        </Button>
      </div>
    </div>
  );
}

// Input values belong to the configuration even if the one before it is removed.
const manual = new WeakSet<Entry>();
const configKeys = new WeakMap<Entry, string>();
function configuration(cat: Catalog, e: Entry, index: number, paint: () => void) {
  if (!configKeys.has(e)) configKeys.set(e, newKey());
  const agent = draft.mode === 'agent';
  const label = tr('选择模型', 'Choose model');
  const selected = options(cat).find((t) => t.id === e.id);
  const backend = agent ? cat.agents.find((t) => t.id === e.id) : undefined;
  const unavailable = tr('配置已不可用', 'Configuration unavailable');
  const remove = tr('移除配置', 'Remove configuration');
  return (
    <div key={configKeys.get(e)} className="rb-stack rb-block">
      <div className={agent ? 'rb-config rb-agent-config' : 'rb-config'}>
        {agent && (
          <Select
            label="Agent"
            value={e.id}
            placeholder={unavailable}
            options={cat.agents.map((t) => ({ value: t.id, label: t.label }))}
            onChange={(id) => {
              if (id === e.id) return;
              const next = cat.agents.find((t) => t.id === id);
              draft.entries[index] = { id, model: next?.defaultModel };
              paint();
            }}
          />
        )}
        {!agent ? (
          <ModelPicker
            label={label}
            targets={cat.models}
            value={e.id}
            effort={e.effort}
            defaultLabel={tr('默认', 'Default')}
            placeholder={unavailable}
            onChange={(id: string, effort?: string) => {
              if (id !== e.id) delete e.prices;
              e.id = id;
              e.effort = effort;
              paint();
            }}
          />
        ) : backend && !backend.models && !manual.has(e) ? (
          <div className="rb-row">
            <Spinner />
          </div>
        ) : backend?.models?.length && !manual.has(e) ? (
          <ModelPicker
            label={label}
            models={backend.models}
            value={e.model ?? ''}
            placeholder={label}
            onChange={(value: string) => {
              e.model = value;
              delete e.prices;
              paint();
            }}
          />
        ) : (
          <Input
            aria-label={label}
            placeholder={tr('模型选择串', 'Model selector')}
            defaultValue={e.model ?? ''}
            onChange={(event) => {
              e.model = event.currentTarget.value;
              if (e.prices) {
                delete e.prices;
                paint();
              }
            }}
          />
        )}
        <Tip label={remove}>
          <Button
            variant="quiet"
            size="icon"
            aria-label={remove + ' · ' + (selected?.label ?? index + 1)}
            onClick={() => {
              draft.entries.splice(index, 1);
              paint();
            }}
          >
            <IconTrash2 aria-hidden />
          </Button>
        </Tip>
      </div>
      <div className="rb-row rb-between">
        <label className="rb-check rb-note">
          <Checkbox
            checked={!!e.prices}
            onCheckedChange={(value) => {
              e.prices = value ? [NaN, NaN, NaN, NaN] : undefined;
              paint();
            }}
          />
          {tr('按 API 单价估算费用', 'Estimate API costs')}
        </label>
        {backend && (!backend.models || !!backend.models.length || manual.has(e)) && (
          <Button
            size="xs"
            variant="quiet"
            onClick={() => {
              if (manual.has(e)) manual.delete(e);
              else manual.add(e);
              paint();
            }}
          >
            {manual.has(e) ? tr('从列表选择', 'Choose from list') : tr('手动输入', 'Enter manually')}
          </Button>
        )}
      </div>
      {e.prices && (
        <div className="rb-stack">
          <small className="rb-note">{tr('美元 / 百万 Token', 'USD per million tokens')}</small>
          <div className="rb-rates">
            {[tr('输入', 'Input'), tr('输出', 'Output'), tr('读缓存', 'Cache read'), tr('写缓存', 'Cache write')].map((s, i) => (
              <Field label={s} key={i}>
                <Input
                  type="number"
                  step="any"
                  min="0"
                  defaultValue={Number.isFinite(e.prices![i]) ? e.prices![i] : ''}
                  onChange={(event) => {
                    e.prices![i] = event.currentTarget.valueAsNumber;
                  }}
                />
              </Field>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
