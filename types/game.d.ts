interface MonsterSkill {
    id: number;
    inSkillId?: number;
    name: string;
    icon: number;
    gender: Gender | null; // 技能性别，null表示通用技能
    belongBoss?: string[];
    books?: MonsterSkillBook[];
    searchKey?: string;
    /** 魔盒技能库的描述、摘要和原始 tooltip 行（用于详情浮层）。 */
    description?: string;
    helpDesc?: string;
    tooltip?: string[][];
    /** nColor：百战技能颜色分类（0 未分类，1 无颜色，2 黄，3 蓝，4 绿，5 红，6 紫，7 黑）。 */
    color?: number;
}

interface MonsterBoss {
    id: number;
    name: string;
    skills: number[];
    extraDrop?: string[];
    avatar: string;
    imagePath?: string;
    imageFrame?: number;
}

interface MonsterEffect {
    id: number;
    icon: number;
    name: string;
    description: string;
    reward: number;
    tags: string[];
    buffID?: number;
    buffLevel?: number;
}

interface WeeklyMonsterMapFloor {
    floor: number;
    dwBossID: number;
    nEffectID: number;
    bCanGetBuff: boolean;
    nLevelState: number;
    boss: MonsterBoss | null;
    effect: MonsterEffect | null;
}

interface WeeklyMonsterMap {
    id: number;
    start: string;
    updatedAt: string;
    enable: boolean;
    floors: WeeklyMonsterMapFloor[];
    extra?: Record<string, unknown>;
}
