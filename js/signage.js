'use strict';
/* 3D 实体中文楼牌与校门匾额纹理图集（Canvas 动态生成高精中文，零外部依赖）
   对照实拍图还原：南宁数字科技学院校门金字、图书馆金字+红色LED屏、竖排铜褐楼名牌、吉海景石、校园宣传栏 */
window.XSH = window.XSH || {};

window.XSH.createSignage = function (gl) {
  const SW = 1024;
  const SH = 7168;
  const cv = document.createElement('canvas');
  cv.width = SW;
  cv.height = SH;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, SW, SH);

  // 图集槽位定义（归一化 UV）
  const slots = {};
  function reg(id, x, y, w, h, drawFn) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    drawFn(ctx, x, y, w, h);
    ctx.restore();
    slots[id] = [x / SW, y / SH, (x + w) / SW, (y + h) / SH];
  }

  // 通用绘制：石雕回字纹底 + 立体烫金校名（1:1 还原新旧校门实拍）
  function drawGateFrieze(c, x, y, w, h, text, fontSize) {
    // 暖灰干挂石材底色
    const g = c.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, '#cfc5b4');
    g.addColorStop(0.5, '#c2b7a3');
    g.addColorStop(1, '#aea28d');
    c.fillStyle = g;
    c.fillRect(x, y, w, h);

    // 上下石材压线阴影
    c.fillStyle = 'rgba(72, 62, 48, 0.34)';
    c.fillRect(x, y, w, 6);
    c.fillRect(x, y + h - 6, w, 6);
    c.fillStyle = 'rgba(255, 250, 238, 0.35)';
    c.fillRect(x, y + 6, w, 3);

    // 连续石雕回字纹（Meander / Hui-pattern 浅浮雕）
    const padY = Math.max(10, Math.round(h * 0.14));
    const cellH = h - padY * 2;
    const cellW = Math.round(cellH * 1.15);
    const count = Math.max(6, Math.floor((w - 24) / cellW));
    const startX = x + (w - count * cellW) * 0.5;
    c.save();
    c.lineCap = 'square';
    c.lineJoin = 'miter';
    for (let i = 0; i < count; i++) {
      const cx = startX + i * cellW;
      const cy = y + padY;
      const m = Math.max(4, Math.round(cellH * 0.12));
      const bw = cellW - m * 1.1;
      const bh = cellH;
      // 暗部刻槽 + 亮部浮雕棱
      for (const pass of [
        { ox: 1.5, oy: 1.5, col: 'rgba(92, 82, 66, 0.42)', lw: Math.max(3, Math.round(cellH * 0.095)) },
        { ox: 0, oy: 0, col: 'rgba(232, 224, 206, 0.48)', lw: Math.max(2, Math.round(cellH * 0.065)) }
      ]) {
        c.strokeStyle = pass.col;
        c.lineWidth = pass.lw;
        c.beginPath();
        c.moveTo(cx + pass.ox, cy + bh * 0.88 + pass.oy);
        c.lineTo(cx + pass.ox, cy + bh * 0.12 + pass.oy);
        c.lineTo(cx + bw + pass.ox, cy + bh * 0.12 + pass.oy);
        c.lineTo(cx + bw + pass.ox, cy + bh * 0.88 + pass.oy);
        c.lineTo(cx + bw * 0.28 + pass.ox, cy + bh * 0.88 + pass.oy);
        c.lineTo(cx + bw * 0.28 + pass.ox, cy + bh * 0.36 + pass.oy);
        c.lineTo(cx + bw * 0.74 + pass.ox, cy + bh * 0.36 + pass.oy);
        c.lineTo(cx + bw * 0.74 + pass.ox, cy + bh * 0.64 + pass.oy);
        c.lineTo(cx + bw * 0.50 + pass.ox, cy + bh * 0.64 + pass.oy);
        c.stroke();
      }
    }
    c.restore();

    // 立体烫金书法大字（逐字精确居中排布在安全区 10%~90% 内，确保「南宁数字科技学院」8 字完整醒目、绝不裁切！）
    const chars = Array.from(text.replace(/\s+/g, ''));
    const padX = w * 0.11;
    const spanW = w - padX * 2;
    const maxFs = Math.min(fontSize, Math.floor((spanW / Math.max(1, chars.length)) * 0.82), Math.floor(h * 0.62));
    c.font = 'bold ' + maxFs + 'px "KaiTi", "STKaiti", "FangSong", "SimSun", "Microsoft YaHei", serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const goldG = c.createLinearGradient(x, y + h * 0.18, x, y + h * 0.84);
    goldG.addColorStop(0, '#fff7c2');
    goldG.addColorStop(0.35, '#f2c84e');
    goldG.addColorStop(0.70, '#cc9422');
    goldG.addColorStop(1, '#9c6812');
    chars.forEach((ch, idx) => {
      const cx = x + padX + ((idx + 0.5) / chars.length) * spanW;
      const cy = y + h * 0.51;
      c.fillStyle = 'rgba(38, 22, 6, 0.84)';
      c.fillText(ch, cx + 3.2, cy + 4.0);
      c.strokeStyle = '#5c3c0c';
      c.lineWidth = Math.max(2.5, maxFs * 0.055);
      c.strokeText(ch, cx, cy);
      c.fillStyle = goldG;
      c.fillText(ch, cx, cy);
    });
  }

  // 1. 一号校门（新校门）主横匾：石雕回字纹 + 完整立体金字「南宁数字科技学院」
  reg('gate_main', 0, 0, 1024, 144, (c, x, y, w, h) => {
    drawGateFrieze(c, x, y, w, h, '南宁数字科技学院', 82);
  });

  // 2. 图书馆金字横匾（实拍 #31/#32）
  reg('lib_top', 0, 152, 640, 112, (c, x, y, w, h) => {
    c.fillStyle = '#d9c6a5';
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#b4986d';
    c.lineWidth = 4;
    c.strokeRect(x + 4, y + 4, w - 8, h - 8);
    c.font = 'bold 64px "KaiTi", "STKaiti", "SimSun", serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#5c3f18';
    c.fillText('圖  書  館', x + w / 2 + 3, y + h / 2 + 3);
    c.fillStyle = '#c89b3c';
    c.fillText('圖  書  館', x + w / 2, y + h / 2);
  });

  // 3. 图书馆红色 LED 迎新电子屏（实拍 #32：向数科出发 建卓越大学）
  reg('lib_led', 0, 272, 640, 88, (c, x, y, w, h) => {
    c.fillStyle = '#240808';
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#6e1a1a';
    c.lineWidth = 4;
    c.strokeRect(x + 3, y + 3, w - 6, h - 6);
    c.font = 'bold 42px "Microsoft YaHei", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.shadowColor = '#ff3b30';
    c.shadowBlur = 12;
    c.fillStyle = '#ff6b57';
    c.fillText('向数科出发  建卓越大学', x + w / 2, y + h / 2);
  });

  // 4. 校园景石：吉海（实拍 #44 灰岩红字）
  reg('stone_jihai', 656, 152, 368, 140, (c, x, y, w, h) => {
    const g = c.createRadialGradient(x + w * 0.45, y + h * 0.4, 20, x + w * 0.5, y + h * 0.5, w * 0.65);
    g.addColorStop(0, '#c8c6be');
    g.addColorStop(1, '#8c8a82');
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    c.font = 'bold 92px "KaiTi", "STKaiti", "FangSong", serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#8b1616';
    c.fillText('吉 海', x + w / 2 + 3, y + h / 2 + 4);
    c.fillStyle = '#d92828';
    c.fillText('吉 海', x + w / 2, y + h / 2);
  });

  // 4b. 一号食堂正门红底立体金字横匾（1:1 还原用户实拍一食堂照片！）
  reg('canteen1_sign', 656, 298, 368, 66, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, '#cc1f28');
    g.addColorStop(0.55, '#b0161e');
    g.addColorStop(1, '#8c1016');
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#f5d27a';
    c.lineWidth = 3;
    c.strokeRect(x + 3, y + 3, w - 6, h - 6);
    c.font = 'bold 42px "KaiTi", "STKaiti", "SimHei", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = 'rgba(60, 12, 8, 0.72)';
    c.fillText('一   食   堂', x + w / 2 + 2.5, y + h / 2 + 2.5);
    c.fillStyle = '#ffe694';
    c.fillText('一   食   堂', x + w / 2, y + h / 2);
  });

  // 5. 校园宣传栏海报（实拍 #46/#67）
  reg('board_poster', 0, 372, 380, 240, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, '#123a6d');
    g.addColorStop(0.55, '#1d5fa3');
    g.addColorStop(1, '#2a80b9');
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    c.fillStyle = 'rgba(255,215,100,0.16)';
    c.beginPath();
    c.arc(x + w * 0.85, y + h * 0.25, 72, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.45)';
    c.lineWidth = 4;
    c.strokeRect(x + 10, y + 10, w - 20, h - 20);
    c.fillStyle = '#ffe588';
    c.font = 'bold 26px "Microsoft YaHei", sans-serif';
    c.textAlign = 'center';
    c.fillText('南宁数字科技学院', x + w / 2, y + 72);
    c.fillStyle = '#ffffff';
    c.font = 'bold 22px "Microsoft YaHei", sans-serif';
    c.fillText('开创教育无限可能', x + w / 2, y + 132);
    c.fillStyle = '#b4e4ff';
    c.font = '15px "Microsoft YaHei", sans-serif';
    c.fillText('七坡林场生态校园 · 共享电驴 · 青春记忆馆', x + w / 2, y + 186);
  });

  // 5a. 旧校门（二号校门）双侧喜庆红底白字竖幅：向数科出发 / 建卓越大学（实拍图 1）
  function drawRedBanner(c, x, y, w, h, text) {
    const g = c.createLinearGradient(x, y, x + w, y);
    g.addColorStop(0, '#a3151b');
    g.addColorStop(0.5, '#cc1f26');
    g.addColorStop(1, '#981218');
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    c.strokeStyle = 'rgba(255, 224, 140, 0.72)';
    c.lineWidth = 2;
    c.strokeRect(x + 4, y + 4, w - 8, h - 8);
    const chars = Array.from(text);
    const step = (h - 24) / chars.length;
    c.font = 'bold 34px "SimHei", "Microsoft YaHei", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    chars.forEach((ch, i) => {
      const cy = y + 12 + (i + 0.5) * step;
      c.fillStyle = 'rgba(70, 5, 8, 0.65)';
      c.fillText(ch, x + w / 2 + 1.5, cy + 1.5);
      c.fillStyle = '#ffffff';
      c.fillText(ch, x + w / 2, cy);
    });
  }
  reg('banner_left', 388, 372, 58, 248, (c, x, y, w, h) => drawRedBanner(c, x, y, w, h, '向数科出发'));
  reg('banner_right', 452, 372, 58, 248, (c, x, y, w, h) => drawRedBanner(c, x, y, w, h, '建卓越大学'));

  // 5b. 中轴台阶前白色发光立体标语：开创教育无限可能（实拍 #27/#47）
  reg('slogan_kcyj', 520, 372, 504, 120, (c, x, y, w, h) => {
    c.fillStyle = 'rgba(20, 56, 26, 0.92)';
    c.fillRect(x, y, w, h);
    c.font = 'bold 54px "Microsoft YaHei", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.shadowColor = '#ffffff';
    c.shadowBlur = 10;
    c.fillStyle = '#ffffff';
    c.fillText('开创教育无限可能', x + w / 2, y + h / 2);
  });

  // 5c. 二号校门(旧校门)横匾：同款石雕回字纹 + 完整烫金「南宁数字科技学院」（实拍图 1）
  reg('gate2_top', 520, 498, 420, 62, (c, x, y, w, h) => {
    drawGateFrieze(c, x, y, w, h, '南宁数字科技学院', 36);
  });
  reg('cainiao', 520, 566, 420, 64, (c, x, y, w, h) => {
    c.fillStyle = '#0d6efd';
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#ffffff';
    c.lineWidth = 4;
    c.strokeRect(x + 4, y + 4, w - 8, h - 8);
    c.font = 'bold 30px "Microsoft YaHei", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    c.fillText('菜鸟驿站 · 校园快递服务中心', x + w / 2, y + h / 2);
  });
  reg('gate2_v', 948, 498, 72, 136, (c, x, y, w, h) => {
    c.fillStyle = '#f2f3f5';
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#9aa0a6';
    c.lineWidth = 3;
    c.strokeRect(x + 2, y + 2, w - 4, h - 4);
    const chars = Array.from('南宁数字科技学院');
    const step = (h - 16) / chars.length;
    c.font = 'bold 13px "KaiTi", "STKaiti", "SimSun", serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#1f2328';
    chars.forEach((ch, i) => c.fillText(ch, x + w / 2, y + 10 + (i + 0.5) * step));
  });

  // 6. 竖排建筑转角中文名牌（实拍 #01/#08/#24/#34/#37/#55：暖砂岩底 + 深棕楷/黑竖字）
  const vSigns = [
    ['v_jixing', '吉星'], ['v_jimei', '吉美'], ['v_jixian', '吉贤'], ['v_jizhi', '吉智'],
    ['v_jixin', '吉芯'], ['v_jisi', '吉思'], ['v_c1', '一食堂'], ['v_c2', '二食堂'],
    ['v_c3', '三食堂'], ['v_c4', '四食堂'], ['v_d1', '一岭公寓'], ['v_d2', '二岭四栋'],
    ['v_d3', '三岭四栋'], ['v_d4', '四岭十栋']
  ];
  const vw = 70, vh = 320;
  vSigns.forEach(([id, txt], idx) => {
    const col = idx % 14;
    const ox = col * 73;
    const oy = 640;
    reg(id, ox, oy, vw, vh, (c, x, y, w, h) => {
      c.fillStyle = '#ebe0cb';
      c.fillRect(x, y, w, h);
      c.strokeStyle = '#c8b28e';
      c.lineWidth = 3;
      c.strokeRect(x + 2, y + 2, w - 4, h - 4);
      const chars = Array.from(txt);
      const step = Math.min(76, (h - 32) / chars.length);
      const startY = y + (h - step * chars.length) * 0.5 + step * 0.5;
      c.font = 'bold ' + (chars.length <= 2 ? 52 : 40) + 'px "KaiTi", "STKaiti", "FangSong", "Microsoft YaHei", serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      chars.forEach((ch, ci) => {
        c.fillStyle = 'rgba(40, 28, 16, 0.35)';
        c.fillText(ch, x + w / 2 + 2.0, startY + ci * step + 2.0);
        c.fillStyle = '#241e18';
        c.fillText(ch, x + w / 2, startY + ci * step);
      });
    });
  });

  // 7. 校门外三大标志性超市 & 小吃街发光门头招牌（y=964..1020，零重叠）
  function drawShopSign(c, x, y, w, h, bg0, bg1, border, textCol, text) {
    const g = c.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, bg0);
    g.addColorStop(1, bg1);
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    c.strokeStyle = border;
    c.lineWidth = 3;
    c.strokeRect(x + 3, y + 3, w - 6, h - 6);
    c.font = 'bold 30px "Microsoft YaHei", "SimHei", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = 'rgba(0,0,0,0.35)';
    c.fillText(text, x + w / 2 + 2, y + h / 2 + 2);
    c.fillStyle = textCol;
    c.fillText(text, x + w / 2, y + h / 2);
  }
  reg('shop_baijiahui', 0, 964, 252, 56, (c, x, y, w, h) =>
    drawShopSign(c, x, y, w, h, '#109c5a', '#0a6e3e', '#d8ffe8', '#ffffff', '百佳汇超市'));
  reg('shop_zhaoyiming', 256, 964, 252, 56, (c, x, y, w, h) =>
    drawShopSign(c, x, y, w, h, '#e62222', '#b81014', '#ffe040', '#ffea54', '赵一鸣零食'));
  reg('shop_qiahuo', 512, 964, 252, 56, (c, x, y, w, h) =>
    drawShopSign(c, x, y, w, h, '#ff8c1a', '#d95308', '#fff0a6', '#ffffff', '恰货铺子'));
  reg('snack_street', 768, 964, 252, 56, (c, x, y, w, h) =>
    drawShopSign(c, x, y, w, h, '#b8141c', '#7a0a10', '#ffd866', '#ffe88a', '相思湖小吃街'));

  // 8. 相思湖小吃街 15 家实景店铺与夜市摊位高精发光中文招牌（y=1032..1900，2列504x92 超清晰！）
  function drawSnackSign(c, x, y, w, h, bg0, bg1, border, textCol, title, sub) {
    const g = c.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, bg0);
    g.addColorStop(1, bg1);
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    c.strokeStyle = border;
    c.lineWidth = 4;
    c.strokeRect(x + 4, y + 4, w - 8, h - 8);
    // 两侧装饰菱形点
    c.fillStyle = border;
    for (const sx of [x + 22, x + w - 22]) {
      c.beginPath();
      c.arc(sx, y + h * 0.5, 5, 0, Math.PI * 2);
      c.fill();
    }
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const titleY = sub ? (y + h * 0.42) : (y + h * 0.50);
    const fSize = title.length >= 7 ? 34 : (title.length >= 6 ? 38 : 42);
    c.font = 'bold ' + fSize + 'px "Microsoft YaHei", "SimHei", sans-serif';
    c.fillStyle = 'rgba(0,0,0,0.38)';
    c.fillText(title, x + w / 2 + 2.5, titleY + 2.5);
    c.fillStyle = textCol;
    c.fillText(title, x + w / 2, titleY);
    if (sub) {
      c.font = 'bold 17px "Microsoft YaHei", sans-serif';
      c.fillStyle = border;
      c.fillText(sub, x + w / 2, y + h * 0.79);
    }
  }
  const snackSigns = [
    ['sn_mixue',    '#e61722', '#b80c16', '#ffffff', '#ffffff', '蜜雪冰城', '冰淇淋与茶 · 甜蜜来袭'],
    ['sn_chapubu',  '#127c5c', '#094f3a', '#d4ffea', '#ffffff', '茶瀑布', '鲜果茶 · 手作奶茶'],
    ['sn_aishang',  '#e24a12', '#a82208', '#ffe37a', '#fff6c2', '爱尚炒螺蛳粉', '柳州干捞 · 秘制炒螺蛳粉'],
    ['sn_biaoji',   '#8f1d18', '#590d0a', '#f2cf78', '#ffe9a6', '标记螺蛳粉', '老字号原汤螺蛳粉'],
    ['sn_sishu',    '#d4261c', '#98140e', '#ffe052', '#ffffff', '四叔螺蛳粉', '地道螺蛳粉 · 炸蛋鸭脚'],
    ['sn_xianlu',   '#7a2810', '#4a1406', '#f7c86c', '#ffe8a8', '鲜卤百味', '现卤现拌 · 鸭脖鸭掌'],
    ['sn_yangsao',  '#fff5e0', '#eedcb8', '#c86e1c', '#5c2c0a', '楊嫂豆花', '现磨嫩豆花 · 赵一鸣门口'],
    ['sn_zhongji',  '#147888', '#0b4e5a', '#b6f6ff', '#ffffff', '钟记冷粉饭', '招牌冷粉 · 经济快餐'],
    ['sn_leiji',    '#a8161a', '#6e0a0e', '#ffd452', '#ffea80', '雷记烧鸭', '广式脆皮烧鸭饭 · 叉烧'],
    ['sn_yulin',    '#c4261e', '#86120c', '#ffe292', '#fff7d4', '玉林风味水饺', '手工现包 · 云吞水饺'],
    ['sn_luyan',    '#1c66c4', '#0f418a', '#ffe66d', '#ffffff', '陆艳的小卖部', '零食饮料 · 校园便利'],
    ['sn_cenhaiyuan','#d44c88', '#98265c', '#ffd6ea', '#fff7fb', '岑海圆的糖水铺', '广式糖水 · 龟苓膏芋圆'],
    ['sn_ll',       '#3a3f9c', '#212566', '#9ae8ff', '#fff07c', 'll的杂货铺', '百货好物 · 宝藏小店'],
    ['sn_jitui',    '#d9480f', '#9c2806', '#ffe066', '#fff6cc', '香酥大鸡腿·鸭腿', '现炸脆皮鸡腿 · 卤鸭腿'],
    ['sn_chaofen',  '#e05a0c', '#a33204', '#ffdf78', '#ffffff', '现炒粉·铁板炒饭', '猛火炒粉 · 扬州炒饭']
  ];
  snackSigns.forEach(([id, bg0, bg1, bd, tc, title, sub], idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    reg(id, col * 512 + 4, 1032 + row * 100, 504, 92, (c, x, y, w, h) =>
      drawSnackSign(c, x, y, w, h, bg0, bg1, bd, tc, title, sub));
  });

  // 9. 综合楼(吉美)前方实景科学艺术彩绘文化墙（1:1 复刻实拍图：天蓝底+明黄底边+红色大π与圆周率环+金色维特鲁威人+DNA双螺旋+多彩校园艺术壁画！）
  reg('mural_jimei_a', 4, 1840, 504, 200, (c, x, y, w, h) => {
    // 天蓝壁画底色 + 底部明黄踢脚带
    const bg = c.createLinearGradient(x, y, x, y + h);
    bg.addColorStop(0, '#5ec6f2');
    bg.addColorStop(0.84, '#4eb4e6');
    bg.addColorStop(1, '#46a8dc');
    c.fillStyle = bg;
    c.fillRect(x, y, w, h);
    const footH = 22;
    c.fillStyle = '#f4d03f';
    c.fillRect(x, y + h - footH, w, footH);
    c.fillStyle = '#d4ac0d';
    c.fillRect(x, y + h - footH, w, 3);
    // 分幅深色画框线条
    c.strokeStyle = '#1f3b52';
    c.lineWidth = 3;
    c.strokeRect(x + 6, y + 6, w - 12, h - footH - 10);
    c.beginPath();
    c.moveTo(x + 158, y + 6); c.lineTo(x + 158, y + h - footH - 4);
    c.moveTo(x + 318, y + 6); c.lineTo(x + 318, y + h - footH - 4);
    c.stroke();

    // 左幅：红白 DNA 双螺旋 + 白色科技脉搏折线
    c.save();
    c.strokeStyle = 'rgba(255,255,255,0.68)';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x + 14, y + 110); c.lineTo(x + 42, y + 110); c.lineTo(x + 52, y + 78);
    c.lineTo(x + 64, y + 132); c.lineTo(x + 76, y + 98); c.lineTo(x + 148, y + 98);
    c.stroke();
    for (let k = 0; k < 10; k++) {
      const yy = y + 24 + k * 14;
      const off = Math.sin(k * 0.72) * 28;
      c.strokeStyle = '#ffffff';
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(x + 84 - off, yy); c.lineTo(x + 84 + off, yy);
      c.stroke();
    }
    c.lineWidth = 5;
    for (const sgn of [-1, 1]) {
      c.strokeStyle = sgn < 0 ? '#d94826' : '#f27830';
      c.beginPath();
      for (let k = 0; k <= 24; k++) {
        const t = k / 24;
        const yy = y + 20 + t * 142;
        const xx = x + 84 + Math.sin(t * Math.PI * 2.6) * 28 * sgn;
        if (k === 0) c.moveTo(xx, yy); else c.lineTo(xx, yy);
      }
      c.stroke();
    }
    c.restore();

    // 中幅：金色维特鲁威人（圆与方框内的人体剪影，精准还原实拍中段！）
    const vcx = x + 238, vcy = y + 92;
    c.save();
    c.strokeStyle = '#20415c';
    c.lineWidth = 2.6;
    c.beginPath(); c.arc(vcx, vcy, 62, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = '#b7950b';
    c.lineWidth = 2.4;
    c.strokeRect(vcx - 50, vcy - 50, 100, 100);
    // 淡金色维特鲁威人体剪影
    c.fillStyle = '#e8d97c';
    c.strokeStyle = '#6c5b1e';
    c.lineWidth = 1.6;
    c.beginPath(); c.arc(vcx, vcy - 34, 9, 0, Math.PI * 2); c.fill(); c.stroke();
    c.fillRect(vcx - 8, vcy - 24, 16, 36);
    c.lineWidth = 6;
    c.lineCap = 'round';
    c.strokeStyle = '#e8d97c';
    // 双臂伸展（水平+斜上）
    c.beginPath(); c.moveTo(vcx - 46, vcy - 22); c.lineTo(vcx + 46, vcy - 22); c.stroke();
    c.beginPath(); c.moveTo(vcx - 42, vcy - 36); c.lineTo(vcx, vcy - 18); c.lineTo(vcx + 42, vcy - 36); c.stroke();
    // 双腿站立与分开
    c.beginPath(); c.moveTo(vcx - 5, vcy + 10); c.lineTo(vcx - 8, vcy + 48); c.moveTo(vcx + 5, vcy + 10); c.lineTo(vcx + 8, vcy + 48); c.stroke();
    c.beginPath(); c.moveTo(vcx - 4, vcy + 10); c.lineTo(vcx - 24, vcy + 45); c.moveTo(vcx + 4, vcy + 10); c.lineTo(vcx + 24, vcy + 45); c.stroke();
    c.restore();

    // 右幅：大号红橙色 π + 环绕圆周率数字 3.14159265358979...（实拍图最吸睛招牌！）
    const pcx = x + 412, pcy = y + 92;
    c.save();
    c.strokeStyle = '#1b3d57';
    c.lineWidth = 2.6;
    c.beginPath(); c.arc(pcx, pcy, 68, 0, Math.PI * 2); c.stroke();
    // 环绕圆周率数字
    const piStr = '3.141592653589793238462643383279...';
    c.font = 'bold 13px "Consolas", "Microsoft YaHei", monospace';
    c.fillStyle = '#a82210';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let i = 0; i < piStr.length; i++) {
      const ang = -Math.PI * 0.72 + (i / piStr.length) * Math.PI * 2.0;
      const rx = pcx + Math.cos(ang) * 56;
      const ry = pcy + Math.sin(ang) * 56;
      c.save();
      c.translate(rx, ry);
      c.rotate(ang + Math.PI * 0.5);
      c.fillText(piStr[i], 0, 0);
      c.restore();
    }
    // 居中粗体橘红立体 π
    c.font = 'bold 96px Georgia, "Times New Roman", serif';
    c.fillStyle = '#1d1d1d';
    c.fillText('π', pcx + 3, pcy + 6);
    c.strokeStyle = '#24140c';
    c.lineWidth = 4;
    c.strokeText('π', pcx, pcy + 3);
    c.fillStyle = '#e05822';
    c.fillText('π', pcx, pcy + 3);
    c.restore();
  });

  // 文化墙第二幅衔接壁画（缤纷艺术创意区：航天科技/城市剪影/彩色几何浪潮/青春校园涂鸦 + 同款明黄底边）
  reg('mural_jimei_b', 516, 1840, 504, 200, (c, x, y, w, h) => {
    const bg = c.createLinearGradient(x, y, x + w, y + h);
    bg.addColorStop(0, '#5ec6f2');
    bg.addColorStop(0.5, '#72c2e8');
    bg.addColorStop(1, '#f7b267');
    c.fillStyle = bg;
    c.fillRect(x, y, w, h);
    const footH = 22;
    c.fillStyle = '#f4d03f';
    c.fillRect(x, y + h - footH, w, footH);
    c.fillStyle = '#d4ac0d';
    c.fillRect(x, y + h - footH, w, 3);
    // 彩色波浪装饰与多幅校园艺术分区
    c.fillStyle = '#e85d3f';
    c.beginPath(); c.arc(x + 86, y + 92, 54, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#ffe599';
    c.beginPath(); c.arc(x + 86, y + 92, 34, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#ffffff';
    c.lineWidth = 4;
    c.beginPath(); c.ellipse(x + 86, y + 92, 68, 22, -0.35, 0, Math.PI * 2); c.stroke();
    // 中段彩色山峦+书本+几何涂鸦
    c.fillStyle = '#2471a3';
    c.beginPath();
    c.moveTo(x + 172, y + h - footH); c.lineTo(x + 235, y + 48); c.lineTo(x + 298, y + h - footH);
    c.closePath(); c.fill();
    c.fillStyle = '#f39c12';
    c.beginPath();
    c.moveTo(x + 235, y + h - footH); c.lineTo(x + 306, y + 66); c.lineTo(x + 372, y + h - footH);
    c.closePath(); c.fill();
    c.fillStyle = '#e74c3c';
    c.fillRect(x + 206, y + 114, 48, 34);
    c.fillStyle = '#ffffff';
    c.fillRect(x + 212, y + 120, 36, 22);
    // 右段数学科技公式与原子轨线
    const acx = x + 422, acy = y + 92;
    c.strokeStyle = '#1b4f72';
    c.lineWidth = 3;
    for (let k = 0; k < 3; k++) {
      c.beginPath(); c.ellipse(acx, acy, 54, 20, k * 1.047, 0, Math.PI * 2); c.stroke();
    }
    c.fillStyle = '#d35400';
    c.beginPath(); c.arc(acx, acy, 12, 0, Math.PI * 2); c.fill();
    c.font = 'bold 20px "Microsoft YaHei", sans-serif';
    c.fillStyle = '#1a3c5a';
    c.textAlign = 'center';
    c.fillText('E = mc²   ∑   ∞', x + 265, y + 36);
    c.strokeStyle = '#1f3b52';
    c.lineWidth = 3;
    c.strokeRect(x + 6, y + 6, w - 12, h - footH - 10);
  });

  // 10. 图书馆后门左右双星门店招牌：左侧「瑞幸咖啡 luckin coffee」+ 右侧「甜品蛋糕店」
  reg('lib_luckin', 4, 2056, 504, 112, (c, x, y, w, h) => {
    const bg = c.createLinearGradient(x, y, x + w, y + h);
    bg.addColorStop(0, '#002266');
    bg.addColorStop(0.5, '#072f82');
    bg.addColorStop(1, '#001b52');
    c.fillStyle = bg;
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#8ec5ff';
    c.lineWidth = 3;
    c.strokeRect(x + 6, y + 6, w - 12, h - 12);
    // 左侧标志性白色小鹿圆形徽章
    const lcx = x + 66, lcy = y + h * 0.5;
    c.fillStyle = '#ffffff';
    c.beginPath(); c.arc(lcx, lcy, 34, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#002266';
    c.beginPath(); c.arc(lcx, lcy, 29, 0, Math.PI * 2); c.fill();
    // 简约白鹿剪影（鹿首 + 双鹿角）
    c.strokeStyle = '#ffffff';
    c.fillStyle = '#ffffff';
    c.lineWidth = 3.2;
    c.lineCap = 'round';
    c.beginPath();
    c.ellipse(lcx, lcy + 7, 10, 12, 0, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.moveTo(lcx - 5, lcy - 3); c.lineTo(lcx - 14, lcy - 18); c.moveTo(lcx - 10, lcy - 11); c.lineTo(lcx - 4, lcy - 18);
    c.moveTo(lcx + 5, lcy - 3); c.lineTo(lcx + 14, lcy - 18); c.moveTo(lcx + 10, lcy - 11); c.lineTo(lcx + 4, lcy - 18);
    c.stroke();
    // 品牌中英文招牌
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    c.font = 'bold 44px "Microsoft YaHei", "PingFang SC", sans-serif';
    c.fillText('瑞幸咖啡', x + 286, y + h * 0.40);
    c.fillStyle = '#cfe4ff';
    c.font = 'bold 21px "Segoe UI", Arial, sans-serif';
    c.fillText('luckin coffee · 图书馆后门店', x + 286, y + h * 0.77);
  });

  reg('lib_bakery', 516, 2056, 504, 112, (c, x, y, w, h) => {
    const bg = c.createLinearGradient(x, y, x, y + h);
    bg.addColorStop(0, '#fff4ec');
    bg.addColorStop(1, '#f8dce4');
    c.fillStyle = bg;
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#d95b7a';
    c.lineWidth = 4;
    c.strokeRect(x + 6, y + 6, w - 12, h - 12);
    c.strokeStyle = '#f2b56b';
    c.lineWidth = 2;
    c.strokeRect(x + 12, y + 12, w - 24, h - 24);
    // 左侧精致草莓奶油小蛋糕图标
    const ccx = x + 66, ccy = y + h * 0.54;
    c.fillStyle = '#f7c59f';
    c.fillRect(ccx - 22, ccy - 4, 44, 24);
    c.fillStyle = '#ffffff';
    c.fillRect(ccx - 24, ccy - 12, 48, 12);
    c.fillStyle = '#e84a6f';
    c.beginPath(); c.arc(ccx, ccy - 16, 8, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#38a169';
    c.beginPath(); c.ellipse(ccx + 8, ccy - 20, 6, 3, -0.4, 0, Math.PI * 2); c.fill();
    // 甜品蛋糕店招牌文字
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#9c2548';
    c.font = 'bold 42px "Microsoft YaHei", "PingFang SC", sans-serif';
    c.fillText('甜品蛋糕店', x + 288, y + h * 0.40);
    c.fillStyle = '#b5563c';
    c.font = 'bold 19px "Microsoft YaHei", sans-serif';
    c.fillText('手作奶油蛋糕 · 鲜烤甜点下午茶', x + 288, y + h * 0.77);
  });

  // 10. 四岭十栋 4F 实景椭圆门牌（1:1 还原实拍深棕底+细银白边+粗体白色衬线字）
  function drawOvalDormPlaque(c, x, y, w, h, label, fontSize) {
    const cx = x + w * 0.5, cy = y + h * 0.5;
    const rx = w * 0.46, ry = h * 0.43;
    // 外层深色阴影轮廓
    c.save();
    c.beginPath();
    c.ellipse(cx, cy, rx + 3, ry + 3, 0, 0, Math.PI * 2);
    c.fillStyle = '#140e0b';
    c.fill();
    // 深棕微光泽椭圆底
    const g = c.createRadialGradient(cx - rx * 0.2, cy - ry * 0.25, 4, cx, cy, rx * 1.15);
    g.addColorStop(0, '#36261f');
    g.addColorStop(0.55, '#241813');
    g.addColorStop(1, '#170f0c');
    c.beginPath();
    c.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    c.fillStyle = g;
    c.fill();
    // 细银白/浅灰椭圆边框（实拍同款）
    c.beginPath();
    c.ellipse(cx, cy, rx - 3, ry - 3, 0, 0, Math.PI * 2);
    c.strokeStyle = '#c8c4c0';
    c.lineWidth = Math.max(2.6, h * 0.032);
    c.stroke();
    // 粗体白色衬线门牌号
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = 'bold ' + fontSize + 'px "Georgia", "Times New Roman", "SimSun", serif';
    c.fillStyle = 'rgba(0, 0, 0, 0.45)';
    c.fillText(label, cx + 1.5, cy + 2.0);
    c.fillStyle = '#ebe8e3';
    c.fillText(label, cx, cy + 1);
    c.restore();
  }

  reg('dorm_416', 0, 2176, 188, 112, (c, x, y, w, h) => drawOvalDormPlaque(c, x, y, w, h, '416', 58));
  reg('dorm_4142', 196, 2176, 272, 112, (c, x, y, w, h) => drawOvalDormPlaque(c, x, y, w, h, '41#-42#', 44));
  reg('dorm_418', 476, 2176, 152, 92, (c, x, y, w, h) => drawOvalDormPlaque(c, x, y, w, h, '418', 46));
  reg('dorm_419', 636, 2176, 152, 92, (c, x, y, w, h) => drawOvalDormPlaque(c, x, y, w, h, '419', 46));
  reg('dorm_421', 796, 2176, 152, 92, (c, x, y, w, h) => drawOvalDormPlaque(c, x, y, w, h, '421', 46));
  reg('dorm_414', 0, 2296, 152, 92, (c, x, y, w, h) => drawOvalDormPlaque(c, x, y, w, h, '414', 46));

  // 绿色应急疏散指示灯（走廊低位绿光）
  reg('dorm_exit_green', 160, 2296, 176, 84, (c, x, y, w, h) => {
    c.fillStyle = '#072a14';
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#38ff8c';
    c.lineWidth = 4;
    c.strokeRect(x + 3, y + 3, w - 6, h - 6);
    c.fillStyle = '#4dff9b';
    c.shadowColor = '#28ff7a';
    c.shadowBlur = 10;
    // 奔跑小人简标
    c.beginPath(); c.arc(x + 38, y + 24, 7, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#4dff9b'; c.lineWidth = 4; c.lineCap = 'round';
    c.beginPath();
    c.moveTo(x + 38, y + 31); c.lineTo(x + 34, y + 50);
    c.moveTo(x + 26, y + 40); c.lineTo(x + 48, y + 36);
    c.moveTo(x + 34, y + 50); c.lineTo(x + 24, y + 66);
    c.moveTo(x + 34, y + 50); c.lineTo(x + 48, y + 64);
    c.stroke();
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = 'bold 24px "Microsoft YaHei", sans-serif';
    c.fillText('安全出口', x + 114, y + h * 0.52);
  });

  // 室外四岭十栋后墙秘密入口牌匾
  reg('dorm_secret_entry', 344, 2296, 336, 96, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, '#182430');
    g.addColorStop(1, '#0e161f');
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#7ee3ff';
    c.lineWidth = 3;
    c.strokeRect(x + 4, y + 4, w - 8, h - 8);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#9ef0ff';
    c.font = 'bold 28px "Microsoft YaHei", sans-serif';
    c.fillText('四岭十栋 · 秘道', x + w * 0.5, y + h * 0.36);
    c.fillStyle = '#ffd97a';
    c.font = 'bold 18px "Microsoft YaHei", sans-serif';
    c.fillText('按 [E] 潜入 4F 走廊', x + w * 0.5, y + h * 0.72);
  });

  // 416 作者窝室内铭牌
  reg('dorm_416_wall', 688, 2296, 328, 112, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, '#2c1e16');
    g.addColorStop(1, '#1a110c');
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#e5b869';
    c.lineWidth = 3.5;
    c.strokeRect(x + 5, y + 5, w - 10, h - 10);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffe59e';
    c.font = 'bold 34px "Microsoft YaHei", sans-serif';
    c.fillText('416 · 作者窝', x + w * 0.5, y + h * 0.38);
    c.fillStyle = '#d4c3a3';
    c.font = '18px "Microsoft YaHei", sans-serif';
    c.fillText('数科院 online 秘密基地', x + w * 0.5, y + h * 0.74);
  });

  // 41#-42# 大房间室内铭牌
  reg('dorm_4142_wall', 0, 2416, 360, 112, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, '#1e2733');
    g.addColorStop(1, '#111820');
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#9ec8ff';
    c.lineWidth = 3.5;
    c.strokeRect(x + 5, y + 5, w - 10, h - 10);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#e6f3ff';
    c.font = 'bold 34px "Georgia", "Microsoft YaHei", serif';
    c.fillText('41# — 42#', x + w * 0.5, y + h * 0.38);
    c.fillStyle = '#9ec4e8';
    c.font = '18px "Microsoft YaHei", sans-serif';
    c.fillText('四岭十栋 4F 大房间', x + w * 0.5, y + h * 0.74);
  });

  // 4F 出口返回室外门牌
  reg('dorm_return_out', 372, 2416, 288, 96, (c, x, y, w, h) => {
    c.fillStyle = '#12261c';
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#5ee89c';
    c.lineWidth = 3;
    c.strokeRect(x + 4, y + 4, w - 8, h - 8);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#9bffc5';
    c.font = 'bold 26px "Microsoft YaHei", sans-serif';
    c.fillText('返回室外 · 四岭十栋后', x + w * 0.5, y + h * 0.38);
    c.fillStyle = '#d4ffe8';
    c.font = '18px "Microsoft YaHei", sans-serif';
    c.fillText('按 [E] 离开 4F 秘道', x + w * 0.5, y + h * 0.72);
  });

  // 12b. 四岭天猫校园超市 & 四岭配电房高压警示牌（利用 y=2416..2560 右侧空闲区）
  reg('tmall_siling', 672, 2416, 348, 72, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, '#e61626');
    g.addColorStop(1, '#b50c18');
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#ffffff';
    c.lineWidth = 3.5;
    c.strokeRect(x + 4, y + 4, w - 8, h - 8);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    c.font = 'bold 30px "Microsoft YaHei", sans-serif';
    c.fillText('天猫校园超市', x + w * 0.5, y + h * 0.40);
    c.fillStyle = '#ffe588';
    c.font = 'bold 14px "Microsoft YaHei", sans-serif';
    c.fillText('TMALL CAMPUS · 四岭会员店 · 零食日百', x + w * 0.5, y + h * 0.78);
  });
  reg('power_room', 672, 2494, 348, 66, (c, x, y, w, h) => {
    c.fillStyle = '#f2be18';
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#181818';
    c.lineWidth = 4;
    c.strokeRect(x + 3, y + 3, w - 6, h - 6);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#141414';
    c.font = 'bold 26px "Microsoft YaHei", sans-serif';
    c.fillText('⚡ 配电房 · 高压危险', x + w * 0.5, y + h * 0.40);
    c.fillStyle = '#b81414';
    c.font = 'bold 14px "Microsoft YaHei", sans-serif';
    c.fillText('非工作人员严禁入内 · 止步', x + w * 0.5, y + h * 0.78);
  });

  // 13. 新校门「吉山」黄蜡石景石（1:1 对照用户实拍图：暖黄褐岩纹理 + 鲜红立体书法「吉 山」）
  reg('stone_jishan', 4, 2568, 360, 140, (c, x, y, w, h) => {
    const g = c.createRadialGradient(x + w * 0.48, y + h * 0.42, 18, x + w * 0.5, y + h * 0.5, w * 0.65);
    g.addColorStop(0, '#c89e48');
    g.addColorStop(0.55, '#a87d32');
    g.addColorStop(1, '#7c5920');
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    // 天然岩石竖向纹路与斑驳质感
    c.fillStyle = 'rgba(65, 42, 12, 0.16)';
    for (let i = 0; i < 18; i++) {
      c.fillRect(x + i * 21 + (i % 3) * 4, y, 7, h);
    }
    c.font = 'bold 88px "KaiTi", "STKaiti", "FangSong", serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#5a0c0c';
    c.fillText('吉   山', x + w * 0.5 + 3, y + h * 0.52 + 4);
    c.strokeStyle = '#7e1212';
    c.lineWidth = 3;
    c.strokeText('吉   山', x + w * 0.5, y + h * 0.52);
    c.fillStyle = '#d81e1e';
    c.fillText('吉   山', x + w * 0.5, y + h * 0.52);
  });

  // 14. 四号食堂顶檐实拍招牌（暖砂岩檐口底 + 深褐黑立体大字「四号食堂」）
  reg('canteen4_sign', 372, 2568, 320, 68, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, '#d8cab4');
    g.addColorStop(1, '#c3b298');
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    c.font = 'bold 46px "SimHei", "Microsoft YaHei", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = 'rgba(20, 14, 10, 0.45)';
    c.fillText('四 号 食 堂', x + w * 0.5 + 2.5, y + h * 0.54 + 2.5);
    c.fillStyle = '#26201a';
    c.fillText('四 号 食 堂', x + w * 0.5, y + h * 0.54);
  });

  // 14b. 一岭天猫校园超市招牌（利用 y=2642..2708 中间空闲区）
  reg('tmall_yiling', 372, 2642, 320, 66, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, '#e61626');
    g.addColorStop(1, '#b50c18');
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#ffffff';
    c.lineWidth = 3.5;
    c.strokeRect(x + 4, y + 4, w - 8, h - 8);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    c.font = 'bold 28px "Microsoft YaHei", sans-serif';
    c.fillText('天猫校园超市', x + w * 0.5, y + h * 0.40);
    c.fillStyle = '#ffe588';
    c.font = 'bold 14px "Microsoft YaHei", sans-serif';
    c.fillText('TMALL CAMPUS · 一岭会员店 · 零食日百', x + w * 0.5, y + h * 0.78);
  });

  // 15. 菜鸟驿站自助取件区 / 寄件窗口招牌
  reg('cainiao_zone', 700, 2568, 320, 66, (c, x, y, w, h) =>
    drawShopSign(c, x, y, w, h, '#0d6efd', '#084cb2', '#b8e0ff', '#ffffff', '自助取件 · A-F货架'));
  reg('cainiao_send', 700, 2642, 320, 66, (c, x, y, w, h) =>
    drawShopSign(c, x, y, w, h, '#f07c14', '#c95808', '#ffe49e', '#ffffff', '寄件服务 · 顺丰/三通一达'));

  // 16. 校园警务室 · 保卫处值班室招牌
  reg('guard_sign', 4, 2716, 360, 72, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, '#0f3c88');
    g.addColorStop(1, '#09265a');
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#d4e8ff';
    c.lineWidth = 3;
    c.strokeRect(x + 4, y + 4, w - 8, h - 8);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    c.font = 'bold 30px "Microsoft YaHei", sans-serif';
    c.fillText('校园警务室 · 保卫处', x + w * 0.5, y + h * 0.42);
    c.fillStyle = '#a8d4ff';
    c.font = 'bold 14px "Microsoft YaHei", sans-serif';
    c.fillText('24小时值班 · 来访登记', x + w * 0.5, y + h * 0.78);
  });

  // 17. 智能快递柜正面格子 + 发光触控屏
  reg('cainiao_locker', 372, 2716, 140, 96, (c, x, y, w, h) => {
    c.fillStyle = '#1864c8';
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#0c3c7e';
    c.lineWidth = 2;
    for (let r = 0; r < 4; r++) {
      for (let col = 0; col < 5; col++) {
        c.fillStyle = (col === 2 && (r === 1 || r === 2)) ? '#0d1b2a' : ((r + col) % 2 === 0 ? '#247ae0' : '#f4b828');
        c.fillRect(x + 4 + col * 26.5, y + 4 + r * 22, 24, 19);
        c.strokeRect(x + 4 + col * 26.5, y + 4 + r * 22, 24, 19);
      }
    }
    // 中间触控屏高光
    c.fillStyle = '#5ee8ff';
    c.fillRect(x + 59, y + 28, 20, 34);
  });

  // 18. 吉美迎宾广场导览牌
  reg('jimei_welcome', 520, 2716, 260, 96, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, '#143c6b');
    g.addColorStop(1, '#0e2848');
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#ffd876';
    c.lineWidth = 3;
    c.strokeRect(x + 4, y + 4, w - 8, h - 8);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffe588';
    c.font = 'bold 22px "Microsoft YaHei", sans-serif';
    c.fillText('吉美综合楼 · 迎宾广场', x + w * 0.5, y + 32);
    c.fillStyle = '#dceeff';
    c.font = '14px "Microsoft YaHei", sans-serif';
    c.fillText('← 菜鸟驿站 / 大停车场   吉美隧道 →', x + w * 0.5, y + 66);
  });

  // 19. 隧道限高 4.5m 提示牌 & 车牌识别屏
  reg('tunnel_limit', 788, 2716, 112, 96, (c, x, y, w, h) => {
    c.fillStyle = '#f2be18';
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#181818';
    c.lineWidth = 5;
    c.strokeRect(x + 4, y + 4, w - 8, h - 8);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#141414';
    c.font = 'bold 24px "Microsoft YaHei", sans-serif';
    c.fillText('限高 4.5m', x + w * 0.5, y + 34);
    c.fillStyle = '#b81414';
    c.font = 'bold 18px "Microsoft YaHei", sans-serif';
    c.fillText('减速慢行', x + w * 0.5, y + 70);
  });
  reg('gate2_barrier', 908, 2716, 112, 96, (c, x, y, w, h) => {
    c.fillStyle = '#124aa8';
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#ffffff';
    c.lineWidth = 3;
    c.strokeRect(x + 4, y + 4, w - 8, h - 8);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    c.font = 'bold 22px "Microsoft YaHei", sans-serif';
    c.fillText('一车一杆', x + w * 0.5, y + 32);
    c.fillStyle = '#ffe566';
    c.font = 'bold 18px "Microsoft YaHei", sans-serif';
    c.fillText('减速慢行', x + w * 0.5, y + 68);
  });

  // 20. 一岭四栋实拍深灰格栅竖排金字标语：「走进校园 / 是为了更好地走向社会」（1:1 复刻实拍图！）
  reg('yiling4_slogan', 4, 2824, 180, 244, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x + w, y);
    g.addColorStop(0, '#23282e');
    g.addColorStop(0.5, '#2f363d');
    g.addColorStop(1, '#20252a');
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    // 竖向金属格栅纹理线条
    c.fillStyle = 'rgba(255,255,255,0.06)';
    for (let sx = x + 6; sx < x + w - 4; sx += 7) {
      c.fillRect(sx, y + 4, 2, h - 8);
    }
    c.strokeStyle = '#474f57';
    c.lineWidth = 2;
    c.strokeRect(x + 2, y + 2, w - 4, h - 4);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = 'bold 20px "SimHei", "Microsoft YaHei", sans-serif';
    // 右列靠上：走进校园
    const colR = Array.from('走进校园');
    const rx = x + w * 0.65;
    colR.forEach((ch, idx) => {
      const cy = y + 24 + idx * 23;
      c.fillStyle = 'rgba(20, 12, 4, 0.85)';
      c.fillText(ch, rx + 1.5, cy + 1.5);
      c.fillStyle = '#f8bc38';
      c.fillText(ch, rx, cy);
    });
    // 左列错落向下：是为了更好地走向社会
    const colL = Array.from('是为了更好地走向社会');
    const lx = x + w * 0.36;
    colL.forEach((ch, idx) => {
      const cy = y + 46 + idx * 19.5;
      c.fillStyle = 'rgba(20, 12, 4, 0.85)';
      c.fillText(ch, lx + 1.5, cy + 1.5);
      c.fillStyle = '#f8bc38';
      c.fillText(ch, lx, cy);
    });
  });

  // 20b. 一岭四栋转角深灰立柱竖排楼名牌：「一岭四栋」
  reg('yiling4_corner', 192, 2824, 88, 244, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x + w, y);
    g.addColorStop(0, '#23282e');
    g.addColorStop(0.5, '#343c44');
    g.addColorStop(1, '#1f2429');
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    c.fillStyle = 'rgba(255,255,255,0.06)';
    for (let sx = x + 6; sx < x + w - 4; sx += 7) {
      c.fillRect(sx, y + 4, 2, h - 8);
    }
    const chars = Array.from('一岭四栋');
    c.font = 'bold 26px "SimHei", "Microsoft YaHei", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    chars.forEach((ch, idx) => {
      const cy = y + 54 + idx * 38;
      c.fillStyle = 'rgba(10,12,15,0.8)';
      c.fillText(ch, x + w * 0.5 + 1.5, cy + 1.5);
      c.fillStyle = '#c8d0d8';
      c.fillText(ch, x + w * 0.5, cy);
    });
  });

  // 21. 校园中心山峰下坡面实拍「开创教育无限可能」透明镂空清晰白色立体大字（关闭 shadowBlur 防止 alpha cutout 糊成白团！）
  reg('hill_slogan_kcyj', 292, 2860, 724, 152, (c, x, y, w, h) => {
    c.clearRect(x, y, w, h);
    const chars = Array.from('开创教育无限可能');
    const padX = 22;
    const spanW = w - padX * 2;
    c.shadowBlur = 0;
    c.shadowColor = 'transparent';
    c.font = '900 72px "Microsoft YaHei", "PingFang SC", "SimHei", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    chars.forEach((ch, idx) => {
      const cx = x + padX + ((idx + 0.5) / chars.length) * spanW;
      const cy = y + h * 0.52;
      c.lineWidth = 3;
      c.strokeStyle = '#16283c';
      c.strokeText(ch, cx, cy);
      c.fillStyle = '#ffffff';
      c.fillText(ch, cx, cy);
    });
  });

  // 22. 四岭「风雨球馆」暖砂岩顶檐立体深色大字招牌
  reg('fengyu_sign', 292, 3016, 420, 52, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, '#d8cab4');
    g.addColorStop(1, '#c3b298');
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    c.font = 'bold 36px "SimHei", "Microsoft YaHei", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = 'rgba(20, 14, 10, 0.42)';
    c.fillText('风  雨  球  馆', x + w * 0.5 + 2, y + h * 0.54 + 2);
    c.fillStyle = '#241e18';
    c.fillText('风  雨  球  馆', x + w * 0.5, y + h * 0.54);
  });

  // 23. 三岭「天猫校园超市 · 三岭会员店」红色发光招牌（三岭三栋与四栋之间）
  reg('tmall_sanling', 720, 3016, 300, 52, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, '#e31926');
    g.addColorStop(1, '#b80f1a');
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#ffd9d9';
    c.lineWidth = 2;
    c.strokeRect(x + 3, y + 3, w - 6, h - 6);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    c.font = 'bold 23px "Microsoft YaHei", sans-serif';
    c.fillText('天猫校园超市', x + w * 0.5, y + h * 0.38);
    c.fillStyle = '#ffe5cc';
    c.font = 'bold 12px "Microsoft YaHei", sans-serif';
    c.fillText('TMALL CAMPUS · 三岭会员店', x + w * 0.5, y + h * 0.78);
  });

  // 24. 二教前方「科技楼 · 创新中心」现代深蓝科技发光牌匾
  reg('tech_building_sign', 8, 3080, 496, 104, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, '#0c2340');
    g.addColorStop(0.5, '#123863');
    g.addColorStop(1, '#091a30');
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#5cd6ff';
    c.lineWidth = 3;
    c.strokeRect(x + 4, y + 4, w - 8, h - 8);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.shadowColor = 'rgba(92, 214, 255, 0.85)';
    c.shadowBlur = 10;
    c.fillStyle = '#ffffff';
    c.font = 'bold 42px "Microsoft YaHei", "SimHei", sans-serif';
    c.fillText('科 技 楼 · 创新中心', x + w * 0.5, y + h * 0.42);
    c.shadowBlur = 0;
    c.fillStyle = '#8de4ff';
    c.font = 'bold 16px "Microsoft YaHei", sans-serif';
    c.fillText('SCIENCE & TECHNOLOGY INNOVATION CENTER', x + w * 0.5, y + h * 0.79);
  });

  // 25. 二教前方「相院商业街 · 青春小商场」暖金珊瑚红活力招牌
  reg('mall_street_sign', 516, 3080, 500, 104, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x + w, y);
    g.addColorStop(0, '#c92a38');
    g.addColorStop(0.5, '#e85a2b');
    g.addColorStop(1, '#c92a38');
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#ffe29a';
    c.lineWidth = 3.5;
    c.strokeRect(x + 5, y + 5, w - 10, h - 10);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.shadowColor = 'rgba(255, 224, 130, 0.75)';
    c.shadowBlur = 8;
    c.fillStyle = '#fff9e6';
    c.font = 'bold 40px "Microsoft YaHei", "SimHei", sans-serif';
    c.fillText('数科院商业街 · 青春商场', x + w * 0.5, y + h * 0.42);
    c.shadowBlur = 0;
    c.fillStyle = '#ffe4a8';
    c.font = 'bold 15px "Microsoft YaHei", sans-serif';
    c.fillText('CAMPUS COMMERCIAL STREET & MINI MALL', x + w * 0.5, y + h * 0.79);
  });

  // 26. 商场内部 6 家实景特色店招牌（健身房 / 台球厅 / 理发店 / 奶茶咖啡 / 电竞馆 / 零食文创）
  function regShopSign(id, sx, sy, bgA, bgB, borderCol, title, sub, subCol) {
    reg(id, sx, sy, 330, 58, (c, x, y, w, h) => {
      const g = c.createLinearGradient(x, y, x + w, y);
      g.addColorStop(0, bgA); g.addColorStop(1, bgB);
      c.fillStyle = g; c.fillRect(x, y, w, h);
      c.strokeStyle = borderCol; c.lineWidth = 2.5;
      c.strokeRect(x + 3, y + 3, w - 6, h - 6);
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = '#ffffff';
      c.font = 'bold 24px "Microsoft YaHei", "SimHei", sans-serif';
      c.fillText(title, x + w * 0.5, y + h * 0.39);
      c.fillStyle = subCol;
      c.font = 'bold 11px "Microsoft YaHei", sans-serif';
      c.fillText(sub, x + w * 0.5, y + h * 0.78);
    });
  }
  regShopSign('shop_gym', 8, 3196, '#141c2b', '#263854', '#ff7b29', '动感健身房 · GYM', 'FITNESS · TREADMILLS & WEIGHTS', '#ffb36b');
  regShopSign('shop_billiards', 346, 3196, '#0d2b1d', '#164a30', '#58f09c', '黑八台球厅 · 24H', 'SNOOKER & CHINESE 8-BALL CLUB', '#8dffbe');
  regShopSign('shop_barber', 684, 3196, '#1f2330', '#2f3548', '#e8505b', '潮剪造型 · 理发店', 'HAIR SALON & BARBER STUDIO', '#8fd3ff');
  regShopSign('shop_milktea', 8, 3262, '#6b3a24', '#9c5634', '#ffd89b', '校园奶茶 · 咖啡屋', 'MILK TEA · COFFEE & BAKERY', '#ffe6b8');
  regShopSign('shop_esports', 346, 3262, '#1d1038', '#331a66', '#b86bff', '青春电竞馆 · 网咖', 'ESPORTS ARENA · HIGH-FPS GAMING', '#82e6ff');
  regShopSign('shop_snacks', 684, 3262, '#d43c1a', '#f2741f', '#fff0a6', '零食百货 · 文创馆', 'CAMPUS SNACKS & LIFESTYLE STORE', '#fff2b3');
  regShopSign('shop_cinema', 8, 3328, '#2b0d26', '#5e1446', '#ff7ae5', '2F 青春影院 · KTV', 'PRIVATE CINEMA & MUSIC LOUNGE', '#ffb8f0');
  regShopSign('shop_bookbar', 346, 3328, '#1b2b3a', '#2b475e', '#ffd479', '2F 数科院书吧 · 桌游', 'BOOK CAFE & BOARD GAME STUDIO', '#ffe5a3');

  // 27. 校园整活红色大横幅布条（挂在商业街与科技楼正门！）
  reg('banner_not_open', 8, 3392, 1008, 58, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, '#df1820');
    g.addColorStop(0.5, '#c81219');
    g.addColorStop(1, '#a90d14');
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    // 细微红布褶皱与金色双边线
    c.fillStyle = 'rgba(255,255,255,0.06)';
    for (let sx = x + 36; sx < x + w; sx += 72) c.fillRect(sx, y, 8, h);
    c.strokeStyle = '#ffdf78';
    c.lineWidth = 2.5;
    c.strokeRect(x + 4, y + 4, w - 8, h - 8);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = 'bold 31px "SimHei", "Microsoft YaHei", sans-serif';
    c.fillStyle = 'rgba(70, 5, 5, 0.72)';
    c.fillText('该楼暂未开放，催更请拨打校领导电话 1xxxxxxxxx', x + w * 0.5 + 2, y + h * 0.54 + 2);
    c.fillStyle = '#fff39e';
    c.fillText('该楼暂未开放，催更请拨打校领导电话 1xxxxxxxxx', x + w * 0.5, y + h * 0.54);
  });

  // 28. 「军事秘密」蓝色不透明围挡警示大牌
  reg('sign_military_secret', 8, 3456, 512, 58, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x + w, y);
    g.addColorStop(0, '#0b3578');
    g.addColorStop(0.5, '#124a9e');
    g.addColorStop(1, '#0b3578');
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#ffda47';
    c.lineWidth = 3;
    c.strokeRect(x + 3, y + 3, w - 6, h - 6);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffda47';
    c.font = 'bold 26px "SimHei", "Microsoft YaHei", sans-serif';
    c.fillText('★ 军事秘密 · 严禁入内 ★', x + w * 0.5, y + h * 0.40);
    c.fillStyle = '#ffffff';
    c.font = 'bold 13px "Microsoft YaHei", sans-serif';
    c.fillText('MILITARY SECRET · NO ENTRY / NO PEEKING', x + w * 0.5, y + h * 0.78);
  });

  // 29. 二岭2-4/2-5栋之间「天猫校园超市」门头招牌
  reg('tmall_erling', 528, 3456, 488, 58, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, '#e61626');
    g.addColorStop(1, '#b60d18');
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#ffdf78';
    c.lineWidth = 2.5;
    c.strokeRect(x + 3, y + 3, w - 6, h - 6);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    c.font = 'bold 28px "SimHei", "Microsoft YaHei", sans-serif';
    c.fillText('天猫校园超市 · 二岭店', x + w * 0.5, y + h * 0.42);
    c.fillStyle = '#ffe599';
    c.font = 'bold 13px "Microsoft YaHei", sans-serif';
    c.fillText('TMALL CAMPUS SUPERMARKET · 24H', x + w * 0.5, y + h * 0.80);
  });

  // 30. 实拍图#1：专业课机房电脑显示器桌面壁纸（相思湖学院吉美楼蓝天壁纸 + 右侧云桌面登录面板 + 任务栏）
  reg('pc_screen_xsh', 8, 3530, 500, 316, (c, x, y, w, h) => {
    // 晴空蓝渐变天空
    const sky = c.createLinearGradient(x, y, x, y + h * 0.72);
    sky.addColorStop(0, '#0ea5d8');
    sky.addColorStop(0.55, '#4fc3e8');
    sky.addColorStop(1, '#bfe6f5');
    c.fillStyle = sky;
    c.fillRect(x, y, w, h);
    // 左上角校徽圆章 + 双校名 + 标语
    c.fillStyle = '#ffffff';
    c.beginPath(); c.arc(x + 34, y + 40, 15, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#1b4f9c'; c.lineWidth = 3; c.stroke();
    c.fillStyle = '#c83434';
    c.beginPath(); c.arc(x + 34, y + 40, 8, 0, Math.PI * 2); c.fill();
    c.textAlign = 'left'; c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    c.font = 'bold 15px "Microsoft YaHei", sans-serif';
    c.fillText('南宁数字科技学院', x + 56, y + 32);
    c.font = 'bold 12px "Microsoft YaHei", sans-serif';
    c.fillText('数科院 online · 专业云桌面', x + 56, y + 50);
    c.fillStyle = '#123456';
    c.font = 'bold 12px "KaiTi", "Microsoft YaHei", serif';
    c.fillText('向 数 科 出 发    建 卓 越 大 学', x + 22, y + 78);
    // 中景：吉美综合楼粉砂岩立面 + 窗格 + 绿茵草坡
    const by = y + 132, bh = 112;
    c.fillStyle = '#d6a596';
    c.fillRect(x + 10, by, w * 0.66, bh);
    c.fillStyle = '#b98676';
    c.fillRect(x + 10, by, w * 0.66, 12);
    c.fillStyle = '#263a4f';
    for (let col = 0; col < 12; col++) {
      c.fillRect(x + 20 + col * 26, by + 20, 14, bh - 28);
    }
    c.fillStyle = '#2d6e32';
    c.fillRect(x, y + 232, w, 66);
    c.fillStyle = '#489942';
    c.beginPath(); c.ellipse(x + 150, y + 258, 170, 26, 0, 0, Math.PI * 2); c.fill();
    // 右侧白色云桌面登录悬浮窗（还原实拍图 #1）
    const px = x + 314, py = y + 66, pw = 162, ph = 208;
    c.fillStyle = 'rgba(244, 248, 255, 0.94)';
    c.fillRect(px, py, pw, ph);
    c.fillStyle = '#2a4a7a';
    c.fillRect(px, py, pw, 42);
    c.fillStyle = '#e0ecff';
    c.beginPath(); c.arc(px + 22, py + 21, 11, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#ffffff';
    c.font = 'bold 11px "Microsoft YaHei", sans-serif';
    c.fillText('数科院云桌面 · 已登录', px + 40, py + 21);
    for (let r = 0; r < 3; r++) {
      for (let col = 0; col < 3; col++) {
        c.fillStyle = (r + col) % 2 === 0 ? '#5c94e8' : '#e06c75';
        c.fillRect(px + 14 + col * 48, py + 58 + r * 46, 30, 24);
        c.fillStyle = '#556578';
        c.fillRect(px + 12 + col * 48, py + 86 + r * 46, 34, 5);
      }
    }
    // 底部浅灰 Windows 任务栏
    c.fillStyle = '#dce6f2';
    c.fillRect(x, y + h - 18, w, 18);
    c.fillStyle = '#1d6bd6';
    c.fillRect(x + 6, y + h - 14, 10, 10);
  });

  // 31. 教室墙柱红木框名人画像与治学格言牌（实拍图 #1 & #4）
  reg('motto_portrait', 520, 3530, 140, 240, (c, x, y, w, h) => {
    c.fillStyle = '#6c2a24';
    c.fillRect(x, y, w, h);
    c.fillStyle = '#f8f5ef';
    c.fillRect(x + 10, y + 10, w - 20, h - 20);
    // 顶部人物圆形肖像
    c.fillStyle = '#2d323b';
    c.beginPath(); c.arc(x + w * 0.5, y + 54, 26, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#d8d2c8';
    c.beginPath(); c.arc(x + w * 0.5, y + 48, 12, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(x + w * 0.5, y + 72, 18, Math.PI, 0); c.fill();
    // 竖排治学格言
    c.fillStyle = '#2a2a2a';
    c.font = 'bold 14px "KaiTi", "SimSun", serif';
    c.textAlign = 'center';
    const lines = ['厚德博学', '和而不同', '笃行致远'];
    lines.forEach((txt, ci) => {
      Array.from(txt).forEach((ch, ri) => {
        c.fillText(ch, x + w * (0.72 - ci * 0.22), y + 112 + ri * 26);
      });
    });
  });

  // 32. 阶梯大教室悬挂液晶屏 1 / 2（实拍图 #3）& 小教室双屏带黄标（实拍图 #4）
  for (const [id, sx, num] of [['lcd_screen_1', 672, '1'], ['lcd_screen_2', 848, '2']]) {
    reg(id, sx, 3530, 164, 110, (c, x, y, w, h) => {
      c.fillStyle = '#12151a';
      c.fillRect(x, y, w, h);
      c.strokeStyle = '#363c46'; c.lineWidth = 4;
      c.strokeRect(x + 3, y + 3, w - 6, h - 6);
      c.fillStyle = '#1a2433';
      c.fillRect(x + 8, y + 8, w - 16, h - 16);
      // 课件微光内容
      c.fillStyle = 'rgba(130, 200, 255, 0.35)';
      c.fillRect(x + 18, y + 20, 96, 12);
      c.fillRect(x + 18, y + 40, 120, 8);
      c.fillRect(x + 18, y + 54, 108, 8);
      // 右下角白色数字标签 1 / 2（实拍图 #3 特征）
      c.fillStyle = '#ffffff';
      c.fillRect(x + w - 34, y + h - 34, 24, 24);
      c.fillStyle = '#111111';
      c.font = 'bold 18px "Microsoft YaHei", sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(num, x + w - 22, y + h - 22);
    });
  }
  reg('lcd_screen_ylw', 672, 3650, 340, 120, (c, x, y, w, h) => {
    c.fillStyle = '#161a20';
    c.fillRect(x, y, w, h);
    c.fillStyle = '#1f2b3a';
    c.fillRect(x + 10, y + 10, w - 20, h - 26);
    c.fillStyle = '#9fdcff';
    c.font = 'bold 20px "Microsoft YaHei", sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('智慧多媒体互动教学屏', x + w * 0.5, y + h * 0.42);
    // 底部醒目黄色资产编号贴纸（实拍图 #4）
    c.fillStyle = '#f2d027';
    c.fillRect(x + w * 0.5 - 48, y + h - 20, 96, 16);
    c.fillStyle = '#222';
    c.font = 'bold 11px "Microsoft YaHei", sans-serif';
    c.fillText('智慧教室设备', x + w * 0.5, y + h - 12);
  });

  // 33. 三大实景教室入口门牌（吉芯机房 / 吉贤阶梯大教室 / 吉智智慧小教室）
  function regRoomDoor(id, sx, bg, accent, title, sub) {
    reg(id, sx, 3864, 328, 108, (c, x, y, w, h) => {
      c.fillStyle = bg;
      c.fillRect(x, y, w, h);
      c.strokeStyle = accent; c.lineWidth = 4;
      c.strokeRect(x + 5, y + 5, w - 10, h - 10);
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = '#ffffff';
      c.font = 'bold 28px "Microsoft YaHei", sans-serif';
      c.fillText(title, x + w * 0.5, y + h * 0.38);
      c.fillStyle = accent;
      c.font = 'bold 15px "Microsoft YaHei", sans-serif';
      c.fillText(sub, x + w * 0.5, y + h * 0.74);
    });
  }
  regRoomDoor('door_lab', 8, '#102d4c', '#5ce1ff', '吉芯 · 专业课机房', '按 [E] 进入机房上专业课');
  regRoomDoor('door_big_class', 348, '#3b2016', '#ffd26a', '吉贤 · 101 阶梯大教室', '按 [E] 进入早八合堂大教室');
  regRoomDoor('door_small_class', 688, '#153b34', '#72f5c8', '吉智 · 202 智慧小教室', '按 [E] 进入多媒体小教室');

  // 34. 教室讲台智能黑板
  reg('chalkboard_front', 8, 3982, 500, 104, (c, x, y, w, h) => {
    c.fillStyle = '#1b3b2e';
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#9aa4b0'; c.lineWidth = 5;
    c.strokeRect(x + 3, y + 3, w - 6, h - 6);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#f2f7f4';
    c.font = 'bold 26px "Microsoft YaHei", sans-serif';
    c.fillText('南宁数字科技学院 · 今日课程', x + w * 0.5, y + 34);
    c.fillStyle = '#ffe58a';
    c.font = 'bold 18px "Microsoft YaHei", sans-serif';
    c.fillText('早八点名签到中 · 请保持手机静音  ∫ f(x)dx = F(b)-F(a)', x + w * 0.5, y + 72);
  });

  // 35. 相思湖小吃街实拍特色发光灯箱（锅巴土豆 / 山哥烧卤饭干捞粉 / 烤面筋买二送一 / 茶瀑布时尚美食屋顶霓虹）
  reg('sn_guoba', 8, 3780, 328, 76, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x + w, y);
    g.addColorStop(0, '#ff4d00'); g.addColorStop(0.5, '#ff7315'); g.addColorStop(1, '#e63900');
    c.fillStyle = g; c.fillRect(x, y, w, h);
    c.strokeStyle = '#fff08a'; c.lineWidth = 3; c.strokeRect(x + 3, y + 3, w - 6, h - 6);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#ffffff'; c.font = 'bold 34px "SimHei", "Microsoft YaHei", sans-serif';
    c.fillText('锅 巴 土 豆', x + w * 0.5, y + h * 0.40);
    c.fillStyle = '#fff59d'; c.font = 'bold 14px "Microsoft YaHei", sans-serif';
    c.fillText('★ 严选好原料 · 外酥里嫩 · 麻辣鲜香 ★', x + w * 0.5, y + h * 0.78);
  });
  reg('sn_shaolu', 348, 3780, 328, 76, (c, x, y, w, h) => {
    c.fillStyle = '#fffdf8'; c.fillRect(x, y, w, h);
    c.strokeStyle = '#d9381e'; c.lineWidth = 4; c.strokeRect(x + 3, y + 3, w - 6, h - 6);
    c.fillStyle = '#d9381e'; c.fillRect(x + 12, y + 12, 42, 52);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#ffffff'; c.font = 'bold 20px "KaiTi", "SimHei", serif';
    c.fillText('山哥', x + 33, y + 38);
    c.fillStyle = '#e85a12'; c.font = 'bold 28px "SimHei", "Microsoft YaHei", sans-serif';
    c.fillText('烧卤饭 · 干捞粉', x + 190, y + 30);
    c.fillStyle = '#5c3a21'; c.font = 'bold 13px "Microsoft YaHei", sans-serif';
    c.fillText('“卤香四溢 · 一口入魂”', x + 190, y + 58);
  });
  reg('sn_kaomianjin', 688, 3780, 328, 76, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, '#c8102e'); g.addColorStop(1, '#820818');
    c.fillStyle = g; c.fillRect(x, y, w, h);
    c.strokeStyle = '#ffdf6b'; c.lineWidth = 3; c.strokeRect(x + 3, y + 3, w - 6, h - 6);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#ffea75'; c.font = 'bold 30px "SimHei", "Microsoft YaHei", sans-serif';
    c.fillText('烤面筋 · 新惠凤爪', x + w * 0.5, y + h * 0.39);
    c.fillStyle = '#ffffff'; c.font = 'bold 15px "Microsoft YaHei", sans-serif';
    c.fillText('本月活动 全场买二送一 · 可拼！', x + w * 0.5, y + h * 0.78);
  });
  reg('sn_shishang', 520, 3982, 496, 104, (c, x, y, w, h) => {
    c.clearRect(x, y, w, h);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.shadowColor = 'rgba(130, 220, 255, 0.95)'; c.shadowBlur = 16;
    c.fillStyle = '#ffffff'; c.font = 'bold 38px "SimHei", "Microsoft YaHei", sans-serif';
    c.fillText('茶 瀑 布 · 时 尚 美 食', x + w * 0.5, y + 36);
    c.shadowColor = 'rgba(255, 80, 120, 0.9)'; c.shadowBlur = 12;
    c.fillStyle = '#ffde7d'; c.font = 'bold 26px "SimHei", "Microsoft YaHei", sans-serif';
    c.fillText('百佳汇批发超市 · 兰州拉面 · 福建云吞', x + w * 0.5, y + 80);
    c.shadowBlur = 0;
  });

  // 36. 食堂内景实拍发光档口灯箱（文和·潮汕汤粉世家 / 传香老友粉 / 柳州螺蛳粉 / 烧鸭饭·风味套餐·大众快餐 / 诚信友善扇面）
  reg('canteen_wenhe_1', 8, 4100, 500, 120, (c, x, y, w, h) => {
    c.fillStyle = '#f8f9fa'; c.fillRect(x, y, w, h);
    c.fillStyle = '#e8eef5'; c.fillRect(x, y + 66, w, h - 66);
    c.strokeStyle = '#c8d2dc'; c.lineWidth = 2; c.strokeRect(x + 2, y + 2, w - 4, h - 4);
    // 文和绿橙小标 + 潮汕汤粉世家
    c.fillStyle = '#2d9a4e'; c.beginPath(); c.arc(x + 34, y + 32, 14, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#f59e0b'; c.beginPath(); c.arc(x + 34, y + 26, 7, 0, Math.PI * 2); c.fill();
    c.textAlign = 'left'; c.textBaseline = 'middle';
    c.fillStyle = '#c81d25'; c.font = 'bold 34px "KaiTi", "SimHei", serif';
    c.fillText('潮汕', x + 58, y + 34);
    c.fillStyle = '#1f2937'; c.font = 'bold 34px "KaiTi", "SimHei", serif';
    c.fillText('汤粉世家', x + 132, y + 34);
    c.fillStyle = '#b91c1c'; c.fillRect(x + 12, y + 72, 74, 16);
    c.fillStyle = '#ffffff'; c.font = 'bold 11px "Microsoft YaHei", sans-serif';
    c.fillText('招牌必点系列', x + 16, y + 80);
    c.fillStyle = '#334155'; c.font = '11px "Microsoft YaHei", sans-serif';
    c.fillText('招牌汤粉 9元   手打牛肉丸粉 10元   潮汕牛腩粉 12元   加蛋/青菜 2元', x + 14, y + 104);
  });
  reg('canteen_wenhe_2', 516, 4100, 500, 120, (c, x, y, w, h) => {
    c.fillStyle = '#f8f9fa'; c.fillRect(x, y, w, h);
    c.fillStyle = '#e8eef5'; c.fillRect(x, y + 66, w, h - 66);
    c.strokeStyle = '#c8d2dc'; c.lineWidth = 2; c.strokeRect(x + 2, y + 2, w - 4, h - 4);
    c.fillStyle = '#2d9a4e'; c.beginPath(); c.arc(x + 34, y + 32, 14, 0, Math.PI * 2); c.fill();
    c.textAlign = 'left'; c.textBaseline = 'middle';
    c.fillStyle = '#b91c1c'; c.font = 'bold 34px "KaiTi", "SimHei", serif';
    c.fillText('传香', x + 58, y + 34);
    c.fillStyle = '#1f2937'; c.font = 'bold 34px "KaiTi", "SimHei", serif';
    c.fillText('老友粉 · 柳州螺蛳粉', x + 132, y + 34);
    c.fillStyle = '#1d4ed8'; c.fillRect(x + 12, y + 72, 74, 16);
    c.fillStyle = '#ffffff'; c.font = 'bold 11px "Microsoft YaHei", sans-serif';
    c.fillText('南宁老友风味', x + 16, y + 80);
    c.fillStyle = '#334155'; c.font = '11px "Microsoft YaHei", sans-serif';
    c.fillText('老友猪肉粉 9元   老友牛肉粉 11元   柳州原味螺蛳粉 8.5元   炸蛋 2.5元', x + 14, y + 104);
  });
  reg('canteen_kuaican', 8, 4228, 600, 114, (c, x, y, w, h) => {
    c.fillStyle = '#c79a66'; c.fillRect(x, y, w, 46);
    c.fillStyle = '#f6f5f2'; c.fillRect(x, y + 46, w, h - 46);
    const pills = [
      [75, '烧鸭粉'], [210, '烧鸭饭'], [365, '风味套餐'], [520, '大众快餐']
    ];
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const [px, txt] of pills) {
      c.fillStyle = '#ffffff'; c.fillRect(x + px - 56, y + 9, 112, 28);
      c.strokeStyle = '#991b1b'; c.lineWidth = 3; c.strokeRect(x + px - 56, y + 9, 112, 28);
      c.fillStyle = '#7f1d1d'; c.font = 'bold 18px "SimHei", "Microsoft YaHei", sans-serif';
      c.fillText(txt, x + px, y + 23);
    }
    c.fillStyle = '#292524'; c.font = 'bold 13px "Microsoft YaHei", sans-serif';
    c.fillText('广式脆皮烧鸭饭 12元  ·  蜜汁叉烧饭 12元  ·  一荤两素 9元  ·  两荤一素 11元  ·  免费例汤', x + w * 0.5, y + 78);
    c.fillStyle = '#b45309'; c.font = 'bold 12px "Microsoft YaHei", sans-serif';
    c.fillText('乐达餐饮 · 明厨亮灶 · 欢迎同学们按一米线有序打饭', x + w * 0.5, y + 100);
  });
  reg('canteen_fan_values', 616, 4228, 196, 114, (c, x, y, w, h) => {
    c.clearRect(x, y, w, h);
    c.fillStyle = '#8b3a2b';
    c.beginPath();
    c.moveTo(x + 12, y + 36); c.lineTo(x + w - 12, y + 36);
    c.lineTo(x + w - 34, y + h - 8); c.lineTo(x + 34, y + h - 8);
    c.closePath(); c.fill();
    c.fillStyle = '#faf6ef';
    c.beginPath();
    c.moveTo(x + 22, y + 42); c.lineTo(x + w - 22, y + 42);
    c.lineTo(x + w - 40, y + h - 14); c.lineTo(x + 40, y + h - 14);
    c.closePath(); c.fill();
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#991b1b'; c.font = 'bold 12px "Microsoft YaHei", sans-serif';
    c.fillText('社会主义核心价值观', x + w * 0.5, y + 56);
    c.fillStyle = '#1c1917'; c.font = 'bold 34px "KaiTi", "SimHei", serif';
    c.fillText('诚 信 · 友 善', x + w * 0.5, y + 86);
  });
  reg('door_canteen', 820, 4228, 196, 114, (c, x, y, w, h) => {
    c.fillStyle = '#7c1d18'; c.fillRect(x, y, w, h);
    c.strokeStyle = '#ffda6a'; c.lineWidth = 4; c.strokeRect(x + 5, y + 5, w - 10, h - 10);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#ffffff'; c.font = 'bold 26px "Microsoft YaHei", sans-serif';
    c.fillText('校园食堂大厅', x + w * 0.5, y + 40);
    c.fillStyle = '#ffe27a'; c.font = 'bold 14px "Microsoft YaHei", sans-serif';
    c.fillText('按 [E] 进入干饭', x + w * 0.5, y + 82);
  });

  // 37. 二食堂侧门「COTTI COFFEE · 库迪咖啡」招牌（标志性深红底+纯白经典字体与双圆标）
  reg('cotti_coffee', 8, 4356, 512, 114, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x + w, y);
    g.addColorStop(0, '#a8121a'); g.addColorStop(0.5, '#c81620'); g.addColorStop(1, '#980e16');
    c.fillStyle = g; c.fillRect(x, y, w, h);
    c.strokeStyle = '#fff3e6'; c.lineWidth = 3; c.strokeRect(x + 4, y + 4, w - 8, h - 8);
    // 左侧白色双圆库迪风格徽标
    c.strokeStyle = '#ffffff'; c.lineWidth = 4;
    c.beginPath(); c.arc(x + 62, y + h * 0.5, 24, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.arc(x + 76, y + h * 0.5, 14, 0, Math.PI * 2); c.stroke();
    c.textAlign = 'left'; c.textBaseline = 'middle';
    c.fillStyle = '#ffffff'; c.font = 'bold 38px "Microsoft YaHei", "SimHei", sans-serif';
    c.fillText('库 迪 咖 啡', x + 112, y + 42);
    c.fillStyle = '#ffd9d9'; c.font = 'bold 18px "Arial", sans-serif';
    c.fillText('COTTI COFFEE · 二食堂侧门店 · ¥8.8起', x + 112, y + 84);
  });

  // 38. 吉星图书馆内景实拍书架纹理（黑钢/白钢书架 + 满架彩脊图书 + 每层底部标志性黄色索书号贴标！）
  function drawBookshelfTex(c, x, y, w, h, frameCol) {
    c.fillStyle = frameCol; c.fillRect(x, y, w, h);
    const rows = 5, rowH = (h - 8) / rows;
    const bookCols = ['#f4f1ea', '#e6dfd3', '#d4e2ec', '#c95c48', '#3c6e8c', '#e8c474', '#4e7a5a', '#f7f7f5', '#9c6858', '#60748a'];
    for (let r = 0; r < rows; r++) {
      const ry = y + 4 + r * rowH;
      c.fillStyle = frameCol === '#1a1d22' ? '#252930' : '#dce1e8';
      c.fillRect(x + 4, ry + 2, w - 8, rowH - 5);
      let bx = x + 6;
      let bi = r * 17 + 3;
      while (bx < x + w - 10) {
        const bw = 4 + ((bi * 7) % 6);
        const bh = (rowH - 7) * (0.76 + ((bi * 13) % 24) / 100);
        c.fillStyle = bookCols[bi % bookCols.length];
        c.fillRect(bx, ry + rowH - 3 - bh, bw - 1, bh);
        // 实拍图标志性黄色索书号贴条（每本书脊下部一排整齐淡黄标签！）
        c.fillStyle = '#f2d96b';
        c.fillRect(bx, ry + rowH - 7, bw - 1, 2.5);
        bx += bw;
        bi++;
      }
      // 书架横隔板
      c.fillStyle = frameCol;
      c.fillRect(x, ry + rowH - 3, w, 3);
    }
    // 竖向钢立柱
    c.fillStyle = frameCol;
    c.fillRect(x + w * 0.33, y, 4, h);
    c.fillRect(x + w * 0.66, y, 4, h);
  }
  reg('bookshelf_black', 528, 4356, 240, 114, (c, x, y, w, h) => drawBookshelfTex(c, x, y, w, h, '#1a1d22'));
  reg('bookshelf_white', 776, 4356, 240, 114, (c, x, y, w, h) => drawBookshelfTex(c, x, y, w, h, '#eceff4'));
  reg('door_library', 8, 4484, 320, 114, (c, x, y, w, h) => {
    c.fillStyle = '#18283e'; c.fillRect(x, y, w, h);
    c.strokeStyle = '#ffd670'; c.lineWidth = 4; c.strokeRect(x + 5, y + 5, w - 10, h - 10);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#ffffff'; c.font = 'bold 28px "Microsoft YaHei", sans-serif';
    c.fillText('吉星 · 图书馆大厅', x + w * 0.5, y + 40);
    c.fillStyle = '#ffe284'; c.font = 'bold 14px "Microsoft YaHei", sans-serif';
    c.fillText('按 [E] 进入沉浸式自习阅览', x + w * 0.5, y + 82);
  });

  // 39. 综合楼(吉美) & 六教实验楼(吉芯) 新增 7 大实景实验室入口门牌（y=4612..4992）
  function regLabDoor(id, sx, sy, bg0, bg1, accent, title, sub) {
    reg(id, sx, sy, 328, 108, (c, x, y, w, h) => {
      const g = c.createLinearGradient(x, y, x + w, y + h);
      g.addColorStop(0, bg0); g.addColorStop(1, bg1);
      c.fillStyle = g; c.fillRect(x, y, w, h);
      c.strokeStyle = accent; c.lineWidth = 4; c.strokeRect(x + 5, y + 5, w - 10, h - 10);
      c.fillStyle = accent; c.fillRect(x + 12, y + 12, 6, h - 24);
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = '#ffffff';
      const fs = title.length >= 11 ? 22 : 25;
      c.font = 'bold ' + fs + 'px "Microsoft YaHei", sans-serif';
      c.fillText(title, x + w * 0.5 + 3, y + h * 0.38);
      c.fillStyle = accent;
      c.font = 'bold 14px "Microsoft YaHei", sans-serif';
      c.fillText(sub, x + w * 0.5 + 3, y + h * 0.74);
    });
  }
  regLabDoor('door_supercompute', 8,   4612, '#13163b', '#272674', '#7ce7ff', '吉美 · 超算中心实验室', '按 [E] 进入蓝紫巨幕超算大厅');
  regLabDoor('door_vr_mocap',     348, 4612, '#0f2042', '#1d3c78', '#60d6ff', '吉美 · VR与动作捕捉室', '按 [E] 体验数字文旅 VR / 动捕');
  regLabDoor('door_lang_tech',    688, 4612, '#2d2118', '#4a3524', '#ffd384', '吉美 · 语言科技实验室', '按 [E] 进入 AI 语言科技中心');
  regLabDoor('door_biz_hci',      8,   4728, '#16293d', '#244663', '#8be8ff', '吉美 · 人机交互与商科室', '按 [E] 进入双屏交互分析机房');
  regLabDoor('door_auto_sim',     348, 4728, '#0c2745', '#154b7e', '#58e1ff', '吉芯 · 智能汽车仿真室', '按 [E] 体验三联屏驾驶与无人车');
  regLabDoor('door_ind_iot',      688, 4728, '#1b2633', '#2d3f54', '#ffad52', '吉芯 · 工业互联网实验室', '按 [E] 参观六轴机械臂与 AGV');
  regLabDoor('door_carbon_net',   8,   4844, '#0f3028', '#195443', '#7ff5a2', '吉芯 · 碳中和与网联安全', '按 [E] 进入储能微电网/网安室');

  // 吉星图书馆两翼顶部横向书法牌（还原 2026 实拍图：暖砂岩底 + 深墨「吉星」横排书法）
  reg('h_jixing', 348, 4844, 280, 108, (c, x, y, w, h) => {
    c.fillStyle = '#ece1cc'; c.fillRect(x, y, w, h);
    c.strokeStyle = '#cbb692'; c.lineWidth = 3; c.strokeRect(x + 2, y + 2, w - 4, h - 4);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = 'bold 62px "KaiTi", "STKaiti", "FangSong", serif';
    c.fillStyle = 'rgba(40,28,16,0.30)';
    c.fillText('吉   星', x + w * 0.5 + 2, y + h * 0.52 + 2);
    c.fillStyle = '#221c16';
    c.fillText('吉   星', x + w * 0.5, y + h * 0.52);
  });

  // 青春记忆馆（光明顶）门前实拍景牌
  reg('sign_youth_hall', 636, 4844, 380, 148, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, '#0f2744'); g.addColorStop(0.55, '#194575'); g.addColorStop(1, '#123052');
    c.fillStyle = g; c.fillRect(x, y, w, h);
    c.strokeStyle = '#f5d27a'; c.lineWidth = 4; c.strokeRect(x + 6, y + 6, w - 12, h - 12);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#ffe99c';
    c.font = 'bold 38px "KaiTi", "STKaiti", "Microsoft YaHei", serif';
    c.fillText('青 春 记 忆 馆', x + w * 0.5, y + 48);
    c.fillStyle = '#ffffff';
    c.font = 'bold 16px "Microsoft YaHei", sans-serif';
    c.fillText('南宁数字科技学院 · 光明顶山巅地标', x + w * 0.5, y + 92);
    c.fillStyle = '#a5d8ff';
    c.font = '13px "Microsoft YaHei", sans-serif';
    c.fillText('YOUTH MEMORY PAVILION · ALT +51.5M', x + w * 0.5, y + 122);
  });

  // 40. 6 大新增实景实验室内部巨幕/展墙/机柜高清纹理（y=5000..6120）
  // 40a. 超算中心实验室弧形巨幕大屏
  reg('lab_super_main', 8, 5000, 500, 160, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, '#071338'); g.addColorStop(0.5, '#10348c'); g.addColorStop(1, '#1b1d6e');
    c.fillStyle = g; c.fillRect(x, y, w, h);
    // 科技网格与数据算力脉冲线
    c.strokeStyle = 'rgba(80,220,255,0.22)'; c.lineWidth = 1;
    for (let gx = x + 20; gx < x + w; gx += 28) { c.beginPath(); c.moveTo(gx, y); c.lineTo(gx, y + h); c.stroke(); }
    for (let gy = y + 20; gy < y + h; gy += 24) { c.beginPath(); c.moveTo(x, gy); c.lineTo(x + w, gy); c.stroke(); }
    c.strokeStyle = '#38e8ff'; c.lineWidth = 2.5;
    c.beginPath(); c.arc(x + 92, y + 84, 42, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.arc(x + 92, y + 84, 24, 0, Math.PI * 2); c.stroke();
    c.fillStyle = 'rgba(56,232,255,0.25)'; c.fill();
    for (let k = 0; k < 6; k++) {
      c.fillStyle = k % 2 === 0 ? '#5ce1ff' : '#a78bfa';
      const bh = 24 + ((k * 19) % 44);
      c.fillRect(x + 360 + k * 20, y + 128 - bh, 12, bh);
    }
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.shadowColor = '#38bdf8'; c.shadowBlur = 12;
    c.fillStyle = '#e0f7ff'; c.font = 'bold 26px "Microsoft YaHei", sans-serif';
    c.fillText('南宁数字科技学院 · 超算中心', x + w * 0.5 + 14, y + 54);
    c.shadowBlur = 0;
    c.fillStyle = '#7dd3fc'; c.font = 'bold 14px "Microsoft YaHei", sans-serif';
    c.fillText('HIGH-PERFORMANCE COMPUTING & AI CLUSTER', x + w * 0.5 + 14, y + 92);
    c.fillStyle = '#c4b5fd'; c.font = '13px "Microsoft YaHei", sans-serif';
    c.fillText('实时算力负载 92.4% · GPU 集群在线 · 科研大模型训推中', x + w * 0.5 + 14, y + 124);
  });

  // 40b. 超算中心侧墙「服务面向」科技展板
  reg('lab_super_side', 516, 5000, 500, 160, (c, x, y, w, h) => {
    c.fillStyle = '#091432'; c.fillRect(x, y, w, h);
    c.strokeStyle = '#38d9ff'; c.lineWidth = 3; c.strokeRect(x + 6, y + 6, w - 12, h - 12);
    c.fillStyle = '#7ce8ff'; c.font = 'bold 20px "Microsoft YaHei", sans-serif';
    c.textAlign = 'left'; c.textBaseline = 'middle';
    c.fillText('服务面向 · 算力赋能', x + 22, y + 32);
    const cards = ['人工智能训练', '数字孪生仿真', '大数据可视化', '智慧文旅渲染'];
    cards.forEach((t, i) => {
      const cx = x + 18 + i * 118;
      c.fillStyle = 'rgba(30,78,168,0.55)'; c.fillRect(cx, y + 58, 108, 82);
      c.strokeStyle = '#56d8ff'; c.lineWidth = 2; c.strokeRect(cx, y + 58, 108, 82);
      c.fillStyle = '#ffffff'; c.font = 'bold 13px "Microsoft YaHei", sans-serif'; c.textAlign = 'center';
      c.fillText(t, cx + 54, y + 92);
      c.fillStyle = '#7ef2ff'; c.font = '11px "Microsoft YaHei", sans-serif';
      c.fillText('ONLINE ●', cx + 54, y + 120);
    });
  });

  // 40c. VR 实验室蓝光「数字文旅」巨屏
  reg('lab_vr_wall', 8, 5168, 500, 160, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x + w, y);
    g.addColorStop(0, '#0a1e4d'); g.addColorStop(0.5, '#194fb5'); g.addColorStop(1, '#2d2880');
    c.fillStyle = g; c.fillRect(x, y, w, h);
    c.strokeStyle = '#60e6ff'; c.lineWidth = 4; c.strokeRect(x + 5, y + 5, w - 10, h - 10);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.shadowColor = '#38d9ff'; c.shadowBlur = 12;
    c.fillStyle = '#ffffff'; c.font = 'bold 34px "Microsoft YaHei", sans-serif';
    c.fillText('数 字 文 旅 · VR 实 验 室', x + w * 0.5, y + 58);
    c.shadowBlur = 0;
    c.fillStyle = '#9be8ff'; c.font = 'bold 16px "Microsoft YaHei", sans-serif';
    c.fillText('南宁数字科技学院 · 沉浸式虚拟现实与交互体验中心', x + w * 0.5, y + 108);
    c.fillStyle = '#fde68a'; c.font = '13px "Microsoft YaHei", sans-serif';
    c.fillText('XR HEADSET READY · 6-DOF TRACKING · 8K STEREO RENDER', x + w * 0.5, y + 138);
  });

  // 40d. 动作捕捉实验室实时骨骼追踪大屏
  reg('lab_mocap_screen', 516, 5168, 500, 160, (c, x, y, w, h) => {
    c.fillStyle = '#10141c'; c.fillRect(x, y, w, h);
    c.strokeStyle = '#475569'; c.lineWidth = 4; c.strokeRect(x + 4, y + 4, w - 8, h - 8);
    // 左屏：光学骨骼实时追踪网格
    c.fillStyle = '#182230'; c.fillRect(x + 14, y + 14, 226, 132);
    c.strokeStyle = '#22d3ee'; c.lineWidth = 3;
    const sx = x + 126, sy = y + 40;
    c.beginPath(); c.arc(sx, sy, 10, 0, Math.PI * 2); c.stroke();
    c.beginPath();
    c.moveTo(sx, sy + 10); c.lineTo(sx, sy + 52);
    c.moveTo(sx - 28, sy + 24); c.lineTo(sx + 28, sy + 24);
    c.moveTo(sx, sy + 52); c.lineTo(sx - 18, sy + 92);
    c.moveTo(sx, sy + 52); c.lineTo(sx + 18, sy + 92);
    c.stroke();
    c.fillStyle = '#4ade80'; c.font = 'bold 11px monospace'; c.textAlign = 'left';
    c.fillText('OPTITRACK 120FPS · 24 MARKERS', x + 22, y + 134);
    // 右屏：校名与动作捕捉数字人
    c.fillStyle = '#1e3a5f'; c.fillRect(x + 256, y + 14, 230, 132);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#ffffff'; c.font = 'bold 18px "Microsoft YaHei", sans-serif';
    c.fillText('南宁数字科技学院', x + 371, y + 54);
    c.fillStyle = '#7dd3fc'; c.font = 'bold 16px "Microsoft YaHei", sans-serif';
    c.fillText('动作捕捉实验室', x + 371, y + 88);
    c.fillStyle = '#fde68a'; c.font = '12px "Microsoft YaHei", sans-serif';
    c.fillText('MOTION CAPTURE STUDIO', x + 371, y + 118);
  });

  // 40e. 智能汽车实验室发光展板（「智能汽车实验室 · AI赋能科技」）
  reg('lab_auto_banner', 8, 5336, 500, 160, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x + w, y);
    g.addColorStop(0, '#0a254e'); g.addColorStop(0.5, '#1355a8'); g.addColorStop(1, '#092d5e');
    c.fillStyle = g; c.fillRect(x, y, w, h);
    c.strokeStyle = '#60d8ff'; c.lineWidth = 4; c.strokeRect(x + 5, y + 5, w - 10, h - 10);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#ffffff'; c.font = 'bold 34px "Microsoft YaHei", sans-serif';
    c.fillText('智能汽车实验室 · AI 赋能科技', x + w * 0.5, y + 56);
    c.fillStyle = '#7ee8ff'; c.font = 'bold 16px "Microsoft YaHei", sans-serif';
    c.fillText('自动驾驶沙盘实训 · 六自由度驾驶仿真 · ROS 智能网联小车', x + w * 0.5, y + 106);
    c.fillStyle = '#cbd5e1'; c.font = '12px "Microsoft YaHei", sans-serif';
    c.fillText('NANNING UNIVERSITY OF DIGITAL TECHNOLOGY · AUTONOMOUS DRIVING LAB', x + w * 0.5, y + 138);
  });

  // 40f. 三联曲面驾驶仿真显示器画面（实拍高速公路+自动驾驶感知框）
  reg('lab_auto_cockpit', 516, 5336, 500, 160, (c, x, y, w, h) => {
    const sky = c.createLinearGradient(x, y, x, y + 85);
    sky.addColorStop(0, '#3888d6'); sky.addColorStop(1, '#b8dcf5');
    c.fillStyle = sky; c.fillRect(x, y, w, 85);
    c.fillStyle = '#475569'; c.fillRect(x, y + 85, w, 75);
    // 透视车道线
    c.strokeStyle = '#fde047'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(x + 210, y + 85); c.lineTo(x + 80, y + 160); c.stroke();
    c.beginPath(); c.moveTo(x + 290, y + 85); c.lineTo(x + 420, y + 160); c.stroke();
    c.strokeStyle = '#22d3ee'; c.lineWidth = 2;
    c.strokeRect(x + 215, y + 66, 70, 44);
    c.fillStyle = '#22d3ee'; c.font = 'bold 12px monospace'; c.textAlign = 'left';
    c.fillText('LIDAR: 24.5m  SPEED: 62 KM/H  L4 AUTO', x + 16, y + 24);
    c.fillStyle = '#4ade80';
    c.fillText('LANE KEEP: ACTIVE  ●  SLAM OK', x + 16, y + 146);
  });

  // 40g. 工业互联网实验室展墙（「工业互联网简史 · 工作站功能简介」）
  reg('lab_iot_history', 8, 5504, 500, 160, (c, x, y, w, h) => {
    c.fillStyle = '#182434'; c.fillRect(x, y, w, h);
    c.fillStyle = '#24364d'; c.fillRect(x + 12, y + 12, w - 24, 48);
    c.strokeStyle = '#fb923c'; c.lineWidth = 3; c.strokeRect(x + 5, y + 5, w - 10, h - 10);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#ffffff'; c.font = 'bold 28px "Microsoft YaHei", sans-serif';
    c.fillText('工业互联网实验室 · 智能制造工作站', x + w * 0.5, y + 36);
    const items = ['CHAIFU 六轴机械臂', 'AGV 移动复合机器人', 'PLC 工业总线产线', '数字孪生监控平台'];
    items.forEach((it, i) => {
      const bx = x + 14 + i * 120;
      c.fillStyle = '#0f172a'; c.fillRect(bx, y + 72, 112, 74);
      c.strokeStyle = i === 1 ? '#fb923c' : '#38bdf8'; c.lineWidth = 2; c.strokeRect(bx, y + 72, 112, 74);
      c.fillStyle = '#e2e8f0'; c.font = 'bold 12px "Microsoft YaHei", sans-serif';
      c.fillText(it, bx + 56, y + 100);
      c.fillStyle = '#4ade80'; c.font = '11px monospace';
      c.fillText('RUN ● 100%', bx + 56, y + 128);
    });
  });

  // 40h. 碳中和能源互联网与网联安全展板
  reg('lab_carbon_panel', 516, 5504, 500, 160, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, '#0c2c24'); g.addColorStop(0.5, '#134e3e'); g.addColorStop(1, '#0e364a');
    c.fillStyle = g; c.fillRect(x, y, w, h);
    c.strokeStyle = '#4ade80'; c.lineWidth = 4; c.strokeRect(x + 5, y + 5, w - 10, h - 10);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#ffffff'; c.font = 'bold 27px "Microsoft YaHei", sans-serif';
    c.fillText('碳中和能源互联网 · 车联网安全中心', x + w * 0.5, y + 50);
    c.fillStyle = '#86efac'; c.font = 'bold 15px "Microsoft YaHei", sans-serif';
    c.fillText('光伏微电网储能柜群 · 智能配电仿真 · 车联网通信与信息安全', x + w * 0.5, y + 98);
    c.fillStyle = '#a5f3fc'; c.font = '13px monospace';
    c.fillText('PV OUTPUT: 128.4 kW  |  SOC: 96%  |  V2X SECURITY: PROTECTED', x + w * 0.5, y + 134);
  });

  // 40i. 人机工程智能交互 & 商科大数据大屏
  reg('lab_hci_screen', 8, 5672, 500, 160, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x + w, y);
    g.addColorStop(0, '#0f1f38'); g.addColorStop(1, '#1e3a5f');
    c.fillStyle = g; c.fillRect(x, y, w, h);
    c.strokeStyle = '#60a5fa'; c.lineWidth = 3; c.strokeRect(x + 5, y + 5, w - 10, h - 10);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#ffffff'; c.font = 'bold 26px "Microsoft YaHei", sans-serif';
    c.fillText('人机工程智能交互 · 商科大数据实验室', x + w * 0.5, y + 46);
    c.fillStyle = '#93c5fd'; c.font = '14px "Microsoft YaHei", sans-serif';
    c.fillText('眼动脑电交互分析 · 金融量化建模 · 双屏协同仿真教学', x + w * 0.5, y + 84);
    // 底部实时折线图
    c.strokeStyle = '#34d399'; c.lineWidth = 3;
    c.beginPath();
    const pts = [132, 118, 125, 108, 114, 100, 106, 94, 104, 96];
    pts.forEach((py, i) => {
      const px = x + 40 + i * 46;
      if (i === 0) c.moveTo(px, y + py); else c.lineTo(px, y + py);
    });
    c.stroke();
  });

  // 40j. 语言科技实验室智慧大屏
  reg('lab_lang_screen', 516, 5672, 500, 160, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, '#1e293b'); g.addColorStop(1, '#334155');
    c.fillStyle = g; c.fillRect(x, y, w, h);
    c.strokeStyle = '#fbbf24'; c.lineWidth = 3; c.strokeRect(x + 5, y + 5, w - 10, h - 10);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#fef3c7'; c.font = 'bold 30px "Microsoft YaHei", sans-serif';
    c.fillText('语言科技实验室 · AI 智慧语料库', x + w * 0.5, y + 54);
    c.fillStyle = '#e2e8f0'; c.font = 'bold 15px "Microsoft YaHei", sans-serif';
    c.fillText('东盟多语种智能同传 · 语音识别与大语言模型实训空间', x + w * 0.5, y + 102);
    c.fillStyle = '#93c5fd'; c.font = '13px "Microsoft YaHei", sans-serif';
    c.fillText('ZH ⇄ EN ⇄ VI ⇄ TH ⇄ MS · REALTIME NEURAL TRANSLATION', x + w * 0.5, y + 136);
  });

  // 40k. 语言科技实验室 AI 交互立屏
  reg('lab_lang_kiosk', 8, 5840, 220, 280, (c, x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, '#0b2a66'); g.addColorStop(0.6, '#1a56bd'); g.addColorStop(1, '#0d1f47');
    c.fillStyle = g; c.fillRect(x, y, w, h);
    c.strokeStyle = '#7dd3fc'; c.lineWidth = 4; c.strokeRect(x + 4, y + 4, w - 8, h - 8);
    c.fillStyle = '#bae6fd'; c.beginPath(); c.arc(x + w * 0.5, y + 96, 42, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#1e3a8a'; c.beginPath(); c.arc(x + w * 0.5 - 14, y + 92, 6, 0, Math.PI * 2); c.arc(x + w * 0.5 + 14, y + 92, 6, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#1e3a8a'; c.lineWidth = 3; c.beginPath(); c.arc(x + w * 0.5, y + 102, 16, 0.2, Math.PI - 0.2); c.stroke();
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#ffffff'; c.font = 'bold 20px "Microsoft YaHei", sans-serif';
    c.fillText('AI 语音助手', x + w * 0.5, y + 178);
    c.fillStyle = '#fde68a'; c.font = 'bold 13px "Microsoft YaHei", sans-serif';
    c.fillText('数科院语言科技中心', x + w * 0.5, y + 214);
    c.fillStyle = '#7dd3fc'; c.font = '12px "Microsoft YaHei", sans-serif';
    c.fillText('点击语音交互 ●', x + w * 0.5, y + 248);
  });

  // 40l. 语言科技实验室实木通顶书架展示墙纹理
  reg('lab_wood_shelf', 240, 5840, 480, 280, (c, x, y, w, h) => {
    c.fillStyle = '#7c4c28'; c.fillRect(x, y, w, h);
    const cols = 4, rows = 4;
    const cw = (w - 20) / cols, rh = (h - 20) / rows;
    const itemCols = ['#e8dfd1', '#d97706', '#2563eb', '#dc2626', '#f59e0b', '#059669', '#f8fafc', '#9333ea'];
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const nx = x + 10 + col * cw + 4, ny = y + 10 + r * rh + 4;
        const nw = cw - 8, nh = rh - 8;
        c.fillStyle = '#5a3418'; c.fillRect(nx, ny, nw, nh);
        // 暖色射灯顶晕
        c.fillStyle = 'rgba(255,220,145,0.22)'; c.fillRect(nx, ny, nw, 12);
        // 书籍/奖杯/工艺摆件
        let bx = nx + 6;
        for (let k = 0; k < 6 && bx < nx + nw - 12; k++) {
          const bw = 8 + ((r * 5 + col * 3 + k * 7) % 10);
          const bh = nh * (0.55 + ((r + col + k) % 4) * 0.09);
          c.fillStyle = itemCols[(r * 7 + col * 5 + k) % itemCols.length];
          c.fillRect(bx, ny + nh - bh - 2, bw - 2, bh);
          bx += bw + 1;
        }
      }
    }
  });

  // 40m. 碳中和储能与能源互联网机柜正面板纹理（实拍金属灰柜门 + 液晶监控表 + 指示灯）
  reg('lab_rack_front', 732, 5840, 280, 280, (c, x, y, w, h) => {
    c.fillStyle = '#cbd2d9'; c.fillRect(x, y, w, h);
    c.strokeStyle = '#64748b'; c.lineWidth = 5; c.strokeRect(x + 4, y + 4, w - 8, h - 8);
    // 顶部品牌铭牌与状态灯
    c.fillStyle = '#1e293b'; c.fillRect(x + 20, y + 18, w - 40, 34);
    c.fillStyle = '#38bdf8'; c.font = 'bold 14px "Microsoft YaHei", sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('能源互联网微电网柜', x + w * 0.5, y + 35);
    // 三色运行指示灯
    const leds = ['#22c55e', '#22c55e', '#eab308', '#38bdf8'];
    leds.forEach((lc, i) => {
      c.fillStyle = lc; c.beginPath(); c.arc(x + 50 + i * 26, y + 74, 6, 0, Math.PI * 2); c.fill();
    });
    // 数字监控触摸屏
    c.fillStyle = '#0f172a'; c.fillRect(x + 28, y + 96, w - 56, 72);
    c.strokeStyle = '#38bdf8'; c.lineWidth = 2; c.strokeRect(x + 28, y + 96, w - 56, 72);
    c.fillStyle = '#4ade80'; c.font = 'bold 13px monospace';
    c.fillText('380V  50.0Hz  PF 0.99', x + w * 0.5, y + 122);
    c.fillStyle = '#7dd3fc';
    c.fillText('GRID SYNC: NORMAL', x + w * 0.5, y + 148);
    // 下部百叶散热栅格
    c.fillStyle = '#475569';
    for (let ly = y + 188; ly < y + 256; ly += 10) {
      c.fillRect(x + 30, ly, w - 60, 4);
    }
  });

  // 41. 2026 官方《吉美楼墙绘方案》四大主题长卷 + 穿楼隧道口「快乐学习 / 健康成长」三角墙绘（y=6152..7156）
  // 41a. 01 自然美（广西风雨桥 + 橙日 + 自然美 + 白色礼堂 + ART 艺术字 + 师生群像 + 红瓦拱窗楼 + 梯田绿波）
  reg('mural_01_ziran', 8, 6152, 1008, 192, (c, x, y, w, h) => {
    const bg = c.createLinearGradient(x, y, x + w, y + h);
    bg.addColorStop(0, '#f3f7fb'); bg.addColorStop(0.5, '#dbeeff'); bg.addColorStop(1, '#e8f5e9');
    c.fillStyle = bg; c.fillRect(x, y, w, h);
    // 底部柔和绿蓝波浪带
    c.fillStyle = '#7bd389';
    c.beginPath(); c.moveTo(x, y + h);
    c.quadraticCurveTo(x + w * 0.25, y + h - 48, x + w * 0.55, y + h - 22);
    c.quadraticCurveTo(x + w * 0.80, y + h - 68, x + w, y + h - 18);
    c.lineTo(x + w, y + h); c.closePath(); c.fill();
    // 1) 广西风雨桥（侗族三亭连廊木桥）
    c.fillStyle = '#c8834b';
    c.fillRect(x + 14, y + h - 46, 150, 26);
    c.fillStyle = '#8b4e27';
    for (let k = 0; k < 3; k++) {
      const px = x + 36 + k * 48;
      c.fillRect(px - 10, y + h - 82, 20, 38);
      for (let tier = 0; tier < 3; tier++) {
        c.beginPath();
        c.moveTo(px - 22 + tier * 4, y + h - 76 - tier * 14);
        c.lineTo(px, y + h - 92 - tier * 14);
        c.lineTo(px + 22 - tier * 4, y + h - 76 - tier * 14);
        c.closePath(); c.fill();
      }
    }
    // 橙红夕阳与「自然美」艺术字
    c.fillStyle = '#f97316';
    c.beginPath(); c.arc(x + 195, y + 66, 26, 0, Math.PI * 2); c.fill();
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#1e3a5f'; c.font = 'bold 24px "KaiTi", "Microsoft YaHei", serif';
    c.fillText('自然美', x + 195, y + 66);
    // 2) 白色校园地标剪影 + 蓝绸丝带
    c.fillStyle = '#94c5eb';
    c.fillRect(x + 245, y + h - 86, 68, 56);
    c.fillStyle = '#ffffff';
    c.fillRect(x + 255, y + h - 106, 48, 22);
    // 3) 多彩「ART」立体字母块
    const artCols = ['#ef4444', '#f59e0b', '#10b981'];
    ['A', 'R', 'T'].forEach((ch, idx) => {
      c.fillStyle = artCols[idx];
      c.font = '900 62px "Arial Black", sans-serif';
      c.fillText(ch, x + 392 + idx * 42, y + h - 54);
    });
    // 4) 师生艺术共创彩球区
    c.fillStyle = '#fb923c'; c.beginPath(); c.arc(x + 568, y + 96, 36, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fde047'; c.beginPath(); c.arc(x + 586, y + 84, 20, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#38bdf8'; c.beginPath(); c.arc(x + 550, y + 108, 18, 0, Math.PI * 2); c.fill();
    // 5) 红瓦暖黄拱窗教学建筑
    c.fillStyle = '#e5a976'; c.fillRect(x + 675, y + 54, 134, 102);
    c.fillStyle = '#c2410c';
    c.beginPath(); c.moveTo(x + 665, y + 58); c.lineTo(x + 742, y + 20); c.lineTo(x + 819, y + 58); c.closePath(); c.fill();
    c.fillStyle = '#fef3c7';
    for (let wi = 0; wi < 5; wi++) c.fillRect(x + 690 + wi * 23, y + 76, 13, 28);
    // 6) 右端橙红浪花与青翠山坡
    c.fillStyle = '#fb923c';
    c.beginPath(); c.moveTo(x + 870, y + h - 22);
    c.quadraticCurveTo(x + 935, y + 36, x + 995, y + h - 18);
    c.closePath(); c.fill();
    c.strokeStyle = '#0ea5e9'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(x + 12, y + h - 8); c.lineTo(x + w - 12, y + h - 8); c.stroke();
  });

  // 41b. 02 数学美（竖排数学美 + 几何城市 + MATH 彩色字 + DNA/维特鲁威人/红色大π/原子轨 + 机械臂绘画 + 新能源车线框）
  reg('mural_02_shuxue', 8, 6352, 1008, 192, (c, x, y, w, h) => {
    const bg = c.createLinearGradient(x, y, x + w, y);
    bg.addColorStop(0, '#fef3c7'); bg.addColorStop(0.45, '#e0f2fe'); bg.addColorStop(1, '#f1f5f9');
    c.fillStyle = bg; c.fillRect(x, y, w, h);
    // 左侧竖排「数学美」
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#1e293b'; c.font = '900 32px "Microsoft YaHei", sans-serif';
    c.fillText('数', x + 48, y + 50); c.fillText('学', x + 48, y + 92); c.fillText('美', x + 48, y + 134);
    // 几何城市剪影
    const bCols = ['#38bdf8', '#fb923c', '#34d399', '#818cf8'];
    for (let i = 0; i < 6; i++) {
      c.fillStyle = bCols[i % 4];
      const bh = 62 + (i % 3) * 28;
      c.fillRect(x + 96 + i * 20, y + h - bh - 12, 16, bh);
    }
    // 「MATH」多彩倾斜艺术字
    c.save();
    c.translate(x + 286, y + 92); c.rotate(-0.18);
    ['M', 'A', 'T', 'H'].forEach((ch, idx) => {
      c.fillStyle = ['#ec4899', '#8b5cf6', '#06b6d4', '#f59e0b'][idx];
      c.font = '900 56px "Arial Black", sans-serif';
      c.fillText(ch, (idx - 1.5) * 34, (idx % 2) * 10 - 6);
    });
    c.restore();
    // 中段核心蓝框：DNA 双螺旋 + 维特鲁威人圆环 + 红色大 π + 原子轨道
    c.fillStyle = '#5bb7e8'; c.fillRect(x + 412, y + 16, 232, h - 32);
    c.strokeStyle = '#ffffff'; c.lineWidth = 3; c.strokeRect(x + 416, y + 20, 224, h - 40);
    // DNA
    c.strokeStyle = '#fde047'; c.lineWidth = 3;
    for (let dy = 0; dy < 120; dy += 12) {
      const ox = Math.sin(dy * 0.08) * 14;
      c.beginPath(); c.moveTo(x + 448 - ox, y + 36 + dy); c.lineTo(x + 448 + ox, y + 36 + dy); c.stroke();
    }
    // 维特鲁威人金环
    c.strokeStyle = '#fef08a'; c.lineWidth = 3;
    c.beginPath(); c.arc(x + 506, y + 96, 30, 0, Math.PI * 2); c.stroke();
    c.strokeRect(x + 482, y + 72, 48, 48);
    // 红色大 π
    c.fillStyle = '#e11d48'; c.font = '900 76px Georgia, serif';
    c.fillText('π', x + 566, y + 98);
    // 原子轨道
    c.strokeStyle = '#f43f5e'; c.lineWidth = 2.2;
    for (let a = 0; a < 3; a++) {
      c.save(); c.translate(x + 616, y + 96); c.rotate(a * Math.PI / 3);
      c.beginPath(); c.ellipse(0, 0, 22, 9, 0, 0, Math.PI * 2); c.stroke(); c.restore();
    }
    // 机械臂执画笔
    c.strokeStyle = '#6366f1'; c.lineWidth = 14; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x + 686, y + 122); c.lineTo(x + 754, y + 84); c.lineTo(x + 812, y + 104); c.stroke();
    c.fillStyle = '#cbd5e1'; c.beginPath(); c.arc(x + 754, y + 84, 12, 0, Math.PI * 2); c.fill();
    // 右侧新能源汽车橙灰线框
    c.strokeStyle = '#f97316'; c.lineWidth = 4;
    c.beginPath();
    c.moveTo(x + 858, y + 138); c.lineTo(x + 876, y + 98); c.lineTo(x + 952, y + 98);
    c.lineTo(x + 986, y + 138); c.closePath(); c.stroke();
    c.fillStyle = '#334155';
    c.beginPath(); c.arc(x + 886, y + 142, 16, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(x + 962, y + 142, 16, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#f59e0b'; c.fillRect(x, y + h - 10, w, 10);
  });

  // 41c. 03 应用美（卫星/芯片/应用美 + 风电光伏新能源 + 欧翼门 CH3OH/BEV 车 + 南宁天际线 + 数字交互大屏 + 商科电脑）
  reg('mural_03_yingyong', 8, 6552, 1008, 192, (c, x, y, w, h) => {
    const bg = c.createLinearGradient(x, y, x, y + h);
    bg.addColorStop(0, '#f0f9ff'); bg.addColorStop(0.65, '#e0f2fe'); bg.addColorStop(1, '#dcfce7');
    c.fillStyle = bg; c.fillRect(x, y, w, h);
    // 卫星 + 芯片圆环 + 「应用美」
    c.strokeStyle = '#10b981'; c.lineWidth = 4;
    c.beginPath(); c.arc(x + 78, y + 92, 34, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = '#f59e0b'; c.lineWidth = 3;
    c.beginPath(); c.arc(x + 78, y + 92, 22, 0, Math.PI * 2); c.stroke();
    c.textAlign = 'left'; c.textBaseline = 'middle';
    c.fillStyle = '#0f766e'; c.font = '900 32px "Microsoft YaHei", sans-serif';
    c.fillText('应用美', x + 126, y + 84);
    c.fillStyle = '#ef4444'; c.font = 'bold 12px Arial, sans-serif';
    c.fillText('Beauty of Applications', x + 128, y + 114);
    // 风力发电机 + 新能源汽车
    c.strokeStyle = '#64748b'; c.lineWidth = 3;
    for (const wx of [266, 304]) {
      c.beginPath(); c.moveTo(x + wx, y + h - 22); c.lineTo(x + wx, y + 54); c.stroke();
      for (let b = 0; b < 3; b++) {
        const a = b * 2.09 + 0.4;
        c.beginPath(); c.moveTo(x + wx, y + 54); c.lineTo(x + wx + Math.cos(a) * 24, y + 54 + Math.sin(a) * 24); c.stroke();
      }
    }
    // 欧翼门 CH3OH / BEV 概念车
    c.strokeStyle = '#475569'; c.lineWidth = 3;
    c.beginPath();
    c.moveTo(x + 372, y + 132); c.lineTo(x + 356, y + 72); c.lineTo(x + 392, y + 94);
    c.lineTo(x + 436, y + 94); c.lineTo(x + 472, y + 72); c.lineTo(x + 456, y + 132); c.closePath(); c.stroke();
    c.textAlign = 'center'; c.fillStyle = '#e11d48'; c.font = '900 18px Arial, sans-serif';
    c.fillText('CH3OH · BEV', x + 414, y + 118);
    // 青绿城市天际线
    const skyCols = ['#0ea5e9', '#14b8a6', '#38bdf8', '#22c55e', '#0284c7'];
    for (let i = 0; i < 8; i++) {
      c.fillStyle = skyCols[i % 5];
      const bh = 48 + ((i * 29) % 72);
      c.fillRect(x + 516 + i * 24, y + h - bh - 16, 18, bh);
    }
    // 数字交互屏幕 + 商科电脑
    c.fillStyle = '#3b82f6'; c.fillRect(x + 742, y + 56, 74, 54);
    c.fillStyle = '#fde047'; c.fillRect(x + 750, y + 66, 26, 32);
    c.fillStyle = '#34d399'; c.fillRect(x + 782, y + 76, 26, 22);
    c.fillStyle = '#f97316'; c.fillRect(x + 876, y + 68, 96, 62);
    c.fillStyle = '#ffffff'; c.fillRect(x + 884, y + 76, 80, 44);
    c.fillStyle = '#0f172a'; c.font = 'bold 14px "Microsoft YaHei", sans-serif';
    c.fillText('智慧数科', x + 924, y + 98);
    c.fillStyle = '#22c55e'; c.fillRect(x, y + h - 10, w, 10);
  });

  // 41d. 04 技术美（竖排技术美 + 书本飞跃学子 + PHP/C++ 代码窗 + 数字画笔 + NEWS 天平 + DNA 科学长廊）
  reg('mural_04_jishu', 8, 6752, 1008, 192, (c, x, y, w, h) => {
    const bg = c.createLinearGradient(x, y, x + w, y);
    bg.addColorStop(0, '#bae6fd'); bg.addColorStop(0.5, '#e0f2fe'); bg.addColorStop(1, '#dcfce7');
    c.fillStyle = bg; c.fillRect(x, y, w, h);
    // 左侧竖排「技术美」
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#0f172a'; c.font = '900 30px "Microsoft YaHei", sans-serif';
    c.fillText('技', x + 44, y + 48); c.fillText('术', x + 44, y + 90); c.fillText('美', x + 44, y + 132);
    // 彩虹音乐飞跃弧线
    c.strokeStyle = '#38bdf8'; c.lineWidth = 10;
    c.beginPath(); c.moveTo(x + 86, y + 148); c.quadraticCurveTo(x + 190, y + 32, x + 286, y + 106); c.stroke();
    c.strokeStyle = '#facc15'; c.lineWidth = 6;
    c.beginPath(); c.moveTo(x + 86, y + 158); c.quadraticCurveTo(x + 190, y + 46, x + 286, y + 116); c.stroke();
    // PHP / C++ 代码窗口
    c.fillStyle = '#1e3a8a'; c.fillRect(x + 312, y + 32, 118, 116);
    c.fillStyle = '#38bdf8'; c.fillRect(x + 312, y + 32, 118, 22);
    c.fillStyle = '#ffffff'; c.font = '900 22px monospace';
    c.fillText('PHP', x + 371, y + 84);
    c.fillStyle = '#4ade80'; c.font = 'bold 16px monospace';
    c.fillText('</ >  C++', x + 371, y + 118);
    // 数字艺术画笔 + NEWS 天平
    c.fillStyle = '#f59e0b'; c.beginPath(); c.arc(x + 506, y + 94, 34, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#ec4899'; c.beginPath(); c.arc(x + 536, y + 74, 18, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#1e293b'; c.fillRect(x + 592, y + 54, 108, 84);
    c.fillStyle = '#f8fafc'; c.fillRect(x + 598, y + 60, 96, 72);
    c.fillStyle = '#0284c7'; c.font = '900 26px Arial, sans-serif';
    c.fillText('NEWS', x + 646, y + 96);
    // 天平
    c.strokeStyle = '#d97706'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(x + 748, y + 52); c.lineTo(x + 748, y + 142); c.stroke();
    c.beginPath(); c.moveTo(x + 716, y + 72); c.lineTo(x + 780, y + 72); c.stroke();
    // 右侧芯片数据流
    c.strokeStyle = '#0ea5e9'; c.lineWidth = 3;
    for (let k = 0; k < 5; k++) {
      c.strokeRect(x + 818 + k * 34, y + 62 + (k % 2) * 18, 24, 52);
    }
    c.fillStyle = '#0284c7'; c.fillRect(x, y + h - 10, w, 10);
  });

  // 41e. 吉美隧道口左侧三角区「快乐学习」+ 右侧三角区「健康成长」（1:1 复刻方案第 6 页实拍图！）
  reg('mural_tri_left', 8, 6952, 496, 196, (c, x, y, w, h) => {
    const bg = c.createLinearGradient(x, y, x + w, y + h);
    bg.addColorStop(0, '#dff4ff'); bg.addColorStop(1, '#f4fbff');
    c.fillStyle = bg; c.fillRect(x, y, w, h);
    // 彩色弧带
    c.fillStyle = '#bae6fd';
    c.beginPath(); c.moveTo(x, y + h); c.lineTo(x, y + 32); c.lineTo(x + w, y + h - 38); c.lineTo(x + w, y + h); c.closePath(); c.fill();
    // 立体蓝白「快乐学习」大字
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '900 76px "Microsoft YaHei", sans-serif';
    c.fillStyle = '#0284c7'; c.fillText('快 乐 学 习', x + w * 0.46 + 4, y + h * 0.56 + 4);
    c.fillStyle = '#7dd3fc'; c.fillText('快 乐 学 习', x + w * 0.46, y + h * 0.56);
    c.strokeStyle = '#0369a1'; c.lineWidth = 3; c.strokeText('快 乐 学 习', x + w * 0.46, y + h * 0.56);
    // 装饰小元素（书本/太阳/画笔）
    c.fillStyle = '#f59e0b'; c.beginPath(); c.arc(x + 42, y + 48, 18, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#ec4899'; c.fillRect(x + 28, y + h - 42, 42, 26);
    c.fillStyle = '#22c55e'; c.fillRect(x + w - 76, y + h - 36, 54, 22);
  });

  reg('mural_tri_right', 516, 6952, 496, 196, (c, x, y, w, h) => {
    const bg = c.createLinearGradient(x, y, x + w, y + h);
    bg.addColorStop(0, '#f4fbff'); bg.addColorStop(1, '#e0f7fa');
    c.fillStyle = bg; c.fillRect(x, y, w, h);
    c.fillStyle = '#bbf7d0';
    c.beginPath(); c.moveTo(x, y + h); c.lineTo(x, y + h - 42); c.lineTo(x + w, y + 28); c.lineTo(x + w, y + h); c.closePath(); c.fill();
    // 立体绿白「健康成长」大字
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '900 76px "Microsoft YaHei", sans-serif';
    c.fillStyle = '#059669'; c.fillText('健 康 成 长', x + w * 0.54 + 4, y + h * 0.56 + 4);
    c.fillStyle = '#6ee7b7'; c.fillText('健 康 成 长', x + w * 0.54, y + h * 0.56);
    c.strokeStyle = '#047857'; c.lineWidth = 3; c.strokeText('健 康 成 长', x + w * 0.54, y + h * 0.56);
    // 装饰博士帽与彩虹飘带
    c.fillStyle = '#6366f1'; c.fillRect(x + w - 82, y + 24, 46, 22);
    c.fillStyle = '#f43f5e'; c.beginPath(); c.arc(x + 56, y + h - 32, 16, 0, Math.PI * 2); c.fill();
  });

  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  // 构建 3D 牌匾四边形顶点缓冲（pos3 + nrm3 + uv2 + emissive1 = 9 float）
  const signVerts = [];
  function pushSignQuadTo(targetArr, cx, cy, cz, w, h, nx, nz, slotId, emissive) {
    const uv = slots[slotId];
    if (!uv) return;
    const l = Math.hypot(nx, nz) || 1;
    const ux = nx / l, uz = nz / l;
    // 右手系中观众面向法线 (-ux,0,-uz) 时的右侧向量 = (-N) × Up = (uz, 0, -ux)
    const rx = uz, rz = -ux;
    const hw = w * 0.5, hh = h * 0.5;
    const em = emissive || 0;
    const p0 = [cx - rx * hw, cy - hh, cz - rz * hw];
    const p1 = [cx + rx * hw, cy - hh, cz + rz * hw];
    const p2 = [cx + rx * hw, cy + hh, cz + rz * hw];
    const p3 = [cx - rx * hw, cy + hh, cz - rz * hw];
    const pushV = (p, u, v) => targetArr.push(p[0], p[1], p[2], ux, 0, uz, u, v, em);
    pushV(p0, uv[0], uv[3]); pushV(p1, uv[2], uv[3]); pushV(p2, uv[2], uv[1]);
    pushV(p0, uv[0], uv[3]); pushV(p2, uv[2], uv[1]); pushV(p3, uv[0], uv[1]);
  }
  function addSignQuad(cx, cy, cz, w, h, nx, nz, slotId, emissive) {
    pushSignQuadTo(signVerts, cx, cy, cz, w, h, nx, nz, slotId, emissive);
  }

  // 顺坡连续彩绘文化墙专用四边形（沿起点 (x0,y0,z0) -> 终点 (x1,y1,z1) 无缝贴合道路坡度，零台阶断层与拐角穿插！）
  function addSlopedSignQuad(x0, y0, z0, x1, y1, z1, h, nx, nz, slotId, emissive) {
    const uv = slots[slotId];
    if (!uv) return;
    const l = Math.hypot(nx, nz) || 1;
    const ux = nx / l, uz = nz / l;
    const em = emissive || 0;
    const rx = uz, rz = -ux;
    let a0 = [x0, y0, z0], a1 = [x1, y1, z1];
    if ((x1 - x0) * rx + (z1 - z0) * rz < 0) {
      a0 = [x1, y1, z1];
      a1 = [x0, y0, z0];
    }
    const p0 = [a0[0], a0[1], a0[2]];
    const p1 = [a1[0], a1[1], a1[2]];
    const p2 = [a1[0], a1[1] + h, a1[2]];
    const p3 = [a0[0], a0[1] + h, a0[2]];
    const pushV = (p, u, v) => signVerts.push(p[0], p[1], p[2], ux, 0, uz, u, v, em);
    pushV(p0, uv[0], uv[3]); pushV(p1, uv[2], uv[3]); pushV(p2, uv[2], uv[1]);
    pushV(p0, uv[0], uv[3]); pushV(p2, uv[2], uv[1]); pushV(p3, uv[0], uv[1]);
  }

  // 变高梯形/三角形彩绘墙专用四边形（支持左右不等高 h0->h1 与长卷连续子区间 UV uFrac0..uFrac1）
  function addTrapezoidSignQuad(x0, y0, z0, h0, x1, y1, z1, h1, nx, nz, slotId, emissive, uFrac0, uFrac1) {
    const uv = slots[slotId];
    if (!uv) return;
    const l = Math.hypot(nx, nz) || 1;
    const ux = nx / l, uz = nz / l;
    const em = emissive || 0;
    const rx = uz, rz = -ux;
    let a0 = [x0, y0, z0], a1 = [x1, y1, z1];
    let ha = h0, hb = h1;
    const f0 = (uFrac0 !== undefined) ? uFrac0 : 0.0;
    const f1 = (uFrac1 !== undefined) ? uFrac1 : 1.0;
    if ((x1 - x0) * rx + (z1 - z0) * rz < 0) {
      a0 = [x1, y1, z1]; a1 = [x0, y0, z0];
      ha = h1; hb = h0;
    }
    const u0 = uv[0] + (uv[2] - uv[0]) * f0;
    const u1 = uv[0] + (uv[2] - uv[0]) * f1;
    const p0 = [a0[0], a0[1], a0[2]];
    const p1 = [a1[0], a1[1], a1[2]];
    const p2 = [a1[0], a1[1] + hb, a1[2]];
    const p3 = [a0[0], a0[1] + ha, a0[2]];
    const pushV = (p, u, v) => signVerts.push(p[0], p[1], p[2], ux, 0, uz, u, v, em);
    pushV(p0, u0, uv[3]); pushV(p1, u1, uv[3]); pushV(p2, u1, uv[1]);
    pushV(p0, u0, uv[3]); pushV(p2, u1, uv[1]); pushV(p3, u0, uv[1]);
  }

  return {
    tex,
    slots,
    signVerts,
    addSignQuad,
    pushSignQuadTo,
    addSlopedSignQuad,
    addTrapezoidSignQuad,
    uploadBuffer() {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(signVerts), gl.STATIC_DRAW);
      return { buf, count: signVerts.length / 9 };
    }
  };
};
