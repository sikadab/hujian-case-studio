/* 护见 · 虚拟病例生成器
   所有数据均为程序生成，不对应任何真实患者。 */

import { TEMPLATES, clone, templateCase } from './data.js';

const rand = (min, max) => min + Math.random() * (max - min);
const int = (min, max) => Math.floor(rand(min, max + 1));
const pick = (items) => items[Math.floor(Math.random() * items.length)];
const oneDecimal = (value) => String(Number(value.toFixed(1)));
const oneDecimalNumber = (value) => Number(Number(value).toFixed(1));

const FEMALE_NAMES = ['林秋兰', '周慧敏', '陈雅琴', '许桂芳', '沈玉梅', '郑淑珍', '何秀英', '唐月华', '宋清荷', '顾兰心'];
const MALE_NAMES = ['张建国', '李国强', '王志远', '周德明', '赵春生', '陈志刚', '刘文华', '黄伟民', '许守成', '罗永康'];
const OCCUPATIONS = ['退休教师', '退休工人', '个体经营者', '退休会计', '务农', '退休司机', '社区工作者', '办公室职员', '家庭主妇'];
const EDUCATION = ['小学及以下', '初中', '高中/中专', '大专及以上'];
const MARITAL = ['已婚', '丧偶', '离异'];
const RESIDENCE = ['与家人同住', '与家人同住', '独居', '养老机构'];
const CAREGIVERS = ['配偶', '子女', '护工', '无固定照护者'];
const MOODS = ['平静', '焦虑', '焦虑', '低落', '恐惧'];
const SLEEP = ['良好', '一般', '差'];
const COGNITION = ['正常', '正常', '正常', '轻度下降'];
const ECONOMY = ['无压力', '一般', '一般', '有压力'];
const LITERACY = ['较高', '一般', '一般', '较低'];
const ALLERGIES = ['否认药物及食物过敏史', '否认药物过敏史', '青霉素过敏（皮试阳性）', '否认已知过敏史'];
const ADMISSION_LABELS = { basic: '精简数据', standard: '标准数据', complex: '复杂情境' };

