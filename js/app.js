// ==========================================
// Constants & State
// ==========================================
const DEFAULT_CONFIG_URL = "https://gist.githubusercontent.com/gist-user/example/raw/nav-config-v2.yml";
const BING_API = "https://bing.biturl.top/?resolution=1920&format=image&index=0&mkt=zh-CN";
const CACHE_KEY = "nav_config_cache";
const LAST_SYNC_KEY = "nav_last_sync";
const CUSTOM_CONFIG_KEY = "nav_custom_config_url";

let globalData = { categories: [], search: [] };
let isEditMode = false;
let searchEngines = [];
let currentEngineIndex = 0;
let sortables = [];

// ==========================================
// Core Init
// ==========================================
async function init() {
    setBingBackground();
    updateTime();
    setInterval(updateTime, 1000);

    // UI Adjustments
    const hints = document.querySelector('.mt-2.text-center.text-xs.font-mono');
    if (hints) hints.remove();

    const clock = document.getElementById('clock');
    if (clock) {
        clock.onclick = showHelp;
        clock.title = "Click for Help";
        clock.style.cursor = "help";
    }

    const cachedData = localStorage.getItem(CACHE_KEY);
    const hasCustomConfig = localStorage.getItem(CUSTOM_CONFIG_KEY);

    if (cachedData) {
        try {
            const parsed = JSON.parse(cachedData);
            processConfigData(parsed, false);
            updateStatus(hasCustomConfig ? "Local Cache (Custom)" : "Local Cache (Default)");
        } catch (e) { forceSync(); }
    } else {
        if (hasCustomConfig) forceSync();
        else setTimeout(() => { processConfigData(fallbackData, true); updateStatus("Default Data"); }, 500);
    }
}

// ==========================================
// Data Processing & Rendering
// ==========================================
function processConfigData(data, shouldSort = true) {
    let categories = [];
    let engines = [];

    if (Array.isArray(data)) {
        categories = data;
        engines = defaultEngines;
    } else if (typeof data === 'object') {
        categories = data.categories || data.groups || [];
        engines = data.search || data.searchEngines || defaultEngines;
    }

    if (shouldSort) {
        categories.sort((a, b) => (a.order || 999) - (b.order || 999));
        categories.forEach(cat => {
            if (cat.items && Array.isArray(cat.items)) {
                cat.items.sort((a, b) => (a.order || 999) - (b.order || 999));
            }
        });
    }

    globalData = { categories, search: engines };
    initSearchEngines(engines);
    renderGrid();
}

