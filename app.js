(function () {
  'use strict';

  var STORAGE_KEYS = {
    API_KEY: 'stylesnap_gemini_api_key',
    MODEL: 'stylesnap_gemini_model',
    IMAGE_ENGINE: 'stylesnap_image_engine',
    HISTORY: 'stylesnap_static_history_v3',
    LAST_POLLINATIONS_TS: 'stylesnap_last_pollinations_ts',
  };

  var DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
  var DEFAULT_IMAGE_ENGINE = 'gemini-nano-banana-2.1';
  var POLLINATIONS_COOLDOWN_SEC = 48;
  var MAX_HISTORY = 10;

  // Demo garment illustration SVG (cream white & deep navy horizontal striped crewneck sweater)
  var DEMO_GARMENT_THUMB =
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">' +
        '<rect width="400" height="400" fill="#F6F3EE"/>' +
        '<defs><clipPath id="sw">' +
        '<path d="M126 68 Q200 102 274 68 L338 112 L318 168 L286 148 L286 312 L114 312 L114 148 L82 168 L62 112 Z"/>' +
        '</clipPath></defs>' +
        '<g clip-path="url(#sw)">' +
        '<rect x="50" y="55" width="300" height="270" fill="#F3EFE9"/>' +
        '<g fill="#262C47">' +
        '<rect x="50" y="92" width="300" height="8"/><rect x="50" y="112" width="300" height="8"/>' +
        '<rect x="50" y="132" width="300" height="8"/><rect x="50" y="152" width="300" height="8"/>' +
        '<rect x="50" y="172" width="300" height="8"/><rect x="50" y="192" width="300" height="8"/>' +
        '<rect x="50" y="212" width="300" height="8"/><rect x="50" y="232" width="300" height="8"/>' +
        '<rect x="50" y="252" width="300" height="8"/><rect x="50" y="272" width="300" height="8"/>' +
        '<rect x="50" y="294" width="300" height="22"/>' +
        '</g></g>' +
        '<path d="M148 70 Q200 104 252 70" fill="none" stroke="#262C47" stroke-width="11" stroke-linecap="round"/>' +
        '<text x="200" y="362" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#6E655D" letter-spacing="1.5">米白×藏青橫條紋圓領毛衣 · 範例</text>' +
      '</svg>'
    );

  var state = {
    apiKey: safeStorageGet(STORAGE_KEYS.API_KEY) || '',
    geminiModel: safeStorageGet(STORAGE_KEYS.MODEL) || DEFAULT_GEMINI_MODEL,
    imageEngine: safeStorageGet(STORAGE_KEYS.IMAGE_ENGINE) || DEFAULT_IMAGE_ENGINE,
    uploadedImage: null, // { base64, mimeType, dataUrl, thumbDataUrl, fileName, colors, pattern }
    isGenerating: false,
    history: loadHistory(),
    activeRecord: null,
    activeLookIndex: 0,
    showSourceInset: true,
    flatlayCountdownTimer: null,
    cooldownUiTimer: null,
    lastPollinationsTriggerTs: Number(safeStorageGet(STORAGE_KEYS.LAST_POLLINATIONS_TS) || 0),
  };

  if (state.history.length > 0) {
    state.activeRecord = state.history[0];
  }

  var el = {};

  function initDom() {
    el.pipelineLabel = document.getElementById('pipelineLabel');
    el.apiStatusDot = document.getElementById('apiStatusDot');
    el.apiBtnText = document.getElementById('apiBtnText');
    el.openApiModalBtn = document.getElementById('openApiModalBtn');
    el.demoBtn = document.getElementById('demoBtn');
    el.emptyDemoBtn = document.getElementById('emptyDemoBtn');

    el.imageInput = document.getElementById('imageInput');
    el.dropzone = document.getElementById('dropzone');
    el.previewBox = document.getElementById('previewBox');
    el.previewImg = document.getElementById('previewImg');
    el.previewFileName = document.getElementById('previewFileName');
    el.extractedSwatches = document.getElementById('extractedSwatches');
    el.removeImageBtn = document.getElementById('removeImageBtn');
    el.replaceImageBtn = document.getElementById('replaceImageBtn');
    el.uploadError = document.getElementById('uploadError');

    el.garmentType = document.getElementById('garmentType');
    el.garmentPattern = document.getElementById('garmentPattern');
    el.garmentDesc = document.getElementById('garmentDesc');
    el.modelPersona = document.getElementById('modelPersona');
    el.occasionSelect = document.getElementById('occasionSelect');
    el.weatherSelect = document.getElementById('weatherSelect');
    el.styleSelect = document.getElementById('styleSelect');
    el.extraNotes = document.getElementById('extraNotes');
    el.extraChips = document.getElementById('extraChips');
    el.formError = document.getElementById('formError');
    el.generateBtn = document.getElementById('generateBtn');
    el.generateBtnText = document.getElementById('generateBtnText');
    el.progressBox = document.getElementById('progressBox');
    el.progStep1 = document.getElementById('progStep1');
    el.progStep2 = document.getElementById('progStep2');

    el.emptyState = document.getElementById('emptyState');
    el.resultContent = document.getElementById('resultContent');
    el.lookTabs = document.getElementById('lookTabs');
    el.demoBadge = document.getElementById('demoBadge');
    el.resOccasionTag = document.getElementById('resOccasionTag');
    el.resStyleTag = document.getElementById('resStyleTag');
    el.resImageEngineTag = document.getElementById('resImageEngineTag');
    el.resWeatherLabel = document.getElementById('resWeatherLabel');
    el.imageEngineTip = document.getElementById('imageEngineTip');

    // Model visual pane
    el.modelLoadingOverlay = document.getElementById('modelLoadingOverlay');
    el.modelErrorOverlay = document.getElementById('modelErrorOverlay');
    el.modelErrorDetail = document.getElementById('modelErrorDetail');
    el.modelImg = document.getElementById('modelImg');
    el.regenModelBtn = document.getElementById('regenModelBtn');
    el.retryModelBtn = document.getElementById('retryModelBtn');
    el.fallbackModelBtn = document.getElementById('fallbackModelBtn');
    el.downloadModelBtn = document.getElementById('downloadModelBtn');

    // Flat-lay visual pane
    el.flatlayStandbyOverlay = document.getElementById('flatlayStandbyOverlay');
    el.flatlayStandbyTitle = document.getElementById('flatlayStandbyTitle');
    el.flatlayStandbySub = document.getElementById('flatlayStandbySub');
    el.triggerFlatlayNowBtn = document.getElementById('triggerFlatlayNowBtn');
    el.flatlayLoadingOverlay = document.getElementById('flatlayLoadingOverlay');
    el.flatlayErrorOverlay = document.getElementById('flatlayErrorOverlay');
    el.flatlayErrorDetail = document.getElementById('flatlayErrorDetail');
    el.flatlayImg = document.getElementById('flatlayImg');
    el.useBoardFlatlayBtn = document.getElementById('useBoardFlatlayBtn');
    el.regenFlatlayBtn = document.getElementById('regenFlatlayBtn');
    el.retryFlatlayBtn = document.getElementById('retryFlatlayBtn');
    el.fallbackFlatlayBtn = document.getElementById('fallbackFlatlayBtn');
    el.downloadFlatlayBtn = document.getElementById('downloadFlatlayBtn');

    el.sourceInset = document.getElementById('sourceInset');
    el.sourceInsetImg = document.getElementById('sourceInsetImg');
    el.toggleInsetBtn = document.getElementById('toggleInsetBtn');

    // Report
    el.reportSetTitle = document.getElementById('reportSetTitle');
    el.resModelBadge = document.getElementById('resModelBadge');
    el.resItemAnalysis = document.getElementById('resItemAnalysis');
    el.resColorSwatches = document.getElementById('resColorSwatches');
    el.resTopBottom = document.getElementById('resTopBottom');
    el.resShoes = document.getElementById('resShoes');
    el.resAccessories = document.getElementById('resAccessories');
    el.resColorLogic = document.getElementById('resColorLogic');
    el.resStylingTips = document.getElementById('resStylingTips');

    // Evidence Accordion
    el.evidenceToggle = document.getElementById('evidenceToggle');
    el.evidenceBody = document.getElementById('evidenceBody');
    el.provenanceTags = document.getElementById('provenanceTags');
    el.resModelPrompt = document.getElementById('resModelPrompt');
    el.resFlatlayPrompt = document.getElementById('resFlatlayPrompt');
    el.resRawJson = document.getElementById('resRawJson');
    el.copyModelPromptBtn = document.getElementById('copyModelPromptBtn');
    el.copyFlatlayPromptBtn = document.getElementById('copyFlatlayPromptBtn');
    el.copyJsonBtn = document.getElementById('copyJsonBtn');

    // History
    el.historySection = document.getElementById('historySection');
    el.historyCountText = document.getElementById('historyCountText');
    el.historyStrip = document.getElementById('historyStrip');
    el.clearHistoryBtn = document.getElementById('clearHistoryBtn');

    // Modal
    el.apiModal = document.getElementById('apiModal');
    el.apiForm = document.getElementById('apiForm');
    el.apiKeyInput = document.getElementById('apiKeyInput');
    el.testApiKeyBtn = document.getElementById('testApiKeyBtn');
    el.apiTestStatus = document.getElementById('apiTestStatus');
    el.geminiModelSelect = document.getElementById('geminiModelSelect');
    el.imageEngineSelect = document.getElementById('imageEngineSelect');
    el.closeApiModalBtn = document.getElementById('closeApiModalBtn');
    el.cancelApiModalBtn = document.getElementById('cancelApiModalBtn');
    el.clearApiKeyBtn = document.getElementById('clearApiKeyBtn');
  }

  // ---------- Storage Helpers ----------
  function safeStorageGet(key) {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  function safeStorageSet(key, val) {
    try {
      localStorage.setItem(key, val);
    } catch (e) {}
  }

  function safeStorageRemove(key) {
    try {
      localStorage.removeItem(key);
    } catch (e) {}
  }

  function loadHistory() {
    try {
      var raw = safeStorageGet(STORAGE_KEYS.HISTORY);
      if (!raw) return [];
      var arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  function saveHistory() {
    // Strip huge base64 data URLs when persisting to avoid localStorage quota overflow
    var compact = state.history.map(function (rec) {
      return Object.assign({}, rec, {
        sourcePreviewUrl: null,
        sourceBase64: null,
        looks: (rec.looks || []).map(function (lk) {
          return Object.assign({}, lk, {
            modelImageUrl:
              lk.modelImageUrl && lk.modelImageUrl.indexOf('data:image') === 0
                ? ''
                : lk.modelImageUrl,
            flatlayImageUrl:
              lk.flatlayImageUrl && lk.flatlayImageUrl.indexOf('data:image') === 0
                ? ''
                : lk.flatlayImageUrl,
            flatlayBoardUrl: '',
          });
        }),
      });
    });
    try {
      safeStorageSet(STORAGE_KEYS.HISTORY, JSON.stringify(compact));
    } catch (e) {
      safeStorageSet(STORAGE_KEYS.HISTORY, JSON.stringify(compact.slice(0, 3)));
    }
  }

  // ---------- Color & Pattern Visual Analysis (HTML5 Canvas) ----------
  function rgbToHsl(r, g, b) {
    r /= 255;
    g /= 255;
    b /= 255;
    var max = Math.max(r, g, b);
    var min = Math.min(r, g, b);
    var h = 0;
    var s = 0;
    var l = (max + min) / 2;

    if (max !== min) {
      var d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case r:
          h = (g - b) / d + (g < b ? 6 : 0);
          break;
        case g:
          h = (b - r) / d + 2;
          break;
        case b:
          h = (r - g) / d + 4;
          break;
      }
      h *= 60;
    }
    return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
  }

  function rgbToHex(r, g, b) {
    return (
      '#' +
      [r, g, b]
        .map(function (v) {
          var h = Math.max(0, Math.min(255, Math.round(v))).toString(16);
          return h.length === 1 ? '0' + h : h;
        })
        .join('')
        .toUpperCase()
    );
  }

  function describeColor(r, g, b) {
    var hsl = rgbToHsl(r, g, b);
    var h = hsl.h;
    var s = hsl.s;
    var l = hsl.l;
    var hex = rgbToHex(r, g, b);

    var zh = '米白中性色';
    var en = 'cream off-white';
    var family = 'neutral';
    var tone = '中性百搭調';
    var brightness = l < 34 ? '深色調' : l > 74 ? '淺色調' : '中間調';

    if (s <= 14) {
      family = 'neutral';
      if (l < 20) {
        zh = '經典曜石黑';
        en = 'matte black';
      } else if (l < 40) {
        zh = '質感炭灰色';
        en = 'charcoal dark grey';
      } else if (l < 65) {
        zh = '莫蘭迪霧灰';
        en = 'soft heather grey';
      } else if (l < 87) {
        zh = '溫潤米白色';
        en = 'warm cream off-white';
      } else {
        zh = '純淨象牙白';
        en = 'crisp ivory white';
      }
    } else if ((h >= 0 && h < 18) || h >= 342) {
      family = 'red';
      tone = '暖色調';
      if (l < 35) {
        zh = '復古酒紅色';
        en = 'deep burgundy red';
      } else if (l > 70) {
        zh = '溫柔櫻花粉';
        en = 'soft blush pink';
      } else if (s < 45) {
        zh = '乾燥玫瑰粉';
        en = 'dusty rose pink';
      } else {
        zh = '磚紅珊瑚色';
        en = 'brick red';
      }
    } else if (h >= 18 && h < 45) {
      family = 'earth';
      tone = '暖色調';
      if (l < 35) {
        zh = '深濃縮咖啡棕';
        en = 'deep espresso brown';
      } else if (l < 58 && s < 48) {
        zh = '焦糖駝棕色';
        en = 'warm camel brown';
      } else if (l >= 72) {
        zh = '燕麥米白色';
        en = 'cream oatmeal beige';
      } else {
        zh = '暖橘焦糖色';
        en = 'rust caramel orange';
      }
    } else if (h >= 45 && h < 72) {
      family = 'yellow';
      tone = '暖色調';
      if (l > 72) {
        zh = '奶油鵝黃色';
        en = 'soft buttercream yellow';
      } else if (l < 42) {
        zh = '復古橄欖卡其';
        en = 'olive khaki';
      } else {
        zh = '芥末薑黃色';
        en = 'warm mustard yellow';
      }
    } else if (h >= 72 && h < 165) {
      family = 'green';
      tone = '自然平衡調';
      if (l < 32) {
        zh = '森系墨綠色';
        en = 'deep forest green';
      } else if (s < 38) {
        zh = '鼠尾草莫蘭迪綠';
        en = 'muted sage green';
      } else if (l > 70) {
        zh = '清新薄荷綠';
        en = 'soft mint green';
      } else {
        zh = '自然橄欖綠';
        en = 'olive green';
      }
    } else if (h >= 165 && h < 252) {
      family = 'blue';
      tone = '冷色調';
      if (l < 32) {
        zh = '沉穩海軍藏青';
        en = 'deep navy blue';
      } else if (s < 42 && l < 62) {
        zh = '水洗丹寧霧藍';
        en = 'washed slate denim blue';
      } else if (l > 70) {
        zh = '清爽天空淺藍';
        en = 'pale sky blue';
      } else {
        zh = '俐落鈷藍色';
        en = 'cobalt blue';
      }
    } else {
      family = 'purple';
      tone = '冷色調';
      if (l < 35) {
        zh = '神秘梅果紫';
        en = 'deep plum purple';
      } else if (l > 68) {
        zh = '溫柔薰衣草紫';
        en = 'soft lavender purple';
      } else {
        zh = '莫蘭迪灰紫';
        en = 'muted mauve purple';
      }
    }

    return {
      hex: hex,
      zh: zh,
      en: en,
      family: family,
      tone: tone,
      brightness: brightness,
      hsl: hsl,
    };
  }

  /**
   * Analyzes both dominant garment colors (primary + secondary) AND texture pattern
   * (horizontal stripes, vertical stripes, plaid, two-tone, or solid).
   */
  function analyzeGarmentCanvas(canvas, width, height) {
    var ctx = canvas.getContext('2d');
    var startX = Math.floor(width * 0.24);
    var startY = Math.floor(height * 0.22);
    var sampleW = Math.max(4, Math.floor(width * 0.52));
    var sampleH = Math.max(4, Math.floor(height * 0.56));
    var imgData = ctx.getImageData(startX, startY, sampleW, sampleH).data;

    // 1. Color clustering (skip outer white studio background)
    var buckets = {};
    var fallbackBuckets = {};
    var totalNonBg = 0;
    var step = Math.max(2, Math.floor((sampleW * sampleH) / 5000)) * 4;

    for (var i = 0; i < imgData.length; i += step) {
      var r = imgData[i];
      var g = imgData[i + 1];
      var b = imgData[i + 2];
      var a = imgData[i + 3];
      if (a < 180) continue;

      var qr = Math.round(r / 30) * 30;
      var qg = Math.round(g / 30) * 30;
      var qb = Math.round(b / 30) * 30;
      var key = qr + ',' + qg + ',' + qb;

      if (!fallbackBuckets[key]) fallbackBuckets[key] = { count: 0, r: 0, g: 0, b: 0 };
      fallbackBuckets[key].count++;
      fallbackBuckets[key].r += r;
      fallbackBuckets[key].g += g;
      fallbackBuckets[key].b += b;

      if (r > 245 && g > 245 && b > 245) continue;

      totalNonBg++;
      if (!buckets[key]) buckets[key] = { count: 0, r: 0, g: 0, b: 0 };
      buckets[key].count++;
      buckets[key].r += r;
      buckets[key].g += g;
      buckets[key].b += b;
    }

    var pool = totalNonBg > 20 ? buckets : fallbackBuckets;
    var sorted = Object.values(pool).sort(function (a, b) {
      return b.count - a.count;
    });

    var picked = [];
    for (var j = 0; j < sorted.length && picked.length < 3; j++) {
      var item = sorted[j];
      var avgR = item.r / item.count;
      var avgG = item.g / item.count;
      var avgB = item.b / item.count;
      var share = totalNonBg > 0 ? item.count / totalNonBg : 1;

      var tooClose = picked.some(function (p) {
        return Math.abs(p.r - avgR) + Math.abs(p.g - avgG) + Math.abs(p.b - avgB) < 75;
      });
      if (!tooClose && (picked.length === 0 || share >= 0.08)) {
        picked.push({ r: avgR, g: avgG, b: avgB, share: share });
      }
    }

    if (picked.length === 0) {
      picked.push({ r: 230, g: 224, b: 215, share: 1 });
    }

    var colors = picked.map(function (c) {
      var desc = describeColor(c.r, c.g, c.b);
      desc.share = Math.round(c.share * 100);
      return desc;
    });

    // 2. Stripe & Plaid Pattern Detection via directional luminance transitions
    function lumAt(x, y) {
      var idx = (y * sampleW + x) * 4;
      return 0.299 * imgData[idx] + 0.587 * imgData[idx + 1] + 0.114 * imgData[idx + 2];
    }

    var vTransitions = 0;
    var vLines = 7;
    var dy = Math.max(1, Math.floor(sampleH / 90));
    for (var cIdx = 1; cIdx <= vLines; cIdx++) {
      var colX = Math.floor((sampleW * cIdx) / (vLines + 1));
      var prevL = lumAt(colX, 0);
      for (var y = dy; y < sampleH; y += dy) {
        var curL = lumAt(colX, y);
        if (Math.abs(curL - prevL) > 28) {
          vTransitions++;
          prevL = curL;
        }
      }
    }
    var avgV = vTransitions / vLines;

    var hTransitions = 0;
    var hLines = 7;
    var dx = Math.max(1, Math.floor(sampleW / 90));
    for (var rIdx = 1; rIdx <= hLines; rIdx++) {
      var rowY = Math.floor((sampleH * rIdx) / (hLines + 1));
      var prevRowL = lumAt(0, rowY);
      for (var x = dx; x < sampleW; x += dx) {
        var curRowL = lumAt(x, rowY);
        if (Math.abs(curRowL - prevRowL) > 28) {
          hTransitions++;
          prevRowL = curRowL;
        }
      }
    }
    var avgH = hTransitions / hLines;

    var detectedPattern = '素色簡約';
    if (avgV >= 10 && avgV > avgH * 1.8) {
      detectedPattern = '雙色橫條紋';
    } else if (avgH >= 10 && avgH > avgV * 1.8) {
      detectedPattern = '細直條紋';
    } else if (avgV >= 8 && avgH >= 8) {
      detectedPattern = '經典格紋';
    } else if (colors.length >= 2 && colors[1].share >= 18) {
      detectedPattern = '雙色拼接撞色';
    }

    return {
      colors: colors,
      pattern: detectedPattern,
    };
  }

  function inferColorFromText(text) {
    var t = text || '';
    var found = [];
    if (/米白|奶白|燕麥|象牙/.test(t)) found.push(describeColor(236, 231, 222));
    if (/藏青|深藍|海軍藍/.test(t)) found.push(describeColor(44, 52, 80));
    if (/丹寧|牛仔|淺藍/.test(t)) found.push(describeColor(88, 120, 158));
    if (/黑|炭/.test(t)) found.push(describeColor(32, 32, 35));
    if (/灰/.test(t)) found.push(describeColor(140, 140, 146));
    if (/棕|咖|焦糖|卡其/.test(t)) found.push(describeColor(145, 102, 70));
    if (/紅|酒紅/.test(t)) found.push(describeColor(145, 42, 50));
    if (/粉|玫瑰/.test(t)) found.push(describeColor(225, 175, 182));
    if (/綠|橄欖|鼠尾草/.test(t)) found.push(describeColor(115, 138, 114));
    if (/紫|薰衣草/.test(t)) found.push(describeColor(166, 145, 188));
    if (/黃|芥末/.test(t)) found.push(describeColor(218, 184, 94));
    if (!found.length) found.push(describeColor(232, 225, 215));
    return found.slice(0, 2);
  }

  // ---------- Image Upload Processing ----------
  function processUploadedFile(file) {
    return new Promise(function (resolve, reject) {
      var allowed = ['image/jpeg', 'image/png', 'image/webp'];
      if (!file || allowed.indexOf(file.type) === -1) {
        reject(new Error('不支援此檔案格式，請上傳 JPG、PNG 或 WebP 圖片。'));
        return;
      }
      if (file.size > 15 * 1024 * 1024) {
        reject(new Error('圖片超過 15MB，請選擇較小的檔案。'));
        return;
      }

      var reader = new FileReader();
      reader.onerror = function () {
        reject(new Error('讀取圖片失敗，請再試一次。'));
      };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () {
          reject(new Error('無法解析圖片內容，請更換其他照片。'));
        };
        img.onload = function () {
          var maxDim = 900;
          var w = img.naturalWidth;
          var h = img.naturalHeight;
          if (w > maxDim || h > maxDim) {
            var ratio = Math.min(maxDim / w, maxDim / h);
            w = Math.round(w * ratio);
            h = Math.round(h * ratio);
          }

          var canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);

          var visual = analyzeGarmentCanvas(canvas, w, h);
          var mimeType = 'image/jpeg';
          var dataUrl = canvas.toDataURL(mimeType, 0.85);
          var base64 = dataUrl.split(',')[1];

          var thumbMax = 200;
          var tRatio = Math.min(thumbMax / w, thumbMax / h, 1);
          var tCanvas = document.createElement('canvas');
          tCanvas.width = Math.max(1, Math.round(w * tRatio));
          tCanvas.height = Math.max(1, Math.round(h * tRatio));
          var tCtx = tCanvas.getContext('2d');
          tCtx.fillStyle = '#FFFFFF';
          tCtx.fillRect(0, 0, tCanvas.width, tCanvas.height);
          tCtx.drawImage(img, 0, 0, tCanvas.width, tCanvas.height);

          resolve({
            base64: base64,
            mimeType: mimeType,
            dataUrl: dataUrl,
            thumbDataUrl: tCanvas.toDataURL('image/jpeg', 0.72),
            fileName: file.name,
            colors: visual.colors,
            pattern: visual.pattern,
          });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  // ---------- Image URL Builders ----------
  function buildPollinationsUrl(prompt, width, height, seed) {
    var clean = (prompt || '').trim();
    return (
      'https://image.pollinations.ai/prompt/' +
      encodeURIComponent(clean) +
      '?width=' +
      (width || 768) +
      '&height=' +
      (height || 1024) +
      '&model=flux&nologo=true&seed=' +
      (seed || Math.floor(Math.random() * 900000) + 100000)
    );
  }

  function isUsingGeminiImageEngine() {
    return Boolean(state.apiKey.trim()) && state.imageEngine === 'gemini-nano-banana-2.1';
  }

  // ---------- Exact Garment Description Builder (Preserves Dual Colors + Stripes + Exact Cut!) ----------
  function buildGarmentEnglishSpec(typeZh, patternZh, descZh, colors) {
    var primary = colors[0] || describeColor(235, 230, 222);
    var secondary = colors[1] || null;

    var cutMap = {
      '圓領針織套頭毛衣': 'crewneck pullover knit sweater',
      '排釦針織開襟衫': 'button-up knit cardigan',
      '襯衫／罩衫': 'button-down shirt',
      'T恤／大學T／衛衣': 'crewneck sweatshirt',
      '西裝外套／大衣／風衣': 'tailored blazer coat',
      '牛仔褲／西裝長褲': 'wide-leg trousers',
      '半身裙／百褶裙': 'midi pleated skirt',
      '連身洋裝': 'minimalist midi dress',
    };
    var cutEn = cutMap[typeZh] || 'knit pullover sweater';

    var colorPhrase = primary.en;
    if (patternZh === '雙色橫條紋') {
      var secondEn = secondary ? secondary.en : 'dark navy blue';
      colorPhrase =
        'bold Breton horizontal striped (' +
        primary.en +
        ' with distinct ' +
        secondEn +
        ' horizontal stripes all over)';
    } else if (patternZh === '細直條紋') {
      var secV = secondary ? secondary.en : 'dark navy blue';
      colorPhrase = 'distinct vertical striped (' + primary.en + ' with ' + secV + ' pinstripes)';
    } else if (patternZh === '經典格紋') {
      var secP = secondary ? secondary.en : 'dark brown';
      colorPhrase = 'distinct plaid checkered (' + primary.en + ' and ' + secP + ' tartan pattern)';
    } else if (patternZh === '雙色拼接撞色') {
      var secB = secondary ? secondary.en : 'navy blue';
      colorPhrase = primary.en + ' and ' + secB + ' two-tone color-block';
    } else if (patternZh === '印花／圖案款') {
      colorPhrase = primary.en + ' graphic patterned';
    }

    var extraHint = '';
    if (descZh) {
      if (/寬鬆|oversize/i.test(descZh)) extraHint += 'relaxed slightly oversized ';
      if (/短版|crop/i.test(descZh)) extraHint += 'cropped ';
      if (/高領|立領/.test(descZh)) extraHint += 'mock-neck ';
    }

    return colorPhrase + ' ' + extraHint + cutEn;
  }

  function buildGarmentZhName(typeZh, patternZh, descZh, colors) {
    var c1 = colors[0] ? colors[0].zh : '米白色';
    var c2 = colors[1] ? colors[1].zh : '';
    var colorZh =
      (patternZh === '雙色橫條紋' || patternZh === '經典格紋' || patternZh === '雙色拼接撞色') && c2
        ? c1 + ' × ' + c2
        : c1;
    var patTag = patternZh && patternZh !== '素色簡約' ? patternZh : '';
    return colorZh + patTag + typeZh + (descZh ? '（' + descZh + '）' : '');
  }

  // ---------- Crisp Full-Body Model & Flat-lay Prompt Builders ----------
  function buildModelLookbookPrompt(opts) {
    var personaMap = {
      女性模特: 'Wide full-length fashion street photo of a stylish young Korean woman standing far back, entire body visible from head to shoes with floor space below feet',
      男性模特: 'Wide full-length fashion street photo of a stylish young Korean man standing far back, entire body visible from head to shoes with floor space below feet',
      中性風格模特: 'Wide full-length fashion street photo of a stylish young East Asian model standing far back, entire body visible from head to shoes with floor space below feet',
    };
    var sceneMap = {
      '日常上課/通勤': 'clean minimalist concrete sidewalk, natural daylight',
      '咖啡廳/看展約會': 'bright minimalist gallery courtyard, natural daylight',
      '正式面試/簡報': 'clean modern architectural lobby, bright studio light',
      '朋友聚餐/派對': 'stylish boutique street, soft golden daylight',
      '戶外踏青/旅遊': 'sunlit park promenade, crisp natural daylight',
    };
    var personaEn = personaMap[opts.modelPersona] || personaMap['女性模特'];
    var sceneEn = sceneMap[opts.occasion] || sceneMap['日常上課/通勤'];

    return (
      personaEn +
      ', wearing ' +
      opts.garmentEn +
      ', ' +
      opts.matchEn +
      ', ' +
      opts.shoesEn +
      ', holding ' +
      opts.bagEn +
      ', ' +
      sceneEn +
      ', full head-to-toe framing, wide shot 35mm lens, sharp editorial lookbook photography.'
    );
  }

  function buildCleanFlatLayPrompt(opts) {
    return (
      'Overhead top-down fashion flatlay photo on one clean light oak wood floor showing one complete outfit: one ' +
      opts.garmentEn +
      ' on top, one ' +
      opts.flatBottomEn +
      ' below, one pair of ' +
      opts.shoesEn +
      ' on the side, and one ' +
      opts.bagEn +
      '. Neatly arranged minimalist Uniqlo lookbook flatlay, even bright daylight, sharp studio photo.'
    );
  }

  // ---------- Upgraded Color-Theory + Dual-View Stylist Engine (Zero-Key Guaranteed) ----------
  function buildSmartLocalOutfits(params) {
    var colors =
      params.colors && params.colors.length
        ? params.colors
        : inferColorFromText(params.garmentDesc);
    var mainColor = colors[0];
    var secColor = colors[1] || null;
    var garmentType = params.garmentType;
    var garmentPattern = params.garmentPattern;
    var garmentDesc = (params.garmentDesc || '').trim();
    var occasion = params.occasion;
    var weather = params.weather;
    var style = params.style;
    var extra = (params.extraNotes || '').trim();

    var noSkirt = /不想穿裙|不要裙|不穿裙|褲/.test(extra);
    var wantWhiteSneakers = /白鞋|白色球鞋|小白鞋|球鞋|運動鞋/.test(extra);
    var wantSlim = /顯瘦|修身|拉長比例/.test(extra);
    var wantWalk = /走路|舒適|好走|久站/.test(extra);

    var isBottom = /褲|裙/.test(garmentType);
    var isOuter = /外套|大衣|風衣/.test(garmentType);
    var isDress = /洋裝/.test(garmentType);
    var isWinter = /冬天/.test(weather);
    var isSummer = /夏天/.test(weather);

    var garmentZh = buildGarmentZhName(garmentType, garmentPattern, garmentDesc, colors);
    var garmentEn = buildGarmentEnglishSpec(garmentType, garmentPattern, garmentDesc, colors);

    // Anchor color: if striped with dark navy/black as secondary, use it to harmonize bottoms!
    var anchorColor =
      secColor && (secColor.brightness === '深色調' || secColor.family === 'blue')
        ? secColor
        : mainColor;
    var hasNavyOrBlue =
      mainColor.family === 'blue' || (secColor && secColor.family === 'blue');

    var colorSummary = secColor
      ? mainColor.zh + '（' + mainColor.hex + '）與 ' + secColor.zh + '（' + secColor.hex + '）'
      : mainColor.zh + '（' + mainColor.hex + '）';

    var itemAnalysis =
      '視覺分析偵測到這件「' +
      garmentZh +
      '」的主副色票為 ' +
      colorSummary +
      '，呈現' +
      (garmentPattern !== '素色簡約' ? '鮮明俐落的「' + garmentPattern + '」視覺節奏' : '純淨高級的素色面料質感') +
      '。搭配策略以「呼應單品原有色系、下身保持素面不搶戲」為核心，完美適配「' +
      occasion +
      ' × ' +
      style +
      '」。';

    // Build 3 truly cohesive, visually distinct outfits
    var sets = [
      // LOOK 01: Clean Signature Look (Echoes secondary/navy/charcoal color cleanly!)
      {
        set_label: 'LOOK 01',
        set_title: '質感首選',
        matchZh: isBottom
          ? '上身搭配挺版象牙白落肩襯衫' + (isWinter ? '，外罩深海軍藍毛呢短大衣' : '') + '，將前襬微紮拉高腰線。'
          : isOuter
          ? '內搭純白重磅棉質打底衫，下身搭配高腰深藏青垂墜西裝寬褲，敞開外套打造俐落直線條。'
          : isDress
          ? '外搭炭灰短版俐落西裝外套，以細版黑色皮革腰帶收出高腰比例。'
          : (isWinter ? '外搭深藏青／霧黑長版挺闊羊毛大衣，' : '') +
            '下身選擇高腰' +
            (hasNavyOrBlue ? '深海軍藍' : '深炭灰') +
            '垂墜打褶西裝寬褲，呼應單品深色收邊並大幅拉長腿部線條。',
        matchEn: isBottom
          ? 'crisp ivory button shirt' + (isWinter ? ' layered under a deep navy wool coat' : '')
          : (isWinter ? 'an open tailored deep navy wool coat, ' : '') +
            'high-waisted ' +
            (hasNavyOrBlue ? 'deep navy blue' : 'charcoal grey') +
            ' tailored wide-leg trousers',
        flatBottomEn: isBottom
          ? 'crisp ivory button shirt'
          : 'high-waisted ' +
            (hasNavyOrBlue ? 'deep navy blue' : 'charcoal grey') +
            ' tailored wide-leg trousers',
        shoesZh: wantWhiteSneakers
          ? '極簡純白皮革小白鞋配米白中筒襪，清爽提亮下半身比例。'
          : occasion === '正式面試/簡報'
          ? '霧面黑微方頭低跟真皮樂福鞋，展現俐落專業氣場。'
          : '霧面黑微方頭真皮樂福鞋搭配象牙白羅紋中筒襪，打造標準韓系質感學院風。',
        shoesEn: wantWhiteSneakers
          ? 'clean minimalist white leather sneakers'
          : 'classic matte black leather loafers with white socks',
        accZh: '黑色極簡挺版皮革肩背托特包（可放筆電課本）、霧銀細框眼鏡與簡約小耳環。',
        bagEn: 'a structured matte black minimalist leather tote bag',
        logic:
          '運用「色系呼應法則」：下身與外搭直接延續單品中的' +
          anchorColor.zh +
          '色調，讓全身色塊控制在 2～3 色內，視覺乾淨顯高級。' +
          (wantSlim ? '高腰寬褲搭配垂直垂墜感可顯著拉長下身比例達到顯瘦效果。' : '') +
          '非常適合「' +
          occasion +
          '」的' +
          weather +
          '實穿需求。',
        tips:
          '可將上衣前襬微塞入褲頭 2～3 公分（或內搭白T露出一點下襬白邊），並微微捲起袖口露出手腕線條，整體比例立刻更顯俐落！',
      },

      // LOOK 02: Bright Cream / Earth Contrast Look (Soft Editorial Magazine Vibe)
      {
        set_label: 'LOOK 02',
        set_title: '暖調層次',
        matchZh: isBottom
          ? '上身內搭白色圓領打底衣，外搭暖焦糖駝色毛呢西裝外套，呈現溫潤秋冬雜誌層次。'
          : (isWinter ? '外搭暖駝色翻領毛呢大衣並繫上燕麥色圍巾，' : '') +
            '下身搭配高腰奶油米白色直筒寬褲' +
            (!noSkirt && !isSummer ? '（或深棕挺版A字長裙）' : '') +
            '，上下呼應淺米色基調，提亮整體氣色。',
        matchEn: isBottom
          ? 'white inner tee under a warm camel wool blazer'
          : (isWinter ? 'a warm camel tailored wool coat, ' : '') +
            'high-waisted cream ivory straight-leg trousers',
        flatBottomEn: isBottom
          ? 'warm camel tailored wool blazer'
          : 'high-waisted cream ivory straight-leg trousers',
        shoesZh: wantWhiteSneakers
          ? '奶油白拼淺卡其麂皮復古德訓鞋，溫柔百搭且適合長時間行走。'
          : '焦糖棕色麂皮樂福鞋或短靴，為淺色下身穩住視覺重心。',
        shoesEn: wantWhiteSneakers
          ? 'cream suede retro trainer sneakers'
          : 'warm caramel brown suede loafers',
        accZh: '深咖啡色極簡半月形皮革肩背包、細版金色鎖骨鍊與復古皮帶手錶。',
        bagEn: 'a warm dark brown leather crescent shoulder bag',
        logic:
          '以「奶油米 × 焦糖駝 × ' +
          anchorColor.zh +
          '」營造韓系雜誌最受歡迎的柔霧暖調層次，比全深色冬季穿搭更明亮出片，同時維持低飽和不浮誇的' +
          style +
          '氣質。',
        tips:
          '內搭一件純白圓領棉T讓領口微微露出 1 公分白邊，能讓單品與臉部之間多一道提亮過渡層，拍照特別顯氣色！',
      },

      // LOOK 03: Effortless Denim Casual Look (Relaxed Campus & Street-snap)
      {
        set_label: 'LOOK 03',
        set_title: '丹寧休閒',
        matchZh: isBottom
          ? '上身搭配寬鬆純白重磅大學T或棉質衛衣，輕鬆穿出毫不費力的青春感。'
          : (isWinter ? '外搭霧灰寬鬆飛行夾克或短版羽絨外套，' : '') +
            '下身搭配復古水洗中藍高腰直筒牛仔褲，用經典丹寧面料襯托單品細節，耐看又減齡。',
        matchEn: isBottom
          ? 'relaxed heavyweight white cotton crewneck sweatshirt'
          : (isWinter ? 'a charcoal grey relaxed cropped wool jacket, ' : '') +
            'vintage medium-wash high-waisted straight blue denim jeans',
        flatBottomEn: isBottom
          ? 'relaxed white cotton sweatshirt'
          : 'vintage medium-wash straight blue denim jeans',
        shoesZh:
          wantWhiteSneakers || wantWalk || occasion === '戶外踏青/旅遊'
            ? '純白復古低筒皮革球鞋，兼顧長時間步行舒適度與清爽街頭感。'
            : '米白帆布鞋或灰色復古慢跑球鞋，營造隨性大學生日常氛圍。',
        shoesEn: 'clean white retro low-top sneakers',
        accZh: '米白帆布拼接皮革托特包、深藍極簡棒球帽與簡約銀戒。',
        bagEn: 'a minimalist cream canvas tote bag with leather straps',
        logic:
          '經典水洗丹寧藍與' +
          mainColor.zh +
          '天生契合，能在「' +
          occasion +
          '」中降低正式拘束感，展現自然率性的' +
          style +
          '日常魅力，且活動度極高。',
        tips:
          '直筒牛仔褲褲腳可自然微蓋鞋面 1～2 公分，搭配厚底小白鞋即可無痛拉長腿部比例；背上帆布大托特包就能俐落出門！',
      },
    ];

    var looks = sets.map(function (s) {
      return {
        set_label: s.set_label,
        set_title: s.set_title,
        item_analysis: itemAnalysis,
        outfit_items: {
          top_or_bottom: s.matchZh,
          shoes: s.shoesZh,
          accessories: s.accZh,
        },
        color_and_occasion_logic: s.logic,
        styling_tips: s.tips,
        model_image_prompt: buildModelLookbookPrompt({
          modelPersona: params.modelPersona,
          occasion: occasion,
          style: style,
          garmentEn: garmentEn,
          matchEn: s.matchEn,
          shoesEn: s.shoesEn,
          bagEn: s.bagEn,
        }),
        flatlay_image_prompt: buildCleanFlatLayPrompt({
          garmentEn: garmentEn,
          flatBottomEn: s.flatBottomEn,
          shoesEn: s.shoesEn,
          bagEn: s.bagEn,
        }),
      };
    });

    return {
      item_analysis: itemAnalysis,
      looks: looks,
    };
  }

  // ---------- Free Vision Analysis (Pollinations OpenAI-compatible Vision, Zero-Key) ----------
  async function callPollinationsFreeVisionAI(params) {
    var colorText = params.colors
      .map(function (c) {
        return c.zh + ' (' + c.hex + ')';
      })
      .join('、');

    var instruction = [
      '你是專業時尚雜誌造型師。請仔細觀察這件單品（類型：' +
        params.garmentType +
        '、花色：' +
        params.garmentPattern +
        '、抽取色票：' +
        colorText +
        (params.garmentDesc ? '、補充：' + params.garmentDesc : '') +
        '），根據以下條件規劃 3 套穿搭（LOOK 01 質感首選、LOOK 02 暖調層次、LOOK 03 丹寧休閒）：',
      '- 實穿模特：' + params.modelPersona,
      '- 出席場合：' + params.occasion,
      '- 天氣與季節：' + params.weather,
      '- 期望風格：' + params.style,
      '- 額外需求：' + (params.extraNotes || '無特別限制'),
      '',
      '請只回傳純 JSON：',
      '{',
      '  "item_analysis": "繁體中文精準描述這件單品的領口、袖口、條紋/花色、主副色系與版型（60-110字）",',
      '  "looks": [',
      '    {',
      '      "set_label": "LOOK 01",',
      '      "set_title": "質感首選",',
      '      "outfit_items": { "top_or_bottom": "...", "shoes": "...", "accessories": "..." },',
      '      "color_and_occasion_logic": "繁體中文配色邏輯與場合適配原因",',
      '      "styling_tips": "繁體中文穿法小技巧（如紮衣襬、捲袖、內搭露邊等）",',
      '      "model_image_prompt": "Full-body fashion editorial photograph of a stylish young East Asian model wearing [EXACT uploaded garment color/pattern/cut], paired with [matching bottom, shoes, bag], natural daylight, single full-body frame, 85mm lens, photorealistic, no split screen, no text.",',
      '      "flatlay_image_prompt": "Single unified overhead 90-degree flat-lay product photograph of 4 neatly arranged empty clothes on ONE continuous warm oak wood floor: [EXACT uploaded garment], [matching bottom], [1 pair shoes], [1 bag], clean MUJI Uniqlo style, no split screen, no dividing line, no people, no text."',
      '    }',
      '  ]',
      '}',
      'looks 必須正好包含 3 套方案，且 model_image_prompt 與 flatlay_image_prompt 都必須精準還原照片中這件單品的顏色、條紋／花色與領口版型！',
    ].join('\n');

    var userContent = [{ type: 'text', text: instruction }];
    if (params.imageDataUrl) {
      userContent.push({
        type: 'image_url',
        image_url: { url: params.imageDataUrl },
      });
    }

    var controller = new AbortController();
    var timer = setTimeout(function () {
      controller.abort();
    }, 15000);

    try {
      var res = await fetch('https://text.pollinations.ai/openai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model: 'openai',
          temperature: 0.65,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content:
                'You are an editorial fashion stylist. Reply ONLY with valid JSON. Traditional Chinese (Taiwan) for Chinese fields, crisp high-aesthetic fashion photography English for prompts.',
            },
            { role: 'user', content: userContent },
          ],
        }),
      });
      clearTimeout(timer);

      if (!res.ok) throw new Error('HTTP ' + res.status);
      var data = await res.json();
      var text =
        data &&
        data.choices &&
        data.choices[0] &&
        data.choices[0].message &&
        data.choices[0].message.content;
      if (!text) throw new Error('Empty vision response');

      var parsed = parseJsonLoose(text);
      if (!parsed || !Array.isArray(parsed.looks) || parsed.looks.length < 2) {
        throw new Error('Incomplete looks');
      }

      return {
        parsed: normalizeParsedResult(parsed),
        modelUsed: 'Pollinations Vision AI + Canvas 紋理分析 (免金鑰)',
      };
    } catch (err) {
      clearTimeout(timer);
      throw err;
    }
  }

  // ---------- Optional Google Gemini REST API (Text Analysis + Nano Banana 2.1 Reference Image Gen) ----------
  async function callGeminiAnalysisAPI(params) {
    var inputBlocks = [
      {
        type: 'text',
        text: [
          '你是台灣時尚雜誌主編與專業造型師。請仔細觀察我上傳的這件單品照片（若無照片請依文字），辨識精準顏色、條紋/花色、領口剪裁與材質，規劃 3 套不同風格層次的穿搭（LOOK 01 質感首選、LOOK 02 暖調層次、LOOK 03 丹寧休閒）：',
          '- 單品類型與補充：' +
            params.garmentType +
            ' / ' +
            params.garmentPattern +
            (params.garmentDesc ? ' / ' + params.garmentDesc : ''),
          '- 實穿模特：' + params.modelPersona,
          '- 出席場合：' + params.occasion,
          '- 天氣與季節：' + params.weather,
          '- 期望風格：' + params.style,
          '- 額外需求：' + (params.extraNotes || '無特別限制'),
          '',
          '請嚴格依照 JSON Schema 回傳。每套方案需同時提供兩組**精簡有力（約 35-45 個英文單字以內）**且**服裝完全一致**的英文生圖提示詞。特別注意：如果上傳單品有條紋、格紋或雙色滾邊，必須在英文提示詞裡**反覆強調花色細節**（例如寫 "bold horizontal Breton striped sweater with alternating cream white and dark navy blue horizontal stripes and navy cuffs"，絕不可只寫單一顏色以免文生圖模型漏畫條紋！）：',
          '1) model_image_prompt：必須是**遠景全身照（頭到鞋子與地面皆完整入鏡，不可截膝或半身）**，以 "Wide full-length fashion street photo of a stylish young [woman/man] standing far back showing entire body from head to shoes on pavement, wearing a [極度具體強調花色/條紋/雙色與版型的主角單品], paired with [搭配下身], [鞋款], carrying [包包], bright minimalist daylight, 35mm wide lens editorial photography." 格式撰寫。',
          '2) flatlay_image_prompt：必須與 model_image_prompt 使用**完全相同**的主角單品（含完整條紋/花色強調）、下身、鞋款與包包英文描述！以 "Overhead top-down fashion flatlay photo on one clean light oak wood floor: one [同上完整主角單品], one [同上下身], one pair of [同上鞋款], one [同上包包]. Minimalist Uniqlo catalog flatlay, bright even daylight, sharp photo." 格式撰寫。',
        ].join('\n'),
      },
    ];

    if (params.imageBase64 && params.imageMimeType) {
      inputBlocks.push({
        type: 'image',
        data: params.imageBase64,
        mime_type: params.imageMimeType,
      });
    }

    var schema = {
      type: 'object',
      properties: {
        item_analysis: { type: 'string' },
        looks: {
          type: 'array',
          minItems: 3,
          maxItems: 3,
          items: {
            type: 'object',
            properties: {
              set_label: { type: 'string' },
              set_title: { type: 'string' },
              outfit_items: {
                type: 'object',
                properties: {
                  top_or_bottom: { type: 'string' },
                  shoes: { type: 'string' },
                  accessories: { type: 'string' },
                },
                required: ['top_or_bottom', 'shoes', 'accessories'],
              },
              color_and_occasion_logic: { type: 'string' },
              styling_tips: { type: 'string' },
              model_image_prompt: { type: 'string' },
              flatlay_image_prompt: { type: 'string' },
            },
            required: [
              'set_label',
              'set_title',
              'outfit_items',
              'color_and_occasion_logic',
              'styling_tips',
              'model_image_prompt',
              'flatlay_image_prompt',
            ],
          },
        },
      },
      required: ['item_analysis', 'looks'],
    };

    var primaryModel = state.geminiModel || DEFAULT_GEMINI_MODEL;
    var modelsToTry =
      primaryModel === 'gemini-3.5-flash-lite'
        ? ['gemini-3.5-flash-lite', 'gemini-4-hydrogen']
        : [primaryModel, 'gemini-3.5-flash-lite'];

    var lastErr = null;
    for (var mIdx = 0; mIdx < modelsToTry.length; mIdx++) {
      var tryModel = modelsToTry[mIdx];
      var res = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/interactions?key=' +
          encodeURIComponent(state.apiKey.trim()),
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: tryModel,
            input: inputBlocks,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: schema,
            },
            store: false,
          }),
        }
      );

      if (res.ok) {
        var json = await res.json();
        var outputText = extractInteractionText(json);
        var parsed = parseJsonLoose(outputText);
        return {
          parsed: normalizeParsedResult(parsed),
          modelUsed: 'Google ' + tryModel,
        };
      }

      var errTxt = await res.text();
      if (res.status === 503 && mIdx < modelsToTry.length - 1) {
        // Server overloaded on primary model — automatically fall back to fast model!
        lastErr = new Error('HTTP 503');
        continue;
      }
      if (res.status === 401 || errTxt.indexOf('API_KEY_INVALID') !== -1) {
        throw new Error('Gemini API Key 無效，請檢查設定或點「測試連線」確認金鑰。');
      }
      if (res.status === 429) {
        throw new Error('Gemini API 配額已達上限（429），請稍候再試或切換回免金鑰模式。');
      }
      if (res.status === 503) {
        throw new Error('Google 伺服器目前尖峰時段較忙碌（HTTP 503），請稍等 10 秒再按一次生成！');
      }
      throw new Error('Gemini API 請求失敗（HTTP ' + res.status + '）：' + errTxt.slice(0, 140));
    }

    throw lastErr || new Error('Gemini API 暫時無法連線，請稍後再試。');
  }

  /**
   * Generates a reference-guided high-fidelity fashion photo (Model Wearing OR Flat-lay)
   * using Gemini Nano Banana 2.1.
   * For Flat-lay, passes BOTH the original garment AND the generated Model Lookbook image
   * so the flat-lay contains the EXACT SAME outfit worn by the model!
   */
  async function generateGeminiNanoBananaImage(
    prompt,
    viewType,
    sourceBase64,
    sourceMime,
    modelDataUrl
  ) {
    var inputBlocks = [];
    var modelRef = parseDataUrl(modelDataUrl);

    if (viewType === 'flatlay' && modelRef) {
      inputBlocks.push({
        type: 'text',
        text:
          'Generate ONE clean overhead 90-degree flat-lay product photograph on a single seamless warm light oak wood surface showing the EXACT SAME complete outfit worn by the model in the reference photo. Keep every garment identical (same colors, stripes/pattern, neckline, pants/skirt, coat if worn, shoes, and bag from the model photo' +
          (sourceBase64 ? ' and original garment reference' : '') +
          '), neatly laid out flat side by side with crisp spacing. Clean minimalist Uniqlo/MUJI studio lookbook flat-lay, bright even natural light, empty clothes only, no person, no hands, no split screen, no dividing line, no text.\nDetails: ' +
          prompt,
      });
      if (sourceBase64 && sourceMime) {
        inputBlocks.push({
          type: 'image',
          data: sourceBase64,
          mime_type: sourceMime,
        });
      }
      inputBlocks.push({
        type: 'image',
        data: modelRef.base64,
        mime_type: modelRef.mimeType,
      });
    } else {
      var refDirective =
        viewType === 'model'
          ? 'Dress the model below in the EXACT garment shown in the reference image (faithfully preserve its exact colors, stripes/pattern, neckline, cuffs, and knit/fabric texture — do NOT change the garment style):\n'
          : 'Arrange the EXACT garment shown in the reference image (faithfully preserve its exact colors, stripes/pattern, neckline, cuffs, and fabric texture) cleanly laid flat in ONE single-frame overhead flat-lay photograph on warm light oak wood:\n';

      inputBlocks.push({
        type: 'text',
        text: (sourceBase64 ? refDirective : '') + prompt,
      });
      if (sourceBase64 && sourceMime) {
        inputBlocks.push({
          type: 'image',
          data: sourceBase64,
          mime_type: sourceMime,
        });
      }
    }

    var imageModels = ['gemini-nano-banana-2.1', 'gemini-3.1-flash-lite-image'];
    for (var imIdx = 0; imIdx < imageModels.length; imIdx++) {
      var imgModel = imageModels[imIdx];
      var res = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/interactions?key=' +
          encodeURIComponent(state.apiKey.trim()),
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: imgModel,
            input: inputBlocks,
            response_format: [{ type: 'image' }],
            store: false,
          }),
        }
      );

      if (res.ok) {
        var data = await res.json();
        var imgObj = extractInteractionImage(data);
        if (!imgObj || !imgObj.data) {
          throw new Error('模型未回傳圖片內容，請再試一次。');
        }
        return 'data:' + (imgObj.mime_type || 'image/png') + ';base64,' + imgObj.data;
      }

      var rawErr = await res.text();
      if (res.status === 503 && imIdx < imageModels.length - 1) {
        continue;
      }
      if (res.status === 401 || rawErr.indexOf('API_KEY_INVALID') !== -1) {
        throw new Error('API Key 無效（401），請確認金鑰是否正確。');
      }
      if (res.status === 429) {
        throw new Error('Gemini 生圖配額已達上限（429），可稍候重試或點擊下方改用免費 Flux。');
      }
      if (res.status === 503) {
        throw new Error('Google 生圖伺服器尖峰忙碌中（503），請稍等幾秒再點「重新載入」。');
      }
      if (res.status === 403 || res.status === 400) {
        throw new Error('此金鑰目前無權限或帳戶未開啟 Nano Banana 生圖配額（HTTP ' + res.status + '），可點擊下方改用免費 Flux。');
      }
      throw new Error('Nano Banana 生圖失敗（HTTP ' + res.status + '）');
    }
    throw new Error('Gemini 生圖伺服器忙碌中，請稍後重試。');
  }

  function parseDataUrl(url) {
    if (!url || typeof url !== 'string' || url.indexOf('data:image/') !== 0) return null;
    var parts = url.split(',');
    if (parts.length < 2) return null;
    var match = parts[0].match(/^data:(image\/[a-zA-Z0-9.+-]+);base64$/);
    if (!match) return null;
    return { mimeType: match[1], base64: parts[1] };
  }

  async function testGeminiConnection() {
    var key = el.apiKeyInput.value.trim();
    var model = el.geminiModelSelect.value || DEFAULT_GEMINI_MODEL;
    if (!key) {
      el.apiTestStatus.style.color = '#b91c1c';
      el.apiTestStatus.textContent = '請先貼上 Google Gemini API Key 再測試連線。';
      return;
    }

    el.testApiKeyBtn.disabled = true;
    el.testApiKeyBtn.textContent = '測試中...';
    el.apiTestStatus.style.color = '#6e655d';
    el.apiTestStatus.textContent = '正在連線驗證 Google Gemini API...';

    try {
      var res = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/interactions?key=' +
          encodeURIComponent(key),
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: model,
            input: 'Reply with OK',
            store: false,
          }),
        }
      );
      if (!res.ok) {
        var t = await res.text();
        if (res.status === 503) {
          el.apiTestStatus.style.color = '#b45309';
          el.apiTestStatus.textContent =
            '⚠️ 你的金鑰是有效的！只是 ' +
            model +
            ' 目前尖峰時段伺服器忙碌（HTTP 503），建議改選「gemini-3.5-flash-lite」再試，或直接儲存（程式遇 503 會自動切換備援模型）。';
          return;
        }
        throw new Error('HTTP ' + res.status + ' ' + t.slice(0, 100));
      }
      el.apiTestStatus.style.color = '#047857';
      el.apiTestStatus.textContent = '✅ 連線成功！模型 ' + model + ' 可正常使用，請記得按「儲存設定」。';
    } catch (err) {
      el.apiTestStatus.style.color = '#b91c1c';
      el.apiTestStatus.textContent = '❌ 連線失敗：' + (err && err.message ? err.message : '請檢查金鑰或網路');
    } finally {
      el.testApiKeyBtn.disabled = false;
      el.testApiKeyBtn.textContent = '測試連線';
    }
  }

  function extractInteractionText(interaction) {
    if (interaction && typeof interaction.output_text === 'string' && interaction.output_text) {
      return interaction.output_text;
    }
    var steps = (interaction && interaction.steps) || [];
    for (var i = steps.length - 1; i >= 0; i--) {
      if (steps[i].type === 'model_output' && Array.isArray(steps[i].content)) {
        var chunks = steps[i].content
          .filter(function (c) {
            return c.type === 'text' && c.text;
          })
          .map(function (c) {
            return c.text;
          });
        if (chunks.length) return chunks.join('');
      }
    }
    var outputs = (interaction && interaction.outputs) || [];
    for (var k = outputs.length - 1; k >= 0; k--) {
      if (outputs[k].type === 'text' && outputs[k].text) {
        return outputs[k].text;
      }
    }
    throw new Error('未收到模型文字內容');
  }

  function extractInteractionImage(interaction) {
    if (interaction && interaction.output_image && interaction.output_image.data) {
      return interaction.output_image;
    }
    var steps = (interaction && interaction.steps) || [];
    for (var i = steps.length - 1; i >= 0; i--) {
      if (steps[i].type === 'model_output' && Array.isArray(steps[i].content)) {
        for (var j = steps[i].content.length - 1; j >= 0; j--) {
          var part = steps[i].content[j];
          if (part.type === 'image' && part.data) {
            return part;
          }
        }
      }
    }
    var outputs = (interaction && interaction.outputs) || [];
    for (var k = outputs.length - 1; k >= 0; k--) {
      if (outputs[k].type === 'image' && outputs[k].data) {
        return outputs[k];
      }
    }
    return null;
  }

  function normalizeParsedResult(parsed) {
    var looks = (parsed.looks || []).slice(0, 3).map(function (lk, idx) {
      var fallbackPrompt = lk.image_prompt || '';
      return {
        set_label: lk.set_label || 'LOOK 0' + (idx + 1),
        set_title: lk.set_title || ['質感首選', '暖調層次', '丹寧休閒'][idx],
        item_analysis: lk.item_analysis || parsed.item_analysis,
        outfit_items: {
          top_or_bottom: (lk.outfit_items && lk.outfit_items.top_or_bottom) || '',
          shoes: (lk.outfit_items && lk.outfit_items.shoes) || '',
          accessories: (lk.outfit_items && lk.outfit_items.accessories) || '',
        },
        color_and_occasion_logic: lk.color_and_occasion_logic || '',
        styling_tips:
          lk.styling_tips ||
          '將上衣前襬微紮入褲頭並微捲袖口，可立即提升整體視覺比例與精緻度。',
        model_image_prompt: lk.model_image_prompt || fallbackPrompt,
        flatlay_image_prompt: lk.flatlay_image_prompt || fallbackPrompt,
      };
    });
    return {
      item_analysis: parsed.item_analysis || (looks[0] && looks[0].item_analysis) || '',
      looks: looks,
    };
  }

  function parseJsonLoose(raw) {
    var str = (raw || '').trim();
    try {
      return JSON.parse(str);
    } catch (e) {
      var cleaned = str
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      var start = cleaned.indexOf('{');
      var end = cleaned.lastIndexOf('}');
      if (start !== -1 && end !== -1) cleaned = cleaned.slice(start, end + 1);
      return JSON.parse(cleaned);
    }
  }

  // ---------- Main Generation Orchestrator ----------
  async function handleGenerate() {
    hideFormError();
    clearFlatlayTimer();

    var garmentType = el.garmentType.value;
    var garmentPattern = el.garmentPattern.value;
    var garmentDesc = el.garmentDesc.value.trim();
    var modelPersona = el.modelPersona.value;
    var occasion = el.occasionSelect.value;
    var weather = el.weatherSelect.value;
    var style = el.styleSelect.value;
    var extraNotes = el.extraNotes.value.trim();

    var colors =
      state.uploadedImage && state.uploadedImage.colors
        ? state.uploadedImage.colors
        : inferColorFromText(garmentDesc);

    var params = {
      garmentType: garmentType,
      garmentPattern: garmentPattern,
      garmentDesc: garmentDesc,
      modelPersona: modelPersona,
      occasion: occasion,
      weather: weather,
      style: style,
      extraNotes: extraNotes,
      colors: colors,
      imageBase64: state.uploadedImage ? state.uploadedImage.base64 : null,
      imageMimeType: state.uploadedImage ? state.uploadedImage.mimeType : null,
      imageDataUrl: state.uploadedImage ? state.uploadedImage.dataUrl : null,
    };

    setGeneratingUI(true, 1);

    try {
      var resultBundle;
      if (state.apiKey.trim()) {
        resultBundle = await callGeminiAnalysisAPI(params);
      } else {
        try {
          resultBundle = await callPollinationsFreeVisionAI(params);
        } catch (err) {
          resultBundle = {
            parsed: buildSmartLocalOutfits(params),
            modelUsed: 'Canvas 雙色紋理分析 + 色彩學造型引擎 (免金鑰)',
          };
        }
      }

      setGeneratingUI(true, 2);

      var useNanoBanana = isUsingGeminiImageEngine();
      var baseSeed = Math.floor(Math.random() * 800000) + 100000;

      var looks = resultBundle.parsed.looks.map(function (lk, idx) {
        return {
          set_label: lk.set_label,
          set_title: lk.set_title,
          item_analysis: lk.item_analysis || resultBundle.parsed.item_analysis,
          outfit_items: lk.outfit_items,
          color_and_occasion_logic: lk.color_and_occasion_logic,
          styling_tips: lk.styling_tips,
          model_image_prompt: lk.model_image_prompt,
          flatlay_image_prompt: lk.flatlay_image_prompt,
          modelSeed: baseSeed + idx * 19,
          flatlaySeed: baseSeed + 5000 + idx * 23,
          modelImageUrl: useNanoBanana
            ? ''
            : idx === 0
            ? buildPollinationsUrl(lk.model_image_prompt, 608, 1024, baseSeed + idx * 19)
            : '',
          flatlayImageUrl: '',
          flatlayBoardUrl: '',
          flatlayRequested: false,
        };
      });

      var record = {
        id: 'look_' + Date.now(),
        createdAt: new Date().toISOString(),
        isDemo: false,
        garmentType: garmentType,
        garmentPattern: garmentPattern,
        garmentDesc: garmentDesc,
        modelPersona: modelPersona,
        occasion: occasion,
        weather: weather,
        style: style,
        extraNotes: extraNotes,
        colors: colors,
        sourceThumb: state.uploadedImage ? state.uploadedImage.thumbDataUrl : null,
        sourcePreviewUrl: state.uploadedImage ? state.uploadedImage.dataUrl : null,
        sourceBase64: useNanoBanana && state.uploadedImage ? state.uploadedImage.base64 : null,
        sourceMimeType: useNanoBanana && state.uploadedImage ? state.uploadedImage.mimeType : null,
        modelUsed: resultBundle.modelUsed,
        imageEngineUsed: useNanoBanana
          ? 'Gemini Nano Banana 2.1 (原衣串聯)'
          : 'Flux 全身實穿 × 原衣平鋪穿搭板',
        item_analysis: resultBundle.parsed.item_analysis,
        looks: looks,
        rawJson: JSON.stringify(resultBundle.parsed, null, 2),
      };

      state.activeRecord = record;
      state.activeLookIndex = 0;
      state.history = [record].concat(state.history).slice(0, MAX_HISTORY);
      saveHistory();

      renderActiveResult();
      renderHistory();

      if (useNanoBanana) {
        triggerGeminiDualImages(record, 0);
      } else {
        markPollinationsUsed();
        // Immediately compose crisp 100%-exact-garment editorial flat-lay board (zero wait, zero rate limit!)
        buildAndAssignFlatlayBoard(record, 0);
      }
    } catch (err) {
      showFormError(err && err.message ? err.message : '生成失敗，請稍後再試。');
    } finally {
      setGeneratingUI(false, 0);
    }
  }

  // ---------- Gemini Nano Banana 2.1 Chained Dual Image Generation (Model -> Exact Matching Flat-lay!) ----------
  async function triggerGeminiDualImages(record, lookIndex) {
    var look = record && record.looks && record.looks[lookIndex];
    if (!look) return;

    clearFlatlayTimer();
    look.flatlayRequested = true;

    // Show helpful chained-generation status on the flat-lay pane while Model photo generates first
    if (state.activeRecord === record && state.activeLookIndex === lookIndex) {
      showFlatlayState('standby');
      el.flatlayStandbyTitle.textContent = '等待左側模特實穿圖完成（免等 45 秒）';
      el.flatlayStandbySub.textContent =
        'Gemini Nano Banana 2.1 會在左側實穿圖完成後，直接參照模特身上那套衣服生成 100% 一致的平鋪穿搭圖！';
    }

    // Step 1: Generate Model Lookbook using uploaded garment reference
    await loadGeminiSingleImage(record, lookIndex, 'model');

    // Step 2: Immediately generate Flat-lay referencing BOTH uploaded garment AND the generated Model Lookbook!
    await loadGeminiSingleImage(record, lookIndex, 'flatlay');
  }

  async function loadGeminiSingleImage(record, lookIndex, viewType) {
    var look = record.looks[lookIndex];
    if (!look) return;

    if (viewType === 'model') {
      look.modelError = '';
      if (state.activeRecord === record && state.activeLookIndex === lookIndex) {
        showModelState('loading');
      }
    } else {
      look.flatlayError = '';
      look.flatlayRequested = true;
      if (state.activeRecord === record && state.activeLookIndex === lookIndex) {
        showFlatlayState('loading');
      }
    }

    try {
      var prompt = viewType === 'model' ? look.model_image_prompt : look.flatlay_image_prompt;
      var modelRefUrl = viewType === 'flatlay' ? look.modelImageUrl : null;
      var dataUrl = await generateGeminiNanoBananaImage(
        prompt,
        viewType,
        record.sourceBase64,
        record.sourceMimeType,
        modelRefUrl
      );
      if (viewType === 'model') {
        look.modelImageUrl = dataUrl;
      } else {
        look.flatlayImageUrl = dataUrl;
      }
      if (state.activeRecord === record && state.activeLookIndex === lookIndex) {
        renderVisualPanesOnly();
      }
    } catch (err) {
      var errMsg = err && err.message ? err.message : 'Gemini 生圖失敗，請稍後重試。';
      if (viewType === 'model') {
        look.modelError = errMsg;
        if (state.activeRecord === record && state.activeLookIndex === lookIndex) {
          el.modelErrorDetail.textContent = errMsg;
          el.fallbackModelBtn.classList.remove('hidden');
          showModelState('error');
        }
      } else {
        look.flatlayError = errMsg;
        if (state.activeRecord === record && state.activeLookIndex === lookIndex) {
          el.flatlayErrorDetail.textContent = errMsg;
          el.fallbackFlatlayBtn.classList.remove('hidden');
          showFlatlayState('error');
        }
      }
    }
  }

  function fallbackToPollinationsView(viewType) {
    var rec = state.activeRecord;
    if (!rec) return;
    var look = rec.looks[state.activeLookIndex];
    if (!look) return;
    if (viewType === 'flatlay') {
      clearFlatlayTimer();
      look.flatlayError = '';
      look.flatlayImageUrl = '';
      el.fallbackFlatlayBtn.classList.add('hidden');
      buildAndAssignFlatlayBoard(rec, state.activeLookIndex);
      return;
    }
    var nextSeed = Math.floor(Math.random() * 900000) + 100000;
    look.modelError = '';
    look.modelSeed = nextSeed;
    look.modelImageUrl = buildPollinationsUrl(look.model_image_prompt, 608, 1024, nextSeed);
    el.fallbackModelBtn.classList.add('hidden');
    markPollinationsUsed();
    saveHistory();
    renderVisualPanesOnly();
  }

  // ---------- Pollinations Cooldown Guard (Prevents accidental 45s Bee resets!) ----------
  function markPollinationsUsed() {
    state.lastPollinationsTriggerTs = Date.now();
    safeStorageSet(STORAGE_KEYS.LAST_POLLINATIONS_TS, String(state.lastPollinationsTriggerTs));
    startCooldownUiTicker();
  }

  function getPollinationsRemainingSec() {
    if (!state.lastPollinationsTriggerTs) return 0;
    var elapsed = Math.floor((Date.now() - state.lastPollinationsTriggerTs) / 1000);
    return Math.max(0, POLLINATIONS_COOLDOWN_SEC - elapsed);
  }

  function startCooldownUiTicker() {
    if (state.cooldownUiTimer) clearInterval(state.cooldownUiTimer);
    updateCooldownButtons();
    state.cooldownUiTimer = setInterval(function () {
      var remain = updateCooldownButtons();
      if (remain <= 0) {
        clearInterval(state.cooldownUiTimer);
        state.cooldownUiTimer = null;
      }
    }, 1000);
  }

  function updateCooldownButtons() {
    if (isUsingGeminiImageEngine()) {
      el.regenModelBtn.disabled = false;
      el.regenModelBtn.textContent = '重新生成';
      el.regenFlatlayBtn.disabled = false;
      el.regenFlatlayBtn.textContent = '重新生成';
      return 0;
    }
    var remain = getPollinationsRemainingSec();
    if (remain > 0) {
      el.regenModelBtn.disabled = true;
      el.regenModelBtn.textContent = '冷卻 ' + remain + 's';
      el.regenFlatlayBtn.disabled = true;
      el.regenFlatlayBtn.textContent = 'AI 重繪 (' + remain + 's)';
    } else {
      el.regenModelBtn.disabled = false;
      el.regenModelBtn.textContent = '重新生成';
      el.regenFlatlayBtn.disabled = false;
      el.regenFlatlayBtn.textContent = 'AI 重繪平鋪';
    }
    return remain;
  }

  // ---------- Instant Editorial Flat-lay Styling Board (100% Exact Uploaded Garment + Color-Matched Outfit!) ----------
  function pickHexFromChinese(text, fallback) {
    var t = text || '';
    if (/藏青|海軍藍|深藍/.test(t)) return '#2A3654';
    if (/炭灰|深灰/.test(t)) return '#3E4147';
    if (/霧灰|淺灰|灰/.test(t)) return '#9CA0A6';
    if (/黑|曜石/.test(t)) return '#242325';
    if (/白|象牙|米白|奶白/.test(t)) return '#F3EFE8';
    if (/燕麥|奶茶|卡其|米色|杏/.test(t)) return '#D5C3AE';
    if (/焦糖|駝|棕|咖|可可|大地/.test(t)) return '#8A5D41';
    if (/丹寧|牛仔|水洗藍|藍/.test(t)) return '#527094';
    if (/綠|橄欖|鼠尾草|軍綠/.test(t)) return '#6B7D68';
    if (/酒紅|磚紅|紅/.test(t)) return '#8C353C';
    if (/粉|玫瑰/.test(t)) return '#D9A7AE';
    if (/黃|薑黃/.test(t)) return '#C9A452';
    return fallback || '#3D4457';
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function wrapChineseText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
    var chars = String(text || '').split('');
    var line = '';
    var lines = [];
    for (var i = 0; i < chars.length; i++) {
      var testLine = line + chars[i];
      if (ctx.measureText(testLine).width > maxWidth && line.length > 0) {
        lines.push(line);
        line = chars[i];
        if (lines.length >= maxLines) break;
      } else {
        line = testLine;
      }
    }
    if (lines.length < maxLines && line) lines.push(line);
    if (lines.length === maxLines && chars.join('').length > lines.join('').length) {
      lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1) + '…';
    }
    lines.forEach(function (ln, idx) {
      ctx.fillText(ln, x, y + idx * lineHeight);
    });
  }

  function drawItemSilhouette(ctx, cx, cy, kind, colorHex, text) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = colorHex;
    ctx.strokeStyle = 'rgba(28,25,23,0.28)';
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    var t = text || '';
    if (kind === 'bottom') {
      if (/裙/.test(t)) {
        // Pleated A-line midi skirt
        ctx.beginPath();
        ctx.moveTo(-26, -42);
        ctx.lineTo(26, -42);
        ctx.lineTo(46, 44);
        ctx.lineTo(-46, 44);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Pleats
        ctx.strokeStyle = 'rgba(255,255,255,0.25)';
        ctx.lineWidth = 1.5;
        [-14, 0, 14].forEach(function (px) {
          ctx.beginPath();
          ctx.moveTo(px * 0.7, -36);
          ctx.lineTo(px * 1.5, 42);
          ctx.stroke();
        });
      } else if (/襯衫|外套|西裝|大衣|毛衣|衛衣|T恤/.test(t) && !/褲/.test(t)) {
        // Tailored top/coat silhouette
        ctx.beginPath();
        ctx.moveTo(-20, -40);
        ctx.lineTo(20, -40);
        ctx.lineTo(48, -14);
        ctx.lineTo(38, 10);
        ctx.lineTo(26, 2);
        ctx.lineTo(26, 42);
        ctx.lineTo(-26, 42);
        ctx.lineTo(-26, 2);
        ctx.lineTo(-38, 10);
        ctx.lineTo(-48, -14);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        // High-waisted wide-leg trousers / jeans
        ctx.beginPath();
        ctx.moveTo(-30, -44);
        ctx.lineTo(30, -44);
        ctx.lineTo(36, 46);
        ctx.lineTo(7, 46);
        ctx.lineTo(0, -4);
        ctx.lineTo(-7, 46);
        ctx.lineTo(-36, 46);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Waistband seam
        ctx.strokeStyle = 'rgba(255,255,255,0.25)';
        ctx.beginPath();
        ctx.moveTo(-29, -34);
        ctx.lineTo(29, -34);
        ctx.stroke();
      }
    } else if (kind === 'shoes') {
      // Pair of clean editorial shoes (sneakers or loafers)
      [-24, 24].forEach(function (ox, idx) {
        ctx.save();
        ctx.translate(ox, idx === 0 ? -4 : 6);
        ctx.beginPath();
        ctx.roundRect(-14, -28, 28, 56, 13);
        ctx.fill();
        ctx.stroke();
        // Shoe opening / laces detail
        ctx.fillStyle = /白/.test(t) ? '#E7E1D8' : 'rgba(255,255,255,0.22)';
        ctx.beginPath();
        ctx.roundRect(-8, -16, 16, 18, 6);
        ctx.fill();
        ctx.restore();
      });
    } else {
      // Minimalist tote or crescent shoulder bag
      ctx.beginPath();
      ctx.arc(0, -14, 18, Math.PI, 0);
      ctx.strokeStyle = colorHex;
      ctx.lineWidth = 4.5;
      ctx.stroke();

      ctx.strokeStyle = 'rgba(28,25,23,0.28)';
      ctx.lineWidth = 2.2;
      ctx.fillStyle = colorHex;
      if (/半月|腋下|斜背/.test(t)) {
        ctx.beginPath();
        ctx.moveTo(-38, -8);
        ctx.quadraticCurveTo(0, 6, 38, -8);
        ctx.quadraticCurveTo(36, 38, 0, 38);
        ctx.quadraticCurveTo(-36, 38, -38, -8);
        ctx.closePath();
      } else {
        ctx.beginPath();
        ctx.roundRect(-34, -12, 68, 50, 9);
      }
      ctx.fill();
      ctx.stroke();
      // Gold clasp dot
      ctx.fillStyle = '#D4AF37';
      ctx.beginPath();
      ctx.arc(0, 6, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function createEditorialFlatlayBoardDataUrl(record, look) {
    return new Promise(function (resolve) {
      var W = 768;
      var H = 1024;
      var canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      var ctx = canvas.getContext('2d');

      // Warm oak-linen editorial background
      var bgGrad = ctx.createLinearGradient(0, 0, W, H);
      bgGrad.addColorStop(0, '#F5EFE6');
      bgGrad.addColorStop(1, '#EBE1D3');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      // Subtle paper border frame
      ctx.strokeStyle = 'rgba(154,99,68,0.22)';
      ctx.lineWidth = 2;
      drawRoundedRect(ctx, 20, 20, W - 40, H - 40, 20);
      ctx.stroke();

      // Editorial Masthead
      ctx.fillStyle = '#9A6344';
      ctx.font = '600 16px "Noto Sans TC", sans-serif';
      ctx.fillText('STYLESNAP AI  ·  FLAT-LAY STYLING BOARD', 46, 62);

      ctx.fillStyle = '#1C1917';
      ctx.font = '700 28px "Noto Serif TC", "Noto Sans TC", serif';
      var headline =
        (look.set_label || 'LOOK 01') + '  ' + (look.set_title || '質感首選');
      ctx.fillText(headline.slice(0, 26), 46, 102);

      // Occasion & Style pill
      ctx.fillStyle = '#6E655D';
      ctx.font = '500 15px "Noto Sans TC", sans-serif';
      ctx.fillText(
        (record.occasion || '') + '  ·  ' + (record.style || '') + '  ·  ' + (record.weather || ''),
        46,
        132
      );

      // Divider line
      ctx.strokeStyle = '#DFD5C7';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(46, 152);
      ctx.lineTo(W - 46, 152);
      ctx.stroke();

      // TOP-LEFT: Hero Uploaded Garment Card (Exact real garment photo!)
      var heroX = 46;
      var heroY = 176;
      var heroW = 368;
      var heroH = 398;

      ctx.save();
      ctx.shadowColor = 'rgba(28,25,23,0.10)';
      ctx.shadowBlur = 22;
      ctx.shadowOffsetY = 8;
      ctx.fillStyle = '#FFFFFF';
      drawRoundedRect(ctx, heroX, heroY, heroW, heroH, 18);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = '#E7E1D8';
      ctx.lineWidth = 1.5;
      drawRoundedRect(ctx, heroX, heroY, heroW, heroH, 18);
      ctx.stroke();

      // TOP-RIGHT: Color Palette & Garment DNA Card
      var infoX = 434;
      var infoY = 176;
      var infoW = 288;
      var infoH = 398;

      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      drawRoundedRect(ctx, infoX, infoY, infoW, infoH, 18);
      ctx.fill();
      ctx.strokeStyle = '#E7E1D8';
      ctx.stroke();

      ctx.fillStyle = '#9A6344';
      ctx.font = '700 14px "Noto Sans TC", sans-serif';
      ctx.fillText('COLOR PALETTE & DNA', infoX + 22, infoY + 38);

      ctx.fillStyle = '#1C1917';
      ctx.font = '700 20px "Noto Sans TC", sans-serif';
      ctx.fillText(record.garmentType || '主角單品', infoX + 22, infoY + 72);

      // Pattern pill
      ctx.fillStyle = '#F3EFE9';
      drawRoundedRect(ctx, infoX + 22, infoY + 86, 154, 30, 15);
      ctx.fill();
      ctx.fillStyle = '#7C4D33';
      ctx.font = '600 13px "Noto Sans TC", sans-serif';
      ctx.fillText('紋理：' + (record.garmentPattern || '素色簡約'), infoX + 34, infoY + 106);

      // Swatches
      var colors = record.colors || [];
      colors.slice(0, 3).forEach(function (c, idx) {
        var sy = infoY + 148 + idx * 54;
        ctx.fillStyle = c.hex;
        ctx.beginPath();
        ctx.arc(infoX + 40, sy, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.16)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = '#1C1917';
        ctx.font = '600 15px "Noto Sans TC", sans-serif';
        ctx.fillText(c.zh, infoX + 68, sy - 2);
        ctx.fillStyle = '#6E655D';
        ctx.font = '500 12px monospace';
        ctx.fillText(c.hex, infoX + 68, sy + 16);
      });

      // Short color logic inside DNA card
      ctx.fillStyle = '#6E655D';
      ctx.font = '400 13px "Noto Sans TC", sans-serif';
      wrapChineseText(
        ctx,
        look.color_and_occasion_logic || '',
        infoX + 22,
        infoY + 312,
        infoW - 44,
        20,
        4
      );

      // BOTTOM 3 OUTFIT ITEM FLAT-LAY TILES
      var items = look.outfit_items || {};
      var tiles = [
        {
          kind: 'bottom',
          label: '01 · 上下身搭配',
          text: items.top_or_bottom || '高腰直筒寬褲',
          color: pickHexFromChinese(items.top_or_bottom, '#2A3654'),
        },
        {
          kind: 'shoes',
          label: '02 · 推薦鞋款',
          text: items.shoes || '經典樂福鞋／小白鞋',
          color: pickHexFromChinese(items.shoes, '#F3EFE8'),
        },
        {
          kind: 'bag',
          label: '03 · 包包與飾品',
          text: items.accessories || '極簡皮革托特包',
          color: pickHexFromChinese(items.accessories, '#8A5D41'),
        },
      ];

      var tileW = 214;
      var tileH = 330;
      var tileY = 598;
      var gap = 17;

      tiles.forEach(function (tile, idx) {
        var tx = 46 + idx * (tileW + gap);
        ctx.save();
        ctx.shadowColor = 'rgba(28,25,23,0.06)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 5;
        ctx.fillStyle = '#FFFFFF';
        drawRoundedRect(ctx, tx, tileY, tileW, tileH, 16);
        ctx.fill();
        ctx.restore();

        ctx.strokeStyle = '#E7E1D8';
        ctx.lineWidth = 1.5;
        drawRoundedRect(ctx, tx, tileY, tileW, tileH, 16);
        ctx.stroke();

        // Soft stage circle behind illustration
        ctx.fillStyle = '#FAF8F5';
        drawRoundedRect(ctx, tx + 16, tileY + 16, tileW - 32, 134, 12);
        ctx.fill();

        drawItemSilhouette(ctx, tx + tileW / 2, tileY + 83, tile.kind, tile.color, tile.text);

        ctx.fillStyle = '#9A6344';
        ctx.font = '700 13px "Noto Sans TC", sans-serif';
        ctx.fillText(tile.label, tx + 16, tileY + 178);

        ctx.fillStyle = '#292524';
        ctx.font = '500 13.5px "Noto Sans TC", sans-serif';
        wrapChineseText(ctx, tile.text, tx + 16, tileY + 204, tileW - 32, 21, 5);
      });

      // Footer note
      ctx.fillStyle = '#7C7268';
      ctx.font = '500 12.5px "Noto Sans TC", sans-serif';
      ctx.fillText(
        '✓ 100% 保留原始上傳單品實照 × AI 造型師搭配色系與單品平鋪配置',
        46,
        H - 42
      );

      // Draw actual uploaded garment image inside Hero Card
      var srcUrl = record.sourcePreviewUrl || record.sourceThumb || DEMO_GARMENT_THUMB;
      var img = new Image();
      img.onload = function () {
        var pad = 22;
        var boxW = heroW - pad * 2;
        var boxH = heroH - 72;
        var scale = Math.min(boxW / img.naturalWidth, boxH / img.naturalHeight);
        var dw = img.naturalWidth * scale;
        var dh = img.naturalHeight * scale;
        var dx = heroX + (heroW - dw) / 2;
        var dy = heroY + 18 + (boxH - dh) / 2;
        ctx.drawImage(img, dx, dy, dw, dh);

        // Hero badge pill
        ctx.fillStyle = '#1C1917';
        drawRoundedRect(ctx, heroX + 18, heroY + heroH - 46, 178, 30, 15);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '600 12.5px "Noto Sans TC", sans-serif';
        ctx.fillText('HERO ITEM · 原始單品', heroX + 34, heroY + heroH - 26);

        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = function () {
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = srcUrl;
    });
  }

  async function buildAndAssignFlatlayBoard(record, lookIndex) {
    var look = record && record.looks && record.looks[lookIndex];
    if (!look) return;
    var boardUrl = await createEditorialFlatlayBoardDataUrl(record, look);
    look.flatlayBoardUrl = boardUrl;
    if (!look.flatlayImageUrl) {
      look.flatlayImageUrl = boardUrl;
    }
    if (state.activeRecord === record && state.activeLookIndex === lookIndex) {
      renderVisualPanesOnly();
    }
  }

  // ---------- Smart Free-Tier Anti-Rate-Limit Queue (Kept for optional AI Flat-lay Redraw) ----------
  function clearFlatlayTimer() {
    if (state.flatlayCountdownTimer) {
      clearInterval(state.flatlayCountdownTimer);
      state.flatlayCountdownTimer = null;
    }
  }

  function updateStandbyCountdownText(sec) {
    el.flatlayStandbyTitle.textContent = 'AI 平鋪圖冷卻中（剩餘 ' + sec + ' 秒）';
    el.flatlayStandbySub.textContent =
      'Pollinations 免費節點需間隔 48 秒才不會出現限流蜜蜂圖，請待冷卻結束再繪製。';
  }

  // ---------- Demo Preset (Cream & Navy Horizontal Striped Crewneck Sweater) ----------
  function handleRunDemo() {
    hideFormError();
    clearFlatlayTimer();

    var demoColors = [
      describeColor(235, 230, 222), // 溫潤米白色
      describeColor(44, 52, 80), // 沉穩海軍藏青
    ];

    var demoParams = {
      garmentType: '圓領針織套頭毛衣',
      garmentPattern: '雙色橫條紋',
      garmentDesc: '米白底配深藍橫條紋、深藍螺紋圓領袖口',
      modelPersona: '女性模特',
      occasion: '日常上課/通勤',
      weather: '寒冷冬天 (15°C以下)',
      style: '韓系簡約',
      extraNotes: '不想穿裙子、希望顯瘦',
      colors: demoColors,
    };

    var useNanoBanana = isUsingGeminiImageEngine();
    var demoBuilt = buildSmartLocalOutfits(demoParams);
    var modelSeeds = [81421, 82914, 83519];
    var flatSeeds = [91421, 92914, 93519];

    var looks = demoBuilt.looks.map(function (lk, idx) {
      return {
        set_label: lk.set_label,
        set_title: lk.set_title,
        item_analysis: lk.item_analysis,
        outfit_items: lk.outfit_items,
        color_and_occasion_logic: lk.color_and_occasion_logic,
        styling_tips: lk.styling_tips,
        model_image_prompt: lk.model_image_prompt,
        flatlay_image_prompt: lk.flatlay_image_prompt,
        modelSeed: modelSeeds[idx],
        flatlaySeed: flatSeeds[idx],
        modelImageUrl: useNanoBanana
          ? ''
          : idx === 0
          ? buildPollinationsUrl(lk.model_image_prompt, 608, 1024, modelSeeds[idx])
          : '',
        flatlayImageUrl: '',
        flatlayBoardUrl: '',
        flatlayRequested: false,
      };
    });

    var demoRecord = {
      id: 'demo_' + Date.now(),
      createdAt: new Date().toISOString(),
      isDemo: true,
      garmentType: demoParams.garmentType,
      garmentPattern: demoParams.garmentPattern,
      garmentDesc: demoParams.garmentDesc,
      modelPersona: demoParams.modelPersona,
      occasion: demoParams.occasion,
      weather: demoParams.weather,
      style: demoParams.style,
      extraNotes: demoParams.extraNotes,
      colors: demoColors,
      sourceThumb: DEMO_GARMENT_THUMB,
      sourcePreviewUrl: DEMO_GARMENT_THUMB,
      modelUsed: useNanoBanana
        ? 'Google ' + state.geminiModel + ' (範例)'
        : 'Canvas 雙色紋理分析 + 免金鑰造型引擎',
      imageEngineUsed: useNanoBanana
        ? 'Gemini Nano Banana 2.1 (原衣串聯)'
        : 'Flux 全身實穿 × 原衣平鋪穿搭板',
      item_analysis: demoBuilt.item_analysis,
      looks: looks,
      rawJson: JSON.stringify(demoBuilt, null, 2),
    };

    el.garmentType.value = demoParams.garmentType;
    el.garmentPattern.value = demoParams.garmentPattern;
    el.garmentDesc.value = demoParams.garmentDesc;
    el.modelPersona.value = demoParams.modelPersona;
    el.occasionSelect.value = demoParams.occasion;
    el.weatherSelect.value = demoParams.weather;
    el.styleSelect.value = demoParams.style;
    el.extraNotes.value = demoParams.extraNotes;

    state.activeRecord = demoRecord;
    state.activeLookIndex = 0;
    state.history = [demoRecord].concat(state.history).slice(0, MAX_HISTORY);
    saveHistory();

    renderActiveResult();
    renderHistory();

    if (useNanoBanana) {
      triggerGeminiDualImages(demoRecord, 0);
    } else {
      markPollinationsUsed();
      buildAndAssignFlatlayBoard(demoRecord, 0);
    }
  }

  // ---------- Visual State Helpers ----------
  function showModelState(mode) {
    el.modelLoadingOverlay.classList.toggle('hidden', mode !== 'loading');
    el.modelErrorOverlay.classList.toggle('hidden', mode !== 'error');
    el.modelImg.classList.toggle('is-loaded', mode === 'loaded');
    el.downloadModelBtn.disabled = mode !== 'loaded';
  }

  function showFlatlayState(mode) {
    el.flatlayStandbyOverlay.classList.toggle('hidden', mode !== 'standby');
    el.flatlayLoadingOverlay.classList.toggle('hidden', mode !== 'loading');
    el.flatlayErrorOverlay.classList.toggle('hidden', mode !== 'error');
    el.flatlayImg.classList.toggle('is-loaded', mode === 'loaded');
    el.downloadFlatlayBtn.disabled = mode !== 'loaded';
  }

  // ---------- Render Functions ----------
  function renderApiStatus() {
    var hasKey = Boolean(state.apiKey.trim());
    var useNano = isUsingGeminiImageEngine();
    if (hasKey) {
      var imgLabel = useNano ? 'Nano Banana 2.1 原衣串聯' : 'Pollinations Flux';
      el.pipelineLabel.textContent = state.geminiModel + ' → ' + imgLabel;
      el.apiBtnText.textContent = 'Gemini 金鑰模式';
      el.imageEngineTip.textContent = useNano
        ? '已啟用 Gemini Nano Banana 2.1 金鑰模式（免等 45 秒）：先參照原衣生成左側模特實穿圖，再自動依實穿圖生成一模一樣的右側平鋪穿搭圖！'
        : '已啟用 Gemini 看圖分析（生圖維持使用免費 Pollinations Flux，可於右上角切換為 Nano Banana 2.1 原圖直穿）。';
    } else {
      el.pipelineLabel.textContent = '免金鑰視覺分析 → 實穿 & 平鋪雙圖';
      el.apiBtnText.textContent = '免金鑰模式';
      el.imageEngineTip.textContent =
        '提示：免金鑰模式使用 Pollinations 免費節點（約 45 秒/張），若填入 Google Gemini API Key 即可啟用「原衣串聯」高畫質雙圖（免等 45 秒）！';
    }
  }

  function renderSwatches(container, colors, pattern) {
    container.innerHTML = '';
    if ((!colors || !colors.length) && !pattern) {
      container.classList.add('hidden');
      return;
    }
    container.classList.remove('hidden');

    (colors || []).forEach(function (c) {
      var pill = document.createElement('span');
      pill.className = 'swatch-pill';
      var dot = document.createElement('span');
      dot.className = 'swatch-dot';
      dot.style.backgroundColor = c.hex;
      var label = document.createElement('span');
      label.textContent = c.zh + ' ' + c.hex;
      pill.appendChild(dot);
      pill.appendChild(label);
      container.appendChild(pill);
    });

    if (pattern) {
      var patPill = document.createElement('span');
      patPill.className = 'swatch-pill';
      patPill.style.background = '#F3EFE9';
      patPill.style.fontWeight = '600';
      patPill.textContent = '紋理：' + pattern;
      container.appendChild(patPill);
    }
  }

  function renderUploadPreview() {
    if (!state.uploadedImage) {
      el.dropzone.classList.remove('hidden');
      el.previewBox.classList.add('hidden');
      return;
    }
    el.dropzone.classList.add('hidden');
    el.previewBox.classList.remove('hidden');
    el.previewImg.src = state.uploadedImage.dataUrl;
    el.previewFileName.textContent = state.uploadedImage.fileName;
    renderSwatches(
      el.extractedSwatches,
      state.uploadedImage.colors,
      state.uploadedImage.pattern
    );
  }

  function renderVisualPanesOnly() {
    var rec = state.activeRecord;
    if (!rec || !rec.looks) return;
    var look = rec.looks[Math.min(state.activeLookIndex, rec.looks.length - 1)];
    if (!look) return;

    // 1. Model Lookbook Pane
    if (look.modelError) {
      el.modelErrorDetail.textContent = look.modelError;
      el.fallbackModelBtn.classList.remove('hidden');
      showModelState('error');
    } else if (look.modelImageUrl) {
      el.fallbackModelBtn.classList.add('hidden');
      showModelState('loading');
      el.modelImg.onload = function () {
        showModelState('loaded');
      };
      el.modelImg.onerror = function () {
        el.modelErrorDetail.textContent = '圖片載入逾時或網路不穩，請點擊重試。';
        showModelState('error');
      };
      el.modelImg.src = look.modelImageUrl;
    } else {
      showModelState('loading');
    }

    // 2. Flat-lay Pane
    if (look.flatlayError) {
      el.flatlayErrorDetail.textContent = look.flatlayError;
      el.fallbackFlatlayBtn.classList.remove('hidden');
      showFlatlayState('error');
    } else if (look.flatlayImageUrl) {
      clearFlatlayTimer();
      el.fallbackFlatlayBtn.classList.add('hidden');
      showFlatlayState('loading');
      el.flatlayImg.onload = function () {
        showFlatlayState('loaded');
      };
      el.flatlayImg.onerror = function () {
        el.flatlayErrorDetail.textContent = '平鋪圖載入逾時或網路不穩，請點擊重試。';
        showFlatlayState('error');
      };
      el.flatlayImg.src = look.flatlayImageUrl;
    } else if (look.flatlayRequested) {
      if (isUsingGeminiImageEngine() && !look.modelImageUrl) {
        showFlatlayState('standby');
        el.flatlayStandbyTitle.textContent = '等待左側模特實穿圖完成（免等 45 秒）';
        el.flatlayStandbySub.textContent =
          'Gemini Nano Banana 2.1 會在左側實穿圖完成後，直接參照模特身上那套衣服生成 100% 一致的平鋪穿搭圖！';
      } else {
        showFlatlayState('loading');
      }
    } else if (isUsingGeminiImageEngine()) {
      clearFlatlayTimer();
      showFlatlayState('standby');
      el.flatlayStandbyTitle.textContent = 'Gemini 金鑰模式已就緒（免等 45 秒）';
      el.flatlayStandbySub.textContent =
        '點擊下方按鈕，將直接參照左側模特身上的衣服生成一模一樣的高畫質平鋪穿搭圖。';
    } else {
      showFlatlayState('standby');
      var elapsed = Math.floor((Date.now() - state.lastPollinationsTriggerTs) / 1000);
      var remain = Math.max(0, POLLINATIONS_COOLDOWN_SEC - elapsed);
      if (remain > 0) {
        updateStandbyCountdownText(remain);
      } else {
        el.flatlayStandbyTitle.textContent = '點擊繪製這套方案的平鋪穿搭圖';
        el.flatlayStandbySub.textContent =
          '免費生圖節點已就緒，點擊下方按鈕即可繪製單一木質背景平鋪穿搭圖。';
      }
    }
  }

  function renderActiveResult() {
    var rec = state.activeRecord;
    if (!rec || !rec.looks || !rec.looks.length) {
      el.emptyState.classList.remove('hidden');
      el.resultContent.classList.add('hidden');
      return;
    }

    el.emptyState.classList.add('hidden');
    el.resultContent.classList.remove('hidden');

    var lookIndex = Math.min(state.activeLookIndex, rec.looks.length - 1);
    var look = rec.looks[lookIndex];

    // 3 Look Tabs
    el.lookTabs.innerHTML = '';
    rec.looks.forEach(function (lk, idx) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'look-tab' + (idx === lookIndex ? ' is-active' : '');
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', idx === lookIndex ? 'true' : 'false');

      var kicker = document.createElement('span');
      kicker.className = 'look-tab-kicker';
      kicker.textContent = lk.set_label || 'LOOK 0' + (idx + 1);

      var title = document.createElement('span');
      title.className = 'look-tab-title';
      title.textContent = lk.set_title || '穿搭方案';

      btn.appendChild(kicker);
      btn.appendChild(title);
      btn.addEventListener('click', function () {
        clearFlatlayTimer();
        state.activeLookIndex = idx;
        if (!lk.flatlayImageUrl && !isUsingGeminiImageEngine()) {
          buildAndAssignFlatlayBoard(rec, idx);
        }
        if (!lk.modelImageUrl && !isUsingGeminiImageEngine()) {
          if (getPollinationsRemainingSec() <= 0) {
            lk.modelImageUrl = buildPollinationsUrl(lk.model_image_prompt, 608, 1024, lk.modelSeed);
            markPollinationsUsed();
          } else {
            lk.modelError =
              '免費實穿生圖節點冷卻中（剩餘 ' +
              getPollinationsRemainingSec() +
              ' 秒），請待右上角按鈕倒數歸零後點「重新生成」繪製這一套的實穿圖。';
          }
        }
        renderActiveResult();
        if (isUsingGeminiImageEngine() && !lk.modelImageUrl) {
          triggerGeminiDualImages(rec, idx);
        }
      });
      el.lookTabs.appendChild(btn);
    });

    // Header Badges
    el.demoBadge.classList.toggle('hidden', !rec.isDemo);
    el.resOccasionTag.textContent = rec.occasion;
    el.resStyleTag.textContent = rec.style;
    el.resImageEngineTag.textContent = rec.imageEngineUsed || 'Pollinations.ai · Flux';
    el.resWeatherLabel.textContent = rec.weather + ' · ' + (rec.modelPersona || '女性模特');

    if (rec.sourceThumb) {
      el.sourceInsetImg.src = rec.sourceThumb;
      el.toggleInsetBtn.classList.remove('hidden');
      el.sourceInset.classList.toggle('hidden', !state.showSourceInset);
      el.toggleInsetBtn.textContent = state.showSourceInset
        ? '隱藏原單品角標'
        : '顯示原單品角標';
    } else {
      el.sourceInset.classList.add('hidden');
      el.toggleInsetBtn.classList.add('hidden');
    }

    renderVisualPanesOnly();

    // Report Card
    el.reportSetTitle.textContent =
      'AI 造型師報告 · ' + (look.set_label || '') + ' ' + (look.set_title || '');
    el.resModelBadge.textContent = rec.modelUsed;
    el.resItemAnalysis.textContent = look.item_analysis || rec.item_analysis;
    renderSwatches(el.resColorSwatches, rec.colors, rec.garmentPattern);

    el.resTopBottom.textContent = (look.outfit_items && look.outfit_items.top_or_bottom) || '';
    el.resShoes.textContent = (look.outfit_items && look.outfit_items.shoes) || '';
    el.resAccessories.textContent = (look.outfit_items && look.outfit_items.accessories) || '';
    el.resColorLogic.textContent = look.color_and_occasion_logic || '';
    el.resStylingTips.textContent = look.styling_tips || '';

    // Developer Evidence Accordion
    el.provenanceTags.innerHTML = '';
    var provItems = [
      'Analysis: ' + rec.modelUsed,
      'Image Engine: ' + (rec.imageEngineUsed || 'Pollinations.ai Flux'),
      'Pattern: ' + (rec.garmentPattern || '素色簡約'),
      'Time: ' + new Date(rec.createdAt).toLocaleString('zh-TW'),
    ];
    provItems.forEach(function (txt) {
      var span = document.createElement('span');
      span.className = 'prov-tag';
      span.textContent = txt;
      el.provenanceTags.appendChild(span);
    });

    el.resModelPrompt.textContent = look.model_image_prompt || '';
    el.resFlatlayPrompt.textContent = look.flatlay_image_prompt || '';
    el.resRawJson.textContent = rec.rawJson || '';
  }

  function renderHistory() {
    if (!state.history.length) {
      el.historySection.classList.add('hidden');
      return;
    }
    el.historySection.classList.remove('hidden');
    el.historyCountText.textContent =
      '點擊縮圖可快速切換比較不同場合與風格的穿搭結果（共 ' + state.history.length + ' 筆）';
    el.historyStrip.innerHTML = '';

    state.history.forEach(function (item) {
      var isActive = state.activeRecord && state.activeRecord.id === item.id;
      var card = document.createElement('div');
      card.className = 'history-card' + (isActive ? ' is-active' : '');
      card.setAttribute('role', 'button');
      card.tabIndex = 0;

      var delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'history-del-btn';
      delBtn.textContent = '✕';
      delBtn.setAttribute('aria-label', '刪除此紀錄');
      delBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        deleteHistoryItem(item.id);
      });

      var thumbWrap = document.createElement('div');
      thumbWrap.className = 'history-thumb-wrap';

      var mainThumb = document.createElement('img');
      mainThumb.className = 'main-thumb';
      mainThumb.loading = 'lazy';
      mainThumb.alt = item.occasion + ' 歷史穿搭';
      // IMPORTANT: Never load remote Pollinations URLs inside history cards!
      // Otherwise every history card silently fires an image request and resets the 45s IP rate limit!
      mainThumb.src = item.sourceThumb || DEMO_GARMENT_THUMB;
      thumbWrap.appendChild(mainThumb);

      var body = document.createElement('div');
      body.className = 'history-card-body';

      var title = document.createElement('p');
      title.className = 'history-card-title';
      title.textContent = item.occasion;

      var sub = document.createElement('p');
      sub.className = 'history-card-sub';
      sub.textContent = item.style + ' · ' + (item.garmentPattern || '');

      body.appendChild(title);
      body.appendChild(sub);

      card.appendChild(delBtn);
      card.appendChild(thumbWrap);
      card.appendChild(body);

      card.addEventListener('click', function () {
        clearFlatlayTimer();
        state.activeRecord = item;
        state.activeLookIndex = 0;
        renderActiveResult();
        renderHistory();
        if (item.looks && item.looks[0] && !item.looks[0].flatlayImageUrl) {
          buildAndAssignFlatlayBoard(item, 0);
        }
      });

      el.historyStrip.appendChild(card);
    });
  }

  function deleteHistoryItem(id) {
    state.history = state.history.filter(function (x) {
      return x.id !== id;
    });
    if (state.activeRecord && state.activeRecord.id === id) {
      clearFlatlayTimer();
      state.activeRecord = state.history[0] || null;
      state.activeLookIndex = 0;
    }
    saveHistory();
    renderActiveResult();
    renderHistory();
  }

  function setGeneratingUI(busy, step) {
    state.isGenerating = busy;
    el.generateBtn.disabled = busy;
    el.generateBtnText.textContent = busy
      ? step === 1
        ? '正在辨識單品雙色與規劃 3 套穿搭...'
        : '正在繪製模特實穿圖與平鋪穿搭圖...'
      : '生成實穿圖＋平鋪圖與 3 套建議';

    el.progressBox.classList.toggle('hidden', !busy);
    el.progStep1.className =
      'progress-step' + (step === 1 ? ' is-active' : step > 1 ? ' is-done' : '');
    el.progStep2.className = 'progress-step' + (step === 2 ? ' is-active' : '');
  }

  function showFormError(msg) {
    el.formError.textContent = msg;
    el.formError.classList.remove('hidden');
  }

  function hideFormError() {
    el.formError.classList.add('hidden');
  }

  function regenerateView(viewType) {
    var rec = state.activeRecord;
    if (!rec) return;
    var look = rec.looks[state.activeLookIndex];
    if (!look) return;

    if (isUsingGeminiImageEngine()) {
      loadGeminiSingleImage(rec, state.activeLookIndex, viewType);
      return;
    }

    var remain = getPollinationsRemainingSec();
    if (remain > 0) {
      updateCooldownButtons();
      return;
    }

    var nextSeed = Math.floor(Math.random() * 900000) + 100000;
    if (viewType === 'model') {
      look.modelError = '';
      look.modelSeed = nextSeed;
      look.modelImageUrl = buildPollinationsUrl(look.model_image_prompt, 608, 1024, nextSeed);
      markPollinationsUsed();
    } else {
      clearFlatlayTimer();
      look.flatlayError = '';
      look.flatlayRequested = true;
      look.flatlaySeed = nextSeed;
      look.flatlayImageUrl = buildPollinationsUrl(look.flatlay_image_prompt, 768, 1024, nextSeed);
      markPollinationsUsed();
    }
    saveHistory();
    renderVisualPanesOnly();
  }

  async function downloadViewImage(viewType, btn) {
    var rec = state.activeRecord;
    if (!rec) return;
    var look = rec.looks[state.activeLookIndex];
    if (!look) return;
    var url = viewType === 'model' ? look.modelImageUrl : look.flatlayImageUrl;
    if (!url) return;

    var prev = btn.textContent;
    btn.textContent = '下載中...';
    btn.disabled = true;

    try {
      var filename =
        'StyleSnap-' +
        (viewType === 'model' ? 'Model' : 'Flatlay') +
        '-' +
        (look.set_label || '01') +
        '.png';

      if (url.indexOf('data:image') === 0) {
        var aDirect = document.createElement('a');
        aDirect.href = url;
        aDirect.download = filename;
        document.body.appendChild(aDirect);
        aDirect.click();
        document.body.removeChild(aDirect);
      } else {
        var res = await fetch(url, { mode: 'cors' });
        if (!res.ok) throw new Error('fetch failed');
        var blob = await res.blob();
        var blobUrl = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = blobUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () {
          URL.revokeObjectURL(blobUrl);
        }, 1500);
      }
    } catch (e) {
      window.open(url, '_blank', 'noopener,noreferrer');
    } finally {
      btn.textContent = prev;
      btn.disabled = false;
    }
  }

  function copyWithFeedback(text, btn, defaultLabel) {
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        btn.textContent = '已複製 ✓';
        setTimeout(function () {
          btn.textContent = defaultLabel;
        }, 1600);
      });
    }
  }

  // ---------- Event Binding ----------
  function bindEvents() {
    el.dropzone.addEventListener('click', function () {
      el.imageInput.click();
    });
    el.dropzone.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        el.imageInput.click();
      }
    });
    el.dropzone.addEventListener('dragover', function (e) {
      e.preventDefault();
      el.dropzone.classList.add('is-dragging');
    });
    el.dropzone.addEventListener('dragleave', function () {
      el.dropzone.classList.remove('is-dragging');
    });
    el.dropzone.addEventListener('drop', function (e) {
      e.preventDefault();
      el.dropzone.classList.remove('is-dragging');
      var file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) onFileSelected(file);
    });

    el.imageInput.addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (file) onFileSelected(file);
      e.target.value = '';
    });

    el.replaceImageBtn.addEventListener('click', function () {
      el.imageInput.click();
    });

    el.removeImageBtn.addEventListener('click', function () {
      state.uploadedImage = null;
      el.uploadError.classList.add('hidden');
      renderUploadPreview();
    });

    el.extraChips.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-chip]');
      if (!btn) return;
      var chip = btn.getAttribute('data-chip');
      var cur = el.extraNotes.value.trim();
      if (!cur) el.extraNotes.value = chip;
      else if (cur.indexOf(chip) === -1) el.extraNotes.value = cur + '、' + chip;
    });

    el.generateBtn.addEventListener('click', handleGenerate);
    el.demoBtn.addEventListener('click', handleRunDemo);
    el.emptyDemoBtn.addEventListener('click', handleRunDemo);

    // Model pane buttons
    el.regenModelBtn.addEventListener('click', function () {
      regenerateView('model');
    });
    el.retryModelBtn.addEventListener('click', function () {
      regenerateView('model');
    });
    el.fallbackModelBtn.addEventListener('click', function () {
      fallbackToPollinationsView('model');
    });
    el.downloadModelBtn.addEventListener('click', function () {
      downloadViewImage('model', el.downloadModelBtn);
    });

    // Flat-lay pane buttons
    el.useBoardFlatlayBtn.addEventListener('click', function () {
      fallbackToPollinationsView('flatlay');
    });
    el.regenFlatlayBtn.addEventListener('click', function () {
      regenerateView('flatlay');
    });
    el.retryFlatlayBtn.addEventListener('click', function () {
      regenerateView('flatlay');
    });
    el.fallbackFlatlayBtn.addEventListener('click', function () {
      fallbackToPollinationsView('flatlay');
    });
    el.triggerFlatlayNowBtn.addEventListener('click', function () {
      regenerateView('flatlay');
    });
    el.downloadFlatlayBtn.addEventListener('click', function () {
      downloadViewImage('flatlay', el.downloadFlatlayBtn);
    });

    el.toggleInsetBtn.addEventListener('click', function () {
      state.showSourceInset = !state.showSourceInset;
      renderActiveResult();
    });

    // Evidence Accordion
    el.evidenceToggle.addEventListener('click', function () {
      var expanded = el.evidenceToggle.getAttribute('aria-expanded') === 'true';
      el.evidenceToggle.setAttribute('aria-expanded', expanded ? 'false' : 'true');
      el.evidenceBody.classList.toggle('hidden', expanded);
    });

    el.copyModelPromptBtn.addEventListener('click', function () {
      copyWithFeedback(
        el.resModelPrompt.textContent,
        el.copyModelPromptBtn,
        '複製實穿 Prompt'
      );
    });

    el.copyFlatlayPromptBtn.addEventListener('click', function () {
      copyWithFeedback(
        el.resFlatlayPrompt.textContent,
        el.copyFlatlayPromptBtn,
        '複製平鋪 Prompt'
      );
    });

    el.copyJsonBtn.addEventListener('click', function () {
      copyWithFeedback(el.resRawJson.textContent, el.copyJsonBtn, '複製 JSON');
    });

    el.clearHistoryBtn.addEventListener('click', function () {
      clearFlatlayTimer();
      state.history = [];
      state.activeRecord = null;
      saveHistory();
      renderActiveResult();
      renderHistory();
    });

    // Optional API Modal
    function openModal() {
      el.apiKeyInput.value = state.apiKey;
      el.geminiModelSelect.value = state.geminiModel;
      el.imageEngineSelect.value = state.imageEngine;
      el.apiTestStatus.style.color = '';
      el.apiTestStatus.innerHTML =
        '金鑰只保存在本機瀏覽器 <code>localStorage</code>，絕不會寫死在程式碼中。';
      el.apiModal.classList.remove('hidden');
    }
    function closeModal() {
      el.apiModal.classList.add('hidden');
    }

    el.openApiModalBtn.addEventListener('click', openModal);
    el.closeApiModalBtn.addEventListener('click', closeModal);
    el.cancelApiModalBtn.addEventListener('click', closeModal);
    el.testApiKeyBtn.addEventListener('click', testGeminiConnection);
    el.apiModal.addEventListener('click', function (e) {
      if (e.target === el.apiModal) closeModal();
    });

    el.clearApiKeyBtn.addEventListener('click', function () {
      state.apiKey = '';
      el.apiKeyInput.value = '';
      safeStorageRemove(STORAGE_KEYS.API_KEY);
      renderApiStatus();
      closeModal();
    });

    el.apiForm.addEventListener('submit', function (e) {
      e.preventDefault();
      state.apiKey = el.apiKeyInput.value.trim();
      state.geminiModel = el.geminiModelSelect.value || DEFAULT_GEMINI_MODEL;
      state.imageEngine = el.imageEngineSelect.value || DEFAULT_IMAGE_ENGINE;
      if (state.apiKey) {
        safeStorageSet(STORAGE_KEYS.API_KEY, state.apiKey);
      } else {
        safeStorageRemove(STORAGE_KEYS.API_KEY);
      }
      safeStorageSet(STORAGE_KEYS.MODEL, state.geminiModel);
      safeStorageSet(STORAGE_KEYS.IMAGE_ENGINE, state.imageEngine);

      // Immediately cancel any leftover 45s Pollinations countdown and upgrade current view status
      if (isUsingGeminiImageEngine()) {
        clearFlatlayTimer();
        if (state.activeRecord) {
          state.activeRecord.imageEngineUsed = 'Gemini Nano Banana 2.1 (原衣串聯)';
          if (state.uploadedImage && !state.activeRecord.sourceBase64) {
            state.activeRecord.sourceBase64 = state.uploadedImage.base64;
            state.activeRecord.sourceMimeType = state.uploadedImage.mimeType;
          }
          renderActiveResult();
        }
      }

      renderApiStatus();
      closeModal();
    });
  }

  async function onFileSelected(file) {
    el.uploadError.classList.add('hidden');
    try {
      var processed = await processUploadedFile(file);
      state.uploadedImage = processed;
      // Auto-sync detected pattern into the pattern selector!
      if (processed.pattern) {
        el.garmentPattern.value = processed.pattern;
      }
      renderUploadPreview();
    } catch (err) {
      el.uploadError.textContent = err.message;
      el.uploadError.classList.remove('hidden');
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    initDom();
    bindEvents();
    renderApiStatus();
    renderUploadPreview();
    renderActiveResult();
    renderHistory();
    startCooldownUiTicker();
    if (
      state.activeRecord &&
      state.activeRecord.looks &&
      state.activeRecord.looks[0] &&
      !state.activeRecord.looks[0].flatlayImageUrl &&
      !isUsingGeminiImageEngine()
    ) {
      buildAndAssignFlatlayBoard(state.activeRecord, 0);
    }
  });
})();
