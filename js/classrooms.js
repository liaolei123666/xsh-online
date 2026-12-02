'use strict';
/* 3 间实拍风格 3D 校园教室室内系统（独立室内渲染管线，不破坏室外管线）
   1. lab     —— 吉芯 6号实验楼 · 专业课机房（木地板 + 白钢浅橡木电脑桌 + 联想显示器相院壁纸 + 条形LED顶灯 + 暖黄前墙时钟音箱）
   2. lecture —— 吉贤 2号教学楼 · 101 阶梯合堂大教室（9级可行走红棕木纹阶梯 + 银灰钢架连排木桌椅 + 蓝白竖条墙 + 1/2号悬挂屏 + 筒灯矩阵）
   3. seminar —— 吉智 3号教学楼 · 202 智慧多媒体小教室（浅灰瓷砖 + 600x600吊顶灯管与吸顶空调 + 三列双人浅木桌与灰塑料椅 + 双悬挂黄标屏 + 深蓝窗帘） */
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
            msg: '💻 已落座专业课机房！正在相院云桌面敲代码，可拖动鼠标 360° 查看认真上机的样子~'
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

  const rooms = {
    lab: buildLabRoom(),
    lecture: buildLectureRoom(),
    seminar: buildSeminarRoom(),
    canteen: buildCanteenRoom(),
    library: buildLibraryRoom()
  };

  // 室外教学楼 + 吉星图书馆 + 1~4 号食堂实景入口坐标与 3D 发光门牌（不破坏原有建筑！）
  const libLm = world.landmarks.find(l => l.id === 'library');
  const c1Lm = world.landmarks.find(l => l.id === 'canteen1');
  const c2Lm = world.landmarks.find(l => l.id === 'canteen2');
  const c3Lm = world.landmarks.find(l => l.id === 'canteen3');
  const c4Lm = world.landmarks.find(l => l.id === 'canteen4');

  const portals = [
    {
      roomId: 'lab',
      title: '吉芯 · 专业课机房',
      x: -156.5, z: -14.8, radius: 5.5,
      returnX: -154.5, returnZ: -17.0, returnYaw: 0.45,
      nx: 0.45, nz: -0.89, slot: 'door_lab', placePost: true
    },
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

  let activeRoomId = null;
  let lastPortal = null;

  function findNearOutdoorPortal(x, z) {
    for (const p of portals) {
      if (Math.hypot(x - p.x, z - p.z) <= p.radius) return p;
    }
    return null;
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
    get activeRoomId() { return activeRoomId; },
    getActiveRoom,
    findNearOutdoorPortal,
    enterRoom,
    exitRoom
  };
};
