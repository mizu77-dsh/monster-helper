// 刷新各区服交易行参考价：武技殊影图·捌/玖 + 全部紫色百战招式要诀。
// 数据来自 JX3BOX 的公开拍卖聚合接口（按区服批量查询），写入
// public/data/market-prices.json，由 Pages workflow 定时更新。
// 用法：node scripts/fetch-market-prices.mjs public/data/market-prices.json
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const output = process.argv[2] || "public/data/market-prices.json";
const BOOKS = "public/data/monster/books.json";
const SERVERS = "node_modules/@jx3box/jx3box-data/data/server/server_std.json";
const AUCTION_API = "https://next2.jx3box.com/api/auction/";
const BATCH_SIZE = 200;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));

const books = (await readJson(BOOKS)).data || [];
const itemIds = new Set(["5_91780", "5_87724"]);
for (const book of books) {
    if (book.itemQuality === 4 && Number(book.itemId) > 0) itemIds.add(`5_${book.itemId}`);
}
const allItemIds = [...itemIds];
const serverList = [...new Set((await readJson(SERVERS)).filter(Boolean))];

let previousServers = {};
try {
    previousServers = (await readJson(output)).servers || {};
} catch {
    // 首次生成或旧文件不存在
}

const fetchAuction = async (server, ids, aggregateType) => {
    let lastError;
    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            const response = await fetch(AUCTION_API, {
                method: "POST",
                headers: {
                    Accept: "application/json",
                    "Content-Type": "application/json",
                    "User-Agent": "monster-helper/1.0 (+https://mizu77-dsh.github.io/monster-helper/)",
                },
                body: JSON.stringify({ server, item_ids: ids, aggregate_type: aggregateType }),
                signal: AbortSignal.timeout(30_000),
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const rows = await response.json();
            if (!Array.isArray(rows)) throw new Error("接口返回不是数组");
            return rows;
        } catch (error) {
            lastError = error;
            await sleep(700 * (attempt + 1));
        }
    }
    throw lastError;
};

const takePrice = (prices, row) => {
    const itemId = String(row?.item_id || "");
    const price = Number(row?.price);
    const timestamp = Number(row?.timestamp) || 0;
    if (!itemIds.has(itemId) || !Number.isFinite(price) || price <= 0) return;
    const current = prices[itemId];
    if (!current || timestamp >= current.timestamp) prices[itemId] = { price, timestamp };
};

const fetchServer = async (server) => {
    const prices = {};
    for (let i = 0; i < allItemIds.length; i += BATCH_SIZE) {
        const chunk = allItemIds.slice(i, i + BATCH_SIZE);
        const rows = await fetchAuction(server, chunk, "hourly");
        for (const row of rows) takePrice(prices, row);
        await sleep(120);
    }
    // 最近没有成交的条目再查一次日聚合，尽量不要留下空洞。
    const missing = allItemIds.filter((id) => !prices[id]);
    if (missing.length) {
        for (let i = 0; i < missing.length; i += BATCH_SIZE) {
            const chunk = missing.slice(i, i + BATCH_SIZE);
            const rows = await fetchAuction(server, chunk, "daily");
            for (const row of rows) takePrice(prices, row);
            await sleep(120);
        }
    }
    return Object.fromEntries(Object.entries(prices).map(([id, value]) => [id, value.price]));
};

const servers = {};
const failures = [];
let fetchedServers = 0;

for (const server of serverList) {
    try {
        const prices = await fetchServer(server);
        servers[server] = prices;
        fetchedServers++;
        console.log(`${server}: ${Object.keys(prices).length}/${allItemIds.length} 条有报价`);
    } catch (error) {
        failures.push(`${server}: ${error instanceof Error ? error.message : String(error)}`);
        if (previousServers[server]) servers[server] = previousServers[server];
        console.warn(`${server}: 更新失败，${previousServers[server] ? "沿用上次快照" : "本次留空"}`);
    }
}

if (fetchedServers === 0) {
    throw new Error(`全部区服取价失败：\n${failures.join("\n")}`);
}

const snapshot = {
    updatedAt: Date.now(),
    source: "jx3box-auction",
    servers,
};
await mkdir(dirname(output), { recursive: true });
await writeFile(output, JSON.stringify(snapshot), "utf8");
console.log(`market prices synced: ${fetchedServers}/${serverList.length} servers, ${allItemIds.length} items -> ${output}`);
if (failures.length) console.warn(failures.join("\n"));
