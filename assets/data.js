/* 护见 · 护理个案工坊 — 领域知识与示例数据 */

export const FOCUS_OPTIONS = [
  { id: 'safety', label: '安全防护', desc: '跌倒、压力性损伤、管路与用药安全' },
  { id: 'pain', label: '疼痛管理', desc: '评估、镇痛与舒适护理' },
  { id: 'nutrition', label: '营养支持', desc: '摄入、代谢与伤口愈合' },
  { id: 'rehab', label: '早期康复', desc: '活动、自理与功能恢复' },
  { id: 'psych', label: '心理支持', desc: '情绪、家庭与沟通' },
  { id: 'chronic', label: '慢病管理', desc: '共病、用药与自我管理' },
  { id: 'continuity', label: '延续护理', desc: '出院准备与随访衔接' }
];

export const STYLE_OPTIONS = [
  {
    id: 'academic',
    label: '学术规范',
    desc: '结构完整、术语规范，适合个案报告与评审'
  },
  {
    id: 'briefing',
    label: '汇报精炼',
    desc: '重点前置、表达凝练，适合晨会与护理查房'
  },
  {
    id: 'reflective',
    label: '教学反思',
    desc: '突出决策依据与反思提问，适合教学讨论'
  }
];

export const LAYOUT_OPTIONS = [
  {
    id: 'minimal',
    label: '简约',
    kicker: 'MINIMAL',
    desc: '细线、无衬线正文、去掉装饰。信息密度高，适合内部阅读与快速打印。'
  },
  {
    id: 'classic',
    label: '学术',
    kicker: 'CLASSIC',
    desc: '宋体正文与编号章节，保留完整封面和风险卡片，适合个案报告与评审。'
  },
  {
    id: 'editorial',
    label: '杂志',
    kicker: 'EDITORIAL',
    desc: '深色封面、大标题、强调色侧栏，阅读节奏更像一篇护理特稿。'
  },
  {
    id: 'exquisite',
    label: '典藏',
    kicker: 'HEIRLOOM',
    desc: '双线封面、暖金细边与装饰性章节页，适合装订成册或正式展示。'
  }
];

export const DEVICE_OPTIONS = [
  '外周静脉留置针',
  '中心静脉导管',
  '导尿管',
  '胃管',
  '腹腔/切口引流管',
  '氧疗',
  '无创通气',
  '人工气道'
];

export const MOBILITY_OPTIONS = ['自主行走', '需协助行走', '床旁活动', '卧床'];
export const CONSCIOUSNESS_OPTIONS = ['清醒', '嗜睡', '意识模糊', '镇静状态'];
export const MOOD_OPTIONS = ['平静', '焦虑', '低落', '恐惧', '易激惹'];
export const SLEEP_OPTIONS = ['良好', '一般', '差'];
export const COGNITION_OPTIONS = ['正常', '轻度下降', '明显下降'];
export const ECONOMY_OPTIONS = ['无压力', '一般', '有压力'];
export const LITERACY_OPTIONS = ['较高', '一般', '较低'];
export const RESIDENCE_OPTIONS = ['与家人同住', '独居', '养老机构', '其他'];
export const CAREGIVER_OPTIONS = ['配偶', '子女', '护工', '无固定照护者', '其他'];
export const EDUCATION_OPTIONS = ['小学及以下', '初中', '高中/中专', '大专及以上'];

export const PRIORITY_META = {
  1: { label: '首优', note: '危及生命或生理稳定，需优先处理' },
  2: { label: '中优', note: '影响安全、舒适或功能，需重点干预' },
  3: { label: '次优', note: '促进自理与康复，贯穿护理过程' },
  4: { label: '支持', note: '心理与教育需求，需持续支持' }
};

export const RISK_TOOL_INFO = [
  {
    name: 'Morse 跌倒风险评估量表',
    short: 'Morse',
    ranges: '0–24 分低风险；25–44 分中风险；≥45 分高风险。',
    use: '用于成人住院患者跌倒风险筛查，分数越高风险越高。'
  },
  {
    name: 'Braden 压力性损伤评估量表',
    short: 'Braden',
    ranges: '19–23 分无风险；15–18 分低风险；13–14 分中风险；10–12 分高风险；≤9 分极高风险。',
    use: '从感知、潮湿、活动、移动、营养、摩擦剪切六个维度评估。'
  },
  {
    name: 'Barthel 指数（ADL）',
    short: 'Barthel',
    ranges: '100 分独立；61–99 分轻度依赖；41–60 分中度依赖；≤40 分重度依赖。',
    use: '评估进食、洗澡、修饰、穿衣、排便等日常生活活动能力。'
  },
  {
    name: '数字评分法（NRS）',
    short: 'NRS',
    ranges: '0 分无痛；1–3 分轻度；4–6 分中度；7–10 分重度。',
    use: '由患者自评过去 24 小时内最典型的疼痛强度。'
  }
];

const group = (ctx, id) => ctx.groups.includes(id);
const comorbid = (ctx, label) => ctx.comorbids.includes(label);
const hasDevice = (ctx, label) => ctx.devices.includes(label);
const diabetesContext = (ctx) => ctx.groups.includes('diabetes') || ctx.comorbids.includes('糖尿病');
const hypertensionContext = (ctx) => ctx.comorbids.includes('高血压') || /高血压/.test(ctx.allText || '');
const textHas = (ctx, pattern) => pattern.test(ctx.allText);

const hasValue = (value) => value !== null && value !== undefined && value !== '' && !Number.isNaN(Number(value));

const painPhrase = (ctx) => {
  if (!hasValue(ctx.vitals.pain)) return '';
  return `NRS ${ctx.vitals.pain} 分`;
};

/* ------------------------------------------------------------------ */
/* 护理诊断定义                                                       */
/* ------------------------------------------------------------------ */

