/**
 * Bilim Rehberi (docs/01-PROJE-DOKUMANI.md §6.12): findings from peer-reviewed research and
 * long-running public studies, each with its sources, the strength of the evidence and where
 * the app measures it on the person's own portfolio. General knowledge, not advice: nothing
 * here tells anyone what to buy or sell (SPK rules on investment advice).
 *
 * Numbers are quoted only when checked against the source (see docs/test-raporu/bilim-*.md).
 */

export type GuideCategory = 'davranis' | 'getiri' | 'risk' | 'maliyet' | 'plan';
/** güçlü: replicated across markets and decades · orta: well documented, some debate ·
 *  tartışmalı: real but disputed or weakened lately. */
export type Evidence = 'güçlü' | 'orta' | 'tartışmalı';

export interface GuideSource {
  text: string;
  url?: string;
}

export interface GuideLink {
  label: string;
  href: string;
}

export interface GuideEntry {
  id: string;
  category: GuideCategory;
  title: string;
  /** One sentence: the finding. */
  claim: string;
  /** What it means in practice, as general knowledge. */
  meaning: string;
  evidence: Evidence;
  sources: GuideSource[];
  link?: GuideLink;
}

export const GUIDE_CATEGORIES: { key: GuideCategory; label: string }[] = [
  { key: 'davranis', label: 'Davranış' },
  { key: 'getiri', label: 'Getiri' },
  { key: 'risk', label: 'Risk' },
  { key: 'maliyet', label: 'Maliyet' },
  { key: 'plan', label: 'Plan' },
];

export const EVIDENCE_TEXT: Record<Evidence, string> = {
  güçlü: 'Birçok piyasada ve dönemde tekrar tekrar doğrulandı.',
  orta: 'İyi belgelenmiş; büyüklüğü ve yorumu tartışılıyor.',
  tartışmalı: 'Gerçek bir bulgu, ama son yıllarda zayıfladı ya da tartışmalı.',
};

const ANALIZ = (bolum: string) => `/(tabs)/analiz?bolum=${bolum}`;

