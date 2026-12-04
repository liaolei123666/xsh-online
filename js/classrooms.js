'use strict';
/* 11 间实拍风格 3D 校园教室/实验室/食堂/图书馆室内系统（独立室内渲染管线，不破坏室外管线）
   1. lab          —— 吉芯 6号实验楼 · 专业课机房
   2. auto_sim     —— 吉芯 6号实验楼 · 智能汽车与虚拟仿真实验室（三联屏6-DOF驾驶座舱 + 蓝白六边形无人车沙盘）
   3. ind_iot      —— 吉芯 6号实验楼 · 工业互联网与机器人实验室（白色六轴机械臂工作站 + 橙黑AGV移动机器人 + 智能产线）
   4. carbon_net   —— 吉芯 6号实验楼 · 碳中和能源与网联安全实验室（蓝地坪微电网储能机柜 + 黄红隔离柱 + 绿白六边形协作桌）
   5. supercompute —— 吉美 综合楼 · 超算中心实验室（蓝紫霓虹LED吊顶 + 弧形巨幕大屏 + 白色蛋壳胶囊座舱）
   6. vr_mocap     —— 吉美 综合楼 · VR与动作捕捉实验室（数字文旅蓝光VR体验区 + 红外相机桁架动作捕捉区）
   7. lang_tech    —— 吉美 综合楼 · 语言科技实验室（通顶实木书架墙 + 米白L形沙发 + AI数字人交互立屏）
   8. biz_hci      —— 吉美 综合楼 · 人机交互与商科实验室（阶梯木地板 + 双屏白桌阵列 + 大数据分析屏）
   9. lecture      —— 吉贤 2号教学楼 · 101 阶梯合堂大教室
   10. seminar     —— 吉智 3号教学楼 · 202 智慧多媒体小教室
   11. canteen / library —— 校园食堂大厅 & 吉星图书馆阅览大厅 */
window.XSH = window.XSH || {};