export const DIAGNOSIS_DEFS = [
  {
    id: 'pain',
    label: '急性疼痛',
    shortLabel: '疼痛',
    domain: '舒适',
    priority: 2,
    focus: ['pain'],
    assess(ctx) {
      const pain = Number(ctx.vitals.pain);
      const reasons = [];
      let score = 0;
      if (hasValue(ctx.vitals.pain)) {
        if (pain >= 7) { score = 98; reasons.push(`NRS ${pain} 分，重度疼痛`); }
        else if (pain >= 4) { score = 92; reasons.push(`NRS ${pain} 分，中度疼痛`); }
        else if (pain >= 1) { score = 72; reasons.push(`NRS ${pain} 分，轻度疼痛`); }
      }
      if (ctx.surgery) {
        score = Math.max(score, 72);
        reasons.push(ctx.surgeryName ? `${ctx.surgeryName}` : '存在手术创伤');
      }
      if (group(ctx, 'hip') || group(ctx, 'cancer')) {
        score = Math.max(score, 66);
        reasons.push(group(ctx, 'hip') ? '骨折创伤及体位受限' : '肿瘤疾病相关疼痛');
      }
      if (!score && textHas(ctx, /疼痛|痛|酸胀/)) {
        score = 58;
        reasons.push('病史中记录疼痛相关主诉');
      }
      return { score, reasons };
    },
    related(ctx) {
      if (ctx.surgery) return '与手术创伤、组织损伤及炎性反应有关';
      if (group(ctx, 'hip')) return '与骨折创伤、局部组织损伤及活动受限有关';
      if (group(ctx, 'cancer')) return '与肿瘤浸润、治疗相关损伤及个体痛阈有关';
      return '与原发疾病引起的组织损伤及炎性反应有关';
    },
    goal() {
      return '患者疼痛 NRS 评分控制在 ≤3 分，能够完成深呼吸、有效咳嗽及床上翻身，夜间睡眠不因疼痛中断。';
    },
    individualized(ctx) {
      if (hypertensionContext(ctx)) {
        return '本例合并高血压，疼痛可引起交感神经兴奋和血压升高，镇痛同时需同步观察血压与心率变化。';
      }
      if (diabetesContext(ctx)) {
        return '本例合并糖尿病，疼痛应激可影响血糖稳定，应将疼痛评分与血糖监测结果联合观察。';
      }
      if (ctx.age >= 75) {
        return '患者高龄，对镇痛药物不良反应更敏感，应从小剂量、密切观察做起，并同步防范跌倒与谵妄。';
      }
      return '本例疼痛与活动、呼吸训练相互影响，应以“评估—干预—再评估”的闭环管理保持疼痛可控。';
    },
    measures(ctx) {
      const surgeryNote = ctx.surgery
        ? '咳嗽、翻身及下床前指导患者用双手或软枕按压切口，减少牵拉痛。'
        : '协助调整舒适体位，避免因疼痛限制呼吸和活动。';
      return [
        {
          text: '入院 8 小时内完成首次疼痛评估，之后每 4 小时或按需评估，记录部位、性质、强度、持续时间及诱因；疼痛评分变化时随时复评。',
          evidence: '动态评估是疼痛管理与镇痛方案调整的前提。'
        },
        {
          text: '遵医嘱实施多模式镇痛，观察镇痛效果及恶心、呕吐、便秘、过度镇静、呼吸抑制等不良反应，及时反馈医生。',
          evidence: '多模式镇痛可在增强镇痛效果的同时减少单一药物不良反应。'
        },
        {
          text: surgeryNote,
          evidence: '非药物措施可降低活动相关疼痛，促进早期呼吸训练与康复。'
        },
        {
          text: '指导患者使用 0–10 数字评分法主动报告疼痛，纠正“忍痛”观念；解释疼痛可控性，减少焦虑。',
          evidence: '患者参与评估可提高疼痛表达的准确性，避免疼痛被低估。'
        },
        {
          text: '集中安排治疗与护理操作，保障夜间休息；疼痛影响睡眠时及时评估并调整干预。',
          evidence: '睡眠与疼痛相互放大，夜间疼痛控制是舒适护理的重要环节。'
        }
      ];
    },
    eval() {
      return '患者 NRS 评分 ≤3 分，深呼吸、有效咳嗽及翻身时疼痛可耐受，夜间睡眠时间与质量改善。';
    }
  },

  {
    id: 'fall',
    label: '有跌倒的危险',
    shortLabel: '跌倒风险',
    domain: '安全',
    priority: 2,
    focus: ['safety'],
    assess(ctx) {
      const reasons = [];
      let score = 0;
      const morse = Number(ctx.scores.morse);
      if (hasValue(ctx.scores.morse)) {
        if (morse >= 45) { score = 96; reasons.push(`Morse ${morse} 分（高风险）`); }
        else if (morse >= 25) { score = 78; reasons.push(`Morse ${morse} 分（中风险）`); }
        else { score = 35; reasons.push(`Morse ${morse} 分（低风险）`); }
      }
      if (ctx.age >= 75) { score = Math.max(score, 58); reasons.push(`高龄 ${ctx.age} 岁`); }
      else if (ctx.age >= 65) { score = Math.max(score, 44); reasons.push(`年龄 ${ctx.age} 岁`); }
      if (group(ctx, 'hip') || group(ctx, 'stroke')) { score = Math.max(score, 72); reasons.push(group(ctx, 'hip') ? '下肢活动受限' : '肢体运动功能障碍'); }
      if (ctx.medFlags.antihypertensive || ctx.medFlags.diuretic || ctx.medFlags.sedative) {
        score = Math.max(score, 58);
        reasons.push('使用可能增加跌倒风险的药物');
      }
      if (ctx.psycho.cognition !== '正常' && ctx.psycho.cognition !== '') {
        score = Math.max(score, 62);
        reasons.push('认知功能下降');
      }
      if (ctx.mobility === '需协助行走' || ctx.mobility === '卧床') {
        score = Math.max(score, 52);
        reasons.push('行走需协助');
      }
      return { score, reasons };
    },
    related(ctx) {
      const factors = [];
      if (ctx.age >= 65) factors.push('高龄');
      // 拆成两条独立因素，否则下面统一拼「与…、…及病区环境」时会出现两个「及」
      if (group(ctx, 'hip')) factors.push('下肢活动受限', '术后体位改变');
      else if (group(ctx, 'stroke')) factors.push('肢体运动功能障碍');
      if (ctx.medFlags.antihypertensive || ctx.medFlags.sedative) factors.push('使用降压或镇静药物');
      if (ctx.psycho.cognition !== '正常' && ctx.psycho.cognition !== '') factors.push('认知功能下降');
      return factors.length
        ? `与${factors.join('、')}及病区环境不熟悉等多重因素有关`
        : '与疾病所致活动能力下降、环境不熟悉及潜在药物影响有关';
    },
    goal(ctx) {
      return `住院期间不发生跌倒、坠床${ctx.mobility === '卧床' ? '及非计划性拔管' : ''}；患者及主要照护者能复述并演示至少 3 项防跌倒措施。`;
    },
    individualized(ctx) {
      const notes = [];
      if (ctx.medFlags.antihypertensive || ctx.medFlags.diuretic) notes.push('使用降压/利尿药物后 1–2 小时内重点观察体位性低血压，落实“起床三步曲”');
      if (ctx.psycho.cognition !== '正常' && ctx.psycho.cognition !== '') notes.push('认知功能下降者需加强陪护与定时巡视，避免仅依赖口头宣教');
      if (ctx.medFlags.anticoagulant) notes.push('同时使用抗凝药物，一旦跌倒需警惕隐匿性出血');
      if (!notes.length) notes.push('将环境改造、活动协助与患者教育组合实施，比单一宣教更有效');
      return `${notes.join('；')}。`;
    },
    measures() {
      return [
        {
          text: '床头悬挂防跌倒标识，保持床单元低高度、床轮锁定、床栏拉起；呼叫器、水杯、眼镜等物品置于患者可及处，夜间开启地灯。',
          evidence: '环境改造可减少可避免的跌倒诱因，是基础性预防措施。'
        },
        {
          text: '落实“起床三步曲”：醒后卧床 30 秒、坐起 30 秒、床边站立 30 秒，无头晕再由陪护协助行走；如厕、洗漱全程陪同。',
          evidence: '体位性低血压和匆忙起身是住院患者跌倒的常见情境。'
        },
        {
          text: '评估并记录降压、利尿、镇静等药物的服用时间与反应；用药后加强巡视，出现头晕、乏力时暂缓下床并报告医生。',
          evidence: '高风险药物与跌倒之间存在时间关联，需进行用药后观察。'
        },
        {
          text: '根据活动能力选择助行器或轮椅，指导患者穿防滑鞋；保持地面干燥、通道无障碍，转运时使用安全带。',
          evidence: '合适的辅助器具与转运保护可降低活动过程中的跌倒风险。'
        },
        {
          text: '采用示范加回示教的方式对患者及照护者进行教育，交班时明确风险等级与个体化措施。',
          evidence: '回示教可验证照护者是否真正掌握防跌倒行为。'
        }
      ];
    },
    eval() {
      return '住院期间未发生跌倒/坠床；患者及照护者能正确演示起床三步曲、呼叫器使用及如厕陪同要求。';
    }
  },

  {
    id: 'pressure',
    label: '有压力性损伤的危险',
    shortLabel: '压力性损伤',
    domain: '安全',
    priority: 2,
    focus: ['safety'],
    assess(ctx) {
      const reasons = [];
      let score = 0;
      const braden = Number(ctx.scores.braden);
      if (hasValue(ctx.scores.braden)) {
        if (braden <= 9) { score = 98; reasons.push(`Braden ${braden} 分（极高危）`); }
        else if (braden <= 12) { score = 90; reasons.push(`Braden ${braden} 分（高危）`); }
        else if (braden <= 14) { score = 76; reasons.push(`Braden ${braden} 分（中危）`); }
        else if (braden <= 18) { score = 48; reasons.push(`Braden ${braden} 分（低危）`); }
      }
      if (ctx.scores.adl !== null && Number(ctx.scores.adl) <= 60) {
        score = Math.max(score, 70);
        reasons.push('日常生活活动能力下降');
      }
      if (ctx.mobility === '卧床') { score = Math.max(score, 80); reasons.push('长期卧床'); }
      if (ctx.age >= 75) { score = Math.max(score, 48); reasons.push(`高龄 ${ctx.age} 岁`); }
      if (ctx.labs.albumin !== null && Number(ctx.labs.albumin) < 35) {
        score = Math.max(score, 62);
        reasons.push(`白蛋白 ${ctx.labs.albumin} g/L`);
      }
      return { score, reasons };
    },
    related(ctx) {
      const factors = [];
      if (ctx.mobility === '卧床' || Number(ctx.scores.adl) <= 60) factors.push('活动受限、局部组织长期受压');
      if (ctx.labs.albumin !== null && Number(ctx.labs.albumin) < 35) factors.push('营养状况欠佳');
      if (ctx.age >= 75) factors.push('高龄、皮肤修复能力下降');
      return factors.length
        ? `与${factors.join('、')}有关`
        : '与局部组织长期受压、皮肤耐受性下降有关';
    },
    goal(ctx) {
      return `住院期间皮肤保持完整，不发生压力性损伤${ctx.psycho.cognition !== '正常' ? '；照护者能掌握翻身、皮肤观察及失禁护理要点' : ''}。`;
    },
    individualized(ctx) {
      if (diabetesContext(ctx)) {
        return '合并糖尿病时皮肤微循环与修复能力下降，应在减压的同时强化血糖管理和足跟、骶尾等骨隆突处的皮肤观察。';
      }
      if (ctx.scores.adl !== null && Number(ctx.scores.adl) <= 40) {
        return '患者重度依赖，翻身与体位管理需由护理人员主导，并将皮肤交接纳入每班重点。';
      }
      return '减压、营养与皮肤微环境管理需同步进行，不能以单一翻身替代整体预防。';
    },
    measures(ctx) {
      return [
        {
          text: '入院时完成 Braden 评估，之后按风险等级每日或每班复评；每班检查骶尾、足跟、肩胛、耳廓等骨隆突处皮肤，使用压力性损伤风险标识。',
          evidence: '结构化风险评估与重点部位皮肤检查有助于早期识别损伤。'
        },
        {
          text: '协助至少每 2 小时更换体位一次，高危患者缩短至 1 小时并记录；侧卧时采用 30° 侧卧位，避免直接压迫股骨大转子。',
          evidence: '定时体位变换和压力再分布是预防压力性损伤的核心措施。'
        },
        {
          text: '使用压力再分布床垫；足跟悬空、膝间放置软枕；翻身时抬起而非拖拽，减少摩擦力和剪切力。',
          evidence: '摩擦与剪切力会加重深层组织损伤，需与垂直压力共同管理。'
        },
        {
          text: '保持皮肤清洁干燥，及时处理汗液、尿液与粪便；使用温和清洁剂，避免用力擦拭；失禁患者按需更换护理垫。',
          evidence: '潮湿与失禁相关皮炎会增加压力性损伤发生风险。'
        },
        {
          text: '与营养师协作评估营养摄入，保证优质蛋白和热量；每周监测体重、白蛋白变化，必要时遵医嘱给予口服营养补充。',
          evidence: '营养支持可改善组织耐受性并促进损伤修复。'
        }
      ];
    },
    eval() {
      return '住院期间皮肤完整，骨隆突处无不可褪色红斑或破损；照护者能复述翻身间隔及皮肤观察要点。';
    }
  },

  {
    id: 'mobility',
    label: '躯体移动障碍',
    shortLabel: '活动障碍',
    domain: '活动/休息',
    priority: 3,
    focus: ['rehab'],
    assess(ctx) {
      const reasons = [];
      let score = 0;
      const adl = Number(ctx.scores.adl);
      if (hasValue(ctx.scores.adl)) {
        if (adl <= 40) { score = 92; reasons.push(`Barthel ${adl} 分（重度依赖）`); }
        else if (adl <= 60) { score = 80; reasons.push(`Barthel ${adl} 分（中度依赖）`); }
        else if (adl < 100) { score = 52; reasons.push(`Barthel ${adl} 分（轻度依赖）`); }
      }
      if (group(ctx, 'hip') || group(ctx, 'stroke')) {
        score = Math.max(score, 78);
        reasons.push(group(ctx, 'hip') ? '下肢制动及术后活动受限' : '偏瘫致运动功能障碍');
      }
      if (ctx.surgery) { score = Math.max(score, 60); reasons.push('手术后活动受限'); }
      if (ctx.mobility === '需协助行走' || ctx.mobility === '卧床') {
        score = Math.max(score, 58);
        reasons.push(`当前活动状态：${ctx.mobility}`);
      }
      return { score, reasons };
    },
    related(ctx) {
      if (group(ctx, 'stroke')) return '与脑卒中致肢体运动功能障碍、平衡能力下降有关';
      if (group(ctx, 'hip')) return '与骨折、术后制动、疼痛及下肢负重限制有关';
      if (ctx.surgery) return '与手术创伤、术后疼痛及活动限制有关';
      return '与疾病所致肌力下降、疼痛及活动耐力不足有关';
    },
    goal(ctx) {
      if (group(ctx, 'stroke')) return '患者能按康复计划完成床旁坐起、转移及辅助下站立，逐步提高患侧肢体参与度，日常生活活动能力较入院改善。';
      if (group(ctx, 'hip')) return '患者在助行器辅助下完成床边站立与短距离行走，掌握安全转移方法，Barthel 指数较入院提高。';
      return '患者在可耐受范围内增加活动量，完成床旁坐起、站立及辅助行走，日常活动能力逐步改善。';
    },
    individualized(ctx) {
      if (group(ctx, 'hip')) {
        return '术后活动需兼顾假体保护与跌倒预防，首次下床应在医护共同评估后进行，并明确负重限制。';
      }
      if (group(ctx, 'stroke')) {
        return '康复训练应尽早开始并强调患侧参与，避免健侧代偿掩盖真实功能恢复。';
      }
      if (hypertensionContext(ctx)) {
        return '活动训练前后监测血压与心率，出现头晕、胸闷时立即停止并评估。';
      }
      return '活动计划应循序渐进，以患者主观疲劳度和生命体征为调节依据。';
    },
    measures(ctx) {
      return [
        {
          text: '入院及术后每日评估肌力、关节活动度、平衡与转移能力，与康复治疗师共同制定分阶段活动目标。',
          evidence: '功能评估是制定安全、渐进康复计划的基础。'
        },
        {
          text: group(ctx, 'hip')
            ? '术后按医嘱评估负重限制，先在床上进行踝泵、股四头肌等长收缩，再逐步过渡到床边坐起、站立及助行器行走。'
            : '从床上翻身、桥式运动、床边坐起开始，逐步增加坐位耐受、站立与辅助行走训练。',
          evidence: '早期、渐进的活动可减少制动并发症并促进功能恢复。'
        },
        {
          text: '活动前评估疼痛与生命体征，必要时先缓解疼痛；活动中由照护者陪护，使用合适助行器具，防止跌倒。',
          evidence: '活动相关疼痛和体位改变会影响稳定性，需在活动前预判风险。'
        },
        {
          text: '将训练动作分解示范，鼓励患者主动参与；对偏瘫患者强调患侧肢体摆放与参与，避免过度代偿。',
          evidence: '任务导向与主动参与有助于运动再学习。'
        },
        {
          text: '记录每日活动进展及疲劳程度，与康复治疗师、医生沟通调整计划；出院前完成居家环境与照护能力评估。',
          evidence: '多学科协作和出院准备可延续院内康复效果。'
        }
      ];
    },
    eval() {
      return '患者能按计划完成床旁活动与辅助转移，活动后生命体征平稳，Barthel 指数较入院提高或达到既定康复目标。';
    }
  },

  {
    id: 'vte',
    label: '有深静脉血栓形成的危险',
    shortLabel: 'VTE 风险',
    domain: '安全',
    priority: 2,
    focus: ['safety'],
    assess(ctx) {
      const reasons = [];
      let score = 0;
      if (ctx.surgery) { score = 72; reasons.push(ctx.surgeryName || '近期手术'); }
      if (group(ctx, 'hip')) { score = Math.max(score, 86); reasons.push('髋部骨折及下肢制动'); }
      if (group(ctx, 'stroke')) { score = Math.max(score, 74); reasons.push('脑卒中后肢体活动障碍'); }
      if (group(ctx, 'cancer')) { score = Math.max(score, 66); reasons.push('恶性肿瘤疾病状态'); }
      if (ctx.age >= 70) { score = Math.max(score, 56); reasons.push(`高龄 ${ctx.age} 岁`); }
      if (ctx.bmi !== null && ctx.bmi >= 28) { score = Math.max(score, 48); reasons.push(`BMI ${ctx.bmi.toFixed(1)}`); }
      if (ctx.mobility === '卧床') { score = Math.max(score, 62); reasons.push('卧床制动'); }
      return { score, reasons };
    },
    related(ctx) {
      const factors = [];
      if (ctx.surgery) factors.push('手术创伤');
      if (ctx.mobility === '卧床' || group(ctx, 'hip')) factors.push('下肢活动减少、静脉血流缓慢');
      if (group(ctx, 'cancer')) factors.push('肿瘤相关高凝状态');
      if (ctx.age >= 70) factors.push('高龄');
      return factors.length
        ? `与${factors.join('、')}等静脉血栓栓塞危险因素有关`
        : '与活动减少、血液高凝状态及血管内皮损伤等危险因素有关';
    },
    goal() {
      return '住院期间不发生下肢深静脉血栓及肺栓塞；患者能正确完成踝泵运动，并识别下肢肿胀、疼痛、胸闷等预警症状。';
    },
    individualized(ctx) {
      if (group(ctx, 'cancer')) {
        return '恶性肿瘤本身即为 VTE 高危因素，需将活动、机械预防与药物预防的安全观察结合，尤其关注血小板与出血征象。';
      }
      if (ctx.medFlags.anticoagulant) {
        return '患者正在使用抗凝药物，预防 VTE 的同时应重点评估出血风险，避免跌倒和侵入性操作后的渗血。';
      }
      return '本例 VTE 风险由制动与手术/疾病因素叠加，早期活动和机械预防需同步落实，并动态复评。';
    },
    measures(ctx) {
      return [
        {
          text: '入院及术后动态评估 VTE 风险，记录下肢周径、皮温、颜色及疼痛；交班时重点关注高风险患者。',
          evidence: '动态风险评估可识别新发危险因素并调整预防策略。'
        },
        {
          text: '在病情允许时指导早期下床活动；不能下床者进行踝泵运动（每组 10–15 次，每日 3–4 组）及股四头肌收缩训练。',
          evidence: '小腿肌肉泵作用可促进静脉回流，降低血液淤滞。'
        },
        {
          text: '遵医嘱使用间歇充气加压装置或梯度压力袜，使用前检查皮肤及外周循环，避免在已有下肢肿胀或疑似血栓时盲目按摩。',
          evidence: '机械预防需排除禁忌证并正确佩戴，才能降低 VTE 风险。'
        },
        {
          text: '保证充足液体摄入，避免膝下垫枕和长时间交叉双腿；观察有无下肢突发肿胀、疼痛、皮温升高及胸闷、气促。',
          evidence: '识别 VTE 早期表现并避免局部按摩，可降低肺栓塞风险。'
        },
        {
          text: '使用抗凝药物者进行出血风险教育，观察穿刺点、牙龈、皮肤及消化道出血征象，按时复查凝血功能。',
          evidence: '抗凝治疗需在预防血栓与出血之间保持平衡。'
        }
      ];
    },
    eval() {
      return '住院期间无双下肢不对称肿胀、疼痛或胸闷气促；患者及照护者能正确演示踝泵运动并复述 VTE 预警症状。';
    }
  },

  {
    id: 'nutrition',
    label: '营养失调：低于机体需要量',
    shortLabel: '营养风险',
    domain: '营养',
    priority: 2,
    focus: ['nutrition'],
    assess(ctx) {
      const reasons = [];
      let score = 0;
      if (ctx.labs.albumin !== null && Number(ctx.labs.albumin) < 30) {
        score = 94; reasons.push(`白蛋白 ${ctx.labs.albumin} g/L`);
      } else if (ctx.labs.albumin !== null && Number(ctx.labs.albumin) < 35) {
        score = 82; reasons.push(`白蛋白 ${ctx.labs.albumin} g/L`);
      }
      if (ctx.bmi !== null && ctx.bmi < 18.5) {
        score = Math.max(score, 80); reasons.push(`BMI ${ctx.bmi.toFixed(1)}`);
      }
      if (group(ctx, 'cancer')) { score = Math.max(score, 76); reasons.push('肿瘤消耗及摄入减少'); }
      if (ctx.surgery) { score = Math.max(score, 64); reasons.push('手术创伤增加代谢需求'); }
      if (ctx.age >= 75) { score = Math.max(score, 52); reasons.push(`高龄 ${ctx.age} 岁`); }
      if (textHas(ctx, /消瘦|体重下降|食欲(差|减退)|进食(差|少)|纳差/) && (ctx.bmi === null || ctx.bmi < 24)) {
        score = Math.max(score, 74); reasons.push('病史提示摄入不足或体重下降');
      }
      return { score, reasons };
    },
    related(ctx) {
      const factors = [];
      if (group(ctx, 'cancer')) factors.push('肿瘤消耗、食欲下降');
      if (ctx.surgery) factors.push('手术创伤及术后摄入受限');
      if (ctx.labs.albumin !== null && Number(ctx.labs.albumin) < 35) factors.push('低白蛋白血症');
      if (ctx.age >= 75) factors.push('高龄、咀嚼及消化功能下降');
      return factors.length
        ? `与${factors.join('、')}有关`
        : '与摄入不足、疾病消耗及营养吸收障碍有关';
    },
    goal(ctx) {
      return `住院期间体重保持稳定或下降不超过 2%，血清白蛋白不再下降${ctx.surgery ? '，切口愈合良好' : ''}；患者能说出 2–3 种适合自身的高蛋白食物。`;
    },
    individualized(ctx) {
      if (diabetesContext(ctx)) {
        return '合并糖尿病时，营养支持需兼顾血糖稳定，优先选择低升糖指数的碳水化合物并合理分配三餐。';
      }
      if (group(ctx, 'cancer')) {
        return '肿瘤患者常伴食欲下降和味觉改变，应从患者偏好切入、少量多餐，必要时联合营养师进行口服营养补充。';
      }
      return '营养方案需结合患者咀嚼、吞咽、消化能力及饮食偏好，避免“一刀切”的膳食宣教。';
    },
    measures(ctx) {
      return [
        {
          text: '入院 24 小时内完成营养风险筛查，记录身高、体重、近期体重变化、进食量及咀嚼吞咽能力；与营养师共同制定个体化目标。',
          evidence: '早期营养筛查有助于识别需要营养干预的患者。'
        },
        {
          text: '在可耐受范围内优先经口进食，少量多餐；选择鱼、蛋、奶、瘦肉、豆制品等优质蛋白，结合患者口味调整烹调方式。',
          evidence: '优质蛋白与充足能量是维持肌肉量和促进组织修复的基础。'
        },
        {
          text: diabetesContext(ctx)
            ? '与营养师协作安排低升糖指数主食，监测餐前及餐后血糖，避免为补充营养而忽视血糖波动。'
            : '监测每日进食量，必要时遵医嘱使用口服营养补充剂；记录食物种类与摄入完成度。',
          evidence: '摄入监测使营养干预可量化、可调整。'
        },
        {
          text: '每周至少测量体重 1 次，复查白蛋白、血红蛋白；观察伤口愈合、乏力及水肿变化。',
          evidence: '体重与实验室指标可反映营养干预效果。'
        },
        {
          text: '鼓励家属参与备餐与进食陪伴，尊重患者饮食偏好；对咀嚼困难者调整食物质地，进食时保持坐位。',
          evidence: '家庭参与和食物可及性可提高口服摄入依从性。'
        }
      ];
    },
    eval() {
      return '患者每日经口摄入达到目标量的 70% 以上，体重稳定，白蛋白不再下降，切口愈合良好。';
    }
  },

  {
    id: 'infection',
    label: '有感染的危险',
    shortLabel: '感染风险',
    domain: '安全',
    priority: 2,
    focus: ['safety'],
    assess(ctx) {
      const reasons = [];
      let score = 0;
      if (ctx.surgery) { score = 68; reasons.push(ctx.surgeryName || '近期手术'); }
      const invasive = ['中心静脉导管', '导尿管', '人工气道'].filter((d) => hasDevice(ctx, d));
      if (invasive.length) {
        score = Math.max(score, 64);
        reasons.push(`留置${invasive.join('、')}`);
      }
      if (diabetesContext(ctx)) { score = Math.max(score, 56); reasons.push('合并糖尿病'); }
      if (ctx.age >= 70) { score = Math.max(score, 48); reasons.push(`高龄 ${ctx.age} 岁`); }
      if (ctx.labs.albumin !== null && Number(ctx.labs.albumin) < 35) { score = Math.max(score, 48); reasons.push('低白蛋白血症'); }
      if (ctx.labs.glucose !== null && Number(ctx.labs.glucose) >= 11.1) { score = Math.max(score, 54); reasons.push(`血糖 ${ctx.labs.glucose} mmol/L`); }
      if (ctx.labs.wbc !== null && Number(ctx.labs.wbc) > 10) { score = Math.max(score, 60); reasons.push(`白细胞 ${ctx.labs.wbc}×10⁹/L`); }
      return { score, reasons };
    },
    related(ctx) {
      const factors = [];
      if (ctx.surgery) factors.push('手术切口');
      const devices = ['中心静脉导管', '导尿管', '人工气道', '胃管'].filter((d) => hasDevice(ctx, d));
      if (devices.length) factors.push(`留置${devices.join('、')}`);
      if (diabetesContext(ctx)) factors.push('血糖控制欠佳');
      if (ctx.age >= 70) factors.push('高龄、免疫功能下降');
      return factors.length
        ? `与${factors.join('、')}等感染危险因素有关`
        : '与机体免疫功能下降及侵入性操作有关';
    },
    goal() {
      return '住院期间体温维持在正常范围，切口、穿刺点及管路相关部位无红肿渗液；患者及照护者能掌握手卫生与管路保护要点。';
    },
    individualized(ctx) {
      if (diabetesContext(ctx)) {
        return '高血糖会增加感染风险并延缓伤口愈合，感染预防必须与血糖管理同步推进。';
      }
      if (hasDevice(ctx, '导尿管')) {
        return '留置导尿是本例可干预的感染环节，应每日评估留置必要性，尽早拔除，避免“惯性留置”。';
      }
      return '感染预防需贯穿手卫生、无菌操作、管路维护和营养支持多个环节。';
    },
    measures(ctx) {
      return [
        {
          text: '严格执行手卫生和标准预防；换药、导管维护时落实无菌操作，保持切口敷料清洁干燥，渗湿后及时更换。',
          evidence: '手卫生与无菌技术是预防医疗保健相关感染的基础。'
        },
        {
          text: '每日监测体温、切口及穿刺点情况；观察引流液、尿液、痰液的颜色、性状和气味，发现异常及时留取标本并报告。',
          evidence: '早期识别感染征象有助于及时干预，避免脓毒症进展。'
        },
        {
          text: ctx.devices.length
            ? '每日评估各类管路的必要性并尽早拔除；保持引流密闭通畅，防止逆行感染；导尿管护理时保持会阴清洁。'
            : '尽量减少不必要的侵入性操作；静脉穿刺部位按规范维护，出现红肿渗液及时处理。',
          evidence: '减少导管留置时间可显著降低导管相关感染风险。'
        },
        {
          text: diabetesContext(ctx)
            ? '监测血糖并配合医生调整降糖方案，避免高血糖增加感染风险；同时警惕低血糖。'
            : '保证营养与休息，按医嘱复查血常规、炎症指标，合理使用抗菌药物。',
          evidence: '代谢控制与营养状态影响机体抵御感染的能力。'
        },
        {
          text: '指导患者及照护者正确洗手、咳嗽礼仪和管路保护方法，探视时减少不必要的人员聚集。',
          evidence: '患者和家属参与是持续感染防控的重要环节。'
        }
      ];
    },
    eval() {
      return '住院期间体温正常，切口及穿刺点无红肿渗液，管路相关部位无感染征象；照护者能正确执行手卫生。';
    }
  },

  {
    id: 'anxiety',
    label: '焦虑',
    shortLabel: '焦虑',
    domain: '心理社会',
    priority: 4,
    focus: ['psych'],
    assess(ctx) {
      const reasons = [];
      let score = 0;
      if (ctx.psycho.mood === '焦虑') { score = 88; reasons.push('患者情绪状态：焦虑'); }
      if (ctx.psycho.mood === '恐惧') { score = 92; reasons.push('患者情绪状态：恐惧'); }
      if (ctx.psycho.mood === '低落') { score = 78; reasons.push('患者情绪状态：低落'); }
      if (ctx.psycho.concerns) { score = Math.max(score, 64); reasons.push('存在明确的疾病/照护担忧'); }
      if (ctx.surgery) { score = Math.max(score, 56); reasons.push('面临手术及术后不确定性'); }
      if (group(ctx, 'cancer')) { score = Math.max(score, 68); reasons.push('肿瘤诊断带来的心理压力'); }
      if (ctx.psycho.sleep === '差') { score = Math.max(score, 52); reasons.push('睡眠质量差'); }
      return { score, reasons };
    },
    related(ctx) {
      if (ctx.surgery) return '与手术风险、术后疼痛及对预后的不确定感有关';
      if (group(ctx, 'cancer')) return '与肿瘤诊断、治疗副作用及对未来生活的担忧有关';
      if (ctx.psycho.concerns) return '与疾病不确定感、角色改变及家庭照护负担有关';
      return '与疾病不确定感、环境改变及对预后的担忧有关';
    },
    goal() {
      return '患者能主动表达主要担忧，获得可理解的信息与支持；情绪逐渐平稳，睡眠改善，能配合治疗与康复。';
    },
    individualized(ctx) {
      if (ctx.psycho.caregiver === '子女' && ctx.age >= 65) {
        return '患者担心成为子女负担，沟通中需帮助其区分“依赖”与“合理照护需求”，并让主要照护者共同参与计划。';
      }
      if (ctx.psycho.literacy === '较低') {
        return '健康素养较低时，应减少一次性信息输出，使用图示、回示教和重复确认降低不确定感。';
      }
      return '焦虑常与信息不足和失控感相关，应把“解释—确认—参与决策”融入每次沟通。';
    },
    measures(ctx) {
      const concern = ctx.psycho.concerns
        ? `围绕患者最关心的“${truncate(ctx.psycho.concerns, 32)}”展开沟通，澄清误解。`
        : '主动询问患者最担心的问题，避免以泛泛安慰替代具体回应。';
      return [
        {
          text: '每日使用开放式提问评估情绪、担忧与睡眠，观察表情、语速、食欲及配合程度；必要时使用机构认可的筛查工具并记录。',
          evidence: '情绪评估应持续进行，单次询问难以识别动态变化。'
        },
        {
          text: concern,
          evidence: '针对具体担忧提供信息，比一般性心理安慰更能降低不确定感。'
        },
        {
          text: '用通俗语言解释诊疗与护理计划，说明下一步会发生什么；采用回示教确认理解，鼓励患者提问并参与目标设定。',
          evidence: '信息透明与参与决策可增强患者的控制感。'
        },
        {
          text: '指导腹式呼吸、渐进性肌肉放松或正念练习，在术前、疼痛或夜间入睡前使用；集中护理操作，改善睡眠环境。',
          evidence: '放松训练可作为焦虑的辅助干预，且易于患者掌握。'
        },
        {
          text: '鼓励主要照护者给予陪伴与倾听；情绪持续低落、恐惧或影响治疗时，请心理专科/社工共同评估。',
          evidence: '社会支持与多学科转介是心理护理的重要组成部分。'
        }
      ];
    },
    eval() {
      return '患者能说出主要担忧及应对方法，情绪较入院平稳，夜间睡眠改善，能主动配合治疗与康复训练。';
    }
  },

  {
    id: 'knowledge',
    label: '知识缺乏',
    shortLabel: '疾病知识',
    domain: '健康促进',
    priority: 4,
    focus: ['chronic', 'continuity'],
    assess(ctx) {
      const reasons = [];
      let score = 0;
      if (ctx.psycho.literacy === '较低') { score = 82; reasons.push('健康素养较低'); }
      if (diabetesContext(ctx)) { score = Math.max(score, 62); reasons.push('需要长期饮食、用药与血糖监测知识'); }
      if (ctx.medFlags.anticoagulant) { score = Math.max(score, 66); reasons.push('使用抗凝药物，需掌握出血观察'); }
      if (ctx.devices.length) { score = Math.max(score, 48); reasons.push('带管期间需掌握管路保护'); }
      if (ctx.surgery) { score = Math.max(score, 55); reasons.push('术后康复与伤口管理知识需求'); }
      if (ctx.psycho.concerns) { score = Math.max(score, 46); reasons.push('患者存在需澄清的健康问题'); }
      return { score, reasons };
    },
    related(ctx) {
      if (diabetesContext(ctx)) return '与缺乏糖尿病饮食、用药、血糖监测及低血糖识别知识有关';
      if (ctx.psycho.literacy === '较低') return '与健康素养较低、信息来源有限及疾病管理知识不足有关';
      return '与缺乏疾病管理、用药安全及康复相关知识有关';
    },
    goal(ctx) {
      const demo = diabetesContext(ctx) ? '血糖监测或足部检查' : '用药记录、伤口观察或助行器使用';
      return `出院前患者及主要照护者能用自己的话复述至少 3 项${diabetesContext(ctx) ? '血糖管理' : '疾病自我管理'}要点，并正确完成 1 次操作演示（如${demo}）。`;
    },
    individualized(ctx) {
      if (ctx.psycho.literacy === '较低') {
        return '患者健康素养较低，需避免专业术语堆砌，采用图片、示范和回示教，把知识拆成每天可执行的小步骤。';
      }
      return '教育内容应围绕患者即将面对的真实决策，而非覆盖所有疾病知识；以行为目标检验学习效果。';
    },
    measures(ctx) {
      return [
        {
          text: '先评估患者已知、未知和最想了解的内容，与患者共同确定 2–3 个优先学习目标，避免一次灌输过多信息。',
          evidence: '以学习者需求为中心的教育更能促进知识转化。'
        },
        {
          text: diabetesContext(ctx)
            ? '讲解降糖药物与进食时间的关系、低血糖表现及处理、足部检查与血糖记录方法，并让患者演示一次血糖监测。'
            : '讲解药物名称、作用、服用时间及常见不良反应；提供书面用药清单并协助设置提醒。',
          evidence: '药物管理是出院后不良事件的高发环节，需要具体可操作的指导。'
        },
        {
          text: '使用图示、示范和回示教（Teach-back）确认理解：请患者或照护者复述并演示，而不是只问“听懂了吗”。',
          evidence: '回示教可发现理解偏差，提高健康教育有效性。'
        },
        {
          text: '指导识别需要及时就医的预警信号，说明复诊时间、联系方式及居家环境改造要点。',
          evidence: '清晰的预警信号与复诊计划有助于患者及时寻求帮助。'
        },
        {
          text: '将照护者纳入教育并评估其照护负担；提供一页式出院清单，出院后 48–72 小时进行电话随访。',
          evidence: '照护者参与与延续随访可巩固出院指导效果。'
        }
      ];
    },
    eval() {
      return '患者及照护者能正确复述用药、饮食/活动及预警信号等至少 3 项要点，并完成相关操作演示。';
    }
  },

  {
    id: 'gas',
    label: '气体交换受损',
    shortLabel: '气体交换',
    domain: '呼吸',
    priority: 1,
    focus: ['safety'],
    assess(ctx) {
      const reasons = [];
      let score = 0;
      if (group(ctx, 'copd') || group(ctx, 'pneumonia')) { score = 82; reasons.push(group(ctx, 'copd') ? 'COPD 急性加重' : '肺部感染'); }
      if (ctx.vitals.spo2 !== null && Number(ctx.vitals.spo2) < 95) {
        score = Math.max(score, 90);
        reasons.push(`SpO₂ ${ctx.vitals.spo2}%`);
      }
      if (ctx.vitals.rr !== null && Number(ctx.vitals.rr) > 20) {
        score = Math.max(score, 62);
        reasons.push(`呼吸 ${ctx.vitals.rr} 次/分`);
      }
      if (ctx.primary === 'heart') { score = Math.max(score, 58); reasons.push('心功能不全'); }
      if (ctx.vitals.spo2 !== null && Number(ctx.vitals.spo2) < 90) {
        score = 98; reasons.push('低氧血症');
      }
      return { score, reasons };
    },
    related(ctx) {
      if (group(ctx, 'copd')) return '与气道炎症、气流受限及肺泡通气/血流比例失调有关';
      if (group(ctx, 'pneumonia')) return '与肺部感染、肺泡渗出及通气面积减少有关';
      if (ctx.primary === 'heart') return '与心功能不全致肺循环淤血、肺水肿有关';
      return '与呼吸系统疾病致通气或换气功能下降有关';
    },
    goal(ctx) {
      const target = group(ctx, 'copd') ? '88%–92%' : '94%–98%';
      return `患者呼吸困难减轻，静息状态下 SpO₂ 维持在目标范围（${target}），能完成日常活动且无明显气促加重。`;
    },
    individualized(ctx) {
      if (group(ctx, 'copd')) {
        return 'COPD 患者应避免高浓度吸氧，目标 SpO₂ 为 88%–92%，同时评估慢阻肺急性加重诱因及吸入装置使用是否正确。';
      }
      if (group(ctx, 'heart')) {
        return '心衰患者的气促与容量负荷相关，氧疗同时需观察出入量、体重及夜间阵发性呼吸困难。';
      }
      return '氧疗目标需结合基础疾病个体化设定，不能以统一的高流量吸氧替代病因处理。';
    },
    measures(ctx) {
      const target = group(ctx, 'copd') ? '88%–92%' : '94%–98%';
      return [
        {
          text: `持续监测呼吸频率、节律、深度及 SpO₂，目标范围 ${target}；观察口唇发绀、辅助呼吸肌参与及意识变化，异常立即报告。`,
          evidence: '客观指标与呼吸做功评估可早期识别呼吸衰竭。'
        },
        {
          text: `遵医嘱给予氧疗，保持管路通畅、固定妥善；根据病情和氧饱和度调整流量，避免随意调高。`,
          evidence: '个体化氧疗目标可避免低氧和高碳酸血症风险。'
        },
        {
          text: '协助取半卧位或高枕卧位，抬高床头 30°–45°，减少回心血量并改善膈肌活动；指导缩唇呼吸和腹式呼吸。',
          evidence: '体位与呼吸训练有助于改善通气效率和呼吸困难。'
        },
        {
          text: '根据耐受度安排活动与休息，活动中监测 SpO₂ 和心率；必要时协助完成日常生活活动。',
          evidence: '活动性低氧需要动态监测，避免因过度活动加重缺氧。'
        },
        {
          text: group(ctx, 'copd')
            ? '检查吸入装置使用方法，指导戒烟、避免烟雾刺激，按医嘱完成肺功能与血气复查。'
            : '保持病室空气流通，避免烟雾与刺激性气味；按医嘱复查血气、胸片及炎症指标。',
          evidence: '去除诱因与正确使用吸入药物是呼吸管理的重要组成。'
        }
      ];
    },
    eval() {
      return '患者呼吸困难减轻，SpO₂ 维持在目标范围，呼吸频率趋于平稳，能完成基本日常活动。';
    }
  },

  {
    id: 'airway',
    label: '清理呼吸道无效',
    shortLabel: '气道清理',
    domain: '呼吸',
    priority: 1,
    focus: ['safety'],
    assess(ctx) {
      const reasons = [];
      let score = 0;
      if (group(ctx, 'copd') || group(ctx, 'pneumonia')) { score = 76; reasons.push('痰液增多/气道分泌物'); }
      if (textHas(ctx, /咳嗽|咳痰|痰(多|黏|黄)|肺部感染/)) { score = Math.max(score, 66); reasons.push('病史提示咳嗽咳痰'); }
      if (hasDevice(ctx, '人工气道')) { score = Math.max(score, 86); reasons.push('人工气道'); }
      if (ctx.vitals.spo2 !== null && Number(ctx.vitals.spo2) < 95) { score = Math.max(score, 52); reasons.push('氧饱和度下降'); }
      return { score, reasons };
    },
    related(ctx) {
      if (group(ctx, 'copd')) return '与气道炎症、痰液黏稠及咳嗽无力有关';
      if (group(ctx, 'pneumonia')) return '与肺部感染致痰液分泌增多、咳嗽排痰能力下降有关';
      return '与痰液黏稠、咳嗽反射减弱或气道分泌物增多有关';
    },
    goal() {
      return '患者能有效咳嗽排痰，呼吸音清晰，痰液量减少或性状改善，SpO₂ 维持稳定，不发生误吸或窒息。';
    },
    individualized(ctx) {
      if (ctx.age >= 75) {
        return '高龄患者咳嗽无力、饮水呛咳风险较高，排痰措施需与吞咽评估、误吸预防同步进行。';
      }
      return '排痰效果取决于痰液性状、咳嗽能力和体力，需组合湿化、体位引流与有效咳嗽训练。';
    },
    measures() {
      return [
        {
          text: '每班评估咳嗽能力、痰液量、颜色、黏稠度及肺部呼吸音；痰液黏稠或量多时增加评估频次。',
          evidence: '痰液性状与呼吸音变化是判断气道清理效果的重要依据。'
        },
        {
          text: '在无禁忌的情况下保证液体摄入，遵医嘱雾化吸入；雾化后协助翻身、叩背，促进分泌物松动排出。',
          evidence: '充分湿化与胸部物理治疗有助于痰液清除。'
        },
        {
          text: '指导有效咳嗽：深吸气后屏气 2–3 秒，收缩腹部用力咳出；伤口患者咳嗽时按压切口，减轻疼痛。',
          evidence: '有效咳嗽训练优于单纯用力清嗓。'
        },
        {
          text: '根据痰液潴留部位协助体位引流，每次 15–20 分钟，过程中监测耐受性；无力排痰时按规范吸痰。',
          evidence: '体位引流与必要时吸痰可改善气道分泌物潴留。'
        },
        {
          text: '保持病室适宜温湿度，避免烟雾刺激；指导患者识别痰量增多、发热、气促加重等需就医的信号。',
          evidence: '环境控制与症状识别有助于减少急性加重。'
        }
      ];
    },
    eval() {
      return '患者能有效咳嗽排痰，痰液变稀、量减少，肺部呼吸音较前清晰，SpO₂ 稳定。';
    }
  },

  {
    id: 'aspiration',
    label: '有误吸的危险',
    shortLabel: '误吸风险',
    domain: '安全',
    priority: 1,
    focus: ['safety', 'nutrition'],
    assess(ctx) {
      const reasons = [];
      let score = 0;
      if (group(ctx, 'stroke')) { score = 62; reasons.push('脑卒中后神经功能受损'); }
      if (textHas(ctx, /吞咽|呛咳|饮水呛|进食呛|洼田|饮水试验/)) { score = Math.max(score, 88); reasons.push('存在吞咽困难/呛咳表现'); }
      if (ctx.consciousness !== '清醒' && ctx.consciousness !== '') { score = Math.max(score, 82); reasons.push(`意识状态：${ctx.consciousness}`); }
      if (hasDevice(ctx, '胃管')) { score = Math.max(score, 76); reasons.push('留置胃管'); }
      if (ctx.age >= 75) { score = Math.max(score, 44); reasons.push(`高龄 ${ctx.age} 岁`); }
      return { score, reasons };
    },
    related(ctx) {
      const factors = [];
      if (group(ctx, 'stroke')) factors.push('脑卒中致吞咽反射减弱');
      if (ctx.consciousness !== '清醒' && ctx.consciousness !== '') factors.push('意识水平下降');
      if (hasDevice(ctx, '胃管')) factors.push('留置胃管');
      if (ctx.age >= 75) factors.push('高龄');
      return factors.length
        ? `与${factors.join('、')}及进食体位不当等危险因素有关`
        : '与吞咽功能下降、意识水平改变及进食体位不当有关';
    },
    goal() {
      return '住院期间不发生误吸及吸入性肺炎；患者经评估后安全进食，照护者掌握进食体位、食物质地与呛咳应对方法。';
    },
    individualized(ctx) {
      if (hasDevice(ctx, '胃管')) {
        return '本例留置胃管，需将鼻饲前评估、床头抬高、喂养速度与口腔护理作为重点，而非只关注“喂了多少”。';
      }
      if (group(ctx, 'stroke')) {
        return '脑卒中患者可能存在隐性误吸，应在首次进食/饮水前完成吞咽筛查，并由言语治疗师参与评估。';
      }
      return '误吸预防应基于吞咽功能与意识状态动态调整，不能仅凭患者“能咽下去”判断安全。';
    },
    measures(ctx) {
      return [
        {
          text: '首次经口进食/饮水前完成吞咽筛查；意识不清、频繁呛咳或筛查未通过者暂禁食，遵医嘱改为肠内营养。',
          evidence: '进食前筛查是识别吞咽障碍和误吸风险的关键步骤。'
        },
        {
          text: '进食时抬高床头 30°–45°，保持坐位或半卧位；进食后维持体位至少 30 分钟，避免立即平卧。',
          evidence: '重力作用可减少胃内容物反流和误吸。'
        },
        {
          text: '根据吞咽评估选择合适质地与一口量，小口慢咽，确认前一口咽下后再进下一口；避免稀薄液体、黏性食物及边吃边说话。',
          evidence: '食物质地与进食速度显著影响吞咽安全。'
        },
        {
          text: hasDevice(ctx, '胃管')
            ? '鼻饲前确认胃管位置及胃残余量，抬高床头，控制输注速度与温度；鼻饲后保持体位并做好口腔护理。'
            : '进食后检查口腔有无食物残留，及时清理；必要时备好吸引装置。',
          evidence: '规范管饲与口腔护理可降低反流误吸风险。'
        },
        {
          text: '教会照护者识别呛咳、湿性嗓音、发热等误吸征象，发生呛咳时立即停止进食、侧卧并清理口腔，必要时呼叫救援。',
          evidence: '照护者早期识别和正确应对可减少误吸相关伤害。'
        }
      ];
    },
    eval() {
      return '住院期间无误吸及吸入性肺炎发生；患者经评估后安全进食，照护者能正确演示进食体位与呛咳应对。';
    }
  },

  {
    id: 'hypoglycemia',
    label: '有低血糖的危险',
    shortLabel: '低血糖风险',
    domain: '安全',
    priority: 1,
    focus: ['safety', 'chronic'],
    assess(ctx) {
      const reasons = [];
      let score = 0;
      if (diabetesContext(ctx)) { score = 62; reasons.push('合并糖尿病'); }
      if (ctx.medFlags.hypoglycemic) { score = Math.max(score, 78); reasons.push('使用降糖药物/胰岛素'); }
      if (ctx.labs.glucose !== null && Number(ctx.labs.glucose) < 4.5) {
        score = Math.max(score, 94); reasons.push(`血糖 ${ctx.labs.glucose} mmol/L`);
      }
      if (ctx.labs.glucose !== null && Number(ctx.labs.glucose) >= 11.1) {
        score = Math.max(score, 52); reasons.push('血糖控制不佳，治疗调整期需警惕低血糖');
      }
      return { score, reasons };
    },
    related(ctx) {
      const factors = [];
      if (ctx.medFlags.hypoglycemic) factors.push('使用降糖药物');
      if (diabetesContext(ctx)) factors.push('糖代谢调节能力下降');
      if (ctx.age >= 75) factors.push('高龄、低血糖感知能力下降');
      return factors.length
        ? `与${factors.join('、')}及进食不规律等危险因素有关`
        : '与降糖治疗、进食不规律及活动量变化有关';
    },
    goal() {
      return '住院期间不发生低血糖事件；患者及照护者能识别低血糖症状，并正确执行“15 克快速碳水化合物—15 分钟复测”的初步处理流程。';
    },
    individualized(ctx) {
      if (ctx.age >= 75) {
        return '老年患者低血糖表现可不典型，可能仅表现为出汗、乏力、行为改变或夜间惊醒，需提高警惕。';
      }
      if (ctx.psycho.literacy === '较低') {
        return '患者健康素养较低，低血糖教育应使用具体食物示例和图片，并让照护者现场复述处理步骤。';
      }
      return '低血糖风险与用药、进食、活动三者之间的匹配相关，护理重点是帮助患者建立可执行的日常节律。';
    },
    measures(ctx) {
      return [
        {
          text: '按医嘱监测空腹、餐前及必要时夜间血糖，记录进食量、活动量及降糖药物使用情况；发现血糖 <3.9 mmol/L 立即报告并处理。',
          evidence: '血糖监测与诱因记录有助于识别可预防的低血糖事件。'
        },
        {
          text: '指导患者按时进食，避免自行减餐或空腹活动；使用胰岛素或促泌剂者，用药后观察进食情况及低血糖症状。',
          evidence: '降糖药物与进食不匹配是住院患者低血糖的常见原因。'
        },
        {
          text: '教育低血糖典型表现（出汗、心慌、手抖、饥饿感）及不典型表现（乏力、嗜睡、行为异常）；夜间加强巡视。',
          evidence: '老年患者低血糖症状不典型，需结合行为与意识变化识别。'
        },
        {
          text: '发生低血糖时遵医嘱执行 15 克快速碳水化合物处理，15 分钟后复测；严重低血糖立即呼叫医生并建立静脉通路。',
          evidence: '标准化低血糖处置流程可减少严重低血糖伤害。'
        },
        {
          text: '让照护者参与教育并掌握处理步骤，出院前核对用药清单、复诊计划和血糖记录方式。',
          evidence: '照护者参与可提高居家低血糖应急处理能力。'
        }
      ];
    },
    eval() {
      return '住院期间未发生低血糖；患者及照护者能说出低血糖症状及初步处理方法，血糖记录完整。';
    }
  },

  {
    id: 'cardiac',
    label: '心输出量减少',
    shortLabel: '心功能',
    domain: '循环',
    priority: 1,
    focus: ['safety', 'chronic'],
    assess(ctx) {
      const reasons = [];
      let score = 0;
      if (ctx.primary === 'heart') { score = 88; reasons.push('心力衰竭/冠心病'); }
      const sbp = ctx.vitals.sbp;
      if (sbp !== null && Number(sbp) < 90) { score = Math.max(score, 90); reasons.push(`收缩压 ${sbp} mmHg`); }
      if (textHas(ctx, /水肿|夜间阵发性呼吸困难|端坐呼吸|颈静脉怒张/)) {
        score = Math.max(score, 78); reasons.push('容量负荷过重表现');
      }
      if (ctx.vitals.spo2 !== null && Number(ctx.vitals.spo2) < 95) { score = Math.max(score, 58); reasons.push('氧饱和度下降'); }
      return { score, reasons };
    },
    related(ctx) {
      if (group(ctx, 'heart')) return '与心肌收缩力下降、心脏负荷增加及容量管理不当有关';
      return '与心肌收缩力下降、前后负荷改变及有效循环血量不足有关';
    },
    goal() {
      return '患者生命体征平稳，呼吸困难及水肿减轻，尿量维持在适宜范围，能说出活动限制与每日体重监测方法。';
    },
    individualized(ctx) {
      if (ctx.age >= 80) {
        return '患者高龄且收缩压偏低，利尿与扩血管治疗期间需在容量管理与跌倒风险之间保持平衡，避免过度利尿。';
      }
      if (ctx.psycho.concerns) {
        return `患者担心“${truncate(ctx.psycho.concerns, 26)}”，应将症状监测与照护者支持纳入计划，减少夜间憋醒带来的恐惧。`;
      }
      return '心功能管理需将症状、体重、出入量和用药安全整合为每日可执行的自我监测行为。';
    },
    measures(ctx) {
      return [
        {
          text: '监测心率、血压、呼吸、SpO₂ 及尿量，观察颈静脉充盈、下肢水肿、肺部湿啰音和夜间阵发性呼吸困难。',
          evidence: '生命体征与容量状态评估是识别心功能恶化的基础。'
        },
        {
          text: '协助取半卧位，减少回心血量；根据心功能分级安排活动与休息，活动中出现胸闷、气促、头晕时立即停止。',
          evidence: '体位与活动管理可降低心脏氧耗和呼吸困难程度。'
        },
        {
          text: '每日同一时间、同一条件下测量体重，准确记录 24 小时出入量；遵医嘱限制钠盐及液体摄入，避免隐性盐。',
          evidence: '体重和出入量是容量管理最直观、可追踪的指标。'
        },
        {
          text: '遵医嘱使用利尿剂、RAAS 抑制剂等药物，观察血压、电解质及肾功能变化，尤其警惕低血压、低钾和高钾。',
          evidence: '心衰治疗药物需结合血压、电解质和肾功能进行安全监测。'
        },
        {
          text: '出院前指导患者识别体重骤增、气促加重、水肿等预警信号，携带用药清单并按时复诊。',
          evidence: '自我监测与早期求助可减少心衰再入院。'
        }
      ];
    },
    eval() {
      return '患者呼吸困难减轻，双下肢水肿减轻，生命体征平稳，能复述每日体重监测及预警信号。';
    }
  },

  {
    id: 'fluid',
    label: '体液过多',
    shortLabel: '容量负荷',
    domain: '循环',
    priority: 2,
    focus: ['safety', 'nutrition'],
    assess(ctx) {
      const reasons = [];
      let score = 0;
      if (ctx.primary === 'heart' || ctx.primary === 'renal') { score = 82; reasons.push(ctx.primary === 'heart' ? '心力衰竭' : '肾功能不全'); }
      if (textHas(ctx, /水肿|少尿|尿量减少|体重(增加|上升)/)) { score = Math.max(score, 76); reasons.push('存在水肿/容量负荷表现'); }
      if (hasDevice(ctx, '导尿管')) { score = Math.max(score, 42); reasons.push('留置导尿，便于监测尿量'); }
      return { score, reasons };
    },
    related(ctx) {
      if (group(ctx, 'heart')) return '与心功能不全致静脉淤血、肾灌注减少及水钠潴留有关';
      if (group(ctx, 'renal')) return '与肾功能下降致水钠排泄障碍有关';
      return '与体液调节机制受损、水钠潴留有关';
    },
    goal() {
      return '患者水肿减轻，体重逐渐趋于目标范围，尿量适宜，呼吸平稳；患者能说出限盐、限液及每日称重的具体要求。';
    },
    individualized(ctx) {
      if (hypertensionContext(ctx)) {
        return '合并高血压时需将限盐指导与血压监测结合，注意加工食品中的隐性盐。';
      }
      return '容量管理应将体重、出入量、水肿和呼吸困难作为一组指标综合判断，避免只看单次尿量。';
    },
    measures(ctx) {
      return [
        {
          text: '每日测量体重、腹围及下肢水肿程度，准确记录出入量；观察尿量、尿色及呼吸困难变化。',
          evidence: '连续体重与出入量监测可反映体液变化趋势。'
        },
        {
          text: '遵医嘱限制钠盐和液体摄入，指导患者使用有刻度水杯，识别腌制品、汤料、加工食品中的隐性盐。',
          evidence: '钠水摄入控制是容量管理的基础措施。'
        },
        {
          text: '遵医嘱使用利尿剂，观察尿量、血压、电解质及肾功能，避免夜间频繁排尿影响休息。',
          evidence: '利尿治疗需同步监测疗效与不良反应。'
        },
        {
          text: '保持皮肤清洁干燥，水肿部位避免长时间受压和穿刺；抬高下肢促进回流，注意皮肤完整性。',
          evidence: '水肿皮肤屏障功能下降，易发生破损和感染。'
        },
        {
          text: '指导患者记录每日体重和尿量，出现体重短期明显增加、气促加重或尿量减少时及时就医。',
          evidence: '自我监测有助于早期识别容量负荷增加。'
        }
      ];
    },
    eval() {
      return '患者水肿减轻，体重趋于稳定，尿量适宜，呼吸平稳，能复述限盐、限液及每日称重要点。';
    }
  },

  {
    id: 'selfcare',
    label: '自理能力缺陷',
    shortLabel: '自理缺陷',
    domain: '活动/休息',
    priority: 3,
    focus: ['rehab'],
    assess(ctx) {
      const reasons = [];
      let score = 0;
      const adl = Number(ctx.scores.adl);
      if (hasValue(ctx.scores.adl)) {
        if (adl <= 40) { score = 94; reasons.push(`Barthel ${adl} 分（重度依赖）`); }
        else if (adl <= 60) { score = 82; reasons.push(`Barthel ${adl} 分（中度依赖）`); }
        else if (adl < 100) { score = 56; reasons.push(`Barthel ${adl} 分（轻度依赖）`); }
      }
      if (ctx.mobility === '卧床') { score = Math.max(score, 76); reasons.push('卧床'); }
      if (group(ctx, 'stroke')) { score = Math.max(score, 66); reasons.push('偏瘫影响自理'); }
      return { score, reasons };
    },
    related(ctx) {
      if (group(ctx, 'stroke')) return '与偏瘫、肌力下降及平衡功能障碍有关';
      if (group(ctx, 'hip')) return '与骨折术后活动受限、疼痛及负重限制有关';
      return '与疾病所致活动能力下降、疼痛及体力不足有关';
    },
    goal() {
      return '患者在协助下完成进食、洗漱、穿衣及如厕等日常活动，逐步提高自理比例，保持皮肤清洁与尊严。';
    },
    individualized(ctx) {
      if (ctx.psycho.caregiver === '无固定照护者') {
        return '患者缺乏固定照护者，出院前需重点评估居家支持网络，提前联系社区护理或社工资源。';
      }
      return '自理护理应“协助而不替代”，在安全前提下保留患者的选择权和参与感。';
    },
    measures(ctx) {
      return [
        {
          text: '使用 Barthel 指数评估进食、洗澡、修饰、穿衣、如厕、转移等具体项目，明确需要协助的环节而非笼统标记“生活不能自理”。',
          evidence: '分项评估有助于制定针对性、可执行的协助计划。'
        },
        {
          text: '鼓励患者在能力范围内自行完成进食、洗脸、刷牙等动作，护理人员提供必要辅助而非全部代劳。',
          evidence: '保留自理参与可维护患者尊严并促进功能恢复。'
        },
        {
          text: '根据功能情况提供防滑餐具、吸管、穿衣辅助器等适应性用具，调整床位高度与物品摆放。',
          evidence: '环境与辅助器具的适配可提高自理独立性。'
        },
        {
          text: '协助完成口腔、皮肤、会阴护理，保持床单位清洁；操作时保护隐私，注意保暖。',
          evidence: '基础清洁护理可预防感染并提升舒适度。'
        },
        {
          text: '与康复治疗师、照护者共同制定从“完全协助”到“部分协助”的渐进目标，并在出院前进行居家照护演示。',
          evidence: '渐进式照护与照护者培训有助于延续功能恢复。'
        }
      ];
    },
    eval() {
      return '患者在日常活动中能完成力所能及的部分，自理比例较入院提高，皮肤清洁完整，照护者掌握协助方法。';
    }
  },

  {
    id: 'constipation',
    label: '便秘',
    shortLabel: '便秘',
    domain: '排泄',
    priority: 3,
    focus: ['rehab'],
    assess(ctx) {
      const reasons = [];
      let score = 0;
      if (textHas(ctx, /便秘|排便困难|大便干|数日未解/)) { score = 86; reasons.push('存在便秘/排便困难记录'); }
      if (ctx.mobility === '卧床' || (ctx.scores.adl !== null && Number(ctx.scores.adl) <= 60)) {
        score = Math.max(score, 54); reasons.push('活动量减少');
      }
      if (ctx.medFlags.opioid) { score = Math.max(score, 68); reasons.push('使用阿片类镇痛药物'); }
      if (ctx.age >= 65) { score = Math.max(score, 42); reasons.push(`年龄 ${ctx.age} 岁`); }
      if (group(ctx, 'stroke') || group(ctx, 'hip')) { score = Math.max(score, 48); reasons.push('卧床/活动受限'); }
      return { score, reasons };
    },
    related(ctx) {
      const factors = [];
      if (ctx.medFlags.opioid) factors.push('阿片类药物致肠蠕动减慢');
      if (ctx.mobility === '卧床') factors.push('活动减少');
      if (ctx.age >= 65) factors.push('高龄、肠蠕动减弱');
      return factors.length
        ? `与${factors.join('、')}及饮食结构改变有关`
        : '与活动减少、膳食纤维及水分摄入不足有关';
    },
    goal() {
      return '患者排便恢复至每 1–3 天 1 次或达到既往规律，粪便性状适宜，排便时无明显痛苦和用力。';
    },
    individualized(ctx) {
      if (ctx.medFlags.opioid) {
        return '使用阿片类药物时便秘风险显著增加，应提前进行预防性评估和饮食/活动干预，而非等到便秘发生。';
      }
      return '排便管理需结合患者既往排便习惯、饮食偏好和如厕隐私需求，避免只依赖缓泻剂。';
    },
    measures() {
      return [
        {
          text: '入院时询问既往排便频率、性状、用药及如厕习惯，之后每班或每日评估排便情况，使用统一描述记录。',
          evidence: '以患者既往规律为参照，有助于识别真正的排便改变。'
        },
        {
          text: '在病情允许下增加水分和膳食纤维摄入，选择蔬菜、水果、全谷物，结合患者咀嚼能力调整食物质地。',
          evidence: '水分与膳食纤维可改善粪便性状和肠道传输。'
        },
        {
          text: '鼓励床上翻身、床边坐起及适度行走；卧床患者可进行腹部顺时针按摩和腹式呼吸训练。',
          evidence: '活动与腹部按摩可促进肠蠕动。'
        },
        {
          text: '提供私密、充足的如厕时间，协助建立定时排便习惯；排便时抬高双脚、避免过度用力。',
          evidence: '尊重如厕习惯和排便体位有助于减少排便困难。'
        },
        {
          text: '遵医嘱使用缓泻剂或开塞露，观察疗效与不良反应；出现腹痛、腹胀、停止排气排便时及时报告，警惕肠梗阻。',
          evidence: '药物干预需结合症状评估，避免掩盖肠梗阻等急症。'
        }
      ];
    },
    eval() {
      return '患者排便恢复至既往规律或每 1–3 天 1 次，粪便性状适宜，排便时无明显痛苦。';
    }
  },

  {
    id: 'sleep',
    label: '睡眠形态紊乱',
    shortLabel: '睡眠',
    domain: '活动/休息',
    priority: 3,
    focus: ['psych'],
    assess(ctx) {
      const reasons = [];
      let score = 0;
      if (ctx.psycho.sleep === '差') { score = 86; reasons.push('自述睡眠质量差'); }
      else if (ctx.psycho.sleep === '一般') { score = 42; reasons.push('睡眠质量一般'); }
      if (ctx.vitals.pain !== null && Number(ctx.vitals.pain) >= 4) { score = Math.max(score, 66); reasons.push('疼痛影响睡眠'); }
      if (ctx.psycho.mood === '焦虑' || ctx.psycho.mood === '恐惧') { score = Math.max(score, 52); reasons.push('焦虑/恐惧情绪'); }
      return { score, reasons };
    },
    related(ctx) {
      if (ctx.vitals.pain !== null && Number(ctx.vitals.pain) >= 4) return '与疼痛、病室环境及治疗操作干扰有关';
      return '与疾病不适、环境改变、焦虑及夜间治疗操作干扰有关';
    },
    goal() {
      return '患者夜间连续睡眠时间延长，自述睡眠质量改善；夜间因疼痛、噪音或焦虑醒来的次数减少。';
    },
    individualized(ctx) {
      if (ctx.psycho.sleep === '差' && ctx.psycho.concerns) {
        return '患者睡眠差可能与担忧相互影响，晚间沟通应聚焦可执行的安抚与信息确认，避免反复讨论不确定的预后。';
      }
      return '改善睡眠应从疼痛、环境、情绪和作息四条线索同时评估，避免只依赖安眠药物。';
    },
    measures() {
      return [
        {
          text: '评估入睡时间、夜醒次数、总睡眠时间及日间困倦，询问疼痛、噪音、如厕和焦虑等影响因素。',
          evidence: '睡眠评估应覆盖主观感受与具体干扰因素。'
        },
        {
          text: '集中夜间治疗与护理操作，减少不必要打扰；调暗灯光、降低仪器报警音量，保持病室安静。',
          evidence: '环境与操作安排是住院患者睡眠保护的可控因素。'
        },
        {
          text: '睡前协助排尿、调整舒适体位，必要时按医嘱处理疼痛；避免睡前大量饮水、浓茶和咖啡。',
          evidence: '减少夜间不适与如厕次数有助于维持睡眠连续性。'
        },
        {
          text: '指导腹式呼吸、渐进性肌肉放松或听舒缓音乐；白天适度活动、限制长时间午睡。',
          evidence: '非药物干预可作为改善睡眠的一线辅助措施。'
        },
        {
          text: '必要时与医生讨论睡眠问题，避免自行使用镇静药物；观察药物对跌倒和意识状态的影响。',
          evidence: '镇静药物可能增加跌倒和谵妄风险，需谨慎评估。'
        }
      ];
    },
    eval() {
      return '患者自述入睡较前容易、夜醒次数减少，日间精神状态改善，能在不依赖镇静药物的情况下获得基本睡眠。';
    }
  },

  {
    id: 'bleeding',
    label: '有出血的危险',
    shortLabel: '出血风险',
    domain: '安全',
    priority: 1,
    focus: ['safety'],
    assess(ctx) {
      const reasons = [];
      let score = 0;
      if (ctx.medFlags.anticoagulant) { score = 88; reasons.push('使用抗凝/抗血小板药物'); }
      if (ctx.surgery) { score = Math.max(score, 44); reasons.push('近期手术'); }
      if (textHas(ctx, /血小板(减少|低)|凝血(功能)?异常|贫血|黑便|血尿/)) {
        score = Math.max(score, 74); reasons.push('病史/检验提示出血相关风险');
      }
      return { score, reasons };
    },
    related(ctx) {
      if (ctx.medFlags.anticoagulant) return '与使用抗凝/抗血小板药物、凝血功能受抑有关';
      return '与手术创伤、凝血功能异常及血管完整性受损有关';
    },
    goal() {
      return '住院期间不发生明显出血；患者及照护者能识别皮肤瘀斑、牙龈出血、黑便、血尿等出血征象并及时报告。';
    },
    individualized(ctx) {
      if (ctx.medFlags.anticoagulant) {
        return '本例使用抗凝/抗血小板药物，任何跌倒、穿刺或侵入性操作前都应评估出血风险，并避免自行加用非甾体抗炎药。';
      }
      return '出血风险需结合用药、凝血指标和侵入性操作动态评估，重点在早识别、早报告。';
    },
    measures(ctx) {
      return [
        {
          text: '评估用药史、凝血功能及血小板计数，记录牙龈、鼻腔、皮肤、穿刺点和消化道出血征象。',
          evidence: '用药与实验室指标结合能更准确识别出血风险。'
        },
        {
          text: ctx.medFlags.anticoagulant
            ? '进行抗凝药物安全教育：按时按量服用，不自行停药或加药，避免同时使用阿司匹林/布洛芬等增加出血风险的药物。'
            : '遵医嘱复查凝血功能，侵入性操作后延长按压时间并观察渗血情况。',
          evidence: '用药依从性与药物相互作用是抗凝安全的关键。'
        },
        {
          text: '指导使用软毛牙刷、电动剃须刀，避免抠鼻、用力擤鼻和剧烈碰撞；跌倒高风险者同步落实防跌倒措施。',
          evidence: '减少黏膜和皮肤机械性损伤可降低出血事件。'
        },
        {
          text: '观察意识、面色、心率、血压及尿量变化，警惕隐匿性出血；出现黑便、呕血、血尿或突发头痛立即报告。',
          evidence: '早期血流动力学变化可能先于明显出血症状出现。'
        },
        {
          text: '出院前提供抗凝随访计划、出血预警清单及紧急联系方式，确保患者知道何时需要立即就医。',
          evidence: '清晰的随访与预警计划可提高抗凝治疗安全性。'
        }
      ];
    },
    eval() {
      return '住院期间无皮肤瘀斑扩大、牙龈/鼻腔出血、黑便或血尿；患者能正确复述抗凝用药注意事项及出血预警信号。';
    }
  }
];

