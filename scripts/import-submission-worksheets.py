"""Compile supplied papers. Source page images retain diagrams and formulae."""
import re, json, runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WORK = ROOT / 'work/question-import'
OUT = ROOT / 'server/data/worksheets.json'

def grammar():
    section = 0
    part = '单项选择'
    groups = [[] for _ in range(8)]
    current = None
    for line in (WORK/'grammar.txt').read_text(encoding='utf-8').splitlines():
        line = line.strip()
        if not line: continue
        if re.fullmatch(r'（[一二三四五六七八]）', line):
            section += 1; current = None; part = '单项选择'; continue
        if re.search(r'单\s*项\s*选\s*择|词\s*形\s*转\s*换|用.*形式填空|完成句子', line) and not re.match(r'\d',line):
            part = '完成句子' if '完成句子' in line else '词形填空' if '填空' in line or '转' in line else '单项选择'
            current = None; continue
        m = re.match(r'^(?:\(\s*\)\s*)?(\d+)[.．、]\s*(.*)', line)
        if m:
            n, text = m.groups()
            current = dict(id=f'g{section}-{len(groups[section-1])+1}',number=int(n),part=part,prompt=text,options=[])
            groups[section-1].append(current)
        elif current: current['prompt'] += '\n' + line
    for group in groups:
        for q in group:
            text=q['prompt']
            if q['id']=='g5-26': text=text.replace('D made','D. made')
            # Three source questions omit the printed A marker.
            text=re.sub(r'\n(what did she do|where we are going|where did you buy it)B．',r'\nA．\1B．',text)
            marks=list(re.finditer(r'([ABCD])[.．,]',text))
            if len(marks)>=3 and ''.join(m.group(1) for m in marks)=='ABCD'[:len(marks)]:
                q['prompt']=text[:marks[0].start()].strip()
                q['options']=[text[m.end():marks[i+1].start() if i+1<len(marks) else len(text)].strip() for i,m in enumerate(marks)]
            else: q['prompt']=text
    return groups

def pages(folder,first,last):
    return [f'/worksheets/{folder}/page-{n:02}.jpg' for n in range(first,last+1)]

