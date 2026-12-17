import type { Bank, Question, QuestionType } from "./types";

interface ChoiceSeed {
  id: string;
  type?: Extract<QuestionType, "single" | "multiple">;
  stem: string;
  options: string[];
  answer: string[];
  explanation: string;
  chapter: string;
  tags: string[];
  distractors?: Record<string, string>;
}

interface BlankSeed {
  id: string;
  stem: string;
  accepts: string[][];
  explanation: string;
  chapter: string;
  tags: string[];
}

function choice(seed: ChoiceSeed): Question {
  const letters = [...seed.answer].map((letter) => letter.toUpperCase()).sort();
  return {
    id: seed.id,
    type: seed.type ?? (letters.length > 1 ? "multiple" : "single"),
    stem: seed.stem,
    options: seed.options,
    answer: letters,
    explanation: seed.explanation,
    chapter: seed.chapter,
    tags: seed.tags,
    distractors: seed.distractors,
  };
}

function blank(seed: BlankSeed): Question {
  return {
    id: seed.id,
    type: "blank",
    stem: seed.stem,
    options: [],
    answer: seed.accepts.map((list) => list[0] ?? ""),
    accepts: seed.accepts,
    explanation: seed.explanation,
    chapter: seed.chapter,
    tags: seed.tags,
  };
}