const SCENARIOS = [
  {
    id: 'hip',
    templateId: 'hip',
    label: '老年髋部骨折',
    tag: '骨科',
    icon: 'bone',
    hint: '高龄、术后疼痛、跌倒与 VTE',
    ageRange: [70, 88],
    gender: '女',
    heightRange: [150, 166],
    weightRange: [46, 62],
    vitals: { temp: [36.3, 37.1], pulse: [76, 96], resp: [17, 21], sbp: [132, 168], dbp: [72, 92], spo2: [94, 98], pain: [4, 8] },
    scores: { adl: [30, 55], morse: [45, 75], braden: [13, 18] },
    labs: { albumin: [29, 36], hemoglobin: [94, 120], glucose: [5.4, 10.2], creatinine: [62, 108], wbc: [6.2, 10.5] },
    devices: ['外周静脉留置针', '导尿管'],
    concerns: [
      '担心手术后不能再走路，也怕给女儿添负担。',
      '最怕翻身和下床时疼，想知道什么时候能自己上厕所。',
      '担心住院期间再次跌倒，夜里不敢一个人起身。'
    ],
    difficulties: '高龄、术后疼痛与活动限制并存，早期下床、防跌倒和 VTE 预防需要同步安排。'
  },
  {
    id: 'diabetes',
    templateId: 'diabetes',
    label: '2型糖尿病管理',
    tag: '内分泌',
    icon: 'droplet',
    hint: '饮食误区、用药教育与低血糖',
    ageRange: [45, 68],
    gender: '男',
    heightRange: [163, 178],
    weightRange: [58, 92],
    vitals: { temp: [36.2, 36.9], pulse: [68, 92], resp: [16, 20], sbp: [120, 152], dbp: [70, 92], spo2: [96, 99], pain: [0, 2] },
    scores: { adl: [88, 100], morse: [0, 24], braden: [19, 23] },
    labs: { albumin: [35, 43], hemoglobin: [118, 152], glucose: [8.2, 14.8], creatinine: [62, 96], wbc: [4.8, 8.6] },
    devices: [],
    concerns: [
      '担心打胰岛素会上瘾，也不知道主食到底该怎么吃。',
      '平时应酬多，怕血糖控制不住，更怕半夜低血糖。',
      '想知道水果能不能吃，药是不是要一辈子吃下去。'
    ],
    difficulties: '健康素养与工作应酬情境影响饮食执行，需把血糖监测、用药和进食安排变成可坚持的日常节律。'
  },
  {
    id: 'stroke',
    templateId: 'stroke',
    label: '脑卒中康复',
    tag: '神经内科',
    icon: 'brain',
    hint: '误吸、偏瘫、抗凝与照护者支持',
    ageRange: [58, 82],
    gender: '女',
    heightRange: [150, 166],
    weightRange: [48, 72],
    vitals: { temp: [36.3, 37.0], pulse: [70, 102], resp: [17, 22], sbp: [142, 178], dbp: [78, 98], spo2: [93, 98], pain: [0, 2] },
    scores: { adl: [20, 50], morse: [45, 72], braden: [12, 18] },
    labs: { albumin: [31, 38], hemoglobin: [108, 138], glucose: [5.4, 8.2], creatinine: [58, 102], wbc: [5.8, 9.8] },
    devices: ['外周静脉留置针', '胃管'],
    concerns: [
      '最担心以后不能再走路，也怕老伴一个人照顾不了自己。',
      '喝水会呛，担心一直不能正常吃饭。',
      '怕拖累子女，想知道回家后还能不能自己洗澡。'
    ],
    difficulties: '吞咽安全、偏瘫康复与抗凝出血风险叠加，照护者年纪较大，需要把训练动作分解到可执行的日常步骤。'
  },
  {
    id: 'copd',
    templateId: 'copd',
    label: '慢阻肺急性加重',
    tag: '呼吸科',
    icon: 'lung',
    hint: '低氧、排痰与活动恐惧',
    ageRange: [62, 84],
    gender: '男',
    heightRange: [160, 176],
    weightRange: [50, 74],
    vitals: { temp: [36.7, 38.0], pulse: [82, 108], resp: [21, 27], sbp: [124, 154], dbp: [72, 92], spo2: [87, 94], pain: [0, 2] },
    scores: { adl: [50, 76], morse: [25, 48], braden: [15, 21] },
    labs: { albumin: [31, 38], hemoglobin: [120, 148], glucose: [5.2, 8.0], creatinine: [58, 98], wbc: [8.8, 14.2] },
    devices: ['氧疗', '外周静脉留置针'],
    concerns: [
      '怕喘不上气不敢活动，也担心以后离不开氧气。',
      '痰咳不出来，夜里总觉得胸口闷。',
      '担心这次出院后很快又犯，不知道怎么预防。'
    ],
    difficulties: '低氧与活动恐惧形成循环，需要在监测下渐进活动，同时纠正吸入装置使用和戒烟认知。'
  },
  {
    id: 'heart',
    templateId: 'heart',
    label: '心力衰竭容量管理',
    tag: '心血管',
    icon: 'heart',
    hint: '水肿、低血压与跌倒平衡',
    ageRange: [72, 90],
    gender: '男',
    heightRange: [158, 174],
    weightRange: [54, 78],
    vitals: { temp: [36.2, 36.8], pulse: [80, 108], resp: [19, 25], sbp: [92, 126], dbp: [54, 74], spo2: [90, 96], pain: [0, 2] },
    scores: { adl: [35, 62], morse: [35, 60], braden: [14, 20] },
    labs: { albumin: [29, 36], hemoglobin: [102, 132], glucose: [5.0, 7.8], creatinine: [88, 154], wbc: [5.0, 9.0] },
    devices: ['外周静脉留置针', '导尿管'],
    concerns: [
      '晚上总是憋醒，很害怕；也担心反复住院拖累老伴。',
      '脚肿得厉害，不知道该不该多喝水。',
      '担心利尿后头晕摔倒，一个人不敢去厕所。'
    ],
    difficulties: '高龄、低血压与利尿治疗并存，容量管理和跌倒风险需要平衡；照护者年龄大，出院后的监测方案必须简单。'
  },
  {
    id: 'gastric',
    templateId: 'gastric',
    label: '胃癌术后护理',
    tag: '胃肠外科',
    icon: 'stomach',
    hint: '多管路、营养风险与早期活动',
    ageRange: [48, 72],
    gender: '女',
    heightRange: [150, 168],
    weightRange: [42, 65],
    vitals: { temp: [36.6, 37.8], pulse: [78, 102], resp: [17, 22], sbp: [112, 146], dbp: [64, 88], spo2: [95, 99], pain: [3, 7] },
    scores: { adl: [25, 53], morse: [30, 55], braden: [11, 17] },
    labs: { albumin: [27, 34], hemoglobin: [92, 122], glucose: [5.2, 8.0], creatinine: [54, 92], wbc: [8.0, 12.6] },
    devices: ['胃管', '腹腔/切口引流管', '导尿管', '外周静脉留置针'],
    concerns: [
      '什么时候能排气吃饭？身上这么多管子会不会感染？',
      '担心伤口长不好，也怕以后吃不下东西。',
      '怕活动时管子掉出来，不敢下床。'
    ],
    difficulties: '多管路、营养风险与术后早期活动需求叠加，患者因焦虑拒绝活动时，需用具体目标和疼痛管理建立信任。'
  },
  {
    id: 'renal',
    label: '慢性肾脏病管理',
    tag: '肾内科',
    icon: 'droplet',
    hint: '容量、贫血、营养与透析准备',
    ageRange: [52, 78],
    gender: '男',
    heightRange: [158, 176],
    weightRange: [50, 78],
    vitals: { temp: [36.2, 37.0], pulse: [72, 98], resp: [17, 22], sbp: [138, 176], dbp: [76, 98], spo2: [94, 98], pain: [0, 2] },
    scores: { adl: [45, 78], morse: [20, 45], braden: [14, 20] },
    labs: { albumin: [27, 35], hemoglobin: [76, 104], glucose: [4.8, 7.2], creatinine: [320, 620], wbc: [5.2, 9.4] },
    devices: ['外周静脉留置针'],
    concerns: [
      '担心以后要透析，也不知道现在还能吃什么。',
      '最近总是恶心、没力气，怕给家里增加负担。',
      '尿越来越少，脚也肿，想知道水到底能喝多少。'
    ],
    difficulties: '肾病饮食、容量控制与贫血管理相互制约，患者对透析存在恐惧，需要把复杂限制转成可执行的日常选择。',
    extra: {
      id: 'renal',
      title: '慢性肾脏病管理',
      subtitle: '容量 · 贫血 · 营养 · 透析准备',
      tag: '肾内科',
      icon: 'droplet',
      focus: ['safety', 'nutrition', 'chronic', 'continuity'],
      style: 'academic',
      outcome: '住院期间水肿减轻，患者能复述限盐、限液及规律复查要点，未发生跌倒。',
      suggestedDx: ['fluid', 'nutrition', 'anxiety', 'knowledge', 'fall'],
      profile: {
        name: '',
        age: '63',
        gender: '男',
        dept: '肾内科',
        admissionDate: '',
        occupation: '退休工人',
        education: '初中',
        marital: '已婚',
        nursingLevel: '一级护理',
        diagnosis: '慢性肾脏病 5 期',
        chiefComplaint: '乏力、恶心伴双下肢水肿 2 周。',
        currentHistory: '患者 2 周来乏力、食欲下降，伴双下肢水肿和尿量减少。门诊查血肌酐明显升高，为进一步评估容量状态及肾脏替代治疗准备收入院。',
        pastHistory: '高血压 12 年，规律服用氨氯地平；2 型糖尿病 6 年。否认冠心病、脑卒中史。',
        allergy: '否认药物过敏史',
        meds: '氨氯地平 5 mg qd；复方 α-酮酸片；碳酸司维拉姆',
        surgery: '无',
        height: '170',
        weight: '64'
      },
      assessment: {
        vitals: { temp: '36.6', pulse: '86', resp: '19', bp: '156/88', spo2: '96', pain: '1' },
        consciousness: '清醒',
        scores: { adl: '60', morse: '35', braden: '17' },
        labs: { albumin: '31', hemoglobin: '88', glucose: '6.2', creatinine: '486', wbc: '6.8' },
        mobility: '需协助行走',
        devices: ['外周静脉留置针'],
        psycho: {
          residence: '与家人同住',
          caregiver: '配偶',
          mood: '焦虑',
          sleep: '一般',
          cognition: '正常',
          economic: '一般',
          literacy: '一般',
          concerns: ''
        },
        difficulties: ''
      }
    }
  },
  {
    id: 'pneumonia',
    label: '社区获得性肺炎',
    tag: '呼吸科',
    icon: 'lung',
    hint: '发热、低氧、感染与活动耐力',
    ageRange: [55, 84],
    gender: '男',
    heightRange: [158, 176],
    weightRange: [50, 78],
    vitals: { temp: [37.6, 39.1], pulse: [88, 116], resp: [21, 28], sbp: [108, 146], dbp: [62, 88], spo2: [89, 95], pain: [1, 4] },
    scores: { adl: [45, 76], morse: [20, 48], braden: [14, 20] },
    labs: { albumin: [29, 37], hemoglobin: [112, 144], glucose: [5.4, 9.2], creatinine: [62, 112], wbc: [10.8, 17.0] },
    devices: ['外周静脉留置针', '氧疗'],
    concerns: [
      '总咳嗽、发热，担心肺里的炎症好不了。',
      '一活动就气促，怕出院后还是不能照顾自己。',
      '担心传染给家里的小孙子，不知道什么时候能抱他。'
    ],
    difficulties: '感染控制、氧合监测与活动耐力恢复并行，需关注患者对传染和家庭角色的担忧。',
    extra: {
      id: 'pneumonia',
      title: '社区获得性肺炎',
      subtitle: '发热 · 低氧 · 感染 · 活动耐力',
      tag: '呼吸科',
      icon: 'lung',
      focus: ['safety', 'rehab', 'psych', 'continuity'],
      style: 'academic',
      outcome: '出院时体温正常，静息 SpO₂ 96%，可在室内平地行走，患者能复述复诊与预警信号。',
      suggestedDx: ['gas', 'airway', 'infection', 'knowledge', 'anxiety'],
      profile: {
        name: '',
        age: '67',
        gender: '男',
        dept: '呼吸与危重症医学科',
        admissionDate: '',
        occupation: '退休职工',
        education: '高中/中专',
        marital: '已婚',
        nursingLevel: '一级护理',
        diagnosis: '社区获得性肺炎',
        chiefComplaint: '发热、咳嗽伴气促 4 天。',
        currentHistory: '患者 4 天前受凉后出现发热、咳嗽、咳黄痰，伴活动后气促。门诊胸片提示右下肺感染，予抗感染治疗后收入院。',
        pastHistory: '高血压 8 年，规律服药；否认慢性阻塞性肺疾病、糖尿病史。',
        allergy: '否认药物过敏史',
        meds: '氨氯地平；头孢类抗菌药物（皮试阴性）',
        surgery: '无',
        height: '170',
        weight: '66'
      },
      assessment: {
        vitals: { temp: '38.4', pulse: '104', resp: '24', bp: '132/80', spo2: '92', pain: '2' },
        consciousness: '清醒',
        scores: { adl: '60', morse: '35', braden: '17' },
        labs: { albumin: '33', hemoglobin: '132', glucose: '6.8', creatinine: '84', wbc: '13.2' },
        mobility: '需协助行走',
        devices: ['氧疗', '外周静脉留置针'],
        psycho: {
          residence: '与家人同住',
          caregiver: '子女',
          mood: '焦虑',
          sleep: '差',
          cognition: '正常',
          economic: '一般',
          literacy: '一般',
          concerns: ''
        },
        difficulties: ''
      }
    }
  }
];