export const GUIDE: GuideEntry[] = [
  // ── Davranış ──────────────────────────────────────────────────────────────
  {
    id: 'yatkinlik',
    category: 'davranis',
    title: 'Kazananı erken satmak, kaybedeni tutmak',
    claim:
      'Yatırımcılar kârdaki hisseleri, zarardakilere göre belirgin biçimde daha kolay satar (yatkınlık etkisi).',
    meaning:
      'Satış kararında alış fiyatı değil, varlığın bundan sonraki beklentisi belirleyicidir. Uygulama bu eğilimi senin satışların üzerinde ölçer.',
    evidence: 'güçlü',
    sources: [
      {
        text: 'Shefrin, H. & Statman, M. (1985). The disposition to sell winners too early and ride losers too long. Journal of Finance, 40(3).',
        url: 'https://doi.org/10.1111/j.1540-6261.1985.tb05002.x',
      },
      {
        text: 'Odean, T. (1998). Are investors reluctant to realize their losses? Journal of Finance, 53(5).',
        url: 'https://doi.org/10.1111/0022-1082.00072',
      },
      {
        text: 'Kahya, E. H. & Ekinci, C. (2022). Disposition bias among Borsa Istanbul investors: What do we know about type, size and trading frequency? Journal of Behavioral and Experimental Finance, 35.',
        url: 'https://ideas.repec.org/a/eee/beexfi/v35y2022ics2214635022000351.html',
      },
    ],
    link: { label: 'Davranış › Kârı erken mi satıyorsun?', href: ANALIZ('davranis') },
  },
  {
    id: 'asiri-islem',
    category: 'davranis',
    title: 'Çok işlem, az getiri',
    claim: 'En sık işlem yapan bireysel yatırımcılar, piyasanın belirgin biçimde gerisinde kaldı.',
    meaning:
      'Her işlemin bir maliyeti var ve bu maliyet bileşik olarak birikir. Uygulama portföy devir hızını ve maliyetlerin getiriden aldığı payı gösterir.',
    evidence: 'güçlü',
    sources: [
      {
        text: 'Barber, B. M. & Odean, T. (2000). Trading is hazardous to your wealth. Journal of Finance, 55(2).',
        url: 'https://doi.org/10.1111/0022-1082.00226',
      },
    ],
    link: { label: 'Davranış › Çok mu işlem yapıyorsun?', href: ANALIZ('davranis') },
  },
  {
    id: 'aldigin-sattigin',
    category: 'davranis',
    title: 'Satılan, alınandan iyi gitti',
    claim:
      'Bireysel yatırımcıların sattıkları hisseler, sonraki bir yılda yerine aldıklarından daha iyi performans gösterdi.',
    meaning:
      'Bir varlığı başka biriyle değiştirmek, ikisinin sonraki getirileri arasındaki farka yapılan bir bahistir. Uygulama aldıklarınla sattıklarının sonraki seyrini yan yana koyar.',
    evidence: 'güçlü',
    sources: [
      {
        text: 'Odean, T. (1999). Do investors trade too much? American Economic Review, 89(5).',
        url: 'https://doi.org/10.1257/aer.89.5.1279',
      },
    ],
    link: { label: 'Davranış › Sattıkların sonra ne yaptı?', href: ANALIZ('davranis') },
  },
  {
    id: 'davranis-farki',
    category: 'davranis',
    title: 'Fonun getirisi ≠ yatırımcının getirisi',
    claim:
      'Yatırımcılar, para giriş-çıkış zamanlamaları yüzünden yatırdıkları fonların getirisinin gerisinde kalıyor.',
    meaning:
      'Seçimlerinin getirisi paranın ne zaman girip çıktığını saymaz, senin getirin sayar. İkisi arasındaki fark zamanlamanın etkisidir.',
    evidence: 'güçlü',
    sources: [
      {
        text: 'Morningstar (2025). Mind the Gap: A report on investor returns in the US.',
        url: 'https://www.morningstar.com/lp/mind-the-gap',
      },
    ],
    link: { label: 'Davranış › Zamanlaman işe yaradı mı?', href: ANALIZ('davranis') },
  },
  {
    id: 'kayiptan-kacinma',
    category: 'davranis',
    title: 'Kayıp, kazançtan iki kat acıtır',
    claim:
      'İnsanlar aynı büyüklükteki kaybı, kazancın yaklaşık iki katı şiddetle hisseder (kayıptan kaçınma).',
    meaning:
      'Bir yatırımın alış fiyatı, geleceği açısından bir anlam taşımaz; ama zihin onu referans alır. Düşüş grafiği ve risk ölçüleri, kaybı önceden görünür kılmak içindir.',
    evidence: 'güçlü',
    sources: [
      {
        text: 'Kahneman, D. & Tversky, A. (1979). Prospect theory: An analysis of decision under risk. Econometrica, 47(2).',
        url: 'https://doi.org/10.2307/1914185',
      },
      {
        text: 'Tversky, A. & Kahneman, D. (1992). Advances in prospect theory. Journal of Risk and Uncertainty, 5.',
        url: 'https://doi.org/10.1007/BF00122574',
      },
    ],
  },
  {
    id: 'asiri-guven',
    category: 'davranis',
    title: 'Aşırı güven işlem sayısını artırır',
    claim: 'Kendine daha çok güvenen yatırımcılar daha çok işlem yapar ve bu getirilerini düşürür.',
    meaning:
      'Bir işlemin gerekçesi, maliyetini karşılayacak kadar güçlü olmalı. Davranış sekmesi aylık işlem sayını ve portföyünün yılda ne kadarının el değiştirdiğini gösterir.',
    evidence: 'güçlü',
    sources: [
      {
        text: 'Barber, B. M. & Odean, T. (2001). Boys will be boys: Gender, overconfidence, and common stock investment. Quarterly Journal of Economics, 116(1).',
        url: 'https://doi.org/10.1162/003355301556400',
      },
    ],
    link: { label: 'Davranış › Çok mu işlem yapıyorsun?', href: ANALIZ('davranis') },
  },

  // ── Getiri ───────────────────────────────────────────────────────────────
  {
    id: 'aktif-pasif',
    category: 'getiri',
    title: 'Endeksi yenmek zor',
    claim:
      'Aktif yönetilen hisse fonlarının büyük çoğunluğu, uzun vadede kendi endeksinin gerisinde kalıyor.',
    meaning:
      'Bir portföyün başarısı, aynı riskteki basit bir endeks alternatifiyle karşılaştırılarak ölçülür. Analiz › Karşılaştır bunu senin para giriş-çıkışlarınla yapar.',
    evidence: 'güçlü',
    sources: [
      {
        text: 'S&P Dow Jones Indices (2025). SPIVA U.S. Scorecard, Year-End 2024.',
        url: 'https://www.spglobal.com/spdji/en/research-insights/spiva/',
      },
      {
        text: 'Sharpe, W. F. (1991). The arithmetic of active management. Financial Analysts Journal, 47(1).',
        url: 'https://doi.org/10.2469/faj.v47.n1.7',
      },
    ],
    link: { label: 'Analiz › Karşılaştır', href: ANALIZ('whatif') },
  },
  {
    id: 'uzun-vade',
    category: 'getiri',
    title: '125 yılın reel getirileri',
    claim:
      'Dünya hisse senetleri 1900–2024 arasında enflasyondan arındırılmış olarak yılda %5,2 getirdi; tahviller %1,7, bonolar %0,5.',
    meaning:
      'Hedef planlamadaki varsayımlar bu uzun dönem verilerine yakın seçildi ve reel (bugünün lirasıyla) ifade edilir. Gelecek geçmişi tekrarlamak zorunda değildir.',
    evidence: 'güçlü',
    sources: [
      {
        text: 'Dimson, E., Marsh, P. & Staunton, M. (2025). UBS Global Investment Returns Yearbook 2025.',
        url: 'https://www.ubs.com/global/en/investment-bank/insights-and-data/2025/global-investment-returns-yearbook-2025.html',
      },
    ],
    link: { label: 'Plan › Hedefler', href: '/plan' },
  },

  // ── Risk ─────────────────────────────────────────────────────────────────
  {
    id: 'yerel-agirlik',
    category: 'risk',
    title: 'Yerel ağırlık (ev yanlılığı)',
    claim:
      'Yatırımcılar, servetlerinin büyük kısmını kendi ülkelerinin hisselerine yatırır; çeşitlendirmenin ima ettiğinden çok daha fazla.',
    meaning:
      'Dağılım sekmesindeki piyasa ve para birimi kırılımı, portföyünün ne kadarının tek bir ülkeye ve tek bir para birimine bağlı olduğunu gösterir.',
    evidence: 'güçlü',
    sources: [
      {
        text: 'French, K. R. & Poterba, J. M. (1991). Investor diversification and international equity markets. American Economic Review, 81(2).',
      },
    ],
    link: { label: 'Analiz › Dağılım', href: ANALIZ('allocation') },
  },
  {
    id: 'reel-getiri',
    category: 'risk',
    title: 'Nominal kazanç, reel kayıp olabilir',
    claim:
      'Yüksek enflasyonda bir yatırımın TL olarak artması, alım gücünün arttığı anlamına gelmez.',
    meaning:
      'Analiz › Karşılaştır’da TÜFE ve mevduat seçenekleri, aynı parayı enflasyona ve faize yatırmış olsaydın ne olacağını gösterir.',
    evidence: 'güçlü',
    sources: [{ text: 'Fisher, I. (1930). The Theory of Interest. Macmillan.' }],
    link: { label: 'Analiz › Karşılaştır', href: ANALIZ('whatif') },
  },

  // ── Maliyet ──────────────────────────────────────────────────────────────
  {
    id: 'maliyet',
    category: 'maliyet',
    title: 'Küçük maliyetler büyük farklar yaratır',
    claim:
      'Yıllık %1’lik bir maliyet, 30 yılda nihai servetin yaklaşık %26’sını alır (basit hesap: 0,99 üzeri 30 ≈ 0,74); çünkü maliyet de bileşik işler.',
    meaning:
      'Davranış sekmesi komisyon ve hesap ücretlerinin yıllık oranını ve 20 yıllık birikimli etkisini gösterir.',
    evidence: 'güçlü',
    sources: [
      {
        text: 'French, K. R. (2008). Presidential address: The cost of active investing. Journal of Finance, 63(4).',
        url: 'https://doi.org/10.1111/j.1540-6261.2008.01373.x',
      },
    ],
    link: { label: 'Davranış › Çok mu işlem yapıyorsun?', href: ANALIZ('davranis') },
  },

  // ── Plan ─────────────────────────────────────────────────────────────────
  {
    id: 'yeniden-dengeleme',
    category: 'plan',
    title: 'Yeniden dengeleme: kural koy, takvime bağla',
    claim:
      'Yeniden dengelemenin amacı getiriyi artırmak değil, riski planlanan düzeyde tutmaktır; yılda bir-iki kontrol ve ~5 puanlık bant makul bir kuraldır.',
    meaning:
      'Yatırım planı ekranı hedeflerini, bantlarını ve sapmaları gösterir; yeni parayı nereye koyarsan planına yaklaşacağını hesaplar.',
    evidence: 'orta',
    sources: [
      {
        text: 'Jaconetti, C. M., Kinniry, F. M. & Zilbering, Y. (2010). Best practices for portfolio rebalancing. Vanguard Research.',
      },
    ],
    link: { label: 'Yatırım planı', href: '/plan' },
  },
  {
    id: 'otomatik-plan',
    category: 'plan',
    title: 'Önceden verilen karar daha iyi uygulanır',
    claim:
      'Kararı önceden ve otomatik hale getirmek, insanların uzun vadeli hedeflerine uymasını belirgin biçimde artırır.',
    meaning:
      'Yazılı bir yatırım planı (hedef dağılım, bantlar, gözden geçirme takvimi) bu önceden bağlanmanın bir biçimidir.',
    evidence: 'güçlü',
    sources: [
      {
        text: 'Thaler, R. H. & Benartzi, S. (2004). Save More Tomorrow: Using behavioral economics to increase employee saving. Journal of Political Economy, 112(S1).',
        url: 'https://doi.org/10.1086/380085',
      },
    ],
    link: { label: 'Yatırım planı', href: '/plan' },
  },
  {
    id: 'olasilik',
    category: 'plan',
    title: 'Hedefe tek sayı değil, olasılık',
    claim:
      'Getiriler belirsiz olduğu için bir hedefe ulaşma, tek bir tahminle değil bir olasılık ve aralıkla ifade edilmelidir.',
    meaning:
      'Hedef planlama ekranı, seçtiğin varsayımlarla hedefe ulaşma olasılığını ve %10–%90 aralığını bugünün lirasıyla gösterir.',
    evidence: 'güçlü',
    sources: [
      {
        text: 'Dimson, E., Marsh, P. & Staunton, M. (2025). UBS Global Investment Returns Yearbook 2025 (varsayımlar için).',
        url: 'https://www.ubs.com/global/en/investment-bank/insights-and-data/2025/global-investment-returns-yearbook-2025.html',
      },
    ],
    link: { label: 'Plan › Hedefler', href: '/plan' },
  },
];

export const guideEntry = (id: string) => GUIDE.find((g) => g.id === id);

/** "Barber, B. M. & Odean, T. (2000). …" → "Barber & Odean 2000" (three or more: "Dimson vd."). */
export function shortCite(text: string): string {
  const head = /^(.*?)\s*\((\d{4})\)/.exec(text);
  if (!head) return text.replace(/\s*\(.*$/, '').replace(/\.$/, '');
  const names = [
    ...head[1].matchAll(/([A-ZÇŞĞÜÖİÁ][^\s,&]*(?:\s(?:de|van|von)\s[A-Z][^\s,&]*)?),\s+[A-Z]\./g),
  ].map((m) => m[1]);
  const who =
    names.length === 0
      ? head[1].replace(/\.$/, '')
      : names.length === 1
        ? names[0]
        : names.length === 2
          ? `${names[0]} & ${names[1]}`
          : `${names[0]} vd.`;
  return `${who} ${head[2]}`;
}