window.XSH.createClassrooms = function (gl, signage, world) {
  function pushTri(buf, a, b, c, n, col, style, paramY) {
    const st = style || 0, py = paramY || 0;
    const w0 = [a[0] + a[2], a[1]], w1 = [b[0] + b[2], b[1]], w2 = [c[0] + c[2], c[1]];
    buf.push(
      a[0], a[1], a[2], n[0], n[1], n[2], col[0], col[1], col[2], 0, 0, w0[0], w0[1], st, py,
      b[0], b[1], b[2], n[0], n[1], n[2], col[0], col[1], col[2], 0, 0, w1[0], w1[1], st, py,
      c[0], c[1], c[2], n[0], n[1], n[2], col[0], col[1], col[2], 0, 0, w2[0], w2[1], st, py
    );
  }
  function pushQuad(buf, p0, p1, p2, p3, n, col, style, paramY) {
    pushTri(buf, p0, p1, p2, n, col, style, paramY);
    pushTri(buf, p0, p2, p3, n, col, style, paramY);
  }
  function addAABB(buf, x0, y0, z0, x1, y1, z1, col, style, paramY) {
    const st = style || 0, py = paramY || 0;
    pushQuad(buf, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], col, st, py);
    pushQuad(buf, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], col, st, py);
    pushQuad(buf, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], col, st, py);
    pushQuad(buf, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], col, st, py);
    pushQuad(buf, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], col, st, py);
    pushQuad(buf, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], col, st, py);
  }

  function uploadRoomBuffers(staticVerts, signVerts) {
    const staticBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, staticBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(staticVerts), gl.STATIC_DRAW);
    const signBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, signBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(signVerts), gl.STATIC_DRAW);
    return {
      staticBuf, staticCount: staticVerts.length / world.STRIDE,
      signBuf, signCount: signVerts.length / 9
    };
  }

  function resolveAABBList(x, z, r, bounds, boxes) {
    let rx = Math.max(bounds.x0 + r, Math.min(bounds.x1 - r, x));
    let rz = Math.max(bounds.z0 + r, Math.min(bounds.z1 - r, z));
    for (let iter = 0; iter < 3; iter++) {
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i];
        const cx = Math.max(b.x0, Math.min(b.x1, rx));
        const cz = Math.max(b.z0, Math.min(b.z1, rz));
        const dx = rx - cx, dz = rz - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 < r * r) {
          if (d2 > 1e-6) {
            const d = Math.sqrt(d2);
            rx += (dx / d) * (r - d);
            rz += (dz / d) * (r - d);
          } else {
            const dl = Math.abs(rx - b.x0), dr = Math.abs(b.x1 - rx);
            const dt = Math.abs(rz - b.z0), db = Math.abs(b.z1 - rz);
            const m = Math.min(dl, dr, dt, db);
            if (m === dl) rx = b.x0 - r;
            else if (m === dr) rx = b.x1 + r;
            else if (m === dt) rz = b.z0 - r;
            else rz = b.z1 + r;
          }
        }
      }
    }
    return [rx, rz];
  }

  /* ================================================================
     1. 专业课机房 (lab) —— 对应吉芯 6号实验楼
     ================================================================ */
  function buildLabRoom() {
    const V = [], S = [], boxes = [];
    const bounds = { x0: -5.6, x1: 5.6, z0: -7.4, z1: 5.4 };
    const H = 3.35;
    // 暖棕实木地板 [8, 3] + 白色吊顶 + 四周墙体
    addAABB(V, -5.8, -0.15, -7.6, 5.8, 0.0, 5.6, [0.64, 0.45, 0.28], 8, 3);
    addAABB(V, -5.8, H, -7.6, 5.8, H + 0.18, 5.6, [0.95, 0.96, 0.97], 0, 0);
    // 前墙暖黄装饰墙面（实拍图 #1）+ 两侧白墙 + 后墙
    addAABB(V, -5.8, 0, -7.6, 5.8, H, -7.4, [0.88, 0.72, 0.42], 0, 0);
    addAABB(V, -5.8, 0, 5.4, 5.8, H, 5.6, [0.93, 0.94, 0.95], 0, 0);
    addAABB(V, -5.8, 0, -7.6, -5.6, H, 5.6, [0.92, 0.93, 0.95], 0, 0);
    addAABB(V, 5.6, 0, -7.6, 5.8, H, 5.6, [0.92, 0.93, 0.95], 0, 0);

    // 左侧灰蓝窗帘 + 采光窗框
    for (let z = -5.6; z <= 3.6; z += 3.0) {
      addAABB(V, -5.58, 1.0, z - 1.1, -5.52, 2.85, z + 1.1, [0.76, 0.88, 0.98], 5, 0.75);
      addAABB(V, -5.55, 0.35, z - 1.35, -5.42, 2.95, z - 1.02, [0.50, 0.56, 0.65], 0, 0);
      addAABB(V, -5.55, 0.35, z + 1.02, -5.42, 2.95, z + 1.35, [0.50, 0.56, 0.65], 0, 0);
    }
    // 右墙红木框名人格言牌 + 走廊出口门
    if (signage) {
      signage.pushSignQuadTo(S, 5.56, 1.88, -2.0, 0.78, 1.26, -1, 0, 'motto_portrait', 0.12);
      signage.pushSignQuadTo(S, 5.56, 1.88, 2.0, 0.78, 1.26, -1, 0, 'motto_portrait', 0.12);
    }
    // 后方/右后木质出口门
    addAABB(V, 3.6, 0, 5.32, 4.9, 2.25, 5.42, [0.46, 0.30, 0.18], 0, 0);
    addAABB(V, 3.55, 2.25, 5.28, 4.95, 2.55, 5.42, [0.10, 0.62, 0.32], 5, 0.85);

    // 前墙讲台黑板 + 圆形挂钟 + 左右黑色壁挂音箱 + 教师主机桌
    if (signage) {
      signage.pushSignQuadTo(S, 0, 1.72, -7.36, 4.2, 1.35, 0, 1, 'chalkboard_front', 0.25);
    }
    addAABB(V, 2.65, 2.65, -7.38, 3.05, 3.05, -7.32, [0.95, 0.96, 0.97], 0, 0); // 挂钟
    addAABB(V, -4.2, 2.55, -7.38, -3.85, 3.02, -7.12, [0.12, 0.13, 0.15], 0, 0); // 左音箱
    addAABB(V, 3.85, 2.55, -7.38, 4.2, 3.02, -7.12, [0.12, 0.13, 0.15], 0, 0);   // 右音箱
    addAABB(V, -1.2, 0, -6.4, 1.2, 0.85, -5.6, [0.82, 0.76, 0.66], 0, 0);
    boxes.push({ x0: -1.25, x1: 1.25, z0: -6.45, z1: -5.55 });

    // 天花板两列发光平板 LED 面板灯 + 中央吸顶空调 + 投影仪（实拍图 #1）
    for (const lx of [-2.4, 2.4]) {
      for (const lz of [-5.2, -2.4, 0.4, 3.2]) {
        addAABB(V, lx - 0.65, H - 0.05, lz - 0.28, lx + 0.65, H, lz + 0.28, [1.0, 0.99, 0.95], 5, 1.55);
      }
    }
    addAABB(V, -0.55, H - 0.12, -2.6, 0.55, H, -1.5, [0.88, 0.90, 0.92], 0, 0); // 吸顶空调
    addAABB(V, -0.22, H - 0.45, -4.6, 0.22, H - 0.28, -4.25, [0.92, 0.93, 0.95], 0, 0); // 吊装投影仪

    // 3 列 × 4 排电脑桌（实拍图 #1 & #2：白钢架 + 浅橡木桌面 + 左侧白百叶机箱柜 + 红色编号小牌 + 联想黑屏相院壁纸 + 键鼠 + 浅木方凳）
    const colXs = [-3.65, 0.0, 3.65];
    const rowZs = [-4.2, -2.1, 0.0, 2.1];
    const deskTop = [0.88, 0.83, 0.73], frameW = [0.92, 0.93, 0.94], darkPC = [0.11, 0.12, 0.14];
    for (const cx of colXs) {
      for (const rz of rowZs) {
        // 双人联排电脑桌（宽 2.2m，深 0.72m）
        addAABB(V, cx - 1.10, 0.72, rz - 0.36, cx + 1.10, 0.76, rz + 0.36, deskTop, 0, 0);
        addAABB(V, cx - 1.08, 0.0, rz - 0.34, cx - 0.76, 0.72, rz + 0.34, frameW, 0, 0); // 左侧机箱柜
        addAABB(V, cx + 0.02, 0.0, rz - 0.34, cx + 0.34, 0.72, rz + 0.34, frameW, 0, 0); // 右位机箱柜
        addAABB(V, cx + 1.02, 0.0, rz - 0.34, cx + 1.08, 0.72, rz + 0.34, frameW, 0, 0); // 右桌腿
        // 红色机位圆标（实拍图 #2 特征！）
        addAABB(V, cx - 0.96, 0.50, rz + 0.34, cx - 0.84, 0.62, rz + 0.36, [0.86, 0.18, 0.18], 0, 0);
        for (const ox of [-0.52, 0.56]) {
          // 联想黑色显示器 + 底座 + 相思湖壁纸亮屏
          addAABB(V, cx + ox - 0.12, 0.76, rz - 0.24, cx + ox + 0.12, 0.80, rz - 0.10, darkPC, 0, 0);
          addAABB(V, cx + ox - 0.04, 0.80, rz - 0.20, cx + ox + 0.04, 0.92, rz - 0.16, darkPC, 0, 0);
          addAABB(V, cx + ox - 0.28, 0.88, rz - 0.21, cx + ox + 0.28, 1.24, rz - 0.17, darkPC, 0, 0);
          if (signage) {
            signage.pushSignQuadTo(S, cx + ox, 1.06, rz - 0.165, 0.52, 0.32, 0, 1, 'pc_screen_xsh', 0.92);
          }
          // 键盘 & 红轮鼠标
          addAABB(V, cx + ox - 0.22, 0.76, rz - 0.02, cx + ox + 0.16, 0.785, rz + 0.13, [0.14, 0.15, 0.17], 0, 0);
          addAABB(V, cx + ox + 0.22, 0.76, rz + 0.01, cx + ox + 0.30, 0.79, rz + 0.11, [0.14, 0.15, 0.17], 0, 0);
          addAABB(V, cx + ox + 0.25, 0.788, rz + 0.03, cx + ox + 0.27, 0.796, rz + 0.06, [0.92, 0.16, 0.18], 0, 0);
          // 浅木方凳
          addAABB(V, cx + ox - 0.17, 0.42, rz + 0.44, cx + ox + 0.17, 0.46, rz + 0.74, deskTop, 0, 0);
          addAABB(V, cx + ox - 0.15, 0.0, rz + 0.46, cx + ox - 0.11, 0.42, rz + 0.72, frameW, 0, 0);
          addAABB(V, cx + ox + 0.11, 0.0, rz + 0.46, cx + ox + 0.15, 0.42, rz + 0.72, frameW, 0, 0);
        }
        boxes.push({ x0: cx - 1.14, x1: cx + 1.14, z0: rz - 0.40, z1: rz + 0.50 });
      }
    }

    const gpu = uploadRoomBuffers(V, S);
    return {
      id: 'lab',
      name: '吉芯 6号实验楼 · 专业课机房',
      spawn: { x: 1.85, y: 0, z: 4.5, yaw: 0.08, pitch: -0.04 },
      exitPos: { x: 4.25, z: 4.95 },
      bounds,
      floorHeightAt: () => 0,
      resolve: (x, z, r) => resolveAABBList(x, z, r, bounds, boxes),
      interact: (x, z) => {
        if (Math.hypot(x - 4.25, z - 4.95) < 1.85) return { type: 'exit', prompt: '按 [E] 走出吉芯专业课机房' };
        if (z < 2.8 && z > -5.0) {
          return {
            type: 'sit', sitMode: 'type',
            seat: { x, y: 0, z, yaw: 0.0 },
            prompt: '按 [E] 坐下上机写代码（再按 E 或移动起身）',
            msg: '💻 已落座专业课机房！正在数科院云桌面敲代码，可拖动鼠标 360° 查看认真上机的样子~'
          };
        }
        return null;
      },
      light: { dir: [0.15, 0.95, 0.25], sun: [0.84, 0.85, 0.86], sky: [0.64, 0.66, 0.70], gnd: [0.36, 0.33, 0.29], fog: [0.14, 0.15, 0.17] },
      ...gpu
    };
  }

  /* ================================================================
     2. 阶梯合堂大教室 (lecture) —— 对应吉贤 2号教学楼（实拍图 #3）
     ================================================================ */
  function buildLectureRoom() {
    const V = [], S = [], boxes = [];
    const bounds = { x0: -8.6, x1: 8.6, z0: -9.4, z1: 7.4 };
    const H = 5.45;
    const TIERS = 9;
    const stepD = 1.20;
    const stepH = 0.24;
    const tierStartZ = -3.8;

    function floorHeightAt(x, z) {
      if (z < tierStartZ) return 0;
      const idx = Math.min(TIERS - 1, Math.floor((z - tierStartZ) / stepD));
      return (idx + 1) * stepH;
    }

    // 前区平地讲台区 + 天花板
    addAABB(V, -8.8, -0.2, -9.6, 8.8, 0.0, tierStartZ, [0.58, 0.34, 0.20], 8, 3);
    addAABB(V, -8.8, H, -9.6, 8.8, H + 0.2, 7.6, [0.94, 0.93, 0.90], 0, 0);

    // 9 级逐级升高的红棕木纹阶梯地面（中央 2.2m 宽可上下行走台阶过道！）
    const woodFloor = [0.60, 0.36, 0.22];
    const castGrey = [0.66, 0.70, 0.74];
    const oakPanel = [0.82, 0.68, 0.45];
    for (let i = 0; i < TIERS; i++) {
      const z0 = tierStartZ + i * stepD;
      const z1 = (i === TIERS - 1) ? 7.6 : (z0 + stepD);
      const yTop = (i + 1) * stepH;
      addAABB(V, -8.8, -0.2, z0, 8.8, yTop, z1, woodFloor, 8, 3);

      // 左右两大块连排阶梯固定木桌椅（精确还原实拍图 #3 银灰铸铁架 + 暖橡木背板！）
      for (const [bx0, bx1] of [[-8.0, -1.25], [1.25, 8.0]]) {
        const dz = z0 + 0.38;
        // 连续桌面 + 前挡板 + 座椅座面 + 银灰钢架立柱
        addAABB(V, bx0, yTop + 0.70, dz - 0.16, bx1, yTop + 0.74, dz + 0.18, oakPanel, 0, 0);
        addAABB(V, bx0, yTop + 0.20, dz - 0.17, bx1, yTop + 0.70, dz - 0.13, oakPanel, 0, 0);
        addAABB(V, bx0 + 0.05, yTop + 0.40, dz + 0.28, bx1 - 0.05, yTop + 0.45, dz + 0.56, oakPanel, 0, 0);
        addAABB(V, bx0 + 0.05, yTop + 0.45, dz + 0.52, bx1 - 0.05, yTop + 0.80, dz + 0.57, oakPanel, 0, 0);
        for (let px = bx0; px <= bx1 + 0.01; px += 1.35) {
          addAABB(V, px - 0.04, yTop, dz - 0.16, px + 0.04, yTop + 0.76, dz + 0.58, castGrey, 0, 0);
        }
        boxes.push({ x0: bx0 - 0.05, x1: bx1 + 0.05, z0: z0 + 0.16, z1: z0 + 0.98 });
      }
    }

    // 四周墙体：蓝白相间竖条饰面板（实拍图 #3 标志特征！）+ 后墙深灰玻璃隔断门
    addAABB(V, -8.8, 0, -9.6, 8.8, H, -9.4, [0.92, 0.93, 0.95], 0, 0);
    for (let z = -9.2; z < 7.2; z += 1.4) {
      const col = (Math.floor((z + 10) / 1.4) % 2 === 0) ? [0.76, 0.83, 0.88] : [0.95, 0.96, 0.97];
      addAABB(V, -8.8, 0, z, -8.6, H, z + 1.4, col, 0, 0);
      addAABB(V, 8.6, 0, z, 8.8, H, z + 1.4, col, 0, 0);
    }
    // 后墙深灰玻璃隔断门 + 左侧蓝白竖板
    addAABB(V, -8.8, 0, 7.4, -2.6, H, 7.6, [0.84, 0.89, 0.92], 0, 0);
    addAABB(V, 2.6, 0, 7.4, 8.8, H, 7.6, [0.84, 0.89, 0.92], 0, 0);
    addAABB(V, -2.6, 2.16, 7.36, 2.6, H, 7.56, [0.18, 0.22, 0.26], 0, 0);
    for (let gx = -2.2; gx <= 2.2; gx += 0.88) {
      addAABB(V, gx - 0.04, 2.16, 7.32, gx + 0.04, H - 0.3, 7.42, [0.10, 0.12, 0.14], 0, 0);
    }

    // 密集圆形暖白筒灯矩阵（4列 × 5排）+ 左右悬挂 1/2 号液晶屏（实拍图 #3）
    for (const lx of [-6.0, -2.2, 2.2, 6.0]) {
      for (const lz of [-7.0, -3.8, -0.6, 2.6, 5.6]) {
        addAABB(V, lx - 0.20, H - 0.05, lz - 0.20, lx + 0.20, H, lz + 0.20, [1.0, 0.96, 0.86], 5, 1.65);
      }
    }
    // 1号 & 2号双面吊装黑屏
    for (const [sx, slot] of [[-4.8, 'lcd_screen_2'], [4.8, 'lcd_screen_1']]) {
      addAABB(V, sx - 0.05, 4.15, -1.8, sx + 0.05, H, -1.7, [0.18, 0.20, 0.22], 0, 0);
      addAABB(V, sx - 1.15, 3.10, -1.82, sx + 1.15, 4.22, -1.68, [0.10, 0.11, 0.13], 0, 0);
      if (signage) {
        signage.pushSignQuadTo(S, sx, 3.66, -1.67, 2.20, 1.04, 0, 1, slot, 0.85);
        signage.pushSignQuadTo(S, sx, 3.66, -1.83, 2.20, 1.04, 0, -1, slot, 0.85);
      }
    }

    // 前讲台 + 宽幅智能黑板 + 讲台控制台
    addAABB(V, -5.2, 0, -9.2, 5.2, 0.22, -7.2, [0.52, 0.34, 0.22], 0, 0);
    addAABB(V, -0.9, 0.22, -8.0, 0.9, 1.18, -7.35, [0.76, 0.72, 0.66], 0, 0);
    boxes.push({ x0: -0.95, x1: 0.95, z0: -8.05, z1: -7.30 });
    if (signage) {
      signage.pushSignQuadTo(S, 0, 2.25, -9.35, 6.2, 1.65, 0, 1, 'chalkboard_front', 0.32);
    }
    // 前右侧出口门（通回吉贤中层广场）
    addAABB(V, 8.52, 0, -6.6, 8.62, 2.35, -5.1, [0.22, 0.26, 0.32], 0, 0);
    addAABB(V, 8.48, 2.35, -6.6, 8.60, 2.65, -5.1, [0.10, 0.68, 0.34], 5, 0.9);

    const gpu = uploadRoomBuffers(V, S);
    return {
      id: 'lecture',
      name: '吉贤 2号教学楼 · 101 阶梯合堂大教室',
      spawn: { x: 0.0, y: 0, z: -5.4, yaw: Math.PI, pitch: 0.08 },
      exitPos: { x: 7.9, z: -5.85 },
      bounds,
      floorHeightAt,
      resolve: (x, z, r) => resolveAABBList(x, z, r, bounds, boxes),
      interact: (x, z) => {
        if (Math.hypot(x - 7.9, z + 5.85) < 2.0) return { type: 'exit', prompt: '按 [E] 走出吉贤 101 阶梯大教室' };
        if (Math.hypot(x, z + 7.4) < 2.4) return { type: 'podium', prompt: '按 [E] 在 101 阶梯大教室讲台签到听课', msg: '📖 抢到了第一排黄金学霸座！认真听讲中……' };
        return null;
      },
      light: { dir: [0.12, 0.96, 0.22], sun: [0.92, 0.88, 0.80], sky: [0.68, 0.66, 0.64], gnd: [0.38, 0.31, 0.25], fog: [0.15, 0.14, 0.13] },
      ...gpu
    };
  }

  /* ================================================================
     3. 多媒体智慧小教室 (seminar) —— 对应吉智 3号教学楼（实拍图 #4）
     ================================================================ */
  function buildSeminarRoom() {
    const V = [], S = [], boxes = [];
    const bounds = { x0: -5.7, x1: 5.7, z0: -6.4, z1: 5.2 };
    const H = 3.25;
    // 浅灰白反光地砖 [8, 0] + 600x600 吊顶网格 + 四周白墙
    addAABB(V, -5.9, -0.15, -6.6, 5.9, 0.0, 5.4, [0.84, 0.86, 0.88], 8, 0);
    addAABB(V, -5.9, H, -6.6, 5.9, H + 0.16, 5.4, [0.94, 0.95, 0.96], 0, 0);
    addAABB(V, -5.9, 0, -6.6, 5.9, H, -6.4, [0.93, 0.94, 0.96], 0, 0);
    addAABB(V, -5.9, 0, 5.2, 5.9, H, 5.4, [0.93, 0.94, 0.96], 0, 0);
    addAABB(V, -5.9, 0, -6.6, -5.7, H, 5.4, [0.92, 0.93, 0.95], 0, 0);
    addAABB(V, 5.7, 0, -6.6, 5.9, H, 5.4, [0.92, 0.93, 0.95], 0, 0);

    // 右侧深蓝窗帘 + 暗色夜景窗格 + 白色结构立柱上挂红木名人格言牌（实拍图 #4 特征）
    for (let z = -4.6; z <= 3.6; z += 4.0) {
      addAABB(V, 5.64, 0.95, z - 1.5, 5.70, 2.85, z + 1.5, [0.12, 0.16, 0.24], 0, 0);
      addAABB(V, 5.56, 0.30, z - 1.75, 5.68, 2.95, z - 1.38, [0.16, 0.34, 0.56], 0, 0);
      addAABB(V, 5.56, 0.30, z + 1.38, 5.68, 2.95, z + 1.75, [0.16, 0.34, 0.56], 0, 0);
    }
    addAABB(V, 5.35, 0, -0.35, 5.72, H, 0.35, [0.95, 0.96, 0.97], 0, 0);
    if (signage) {
      signage.pushSignQuadTo(S, 5.33, 1.88, 0.0, 0.62, 1.10, -1, 0, 'motto_portrait', 0.14);
      signage.pushSignQuadTo(S, 0, 1.72, -6.36, 4.4, 1.35, 0, 1, 'chalkboard_front', 0.25);
    }

    // 吊顶条形灯管 + 2 台嵌入式四面出风吸顶空调 + 双悬挂带黄标多媒体电视屏（实拍图 #4）
    for (const lx of [-3.2, 0.0, 3.2]) {
      for (const lz of [-4.2, -1.2, 1.8, 4.2]) {
        addAABB(V, lx - 0.10, H - 0.06, lz - 0.62, lx + 0.10, H, lz + 0.62, [1.0, 0.99, 0.97], 5, 1.65);
      }
    }
    for (const lz of [-2.8, 2.2]) {
      addAABB(V, -0.58, H - 0.10, lz - 0.58, 0.58, H, lz + 0.58, [0.90, 0.91, 0.93], 0, 0);
    }
    for (const sx of [-2.6, 2.6]) {
      addAABB(V, sx - 0.04, 2.65, -0.8, sx + 0.04, H, -0.72, [0.18, 0.20, 0.22], 0, 0);
      addAABB(V, sx - 0.82, 1.98, -0.82, sx + 0.82, 2.70, -0.70, [0.13, 0.15, 0.18], 0, 0);
      if (signage) {
        signage.pushSignQuadTo(S, sx, 2.34, -0.69, 1.54, 0.64, 0, 1, 'lcd_screen_ylw', 0.80);
        signage.pushSignQuadTo(S, sx, 2.34, -0.83, 1.54, 0.64, 0, -1, 'lcd_screen_ylw', 0.80);
      }
    }

    // 3 列 × 4 排双人浅橡木圆角课桌 + 灰色网孔塑料钢架椅（实拍图 #4）
    const deskTop = [0.89, 0.82, 0.68], legGrey = [0.68, 0.70, 0.74], chairGrey = [0.60, 0.63, 0.68];
    const colXs = [-3.6, 0.0, 3.6];
    const rowZs = [-3.6, -1.6, 0.4, 2.4];
    for (const cx of colXs) {
      for (const rz of rowZs) {
        addAABB(V, cx - 0.98, 0.72, rz - 0.28, cx + 0.98, 0.76, rz + 0.28, deskTop, 0, 0);
        addAABB(V, cx - 0.92, 0.56, rz - 0.22, cx + 0.92, 0.72, rz + 0.20, legGrey, 0, 0);
        for (const lx of [-0.90, 0.0, 0.90]) {
          addAABB(V, cx + lx - 0.03, 0, rz - 0.22, cx + lx + 0.03, 0.72, rz + 0.22, legGrey, 0, 0);
        }
        for (const ox of [-0.46, 0.46]) {
          addAABB(V, cx + ox - 0.20, 0.42, rz + 0.36, cx + ox + 0.20, 0.46, rz + 0.70, chairGrey, 0, 0);
          addAABB(V, cx + ox - 0.20, 0.46, rz + 0.66, cx + ox + 0.20, 0.86, rz + 0.71, chairGrey, 0, 0);
          addAABB(V, cx + ox - 0.18, 0, rz + 0.38, cx + ox - 0.14, 0.42, rz + 0.68, legGrey, 0, 0);
          addAABB(V, cx + ox + 0.14, 0, rz + 0.38, cx + ox + 0.18, 0.42, rz + 0.68, legGrey, 0, 0);
        }
        boxes.push({ x0: cx - 1.02, x1: cx + 1.02, z0: rz - 0.32, z1: rz + 0.46 });
      }
    }

    // 出口门（左前角）
    addAABB(V, -5.72, 0, -5.6, -5.62, 2.25, -4.3, [0.32, 0.36, 0.42], 0, 0);
    addAABB(V, -5.70, 2.25, -5.6, -5.60, 2.55, -4.3, [0.10, 0.68, 0.34], 5, 0.9);

    const gpu = uploadRoomBuffers(V, S);
    return {
      id: 'seminar',
      name: '吉智 3号教学楼 · 202 智慧多媒体小教室',
      spawn: { x: -1.8, y: 0, z: -4.8, yaw: Math.PI - 0.12, pitch: -0.04 },
      exitPos: { x: -5.1, z: -4.95 },
      bounds,
      floorHeightAt: () => 0,
      resolve: (x, z, r) => resolveAABBList(x, z, r, bounds, boxes),
      interact: (x, z) => {
        if (Math.hypot(x + 5.1, z + 4.95) < 1.85) return { type: 'exit', prompt: '按 [E] 走出吉智 202 智慧小教室' };
        if (z > -4.2 && z < 3.4) {
          return {
            type: 'sit', sitMode: 'study',
            seat: { x, y: 0, z, yaw: 0.0 },
            prompt: '按 [E] 坐下听课记笔记（再按 E 或移动起身）',
            msg: '📝 已落座吉智 202 智慧小教室认真听课记笔记！拖动鼠标可多角度查看学习姿态~'
          };
        }
        return null;
      },
      light: { dir: [0.18, 0.94, 0.28], sun: [0.90, 0.92, 0.94], sky: [0.72, 0.74, 0.78], gnd: [0.42, 0.43, 0.45], fog: [0.16, 0.18, 0.20] },
      ...gpu
    };
  }

  /* ================================================================
     4. 校园食堂大厅内景 (canteen) —— 1:1 复刻实拍图 #1/#2/#3（文和/乐达餐饮）
        - 暖灰哑光大地砖 + 档口前醒目黄色一米排队方格线
        - 浅橡木打饭台 + 扇形「诚信/友善」牌 + 玻璃挡板 + 刷卡机 + 「潮汕汤粉世家 / 传香老友粉 / 烧鸭饭大众快餐」亮灯招牌
        - 白色/柠檬黄/浅粉木色餐椅 + 米白餐桌与蓝色桌面垃圾桶 + 悬浮条形LED吊顶岛与红色消防管 + 红色饮料冰柜
     ================================================================ */
  function buildCanteenRoom() {
    const V = [], S = [], boxes = [];
    const bounds = { x0: -9.8, x1: 9.8, z0: -8.6, z1: 8.6 };
    const H = 4.15;

    // 1. 暖灰大地砖 [8, 0] + 明亮高挑天花板 + 四周墙体
    addAABB(V, -10.0, -0.18, -8.8, 10.0, 0.0, 8.8, [0.54, 0.53, 0.50], 8, 0);
    addAABB(V, -10.0, H, -8.8, 10.0, H + 0.18, 8.8, [0.94, 0.94, 0.92], 0, 0);
    addAABB(V, -10.0, 0, -8.8, 10.0, H, -8.6, [0.92, 0.90, 0.86], 0, 0);
    addAABB(V, -10.0, 0, 8.6, 10.0, H, 8.8, [0.92, 0.91, 0.89], 0, 0);
    addAABB(V, -10.0, 0, -8.8, -9.8, H, 8.8, [0.92, 0.91, 0.88], 0, 0);
    addAABB(V, 9.8, 0, -8.8, 10.0, H, 8.8, [0.92, 0.91, 0.88], 0, 0);

    // 2. 顶部实拍同款：悬浮白色长方/圆形轻钢吊顶灯岛 + 嵌入条形冷白LED灯管 + 暗红消防喷淋管 + 四面吸顶空调！
    for (const [cx, cz] of [[-4.2, -1.8], [4.2, -1.8], [-4.2, 4.0], [4.2, 4.0]]) {
      addAABB(V, cx - 2.3, H - 0.58, cz - 1.5, cx + 2.3, H - 0.42, cz + 1.5, [0.94, 0.93, 0.90], 0, 0);
      addAABB(V, cx - 2.35, H - 0.44, cz - 1.55, cx + 2.35, H - 0.40, cz + 1.55, [0.76, 0.62, 0.44], 0, 0);
      for (const lx of [-1.2, 0.0, 1.2]) {
        addAABB(V, cx + lx - 0.14, H - 0.61, cz - 1.15, cx + lx + 0.14, H - 0.56, cz + 1.15, [0.98, 0.99, 1.0], 5, 1.65);
      }
    }
    // 红色消防管道与白色横梁
    for (const pz of [-5.2, 1.2, 6.2]) {
      addAABB(V, -9.8, H - 0.20, pz - 0.05, 9.8, H - 0.12, pz + 0.05, [0.78, 0.16, 0.16], 0, 0);
    }
    for (const [ax, az] of [[0, -2.0], [0, 3.8]]) {
      addAABB(V, ax - 0.60, H - 0.18, az - 0.60, ax + 0.60, H, az + 0.60, [0.90, 0.91, 0.93], 0, 0);
    }

    // 3. 暖米黄贴砖结构方柱（带深灰竖向包边线，实拍图 #2）
    for (const [px, pz] of [[-4.8, 1.0], [4.8, 1.0]]) {
      addAABB(V, px - 0.42, 0, pz - 0.42, px + 0.42, H, pz + 0.42, [0.88, 0.83, 0.72], 0, 0);
      addAABB(V, px - 0.44, 0, pz - 0.44, px - 0.38, H, pz - 0.38, [0.22, 0.24, 0.26], 0, 0);
      addAABB(V, px + 0.38, 0, pz + 0.38, px + 0.44, H, pz + 0.44, [0.22, 0.24, 0.26], 0, 0);
      boxes.push({ x0: px - 0.46, x1: px + 0.46, z0: pz - 0.46, z1: pz + 0.46 });
    }

    // 4. 北侧主档口（z = -8.6 .. -6.8）：「文和·潮汕汤粉世家 (A11)」+「传香老友粉 · 柳州螺蛳粉 (A12)」
    const oakCounter = [0.74, 0.59, 0.41], quartzTop = [0.95, 0.95, 0.94], steelCol = [0.76, 0.79, 0.82];
    addAABB(V, -9.2, 0, -8.5, 9.2, 0.96, -6.9, oakCounter, 0, 0);
    addAABB(V, -9.2, 0.96, -8.5, 9.2, 1.04, -6.82, quartzTop, 0, 0);
    // 后厨明亮灯带与不锈钢取餐架 + 玻璃立柱 + 黑色刷卡POS机
    addAABB(V, -9.0, 2.35, -8.4, 9.0, 2.48, -7.2, [1.0, 0.98, 0.92], 5, 1.4);
    for (let sx = -8.0; sx <= 8.0; sx += 2.65) {
      addAABB(V, sx - 0.05, 1.04, -6.95, sx + 0.05, 2.35, -6.85, steelCol, 0, 0);
      addAABB(V, sx + 0.65, 1.04, -7.08, sx + 0.92, 1.30, -6.88, [0.14, 0.16, 0.20], 0, 0); // POS 刷卡机
      addAABB(V, sx + 0.70, 1.14, -6.87, sx + 0.87, 1.25, -6.85, [0.35, 0.78, 1.0], 5, 1.0); // 刷卡蓝屏
    }
    // 顶挂发光档口灯箱 + 柜台前「诚信·友善」扇形牌（实拍图 #1）
    addAABB(V, -9.2, 2.35, -7.05, 9.2, 3.65, -6.82, [0.95, 0.96, 0.97], 0, 0);
    if (signage) {
      signage.pushSignQuadTo(S, -4.4, 3.00, -6.80, 8.2, 1.26, 0, 1, 'canteen_wenhe_1', 0.95);
      signage.pushSignQuadTo(S,  4.4, 3.00, -6.80, 8.2, 1.26, 0, 1, 'canteen_wenhe_2', 0.95);
      for (const fx of [-6.0, -2.0, 2.0, 6.0]) {
        signage.pushSignQuadTo(S, fx, 0.50, -6.88, 1.35, 0.78, 0, 1, 'canteen_fan_values', 0.15);
      }
    }
    boxes.push({ x0: -9.4, x1: 9.4, z0: -8.6, z1: -6.78 });

    // 5. 档口前实拍同款：醒目黄色一米排队方格线！（z = -6.5 .. -3.4）
    const yellLine = [0.95, 0.80, 0.16];
    for (const lz of [-6.2, -5.0, -3.8]) {
      addAABB(V, -8.6, 0.004, lz - 0.04, 8.6, 0.012, lz + 0.04, yellLine, 0, 0);
    }
    for (let lx = -8.0; lx <= 8.0; lx += 2.65) {
      addAABB(V, lx - 0.04, 0.004, -6.5, lx + 0.04, 0.012, -3.6, yellLine, 0, 0);
    }

    // 6. 东侧档口（x = 8.4..9.8）：实拍图 #3「烧鸭粉 / 烧鸭饭 · 风味套餐 · 大众快餐」（乐达餐饮）
    addAABB(V, 8.4, 0, -5.6, 9.8, 0.96, 5.6, oakCounter, 0, 0);
    addAABB(V, 8.32, 0.96, -5.6, 9.8, 1.04, 5.6, quartzTop, 0, 0);
    addAABB(V, 8.35, 2.35, -5.6, 9.8, 3.60, 5.6, [0.80, 0.62, 0.42], 0, 0);
    if (signage) {
      signage.pushSignQuadTo(S, 8.33, 2.98, 0.0, 10.6, 1.24, -1, 0, 'canteen_kuaican', 0.92);
    }
    boxes.push({ x0: 8.28, x1: 9.8, z0: -5.65, z1: 5.65 });

    // 7. 西侧红色双门饮料冰柜 + 绿植盆栽（实拍图 #2 左侧！）
    for (const bz of [-3.4, -1.6, 0.2]) {
      addAABB(V, -9.75, 0, bz - 0.68, -8.85, 2.15, bz + 0.68, [0.84, 0.14, 0.16], 0, 0);
      addAABB(V, -8.84, 0.28, bz - 0.56, -8.80, 1.92, bz + 0.56, [0.82, 0.94, 1.0], 5, 1.15);
    }
    boxes.push({ x0: -9.8, x1: -8.78, z0: -4.15, z1: 0.95 });

    // 8. 食堂大厅就餐区：米白餐桌 + 不锈钢中柱 + 蓝色桌面小垃圾桶 + 白/柠檬黄/浅粉木色餐椅（实拍图 #2 & #3！）
    const tableTop = [0.91, 0.88, 0.81];
    const chairCols = [
      [0.95, 0.96, 0.97], // 清爽白
      [0.95, 0.84, 0.20], // 活力柠檬黄
      [0.91, 0.75, 0.60]  // 温柔浅杏木色
    ];
    const colXs = [-6.2, -2.2, 2.2, 5.4];
    const rowZs = [-1.6, 1.6, 4.8];
    let cIdx = 0;
    for (const tx of colXs) {
      for (const tz of rowZs) {
        if (Math.abs(tx + 4.8) < 1.2 && Math.abs(tz - 1.0) < 1.2) continue;
        if (Math.abs(tx - 4.8) < 1.2 && Math.abs(tz - 1.0) < 1.2) continue;
        // 餐桌面板 + 银灰中柱底座 + 蓝色桌面小垃圾桶
        addAABB(V, tx - 0.95, 0.74, tz - 0.42, tx + 0.95, 0.78, tz + 0.42, tableTop, 0, 0);
        addAABB(V, tx - 0.45, 0.0, tz - 0.06, tx - 0.35, 0.74, tz + 0.06, steelCol, 0, 0);
        addAABB(V, tx + 0.35, 0.0, tz - 0.06, tx + 0.45, 0.74, tz + 0.06, steelCol, 0, 0);
        addAABB(V, tx - 0.11, 0.78, tz - 0.11, tx + 0.11, 0.96, tz + 0.11, [0.46, 0.74, 0.88], 0, 0);
        // 两侧 4 张彩色餐椅
        for (const ox of [-0.48, 0.48]) {
          for (const side of [-1, 1]) {
            const col = chairCols[(cIdx++) % chairCols.length];
            const cz = tz + side * 0.66;
            addAABB(V, tx + ox - 0.20, 0.43, cz - 0.19, tx + ox + 0.20, 0.47, cz + 0.19, col, 0, 0);
            addAABB(V, tx + ox - 0.20, 0.47, cz + side * 0.15, tx + ox + 0.20, 0.86, cz + side * 0.20, col, 0, 0);
            addAABB(V, tx + ox - 0.18, 0.0, cz - 0.16, tx + ox - 0.14, 0.43, cz + 0.16, col, 0, 0);
            addAABB(V, tx + ox + 0.14, 0.0, cz - 0.16, tx + ox + 0.18, 0.43, cz + 0.16, col, 0, 0);
          }
        }
        boxes.push({ x0: tx - 1.0, x1: tx + 1.0, z0: tz - 0.78, z1: tz + 0.78 });
      }
    }

    // 9. 南侧宽敞双开玻璃出口大门（返回室外食堂门前）
    addAABB(V, -1.6, 0, 8.52, 1.6, 2.55, 8.64, [0.18, 0.24, 0.30], 0, 0);
    addAABB(V, -1.65, 2.55, 8.48, 1.65, 2.88, 8.64, [0.12, 0.70, 0.36], 5, 0.95);

    const gpu = uploadRoomBuffers(V, S);
    return {
      id: 'canteen',
      name: '校园食堂大厅（文和 · 乐达餐饮）',
      spawn: { x: 0.0, y: 0, z: 7.4, yaw: 0.0, pitch: -0.02 },
      exitPos: { x: 0.0, z: 8.1 },
      bounds,
      floorHeightAt: () => 0,
      resolve: (x, z, r) => resolveAABBList(x, z, r, bounds, boxes),
      interact: (x, z) => {
        if (Math.hypot(x, z - 8.1) < 2.2) return { type: 'exit', prompt: '按 [E] 走出校园食堂大厅' };
        if (z < -4.2 && x < 0.2) {
          return { type: 'meal', prompt: '按 [E] 在【文和·潮汕汤粉世家】刷卡打饭', msg: '🍜 刷校园卡成功！一碗热腾腾的【潮汕手打牛肉丸汤粉】出锅，鲜掉眉毛！' };
        }
        if (z < -4.2 && x >= 0.2) {
          return { type: 'meal', prompt: '按 [E] 在【文和·传香老友粉/螺蛳粉】刷卡打饭', msg: '🍜 刷校园卡成功！招牌【南宁传香老友粉】酸辣开胃，加个金黄炸蛋绝了！' };
        }
        if (x > 5.8 && Math.abs(z) < 5.6) {
          return { type: 'meal', prompt: '按 [E] 在【烧鸭饭·大众快餐】刷卡打饭', msg: '🍗 刷校园卡成功！脆皮烧鸭饭配免费例汤，阿姨手一点没抖，干饭人狂喜！' };
        }
        return null;
      },
      light: { dir: [0.12, 0.96, 0.18], sun: [0.95, 0.94, 0.90], sky: [0.76, 0.75, 0.72], gnd: [0.46, 0.44, 0.40], fog: [0.18, 0.17, 0.16] },
      ...gpu
    };
  }

  /* ================================================================
     5. 吉星图书馆阅览大厅内景 (library) —— 1:1 复刻 7 张实拍图：
        - 亮面灰环氧自流平反光地板 [8, 0] + 深炭灰工业风露顶 + 白色风管/红消防管/长条悬浮冷白LED灯
        - 纯白方形结构立柱（配深灰踢脚线）+ 西侧通高黑框大格子落地观景窗（透入日落暖光！）
        - 黑钢 & 纯白双色满架书架（带实拍标志性黄色索书号贴标）+ 中央黑钢矮隔断架与绿萝盆栽
        - 白色 & 黑色自习长桌 + 白色/黑色镂空网孔自习椅 + 桌堆书本与水杯！
     ================================================================ */
  function buildLibraryRoom() {
    const V = [], S = [], boxes = [];
    const bounds = { x0: -9.6, x1: 9.6, z0: -8.6, z1: 8.6 };
    const H = 4.25;

    // 1. 亮面中深灰环氧自流平地板 [8, 0] + 深炭灰工业风吊顶 + 洁白墙面
    addAABB(V, -9.8, -0.18, -8.8, 9.8, 0.0, 8.8, [0.38, 0.41, 0.43], 8, 0);
    addAABB(V, -9.8, H, -8.8, 9.8, H + 0.18, 8.8, [0.18, 0.20, 0.23], 0, 0);
    addAABB(V, -9.8, 0, -8.8, 9.8, H, -8.6, [0.94, 0.95, 0.96], 0, 0);
    addAABB(V, -9.8, 0, 8.6, 9.8, H, 8.8, [0.94, 0.95, 0.96], 0, 0);
    addAABB(V, 9.6, 0, -8.8, 9.8, H, 8.8, [0.94, 0.95, 0.96], 0, 0);
    // 西侧整面通高黑框大格子落地窗（实拍图 #1/#2/#4：透入温柔夕阳暖光！）
    addAABB(V, -9.8, 0, -8.8, -9.6, 0.45, 8.8, [0.90, 0.91, 0.92], 0, 0);
    addAABB(V, -9.76, 0.45, -8.4, -9.66, H - 0.35, 8.4, [0.98, 0.90, 0.76], 5, 0.85);
    for (let wz = -8.4; wz <= 8.4; wz += 2.1) {
      addAABB(V, -9.68, 0.45, wz - 0.05, -9.58, H - 0.35, wz + 0.05, [0.14, 0.16, 0.19], 0, 0);
    }
    for (const wy of [1.45, 2.65, 3.65]) {
      addAABB(V, -9.68, wy - 0.04, -8.4, -9.58, wy + 0.04, 8.4, [0.14, 0.16, 0.19], 0, 0);
    }

    // 2. 工业风吊顶细节：白色空调大风管 + 暗红消防管 + 4台嵌入式吸顶空调 + 悬浮冷白长条LED灯管（实拍图 #1/#3/#5）
    for (const dx of [-4.2, 4.2]) {
      addAABB(V, dx - 0.38, H - 0.42, -8.4, dx + 0.38, H - 0.05, 8.4, [0.84, 0.86, 0.88], 0, 0);
    }
    for (const rz of [-5.2, 0.0, 5.2]) {
      addAABB(V, -9.4, H - 0.30, rz - 0.04, 9.4, H - 0.22, rz + 0.04, [0.74, 0.16, 0.16], 0, 0);
    }
    for (const lx of [-6.4, -1.8, 2.2, 6.4]) {
      for (const lz of [-5.8, -1.8, 2.2, 6.0]) {
        addAABB(V, lx - 0.08, H - 0.72, lz - 1.15, lx + 0.08, H - 0.65, lz + 1.15, [0.98, 0.99, 1.0], 5, 1.68);
      }
    }
    for (const [ax, az] of [[-1.8, -3.6], [2.2, 3.6]]) {
      addAABB(V, ax - 0.56, H - 0.50, az - 0.56, ax + 0.56, H - 0.32, az + 0.56, [0.90, 0.91, 0.93], 0, 0);
    }

    // 3. 洁白方形结构立柱 + 深炭灰踢脚线（实拍图 #2/#3/#4）
    for (const [px, pz] of [[-5.6, -2.6], [4.2, -2.6], [-5.6, 3.6], [4.2, 3.6]]) {
      addAABB(V, px - 0.44, 0.0, pz - 0.44, px + 0.44, 0.14, pz + 0.44, [0.20, 0.22, 0.25], 0, 0);
      addAABB(V, px - 0.42, 0.14, pz - 0.42, px + 0.42, H, pz + 0.42, [0.95, 0.96, 0.97], 0, 0);
      boxes.push({ x0: px - 0.46, x1: px + 0.46, z0: pz - 0.46, z1: pz + 0.46 });
    }

    // 4. 辅助：建高大双面满架书架（黑钢/纯白双款 + 实拍黄色索书号贴标图书纹理！）
    function addBookshelfRow(cx, cz, len, isBlack, alongZ) {
      const frame = isBlack ? [0.12, 0.13, 0.16] : [0.94, 0.95, 0.97];
      const slot = isBlack ? 'bookshelf_black' : 'bookshelf_white';
      const shH = 2.18, shD = 0.54;
      if (alongZ) {
        addAABB(V, cx - shD * 0.5, 0, cz - len * 0.5, cx + shD * 0.5, shH, cz + len * 0.5, frame, 0, 0);
        if (signage) {
          signage.pushSignQuadTo(S, cx + shD * 0.5 + 0.015, shH * 0.5, cz, len - 0.12, shH - 0.12, 1, 0, slot, 0.22);
          signage.pushSignQuadTo(S, cx - shD * 0.5 - 0.015, shH * 0.5, cz, len - 0.12, shH - 0.12, -1, 0, slot, 0.22);
        }
        boxes.push({ x0: cx - shD * 0.5 - 0.06, x1: cx + shD * 0.5 + 0.06, z0: cz - len * 0.5 - 0.06, z1: cz + len * 0.5 + 0.06 });
      } else {
        addAABB(V, cx - len * 0.5, 0, cz - shD * 0.5, cx + len * 0.5, shH, cz + shD * 0.5, frame, 0, 0);
        if (signage) {
          signage.pushSignQuadTo(S, cx, shH * 0.5, cz + shD * 0.5 + 0.015, len - 0.12, shH - 0.12, 0, 1, slot, 0.22);
          signage.pushSignQuadTo(S, cx, shH * 0.5, cz - shD * 0.5 - 0.015, len - 0.12, shH - 0.12, 0, -1, slot, 0.22);
        }
        boxes.push({ x0: cx - len * 0.5 - 0.06, x1: cx + len * 0.5 + 0.06, z0: cz - shD * 0.5 - 0.06, z1: cz + shD * 0.5 + 0.06 });
      }
    }

    // 东侧与北侧 5 排高大黑钢 & 纯白藏书区（还原实拍图 #2/#4/#6/#7 书海感！）
    addBookshelfRow(9.15, -3.2, 6.2, true, true);
    addBookshelfRow(9.15,  3.6, 5.4, false, true);
    addBookshelfRow(6.6,  -5.4, 4.6, false, false);
    addBookshelfRow(6.6,  -1.0, 4.6, true, false);
    addBookshelfRow(6.6,   3.4, 4.6, false, false);
    addBookshelfRow(-2.0, -8.1, 6.4, false, false);
    addBookshelfRow(4.8,  -8.1, 5.6, true, false);

    // 5. 实拍图 #1/#5 标志性中央黑钢通透矮隔断架 + 顶上玻璃罐水培绿萝盆栽！
    addAABB(V, -3.2, 0.0, 0.22, 2.2, 0.08, 0.62, [0.14, 0.15, 0.18], 0, 0);
    addAABB(V, -3.2, 1.08, 0.22, 2.2, 1.15, 0.62, [0.14, 0.15, 0.18], 0, 0);
    addAABB(V, -3.2, 0.55, 0.24, 2.2, 0.60, 0.60, [0.14, 0.15, 0.18], 0, 0);
    for (const gx of [-3.15, -1.4, 0.4, 2.15]) {
      addAABB(V, gx - 0.04, 0, 0.24, gx + 0.04, 1.12, 0.60, [0.14, 0.15, 0.18], 0, 0);
    }
    // 隔断架顶水培绿萝盆栽
    for (const px of [-2.4, 1.4]) {
      addAABB(V, px - 0.11, 1.15, 0.31, px + 0.11, 1.38, 0.53, [0.85, 0.78, 0.52], 0, 0);
      addAABB(V, px - 0.22, 1.36, 0.22, px + 0.22, 1.62, 0.62, [0.24, 0.58, 0.20], 0, 0);
    }
    boxes.push({ x0: -3.25, x1: 2.25, z0: 0.18, z1: 0.66 });

    // 6. 自习阅览区：纯白自习长桌 + 白色镂空网孔椅 & 黑色自习长桌 + 黑色网孔椅 + 桌堆书本/笔记本/水杯（实拍图 #1/#3/#6）
    function addStudyTable(tx, tz, isDark) {
      const topC = isDark ? [0.13, 0.14, 0.17] : [0.96, 0.97, 0.98];
      const legC = isDark ? [0.16, 0.17, 0.20] : [0.90, 0.91, 0.93];
      const chC  = isDark ? [0.14, 0.16, 0.19] : [0.94, 0.95, 0.96];
      addAABB(V, tx - 1.35, 0.73, tz - 0.62, tx + 1.35, 0.78, tz + 0.62, topC, 0, 0);
      for (const [lx, lz] of [[-1.28, -0.56], [1.28, -0.56], [-1.28, 0.56], [1.28, 0.56]]) {
        addAABB(V, tx + lx - 0.03, 0, tz + lz - 0.03, tx + lx + 0.03, 0.73, tz + lz + 0.03, legC, 0, 0);
      }
      // 桌面上叠放的书本、绿色笔记本与保温杯
      addAABB(V, tx - 0.85, 0.78, tz - 0.22, tx - 0.45, 0.89, tz + 0.16, [0.92, 0.94, 0.96], 0, 0);
      addAABB(V, tx + 0.25, 0.78, tz - 0.14, tx + 0.68, 0.83, tz + 0.18, [0.46, 0.78, 0.44], 0, 0);
      addAABB(V, tx + 0.86, 0.78, tz - 0.30, tx + 0.96, 0.98, tz - 0.20, [0.92, 0.86, 0.74], 0, 0);
      for (const ox of [-0.68, 0.68]) {
        for (const side of [-1, 1]) {
          const cz = tz + side * 0.84;
          addAABB(V, tx + ox - 0.21, 0.43, cz - 0.20, tx + ox + 0.21, 0.47, cz + 0.20, chC, 0, 0);
          addAABB(V, tx + ox - 0.21, 0.47, cz + side * 0.16, tx + ox + 0.21, 0.88, cz + side * 0.21, chC, 0, 0);
          addAABB(V, tx + ox - 0.18, 0.0, cz - 0.16, tx + ox - 0.14, 0.43, cz + 0.16, legC, 0, 0);
          addAABB(V, tx + ox + 0.14, 0.0, cz - 0.16, tx + ox + 0.18, 0.43, cz + 0.16, legC, 0, 0);
        }
      }
      boxes.push({ x0: tx - 1.40, x1: tx + 1.40, z0: tz - 0.95, z1: tz + 0.95 });
    }
    addStudyTable(-2.2, -4.6, false);
    addStudyTable( 1.6, -4.6, true);
    addStudyTable(-2.2,  3.8, false);
    addStudyTable( 1.6,  3.8, false);
    addStudyTable(-7.6,  0.4, true); // 靠落地窗黄金观景自习桌！

    // 7. 南侧宽敞双开玻璃大门（返回吉星图书馆正门广场）
    addAABB(V, -1.6, 0, 8.52, 1.6, 2.65, 8.64, [0.16, 0.22, 0.28], 0, 0);
    addAABB(V, -1.65, 2.65, 8.48, 1.65, 2.95, 8.64, [0.12, 0.72, 0.36], 5, 0.95);

    const gpu = uploadRoomBuffers(V, S);
    return {
      id: 'library',
      name: '吉星 · 图书馆阅览大厅',
      spawn: { x: 0.0, y: 0, z: 7.4, yaw: 0.0, pitch: -0.02 },
      exitPos: { x: 0.0, z: 8.1 },
      bounds,
      floorHeightAt: () => 0,
      resolve: (x, z, r) => resolveAABBList(x, z, r, bounds, boxes),
      interact: (x, z) => {
        if (Math.hypot(x, z - 8.1) < 2.2) return { type: 'exit', prompt: '按 [E] 走出吉星图书馆大厅' };
        if (x > 4.6 || z < -6.4) {
          return { type: 'book', prompt: '按 [E] 翻阅图书馆藏书架', msg: '📚 从书架抽出一本《WebGL2 实时渲染指南》与《考研英语真题》，书香扑面！' };
        }
        // 查找最近的自习座椅落座学习！
        const seats = [
          { x: -2.88, z: -3.76, yaw: 0.0 }, { x: -1.52, z: -3.76, yaw: 0.0 },
          { x: -2.88, z: -5.44, yaw: Math.PI }, { x:  0.92, z: -3.76, yaw: 0.0 },
          { x:  2.28, z: -3.76, yaw: 0.0 }, { x: -2.88, z:  4.64, yaw: 0.0 },
          { x: -1.52, z:  4.64, yaw: 0.0 }, { x:  0.92, z:  4.64, yaw: 0.0 },
          { x:  2.28, z:  4.64, yaw: 0.0 }, { x: -7.0,  z:  1.24, yaw: 0.0 }
        ];
        let best = seats[0], bd = 1e9;
        for (const s of seats) {
          const d = Math.hypot(x - s.x, z - s.z);
          if (d < bd) { bd = d; best = s; }
        }
        return {
          type: 'sit', sitMode: 'study',
          seat: { x: best.x, y: 0, z: best.z, yaw: best.yaw },
          prompt: '按 [E] 落座自习桌认真学习（再按 E 或 WASD 起身）',
          msg: '✍️ 已落座吉星图书馆自习位，摊开书本提笔学习中！（拖动鼠标可 360° 欣赏学习姿态）'
        };
      },
      light: { dir: [-0.65, 0.68, 0.34], sun: [0.98, 0.90, 0.78], sky: [0.70, 0.73, 0.78], gnd: [0.36, 0.38, 0.40], fog: [0.14, 0.16, 0.19] },
      ...gpu
    };
  }

  /* ================================================================
     6. 吉美 综合楼 · 超算中心实验室 (supercompute)
        1:1 复刻实拍图：蓝紫霓虹LED斜条吊顶 + 弧形巨幕超算大屏 + 侧墙「服务面向」发光展板 + 白色蛋壳胶囊沙发座舱 + 深蓝窗帘
     ================================================================ */
  function buildSupercomputeLab() {
    const V = [], S = [], boxes = [];
    const bounds = { x0: -6.8, x1: 6.8, z0: -7.0, z1: 6.8 };
    const H = 3.85;
    // 亮面冷灰蓝反光地坪 + 炫彩蓝紫吊顶 + 四周墙体
    addAABB(V, -7.0, -0.15, -7.2, 7.0, 0.0, 7.0, [0.76, 0.80, 0.88], 8, 0);
    addAABB(V, -7.0, H, -7.2, 7.0, H + 0.18, 7.0, [0.22, 0.24, 0.44], 0, 0);
    addAABB(V, -7.0, 0, -7.2, 7.0, H, -7.0, [0.12, 0.16, 0.34], 0, 0);
    addAABB(V, -7.0, 0, 6.8, 7.0, H, 7.0, [0.82, 0.86, 0.94], 0, 0);
    addAABB(V, -7.0, 0, -7.2, -6.8, H, 7.0, [0.16, 0.22, 0.46], 0, 0);
    addAABB(V, 6.8, 0, -7.2, 7.0, H, 7.0, [0.12, 0.16, 0.30], 0, 0);

    // 标志性蓝紫霓虹LED吊顶光带（纵横科技矩阵 + 两侧发光灯槽！）
    for (const lx of [-4.4, -1.6, 1.6, 4.4]) {
      for (const lz of [-4.8, -1.6, 1.6, 4.8]) {
        addAABB(V, lx - 0.12, H - 0.08, lz - 1.15, lx + 0.12, H, lz + 1.15, [0.68, 0.78, 1.0], 5, 1.75);
      }
    }
    addAABB(V, -6.75, H - 0.24, -6.8, -6.55, H - 0.12, 6.6, [0.46, 0.56, 1.0], 5, 1.5);
    addAABB(V, 6.55, H - 0.24, -6.8, 6.75, H - 0.12, 6.6, [0.32, 0.82, 1.0], 5, 1.5);

    // 左侧整排深宝蓝垂帘（实拍图左侧标志！）
    for (let cz = -6.0; cz <= 5.6; cz += 0.92) {
      const shade = (Math.round(cz * 2) % 2 === 0) ? [0.12, 0.24, 0.64] : [0.18, 0.32, 0.76];
      addAABB(V, -6.78, 0.05, cz - 0.42, -6.52, H - 0.25, cz + 0.42, shade, 0, 0);
    }

    // 前墙三折弧形超算巨幕大屏 + 青蓝发光边框 + 白色弧形演讲台
    addAABB(V, -5.2, 0.72, -6.96, 5.2, 3.22, -6.78, [0.06, 0.10, 0.22], 0, 0);
    addAABB(V, -5.28, 3.20, -6.88, 5.28, 3.30, -6.72, [0.28, 0.88, 1.0], 5, 1.65);
    addAABB(V, -5.28, 0.66, -6.88, 5.28, 0.74, -6.72, [0.28, 0.88, 1.0], 5, 1.45);
    if (signage) {
      signage.pushSignQuadTo(S, 0, 1.98, -6.76, 9.6, 2.38, 0, 1, 'lab_super_main', 1.15);
      // 右侧「服务面向」发光科技展墙（实拍图右侧！）
      signage.pushSignQuadTo(S, 6.74, 1.92, -2.6, 4.4, 1.52, -1, 0, 'lab_super_side', 1.0);
      signage.pushSignQuadTo(S, 6.74, 1.92,  2.4, 4.4, 1.52, -1, 0, 'lab_super_side', 1.0);
    }
    // 演讲台
    addAABB(V, -4.4, 0, -5.5, -3.5, 1.08, -4.8, [0.92, 0.94, 0.98], 0, 0);
    addAABB(V, -4.35, 1.08, -5.45, -3.55, 1.18, -4.85, [0.32, 0.84, 1.0], 5, 0.9);
    boxes.push({ x0: -4.48, x1: -3.42, z0: -5.58, z1: -4.72 });

    // 两排白色蛋壳胶囊沙发座舱 + 后排白色流线长凳（实拍图标志性白色未来座椅！）
    const podWhite = [0.94, 0.95, 0.98], podCushion = [0.76, 0.82, 0.92];
    const seatList = [];
    for (const rz of [-2.4, 0.2, 2.6]) {
      for (const cx of [-3.6, -1.2, 1.2, 3.6]) {
        // 蛋壳外围弧壳 + 柔软坐垫 + 底座
        addAABB(V, cx - 0.44, 0.0, rz - 0.36, cx + 0.44, 0.40, rz + 0.36, podWhite, 0, 0);
        addAABB(V, cx - 0.36, 0.40, rz - 0.32, cx + 0.36, 0.48, rz + 0.24, podCushion, 0, 0);
        addAABB(V, cx - 0.46, 0.40, rz + 0.24, cx + 0.46, 0.94, rz + 0.40, podWhite, 0, 0);
        addAABB(V, cx - 0.48, 0.40, rz - 0.26, cx - 0.36, 0.78, rz + 0.36, podWhite, 0, 0);
        addAABB(V, cx + 0.36, 0.40, rz - 0.26, cx + 0.48, 0.78, rz + 0.36, podWhite, 0, 0);
        boxes.push({ x0: cx - 0.50, x1: cx + 0.50, z0: rz - 0.40, z1: rz + 0.42 });
        seatList.push({ x: cx, z: rz - 0.12, yaw: 0.0 });
      }
    }
    // 后方流线白色长凳
    addAABB(V, -3.6, 0, 4.4, 2.2, 0.46, 5.2, podWhite, 0, 0);
    boxes.push({ x0: -3.65, x1: 2.25, z0: 4.35, z1: 5.25 });

    // 出口门
    addAABB(V, 4.2, 0, 6.72, 5.7, 2.35, 6.84, [0.16, 0.22, 0.38], 0, 0);
    addAABB(V, 4.15, 2.35, 6.68, 5.75, 2.66, 6.84, [0.16, 0.78, 0.50], 5, 1.0);

    const gpu = uploadRoomBuffers(V, S);
    return {
      id: 'supercompute',
      building: '吉美 · 综合楼',
      name: '吉美 综合楼 · 超算中心实验室',
      spawn: { x: 4.5, y: 0, z: 3.9, yaw: 0.45, pitch: -0.02 },
      exitPos: { x: 4.95, z: 6.35 },
      bounds,
      floorHeightAt: () => 0,
      resolve: (x, z, r) => resolveAABBList(x, z, r, bounds, boxes),
      interact: (x, z) => {
        if (Math.hypot(x - 4.95, z - 6.35) < 1.95) return { type: 'exit', prompt: '按 [E] 走出超算中心实验室（按 L 切换其他实验室）' };
        if (z < 3.6 && z > -4.6) {
          let best = seatList[0], bd = 1e9;
          for (const s of seatList) { const d = Math.hypot(x - s.x, z - s.z); if (d < bd) { bd = d; best = s; } }
          return {
            type: 'sit', sitMode: 'study',
            seat: { x: best.x, y: 0, z: best.z, yaw: best.yaw },
            prompt: '按 [E] 落座白色胶囊座舱观看超算大屏（再按 E 起身）',
            msg: '🖥️ 已落座南宁数字科技学院超算中心胶囊座舱！沉浸式观看 GPU 算力集群实时拓扑大屏~'
          };
        }
        return null;
      },
      light: { dir: [0.12, 0.94, 0.28], sun: [0.76, 0.84, 1.0], sky: [0.46, 0.54, 0.92], gnd: [0.28, 0.32, 0.48], fog: [0.10, 0.13, 0.26] },
      ...gpu
    };
  }

  /* ================================================================
     7. 吉美 综合楼 · VR 与动作捕捉实验室 (vr_mocap)
        1:1 复刻实拍图：右半区蓝光「数字文旅」VR体验厅 + 左半区光学红外相机桁架动作捕捉影棚
     ================================================================ */
  function buildVrMocapLab() {
    const V = [], S = [], boxes = [];
    const bounds = { x0: -6.6, x1: 6.6, z0: -7.0, z1: 6.8 };
    const H = 3.80;
    // 左半区暗色动捕地胶 + 右半区亮灰 VR 地坪 + 天花板 + 墙面
    addAABB(V, -6.8, -0.15, -7.2, 0.2, 0.0, 7.0, [0.18, 0.20, 0.25], 8, 0);
    addAABB(V, 0.2, -0.15, -7.2, 6.8, 0.0, 7.0, [0.80, 0.84, 0.90], 8, 0);
    // 中央蓝光分区地灯条
    addAABB(V, 0.14, 0.002, -6.8, 0.26, 0.014, 6.6, [0.24, 0.86, 1.0], 5, 1.45);
    addAABB(V, -6.8, H, -7.2, 6.8, H + 0.18, 7.0, [0.20, 0.22, 0.28], 0, 0);
    addAABB(V, -6.8, 0, -7.2, 6.8, H, -7.0, [0.14, 0.18, 0.30], 0, 0);
    addAABB(V, -6.8, 0, 6.8, 6.8, H, 7.0, [0.86, 0.88, 0.92], 0, 0);
    addAABB(V, -6.8, 0, -7.2, -6.6, H, 7.0, [0.12, 0.14, 0.18], 0, 0);
    addAABB(V, 6.6, 0, -7.2, 6.8, H, 7.0, [0.22, 0.34, 0.78], 0, 0);

    // 吊顶灯带：右侧蓝紫VR弧形灯带 + 左侧动捕摄影棚黑铝相机桁架与 8 台红外动捕相机！
    for (const lz of [-4.6, -1.2, 2.2, 5.0]) {
      addAABB(V, 2.0, H - 0.08, lz - 0.14, 5.4, H, lz + 0.14, [0.68, 0.84, 1.0], 5, 1.7);
    }
    // 动捕方框桁架（x=-5.6..-1.0, z=-5.4..3.0）
    addAABB(V, -5.6, H - 0.45, -5.4, -1.0, H - 0.32, -5.25, [0.14, 0.16, 0.18], 0, 0);
    addAABB(V, -5.6, H - 0.45,  3.0, -1.0, H - 0.32,  3.15, [0.14, 0.16, 0.18], 0, 0);
    addAABB(V, -5.6, H - 0.45, -5.4, -5.45, H - 0.32, 3.15, [0.14, 0.16, 0.18], 0, 0);
    addAABB(V, -1.15, H - 0.45, -5.4, -1.0, H - 0.32, 3.15, [0.14, 0.16, 0.18], 0, 0);
    for (const [cx, cz] of [[-5.4, -5.2], [-3.3, -5.2], [-1.2, -5.2], [-5.4, -1.1], [-1.2, -1.1], [-5.4, 2.9], [-3.3, 2.9], [-1.2, 2.9]]) {
      addAABB(V, cx - 0.12, H - 0.66, cz - 0.12, cx + 0.12, H - 0.44, cz + 0.12, [0.10, 0.12, 0.14], 0, 0);
      addAABB(V, cx - 0.07, H - 0.69, cz - 0.07, cx + 0.07, H - 0.64, cz + 0.07, [1.0, 0.22, 0.26], 5, 1.5); // 红外红光环
    }
    // 动捕区标定地垫与十字定位线
    addAABB(V, -5.2, 0.004, -4.4, -1.4, 0.016, 1.8, [0.22, 0.26, 0.32], 0, 0);
    addAABB(V, -3.38, 0.016, -2.4, -3.22, 0.024, -0.2, [0.22, 0.88, 1.0], 5, 0.9);
    addAABB(V, -4.4, 0.016, -1.38, -2.2, 0.024, -1.22, [0.22, 0.88, 1.0], 5, 0.9);

    // 动捕操控台 & 双联骨骼追踪大屏
    addAABB(V, -5.4, 0, -6.5, -1.2, 0.80, -5.6, [0.16, 0.18, 0.22], 0, 0);
    boxes.push({ x0: -5.45, x1: -1.15, z0: -6.55, z1: -5.55 });
    if (signage) {
      signage.pushSignQuadTo(S, -3.3, 1.98, -6.92, 4.8, 1.55, 0, 1, 'lab_mocap_screen', 1.05);
      // 右侧「数字文旅」VR巨屏 + 侧墙VR大屏
      signage.pushSignQuadTo(S, 3.4, 1.98, -6.92, 5.2, 1.66, 0, 1, 'lab_vr_wall', 1.12);
      signage.pushSignQuadTo(S, 6.54, 1.88, -1.6, 4.6, 1.48, -1, 0, 'lab_vr_wall', 1.05);
    }

    // 右侧 3 座白色 VR 体验台（带黑色头显与蓝光手柄！）
    for (const vz of [-3.6, -0.6, 2.4]) {
      addAABB(V, 4.8, 0, vz - 0.55, 5.8, 0.92, vz + 0.55, [0.94, 0.95, 0.98], 0, 0);
      addAABB(V, 4.82, 0.88, vz - 0.56, 5.82, 0.95, vz + 0.56, [0.28, 0.84, 1.0], 5, 1.1);
      // VR 头显本体与发光眼罩
      addAABB(V, 5.15, 0.95, vz - 0.16, 5.45, 1.12, vz + 0.16, [0.12, 0.14, 0.18], 0, 0);
      addAABB(V, 5.12, 1.00, vz - 0.12, 5.18, 1.08, vz + 0.12, [0.30, 0.88, 1.0], 5, 1.4);
      // 体验脚垫圆圈
      addAABB(V, 2.2, 0.005, vz - 0.72, 3.8, 0.018, vz + 0.72, [0.20, 0.38, 0.74], 0, 0);
      boxes.push({ x0: 4.74, x1: 5.86, z0: vz - 0.60, z1: vz + 0.60 });
    }

    // 出口门
    addAABB(V, -0.8, 0, 6.72, 0.9, 2.35, 6.84, [0.18, 0.24, 0.34], 0, 0);
    addAABB(V, -0.85, 2.35, 6.68, 0.95, 2.66, 6.84, [0.16, 0.78, 0.50], 5, 1.0);

    const gpu = uploadRoomBuffers(V, S);
    return {
      id: 'vr_mocap',
      building: '吉美 · 综合楼',
      name: '吉美 综合楼 · VR与动作捕捉实验室',
      spawn: { x: 0.1, y: 0, z: 4.1, yaw: 0.0, pitch: -0.02 },
      exitPos: { x: 0.05, z: 6.35 },
      bounds,
      floorHeightAt: () => 0,
      resolve: (x, z, r) => resolveAABBList(x, z, r, bounds, boxes),
      interact: (x, z) => {
        if (Math.hypot(x - 0.05, z - 6.35) < 1.95) return { type: 'exit', prompt: '按 [E] 走出 VR 与动作捕捉实验室（按 L 切换其他实验室）' };
        if (x > 1.2 && z < 3.6 && z > -4.8) {
          return { type: 'lab_demo', prompt: '按 [E] 佩戴 XR 头显体验【数字文旅 VR】', msg: '🥽 已戴上数字文旅 8K VR 头显！沉浸漫游壮美广西山水与数科院数字孪生校园~' };
        }
        if (x < -1.0 && z < 2.2 && z > -4.8) {
          return { type: 'lab_demo', prompt: '按 [E] 进入光学动捕区触发实时骨骼追踪', msg: '🎬 OptiTrack 红外相机阵列已锁定 24 处全身骨骼点！正在实时驱动数科院虚拟数字人！' };
        }
        return null;
      },
      light: { dir: [0.14, 0.94, 0.26], sun: [0.84, 0.90, 1.0], sky: [0.52, 0.62, 0.88], gnd: [0.28, 0.30, 0.38], fog: [0.12, 0.15, 0.22] },
      ...gpu
    };
  }

  /* ================================================================
     8. 吉美 综合楼 · 语言科技实验室 (lang_tech)
        1:1 复刻实拍图：通顶胡桃木书架陈列墙 + 米白L形沙发与圆茶几 + 蓝色AI交互立屏 + 工业风长条LED灯
     ================================================================ */
  function buildLangTechLab() {
    const V = [], S = [], boxes = [];
    const bounds = { x0: -6.2, x1: 6.2, z0: -6.4, z1: 6.2 };
    const H = 3.70;
    // 暖灰吸音地毯 + 深灰工业风天花板 + 浅米白墙面
    addAABB(V, -6.4, -0.15, -6.6, 6.4, 0.0, 6.4, [0.52, 0.53, 0.55], 8, 0);
    addAABB(V, -6.4, H, -6.6, 6.4, H + 0.18, 6.4, [0.22, 0.24, 0.27], 0, 0);
    addAABB(V, -6.4, 0, -6.6, 6.4, H, -6.4, [0.92, 0.91, 0.88], 0, 0);
    addAABB(V, -6.4, 0, 6.2, 6.4, H, 6.4, [0.92, 0.91, 0.88], 0, 0);
    addAABB(V, -6.4, 0, -6.6, -6.2, H, 6.4, [0.90, 0.90, 0.88], 0, 0);
    addAABB(V, 6.2, 0, -6.6, 6.4, H, 6.4, [0.46, 0.30, 0.18], 0, 0);

    // 吊顶长条白光LED灯条 + 吊装投影仪
    for (const lx of [-3.4, 0.0, 3.4]) {
      for (const lz of [-4.2, -0.8, 2.8]) {
        addAABB(V, lx - 0.09, H - 0.45, lz - 1.25, lx + 0.09, H - 0.38, lz + 1.25, [1.0, 0.99, 0.96], 5, 1.65);
      }
    }
    addAABB(V, -0.25, H - 0.55, -2.6, 0.25, H - 0.36, -2.1, [0.94, 0.95, 0.97], 0, 0);

    // 右墙整面通顶胡桃木书架展墙（实拍图右侧核心视觉！）
    addAABB(V, 5.65, 0, -5.6, 6.22, H - 0.1, 5.4, [0.48, 0.30, 0.16], 0, 0);
    if (signage) {
      signage.pushSignQuadTo(S, 5.63, 1.82, -2.6, 5.2, 3.25, -1, 0, 'lab_wood_shelf', 0.22);
      signage.pushSignQuadTo(S, 5.63, 1.82,  2.7, 5.2, 3.25, -1, 0, 'lab_wood_shelf', 0.22);
      signage.pushSignQuadTo(S, -0.4, 1.92, -6.34, 5.2, 1.62, 0, 1, 'lab_lang_screen', 0.95);
    }
    boxes.push({ x0: 5.58, x1: 6.25, z0: -5.65, z1: 5.45 });

    // 米白舒适 L 形沙发 + 圆角矮茶几（实拍图右中标志！）
    const sofaCol = [0.92, 0.89, 0.82], pillowCol = [0.80, 0.64, 0.44];
    addAABB(V, 1.8, 0, 0.4, 4.9, 0.44, 1.5, sofaCol, 0, 0);
    addAABB(V, 1.8, 0.44, 1.22, 4.9, 0.92, 1.54, sofaCol, 0, 0);
    addAABB(V, 4.0, 0, -1.8, 4.9, 0.44, 0.4, sofaCol, 0, 0);
    addAABB(V, 4.6, 0.44, -1.8, 4.94, 0.92, 1.54, sofaCol, 0, 0);
    addAABB(V, 2.3, 0.44, 0.92, 2.75, 0.78, 1.22, pillowCol, 0, 0);
    addAABB(V, 4.15, 0.44, -0.8, 4.55, 0.78, -0.35, [0.32, 0.56, 0.74], 0, 0);
    // 茶几
    addAABB(V, 2.1, 0.36, -1.25, 3.4, 0.42, -0.25, [0.94, 0.93, 0.90], 0, 0);
    addAABB(V, 2.55, 0, -0.95, 2.95, 0.36, -0.55, [0.42, 0.32, 0.24], 0, 0);
    boxes.push({ x0: 1.75, x1: 5.0, z0: -1.85, z1: 1.58 });

    // 中央偏左立式蓝色 AI 语音交互大屏立柱（实拍图中央亮蓝立屏！）
    addAABB(V, 0.15, 0, -1.65, 1.05, 0.12, -1.05, [0.88, 0.90, 0.94], 0, 0);
    addAABB(V, 0.24, 0.12, -1.48, 0.96, 1.98, -1.22, [0.94, 0.95, 0.98], 0, 0);
    if (signage) {
      signage.pushSignQuadTo(S, 0.60, 1.15, -1.20, 0.66, 1.48, 0, 1, 'lab_lang_kiosk', 1.05);
      signage.pushSignQuadTo(S, 0.60, 1.15, -1.50, 0.66, 1.48, 0, -1, 'lab_lang_kiosk', 1.05);
    }
    boxes.push({ x0: 0.10, x1: 1.10, z0: -1.70, z1: -1.00 });

    // 左侧两张浅橡木圆桌研讨区 + 椅子
    const oak = [0.85, 0.72, 0.52], leg = [0.32, 0.34, 0.38];
    for (const tz of [-3.4, 0.8]) {
      addAABB(V, -4.6, 0.72, tz - 0.85, -2.0, 0.78, tz + 0.85, oak, 0, 0);
      addAABB(V, -4.3, 0, tz - 0.65, -4.18, 0.72, tz + 0.65, leg, 0, 0);
      addAABB(V, -2.42, 0, tz - 0.65, -2.30, 0.72, tz + 0.65, leg, 0, 0);
      for (const ox of [-3.85, -2.75]) {
        for (const side of [-1, 1]) {
          addAABB(V, ox - 0.22, 0.42, tz + side * 1.12 - 0.20, ox + 0.22, 0.46, tz + side * 1.12 + 0.20, oak, 0, 0);
          addAABB(V, ox - 0.22, 0.46, tz + side * 1.28, ox + 0.22, 0.86, tz + side * 1.34, oak, 0, 0);
        }
      }
      boxes.push({ x0: -4.68, x1: -1.92, z0: tz - 1.15, z1: tz + 1.15 });
    }

    // 出口门
    addAABB(V, -4.8, 0, 6.12, -3.3, 2.30, 6.24, [0.46, 0.30, 0.18], 0, 0);
    addAABB(V, -4.85, 2.30, 6.08, -3.25, 2.60, 6.24, [0.16, 0.76, 0.44], 5, 0.95);

    const gpu = uploadRoomBuffers(V, S);
    return {
      id: 'lang_tech',
      building: '吉美 · 综合楼',
      name: '吉美 综合楼 · 语言科技实验室',
      spawn: { x: -1.1, y: 0, z: 3.8, yaw: -0.22, pitch: -0.02 },
      exitPos: { x: -4.05, z: 5.75 },
      bounds,
      floorHeightAt: () => 0,
      resolve: (x, z, r) => resolveAABBList(x, z, r, bounds, boxes),
      interact: (x, z) => {
        if (Math.hypot(x + 4.05, z - 5.75) < 1.95) return { type: 'exit', prompt: '按 [E] 走出语言科技实验室（按 L 切换其他实验室）' };
        if (Math.hypot(x - 0.6, z + 1.35) < 2.3) {
          return { type: 'lab_demo', prompt: '按 [E] 与 AI 多语种交互立屏对话', msg: '🗣️ AI 语言助手：“欢迎来到南宁数字科技学院语言科技实验室！Welcome · Chào mừng · ยินดีต้อนรับ！”' };
        }
        if (x > 0.8 && z > -2.4 && z < 2.6) {
          return {
            type: 'sit', sitMode: 'study',
            seat: { x: 2.8, y: 0, z: 0.72, yaw: 0.0 },
            prompt: '按 [E] 坐在米白沙发休闲研讨（再按 E 起身）',
            msg: '🛋️ 已落座语言科技实验室暖光沙发区，翻阅东盟语料库与智能翻译手册~'
          };
        }
        return null;
      },
      light: { dir: [0.18, 0.92, 0.26], sun: [0.96, 0.92, 0.84], sky: [0.72, 0.69, 0.64], gnd: [0.42, 0.38, 0.32], fog: [0.18, 0.17, 0.16] },
      ...gpu
    };
  }

  /* ================================================================
     9. 吉美 综合楼 · 人机交互与商科实验室 (biz_hci)
        1:1 复刻实拍图：4 级温润实木阶梯地台 + 整排纯白双屏交互机房桌 + 白色工学椅 + 金融/眼动分析大屏
     ================================================================ */
  function buildBizHciLab() {
    const V = [], S = [], boxes = [];
    const bounds = { x0: -6.2, x1: 6.2, z0: -6.8, z1: 6.4 };
    const H = 3.85;
    const stepD = 2.4, stepH = 0.16, startZ = -3.4;
    function floorHeightAt(x, z) {
      if (z < startZ) return 0;
      const idx = Math.min(3, Math.floor((z - startZ) / stepD));
      return (idx + 1) * stepH;
    }

    // 阶梯木地板 + 白色吊顶 + 墙面
    addAABB(V, -6.4, -0.16, -7.0, 6.4, 0.0, startZ, [0.66, 0.48, 0.30], 8, 3);
    for (let i = 0; i < 4; i++) {
      const z0 = startZ + i * stepD, z1 = (i === 3) ? 6.6 : (z0 + stepD);
      addAABB(V, -6.4, -0.16, z0, 6.4, (i + 1) * stepH, z1, [0.66, 0.48, 0.30], 8, 3);
    }
    addAABB(V, -6.4, H, -7.0, 6.4, H + 0.18, 6.6, [0.95, 0.96, 0.97], 0, 0);
    addAABB(V, -6.4, 0, -7.0, 6.4, H, -6.8, [0.92, 0.93, 0.95], 0, 0);
    addAABB(V, -6.4, 0, 6.4, 6.4, H, 6.6, [0.92, 0.93, 0.95], 0, 0);
    addAABB(V, -6.4, 0, -7.0, -6.2, H, 6.6, [0.90, 0.91, 0.93], 0, 0);
    addAABB(V, 6.2, 0, -7.0, 6.4, H, 6.6, [0.90, 0.91, 0.93], 0, 0);

    // 右墙整排明亮采光窗 + 吊顶平板LED灯
    for (let wz = -4.8; wz <= 4.4; wz += 3.0) {
      addAABB(V, 6.12, 1.0, wz - 1.2, 6.20, 3.05, wz + 1.2, [0.80, 0.90, 1.0], 5, 0.82);
    }
    for (const lx of [-3.2, 0.0, 3.2]) {
      for (const lz of [-4.6, -1.4, 1.8, 4.6]) {
        addAABB(V, lx - 0.65, H - 0.06, lz - 0.26, lx + 0.65, H, lz + 0.26, [1.0, 0.99, 0.96], 5, 1.55);
      }
    }

    // 前墙人机交互与商科大数据巨屏 + 教师中控台
    if (signage) {
      signage.pushSignQuadTo(S, 0, 1.98, -6.74, 5.6, 1.72, 0, 1, 'lab_hci_screen', 0.96);
    }
    addAABB(V, -1.3, 0, -5.6, 1.3, 0.88, -4.8, [0.94, 0.95, 0.97], 0, 0);
    boxes.push({ x0: -1.35, x1: 1.35, z0: -5.65, z1: -4.75 });

    // 4 级阶梯纯白双屏长排电脑桌 + 白色工学椅（实拍图：人机工程智能交互实验室！）
    const deskW = [0.95, 0.96, 0.98], blk = [0.10, 0.11, 0.13];
    for (let i = 0; i < 4; i++) {
      const yB = (i + 1) * stepH;
      const rz = startZ + i * stepD + 0.85;
      for (const [bx0, bx1] of [[-5.4, -0.85], [0.85, 5.4]]) {
        addAABB(V, bx0, yB + 0.72, rz - 0.38, bx1, yB + 0.77, rz + 0.34, deskW, 0, 0);
        addAABB(V, bx0 + 0.08, yB, rz - 0.34, bx0 + 0.18, yB + 0.72, rz + 0.30, deskW, 0, 0);
        addAABB(V, bx1 - 0.18, yB, rz - 0.34, bx1 - 0.08, yB + 0.72, rz + 0.30, deskW, 0, 0);
        // 每排 3 组宽屏显示器 + 白色转椅
        for (let k = 0; k < 3; k++) {
          const mx = bx0 + 0.78 + k * 1.48;
          addAABB(V, mx - 0.56, yB + 0.88, rz - 0.24, mx + 0.56, yB + 1.28, rz - 0.18, blk, 0, 0);
          addAABB(V, mx - 0.06, yB + 0.77, rz - 0.22, mx + 0.06, yB + 0.90, rz - 0.16, blk, 0, 0);
          if (signage) {
            signage.pushSignQuadTo(S, mx, yB + 1.08, rz - 0.17, 1.06, 0.34, 0, 1, 'pc_screen_xsh', 0.88);
          }
          addAABB(V, mx - 0.22, yB + 0.42, rz + 0.48, mx + 0.22, yB + 0.47, rz + 0.84, deskW, 0, 0);
          addAABB(V, mx - 0.22, yB + 0.47, rz + 0.80, mx + 0.22, yB + 0.92, rz + 0.86, deskW, 0, 0);
          addAABB(V, mx - 0.06, yB, rz + 0.62, mx + 0.06, yB + 0.42, rz + 0.74, [0.70, 0.73, 0.78], 0, 0);
        }
        boxes.push({ x0: bx0 - 0.05, x1: bx1 + 0.05, z0: rz - 0.42, z1: rz + 0.52 });
      }
    }

    // 出口门（左前角）
    addAABB(V, -6.24, 0, -5.8, -6.12, 2.30, -4.4, [0.30, 0.36, 0.44], 0, 0);
    addAABB(V, -6.22, 2.30, -5.8, -6.10, 2.60, -4.4, [0.16, 0.76, 0.44], 5, 0.95);

    const gpu = uploadRoomBuffers(V, S);
    return {
      id: 'biz_hci',
      building: '吉美 · 综合楼',
      name: '吉美 综合楼 · 人机交互与商科实验室',
      spawn: { x: 0.0, y: 0, z: -4.2, yaw: Math.PI, pitch: -0.02 },
      exitPos: { x: -5.6, z: -5.1 },
      bounds,
      floorHeightAt,
      resolve: (x, z, r) => resolveAABBList(x, z, r, bounds, boxes),
      interact: (x, z) => {
        if (Math.hypot(x + 5.6, z + 5.1) < 1.95) return { type: 'exit', prompt: '按 [E] 走出人机交互与商科实验室（按 L 切换其他实验室）' };
        if (z > -3.2 && z < 5.8) {
          return {
            type: 'sit', sitMode: 'type',
            seat: { x, y: floorHeightAt(x, z), z, yaw: 0.0 },
            prompt: '按 [E] 落座双屏人机交互工作站（再按 E 起身）',
            msg: '📊 已落座人机工程与商科双屏机房！正在运行眼动热力图与量化金融数据回测~'
          };
        }
        return null;
      },
      light: { dir: [0.22, 0.94, 0.24], sun: [0.95, 0.94, 0.92], sky: [0.74, 0.78, 0.84], gnd: [0.42, 0.38, 0.32], fog: [0.16, 0.18, 0.20] },
      ...gpu
    };
  }

  /* ================================================================
     10. 吉芯 6号实验楼 · 智能汽车与虚拟仿真实验室 (auto_sim)
         1:1 复刻实拍图：蓝白六边形无人车沙盘赛道 + 3辆ROS智能小车 + 2套三联曲面屏6-DOF驾驶仿真座舱 + 蓝光灯带
     ================================================================ */
  function buildAutoSimLab() {
    const V = [], S = [], boxes = [];
    const bounds = { x0: -7.2, x1: 7.2, z0: -7.2, z1: 7.0 };
    const H = 3.75;
    // 左半区天蓝地坪（驾驶仿真器区）+ 右半区暖木纹地板（无人车沙盘区）
    addAABB(V, -7.4, -0.15, -7.4, -0.6, 0.0, 7.2, [0.34, 0.66, 0.90], 8, 0);
    addAABB(V, -0.6, -0.15, -7.4, 7.4, 0.0, 7.2, [0.72, 0.56, 0.38], 8, 3);
    addAABB(V, -7.4, H, -7.4, 7.4, H + 0.18, 7.2, [0.94, 0.96, 0.98], 0, 0);
    addAABB(V, -7.4, 0, -7.4, 7.4, H, -7.2, [0.92, 0.95, 0.98], 0, 0);
    addAABB(V, -7.4, 0, 7.0, 7.4, H, 7.2, [0.92, 0.94, 0.96], 0, 0);
    addAABB(V, -7.4, 0, -7.4, -7.2, H, 7.2, [0.90, 0.93, 0.96], 0, 0);
    addAABB(V, 7.2, 0, -7.4, 7.4, H, 7.2, [0.90, 0.93, 0.96], 0, 0);

    // 标志性环形蓝光吊顶灯槽 + 白色平板灯（实拍图天蓝天花灯带！）
    addAABB(V, -6.8, H - 0.16, -6.8, 6.8, H - 0.08, -6.65, [0.32, 0.80, 1.0], 5, 1.55);
    addAABB(V, -6.8, H - 0.16,  6.5, 6.8, H - 0.08,  6.65, [0.32, 0.80, 1.0], 5, 1.55);
    addAABB(V, -6.8, H - 0.16, -6.8, -6.65, H - 0.08, 6.65, [0.32, 0.80, 1.0], 5, 1.55);
    addAABB(V,  6.65, H - 0.16, -6.8, 6.8, H - 0.08, 6.65, [0.32, 0.80, 1.0], 5, 1.55);
    for (const lx of [-4.2, 0.0, 4.2]) {
      for (const lz of [-4.4, 0.0, 4.2]) {
        addAABB(V, lx - 0.65, H - 0.06, lz - 0.30, lx + 0.65, H, lz + 0.30, [1.0, 1.0, 0.98], 5, 1.55);
      }
    }
    // 两侧深蓝窗帘
    for (const wz of [-4.8, -1.6, 1.6, 4.8]) {
      addAABB(V, -7.18, 0.1, wz - 0.55, -6.98, H - 0.25, wz + 0.55, [0.16, 0.42, 0.72], 0, 0);
      addAABB(V, 6.98, 0.1, wz - 0.55, 7.18, H - 0.25, wz + 0.55, [0.16, 0.42, 0.72], 0, 0);
    }

    // 前墙发光「智能汽车实验室 · AI赋能科技」大屏
    if (signage) {
      signage.pushSignQuadTo(S, 0.0, 2.25, -7.14, 7.2, 1.85, 0, 1, 'lab_auto_banner', 1.08);
      signage.pushSignQuadTo(S, 7.14, 2.15, -1.2, 5.2, 1.55, -1, 0, 'lab_auto_banner', 0.95);
    }

    // 左侧 2 套 1:1 实拍【三联曲面屏 6-DOF 动感驾驶仿真座舱】（DSC_4417 / DSC_4399！）
    for (const sz of [-3.6, 1.2]) {
      const cx = -4.2;
      // 六自由度黑色液压底盘 + 白色流线车架
      addAABB(V, cx - 1.15, 0.0, sz - 1.05, cx + 1.15, 0.32, sz + 1.05, [0.12, 0.14, 0.18], 0, 0);
      addAABB(V, cx - 0.65, 0.32, sz - 0.85, cx + 0.65, 0.54, sz + 0.82, [0.94, 0.96, 0.98], 0, 0);
      // 赛车桶椅（座垫 + 高靠背 + 头枕）
      addAABB(V, cx - 0.30, 0.54, sz + 0.05, cx + 0.30, 0.68, sz + 0.62, [0.14, 0.15, 0.18], 0, 0);
      addAABB(V, cx - 0.28, 0.68, sz + 0.50, cx + 0.28, 1.54, sz + 0.66, [0.12, 0.13, 0.16], 0, 0);
      addAABB(V, cx - 0.22, 1.08, sz + 0.46, cx + 0.22, 1.18, sz + 0.52, [0.22, 0.74, 1.0], 5, 0.8);
      // 方向盘支架 + 方向盘
      addAABB(V, cx - 0.14, 0.54, sz - 0.55, cx + 0.14, 1.05, sz - 0.36, [0.20, 0.22, 0.26], 0, 0);
      addAABB(V, cx - 0.22, 0.94, sz - 0.38, cx + 0.22, 1.22, sz - 0.30, [0.10, 0.11, 0.13], 0, 0);
      // 三联环绕曲面显示器支架 + 屏幕（显示高速公路自动驾驶仿真画面！）
      addAABB(V, cx - 0.95, 1.18, sz - 0.92, cx + 0.95, 1.82, sz - 0.82, [0.10, 0.12, 0.15], 0, 0);
      addAABB(V, cx - 1.38, 1.18, sz - 0.88, cx - 0.92, 1.82, sz - 0.44, [0.10, 0.12, 0.15], 0, 0);
      addAABB(V, cx + 0.92, 1.18, sz - 0.88, cx + 1.38, 1.82, sz - 0.44, [0.10, 0.12, 0.15], 0, 0);
      if (signage) {
        signage.pushSignQuadTo(S, cx, 1.50, sz - 0.80, 1.82, 0.58, 0, 1, 'lab_auto_cockpit', 1.0);
      }
      boxes.push({ x0: cx - 1.35, x1: cx + 1.35, z0: sz - 1.10, z1: sz + 1.10 });
    }

    // 右侧 1:1 实拍【蓝白六边形无人驾驶智能汽车沙盘赛道】（DSC_4470 / 智能汽车实验室.JPG！）
    const sbX = 2.9, sbZ = -0.8, sbW = 5.4, sbD = 6.2;
    const blueWall = [0.18, 0.56, 0.92], whiteCap = [0.95, 0.96, 0.98];
    // 沙盘沥青路面底板
    addAABB(V, sbX - sbW * 0.5, 0.02, sbZ - sbD * 0.5, sbX + sbW * 0.5, 0.08, sbZ + sbD * 0.5, [0.28, 0.31, 0.36], 0, 0);
    // 四周蓝白矮围栏（留出观赏视角）
    addAABB(V, sbX - sbW * 0.5, 0, sbZ - sbD * 0.5, sbX + sbW * 0.5, 0.68, sbZ - sbD * 0.5 + 0.16, blueWall, 0, 0);
    addAABB(V, sbX - sbW * 0.5, 0, sbZ + sbD * 0.5 - 0.16, sbX + sbW * 0.5, 0.68, sbZ + sbD * 0.5, blueWall, 0, 0);
    addAABB(V, sbX - sbW * 0.5, 0, sbZ - sbD * 0.5, sbX - sbW * 0.5 + 0.16, 0.68, sbZ + sbD * 0.5, blueWall, 0, 0);
    addAABB(V, sbX + sbW * 0.5 - 0.16, 0, sbZ - sbD * 0.5, sbX + sbW * 0.5, 0.68, sbZ + sbD * 0.5, blueWall, 0, 0);
    addAABB(V, sbX - sbW * 0.5, 0.68, sbZ - sbD * 0.5, sbX + sbW * 0.5, 0.74, sbZ - sbD * 0.5 + 0.18, whiteCap, 0, 0);
    addAABB(V, sbX - sbW * 0.5, 0.68, sbZ + sbD * 0.5 - 0.18, sbX + sbW * 0.5, 0.74, sbZ + sbD * 0.5, whiteCap, 0, 0);
    // 中央标志性蓝色六边形环岛
    addAABB(V, sbX - 0.95, 0.08, sbZ - 1.15, sbX + 0.95, 0.42, sbZ + 1.15, blueWall, 0, 0);
    addAABB(V, sbX - 1.15, 0.08, sbZ - 0.65, sbX + 1.15, 0.42, sbZ + 0.65, blueWall, 0, 0);
    addAABB(V, sbX - 0.85, 0.42, sbZ - 0.95, sbX + 0.85, 0.48, sbZ + 0.95, whiteCap, 0, 0);
    // 赛道内 3 辆 ROS 无人驾驶小车（底盘 + 激光雷达小圆帽 + 蓝光车灯！）
    for (const [cx, cz, col] of [[sbX - 1.65, sbZ - 1.6, [0.16, 0.76, 0.38]], [sbX + 1.65, sbZ + 0.4, [0.95, 0.48, 0.14]], [sbX - 0.2, sbZ + 2.1, [0.22, 0.68, 0.98]]]) {
      addAABB(V, cx - 0.26, 0.08, cz - 0.38, cx + 0.26, 0.28, cz + 0.38, col, 0, 0);
      addAABB(V, cx - 0.10, 0.28, cz - 0.10, cx + 0.10, 0.42, cz + 0.10, [0.12, 0.14, 0.18], 0, 0);
      addAABB(V, cx - 0.08, 0.36, cz - 0.08, cx + 0.08, 0.40, cz + 0.08, [0.28, 0.92, 1.0], 5, 1.2);
    }
    boxes.push({ x0: sbX - sbW * 0.5 - 0.08, x1: sbX + sbW * 0.5 + 0.08, z0: sbZ - sbD * 0.5 - 0.08, z1: sbZ + sbD * 0.5 + 0.08 });

    // 沙盘南侧 2 组开发调试工作站
    for (const dx of [1.2, 4.4]) {
      addAABB(V, dx - 0.95, 0.72, 4.0, dx + 0.95, 0.76, 4.7, whiteCap, 0, 0);
      addAABB(V, dx - 0.90, 0, 4.05, dx - 0.82, 0.72, 4.65, [0.52, 0.58, 0.66], 0, 0);
      addAABB(V, dx + 0.82, 0, 4.05, dx + 0.90, 0.72, 4.65, [0.52, 0.58, 0.66], 0, 0);
      addAABB(V, dx - 0.45, 0.84, 4.18, dx + 0.45, 1.22, 4.24, [0.12, 0.14, 0.16], 0, 0);
      if (signage) signage.pushSignQuadTo(S, dx, 1.03, 4.25, 0.84, 0.34, 0, 1, 'pc_screen_xsh', 0.9);
      boxes.push({ x0: dx - 1.0, x1: dx + 1.0, z0: 3.95, z1: 4.78 });
    }

    // 出口门
    addAABB(V, -1.6, 0, 6.92, -0.1, 2.35, 7.04, [0.18, 0.28, 0.42], 0, 0);
    addAABB(V, -1.65, 2.35, 6.88, -0.05, 2.66, 7.04, [0.16, 0.78, 0.48], 5, 1.0);

    const gpu = uploadRoomBuffers(V, S);
    return {
      id: 'auto_sim',
      building: '吉芯 · 6号实验楼',
      name: '吉芯 6号实验楼 · 智能汽车与虚拟仿真实验室',
      spawn: { x: -0.85, y: 0, z: 4.2, yaw: 0.05, pitch: -0.02 },
      exitPos: { x: -0.85, z: 6.55 },
      bounds,
      floorHeightAt: () => 0,
      resolve: (x, z, r) => resolveAABBList(x, z, r, bounds, boxes),
      interact: (x, z) => {
        if (Math.hypot(x + 0.85, z - 6.55) < 1.95) return { type: 'exit', prompt: '按 [E] 走出智能汽车仿真实验室（按 L 切换其他实验室）' };
        if (x < -1.4 && z < 3.4 && z > -5.5) {
          const bestZ = Math.abs(z + 3.6) < Math.abs(z - 1.2) ? -3.3 : 1.5;
          return {
            type: 'sit', sitMode: 'type',
            seat: { x: -4.2, y: 0.25, z: bestZ, yaw: 0.0 },
            prompt: '按 [E] 坐上三联屏 6-DOF 驾驶仿真座舱（再按 E 起身）',
            msg: '🏎️ 已进入六自由度驾驶仿真座舱！激光雷达 SLAM 与 L4 级自动驾驶仿真已启动~'
          };
        }
        if (x > -0.4 && z < 3.6 && z > -4.6) {
          return { type: 'lab_demo', prompt: '按 [E] 启动沙盘 ROS 无人驾驶小车编队', msg: '🚗 蓝白六边形沙盘内 3 辆 ROS 智能小车已启动自主避障与巡线测试！' };
        }
        return null;
      },
      light: { dir: [0.14, 0.95, 0.24], sun: [0.92, 0.95, 0.98], sky: [0.70, 0.80, 0.94], gnd: [0.38, 0.44, 0.50], fog: [0.16, 0.20, 0.26] },
      ...gpu
    };
  }

  /* ================================================================
     11. 吉芯 6号实验楼 · 工业互联网与机器人实验室 (ind_iot)
         1:1 复刻实拍图：透明玻璃围栏白色六轴机械臂工作站(CHAIFU) + 橙黑AGV复合移动机器人 + 智能立体产线
     ================================================================ */
  function buildIndIotLab() {
    const V = [], S = [], boxes = [];
    const bounds = { x0: -7.0, x1: 7.0, z0: -6.8, z1: 6.6 };
    const H = 3.70;
    // 浅灰工业防静电地坪 + 白顶 + 墙面
    addAABB(V, -7.2, -0.15, -7.0, 7.2, 0.0, 6.8, [0.76, 0.78, 0.80], 8, 0);
    addAABB(V, -7.2, H, -7.0, 7.2, H + 0.18, 6.8, [0.95, 0.96, 0.97], 0, 0);
    addAABB(V, -7.2, 0, -7.0, 7.2, H, -6.8, [0.92, 0.93, 0.95], 0, 0);
    addAABB(V, -7.2, 0, 6.6, 7.2, H, 6.8, [0.92, 0.93, 0.95], 0, 0);
    addAABB(V, -7.2, 0, -7.0, -7.0, H, 6.8, [0.90, 0.92, 0.94], 0, 0);
    addAABB(V, 7.0, 0, -7.0, 7.2, H, 6.8, [0.90, 0.92, 0.94], 0, 0);

    // 长条明亮LED顶灯 + 左侧深蓝窗帘
    for (const lx of [-4.0, 0.0, 4.0]) {
      for (const lz of [-4.2, -0.6, 3.0]) {
        addAABB(V, lx - 0.12, H - 0.06, lz - 1.25, lx + 0.12, H, lz + 1.25, [1.0, 1.0, 0.98], 5, 1.65);
      }
    }
    for (const wz of [-4.6, -1.4, 1.8, 4.8]) {
      addAABB(V, -7.18, 0.1, wz - 0.55, -6.98, H - 0.25, wz + 0.55, [0.16, 0.34, 0.58], 0, 0);
    }

    // 科技展示墙（「工业互联网实验室 · 智能制造工作站」）
    if (signage) {
      signage.pushSignQuadTo(S, 0.0, 2.20, -6.74, 7.6, 1.85, 0, 1, 'lab_iot_history', 1.0);
      signage.pushSignQuadTo(S, 6.94, 2.15, -1.2, 5.4, 1.58, -1, 0, 'lab_iot_history', 0.92);
    }

    // 1. 中央核心：白色六轴工业机械臂工作站 (CHAIFU) + 金属安全防护围栏（DSC_4509！）
    const rx = -0.4, rz = -1.2;
    // 防护围栏四角银色立柱与护栏横杆
    for (const [ox, oz] of [[-2.1, -1.9], [2.1, -1.9], [-2.1, 1.9], [2.1, 1.9]]) {
      addAABB(V, rx + ox - 0.06, 0, rz + oz - 0.06, rx + ox + 0.06, 1.55, rz + oz + 0.06, [0.76, 0.79, 0.83], 0, 0);
    }
    addAABB(V, rx - 2.1, 1.48, rz - 1.92, rx + 2.1, 1.55, rz - 1.86, [0.76, 0.79, 0.83], 0, 0);
    addAABB(V, rx - 2.1, 1.48, rz + 1.86, rx + 2.1, 1.55, rz + 1.92, [0.76, 0.79, 0.83], 0, 0);
    addAABB(V, rx - 2.12, 1.48, rz - 1.9, rx - 2.06, 1.55, rz + 1.9, [0.76, 0.79, 0.83], 0, 0);
    addAABB(V, rx + 2.06, 1.48, rz - 1.9, rx + 2.12, 1.55, rz + 1.9, [0.76, 0.79, 0.83], 0, 0);
    // 机械臂基座 + 旋转腰座 + 大臂 + 肘关节 + 前臂 + 精密夹爪！
    const armW = [0.94, 0.95, 0.96], jointB = [0.16, 0.18, 0.22];
    addAABB(V, rx - 0.55, 0, rz - 0.55, rx + 0.55, 0.78, rz + 0.55, [0.24, 0.27, 0.32], 0, 0);
    addAABB(V, rx - 0.30, 0.78, rz - 0.30, rx + 0.30, 1.18, rz + 0.30, armW, 0, 0);
    addAABB(V, rx - 0.22, 1.18, rz - 0.22, rx + 0.22, 1.42, rz + 0.22, jointB, 0, 0);
    addAABB(V, rx - 0.16, 1.38, rz - 0.18, rx + 0.42, 2.22, rz + 0.18, armW, 0, 0); // 上扬大臂
    addAABB(V, rx + 0.22, 2.08, rz - 0.20, rx + 0.54, 2.36, rz + 0.20, jointB, 0, 0); // 肘关节
    addAABB(V, rx + 0.38, 2.02, rz - 0.14, rx + 1.32, 2.28, rz + 0.14, armW, 0, 0); // 前伸小臂
    addAABB(V, rx + 1.26, 1.72, rz - 0.12, rx + 1.44, 2.10, rz + 0.12, [0.92, 0.42, 0.12], 0, 0); // 夹爪执行器
    // 工件装配台
    addAABB(V, rx + 0.95, 0, rz - 0.75, rx + 1.85, 0.92, rz + 0.75, [0.86, 0.88, 0.90], 0, 0);
    boxes.push({ x0: rx - 2.18, x1: rx + 2.18, z0: rz - 1.98, z1: rz + 1.98 });

    // 2. 右前亮眼实拍主角：橙黑配色 AGV 移动复合机器人（工业互联网实验室1.JPG！）
    const ax = 4.2, az = 1.6;
    addAABB(V, ax - 0.62, 0.10, az - 0.78, ax + 0.62, 0.68, az + 0.78, [0.96, 0.44, 0.10], 0, 0); // 活力安全橙车体
    addAABB(V, ax - 0.65, 0.04, az - 0.80, ax + 0.65, 0.22, az + 0.80, [0.14, 0.15, 0.18], 0, 0); // 黑色防撞底裙
    addAABB(V, ax - 0.35, 0.52, az - 0.80, ax + 0.35, 0.62, az - 0.76, [0.24, 0.88, 1.0], 5, 1.3); // 激光导航条
    // 顶部协作机械臂
    addAABB(V, ax - 0.18, 0.68, az - 0.18, ax + 0.18, 1.15, az + 0.18, [0.16, 0.18, 0.22], 0, 0);
    addAABB(V, ax - 0.12, 1.12, az - 0.12, ax + 0.14, 1.68, az + 0.12, [0.96, 0.44, 0.10], 0, 0);
    addAABB(V, ax - 0.10, 1.56, az - 0.48, ax + 0.10, 1.72, az + 0.10, [0.16, 0.18, 0.22], 0, 0);
    boxes.push({ x0: ax - 0.72, x1: ax + 0.72, z0: az - 0.86, z1: az + 0.86 });

    // 3. 左侧智能立体仓储货架与传送带产线
    for (let kz = -4.6; kz <= 1.8; kz += 2.1) {
      addAABB(V, -6.2, 0, kz - 0.45, -4.6, 2.35, kz + 0.45, [0.34, 0.40, 0.48], 0, 0);
      for (const shY of [0.55, 1.25, 1.95]) {
        addAABB(V, -6.05, shY, kz - 0.32, -4.75, shY + 0.32, kz + 0.32, [0.86, 0.74, 0.52], 0, 0);
      }
    }
    boxes.push({ x0: -6.3, x1: -4.5, z0: -5.2, z1: 2.4 });

    // 4. 前方白色 PLC 工业控制双机位操作台
    for (const dx of [-3.2, 1.2]) {
      addAABB(V, dx - 1.1, 0.74, 3.6, dx + 1.1, 0.79, 4.35, [0.94, 0.95, 0.97], 0, 0);
      addAABB(V, dx - 1.05, 0, 3.65, dx - 0.95, 0.74, 4.30, [0.76, 0.79, 0.82], 0, 0);
      addAABB(V, dx + 0.95, 0, 3.65, dx + 1.05, 0.74, 4.30, [0.76, 0.79, 0.82], 0, 0);
      addAABB(V, dx - 0.55, 0.88, 3.74, dx + 0.55, 1.26, 3.80, [0.12, 0.14, 0.16], 0, 0);
      if (signage) signage.pushSignQuadTo(S, dx, 1.07, 3.82, 1.02, 0.34, 0, 1, 'pc_screen_xsh', 0.9);
      boxes.push({ x0: dx - 1.15, x1: dx + 1.15, z0: 3.55, z1: 4.42 });
    }

    // 出口门
    addAABB(V, 4.4, 0, 6.52, 5.9, 2.35, 6.64, [0.24, 0.28, 0.34], 0, 0);
    addAABB(V, 4.35, 2.35, 6.48, 5.95, 2.66, 6.64, [0.16, 0.78, 0.48], 5, 1.0);

    const gpu = uploadRoomBuffers(V, S);
    return {
      id: 'ind_iot',
      building: '吉芯 · 6号实验楼',
      name: '吉芯 6号实验楼 · 工业互联网与机器人实验室',
      spawn: { x: 2.9, y: 0, z: 4.1, yaw: 0.38, pitch: -0.02 },
      exitPos: { x: 5.15, z: 6.15 },
      bounds,
      floorHeightAt: () => 0,
      resolve: (x, z, r) => resolveAABBList(x, z, r, bounds, boxes),
      interact: (x, z) => {
        if (Math.hypot(x - 5.15, z - 6.15) < 1.95) return { type: 'exit', prompt: '按 [E] 走出工业互联网实验室（按 L 切换其他实验室）' };
        if (Math.hypot(x - ax, z - az) < 2.6) {
          return { type: 'lab_demo', prompt: '按 [E] 调度橙色 AGV 移动复合机器人', msg: '🤖 AGV 复合机器人已接收 PLC 调度指令，正在沿磁轨前往智能仓储货架取料！' };
        }
        if (Math.hypot(x - rx, z - rz) < 3.6) {
          return { type: 'lab_demo', prompt: '按 [E] 启动 CHAIFU 六轴机械臂智能装配演示', msg: '🦾 CHAIFU 六轴工业机械臂已启动！0.02mm 重复定位精度，丝滑完成精密装配流水线~' };
        }
        return null;
      },
      light: { dir: [0.16, 0.95, 0.24], sun: [0.95, 0.96, 0.98], sky: [0.76, 0.80, 0.86], gnd: [0.44, 0.46, 0.48], fog: [0.18, 0.20, 0.22] },
      ...gpu
    };
  }

  /* ================================================================
     12. 吉芯 6号实验楼 · 碳中和能源与网联安全实验室 (carbon_net)
         1:1 复刻实拍图：左侧蓝地坪微电网储能机柜阵列 + 黄红安全隔离柱 + 右侧绿白六边形智慧协作圆桌与酸橙绿椅
     ================================================================ */
  function buildCarbonNetLab() {
    const V = [], S = [], boxes = [];
    const bounds = { x0: -6.8, x1: 6.8, z0: -6.6, z1: 6.6 };
    const H = 3.60;
    // 左侧钴蓝防静电地坪（微电网储能机柜区）+ 右侧浅灰地坪（六边形智慧研讨机房区）
    addAABB(V, -7.0, -0.15, -6.8, -1.6, 0.0, 6.8, [0.22, 0.46, 0.78], 8, 0);
    addAABB(V, -1.6, -0.15, -6.8, 7.0, 0.0, 6.8, [0.84, 0.86, 0.88], 8, 0);
    addAABB(V, -7.0, H, -6.8, 7.0, H + 0.18, 6.8, [0.95, 0.96, 0.97], 0, 0);
    addAABB(V, -7.0, 0, -6.8, 7.0, H, -6.6, [0.93, 0.94, 0.96], 0, 0);
    addAABB(V, -7.0, 0, 6.6, 7.0, H, 6.8, [0.93, 0.94, 0.96], 0, 0);
    addAABB(V, -7.0, 0, -6.8, -6.8, H, 6.8, [0.92, 0.94, 0.96], 0, 0);
    addAABB(V, 6.8, 0, -6.8, 7.0, H, 6.8, [0.92, 0.94, 0.96], 0, 0);

    // 吊顶白光LED面板灯
    for (const lx of [-4.0, 0.2, 4.2]) {
      for (const lz of [-4.2, -0.8, 2.6, 5.0]) {
        addAABB(V, lx - 0.65, H - 0.05, lz - 0.26, lx + 0.65, H, lz + 0.26, [1.0, 1.0, 0.97], 5, 1.55);
      }
    }

    // 前墙碳中和与车联网安全展板
    if (signage) {
      signage.pushSignQuadTo(S, 0.6, 2.05, -6.54, 6.8, 1.75, 0, 1, 'lab_carbon_panel', 1.02);
    }

    // 1. 左侧 4 台高大银灰碳中和微电网储能机柜 + 标志性黄红安全隔离护栏柱（碳中和能源互联网研究中心.JPG！）
    for (let i = 0; i < 4; i++) {
      const rz = -4.2 + i * 2.45;
      addAABB(V, -6.5, 0, rz - 1.05, -4.6, 2.55, rz + 1.05, [0.76, 0.79, 0.82], 0, 0);
      addAABB(V, -4.62, 2.45, rz - 1.02, -4.54, 2.58, rz + 1.02, [0.16, 0.78, 0.42], 5, 0.9);
      if (signage) {
        signage.pushSignQuadTo(S, -4.58, 1.32, rz, 1.88, 2.28, 1, 0, 'lab_rack_front', 0.55);
      }
    }
    // 黄黑/黄红安全隔离立柱与双道警戒横链
    for (let pz = -5.2; pz <= 4.4; pz += 1.9) {
      addAABB(V, -2.55, 0, pz - 0.14, -2.25, 0.08, pz + 0.14, [0.18, 0.20, 0.22], 0, 0);
      addAABB(V, -2.44, 0.08, pz - 0.04, -2.36, 0.96, pz + 0.04, [0.95, 0.80, 0.14], 0, 0);
      addAABB(V, -2.45, 0.68, pz - 0.045, -2.35, 0.82, pz + 0.045, [0.88, 0.16, 0.16], 0, 0);
    }
    addAABB(V, -2.42, 0.82, -5.2, -2.38, 0.88, 4.4, [0.92, 0.20, 0.16], 0, 0);
    boxes.push({ x0: -6.6, x1: -2.25, z0: -5.3, z1: 4.6 });

    // 2. 右侧 4 组 1:1 实拍【绿白六边形智慧协作圆桌 + 活力酸橙绿椅】（DSC_4516 / DSC_4515！）
    const limeGreen = [0.54, 0.84, 0.22], tblWhite = [0.96, 0.97, 0.98], legGrey = [0.68, 0.72, 0.76];
    const hexCenters = [[0.8, -2.6], [4.4, -2.6], [0.8, 2.0], [4.4, 2.0]];
    for (const [hx, hz] of hexCenters) {
      // 白面绿边六边形组合大桌（双叠矩形模拟六角桌面 + 酸橙绿中心岛）
      addAABB(V, hx - 1.15, 0.72, hz - 0.78, hx + 1.15, 0.77, hz + 0.78, tblWhite, 0, 0);
      addAABB(V, hx - 0.78, 0.72, hz - 1.15, hx + 0.78, 0.77, hz + 1.15, tblWhite, 0, 0);
      addAABB(V, hx - 0.42, 0.77, hz - 0.42, hx + 0.42, 0.81, hz + 0.42, limeGreen, 0, 0);
      addAABB(V, hx - 0.16, 0, hz - 0.16, hx + 0.16, 0.72, hz + 0.16, legGrey, 0, 0);
      // 周围 4 把鲜亮酸橙绿工学椅
      for (const [ox, oz] of [[-1.32, 0], [1.32, 0], [0, -1.32], [0, 1.32]]) {
        addAABB(V, hx + ox - 0.20, 0.42, hz + oz - 0.20, hx + ox + 0.20, 0.47, hz + oz + 0.20, limeGreen, 0, 0);
        addAABB(V, hx + ox + (ox > 0 ? 0.15 : (ox < 0 ? -0.21 : -0.20)), 0.47, hz + oz + (oz > 0 ? 0.15 : (oz < 0 ? -0.21 : -0.20)),
          hx + ox + (ox > 0 ? 0.21 : (ox < 0 ? -0.15 : 0.20)), 0.86, hz + oz + (oz > 0 ? 0.21 : (oz < 0 ? -0.15 : 0.20)), limeGreen, 0, 0);
        addAABB(V, hx + ox - 0.04, 0, hz + oz - 0.04, hx + ox + 0.04, 0.42, hz + oz + 0.04, legGrey, 0, 0);
      }
      boxes.push({ x0: hx - 1.38, x1: hx + 1.38, z0: hz - 1.38, z1: hz + 1.38 });
    }

    // 出口门
    addAABB(V, 1.4, 0, 6.52, 2.9, 2.35, 6.64, [0.22, 0.34, 0.30], 0, 0);
    addAABB(V, 1.35, 2.35, 6.48, 2.95, 2.66, 6.64, [0.16, 0.78, 0.48], 5, 1.0);

    const gpu = uploadRoomBuffers(V, S);
    return {
      id: 'carbon_net',
      building: '吉芯 · 6号实验楼',
      name: '吉芯 6号实验楼 · 碳中和能源与网联安全实验室',
      spawn: { x: -1.1, y: 0, z: 4.2, yaw: -0.08, pitch: -0.02 },
      exitPos: { x: 2.15, z: 6.15 },
      bounds,
      floorHeightAt: () => 0,
      resolve: (x, z, r) => resolveAABBList(x, z, r, bounds, boxes),
      interact: (x, z) => {
        if (Math.hypot(x - 2.15, z - 6.15) < 1.95) return { type: 'exit', prompt: '按 [E] 走出碳中和能源与网联安全实验室（按 L 切换其他实验室）' };
        if (x < -0.8 && z > -5.2 && z < 4.6) {
          return { type: 'lab_demo', prompt: '按 [E] 查看碳中和光伏微电网储能柜运行参数', msg: '🔋 微电网储能柜群运行正常！当前校园光伏发电 128.4kW，储能 SOC 96%，V2X 车联网通信加密全绿！' };
        }
        if (x > -0.6 && z > -4.6 && z < 4.2) {
          return {
            type: 'sit', sitMode: 'study',
            seat: { x, y: 0, z, yaw: 0.0 },
            prompt: '按 [E] 落座酸橙绿六边形智慧协作圆桌（再按 E 起身）',
            msg: '🟢 已落座碳中和与车联网安全协作研讨区！小组正在开展能源互联网与 V2X 安全攻防实训~'
          };
        }
        return null;
      },
      light: { dir: [0.16, 0.95, 0.24], sun: [0.95, 0.96, 0.96], sky: [0.76, 0.82, 0.86], gnd: [0.42, 0.48, 0.46], fog: [0.16, 0.20, 0.22] },
      ...gpu
    };
  }

  const rooms = {
    lab: buildLabRoom(),
    auto_sim: buildAutoSimLab(),
    ind_iot: buildIndIotLab(),
    carbon_net: buildCarbonNetLab(),
    supercompute: buildSupercomputeLab(),
    vr_mocap: buildVrMocapLab(),
    lang_tech: buildLangTechLab(),
    biz_hci: buildBizHciLab(),
    lecture: buildLectureRoom(),
    seminar: buildSeminarRoom(),
    canteen: buildCanteenRoom(),
    library: buildLibraryRoom()
  };

  // 室外教学楼 + 综合楼(吉美)4大实验室 + 六教实验楼(吉芯)4大实验室 + 吉星图书馆 + 1~4 号食堂实景入口坐标与 3D 发光门牌
  const libLm = world.landmarks.find(l => l.id === 'library');
  const c1Lm = world.landmarks.find(l => l.id === 'canteen1');
  const c2Lm = world.landmarks.find(l => l.id === 'canteen2');
  const c3Lm = world.landmarks.find(l => l.id === 'canteen3');
  const c4Lm = world.landmarks.find(l => l.id === 'canteen4');

  const portals = [
    // ---- 吉芯 6号实验楼（前沿 4 大实景实验室入口，沿东北立面整齐排布） ----
    {
      roomId: 'carbon_net',
      title: '吉芯 · 碳中和与网联安全实验室',
      x: -175.2, z: -25.1, radius: 5.0,
      returnX: -173.4, returnZ: -28.4, returnYaw: 0.45,
      nx: 0.466, nz: -0.885, slot: 'door_carbon_net', placePost: true
    },
    {
      roomId: 'lab',
      title: '吉芯 · 专业课机房',
      x: -163.0, z: -18.6, radius: 5.0,
      returnX: -161.2, returnZ: -21.9, returnYaw: 0.45,
      nx: 0.466, nz: -0.885, slot: 'door_lab', placePost: true
    },
    {
      roomId: 'auto_sim',
      title: '吉芯 · 智能汽车与虚拟仿真实验室',
      x: -150.7, z: -12.1, radius: 5.0,
      returnX: -148.9, returnZ: -15.4, returnYaw: 0.45,
      nx: 0.466, nz: -0.885, slot: 'door_auto_sim', placePost: true
    },
    {
      roomId: 'ind_iot',
      title: '吉芯 · 工业互联网与机器人实验室',
      x: -139.0, z: -6.0, radius: 5.0,
      returnX: -137.2, returnZ: -9.3, returnYaw: 0.45,
      nx: 0.466, nz: -0.885, slot: 'door_ind_iot', placePost: true
    },
    // ---- 吉美 综合楼（东南两翼 4 大实景实验室入口，避让中央穿楼隧道零穿模！） ----
    {
      roomId: 'lang_tech',
      title: '吉美 · 语言科技实验室',
      x: -377.3, z: 36.1, radius: 5.2,
      returnX: -375.3, returnZ: 39.6, returnYaw: -2.62,
      nx: 0.495, nz: 0.869, slot: 'door_lang_tech', placePost: true
    },
    {
      roomId: 'supercompute',
      title: '吉美 · 超算中心实验室',
      x: -361.0, z: 26.8, radius: 5.2,
      returnX: -359.0, returnZ: 30.3, returnYaw: -2.62,
      nx: 0.495, nz: 0.869, slot: 'door_supercompute', placePost: true
    },
    {
      roomId: 'vr_mocap',
      title: '吉美 · VR与动作捕捉实验室',
      x: -311.2, z: -1.2, radius: 5.2,
      returnX: -309.2, returnZ: 2.3, returnYaw: -2.62,
      nx: 0.495, nz: 0.869, slot: 'door_vr_mocap', placePost: true
    },
    {
      roomId: 'biz_hci',
      title: '吉美 · 人机交互与商科实验室',
      x: -297.2, z: -9.2, radius: 5.2,
      returnX: -295.2, returnZ: -5.7, returnYaw: -2.62,
      nx: 0.495, nz: 0.869, slot: 'door_biz_hci', placePost: true
    },
    // ---- 吉贤 2教 & 吉智 3教 ----
    {
      roomId: 'lecture',
      title: '吉贤 · 101 阶梯大教室',
      x: 68.5, z: -280.8, radius: 6.2,
      returnX: 72.23, returnZ: -282.84, returnYaw: Math.atan2(0.869, 0.494),
      nx: 0.869, nz: -0.494, slot: 'door_big_class', placePost: true
    },
    {
      roomId: 'seminar',
      title: '吉智 · 202 智慧小教室',
      x: 112.4, z: -303.2, radius: 6.2,
      returnX: 106.24, returnZ: -299.88, returnYaw: Math.atan2(-0.869, -0.494),
      nx: -0.869, nz: 0.494, slot: 'door_small_class', placePost: true
    }
  ];
  // 吉星图书馆实景大门入口（精准位于图书馆一层正门玻璃大门前 lPt(7.2, 0) = (148.29, -185.46)！）
  const libDoorX = 151.85 - 0.494 * 7.2;
  const libDoorZ = -179.20 - 0.869 * 7.2;
  portals.push({
    roomId: 'library',
    title: '吉星 · 图书馆正门大厅',
    x: libDoorX, z: libDoorZ, radius: 6.5,
    returnX: 151.85 - 0.494 * 10.5, returnZ: -179.20 - 0.869 * 10.5,
    returnYaw: Math.atan2(0.494, -0.869),
    nx: -0.494, nz: -0.869, slot: 'door_library', placePost: true
  });
  for (const [lm, title] of [[c1Lm, '1号食堂 · 餐厅大厅'], [c2Lm, '2号食堂 · 文和餐厅'], [c3Lm, '3号食堂 · 餐厅大厅'], [c4Lm, '4号食堂 · 乐达餐饮']]) {
    if (!lm) continue;
    const dx = lm.x - lm.bx, dz = lm.z - lm.bz;
    const dl = Math.hypot(dx, dz) || 1;
    portals.push({
      roomId: 'canteen',
      title,
      x: lm.x, z: lm.z, radius: 9.0,
      returnX: lm.x + (dx / dl) * 2.0, returnZ: lm.z + (dz / dl) * 2.0,
      returnYaw: Math.atan2(dx, -dz),
      nx: dx / dl, nz: dz / dl, slot: 'door_canteen',
      placePost: (lm === c1Lm || lm === c2Lm)
    });
  }

  // 在室外入口立起精致校园蓝金门牌立柱
  for (const p of portals) {
    if (!p.placePost) continue;
    const px = p.roomId === 'canteen' ? p.x + p.nx * 2.8 : p.x;
    const pz = p.roomId === 'canteen' ? p.z + p.nz * 2.8 : p.z;
    const gy = world.walkHeightAt(px, pz);
    const yaw = Math.atan2(-p.nx, p.nz);
    world.addBox(world.verts, px, gy - 0.3, pz, 2.35, 2.25, 0.16, yaw, [0.16, 0.24, 0.36], [0, 0]);
    world.addBox(world.verts, px, gy + 1.95, pz, 2.45, 0.10, 0.22, yaw, [0.98, 0.82, 0.38], [5, 1.1]);
    if (signage) {
      signage.addSignQuad(px + p.nx * 0.11, gy + 1.45, pz + p.nz * 0.11, 2.15, 0.72, p.nx, p.nz, p.slot, 0.55);
      signage.addSignQuad(px - p.nx * 0.11, gy + 1.45, pz - p.nz * 0.11, 2.15, 0.72, -p.nx, -p.nz, p.slot, 0.45);
    }
  }

  const labDirectory = [
    { group: '吉美 · 综合楼实验室（4间）', items: [
      { roomId: 'supercompute', label: '🖥️ 超算中心实验室', sub: '蓝紫霓虹吊顶 · 弧形巨幕 · 蛋壳座舱' },
      { roomId: 'vr_mocap',     label: '🥽 VR与动作捕捉实验室', sub: '数字文旅 VR 体验 · 红外动捕影棚' },
      { roomId: 'lang_tech',    label: '🗣️ 语言科技实验室', sub: '胡桃木展墙 · AI语音立屏 · 沙发研讨区' },
      { roomId: 'biz_hci',      label: '📊 人机交互与商科实验室', sub: '阶梯木地板 · 双屏白桌阵列' }
    ]},
    { group: '吉芯 · 6号实验楼实验室（4间）', items: [
      { roomId: 'lab',          label: '💻 专业课机房', sub: '数科院云桌面 · 三列专业上机室' },
      { roomId: 'auto_sim',     label: '🏎️ 智能汽车与虚拟仿真实验室', sub: '三联屏6-DOF驾驶座舱 · 无人车沙盘' },
      { roomId: 'ind_iot',      label: '🦾 工业互联网与机器人实验室', sub: 'CHAIFU六轴机械臂 · 橙色AGV机器人' },
      { roomId: 'carbon_net',   label: '🔋 碳中和能源与网联安全实验室', sub: '微电网储能机柜 · 六边形酸橙绿协作桌' }
    ]}
  ];

  let activeRoomId = null;
  let lastPortal = null;

  function findNearOutdoorPortal(x, z) {
    let best = null, bestD = 1e9;
    for (const p of portals) {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d <= p.radius && d < bestD) { bestD = d; best = p; }
    }
    return best;
  }

  function getActiveRoom() {
    return activeRoomId ? rooms[activeRoomId] : null;
  }

  function enterRoom(roomId, portalObj) {
    if (!rooms[roomId]) return null;
    activeRoomId = roomId;
    lastPortal = portalObj || portals.find(p => p.roomId === roomId) || null;
    return rooms[roomId];
  }

  function exitRoom() {
    const prev = lastPortal || portals.find(p => p.roomId === activeRoomId) || portals[0];
    activeRoomId = null;
    lastPortal = null;
    return prev;
  }

  return {
    rooms,
    portals,
    labDirectory,
    get activeRoomId() { return activeRoomId; },
    getActiveRoom,
    findNearOutdoorPortal,
    enterRoom,
    exitRoom
  };
};