/* ------------------------------------------------------------------ */
/* 评估辅助                                                           */
/* ------------------------------------------------------------------ */

export function getToolInfo(id) {
  return RISK_TOOL_INFO.find((tool) => tool.short.toLowerCase() === String(id).toLowerCase());
}

/* ------------------------------------------------------------------ */
/* 报告参考资料                                                       */
/* ------------------------------------------------------------------ */

export const REFERENCE_LIBRARY = [
  {
    id: 'hip',
    tag: '骨科',
    citation: '中华医学会骨科学分会创伤骨科学组. 老年髋部骨折围术期护理临床实践专家共识（2023版）[J]. 中华创伤杂志, 2023, 39(3): 214-222.'
  },
  {
    id: 'diabetes',
    tag: '糖尿病',
    citation: '中华医学会糖尿病学分会. 中国2型糖尿病防治指南（2020年版）[J]. 中华糖尿病杂志, 2021, 13(4): 315-409.'
  },
  {
    id: 'stroke',
    tag: '脑卒中',
    citation: '中华医学会神经病学分会, 中华医学会神经病学分会脑血管病学组. 中国急性缺血性卒中诊治指南2023[J]. 中华神经科杂志, 2024, 57(6): 523-559.'
  },
  {
    id: 'copd',
    tag: '呼吸',
    citation: '中华医学会呼吸病学分会慢性阻塞性肺疾病学组, 中国医师协会呼吸医师分会慢性阻塞性肺疾病工作委员会. 慢性阻塞性肺疾病诊治指南（2021年修订版）[J]. 中华结核和呼吸杂志, 2021, 44(3): 170-205.'
  },
  {
    id: 'heart',
    tag: '心血管',
    citation: '中华医学会心血管病学分会, 中国医师协会心血管内科医师分会, 等. 中国心力衰竭诊断和治疗指南2024[J]. 中华心血管病杂志, 2024, 52(3): 235-275.'
  },
  {
    id: 'vte',
    tag: 'VTE',
    citation: '全国肺栓塞和深静脉血栓形成防治能力建设项目专家委员会《医院内静脉血栓栓塞症防治质量评价与管理指南（2022版）》编写专家组. 医院内静脉血栓栓塞症防治质量评价与管理指南（2022版）[J]. 中华医学杂志, 2022, 102(42): 3338-3348.'
  },
  {
    id: 'pressure',
    tag: '压力性损伤',
    citation: '《压力性溃疡/损伤预防和治疗临床实践指南》翻译组. 2019版压力性溃疡/损伤预防和治疗临床实践指南（中文版）[J]. 中华护理杂志, 2020, 55(增刊): 176-182.'
  },
  {
    id: 'fall',
    tag: '跌倒',
    citation: '中华护理学会. 成人住院患者跌倒风险评估及预防: T/CNAS 18—2020[S]. 北京: 中华护理学会, 2020.'
  },
  {
    id: 'nanda',
    tag: '护理诊断',
    citation: 'Herdman T H, Kamitsuru S, Lopes C T. NANDA International Nursing Diagnoses: Definitions and Classification 2021–2023[M]. 12th ed. New York: Thieme, 2021.'
  },
  {
    id: 'nutrition',
    tag: '营养',
    citation: '中国营养学会. 中国居民膳食指南（2022）[M]. 北京: 人民卫生出版社, 2022.'
  },
  {
    id: 'nursing',
    tag: '护理分级',
    citation: '中华人民共和国国家卫生健康委员会. 护理分级标准: WS/T 431—2023[S]. 北京: 中国标准出版社, 2023.'
  }
];

