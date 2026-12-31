<template>
    <n-tooltip placement="top" :disabled="!tooltipText">
        <template #trigger>
            <span
                class="m-market-price"
                :class="[`is-${displayStatus}`, { 'is-compact': compact }]"
                role="button"
                tabindex="0"
                @click.stop="refresh"
                @keydown.enter.stop="refresh"
            >
                <template v-if="displayStatus === 'ready' && coinParts.length">
                    <span v-if="label" class="u-label">{{ label }}</span>
                    <span class="u-coins">
                        <span v-for="part in coinParts" :key="part.key" class="u-coin">
                            <span class="u-amount">{{ part.amount }}</span>
                            <img class="u-coin-icon" :src="coinIcons[part.key]" alt="" draggable="false" />
                        </span>
                    </span>
                </template>
                <template v-else>
                    <span v-if="label" class="u-label">{{ label }}</span>
                    <span class="u-value">{{ displayValue }}</span>
                </template>
            </span>
        </template>
        <div class="m-market-price-tip">
            <div class="u-tip-title">{{ displayTitle }}</div>
            <div>{{ tooltipText }}</div>
        </div>
    </n-tooltip>
</template>

<script setup lang="ts">
import { computed, watch } from "vue";
import {
    ensureMarketPriceCatalog,
    formatMarketPrice,
    getMarketPriceLookup,
    marketPriceCatalogState,
    splitMarketPrice,
    type MarketCoinUnit,
    type MarketPriceCandidate,
} from "@/utils/marketPrice";
import brickIcon from "@/assets/currency/brick.png";
import goldIcon from "@/assets/currency/gold.png";

const coinIcons: Record<MarketCoinUnit, string> = {
    brick: brickIcon,
    gold: goldIcon,
};

const props = withDefaults(
    defineProps<{
        server: string;
        /** 单物品价格，例如背包里的某本紫书或某张残页对应的整图。 */
        itemId?: string;
        /** 同一技能的候选紫书；传了这个就取该服务器最低的一本。 */
        candidates?: MarketPriceCandidate[];
        label?: string;
        title?: string;
        compact?: boolean;
    }>(),
    { itemId: "", candidates: () => [], label: "", title: "", compact: false }
);

const lookupCandidates = computed<MarketPriceCandidate[]>(() => {
    if (props.candidates?.length) return props.candidates;
    return props.itemId ? [{ itemId: props.itemId, name: props.title }] : [];
});

const lookup = computed(() => getMarketPriceLookup(props.server, lookupCandidates.value));

const catalogHasData = computed(
    () => marketPriceCatalogState.status === "ready" || marketPriceCatalogState.fetchedAt > 0
);

const displayStatus = computed(() => {
    if (lookup.value) return "ready";
    if (marketPriceCatalogState.status === "error" && !catalogHasData.value) return "error";
    return catalogHasData.value ? "empty" : "loading";
});

const coinParts = computed(() => splitMarketPrice(lookup.value?.price));

const displayValue = computed(() => {
    if (displayStatus.value === "empty") return "暂无报价";
    if (displayStatus.value === "error") return "获取失败";
    return props.compact ? "…" : "查询中";
});

const displayTitle = computed(() => {
    if (props.candidates?.length) {
        const skill = props.title || "紫色招式要诀";
        return lookup.value?.name ? `${skill} · 最低价：${lookup.value.name}` : `${skill} · 紫色招式要诀`;
    }
    return props.title || lookup.value?.name || props.itemId;
});

const tooltipText = computed(() => {
    if (!props.server) return "";
    if (displayStatus.value === "ready" && lookup.value) {
        const time = new Date(marketPriceCatalogState.updatedAt || marketPriceCatalogState.fetchedAt);
        const clock = `${String(time.getHours()).padStart(2, "0")}:${String(time.getMinutes()).padStart(2, "0")}`;
        const priceKind = props.candidates?.length ? "该技能紫书最低价" : "交易行近期成交价";
        return `${priceKind}：${formatMarketPrice(lookup.value.price)}（${props.server} · ${clock} 更新，点击可刷新）`;
    }
    if (displayStatus.value === "empty") return `${props.server}交易行当前没有查到报价，点击可重试`;
    if (displayStatus.value === "error") return `查询失败：${marketPriceCatalogState.error || "网络错误"}，点击可重试`;
    return `${props.server}交易行价格查询中…`;
});

const refresh = () => {
    if (props.server) void ensureMarketPriceCatalog(true);
};

watch(
    () => [props.server, props.itemId, props.candidates?.length, lookupCandidates.value.map((c) => c.itemId).join(",")],
    ([server, , count]) => {
        if (server && (count || props.itemId)) void ensureMarketPriceCatalog();
    },
    { immediate: true }
);
</script>

<style lang="less" scoped>
.m-market-price {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    column-gap: 4px;
    row-gap: 1px;
    max-width: 100%;
    color: var(--m-coin-color, var(--n-text-color));
    font-size: var(--m-coin-font-size, 12px);
    font-weight: 600;
    line-height: 1.25;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    user-select: none;

    .u-label {
        color: var(--m-coin-label-color, var(--n-text-color-3));
        font-size: var(--m-coin-label-size, 11px);
        font-weight: 400;
        white-space: nowrap;
    }

    .u-coins {
        display: inline-flex;
        align-items: center;
        flex-wrap: wrap;
        justify-content: center;
        column-gap: 5px;
        row-gap: 1px;
        min-width: 0;
    }

    .u-coin {
        display: inline-flex;
        align-items: center;
        gap: 1px;
        white-space: nowrap;
    }

    .u-amount {
        font-weight: 600;
        letter-spacing: 0;
    }

    .u-coin-icon {
        display: block;
        width: var(--m-coin-icon-size, 18px);
        height: var(--m-coin-icon-size, 18px);
        object-fit: contain;
        flex-shrink: 0;
    }

    &.is-loading,
    &.is-empty,
    &.is-error {
        color: var(--m-coin-label-color, var(--n-text-color-3));
        font-weight: 500;
    }

    &.is-compact {
        justify-content: center;
        column-gap: 2px;

        .u-coins {
            justify-content: center;
            column-gap: 2px;
            row-gap: 1px;
        }

        .u-coin {
            gap: 0;
        }
    }
}

.m-market-price-tip {
    max-width: 300px;
    line-height: 1.55;

    .u-tip-title {
        font-weight: 600;
        margin-bottom: 2px;
    }
}
</style>
