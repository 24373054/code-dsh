/**
 * Verification visuals for the scenario pages.
 *
 * These components turn the trust engine's checks into things an operator can
 * read at a glance: a seven-stage pipeline, a boundary comparison, the
 * delegation chain, the risk score with its factors, and the signed trail.
 * They are presentation-only — every value arrives pre-computed by
 * `mock/scenarios.js`.
 */
import { Icon } from './icons.jsx'
import { KV, Progress, Tag, Timeline } from './primitives.jsx'
import { fmtRelative } from './format.js'

/** Presentation for the four outcome states a stage can report. */
export const STAGE_STATUS = {
  pass: { label: '通过', tone: 'success' },
  warn: { label: '关注', tone: 'info' },
  defer: { label: '待确认', tone: 'warn' },
  block: { label: '未通过', tone: 'danger' }
}

/** Tone for a boundary row verdict. */
const VERDICT = {
  pass: { label: '符合', tone: 'success' },
  warn: { label: '接近上限', tone: 'info' },
  fail: { label: '超出', tone: 'danger' }
}

/**
 * Seven-stage verification pipeline.
 *
 * The stages are always all rendered: `revealed` is used by the "重新核验"
 * animation to light them up one at a time, while `activeKey` marks the stage
 * whose details are open underneath.
 *
 * @param {{stages: Array<object>, activeKey?: string, revealed?: number, scanning?: boolean, onSelect: (key: string) => void}} props
 */
export function VerificationPipeline({ stages, activeKey, revealed = stages.length, scanning = false, onSelect }) {
  return (
    <div className={`tp-pipe ${scanning ? 'scanning' : ''}`} role="list">
      {stages.map((stage, index) => {
        const meta = STAGE_STATUS[stage.status] || STAGE_STATUS.pass
        const pending = index >= revealed
        const active = stage.key === activeKey
        return (
          <button
            type="button"
            role="listitem"
            key={stage.key}
            className={`tp-pipe-step ${stage.status} ${active ? 'active' : ''} ${pending ? 'pending' : ''}`}
            aria-pressed={active}
            title={`${stage.name} · ${meta.label}`}
            onClick={() => onSelect(stage.key)}
          >
            <span className="tp-pipe-dot"><Icon name={stage.icon || 'circleDot'} size={13} strokeWidth={1.9} /></span>
            <span className="tp-pipe-label">{stage.short}</span>
            <span className="tp-pipe-state">{pending ? '待核验' : meta.label}</span>
          </button>
        )
      })}
    </div>
  )
}

/**
 * One stage's detail card: headline plus the facts the engine checked.
 * @param {{stage: object}} props
 */
export function StageFacts({ stage }) {
  const meta = STAGE_STATUS[stage.status] || STAGE_STATUS.pass
  return (
    <div className="tp-stage-card">
      <div className="tp-stage-head">
        <span className={`tp-stage-icon ${stage.status}`}><Icon name={stage.icon || 'circleDot'} size={14} /></span>
        <div className="tp-stage-head-main">
          <div className="tp-stage-title">{stage.name}</div>
          <div className="tp-stage-headline">{stage.headline}</div>
        </div>
        <Tag tone={meta.tone}>{meta.label}</Tag>
      </div>
      <KV items={stage.facts.map(fact => ({ k: fact.label, v: fact.value }))} />
    </div>
  )
}

/**
 * Request values against the delegation's allowed range.
 * @param {{rows: Array<{label: string, request: string, limit: string, verdict: string, note?: string}>}} props
 */
export function BoundaryCheck({ rows }) {
  return (
    <div className="tp-bounds" role="table" aria-label="授权边界对照">
      <div className="tp-bounds-row head" role="row">
        <span>边界项</span>
        <span>本次请求</span>
        <span>允许范围</span>
        <span>结果</span>
      </div>
      {rows.map(row => {
        const verdict = VERDICT[row.verdict] || VERDICT.pass
        return (
          <div className={`tp-bounds-row ${row.verdict}`} role="row" key={row.label} title={row.note || ''}>
            <span className="tp-bounds-label">{row.label}</span>
            <span className="tp-bounds-request">{row.request}</span>
            <span className="tp-bounds-limit">{row.limit}</span>
            <span className="tp-bounds-verdict"><Tag tone={verdict.tone}>{verdict.label}</Tag></span>
          </div>
        )
      })}
    </div>
  )
}

/**
 * Delegation chain, root → leaf, with the boundary each level carries.
 * @param {{nodes: Array<{name: string, role: string, did: string, limit: string, limitNote?: string, narrowed?: string|null}>}} props
 */