function renderGrid() {
    const container = document.getElementById('grid-container');
    container.innerHTML = '';

    sortables.forEach(s => s.destroy());
    sortables = [];

    globalData.categories.forEach((group, index) => {
        if (!isEditMode && group.hidden) return;

        const card = document.createElement('div');
        card.setAttribute('data-id', index);

        const colSpan = group.colSpan || 1;
        const rowSpan = group.rowSpan || 1;

        card.className = `glass-panel rounded-2xl p-5 flex flex-col bg-gradient-to-br ${group.color || 'from-white/10 to-white/5'} transition-all duration-200 animate-fade-in-up relative group/card
            col-span-1 md:col-span-${colSpan} row-span-${rowSpan}`;

        card.style.height = rowSpan > 1 ? '100%' : 'auto';

        if (isEditMode) {
            card.classList.add('border-dashed', 'border-white/30');
            if (group.hidden) card.classList.add('is-hidden-element');
        }

        const header = document.createElement('div');
        header.className = "flex justify-between items-center mb-4 border-b border-white/10 pb-2";
        const titleText = document.createElement('h3');
        titleText.className = `text-sm font-bold text-white/80 uppercase tracking-wider flex items-center gap-2 ${isEditMode ? 'drag-handle cursor-grab active:cursor-grabbing' : ''}`;
        titleText.innerHTML = `<span class="w-2 h-2 rounded-full bg-white/50"></span> ${group.category}`;
        header.appendChild(titleText);

        if (isEditMode) {
            const controls = document.createElement('div');
            controls.className = "flex gap-2";
            controls.innerHTML = `
                <button onclick="toggleCategoryVisibility(${index})" class="text-white/50 hover:text-white transition-colors"><i class="ph ${group.hidden ? 'ph-eye-slash text-red-400' : 'ph-eye'}"></i></button>
                <button onclick="openModal('category', null, null, ${index})" class="text-white/50 hover:text-white transition-colors"><i class="ph ph-pencil-simple"></i></button>
                <button onclick="deleteCategory(${index})" class="text-white/50 hover:text-red-400 transition-colors"><i class="ph ph-trash"></i></button>
            `;
            header.appendChild(controls);
        }
        card.appendChild(header);

        const internalCols = colSpan * 2;
        const grid = document.createElement('div');
        grid.className = `item-container grid grid-cols-2 md:grid-cols-${internalCols} gap-3 min-h-[40px] flex-1 content-start`;
        grid.setAttribute('data-group-index', index);

        (group.items || []).forEach((item, itemIndex) => {
            if (!isEditMode && item.hidden) return;
            grid.appendChild(createItemElement(item, itemIndex, index));
        });

        if (isEditMode) {
            const addBtn = document.createElement('button');
            addBtn.className = "flex items-center justify-center gap-2 p-2 rounded-xl border border-dashed border-white/20 text-white/40 hover:text-white hover:bg-white/10 transition-all h-full min-h-[44px]";
            addBtn.innerHTML = `<i class="ph ph-plus"></i> <span class="text-xs">Add</span>`;
            addBtn.onclick = () => openModal('item', null, index, null);
            grid.appendChild(addBtn);

            const resizeHandle = document.createElement('div');
            resizeHandle.className = "resize-handle";
            resizeHandle.title = "Drag to resize (Desktop only)";
            resizeHandle.addEventListener('mousedown', (e) => initResizeHandler(e, index));
            card.appendChild(resizeHandle);
        }

        card.appendChild(grid);
        container.appendChild(card);
    });

    if (isEditMode) {
        const addCatCard = document.createElement('div');
        addCatCard.className = "glass-panel rounded-2xl p-5 flex flex-col items-center justify-center min-h-[12rem] border-2 border-dashed border-white/20 text-white/40 hover:text-white hover:bg-white/5 transition-all cursor-pointer";
        addCatCard.onclick = () => openModal('category', null, null, null);
        addCatCard.innerHTML = `<i class="ph ph-plus-circle text-4xl mb-2"></i><span class="font-bold">New Category</span>`;
        container.appendChild(addCatCard);

        initSortable();
        document.body.classList.add('edit-mode');
        document.getElementById('edit-bar').classList.remove('-translate-y-full');
    } else {
        document.body.classList.remove('edit-mode');
        document.getElementById('edit-bar').classList.add('-translate-y-full');
    }
}