def compile_bank():
    keys=runpy.run_path(str(ROOT/'scripts/worksheet-reference-answers.py'))
    titles=['冠词专项','介词、代词与句型','从句与句子表达','动词与时态','被动语态','情态动词','形容词与副词','名词综合']
    bank=[]
    groups=grammar()
    assert [len(g) for g in groups]==[30,65,40,28,36,11,15,35]
    # The page viewer holds the entire original grammar paper, including all gaps.
    for s,qs in enumerate(groups,1):
        letters=keys['CHOICES'][s].split()
        notes=keys['EXPLANATIONS'][s].splitlines()
        assert len(letters)==len(notes),(s,len(letters),len(notes))
        for i,q in enumerate(qs):
            q['label']=f"{q['part']} · 原第 {q['number']} 题"
            if i<len(letters):
                if letters[i]!='-':q['answer']=ord(letters[i])-65
                q['explanation']=notes[i]
            if q['id'] in keys['WRITTEN']:
                q['reference'],q['explanation']=keys['WRITTEN'][q['id']]
            if q['id'] in keys['AMBIGUOUS']:
                q.pop('answer',None);q['reference']=keys['AMBIGUOUS'][q['id']];q['reviewNote']='原题存在不同解释，本题不计自动得分。'
            assert q.get('explanation') and ('answer' in q or q.get('reference')),q
            if q['options']:assert len(q['options']) in (3,4),q
        bank.append(dict(id=f'grammar-{s}',subject='english',kind='语法专项',title=f'九下二轮复习 · {titles[s-1]}',description=f'专项（{s}） · 选择、词形或句子表达',source='用户提供《九下二轮复习语法3》；原卷来源标注未经核验；英语答案为独立编写的参考答案。',pages=pages('grammar',1,12),questions=qs))

    readings=[
      ('野生动物与人类投喂',1,3,'DCBC',[
       ('What happened to the wolf in the nature reserve?',['It died in the end.','Zoo workers saved it.',"It became someone’s pet.",'It grew fat and happy.'],'第一段写狼因游客投喂，从瘦弱变得肥胖、快乐。'),
       ('How does human feeding affect bottlenose dolphins?',['Dolphins become more friendly to humans.','Dolphins start to know the dangers from humans.','The dolphins fed by humans die more easily.','More dolphins choose to find food by themselves.'],'文章引用研究：从船只获取食物的海豚死亡风险更高。'),
       ('What problem might humans face if they feed wild animals?',['They will get warnings.','They may get sick.','The animals may get sick.','The animals will never depend on themselves.'],'文中指出患病的动物可能把疾病传给投喂者。'),
       ('What suggestion does the story give?',['We should take care of wild animals by ourselves.','We should leave the wild animals to die.',"Don’t feed wild animals by ourselves.",'It is correct to feed wild animals.'],'末段建议联系相关部门，而不是自行投喂。')]),
      ('漂亮石头背后的风险',3,5,'DDDC',[
       ('Why does the writer use quotation marks with the word natural?',['There are no natural stones in stores and streets.','Only colorful stones are natural.','Those stones are not beautiful at all.','The lines on some stones are unnatural.'],'引号暗示所谓天然纹路未必天然，后文提到染料。'),
       ('What do we know about the stones brought in by the traveler?',['They caused cancer in many other travelers.','Their radiation level cannot be tested at Dalian Customs.','The thorium-232 in them is much less than that in other stones.',"The stones have things in them that are bad for people’s health."],'依据文中检测结果，石头含有危害健康的成分，其他选项超出或违背原文。'),
       ('What should we do when buying things overseas?',['Check the lines on them.','Compare them with natural stones.','Ask customs for help.','Check their component lists.'],'原文明确建议购买前先检查成分列表。'),
       ('What can we learn from the last paragraph?',['Rubbing bead bracelets is bad for health.','Some natural stones have lead.','Dangerous stones might be around us.','Rubbing bead bracelets is good for our skin.'],'末段说明部分染色珠子可能含危险成分，并未断言所有盘手串行为都有害。')]),
      ('富裕国家中的儿童贫困',5,6,'DBDA',[
       ('What does the video show?',['The UK is a poor country now.','Most of the poor children in the UK live in London.','The rich and poor live happily in London.','There are many poor children in the UK.'],'视频引出英国仍有许多贫困儿童这一现象。'),
       ('What did the researchers of UNICEF find?',['The richer the country is, the richer the children are.','Some rich countries face growing child poverty.','There were 69,000,000 poor families in the UK in 2021.','The year 2021 saw the highest number of poor children.'],'研究发现一些富裕国家的贫困儿童数量增长明显。'),
       ('According to the passage, what is the reason for the increasing number of poor children?',['Lower incomes of each family.','Problems in food safety.','Conflicts in their motherland.','Rising food and energy prices.'],'文中解释食品、能源价格快速上涨，增加低收入家庭负担。'),
       ('Which of the following is more likely to be poor in the UK?',['A three-child African family.','A one-child Asian family.','A two-child white family.','A one-child white family.'],'按文中不同背景家庭的统计比例，African families 对应比例最高；孩子数量并非文中论据。')]),
      ('拾金不昧与失物归还',6,8,'CCCA',[
       ('What should the student do to get her phone back?',['Give the man 2,000 yuan.','Buy the man another phone.','Get help from the law.','Ask for help from the restaurant owner.'],'文章写警方建议机主通过起诉解决，故选寻求法律帮助。'),
       ('What should finders do if they cannot reach owners?',['Put the things back where they were found.','Wait for the owners to look for them.','Hand over the lost things to the police.','Keep the lost things as their own.'],'按本文第三段，应将失物交给警方。这里只考查对所给文章的理解。'),
       ('When can a finder ask the owner for money?',['The lost thing is very expensive.','The finder gives the owner back their things.','The finder spends money to help.','The owner loses the thing on purpose.'],'文章列举保管、归还的实际支出，可以由失主偿付。'),
       ('In which section of a magazine can you read the text?',['Laws and society.','Human nature.','University courses.','Accident and safety.'],'全文围绕归还失物的法律规则，属于法律与社会。')]),
      ('为什么喷嚏有气味',8,10,'CDCD',[
       ('Why do sneezes sometimes smell bad?',['Because there are no bacteria in saliva.','Because protein smells bad in the air.','Because smelly gases in saliva come out.','Because the protein in our mouth is smelly.'],'文章说明唾液中的气味气体随着水分散入空气而释放。'),
       ('What makes the sneeze of people with a cold smell worse?',['Saliva.',"Protein in one’s mouth.",'Noses and throats.','Snot and sputum with bacteria.'],'依据第三段，是带有细菌的鼻涕和痰。'),
       ('What is the correct way to sneeze?',['Sneeze into your hands.','Sneeze into a bin.','Cover with a tissue to sneeze.','Find a clean place to sneeze in the air.'],'本文建议用纸巾遮住口鼻，之后丢弃纸巾。'),
       ('What can we learn from the passage?',['Sneezing smells worse in cold air.','Sneezing helps people with a cold feel better.','Someone with a cold has more saliva.','Sneezing can sometimes make others sick.'],'文章结尾说明采取合适方式可以降低使周围人患病的风险。')]),
    ]
    for i,(title,start,end,answers,items) in enumerate(readings,1):
        qs=[dict(id=f'r{i}-{j}',number=j,label=f'Passage {i} · 第 {j} 题',prompt=p,options=o,answer=ord(a)-65,explanation=e) for j,((p,o,e),a) in enumerate(zip(items,answers),1)]
        bank.append(dict(id=f'reading-{i}',subject='english',kind='时文阅读',title=title,description=f'Passage {i} · 阅读材料、词汇拓展与 4 道理解题',source='用户提供《时文阅读1》；按原文作答；参考答案由本站独立编写。',pages=pages('reading',start,end),questions=qs))
    mathtext=(WORK/'math-pdf.txt').read_text(encoding='utf-8')
    answers=re.findall(r'故选[：:]\s*([ABCD])',mathtext)
    assert len(answers)==19,answers
    reasons=['把一个多项式化成几个整式的积，才是因式分解。','利用平方差公式 x²−4=(x+2)(x−2)。','展开 (x−3)(x+2)=x²−x−6，对比一次项系数。','总面积 9a²+12ab+4b²=(3a+2b)²，边长为 3a+2b。','完全平方式一次项系数为 ±4，因此 m−5=±4。','先提公因式，再用公式；x²+64 在有理数范围不能继续分解。','分子整体变为原来的 27 倍，分母变为 3 倍，分式变为 9 倍。','前面通分约分后为同分母分式，相加后不能直接约成 2，错误发生在丁。','先提公因式，得到 a(x²−2xy+y²)=a(x−y)²。','从 x²+4x+4−2x−2 中分组，提取共同的 x+1。','由分式值和分母非零条件解 x；注意排除使分母为零的根。','先按平方差分解，整体代入已知 a−b 和 a+b。','分子分母同时乘除同一个非零式，分式的值不变。','先把所有分式化为分母相同，再比较分子大小。','用已知等式变形得到 x²+x=1，再将高次式降次求值。','分解分子分母并化简得到 b=3a。原卷展开计算见讲解。','分式等于零要求分子为零，同时分母不能为零。','分式有意义要求分母不为零，排除 x=2。','先约分判断 x 为整数时结果也是整数的所有情况，注意定义域。']
    reasons[7:]=[
      '甲在分解分母时错误改变了符号，丁对分式的化简也不正确；乙、丙按前一步所给式子运算是正确的。正确结果为 1，故错误的是甲和丁。',
      '0.00000000005=5×10⁻¹¹。科学记数法首项绝对值须在 1 到 10 之间。',
      '设每包 x 本，原单价为 48/x，促销单价为 48/(x+3)，所以 48/(x+3)=0.8×48/x。只有乙所列方程正确。',
      '步行时间为 3/x 小时，骑车为 3/(2.5x) 小时，相差 15/60 小时，故 3/x−3/(2.5x)=1/4。',
      '同分母相减，保持分母不变，将分子相减后化简为 −1。注意减号作用于整个分子。',
      '设修复 1 米木渠需 x 天，则石渠需 x+1 天。30 天内木渠比石渠多 5 米，方程为 30/x−30/(x+1)=5。',
      '0.0000000018=1.8×10⁻⁹，小数点向右移动 9 位，指数为 −9。',
      '先将已知分式通分，得到 y−x=2xy，即 x−y=−2xy，再代入目标式并约分。完整式子见原卷解析。',
      '第 n 次操作为 (m²+n+1)/(m+n)。①代入 n=6 正确；②令 (m²+2)/(m+1)=m 得 m=2；③第三次为 m−3+13/(m+3)，仅 m=10 得整数，故③错误，共两项正确。',
      '分式有意义要求分母 x−1≠0，因此 x≠1。',
      '去分母后得 (3−m)x=7。m=3 时整式方程无解；还需检查增根 x=3 和 x=−3，分别得 m=2/3 和 m=16/3。三种情况均无原方程的解。',
      '分母分解为 2(x+5) 与 (x+5)(x−5)，取系数最小公倍数及各因式最高次幂，最简公分母为 2(x+5)(x−5)。'
    ]
    qs=[]
    for i,a in enumerate(answers,1):
        qs.append(dict(id=f'm-{i}',number=i,label=f'原卷第 {i} 题',prompt=f'请看左侧数学原卷第 {i} 题，选择正确选项。'+('本题选项续在下一页，请翻页查看。' if i in (8,15) else ''),page=1 if i<=8 else 2 if i<=15 else 3,options=['A','B','C','D'],answer=ord(a)-65,explanation=reasons[i-1]))
    for i in (20,21):qs.append(dict(id=f'm-{i}',number=i,label=f'原卷第 {i} 题 · 解答题',prompt='请保留计算过程。可输入文字、用 ^ 表示幂、/ 表示分式；提交后对照完整解析核对。',page=3,options=[],reference='完整因式分解与分式计算步骤见下方「原卷完整解析」第 13—14 页。',explanation='解答题按过程核对，不采用字符串自动判分。'))
    qs[-2]['reference']='(1) 2a(a+3)；(2) (5x+6y)(5x−6y)；(3) 2(x+3y)²；(4) (x+2)²(x−2)²。'
    qs[-2]['explanation']='先提公因式，再使用平方差或完全平方公式；第 (4) 小题需继续分解 x²−4。完整步骤见原卷第 14 页。'
    qs[-1]['reference']='(a−1)/a，原式定义域为 a≠0、1、−1。'
    qs[-1]['explanation']='把除法改成乘以倒数，分解 a²−a=a(a−1)、a²−2a+1=(a−1)²，约分。原式两分母非零，且除数非零，因此 a≠0、1、−1。'
    bank.append(dict(id='math-algebra',subject='math',kind='数学补充练习',title='整式与分式综合练习',description='19 道选择题 + 2 道解答题 · 原题图与完整解题过程',source='用户提供数学组卷，原题及解析来源见页内署名。',pages=pages('math',1,3),reviewPages=pages('math',4,14),questions=qs))
    assert sum(len(p['questions']) for p in bank)==301
    OUT.write_text(json.dumps(bank,ensure_ascii=False,indent=2),encoding='utf-8')
    print(f'{len(bank)} sets, 301 questions; {OUT}')

if __name__=='__main__':
    import sys
    sys.stdout.reconfigure(encoding='utf-8')
    compile_bank()