export function DelegationChain({ nodes }) {
  return (
    <div className="tp-vchain">
      {nodes.map((node, index) => (
        <div className="tp-vchain-step" key={node.did}>
          <div className="tp-vchain-rail">
            <span className="tp-vchain-node">{index + 1}</span>
            {index < nodes.length - 1 ? <span className="tp-vchain-line" /> : null}
          </div>
          <div className="tp-vchain-body">
            <div className="tp-vchain-row">
              <span className="tp-vchain-name">{node.name}</span>
              <Tag tone={index === 0 ? 'neutral' : 'info'}>{node.role}</Tag>
            </div>
            <div className="tp-vchain-meta">
              <span>单笔额度 {node.limit}</span>
              {node.limitNote ? <span className="tp-faint">· {node.limitNote}</span> : null}
            </div>
            <div className="tp-vchain-did">{node.did}</div>
            {node.narrowed ? (
              <div className="tp-vchain-narrow">
                <Icon name="arrowRight" size={11} />
                委托给下一级：额度不放大
              </div>
            ) : null}
          </div>
        </div>
      ))}
    </div>
  )
}

/**
 * Risk score with its threshold bands and per-factor contribution.
 * @param {{score: number, band: string, factors: Array<object>, thresholds: object}} props
 */
export function RiskMeter({ score, band, factors, thresholds }) {
  const position = Math.max(0, Math.min(1, score)) * 100
  const top = Math.max(0.5, ...factors.map(factor => factor.weight))
  return (
    <div className="tp-risk">
      <div className="tp-risk-head">
        <div>
          <div className="tp-risk-title">风险评分</div>
          <div className="tp-risk-sub">由治理模型 rules-2026-10-25-001 计算，阈值来自当前策略版本</div>
        </div>
        <div className="tp-risk-score">
          <b>{score.toFixed(2)}</b>
          <span className={`tp-risk-band ${band === '拦截区' ? 'danger' : band === '转人工区' ? 'warn' : band === '限流区' ? 'info' : 'success'}`}>{band}</span>
        </div>
      </div>
      <div className="tp-risk-track">
        <span className="seg safe" style={{ width: `${thresholds.throttle * 100}%` }} />
        <span className="seg info" style={{ width: `${(thresholds.defer - thresholds.throttle) * 100}%` }} />
        <span className="seg warn" style={{ width: `${(thresholds.block - thresholds.defer) * 100}%` }} />
        <span className="seg danger" style={{ width: `${(1 - thresholds.block) * 100}%` }} />
        <span className="tp-risk-marker" style={{ left: `${position}%` }} />
      </div>
      <div className="tp-risk-ticks">
        <span>0</span>
        <span style={{ left: `${thresholds.throttle * 100}%` }}>限流 {thresholds.throttle}</span>
        <span style={{ left: `${thresholds.defer * 100}%` }}>转人工 {thresholds.defer}</span>
        <span style={{ left: `${thresholds.block * 100}%` }}>拦截 {thresholds.block}</span>
        <span>1.0</span>
      </div>
      <div className="tp-risk-factors">
        {factors.map(factor => (
          <div className="tp-factor" key={factor.key}>
            <div className="tp-factor-head">
              <span>{factor.label}</span>
              <span className={`tp-factor-weight ${factor.weight >= 0.4 ? 'danger' : factor.weight >= 0.2 ? 'warn' : ''}`}>+{factor.weight.toFixed(2)}</span>
            </div>
            <Progress
              value={factor.weight / top}
              tone={factor.weight >= 0.4 ? 'danger' : factor.weight >= 0.2 ? 'warn' : ''}
            />
            <div className="tp-factor-detail">{factor.detail}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * Signed events behind one decision.
 * @param {{items: Array<{at: string, title: string, detail: string, tone?: string}>}} props
 */
export function EvidenceTrail({ items }) {
  return (
    <Timeline
      items={items.map((item, index) => ({
        key: `${item.title}-${index}`,
        title: item.title,
        meta: (
          <span className="tp-inline">
            {fmtRelative(item.at)}
            <span className="tp-sig"><Icon name="key" size={10} />Ed25519 已签名</span>
          </span>
        ),
        body: item.detail,
        tone: item.tone,
        icon: item.tone === 'danger' ? 'xCircle' : item.tone === 'success' ? 'checkCircle' : item.tone === 'warn' ? 'clock' : 'circleDot'
      }))}
    />
  )
}
