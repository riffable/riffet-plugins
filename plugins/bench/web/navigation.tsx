import { React } from './controls.js';
import { type App, type Panel, tr, status } from './ui.js';
import { prepare } from './setup.js';
const { Button, IconPlus, UnderlineTabs } = React;

export function navigation(app: App, panel: Panel, selected: Panel, detail: boolean, onChange: (value: Panel) => void) {
  const busy = app.data.history.find((e) => ['running', 'stopping'].includes(e.state));
  const editing = panel === 'new' || panel === 'confirm';
  return (
    <div className="rb-top">
      <div className="rb-tabs">
        <UnderlineTabs
          ariaLabel={tr('评测', 'Evaluation')}
          scrollable
          value={selected}
          onChange={(v) => onChange(v as Panel)}
          options={Object.entries({
            rank: tr('排行', 'Ranking'),
            runs: tr('实验', 'Experiments'),
            library: tr('题库', 'Cases'),
            review: tr('我的评审', 'My reviews'),
          }).map(([value, label]) => ({ value, label, panelId: 'bench-content' }))}
        />
      </div>
      {busy
        ? (panel !== 'runs' || app.data.active?.id !== busy.id) && (
            <Button size="sm" onClick={() => app.load(busy.id, 'runs')}>
              {status(busy)} {busy.done}/{busy.total}
            </Button>
          )
        : !editing &&
          !detail && (
            <Button variant="primary" size="sm" onClick={() => prepare(app)}>
              <IconPlus aria-hidden />
              {tr('新建实验', 'New experiment')}
            </Button>
          )}
    </div>
  );
}