function createItemElement(item, index, parentIndex) {
    const wrapper = document.createElement('div');
    wrapper.setAttribute('data-id', index);
    wrapper.className = "relative group";
    if (isEditMode && item.hidden) wrapper.classList.add('is-hidden-element');

    if (isEditMode) {
        const controls = document.createElement('div');
        controls.className = "absolute -top-2 -right-2 z-20 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity scale-90";
        const hiddenBadge = item.hidden ? `<span class="p-1.5 bg-gray-600 rounded-full text-white shadow-lg"><i class="ph ph-eye-slash text-xs"></i></span>` : '';
        controls.innerHTML = `
            ${hiddenBadge}
            <button onclick="openModal('item', null, ${parentIndex}, ${index})" class="p-1.5 bg-blue-600 rounded-full text-white shadow-lg hover:bg-blue-500"><i class="ph ph-pencil-simple text-xs"></i></button>
            <button onclick="deleteItem(${parentIndex}, ${index})" class="p-1.5 bg-red-600 rounded-full text-white shadow-lg hover:bg-red-500"><i class="ph ph-trash text-xs"></i></button>
        `;
        wrapper.appendChild(controls);
    }

    if (item.url_private) {
        const containerClass = isEditMode ? "nav-item opacity-80 cursor-grab" : "nav-item";
        wrapper.innerHTML += `
            <div class="${containerClass} flex items-center p-0 rounded-xl text-white/90 text-sm font-medium hover:text-white bg-white/5 hover:bg-white/20 overflow-hidden">
                <button class="p-3 hover:bg-white/10 transition-colors toggle-btn shrink-0" title="Switch: Public / Private">
                    <i class="ph ${item.icon || 'ph-link'} text-lg opacity-70 main-icon transition-colors"></i>
                </button>
                <a href="${isEditMode ? 'javascript:void(0)' : item.url}" target="_blank" class="flex-1 p-2 pl-0 min-w-0 block h-full flex items-center">
                    <span class="truncate w-full block main-text transition-colors">${item.name}</span>
                </a>
            </div>`;
        if (!isEditMode) bindPrivateToggle(wrapper, item);
    } else {
        wrapper.innerHTML += `
            <a href="${isEditMode ? 'javascript:void(0)' : item.url}" ${!isEditMode ? 'target="_blank"' : ''} class="nav-item flex items-center gap-3 p-2 rounded-xl text-white/90 text-sm font-medium hover:text-white w-full block bg-white/5 hover:bg-white/20 ${isEditMode ? 'cursor-grab opacity-80' : ''}">
                <i class="ph ${item.icon || 'ph-link'} text-lg opacity-70 group-hover:opacity-100 group-hover:scale-110 transition-all"></i>
                <span class="truncate">${item.name}</span>
            </a>`;
    }
    return wrapper;
}

function bindPrivateToggle(wrapper, item) {
    const btn = wrapper.querySelector('.toggle-btn');
    const link = wrapper.querySelector('a');
    const icon = wrapper.querySelector('.main-icon');
    const text = wrapper.querySelector('.main-text');
    let isPrivate = false;

    btn.onclick = (e) => {
        e.preventDefault(); e.stopPropagation();
        isPrivate = !isPrivate;

        icon.style.transform = "rotate(360deg)";
        setTimeout(() => icon.style.transform = "rotate(0deg)", 300);

        if (isPrivate) {
            link.href = item.url_private;
            btn.title = "Current: Private (Click to switch Public)";
            icon.classList.remove('text-white', 'opacity-70');
            icon.classList.add('text-emerald-400', 'opacity-100');
            text.classList.add('text-emerald-400');
        } else {
            link.href = item.url;
            btn.title = "Current: Public (Click to switch Private)";
            icon.classList.add('opacity-70');
            icon.classList.remove('text-emerald-400', 'opacity-100');
            text.classList.remove('text-emerald-400');
        }
    };
}

// ==========================================
// RESIZE LOGIC
// ==========================================
function initResizeHandler(e, catIndex) {
    e.preventDefault();
    e.stopPropagation();

    if (window.innerWidth < 768) {
        showToast("Resize is desktop only", "warning");
        return;
    }

    const card = e.target.parentElement;
    const startX = e.clientX;
    const startY = e.clientY;

    const currentCat = globalData.categories[catIndex];
    let startColSpan = currentCat.colSpan || 1;
    let startRowSpan = currentCat.rowSpan || 1;

    function onMouseMove(moveEvent) {
        const deltaX = moveEvent.clientX - startX;
        const deltaY = moveEvent.clientY - startY;
        const threshold = 80;

        let newColSpan = startColSpan;
        let newRowSpan = startRowSpan;

        if (deltaX > threshold) newColSpan = startColSpan + 1;
        else if (deltaX < -threshold) newColSpan = startColSpan - 1;

        if (deltaY > threshold) newRowSpan = startRowSpan + 1;
        else if (deltaY < -threshold) newRowSpan = startRowSpan - 1;

        newColSpan = Math.max(1, Math.min(newColSpan, 4));
        newRowSpan = Math.max(1, Math.min(newRowSpan, 2));

        if (newColSpan !== currentCat.colSpan || newRowSpan !== currentCat.rowSpan) {
            currentCat.colSpan = newColSpan;
            currentCat.rowSpan = newRowSpan;

            card.className = card.className.replace(/md:col-span-\d/g, '').replace(/row-span-\d/g, '');
            card.classList.add(`md:col-span-${newColSpan}`);
            card.classList.add(`row-span-${newRowSpan}`);
            card.style.height = newRowSpan > 1 ? '100%' : 'auto';

            const gridEl = card.querySelector('.item-container');
            if (gridEl) {
                gridEl.className = gridEl.className.replace(/md:grid-cols-\d+/g, '');
                gridEl.classList.add(`md:grid-cols-${newColSpan * 2}`);
            }
        }
    }

    function onMouseUp() {
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
        saveToLocal(globalData);
        renderGrid();
    }

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
}

