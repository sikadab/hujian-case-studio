/* 护见 · 项目历程页
 *
 * 只做展示：把 assets/journey-data.js 里的数字画成页面。
 * 数据更新只改 journey-data.js，这里不写死任何数字。
 */

import { esc } from './core.js';
import { JOURNEY } from './journey-data.js';

const fmtInt = (n) => Number(n || 0).toLocaleString('zh-CN');
const fmtMoney = (n) => '¥' + Number(n || 0).toFixed(2);

function fmtTokens(n) {
  const v = Number(n || 0);
  if (v >= 1e8) return (v / 1e8).toFixed(2) + ' 亿';
  if (v >= 1e6) return (v / 1e6).toFixed(2) + 'M';
  if (v >= 1e3) return (v / 1e3).toFixed(1) + 'K';
  return String(v);
}

export function renderJourneyPage() {
  const j = JOURNEY;
  const t = j.total;
  const c = j.code;
  const hitRate = t.in + t.cr > 0 ? (t.cr / (t.in + t.cr)) * 100 : 0;
  const maxActive = Math.max(...j.days.map((d) => d.active), 0.01);
  const maxSteps = Math.max(...j.days.map((d) => d.steps), 1);

  return `
    <div class="page journey-page">
      <header class="page-head page-head-report">
        <div>
          <h1>项目历程</h1>
          <p>护见从 ${esc(j.range)} 的完整建设记录：时间花在哪、需求怎么变、修掉了什么、还剩什么风险。</p>
        </div>
        <div class="page-head-meta">统计于 <strong>${esc(j.generatedAt)}</strong></div>
      </header>

      <section class="jr-kpis" aria-label="总览">
        <div class="jr-kpi">
          <span class="jr-kpi-label">活跃工时</span>
          <strong class="jr-kpi-num">${t.activeHours.toFixed(2)}<em>h</em></strong>
          <span class="jr-kpi-sub">${j.sessions.length} 段会话 · ${fmtInt(t.turns)} 轮对话</span>
        </div>
        <div class="jr-kpi">
          <span class="jr-kpi-label">推理步 / 工具调用</span>
          <strong class="jr-kpi-num">${fmtInt(t.steps)}<em>步</em></strong>
          <span class="jr-kpi-sub">工具调用 ${fmtInt(t.tools)} 次</span>
        </div>
        <div class="jr-kpi">
          <span class="jr-kpi-label">费用合计</span>
          <strong class="jr-kpi-num">${fmtMoney(t.cny)}</strong>
          <span class="jr-kpi-sub">${fmtInt(t.calls)} 次模型调用</span>
        </div>
        <div class="jr-kpi">
          <span class="jr-kpi-label">代码新增</span>
          <strong class="jr-kpi-num">${fmtInt(c.added)}<em>行</em></strong>
          <span class="jr-kpi-sub">${c.commits} 次提交 · 删除 ${fmtInt(c.deleted)} 行</span>
        </div>
        <div class="jr-kpi">
          <span class="jr-kpi-label">输入 tokens</span>
          <strong class="jr-kpi-num">${fmtTokens(t.in)}</strong>
          <span class="jr-kpi-sub">输出 ${fmtTokens(t.out)}</span>
        </div>
        <div class="jr-kpi">
          <span class="jr-kpi-label">缓存读取</span>
          <strong class="jr-kpi-num">${fmtTokens(t.cr)}</strong>
          <span class="jr-kpi-sub">缓存命中率 ${hitRate.toFixed(1)}%</span>
        </div>
      </section>

      <section class="block">
        <div class="block-label">按天分布</div>
        <div class="jr-days">
          ${j.days.map((d) => `
            <div class="jr-day">
              <span class="jr-day-date">${esc(d.date)} <em>周${esc(d.week)}</em></span>
              <div class="jr-day-bar" aria-hidden="true"><span style="width:${((d.active / maxActive) * 100).toFixed(1)}%"></span></div>
              <span class="jr-day-val">${d.active.toFixed(2)}h · ${fmtInt(d.steps)} 步 · ${fmtMoney(d.cny)}</span>
            </div>
          `).join('')}
        </div>
        <p class="hint">柱长按当天活跃工时绘制（最长一天 ${maxActive.toFixed(2)}h）；步数最多的一天 ${fmtInt(maxSteps)} 步。活跃工时按相邻操作间隔超过 15 分钟即断开计算。</p>
      </section>

      <section class="block">
        <div class="block-label">七段会话明细</div>
        <div class="jr-scroll">
          <table class="jr-table">
            <thead>
              <tr>
                <th>会话</th><th>时间</th><th class="num">轮次</th><th class="num">步数</th>
                <th class="num">工具</th><th class="num">活跃</th><th class="num">费用</th>
              </tr>
            </thead>
            <tbody>
              ${j.sessions.map((s) => `
                <tr>
                  <td><strong>${esc(s.title)}</strong><span class="jr-id">${esc(s.id)}</span></td>
                  <td class="jr-when">${esc(s.first)}<br>${esc(s.last)}</td>
                  <td class="num">${fmtInt(s.turns)}</td>
                  <td class="num">${fmtInt(s.steps)}</td>
                  <td class="num">${fmtInt(s.tools)}</td>
                  <td class="num">${s.active.toFixed(2)}h</td>
                  <td class="num">${fmtMoney(s.cny)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </section>

      <section class="block">
        <div class="block-label">需求是怎么一步步变的</div>
        <ol class="jr-timeline">
          ${j.timeline.map((item) => `
            <li>
              <span class="jr-tl-date">${esc(item.date)}</span>
              <div>
                <strong>${esc(item.title)}</strong>
                <p>${esc(item.text)}</p>
              </div>
            </li>
          `).join('')}
        </ol>
      </section>

      <section class="block">
        <div class="block-label">已经修掉的问题</div>
        <ul class="jr-fixes">
          ${j.fixes.map((f) => `
            <li><strong>${esc(f.title)}</strong><span>${esc(f.text)}</span></li>
          `).join('')}
        </ul>
      </section>

      <section class="block">
        <div class="block-label">尚未处理的风险</div>
        <ul class="jr-risks">
          ${j.risks.map((r) => `
            <li>
              <span class="jr-risk-level is-${esc(r.level)}">${esc(r.level)}</span>
              <div><strong>${esc(r.title)}</strong><p>${esc(r.text)}</p></div>
            </li>
          `).join('')}
        </ul>
      </section>

      <section class="block">
        <div class="block-label">代码规模</div>
        <div class="jr-code">
          <div><span>跟踪文件</span><strong>${fmtInt(c.trackedFiles)}</strong></div>
          <div><span>JS 模块</span><strong>${c.jsModules} 个 · ${fmtInt(c.jsLines)} 行</strong></div>
          <div><span>样式文件</span><strong>${c.cssFiles} 个 · ${fmtInt(c.cssLines)} 行</strong></div>
          <div><span>脚本</span><strong>${c.scripts} 个 · ${fmtInt(c.scriptLines)} 行</strong></div>
        </div>
        <p class="hint">数字来自会话日志与费用台账自动汇总，代码行数取自 git numstat。数据源更新后重跑统计脚本，同步到 assets/journey-data.js 即可。</p>
      </section>
    </div>
  `;
}
