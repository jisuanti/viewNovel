// ================= 配置区 =================
const SUPABASE_URL = 'https://opzllintslozjchwjcjn.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9wemxsaW50c2xvempjaHdqY2puIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM0NjQxNzksImV4cCI6MjEwOTA0MDE3OX0.jrPeGJqWj2oN4hiqjNoSfEsY-U2g06SSEOwmdK6PbAg';

// 开屏配置来自 280 班网站（同一 GitHub Pages 域名），只读取公开的 intro_config
const INTRO_SB_URL = 'https://gbktpjnitqpwomcprrol.supabase.co';
const INTRO_SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imdia3Rwam5pdHFwd29tY3Bycm9sIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODM0MTk2NDIsImV4cCI6MjA5ODk5NTY0Mn0.TIp9NAdDRZrI16Jq_no7Ga9EpX7ooc6b5Ck7r-sNqww';
const INTRO_CACHE_KEY = 'vn_intro_config_cache';

// ===== 人机验证（hCaptcha）=====
// 填入你在 hCaptcha 申请的 Sitekey 后即启用人机验证。留空 = 不启用，登录注册不发送 token。
// 务必同时在 Supabase 控制台：Authentication → Bot and Abuse Protection → 开启 CAPTCHA，
// 提供商选 hCaptcha，并填入 Secret Key，否则前端 token 不会被服务端校验。
// 申请地址：https://dashboard.hcaptcha.com
// 注意：若这里留空，但 Supabase 端仍开启了 CAPTCHA，登录会被服务端拒绝并提示“人机验证失败”。
const HCAPTCHA_SITEKEY = 'db3438ca-83e2-40e6-9e92-f40030e249c6';

const DEFAULT_AVATAR = 'https://ui-avatars.com/api/?name=User&background=333&color=fff&size=128';
const IMG_HOST_HINT = 'https://img.remit.ee/image-to-url';

// ================= 全局变量（只在第一段声明一次） =================
let supabaseClient = null;
let currentUser = null;
let localStoriesCache = [];
let globalProfilesCache = {};
let _dragging = false;
let _linking = false;

let currentManageId = null, currentChapterId = null, currentDetailStory = null;
let _lastRoutedHash = '';

let toastTimer;
let confirmCallback = null;
let confirmCancelCallback = null;

let currNodeId = null, isTyping = false, typeTimer = null, chIdx = 0, txt = "", hist = [], isAuto = false, isSkip = false, autoT = null, skipT = null, playStoryId = null, playChap = null, _lastSpeaker = '';
let currentVars = [];

let currentSpriteCharId = null;
let isDrawing = false, brushColor = '#2E8B57';
let bgmFadeTimer = null;
let currentBgmUrl = "";

// ================= 工具函数 =================
function safeGetLocal(k){try{return localStorage.getItem(k)}catch(e){return null}}
function safeSetLocal(k,v){try{localStorage.setItem(k,v)}catch(e){}}
function safeBind(id,e,f){const el=document.getElementById(id);if(el)el[e]=f}
function escapeHtml(s){return String(s==null?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function splitConditions(str) {
    if (str == null) return [];
    return String(str).split(/[,，、;；]/).map(s => s.trim()).filter(Boolean);
}
function simpleHash(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) {
        h = ((h << 5) - h + str.charCodeAt(i)) | 0;
    }
    return h.toString(36);
}

// ================= 状态管理 =================
function _loadStateMap() {
    try { return JSON.parse(localStorage.getItem('vn_play_state') || '{}') || {}; } catch(e) { return {}; }
}
function _saveStateMap(map) {
    try { localStorage.setItem('vn_play_state', JSON.stringify(map)); } catch(e) {}
}
function loadPlayState(storyId) {
    const map = _loadStateMap();
    const ps = map[storyId] || {};
    return {
        pendingEntry: typeof ps.pendingEntry === 'string' ? ps.pendingEntry : '',
        vars: Array.isArray(ps.vars) ? [...ps.vars] : []
    };
}
function savePlayState(storyId, state) {
    const map = _loadStateMap();
    map[storyId] = {
        pendingEntry: state.pendingEntry || '',
        vars: Array.isArray(state.vars) ? state.vars : []
    };
    _saveStateMap(map);
}
function clearPlayState(storyId) {
    const map = _loadStateMap();
    delete map[storyId];
    _saveStateMap(map);
}

function getResumePoints() {
    try { return JSON.parse(localStorage.getItem('vn_resume_points') || '{}') || {}; } catch(e) { return {}; }
}
function saveResumePoint(storyId, data) {
    try {
        const map = getResumePoints();
        const existing = map[storyId] || {}; 
        map[storyId] = { ...existing, ...data, timestamp: Date.now() };
        localStorage.setItem('vn_resume_points', JSON.stringify(map));
    } catch(e) {}
}
function clearResumePoint(storyId) {
    try {
        const map = getResumePoints();
        delete map[storyId];
        localStorage.setItem('vn_resume_points', JSON.stringify(map));
    } catch(e) {}
}

function getBranchHistory(storyId) {
    try { return JSON.parse(localStorage.getItem('vn_branch_history_' + storyId) || '[]'); } catch(e) { return []; }
}
function saveBranchHistory(storyId, history) {
    try { localStorage.setItem('vn_branch_history_' + storyId, JSON.stringify(history)); } catch(e) {}
}

function formatTime(ts) {
    if (!ts || typeof ts !== 'number') return '';
    const diff = Date.now() - ts;
    if (diff < 60000) return '刚刚';
    if (diff < 3600000) return `${Math.floor(diff/60000)} 分钟前`;
    if (diff < 86400000) return `${Math.floor(diff/3600000)} 小时前`;
    if (diff < 604800000) return `${Math.floor(diff/86400000)} 天前`;
    const d = new Date(ts);
    return `${d.getMonth()+1}月${d.getDate()}日`;
}

function saveReadProgress() {
    if (window._isPreview) return; 
    if (!playStoryId || !playChap || !currNodeId) return;
    const s = getStories().find(x => x.id === playStoryId);
    if (!s) return;
    const ps = loadPlayState(playStoryId);
    ps.vars = [...currentVars];
    savePlayState(playStoryId, ps);

    const bgLayer = document.getElementById('bg-layer');
    const bgImage = bgLayer ? (bgLayer.style.backgroundImage || '') : '';
    const figures = {};
    ['left', 'center', 'right'].forEach(pos => {
        const f = document.getElementById('figure-layer-' + pos);
        figures[pos] = (f && f.style.display !== 'none' && f.src)
            ? { src: f.src, x: Number(f.dataset.figX || 50), y: Number(f.dataset.figY || 0), scale: Number(f.dataset.figScale || 1), charId: f.dataset.charId || '' }
            : null;
    });
    const bgmEl = document.getElementById('bgm-player');
    const bgm = bgmEl ? (bgmEl.src || '') : '';

    saveResumePoint(playStoryId, {
        chapterId: playChap.id,
        nodeId: currNodeId,
        pendingEntry: ps.pendingEntry || '',
        vars: [...currentVars],
        title: s.title || '',
        cover: s.cover || '',
        chapterTitle: playChap.title || '',
        bgImage,
        figures,
        bgm
    });

    if (currentUser && supabaseClient) {
        const p = globalProfilesCache[currentUser.id] || {};
        let rv = p.recent_views || [];
        if (!Array.isArray(rv)) rv = [];
        
        rv = rv.filter(x => x.storyId !== playStoryId);
        rv.unshift({ 
            storyId: playStoryId, 
            chapterId: playChap.id, 
            chapterTitle: playChap.title || '未知章节', 
            timestamp: Date.now() 
        });
        if (rv.length > 20) rv = rv.slice(0, 20); 

        supabaseClient.from('profiles').update({ recent_views: rv }).eq('id', currentUser.id).then(({error}) => {
            if (!error) {
                if (!globalProfilesCache[currentUser.id]) globalProfilesCache[currentUser.id] = {};
                globalProfilesCache[currentUser.id].recent_views = rv;
            }
        });
    }
}

// ================= BGM 管理 =================
function stopBgmForce() {
    clearInterval(bgmFadeTimer);
    const audio = document.getElementById('bgm-player');
    if (audio) {
        audio.pause();
        audio.src = '';
        audio.volume = 1;
    }
    currentBgmUrl = "";
}

function playBgmWithFade(url) {
    const audio = document.getElementById('bgm-player');
    if (!audio) return;
    
    if (!url) {
        if (audio.paused) return;
        clearInterval(bgmFadeTimer);
        let vol = audio.volume;
        bgmFadeTimer = setInterval(() => {
            vol -= 0.1;
            if (vol <= 0) {
                vol = 0;
                clearInterval(bgmFadeTimer);
                audio.pause();
                audio.src = '';
                audio.volume = 1; 
                currentBgmUrl = "";
            }
            audio.volume = vol;
        }, 30);
        return;
    }

    if (currentBgmUrl === url && !audio.paused) return;

    clearInterval(bgmFadeTimer);

    if (audio.src && !audio.paused) {
        let vol = audio.volume;
        bgmFadeTimer = setInterval(() => {
            vol -= 0.1;
            if (vol <= 0) {
                vol = 0;
                clearInterval(bgmFadeTimer);
                audio.pause();
                _startNewBgm(url);
            }
            audio.volume = vol;
        }, 30);
    } else {
        _startNewBgm(url);
    }
}

function _startNewBgm(url) {
    const audio = document.getElementById('bgm-player');
    audio.src = url;
    audio.volume = 0;
    audio.play().catch(()=>{});
    currentBgmUrl = url;
    
    let vol = 0;
    let fadeIn = setInterval(() => {
        vol += 0.1;
        if (vol >= 0.8) {
            vol = 0.8;
            clearInterval(fadeIn);
        }
        audio.volume = vol;
    }, 30);
}

// ================= 音效（SFX）管理 =================
function stopSfx() {
    const audio = document.getElementById('sfx-player');
    if (!audio) return;
    try { audio.pause(); audio.currentTime = 0; } catch (e) {}
    audio.src = '';
}
function playSfx(url, vol, loop) {
    const audio = document.getElementById('sfx-player');
    if (!audio || !url) return;
    audio.loop = !!loop;
    audio.volume = (typeof vol === 'number' && !isNaN(vol)) ? Math.max(0, Math.min(1, vol)) : 1;
    audio.src = url;
    audio.currentTime = 0;
    audio.play().catch(() => {});
}
// 上传音频资源（登录→云端 storage；未登录→base64）。仅供音效节点使用，不改动原有 BGM 逻辑。
async function _uploadAudioAsset(file) {
    if (supabaseClient && currentUser) {
        const rawName = file.name;
        const ext = rawName.substring(rawName.lastIndexOf('.'));
        const baseName = rawName.substring(0, rawName.lastIndexOf('.'));
        const safeBase = baseName.replace(/[^a-zA-Z0-9_\-]/g, '_');
        const safeFileName = safeBase + ext;
        showToast("上传中...");
        const { data, error } = await supabaseClient.storage.from('audio').upload(`sfx_${Date.now()}_${safeFileName}`, file);
        if (error) throw error;
        return supabaseClient.storage.from('audio').getPublicUrl(data.path).data.publicUrl;
    } else {
        const base64 = await new Promise((resolve, reject) => {
            const r = new FileReader(); r.onload = ev => resolve(ev.target.result); r.onerror = reject; r.readAsDataURL(file);
        });
        if (base64.length > 3 * 1024 * 1024) throw new Error('文件过大（>3MB），请登录后上传或填写音频 URL');
        return base64;
    }
}

// ================= 立绘动画工具（Galgame 风格动作） =================
const FIGURE_ANIM_CLASSES = ['fig-anim-fade','fig-anim-zoom-in','fig-anim-zoom-out','fig-anim-slide-left','fig-anim-slide-right','fig-anim-shake','fig-anim-bounce','fig-anim-float','fig-anim-flip','fig-anim-blinds','fig-anim-glitch','fig-anim-exit'];
function _applyFigureAnim(el, anim) {
    if (!el) return;
    el.classList.remove.apply(el.classList, FIGURE_ANIM_CLASSES);
    el.style.opacity = 1;
    if (!anim || anim === 'none') return;
    const cls = 'fig-anim-' + anim;
    void el.offsetWidth; // 强制重排以重启动画
    el.classList.add(cls);
    if (anim !== 'float') {
        const onEnd = () => { el.removeEventListener('animationend', onEnd); el.classList.remove(cls); };
        el.addEventListener('animationend', onEnd);
        setTimeout(() => el.classList.remove(cls), 1200); // 兜底，防止动画未触发时残留
    }
}

// ================= 通知系统 =================
function _notifKey() { return 'vn_notifications_' + (currentUser ? currentUser.id : 'guest'); }
function loadNotifications() {
    try { return JSON.parse(localStorage.getItem(_notifKey()) || '[]') || []; } catch(e) { return []; }
}
function saveNotifications(list) {
    try { localStorage.setItem(_notifKey(), JSON.stringify(list)); } catch(e) {}
}
function updateNotifBadge() {
    const btn = document.getElementById('notif-btn');
    const badge = document.getElementById('notif-badge');
    if (!btn || !badge) return;
    if (!currentUser) { btn.style.display = 'none'; badge.style.display = 'none'; return; }
    btn.style.display = 'inline-block';
    const list = loadNotifications();
    const unread = list.filter(n => !n.read).length;
    if (unread > 0) {
        badge.innerText = unread > 99 ? '99+' : unread;
        badge.style.display = 'block';
    } else {
        badge.style.display = 'none';
    }
}

async function detectStoryNotifications() {
    if (!supabaseClient || !currentUser) return;
    try {
        const { data: follows, error: fErr } = await supabaseClient.from('follows').select('following_id').eq('follower_id', currentUser.id);
        if (fErr) return;
        const followingSet = new Set((follows || []).map(f => f.following_id));
        if (followingSet.size === 0) return;

        const seenKey = 'vn_seen_stories_' + currentUser.id;
        let seen = {};
        try { seen = JSON.parse(localStorage.getItem(seenKey) || '{}') || {}; } catch(e) { seen = {}; }
        const isFirstTime = Object.keys(seen).length === 0;

        const newNotifs = [];

        for (const story of localStoriesCache) {
            if (!story.user_id || story.user_id === currentUser.id) continue;
            if (!followingSet.has(story.user_id)) continue;
            if (story.is_draft === true) continue;

            const hash = simpleHash(JSON.stringify({
                title: story.title,
                intro: story.intro,
                cover: story.cover,
                tags: story.tags,
                chapters: (story.chapters || []).map(c => ({ id: c.id, title: c.title, nodeCount: (c.nodes || []).length }))
            }));

            const prev = seen[story.id];
            if (!prev) {
                if (!isFirstTime) {
                    newNotifs.push({
                        id: 'notif_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
                        type: 'new_story',
                        storyId: story.id,
                        storyTitle: story.title || '未命名',
                        authorId: story.user_id,
                        authorName: (globalProfilesCache[story.user_id] && globalProfilesCache[story.user_id].username) || story.author || '未知',
                        authorAvatar: (globalProfilesCache[story.user_id] && globalProfilesCache[story.user_id].avatar_url) || story.author_avatar || DEFAULT_AVATAR,
                        time: Date.now(),
                        read: false
                    });
                }
            } else if (prev.hash !== hash) {
                newNotifs.push({
                    id: 'notif_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
                    type: 'story_updated',
                    storyId: story.id,
                    storyTitle: story.title || '未命名',
                    authorId: story.user_id,
                    authorName: (globalProfilesCache[story.user_id] && globalProfilesCache[story.user_id].username) || story.author || '未知',
                    authorAvatar: (globalProfilesCache[story.user_id] && globalProfilesCache[story.user_id].avatar_url) || story.author_avatar || DEFAULT_AVATAR,
                    time: Date.now(),
                    read: false
                });
            }
            seen[story.id] = { hash };
        }

        try { localStorage.setItem(seenKey, JSON.stringify(seen)); } catch(e) {}

        if (newNotifs.length > 0) {
            const existing = loadNotifications();
            const filtered = existing.filter(e => !newNotifs.some(n => n.storyId === e.storyId && n.type === e.type && !e.read));
            const merged = [...newNotifs, ...filtered].slice(0, 100);
            saveNotifications(merged);
            updateNotifBadge();
        }
    } catch(e) {
        console.error("detectStoryNotifications error:", e);
    }
}

function renderNotifContent() {
    const list = loadNotifications();
    const container = document.getElementById('modal-content');
    if (!container) return;
    let html = '';
    if (list.length === 0) {
        html = '<div style="text-align:center; padding:30px; color:#888;">暂无通知</div>';
    } else {
        html = '<div style="max-height:60vh; overflow-y:auto; padding-right:5px;">';
        list.forEach(n => {
            const typeText = n.type === 'new_story' ? '发布了新作品' : '更新了作品';
            const avatar = n.authorAvatar || DEFAULT_AVATAR;
            html += `
                <div style="display:flex; gap:10px; padding:12px 5px; border-bottom:1px solid #333; cursor:pointer; ${n.read ? 'opacity:0.6;' : ''}" onclick="handleNotifClick('${n.id}', '${n.storyId}')">
                    <img src="${avatar}" style="width:40px;height:40px;border-radius:50%;object-fit:cover;flex-shrink:0;">
                    <div style="flex:1; min-width:0;">
                        <div style="color:#fff; font-size:0.9rem; line-height:1.4;"><b>${escapeHtml(n.authorName)}</b> ${typeText} <span style="color:#c0a062;">《${escapeHtml(n.storyTitle)}》</span></div>
                        <div style="color:#666; font-size:0.75rem; margin-top:4px;">${formatTime(n.time)}</div>
                    </div>
                    ${!n.read ? '<span style="width:8px;height:8px;background:#ff4d4f;border-radius:50%;flex-shrink:0;margin-top:6px;"></span>' : ''}
                </div>
            `;
        });
        html += '</div>';
        if (list.some(n => !n.read)) {
            html += `<button class="glass-btn" style="width:100%; margin-top:10px; font-size:0.85rem; padding:8px;" onclick="markAllNotifsRead()">全部标记已读</button>`;
        }
    }
    container.innerHTML = html;
}

function openNotifPanel() {
    if (!currentUser) return showToast("请先登录");
    const titleEl = document.getElementById('modal-title');
    if (titleEl) titleEl.innerText = '通知';
    renderNotifContent();
    const btn = document.getElementById('modal-confirm-btn');
    if (btn) { btn.innerText = '关闭'; btn.onclick = () => closeModal(); }
    document.getElementById('modal-overlay').classList.add('active');
}

function markAllNotifsRead() {
    const list = loadNotifications();
    list.forEach(n => n.read = true);
    saveNotifications(list);
    updateNotifBadge();
    renderNotifContent();
}

function handleNotifClick(notifId, storyId) {
    const list = loadNotifications();
    const n = list.find(x => x.id === notifId);
    if (n) { n.read = true; saveNotifications(list); updateNotifBadge(); }
    closeModal();
    if (storyId) location.hash = `#detail/${storyId}`;
}

async function openFollowList(type) {
    if (!currentUser) return showToast("请先登录");
    if (!supabaseClient) return showToast("云端未连接");

    const parts = window.location.hash.split('/');
    let targetId = parts[1];
    if (targetId === 'me') targetId = currentUser.id;
    if (!targetId) return;

    showToast("加载中...");
    let ids = [];
    try {
        if (type === 'following') {
            const { data, error } = await supabaseClient.from('follows').select('following_id').eq('follower_id', targetId);
            if (error) throw error;
            ids = (data || []).map(r => r.following_id);
        } else {
            const { data, error } = await supabaseClient.from('follows').select('follower_id').eq('following_id', targetId);
            if (error) throw error;
            ids = (data || []).map(r => r.follower_id);
        }
    } catch(e) {
        return showToast("加载失败：" + (e.message || '请检查网络'));
    }

    const title = type === 'following' ? '关注列表' : '粉丝列表';

    if (ids.length === 0) {
        const titleEl = document.getElementById('modal-title');
        if (titleEl) titleEl.innerText = title;
        const container = document.getElementById('modal-content');
        if (container) container.innerHTML = '<div style="padding:30px; text-align:center; color:#888;">暂无</div>';
        const btn = document.getElementById('modal-confirm-btn');
        if (btn) { btn.innerText = '关闭'; btn.onclick = () => closeModal(); }
        document.getElementById('modal-overlay').classList.add('active');
        return;
    }

    let profileMap = {};
    try {
        const { data: profiles } = await supabaseClient.from('profiles').select('*').in('id', ids);
        (profiles || []).forEach(p => { profileMap[p.id] = p; });
    } catch(e) {}

    let html = '<div style="max-height:55vh; overflow-y:auto; padding-right:5px;">';
    ids.forEach(id => {
        const p = profileMap[id] || {};
        const name = p.username || '未知用户';
        const avatar = p.avatar_url || DEFAULT_AVATAR;
        html += `
            <div style="display:flex; align-items:center; gap:12px; padding:10px 5px; border-bottom:1px solid #333; cursor:pointer; transition:0.2s;" onmouseover="this.style.background='rgba(192,160,98,0.1)'" onmouseout="this.style.background=''" onclick="closeModal(); location.hash='#profile/${id}'">
                <img src="${avatar}" style="width:44px;height:44px;border-radius:50%;object-fit:cover;flex-shrink:0;">
                <div style="flex:1; color:#fff; font-weight:bold; word-break:break-word;">${escapeHtml(name)}</div>
                <span style="color:#c0a062; font-size:1.1rem;">›</span>
            </div>
        `;
    });
    html += '</div>';

    const titleEl = document.getElementById('modal-title');
    if (titleEl) titleEl.innerText = title;
    const container = document.getElementById('modal-content');
    if (container) container.innerHTML = html;
    const btn = document.getElementById('modal-confirm-btn');
    if (btn) { btn.innerText = '关闭'; btn.onclick = () => closeModal(); }
    document.getElementById('modal-overlay').classList.add('active');
}

function displayAuthorOf(story) {
    if (story && story.user_id && globalProfilesCache[story.user_id] && globalProfilesCache[story.user_id].username) {
        const p = globalProfilesCache[story.user_id];
        return { name: p.username, avatar: p.avatar_url || DEFAULT_AVATAR };
    }
    return { name: (story && story.author) || '未知', avatar: (story && story.author_avatar) || DEFAULT_AVATAR };
}

// ================= 初始化与账号 =================
function initApp() {
    const statusEl = document.getElementById('cloud-status');
    let raw = safeGetLocal('vn_stories');
    if (raw) { try { localStoriesCache = JSON.parse(raw); } catch(e) {} }

    if (localStoriesCache.length === 0) {
        localStoriesCache = [getDefaultStory()];
        safeSetLocal('vn_stories', JSON.stringify(localStoriesCache));
    }

    const doRoute = () => {
        if (!window._initialRouted) {
            window._initialRouted = true;
            router();
        }
    };

    const bootCloud = () => {
        try {
            supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
            if(statusEl) { statusEl.innerText = '连接云端中...'; statusEl.style.color = '#c0a062'; }
            try {
                supabaseClient.auth.onAuthStateChange((event, session) => {
                    if (session && session.user) currentUser = session.user;
                    else if (event === 'SIGNED_OUT') currentUser = null;
                    updateAuthUI();
                });
            } catch(e) { /* 旧版本 supabase-js 可能不支持，忽略 */ }
            checkSession().then(doRoute).catch(doRoute);
            setTimeout(() => { if (!window._initialRouted) doRoute(); }, 3000);
        } catch(e) {
            if(statusEl) statusEl.innerText = '本地模式';
            updateAuthUI();
            doRoute();
        }
    };

    if (typeof window.supabase !== 'undefined') {
        bootCloud();
    } else {
        // CDN 加载失败时再补一次本地副本，避免被误判成游客状态
        const s = document.createElement('script');
        s.src = './supabase.js';
        s.onload = () => {
            if (typeof window.supabase !== 'undefined') bootCloud();
            else { if(statusEl) statusEl.innerText = '本地模式'; updateAuthUI(); doRoute(); }
        };
        s.onerror = () => {
            if(statusEl) statusEl.innerText = '本地模式';
            updateAuthUI();
            doRoute();
        };
        document.head.appendChild(s);
    }

    safeBind('confirm-ok-btn', 'onclick', handleConfirmOk);

    safeBind('btn-check-update', 'onclick', manualCheckUpdate);
    if (window.AndroidBridge && typeof AndroidBridge.checkUpdateManually === 'function') {
        const b = document.getElementById('btn-check-update');
        if (b) b.style.display = 'inline-block';
    }
}

function manualCheckUpdate() {
    if (window.AndroidBridge && typeof AndroidBridge.checkUpdateManually === 'function') {
        AndroidBridge.checkUpdateManually();
    }
}

// ===== 应用更新弹窗（APK 原生调用） =====
function showAppUpdateDialog(info) {
    info = info || {};
    window._appUpdateInfo = info;
    const ov = document.getElementById('app-update-overlay');
    if (!ov) return;
    const latest = !!info.latest;
    const kicker = document.getElementById('app-update-kicker');
    const title = document.getElementById('app-update-title');
    const ver = document.getElementById('app-update-version');
    const notes = document.getElementById('app-update-notes');
    const go = document.getElementById('app-update-go');
    const later = document.getElementById('app-update-later');
    if (kicker) kicker.innerText = latest ? 'OUR NOVEL · 已是最新' : 'OUR NOVEL · 新版本';
    if (title) title.innerText = latest ? '已是最新版本' : '发现新版本';
    if (ver) ver.innerText = info.versionName ? ('v' + info.versionName) : '';
    if (notes) notes.innerText = info.notes || '有新版本可用，建议更新以获得最新功能与修复。';
    if (go) go.style.display = latest ? 'none' : '';
    if (later) later.innerText = latest ? '关闭' : '稍后再说';
    ov.classList.add('active');
}

function dismissAppUpdate() {
    const ov = document.getElementById('app-update-overlay');
    if (ov) ov.classList.remove('active');
    const info = window._appUpdateInfo || {};
    if (!info.latest && info.versionCode && window.AndroidBridge
        && typeof AndroidBridge.dismissUpdate === 'function') {
        AndroidBridge.dismissUpdate(Number(info.versionCode));
    }
}

function startAppUpdate() {
    const info = window._appUpdateInfo || {};
    const ov = document.getElementById('app-update-overlay');
    if (ov) ov.classList.remove('active');
    if (info.url && window.AndroidBridge && typeof AndroidBridge.downloadUpdate === 'function') {
        AndroidBridge.downloadUpdate(info.url);
    }
}

function getDefaultStory() {
    let map = new Array(1600).fill('transparent');
    for (let y = 0; y < 40; y++) { for (let x = 0; x < 40; x++) { let idx = y * 40 + x; if (x < 20) map[idx] = '#2E8B57'; if (x >= 25) map[idx] = '#4682B4'; if (x >= 15 && x < 25 && y > 20) map[idx] = '#4682B4'; if (x >= 20 && x < 25 && y <= 20) map[idx] = '#2E8B57'; } }
    return { id: 'story_1793443325138', title: 'Rainative', author: '寒流偏暖', author_avatar: DEFAULT_AVATAR, intro: '...', status: 'private', cover: '...', tags: [], chapters: [], characters: [], plots: [], wiki: [], relationships: [], mapGrid: map, is_draft: true };
}

async function checkSession() {
    if(!supabaseClient) return;
    try {
        const { data: { session } } = await supabaseClient.auth.getSession();
        if (session) { currentUser = session.user; }
        updateAuthUI();

        const statusEl = document.getElementById('cloud-status');
        if(statusEl) { statusEl.innerText = '已连接云端'; statusEl.style.color = '#52c41a'; }

        try {
            const { data: profiles } = await supabaseClient.from('profiles').select('*');
            if (profiles) { profiles.forEach(p => { globalProfilesCache[p.id] = p; }); }
        } catch(e) {}

        updateAuthUI();
        syncOwnStoriesAuthor();
        await pullFromCloud();
        if (window._initialRouted && !(window.location.hash || '').startsWith('#play')) {
            router();
        }
    } catch(e) {
        updateAuthUI();
        const statusEl = document.getElementById('cloud-status');
        if(statusEl) statusEl.innerText = '连接失败';
    }
}

// ===== hCaptcha 人机验证辅助 =====
let _hcaptchaLoadedPromise = null;
let _hcaptchaWidgetId = null;
function loadHcaptcha() {
    if (_hcaptchaLoadedPromise) return _hcaptchaLoadedPromise;
    _hcaptchaLoadedPromise = new Promise((resolve) => {
        if (window.hcaptcha) return resolve(window.hcaptcha);
        const s = document.createElement('script');
        s.src = 'https://js.hcaptcha.com/1/api.js?render=explicit';
        s.async = true; s.defer = true;
        s.onload = () => resolve(window.hcaptcha);
        s.onerror = () => { _hcaptchaLoadedPromise = null; resolve(null); };
        document.head.appendChild(s);
    });
    return _hcaptchaLoadedPromise;
}

async function renderHcaptchaWidget() {
    if (!HCAPTCHA_SITEKEY) return;
    const container = document.getElementById('hcaptcha-widget');
    if (!container) return;
    container.style.display = 'flex';
    container.innerHTML = '';
    const hc = await loadHcaptcha();
    if (!hc || !hc.render) { showToast('人机验证加载失败，请检查网络后重试'); return; }
    window._captchaToken = '';
    try {
        _hcaptchaWidgetId = hc.render('#hcaptcha-widget', {
            sitekey: HCAPTCHA_SITEKEY,
            theme: 'dark',
            callback: (token) => { window._captchaToken = token || ''; },
            'expired-callback': () => { window._captchaToken = ''; },
            'chalexpired-callback': () => { window._captchaToken = ''; },
            'error-callback': () => { window._captchaToken = ''; }
        });
    } catch (e) { /* 重复渲染忽略 */ }
}

function openAuthModal() {
    const el = document.getElementById('auth-overlay');
    if (el) el.classList.add('active');
    if (HCAPTCHA_SITEKEY) {
        window._captchaToken = '';
        setTimeout(renderHcaptchaWidget, 60); // 等弹窗显示后再渲染，避免容器尺寸为 0
    }
}

async function handleAuth(type) {
    if(!supabaseClient) return showToast("云端未连接");
    const email = (document.getElementById('auth-email').value || '').trim();
    const password = document.getElementById('auth-password').value || '';
    if(!email || !password) return showToast("请填写完整的邮箱和密码");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showToast("邮箱格式不正确");
    if (password.length < 6) return showToast("密码至少需要 6 位");

    let captchaToken = '';
    if (HCAPTCHA_SITEKEY) {
        captchaToken = (window._captchaToken || '') || (window.hcaptcha && _hcaptchaWidgetId != null ? window.hcaptcha.getResponse(_hcaptchaWidgetId) : '');
        if (!captchaToken) { showToast('请先完成人机验证'); return; }
    }
    const authOptions = HCAPTCHA_SITEKEY ? { captchaToken } : {};

    try {
        let res = type === 'login'
            ? await supabaseClient.auth.signInWithPassword({ email, password, options: authOptions })
            : await supabaseClient.auth.signUp({ email, password, options: authOptions });
        if (res.error) throw res.error;

        if (type === 'signup' && res.data && !res.data.session) {
            showToast("注册成功！请前往邮箱点击验证链接后再登录");
            document.getElementById('auth-overlay').classList.remove('active');
            return;
        }

        showToast(type === 'login' ? "登录成功" : "注册成功");
        document.getElementById('auth-overlay').classList.remove('active');

        if (res.data.user) {
            currentUser = res.data.user;
            updateAuthUI();
            await checkSession();
            if (type === 'signup') openProfileModal(true);
        }
    } catch(e) {
        console.error("Auth error:", e);
        const msg = (e && e.message) || String(e);
        if (msg.includes('Failed to fetch') || msg.toLowerCase().includes('network')) showToast("网络连接失败！请检查网络或开启代理/VPN");
        else if (msg.includes('Invalid login credentials')) showToast("邮箱或密码错误，或账号尚未注册");
        else if (msg.includes('Email not confirmed')) showToast("邮箱尚未验证，请先到邮箱点击验证链接");
        else if (msg.includes('already registered') || msg.includes('User already registered')) showToast("该邮箱已注册，请直接登录");
        else if (/captcha/i.test(msg)) showToast('人机验证失败，请重试');
        else showToast("操作失败：" + msg);
    } finally {
        if (HCAPTCHA_SITEKEY && window.hcaptcha && _hcaptchaWidgetId != null) {
            try { window.hcaptcha.reset(_hcaptchaWidgetId); } catch (err) {}
            window._captchaToken = '';
        }
    }
}

async function handleLogout() {
    if(supabaseClient) await supabaseClient.auth.signOut();
    currentUser = null;
    document.getElementById('user-profile-area').style.display = 'none';
    document.getElementById('logout-btn').style.display = 'none';
    document.getElementById('auth-btn').style.display = 'block';
    document.getElementById('profile-overlay').classList.remove('active');
    const notifBtn = document.getElementById('notif-btn');
    if (notifBtn) notifBtn.style.display = 'none';
    if ((window.location.hash || '').startsWith('#profile')) location.hash = '#workspace';
    renderWorkspace(); await pullFromCloud();
    showToast("已退出登录");
}

function updateAuthUI() {
    const notifBtn = document.getElementById('notif-btn');
    if (currentUser) {
        document.getElementById('auth-btn').style.display = 'none';
        document.getElementById('user-profile-area').style.display = 'flex';
        document.getElementById('logout-btn').style.display = 'block';

        const profile = globalProfilesCache[currentUser.id];
        const savedAvatar = (profile && profile.avatar_url) ? profile.avatar_url : (safeGetLocal('user_avatar_' + currentUser.id) || DEFAULT_AVATAR);
        const savedName = (profile && profile.username) ? profile.username : (safeGetLocal('user_name_' + currentUser.id) || '未命名用户');

        document.getElementById('nav-avatar').src = savedAvatar;
        document.getElementById('nav-username').innerText = savedName;

        if (notifBtn) notifBtn.style.display = 'inline-block';
        updateNotifBadge();
    } else {
        document.getElementById('user-profile-area').style.display = 'none';
        document.getElementById('logout-btn').style.display = 'none';
        document.getElementById('auth-btn').style.display = 'block';
        if (notifBtn) notifBtn.style.display = 'none';
    }
}

function openProfileModal(isForced = false) {
    if (currentUser) {
        const profile = globalProfilesCache[currentUser.id];
        const currentName = profile ? profile.username : safeGetLocal('user_name_' + currentUser.id);
        const currentAvatar = profile ? profile.avatar_url : safeGetLocal('user_avatar_' + currentUser.id);
        const currentBio = profile ? profile.bio : safeGetLocal('user_bio_' + currentUser.id);

        document.getElementById('profile-name-input').value = currentName || '';
        document.getElementById('profile-avatar-input').value = currentAvatar || '';
        document.getElementById('profile-bio-input').value = currentBio || '';
        document.getElementById('profile-avatar').src = currentAvatar || DEFAULT_AVATAR;
    }

    const titleEl = document.getElementById('profile-modal-title');
    const cancelBtn = document.getElementById('profile-cancel-btn');

    if (isForced) {
        titleEl.innerText = '欢迎加入！请完善您的资料';
        cancelBtn.style.display = 'none';
    } else {
        titleEl.innerText = '编辑个人资料';
        cancelBtn.style.display = 'block';
    }

    document.getElementById('profile-overlay').classList.add('active');
}

async function saveProfile() {
    const newName = document.getElementById('profile-name-input').value.trim();
    let newAvatar = document.getElementById('profile-avatar-input').value.trim();
    const newBio = document.getElementById('profile-bio-input').value.trim();

    if (!newName) return showToast("昵称不能为空！");
    if (!currentUser) return;

    if (!newAvatar) newAvatar = `https://ui-avatars.com/api/?name=${encodeURIComponent(newName)}&background=random&color=fff&size=128`;

    safeSetLocal('user_name_' + currentUser.id, newName);
    safeSetLocal('user_avatar_' + currentUser.id, newAvatar);
    safeSetLocal('user_bio_' + currentUser.id, newBio);

    const stories = getStories();
    stories.forEach(s => {
        if (s.user_id === currentUser.id) { s.author = newName; s.author_avatar = newAvatar; }
    });
    saveStories(stories);

    if (supabaseClient) {
        try {
            const { error } = await supabaseClient.from('profiles').upsert({
                id: currentUser.id, username: newName, avatar_url: newAvatar, bio: newBio, updated_at: new Date().toISOString()
            });
            if (error) throw error;
            globalProfilesCache[currentUser.id] = globalProfilesCache[currentUser.id] || {};
            globalProfilesCache[currentUser.id].username = newName;
            globalProfilesCache[currentUser.id].avatar_url = newAvatar;
            globalProfilesCache[currentUser.id].bio = newBio;
            showToast("资料已保存");
            document.getElementById('profile-overlay').classList.remove('active');
        } catch (e) {
            console.error("保存资料失败:", e);
            showToast("保存失败：" + (e.message || '请检查网络或数据库权限'));
            return; 
        }
    }

    updateAuthUI();
    if (window.location.hash.startsWith('#profile/')) renderProfilePage();
}

function syncOwnStoriesAuthor() {
    if (!currentUser) return;
    const p = globalProfilesCache[currentUser.id];
    const name   = (p && p.username)   ? p.username   : safeGetLocal('user_name_'   + currentUser.id);
    const avatar = (p && p.avatar_url) ? p.avatar_url : safeGetLocal('user_avatar_' + currentUser.id);
    if (!name) return;

    const stories = getStories();
    let changed = false;
    stories.forEach(s => {
        if (s.user_id === currentUser.id && (s.author !== name || s.author_avatar !== (avatar || DEFAULT_AVATAR))) {
            s.author = name;
            s.author_avatar = avatar || DEFAULT_AVATAR;
            changed = true;
        }
    });
    if (changed) saveStories(stories);
}

// 加载并显示关注/粉丝数。follows 表：follower_id=关注者，following_id=被关注者。
// 与 openFollowList 的查询条件一致，保证计数与点开列表看到的人数吻合。
// 同时校准「关注/取消关注」按钮状态——此前按钮文字从未被设置，导致 toggleFollow 误判、重复插入关注记录。
async function loadFollowCounts(targetId) {
    const followingEl = document.getElementById('prof-following');
    const followersEl = document.getElementById('prof-followers');
    if (!followingEl || !followersEl || !supabaseClient || !targetId) return;
    const isMe = currentUser && targetId === currentUser.id;
    try {
        const queries = [
            supabaseClient.from('follows').select('following_id').eq('follower_id', targetId), // 关注了多少人
            supabaseClient.from('follows').select('follower_id').eq('following_id', targetId),  // 被多少人关注
        ];
        if (currentUser && !isMe) {
            queries.push(supabaseClient.from('follows').select('following_id').eq('follower_id', currentUser.id).eq('following_id', targetId)); // 我是否已关注 Ta
        }
        const res = await Promise.all(queries);
        // 仅当还停留在个人主页时更新，避免快速切换页面时串到别处
        const vp = document.getElementById('view-profile');
        if (vp && getComputedStyle(vp).display !== 'none') {
            if (res[0] && !res[0].error) followingEl.innerText = (res[0].data || []).length;
            if (res[1] && !res[1].error) followersEl.innerText = (res[1].data || []).length;
            if (res[2] && !res[2].error) {
                const btn = document.getElementById('btn-follow');
                if (btn) btn.innerText = ((res[2].data || []).length > 0) ? '取消关注' : '关注';
            }
        }
    } catch(e) { /* 网络/权限异常时保留原值，不打扰用户 */ }
}

async function renderProfilePage() {
    const parts = window.location.hash.split('/');
    let targetId = parts[1];
    if(targetId === 'me' && currentUser) targetId = currentUser.id;
    if(!targetId) return location.hash = '#workspace';

    loadFollowCounts(targetId);

    const isMe = currentUser && targetId === currentUser.id;
    document.getElementById('btn-follow').style.display = (isMe || !currentUser) ? 'none' : 'block';
    document.getElementById('btn-edit-profile').style.display = isMe ? 'block' : 'none';
    const profLogoutBtn = document.getElementById('btn-profile-logout');
    if (profLogoutBtn) profLogoutBtn.style.display = isMe ? 'inline-block' : 'none';

    let userName = '未知用户';
    let userAvatar = DEFAULT_AVATAR;
    let userBio = '这个人很懒，什么都没有留下。';

    if (globalProfilesCache[targetId] && globalProfilesCache[targetId].username) {
        userName = globalProfilesCache[targetId].username;
        userAvatar = globalProfilesCache[targetId].avatar_url || DEFAULT_AVATAR;
        if (globalProfilesCache[targetId].bio) userBio = globalProfilesCache[targetId].bio;
    } else if (isMe) {
        userName = safeGetLocal('user_name_' + targetId) || '未命名用户';
        userAvatar = safeGetLocal('user_avatar_' + targetId) || DEFAULT_AVATAR;
        userBio = safeGetLocal('user_bio_' + targetId) || '这个人很懒，什么都没有留下。';
    } else {
        const authorStories = localStoriesCache.filter(s => s.user_id === targetId);
        if (authorStories.length > 0) {
            userName = authorStories[0].author || '未命名作者';
            userAvatar = authorStories[0].author_avatar || DEFAULT_AVATAR;
        }
    }

    document.getElementById('prof-big-avatar').src = userAvatar;
    document.getElementById('prof-big-name').innerText = userName;
    document.getElementById('prof-bio').innerText = userBio;

    const works = localStoriesCache.filter(s => (s.user_id === targetId && s.status === 'public') || (isMe && s.user_id === targetId));
    document.getElementById('prof-works-list').innerHTML = works.map(s => `
        <div class="story-card" onclick="location.hash = '#detail/${s.id}'">
            <img src="${s.cover || 'https://images.unsplash.com/photo-1605806616949-1e87b487cb2a?q=80&w=800&auto=format&fit=crop'}" onerror="this.closest('.story-card').classList.add('no-cover');this.remove()">
            <div class="card-info"><h3>${escapeHtml(s.title)}</h3><p>${s.status === 'public' ? '公开' : '私密'}</p></div>
        </div>
    `).join('') || '<div style="color:#888;">暂无作品</div>';

    // 最近观看记录
    const recentSection = document.getElementById('prof-recent-section');
    const recentList = document.getElementById('prof-recent-list');
    if (recentSection && recentList) {
        let recentViews = [];
        if (isMe) {
            const prof = globalProfilesCache[targetId] || {};
            if (Array.isArray(prof.recent_views)) recentViews = prof.recent_views;
            else {
                const pts = getResumePoints();
                recentViews = Object.entries(pts).map(([id, rp]) => ({
                    storyId: id, chapterId: rp.chapterId, chapterTitle: rp.chapterTitle, timestamp: rp.timestamp
                }));
            }
        } else {
            const prof = globalProfilesCache[targetId] || {};
            if (Array.isArray(prof.recent_views)) recentViews = prof.recent_views;
        }

        recentViews = recentViews.filter(rv => rv && rv.storyId).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0)).slice(0, 12);

        if (recentViews.length > 0) {
            recentSection.style.display = 'block';
            recentList.innerHTML = recentViews.map(rp => {
                const story = getStories().find(s => s.id === rp.storyId);
                if (!story) return ''; 
                return `
                <div class="story-card" onclick="resumeFromProfile('${rp.storyId}')" style="position:relative;">
                    <img src="${story.cover || 'https://images.unsplash.com/photo-1605806616949-1e87b487cb2a?q=80&w=800&auto=format&fit=crop'}" onerror="this.closest('.story-card').classList.add('no-cover');this.remove()">
                    <div class="card-info">
                        <h3 style="font-size:1rem;">${escapeHtml(story.title)}</h3>
                        <p style="color:#c0a062; font-size:0.8rem;">${escapeHtml(rp.chapterTitle || '未知章节')}</p>
                        <p style="color:#666; font-size:0.7rem; margin-top:4px;">${formatTime(rp.timestamp)}</p>
                    </div>
                </div>
                `;
            }).join('');
        } else {
            recentSection.style.display = 'none';
        }
    }
}