// ==========================================
// Edit Mode, Modal & Import Logic
// ==========================================
function toggleEditMode(forceState) {
    isEditMode = forceState !== undefined ? forceState : !isEditMode;
    renderGrid();
    if (isEditMode) showToast("Edit Mode: Drag handle to resize", "info");
}

function toggleCategoryVisibility(idx) {
    const cat = globalData.categories[idx];
    cat.hidden = !cat.hidden;
    saveToLocal(globalData);
    renderGrid();
    showToast(cat.hidden ? "Category Hidden" : "Category Visible", "info");
}

function initSortable() {
    const gridContainer = document.getElementById('grid-container');
    sortables.push(new Sortable(gridContainer, {
        animation: 150,
        handle: '.drag-handle',
        ghostClass: 'sortable-ghost',
        onEnd: () => {
            const newOrder = [];
            Array.from(gridContainer.children).forEach(el => {
                if (el.hasAttribute('data-id')) newOrder.push(globalData.categories[el.getAttribute('data-id')]);
            });
            globalData.categories = newOrder;
            saveToLocal(globalData);
            renderGrid();
        }
    }));
    document.querySelectorAll('.item-container').forEach(container => {
        sortables.push(new Sortable(container, {
            group: 'shared-items',
            animation: 150,
            ghostClass: 'sortable-ghost',
            draggable: '.group',
            onEnd: (evt) => {
                if (evt.from === evt.to && evt.oldIndex === evt.newIndex) return;
                const fromIdx = parseInt(evt.from.getAttribute('data-group-index'));
                const toIdx = parseInt(evt.to.getAttribute('data-group-index'));
                const item = globalData.categories[fromIdx].items.splice(evt.oldIndex, 1)[0];
                if (!globalData.categories[toIdx].items) globalData.categories[toIdx].items = [];
                globalData.categories[toIdx].items.splice(evt.newIndex, 0, item);
                saveToLocal(globalData);
                renderGrid();
            }
        }));
    });
}

// --- Import Logic ---
const importModal = document.getElementById('import-modal');

function openImportModal() {
    importModal.classList.remove('hidden');
    requestAnimationFrame(() => {
        importModal.classList.remove('opacity-0');
        importModal.firstElementChild.classList.remove('scale-95');
        importModal.firstElementChild.classList.add('scale-100');
    });
    document.getElementById('import-area').value = '';
    document.getElementById('import-area').focus();
}

function closeImportModal() {
    importModal.classList.add('opacity-0');
    importModal.firstElementChild.classList.add('scale-95');
    importModal.firstElementChild.classList.remove('scale-100');
    setTimeout(() => importModal.classList.add('hidden'), 300);
}

function importYaml() {
    const yamlStr = document.getElementById('import-area').value.trim();
    if (!yamlStr) return showToast("Please paste YAML content", "warning");

    try {
        const data = jsyaml.load(yamlStr);

        // Basic Validation
        if (!data || typeof data !== 'object') throw new Error("Invalid YAML format");

        // Structure Check (Compatible with both new object & old array format)
        let categories = [];
        if (Array.isArray(data)) {
            categories = data;
        } else if (data.categories && Array.isArray(data.categories)) {
            categories = data.categories;
        } else {
            throw new Error("YAML must contain 'categories' list");
        }

        // Apply
        processConfigData(data, true);
        saveToLocal(globalData);
        closeImportModal();
        showToast("Configuration imported successfully!", "success");

    } catch (e) {
        console.error(e);
        showToast("Import failed: " + e.message, "error");
    }
}

