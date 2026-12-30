/** Live worker and subagent activity: what each Session last did, and how long it has been quiet. */
import { usePoll } from './api.ts'
import { StateDot, Tag } from './controls.tsx'
import { usePanel } from './provider.tsx'
import { ScreenWall } from './screen.tsx'
import { Hint, LoadState, SessionButton, StatusHead } from './widgets.tsx'

/** A status dot that prefers the error, then whether the agent's turn is running. */
const dot = (status: 'idle' | 'running', error: string | undefined) => error ? 'error' as const : status === 'running' ? 'ongoing' as const : 'idle' as const

export function MonitorPage() {
  const { t, call } = usePanel()
  // Five seconds matches the other live pages; a hidden document polls slower, and the route is read-only.
  const { data, error } = usePoll(() => call('GET monitor'), [])
  const workers = data?.workers ?? []
  return <>
    <StatusHead hint={t('monitorIntro')} settings="execution" />
    <LoadState error={error} loading={!data} />
    <ScreenWall />
    {data && workers.length === 0 && <Hint>{t('monitorEmpty')}</Hint>}
    {workers.map(worker => <section key={worker.ticketId} className="dt-section">
      <h2 className="dt-section-title">
        <StateDot state={dot(worker.status, worker.error)} />
        <span className="dt-section-name">{worker.title}</span>
        <span className="dt-count">{worker.subagents.length}</span>
        <Tag tone="outline">{t(worker.status === 'running' ? 'monitorRunning' : 'monitorIdle')}</Tag>
        {!worker.open && <Tag tone="outline">{t('monitorEnded')}</Tag>}
        <span className="dt-actions" style={{ marginLeft: 'auto' }}>
          <span className="dt-mono">{worker.ticketId}</span>
          <SessionButton sessionId={`worker-${worker.ticketId}`} />
        </span>
      </h2>
      <p className="dt-row-meta">
        <span>{t('monitorLast', { tool: worker.tool ?? t('monitorNoTool'), quiet: Math.round(worker.quietMinutes) })}</span>
        <span>{t('monitorTurns', { turns: worker.turns, tools: worker.tools })}</span>
        {worker.error && <span className="dt-error">{t('monitorError', { error: worker.error })}</span>}
      </p>
      {worker.note && <p className="dt-hint dt-clamp">{worker.note}</p>}
      {worker.detail && <p className="dt-hint dt-mono dt-clamp">{worker.detail}</p>}
      {worker.subagents.length === 0 ? <Hint>{t('monitorNoSubagents')}</Hint>
        : <ul className="dt-list">{worker.subagents.map(agent => <li key={agent.id} className="dt-row">
          <div className="dt-row-main" style={{ marginLeft: `${(agent.depth - 1) * 16}px` }}>
            <div className="dt-row-title">
              <StateDot state={dot(agent.status, agent.error)} />
              <span className="dt-mono">{agent.id}</span>
              {agent.tool && <Tag tone="outline">{agent.tool}</Tag>}
            </div>
            <div className="dt-row-meta">
              <span>{t('monitorQuiet', { count: Math.round(agent.quietMinutes) })}</span>
              <span>{t('monitorTurns', { turns: agent.turns, tools: agent.tools })}</span>
              {agent.note && <span className="dt-row-quote">{agent.note}</span>}
            </div>
            {agent.detail && <span className="dt-hint dt-mono dt-clamp">{agent.detail}</span>}
            {agent.error && <span className="dt-error">{t('monitorError', { error: agent.error })}</span>}
          </div>
          <div className="dt-row-actions"><SessionButton sessionId={agent.id} /></div>
        </li>)}</ul>}
    </section>)}
  </>
}