// ================= 云端同步 =================
async function pullFromCloud() {
    if (!supabaseClient) return;
    try {
        const { data, error } = await supabaseClient.from('stories').select('*');
        if (error) throw error;
        const cloudStories = data.map(s => ({
            id: s.id, title: s.title, author: s.author, author_avatar: s.author_avatar || DEFAULT_AVATAR, intro: s.intro, status: s.status, cover: s.cover,
            tags: s.tags || [], chapters: s.chapters || [], characters: s.characters || [], plots: s.plots || [],
            wiki: s.wiki || [], relationships: s.relationships || [], mapGrid: s.map_grid || new Array(1600).fill('transparent'),
            is_draft: false, user_id: s.user_id
        }));
        let newCache = [];
        cloudStories.forEach(cs => newCache.push(cs));
        localStoriesCache.forEach(ls => { if (!newCache.find(c => c.id === ls.id)) newCache.push(ls); });
        localStoriesCache = newCache;
        safeSetLocal('vn_stories', JSON.stringify(localStoriesCache));

        const hash = window.location.hash;
        if(hash === '' || hash === '#workspace') renderWorkspace();
        else if(hash === '#square') renderSquare();
        else if(hash.startsWith('#profile/')) renderProfilePage();

        await detectStoryNotifications();
    } catch(e) {}
}

async function uploadToCloud(storyId) {
    if (!currentUser || !supabaseClient) return showToast("请登录");
    const story = localStoriesCache.find(s => s.id === storyId); if (!story) return;

    const dataSize = new Blob([JSON.stringify(story)]).size;
    if (dataSize > 4 * 1024 * 1024) return showToast("作品数据过大(超过4MB)，请减少节点里的本地图片或BGM！");

    const p = globalProfilesCache[currentUser.id];
    story.author        = (p && p.username)   ? p.username   : (safeGetLocal('user_name_'   + currentUser.id) || '未命名用户');
    story.author_avatar = (p && p.avatar_url) ? p.avatar_url : (safeGetLocal('user_avatar_' + currentUser.id) || DEFAULT_AVATAR);
    story.user_id       = currentUser.id;

    showToast("上传中...");
    try {
        const { error } = await supabaseClient.from('stories').upsert({
            id: story.id, title: story.title, author: story.author, author_avatar: story.author_avatar, intro: story.intro, status: story.status, cover: story.cover,
            tags: story.tags, chapters: story.chapters, characters: story.characters, plots: story.plots, wiki: story.wiki, relationships: story.relationships, map_grid: story.mapGrid,
            user_id: currentUser.id, is_draft: false
        }, { onConflict: 'id' });
        if (error) throw error;
        story.is_draft = false;
        safeSetLocal('vn_stories', JSON.stringify(localStoriesCache)); 
        renderWorkspace(); 
        showToast("已发布到云端");
    } catch(e) { 
        console.error(e);
        if (e.message.includes('Failed to fetch')) showToast("网络连接失败！请检查网络或开启代理");
        else if (e.message.includes('row-level security')) showToast("权限不足：请在Supabase允许修改stories表");
        else showToast("上传失败：" + e.message); 
    }
}

// 编辑界面快捷保存到云端（无需退回工作台再点更新）
function quickSaveToCloud() {
    if (!currentManageId) { showToast("没有可保存的作品"); return; }
    saveStories(getStories()); // 确保本地缓存为最新
    uploadToCloud(currentManageId);
}

// ================= 路由与核心 =================
function router() {
    const hash = window.location.hash || '#workspace';
    window._prevHash = _lastRoutedHash;
    _lastRoutedHash = hash;

    const parts = hash.split('/');
    
    // 只要不是播放器页面，强制停止 BGM 与音效
    if (parts[0] !== '#play') {
        stopBgmForce();
        stopSfx();
    }

    document.querySelectorAll('.view').forEach(v => { v.classList.remove('active'); v.style.display = 'none'; });
    const showView = (id) => { const el = document.getElementById(id); if (el) { el.classList.add('active'); el.style.display = 'block'; window.scrollTo(0, 0); } };

    const globalHeader = document.getElementById('global-header');
    if (globalHeader) globalHeader.style.display = (parts[0] === '#play') ? 'none' : 'flex';

    updateMainNav(parts[0]);

    if (parts[0] === '#workspace') { showView('view-workspace'); renderWorkspace(); }
    else if (parts[0] === '#square') { showView('view-square'); renderSquare(); }
    else if (parts[0] === '#profile') {
        // 未登录访问「我的」时直接拉起登录，而不是渲染一个假主页
        if ((parts[1] === 'me' || !parts[1]) && !currentUser) {
            openAuthModal();
            location.hash = '#workspace';
            return;
        }
        showView('view-profile'); renderProfilePage();
    }
    else if (parts[0] === '#manage') {
        currentManageId = parts[1];
        const story = localStoriesCache.find(s => s.id === currentManageId);
        if (!story) { showToast("不存在"); return location.hash = '#workspace'; }

        const isMine = currentUser && story.user_id === currentUser.id;
        if (!isMine && story.user_id) { showToast("无权限修改他人作品"); return location.hash = `#detail/${story.id}`; }

        if (parts[2] === 'node-editor') { currentChapterId = parts[3]; showView('view-node-editor'); renderNodeEditor(); }
        else if (parts[2]) { showView('view-' + parts[2]); renderManageSubPage(parts[2]); }
        else { showView('view-manage'); renderManageMain(); }
    }
    else if (parts[0] === '#detail') { currentDetailStory = localStoriesCache.find(s => s.id === parts[1]); showView('view-detail'); renderDetail(parts[1]); }
    else if (parts[0] === '#play') { showView('view-player'); startPlayer(parts[1], parts[2]); }
}
window.addEventListener('hashchange', router); window.addEventListener('load', initApp);

// ================= 主导航：桌面顶部切换 + 移动端底部液态玻璃导航 =================
function _positionNavIndicators() {
    const sw = document.getElementById('nav-switch');
    if (sw) {
        const ind = sw.querySelector('.nav-switch-ind');
        const active = sw.querySelector('.nav-switch-btn.active');
        sw.classList.toggle('no-active', !active);
        if (ind && active) {
            ind.style.width = active.offsetWidth + 'px';
            ind.style.transform = `translateX(${active.offsetLeft}px)`;
        }
    }
    const dock = document.getElementById('bottom-dock');
    if (dock) {
        const ind = dock.querySelector('.dock-ind');
        const active = dock.querySelector('.dock-item.active');
        if (ind && active) {
            ind.style.width = active.offsetWidth + 'px';
            ind.style.transform = `translateX(${active.offsetLeft}px)`;
        }
    }
}

function updateMainNav(route) {
    const key = (route === '#square' || route === '#workspace') ? route.slice(1) : (route === '#profile' ? 'profile' : '');
    document.body.classList.toggle('dock-visible', !!key);
    document.querySelectorAll('#nav-switch .nav-switch-btn').forEach(b => b.classList.toggle('active', b.dataset.nav === key));
    document.querySelectorAll('#bottom-dock .dock-item').forEach(b => b.classList.toggle('active', b.dataset.nav === key));
    requestAnimationFrame(_positionNavIndicators);
    clearTimeout(window._dockPosTimer);
    window._dockPosTimer = setTimeout(_positionNavIndicators, 300);
}

function goMainNav(route) {
    if (route.startsWith('#profile') && !currentUser) { openAuthModal(); return; }
    if (window.location.hash === route) { _positionNavIndicators(); return; }
    window.location.hash = route;
}

window.addEventListener('resize', () => {
    updateMainNav((window.location.hash || '#workspace').split('/')[0]);
    ['left', 'center', 'right'].forEach(pos => {
        const f = document.getElementById('figure-layer-' + pos);
        if (f && f.style.display !== 'none' && f.dataset.figX) {
            applyFigureNodeStyle(f, Number(f.dataset.figX), Number(f.dataset.figScale || 1), Number(f.dataset.figY || 0));
        }
    });
});

// 手机端左右滑动切换「故事广场 ⇄ 工作台」
document.addEventListener('DOMContentLoaded', () => {
    [['view-square', '#workspace'], ['view-workspace', '#square']].forEach(([id, target]) => {
        const el = document.getElementById(id);
        if (!el || el.dataset.swipeBound) return;
        el.dataset.swipeBound = '1';
        let sx = 0, sy = 0, tracking = false;
        el.addEventListener('touchstart', (e) => {
            if (e.touches.length !== 1 || window.innerWidth > 768) { tracking = false; return; }
            sx = e.touches[0].clientX; sy = e.touches[0].clientY; tracking = true;
        }, { passive: true });
        el.addEventListener('touchend', (e) => {
            if (!tracking) return;
            tracking = false;
            const t = e.changedTouches[0];
            const dx = t.clientX - sx, dy = t.clientY - sy;
            if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
            // 向左滑 = 前进（广场→工作台）；向右滑 = 后退（工作台→广场）
            if (dx < 0 && id === 'view-square') goMainNav(target);
            else if (dx > 0 && id === 'view-workspace') goMainNav(target);
        }, { passive: true });
    });
});

// ================= 工作台与广场 =================
function showToast(msg) { const t = document.getElementById('toast'); if(!t) return; document.getElementById('toast-text').innerText = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 3000); }

function openModal(title, html, cb) {
    document.getElementById('modal-title').innerText = title;
    document.getElementById('modal-content').innerHTML = html;
    document.getElementById('modal-overlay').classList.add('active');
    const btn = document.getElementById('modal-confirm-btn');
    btn.innerText = '确定';
    btn.onclick = async () => {
        try {
            const r = await cb();
            if (r === false) return;
        } catch(e) {
            console.error(e);
            showToast("操作失败：" + (e && e.message ? e.message : e));
        }
        closeModal();
    };
}
function closeModal() { document.getElementById('modal-overlay').classList.remove('active'); }

function showConfirm(title, msg, cb, cancelCb) { 
    document.getElementById('confirm-title').innerText = title; 
    document.getElementById('confirm-msg').innerText = msg; 
    document.getElementById('confirm-overlay').classList.add('active'); 
    confirmCallback = cb || null; 
    confirmCancelCallback = cancelCb || null;
}

