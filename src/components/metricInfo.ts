/** Plain-language explanations shown when a metric is tapped (Turkish UI copy). */
export interface MetricInfo {
  title: string;
  short: string;
  body: string;
  formula: string;
}

export const METRIC_INFO = {
  today: {
    title: 'Bugün',
    short: 'Dünkü kapanışa göre değişim',
    body: 'Portföyünün bugün ne kadar değiştiğini gösterir. Her varlık kendi piyasasının önceki kapanışına göre hesaplanır; kripto için Türkiye saatiyle gece yarısı esas alınır. Gün içinde yaptığın alım-satımlar sonucu bozmaz.',
    formula: 'Şimdiki değer − gün başı değer (gün içi işlemler ayıklanır)',
  },
  twr: {
    title: 'Seçim getirisi (TWR)',
    short: 'Seçtiğin varlıklar ne kadar iyi gitti',
    body: 'Zaman ağırlıklı getiri: para yatırma ve çekmenin etkisini çıkarır; yalnızca seçtiğin varlıkların ne kadar iyi gittiğini ölçer. Fonlar ve endekslerle adil karşılaştırma bu ölçüyle yapılır.',
    formula:
      'Para hareketleri arasındaki dönem getirileri zincirlenir:\n(1 + r₁) × (1 + r₂) × … − 1',
  },
  xirr: {
    title: 'Senin getirin (XIRR)',
    short: 'Paranın giriş-çıkış zamanıyla birlikte',
    body: 'Paranın ne zaman girip çıktığını hesaba katar: senin cebindeki sonucu gösterir. Yükselişten hemen önce çok para yatırdıysan seçim getirisinden yüksek; düşüşten önce yatırdıysan düşük çıkar. Bir yılı geçen geçmişte yıllık değer Excel’deki XIRR ile aynıdır.',
    formula:
      'Yıllık: Σ akış ÷ (1 + r)^(gün ÷ 365) = 0 eşitliğini sağlayan r\nToplam: bu oranın dönem boyunca bileşiği',
  },
  volatility: {
    title: 'Volatilite · Dalgalanma',
    short: 'Getirilerin ne kadar inip çıktığı',
    body: 'Portföy değerinin ne kadar dalgalı olduğunu yıllık olarak gösterir. %20 volatilite, değerin bir yılda kabaca ±%20 aralığında oynayabileceği anlamına gelir.',
    formula: 'Günlük getirilerin standart sapması × √365',
  },
  maxDrawdown: {
    title: 'Maksimum düşüş',
    short: 'Zirveden görülen en büyük kayıp',
    body: 'Portföyün bir zirveden sonraki en derin düşüşünü gösterir. Kötü bir dönemde ne kadar kayba dayanman gerektiğini anlatır.',
    formula: 'max (1 − değer ÷ o güne kadarki zirve)',
  },
  risk: {
    title: 'Risk seviyesi (1–7)',
    short: 'Yıllık volatiliteye göre risk sınıfı',
    body: 'Avrupa fon standardındaki ölçek kullanılır: 1 çok düşük, 7 çok yüksek risk. Portföyün volatilitesine göre otomatik belirlenir.',
    formula: '<%0,5 →1 · <%2 →2 · <%5 →3 · <%10 →4 · <%15 →5 · <%25 →6 · üstü →7',
  },
  bestMonth: {
    title: 'En iyi ve en kötü ay',
    short: 'Aylık getiri uçları',
    body: 'Takvim ayı bazında en çok kazandırdığın ve en çok kaybettirdiğin aylar. Para giriş-çıkışlarının etkisi çıkarılmıştır.',
    formula: 'Ay sonu ÷ önceki ay sonu − 1 (zaman ağırlıklı)',
  },
} satisfies Record<string, MetricInfo>;

export type MetricKey = keyof typeof METRIC_INFO;
