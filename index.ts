import { db, Context, Handler, PRIV, Types, param, Logger, UserModel, NotFoundError, ValidationError } from 'hydrooj';
import { QwertyModel } from './model';
import { DICTIONARIES } from './dictionaries';

const logger = new Logger('qwerty');

// 词库展示配置：按「语法 → 算法 → 常用函数」三个阶段分组，前端按 group 分组渲染。
// dictionaries.ts 里其余词库的数据仍然保留，需要时在下面加回一行即可重新开放。
const DICTS = [
    // ① 语法阶段：先认识语言本身的写法
    { key: 'cpp', label: 'C++ 语法', group: '① 语法阶段', color: '#00599C' },
    { key: 'py-code', label: 'Python 语法', group: '① 语法阶段', color: '#3776AB' },
    { key: 'py-class', label: 'Python 面向对象', group: '① 语法阶段', color: '#1F6FB2' },

    // ② 算法阶段：C++ 算法与 STL（本站算法用 C++，这一阶段按 C++ 走）
    { key: 'cpp-algo', label: 'C++ 算法与技巧', group: '② 算法阶段', color: '#0F9D58' },
    { key: 'cpp-stl', label: 'C++ STL 容器', group: '② 算法阶段', color: '#10893E' },

    // ③ 常用函数：随手就能查的库与内置 API
    { key: 'py-builtin', label: 'Python 内置函数', group: '③ 常用函数', color: '#E67E22' },
    { key: 'py-string', label: '字符串 str', group: '③ 常用函数', color: '#16A085' },
    { key: 'py-array', label: '列表 list', group: '③ 常用函数', color: '#2980B9' },
    { key: 'py-set', label: '集合 set / 字典 dict', group: '③ 常用函数', color: '#8E44AD' },
    { key: 'py-math', label: '数学 math', group: '③ 常用函数', color: '#D35400' },
    { key: 'py-turtle', label: '海龟绘图 turtle', group: '③ 常用函数', color: '#27AE60' },
    { key: 'py-tkinter', label: '图形界面 tkinter', group: '③ 常用函数', color: '#C0392B' },
    { key: 'py-pgzero', label: '游戏 Pygame Zero', group: '③ 常用函数', color: '#2C3E50' },
    { key: 'py-file', label: '文件操作', group: '③ 常用函数', color: '#7F8C8D' },
    { key: 'py-date', label: '日期时间', group: '③ 常用函数', color: '#F39C12' },
    { key: 'py-sys', label: '系统与路径', group: '③ 常用函数', color: '#34495E' },
];

// ========== 练习主页 ==========
let loggedEmptyProgress = false;
class QwertyHandler extends Handler {
    // 注意：没有 @param 装饰器的方法，框架传进来的第一个参数并不是 domainId（而是 args 对象），
    // 因此这里不能用形参，统一从 this.domain 取当前域。
    async get() {
        const domainId = this.domain._id;
        const progressAll = await QwertyModel.getAll(domainId, this.user._id);
        if (!progressAll.length && !loggedEmptyProgress) {
            // 只打一次，便于排查「库里有记录但页面读不到」这类问题
            loggedEmptyProgress = true;
            logger.info(`progress empty for domainId=${domainId} uid=${this.user._id}`);
        }
        const progress: Record<string, any> = {};
        for (const p of progressAll) {
            progress[p.dict] = {
                pos: p.pos,
                totalKey: p.totalKey,
                totalWrong: p.totalWrong,
                bestCpm: p.bestCpm,
                bestAcc: p.bestAcc,
                finished: p.finished,
            };
        }
        this.response.template = 'qwerty.html';
        this.response.body = { dicts: DICTS, progress };
    }
}

// ========== 词库数据 ==========
class QwertyDataHandler extends Handler {
    @param('key', Types.String)
    async get(domainId: string, key: string) {
        const words = DICTIONARIES[key];
        if (!words) throw new NotFoundError(key);
        this.response.body = { words };
    }
}

// ========== 保存进度 ==========
class QwertyProgressHandler extends Handler {
    @param('dict', Types.String)
    async post(domainId: string, dict: string) {
        if (!DICTS.some((d) => d.key === dict)) throw new ValidationError('dict', '', '不存在的词库');
        const b = this.request.body || {};
        const num = (v: any) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : 0);
        await QwertyModel.save(domainId, this.user._id, dict, {
            pos: num(b.pos),
            totalKey: num(b.totalKey),
            totalWrong: num(b.totalWrong),
            bestCpm: num(b.bestCpm),
            bestAcc: num(b.bestAcc),
            finished: b.finished === true || b.finished === 'true',
        });
        this.response.body = { ok: true };
    }
}

// ========== 重置进度 ==========
class QwertyResetHandler extends Handler {
    @param('dict', Types.String)
    async post(domainId: string, dict: string) {
        if (!DICTS.some((d) => d.key === dict)) throw new ValidationError('dict', '', '不存在的词库');
        await QwertyModel.reset(domainId, this.user._id, dict);
        this.response.body = { ok: true };
    }
}

// ========== 排行榜 ==========
class QwertyRankHandler extends Handler {
    async get() {
        const domainId = this.domain._id;
        const list = await QwertyModel.rank(20);
        const uids = list.map((x) => x._id);
        const udict = await UserModel.getList(domainId, uids);
        const rows = list.map((x, i) => ({
            rank: i + 1,
            uname: udict[x._id]?.uname || `#${x._id}`,
            mastered: x.totalMastered || 0,
            bestCpm: x.bestCpm || 0,
            acc: (x.totalKey || 0) > 0
                ? Math.max(0, Math.min(100, Math.round((1 - (x.totalWrong || 0) / x.totalKey) * 100)))
                : 100,
        }));
        this.response.template = 'qwerty_rank.html';
        this.response.body = { rows };
    }
}

export async function apply(ctx: Context) {
    ctx.Route('qwerty', '/qwerty', QwertyHandler, PRIV.PRIV_USER_PROFILE);
    ctx.Route('qwerty_data', '/qwerty/data/:key', QwertyDataHandler);
    ctx.Route('qwerty_progress', '/qwerty/progress', QwertyProgressHandler, PRIV.PRIV_USER_PROFILE);
    ctx.Route('qwerty_reset', '/qwerty/reset', QwertyResetHandler, PRIV.PRIV_USER_PROFILE);
    ctx.Route('qwerty_rank', '/qwerty/rank', QwertyRankHandler);

    // 顶部菜单已瘦身：不再往 Nav 注入「打字练习」，改为在「编程学习导航」页里放入口

    ctx.i18n.load('zh', {
        qwerty: '打字练习',
        qwerty_rank: '练习排行榜',
    });

    await db.ensureIndexes(
        QwertyModel.collProgress,
        { key: { domainId: 1, uid: 1, dict: 1 }, name: 'uniq_progress', unique: true },
    );
    logger.info('qwerty-learner addon initialized');
}