// --- Edit Modal Logic ---
const modal = document.getElementById('editor-modal');
const modalTitle = document.getElementById('modal-title').querySelector('span');

function openModal(type, data, parentIdx, selfIdx) {
    document.getElementById('edit-type').value = type;
    document.getElementById('edit-parent-idx').value = parentIdx !== null ? parentIdx : '';
    document.getElementById('edit-self-idx').value = selfIdx !== null ? selfIdx : '';

    if (type === 'category') {
        modalTitle.innerText = selfIdx !== null ? "Edit Category" : "New Category";
        document.querySelectorAll('.edit-field-item').forEach(el => el.classList.add('hidden'));
        document.querySelectorAll('.edit-field-category').forEach(el => el.classList.remove('hidden'));

        const cat = selfIdx !== null ? globalData.categories[selfIdx] : {};
        document.getElementById('inp-name').value = cat.category || '';
        document.getElementById('inp-icon').value = '';
        document.getElementById('inp-color').value = cat.color || 'from-white/10 to-white/5';
    } else {
        modalTitle.innerText = selfIdx !== null ? "Edit Item" : "New Item";
        document.querySelectorAll('.edit-field-item').forEach(el => el.classList.remove('hidden'));
        document.querySelectorAll('.edit-field-category').forEach(el => el.classList.add('hidden'));

        const item = selfIdx !== null ? globalData.categories[parentIdx].items[selfIdx] : {};
        document.getElementById('inp-name').value = item.name || '';
        document.getElementById('inp-url').value = item.url || '';
        document.getElementById('inp-private').value = item.url_private || '';
        document.getElementById('inp-icon').value = item.icon || '';
        document.getElementById('inp-hidden').checked = item.hidden || false;
    }
    modal.classList.remove('hidden');
    requestAnimationFrame(() => {
        modal.classList.remove('opacity-0');
        modal.firstElementChild.classList.remove('scale-95');
        modal.firstElementChild.classList.add('scale-100');
    });
}

function closeModal() {
    modal.classList.add('opacity-0');
    modal.firstElementChild.classList.add('scale-95');
    modal.firstElementChild.classList.remove('scale-100');
    setTimeout(() => modal.classList.add('hidden'), 300);
}

function saveModal() {
    const type = document.getElementById('edit-type').value;
    const parentIdx = parseInt(document.getElementById('edit-parent-idx').value);
    const selfIdx = document.getElementById('edit-self-idx').value !== '' ? parseInt(document.getElementById('edit-self-idx').value) : null;
    const name = document.getElementById('inp-name').value;

    if (!name) return showToast("Name is required", "error");

    if (type === 'category') {
        const color = document.getElementById('inp-color').value;
        const oldHidden = selfIdx !== null ? (globalData.categories[selfIdx].hidden || false) : false;
        const oldColSpan = selfIdx !== null ? (globalData.categories[selfIdx].colSpan || 1) : 1;
        const oldRowSpan = selfIdx !== null ? (globalData.categories[selfIdx].rowSpan || 1) : 1;

        const newCat = {
            category: name,
            color: color,
            hidden: oldHidden,
            colSpan: oldColSpan,
            rowSpan: oldRowSpan,
            items: selfIdx !== null ? globalData.categories[selfIdx].items : []
        };

        if (selfIdx !== null) globalData.categories[selfIdx] = { ...globalData.categories[selfIdx], ...newCat };
        else globalData.categories.push(newCat);
    } else {
        const url = document.getElementById('inp-url').value;
        const urlPrivate = document.getElementById('inp-private').value;
        const icon = document.getElementById('inp-icon').value;
        const hidden = document.getElementById('inp-hidden').checked;

        const newItem = { name, url, icon, hidden };
        if (urlPrivate) newItem.url_private = urlPrivate;

        if (!globalData.categories[parentIdx].items) globalData.categories[parentIdx].items = [];
        if (selfIdx !== null) globalData.categories[parentIdx].items[selfIdx] = newItem;
        else globalData.categories[parentIdx].items.push(newItem);
    }
    saveToLocal(globalData);
    renderGrid();
    closeModal();
    showToast("Saved successfully", "success");
}