export const VIRTUAL_SCENARIOS = SCENARIOS.map(({ extra, ...scenario }) => ({
  id: scenario.id,
  label: scenario.label,
  tag: scenario.tag,
  icon: scenario.icon,
  hint: scenario.hint
}));

export const VIRTUAL_COMPLEXITIES = [
  { id: 'basic', label: '精简', desc: '核心资料，快速生成' },
  { id: 'standard', label: '标准', desc: '完整评估与结局' },
  { id: 'complex', label: '复杂', desc: '更多共病与管路情境' }
];

function getBaseTemplate(scenario) {
  if (scenario.templateId) {
    const found = TEMPLATES.find((item) => item.id === scenario.templateId);
    if (found) return templateCase(found);
  }
  if (scenario.extra) return templateCase(scenario.extra);
  return templateCase(TEMPLATES[0]);
}

function randomVital(range, decimals = 0) {
  const value = rand(range[0], range[1]);
  return decimals ? oneDecimal(value) : String(Math.round(value));
}

function randomBP(scenario) {
  const sbp = Math.round(rand(scenario.vitals.sbp[0], scenario.vitals.sbp[1]));
  const dbp = Math.round(rand(scenario.vitals.dbp[0], Math.min(scenario.vitals.dbp[1], sbp - 28)));
  return `${sbp}/${dbp}`;
}

