<template>
    <n-flex class="m-book-container" vertical :size="6">
        <n-flex
            class="m-book-item"
            :class="`quality-${book.itemQuality}`"
            :size="6"
            :align="'center'"
            v-for="(book, index) in renderBookItem"
            :key="index"
        >
            <img class="u-icon size-[24px]" :src="iconLink(book.iconId)" alt="" />
            <div class="u-main">
                <span class="u-name">{{ book.itemName }}</span>
                <market-price-tag
                    v-if="server && priceInfo(book)"
                    :server="server"
                    :item-id="priceInfo(book)!.itemId"
                    :label="priceInfo(book)!.label"
                    :title="priceInfo(book)!.title"
                />
            </div>
            <span class="u-count">x {{ book.count }}</span>
            <n-button @click="emits('use-book', book)" text>
                <template #icon>
                    <i-lets-icons:ticket-use />
                </template>
            </n-button>
        </n-flex>
    </n-flex>
</template>

<script setup lang="ts">
import { MonsterSkillBook } from "@/services/game";
import { useGameStore } from "@/store/game";
import { iconLink } from "@/utils/game";
import { EXCHANGE_SEAL_BOOK_ID, TONGBEN_JIEXI_BOOK_ID } from "@/assets/data/game";
import { isShuyingPageBookId, shuyingPagesState } from "@/utils/shuyingPages";
import { SHUYING_IMAGE_PRICE_ITEMS, getMarketPriceItemId } from "@/utils/marketPrice";
import MarketPriceTag from "@/components/common/MarketPriceTag.vue";
import { groupBy, sumBy } from "lodash";

const props = defineProps<{
    books: SkillBook[];
    /** 角色所在服务器；不传时不查询/显示交易行价格（例如识别结果预览）。 */
    server?: string;
}>();

const priceInfo = (book: MonsterSkillBook) => {
    if (isShuyingPageBookId(book.skillId)) {
        const image = SHUYING_IMAGE_PRICE_ITEMS[book.level];
        return image ? { itemId: image.itemId, label: "成图", title: image.name } : null;
    }
    if (book.itemQuality === 4 && book.itemId > 0) {
        return { itemId: getMarketPriceItemId(book.itemId), label: "", title: book.itemName };
    }
    return null;
};
const renderBookItem = computed(() => {
    const result: MonsterSkillBook[] = [];
    const bookGroup = groupBy(props.books, (b) => `${b.id}-${b.level}`);
    for (const key in bookGroup) {
        const book = bookGroup[key][0];
        let skillBook = useGameStore().bookMap?.[book.id]?.[book.level];
        // 殊影残页的显示信息（名称/图标/品质）动态来自魔盒物品库，不写死在技能书表里。
        if (!skillBook && isShuyingPageBookId(book.id)) {
            const page = shuyingPagesState.activePages.find((item) => item.level === book.level);
            if (page) {
                skillBook = {
                    itemId: 0,
                    itemQuality: page.quality as 3 | 4,
                    skillName: page.name,
                    skillId: book.id,
                    iconId: page.iconId,
                    itemName: page.name,
                    isDirectUpgrade: 1,
                    level: page.level,
                };
            }
        }
        if (!skillBook) continue;
        result.push({
            ...skillBook,
            count: sumBy(bookGroup[key], (item) => item.count ?? 1),
        });
    }
    // 换将之印、通本 → 殊影残页（高重到低重）→ 招式要诀（高重到低重，同重数蓝书在前）。
    const specialRank = (skillId: number) =>
        skillId === EXCHANGE_SEAL_BOOK_ID
            ? 0
            : skillId === TONGBEN_JIEXI_BOOK_ID
              ? 1
              : isShuyingPageBookId(skillId)
                ? 2
                : 3;
    return result.sort((a, b) => {
        const rankA = specialRank(a.skillId);
        const rankB = specialRank(b.skillId);
        if (rankA !== rankB) return rankA - rankB;
        if (rankA === 2) return b.level - a.level;
        if (rankA !== 3) return 0;
        // 重数高的在上；同重数时蓝书（品质 3）排在紫书（品质 4）前面。
        return b.level - a.level || a.itemQuality - b.itemQuality;
    });
});

const emits = defineEmits<{
    (e: "use-book", book: MonsterSkillBook): void;
}>();
</script>

<style lang="less" scoped>
.m-book-container {
    background-color: #1c2022;
    padding: 10px;
    overflow-y: auto;
    .scrollbar();

    .m-book-item {
        flex-wrap: nowrap;
        min-width: 0;
        width: 100%;

        :deep(.m-market-price) {
            --m-coin-color: #f2dfbb;
            --m-coin-label-color: #b8ae9e;
            --m-coin-icon-size: 16px;
            --m-coin-font-size: 12px;
            --m-coin-label-size: 10px;
        }

        &.quality-3 {
            color: rgb(0, 126, 255);
        }
        &.quality-4 {
            color: rgb(254, 45, 254);
        }

        .u-icon {
            background: transparent;
            flex-shrink: 0;
        }

        .u-main {
            flex: 1 1 auto;
            min-width: 0;
            display: flex;
            flex-direction: column;
            align-items: flex-start;
            gap: 1px;
        }

        .u-name {
            max-width: 100%;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            line-height: 1.25;
        }

        .u-count {
            flex-shrink: 0;
        }

        > :deep(.n-button) {
            flex-shrink: 0;
        }
    }

    .u-count {
        margin-right: 10px;
    }
}

@media (max-width: 768px) {
    .m-book-container {
        .m-book-item {
            gap: 4px !important;

            .u-name {
                font-size: 12px;
            }
        }

        .u-count {
            margin-right: 0;
        }
    }
}
</style>
