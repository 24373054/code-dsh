/**
 * 场景 — the explanatory surface of the console.
 *
 * The operator pages answer "what happened"; the scenario pages answer "how does
 * the authorization actually work". Four everyday stories (family remittance,
 * API subscription, daily coffee, supplier settlement) each walk through the
 * same seven-stage verification pipeline, and the operator can switch the demo
 * conditions to watch the outcome change from 放行 to 限流 / 转人工 / 拦截.
 */
import { useEffect, useRef, useState } from 'react'
import { useNavigation } from '../app/navigation.jsx'
import {
  SCENARIOS, SCENARIO_STAGES, evaluateScenario, scenarioById, scenarioPreview
} from '../mock/scenarios.js'
import { fmtMoney } from '../ui/format.js'
import { Button, Card, EmptyState, PageHead, Segmented, Tag } from '../ui/primitives.jsx'
import { Icon } from '../ui/icons.jsx'
import { BoundaryCheck, DelegationChain, EvidenceTrail, RiskMeter, StageFacts, STAGE_STATUS, VerificationPipeline } from '../ui/verify.jsx'

/** Stage the detail panel opens on: the boundary check is the most concrete. */
const DEFAULT_STAGE = 'delegation'
const DECISION_STAGE_KEY = 'decision'

/** Icon per decision, reused by the verdict banner and the gallery cards. */
const DECISION_ICON = { ALLOW: 'checkCircle', THROTTLE: 'activity', DEFER: 'clock', BLOCK: 'xCircle' }

/**
 * Gallery of the four scenarios.
 */
