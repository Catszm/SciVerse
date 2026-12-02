// Original examples and teaching scenes. The checked dictionary sense is recorded per word.
// Run only to regenerate the distributed sample pack, not to overwrite an administrator's import.
import { mkdirSync, writeFileSync } from 'node:fs';

const rows = [
  [7,'village',1,'apple','/ˈæpəl/','名词','苹果','scene','餐盘里的红苹果','把红色果皮、短果柄和苹果的轮廓联系起来；看图时先想词义，再回忆英文。','I put an apple in my bag.','我把一个苹果放进包里。','There is an ____ on the plate.','盘子里有一个苹果。',['食物','基础物品']],
  [7,'village',2,'book','/bʊk/','名词','书','scene','展开的故事书','想象打开一本书，故事从书页里开始。这里学习名词“书”，不是动词“预订”。','This book has many pictures.','这本书有很多图片。','Please open your ____.','请打开你的书。',['阅读','基础物品']],
  [7,'forest',1,'breakfast','/ˈbrekfəst/','名词','早餐','scene','早晨的餐桌','晨光、鸡蛋和面包组成早餐场景。把一天的第一餐和 breakfast 联系起来。','I have breakfast at seven.','我七点吃早餐。','We eat ____ before school.','我们上学前吃早餐。',['生活','饮食']],
  [7,'forest',2,'bedroom','/ˈbedˌruːm/','名词','卧室','compound','有床的房间','bed（床）+ room（房间）组成 bedroom（卧室）；用房间里的床帮助回忆这个真实复合词。','My bedroom is small and tidy.','我的卧室小而整洁。','I sleep in my ____.','我在卧室睡觉。',['生活','房间']],
  [7,'ocean',1,'tree','/triː/','名词','树','scene','树干与绿色树冠','把树干、树枝和树叶看作一个完整的 tree；不要只把它当成一片叶子。','A bird sits in the tree.','一只鸟停在树上。','We plant a ____ in the garden.','我们在花园里种一棵树。',['自然','植物']],
  [7,'ocean',2,'water','/ˈwɔːtə/','不可数名词','水','scene','透明水杯里的水','看水滴进入透明水杯，联想到维持生命的水。此处 water 表示不可数的“水”。','Plants need water to grow.','植物生长需要水。','Please drink some ____.','请喝一些水。',['自然','环境']],
  [7,'city',1,'classroom','/ˈklɑːsˌruːm/','名词','教室','compound','黑板和课桌','class（班级；课）+ room（房间）组成 classroom；图中的黑板和课桌提示上课的房间。','Our classroom is bright.','我们的教室很明亮。','The students are in the ____.','学生们在教室里。',['校园','学习空间']],
  [7,'city',2,'friend','/frend/','名词','朋友','scene','一起分享的伙伴','想象两个互相帮助、愿意分享的伙伴。friend 指朋友，不只是站在身边的陌生人。','My friend helps me with maths.','我的朋友帮助我学习数学。','Lily is my best ____.','莉莉是我最好的朋友。',['交往','校园']],
  [7,'stars',1,'remember','/rɪˈmembə/','动词','记得；想起','story','想起书包中的钥匙','小宇正要出门，脑中闪过钥匙的画面，终于想起钥匙放在哪里。这个“想起”就是 remember，不是再次创造一把钥匙。','I remember her name.','我记得她的名字。','Do you ____ our first lesson?','你记得我们的第一节课吗？',['记忆','学习策略']],
  [7,'stars',2,'practice','/ˈpræktɪs/','名词','练习','story','每天反复读书','小宇把每天朗读的一小段时间画进日历，重复练习让朗读更流畅。此卡学名词“练习”；英式英语的动词通常写作 practise。','Daily practice helps me learn.','每天的练习帮助我学习。','Reading aloud is good ____.','大声朗读是很好的练习。',['学习策略','拓展']],
  [8,'village',1,'umbrella','/ʌmˈbrelə/','名词','伞','scene','挡住雨滴的伞','看雨滴落在撑开的伞面上，把挡雨的物品和 umbrella 联系起来，不强行拆词。','Take an umbrella on rainy days.','下雨天带一把伞。','She opens her ____ in the rain.','她在雨中撑开伞。',['生活','物品']],
  [8,'village',2,'notebook','/ˈnəʊtˌbʊk/','名词','笔记本','compound','写着笔记的本子','note（笔记）+ book（本；书）组成 notebook；这里是纸质笔记本，不是笔记本电脑。','I write new words in my notebook.','我在笔记本里写生词。','Please write the answer in your ____.','请把答案写在你的笔记本里。',['校园','学习用品']],
  [8,'forest',1,'toothbrush','/ˈtuːθˌbrʌʃ/','名词','牙刷','compound','刷毛和牙齿','tooth（牙齿）+ brush（刷子）组成 toothbrush。用刷毛靠近牙齿的图像记住用途。','This toothbrush is blue.','这把牙刷是蓝色的。','I use a ____ to clean my teeth.','我用牙刷清洁牙齿。',['生活','日常用品']],
  [8,'forest',2,'careful','/ˈkeəfəl/','形容词','小心的；仔细的','compound','慢慢端稳一杯水','care（关心；注意）加形容词后缀 -ful 构成 careful，表示小心的、仔细的。注意后缀只有一个 l。','Be careful with the glass.','小心这个玻璃杯。','Please be ____ when you cross the road.','过马路时请小心。',['生活','安全']],
  [8,'ocean',1,'sunflower','/ˈsʌnˌflaʊə/','名词','向日葵','compound','太阳旁的黄色大花','sun（太阳）+ flower（花）组成 sunflower。黄色花盘像小太阳；这是词形联想，不意味着所有成熟花盘都会整天追着太阳转。','A sunflower grows near the fence.','篱笆旁长着一株向日葵。','The ____ has yellow petals.','向日葵有黄色的花瓣。',['自然','植物']],
  [8,'ocean',2,'rainforest','/ˈreɪnˌfɒrɪst/','名词','雨林','compound','雨滴中的茂密森林','rain（雨）+ forest（森林）组成 rainforest，联系多雨、茂密的森林场景。','Many animals live in the rainforest.','许多动物生活在雨林里。','We should protect the tropical ____.','我们应该保护热带雨林。',['自然','生态']],
  [8,'city',1,'library','/ˈlaɪbrəri/','名词','图书馆','scene','书架和阅读桌','走进有书架、借阅台和阅读桌的公共空间，联想到 library，不要把它与一本 book 混淆。','We read quietly in the library.','我们在图书馆安静地阅读。','I borrow books from the ____.','我从图书馆借书。',['校园','阅读']],
  [8,'city',2,'volunteer','/ˌvɒlənˈtɪə/','名词','志愿者','story','主动帮助整理公园','小宇周末主动到公园帮忙，不领取报酬，也不是被强迫去做。像他这样自愿服务的人叫 volunteer。','My sister is a volunteer at the museum.','我姐姐是博物馆的志愿者。','He works as a ____ at the animal centre.','他在动物中心做志愿者。',['社会','公益']],
  [8,'stars',1,'improve','/ɪmˈpruːv/','动词','改善；提高','story','练习后逐渐进步','小宇第一天只能读一句，练习后能流畅读一段。能力逐渐变好就是 improve，不要求每次都得满分。','Reading can improve your English.','阅读可以提高你的英语水平。','I want to ____ my writing.','我想提高我的写作水平。',['成长','学习策略']],
  [8,'stars',2,'achieve','/əˈtʃiːv/','动词','实现；达到','story','努力后到达目标','小宇把完成阅读计划画成山顶的小旗，努力后终于到达。achieve 强调成功实现目标，不只是希望。','We can achieve our goals together.','我们可以一起实现目标。','Hard work helps us ____ success.','努力帮助我们取得成功。',['成长','目标']],
  [9,'village',1,'confident','/ˈkɒnfɪdənt/','形容词','自信的','story','准备后举手发言','小宇认真准备后举手分享，信任自己的能力，同时愿意听取建议。confident 表示自信，不等于骄傲或永不犯错。','She feels confident before the talk.','演讲前她感到自信。','I feel ____ about the test.','我对这次测验有信心。',['成长','情绪']],
  [9,'village',2,'curious','/ˈkjʊəriəs/','形容词','好奇的','story','拿放大镜观察种子','小宇看到种子发芽，想知道根为什么向下生长，于是观察并提问。curious 在此表示渴望了解。','The curious student asks many questions.','这个好奇的学生问了很多问题。','Children are ____ about the world.','孩子们对世界充满好奇。',['探索','科学']],
  [9,'forest',1,'habit','/ˈhæbɪt/','名词','习惯','story','日历上反复出现的阅读','小宇总在睡前读十分钟，日历上的勾连成一排。这种经常重复的行为叫 habit；习惯可以是好习惯，也可以是不好的。','Reading before bed is a good habit.','睡前阅读是个好习惯。','I have a ____ of checking my schoolbag.','我有检查书包的习惯。',['生活','成长']],
  [9,'forest',2,'prepare','/prɪˈpeə/','动词','准备','story','出发前整理书包','远足还没开始，小宇先把水和笔记本放进包里。提前使自己或物品就绪就是 prepare。','We prepare for the trip together.','我们一起为旅行做准备。','Please ____ your books before class.','课前请准备好你的书。',['生活','计划']],
  [9,'ocean',1,'recycle','/riːˈsaɪkəl/','动词','回收利用','compound','旧瓶子进入循环流程','re- 表示“再、重新”，cycle 与循环有关，recycle 指把用过的材料加工后再次利用；只是把垃圾放在一起不等于完成回收。','We recycle paper at school.','我们在学校回收废纸。','We can ____ old glass bottles.','我们可以回收利用旧玻璃瓶。',['环境','资源']],
  [9,'ocean',2,'protect','/prəˈtekt/','动词','保护','story','为幼苗挡住风雨','小宇为幼苗撑起遮挡，避免它受到伤害。protect 的核心是保护对象免受损害，不是把它永远藏起来。','Trees help protect the soil.','树木帮助保护土壤。','We must ____ wild animals.','我们必须保护野生动物。',['环境','生态']],
  [9,'city',1,'community','/kəˈmjuːnɪti/','名词','社区；群体','story','邻居共同照顾花园','几户邻居住在同一区域，互相帮助并照顾公共花园。他们构成一个 community；此处不是只指某一栋楼。','Our community has a small garden.','我们的社区有一个小花园。','People in our ____ help each other.','我们社区里的人互相帮助。',['社会','社区']],
  [9,'city',2,'responsible','/rɪˈspɒnsəbəl/','形容词','负责任的','story','按约定照顾班级植物','小宇答应照顾班级植物，就按时检查并浇水，愿意为自己的任务负责。这种可靠的行为是 responsible。','A responsible student keeps promises.','负责任的学生遵守承诺。','We are ____ for keeping the room clean.','我们负责保持房间整洁。',['社会','责任']],
  [9,'stars',1,'opportunity','/ˌɒpəˈtjuːnɪti/','名词','机会','story','打开的门与新的尝试','科学社团向新成员开放，小宇得到尝试制作作品的机会。opportunity 是有利的机会，不保证自动成功。','The club gives us an opportunity to learn.','这个社团给我们学习的机会。','This is an ____ to try something new.','这是尝试新事物的机会。',['成长','拓展']],
  [9,'stars',2,'persevere','/ˌpɜːsɪˈvɪə/','动词','坚持不懈','story','遇到困难仍继续攀登','小宇遇到陡坡，调整步伐、休息后继续向前。persevere 是遇到困难仍坚持努力，不是忽视安全地硬撑。','We persevere even when the task is hard.','即使任务困难，我们也坚持不懈。','If we ____, we can make progress.','如果我们坚持不懈，就能取得进步。',['成长','拓展']],
];
const regions=['village','forest','ocean','city','stars'];
const units=['基础启航','日常生活','自然与环境','校园与社会','综合挑战'];
const words=rows.map(([grade,region,level,spelling,ipa,partOfSpeech,meaningZh,memoryMethod,imageAlt,associationNoteZh,exampleEn,exampleZh,contextPrompt,contextZh,tags])=>({
 id:`sample-${spelling}`,spelling,ipa,partOfSpeech,meaningZh,memoryMethod,imageAlt,
 imagePath:`/images/words/${spelling}.svg`,associationNoteZh,exampleEn,exampleZh,contextPrompt,contextZh,
 grade,region,level,version:'SciVerse 原创示例（非官方教材词表）',book:'示例全册',
 unitKey:`sample-${regions.indexOf(region)+1}`,unitTitle:units[regions.indexOf(region)],tags,
 sourceUrl:`https://www.collinsdictionary.com/dictionary/english/${spelling}`,
 checkedNote:'2026-11-20 对照 Collins 英语词条核对本卡词性、常用义和英式读音；例句、故事与插图为项目原创。年级为示例难度分组，不对应官方教材单元。',
}));
mkdirSync('server/data',{recursive:true});
writeFileSync('server/data/english-sample.json',JSON.stringify({schemaVersion:1,words},null,2)+'\n');
console.log(`Wrote ${words.length} original sample cards.`);
