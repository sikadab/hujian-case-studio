/* 假模型服务：只实现 OpenAI 兼容的 POST /v1/<scenario>/chat/completions。
 * 用来在没有真 Key 的情况下把 AI 链路的成功/失败分支都跑一遍，
 * 看应用会不会报出看不懂的错、会不会卡住、会不会把错误吞掉。
 */
const http = require('node:http');

const PORT = Number(process.env.MOCK_PORT) || 4199;

const CASE_JSON = {
  主要诊断: '左侧股骨颈骨折',
  合并症: ['高血压'],
  一般资料: {
    姓名: '王秀兰', 年龄: '78', 性别: '女', 科室: '骨科', 职业: '退休教师',
    学历: '', 入院日期: '', 身高: '', 体重: '', 护理级别: '',
  },
  主诉: '跌倒后左髋部疼痛、活动受限 4 小时',
  现病史: '患者 4 小时前在家中跌倒，左髋部着地，当即疼痛、无法站立，急诊入院。',
  既往史: '高血压 10 年，规律服药；否认糖尿病、冠心病。',
  手术: '左侧人工股骨头置换术（入院第 2 天）',
  过敏史: '无',
  生命体征: { 体温: '36.7', 脉搏: '80', 呼吸: '18', 血压: '140/82', 血氧: '97', 疼痛评分: '4' },
  评估评分: { Morse: '60', Braden: '16', Barthel: '45', 营养风险: '3', 跌倒风险: '高风险' },
  护理措施: [{ 标题: '疼痛管理', 内容: ['术后第 1 天 NRS 4 分，按医嘱予镇痛并观察疗效。'] }],
  摘要: '【目的】总结 1 例 78 岁女性股骨颈骨折患者的围手术期护理体会。【方法】入院后完善评估，围绕跌倒、疼痛、血栓风险实施个体化护理。【结果】术后第 3 天未发生跌倒与压力性损伤。【结论】高龄骨折患者应重视风险筛查与安全防护。',
  关键词: ['股骨颈骨折', '跌倒风险', '围手术期护理'],
};

let tokenLimitHits = 0;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '600',
};

function send(res, status, body, extra = {}) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...CORS, ...extra });
  res.end(text);
}

function ok(res, content) {
  send(res, 200, {
    id: 'mock-' + Date.now(),
    model: 'mock-model',
    choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 1200, completion_tokens: 800, total_tokens: 2000 },
  });
}

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS);
    res.end();
    return;
  }
  const parts = req.url.split('/').filter(Boolean); // v1 / <scenario> / chat / completions
  const scenario = parts[1] || 'ok';

  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    let parsed = {};
    try { parsed = JSON.parse(body || '{}'); } catch (e) { /* 故意容忍 */ }
    const wanted = Number(parsed.max_tokens) || 0;

    switch (scenario) {
      case 'ok':
        ok(res, JSON.stringify(CASE_JSON));
        return;
      case 'genok':
        ok(res, JSON.stringify({
          护理措施: [
            {
              标题: '疼痛与舒适管理',
              内容: ['（AI 小节标记）术后每 4 小时复评 NRS 一次，评分 ≥4 分时按医嘱镇痛，给药后 30 分钟复评。'],
              子项: [{ 标题: '评估频次', 内容: ['术前每 8 小时一次，术后 48 小时内每 4 小时一次。'] }],
            },
            {
              标题: '跌倒防护',
              内容: ['（AI 小节标记）落实床档、呼叫器与陪护在位，首次下床执行三步法并由护士陪同。'],
            },
          ],
        }));
        return;
      case 'genempty':
        ok(res, JSON.stringify({ 护理措施: [] }));
        return;
      case 'shortjson':
        ok(res, JSON.stringify({ blocks: [{ type: 'h1', text: '病例介绍' }, { type: 'p', text: '太短了。' }] }));
        return;
      case 'reviseok': {
        // 要过应用的「内容够不够格」闸门：至少 1 个 h1、3 个 ≥20 字的段落、正文 ≥400 字
        const mk = (t) => `术后每 4 小时评估 NRS 评分一次，评分 ≥4 分时按医嘱予镇痛，并在给药后 30 分钟复评效果与不良反应。${t}`;
        ok(res, JSON.stringify({
          blocks: [
            { type: 'h1', text: '病例介绍' },
            { type: 'p', text: mk('患者王秀兰，女，78 岁，退休教师，因跌倒致左髋部疼痛、活动受限 4 小时急诊入院。') },
            { type: 'p', text: mk('X 线示左侧股骨颈骨折，入院第 2 天行左侧人工股骨头置换术，术后转入骨科病房继续观察。') },
            { type: 'h1', text: '疼痛管理' },
            { type: 'p', text: mk('疼痛评估贯穿术前与术后全程，采用数字评分法，并记录疼痛部位、性质与诱因。') },
            { type: 'p', text: mk('非药物措施包括患肢体位摆放、分散注意力与早期康复配合，减少因疼痛导致的制动。') },
            { type: 'h1', text: '跌倒防护' },
            { type: 'p', text: mk('入院 Morse 评分 60 分属高风险，床头悬挂警示标识，落实床档、呼叫器与陪护在位。') },
            { type: 'p', text: mk('首次下床执行三步法，由护士或家属全程陪同，避免体位性低血压导致跌倒。') },
            { type: 'h1', text: '讨论' },
            { type: 'p', text: mk('高龄骨折患者的疼痛管理需要固定的评估频次与明确的干预阈值，避免凭主观感觉给药。') },
            { type: 'p', text: mk('跌倒防护的关键在于把评估结果落到每一项可执行的动作上，而不是停留在评分表里。') },
          ],
        }));
        return;
      }
      case 'text':
        ok(res, '这是模型返回的一段纯文本，用来验证改写类调用。'.repeat(3));
        return;
      case 'badjson':
        ok(res, '抱歉，我无法按你要求的结构输出。');
        return;
      case 'empty':
        ok(res, '');
        return;
      case 's401':
        send(res, 401, { error: { message: 'Incorrect API key provided: sk-test', type: 'invalid_request_error' } });
        return;
      case 's402':
        send(res, 402, { error: { message: 'Insufficient Balance' } });
        return;
      case 's429':
        send(res, 429, { error: { message: 'Rate limit reached' } });
        return;
      case 's500':
        send(res, 500, { error: { message: 'internal server error' } });
        return;
      case 'html':
        res.writeHead(502, { 'Content-Type': 'text/html', ...CORS });
        res.end('<html><body>502 Bad Gateway</body></html>');
        return;
      case 'tokenlimit':
        if (wanted > 2048) {
          tokenLimitHits += 1;
          send(res, 400, { error: { message: 'max_tokens is too large: ' + wanted } });
        } else {
          ok(res, '降档后成功。tokenLimitHits=' + tokenLimitHits);
        }
        return;
      case 'slow': {
        setTimeout(() => ok(res, '慢响应但最终成功。'), 2500);
        return;
      }
      default:
        send(res, 404, { error: { message: 'unknown scenario ' + scenario } });
    }
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('mock llm on http://127.0.0.1:' + PORT + '/v1/<scenario>');
});
