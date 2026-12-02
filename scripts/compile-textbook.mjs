import { readFileSync, writeFileSync } from 'node:fs';

// Human transcription is the source. This compiler does not invent missing fields.
const input = new URL('../server/data/pep-2024-g8-upper.txt', import.meta.url);
const entries = [];
let unit, sourcePage;
for (const [index, raw] of readFileSync(input, 'utf8').split(/\r?\n/).entries()) {
  const line = raw.trim();
  if (!line || line.startsWith('#')) continue;
  const section = line.match(/^\[(\d+),(\d+)\]$/);
  if (section) { unit = Number(section[1]); sourcePage = Number(section[2]); continue; }
  const fields = line.split('|');
  if (!unit || fields.length < 5 || fields.length > 6) throw Error(`无效行 ${index + 1}`);
  const [headword, ipa, partOfSpeech, meaningZh, page, formNote = ''] = fields;
  const spelling = headword.replace(/^[*@]/, '');
  if (!spelling || !meaningZh || !Number.isInteger(Number(page))) throw Error(`缺少字段 ${index + 1}`);
  if (entries.some(e => e.unit === unit && e.spelling === spelling)) throw Error(`同一单元重复 ${spelling}`);
  entries.push({
    id: `pep24-g8u-u${unit}-${String(entries.filter(e => e.unit === unit).length + 1).padStart(3, '0')}`,
    unit, spelling, ipa: ipa || null, partOfSpeech, meaningZh, textPage: Number(page), sourcePage,
    printedBold: headword.startsWith('*'), kind: headword.startsWith('@') ? 'proper' : 'vocabulary', formNote,
  });
}
const book = {
  id: 'pep-2024-g8-upper', publisher: '人民教育出版社',
  series: '2024 年起启用的新版（用户指定）', grade: 8, term: 'upper',
  title: '八年级上册', identityStatus: 'user_confirmed_book', isbn: null,
  sourceDescription: '用户于 2026-11-20 提供的 Vocabulary in Each Unit 第 111—122 页照片，并确认来自八年级上册；具体版次及 ISBN 待版权页补全。',
  transcriptionNote: '仅录入印刷内容，排除手写笔记。词目、音标、词性、释义、课文页码及词表页码人工转录；音标重音和长音符号统一为 Unicode。短语未印音标时保留空值，局部音标只覆盖原书所注部分。黑体仅记录印刷样式，不作掌握程度判断。转录完成，仍待第二人逐项校对。',
  sourcePages: Array.from({ length: 12 }, (_, i) => i + 111),
  units: Array.from({ length: 8 }, (_, i) => ({ number: i + 1, title: `Unit ${i + 1}` })), entries,
};
const output = new URL('../server/data/pep-2024-g8-upper.json', import.meta.url);
const json = JSON.stringify({ schemaVersion: 1, books: [book] }, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (readFileSync(output, 'utf8') !== json) throw Error('教材 JSON 未更新，请运行 npm run textbook:compile');
} else writeFileSync(output, json);
console.log(JSON.stringify({ total: entries.length, vocabulary: entries.filter(e => e.kind === 'vocabulary').length,
  proper: entries.filter(e => e.kind === 'proper').length, units: book.units.map(u => ({ unit: u.number, entries: entries.filter(e => e.unit === u.number).length })),
  pages: book.sourcePages.map(page => ({ page, entries: entries.filter(e => e.sourcePage === page).length })) }, null, 2));
