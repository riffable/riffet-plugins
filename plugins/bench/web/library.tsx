import { React } from './controls.js';
import { type App, assessment, question, tr } from './ui.js';
import { kindName } from './rank.js';
import { prepare } from './setup.js';
const { SettingsGroup, SettingsLinkRow, Button, IconArrowLeft, Badge } = React;

export function library(app: App, id?: string) {
  const current = app.questions.find((q) => q.id === id);
  if (!current)
    return (
      <div className="rb-document">
        <div className="rb-row rb-between">
          <h2>{tr('历史案例', 'Historical cases')}</h2>
          <small className="rb-note">
            v{app.version} · {app.questions.length}
          </small>
        </div>
        {[true, false].map((auto) => (
          <SettingsGroup key={String(auto)} title={assessment(auto)}>
            {app.questions
              .filter((q) => q.auto === auto)
              .map((q) => (
                <SettingsLinkRow
                  key={q.id}
                  title={question(q)}
                  value={kindName(q.kind)}
                  meta={
                    q.steps.length > 1 && (
                      <Badge>
                        {q.steps.length}
                        {tr(' 轮', ' turns')}
                      </Badge>
                    )
                  }
                  onClick={() => app.go('library', q.id)}
                />
              ))}
          </SettingsGroup>
        ))}
      </div>
    );
  const q = current;
  const [start, end] = q.codeRange ?? [q.brief.length, q.brief.length];
  return (
    <article className="rb-document">
      <div className="rb-row rb-between">
        <Button size="sm" variant="ghost" onClick={() => app.go('library')}>
          <IconArrowLeft aria-hidden />
          {tr('题库', 'Cases')}
        </Button>
        <Button variant="primary" size="sm" onClick={() => prepare(app, undefined, q.id)}>
          {tr('用这题', 'Run case')}
        </Button>
      </div>
      <div className="rb-stack">
        <h2>{question(q)}</h2>
        <small className="rb-note">{[kindName(q.kind), assessment(q.auto), q.source].join(' · ')}</small>
      </div>
      <div className="rb-material">
        <p className="rb-text">{q.brief.slice(0, start).trim()}</p>
        {q.codeRange && <pre className="rb-text">{q.brief.slice(start, end)}</pre>}
        {end < q.brief.length && <p className="rb-text">{q.brief.slice(end).trim()}</p>}
      </div>
      {q.steps.map((step, i) => (
        <section key={i} className="rb-step">
          {q.steps.length > 1 && <h3 className="rb-title">{tr('第 ' + (i + 1) + ' 轮', 'Round ' + (i + 1))}</h3>}
          <p className="rb-text">{step.prompt}</p>
          <h3 className="rb-title">{tr('评审要点', 'Review criteria')}</h3>
          <ul>
            {step.rubric.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </section>
      ))}
    </article>
  );
}