async function handleConfirmOk() {
    const cb = confirmCallback;
    document.getElementById('confirm-overlay').classList.remove('active');
    confirmCallback = null;
    confirmCancelCallback = null;
    if (cb) { try { await cb(); } catch(e) { console.error(e); } }
}
function handleConfirmCancel() {
    const cb = confirmCancelCallback;
    document.getElementById('confirm-overlay').classList.remove('active');
    confirmCallback = null;
    confirmCancelCallback = null;
    if (cb) { try { cb(); } catch(e) { console.error(e); } }
}
function closeConfirm() { document.getElementById('confirm-overlay').classList.remove('active'); confirmCallback = null; confirmCancelCallback = null; }

const getStories = () => localStoriesCache;
const saveStories = (data) => { if (!Array.isArray(data)) return; localStoriesCache = data; safeSetLocal('vn_stories', JSON.stringify(localStoriesCache)); };

function renderWorkspace() {
    const container = document.getElementById('workspace-list');
    if (!container) return;
    // 工作台只展示「我的作品」：自己发布的 + 本地未绑定草稿；未登录时为空
    const mine = localStoriesCache.filter(s => (currentUser && s.user_id === currentUser.id) || !s.user_id);
    if (mine.length === 0) {
        const tip = currentUser ? '暂无作品，点击「创建新小说」开始创作吧' : '登录后即可在这里管理你的作品';
        container.innerHTML = `<div style="color:#888; padding:60px 20px; text-align:center; width:100%;">${tip}</div>`;
        return;
    }

    container.innerHTML = mine.map(s => {
        const isMine = currentUser && s.user_id === currentUser.id;
        const isUnbound = !s.user_id;
        const au = displayAuthorOf(s);

        let syncStatus = '';
        if (isMine) { syncStatus = s.is_draft ? '<span style="color:#c0a062;"> [本地草稿]</span>' : '<span style="color:#52c41a;"> [已发布]</span>'; }
        else if (isUnbound) { syncStatus = '<span style="color:#c0a062;"> [本地私密]</span>'; }
        else { syncStatus = '<span style="color:#52c41a;"> [云端作品]</span>'; }

        let uploadBtn = '';
        if (isMine || isUnbound) {
            if (currentUser) { uploadBtn = `<button class="btn-gold" style="position:absolute; bottom:10px; right:10px; font-size:0.8rem; padding:5px 10px;" onclick="event.stopPropagation(); uploadToCloud('${s.id}')">${isUnbound?'绑定并发布':'更新'}</button>`; }
            else { uploadBtn = `<button class="btn-gold" style="position:absolute; bottom:10px; right:10px; font-size:0.8rem; padding:5px 10px; background:#666;" onclick="event.stopPropagation(); showToast('请先登录');">登录后发布</button>`; }
        }

        const canManage = isMine || isUnbound;
        const targetHash = canManage ? `#manage/${s.id}` : `#detail/${s.id}`;
        return `
        <div class="story-card" style="position:relative;" onclick="location.hash = '${targetHash}'">
            <img src="${s.cover || 'https://images.unsplash.com/photo-1605806616949-1e87b487cb2a?q=80&w=800&auto=format&fit=crop'}" onerror="this.closest('.story-card').classList.add('no-cover');this.remove()">
            <div class="card-info"><h3>${escapeHtml(s.title)} ${syncStatus}</h3><p>作者：${escapeHtml(au.name)}</p></div>
            ${uploadBtn}
        </div>`;
    }).join('');
}

function renderSquare() {
    const q = ((document.getElementById('square-search') || {}).value || '').trim().toLowerCase();
    let list = localStoriesCache.filter(s => s.is_draft === false && s.status === 'public');
    if (q) {
        list = list.filter(s => {
            const au = displayAuthorOf(s);
            return (s.title || '').toLowerCase().includes(q) || (au.name || '').toLowerCase().includes(q);
        });
    }
    const el = document.getElementById('story-list');
    if(el) {
        el.innerHTML = list.map(s => {
            const au = displayAuthorOf(s);
            return `
            <div class="story-card" onclick="location.hash = '#detail/${s.id}'">
                <img src="${s.cover || 'https://images.unsplash.com/photo-1605806616949-1e87b487cb2a?q=80&w=800&auto=format&fit=crop'}" onerror="this.closest('.story-card').classList.add('no-cover');this.remove()">
                <div class="card-info"><h3>${escapeHtml(s.title)}</h3><p>作者：${escapeHtml(au.name)}</p></div>
            </div>`;
        }).join('') || `<div style="color:#888; padding:50px; text-align:center;">${q ? '没有找到匹配的作品' : '广场空空如也，快去发布你的作品吧！'}</div>`;
    }
}

// ================= 故事管理 =================
function renderManageMain() {
    const story = getStories().find(s => s.id === currentManageId); if (!story) return location.hash = '#workspace';
    document.getElementById('manage-title').innerText = story.title || '未命名';
    document.getElementById('manage-subtitle').innerText = story.intro || '';
    document.getElementById('manage-meta').innerText = `${story.chapters?.length || 0} 章 · ${story.characters?.length || 0} 个角色`;
    document.querySelectorAll('#status-toggle span').forEach(span => { span.classList.toggle('active', span.dataset.status === (story.status || 'private')); });
}

function changeStatus(newStatus) {
    const stories = getStories(); const story = stories.find(s => s.id === currentManageId);
    if(!story) return; story.status = newStatus; saveStories(stories); renderManageMain();
}

function deleteStory() {
    showConfirm("删除小说", "确定要删除这本小说吗？删除后无法恢复。", async () => {
        const story = getStories().find(s => s.id === currentManageId);
        if (!story) return;

        if (supabaseClient) {
            showToast("正在清理云端数据...");
            try {
                const { error } = await supabaseClient.from('stories').delete().eq('id', story.id);
                if (error) throw error;
            } catch (e) {
                console.error("cloud delete failed:", e);
                showToast("云端删除失败：" + (e.message || '请检查 Supabase 的 DELETE 权限') + "（本地已保留）");
                return;
            }
        }

        const stories = getStories();
        const newStories = stories.filter(s => s.id !== story.id);
        saveStories(newStories);
        clearPlayState(story.id);
        clearResumePoint(story.id);
        location.hash = '#workspace';
        showToast("已彻底删除");
    });
}

function renderManageSubPage(page) {
    const story = getStories().find(s => s.id === currentManageId); if (!story) return;
    if (page === 'chapters') {
        const list = story.chapters || [];
        document.getElementById('chapter-list').innerHTML = list.length ? list.map(c => `
            <div class="list-item"><div class="list-item-content"><h4>${escapeHtml(c.title)}</h4>${c.visible === false ? '<p style="color:#888;font-size:0.8rem;margin-top:4px;">不在目录中显示</p>' : ''}</div>
            <div class="list-item-actions"><button class="text-btn" style="${c.visible === false ? 'color:#999;' : 'color:#c0a062;'}" onclick="toggleChapterInToc('${c.id}')">${c.visible === false ? '目录隐藏' : '目录可见'}</button><button class="text-btn" style="margin-left:10px;" onclick="location.hash = '#manage/${currentManageId}/node-editor/${c.id}'">编辑</button><button class="text-btn" style="color:#d9534f; margin-left:10px;" onclick="deleteItem('chapters', '${c.id}')">删除</button></div></div>
        `).join('') : `<div style="text-align:center;color:#888;padding:50px;">暂无章节</div>`;
    } else if (page === 'characters') {
        switchCharTab('list');
        let changed = false;
        story.characters = (story.characters || []).map(c => {
            if (typeof c === 'string') { changed = true; return { id: 'char_' + Date.now(), name: c, desc: '', sprites: [] }; }
            if (!Array.isArray(c.sprites)) { c.sprites = []; changed = true; }
            return c;
        });
        if (changed) { saveStories(getStories()); }
        document.getElementById('char-count').innerText = `${story.characters.length} 个角色`;
        document.getElementById('char-content-list').innerHTML = story.characters.length ? story.characters.map(c => `
            <div class="list-item">
                <div class="list-item-content">
                    <h4>${escapeHtml(c.name)}</h4>
                    <p>${escapeHtml(c.desc || '暂无')}</p>
                    <p style="color:#888;font-size:0.85rem;margin-top:5px;">立绘：${(c.sprites||[]).length} 张</p>
                </div>
                <div class="list-item-actions">
                    <button class="text-btn" onclick="openSpriteManager('${c.id}')">立绘</button>
                    <button class="text-btn" style="color:#d9534f; margin-left:10px;" onclick="deleteItem('characters', '${c.id}')">删除</button>
                </div>
            </div>
        `).join('') : `<div style="text-align:center;padding:50px;">暂无角色</div>`;
    } else if (page === 'plots') {
        const list = story.plots || [];
        document.getElementById('plot-content-list').innerHTML = list.length ? list.map(p => `
            <div class="list-item"><div class="list-item-content"><h4>${escapeHtml(p.title)}</h4><p>${escapeHtml(p.desc || '')}</p></div><div class="list-item-actions"><button class="text-btn" style="color:#d9534f;" onclick="deleteItem('plots', '${p.id}')">删除</button></div></div>
        `).join('') : `<div style="text-align:center;padding:50px;">暂无节点</div>`;
    } else if (page === 'wiki') {
        const list = story.wiki || [];
        document.getElementById('wiki-count').innerText = `共 ${list.length} 个词条`;
        document.getElementById('wiki-list').innerHTML = list.length ? list.map(w => `
            <div class="list-item"><div class="list-item-content"><h4>${escapeHtml(w.term)}</h4><p>${escapeHtml(w.content)}</p></div><div class="list-item-actions"><button class="text-btn" style="color:#d9534f;" onclick="deleteItem('wiki', '${w.id}')">删除</button></div></div>
        `).join('') : `<div style="text-align:center;padding:50px;">暂无词条</div>`;
    } else if (page === 'edit') {
        document.getElementById('edit-title').value = story.title || '';
        document.getElementById('edit-intro').value = story.intro || '';
        document.getElementById('edit-tags').value = (story.tags || []).join('，');
        document.getElementById('edit-cover').value = story.cover || '';
    }
}

function goTo(sub) { window.location.hash = `#manage/${currentManageId}/${sub}`; }
function toggleChapterInToc(chapterId) {
    const stories = getStories();
    const story = stories.find(s => s.id === currentManageId);
    if (!story) return;
    const ch = (story.chapters || []).find(c => c.id === chapterId);
    if (!ch) return;
    ch.visible = ch.visible === false; // 隐藏 → 显示；显示 → 隐藏
    saveStories(stories);
    renderManageSubPage('chapters');
    showToast(ch.visible === false ? '该章节已从目录隐藏' : '该章节将在目录中显示');
}

function deleteItem(type, id) {
    showConfirm("删除确认", "确定要删除吗？", () => {
        const stories = getStories(); const story = stories.find(s => s.id === currentManageId); if(!story) return;
        story[type] = story[type].filter(item => String(item.id) !== String(id)); saveStories(stories); router();
    });
}

// ================= 立绘节点站位 =================
function getFigureViewportMetrics() {
    const compactLandscape = window.innerWidth > window.innerHeight && window.innerHeight <= 500;
    const mobile = window.innerWidth <= 768 && !compactLandscape;
    return {
        height: compactLandscape ? 76 : (mobile ? 74 : 82),
        bottom: compactLandscape ? '-7vh' : (mobile ? '38px + env(safe-area-inset-bottom, 0px)' : '-5vh')
    };
}

function defaultFigureX(pos) {
    return pos === 'left' ? 25 : (pos === 'right' ? 75 : 50);
}

function clampFigureX(x) {
    const n = Number(x);
    return Number.isFinite(n) ? Math.max(8, Math.min(92, n)) : 50;
}
function clampFigureY(y) {
    const n = Number(y);
    return Number.isFinite(n) ? Math.max(-14, Math.min(40, n)) : 0;
}
function figVhPx() { return window.innerHeight / 100; }
// 根据水平位置自动决定出场方向
function resolveFigureAnim(anim, figX) {
    const x = clampFigureX(figX);
    if (!anim || anim === 'auto') {
        if (x < 42) return 'slide-left';
        if (x > 58) return 'slide-right';
        return 'fade';
    }
    return anim;
}

function findFigureCharId(url) {
    if (!url) return '';
    const story = getStories().find(s => s.id === playStoryId) || getStories().find(s => s.id === currentManageId) || null;
    if (!story) return '';
    for (const c of (story.characters || [])) {
        if ((c.sprites || []).some(sp => sp && sp.url === url)) return 'c:' + c.id;
    }
    return 'u:' + url;
}

// 同一角色换位置时，旧立绘快速淡出，避免看起来像两个角色
function hideFigureQuickly(el) {
    if (!el) return;
    el.dataset.figSeq = String((Number(el.dataset.figSeq) || 0) + 1); // 取消还没加载完的旧显示
    const seq = el.dataset.figSeq;
    el.classList.remove.apply(el.classList, FIGURE_ANIM_CLASSES);
    el.style.transition = 'opacity 0.12s ease';
    el.style.opacity = 0;
    setTimeout(() => {
        if (el.dataset.figSeq !== seq) return;
        el.style.display = 'none';
        el.style.transition = '';
        delete el.dataset.charId;
    }, 130);
}

function applyBackground(url, trans) {
    const bg = document.getElementById('bg-layer');
    if (!bg) return;
    bg.classList.remove('bg-kenburns');
    const t = trans || 'fade';
    if (!url) {
        bg.style.transition = 'opacity 0.4s ease';
        bg.style.opacity = '0';
        setTimeout(() => {
            bg.style.backgroundImage = 'none';
            bg.style.opacity = '1';
            bg.style.transform = '';
            bg.style.filter = '';
        }, 400);
        return;
    }
    const dur = t === 'none' ? 0 : 0.6;
    bg.style.transition = 'none';
    bg.style.opacity = '0';
    bg.style.filter = '';
    bg.style.transform = '';
    if (t === 'slide-left') bg.style.transform = 'translateX(-5%) scale(1.06)';
    else if (t === 'slide-right') bg.style.transform = 'translateX(5%) scale(1.06)';
    else if (t === 'slide-up') bg.style.transform = 'translateY(5%) scale(1.06)';
    else if (t === 'slide-down') bg.style.transform = 'translateY(-5%) scale(1.06)';
    else if (t === 'blur') { bg.style.transform = 'scale(1.08)'; bg.style.filter = 'blur(18px)'; }
    bg.style.backgroundImage = `url('${url}')`;
    void bg.offsetWidth;
    bg.style.transition = `opacity ${dur}s ease, transform ${dur}s ease, filter ${dur}s ease`;
    bg.style.opacity = '1';
    bg.style.transform = '';
    bg.style.filter = '';
    if (t === 'kenburns') setTimeout(() => bg.classList.add('bg-kenburns'), Math.round(dur * 1000));
}

function playScreenFx(fx, dur) {
    const player = document.getElementById('view-player');
    const fxLayer = document.getElementById('fx-layer');
    if (!player) return;
    const ms = Math.max(100, Math.round((dur || 0.4) * 1000));
    if (fxLayer) { fxLayer.className = ''; fxLayer.style.cssText = ''; fxLayer.style.display = 'none'; }
    if (fx === 'shake') {
        player.classList.remove('fx-shake');
        void player.offsetWidth;
        player.style.animationDuration = (ms / 1000) + 's';
        player.classList.add('fx-shake');
        setTimeout(() => { player.classList.remove('fx-shake'); player.style.animationDuration = ''; }, ms);
        return;
    }
    if (!fxLayer) return;
    let bg = 'rgba(255,255,255,0.92)';
    if (fx === 'flash-red') bg = 'rgba(255,48,48,0.85)';
    else if (fx === 'flash-black') bg = '#000';
    fxLayer.style.background = bg;
    fxLayer.style.display = 'block';
    fxLayer.style.opacity = '0';
    fxLayer.style.animationDuration = (ms / 1000) + 's';
    void fxLayer.offsetWidth;
    fxLayer.classList.add('fx-flash');
    setTimeout(() => {
        fxLayer.classList.remove('fx-flash');
        fxLayer.style.cssText = '';
        fxLayer.style.display = 'none';
    }, ms + 80);
}

function applyFigureNodeStyle(el, x, scale, y) {
    if (!el) return;
    const metrics = getFigureViewportMetrics();
    const s = Math.max(0.8, Math.min(1.15, Number(scale) || 1));
    const px = clampFigureX(x);
    const py = clampFigureY(y);
    el.style.left = px + '%';
    el.style.setProperty('height', (metrics.height * s) + 'vh', 'important');
    el.style.setProperty('max-height', (metrics.height * s) + 'vh', 'important');
    el.style.setProperty('bottom', `calc(${metrics.bottom} + ${py}vh)`, 'important');
    el.dataset.figX = String(px);
    el.dataset.figY = String(py);
    el.dataset.figScale = String(s);
}

// ---- 节点编辑器内的站位预览 ----
function initFigureNodeStage(node) {
    const stage = document.getElementById('fig-stage');
    const img = document.getElementById('fig-stage-img');
    if (!stage || !img) return;

    const story = getStories().find(s => s.id === currentManageId);
    let bg = story ? (story.bg || story.cover || '') : '';
    if (!bg && story) {
        for (const ch of (story.chapters || [])) {
            const illustration = (ch.nodes || []).find(n => n.type === 'illustration' && n.img && !n.hide);
            if (illustration) { bg = illustration.img; break; }
        }
    }
    const bgEl = document.getElementById('fig-stage-bg');
    if (bgEl) bgEl.style.backgroundImage = bg ? `url(${JSON.stringify(bg)})` : 'none';

    const isHide = (node.action || (node.hide ? 'hide' : 'show')) === 'hide';
    const startX = typeof node.figX === 'number' ? node.figX : 50;
    const startY = typeof node.figY === 'number' ? node.figY : 0;
    const startScale = typeof node.figScale === 'number' ? node.figScale : 1;

    const stageVhPx = () => Math.max(1, stage.clientHeight / 100);
    const applyStageY = (py) => { img.style.transform = `translateX(-50%) translateY(${-clampFigureY(py) * stageVhPx()}px)`; };

    img.dataset.figX = String(clampFigureX(startX));
    img.dataset.figY = String(clampFigureY(startY));
    img.dataset.figScale = String(startScale);
    img.style.left = clampFigureX(startX) + '%';
    img.style.height = (120 * startScale) + '%';
    applyStageY(startY);
    if (node.img) img.src = node.img;
    else img.removeAttribute('src');
    if (isHide || !node.img) img.style.display = 'none';

    const xVal = document.getElementById('fig-x-val');
    if (xVal) xVal.innerText = Math.round(clampFigureX(startX)) + '%';
    const yVal = document.getElementById('fig-y-val');
    if (yVal) { const sy = clampFigureY(startY); yVal.innerText = (sy > 0 ? '+' : '') + Math.round(sy) + 'vh'; }
    const scaleInput = document.getElementById('e-node-figure-scale');
    if (scaleInput) scaleInput.value = startScale;
    const scaleVal = document.getElementById('fig-scale-val');
    if (scaleVal) scaleVal.innerText = Math.round(startScale * 100) + '%';

    img.onpointerdown = (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.preventDefault();
        img.classList.add('dragging');
        const rect = stage.getBoundingClientRect();
        const startClientX = e.clientX;
        const startClientY = e.clientY;
        const startLeft = parseFloat(img.dataset.figX) || 50;
        const startBottom = parseFloat(img.dataset.figY) || 0;
        try { img.setPointerCapture(e.pointerId); } catch (err) {}
        const move = (ev) => {
            if (ev.pointerId !== e.pointerId) return;
            ev.preventDefault();
            const nx = clampFigureX(startLeft + (ev.clientX - startClientX) / Math.max(1, rect.width) * 100);
            const ny = clampFigureY(startBottom - (ev.clientY - startClientY) / stageVhPx());
            img.dataset.figX = String(nx);
            img.dataset.figY = String(ny);
            img.style.left = nx + '%';
            applyStageY(ny);
            if (xVal) xVal.innerText = Math.round(nx) + '%';
            if (yVal) yVal.innerText = (ny > 0 ? '+' : '') + Math.round(ny) + 'vh';
        };
        const end = (ev) => {
            if (ev.pointerId !== e.pointerId) return;
            img.classList.remove('dragging');
            document.removeEventListener('pointermove', move);
            document.removeEventListener('pointerup', end);
            document.removeEventListener('pointercancel', end);
        };
        document.addEventListener('pointermove', move, { passive: false });
        document.addEventListener('pointerup', end);
        document.addEventListener('pointercancel', end);
    };
}

function toggleFigureNodeImgArea(show) {
    const area = document.getElementById('e-node-figure-img-area');
    if (area) area.style.display = show ? 'block' : 'none';
    const img = document.getElementById('fig-stage-img');
    if (!img) return;
    if (!show) img.style.display = 'none';
    else if (img.getAttribute('src')) img.style.display = 'block';
}

function updateFigureStageImg(url) {
    const img = document.getElementById('fig-stage-img');
    if (!img) return;
    if (url) {
        img.src = url;
        img.style.display = 'block';
    } else {
        img.removeAttribute('src');
        img.style.display = 'none';
    }
}

function setFigureNodeScale(value) {
    const img = document.getElementById('fig-stage-img');
    if (!img) return;
    const s = Math.max(0.8, Math.min(1.15, Number(value) || 1));
    img.dataset.figScale = String(s);
    img.style.height = (120 * s) + '%';
    const label = document.getElementById('fig-scale-val');
    if (label) label.innerText = Math.round(s * 100) + '%';
}

function previewFigureNodeAnim() {
    const stage = document.getElementById('fig-stage');
    const img = document.getElementById('fig-stage-img');
    if (!stage || !img) return;
    const animSel = document.getElementById('e-node-figure-anim');
    const anim = animSel ? animSel.value : 'fade';
    img.style.setProperty('--fig-slide-x', Math.round(stage.clientWidth * 0.62) + 'px');
    img.classList.remove.apply(img.classList, FIGURE_ANIM_CLASSES);
    void img.offsetWidth;
    if (anim !== 'none') img.classList.add('fig-anim-' + anim);
}

// ================= 角色立绘管理 =================
function openSpriteManager(charId) { currentSpriteCharId = charId; renderSpriteManager(); }

function renderSpriteManager() {
    const story = getStories().find(s => s.id === currentManageId);
    if (!story) return;
    const char = story.characters.find(c => c.id === currentSpriteCharId);
    if (!char) return;
    if (!Array.isArray(char.sprites)) char.sprites = [];

    const listHtml = char.sprites.length ? char.sprites.map(sp => `
        <div style="display:flex; align-items:center; gap:10px; padding:8px; border:1px solid #444; border-radius:8px; margin-bottom:8px;">
            <img src="${sp.url}" style="width:56px; height:56px; object-fit:contain; border-radius:6px; background:#000;">
            <div style="flex:1; min-width:0;">
                <div style="color:#fff; font-weight:bold; font-size:0.95rem;">${escapeHtml(sp.name)}</div>
                <div style="color:#888; font-size:0.75rem; word-break:break-all;">${sp.url.startsWith('data:') ? '本地文件 (Base64)' : escapeHtml(sp.url.substring(0, 60)) + (sp.url.length > 60 ? '...' : '')}</div>
            </div>
            <button class="text-btn" style="color:#d9534f; flex-shrink:0;" onclick="deleteSprite('${sp.id}')">删除</button>
        </div>
    `).join('') : '<div style="color:#888; text-align:center; padding:15px;">暂无立绘，去下面添加吧</div>';

    const html = `
        <div style="max-height:60vh; overflow-y:auto; padding-right:5px;">
            <div style="margin-bottom:15px;">
                <h4 style="color:#c0a062; margin-bottom:10px;">${escapeHtml(char.name)} 的立绘（${char.sprites.length} 张）</h4>
                <div>${listHtml}</div>
            </div>
            <div style="border-top:1px solid #444; padding-top:15px;">
                <h4 style="color:#c0a062; margin-bottom:10px;">添加新立绘</h4>
                <div class="form-group"><label>立绘名称（如：正常、哭脸）</label><input type="text" id="sprite-name-input" placeholder="例如：哭脸"></div>
                <div class="form-group">
                    <label>图片链接（URL）</label>
                    <p style="color:#c0a062; font-size:0.8rem; margin-bottom:6px;">
                        可在 <a href="${IMG_HOST_HINT}" target="_blank" style="color:#6cf; text-decoration:underline;">${IMG_HOST_HINT}</a> 上传图片获取直链
                    </p>
                    <input type="text" id="sprite-url-input" placeholder="https://...">
                </div>
                <div class="form-group">
                    <label>或上传本地图片${currentUser ? '' : '（未登录时以 Base64 存储在本地，建议使用 URL）'}</label>
                    <input type="file" id="sprite-file-input" accept="image/*" style="width:100%;">
                </div>
                <div id="sprite-preview-area" style="text-align:center; margin:10px 0; min-height:0;"></div>
                <button class="btn-gold" style="width:100%; padding:10px;" onclick="addSprite()">添加立绘</button>
            </div>
        </div>
    `;

    document.getElementById('modal-title').innerText = '立绘管理';
    document.getElementById('modal-content').innerHTML = html;
    const btn = document.getElementById('modal-confirm-btn');
    btn.innerText = '完成';
    btn.onclick = () => closeModal();
    document.getElementById('modal-overlay').classList.add('active');

    const fileInput = document.getElementById('sprite-file-input');
    if (fileInput) {
        fileInput.onchange = () => {
            const f = fileInput.files[0];
            if (!f) return;
            const r = new FileReader();
            r.onload = e => {
                const prev = document.getElementById('sprite-preview-area');
                if (prev) prev.innerHTML = `<img src="${e.target.result}" style="max-width:120px; max-height:120px; border-radius:8px; border:1px solid #444;">`;
            };
            r.readAsDataURL(f);
        };
    }
}