const publicHealth: Question[] = [
  choice({
    id: "ph-incidence",
    stem: "某地 2024 年年中人口 20 万，当年新发某病 400 例。计算该病年发病率时，分子应当是？",
    options: ["400，即该年新发病例数", "400 除以年末尚存的旧病例数", "该年全部现存病例数", "该病当年死亡人数"],
    answer: ["A"],
    chapter: "流行病学",
    tags: ["发病率"],
    explanation: "发病率＝一定期间内新发病例数 ÷ 同期暴露人口数。年中人口常用来估计暴露人口。旧病例、现存病例和死亡人数都不作分子。",
    distractors: {
      B: "旧病例不进入发病率，也不能拿来当分母。",
      C: "现存病例对应的是患病率，不是发病率。",
      D: "死亡人数用于死亡率或病死率，不是发病率的分子。",
    },
  }),
  choice({
    id: "ph-prevalence",
    stem: "下列哪一项计算的是患病率，而不是发病率？",
    options: [
      "某年新诊断的糖尿病例数 ÷ 年平均人口",
      "某一时点现存的糖尿病患者数 ÷ 同期人口数",
      "队列随访中的新发病例数 ÷ 观察人时",
      "短时间内、小范围人群的新病例频率（罹患率）",
    ],
    answer: ["B"],
    chapter: "流行病学",
    tags: ["患病率", "发病率"],
    explanation: "患病率看的是某一时点或期间的现存病例。发病率、人时发病密度和罹患率都只计入新病例。",
    distractors: {
      A: "分子是新诊断病例，这是发病率的结构。",
      C: "人时发病密度仍是发病指标，方向是新病例。",
      D: "罹患率是短时间、小范围的发病频率，不是患病率。",
    },
  }),
  choice({
    id: "ph-cohort",
    stem: "按暴露分组后向前随访结局，并能直接计算发病率的分析性研究是？",
    options: ["病例对照研究", "队列研究", "现况调查", "个例调查"],
    answer: ["B"],
    chapter: "流行病学",
    tags: ["队列研究"],
    explanation: "队列研究由因到果，可以计算发病率、相对危险度和归因危险度。病例对照由果及因，得到的是比值比。",
    distractors: {
      A: "病例对照不能直接得到发病率，衡量关联用的是 OR。",
      C: "现况调查描述的是某一时点的患病情况，不随访结局。",
      D: "个例调查针对个别病例或事件，不是按暴露分组的分析性研究。",
    },
  }),
  choice({
    id: "ph-casecontrol",
    type: "multiple",
    stem: "关于病例对照研究，哪些说法正确？",
    options: ["适用于罕见病", "可以同时探讨一种疾病的多种可疑因素", "能直接计算发病率", "相对省时、省力、省费用"],
    answer: ["A", "B", "D"],
    chapter: "流行病学",
    tags: ["病例对照"],
    explanation: "病例对照按患病与否抽样，再回溯暴露，适合罕见病，也能同时看多种因素，花费通常低于长队列。它不能直接计算发病率。",
    distractors: {
      C: "没有完整的暴露队列，就不能直接算出发病率。",
    },
  }),
  choice({
    id: "ph-or",
    stem: "一项病例对照研究得到 OR＝2.8，95% 可信区间为 1.3～5.6。最恰当的说法是？",
    options: [
      "暴露组的发病率是非暴露组的 2.8 倍",
      "暴露与疾病呈正相关，而且这一关联有统计学意义",
      "可信区间跨过 1，不能认为存在关联",
      "OR 不能用来判断关联方向",
    ],
    answer: ["B"],
    chapter: "流行病学",
    tags: ["比值比"],
    explanation: "OR＞1 且可信区间不包含 1，说明暴露与疾病呈正相关，并且在 α＝0.05 的水准上有统计学意义。OR 不是发病率之比。",
    distractors: {
      A: "发病率之比是相对危险度 RR，病例对照研究不能直接得到它。",
      C: "1.3～5.6 的下限大于 1，并没有跨过 1。",
      D: "OR＞1 表示正相关，OR＜1 表示负相关，方向是可以判断的。",
    },
  }),
  choice({
    id: "ph-sensitivity",
    stem: "某筛检试验检查 100 名患者，80 人为阳性；检查 100 名非患者，90 人为阴性。该试验的灵敏度是？",
    options: ["80%", "90%", "85%", "20%"],
    answer: ["A"],
    chapter: "筛检与诊断",
    tags: ["灵敏度", "特异度"],
    explanation: "灵敏度＝真阳性 ÷（真阳性＋假阴性）＝80/100＝80%。90% 是特异度，20% 是假阴性率，85% 只是两个百分数的平均数，没有定义。",
    distractors: {
      B: "90% 是特异度：真阴性 ÷（真阴性＋假阳性）。",
      C: "把灵敏度和特异度平均，并不是一个筛检指标。",
      D: "20% 是假阴性率，也就是 1－灵敏度。",
    },
  }),
  blank({
    id: "ph-youden",
    stem: "约登指数＝灵敏度____特异度____1。",
    accepts: [
      ["+", "＋", "加", "加上"],
      ["-", "－", "−", "减", "减去"],
    ],
    chapter: "筛检与诊断",
    tags: ["约登指数"],
    explanation: "约登指数＝灵敏度＋特异度－1，范围在 0 到 1 之间，用来综合反映筛检试验发现病人和排除非病人的能力。",
  }),
  choice({
    id: "ph-bias",
    stem: "调查员对病例追问暴露史，明显比对照组更细、更久。这样最可能引入哪一种偏倚？",
    options: ["选择偏倚", "信息偏倚", "混杂偏倚", "领先时间偏倚"],
    answer: ["B"],
    chapter: "流行病学",
    tags: ["偏倚"],
    explanation: "两组收集信息的方式不一致，属于信息偏倚里的调查者偏倚。选择偏倚发生在研究对象的纳入，混杂来自第三个因素，领先时间偏倚见于筛检。",
    distractors: {
      A: "选择偏倚指出组或入组的方式不同，不是追问详略不同。",
      C: "混杂是暴露和疾病之外的因素同时与二者有关。",
      D: "领先时间偏倚是筛检把诊断时间提前，从而显得生存期变长。",
    },
  }),
  choice({
    id: "ph-chain",
    type: "multiple",
    stem: "传染病在人群中流行，必须同时具备哪些基本环节？",
    options: ["传染源", "传播途径", "易感人群", "病死率"],
    answer: ["A", "B", "C"],
    chapter: "传染病",
    tags: ["流行过程"],
    explanation: "流行过程的三个基本环节是传染源、传播途径和易感人群。病死率是疾病严重程度的指标，不是构成流行的环节。",
    distractors: {
      D: "病死率描述死亡占病人的比例，切断它并不是防疫的三个环节之一。",
    },
  }),
  choice({
    id: "ph-sterile",
    stem: "杀灭或去除外环境中的一切微生物，包括细菌芽胞，应当称为？",
    options: ["消毒", "灭菌", "防腐", "清洁"],
    answer: ["B"],
    chapter: "环境卫生",
    tags: ["消毒", "灭菌"],
    explanation: "灭菌要求把包括细菌芽胞在内的全部微生物杀灭或去除。消毒是使病原微生物达到无害化，不一定杀死芽胞。防腐只是抑制微生物生长，清洁主要是去除污垢。",
    distractors: {
      A: "消毒不要求杀灭全部芽胞。",
      C: "防腐是抑制繁殖，不是杀灭一切微生物。",
      D: "清洁不等于达到无菌。",
    },
  }),
  choice({
    id: "ph-chlorine",
    stem: "饮用水采用氯化消毒时，下列哪一种情况会使消毒效果下降？",
    options: ["水的 pH 降低", "有效接触时间延长", "水温升高", "水中有机物增多"],
    answer: ["D"],
    chapter: "环境卫生",
    tags: ["饮水消毒"],
    explanation: "有机物会消耗有效氯，还可能生成消毒副产物。pH 偏低、水温较高、接触时间充足时，氯化消毒的效果更好。",
    distractors: {
      A: "pH 降低有利于次氯酸比例升高，消毒效果通常更好。",
      B: "接触时间延长，微生物与消毒剂的作用更充分。",
      C: "水温升高会加快消毒反应。",
    },
  }),
  blank({
    id: "ph-occupation",
    stem: "《职业病防治法》所称职业病，是指劳动者在____中，因接触粉尘、放射性物质和其他有毒、有害因素而引起的疾病。诊断应当由省级卫生健康主管部门批准的____承担。",
    accepts: [
      ["职业活动"],
      ["医疗卫生机构", "职业病诊断机构"],
    ],
    chapter: "职业卫生",
    tags: ["职业病"],
    explanation: "法定定义把场景限定在职业活动，而不是一般生活接触。职业病诊断由省级卫生健康主管部门批准的医疗卫生机构承担，需要综合职业史、接触史、临床表现和现场调查。",
  }),
  choice({
    id: "ph-lead",
    stem: "接触铅作业的劳动者做生物监测时，首选指标是？",
    options: ["血铅", "血清转氨酶", "尿糖", "血钙"],
    answer: ["A"],
    chapter: "职业卫生",
    tags: ["铅中毒"],
    explanation: "血铅反映近期铅接触和体内负荷，是铅中毒生物监测的首选指标。尿 δ-ALA、尿粪卟啉和点彩红细胞可作辅助。转氨酶、尿糖和血钙指向的是其他系统。",
    distractors: {
      B: "转氨酶主要用于肝细胞损伤，不是铅接触的首选监测。",
      C: "尿糖见于糖代谢异常，不能代替血铅。",
      D: "血钙不是铅接触的生物监测指标。",
    },
  }),
  choice({
    id: "ph-bmi",
    stem: "按中国成人标准，体质指数（BMI）达到多少可判定为肥胖？",
    options: ["≥18.5", "≥24.0", "≥28.0", "≥30.0"],
    answer: ["C"],
    chapter: "营养与食品",
    tags: ["体质指数"],
    explanation: "中国成人 BMI：＜18.5 为消瘦，18.5～23.9 为正常，24.0～27.9 为超重，≥28.0 为肥胖。世界卫生组织常用的肥胖切点是 30，二者不要混用。",
    distractors: {
      A: "18.5 是正常体重的下限，低于它才考虑消瘦。",
      B: "24.0 是中国成人超重的起点，还不是肥胖。",
      D: "30.0 是 WHO 常用切点，不是中国成人标准里的肥胖线。",
    },
  }),
  choice({
    id: "ph-diet",
    type: "multiple",
    stem: "哪些做法符合《中国居民膳食指南》的平衡膳食方向？",
    options: ["食物多样，谷类为主", "多吃蔬菜水果、奶类和大豆", "控制烹调油和盐", "用含糖饮料代替日常白水"],
    answer: ["A", "B", "C"],
    chapter: "营养与食品",
    tags: ["平衡膳食"],
    explanation: "指南强调食物多样、谷类为主，每天吃足蔬菜水果、奶和大豆，油和盐控制在推荐量内，并足量饮用白水。含糖饮料不是白水的替代品。",
    distractors: {
      D: "含糖饮料增加添加糖，不能用来代替白水。",
    },
  }),
  choice({
    id: "ph-kab",
    stem: "健康教育中常用的「知信行」模式，其顺序是？",
    options: ["行为 → 信念 → 知识", "知识 → 信念 → 行为", "信念 → 行为 → 知识", "行为 → 知识 → 信念"],
    answer: ["B"],
    chapter: "健康教育",
    tags: ["知信行"],
    explanation: "知信行模式把知识当作基础，把信念和态度当作动力，把行为改变当作目标。它是考试里的经典顺序，并不意味着有了知识就一定会改变行为。",
    distractors: {
      A: "行为是目标，不是这个模式的起点。",
      C: "信念在知识之后、行为之前。",
      D: "把行为放在知识前面，顺序就反了。",
    },
  }),
  choice({
    id: "ph-pvalue",
    stem: "设检验水准 α＝0.05，一次双侧检验得到 P＝0.02。统计学结论是？",
    options: ["不拒绝 H0，差异由抽样误差解释", "拒绝 H0，认为差异有统计学意义", "已经证明两组总体必然不同", "P 值就是事先设定的 α"],
    answer: ["B"],
    chapter: "卫生统计",
    tags: ["假设检验"],
    explanation: "P≤α 时拒绝 H0，称差异有统计学意义。P 值是 H0 成立时得到当前或更极端结果的概率，不是「总体必然不同」的证明，也不等于事先指定的 α。",
    distractors: {
      A: "0.02 小于 0.05，应当拒绝 H0，而不是保留它。",
      C: "统计显著不是对总体差异的逻辑证明，也不能排除偶然之外的全部可能。",
      D: "α 在分析前设定，P 值由这次数据算出来，两者不是同一个数。",
    },
  }),
  blank({
    id: "ph-normal",
    stem: "标准正态分布的均数是____，标准差是____。",
    accepts: [
      ["0", "零"],
      ["1", "一", "1.0"],
    ],
    chapter: "卫生统计",
    tags: ["正态分布"],
    explanation: "标准正态分布记为 N(0, 1)：把普通正态变量减去均数再除以标准差，就得到均数为 0、标准差为 1 的分布。",
  }),
];

