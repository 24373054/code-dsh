/**
 * Scenario model tests.
 *
 * `src/client/product/mock/scenarios.js` is the single source of truth behind
 * the 场景 pages: the gallery cards, the pipeline stages, the boundary table,
 * the risk factors and the final decision all come from `evaluateScenario()`.
 * These tests keep that model internally consistent, so the explanatory UI can
 * never show a stage that disagrees with the decision it reports.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  DECISION_META, SCENARIOS, SCENARIO_POLICY, SCENARIO_STAGES, SCENARIO_THRESHOLDS,
  evaluateScenario, scenarioById, scenarioPreview, variantOf
} from '../src/client/product/mock/scenarios.js'

const STAGE_KEYS = SCENARIO_STAGES.map(stage => stage.key)
const STAGE_STATUSES = new Set(['pass', 'warn', 'defer', 'block'])

/** Every (scenario, variant) pair, flattened for table-driven assertions. */
function allEvaluations() {
  const rows = []
  for (const scenario of SCENARIOS) {
    for (const variant of scenario.variants) {
      rows.push({ scenario, variant, result: evaluateScenario(scenario, variant.key) })
    }
  }
  return rows
}

test('scenario catalogue is well formed', () => {
  assert.equal(SCENARIOS.length, 4)
  assert.equal(new Set(SCENARIOS.map(scenario => scenario.id)).size, SCENARIOS.length)
  assert.equal(SCENARIO_STAGES.length, 7)

  for (const scenario of SCENARIOS) {
    assert.ok(scenario.title && scenario.story && scenario.highlight, `${scenario.id} needs copy`)
    assert.ok(['info', 'success', 'warn', 'neutral'].includes(scenario.kindTone), `${scenario.id} tone`)
    assert.ok(scenario.variants.length >= 2, `${scenario.id} needs demo conditions`)
    assert.equal(new Set(scenario.variants.map(variant => variant.key)).size, scenario.variants.length)
    assert.ok(scenario.boundary.singleLimit > 0)
    assert.ok(scenario.boundary.dailyLimit >= scenario.boundary.singleLimit)
    assert.ok(scenario.boundary.autoApprove <= scenario.boundary.singleLimit)
    assert.ok(scenario.boundary.perDay >= 1)
    assert.ok(Array.isArray(scenario.boundary.actions) && scenario.boundary.actions.length > 0)
  }

  assert.equal(SCENARIO_POLICY, 'policy-2026-10-30-001')
  assert.deepEqual({ ...SCENARIO_THRESHOLDS }, { throttle: 0.4, defer: 0.6, block: 0.8 })
})

test('lookups fall back safely', () => {
  assert.equal(scenarioById(SCENARIOS[0].id), SCENARIOS[0])
  assert.equal(scenarioById('scn-missing'), null)
  const scenario = SCENARIOS[0]
  assert.equal(variantOf(scenario, 'nope'), scenario.variants[0])
  assert.equal(scenarioPreview(scenario).variantKey, scenario.variants[0].key)
})

test('every evaluation exposes a complete, self-consistent verification', () => {
  const evaluations = allEvaluations()
  assert.ok(evaluations.length >= 12, 'four scenarios with demo conditions')

  for (const { scenario, variant, result } of evaluations) {
    const label = `${scenario.id}/${variant.key}`

    // seven stages in canonical order, each with a status and facts
    assert.deepEqual(result.stages.map(stage => stage.key), STAGE_KEYS, `${label} stage order`)
    for (const stage of result.stages) {
      assert.ok(STAGE_STATUSES.has(stage.status), `${label} ${stage.key} status ${stage.status}`)
      assert.ok(stage.name && stage.headline, `${label} ${stage.key} copy`)
      assert.ok(Array.isArray(stage.facts) && stage.facts.length > 0, `${label} ${stage.key} facts`)
      for (const fact of stage.facts) {
        assert.ok(fact.label && String(fact.value).length > 0, `${label} ${stage.key} fact`)
      }
    }

    // boundary comparison rows
    assert.ok(result.boundaryRows.length >= 5, `${label} boundary rows`)
    for (const row of result.boundaryRows) {
      assert.ok(row.label && row.request && row.limit, `${label} boundary row copy`)
      assert.ok(['pass', 'warn', 'fail'].includes(row.verdict), `${label} row verdict`)
    }

    // delegation chain: root first, never widening the parent limit
    assert.ok(result.chain.length >= 2)
    assert.equal(result.chain[0].did, scenario.principal.did)
    assert.equal(result.chain[result.chain.length - 1].did, (scenario.subAgent || scenario.agent).did)
    for (const node of result.chain) assert.ok(node.limit && node.did && node.role)

    // risk score is the sum of the factor weights, and the band follows thresholds
    const sum = Number(result.factors.reduce((total, factor) => total + factor.weight, 0).toFixed(2))
    assert.equal(result.riskScore, sum, `${label} risk score is the sum of factors`)
    assert.ok(result.riskScore >= 0 && result.riskScore <= 1)
    const expectedBand = result.riskScore >= SCENARIO_THRESHOLDS.block ? '拦截区'
      : result.riskScore >= SCENARIO_THRESHOLDS.defer ? '转人工区'
        : result.riskScore >= SCENARIO_THRESHOLDS.throttle ? '限流区' : '放行区'
    assert.equal(result.riskBand, expectedBand)
    assert.equal(result.topFactor.weight, Math.max(...result.factors.map(factor => factor.weight)))

    // decision is a known one, with the copy the UI renders
    assert.ok(DECISION_META[result.decision], `${label} decision ${result.decision}`)
    assert.equal(result.decisionMeta, DECISION_META[result.decision])
    assert.ok(result.reason && result.reason.length > 8, `${label} decision reason`)
    assert.equal(result.passedStages, result.stages.filter(stage => stage.status === 'pass').length)
    assert.equal(result.totalStages, SCENARIO_STAGES.length)

    // signed trail closes with the decision itself
    assert.ok(result.timeline.length >= 3)
    assert.match(result.timeline[result.timeline.length - 1].title, /决策/)
    assert.equal(result.thresholds, SCENARIO_THRESHOLDS)
  }
})