async function addSprite() {
    const name = document.getElementById('sprite-name-input').value.trim();
    let url = document.getElementById('sprite-url-input').value.trim();
    const fileInput = document.getElementById('sprite-file-input');

    if (!name) return showToast("请填写立绘名称");

    const story = getStories().find(s => s.id === currentManageId);
    const char = story && story.characters.find(c => c.id === currentSpriteCharId);
    if (!char) return;

    if (fileInput && fileInput.files.length > 0) {
        const file = fileInput.files[0];
        if (supabaseClient && currentUser) {
            showToast("上传中...");
            try {
                const rawName = file.name;
                const ext = rawName.substring(rawName.lastIndexOf('.'));
                const baseName = rawName.substring(0, rawName.lastIndexOf('.'));
                const safeBase = baseName.replace(/[^a-zA-Z0-9_\-]/g, '_');
                const safeFileName = safeBase + ext;

                const { data, error } = await supabaseClient.storage.from('audio').upload(`sprite_${Date.now()}_${safeFileName}`, file);
                if (error) throw error;
                url = supabaseClient.storage.from('audio').getPublicUrl(data.path).data.publicUrl;
                showToast("立绘上传成功");
            } catch (e) {
                showToast("上传失败：" + (e.message || '请检查 storage 桶 "audio" 是否已创建且允许上传'));
                return;
            }
        } else {
            url = await new Promise((resolve, reject) => {
                const r = new FileReader();
                r.onload = ev => resolve(ev.target.result);
                r.onerror = reject;
                r.readAsDataURL(file);
            });
            if (url.length > 3 * 1024 * 1024) return showToast("图片过大（>3MB），请登录后上传或填写图片 URL");
        }
    }

    if (!url) return showToast("请填写图片链接或上传文件");

    char.sprites = char.sprites || [];
    char.sprites.push({ id: 'sprite_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7), name, url });
    saveStories(getStories());
    renderSpriteManager();
    showToast("已添加立绘");
}

function deleteSprite(spriteId) {
    const story = getStories().find(s => s.id === currentManageId);
    const char = story && story.characters.find(c => c.id === currentSpriteCharId);
    if (!char || !char.sprites) return;
    char.sprites = char.sprites.filter(s => s.id !== spriteId);
    saveStories(getStories());
    renderSpriteManager();
    showToast("已删除立绘");
}

// ================= 详情页 =================
function goBackFromDetail() {
    const prev = window._prevHash || '';
    if (prev && !prev.startsWith('#play') && !prev.startsWith('#detail')) location.hash = prev;
    else location.hash = '#workspace';
}
function goToAuthorProfile() {
    if(currentDetailStory && currentDetailStory.user_id) window.location.hash = `#profile/${currentDetailStory.user_id}`;
    else showToast("该作者未绑定账号");
}

function renderDetail(id) {
    const story = getStories().find(s => s.id === id); if (!story) return;
    const au = displayAuthorOf(story);
    document.getElementById('detail-cover').src = story.cover || 'https://images.unsplash.com/photo-1605806616949-1e87b487cb2a?q=80&w=800&auto=format&fit=crop';
    document.getElementById('detail-title').innerText = story.title;
    document.getElementById('detail-author').innerHTML =
        `<img class="ae-avatar" src="${au.avatar}" alt="" onerror="this.src='${DEFAULT_AVATAR}'">` +
        `<div class="ae-text"><span class="ae-label">作者</span><span class="ae-name">${escapeHtml(au.name)}</span></div>` +
        `<span class="ae-chev" aria-hidden="true">查看主页 ›</span>`;
    document.getElementById('detail-tags').innerHTML = (story.tags || []).map(t => `<span>${escapeHtml(t)}</span>`).join('');
    document.getElementById('detail-intro').innerText = story.intro || '';

    const area = document.getElementById('detail-wiki-area'); area.innerHTML = '';
    const wikiList = story.wiki || [];
    if (wikiList.length === 0) {
        area.innerHTML = '<div style="color:#666;">暂无词条</div>';
    } else {
        wikiList.forEach(w => {
            let isUnlocked = true;
            if (w.unlockChapter) { try { isUnlocked = JSON.parse(safeGetLocal('vn_read_history') || '[]').includes(w.unlockChapter); } catch(e){} }
            if (isUnlocked) {
                area.innerHTML += `<div style="background:#1e1e24; border:1px solid #333; border-radius:8px; padding:15px; min-width:200px; flex:1 1 200px;"><h4 style="color:#c0a062; margin-bottom:8px;">${escapeHtml(w.term)}</h4><p style="color:#ccc; font-size:0.9rem; line-height:1.5;">${escapeHtml(w.content)}</p></div>`;
            } else {
                area.innerHTML += `<div style="background:#111; border:1px dashed #333; border-radius:8px; padding:15px; min-width:200px; flex:1 1 200px; display:flex; align-items:center; justify-content:center; color:#666;">阅读特定章节后解锁</div>`;
            }
        });
    }

    const mapArea = document.getElementById('detail-map-area');
    if (story.mapGrid && story.mapGrid.some(c => c !== 'transparent')) {
        let gridHtml = `<div style="display:grid; grid-template-columns:repeat(40, 1fr); grid-template-rows:repeat(40, 1fr); width:100%; aspect-ratio:1/1; position:relative; background:#1a1a24;">`;
        story.mapGrid.forEach(color => { gridHtml += `<div style="background:${color}; width:100%; height:100%; border: 1px solid rgba(255,255,255,0.01);"></div>`; });
        gridHtml += `</div>`;
        (story.plots || []).forEach(p => {
            gridHtml += `<div class="map-pin-detail" style="position:absolute; left:${p.x}%; top:${p.y}%; transform:translate(-50%,-50%); z-index:10; cursor:pointer;"
                onmouseenter="showMapTooltip(this, '${escapeHtml(p.title).replace(/'/g, "\\'")}', '${escapeHtml(p.desc||'').replace(/'/g, "\\'")}')"
                onmouseleave="hideMapTooltip(this)"
                onclick="event.stopPropagation(); showMapTooltip(this, '${escapeHtml(p.title).replace(/'/g, "\\'")}', '${escapeHtml(p.desc||'').replace(/'/g, "\\'")}')">
                <div class="map-pin-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s6-5.2 6-10a6 6 0 1 0-12 0c0 4.8 6 10 6 10z"/><circle cx="12" cy="11" r="2.2"/></svg></div>
            </div>`;
        });
        mapArea.innerHTML = gridHtml;
    } else { mapArea.innerHTML = `<div style="display:flex; justify-content:center; align-items:center; height:100%; color:#666;">暂无地图</div>`; }

    const relArea = document.getElementById('detail-relation-area');
    const chars = story.characters || []; let rels = story.relationships || [];
    if (chars.length < 2) { relArea.innerHTML = `<div style="display:flex; justify-content:center; align-items:center; height:100%; color:#666;">角色太少</div>`; }
    else {
        const uniqueRels = []; const pairs = new Set();
        rels.forEach(rel => { const key = [rel.from, rel.to].sort().join('_'); if (!pairs.has(key)) { pairs.add(key); uniqueRels.push(rel); } });
        const width = 800, height = 400, cx = width/2, cy = height/2, r = 150;
        const nodes = chars.map((c, i) => { const angle = (i / chars.length) * 2 * Math.PI - Math.PI / 2; return { ...c, x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) }; });
        let svg = `<svg width="100%" height="100%" viewBox="0 0 800 400" preserveAspectRatio="xMidYMid meet">`;
        uniqueRels.forEach(rel => {
            const n1 = nodes.find(n => n.name === rel.from); const n2 = nodes.find(n => n.name === rel.to);
            if (n1 && n2) { svg += `<line x1="${n1.x}" y1="${n1.y}" x2="${n2.x}" y2="${n2.y}" stroke="#555" stroke-width="2" />`; const mx = (n1.x + n2.x) / 2, my = (n1.y + n2.y) / 2; svg += `<rect x="${mx-30}" y="${my-12}" width="60" height="24" fill="#121212" rx="12" />`; svg += `<text x="${mx}" y="${my+4}" fill="#c0a062" font-size="13" text-anchor="middle" font-weight="bold">${escapeHtml(rel.label)}</text>`; }
        });
        nodes.forEach(n => { svg += `<g transform="translate(${n.x}, ${n.y})"><circle r="40" fill="#1a1a24" stroke="#c0a062" stroke-width="2"/><text y="5" fill="#fff" font-size="14" font-weight="bold" text-anchor="middle" dominant-baseline="middle">${escapeHtml(n.name)}</text></g>`; });
        svg += `</svg>`; relArea.innerHTML = svg;
    }

    const btn = document.getElementById('btn-start');
    const btnRestart = document.getElementById('btn-restart');
    const btnChapters = document.getElementById('btn-chapters');
    const chapters = story.chapters || [];
    if (chapters.length === 0) {
        btn.innerText = "暂无章节"; btn.style.background = "#ccc";
        btn.style.display = 'inline-block';
        btn.onclick = () => showToast("作者还没写呢！");
        if (btnRestart) btnRestart.style.display = 'none';
        if (btnChapters) btnChapters.style.display = 'none';
    } else {
        const pts = getResumePoints();
        const rp = pts[story.id];
        const hasSave = !!(rp && rp.chapterId && rp.nodeId);
        btn.innerText = hasSave ? "继续阅读" : "开始阅读";
        btn.style.background = "#fff";
        btn.style.display = 'inline-block';
        btn.onclick = () => startStoryFromDetail(story);
        if (btnRestart) {
            btnRestart.style.display = hasSave ? 'inline-block' : 'none';
            btnRestart.onclick = () => restartStoryFromDetail(story);
        }
        if (btnChapters) {
            btnChapters.style.display = 'inline-block';
            btnChapters.onclick = () => openChapterList(story);
        }
    }
}

function startStoryFromDetail(story) {
    window._isPreview = false;
    const chapters = story.chapters || [];
    if (chapters.length === 0) { showToast("作者还没写呢！"); return; }

    const pts = getResumePoints();
    const rp = pts[story.id];

    // 无存档：直接从第一章开始
    if (!rp || !rp.chapterId || !rp.nodeId) {
        window._pendingResume = null;
        const first = chapters.find(c => !isChapterLocked(story, c.id)) || chapters[0];
        location.hash = `#play/${story.id}/${first.id}`;
        return;
    }

    const chapter = chapters.find(c => c.id === rp.chapterId);
    let isAtEnd = false;
    if (chapter) {
        const node = (chapter.nodes || []).find(n => n.id === rp.nodeId);
        if (node && node.type === 'end') isAtEnd = true;
    }
    const chapterTitle = (chapter || {}).title || '未知章节';

    // 有存档且未到结尾：直接从上次位置继续，不再弹框
    if (!isAtEnd) {
        window._pendingResume = rp;
        location.hash = `#play/${story.id}/${rp.chapterId}`;
        return;
    }

    // 已看完结局：给出明确选项，文案与按钮行为一致
    if (rp.lastBranchNodeId) {
        showConfirm(
            "已看完结局",
            `你已经看完了《${chapterTitle}》的结局。\n\n点「确定」回到最后一个选择点重新选择\n点「取消」从头阅读本章`,
            () => {
                rp.nodeId = rp.lastBranchNodeId;
                rp.vars = rp.lastBranchVars ? [...rp.lastBranchVars] : [];
                delete rp.lastBranchNodeId;
                delete rp.lastBranchVars;
                safeSetLocal('vn_resume_points', JSON.stringify(pts));
                window._pendingResume = rp;
                location.hash = `#play/${story.id}/${rp.chapterId}`;
            },
            () => restartStoryFromDetail(story)
        );
    } else {
        showConfirm(
            "已看完结局",
            `你已经看完了《${chapterTitle}》的结局。\n\n点「确定」从头阅读本章\n点「取消」留在当前页面`,
            () => restartStoryFromDetail(story),
            () => {}
        );
    }
}

// 独立「从头阅读」：清空存档，从第一章开始
function restartStoryFromDetail(story) {
    window._isPreview = false;
    const chapters = story.chapters || [];
    if (chapters.length === 0) { showToast("作者还没写呢！"); return; }
    clearResumePoint(story.id);
    window._pendingResume = null;
    currentVars = [];
    clearPlayState(story.id);
    const first = chapters.find(c => !isChapterLocked(story, c.id)) || chapters[0];
    location.hash = `#play/${story.id}/${first.id}`;
}

// ================= 章节选择：雨夜开屏 + 液态玻璃目录 =================
const INTRO_DEFAULT = {
    lines: ['所有的词语，都是雨的旋律', '在波纹之中回荡着的，是人的梦', '透过未知的梦境，我们终将理解……'],
    interval: 3,
    cover: 'assets/intro-cover.jpg',
    music: '',
    mode: 'always',
    schedules: []
};

function introTimeToMin(t) {
    if (!t || !/^\d{1,2}:\d{2}$/.test(t)) return null;
    const [h, m] = t.split(':').map(Number);
    if (h > 23 || m > 59) return null;
    return h * 60 + m;
}

function normalizeIntroConfig(raw) {
    const cfg = Object.assign({}, INTRO_DEFAULT, raw || {});
    const arr = Array.isArray(cfg.lines) ? cfg.lines : String(cfg.lines || '').split('\n');
    cfg.lines = arr.map(s => String(s).trim()).filter(Boolean).slice(0, 20);
    if (cfg.lines.length === 0) cfg.lines = INTRO_DEFAULT.lines.slice();
    cfg.interval = Math.min(30, Math.max(1, Number(cfg.interval) || 3));
    cfg.cover = String(cfg.cover || '').trim() || INTRO_DEFAULT.cover;
    cfg.music = String(cfg.music || '').trim();
    cfg.mode = cfg.mode === 'schedule' ? 'schedule' : 'always';
    cfg.schedules = (Array.isArray(cfg.schedules) ? cfg.schedules : []).filter(s =>
        s && introTimeToMin(s.start) !== null && introTimeToMin(s.end) !== null && s.cover
    );
    return cfg;
}

function readIntroConfigCache() {
    try {
        const raw = safeGetLocal(INTRO_CACHE_KEY);
        if (!raw) return null;
        return normalizeIntroConfig(JSON.parse(raw));
    } catch(e) { return null; }
}

async function fetchIntroConfig() {
    try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 2500);
        const res = await fetch(
            `${INTRO_SB_URL}/rest/v1/submissions?status=eq.intro_config&select=content&limit=1`,
            {
                headers: { 'apikey': INTRO_SB_KEY, 'Authorization': `Bearer ${INTRO_SB_KEY}` },
                cache: 'no-store',
                signal: ctrl.signal
            }
        );
        clearTimeout(timer);
        if (res.ok) {
            const rows = await res.json();
            if (Array.isArray(rows) && rows[0] && rows[0].content) {
                const raw = typeof rows[0].content === 'string' ? JSON.parse(rows[0].content) : rows[0].content;
                const cfg = normalizeIntroConfig(raw);
                safeSetLocal(INTRO_CACHE_KEY, JSON.stringify(cfg));
                return cfg;
            }
        }
    } catch(e) { /* 读取失败时使用本机缓存或默认配置 */ }
    return readIntroConfigCache() || normalizeIntroConfig({});
}

function pickIntroCover(cfg) {
    if (cfg.mode === 'schedule' && cfg.schedules.length) {
        const now = new Date();
        const cur = now.getHours() * 60 + now.getMinutes();
        for (const s of cfg.schedules) {
            const st = introTimeToMin(s.start);
            const en = introTimeToMin(s.end);
            if (st === null || en === null) continue;
            if (st < en) { if (cur >= st && cur < en) return s.cover; }
            else { if (cur >= st || cur < en) return s.cover; }
        }
    }
    return cfg.cover;
}