/* ------------------------------------------------------------------ */
/* 示例个案                                                           */
/* ------------------------------------------------------------------ */

const baseProfile = {
  name: '',
  age: '',
  gender: '',
  dept: '',
  admissionDate: '',
  occupation: '',
  education: '',
  marital: '',
  nursingLevel: '',
  diagnosis: '',
  chiefComplaint: '',
  currentHistory: '',
  pastHistory: '',
  allergy: '',
  meds: '',
  surgery: '',
  height: '',
  weight: '',
  customTitle: ''
};

const baseAssessment = {
  vitals: { temp: '', pulse: '', resp: '', bp: '', spo2: '', pain: '' },
  consciousness: '',
  scores: { adl: '', morse: '', braden: '' },
  labs: { albumin: '', hemoglobin: '', glucose: '', creatinine: '', wbc: '' },
  mobility: '',
  devices: [],
  psycho: {
    residence: '',
    caregiver: '',
    mood: '',
    sleep: '',
    cognition: '',
    economic: '',
    literacy: '',
    concerns: ''
  },
  difficulties: ''
};

export function emptyCase() {
  const now = new Date().toISOString();
  return {
    id: `case-${Date.now()}`,
    createdAt: now,
    updatedAt: now,
    step: 1,
    profile: { ...baseProfile },
    assessment: {
      ...baseAssessment,
      vitals: { ...baseAssessment.vitals },
      scores: { ...baseAssessment.scores },
      labs: { ...baseAssessment.labs },
      psycho: { ...baseAssessment.psycho },
      devices: []
    },
    options: {
      focus: [],
      style: 'academic',
      includeCover: true,
      includeRefs: true,
      layout: 'classic',
      outline: {},
      sourceMeta: null,
      outcome: '',
      author: '',
      institution: ''
    },
    selectedDx: [],
    customDx: []
  };
}

