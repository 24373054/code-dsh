/**
 * Scenario model for the trust-platform console.
 *
 * The console's operator pages show the *result* of authorization (tasks,
 * approvals, settlements). This module adds the missing explanatory layer: four
 * everyday scenarios — a family remittance, an API subscription, a daily coffee,
 * and a supplier payment — that walk through the same seven-stage verification
 * pipeline (identity → credential → delegation boundary → policy → risk →
 * decision → signed record).
 *
 * Everything here is deterministic and side-effect free, so the UI can
 * re-evaluate a scenario instantly when the operator changes the demo
 * conditions, and tests can assert the engine's coherence without a browser.
 */

const DAY = 24 * 60

/** @returns {string} ISO timestamp `minutes` in the past. */
const ago = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString()

const CURRENCY_SYMBOL = { USD: '$', CNY: '¥', EUR: '€', HKD: 'HK$', GBP: '£' }

/**
 * Format an amount the way the console does (`$800.00`, `¥28.00`).
 * @param {number} amount
 * @param {string} currency
 * @returns {string}
 */
function money(amount, currency = 'USD') {
  const symbol = CURRENCY_SYMBOL[currency] || ''
  return `${symbol}${Number(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/**
 * Percentage label for a ratio.
 * @param {number} ratio
 * @returns {string}
 */
function pct(ratio) {
  return `${Math.round(ratio * 100)}%`
}

/** @param {number} value @param {number} lo @param {number} hi */
const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value))

/** Decision thresholds shared by every scenario (mirrors the governance policy). */
export const SCENARIO_THRESHOLDS = { throttle: 0.4, defer: 0.6, block: 0.8 }

/** Governance artefacts every scenario is evaluated against. */
export const SCENARIO_POLICY = 'policy-2026-10-30-001'
export const SCENARIO_MODEL = 'rules-2026-10-25-001'

/** Decision presentation shared by the gallery, the detail page and tests. */
export const DECISION_META = {
  ALLOW: { label: '放行', tone: 'success', next: '自动执行 · 无需人工介入', summary: '全部核验通过，交易在委托边界内自动完成。' },
  THROTTLE: { label: '限流', tone: 'info', next: '暂停当日自动执行 · 等待人工确认', summary: '频次或风险接近上限，先放慢自动执行。' },
  DEFER: { label: '转人工', tone: 'warn', next: '进入审批队列 · 等待人工复核', summary: '规则要求由人来确认，代理不能自行完成。' },
  BLOCK: { label: '拦截', tone: 'danger', next: '请求被拒绝 · 代理收到边界提示', summary: '越过硬边界或命中高风险规则，请求在提交前被拦下。' }
}

/** Ordered verification stages; the UI renders them as one pipeline. */
export const SCENARIO_STAGES = [
  { key: 'identity', name: '身份核验', short: '身份', icon: 'user', desc: '确认发起请求的代理是谁、是否在册' },
  { key: 'credential', name: '凭证核验', short: '凭证', icon: 'key', desc: '确认代理持有的授权凭证真实有效' },
  { key: 'delegation', name: '委托边界', short: '边界', icon: 'branch', desc: '对照授权链的额度、动作与收款方边界' },
  { key: 'policy', name: '策略规则', short: '策略', icon: 'scale', desc: '检查已发布的治理策略与频次规则' },
  { key: 'risk', name: '风险评分', short: '风险', icon: 'activity', desc: '综合金额、收款方与历史行为给出分数' },
  { key: 'decision', name: '决策执行', short: '决策', icon: 'shield', desc: '按阈值给出放行、限流、转人工或拦截' },
  { key: 'record', name: '签名留痕', short: '留痕', icon: 'lock', desc: '事件签名并锚定，事后无法篡改' }
]

/**
 * The four demo scenarios, in gallery order.
 *
 * `variants` describes the demo conditions the operator can switch between; the
 * first variant is the "normal" story shown on the gallery card.
 */
export const SCENARIOS = [
  {
    id: 'scn-family',
    kind: '个人汇款',
    kindTone: 'info',
    icon: 'send',
    title: '给家人的跨境生活费',
    story: '林女士在新加坡读书。她的家庭助理代理每月把 800 美元生活费汇到她的实名账户，不需要每次手动操作。',
    highlight: '个人也能给代理设定硬边界：超出额度、收款方异常都会在提交前被拦下。',
    purpose: '本月生活费',
    amount: 800,
    currency: 'USD',
    cadence: '每月 1 次',
    requestTime: '10:24',
    principal: { name: '林岚', role: '授权人 · 个人账户', did: 'did:trust:linhouse:owner-01' },
    agent: { name: '家庭助理代理 · 小满', role: '执行代理', did: 'did:trust:linhouse:assistant-01' },
    payee: { name: '林女士 · 新加坡', note: '已实名 · 常用收款人', onFlag: 'block' },
    credential: { type: '个人代理授权凭证', issuer: '信任根 · linhouse', expires: '2027-03-31' },
    boundary: {
      singleLimit: 1000,
      dailyLimit: 1000,
      autoApprove: 1000,
      perDay: 1,
      actions: ['转账', '查询余额'],
      payees: ['已实名常用收款人'],
      window: '每日 08:00–22:00'
    },
    variants: [
      { key: 'normal', label: '正常汇款' },
      { key: 'over-limit', label: '超出额度', request: { amount: 1600 } },
      { key: 'risky', label: '收款方异常', request: { payeeFlagged: true } }
    ]
  },
  {
    id: 'scn-api',
    kind: '订阅购买',
    kindTone: 'success',
    icon: 'sparkles',
    title: '购买模型 API 额度',
    story: '一个三人小团队让开发助理代理按月续费模型 API。商户域名、金额和凭证都必须与登记信息一致，续费才生效。',
    highlight: '凭证 + 商户白名单，防止自动续费被陌生站点劫持。',
    purpose: '模型 API 月度套餐',
    amount: 1200,
    currency: 'CNY',
    cadence: '每月自动续费',
    requestTime: '09:06',
    principal: { name: '研习社 · 陈屿', role: '授权人 · 团队负责人', did: 'did:trust:yanxishe:owner-01' },
    agent: { name: '开发助理代理 · 小栈', role: '执行代理', did: 'did:trust:yanxishe:dev-assistant-01' },
    merchant: { label: '云梯 AI · api.yunti-ai.com', reference: 'api.yunti-ai.com', onChange: 'review' },
    payee: { name: '云梯 AI 科技', note: '已登记商户 · 对公账户', onFlag: 'block' },
    credential: { type: '开发者代理凭证', issuer: '信任根 · yanxishe', expires: '2027-01-31' },
    boundary: {
      singleLimit: 2000,
      dailyLimit: 3000,
      autoApprove: 2000,
      perDay: 2,
      actions: ['订阅', '续费'],
      payees: ['已登记商户'],
      window: '每日 06:00–24:00'
    },
    variants: [
      { key: 'normal', label: '正常续费' },
      { key: 'over-limit', label: '超出额度', request: { amount: 3600 } },
      { key: 'risky', label: '商户变更', request: { merchantChanged: true } }
    ]
  },
  {
    id: 'scn-coffee',
    kind: '日常消费',
    kindTone: 'warn',
    icon: 'card',
    title: '每天一杯咖啡',
    story: '周明让生活助理代理每天在楼下的咖啡店点一杯美式。小额、高频、固定门店——这正是最容易被滥用的授权，也最需要规则。',
    highlight: '小额高频靠频次规则守住：一天超过 4 杯自动变成人工确认。',
    purpose: '当日咖啡',
    amount: 28,
    currency: 'CNY',
    cadence: '每天最多 4 杯',
    requestTime: '08:41',
    principal: { name: '周明', role: '授权人 · 个人日常账户', did: 'did:trust:zhouming:owner-01' },
    agent: { name: '生活助理代理 · 小豆', role: '执行代理', did: 'did:trust:zhouming:life-assistant-01' },
    merchant: { label: '青山咖啡 · 门店码 8821', reference: 'store.8821.qingshan', onChange: 'block' },
    payee: { name: '青山咖啡（楼下店）', note: '常用门店 · 已实名', onFlag: 'block' },
    credential: { type: '生活代理凭证', issuer: '信任根 · zhouming', expires: '2026-12-31' },
    boundary: {
      singleLimit: 50,
      dailyLimit: 100,
      autoApprove: 50,
      perDay: 4,
      actions: ['扫码点单', '查询余额'],
      payees: ['常用门店'],
      window: '每日 07:00–10:00'
    },
    variants: [
      { key: 'normal', label: '正常点单' },
      { key: 'over-limit', label: '一天第 6 杯', request: { perDayCount: 6 } },
      { key: 'risky', label: '陌生门店', request: { merchantChanged: true } }
    ]
  },
  {
    id: 'scn-procure',
    kind: '企业采购',
    kindTone: 'neutral',
    icon: 'building',
    title: '供应商尾款结算',
    story: '星桥支付向供应商云帆贸易支付 48,000 美元尾款。财务负责人把额度逐级缩小后交给采购代理，再由物流子代理跟进——金额较大，规则要求人来确认。',
    highlight: '多级委托链，额度逐级收窄；大额交易默认转人工。',
    purpose: '电子元器件采购尾款',
    amount: 48000,
    currency: 'USD',
    cadence: '按合同节点',
    requestTime: '14:12',
    principal: { name: '周明 · 财务负责人', role: '授权人 · 星桥支付', did: 'did:trust:starbridge.pay:cfo-01' },
    agent: { name: '采购代理 · 阿澈', role: '一级代理', did: 'did:trust:starbridge.pay:procurement-01' },
    subAgent: { name: '物流子代理 · 阿泽', role: '二级代理', did: 'did:trust:starbridge.pay:logistics-01' },
    payee: { name: '云帆贸易', note: '合同供应商 · 对公账户', onFlag: 'block' },
    credential: { type: '企业代理授权凭证', issuer: '信任根 · starbridge.pay', expires: '2027-06-30' },
    boundary: {
      singleLimit: 60000,
      dailyLimit: 100000,
      autoApprove: 20000,
      perDay: 3,
      actions: ['转账', '查询余额'],
      payees: ['合同供应商'],
      window: '工作日 09:00–18:00'
    },
    variants: [
      { key: 'normal', label: '正常结算' },
      { key: 'over-limit', label: '超出额度', request: { amount: 78000 } },
      { key: 'risky', label: '账户变更', request: { payeeFlagged: true } }
    ]
  }
]

/**
 * @param {string} id
 * @returns {object|null}
 */
export function scenarioById(id) {
  return SCENARIOS.find(item => item.id === id) || null
}

/**
 * @param {object} scenario
 * @param {string} [key]
 * @returns {object}
 */
export function variantOf(scenario, key) {
  return scenario.variants.find(item => item.key === key) || scenario.variants[0]
}

/** Risk-band label for a score. */
function bandLabel(score) {
  if (score >= SCENARIO_THRESHOLDS.block) return '拦截区'
  if (score >= SCENARIO_THRESHOLDS.defer) return '转人工区'
  if (score >= SCENARIO_THRESHOLDS.throttle) return '限流区'
  return '放行区'
}

/**
 * Evaluate one scenario under one demo variant.
 *
 * The function derives every stage, boundary row, risk factor and decision from
 * the scenario's declared limits and the variant's request, so the explanatory
 * visuals and the stated decision can never disagree.
 *
 * @param {object} scenario
 * @param {string} [variantKey]
 * @returns {object} evaluation result consumed by the scenario pages
 */
export function evaluateScenario(scenario, variantKey) {
  const variant = variantOf(scenario, variantKey)
  const request = variant.request || {}
  const boundary = scenario.boundary
  const amount = request.amount ?? scenario.amount
  const perDayCount = request.perDayCount ?? Math.max(1, Math.min(boundary.perDay, 2))
  const payeeFlagged = Boolean(request.payeeFlagged)
  const merchantChanged = Boolean(request.merchantChanged)
  const currency = scenario.currency

  const ratio = amount / boundary.singleLimit
  const amountExceeded = amount > boundary.singleLimit
  const dailyExceeded = amount > boundary.dailyLimit
  const freqExceeded = perDayCount > boundary.perDay
  const merchantBlocked = Boolean(scenario.merchant) && merchantChanged && scenario.merchant.onChange === 'block'
  const merchantReview = Boolean(scenario.merchant) && merchantChanged && scenario.merchant.onChange === 'review'
  const payeeBlocked = payeeFlagged && scenario.payee.onFlag === 'block'
  const needsReview = amount > boundary.autoApprove

  /* ---------- risk factors ---------- */
  const factors = []
  factors.push({
    key: 'amount',
    label: '金额与授权额度',
    weight: amountExceeded ? 0.30 : ratio >= 0.7 ? 0.16 : 0.06,
    detail: `单笔 ${money(amount, currency)} · 占单笔额度 ${pct(ratio)}`
  })
  if (scenario.merchant) {
    factors.push({
      key: 'merchant',
      label: '商户与域名核验',
      weight: merchantChanged ? (scenario.merchant.onChange === 'block' ? 0.45 : 0.40) : 0.05,
      detail: merchantChanged
        ? `商户标识与登记记录不一致：${scenario.merchant.label}`
        : `${scenario.merchant.label} · 与登记信息一致`
    })
  }
  factors.push({
    key: 'payee',
    label: '收款方可信度',
    weight: payeeFlagged ? 0.45 : 0.05,
    detail: payeeFlagged ? `收款方异常：${scenario.payee.name}` : `${scenario.payee.name} · ${scenario.payee.note}`
  })
  factors.push({
    key: 'frequency',
    label: '频次与时段',
    weight: freqExceeded ? 0.20 : 0.04,
    detail: `当日第 ${perDayCount} 笔 / 上限 ${boundary.perDay} 笔 · ${scenario.requestTime}`
  })
  factors.push({
    key: 'history',
    label: '历史履约',
    weight: needsReview ? 0.14 : 0.05,
    detail: needsReview
      ? `历史无异常，但金额超过自动放行上限 ${money(boundary.autoApprove, currency)}`
      : '近 90 天无异常，无争议记录'
  })
  const riskScore = Number(clamp(factors.reduce((sum, item) => sum + item.weight, 0), 0, 1).toFixed(2))
  const riskBand = bandLabel(riskScore)
  const topFactor = [...factors].sort((left, right) => right.weight - left.weight)[0]

  /* ---------- delegation stage ---------- */
  const delegationStatus = amountExceeded || dailyExceeded ? 'block' : 'pass'
  const delegationResult = amountExceeded
    ? `超出单笔额度 ${money(boundary.singleLimit, currency)}，硬边界不允许越过`
    : dailyExceeded
      ? `超出每日累计额度 ${money(boundary.dailyLimit, currency)}`
      : `在 ${money(boundary.singleLimit, currency)} 单笔额度内，链上无失效节点`

  /* ---------- policy stage ---------- */
  let policyStatus = 'pass'
  let policyRule = '未命中额外规则'
  if (payeeBlocked) {
    policyStatus = 'block'
    policyRule = '命中规则：收款方在风险名单内 → 直接拦截'
  } else if (merchantBlocked) {
    policyStatus = 'block'
    policyRule = '命中规则：商户标识与登记信息不一致 → 直接拦截'
  } else if (needsReview || merchantReview) {
    policyStatus = 'defer'
    policyRule = needsReview
      ? `命中规则：大额交易（> ${money(boundary.autoApprove, currency)}）默认转人工`
      : '命中规则：商户信息发生变更 → 转人工确认'
  } else if (freqExceeded) {
    policyStatus = 'warn'
    policyRule = `命中规则：当日频次超过自动执行上限（${boundary.perDay} 笔）→ 限流`
  }

  /* ---------- risk stage ---------- */
  const riskStatus = riskScore >= SCENARIO_THRESHOLDS.block
    ? 'block'
    : riskScore >= SCENARIO_THRESHOLDS.defer
      ? 'defer'
      : riskScore >= SCENARIO_THRESHOLDS.throttle
        ? 'warn'
        : 'pass'

  /* ---------- decision ---------- */
  let decision = 'ALLOW'
  let cause = 'passed'
  if (delegationStatus === 'block') {
    decision = 'BLOCK'
    cause = 'delegation'
  } else if (payeeBlocked || merchantBlocked) {
    decision = 'BLOCK'
    cause = payeeBlocked ? 'payee' : 'merchant'
  } else if (riskScore >= SCENARIO_THRESHOLDS.block) {
    decision = 'BLOCK'
    cause = 'risk'
  } else if (needsReview || merchantReview || riskScore >= SCENARIO_THRESHOLDS.defer) {
    decision = 'DEFER'
    cause = needsReview ? 'size' : merchantReview ? 'merchant-change' : 'risk'
  } else if (freqExceeded || riskScore >= SCENARIO_THRESHOLDS.throttle) {
    decision = 'THROTTLE'
    cause = freqExceeded ? 'frequency' : 'risk'
  }

  const reasons = {
    passed: '身份、凭证、委托边界、策略与风险全部通过。',
    delegation: `本次 ${money(amount, currency)} 超出委托链允许的单笔额度 ${money(boundary.singleLimit, currency)}，请求在提交前被拦下。`,
    payee: '收款方命中高风险名单，按策略直接拦截。',
    merchant: '商户标识与登记信息不一致，按策略直接拦截。',
    risk: `风险评分 ${riskScore.toFixed(2)} 达到拦截阈值 ${SCENARIO_THRESHOLDS.block}。`,
    size: `金额 ${money(amount, currency)} 超过自动放行上限 ${money(boundary.autoApprove, currency)}，规则要求人工确认。`,
    'merchant-change': '商户信息发生变更，规则要求人工确认后才能继续。',
    frequency: `当日第 ${perDayCount} 笔超过自动执行上限（${boundary.perDay} 笔），本次暂停自动下单。`
  }

  const decisionMeta = DECISION_META[decision]
  const decisionStatus = decision === 'BLOCK' ? 'block' : decision === 'DEFER' ? 'defer' : decision === 'THROTTLE' ? 'warn' : 'pass'

  /* ---------- stage details ---------- */
  const stages = [
    {
      key: 'identity',
      status: 'pass',
      headline: '代理身份在册，请求由私钥签名',
      facts: [
        { label: '发起代理', value: scenario.agent.name },
        { label: '授权主体', value: scenario.principal.name },
        { label: '代理 DID', value: scenario.agent.did },
        { label: '签名密钥', value: 'Ed25519 · 主密钥（未退役）' }
      ]
    },
    {
      key: 'credential',
      status: 'pass',
      headline: '授权凭证有效，未过期、未吊销',
      facts: [
        { label: '凭证类型', value: scenario.credential.type },
        { label: '签发方', value: scenario.credential.issuer },
        { label: '有效期至', value: scenario.credential.expires },
        { label: '校验结果', value: '签名有效 · 未被吊销' }
      ]
    },
    {
      key: 'delegation',
      status: delegationStatus,
      headline: delegationStatus === 'block' ? '请求超出委托边界' : '在委托边界之内',
      facts: [
        { label: '委托链', value: [scenario.principal.name, scenario.agent.name, scenario.subAgent?.name].filter(Boolean).join(' → ') },
        { label: '单笔额度', value: money(boundary.singleLimit, currency) },
        { label: '每日额度', value: money(boundary.dailyLimit, currency) },
        { label: '允许动作', value: boundary.actions.join(' / ') },
        { label: '允许收款方', value: boundary.payees.join(' / ') },
        { label: '校验结果', value: delegationResult }
      ]
    },
    {
      key: 'policy',
      status: policyStatus,
      headline: policyStatus === 'pass' ? '未命中额外规则' : policyRule.replace('命中规则：', ''),
      facts: [
        { label: '策略版本', value: SCENARIO_POLICY },
        { label: '风险模型', value: SCENARIO_MODEL },
        { label: '命中规则', value: policyRule },
        { label: '频次', value: `当日第 ${perDayCount} 笔 / 上限 ${boundary.perDay} 笔` },
        { label: '执行时段', value: `${scenario.requestTime} · 允许 ${boundary.window}` }
      ]
    },
    {
      key: 'risk',
      status: riskStatus,
      headline: `风险评分 ${riskScore.toFixed(2)} · ${riskBand}`,
      facts: [
        { label: '风险评分', value: riskScore.toFixed(2) },
        { label: '决策阈值', value: `限流 ${SCENARIO_THRESHOLDS.throttle} · 转人工 ${SCENARIO_THRESHOLDS.defer} · 拦截 ${SCENARIO_THRESHOLDS.block}` },
        { label: '主要因子', value: `${topFactor.label}（+${topFactor.weight.toFixed(2)}）` },
        { label: '评分结果', value: riskBand }
      ]
    },
    {
      key: 'decision',
      status: decisionStatus,
      headline: `${decisionMeta.label} · ${decisionMeta.next}`,
      facts: [
        { label: '决策', value: decisionMeta.label },
        { label: '原因', value: reasons[cause] },
        { label: '处理方式', value: decisionMeta.next },
        { label: '需要人工', value: decision === 'DEFER' ? '是 · 进入审批队列' : '否' }
      ]
    },
    {
      key: 'record',
      status: 'pass',
      headline: '事件已签名并锚定，可随时回放',
      facts: [
        { label: '事件编号', value: `evt_${scenario.id.replace('scn-', '')}_${variant.key}` },
        { label: '事件签名', value: 'Ed25519 · 校验通过' },
        { label: '存证状态', value: '已锚定 · 不可篡改' },
        { label: '保留期', value: '永久 · 支持任意三方复核' }
      ]
    }
  ].map(stage => ({
    ...stage,
    ...(SCENARIO_STAGES.find(meta => meta.key === stage.key) || {})
  }))

  /* ---------- boundary comparison rows ---------- */
  const boundaryRows = [
    {
      label: '单笔金额',
      request: money(amount, currency),
      limit: money(boundary.singleLimit, currency),
      verdict: amountExceeded ? 'fail' : 'pass',
      note: amountExceeded ? '硬边界：不可越过' : '在额度内'
    },
    {
      label: '每日累计',
      request: money(amount, currency),
      limit: money(boundary.dailyLimit, currency),
      verdict: dailyExceeded ? 'fail' : 'pass',
      note: dailyExceeded ? '超出每日额度' : '在额度内'
    },
    {
      label: '允许动作',
      request: '付款 / 转账',
      limit: boundary.actions.join(' / '),
      verdict: 'pass',
      note: '动作在授权范围内'
    },
    {
      label: '收款方',
      request: scenario.payee.name,
      limit: boundary.payees.join(' / '),
      verdict: payeeFlagged ? 'fail' : 'pass',
      note: payeeFlagged ? '命中风险名单' : '在常用白名单内'
    },
    ...(scenario.merchant
      ? [{
        label: '商户核验',
        request: scenario.merchant.label,
        limit: '登记商户白名单',
        verdict: merchantChanged ? 'fail' : 'pass',
        note: merchantChanged ? '商户标识与登记信息不一致' : '与登记信息一致'
      }]
      : []),
    {
      label: '单日频次',
      request: `${perDayCount} 笔`,
      limit: `${boundary.perDay} 笔`,
      verdict: freqExceeded ? 'warn' : 'pass',
      note: freqExceeded ? '超过自动执行上限' : '在频次范围内'
    },
    {
      label: '执行时段',
      request: `${scenario.requestTime}`,
      limit: boundary.window,
      verdict: 'pass',
      note: '在允许时段内'
    }
  ]

  /* ---------- delegation chain ---------- */
  const chain = [
    {
      name: scenario.principal.name,
      role: scenario.principal.role,
      did: scenario.principal.did,
      limit: money(boundary.singleLimit, currency),
      limitNote: '原始授权'
    },
    {
      name: scenario.agent.name,
      role: scenario.agent.role,
      did: scenario.agent.did,
      limit: money(boundary.singleLimit, currency),
      limitNote: '单笔额度未放大'
    },
    ...(scenario.subAgent
      ? [{
        name: scenario.subAgent.name,
        role: scenario.subAgent.role,
        did: scenario.subAgent.did,
        limit: money(boundary.singleLimit, currency),
        limitNote: '与上级相同，不放大'
      }]
      : [])
  ].map((node, index, list) => ({
    ...node,
    narrowed: index === 0 ? null : '不放大上级额度'
  }))

  /* ---------- signed timeline ---------- */
  const recordTone = decision === 'ALLOW' ? 'success' : decision === 'BLOCK' ? 'danger' : decision === 'DEFER' ? 'warn' : 'info'
  const timeline = [
    {
      at: ago(6 * DAY),
      title: '委托登记',
      detail: `${scenario.principal.name} 向 ${scenario.agent.name} 授予委托，单笔额度 ${money(boundary.singleLimit, currency)}，每日最多 ${boundary.perDay} 笔。`,
      tone: 'neutral'
    },
    {
      at: ago(5 * DAY),
      title: '凭证签发',
      detail: `${scenario.credential.type}由 ${scenario.credential.issuer} 签发，有效期至 ${scenario.credential.expires}。`,
      tone: 'neutral'
    },
    {
      at: ago(2),
      title: '本次请求',
      detail: `代理提交 ${money(amount, currency)} 付款请求：${scenario.purpose}，收款方 ${scenario.payee.name}。`,
      tone: 'info'
    },
    {
      at: ago(1),
      title: `决策 · ${decisionMeta.label}`,
      detail: `${reasons[cause]} 事件已签名并锚定，可回放。`,
      tone: recordTone
    }
  ]

  return {
    scenario,
    variant,
    variantKey: variant.key,
    variantLabel: variant.label,
    amount,
    currency,
    requestTime: scenario.requestTime,
    stages,
    boundaryRows,
    chain,
    riskScore,
    riskBand,
    factors,
    topFactor,
    decision,
    decisionMeta,
    decisionStatus,
    cause,
    reason: reasons[cause],
    passedStages: stages.filter(stage => stage.status === 'pass').length,
    totalStages: stages.length,
    timeline,
    thresholds: SCENARIO_THRESHOLDS
  }
}

/**
 * Gallery preview for one scenario: its normal-variant evaluation.
 * @param {object} scenario
 * @returns {object}
 */
export function scenarioPreview(scenario) {
  return evaluateScenario(scenario, scenario.variants[0].key)
}
