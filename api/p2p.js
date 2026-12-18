
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    return res.status(405).json({
      success: false,
      error: 'POST required'
    });
  }

  try {
    const amount = Number(req.body?.amount || 0);

    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({
        success: false,
        error: 'Некоректна сума'
      });
    }

    async function getAds(tradeType) {
      const url = new URL(
        'https://www.binance.com/bapi/c2c/v1/public/c2c/agent/ad-list'
      );

      url.searchParams.set('fiat', 'UAH');
      url.searchParams.set('asset', 'USDT');
      url.searchParams.set('tradeType', tradeType);
      url.searchParams.set('limit', '20');

      const response = await fetch(url, {
        headers: {
          'Accept': 'application/json',
          'User-Agent': 'Mozilla/5.0'
        }
      });

      if (!response.ok) {
        throw new Error('Binance HTTP ' + response.status);
      }

      const json = await response.json();

      if (json.success === false) {
        throw new Error('Binance rejected request');
      }

      const records = Array.isArray(json.data)
        ? json.data
        : Array.isArray(json.data?.ads)
          ? json.data.ads
          : [];

      return records.map(ad => {
        const price = Number(ad.price);
        const min = Number(
          ad.minSingleTransAmount ?? ad.minAmount ?? 0
        );
        const max = Number(
          ad.maxSingleTransAmount ?? ad.maxAmount ?? 0
        );

        return {
          exchange: 'Binance',
          side: tradeType.toLowerCase(),
          price,
          min,
          max,
          bank: (ad.tradeMethods || [])
            .map(x => x.tradeMethodName || x.identifier || '')
            .filter(Boolean)
            .join(', ') || 'Інші способи',
          merchant: ad.merchantNickName || '',
          adNo: ad.advNo || ''
        };
      }).filter(x =>
        Number.isFinite(x.price) &&
        x.price > 0 &&
        amount >= x.min &&
        (!x.max || amount <= x.max)
      );
    }

    const [buy, sell] = await Promise.all([
      getAds('BUY'),
      getAds('SELL')
    ]);

    return res.status(200).json({
      success: true,
      source: 'Binance P2P',
      updatedAt: new Date().toISOString(),
      offers: [...buy, ...sell]
    });

  } catch (error) {
    return res.status(502).json({
      success: false,
      error: error.message || 'Помилка отримання оголошень'
    });
  }
};
