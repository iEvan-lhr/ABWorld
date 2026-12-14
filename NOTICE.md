# 授权范围

ABWorld 项目作者拥有权利的程序源码使用 GNU Affero General Public License 第 3 版，标识为 AGPL-3.0-only。完整条款见 LICENSE。修改版部署为网络服务时，应按第 13 条向与其远程交互的用户提供该版本的对应源码。

玩家上传或生成的作品、存档和订阅凭据不在本项目的代码授权范围内。作品指纹登记定义的是本游戏的发行规则。

第三方依赖、模型及素材依各自许可使用。Three.js 和 fflate 的授权文本随源码包提供。地图、纹理、角色等资源应按其来源核对授权后分发。

## 洛阳玩家头模

洛阳的 TypeScript 角色系统借鉴了 MakeHuman Team 与 wassname 在 `makehuman-js` 中实现的基础网格加权变形。参考版本为 `26e99dceb402e97fe75242d0383d4c26d63d76b4` 的 `src/js/human/targets.js`。本项目的稀疏位移实现、烘焙器、衣装和网络协议由 ABWorld 维护。[上游源码](https://github.com/makehuman-js/makehuman-js/blob/26e99dceb402e97fe75242d0383d4c26d63d76b4/src/js/human/targets.js)

玩家头模采用 MakeHuman HM08 基模及其核心 `.target` 文件，采用的上游提交为 `a8bc2d54ff0ac92e78ff71431b1023eda42bf482`。原始素材注明 Data Collection AB、Joel Palmius、Jonas Hauquier 以及原始目标作者。基模和这些目标采用 CC0 1.0。[素材版本](https://github.com/makehumancommunity/makehuman/tree/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/data) · [随附许可](docs/licenses/MakeHuman-CC0.md)

皮肤和眉毛贴图来自 MakeHuman Community 以 CC0 分发的 `makehuman_system_assets`。本项目根据头颈 UV 提取、混合肤质并裁剪眉毛遮罩。所用原文件如下。[官方素材清单](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html)

- `skins/young_asian_female/young_lightskinned_female_diffuse3.png`
- `skins/middleage_asian_male/middleage_lightskinned_male_diffuse2.png`
- `eyebrows/eyebrow001/eyebrow001.png`