export function ScenariosPage() {
  const { navigate } = useNavigation()
  const previews = SCENARIOS.map(scenario => ({ scenario, preview: scenarioPreview(scenario) }))

  return (
    <div className="tp-page">
      <PageHead
        title="四个真实场景，一套信任内核"
        desc="从 28 元的咖啡到 4.8 万美元的采购尾款，同一套身份、授权与核验机制决定每一笔钱能不能出去。"
      />

      <section className="tp-scn-intro" aria-label="信任内核的三步">
        <div className="tp-scn-intro-step">
          <span className="tp-scn-intro-index">1</span>
          <div className="tp-scn-intro-main">
            <b>设定边界</b>
            <span>额度、动作、收款方、频次 —— 由你决定代理能做什么。</span>
          </div>
        </div>
        <div className="tp-scn-intro-step">
          <span className="tp-scn-intro-index">2</span>
          <div className="tp-scn-intro-main">
            <b>代理执行</b>
            <span>代理在边界内自动完成，每一步都用私钥签名。</span>
          </div>
        </div>
        <div className="tp-scn-intro-step">
          <span className="tp-scn-intro-index">3</span>
          <div className="tp-scn-intro-main">
            <b>机器核验</b>
            <span>七个阶段连续校验，越界的请求在提交前就被拦下。</span>
          </div>
        </div>
      </section>

      <div className="tp-scn-grid">
        {previews.map(({ scenario, preview }) => (
          <button
            type="button"
            key={scenario.id}
            className="tp-scn-card"
            onClick={() => navigate('scenario', { scenarioId: scenario.id })}
          >
            <div className="tp-scn-card-head">
              <span className={`tp-scn-icon ${scenario.kindTone}`}><Icon name={scenario.icon} size={16} /></span>
              <Tag tone={scenario.kindTone}>{scenario.kind}</Tag>
              <span className="tp-scn-card-spacer" />
              <Tag tone={preview.decisionMeta.tone} dot>{preview.decisionMeta.label}</Tag>
            </div>
            <div className="tp-scn-card-title">{scenario.title}</div>
            <div className="tp-scn-card-story">{scenario.story}</div>
            <div className="tp-scn-card-metrics">
              <span><b>{fmtMoney(preview.amount, preview.currency)}</b>本次金额</span>
              <span><b>{scenario.cadence}</b>执行频率</span>
              <span><b>{scenario.boundary.perDay} 笔</b>每日上限</span>
            </div>
            <div className="tp-scn-card-pipe" aria-hidden="true">
              {preview.stages.map(stage => (
                <span key={stage.key} className={`tp-scn-pipe-dot ${stage.status}`} title={stage.name} />
              ))}
            </div>
            <div className="tp-scn-card-foot">
              <span>{scenario.highlight}</span>
              <span className="tp-scn-card-cta">查看核验流程<Icon name="chevronRight" size={13} /></span>
            </div>
          </button>
        ))}
      </div>

      <Card title="核验流水线的七个阶段" desc="每个阶段都独立校验，任何一关不通过，交易都不会继续">
        <div className="tp-stage-legend">
          {SCENARIO_STAGES.map((stage, index) => (
            <div className="tp-stage-legend-item" key={stage.key}>
              <span className="tp-stage-legend-index">{index + 1}</span>
              <span className="tp-stage-legend-icon"><Icon name={stage.icon} size={13} /></span>
              <div>
                <div className="tp-stage-legend-name">{stage.name}</div>
                <div className="tp-stage-legend-desc">{stage.desc}</div>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <div className="tp-footer-note">
        <Icon name="lock" size={13} />
        场景中的金额、凭证与签名均为本地演示数据，不会发起真实支付。
      </div>
    </div>
  )
}

/**
 * One scenario with its verification pipeline.
 * @param {{scenarioId?: string}} props
 */
export function ScenarioDetailPage({ scenarioId }) {
  const scenario = scenarioById(scenarioId)
  const { navigate, go } = useNavigation()
  const [variantKey, setVariantKey] = useState(scenario ? scenario.variants[0].key : '')
  const [activeKey, setActiveKey] = useState(DEFAULT_STAGE)
  const [revealed, setRevealed] = useState(SCENARIO_STAGES.length)
  const [scanning, setScanning] = useState(false)
  const timerRef = useRef(null)

  useEffect(() => () => window.clearInterval(timerRef.current), [])

  if (!scenario) {
    return (
      <div className="tp-page">
        <EmptyState
          icon="layers"
          title="没有找到这个场景"
          desc="场景可能已被移除，回到场景列表重新选择。"
          action={<Button onClick={() => go('scenarios')}>返回场景列表</Button>}
        />
      </div>
    )
  }

  const result = evaluateScenario(scenario, variantKey)
  const activeStage = result.stages.find(stage => stage.key === activeKey) || result.stages[0]

  const runCheck = (nextKey = variantKey) => {
    window.clearInterval(timerRef.current)
    setVariantKey(nextKey)
    setRevealed(0)
    setActiveKey(SCENARIO_STAGES[0].key)
    setScanning(true)
    let step = 0
    timerRef.current = window.setInterval(() => {
      step += 1
      setRevealed(step)
      setActiveKey(SCENARIO_STAGES[Math.min(step, SCENARIO_STAGES.length) - 1].key)
      if (step >= SCENARIO_STAGES.length) {
        window.clearInterval(timerRef.current)
        setScanning(false)
        setActiveKey(DECISION_STAGE_KEY)
      }
    }, 200)
  }

  const switchVariant = (key) => {
    if (key === variantKey) return
    runCheck(key)
  }

  return (
    <div className="tp-page">
      <div className="tp-scn-detail-head">
        <span className={`tp-scn-icon xl ${scenario.kindTone}`}><Icon name={scenario.icon} size={22} /></span>
        <div className="tp-scn-detail-copy">
          <div className="tp-inline">
            <Tag tone={scenario.kindTone}>{scenario.kind}</Tag>
            <span className="tp-faint">{scenario.cadence} · 演示场景</span>
          </div>
          <h2 className="tp-scn-title">{scenario.title}</h2>
          <div className="tp-page-desc">{scenario.story}</div>
        </div>
      </div>

      <div className="tp-scn-controls">
        <div className="tp-scn-condition">
          <span className="tp-faint">演示条件</span>
          <Segmented
            options={scenario.variants.map(variant => ({ value: variant.key, label: variant.label }))}
            value={variantKey}
            onChange={switchVariant}
          />
        </div>
        <Button icon="refresh" onClick={() => runCheck()} disabled={scanning}>{scanning ? '核验中…' : '重新核验'}</Button>
      </div>

      {scanning ? (
        <div className="tp-verdict scanning">
          <div className="tp-verdict-main">
            <span className="tp-verdict-icon"><Icon name="activity" size={19} /></span>
            <div>
              <div className="tp-verdict-title">正在核验…</div>
              <div className="tp-verdict-reason">正在按顺序检查身份、凭证、委托边界、策略、风险与决策，每一步都可以在下方看到。</div>
              <div className="tp-verdict-next">核验完成后，这里会给出最终决策与处理方式。</div>
            </div>
          </div>
          <div className="tp-verdict-side">
            <div><b>{Math.min(revealed, SCENARIO_STAGES.length)}/{SCENARIO_STAGES.length}</b><span>已检查阶段</span></div>
            <div><b>—</b><span>风险评分</span></div>
          </div>
        </div>
      ) : (
      <div className={`tp-verdict ${result.decisionMeta.tone}`}>
        <div className="tp-verdict-main">
          <span className="tp-verdict-icon"><Icon name={DECISION_ICON[result.decision] || 'shield'} size={19} /></span>
          <div>
            <div className="tp-verdict-title">
              决策：{result.decisionMeta.label}
              <span className="tp-verdict-tag">{scenario.variants.find(variant => variant.key === variantKey)?.label}</span>
            </div>
            <div className="tp-verdict-reason">{result.reason}</div>
            <div className="tp-verdict-next">{result.decisionMeta.next}</div>
          </div>
        </div>
        <div className="tp-verdict-side">
          <div><b>{result.riskScore.toFixed(2)}</b><span>风险评分</span></div>
          <div><b>{result.passedStages}/{result.totalStages}</b><span>阶段通过</span></div>
        </div>
      </div>
      )}

      <div className={`tp-scan-line ${scanning ? 'scanning' : ''}`}>
        <span className="tp-scan-pulse" />
        {scanning
          ? `正在按顺序核验：${SCENARIO_STAGES.slice(0, Math.max(1, revealed)).map(stage => stage.short).join(' → ')}`
          : `本次核验完成：${result.passedStages}/${result.totalStages} 个阶段通过，${result.decisionMeta.label}。`}
      </div>

      <Card
        title="核验流水线"
        desc="点击任意阶段，查看它检查了什么"
        actions={<Tag tone="neutral">共 {result.totalStages} 个阶段</Tag>}
      >
        <VerificationPipeline
          stages={result.stages}
          activeKey={activeKey}
          revealed={revealed}
          scanning={scanning}
          onSelect={setActiveKey}
        />
        <StageFacts stage={activeStage} />
      </Card>

      <div className={`tp-scn-rest ${scanning ? 'is-scanning' : ''}`}>
      <div className="tp-grid-2-1">
        <Card title="授权边界对照" desc="本次请求 vs 委托链允许的范围">
          <BoundaryCheck rows={result.boundaryRows} />
        </Card>
        <Card title="委托链" desc="额度逐级收窄，不可放大">
          <DelegationChain nodes={result.chain} />
        </Card>
      </div>

      <Card title="风险评分与因子" desc="分数落在哪个区间，决定了这笔交易的处理方式">
        <RiskMeter
          score={result.riskScore}
          band={result.riskBand}
          factors={result.factors}
          thresholds={result.thresholds}
        />
      </Card>

      <Card title="签名与存证" desc="每个决定都留下可验证、不可篡改的记录">
        <EvidenceTrail items={result.timeline} />
      </Card>

      <div className="tp-callout info">
        <div className="tp-callout-title"><Icon name="shield" size={13} />这套核验为什么可信</div>
        <ul className="tp-scn-why">
          <li><b>身份不可冒用</b>：每个代理有独立 DID 与私钥，请求必须签名。</li>
          <li><b>边界不可放大</b>：委托链上的额度、动作与收款方只能收紧，不能放宽。</li>
          <li><b>越界不可提交</b>：七个阶段任一不通过，请求在到达资金通道前终止。</li>
          <li><b>记录不可篡改</b>：决策与证据签名锚定，任意三方都能独立复核。</li>
        </ul>
      </div>
      </div>

      <div className="tp-scn-switch">
        <div className="tp-scn-switch-title">换一个场景看看</div>
        <div className="tp-scn-switch-list">
          {SCENARIOS.filter(item => item.id !== scenario.id).map(item => (
            <button
              type="button"
              key={item.id}
              className="tp-scn-switch-item"
              onClick={() => navigate('scenario', { scenarioId: item.id })}
            >
              <span className={`tp-scn-icon ${item.kindTone}`}><Icon name={item.icon} size={14} /></span>
              <span className="tp-scn-switch-name">{item.title}</span>
              <Icon name="chevronRight" size={13} />
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

/**
 * Small status legend shared by the gallery (exported for reuse in tests).
 */
export const SCENARIO_STATUS_LEGEND = Object.keys(STAGE_STATUS).map(key => STAGE_STATUS[key].label)