test('blocked decisions always name the hard boundary they crossed', () => {
  for (const { scenario, variant, result } of allEvaluations()) {
    const label = `${scenario.id}/${variant.key}`
    if (result.decision !== 'BLOCK') continue
    const failing = result.stages.filter(stage => stage.status === 'block')
    assert.ok(failing.length >= 1, `${label} BLOCK must show a failing stage`)
    assert.ok(['delegation', 'policy', 'risk'].includes(failing[0].key), `${label} blocking stage`)
    const failedRow = result.boundaryRows.some(row => row.verdict === 'fail')
    assert.ok(failedRow, `${label} BLOCK must fail a boundary row`)
    assert.ok(result.riskScore >= SCENARIO_THRESHOLDS.throttle, `${label} risk is at least in the throttle band`)
  }
})

test('demo conditions cover every outcome the console can show', () => {
  const decisions = new Set(allEvaluations().map(row => row.result.decision))
  for (const decision of Object.keys(DECISION_META)) {
    assert.ok(decisions.has(decision), `no demo condition reaches ${decision}`)
  }
})

test('each scenario tells its own everyday story', () => {
  const expected = {
    'scn-family': { kind: '个人汇款', variants: { normal: 'ALLOW', 'over-limit': 'BLOCK', risky: 'BLOCK' } },
    'scn-api': { kind: '订阅购买', variants: { normal: 'ALLOW', 'over-limit': 'BLOCK', risky: 'DEFER' } },
    'scn-coffee': { kind: '日常消费', variants: { normal: 'ALLOW', 'over-limit': 'THROTTLE', risky: 'BLOCK' } },
    'scn-procure': { kind: '企业采购', variants: { normal: 'DEFER', 'over-limit': 'BLOCK', risky: 'BLOCK' } }
  }

  for (const scenario of SCENARIOS) {
    const spec = expected[scenario.id]
    assert.ok(spec, `unexpected scenario ${scenario.id}`)
    assert.equal(scenario.kind, spec.kind)
    for (const variant of scenario.variants) {
      assert.equal(evaluateScenario(scenario, variant.key).decision, spec.variants[variant.key], `${scenario.id}/${variant.key}`)
    }
  }

  // amounts stay believable for the story each scenario tells
  const family = scenarioPreview(scenarioById('scn-family'))
  const coffee = scenarioPreview(scenarioById('scn-coffee'))
  const procure = scenarioPreview(scenarioById('scn-procure'))
  assert.equal(family.currency, 'USD')
  assert.ok(family.amount >= 200 && family.amount <= 2000)
  assert.equal(coffee.currency, 'CNY')
  assert.ok(coffee.amount <= 100)
  assert.ok(procure.amount >= 10000)
})

test('risk factor details explain the number they contribute', () => {
  const flagged = evaluateScenario(scenarioById('scn-family'), 'risky')
  const payeeFactor = flagged.factors.find(factor => factor.key === 'payee')
  assert.ok(payeeFactor.weight >= 0.4)
  assert.match(payeeFactor.detail, /收款方异常/)

  const frequent = evaluateScenario(scenarioById('scn-coffee'), 'over-limit')
  const frequency = frequent.factors.find(factor => factor.key === 'frequency')
  assert.ok(frequency.weight > 0)
  assert.match(frequency.detail, /上限 4 笔/)

  const amount = evaluateScenario(scenarioById('scn-api'), 'over-limit').factors.find(factor => factor.key === 'amount')
  assert.ok(amount.weight >= 0.3)
  assert.match(amount.detail, /占单笔额度/)
})
