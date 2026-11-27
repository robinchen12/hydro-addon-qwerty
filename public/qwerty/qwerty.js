/*!
 * qwerty 打字练习（前端）
 *
 * 为什么放在 public/ 而不是 frontend/*.page.ts：
 * 本实例的 Hydro 并不会把插件 frontend/ 下的页面编译进前端包（实测前端包里找不到任何插件页面的代码），
 * 所以这里用一份自包含的原生 JS，由 templates/qwerty.html 以 ?v=<插件版本> 引入，
 * 顺带靠版本号击穿浏览器强缓存（与 online-ide / navigate 的方案一致）。
 *
 * 依赖：只依赖页面注入的 window.__QWERTY__ = { dicts, progress }
 *     以及插件自己的接口 /qwerty/data/:key、/qwerty/progress、/qwerty/reset
 */
(function () {
    'use strict';

    var DATA = window.__QWERTY__ || {};
    var DICTS = DATA.dicts || [];
    var PROGRESS = DATA.progress || {};
    if (!DICTS.length) return;

    var app = document.getElementById('qwerty-app');
    if (!app) return;

    var wordCache = {};
    var cur = DICTS[0].key;   // 当前词库
    var pos = 0;              // 已掌握单词数 / 下一个单词下标
    var totalKey = 0;         // 本次会话击键
    var totalWrong = 0;       // 本次会话错误击键
    var beginAt = 0;          // 首次击键时间
    var words = [];
    var curIdx = 0;           // 当前单词打到第几个字符
    var loading = false;
    var finished = false;

    function prog(state, key, def) {
        return state != null && state[key] != null ? state[key] : def;
    }
    function serverBase(attr, def) {
        return prog(PROGRESS[cur], attr, def);
    }
    function escapeHTML(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function el(tag, style, html) {
        var e = document.createElement(tag);
        if (style) e.setAttribute('style', style);
        if (html != null) e.innerHTML = html;
        return e;
    }
    function toast(msg) {
        var t = el('div', 'position:fixed;left:50%;top:24px;transform:translateX(-50%);z-index:9999;'
            + 'background:#1f2d3d;color:#fff;padding:10px 18px;border-radius:8px;font-size:13px;'
            + 'box-shadow:0 6px 20px rgba(0,0,0,.2);', escapeHTML(msg));
        document.body.appendChild(t);
        setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 2200);
    }

    // ---------- 单词发音 ----------
    // 优先用浏览器本地语音合成（离线可用），本地没有可用语音时退回在线发音。
    var AUTO_SPEAK_KEY = 'qwerty.autoSpeak';
    var autoSpeak = window.localStorage.getItem(AUTO_SPEAK_KEY) !== '0';
    var fallbackAudio = null;

    function playOnline(text) {
        try {
            if (fallbackAudio) fallbackAudio.pause();
            fallbackAudio = new Audio('https://dict.youdao.com/dictvoice?type=2&audio=' + encodeURIComponent(text));
            var p = fallbackAudio.play();
            if (p && p.catch) p.catch(function () { /* 网络不可用就静默 */ });
        } catch (e) { /* ignore */ }
    }

    function speak(text) {
        var w = String(text == null ? '' : text).trim();
        if (!w) return;
        if (!(window.speechSynthesis && typeof window.SpeechSynthesisUtterance === 'function')) {
            playOnline(w);
            return;
        }
        try {
            window.speechSynthesis.cancel();
            var u = new SpeechSynthesisUtterance(w);
            u.lang = 'en-US';
            u.rate = 0.9;
            var voices = window.speechSynthesis.getVoices() || [];
            for (var i = 0; i < voices.length; i++) {
                if (String(voices[i].lang || '').toLowerCase().indexOf('en') === 0) { u.voice = voices[i]; break; }
            }
            var started = false;
            u.onstart = function () { started = true; };
            u.onerror = function () { if (!started) playOnline(w); };
            window.speechSynthesis.speak(u);
            // 本地引擎装了却没有可用语音时不会触发任何事件，这里兜底走在线发音
            setTimeout(function () { if (!started) playOnline(w); }, 700);
        } catch (e) {
            playOnline(w);
        }
    }

    // ---------- 骨架 ----------
    app.innerHTML = '';
    var wrap = el('div', 'padding:2px 0;');
    var head = el('div', 'display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px;');
    head.appendChild(el('div', 'display:flex;gap:8px;align-items:center;', ''
        + '<span style="font-size:20px;">⌨️</span>'
        + '<div><div style="font-weight:600;font-size:16px;">打字练习 · 编程词汇</div>'
        + '<div style="font-size:12px;color:#888;">按「语法 → 算法 → 常用函数」三个阶段递进，每个账号独立记录进度</div></div>'));
    var headRight = el('div', 'flex:0 0 auto;display:flex;align-items:center;gap:10px;flex-wrap:wrap;');
    var speakToggle = el('label', 'font-size:12.5px;color:#666;display:inline-flex;align-items:center;gap:5px;cursor:pointer;',
        '<input type="checkbox" id="qw-auto-speak"' + (autoSpeak ? ' checked' : '') + '>' + escapeHTML('自动发音'));
    speakToggle.firstChild.onchange = function (e) {
        autoSpeak = e.target.checked;
        window.localStorage.setItem(AUTO_SPEAK_KEY, autoSpeak ? '1' : '0');
        if (autoSpeak) speak((words[pos] || {}).name);
    };
    headRight.appendChild(speakToggle);
    var rankLink = el('a', '', '🏆 排行榜');
    rankLink.setAttribute('href', '/qwerty/rank');
    rankLink.className = 'button rounded';
    headRight.appendChild(rankLink);
    head.appendChild(headRight);
    var dictBox = el('div', 'display:flex;flex-wrap:wrap;gap:16px;margin-bottom:18px;');
    dictBox.id = 'qw-dicts';
    var progBox = el('div', 'margin-bottom:18px;');
    var stage = el('div', '');
    wrap.appendChild(head);
    wrap.appendChild(dictBox);
    wrap.appendChild(progBox);
    wrap.appendChild(stage);
    app.appendChild(wrap);

    // ---------- 词库选择 ----------
    function renderDicts() {
        var groups = [];
        DICTS.forEach(function (d) {
            var g = null;
            for (var i = 0; i < groups.length; i++) if (groups[i].g === d.group) g = groups[i];
            if (!g) { g = { g: d.group, items: [] }; groups.push(g); }
            g.items.push(d);
        });
        dictBox.innerHTML = '';
        var body = el('div', 'display:flex;flex-wrap:wrap;gap:16px;flex:1;');
        groups.forEach(function (g) {
            var accent = (g.items[0] && g.items[0].color) || '#4D6BFE';
            var block = el('div', 'flex:1 1 260px;min-width:240px;');
            block.appendChild(el('div', 'font-size:13px;font-weight:700;color:#4a5568;margin:0 0 8px;'
                + 'padding:2px 0 2px 8px;border-left:3px solid ' + accent + ';line-height:1.15;', escapeHTML(g.g)));
            var inner = el('div', 'display:flex;flex-wrap:wrap;gap:8px;');
            g.items.forEach(function (d) {
                var active = d.key === cur;
                var p = PROGRESS[d.key];
                var total = (wordCache[d.key] || []).length;
                var done = p && total ? (p.pos + '/' + total) : (total ? ('0/' + total) : '');
                var btn = el('button', 'padding:8px 12px;border-radius:8px;cursor:pointer;font-size:13px;border:2px solid '
                    + (active ? d.color : '#e3e3e3') + ';background:' + (active ? d.color : '#fff')
                    + ';color:' + (active ? '#fff' : '#333') + ';',
                    escapeHTML(d.label) + '<span style="opacity:' + (active ? '.85' : '.55')
                    + ';margin-left:6px;font-size:11px;">' + escapeHTML(done) + '</span>');
                btn.type = 'button';
                btn.onclick = function () {
                    if (d.key === cur) return;
                    saveNow();
                    cur = d.key;
                    loadDict();
                };
                inner.appendChild(btn);
            });
            block.appendChild(inner);
            body.appendChild(block);
        });
        dictBox.appendChild(body);
    }

    // ---------- 进度条 ----------
    function totalOfCur() { return words.length || 0; }
    function pctNow() {
        var total = totalOfCur();
        return total ? Math.min(100, Math.round((pos / total) * 100)) : 0;
    }
    function renderProg() {
        var total = totalOfCur();
        var pct = pctNow();
        progBox.innerHTML = ''
            + '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">'
            + '<span style="font-size:13px;color:#666;">进度</span>'
            + '<span id="qw-prog-label" style="font-size:13px;color:#666;">' + pos + ' / ' + total + '（' + pct + '%）</span>'
            + '</div>'
            + '<div style="height:10px;background:#f0f0f0;border-radius:6px;overflow:hidden;">'
            + '<div id="qw-prog-bar" style="height:100%;width:' + pct + '%;background:linear-gradient(90deg,#4D6BFE,#22c55e);transition:width .3s;"></div>'
            + '</div>';
    }
    function updateProgBar() {
        var bar = document.getElementById('qw-prog-bar');
        var lab = document.getElementById('qw-prog-label');
        var total = totalOfCur();
        var pct = pctNow();
        if (bar) bar.style.width = pct + '%';
        if (lab) lab.textContent = pos + ' / ' + total + '（' + pct + '%）';
    }

    // ---------- 统计 ----------
    function currentAcc() {
        var total = serverBase('totalKey', 0) + totalKey;
        return total > 0 ? Math.round(((total - (serverBase('totalWrong', 0) + totalWrong)) / total) * 100) : 100;
    }
    function currentCpm() {
        if (!beginAt) return 0;
        var mins = (Date.now() - beginAt) / 60000;
        return mins > 0 ? Math.round((serverBase('totalKey', 0) + totalKey) / mins) : 0;
    }
    function renderStats() {
        var acc = document.getElementById('qw-acc');
        var cpm = document.getElementById('qw-cpm');
        var keys = document.getElementById('qw-keys');
        if (acc) acc.textContent = currentAcc() + '%';
        if (cpm) cpm.textContent = String(currentCpm());
        if (keys) keys.textContent = String(+serverBase('totalKey', 0) + totalKey);
        updateProgBar();
    }

    // ---------- 保存 ----------
    var saveTimer = null;
    var dirty = false;
    function markDirty() { dirty = true; scheduleSave(); }
    function scheduleSave() {
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = setTimeout(saveNow, 1200);
    }
    function post(url, body) {
        var data = [];
        Object.keys(body).forEach(function (k) {
            data.push(encodeURIComponent(k) + '=' + encodeURIComponent(body[k]));
        });
        return fetch(url, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                'X-Requested-With': 'XMLHttpRequest',
            },
            body: data.join('&'),
        }).then(function (r) { return r.json().catch(function () { return {}; }); });
    }
    function saveNow() {
        if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
        if (!dirty) return;
        dirty = false;
        var acc = currentAcc();
        var cpm = currentCpm();
        var bestCpm = Math.max(+serverBase('bestCpm', 0), cpm || 0);
        var bestAcc = Math.max(+serverBase('bestAcc', 0), acc || 0);
        var committedKey = +serverBase('totalKey', 0) + totalKey;
        var committedWrong = +serverBase('totalWrong', 0) + totalWrong;
        post('/qwerty/progress', {
            dict: cur, pos: pos,
            totalKey: committedKey, totalWrong: committedWrong,
            bestCpm: bestCpm, bestAcc: bestAcc,
            finished: finished ? 'true' : 'false',
        }).catch(function () { dirty = true; });
        // 同步基线并清空本会话增量，避免下次保存重复累加
        PROGRESS[cur] = {
            pos: pos, totalKey: committedKey, totalWrong: committedWrong,
            bestCpm: bestCpm, bestAcc: bestAcc, finished: finished,
        };
        totalKey = 0; totalWrong = 0; beginAt = 0;
    }
    window.addEventListener('beforeunload', saveNow);
    document.addEventListener('pagehide', saveNow);

    // ---------- 主舞台 ----------
    function renderStage() {
        var w = words[pos] || {};
        var trans = Array.isArray(w.trans) ? w.trans.join(' ') : (w.trans || '');
        var name = w.name || '';
        stage.innerHTML = ''
            + '<div style="border:1px solid #eee;border-radius:14px;padding:30px 24px;background:#fff;box-shadow:0 4px 20px rgba(0,0,0,.05);">'
            + '  <div style="text-align:center;">'
            + '    <div style="font-size:10px;letter-spacing:1px;color:#bbb;margin-bottom:14px;">请按顺序输入下方内容</div>'
            + '    <div id="qw-word" style="font-family:ui-monospace,Consolas,Menlo,monospace;font-size:34px;font-weight:600;color:#222;min-height:48px;letter-spacing:1px;word-break:break-all;"></div>'
            + '    <div id="qw-trans" style="color:#8a8f98;font-size:14px;margin-top:10px;min-height:20px;">' + escapeHTML(trans) + '</div>'
            + '    <div style="margin-top:12px;"><button type="button" class="button small rounded" id="qw-speak">🔊 听发音</button></div>'
            + '  </div>'
            + '  <div style="display:flex;justify-content:space-between;align-items:center;margin-top:26px;flex-wrap:wrap;gap:12px;">'
            + '    <div style="display:flex;gap:20px;font-size:13px;color:#555;flex-wrap:wrap;">'
            + '      <span>✅ 正确率 <b id="qw-acc" style="color:#22c55e;">' + currentAcc() + '%</b></span>'
            + '      <span>⚡ 速度 <b id="qw-cpm" style="color:#4D6BFE;">' + currentCpm() + '</b> CPM</span>'
            + '      <span>⌨️ 击键 <b id="qw-keys">' + (+serverBase('totalKey', 0) + totalKey) + '</b></span>'
            + '    </div>'
            + '    <div style="display:flex;gap:8px;align-items:center;">'
            + '      <button type="button" class="button small rounded" id="qw-reset">↺ 重新开始</button>'
            + '      <span style="font-size:12px;color:#aaa;">空格/符号需按 Shift ↑</span>'
            + '    </div>'
            + '  </div>'
            + '</div>';
        var wordBox = document.getElementById('qw-word');
        Array.prototype.forEach.call(name, function (ch) {
            var s = document.createElement('span');
            s.className = 'qw-char';
            s.textContent = ch;
            s.setAttribute('style', 'margin:0 1px;color:#c9cdd4;');
            wordBox.appendChild(s);
        });
        var rs = document.getElementById('qw-reset');
        if (rs) rs.onclick = onReset;
        var sp = document.getElementById('qw-speak');
        if (sp) sp.onclick = function () { speak((words[pos] || {}).name); };
        applyWordChars();
        if (autoSpeak) speak(w.name);   // 换到新词时自动发音
    }
    function applyWordChars() {
        var w = words[pos] || {};
        var transBox = document.getElementById('qw-trans');
        if (transBox) transBox.innerHTML = escapeHTML(Array.isArray(w.trans) ? w.trans.join(' ') : (w.trans || ''));
        var chars = stage.querySelectorAll('.qw-char');
        for (var i = 0; i < chars.length; i++) {
            if (i < curIdx) chars[i].style.cssText = 'margin:0 1px;color:#22c55e;';
            else if (i === curIdx) chars[i].style.cssText = 'margin:0 1px;color:#111;background:#db56ff33;border-radius:4px;';
            else chars[i].style.cssText = 'margin:0 1px;color:#c9cdd4;';
        }
    }

    function renderDone() {
        updateProgBar();
        var box = el('div', 'text-align:center;padding:40px 20px;border:1px solid #eee;border-radius:14px;background:#fff;margin-top:16px;', ''
            + '<div style="font-size:52px;">🎉</div>'
            + '<div style="font-size:22px;font-weight:600;margin:10px 0;">太棒了！本册内容已全部练完</div>'
            + '<div style="color:#888;margin-bottom:20px;">共 ' + words.length + ' 条，最终正确率 '
            + '<b style="color:#22c55e;">' + currentAcc() + '%</b></div>'
            + '<div style="display:flex;gap:10px;justify-content:center;">'
            + '<button type="button" class="button" id="qw-reset2">↺ 重新练习本册</button>'
            + '<a href="/qwerty/rank" class="button rounded">🏆 看看排行榜</a>'
            + '</div>');
        stage.appendChild(box);
        var rs = document.getElementById('qw-reset2');
        if (rs) rs.onclick = onReset;
    }

    // ---------- 词库加载 ----------
    function startDict(list) {
        words = list || [];
        var p = PROGRESS[cur];
        pos = +prog(p, 'pos', 0) || 0;
        finished = !!prog(p, 'finished', false);
        totalKey = 0; totalWrong = 0; beginAt = 0;
        curIdx = 0;
        renderDicts();
        if (finished) {
            renderProg();
            stage.innerHTML = '';
            renderDone();
            return;
        }
        renderProg();
        renderStage();
    }
    function loadDict() {
        var key = cur;
        if (wordCache[key]) { startDict(wordCache[key]); return; }
        loading = true;
        stage.innerHTML = '<div style="padding:30px;text-align:center;color:#999;">加载词库…</div>';
        fetch('/qwerty/data/' + encodeURIComponent(key), { credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function (res) {
                wordCache[key] = (res && res.words) || [];
                // 加载期间用户可能切走了词库，只有仍是当前词库才渲染
                if (cur === key) startDict(wordCache[key]);
            })
            .catch(function () {
                stage.innerHTML = '<div style="padding:30px;text-align:center;color:#c00;">词库加载失败，请刷新重试</div>';
            })
            .then(function () { loading = false; });
    }

    // ---------- 击键 ----------
    function onKey(e) {
        if (loading || finished) return;
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        var w = words[pos];
        if (!w || !w.name) return;
        if (e.key === 'Tab' || e.key === 'Escape') { e.preventDefault(); return; }
        if (e.key === 'Backspace') {
            if (curIdx > 0) curIdx--;
            e.preventDefault();
            applyWordChars();
            return;
        }
        if (e.key.length !== 1) return;
        if (!beginAt) beginAt = Date.now();
        var expected = w.name.charAt(curIdx);
        if (e.key === expected) {
            totalKey++;
            curIdx++;
            if (curIdx >= w.name.length) { completeWord(); return; }
        } else {
            totalKey++;
            totalWrong++;
        }
        renderStats();
        applyWordChars();
    }
    function completeWord() {
        pos++;
        if (pos >= words.length) {
            finished = true;
            markDirty();
            saveNow();
            renderProg();
            stage.innerHTML = '';
            renderDone();
            return;
        }
        curIdx = 0;
        renderStage();
        updateProgBar();
        markDirty();
    }

    function onReset() {
        if (!window.confirm('确定重新开始本词库吗？将清空本词的练习进度')) return;
        post('/qwerty/reset', { dict: cur }).then(function () {
            PROGRESS[cur] = {};
            pos = 0; finished = false;
            words = [];
            loadDict();
            toast('已重置本词库进度');
        });
    }

    document.addEventListener('keydown', onKey);
    renderDicts();
    loadDict();
}());
