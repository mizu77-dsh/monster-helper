// 刷新各区服交易行“当前在售最低价”：武技殊影图·捌/玖 + 全部紫色百战招式要诀。
// 数据来自 JX3BOX 的 item-price detail 接口（每个物品/区服取当前挂单，取最低 unit_price），
// 写入 public/data/market-prices.json，由 Pages workflow 每 10 分钟更新。
// 用法：node scripts/fetch-market-prices.mjs public/data/market-prices.json
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const output = process.argv[2] || "public/data/market-prices.json";
const BOOKS = "public/data/monster/books.json";
const SERVERS = "node_modules/@jx3box/jx3box-data/data/server/server_std.json";
const PRICE_API = "https://next2.jx3box.com/api/item-price";
const SOURCE = "jx3box-item-price-detail";
const CONCURRENCY = 24;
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
    const previous = await readJson(output);
    // 旧版快照是拍卖成交价，不能拿来当挂单价的失败兜底；只有同一数据源才沿用失败项。
    previousServers = previous.source === SOURCE ? previous.servers || {} : {};
} catch {
    // 首次生成或旧文件不存在
}

const fetchCurrentListing = async (server, itemId) => {
    let lastError;
    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            const url = `${PRICE_API}/${encodeURIComponent(itemId)}/detail?server=${encodeURIComponent(
                server
            )}&_=${Date.now()}`;
            const response = await fetch(url, {
                headers: {
                    Accept: "application/json",
                    "User-Agent": "monster-helper/1.0 (+https://mizu77-dsh.github.io/monster-helper/)",
                },
                signal: AbortSignal.timeout(20_000),
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const payload = await response.json();
            if (payload?.code !== 0) throw new Error(payload?.msg || "接口返回失败");
            const prices = payload?.data?.prices;
            if (!Array.isArray(prices) || !prices.length) return null;

            // /detail 返回的是当前挂单。最低一条即“现在交易行挂的最低价”。
            let lowest = null;
            for (const row of prices) {
                const price = Number(row?.unit_price);
                if (Number.isFinite(price) && price > 0 && (lowest === null || price < lowest)) lowest = price;
            }
            return lowest;
        } catch (error) {
            lastError = error;
            await sleep(600 * (attempt + 1));
        }
    }
    throw lastError;
};

const tasks = [];
for (const server of serverList) {
    for (const itemId of allItemIds) tasks.push({ server, itemId });
}

const pricesByServer = Object.fromEntries(serverList.map((server) => [server, {}]));
let cursor = 0;
let done = 0;
let missing = 0;
let failures = 0;
let reused = 0;
const failureSamples = [];

const worker = async () => {
    while (true) {
        const index = cursor++;
        if (index >= tasks.length) return;
        const { server, itemId } = tasks[index];
        try {
            const price = await fetchCurrentListing(server, itemId);
            if (price === null) {
                missing++;
            } else {
                pricesByServer[server][itemId] = price;
            }
        } catch (error) {
            failures++;
            const previous = previousServers[server]?.[itemId];
            if (Number.isFinite(previous) && previous > 0) {
                pricesByServer[server][itemId] = previous;
                reused++;
            }
            if (failureSamples.length < 8) {
                failureSamples.push(`${server} ${itemId}: ${error instanceof Error ? error.message : String(error)}`);
            }
        } finally {
            done++;
            if (done % 1000 === 0) console.log(`progress ${done}/${tasks.length}`);
        }
    }
};

await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

if (failures > tasks.length / 2) {
    throw new Error(`交易行挂单价更新失败过多（${failures}/${tasks.length}）：\n${failureSamples.join("\n")}`);
}

const snapshot = {
    updatedAt: Date.now(),
    source: SOURCE,
    servers: pricesByServer,
};
await mkdir(dirname(output), { recursive: true });
await writeFile(output, JSON.stringify(snapshot), "utf8");
console.log(
    `market listing prices synced: ${serverList.length} servers, ${allItemIds.length} items, ` +
        `${tasks.length - failures} ok, ${missing} no listing, ${failures} failed (${reused} reused), -> ${output}`
);
if (failureSamples.length) console.warn(failureSamples.join("\n"));
