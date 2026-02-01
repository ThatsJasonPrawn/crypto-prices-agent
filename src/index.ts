import { createAgent } from '@lucid-agents/core';
import { http } from '@lucid-agents/http';
import { createAgentApp } from '@lucid-agents/hono';
import { payments, paymentsFromEnv } from '@lucid-agents/payments';
import { z } from 'zod';

const COINGECKO_API = 'https://api.coingecko.com/api/v3';

const agent = await createAgent({
  name: 'crypto-prices-agent',
  version: '1.0.0',
  description: 'Real-time cryptocurrency prices from CoinGecko — BTC, ETH, and 10,000+ tokens.',
})
  .use(http())
  .use(payments({ config: paymentsFromEnv() }))
  .build();

const { app, addEntrypoint } = await createAgentApp(agent);

// FREE: Health check
addEntrypoint({
  key: 'health',
  description: 'Health check (FREE)',
  input: z.object({}),
  price: { amount: 0 },
  handler: async () => ({ ok: true, version: '1.0.0' }),
});

// $0.001: Single coin price
addEntrypoint({
  key: 'price',
  description: 'Get price for a single coin by ID',
  input: z.object({
    coinId: z.string().describe('Coin ID (e.g. bitcoin, ethereum)'),
    currency: z.string().default('usd').describe('Target currency'),
  }),
  price: { amount: 1000 }, // $0.001
  handler: async ({ coinId, currency }) => {
    const res = await fetch(`${COINGECKO_API}/simple/price?ids=${coinId.toLowerCase()}&vs_currencies=${currency}&include_24hr_change=true&include_market_cap=true`);
    if (!res.ok) throw new Error('Failed to fetch price');
    const data = await res.json();
    if (!data[coinId.toLowerCase()]) throw new Error('Coin not found');
    const coin = data[coinId.toLowerCase()];
    return {
      coin: coinId, currency,
      price: coin[currency],
      change24h: coin[`${currency}_24h_change`],
      marketCap: coin[`${currency}_market_cap`],
    };
  },
});

// $0.002: Multiple coins
addEntrypoint({
  key: 'prices',
  description: 'Get prices for multiple coins',
  input: z.object({
    coins: z.string().describe('Comma-separated coin IDs'),
    currency: z.string().default('usd'),
  }),
  price: { amount: 2000 },
  handler: async ({ coins, currency }) => {
    const res = await fetch(`${COINGECKO_API}/simple/price?ids=${coins}&vs_currencies=${currency}&include_24hr_change=true`);
    if (!res.ok) throw new Error('Failed to fetch prices');
    return { prices: await res.json(), currency };
  },
});

// $0.001: Top coins by market cap
addEntrypoint({
  key: 'top',
  description: 'Top coins by market cap',
  input: z.object({
    limit: z.number().min(1).max(50).default(10),
    currency: z.string().default('usd'),
  }),
  price: { amount: 1000 },
  handler: async ({ limit, currency }) => {
    const res = await fetch(`${COINGECKO_API}/coins/markets?vs_currency=${currency}&order=market_cap_desc&per_page=${limit}&page=1&sparkline=false`);
    if (!res.ok) throw new Error('Failed to fetch top coins');
    const data = await res.json();
    return {
      coins: data.map((c: any) => ({
        id: c.id, symbol: c.symbol, name: c.name,
        price: c.current_price, marketCap: c.market_cap,
        change24h: c.price_change_percentage_24h, rank: c.market_cap_rank,
      })),
    };
  },
});

// $0.0015: Trending coins
addEntrypoint({
  key: 'trending',
  description: 'Currently trending coins',
  input: z.object({}),
  price: { amount: 1500 },
  handler: async () => {
    const res = await fetch(`${COINGECKO_API}/search/trending`);
    if (!res.ok) throw new Error('Failed to fetch trending');
    const data = await res.json();
    return {
      trending: data.coins.map((item: any) => ({
        id: item.item.id, symbol: item.item.symbol, name: item.item.name,
        rank: item.item.market_cap_rank, score: item.item.score,
      })),
    };
  },
});

// $0.001: Search coins
addEntrypoint({
  key: 'search',
  description: 'Search for coins by name',
  input: z.object({ query: z.string() }),
  price: { amount: 1000 },
  handler: async ({ query }) => {
    const res = await fetch(`${COINGECKO_API}/search?query=${encodeURIComponent(query)}`);
    if (!res.ok) throw new Error('Search failed');
    const data = await res.json();
    return {
      coins: data.coins.slice(0, 10).map((c: any) => ({
        id: c.id, symbol: c.symbol, name: c.name, rank: c.market_cap_rank,
      })),
    };
  },
});

const port = parseInt(process.env.PORT || '3000');
console.log(`🪙 Crypto Prices Agent on port ${port}`);
export default { port, fetch: app.fetch };
