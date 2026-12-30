/** The opt-in screen wall: stills of the host desktop, captured only while this section is open. */
import { useState } from 'react'
import { usePoll } from './api.ts'
import { Button, Icon } from './controls.tsx'
import { usePanel } from './provider.tsx'
import { Hint, Section, When } from './widgets.tsx'

export function ScreenWall() {
  const { t } = usePanel()
  const [on, setOn] = useState(false)
  return <Section title={t('screenTitle')} hint={t('screenHint')} action={
    <Button variant={on ? 'outline' : 'primary'} size="sm" icon={<Icon name={on ? 'pause' : 'play'} size={14} />}
      onClick={() => setOn(!on)}>{t(on ? 'screenStop' : 'screenStart')}</Button>
  }>
    {on ? <ScreenFrames /> : <Hint>{t('screenOff')}</Hint>}
  </Section>
}

function ScreenFrames() {
  const { t, call } = usePanel()
  // The host starts a capture on this request and throttles it to one per ten seconds; the panel polls a little faster
  // so a finished frame appears promptly without asking the host to do more work.
  const { data, error } = usePoll(() => call('GET monitor/screen'), [], 5000)
  if (error) return <p className="dt-error" role="alert">{error.message}</p>
  if (!data) return <Hint>{t('loading')}</Hint>
  if (!data.supported) return <Hint>{t('screenUnsupported')}</Hint>
  return <>
    {data.error && <p className="dt-error" role="alert">{t('screenError', { error: data.error })}</p>}
    {data.frames.length === 0
      ? <Hint>{data.capturing ? t('screenCapturing') : t('screenEmpty')}</Hint>
      : <div className="dt-screen-grid">{data.frames.map(frame => <figure key={frame.name} className="dt-screen">
          <img src={`data:image/jpeg;base64,${frame.data}`} alt={frame.label}
            style={frame.width !== undefined && frame.height !== undefined
              ? { aspectRatio: `${frame.width} / ${frame.height}` } : undefined}
            {...frame.width === undefined ? {} : { width: frame.width }}
            {...frame.height === undefined ? {} : { height: frame.height }} />
          <figcaption className="dt-screen-meta"><span>{frame.label}</span>{data.at && <When at={data.at} />}</figcaption>
        </figure>)}</div>}
    {data.capturing && data.frames.length > 0 && <p className="dt-row-meta"><span>{t('screenCapturingShort')}</span></p>}
  </>
}
