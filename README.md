# 打字练习

> qwerty 1.2.0 · HydroOJ 插件

打字练习（OpenBPJudge 自带）。已二次开发：词库扩到三阶段 16 套共 637 条（语法阶段 / 算法阶段 / 常用函数），算法部分改为真实 C++ 代码（`binary_search` 这类），另加 tkinter、Pygame Zero 的实操词。

## 演示视频

> [观看中文配音介绍视频](https://github.com/robinchen12/hydro-addon-qwerty/releases/tag/video)（1280×720，约 1 分钟）

## 功能

- 打字练习（OpenBPJudge 自带）
- 已二次开发：词库扩到三阶段 16 套共 637 条（语法阶段 / 算法阶段 / 常用函数），算法部分改为真实 C++ 代码（`binary_search` 这类），另加 tkinter、Pygame Zero 的实操词

## 路由

`/qwerty`、`/qwerty/rank`

## 安装

```bash
# 1. 放进 Hydro 的 addons 目录
git clone https://github.com/robinchen12/hydro-addon-qwerty.git /root/.hydro/addons/qwerty

# 2. 登记到 /root/.hydro/addon.json 的 addons 数组
#    形如 "/root/.hydro/addons/qwerty"

# 3. 重启
pm2 restart hydrooj
```

## 配置

安装后在「控制面板 → 系统设置」中搜索 `qwerty` 对应的配置项。部分插件需要先安装同站点的其他插件（如宠物/课程依赖硬币系统），请按「功能」一节说明准备。

## 兼容

- HydroOJ 5.x Community
- Node.js 18+

## License

MIT，详见 [LICENSE](./LICENSE)

## 致谢

本项目基于 OpenBPJudge 二次开发，原作品版权归原作者所有。
