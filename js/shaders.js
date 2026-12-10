'use strict';
/* 电影级 WebGL2 着色器集合：
   - 火烧云晚霞+蓝调星空天穹（多层体积感云层+日落暖散射）
   - 3D 坡度地表 + 反光石板广场/沥青路（style 8）+ 3D 塑胶跑道/绿茵球场（style 9）+ 夜景金色灯带（style 7）
   - 3D 实景中文牌匾着色器（SIGN_VS/SIGN_FS）
   - 山坡贴合 GPU 高度图实时阴影 + 地面贴花/灯光池 */
window.XSH = window.XSH || {};

window.XSH.SHADERS = {
  VS: `#version 300 es
  layout(location=0) in vec3 aPos;
  layout(location=1) in vec3 aNrm;
  layout(location=2) in vec3 aCol;
  layout(location=3) in vec2 aUV;
  layout(location=4) in vec2 aWall;
  layout(location=5) in vec2 aParam;
  uniform mat4 uMVP;
  uniform mat4 uLightVP;
  uniform vec3 uCam;
  uniform float uTime;
  uniform vec4 uSeasonW; // (春, 夏, 秋, 冬) 权重和=1
  out vec3 vNrm;
  out vec3 vCol;
  out vec2 vUV;
  out vec3 vWorld;
  out vec2 vWall;
  out vec2 vParam;
  out vec4 vShadowPos;
  void main() {
    vec3 pos = aPos;
    int st = int(floor(aParam.x + 0.5));
    if (st == 10) {
      // 3D 草簇按四季动态控制密度与高度（夏100%旺盛 / 春76%复苏 / 秋56%凋零 / 冬20%少许）+ 微风轻摆
      float cutoff = dot(uSeasonW, vec4(0.76, 1.00, 0.56, 0.20));
      float hScale = dot(uSeasonW, vec4(0.80, 1.16, 0.72, 0.44));
      float alive = 1.0 - smoothstep(cutoff - 0.08, cutoff + 0.02, aParam.y);
      float bladeH = aWall.x;
      float tip = aWall.y;
      float targetH = bladeH * hScale * alive;
      pos.y += (targetH - bladeH) * tip;
      if (alive < 0.02) pos.y -= 1.5;
      float sway = sin(uTime * 2.1 + aPos.x * 0.28 + aPos.z * 0.22) * (0.075 * tip * alive);
      pos.x += sway;
      pos.z += sway * 0.6;
    } else if (st == 11) {
      // 树冠与灌木微风轻柔呼吸摆动（消除静态硬块感）
      float tSway = sin(uTime * 1.35 + aPos.x * 0.21 + aPos.z * 0.19 + aPos.y * 0.35) * 0.042;
      pos.x += tSway;
      pos.z += tSway * 0.65;
    } else if (st == 13) {
      if (aWall.y > 0.5) {
        // 飘落紫荆花瓣仅在春季盛放期（及冬末极少量早蕾）出现，夏/秋季自动隐藏
        float petalSeason = uSeasonW.x + uSeasonW.w * 0.22;
        if (petalSeason < 0.24) pos.y -= 120.0;
      } else {
        // 洋紫荆花冠随微风轻柔摇曳呼吸
        float bSway = sin(uTime * 1.65 + aPos.x * 0.31 + aPos.z * 0.27) * 0.045;
        pos.x += bSway;
        pos.z -= bSway * 0.7;
      }
    }
    vNrm = aNrm;
    vCol = aCol;
    vUV = aUV;
    vWorld = pos;
    vWall = aWall;
    vParam = aParam;
    vShadowPos = uLightVP * vec4(pos, 1.0);
    gl_Position = uMVP * vec4(pos, 1.0);
  }`,

  FS: `#version 300 es
  precision highp float;
  in vec3 vNrm;
  in vec3 vCol;
  in vec2 vUV;
  in vec3 vWorld;
  in vec2 vWall;
  in vec2 vParam;
  in vec4 vShadowPos;

  uniform sampler2D uTex;
  uniform sampler2D uDetailTex;
  uniform sampler2D uShadowMap;
  uniform float uShadowEnabled;
  uniform float uShadowStrength;
  uniform float uShadowTexel;
  uniform float uPostFx;
  uniform float uUseTex;
  uniform vec3 uLight;
  uniform vec3 uSunCol;
  uniform vec3 uSkyAmb;
  uniform vec3 uGndAmb;
  uniform vec3 uFogCol;
  uniform float uFogNear, uFogFar;
  uniform float uExposure;
  uniform float uNight;
  uniform float uLateNight; // 1.0 = 凌晨 00:00~05:30 全校熄灯，仅路灯与部分熬夜宿舍亮灯！
  uniform float uRain;
  uniform float uMist;
  uniform float uSuperSunset;
  uniform float uAssam;
  uniform float uDrone;
  uniform float uTime;
  uniform vec4 uSeasonW; // (春, 夏, 秋, 冬)
  uniform vec3 uCam;
  uniform vec2 uHalfSize;
  uniform float uFlat;
  out vec4 outColor;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float fbm2(vec2 p) {
    return vnoise(p) * 0.65 + vnoise(p * 2.13 + vec2(17.1, 31.7)) * 0.35;
  }
  // 12-Tap 随机旋转泊松盘 PCF 实时软阴影（自然日光半影，无网格条纹 + 边缘柔滑渐隐）
  float sampleShadowPCF(vec4 sp, float ndl) {
    if (uShadowEnabled < 0.5 || uShadowStrength < 0.01) return 1.0;
    vec3 proj = sp.xyz / max(sp.w, 1e-5) * 0.5 + 0.5;
    if (proj.z > 0.999 || proj.z < 0.0) return 1.0;
    float edge = max(abs(proj.x - 0.5), abs(proj.y - 0.5));
    if (edge >= 0.5) return 1.0;
    float fade = 1.0 - smoothstep(0.40, 0.495, edge);
    float bias = max(0.00050, 0.0022 * (1.0 - ndl));
    float curD = proj.z - bias;
    float ang = hash21(gl_FragCoord.xy) * 6.2831853;
    float cs = cos(ang), sn = sin(ang);
    mat2 rot = mat2(cs, -sn, sn, cs);
    float r = uShadowTexel * 1.65;
    float occ = 0.0;
    occ += step(curD, texture(uShadowMap, proj.xy + rot * vec2(-0.326, -0.406) * r).r);
    occ += step(curD, texture(uShadowMap, proj.xy + rot * vec2(-0.840, -0.074) * r).r);
    occ += step(curD, texture(uShadowMap, proj.xy + rot * vec2(-0.696,  0.457) * r).r);
    occ += step(curD, texture(uShadowMap, proj.xy + rot * vec2(-0.203,  0.621) * r).r);
    occ += step(curD, texture(uShadowMap, proj.xy + rot * vec2( 0.962, -0.195) * r).r);
    occ += step(curD, texture(uShadowMap, proj.xy + rot * vec2( 0.473, -0.480) * r).r);
    occ += step(curD, texture(uShadowMap, proj.xy + rot * vec2( 0.519,  0.767) * r).r);
    occ += step(curD, texture(uShadowMap, proj.xy + rot * vec2( 0.185, -0.893) * r).r);
    occ += step(curD, texture(uShadowMap, proj.xy + rot * vec2( 0.507,  0.064) * r).r);
    occ += step(curD, texture(uShadowMap, proj.xy + rot * vec2( 0.896,  0.412) * r).r);
    occ += step(curD, texture(uShadowMap, proj.xy + rot * vec2(-0.322, -0.933) * r).r);
    occ += step(curD, texture(uShadowMap, proj.xy + rot * vec2(-0.792, -0.598) * r).r);
    float lit = occ / 12.0;
    return mix(1.0, lit, fade * uShadowStrength);
  }
  // 轻量物理环境反射（模拟天空/地平线/夕阳/超级火烧云/晨雾/夜空 IBL）
  vec3 evalEnvReflection(vec3 R) {
    float ry = clamp(R.y, 0.0, 1.0);
    vec3 skyR = mix(uFogCol * 1.08, uSkyAmb * 1.48, pow(ry, 0.52));
    float sunsetF = max((1.0 - smoothstep(0.02, 0.42, abs(uLight.y - 0.08))) * (1.0 - uNight), uSuperSunset);
    float sunR = max(dot(R, uLight), 0.0);
    vec3 sunsetTint = mix(vec3(1.0, 0.52, 0.22), vec3(1.15, 0.36, 0.26), uSuperSunset);
    skyR += sunsetTint * pow(sunR, 4.0) * sunsetF * (0.68 + uSuperSunset * 0.65);
    skyR += uSunCol * pow(sunR, 26.0) * 0.58 * (1.0 - uNight) * (1.0 - uRain * 0.7);
    skyR = mix(skyR, vec3(0.86, 0.90, 0.95), uMist * 0.42 * (1.0 - ry * 0.5));
    vec3 gndR = mix(uGndAmb * 0.85, vec3(0.18, 0.15, 0.12), uNight * 0.6);
    vec3 env = mix(gndR, skyR, smoothstep(-0.18, 0.14, R.y));
    return mix(env, env * 0.55 + vec3(0.22, 0.17, 0.11), uNight * 0.55);
  }

  void main() {
    if (uFlat > 0.5 && uUseTex < 0.5) {
      outColor = vec4(1.0, 0.0, 0.0, 1.0);
      return;
    }

    float dist = length(vWorld - uCam);
    int style = int(floor(vParam.x + 0.5));
    vec3 base = vCol;
    vec3 emissive = vec3(0.0);
    float specBoost = 0.0;
    float roughness = 0.85;
    float envReflAmt = 0.0;
    float sssAmt = 0.0;
    vec3 n = normalize(vNrm);
    vec3 V = normalize(uCam - vWorld);

    if (uUseTex > 0.5) {
      // 3D 地形：卫星底图 + 远山无缝衔接 + 坡度/材质感知细节
      vec2 edgeD = abs(vWorld.xz) / max(uHalfSize, vec2(1.0));
      float outMask = smoothstep(0.92, 1.06, max(edgeD.x, edgeD.y));
      vec2 uvC = clamp(vUV, vec2(0.002), vec2(0.998));
      vec2 dx = dFdx(vUV) * 0.45;
      vec2 dy = dFdy(vUV) * 0.45;
      vec3 sat = textureGrad(uTex, uvC, dx, dy).rgb;

      float farN = fbm2(vWorld.xz * 0.012);
      float farF = fbm2(vWorld.xz * 0.055);
      vec3 farForest = mix(vec3(0.16, 0.28, 0.13), vec3(0.28, 0.37, 0.18), farN);
      vec3 farSpring = mix(vec3(0.20, 0.36, 0.14), vec3(0.34, 0.48, 0.19), farN);
      vec3 farAutumn = mix(vec3(0.34, 0.27, 0.13), vec3(0.52, 0.38, 0.17), farN);
      vec3 farWinter = mix(vec3(0.22, 0.24, 0.18), vec3(0.31, 0.31, 0.24), farN);
      farForest = farSpring * uSeasonW.x + farForest * uSeasonW.y + farAutumn * uSeasonW.z + farWinter * uSeasonW.w;
      farForest *= 0.82 + 0.36 * farF;
      sat = mix(sat, farForest, outMask);

      float lum = dot(sat, vec3(0.299, 0.587, 0.114));
      float maxC = max(sat.r, max(sat.g, sat.b));
      float minC = min(sat.r, min(sat.g, sat.b));
      float satChroma = maxC - minC;

      float isGrass = smoothstep(0.010, 0.055, sat.g - sat.r) * smoothstep(0.015, 0.075, sat.g - sat.b);
      // 仅匹配外部红塑胶跑道（校内操场已由 3D 几何覆盖），避免误伤黄褐色裸土
      float isTrack = smoothstep(0.155, 0.215, sat.r - sat.g) * smoothstep(0.24, 0.34, sat.r - sat.b);
      float isWater = smoothstep(0.025, 0.09, sat.b - sat.r) * smoothstep(0.01, 0.055, sat.b - sat.g);
      // 识别所有校园及周边山坡的黄土/褐土/干草裸地（单指标暖度判定，不误伤灰白沥青路、红跑道与水面）
      float warm = 0.5 * (sat.r + sat.g) - sat.b;
      float isWhiteRoof = smoothstep(0.88, 0.96, lum) * (1.0 - smoothstep(0.03, 0.10, satChroma));
      float isBareEarth = smoothstep(0.024, 0.052, warm)
        * (1.0 - isWater) * (1.0 - isTrack) * (1.0 - isWhiteRoof);
      float isRoad = clamp(1.0 - max(isGrass, isBareEarth) - isTrack - isWater, 0.0, 1.0) * (1.0 - smoothstep(0.05, 0.18, satChroma));

      float nearF = 1.0 - smoothstep(6.0, 68.0, dist);
      float microF = 1.0 - smoothstep(2.0, 26.0, dist);

      float nMacro = vnoise(vWorld.xz * 0.26);
      float nMid = vnoise(vWorld.xz * 1.7);
      float nFine = vnoise(vWorld.xz * 7.8);
      float nMicro = vnoise(vWorld.xz * 24.0);

      float slope = clamp(1.0 - n.y, 0.0, 1.0);
      float steep = smoothstep(0.04, 0.22, slope);

      // 多尺度四季亚热带校园草坪（春复苏嫩绿 / 夏旺盛翠绿 / 秋凋零枯黄 / 冬疏草残绿）
      float grassPatch = fbm2(vWorld.xz * 0.045 + vec2(4.2, 9.1));
      float grassClump = vnoise(vWorld.xz * 0.42);
      float grassBlade = vnoise(vWorld.xz * 3.8) * 0.6 + vnoise(vWorld.xz * 13.5) * 0.4;
      float grassMicro = vnoise(vWorld.xz * 30.0);

      vec3 spDeep = vec3(0.16, 0.34, 0.13), spRich = vec3(0.28, 0.49, 0.17), spSun = vec3(0.46, 0.62, 0.22);
      vec3 suDeep = vec3(0.11, 0.27, 0.09), suRich = vec3(0.19, 0.41, 0.13), suSun = vec3(0.35, 0.53, 0.18);
      vec3 auDeep = vec3(0.27, 0.23, 0.11), auRich = vec3(0.45, 0.36, 0.16), auSun = vec3(0.60, 0.47, 0.22);
      vec3 wiDeep = vec3(0.23, 0.23, 0.17), wiRich = vec3(0.31, 0.31, 0.22), wiSun = vec3(0.39, 0.36, 0.25);

      vec3 grassDeep = spDeep * uSeasonW.x + suDeep * uSeasonW.y + auDeep * uSeasonW.z + wiDeep * uSeasonW.w;
      vec3 grassRich = spRich * uSeasonW.x + suRich * uSeasonW.y + auRich * uSeasonW.z + wiRich * uSeasonW.w;
      vec3 grassSunny = spSun * uSeasonW.x + suSun * uSeasonW.y + auSun * uSeasonW.z + wiSun * uSeasonW.w;

      // 冬季草地仅少许斑块保留残绿，其余过渡为干枯冬土
      float winterPatch = smoothstep(0.46, 0.72, grassPatch * 0.7 + grassClump * 0.3);
      float springRevive = smoothstep(0.12, 0.56, grassPatch * 0.6 + grassClump * 0.4);
      float bareCover = uSeasonW.x * (0.78 + 0.14 * springRevive)
                      + uSeasonW.y * 0.94
                      + uSeasonW.z * (0.76 + 0.14 * grassPatch)
                      + uSeasonW.w * (0.20 + 0.38 * winterPatch);

      vec3 meadowCol = mix(grassDeep, grassRich, smoothstep(0.20, 0.72, grassPatch));
      meadowCol = mix(meadowCol, grassSunny, smoothstep(0.42, 0.84, grassClump) * (0.48 + 0.30 * (1.0 - steep)));
      // 冬季零星枯草与少许耐寒青草对比
      meadowCol = mix(meadowCol, vec3(0.20, 0.33, 0.14), uSeasonW.w * smoothstep(0.68, 0.88, grassPatch) * 0.48);
      float satShade = clamp(0.68 + 0.54 * lum, 0.62, 1.18);
      meadowCol *= satShade * (0.82 + 0.34 * grassBlade) * (0.90 + 0.20 * grassMicro * microF);
      meadowCol = mix(meadowCol, meadowCol * vec3(0.91, 0.95, 0.84), steep * 0.24);

      vec3 grassDet = mix(grassDeep * 1.12, grassSunny * 0.96, smoothstep(0.26, 0.72, nMid));
      grassDet *= (0.78 + 0.44 * nFine) * (0.88 + 0.24 * nMicro * microF);

      float asphalt = (0.86 + 0.20 * nFine + 0.14 * nMicro * microF) * (0.93 + 0.14 * nMacro);
      vec2 tileG = abs(fract(vWorld.xz * 0.5) - 0.5);
      float seam = smoothstep(0.47, 0.495, max(tileG.x, tileG.y)) * microF * smoothstep(0.32, 0.52, lum);
      vec3 roadDet = sat * asphalt * (1.0 - seam * 0.08);
      vec3 trackDet = sat * (0.88 + 0.24 * nFine) * (0.92 + 0.16 * nMicro * microF);

      float strata = 0.88 + 0.22 * sin(vWorld.y * 2.2 + nMid * 3.0);
      vec3 earthDet = sat * (0.82 + 0.24 * nMid + 0.16 * nFine) * (0.90 + 0.20 * nMicro * microF);
      earthDet = mix(earthDet, earthDet * strata * vec3(1.02, 0.98, 0.92), steep * 0.45);
      // 冬季裸土稍显清冷灰褐
      earthDet = mix(earthDet, vec3(dot(earthDet, vec3(0.3, 0.55, 0.15))) * vec3(1.02, 0.97, 0.88), uSeasonW.w * 0.35);

      float grassMask = clamp(max(isGrass, isBareEarth * bareCover), 0.0, 1.0);
      vec3 g = earthDet;
      g = mix(g, roadDet, isRoad);
      // 裸土与枯坡按四季动态覆绿，原有绿地同步响应四季色调
      g = mix(g, meadowCol, isBareEarth * bareCover);
      float existSeasonMix = 0.34 + nearF * 0.48 + (uSeasonW.z + uSeasonW.w) * 0.36;
      g = mix(g, mix(sat * (0.86 + 0.28 * nMid), mix(meadowCol, grassDet * (0.58 + 0.82 * lum), 0.35), clamp(existSeasonMix, 0.0, 0.94)), isGrass);
      g = mix(g, trackDet, isTrack);

      if (isWater > 0.1) {
        float rip = vnoise(vWorld.xz * 2.4 + vec2(uTime * 0.7, -uTime * 0.45));
        g = mix(g, sat * (0.92 + 0.18 * rip) + vec3(0.03, 0.05, 0.08) * rip, isWater);
        specBoost = isWater * 0.65;
        roughness = mix(roughness, 0.14, isWater);
        envReflAmt = max(envReflAmt, isWater * 0.55);
      }

      float bX = (vnoise(vWorld.xz * 3.2 + vec2(0.15, 0.0)) - vnoise(vWorld.xz * 3.2 - vec2(0.15, 0.0))) * (0.12 * nearF + 0.06 * steep);
      float bZ = (vnoise(vWorld.xz * 3.2 + vec2(0.0, 0.15)) - vnoise(vWorld.xz * 3.2 - vec2(0.0, 0.15))) * (0.12 * nearF + 0.06 * steep);
      n = normalize(n + vec3(bX, 0.0, bZ));

      if (uRain > 0.01) {
        float puddle = smoothstep(0.32, 0.68, fbm2(vWorld.xz * 0.18)) * (1.0 - steep * 0.85) * (1.0 - grassMask * 0.72);
        float wet = clamp((isRoad * 0.85 + isTrack * 0.75 + 0.35 - grassMask * 0.16) * uRain, 0.0, 1.0);
        g *= 1.0 - wet * 0.24;
        float rip = sin(length(fract(vWorld.xz * 0.85) - 0.5) * 32.0 - uTime * 9.0) * 0.5 + 0.5;
        float wetShine = wet * (0.45 + 0.55 * puddle) * (1.0 - grassMask * 0.65);
        specBoost = max(specBoost, wetShine * 0.90);
        roughness = mix(roughness, 0.10, wetShine);
        envReflAmt = max(envReflAmt, wetShine * 0.68);
        // 动态雨滴涟漪微法线扰动
        float ripX = cos(length(fract(vWorld.xz * 0.85) - 0.5) * 32.0 - uTime * 9.0) * wetShine * microF * 0.07;
        n = normalize(n + vec3(ripX, 0.0, -ripX * 0.8));
        vec3 reflCol = mix(uSkyAmb * 1.15, vec3(0.42, 0.34, 0.22), uNight * 0.55);
        g = mix(g, g * 0.65 + reflCol * (0.42 + 0.12 * rip * microF), wetShine * 0.42);
        // 阿萨姆黄泥山雨天效果（仅在 uAssam > 0.05 时启用，正常雨天保持清透湿润地面！）
        if (uAssam > 0.05) {
          float mudFlow = fbm2(vec2(vWorld.x * 0.14 + vWorld.z * 0.14, vWorld.y * 0.55 + uTime * 1.8));
          float mudStreak = smoothstep(0.32, 0.72, mudFlow);
          float slopeMud = clamp((steep * 1.35 + (1.0 - grassMask) * 0.35) * uRain * uAssam * (0.55 + 0.45 * mudStreak), 0.0, 0.90);
          vec3 assamMud = mix(vec3(0.54, 0.31, 0.11), vec3(0.78, 0.50, 0.20), mudStreak);
          float mudFoam = smoothstep(0.70, 0.88, fbm2(vec2(vWorld.x * 0.35, vWorld.y * 1.1 + uTime * 3.2))) * steep * uRain * uAssam;
          assamMud = mix(assamMud, vec3(0.91, 0.80, 0.62), mudFoam * 0.55);
          g = mix(g, assamMud, slopeMud * 0.78);
          specBoost = max(specBoost, slopeMud * 0.72);
          roughness = mix(roughness, 0.14, slopeMud * 0.85);
        }
      }

      float gLum = dot(g, vec3(0.299, 0.587, 0.114));
      // 融合 512x512 无缝实景 PBR 微纹理（消除卫星图近看模糊，赋予草坪/路面实拍颗粒感！）
      vec3 detG = texture(uDetailTex, vWorld.xz * 0.19).rgb;
      vec3 detFine = texture(uDetailTex, vWorld.xz * 0.72).rgb;
      float microGrain = mix(1.0, (0.86 + 0.28 * detG.r) * (0.92 + 0.16 * detFine.b), nearF * 0.85);
      g *= microGrain;
      // 柔和自然化亚热带实拍色温（避免合成荧光绿，贴近无人机航拍实景！）
      g = mix(vec3(dot(g, vec3(0.299, 0.587, 0.114))), g, 1.06);
      base = g * vCol;
    } else if (style == 5) {
      float glow = max(0.35, vParam.y);
      // 路灯灯头 (vParam.y >= 3.0) 通宵保持高亮度；普通商业/景观发光字过了0点自动熄灯！
      float isLamp = step(2.8, vParam.y);
      float lateKeep = mix(1.0 - uLateNight * 0.88, 1.0, isLamp);
      float nightBoost = isLamp > 0.5 ? (1.0 + uNight * 2.2) : (1.0 + glow * (0.65 + uNight * 1.4) * lateKeep);
      vec3 col = base * (isLamp > 0.5 ? (1.15 + glow * 0.35) * nightBoost : nightBoost);
      if (isLamp < 0.5 && uLateNight > 0.5) col *= 0.28;
      float f = clamp((dist - uFogNear) / max(1.0, uFogFar - uFogNear), 0.0, 1.0);
      outColor = vec4(mix(col, uFogCol, f * 0.65), 1.0);
      return;
    } else if (style == 7) {
      // 建筑暖金轮廓 LED 灯带与夜间发光大台阶（过了0点自动熄灯，彻底融入暗夜！）
      float ledOn = clamp(smoothstep(0.03, 0.42, uNight) * max(0.58, vParam.y) * (1.0 - uLateNight), 0.0, 1.0);
      vec3 dayGold = mix(vec3(0.78, 0.73, 0.65), base, 0.45) * (0.68 + 0.32 * max(dot(n, uLight), 0.0)) * mix(1.0, 0.20, uLateNight);
      vec3 nightGold = vec3(1.0, 0.78, 0.34) * (1.0 + 0.14 * uRain);
      vec3 col = mix(dayGold, nightGold, ledOn);
      float f = clamp((dist - uFogNear) / max(1.0, uFogFar - uFogNear), 0.0, 1.0);
      outColor = vec4(mix(col, uFogCol, f * 0.55), 1.0);
      return;
    } else if (style == 8) {
      // 实体精装广场地砖 / 沥青主干道 / 山坡水泥马路 / 室内实木纹地板（vParam.y: 0=石板广场, 1=沥青双车道, 2=水泥马路, 3=实木纹地板）
      float micro = 1.0 - smoothstep(4.0, 48.0, dist);
      float fresnel = pow(1.0 - max(dot(n, V), 0.0), 3.2);
      if (vParam.y > 2.5) {
        // 机房与阶梯大教室温润木纹地板（长条木板拼缝 + 细腻木纹肌理 + 柔和清漆反光）
        vec2 wUV = vWorld.xz * vec2(3.6, 0.75);
        vec2 wf = fract(wUV);
        vec2 wid = floor(wUV);
        float stagger = fract(wUV.y + mod(wid.x, 2.0) * 0.5);
        float plankSeam = (1.0 - smoothstep(0.0, 0.055, min(wf.x, 1.0 - wf.x))) * 0.85
                        + (1.0 - smoothstep(0.0, 0.028, min(stagger, 1.0 - stagger))) * 0.65;
        float fiber = vnoise(vec2(vWorld.x * 22.0, vWorld.z * 2.8 + hash21(wid) * 13.0));
        float plankTone = 0.90 + 0.18 * hash21(vec2(wid.x, floor(wUV.y + mod(wid.x, 2.0) * 0.5)));
        base = base * plankTone * (0.91 + 0.18 * fiber) * (1.0 - clamp(plankSeam, 0.0, 1.0) * 0.26);
        emissive += vec3(0.95, 0.88, 0.76) * fresnel * 0.10;
        specBoost = 0.34;
        roughness = 0.34;
      } else if (vParam.y > 1.5) {
        // 校园山坡水泥马路（参考实拍 #20/#21/#77：浅暖灰混凝土板块 + 横向黑胶伸缩缝 + 纵向中缝 + 轻微胎痕 + PBR微肌理）
        vec3 detC = texture(uDetailTex, vWorld.xz * 0.28).rgb;
        float grain = (0.88 + 0.22 * detC.r) * (0.94 + 0.12 * detC.g * micro);
        float slabJoint = 1.0 - smoothstep(0.0, 0.035, abs(fract(vWall.x / 5.2) - 0.5));
        float midJoint = 1.0 - smoothstep(0.0, 0.022, abs(vWall.y));
        float tireTrack = exp(-pow((abs(vWall.y) - 0.24) * 9.5, 2.0)) * 0.08;
        float edgeShade = smoothstep(0.41, 0.50, abs(vWall.y)) * 0.14;
        base = base * grain * (1.0 - tireTrack - edgeShade);
        base = mix(base, vec3(0.24, 0.24, 0.23), clamp(slabJoint * 0.65 + midJoint * 0.50, 0.0, 1.0) * (0.35 + 0.65 * micro));
        // 路口淡黄/白减速带或边线微提示
        float edgeW = smoothstep(0.42, 0.44, abs(vWall.y)) * (1.0 - smoothstep(0.46, 0.48, abs(vWall.y)));
        base = mix(base, vec3(0.88, 0.88, 0.84), edgeW * 0.45);
        if (uAssam > 0.05 && uRain > 0.05) {
          float roadSlope = smoothstep(0.01, 0.12, 1.0 - n.y);
          float rFlow = fbm2(vec2(vWall.y * 3.2, vWall.x * 0.16 + uTime * 2.8));
          float rRip = sin(length(fract(vWorld.xz * 0.72) - 0.5) * 30.0 - uTime * 8.5) * 0.5 + 0.5;
          float mudAmt = clamp(uRain * uAssam * (0.76 + 0.20 * roadSlope) * (0.78 + 0.22 * rFlow), 0.0, 0.96);
          vec3 assamRoad = mix(vec3(0.56, 0.32, 0.11), vec3(0.82, 0.55, 0.24), clamp(rFlow * 0.85 + rRip * 0.22, 0.0, 1.0));
          float rFoam = smoothstep(0.64, 0.84, vnoise(vec2(vWall.y * 8.0, vWall.x * 0.5 + uTime * 4.2))) * uRain * uAssam;
          assamRoad = mix(assamRoad, vec3(0.94, 0.84, 0.68), rFoam * 0.58);
          base = mix(base, assamRoad, mudAmt);
        }
        float wetGloss = clamp(0.14 + uRain * 0.80 + uMist * 0.28, 0.0, 1.0);
        base *= 1.0 - uRain * 0.22 - uMist * 0.06;
        vec3 skyRefl = mix(uFogCol * 0.9, vec3(0.95, 0.62, 0.34), max(smoothstep(0.0, 0.4, 1.0 - abs(uLight.y - 0.1)) * (1.0 - uNight), uSuperSunset));
        skyRefl = mix(skyRefl, vec3(0.58, 0.46, 0.28), uNight * 0.72);
        emissive += skyRefl * fresnel * wetGloss * (0.20 + 0.42 * uRain + 0.18 * uSuperSunset);
        specBoost = 0.18 + uRain * 0.82 + uMist * 0.22;
        roughness = mix(0.64, 0.12, max(uRain, uMist * 0.45));
        envReflAmt = 0.10 + uRain * 0.62 + uMist * 0.24;
        // 水泥路面细颗粒与伸缩缝微法线凹凸
        float cBump = (vnoise(vWorld.xz * 9.5 + vec2(0.08, 0.0)) - vnoise(vWorld.xz * 9.5 - vec2(0.08, 0.0))) * 0.09 * micro;
        n = normalize(n + vec3(cBump, 0.0, cBump * 0.7));
      } else if (vParam.y > 0.5) {
        // 沥青双车道（参考实拍 #14/#17/#65/#78：深灰沥青 + 碎石矿粒肌理 + 白边线 + 白虚线 + 斑马线）
        vec3 detA = texture(uDetailTex, vWorld.xz * 0.42).rgb;
        float grain = (0.86 + 0.24 * detA.r) * (0.93 + 0.14 * detA.b * micro);
        base *= grain;
        // 轮胎碾压微亮车辙（真实沥青路面光泽变化）
        float wheelWear = exp(-pow((abs(vWall.y) - 0.24) * 9.0, 2.0)) * 0.12;
        roughness = mix(roughness, 0.36, wheelWear);
        float absY = abs(vWall.y);
        float edgeLine = smoothstep(0.40, 0.42, absY) * (1.0 - smoothstep(0.45, 0.47, absY));
        float centerDash = (1.0 - smoothstep(0.012, 0.024, absY)) * step(0.45, fract(vWall.x * 0.12));
        float zebraZone = step(0.94, fract(vWall.x / 72.0));
        float zebraStripe = step(0.45, fract(vWall.y * 10.0)) * (1.0 - smoothstep(0.36, 0.40, absY));
        float mark = clamp(edgeLine * 0.85 + centerDash * 0.9 + zebraZone * zebraStripe * 0.92, 0.0, 1.0);
        base = mix(base, vec3(0.92, 0.93, 0.90), mark);
        if (uAssam > 0.05 && uRain > 0.05) {
          // 沥青主干道阿萨姆泥浆效果（仅在 uAssam 启用时生效）
          float aFlow = fbm2(vec2(vWall.y * 3.0, vWall.x * 0.14 + uTime * 2.4));
          float aRip = sin(length(fract(vWorld.xz * 0.68) - 0.5) * 28.0 - uTime * 8.2) * 0.5 + 0.5;
          float aFlood = clamp(uRain * uAssam * (0.74 + 0.22 * aFlow), 0.0, 0.94);
          vec3 assamAsp = mix(vec3(0.54, 0.31, 0.10), vec3(0.80, 0.53, 0.22), clamp(aFlow * 0.82 + aRip * 0.24, 0.0, 1.0));
          float aFoam = smoothstep(0.66, 0.85, vnoise(vec2(vWall.y * 7.5, vWall.x * 0.45 + uTime * 3.8))) * uRain * uAssam;
          assamAsp = mix(assamAsp, vec3(0.94, 0.84, 0.68), aFoam * 0.52);
          base = mix(base, assamAsp, aFlood);
        }
        float wetGloss = clamp(0.18 + uRain * 0.78 + uMist * 0.30, 0.0, 1.0);
        base *= 1.0 - uRain * 0.25 - uMist * 0.07;
        vec3 skyRefl = mix(uFogCol * 0.85, vec3(0.95, 0.58, 0.30), max(smoothstep(0.0, 0.4, 1.0 - abs(uLight.y - 0.1)) * (1.0 - uNight), uSuperSunset));
        skyRefl = mix(skyRefl, vec3(0.55, 0.44, 0.26), uNight * 0.75);
        emissive += skyRefl * fresnel * wetGloss * (0.28 + 0.38 * uRain + 0.20 * uSuperSunset);
        specBoost = 0.22 + uRain * 0.85 + uMist * 0.25;
        roughness = mix(0.58, 0.10, max(uRain, uMist * 0.45));
        envReflAmt = 0.14 + uRain * 0.68 + uMist * 0.26;
        float aBumpX = (vnoise(vWorld.xz * 14.0 + vec2(0.06, 0.0)) - vnoise(vWorld.xz * 14.0 - vec2(0.06, 0.0))) * 0.11 * micro;
        float aBumpZ = (vnoise(vWorld.xz * 14.0 + vec2(0.0, 0.06)) - vnoise(vWorld.xz * 14.0 - vec2(0.0, 0.06))) * 0.11 * micro;
        n = normalize(n + vec3(aBumpX, 0.0, aBumpZ));
      } else {
        // 镜面微抛光石板广场地砖（参考 yuwwww 00:16 / 00:20 庭院质感）
        vec2 tUV = vWorld.xz * 0.65;
        vec2 tf = fract(tUV);
        vec2 tid = floor(tUV);
        float seam = (1.0 - smoothstep(0.0, 0.045, min(tf.x, 1.0 - tf.x))) +
                     (1.0 - smoothstep(0.0, 0.045, min(tf.y, 1.0 - tf.y)));
        float varC = 0.91 + 0.18 * hash21(tid);
        vec3 detS = texture(uDetailTex, vWorld.xz * 0.35).rgb;
        float stoneG = (0.91 + 0.18 * detS.r) * (0.95 + 0.10 * detS.b * micro);
        base = base * varC * stoneG * (1.0 - clamp(seam, 0.0, 1.0) * 0.22);
        if (uAssam > 0.05 && uRain > 0.05) {
          float pFlow = fbm2(vWorld.xz * 0.12 + vec2(uTime * 0.45, -uTime * 0.55));
          float pRip = sin(length(fract(vWorld.xz * 0.75) - 0.5) * 26.0 - uTime * 7.8) * 0.5 + 0.5;
          float pFlood = clamp(uRain * uAssam * (0.58 + 0.30 * pFlow), 0.0, 0.86);
          vec3 assamPlaza = mix(vec3(0.58, 0.35, 0.13), vec3(0.82, 0.56, 0.26), clamp(pFlow * 0.8 + pRip * 0.22, 0.0, 1.0));
          base = mix(base, assamPlaza, pFlood);
        }
        // 即使晴朗日落/傍晚也有柔和抛光地砖倒影，雨天更强烈
        float polish = clamp(0.32 + uRain * 0.65, 0.0, 1.0);
        float puddleN = 0.65 + 0.35 * fbm2(vWorld.xz * 0.22);
        vec3 reflTint = mix(uSkyAmb * 1.15, vec3(1.0, 0.62, 0.34), (1.0 - smoothstep(0.05, 0.45, uLight.y)) * (1.0 - uNight));
        reflTint = mix(reflTint, vec3(0.75, 0.58, 0.34), uNight * 0.8);
        emissive += reflTint * fresnel * polish * puddleN * (0.34 + 0.35 * uRain);
        specBoost = 0.42 + uRain * 0.65;
        roughness = mix(0.28, 0.08, uRain);
        envReflAmt = 0.28 + uRain * 0.58;
        float sBumpX = (vnoise(vWorld.xz * 8.0 + vec2(0.08, 0.0)) - vnoise(vWorld.xz * 8.0 - vec2(0.08, 0.0))) * 0.07 * micro;
        float sBumpZ = (vnoise(vWorld.xz * 8.0 + vec2(0.0, 0.08)) - vnoise(vWorld.xz * 8.0 - vec2(0.0, 0.08))) * 0.07 * micro;
        n = normalize(n + vec3(sBumpX, 0.0, sBumpZ));
      }
    } else if (style == 9) {
      // 3D 标准田径场（vParam.y: 0=红塑胶跑道带8道白线, 1=绿茵球场带割草条纹与白线）
      float gr = 0.93 + 0.14 * vnoise(vWorld.xz * 9.0);
      if (vParam.y < 0.5) {
        // vWall.x = 距跑道内圈径向比例 [0..1]
        float lane = fract(vWall.x * 8.0);
        float line = 1.0 - smoothstep(0.0, 0.075, min(lane, 1.0 - lane));
        base = mix(base * gr, vec3(0.95, 0.96, 0.96), line * 0.78);
        specBoost = 0.15 + uRain * 0.65;
        roughness = mix(0.65, 0.16, uRain);
      } else {
        // vWall.x = 球场局部X [-34..34], vWall.y = 球场局部Z [-52..52]
        float mow = 0.93 + 0.14 * step(0.5, fract(vWall.y * 0.085));
        base *= mow * gr;
        float ax = abs(vWall.x), az = abs(vWall.y);
        float outer = (smoothstep(32.6, 32.9, ax) * step(ax, 33.4) * step(az, 50.4)) +
                      (smoothstep(49.6, 49.9, az) * step(az, 50.4) * step(ax, 33.4));
        float midLine = (1.0 - smoothstep(0.18, 0.36, az)) * step(ax, 33.2);
        float rad = length(vWall);
        float circle = (1.0 - smoothstep(0.18, 0.38, abs(rad - 9.15)));
        float boxL = (1.0 - smoothstep(0.18, 0.36, abs(az - 33.5))) * step(ax, 20.2) +
                     (1.0 - smoothstep(0.18, 0.36, abs(ax - 20.0))) * step(33.3, az) * step(az, 50.2);
        float lines = clamp(outer + midLine + circle + boxL, 0.0, 1.0);
        base = mix(base, vec3(0.96, 0.97, 0.95), lines * 0.9);
      }
    } else if (style == 10) {
      // 3D 校园草簇（四季实时变色：春嫩绿带零星小野花 / 夏深翠旺盛 / 秋枯黄 / 冬疏暗褐绿）
      float tip = clamp(vWall.y, 0.0, 1.0);
      float spFlower = smoothstep(0.90, 0.98, vParam.y) * smoothstep(0.55, 1.0, tip);
      vec3 cSp = mix(vec3(0.18, 0.38, 0.13), vec3(0.46, 0.66, 0.22), tip);
      cSp = mix(cSp, vec3(0.96, 0.72, 0.78), spFlower * 0.75);
      vec3 cSu = mix(vec3(0.12, 0.29, 0.10), vec3(0.34, 0.54, 0.18), tip);
      vec3 cAu = mix(vec3(0.32, 0.24, 0.11), vec3(0.64, 0.48, 0.20), tip);
      vec3 cWi = mix(vec3(0.24, 0.23, 0.16), vec3(0.40, 0.36, 0.24), tip);
      base = cSp * uSeasonW.x + cSu * uSeasonW.y + cAu * uSeasonW.z + cWi * uSeasonW.w;
      roughness = 0.86;
      sssAmt = 0.35;
    } else if (style == 11) {
      // 3D 树木与灌木冠层（方案B：蓬松碎叶镂空轮廓 + 枝叶内腔层次AO + 蜡质叶片反光 + 逆光透光！）
      float hSeed = fract(vParam.y);
      vec3 leafTex1 = texture(uDetailTex, vWorld.xz * 0.42 + vec2(vWorld.y * 0.31, hSeed * 1.7)).rgb;
      vec3 leafTex2 = texture(uDetailTex, vWorld.xz * 1.15 - vec2(vWorld.y * 0.88, 0.0)).rgb;
      float leafCluster = leafTex1.r * 0.56 + leafTex2.b * 0.44;
      // 掠射边缘与冠层孔隙碎叶镂空裁剪：彻底打破低模多面体硬直棱角，呈现高斯泼溅般蓬松枝叶轮廓！
      float rim = 1.0 - abs(dot(n, V));
      float cutoutThr = mix(0.14, 0.56, smoothstep(0.28, 0.88, rim));
      if (leafCluster < cutoutThr) discard;

      float lumF = dot(base, vec3(0.3, 0.6, 0.1));
      vec3 cSp = base * vec3(1.10, 1.20, 0.94);
      float isBlossom = smoothstep(0.80, 0.92, hSeed);
      cSp = mix(cSp, mix(vec3(0.84, 0.42, 0.56), vec3(0.96, 0.76, 0.84), clamp(lumF * 2.2, 0.0, 1.0)), isBlossom * 0.78);
      vec3 cSu = base * vec3(0.94, 1.04, 0.91);
      vec3 auTone = mix(vec3(0.76, 0.46, 0.14), vec3(0.82, 0.28, 0.14), smoothstep(0.42, 0.82, hSeed));
      auTone = mix(auTone, vec3(0.46, 0.42, 0.16), smoothstep(0.0, 0.35, hSeed));
      vec3 cAu = mix(base, auTone * (0.58 + 1.25 * lumF), 0.78);
      vec3 cWi = mix(vec3(lumF * 0.85) * vec3(0.95, 0.92, 0.82), base * vec3(0.76, 0.78, 0.68), 0.55);
      base = cSp * uSeasonW.x + cSu * uSeasonW.y + cAu * uSeasonW.z + cWi * uSeasonW.w;
      // 枝叶深浅明暗簇团 + 树冠内部自遮蔽暗部 + 阳光叶梢微亮
      float leafAO = smoothstep(0.16, 0.84, leafCluster);
      base *= (0.68 + 0.48 * leafAO) * (0.90 + 0.20 * leafTex2.g);
      // 球面柔化碎叶法线 + 亚热带常绿叶微蜡质高光 + 逆光次表面透光
      vec3 leafPert = vec3(leafTex1.b - 0.5, leafTex2.r * 0.45, leafTex1.g - 0.5) * 0.55;
      n = normalize(mix(n, normalize(vec3(n.x, max(n.y, 0.32), n.z) + leafPert), 0.58));
      specBoost = 0.14 * leafAO;
      roughness = 0.56;
      sssAmt = 0.48;
    } else if (style == 13) {
      // 南宁洋紫荆四季物候变化（方案B：蓬松碎花瓣镂空轮廓 + 花团明暗层次 + 逆光粉透光！）
      vec3 bTex1 = texture(uDetailTex, vWorld.xz * 0.48 + vec2(vWorld.y * 0.36, vParam.y * 2.3)).rgb;
      vec3 bTex2 = texture(uDetailTex, vWorld.xz * 1.28 - vec2(vWorld.y * 0.92, 0.0)).rgb;
      float pNoise = bTex1.r * 0.62 + bTex2.b * 0.38;
      float pFine = bTex2.r;
      if (vWall.y <= 0.5) {
        float rimB = 1.0 - abs(dot(n, V));
        float cutB = mix(0.12, 0.54, smoothstep(0.28, 0.88, rimB));
        if (pNoise < cutB) discard;
      }
      vec3 deepMag = vec3(0.76, 0.19, 0.47);
      vec3 orchidPink = vec3(0.93, 0.43, 0.69);
      vec3 blushWhite = vec3(0.99, 0.84, 0.91);
      vec3 petal = mix(deepMag, orchidPink, smoothstep(0.18, 0.65, pNoise));
      petal = mix(petal, blushWhite, smoothstep(0.56, 0.90, pNoise * 0.65 + pFine * 0.35) * (0.55 + 0.45 * max(n.y, 0.0)));
      petal *= (0.82 + 0.32 * pFine);

      // 春：满树繁花（92% 盛花 + 8% 嫩绿托叶）
      float spLeaf = smoothstep(0.78, 0.94, 1.0 - pNoise) * (0.40 + 0.60 * clamp(-n.y, 0.0, 1.0));
      vec3 cSp = mix(petal, vec3(0.24, 0.50, 0.18), spLeaf * 0.52);

      // 夏：花谢叶茂、浓绿羊蹄甲心形叶（仅树冠顶残留 ~10% 零星粉花）
      vec3 suLeaf = mix(vec3(0.13, 0.34, 0.12), vec3(0.27, 0.52, 0.18), smoothstep(0.18, 0.82, pNoise)) * (0.86 + 0.24 * pFine);
      float suTrace = smoothstep(0.84, 0.95, pNoise * 0.7 + pFine * 0.3) * clamp(n.y + 0.3, 0.0, 1.0);
      vec3 cSu = mix(suLeaf, orchidPink, suTrace * 0.55);

      // 秋：秋叶转暖金黄与褐绿
      vec3 cAu = mix(vec3(0.42, 0.38, 0.14), vec3(0.76, 0.52, 0.18), smoothstep(0.20, 0.82, pNoise)) * (0.86 + 0.24 * pFine);

      // 冬：疏淡灰绿冬枝 + ~26% 冬末早开紫红花蕾
      vec3 wiLeaf = mix(vec3(0.24, 0.28, 0.21), vec3(0.36, 0.38, 0.28), pNoise);
      float wiBud = smoothstep(0.68, 0.86, pNoise * 0.65 + pFine * 0.35);
      vec3 cWi = mix(wiLeaf, mix(deepMag, orchidPink, 0.5), wiBud * 0.72);

      base = cSp * uSeasonW.x + cSu * uSeasonW.y + cAu * uSeasonW.z + cWi * uSeasonW.w;
      if (vWall.y > 0.5) {
        base = mix(orchidPink, blushWhite, fract(vParam.y * 7.3));
      } else {
        base *= (0.76 + 0.38 * smoothstep(0.18, 0.82, pNoise));
        n = normalize(mix(n, normalize(vec3(n.x, max(n.y, 0.35), n.z) + (bTex1 - 0.5) * 0.45), 0.52));
      }
      float bloomGlow = uSeasonW.x * 0.12 + uSeasonW.w * 0.04;
      emissive += base * (bloomGlow + bloomGlow * 0.6 * max(dot(n, uLight), 0.0)) * (1.0 - uNight * 0.55);
      roughness = 0.68;
      sssAmt = 0.56;
    } else if (style == 14) {
      // 高亮自发光晶体 / 学霸光环 / 3D 烟花礼花核 / 神秘彩蛋徽章
      float pulse = 0.85 + 0.15 * sin(uTime * 3.8 + vParam.y * 6.28);
      vec3 col = base * (1.35 + vParam.y * 0.65) * pulse;
      float f = clamp((dist - uFogNear) / max(1.0, uFogFar - uFogNear), 0.0, 1.0);
      outColor = vec4(mix(col, uFogCol, f * 0.45), 1.0);
      return;
    } else if (style == 15) {
      // 阿萨姆场景专属：黄泥山暴雨顺坡奔涌的“阿萨姆奶茶”泥浆激流（vWall.x=横向0..1, vWall.y=沿坡距离m）
      float spd = 4.6 + vParam.y * 2.2;
      float f1 = fbm2(vec2(vWall.x * 4.5, vWall.y * 0.24 - uTime * spd * 0.32));
      float f2 = vnoise(vec2(vWall.x * 11.0 + sin(vWall.y * 0.4 - uTime * 2.5) * 0.6, vWall.y * 0.62 - uTime * spd * 0.65));
      float wave = clamp(f1 * 0.68 + f2 * 0.32, 0.0, 1.0);
      vec3 darkTea  = vec3(0.48, 0.26, 0.09);
      vec3 milkTea  = vec3(0.78, 0.50, 0.20);
      vec3 milkFoam = vec3(0.95, 0.86, 0.70);
      base = mix(darkTea, milkTea, smoothstep(0.20, 0.78, wave));
      // 两侧翻涌奶盖白沫 + 激流浪峰泡沫
      float edgeFoam = (1.0 - smoothstep(0.0, 0.16, min(vWall.x, 1.0 - vWall.x))) * (0.55 + 0.45 * f2);
      float crestFoam = smoothstep(0.68, 0.86, wave);
      base = mix(base, milkFoam, clamp(edgeFoam * 0.75 + crestFoam * 0.62, 0.0, 0.88));
      // 湿滑流体高光与微弱法线起伏
      n = normalize(n + vec3((f2 - 0.5) * 0.22, 0.0, (f1 - 0.5) * 0.22));
      float fresnel = pow(1.0 - max(dot(n, V), 0.0), 3.0);
      emissive += uSkyAmb * fresnel * 0.36;
      specBoost = 0.88;
      roughness = 0.11;
    } else if (style == 6) {
      // 山坡石砌护坡台基
      vec2 blockUV = vec2(vWall.x * 0.65, vWall.y * 1.25);
      float row = floor(blockUV.y);
      vec2 bf = fract(vec2(blockUV.x + mod(row, 2.0) * 0.5, blockUV.y));
      float mortar = (1.0 - smoothstep(0.0, 0.07, min(bf.x, 1.0 - bf.x))) +
                     (1.0 - smoothstep(0.0, 0.09, min(bf.y, 1.0 - bf.y)));
      float tone = 0.88 + 0.24 * hash21(vec2(floor(blockUV.x + mod(row, 2.0) * 0.5), row));
      base = base * tone * (1.0 - clamp(mortar, 0.0, 1.0) * 0.28);
    } else if (style == 1 && vParam.y < 0.5) {
      // 教学楼实体石材立柱与挑檐（带干挂石材微缝 + 夜景暖金灯带漫反射洗墙；过了0点彻底熄灯变暗！）
      float ashlar = 1.0 - smoothstep(0.0, 0.055, min(fract(vWorld.y / 0.78), 1.0 - fract(vWorld.y / 0.78)));
      base *= (0.96 + 0.06 * vnoise(vWorld.xz * 1.4)) * (1.0 - ashlar * 0.09);
      emissive += base * vec3(0.46, 0.30, 0.11) * uNight * (1.0 - uLateNight);
    } else if (((style >= 1 && style <= 4) || style == 12) && vParam.y >= 1.0) {
      // 多风格校园建筑立面（配合实体3D立柱与挑檐；style==12 为图书馆两层两跨合一超大落地格子窗！）
      float fh = (style == 12) ? 5.425 : 3.1;
      float cw = (style == 12) ? 6.2 : ((style == 2) ? 3.4 : (style == 3 ? 3.8 : 3.1));
      vec2 celluv = vec2(vWall.x / cw, vWall.y / fh);
      vec2 cf = fract(celluv);
      vec2 cid = floor(celluv);
      vec2 fw = fwidth(celluv) * 1.35;

      // 真实干挂石材分缝质感 + 512x512 无缝砂岩肌理（参考实拍 #08/#37/#55）
      vec2 stoneTile = fract(vWall * vec2(0.85, 1.15));
      float stoneSeam = (1.0 - smoothstep(0.0, 0.04, min(stoneTile.x, 1.0 - stoneTile.x))) * 0.06 +
                        (1.0 - smoothstep(0.0, 0.04, min(stoneTile.y, 1.0 - stoneTile.y))) * 0.06;
      vec3 detW = texture(uDetailTex, vWall * 0.22).rgb;
      float wallGrain = (0.91 + 0.16 * detW.r) * (0.95 + 0.10 * detW.g) * (1.0 - stoneSeam);
      base *= wallGrain;

      float baseAO = smoothstep(0.0, 2.2, vWall.y);
      // 真实干挂石材微风化（檐下微暗水渍与自然色差，告别塑料洁净感）
      float eaveWeather = 1.0 - smoothstep(0.84, 0.99, cf.y) * 0.08 * (0.5 + 0.5 * vnoise(vWall * 0.65));
      base *= (0.78 + 0.22 * baseAO) * eaveWeather;

      float win = 0.0;
      float frame = 0.0;
      float libSpandrel = 0.0;
      float acadBay = 0.0;
      float isGroundFloor = 1.0 - step(fh * 0.92, vWall.y);

      if (style == 12) {
        // 图书馆超大通高落地格子幕墙窗（两格合一：宽 6.2m x 高 5.425m，还原实拍 library.jpg！）
        float wx = smoothstep(0.075 - fw.x, 0.075 + fw.x, cf.x) - smoothstep(0.925 - fw.x, 0.925 + fw.x, cf.x);
        float wy = smoothstep(0.085 - fw.y, 0.085 + fw.y, cf.y) - smoothstep(0.915 - fw.y, 0.915 + fw.y, cf.y);
        win = clamp(wx, 0.0, 1.0) * clamp(wy, 0.0, 1.0);
        float fx = smoothstep(0.055 - fw.x, 0.055 + fw.x, cf.x) - smoothstep(0.945 - fw.x, 0.945 + fw.x, cf.x);
        float fy = smoothstep(0.065 - fw.y, 0.065 + fw.y, cf.y) - smoothstep(0.935 - fw.y, 0.935 + fw.y, cf.y);
        frame = max(0.0, clamp(fx, 0.0, 1.0) * clamp(fy, 0.0, 1.0) - win);
        // 实拍同款窗内深炭灰层间装饰横带
        libSpandrel = win * (smoothstep(0.16 - fw.y, 0.16 + fw.y, cf.y) - smoothstep(0.27 - fw.y, 0.27 + fw.y, cf.y));
        win *= (1.0 - libSpandrel);
      } else if (style == 2) {
        // 宿舍楼：凹进阳台阴影+推拉玻璃门
        float wx = smoothstep(0.14 - fw.x, 0.14 + fw.x, cf.x) - smoothstep(0.86 - fw.x, 0.86 + fw.x, cf.x);
        float wy = smoothstep(0.32 - fw.y, 0.32 + fw.y, cf.y) - smoothstep(0.86 - fw.y, 0.86 + fw.y, cf.y);
        win = clamp(wx, 0.0, 1.0) * clamp(wy, 0.0, 1.0) * (1.0 - isGroundFloor);
        float recess = clamp(wx, 0.0, 1.0) * (smoothstep(0.04, 0.08, cf.y) - smoothstep(0.32, 0.36, cf.y)) * (1.0 - isGroundFloor);
        base = mix(base, base * 0.64, recess * 0.72);
        float ledge = smoothstep(0.84, 0.93, cf.y) * clamp(wx, 0.0, 1.0) * (1.0 - isGroundFloor);
        base *= 1.0 - ledge * 0.28;
      } else if (style == 3) {
        float wx = smoothstep(0.10 - fw.x, 0.10 + fw.x, cf.x) - smoothstep(0.90 - fw.x, 0.90 + fw.x, cf.x);
        float wyTop = smoothstep(0.24 - fw.y, 0.24 + fw.y, cf.y) - smoothstep(0.82 - fw.y, 0.82 + fw.y, cf.y);
        float wyGnd = smoothstep(0.08 - fw.y, 0.08 + fw.y, cf.y) - smoothstep(0.84 - fw.y, 0.84 + fw.y, cf.y);
        win = clamp(wx, 0.0, 1.0) * clamp(mix(wyTop, wyGnd, isGroundFloor), 0.0, 1.0);
      } else if (style == 4) {
        float pillar = smoothstep(0.14, 0.18, cf.x) - smoothstep(0.86, 0.90, cf.x);
        float arch = smoothstep(0.10, 0.14, cf.y) - smoothstep(0.82, 0.86, cf.y);
        win = clamp(pillar, 0.0, 1.0) * clamp(arch, 0.0, 1.0) * 0.7;
      } else {
        // 教学楼实拍配色（吉贤/吉智/吉美/吉思/吉芯）：
        // 暖米香槟干挂石材立柱 + 通高内凹深炭灰窗间幕墙带 + 蓝灰反光玻璃窗 + 精细深灰铝框！
        float bayX = smoothstep(0.16 - fw.x, 0.16 + fw.x, cf.x) - smoothstep(0.84 - fw.x, 0.84 + fw.x, cf.x);
        acadBay = clamp(bayX, 0.0, 1.0);
        float wx = smoothstep(0.19 - fw.x, 0.19 + fw.x, cf.x) - smoothstep(0.81 - fw.x, 0.81 + fw.x, cf.x);
        float wy = smoothstep(0.24 - fw.y, 0.24 + fw.y, cf.y) - smoothstep(0.89 - fw.y, 0.89 + fw.y, cf.y);
        float wyG = smoothstep(0.10 - fw.y, 0.10 + fw.y, cf.y) - smoothstep(0.82 - fw.y, 0.82 + fw.y, cf.y);
        win = clamp(wx, 0.0, 1.0) * clamp(mix(wy, wyG, isGroundFloor), 0.0, 1.0);
        float fx = smoothstep(0.16 - fw.x, 0.16 + fw.x, cf.x) - smoothstep(0.84 - fw.x, 0.84 + fw.x, cf.x);
        float fy = smoothstep(0.21 - fw.y, 0.21 + fw.y, cf.y) - smoothstep(0.92 - fw.y, 0.92 + fw.y, cf.y);
        frame = max(0.0, clamp(fx, 0.0, 1.0) * clamp(fy, 0.0, 1.0) - win) * (1.0 - isGroundFloor);
        // 干挂石材柱面横向细凹缝（对照吉贤实拍图每 0.78m 一道石材横缝）
        float ashlarH = 1.0 - smoothstep(0.0, 0.055, min(fract(vWall.y / 0.78), 1.0 - fract(vWall.y / 0.78)));
        base *= 1.0 - ashlarH * (1.0 - acadBay) * 0.11;
      }

      // 教学楼内凹深炭灰窗间幕墙带（通高贯通各层窗洞之间，完美还原实拍图深灰+米黄对比！）
      if (style == 1) {
        vec3 charcoalSpandrel = vec3(0.24, 0.26, 0.29) * (0.92 + 0.08 * vnoise(vWall * 2.4));
        base = mix(base, charcoalSpandrel, acadBay * (1.0 - win) * 0.94);
        // 夜景暖金轮廓灯带洗墙漫反射（过了0点教学楼彻底熄灯变黑！）
        emissive += base * vec3(0.42, 0.27, 0.10) * uNight * (1.0 - uLateNight) * (1.0 - win) * (0.45 + 0.55 * (1.0 - acadBay));
      }
      base = mix(base, vec3(0.14, 0.16, 0.19), frame * 0.85);
      if (style == 12) {
        base = mix(base, vec3(0.18, 0.20, 0.23), libSpandrel * 0.94);
      }

      float rSeed = hash21(cid + floor(vWorld.xz * 0.03));
      float skyGrad = mix(0.72, 1.25, cf.y);
      // 玻璃映出晚霞暖橙/晴天蓝反射
      float sunsetR = (1.0 - smoothstep(0.02, 0.42, abs(uLight.y - 0.08))) * (1.0 - uNight);
      vec3 glassDay = mix(vec3(0.15, 0.23, 0.32), vec3(0.30, 0.45, 0.60), skyGrad * (0.65 + 0.35 * rSeed));
      glassDay = mix(glassDay, vec3(0.78, 0.42, 0.24), sunsetR * 0.48 * skyGrad);
      float mullion = 0.0;
      float trans = 0.0;
      if (style == 12) {
        // 大格子窗内精细铝框竖梃与横梃（6 竖格 x 3 横格，还原实拍 library.jpg 宏伟幕墙格栅！）
        float gx = abs(fract((cf.x - 0.075) / 0.85 * 5.0) - 0.5);
        float gy = abs(fract((cf.y - 0.085) / 0.83 * 3.0) - 0.5);
        mullion = (1.0 - smoothstep(0.018, 0.055, min(gx, 0.5 - gx) * 0.0 + (0.5 - gx))) * win;
        trans = (1.0 - smoothstep(0.018, 0.055, 0.5 - gy)) * win;
        glassDay *= 1.0 - clamp(mullion + trans, 0.0, 1.0) * 0.58;
      } else {
        mullion = (1.0 - smoothstep(0.015, 0.045, abs(cf.x - 0.5))) * win;
        trans = (1.0 - smoothstep(0.015, 0.045, abs(cf.y - 0.56))) * win;
        glassDay *= 1.0 - clamp(mullion + trans, 0.0, 1.0) * 0.42;
      }

      // 过了晚上 00:00（uLateNight=1）：教学楼/图书馆/食堂全部熄灯，仅剩约 14% 熬夜宿舍亮着暖灯！
      float baseProb = (style == 3) ? 0.84 : (style == 12 ? 0.76 : (style == 2 ? 0.58 : 0.42));
      float litProb = (style == 2) ? mix(0.58, 0.14, uLateNight) : (baseProb * (1.0 - uLateNight));
      float roomOn = step(1.0 - litProb, hash21(cid * 1.37 + vec2(3.1, 9.7)));
      vec3 warmCol = mix(vec3(1.0, 0.80, 0.46), vec3(0.92, 0.95, 1.0), step(0.74, rSeed));
      float eveGlow = smoothstep(0.04, 0.65, uNight + sunsetR * 0.45);
      float nightGlow = win * roomOn * eveGlow;

      vec3 glassCol = mix(glassDay, glassDay * 0.36, uNight);
      base = mix(base, glassCol, win * 0.90);
      emissive += warmCol * nightGlow * (style == 3 ? 1.25 : 1.02);
      specBoost = win * (1.0 - uNight * 0.55) * 0.85;
      roughness = mix(0.82, 0.10, win);
      envReflAmt = win * (1.0 - uNight * 0.55) * 0.78;
      // 干挂石材立面微凹凸法线（窗框与石缝在斜阳下更具立体感）
      float wMicro = 1.0 - smoothstep(10.0, 75.0, dist);
      float wBump = (vnoise(vWall * 3.5 + vec2(0.08, 0.0)) - vnoise(vWall * 3.5 - vec2(0.08, 0.0))) * 0.08 * (1.0 - win) * wMicro;
      n = normalize(n + vec3(-n.z * wBump, (stoneSeam - 0.02) * 0.18 * (1.0 - win) * wMicro, n.x * wBump));

      float band = 1.0 - smoothstep(0.0, 0.035, abs(cf.y - 0.03));
      base *= 1.0 - band * 0.15;
    }

    float ndl = max(dot(n, uLight), 0.0);
    float wrap = max(0.0, (dot(n, uLight) + 0.26) / 1.26);
    float shadowVis = sampleShadowPCF(vShadowPos, ndl);
    // 晴日动态流云投影（云影缓缓飘过操场与山坡，极低开销极强现实感！）
    float cloudShadMask = (1.0 - uNight) * (1.0 - uRain * 0.85) * (1.0 - uMist * 0.75) * smoothstep(0.04, 0.18, uLight.y);
    if (cloudShadMask > 0.02) {
      float cProj = fbm2(vWorld.xz * 0.0042 + vec2(uTime * 0.018, uTime * 0.007));
      float cloudVis = 1.0 - smoothstep(0.52, 0.78, cProj) * 0.26 * cloudShadMask;
      shadowVis *= cloudVis;
    }
    float hemi = 0.5 + 0.5 * n.y;
    vec3 ambient = mix(uGndAmb, uSkyAmb, hemi);
    // 阴影区柔和天光冷调补色（避免死黑，增强真实大气散射层次）
    vec3 shadowTint = mix(vec3(0.86, 0.91, 1.04), vec3(1.0), shadowVis);

    // PBR GGX 微表面高光 + Schlick 菲涅尔 + 近似天空 IBL 环境反射
    vec3 H = normalize(uLight + V);
    float ndv = max(dot(n, V), 0.001);
    float ndh = max(dot(n, H), 0.0);
    float vdh = max(dot(V, H), 0.0);
    float a = max(0.06, roughness * roughness);
    float a2 = a * a;
    float denom = ndh * ndh * (a2 - 1.0) + 1.0;
    float D = a2 / (3.14159 * denom * denom + 1e-4);
    float F0 = mix(0.04, 0.08, clamp(envReflAmt, 0.0, 1.0));
    float F_spec = F0 + (1.0 - F0) * pow(1.0 - vdh, 5.0);
    float ggxSpec = D * F_spec * 0.22 * specBoost * max(0.0, uLight.y * 2.2 + 0.18) * shadowVis;
    ggxSpec = min(ggxSpec, 2.8);

    vec3 envRefl = vec3(0.0);
    if (envReflAmt > 0.01) {
      vec3 R = reflect(-V, n);
      float fresView = F0 + (1.0 - F0) * pow(1.0 - ndv, 4.0);
      float gloss = (1.0 - roughness);
      envRefl = evalEnvReflection(R) * fresView * (0.35 + 0.65 * gloss * gloss) * envReflAmt * 1.45;
    }

    // 植被与洋紫荆逆光次表面透光（SSS 近似）
    vec3 sssCol = vec3(0.0);
    if (sssAmt > 0.01) {
      float backLight = pow(clamp(dot(V, -uLight), 0.0, 1.0), 2.8) * max(0.0, uLight.y + 0.18);
      sssCol = base * uSunCol * backLight * sssAmt * (0.45 + 0.55 * shadowVis) * (1.0 - uNight);
    }

    vec3 lit = base * (ambient * shadowTint + uSunCol * (0.78 * ndl + 0.15 * wrap) * shadowVis)
             + uSunCol * ggxSpec + envRefl + sssCol + emissive;
    lit *= uExposure;

    if (uPostFx < 0.5) {
      lit = lit / (lit + vec3(0.84)) * 1.74;
    }
    // 无人机高清航拍通透色彩微调（略提鲜明度与高空清晰层次，还原 8K 实拍航拍通透感！）
    if (uDrone > 0.5) {
      float dlum = dot(lit, vec3(0.299, 0.587, 0.114));
      lit = mix(vec3(dlum), lit, 1.09);
    }

    float f = clamp((dist - uFogNear) / max(1.0, uFogFar - uFogNear), 0.0, 1.0);
    f = f * f * (3.0 - 2.0 * f);
    float hFade = exp(-max(0.0, vWorld.y + 30.0) * 0.008);
    float fogAmt = clamp(f * (0.75 + 0.18 * hFade) * mix(1.0, 0.72, uDrone), 0.0, 0.93);

    // 清晨迷雾专属：贴地山谷层雾（低洼山谷与远景浓雾弥漫，近处清晰通透，阳光穿透呈柔金淡蓝！）
    if (uMist > 0.01) {
      float mistDist = 1.0 - exp(-dist * (0.0068 + 0.0042 * uMist));
      float valleyH = exp(-max(0.0, vWorld.y - 4.0) * 0.028);
      float mistSwirl = 0.84 + 0.16 * fbm2(vWorld.xz * 0.014 + vec2(uTime * 0.025, -uTime * 0.015));
      float mistLayer = clamp(mistDist * (0.58 + 0.52 * valleyH) * mistSwirl * uMist, 0.0, 0.94);
      fogAmt = max(fogAmt, mistLayer);
    }

    float sunView = pow(max(dot(-V, uLight), 0.0), 4.2) * (1.0 - uNight);
    vec3 fogSunTint = mix(uSunCol * 0.95 + vec3(0.18, 0.08, 0.02), vec3(1.25, 0.46, 0.18), uSuperSunset);
    fogSunTint = mix(fogSunTint, vec3(1.06, 0.96, 0.78), uMist * 0.65);
    vec3 fogC = mix(uFogCol, fogSunTint, sunView * (0.36 + uSuperSunset * 0.34 + uMist * 0.24));

    outColor = vec4(mix(lit, fogC, fogAmt), 1.0);
  }`,

  // 3D 实景中文牌匾着色器
  SIGN_VS: `#version 300 es
  layout(location=0) in vec3 aPos;
  layout(location=1) in vec3 aNrm;
  layout(location=2) in vec2 aUV;
  layout(location=3) in float aEmissive;
  uniform mat4 uMVP;
  out vec3 vNrm;
  out vec2 vUV;
  out vec3 vWorld;
  out float vEmissive;
  void main() {
    vNrm = aNrm;
    vUV = aUV;
    vWorld = aPos;
    vEmissive = aEmissive;
    gl_Position = uMVP * vec4(aPos, 1.0);
  }`,

  SIGN_FS: `#version 300 es
  precision highp float;
  in vec3 vNrm;
  in vec2 vUV;
  in vec3 vWorld;
  in float vEmissive;
  uniform sampler2D uSignTex;
  uniform vec3 uLight;
  uniform vec3 uSunCol;
  uniform vec3 uSkyAmb;
  uniform vec3 uGndAmb;
  uniform vec3 uFogCol;
  uniform float uFogNear, uFogFar;
  uniform float uNight;
  uniform float uPostFx;
  uniform vec3 uCam;
  out vec4 outColor;
  void main() {
    vec4 tex = texture(uSignTex, vUV);
    if (tex.a < 0.1) discard;
    vec3 n = normalize(vNrm);
    float ndl = max(dot(n, uLight), 0.0);
    vec3 amb = mix(uGndAmb, uSkyAmb, 0.5 + 0.5 * n.y);
    vec3 lit = tex.rgb * (amb + uSunCol * (0.72 * ndl + 0.18));
    // 自发光电子屏或夜晚门牌洗墙补光
    lit += tex.rgb * (vEmissive * (0.85 + uNight * 0.9) + uNight * 0.28);
    if (uPostFx < 0.5) {
      lit = lit / (lit + vec3(0.85)) * 1.72;
    }
    float dist = length(vWorld - uCam);
    float f = clamp((dist - uFogNear) / max(1.0, uFogFar - uFogNear), 0.0, 1.0);
    outColor = vec4(mix(lit, uFogCol, f * 0.8), 1.0);
  }`,

  SKY_VS: `#version 300 es
  layout(location=0) in vec2 aPos;
  out vec2 vNDC;
  void main() {
    vNDC = aPos;
    gl_Position = vec4(aPos, 0.9999, 1.0);
  }`,

  // 升级版电影级火烧云晚霞+蓝调夜空天穹（参考 yuwwww 00:02 & 实拍 #50/#51）
  SKY_FS: `#version 300 es
  precision highp float;
  in vec2 vNDC;
  uniform vec3 uCamFwd;
  uniform vec3 uCamRight;
  uniform vec3 uCamUp;
  uniform float uTanHalfFov;
  uniform float uAspect;
  uniform vec3 uSunDir;
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uSunCol;
  uniform float uNight;
  uniform float uLateNight; // 1.0 = 凌晨 00:00~05:30 全校熄灯，仅路灯与部分熬夜宿舍亮灯！
  uniform float uRain;
  uniform float uMist;
  uniform float uSuperSunset;
  uniform float uAssam;
  uniform float uDrone;
  uniform float uTime;
  out vec4 outColor;

  float hash21(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }
  float cloudFbm(vec2 p) {
    float v = 0.0, a = 0.52;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 5; i++) {
      v += a * vnoise(p);
      p = rot * p * 2.04 + vec2(11.4, 6.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(
      uCamFwd +
      uCamRight * (vNDC.x * uAspect * uTanHalfFov) +
      uCamUp * (vNDC.y * uTanHalfFov)
    );
    float y = max(dir.y, 0.0);
    vec3 sky = mix(uHorizon, uZenith, pow(y, 0.58));

    if (dir.y < 0.0) {
      sky = mix(uHorizon, uHorizon * 0.72, clamp(-dir.y * 4.0, 0.0, 1.0));
    }

    vec3 sunN = normalize(uSunDir);
    float sunDot = max(dot(dir, sunN), 0.0);
    float dayMask = smoothstep(-0.10, 0.08, uSunDir.y);
    float sunsetWarm = max((1.0 - smoothstep(0.02, 0.42, abs(uSunDir.y - 0.04))) * dayMask * (1.0 - uRain * 0.7), uSuperSunset * (1.0 - uRain * 0.5));

    // 浓烈日落暖霞与紫金地平线渐变（超级晚霞模式下全面漫天炽红橙紫火烧云！）
    sky += vec3(1.0, 0.42, 0.14) * pow(sunDot, 2.8) * sunsetWarm * (0.62 + uSuperSunset * 0.62) * (1.0 - y * 0.42);
    sky += vec3(0.92, 0.24, 0.44) * smoothstep(0.0, 0.38, y) * (1.0 - smoothstep(0.32, 0.85, y)) * sunsetWarm * (0.28 + uSuperSunset * 0.46);
    sky += uSunCol * pow(sunDot, 18.0) * (0.52 + uSuperSunset * 0.45) * dayMask * (1.0 - uRain * 0.8);
    // 清晨迷雾地平线柔白金晨光散射
    if (uMist > 0.01) {
      float mistBand = exp(-y * 5.2);
      vec3 mistGlow = mix(vec3(0.84, 0.89, 0.94), vec3(1.05, 0.92, 0.72), pow(sunDot, 2.2));
      sky = mix(sky, mistGlow, clamp(mistBand * 0.88 * uMist, 0.0, 0.92));
    }
    float sunDisc = smoothstep(0.9982, 0.9994, sunDot) * dayMask * (1.0 - uRain * 0.9) * (1.0 - uMist * 0.55);
    sky = mix(sky, vec3(1.0, 0.97, 0.88) * (1.5 + uSuperSunset * 0.6), sunDisc);

    // 电影级多层火烧云（超级晚霞时满天立体红橙金紫燃烧云海！）
    if (dir.y > 0.015) {
      vec2 baseUV = dir.xz / (dir.y + 0.16) * vec2(1.45, 2.2) + vec2(uTime * 0.007, uTime * 0.0025);
      float warp = cloudFbm(baseUV * 0.65 + vec2(3.1, 1.7));
      float c1 = cloudFbm(baseUV + vec2(warp * 0.85, -warp * 0.45));
      float c2 = cloudFbm(baseUV * 1.9 - vec2(uTime * 0.005, 0.0));
      float density = clamp(c1 * 0.72 + c2 * 0.35 + uSuperSunset * 0.14, 0.0, 1.0);
      float cloudMask = smoothstep(0.42 - uRain * 0.14 - uSuperSunset * 0.10, 0.74, density) * smoothstep(0.015, 0.12, dir.y);

      // 日落火烧云双色层：底边炽热金橙红 + 顶层深紫品红
      float litEdge = smoothstep(0.36, 0.72, c2) * (0.45 + 0.55 * pow(sunDot, 1.8));
      vec3 dayCloud = mix(vec3(0.86, 0.90, 0.96), vec3(1.0, 0.99, 0.97), litEdge);
      vec3 fireCloud = mix(vec3(0.32, 0.19, 0.36), vec3(1.0, 0.56, 0.18), clamp(litEdge * 1.35, 0.0, 1.0));
      vec3 superFire = mix(vec3(0.46, 0.14, 0.38), vec3(1.32, 0.42, 0.14), clamp(litEdge * 1.45, 0.0, 1.0));
      superFire = mix(superFire, vec3(1.45, 0.88, 0.38), pow(sunDot, 3.2) * litEdge);
      fireCloud = mix(fireCloud, superFire, uSuperSunset);
      fireCloud = mix(fireCloud, vec3(1.0, 0.86, 0.45), pow(sunDot, 5.0) * litEdge);
      vec3 cloudCol = mix(dayCloud, fireCloud, sunsetWarm);
      cloudCol = mix(cloudCol, vec3(0.11, 0.14, 0.22), uNight);
      cloudCol = mix(cloudCol, mix(vec3(0.36, 0.40, 0.46), vec3(0.08, 0.10, 0.16), uNight), uRain * 0.75);
      cloudCol = mix(cloudCol, vec3(0.88, 0.91, 0.95), uMist * 0.45);

      sky = mix(sky, cloudCol, cloudMask * clamp(0.76 - uNight * 0.36 + uRain * 0.18 + uSuperSunset * 0.16, 0.0, 0.95));
    }

    if (uNight > 0.05 && dir.y > 0.02) {
      float clearSky = 1.0 - clamp(uRain * 1.1, 0.0, 1.0);
      vec2 starUV = floor(dir.xz / (dir.y + 0.25) * 140.0);
      float s = hash21(starUV);
      float twinkle = 0.65 + 0.35 * sin(uTime * 2.5 + s * 40.0);
      float star = smoothstep(0.994, 0.999, s) * twinkle * uNight * clearSky * smoothstep(0.02, 0.22, dir.y);
      sky += vec3(0.85, 0.92, 1.0) * star * 1.3;

      vec3 moonDir = normalize(vec3(-uSunDir.x, max(0.28, -uSunDir.y + 0.15), -uSunDir.z));
      float mDot = max(dot(dir, moonDir), 0.0);
      sky += vec3(0.55, 0.68, 0.92) * pow(mDot, 64.0) * 0.35 * uNight * clearSky;
      sky = mix(sky, vec3(0.95, 0.97, 1.0), smoothstep(0.9990, 0.9995, mDot) * uNight * clearSky);
    }

    outColor = vec4(sky, 1.0);
  }`,

  SHADOW_VS: `#version 300 es
  layout(location=0) in vec3 aPos;
  uniform mat4 uMVP;
  uniform vec3 uSunDir;
  uniform sampler2D uHeightTex;
  uniform vec2 uHalfSize;
  uniform vec2 uHeightRange;
  uniform vec2 uGridSize;

  float decodeH(ivec2 ij) {
    ivec2 c = clamp(ij, ivec2(0), ivec2(uGridSize) - ivec2(1));
    vec4 t = texelFetch(uHeightTex, c, 0);
    float norm = (t.r * 255.0 * 256.0 + t.g * 255.0) / 65535.0;
    return mix(uHeightRange.x, uHeightRange.y, norm);
  }
  float sampleTerrain(vec2 xz) {
    vec2 uv = clamp((xz + uHalfSize) / (uHalfSize * 2.0), vec2(0.0), vec2(1.0));
    vec2 f = uv * (uGridSize - vec2(1.0));
    ivec2 i0 = ivec2(floor(f));
    vec2 fr = fract(f);
    float h00 = decodeH(i0);
    float h10 = decodeH(i0 + ivec2(1, 0));
    float h01 = decodeH(i0 + ivec2(0, 1));
    float h11 = decodeH(i0 + ivec2(1, 1));
    return mix(mix(h00, h10, fr.x), mix(h01, h11, fr.x), fr.y);
  }

  void main() {
    float gHere = sampleTerrain(aPos.xz);
    float h = max(0.0, aPos.y - gHere);
    float sy = max(uSunDir.y, 0.24);
    vec2 dirXZ = uSunDir.xz / sy;
    float len = length(dirXZ);
    if (len > 2.4) dirXZ = dirXZ * (2.4 / len);
    vec2 spXZ = aPos.xz - h * dirXZ;
    // 防止低太阳角下长墙/台阶投影越过山脊拉出凌空暗条：阴影落点高度绝不高于投射源或合理范围
    float rawLand = sampleTerrain(spXZ);
    float landY = min(rawLand, min(aPos.y, gHere + 2.8)) + 0.24;
    if (h < 0.35) landY = gHere - 4.0;
    gl_Position = uMVP * vec4(spXZ.x, landY, spXZ.y, 1.0);
  }`,

  SHADOW_FS: `#version 300 es
  precision highp float;
  uniform vec4 uShadowCol;
  out vec4 outColor;
  void main() {
    outColor = uShadowCol;
  }`,

  DECAL_VS: `#version 300 es
  layout(location=0) in vec3 aPos;
  layout(location=1) in vec4 aCol;
  uniform mat4 uMVP;
  out vec4 vCol;
  void main() {
    vCol = aCol;
    gl_Position = uMVP * vec4(aPos, 1.0);
  }`,

  DECAL_FS: `#version 300 es
  precision highp float;
  in vec4 vCol;
  uniform float uAlphaScale;
  out vec4 outColor;
  void main() {
    outColor = vec4(vCol.rgb, vCol.a * uAlphaScale);
  }`,

  // 真·深度阴影贴图着色器（支持树冠/洋紫荆碎叶镂空投射真实斑驳树影！）
  SM_VS: `#version 300 es
  layout(location=0) in vec3 aPos;
  layout(location=5) in vec2 aParam;
  uniform mat4 uLightMVP;
  out vec3 vWorld;
  out vec2 vParam;
  void main() {
    vWorld = aPos;
    vParam = aParam;
    gl_Position = uLightMVP * vec4(aPos, 1.0);
  }`,

  SM_FS: `#version 300 es
  precision highp float;
  in vec3 vWorld;
  in vec2 vParam;
  uniform sampler2D uDetailTex;
  out vec4 outColor;
  void main() {
    int st = int(floor(vParam.x + 0.5));
    if (st == 11 || st == 13) {
      vec3 lt1 = texture(uDetailTex, vWorld.xz * 0.42 + vec2(vWorld.y * 0.31, fract(vParam.y) * 1.7)).rgb;
      vec3 lt2 = texture(uDetailTex, vWorld.xz * 1.15 - vec2(vWorld.y * 0.88, 0.0)).rgb;
      if (lt1.r * 0.56 + lt2.b * 0.44 < 0.34) discard;
    }
    outColor = vec4(1.0);
  }`,

  // 电影级后处理着色器（HDR 高光提取 + 高斯模糊 Bloom + ACES 色调映射 + 电影调色 + 轻锐化）
  POST_VS: `#version 300 es
  layout(location=0) in vec2 aPos;
  out vec2 vUv;
  void main() {
    vUv = aPos * 0.5 + 0.5;
    gl_Position = vec4(aPos, 0.0, 1.0);
  }`,

  BRIGHT_FS: `#version 300 es
  precision highp float;
  in vec2 vUv;
  uniform sampler2D uTex;
  uniform float uThreshold;
  out vec4 oCol;
  void main() {
    vec3 c = texture(uTex, vUv).rgb;
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float soft = smoothstep(uThreshold - 0.14, uThreshold + 0.28, lum);
    float sat = max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b);
    oCol = vec4(c * soft * (1.0 + sat * 0.48), 1.0);
  }`,

  BLUR_FS: `#version 300 es
  precision highp float;
  in vec2 vUv;
  uniform sampler2D uTex;
  uniform vec2 uDir;
  out vec4 oCol;
  void main() {
    vec3 sum = texture(uTex, vUv).rgb * 0.227027;
    sum += texture(uTex, vUv + uDir * 1.384615).rgb * 0.316216;
    sum += texture(uTex, vUv - uDir * 1.384615).rgb * 0.316216;
    sum += texture(uTex, vUv + uDir * 3.230769).rgb * 0.070270;
    sum += texture(uTex, vUv - uDir * 3.230769).rgb * 0.070270;
    oCol = vec4(sum, 1.0);
  }`,

  // 半分辨率屏幕空间环境光遮蔽（SSAO：让墙角、柱脚、台阶阴角与窗框自然压暗，告别塑料感！）
  SSAO_FS: `#version 300 es
  precision highp float;
  in vec2 vUv;
  uniform sampler2D uDepthTex;
  uniform vec2 uTexel;
  uniform float uNear;
  uniform float uFar;
  out vec4 oCol;
  float linDepth(float d) {
    return (2.0 * uNear * uFar) / max(uFar + uNear - (d * 2.0 - 1.0) * (uFar - uNear), 1e-4);
  }
  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  void main() {
    float dc = texture(uDepthTex, vUv).r;
    if (dc >= 0.9998) { oCol = vec4(1.0); return; }
    float zc = linDepth(dc);
    if (zc > 140.0) { oCol = vec4(1.0); return; }
    float ang = hash12(gl_FragCoord.xy) * 6.2831853;
    float cs = cos(ang), sn = sin(ang);
    mat2 rot = mat2(cs, -sn, sn, cs);
    float radPx = clamp(24.0 / (zc * 0.18 + 1.0), 3.0, 18.0);
    vec2 stepUv = uTexel * radPx;
    float occ = 0.0;
    vec2 offs[8] = vec2[8](
      vec2( 0.85,  0.22), vec2(-0.78,  0.42), vec2( 0.26, -0.88), vec2(-0.35, -0.76),
      vec2( 0.45,  0.52), vec2(-0.48, -0.24), vec2(-0.18,  0.55), vec2( 0.56, -0.32)
    );
    float range = clamp(zc * 0.065, 0.35, 3.2);
    for (int i = 0; i < 8; i++) {
      vec2 suv = clamp(vUv + rot * offs[i] * stepUv, vec2(0.002), vec2(0.998));
      float zs = linDepth(texture(uDepthTex, suv).r);
      float diff = zc - zs;
      float w = smoothstep(range * 2.2, range * 0.25, abs(diff));
      occ += smoothstep(0.045, range * 0.45, diff) * w;
    }
    float distFade = 1.0 - smoothstep(65.0, 135.0, zc);
    float ao = 1.0 - clamp((occ / 8.0) * 1.15, 0.0, 0.62) * distFade;
    oCol = vec4(ao, ao, ao, 1.0);
  }`,

  COMP_FS: `#version 300 es
  precision highp float;
  in vec2 vUv;
  uniform sampler2D uScene;
  uniform sampler2D uBloom;
  uniform sampler2D uSsao;
  uniform vec2 uTexel;
  uniform float uBloomStrength;
  uniform float uSsaoStrength;
  uniform float uFxaa;
  uniform float uNight;
  uniform float uSunset;
  uniform float uSuperSunset;
  uniform float uMist;
  uniform float uSharpen;
  uniform vec2 uSunScreen;
  uniform float uGodRayAmt;
  uniform vec3 uGodRayCol;
  out vec4 oCol;
  vec3 aces(vec3 x) {
    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  }
  float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
  vec3 sampleFXAA(vec2 uv) {
    vec3 cM = texture(uScene, uv).rgb;
    if (uFxaa < 0.5) return cM;
    vec3 cNW = texture(uScene, uv + vec2(-uTexel.x, -uTexel.y)).rgb;
    vec3 cNE = texture(uScene, uv + vec2( uTexel.x, -uTexel.y)).rgb;
    vec3 cSW = texture(uScene, uv + vec2(-uTexel.x,  uTexel.y)).rgb;
    vec3 cSE = texture(uScene, uv + vec2( uTexel.x,  uTexel.y)).rgb;
    float lM = luma(cM), lNW = luma(cNW), lNE = luma(cNE), lSW = luma(cSW), lSE = luma(cSE);
    float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
    float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
    if (lMax - lMin < max(0.04, lMax * 0.11)) return cM;
    vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), ((lNW + lSW) - (lNE + lSE)));
    float dirRed = max((lNW + lNE + lSW + lSE) * 0.03125, 1.0 / 128.0);
    float rcpMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirRed);
    dir = clamp(dir * rcpMin, vec2(-5.0), vec2(5.0)) * uTexel;
    vec3 rA = 0.5 * (texture(uScene, uv + dir * (1.0 / 3.0 - 0.5)).rgb + texture(uScene, uv + dir * (2.0 / 3.0 - 0.5)).rgb);
    vec3 rB = rA * 0.5 + 0.25 * (texture(uScene, uv + dir * -0.5).rgb + texture(uScene, uv + dir * 0.5).rgb);
    float lB = luma(rB);
    return (lB < lMin || lB > lMax) ? rA : rB;
  }
  void main() {
    vec3 col = sampleFXAA(vUv);
    // 半分辨率 SSAO 接触暗角（柔和平滑采样防噪点）
    if (uSsaoStrength > 0.01) {
      float ao = (
        texture(uSsao, vUv).r * 0.40 +
        texture(uSsao, vUv + vec2( uTexel.x * 1.5, 0.0)).r * 0.15 +
        texture(uSsao, vUv + vec2(-uTexel.x * 1.5, 0.0)).r * 0.15 +
        texture(uSsao, vUv + vec2(0.0,  uTexel.y * 1.5)).r * 0.15 +
        texture(uSsao, vUv + vec2(0.0, -uTexel.y * 1.5)).r * 0.15
      );
      col *= mix(1.0, ao, uSsaoStrength);
    }
    // 轻微自适应锐化（还原高精建筑线条与砖缝清晰度）
    if (uSharpen > 0.01) {
      vec3 blur = (
        texture(uScene, vUv + vec2(uTexel.x, 0.0)).rgb +
        texture(uScene, vUv - vec2(uTexel.x, 0.0)).rgb +
        texture(uScene, vUv + vec2(0.0, uTexel.y)).rgb +
        texture(uScene, vUv - vec2(0.0, uTexel.y)).rgb
      ) * 0.25;
      col = max(vec3(0.0), col + (col - blur) * uSharpen);
    }
    vec3 blm = texture(uBloom, vUv).rgb;
    col = col * (1.03 + uNight * 0.05) + blm * uBloomStrength;

    // 屏幕空间体积光（清晨迷雾晨光束 & 超级晚霞丁达尔金光！）
    if (uGodRayAmt > 0.01) {
      vec2 delta = (vUv - uSunScreen) * (1.0 / 12.0) * 0.82;
      vec2 suv = vUv;
      float illum = 1.0;
      vec3 rays = vec3(0.0);
      for (int i = 0; i < 12; i++) {
        suv -= delta;
        vec3 s = texture(uBloom, clamp(suv, vec2(0.002), vec2(0.998))).rgb;
        rays += s * illum;
        illum *= 0.86;
      }
      col += rays * (uGodRayAmt * 0.085) * uGodRayCol;
    }

    // 电影感色彩分级（超级晚霞绯金 / 晨雾柔青金 / 雨夜蓝青暗部）
    vec3 nightGrade = vec3(0.95, 0.99, 1.06);
    vec3 sunsetGrade = mix(vec3(1.06, 1.00, 0.94), vec3(1.12, 0.96, 0.92), uSuperSunset);
    vec3 mistGrade = vec3(0.98, 1.02, 1.05);
    col *= mix(vec3(1.0), nightGrade, uNight * 0.65);
    col *= mix(vec3(1.0), sunsetGrade, clamp(uSunset * 0.65 + uSuperSunset * 0.75, 0.0, 1.0));
    col *= mix(vec3(1.0), mistGrade, uMist * 0.55);
    col = aces(col * (1.12 + uSuperSunset * 0.06));
    // 细腻胶片微暗角
    vec2 p = vUv * 2.0 - 1.0;
    float vig = 1.0 - dot(p * vec2(0.72, 0.88), p * vec2(0.72, 0.88)) * 0.16;
    col *= clamp(vig, 0.80, 1.0);
    oCol = vec4(col, 1.0);
  }`
};