function deleteItem(parentIdx, itemIdx) {
    if (!confirm("Delete this item?")) return;
    globalData.categories[parentIdx].items.splice(itemIdx, 1);
    saveToLocal(globalData);
    renderGrid();
}
function deleteCategory(idx) {
    if (!confirm("Delete this entire category?")) return;
    globalData.categories.splice(idx, 1);
    saveToLocal(globalData);
    renderGrid();
}

function exportYaml() {
    try {
        const exportObj = {
            search: globalData.search,
            categories: globalData.categories.map((c, i) => {
                const catObj = {
                    category: c.category,
                    color: c.color,
                    order: i + 1,
                    colSpan: c.colSpan || 1,
                    rowSpan: c.rowSpan || 1
                };
                if (c.hidden) catObj.hidden = true;
                catObj.items = (c.items || []).map(item => {
                    const cleanItem = { name: item.name, url: item.url, icon: item.icon };
                    if (item.url_private) cleanItem.url_private = item.url_private;
                    if (item.hidden) cleanItem.hidden = true;
                    return cleanItem;
                });
                return catObj;
            })
        };
        const yamlStr = jsyaml.dump(exportObj);
        navigator.clipboard.writeText(yamlStr).then(() => showToast("YAML config copied!", "success"));
    } catch (e) { console.error(e); showToast("Export failed", "error"); }
}

// ==========================================
// HELP & UTILS
// ==========================================
function showHelp() {
    if (document.getElementById('help-modal')) {
        document.getElementById('help-modal').remove();
        return;
    }

    const helpHtml = `
        <div id="help-modal" class="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-sm transition-opacity duration-300 opacity-0" onclick="this.remove()">
            <div class="modal-glass rounded-2xl p-8 w-full max-w-lg transform scale-95 transition-transform duration-300 shadow-2xl text-white" onclick="event.stopPropagation()">
                <h3 class="text-2xl font-bold mb-4 flex items-center gap-2">
                    <i class="ph ph-info"></i> <span>Commands & Help</span>
                </h3>
                <div class="space-y-4 text-sm text-white/80">
                    <p><code class="bg-white/20 px-2 py-1 rounded font-mono">>edit</code> &nbsp; Enter UI Edit Mode (Drag & Resize)</p>
                    <p><code class="bg-white/20 px-2 py-1 rounded font-mono">>sync</code> &nbsp; Force sync config from URL</p>
                    <p><code class="bg-white/20 px-2 py-1 rounded font-mono">>config [url]</code> &nbsp; Set remote config URL</p>
                    <p><code class="bg-white/20 px-2 py-1 rounded font-mono">>reset</code> &nbsp; Reset to default</p>
                    <p><code class="bg-white/20 px-2 py-1 rounded font-mono">>help</code> &nbsp; Show this message</p>
                    <div class="pt-4 border-t border-white/10 text-xs opacity-60">
                        Tips: Click the clock to open this menu.<br>
                        In Edit Mode, use the eye icon to hide/show items.
                    </div>
                </div>
                <div class="mt-8 flex justify-end">
                    <button onclick="document.getElementById('help-modal').remove()" class="px-6 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg font-medium transition-all">Got it</button>
                </div>
            </div>
        </div>
    `;
    document.body.insertAdjacentHTML('beforeend', helpHtml);

    requestAnimationFrame(() => {
        const el = document.getElementById('help-modal');
        if (el) {
            el.classList.remove('opacity-0');
            el.firstElementChild.classList.remove('scale-95');
            el.firstElementChild.classList.add('scale-100');
        }
    });
}