// 封面来自 280 班网站目录，需按同级路径解析
function resolveIntroCover(cover) {
    if (!cover) return '';
    if (/^(https?:|data:|blob:)/.test(cover)) return cover;
    const c = cover.replace(/^\.?\//, '');
    if (c.startsWith('assets/') && /\/viewNovel\//.test(location.pathname)) return '../280website/' + c;
    return c;
}

function createChapterRain(canvas) {
    if (!canvas) return { setIntensity() {}, destroy() {} };
    const ctx = canvas.getContext ? canvas.getContext('2d') : null;
    if (!ctx) return { setIntensity() {}, destroy() {} };
    const LAYERS = [
        { len: [8, 20],  speed: [6, 10],  alpha: [0.06, 0.13], width: 0.6 },
        { len: [18, 44], speed: [12, 19], alpha: [0.10, 0.20], width: 0.9 },
        { len: [35, 85], speed: [20, 32], alpha: [0.15, 0.30], width: 1.2 }
    ];
    let w = 0, h = 0, drops = [], intensity = 0.6, raf = null;
    function makeDrop(initial) {
        const r = Math.random();
        const layer = r < 0.45 ? 0 : (r < 0.8 ? 1 : 2);
        const L = LAYERS[layer];
        return {
            x: Math.random() * w * 1.25 - w * 0.12,
            y: initial ? Math.random() * h : -Math.random() * h * 0.5,
            len: L.len[0] + Math.random() * (L.len[1] - L.len[0]),
            speed: L.speed[0] + Math.random() * (L.speed[1] - L.speed[0]),
            alpha: L.alpha[0] + Math.random() * (L.alpha[1] - L.alpha[0]),
            width: L.width * (0.8 + Math.random() * 0.5)
        };
    }
    function resize() {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        w = canvas.clientWidth || window.innerWidth;
        h = canvas.clientHeight || window.innerHeight;
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const target = Math.max(300, Math.min(650, Math.round(w * h / 1300)));
        while (drops.length < target) drops.push(makeDrop(true));
        if (drops.length > target) drops.length = target;
    }
    function loop() {
        ctx.clearRect(0, 0, w, h);
        ctx.lineCap = 'round';
        const count = Math.floor(drops.length * intensity);
        for (let i = 0; i < count; i++) {
            const d = drops[i];
            d.y += d.speed;
            d.x += d.speed * 0.24;
            if (d.y > h + 70 || d.x > w + 70) { drops[i] = makeDrop(false); continue; }
            const dx = d.len * 0.24;
            ctx.beginPath();
            ctx.strokeStyle = `rgba(214,230,248,${d.alpha})`;
            ctx.lineWidth = d.width;
            ctx.moveTo(d.x, d.y);
            ctx.lineTo(d.x - dx, d.y - d.len);
            ctx.stroke();
        }
        raf = requestAnimationFrame(loop);
    }
    resize();
    window.addEventListener('resize', resize);
    loop();
    return {
        setIntensity(v) { intensity = Math.max(0, Math.min(1, v)); },
        destroy() {
            cancelAnimationFrame(raf);
            window.removeEventListener('resize', resize);
        }
    };
}

// 生成漂浮光尘粒子（幂等，仅魔王战开屏调用）
function _populateChDust() {
    const wrap = document.getElementById('ch-dust');
    if (!wrap || wrap.children.length) return;
    const N = 22;
    for (let i = 0; i < N; i++) {
        const s = document.createElement('span');
        s.style.left = (Math.random() * 100) + '%';
        const size = 1.5 + Math.random() * 2.5;
        s.style.width = size + 'px';
        s.style.height = size + 'px';
        s.style.animationDuration = (9 + Math.random() * 13) + 's';
        s.style.animationDelay = (-Math.random() * 20) + 's';
        s.style.opacity = (0.3 + Math.random() * 0.5);
        wrap.appendChild(s);
    }
}

let chapterOverlayState = null;

// ---- 章节解锁（魔王曲逻辑）：勾选的章节平时锁定为 ???，读到触发节点后永久解锁 ----
const VN_UNLOCK_KEY = 'vn_unlocked';
function getUnlockedChapters(storyId) {
    try {
        const all = JSON.parse(safeGetLocal(VN_UNLOCK_KEY) || '{}');
        return Array.isArray(all[storyId]) ? all[storyId] : [];
    } catch(e) { return []; }
}
// 收集作品内所有「章节选择」节点声明的待解锁章节 id（兼容旧字段 chHidden）
function collectBossChapterIds(story) {
    const set = new Set();
    (story.chapters || []).forEach(c => (c.nodes || []).forEach(n => {
        if (n && n.type === 'chapter_select') {
            const list = Array.isArray(n.chUnlock) ? n.chUnlock : (Array.isArray(n.chHidden) ? n.chHidden : []);
            list.forEach(id => { if (id) set.add(id); });
        }
    }));
    return set;
}
function isChapterLocked(story, chapterId) {
    if (!story || !chapterId) return false;
    return collectBossChapterIds(story).has(chapterId) && !getUnlockedChapters(story.id).includes(chapterId);
}
function unlockChapters(storyId, chapterIds) {
    const cur = getUnlockedChapters(storyId);
    const fresh = [];
    (chapterIds || []).forEach(id => { if (id && !cur.includes(id)) { cur.push(id); fresh.push(id); } });
    let all = {};
    try { all = JSON.parse(safeGetLocal(VN_UNLOCK_KEY) || '{}'); } catch(e) {}
    all[storyId] = cur;
    safeSetLocal(VN_UNLOCK_KEY, JSON.stringify(all));
    return fresh;
}

function _chapterJumpToCover() {
    const st = chapterOverlayState;
    if (!st || st.phase !== 'lines') return;
    const overlay = document.getElementById('chapter-overlay');
    st.phase = 'cover';
    st.timers.forEach(clearTimeout);
    st.timers = [];
    st.lineEls.forEach(el => { el.classList.remove('show'); el.classList.add('out'); });
    overlay.classList.add('revealed', 'ready');
    st.canEnter = true;
    if (st.rain) st.rain.setIntensity(0.6);
    const bg = document.getElementById('ch-bg');
    if (bg) bg.style.filter = '';
    const enterEl = document.getElementById('ch-enter');
    if (enterEl) enterEl.classList.add('show');
    setTimeout(() => {
        st.lineEls.forEach(el => el.remove());
        st.lineEls = [];
    }, 900);
}

function renderChapterSelectPanel(story, scope, bossMode) {
    const listEl = document.getElementById('ch-select-list');
    if (!listEl) return;
    const titleEl = document.getElementById('ch-story-title');
    if (titleEl) titleEl.innerText = story.title || '章节选择';

    let chapters = story.chapters || [];
    if (scope !== 'all') chapters = chapters.filter(c => c.visible !== false);
    // 普通目录：未解锁的「魔王章节」直接隐藏，不显示「？？？」锁定卡
    if (!bossMode) chapters = chapters.filter(c => !isChapterLocked(story, c.id));

    const pts = getResumePoints();
    const rp = pts[story.id];
    let readHistory = [];
    try { readHistory = JSON.parse(safeGetLocal('vn_read_history') || '[]'); } catch(e) {}
    const freshUnlock = (chapterOverlayState && Array.isArray(chapterOverlayState.freshUnlock)) ? chapterOverlayState.freshUnlock : [];

    if (!chapters.length) {
        listEl.innerHTML = '<div class="ch-select-empty">暂无可选章节</div>';
        return;
    }

    listEl.innerHTML = chapters.map((c, i) => {
        const locked = bossMode && isChapterLocked(story, c.id);
        if (locked) {
            return `<div class="ch-select-item locked" aria-disabled="true">
                <span class="ch-select-index">??</span>
                <span class="ch-select-title">？？？</span>
                <span class="ch-select-badge lock">未解锁</span>
            </div>`;
        }
        let badge = '';
        if (freshUnlock.includes(c.id)) badge = '<span class="ch-select-badge new">NEW 已解锁</span>';
        else if (rp && rp.chapterId === c.id) badge = '<span class="ch-select-badge current">上次看到</span>';
        else if (readHistory.includes(c.id)) badge = '<span class="ch-select-badge read">已读</span>';
        return `<button class="ch-select-item" type="button" onclick="selectChapterFromPanel('${story.id}', '${c.id}')">
            <span class="ch-select-index">${String(i + 1).padStart(2, '0')}</span>
            <span class="ch-select-title">${escapeHtml(c.title || '未命名章节')}</span>
            ${badge}
        </button>`;
    }).join('');
}

function _chapterOpenPanel() {
    const st = chapterOverlayState;
    if (!st) return;
    if (st.phase === 'lines') return _chapterJumpToCover();
    if (!st.canEnter || st.phase === 'panel') return;
    st.phase = 'panel';
    const overlay = document.getElementById('chapter-overlay');
    overlay.classList.add('panel-on');
    const enterEl = document.getElementById('ch-enter');
    if (enterEl) enterEl.classList.remove('show');
    st.lineEls.forEach(el => { el.classList.remove('show'); el.classList.add('out'); });
    const story = getStories().find(s => s.id === st.storyId);
    if (story) renderChapterSelectPanel(story, st.scope, st.fromPlayer);
}

function _chapterHandleTap() {
    const st = chapterOverlayState;
    if (!st) return;
    if (st.phase === 'lines') _chapterJumpToCover();
    else if (st.phase === 'cover') _chapterOpenPanel();
}

function closeChapterOverlay(silent) {
    const overlay = document.getElementById('chapter-overlay');
    const st = chapterOverlayState;
    if (st) {
        st.timers.forEach(clearTimeout);
        st.timers = [];
        if (st.rain) { try { st.rain.destroy(); } catch(e) {} }
        if (st.audio) { try { st.audio.pause(); } catch(e) {} }
        if (st.unlock) {
            window.removeEventListener('pointerdown', st.unlock);
            window.removeEventListener('keydown', st.unlock);
        }
    }
    chapterOverlayState = null;
    if (overlay) {
        overlay.classList.remove('active', 'revealed', 'ready', 'panel-on', 'rain-on');
        overlay.setAttribute('aria-hidden', 'true');
        const lines = document.getElementById('ch-lines');
        if (lines) lines.innerHTML = '';
        const enterEl = document.getElementById('ch-enter');
        if (enterEl) enterEl.classList.remove('show');
        const listEl = document.getElementById('ch-select-list');
        if (listEl) listEl.innerHTML = '';
    }
    document.body.style.overflow = '';
    if (!silent) {
        const hash = window.location.hash || '';
        if (hash.startsWith('#play')) {
            const sid = hash.split('/')[1] || '';
            window._pendingResume = null;
            location.hash = sid ? `#detail/${sid}` : '#workspace';
        }
    }
}

function closeChapterSelect() {
    closeChapterOverlay(false);
}

function selectChapterFromPanel(storyId, chapterId) {
    closeChapterOverlay(true);
    window._pendingResume = null;
    window._isPreview = false;
    currentVars = [];
    clearPlayState(storyId);
    clearResumePoint(storyId);
    const target = `#play/${storyId}/${chapterId}`;
    if (window.location.hash === target) startPlayer(storyId, chapterId);
    else window.location.hash = target;
}

async function openChapterSplash(story, opts) {
    opts = opts || {};
    if (!story) return;
    const overlay = document.getElementById('chapter-overlay');
    if (!overlay) return;

    closeChapterOverlay(true);

    const bg = document.getElementById('ch-bg');
    const linesWrap = document.getElementById('ch-lines');
    const enterEl = document.getElementById('ch-enter');
    const soundBtn = document.getElementById('ch-sound');
    const listEl = document.getElementById('ch-select-list');
    if (listEl) listEl.innerHTML = '';
    const titleEl = document.getElementById('ch-story-title');
    if (titleEl) titleEl.innerText = story.title || '章节选择';

    overlay.classList.add('active');
    overlay.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';

    const st = {
        storyId: story.id,
        scope: opts.scope === 'all' ? 'all' : 'visible',
        fromPlayer: !!opts.fromPlayer,
        timers: [],
        rain: null,
        audio: null,
        unlock: null,
        phase: 'lines',
        canEnter: false,
        lineEls: [],
        freshUnlock: []
    };
    chapterOverlayState = st;

    // 普通目录（详情页「目录」按钮，非节点触发）：直接显示列表，跳过雨夜开屏与锁定卡
    if (!st.fromPlayer) {
        const bgEl = document.getElementById('ch-bg');
        if (bgEl) { bgEl.style.backgroundImage = 'none'; bgEl.style.filter = ''; }
        overlay.classList.add('panel-on');
        st.phase = 'panel';
        st.canEnter = true;
        renderChapterSelectPanel(story, st.scope, false);
        return;
    }

    // 节点触发时永久解锁指定的「魔王章节」，并在目录里以 NEW 角标标出
    if (opts.fromPlayer && Array.isArray(opts.unlock) && opts.unlock.length) {
        st.freshUnlock = unlockChapters(story.id, opts.unlock.slice());
    }

    let cfg;
    try { cfg = await fetchIntroConfig(); } catch(e) { cfg = normalizeIntroConfig({}); }
    if (chapterOverlayState !== st) return;

    // 节点级自定义开屏：覆盖全局文案 / 音乐 / 间隔
    if (Array.isArray(opts.customLines) && opts.customLines.length) {
        cfg = Object.assign({}, cfg, { lines: opts.customLines });
    }
    if (typeof opts.customMusic === 'string' && opts.customMusic.trim()) {
        cfg = Object.assign({}, cfg, { music: opts.customMusic.trim() });
    }
    if (Number.isFinite(opts.customInterval)) {
        cfg = Object.assign({}, cfg, { interval: Math.max(1, Math.min(30, opts.customInterval)) });
    }

    const cover = resolveIntroCover(pickIntroCover(cfg));
    if (cover) {
        bg.style.backgroundImage = `url("${cover.replace(/"/g, '%22')}")`;
        const preload = new Image();
        preload.src = cover;
    } else {
        bg.style.backgroundImage = 'none';
    }
    bg.style.filter = 'blur(34px) brightness(.32) saturate(.8)';

    const musicUrl = (cfg.music || '').trim();
    if (musicUrl) {
        const audio = new Audio(musicUrl);
        audio.loop = true;
        audio.volume = 0.55;
        audio.preload = 'auto';
        st.audio = audio;
        const tryPlay = () => { const p = audio.play(); if (p && p.catch) p.catch(() => {}); };
        tryPlay();
        st.unlock = () => {
            tryPlay();
            window.removeEventListener('pointerdown', st.unlock);
            window.removeEventListener('keydown', st.unlock);
        };
        window.addEventListener('pointerdown', st.unlock);
        window.addEventListener('keydown', st.unlock);
        if (soundBtn) {
            soundBtn.style.display = 'flex';
            soundBtn.classList.remove('muted');
            soundBtn.onclick = (e) => {
                e.stopPropagation();
                audio.muted = !audio.muted;
                soundBtn.classList.toggle('muted', audio.muted);
            };
        }
    } else if (soundBtn) {
        soundBtn.style.display = 'none';
    }

    const interval = cfg.interval * 1000;
    const total = cfg.lines.length * interval;
    st.rain = createChapterRain(document.getElementById('ch-rain'));
    st.rain.setIntensity(0.8);
    _populateChDust();
    requestAnimationFrame(() => overlay.classList.add('rain-on'));

    linesWrap.innerHTML = '';
    st.lineEls = cfg.lines.map(text => {
        const el = document.createElement('div');
        el.className = 'ch-line';
        el.textContent = text;
        linesWrap.appendChild(el);
        return el;
    });

    st.lineEls.forEach((el, i) => {
        const progress = (i + 1) / st.lineEls.length;
        st.timers.push(setTimeout(() => {
            if (chapterOverlayState !== st) return;
            st.lineEls.forEach(other => other.classList.remove('show'));
            el.classList.add('show');
            el.classList.remove('out');
            if (st.rain) st.rain.setIntensity(0.7 + 0.3 * progress);
            bg.style.filter = `blur(${30 - 18 * progress}px) brightness(${0.34 + 0.12 * progress}) saturate(.85)`;
        }, i * interval));

        const hideAt = (i + 1) * interval - Math.min(800, interval * 0.28);
        st.timers.push(setTimeout(() => {
            if (chapterOverlayState !== st) return;
            el.classList.remove('show');
            el.classList.add('out');
        }, hideAt));
    });

    st.timers.push(setTimeout(() => {
        if (chapterOverlayState !== st) return;
        st.phase = 'cover';
        overlay.classList.add('revealed');
        if (st.rain) st.rain.setIntensity(0.6);
        bg.style.filter = '';
    }, total));

    st.timers.push(setTimeout(() => {
        if (chapterOverlayState !== st) return;
        st.canEnter = true;
        overlay.classList.add('ready');
        if (enterEl) enterEl.classList.add('show');
    }, total + 1500));
}

function openChapterList(story) {
    openChapterSplash(story, { scope: 'visible' });
}

// 开屏的点击 / 键盘交互只绑定一次
(function bindChapterOverlay() {
    const overlay = document.getElementById('chapter-overlay');
    if (!overlay) return;
    overlay.addEventListener('click', (e) => {
        if (e.target.closest('.ch-select-panel, .ch-select-close, .ch-sound')) return;
        _chapterHandleTap();
    });
    window.addEventListener('keydown', (e) => {
        if (!chapterOverlayState) return;
        if (e.key === 'Escape') { closeChapterOverlay(false); return; }
        if (chapterOverlayState.phase === 'panel') return;
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            _chapterHandleTap();
        }
    });
})();

function jumpToChapter(storyId, chapterId) {
    closeModal();
    window._pendingResume = null;
    window._isPreview = false;
    
    // 【核心修复】每次从目录点进去，彻底清空所有存档和变量！
    currentVars = [];
    clearPlayState(storyId);
    clearResumePoint(storyId);

    location.hash = `#play/${storyId}/${chapterId}`;
}

function showMapTooltip(el, title, desc) {
    let tooltip = document.getElementById('map-tooltip');
    const mapArea = document.getElementById('detail-map-area');
    if(!tooltip) {
        tooltip = document.createElement('div');
        tooltip.id = 'map-tooltip';
        tooltip.style.cssText = 'position:absolute; background:rgba(0,0,0,0.95); color:#fff; padding:10px; border-radius:8px; font-size:14px; z-index:100; pointer-events:none; border:1px solid #c0a062; white-space:nowrap; box-shadow:0 4px 10px rgba(0,0,0,0.5); transition: opacity 0.2s; max-width: 90%;';
        if(mapArea) mapArea.appendChild(tooltip);
    }
    tooltip.innerHTML = `<div style="color:#c0a062; font-weight:bold; margin-bottom:5px;">${title}</div><div style="font-size:12px;">${desc || '暂无详细描述'}</div>`;
    tooltip.style.display = 'block';

    const pinRect = el.getBoundingClientRect();
    const areaRect = mapArea.getBoundingClientRect();
    let left = pinRect.left - areaRect.left + (pinRect.width / 2) - (tooltip.offsetWidth / 2);
    let top = pinRect.top - areaRect.top - tooltip.offsetHeight - 10;
    if (left < 0) left = 0;
    if (left + tooltip.offsetWidth > areaRect.width) left = areaRect.width - tooltip.offsetWidth;
    if (top < 0) top = pinRect.top - areaRect.top + pinRect.height + 10;

    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
}
function hideMapTooltip() { const tooltip = document.getElementById('map-tooltip'); if(tooltip) tooltip.style.display = 'none'; }
document.addEventListener('click', function(e) {
    const tooltip = document.getElementById('map-tooltip');
    if (tooltip && tooltip.style.display === 'block') {
        if (!e.target.closest('.map-pin-detail')) tooltip.style.display = 'none';
    }
});

function resumeFromProfile(storyId) {
    window._isPreview = false; 
    const pts = getResumePoints();
    const rp = pts[storyId];
    if (!rp || !rp.chapterId || !rp.nodeId) {
        location.hash = `#detail/${storyId}`;
        return;
    }
    window._pendingResume = rp;
    location.hash = `#play/${storyId}/${rp.chapterId}`;
}

async function toggleFollow() {
    if(!currentUser) return showToast("请先登录");
    const parts = window.location.hash.split('/');
    let targetId = parts[1];
    if (targetId === 'me') targetId = currentUser.id;
    const btn = document.getElementById('btn-follow');
    const isFollowing = btn.innerText === '取消关注';

    if (isFollowing) { await supabaseClient.from('follows').delete().eq('follower_id', currentUser.id).eq('following_id', targetId); showToast("已取消"); }
    else { await supabaseClient.from('follows').insert({ follower_id: currentUser.id, following_id: targetId }); showToast("已关注"); }
    renderProfilePage();
}

// ================= 节点编辑器 =================
function renderNodeEditor() {
    const story = getStories().find(s => s.id === currentManageId); if(!story) return;
    const chapter = story.chapters.find(c => c.id === currentChapterId); if (!chapter) return;

    const canvas = document.getElementById('node-canvas'); const svg = document.getElementById('node-svg');
    if(!canvas || !svg) return; canvas.innerHTML = ''; svg.innerHTML = '';
    if (!chapter.nodes) chapter.nodes = []; if (!chapter.edges) chapter.edges = [];
    let needSave = false;
    if (!chapter.nodes.some(n => n.type === 'start')) { chapter.nodes.push({ id: 'n_start_' + Date.now(), type: 'start', x: 100, y: 150, entryKey: '' }); needSave = true; }
    if (!chapter.nodes.some(n => n.type === 'end')) { chapter.nodes.push({ id: 'n_end_' + Date.now(), type: 'end', x: 600, y: 150 }); needSave = true; }
    if (needSave) { saveStories(getStories()); }

    let totalErrors = 0;

    chapter.nodes.forEach(node => {
        if (!node || !node.type) return;
        if (node.type === 'branch' && (!node.options || node.options.length === 0)) { node.options = [{ text: '选项A' }, { text: '选项B' }]; }

        let content = '';
        if (node.type === 'dialogue') content = `<b>${escapeHtml(node.name || '角色')}</b>: ${escapeHtml(node.text || '...')}${node.setVars ? `<br><span style="color:#52c41a;font-size:0.75rem;">[获得: ${escapeHtml(node.setVars)}]</span>` : ''}`;
        else if (node.type === 'narration') content = `<span style="color:#888;">旁白:</span> ${escapeHtml(node.text || '...')}${node.setVars ? `<br><span style="color:#52c41a;font-size:0.75rem;">[获得: ${escapeHtml(node.setVars)}]</span>` : ''}`;
        else if (node.type === 'figure') {
            let action = node.action || (node.hide ? 'hide' : 'show');
            const fx = typeof node.figX === 'number' ? Math.round(node.figX) : 50;
            const fy = typeof node.figY === 'number' ? Math.round(node.figY) : 0;
            const posText = `${fx}%${fy ? ((fy > 0 ? '+' : '') + fy + 'vh') : ''}`;
            content = action === 'hide' ? `隐藏立绘(全部)` : `显示立绘(${posText}): ${node.img ? '已设置' : '未设置'}`;
        }
        else if (node.type === 'bgm') content = node.bgm ? (node.bgm.startsWith('http') ? `BGM: 云端` : `BGM: 本地`) : `BGM: 停止`;
        else if (node.type === 'sfx') content = node.stop ? `音效: 停止` : (node.sfx ? `音效: 已设置` : `音效: 未设置`);
        else if (node.type === 'effect') {
            const fxMap = { 'flash-white':'闪白','flash-red':'闪红','flash-black':'黑屏闪烁','shake':'镜头震动' };
            content = `特效: ${fxMap[node.fx]||node.fx||'未设置'}${node.dur?` · ${node.dur}s`:''}`;
        }
        else if (node.type === 'illustration') content = `背景: ${node.hide ? '清空' : (node.img ? '已设置' : '未设置')}`;
        else if (node.type === 'branch') {
            content = `<div style="color:#c0a062; font-weight:bold;">分支 (${node.options.length}项)：</div><div style="font-size:0.8rem; margin-top:5px;">`;
            node.options.forEach((opt, i) => { content += `${String.fromCharCode(65+i)}: ${escapeHtml(opt.text)} ${opt.reqVars ? '' : ''}${opt.nextEntry ? ` [${escapeHtml(opt.nextEntry)}]` : ''}<br>`; });
            content += `</div>`;
        }
        else if (node.type === 'end') content = `结局: ${node.text ? escapeHtml(node.text.substring(0, 10)) + '...' : '未命名'}`;
        else if (node.type === 'chapter_select') {
            const ul = Array.isArray(node.chUnlock) ? node.chUnlock : (Array.isArray(node.chHidden) ? node.chHidden : []);
            const uc = ul.filter(Boolean).length;
            content = `章节选择: ${node.scope === 'all' ? '全部' : '作者选定'}${uc ? ` · 解锁${uc}` : ''}${node.chIntroLines ? ' · 定制开屏' : ''}`;
        }
        else if (node.type === 'start') content = `开始${node.entryKey ? ` [${escapeHtml(node.entryKey)}]` : ''}`;
        else content = '开始';

        let errs = [];
        const outs = chapter.edges.filter(e => e.from === node.id);
        const ins = chapter.edges.filter(e => e.to === node.id);

        if (node.type !== 'start' && ins.length === 0) errs.push('缺少入口连线');
        if (node.type !== 'end' && node.type !== 'chapter_select' && outs.length === 0) errs.push('缺少出口连线');
        if (node.type === 'branch' && outs.length < node.options.length) errs.push(`分支有${node.options.length}项，但只连了${outs.length}条线`);
        if (node.type === 'end' && outs.length > 0) errs.push('结局节点不应有出口');

        if (errs.length > 0) totalErrors++;

        const div = document.createElement('div'); div.className = 'graph-node'; div.id = `node-${node.id}`; div.style.left = `${node.x || 100}px`; div.style.top = `${node.y || 100}px`;

        if (errs.length > 0) {
            div.style.border = '2px solid #ff4d4f';
            div.style.boxShadow = '0 0 10px rgba(255, 77, 79, 0.5)';
        }

        let inPort = node.type !== 'start' ? `<div class="node-port port-in" data-node="${node.id}" data-dir="left" style="left:-10px; top:50%;"></div>` : '';
        
        let outPort = '';
        if (node.type === 'branch') {
            const outCount = node.options.length;
            for (let i = 0; i < outCount; i++) {
                const topPct = (i + 1) / (outCount + 1) * 100;
                outPort += `<div class="node-port port-out" style="right:-10px; top:${topPct}%; transform:translateY(-50%);" data-node="${node.id}" data-branch="${i}" data-dir="right"></div>`;
            }
        } else if (node.type !== 'end' && node.type !== 'chapter_select') {
            outPort = `<div class="node-port port-out" style="right:-10px; top:50%;" data-node="${node.id}" data-dir="right"></div>`;
        }

        let errIcon = errs.length > 0 ? `<div style="position:absolute; top:-10px; right:-10px; background:#ff4d4f; color:#fff; border-radius:50%; width:20px; height:20px; display:flex; justify-content:center; align-items:center; font-size:14px; z-index:10; pointer-events: none; box-shadow:0 2px 5px rgba(0,0,0,0.3);" title="${errs.join('，')}">!</div>` : '';

        const headerText = `${node.type.toUpperCase()}${node.entryKey ? ` <span style="color:#c0a062; font-size:0.75rem; font-weight:normal;">[${escapeHtml(node.entryKey)}]</span>` : ''}`;
        div.innerHTML = `${errIcon}<div class="graph-node-header"><span>${headerText}</span><span class="node-del-btn" style="cursor:pointer;color:red;padding:0 5px;" onclick="deleteNode(event, '${node.id}')">×</span></div><div class="graph-node-body" onclick="editNode('${node.id}')">${content}</div>${inPort}${outPort}`;
        canvas.appendChild(div);

        const header = div.querySelector('.graph-node-header');
        header.onpointerdown = (e) => {
            if (e.target.classList.contains('node-del-btn')) return;
            if (_dragging || _linking) return;
            e.preventDefault();
            _dragging = true;
            const pid = e.pointerId;
            try { header.setPointerCapture(pid); } catch(_) {}

            const container = document.getElementById('node-canvas-container');
            const prevTouch = container ? container.style.touchAction : '';
            if (container) container.style.touchAction = 'none';

            let startX = e.clientX - node.x, startY = e.clientY - node.y;
            let moved = false;

            const move = (ev) => {
                if (ev.pointerId !== pid) return;
                node.x = ev.clientX - startX;
                node.y = ev.clientY - startY;
                div.style.left = `${node.x}px`; div.style.top = `${node.y}px`;
                drawEdges(chapter.edges);
                moved = true;
            };
            const end = (ev) => {
                if (ev.pointerId !== pid) return;
                document.removeEventListener('pointermove', move);
                document.removeEventListener('pointerup', end);
                document.removeEventListener('pointercancel', end);
                if (container) container.style.touchAction = prevTouch;
                try { header.releasePointerCapture(pid); } catch(_) {}
                _dragging = false;
                if (moved) saveStories(getStories());
            };
            document.addEventListener('pointermove', move);
            document.addEventListener('pointerup', end);
            document.addEventListener('pointercancel', end);
        };
    });

    const titleEl = document.getElementById('node-editor-title');
    if (totalErrors > 0) {
        titleEl.innerHTML = `${escapeHtml(chapter.title || '未命名章节')} <span style="color:#ff4d4f; font-size:0.85rem; margin-left:10px; font-weight:normal;">发现 ${totalErrors} 个连线错误</span>`;
    } else {
        titleEl.innerHTML = `${escapeHtml(chapter.title || '未命名章节')} <span style="color:#52c41a; font-size:0.85rem; margin-left:10px; font-weight:normal;">结构正常</span>`;
    }

    drawEdges(chapter.edges); bindPorts(chapter);
}

function drawEdges(edges) {
    const svg = document.getElementById('node-svg'); if(!svg) return; svg.innerHTML = ''; if (!edges) return;
    edges.forEach(edge => {
        const fromNode = document.getElementById(`node-${edge.from}`), toNode = document.getElementById(`node-${edge.to}`);
        if (fromNode && toNode) {
            let x1 = fromNode.offsetLeft + fromNode.offsetWidth, y1 = fromNode.offsetTop + fromNode.offsetHeight / 2;
            let x2 = toNode.offsetLeft, y2 = toNode.offsetTop + toNode.offsetHeight / 2;
            if (edge.branchIndex !== undefined) { 
                const p = fromNode.querySelector(`.node-port[data-branch="${edge.branchIndex}"]`); 
                if(p) y1 = fromNode.offsetTop + p.offsetTop + 8; 
            } else { 
                if (toNode.offsetLeft + toNode.offsetWidth < fromNode.offsetLeft) { x1 = fromNode.offsetLeft; x2 = toNode.offsetLeft + toNode.offsetWidth; } 
            }
            const d = `M ${x1} ${y1} C ${x1 + 50} ${y1}, ${x2 - 50} ${y2}, ${x2} ${y2}`;
            const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
            const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('d', d); path.setAttribute('stroke', '#c0a062'); path.setAttribute('stroke-width', '3'); path.setAttribute('fill', 'none');
            const hitPath = document.createElementNS('http://www.w3.org/2000/svg', 'path'); hitPath.setAttribute('d', d); hitPath.setAttribute('stroke', 'transparent'); hitPath.setAttribute('stroke-width', '20'); hitPath.setAttribute('fill', 'none'); hitPath.style.pointerEvents = 'stroke'; hitPath.style.cursor = 'pointer';
            hitPath.onmouseenter = () => { path.setAttribute('stroke', '#ff4d4f'); path.setAttribute('stroke-width', '4'); }; hitPath.onmouseleave = () => { path.setAttribute('stroke', '#c0a062'); path.setAttribute('stroke-width', '3'); };
            hitPath.onclick = (e) => { e.stopPropagation(); showConfirm("取消连线", "确定删除连线？", () => { const st = getStories().find(s => s.id === currentManageId), ch = st.chapters.find(c => c.id === currentChapterId); ch.edges = ch.edges.filter(e => !(e.from === edge.from && e.to === edge.to && e.branchIndex === edge.branchIndex)); saveStories(getStories()); renderNodeEditor(); }); };
            g.appendChild(path); g.appendChild(hitPath); svg.appendChild(g);
        }
    });
}

function bindPorts(chapter) {
    document.querySelectorAll('.node-port').forEach(port => {
        port.onpointerdown = (e) => {
            if (_linking || _dragging) return;
            _linking = true;
            e.stopPropagation(); 
            e.preventDefault();
            
            const pid = e.pointerId;
            try { port.setPointerCapture(pid); } catch(_) {}
            
            const container = document.getElementById('node-canvas-container');
            const prevTouch = container ? container.style.touchAction : '';
            if (container) container.style.touchAction = 'none';
            
            const nodeIdA = port.dataset.node, dirA = port.dataset.dir, branchIndex = port.dataset.branch !== undefined ? parseInt(port.dataset.branch) : undefined;
            const nodeA = document.getElementById(`node-${nodeIdA}`); 
            if (!nodeA) { _linking = false; return; }
            
            let x1 = dirA === 'right' ? nodeA.offsetLeft + nodeA.offsetWidth : nodeA.offsetLeft;
            let y1 = nodeA.offsetTop + port.offsetTop + 8;
            const svg = document.getElementById('node-svg');
            let tempPath = document.createElementNS('http://www.w3.org/2000/svg', 'path'); 
            tempPath.setAttribute('d', `M ${x1} ${y1} L ${x1} ${y1}`); 
            tempPath.setAttribute('stroke', '#c0a062'); 
            tempPath.setAttribute('stroke-width', '3'); 
            tempPath.setAttribute('stroke-dasharray', '5,5'); 
            tempPath.setAttribute('fill', 'none'); 
            svg.appendChild(tempPath);

            const onPointerMove = (ev) => { 
                if (ev.pointerId !== pid) return;
                const c = document.getElementById('node-canvas').getBoundingClientRect(); 
                const mX = ev.clientX - c.left, mY = ev.clientY - c.top; 
                tempPath.setAttribute('d', `M ${x1} ${y1} C ${x1 + (dirA==='right'?50:-50)} ${y1}, ${mX + (dirA==='right'?-50:50)} ${mY}, ${mX} ${mY}`); 
            };

            const cleanup = () => {
                document.removeEventListener('pointermove', onPointerMove);
                document.removeEventListener('pointerup', onPointerUp);
                document.removeEventListener('pointercancel', onPointerCancel);
                if (tempPath) tempPath.remove();
                if (container) container.style.touchAction = prevTouch;
                try { port.releasePointerCapture(pid); } catch(_) {}
                _linking = false;
            };
            const onPointerCancel = () => cleanup();

            const onPointerUp = (ev) => {
                if (ev.pointerId !== pid) return;
                const el = document.elementFromPoint(ev.clientX, ev.clientY);
                const targetPort = el ? el.closest('.node-port') : null;
                cleanup();

                if (targetPort && nodeIdA !== targetPort.dataset.node) {
                    const isSourceOut = dirA === 'right';
                    const isTargetIn = targetPort.dataset.dir === 'left';

                    let fromId = nodeIdA, toId = targetPort.dataset.node;
                    let finalBranchIndex = undefined;

                    if (!isSourceOut && !isTargetIn) return showToast("只能从【右侧出口】连到【左侧入口】");
                    else if (!isSourceOut && isTargetIn) {
                        fromId = targetPort.dataset.node;
                        toId = nodeIdA;
                        finalBranchIndex = targetPort.dataset.branch !== undefined ? parseInt(targetPort.dataset.branch) : undefined;
                    } else {
                        finalBranchIndex = branchIndex;
                    }

                    const st = getStories().find(s => s.id === currentManageId), ch = st.chapters.find(c => c.id === currentChapterId);
                    ch.edges = ch.edges.filter(edge => !(edge.from === fromId && edge.to === toId && edge.branchIndex === finalBranchIndex));
                    ch.edges.push({ from: fromId, to: toId, branchIndex: finalBranchIndex });

                    saveStories(getStories()); 
                    renderNodeEditor();
                }
            };
            document.addEventListener('pointermove', onPointerMove); 
            document.addEventListener('pointerup', onPointerUp);
            document.addEventListener('pointercancel', onPointerCancel);
        };
    });
}

function addNode(type) {
    const st = getStories().find(s => s.id === currentManageId), ch = st.chapters.find(c => c.id === currentChapterId); if (!ch) return;
    if (!ch.nodes) ch.nodes = []; if (!ch.edges) ch.edges = [];
    const c = document.getElementById('node-canvas-container');
    const newNode = { 
        id: 'n_' + Date.now() + '_' + Math.random().toString(36).slice(2,6), 
        type, 
        x: (c?c.scrollLeft:0)+(c?c.offsetWidth:800)/2-110, 
        y: (c?c.scrollTop:0)+(c?c.offsetHeight:600)/2-50, 
        text: '', name: '', bgm: '', img: '', pos: 'center', action: 'show', setVars: '', sfx: '', vol: 1, loop: false 
    };
    if (type === 'branch') newNode.options = [{ text: '选项A' }, { text: '选项B' }];
    if (type === 'start') newNode.entryKey = '';
    ch.nodes.push(newNode); saveStories(getStories()); renderNodeEditor();
}

function deleteNode(e, id) { e.stopPropagation(); showConfirm("删除", "确认删除节点？", () => { const st = getStories().find(s => s.id === currentManageId), ch = st.chapters.find(c => c.id === currentChapterId); ch.nodes = ch.nodes.filter(n => n.id !== id); ch.edges = ch.edges.filter(e => e.from !== id && e.to !== id); saveStories(getStories()); renderNodeEditor(); }); }

function addBranchOptInput(text = '', reqVars = '', nextEntry = '') {
    const container = document.getElementById('branch-opt-list');
    if (!container) return;
    const div = document.createElement('div');
    div.className = 'branch-opt-row';
    div.innerHTML = `
        <input type="text" class="opt-text" value="${escapeHtml(text)}" placeholder="选项文字(例如: 拿出钥匙)">
        <input type="text" class="opt-req" value="${escapeHtml(reqVars)}" placeholder="要求条件(可选，多个用逗号/顿号隔开)">
        <input type="text" class="opt-next" value="${escapeHtml(nextEntry)}" placeholder="下一章入口标签(可选，跨章伏笔)">
        <button class="glass-btn" style="padding:6px 10px; color:#d9534f !important; border-color:#d9534f;" onclick="this.parentNode.remove()">删除</button>
    `;
    container.appendChild(div);
}

function editNode(id) {
    const story = getStories().find(s => s.id === currentManageId), ch = story.chapters.find(c => c.id === currentChapterId), node = ch.nodes.find(n => n.id === id);
    if (!node) return;

    if (node.type === 'start') {
        const html = `
            <p style="color:#c0a062; font-size:0.85rem; margin-bottom:15px; line-height:1.6;">
                <b>跨章伏笔</b>：给这个入口起一个标签（例如「分支A」「拿到钥匙」）。玩家在上一章（或任意更早章节）的分支选项里填相同的「下一章入口标签」后，进入本章时会自动从对应入口开始。<br>
                留空 = 默认入口（玩家没选过特定分支时走这里）。
            </p>
            <div class="form-group">
                <label>入口标签（留空 = 默认入口）</label>
                <input type="text" id="e-node-entry" value="${escapeHtml(node.entryKey || '')}" placeholder="例如：分支A、拿到钥匙、拯救公主">
            </div>
        `;
        openModal("编辑入口", html, async () => {
            const n = getStories().find(s => s.id === currentManageId).chapters.find(c => c.id === currentChapterId).nodes.find(x => x.id === id);
            if (!n) return;
            n.entryKey = document.getElementById('e-node-entry').value.trim();
            saveStories(getStories()); 
            renderNodeEditor();
        });
        return;
    }

    let html = '';

    if (node.type === 'dialogue' || node.type === 'narration' || node.type === 'end') {
        if (node.type === 'dialogue') html = `<div class="form-group"><label>角色</label><input type="text" id="e-node-name" value="${escapeHtml(node.name||'')}"></div>`;
        if (node.type === 'dialogue' || node.type === 'narration') html += `<div class="form-group"><label>内容</label><textarea id="e-node-text" rows="3">${escapeHtml(node.text||'')}</textarea></div>`;
        if (node.type === 'end') html = `<div class="form-group"><label>结局</label><textarea id="e-node-text" rows="4">${escapeHtml(node.text||'')}</textarea></div>`;
        
        html += `
            <div class="form-group">
                <label style="color:#52c41a;">解锁道具/剧情条件（可选，多个用逗号或顿号隔开）</label>
                <input type="text" id="e-node-setvars" value="${escapeHtml(node.setVars||'')}" placeholder="例如：获得钥匙，遇到魔女（英文/中文逗号/顿号都可以）">
                <p style="font-size:0.75rem; color:#888; margin-top:5px;">只要玩家经过了这里，就会自动获得这些条件。后续分支用同样的写法即可判断。</p>
            </div>
        `;

        if (node.type === 'dialogue' || node.type === 'narration') {
            html += `
                <div class="form-group" style="border-top:1px dashed #444; padding-top:15px;">
                    <label style="color:#c0a062;">入口标签（可选，用于跨章伏笔）</label>
                    <input type="text" id="e-node-entrykey" value="${escapeHtml(node.entryKey||'')}" placeholder="例如：分支A、拿到钥匙">
                    <p style="font-size:0.75rem; color:#888; margin-top:5px;">
                        在上一章的分支选项里填相同的「下一章入口标签」，玩家选该分支后，后续任意章节都会从这个节点开始（直到被新的分支选择覆盖）。
                    </p>
                </div>
            `;
        }
    }
    else if (node.type === 'figure') {
        let action = node.action || (node.hide ? 'hide' : 'show');
        const allSprites = [];
        (story.characters || []).forEach(c => { (c.sprites || []).forEach(sp => { allSprites.push({ charName: c.name, spriteName: sp.name, url: sp.url }); }); });
        const options = allSprites.length ? allSprites.map(sp => { const safeUrl = (sp.url || '').replace(/"/g, '&quot;'); const selected = sp.url === node.img ? 'selected' : ''; return `<option value="${safeUrl}" ${selected}>${escapeHtml(sp.charName)} - ${escapeHtml(sp.spriteName)}</option>`; }).join('') : '';
        html = `
            <p style="color:#c0a062; font-size:0.85rem; margin-bottom:15px; line-height:1.5;">提示：直接拖动下方立绘到任意位置（可上下左右调整），播放时会从你拖到的位置出场；同屏多人添加多个"显示立绘"节点即可，"隐藏立绘"会清空当前画面上的所有立绘。</p>
            <div class="form-group"><label>操作动作</label><select id="e-node-figure-action" style="width:100%; padding:8px; border-radius:5px; border:1px solid #ccc;" onchange="toggleFigureNodeImgArea(this.value === 'show');"><option value="show" ${action === 'show' ? 'selected' : ''}>显示 / 更新立绘</option><option value="hide" ${action === 'hide' ? 'selected' : ''}>隐藏 / 退场立绘</option></select></div>
            <div id="e-node-figure-img-area" style="display: ${action === 'show' ? 'block' : 'none'};">
                <div class="form-group">
                    <label>出场位置与大小（拖动下方立绘，可上下左右）</label>
                    <div class="fig-stage" id="fig-stage">
                        <div class="fig-stage-bg" id="fig-stage-bg"></div>
                        <img class="fig-stage-img" id="fig-stage-img" alt="立绘预览" draggable="false">
                        <div class="fig-stage-hint">按住立绘上下左右拖动</div>
                        <button type="button" class="fig-stage-preview" onclick="previewFigureNodeAnim()">预览</button>
                        <div class="fig-stage-mask"><span>对话框遮挡区域</span></div>
                    </div>
                    <div class="fig-stage-row">
                        <label>大小 <input type="range" id="e-node-figure-scale" min="0.8" max="1.15" step="0.05" value="1" oninput="setFigureNodeScale(this.value)"><span class="fig-scale-val" id="fig-scale-val">100%</span></label>
                        <span style="color:#aaa;font-size:0.83rem;">位置 <span id="fig-x-val">50%</span> · <span id="fig-y-val">0vh</span></span>
                    </div>
                    <p style="font-size:0.75rem; color:#888; margin-top:8px;">播放到该节点时，立绘会停在你拖到的位置，并按下面的动画出场。</p>
                </div>
                <div class="form-group"><label>出场动画（Galgame 风格）</label>
                    <select id="e-node-figure-anim" style="width:100%; padding:8px; border-radius:8px; border:1px solid #ccc;">
                        <option value="auto" ${(node.anim||'auto')==='auto'?'selected':''}>自动（按所在位置：左/右滑入，居中淡入）</option>
                        <option value="fade" ${node.anim==='fade'?'selected':''}>淡入上浮</option>
                        <option value="zoom-in" ${node.anim==='zoom-in'?'selected':''}>放大进入</option>
                        <option value="zoom-out" ${node.anim==='zoom-out'?'selected':''}>缩小进入</option>
                        <option value="slide-left" ${node.anim==='slide-left'?'selected':''}>从左滑入</option>
                        <option value="slide-right" ${node.anim==='slide-right'?'selected':''}>从右滑入</option>
                        <option value="bounce" ${node.anim==='bounce'?'selected':''}>弹跳出场</option>
                        <option value="flip" ${node.anim==='flip'?'selected':''}>翻转进入</option>
                        <option value="blinds" ${node.anim==='blinds'?'selected':''}>百叶窗展开</option>
                        <option value="glitch" ${node.anim==='glitch'?'selected':''}>故障 / 信号干扰</option>
                        <option value="shake" ${node.anim==='shake'?'selected':''}>震动 / 惊吓</option>
                        <option value="float" ${node.anim==='float'?'selected':''}>呼吸漂浮（持续）</option>
                        <option value="none" ${node.anim==='none'?'selected':''}>无动画</option>
                    </select>
                    <p style="font-size:0.75rem; color:#888; margin-top:5px;">选「自动」时，立绘会从它所在一侧的画面边缘滑进来；隐藏立绘默认带破碎消散退场。</p>
                </div>
                <div class="form-group"><label>从角色立绘中选择</label><select id="e-node-sprite-select" style="width:100%; padding:8px; border-radius:5px; border:1px solid #ccc;"><option value="">-- 不选择（手动填 URL）--</option>${options}</select>${allSprites.length ? '' : '<p style="color:#888;font-size:0.8rem;margin-top:5px;">还没有立绘，请先到「角色管理 → 立绘」中添加</p>'}</div>
                <div class="form-group">
                    <label>或填写图片链接</label>
                    <p style="color:#c0a062; font-size:0.8rem; margin-bottom:6px;">可在 <a href="${IMG_HOST_HINT}" target="_blank" style="color:#6cf; text-decoration:underline;">${IMG_HOST_HINT}</a> 上传图片获取直链</p>
                    <input type="text" id="e-node-img" value="${escapeHtml(node.img||'')}" oninput="updateFigureStageImg(this.value)">
                </div>
            </div>
        `;
    }
    else if (node.type === 'illustration') {
        const itr = node.trans || 'fade';
        html = `
            <label style="display:flex; align-items:center; gap:5px; margin-bottom:15px; cursor:pointer; color:#fff;">
                <input type="checkbox" id="e-node-illus-hide" ${node.hide ? 'checked' : ''}> 清空背景（变为纯黑屏）
            </label>
            <div class="form-group">
                <label>切换转场动画</label>
                <select id="e-node-illus-trans" style="width:100%; padding:8px; border-radius:8px; border:1px solid #ccc;">
                    <option value="fade" ${itr==='fade'?'selected':''}>淡入淡出</option>
                    <option value="slide-left" ${itr==='slide-left'?'selected':''}>向左滑入</option>
                    <option value="slide-right" ${itr==='slide-right'?'selected':''}>向右滑入</option>
                    <option value="slide-up" ${itr==='slide-up'?'selected':''}>向上滑入</option>
                    <option value="slide-down" ${itr==='slide-down'?'selected':''}>向下滑入</option>
                    <option value="blur" ${itr==='blur'?'selected':''}>模糊溶解</option>
                    <option value="kenburns" ${itr==='kenburns'?'selected':''}>Ken Burns 缓速缩放</option>
                    <option value="none" ${itr==='none'?'selected':''}>无（瞬间切换）</option>
                </select>
            </div>
            <div class="form-group">
                <label>图片链接</label>
                <p style="color:#c0a062; font-size:0.8rem; margin-bottom:6px;">可在 <a href="${IMG_HOST_HINT}" target="_blank" style="color:#6cf; text-decoration:underline;">${IMG_HOST_HINT}</a> 上传图片获取直链</p>
                <input type="text" id="e-node-img" value="${escapeHtml(node.img||'')}" oninput="const i=document.getElementById('preview-img'); i.src=this.value; i.style.display=this.value?'block':'none';">
                <div style="text-align:center;margin-top:10px;"><img id="preview-img" src="${escapeHtml(node.img||'')}" style="max-width:100%; max-height:150px; display:${node.img?'block':'none'}; margin:0 auto;"></div>
            </div>
        `;
    }
    else if (node.type === 'bgm') {
        html = `
            <div class="form-group"><label>上传 BGM（推荐登录后上传）</label><input type="file" id="e-node-bgm-file" accept="audio/*" style="width:100%;"></div>
            <div class="form-group"><label>或填音频直链</label><input type="text" id="e-node-bgm" value="${escapeHtml(node.bgm||'')}" placeholder="https://... .mp3"></div>
            <div style="text-align:right;margin-top:10px;"><button class="text-btn" style="color:#d9534f;" onclick="document.getElementById('clear-bgm-flag').value='1'; showToast('点击确定后清空 BGM');">清空</button><input type="hidden" id="clear-bgm-flag" value="0"></div>
        `;
    }
    else if (node.type === 'sfx') {
        const volPct = Math.round((typeof node.vol === 'number' ? node.vol : 1) * 100);
        html = `
            <p style="color:#c0a062; font-size:0.85rem; margin-bottom:15px; line-height:1.5;">播放到该节点时触发音效，可与 BGM 同时播放。适合「门响、脚步、惊呼」等瞬时音效；勾选循环可做环境音。</p>
            <div class="form-group"><label>上传音效文件</label><input type="file" id="e-node-sfx-file" accept="audio/*" style="width:100%;"></div>
            <div class="form-group"><label>或填音频直链</label><input type="text" id="e-node-sfx" value="${escapeHtml(node.sfx||'')}" placeholder="https://... .mp3 / .wav"></div>
            <div class="form-group"><label>音量：<span id="e-node-sfx-vol-val">${volPct}%</span></label><input type="range" id="e-node-sfx-vol" min="0" max="100" value="${volPct}" style="width:100%;" oninput="document.getElementById('e-node-sfx-vol-val').innerText=this.value+'%';"></div>
            <label style="display:flex; align-items:center; gap:6px; cursor:pointer; color:#fff; margin-bottom:10px;"><input type="checkbox" id="e-node-sfx-loop" ${node.loop ? 'checked' : ''}> 循环播放</label>
            <div style="text-align:right;margin-top:10px;"><button class="text-btn" style="color:#d9534f;" onclick="document.getElementById('clear-sfx-flag').value='1'; showToast('点击确定后停止 / 清空音效');">停止 / 清空</button><input type="hidden" id="clear-sfx-flag" value="0"></div>
        `;
    }
    else if (node.type === 'effect') {
        const durVal = Number.isFinite(Number(node.dur)) ? Number(node.dur) : 0.4;
        html = `
            <p style="color:#c0a062; font-size:0.85rem; margin-bottom:15px; line-height:1.5;">播放到该节点时触发一次性屏幕特效，然后继续剧情。适合冲击、惊吓、回忆闪回等场景。</p>
            <div class="form-group">
                <label>特效类型</label>
                <select id="e-node-fx-type" style="width:100%; padding:8px; border-radius:8px; border:1px solid #ccc;">
                    <option value="flash-white" ${node.fx==='flash-white'?'selected':''}>闪白（强光 / 回忆）</option>
                    <option value="flash-red" ${node.fx==='flash-red'?'selected':''}>闪红（冲击 / 危险）</option>
                    <option value="flash-black" ${node.fx==='flash-black'?'selected':''}>黑屏闪烁（惊吓 / 转场）</option>
                    <option value="shake" ${node.fx==='shake'?'selected':''}>镜头震动（爆炸 / 摔倒）</option>
                </select>
            </div>
            <div class="form-group"><label>持续时长（秒）</label><input type="number" id="e-node-fx-dur" min="0.1" max="3" step="0.1" value="${durVal}" style="width:120px; padding:8px; border-radius:8px; border:1px solid #ccc;"></div>
        `;
    }
    else if (node.type === 'chapter_select') {
        const unlockList = Array.isArray(node.chUnlock) ? node.chUnlock : (Array.isArray(node.chHidden) ? node.chHidden : []);
        const unlockSet = new Set(unlockList);
        const chChecks = (story.chapters || []).map(c => `
            <label style="display:flex; align-items:center; gap:8px; padding:6px 0; cursor:pointer; color:#ddd; font-size:0.9rem;">
                <input type="checkbox" class="ch-hide-cb" value="${c.id}" ${unlockSet.has(c.id) ? 'checked' : ''}>
                ${escapeHtml(c.title || '未命名章节')}
            </label>
        `).join('');
        html = `
            <p style="color:#c0a062; font-size:0.85rem; margin-bottom:15px; line-height:1.6;">
                结局式触发：播放到该节点时暂停剧情，播放下方自定义开屏（文案/音乐/间隔可改），然后回到章节目录。
                勾选的章节 = 待解锁的「魔王章节」：在目录里平时显示为 <b>？？？ 未解锁</b>，读到本节点后永久解锁并以 NEW 标出。
                目录<b>只新增不替换</b>；可放在章节末尾当结局用，不同节点解锁不同章节，营造「另一条路」。
            </p>
            <div class="form-group">
                <label>目录显示范围</label>
                <select id="e-node-chscope" style="width:100%; padding:8px; border-radius:5px; border:1px solid #ccc;">
                    <option value="visible" ${node.scope !== 'all' ? 'selected' : ''}>仅作者选定的章节</option>
                    <option value="all" ${node.scope === 'all' ? 'selected' : ''}>全部章节</option>
                </select>
                <p style="font-size:0.75rem; color:#888; margin-top:5px;">「作者选定」指章节管理里标记为「目录可见」的章节。</p>
            </div>
            <div class="form-group">
                <label>触发后解锁的章节（魔王章节，勾选 = 由本节点解锁）</label>
                <div id="ch-hide-list" style="max-height:180px; overflow-y:auto; border:1px solid #444; border-radius:8px; padding:6px 12px; background:#111;">
                    ${(story.chapters || []).length ? chChecks : '<p style="color:#888; padding:10px;">暂无章节</p>'}
                </div>
            </div>
            <div class="form-group">
                <label>自定义开屏文案（每行一句，留空用全局）</label>
                <textarea id="e-node-chintro-lines" style="width:100%; min-height:90px; padding:8px; border-radius:5px; border:1px solid #ccc; background:#fff; color:#000;" placeholder="所有的词语，都是雨的旋律">${escapeHtml(node.chIntroLines || '')}</textarea>
            </div>
            <div class="form-group">
                <label>自定义开屏音乐（URL，留空用全局）</label>
                <input type="text" id="e-node-chintro-music" value="${escapeHtml(node.chIntroMusic || '')}" placeholder="https://... .mp3" style="width:100%; padding:8px; border-radius:5px; border:1px solid #ccc;">
            </div>
            <div class="form-group">
                <label>文案间隔（秒，留空用全局）</label>
                <input type="number" id="e-node-chintro-interval" min="1" max="30" value="${node.chIntroInterval != null ? escapeHtml(String(node.chIntroInterval)) : ''}" placeholder="3" style="width:120px; padding:8px; border-radius:5px; border:1px solid #ccc;">
            </div>
        `;
    }
    else if (node.type === 'branch') {
        html = `
            <p style="color:#c0a062; font-size:0.85rem; margin-bottom:15px; line-height:1.5;">
                提示：可以添加任意数量的选项。「要求条件」需与解锁节点里填写的内容完全一致。<br>
                「下一章入口标签」用于<b>跨章伏笔</b>：填了之后，玩家选这个选项后，<b>后续任意章节</b>都会从对应标签的入口节点进入，直到被新的分支选择覆盖。
            </p>
            <div id="branch-opt-list" style="margin-bottom:15px;"></div>
            <button class="glass-btn" style="width:100%; border:1px dashed #c0a062; color:#c0a062 !important;" onclick="addBranchOptInput()">+ 添加新选项</button>
        `;
    }
    else return;

    openModal("编辑节点", html, async () => {
        const n = getStories().find(s => s.id === currentManageId).chapters.find(c => c.id === currentChapterId).nodes.find(x => x.id === id);
        if (!n) return;

        if (n.type === 'dialogue') {
            n.name = document.getElementById('e-node-name').value;
            n.text = document.getElementById('e-node-text').value;
            n.setVars = document.getElementById('e-node-setvars').value.trim();
            const ek = document.getElementById('e-node-entrykey');
            if (ek) n.entryKey = ek.value.trim();
        }
        else if (n.type === 'narration' || n.type === 'end') {
            n.text = document.getElementById('e-node-text').value;
            n.setVars = document.getElementById('e-node-setvars').value.trim();
            const ek = document.getElementById('e-node-entrykey');
            if (ek) n.entryKey = ek.value.trim();
        }
        else if (n.type === 'figure') {
            n.action = document.getElementById('e-node-figure-action').value;
            delete n.pos;
            if (n.action === 'show') {
                n.img = document.getElementById('e-node-img').value;
                const stageImg = document.getElementById('fig-stage-img');
                if (stageImg) {
                    const fx = Number(stageImg.dataset.figX);
                    const fy = Number(stageImg.dataset.figY);
                    const fs = Number(stageImg.dataset.figScale);
                    n.figX = Number.isFinite(fx) ? fx : 50;
                    n.figY = Number.isFinite(fy) ? fy : 0;
                    n.figScale = Number.isFinite(fs) ? fs : 1;
                }
            }
            const animSel = document.getElementById('e-node-figure-anim');
            if (animSel) n.anim = animSel.value;
            delete n.hide;
        }
        else if (n.type === 'effect') {
            const fxt = document.getElementById('e-node-fx-type');
            const fxd = document.getElementById('e-node-fx-dur');
            n.fx = fxt ? fxt.value : 'flash-white';
            const dv = fxd ? parseFloat(fxd.value) : NaN;
            n.dur = Number.isFinite(dv) ? Math.min(3, Math.max(0.1, dv)) : 0.4;
        }
        else if (n.type === 'illustration') {
            n.hide = document.getElementById('e-node-illus-hide').checked;
            if (!n.hide) n.img = document.getElementById('e-node-img').value;
            const ts = document.getElementById('e-node-illus-trans');
            n.trans = ts ? ts.value : 'fade';
        }
        else if (n.type === 'branch') {
            const rows = document.querySelectorAll('#branch-opt-list .branch-opt-row');
            const newOpts = [];
            rows.forEach(row => {
                const t = row.querySelector('.opt-text').value.trim();
                const r = row.querySelector('.opt-req') ? row.querySelector('.opt-req').value.trim() : '';
                const next = row.querySelector('.opt-next') ? row.querySelector('.opt-next').value.trim() : '';
                if (t) newOpts.push({ text: t, reqVars: r, nextEntry: next });
            });
            n.options = newOpts.length > 0 ? newOpts : [{ text: '选项A', reqVars: '' }];
            
            const st = getStories().find(s => s.id === currentManageId);
            st.chapters.find(c => c.id === currentChapterId).edges = st.chapters.find(c => c.id === currentChapterId).edges.filter(e => {
                return !(e.from === id && e.branchIndex !== undefined && e.branchIndex >= n.options.length);
            });
        }
        else if (n.type === 'bgm') {
            const clearFlag = document.getElementById('clear-bgm-flag').value === '1';
            const fileInput = document.getElementById('e-node-bgm-file');
            const urlInput = document.getElementById('e-node-bgm');

            if (clearFlag) {
                n.bgm = '';
                showToast("已清空 BGM");
            } else if (fileInput.files.length > 0) {
                const file = fileInput.files[0];
                if (supabaseClient && currentUser) {
                    showToast("上传中...");
                    try {
                        const rawName = file.name;
                        const ext = rawName.substring(rawName.lastIndexOf('.'));
                        const baseName = rawName.substring(0, rawName.lastIndexOf('.'));
                        const safeBase = baseName.replace(/[^a-zA-Z0-9_\-]/g, '_');
                        const safeFileName = safeBase + ext;

                        const { data, error } = await supabaseClient.storage.from('audio').upload(`bgm_${Date.now()}_${safeFileName}`, file);
                        if (error) throw error;
                        n.bgm = supabaseClient.storage.from('audio').getPublicUrl(data.path).data.publicUrl;
                        showToast("BGM 上传成功");
                    } catch (e) {
                        console.error("BGM upload failed:", e);
                        showToast("BGM 上传失败：" + (e.message || '请检查 Supabase storage 桶 "audio" 是否存在且为 public'));
                        return false;
                    }
                } else {
                    const base64 = await new Promise((resolve, reject) => {
                        const r = new FileReader(); r.onload = ev => resolve(ev.target.result); r.onerror = reject; r.readAsDataURL(file);
                    });
                    if (base64.length > 3 * 1024 * 1024) { showToast("文件过大（>3MB），请登录后上传或填写音频 URL"); return false; }
                    n.bgm = base64;
                    showToast("已使用本地 BGM（建议登录上传）");
                }
            } else if (urlInput.value.trim()) {
                n.bgm = urlInput.value.trim();
                showToast("BGM 链接已保存");
            }
        }
        else if (n.type === 'chapter_select') {
            n.scope = document.getElementById('e-node-chscope').value === 'all' ? 'all' : 'visible';
            n.chUnlock = Array.from(document.querySelectorAll('#ch-hide-list .ch-hide-cb:checked')).map(cb => cb.value).filter(Boolean);
            delete n.chHidden;
            n.chIntroLines = document.getElementById('e-node-chintro-lines').value;
            n.chIntroMusic = document.getElementById('e-node-chintro-music').value.trim();
            const iv = document.getElementById('e-node-chintro-interval').value;
            const ivNum = Number(iv);
            if (iv !== '' && Number.isFinite(ivNum)) n.chIntroInterval = Math.max(1, Math.min(30, ivNum));
            else delete n.chIntroInterval;
        }
        else if (n.type === 'sfx') {
            const clearFlag = document.getElementById('clear-sfx-flag').value === '1';
            const fileInput = document.getElementById('e-node-sfx-file');
            const urlInput = document.getElementById('e-node-sfx');
            const volInput = document.getElementById('e-node-sfx-vol');
            const loopInput = document.getElementById('e-node-sfx-loop');
            n.vol = volInput ? parseInt(volInput.value, 10) / 100 : (typeof n.vol === 'number' ? n.vol : 1);
            n.loop = !!(loopInput && loopInput.checked);
            if (clearFlag) {
                n.sfx = ''; n.stop = true;
                showToast("已设置为停止音效");
            } else if (fileInput && fileInput.files.length > 0) {
                try {
                    n.sfx = await _uploadAudioAsset(fileInput.files[0]);
                    n.stop = false;
                    showToast("音效已保存");
                } catch (e) {
                    showToast("音效保存失败：" + (e.message || e));
                    return false;
                }
            } else if (urlInput && urlInput.value.trim()) {
                n.sfx = urlInput.value.trim(); n.stop = false;
                showToast("音效链接已保存");
            }
        }

        saveStories(getStories());
        renderNodeEditor();
    });

    if (node.type === 'figure') {
        setTimeout(() => {
            initFigureNodeStage(node);
            const sel = document.getElementById('e-node-sprite-select');
            if (sel) sel.onchange = () => {
                if (!sel.value) return;
                const imgInput = document.getElementById('e-node-img');
                imgInput.value = sel.value;
                updateFigureStageImg(sel.value);
            };
        }, 0);
    }
    if (node.type === 'branch') {
        setTimeout(() => {
            const list = document.getElementById('branch-opt-list');
            if (list) {
                list.innerHTML = '';
                node.options.forEach(opt => addBranchOptInput(opt.text || '', opt.reqVars || '', opt.nextEntry || ''));
            }
        }, 0);
    }
}

// ================= 自动排版算法 =================
function autoLayout() {
    const st = getStories().find(s => s.id === currentManageId);
    if (!st) return;
    const ch = st.chapters.find(c => c.id === currentChapterId);
    if (!ch || !ch.nodes || ch.nodes.length === 0) {
        return showToast("没有节点需要排版");
    }
    if (!Array.isArray(ch.edges)) ch.edges = [];

    if (ch.nodes.length === 1) {
        ch.nodes[0].x = 100;
        ch.nodes[0].y = 150;
        saveStories(getStories());
        renderNodeEditor();
        showToast("排版完成");
        return;
    }

    const nodeIds = new Set(ch.nodes.map(n => n.id));
    const adj = {}, inDeg = {}, parentsOf = {};
    ch.nodes.forEach(n => { adj[n.id] = []; inDeg[n.id] = 0; parentsOf[n.id] = []; });

    ch.edges.forEach(e => {
        if (!nodeIds.has(e.from) || !nodeIds.has(e.to)) return;
        if (e.from === e.to) return;
        adj[e.from].push(e.to);
        inDeg[e.to]++;
        parentsOf[e.to].push(e.from);
    });

    const q = ch.nodes.filter(n => inDeg[n.id] === 0).map(n => n.id);
    const topo = [];
    const queueCopy = [...q];
    const degCopy = { ...inDeg };
    while (queueCopy.length > 0) {
        const id = queueCopy.shift();
        topo.push(id);
        (adj[id] || []).forEach(to => {
            degCopy[to]--;
            if (degCopy[to] === 0) queueCopy.push(to);
        });
    }

    const level = {};
    ch.nodes.forEach(n => level[n.id] = 0);
    topo.forEach(id => {
        (adj[id] || []).forEach(to => {
            const newLvl = level[id] + 1;
            if (newLvl > level[to]) level[to] = newLvl;
        });
    });

    const reachedSet = new Set(topo);
    const unreached = ch.nodes.filter(n => !reachedSet.has(n.id));
    if (unreached.length > 0) {
        let maxLvl = 0;
        Object.values(level).forEach(v => { if (v > maxLvl) maxLvl = v; });
        unreached.forEach(n => {
            const ps = parentsOf[n.id] || [];
            const parentLevels = ps.map(pid => level[pid]).filter(v => v !== undefined);
            let myLvl = maxLvl + 1;
            if (parentLevels.length > 0) {
                myLvl = Math.max(Math.max(...parentLevels) + 1, maxLvl + 1);
            }
            level[n.id] = myLvl;
        });
    }

    const groups = {};
    ch.nodes.forEach(n => {
        const l = level[n.id];
        if (!groups[l]) groups[l] = [];
        groups[l].push(n);
    });
    const sortedLevels = Object.keys(groups).map(Number).sort((a, b) => a - b);

    const gapX = 320, gapY = 140, startX = 100, startY = 100;
    const maxInLevel = Math.max(...sortedLevels.map(l => groups[l].length));
    const centerY = startY + (maxInLevel - 1) * gapY / 2;

    const origIdx = {};
    ch.nodes.forEach((n, i) => origIdx[n.id] = i);

    const rowY = {};

    sortedLevels.forEach((l, idx) => {
        const nodes = groups[l];
        if (idx === 0) {
            nodes.sort((a, b) => {
                const ya = Number(a.y) || 0, yb = Number(b.y) || 0;
                if (ya !== yb) return ya - yb;
                return (origIdx[a.id] || 0) - (origIdx[b.id] || 0);
            });
        } else {
            nodes.sort((a, b) => {
                const avgY = (n) => {
                    const ps = parentsOf[n.id] || [];
                    const ys = ps.map(pid => rowY[pid]).filter(v => v !== undefined);
                    if (ys.length === 0) return Infinity;
                    return ys.reduce((s, v) => s + v, 0) / ys.length;
                };
                const av = avgY(a), bv = avgY(b);
                if (av !== bv) return av - bv;
                const ya = Number(a.y) || 0, yb = Number(b.y) || 0;
                if (ya !== yb) return ya - yb;
                return (origIdx[a.id] || 0) - (origIdx[b.id] || 0);
            });
        }

        const totalH = (nodes.length - 1) * gapY;
        const baseY = centerY - totalH / 2;
        nodes.forEach((n, i) => {
            n.x = startX + idx * gapX;
            n.y = baseY + i * gapY;
            rowY[n.id] = n.y;
        });
    });

    let maxX = 0, maxY = 0;
    ch.nodes.forEach(n => {
        const ex = (n.x || 0) + 260;
        const ey = (n.y || 0) + 100;
        if (ex > maxX) maxX = ex;
        if (ey > maxY) maxY = ey;
    });
    const canvas = document.getElementById('node-canvas');
    const svg = document.getElementById('node-svg');
    if (canvas && svg) {
        const newW = Math.max(3000, maxX + 200);
        const newH = Math.max(3000, maxY + 200);
        canvas.style.width = newW + 'px';
        canvas.style.height = newH + 'px';
        svg.setAttribute('width', newW);
        svg.setAttribute('height', newH);
        svg.style.width = newW + 'px';
        svg.style.height = newH + 'px';
    }

    saveStories(getStories());
    renderNodeEditor();
    showToast("排版完成");
}

// ================= 新建与管理 =================
function openAddChapterModal() {
    openModal("新章节", `<input type="text" id="m-ch-title" placeholder="标题">`, () => {
        const t = document.getElementById('m-ch-title').value;
        if(!t) return;
        const s = getStories().find(x => x.id === currentManageId);
        if(!s.chapters) s.chapters = [];
        s.chapters.push({ id: 'ch_' + Date.now(), title: t, nodes: [], edges: [] });
        saveStories(getStories());
        renderManageSubPage('chapters');
    });
}

function openAddCharacterModal() {
    openModal("新角色", `<input type="text" id="m-c-name" placeholder="名字"><textarea id="m-c-desc" rows="3" placeholder="简介" style="margin-top:10px;"></textarea>`, () => {
        const n = document.getElementById('m-c-name').value;
        if(!n) return;
        const s = getStories().find(x => x.id === currentManageId);
        if(!s.characters) s.characters = [];
        s.characters.push({ id: 'char_' + Date.now(), name: n, desc: document.getElementById('m-c-desc').value, sprites: [] });
        saveStories(getStories());
        renderManageSubPage('characters');
    });
}

function openAddPlotModal() {
    openModal("新地点", `<input type="text" id="m-p-title" placeholder="名称"><textarea id="m-p-desc" rows="3" placeholder="描述" style="margin-top:10px;"></textarea>`, () => {
        const t = document.getElementById('m-p-title').value;
        if(!t) return;
        const s = getStories().find(x => x.id === currentManageId);
        if(!s.plots) s.plots = [];
        s.plots.push({ id: 'plot_' + Date.now(), title: t, desc: document.getElementById('m-p-desc').value, x: 50, y: 50 });
        saveStories(getStories());
        renderManageSubPage('plots');
    });
}

function openAddWikiModal() {
    const s = getStories().find(x => x.id === currentManageId);
    const chapterOpts = (s.chapters || []).map(c=>`<option value="${c.id}">读完 ${escapeHtml(c.title)} 解锁</option>`).join('');
    openModal("新词条", `<input type="text" id="m-w-term" placeholder="词条名"><textarea id="m-w-content" rows="3" placeholder="内容" style="margin-top:10px;"></textarea><select id="m-w-unlock" style="margin-top:10px;width:100%;padding:5px;"><option value="">所有人可见</option>${chapterOpts}</select>`, () => {
        const t = document.getElementById('m-w-term').value;
        if(!t) return;
        if(!s.wiki) s.wiki = [];
        s.wiki.push({ id: 'wiki_' + Date.now(), term: t, content: document.getElementById('m-w-content').value, unlockChapter: document.getElementById('m-w-unlock').value });
        saveStories(getStories());
        renderManageSubPage('wiki');
    });
}

function openAddRelationshipModal() {
    const s = getStories().find(x=>x.id===currentManageId);
    if(!s.characters || s.characters.length < 2) return showToast("需要至少2个角色");
    const opts = s.characters.map(c=>`<option value="${escapeHtml(c.name)}">${escapeHtml(c.name)}</option>`).join('');
    openModal("添加关系", `<div class="form-group"><label>A</label><select id="m-rel-from">${opts}</select></div><div class="form-group"><label>B</label><select id="m-rel-to">${opts}</select></div><div class="form-group"><label>标签</label><input type="text" id="m-rel-label"></div>`, () => {
        const f = document.getElementById('m-rel-from').value;
        const t = document.getElementById('m-rel-to').value;
        const l = document.getElementById('m-rel-label').value;
        if(f===t || !l) return;
        if(!s.relationships) s.relationships = [];
        s.relationships = s.relationships.filter(r => !(r.from === f && r.to === t) && !(r.from === t && r.to === f));
        s.relationships.push({ from: f, to: t, label: l });
        saveStories(getStories());
        switchCharTab('graph');
    });
}

function saveStoryInfo() {
    const s = getStories().find(x => x.id === currentManageId);
    if(!s) return;
    s.title = document.getElementById('edit-title').value;
    s.intro = document.getElementById('edit-intro').value;
    s.tags = document.getElementById('edit-tags').value.split(/[，,]/).map(t=>t.trim()).filter(Boolean);
    s.cover = document.getElementById('edit-cover').value;
    saveStories(getStories());
    showToast("已保存");
    setTimeout(()=>{ location.hash = `#manage/${s.id}`; }, 500);
}

function switchCharTab(t) {
    document.getElementById('tab-char-list').classList.toggle('active', t==='list');
    document.getElementById('tab-char-graph').classList.toggle('active', t==='graph');
    document.getElementById('char-content-list').style.display = t==='list'?'flex':'none';
    document.getElementById('char-content-graph').style.display = t==='graph'?'block':'none';
    if(t==='graph') renderRelationshipGraph();
}

function renderRelationshipGraph() {
    const s = getStories().find(x => x.id === currentManageId);
    const area = document.getElementById('relationship-graph-area');
    if (!s || !s.characters || s.characters.length < 2) { area.innerHTML = ''; return; }
    const chars = s.characters, rels = s.relationships || [];
    const nodes = chars.map((c, i) => {
        const a = (i / chars.length) * 2 * Math.PI - Math.PI / 2;
        return { ...c, x: 400 + 150 * Math.cos(a), y: 250 + 150 * Math.sin(a) };
    });
    let svg = `<svg width="100%" height="100%" viewBox="0 0 800 500" preserveAspectRatio="xMidYMid meet">`;
    rels.forEach(r => {
        const n1 = nodes.find(n => n.name === r.from), n2 = nodes.find(n => n.name === r.to);
        if (n1 && n2) {
            svg += `<line x1="${n1.x}" y1="${n1.y}" x2="${n2.x}" y2="${n2.y}" stroke="#ccc" stroke-width="2" />`;
            const mx = (n1.x + n2.x) / 2, my = (n1.y + n2.y) / 2;
            svg += `<rect x="${mx-30}" y="${my-12}" width="60" height="24" fill="#fcf9f2" rx="12" />`;
            svg += `<text x="${mx}" y="${my+4}" fill="#c0a062" font-size="13" text-anchor="middle" font-weight="bold">${escapeHtml(r.label)}</text>`;
        }
    });
    nodes.forEach(n => {
        svg += `<g transform="translate(${n.x}, ${n.y})"><circle r="45" fill="#fff" stroke="#c0a062" stroke-width="2"/><text y="5" fill="#333" font-size="15" font-weight="bold" text-anchor="middle">${escapeHtml(n.name)}</text></g>`;
    });
    area.innerHTML = svg + `</svg>`;
}

function exportData() {
    const dataStr = JSON.stringify(localStoriesCache, null, 2);
    const blob = new Blob([dataStr], {type: "application/json"});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `backup.json`;
    a.click();
}

function importData(e) {
    const input = e.target;
    const f = input.files[0];
    if(!f) return;
    const r = new FileReader();
    r.onload = (ev) => {
        try {
            let imp = JSON.parse(ev.target.result);
            if(!Array.isArray(imp)) imp = imp.stories || [imp];
            let nc = [...localStoriesCache];
            let added = 0, updated = 0;
            imp.forEach(x => {
                if(x && x.id && x.title) {
                    const idx = nc.findIndex(y => y.id === x.id);
                    if(idx === -1) { nc.push(x); added++; }
                    else { nc[idx] = x; updated++; }
                }
            });
            saveStories(nc);
            renderWorkspace();
            showToast(`导入成功：新增 ${added} 篇，更新 ${updated} 篇`);
        } catch(err) {
            showToast("格式错误，请选择正确的备份文件");
        } finally {
            input.value = ''; // 允许重复导入同一文件
        }
    };
    r.onerror = () => { showToast("读取文件失败"); input.value = ''; };
    r.readAsText(f);
}

// ================= 预览 =================
function previewChapter() {
    if (!currentManageId || !currentChapterId) return;
    const story = getStories().find(s => s.id === currentManageId);
    if (!story) return;
    const chapter = (story.chapters || []).find(c => c.id === currentChapterId);
    if (!chapter) return;

    const entries = [];
    (chapter.nodes || []).forEach(n => {
        if (!n || !n.type) return;
        if (n.type === 'start') {
            entries.push({
                nodeId: n.id,
                label: n.entryKey
                    ? `开始 · [${n.entryKey}]`
                    : '默认入口（无标签开始）'
            });
        } else if ((n.type === 'dialogue' || n.type === 'narration') && n.entryKey) {
            const textPreview = (n.text || '').substring(0, 24);
            const more = (n.text || '').length > 24 ? '...' : '';
            entries.push({
                nodeId: n.id,
                label: `[${n.entryKey}] ${n.type === 'dialogue' ? (n.name || '角色') : '旁白'}：${textPreview}${more}`
            });
        }
    });

    if (entries.length === 0) {
        if (!chapter.nodes || chapter.nodes.length === 0) {
            return showToast("本章还没有节点，无法预览");
        }
        _startPreviewWith(chapter.nodes[0].id);
        return;
    }

    if (entries.length === 1) {
        _startPreviewWith(entries[0].nodeId);
        return;
    }

    let html = `
        <p style="color:#c0a062; font-size:0.85rem; margin-bottom:15px; line-height:1.6;">
            本章有 <b>${entries.length}</b> 个可能的入口（多个开始节点，或带入口标签的节点）。
            请选择从哪个入口开始预览。<br>
            <span style="color:#888;">本次预览不会影响读者的真实进度和分支走向。</span>
        </p>
        <div style="max-height:50vh; overflow-y:auto; display:flex; flex-direction:column; gap:8px;">
    `;
    entries.forEach(e => {
        html += `
            <button class="glass-btn"
                style="text-align:left; padding:12px 15px; border-color:#c0a062; color:#fff !important; background:rgba(192,160,98,0.15); white-space:normal; line-height:1.4; word-break:break-word;"
                onclick="startPreviewFrom('${e.nodeId}')">
                ${escapeHtml(e.label)}
            </button>
        `;
    });
    html += `</div>`;

    document.getElementById('modal-title').innerText = '选择预览入口';
    document.getElementById('modal-content').innerHTML = html;
    const btn = document.getElementById('modal-confirm-btn');
    btn.innerText = '关闭';
    btn.onclick = () => closeModal();
    document.getElementById('modal-overlay').classList.add('active');
}

function _startPreviewWith(nodeId) {
    window._isPreview = true;
    window._pendingResume = null;
    window._previewEntryNodeId = nodeId || null;
    location.hash = `#play/${currentManageId}/${currentChapterId}`;
}

function startPreviewFrom(nodeId) {
    closeModal();
    _startPreviewWith(nodeId);
}

// ================= 播放器核心 =================
function startPlayer(sid, cid) {
    playStoryId = sid;
    // 清理上一次播放残留的遮罩/选择/历史面板，避免重进播放器时被整屏盖住
    const _endOv = document.getElementById('chapter-end-overlay');
    if (_endOv) _endOv.classList.remove('active');
    const _histPanel = document.getElementById('history-panel');
    if (_histPanel) _histPanel.classList.remove('open');
    const _choices = document.getElementById('choices-container');
    if (_choices) _choices.style.display = 'none';
    const s = getStories().find(x => x.id === sid);
    if (!s) {
        // 深链/重启后直接进入播放器时，作品数据可能还没从云端拉取
        if (!window._playLoadRetry) {
            window._playLoadRetry = true;
            showToast("正在加载作品…");
            // 云端拉取加超时，网络异常时不会一直停留在黑屏
            Promise.race([
                Promise.resolve().then(() => pullFromCloud()),
                new Promise(res => setTimeout(res, 4000))
            ]).catch(() => {}).then(() => {
                window._playLoadRetry = false;
                if (getStories().some(x => x.id === sid)) { if (location.hash.startsWith('#play/' + sid + '/')) startPlayer(sid, cid); }
                else { showToast("作品未同步，请检查网络后重试"); location.hash = '#workspace'; }
            });
        } else {
            showToast("作品未同步，请检查网络后重试");
            location.hash = '#workspace';
        }
        return;
    }
    playChap = (s.chapters || []).find(x => x.id === cid);
    if (!playChap) { showToast("章节不存在"); location.hash = `#detail/${sid}`; return; }

    if (!window._isPreview && !window._pendingResume) {
        window._isPreview = false;
    }

    document.getElementById('bg-layer').style.backgroundImage = s.bg ? `url('${s.bg}')` : 'none';
    ['left', 'center', 'right'].forEach(pos => { const f = document.getElementById('figure-layer-' + pos); if (f) { f.style.display = 'none'; f.src = ''; delete f.dataset.figSrc; delete f.dataset.charId; delete f.dataset.figX; delete f.dataset.figY; delete f.dataset.figScale; f.style.opacity = ''; f.style.transition = ''; f.classList.remove.apply(f.classList, FIGURE_ANIM_CLASSES); } });
    stopBgmForce();
    stopSfx();

    const _fx = document.getElementById('fx-layer');
    if (_fx) { _fx.className = ''; _fx.style.cssText = ''; _fx.style.display = 'none'; }
    const _bg2 = document.getElementById('bg-layer');
    if (_bg2) _bg2.classList.remove('bg-kenburns');
    const _vp = document.getElementById('view-player');
    if (_vp) { _vp.classList.remove('fx-shake'); _vp.style.animationDuration = ''; }
    _lastSpeaker = '';

    document.getElementById('choices-container').style.display = 'none';
    hist = []; updateHist();
    isAuto = false; isSkip = false;
    clearTimeout(autoT); clearTimeout(skipT);
    document.getElementById('btn-auto').style.color = '#fff';
    document.getElementById('btn-skip').style.color = '#fff';

    if (window._isPreview) {
        currentVars = [];
        const previewEntryId = window._previewEntryNodeId;
        window._previewEntryNodeId = null;

        let chosen = null;
        if (previewEntryId) {
            chosen = (playChap.nodes || []).find(n => n.id === previewEntryId) || null;
        }
        if (!chosen) {
            const startNodes = (playChap.nodes || []).filter(n => n.type === 'start');
            chosen = startNodes.find(n => !n.entryKey) || startNodes[0] || (playChap.nodes || [])[0] || null;
        }
        if (!chosen) {
            showToast("本章没有可用节点");
            window._isPreview = false;
            location.hash = `#manage/${sid}/node-editor/${cid}`;
            return;
        }
        currNodeId = chosen.id;
        processNode();
        return;
    }

    let chosen = null;
    const ps = loadPlayState(sid);

    if (window._forceEntry) {
        window._forceEntry = false;
        window._pendingResume = null;
        currentVars = Array.isArray(ps.vars) ? [...ps.vars] : [];
        
        if (ps.pendingEntry) {
            chosen = (playChap.nodes || []).find(n => (n.entryKey || '') === ps.pendingEntry) || null;
        }
    } else {
        const rp = window._pendingResume;
        window._pendingResume = null;

        if (rp && rp.chapterId === cid && rp.nodeId) {
            currentVars = Array.isArray(rp.vars) ? [...rp.vars] : [];
            ps.pendingEntry = rp.pendingEntry || '';
            ps.vars = [...currentVars];
            savePlayState(sid, ps);
            chosen = (playChap.nodes || []).find(n => n.id === rp.nodeId) || null;

            if (chosen) {
                const bgLayer = document.getElementById('bg-layer');
                if (bgLayer) bgLayer.style.backgroundImage = rp.bgImage || (s.bg ? `url('${s.bg}')` : 'none');
                
                ['left', 'center', 'right'].forEach(pos => {
                    const f = document.getElementById('figure-layer-' + pos);
                    if (!f) return;
                    const val = rp.figures ? rp.figures[pos] : null;
                    const src = typeof val === 'string' ? val : (val && val.src);
                    if (src) {
                        f.src = src;
                        f.style.display = 'block';
                        f.style.opacity = 1;
                        if (val && typeof val === 'object') {
                            applyFigureNodeStyle(f, val.x, val.scale, val.y);
                            f.dataset.charId = val.charId || '';
                        }
                    }
                    else { f.style.display = 'none'; }
                });
                if (rp.bgm) {
                    playBgmWithFade(rp.bgm);
                }
            }
        } else {
            // 【核心修复】如果没有断点也没有强制跨章，绝不继承任何变量！
            currentVars = []; 
            ps.vars = [];
            ps.pendingEntry = '';
            savePlayState(sid, ps);

            if (ps.pendingEntry) {
                chosen = (playChap.nodes || []).find(n => (n.entryKey || '') === ps.pendingEntry) || null;
            }
        }
    }

    if (!chosen) {
        const startNodes = (playChap.nodes || []).filter(n => n.type === 'start');
        chosen = startNodes.find(n => !n.entryKey) || startNodes[0] || null;
    }

    if (!chosen) {
        showToast("本章无可用入口节点");
        location.hash = `#detail/${sid}`;
        return;
    }

    currNodeId = chosen.id;
    processNode();
}

function processNode() {
    clearTimeout(autoT); clearTimeout(skipT);
    saveReadProgress();

    const n = (playChap.nodes || []).find(x => x.id === currNodeId);
    if (!n) { showChapterEnd(""); return; }
    if (n.type === 'end') { showChapterEnd(n.text || ""); return; }
    if (n.type === 'start') { nextNode(); return; }

    if (n.type === 'chapter_select') {
        // 到达「章节选择」节点：结局式触发，播放开屏并解锁指定的「魔王章节」，然后回到章节目录
        document.getElementById('textbox-container').style.display = 'none';
        document.getElementById('choices-container').innerHTML = '';
        document.getElementById('choices-container').style.display = 'none';
        clearTimeout(autoT); clearTimeout(skipT);
        stopBgmForce(); stopSfx();
        const story = getStories().find(s => s.id === playStoryId);
        if (story) {
            const customLines = String(n.chIntroLines || '').split('\n').map(s => s.trim()).filter(Boolean);
            const unlockList = Array.isArray(n.chUnlock) ? n.chUnlock : (Array.isArray(n.chHidden) ? n.chHidden : []);
            openChapterSplash(story, {
                scope: n.scope === 'all' ? 'all' : 'visible',
                fromPlayer: true,
                unlock: unlockList.filter(Boolean),
                customLines,
                customMusic: n.chIntroMusic || '',
                customInterval: Number.isFinite(Number(n.chIntroInterval)) ? Number(n.chIntroInterval) : null,
                triggerChapterId: playChap ? playChap.id : '',
                triggerNodeId: n.id
            });
        }
        return;
    }

    if ((n.type === 'dialogue' || n.type === 'narration') && n.setVars) {
        const varsToAdd = splitConditions(n.setVars);
        varsToAdd.forEach(v => { if (!currentVars.includes(v)) currentVars.push(v); });
    }

    if (n.type === 'bgm') {
        playBgmWithFade(n.bgm || '');
        nextNode(); return;
    }

    if (n.type === 'sfx') {
        if (n.stop || !n.sfx) stopSfx();
        else playSfx(n.sfx, n.vol, n.loop);
        nextNode(); return;
    }

    if (n.type === 'effect') {
        const dur = Number.isFinite(Number(n.dur)) ? Math.min(3, Math.max(0.1, Number(n.dur))) : 0.4;
        playScreenFx(n.fx, dur);
        setTimeout(() => nextNode(), Math.round(dur * 1000));
        return;
    }

    if (n.type === 'illustration') {
        applyBackground(n.hide ? '' : (n.img || ''), n.trans || 'fade');
        nextNode(); return;
    }

    if (n.type === 'figure') {
        const fLeft = document.getElementById('figure-layer-left');
        const fCenter = document.getElementById('figure-layer-center');
        const fRight = document.getElementById('figure-layer-right');
        const layers = [fLeft, fCenter, fRight].filter(Boolean);
        let action = n.action || (n.hide ? 'hide' : 'show');

        if (action === 'hide') {
            layers.forEach(f => {
                if (!f) return;
                f.classList.remove.apply(f.classList, FIGURE_ANIM_CLASSES);
                void f.offsetWidth;
                f.classList.add('fig-anim-exit');
                setTimeout(() => {
                    f.classList.remove('fig-anim-exit');
                    f.style.display = 'none';
                    f.style.opacity = '';
                    delete f.dataset.charId;
                }, 420);
            });
        } else {
            const figX = typeof n.figX === 'number' ? n.figX : 50;
            const figY = typeof n.figY === 'number' ? n.figY : 0;
            const myCharId = n.img ? findFigureCharId(n.img) : '';
            // 选层：同角色复用同一层 → 否则选空层 → 都占满则用居中
            let targetEl = myCharId ? layers.find(f => f.dataset.charId === myCharId) : null;
            if (!targetEl) targetEl = layers.find(f => f.style.display === 'none') || fCenter;
            if (targetEl) {
                applyFigureNodeStyle(targetEl, figX, n.figScale, figY);
                if (n.img) {
                    layers.forEach(other => {
                        if (!other || other === targetEl) return;
                        if (other.dataset.charId && other.dataset.charId === myCharId) hideFigureQuickly(other);
                    });
                    targetEl.dataset.charId = myCharId;
                    const mySeq = String((Number(targetEl.dataset.figSeq) || 0) + 1);
                    targetEl.dataset.figSeq = mySeq;
                    const anim = resolveFigureAnim(n.anim, figX);
                    const run = () => {
                        if (targetEl.dataset.figSeq !== mySeq) return; // 已被同角色的新位置取代
                        targetEl.style.display = 'block';
                        targetEl.style.opacity = 1;
                        _applyFigureAnim(targetEl, anim);
                    };
                    if (targetEl.dataset.figSrc === n.img && targetEl.complete && targetEl.naturalWidth) {
                        run();
                    } else {
                        targetEl.dataset.figSrc = n.img;
                        targetEl.style.display = 'block';
                        targetEl.style.opacity = 0; // 图片加载完成前不闪现，加载后再播动画
                        targetEl.onload = () => { targetEl.onload = null; run(); };
                        targetEl.onerror = () => { targetEl.onerror = null; run(); };
                        targetEl.src = n.img;
                        if (targetEl.complete && targetEl.naturalWidth) { targetEl.onload = null; run(); }
                    }
                } else {
                    targetEl.style.display = 'none';
                }
            }
        }
        nextNode(); return;
    }

    if (n.type === 'branch') {
        const ed = (playChap.edges || []).filter(x => x.from === currNodeId);
        if (ed.length > 0) { showChoices(ed, n); }
        else {
            document.getElementById('textbox-container').style.display = 'block';
            document.getElementById('char-name').style.display = 'none';
            document.getElementById('dialogue-text').innerText = "【剧情缺失：当前分支节点未连线】";
            document.getElementById('next-indicator').style.display = 'block';
        }
        return;
    }

    if (n.type === 'dialogue' || n.type === 'narration') {
        const tb = document.getElementById('textbox-container');
        const wasHidden = tb.style.display === 'none';
        tb.style.display = 'block';
        if (wasHidden) { tb.classList.remove('txtbox-in'); void tb.offsetWidth; tb.classList.add('txtbox-in'); }
        const nEl = document.getElementById('char-name');
        if (n.type === 'narration') { nEl.style.display = 'none'; }
        else {
            const nm = n.name || '角色';
            nEl.style.display = 'flex';
            nEl.innerText = nm;
            if (nm !== _lastSpeaker) { nEl.classList.remove('char-name-pop'); void nEl.offsetWidth; nEl.classList.add('char-name-pop'); _lastSpeaker = nm; }
        }
        txt = n.text || '...'; chIdx = 0; document.getElementById('dialogue-text').innerText = ""; document.getElementById('next-indicator').style.display = 'none'; isTyping = true;
        hist.push({ name: n.type === 'dialogue' ? n.name : '旁白', text: n.text }); updateHist();

        if (isSkip) { document.getElementById('dialogue-text').innerText = txt; isTyping = false; document.getElementById('next-indicator').style.display = 'block'; skipT = setTimeout(nextNode, 100); } else typeText();
        return;
    }

    // 兜底：未识别的节点类型也会给出提示，避免播放器黑屏无响应
    document.getElementById('textbox-container').style.display = 'block';
    document.getElementById('char-name').style.display = 'none';
    document.getElementById('dialogue-text').innerText = "【剧情数据异常：未知节点类型，点击退出】";
    document.getElementById('next-indicator').style.display = 'none';
    document.getElementById('textbox-container').onclick = exitPlayer;
}

function typeText() {
    if (chIdx < txt.length) {
        document.getElementById('dialogue-text').innerText += txt.charAt(chIdx);
        chIdx++;
        typeTimer = setTimeout(typeText, isSkip ? 10 : 30);
    } else {
        isTyping = false;
        document.getElementById('next-indicator').style.display = 'block';
        if (isAuto) autoT = setTimeout(nextNode, 1500);
        if (isSkip) skipT = setTimeout(nextNode, 100);
    }
}

function nextLine() {
    if (isTyping) {
        clearTimeout(typeTimer);
        document.getElementById('dialogue-text').innerText = txt;
        isTyping = false;
        document.getElementById('next-indicator').style.display = 'block';
        if (isAuto) autoT = setTimeout(nextNode, 1500);
        if (isSkip) skipT = setTimeout(nextNode, 100);
    } else {
        nextNode();
    }
}

document.getElementById('textbox-container').onclick = nextLine;
document.addEventListener('keydown', (e) => {
    if (chapterOverlayState) return; // 章节选择开屏期间不推进剧情
    if (document.getElementById('view-player').classList.contains('active') && (e.code === 'Space' || e.code === 'Enter')) nextLine();
});

function toggleAuto() {
    isAuto = !isAuto; isSkip = false;
    document.getElementById('btn-auto').style.color = isAuto ? '#c0a062' : '#fff';
    document.getElementById('btn-skip').style.color = '#fff';
    if (isAuto && !isTyping) autoT = setTimeout(nextNode, 1500);
    else clearTimeout(autoT);
    clearTimeout(skipT);
}

function toggleSkip() {
    isSkip = !isSkip; isAuto = false;
    document.getElementById('btn-skip').style.color = isSkip ? '#c0a062' : '#fff';
    document.getElementById('btn-auto').style.color = '#fff';
    if (isSkip) {
        if (isTyping) {
            clearTimeout(typeTimer);
            document.getElementById('dialogue-text').innerText = txt;
            isTyping = false;
            document.getElementById('next-indicator').style.display = 'block';
        }
        skipT = setTimeout(nextNode, 100);
    } else clearTimeout(skipT);
    clearTimeout(autoT);
}

document.addEventListener('click', e => {
    const p = document.getElementById('history-panel');
    if (p && p.classList.contains('open')) {
        if (!p.contains(e.target) && !e.target.closest('button[onclick="toggleHistory()"]')) p.classList.remove('open');
    }
});

function updateHist() {
    const l = document.getElementById('history-list');
    l.innerHTML = hist.map(h => `<div style="margin-bottom:10px;"><div style="color:#888;font-size:0.9em;">${escapeHtml(h.name)}</div><div style="color:#ddd;">${escapeHtml(h.text)}</div></div>`).join('');
    l.scrollTop = l.scrollHeight;
}

function toggleHistory() { document.getElementById('history-panel').classList.toggle('open'); }

function showChoices(eds, branchNode) {
    clearTimeout(autoT);
    clearTimeout(skipT);
    if (isAuto) { isAuto = false; document.getElementById('btn-auto').style.color = '#fff'; }
    if (isSkip) { isSkip = false; document.getElementById('btn-skip').style.color = '#fff'; }

    document.getElementById('textbox-container').style.display = 'none';
    const c = document.getElementById('choices-container');
    c.innerHTML = '';

    const validEds = eds.filter(ed => {
        // 【核心修复】如果连线没有指定 branchIndex，说明没和端口绑定，直接丢弃！绝不让它露出来！
        if (ed.branchIndex === undefined) return false; 
        
        const opt = branchNode.options[ed.branchIndex];
        if (!opt) return false;
        
        const reqs = splitConditions(opt.reqVars);
        if (reqs.length === 0) return true;
        
        // 严格校验条件，缺一个都不行
        for (let r of reqs) {
            if (!currentVars.includes(r)) return false; 
        }
        return true;
    });

    if (validEds.length === 0) {
        document.getElementById('textbox-container').style.display = 'block';
        document.getElementById('char-name').style.display = 'none';
        document.getElementById('dialogue-text').innerText = "【你似乎缺少了某些关键的线索，无法做出选择。请检查剧情变量或联系作者。】";
        document.getElementById('next-indicator').style.display = 'none';
        document.getElementById('textbox-container').onclick = exitPlayer;
        return;
    }

    validEds.forEach((ed, i) => {
        const btn = document.createElement('button');
        btn.className = 'choice-btn';
        const opt = branchNode.options[ed.branchIndex];
        btn.innerText = opt.text;

        btn.onclick = () => {
            if (!window._isPreview) {
                const history = getBranchHistory(playStoryId);
                history.push({
                    chapterId: playChap.id,
                    chapterTitle: playChap.title || '未命名章节',
                    nodeId: currNodeId,
                    varsBefore: [...currentVars],
                    chosenText: opt.text,
                    timestamp: Date.now()
                });
                saveBranchHistory(playStoryId, history);
                
                const pts = getResumePoints();
                if (pts[playStoryId]) {
                    pts[playStoryId].lastBranchNodeId = currNodeId;
                    pts[playStoryId].lastBranchVars = [...currentVars];
                    safeSetLocal('vn_resume_points', JSON.stringify(pts));
                }

                if (opt.nextEntry) {
                    const ps = loadPlayState(playStoryId);
                    ps.pendingEntry = opt.nextEntry;
                    ps.vars = [...currentVars];
                    savePlayState(playStoryId, ps);
                }
            }
            c.style.display = 'none';
            currNodeId = ed.to;
            processNode();
        };
        c.appendChild(btn);
    });
    c.style.display = 'flex';
}

function nextNode() {
    clearTimeout(autoT); clearTimeout(skipT);
    const ed = (playChap.edges || []).find(e => e.from === currNodeId);
    if (ed) {
        currNodeId = ed.to; processNode();
    } else {
        const n = playChap.nodes.find(x => x.id === currNodeId);
        if (n && n.type !== 'end') {
            document.getElementById('textbox-container').style.display = 'block';
            document.getElementById('char-name').style.display = 'none';
            document.getElementById('dialogue-text').innerText = "【剧情断裂：作者尚未连接后续节点，点击退出】";
            document.getElementById('next-indicator').style.display = 'none';
            document.getElementById('textbox-container').onclick = exitPlayer;
        } else {
            showChapterEnd("");
        }
    }
}

function showChapterEnd(t) {
    stopSfx();
    document.getElementById('textbox-container').style.display = 'none';
    const ov = document.getElementById('chapter-end-overlay'), c = document.getElementById('end-content-area');
    if (playChap && !window._isPreview) {
        let rh = [];
        try { rh = JSON.parse(safeGetLocal('vn_read_history') || '[]'); } catch(e){}
        if (!rh.includes(playChap.id)) { rh.push(playChap.id); safeSetLocal('vn_read_history', JSON.stringify(rh)); }
    }

    c.innerHTML = t && t.trim()
        ? `<h3 style="color:#c0a062; margin-bottom:15px; text-align:center;">结局</h3><p style="white-space:pre-wrap; text-align:justify;">${escapeHtml(t)}</p>`
        : `<h3 style="color:#c0a062; margin-bottom:15px; text-align:center;">本章已看完</h3>`;
    ov.classList.add('active');

    const s = getStories().find(x => x.id === playStoryId);
    const ci = (s.chapters || []).findIndex(x => x.id === playChap.id);
    const nb = document.getElementById('btn-next-chapter');
    const hasNext = nextUnlockedChapterIndex(s, playChap ? playChap.id : '') >= 0;

    if (hasNext && !window._isPreview) {
        nb.style.display = 'block'; nb.disabled = false; nb.style.opacity = '1'; nb.style.cursor = 'pointer';
    } else {
        nb.style.display = 'block'; nb.disabled = true; nb.style.opacity = '0.5'; nb.style.cursor = 'not-allowed';
    }

    const btnRewind = document.getElementById('btn-rewind-branch');
    if (btnRewind) {
        const history = getBranchHistory(playStoryId);
        if (history.length > 0 && !window._isPreview) {
            btnRewind.style.display = 'block';
        } else {
            btnRewind.style.display = 'none';
        }
    }
}

function rewindToHistory(index) {
    if (!playStoryId) return;
    const history = getBranchHistory(playStoryId);
    const h = history[index];
    if (!h) return;

    closeModal();
    document.getElementById('chapter-end-overlay').classList.remove('active');

    const newHistory = history.slice(0, index);
    saveBranchHistory(playStoryId, newHistory);

    const pts = getResumePoints();
    if (pts[playStoryId]) {
        pts[playStoryId].lastBranchNodeId = h.nodeId;
        pts[playStoryId].lastBranchVars = [...h.varsBefore];
        safeSetLocal('vn_resume_points', JSON.stringify(pts));
    }

    if (playChap.id !== h.chapterId) {
        let ps = loadPlayState(playStoryId);
        ps.vars = [...h.varsBefore];
        savePlayState(playStoryId, ps);

        window._pendingResume = {
            chapterId: h.chapterId,
            nodeId: h.nodeId,
            vars: [...h.varsBefore],
            pendingEntry: ps.pendingEntry || ''
        };
        location.hash = `#play/${playStoryId}/${h.chapterId}`;
    } else {
        currentVars = [...h.varsBefore];
        currNodeId = h.nodeId;
        document.getElementById('textbox-container').style.display = 'none';
        document.getElementById('choices-container').style.display = 'none';
        processNode();
    }
}

function openBranchHistory() {
    if (!playStoryId) return;
    const history = getBranchHistory(playStoryId);
    if (history.length === 0) return showToast("还没有经历过任何选择点");

    let html = '<div style="max-height:60vh; overflow-y:auto; padding-right:5px;">';
    for (let i = history.length - 1; i >= 0; i--) {
        const h = history[i];
        html += `
            <div style="background:rgba(255,255,255,0.05); border:1px solid #444; border-radius:8px; padding:12px; margin-bottom:10px; cursor:pointer; transition:0.2s;" onmouseover="this.style.background='rgba(192,160,98,0.15)'" onmouseout="this.style.background='rgba(255,255,255,0.05)'" onclick="rewindToHistory(${i})">
                <div style="color:#c0a062; font-size:0.85rem; margin-bottom:5px; display:flex; align-items:center; gap:5px;"><svg class="pin-inline" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s6-5.2 6-10a6 6 0 1 0-12 0c0 4.8 6 10 6 10z"/><circle cx="12" cy="11" r="2.2"/></svg>${escapeHtml(h.chapterTitle)}</div>
                <div style="color:#fff; font-size:0.95rem;">选了：<b>${escapeHtml(h.chosenText)}</b></div>
                <div style="color:#52c41a; font-size:0.75rem; margin-top:5px;">点击回到这里重选</div>
            </div>
        `;
    }
    html += '</div>';

    document.getElementById('modal-title').innerText = '剧情回溯';
    document.getElementById('modal-content').innerHTML = html;
    const btn = document.getElementById('modal-confirm-btn');
    btn.innerText = '关闭';
    btn.onclick = () => closeModal();
    document.getElementById('modal-overlay').classList.add('active');
}

function nextUnlockedChapterIndex(story, fromChapterId) {
    if (!story || !fromChapterId) return -1;
    const chs = story.chapters || [];
    const ci = chs.findIndex(x => x.id === fromChapterId);
    if (ci < 0) return -1;
    for (let i = ci + 1; i < chs.length; i++) {
        if (!isChapterLocked(story, chs[i].id)) return i;
    }
    return -1;
}

function goNextChapter() {
    const s = getStories().find(x => x.id === playStoryId);
    const ni = nextUnlockedChapterIndex(s, playChap ? playChap.id : '');
    if (ni >= 0) {
        document.getElementById('chapter-end-overlay').classList.remove('active');
        window._forceEntry = true; // 【核心修复】强制下一章无视历史断点，只认入口伏笔
        location.hash = `#play/${s.id}/${s.chapters[ni].id}`;
    }
}

function goHomeFromEnd() {
    document.getElementById('chapter-end-overlay').classList.remove('active');
    stopBgmForce();
    stopSfx();
    window._isPreview = false;
    location.hash = '#workspace';
}

function goBackFromEnd() {
    document.getElementById('chapter-end-overlay').classList.remove('active');
    stopBgmForce();
    stopSfx();
    if (window._isPreview) {
        window._isPreview = false;
        location.hash = `#manage/${playStoryId}/node-editor/${playChap.id}`;
    } else {
        location.hash = `#detail/${playStoryId}`;
    }
}

function exitPlayer() {
    clearTimeout(autoT); clearTimeout(skipT);
    stopBgmForce();
    stopSfx();
    document.getElementById('textbox-container').onclick = nextLine;
    document.getElementById('chapter-end-overlay').classList.remove('active');
    document.getElementById('history-panel').classList.remove('open');
    saveReadProgress();

    if (window._isPreview) {
        window._isPreview = false;
        window._previewEntryNodeId = null;
        location.hash = `#manage/${playStoryId}/node-editor/${playChap.id}`;
    } else {
        location.hash = `#detail/${playStoryId}`;
    }
}

// ================= 地图编辑器 =================
function setBrush(c, b) {
    brushColor = c;
    document.querySelectorAll('.brush-btn').forEach(x => x.classList.remove('active'));
    b.classList.add('active');
}
function zoomMap(v) {
    const g = document.getElementById('map-grid');
    if(g) {
        g.style.gridTemplateColumns = `repeat(40, ${v}px)`;
        g.style.gridTemplateRows = `repeat(40, ${v}px)`;
    }
}
function switchPlotTab(t) {
    document.getElementById('tab-plot-list').classList.toggle('active', t==='list');
    document.getElementById('tab-plot-map').classList.toggle('active', t==='map');
    document.getElementById('plot-content-list').style.display = t==='list'?'flex':'none';
    document.getElementById('plot-content-map').style.display = t==='map'?'block':'none';
    if(t==='map') renderMapEditor();
}
function renderMapEditor() {
    const s = getStories().find(x => x.id === currentManageId);
    if(!s) return;
    let wr = document.querySelector('.map-grid-wrapper');
    if (!wr) {
        document.getElementById('map-viewport').innerHTML = '<div class="map-grid-wrapper" id="map-grid-wrapper"><div class="map-grid" id="map-grid"></div></div>';
        wr = document.getElementById('map-grid-wrapper');
    }
    const g = document.getElementById('map-grid');
    g.innerHTML = '';
    const md = s.mapGrid || new Array(1600).fill('transparent');
    zoomMap(document.getElementById('map-zoom').value);

    md.forEach((c, i) => {
        const cell = document.createElement('div');
        cell.className = 'map-cell';
        cell.dataset.index = i;
        cell.style.backgroundColor = c;
        g.appendChild(cell);
    });

    const paintAtPointer = (e) => {
        const hit = document.elementFromPoint(e.clientX, e.clientY);
        const cell = hit && hit.closest ? hit.closest('.map-cell') : null;
        if (cell && g.contains(cell)) drawCell(cell, Number(cell.dataset.index));
    };
    g.onpointerdown = (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        const cell = e.target.closest('.map-cell');
        if (!cell) return;
        e.preventDefault();
        isDrawing = true;
        drawCell(cell, Number(cell.dataset.index));

        const move = (ev) => {
            if (!isDrawing || ev.pointerId !== e.pointerId) return;
            ev.preventDefault();
            const points = ev.getCoalescedEvents ? ev.getCoalescedEvents() : [ev];
            points.forEach(paintAtPointer);
        };
        const end = (ev) => {
            if (ev.pointerId !== e.pointerId) return;
            isDrawing = false;
            saveStories(getStories());
            document.removeEventListener('pointermove', move);
            document.removeEventListener('pointerup', end);
            document.removeEventListener('pointercancel', end);
        };
        document.addEventListener('pointermove', move, { passive: false });
        document.addEventListener('pointerup', end);
        document.addEventListener('pointercancel', end);
    };

    (s.plots || []).forEach(p => {
        const pin = document.createElement('div');
        pin.className = 'map-pin';
        pin.style.left = `${p.x}%`;
        pin.style.top = `${p.y}%`;
        pin.innerHTML = `<div class="map-pin-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s6-5.2 6-10a6 6 0 1 0-12 0c0 4.8 6 10 6 10z"/><circle cx="12" cy="11" r="2.2"/></svg></div><div style="font-size:12px; background:rgba(0,0,0,0.8); color:#fff; padding:2px 6px; border-radius:4px; white-space:nowrap;">${escapeHtml(p.title)}</div>`;
        pin.onpointerdown = (e) => {
            e.stopPropagation(); e.preventDefault();
            const sx = e.clientX, sy = e.clientY, r = g.getBoundingClientRect(), il = parseFloat(pin.style.left), it = parseFloat(pin.style.top);
            const mm = (ev) => {
                let nx = il + ((ev.clientX - sx) / r.width) * 100;
                let ny = it + ((ev.clientY - sy) / r.height) * 100;
                nx = Math.max(0, Math.min(100, nx));
                ny = Math.max(0, Math.min(100, ny));
                pin.style.left = `${nx}%`; pin.style.top = `${ny}%`;
            };
            const mu = () => {
                document.removeEventListener('pointermove', mm);
                document.removeEventListener('pointerup', mu);
                document.removeEventListener('pointercancel', mu);
                const st = getStories().find(x => x.id === currentManageId), tg = st.plots.find(x => x.id === p.id);
                if (tg) {
                    tg.x = parseFloat(pin.style.left);
                    tg.y = parseFloat(pin.style.top);
                    saveStories(getStories());
                    showToast("已保存");
                }
            };
            document.addEventListener('pointermove', mm);
            document.addEventListener('pointerup', mu);
            document.addEventListener('pointercancel', mu);
        };
        g.appendChild(pin);
    });
}
function drawCell(c, i) {
    c.style.backgroundColor = brushColor;
    const s = getStories().find(x => x.id === currentManageId);
    if (!s.mapGrid) s.mapGrid = new Array(1600).fill('transparent');
    s.mapGrid[i] = brushColor;
}

function openCreateStoryModal() {
    openModal("创建新小说", `<div class="form-group"><label>标题</label><input type="text" id="m-title" value=""></div>`, () => {
        const title = document.getElementById('m-title').value;
        if(!title) return showToast("请输入标题");
        let authorName = '', authorAvatar = DEFAULT_AVATAR;
        if (currentUser) {
            const p = globalProfilesCache[currentUser.id];
            authorName   = (p && p.username)   ? p.username   : (safeGetLocal('user_name_'   + currentUser.id) || '未命名用户');
            authorAvatar = (p && p.avatar_url) ? p.avatar_url : (safeGetLocal('user_avatar_' + currentUser.id) || DEFAULT_AVATAR);
        }
        const stories = getStories();
        stories.push({ id: 'story_' + Date.now(), title, author: authorName, author_avatar: authorAvatar, intro: '', status: 'private', cover: '', tags: [], chapters: [], characters: [], plots: [], wiki: [], relationships: [], mapGrid: new Array(1600).fill('transparent'), is_draft: true });
        saveStories(stories);
        renderWorkspace();
    });
}
// ================= 新建与管理 =================
function openAddChapterModal() {
    openModal("新章节", `<input type="text" id="m-ch-title" placeholder="标题">`, () => {
        const t = document.getElementById('m-ch-title').value;
        if(!t) return;
        const s = getStories().find(x => x.id === currentManageId);
        if(!s.chapters) s.chapters = [];
        s.chapters.push({ id: 'ch_' + Date.now(), title: t, nodes: [], edges: [] });
        saveStories(getStories());
        renderManageSubPage('chapters');
    });
}

function openAddCharacterModal() {
    openModal("新角色", 
        `<input type="text" id="m-c-name" placeholder="名字">
         <textarea id="m-c-desc" rows="3" placeholder="简介" style="margin-top:10px;"></textarea>`, 
        () => {
            const n = document.getElementById('m-c-name').value;
            if(!n) return;
            const s = getStories().find(x => x.id === currentManageId);
            if(!s.characters) s.characters = [];
            s.characters.push({ id: 'char_' + Date.now(), name: n, desc: document.getElementById('m-c-desc').value, sprites: [] });
            saveStories(getStories());
            renderManageSubPage('characters');
        }
    );
}

function openAddPlotModal() {
    openModal("新地点", 
        `<input type="text" id="m-p-title" placeholder="名称">
         <textarea id="m-p-desc" rows="3" placeholder="描述" style="margin-top:10px;"></textarea>`, 
        () => {
            const t = document.getElementById('m-p-title').value;
            if(!t) return;
            const s = getStories().find(x => x.id === currentManageId);
            if(!s.plots) s.plots = [];
            s.plots.push({ id: 'plot_' + Date.now(), title: t, desc: document.getElementById('m-p-desc').value, x: 50, y: 50 });
            saveStories(getStories());
            renderManageSubPage('plots');
        }
    );
}

function openAddWikiModal() {
    const s = getStories().find(x => x.id === currentManageId);
    const chapterOpts = (s.chapters || []).map(c=>`<option value="${c.id}">读完 ${escapeHtml(c.title)} 解锁</option>`).join('');
    openModal("新词条", 
        `<input type="text" id="m-w-term" placeholder="词条名">
         <textarea id="m-w-content" rows="3" placeholder="内容" style="margin-top:10px;"></textarea>
         <select id="m-w-unlock" style="margin-top:10px;width:100%;padding:5px;">
             <option value="">所有人可见</option>${chapterOpts}
         </select>`, 
        () => {
            const t = document.getElementById('m-w-term').value;
            if(!t) return;
            if(!s.wiki) s.wiki = [];
            s.wiki.push({ 
                id: 'wiki_' + Date.now(), 
                term: t, 
                content: document.getElementById('m-w-content').value, 
                unlockChapter: document.getElementById('m-w-unlock').value 
            });
            saveStories(getStories());
            renderManageSubPage('wiki');
        }
    );
}

function openAddRelationshipModal() {
    const s = getStories().find(x=>x.id===currentManageId);
    if(!s.characters || s.characters.length < 2) return showToast("需要至少2个角色");
    const opts = s.characters.map(c=>`<option value="${escapeHtml(c.name)}">${escapeHtml(c.name)}</option>`).join('');
    openModal("添加关系", 
        `<div class="form-group"><label>A</label><select id="m-rel-from">${opts}</select></div>
         <div class="form-group"><label>B</label><select id="m-rel-to">${opts}</select></div>
         <div class="form-group"><label>标签</label><input type="text" id="m-rel-label"></div>`, 
        () => {
            const f = document.getElementById('m-rel-from').value;
            const t = document.getElementById('m-rel-to').value;
            const l = document.getElementById('m-rel-label').value;
            if(f===t || !l) return;
            if(!s.relationships) s.relationships = [];
            s.relationships = s.relationships.filter(r => !(r.from === f && r.to === t) && !(r.from === t && r.to === f));
            s.relationships.push({ from: f, to: t, label: l });
            saveStories(getStories());
            switchCharTab('graph');
        }
    );
}

function saveStoryInfo() {
    const s = getStories().find(x => x.id === currentManageId);
    if(!s) return;
    s.title = document.getElementById('edit-title').value;
    s.intro = document.getElementById('edit-intro').value;
    s.tags = document.getElementById('edit-tags').value.split(/[，,]/).map(t=>t.trim()).filter(Boolean);
    s.cover = document.getElementById('edit-cover').value;
    saveStories(getStories());
    showToast("已保存");
    setTimeout(()=>{ location.hash = `#manage/${s.id}`; }, 500);
}

function switchCharTab(t) {
    document.getElementById('tab-char-list').classList.toggle('active', t==='list');
    document.getElementById('tab-char-graph').classList.toggle('active', t==='graph');
    document.getElementById('char-content-list').style.display = t==='list'?'flex':'none';
    document.getElementById('char-content-graph').style.display = t==='graph'?'block':'none';
    if(t==='graph') renderRelationshipGraph();
}

function renderRelationshipGraph() {
    const s = getStories().find(x => x.id === currentManageId);
    const area = document.getElementById('relationship-graph-area');
    if (!s || !s.characters || s.characters.length < 2) { area.innerHTML = ''; return; }
    const chars = s.characters, rels = s.relationships || [];
    const nodes = chars.map((c, i) => {
        const a = (i / chars.length) * 2 * Math.PI - Math.PI / 2;
        return { ...c, x: 400 + 150 * Math.cos(a), y: 250 + 150 * Math.sin(a) };
    });
    let svg = `<svg width="100%" height="100%" viewBox="0 0 800 500" preserveAspectRatio="xMidYMid meet">`;
    rels.forEach(r => {
        const n1 = nodes.find(n => n.name === r.from), n2 = nodes.find(n => n.name === r.to);
        if (n1 && n2) {
            svg += `<line x1="${n1.x}" y1="${n1.y}" x2="${n2.x}" y2="${n2.y}" stroke="#ccc" stroke-width="2" />`;
            const mx = (n1.x + n2.x) / 2, my = (n1.y + n2.y) / 2;
            svg += `<rect x="${mx-30}" y="${my-12}" width="60" height="24" fill="#fcf9f2" rx="12" />`;
            svg += `<text x="${mx}" y="${my+4}" fill="#c0a062" font-size="13" text-anchor="middle" font-weight="bold">${escapeHtml(r.label)}</text>`;
        }
    });
    nodes.forEach(n => {
        svg += `<g transform="translate(${n.x}, ${n.y})"><circle r="45" fill="#fff" stroke="#c0a062" stroke-width="2"/><text y="5" fill="#333" font-size="15" font-weight="bold" text-anchor="middle">${escapeHtml(n.name)}</text></g>`;
    });
    area.innerHTML = svg + `</svg>`;
}

// ================= 预览入口（单独处理） =================
function previewChapter() {
    if (!currentManageId || !currentChapterId) return;
    const story = getStories().find(s => s.id === currentManageId);
    if (!story) return;
    const chapter = (story.chapters || []).find(c => c.id === currentChapterId);
    if (!chapter) return;

    const entries = [];
    (chapter.nodes || []).forEach(n => {
        if (!n || !n.type) return;
        if (n.type === 'start') {
            entries.push({
                nodeId: n.id,
                label: n.entryKey ? `开始 · [${n.entryKey}]` : '默认入口（无标签开始）'
            });
        } else if ((n.type === 'dialogue' || n.type === 'narration') && n.entryKey) {
            const textPreview = (n.text || '').substring(0, 24);
            const more = (n.text || '').length > 24 ? '...' : '';
            entries.push({
                nodeId: n.id,
                label: `[${n.entryKey}] ${n.type === 'dialogue' ? (n.name || '角色') : '旁白'}：${textPreview}${more}`
            });
        }
    });

    if (entries.length === 0) {
        if (!chapter.nodes || chapter.nodes.length === 0) return showToast("本章还没有节点，无法预览");
        _startPreviewWith(chapter.nodes[0].id);
        return;
    }

    if (entries.length === 1) {
        _startPreviewWith(entries[0].nodeId);
        return;
    }

    let html = `
        <p style="color:#c0a062; font-size:0.85rem; margin-bottom:15px; line-height:1.6;">
            本章有 <b>${entries.length}</b> 个可能的入口。请选择从哪个入口开始预览。<br>
            <span style="color:#888;">本次预览不会影响读者的真实进度和分支走向。</span>
        </p>
        <div style="max-height:50vh; overflow-y:auto; display:flex; flex-direction:column; gap:8px;">
    `;
    entries.forEach(e => {
        html += `
            <button class="glass-btn" style="text-align:left; padding:12px 15px; border-color:#c0a062; color:#fff !important; background:rgba(192,160,98,0.15); white-space:normal; line-height:1.4; word-break:break-word;" onclick="startPreviewFrom('${e.nodeId}')">
                ${escapeHtml(e.label)}
            </button>
        `;
    });
    html += `</div>`;

    document.getElementById('modal-title').innerText = '选择预览入口';
    document.getElementById('modal-content').innerHTML = html;
    const btn = document.getElementById('modal-confirm-btn');
    btn.innerText = '关闭';
    btn.onclick = () => closeModal();
    document.getElementById('modal-overlay').classList.add('active');
}

function _startPreviewWith(nodeId) {
    window._isPreview = true;
    window._pendingResume = null;
    window._previewEntryNodeId = nodeId || null;
    location.hash = `#play/${currentManageId}/${currentChapterId}`;
}

function startPreviewFrom(nodeId) {
    closeModal();
    _startPreviewWith(nodeId);
}

function startFresh(storyId) {
    // 彻底清空所有存档和变量
    clearResumePoint(storyId);
    clearPlayState(storyId);
    window._pendingResume = null;
    window._forceEntry = false;
    currentVars = [];

    const story = getStories().find(x => x.id === storyId);
    if (!story) return;
    const chapters = story.chapters || [];
    if (chapters.length === 0) return;
    
    // 直接跳到第一章
    location.hash = `#play/${storyId}/${chapters[0].id}`;
}