function recentDate() {
  const date = new Date();
  date.setDate(date.getDate() - int(0, 9));
  return date.toISOString().slice(0, 10);
}

function makeName(gender) {
  return `${pick(gender === '女' ? FEMALE_NAMES : MALE_NAMES)}（虚拟）`;
}

function setComplexity(caseData, scenario, complexity) {
  const devices = clone(caseData.assessment.devices || []);
  if (complexity === 'basic') {
    caseData.assessment.devices = devices.slice(0, 1);
    caseData.assessment.labs = {
      albumin: caseData.assessment.labs.albumin,
      hemoglobin: '',
      glucose: caseData.assessment.labs.glucose,
      creatinine: '',
      wbc: ''
    };
  } else if (complexity === 'complex') {
    const extraDevices = scenario.id === 'diabetes'
      ? ['外周静脉留置针']
      : ['中心静脉导管'].filter((item) => !devices.includes(item));
    caseData.assessment.devices = [...new Set([...devices, ...extraDevices])];
    caseData.assessment.scores.morse = String(Math.min(100, Number(caseData.assessment.scores.morse || 0) + int(4, 12)));
  }
}

export function generateVirtualCase(options = {}) {
  const scenario = SCENARIOS.find((item) => item.id === options.scenarioId) || pick(SCENARIOS);
  const complexity = VIRTUAL_COMPLEXITIES.some((item) => item.id === options.complexity)
    ? options.complexity
    : 'standard';
  const includeOutcome = options.includeOutcome !== false;
  const data = getBaseTemplate(scenario);
  const scenarioOutcome = scenario.extra?.outcome || data.options.outcome || '';
  const gender = Math.random() < 0.84 ? scenario.gender : (scenario.gender === '女' ? '男' : '女');
  const age = int(scenario.ageRange[0], scenario.ageRange[1]);
  const height = int(scenario.heightRange[0], scenario.heightRange[1]);
  const weight = int(scenario.weightRange[0], scenario.weightRange[1]);
  const basePsycho = data.assessment.psycho || {};
  const devices = complexity === 'basic' ? scenario.devices.slice(0, 1) : scenario.devices;

  data.id = `virtual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  data.isVirtual = true;
  data.virtualMeta = {
    scenarioId: scenario.id,
    scenarioLabel: scenario.label,
    complexity,
    complexityLabel: ADMISSION_LABELS[complexity],
    outcomeText: scenarioOutcome,
    createdAt: new Date().toISOString()
  };
  data.profile = {
    ...data.profile,
    name: makeName(gender),
    age: String(age),
    gender,
    dept: scenario.extra?.profile?.dept || data.profile.dept,
    admissionDate: recentDate(),
    occupation: pick(OCCUPATIONS),
    education: pick(EDUCATION),
    marital: pick(MARITAL),
    nursingLevel: age >= 75 || ['hip', 'stroke', 'heart'].includes(scenario.id) ? '一级护理' : '二级护理',
    diagnosis: data.profile.diagnosis,
    allergy: pick(ALLERGIES),
    height: String(height),
    weight: String(weight),
    customTitle: ''
  };
  data.assessment = {
    ...data.assessment,
    vitals: {
      temp: randomVital(scenario.vitals.temp, 1),
      pulse: randomVital(scenario.vitals.pulse),
      resp: randomVital(scenario.vitals.resp),
      bp: randomBP(scenario),
      spo2: randomVital(scenario.vitals.spo2),
      pain: randomVital(scenario.vitals.pain)
    },
    consciousness: pick(['清醒', '清醒', '清醒', '嗜睡']),
    scores: {
      adl: randomVital(scenario.scores.adl),
      morse: randomVital(scenario.scores.morse),
      braden: randomVital(scenario.scores.braden)
    },
    labs: {
      albumin: randomVital(scenario.labs.albumin, 1),
      hemoglobin: String(Math.round(rand(scenario.labs.hemoglobin[0], scenario.labs.hemoglobin[1]))),
      glucose: randomVital(scenario.labs.glucose, 1),
      creatinine: String(Math.round(rand(scenario.labs.creatinine[0], scenario.labs.creatinine[1]))),
      wbc: randomVital(scenario.labs.wbc, 1)
    },
    mobility: pick(['自主行走', '需协助行走', '床旁活动', '卧床']),
    devices: devices.slice(0, complexity === 'basic' ? 1 : undefined),
    psycho: {
      ...basePsycho,
      residence: pick(RESIDENCE),
      caregiver: pick(CAREGIVERS),
      mood: pick(MOODS),
      sleep: pick(SLEEP),
      cognition: pick(COGNITION),
      economic: pick(ECONOMY),
      literacy: pick(LITERACY),
      concerns: pick(scenario.concerns)
    },
    difficulties: scenario.difficulties
  };
  // 让评分与叙事保持大致一致：高龄卧床者风险不宜过低，年轻可自主活动者不宜全部高危。
  if (data.assessment.mobility === '卧床') {
    data.assessment.scores.morse = String(Math.max(Number(data.assessment.scores.morse), 45));
    data.assessment.scores.adl = String(Math.min(Number(data.assessment.scores.adl), 50));
  }
  if (data.assessment.consciousness === '嗜睡') {
    data.assessment.mobility = '卧床';
    data.assessment.scores.morse = String(Math.max(Number(data.assessment.scores.morse), 45));
  }
  setComplexity(data, scenario, complexity);
  data.options = {
    ...data.options,
    focus: clone(scenario.extra?.focus || data.options.focus || []),
    style: pick(['academic', 'academic', 'reflective', 'briefing']),
    layout: data.options.layout || 'classic',
    includeCover: true,
    includeRefs: true,
    outcome: includeOutcome ? scenarioOutcome : '',
    author: '',
    institution: '',
    outline: {},
    sourceMeta: null
  };
  data.selectedDx = clone(scenario.extra?.suggestedDx || data.selectedDx || []);
  data.customDx = [];
  data.step = 1;
  return data;
}

export function describeVirtualCase(caseData) {
  if (!caseData?.virtualMeta) return null;
  return {
    ...caseData.virtualMeta,
    patient: caseData.profile?.name || '虚拟患者',
    diagnosis: caseData.profile?.diagnosis || '待生成',
    age: caseData.profile?.age || '',
    gender: caseData.profile?.gender || ''
  };
}