const general: Question[] = [
  choice({
    id: "gen-analects",
    stem: "「学而不思则罔，思而不学则殆」出自哪一部书？",
    options: ["《孟子》", "《论语》", "《大学》", "《中庸》"],
    answer: ["B"],
    chapter: "语文",
    tags: ["论语"],
    explanation: "这句话在《论语·为政》，是孔子谈学习和思考必须并进。",
    distractors: {
      A: "《孟子》晚于孔子，不是这句的出处。",
      C: "《大学》主要讨论修身与治国的条目，不收这句。",
      D: "《中庸》讨论中和与诚，不是这句的出处。",
    },
  }),
  choice({
    id: "gen-keju",
    stem: "一般认为，科举制度正式形成于哪一个朝代？",
    options: ["汉", "隋", "唐", "明"],
    answer: ["B"],
    chapter: "历史",
    tags: ["科举"],
    explanation: "隋炀帝设进士科，通常被看作科举制正式形成的标志。唐代把它变得更完备，宋代以后继续发展，明代则以八股取士著称。",
    distractors: {
      A: "汉代选官的主流是察举，不是分科考试。",
      C: "唐代是科举的完备期，形成的节点通常仍追溯到隋。",
      D: "明代改变的是考试文体和程序，不是制度的起点。",
    },
  }),
  choice({
    id: "gen-science",
    type: "multiple",
    stem: "哪些做法符合基本的科学态度？",
    options: ["结论要能够被证据检验", "可重复的观察比单次轶事更可靠", "看到相关，就可以直接写成因果", "写明结论的适用条件和不确定性"],
    answer: ["A", "B", "D"],
    chapter: "科学方法",
    tags: ["证据"],
    explanation: "科学态度要求结论可检验、优先采用可重复的证据，并说清边界。相关关系本身不足以证明因果关系。",
    distractors: {
      C: "相关可能来自共同原因、反向作用或巧合，不能直接升格成因果。",
    },
  }),
  blank({
    id: "gen-rotate",
    stem: "从北极上空看，地球自转的方向是自____向____。",
    accepts: [
      ["西"],
      ["东"],
    ],
    chapter: "地理",
    tags: ["地球自转"],
    explanation: "地球自西向东转，所以太阳看起来东升西落。从北极上空看，这个方向是逆时针。",
  }),
  choice({
    id: "gen-logic",
    stem: "所有甲班同学都选修了统计。李明选修了统计。由此可以必然推出？",
    options: ["李明是甲班同学", "李明不是甲班同学", "不能确定李明是否在甲班", "甲班只有李明选修了统计"],
    answer: ["C"],
    chapter: "逻辑",
    tags: ["充分条件"],
    explanation: "「甲班 → 选修统计」为真时，选修了统计并不能反推一定在甲班。从后件成立推出前件，是肯定后件的谬误。",
    distractors: {
      A: "选修统计的人可以来自其他班，前件不是唯一来源。",
      B: "题干没有给出任何排除李明在甲班的信息。",
      D: "全班都选修，和「只有李明选修」正好相反。",
    },
  }),
  choice({
    id: "gen-vacuum",
    stem: "在同一地点，把羽毛和铁球放进抽成真空的管子，从顶端同时释放。结果是？",
    options: ["铁球先着地", "羽毛先着地", "同时着地", "取决于管壁的颜色"],
    answer: ["C"],
    chapter: "物理",
    tags: ["自由落体"],
    explanation: "真空里没有空气阻力，物体下落的加速度相同，同时释放就会同时着地。日常生活里羽毛更慢，是因为阻力，不是因为质量本身决定加速度。",
    distractors: {
      A: "质量更大不会在真空中获得更大的重力加速度。",
      B: "没有空气托住羽毛时，它不会比铁球更慢。",
      D: "管壁颜色不进入自由落体的条件。",
    },
  }),
  choice({
    id: "gen-genre",
    type: "multiple",
    stem: "下列作品和体裁的对应，哪些是对的？",
    options: ["《红楼梦》— 长篇小说", "《滕王阁序》— 骈文", "《史记》— 纪传体通史", "《离骚》— 宋词"],
    answer: ["A", "B", "C"],
    chapter: "文学",
    tags: ["体裁"],
    explanation: "《红楼梦》是章回长篇，《滕王阁序》是王勃的骈文，《史记》是纪传体通史。《离骚》是战国楚辞，不是宋词。",
    distractors: {
      D: "《离骚》的作者是屈原，时代远在宋词之前。",
    },
  }),
  blank({
    id: "gen-triangle",
    stem: "平面上一个三角形的内角和是____度。若其中一个角是直角，另外两角之和是____度。",
    accepts: [
      ["180", "一百八十"],
      ["90", "九十"],
    ],
    chapter: "数学",
    tags: ["三角形"],
    explanation: "欧氏平面里三角形内角和为 180°。直角已经占去 90°，剩下两角相加仍是 90°。",
  }),
  choice({
    id: "gen-cpr",
    stem: "有人倒地，拍打后仍无反应，也看不到正常呼吸。确认现场安全之后，首先应当？",
    options: ["喂水，并给他家里的口服药", "呼叫急救，并开始心肺复苏", "只摇晃肩膀，不再做其他处理", "等待他自己醒来"],
    answer: ["B"],
    chapter: "急救",
    tags: ["心肺复苏"],
    explanation: "无反应且无正常呼吸时，应立即呼救（中国大陆急救电话 120）并尽早做高质量心肺复苏；现场有 AED 时尽快使用。不要喂水，也不要随意给药。",
    distractors: {
      A: "意识不清时喂水或喂药可能造成误吸。",
      C: "只摇晃会耽误按压和除颤。",
      D: "无正常呼吸不是可等待的状态。",
    },
  }),
  choice({
    id: "gen-rumor",
    stem: "判断一条健康传言时，最优先的做法是？",
    options: ["转发越多就越可信", "核对原始来源、发布时间和是否被专业机构证实", "只看标题里有没有惊叹号", "熟人转发的就可以相信"],
    answer: ["B"],
    chapter: "信息素养",
    tags: ["健康传言"],
    explanation: "先找得到的原始出处、时间和专业机构是否印证。转发量、标题语气和熟人关系都不能代替核对。",
    distractors: {
      A: "传播次数衡量的是扩散，不是真实性。",
      C: "惊叹号是文风，不是证据。",
      D: "熟人也会转发未经核对的消息。",
    },
  }),
  blank({
    id: "gen-1840",
    stem: "中国近代史通常以公元____年的____为开端。",
    accepts: [
      ["1840", "一八四零", "一八四〇"],
      ["鸦片战争"],
    ],
    chapter: "历史",
    tags: ["近代史"],
    explanation: "教科书一般把 1840 年鸦片战争作为中国近代史的开端。年份写成阿拉伯数字或汉字都可以。",
  }),
  choice({
    id: "gen-sunlight",
    stem: "我们此刻看到的太阳光，大约是多久以前从太阳发出的？",
    options: ["8 秒", "8 分钟", "8 小时", "8 天"],
    answer: ["B"],
    chapter: "天文",
    tags: ["光速"],
    explanation: "日地平均距离约 1.5 亿公里，光走完这段距离大约需要 8 分 20 秒，通常记成约 8 分钟。",
    distractors: {
      A: "8 秒远远不够穿过日地距离。",
      C: "8 小时已经可以让光走过比日地距离远得多的路程。",
      D: "8 天是行星际尺度以外的时间量级。",
    },
  }),
];

export interface BankTemplate {
  id: string;
  name: string;
  description: string;
  questions: Question[];
}

export const SAMPLE_TEMPLATES: BankTemplate[] = [
  {
    id: "sample-public-health",
    name: "预防医学与公共卫生基础示例题库",
    description: "示例题库。流行病学、筛检、传染病、环境与职业卫生、营养和卫生统计的基础题，用来先走通刷题、错题和诊断。",
    questions: publicHealth,
  },
  {
    id: "sample-general",
    name: "通用通识示例题库",
    description: "示例题库。语文、历史、科学方法和日常判断的短题，方便试用单选、多选和填空。",
    questions: general,
  },
];

export function cloneQuestion(question: Question): Question {
  return {
    ...question,
    options: [...question.options],
    answer: [...question.answer],
    accepts: question.accepts?.map((list) => [...list]),
    tags: [...question.tags],
    distractors: question.distractors ? { ...question.distractors } : undefined,
  };
}

export function freshSampleBanks(now: number): Bank[] {
  return SAMPLE_TEMPLATES.map((template) => ({
    id: template.id,
    name: template.name,
    description: template.description,
    sample: true,
    createdAt: now,
    updatedAt: now,
    questions: template.questions.map(cloneQuestion),
  }));
}
