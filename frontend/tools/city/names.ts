// Names as they are used here: what the map writes on a street, without the additions the surveyors keep in brackets,
// and nothing that is a company's or a brand's.
/** names of streets that carry a company's */
const NOT = /テレビ|ニッポン放送|フジ|読売|朝日新聞|オペラ|プラザ|ギンザ|タワー|高島屋|メンズ館|シアター|お客様|駐車場|ガレリア|方面本部|商盛会|\d番$/;
export function streetName(name: string): string {
  let n = name.split(/[;；,、]/)[0].replace(/[（(][^）)]*[）)]/g, '').replace(/^東京都道|^都市計画道路/, '').trim();
  n = n.replace(/^3番通り$/, '三番通り').replace(/^2番通り$/, '二番通り').replace(/^ニ番街$/, '二番街').replace(/\s+/g, '');
  return /[A-Za-zＡ-Ｚａ-ｚ]/.test(n) || NOT.test(n) || /踏切$|交差点/.test(n) ? '' : n;
}
