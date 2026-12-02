export type SubjectIcon = 'english' | 'math' | 'biology' | 'physics' | 'chemistry' | 'ai';

export type Subject = {
  id: SubjectIcon;
  name: string;
  shortName: string;
  path: string;
  kicker: string;
  description: string;
  color: string;
  topics: string[];
  planned: string[];
};

export const subjects: Subject[] = [
  {
    id: 'english', name: '英语冒险岛', shortName: '英语', path: '/english', kicker: '语言 · 应用',
    description: '初一至初三，练习阅读理解、完形填空、语法和书面表达。',
    color: 'violet', topics: ['阅读理解', '综合练习', '答案解析'],
    planned: ['七至九年级示例词卡', '听音辨词与例句填空', '分层掌握和间隔复习'],
  },
  {
    id: 'biology', name: '生物科学馆', shortName: '生物', path: '/biology', kicker: '生命 · 观察',
    description: '对比细胞结构、调整显微镜倍数，用互动图解理解生命与能量传递。',
    color: 'green', topics: ['细胞结构', '显微镜', '能量传递'],
    planned: ['年级到知识点四级目录', '结构标注与功能匹配', '章节问答'],
  },
  {
    id: 'physics', name: '物理探索馆', shortName: '物理', path: '/physics', kicker: '现象 · 规律',
    description: '调节参数、观察现象，用可计算的 2D 模拟探索物理规律。',
    color: 'cyan', topics: ['光的反射', '速度与运动', '电流与电阻'],
    planned: ['三项可操作的 2D 实验', '确定规则的实时计算', '实验知识挑战与记录'],
  },
  {
    id: 'chemistry', name: '化学实验室', shortName: '化学', path: '/chemistry', kicker: '物质 · 实验',
    description: '改变混合物与样品，观察溶解、过滤和指示剂变色等基础现象。',
    color: 'orange', topics: ['溶解现象', '过滤实验', '酸碱指示剂'],
    planned: ['虚拟实验安全提示', '器材选择与操作模拟', '原理学习与基础挑战'],
  },
];

export const assistantSubject: Subject = {
  id: 'ai', name: 'AI 学习助手', shortName: '学习助手', path: '/assistant', kicker: '提问 · 启发',
  description: '围绕知识点、错题和复习安排获得逐步提示。无密钥时仍可使用预设解析。',
  color: 'indigo', topics: ['知识解释', '逐步提示', '复习建议'],
  planned: ['统一 AI 服务接口', '本地规则与预设解析', '教学内容反馈入口'],
};