export const TEMPLATES = [
  {
    id: 'hip',
    title: '老年髋部骨折围手术期',
    subtitle: '高龄 · 疼痛 · 跌倒与 VTE 双重风险',
    tag: '骨科',
    icon: 'bone',
    featured: true,
    suggestedDx: ['pain', 'fall', 'vte', 'pressure', 'nutrition', 'anxiety'],
    focus: ['safety', 'pain', 'rehab', 'chronic'],
    style: 'academic',
    outcome: '术后第 3 天 NRS 3 分，可在助行器辅助下床旁站立；住院期间未发生跌倒、压力性损伤及 VTE。',
    profile: {
      ...baseProfile,
      name: '王秀兰（化名）',
      nursingLevel: '一级护理',
      age: '78',
      gender: '女',
      dept: '骨科',
      admissionDate: '2026-11-18',
      occupation: '退休教师',
      education: '高中/中专',
      marital: '丧偶',
      diagnosis: '左侧股骨颈骨折',
      chiefComplaint: '跌倒后左髋部疼痛、活动受限 4 小时。',
      currentHistory: '患者 4 小时前在家中卫生间滑倒，左髋部着地，当即感剧烈疼痛，无法站立行走，无昏迷、头痛及恶心呕吐。急诊 X 线提示左侧股骨颈骨折，入院后行左侧人工股骨头置换术，现术后第 3 天，生命体征平稳。',
      pastHistory: '高血压病史 15 年，规律服用氨氯地平，自述血压控制在 140/80 mmHg 左右；2 型糖尿病 8 年，口服二甲双胍。否认冠心病、脑卒中史。',
      allergy: '青霉素过敏（皮试阳性）',
      meds: '氨氯地平 5 mg qd；二甲双胍 0.5 g bid',
      surgery: '左侧人工股骨头置换术（术后第 3 天）',
      height: '158',
      weight: '52'
    },
    assessment: {
      vitals: { temp: '36.7', pulse: '88', resp: '19', bp: '156/84', spo2: '96', pain: '7' },
      consciousness: '清醒',
      scores: { adl: '45', morse: '60', braden: '16' },
      labs: { albumin: '33', hemoglobin: '108', glucose: '8.6', creatinine: '92', wbc: '7.8' },
      mobility: '需协助行走',
      devices: ['外周静脉留置针'],
      psycho: {
        residence: '与家人同住',
        caregiver: '子女',
        mood: '焦虑',
        sleep: '差',
        cognition: '正常',
        economic: '一般',
        literacy: '较高',
        concerns: '担心手术风险和术后疼痛，也怕给女儿添负担。'
      },
      difficulties: '高龄、合并高血压和糖尿病，围手术期血压与血糖波动；术后早期活动与跌倒、VTE 风险并存。'
    }
  },
  {
    id: 'diabetes',
    title: '2型糖尿病血糖管理',
    subtitle: '饮食误区 · 用药教育 · 低血糖防范',
    tag: '内分泌',
    icon: 'droplet',
    featured: true,
    suggestedDx: ['knowledge', 'hypoglycemia', 'anxiety', 'infection'],
    focus: ['chronic', 'nutrition', 'continuity'],
    style: 'academic',
    outcome: '出院时空腹血糖 6.8 mmol/L，患者能正确演示血糖监测并复述低血糖处理步骤。',
    profile: {
      ...baseProfile,
      name: '李建国（化名）',
      nursingLevel: '二级护理',
      age: '56',
      gender: '男',
      dept: '内分泌科',
      admissionDate: '2026-11-22',
      occupation: '个体经营者',
      education: '初中',
      marital: '已婚',
      diagnosis: '2 型糖尿病伴血糖控制不佳',
      chiefComplaint: '多饮、多尿伴乏力 1 个月。',
      currentHistory: '患者 1 个月前无明显诱因出现多饮、多尿，每日饮水约 3000 mL，伴乏力、体重下降约 3 kg。门诊空腹血糖 13.2 mmol/L，糖化血红蛋白 9.8%，为进一步调整治疗收入院。',
      pastHistory: '高血压 5 年，服用缬沙坦，血压控制在 130/80 mmHg 左右。否认冠心病、脑卒中史。',
      allergy: '否认药物及食物过敏史',
      meds: '二甲双胍 0.5 g bid；格列美脲 2 mg qd；缬沙坦 80 mg qd',
      surgery: '无',
      height: '172',
      weight: '84'
    },
    assessment: {
      vitals: { temp: '36.5', pulse: '82', resp: '18', bp: '136/82', spo2: '98', pain: '0' },
      consciousness: '清醒',
      scores: { adl: '100', morse: '15', braden: '23' },
      labs: { albumin: '39', hemoglobin: '142', glucose: '11.8', creatinine: '78', wbc: '6.4' },
      mobility: '自主行走',
      devices: [],
      psycho: {
        residence: '与家人同住',
        caregiver: '配偶',
        mood: '焦虑',
        sleep: '一般',
        cognition: '正常',
        economic: '一般',
        literacy: '较低',
        concerns: '担心打胰岛素会上瘾，也不知道主食到底该怎么吃。'
      },
      difficulties: '健康素养较低，存在用药与饮食误区；需要把知识转化为每天可执行的行为，并兼顾工作应酬。'
    }
  },
  {
    id: 'stroke',
    title: '脑卒中偏瘫康复护理',
    subtitle: '吞咽安全 · 早期康复 · 照护者支持',
    tag: '神经内科',
    icon: 'brain',
    featured: true,
    suggestedDx: ['aspiration', 'fall', 'selfcare', 'bleeding', 'anxiety'],
    focus: ['safety', 'rehab', 'psych', 'continuity'],
    style: 'reflective',
    outcome: '住院第 10 天可在一人协助下床旁站立，经口进食糊状食物无明显呛咳，未发生误吸。',
    profile: {
      ...baseProfile,
      name: '张桂英（化名）',
      nursingLevel: '一级护理',
      age: '69',
      gender: '女',
      dept: '神经内科',
      admissionDate: '2026-11-24',
      occupation: '退休工人',
      education: '小学及以下',
      marital: '已婚',
      diagnosis: '急性缺血性脑卒中（右侧肢体偏瘫）',
      chiefComplaint: '突发右侧肢体无力伴言语含糊 6 小时。',
      currentHistory: '患者晨起时被发现右侧肢体无力、持物不稳，言语含糊，饮水时有呛咳，无头痛及呕吐。急诊头颅 CT 排除出血，诊断为急性缺血性脑卒中，予静脉溶栓后收入院。',
      pastHistory: '高血压 10 年，未规律监测；心房颤动 3 年，长期服用利伐沙班。否认糖尿病史。',
      allergy: '否认药物过敏史',
      meds: '利伐沙班 20 mg qd；美托洛尔 47.5 mg qd',
      surgery: '无',
      height: '160',
      weight: '61'
    },
    assessment: {
      vitals: { temp: '36.8', pulse: '88', resp: '19', bp: '162/92', spo2: '96', pain: '0' },
      consciousness: '清醒',
      scores: { adl: '35', morse: '55', braden: '15' },
      labs: { albumin: '36', hemoglobin: '128', glucose: '6.8', creatinine: '80', wbc: '7.2' },
      mobility: '卧床',
      devices: ['外周静脉留置针', '胃管'],
      psycho: {
        residence: '与家人同住',
        caregiver: '配偶',
        mood: '低落',
        sleep: '差',
        cognition: '正常',
        economic: '有压力',
        literacy: '较低',
        concerns: '最担心以后不能再走路，也怕老伴一个人照顾不了自己。'
      },
      difficulties: '吞咽障碍与误吸风险、偏瘫康复、抗凝出血风险叠加；患者健康素养较低，照护者年纪大且缺乏照护经验。'
    }
  },
  {
    id: 'copd',
    title: '慢阻肺急性加重',
    subtitle: '氧疗安全 · 气道清理 · 活动恐惧',
    tag: '呼吸科',
    icon: 'lung',
    featured: true,
    suggestedDx: ['gas', 'airway', 'anxiety', 'knowledge'],
    focus: ['safety', 'rehab', 'chronic'],
    style: 'briefing',
    outcome: '出院时静息 SpO₂ 93%，可完成床旁洗漱及短距离行走，能正确使用吸入装置。',
    profile: {
      ...baseProfile,
      name: '赵德明（化名）',
      nursingLevel: '一级护理',
      age: '72',
      gender: '男',
      dept: '呼吸与危重症医学科',
      admissionDate: '2026-11-20',
      occupation: '退休司机',
      education: '初中',
      marital: '已婚',
      diagnosis: '慢性阻塞性肺疾病急性加重',
      chiefComplaint: '反复咳嗽、咳痰 10 年，气促加重 3 天。',
      currentHistory: '患者 10 年来反复咳嗽、咳痰，冬季明显。3 天前受凉后咳痰增多、呈黄色黏痰，气促加重，夜间不能平卧，活动后明显，无发热及胸痛。急诊予抗感染、平喘治疗后收入院。',
      pastHistory: '吸烟 40 年，每日约 20 支，未戒烟；高血压 8 年。否认糖尿病史。',
      allergy: '否认药物过敏史',
      meds: '噻托溴铵吸入剂；布地奈德福莫特罗吸入剂；氨氯地平',
      surgery: '无',
      height: '170',
      weight: '58'
    },
    assessment: {
      vitals: { temp: '37.8', pulse: '102', resp: '24', bp: '138/82', spo2: '89', pain: '1' },
      consciousness: '清醒',
      scores: { adl: '65', morse: '35', braden: '20' },
      labs: { albumin: '34', hemoglobin: '136', glucose: '7.2', creatinine: '88', wbc: '10.8' },
      mobility: '需协助行走',
      devices: ['氧疗', '外周静脉留置针'],
      psycho: {
        residence: '与家人同住',
        caregiver: '配偶',
        mood: '恐惧',
        sleep: '差',
        cognition: '正常',
        economic: '一般',
        literacy: '一般',
        concerns: '怕喘不上气，不敢活动，也担心以后离不开氧气。'
      },
      difficulties: '低氧与活动恐惧形成循环；需要在不加重气促的前提下逐步活动，并纠正吸入装置使用错误。'
    }
  },
  {
    id: 'gastric',
    title: '胃癌术后营养与管路',
    subtitle: '多管路 · 营养风险 · 早期活动',
    tag: '胃肠外科',
    icon: 'stomach',
    featured: false,
    suggestedDx: ['pain', 'nutrition', 'infection', 'vte', 'anxiety'],
    focus: ['safety', 'nutrition', 'rehab', 'psych'],
    style: 'academic',
    outcome: '术后第 4 天肛门排气，逐步过渡到流质饮食；未发生管路滑脱及切口感染。',
    profile: {
      ...baseProfile,
      name: '陈美华（化名）',
      nursingLevel: '一级护理',
      age: '63',
      gender: '女',
      dept: '胃肠外科',
      admissionDate: '2026-11-25',
      occupation: '退休会计',
      education: '大专及以上',
      marital: '已婚',
      diagnosis: '胃癌根治术后',
      chiefComplaint: '上腹隐痛伴食欲下降 3 个月，确诊胃癌 1 周。',
      currentHistory: '患者 3 个月来上腹隐痛、食欲下降，胃镜及病理确诊胃窦腺癌。2 天前在全麻下行腹腔镜胃癌根治术，术中留置胃管、腹腔引流管及导尿管，现术后第 2 天。',
      pastHistory: '慢性胃炎 10 年；否认高血压、糖尿病史。',
      allergy: '否认药物过敏史',
      meds: '术后镇痛泵；肠外营养；头孢类抗菌药物（皮试阴性）',
      surgery: '腹腔镜胃癌根治术（术后第 2 天）',
      height: '162',
      weight: '49'
    },
    assessment: {
      vitals: { temp: '37.4', pulse: '92', resp: '20', bp: '128/76', spo2: '97', pain: '5' },
      consciousness: '清醒',
      scores: { adl: '40', morse: '50', braden: '14' },
      labs: { albumin: '31', hemoglobin: '105', glucose: '6.4', creatinine: '72', wbc: '9.6' },
      mobility: '床旁活动',
      devices: ['胃管', '腹腔/切口引流管', '导尿管', '外周静脉留置针'],
      psycho: {
        residence: '与家人同住',
        caregiver: '配偶',
        mood: '焦虑',
        sleep: '一般',
        cognition: '正常',
        economic: '一般',
        literacy: '较高',
        concerns: '什么时候能排气吃饭？身上这么多管子会不会感染？也担心肿瘤复发。'
      },
      difficulties: '多管路并存、营养风险与早期活动需求叠加；患者对术后恢复节奏缺乏预期，容易因焦虑拒绝活动。'
    }
  },
  {
    id: 'heart',
    title: '心力衰竭容量管理',
    subtitle: '高龄 · 低血压 · 利尿与跌倒平衡',
    tag: '心血管',
    icon: 'heart',
    featured: false,
    suggestedDx: ['cardiac', 'fluid', 'fall', 'anxiety', 'knowledge'],
    focus: ['safety', 'chronic', 'continuity'],
    style: 'academic',
    outcome: '出院时双下肢水肿明显减轻，体重下降 2.3 kg，可平地行走 200 米无明显气促。',
    profile: {
      ...baseProfile,
      name: '周国强（化名）',
      nursingLevel: '一级护理',
      age: '81',
      gender: '男',
      dept: '心血管内科',
      admissionDate: '2026-11-19',
      occupation: '退休工程师',
      education: '大专及以上',
      marital: '已婚',
      diagnosis: '慢性心力衰竭急性加重（NYHA Ⅳ级）',
      chiefComplaint: '反复胸闷、气促 5 年，加重伴双下肢水肿 1 周。',
      currentHistory: '患者 5 年来活动后气促，1 周前受凉后气促加重，夜间不能平卧，双下肢水肿，尿量减少。急诊予利尿、扩血管治疗后收入院。',
      pastHistory: '冠心病 12 年，高血压 20 年，2 型糖尿病 5 年。否认脑卒中史。',
      allergy: '否认药物过敏史',
      meds: '呋塞米 20 mg qd；螺内酯 20 mg qd；沙库巴曲缬沙坦 50 mg bid；二甲双胍',
      surgery: '无',
      height: '168',
      weight: '66'
    },
    assessment: {
      vitals: { temp: '36.5', pulse: '96', resp: '22', bp: '102/64', spo2: '93', pain: '0' },
      consciousness: '清醒',
      scores: { adl: '50', morse: '45', braden: '17' },
      labs: { albumin: '32', hemoglobin: '118', glucose: '5.6', creatinine: '128', wbc: '6.9' },
      mobility: '需协助行走',
      devices: ['外周静脉留置针', '导尿管'],
      psycho: {
        residence: '与家人同住',
        caregiver: '配偶',
        mood: '焦虑',
        sleep: '差',
        cognition: '正常',
        economic: '一般',
        literacy: '一般',
        concerns: '晚上总是憋醒，很害怕；也担心反复住院拖累老伴。'
      },
      difficulties: '高龄、低血压与利尿治疗并存，容量管理与跌倒风险需要平衡；老伴照护能力有限，出院后自我监测需简化。'
    }
  }
];

/* ------------------------------------------------------------------ */
/* 小工具                                                             */
/* ------------------------------------------------------------------ */

export function truncate(text, length = 40) {
  const value = String(text || '').trim();
  return value.length > length ? `${value.slice(0, length)}…` : value;
}

export function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function templateCase(template) {
  const base = emptyCase();
  const profile = { ...base.profile, ...clone(template.profile) };
  const assessment = {
    ...base.assessment,
    ...clone(template.assessment),
    vitals: { ...base.assessment.vitals, ...(template.assessment?.vitals || {}) },
    scores: { ...base.assessment.scores, ...(template.assessment?.scores || {}) },
    labs: { ...base.assessment.labs, ...(template.assessment?.labs || {}) },
    psycho: { ...base.assessment.psycho, ...(template.assessment?.psycho || {}) },
    devices: clone(template.assessment?.devices || [])
  };
  return {
    ...base,
    profile,
    assessment,
    options: {
      ...base.options,
      focus: clone(template.focus || []),
      style: template.style || 'academic',
      layout: template.layout || 'classic',
      outline: {},
      sourceMeta: null,
      outcome: template.outcome || '',
      author: '',
      institution: ''
    },
    selectedDx: clone(template.suggestedDx || []),
    customDx: []
  };
}