async function forceSync() {
    const searchIcon = document.getElementById('search-icon');
    searchIcon.classList.add('animate-spin');
    showToast("Syncing...", "loading");
    try {
        const targetUrl = localStorage.getItem(CUSTOM_CONFIG_KEY) || DEFAULT_CONFIG_URL;
        if (targetUrl.includes('gist-user/example')) {
            setTimeout(() => { processConfigData(fallbackData, true); saveToLocal(globalData); searchIcon.classList.remove('animate-spin'); }, 500);
            return;
        }
        const res = await fetch(`${targetUrl}?t=${Date.now()}`);
        if (!res.ok) throw new Error("Fetch failed");
        const txt = await res.text();
        const data = jsyaml.load(txt);
        processConfigData(data, true);
        saveToLocal(globalData);
        showToast("Sync completed", "success");
    } catch (e) { showToast(e.message, "error"); }
    finally { searchIcon.classList.remove('animate-spin'); }
}

function saveToLocal(data) { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); }
function setBingBackground() { const img = new Image(); img.onload = () => document.body.style.backgroundImage = `url('${BING_API}')`; img.src = BING_API; }
function updateStatus(text) { document.getElementById('data-source').textContent = text; }
function updateTime() {
    const now = new Date();
    document.getElementById('clock').textContent = now.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' });
    document.getElementById('date').textContent = now.toLocaleDateString('zh-CN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
}
function showToast(msg, type = 'info') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = 'toast';
    let icon = type === 'success' ? 'ph-check-circle' : type === 'error' ? 'ph-warning' : type === 'loading' ? 'ph-spinner animate-spin' : 'ph-info';
    toast.innerHTML = `<i class="ph ${icon} text-lg"></i> <span>${msg}</span>`;
    container.appendChild(toast);
    setTimeout(() => { toast.style.opacity = '0'; setTimeout(() => toast.remove(), 300); }, 3000);
}

const defaultEngines = [{ name: 'Google', url: 'https://www.google.com/search?q=', icon: 'ph-google-logo' }];
function initSearchEngines(engines) {
    searchEngines = engines;
    const container = document.getElementById('engine-container');
    container.innerHTML = '';
    if (searchEngines.length === 0) searchEngines = defaultEngines;
    searchEngines.forEach((engine, index) => {
        const btn = document.createElement('button');
        btn.className = `p-2 hover:bg-white/20 rounded-lg transition-colors text-white/80 ${index === 0 ? 'engine-active' : ''}`;
        btn.onclick = () => switchEngine(index);
        btn.innerHTML = engine.icon?.startsWith('ph-') ? `<i class="ph ${engine.icon}"></i>` : `<span class="font-bold text-xs">${engine.icon || 'S'}</span>`;
        container.appendChild(btn);
    });
    switchEngine(0);
}
function switchEngine(index) {
    currentEngineIndex = index;
    const input = document.getElementById('search-input');
    input.placeholder = `Search with ${searchEngines[index].name}...`;
    Array.from(document.getElementById('engine-container').children).forEach((btn, i) => {
        i === index ? btn.classList.add('engine-active') : btn.classList.remove('engine-active');
    });
    input.focus();
}

document.getElementById('search-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        const val = e.target.value.trim();
        if (!val) return;
        if (val === '>edit') { toggleEditMode(true); e.target.value = ''; return; }
        if (val.startsWith('>config ')) { localStorage.setItem(CUSTOM_CONFIG_KEY, val.substring(8)); forceSync(); e.target.value = ''; return; }
        if (val === '>sync') { forceSync(); e.target.value = ''; return; }
        if (val === '>reset') { if (confirm("Reset?")) { localStorage.clear(); location.reload(); } e.target.value = ''; return; }
        if (val === '>help') { showHelp(); e.target.value = ''; return; }

        window.open(searchEngines[currentEngineIndex].url + encodeURIComponent(val), '_blank');
        e.target.value = '';
    }
});
const fallbackData = { search: defaultEngines, categories: [{ category: "Sample", color: "from-blue-600/20 to-indigo-600/20", items: [{ name: "Google", url: "https://google.com", icon: "ph-google-logo" }] }] };
document.addEventListener('DOMContentLoaded', init);