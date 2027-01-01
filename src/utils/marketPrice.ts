import { reactive } from "vue";

/**
 * 交易行参考价。
 *
 * 价格由 Pages workflow 定时从 JX3BOX 当前挂单接口按区服汇总（取在售最低价），
 * 写到同源的 `data/market-prices.json`；网页只读这份快照，避免浏览器跨域限制。
 * 单位是铜，展示时只换算到“金砖 + 金币”，不展示银、铜。
 */
export const MARKET_PRICE_TTL_MS = 60_000;
export const MARKET_PRICE_SNAPSHOT_FILE = `${import.meta.env.BASE_URL}data/market-prices.json`;

/** 武技殊影图·捌、玖。残页行展示的是对应整图的价格。 */
export const SHUYING_IMAGE_PRICE_ITEMS: Record<number, { itemId: string; name: string }> = {
    8: { itemId: "5_87724", name: "武技殊影图·捌" },
    9: { itemId: "5_91780", name: "武技殊影图·玖" },
};

export interface MarketPriceCandidate {
    itemId: string;
    name?: string;
}

export interface MarketPriceLookup {
    itemId: string;
    price: number;
    name?: string;
}

export const marketPriceCatalogState = reactive({
    status: "idle" as "idle" | "loading" | "ready" | "error",
    error: "",
    /** 快照生成时间（毫秒时间戳）。 */
    updatedAt: 0,
    /** 本页读取快照的时间，用来控制刷新。 */
    fetchedAt: 0,
    lastAttemptAt: 0,
    servers: {} as Record<string, Record<string, number>>,
});

let pendingCatalog: Promise<void> | null = null;

export const ensureMarketPriceCatalog = (force = false): Promise<void> => {
    const now = Date.now();
    if (
        !force &&
        marketPriceCatalogState.status === "ready" &&
        now - marketPriceCatalogState.fetchedAt < MARKET_PRICE_TTL_MS
    ) {
        return Promise.resolve();
    }
    if (pendingCatalog) return pendingCatalog;
    if (
        !force &&
        marketPriceCatalogState.status === "error" &&
        !marketPriceCatalogState.fetchedAt &&
        now - marketPriceCatalogState.lastAttemptAt < 15_000
    ) {
        return Promise.resolve();
    }

    marketPriceCatalogState.lastAttemptAt = now;
    if (!marketPriceCatalogState.fetchedAt) marketPriceCatalogState.status = "loading";

    pendingCatalog = (async () => {
        try {
            const response = await fetch(`${MARKET_PRICE_SNAPSHOT_FILE}?t=${Date.now()}`, {
                cache: "no-store",
                headers: { Accept: "application/json" },
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const payload = await response.json();
            const servers = payload?.servers;
            if (!servers || typeof servers !== "object") throw new Error("价格快照格式不正确");
            marketPriceCatalogState.servers = servers;
            marketPriceCatalogState.updatedAt = Number(payload?.updatedAt) || 0;
            marketPriceCatalogState.fetchedAt = Date.now();
            marketPriceCatalogState.status = "ready";
            marketPriceCatalogState.error = "";
        } catch (error) {
            marketPriceCatalogState.error = error instanceof Error ? error.message : String(error);
            if (!marketPriceCatalogState.fetchedAt) marketPriceCatalogState.status = "error";
        } finally {
            pendingCatalog = null;
        }
    })();
    return pendingCatalog;
};

/**
 * 在候选物品里找该服务器最低的紫书价格。
 * 一个技能有 1~13 重和未分重等多本紫色要诀，这里取当前有报价的最便宜一本。
 */
export const getMarketPriceLookup = (
    server: string,
    candidates: MarketPriceCandidate[]
): MarketPriceLookup | null => {
    const prices = marketPriceCatalogState.servers[server];
    if (!prices) return null;
    let best: MarketPriceLookup | null = null;
    for (const candidate of candidates) {
        const price = Number(prices[candidate.itemId]);
        if (!Number.isFinite(price) || price <= 0) continue;
        if (!best || price < best.price) {
            best = { itemId: candidate.itemId, price, name: candidate.name };
        }
    }
    return best;
};

export type MarketCoinUnit = "brick" | "gold";

export interface MarketCoinPart {
    key: MarketCoinUnit;
    amount: number;
}

export const MARKET_COIN_LABELS: Record<MarketCoinUnit, string> = {
    brick: "砖",
    gold: "金",
};

/**
 * 把以铜为单位的价格换算成金砖和金币（和参考项目一致）：
 * 1 砖 = 10000 金，不足 1 金的部分直接省略，不显示银/铜。
 */
export const splitMarketPrice = (price: number | null | undefined): MarketCoinPart[] => {
    if (price === null || price === undefined || !Number.isFinite(price) || price <= 0) return [];
    const copper = Math.floor(price);
    const brick = Math.floor(copper / 100_000_000);
    const gold = Math.floor((copper % 100_000_000) / 10_000);
    const parts: MarketCoinPart[] = [];
    if (brick > 0) parts.push({ key: "brick", amount: brick });
    if (gold > 0 || brick === 0) parts.push({ key: "gold", amount: gold });
    return parts;
};

/** 文本版价格（用于悬停提示）：16砖 5000金。 */
export const formatMarketPrice = (price: number | null | undefined): string => {
    const parts = splitMarketPrice(price);
    if (!parts.length) return "暂无报价";
    return parts.map((part) => `${part.amount}${MARKET_COIN_LABELS[part.key]}`).join(" ");
};

export const getMarketPriceItemId = (bookItemId: number) => `5_${bookItemId}`;

const refreshStalePrices = () => {
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    if (!marketPriceCatalogState.fetchedAt) return;
    if (Date.now() - marketPriceCatalogState.fetchedAt >= MARKET_PRICE_TTL_MS) {
        void ensureMarketPriceCatalog();
    }
};

if (typeof window !== "undefined") {
    window.setInterval(refreshStalePrices, 30_000);
    window.addEventListener("focus", refreshStalePrices);
    document.addEventListener("visibilitychange", refreshStalePrices);
}
